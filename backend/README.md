# PlanIT Backend

Flask API and AI planning workflow for the PlanIT travel planner.

## Run locally

1. Create and activate a Python virtual environment.
2. Install dependencies with `pip install -r requirements.txt`.
3. Copy `.env.example` to `.env` and set the LLM provider and API key. Set `OPENWEATHER_API_KEY` to enable current conditions and forecast data. Set `FIREBASE_PROJECT_ID` to the Firebase project ID to enable verified Google sign-in.
4. Start the API with `python api/main.py`.

The API defaults to `http://127.0.0.1:8000`. The frontend Vite proxy forwards `/api` requests to this service.

## Trip planning response

`POST /plan` accepts destinations, duration, date, origin city, budget, traveler count, travel style, and interests. It returns:

- `itinerary_days`: structured days and activities with times, locations, categories, cost estimates, durations, and tips.
- `budget_check`: an INR summary that identifies when listed activity estimates exceed the submitted budget. The coverage note explains that lodging and travel may be additional.
- `highlights`, `preferences`, and `meta`: short plan rationale, submitted constraints, currency, and response schema version.

The legacy `itinerary` text field remains in the response for compatibility. `POST /plan` also accepts a `revision_request.exclude_activity` value and returns one alternative activity for the itinerary UI.

## External services

- A configured LLM provider generates itinerary suggestions.
- OpenWeatherMap supplies current weather and a five-day forecast when configured.
- OpenStreetMap/Nominatim is used by the map for location lookups.
- Google sign-in sends a Firebase ID token. The backend verifies its signature, issuer, audience, expiry, and verified email before creating or returning a user.
- Flight search depends on the configured flight provider credentials and may return an empty result; itinerary generation remains available without flight results.

Activity prices are planning estimates. Confirm prices, schedules, and availability with providers before booking.
