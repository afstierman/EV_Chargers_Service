import { MapContainer, TileLayer, Marker, Popup, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { useState } from "react";
import { geocodeAddress } from "./geocode";
import { fetchAddressSuggestions } from "./autocomplete";
import L from "leaflet";

const locationIcon = new L.Icon({
  iconUrl: "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-blue.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowUrl: "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/images/marker-shadow.png",
  shadowSize: [41, 41]
});

const chargerIcon = new L.Icon({
  iconUrl: "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-green.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowUrl: "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/images/marker-shadow.png",
  shadowSize: [41, 41]
});

const API_OPTIONS = [
  {
    label: "Nearest Chargers",
    value: "nearest",
    fields: [
      { name: "address", label: "Address or City", type: "text" },
      { name: "n", label: "Number of Results", type: "number", default: 5 },
    ],
  },
  {
    label: "Chargers Within Radius",
    value: "within-radius",
    fields: [
      { name: "address", label: "Address or City", type: "text" },
      { name: "radius", label: "Radius (miles)", type: "number", default: 50 },
    ],
  },
  {
    label: "Chargers Along Route",
    value: "along-route",
    fields: [
      { name: "start_address", label: "Start Address or City", type: "text" },
      { name: "end_address", label: "End Address or City", type: "text" },
      { name: "buffer_m", label: "Buffer (miles)", type: "number", default: 5000 },
    ],
  },
  {
    label: "Trip Plan",
    value: "trip-plan",
    fields: [
      { name: "start_address", label: "Start Address or City", type: "text" },
      { name: "end_address", label: "End Address or City", type: "text" },
      { name: "vehicle_range", label: "Vehicle Range (miles)", type: "number", default: 200 },
      { name: "buffer_m", label: "Buffer (miles)", type: "number", default: 5000 },
    ],
  },
];

export default function MapView() {
  const [chargers, setChargers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [apiType, setApiType] = useState(API_OPTIONS[0].value);
  const [form, setForm] = useState({});
  const [suggestions, setSuggestions] = useState({});
  const [pickedLocations, setPickedLocations] = useState({});
  const [activePicker, setActivePicker] = useState(null);
  const [focusedField, setFocusedField] = useState(null);
  const [tripSubmitted, setTripSubmitted] = useState(false);
  const [reachableDirectly, setReachableDirectly] = useState(false);

  const handleApiChange = (e) => {
    setApiType(e.target.value);
    setForm({});
    setError(null);
    setChargers([]);
    setPickedLocations({});
    setActivePicker(null);
    setTripSubmitted(false);
    setReachableDirectly(false);
  };

  const handleInputChange = async (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    const fieldName = e.target.name;
    const addressFields = API_OPTIONS.find(opt => opt.value === apiType).fields
      .filter(f => f.type === "text")
      .map(f => f.name);
    if (addressFields.includes(fieldName) && e.target.value.length > 2) {
      const sugg = await fetchAddressSuggestions(e.target.value);
      setSuggestions(s => ({ ...s, [fieldName]: sugg }));
    } else if (addressFields.includes(fieldName)) {
      setSuggestions(s => ({ ...s, [fieldName]: [] }));
    }
  };

  const handleInputKeyDown = (e) => {
    const fieldName = e.target.name;
    if (e.key === "Enter" && API_OPTIONS.find(opt => opt.value === apiType)
      .fields.some(f => f.name === fieldName && f.type === "text")) {
      setSuggestions(s => ({ ...s, [fieldName]: [] }));
      e.target.blur();
    }
  };

  const handleInputFocus = (e) => setFocusedField(e.target.name);
  const handleInputBlur = (e) => {
    setFocusedField(null);
    setSuggestions(s => ({ ...s, [e.target.name]: [] }));
  };

  function LocationPicker() {
    useMapEvents({
      click(e) {
        if (activePicker) {
          setPickedLocations(locs => ({ ...locs, [activePicker]: e.latlng }));
          setForm(f => ({ ...f, [activePicker]: `${e.latlng.lat}, ${e.latlng.lng}` }));
          setSuggestions(s => ({ ...s, [activePicker]: [] }));
          setActivePicker(null);
        }
      }
    });
    return null;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setChargers([]);
    setTripSubmitted(false);
    setReachableDirectly(false);

    try {
      let data = null;

      if (apiType === "nearest") {
        const geo = await geocodeAddress(form.address);
        setPickedLocations(locs => ({ ...locs, address: { lat: geo.lat, lng: geo.lon } }));
        const res = await fetch(`http://127.0.0.1:8000/chargers/nearest?lat=${geo.lat}&lon=${geo.lon}&n=${form.n || 5}`);
        if (!res.ok) throw new Error("Network response was not ok");
        data = await res.json();
        setChargers(data);
      } 
      else if (apiType === "within-radius") {
        const geo = await geocodeAddress(form.address);
        setPickedLocations(locs => ({ ...locs, address: { lat: geo.lat, lng: geo.lon } }));
        const evRadiusMeters = (form.radius || 50) * 1609.34;
        const res = await fetch(`http://127.0.0.1:8000/chargers/within-radius?lat=${geo.lat}&lon=${geo.lon}&radius=${evRadiusMeters}`);
        if (!res.ok) throw new Error("Network response was not ok");
        data = await res.json();
        setChargers(data);
      } 
      else if (apiType === "along-route") {
        const startGeo = await geocodeAddress(form.start_address);
        const endGeo = await geocodeAddress(form.end_address);
        setPickedLocations(locs => ({
          ...locs,
          start_address: { lat: startGeo.lat, lng: startGeo.lon },
          end_address: { lat: endGeo.lat, lng: endGeo.lon }
        }));
        const bufferMeters = (form.buffer_m || 5000) * 1609.34;
        const res = await fetch(`http://127.0.0.1:8000/chargers/along-route?start_lat=${startGeo.lat}&start_lon=${startGeo.lon}&end_lat=${endGeo.lat}&end_lon=${endGeo.lon}&buffer_m=${bufferMeters}`);
        if (!res.ok) throw new Error("Network response was not ok");
        data = await res.json();
        setChargers(data);
      } 
      else if (apiType === "trip-plan") {
        setTripSubmitted(true);
        const startGeo = await geocodeAddress(form.start_address);
        const endGeo = await geocodeAddress(form.end_address);
        setPickedLocations(locs => ({
          ...locs,
          start_address: { lat: startGeo.lat, lng: startGeo.lon },
          end_address: { lat: endGeo.lat, lng: endGeo.lon }
        }));
        const evRangeMeters = (form.vehicle_range || 200) * 1609.34;
        const bufferMeters = (form.buffer_m || 5000) * 1609.34;
        const res = await fetch(`http://127.0.0.1:8000/trip-plan?start_lat=${startGeo.lat}&start_lon=${startGeo.lon}&end_lat=${endGeo.lat}&end_lon=${endGeo.lon}&ev_range_m=${evRangeMeters}&buffer_m=${bufferMeters}`);
        if (!res.ok) throw new Error("Network response was not ok");
        data = await res.json();

        if (data.message === "Not Reachable") {
          setError("Destination is not reachable.");
          setChargers([]);
        } else if (data.stops && data.stops.length === 0) {
          setReachableDirectly(true);
          setChargers([]);
        } else if (data.stops && data.stops.length > 0) {
          setChargers(data.stops);
          setError(null);
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ height: "100vh", width: "100vw" }}>
      <form onSubmit={handleSubmit} style={{ position: "absolute", zIndex: 1000, background: "#f8f9fa", color: "#222", padding: 16, top: 10, right: 10, borderRadius: 10, boxShadow: "0 2px 12px #0002", border: "1px solid #ccc", minWidth: 260 }}>
        <label style={{ display: "block", marginBottom: 10 }}>
          <span style={{ fontWeight: "bold" }}>API:</span>
          <select value={apiType} onChange={handleApiChange} style={{ marginLeft: 8, padding: "4px 8px", borderRadius: 4, border: "1px solid #bbb", background: "#fff", color: "#222" }}>
            {API_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>

        <div style={{ marginTop: 8 }}>
          {API_OPTIONS.find(opt => opt.value === apiType).fields.map(field => (
            <div key={field.name} style={{ marginBottom: 10, position: 'relative' }}>
              <label style={{ color: "#222" }}>
                {field.label}: 
                <input
                  type={field.type}
                  name={field.name}
                  value={form[field.name] || ""}
                  onChange={handleInputChange}
                  onKeyDown={handleInputKeyDown}
                  onFocus={handleInputFocus}
                  onBlur={handleInputBlur}
                  style={{ marginLeft: 8, padding: "4px 8px", borderRadius: 4, border: "1px solid #bbb", background: "#fff", color: "#222" }}
                  autoComplete="off"
                  required
                />
                {field.type === "text" && (
                  <span style={{ marginLeft: 6, verticalAlign: 'middle', cursor: 'pointer' }} title="Pick location on map" onClick={() => setActivePicker(field.name)}>
                    <img src="https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-blue.png" alt="Pick location" style={{ width: 18, height: 28, opacity: activePicker === field.name ? 1 : 0.8, border: activePicker === field.name ? '2px solid #007bff' : 'none', borderRadius: 4 }} />
                  </span>
                )}
              </label>
            </div>
          ))}
        </div>

        <button type="submit" disabled={loading} style={{ marginTop: 8, padding: "6px 16px", borderRadius: 4, background: "#007bff", color: "#fff", border: "none", fontWeight: "bold", cursor: "pointer" }}>
          {loading ? "Searching..." : "Search"}
        </button>

        {tripSubmitted && apiType === "trip-plan" && !loading && reachableDirectly && (
          <div style={{ color: "green", marginTop: 8 }}>Destination reachable without stops.</div>
        )}

        {error && <div style={{ color: "red", marginTop: 8 }}>{error}</div>}
      </form>

      <MapContainer center={[41.5868, -93.6250]} zoom={8} style={{ height: "100%", width: "100%", minHeight: "400px", minWidth: "400px" }}>
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {activePicker && <LocationPicker />}
        {Object.entries(pickedLocations).map(([field, latlng]) => (
          <Marker key={field + apiType} position={[latlng.lat, latlng.lng]} icon={locationIcon}>
            <Popup>{form[field]}</Popup>
          </Marker>
        ))}
        {chargers.map((charger, idx) => (
          <Marker key={idx} position={[charger.latitude, charger.longitude]} icon={chargerIcon}>
            <Popup>
              <strong>{charger.name}</strong><br />
              {charger.street_address}, {charger.city}, {charger.state}<br />
              Type: {charger.charger_type}
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
