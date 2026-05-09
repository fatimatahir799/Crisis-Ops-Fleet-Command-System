# CRISIS OPS — Maritime Fleet Command System

Code Rush Web Dev Track submission — FAST-NU Lahore

## Quick Start

```bash
cp .env.example .env
# Add your ANTHROPIC_API_KEY to .env
docker compose up
```

Open: http://localhost:5173

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Anthropic API key for AI distress parsing & fleet advisor |
| `PORT` | No | Backend port (default: 3001) |

## Architecture

- **Frontend**: React + Vite + Leaflet + Tailwind (port 5173)
- **Backend**: Node.js + Express + Socket.IO (port 3001)
- **Simulator**: 1 Hz tick advancing 15 ships with A* routing
- **AI**: Claude claude-haiku-4-5-20251001 for distress parsing and fleet advice
- **Weather**: Open-Meteo free API (graceful degradation if unavailable)
- **Playback**: File-based snapshots every 30s, 1-hour retention

## Documented Assumptions

1. Fuel units are in metric tons (t). Base burn rate = speed × 0.001 t/tick.
2. Weather API uses Open-Meteo. Adverse = wind > 30 km/h OR precipitation > 3mm/h.
3. Navigable water polygon from fleet.json is used as-is for routing constraints.
4. A* grid resolution = 0.08 degrees. Path waypoints thinned every 4th point.
5. Proximity cooldown = 60s per pair to avoid alert flooding.
6. Playback uses file-based JSON snapshots (no external database required).
7. If ANTHROPIC_API_KEY is missing, AI features return a sensible fallback.