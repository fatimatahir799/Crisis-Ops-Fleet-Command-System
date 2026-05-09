import { useState, useRef } from 'react'
import socket from '../socket'

function formatDateTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  return d.toLocaleString('en-US', {
    hour12: false,
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function PlaybackBar({ isPlayback, setIsPlayback }) {
  const [speed, setSpeed] = useState(1)
  const [playing, setPlaying] = useState(false)
  const startRef = useRef(Date.now() - 24 * 60 * 60 * 1000)
  const nowRef = useRef(Date.now())
  const [sliderValue, setSliderValue] = useState(nowRef.current)

  const handleScrub = (e) => {
    const ts = parseInt(e.target.value)
    setSliderValue(ts)
    setIsPlayback(true)
    socket.emit('request_playback', {
      from: ts - 5 * 60 * 1000,
      to: ts + 5 * 60 * 1000,
      speed,
    })
  }

  const handleLive = () => {
    setIsPlayback(false)
    setPlaying(false)
    setSliderValue(nowRef.current)
  }

  const togglePlay = () => {
    setPlaying(v => !v)
    if (!playing) {
      setIsPlayback(true)
      socket.emit('request_playback', {
        from: sliderValue - 5 * 60 * 1000,
        to: sliderValue + 5 * 60 * 1000,
        speed,
      })
    }
  }

  return (
    <div
      className="flex items-center gap-3 px-4"
      style={{
        height: '60px',
        backgroundColor: '#0d1526',
        borderTop: '1px solid #f59e0b',
        flexShrink: 0,
      }}
    >
      {/* Live indicator */}
      <button
        onClick={handleLive}
        className="flex items-center gap-1.5 flex-shrink-0 text-xs font-bold tracking-widest uppercase transition-colors"
        style={{ color: isPlayback ? '#6b7280' : '#22c55e' }}
      >
        <span
          className="inline-block w-2 h-2 rounded-full flex-shrink-0"
          style={{
            backgroundColor: isPlayback ? '#6b7280' : '#22c55e',
            boxShadow: isPlayback ? 'none' : '0 0 6px #22c55e',
          }}
        />
        LIVE
      </button>

      {/* Play/Pause */}
      <button
        onClick={togglePlay}
        className="flex-shrink-0 text-white hover:text-amber-400 transition-colors"
        style={{ fontSize: '16px', lineHeight: 1 }}
        title={playing ? 'Pause' : 'Play'}
      >
        {playing ? '⏸' : '▶'}
      </button>

      {/* Slider */}
      <div className="flex-1 flex flex-col gap-0.5 min-w-0">
        <div className="text-xs text-slate-400 text-center truncate">
          {isPlayback ? formatDateTime(sliderValue) : 'LIVE'}
        </div>
        <input
          type="range"
          min={startRef.current}
          max={nowRef.current}
          step={30000}
          value={sliderValue}
          onChange={handleScrub}
          className="w-full"
          style={{ accentColor: '#f59e0b', cursor: 'pointer' }}
        />
      </div>

      {/* Speed buttons */}
      <div className="flex items-center gap-1 flex-shrink-0">
        {[1, 2, 4].map(s => (
          <button
            key={s}
            onClick={() => setSpeed(s)}
            className="px-2 py-1 text-xs font-bold tracking-wide border transition-colors"
            style={{
              backgroundColor: speed === s ? '#f59e0b' : 'transparent',
              color: speed === s ? '#0a0f1e' : '#f59e0b',
              borderColor: '#f59e0b',
            }}
          >
            {s}x
          </button>
        ))}
      </div>
    </div>
  )
}