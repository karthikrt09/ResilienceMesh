# Four-Week Phase Plan

## Phase 0: Specification and data validation, Days 1–2

- Clone/read the official repository and exact MVP specification.
- Pin the challenge-compatible revision.
- Extract all MUST/SHOULD requirements.
- Run the most relevant official example locally.
- Validate whether the three-site topology is supported.
- Validate official public data endpoints and terms for CAL FIRE, Cal OES, and public shelter data.

Exit: conformance and data-source decisions documented; official example runs locally.

Status (2026-12-04): done, except live data-source verification, which was blocked by the network (carried into Phases 2 and 3). See `docs/14_PHASE0_REPORT.md`.

## Phase 1: ResilienceMesh and FireScan fixture flow, Days 3–6

- Spike: mock-friendly coordinator plus a two-origin FireScan call (ADR-008).
- Scaffold independently deployable sites using the official runtime (ADR-002, ADR-011).
- Build useful normal human interfaces.
- Add deterministic wildfire fixtures.
- Add exact required network JSON/runtime.
- Implement ResilienceMesh to FireScan interaction through the official mechanism.
- Cover Risk/No Risk/Unknown.

Exit: a clean browser completes the two-site flow.

## Phase 2: Optional live FireScan sources, Days 7–10

- Add only approved CAL FIRE/Cal OES adapters.
- Preserve provenance and freshness.
- Add timeout, malformed, stale, and unavailable behavior.
- Keep deterministic judge mode unchanged.

Exit: live mode enriches but cannot break the demo.

## Phase 3: ShelterFind and three-site coordination, Days 11–16

- Build human-searchable ShelterFind.
- Add deterministic shelter fixture.
- Publish exact agentic capabilities.
- Add optional verified public shelter adapter.
- Make ResilienceMesh call ShelterFind only for risk branch.

Exit: consolidated three-site answer works.

## Phase 4: Approval and product experience, Days 17–21

- Add Action Review.
- Add approve/reject and idempotent simulated hold.
- Add visible state change and audit activity.
- Improve accessibility/responsiveness.
- Add maps only if stable and licensed correctly.

Exit: stable end-to-end story in under 90 seconds.

## Phase 5: MobilityHub decision, Days 22–24

Build only if all prior conformance and E2E checks are green. Otherwise spend time on quality and submission readiness.

## Phase 6: Hardening and submission, Days 25–28

- Deploy publicly without authentication.
- Validate public artifacts and cross-site interaction.
- Run clean-browser and cross-browser tests.
- Complete security, privacy, licensing, and broken-link reviews.
- Create screenshots, testing instructions, description, and under-two-minute human-narrated demo.

## Scope-cut order

1. MobilityHub
2. Maps
3. Live shelter adapter
4. Live wildfire adapter
5. Optional LLM
6. Animation

Never cut exact conformance, browser runtime, FireScan interaction, ShelterFind interaction, deterministic demo, Action Review, or visible state mutation.
