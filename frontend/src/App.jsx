import { useState, useEffect, useCallback } from 'react'
import socket from './socket'
import useFleet from './hooks/useFleet'
import MapView from './components/MapView'
import ShipDetail from './components/ShipDetail'
import AlertPanel from './components/AlertPanel'
import PlaybackBar from './components/PlaybackBar'
import WeatherToggle from './components/WeatherToggle'
import AiAdvisor from './components/AiAdvisor'

const SHIPS = [
  { id: 'MV-1',  name: 'Aurora'   }, { id: 'MV-2',  name: 'Borealis' },
  { id: 'MV-3',  name: 'Cygnus'   }, { id: 'MV-4',  name: 'Dragon'   },
  { id: 'MV-5',  name: 'Emerald'  }, { id: 'MV-6',  name: 'Falcon'   },
  { id: 'MV-7',  name: 'Gharial'  }, { id: 'MV-8',  name: 'Halcyon'  },
  { id: 'MV-9',  name: 'Iris'     }, { id: 'MV-10', name: 'Jade'     },
  { id: 'MV-11', name: 'Kite'     }, { id: 'MV-12', name: 'Lotus'    },
  { id: 'MV-13', name: 'Mirage'   }, { id: 'MV-14', name: 'Nova'     },
  { id: 'MV-15', name: 'Orca'     },
]

function RoleSelector({ onJoin }) {
  const [selectedShipId, setSelectedShipId] = useState('MV-1')

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-16"
         style={{ backgroundColor: '#0a0f1e' }}>
      <div className="text-center space-y-3">
        <h1 className="text-7xl font-black tracking-[0.25em] uppercase"
            style={{ color: '#f59e0b', textShadow: '0 0 40px rgba(245,158,11,0.3)' }}>
          CRISIS OPS
        </h1>
        <p className="text-cyan-400 tracking-[0.5em] text-xs uppercase">
          Maritime Fleet Command System — Strait of Hormuz
        </p>
        <div className="w-40 h-px bg-gradient-to-r from-transparent via-cyan-700 to-transparent mx-auto" />
      </div>

      <div className="flex gap-8 flex-wrap justify-center px-4">
        {/* Command */}
        <div className="flex flex-col items-center gap-5 p-8 border cursor-pointer transition-all duration-200 hover:border-cyan-300"
             style={{ backgroundColor: '#0d1526', borderColor: '#0e7490', minWidth: '240px' }}
             onClick={() => onJoin({ role: 'command', shipId: null })}>
          <div className="text-5xl">🎖️</div>
          <div className="text-center">
            <div className="text-white font-bold text-lg tracking-[0.15em] uppercase mb-1">Command Center</div>
            <div className="text-slate-400 text-xs leading-relaxed">
              Full fleet oversight · Zone management<br/>Directive authority · AI Advisor
            </div>
          </div>
          <div className="mt-auto w-full py-2 text-center text-xs font-bold tracking-widest uppercase border"
               style={{ borderColor: '#0e7490', color: '#22d3ee' }}>
            ENTER COMMAND
          </div>
        </div>

        {/* Captain */}
        <div className="flex flex-col items-center gap-5 p-8 border transition-all duration-200 hover:border-amber-500"
             style={{ backgroundColor: '#0d1526', borderColor: '#44403c', minWidth: '240px' }}>
          <div className="text-5xl">⚓</div>
          <div className="text-center">
            <div className="text-white font-bold text-lg tracking-[0.15em] uppercase mb-1">Captain Bridge</div>
            <div className="text-slate-400 text-xs leading-relaxed">
              Single vessel control<br/>Directive response · Distress signals
            </div>
          </div>
          <select value={selectedShipId} onChange={e => setSelectedShipId(e.target.value)}
                  className="w-full py-2 px-3 text-sm border focus:outline-none"
                  style={{ backgroundColor: '#0a0f1e', borderColor: '#44403c', color: 'white' }}>
            {SHIPS.map(s => <option key={s.id} value={s.id}>{s.name} ({s.id})</option>)}
          </select>
          <button onClick={() => onJoin({ role: 'captain', shipId: selectedShipId })}
                  className="w-full py-2 text-sm font-bold tracking-widest uppercase border transition-colors hover:bg-amber-500 hover:text-black"
                  style={{ borderColor: '#f59e0b', color: '#f59e0b' }}>
            BOARD VESSEL
          </button>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [session, setSession]             = useState(null)
  const [selectedShip, setSelectedShip]   = useState(null)
  const [showWeather, setShowWeather]     = useState(false)
  const [isPlayback, setIsPlayback]       = useState(false)
  const [playbackShips, setPlaybackShips] = useState([])
  const [showAiAdvisor, setShowAiAdvisor] = useState(false)
  const fleet = useFleet()

  const handleJoin = ({ role, shipId }) => {
    socket.emit('join', { role, shipId })
    setSession({ role, shipId })
  }

  const handleExit = () => {
    setSession(null)
    setSelectedShip(null)
    setIsPlayback(false)
    setPlaybackShips([])
    setShowAiAdvisor(false)
  }

  // Re-join after socket reconnect so server restores role/shipId
  useEffect(() => {
    if (!session) return
    const rejoin = () => socket.emit('join', { role: session.role, shipId: session.shipId })
    socket.on('connect', rejoin)
    return () => socket.off('connect', rejoin)
  }, [session])

  // Callback for PlaybackBar to push interpolated ships
  const handlePlaybackShipsChange = useCallback((ships) => {
    setPlaybackShips(ships)
  }, [])

  // Auto-select captain's ship
  useEffect(() => {
    if (session?.role === 'captain' && session.shipId && fleet.ships.length > 0) {
      const myShip = fleet.ships.find(s => s.id === session.shipId)
      if (myShip) setSelectedShip(myShip)
    }
  }, [session, fleet.ships])

  // Keep selectedShip in sync with live data
  useEffect(() => {
    if (!selectedShip || isPlayback) return
    const updated = fleet.ships.find(s => s.id === selectedShip.id)
    if (updated) setSelectedShip(updated)
  }, [fleet.ships, isPlayback])

  // When leaving playback, clear playback ships
  useEffect(() => {
    if (!isPlayback) setPlaybackShips([])
  }, [isPlayback])

  if (!session) return <RoleSelector onJoin={handleJoin} />

  // Choose which ships to display
  const displayShips = isPlayback && playbackShips.length > 0
    ? playbackShips
    : fleet.interpolatedShips

  const unackedCritical = fleet.alerts.filter(
    a => !a.acknowledged && (a.severity === 'critical' || a.severity === 'high')
  ).length

  return (
    <div className="flex flex-col" style={{ height: '100vh', backgroundColor: '#0a0f1e', overflow: 'hidden' }}>

      {/* Playback banner */}
      {isPlayback && (
        <div className="flex items-center justify-center py-1 text-xs font-bold tracking-widest uppercase flex-shrink-0"
             style={{ backgroundColor: '#dc2626', color: 'white' }}>
          ⏪ PLAYBACK MODE — click LIVE to return to real-time
        </div>
      )}

      {/* Weather degraded banner */}
      {!fleet.weatherOk && (
        <div className="flex items-center justify-center py-1 text-xs font-bold tracking-widest uppercase flex-shrink-0"
             style={{ backgroundColor: '#78350f', color: '#fde68a' }}>
          ⚠ WEATHER API UNAVAILABLE — using last known data
        </div>
      )}

      {/* Header */}
      <header className="flex items-center gap-4 px-5 py-2 border-b border-slate-800 flex-shrink-0"
              style={{ backgroundColor: '#080d1a' }}>
        <span className="font-black tracking-[0.3em] text-sm uppercase" style={{ color: '#f59e0b' }}>
          CRISIS OPS
        </span>
        <span className="text-slate-700">|</span>
        <span className="text-slate-300 text-sm tracking-wide">
          {session.role === 'command'
            ? 'Command Center'
            : `Captain Bridge — ${SHIPS.find(s => s.id === session.shipId)?.name}`}
        </span>

        <span className="text-xs font-mono" style={{ color: '#22d3ee' }}>
          {fleet.ships.filter(s => s.status !== 'arrived').length}/15 active
        </span>

        <div className="ml-auto flex items-center gap-3">
          <WeatherToggle showWeather={showWeather} onToggle={() => setShowWeather(v => !v)} />

          {session.role === 'command' && (
            <button onClick={() => setShowAiAdvisor(v => !v)}
                    className="text-xs font-bold tracking-widest uppercase px-3 py-1 border transition-colors"
                    style={{
                      backgroundColor: showAiAdvisor ? '#7c3aed' : 'transparent',
                      color: showAiAdvisor ? 'white' : '#a78bfa',
                      borderColor: '#7c3aed'
                    }}>
              🤖 AI ADVISOR
            </button>
          )}

          {unackedCritical > 0 && (
            <span className="text-xs font-bold px-2 py-0.5 rounded-full animate-pulse"
                  style={{ backgroundColor: '#ef4444', color: 'white' }}>
              {unackedCritical} ALERTS
            </span>
          )}

          <button onClick={handleExit}
                  className="text-slate-500 hover:text-slate-200 text-xs tracking-widest uppercase transition-colors">
            Exit
          </button>
        </div>
      </header>

      {/* Main layout */}
      <div className="flex flex-1 overflow-hidden">

        {/* Alert panel */}
        <div className="flex-shrink-0 overflow-hidden" style={{ width: '280px' }}>
          <AlertPanel alerts={fleet.alerts} role={session.role} />
        </div>

        {/* Map */}
        <div className="flex-1 relative overflow-hidden">
          <MapView
            role={session.role}
            onShipSelect={setSelectedShip}
            selectedShip={selectedShip}
            showWeather={showWeather}
            interpolatedShips={displayShips}
            zones={fleet.zones}
            weatherGrid={fleet.weatherGrid}
            captainShipId={session.role === 'captain' ? session.shipId : null}
          />
        </div>

        {/* Right panels */}
        <div className="flex flex-col flex-shrink-0 overflow-hidden" style={{ width: '320px' }}>
          {selectedShip && (
            <div className="flex-1 overflow-hidden">
              <ShipDetail
                ship={selectedShip}
                role={session.role}
                pendingDirective={fleet.pendingDirective}
                directiveResponse={fleet.directiveResponse}
                assistanceRequest={fleet.assistanceRequest}
                myShipId={session.role === 'captain' ? session.shipId : null}
                allShips={fleet.ships}
              />
            </div>
          )}

          {session.role === 'command' && showAiAdvisor && (
            <div className="flex-shrink-0 border-t border-slate-800" style={{ height: selectedShip ? '240px' : '100%' }}>
              <AiAdvisor ships={fleet.ships} aiAdvice={fleet.aiAdvice} />
            </div>
          )}
        </div>
      </div>

      {/* Playback bar (Command only) */}
      {session.role === 'command' && (
        <PlaybackBar
          isPlayback={isPlayback}
          setIsPlayback={setIsPlayback}
          playbackData={fleet.playbackData}
          onPlaybackShipsChange={handlePlaybackShipsChange}
        />
      )}
    </div>
  )
}