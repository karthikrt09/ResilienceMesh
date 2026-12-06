// ShelterFind unit and integration tests: the official template checks, the shelter
// engine's three outcomes, capacity KNOWN/UNKNOWN/STALE, needs filtering, and the shared
// bridge reads validated against the ShelterResult and CapacityCheck contracts.
// Run: npm run test:unit
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  ROOT, bridgeActions, checkActionsMatchManifest, checkConsentFocus, checkNetworkIsValid,
  checkSharedWritesListExactCallers, loadSite, runReadTool,
} from "./support/site-kit.mjs";

const BASE = "http://localhost:8083";
const kit = await loadSite("shelterfind", "shelterfind", BASE);
const engine = await import(kit.url("js/shelter-engine.js"));
const fixtures = await import(kit.url("js/fixtures.js"));
const { PlaceIndex, censusPlaces } = await import(kit.url("js/place-search.js"));
const { SHELTER_RESULT_SCHEMA } = await import(kit.url("js/contracts/shelter-result.schema.js"));
const { CAPACITY_CHECK_SCHEMA } = await import(kit.url("js/contracts/capacity-check.schema.js"));
const { validateData, checkSchema, ActionRegistry } = kit.runtime.actions;
const RETRIEVED = "2026-08-15T18:00:30Z";
const places = new PlaceIndex(censusPlaces());

/**
 * Search at the fixture scenario time, and check the result against the contract.
 *
 * :param query: The location query.
 * :param options: Search options.
 * :return: The ShelterResult.
 */
function find(query, options = {}) {
  const result = engine.findOpenShelters(query, { retrievedAt: RETRIEVED, placeIndex: places, ...options });
  validateData(SHELTER_RESULT_SCHEMA, result, "result");
  return result;
}

test("template: network is valid and keeps its grounding and shelter rules", () => {
  checkNetworkIsValid(kit, "This site cannot: reserve, hold or book shelter space");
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

test("contract: both schemas use only the runtime's schema subset and match contracts/", async () => {
  assert.doesNotThrow(() => checkSchema(SHELTER_RESULT_SCHEMA));
  assert.doesNotThrow(() => checkSchema(CAPACITY_CHECK_SCHEMA));
  assert.deepEqual(SHELTER_RESULT_SCHEMA, JSON.parse(await readFile(path.join(ROOT, "contracts/shelter-result.schema.json"), "utf8")));
  assert.deepEqual(CAPACITY_CHECK_SCHEMA, JSON.parse(await readFile(path.join(ROOT, "contracts/capacity-check.schema.json"), "utf8")));
  // No reservation field anywhere: holds are Phase 4 and always simulated.
  assert.ok(!/reserv(ed|ation)Id|bookingId/i.test(JSON.stringify(SHELTER_RESULT_SCHEMA)));
});

test("shelters: Cedar Hollow lists open shelters nearest first, with sources and freshness", () => {
  const result = find("Find open shelters near Cedar Hollow");
  assert.equal(result.outcome, "RESULTS");
  assert.equal(result.location.locationId, "demo-cedar-hollow");
  assert.deepEqual(result.unknownReasons, []);
  const ids = result.shelters.map((s) => s.shelterId);
  assert.ok(!ids.includes("SF-VEN-04"), "A closed shelter is never listed as open.");
  assert.deepEqual([...ids].sort(), ["SF-VEN-01", "SF-VEN-02", "SF-VEN-03"]);
  const distances = result.shelters.map((s) => s.distanceKm);
  assert.deepEqual(distances, [...distances].sort((a, b) => a - b));
  assert.deepEqual(result.sources.map((s) => [s.kind, s.mode, s.freshness, s.updatedAt, s.retrievedAt]),
    [["shelters", "fixture", "fresh", "2026-08-15T17:30:00Z", RETRIEVED]]);
});

test("capacity: published and recent is KNOWN, missing is UNKNOWN (never zero), old is STALE", () => {
  const byId = Object.fromEntries(find("demo-laurel-flats").shelters.map((s) => [s.shelterId, s]));
  assert.deepEqual(byId["SF-VEN-01"].capacity, { state: "KNOWN", published: 250, population: 112, asOf: "2026-08-15T17:20:00Z" });
  assert.equal(byId["SF-VEN-02"].capacity.state, "UNKNOWN");
  assert.equal(byId["SF-VEN-02"].capacity.published, undefined);
  assert.equal(byId["SF-VEN-02"].capacity.population, undefined);
  assert.equal(byId["SF-VEN-03"].capacity.state, "STALE");
  assert.equal(byId["SF-VEN-03"].capacity.asOf, "2026-08-15T06:00:00Z");
});

test("needs: REQUIRED drops only a published NO; UNKNOWN stays, marked unknown", () => {
  const original = fixtures.SHELTER_FEEDS[0].shelters[0].pets;
  fixtures.SHELTER_FEEDS[0].shelters[0].pets = "NO";
  try {
    const result = find("Laurel Flats", { pets: "REQUIRED" });
    const ids = result.shelters.map((s) => s.shelterId);
    assert.ok(!ids.includes("SF-VEN-01"));
    assert.ok(ids.includes("SF-VEN-02"), "Unknown pet policy stays in the list.");
    assert.equal(result.shelters.find((s) => s.shelterId === "SF-VEN-02").pets, "UNKNOWN");
    assert.equal(result.query.needs.pets, "REQUIRED");
  } finally {
    fixtures.SHELTER_FEEDS[0].shelters[0].pets = original;
  }
});

test("needs: a radius with nothing inside is NO_PUBLISHED_MATCH, with a pointer to the official list", () => {
  const result = find("Cedar Hollow", { maxDistanceKm: 5 });
  assert.equal(result.outcome, "NO_PUBLISHED_MATCH");
  assert.deepEqual(result.shelters, []);
  assert.match(result.note, /does not mean there are none/);
});

test("shelters: a fresh list with no open shelter is NO_PUBLISHED_MATCH, not UNKNOWN", () => {
  const result = find("Granite Gap");
  assert.equal(result.outcome, "NO_PUBLISHED_MATCH");
  assert.equal(result.sources[0].freshness, "fresh");
});

test("shelters: a stale list is UNKNOWN / SOURCE_STALE and lists nothing as current", () => {
  const result = find("Dry Creek Bend");
  assert.equal(result.outcome, "UNKNOWN");
  assert.deepEqual(result.unknownReasons, ["SOURCE_STALE"]);
  assert.deepEqual(result.shelters, []);
  assert.equal(result.sources[0].freshness, "stale");
});

test("shelters: unresolved, ambiguous and uncovered locations are UNKNOWN with a reason", () => {
  assert.deepEqual(find("Springfield xyz").unknownReasons, ["LOCATION_UNRESOLVED"]);
  assert.deepEqual(find("").unknownReasons, ["LOCATION_UNRESOLVED"]);
  assert.deepEqual(find("Cedar Hollow or Laurel Flats?").unknownReasons, ["LOCATION_AMBIGUOUS"]);
  const saved = fixtures.SHELTER_FEEDS.splice(1, 1);
  try {
    assert.deepEqual(find("Granite Gap").unknownReasons, ["OUT_OF_COVERAGE"]);
  } finally {
    fixtures.SHELTER_FEEDS.splice(1, 0, ...saved);
  }
});

test("shelters: a real place resolves but is UNKNOWN / LIVE_SOURCE_NOT_ENABLED, no network", () => {
  const result = find("Paradise, Butte County");
  assert.equal(result.outcome, "UNKNOWN");
  assert.equal(result.location.resolved, true);
  assert.equal(result.location.county, "Butte");
  assert.deepEqual(result.unknownReasons, ["LIVE_SOURCE_NOT_ENABLED"]);
  assert.match(result.note, /official shelter list/);
  assert.deepEqual(result.sources, []);
});

test("details and capacity: by id, closed shelters are described as closed, unknown ids are refused", () => {
  const details = engine.getShelterDetails("sf-ven-04", { retrievedAt: RETRIEVED });
  validateData(SHELTER_RESULT_SCHEMA, details, "result");
  assert.equal(details.outcome, "RESULTS");
  assert.equal(details.shelters[0].publishedStatus, "Closed");
  assert.equal(details.shelters[0].distanceKm, undefined);
  const missing = engine.getShelterDetails("SF-NOPE", { retrievedAt: RETRIEVED });
  validateData(SHELTER_RESULT_SCHEMA, missing, "result");
  assert.deepEqual(missing.unknownReasons, ["SHELTER_NOT_FOUND"]);

  const known = engine.checkPublishedCapacity("SF-VEN-01", { retrievedAt: RETRIEVED });
  const unknown = engine.checkPublishedCapacity("SF-VEN-02", { retrievedAt: RETRIEVED });
  const stale = engine.checkPublishedCapacity("SF-BUT-01", { retrievedAt: RETRIEVED });
  const none = engine.checkPublishedCapacity("SF-NOPE", { retrievedAt: RETRIEVED });
  for (const result of [known, unknown, stale, none]) validateData(CAPACITY_CHECK_SCHEMA, result, "result");
  assert.equal(known.capacity.state, "KNOWN");
  assert.equal(unknown.capacity.state, "UNKNOWN");
  assert.deepEqual(stale.unknownReasons, ["SOURCE_STALE"]);
  assert.equal(stale.capacity.state, "UNKNOWN");
  assert.equal(none.found, false);
  assert.deepEqual(none.unknownReasons, ["SHELTER_NOT_FOUND"]);
});

test("time: freshness windows for lists and capacity figures", () => {
  assert.equal(engine.ageOf("2026-08-15T16:00:00Z", fixtures.SCENARIO_TIME, fixtures.FEED_STALE_AFTER_MINUTES), "fresh");
  assert.equal(engine.ageOf("2026-08-15T15:59:00Z", fixtures.SCENARIO_TIME, fixtures.FEED_STALE_AFTER_MINUTES), "stale");
  assert.equal(engine.ageOf("bad", fixtures.SCENARIO_TIME, 10), "unknown");
  assert.equal(engine.capacityOf({ capacity: 10, capacityAsOf: "garbage" }, fixtures.SCENARIO_TIME).state, "STALE");
  assert.equal(engine.capacityOf({ capacity: -1 }, fixtures.SCENARIO_TIME).state, "UNKNOWN");
});

test("action: the front agent runs website_find_open_shelters through the runtime", async () => {
  const receipt = await runReadTool(kit, "find_open_shelters", { location: "Cedar Hollow" });
  assert.equal(receipt.status, "succeeded");
  assert.equal(receipt.result.outcome, "RESULTS");
});

test("action: input schema refuses a missing location and an out-of-range radius", async () => {
  const registry = new ActionRegistry();
  await kit.siteActions.registerActions({ register: registry.register.bind(registry, { base: BASE, network: "shelterfind" }) });
  const ref = `${BASE}/shelterfind#find_open_shelters`;
  assert.throws(() => registry.prepare({ kind: "action", action: ref, arguments: {} }), /Missing arguments.location/);
  assert.throws(() => registry.prepare({ kind: "action", action: ref, arguments: { location: "Cedar Hollow", maxDistanceKm: 500 } }), /Invalid/);
  assert.throws(() => registry.prepare({ kind: "action", action: ref, arguments: { location: "Cedar Hollow", pets: "MAYBE" } }), /Invalid/);
});

test("bridge: every read is shared with every site, and results pass outputSchema", async () => {
  const shared = await bridgeActions(kit);
  assert.deepEqual([...shared.keys()].sort(), ["check_published_capacity", "find_open_shelters", "get_shelter_details", "hold_demo_space", "list_demo_locations"]);
  shared.delete("hold_demo_space");
  for (const definition of shared.values()) {
    assert.equal(definition.effect, "read");
    assert.equal(definition.availability, "bridge");
    assert.deepEqual(definition.callerOrigins, ["*"]);
  }
  const registry = new ActionRegistry();
  const loaded = await import(kit.url("bridge/bridge-actions.js"));
  loaded.registerActions({ register: registry.register.bind(registry, { base: BASE, network: "shelterfind" }) });
  const calls = [
    ...["demo-cedar-hollow", "demo-laurel-flats", "demo-granite-gap", "demo-dry-creek-bend", "nowhere", "Fresno"].map((location) => ["find_open_shelters", { location }]),
    ["get_shelter_details", { shelterId: "SF-VEN-02" }],
    ["check_published_capacity", { shelterId: "SF-VEN-03" }],
    ["list_demo_locations", {}],
  ];
  for (const [action, args] of calls) {
    const plan = registry.prepare({ kind: "action", action: `${BASE}/shelterfind#${action}`, arguments: args });
    const [receipt] = await registry.execute(plan, async () => true, "t");
    assert.equal(receipt.status, "succeeded", `${action} ${JSON.stringify(args)}: ${receipt.error}`);
  }
});

test("bridge: a result that breaks the contract is refused by the runtime's outputSchema check", async () => {
  const registry = new ActionRegistry();
  const { ActionDefinitions } = await import(kit.url("js/action-definitions.js"));
  const definition = ActionDefinitions.findOpenShelters({ availability: "bridge", callerOrigins: ["*"] });
  definition.execute = () => ({ ...engine.findOpenShelters("Cedar Hollow"), outcome: "PROBABLY_ROOM" });
  registry.register({ base: BASE, network: "shelterfind" }, definition);
  const plan = registry.prepare({ kind: "action", action: `${BASE}/shelterfind#find_open_shelters`, arguments: { location: "Cedar Hollow" } });
  const [receipt] = await registry.execute(plan, async () => true, "t");
  assert.equal(receipt.status, "unknown");
  assert.match(receipt.error, /Invalid result\.outcome/);
});

test("page: listDemoLocations gives four fictional places with fixture mode", async () => {
  const { App } = await import(kit.url("js/shelterfind-app.js"));
  const listed = App.page.listDemoLocations();
  assert.equal(listed.mode, "fixture");
  assert.equal(listed.locations.length, 4);
  for (const location of listed.locations) assert.match(location.label, /fictional/i);
});
