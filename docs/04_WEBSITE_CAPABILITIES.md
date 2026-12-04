# Website Capabilities

Capability names below are conceptual until mapped to the official specification.

## FireScan

Human features:

- Search a California location
- Display wildfire/incident context
- Display evacuation status where authoritative data is available
- Show source and freshness

Agent capabilities:

- `check_location_risk`
- `find_nearby_incidents`
- `check_evacuation_status`
- `get_incident_details`

MVP actions are read-only.

## ShelterFind

Human features:

- Search nearby published shelters
- Show open/closed status as provided by source
- Show capacity only when supplied and sufficiently fresh
- Filter pet/accessibility information only when available

Agent capabilities:

- `find_open_shelters`
- `get_shelter_details`
- `check_published_capacity`
- `hold_demo_space`

`hold_demo_space` is synthetic and requires human approval.

## ResilienceMesh

Human features:

- Location/question entry
- Consolidated risk and shelter answer
- Source/freshness labels
- Action Review and audit activity

Coordinator behavior:

- Discover/call FireScan
- Interpret Risk/No Risk/Unknown without altering source meaning
- Conditionally discover/call ShelterFind
- Consolidate results
- Obtain approval
- Invoke approved simulated action

## MobilityHub, stretch only

Potential capabilities:

- `find_transport_options`
- `find_nearest_stop`
- `get_service_status`
- `get_route_options`

Do not represent route discovery as emergency dispatch or booking.
