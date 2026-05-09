import fs from 'fs'
import path from 'path'

const DATA_DIR = path.resolve('./data')
const SNAP_FILE   = path.join(DATA_DIR, 'snapshots.json')
const EVENTS_FILE = path.join(DATA_DIR, 'events.json')

let snapshots = []
let events    = []
let dirty     = false

export function initDB() {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  try { snapshots = JSON.parse(fs.readFileSync(SNAP_FILE,   'utf8')) } catch { snapshots = [] }
  try { events    = JSON.parse(fs.readFileSync(EVENTS_FILE, 'utf8')) } catch { events    = [] }
  pruneOld()

  setInterval(() => {
    if (!dirty) return
    try {
      fs.writeFileSync(SNAP_FILE,   JSON.stringify(snapshots))
      fs.writeFileSync(EVENTS_FILE, JSON.stringify(events))
    } catch (e) {
      console.error('[Playback] flush error:', e.message)
    }
    dirty = false
  }, 30000)
}

export function saveSnapshot(ships, zones = []) {
  pruneOld()
  const clone = ships.map(s => ({
    id: s.id, shipId: s.shipId, name: s.name,
    lat: s.lat, lng: s.lng, heading: s.heading,
    speed: s.speed, fuel: s.fuel, fuelPct: s.fuelPct,
    status: s.status, destination: s.destination,
    destinationName: s.destinationName, cargo: s.cargo,
    weatherPenalty: s.weatherPenalty, insufficientFuel: s.insufficientFuel,
  }))
  snapshots.push({ timestamp: Date.now(), fleet: clone, zones: zones.map(z => z.id) })
  dirty = true
}

export function saveEvent(type, data) {
  events.push({
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    type,
    data,
  })
  dirty = true
}

export function getHistory(fromTs, toTs) {
  return {
    snapshots: snapshots.filter(s => s.timestamp >= fromTs && s.timestamp <= toTs),
    events:    events.filter(e => e.timestamp >= fromTs && e.timestamp <= toTs),
  }
}

export function getEvents() {
  return events
}

function pruneOld() {
  const cutoff = Date.now() - 3600000
  snapshots = snapshots.filter(s => s.timestamp >= cutoff)
  events    = events.filter(e => e.timestamp >= cutoff)
}