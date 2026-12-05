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
