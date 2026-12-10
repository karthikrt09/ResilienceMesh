// FireWeather's read actions, described once. site-actions.js registers them for this
// page's own assistant (local-only), and bridge/bridge-actions.js registers the same names
// and schemas for other agent sites (bridge). Both call the same page object.
import { App } from "./fireweather-app.js";
import { FIRE_WEATHER_RESULT_SCHEMA } from "./contracts/fire-weather-result.schema.js";

export class ActionDefinitions {
  /**
   * Describe check_fire_weather.
   *
   * :param policy: {availability, callerOrigins}.
   * :return: The action definition.
   */
  static checkFireWeather(policy) {
    return {
      name: "check_fire_weather",
      description: "Check one California place for active National Weather Service fire-weather alerts: Red Flag Warnings and Fire Weather Watches. Pass a demo place id or name (synthetic fixture alerts), a real California city or community name, a live place id, or coordinates as \"lat, lon\" (read live from api.weather.gov at the moment of the call). Returns a FireWeatherResult with scope FIRE_WEATHER and status RISK_SIGNAL_PRESENT (an alert is in force), NO_IDENTIFIED_RISK (no such alert) or UNKNOWN, each alert in the NWS's own words with its zones and times, and the source with its update and retrieval times. Fire weather is not a fire or an evacuation order: never use it to say a place must or need not evacuate. UNKNOWN never means safe. Changes nothing.",
      effect: "read",
      timeoutMs: 20000,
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
            description: "A demo place id such as demo-cedar-hollow, a California place such as Paradise or \"Paradise, Butte County\", a live place id such as live-paradise, or coordinates such as 34.448, -119.243.",
          },
        },
      },
      outputSchema: FIRE_WEATHER_RESULT_SCHEMA,
      execute: ActionDefinitions.runCheck,
    };
  }

  /**
   * Run the check through the page object.
   *
   * :param args: The validated arguments.
   * :param context: The runtime's {signal}, aborted when the action times out.
   * :return: The FireWeatherResult.
   */
  static runCheck(args, context = {}) {
    return App.page.checkFireWeather(args.location, { signal: context.signal });
  }

  /**
   * Describe list_places.
   *
   * :param policy: {availability, callerOrigins}.
   * :return: The action definition.
   */
  static listPlaces(policy) {
    return {
      name: "list_places",
      description: "List FireWeather's fictional demo places (synthetic alerts) and featured real California places (live NWS alerts), with ids and counties. Changes nothing. Call it when the visitor's place is unclear.",
      effect: "read",
      ...policy,
      inputSchema: { type: "object", additionalProperties: false, properties: {} },
      execute: ActionDefinitions.runList,
    };
  }

  /**
   * List the places through the page object.
   *
   * :return: The place lists.
   */
  static runList() {
    return App.page.listPlaces();
  }
}
