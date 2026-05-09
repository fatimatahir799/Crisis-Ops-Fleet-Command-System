import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import socket from '../socket'

const STATUS_COLORS = {
  normal: '#00ffff', rerouting: '#f59e0b', distressed: '#ef4444',
  stopped: '#6b7280', arrived: '#22c55e', out_of_fuel: '#dc2626',
  stranded: '#9333ea', insufficient_fuel: '#f97316',
}

function shipSVG(heading, status) {
  const c = STATUS_COLORS[status] || '#00ffff'
  const glow = ['distressed','stranded','out_of_fuel'].includes(status)
    ? `filter:drop-shadow(0 0 5px ${c});` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26" style="${glow}">
    <g transform="rotate(${heading},13,13)">
      <polygon points="13,2 20,22 13,17 6,22" fill="${c}" stroke="#00001a" stroke-width="1.2"/>
    </g>
  </svg>`
}

function shipIcon(heading, status) {
  return L.divIcon({ html: shipSVG(heading, status), className: '', iconSize: [26, 26], iconAnchor: [13, 13] })
}

export default function MapView({ role, onShipSelect, selectedShip, showWeather, interpolatedShips, zones, weatherGrid, captainShipId }) {
  const mapRef         = useRef(null)
  const mapInst        = useRef(null)
  const markers        = useRef({})
  const zonesLayer     = useRef(null)
  const waypointLayer  = useRef(null)
  const weatherLayer   = useRef(null)
  const drawPoints     = useRef([])
  const drawLine       = useRef(null)
  const isDrawing      = useRef(false)
  const drawBtn        = useRef(null)
  const onSelectRef    = useRef(onShipSelect)
  const shipsRef       = useRef([])
  // Track which marker is "hovered" to show tooltip
  const hoveredId      = useRef(null)

  useEffect(() => { onSelectRef.current = onShipSelect }, [onShipSelect])

  useEffect(() => {
    if (mapInst.current) return

    const map = L.map(mapRef.current, { center: [25.5, 55.0], zoom: 6 })

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '© OpenStreetMap © CARTO',
      subdomains: 'abcd', maxZoom: 19,
    }).addTo(map)

    zonesLayer.current    = L.layerGroup().addTo(map)
    waypointLayer.current = L.layerGroup().addTo(map)
    weatherLayer.current  = L.layerGroup().addTo(map)

    // Zone drawing for Command only
    if (role === 'command') {
      const DrawCtrl = L.Control.extend({
        options: { position: 'topright' },
        onAdd() {
          const c = L.DomUtil.create('div', 'leaflet-bar leaflet-control')
          const b = L.DomUtil.create('a', '', c)
          b.href = '#'; b.title = 'Draw restricted zone (click vertices, dblclick to finish)'
          b.style.cssText = 'display:flex;align-items:center;justify-content:center;width:34px;height:34px;font-size:15px;background:#0d1526;color:#f59e0b;border:1px solid #f59e0b;cursor:pointer;text-decoration:none;'
          b.innerHTML = '✏️'
          drawBtn.current = b

          L.DomEvent.on(b, 'click', e => {
            L.DomEvent.stopPropagation(e); L.DomEvent.preventDefault(e)
            isDrawing.current = !isDrawing.current
            if (isDrawing.current) {
              b.style.background = '#f59e0b'; b.style.color = '#0a0f1e'
              map.getContainer().style.cursor = 'crosshair'
              drawPoints.current = []
            } else {
              b.style.background = '#0d1526'; b.style.color = '#f59e0b'
              map.getContainer().style.cursor = ''
              if (drawLine.current) { map.removeLayer(drawLine.current); drawLine.current = null }
              drawPoints.current = []
            }
          })
          return c
        }
      })
      map.addControl(new DrawCtrl())

      map.on('click', e => {
        if (!isDrawing.current) return
        drawPoints.current.push([e.latlng.lat, e.latlng.lng])
        if (drawLine.current) map.removeLayer(drawLine.current)
        drawLine.current = L.polyline(drawPoints.current, { color: '#f59e0b', dashArray: '5,5', weight: 2 }).addTo(map)
      })

      map.on('dblclick', e => {
        if (!isDrawing.current) return
        L.DomEvent.stopPropagation(e)
        const coords = [...drawPoints.current]
        if (coords.length >= 3) {
          socket.emit('draw_zone', {
            coordinates: coords,
            name: `Zone-${new Date().toLocaleTimeString('en-US', { hour12: false })}`,
          })
        }
        isDrawing.current = false
        if (drawBtn.current) { drawBtn.current.style.background = '#0d1526'; drawBtn.current.style.color = '#f59e0b' }
        map.getContainer().style.cursor = ''
        if (drawLine.current) { map.removeLayer(drawLine.current); drawLine.current = null }
        drawPoints.current = []
      })
    }

    // Click on map background clears selection
    map.on('click', () => {
      if (!isDrawing.current) {
        onSelectRef.current(null)
      }
    })

    mapInst.current = map
    return () => { map.remove(); mapInst.current = null; markers.current = {} }
  }, [role])

  // Update ship markers
  useEffect(() => {
    const map = mapInst.current; if (!map) return
    shipsRef.current = interpolatedShips
    const currentIds = new Set(interpolatedShips.map(s => s.id))

    Object.keys(markers.current).forEach(id => {
      if (!currentIds.has(id)) { map.removeLayer(markers.current[id]); delete markers.current[id] }
    })

    interpolatedShips.forEach(ship => {
      const id = ship.id
      if (!id || ship.lat == null) return
      const isCaptainShip = captainShipId && id === captainShipId
      const isSelected    = selectedShip?.id === id

      const tooltipContent =
        `<b style="color:${STATUS_COLORS[ship.status]||'#00ffff'}">${ship.name}</b>` +
        `<br/><span style="color:#94a3b8;font-size:10px">${(ship.status||'').toUpperCase()} · ${Number(ship.speed||0).toFixed(1)}kn · ${Math.round(ship.fuelPct??100)}% fuel</span>` +
        `<br/><span style="color:#64748b;font-size:9px">Cargo: ${ship.cargo||'—'} | Dest: ${ship.destinationName||'—'}</span>`

      if (markers.current[id]) {
        markers.current[id].setLatLng([ship.lat, ship.lng])
        const el = markers.current[id]._icon
        if (el) el.innerHTML = shipSVG(ship.heading || 0, ship.status)
        markers.current[id].setTooltipContent(tooltipContent)

        // Update tooltip permanence based on selection
        const tip = markers.current[id].getTooltip()
        if (tip) {
          const shouldBePermanent = isSelected || isCaptainShip
          if (shouldBePermanent !== tip.options.permanent) {
            markers.current[id].unbindTooltip()
            markers.current[id].bindTooltip(tooltipContent, {
              permanent: shouldBePermanent,
              direction: 'top',
              className: 'ship-tip',
              opacity: 0.95,
            })
          }
        }
      } else {
        const shouldBePermanent = isSelected || isCaptainShip
        const marker = L.marker([ship.lat, ship.lng], { icon: shipIcon(ship.heading||0, ship.status) })
          .bindTooltip(tooltipContent, {
            permanent: shouldBePermanent,
            direction: 'top',
            className: 'ship-tip',
            opacity: 0.95,
          })
          .addTo(map)

        // Click: select ship (stop map click propagation)
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e)
          const cur = shipsRef.current.find(s => s.id === id)
          onSelectRef.current(cur || ship)
        })

        // Hover: show tooltip temporarily
        marker.on('mouseover', () => {
          hoveredId.current = id
          const tip = marker.getTooltip()
          if (tip && !tip.options.permanent) {
            marker.openTooltip()
          }
        })

        marker.on('mouseout', () => {
          hoveredId.current = null
          const tip = marker.getTooltip()
          if (tip && !tip.options.permanent) {
            marker.closeTooltip()
          }
        })

        markers.current[id] = marker
      }
    })
  }, [interpolatedShips, selectedShip, captainShipId])

  // Update zones
  useEffect(() => {
    const layer = zonesLayer.current; if (!layer) return
    layer.clearLayers()
    zones.forEach(zone => {
      if (!zone.coordinates || zone.coordinates.length < 3) return
      const poly = L.polygon(zone.coordinates, {
        color: '#ef4444', fillColor: '#ef4444', fillOpacity: 0.12, weight: 2, dashArray: '6,4'
      }).addTo(layer)

      const center = poly.getBounds().getCenter()
      L.marker(center, {
        icon: L.divIcon({
          html: `<div style="color:#ef4444;font-size:10px;font-weight:bold;white-space:nowrap;text-shadow:1px 1px 2px #000">🚫 ${zone.name||'RESTRICTED'}</div>`,
          className: '', iconAnchor: [0, 0]
        })
      }).addTo(layer)

      if (role === 'command') {
        poly.on('contextmenu', e => {
          L.DomEvent.stopPropagation(e)
          if (confirm(`Delete zone "${zone.name}"?`)) socket.emit('delete_zone', { zoneId: zone.id })
        })
      }
    })
  }, [zones, role])

  // Update waypoint trail for selected ship
  useEffect(() => {
    const layer = waypointLayer.current; if (!layer) return
    layer.clearLayers()
    if (!selectedShip?.waypoints?.length) return
    const pts = selectedShip.waypoints.map(w => [w.lat, w.lng])
    if (pts.length >= 2) {
      L.polyline(pts, { color: '#00ffff', dashArray: '8,6', weight: 1.5, opacity: 0.5 }).addTo(layer)
    }
    const last = selectedShip.waypoints[selectedShip.waypoints.length - 1]
    if (last) {
      L.circleMarker([last.lat, last.lng], {
        radius: 5, color: '#00ffff', fillColor: '#00ffff', fillOpacity: 0.6, weight: 1.5
      }).addTo(layer)
    }
  }, [selectedShip])

  // Weather overlay
  useEffect(() => {
    const layer = weatherLayer.current; if (!layer) return
    layer.clearLayers()
    if (!showWeather) return
    weatherGrid.forEach(cell => {
      if (!cell.adverse) return
      L.rectangle([[cell.lat - 0.6, cell.lng - 0.6], [cell.lat + 0.6, cell.lng + 0.6]], {
        color: '#f97316', fillColor: '#f97316', fillOpacity: 0.25, weight: 0
      }).bindTooltip('⛈ Adverse Weather', { className: 'weather-tip' }).addTo(layer)
    })
  }, [weatherGrid, showWeather])

  return (
    <>
      <style>{`
        .ship-tip { background:#0d1526!important; border:1px solid #334155!important; border-radius:2px!important; padding:4px 8px!important; font-family:monospace!important; box-shadow:none!important; }
        .ship-tip::before { display:none!important; }
        .leaflet-tooltip { box-shadow:none!important; }
        .weather-tip { background:#431407!important; border:1px solid #f97316!important; color:#fed7aa!important; font-size:11px!important; }
      `}</style>
      <div ref={mapRef} style={{ width: '100%', height: '100%' }} />
    </>
  )
}