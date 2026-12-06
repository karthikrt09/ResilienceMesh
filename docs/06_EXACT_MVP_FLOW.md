# Exact MVP Flow

## Primary trigger

The user initiates the workflow by entering/selecting a California location and asking:

`Is there a wildfire risk near me?`

## Flow

1. ResilienceMesh validates/geocodes the selected demo location as appropriate.
2. ResilienceMesh's coordinator calls the FireScan peer network (`https://<fs>/firescan`). The runtime shows a consent card naming FireScan's origin and the request. On Allow, FireScan's network runs in the visitor's browser and reads `check_location_risk` through FireScan's bridge.
3. FireScan uses fixture mode by default or validated public sources in optional live mode.
4. FireScan returns status, evidence, source, timestamp, and mode.
5. If `NO_IDENTIFIED_RISK`, ResilienceMesh explains the result and stops.
6. If `UNKNOWN`, ResilienceMesh explains it cannot determine status and does not claim safety.
7. If `RISK_SIGNAL_PRESENT`, ResilienceMesh calls the ShelterFind peer network (a second consent card), which reads `find_open_shelters` through ShelterFind's bridge. In keyless mock mode the mock router consults every tool, so ShelterFind may be consulted on every branch. The page must still present only the branch-appropriate result (ADR-008 spike).
8. ShelterFind returns nearby published shelter options.
9. ResilienceMesh presents one consolidated result without redirecting the user.
10. The result offers a simulated hold at the nearest open shelter with known, current capacity; the user presses **Review a simulated hold** (the page proposes it, not the model; ADR-024).
11. Action Review explains that the hold is simulated and what data/action is involved.
12. Reject causes no state change.
13. Approve invokes `hold_demo_space`, an irreversible ShelterFind bridge write, through the runtime's action bridge. ShelterFind's own window opens from the Approve click and shows the simulated-hold review, where the visitor confirms or cancels.
14. ShelterFind's state (its origin storage) changes visibly, an audit entry is recorded, and ResilienceMesh shows the `DemoHoldReceipt`.

## Failure branches

- Visitor declines the consent card: nothing is sent; RM reports it could not consult FireScan → Unknown.
- Partner window closed or timed out after the hold started: outcome Unknown, no automatic retry.

- FireScan unavailable: return Unknown, show retry/fallback.
- No shelter match: state no suitable published result was found.
- Missing capacity: display Unknown, never zero/full.
- Duplicate approval: idempotent, no duplicate decrement.
- Stale source: display timestamp and stale warning.

## Future proactive flow

Background monitoring and alerts are not MVP. They require opt-in, scheduling/background infrastructure, and notification channels. Add only after the competition MVP is complete.
