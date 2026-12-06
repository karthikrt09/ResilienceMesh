// ShelterFind's read actions, described once. site-actions.js registers them for this
// page's own assistant (local-only), and bridge/bridge-actions.js registers the same names
// and schemas for other agent sites (bridge). Both call the same page object.
// The simulated hold (hold_demo_space) is a separate, bridge-only write: bridge/hold-window.js.
import { App } from "./shelterfind-app.js";
import { SHELTER_RESULT_SCHEMA } from "./contracts/shelter-result.schema.js";
import { CAPACITY_CHECK_SCHEMA } from "./contracts/capacity-check.schema.js";

const SHELTER_ID = {
  type: "string",
  minLength: 1,
  maxLength: 80,
  description: "A shelter id from find_open_shelters, such as SF-VEN-01.",
};

export class ActionDefinitions {
  /**
   * Describe find_open_shelters.
   *
   * :param policy: {availability, callerOrigins}.
   * :return: The action definition.
   */
  static findOpenShelters(policy) {
    return {
      name: "find_open_shelters",
      description: "Find open emergency shelters on the published list near one California location. Pass a demo location id (from website_list_demo_locations) or a place name, and optionally a search radius and needs. Returns a ShelterResult whose outcome is exactly RESULTS, NO_PUBLISHED_MATCH or UNKNOWN, with each shelter's published status, capacity (state KNOWN, UNKNOWN or STALE, with its time), pets and accessibility (YES, NO or UNKNOWN), unknownReasons and sources with update times, retrieval times, mode and freshness. Changes nothing and reserves nothing. Report capacity UNKNOWN as unknown, never as zero or full; NO_PUBLISHED_MATCH does not mean there are no shelters.",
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
          maxDistanceKm: {
            type: "number",
            minimum: 1,
            maximum: 100,
            description: "Search radius in kilometres. Default 40.",
          },
          pets: {
            type: "string",
            enum: ["ANY", "REQUIRED"],
            description: "REQUIRED leaves out shelters that publish that they do not accept pets. Shelters with unknown pet policy stay in the list.",
          },
          accessible: {
            type: "string",
            enum: ["ANY", "REQUIRED"],
            description: "REQUIRED leaves out shelters that publish that they are not accessible. Shelters with unknown accessibility stay in the list.",
          },
        },
      },
      outputSchema: SHELTER_RESULT_SCHEMA,
      execute: ActionDefinitions.runFind,
    };
  }

  /**
   * Run the search through the page object.
   *
   * :param args: The validated arguments.
   * :return: The ShelterResult.
   */
  static runFind(args) {
    return App.page.findOpenShelters(args.location, { maxDistanceKm: args.maxDistanceKm, pets: args.pets, accessible: args.accessible });
  }

  /**
   * Describe get_shelter_details.
   *
   * :param policy: {availability, callerOrigins}.
   * :return: The action definition.
   */
  static getShelterDetails(policy) {
    return {
      name: "get_shelter_details",
      description: "Get one shelter's published details by id: name, address, published status (a closed shelter is still described, marked closed), capacity, pets, accessibility, operator and source freshness. Returns a ShelterResult with zero or one shelter. Changes nothing.",
      effect: "read",
      ...policy,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["shelterId"],
        properties: { shelterId: SHELTER_ID },
      },
      outputSchema: SHELTER_RESULT_SCHEMA,
      execute: ActionDefinitions.runDetails,
    };
  }

  /**
   * Get the details through the page object.
   *
   * :param args: The validated arguments.
   * :return: The ShelterResult.
   */
  static runDetails(args) {
    return App.page.getShelterDetails(args.shelterId);
  }

  /**
   * Describe check_published_capacity.
   *
   * :param policy: {availability, callerOrigins}.
   * :return: The action definition.
   */
  static checkPublishedCapacity(policy) {
    return {
      name: "check_published_capacity",
      description: "Check the capacity a shelter's operator last published, with its time. Returns a CapacityCheck whose capacity.state is KNOWN, UNKNOWN (nothing usable published: never zero or full) or STALE (old figure). Published capacity is not a reservation or a promise of space. Changes nothing.",
      effect: "read",
      ...policy,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["shelterId"],
        properties: { shelterId: SHELTER_ID },
      },
      outputSchema: CAPACITY_CHECK_SCHEMA,
      execute: ActionDefinitions.runCapacity,
    };
  }

  /**
   * Check the capacity through the page object.
   *
   * :param args: The validated arguments.
   * :return: The CapacityCheck.
   */
  static runCapacity(args) {
    return App.page.checkPublishedCapacity(args.shelterId);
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
      description: "List the demonstration locations ShelterFind has shelter lists for, with ids, names and counties. All are fictional places with synthetic fixture data. Changes nothing. Call it when the visitor's location is unclear.",
      effect: "read",
      ...policy,
      inputSchema: { type: "object", additionalProperties: false, properties: {} },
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
