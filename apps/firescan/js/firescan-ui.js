// FireScan's page script: wires the location form to the page object and shows results,
// including results the page's own assistant fetched.
import { App } from "./firescan-app.js";
import { renderRiskResult } from "./result-view.js";

const select = document.querySelector("#location-select");
const placeMode = document.querySelector("#place-mode");
const freeText = document.querySelector("#location-text");
const form = document.querySelector("#check-form");
const button = document.querySelector("#check-button");
const output = document.querySelector("#result");
const liveNote = document.querySelector("#live-note");
const suggestions = document.querySelector("#all-places");
const placeCount = document.querySelector("#place-count");

/**
 * Build an option group.
 *
 * :param label: The group label.
 * :param places: [{value, label}].
 * :return: The <optgroup>.
 */
function group(label, places) {
  const element = document.createElement("optgroup");
  element.label = label;
  element.append(...places.map((place) => {
    const option = document.createElement("option");
    option.value = place.value;
    option.textContent = place.label;
    return option;
  }));
  return element;
}

// One list, two labelled groups. The place chosen decides the data: a real place is
// checked live against official sources, a demo place against synthetic fixtures. The
// fictional Cedar Hollow stays selected by default (the deterministic judging path).
select.replaceChildren(
  group("Demo places · synthetic (fictional)", App.page.listDemoLocations().locations.map((location) => ({ value: location.locationId, label: location.label }))),
  group("Featured real places · live official data", App.page.listLivePlaces().places
    .map((place) => ({ value: place.placeId, label: `${place.name}, ${place.county} County` }))
    .sort((a, b) => a.label.localeCompare(b.label))),
);

// Search suggestions: every California Census place (the browser filters as you type).
const allPlaces = App.page.listAllLivePlaces();
suggestions.replaceChildren(...allPlaces.map((place) => Object.assign(document.createElement("option"), { value: place.label })));
placeCount.textContent = allPlaces.length.toLocaleString("en-US");

/**
 * Which data a query will use: demo places by id or name, everything else live.
 *
 * :param query: The selected id or the typed text.
 * :return: "fixture" or "live".
 */
function modeFor(query) {
  return App.page.resolveDemoLocation(query) ? "fixture" : "live";
}

/**
 * The query the form will send: the typed text, else the selected place.
 *
 * :return: The query.
 */
function currentQuery() {
  return freeText.value.trim() || select.value;
}

/**
 * Show which data the current choice uses.
 */
function showMode() {
  const query = currentQuery();
  const live = modeFor(query) === "live";
  const typed = freeText.value.trim();
  const unmatched = live && typed.length > 0 && !App.page.resolveLivePlace(typed);
  placeMode.textContent = unmatched ? "No place matched yet" : live ? "Live · official data" : "Demo · synthetic";
  placeMode.className = `place-mode place-mode-${unmatched ? "none" : live ? "live" : "fixture"}`;
  button.textContent = live ? "Check live official data" : "Check wildfire risk";
  liveNote.hidden = !live;
}
select.addEventListener("change", showMode);
freeText.addEventListener("input", showMode);
showMode();

/**
 * Show a result in the result card.
 *
 * :param result: A FireRiskResult.
 */
function show(result) {
  output.hidden = false;
  document.querySelector("#result-empty")?.setAttribute("hidden", "");
  renderRiskResult(output, result);
}

App.page.onResult((result) => {
  // Keep the form in step with results the assistant fetched.
  const id = result.location?.locationId;
  if (id && [...select.options].some((option) => option.value === id)) {
    select.value = id;
    freeText.value = "";
    showMode();
  }
  show(result);
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const query = currentQuery();
  if (modeFor(query) === "fixture") {
    App.page.checkLocationRisk(query);
    output.focus();
    return;
  }
  output.hidden = false;
  document.querySelector("#result-empty")?.setAttribute("hidden", "");
  output.dataset.status = "PENDING";
  output.replaceChildren(Object.assign(document.createElement("p"), { className: "pending", textContent: "Reading the official CAL FIRE, Cal OES and NIFC services…" }));
  button.disabled = true;
  try {
    const result = await App.page.checkLiveLocationRisk(query);
    // An unresolved query is not published to listeners; show it here.
    if (!result.location.resolved) show(result);
  } finally {
    button.disabled = false;
    output.focus();
  }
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
      const where = result.location?.resolved ? result.location.label : `“${result.query}”`;
      const mode = result.mode === "live" ? " using live official data" : " using synthetic demo data";
      return `FireScan checked ${where}${mode}: ${result.status}. The full result, with sources and freshness, is under Check a location on this page.`;
    });
  }
} catch (error) {
  console.error("Could not tidy the demo assistant's replies", error);
}
