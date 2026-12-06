// ShelterFind's page script: wires the search form to the page object and shows results,
// including results the page's own assistant fetched.
import { App } from "./shelterfind-app.js";
import { renderShelterResult } from "./shelter-view.js";
import { PlaceCombobox } from "./place-combobox.js";
import { censusPlaces } from "./place-search.js";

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
