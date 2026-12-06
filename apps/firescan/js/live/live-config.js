// FireScan's live sources and live places (ADR-017). Every endpoint here was verified on
// 2026-12-05 (docs/07, "Phase 2 verification"): public ArcGIS services that send
// Access-Control-Allow-Origin: *, so a visitor's browser reads them directly. FireScan has
// no server and stores nothing.

/**
 * An active zone record whose own update time is older than this is reported as it is,
 * but marked stale, with advice to confirm with the county (ADR-017 decision 4).
 */
export const SIGNAL_STALE_AFTER_DAYS = 7;

/**
 * The incident feed is context only. Older than this, it is marked stale.
 */
export const INCIDENTS_STALE_AFTER_HOURS = 6;

/**
 * Radius for incident context, as in fixture mode.
 */
export const LIVE_INCIDENT_CONTEXT_KM = 50;

/**
 * Per-request timeout. Every request runs in parallel, so a check takes at most this long.
 */
export const REQUEST_TIMEOUT_MS = 8000;

/**
 * A rough box around California. A point outside it is OUT_OF_COVERAGE, without any
 * request. Inside it, the Cal OES county inventory decides.
 */
export const CALIFORNIA_BOX = { minLat: 32.4, maxLat: 42.1, minLon: -124.6, maxLon: -114.0 };

const ARCGIS_ITEM = "https://www.arcgis.com/home/item.html?id=";

/**
 * The live sources. "fields" maps FireScan's names to each layer's own field names.
 */
export const LIVE_SOURCES = {
  calfireZones: {
    id: "calfire-zones",
    name: "CAL FIRE: California Evacuation Status Zones (live)",
    kind: "evacuation_zones",
    layerUrl: "https://services5.arcgis.com/bz1uwWPKUInZBK94/arcgis/rest/services/California_Combined_Statewide_Evacuation_Public_View/FeatureServer/0",
    itemUrl: `${ARCGIS_ITEM}38ad47533c2f41e2a7b65d2934b47d6b`,
    attribution: "CAL FIRE (ITS.CALFIRE), California Evacuation Status Zones, public ArcGIS view. Zones from county sources and Genasys Protect.",
    fields: { status: "zone_status", zoneId: "zone_id", zoneName: "known_as", county: "county_name", updated: "last_updated", reason: "zone_status_reason" },
  },
  caloesZones: {
    id: "caloes-zones",
    name: "Cal OES: California Evacuation Aggregation Layer (live)",
    kind: "evacuation_zones",
    layerUrl: "https://services.arcgis.com/BLN4oKB0N1YSgvY8/arcgis/rest/services/CA_EVACUATIONS_CalOESHosted_view/FeatureServer/0",
    itemUrl: `${ARCGIS_ITEM}3ba86748155e4582954d6a0c217ecd3c`,
    attribution: "Cal OES, California Evacuation Aggregation Layer (Public Use). Cal OES does not verify or certify this information.",
    fields: { status: "STATUS", zoneId: "ZONE_ID", zoneName: "ZONE_NAME", county: "COUNTY", updated: "EDIT_DATE", reason: "PUBLIC_INFO" },
  },
  coverage: {
    id: "caloes-coverage",
    name: "Cal OES: County Evacuation Inventory (coverage, live)",
    kind: "evacuation_zones",
    layerUrl: "https://services.arcgis.com/BLN4oKB0N1YSgvY8/arcgis/rest/services/County_Evacuation_Inventory_Public/FeatureServer/0",
    itemUrl: "https://services.arcgis.com/BLN4oKB0N1YSgvY8/arcgis/rest/services/County_Evacuation_Inventory_Public/FeatureServer",
    attribution: "Cal OES, County Evacuation Inventory: which counties' evacuation data is in use.",
    fields: { county: "CountyName", inUse: "DataInUse", acquisition: "DataAcqStatus" },
  },
  placeBoundaries: {
    id: "cdt-places",
    name: "California Department of Technology: California 2025 Census Designated Places (live)",
    kind: "place_boundaries",
    layerUrl: "https://services3.arcgis.com/uknczv4rpevve42E/arcgis/rest/services/California_Census_Designated_Places_2025/FeatureServer/1",
    itemUrl: `${ARCGIS_ITEM}3f3e21de274d42cd86921ba399f8bfad`,
    attribution: "California Department of Technology, California 2025 Census Designated Places (US Census Bureau boundaries). Public domain.",
    fields: { geoid: "GEOID", name: "NAME" },
  },
  incidents: {
    id: "nifc-incidents",
    name: "NIFC WFIGS: Current Wildland Fire Incident Locations (live)",
    kind: "incidents",
    layerUrl: "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations_Current/FeatureServer/0",
    itemUrl: "https://data-nifc.opendata.arcgis.com/",
    attribution: "National Interagency Fire Center (WFIGS). Not a legal document; information may change.",
    fields: { id: "UniqueFireIdentifier", name: "IncidentName", acres: "IncidentSize", contained: "PercentContained", county: "POOCounty", category: "IncidentTypeCategory" },
  },
};

/**
 * How much the place boundary is simplified before it is sent to the zone services, in
 * degrees (about 200 m). Small enough to keep a large city's request near 10 KB.
 */
export const BOUNDARY_SIMPLIFY_DEGREES = 0.002;

/**
 * How much zone shapes are simplified when the page asks for them to draw a map (about
 * 50 m). Map shapes are for display only; the result never carries them (ADR-020).
 */
export const MAP_SIMPLIFY_DEGREES = 0.0005;

/**
 * Featured real places, shown first in the place list: wildfire-prone communities, plus
 * San Francisco, whose county publishes no evacuation data, so it shows an honest UNKNOWN.
 * Every id is a California Census place from ../ca-places.js (checked by tests), except the
 * EXTRA_PLACES below.
 */
export const FEATURED_PLACE_IDS = [
  "live-altadena", "live-auburn", "live-big-bear-lake", "live-big-sur", "live-boulder-creek", "live-calistoga",
  "live-chico", "live-clearlake", "live-grass-valley", "live-healdsburg", "live-idyllwild", "live-julian",
  "live-lake-arrowhead", "live-malibu", "live-mariposa", "live-montecito", "live-napa", "live-oakhurst",
  "live-ojai", "live-oroville", "live-paradise", "live-placerville", "live-ramona", "live-redding",
  "live-san-francisco", "live-santa-rosa", "live-shaver-lake", "live-south-lake-tahoe", "live-tehachapi",
  "live-thousand-oaks", "live-three-rivers", "live-yreka",
];

/**
 * Well-known communities that are not Census places, so they have no official boundary:
 * they are checked at a public town-centre point instead.
 */
export const EXTRA_PLACES = [
  { placeId: "live-big-sur", name: "Big Sur", county: "Monterey", lat: 36.2704, lon: -121.8081 },
  { placeId: "live-idyllwild", name: "Idyllwild", county: "Riverside", lat: 33.74, lon: -116.7189 },
];

export const LIVE_DISCLAIMER = "Live public data from CAL FIRE, Cal OES and NIFC, read by your browser at the time shown. The agencies do not certify it, and FireScan is not an official warning service. Follow official emergency alerts and local authorities. Call 911 if you are in immediate danger.";
