import os
import requests
import asyncio
from config import settings

def get_skyscanner_ids(origin: str, destination: str) -> dict:
    """Uses Skyscanner autocomplete to get exact skyId and entityId."""
    if not settings.rapidapi_key:
        return {"origin_skyId": "JFK", "origin_entityId": "", "destination_skyId": "LHR", "destination_entityId": "", "origin_iata": "JFK", "destination_iata": "LHR"}

    headers = {
        "x-rapidapi-key": settings.rapidapi_key,
        "x-rapidapi-host": settings.rapidapi_host
    }

    def search_airport(query):
        url = f"https://{settings.rapidapi_host}/flights/searchAirport"
        try:
            resp = requests.get(url, headers=headers, params={"query": query}, timeout=8)
            if resp.status_code == 200:
                data = resp.json()
                places = data.get("places", [])
                if places:
                    # Return the first place
                    return places[0]
        except Exception as e:
            print(f"Error fetching airport for {query}: {e}")
        return None

    orig_place = search_airport(origin)
    dest_place = search_airport(destination)

    return {
        "origin_skyId": orig_place["skyId"] if orig_place else None,
        "origin_entityId": orig_place["entityId"] if orig_place else None,
        "origin_iata": (orig_place.get("iataCode") or orig_place["skyId"]) if orig_place else None,
        "destination_skyId": dest_place["skyId"] if dest_place else None,
        "destination_entityId": dest_place["entityId"] if dest_place else None,
        "destination_iata": (dest_place.get("iataCode") or dest_place["skyId"]) if dest_place else None
    }


def fetch_flight_prices(codes: dict, depart_date: str) -> list:
    """Fetches flights using Skyscanner RapidAPI."""
    if not settings.rapidapi_key or not codes.get("origin_skyId") or not codes.get("destination_skyId"):
        return []

    url = f"https://{settings.rapidapi_host}/flights/searchFlights"
    
    # Optional formatting if start_date format differs
    # The API expects YYYY-MM-DD
    if len(depart_date) > 10:
        depart_date = depart_date[:10]

    querystring = {
        "originSkyId": codes["origin_skyId"],
        "destinationSkyId": codes["destination_skyId"],
        "originEntityId": codes.get("origin_entityId", ""),
        "destinationEntityId": codes.get("destination_entityId", ""),
        "date": depart_date,
        "adults": "1",
        "cabinClass": "economy",
        "currency": "INR", # Change correctly to INR or keeping it USD? Wait, original was INR but we can do INR to match frontend
        "market": "IN",
        "countryCode": "IN"
    }

    headers = {
        "x-rapidapi-key": settings.rapidapi_key,
        "x-rapidapi-host": settings.rapidapi_host,
        "Content-Type": "application/json"
    }

    try:
        resp = requests.get(url, headers=headers, params=querystring, timeout=12)
        if resp.status_code == 200:
            data = resp.json()
            itineraries = data.get("data", {}).get("itineraries", [])
            
            result_flights = []
            # Take top 4 cheapest (Skyscanner usually sorts them already or we can just take first 4)
            for it in itineraries[:4]:
                price = it.get("price", {}).get("raw")
                legs = it.get("legs", [])
                
                if not legs: continue
                first_leg = legs[0]
                
                carriers = first_leg.get("carriers", {}).get("marketing", [])
                airline = carriers[0].get("name") if carriers else "Unknown Airline"
                
                # Try to extract flight number
                segments = first_leg.get("segments", [])
                flight_number = segments[0].get("flightNumber") if segments else "N/A"
                
                departure_at = first_leg.get("departure")
                
                # fallback link to Skyscanner main site
                booking_url = f"https://www.skyscanner.co.in/transport/flights/{codes.get('origin_iata', 'ANY')}/{codes.get('destination_iata', 'ANY')}/{depart_date.replace('-', '')}"
                
                result_flights.append({
                    "origin_iata": codes.get("origin_iata", codes["origin_skyId"]),
                    "destination_iata": codes.get("destination_iata", codes["destination_skyId"]),
                    "price_inr": price,
                    "airline": airline,
                    "flight_number": flight_number,
                    "departure_at": departure_at,
                    "booking_url": booking_url
                })
                
            return result_flights
    except Exception as e:
        print(f"Error fetching flights from RapidAPI: {e}")

    return []
