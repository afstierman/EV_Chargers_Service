import pandas as pd
from sqlalchemy import create_engine
from geoalchemy2 import Geometry, WKTElement

# Load the CSV
df = pd.read_csv("alt_fuel_stations.csv")

# Keep only rows with valid lat/lon
df = df.dropna(subset=["Latitude", "Longitude"])

# Convert lat/lon → PostGIS POINT geometry
df["geom"] = df.apply(
    lambda row: WKTElement(f"POINT({row['Longitude']} {row['Latitude']})", srid=4326),
    axis=1
)

# Connect to Postgres
engine = create_engine("postgresql+psycopg2://postgres:postgres@localhost:5432/ev_chargers")

# Select relevant fields and rename for consistency
df_out = df.rename(columns={
    "ID": "station_id",
    "Station Name": "name",
    "EV Connector Types": "charger_type",
    "Street Address": "street_address",
    "City": "city",
    "State": "state",
    "ZIP": "zip"
})[[
    "station_id", "name", "charger_type",
    "street_address", "city", "state", "zip", "geom"
]]

# Write to PostGIS
df_out.to_sql(
    "chargers", engine, if_exists="replace", index=False,
    dtype={"geom": Geometry("POINT", srid=4326)}
)

print(f"Loaded {len(df_out)} charging stations into PostGIS")
