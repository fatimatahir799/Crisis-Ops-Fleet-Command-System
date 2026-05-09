import { useState, useEffect, useRef, useCallback } from 'react'
import socket from '../socket'

export default function useFleet() {
  const [ships, setShips] = useState([])
  const [zones, setZones] = useState([])
  const [alerts, setAlerts] = useState([])
  const [weatherGrid, setWeatherGrid] = useState([])
  const [pendingDirective, setPendingDirective] = useState(null)
  const [directiveResponse, setDirectiveResponse] = useState(null)
  const [playbackData, setPlaybackData] = useState(null)
  const [interpolatedShips, setInterpolatedShips] = useState([])

  const previousShipsRef = useRef([])
  const currentShipsRef = useRef([])
  const updateTimeRef = useRef(Date.now())
  const UPDATE_INTERVAL = 1000
  const rafRef = useRef(null)

  const lerp = (a, b, t) => a + (b - a) * t

  const interpolate = useCallback(() => {
    const now = Date.now()
    const elapsed = now - updateTimeRef.current
    const t = Math.min(elapsed / UPDATE_INTERVAL, 1)

    const prevMap = {}
    previousShipsRef.current.forEach(s => { prevMap[s.id] = s })

    const result = currentShipsRef.current.map(ship => {
      const p = prevMap[ship.id]
      if (!p) return ship
      return {
        ...ship,
        lat: lerp(p.lat, ship.lat, t),
        lng: lerp(p.lng, ship.lng, t),
      }
    })

    setInterpolatedShips(result)
    rafRef.current = requestAnimationFrame(interpolate)
  }, [])

  useEffect(() => {
    rafRef.current = requestAnimationFrame(interpolate)
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [interpolate])

  useEffect(() => {
    const onFleetUpdate = (data) => {
      previousShipsRef.current = currentShipsRef.current
      currentShipsRef.current = data
      updateTimeRef.current = Date.now()
      setShips(data)
    }

    const onZoneUpdate = (data) => setZones(data)

    const onAlert = (alert) => {
      setAlerts(prev => [alert, ...prev].slice(0, 50))
    }

    const onInitialAlerts = (data) => {
      setAlerts(Array.isArray(data) ? data.slice(0, 50) : [])
    }

    const onAlertAcknowledged = ({ alertId }) => {
      setAlerts(prev =>
        prev.map(a => a.id === alertId ? { ...a, acknowledged: true } : a)
      )
    }

    const onDirectiveResponse = (data) => setDirectiveResponse(data)

    const onWeatherUpdate = (data) => setWeatherGrid(Array.isArray(data) ? data : [])

    const onPlaybackData = (data) => setPlaybackData(data)

    const onIncomingDirective = (data) => setPendingDirective(data)

    socket.on('fleet_update', onFleetUpdate)
    socket.on('zone_update', onZoneUpdate)
    socket.on('alert', onAlert)
    socket.on('initial_alerts', onInitialAlerts)
    socket.on('alert_acknowledged', onAlertAcknowledged)
    socket.on('directive_response', onDirectiveResponse)
    socket.on('weather_update', onWeatherUpdate)
    socket.on('playback_data', onPlaybackData)
    socket.on('incoming_directive', onIncomingDirective)

    return () => {
      socket.off('fleet_update', onFleetUpdate)
      socket.off('zone_update', onZoneUpdate)
      socket.off('alert', onAlert)
      socket.off('initial_alerts', onInitialAlerts)
      socket.off('alert_acknowledged', onAlertAcknowledged)
      socket.off('directive_response', onDirectiveResponse)
      socket.off('weather_update', onWeatherUpdate)
      socket.off('playback_data', onPlaybackData)
      socket.off('incoming_directive', onIncomingDirective)
    }
  }, [])

  return {
    ships,
    interpolatedShips,
    zones,
    alerts,
    weatherGrid,
    pendingDirective,
    directiveResponse,
    playbackData,
  }
}