// ShelterFind's page script (ADR-026: chat first). The visitor asks in the assistant's own
// chat box. Picking a place suggestion composes an exact question; when it is sent, the page
// runs ShelterFind's own search for that place with the search options, as the old form did,
// so the verified result needs no AI model. Searches the assistant ran with this page's
// tools show the same way. Each result appears as a verified card in the conversation, and
// in "Searches this visit".
import { App } from "./shelterfind-app.js";
import { formatShelterTime, renderShelterResult } from "./shelter-view.js";
import { censusPlaces } from "./place-search.js";
import { HoldStore, STORAGE_KEY } from "./hold-store.js";
import { AskSuggest } from "./ask-suggest.js";
import { ChatLayout } from "./chat-layout.js";
import { InfoOverlay } from "./info-overlay.js";

const card = document.querySelector("#result-card");
const output = document.querySelector("#result");
const pets = document.querySelector("#need-pets");
const accessible = document.querySelector("#need-accessible");
const maxDistance = document.querySelector("#max-distance");
const searchesList = document.querySelector("#searches-list");
const searchesEmpty = document.querySelector("#searches-empty");
const searchesCount = document.querySelector("#searches-count");
const behindState = document.querySelector("#behind-state");
const quickActions = document.querySelector("#quick-actions");
const latestOutcome = document.querySelector("#latest-outcome");
const searchesTotal = document.querySelector("#searches-total");
const meshHub = document.querySelector("#mesh-hub");
// About, the data, agent notes, AI model and the searches log open in one overlay (ADR-027).
const aiSettings = document.querySelector("#ai-settings");
new InfoOverlay({
  dialog: document.querySelector("#info"),
  openers: [...document.querySelectorAll("[data-open-tab]")],
  onOpen: (tab) => { if (tab === "ai" && aiSettings) aiSettings.open = true; },
});
// The network's public URL, shown on the page (no inline script: the CSP allows none).
document.querySelector("#network-url").textContent = new URL("shelterfind", document.baseURI).href;

const demoPlaces = App.page.listDemoLocations().locations.map((location) => ({ id: location.locationId, name: location.name, county: location.county, kind: "demo" }));
const realPlaces = censusPlaces().map((place) => ({ id: place.placeId, name: place.name, county: place.county, kind: place.kind }));
const PLACES = [...demoPlaces, ...realPlaces];

/**
 * The exact question for a place, with its id and the search options, so an AI model can
 * pass the same options to ShelterFind's tool.
 *
 * :param place: {id, name}.
 * :return: The question.
 */
function composeFor(place) {
  const needs = [pets.checked && "that accept pets", accessible.checked && "that are wheelchair accessible"].filter(Boolean).join(" and ");
  return `Find open shelters within ${maxDistance.value} km of ${place.name}${needs ? ` ${needs}` : ""}. Place: ${place.id}.`;
}

let layout = null;
let suggest = null;
let searches = 0;
let question = 0;
// The page's own search for the current question, when it came from a suggestion: it is
// the answer shown, with the visitor's search options. {question, locationId}.
let directSearch = null;
let searchingDirectly = false;
let shownResult = null;

/**
 * Show a result in the verified card, in the conversation.
 *
 * :param result: A ShelterResult.
 */
function show(result) {
  shownResult = result;
  layout?.place(card);
  card.hidden = false;
  renderShelterResult(output, result);
  logSearch(result);
  layout?.reveal(card);
}

/**
 * Add a search to the searches log and the "Behind the scenes" summary.
 *
 * :param result: A ShelterResult.
 */
function logSearch(result) {
  // The assistant may run the same search again for one question: count it once.
  const key = `${question}|${result.location?.locationId || result.query.text}|${result.outcome}`;
  if (searchesList.querySelector(`[data-key="${CSS.escape(key)}"]`)) return;
  searches += 1;
  const item = document.createElement("li");
  item.dataset.key = key;
  item.className = `activity-${result.outcome === "RESULTS" ? "ok" : result.outcome === "UNKNOWN" ? "warn" : "info"}`;
  const mark = document.createElement("span");
  mark.className = "activity-mark";
  mark.setAttribute("aria-hidden", "true");
  const where = result.location?.resolved ? result.location.label : `“${result.query.text}”`;
  const count = result.shelters.length ? ` · ${result.shelters.length} shelter${result.shelters.length === 1 ? "" : "s"}` : "";
  const time = document.createElement("span");
  time.className = "activity-time";
  time.textContent = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
  item.append(mark, `${where}: ${result.outcome}${count}`, time);
  searchesList.prepend(item);
  searchesEmpty.hidden = true;
  searchesCount.textContent = `(${searches})`;
  behindState.textContent = `${searches} search${searches === 1 ? "" : "es"}`;
  if (latestOutcome) {
    latestOutcome.textContent = result.outcome.replaceAll("_", " ");
    latestOutcome.dataset.status = result.outcome;
  }
  if (searchesTotal) searchesTotal.textContent = String(searches);
  if (meshHub) meshHub.dataset.state = "answered";
}

App.page.onResult((result) => {
  // The assistant's own search for the same place in this question (the demo mock passes
  // no options) does not replace the page's search with the visitor's options.
  if (!searchingDirectly && directSearch?.question === question && result.location?.locationId === directSearch.locationId) return;
  // Keep the search options in step with searches the assistant ran.
  pets.checked = result.query.needs.pets === "REQUIRED";
  accessible.checked = result.query.needs.accessible === "REQUIRED";
  show(result);
});

/**
 * Search near a place with ShelterFind's own engine and the search options.
 *
 * :param placeId: A place id.
 */
function searchPlace(placeId) {
  searchingDirectly = true;
  try {
    App.page.findOpenShelters(placeId, {
      maxDistanceKm: Number(maxDistance.value),
      pets: pets.checked ? "REQUIRED" : "ANY",
      accessible: accessible.checked ? "REQUIRED" : "ANY",
    });
  } finally {
    searchingDirectly = false;
  }
}

/**
 * Get ready for a new question, just before the runtime sends it: freeze the previous card
 * and, for a suggestion's exact question, run ShelterFind's own search once the question is
 * in the conversation.
 *
 * :param text: The question being sent.
 */
function newQuestion(text) {
  question += 1;
  layout.freeze([card]);
  card.hidden = true;
  const place = suggest.placeFor(text);
  directSearch = place ? { question, locationId: place.id } : null;
  if (place) { const asked = question; layout.whenAsked(() => { if (asked === question) searchPlace(place.id); }); }
}

// Changing an option after picking a place updates the question in the box.
for (const control of [pets, accessible, maxDistance]) {
  control.addEventListener("change", () => suggest?.recompose());
}

// Quick actions: one click asks about a demo place, as picking its suggestion and pressing Send.
for (const place of demoPlaces) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "chip chip-demo";
  chip.dataset.placeId = place.id;
  chip.textContent = `${place.name} · demo`;
  chip.addEventListener("click", () => {
    if (!suggest || !layout) return;
    suggest.choose(place.id);
    layout.send();
  });
  quickActions.append(chip);
}

try {
  const [{ AssistantMount }, { watchMarkupReplies, watchMockReplies }] = await Promise.all([import("../site.js"), import("./chat-tidy.js")]);
  const engine = AssistantMount.engine;
  const root = document.querySelector("#agent-app");
  if (engine && root.querySelector("#ns-input")) {
    layout = new ChatLayout({
      root,
      behind: document.querySelector("#behind"),
      suggestList: document.querySelector("#ask-suggest"),
      runtimeDetails: document.querySelector("#runtime-details-body"),
      placeholder: "Ask about a place, e.g. “Find open shelters near Cedar Hollow”",
      onSend: newQuestion,
    });
    suggest = new AskSuggest({ input: root.querySelector("#ns-input"), list: document.querySelector("#ask-suggest"), places: PLACES, compose: composeFor });
    // ResilienceMesh and others may link here with ?place=<demo id>: ask about it.
    const linked = new URLSearchParams(location.search).get("place");
    if (linked && /^demo-[a-z0-9-]+$/.test(linked) && App.page.resolveDemoLocation(linked) === linked) {
      suggest.choose(linked);
      layout.send();
    }
  } else {
    for (const chip of quickActions.querySelectorAll("button")) chip.disabled = true;
  }
  // The keyless demo mock answers with raw tool output. Replace it in the chat with one
  // plain sentence; the raw output stays under "Technical details" (js/chat-tidy.js).
  const messages = document.querySelector("#ns-msgs");
  if (messages) watchMarkupReplies(messages, document.querySelector("#agent-app .ns-inputbar"));
  if (engine?.mockLLM && messages) {
    watchMockReplies(messages, () => {
      const result = shownResult;
      if (!result) return "I consulted this page's tools. The raw output is under Technical details. Add an AI key under ⚙ AI model for written answers.";
      const where = result.location?.resolved ? result.location.label : `“${result.query.text}”`;
      const count = result.shelters.length ? ` (${result.shelters.length} open shelter${result.shelters.length === 1 ? "" : "s"})` : "";
      return `ShelterFind searched near ${where} using synthetic demo data: ${result.outcome}${count}. Nothing was reserved. The full result, with sources and freshness, is in the verified result above.`;
    });
  }
} catch (error) {
  console.error("Could not set up the assistant", error);
}

// Simulated holds (ADR-024): this browser's holds and audit log, from ShelterFind's own
// storage. A hold confirmed in ShelterFind's window (opened by ResilienceMesh) shows here
// at once, through the storage event.
const holdStore = new HoldStore(globalThis.localStorage || null);
App.page.holdStore = holdStore;
const holdsList = document.querySelector("#holds-list");
const holdsEmpty = document.querySelector("#holds-empty");
const auditList = document.querySelector("#hold-audit");
const auditEmpty = document.querySelector("#audit-empty");
const resetButton = document.querySelector("#holds-reset");

const AUDIT_TEXT = {
  HELD: (e) => `Simulated hold ${e.holdId} placed: ${e.spaces} space${e.spaces === 1 ? "" : "s"} at ${e.shelterId}`,
  DUPLICATE_IGNORED: (e) => `Repeated request for ${e.holdId} ignored; nothing changed`,
  DECLINED: (e) => `Hold at ${e.shelterId} cancelled in ShelterFind's window; nothing changed`,
  REFUSED: (e) => `Hold at ${e.shelterId} refused (${e.reason}); nothing changed`,
  RESET: (e) => `All simulated holds released (${e.released})`,
};

/**
 * Make a list item.
 *
 * :param text: The text.
 * :param event: The audit event, for styling, or "".
 * :return: The item.
 */
function logItem(text, event = "") {
  const item = document.createElement("li");
  item.textContent = text;
  if (event) item.dataset.event = event;
  return item;
}

/**
 * Show the holds and the audit log, and refresh the result's hold marks.
 */
function showHolds() {
  const state = holdStore.read();
  holdsList.replaceChildren(...state.holds.map((hold) => {
    const item = logItem(`${hold.holdId} · ${hold.spaces} space${hold.spaces === 1 ? "" : "s"} at ${hold.shelterName} (${hold.shelterId}) · asked by ${hold.callerOrigin || "this page"} · ${formatShelterTime(hold.heldAt)} · request ${hold.requestId}`, "HELD");
    item.dataset.holdId = hold.holdId;
    return item;
  }));
  holdsEmpty.hidden = state.holds.length > 0;
  resetButton.disabled = state.holds.length === 0;
  auditList.replaceChildren(...state.audit.map((entry) => {
    const describe = AUDIT_TEXT[entry.event];
    const by = entry.callerOrigin ? ` · asked by ${entry.callerOrigin}` : "";
    const request = entry.requestId ? ` · request ${entry.requestId}` : "";
    return logItem(`${formatShelterTime(entry.at)} · ${describe ? describe(entry) : entry.event}${by}${request}`, entry.event);
  }));
  auditEmpty.hidden = state.audit.length > 0;
  if (App.page.lastResult?.location?.locationId) {
    App.page.findOpenShelters(App.page.lastResult.location.locationId, {
      maxDistanceKm: App.page.lastResult.query.maxDistanceKm,
      pets: App.page.lastResult.query.needs.pets,
      accessible: App.page.lastResult.query.needs.accessible,
    });
  }
}

resetButton.addEventListener("click", () => {
  holdStore.reset();
  showHolds();
});
window.addEventListener("storage", (event) => {
  if (event.key === STORAGE_KEY) showHolds();
});
showHolds();
