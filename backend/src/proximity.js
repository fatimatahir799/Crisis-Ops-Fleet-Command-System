import { haversineDistance } from './router.js'

const lastAlertTime = {}

function checkAllProximity(ships) {
  const warnings = []
  const now = Date.now()

  for (let i = 0; i < ships.length; i++) {
    for (let j = i + 1; j < ships.length; j++) {
      const s1 = ships[i]
      const s2 = ships[j]

      if (s1.status === 'arrived' || s2.status === 'arrived') continue

      const pairKey = `${s1.shipId}_${s2.shipId}`
      if (lastAlertTime[pairKey] && now - lastAlertTime[pairKey] < 30000) continue

      const dist = haversineDistance(s1.lat, s1.lng, s2.lat, s2.lng)
      if (dist < 2000) {
        lastAlertTime[pairKey] = now
        warnings.push({ ship1: s1, ship2: s2, distance: dist })
      }
    }
  }

  return warnings
}

export { checkAllProximity }
