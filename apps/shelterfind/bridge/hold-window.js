// ShelterFind's one shared write: hold_demo_space, a SIMULATED shelter hold (ADR-024).
// bridge-actions.js registers it. Adapted from the official template
// (tools/agentify-website/templates/bridge/write-window.js).
//
// A partner's request runs in a window on ShelterFind's own origin that the visitor sees,
// never in the partner's page. This module shows there exactly what will be held, from
// ShelterFind's own data, and asks the visitor to confirm or cancel. It asks for no
// personal details. The caller gets back only the DemoHoldReceipt. Nothing real is
// reserved: the hold lives only in this browser's ShelterFind storage.
import { DEMO_HOLD_RECEIPT_SCHEMA } from "../js/contracts/demo-hold-receipt.schema.js";
import { HoldStore } from "../js/hold-store.js";
import { HOLD_DISCLAIMER, MAX_SPACES, allShelterIds, checkHold } from "../js/hold-rules.js";
import { capacityText } from "../js/shelter-view.js";

/**
 * The only site allowed to ask for a hold: ResilienceMesh, by exact origin. Never "*".
 */
export const RESILIENCEMESH_ORIGIN = "https://resiliencemesh.karthikrt-rt.workers.dev";

export class HoldWindow {
  static CALLERS = [RESILIENCEMESH_ORIGIN];

  /**
   * Describe the shared write.
   *
   * :return: The action definition.
   */
  static definition() {
    return {
      name: "hold_demo_space",
      description: "Place a SIMULATED hold for 1 to 6 spaces at one open ShelterFind demo shelter. No real space is reserved and no shelter is told; the hold is kept only in this browser. Only shelters with a known, current published capacity and enough room can be held, one hold per shelter. A window opens on ShelterFind, where the visitor checks the hold and confirms or cancels; no personal details are asked for. Calling again with the same request id returns the same hold (ALREADY_HELD) and changes nothing. Returns a DemoHoldReceipt with outcome HELD, ALREADY_HELD, DECLINED or REFUSED.",
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: HoldWindow.CALLERS,
      // The window shows the hold and asks the visitor itself, so the bridge's generic
      // dialog of raw arguments is not needed.
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["shelterId", "spaces"],
        properties: {
          shelterId: {
            type: "string",
            enum: allShelterIds(),
            description: "A shelter id from find_open_shelters, such as SF-VEN-01.",
          },
          spaces: {
            type: "integer",
            minimum: 1,
            maximum: MAX_SPACES,
            description: "How many spaces to hold (simulated), 1 to 6.",
          },
        },
      },
      outputSchema: DEMO_HOLD_RECEIPT_SCHEMA,
      execute: HoldWindow.start,
    };
  }

  /**
   * Check the request with ShelterFind's rules, then ask the visitor in this window.
   *
   * :param args: The validated request.
   * :param context: The bridge's call details: {requestId, callerOrigin}.
   * :return: A receipt now (duplicate or refusal), or a promise of the visitor's answer.
   */
  static start(args, context) {
    const store = new HoldStore(globalThis.localStorage || null);
    const call = { requestId: context?.requestId || "", callerOrigin: context?.callerOrigin || "" };
    const state = store.read();
    // A request id already placed, or a request the rules refuse, gets no form.
    if (state.holds.some((hold) => hold.requestId === call.requestId)) return store.place(args, call);
    const check = checkHold(state, args);
    if (check.reason) return store.place(args, call);
    return new Promise((resolve) => HoldWindow.showForm({ store, request: args, call, check, resolve, done: false }));
  }

  /**
   * Show what will be held and the confirm and cancel buttons.
   *
   * :param state: {store, request, call, check, resolve, done}.
   */
  static showForm(state) {
    document.title = "ShelterFind — review a simulated hold";
    HoldWindow.addStyles();
    const main = HoldWindow.element("main", "", "wrap hold-window");
    main.id = "hold-window";
    const card = HoldWindow.element("section", "", "card");
    card.setAttribute("aria-labelledby", "hold-heading");
    const heading = HoldWindow.element("h1", "Review a simulated shelter hold");
    heading.id = "hold-heading";
    heading.tabIndex = -1;
    const badge = HoldWindow.element("p", "SIMULATED · demo data · nothing real is reserved", "sim-badge");
    const caller = HoldWindow.hostOf(state.call.callerOrigin);
    const intro = HoldWindow.element("p", `The assistant on ${caller} asked ShelterFind to hold space for you. Check it here. ShelterFind asks for no personal details, and ${caller} gets back only the hold reference.`);
    card.append(heading, badge, intro, HoldWindow.summary(state), HoldWindow.element("p", HOLD_DISCLAIMER, "hint small"), HoldWindow.buttons(state, main));
    main.append(card);
    document.body.append(HoldWindow.header(), main);
    heading.focus();
  }

  /**
   * Add ShelterFind's stylesheets to the window.
   */
  static addStyles() {
    for (const href of ["../css/brand.css", "../styles.css"]) {
      const sheet = document.createElement("link");
      sheet.rel = "stylesheet";
      sheet.href = new URL(href, import.meta.url).href;
      document.head.append(sheet);
    }
  }

  /**
   * ShelterFind's header, so the visitor sees whose window this is.
   *
   * :return: The header.
   */
  static header() {
    const header = HoldWindow.element("header", "", "site-nav");
    const row = HoldWindow.element("div", "", "wrap nav-row");
    row.append(HoldWindow.element("span", "ShelterFind", "logo"), HoldWindow.element("span", "Demo · synthetic data", "status-pill"));
    header.append(row);
    return header;
  }

  /**
   * The facts of the hold, from ShelterFind's own data.
   *
   * :param state: The window's state.
   * :return: The list.
   */
  static summary(state) {
    const { record, capacity } = state.check;
    const facts = [
      ["Shelter", `${record.name} (${record.shelterId})`],
      ["Address", record.address],
      ["Published status", record.status],
      ["Published capacity", capacityText({ state: "KNOWN", published: capacity.published, population: capacity.population, asOf: capacity.asOf })],
      ["Spaces to hold", `${state.request.spaces} (simulated)`],
      ["Spaces left after this hold", `${capacity.remainingBefore - state.request.spaces} of ${capacity.published} (simulated, this browser only)`],
      ["Asked by", state.call.callerOrigin || "another site"],
      ["Request ID", state.call.requestId],
    ];
    const list = HoldWindow.element("dl", "", "hold-facts");
    list.id = "hold-facts";
    for (const [term, value] of facts) {
      list.append(HoldWindow.element("dt", term), HoldWindow.element("dd", value));
    }
    return list;
  }

  /**
   * The confirm and cancel buttons.
   *
   * :param state: The window's state.
   * :param main: The window's content, replaced once the visitor answers.
   * :return: The button row.
   */
  static buttons(state, main) {
    const row = HoldWindow.element("div", "", "hold-actions");
    const confirm = HoldWindow.element("button", "Place simulated hold", "btn btn-primary");
    confirm.type = "button";
    confirm.id = "hold-confirm";
    const cancel = HoldWindow.element("button", "Cancel", "btn btn-ghost");
    cancel.type = "button";
    cancel.id = "hold-cancel";
    confirm.addEventListener("click", () => HoldWindow.finish(state, main, true));
    cancel.addEventListener("click", () => HoldWindow.finish(state, main, false));
    row.append(confirm, cancel);
    return row;
  }

  /**
   * Place or decline the hold once, show the outcome and answer the caller.
   *
   * :param state: The window's state.
   * :param main: The window's content.
   * :param confirmed: True for Place, false for Cancel.
   */
  static finish(state, main, confirmed) {
    if (state.done) return;
    state.done = true;
    const receipt = confirmed ? state.store.place(state.request, state.call) : state.store.decline(state.request, state.call);
    const card = HoldWindow.element("section", "", "card");
    card.setAttribute("role", "status");
    if (receipt.outcome === "HELD") {
      card.append(
        HoldWindow.element("h2", `Simulated hold placed: ${receipt.holdId}`),
        HoldWindow.element("p", "Kept in this browser only. No real space is reserved. This window closes now, and the reference goes back to the assistant that asked."),
      );
    } else {
      card.append(
        HoldWindow.element("h2", receipt.outcome === "DECLINED" ? "Cancelled" : "Not held"),
        HoldWindow.element("p", `${receipt.note} This window closes now.`),
      );
    }
    main.replaceChildren(card);
    state.resolve(receipt);
  }

  /**
   * The host of the calling site, for the window's text.
   *
   * :param origin: The caller's origin.
   * :return: The host, or "another site".
   */
  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "another site";
    }
  }

  /**
   * Make an element with text and an optional class.
   *
   * :param tag: The tag.
   * :param text: The text.
   * :param className: The class, or "".
   * :return: The element.
   */
  static element(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  }
}
