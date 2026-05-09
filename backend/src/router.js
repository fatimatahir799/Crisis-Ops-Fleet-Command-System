const GRID_SIZE = 0.05
const LAT_MIN = 22, LAT_MAX = 27
const LNG_MIN = 54, LNG_MAX = 60.5
const ROWS = Math.ceil((LAT_MAX - LAT_MIN) / GRID_SIZE)   // 100
const COLS = Math.ceil((LNG_MAX - LNG_MIN) / GRID_SIZE)   // 130

// Ray-casting point-in-polygon. polygon = [[lat, lng], ...]
function pointInPolygon(point, polygon) {
  const [plat, plng] = point
  let inside = false
  const n = polygon.length
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [ilat, ilng] = polygon[i]
    const [jlat, jlng] = polygon[j]
    const intersect =
      (ilng > plng) !== (jlng > plng) &&
      plat < ((jlat - ilat) * (plng - ilng)) / (jlng - ilng) + ilat
    if (intersect) inside = !inside
  }
  return inside
}

function isWalkable(lat, lng, zones, navigablePolygon) {
  if (!pointInPolygon([lat, lng], navigablePolygon)) return false
  for (const zone of zones) {
    if (pointInPolygon([lat, lng], zone.coordinates)) return false
  }
  return true
}

function haversineDistance(lat1, lng1, lat2, lng2) {
  const R = 6371000
  const toRad = d => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function latLngToGrid(lat, lng) {
  return {
    row: Math.max(0, Math.min(ROWS - 1, Math.round((lat - LAT_MIN) / GRID_SIZE))),
    col: Math.max(0, Math.min(COLS - 1, Math.round((lng - LNG_MIN) / GRID_SIZE)))
  }
}

function gridToLatLng(row, col) {
  return { lat: LAT_MIN + row * GRID_SIZE, lng: LNG_MIN + col * GRID_SIZE }
}

class MinHeap {
  constructor() { this.h = [] }
  push(item) { this.h.push(item); this._up(this.h.length - 1) }
  pop() {
    const top = this.h[0]
    const last = this.h.pop()
    if (this.h.length) { this.h[0] = last; this._down(0) }
    return top
  }
  get size() { return this.h.length }
  _up(i) {
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.h[p].f <= this.h[i].f) break
      ;[this.h[p], this.h[i]] = [this.h[i], this.h[p]]
      i = p
    }
  }
  _down(i) {
    const n = this.h.length
    for (;;) {
      let s = i
      const l = 2 * i + 1, r = 2 * i + 2
      if (l < n && this.h[l].f < this.h[s].f) s = l
      if (r < n && this.h[r].f < this.h[s].f) s = r
      if (s === i) break
      ;[this.h[s], this.h[i]] = [this.h[i], this.h[s]]
      i = s
    }
  }
}

function findPath(startLat, startLng, destLat, destLng, zones, navigablePolygon) {
  const start = latLngToGrid(startLat, startLng)
  const dest = latLngToGrid(destLat, destLng)
  const startKey = `${start.row}_${start.col}`
  const destKey = `${dest.row}_${dest.col}`

  const gScore = new Map([[startKey, 0]])
  const cameFrom = new Map()
  const visited = new Set()
  const heap = new MinHeap()

  const h = (r, c) => {
    const p = gridToLatLng(r, c)
    return haversineDistance(p.lat, p.lng, destLat, destLng)
  }

  heap.push({ row: start.row, col: start.col, f: h(start.row, start.col), key: startKey })

  const dirs = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]

  while (heap.size > 0) {
    const cur = heap.pop()
    if (visited.has(cur.key)) continue
    visited.add(cur.key)

    if (cur.key === destKey) {
      const path = []
      let k = destKey
      while (k && k !== startKey) {
        const [r, c] = k.split('_').map(Number)
        path.unshift(gridToLatLng(r, c))
        k = cameFrom.get(k)
      }
      return path.length ? path : [gridToLatLng(dest.row, dest.col)]
    }

    for (const [dr, dc] of dirs) {
      const nr = cur.row + dr, nc = cur.col + dc
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue
      const nk = `${nr}_${nc}`
      if (visited.has(nk)) continue
      const pos = gridToLatLng(nr, nc)
      if (!isWalkable(pos.lat, pos.lng, zones, navigablePolygon)) {
        visited.add(nk)
        continue
      }
      const moveCost = dr && dc ? GRID_SIZE * 1.41421 * 111000 : GRID_SIZE * 111000
      const tentG = (gScore.get(cur.key) ?? 0) + moveCost
      if (tentG < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, tentG)
        cameFrom.set(nk, cur.key)
        heap.push({ row: nr, col: nc, f: tentG + h(nr, nc), key: nk })
      }
    }
  }

  return null
}

export { findPath, haversineDistance, pointInPolygon, isWalkable }
