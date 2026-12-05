// The California place list (tools/build-ca-places.mjs output) and the place lookup both
// sites share (ADR-018). No network: the list ships with the pages.
import assert from "node:assert/strict";
import test from "node:test";
import { CA_PLACE_ROWS, CA_PLACES_SOURCE } from "../shared/js/ca-places.js";
import { censusPlaces, normalizeText, PlaceIndex, placeLabel } from "../shared/js/place-search.js";
import { FEATURED_PLACE_IDS, EXTRA_PLACES, CALIFORNIA_BOX } from "../apps/firescan/js/live/live-config.js";
import { inRings, mainLandPoint, slug } from "../tools/build-ca-places.mjs";

const places = censusPlaces();
const index = new PlaceIndex([...places, ...EXTRA_PLACES]);

test("places: every California Census place, with a unique id, a county, a Census id and a point in California", () => {
  assert.ok(places.length > 1600, `${places.length} places`);
  assert.equal(CA_PLACES_SOURCE.count, CA_PLACE_ROWS.length);
  assert.match(CA_PLACES_SOURCE.url, /^https:\/\/www\.arcgis\.com\//);
  assert.equal(new Set(places.map((place) => place.placeId)).size, places.length);
  assert.equal(new Set(places.map((place) => place.county)).size, 58);
  for (const place of places) {
    assert.match(place.placeId, /^live-[a-z0-9-]+$/);
    assert.match(place.geoid, /^06\d{5}$/);
    assert.ok(place.lat >= CALIFORNIA_BOX.minLat && place.lat <= CALIFORNIA_BOX.maxLat, place.name);
    assert.ok(place.lon >= CALIFORNIA_BOX.minLon && place.lon <= CALIFORNIA_BOX.maxLon, place.name);
  }
  assert.ok(places.filter((place) => place.kind === "city").length >= 480, "every incorporated city");
});

test("places: every featured place is in the list, and the extras are not Census places", () => {
  for (const id of FEATURED_PLACE_IDS) assert.ok(index.byId.has(id), id);
  const ids = new Set(places.map((place) => place.placeId));
  for (const extra of EXTRA_PLACES) assert.ok(!ids.has(extra.placeId), extra.placeId);
});

test("places: a name, 'name, county', a label or an id finds one place, in any letter case", () => {
  assert.equal(index.find("Porterville").place.placeId, "live-porterville");
  assert.equal(index.find("porterville").place.placeId, "live-porterville");
  assert.equal(index.find("Ojai, Ventura County").place.placeId, "live-ojai");
  assert.equal(index.find("ojai, ventura").place.placeId, "live-ojai");
  assert.equal(index.find(placeLabel({ name: "Bayview", county: "Humboldt" })).place.placeId, "live-bayview-humboldt");
  assert.equal(index.find("Check (live-burbank-santa-clara) please").place.county, "Santa Clara");
  assert.equal(index.find("Paso Robles").place.name, "El Paso de Robles (Paso Robles)");
  assert.equal(index.find("Fire near La Cañada Flintridge?").place.placeId, "live-la-canada-flintridge");
});

test("places: a shared name is the one incorporated city, else ambiguous until the county is given", () => {
  assert.equal(index.find("Paradise").place.county, "Butte");
  assert.equal(index.find("Burbank").place.county, "Los Angeles");
  assert.equal(index.find("Bayview").reason, "LOCATION_AMBIGUOUS");
  assert.equal(index.find("Is there an order in Bayview, Contra Costa County?").place.placeId, "live-bayview-contra-costa");
  assert.equal(index.find("Any evacuation in Malibu or Ojai?").reason, "LOCATION_AMBIGUOUS");
});

test("places: in a sentence a name counts only when capitalized, and a county name is not a place", () => {
  assert.equal(index.find("Is it likely there is a fire near the airport?").reason, "LOCATION_UNRESOLVED");
  assert.equal(index.find("Any fire near Likely?").place.placeId, "live-likely");
  assert.equal(index.find("Is there a wildfire risk near me?").reason, "LOCATION_UNRESOLVED");
  assert.equal(index.find("Is it safe in Fresno County?").reason, "LOCATION_UNRESOLVED");
  assert.equal(index.find("Evacuations in Ventura County near Ojai?").place.placeId, "live-ojai");
  assert.equal(index.find("").reason, "LOCATION_UNRESOLVED");
});

test("places: a request naming a demo place is never a real place", () => {
  assert.equal(index.find("Is there a wildfire risk near me? Location: Cedar Hollow (demo-cedar-hollow).").reason, "LOCATION_UNRESOLVED");
  assert.equal(index.find("Cedar Hollow (fictional), Ventura County").reason, "LOCATION_UNRESOLVED");
});

test("places build: point-in-polygon, the main-land point, and ids", () => {
  const square = [[[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]]];
  const withHole = [...square, [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]];
  assert.equal(inRings(5, 5, square), true);
  assert.equal(inRings(5, 5, withHole), false);
  assert.equal(inRings(11, 5, square), false);
  // An interior point on a small island moves into the largest ring.
  const island = [[20, 20], [20, 21], [21, 21], [21, 20], [20, 20]];
  const moved = mainLandPoint([square[0], island], 20.5, 20.5);
  assert.equal(moved.moved, true);
  assert.equal(inRings(moved.lon, moved.lat, square), true);
  assert.deepEqual(mainLandPoint(square, 3, 3), { lon: 3, lat: 3, moved: false });
  assert.equal(slug("La Cañada Flintridge"), "la-canada-flintridge");
  assert.equal(normalizeText("  Paradise,  BUTTE county "), "paradise butte county");
});
