import { pointInPolygon } from './router.js'

function checkShipInZones(ship, zones) {
  for (const zone of zones) {
    if (pointInPolygon([ship.lat, ship.lng], zone.coordinates)) return zone
  }
  return null
}

export { checkShipInZones }
