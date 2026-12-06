# Rules and Specification Compliance Check (2026-12-06)

A check of what is built (ResilienceMesh and FireScan, Phases 1–2 plus the place search and map) against the official DevPost rules, the official repository README and FAQ, and MVP spec Profile 0.3. It was done before Phase 3 (ShelterFind).

## Sources read

- DevPost Official Rules, Overview and Dates, read on 2026-12-06 at https://cognizant-agenticweb.devpost.com/rules. This resolves blocker B2 from `docs/14`.
  - Submission Period: 11 Nov 2026 to **11 Jan 2027, 8:00 am PT**.
  - Judging: 11–18 Jan 2027.
- The official repository at HEAD `973af21` (2026-12-05).
  - Since our pin `ffae6f2`, only `docs/agentic_websites.md` changed (4 community listings).
  - The spec and runtime are **unchanged**, so ADR-001 still holds.
  - The promised validation script is **not released yet**.
- The rules require conformance with the spec "as of the start of the Submission Period". We use Profile 0.3. The README FAQ says 0.2 and 0.3 "are the same apart from fixed links and typos".

## Stage One (pass/fail): "a conforming open agentic website"

| Rule requirement | Status | Evidence |
|---|---|---|
| Public URL of the site | Met | https://resiliencemesh.karthikrt-rt.workers.dev/ and https://firescan-demo.karthikrt-rt.workers.dev/ (HTTPS, no login) |
| Publicly accessible conforming `.json` describing the agent network and its capabilities | Met | `agent-manifest.json` and `<network>.network.json` on both sites, CORS `*`. The official `check_partner.mjs` on the hosted sites ends "OK: … can be called from other sites" for both, and `build_network.mjs --check` passes with no warnings (conformance test). |
| A `runtime` file that runs the network in the browser | Met | The official runtime, copied unchanged and verified byte-for-byte (`sync.mjs --check`) |
| An interface for users or agents to interact with the network | Met | Chat on both sites, the RM form, FireScan's own form, and the bridge for other agents |
| Optional interface to configure LLMs and keys | Met | The runtime's AI model settings panel on both sites |
| The network interacts with the website, with other agentic sites, and can be called by other sites | Met | Site actions (`website_*` reads); RM → FireScan across origins after consent; a third-party caller site uses FireScan (e2e "reuse") |

One warning from `check_partner.mjs`: Cloudflare redirects `bridge/action-bridge.html` to `bridge/action-bridge`. The runtime follows the redirect, so calls work, but the future official validator might flag it. See follow-up F1.

## Other rule requirements

| Rule | Status | Notes |
|---|---|---|
| Runs consistently in a current browser; works as shown in the video and text | Met so far | 19 browser tests, plus checks of the hosted sites after each deploy. Live data changes over time; the demo places stay deterministic for judges. |
| Newly created, or significantly updated, during the Submission Period | Met | Built from 2026-12-04; the git history is the evidence |
| Third-party SDKs, APIs and data used as their terms allow | Mostly met | Every item is reviewed in `THIRD_PARTY.md`. Two open items: Otari terms are "pending" (it is an optional visitor choice, not used by default), and the CAL FIRE item has no licence text (public view; source attributed). See F3. |
| Open source used under its licence, with new software built on top | Met | Apache-2.0 runtime and scripts (licences shipped), Leaflet BSD-2, Montserrat OFL. Our sites add substantial new code. |
| Original work, solely owned, no IP violation | Met | Own art, names and code. Agency names are used only as data-source credits, with no logos. Official example content is not copied. |
| Free, unrestricted access for judges until 18 Jan 2027 | Met if hosting stays up | Cloudflare free tier, no key needed (mock router), demo places need no network |
| English | Met | |
| Text description; screenshots | To do (Phase 6) | `docs/09` |
| Video under 2 minutes, browser footage, **the entrant's own (not AI-generated) narration**, public on YouTube, no third-party trademarks or music without permission | To do (Phase 6) | `docs/09`. Avoid showing agency logos and the fire.ca.gov site; use no music, or only licensed music. |
| If Otari is used: give the Otari account email and a sentence of feedback | Conditional | Only if the demo or video uses Otari |
| Eligibility: Employee Entrants (Cognizant, Mozilla, NANDA/MIT, AWS, UT Austin, AI Commons, and affiliates) can win only the Employee Prize; no project funded by the Sponsor; no work done as a job duty, or with Sponsor or Partner resources not available to all entrants | Confirmed 2026-12-06 | The owner is a Cognizant employee, so this is an **Employee Entrant** (Employee Prize only), which the owner accepts. The company invited employees to take part. The project is a personal portfolio project, built with personal accounts and public tools only (`docs/13`). |
| "Everything you build is open source" (Overview); shared tools count toward Potential Impact | In progress | Apache-2.0 `LICENSE` and `NOTICE` added; the history was scanned (no keys or private data); the work is merged to `main`. The owner makes the repository public on GitHub. |

## Spec items worth strengthening (Technological Implementation)

| Spec item | Status | Follow-up |
|---|---|---|
| §4 "Publishers SHOULD … deploy a restrictive Content Security Policy" | Done (ADR-021) | F4 |
| §6 "Stop … an over-budget request … with visible errors" | Done: e2e/byok.test.mjs | F5 |
| §6 "When a user key is active, show that the second site never receives it" | Done: e2e/byok.test.mjs; also show it in the video | F5 |
| Matrix in `docs/02` | Was stale ("Pending") | Updated with this check |

## Follow-ups

Done on 2026-12-06: F1, F4, F5 (ADR-021) and F3 (ADR-022, Otari approved with conditions). Open: F2 (the owner switches the repository to public), F6.

- **F1** Remove the `.html` → extensionless redirect for `bridge/action-bridge.html` (Cloudflare assets `html_handling`), then re-run `check_partner.mjs` on the hosted sites until it shows no warning.
- **F2** Before submission, with the owner's approval:
  - make the repository public and add a licence (e.g. Apache-2.0, to match the runtime);
  - check the history for anything private first; commits carry the owner's personal email as author.
  - Optionally package reusable parts for the community (Potential Impact): the California place list and search box, the live evacuation-zone adapter, and the risk map. Optionally list the sites in the official `docs/agentic_websites.md` through a pull request, as other entrants do.
- **F3** Re-check the Otari terms, or keep Otari out of the demo and video. Keep the CAL FIRE attribution as it is. Update 2026-12-06: the owner connected Otari on both hosted sites. `alibaba/qwen3-32b` works; the default `alibaba/qwen3.8-flash` returned 502 (feedback for the submission's Otari question). The terms review is still open.
- **F4** Add a page Content-Security-Policy to both sites that allows:
  - self;
  - the ArcGIS and USGS hosts;
  - FireScan in RM's `connect-src` and `frame-src`;
  - the LLM routers the settings panel offers.

  Then check chat, live mode, the map and BYOK in a browser.
- **F5** Add browser tests:
  - one where a fake BYOK key is active, asserting that no request to FireScan carries it and that FireScan cannot change the router;
  - one over-budget negative test with a visible error.
- **F6** Re-check this file when the official validation script is released, and run it.
