import { useState, useEffect } from 'react'
import socket from './socket'
import useFleet from './hooks/useFleet'
import MapView from './components/MapView'
import ShipDetail from './components/ShipDetail'
import AlertPanel from './components/AlertPanel'
import PlaybackBar from './components/PlaybackBar'
import WeatherToggle from './components/WeatherToggle'

const SHIPS = [
  { id: 'MV-1',  name: 'Aurora' },
  { id: 'MV-2',  name: 'Borealis' },
  { id: 'MV-3',  name: 'Cygnus' },
  { id: 'MV-4',  name: 'Dragon' },
  { id: 'MV-5',  name: 'Emerald' },
  { id: 'MV-6',  name: 'Falcon' },
  { id: 'MV-7',  name: 'Gharial' },
  { id: 'MV-8',  name: 'Halcyon' },
  { id: 'MV-9',  name: 'Iris' },
  { id: 'MV-10', name: 'Jade' },
  { id: 'MV-11', name: 'Kite' },
  { id: 'MV-12', name: 'Lotus' },
  { id: 'MV-13', name: 'Mirage' },
  { id: 'MV-14', name: 'Nova' },
  { id: 'MV-15', name: 'Orca' },
]

function RoleSelector({ onJoin }) {
  const [selectedShipId, setSelectedShipId] = useState('MV-1')

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center gap-16"
      style={{ backgroundColor: '#0a0f1e' }}
    >
      <div className="text-center space-y-3">
        <h1
          className="text-7xl font-black tracking-[0.25em] uppercase"
          style={{ color: '#f59e0b', textShadow: '0 0 40px rgba(245,158,11,0.3)' }}
        >
          CRISIS OPS
        </h1>
        <p className="text-cyan-400 tracking-[0.5em] text-xs uppercase">
          Maritime Fleet Command System
        </p>
        <div className="w-40 h-px bg-gradient-to-r from-transparent via-cyan-700 to-transparent mx-auto" />
      </div>

      <div className="flex gap-8 flex-wrap justify-center px-4">
        {/* Command Card */}
        <div
          className="flex flex-col items-center gap-5 p-8 border cursor-pointer transition-all duration-200 hover:border-cyan-300"
          style={{ backgroundColor: '#0d1526', borderColor: '#0e7490', minWidth: '220px', minHeight: '200px' }}
          onClick={() => onJoin({ role: 'command', shipId: null })}
        >
          <div className="text-5xl">🎖️</div>
          <div>
            <div className="text-white font-bold text-lg tracking-[0.15em] uppercase text-center mb-1">
              Command Center
            </div>
            <div className="text-slate-400 text-xs text-center leading-relaxed">
              Full fleet oversight &amp;<br />directive authority
            </div>
          </div>
          <div
            className="mt-auto w-full py-2 text-center text-xs font-bold tracking-widest uppercase border transition-colors hover:bg-cyan-700"
            style={{ borderColor: '#0e7490', color: '#22d3ee' }}
          >
            ENTER
          </div>
        </div>

        {/* Captain Card */}
        <div
          className="flex flex-col items-center gap-5 p-8 border transition-all duration-200 hover:border-amber-500"
          style={{ backgroundColor: '#0d1526', borderColor: '#44403c', minWidth: '220px', minHeight: '200px' }}
        >
          <div className="text-5xl">⚓</div>
          <div>
            <div className="text-white font-bold text-lg tracking-[0.15em] uppercase text-center mb-1">
              Captain Bridge
            </div>
            <div className="text-slate-400 text-xs text-center leading-relaxed">
              Vessel control &amp;<br />directive response
            </div>
          </div>
          <select
            value={selectedShipId}
            onChange={e => setSelectedShipId(e.target.value)}
            className="w-full py-2 px-3 text-sm border focus:outline-none focus:border-amber-500"
            style={{ backgroundColor: '#0a0f1e', borderColor: '#44403c', color: 'white' }}
          >
            {SHIPS.map(ship => (
              <option key={ship.id} value={ship.id}>{ship.name}</option>
            ))}
          </select>
          <button
            onClick={() => onJoin({ role: 'captain', shipId: selectedShipId })}
            className="w-full py-2 text-sm font-bold tracking-widest uppercase border transition-colors hover:bg-amber-500 hover:text-black"
            style={{ borderColor: '#f59e0b', color: '#f59e0b' }}
          >
            BOARD VESSEL
          </button>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState(null)
  const [selectedShip, setSelectedShip] = useState(null)
  const [showWeather, setShowWeather] = useState(false)
  const [isPlayback, setIsPlayback] = useState(false)
  const fleet = useFleet()

  const handleJoin = ({ role, shipId }) => {
    socket.emit('join', { role, shipId })
    setSession({ role, shipId })
  }

  const handleExit = () => {
    setSession(null)
    setSelectedShip(null)
    setIsPlayback(false)
  }

  // Auto-select captain's own ship when data arrives
  useEffect(() => {
    if (session?.role === 'captain' && session.shipId && fleet.ships.length > 0) {
      const myShip = fleet.ships.find(s => s.id === session.shipId)
      if (myShip) setSelectedShip(myShip)
    }
  }, [session, fleet.ships])

  // Sync selectedShip data at 1Hz from authoritative ships list
  useEffect(() => {
    if (!selectedShip) return
    const updated = fleet.ships.find(s => s.id === selectedShip.id)
    if (updated) setSelectedShip(updated)
  }, [fleet.ships])

  if (!session) {
    return <RoleSelector onJoin={handleJoin} />
  }

  const shipName = session.role === 'captain'
    ? SHIPS.find(s => s.id === session.shipId)?.name
    : null

  return (
    <div
      className="flex flex-col"
      style={{ height: '100vh', backgroundColor: '#0a0f1e', overflow: 'hidden' }}
    >
      {isPlayback && (
        <div
          className="flex items-center justify-center py-1 text-xs font-bold tracking-widest uppercase flex-shrink-0"
          style={{ backgroundColor: '#dc2626', color: 'white' }}
        >
          ⏪ PLAYBACK MODE — click LIVE to return
        </div>
      )}

      <header
        className="flex items-center gap-4 px-5 py-2 border-b border-slate-800 flex-shrink-0"
        style={{ backgroundColor: '#080d1a' }}
      >
        <span className="font-black tracking-[0.3em] text-sm uppercase" style={{ color: '#f59e0b' }}>
          CRISIS OPS
        </span>
        <span className="text-slate-700 text-sm">|</span>
        <span className="text-slate-300 text-sm tracking-wide">
          {session.role === 'command' ? 'Command Center' : `Captain Bridge — ${shipName}`}
        </span>
        <div className="ml-auto flex items-center gap-3">
          <WeatherToggle showWeather={showWeather} onToggle={() => setShowWeather(v => !v)} />
          <button
            onClick={handleExit}
            className="text-slate-500 hover:text-slate-200 text-xs tracking-widest uppercase transition-colors"
          >
            Exit
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <div className="flex-shrink-0 overflow-hidden" style={{ width: '280px' }}>
          <AlertPanel alerts={fleet.alerts} />
        </div>

        <div className="flex-1 relative overflow-hidden">
          <MapView
            role={session.role}
            onShipSelect={setSelectedShip}
            selectedShip={selectedShip}
            showWeather={showWeather}
            interpolatedShips={fleet.interpolatedShips}
            zones={fleet.zones}
            weatherGrid={fleet.weatherGrid}
          />
        </div>

        {selectedShip && (
          <div className="flex-shrink-0 overflow-hidden" style={{ width: '320px' }}>
            <ShipDetail
              ship={selectedShip}
              role={session.role}
              pendingDirective={fleet.pendingDirective}
              directiveResponse={fleet.directiveResponse}
            />
          </div>
        )}
      </div>

      {session.role === 'command' && (
        <PlaybackBar
          isPlayback={isPlayback}
          setIsPlayback={setIsPlayback}
          playbackData={fleet.playbackData}
        />
      )}
    </div>
  )
}