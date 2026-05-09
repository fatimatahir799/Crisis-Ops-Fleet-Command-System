import express from 'express'
import { createServer } from 'http'
import { Server } from 'socket.io'
import cors from 'cors'
import { config } from 'dotenv'
import { startSimulator, getFleetState, addZone, removeZone, issueDirective } from './simulator.js'
import { parseDistressMessage } from './ai.js'
import { getHistory } from './playback.js'
import { getWeatherGrid } from './weather.js'

config()

const app = express()
const httpServer = createServer(app)

const io = new Server(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
})

app.use(cors({ origin: '*' }))
app.use(express.json())

const pendingDirectives = new Map()

io.on('connection', (socket) => {
  console.log('client connected', socket.id)

  socket.on('join', (data) => {
    socket.data.role   = data.role
    socket.data.shipId = data.shipId ?? null
    const state = getFleetState()
    socket.emit('fleet_update',    state.ships)
    socket.emit('zone_update',     state.zones)
    socket.emit('initial_alerts',  state.alerts)
    console.log(`${socket.id} joined as ${data.role}${data.shipId ? ' / ' + data.shipId : ''}`)
  })

  socket.on('draw_zone', (data) => {
    const zone = { id: Date.now().toString(), ...data }
    addZone(zone)
    io.emit('zone_update', getFleetState().zones)
  })

  socket.on('delete_zone', (data) => {
    removeZone(data.zoneId)
    io.emit('zone_update', getFleetState().zones)
  })

  socket.on('issue_directive', (data) => {
    pendingDirectives.set(data.directive.id, data)
    io.sockets.sockets.forEach((s) => {
      if (s.data.role === 'captain' && s.data.shipId === data.shipId) {
        s.emit('incoming_directive', data.directive)
      }
    })
  })

  socket.on('captain_response', async (data) => {
    let distressData = null

    if (data.response === 'ACCEPT') {
      issueDirective(data.shipId, data.directive)
    } else if (data.response === 'ESCALATE_DISTRESS') {
      distressData = await parseDistressMessage(data.distressMessage)
      const alert = {
        id: `alert_${Date.now()}_distress`,
        shipId: data.shipId,
        type: distressData.issueType,
        severity: 'critical',
        message: distressData.summary,
        timestamp: Date.now(),
        acknowledged: false,
        distressData
      }
      getFleetState().alerts.push(alert)
      io.emit('alert', alert)
    }

    io.emit('directive_response', { ...data, distressData })
  })

  socket.on('acknowledge_alert', (data) => {
    const alert = getFleetState().alerts.find(a => a.id === data.alertId)
    if (alert) alert.acknowledged = true
    io.emit('alert_acknowledged', { alertId: data.alertId })
  })

  socket.on('request_playback', (data) => {
    const result = getHistory(data.fromTimestamp, data.toTimestamp)
    socket.emit('playback_data', result)
  })

  socket.on('disconnect', () => {
    console.log('client disconnected', socket.id)
  })
})

startSimulator(io)

// Emit weather grid every 5 minutes
async function broadcastWeather() {
  try {
    const grid = await getWeatherGrid()
    io.emit('weather_update', grid)
  } catch (err) {
    console.error('Weather broadcast failed:', err.message)
  }
}
broadcastWeather()
setInterval(broadcastWeather, 5 * 60 * 1000)

const PORT = process.env.PORT || 3001
httpServer.listen(PORT, () => {
  console.log(`CRISIS OPS backend running on port ${PORT}`)
})
