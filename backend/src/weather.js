const weatherCache = new Map()
const CACHE_TTL = 10 * 60 * 1000
let lastGoodGrid = []

// Sample points covering the Strait of Hormuz operational area
const SAMPLE_POINTS = [
  { lat: 26.5, lng: 56.2 }, // Strait of Hormuz
  { lat: 25.5, lng: 57.0 }, // Gulf of Oman west
  { lat: 24.5, lng: 58.5 }, // Gulf of Oman east
  { lat: 23.5, lng: 59.5 }, // Gulf of Oman southeast
  { lat: 26.5, lng: 53.0 }, // Persian Gulf center
  { lat: 27.5, lng: 51.0 }, // Persian Gulf north-center
  { lat: 26.0, lng: 50.0 }, // Persian Gulf west
  { lat: 25.2, lng: 55.0 }, // Near Dubai
  { lat: 28.0, lng: 49.5 }, // Near Kuwait approach
  { lat: 24.0, lng: 57.5 }, // Near Sohar
]

async function fetchWeatherPoint(lat, lng) {
  const key = `${lat.toFixed(1)}_${lng.toFixed(1)}`
  const cached = weatherCache.get(key)
  if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.data

  const url =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${lat.toFixed(2)}&longitude=${lng.toFixed(2)}` +
    `&hourly=windspeed_10m,precipitation,weathercode&forecast_days=1&timezone=UTC`

  const res = await fetch(url, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`Weather API ${res.status}`)
  const data = await res.json()
  weatherCache.set(key, { ts: Date.now(), data })
  return data
}

export async function isAdverseWeather(lat, lng) {
  // Find closest sample point
  let closest = SAMPLE_POINTS[0]
  let minDist = Infinity
  for (const p of SAMPLE_POINTS) {
    const d = Math.abs(p.lat - lat) + Math.abs(p.lng - lng)
    if (d < minDist) { minDist = d; closest = p }
  }

  try {
    const data = await fetchWeatherPoint(closest.lat, closest.lng)
    const hour = new Date().getUTCHours()
    const wind = data.hourly?.windspeed_10m?.[hour] ?? 0
    const precip = data.hourly?.precipitation?.[hour] ?? 0
    const wcode = data.hourly?.weathercode?.[hour] ?? 0
    // Adverse = wind > 30 km/h OR precipitation > 3mm/h OR severe weather code
    return wind > 30 || precip > 3 || wcode >= 61
  } catch {
    return false
  }
}

export async function getWeatherGrid() {
  const results = await Promise.allSettled(
    SAMPLE_POINTS.map(async ({ lat, lng }) => {
      const adverse = await isAdverseWeather(lat, lng)
      return { lat, lng, adverse }
    })
  )

  const grid = results
    .filter(r => r.status === 'fulfilled')
    .map(r => r.value)

  if (grid.length > 0) lastGoodGrid = grid
  return grid.length > 0 ? grid : lastGoodGrid
}

// Returns polygon-like bounding boxes around adverse weather points (for routing)
export async function getAdverseWeatherZones() {
  const grid = await getWeatherGrid().catch(() => lastGoodGrid)
  return grid
    .filter(c => c.adverse)
    .map(c => [
      [c.lat - 0.6, c.lng - 0.6],
      [c.lat + 0.6, c.lng - 0.6],
      [c.lat + 0.6, c.lng + 0.6],
      [c.lat - 0.6, c.lng + 0.6],
    ])
}