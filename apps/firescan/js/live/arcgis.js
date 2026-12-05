// A minimal, read-only ArcGIS REST client for FireScan's live sources. It builds plain GET
// URLs, enforces a timeout, and sorts every failure into one of FireScan's UNKNOWN reasons,
// so the rules engine never has to guess what went wrong.

/**
 * A failure that maps to one FireScan UNKNOWN reason.
 */
export class LiveSourceError extends Error {
  /**
   * :param reason: "SOURCE_UNAVAILABLE" or "MALFORMED_RESPONSE".
   * :param message: A short description for the result's source note.
   */
  constructor(reason, message) {
    super(message);
    this.reason = reason;
  }
}

/**
 * Fetch JSON from a URL with a timeout.
 *
 * :param fetchImpl: A fetch function (the browser's, or a test double).
 * :param url: The full URL.
 * :param options: {timeoutMs, signal}.
 * :return: The parsed JSON.
 * :raises LiveSourceError: On timeout, network error, HTTP error or bad JSON.
 */
export async function getJson(fetchImpl, url, { timeoutMs = 8000, signal } = {}) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener?.("abort", onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetchImpl(url, { method: "GET", signal: controller.signal, credentials: "omit", headers: { Accept: "application/json" } });
  } catch (error) {
    throw new LiveSourceError("SOURCE_UNAVAILABLE", controller.signal.aborted ? `No answer within ${Math.round(timeoutMs / 1000)} s.` : "The service could not be reached.");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.("abort", onAbort);
  }
  if (!response.ok) {
    throw new LiveSourceError("SOURCE_UNAVAILABLE", `The service answered HTTP ${response.status}.`);
  }
  try {
    return await response.json();
  } catch (error) {
    throw new LiveSourceError("MALFORMED_RESPONSE", "The service's answer was not valid JSON.");
  }
}

/**
 * Query a feature layer for the features at one point.
 *
 * :param fetchImpl: A fetch function.
 * :param layerUrl: The layer URL (…/FeatureServer/0).
 * :param point: {lat, lon} in WGS84.
 * :param options: {outFields, where, distanceKm, returnGeometry, timeoutMs, signal}.
 * :return: The features' list of {attributes, geometry}.
 * :raises LiveSourceError: As getJson, plus an ArcGIS error body or a missing feature list.
 */
export async function queryAtPoint(fetchImpl, layerUrl, point, options = {}) {
  const params = new URLSearchParams({
    where: options.where || "1=1",
    geometry: `${point.lon},${point.lat}`,
    geometryType: "esriGeometryPoint",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: (options.outFields || ["*"]).join(","),
    returnGeometry: options.returnGeometry ? "true" : "false",
    outSR: "4326",
    resultRecordCount: "50",
    f: "json",
  });
  if (options.distanceKm) {
    params.set("distance", String(options.distanceKm));
    params.set("units", "esriSRUnit_Kilometer");
  }
  const body = await getJson(fetchImpl, `${layerUrl}/query?${params}`, options);
  if (body && body.error) {
    throw new LiveSourceError("SOURCE_UNAVAILABLE", `The service reported an error (${String(body.error.code || "no code")}).`);
  }
  if (!body || !Array.isArray(body.features) || body.features.some((feature) => !feature || typeof feature.attributes !== "object" || feature.attributes === null)) {
    throw new LiveSourceError("MALFORMED_RESPONSE", "The service's answer had no valid feature list.");
  }
  return body.features;
}

/**
 * Read when a layer's data last changed, from its own metadata.
 *
 * :param fetchImpl: A fetch function.
 * :param layerUrl: The layer URL.
 * :param options: {timeoutMs, signal}.
 * :return: An ISO 8601 time, or "" when the layer does not say.
 * :raises LiveSourceError: As getJson.
 */
export async function layerLastEdit(fetchImpl, layerUrl, options = {}) {
  const body = await getJson(fetchImpl, `${layerUrl}?f=json`, options);
  const info = body && body.editingInfo;
  return epochToIso(info && (info.dataLastEditDate ?? info.lastEditDate));
}

/**
 * Turn an ArcGIS date (epoch milliseconds) into ISO 8601.
 *
 * :param value: The value from a date field.
 * :return: The ISO time, or "" when the value is not a usable date.
 */
export function epochToIso(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}
