// Synthetic fixture data for ShelterFind's deterministic judging mode.
//
// Everything here is invented for the demonstration: shelters, addresses, operators,
// capacities and timestamps do not exist. Coordinates sit in real California counties only
// so distances look plausible. Nothing here describes real shelters or real availability.
// The demonstration locations are the same fictional places FireScan uses, so the two
// sites agree when ResilienceMesh asks both about one place; ShelterFind keeps its own copy
// because each site is independent (ADR-011).

/**
 * The scenario clock, the same as FireScan's. Freshness is judged against it in fixture
 * mode, so results never drift as real days pass.
 */
export const SCENARIO_TIME = "2026-08-15T18:00:00Z";

/** A shelter feed older than this, relative to the scenario clock, is stale. */
export const FEED_STALE_AFTER_MINUTES = 120;

/** A published capacity figure older than this is shown as STALE, not as current. */
export const CAPACITY_STALE_AFTER_MINUTES = 360;

/** Default and largest search radius, in kilometres. */
export const DEFAULT_MAX_DISTANCE_KM = 40;
export const LARGEST_MAX_DISTANCE_KM = 100;

/** Demonstration locations. Fictional names; every label says so. */
export const DEMO_LOCATIONS = [
  { locationId: "demo-cedar-hollow", name: "Cedar Hollow", label: "Cedar Hollow (fictional), Ventura County", county: "Ventura", lat: 34.47, lon: -119.2 },
  { locationId: "demo-laurel-flats", name: "Laurel Flats", label: "Laurel Flats (fictional), Ventura County", county: "Ventura", lat: 34.28, lon: -119.05 },
  { locationId: "demo-granite-gap", name: "Granite Gap", label: "Granite Gap (fictional), Inyo County", county: "Inyo", lat: 36.6, lon: -117.9 },
  { locationId: "demo-dry-creek-bend", name: "Dry Creek Bend", label: "Dry Creek Bend (fictional), Butte County", county: "Butte", lat: 39.7, lon: -121.6 },
];

/**
 * Synthetic shelter feeds, shaped like a county's published shelter list. Each covers a
 * bounding box [minLat, minLon, maxLat, maxLon]. A location outside every feed is out of
 * coverage, which is UNKNOWN, never "no shelters". A missing capacity field is unknown.
 */
export const SHELTER_FEEDS = [
  {
    feedId: "fixture-shelters-ventura",
    name: "Fixture: Synthetic Shelter List (Ventura County demo feed)",
    updatedAt: "2026-08-15T17:30:00Z",
    coverage: [34.0, -119.6, 34.9, -118.6],
    shelters: [
      {
        shelterId: "SF-VEN-01",
        name: "Oak Grove Community Center (synthetic)",
        address: "100 Example Grove Rd, Laurel Flats (fictional)",
        lat: 34.35, lon: -119.08,
        status: "Open",
        statusUpdatedAt: "2026-08-15T17:20:00Z",
        capacity: 250, population: 112, capacityAsOf: "2026-08-15T17:20:00Z",
        pets: "YES", accessible: "YES",
        operator: "Synthetic County Emergency Services (demo)",
      },
      {
        shelterId: "SF-VEN-02",
        name: "Sycamore High School Gym (synthetic)",
        address: "200 Example School Ln, Ventura County (fictional)",
        lat: 34.4, lon: -118.98,
        status: "Open",
        statusUpdatedAt: "2026-08-15T16:50:00Z",
        // No capacity published: ShelterFind reports UNKNOWN, never zero or full.
        pets: "UNKNOWN", accessible: "YES",
        operator: "Synthetic Relief Volunteers (demo)",
      },
      {
        shelterId: "SF-VEN-03",
        name: "Harbor View Fairgrounds Hall (synthetic)",
        address: "300 Example Fair Way, Ventura County (fictional)",
        lat: 34.28, lon: -119.28,
        status: "Open",
        statusUpdatedAt: "2026-08-15T17:05:00Z",
        // Capacity published early in the morning: shown as STALE.
        capacity: 400, population: 390, capacityAsOf: "2026-08-15T06:00:00Z",
        pets: "YES", accessible: "UNKNOWN",
        operator: "Synthetic County Fair Board (demo)",
      },
      {
        shelterId: "SF-VEN-04",
        name: "Pine Terrace Church Hall (synthetic)",
        address: "400 Example Terrace Dr, Ventura County (fictional)",
        lat: 34.55, lon: -119.1,
        status: "Closed",
        statusUpdatedAt: "2026-08-15T15:00:00Z",
        capacity: 80, population: 0, capacityAsOf: "2026-08-15T15:00:00Z",
        pets: "NO", accessible: "NO",
        operator: "Synthetic Faith Partners (demo)",
      },
    ],
  },
  {
    feedId: "fixture-shelters-inyo",
    name: "Fixture: Synthetic Shelter List (Inyo County demo feed)",
    updatedAt: "2026-08-15T17:15:00Z",
    coverage: [35.8, -118.8, 37.5, -117.0],
    shelters: [
      {
        shelterId: "SF-INY-01",
        name: "High Desert Grange (synthetic)",
        address: "500 Example Desert Rd, Inyo County (fictional)",
        lat: 36.65, lon: -117.95,
        status: "Closed",
        statusUpdatedAt: "2026-08-15T12:00:00Z",
        pets: "UNKNOWN", accessible: "UNKNOWN",
        operator: "Synthetic Grange Association (demo)",
      },
    ],
  },
  {
    feedId: "fixture-shelters-butte",
    name: "Fixture: Synthetic Shelter List (Butte County demo feed)",
    // Deliberately stale against SCENARIO_TIME: shows that a stale list gives UNKNOWN.
    updatedAt: "2026-08-15T09:10:00Z",
    coverage: [39.4, -122.0, 40.1, -121.2],
    shelters: [
      {
        shelterId: "SF-BUT-01",
        name: "Creekside Civic Hall (synthetic)",
        address: "600 Example Creek Rd, Butte County (fictional)",
        lat: 39.72, lon: -121.62,
        status: "Open",
        statusUpdatedAt: "2026-08-15T09:00:00Z",
        capacity: 150, population: 40, capacityAsOf: "2026-08-15T09:00:00Z",
        pets: "YES", accessible: "YES",
        operator: "Synthetic County Emergency Services (demo)",
      },
    ],
  },
];
