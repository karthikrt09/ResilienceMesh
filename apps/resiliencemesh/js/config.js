// ResilienceMesh's own configuration. The FireScan URL must match the coordinator's
// "tools", "link_labels" and the manifest's "allowed_peers"; tests/conformance.test.mjs
// checks that they agree.

/**
 * FireScan's published network, addressed as the spec requires: the folder that holds
 * its agent-manifest.json, then the network name (spec §3.2). This is FireScan's hosted
 * https address (Cloudflare Workers). The e2e suite rewrites it to a local FireScan in a
 * temporary copy (e2e/harness.mjs), so the committed site always points at the hosted one.
 */
export const FIRESCAN = {
  networkUrl: "https://firescan-demo.karthikrt-rt.workers.dev/firescan",
  origin: "https://firescan-demo.karthikrt-rt.workers.dev",
  label: "FireScan",
  // The tool name the runtime derives from the URL's path (runtime/runner.js).
  toolName: "firescan",
  actionName: "check_location_risk",
  // FireScan's live read of official public data (ADR-017), used when the visitor picks
  // a real place with the Live (beta) switch.
  liveActionName: "check_live_location_risk",
};

/**
 * ResilienceMesh's own directory of demonstration places. Fictional names; the ids are
 * the ones FireScan publishes, so a request can name the place unambiguously.
 */
export const DEMO_PLACES = [
  { locationId: "demo-cedar-hollow", name: "Cedar Hollow", label: "Cedar Hollow (fictional), Ventura County" },
  { locationId: "demo-laurel-flats", name: "Laurel Flats", label: "Laurel Flats (fictional), Ventura County" },
  { locationId: "demo-granite-gap", name: "Granite Gap", label: "Granite Gap (fictional), Inyo County" },
  { locationId: "demo-dry-creek-bend", name: "Dry Creek Bend", label: "Dry Creek Bend (fictional), Butte County" },
];

export const DEFAULT_QUESTION = "Is there a wildfire risk near me?";

/**
 * Real California places for the Live (beta) switch. The ids are the ones FireScan
 * publishes in list_live_places; town-centre coordinates stay on FireScan's side.
 */
export const LIVE_PLACES = [
  ["live-paradise", "Paradise", "Butte"],
  ["live-malibu", "Malibu", "Los Angeles"],
  ["live-santa-rosa", "Santa Rosa", "Sonoma"],
  ["live-ojai", "Ojai", "Ventura"],
  ["live-big-bear-lake", "Big Bear Lake", "San Bernardino"],
  ["live-julian", "Julian", "San Diego"],
  ["live-south-lake-tahoe", "South Lake Tahoe", "El Dorado"],
  ["live-redding", "Redding", "Shasta"],
  ["live-san-francisco", "San Francisco", "San Francisco"],
].map(([locationId, name, county]) => ({ locationId, name, label: `${name}, ${county} County (real place)`, live: true }));
