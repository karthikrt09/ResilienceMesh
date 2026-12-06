// FireScan's page script: wires the location form to the page object and shows results,
// including results the page's own assistant fetched.
import { App } from "./firescan-app.js";
import { renderRiskResult } from "./result-view.js";
import { PlaceCombobox, parseQuery } from "./place-combobox.js";
import { placeMapInResult, showRiskMap } from "./risk-map.js";

const placeMode = document.querySelector("#place-mode");
const form = document.querySelector("#check-form");
const button = document.querySelector("#check-button");
const output = document.querySelector("#result");
const liveNote = document.querySelector("#live-note");
const input = document.querySelector("#place-input");
const mapBox = document.querySelector("#result-map");
// The network's public URL, shown on the page (no inline script: the CSP allows none).
document.querySelector("#network-url").textContent = new URL("firescan", document.baseURI).href;

// Live results get a map of the place, its zones and nearby fires (ADR-020).
App.page.enableMaps();

// One search box for every place (ADR-018): "demo" lists the fictional demo places, any
// other text the real California places. Demo Cedar Hollow is filled in at first, so the
// default check stays the deterministic judging path.
const demoPlaces = App.page.listDemoLocations().locations.map((location) => ({ id: location.locationId, name: location.name, county: location.county, kind: "demo" }));
const realPlaces = App.page.listAllLivePlaces().map((place) => ({ id: place.placeId, name: place.name, county: place.county, kind: place.kind }));
document.querySelector("#place-count").textContent = realPlaces.length.toLocaleString("en-US");
const combobox = new PlaceCombobox({
  input,
  list: document.querySelector("#place-options"),
  places: [...demoPlaces, ...realPlaces],
  featuredIds: App.page.listLivePlaces().places.map((place) => place.placeId),
  allowCoordinates: true,
  onChange: () => showMode(),
});

/**
 * What the form will check: the chosen place's id, else the typed text.
 *
 * :return: {query, mode: "fixture"|"live", matched}.
 */
function currentChoice() {
  const place = combobox.selected;
  if (place) return { query: place.id, mode: place.kind === "demo" ? "fixture" : "live", matched: true };
  const text = input.value.trim();
  const { demo, rest } = parseQuery(text);
  const demoId = demo ? App.page.resolveDemoLocation(rest) : "";
  if (demoId) return { query: demoId, mode: "fixture", matched: true };
  return { query: text, mode: "live", matched: Boolean(text) && !demo && Boolean(App.page.resolveLivePlace(text)) };
}

/**
 * Show which data the current choice uses.
 */
function showMode() {
  const { mode, matched } = currentChoice();
  const live = mode === "live";
  placeMode.textContent = !matched ? (input.value.trim() ? "Pick a place from the list" : "Type a place") : live ? "Live · official data" : "Demo · synthetic";
  placeMode.className = `place-mode place-mode-${!matched ? "none" : live ? "live" : "fixture"}`;
  button.textContent = live ? "Check live official data" : "Check wildfire risk";
  liveNote.hidden = !live;
}
combobox.select("demo-cedar-hollow");

// ResilienceMesh links here with ?place=<id> to open the full map: fill the box and check.
const linked = new URLSearchParams(location.search).get("place");
if (linked && /^live-[a-z0-9-]+$/.test(linked) && App.page.resolveLivePlace(linked)) {
  combobox.select(linked);
  queueMicrotask(() => form.requestSubmit());
}

/**
 * Show a result in the result card.
 *
 * :param result: A FireRiskResult.
 */
function show(result) {
  output.hidden = false;
  document.querySelector("#result-empty")?.setAttribute("hidden", "");
  renderRiskResult(output, result);
  placeMapInResult(mapBox, output);
  showRiskMap(mapBox, { result, mapData: App.page.mapDataFor(result) }).catch((error) => console.error("Map failed", error));
}

App.page.onResult((result) => {
  // Keep the box in step with results the assistant fetched.
  const id = result.location?.locationId;
  if (id && combobox.selected?.id !== id) combobox.select(id);
  show(result);
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const { query, mode } = currentChoice();
  if (mode === "fixture") {
    App.page.checkLocationRisk(query);
    output.focus();
    return;
  }
  output.hidden = false;
  document.querySelector("#result-empty")?.setAttribute("hidden", "");
  output.dataset.status = "PENDING";
  showRiskMap(mapBox, { result: null });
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
