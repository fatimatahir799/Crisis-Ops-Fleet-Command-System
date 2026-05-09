import { useState } from 'react'
import socket from '../socket'

const STATUS_COLORS = {
  normal: '#00ffff', rerouting: '#f59e0b', distressed: '#ef4444',
  stopped: '#6b7280', arrived: '#22c55e', out_of_fuel: '#dc2626',
  stranded: '#9333ea', insufficient_fuel: '#f97316',
}

const PORTS = [
  { id: 'MCT-1', name: 'Muscat'         },
  { id: 'SOH-1', name: 'Sohar'          },
  { id: 'BND-1', name: 'Bandar Abbas'   },
  { id: 'DXB-1', name: 'Jebel Ali'      },
  { id: 'AUH-1', name: 'Abu Dhabi'      },
  { id: 'DOH-1', name: 'Doha'           },
  { id: 'BAH-1', name: 'Manama'         },
  { id: 'DMM-1', name: 'Dammam'         },
  { id: 'KWT-1', name: 'Kuwait City'    },
  { id: 'BUS-1', name: 'Bushehr'        },
]

const ASSIST_TYPES = ['Fuel Transfer', 'Medical Aid', 'Escort', 'Cargo Offload']

function cardinal(deg) {
  return ['N','NE','E','SE','S','SW','W','NW'][Math.round(((deg%360)+360)%360/45)%8]
}

function fuelColor(pct) {
  return pct > 50 ? '#22c55e' : pct > 20 ? '#f59e0b' : '#ef4444'
}

const Row = ({ label, value, highlight }) => (
  <div className="flex justify-between items-center py-1 border-b border-slate-800">
    <span className="text-xs tracking-widest" style={{ color: '#f59e0b' }}>{label}</span>
    <span className="text-sm font-mono" style={{ color: highlight || '#e2e8f0' }}>{value}</span>
  </div>
)

export default function ShipDetail({ ship, role, pendingDirective, directiveResponse, assistanceRequest, myShipId, allShips }) {
  const [showDirective, setShowDirective]   = useState(false)
  const [dirType, setDirType]               = useState('REROUTE')
  const [portId, setPortId]                 = useState('MCT-1')
  const [wpLat, setWpLat]                   = useState('')
  const [wpLng, setWpLng]                   = useState('')
  const [showEscalate, setShowEscalate]     = useState(false)
  const [escalateText, setEscalateText]     = useState('')
  const [showAssist, setShowAssist]         = useState(false)
  const [assistType, setAssistType]         = useState('Fuel Transfer')

  const sid   = ship.id || ship.shipId
  const sCol  = STATUS_COLORS[ship.status] || '#00ffff'
  const fPct  = ship.fuelPct ?? (ship.maxFuel > 0 ? (ship.fuel / ship.maxFuel) * 100 : 100)

  const sendDirective = () => {
    const directive = { id: `dir_${Date.now()}` }
    if (dirType === 'REROUTE') {
      directive.type = 'REROUTE'
      directive.destinationPortId = portId
    } else if (dirType === 'HOLD_POSITION') {
      directive.type = 'HOLD_POSITION'
    } else if (dirType === 'DIVERT_WAYPOINT') {
      directive.type = 'DIVERT_WAYPOINT'
      directive.waypoint = { lat: parseFloat(wpLat), lng: parseFloat(wpLng) }
    }
    socket.emit('issue_directive', { shipId: sid, directive })
    setShowDirective(false)
  }

  const respondDirective = (response) => {
    if (response === 'ESCALATE_DISTRESS' && !escalateText.trim()) return
    socket.emit('captain_response', {
      shipId: sid,
      directive: pendingDirective,
      response,
      distressMessage: response === 'ESCALATE_DISTRESS' ? escalateText : undefined,
    })
    setShowEscalate(false)
    setEscalateText('')
  }

  const sendDistress = () => {
    if (!escalateText.trim()) return
    socket.emit('distress_signal', { shipId: sid, message: escalateText })
    setEscalateText('')
    setShowEscalate(false)
  }

  const requestAssist = () => {
    // Find nearest ship
    const others = allShips.filter(s => s.id !== sid && s.status !== 'arrived' && s.status !== 'out_of_fuel')
    if (others.length === 0) return
    const nearest = others.reduce((a, b) => {
      const da = Math.hypot(a.lat - ship.lat, a.lng - ship.lng)
      const db = Math.hypot(b.lat - ship.lat, b.lng - ship.lng)
      return da < db ? a : b
    })
    socket.emit('request_assistance', {
      fromShipId: sid,
      fromShipName: ship.name,
      toShipId: nearest.id,
      toShipName: nearest.name,
      assistanceType: assistType,
    })
    setShowAssist(false)
  }

  const iStyle = {
    backgroundColor: '#0a0f1e', borderColor: '#334155', color: 'white',
    width: '100%', padding: '7px 10px', fontSize: '12px',
    outline: 'none', border: '1px solid #334155', boxSizing: 'border-box',
  }

  return (
    <div className="h-full flex flex-col overflow-y-auto border-l border-slate-800"
         style={{ backgroundColor: '#0d1526' }}>

      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 flex-shrink-0">
        <div>
          <h2 className="text-white font-bold text-sm tracking-wide">{ship.name || sid}</h2>
          <div className="text-xs font-mono" style={{ color: '#64748b' }}>{sid}</div>
        </div>
        <span className="text-xs font-bold px-2 py-0.5 tracking-widest flex-shrink-0"
              style={{ backgroundColor: sCol + '22', color: sCol, border: `1px solid ${sCol}` }}>
          {ship.status?.toUpperCase().replace('_', ' ')}
        </span>
      </div>

      {/* Fuel bar */}
      <div className="px-4 py-3 border-b border-slate-800 flex-shrink-0">
        <div className="flex justify-between mb-1">
          <span className="text-xs tracking-widest" style={{ color: '#f59e0b' }}>FUEL</span>
          <span className="text-xs font-bold font-mono" style={{ color: fuelColor(fPct) }}>
            {ship.fuel != null ? `${Math.round(ship.fuel)}t` : '—'} ({Math.round(fPct)}%)
          </span>
        </div>
        <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
          <div className="h-full rounded-full transition-all duration-700"
               style={{ width: `${Math.max(0, Math.min(100, fPct))}%`, backgroundColor: fuelColor(fPct) }} />
        </div>
        {ship.insufficientFuel && (
          <div className="text-xs mt-1 font-bold" style={{ color: '#f97316' }}>
            ⚠ INSUFFICIENT FUEL TO REACH DESTINATION
          </div>
        )}
      </div>

      {/* Data rows */}
      <div className="px-4 py-2 border-b border-slate-800 flex-shrink-0">
        <Row label="CARGO"       value={ship.cargo ?? '—'} />
        <Row label="SPEED"       value={ship.speed != null ? `${Number(ship.speed).toFixed(1)} kn` : '—'} />
        <Row label="HEADING"     value={`${Math.round(ship.heading ?? 0)}° ${cardinal(ship.heading ?? 0)}`} />
        <Row label="DESTINATION" value={ship.destinationName || ship.destination || '—'} />
        <Row label="POSITION"    value={ship.lat != null ? `${ship.lat.toFixed(3)}, ${ship.lng?.toFixed(3)}` : '—'} />
        {ship.weatherPenalty && (
          <div className="mt-2 text-xs font-bold" style={{ color: '#f97316' }}>
            ⛈ ADVERSE WEATHER (+30% FUEL BURN)
          </div>
        )}
      </div>

      {/* Directive response (Command) */}
      {role === 'command' && directiveResponse && directiveResponse.shipId === sid && (
        <div className="px-4 py-3 border-b border-slate-800 flex-shrink-0">
          <div className="text-xs tracking-widest mb-1" style={{ color: '#f59e0b' }}>CAPTAIN RESPONSE</div>
          <div className="text-sm font-bold"
               style={{ color: directiveResponse.response === 'ACCEPT' ? '#22c55e' : '#ef4444' }}>
            {directiveResponse.response}
          </div>
          {directiveResponse.distressData && (
            <div className="mt-2 space-y-0.5 text-xs">
              <div style={{ color: '#f59e0b' }}>Severity: <span style={{ color: '#fca5a5' }}>{directiveResponse.distressData.severity}</span></div>
              <div style={{ color: '#94a3b8' }}>{directiveResponse.distressData.summary}</div>
            </div>
          )}
        </div>
      )}

      {/* ── Command: Issue Directive ── */}
      {role === 'command' && (
        <div className="px-4 py-3 border-b border-slate-800 flex-shrink-0">
          <button onClick={() => setShowDirective(v => !v)}
                  className="w-full py-2 font-bold text-xs tracking-widest uppercase border transition-colors"
                  style={{ backgroundColor: showDirective ? '#f59e0b' : 'transparent', color: showDirective ? '#0a0f1e' : '#f59e0b', borderColor: '#f59e0b' }}>
            ISSUE DIRECTIVE
          </button>

          {showDirective && (
            <div className="mt-3 space-y-2">
              <select value={dirType} onChange={e => setDirType(e.target.value)} style={iStyle}>
                <option value="REROUTE">REROUTE TO PORT</option>
                <option value="HOLD_POSITION">HOLD POSITION</option>
                <option value="DIVERT_WAYPOINT">DIVERT TO WAYPOINT</option>
              </select>

              {dirType === 'REROUTE' && (
                <select value={portId} onChange={e => setPortId(e.target.value)} style={iStyle}>
                  {PORTS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              )}

              {dirType === 'DIVERT_WAYPOINT' && (
                <div className="flex gap-2">
                  <input type="number" placeholder="Latitude" value={wpLat}
                         onChange={e => setWpLat(e.target.value)} style={{ ...iStyle, flex: 1 }} step="0.01" />
                  <input type="number" placeholder="Longitude" value={wpLng}
                         onChange={e => setWpLng(e.target.value)} style={{ ...iStyle, flex: 1 }} step="0.01" />
                </div>
              )}

              <button onClick={sendDirective}
                      className="w-full py-2 font-bold text-xs tracking-widest uppercase"
                      style={{ backgroundColor: '#f59e0b', color: '#0a0f1e' }}>
                SEND DIRECTIVE
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Captain: Incoming directive ── */}
      {role === 'captain' && pendingDirective && (
        <div className="mx-3 my-2 p-3 flex-shrink-0"
             style={{ border: '1px solid #92400e', backgroundColor: '#1c0a00' }}>
          <div className="text-xs tracking-widest mb-2" style={{ color: '#f59e0b' }}>⚡ INCOMING DIRECTIVE</div>
          <div className="text-white text-sm font-bold mb-1">{pendingDirective.type?.replace('_', ' ')}</div>
          {pendingDirective.destinationPortId && (
            <div className="text-xs mb-3" style={{ color: '#94a3b8' }}>
              → {PORTS.find(p => p.id === pendingDirective.destinationPortId)?.name || pendingDirective.destinationPortId}
            </div>
          )}
          <div className="flex gap-2 mb-2">
            <button onClick={() => respondDirective('ACCEPT')}
                    className="flex-1 py-2 text-xs font-bold uppercase"
                    style={{ backgroundColor: '#22c55e', color: 'white' }}>ACCEPT</button>
            <button onClick={() => setShowEscalate(v => !v)}
                    className="flex-1 py-2 text-xs font-bold uppercase"
                    style={{ backgroundColor: '#ef4444', color: 'white' }}>ESCALATE</button>
          </div>
          {showEscalate && (
            <div className="space-y-2">
              <textarea value={escalateText} onChange={e => setEscalateText(e.target.value)}
                        placeholder="Describe the distress situation (injuries, damage, cargo, fuel status)..."
                        style={{ ...iStyle, height: '80px', resize: 'none', borderColor: '#dc2626' }} />
              <button onClick={() => respondDirective('ESCALATE_DISTRESS')}
                      className="w-full py-2 text-xs font-bold uppercase"
                      style={{ backgroundColor: '#dc2626', color: 'white' }}>
                SUBMIT DISTRESS ESCALATION
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Captain: Spontaneous distress ── */}
      {role === 'captain' && !pendingDirective && (
        <div className="px-4 py-3 border-t border-slate-800 flex-shrink-0">
          <button onClick={() => setShowEscalate(v => !v)}
                  className="w-full py-2 font-bold text-xs tracking-widest uppercase border transition-colors mb-2"
                  style={{ backgroundColor: showEscalate ? '#dc2626' : 'transparent', color: showEscalate ? 'white' : '#ef4444', borderColor: '#ef4444' }}>
            🆘 SEND DISTRESS SIGNAL
          </button>

          {showEscalate && (
            <div className="space-y-2">
              <textarea value={escalateText} onChange={e => setEscalateText(e.target.value)}
                        placeholder="Describe the emergency situation..."
                        style={{ ...iStyle, height: '70px', resize: 'none', borderColor: '#dc2626' }} />
              <button onClick={sendDistress}
                      className="w-full py-2 text-xs font-bold uppercase"
                      style={{ backgroundColor: '#dc2626', color: 'white' }}>
                BROADCAST DISTRESS
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── BR2: Ship-to-ship assistance (Captain only, distressed) ── */}
      {role === 'captain' && (ship.status === 'distressed' || ship.status === 'stranded' || ship.status === 'out_of_fuel') && (
        <div className="px-4 py-3 border-t border-slate-800 flex-shrink-0">
          <button onClick={() => setShowAssist(v => !v)}
                  className="w-full py-2 font-bold text-xs tracking-widest uppercase border transition-colors"
                  style={{ backgroundColor: showAssist ? '#7c3aed' : 'transparent', color: showAssist ? 'white' : '#a78bfa', borderColor: '#7c3aed' }}>
            🤝 REQUEST ASSISTANCE
          </button>
          {showAssist && (
            <div className="mt-2 space-y-2">
              <select value={assistType} onChange={e => setAssistType(e.target.value)} style={iStyle}>
                {ASSIST_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <button onClick={requestAssist}
                      className="w-full py-2 text-xs font-bold uppercase"
                      style={{ backgroundColor: '#7c3aed', color: 'white' }}>
                REQUEST FROM NEAREST SHIP
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── BR2: Incoming assistance request (Captain) ── */}
      {role === 'captain' && assistanceRequest && assistanceRequest.toShipId === myShipId && (
        <div className="mx-3 my-2 p-3 flex-shrink-0"
             style={{ border: '1px solid #7c3aed', backgroundColor: '#1a0a2e' }}>
          <div className="text-xs tracking-widest mb-2" style={{ color: '#a78bfa' }}>🤝 ASSISTANCE REQUEST</div>
          <div className="text-white text-xs mb-1">From: <strong>{assistanceRequest.fromShipName}</strong></div>
          <div className="text-xs mb-3" style={{ color: '#94a3b8' }}>Needs: {assistanceRequest.assistanceType}</div>
          <div className="flex gap-2">
            <button onClick={() => socket.emit('assistance_response', { ...assistanceRequest, accepted: true })}
                    className="flex-1 py-1.5 text-xs font-bold uppercase"
                    style={{ backgroundColor: '#22c55e', color: 'white' }}>ACCEPT</button>
            <button onClick={() => socket.emit('assistance_response', { ...assistanceRequest, accepted: false })}
                    className="flex-1 py-1.5 text-xs font-bold uppercase"
                    style={{ backgroundColor: '#6b7280', color: 'white' }}>DECLINE</button>
          </div>
        </div>
      )}
    </div>
  )
}