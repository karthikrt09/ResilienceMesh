# Website Capabilities

Mapped to the official mechanism in Phase 0. A capability is a **site action** registered with the runtime. Each one has a name, a description, a JSON Schema input and an effect. On the site's own page it becomes a `website_<name>` tool for that site's assistant. When it is shared in `bridge/bridge-actions.js`, it becomes available to that site's network when another agent site loads it. Effects use only `read` or `irreversible` (ADR-010). The only `irreversible` action is ShelterFind's simulated hold (ADR-024).

## FireScan (read-only)

Human features:
- Search a California demo location (fixed synthetic list in the MVP)
- Display risk status (`RISK_SIGNAL_PRESENT` / `NO_IDENTIFIED_RISK` / `UNKNOWN`)
- Display official signals and nearby incident context
- Show source, timestamps and fixture/live mode

Actions:

| Action | Effect | Shared via bridge | Returns |
|---|---|---|---|
| `check_location_risk` | read | yes, `callerOrigins: ["*"]` | `FireRiskResult` (validated by `outputSchema`) |
| `list_demo_locations` | read | yes, `callerOrigins: ["*"]` | the demo places and fixture mode |

As built in Phase 1: `check_evacuation_status` and the incident reads (`find_nearby_incidents`, `get_incident_details`) are folded into `check_location_risk`, which returns the incident context in `context.nearbyIncidents`. `get_firescan_state` was dropped, because the page holds no other state. A short tool list keeps mock-mode runs focused (ADR-008, ADR-009).

ResilienceMesh's own actions (Phase 1, both local-only reads): `get_selected_location` and `get_official_guidance`. ResilienceMesh shares no bridge actions.

## ShelterFind

Human features:
- Search nearby published shelters
- Show the published status as provided by the source
- Show capacity only when it is supplied and fresh; otherwise show Unknown
- Filter on pet and accessibility information only when the source provides it
- Simulated-holds panel, audit log and reset

Actions:

| Action | Effect | Shared via bridge | Returns |
|---|---|---|---|
| `find_open_shelters` | read | yes | `ShelterResult` |
| `get_shelter_details` | read | yes | one shelter |
| `check_published_capacity` | read | yes | capacity block with `asOf` / `state` |
| `hold_demo_space` | irreversible | yes: write window, `confirmsInWindow`, `callerOrigins` = exact RM origin | `DemoHoldReceipt` |

`hold_demo_space` is synthetic, idempotent per `requestId`, and always requires human confirmation in ShelterFind's window. As built (ADR-024): it is not in ShelterFind's `agentTools`, so no model is offered it; ResilienceMesh's page runs it through the runtime's action bridge after its own Action Review. Only open shelters with known, current capacity and room can be held, one per shelter per browser.

## ResilienceMesh

Human features:
- Location/question entry
- Consolidated risk and shelter answer, with source and freshness labels
- Action Review (destination origin, action, arguments, simulation label, request ID)
- Agent activity panel (from the runtime trace: router, contacted origins, consent decisions, calls, errors, receipts)
- Conformance page (invalid network, cycle, over-budget and denied-origin demonstrations)

Coordinator behaviour (network):
- Call the FireScan network with one short request (< 140 characters, location only)
- Interpret Risk / No Risk / Unknown without changing the source's meaning; partner failure → Unknown
- On `RISK_SIGNAL_PRESENT`, call the ShelterFind network
- Consolidate the results
- Offer the simulated hold (page, not model). The hold runs only after Action Review approval and ShelterFind window confirmation.

Local actions: `get_demo_locations` (read) and `get_session_state` (read). It has no write actions.

## MobilityHub (stretch only)

`find_transport_options`, `find_nearest_stop`, `get_service_status`, `get_route_options`. All of these are reads. MobilityHub never represents route discovery as dispatch or booking.
