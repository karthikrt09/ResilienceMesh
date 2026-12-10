// Synthetic fixture data for FireWeather's deterministic judging mode (ADR-030).
//
// Everything here is invented for the demonstration. The places are FireScan's fictional
// demo places. The alerts copy the shape and wording of real National Weather Service
// fire-weather alerts, but no such alerts were issued, and the zone ids are made up.
// Nothing here describes real weather.

/**
 * The scenario clock, the same as FireScan's, so the two sites tell one story.
 */
export const SCENARIO_TIME = "2026-08-15T18:00:00Z";

/**
 * Demonstration places: FireScan's fictional places, with the same ids.
 */
export const DEMO_LOCATIONS = [
  { locationId: "demo-cedar-hollow", name: "Cedar Hollow", label: "Cedar Hollow (fictional), Ventura County", county: "Ventura", lat: 34.47, lon: -119.2, feed: "fixture-nws-ventura" },
  { locationId: "demo-laurel-flats", name: "Laurel Flats", label: "Laurel Flats (fictional), Ventura County", county: "Ventura", lat: 34.28, lon: -119.05, feed: "fixture-nws-ventura" },
  { locationId: "demo-granite-gap", name: "Granite Gap", label: "Granite Gap (fictional), Inyo County", county: "Inyo", lat: 36.6, lon: -117.9, feed: "fixture-nws-inyo" },
  { locationId: "demo-dry-creek-bend", name: "Dry Creek Bend", label: "Dry Creek Bend (fictional), Butte County", county: "Butte", lat: 39.7, lon: -121.6, feed: "fixture-nws-butte" },
];

const VENTURA_RED_FLAG = {
  event: "Red Flag Warning",
  headline: "Red Flag Warning issued August 15 at 3:10AM PDT until August 15 at 8:00PM PDT by NWS Demo Office (synthetic)",
  nwsHeadline: "RED FLAG WARNING IN EFFECT UNTIL 8 PM PDT THIS EVENING FOR GUSTY WINDS AND LOW RELATIVE HUMIDITY",
  areaDesc: "Ventura County Mountains (synthetic zone)",
  zones: ["DEMO-FWZ-VEN1"],
  senderName: "NWS Demo Office (synthetic)",
  sent: "2026-08-15T10:10:00Z",
  effective: "2026-08-15T10:10:00Z",
  onset: "2026-08-15T15:00:00Z",
  expires: "2026-08-16T03:00:00Z",
  ends: "2026-08-16T03:00:00Z",
  severity: "Severe",
  certainty: "Likely",
  urgency: "Expected",
  description: "Synthetic example. Northeast winds 20 to 30 mph with gusts to 50 mph and humidity as low as 8 percent. Any fire that starts will spread rapidly.",
  instruction: "A Red Flag Warning means that critical fire weather conditions are either occurring now or will shortly. Follow official instructions.",
  alertId: "demo-alert-rfw-ven1",
};

/**
 * Synthetic alert feeds, shaped like the NWS alerts service. A feed's updatedAt is the
 * service time. An "unavailable" feed simulates a service that did not answer.
 */
export const ALERT_FEEDS = [
  {
    feedId: "fixture-nws-ventura",
    name: "Fixture: Synthetic NWS fire-weather alerts (Ventura demo feed)",
    updatedAt: "2026-08-15T17:58:00Z",
    alerts: [VENTURA_RED_FLAG],
  },
  {
    feedId: "fixture-nws-inyo",
    name: "Fixture: Synthetic NWS fire-weather alerts (Inyo demo feed)",
    updatedAt: "2026-08-15T17:58:00Z",
    alerts: [],
  },
  {
    // Deliberately unavailable: shows that a source that does not answer gives UNKNOWN.
    feedId: "fixture-nws-butte",
    name: "Fixture: Synthetic NWS fire-weather alerts (Butte demo feed)",
    unavailable: true,
    alerts: [],
  },
];
