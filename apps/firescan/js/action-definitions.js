// FireScan's read actions, described once. site-actions.js registers them for this page's
// own assistant (local-only), and bridge/bridge-actions.js registers the same names and
// schemas for other agent sites (bridge). Both call the same page object, so a person, this
// site's assistant and another site's agent get the same answer.
import { App } from "./firescan-app.js";
import { FIRE_RISK_RESULT_SCHEMA } from "./contracts/fire-risk-result.schema.js";

export class ActionDefinitions {
  /**
   * Describe check_location_risk.
   *
   * :param policy: {availability, callerOrigins}.
   * :return: The action definition.
   */
  static checkLocationRisk(policy) {
    return {
      name: "check_location_risk",
      description: "Check one California location for an authoritative wildfire evacuation risk signal. Pass a demo location id (from website_list_demo_locations) or a place name. Returns a FireRiskResult whose status is exactly RISK_SIGNAL_PRESENT, NO_IDENTIFIED_RISK or UNKNOWN, with signals, nearby-incident context, unknownReasons and sources with update times, retrieval times, mode and freshness. Changes nothing. Report the status word as returned; UNKNOWN never means safe, and nearby incidents never change the status.",
      effect: "read",
      ...policy,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["location"],
        properties: {
          location: {
            type: "string",
            minLength: 1,
            maxLength: 200,
            description: "A demo location id such as demo-cedar-hollow, or a place name such as Cedar Hollow.",
          },
        },
      },
      outputSchema: FIRE_RISK_RESULT_SCHEMA,
      execute: ActionDefinitions.runCheck,
    };
  }

  /**
   * Run the check through the page object.
   *
   * :param args: The validated arguments.
   * :return: The FireRiskResult.
   */
  static runCheck(args) {
    return App.page.checkLocationRisk(args.location);
  }

  /**
   * Describe list_demo_locations.
   *
   * :param policy: {availability, callerOrigins}.
   * :return: The action definition.
   */
  static listDemoLocations(policy) {
    return {
      name: "list_demo_locations",
      description: "List the demonstration locations FireScan has data for, with ids, names and counties. All are fictional places with synthetic fixture data. Changes nothing. Call it when the visitor's location is unclear.",
      effect: "read",
      ...policy,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      execute: ActionDefinitions.runList,
    };
  }

  /**
   * List the locations through the page object.
   *
   * :return: The location list.
   */
  static runList() {
    return App.page.listDemoLocations();
  }
}
