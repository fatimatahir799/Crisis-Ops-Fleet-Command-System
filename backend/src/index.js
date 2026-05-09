import express from 'express'
import { createServer } from 'http'
import { Server } from 'socket.io'
import cors from 'cors'
import { config } from 'dotenv'
import { fileURLToPath } from 'url'
import { startSimulator, getFleetState, addZone, removeZone, issueDirective } from './simulator.js'
import { parseDistressMessage, getFleetAdvisorSuggestion } from './ai.js'
import { getHistory } from './playback.js'
import { getWeatherGrid } from './weather.js'

// fileURLToPath fixes Windows pathname (/C:/... → C:/...) that dotenv can't resolve
config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) })

process.on('unhandledRejection', (reason) => {
  console.error('[FATAL] Unhandled rejection:', reason)
})


const app = express()
const httpServer = createServer(app)

const io = new Server(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
  pingTimeout: 60000,
  pingInterval: 25000,
})

app.use(cors({ origin: '*' }))
app.use(express.json())

// Health check
app.get('/health', (_req, res) => res.json({ ok: true, ts: Date.now() }))

// REST fallback for fleet state (used by reconnecting clients)
app.get('/api/fleet', (_req, res) => {
  const state = getFleetState()
  res.json(state)
})

// ── Socket.IO ────────────────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log('[WS] client connected:', socket.id)

  // FR20: On join, send full snapshot immediately
  socket.on('join', (data) => {
    socket.data.role   = data.role
    socket.data.shipId = data.shipId ?? null
    const state = getFleetState()
    socket.emit('fleet_update',   state.ships)
    socket.emit('zone_update',    state.zones)
    socket.emit('initial_alerts', state.alerts)
    // FR40: send weather status
    socket.emit('weather_status', { ok: true })
    console.log(`[WS] ${socket.id} joined as ${data.role}${data.shipId ? ' → ' + data.shipId : ''}`)
  })

  // FR18: Zone drawing (Command only)
  socket.on('draw_zone', async (data) => {
    if (socket.data.role !== 'command') return
    const zone = {
      id: `zone_${Date.now()}`,
      name: data.name || `Zone-${new Date().toLocaleTimeString('en-US', { hour12: false })}`,
      coordinates: data.coordinates,
      createdAt: Date.now(),
    }
    await addZone(zone)
    io.emit('zone_update', getFleetState().zones)
  })

  socket.on('delete_zone', async (data) => {
    if (socket.data.role !== 'command') return
    await removeZone(data.zoneId)
    io.emit('zone_update', getFleetState().zones)
  })

  // FR25: Directive issuance
  socket.on('issue_directive', (data) => {
    if (socket.data.role !== 'command') return
    // data = { shipId, directive: { id, type, destinationPortId?, waypoint? } }
    // Deliver to that ship's captain socket(s)
    let delivered = false
    io.sockets.sockets.forEach((s) => {
      if (s.data.role === 'captain' && s.data.shipId === data.shipId) {
        s.emit('incoming_directive', data.directive)
        delivered = true
      }
    })
    // Also notify all command sockets that directive was issued
    io.emit('directive_issued', { ...data, delivered, ts: Date.now() })
  })

  // FR26: Captain response
  socket.on('captain_response', async (data) => {
    // data = { shipId, directive, response: 'ACCEPT'|'ESCALATE_DISTRESS', distressMessage? }
    let distressData = null

    if (data.response === 'ACCEPT') {
      await issueDirective(data.shipId, data.directive)
    } else if (data.response === 'ESCALATE_DISTRESS') {
      // Mark ship as distressed
      const state = getFleetState()
      const ship = state.ships.find(s => s.id === data.shipId || s.shipId === data.shipId)
      if (ship) {
        ship.status = 'distressed'
        ship._distressActive = true
      }

      // Emit immediate alert, then enrich with AI
      const escalateAlertId = `alert_${Date.now()}_distress`
      const immediateAlert = {
        id: escalateAlertId,
        shipId: data.shipId,
        type: 'distress',
        severity: 'high',
        message: `DISTRESS ESCALATION from ${ship?.name || data.shipId}: ${(data.distressMessage || 'Emergency').slice(0, 80)}`,
        timestamp: Date.now(),
        acknowledged: false,
        predictive: false,
        distressData: null,
        originalMessage: data.distressMessage,
        aiPending: true,
      }
      state.alerts.unshift(immediateAlert)
      io.emit('alert', immediateAlert)

      // FR33: AI extraction (async)
      try {
        distressData = await parseDistressMessage(data.distressMessage || 'Distress — details unavailable')
        const existing = state.alerts.find(a => a.id === escalateAlertId)
        if (existing) {
          existing.severity = distressData.severity?.toLowerCase() || 'high'
          existing.message = distressData.summary
          existing.distressData = distressData
          existing.aiPending = false
        }
        io.emit('alert_update', { id: escalateAlertId, distressData, severity: distressData.severity?.toLowerCase() || 'high', message: distressData.summary })
      } catch (err) {
        console.error('[ESCALATE_DISTRESS] AI parse failed:', err.message)
      }
    }

    // FR27: broadcast response to ALL clients
    io.emit('directive_response', {
      shipId: data.shipId,
      directive: data.directive,
      response: data.response,
      distressData,
      ts: Date.now(),
    })
  })

  // Spontaneous distress (no directive in progress)
  socket.on('distress_signal', async (data) => {
    const state = getFleetState()
    const ship = state.ships.find(s => s.id === data.shipId || s.shipId === data.shipId)
    if (ship) { ship.status = 'distressed'; ship._distressActive = true }

    // Emit an immediate alert so UI shows something right away
    const immediateAlertId = `alert_${Date.now()}_distress`
    const immediateAlert = {
      id: immediateAlertId,
      shipId: data.shipId,
      type: 'distress',
      severity: 'high',
      message: `DISTRESS SIGNAL from ${ship?.name || data.shipId}: ${(data.message || 'Emergency').slice(0, 80)}`,
      timestamp: Date.now(),
      acknowledged: false,
      predictive: false,
      distressData: null,
      originalMessage: data.message,
      aiPending: true,
    }
    state.alerts.unshift(immediateAlert)
    io.emit('alert', immediateAlert)

    // Now process with AI (async — may take a few seconds)
    try {
      const distressData = await parseDistressMessage(data.message || 'Distress signal')
      // Update the alert in-place with AI data
      const existingAlert = state.alerts.find(a => a.id === immediateAlertId)
      if (existingAlert) {
        existingAlert.severity = distressData.severity?.toLowerCase() || 'high'
        existingAlert.message = distressData.summary
        existingAlert.distressData = distressData
        existingAlert.aiPending = false
      }
      // Emit updated alert
      io.emit('alert_update', { id: immediateAlertId, distressData, severity: distressData.severity?.toLowerCase() || 'high', message: distressData.summary })
    } catch (err) {
      console.error('[distress_signal] AI parse failed:', err.message)
    }
  })

  // FR31: Alert acknowledgment
  socket.on('acknowledge_alert', (data) => {
    const state = getFleetState()
    const alert = state.alerts.find(a => a.id === data.alertId)
    if (alert) alert.acknowledged = true
    io.emit('alert_acknowledged', { alertId: data.alertId })
  })

  // FR42: Playback request
  socket.on('request_playback', (data) => {
    const fromTs = data.fromTimestamp ?? data.from ?? (Date.now() - 3600000)
    const toTs   = data.toTimestamp   ?? data.to   ?? Date.now()
    const result = getHistory(fromTs, toTs)
    socket.emit('playback_data', result)
  })

  // BR4: AI fleet advisor
  socket.on('request_ai_advice', async () => {
    if (socket.data.role !== 'command') return
    const state = getFleetState()
    try {
      const suggestion = await getFleetAdvisorSuggestion(state.ships, state.zones, state.alerts)
      socket.emit('ai_advice', suggestion)
    } catch (err) {
      console.error('AI advisor error:', err.message)
      // always emit so client/test never hangs waiting
      socket.emit('ai_advice', { suggestions: [{ id: 'err_fallback', type: 'alert', title: 'AI Unavailable', reasoning: err.message, action: 'Retry or check API key', targetShipId: null, priority: 'low' }] })
    }
  })

  // BR2: Ship-to-ship assistance
  socket.on('request_assistance', (data) => {
    // data = { fromShipId, toShipId, assistanceType }
    io.sockets.sockets.forEach((s) => {
      if (s.data.role === 'captain' && s.data.shipId === data.toShipId) {
        s.emit('assistance_request', data)
      }
    })
    io.emit('assistance_broadcast', data)
  })

  socket.on('assistance_response', (data) => {
    io.emit('assistance_response_broadcast', data)
  })

  socket.on('disconnect', () => {
    console.log('[WS] client disconnected:', socket.id)
  })
})

try {
  startSimulator(io)
} catch (err) {
  console.error('[FATAL] startSimulator crashed:', err)
  process.exit(1)
}

// Weather broadcast every 5 minutes
let weatherOk = true
async function broadcastWeather() {
  try {
    const grid = await getWeatherGrid()
    weatherOk = true
    io.emit('weather_update', grid)
    io.emit('weather_status', { ok: true, ts: Date.now() })
  } catch (err) {
    weatherOk = false
    console.error('[Weather] broadcast failed:', err.message)
    io.emit('weather_status', { ok: false, error: err.message, ts: Date.now() })
  }
}
broadcastWeather()
setInterval(broadcastWeather, 5 * 60 * 1000)

const PORT = process.env.PORT || 3001
httpServer.listen(PORT, () => {
  console.log(`✅ CRISIS OPS backend running on port ${PORT}`)
})