# Claude Code Operating Contract

## Authority order

1. Challenge-frozen Worldwide Agentic Web MVP specification.
2. Official challenge rules.
3. Official repository examples and reference implementations.
4. This repository's documentation.

Never invent manifest fields, runtime semantics, discovery behavior, protocol details, or required filenames.

## Mission

Build a competition-ready Open Agentic Web demonstration focused on California wildfire response. Optimize first for Stage One conformance, then for technological implementation, design, potential impact, and idea quality.

## Canonical architecture

- **ResilienceMesh**: main user experience and coordinating agentic website.
- **FireScan**: independently usable wildfire/evacuation website exposing reusable agent capabilities.
- **ShelterFind**: independently usable shelter website exposing reusable agent capabilities.
- **MobilityHub**: optional stretch goal only after the three-site flow is stable.

## Essential distinction

Do not build one application that directly imports three API clients and merely labels them agents. ResilienceMesh must interact with specialist sites through the official agentic mechanism supported by the specification. Each specialist site should work for a human directly and expose capabilities to compatible agents.

## Data rules

- Use deterministic fixture mode as the default judging path.
- Integrate live public sources only after validating official endpoint, license/terms, attribution, freshness, CORS/access pattern, and field semantics.
- Do not infer evacuation risk merely from distance to a fire.
- Return `RISK_SIGNAL_PRESENT`, `NO_IDENTIFIED_RISK`, or `UNKNOWN`; never interpret `UNKNOWN` as safe.
- Preserve source name, source timestamp, retrieval timestamp, and live/fixture status.
- Never claim a real shelter reservation or transportation booking without an explicitly authorized transactional API.

## Safety and privacy

- This is not an official emergency-warning service.
- Direct users to official emergency alerts and 911 for immediate danger.
- Use synthetic user/community records and no real PII.
- Human approval is mandatory before any state-changing simulated action.
- Show concise rationale and evidence, not hidden chain-of-thought.

## MVP exclusions

Do not add until explicitly approved: login, production database, SMS/push, background monitoring, GPS tracking, real resident profiles, real shelter booking, real transportation dispatch, predictive ML, multiple disaster types, complicated backend infrastructure, or mandatory LLM dependence.

## Engineering workflow

For each task:

1. Read relevant docs and inspect current code.
2. State a short implementation plan.
3. Make the smallest coherent change.
4. Add happy-path and failure-path tests.
5. Run lint, type-check, tests, production build, conformance checks, and relevant browser tests.
6. Update `docs/10_DECISIONS.md` for material decisions.
7. Update `docs/11_PROGRESS.md` with status and next action.
   After each phase, also update the public `README.md` (features, status table, how to try it).
8. Pause only for legal/IP risk, paid commitment, missing credentials, irreversible design choice, or conflict with the official specification.

## Definition of done

A feature is done only when it works in a clean browser, tests pass, errors/loading/empty states are handled, accessibility basics work, no secret or PII is exposed, simulation is labeled, and documentation is current.
