# Architecture

## Logical flow

```text
User
  |
  v
ResilienceMesh
  |-- official agentic interaction --> FireScan
  |                                      |
  |                                      +--> CAL FIRE adapter (optional live)
  |                                      +--> Cal OES adapter (optional live)
  |<-------------- risk result ----------|
  |
  |-- if risk signal --> ShelterFind
  |                         |
  |                         +--> public shelter adapter (optional live)
  |<------- shelter result--|
  |
  v
Consolidated response -> Action Review -> simulated shelter hold
```

## Recommended repository approach

Use a monorepo with independently deployable applications:

```text
apps/
  resiliencemesh/
  firescan/
  shelterfind/
  mobilityhub/          # stretch
packages/
  shared-schemas/
  demo-fixtures/
  action-review-ui/
  test-utilities/
docs/
prompts/
```

Shared packages may contain schemas, fixtures, and reusable UI. ResilienceMesh must not bypass agentic boundaries by importing FireScan or ShelterFind adapters directly.

## Data adapter model

Every specialist site should have:

- deterministic fixture adapter
- optional approved live adapter
- normalized internal result schema
- source and freshness metadata
- failure/unknown behavior

## Hosting

Prefer static-first independent deployments. Choose the exact platform after confirming runtime, CORS, and any server-side proxy requirements. Public judge mode must not require authentication.

## Database

No database in the MVP. Use fixture files and ephemeral/browser demo state. Add persistence only after a documented decision demonstrates a real need.
