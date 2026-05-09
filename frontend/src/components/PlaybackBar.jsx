import { useState, useRef, useEffect } from 'react'
import socket from '../socket'

function fmt(ts) {
  if (!ts) return ''
  return new Date(ts).toLocaleString('en-US', { hour12: false, month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export default function PlaybackBar({ isPlayback, setIsPlayback, playbackData }) {
  const [speed, setSpeed]     = useState(1)
  const [playing, setPlaying] = useState(false)
  const nowRef    = useRef(Date.now())
  const startRef  = useRef(Date.now() - 3600000)
  const [slider, setSlider]   = useState(nowRef.current)
  const playRef   = useRef(null)

  useEffect(() => {
    if (!playing || !isPlayback) return
    playRef.current = setInterval(() => {
      setSlider(prev => {
        const next = prev + 30000 * speed
        if (next >= nowRef.current) { setPlaying(false); return nowRef.current }
        return next
      })
    }, 1000)
    return () => clearInterval(playRef.current)
  }, [playing, isPlayback, speed])

  const scrub = (e) => {
    const ts = parseInt(e.target.value)
    setSlider(ts)
    setIsPlayback(true)
    socket.emit('request_playback', { fromTimestamp: ts - 300000, toTimestamp: ts + 300000 })
  }

  const goLive = () => {
    setIsPlayback(false); setPlaying(false)
    clearInterval(playRef.current)
    nowRef.current = Date.now()
    setSlider(nowRef.current)
  }

  const togglePlay = () => {
    if (playing) { setPlaying(false) } else {
      setIsPlayback(true); setPlaying(true)
      socket.emit('request_playback', { fromTimestamp: startRef.current, toTimestamp: nowRef.current })
    }
  }

  // FR43: Event markers on timeline
  const events = playbackData?.events || []
  const snapshots = playbackData?.snapshots || []
  const range = nowRef.current - startRef.current

  const eventTypeColor = {
    geofence_breach: '#ef4444', proximity_warning: '#f97316',
    distress: '#dc2626', zone_created: '#f59e0b',
    out_of_fuel: '#6b7280', arrived: '#22c55e',
  }

  return (
    <div className="flex-shrink-0 border-t border-slate-700" style={{ backgroundColor: '#0d1526' }}>

      {/* Event markers row */}
      {events.length > 0 && (
        <div className="relative h-4 mx-4 mt-2" style={{ borderBottom: '1px solid #1e293b' }}>
          {events.slice(-50).map((evt, i) => {
            const pct = ((evt.timestamp - startRef.current) / range) * 100
            if (pct < 0 || pct > 100) return null
            const col = eventTypeColor[evt.type] || '#64748b'
            return (
              <div key={i} title={`${evt.type} @ ${fmt(evt.timestamp)}`}
                   onClick={() => { setSlider(evt.timestamp); setIsPlayback(true); socket.emit('request_playback', { fromTimestamp: evt.timestamp - 60000, toTimestamp: evt.timestamp + 60000 }) }}
                   style={{ position: 'absolute', left: `${pct}%`, top: 0, width: 2, height: '100%', backgroundColor: col, cursor: 'pointer', transform: 'translateX(-50%)' }} />
            )
          })}
        </div>
      )}

      {/* Controls row */}
      <div className="flex items-center gap-3 px-4 py-2" style={{ height: '52px' }}>
        <button onClick={goLive} className="flex items-center gap-1.5 flex-shrink-0 text-xs font-bold tracking-widest uppercase"
                style={{ color: isPlayback ? '#6b7280' : '#22c55e' }}>
          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: isPlayback ? '#6b7280' : '#22c55e', boxShadow: isPlayback ? 'none' : '0 0 6px #22c55e' }} />
          LIVE
        </button>

        <button onClick={togglePlay} style={{ fontSize: '16px', color: 'white', flexShrink: 0 }}>
          {playing ? '⏸' : '▶'}
        </button>

        <div className="flex-1 flex flex-col gap-0.5 min-w-0">
          <div className="text-xs text-center font-mono" style={{ color: '#64748b' }}>
            {isPlayback ? fmt(slider) : '● LIVE — ' + snapshots.length + ' snapshots stored'}
          </div>
          <input type="range" min={startRef.current} max={nowRef.current} step={30000}
                 value={slider} onChange={scrub}
                 className="w-full" style={{ accentColor: '#f59e0b', cursor: 'pointer' }} />
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          {[1, 2, 4].map(s => (
            <button key={s} onClick={() => setSpeed(s)}
                    className="px-2 py-0.5 text-xs font-bold border"
                    style={{ backgroundColor: speed === s ? '#f59e0b' : 'transparent', color: speed === s ? '#0a0f1e' : '#f59e0b', borderColor: '#f59e0b' }}>
              {s}×
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}