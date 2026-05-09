import { useRef, useEffect } from 'react'
import socket from '../socket'

const SEVERITY_STYLES = {
  CRITICAL: { border: '#ef4444', pulse: true },
  HIGH: { border: '#ef4444', pulse: false },
  MEDIUM: { border: '#f59e0b', pulse: false },
  LOW: { border: '#6b7280', pulse: false },
}

const ALERT_ICONS = {
  geofence: '⚠️',
  proximity: '🚢',
  distress: '🆘',
}

function formatTime(ts) {
  if (!ts) return ''
  return new Date(ts).toLocaleTimeString('en-US', { hour12: false })
}

function playBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)()
    const beepAt = (t) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.frequency.value = 880
      osc.type = 'sine'
      gain.gain.setValueAtTime(0.25, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1)
      osc.start(t)
      osc.stop(t + 0.11)
    }
    const now = ctx.currentTime
    beepAt(now)
    beepAt(now + 0.15)
    beepAt(now + 0.30)
  } catch {
    // AudioContext not available
  }
}

export default function AlertPanel({ alerts }) {
  const prevIdsRef = useRef(new Set())
  const ackedRef = useRef(new Set())

  useEffect(() => {
    const prevIds = prevIdsRef.current
    const newAlerts = alerts.filter(a => !prevIds.has(a.id))
    if (newAlerts.some(a => a.severity === 'CRITICAL' || a.severity === 'HIGH')) {
      playBeep()
    }
    prevIdsRef.current = new Set(alerts.map(a => a.id))
  }, [alerts])

  const handleAck = (alertId) => {
    ackedRef.current.add(alertId)
    socket.emit('acknowledge_alert', { alertId })
  }

  return (
    <div
      className="h-full flex flex-col border-r border-slate-800"
      style={{ backgroundColor: '#0d1526' }}
    >
      <div className="px-4 py-3 border-b border-slate-800 flex items-center gap-3 flex-shrink-0">
        <span className="text-white font-bold tracking-widest text-sm uppercase">ALERTS</span>
        <span
          className="text-xs font-bold px-2 py-0.5 rounded-full min-w-[20px] text-center"
          style={{ backgroundColor: alerts.length > 0 ? '#ef4444' : '#374151', color: 'white' }}
        >
          {alerts.length}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {alerts.length === 0 && (
          <div className="text-slate-600 text-xs text-center py-10 tracking-widest uppercase">
            No Active Alerts
          </div>
        )}

        {alerts.map(alert => {
          const sev = SEVERITY_STYLES[alert.severity] || SEVERITY_STYLES.LOW
          const icon = ALERT_ICONS[alert.type] || '⚠️'
          const isAcked = alert.acknowledged || ackedRef.current.has(alert.id)

          return (
            <div
              key={alert.id}
              className={sev.pulse ? 'alert-pulse' : ''}
              style={{
                backgroundColor: '#080d1a',
                border: `1px solid ${sev.border}`,
                borderLeft: `3px solid ${sev.border}`,
                padding: '8px 10px',
              }}
            >
              <div className="flex items-start justify-between gap-1 mb-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-sm leading-none flex-shrink-0">{icon}</span>
                  <span
                    className="text-xs font-bold tracking-wider truncate"
                    style={{ color: sev.border }}
                  >
                    {alert.type?.toUpperCase() || 'ALERT'}
                  </span>
                </div>
                {!isAcked && (
                  <button
                    onClick={() => handleAck(alert.id)}
                    className="flex-shrink-0 text-slate-400 hover:text-white border border-slate-600 hover:border-slate-400 transition-colors px-1.5 py-0.5"
                    style={{ fontSize: '10px', lineHeight: '1.2' }}
                  >
                    ACK
                  </button>
                )}
              </div>

              {alert.shipId && (
                <div className="text-xs text-slate-300 font-medium mb-0.5">{alert.shipId}</div>
              )}
              {alert.message && (
                <div className="text-xs text-slate-400 leading-tight">{alert.message}</div>
              )}
              <div className="text-xs text-slate-600 mt-1">{formatTime(alert.timestamp)}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}