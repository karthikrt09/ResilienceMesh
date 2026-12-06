// The actions FireScan shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls FireScan's network, the runtime loads bridge/action-bridge.html in a hidden frame
// on FireScan's origin, and these reads run there, with FireScan's own code and data.
//
// Every read returns only what FireScan's public page shows (synthetic fixture data, or
// public official data read live), so they are shared with every site ("*"), as the
// official skill allows for public reads. FireScan shares no write.
// Name every module the shared actions need here, so the browser fetches them all at once
// instead of discovering them one import level at a time (ADR-025). Each frame the runtime
// opens for a call loads this graph, and on a first visit every level costs a round trip.
import "../js/ca-places.js";
import "../js/place-search.js";
import "../js/fixtures.js";
import "../js/risk-engine.js";
import "../js/live/arcgis.js";
import "../js/live/live-config.js";
import "../js/live/live-engine.js";
import "../js/firescan-app.js";
import "../js/contracts/fire-risk-result.schema.js";
import { ActionDefinitions } from "../js/action-definitions.js";

/**
 * Every site on the web may call these reads (ADR-009).
 */
export const EVERY_SITE = ["*"];

/**
 * The bridge policy for the shared reads.
 */
const SHARED = { availability: "bridge", callerOrigins: EVERY_SITE };

/**
 * Register the shared reads with the bridge's registry.
 *
 * :param actions: The runtime registry facade with a register(definition) method.
 */
export function registerActions(actions) {
  actions.register(ActionDefinitions.checkLocationRisk(SHARED));
  actions.register(ActionDefinitions.checkLiveLocationRisk(SHARED));
  actions.register(ActionDefinitions.listDemoLocations(SHARED));
  actions.register(ActionDefinitions.listLivePlaces(SHARED));
}
