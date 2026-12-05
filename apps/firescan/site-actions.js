// Registers FireScan's operations with the agent runtime on FireScan's own page.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Every action only reads, so none needs a confirmation dialog.
import { ActionDefinitions } from "./js/action-definitions.js";

/**
 * The page-local policy: these registrations serve this page's own assistant.
 */
const LOCAL = { availability: "local-only" };

/**
 * Register every site action with the runtime.
 *
 * :param actions: The runtime registry facade with a register(definition) method.
 */
export function registerActions(actions) {
  actions.register(ActionDefinitions.checkLocationRisk(LOCAL));
  actions.register(ActionDefinitions.checkLiveLocationRisk(LOCAL));
  actions.register(ActionDefinitions.listDemoLocations(LOCAL));
  actions.register(ActionDefinitions.listLivePlaces(LOCAL));
}
