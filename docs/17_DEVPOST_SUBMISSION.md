# DevPost Submission Draft

A draft of the DevPost write-up and the video script. Paste each section into the matching DevPost field, then edit it in your own words. Claims here are limited to what is built and tested (`README.md`, `docs/11_PROGRESS.md`). Deadline: **11 Jan 2027, 8:00 am PT**.

---

## Project name

ResilienceMesh

## Elevator pitch (tagline, 200 characters at most)

One question, four agentic websites: wildfire evacuation risk, fire weather and shelters for any California place, with your approval at every step.

(148 characters; DevPost allows 200.)

## Thumbnail

DevPost shows the thumbnail about 300 px wide, so a close-up reads better than the full page.

- **Recommended:** `docs/images/devpost-thumbnail-mesh.png`, 1280×852 PNG (3:2): the Behind the scenes mesh after Cedar Hollow, with FireScan and ShelterFind lit up and "2 agents used".
- Alternative: `docs/images/devpost-thumbnail.png`, 2400×1600 PNG (3:2): the full page after Cedar Hollow. Use it in the project gallery, where images show large.

Both were captured on the hosted site with the demo assistant (no key).

## Links

- **Site URL (put this first; the judges' check reads the first site link):** https://resiliencemesh.karthikrt-rt.workers.dev/
- FireScan: https://firescan-demo.karthikrt-rt.workers.dev/
- FireWeather: https://fireweather-demo.karthikrt-rt.workers.dev/
- ShelterFind: https://shelterfind-demo.karthikrt-rt.workers.dev/
- Code (Apache-2.0): https://github.com/karthikrt09/ResilienceMesh
- Video: *(YouTube link, once uploaded)*

---

## About the project

> **Demonstration only.** Not an official emergency or warning service. In immediate danger, call 911 and follow official alerts and local authorities. Demo places are fictional and their data is synthetic.

### Inspiration

When a wildfire is near, the answers people need are spread across many places. Is there an evacuation order or warning here? Is a Red Flag Warning in force? Where is an open shelter, and does it take pets? Each answer lives on a different site, and people under stress have to visit each one, read it and piece it together.

The Open Agentic Web suggested a different shape. What if each specialist site kept its own data and its own page, but also offered its abilities to agents? Then one coordinating site could ask the right specialists for you, with your permission, and bring the verified answers together in one place.

### What it does

ResilienceMesh is made of four independent agentic websites. Each works on its own for a person, and each exposes its abilities to compatible agents:

- **FireScan** checks a California place for wildfire evacuation risk signals and answers with one of three statuses: `RISK_SIGNAL_PRESENT`, `NO_IDENTIFIED_RISK` or `UNKNOWN`. `UNKNOWN` never means safe, and distance to a fire is never treated as an evacuation status.
- **FireWeather** reports active National Weather Service Red Flag Warnings and Fire Weather Watches. Fire weather means fires could start and spread fast; it is never shown as a fire or an evacuation order.
- **ShelterFind** lists open emergency shelters with capacity, pets and accessibility marked known, unknown or stale. Missing capacity is "unknown, call ahead", never zero or full. It reserves nothing.
- **ResilienceMesh** is the coordinator: one chat where you ask about a place.

How a question flows:

1. You ask ResilienceMesh about a place. A consent card names FireScan's address and the exact request. Nothing is sent until you press **Allow**.
2. If FireScan reports an evacuation risk signal, ResilienceMesh asks **ShelterFind** for open shelters, after another Allow.
3. If FireScan reports no identified risk, or cannot tell, it asks **FireWeather** instead: no fire yet, but could one start and spread fast?
4. A status bar pinned above the chat keeps FireScan's answer in view: red for a risk signal, teal for no identified risk ("not an all-clear"), grey for unknown ("never means safe"). Each answer card shows its sources, update and retrieval times, and whether its data is live or demo.
5. Under the shelters, you can review and approve a **simulated** hold. An Action Review shows where the request goes and its exact arguments; ShelterFind then asks you to confirm in its own window. Nothing real is reserved, and no personal details are asked for.

The page enforces these rules, not just the AI: ShelterFind is never contacted without a risk signal, and FireWeather never with one.

Two ways to try it:

- **Demo places (the judging path):** Cedar Hollow (risk signal, shelters, simulated hold), Laurel Flats (no identified risk, Red Flag Warning), Granite Gap (unknown: outside the covered area; no fire-weather alert) and Dry Creek Bend (unknown: the source is stale; fire weather unknown too). Their results are fictional and repeatable.
- **Real places:** any of 1,600+ California cities and communities, checked live against official public data (CAL FIRE and Cal OES evacuation zones, NIFC wildfire incidents and NWS alerts), with a map. Shelter data is always synthetic; for a real place, ShelterFind points to the county's official list and 211.

The built-in demo assistant is free and needs no key. For written answers from a real AI, visitors can connect their own provider; their key stays in their own browser and is never sent to any of the sites.

### How I built it

- **The official mechanism, unchanged.** Each site publishes its agent network (`agent-manifest.json` and a `.network.json`) and runs it in the browser with the official Open Agentic Web runtime, copied unchanged. A check in the build fails if any copy differs. ResilienceMesh lists the three partners by their network URLs; it is not one app hiding three API clients.
- **Sharing with other sites.** FireScan, FireWeather and ShelterFind share read-only abilities through their action bridges, only with the sites they list. A separate test site calls FireScan too, showing that any compatible agent can reuse it.
- **Checked answers.** Every partner answer is validated against a shared JSON Schema contract (FireRiskResult, FireWeatherResult, ShelterResult, CapacityCheck and DemoHoldReceipt) before it is shown.
- **Live data adapters.** Official ArcGIS evacuation-zone layers matched against each place's Census boundary, NIFC incidents and the NWS alerts API matched by NWS zone. Every source is credited with its timestamps.
- **Static sites, no backend.** Plain HTML, CSS and JavaScript on Cloudflare Workers static assets, with a restrictive Content-Security-Policy on every page. No login, no tracking, no GPS, no database.
- **Testing.** Unit and conformance tests, plus Playwright browser tests of the full multi-site flow (consent, decline, model skips, the runtime's time limit, the simulated hold and phone layouts). Tests never reach the live network: they use saved real responses. All four sites were checked with axe-core (WCAG 2.1 AA) at desktop and phone widths. The official conformance check passes on all four hosted sites.

*(Optional, if you wish to say it: "I used Claude Code as a coding assistant throughout.")*

### Challenges I ran into

- **Honest status without overreach.** It is tempting to say "safe" when no order is found, or to guess risk from distance to a fire. I chose three strict statuses, where `UNKNOWN` never means safe, and a teal bar that says "not an all-clear".
- **The AI as a helper, not the authority.** A real model sometimes skipped a partner. The page now enforces which partner may be asked, and offers an **Ask** button when a model skips a step.
- **Time limits and slow approvals.** The official runtime allows 90 seconds per question, and time spent waiting on a consent card counts. A late Allow used to be lost. Now ResilienceMesh sends that one approved request itself, without changing the official runtime.
- **Real data is messy.** Evacuation layers have stale records, places do not match zones neatly, and NWS alerts are by zone, not by city. Every answer carries its source times and marks stale data.

### Accomplishments that I'm proud of

- Four interconnected agentic websites that work together and also stand alone, all built on the unchanged official runtime.
- Consent at every site-to-site step, and a visitor's own AI key that never leaves their browser (tested).
- An approved, simulated action with a review step, a second confirmation on the partner's own page and an audit log.
- Live official data for every California place, with a repeatable demo path for judges.

### What I learned

- Agentic websites work best when each site owns its data and states its abilities plainly, and the coordinator only composes them.
- In safety-critical areas, the important rules belong in code the AI cannot override; the AI is best used for understanding the question and writing the answer.

### What's next for ResilienceMesh

- **AirWatch:** air-quality alerts as a fifth agent website.
- A validated live shelter source, after checking its terms, freshness and field meanings.
- More partners from the community list of agentic websites, such as road closures or transport, each checked before it is trusted.

### Built with

`javascript`, `html`, `css`, `open-agentic-web`, `cloudflare-workers`, `json-schema`, `playwright`, `axe-core`, `leaflet`, `arcgis`, `national-weather-service-api`, `usgs-national-map`, `otari`

---

## Otari question (only if the demo or video uses Otari)

- Otari account email: *(your Otari account email)*
- Feedback (one sentence): "Otari made bring-your-own-key easy to wire into a browser-only site; `alibaba/qwen3-235b-a22b-instruct-2507` finished the Cedar Hollow demo in about 29 seconds, while the default `alibaba/qwen3.8-flash` returned HTTP 502 for me."

---

## Screenshots (DevPost gallery)

Take each at desktop width, with no API key visible anywhere:

1. ResilienceMesh after Cedar Hollow: red status bar, FireScan card and shelters.
2. ResilienceMesh after Laurel Flats: teal bar with the gold fire-weather line.
3. The consent card ("Allow") for a partner site.
4. The Action Review and the simulated hold receipt.
5. FireScan, FireWeather and ShelterFind, each on its own.
6. Behind the scenes: the mesh panel with the partners lit up.

---

## Video script (under 2 minutes)

Rules: browser footage only, **your own voice** (not AI-generated), public on YouTube, no music unless licensed, no agency logos, and do not show the fire.ca.gov site. Use the demo assistant (no key on screen). Before recording, clear the chat (reload) and use "Allow" on each card.

About 270 words at a calm pace. Times are targets.

| Time | On screen | Narration (say it in your own words) |
|---|---|---|
| 0:00–0:12 | ResilienceMesh start page | "When a wildfire is near, the answers you need are on different websites: evacuation orders, fire weather, shelters. ResilienceMesh brings them together, using the Open Agentic Web." |
| 0:12–0:27 | Open Agent sites menu; quickly show FireScan, FireWeather, ShelterFind tabs | "It's four independent agentic websites. FireScan checks evacuation risk, FireWeather checks fire-weather alerts, and ShelterFind lists shelters. Each works on its own for people, and exposes its abilities to other agents." |
| 0:27–0:45 | Press Cedar Hollow · demo; the FireScan consent card; press Allow | "I ask about Cedar Hollow, a fictional demo place. Before ResilienceMesh contacts another site, it asks me: here's FireScan's address and the exact request. Nothing is sent until I allow it." |
| 0:45–1:02 | Red bar appears; ShelterFind card; Allow; shelters | "FireScan reports an evacuation risk signal, with its sources and times. Because there's a risk, it asks ShelterFind for open shelters. Unknown capacity says 'call ahead', never full." |
| 1:02–1:22 | Review a simulated hold → Action Review → Approve → ShelterFind window → Place simulated hold → receipt | "I can request a simulated hold. I review exactly what's sent, approve, and confirm again on ShelterFind's own page. Nothing real is reserved." |
| 1:22–1:38 | Laurel Flats · demo; Allow; teal bar with gold Red Flag line | "For Laurel Flats there's no evacuation signal, so it checks FireWeather instead: a Red Flag Warning means fires could start and spread fast. And unknown never means safe." |
| 1:38–1:52 | Behind the scenes / Activity log; then the `.network.json` in a tab | "Every step is logged. Each site publishes its agent network and runs it in the browser on the official runtime. The demo needs no AI key; visitors can bring their own, and it never leaves their browser." |
| 1:52–2:00 | Back to the start page | "ResilienceMesh: one question, many trusted sites, and you stay in control." |

Tips:

- Record at 1280×720 or 1920×1080, browser zoom 100–110%, no other tabs or bookmarks visible.
- Do one practice run; the demo assistant answers in a few seconds per step.
- Trim pauses in editing so the video stays under 2:00.
