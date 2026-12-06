// ShelterFind's page script: wires the search form to the page object and shows results,
// including results the page's own assistant fetched.
import { App } from "./shelterfind-app.js";
import { formatShelterTime, renderShelterResult } from "./shelter-view.js";
import { PlaceCombobox } from "./place-combobox.js";
import { censusPlaces } from "./place-search.js";
import { HoldStore, STORAGE_KEY } from "./hold-store.js";

const form = document.querySelector("#search-form");
const output = document.querySelector("#result");
const input = document.querySelector("#place-input");
const pets = document.querySelector("#need-pets");
const accessible = document.querySelector("#need-accessible");
const maxDistance = document.querySelector("#max-distance");
// The network's public URL, shown on the page (no inline script: the CSP allows none).
document.querySelector("#network-url").textContent = new URL("shelterfind", document.baseURI).href;

const demoPlaces = App.page.listDemoLocations().locations.map((location) => ({ id: location.locationId, name: location.name, county: location.county, kind: "demo" }));
const realPlaces = censusPlaces().map((place) => ({ id: place.placeId, name: place.name, county: place.county, kind: place.kind }));
const combobox = new PlaceCombobox({
  input,
  list: document.querySelector("#place-options"),
  places: [...demoPlaces, ...realPlaces],
  featuredIds: [],
  allowCoordinates: false,
});
combobox.select("demo-cedar-hollow");

// ResilienceMesh and others may link here with ?place=<demo id>: fill the box and search.
const linked = new URLSearchParams(location.search).get("place");
if (linked && /^demo-[a-z0-9-]+$/.test(linked) && App.page.resolveDemoLocation(linked) === linked) {
  combobox.select(linked);
  queueMicrotask(() => form.requestSubmit());
}

/**
 * Show a result in the result card.
 *
 * :param result: A ShelterResult.
 */
function show(result) {
  output.hidden = false;
  document.querySelector("#result-empty")?.setAttribute("hidden", "");
  renderShelterResult(output, result);
}

App.page.onResult((result) => {
  // Keep the form in step with searches the assistant ran.
  const id = result.location?.locationId;
  if (id && combobox.selected?.id !== id) combobox.select(id);
  pets.checked = result.query.needs.pets === "REQUIRED";
  accessible.checked = result.query.needs.accessible === "REQUIRED";
  show(result);
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const query = combobox.selected?.id || input.value.trim();
  App.page.findOpenShelters(query, {
    maxDistanceKm: Number(maxDistance.value),
    pets: pets.checked ? "REQUIRED" : "ANY",
    accessible: accessible.checked ? "REQUIRED" : "ANY",
  });
  output.focus();
});

// The keyless demo mock answers with raw tool output. Replace it in the chat with one
// plain sentence; the raw output stays under "Technical details" (js/chat-tidy.js).
try {
  const [{ AssistantMount }, { watchMockReplies }] = await Promise.all([import("../site.js"), import("./chat-tidy.js")]);
  const engine = AssistantMount.engine;
  const messages = document.querySelector("#ns-msgs");
  if (engine?.mockLLM && messages) {
    watchMockReplies(messages, () => {
      const result = App.page.lastResult;
      if (!result) return "I consulted this page's tools. The raw output is under Technical details. Add an AI key in AI model settings for written answers.";
      const where = result.location?.resolved ? result.location.label : `“${result.query.text}”`;
      const count = result.shelters.length ? ` (${result.shelters.length} open shelter${result.shelters.length === 1 ? "" : "s"})` : "";
      return `ShelterFind searched near ${where} using synthetic demo data: ${result.outcome}${count}. Nothing was reserved. The full result, with sources and freshness, is under Find shelters on this page.`;
    });
  }
} catch (error) {
  console.error("Could not tidy the demo assistant's replies", error);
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
