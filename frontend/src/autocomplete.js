export async function fetchAddressSuggestions(query) {
  if (!query || query.length < 3) return [];
  // Restrict to United States using countrycodes=us
  const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&addressdetails=1&limit=5&countrycodes=us`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json();
  return data.map(item => ({
    label: item.display_name,
    value: item.display_name,
    lat: parseFloat(item.lat),
    lon: parseFloat(item.lon)
  }));
}