import fs from 'fs'
import path from 'path'

const DATA_DIR = path.resolve('./data')
const SNAPSHOTS_FILE = path.join(DATA_DIR, 'snapshots.json')
const EVENTS_FILE   = path.join(DATA_DIR, 'events.json')

let snapshots = []
let events    = []
let dirty     = false

function initDB() {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  try { snapshots = JSON.parse(fs.readFileSync(SNAPSHOTS_FILE, 'utf8')) } catch { snapshots = [] }
  try { events    = JSON.parse(fs.readFileSync(EVENTS_FILE,    'utf8')) } catch { events    = [] }

  // Flush to disk every 60 seconds
  setInterval(() => {
    if (!dirty) return
    fs.writeFileSync(SNAPSHOTS_FILE, JSON.stringify(snapshots))
    fs.writeFileSync(EVENTS_FILE,    JSON.stringify(events))
    dirty = false
  }, 60000)
}

function saveSnapshot(fleetState) {
  pruneOld()
  snapshots.push({ id: `snap_${Date.now()}`, timestamp: Date.now(), fleet: fleetState })
  dirty = true
}

function saveEvent(type, data) {
  events.push({ id: `evt_${Date.now()}_${Math.random().toString(36).slice(2,6)}`, timestamp: Date.now(), type, data })
  dirty = true
}

function getHistory(fromTs, toTs) {
  return {
    snapshots: snapshots.filter(s => s.timestamp >= fromTs && s.timestamp <= toTs),
    events:    events.filter(e => e.timestamp >= fromTs && e.timestamp <= toTs)
  }
}

function pruneOld() {
  const cutoff = Date.now() - 3600000
  snapshots = snapshots.filter(s => s.timestamp >= cutoff)
  events    = events.filter(e => e.timestamp >= cutoff)
}

export { initDB, saveSnapshot, saveEvent, getHistory }
