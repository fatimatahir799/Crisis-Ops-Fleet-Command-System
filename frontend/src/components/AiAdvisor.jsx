import { useState } from 'react'
import socket from '../socket'

const PRIORITY_COLORS = { high: '#ef4444', medium: '#f59e0b', low: '#6b7280' }
const TYPE_ICONS = { reroute: '🔀', zone: '🔒', assistance: '🤝', alert: '⚠️' }

export default function AiAdvisor({ ships, aiAdvice }) {
  const [loading, setLoading] = useState(false)
  const [accepted, setAccepted] = useState(new Set())
  const [rejected, setRejected] = useState(new Set())

  const requestAdvice = () => {
    setLoading(true)
    socket.emit('request_ai_advice')
    setTimeout(() => setLoading(false), 15000)
  }

  const accept = (s) => {
    setAccepted(prev => new Set([...prev, s.id]))
    // If reroute suggestion, auto-send directive
    if (s.type === 'reroute' && s.targetShipId) {
      socket.emit('issue_directive', {
        shipId: s.targetShipId,
        directive: { id: `ai_dir_${Date.now()}`, type: 'REROUTE', destinationPortId: 'MCT-1' }
      })
    }
  }

  const reject = (s) => setRejected(prev => new Set([...prev, s.id]))

  const suggestions = aiAdvice?.suggestions || []

  return (
    <div className="h-full flex flex-col border-l border-slate-800" style={{ backgroundColor: '#0d1526' }}>
      <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between flex-shrink-0">
        <span className="text-xs font-bold tracking-widest uppercase" style={{ color: '#a78bfa' }}>
          🤖 AI FLEET ADVISOR
        </span>
        <button onClick={requestAdvice} disabled={loading}
                className="text-xs px-2 py-1 border transition-colors"
                style={{ borderColor: '#7c3aed', color: loading ? '#4b5563' : '#a78bfa', cursor: loading ? 'not-allowed' : 'pointer' }}>
          {loading ? 'ANALYZING...' : 'ANALYZE'}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-2">
        {suggestions.length === 0 && !loading && (
          <div className="text-xs text-center py-4 tracking-widest uppercase" style={{ color: '#4b5563' }}>
            Click ANALYZE to get AI suggestions
          </div>
        )}
        {loading && (
          <div className="text-xs text-center py-4" style={{ color: '#7c3aed' }}>
            ⏳ Analyzing fleet state...
          </div>
        )}

        {suggestions.map(s => {
          const isAccepted = accepted.has(s.id)
          const isRejected = rejected.has(s.id)
          const pc = PRIORITY_COLORS[s.priority] || '#6b7280'

          return (
            <div key={s.id} style={{
              backgroundColor: '#080d1a', border: `1px solid ${pc}44`,
              borderLeft: `3px solid ${pc}`, padding: '8px', opacity: (isAccepted || isRejected) ? 0.5 : 1
            }}>
              <div className="flex items-center gap-1 mb-1">
                <span className="text-sm">{TYPE_ICONS[s.type] || '💡'}</span>
                <span className="text-xs font-bold" style={{ color: pc }}>{s.title}</span>
              </div>
              <div className="text-xs mb-2" style={{ color: '#94a3b8' }}>{s.reasoning}</div>
              <div className="text-xs mb-2 italic" style={{ color: '#64748b' }}>Action: {s.action}</div>

              {!isAccepted && !isRejected && (
                <div className="flex gap-2">
                  <button onClick={() => accept(s)} className="flex-1 py-1 text-xs font-bold"
                          style={{ backgroundColor: '#22c55e', color: 'white' }}>ACCEPT</button>
                  <button onClick={() => reject(s)} className="flex-1 py-1 text-xs font-bold"
                          style={{ backgroundColor: '#374151', color: '#9ca3af' }}>REJECT</button>
                </div>
              )}
              {isAccepted && <div className="text-xs font-bold" style={{ color: '#22c55e' }}>✓ ACCEPTED</div>}
              {isRejected && <div className="text-xs font-bold" style={{ color: '#6b7280' }}>✗ REJECTED</div>}
            </div>
          )
        })}
      </div>
    </div>
  )
}