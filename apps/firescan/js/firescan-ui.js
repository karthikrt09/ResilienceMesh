// FireScan's page script: wires the location form to the page object and shows results,
// including results the page's own assistant fetched.
import { App } from "./firescan-app.js";
import { renderRiskResult } from "./result-view.js";

const select = document.querySelector("#location-select");
const selectLabel = document.querySelector("#location-select-label");
const freeText = document.querySelector("#location-text");
const freeTextLabel = document.querySelector("#location-text-label");
const form = document.querySelector("#check-form");
const button = document.querySelector("#check-button");
const output = document.querySelector("#result");
const liveNote = document.querySelector("#live-note");
const modeInputs = [...document.querySelectorAll('input[name="mode"]')];

/**
 * The data mode the visitor chose: "fixture" (default) or "live".
 *
 * :return: The mode.
 */
function currentMode() {
  return modeInputs.find((input) => input.checked)?.value === "live" ? "live" : "fixture";
}

/**
 * Fill the place list and labels for a mode.
 *
 * :param mode: "fixture" or "live".
 */
function showMode(mode) {
  const places = mode === "live"
    ? App.page.listLivePlaces().places.map((place) => ({ value: place.placeId, label: place.label }))
    : App.page.listDemoLocations().locations.map((location) => ({ value: location.locationId, label: location.label }));
  select.replaceChildren(...places.map((place) => {
    const option = document.createElement("option");
    option.value = place.value;
    option.textContent = place.label;
    return option;
  }));
  selectLabel.textContent = mode === "live" ? "Real place" : "Demo location";
  freeTextLabel.firstChild.textContent = mode === "live" ? "Or type a place name or coordinates (lat, lon) " : "Or type a place name or id ";
  freeText.placeholder = mode === "live" ? "e.g. 34.448, -119.243" : "e.g. Cedar Hollow";
  button.textContent = mode === "live" ? "Check live official data" : "Check wildfire risk";
  liveNote.hidden = mode !== "live";
}
for (const input of modeInputs) input.addEventListener("change", () => showMode(currentMode()));
showMode(currentMode());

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
  const mode = result.mode === "live" ? "live" : "fixture";
  if (mode !== currentMode()) {
    for (const input of modeInputs) input.checked = input.value === mode;
    showMode(mode);
  }
  const id = result.location?.locationId;
  if (id && [...select.options].some((option) => option.value === id)) select.value = id;
  show(result);
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const query = freeText.value.trim() || select.value;
  if (currentMode() === "fixture") {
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
