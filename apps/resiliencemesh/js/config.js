// ResilienceMesh's own configuration. Each partner URL must match the coordinator's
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
  // FireScan's action bridge: its reads are shared with every site. The page uses it only
  // when the visitor approved a request the runtime could no longer send (ADR-031).
  bridgePath: "/bridge/action-bridge.html",
};

/**
 * ShelterFind's published network (ADR-023). ResilienceMesh asks it only when FireScan
 * reports RISK_SIGNAL_PRESENT; the page declines any other ShelterFind request itself, so
 * nothing is sent. Hosted on Cloudflare Workers like FireScan; the e2e suite rewrites it to
 * a local ShelterFind.
 */
export const SHELTERFIND = {
  networkUrl: "https://shelterfind-demo.karthikrt-rt.workers.dev/shelterfind",
  origin: "https://shelterfind-demo.karthikrt-rt.workers.dev",
  label: "ShelterFind",
  toolName: "shelterfind",
  actionName: "find_open_shelters",
  // The simulated hold (ADR-024): ShelterFind's one shared write, asked for by this page
  // after its Action Review, through ShelterFind's action bridge in ShelterFind's window.
  holdActionName: "hold_demo_space",
  bridgePath: "/bridge/action-bridge.html",
};

/**
 * FireWeather's published network (ADR-030): National Weather Service fire-weather alerts.
 * ResilienceMesh asks it only on FireScan's risk signal, after FireScan, with its own consent
 * card (ADR-030 amendment). Its answer is never an evacuation status and never decides
 * whether ShelterFind is asked. If the model skips it, the page can ask its shared read
 * through its action bridge, after the visitor's click.
 * Hosted on Cloudflare Workers; the e2e suite rewrites it to a local FireWeather.
 */
export const FIREWEATHER = {
  networkUrl: "https://fireweather-demo.karthikrt-rt.workers.dev/fireweather",
  origin: "https://fireweather-demo.karthikrt-rt.workers.dev",
  label: "FireWeather",
  toolName: "fireweather",
  actionName: "check_fire_weather",
  bridgePath: "/bridge/action-bridge.html",
};

/**
 * ResilienceMesh's own directory of demonstration places. Fictional names; the ids are
 * the ones FireScan publishes, so a request can name the place unambiguously.
 */
export const DEMO_PLACES = [
  { locationId: "demo-cedar-hollow", name: "Cedar Hollow", county: "Ventura", label: "Cedar Hollow (fictional), Ventura County" },
  { locationId: "demo-laurel-flats", name: "Laurel Flats", county: "Ventura", label: "Laurel Flats (fictional), Ventura County" },
  { locationId: "demo-granite-gap", name: "Granite Gap", county: "Inyo", label: "Granite Gap (fictional), Inyo County" },
  { locationId: "demo-dry-creek-bend", name: "Dry Creek Bend", county: "Butte", label: "Dry Creek Bend (fictional), Butte County" },
];

export const DEFAULT_QUESTION = "Is there a wildfire risk near me?";

/**
 * Featured real California places, checked with FireScan's live official data. The ids are
 * the ones FireScan publishes in list_live_places. Any other California Census place can be
 * searched (./place-search.js); boundaries and coordinates stay on FireScan's side.
 */
export const LIVE_PLACES = [
  ["live-altadena", "Altadena", "Los Angeles"],
  ["live-auburn", "Auburn", "Placer"],
  ["live-big-bear-lake", "Big Bear Lake", "San Bernardino"],
  ["live-big-sur", "Big Sur", "Monterey"],
  ["live-boulder-creek", "Boulder Creek", "Santa Cruz"],
  ["live-calistoga", "Calistoga", "Napa"],
  ["live-chico", "Chico", "Butte"],
  ["live-clearlake", "Clearlake", "Lake"],
  ["live-grass-valley", "Grass Valley", "Nevada"],
  ["live-healdsburg", "Healdsburg", "Sonoma"],
  ["live-idyllwild", "Idyllwild", "Riverside"],
  ["live-julian", "Julian", "San Diego"],
  ["live-lake-arrowhead", "Lake Arrowhead", "San Bernardino"],
  ["live-malibu", "Malibu", "Los Angeles"],
  ["live-mariposa", "Mariposa", "Mariposa"],
  ["live-montecito", "Montecito", "Santa Barbara"],
  ["live-napa", "Napa", "Napa"],
  ["live-oakhurst", "Oakhurst", "Madera"],
  ["live-ojai", "Ojai", "Ventura"],
  ["live-oroville", "Oroville", "Butte"],
  ["live-paradise", "Paradise", "Butte"],
  ["live-placerville", "Placerville", "El Dorado"],
  ["live-ramona", "Ramona", "San Diego"],
  ["live-redding", "Redding", "Shasta"],
  ["live-san-francisco", "San Francisco", "San Francisco"],
  ["live-santa-rosa", "Santa Rosa", "Sonoma"],
  ["live-shaver-lake", "Shaver Lake", "Fresno"],
  ["live-south-lake-tahoe", "South Lake Tahoe", "El Dorado"],
  ["live-tehachapi", "Tehachapi", "Kern"],
  ["live-thousand-oaks", "Thousand Oaks", "Ventura"],
  ["live-three-rivers", "Three Rivers", "Tulare"],
  ["live-yreka", "Yreka", "Siskiyou"],
].map(([locationId, name, county]) => ({ locationId, name, county, label: `${name}, ${county} County`, live: true }));
