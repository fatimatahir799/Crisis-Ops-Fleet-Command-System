import { useState, useEffect, useRef, useCallback } from 'react'
import socket from '../socket'

export default function useFleet() {
  const [ships, setShips]                       = useState([])
  const [zones, setZones]                       = useState([])
  const [alerts, setAlerts]                     = useState([])
  const [weatherGrid, setWeatherGrid]           = useState([])
  const [weatherOk, setWeatherOk]               = useState(true)
  const [pendingDirective, setPendingDirective] = useState(null)
  const [directiveResponse, setDirectiveResponse] = useState(null)
  const [playbackData, setPlaybackData]         = useState(null)
  const [interpolatedShips, setInterpolatedShips] = useState([])
  const [aiAdvice, setAiAdvice]                 = useState(null)
  const [assistanceRequest, setAssistanceRequest] = useState(null)

  const prevShipsRef    = useRef([])
  const curShipsRef     = useRef([])
  const updateTimeRef   = useRef(Date.now())
  const rafRef          = useRef(null)
  const UPDATE_INTERVAL = 1000

  const lerp = (a, b, t) => a + (b - a) * t

  // Smooth interpolation between server ticks (runs at 60fps)
  const interpolate = useCallback(() => {
    const elapsed = Date.now() - updateTimeRef.current
    const t = Math.min(elapsed / UPDATE_INTERVAL, 1)

    const prevMap = {}
    prevShipsRef.current.forEach(s => { prevMap[s.id] = s })

    const result = curShipsRef.current.map(ship => {
      const p = prevMap[ship.id]
      if (!p || ship.status === 'arrived' || ship.status === 'stopped' || ship.status === 'out_of_fuel') return ship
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
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current) }
  }, [interpolate])

  useEffect(() => {
    function normalize(s) {
      return { ...s, id: s.id || s.shipId, shipId: s.shipId || s.id }
    }

    const onFleetUpdate = (data) => {
      const norm = data.map(normalize)
      prevShipsRef.current  = curShipsRef.current.length > 0 ? curShipsRef.current : norm
      curShipsRef.current   = norm
      updateTimeRef.current = Date.now()
      setShips(norm)
    }

    const onZoneUpdate    = (data) => setZones(data)
    const onAlert         = (alert) => setAlerts(prev => [alert, ...prev].slice(0, 200))
    const onInitAlerts    = (data) => setAlerts(Array.isArray(data) ? data.slice(0, 200) : [])
    const onAlertAck      = ({ alertId }) =>
      setAlerts(prev => prev.map(a => a.id === alertId ? { ...a, acknowledged: true } : a))
    const onAlertUpdate   = ({ id, ...updates }) =>
      setAlerts(prev => prev.map(a => a.id === id ? { ...a, ...updates, aiPending: false } : a))
    const onDirResponse   = (data) => setDirectiveResponse(data)
    const onWeatherUpd    = (data) => setWeatherGrid(Array.isArray(data) ? data : [])
    const onWeatherStat   = (data) => setWeatherOk(data.ok)
    const onPlayback      = (data) => setPlaybackData(data)
    const onIncomingDir   = (data) => setPendingDirective(data)
    const onAiAdvice      = (data) => setAiAdvice(data)
    const onAssistReq     = (data) => setAssistanceRequest(data)

    socket.on('fleet_update',        onFleetUpdate)
    socket.on('zone_update',         onZoneUpdate)
    socket.on('alert',               onAlert)
    socket.on('initial_alerts',      onInitAlerts)
    socket.on('alert_acknowledged',  onAlertAck)
    socket.on('alert_update',         onAlertUpdate)
    socket.on('directive_response',  onDirResponse)
    socket.on('weather_update',      onWeatherUpd)
    socket.on('weather_status',      onWeatherStat)
    socket.on('playback_data',       onPlayback)
    socket.on('incoming_directive',  onIncomingDir)
    socket.on('ai_advice',           onAiAdvice)
    socket.on('assistance_request',  onAssistReq)

    return () => {
      socket.off('fleet_update',       onFleetUpdate)
      socket.off('zone_update',        onZoneUpdate)
      socket.off('alert',              onAlert)
      socket.off('initial_alerts',     onInitAlerts)
      socket.off('alert_acknowledged', onAlertAck)
      socket.off('alert_update',         onAlertUpdate)
      socket.off('directive_response', onDirResponse)
      socket.off('weather_update',     onWeatherUpd)
      socket.off('weather_status',     onWeatherStat)
      socket.off('playback_data',      onPlayback)
      socket.off('incoming_directive', onIncomingDir)
      socket.off('ai_advice',          onAiAdvice)
      socket.off('assistance_request', onAssistReq)
    }
  }, [])

  return {
    ships,
    interpolatedShips,
    zones,
    alerts,
    weatherGrid,
    weatherOk,
    pendingDirective,
    directiveResponse,
    playbackData,
    aiAdvice,
    assistanceRequest,
  }
}