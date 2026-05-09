import { pointInPolygon } from './router.js'

export function checkShipInZones(ship, zones) {
  for (const zone of zones) {
    if (!zone.coordinates || zone.coordinates.length < 3) continue
    if (pointInPolygon([ship.lat, ship.lng], zone.coordinates)) return zone
  }
  return null
}