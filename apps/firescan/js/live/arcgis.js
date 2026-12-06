// A minimal, read-only ArcGIS REST client for FireScan's live sources. It builds plain GET
// URLs (a form POST, which browsers send without a preflight, when a place boundary is too
// long for a URL), enforces a timeout, and sorts every failure into one of FireScan's UNKNOWN reasons,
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
 * :param options: {timeoutMs, signal, form}: form, when given, is sent as a urlencoded POST body.
 * :return: The parsed JSON.
 * :raises LiveSourceError: On timeout, network error, HTTP error or bad JSON.
 */
export async function getJson(fetchImpl, url, { timeoutMs = 8000, signal, form } = {}) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener?.("abort", onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    const init = form
      ? { method: "POST", body: form, headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" } }
      : { method: "GET", headers: { Accept: "application/json" } };
    response = await fetchImpl(url, { ...init, signal: controller.signal, credentials: "omit" });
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
 * Check an ArcGIS query answer and return its features.
 *
 * :param body: The parsed answer.
 * :return: The features' list of {attributes, geometry}.
 * :raises LiveSourceError: On an ArcGIS error body or a missing feature list.
 */
function featuresOf(body) {
  if (body && body.error) {
    throw new LiveSourceError("SOURCE_UNAVAILABLE", `The service reported an error (${String(body.error.code || "no code")}).`);
  }
  if (!body || !Array.isArray(body.features) || body.features.some((feature) => !feature || typeof feature.attributes !== "object" || feature.attributes === null)) {
    throw new LiveSourceError("MALFORMED_RESPONSE", "The service's answer had no valid feature list.");
  }
  return body.features;
}

/**
 * Query a feature layer for the features touching an area: a point or a polygon.
 *
 * :param fetchImpl: A fetch function.
 * :param layerUrl: The layer URL (…/FeatureServer/0).
 * :param area: {point: {lat, lon}} or {polygon: {rings}} in WGS84.
 * :param options: {outFields, where, distanceKm, returnGeometry, simplifyDegrees, timeoutMs, signal}.
 * :return: The features' list of {attributes, geometry}.
 * :raises LiveSourceError: As getJson, plus an ArcGIS error body or a missing feature list.
 */
export async function queryLayer(fetchImpl, layerUrl, area, options = {}) {
  const params = new URLSearchParams({
    where: options.where || "1=1",
    geometry: area.polygon
      ? JSON.stringify({ rings: area.polygon.rings, spatialReference: { wkid: 4326 } })
      : `${area.point.lon},${area.point.lat}`,
    geometryType: area.polygon ? "esriGeometryPolygon" : "esriGeometryPoint",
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
  if (options.returnGeometry && options.simplifyDegrees) {
    params.set("maxAllowableOffset", String(options.simplifyDegrees));
    params.set("geometryPrecision", "5");
  }
  const body = area.polygon
    ? await getJson(fetchImpl, `${layerUrl}/query`, { ...options, form: params.toString() })
    : await getJson(fetchImpl, `${layerUrl}/query?${params}`, options);
  return featuresOf(body);
}

/**
 * Query a feature layer for the features at one point.
 *
 * :param fetchImpl: A fetch function.
 * :param layerUrl: The layer URL.
 * :param point: {lat, lon} in WGS84.
 * :param options: As queryLayer.
 * :return: The features.
 */
export function queryAtPoint(fetchImpl, layerUrl, point, options = {}) {
  return queryLayer(fetchImpl, layerUrl, { point }, options);
}

/**
 * Read one Census place's official boundary, simplified.
 *
 * :param fetchImpl: A fetch function.
 * :param source: The place boundary source ({layerUrl, fields}).
 * :param geoid: The Census GEOID, seven digits.
 * :param options: {simplifyDegrees, timeoutMs, signal}.
 * :return: {rings} in WGS84.
 * :raises LiveSourceError: As queryLayer, or MALFORMED_RESPONSE when no usable polygon comes back.
 */
export async function readPlaceBoundary(fetchImpl, source, geoid, options = {}) {
  if (!/^\d{7}$/.test(String(geoid))) throw new LiveSourceError("MALFORMED_RESPONSE", "The place has no valid Census id.");
  const params = new URLSearchParams({
    where: `${source.fields.geoid} = '${geoid}'`,
    outFields: source.fields.geoid,
    returnGeometry: "true",
    outSR: "4326",
    maxAllowableOffset: String(options.simplifyDegrees || 0.002),
    geometryPrecision: "5",
    f: "json",
  });
  const features = featuresOf(await getJson(fetchImpl, `${source.layerUrl}/query?${params}`, options));
  const rings = features[0]?.geometry?.rings;
  const valid = Array.isArray(rings) && rings.length > 0 && rings.every((ring) => Array.isArray(ring) && ring.length >= 4 && ring.every((point) => Array.isArray(point) && point.length >= 2 && point.every(Number.isFinite)));
  if (features.length !== 1 || !valid) throw new LiveSourceError("MALFORMED_RESPONSE", "The boundary service did not return one usable place boundary.");
  return { rings };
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
