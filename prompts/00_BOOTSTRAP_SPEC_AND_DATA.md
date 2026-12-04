# Phase 0 Prompt: Exact Specification and Data Validation

Read `CLAUDE.md`, `README.md`, and all files under `docs/`. Do not implement product features yet.

1. Clone/fetch the official agentic-web repository.
2. Read the entire challenge-applicable `worldwide_agentic_web_mvp_spec.md`.
3. Pin the exact revision/tag/hash applicable to the challenge.
4. Populate `docs/12_SPEC_REQUIREMENTS_EXTRACT.md` with every normative MUST/SHOULD and required filename, schema, runtime, discovery, interaction, and action behavior.
5. Run the most relevant official example locally in a browser. Record commands and results.
6. Identify and run official validators/tests where available.
7. Determine whether ResilienceMesh, FireScan, and ShelterFind can be independently usable agentic websites interacting through an officially supported mechanism. If not, propose the closest compliant topology and record an ADR before coding.
8. Research current official documentation for CAL FIRE, California OES, and the intended official shelter source. Record exact endpoints, fields, update/freshness meaning, terms/license, attribution, CORS/browser feasibility, and failure modes. Do not invent endpoints.
9. Define normalized `FireRiskResult` and `ShelterResult` concepts without losing source semantics.
10. Recommend the lowest-risk runtime/reference implementation and monorepo/deployment approach for a solo 3–4 week build.
11. Update `THIRD_PARTY.md`, `docs/10_DECISIONS.md`, and `docs/11_PROGRESS.md`.

STOP after Phase 0. Report specification findings, architecture validation, approved data sources, blockers, and the exact next command.
