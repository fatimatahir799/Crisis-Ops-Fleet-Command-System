import { createRequire } from 'module'
import { findPath, pointInPolygon } from './router.js'
import { checkShipInZones } from './geofence.js'
import { checkAllProximity } from './proximity.js'
import { isAdverseWeather } from './weather.js'
import { initDB, saveSnapshot, saveEvent } from './playback.js'

const require = createRequire(import.meta.url)
const fleet = require('./fleet.json')

// 1 knot = 0.514 m/s; 1 degree lat ≈ 111 000 m
const KNOTS_TO_DEG_PER_SEC = 0.514 / 111000

const navigableWater = fleet.navigableWater
const ports = fleet.ports

const ships = fleet.fleet.map(s => ({
  ...s,
  lat: s.position[0],
  lng: s.position[1],
  waypoints: [],
  waypointIndex: 0,
  weatherPenalty: false
}))

const zones = []
const alerts = []
const activeBreaches = new Set()
let io = null
let tickCount = 0

function createAlert(shipId, type, severity, message) {
  return {
    id: `alert_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    shipId,
    type,
    severity,
    message,
    timestamp: Date.now(),
    acknowledged: false
  }
}

function recomputeRoute(ship) {
  const port = ports.find(p => p.id === ship.destination)
  if (!port) return
  const path = findPath(
    ship.lat, ship.lng,
    port.position[0], port.position[1],
    zones, navigableWater
  )
  ship.waypoints = path || []
  ship.waypointIndex = 0
}

function addZone(zone) {
  zones.push(zone)
  for (const ship of ships) {
    if (ship.status === 'arrived' || ship.status === 'stopped') continue
    const blocked = ship.waypoints.some(wp =>
      pointInPolygon([wp.lat, wp.lng], zone.coordinates)
    )
    if (blocked) recomputeRoute(ship)
  }
}

function removeZone(id) {
  const idx = zones.findIndex(z => z.id === id)
  if (idx !== -1) zones.splice(idx, 1)
  for (const ship of ships) {
    if (ship.status === 'arrived' || ship.status === 'stopped') continue
    recomputeRoute(ship)
  }
}

function issueDirective(shipId, directive) {
  const ship = ships.find(s => s.shipId === shipId)
  if (!ship) return

  if (directive.type === 'REROUTE') {
    const port = ports.find(p => p.id === directive.destinationPortId)
    if (port) {
      ship.destination = directive.destinationPortId
      ship.destinationLat = port.position[0]
      ship.destinationLng = port.position[1]
      recomputeRoute(ship)
      ship.status = 'rerouting'
    }
  } else if (directive.type === 'HOLD_POSITION') {
    ship.waypoints = []
    ship.waypointIndex = 0
    ship.status = 'stopped'
  } else if (directive.type === 'DIVERT_WAYPOINT') {
    ship.waypoints.unshift(directive.waypoint)
    ship.waypointIndex = 0
  }
}

function getFleetState() {
  return { ships, zones, alerts }
}

function getAlerts() {
  return alerts
}

function startSimulator(ioInstance) {
  io = ioInstance
  initDB()

  for (const ship of ships) {
    recomputeRoute(ship)
  }

  setInterval(async () => {
    tickCount++

    for (const ship of ships) {
      if (ship.status === 'arrived' || ship.status === 'out_of_fuel') continue

      ship.weatherPenalty = await isAdverseWeather(ship.lat, ship.lng)

      const fuelBurn = ship.speed * 0.000001 * (ship.weatherPenalty ? 1.3 : 1.0)
      ship.fuel = Math.max(0, ship.fuel - fuelBurn)
      if (ship.fuel <= 0.02) {
        ship.status = 'out_of_fuel'
        const alert = createAlert(ship.shipId, 'fuel', 'critical', `${ship.name} has run out of fuel`)
        alerts.push(alert)
        saveEvent('out_of_fuel', { shipId: ship.shipId })
        io.emit('alert', alert)
        continue
      }

      if (ship.status === 'stopped') continue

      if (ship.waypoints.length > 0 && ship.waypointIndex < ship.waypoints.length) {
        const waypoint = ship.waypoints[ship.waypointIndex]
        const dx = waypoint.lng - ship.lng
        const dy = waypoint.lat - ship.lat
        const dist = Math.sqrt(dx * dx + dy * dy)

        if (dist < 0.02) {
          ship.waypointIndex++
          if (ship.waypointIndex >= ship.waypoints.length) {
            ship.status = 'arrived'
          }
        } else {
          const step = ship.speed * KNOTS_TO_DEG_PER_SEC
          ship.lat += (dy / dist) * step
          ship.lng += (dx / dist) * step
          ship.heading = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360
        }
      }

      const breachedZone = checkShipInZones(ship, zones)
      if (breachedZone) {
        const key = `${ship.shipId}_${breachedZone.id}`
        if (!activeBreaches.has(key)) {
          activeBreaches.add(key)
          const alert = createAlert(
            ship.shipId, 'security', 'high',
            `${ship.name} entered restricted zone: ${breachedZone.name}`
          )
          alerts.push(alert)
          saveEvent('geofence_breach', { shipId: ship.shipId, zoneId: breachedZone.id })
          io.emit('alert', alert)
        }
      } else {
        for (const key of [...activeBreaches]) {
          if (key.startsWith(`${ship.shipId}_`)) activeBreaches.delete(key)
        }
      }
    }

    const proximityWarnings = checkAllProximity(ships)
    for (const { ship1, ship2, distance } of proximityWarnings) {
      const alert = createAlert(
        ship1.shipId, 'collision', 'critical',
        `Proximity warning: ${ship1.name} and ${ship2.name} are ${Math.round(distance)}m apart`
      )
      alerts.push(alert)
      saveEvent('proximity_warning', { ship1: ship1.shipId, ship2: ship2.shipId, distance })
      io.emit('alert', alert)
    }

    if (tickCount % 30 === 0) saveSnapshot(ships)

    io.emit('fleet_update', ships)
  }, 1000)
}

export { startSimulator, getFleetState, addZone, removeZone, issueDirective, getAlerts }
