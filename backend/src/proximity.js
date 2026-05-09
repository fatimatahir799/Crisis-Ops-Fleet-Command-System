import { haversineDistance } from './router.js'

const cooldowns = new Map()
const COOLDOWN_MS = 60000

export function checkAllProximity(ships, activeSet = new Set()) {
  const warnings = []
  const now = Date.now()

  for (let i = 0; i < ships.length; i++) {
    for (let j = i + 1; j < ships.length; j++) {
      const s1 = ships[i], s2 = ships[j]
      if (s1.status === 'arrived' || s2.status === 'arrived') continue
      if (s1.status === 'out_of_fuel' || s2.status === 'out_of_fuel') continue

      const pairKey = `${s1.id}_${s2.id}`
      const lastAlert = cooldowns.get(pairKey) || 0
      if (now - lastAlert < COOLDOWN_MS) continue

      const dist = haversineDistance(s1.lat, s1.lng, s2.lat, s2.lng)
      if (dist < 2000) {
        cooldowns.set(pairKey, now)
        warnings.push({ ship1: s1, ship2: s2, distance: dist })
      }
    }
  }
  return warnings
}