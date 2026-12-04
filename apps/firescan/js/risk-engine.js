// FireScan's risk rules. Pure functions: no DOM, no network, no clock unless one is given.
//
// The status vocabulary is fixed (ADR-006):
// - RISK_SIGNAL_PRESENT: an authoritative zone (here, a fixture standing in for one) with
//   an Order, Warning or Shelter in Place status covers the location.
// - NO_IDENTIFIED_RISK: the covering zone feed answered, is fresh, and flags nothing here.
// - UNKNOWN: anything else. Unknown is never rendered as safe.
// Incident proximity is context only and never changes the status.
import {
  DEMO_LOCATIONS,
  INCIDENT_CONTEXT_KM,
  INCIDENT_FEED,
  SCENARIO_TIME,
  STALE_AFTER_MINUTES,
  ZONE_FEEDS,
} from "./fixtures.js";

export const RESULT_SCHEMA_ID = "firescan.FireRiskResult/v1";

export const STATUSES = ["RISK_SIGNAL_PRESENT", "NO_IDENTIFIED_RISK", "UNKNOWN"];

export const UNKNOWN_REASONS = [
  "LOCATION_UNRESOLVED",
  "LOCATION_AMBIGUOUS",
  "OUT_OF_COVERAGE",
  "SOURCE_STALE",
  "SOURCE_UNAVAILABLE",
  "MALFORMED_RESPONSE",
  "UNRECOGNIZED_STATUS",
];

/**
 * Official zone status text mapped to signal types. Any other text that is not "Normal"
 * is unrecognized, and an unrecognized status makes the result UNKNOWN.
 */
export const SIGNAL_TYPES = {
  "evacuation order": "EVACUATION_ORDER",
  "evacuation warning": "EVACUATION_WARNING",
  "shelter in place": "SHELTER_IN_PLACE",
};

const NO_SIGNAL_STATUSES = new Set(["normal"]);

export const DISCLAIMER = "Demonstration only, using synthetic fixture data. FireScan is not an official warning service. Follow official emergency alerts and local authorities. Call 911 if you are in immediate danger.";

export const PROXIMITY_NOTE = "Nearby incidents are context only. Distance to a fire is not an evacuation determination.";

/**
 * Lower-case a string and turn every run of non-alphanumerics into one space.
 *
 * :param text: Any text.
 * :return: The normalized text, padded with spaces so whole-word matches are easy.
 */
function normalize(text) {
  return ` ${String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
}

/**
 * List the demonstration locations.
 *
 * :return: Copies of the locations, without coordinates hidden or changed.
 */
export function listDemoLocations() {
  return DEMO_LOCATIONS.map((location) => ({ ...location }));
}

/**
 * Find the one demonstration location a free-text query names, by id or by name.
 *
 * The query may be a bare id ("demo-cedar-hollow"), a name ("Cedar Hollow") or a whole
 * sentence that contains one ("Is there a wildfire risk near Cedar Hollow?").
 *
 * :param query: The location text.
 * :return: {location} when exactly one location matches, else {reason}.
 */
export function resolveLocation(query) {
  const text = normalize(query);
  const matches = DEMO_LOCATIONS.filter((location) =>
    text.includes(normalize(location.locationId)) || text.includes(normalize(location.name)));
  if (matches.length === 1) {
    return { location: matches[0] };
  }
  return { reason: matches.length ? "LOCATION_AMBIGUOUS" : "LOCATION_UNRESOLVED" };
}

/**
 * Great-circle distance in kilometres.
 *
 * :param a: A point with lat and lon.
 * :param b: Another point with lat and lon.
 * :return: The distance, rounded to one decimal place.
 */
export function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

/**
 * Whether a point lies inside a bounding box [minLat, minLon, maxLat, maxLon].
 *
 * :param point: A point with lat and lon.
 * :param box: The bounding box.
 * :return: True when inside or on the edge.
 */
function inBox(point, box) {
  return point.lat >= box[0] && point.lon >= box[1] && point.lat <= box[2] && point.lon <= box[3];
}

/**
 * Judge a feed's freshness against the reference clock.
 *
 * :param updatedAt: The feed's own update time (ISO 8601).
 * :param now: The reference time (ISO 8601).
 * :return: "fresh", "stale" or "unknown".
 */
export function freshnessOf(updatedAt, now) {
  const updated = Date.parse(updatedAt);
  const reference = Date.parse(now);
  if (!Number.isFinite(updated) || !Number.isFinite(reference)) {
    return "unknown";
  }
  return reference - updated > STALE_AFTER_MINUTES * 60000 ? "stale" : "fresh";
}

/**
 * Build a SourceRef for a fixture feed.
 *
 * :param feed: A zone feed or the incident feed.
 * :param kind: "evacuation_zones" or "incidents".
 * :param retrievedAt: When FireScan read the feed.
 * :param now: The reference clock for freshness.
 * :return: The SourceRef.
 */
function sourceRef(feed, kind, retrievedAt, now) {
  return {
    name: feed.name,
    kind: kind,
    updatedAt: feed.updatedAt,
    retrievedAt: retrievedAt,
    mode: "fixture",
    freshness: freshnessOf(feed.updatedAt, now),
    note: "Synthetic fixture data. Freshness is judged against the fixture scenario time.",
  };
}

/**
 * List incidents within the context radius of a location, nearest first.
 *
 * :param location: A resolved location.
 * :return: Incident context entries.
 */
export function findNearbyIncidents(location) {
  return INCIDENT_FEED.incidents
    .map((incident) => ({
      incidentId: incident.incidentId,
      name: incident.name,
      distanceKm: distanceKm(location, incident),
      acres: incident.acres,
      containmentPct: incident.containmentPct,
      sourceName: INCIDENT_FEED.name,
    }))
    .filter((incident) => incident.distanceKm <= INCIDENT_CONTEXT_KM)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

/**
 * Check one location for an authoritative risk signal.
 *
 * :param query: A location id, name or sentence naming one.
 * :param options: {now, retrievedAt}. now is the reference clock for freshness (fixture
 *   mode uses SCENARIO_TIME); retrievedAt is when the read happened (defaults to the
 *   real current time).
 * :return: A FireRiskResult.
 */
export function checkLocationRisk(query, options = {}) {
  const now = options.now || SCENARIO_TIME;
  const retrievedAt = options.retrievedAt || new Date().toISOString();
  const result = {
    schema: RESULT_SCHEMA_ID,
    status: "UNKNOWN",
    mode: "fixture",
    query: String(query || "").slice(0, 200),
    location: { resolved: false },
    signals: [],
    context: { nearbyIncidents: [], note: PROXIMITY_NOTE },
    unknownReasons: [],
    sources: [],
    scenarioTime: SCENARIO_TIME,
    disclaimer: DISCLAIMER,
    generatedAt: retrievedAt,
  };

  const resolved = resolveLocation(query);
  if (!resolved.location) {
    result.unknownReasons.push(resolved.reason);
    return result;
  }
  const location = resolved.location;
  result.location = {
    resolved: true,
    locationId: location.locationId,
    label: location.label,
    county: location.county,
    lat: location.lat,
    lon: location.lon,
  };
  result.context.nearbyIncidents = findNearbyIncidents(location);
  result.sources.push(sourceRef(INCIDENT_FEED, "incidents", retrievedAt, now));

  const feed = ZONE_FEEDS.find((candidate) => inBox(location, candidate.coverage));
  if (!feed) {
    result.unknownReasons.push("OUT_OF_COVERAGE");
    return result;
  }
  const zoneSource = sourceRef(feed, "evacuation_zones", retrievedAt, now);
  result.sources.unshift(zoneSource);
  if (zoneSource.freshness !== "fresh") {
    result.unknownReasons.push("SOURCE_STALE");
    return result;
  }

  for (const zone of feed.zones.filter((candidate) => inBox(location, candidate.bbox))) {
    const statusText = String(zone.status || "").trim().toLowerCase();
    if (NO_SIGNAL_STATUSES.has(statusText)) {
      continue;
    }
    const type = SIGNAL_TYPES[statusText];
    if (!type) {
      result.unknownReasons.push("UNRECOGNIZED_STATUS");
      continue;
    }
    result.signals.push({
      type: type,
      officialLabel: zone.status,
      zoneId: zone.zoneId,
      zoneName: zone.zoneName,
      county: zone.county,
      sourceName: feed.name,
    });
  }
  if (result.unknownReasons.length) {
    // An unrecognized status anywhere at this point means FireScan cannot vouch for
    // "no risk"; any recognized signals are still reported.
    result.status = result.signals.length ? "RISK_SIGNAL_PRESENT" : "UNKNOWN";
    return result;
  }
  result.status = result.signals.length ? "RISK_SIGNAL_PRESENT" : "NO_IDENTIFIED_RISK";
  return result;
}
