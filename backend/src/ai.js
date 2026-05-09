import { GoogleGenerativeAI } from "@google/generative-ai";

let genAI = null;
let model = null;

function getModel() {
  if (!model && process.env.GEMINI_API_KEY) {
    genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    model = genAI.getGenerativeModel({ 
        model: "gemini-1.5-flash",
        generationConfig: { responseMimeType: "application/json" }
    });
  }
  return model;
}

// FR33: Structured extraction from distress messages
export async function parseDistressMessage(message) {
  const m = getModel();
  if (!m) return fallbackDistress(message);

  const prompt = `You are a maritime crisis analyst. Extract structured data from this ship distress message: "${message}"
    Return ONLY valid JSON with exactly these fields:
    {
      "severity": "LOW" | "MEDIUM" | "HIGH" | "CRITICAL",
      "issueType": string,
      "injuryCount": number | null,
      "damageEstimate": string | null,
      "hoursOfFuelRemaining": number | null,
      "cargoLost": string | null,
      "immediateNeed": string,
      "recommendedAction": string,
      "summary": string
    }`;

  try {
    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Gemini timeout')), 15000))
    const result = await Promise.race([m.generateContent(prompt), timeout]);
    const text = result.response.text();
    const parsed = JSON.parse(text);

    const validSev = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
    const severity = validSev.includes(parsed.severity?.toUpperCase())
      ? parsed.severity.toUpperCase() : 'HIGH';

    return {
      severity,
      issueType: parsed.issueType ?? 'Unknown',
      injuryCount: parsed.injuryCount ?? null,
      damageEstimate: parsed.damageEstimate ?? null,
      hoursOfFuelRemaining: parsed.hoursOfFuelRemaining ?? null,
      cargoLost: parsed.cargoLost ?? null,
      immediateNeed: parsed.immediateNeed ?? 'Immediate assistance required',
      recommendedAction: parsed.recommendedAction ?? 'Dispatch support vessel',
      summary: parsed.summary ?? message.slice(0, 120),
    };
  } catch (err) {
    console.error('[AI] distress parse error:', err.message);
    return fallbackDistress(message);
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
  };
}

function fallbackAdvisorSuggestions(ships, zones, alerts) {
  const suggestions = []
  const distressed = ships.filter(s => s.status === 'distressed' || s.status === 'stranded')
  const insuffFuel = ships.filter(s => s.insufficientFuel && s.status !== 'arrived' && s.status !== 'out_of_fuel')
  const lowFuel = ships.filter(s => s.fuelPct < 25 && s.status !== 'arrived' && s.status !== 'out_of_fuel')

  if (distressed.length > 0) {
    const s = distressed[0]
    suggestions.push({
      id: `fb_distress_${s.id}`,
      type: 'assistance',
      title: `Dispatch Rescue to ${s.name}`,
      reasoning: `${s.name} is ${s.status} at [${s.lat?.toFixed(2)}, ${s.lng?.toFixed(2)}]`,
      action: `Dispatch nearest support vessel to ${s.name} immediately`,
      targetShipId: s.id,
      priority: 'high'
    })
  }

  if (insuffFuel.length > 0) {
    const s = insuffFuel[0]
    suggestions.push({
      id: `fb_fuel_${s.id}`,
      type: 'reroute',
      title: `Reroute ${s.name} — Fuel Insufficient`,
      reasoning: `${s.name} (${Math.round(s.fuelPct)}% fuel) cannot reach ${s.destinationName}`,
      action: `Reroute ${s.name} to nearest fueling port`,
      targetShipId: s.id,
      priority: 'high'
    })
  } else if (lowFuel.length > 0) {
    const s = lowFuel[0]
    suggestions.push({
      id: `fb_lowfuel_${s.id}`,
      type: 'alert',
      title: `Monitor ${s.name} — Low Fuel`,
      reasoning: `${s.name} at ${Math.round(s.fuelPct)}% — below 25% threshold`,
      action: `Schedule refueling stop for ${s.name} before fuel reaches critical level`,
      targetShipId: s.id,
      priority: 'medium'
    })
  }

  if (zones.length > 0 && suggestions.length < 2) {
    suggestions.push({
      id: 'fb_zones',
      type: 'zone',
      title: `Monitor ${zones.length} Restricted Zone(s)`,
      reasoning: `Active restricted zones require ongoing route compliance checks`,
      action: 'Verify all transiting ships have clear paths around current restricted zones',
      targetShipId: null,
      priority: 'medium'
    })
  }

  if (suggestions.length === 0) {
    suggestions.push({
      id: 'fb_nominal',
      type: 'alert',
      title: 'Fleet Status Nominal',
      reasoning: 'No immediate threats detected across the active fleet',
      action: 'Continue monitoring. Consider drawing exclusion zones near high-traffic areas in the Strait',
      targetShipId: null,
      priority: 'low'
    })
  }

  return { suggestions: suggestions.slice(0, 3) }
}

// BR4: AI Fleet Advisor — proactive suggestions
export async function getFleetAdvisorSuggestion(ships, zones, alerts) {
  const m = getModel();
  if (!m) return fallbackAdvisorSuggestions(ships, zones, alerts);

  const distressedShips = ships.filter(s => s.status === 'distressed' || s.status === 'stranded');
  const lowFuelShips = ships.filter(s => s.fuelPct < 25 && s.status !== 'arrived');
  const activeShips = ships.filter(s => s.status !== 'arrived' && s.status !== 'out_of_fuel');
  const recentAlerts = alerts.slice(0, 10);

  // Build rich context so Gemini can make specific suggestions
  const distressedInfo = distressedShips.map(s =>
    `${s.name}(${s.id}) status=${s.status} cargo=${s.cargo} pos=[${s.lat?.toFixed(2)},${s.lng?.toFixed(2)}] dest=${s.destinationName}`
  ).join('; ') || 'none';

  const lowFuelInfo = lowFuelShips.map(s =>
    `${s.name}(${s.id}) fuel=${Math.round(s.fuelPct)}% (${Math.round(s.fuel)}t) dest=${s.destinationName} speed=${s.speed}kn`
  ).join('; ') || 'none';

  const activeInfo = activeShips.slice(0, 8).map(s =>
    `${s.name}(${s.id}) pos=[${s.lat?.toFixed(2)},${s.lng?.toFixed(2)}] status=${s.status} fuel=${Math.round(s.fuelPct)}%`
  ).join('; ');

  const zoneInfo = zones.length > 0
    ? zones.map(z => z.name).join(', ')
    : 'none';

  const alertInfo = recentAlerts.map(a => a.message).join(' | ') || 'none';

  const prompt = `You are an AI maritime fleet advisor for the Strait of Hormuz crisis operation.
Analyze this real-time fleet state and give 2-3 specific, actionable suggestions for the Command operator.

DISTRESSED SHIPS: ${distressedInfo}
LOW FUEL SHIPS: ${lowFuelInfo}
ACTIVE FLEET SAMPLE: ${activeInfo}
RESTRICTED ZONES: ${zoneInfo}
RECENT ALERTS: ${alertInfo}

Rules:
- Be specific — use actual ship names and IDs from the data above
- If no ships are distressed or low on fuel, suggest preventive actions based on the fleet positions
- Always return exactly 2-3 suggestions
- targetShipId must be a real ship ID from the data (like "MV-7") or null

Return ONLY valid JSON:
{
  "suggestions": [
    {
      "id": string,
      "type": "reroute" | "zone" | "assistance" | "alert",
      "title": string,
      "reasoning": string,
      "action": string,
      "targetShipId": string | null,
      "priority": "high" | "medium" | "low"
    }
  ]
}`;

  try {
    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Gemini timeout')), 15000))
    const result = await Promise.race([m.generateContent(prompt), timeout]);
    const parsed = JSON.parse(result.response.text());

    // Fallback if Gemini returns empty suggestions
    if (!parsed.suggestions || parsed.suggestions.length === 0) {
      return {
        suggestions: [{
          id: 'fallback_1',
          type: 'alert',
          title: 'Fleet Status Normal',
          reasoning: 'No immediate threats detected across the fleet.',
          action: 'Continue monitoring. Consider drawing exclusion zones near high-traffic areas.',
          targetShipId: null,
          priority: 'low'
        }]
      }
    }

    return parsed;
  } catch (err) {
    console.error('[AI] advisor error:', err.message);
    return fallbackAdvisorSuggestions(ships, zones, alerts);
  }
}