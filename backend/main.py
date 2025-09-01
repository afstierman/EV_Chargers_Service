from fastapi import FastAPI
from sqlalchemy import text
from database import SessionLocal
from fastapi.middleware.cors import CORSMiddleware
import requests
import json
from math import radians, cos, sin, asin, sqrt

app = FastAPI(title="EV Chargers API")

# Allow frontend (vite) to call backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"], 
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Dependency
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# --- Helper: Haversine distance in meters ---
def haversine(lat1, lon1, lat2, lon2):
    R = 6371000  # radius of Earth in meters
    lat1, lon1, lat2, lon2 = map(radians, [lat1, lon1, lat2, lon2])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    a = sin(dlat/2)**2 + cos(lat1)*cos(lat2)*sin(dlon/2)**2
    c = 2 * asin(sqrt(a))
    return R * c


# --- Existing endpoints ---
@app.get("/chargers/nearest")
def nearest_chargers(lat: float, lon: float, n: int = 5):
    with SessionLocal() as db:
        query = text("""
            SELECT station_id, name, street_address, city, state, charger_type,
                   ST_X(geom) AS longitude,
                   ST_Y(geom) AS latitude,
                   ST_Distance(
                       geom::geography,
                       ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography
                   ) AS distance_meters
            FROM chargers
            ORDER BY distance_meters
            LIMIT :n
        """)
        result = db.execute(query, {"lat": lat, "lon": lon, "n": n})
        return [dict(row._mapping) for row in result]


@app.get("/chargers/within-radius")
def chargers_within_radius(lat: float, lon: float, radius: float):
    with SessionLocal() as db:
        query = text("""
            SELECT station_id, name, street_address, city, state, charger_type,
                   ST_X(geom) AS longitude,
                   ST_Y(geom) AS latitude
            FROM chargers
            WHERE ST_DWithin(
                geom::geography,
                ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                :radius
            )
        """)
        result = db.execute(query, {"lat": lat, "lon": lon, "radius": radius})
        return [dict(row._mapping) for row in result]


@app.get("/chargers/along-route")
def chargers_along_route(start_lat: float, start_lon: float,
                         end_lat: float, end_lon: float,
                         buffer_m: float = 5000):
    """
    Finds chargers along a driving route between two coordinates.
    buffer_m = how far from the route line (in meters) to search.
    Returns a list of chargers.
    """
    url = f"http://router.project-osrm.org/route/v1/driving/{start_lon},{start_lat};{end_lon},{end_lat}?overview=full&geometries=geojson"
    resp = requests.get(url).json()
    coords = resp["routes"][0]["geometry"]["coordinates"]

    with SessionLocal() as db:
        query = text("""
            WITH route AS (
                SELECT ST_SetSRID(ST_GeomFromGeoJSON(:geojson), 4326)::geography AS geom
            )
            SELECT c.station_id, c.name, c.street_address, c.city, c.state, c.charger_type,
                   ST_X(c.geom) AS longitude,
                   ST_Y(c.geom) AS latitude
            FROM chargers c, route r
            WHERE ST_DWithin(c.geom::geography, r.geom, :buffer_m)
        """)
        geojson = json.dumps({"type": "LineString", "coordinates": coords})
        result = db.execute(query, {"geojson": geojson, "buffer_m": buffer_m})
        return [dict(row._mapping) for row in result]


@app.get("/trip-plan")
def plan_trip_optimized(start_lat: float, start_lon: float,
                        end_lat: float, end_lon: float,
                        ev_range_m: float = 200000,
                        buffer_m: float = 5000):
    """
    Plan a trip with minimal EV charging stops along the route.
    Reuses chargers_along_route to get all chargers along the route.
    At each step, pick the charger closest to the final destination that is reachable.
    Returns stops and a message if the destination is unreachable.
    """
    stops = []
    current_pos = (start_lat, start_lon)
    max_iterations = 50

    # Step 1: Get all chargers along route
    chargers_along_route_list = chargers_along_route(
        start_lat=start_lat, start_lon=start_lon,
        end_lat=end_lat, end_lon=end_lon,
        buffer_m=buffer_m
    )

    if not chargers_along_route_list and haversine(start_lat, start_lon, end_lat, end_lon) > ev_range_m:
        return {"stops": [], "message": "Not Reachable"}

    for _ in range(max_iterations):
        # Check if destination is reachable directly
        if haversine(current_pos[0], current_pos[1], end_lat, end_lon) <= ev_range_m:
            return {"stops": stops, "message": "Reachable"}

        # Step 2: Filter chargers within EV range from current position
        reachable_chargers = [
            c for c in chargers_along_route_list
            if haversine(current_pos[0], current_pos[1], c["latitude"], c["longitude"]) <= ev_range_m
        ]

        if not reachable_chargers:
            return {"stops": stops, "message": "Not Reachable"}

        # Step 3: Pick the charger closest to the final destination
        next_stop = min(reachable_chargers,
                        key=lambda c: haversine(c["latitude"], c["longitude"], end_lat, end_lon))

        # Prevent selecting the same charger repeatedly
        if stops and next_stop["station_id"] == stops[-1]["station_id"]:
            return {"stops": stops, "message": "Not Reachable"}

        stops.append(next_stop)
        current_pos = (next_stop["latitude"], next_stop["longitude"])

    return {"stops": stops, "message": "Not Reachable"}
