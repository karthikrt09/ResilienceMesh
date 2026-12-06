// The actions ShelterFind shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls ShelterFind's network, the runtime loads bridge/action-bridge.html in a hidden
// frame on ShelterFind's origin, and these reads run there, with ShelterFind's own code
// and data.
//
// Every read returns only what ShelterFind's public page shows (synthetic fixture data),
// so they are shared with every site ("*"), as the official skill allows for public reads.
// ShelterFind shares no write in Phase 3.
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
  actions.register(ActionDefinitions.findOpenShelters(SHARED));
  actions.register(ActionDefinitions.getShelterDetails(SHARED));
  actions.register(ActionDefinitions.checkPublishedCapacity(SHARED));
  actions.register(ActionDefinitions.listDemoLocations(SHARED));
}
