// Registers ResilienceMesh's own operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// ResilienceMesh has no action that changes anything in Phase 1: both actions read.
import { App } from "./js/rm-app.js";

/**
 * Describe the read of the selected demonstration place.
 *
 * :return: The action definition.
 */
function selectedLocationAction() {
  return {
    name: "get_selected_location",
    description: "Read the demonstration place the visitor selected on this page (id and name) and the list of demo places. Changes nothing. Call it when the visitor's message does not name a place.",
    effect: "read",
    availability: "local-only",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    execute: () => App.page.getSelectedLocation(),
  };
}

/**
 * Describe the read of official safety guidance.
 *
 * :return: The action definition.
 */
function officialGuidanceAction() {
  return {
    name: "get_official_guidance",
    description: "Read the official safety guidance ResilienceMesh shows with every wildfire answer: call 911 in immediate danger, follow local authorities, links to official agencies, and the links of partner sites such as FireScan. Changes nothing. Call it before giving a final answer about wildfire risk.",
    effect: "read",
    availability: "local-only",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    execute: () => App.page.getOfficialGuidance(),
  };
}

/**
 * Register every site action with the runtime.
 *
 * :param actions: The runtime registry facade with a register(definition) method.
 */
export function registerActions(actions) {
  actions.register(selectedLocationAction());
  actions.register(officialGuidanceAction());
}
