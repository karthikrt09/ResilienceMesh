Saved National Weather Service API responses (US government open data), recorded 2026-12-09 for FireWeather's tests. Tests never call the live API.

- `red-flag-sample.json`: `GET https://api.weather.gov/alerts?event=Red%20Flag%20Warning&limit=2`, two real Red Flag Warnings (Hawaii). California had none that day. The tests use it as the shape of a live answer.
- `paradise-none.json`: `GET https://api.weather.gov/alerts/active?point=39.7596,-121.6219`, an empty answer.
