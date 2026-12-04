// Synthetic fixture data for FireScan's deterministic judging mode.
//
// Everything here is invented for the demonstration: place names are fictional, zones and
// incidents do not exist, and the timestamps describe a fixed scenario, not the real world.
// Coordinates sit in real California counties only so distances and coverage look
// plausible. Nothing in this file describes real wildfire or evacuation conditions.

/**
 * The scenario clock. In fixture mode, freshness is judged against this time, so results
 * never drift from "fresh" to "stale" as real days pass and tests stay deterministic.
 */
export const SCENARIO_TIME = "2026-08-15T18:00:00Z";

/**
 * A zone feed older than this, relative to the scenario clock, is stale. Official
 * aggregated evacuation layers refresh every few minutes, so 30 minutes is conservative.
 */
export const STALE_AFTER_MINUTES = 30;

/**
 * Radius for incident context. Incidents inside it are listed as context only.
 */
export const INCIDENT_CONTEXT_KM = 50;

/**
 * Demonstration locations. Fictional names; every label says so.
 */
export const DEMO_LOCATIONS = [
  {
    locationId: "demo-cedar-hollow",
    name: "Cedar Hollow",
    label: "Cedar Hollow (fictional), Ventura County",
    county: "Ventura",
    lat: 34.47,
    lon: -119.2,
  },
  {
    locationId: "demo-laurel-flats",
    name: "Laurel Flats",
    label: "Laurel Flats (fictional), Ventura County",
    county: "Ventura",
    lat: 34.28,
    lon: -119.05,
  },
  {
    locationId: "demo-granite-gap",
    name: "Granite Gap",
    label: "Granite Gap (fictional), Inyo County",
    county: "Inyo",
    lat: 36.6,
    lon: -117.9,
  },
  {
    locationId: "demo-dry-creek-bend",
    name: "Dry Creek Bend",
    label: "Dry Creek Bend (fictional), Butte County",
    county: "Butte",
    lat: 39.7,
    lon: -121.6,
  },
];

/**
 * Synthetic evacuation-zone feeds, shaped like county feeds in a statewide aggregation.
 * Each feed covers a bounding box [minLat, minLon, maxLat, maxLon]. A location outside
 * every feed's coverage is out of coverage, which is UNKNOWN, never "no risk".
 */
export const ZONE_FEEDS = [
  {
    feedId: "fixture-zones-ventura",
    name: "Fixture: Synthetic Evacuation Zones (Ventura County demo feed)",
    updatedAt: "2026-08-15T17:55:00Z",
    coverage: [34.0, -119.6, 34.9, -118.6],
    zones: [
      {
        zoneId: "VEN-E014",
        zoneName: "Upper Cedar Canyon (synthetic)",
        county: "Ventura",
        status: "Evacuation Warning",
        bbox: [34.43, -119.26, 34.52, -119.14],
      },
      {
        zoneId: "VEN-E022",
        zoneName: "Laurel Valley (synthetic)",
        county: "Ventura",
        status: "Normal",
        bbox: [34.24, -119.1, 34.32, -119.0],
      },
    ],
  },
  {
    feedId: "fixture-zones-butte",
    name: "Fixture: Synthetic Evacuation Zones (Butte County demo feed)",
    // Deliberately stale against SCENARIO_TIME: shows that stale data gives UNKNOWN.
    updatedAt: "2026-08-15T09:10:00Z",
    coverage: [39.4, -122.0, 40.1, -121.2],
    zones: [
      {
        zoneId: "BUT-E031",
        zoneName: "Dry Creek (synthetic)",
        county: "Butte",
        status: "Normal",
        bbox: [39.65, -121.65, 39.75, -121.55],
      },
    ],
  },
];

/**
 * Synthetic incident feed. Incidents are context; they never set the risk status.
 */
export const INCIDENT_FEED = {
  feedId: "fixture-incidents",
  name: "Fixture: Synthetic Wildfire Incidents",
  updatedAt: "2026-08-15T17:40:00Z",
  incidents: [
    {
      incidentId: "FIX-2026-0815-01",
      name: "Synthetic Ridge Fire",
      lat: 34.5,
      lon: -119.25,
      acres: 1840,
      containmentPct: 15,
    },
  ],
};
