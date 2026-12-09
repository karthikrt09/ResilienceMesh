// The wildfire map shown under a live result (ADR-020), shared by FireScan and
// ResilienceMesh. Basemap: USGS The National Map tiles (public domain, no key). Overlays:
// the place's official boundary, the evacuation zones that touch it (by official status),
// and nearby wildfire incidents. The map is orientation only: the written result stays
// the answer, and demo (fictional) places never get a real map.
const USGS = "https://basemap.nationalmap.gov/arcgis/rest/services";
const USGS_ABOUT = "https://www.usgs.gov/programs/national-geospatial-program/national-map";
const BASEMAPS = {
  Satellite: { path: "USGSImageryOnly", credit: `Imagery: USDA NAIP via <a href="${USGS_ABOUT}" rel="noopener">USGS The National Map</a>` },
  Topographic: { path: "USGSTopo", credit: `Basemap: <a href="${USGS_ABOUT}" rel="noopener">USGS The National Map</a>` },
};
export const ZONE_STYLE = {
  EVACUATION_ORDER: { color: "#ff4d4d", label: "Evacuation Order" },
  EVACUATION_WARNING: { color: "#ffb547", label: "Evacuation Warning" },
  SHELTER_IN_PLACE: { color: "#c77dff", label: "Shelter in Place" },
  OTHER_OFFICIAL: { color: "#ffe066", label: "Advisory or other official status" },
};
let leafletLoading = null;

/**
 * Load the self-hosted Leaflet once, on first use.
 *
 * :param doc: The document.
 * :return: The Leaflet namespace.
 */
function loadLeaflet(doc) {
  if (globalThis.L?.map) return Promise.resolve(globalThis.L);
  if (!leafletLoading) {
    leafletLoading = new Promise((resolve, reject) => {
      const css = doc.createElement("link");
      css.rel = "stylesheet";
      css.href = new URL("../vendor/leaflet/leaflet.css", import.meta.url).href;
      doc.head.append(css);
      const script = doc.createElement("script");
      script.src = new URL("../vendor/leaflet/leaflet.js", import.meta.url).href;
      script.onload = () => (globalThis.L?.map ? resolve(globalThis.L) : reject(new Error("Leaflet did not load.")));
      script.onerror = () => reject(new Error("Leaflet did not load."));
      doc.head.append(script);
    }).catch((error) => {
      leafletLoading = null;
      throw error;
    });
  }
  return leafletLoading;
}

/**
 * The shapes to draw for a result: the page's map data when FireScan read it, else what
 * the result itself carries (the place point and incidents with coordinates).
 *
 * :param result: A FireRiskResult.
 * :param mapData: FireScan's map data for this result, or null.
 * :return: {area, point, zones, incidents, zonesKnown}, or null when there is nothing to
 *   place. zonesKnown is false when the zone shapes were not read.
 */
export function mapShapes(result, mapData) {
  if (!result || result.mode !== "live" || !result.location?.resolved) return null;
  if (mapData) return { ...mapData, zonesKnown: true };
  const { lat, lon } = result.location;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const incidents = (result.context?.nearbyIncidents || [])
    .filter((incident) => Number.isFinite(incident.lat) && Number.isFinite(incident.lon));
  return { area: null, point: { lat, lon }, zones: [], incidents, zonesKnown: false };
}

/**
 * Make an element.
 *
 * :param doc: The document.
 * :param tag: The tag.
 * :param className: Classes.
 * :param text: Text content.
 * :return: The element.
 */
function el(doc, tag, className, text) {
  const element = doc.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/**
 * Turn ArcGIS rings ([lon, lat]) into Leaflet rings ([lat, lon]).
 *
 * :param rings: The rings.
 * :return: Leaflet's latlngs.
 */
function toLatLngs(rings) {
  return rings.map((ring) => ring.map(([x, y]) => [y, x]));
}

/**
 * Put the map box inside a rendered result, just above its nearby-incident context (or at
 * the end when there is none), so the map sits next to the answer it illustrates.
 *
 * :param mapBox: The map container.
 * :param resultBox: The rendered result.
 */
export function placeMapInResult(mapBox, resultBox) {
  // The map stays in view, above the folded details (ADR-029).
  const more = resultBox.querySelector(".result-more");
  const heading = resultBox.querySelector(".incidents-heading");
  if (more) more.before(mapBox);
  else if (heading) heading.before(mapBox);
  else resultBox.append(mapBox);
}

/**
 * Show the map for a result in a container, replacing any earlier map. Hides the
 * container when the result has nothing real to place.
 *
 * :param container: The element to fill.
 * :param options: {result, mapData, compact, moreLink: {href, text}}.
 * :return: A promise of true when a map is shown.
 */
export async function showRiskMap(container, { result, mapData = null, compact = false, moreLink = null }) {
  const doc = container.ownerDocument;
  container._riskMap?.remove();
  container._riskMap = null;
  const shapes = mapShapes(result, mapData);
  if (!shapes) {
    container.hidden = true;
    container.replaceChildren();
    return false;
  }
  container.hidden = false;
  const place = result.location.label.replace(/ \(real place.*$/, "");
  const head = el(doc, "div", "risk-map-head");
  head.append(el(doc, "h3", "risk-map-title", `Map · ${place}`));
  if (moreLink) {
    const link = el(doc, "a", "risk-map-more", moreLink.text);
    link.href = moreLink.href;
    link.rel = "noopener";
    head.append(link);
  }
  const canvas = el(doc, "div", `risk-map-canvas${compact ? " risk-map-compact" : ""}`);
  canvas.setAttribute("role", "region");
  canvas.setAttribute("aria-label", `Map of ${place}: ${shapes.area ? "official boundary, " : ""}${shapes.zones.length} evacuation zone${shapes.zones.length === 1 ? "" : "s"} and ${shapes.incidents.length} nearby wildfire incident${shapes.incidents.length === 1 ? "" : "s"}. The written result above has the same information.`);
  const legend = el(doc, "ul", "risk-map-legend");
  const note = el(doc, "p", "risk-map-note", "For orientation only: zone shapes are simplified, and the written result is the answer. Follow official instructions for your area.");
  container.replaceChildren(head, canvas, legend, note);

  let L;
  try {
    L = await loadLeaflet(doc);
  } catch {
    canvas.replaceChildren(el(doc, "p", "risk-map-error", "The map could not load. The result above is complete without it."));
    return false;
  }
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const map = L.map(canvas, { scrollWheelZoom: false, zoomAnimation: !reduced, fadeAnimation: !reduced, markerZoomAnimation: !reduced, attributionControl: true });
  container._riskMap = map;
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" rel="noopener">Leaflet</a>');
  const layers = {};
  for (const [name, base] of Object.entries(BASEMAPS)) {
    layers[name] = L.tileLayer(`${USGS}/${base.path}/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: 16, maxZoom: 18, attribution: base.credit, className: `risk-map-tiles risk-map-${name.toLowerCase()}` });
  }
  layers.Satellite.addTo(map);
  L.control.layers(layers, null, { position: "topright", collapsed: false }).addTo(map);
  L.control.scale({ imperial: true, metric: true }).addTo(map);

  // White keeps the place outline apart from the zone colours on both sites' themes.
  const accent = "#f4f8ff";
  const bounds = [];
  const legendItems = [];
  if (shapes.area) {
    const boundary = L.polygon(toLatLngs(shapes.area.rings), { color: accent, weight: 2.5, dashArray: "7 6", fillColor: accent, fillOpacity: 0.06, fillRule: "evenodd", interactive: false }).addTo(map);
    bounds.push(boundary.getBounds());
    legendItems.push(["risk-map-key-boundary", "Official place boundary", accent]);
  } else {
    L.circleMarker([shapes.point.lat, shapes.point.lon], { radius: 8, color: "#0b1b30", weight: 3, fillColor: accent, fillOpacity: 1 }).bindTooltip(place).addTo(map);
    bounds.push(L.latLng(shapes.point.lat, shapes.point.lon).toBounds(6000));
    legendItems.push(["risk-map-key-point", "Place checked", accent]);
  }
  const seenTypes = new Set();
  for (const zone of shapes.zones) {
    const style = ZONE_STYLE[zone.type] || ZONE_STYLE.OTHER_OFFICIAL;
    seenTypes.add(zone.type);
    const stale = zone.freshness === "stale";
    const shape = L.polygon(toLatLngs(zone.rings), { color: style.color, weight: 2, fillColor: style.color, fillOpacity: stale ? 0.18 : 0.32, dashArray: stale ? "4 4" : null, fillRule: "evenodd" }).addTo(map);
    shape.bindTooltip(`${zone.officialLabel} · zone ${zone.zoneId}${zone.zoneName ? ` (${zone.zoneName})` : ""}${stale ? " · stale record" : ""}`, { sticky: true });
    bounds.push(shape.getBounds());
  }
  for (const type of Object.keys(ZONE_STYLE)) {
    if (seenTypes.has(type)) legendItems.push(["risk-map-key-zone", ZONE_STYLE[type].label, ZONE_STYLE[type].color]);
  }
  if (shapes.zones.some((zone) => zone.freshness === "stale")) legendItems.push(["risk-map-key-stale", "Dashed: stale zone record", "#a7b6c9"]);
  for (const incident of shapes.incidents) {
    const icon = L.divIcon({ className: "risk-map-fire", html: "<span></span>", iconSize: [22, 22], iconAnchor: [11, 11] });
    const details = [incident.name, `${incident.distanceKm} km away`];
    if (Number.isFinite(incident.acres)) details.push(`${Math.round(incident.acres).toLocaleString("en-US")} acres`);
    if (Number.isFinite(incident.containmentPct)) details.push(`${incident.containmentPct}% contained`);
    L.marker([incident.lat, incident.lon], { icon, title: `Wildfire: ${incident.name}`, alt: `Wildfire: ${incident.name}` })
      .bindPopup(`<strong>${details[0].replace(/[<>&]/g, "")}</strong><br>${details.slice(1).join(" · ")}<br><span class="risk-map-popup-note">NIFC incident location · context only</span>`)
      .addTo(map);
  }
  if (shapes.incidents.length) legendItems.push(["risk-map-key-fire", "Wildfire incident (context only)", "#ff7a45"]);
  // Say "no zone" only when the zone shapes were read and the result agrees; a map built
  // from the result alone (ResilienceMesh) has no zone shapes to show.
  if (!shapes.zonesKnown) legendItems.push(["risk-map-key-point", "Zone shapes are on FireScan's full map; the result lists any zones", "#a7b6c9"]);
  else if (!shapes.zones.length && result.status === "NO_IDENTIFIED_RISK") legendItems.push(["risk-map-key-none", "No active evacuation zone touches this place in the sources", "#35d69a"]);

  for (const [className, text, color] of legendItems) {
    const item = el(doc, "li", className);
    const swatch = el(doc, "span", "risk-map-swatch");
    swatch.style.setProperty("--swatch", color);
    swatch.setAttribute("aria-hidden", "true");
    item.append(swatch, text);
    legend.append(item);
  }
  const all = bounds.reduce((acc, b) => acc.extend(b), L.latLngBounds(bounds[0].getSouthWest(), bounds[0].getNorthEast()));
  map.fitBounds(all, { padding: [24, 24], maxZoom: 14 });
  return true;
}
