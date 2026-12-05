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
   * Describe check_live_location_risk (ADR-017).
   *
   * :param policy: {availability, callerOrigins}.
   * :return: The action definition.
   */
  static checkLiveLocationRisk(policy) {
    return {
      name: "check_live_location_risk",
      description: "Check one REAL California place against live official sources (CAL FIRE and Cal OES evacuation zones, the Cal OES county coverage inventory, NIFC wildfire incidents), read at the moment of the call. Pass any California city or census-designated community by name (add its county, e.g. \"Paradise, Butte County\", when the name is shared), a live place id, or coordinates as \"lat, lon\". A named place is checked against its official Census boundary, read live, so a zone anywhere in the place counts. Returns the same FireRiskResult as check_location_risk, with mode \"live\": status RISK_SIGNAL_PRESENT, NO_IDENTIFIED_RISK or UNKNOWN, the official zone status in the source's own words, each record's update time and freshness, and sources with attribution. A query naming no live place returns UNKNOWN (LOCATION_UNRESOLVED) without contacting any service. Changes nothing. UNKNOWN never means safe; a stale signal is still reported, marked stale.",
      effect: "read",
      timeoutMs: 30000,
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
            description: "A California city or community name such as Paradise or Porterville, a live place id such as live-paradise, or coordinates such as 34.448, -119.243.",
          },
        },
      },
      outputSchema: FIRE_RISK_RESULT_SCHEMA,
      execute: ActionDefinitions.runLiveCheck,
    };
  }

  /**
   * Run the live check through the page object.
   *
   * :param args: The validated arguments.
   * :param context: The runtime's {signal}, aborted when the action times out.
   * :return: The FireRiskResult.
   */
  static runLiveCheck(args, context = {}) {
    return App.page.checkLiveLocationRisk(args.location, { signal: context.signal });
  }

  /**
   * Describe list_live_places.
   *
   * :param policy: {availability, callerOrigins}.
   * :return: The action definition.
   */
  static listLivePlaces(policy) {
    return {
      name: "list_live_places",
      description: "List FireScan's featured real California places, with ids and counties, and the total number of places a live check knows by name (every California city and census-designated community). Coordinates (\"lat, lon\") also work for any California point. Changes nothing.",
      effect: "read",
      ...policy,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      execute: ActionDefinitions.runListLive,
    };
  }

  /**
   * List the live places through the page object.
   *
   * :return: The place list.
   */
  static runListLive() {
    return App.page.listLivePlaces();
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
