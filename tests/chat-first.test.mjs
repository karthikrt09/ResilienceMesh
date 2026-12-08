// The chat-first layout's pure logic (ADR-026): which words of a question name a place, and
// which places the ask box suggests for them. The layout itself is checked in the browser
// tests (e2e/*.test.mjs).
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { ROOT } from "./support/site-kit.mjs";

const { placeQuery, suggestPlaces } = await import(pathToFileURL(path.join(ROOT, "shared/js/ask-suggest.js")).href);

const PLACES = [
  { id: "demo-cedar-hollow", name: "Cedar Hollow", county: "Ventura", kind: "demo" },
  { id: "demo-laurel-flats", name: "Laurel Flats", county: "Ventura", kind: "demo" },
  { id: "live-paradise", name: "Paradise", county: "Butte", kind: "city" },
  { id: "live-paramount", name: "Paramount", county: "Los Angeles", kind: "city" },
  { id: "live-cedar-ridge", name: "Cedar Ridge", county: "Tuolumne", kind: "community" },
];

test("placeQuery: the words after the last place word, or a short text", () => {
  assert.equal(placeQuery("Is there a fire risk near para"), "para");
  assert.equal(placeQuery("Find open shelters in Cedar Hollow?"), "cedar hollow");
  assert.equal(placeQuery("Paradise"), "paradise");
  assert.equal(placeQuery("risk at demo cedar"), "demo cedar");
  assert.equal(placeQuery("demo"), "demo");
});

test("placeQuery: no place yet means no suggestions", () => {
  assert.equal(placeQuery(""), "");
  assert.equal(placeQuery("Is there a wildfire risk near me?"), "");
  assert.equal(placeQuery("Is there a wildfire risk near"), "");
  assert.equal(placeQuery("near p"), "");
});

test("suggestPlaces: demo places first, then real places", () => {
  assert.deepEqual(suggestPlaces("cedar", PLACES).map((place) => place.id), ["demo-cedar-hollow", "live-cedar-ridge"]);
  assert.deepEqual(suggestPlaces("para", PLACES).map((place) => place.id), ["live-paradise", "live-paramount"]);
});

test("suggestPlaces: \"demo\" lists only the demo places", () => {
  assert.deepEqual(suggestPlaces("demo", PLACES).map((place) => place.id), ["demo-cedar-hollow", "demo-laurel-flats"]);
  assert.deepEqual(suggestPlaces("demo laurel", PLACES).map((place) => place.id), ["demo-laurel-flats"]);
});

test("suggestPlaces: nothing for an empty query or no match, and the limit holds", () => {
  assert.deepEqual(suggestPlaces("", PLACES), []);
  assert.deepEqual(suggestPlaces("zzz", PLACES), []);
  assert.equal(suggestPlaces("a", PLACES, { limit: 2 }).length, 2);
});
