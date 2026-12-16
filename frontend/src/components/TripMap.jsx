import { useEffect, useState } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import './TripMap.css';

const EMPTY_LOCATIONS = [];
const geocodeCache = new Map();
let lastGeocodeRequestAt = 0;

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
    iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
    iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
    shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

async function geocodePlace(query) {
    const cacheKey = query.trim().toLowerCase();
    if (geocodeCache.has(cacheKey)) return geocodeCache.get(cacheKey);

    const delay = Math.max(0, 1100 - (Date.now() - lastGeocodeRequestAt));
    if (delay) await new Promise((resolve) => window.setTimeout(resolve, delay));
    lastGeocodeRequestAt = Date.now();

    const response = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`
    );
    if (!response.ok) throw new Error('Could not look up this map location.');

    const results = await response.json();
    const match = results[0]
        ? { lat: Number(results[0].lat), lon: Number(results[0].lon) }
        : null;
    geocodeCache.set(cacheKey, match);
    return match;
}

function FitMapToLocations({ center, locations }) {
    const map = useMap();

    useEffect(() => {
        if (!locations.length) return;
        const bounds = L.latLngBounds([
            [center.lat, center.lon],
            ...locations.map((location) => [location.lat, location.lon]),
        ]);
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
    }, [center, locations, map]);

    return null;
}

function FocusSelectedLocation({ markers, selectedLocation }) {
    const map = useMap();
    useEffect(() => {
        const selected = markers.find((marker) => marker.name === selectedLocation);
        if (selected) map.flyTo([selected.lat, selected.lon], Math.max(map.getZoom(), 14), { duration: 0.6 });
    }, [map, markers, selectedLocation]);
    return null;
}

const TripMap = ({ destination, locations = EMPTY_LOCATIONS, selectedLocation = '', onSelectLocation }) => {
    const [coords, setCoords] = useState(null);
    const [markers, setMarkers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [pinsLoading, setPinsLoading] = useState(false);
    const [pinsError, setPinsError] = useState(false);
    const [error, setError] = useState(false);

    useEffect(() => {
        let cancelled = false;

        const loadMap = async () => {
            setLoading(true);
            setPinsLoading(false);
            setPinsError(false);
            setError(false);
            setCoords(null);
            setMarkers([]);

            try {
                let center = null;
                try {
                    const response = await fetch(`/api/weather/${encodeURIComponent(destination)}`);
                    if (response.ok) {
                        const data = await response.json();
                        if (data.coords) {
                            center = {
                                lat: data.coords.lat,
                                lon: data.coords.lon,
                                city: data.city || destination,
                            };
                        }
                    }
                } catch {
                    // Resolve the destination directly if the weather service is unavailable.
                }

                if (!center) {
                    const location = await geocodePlace(destination);
                    if (location) center = { ...location, city: destination };
                }

                if (cancelled) return;
                if (!center) {
                    setError(true);
                    return;
                }

                setCoords(center);
                setLoading(false);

                const stops = locations.slice(0, 6);
                setPinsLoading(stops.length > 0);
                const resolvedMarkers = [];
                let failedLookup = false;

                for (const stop of stops) {
                    if (cancelled) return;
                    try {
                        const location = await geocodePlace(`${stop.name}, ${stop.destination || destination}`);
                        if (location) {
                            resolvedMarkers.push({ ...stop, ...location });
                        } else {
                            failedLookup = true;
                        }
                    } catch {
                        failedLookup = true;
                    }
                }

                if (!cancelled) {
                    setMarkers(resolvedMarkers);
                    setPinsError(failedLookup);
                }
            } catch {
                if (!cancelled) setError(true);
            } finally {
                if (!cancelled) {
                    setLoading(false);
                    setPinsLoading(false);
                }
            }
        };

        if (destination) {
            loadMap();
        } else {
            setLoading(false);
            setError(true);
        }

        return () => {
            cancelled = true;
        };
    }, [destination, locations]);

    if (loading) {
        return (
            <div className="trip-map-loading">
                <div className="trip-map-spinner" />
                <span>Loading map…</span>
            </div>
        );
    }

    if (error || !coords) {
        return (
            <div className="trip-map-loading">
                <span>📍 Could not load map for {destination}</span>
            </div>
        );
    }

    return (
        <div className="trip-map-canvas">
            <MapContainer
                key={`${coords.lat}-${coords.lon}`}
                center={[coords.lat, coords.lon]}
                zoom={12}
                scrollWheelZoom
                style={{ height: '100%', width: '100%' }}
            >
                <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <Marker position={[coords.lat, coords.lon]}>
                    <Popup>
                        <strong>{coords.city}</strong><br />
                        Trip destination
                    </Popup>
                </Marker>
                {markers.map((marker, index) => {
                    const isSelected = marker.name === selectedLocation;
                    const icon = L.divIcon({
                        className: `trip-map-marker-icon${isSelected ? ' trip-map-marker-icon--selected' : ''}`,
                        html: `<span class="trip-map-stop-pin">${index + 1}</span>`,
                        iconSize: [36, 44],
                        iconAnchor: [18, 44],
                    });

                    return (
                        <Marker key={`${marker.day}-${marker.name}`} position={[marker.lat, marker.lon]} icon={icon} eventHandlers={{ click: () => onSelectLocation?.(marker) }}>
                            <Popup>
                                <strong>{marker.name}</strong><br />
                                Day {marker.day}
                            </Popup>
                        </Marker>
                    );
                })}
                <FitMapToLocations center={coords} locations={markers} />
                <FocusSelectedLocation markers={markers} selectedLocation={selectedLocation} />
            </MapContainer>
            {(pinsLoading || pinsError || markers.length > 0) && (
                <div className="trip-map-status" role="status">
                    {pinsLoading
                        ? 'Locating itinerary stops…'
                        : pinsError
                            ? `${markers.length} stops pinned · some locations unavailable`
                            : `${markers.length} itinerary stops pinned`}
                </div>
            )}
        </div>
    );
};

export default TripMap;
