# Test Plan

## Conformance

Generate tests from the exact specification extract. Validate required public JSON/runtime paths, schemas, startup behavior, browser runtime, and official inter-site mechanism.

## FireScan tests

- Risk fixture
- No Risk fixture
- Unknown fixture
- Geographic mismatch
- Malformed response
- Timeout/unavailable source
- Stale timestamp
- Provenance retained

## ShelterFind tests

- Nearby/open filtering
- No result
- Missing capacity shown as Unknown
- Stale information warning
- Simulated hold changes state once
- Duplicate approval is idempotent
- Rejection changes nothing

## Critical E2E

1. Open ResilienceMesh in a clean browser.
2. Select demo California location.
3. Ask wildfire-risk question.
4. Verify ResilienceMesh calls FireScan through official mechanism.
5. Verify risk branch calls ShelterFind.
6. Verify consolidated answer includes provenance.
7. Request simulated hold.
8. Verify Action Review appears.
9. Reject path causes no state change.
10. Approve path causes exactly one visible simulated state change and audit record.
11. Verify no-risk branch does not call ShelterFind unnecessarily.
12. Verify Unknown branch never states the location is safe.

## Release reliability

Run the critical flow successfully three consecutive times in a clean browser profile without external credentials.
