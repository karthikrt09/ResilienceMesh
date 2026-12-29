# ResilienceMesh: wildfire help, coordinated by agent websites

**Live demo:** [ResilienceMesh](https://resiliencemesh.karthikrt-rt.workers.dev/) · [FireScan](https://firescan-demo.karthikrt-rt.workers.dev/) · [FireWeather](https://fireweather-demo.karthikrt-rt.workers.dev/) · [ShelterFind](https://shelterfind-demo.karthikrt-rt.workers.dev/)

ResilienceMesh is an entry in the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/). It shows how independent websites can work together through AI agents that run in the visitor's browser. A person asks one question about a California place. ResilienceMesh asks a specialist site, FireScan, through the official open agentic web mechanism, and only after the person approves. If FireScan reports a risk signal, ResilienceMesh then asks ShelterFind for open shelters; if it reports no identified risk, or cannot tell, it asks FireWeather for National Weather Service fire-weather alerts instead. Each partner is asked only after the person approves. It shows the evidence-backed answers together, with sources, update times and a map.

> **Demonstration only.** This is not an official emergency or warning service. Follow official emergency alerts and local authorities, and call 911 if you are in immediate danger. AI answers can be wrong; demo places are fictional and their data is synthetic.

## What it does

- **One ask box.** Each site has a single place to ask: the assistant's chat box, with California place suggestions inside it. Verified results appear as cards in the conversation, and a small **Behind the scenes** panel shows a mesh of the agent websites, lighting up as each one is asked, and the steps. On phones the panel folds under the chat.
- **A calm start page, California only.** A **CA** badge sits beside each logo. Everything else (about this demo and its AI, how it works, AI model settings and the activity log) opens in one overlay from **ⓘ About**, **⚙ AI model** or the "About this demo" link.
- **Four independent websites, each usable on its own.**
  - [FireScan](https://firescan-demo.karthikrt-rt.workers.dev/) checks a California place for wildfire evacuation risk signals.
  - [FireWeather](https://fireweather-demo.karthikrt-rt.workers.dev/) shows active National Weather Service Red Flag Warnings and Fire Weather Watches for a California place. Fire weather means fires can start and spread fast; it is never shown as a fire or an evacuation order.
  - [ShelterFind](https://shelterfind-demo.karthikrt-rt.workers.dev/) lists open emergency shelters near a demo place, with capacity, pets and accessibility marked known, unknown or stale. It reserves nothing.
  - [ResilienceMesh](https://resiliencemesh.karthikrt-rt.workers.dev/) is the coordinating portal.
  - Each publishes its own agent network (`agent-manifest.json` + `.network.json`), runs it in the browser with the official runtime, and has its own assistant and AI model settings.
- **Sites calling sites, with consent.**
  - ResilienceMesh's coordinator calls FireScan's network by URL.
  - A consent card names FireScan's address and the exact request, and nothing is sent until the visitor presses **Allow**.
  - FireScan's network then runs in the visitor's browser, on the visitor's model and key.
  - When FireScan reports no identified risk, or cannot tell (`UNKNOWN`), a card asks to check FireWeather: is a Red Flag Warning or Fire Weather Watch in force, so a fire could start and spread fast? Its answer is a gold card and one gold line in the bar on top. It never changes the evacuation status.
  - Only when FireScan reports `RISK_SIGNAL_PRESENT` does a card instead ask to search ShelterFind. ShelterFind is never contacted without a risk signal, and FireWeather never with one (the page enforces this, not just the AI). If a model skips a partner, the card offers an **Ask** button that asks that partner directly after your click. Time you spend on a card does not count against the runtime's 90-second limit per question, so a slow Allow still gets its answer.
  - FireScan, FireWeather and ShelterFind share read-only capabilities with other sites through their action bridges. A separate test site uses FireScan's too.
- **Three honest answers.**
  - `RISK_SIGNAL_PRESENT`, `NO_IDENTIFIED_RISK` or `UNKNOWN`.
  - `UNKNOWN` never means safe, and distance to a fire is never treated as an evacuation status.
  - Every answer lists its sources, their update and retrieval times, live or demo mode, and freshness.
- **Real official data, or repeatable demo data.**
  - Type **demo** in the ask box for four fictional places with deterministic synthetic results, which is the judging path.
  - Or type any of the 1,600+ California cities and communities to check them live.
  - Live checks read the official CAL FIRE and Cal OES evacuation zones, the Cal OES county inventory and NIFC wildfire incidents. FireWeather reads active alerts from the National Weather Service API (`api.weather.gov`), matched to the place by NWS zone. Each place is matched against its official Census boundary, not just its centre point.
- **Shelter answers that never overstate.**
  - `RESULTS`, `NO_PUBLISHED_MATCH` (never "no shelters") or `UNKNOWN`.
  - Missing capacity is "unknown — call ahead", never zero or full; an old figure is marked with its time. Nothing is ever reserved.
  - Shelter data is synthetic; a real place says so and points to the county's official list and 211.
- **One approved, simulated action.**
  - Under ShelterFind's results, ResilienceMesh offers a simulated hold at the nearest shelter with known, current capacity.
  - An **Action Review** shows where it goes, the exact arguments and a request ID. **Reject** sends nothing. **Approve** opens ShelterFind's own window, where you confirm again.
  - ShelterFind keeps the hold in your browser only and shows it with an audit log. Nothing real is reserved, and no personal details are asked for.
  - Repeating a request changes nothing. If the window closes before an answer, the outcome is shown as unknown and is never retried on its own.
- **A map after a live check.**
  - The place boundary, the evacuation zones coloured by official status (stale records dashed) and nearby fires.
  - Drawn on USGS The National Map (public domain, no key).
- **Privacy and safety by design.**
  - No login, no tracking, no GPS, no address search, and no real personal data.
  - The default AI is a free, keyless demo mock. A note under every ask box says so. A visitor's own key stays in their browser and goes only to the provider they choose, never to another site (tested). On a shared computer, **Delete setup** under ⚙ AI model removes it.
  - Each page sends a restrictive Content-Security-Policy.
  - Checked with axe-core (WCAG 2.1 AA) on all four sites at desktop and phone widths, and usable by keyboard.

## How it maps to the Open Agentic Web specification

| Requirement | Where |
|---|---|
| Public JSON describing the agent network | `apps/<site>/agent-manifest.json`, `apps/<site>/<site>.network.json` (CORS `*`) |
| Browser runtime | `apps/<site>/runtime/`: the official runtime (commit `b747a43`, 29 Dec 2026), copied unchanged (checked by `node tools/sync.mjs --check`) |
| Interface for users and agents | Each site's page and chat; shared reads in `apps/firescan/bridge/`, `apps/fireweather/bridge/` and `apps/shelterfind/bridge/`, and ShelterFind's one approved write (`hold_demo_space`) |
| AI model and key settings | The runtime's settings panel, under ⚙ AI model in the information overlay |
| Calls between sites | `resiliencemesh.hocon` lists FireScan's, FireWeather's and ShelterFind's network URLs; `allowed_peers` names their origins |
| Approval before an irreversible action | ResilienceMesh's Action Review, then ShelterFind's own window (`apps/shelterfind/bridge/hold-window.js`) |

Spec: [MVP Profile 0.3](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md). Decisions and the requirement-by-requirement mapping: `docs/10_DECISIONS.md`, `docs/12_SPEC_REQUIREMENTS_EXTRACT.md`, `docs/16_RULES_COMPLIANCE_CHECK.md`.

## Try it

1. Open [ResilienceMesh](https://resiliencemesh.karthikrt-rt.workers.dev/) and press **Cedar Hollow · demo** under the ask box (or type `demo`, pick Cedar Hollow from the suggestions and press **Send**).
2. Press **Allow** on the highlighted card in the conversation. Cedar Hollow has a risk signal, so a second card asks to search ShelterFind: press **Allow** again to see open shelters under the risk result. A bar pinned above the conversation keeps FireScan's answer in view while the rest runs: red for a risk signal, calm teal for no identified risk (never an all-clear), grey for unknown (never safe). Behind the scenes, on the right, lights up each agent website as it is asked; **Activity log** there opens every step.
   FireScan's answer appears as soon as it arrives, while ShelterFind is asked. Try demo Laurel Flats too: no evacuation risk signal, so the second card asks FireWeather instead, and the bar on top reads "No identified risk" with a gold "Fire weather: Red Flag Warning until …" line.
3. Under the Cedar Hollow shelters, press **Review a simulated hold**, check the Action Review, then **Approve and open ShelterFind** and **Place simulated hold** in ShelterFind's window (allow pop-ups if asked). The receipt appears on ResilienceMesh, and ShelterFind's page lists the hold under Simulated holds.
4. Open [FireWeather](https://fireweather-demo.karthikrt-rt.workers.dev/) on its own and ask about a demo place or a real one, such as Paradise (live NWS alerts; often none).
5. Type a real place, such as `Is there a wildfire risk near Paradise`, pick it from the suggestions (marked LIVE) and send, to check live official data and see the map.
6. Optional: press **⚙ AI model** in the top bar and connect your own provider (for example **Connect with Otari**, then set Model to `alibaba/qwen3-235b-a22b-instruct-2507`) for written answers from a real model. A model that does not "think" before answering is much faster here: the Cedar Hollow demo finished in 29 s with that model and in 141 s with `alibaba/qwen3-32b`.

## Run locally

Needs Node.js 22 or later. The sites are static files with no runtime dependencies. Playwright with Chromium is needed only for the browser tests.

```bash
node tools/agentify-website/scripts/serve_site.mjs apps/firescan --port 8081 --open-as localhost
```

```bash
node tools/agentify-website/scripts/serve_site.mjs apps/resiliencemesh --port 8080 --open-as 127.0.0.1
```

```bash
node tools/agentify-website/scripts/serve_site.mjs apps/shelterfind --port 8083 --open-as localhost
```

```bash
node tools/agentify-website/scripts/serve_site.mjs apps/fireweather --port 8084 --open-as localhost
```

Then open http://localhost:8081/ (FireScan), http://localhost:8083/ (ShelterFind), http://localhost:8084/ (FireWeather) and http://127.0.0.1:8080/ (ResilienceMesh). The sites must run on different origins. A local ResilienceMesh calls the partners' hosted addresses, set in `apps/resiliencemesh/js/config.js`; the browser tests point a temporary copy at the local partners.

## Tests

```bash
npm test
```

This runs lint, the sync and official build checks, the unit and conformance tests, and the Chromium browser suite. The browser suite starts its own servers on ports 8080–8084, so stop any you started. Tests never reach the internet: live sources are answered from saved real responses in `tests/fixtures/live/` and `tests/fixtures/nws/`, and map tiles and AI providers are stubbed.

## Project layout

| Path | Contents |
|---|---|
| `apps/firescan/`, `apps/fireweather/`, `apps/shelterfind/`, `apps/resiliencemesh/` | One static site each (deployed to Cloudflare Workers from this repository) |
| `shared/` | Code, styles, fonts and libraries copied into each site by `tools/sync.mjs` |
| `contracts/` | The result JSON Schemas the sites share (FireRiskResult, FireWeatherResult, ShelterResult, CapacityCheck, DemoHoldReceipt) |
| `tools/` | The vendored official skill (`tools/agentify-website/`), plus the sync, build, lint and place-list tools |
| `tests/`, `e2e/` | Unit/conformance tests and browser tests |
| `docs/` | Product brief, architecture, decisions (ADRs), progress and compliance notes |

## Status

| Phase | Status |
|---|---|
| 0. Pin the spec, run the official examples | Done |
| 1. ResilienceMesh and FireScan, consent and demo data | Done |
| 2. Live official data, every California place, map, place search | Done |
| Rules and spec check, CSP, key-safety tests, Otari review | Done |
| 3. ShelterFind (shelter information site), asked only on a risk signal | Done (synthetic shelter data; a live shelter source awaits validation) |
| 4. Action review and a simulated, approved action | Done (verified on the hosted sites; accessibility scan clean; demo under 90 seconds) |
| Chat-first redesign: one ask box, results in the chat, Behind the scenes panel | Done (verified on the hosted sites; accessibility scan clean) |
| Calm start page: information overlay, mesh panel, California badge | Done (accessibility scan clean) |
| Current official runtime (29 Dec 2026), each agent lists its website tools | Done (all tests pass) |
| Pinned risk bar and short verified cards | Done (accessibility scan clean) |
| FireWeather: NWS fire-weather alerts when there is no evacuation signal; status bar for every answer | Done locally (accessibility scan clean); hosting needs the new `fireweather-demo` Worker |
| A quieter one-line top menu, with the partner sites under "Agent sites" | Done (accessibility scan clean) |
| 5. MobilityHub (stretch) | Planned |
| 6. Release and submission | Planned |

Latest details: `docs/11_PROGRESS.md`.

## Data sources and credits

- **CAL FIRE** "California Evacuation Status Zones".
- **Cal OES** "California Evacuation Aggregation Layer" and "County Evacuation Inventory".
- **NIFC** WFIGS "Current Wildland Fire Incident Locations".
- **California Department of Technology** Census place and county boundaries (public domain).
- **National Weather Service** active alerts API, `api.weather.gov` (US Government open data, free for any use).
- **USGS** The National Map basemaps (public domain).

All are read live from public services and attributed in every result. ShelterFind's shelters are synthetic demo data; no shelter source is used yet. No agency logos are used, and the project is not affiliated with any agency. Otari and Mozilla are trademarks of Mozilla; the project is independent and not affiliated with or endorsed by Mozilla or Mozilla.ai. Full register: `THIRD_PARTY.md`.

## Licence

Apache License 2.0 (`LICENSE`). Third-party parts keep their own licences: the official runtime (Apache-2.0), Leaflet (BSD-2-Clause) and Montserrat (SIL OFL 1.1). See `NOTICE`.
