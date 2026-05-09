import Anthropic from '@anthropic-ai/sdk'

let client = null
function getClient() {
  if (!client && process.env.ANTHROPIC_API_KEY) {
    client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  }
  return client
}

// FR33: Structured extraction from distress messages
export async function parseDistressMessage(message) {
  const c = getClient()
  if (!c) return fallbackDistress(message)

  try {
    const response = await c.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 600,
      system: `You are a maritime crisis analyst. Extract structured data from ship distress messages.
Return ONLY valid JSON with exactly these fields (no markdown, no backticks):
{
  "severity": "LOW" | "MEDIUM" | "HIGH" | "CRITICAL",
  "issueType": string (e.g. "Engine Failure", "Medical Emergency", "Piracy Threat", "Cargo Breach", "Fire", "Flooding"),
  "injuryCount": number | null,
  "damageEstimate": string | null,
  "hoursOfFuelRemaining": number | null,
  "cargoLost": string | null,
  "immediateNeed": string,
  "recommendedAction": string,
  "summary": string (one sentence)
}`,
      messages: [{ role: 'user', content: message }]
    })

    const text = response.content[0].text.trim()
    const parsed = JSON.parse(text)
    const validSev = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']
    parsed.severity = validSev.includes(parsed.severity?.toUpperCase())
      ? parsed.severity.toUpperCase() : 'HIGH'

    return {
      severity: parsed.severity,
      issueType: parsed.issueType ?? 'Unknown',
      injuryCount: parsed.injuryCount ?? null,
      damageEstimate: parsed.damageEstimate ?? null,
      hoursOfFuelRemaining: parsed.hoursOfFuelRemaining ?? null,
      cargoLost: parsed.cargoLost ?? null,
      immediateNeed: parsed.immediateNeed ?? 'Immediate assistance required',
      recommendedAction: parsed.recommendedAction ?? 'Dispatch support vessel',
      summary: parsed.summary ?? message.slice(0, 120),
    }
  } catch (err) {
    console.error('[AI] distress parse error:', err.message)
    return fallbackDistress(message)
  }
}

function fallbackDistress(message) {
  return {
    severity: 'HIGH',
    issueType: 'Unknown',
    injuryCount: null,
    damageEstimate: null,
    hoursOfFuelRemaining: null,
    cargoLost: null,
    immediateNeed: 'Immediate assistance required',
    recommendedAction: 'Dispatch support vessel',
    summary: message.slice(0, 120),
  }
}

// BR4: AI Fleet Advisor — proactive suggestions
export async function getFleetAdvisorSuggestion(ships, zones, alerts) {
  const c = getClient()
  if (!c) return { suggestions: [] }

  const distressedShips = ships.filter(s => s.status === 'distressed' || s.status === 'stranded')
  const lowFuelShips = ships.filter(s => s.fuelPct < 25 && s.status !== 'arrived')
  const recentAlerts = alerts.slice(0, 10)

  const prompt = `You are an AI maritime fleet advisor. Analyze this fleet state and give 2-3 actionable suggestions.

SHIPS WITH PROBLEMS:
${distressedShips.map(s => `- ${s.name} (${s.status}) at [${s.lat.toFixed(3)}, ${s.lng.toFixed(3)}], fuel: ${Math.round(s.fuelPct)}%`).join('\n') || 'None'}

LOW FUEL SHIPS:
${lowFuelShips.map(s => `- ${s.name} fuel ${Math.round(s.fuelPct)}%, dest: ${s.destinationName}`).join('\n') || 'None'}

ACTIVE ZONES: ${zones.length}
RECENT ALERTS: ${recentAlerts.map(a => a.message).slice(0, 5).join(' | ')}

ALL SHIPS STATUS:
${ships.map(s => `${s.name}: ${s.status}, fuel ${Math.round(s.fuelPct)}%, dest ${s.destinationName}`).join('\n')}

Return ONLY valid JSON (no markdown):
{
  "suggestions": [
    {
      "id": "s1",
      "type": "reroute" | "zone" | "assistance" | "alert",
      "title": string,
      "reasoning": string,
      "action": string,
      "targetShipId": string | null,
      "priority": "high" | "medium" | "low"
    }
  ]
}`

  try {
    const response = await c.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 800,
      messages: [{ role: 'user', content: prompt }]
    })
    const text = response.content[0].text.trim()
    return JSON.parse(text)
  } catch (err) {
    console.error('[AI] advisor error:', err.message)
    return { suggestions: [] }
  }
}