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
  renderRiskResult(output, result);
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const typed = freeText.value.trim();
  App.page.checkLocationRisk(typed || select.value);
  output.focus();
});
