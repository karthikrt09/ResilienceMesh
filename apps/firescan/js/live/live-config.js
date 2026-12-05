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
 * Real California places for live checks: public town-centre coordinates of
 * wildfire-prone communities, no personal data. Each was checked against the Cal OES
 * county inventory on 2026-12-05 (the county named is the one containing the point). San
 * Francisco is included because its county publishes no evacuation data, so it shows an
 * honest UNKNOWN.
 */
export const LIVE_PLACES = [
  { placeId: "live-altadena", name: "Altadena", county: "Los Angeles", lat: 34.1897, lon: -118.1312 },
  { placeId: "live-auburn", name: "Auburn", county: "Placer", lat: 38.8966, lon: -121.0769 },
  { placeId: "live-big-bear-lake", name: "Big Bear Lake", county: "San Bernardino", lat: 34.2439, lon: -116.9114 },
  { placeId: "live-big-sur", name: "Big Sur", county: "Monterey", lat: 36.2704, lon: -121.8081 },
  { placeId: "live-boulder-creek", name: "Boulder Creek", county: "Santa Cruz", lat: 37.1261, lon: -122.1222 },
  { placeId: "live-calistoga", name: "Calistoga", county: "Napa", lat: 38.5788, lon: -122.5797 },
  { placeId: "live-chico", name: "Chico", county: "Butte", lat: 39.7285, lon: -121.8375 },
  { placeId: "live-clearlake", name: "Clearlake", county: "Lake", lat: 38.9582, lon: -122.6264 },
  { placeId: "live-grass-valley", name: "Grass Valley", county: "Nevada", lat: 39.2191, lon: -121.0611 },
  { placeId: "live-healdsburg", name: "Healdsburg", county: "Sonoma", lat: 38.6105, lon: -122.8692 },
  { placeId: "live-idyllwild", name: "Idyllwild", county: "Riverside", lat: 33.74, lon: -116.7189 },
  { placeId: "live-julian", name: "Julian", county: "San Diego", lat: 33.0786, lon: -116.602 },
  { placeId: "live-lake-arrowhead", name: "Lake Arrowhead", county: "San Bernardino", lat: 34.2483, lon: -117.1892 },
  { placeId: "live-malibu", name: "Malibu", county: "Los Angeles", lat: 34.0259, lon: -118.7798 },
  { placeId: "live-mariposa", name: "Mariposa", county: "Mariposa", lat: 37.4849, lon: -119.9663 },
  { placeId: "live-montecito", name: "Montecito", county: "Santa Barbara", lat: 34.4367, lon: -119.6321 },
  { placeId: "live-napa", name: "Napa", county: "Napa", lat: 38.2975, lon: -122.2869 },
  { placeId: "live-oakhurst", name: "Oakhurst", county: "Madera", lat: 37.328, lon: -119.6493 },
  { placeId: "live-ojai", name: "Ojai", county: "Ventura", lat: 34.448, lon: -119.2429 },
  { placeId: "live-oroville", name: "Oroville", county: "Butte", lat: 39.5138, lon: -121.5564 },
  { placeId: "live-paradise", name: "Paradise", county: "Butte", lat: 39.7596, lon: -121.6219 },
  { placeId: "live-placerville", name: "Placerville", county: "El Dorado", lat: 38.7296, lon: -120.7985 },
  { placeId: "live-ramona", name: "Ramona", county: "San Diego", lat: 33.0417, lon: -116.8681 },
  { placeId: "live-redding", name: "Redding", county: "Shasta", lat: 40.5865, lon: -122.3917 },
  { placeId: "live-san-francisco", name: "San Francisco", county: "San Francisco", lat: 37.7793, lon: -122.4193 },
  { placeId: "live-santa-rosa", name: "Santa Rosa", county: "Sonoma", lat: 38.4405, lon: -122.7144 },
  { placeId: "live-shaver-lake", name: "Shaver Lake", county: "Fresno", lat: 37.1035, lon: -119.3176 },
  { placeId: "live-south-lake-tahoe", name: "South Lake Tahoe", county: "El Dorado", lat: 38.9399, lon: -119.9772 },
  { placeId: "live-tehachapi", name: "Tehachapi", county: "Kern", lat: 35.1322, lon: -118.449 },
  { placeId: "live-thousand-oaks", name: "Thousand Oaks", county: "Ventura", lat: 34.1706, lon: -118.8376 },
  { placeId: "live-three-rivers", name: "Three Rivers", county: "Tulare", lat: 36.4388, lon: -118.9045 },
  { placeId: "live-yreka", name: "Yreka", county: "Siskiyou", lat: 41.7354, lon: -122.6345 },
].map((place) => ({ ...place, label: `${place.name}, ${place.county} County (real place, town centre)` }));

export const LIVE_DISCLAIMER = "Live public data from CAL FIRE, Cal OES and NIFC, read by your browser at the time shown. The agencies do not certify it, and FireScan is not an official warning service. Follow official emergency alerts and local authorities. Call 911 if you are in immediate danger.";
