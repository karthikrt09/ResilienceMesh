// Phase 2 browser suite: FireScan's live mode and ResilienceMesh's Live (beta) switch
// (ADR-017). The official ArcGIS services are answered by Playwright from the saved real
// responses in tests/fixtures/live, so no test reaches the internet; any other request to
// an ArcGIS host fails the test. Run: npm run test:e2e
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { URLS, openPage, startAll } from "./harness.mjs";
import { LIVE_FIXTURES, fixtureKey, scenarioInfo } from "../tests/support/live-fixtures.mjs";

let env;
before(async () => { env = await startAll(); });
after(async () => { await env?.close(); });

const STATUSES = ["RISK_SIGNAL_PRESENT", "NO_IDENTIFIED_RISK", "UNKNOWN"];

/**
 * Answer every ArcGIS request in a browser context from a saved scenario.
 *
 * :param context: The Playwright browser context.
 * :param scenario: The scenario folder.
 * :param failing: Fixture keys to answer with HTTP 503 instead.
 * :return: The list of requested URLs.
 */
async function serveLive(context, scenario, failing = []) {
  const seen = [];
  await context.route(/arcgis\.com\//, async (route) => {
    const url = route.request().url();
    seen.push(url);
    const key = fixtureKey(url);
    const headers = { "access-control-allow-origin": "*", "content-type": "application/json" };
    if (!key) return route.fulfill({ status: 404, headers, body: "{}" });
    if (failing.includes(key)) return route.fulfill({ status: 503, headers, body: "{}" });
    return route.fulfill({ status: 200, headers, body: await readFile(path.join(LIVE_FIXTURES, scenario, `${key}.json`), "utf8") });
  });
  return seen;
}

/**
 * Wait for a result panel to show one of the three statuses.
 *
 * :param page: The page.
 * :param selector: The result panel.
 */
async function waitForStatus(page, selector) {
  await page.waitForFunction(([sel, statuses]) => statuses.includes(document.querySelector(sel)?.dataset.status), [selector, STATUSES], { timeout: 30000 });
}

test("FireScan live: demo places stay the default; a live check shows the official Advisory, stale, with attribution", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  const seen = await serveLive(context, "advisory-zone");
  assert.equal(await page.isChecked("#mode-fixture"), true);
  assert.equal(await page.isVisible("#live-note"), false);
  await page.check("#mode-live");
  assert.equal(await page.isVisible("#live-note"), true);
  assert.match(await page.locator("#location-select option").first().innerText(), /real place/);
  await page.fill("#location-text", (await scenarioInfo("advisory-zone")).query);
  await page.click("#check-button");
  await waitForStatus(page, "#result");
  const text = await page.locator("#result").innerText();
  assert.equal(await page.getAttribute("#result", "data-status"), "RISK_SIGNAL_PRESENT");
  for (const words of [/LIVE · official public data/, /Advisory — zone MAD-E0431, Madera/, /\(stale\)/, /confirm with the county/, /CAL FIRE: California Evacuation Status Zones/, /Cal OES does not verify or certify/, /LIVE/]) assert.match(text, words);
  assert.ok(await page.locator('#result a[href^="https://www.arcgis.com/home/item.html"]').count() >= 2);
  assert.ok(seen.length >= 7, "Every live source was read.");
  assert.deepEqual(errors, []);
  await context.close();
});

test("FireScan live: a source that fails makes the result UNKNOWN, and a demo check makes no live request", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.firescan);
  const seen = await serveLive(context, "covered-no-zone", ["calfire-zones-query"]);
  await page.selectOption("#location-select", "demo-cedar-hollow");
  await page.click("#check-button");
  await waitForStatus(page, "#result");
  assert.equal(await page.getAttribute("#result", "data-status"), "RISK_SIGNAL_PRESENT");
  assert.deepEqual(seen, [], "A demo check must not contact any live service.");
  await page.check("#mode-live");
  await page.selectOption("#location-select", "live-ojai");
  await page.click("#check-button");
  await page.waitForFunction(() => document.querySelector("#result")?.dataset.status === "UNKNOWN", null, { timeout: 30000 });
  assert.match(await page.locator("#result").innerText(), /SOURCE_UNAVAILABLE/);
  assert.equal(await page.isEnabled("#check-button"), true);
  assert.ok(errors.every((error) => /503/.test(error)), errors.join("\n"));
  await context.close();
});

test("ResilienceMesh Live (beta): off by default; on, it asks FireScan's live check after consent and shows the live answer", async () => {
  const { page, context, errors } = await openPage(env.browser, URLS.resiliencemesh);
  const seen = await serveLive(context, "covered-no-zone");
  assert.equal(await page.isChecked("#rm-mode-fixture"), true);
  await page.check("#rm-mode-live");
  assert.equal(await page.innerText("#kpi-mode"), "LIVE");
  await page.selectOption("#place-select", "live-ojai");
  await page.click("#ask-button");
  const card = page.locator(".ns-consent").last();
  await card.waitFor({ timeout: 10000 });
  assert.match(await card.innerText(), /live-ojai/);
  assert.deepEqual(seen, [], "No live service was contacted before consent.");
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  await waitForStatus(page, "#rm-result");
  assert.equal(await page.getAttribute("#rm-result", "data-status"), "NO_IDENTIFIED_RISK");
  const text = await page.locator("#rm-result").innerText();
  assert.match(text, /LIVE · official public data/);
  assert.match(text, /Ojai, Ventura County/);
  assert.match(text, /check_live_location_risk/);
  assert.match(await page.locator("#activity-list").textContent(), /check_live_location_risk returned NO_IDENTIFIED_RISK from live official data/);
  assert.ok(seen.length >= 7);
  assert.deepEqual(errors, []);
  await context.close();
});
