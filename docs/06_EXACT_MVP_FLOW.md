# Exact MVP Flow

## Primary trigger

The user initiates the workflow by entering/selecting a California location and asking:

`Is there a wildfire risk near me?`

## Flow

1. ResilienceMesh validates/geocodes the selected demo location as appropriate.
2. ResilienceMesh discovers/calls FireScan through the official agentic mechanism.
3. FireScan uses fixture mode by default or validated public sources in optional live mode.
4. FireScan returns status, evidence, source, timestamp, and mode.
5. If `NO_IDENTIFIED_RISK`, ResilienceMesh explains the result and stops.
6. If `UNKNOWN`, ResilienceMesh explains it cannot determine status and does not claim safety.
7. If `RISK_SIGNAL_PRESENT`, ResilienceMesh discovers/calls ShelterFind.
8. ShelterFind returns nearby published shelter options.
9. ResilienceMesh presents one consolidated result without redirecting the user.
10. User may ask: `Hold the recommended shelter for me.`
11. Action Review explains that the hold is simulated and what data/action is involved.
12. Reject causes no state change.
13. Approve invokes `hold_demo_space` through the supported agentic mechanism.
14. ShelterFind state changes visibly and an audit entry is recorded.

## Failure branches

- FireScan unavailable: return Unknown, show retry/fallback.
- No shelter match: state no suitable published result was found.
- Missing capacity: display Unknown, never zero/full.
- Duplicate approval: idempotent, no duplicate decrement.
- Stale source: display timestamp and stale warning.

## Future proactive flow

Background monitoring and alerts are not MVP. They require opt-in, scheduling/background infrastructure, and notification channels. Add only after the competition MVP is complete.
