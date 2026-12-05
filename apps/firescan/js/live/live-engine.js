// FireScan's live check (ADR-017): the same FireRiskResult and the same three statuses as
// fixture mode, built from official public services read at the moment of the check.
//
// Rules, in order:
// 1. A point outside California, or a query naming no live place or coordinates, is
//    UNKNOWN, and nothing is fetched.
// 2. Every active zone that contains the point, in either zone source, is a signal:
//    Evacuation Order, Evacuation Warning, Shelter in Place, or Advisory (OTHER_OFFICIAL).
//    The source's own words are kept. Any signal makes the status RISK_SIGNAL_PRESENT.
//    A zone record older than SIGNAL_STALE_AFTER_DAYS is still reported, but marked stale.
// 3. NO_IDENTIFIED_RISK needs all three of: the Cal OES inventory says this county's
//    evacuation data is in use; both zone sources answered; neither has a zone here.
// 4. Anything else is UNKNOWN, with its reasons. UNKNOWN never means safe.
// Nearby incidents (NIFC) are context only and never change the status.
import { distanceKm, PROXIMITY_NOTE, RESULT_SCHEMA_ID, SIGNAL_TYPES } from "../risk-engine.js";
import { epochToIso, layerLastEdit, queryAtPoint } from "./arcgis.js";
import {
  CALIFORNIA_BOX,
  INCIDENTS_STALE_AFTER_HOURS,
  LIVE_DISCLAIMER,
  LIVE_INCIDENT_CONTEXT_KM,
  LIVE_PLACES,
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
 * Lower-case text and turn every run of non-alphanumerics into one space, padded.
 *
 * :param text: Any text.
 * :return: The normalized text.
 */
function normalize(text) {
  return ` ${String(text || "").toLowerCase().replace(/[^a-z0-9.-]+/g, " ").trim()} `;
}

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

/**
 * List the live places.
 *
 * :return: Copies of the places.
 */
export function listLivePlaces() {
  return LIVE_PLACES.map((place) => ({ ...place }));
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
  const text = normalize(raw);
  const matches = LIVE_PLACES.filter((place) => text.includes(normalize(place.placeId)) || text.includes(normalize(place.name)));
  // "South Lake Tahoe" also contains no other place; keep the longest name when one
  // match's name contains another's.
  const distinct = matches.filter((place) => !matches.some((other) => other !== place && normalize(other.name).includes(normalize(place.name))));
  if (distinct.length === 1) {
    const place = distinct[0];
    return { location: { locationId: place.placeId, label: place.label, county: place.county, lat: place.lat, lon: place.lon } };
  }
  return { reason: distinct.length ? "LOCATION_AMBIGUOUS" : "LOCATION_UNRESOLVED" };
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
 * :param options: {fetch, now (ms or ISO), timeoutMs, signal}.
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

  const { calfireZones, caloesZones, coverage, incidents } = LIVE_SOURCES;
  const point = { lat: location.lat, lon: location.lon };
  const [coverageRead, calfireRead, caloesRead, calfireMeta, caloesMeta, incidentRead, incidentMeta] = await Promise.all([
    settle(queryAtPoint(fetchImpl, coverage.layerUrl, point, { ...request, outFields: Object.values(coverage.fields) })),
    settle(queryAtPoint(fetchImpl, calfireZones.layerUrl, point, { ...request, outFields: ["OBJECTID", ...Object.values(calfireZones.fields)] })),
    settle(queryAtPoint(fetchImpl, caloesZones.layerUrl, point, { ...request, outFields: ["OBJECTID", ...Object.values(caloesZones.fields)] })),
    settle(layerLastEdit(fetchImpl, calfireZones.layerUrl, request)),
    settle(layerLastEdit(fetchImpl, caloesZones.layerUrl, request)),
    settle(queryAtPoint(fetchImpl, incidents.layerUrl, point, { ...request, where: "IncidentTypeCategory = 'WF'", distanceKm: LIVE_INCIDENT_CONTEXT_KM, returnGeometry: true, outFields: Object.values(incidents.fields) })),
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
    coverageNote = "No California county contains this point.";
  } else {
    const county = coverageRead.value[0].attributes;
    const name = clip(county[coverage.fields.county], 80);
    if (name && !result.location.county) result.location.county = name;
    covered = county[coverage.fields.inUse] === "Yes" && county[coverage.fields.acquisition] === "Acquired";
    coverageNote = covered
      ? `${name} County's evacuation data is in use in the statewide layers.`
      : `${name} County's evacuation data is not in use in the statewide layers (${clip(county[coverage.fields.acquisition] || "no status", 40)}), so no zone status can be confirmed here.`;
    if (!covered) reasons.add("OUT_OF_COVERAGE");
  }

  // Zones, from both sources. Each source's records are listed under its own name, so a
  // zone both sources publish appears twice: two sources agreeing is evidence too.
  const seen = new Set();
  for (const [source, read] of [[calfireZones, calfireRead], [caloesZones, caloesRead]]) {
    if (!read.ok) {
      reasons.add(read.error.reason);
      continue;
    }
    for (const feature of read.value) {
      const outcome = zoneSignal(source, feature.attributes, nowMs);
      if (outcome.reason) reasons.add(outcome.reason);
      if (!outcome.signal) continue;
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
  const incidentsUpdated = zoneUpdated(incidentMeta);
  const incidentAgeHours = incidentsUpdated ? (nowMs - Date.parse(incidentsUpdated)) / 3600000 : NaN;
  const incidentFreshness = Number.isFinite(incidentAgeHours) ? (incidentAgeHours > INCIDENTS_STALE_AFTER_HOURS ? "stale" : "fresh") : "unknown";
  result.sources.push(sourceRef(incidents, { ...incidentRead, updatedAt: incidentsUpdated }, retrievedAt, incidentFreshness, `Wildfires within ${LIVE_INCIDENT_CONTEXT_KM} km, context only. Prescribed burns are left out.`));

  if (result.signals.length) return finish("RISK_SIGNAL_PRESENT");
  const zonesAnswered = calfireRead.ok && caloesRead.ok;
  const clean = ![...reasons].some((reason) => reason !== "OUT_OF_COVERAGE") && covered;
  if (zonesAnswered && clean) return finish("NO_IDENTIFIED_RISK");
  return finish("UNKNOWN");
}
