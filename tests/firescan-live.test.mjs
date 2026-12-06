// FireScan live mode (ADR-017), tested only against saved real responses from the official
// services (tests/fixtures/live), never the network. Covers the three statuses, stale
// records, coverage, and every failure path: timeout, HTTP error, ArcGIS error body,
// malformed answer, unrecognized status. Run: npm run test:unit
import assert from "node:assert/strict";
import test from "node:test";
import { loadSite } from "./support/site-kit.mjs";
import { SCENARIOS, savedFetch, scenarioInfo } from "./support/live-fixtures.mjs";

const BASE = "http://localhost:8081";
const kit = await loadSite("firescan", "firescan", BASE);
const live = await import(kit.url("js/live/live-engine.js"));
const config = await import(kit.url("js/live/live-config.js"));
const { FIRE_RISK_RESULT_SCHEMA } = await import(kit.url("js/contracts/fire-risk-result.schema.js"));
const { validateData, ActionRegistry } = kit.runtime.actions;

/**
 * Run a live check against a saved scenario, at its recording time, and validate it.
 *
 * :param scenario: The scenario folder.
 * :param options: {overrides, now, query, timeoutMs}.
 * :return: {result, calls}.
 */
async function run(scenario, options = {}) {
  const info = await scenarioInfo(scenario);
  const { fetch, calls } = await savedFetch(scenario, options.overrides);
  const result = await live.checkLiveLocationRisk(options.query ?? info.query, {
    fetch,
    now: options.now ?? Date.parse(info.recordedAt),
    timeoutMs: options.timeoutMs,
  });
  validateData(FIRE_RISK_RESULT_SCHEMA, result, "result");
  return { result, calls };
}

/**
 * A response double with a JSON body.
 *
 * :param body: The body.
 * :param status: The HTTP status.
 * :return: A Response-like object.
 */
function respond(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

/**
 * Replace the features of a saved query response.
 *
 * :param scenario: The scenario folder.
 * :param key: The fixture key.
 * :param edit: (features) => features.
 * :return: An override function.
 */
async function editedQuery(scenario, key, edit) {
  const { fetch } = await savedFetch(scenario);
  const urlFor = Object.values(config.LIVE_SOURCES).find((source) => key.startsWith(source.id)).layerUrl;
  const body = await (await fetch(`${urlFor}/query?f=json`)).json();
  return () => respond({ ...body, features: edit(body.features) });
}

test("live: a covered town with no active zone is NO_IDENTIFIED_RISK, with five live sources", async () => {
  const { result } = await run("covered-no-zone");
  assert.equal(result.status, "NO_IDENTIFIED_RISK");
  assert.equal(result.mode, "live");
  assert.deepEqual(result.unknownReasons, []);
  assert.equal(result.location.locationId, "live-ojai");
  assert.equal(result.location.county, "Ventura");
  assert.match(result.location.label, /official city boundary/);
  assert.equal(result.sources.length, 5);
  assert.match(result.sources.find((source) => source.kind === "place_boundaries").note, /only part of the place/);
  for (const source of result.sources) {
    assert.equal(source.mode, "live");
    assert.ok(source.attribution, `${source.name} needs attribution`);
    assert.ok(source.url.startsWith("https://"));
    assert.ok(source.retrievedAt);
  }
  assert.match(result.disclaimer, /not an official warning service/);
  assert.match(result.disclaimer, /Call 911/);
});

test("live: a county that publishes no evacuation data is UNKNOWN (OUT_OF_COVERAGE), never safe", async () => {
  const { result } = await run("not-covered");
  assert.equal(result.status, "UNKNOWN");
  assert.deepEqual(result.unknownReasons, ["OUT_OF_COVERAGE"]);
  assert.equal(result.location.county, "San Francisco");
  const coverage = result.sources.find((source) => source.name.includes("County Evacuation Inventory"));
  assert.match(coverage.note, /not in use/);
});

test("live: an Advisory zone is a signal, in the source's own words, of type OTHER_OFFICIAL", async () => {
  const { result } = await run("advisory-zone");
  assert.equal(result.status, "RISK_SIGNAL_PRESENT");
  const [signal] = result.signals;
  assert.equal(signal.type, "OTHER_OFFICIAL");
  assert.equal(signal.officialLabel, "Advisory");
  assert.equal(signal.zoneId, "MAD-E0431");
  assert.equal(signal.county, "Madera");
  assert.ok(signal.updatedAt);
});

test("live: an old Evacuation Order is still reported, marked stale with its date, once per source", async () => {
  const { result } = await run("old-order-zone");
  assert.equal(result.status, "RISK_SIGNAL_PRESENT");
  assert.equal(result.signals.length, 2);
  assert.deepEqual(new Set(result.signals.map((signal) => signal.sourceName)).size, 2);
  for (const signal of result.signals) {
    assert.equal(signal.type, "EVACUATION_ORDER");
    assert.equal(signal.officialLabel, "Evacuation Order");
    assert.equal(signal.freshness, "stale");
    assert.match(signal.note, /2023-09-20/);
    assert.match(signal.note, /confirm with the county/);
  }
});

test("live: a recent zone record is fresh", async () => {
  const { result } = await run("advisory-zone", { now: Date.parse("2026-11-13T12:00:00Z") });
  assert.equal(result.signals[0].freshness, "fresh");
  assert.equal(result.signals[0].note, undefined);
});

test("live: a query naming no live place is UNKNOWN and contacts no service", async () => {
  for (const query of ["Is there a wildfire risk near Cedar Hollow? Location: Cedar Hollow (demo-cedar-hollow).", "", "somewhere nice"]) {
    const { result, calls } = await run("covered-no-zone", { query });
    assert.equal(result.status, "UNKNOWN");
    assert.deepEqual(result.unknownReasons, ["LOCATION_UNRESOLVED"]);
    assert.equal(result.location.resolved, false);
    assert.equal(calls.length, 0);
  }
});

test("live: two places in one query are ambiguous, and coordinates outside California are out of coverage, with no request", async () => {
  const ambiguous = await run("covered-no-zone", { query: "Paradise or Malibu?" });
  assert.deepEqual(ambiguous.result.unknownReasons, ["LOCATION_AMBIGUOUS"]);
  assert.equal(ambiguous.calls.length, 0);
  const outside = await run("covered-no-zone", { query: "40.7128, -74.0060" });
  assert.equal(outside.result.status, "UNKNOWN");
  assert.deepEqual(outside.result.unknownReasons, ["OUT_OF_COVERAGE"]);
  assert.equal(outside.calls.length, 0);
});

test("live: places resolve by id, name or sentence, and coordinates resolve to a point", () => {
  assert.equal(live.resolveLivePlace("live-redding").location.locationId, "live-redding");
  assert.equal(live.resolveLivePlace("Any evacuation orders in South Lake Tahoe today?").location.locationId, "live-south-lake-tahoe");
  assert.equal(live.resolveLivePlace("Big Bear Lake").location.county, "San Bernardino");
  const point = live.resolveLivePlace("Check 34.448, -119.2429 please").location;
  assert.deepEqual([point.lat, point.lon], [34.448, -119.2429]);
  assert.match(point.label, /coordinates/);
  for (const place of live.listLivePlaces()) assert.match(place.label, /real place/);
});

test("live: a zone source that does not answer in time makes the result UNKNOWN (SOURCE_UNAVAILABLE)", async () => {
  const hang = (url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted"))));
  const { result } = await run("covered-no-zone", { timeoutMs: 50, overrides: { "calfire-zones-query": hang } });
  assert.equal(result.status, "UNKNOWN");
  assert.deepEqual(result.unknownReasons, ["SOURCE_UNAVAILABLE"]);
  const source = result.sources.find((entry) => entry.name.startsWith("CAL FIRE"));
  assert.equal(source.freshness, "unknown");
  assert.match(source.note, /No answer within/);
});

test("live: an HTTP error, a network error and an ArcGIS error body are SOURCE_UNAVAILABLE", async () => {
  const failures = {
    http: () => respond({}, 503),
    network: () => { throw new TypeError("Failed to fetch"); },
    arcgis: () => respond({ error: { code: 500, message: "Internal error" } }),
  };
  for (const [name, override] of Object.entries(failures)) {
    const { result } = await run("covered-no-zone", { overrides: { "caloes-zones-query": override } });
    assert.equal(result.status, "UNKNOWN", name);
    assert.deepEqual(result.unknownReasons, ["SOURCE_UNAVAILABLE"], name);
  }
});

test("live: a malformed answer is MALFORMED_RESPONSE", async () => {
  for (const override of [() => respond({ features: "nope" }), () => respond({ features: [null] }), () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("bad"); } })]) {
    const { result } = await run("covered-no-zone", { overrides: { "calfire-zones-query": override } });
    assert.equal(result.status, "UNKNOWN");
    assert.deepEqual(result.unknownReasons, ["MALFORMED_RESPONSE"]);
  }
});

test("live: a signal from one source still counts when the other zone source fails, and the failure is kept", async () => {
  const { result } = await run("old-order-zone", { overrides: { "caloes-zones-query": () => respond({}, 500) } });
  assert.equal(result.status, "RISK_SIGNAL_PRESENT");
  assert.equal(result.signals.length, 1);
  assert.deepEqual(result.unknownReasons, ["SOURCE_UNAVAILABLE"]);
});

test("live: if the coverage inventory fails, no-zone is UNKNOWN, not safe", async () => {
  const { result } = await run("covered-no-zone", { overrides: { "caloes-coverage-query": () => respond({}, 502) } });
  assert.equal(result.status, "UNKNOWN");
  assert.deepEqual(result.unknownReasons, ["SOURCE_UNAVAILABLE"]);
});

test("live: an unrecognized zone status is UNKNOWN (UNRECOGNIZED_STATUS); a Normal zone is no signal", async () => {
  const unrecognized = await editedQuery("covered-no-zone", "calfire-zones-query", () => [{ attributes: { OBJECTID: 1, zone_id: "VEN-X1", zone_status: "Clear To Repopulate", county_name: "Ventura", last_updated: 1796400000000 } }]);
  const first = await run("covered-no-zone", { overrides: { "calfire-zones-query": unrecognized } });
  assert.equal(first.result.status, "UNKNOWN");
  assert.deepEqual(first.result.unknownReasons, ["UNRECOGNIZED_STATUS"]);
  const normal = await editedQuery("covered-no-zone", "calfire-zones-query", () => [{ attributes: { OBJECTID: 2, zone_id: "VEN-X2", zone_status: "Normal", county_name: "Ventura", last_updated: 1796400000000 } }]);
  const second = await run("covered-no-zone", { overrides: { "calfire-zones-query": normal } });
  assert.equal(second.result.status, "NO_IDENTIFIED_RISK");
});

test("live: every status word is mapped, and a zone record without a time is marked unknown", () => {
  const source = config.LIVE_SOURCES.calfireZones;
  const now = Date.parse("2026-12-05T00:00:00Z");
  const types = ["Evacuation Order", "Evacuation Warning", "Shelter in Place", "Advisory"].map((zone_status) => live.zoneSignal(source, { zone_status, zone_id: "Z", last_updated: now }, now).signal.type);
  assert.deepEqual(types, ["EVACUATION_ORDER", "EVACUATION_WARNING", "SHELTER_IN_PLACE", "OTHER_OFFICIAL"]);
  const untimed = live.zoneSignal(source, { zone_status: "Evacuation Warning", zone_id: "Z" }, now).signal;
  assert.equal(untimed.freshness, "unknown");
  assert.deepEqual(live.zoneSignal(source, { zone_status: "", zone_id: "Z" }, now), { reason: "MALFORMED_RESPONSE" });
});

test("live: nearby wildfires are listed nearest first as context and never change the status", async () => {
  const incidents = await editedQuery("covered-no-zone", "nifc-incidents-query", () => [
    { attributes: { UniqueFireIdentifier: "2026-CAVNC-1", IncidentName: "Near", IncidentSize: 120, PercentContained: 10 }, geometry: { x: -119.2, y: 34.45 } },
    { attributes: { UniqueFireIdentifier: "2026-CAVNC-2", IncidentName: "Far", IncidentSize: 5 }, geometry: { x: -118.0, y: 35.5 } },
    { attributes: { UniqueFireIdentifier: "2026-CAVNC-3", IncidentName: "Middle", IncidentSize: -1, PercentContained: 400 }, geometry: { x: -119.0, y: 34.6 } },
  ]);
  const { result } = await run("covered-no-zone", { overrides: { "nifc-incidents-query": incidents } });
  assert.equal(result.status, "NO_IDENTIFIED_RISK");
  assert.deepEqual(result.context.nearbyIncidents.map((incident) => incident.name), ["Near", "Middle"]);
  assert.equal(result.context.nearbyIncidents[1].acres, undefined);
  assert.equal(result.context.nearbyIncidents[1].containmentPct, undefined);
});

test("live: an incident feed failure leaves the status alone and marks that source unknown", async () => {
  const { result } = await run("covered-no-zone", { overrides: { "nifc-incidents-query": () => respond({}, 500) } });
  assert.equal(result.status, "NO_IDENTIFIED_RISK");
  const source = result.sources.find((entry) => entry.kind === "incidents");
  assert.equal(source.freshness, "unknown");
});

test("live: the shared bridge read returns a valid live result to another site, and lists live places", async () => {
  const registry = new ActionRegistry();
  const loaded = await import(kit.url("bridge/bridge-actions.js"));
  loaded.registerActions({ register: registry.register.bind(registry, { base: BASE, network: "firescan" }) });
  const info = await scenarioInfo("advisory-zone");
  const { fetch } = await savedFetch("advisory-zone");
  const original = globalThis.fetch;
  globalThis.fetch = fetch;
  try {
    const plan = registry.prepare({ kind: "action", action: `${BASE}/firescan#check_live_location_risk`, arguments: { location: info.query } });
    const [receipt] = await registry.execute(plan, async () => true, "t");
    assert.equal(receipt.status, "succeeded", receipt.error);
    assert.equal(receipt.result.mode, "live");
    assert.equal(receipt.result.status, "RISK_SIGNAL_PRESENT");
  } finally {
    globalThis.fetch = original;
  }
  const listPlan = registry.prepare({ kind: "action", action: `${BASE}/firescan#list_live_places`, arguments: {} });
  const [listed] = await registry.execute(listPlan, async () => true, "t");
  assert.equal(listed.result.mode, "live");
  assert.equal(listed.result.places.length, config.FEATURED_PLACE_IDS.length);
  assert.ok(listed.result.totalPlaces > 1600);
});

test("live: the recorded scenarios cover all three statuses", async () => {
  const statuses = new Set();
  for (const scenario of Object.keys(SCENARIOS)) statuses.add((await run(scenario)).result.status);
  assert.deepEqual([...statuses].sort(), ["NO_IDENTIFIED_RISK", "RISK_SIGNAL_PRESENT", "UNKNOWN"]);
});

/**
 * Wrap a saved scenario's fetch so each request's init (method, body) is kept.
 *
 * :param scenario: The scenario folder.
 * :param overrides: As savedFetch.
 * :return: {fetch, requests: [{url, init}]}.
 */
async function recordingFetch(scenario, overrides) {
  const saved = await savedFetch(scenario, overrides);
  const requests = [];
  return { requests, fetch: (url, init) => { requests.push({ url: String(url), init }); return saved.fetch(url, init); } };
}

test("live: a named place is checked against its official boundary; zones are queried with that polygon by POST", async () => {
  const info = await scenarioInfo("covered-no-zone");
  const { fetch, requests } = await recordingFetch("covered-no-zone");
  const result = await live.checkLiveLocationRisk("Ojai", { fetch, now: Date.parse(info.recordedAt) });
  validateData(FIRE_RISK_RESULT_SCHEMA, result, "result");
  assert.equal(result.status, "NO_IDENTIFIED_RISK");
  const boundary = requests.find((request) => request.url.startsWith(config.LIVE_SOURCES.placeBoundaries.layerUrl));
  assert.equal(new URL(boundary.url).searchParams.get("where"), "GEOID = '0653476'");
  for (const source of [config.LIVE_SOURCES.calfireZones, config.LIVE_SOURCES.caloesZones, config.LIVE_SOURCES.coverage]) {
    const zone = requests.find((request) => request.url === `${source.layerUrl}/query`);
    assert.ok(zone, `${source.id} is queried by POST`);
    assert.equal(zone.init.method, "POST");
    const form = new URLSearchParams(zone.init.body);
    assert.equal(form.get("geometryType"), "esriGeometryPolygon");
    assert.ok(JSON.parse(form.get("geometry")).rings.length >= 1);
  }
  // Incidents stay a distance from the place's point.
  const incidents = requests.find((request) => request.url.startsWith(`${config.LIVE_SOURCES.incidents.layerUrl}/query?`));
  assert.equal(new URL(incidents.url).searchParams.get("geometryType"), "esriGeometryPoint");
});

test("live: a place boundary that cannot be read is UNKNOWN, and no zone is queried", async () => {
  for (const [override, reason] of [
    [() => respond({}, 503), "SOURCE_UNAVAILABLE"],
    [() => respond({ features: [] }), "MALFORMED_RESPONSE"],
    [() => respond({ features: [{ attributes: { GEOID: "0653476" }, geometry: { rings: [[[0, 0]]] } }] }), "MALFORMED_RESPONSE"],
  ]) {
    const { result, calls } = await run("covered-no-zone", { overrides: { "cdt-places-query": override } });
    assert.equal(result.status, "UNKNOWN");
    assert.deepEqual(result.unknownReasons, [reason]);
    assert.equal(calls.length, 1, "only the boundary was requested");
    assert.equal(result.sources[0].kind, "place_boundaries");
    assert.equal(result.sources[0].freshness, "unknown");
  }
});

test("live: a place touching a county that publishes no evacuation data is UNKNOWN, never safe", async () => {
  const override = await editedQuery("covered-no-zone", "caloes-coverage-query", (features) => [
    ...features,
    { attributes: { CountyName: "Kern", DataInUse: "No", DataAcqStatus: "No Data" } },
  ]);
  const { result } = await run("covered-no-zone", { overrides: { "caloes-coverage-query": override } });
  assert.equal(result.status, "UNKNOWN");
  assert.deepEqual(result.unknownReasons, ["OUT_OF_COVERAGE"]);
  assert.match(result.sources.find((source) => source.name.includes("Inventory")).note, /Kern County's evacuation data is not in use/);
});

test("live: coordinates and places without a Census boundary are checked at their point", async () => {
  const { result, calls } = await run("covered-no-zone", { query: "34.448, -119.2429" });
  assert.equal(result.status, "NO_IDENTIFIED_RISK");
  assert.ok(!calls.some((url) => url.startsWith(config.LIVE_SOURCES.placeBoundaries.layerUrl)));
  assert.equal(result.sources.length, 4);
  const bigSur = await run("covered-no-zone", { query: "Big Sur" });
  assert.match(bigSur.result.location.label, /town centre/);
  assert.ok(!bigSur.calls.some((url) => url.startsWith(config.LIVE_SOURCES.placeBoundaries.layerUrl)));
});

/**
 * A fetch double for the advisory scenario that adds shapes to zone answers when asked for
 * geometry, and one nearby wildfire incident, like the real services do.
 *
 * :return: {fetch, requests}.
 */
async function shapedFetch() {
  const saved = await recordingFetch("advisory-zone");
  const square = [[[-119.66, 37.27], [-119.64, 37.27], [-119.64, 37.29], [-119.66, 37.29], [-119.66, 37.27]]];
  const fetch = async (url, init) => {
    const response = await saved.fetch(url, init);
    const body = await response.json();
    const text = `${url}&${init?.body || ""}`;
    const zoneLayer = [config.LIVE_SOURCES.calfireZones, config.LIVE_SOURCES.caloesZones].some((source) => String(url).startsWith(`${source.layerUrl}/query`));
    if (zoneLayer && /returnGeometry=true/.test(text)) {
      for (const feature of body.features || []) feature.geometry = { rings: square };
    }
    if (String(url).startsWith(config.LIVE_SOURCES.incidents.layerUrl) && /\/query\?/.test(String(url))) {
      const f = config.LIVE_SOURCES.incidents.fields;
      body.features = [{ attributes: { [f.id]: "2026-CAMAD-000123", [f.name]: "TEST RIDGE", [f.acres]: 120.5, [f.contained]: 40, [f.county]: "Madera", [f.category]: "WF" }, geometry: { x: -119.6012345, y: 37.3123456 } }];
    }
    return { ok: true, status: 200, json: async () => body };
  };
  return { fetch, requests: saved.requests };
}

test("live map: shapes are read only when the page asks, handed to the page, and never put in the result", async () => {
  const info = await scenarioInfo("advisory-zone");
  const now = Date.parse(info.recordedAt);
  const plain = await shapedFetch();
  const without = await live.checkLiveLocationRisk(info.query, { fetch: plain.fetch, now });
  const zoneUrls = [config.LIVE_SOURCES.calfireZones.layerUrl, config.LIVE_SOURCES.caloesZones.layerUrl].map((url) => `${url}/query`);
  const zoneRequests = (requests) => requests.filter((request) => zoneUrls.some((url) => request.url.startsWith(url)));
  assert.ok(zoneRequests(plain.requests).length >= 2);
  for (const request of zoneRequests(plain.requests)) assert.doesNotMatch(`${request.url}&${request.init?.body || ""}`, /maxAllowableOffset/);

  const shaped = await shapedFetch();
  const maps = [];
  const result = await live.checkLiveLocationRisk(info.query, { fetch: shaped.fetch, now, onMapData: (data) => maps.push(data) });
  validateData(FIRE_RISK_RESULT_SCHEMA, result, "result");
  assert.equal(result.status, without.status);
  assert.doesNotMatch(JSON.stringify(result), /rings/, "the result carries no shapes");
  for (const request of zoneRequests(shaped.requests)) {
    const params = new URLSearchParams(request.init?.body || new URL(request.url).search);
    assert.equal(params.get("returnGeometry"), "true");
    assert.equal(params.get("maxAllowableOffset"), String(config.MAP_SIMPLIFY_DEGREES));
  }
  assert.equal(maps.length, 1);
  const [map] = maps;
  assert.equal(map.locationId, result.location.locationId);
  assert.equal(map.generatedAt, result.generatedAt);
  assert.equal(map.area, null, "a coordinate check has no boundary");
  assert.equal(map.zones.length, 1, "the same zone from two sources is drawn once");
  assert.equal(map.zones[0].type, "OTHER_OFFICIAL");
  assert.equal(map.zones[0].freshness, "stale");
  assert.equal(map.zones[0].rings[0].length, 5);
  assert.deepEqual(map.incidents.map(({ name, lat, lon }) => ({ name, lat, lon })), [{ name: "TEST RIDGE", lat: 37.31235, lon: -119.60123 }]);
  assert.equal(result.context.nearbyIncidents[0].lat, 37.31235, "incident coordinates are in the result for other sites' maps");
});

test("live map: no map data for a check that fails before the zones are read", async () => {
  const maps = [];
  const result = await live.checkLiveLocationRisk("Atlantis", { fetch: async () => { throw new Error("no network expected"); }, onMapData: (data) => maps.push(data) });
  assert.equal(result.status, "UNKNOWN");
  assert.deepEqual(maps, []);
});
