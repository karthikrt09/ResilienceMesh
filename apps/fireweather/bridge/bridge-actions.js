// The actions FireWeather shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls FireWeather's network, the runtime loads bridge/action-bridge.html in a hidden
// frame on FireWeather's origin, and these reads run there, with FireWeather's own code.
//
// Every read returns only what FireWeather's public page shows (synthetic fixture data, or
// public NWS data read live), so they are shared with every site ("*"). No write.
// Name every module the shared actions need here, so the browser fetches them all at once
// (ADR-025).
import "../js/ca-places.js";
import "../js/place-search.js";
import "../js/fixtures.js";
import "../js/weather-engine.js";
import "../js/fireweather-app.js";
import "../js/contracts/fire-weather-result.schema.js";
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
  actions.register(ActionDefinitions.checkFireWeather(SHARED));
  actions.register(ActionDefinitions.listPlaces(SHARED));
}
