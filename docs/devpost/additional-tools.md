Besides the four agentic websites, I built these reusable pieces. All are open source (Apache-2.0) in the [ResilienceMesh repository](https://github.com/karthikrt09/ResilienceMesh), and the three partner sites are themselves services other agents can call.

**Agent capabilities any compatible site can use**

- **FireScan, FireWeather and ShelterFind as public services.** Each publishes its agent network and shares read-only actions through its action bridge (`check_location_risk`, `check_fire_weather`, `find_open_shelters`, and more). Any Open Agentic Web site can call them after its visitor approves; a separate test site already does.
- **Shared result contracts.** JSON Schemas for wildfire answers (FireRiskResult, FireWeatherResult, ShelterResult, CapacityCheck, DemoHoldReceipt), with honest statuses such as `UNKNOWN` that never means safe. Another team can adopt them to exchange evacuation, fire-weather or shelter data. ([contracts/](https://github.com/karthikrt09/ResilienceMesh/tree/main/contracts))

**Building blocks for California sites**

- **Every California place, offline.** A list of all 1,600+ California cities and Census communities with their county and official interior point, built by a script from public-domain state data, plus a fast place search and an accessible suggestion box. No geocoding service or key needed. ([shared/js/ca-places.js](https://github.com/karthikrt09/ResilienceMesh/blob/main/shared/js/ca-places.js), [tools/build-ca-places.mjs](https://github.com/karthikrt09/ResilienceMesh/blob/main/tools/build-ca-places.mjs))
- **Live evacuation-zone adapter.** Reads the official CAL FIRE and Cal OES evacuation-zone layers and NIFC incidents from the browser, matches a place by its Census boundary rather than its centre point, and marks stale records. ([apps/firescan/js/live/](https://github.com/karthikrt09/ResilienceMesh/tree/main/apps/firescan/js/live))
- **NWS fire-weather adapter.** Finds a place's NWS zone and returns only active Red Flag Warnings and Fire Weather Watches, with their times. ([apps/fireweather/js/weather-engine.js](https://github.com/karthikrt09/ResilienceMesh/blob/main/apps/fireweather/js/weather-engine.js))
- **Risk map.** Draws the place boundary, evacuation zones coloured by official status and nearby fires on USGS The National Map (public domain, no key). ([shared/js/risk-map.js](https://github.com/karthikrt09/ResilienceMesh/blob/main/shared/js/risk-map.js))

**Tools for building and testing agentic websites**

- **Runtime sync and check.** Copies the official runtime into each site and fails the build if any copy differs, so a site provably runs the unchanged runtime. ([tools/sync.mjs](https://github.com/karthikrt09/ResilienceMesh/blob/main/tools/sync.mjs))
- **Multi-site browser test harness.** Starts several agentic sites on separate local origins and drives the real cross-site flow in Chromium (consent cards, declines, a model skipping a step, the runtime's time limit, approved actions), using saved real responses so tests never hit the live network. ([e2e/harness.mjs](https://github.com/karthikrt09/ResilienceMesh/blob/main/e2e/harness.mjs))
- **A chat-first page kit.** A shared ask box with place suggestions, a "Behind the scenes" mesh that lights up each agent website as it is asked, and an information overlay for About, How it works, AI model and the activity log, all keyboard-accessible and checked with axe-core. ([shared/js/](https://github.com/karthikrt09/ResilienceMesh/tree/main/shared/js))
