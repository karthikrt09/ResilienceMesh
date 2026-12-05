#!/usr/bin/env node
// Builds shared/js/ca-places.js: every California Census place (incorporated cities and
// census-designated communities) with its official interior point and its county.
//
//   node tools/build-ca-places.mjs
//
// Run by hand when the official layers change; the output is committed, so pages and tests
// never call these services. Sources (California Department of Technology, public domain):
//   - "California 2025 Census Designated Places (CDPs)": NAME, GEOID, CLASSFP, INTPTLAT/LON.
//   - "California County Boundaries and Identifiers with Coastal Buffers": county polygons, used only to say which
//     county holds each place's interior point.
// Then run `node tools/sync.mjs` to copy the module into each app (ADR-018).
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "shared/js/ca-places.js");
const BASE = "https://services3.arcgis.com/uknczv4rpevve42E/arcgis/rest/services";
export const PLACES_SOURCE = {
  name: "California 2025 Census Designated Places (CDPs), California Department of Technology",
  layerUrl: `${BASE}/California_Census_Designated_Places_2025/FeatureServer/1`,
  itemUrl: "https://www.arcgis.com/home/item.html?id=3f3e21de274d42cd86921ba399f8bfad",
};
export const COUNTIES_SOURCE = {
  name: "California County Boundaries and Identifiers with Coastal Buffers, California Department of Technology",
  layerUrl: `${BASE}/California_County_Boundaries_and_Identifiers_with_Coastal_Buffers/FeatureServer/1`,
  itemUrl: "https://www.arcgis.com/home/item.html?id=28c9f9dd8c3d4eb5a534cb30ddb3ce39",
};

/**
 * Read every feature of an ArcGIS layer, page by page.
 *
 * :param layerUrl: The layer URL.
 * :param params: Extra query parameters.
 * :return: The features.
 */
async function readAll(layerUrl, params) {
  const features = [];
  for (let offset = 0; ; offset += 1000) {
    const query = new URLSearchParams({ where: "1=1", f: "json", resultOffset: String(offset), resultRecordCount: "1000", orderByFields: "OBJECTID", ...params });
    const response = await fetch(`${layerUrl}/query?${query}`);
    if (!response.ok) throw new Error(`${layerUrl}: HTTP ${response.status}`);
    const body = await response.json();
    if (body.error) throw new Error(`${layerUrl}: ${JSON.stringify(body.error)}`);
    features.push(...body.features);
    if (!body.exceededTransferLimit && body.features.length < 1000) return features;
  }
}

/**
 * Whether a point is inside a polygon given as ArcGIS rings (even-odd rule, so holes work).
 *
 * :param lon: Longitude.
 * :param lat: Latitude.
 * :param rings: The polygon's rings of [lon, lat].
 * :return: True when inside.
 */
export function inRings(lon, lat, rings) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/**
 * Turn a name into an id fragment.
 *
 * :param text: The name.
 * :return: Lowercase words joined by hyphens.
 */
export function slug(text) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/**
 * The area of a ring (shoelace; the sign is the winding direction).
 *
 * :param ring: [[lon, lat], ...].
 * :return: The signed area in square degrees.
 */
function ringArea(ring) {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) area += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  return area / 2;
}

/**
 * A point inside a place's largest land ring. The Census interior point is kept when it is
 * in that ring; it is not when a place also owns offshore islands (San Francisco's point is
 * on the Farallon Islands), so then the middle of the widest crossing of the ring's middle
 * latitude is used.
 *
 * :param rings: The place polygon's rings.
 * :param lon: The Census interior point's longitude.
 * :param lat: The Census interior point's latitude.
 * :return: {lon, lat, moved}.
 */
export function mainLandPoint(rings, lon, lat) {
  const main = rings.reduce((best, ring) => (Math.abs(ringArea(ring)) > Math.abs(ringArea(best)) ? ring : best));
  if (inRings(lon, lat, [main])) return { lon, lat, moved: false };
  const lats = main.map((point) => point[1]);
  const y = (Math.min(...lats) + Math.max(...lats)) / 2;
  const xs = [];
  for (let i = 0, j = main.length - 1; i < main.length; j = i++) {
    const [xi, yi] = main[i];
    const [xj, yj] = main[j];
    if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
  }
  xs.sort((a, b) => a - b);
  let best = [xs[0], xs[1]];
  for (let k = 0; k + 1 < xs.length; k += 2) if (xs[k + 1] - xs[k] > best[1] - best[0]) best = [xs[k], xs[k + 1]];
  return { lon: (best[0] + best[1]) / 2, lat: y, moved: true };
}

async function main() {
  const counties = (await readAll(COUNTIES_SOURCE.layerUrl, { outFields: "CDTFA_COUNTY", outSR: "4326", maxAllowableOffset: "0.0005", returnGeometry: "true" }))
    .map((feature) => ({ name: feature.attributes.CDTFA_COUNTY.replace(/ County$/, ""), rings: feature.geometry.rings }));
  // Offshore pieces are separate features of the same county.
  const countyNames = new Set(counties.map((county) => county.name));
  if (countyNames.size !== 58) throw new Error(`expected 58 counties, got ${countyNames.size}`);
  const raw = await readAll(PLACES_SOURCE.layerUrl, { outFields: "NAME,GEOID,CLASSFP,INTPTLAT,INTPTLON", outSR: "4326", maxAllowableOffset: "0.0002", returnGeometry: "true" });
  const places = [];
  const missing = [];
  const moved = [];
  for (const { attributes, geometry } of raw) {
    const point = mainLandPoint(geometry.rings, Number(attributes.INTPTLON), Number(attributes.INTPTLAT));
    if (point.moved) moved.push(attributes.NAME);
    const place = {
      geoid: attributes.GEOID,
      name: attributes.NAME,
      kind: attributes.CLASSFP.startsWith("C") ? "city" : "community",
      lat: Number(point.lat.toFixed(4)),
      lon: Number(point.lon.toFixed(4)),
    };
    place.county = counties.find((county) => inRings(place.lon, place.lat, county.rings))?.name;
    if (!place.county) missing.push(place.name);
    places.push(place);
  }
  if (missing.length) throw new Error(`no county for: ${missing.join(", ")}`);
  // Ids: live-<name>. When places share a name, the one incorporated city among them (if
  // exactly one is) keeps the plain id, so "Paradise" stays the Town of Paradise in Butte
  // County; every other one gets its county too.
  const byName = new Map();
  for (const place of places) byName.set(place.name, [...(byName.get(place.name) || []), place]);
  for (const group of byName.values()) {
    const cities = group.filter((place) => place.kind === "city");
    for (const place of group) {
      const plain = group.length === 1 || (cities.length === 1 && cities[0] === place);
      place.placeId = plain ? `live-${slug(place.name)}` : `live-${slug(place.name)}-${slug(place.county)}`;
    }
  }
  // "Spring Valley" in Lake County would be live-spring-valley-lake, the id of the place
  // "Spring Valley Lake": a county-suffixed id that collides says "-county" too.
  const plainIds = new Set(places.filter((place) => place.placeId === `live-${slug(place.name)}`).map((place) => place.placeId));
  for (const place of places) {
    if (place.placeId !== `live-${slug(place.name)}` && plainIds.has(place.placeId)) place.placeId = `${place.placeId}-county`;
  }
  if (new Set(places.map((place) => place.placeId)).size !== places.length) throw new Error("place ids are not unique");
  const nameCount = new Map([...byName].map(([name, group]) => [name, group.length]));
  places.sort((a, b) => a.name.localeCompare(b.name) || a.county.localeCompare(b.county));
  const rows = places.map((place) => `  ${JSON.stringify([place.placeId, place.name, place.county, place.lat, place.lon, place.kind === "city" ? 1 : 0, place.geoid])},`);
  const retrieved = new Date().toISOString().slice(0, 10);
  const text = `// Generated by tools/build-ca-places.mjs on ${retrieved}. Do not edit by hand.
// Every California Census place: incorporated cities and census-designated communities.
// Point: the Census interior point (a point inside the place, not an address).
// Sources (public domain), California Department of Technology:
//   ${PLACES_SOURCE.name}
//   ${PLACES_SOURCE.itemUrl}
//   ${COUNTIES_SOURCE.name} (county of the interior point)
//   ${COUNTIES_SOURCE.itemUrl}
export const CA_PLACES_SOURCE = ${JSON.stringify({ name: PLACES_SOURCE.name, url: PLACES_SOURCE.itemUrl, countySource: COUNTIES_SOURCE.name, countyUrl: COUNTIES_SOURCE.itemUrl, retrievedAt: retrieved, count: places.length })};

// [placeId, name, county, lat, lon, isIncorporatedCity, censusGeoid]
export const CA_PLACE_ROWS = [
${rows.join("\n")}
];
`;
  await writeFile(OUT, text);
  console.log(`Wrote ${places.length} places to ${path.relative(ROOT, OUT)}; ${[...nameCount.values()].filter((n) => n > 1).length} shared names; point moved to the main land area for: ${moved.join(", ")}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
