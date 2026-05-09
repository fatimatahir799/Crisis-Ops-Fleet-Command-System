import { createRequire } from 'module'
import { findPath, pointInPolygon, haversineDistance } from './router.js'
import { checkShipInZones } from './geofence.js'
import { checkAllProximity } from './proximity.js'
import { isAdverseWeather, getAdverseWeatherZones } from './weather.js'
import { initDB, saveSnapshot, saveEvent, getEvents } from './playback.js'

const require = createRequire(import.meta.url)
const fleetData = require('./fleet.json')

const KNOTS_TO_MS = 0.514444
// Degrees per second at 1 knot
const KNOTS_TO_DEG_PER_SEC = KNOTS_TO_MS / 111000

const navigableWater = fleetData.navigableWater
const ports = fleetData.ports

let io = null
let tickCount = 0

// ── Ship state ──────────────────────────────────────────────────────────────
const ships = fleetData.fleet.map(s => {
  const port = ports.find(p => p.id === s.destination)
  return {
    // Identity
    id: s.shipId,
    shipId: s.shipId,
    name: s.name,
    cargo: s.cargo,
    // Position
    lat: s.position[0],
    lng: s.position[1],
    heading: s.heading,
    speed: s.speed,
    // Destination
    destination: s.destination,
    destinationName: port?.name || s.destination,
    // Fuel
    fuel: s.fuel,
    maxFuel: s.fuel,
    fuelPct: 100,
    insufficientFuel: false,
    // Route
    waypoints: [],
    waypointIndex: 0,
    // Status
    status: 'normal',
    weatherPenalty: false,
    // Alert guards
    _lowFuelAlerted: false,
    _distressActive: false,
    _insuffFuelAlerted: false,
    _outOfFuelAlerted: false,
  }
})

const zones = []
const alerts = []
const activeBreaches = new Set()
const proximityActive = new Set()

// ── Alert factory ────────────────────────────────────────────────────────────
let alertSeq = 0
function createAlert(shipId, type, severity, message, extra = {}) {
  return {
    id: `alert_${Date.now()}_${++alertSeq}`,
    shipId,
    type,
    severity,      // 'critical' | 'high' | 'medium' | 'low'
    message,
    timestamp: Date.now(),
    acknowledged: false,
    predictive: false,
    ...extra,
  }
}

function pushAlert(alert) {
  alerts.unshift(alert)
  if (alerts.length > 200) alerts.splice(200)
  if (io) io.emit('alert', alert)
  saveEvent(alert.type, { alertId: alert.id, shipId: alert.shipId, message: alert.message })
}

// ── Fuel feasibility ─────────────────────────────────────────────────────────
// Fuel burn per second = speed_knots * 0.001 (tons/sec baseline)
// Time to travel path = path_distance_meters / (speed_knots * KNOTS_TO_MS)
// Total fuel = burn_rate * time = speed * 0.001 * dist_m / (speed * KNOTS_TO_MS)
//            = 0.001 / KNOTS_TO_MS * dist_m ≈ 0.001944 * dist_m
// This is distance-based so speed cancels out correctly.
const FUEL_PER_METER = 0.001 / KNOTS_TO_MS  // ~0.001944 tons/meter

function computeFuelFeasibility(ship, path) {
  if (!path || path.length === 0) return

  let totalDist = 0
  let prev = { lat: ship.lat, lng: ship.lng }
  for (const wp of path) {
    totalDist += haversineDistance(prev.lat, prev.lng, wp.lat, wp.lng)
    prev = wp
  }

  // Estimate with 10% buffer; weather penalty adds 30% on exposed segments (conservative: 15% average)
  const estimatedFuel = totalDist * FUEL_PER_METER * 1.1
  const wasInsufficient = ship.insufficientFuel
  ship.insufficientFuel = estimatedFuel > ship.fuel

  // Only alert when transitioning from ok → insufficient, and only once per route
  if (ship.insufficientFuel && !wasInsufficient && !ship._insuffFuelAlerted) {
    ship._insuffFuelAlerted = true
    pushAlert(createAlert(ship.id, 'fuel', 'high',
      `${ship.name}: may not have enough fuel to reach ${ship.destinationName} (est. needs ${Math.round(estimatedFuel)}t, has ${Math.round(ship.fuel)}t)`))
  }
  // If route changes and now sufficient, reset the alert guard
  if (!ship.insufficientFuel && wasInsufficient) {
    ship._insuffFuelAlerted = false
  }
}

async function recomputeRoute(ship) {
  const port = ports.find(p => p.id === ship.destination)
  if (!port) return

  const adverseZones = await getAdverseWeatherZones().catch(() => [])
  const path = findPath(
    ship.lat, ship.lng,
    port.position[0], port.position[1],
    zones, navigableWater, adverseZones
  )

  if (path && path.length > 0) {
    ship.waypoints = path
    ship.waypointIndex = 0
    if (ship.status === 'stranded') ship.status = 'rerouting'
    computeFuelFeasibility(ship, path)
  } else {
    ship.status = 'stranded'
    pushAlert(createAlert(ship.id, 'geofence', 'critical',
      `${ship.name} is STRANDED — no valid path to ${ship.destinationName}`))
  }
}

// ── Zone management ──────────────────────────────────────────────────────────
async function addZone(zone) {
  zones.push(zone)
  saveEvent('zone_created', { zoneId: zone.id, name: zone.name })

  for (const ship of ships) {
    if (ship.status === 'arrived' || ship.status === 'out_of_fuel') continue

    // Ship already inside new zone
    if (pointInPolygon([ship.lat, ship.lng], zone.coordinates)) {
      pushAlert(createAlert(ship.id, 'geofence', 'high',
        `${ship.name} is inside newly created restricted zone: ${zone.name}`))
      ship.status = 'rerouting'
      await recomputeRoute(ship)
      continue
    }

    // Zone intersects current path
    const intersects = ship.waypoints.some(wp =>
      pointInPolygon([wp.lat, wp.lng], zone.coordinates)
    )
    if (intersects) {
      ship.status = 'rerouting'
      await recomputeRoute(ship)
    }
  }
}

async function removeZone(id) {
  const idx = zones.findIndex(z => z.id === id)
  if (idx !== -1) {
    saveEvent('zone_deleted', { zoneId: zones[idx].id, name: zones[idx].name })
    zones.splice(idx, 1)
  }
  for (const ship of ships) {
    if (ship.status === 'arrived' || ship.status === 'stopped') continue
    await recomputeRoute(ship)
  }
}

// Directive-driven reroute
async function issueDirective(shipId, directive) {
  const ship = ships.find(s => s.id === shipId || s.shipId === shipId)
  if (!ship) return

  if (directive.type === 'REROUTE') {
    const port = ports.find(p => p.id === directive.destinationPortId)
    if (port) {
      ship.destination = directive.destinationPortId
      ship.destinationName = port.name
      ship._insuffFuelAlerted = false
      ship.insufficientFuel = false
      ship.status = 'rerouting'
      await recomputeRoute(ship)
    }
  } else if (directive.type === 'HOLD_POSITION') {
    ship.waypoints = []
    ship.waypointIndex = 0
    ship.status = 'stopped'
  } else if (directive.type === 'DIVERT_WAYPOINT') {
    const wp = { lat: directive.waypoint.lat, lng: directive.waypoint.lng }
    ship.waypoints = [wp, ...ship.waypoints.slice(ship.waypointIndex)]
    ship.waypointIndex = 0
    ship.status = 'rerouting'
  }
}

function getFleetState() {
  return { ships, zones, alerts }
}

// ── Predictive alerts ────────────────────────────────────────────────────────
const predictiveAlertCooldown = new Map()

function runPredictiveAlerts() {
  const now = Date.now()
  const WARN_WINDOW_SEC = 180 // 3 minutes

  for (const ship of ships) {
    if (ship.status === 'arrived' || ship.status === 'stopped' || ship.status === 'out_of_fuel') continue

    // Zone entry prediction
    for (const zone of zones) {
      const key = `predict_zone_${ship.id}_${zone.id}`
      if ((predictiveAlertCooldown.get(key) || 0) > now) continue

      const stepDeg = ship.speed * KNOTS_TO_DEG_PER_SEC * WARN_WINDOW_SEC
      const headingRad = (ship.heading * Math.PI) / 180
      const futLat = ship.lat + Math.cos(headingRad) * stepDeg
      const futLng = ship.lng + Math.sin(headingRad) * stepDeg

      if (pointInPolygon([futLat, futLng], zone.coordinates) &&
          !pointInPolygon([ship.lat, ship.lng], zone.coordinates)) {
        predictiveAlertCooldown.set(key, now + 120000)
        const a = createAlert(ship.id, 'geofence', 'medium',
          `PREDICTIVE: ${ship.name} will enter zone "${zone.name}" in ~${WARN_WINDOW_SEC / 60} min`,
          { predictive: true })
        pushAlert(a)
      }
    }

    // Fuel exhaustion prediction — only fire if genuinely insufficient
    const fuelKey = `predict_fuel_${ship.id}`
    if (!((predictiveAlertCooldown.get(fuelKey) || 0) > now) && ship.insufficientFuel && !ship._distressActive) {
      predictiveAlertCooldown.set(fuelKey, now + 300000)
      pushAlert(createAlert(ship.id, 'fuel', 'high',
        `PREDICTIVE: ${ship.name} will run out of fuel before reaching ${ship.destinationName}`,
        { predictive: true }))
    }
  }
}

// ── Main simulation loop ─────────────────────────────────────────────────────
function startSimulator(ioInstance) {
  io = ioInstance
  initDB()

  // Initialize routes for all ships — wait before firing insufficientFuel alerts
  Promise.all(ships.map(ship => recomputeRoute(ship))).then(() => {
    ships.forEach(s => {
      if (s.status !== 'stranded') s.status = 'normal'
    })
    console.log('[Sim] All routes initialized')
  })

  setInterval(async () => {
    tickCount++

    for (const ship of ships) {
      if (ship.status === 'arrived' || ship.status === 'out_of_fuel') continue

      // Adverse weather check
      ship.weatherPenalty = await isAdverseWeather(ship.lat, ship.lng).catch(() => false)

      // Fuel consumption per tick (1 second)
      // Base burn: speed_knots * 0.001 tons/sec
      const fuelBurn = ship.speed * 0.001 * (ship.weatherPenalty ? 1.3 : 1.0)
      ship.fuel = Math.max(0, ship.fuel - fuelBurn)
      ship.fuelPct = ship.maxFuel > 0 ? (ship.fuel / ship.maxFuel) * 100 : 0

      // Out of fuel
      if (ship.fuel <= 0 && !ship._outOfFuelAlerted) {
        ship._outOfFuelAlerted = true
        ship.status = 'out_of_fuel'
        pushAlert(createAlert(ship.id, 'fuel', 'critical', `${ship.name} has run out of fuel and stopped`))
        saveEvent('out_of_fuel', { shipId: ship.id })
        continue
      }

      // Low fuel warning (20%)
      if (ship.fuelPct < 20 && !ship._lowFuelAlerted) {
        ship._lowFuelAlerted = true
        pushAlert(createAlert(ship.id, 'fuel', 'high',
          `${ship.name} fuel critical: ${Math.round(ship.fuelPct)}%`))
      }

      if (ship.status === 'stopped') continue

      // Position advancement along waypoints
      if (ship.waypoints.length > 0 && ship.waypointIndex < ship.waypoints.length) {
        const wp = ship.waypoints[ship.waypointIndex]
        const dx = wp.lng - ship.lng
        const dy = wp.lat - ship.lat
        const dist = Math.sqrt(dx * dx + dy * dy)

        // Arrival threshold in degrees (~1.5 km)
        if (dist < 0.015) {
          ship.waypointIndex++
          if (ship.waypointIndex >= ship.waypoints.length) {
            ship.status = 'arrived'
            pushAlert(createAlert(ship.id, 'navigation', 'low',
              `${ship.name} arrived at ${ship.destinationName}`))
            saveEvent('arrived', { shipId: ship.id, port: ship.destination })
          }
        } else {
          // Move ship: speed in degrees/sec
          const step = ship.speed * KNOTS_TO_DEG_PER_SEC
          ship.lat += (dy / dist) * step
          ship.lng += (dx / dist) * step
          ship.heading = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360
          // Normalize status after movement starts post-reroute
          if (ship.status === 'rerouting' && ship.waypointIndex > 1) {
            ship.status = 'normal'
          }
        }
      }

      // Geofence check on every tick
      const breachedZone = checkShipInZones(ship, zones)
      if (breachedZone) {
        const key = `${ship.id}_${breachedZone.id}`
        if (!activeBreaches.has(key)) {
          activeBreaches.add(key)
          pushAlert(createAlert(ship.id, 'geofence', 'high',
            `${ship.name} entered restricted zone: ${breachedZone.name}`))
          saveEvent('geofence_breach', { shipId: ship.id, zoneId: breachedZone.id })
          ship.status = 'rerouting'
          recomputeRoute(ship)
        }
      } else {
        for (const key of [...activeBreaches]) {
          if (key.startsWith(`${ship.id}_`)) activeBreaches.delete(key)
        }
      }
    }

    // Proximity warnings for all pairs
    const proximityWarnings = checkAllProximity(ships, proximityActive)
    for (const { ship1, ship2, distance } of proximityWarnings) {
      pushAlert(createAlert(ship1.id, 'proximity', 'critical',
        `⚠ COLLISION RISK: ${ship1.name} & ${ship2.name} are ${Math.round(distance)}m apart`,
        { ship2Id: ship2.id }))
      saveEvent('proximity_warning', { ship1: ship1.id, ship2: ship2.id, distance: Math.round(distance) })
    }

    // Predictive alerts every 10 ticks
    if (tickCount % 10 === 0) runPredictiveAlerts()

    // Save snapshot every 30 ticks (30 seconds at 1 Hz)
    if (tickCount % 30 === 0) saveSnapshot(ships, zones)

    io.emit('fleet_update', ships)
  }, 1000)
}

export { startSimulator, getFleetState, addZone, removeZone, issueDirective }