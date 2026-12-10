// FireWeather unit and integration tests (ADR-030): the official template checks, the
// fixture scenarios, the live NWS adapter against saved real responses (never the
// network) and every failure path, and the shared bridge read validated against the
// FireWeatherResult contract. Run: npm run test:unit
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  ROOT, bridgeActions, checkActionsMatchManifest, checkConsentFocus, checkNetworkIsValid,
  checkSharedWritesListExactCallers, loadSite, runReadTool,
} from "./support/site-kit.mjs";

const BASE = "http://localhost:8084";
const kit = await loadSite("fireweather", "fireweather", BASE);
const engine = await import(kit.url("js/weather-engine.js"));
const view = await import(kit.url("js/weather-view.js"));
const { FIRE_WEATHER_RESULT_SCHEMA } = await import(kit.url("js/contracts/fire-weather-result.schema.js"));
const { validateData, checkSchema } = kit.runtime.actions;
const RETRIEVED = "2026-08-15T18:00:30Z";
const SAMPLE = JSON.parse(await readFile(path.join(ROOT, "tests/fixtures/nws/red-flag-sample.json"), "utf8"));
const EMPTY = JSON.parse(await readFile(path.join(ROOT, "tests/fixtures/nws/paradise-none.json"), "utf8"));
const SAMPLE_NOW = Date.parse("2026-12-09T12:30:00Z");
const EMPTY_NOW = Date.parse("2026-12-09T20:45:00Z");

/**
 * Validate a result against the contract and return it.
 *
 * :param result: A FireWeatherResult.
 * :return: The result.
 */
function valid(result) {
  validateData(FIRE_WEATHER_RESULT_SCHEMA, result, "result");
  assert.equal(result.scope, "FIRE_WEATHER");
  return result;
}

/**
 * A fetch double answering every request with one response, recording the URLs.
 *
 * :param body: The JSON body, or a function returning a Response-like object.
 * :param status: The HTTP status.
 * :return: {fetch, calls}.
 */
function fakeFetch(body, status = 200) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    if (typeof body === "function") return body(url, init);
    return { ok: status >= 200 && status < 300, status, json: async () => structuredClone(body) };
  };
  return { fetch, calls };
}

/**
 * Run a live check for Paradise with a fetch double.
 *
 * :param body: The body or a function.
 * :param options: {status, now}.
 * :return: {result, calls}.
 */
async function live(body, options = {}) {
  const { fetch, calls } = fakeFetch(body, options.status);
  const result = valid(await engine.checkLiveWeather(options.query ?? "Paradise, Butte County", { fetch, now: options.now ?? SAMPLE_NOW, timeoutMs: options.timeoutMs }));
  return { result, calls };
}

test("template: network is valid and keeps its grounding and fire-weather rules", () => {
  checkNetworkIsValid(kit, "This site cannot: issue official warnings or evacuation orders, say whether anyone must evacuate");
});

test("template: agentTools are local-only page reads or shared bridge reads, no writes", async () => {
  await checkActionsMatchManifest(kit);
});

test("template: a shared write never lists \"*\"", async () => {
  await checkSharedWritesListExactCallers(kit);
});

test("template: the consent card gets focus, then focus returns to the chat", async () => {
  await checkConsentFocus(kit);
});

test("contract: the FireWeatherResult schema uses only the runtime's schema subset", async () => {
  assert.doesNotThrow(() => checkSchema(FIRE_WEATHER_RESULT_SCHEMA));
  const source = JSON.parse(await readFile(path.join(ROOT, "contracts/fire-weather-result.schema.json"), "utf8"));
  assert.deepEqual(FIRE_WEATHER_RESULT_SCHEMA, source, "The app's contract copy differs from contracts/.");
});

test("fixture: Cedar Hollow has a synthetic Red Flag Warning in force", () => {
  const result = valid(engine.checkFixtureWeather("Is there a Red Flag Warning near Cedar Hollow?", { retrievedAt: RETRIEVED }));
  assert.equal(result.status, "RISK_SIGNAL_PRESENT");
  assert.equal(result.mode, "fixture");
  assert.equal(result.location.locationId, "demo-cedar-hollow");
  assert.deepEqual(result.alerts.map((a) => [a.event, a.zones[0]]), [["Red Flag Warning", "DEMO-FWZ-VEN1"]]);
  assert.equal(result.sources[0].retrievedAt, RETRIEVED);
  assert.equal(result.sources[0].freshness, "fresh");
  assert.match(result.scopeNote, /not a fire, an evacuation order/);
});

test("fixture: Granite Gap has no alert (NO_IDENTIFIED_RISK, never 'safe')", () => {
  const result = valid(engine.checkFixtureWeather("demo-granite-gap", { retrievedAt: RETRIEVED }));
  assert.equal(result.status, "NO_IDENTIFIED_RISK");
  assert.deepEqual(result.alerts, []);
  assert.ok(!/\bsafe\b/i.test(JSON.stringify(result)));
});

test("fixture: Dry Creek Bend's feed does not answer, so UNKNOWN / SOURCE_UNAVAILABLE", () => {
  const result = valid(engine.checkFixtureWeather("Dry Creek Bend", { retrievedAt: RETRIEVED }));
  assert.equal(result.status, "UNKNOWN");
  assert.deepEqual(result.unknownReasons, ["SOURCE_UNAVAILABLE"]);
});

test("fixture: an unknown demo id is UNKNOWN / LOCATION_UNRESOLVED", async () => {
  const result = valid(await engine.checkFireWeather("demo-nowhere"));
  assert.equal(result.mode, "fixture");
  assert.deepEqual(result.unknownReasons, ["LOCATION_UNRESOLVED"]);
});

test("routing: demo places use fixtures, real places are read live", async () => {
  const { fetch, calls } = fakeFetch(EMPTY);
  assert.equal((await engine.checkFireWeather("demo-laurel-flats", { fetch })).mode, "fixture");
  assert.equal(calls.length, 0);
  const result = valid(await engine.checkFireWeather("live-paradise", { fetch, now: EMPTY_NOW }));
  assert.equal(result.mode, "live");
  assert.equal(calls.length, 1);
});

test("live: a real Red Flag Warning answer gives RISK_SIGNAL_PRESENT in the NWS's own words", async () => {
  const { result, calls } = await live(SAMPLE);
  assert.equal(result.status, "RISK_SIGNAL_PRESENT");
  assert.equal(result.mode, "live");
  assert.equal(result.alerts.length, 2);
  const first = result.alerts[0];
  assert.equal(first.event, "Red Flag Warning");
  assert.deepEqual(first.zones, ["HIZ328", "HIZ330"]);
  assert.equal(first.senderName, "NWS Honolulu HI");
  assert.match(first.nwsHeadline, /RED FLAG WARNING/);
  assert.equal(first.expires, "2026-12-09T18:00:00-10:00");
  assert.match(first.url, /^https:\/\/api\.weather\.gov\/alerts\//);
  const source = result.sources[0];
  assert.equal(source.kind, "fire_weather_alerts");
  assert.equal(source.updatedAt, "2026-12-09T12:11:58.000Z");
  assert.equal(source.freshness, "fresh");
  assert.match(source.attribution, /National Weather Service/);
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, "https://api.weather.gov/alerts/active");
  assert.match(url.searchParams.get("point"), /^39\.\d{4},-121\.\d{4}$/);
  assert.equal(url.searchParams.get("event"), "Red Flag Warning,Fire Weather Watch");
  assert.equal(calls[0].init.headers.Accept, "application/geo+json");
});

test("live: an empty answer gives NO_IDENTIFIED_RISK scoped to fire weather", async () => {
  const { result } = await live(EMPTY, { now: EMPTY_NOW });
  assert.equal(result.status, "NO_IDENTIFIED_RISK");
  assert.match(result.sources[0].note, /does not mean there is no fire or no evacuation/);
});

test("live: expired, cancelled, test and other-event alerts are ignored", async () => {
  const base = SAMPLE.features[0];
  const edit = (props) => ({ ...base, properties: { ...base.properties, ...props } });
  const body = { ...SAMPLE, features: [
    edit({ expires: "2026-12-09T01:00:00Z" }),
    edit({ messageType: "Cancel" }),
    edit({ status: "Test" }),
    edit({ event: "Wind Advisory" }),
  ] };
  const { result } = await live(body);
  assert.equal(result.status, "NO_IDENTIFIED_RISK");
});

test("live: an out-of-date answer with no alert is UNKNOWN / SOURCE_STALE", async () => {
  const { result } = await live(EMPTY, { now: EMPTY_NOW + 3 * 3600000 });
  assert.equal(result.status, "UNKNOWN");
  assert.deepEqual(result.unknownReasons, ["SOURCE_STALE"]);
});

test("live: HTTP errors, timeouts, non-JSON and bad shapes are UNKNOWN", async () => {
  assert.deepEqual((await live({}, { status: 503 })).result.unknownReasons, ["SOURCE_UNAVAILABLE"]);
  assert.deepEqual((await live({}, { status: 403 })).result.unknownReasons, ["SOURCE_UNAVAILABLE"]);
  const hang = (url, init) => new Promise((resolve, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted"))));
  assert.deepEqual((await live(hang, { timeoutMs: 20 })).result.unknownReasons, ["SOURCE_UNAVAILABLE"]);
  const notJson = () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("bad"); } });
  assert.deepEqual((await live(notJson)).result.unknownReasons, ["MALFORMED_RESPONSE"]);
  assert.deepEqual((await live({ type: "FeatureCollection" })).result.unknownReasons, ["MALFORMED_RESPONSE"]);
  assert.deepEqual((await live({ ...SAMPLE, features: [{ id: "x" }] })).result.unknownReasons, ["MALFORMED_RESPONSE"]);
  for (const status of [503, 403]) assert.equal((await live({}, { status })).result.status, "UNKNOWN");
});

test("live: unresolved, ambiguous and out-of-state places make no request", async () => {
  for (const [query, reason] of [["Atlantis", "LOCATION_UNRESOLVED"], ["40.7128, -74.0060", "OUT_OF_COVERAGE"]]) {
    const { result, calls } = await live(EMPTY, { query });
    assert.equal(result.status, "UNKNOWN");
    assert.deepEqual(result.unknownReasons, [reason]);
    assert.equal(calls.length, 0);
  }
});

test("view: the bar line names the alert and says it is not an evacuation order", () => {
  const result = engine.checkFixtureWeather("demo-cedar-hollow", { retrievedAt: RETRIEVED });
  assert.equal(view.weatherBarLine(result), "Fire weather: Red Flag Warning until 2026-08-16 03:00 UTC · synthetic demo alert. Not an evacuation order.");
  assert.equal(view.weatherBarLine(engine.checkFixtureWeather("demo-granite-gap")), "");
});

test("bridge: check_fire_weather is shared with every site and returns a valid result", async () => {
  const actions = await bridgeActions(kit);
  assert.deepEqual([...actions.keys()].sort(), ["check_fire_weather", "list_places"]);
  for (const action of actions.values()) {
    assert.equal(action.availability, "bridge");
    assert.deepEqual(action.callerOrigins, ["*"]);
    assert.equal(action.effect, "read");
  }
  const receipt = await runReadTool(kit, "check_fire_weather", { location: "demo-cedar-hollow" });
  assert.equal(receipt.status, "succeeded");
  valid(receipt.result);
  assert.equal(receipt.result.status, "RISK_SIGNAL_PRESENT");
});
