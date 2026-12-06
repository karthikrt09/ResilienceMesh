// The shared map's data rules (ADR-020): only live, resolved results get a map; without
// FireScan's shapes, a map is built from the result's own point and incident coordinates.
// Run: npm run test:unit
import assert from "node:assert/strict";
import test from "node:test";
import { ZONE_STYLE, mapShapes } from "../shared/js/risk-map.js";

const live = {
  mode: "live",
  generatedAt: "2026-12-05T22:15:44.271Z",
  location: { resolved: true, locationId: "live-ojai", label: "Ojai, Ventura County (real place, official city boundary)", lat: 34.45, lon: -119.25 },
  context: { nearbyIncidents: [{ name: "A", lat: 34.5, lon: -119.3, distanceKm: 6 }, { name: "Old record", distanceKm: 9 }] },
};

test("map: demo, unresolved and missing results get no map", () => {
  assert.equal(mapShapes(null, null), null);
  assert.equal(mapShapes({ ...live, mode: "fixture" }, null), null, "demo places are fictional: no real map");
  assert.equal(mapShapes({ ...live, location: { resolved: false } }, null), null);
  assert.equal(mapShapes({ ...live, location: { ...live.location, lat: undefined } }, null), null);
});

test("map: without shapes, the result's point and located incidents are drawn", () => {
  const shapes = mapShapes(live, null);
  assert.deepEqual(shapes.point, { lat: 34.45, lon: -119.25 });
  assert.equal(shapes.area, null);
  assert.deepEqual(shapes.zones, []);
  assert.equal(shapes.zonesKnown, false, "no zone shapes were read, so the map must not say there are none");
  assert.deepEqual(shapes.incidents.map((incident) => incident.name), ["A"], "incidents without coordinates are left off");
});

test("map: FireScan's own shapes win, and every official zone type has a style", () => {
  const data = { area: { rings: [] }, point: { lat: 1, lon: 2 }, zones: [], incidents: [] };
  assert.deepEqual(mapShapes(live, data), { ...data, zonesKnown: true });
  assert.deepEqual(Object.keys(ZONE_STYLE).sort(), ["EVACUATION_ORDER", "EVACUATION_WARNING", "OTHER_OFFICIAL", "SHELTER_IN_PLACE"]);
});
