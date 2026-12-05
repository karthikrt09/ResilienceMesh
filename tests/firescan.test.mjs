// FireScan unit and integration tests: the official template checks, the risk engine's
// three results and UNKNOWN reasons, and the shared bridge read validated against the
// FireRiskResult contract. Run: npm run test:unit
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  ROOT, bridgeActions, checkActionsMatchManifest, checkConsentFocus, checkNetworkIsValid,
  checkSharedWritesListExactCallers, loadSite, runReadTool,
} from "./support/site-kit.mjs";

const BASE = "http://localhost:8081";
const kit = await loadSite("firescan", "firescan", BASE);
const engine = await import(kit.url("js/risk-engine.js"));
const fixtures = await import(kit.url("js/fixtures.js"));
const { FIRE_RISK_RESULT_SCHEMA } = await import(kit.url("js/contracts/fire-risk-result.schema.js"));
const { validateData, checkSchema, ActionRegistry } = kit.runtime.actions;
const RETRIEVED = "2026-08-15T18:00:30Z";
const fixturesText = await readFile(path.join(ROOT, "contracts/fire-risk-result.schema.json"), "utf8");

/**
 * Check a location at the fixture scenario time, and check the result against the contract.
 *
 * :param query: The location query.
 * :return: The FireRiskResult.
 */
function check(query) {
  const result = engine.checkLocationRisk(query, { retrievedAt: RETRIEVED });
  validateData(FIRE_RISK_RESULT_SCHEMA, result, "result");
  return result;
}

test("template: network is valid and keeps its grounding and wildfire rules", () => {
  checkNetworkIsValid(kit, "This site cannot: issue official warnings or evacuation orders");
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

test("contract: the FireRiskResult schema uses only the runtime's schema subset", () => {
  assert.doesNotThrow(() => checkSchema(FIRE_RISK_RESULT_SCHEMA));
  const source = JSON.parse(fixturesText);
  assert.deepEqual(FIRE_RISK_RESULT_SCHEMA, source, "The app's contract copy differs from contracts/.");
});

test("risk: an official Evacuation Warning gives RISK_SIGNAL_PRESENT with sources and freshness", () => {
  const result = check("Is there a wildfire risk near Cedar Hollow?");
  assert.equal(result.status, "RISK_SIGNAL_PRESENT");
  assert.equal(result.location.locationId, "demo-cedar-hollow");
  assert.deepEqual(result.signals.map((s) => [s.type, s.zoneId]), [["EVACUATION_WARNING", "VEN-E014"]]);
  assert.deepEqual(result.unknownReasons, []);
  assert.equal(result.mode, "fixture");
  const zones = result.sources.find((s) => s.kind === "evacuation_zones");
  assert.equal(zones.updatedAt, "2026-08-15T17:55:00Z");
  assert.equal(zones.retrievedAt, RETRIEVED);
  assert.equal(zones.mode, "fixture");
  assert.equal(zones.freshness, "fresh");
  assert.ok(result.sources.some((s) => s.kind === "incidents"));
});

test("risk: a fresh covering feed with a Normal zone gives NO_IDENTIFIED_RISK, never 'safe'", () => {
  const result = check("demo-laurel-flats");
  assert.equal(result.status, "NO_IDENTIFIED_RISK");
  assert.deepEqual(result.signals, []);
  assert.ok(!/\bsafe\b/i.test(JSON.stringify(result).replace(/not .{0,40}safe|never .{0,20}safe/gi, "")));
});

test("risk: outside every feed's coverage is UNKNOWN / OUT_OF_COVERAGE", () => {
  const result = check("Granite Gap");
  assert.equal(result.status, "UNKNOWN");
  assert.deepEqual(result.unknownReasons, ["OUT_OF_COVERAGE"]);
});

test("risk: a stale feed is UNKNOWN / SOURCE_STALE even though its zone says Normal", () => {
  const result = check("Dry Creek Bend");
  assert.equal(result.status, "UNKNOWN");
  assert.deepEqual(result.unknownReasons, ["SOURCE_STALE"]);
  assert.equal(result.sources[0].freshness, "stale");
});

test("risk: unknown, empty and ambiguous locations are UNKNOWN with a reason", () => {
  assert.deepEqual(check("Springfield").unknownReasons, ["LOCATION_UNRESOLVED"]);
  assert.deepEqual(check("").unknownReasons, ["LOCATION_UNRESOLVED"]);
  const both = check("Cedar Hollow or Laurel Flats?");
  assert.equal(both.status, "UNKNOWN");
  assert.deepEqual(both.unknownReasons, ["LOCATION_AMBIGUOUS"]);
});

test("risk: an unrecognized zone status never becomes NO_IDENTIFIED_RISK", () => {
  const zone = fixtures.ZONE_FEEDS[0].zones[1];
  const saved = zone.status;
  zone.status = "Advisory Level Purple";
  try {
    const result = check("Laurel Flats");
    assert.equal(result.status, "UNKNOWN");
    assert.deepEqual(result.unknownReasons, ["UNRECOGNIZED_STATUS"]);
  } finally {
    zone.status = saved;
  }
});

test("risk: distance to a fire alone never sets a risk signal", () => {
  // Laurel Flats is within the incident context radius of the synthetic fire, yet its
  // zone is Normal: the incident is context only.
  const result = check("Laurel Flats");
  assert.ok(result.context.nearbyIncidents.length > 0);
  assert.equal(result.status, "NO_IDENTIFIED_RISK");
});

test("risk: freshness boundaries", () => {
  assert.equal(engine.freshnessOf("2026-08-15T17:30:00Z", "2026-08-15T18:00:00Z"), "fresh");
  assert.equal(engine.freshnessOf("2026-08-15T17:29:00Z", "2026-08-15T18:00:00Z"), "stale");
  assert.equal(engine.freshnessOf(undefined, "2026-08-15T18:00:00Z"), "unknown");
  assert.equal(engine.freshnessOf("not a time", "2026-08-15T18:00:00Z"), "unknown");
});

test("action: the front agent runs website_check_location_risk through the runtime", async () => {
  const receipt = await runReadTool(kit, "check_location_risk", { location: "Cedar Hollow" });
  assert.equal(receipt.status, "succeeded");
  assert.equal(receipt.result.status, "RISK_SIGNAL_PRESENT");
});

test("action: input schema refuses a missing or oversized location", async () => {
  const registry = new ActionRegistry();
  const { registerActions } = kit.siteActions;
  await registerActions({ register: registry.register.bind(registry, { base: BASE, network: "firescan" }) });
  const ref = `${BASE}/firescan#check_location_risk`;
  assert.throws(() => registry.prepare({ kind: "action", action: ref, arguments: {} }), /Missing arguments.location/);
  assert.throws(() => registry.prepare({ kind: "action", action: ref, arguments: { location: "x".repeat(201) } }), /Invalid/);
});

test("bridge: every action is a shared read with every site, and results pass outputSchema", async () => {
  const shared = await bridgeActions(kit);
  assert.deepEqual([...shared.keys()].sort(), ["check_live_location_risk", "check_location_risk", "list_demo_locations", "list_live_places"]);
  for (const definition of shared.values()) {
    assert.equal(definition.effect, "read");
    assert.equal(definition.availability, "bridge");
    assert.deepEqual(definition.callerOrigins, ["*"]);
  }
  // Run the shared read as a caller's registry would, with the runtime's outputSchema check.
  const registry = new ActionRegistry();
  const loaded = await import(kit.url("bridge/bridge-actions.js"));
  loaded.registerActions({ register: registry.register.bind(registry, { base: BASE, network: "firescan" }) });
  for (const location of ["demo-cedar-hollow", "demo-laurel-flats", "demo-granite-gap", "demo-dry-creek-bend", "nowhere"]) {
    const plan = registry.prepare({ kind: "action", action: `${BASE}/firescan#check_location_risk`, arguments: { location } });
    const [receipt] = await registry.execute(plan, async () => true, "t");
    assert.equal(receipt.status, "succeeded", `${location}: ${receipt.error}`);
    assert.ok(engine.STATUSES.includes(receipt.result.status));
  }
});

test("bridge: a result that breaks the contract is refused by the runtime's outputSchema check", async () => {
  const registry = new ActionRegistry();
  const { ActionDefinitions } = await import(kit.url("js/action-definitions.js"));
  const definition = ActionDefinitions.checkLocationRisk({ availability: "bridge", callerOrigins: ["*"] });
  definition.execute = () => ({ ...engine.checkLocationRisk("Cedar Hollow"), status: "PROBABLY_FINE" });
  registry.register({ base: BASE, network: "firescan" }, definition);
  const plan = registry.prepare({ kind: "action", action: `${BASE}/firescan#check_location_risk`, arguments: { location: "Cedar Hollow" } });
  const [receipt] = await registry.execute(plan, async () => true, "t");
  assert.equal(receipt.status, "unknown");
  assert.match(receipt.error, /Invalid result\.status/);
});

test("page: listDemoLocations gives four fictional places with fixture mode", async () => {
  const { App } = await import(kit.url("js/firescan-app.js"));
  const listed = App.page.listDemoLocations();
  assert.equal(listed.mode, "fixture");
  assert.equal(listed.locations.length, 4);
  for (const location of listed.locations) assert.match(location.label, /fictional/i);
});
