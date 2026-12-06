// The actions ShelterFind shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls ShelterFind's network, the runtime loads bridge/action-bridge.html in a hidden
// frame on ShelterFind's origin, and these reads run there, with ShelterFind's own code
// and data.
//
// Every read returns only what ShelterFind's public page shows (synthetic fixture data),
// so they are shared with every site ("*"), as the official skill allows for public reads.
// The one write, hold_demo_space (a SIMULATED hold, ADR-024), is shared only with
// ResilienceMesh's exact origin and runs in ShelterFind's own window (hold-window.js),
// where the visitor confirms it. It is not in the manifest's agentTools, so no partner's
// model is offered it: ResilienceMesh's page asks for it after its own Action Review.
// Name every module the shared actions need here, so the browser fetches them all at once
// instead of discovering them one import level at a time (ADR-025). Each frame the runtime
// opens for a call loads this graph, and on a first visit every level costs a round trip.
import "../js/ca-places.js";
import "../js/place-search.js";
import "../js/fixtures.js";
import "../js/shelter-engine.js";
import "../js/hold-rules.js";
import "../js/hold-store.js";
import "../js/shelterfind-app.js";
import "../js/shelter-view.js";
import "../js/contracts/shelter-result.schema.js";
import "../js/contracts/capacity-check.schema.js";
import "../js/contracts/demo-hold-receipt.schema.js";
import { ActionDefinitions } from "../js/action-definitions.js";
import { HoldWindow } from "./hold-window.js";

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
  actions.register(ActionDefinitions.findOpenShelters(SHARED));
  actions.register(ActionDefinitions.getShelterDetails(SHARED));
  actions.register(ActionDefinitions.checkPublishedCapacity(SHARED));
  actions.register(ActionDefinitions.listDemoLocations(SHARED));
  actions.register(HoldWindow.definition());
}
