// FireScan's page script: wires the location form to the page object and shows results,
// including results the page's own assistant fetched.
import { App } from "./firescan-app.js";
import { renderRiskResult } from "./result-view.js";

const select = document.querySelector("#location-select");
const freeText = document.querySelector("#location-text");
const form = document.querySelector("#check-form");
const output = document.querySelector("#result");

for (const location of App.page.listDemoLocations().locations) {
  const option = document.createElement("option");
  option.value = location.locationId;
  option.textContent = location.label;
  select.append(option);
}

App.page.onResult((result) => {
  // Keep the form in step with results the assistant fetched.
  const id = result.location?.locationId;
  if (id && [...select.options].some((option) => option.value === id)) select.value = id;
  output.hidden = false;
  document.querySelector("#result-empty")?.setAttribute("hidden", "");
  renderRiskResult(output, result);
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const typed = freeText.value.trim();
  App.page.checkLocationRisk(typed || select.value);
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
      const where = result.location?.resolved ? result.location.label : `“${result.query}”`;
      return `FireScan checked ${where}: ${result.status}. The full result, with sources and freshness, is under Check a location on this page.`;
    });
  }
} catch (error) {
  console.error("Could not tidy the demo assistant's replies", error);
}
