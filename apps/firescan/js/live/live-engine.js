// FireScan's live check (ADR-017): the same FireRiskResult and the same three statuses as
// fixture mode, built from official public services read at the moment of the check.
//
// Rules, in order:
// 1. A point outside California, or a query naming no real place or coordinates, is
//    UNKNOWN, and nothing is fetched.
// 2. The area checked is the place's official Census boundary, read live (ADR-018), or the
//    point for coordinates and the few places without one. If the boundary cannot be read,
//    the result is UNKNOWN: a centre point alone could miss an order elsewhere in the place.
// 3. Every active zone that touches that area, in either zone source, is a signal:
//    Evacuation Order, Evacuation Warning, Shelter in Place, or Advisory (OTHER_OFFICIAL).
//    The source's own words are kept. Any signal makes the status RISK_SIGNAL_PRESENT.
//    A zone record older than SIGNAL_STALE_AFTER_DAYS is still reported, but marked stale.
// 4. NO_IDENTIFIED_RISK needs all three of: the Cal OES inventory says the evacuation data
//    of every county the area touches is in use; both zone sources answered; neither has a
//    zone there.
// 5. Anything else is UNKNOWN, with its reasons. UNKNOWN never means safe.
// Nearby incidents (NIFC) are context only and never change the status.
import { distanceKm, PROXIMITY_NOTE, RESULT_SCHEMA_ID, SIGNAL_TYPES } from "../risk-engine.js";
import { epochToIso, layerLastEdit, queryLayer, readPlaceBoundary } from "./arcgis.js";
import { censusPlaces, PlaceIndex } from "../place-search.js";
import {
  CALIFORNIA_BOX,
  INCIDENTS_STALE_AFTER_HOURS,
  MAP_SIMPLIFY_DEGREES,
  LIVE_DISCLAIMER,
  LIVE_INCIDENT_CONTEXT_KM,
  BOUNDARY_SIMPLIFY_DEGREES,
  EXTRA_PLACES,
  FEATURED_PLACE_IDS,
  LIVE_SOURCES,
  REQUEST_TIMEOUT_MS,
  SIGNAL_STALE_AFTER_DAYS,
} from "./live-config.js";

/**
 * Official status text that is a signal. Advisory is an official public notice below a
 * Warning (ADR-017 decision 3), so it is a signal of type OTHER_OFFICIAL.
 */
const LIVE_SIGNAL_TYPES = { ...SIGNAL_TYPES, advisory: "OTHER_OFFICIAL" };

const NO_SIGNAL_STATUSES = new Set(["normal"]);

/**
 * Cut text to a contract length.
 *
 * :param value: Any value.
 * :param max: The maximum length.
 * :return: A string of at most max characters.
 */
function clip(value, max) {
  const text = String(value ?? "").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const PLACES = new PlaceIndex([...censusPlaces(), ...EXTRA_PLACES]);

/**
 * The result label for a place, saying what area is checked.
 *
 * :param place: An index entry.
 * :return: "Paradise, Butte County (real place, official city boundary)" or similar.
 */
function resultLabel(place) {
  const area = place.geoid ? `official ${place.kind} boundary` : "town centre";
  return `${place.label} (real place, ${area})`;
}

/**
 * List the featured live places, shown first in the place list.
 *
 * :return: [{placeId, name, county, label, lat, lon}].
 */
export function listLivePlaces() {
  return FEATURED_PLACE_IDS.map((id) => PLACES.byId.get(id)).map((place) => ({
    placeId: place.placeId, name: place.name, county: place.county, label: resultLabel(place), lat: place.lat, lon: place.lon,
  }));
}

/**
 * Every real place a live check knows by name, for search suggestions.
 *
 * :return: [{placeId, name, county, label, kind: "city"|"community"|"town"}], sorted by label.
 */
export function listAllLivePlaces() {
  return PLACES.places
    .map(({ placeId, name, county, label, geoid, kind }) => ({ placeId, name, county, label, kind: geoid ? kind : "town" }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Find the live place or the coordinates a free-text query names.
 *
 * :param query: A place id, a place name, a sentence naming one, or "lat, lon".
 * :return: {location} when exactly one place or one coordinate pair matches, else {reason}.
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
  const location = { locationId: place.placeId, label: resultLabel(place), county: place.county, lat: place.lat, lon: place.lon };
  if (place.geoid) location.geoid = place.geoid;
  return { location };
}

/**
 * Whether a point is inside the rough California box.
 *
 * :param point: {lat, lon}.
 * :return: True when inside.
 */
export function inCalifornia(point) {
  return point.lat >= CALIFORNIA_BOX.minLat && point.lat <= CALIFORNIA_BOX.maxLat && point.lon >= CALIFORNIA_BOX.minLon && point.lon <= CALIFORNIA_BOX.maxLon;
}

/**
 * Build a live SourceRef.
 *
 * :param source: An entry of LIVE_SOURCES.
 * :param read: {ok, error, updatedAt}.
 * :param retrievedAt: When FireScan read it.
 * :param freshness: "fresh", "stale" or "unknown".
 * :param note: A short note.
 * :return: The SourceRef.
 */
function sourceRef(source, read, retrievedAt, freshness, note) {
  const ref = {
    name: source.name,
    kind: source.kind,
    url: source.itemUrl,
    retrievedAt,
    mode: "live",
    freshness: read.ok ? freshness : "unknown",
    attribution: clip(source.attribution, 300),
    note: clip(read.ok ? note : `Could not be read: ${read.error.message}`, 300),
  };
  if (read.updatedAt) ref.updatedAt = read.updatedAt;
  return ref;
}

/**
 * Turn one zone feature into a signal, or a reason it cannot be one.
 *
 * :param source: The zone source.
 * :param attributes: The feature's attributes.
 * :param now: The current time in milliseconds.
 * :return: {signal}, {none: true} for a Normal zone, or {reason}.
 */
export function zoneSignal(source, attributes, now) {
  const fields = source.fields;
  const label = clip(attributes[fields.status], 120);
  const statusText = label.toLowerCase();
  if (!label) return { reason: "MALFORMED_RESPONSE" };
  if (NO_SIGNAL_STATUSES.has(statusText)) return { none: true };
  const type = LIVE_SIGNAL_TYPES[statusText];
  if (!type) return { reason: "UNRECOGNIZED_STATUS" };
  const signal = {
    type,
    officialLabel: label,
    zoneId: clip(attributes[fields.zoneId] || `record ${attributes.OBJECTID ?? "without id"}`, 80),
    sourceName: source.name,
  };
  const zoneName = clip(attributes[fields.zoneName], 200);
  if (zoneName) signal.zoneName = zoneName;
  const county = clip(attributes[fields.county], 80);
  if (county) signal.county = county;
  const updatedAt = epochToIso(attributes[fields.updated]);
  if (updatedAt) {
    signal.updatedAt = updatedAt;
    const ageDays = (now - Date.parse(updatedAt)) / 86400000;
    signal.freshness = ageDays > SIGNAL_STALE_AFTER_DAYS ? "stale" : "fresh";
    if (signal.freshness === "stale") {
      signal.note = clip(`This zone record was last updated ${updatedAt.slice(0, 10)}, more than ${SIGNAL_STALE_AFTER_DAYS} days ago. It is reported as the source publishes it; confirm with the county's official page before relying on it.`, 300);
    }
  } else {
    signal.freshness = "unknown";
    signal.note = "The source gives no update time for this zone record. Confirm with the county's official page.";
  }
  return { signal };
}

/**
 * Settle one promise into {ok, value} or {ok: false, error}.
 *
 * :param promise: The promise.
 * :return: The settled record.
 */
async function settle(promise) {
  try {
    return { ok: true, value: await promise };
  } catch (error) {
    return { ok: false, error: error && error.reason ? error : { reason: "SOURCE_UNAVAILABLE", message: String(error?.message || error) } };
  }
}

/**
 * Check one real California place or point against the live official sources.
 *
 * :param query: A live place id or name, a sentence naming one, or "lat, lon".
 * :param options: {fetch, now (ms or ISO), timeoutMs, signal, onMapData}. With onMapData,
 *   zone shapes are also read (simplified) and passed to it as {area, point, zones,
 *   incidents} for the page's map; the result itself never carries shapes (ADR-020).
 * :return: A FireRiskResult with mode "live". Never throws.
 */
export async function checkLiveLocationRisk(query, options = {}) {
  const fetchImpl = options.fetch || globalThis.fetch?.bind(globalThis);
  const nowMs = options.now === undefined ? Date.now() : (typeof options.now === "number" ? options.now : Date.parse(options.now));
  const retrievedAt = new Date(nowMs).toISOString();
  const request = { timeoutMs: options.timeoutMs || REQUEST_TIMEOUT_MS, signal: options.signal };
  const result = {
    schema: RESULT_SCHEMA_ID,
    status: "UNKNOWN",
    mode: "live",
    query: String(query || "").slice(0, 200),
    location: { resolved: false },
    signals: [],
    context: { nearbyIncidents: [], note: PROXIMITY_NOTE },
    unknownReasons: [],
    sources: [],
    scenarioTime: retrievedAt,
    disclaimer: LIVE_DISCLAIMER,
    generatedAt: retrievedAt,
  };
  const reasons = new Set();
  const finish = (status) => {
    result.status = status;
    result.unknownReasons = status === "NO_IDENTIFIED_RISK" ? [] : [...reasons].slice(0, 10);
    return result;
  };

  const resolved = resolveLivePlace(query);
  if (!resolved.location) {
    reasons.add(resolved.reason);
    return finish("UNKNOWN");
  }
  const location = resolved.location;
  result.location = { resolved: true, locationId: location.locationId, label: location.label, lat: location.lat, lon: location.lon };
  if (location.county) result.location.county = location.county;
  if (!inCalifornia(location)) {
    reasons.add("OUT_OF_COVERAGE");
    return finish("UNKNOWN");
  }
  if (typeof fetchImpl !== "function") {
    reasons.add("SOURCE_UNAVAILABLE");
    return finish("UNKNOWN");
  }

  const { calfireZones, caloesZones, coverage, incidents, placeBoundaries } = LIVE_SOURCES;
  const point = { lat: location.lat, lon: location.lon };
  // The area: the place's official boundary, or the point itself.
  let area = { point };
  let boundaryRead = null;
  if (location.geoid) {
    boundaryRead = await settle(readPlaceBoundary(fetchImpl, placeBoundaries, location.geoid, { ...request, simplifyDegrees: BOUNDARY_SIMPLIFY_DEGREES }));
    if (!boundaryRead.ok) {
      reasons.add(boundaryRead.error.reason);
      result.sources.push(sourceRef(placeBoundaries, boundaryRead, retrievedAt, "fresh", ""));
      return finish("UNKNOWN");
    }
    area = { polygon: boundaryRead.value };
  }
  const shapes = typeof options.onMapData === "function" ? { returnGeometry: true, simplifyDegrees: MAP_SIMPLIFY_DEGREES } : {};
  const [coverageRead, calfireRead, caloesRead, calfireMeta, caloesMeta, incidentRead, incidentMeta] = await Promise.all([
    settle(queryLayer(fetchImpl, coverage.layerUrl, area, { ...request, outFields: Object.values(coverage.fields) })),
    settle(queryLayer(fetchImpl, calfireZones.layerUrl, area, { ...request, ...shapes, outFields: ["OBJECTID", ...Object.values(calfireZones.fields)] })),
    settle(queryLayer(fetchImpl, caloesZones.layerUrl, area, { ...request, ...shapes, outFields: ["OBJECTID", ...Object.values(caloesZones.fields)] })),
    settle(layerLastEdit(fetchImpl, calfireZones.layerUrl, request)),
    settle(layerLastEdit(fetchImpl, caloesZones.layerUrl, request)),
    settle(queryLayer(fetchImpl, incidents.layerUrl, { point }, { ...request, where: "IncidentTypeCategory = 'WF'", distanceKm: LIVE_INCIDENT_CONTEXT_KM, returnGeometry: true, outFields: Object.values(incidents.fields) })),
    settle(layerLastEdit(fetchImpl, incidents.layerUrl, request)),
  ]);

  // Coverage: does this county's evacuation data feed the statewide layers?
  let covered = false;
  const coverageInfo = { ok: coverageRead.ok, error: coverageRead.error };
  let coverageNote = "";
  if (!coverageRead.ok) {
    reasons.add(coverageRead.error.reason);
  } else if (coverageRead.value.length === 0) {
    reasons.add("OUT_OF_COVERAGE");
    coverageNote = "No California county contains this place.";
  } else {
    // A place can touch more than one county; every one must publish its zones.
    const counties = coverageRead.value.map((feature) => feature.attributes);
    const name = (county) => clip(county[coverage.fields.county], 80);
    const inUse = (county) => county[coverage.fields.inUse] === "Yes" && county[coverage.fields.acquisition] === "Acquired";
    if (!result.location.county && name(counties[0])) result.location.county = name(counties[0]);
    covered = counties.every(inUse);
    const missing = counties.filter((county) => !inUse(county));
    const whose = (list) => `${list.map(name).join(" and ")} ${list.length > 1 ? "counties'" : "County's"}`;
    coverageNote = covered
      ? clip(`${whose(counties)} evacuation data is in use in the statewide layers.`, 300)
      : clip(`${whose(missing)} evacuation data is not in use in the statewide layers (${clip(missing[0][coverage.fields.acquisition] || "no status", 40)}), so no zone status can be confirmed there.`, 300);
    if (!covered) reasons.add("OUT_OF_COVERAGE");
  }

  // Zones, from both sources. Each source's records are listed under its own name, so a
  // zone both sources publish appears twice: two sources agreeing is evidence too.
  const seen = new Set();
  const mapZones = [];
  const drawn = new Set();
  for (const [source, read] of [[calfireZones, calfireRead], [caloesZones, caloesRead]]) {
    if (!read.ok) {
      reasons.add(read.error.reason);
      continue;
    }
    for (const feature of read.value) {
      const outcome = zoneSignal(source, feature.attributes, nowMs);
      if (outcome.reason) reasons.add(outcome.reason);
      if (!outcome.signal) continue;
      // One shape per zone on the map: Cal OES ids carry a "US-CA-XXX-" prefix.
      const shapeKey = `${outcome.signal.zoneId.replace(/^US-CA-[A-Z]+-/, "")}|${outcome.signal.type}`;
      if (Array.isArray(feature.geometry?.rings) && !drawn.has(shapeKey)) {
        drawn.add(shapeKey);
        mapZones.push({ zoneId: outcome.signal.zoneId, zoneName: outcome.signal.zoneName || "", type: outcome.signal.type, officialLabel: outcome.signal.officialLabel, freshness: outcome.signal.freshness, sourceName: source.name, rings: feature.geometry.rings });
      }
      const key = `${source.id}|${outcome.signal.zoneId}|${outcome.signal.type}`;
      if (seen.has(key) || result.signals.length >= 20) continue;
      seen.add(key);
      result.signals.push(outcome.signal);
    }
  }

  // Incidents: context only.
  const incidentFields = incidents.fields;
  if (incidentRead.ok) {
    result.context.nearbyIncidents = incidentRead.value
      .filter((feature) => feature.geometry && Number.isFinite(feature.geometry.x) && Number.isFinite(feature.geometry.y))
      .map((feature) => {
        const a = feature.attributes;
        const entry = {
          incidentId: clip(a[incidentFields.id] || `record ${a.OBJECTID ?? ""}`, 80),
          name: clip(a[incidentFields.name] || "Unnamed incident", 200),
          distanceKm: distanceKm(point, { lat: feature.geometry.y, lon: feature.geometry.x }),
          lat: Number(feature.geometry.y.toFixed(5)),
          lon: Number(feature.geometry.x.toFixed(5)),
          sourceName: incidents.name,
        };
        if (typeof a[incidentFields.acres] === "number" && a[incidentFields.acres] >= 0) entry.acres = a[incidentFields.acres];
        if (typeof a[incidentFields.contained] === "number" && a[incidentFields.contained] >= 0 && a[incidentFields.contained] <= 100) entry.containmentPct = a[incidentFields.contained];
        return entry;
      })
      .filter((entry) => entry.distanceKm <= LIVE_INCIDENT_CONTEXT_KM)
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 20);
  }

  // Sources, with their own update times.
  const zoneUpdated = (meta) => (meta.ok && meta.value ? meta.value : "");
  const zoneNote = (meta) => `Read live at the time shown. ${meta.ok && meta.value ? "The update time is the last change to the service's data; the layer lists only zones with an active status." : "The service did not say when its data last changed."}`;
  result.sources.push(sourceRef(calfireZones, { ...calfireRead, updatedAt: zoneUpdated(calfireMeta) }, retrievedAt, "fresh", zoneNote(calfireMeta)));
  result.sources.push(sourceRef(caloesZones, { ...caloesRead, updatedAt: zoneUpdated(caloesMeta) }, retrievedAt, "fresh", zoneNote(caloesMeta)));
  result.sources.push(sourceRef(coverage, coverageInfo, retrievedAt, "fresh", coverageNote || "Read live at the time shown."));
  if (boundaryRead) {
    result.sources.push(sourceRef(placeBoundaries, boundaryRead, retrievedAt, "fresh", `Zones are matched to ${location.label.replace(/ \(real place.*$/, "")}'s official boundary (simplified to about 200 m), so a zone listed may cover only part of the place. Find your own zone on your county's official evacuation page.`));
  }
  const incidentsUpdated = zoneUpdated(incidentMeta);
  const incidentAgeHours = incidentsUpdated ? (nowMs - Date.parse(incidentsUpdated)) / 3600000 : NaN;
  const incidentFreshness = Number.isFinite(incidentAgeHours) ? (incidentAgeHours > INCIDENTS_STALE_AFTER_HOURS ? "stale" : "fresh") : "unknown";
  result.sources.push(sourceRef(incidents, { ...incidentRead, updatedAt: incidentsUpdated }, retrievedAt, incidentFreshness, `Wildfires within ${LIVE_INCIDENT_CONTEXT_KM} km, context only. Prescribed burns are left out.`));

  if (shapes.returnGeometry) {
    options.onMapData({
      locationId: location.locationId,
      generatedAt: retrievedAt,
      area: area.polygon ? { rings: area.polygon.rings } : null,
      point,
      zones: mapZones,
      incidents: result.context.nearbyIncidents.map(({ name, lat, lon, acres, containmentPct, distanceKm: km }) => ({ name, lat, lon, acres, containmentPct, distanceKm: km })),
    });
  }

  if (result.signals.length) return finish("RISK_SIGNAL_PRESENT");
  const zonesAnswered = calfireRead.ok && caloesRead.ok;
  const clean = ![...reasons].some((reason) => reason !== "OUT_OF_COVERAGE") && covered;
  if (zonesAnswered && clean) return finish("NO_IDENTIFIED_RISK");
  return finish("UNKNOWN");
}
