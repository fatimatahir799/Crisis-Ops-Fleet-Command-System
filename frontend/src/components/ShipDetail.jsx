import { useState } from 'react'
import socket from '../socket'

const STATUS_COLORS = {
  normal: '#00ffff',
  rerouting: '#f59e0b',
  distressed: '#ef4444',
  stopped: '#6b7280',
  arrived: '#22c55e',
  out_of_fuel: '#dc2626',
}

const STATUS_LABELS = {
  normal: 'NORMAL',
  rerouting: 'REROUTING',
  distressed: 'DISTRESSED',
  stopped: 'STOPPED',
  arrived: 'ARRIVED',
  out_of_fuel: 'OUT OF FUEL',
}

const PORTS = [
  { name: 'Bandar Abbas', lat: 27.1832, lng: 56.2666 },
  { name: 'Dubai', lat: 25.2697, lng: 55.3094 },
  { name: 'Muscat', lat: 23.5880, lng: 58.3829 },
  { name: 'Dammam', lat: 26.4207, lng: 50.0888 },
  { name: 'Kuwait City', lat: 29.3759, lng: 47.9774 },
]

function headingToCardinal(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  const idx = Math.round(((deg % 360) + 360) % 360 / 45) % 8
  return dirs[idx]
}

function getFuelColor(pct) {
  if (pct > 50) return '#22c55e'
  if (pct > 20) return '#f59e0b'
  return '#ef4444'
}

const Row = ({ label, value }) => (
  <div className="flex justify-between items-center py-1">
    <span className="text-xs tracking-widest font-medium" style={{ color: '#f59e0b' }}>{label}</span>
    <span className="text-slate-200 text-sm">{value}</span>
  </div>
)

export default function ShipDetail({ ship, role, pendingDirective, directiveResponse }) {
  const [showDirective, setShowDirective] = useState(false)
  const [directiveType, setDirectiveType] = useState('REROUTE')
  const [selectedPort, setSelectedPort] = useState(PORTS[0].name)
  const [divertLat, setDivertLat] = useState('')
  const [divertLng, setDivertLng] = useState('')
  const [showEscalate, setShowEscalate] = useState(false)
  const [escalateText, setEscalateText] = useState('')

  const statusColor = STATUS_COLORS[ship.status] || '#00ffff'
  const statusLabel = STATUS_LABELS[ship.status] || (ship.status || '').toUpperCase()
  const fuelPct = ship.fuel ?? 100
  const heading = ship.heading ?? 0
  const speed = ship.speed

  const sendDirective = () => {
    let params = {}
    if (directiveType === 'REROUTE') {
      const port = PORTS.find(p => p.name === selectedPort)
      params = { port: selectedPort, lat: port.lat, lng: port.lng }
    } else if (directiveType === 'DIVERT') {
      params = { lat: parseFloat(divertLat), lng: parseFloat(divertLng) }
    }
    socket.emit('issue_directive', {
      directiveId: Date.now(),
      shipId: ship.id,
      type: directiveType,
      params,
    })
    setShowDirective(false)
  }

  const handleCaptainResponse = (action, reason) => {
    socket.emit('captain_response', {
      directiveId: pendingDirective?.directiveId,
      shipId: ship.id,
      action,
      reason: reason || undefined,
    })
    setShowEscalate(false)
  }

  const selectStyle = {
    backgroundColor: '#0a0f1e',
    borderColor: '#334155',
    color: 'white',
    width: '100%',
    padding: '8px 12px',
    fontSize: '13px',
    outline: 'none',
    border: '1px solid #334155',
  }

  return (
    <div
      className="h-full flex flex-col overflow-y-auto border-l border-slate-800"
      style={{ backgroundColor: '#0d1526' }}
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
        <h2 className="text-white font-bold text-base tracking-wide truncate">
          {ship.name || ship.id}
        </h2>
        <span
          className="text-xs font-bold px-2 py-0.5 tracking-widest flex-shrink-0"
          style={{
            backgroundColor: statusColor + '22',
            color: statusColor,
            border: `1px solid ${statusColor}`,
          }}
        >
          {statusLabel}
        </span>
      </div>

      {/* Fuel */}
      <div className="px-4 py-3 border-b border-slate-800">
        <div className="flex justify-between mb-1.5">
          <span className="text-xs tracking-widest font-medium" style={{ color: '#f59e0b' }}>FUEL</span>
          <span className="text-white text-xs font-bold">{Math.round(fuelPct)}%</span>
        </div>
        <div className="w-full h-2 bg-slate-700 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{ width: `${Math.max(0, Math.min(100, fuelPct))}%`, backgroundColor: getFuelColor(fuelPct) }}
          />
        </div>
      </div>

      {/* Data rows */}
      <div className="px-4 py-3 border-b border-slate-800">
        <Row label="CARGO" value={ship.cargo ?? '—'} />
        <Row label="SPEED" value={speed != null ? `${Number(speed).toFixed(1)} kn` : '—'} />
        <Row
          label="HEADING"
          value={`${Math.round(heading)}° ${headingToCardinal(heading)}`}
        />
        <Row label="DESTINATION" value={ship.destination ?? '—'} />
      </div>

      {/* Directive response (for Command) */}
      {directiveResponse && directiveResponse.shipId === ship.id && (
        <div className="px-4 py-3 border-b border-slate-800">
          <div className="text-xs tracking-widest mb-1" style={{ color: '#f59e0b' }}>LAST RESPONSE</div>
          <div
            className="text-sm font-bold"
            style={{ color: directiveResponse.action === 'ACCEPT' ? '#22c55e' : '#ef4444' }}
          >
            {directiveResponse.action}
          </div>
          {directiveResponse.reason && (
            <div className="text-xs text-slate-400 mt-1 leading-relaxed">{directiveResponse.reason}</div>
          )}
        </div>
      )}

      {/* Command: Issue Directive */}
      {role === 'command' && (
        <div className="px-4 py-3 border-b border-slate-800">
          <button
            onClick={() => setShowDirective(v => !v)}
            className="w-full py-2 px-4 font-bold text-sm tracking-widest uppercase border transition-colors"
            style={{
              backgroundColor: showDirective ? '#f59e0b' : 'transparent',
              color: showDirective ? '#0a0f1e' : '#f59e0b',
              borderColor: '#f59e0b',
            }}
          >
            ISSUE DIRECTIVE
          </button>

          {showDirective && (
            <div className="mt-3 space-y-3">
              <select
                value={directiveType}
                onChange={e => setDirectiveType(e.target.value)}
                style={selectStyle}
              >
                <option value="REROUTE">REROUTE TO PORT</option>
                <option value="HOLD">HOLD POSITION</option>
                <option value="DIVERT">DIVERT TO WAYPOINT</option>
              </select>

              {directiveType === 'REROUTE' && (
                <select
                  value={selectedPort}
                  onChange={e => setSelectedPort(e.target.value)}
                  style={selectStyle}
                >
                  {PORTS.map(p => (
                    <option key={p.name} value={p.name}>{p.name}</option>
                  ))}
                </select>
              )}

              {directiveType === 'DIVERT' && (
                <div className="flex gap-2">
                  <input
                    type="number"
                    placeholder="Latitude"
                    value={divertLat}
                    onChange={e => setDivertLat(e.target.value)}
                    style={{ ...selectStyle, flex: 1 }}
                  />
                  <input
                    type="number"
                    placeholder="Longitude"
                    value={divertLng}
                    onChange={e => setDivertLng(e.target.value)}
                    style={{ ...selectStyle, flex: 1 }}
                  />
                </div>
              )}

              <button
                onClick={sendDirective}
                className="w-full py-2 font-bold text-sm tracking-widest uppercase"
                style={{ backgroundColor: '#f59e0b', color: '#0a0f1e' }}
              >
                SEND
              </button>
            </div>
          )}
        </div>
      )}

      {/* Captain: Incoming Directive */}
      {role === 'captain' && pendingDirective && (
        <div className="px-4 py-3" style={{ border: '1px solid #92400e', margin: '12px', borderRadius: '2px', backgroundColor: '#1c0f00' }}>
          <div className="text-xs tracking-widest mb-1" style={{ color: '#f59e0b' }}>INCOMING DIRECTIVE</div>
          <div className="text-white text-sm font-bold mb-1">{pendingDirective.type}</div>
          {pendingDirective.params && Object.keys(pendingDirective.params).length > 0 && (
            <div className="text-slate-400 text-xs mb-3 leading-relaxed">
              {Object.entries(pendingDirective.params)
                .map(([k, v]) => `${k}: ${v}`)
                .join(' · ')}
            </div>
          )}
          <div className="flex gap-2 mb-2">
            <button
              onClick={() => handleCaptainResponse('ACCEPT')}
              className="flex-1 py-2 text-sm font-bold tracking-wider uppercase"
              style={{ backgroundColor: '#22c55e', color: 'white' }}
            >
              ACCEPT
            </button>
            <button
              onClick={() => setShowEscalate(v => !v)}
              className="flex-1 py-2 text-sm font-bold tracking-wider uppercase"
              style={{ backgroundColor: '#ef4444', color: 'white' }}
            >
              ESCALATE
            </button>
          </div>
          {showEscalate && (
            <div className="space-y-2">
              <textarea
                value={escalateText}
                onChange={e => setEscalateText(e.target.value)}
                placeholder="Describe the distress situation..."
                style={{
                  width: '100%',
                  height: '72px',
                  backgroundColor: '#0a0f1e',
                  border: '1px solid #dc2626',
                  color: 'white',
                  fontSize: '12px',
                  padding: '8px',
                  resize: 'none',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              <button
                onClick={() => handleCaptainResponse('ESCALATE_DISTRESS', escalateText)}
                className="w-full py-2 text-sm font-bold tracking-wider uppercase"
                style={{ backgroundColor: '#dc2626', color: 'white' }}
              >
                SUBMIT ESCALATION
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}