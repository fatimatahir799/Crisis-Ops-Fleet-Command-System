import Anthropic from '@anthropic-ai/sdk'

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

async function parseDistressMessage(message) {
  try {
    const response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 512,
      system:
        'You are a maritime crisis analyst. Extract structured data from distress messages. ' +
        'Return JSON only, no markdown, no backticks.',
      messages: [{ role: 'user', content: message }]
    })

    const parsed = JSON.parse(response.content[0].text)
    const validSeverities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']
    if (!validSeverities.includes(parsed.severity)) parsed.severity = 'HIGH'

    return {
      severity: parsed.severity,
      issueType: parsed.issueType ?? 'Unknown',
      injuryCount: parsed.injuryCount ?? null,
      damageEstimate: parsed.damageEstimate ?? null,
      immediateNeed: parsed.immediateNeed ?? 'Immediate assistance required',
      summary: parsed.summary ?? message
    }
  } catch {
    return {
      severity: 'HIGH',
      issueType: 'Unknown',
      injuryCount: null,
      damageEstimate: null,
      immediateNeed: 'Immediate assistance required',
      summary: message
    }
  }
}

export { parseDistressMessage }
