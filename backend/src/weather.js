const weatherCache = new Map()
const CACHE_TTL = 10 * 60 * 1000

async function fetchWeather(lat, lng) {
  const key = `${lat.toFixed(1)}_${lng.toFixed(1)}`
  const cached = weatherCache.get(key)
  if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.data

  const url =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${lat}&longitude=${lng}` +
    `&hourly=windspeed_10m&forecast_days=1`

  const res = await fetch(url)
  if (!res.ok) throw new Error(`Weather API ${res.status}`)
  const data = await res.json()
  weatherCache.set(key, { ts: Date.now(), data })
  return data
}

async function isAdverseWeather(lat, lng) {
  try {
    const data = await fetchWeather(lat, lng)
    return data.hourly.windspeed_10m[0] > 30
  } catch {
    return false
  }
}

async function getWeatherGrid() {
  const points = []
  outer: for (let lat = 22; lat <= 27; lat++) {
    for (let lng = 54; lng <= 60; lng++) {
      if (points.length >= 20) break outer
      points.push({ lat, lng })
    }
  }

  const results = await Promise.all(
    points.map(async ({ lat, lng }) => {
      const adverse = await isAdverseWeather(lat, lng)
      return { lat, lng, adverse }
    })
  )
  return results
}

export { isAdverseWeather, getWeatherGrid }
