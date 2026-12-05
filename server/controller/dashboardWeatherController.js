const catchAsync = require("../middlewares/catchAyncError");

// Dashboard live weather (2026-11-10) — reads the tenant's own configured city
// (printConfig.city, sent by the client via useAuth()) instead of browser geolocation, so there's
// no permission prompt. Calls Open-Meteo (free, keyless, no auth/cookies sent or required) from
// the server so no third-party key/call is ever made from the browser. Decorative widget — any
// failure (bad city, Open-Meteo down, network error) falls back to the last cached value for that
// city, or null, and never throws/500s the dashboard load.

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 min
const geocodeCache = new Map(); // city (lowercase) -> { lat, lon, resolvedName }
const weatherCache = new Map(); // city (lowercase) -> { data, fetchedAt }

// Open-Meteo WMO weather codes collapsed into a small condition set the client can map to an icon.
const codeToCondition = (code) => {
  if (code === 0) return "clear";
  if ([1, 2, 3].includes(code)) return "cloudy";
  if ([45, 48].includes(code)) return "fog";
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "rain";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if ([95, 96, 99].includes(code)) return "storm";
  return "cloudy";
};

const geocodeCity = async (city) => {
  const key = city.toLowerCase();
  const cached = geocodeCache.get(key);
  if (cached) return cached;

  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`;
  const resp = await fetch(url);
  if (!resp.ok) return null;
  const json = await resp.json();
  const hit = json?.results?.[0];
  if (!hit) return null;

  const resolved = { lat: hit.latitude, lon: hit.longitude, resolvedName: hit.name };
  geocodeCache.set(key, resolved);
  return resolved;
};

const getDashboardWeather = catchAsync(async (req, res) => {
  const city = String(req.query.city || "").trim();
  if (!city) {
    return res.status(200).json({ success: true, status: 200, message: "No city configured", data: null });
  }

  const key = city.toLowerCase();
  const cached = weatherCache.get(key);
  const isFresh = cached && (Date.now() - cached.fetchedAt) < CACHE_TTL_MS;
  if (isFresh) {
    return res.status(200).json({ success: true, status: 200, message: "Weather fetched successfully", data: cached.data });
  }

  try {
    const geo = await geocodeCity(city);
    if (!geo) throw new Error("City not found");

    const url = `https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&current=temperature_2m,weather_code`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error("Weather fetch failed");
    const json = await resp.json();
    const current = json?.current;
    if (!current || typeof current.temperature_2m !== "number") throw new Error("Malformed weather response");

    const data = {
      tempC: Math.round(current.temperature_2m),
      condition: codeToCondition(current.weather_code),
      city: geo.resolvedName || city,
    };
    weatherCache.set(key, { data, fetchedAt: Date.now() });
    return res.status(200).json({ success: true, status: 200, message: "Weather fetched successfully", data });
  } catch {
    // Fall back to the last known value for this city (even if stale) rather than breaking the
    // dashboard — if there's nothing cached either, data stays null and the client just hides it.
    return res.status(200).json({ success: true, status: 200, message: "Weather unavailable, serving cache", data: cached?.data || null });
  }
});

module.exports = { getDashboardWeather };
