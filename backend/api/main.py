"""Flask API server for PlanIT."""

import os
import sys
import asyncio
import json
import re

# Add parent directory to path so we can import Backend modules
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from flask import Flask, request, jsonify
from flask_cors import CORS

from config import settings
from agents.planner_agent import PlannerAgent
from memory.session_store import get_session_store
from auth import create_user, authenticate_user

app = Flask(__name__)
CORS(app)

# Global store and per-session planners
session_store = get_session_store()
planners = {}  # session_id -> PlannerAgent


def get_planner(session_id: str) -> PlannerAgent:
    """Get or create a PlannerAgent for a session."""
    if session_id not in planners:
        planners[session_id] = PlannerAgent()
    return planners[session_id]

import flights


def _parse_itinerary(raw_text, requested_days):
    """Turn an LLM response into stable day/activity objects for the UI."""
    text = raw_text if isinstance(raw_text, str) else json.dumps(raw_text or {})
    payload = None
    try:
        payload = json.loads(text)
    except (TypeError, json.JSONDecodeError):
        match = re.search(r"\{[\s\S]*\}", text)
        if match:
            try:
                payload = json.loads(match.group(0))
            except json.JSONDecodeError:
                pass

    nested = payload.get("itinerary", {}) if isinstance(payload, dict) else {}
    raw_days = payload.get("days", payload.get("itinerary_days", payload.get("daily_itinerary", nested.get("days", []) if isinstance(nested, dict) else []))) if isinstance(payload, dict) else payload if isinstance(payload, list) else []
    days = []
    for day_index, item in enumerate(raw_days):
        if not isinstance(item, dict):
            continue
        activities = []
        raw_activities = item.get("activities", item.get("stops", []))
        if not raw_activities:
            raw_activities = [dict(activity, time=activity.get("time") or period) if isinstance(activity, dict) else {"title": activity, "time": period} for period in ("Morning", "Afternoon", "Evening") for activity in (item.get(period.lower(), []) if isinstance(item.get(period.lower(), []), list) else [item.get(period.lower())] if item.get(period.lower()) else [])]
        for activity_index, activity in enumerate(raw_activities):
            if isinstance(activity, str):
                activity = {"title": activity}
            if not isinstance(activity, dict):
                continue
            title = str(activity.get("title") or activity.get("name") or "Planned stop").strip()
            activities.append({
                "id": str(activity.get("id") or f"day-{day_index + 1}-stop-{activity_index + 1}"),
                "time": str(activity.get("time") or ""),
                "title": title,
                "description": str(activity.get("description") or ""),
                "location": str(activity.get("location") or title),
                "destination": str(activity.get("destination") or ""),
                "category": str(activity.get("category") or "Experience"),
                "estimated_cost": max(0, int(float(activity.get("estimated_cost") or 0))),
                "duration": str(activity.get("duration") or ""),
                "tip": str(activity.get("tip") or ""),
            })
        days.append({"day": int(item.get("day") or day_index + 1), "title": str(item.get("title") or f"Day {day_index + 1}"), "summary": str(item.get("summary") or ""), "activities": activities})

    if not days or not any(day["activities"] for day in days):
        days = []
        headings = list(re.finditer(r"(?im)^\s*(?:#{1,3}\s*)?(?:\*\*)?Day\s+(\d+)\s*[:\-–—]?([^\n]*)", text))
        for heading_index, heading in enumerate(headings):
            end = headings[heading_index + 1].start() if heading_index + 1 < len(headings) else len(text)
            section = text[heading.end():end]
            activities = []
            for line in section.splitlines():
                clean = re.sub(r"^\s*(?:[-•*]|\d+[.)])\s+", "", line).replace("**", "").strip()
                if not clean or re.match(r"(?i)^(tip|note|pro tip)\b", clean):
                    continue
                if not re.match(r"^\d{1,2}(?::\d{2})?\s*(?:AM|PM)\b|^(?:morning|afternoon|evening|night)\b", clean, re.I) and not re.match(r"^\s*(?:[-•*]|\d+[.)])\s+", line):
                    continue
                time_match = re.match(r"^(\d{1,2}(?::\d{2})?\s*(?:AM|PM))", clean, re.I)
                cost_match = re.search(r"₹\s*([\d,]+)", clean)
                title = re.sub(r"^\d{1,2}(?::\d{2})?\s*(?:AM|PM)\s*[–—-]?\s*", "", clean, flags=re.I)
                title = re.sub(r"\s*\(?₹\s*[\d,]+[^)]*\)?", "", title).strip()
                category = "Dining" if re.search(r"food|lunch|dinner|restaurant|cafe|breakfast|meal", title, re.I) else "Transport" if re.search(r"bus|train|taxi|transfer|metro|flight", title, re.I) else "Experience"
                activities.append({"id": f"day-{heading.group(1)}-stop-{len(activities) + 1}", "time": time_match.group(1) if time_match else "", "title": title or clean, "description": "", "location": title or clean, "category": category, "estimated_cost": int(cost_match.group(1).replace(",", "")) if cost_match else 0, "duration": "", "tip": ""})
            heading_title = re.sub(r"[*#]", "", heading.group(2)).strip().lstrip(":-–— ")
            if not activities and heading_title and not re.match(r"(?i)^(?:itinerary|plan|overview)$", heading_title):
                activities.append({"id": f"day-{heading.group(1)}-stop-1", "time": "", "title": heading_title, "description": "Planned activity from your trip itinerary", "location": heading_title, "destination": "", "category": "Experience", "estimated_cost": 0, "duration": "", "tip": ""})
            days.append({"day": int(heading.group(1)), "title": heading_title or f"Day {heading.group(1)}", "summary": "", "activities": activities})

    if not days:
        days = [{"day": day, "title": f"Day {day}", "summary": "", "activities": []} for day in range(1, min(max(int(requested_days or 1), 1), 30) + 1)]
    return days


# ─── Health ───────────────────────────────────────────────
@app.route("/health")
def health():
    return jsonify({"status": "ok", "service": "planit-api"})


# ─── Auth ─────────────────────────────────────────────────
@app.route("/auth/signup", methods=["POST"])
def signup():
    data = request.get_json(silent=True) or {}
    name = data.get("name", "").strip()
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not name or not email or not password:
        return jsonify({"error": "Name, email, and password are required."}), 400

    try:
        user = create_user(name, email, password)
        return jsonify({"user": user}), 201
    except ValueError as e:
        return jsonify({"error": str(e)}), 409


@app.route("/auth/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not email or not password:
        return jsonify({"error": "Email and password are required."}), 400

    user = authenticate_user(email, password)
    if not user:
        return jsonify({"error": "Invalid email or password."}), 401

    return jsonify({"user": user}), 200


@app.route("/auth/google", methods=["POST"])
def google_login():
    """Verify a Firebase ID token before upserting its identity into MongoDB."""
    data = request.get_json(silent=True) or {}
    id_token = data.get("id_token", "")
    if not id_token:
        return jsonify({"error": "A Firebase ID token is required."}), 400
    if not settings.firebase_project_id:
        return jsonify({"error": "Google sign-in is not configured on the server."}), 503

    try:
        import jwt
        from jwt import PyJWKClient
        key_client = PyJWKClient("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
        signing_key = key_client.get_signing_key_from_jwt(id_token).key
        claims = jwt.decode(
            id_token,
            signing_key,
            algorithms=["RS256"],
            audience=settings.firebase_project_id,
            issuer=f"https://securetoken.google.com/{settings.firebase_project_id}",
            options={"require": ["exp", "iat", "sub"]},
        )
        email = str(claims.get("email", "")).strip().lower()
        if not email or not claims.get("email_verified"):
            return jsonify({"error": "The verified Google account email is missing."}), 401
    except Exception:
        app.logger.info("Firebase ID token verification failed")
        return jsonify({"error": "Google sign-in token is invalid or expired."}), 401

    name = str(claims.get("name") or email.split("@")[0]).strip()

    from auth import _users  # reuse the collection

    # Upsert: create if new, return existing if already there
    existing = _users.find_one({"email": email})
    if existing:
        return jsonify({"user": {"name": existing.get("name", name), "email": existing["email"]}}), 200

    _users.insert_one({
        "name": name,
        "email": email,
        "password": None,  # Google users have no local password
    })
    return jsonify({"user": {"name": name, "email": email}}), 201


# ─── Weather ──────────────────────────────────────────────
@app.route("/weather/<destination>")
def weather(destination):
    """Fetch current weather + 5-day forecast from OpenWeatherMap."""
    import requests as req

    api_key = settings.openweather_api_key
    if not api_key:
        return jsonify({"error": "Weather service is not configured."}), 503

    # Current weather (also gives us lat/lon)
    current_url = f"https://api.openweathermap.org/data/2.5/weather?q={destination}&appid={api_key}&units=metric"
    current_resp = req.get(current_url, timeout=10)
    if current_resp.status_code != 200:
        return jsonify({"error": f"Could not find weather for '{destination}'"}), 404

    current = current_resp.json()
    lat = current["coord"]["lat"]
    lon = current["coord"]["lon"]

    # 5-day / 3-hour forecast
    forecast_url = f"https://api.openweathermap.org/data/2.5/forecast?lat={lat}&lon={lon}&appid={api_key}&units=metric&cnt=40"
    forecast_resp = req.get(forecast_url, timeout=10)
    forecast_data = forecast_resp.json() if forecast_resp.status_code == 200 else {}

    # Extract one forecast per day (noon readings)
    daily = []
    seen_dates = set()
    for item in forecast_data.get("list", []):
        date = item["dt_txt"].split(" ")[0]
        hour = item["dt_txt"].split(" ")[1]
        if date not in seen_dates and "12:00" in hour:
            seen_dates.add(date)
            daily.append({
                "date": date,
                "temp": round(item["main"]["temp"]),
                "temp_min": round(item["main"]["temp_min"]),
                "temp_max": round(item["main"]["temp_max"]),
                "description": item["weather"][0]["description"],
                "icon": item["weather"][0]["icon"],
            })

    return jsonify({
        "current": {
            "temp": round(current["main"]["temp"]),
            "feels_like": round(current["main"]["feels_like"]),
            "humidity": current["main"]["humidity"],
            "description": current["weather"][0]["description"],
            "icon": current["weather"][0]["icon"],
            "wind_speed": current.get("wind", {}).get("speed", 0),
        },
        "forecast": daily[:5],
        "coords": {"lat": lat, "lon": lon},
        "city": current.get("name", destination),
    })


# ─── Session Management ──────────────────────────────────
@app.route("/session/create", methods=["POST"])
def create_session():
    data = request.get_json(silent=True) or {}
    user_id = data.get("user_id")
    session = session_store.create_session(user_id=user_id)
    return jsonify({
        "session_id": session.session_id,
        "created_at": session.created_at.isoformat(),
    })


@app.route("/session/<session_id>/history")
def session_history(session_id):
    session = session_store.get_session(session_id)
    if not session:
        return jsonify({"error": "Session not found or expired"}), 404
    return jsonify({
        "session_id": session.session_id,
        "messages": session.messages,
        "context": session.context,
    })


# ─── Chat ─────────────────────────────────────────────────
@app.route("/session/<session_id>/chat", methods=["POST"])
def chat(session_id):
    session = session_store.get_session(session_id)
    if not session:
        return jsonify({"error": "Session not found or expired"}), 404

    data = request.get_json(silent=True) or {}
    message = data.get("message", "")
    if not message:
        return jsonify({"error": "Message is required"}), 400

    # Record user message
    session.add_message("user", message)

    try:
        planner = get_planner(session_id)
        response_text = asyncio.run(planner.chat(message))

        # Record bot response
        session.add_message("assistant", response_text)

        return jsonify({
            "response": response_text,
            "tool_calls": [],
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ─── Structured Trip Planner ──────────────────────────────
@app.route("/flights/search", methods=["POST"])
def search_flights():
    """Rapid endpoint to fetch flights and IATA codes before itinerary generation."""
    data = request.get_json(silent=True) or {}
    origin_city = data.get("originCity", "")
    destinations = data.get("destinations", [])
    
    valid_destinations = [d for d in destinations if d.strip()]
    if not valid_destinations and data.get("destination"):
        valid_destinations = [data.get("destination")]
        
    start_date = data.get("start_date", "")

    flight_data = []
    if origin_city and start_date and valid_destinations:
        try:
            primary_dest = valid_destinations[0]
            codes = flights.get_skyscanner_ids(origin_city, primary_dest)
            if codes and codes.get("origin_skyId") and codes.get("destination_skyId"):
                flight_data = flights.fetch_flight_prices(codes, start_date)
        except Exception:
            app.logger.exception("Flight search unavailable")

    return jsonify({"flights": flight_data, "status": "available" if flight_data else "unavailable"})


@app.route("/plan", methods=["POST"])
def plan_trip():
    """Generate a structured trip plan from validated form data."""
    data = request.get_json(silent=True) or {}
    destinations = data.get("destinations", [])
    if not destinations and data.get("destination"):
        destinations = [data.get("destination")]
    if not isinstance(destinations, list):
        return jsonify({"error": "Destinations must be a list of place names."}), 400
    valid_destinations = [str(place).strip() for place in destinations if str(place).strip()]
    if not valid_destinations:
        return jsonify({"error": "At least one destination is required."}), 400
    try:
        days = int(data.get("days", 3))
        travelers = int(data.get("travelers", 1))
        budget = max(0, int(float(data.get("budget", 0) or 0)))
    except (TypeError, ValueError):
        return jsonify({"error": "Days, travelers, and budget must be valid numbers."}), 400
    if not 1 <= days <= 30:
        return jsonify({"error": "Trip duration must be between 1 and 30 days."}), 400
    if not 1 <= travelers <= 20:
        return jsonify({"error": "Traveler count must be between 1 and 20."}), 400

    start_date = str(data.get("start_date", ""))
    travel_style = str(data.get("travel_style", "moderate"))
    interests = data.get("interests", [])
    if not isinstance(interests, list):
        interests = []
    origin_city = str(data.get("originCity", ""))
    destination_str = " to ".join(valid_destinations)
    revision_request = data.get("revision_request")

    if isinstance(revision_request, dict) and revision_request.get("exclude_activity"):
        excluded = str(revision_request.get("exclude_activity", ""))[:240]
        prompt = (
            f"Suggest one practical alternative place or activity in {destination_str}. "
            f"Do not repeat: {excluded}. Match {travel_style} travel and interests {interests}. "
            "Return valid JSON only with shape {\"alternative\": {\"title\": \"specific place\", "
            "\"description\": \"brief reason\", \"location\": \"map-searchable place name\", "
            "\"category\": \"Experience or Dining\", \"estimated_cost\": 0, "
            "\"duration\": \"approximate duration\", \"tip\": \"practical tip\"}}. "
            "Costs are planning estimates in INR; use 0 if unknown."
        )
        try:
            raw = asyncio.run(PlannerAgent().process(prompt))
            match = re.search(r"\{[\s\S]*\}", raw)
            parsed = json.loads(match.group(0)) if match else {}
            alternative = parsed.get("alternative")
            if not isinstance(alternative, dict) or not alternative.get("title"):
                raise ValueError("No valid alternative was returned.")
            return jsonify({"alternative": alternative, "meta": {"schema_version": 1, "currency": "INR", "estimate_type": "AI planning estimate"}})
        except Exception:
            app.logger.exception("Alternative generation failed")
            return jsonify({"error": "Could not generate an alternative right now."}), 502

    interests_str = ", ".join(str(value) for value in interests) if interests else "general sightseeing"
    preferences = {
        "destination": destination_str, "destinations": valid_destinations,
        "days": days, "group_size": travelers, "budget": budget,
        "travel_style": travel_style, "interests": interests,
        "dates": {"start": start_date} if start_date else {}, "origin_city": origin_city,
    }
    prompt = (
        f"Plan a {days}-day trip through {destination_str} for {travelers} traveler(s). "
        f"Starting city: {origin_city or 'not specified'}. Starting date: {start_date or 'flexible'}. "
        f"Total budget: {budget if budget else 'not specified'} INR. Style: {travel_style}. "
        f"Interests: {interests_str}. Create exactly {days} realistic days. "
        "Return valid JSON only, without markdown, with this schema: "
        "{\"highlights\":[\"brief reason this plan fits\"],\"days\":[{"
        "\"day\":1,\"title\":\"day theme\",\"summary\":\"one sentence\",\"activities\":[{"
        "\"time\":\"09:00 AM\",\"title\":\"specific place/activity\","
        "\"description\":\"what to do there\",\"location\":\"map-searchable name\","
        "\"destination\":\"city or town containing this stop\","
        "\"category\":\"Experience, Dining, Stay, or Transport\",\"estimated_cost\":0,"
        "\"duration\":\"approximate duration\",\"tip\":\"optional practical tip\"}]}]}. "
        "Use INR numeric costs and 0 for unknown costs. Include 3 to 5 activities per day, "
        "meal breaks, realistic pacing, and group nearby locations. Do not claim live availability, "
        "confirmed bookings, or current opening hours. If the budget is tight, say so in a highlight."
    )
    try:
        result = asyncio.run(PlannerAgent().create_plan(prompt, existing_preferences=preferences))
        raw_itinerary = result.get("itinerary", "")
        itinerary_days = _parse_itinerary(raw_itinerary, days)
        if not any(day["activities"] for day in itinerary_days):
            retry_prompt = (
                f"Write a complete {days}-day itinerary for {destination_str}. Return plain text only. "
                "Use exactly this format: Day 1: Theme, then 4 lines beginning '- 9:00 AM — '. "
                "Each line must name a specific place or activity, explain what to do, and include "
                "an estimated INR cost or say 'free'. Repeat for every requested day. "
                f"Travel style: {travel_style}. Interests: {interests_str}. Budget: {budget or 'flexible'} INR."
            )
            raw_itinerary = asyncio.run(PlannerAgent().process(retry_prompt))
            itinerary_days = _parse_itinerary(raw_itinerary, days)
        if not any(day["activities"] for day in itinerary_days):
            raise ValueError("The itinerary response did not contain any activities.")
        by_day = {item["day"]: item for item in itinerary_days}
        itinerary_days = [by_day.get(day, {"day": day, "title": f"Day {day}", "summary": "", "activities": []}) for day in range(1, days + 1)]
        estimated_total = sum(activity["estimated_cost"] for day in itinerary_days for activity in day["activities"])
        budget_check = {
            "status": "not_provided" if not budget else "incomplete_estimates" if not estimated_total else "within_budget" if estimated_total <= budget else "over_budget",
            "budget": budget, "estimated_total": estimated_total, "currency": "INR",
            "coverage": "listed activity costs only; lodging and transport may not be included",
            "message": "No activity prices were available to compare with your budget." if budget and not estimated_total else "Estimates cover listed activities only. Add lodging and travel costs before booking." if budget and estimated_total <= budget else "Listed activity estimates exceed your budget. Consider replacing or removing stops." if budget else "No total budget was entered. Estimates cover listed activities only.",
        }
        highlights = []
        try:
            parsed = json.loads(raw_itinerary)
            highlights = parsed.get("highlights", []) if isinstance(parsed, dict) else []
        except (TypeError, json.JSONDecodeError):
            pass
        return jsonify({
            "itinerary": raw_itinerary, "itinerary_days": itinerary_days, "highlights": highlights,
            "budget": {"currency": "INR", "estimated_total": estimated_total, "user_budget": budget, "coverage": budget_check["coverage"]},
            "budget_check": budget_check, "preferences": preferences,
            "budget_analysis": result.get("budget_analysis", {}),
            "meta": {"schema_version": 1, "currency": "INR", "estimate_type": "AI planning estimates", "sources": ["Plan-IT itinerary model"]},
            "input": {"originCity": origin_city, "destinations": valid_destinations, "days": days, "start_date": start_date, "budget": budget, "travelers": travelers, "travel_style": travel_style, "interests": interests},
        })
    except Exception:
        app.logger.exception("Trip plan generation failed")
        return jsonify({"error": "We could not generate this itinerary right now. Please try again."}), 502

# ─── Legacy /chat (for test_end_to_end.py) ────────────────
@app.route("/chat", methods=["POST"])
def chat_legacy():
    data = request.get_json()
    message = data.get("message", "")
    if not message:
        return jsonify({"error": "Message is required"}), 400
    try:
        planner = PlannerAgent()
        response_text = asyncio.run(planner.chat(message))
        return jsonify({"response": response_text})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/reset", methods=["POST"])
def reset():
    planners.clear()
    return jsonify({"status": "reset successful"})


if __name__ == "__main__":
    print(f"Starting PlanIT API on {settings.api_host}:{settings.api_port}")
    app.run(host=settings.api_host, port=settings.api_port, debug=settings.debug)
