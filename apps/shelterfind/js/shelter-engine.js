// ShelterFind's search rules. Pure functions: no DOM, no network, no clock unless given.
//
// Outcomes (ADR-023):
// - RESULTS: a fresh published list covers the location and has open shelters in range.
// - NO_PUBLISHED_MATCH: the fresh list covering the location has no open shelter in range
//   that meets the stated needs. It does not mean there are no shelters.
// - UNKNOWN: the location is unresolved, outside every list, the list is stale, or no live
//   shelter source is enabled for a real place. Unknown never means "no shelter needed".
// Missing capacity is UNKNOWN, never zero or full. Nothing here reserves anything.
import {
  CAPACITY_STALE_AFTER_MINUTES,
  DEFAULT_MAX_DISTANCE_KM,
  DEMO_LOCATIONS,
  FEED_STALE_AFTER_MINUTES,
  LARGEST_MAX_DISTANCE_KM,
  SCENARIO_TIME,
  SHELTER_FEEDS,
} from "./fixtures.js";

export const RESULT_SCHEMA_ID = "shelterfind.ShelterResult/v1";
export const CAPACITY_SCHEMA_ID = "shelterfind.CapacityCheck/v1";
export const OUTCOMES = ["RESULTS", "NO_PUBLISHED_MATCH", "UNKNOWN"];

export const DISCLAIMER = "Demonstration only, using synthetic fixture data. ShelterFind is not an official shelter service and reserves nothing. Confirm with your county's official shelter list and local authorities. Call 911 if you are in immediate danger.";

export const CAPACITY_UNKNOWN_NOTE = "Capacity not published. Call ahead or check the official list.";
export const CAPACITY_STALE_NOTE = "This capacity figure is old and may have changed. Call ahead.";
export const NO_LIVE_SOURCE_NOTE = "ShelterFind has no live shelter source enabled yet, so it cannot list shelters for real places. Check your county's official shelter list or call 211.";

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
 * :return: Copies of the locations.
 */
export function listDemoLocations() {
  return DEMO_LOCATIONS.map((location) => ({ ...location }));
}

/**
 * Find the one demonstration location a free-text query names, by id or by name.
 *
 * :param query: A bare id, a name, or a sentence containing one.
 * :return: {location} when exactly one matches, else {reason}.
 */
export function resolveLocation(query) {
  const text = normalize(query);
  const matches = DEMO_LOCATIONS.filter((location) =>
    text.includes(normalize(location.locationId)) || text.includes(normalize(location.name)));
  if (matches.length === 1) return { location: matches[0] };
  return { reason: matches.length ? "LOCATION_AMBIGUOUS" : "LOCATION_UNRESOLVED" };
}

/**
 * Great-circle distance in kilometres, rounded to one decimal place.
 *
 * :param a: A point with lat and lon.
 * :param b: Another point with lat and lon.
 * :return: The distance.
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
 * Whether a timestamp is older than a window, relative to the reference clock.
 *
 * :param timestamp: ISO 8601 time.
 * :param now: The reference time.
 * :param minutes: The window.
 * :return: "fresh", "stale" or "unknown".
 */
export function ageOf(timestamp, now, minutes) {
  const at = Date.parse(timestamp);
  const reference = Date.parse(now);
  if (!Number.isFinite(at) || !Number.isFinite(reference)) return "unknown";
  return reference - at > minutes * 60000 ? "stale" : "fresh";
}

/**
 * Build a SourceRef for a fixture shelter feed.
 *
 * :param feed: The feed.
 * :param retrievedAt: When ShelterFind read it.
 * :param now: The reference clock.
 * :return: The SourceRef.
 */
function sourceRef(feed, retrievedAt, now) {
  return {
    name: feed.name,
    kind: "shelters",
    recordId: feed.feedId,
    updatedAt: feed.updatedAt,
    retrievedAt: retrievedAt,
    mode: "fixture",
    freshness: ageOf(feed.updatedAt, now, FEED_STALE_AFTER_MINUTES),
    note: "Synthetic fixture data. Freshness is judged against the fixture scenario time.",
  };
}

/**
 * The capacity block for a shelter record.
 *
 * :param record: A fixture shelter.
 * :param now: The reference clock.
 * :return: {state, published?, population?, asOf?, note?}.
 */
export function capacityOf(record, now) {
  if (!Number.isInteger(record.capacity) || record.capacity < 0) {
    return { state: "UNKNOWN", note: CAPACITY_UNKNOWN_NOTE };
  }
  const block = { state: "KNOWN", published: record.capacity };
  if (Number.isInteger(record.population) && record.population >= 0) block.population = record.population;
  if (record.capacityAsOf) block.asOf = record.capacityAsOf;
  if (ageOf(record.capacityAsOf, now, CAPACITY_STALE_AFTER_MINUTES) !== "fresh") {
    block.state = "STALE";
    block.note = CAPACITY_STALE_NOTE;
  }
  return block;
}

/**
 * Turn a fixture record into a ShelterResult entry.
 *
 * :param record: A fixture shelter.
 * :param feed: Its feed.
 * :param now: The reference clock.
 * :param from: A reference location, or undefined for no distance.
 * :return: The entry.
 */
function shelterEntry(record, feed, now, from) {
  const entry = {
    shelterId: record.shelterId,
    name: record.name,
    address: record.address,
    lat: record.lat,
    lon: record.lon,
    publishedStatus: record.status,
    statusUpdatedAt: record.statusUpdatedAt,
    capacity: capacityOf(record, now),
    pets: record.pets,
    accessible: record.accessible,
    operator: record.operator,
    sourceName: feed.name,
  };
  if (from) entry.distanceKm = distanceKm(from, record);
  return entry;
}

/**
 * Whether an entry meets a stated need. UNKNOWN is kept, so a person can call and ask;
 * only a published NO is filtered out.
 *
 * :param value: "YES", "NO" or "UNKNOWN".
 * :param need: "ANY" or "REQUIRED".
 * :return: True to keep.
 */
function meets(value, need) {
  return need !== "REQUIRED" || value !== "NO";
}

/**
 * Normalize the search options.
 *
 * :param options: {maxDistanceKm, pets, accessible}.
 * :return: {maxDistanceKm, needs}.
 */
function searchOptions(options) {
  const distance = Number(options.maxDistanceKm);
  const maxDistanceKm = Number.isFinite(distance) && distance >= 1
    ? Math.min(distance, LARGEST_MAX_DISTANCE_KM)
    : DEFAULT_MAX_DISTANCE_KM;
  const need = (value) => (value === true || value === "REQUIRED" ? "REQUIRED" : "ANY");
  return { maxDistanceKm, needs: { pets: need(options.pets), accessible: need(options.accessible) } };
}

/**
 * Find open shelters near one location.
 *
 * :param query: A demo location id, name or sentence naming one; or a real place name when
 *   options.placeIndex is given.
 * :param options: {maxDistanceKm, pets, accessible, now, retrievedAt, placeIndex}.
 *   placeIndex (a PlaceIndex) lets a real California place resolve, so the answer can say
 *   plainly that no live source is enabled instead of "unresolved".
 * :return: A ShelterResult.
 */
export function findOpenShelters(query, options = {}) {
  const now = options.now || SCENARIO_TIME;
  const retrievedAt = options.retrievedAt || new Date().toISOString();
  const search = searchOptions(options);
  const result = {
    schema: RESULT_SCHEMA_ID,
    outcome: "UNKNOWN",
    mode: "fixture",
    query: { text: String(query || "").slice(0, 200), maxDistanceKm: search.maxDistanceKm, needs: search.needs },
    location: { resolved: false },
    shelters: [],
    unknownReasons: [],
    sources: [],
    scenarioTime: SCENARIO_TIME,
    disclaimer: DISCLAIMER,
    generatedAt: retrievedAt,
  };

  const resolved = resolveLocation(query);
  if (!resolved.location) {
    const real = resolved.reason === "LOCATION_UNRESOLVED" && options.placeIndex ? options.placeIndex.find(query) : null;
    if (real && real.place) {
      const place = real.place;
      result.location = { resolved: true, locationId: place.placeId, label: place.label, county: place.county, lat: place.lat, lon: place.lon };
      result.unknownReasons.push("LIVE_SOURCE_NOT_ENABLED");
      result.note = NO_LIVE_SOURCE_NOTE;
      return result;
    }
    result.unknownReasons.push(real && real.reason === "LOCATION_AMBIGUOUS" ? "LOCATION_AMBIGUOUS" : resolved.reason);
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

  const feed = SHELTER_FEEDS.find((candidate) => inBox(location, candidate.coverage));
  if (!feed) {
    result.unknownReasons.push("OUT_OF_COVERAGE");
    result.note = "No shelter list ShelterFind knows covers this place. Check your county's official shelter list.";
    return result;
  }
  const source = sourceRef(feed, retrievedAt, now);
  result.sources.push(source);
  if (source.freshness !== "fresh") {
    result.unknownReasons.push("SOURCE_STALE");
    result.note = "The shelter list for this area is out of date, so ShelterFind will not list it as current. Check your county's official shelter list.";
    return result;
  }

  result.shelters = feed.shelters
    .filter((record) => String(record.status).toLowerCase() === "open")
    .map((record) => shelterEntry(record, feed, now, location))
    .filter((entry) => entry.distanceKm <= search.maxDistanceKm)
    .filter((entry) => meets(entry.pets, search.needs.pets) && meets(entry.accessible, search.needs.accessible))
    .sort((a, b) => a.distanceKm - b.distanceKm);
  if (result.shelters.length) {
    result.outcome = "RESULTS";
  } else {
    result.outcome = "NO_PUBLISHED_MATCH";
    result.note = "No open shelter on the published list matches this search. That does not mean there are none: check your county's official shelter list or call 211.";
  }
  return result;
}

/**
 * Find a fixture shelter and its feed by id.
 *
 * :param shelterId: The id, e.g. SF-VEN-01 (any letter case).
 * :return: {record, feed} or null.
 */
function findRecord(shelterId) {
  const id = String(shelterId || "").trim().toUpperCase();
  for (const feed of SHELTER_FEEDS) {
    const record = feed.shelters.find((candidate) => candidate.shelterId === id);
    if (record) return { record, feed };
  }
  return null;
}

/**
 * Get one shelter's published details.
 *
 * :param shelterId: The shelter id.
 * :param options: {now, retrievedAt}.
 * :return: A ShelterResult with zero or one shelter. A closed shelter is still described,
 *   with its published status, so a person is not sent there unknowingly.
 */
export function getShelterDetails(shelterId, options = {}) {
  const now = options.now || SCENARIO_TIME;
  const retrievedAt = options.retrievedAt || new Date().toISOString();
  const result = {
    schema: RESULT_SCHEMA_ID,
    outcome: "UNKNOWN",
    mode: "fixture",
    query: { text: String(shelterId || "").slice(0, 200), maxDistanceKm: DEFAULT_MAX_DISTANCE_KM, needs: { pets: "ANY", accessible: "ANY" } },
    location: { resolved: false },
    shelters: [],
    unknownReasons: [],
    sources: [],
    scenarioTime: SCENARIO_TIME,
    disclaimer: DISCLAIMER,
    generatedAt: retrievedAt,
  };
  const found = findRecord(shelterId);
  if (!found) {
    result.unknownReasons.push("SHELTER_NOT_FOUND");
    result.note = "No shelter with that id is on any list ShelterFind knows.";
    return result;
  }
  const source = sourceRef(found.feed, retrievedAt, now);
  result.sources.push(source);
  if (source.freshness !== "fresh") {
    result.unknownReasons.push("SOURCE_STALE");
    result.note = "The shelter list this shelter is on is out of date. Check your county's official shelter list.";
    return result;
  }
  result.outcome = "RESULTS";
  result.shelters.push(shelterEntry(found.record, found.feed, now));
  return result;
}

/**
 * Check a shelter's published capacity.
 *
 * :param shelterId: The shelter id.
 * :param options: {now, retrievedAt}.
 * :return: A CapacityCheck.
 */
export function checkPublishedCapacity(shelterId, options = {}) {
  const now = options.now || SCENARIO_TIME;
  const retrievedAt = options.retrievedAt || new Date().toISOString();
  const result = {
    schema: CAPACITY_SCHEMA_ID,
    shelterId: String(shelterId || "").slice(0, 80),
    found: false,
    mode: "fixture",
    unknownReasons: [],
    sources: [],
    scenarioTime: SCENARIO_TIME,
    disclaimer: DISCLAIMER,
    generatedAt: retrievedAt,
  };
  const found = findRecord(shelterId);
  if (!found) {
    result.unknownReasons.push("SHELTER_NOT_FOUND");
    result.capacity = { state: "UNKNOWN", note: "No shelter with that id is on any list ShelterFind knows." };
    return result;
  }
  const source = sourceRef(found.feed, retrievedAt, now);
  result.found = true;
  result.shelterId = found.record.shelterId;
  result.name = found.record.name;
  result.publishedStatus = found.record.status;
  result.sources.push(source);
  if (source.freshness !== "fresh") {
    result.unknownReasons.push("SOURCE_STALE");
    result.capacity = { state: "UNKNOWN", note: "The shelter list is out of date, so its capacity is not reported. Call ahead." };
    return result;
  }
  result.capacity = capacityOf(found.record, now);
  return result;
}
