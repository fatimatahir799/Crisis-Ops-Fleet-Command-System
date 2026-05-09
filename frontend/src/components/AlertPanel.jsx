import { useRef, useEffect, useState } from 'react'
import socket from '../socket'

const SEV = {
  critical: { border: '#ef4444', bg: '#ef444420', label: '#ef4444' },
  high:     { border: '#f97316', bg: '#f9731620', label: '#f97316' },
  medium:   { border: '#f59e0b', bg: '#f59e0b20', label: '#f59e0b' },
  low:      { border: '#6b7280', bg: '#6b728020', label: '#6b7280' },
}

const ICONS = {
  geofence: '🔴', proximity: '🚢', distress: '🆘',
  fuel: '⛽', navigation: '🧭', collision: '💥',
}

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)()
    ;[0, 0.15, 0.30].forEach(delay => {
      const osc = ctx.createOscillator(), gain = ctx.createGain()
      osc.connect(gain); gain.connect(ctx.destination)
      osc.frequency.value = 880; osc.type = 'sine'
      const t = ctx.currentTime + delay
      gain.gain.setValueAtTime(0.25, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1)
      osc.start(t); osc.stop(t + 0.11)
    })
  } catch {}
}

function formatTime(ts) {
  return ts ? new Date(ts).toLocaleTimeString('en-US', { hour12: false }) : ''
}

export default function AlertPanel({ alerts, role }) {
  const prevIds = useRef(new Set())
  const [localAcked, setLocalAcked] = useState(new Set())
  const [filter, setFilter] = useState('all')

  useEffect(() => {
    const newAlerts = alerts.filter(a => !prevIds.current.has(a.id))
    if (newAlerts.some(a => a.severity === 'critical' || a.severity === 'high')) beep()
    prevIds.current = new Set(alerts.map(a => a.id))
  }, [alerts])

  const handleAck = (id) => {
    setLocalAcked(prev => new Set([...prev, id]))
    socket.emit('acknowledge_alert', { alertId: id })
  }

  const filtered = filter === 'all' ? alerts
    : filter === 'unacked' ? alerts.filter(a => !a.acknowledged && !localAcked.has(a.id))
    : alerts.filter(a => a.type === filter)

  const unacked = alerts.filter(a => !a.acknowledged && !localAcked.has(a.id)).length

  return (
    <div className="h-full flex flex-col border-r border-slate-800" style={{ backgroundColor: '#0d1526' }}>

      {/* Header */}
      <div className="px-3 py-2 border-b border-slate-800 flex-shrink-0">
        <div className="flex items-center gap-2 mb-2">
          <span className="text-white font-bold tracking-widest text-xs uppercase">ALERTS</span>
          {unacked > 0 && (
            <span className="text-xs font-bold px-2 py-0.5 rounded-full animate-pulse"
                  style={{ backgroundColor: '#ef4444', color: 'white' }}>
              {unacked}
            </span>
          )}
        </div>
        {/* Filter buttons */}
        <div className="flex gap-1 flex-wrap">
          {['all', 'unacked', 'geofence', 'proximity', 'distress', 'fuel'].map(f => (
            <button key={f} onClick={() => setFilter(f)}
                    className="text-xs px-2 py-0.5 border transition-colors"
                    style={{
                      backgroundColor: filter === f ? '#f59e0b' : 'transparent',
                      color: filter === f ? '#0a0f1e' : '#9ca3af',
                      borderColor: filter === f ? '#f59e0b' : '#374151',
                    }}>
              {f.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Alert list */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {filtered.length === 0 && (
          <div className="text-slate-600 text-xs text-center py-8 tracking-widest uppercase">
            No alerts
          </div>
        )}

        {filtered.map(alert => {
          const sevKey = alert.severity?.toLowerCase() || 'low'
          const s = SEV[sevKey] || SEV.low
          const icon = ICONS[alert.type] || '⚠️'
          const isAcked = alert.acknowledged || localAcked.has(alert.id)

          return (
            <div key={alert.id} style={{
              backgroundColor: s.bg,
              border: `1px solid ${s.border}`,
              borderLeft: `3px solid ${s.border}`,
              padding: '7px 9px',
              opacity: isAcked ? 0.55 : 1,
            }}>
              <div className="flex items-start justify-between gap-1 mb-1">
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-sm flex-shrink-0">{icon}</span>
                  <span className="text-xs font-bold tracking-wider" style={{ color: s.label }}>
                    {alert.predictive ? '🔮 ' : ''}{alert.type?.toUpperCase()}
                  </span>
                  <span className="text-xs" style={{ color: s.label, opacity: 0.75 }}>
                    {alert.severity?.toUpperCase()}
                  </span>
                </div>
                {!isAcked && role === 'command' && (
                  <button onClick={() => handleAck(alert.id)}
                          className="flex-shrink-0 border px-1.5 py-0.5 text-slate-400 hover:text-white hover:border-slate-400 transition-colors"
                          style={{ fontSize: '9px', borderColor: '#4b5563' }}>
                    ACK
                  </button>
                )}
              </div>

              {alert.shipId && (
                <div className="text-xs font-bold font-mono mb-0.5" style={{ color: '#cbd5e1' }}>
                  {alert.shipId}
                </div>
              )}
              <div className="text-xs leading-tight" style={{ color: '#94a3b8' }}>{alert.message}</div>

              {/* AI pending indicator */}
              {alert.aiPending && (
                <div className="mt-1 text-xs italic" style={{ color: '#7c3aed' }}>
                  ⏳ AI analyzing message...
                </div>
              )}

              {/* FR35: Show distress structured data */}
              {alert.distressData && (
                <div className="mt-2 p-2 rounded text-xs space-y-0.5"
                     style={{ backgroundColor: '#0a0f1e', border: '1px solid #374151' }}>
                  <div><span style={{ color: '#f59e0b' }}>Type:</span> <span style={{ color: '#e2e8f0' }}>{alert.distressData.issueType}</span></div>
                  <div><span style={{ color: '#f59e0b' }}>Need:</span> <span style={{ color: '#e2e8f0' }}>{alert.distressData.immediateNeed}</span></div>
                  <div><span style={{ color: '#f59e0b' }}>Action:</span> <span style={{ color: '#e2e8f0' }}>{alert.distressData.recommendedAction}</span></div>
                  {alert.distressData.injuryCount != null && (
                    <div><span style={{ color: '#f59e0b' }}>Injuries:</span> <span style={{ color: '#fca5a5' }}>{alert.distressData.injuryCount}</span></div>
                  )}
                  {alert.distressData.damageEstimate && (
                    <div><span style={{ color: '#f59e0b' }}>Damage:</span> <span style={{ color: '#e2e8f0' }}>{alert.distressData.damageEstimate}</span></div>
                  )}
                  {alert.originalMessage && (
                    <div className="mt-1 pt-1 border-t border-slate-700">
                      <span style={{ color: '#64748b' }}>Original: </span>
                      <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>"{alert.originalMessage}"</span>
                    </div>
                  )}
                </div>
              )}

              <div className="text-xs mt-1" style={{ color: '#475569' }}>{formatTime(alert.timestamp)}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}