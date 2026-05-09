import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import socket from '../socket'

const STATUS_COLORS = {
  normal: '#00ffff',
  rerouting: '#f59e0b',
  distressed: '#ef4444',
  stopped: '#6b7280',
  arrived: '#22c55e',
  out_of_fuel: '#dc2626',
}

function getStatusColor(status) {
  return STATUS_COLORS[status] || '#00ffff'
}

function createShipSVG(heading, status) {
  const color = getStatusColor(status)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g transform="rotate(${heading},12,12)"><polygon points="12,2 18,20 12,16 6,20" fill="${color}" stroke="#000011" stroke-width="1"/></g></svg>`
}

function createShipIcon(heading, status) {
  return L.divIcon({
    html: createShipSVG(heading, status),
    className: '',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  })
}

export default function MapView({ role, onShipSelect, selectedShip, showWeather, interpolatedShips, zones, weatherGrid }) {
  const mapRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const markersRef = useRef({})
  const zonesLayerRef = useRef(null)
  const waypointLayerRef = useRef(null)
  const weatherLayerRef = useRef(null)
  const drawPointsRef = useRef([])
  const drawPolylineRef = useRef(null)
  const isDrawingRef = useRef(false)
  const onShipSelectRef = useRef(onShipSelect)
  const shipsRef = useRef([])

  useEffect(() => { onShipSelectRef.current = onShipSelect }, [onShipSelect])

  // Init map once
  useEffect(() => {
    if (mapInstanceRef.current) return

    const map = L.map(mapRef.current, {
      center: [25.5, 57.0],
      zoom: 6,
      zoomControl: true,
    })

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 19,
    }).addTo(map)

    zonesLayerRef.current = L.layerGroup().addTo(map)
    waypointLayerRef.current = L.layerGroup().addTo(map)
    weatherLayerRef.current = L.layerGroup().addTo(map)

    if (role === 'command') {
      const DrawControl = L.Control.extend({
        options: { position: 'topright' },
        onAdd() {
          const container = L.DomUtil.create('div', 'leaflet-bar leaflet-control')
          const btn = L.DomUtil.create('a', '', container)
          btn.href = '#'
          btn.title = 'Draw Exclusion Zone'
          btn.style.cssText =
            'display:flex;align-items:center;justify-content:center;width:34px;height:34px;font-size:15px;background:#0d1526;color:#f59e0b;border:1px solid #f59e0b;cursor:pointer;text-decoration:none;'
          btn.innerHTML = '✏'

          L.DomEvent.on(btn, 'click', (e) => {
            L.DomEvent.stopPropagation(e)
            L.DomEvent.preventDefault(e)
            isDrawingRef.current = !isDrawingRef.current
            if (isDrawingRef.current) {
              btn.style.background = '#f59e0b'
              btn.style.color = '#0d1526'
              map.getContainer().style.cursor = 'crosshair'
              drawPointsRef.current = []
            } else {
              btn.style.background = '#0d1526'
              btn.style.color = '#f59e0b'
              map.getContainer().style.cursor = ''
              if (drawPolylineRef.current) {
                map.removeLayer(drawPolylineRef.current)
                drawPolylineRef.current = null
              }
              drawPointsRef.current = []
            }
          })

          return container
        },
      })

      map.addControl(new DrawControl())

      map.on('click', (e) => {
        if (!isDrawingRef.current) return
        drawPointsRef.current.push([e.latlng.lat, e.latlng.lng])
        if (drawPolylineRef.current) map.removeLayer(drawPolylineRef.current)
        drawPolylineRef.current = L.polyline(drawPointsRef.current, {
          color: '#f59e0b',
          dashArray: '5,5',
          weight: 2,
        }).addTo(map)
      })

      map.on('dblclick', (e) => {
        if (!isDrawingRef.current) return
        L.DomEvent.stopPropagation(e)
        const coords = [...drawPointsRef.current]
        if (coords.length >= 3) {
          socket.emit('draw_zone', { coordinates: coords, name: `Zone-${Date.now()}` })
        }
        isDrawingRef.current = false
        map.getContainer().style.cursor = ''
        if (drawPolylineRef.current) {
          map.removeLayer(drawPolylineRef.current)
          drawPolylineRef.current = null
        }
        drawPointsRef.current = []
      })
    }

    mapInstanceRef.current = map

    return () => {
      map.remove()
      mapInstanceRef.current = null
      markersRef.current = {}
    }
  }, [role])

  // Update ship markers every frame
  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map) return

    shipsRef.current = interpolatedShips

    const currentIds = new Set(interpolatedShips.map(s => s.id))

    Object.keys(markersRef.current).forEach(id => {
      if (!currentIds.has(id)) {
        map.removeLayer(markersRef.current[id])
        delete markersRef.current[id]
      }
    })

    interpolatedShips.forEach(ship => {
      if (markersRef.current[ship.id]) {
        markersRef.current[ship.id].setLatLng([ship.lat, ship.lng])
        const el = markersRef.current[ship.id]._icon
        if (el) el.innerHTML = createShipSVG(ship.heading || 0, ship.status)
      } else {
        const icon = createShipIcon(ship.heading || 0, ship.status)
        const marker = L.marker([ship.lat, ship.lng], { icon })
          .addTo(map)
          .on('click', () => {
            const current = shipsRef.current.find(s => s.id === ship.id)
            onShipSelectRef.current(current || ship)
          })
        markersRef.current[ship.id] = marker
      }
    })
  }, [interpolatedShips])

  // Update zones
  useEffect(() => {
    const layer = zonesLayerRef.current
    if (!layer) return
    layer.clearLayers()
    zones.forEach(zone => {
      if (zone.coordinates && zone.coordinates.length >= 3) {
        L.polygon(zone.coordinates, {
          color: '#ef4444',
          fillColor: '#ef4444',
          fillOpacity: 0.2,
          weight: 2,
        }).addTo(layer)
      }
    })
  }, [zones])

  // Update selected ship waypoints
  useEffect(() => {
    const layer = waypointLayerRef.current
    if (!layer) return
    layer.clearLayers()
    if (selectedShip?.waypoints?.length >= 2) {
      L.polyline(selectedShip.waypoints, {
        color: '#00ffff',
        dashArray: '8,6',
        weight: 2,
        opacity: 0.8,
      }).addTo(layer)
    }
  }, [selectedShip])

  // Update weather overlay
  useEffect(() => {
    const layer = weatherLayerRef.current
    if (!layer) return
    layer.clearLayers()
    if (!showWeather) return
    weatherGrid.forEach(cell => {
      if (cell.adverse) {
        L.rectangle(
          [[cell.lat, cell.lng], [cell.lat + 0.5, cell.lng + 0.5]],
          { color: '#f97316', fillColor: '#f97316', fillOpacity: 0.35, weight: 0 }
        ).addTo(layer)
      }
    })
  }, [weatherGrid, showWeather])

  return <div ref={mapRef} style={{ width: '100%', height: '100%' }} />
}