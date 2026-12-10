// FireWeather's rules (ADR-030): National Weather Service fire-weather alerts for one
// California place, as a FireWeatherResult. Pure functions; no DOM. The page, its
// assistant and other agent sites (through the bridge) all use these.
//
// The scope is always fire weather. A Red Flag Warning or a Fire Weather Watch is not a
// fire, an evacuation order or a warning to leave, so nothing here ever sets an
// evacuation status, and distance is never used: the NWS matches the point to its zones.
import { censusPlaces, PlaceIndex } from "./place-search.js";
import { ALERT_FEEDS, DEMO_LOCATIONS, SCENARIO_TIME } from "./fixtures.js";

export const RESULT_SCHEMA_ID = "fireweather.FireWeatherResult/v1";

/**
 * The two NWS events FireWeather reports. Any other event is ignored.
 */
export const FIRE_WEATHER_EVENTS = ["Red Flag Warning", "Fire Weather Watch"];

/**
 * The live source (docs/07, "FireWeather verification"). Open data, CORS "*".
 */
export const NWS_ALERTS = {
  name: "National Weather Service: active alerts (live)",
  endpoint: "https://api.weather.gov/alerts/active",
  url: "https://www.weather.gov/documentation/services-web-api",
  attribution: "National Weather Service (api.weather.gov). US government open data, free to use for any purpose.",
};

/**
 * A live answer whose service time is older than this is stale.
 */
export const LIVE_STALE_AFTER_MINUTES = 60;

/**
 * Per-request timeout for the live read.
 */
export const REQUEST_TIMEOUT_MS = 8000;

/**
 * A rough box around California; a point outside it is OUT_OF_COVERAGE, with no request.
 */
export const CALIFORNIA_BOX = { minLat: 32.4, maxLat: 42.1, minLon: -124.6, maxLon: -114.0 };

/**
 * Featured real places, offered first in the place list. Every other California city
 * and census-designated community is known by name too.
 */
export const FEATURED_PLACE_IDS = [
  "live-paradise", "live-malibu", "live-ojai", "live-santa-rosa", "live-redding", "live-big-bear-lake",
  "live-julian", "live-south-lake-tahoe", "live-altadena", "live-napa",
];

export const SCOPE_NOTE = "Fire weather only: a Red Flag Warning or Fire Weather Watch means fires can start and spread fast. It is not a fire, an evacuation order or a warning to leave. Check official evacuation alerts separately.";

export const NO_ALERT_NOTE = "No active Red Flag Warning or Fire Weather Watch in these sources. This does not mean there is no fire or no evacuation.";

export const DISCLAIMER = "Demonstration only. FireWeather is not an official warning service. Follow official emergency alerts and local authorities. Call 911 if you are in immediate danger.";

/**
 * Well-known communities that are not Census places (the same as FireScan's), checked at
 * a public town-centre point.
 */
export const EXTRA_PLACES = [
  { placeId: "live-big-sur", name: "Big Sur", county: "Monterey", lat: 36.2704, lon: -121.8081 },
  { placeId: "live-idyllwild", name: "Idyllwild", county: "Riverside", lat: 33.74, lon: -116.7189 },
];

const PLACES = new PlaceIndex([...censusPlaces(), ...EXTRA_PLACES]);

/**
 * Lowercase and collapse a query for demo-place matching.
 *
 * :param text: Any text.
 * :return: The normalized text.
 */
function normalize(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Cut text to a contract length.
 *
 * :param value: Any value.
 * :param max: The maximum length.
 * :return: A string of at most max characters.
 */
function clip(value, max) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Find the demo place a query names.
 *
 * :param query: A demo id, a demo place name, or a sentence naming one.
 * :return: {location} or {reason}.
 */
export function resolveDemoLocation(query) {
  const text = ` ${normalize(query)} `;
  const matches = DEMO_LOCATIONS.filter((location) =>
    text.includes(` ${normalize(location.locationId)} `) || text.includes(` ${normalize(location.name)} `));
  if (matches.length === 1) return { location: matches[0] };
  return { reason: matches.length ? "LOCATION_AMBIGUOUS" : "LOCATION_UNRESOLVED" };
}

/**
 * Find the real place, or the coordinates, a query names.
 *
 * :param query: A live place id or name, a sentence naming one, or "lat, lon".
 * :return: {location} or {reason}.
 */
export function resolveLivePlace(query) {
  const raw = String(query || "");
  const coordinates = raw.match(/(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/);
  if (coordinates) {
    const lat = Number(coordinates[1]);
    const lon = Number(coordinates[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      return { location: { locationId: `coords:${lat.toFixed(4)},${lon.toFixed(4)}`, label: `${lat.toFixed(4)}, ${lon.toFixed(4)} (coordinates)`, lat, lon } };
    }
  }
  const found = PLACES.find(raw);
  if (!found.place) return { reason: found.reason };
  const place = found.place;
  return {
    location: { locationId: place.placeId, label: `${place.label} (real place, checked at its centre point)`, county: place.county, lat: place.lat, lon: place.lon },
  };
}

/**
 * The featured real places.
 *
 * :return: [{placeId, name, county, label}].
 */
export function listLivePlaces() {
  return FEATURED_PLACE_IDS.map((id) => PLACES.byId.get(id)).filter(Boolean)
    .map(({ placeId, name, county, label }) => ({ placeId, name, county, label }));
}

/**
 * Every real place known by name, for search suggestions.
 *
 * :return: [{placeId, name, county, label, kind}].
 */
export function listAllLivePlaces() {
  return PLACES.places.map(({ placeId, name, county, label, kind }) => ({ placeId, name, county, label, kind: kind || "town" }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Whether a point is inside the rough California box.
 *
 * :param point: {lat, lon}.
 * :return: True when inside.
 */
export function inCalifornia(point) {
  return point.lat >= CALIFORNIA_BOX.minLat && point.lat <= CALIFORNIA_BOX.maxLat
    && point.lon >= CALIFORNIA_BOX.minLon && point.lon <= CALIFORNIA_BOX.maxLon;
}

/**
 * A result with nothing resolved yet.
 *
 * :param query: The query.
 * :param mode: "fixture" or "live".
 * :param generatedAt: The result time.
 * :param scenarioTime: The reference clock.
 * :return: A FireWeatherResult, status UNKNOWN.
 */
function emptyResult(query, mode, generatedAt, scenarioTime) {
  return {
    schema: RESULT_SCHEMA_ID,
    scope: "FIRE_WEATHER",
    status: "UNKNOWN",
    mode,
    query: String(query || "").slice(0, 200),
    location: { resolved: false },
    alerts: [],
    unknownReasons: [],
    sources: [],
    scopeNote: SCOPE_NOTE,
    scenarioTime,
    disclaimer: DISCLAIMER,
    generatedAt,
  };
}

/**
 * Copy a resolved place into the result's location.
 *
 * :param location: {locationId, label, county?, lat, lon}.
 * :return: The result location.
 */
function resultLocation(location) {
  const out = { resolved: true, locationId: location.locationId, label: location.label, lat: location.lat, lon: location.lon };
  if (location.county) out.county = location.county;
  return out;
}

/**
 * Whether an alert is still in force at a time. An unreadable expiry is not trusted.
 *
 * :param alert: {expires, ends?}.
 * :param now: Epoch milliseconds.
 * :return: True when in force.
 */
function inForce(alert, now) {
  const expires = Date.parse(alert.expires);
  return Number.isFinite(expires) && expires > now;
}

/**
 * Set the status from the alerts and reasons.
 *
 * :param result: The result being built.
 * :return: The result.
 */
function settle(result) {
  if (result.alerts.length) result.status = "RISK_SIGNAL_PRESENT";
  else result.status = result.unknownReasons.length ? "UNKNOWN" : "NO_IDENTIFIED_RISK";
  return result;
}

/**
 * Check a demo place against the synthetic feeds.
 *
 * :param query: A demo id, name or sentence naming one.
 * :param options: {retrievedAt}.
 * :return: A FireWeatherResult with mode "fixture".
 */
export function checkFixtureWeather(query, options = {}) {
  const retrievedAt = options.retrievedAt || new Date().toISOString();
  const result = emptyResult(query, "fixture", retrievedAt, SCENARIO_TIME);
  const resolved = resolveDemoLocation(query);
  if (!resolved.location) {
    result.unknownReasons.push(resolved.reason);
    return result;
  }
  result.location = resultLocation(resolved.location);
  const feed = ALERT_FEEDS.find((candidate) => candidate.feedId === resolved.location.feed);
  const source = {
    name: feed.name,
    kind: "fire_weather_alerts",
    retrievedAt,
    mode: "fixture",
    freshness: feed.unavailable ? "unknown" : "fresh",
    note: "Synthetic fixture data shaped like National Weather Service alerts. Times describe the demo scenario.",
  };
  if (feed.updatedAt) source.updatedAt = feed.updatedAt;
  result.sources.push(source);
  if (feed.unavailable) {
    result.unknownReasons.push("SOURCE_UNAVAILABLE");
    return result;
  }
  const now = Date.parse(SCENARIO_TIME);
  result.alerts = feed.alerts.filter((alert) => inForce(alert, now)).map((alert) => ({ ...alert, zones: [...alert.zones], sourceName: feed.name }));
  return settle(result);
}

/**
 * Turn one NWS alert feature into a contract alert, or null when it does not count:
 * not a fire-weather event, not "Actual", a cancellation, or no longer in force.
 *
 * :param feature: A GeoJSON feature from the alerts service.
 * :param now: Epoch milliseconds.
 * :return: The alert or null.
 * :raises Error: MALFORMED_RESPONSE when the feature has no properties.
 */
export function alertFromFeature(feature, now) {
  const p = feature?.properties;
  if (!p || typeof p !== "object") throw new Error("MALFORMED_RESPONSE");
  if (!FIRE_WEATHER_EVENTS.includes(p.event)) return null;
  if (p.status !== "Actual" || p.messageType === "Cancel") return null;
  if (!inForce(p, now)) return null;
  const zones = (Array.isArray(p.geocode?.UGC) ? p.geocode.UGC : (p.affectedZones || []).map((zone) => String(zone).split("/").pop()))
    .map((zone) => clip(zone, 20)).slice(0, 30);
  const alert = {
    event: p.event,
    headline: clip(p.headline || p.event, 300),
    zones,
    senderName: clip(p.senderName || "National Weather Service", 120),
    sent: clip(p.sent, 40),
    expires: clip(p.expires, 40),
    sourceName: NWS_ALERTS.name,
  };
  const optional = {
    nwsHeadline: [p.parameters?.NWSheadline?.[0], 300],
    areaDesc: [p.areaDesc, 300],
    effective: [p.effective, 40],
    onset: [p.onset, 40],
    ends: [p.ends, 40],
    severity: [p.severity, 20],
    certainty: [p.certainty, 20],
    urgency: [p.urgency, 20],
    description: [p.description, 800],
    instruction: [p.instruction, 500],
    alertId: [p.id, 200],
    url: [typeof feature.id === "string" && feature.id.startsWith("https://api.weather.gov/") ? feature.id : "", 500],
  };
  for (const [key, [value, max]] of Object.entries(optional)) {
    if (value) alert[key] = clip(value, max);
  }
  return alert;
}

/**
 * Read the NWS fire-weather alerts for a point, with a timeout.
 *
 * :param point: {lat, lon}.
 * :param options: {fetch, signal, timeoutMs}.
 * :return: The parsed JSON body.
 * :raises Error: SOURCE_UNAVAILABLE or MALFORMED_RESPONSE.
 */
async function readAlerts(point, options) {
  const fetcher = options.fetch || globalThis.fetch;
  const url = `${NWS_ALERTS.endpoint}?point=${point.lat.toFixed(4)},${point.lon.toFixed(4)}&event=${FIRE_WEATHER_EVENTS.map(encodeURIComponent).join(",")}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener?.("abort", onAbort);
  try {
    // A browser sends its own User-Agent, which the NWS accepts; a page cannot set one.
    const response = await fetcher(url, { headers: { Accept: "application/geo+json" }, signal: controller.signal });
    if (!response.ok) throw new Error("SOURCE_UNAVAILABLE");
    let body;
    try {
      body = await response.json();
    } catch {
      throw new Error("MALFORMED_RESPONSE");
    }
    if (!body || !Array.isArray(body.features)) throw new Error("MALFORMED_RESPONSE");
    return body;
  } catch (error) {
    throw new Error(error.message === "MALFORMED_RESPONSE" ? "MALFORMED_RESPONSE" : "SOURCE_UNAVAILABLE");
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener?.("abort", onAbort);
  }
}

/**
 * Check a real California place or point against the live NWS alerts.
 *
 * :param query: A live place id or name, a sentence naming one, or "lat, lon".
 * :param options: {fetch, now, signal, timeoutMs} for tests and the runtime.
 * :return: A FireWeatherResult with mode "live". Never throws.
 */
export async function checkLiveWeather(query, options = {}) {
  const now = options.now ?? Date.now();
  const retrievedAt = new Date(now).toISOString();
  const result = emptyResult(query, "live", retrievedAt, retrievedAt);
  const resolved = resolveLivePlace(query);
  if (!resolved.location) {
    result.unknownReasons.push(resolved.reason);
    return result;
  }
  result.location = resultLocation(resolved.location);
  if (!inCalifornia(resolved.location)) {
    result.unknownReasons.push("OUT_OF_COVERAGE");
    return result;
  }
  const source = { name: NWS_ALERTS.name, kind: "fire_weather_alerts", url: NWS_ALERTS.url, retrievedAt, mode: "live", freshness: "unknown", attribution: NWS_ALERTS.attribution };
  result.sources.push(source);
  let body;
  try {
    body = await readAlerts(resolved.location, options);
  } catch (error) {
    source.note = "The National Weather Service did not answer in time, or answered with an error.";
    result.unknownReasons.push(error.message);
    return result;
  }
  const updated = Date.parse(body.updated);
  if (Number.isFinite(updated)) {
    source.updatedAt = new Date(updated).toISOString();
    source.freshness = now - updated > LIVE_STALE_AFTER_MINUTES * 60000 ? "stale" : "fresh";
  }
  try {
    result.alerts = body.features.map((feature) => alertFromFeature(feature, now)).filter(Boolean).slice(0, 10);
  } catch {
    result.alerts = [];
    result.unknownReasons.push("MALFORMED_RESPONSE");
    return result;
  }
  if (!result.alerts.length && source.freshness !== "fresh") result.unknownReasons.push("SOURCE_STALE");
  if (!result.alerts.length && !result.unknownReasons.length) source.note = NO_ALERT_NOTE;
  return settle(result);
}

/**
 * Check any place: a demo place uses the fixtures; anything else is read live.
 *
 * :param query: A demo or real place, or "lat, lon".
 * :param options: Passed to the live check.
 * :return: A FireWeatherResult. Never throws.
 */
export async function checkFireWeather(query, options = {}) {
  if (/\bdemo-[a-z0-9-]+/i.test(String(query || "")) || resolveDemoLocation(query).location) {
    return checkFixtureWeather(query, options);
  }
  return checkLiveWeather(query, options);
}
