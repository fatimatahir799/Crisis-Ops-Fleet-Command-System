import { useState, useRef, useEffect, useCallback } from 'react'
import socket from '../socket'

function fmt(ts) {
  if (!ts) return ''
  return new Date(ts).toLocaleString('en-US', {
    hour12: false, month: 'short', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  })
}

export default function PlaybackBar({ isPlayback, setIsPlayback, playbackData, onPlaybackShipsChange }) {
  const [speed, setSpeed]     = useState(1)
  const [playing, setPlaying] = useState(false)
  const [slider, setSlider]   = useState(0)
  const [range, setRange]     = useState({ min: 0, max: 0 })

  const playRef     = useRef(null)
  const sliderRef   = useRef(0)
  const rangeRef    = useRef({ min: 0, max: 0 })
  const snapshots   = playbackData?.snapshots || []
  const events      = playbackData?.events || []

  // Keep refs in sync
  useEffect(() => { sliderRef.current = slider }, [slider])
  useEffect(() => { rangeRef.current = range }, [range])

  // When playbackData arrives, set the range and position slider at most recent snapshot
  useEffect(() => {
    if (!playbackData) return
    const snaps = playbackData.snapshots || []
    if (snaps.length === 0) return
    const minTs = snaps[0].timestamp
    const maxTs = snaps[snaps.length - 1].timestamp
    setRange({ min: minTs, max: maxTs })
    setSlider(maxTs)
    sliderRef.current = maxTs
  }, [playbackData])

  // Interpolate ship positions from snapshots at a given timestamp
  const getShipsAtTime = useCallback((ts) => {
    const snaps = playbackData?.snapshots
    if (!snaps || snaps.length === 0) return []

    // Find the two snapshots surrounding ts
    let before = null, after = null
    for (let i = 0; i < snaps.length; i++) {
      if (snaps[i].timestamp <= ts) before = snaps[i]
      if (snaps[i].timestamp >= ts && !after) after = snaps[i]
    }

    if (!before && !after) return []
    if (!before) return after.fleet || []
    if (!after || before === after) return before.fleet || []

    // Interpolate positions
    const t = (ts - before.timestamp) / (after.timestamp - before.timestamp)
    const afterMap = {}
    ;(after.fleet || []).forEach(s => { afterMap[s.id] = s })

    return (before.fleet || []).map(s => {
      const a = afterMap[s.id]
      if (!a) return s
      return {
        ...s,
        lat: s.lat + (a.lat - s.lat) * t,
        lng: s.lng + (a.lng - s.lng) * t,
        heading: s.heading,
        fuelPct: s.fuelPct + (a.fuelPct - s.fuelPct) * t,
      }
    })
  }, [playbackData])

  // When slider changes in playback mode, emit ship positions
  useEffect(() => {
    if (!isPlayback) return
    const ships = getShipsAtTime(slider)
    if (onPlaybackShipsChange) onPlaybackShipsChange(ships)
  }, [slider, isPlayback, getShipsAtTime, onPlaybackShipsChange])

  // Play animation
  useEffect(() => {
    if (!playing || !isPlayback) {
      clearInterval(playRef.current)
      return
    }
    playRef.current = setInterval(() => {
      setSlider(prev => {
        const next = prev + 30000 * speed
        if (next >= rangeRef.current.max) {
          setPlaying(false)
          return rangeRef.current.max
        }
        return next
      })
    }, 1000)
    return () => clearInterval(playRef.current)
  }, [playing, isPlayback, speed])

  const scrub = (e) => {
    const ts = parseInt(e.target.value)
    setSlider(ts)
    setIsPlayback(true)
    setPlaying(false)
    clearInterval(playRef.current)
    // Request playback data around this timestamp if not already loaded
    socket.emit('request_playback', {
      fromTimestamp: Date.now() - 3600000,
      toTimestamp: Date.now(),
    })
  }

  const goLive = () => {
    setIsPlayback(false)
    setPlaying(false)
    clearInterval(playRef.current)
    if (onPlaybackShipsChange) onPlaybackShipsChange([])
  }

  const togglePlay = () => {
    if (playing) {
      setPlaying(false)
    } else {
      // Request all history before playing
      setIsPlayback(true)
      socket.emit('request_playback', {
        fromTimestamp: Date.now() - 3600000,
        toTimestamp: Date.now(),
      })
      setPlaying(true)
    }
  }

  const rangeSpan = range.max - range.min || 1

  const eventTypeColor = {
    geofence_breach: '#ef4444', proximity_warning: '#f97316',
    distress: '#dc2626', zone_created: '#f59e0b',
    out_of_fuel: '#6b7280', arrived: '#22c55e',
  }

  const hasData = snapshots.length > 0

  return (
    <div className="flex-shrink-0 border-t border-slate-700" style={{ backgroundColor: '#0d1526' }}>

      {/* Event markers row */}
      {events.length > 0 && (
        <div className="relative h-4 mx-4 mt-2" style={{ borderBottom: '1px solid #1e293b' }}>
          {events.slice(-80).map((evt, i) => {
            if (!hasData) return null
            const pct = ((evt.timestamp - range.min) / rangeSpan) * 100
            if (pct < 0 || pct > 100) return null
            const col = eventTypeColor[evt.type] || '#64748b'
            return (
              <div key={i}
                   title={`${evt.type} @ ${fmt(evt.timestamp)}`}
                   onClick={() => {
                     setSlider(evt.timestamp)
                     setIsPlayback(true)
                     setPlaying(false)
                   }}
                   style={{
                     position: 'absolute', left: `${pct}%`, top: 0,
                     width: 2, height: '100%', backgroundColor: col,
                     cursor: 'pointer', transform: 'translateX(-50%)'
                   }} />
            )
          })}
        </div>
      )}

      {/* Controls row */}
      <div className="flex items-center gap-3 px-4 py-2" style={{ height: '52px' }}>
        {/* LIVE indicator */}
        <button onClick={goLive}
                className="flex items-center gap-1.5 flex-shrink-0 text-xs font-bold tracking-widest uppercase transition-colors"
                style={{ color: isPlayback ? '#6b7280' : '#22c55e' }}>
          <span className="w-2 h-2 rounded-full"
                style={{ backgroundColor: isPlayback ? '#6b7280' : '#22c55e',
                         boxShadow: isPlayback ? 'none' : '0 0 6px #22c55e' }} />
          LIVE
        </button>

        {/* Play/Pause */}
        <button onClick={togglePlay}
                className="flex-shrink-0 w-7 h-7 flex items-center justify-center rounded transition-colors"
                style={{
                  backgroundColor: playing ? '#f59e0b' : '#1e293b',
                  color: playing ? '#0a0f1e' : 'white',
                  fontSize: '14px',
                }}>
          {playing ? '⏸' : '▶'}
        </button>

        {/* Slider + time display */}
        <div className="flex-1 flex flex-col gap-0.5 min-w-0">
          <div className="text-xs text-center font-mono" style={{ color: '#64748b' }}>
            {isPlayback
              ? `⏪ ${fmt(slider)}`
              : `● LIVE — ${snapshots.length} snapshots stored`}
          </div>
          <input
            type="range"
            min={range.min || 0}
            max={range.max || Date.now()}
            step={30000}
            value={slider || range.max || 0}
            onChange={scrub}
            disabled={!hasData && !isPlayback}
            className="w-full"
            style={{ accentColor: '#f59e0b', cursor: hasData ? 'pointer' : 'not-allowed' }}
          />
        </div>

        {/* Speed controls */}
        <div className="flex items-center gap-1 flex-shrink-0">
          {[1, 2, 4].map(s => (
            <button key={s} onClick={() => setSpeed(s)}
                    className="px-2 py-0.5 text-xs font-bold border transition-colors"
                    style={{
                      backgroundColor: speed === s ? '#f59e0b' : 'transparent',
                      color: speed === s ? '#0a0f1e' : '#f59e0b',
                      borderColor: '#f59e0b'
                    }}>
              {s}×
            </button>
          ))}
        </div>

        {/* Load history button */}
        <button
          onClick={() => {
            socket.emit('request_playback', {
              fromTimestamp: Date.now() - 3600000,
              toTimestamp: Date.now(),
            })
            setIsPlayback(true)
          }}
          className="flex-shrink-0 px-2 py-1 text-xs font-bold border tracking-widest uppercase transition-colors"
          style={{ borderColor: '#334155', color: '#64748b' }}
          title="Load last hour of history">
          LOAD
        </button>
      </div>
    </div>
  )
}