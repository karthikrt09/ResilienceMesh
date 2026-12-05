# ResilienceMesh: From Wildfire Risk to Coordinated Action

## Elevator pitch
ResilienceMesh is an Open Agentic Web solution for California wildfire response. A person asks one question, and ResilienceMesh coordinates independent agent-enabled websites to assess wildfire and evacuation risk, locate relevant shelters, and return one consolidated response. The specialist websites remain useful to people directly while also exposing reusable capabilities that compatible agents can discover and use.

## Target architecture

1. **ResilienceMesh**: user entry point, coordinator, consolidated response, action review.
2. **FireScan**: standalone human- and agent-facing wildfire/evacuation intelligence website.
3. **ShelterFind**: standalone human- and agent-facing shelter discovery website.
4. **MobilityHub**: stretch goal after the three-site MVP is stable.

## MVP user journey

1. User enters a California location and asks: `Is there a wildfire risk near me?`
2. ResilienceMesh discovers/calls FireScan through the official Open Agentic Web mechanism.
3. FireScan returns `Risk signal present`, `No identified risk`, or `Unknown`, with evidence and freshness information.
4. If a risk signal exists, ResilienceMesh discovers/calls ShelterFind.
5. ShelterFind returns suitable published shelter information.
6. ResilienceMesh presents one consolidated response without making the user visit the specialist sites.
7. The user may request a **simulated** shelter hold.
8. ResilienceMesh shows an action-review screen and acts only after explicit approval.

## Source of truth

Before implementing manifests, browser runtime, discovery, or inter-site interaction, read the exact challenge specification:

https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md

If this package conflicts with the challenge-frozen specification, challenge rules, or official examples, the official material wins.

## Judge-safe principle

The full core demonstration must run from deterministic local fixtures without requiring a live API, database, external LLM, login, or paid service. Live public data is optional enrichment.

## First instruction to Claude Code

Read `CLAUDE.md`, `README.md`, and every file in `docs/`. Then execute `prompts/00_BOOTSTRAP_SPEC_AND_DATA.md`. Do not begin feature development until Phase 0 is complete.

## Run Phase 1 locally (ResilienceMesh -> FireScan)

Needs Node 22 or later. Playwright (Chromium) is needed only for the e2e tests. There are no runtime dependencies: both sites are static.

```bash
node tools/agentify-website/scripts/serve_site.mjs apps/firescan --port 8081 --open-as localhost
```

```bash
node tools/agentify-website/scripts/serve_site.mjs apps/resiliencemesh --port 8080 --open-as 127.0.0.1
```

Then open:
- http://localhost:8081/ for FireScan;
- http://127.0.0.1:8080/ for ResilienceMesh.

The two sites must run on different origins, as above. ResilienceMesh calls FireScan's **hosted** address (`https://firescan-demo.karthikrt-rt.workers.dev/firescan`, set in `apps/resiliencemesh/js/config.js`), so a local ResilienceMesh works even without the local FireScan running. The e2e tests point a temporary copy at the local FireScan instead.

Hosted (Cloudflare Workers, deployed from this repository on every push):
- FireScan: https://firescan-demo.karthikrt-rt.workers.dev/
- ResilienceMesh: https://resiliencemesh-demo.karthikrt-rt.workers.dev/ Both use the keyless `browser://mock` router by default; add a key under "AI model settings" to use a real model.

Tests:

```bash
npm test
```

This runs lint, sync and the official build check, the unit and conformance tests, and the Chromium e2e suite. The e2e suite starts its own servers on ports 8080–8082, so stop any servers you started first.

Layout: `apps/` (one static site per folder), `contracts/` (result schemas), `tools/` (the vendored official skill, plus the sync, build and lint tools), `tests/`, `e2e/`. See `docs/10_DECISIONS.md` (ADR-011) and `docs/11_PROGRESS.md`.
