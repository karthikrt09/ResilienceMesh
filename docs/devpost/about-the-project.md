> **Demonstration only.** Not an official emergency or warning service. In immediate danger, call 911 and follow official alerts and local authorities. Demo places are fictional and their data is synthetic.

**Try it:** [ResilienceMesh](https://resiliencemesh.karthikrt-rt.workers.dev/) · [FireScan](https://firescan-demo.karthikrt-rt.workers.dev/) · [FireWeather](https://fireweather-demo.karthikrt-rt.workers.dev/) · [ShelterFind](https://shelterfind-demo.karthikrt-rt.workers.dev/) · [Code on GitHub](https://github.com/karthikrt09/ResilienceMesh)

## Inspiration

When a wildfire is near, the answers people need are spread across many places. Is there an evacuation order or warning here? Is a Red Flag Warning in force? Where is an open shelter, and does it take pets? Each answer lives on a different site, and people under stress have to visit each one and piece it together.

The Open Agentic Web suggested a different shape: each specialist site keeps its own data and its own page, but also offers its abilities to agents. Then one coordinating site can ask the right specialists for you, with your permission, and bring the verified answers together in one place.

## What it does

ResilienceMesh is made of **four independent agentic websites**. Each works on its own for a person, and each exposes its abilities to compatible agents:

- **FireScan** checks a California place for wildfire evacuation risk signals and answers with one of three statuses: `RISK_SIGNAL_PRESENT`, `NO_IDENTIFIED_RISK` or `UNKNOWN`. Unknown never means safe, and distance to a fire is never treated as an evacuation status.
- **FireWeather** reports active National Weather Service Red Flag Warnings and Fire Weather Watches. Fire weather means fires could start and spread fast; it is never shown as a fire or an evacuation order.
- **ShelterFind** lists open emergency shelters, with capacity, pets and accessibility marked known, unknown or stale. Missing capacity is "unknown, call ahead", never zero or full. It reserves nothing.
- **ResilienceMesh** is the coordinator: one chat where you ask about a place.

How a question flows:

1. You ask ResilienceMesh about a place. A consent card names FireScan's address and the exact request. Nothing is sent until you press **Allow**.
2. If FireScan reports an evacuation risk signal, ResilienceMesh asks **ShelterFind** for open shelters, after another Allow.
3. If FireScan reports no identified risk, or cannot tell, it asks **FireWeather** instead: no fire yet, but could one start and spread fast?
4. A status bar pinned above the chat keeps FireScan's answer in view: red for a risk signal, teal for no identified risk ("not an all-clear"), grey for unknown ("never means safe"). Every answer shows its sources, update and retrieval times, and whether its data is live or demo.
5. Under the shelters, you can review and approve a **simulated** hold. An Action Review shows where the request goes and its exact arguments; ShelterFind then asks you to confirm in its own window. Nothing real is reserved, and no personal details are asked for.

The page enforces these rules, not just the AI: ShelterFind is never contacted without a risk signal, and FireWeather never with one.

**Two ways to try it:**

- **Demo places (repeatable, for judging):** _Cedar Hollow_ (risk signal, shelters, simulated hold), _Laurel Flats_ (no identified risk, Red Flag Warning), _Granite Gap_ (unknown: outside the covered area) and _Dry Creek Bend_ (unknown: the source is stale).
- **Real places:** any of 1,600+ California cities and communities, checked live against official public data (CAL FIRE and Cal OES evacuation zones, NIFC wildfire incidents and NWS alerts), with a map. Shelter data is always synthetic; for a real place, ShelterFind points to the county's official list and 211.

The built-in demo assistant is free and needs no key. For written answers from a real AI, visitors can connect their own provider; their key stays in their own browser and is never sent to any of the sites.

## How I built it

- **The official mechanism, unchanged.** Each site publishes its agent network (`agent-manifest.json` and a `.network.json`) and runs it in the browser with the official Open Agentic Web runtime, copied unchanged; a check in the build fails if any copy differs. ResilienceMesh lists the three partners by their network URLs. It is not one app hiding three API clients.
- **Sharing with other sites.** FireScan, FireWeather and ShelterFind share read-only abilities through their action bridges, only with the sites they list. A separate test site calls FireScan too, showing that any compatible agent can reuse it.
- **Checked answers.** Every partner answer is validated against a shared JSON Schema contract before it is shown.
- **Live data.** Official evacuation-zone layers matched against each place's Census boundary, NIFC incidents, and the NWS alerts API matched by NWS zone. Every source is credited with its timestamps.
- **Static sites, no backend.** Plain HTML, CSS and JavaScript on Cloudflare Workers, with a restrictive Content-Security-Policy on every page. No login, no tracking, no GPS, no database.
- **Testing.** Unit and conformance tests, plus Playwright browser tests of the full multi-site flow: consent, decline, a model skipping a step, the runtime's time limit, the simulated hold and phone layouts. Tests never reach the live network. All four sites pass axe-core (WCAG 2.1 AA) checks at desktop and phone widths, and the official conformance check passes on all four hosted sites.

## Challenges I ran into

- **Honest status without overreach.** It is tempting to say "safe" when no order is found, or to guess risk from distance to a fire. I chose three strict statuses, where unknown never means safe, and a teal bar that says "not an all-clear".
- **The AI as a helper, not the authority.** A real model sometimes skipped a partner. The page now enforces which partner may be asked, and offers an **Ask** button when a model skips a step.
- **Time limits and slow approvals.** The official runtime allows 90 seconds per question, and time spent waiting on a consent card counts. A late Allow used to be lost. Now ResilienceMesh sends that one approved request itself, without changing the official runtime.
- **Real data is messy.** Evacuation layers have stale records, places do not match zones neatly, and NWS alerts are by zone, not by city. Every answer carries its source times and marks stale data.

## Accomplishments that I'm proud of

- Four interconnected agentic websites that work together and also stand alone, all on the unchanged official runtime.
- Consent at every site-to-site step, and a visitor's own AI key that never leaves their browser (tested).
- An approved, simulated action with a review step, a second confirmation on the partner's own page and an audit log.
- Live official data for every California place, with a repeatable demo path for judges.

## What I learned

- Agentic websites work best when each site owns its data and states its abilities plainly, and the coordinator only composes them.
- In safety-critical areas, the important rules belong in code the AI cannot override. The AI is best used for understanding the question and writing the answer.

## What's next for ResilienceMesh

- **AirWatch:** air-quality alerts as a fifth agent website.
- A validated live shelter source, after checking its terms, freshness and field meanings.
- More partners from the community list of agentic websites, such as road closures or transport, each checked before it is trusted.
