// Saved real responses from FireScan's live sources, for tests that never touch the
// network (CLAUDE.md: stored fixtures, no uncontrolled live calls in automated tests).
//
// Each scenario folder under tests/fixtures/live/ holds one JSON file per request, named
// <source id>-<query|meta>.json, plus scenario.json ({query, recordedAt}). Record or
// refresh them, from an environment that may reach the official hosts, with:
//   node tests/support/live-fixtures.mjs record
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LIVE_SOURCES } from "../../apps/firescan/js/live/live-config.js";
import { checkLiveLocationRisk } from "../../apps/firescan/js/live/live-engine.js";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const LIVE_FIXTURES = path.join(ROOT, "fixtures", "live");

/**
 * The recorded scenarios: a real covered town, a county that publishes no evacuation
 * data, a point inside an Advisory zone, and a point inside a 2023 Evacuation Order zone
 * that the source still lists.
 */
export const SCENARIOS = {
  "covered-no-zone": "live-ojai",
  "not-covered": "live-san-francisco",
  "advisory-zone": "37.2824, -119.6510",
  "old-order-zone": "36.0564, -119.0130",
};

/**
 * Name the saved file for a request URL.
 *
 * :param url: The request URL.
 * :return: "<source id>-<query|meta>", or "" for a URL that is not a live source.
 */
export function fixtureKey(url) {
  const source = Object.values(LIVE_SOURCES).find((candidate) => String(url).startsWith(candidate.layerUrl));
  if (!source) return "";
  return `${source.id}-${String(url).includes("/query?") ? "query" : "meta"}`;
}

/**
 * Keep only what FireScan reads from a layer's metadata; the rest is large and unused.
 *
 * :param body: The metadata JSON.
 * :return: {name, editingInfo}.
 */
function trimMeta(body) {
  return { name: body.name, editingInfo: body.editingInfo };
}

/**
 * Build a fetch double that answers from one scenario's saved files.
 *
 * :param scenario: The scenario folder name.
 * :param overrides: {key: (url) => Response-like or a thrown error} to inject failures.
 * :return: {fetch, calls}.
 */
export async function savedFetch(scenario, overrides = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push(String(url));
    const key = fixtureKey(url);
    if (overrides[key]) return overrides[key](url, init);
    const body = await readFile(path.join(LIVE_FIXTURES, scenario, `${key}.json`), "utf8");
    return { ok: true, status: 200, json: async () => JSON.parse(body) };
  };
  return { fetch, calls };
}

/**
 * Read a scenario's {query, recordedAt}.
 *
 * :param scenario: The scenario folder name.
 * :return: The scenario record.
 */
export async function scenarioInfo(scenario) {
  return JSON.parse(await readFile(path.join(LIVE_FIXTURES, scenario, "scenario.json"), "utf8"));
}

/**
 * Record every scenario from the live services.
 */
async function record() {
  for (const [scenario, query] of Object.entries(SCENARIOS)) {
    const folder = path.join(LIVE_FIXTURES, scenario);
    await mkdir(folder, { recursive: true });
    const recordedAt = new Date().toISOString();
    const fetch = async (url, init) => {
      const response = await globalThis.fetch(url, init);
      const body = await response.json();
      const key = fixtureKey(url);
      await writeFile(path.join(folder, `${key}.json`), `${JSON.stringify(key.endsWith("-meta") ? trimMeta(body) : body, null, 1)}\n`);
      return { ok: response.ok, status: response.status, json: async () => body };
    };
    const result = await checkLiveLocationRisk(query, { fetch, now: Date.parse(recordedAt) });
    await writeFile(path.join(folder, "scenario.json"), `${JSON.stringify({ query, recordedAt }, null, 1)}\n`);
    console.log(scenario, result.status, result.unknownReasons.join(",") || "-", result.signals.map((s) => `${s.officialLabel}/${s.freshness}`).join(" "));
  }
}

if (process.argv[2] === "record") await record();
