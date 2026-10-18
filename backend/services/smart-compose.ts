import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
dotenv.config()

export interface WritingSuggestion {
  id: string
  type: 'grammar' | 'spelling' | 'clarity' | 'phrase'
  original: string
  replacement: string
  offset: number
  length: number
  message: string
  shortMessage?: string
}

export interface SmartComposeResult {
  success: boolean
  provider: string
  activeGhost?: {
    ghostText: string
    insertAt: number
    replaceLength?: number
    fullReplacement?: string
    type: 'grammar' | 'spelling' | 'clarity' | 'phrase'
    explanation: string
  } | null
  suggestions: WritingSuggestion[]
  error?: string
}

export interface RephraseResult {
  success: boolean
  rephrased: string
  original: string
  tone: string
  provider: string
  error?: string
}

// In-memory cache for fast repeated suggestions
const cache = new Map<string, { result: SmartComposeResult; expiresAt: number }>()

function getCacheKey(text: string, cursorPosition: number): string {
  return `${cursorPosition}:${text.trim()}`
}

/**
 * Common professional email phrase continuations for outreach
 */
const COMMON_EMAIL_PATTERNS: Array<{ regex: RegExp; continuation: string; explanation: string }> = [
  {
    regex: /(?:looking forward to hearing)\s*$/i,
    continuation: 'from you soon.',
    explanation: "Complete with 'from you soon.'",
  },
  {
    regex: /(?:hope this email finds you)\s*$/i,
    continuation: 'well.',
    explanation: "Complete with 'well.'",
  },
  {
    regex: /(?:would you be open to a quick)\s*$/i,
    continuation: '15-minute call this week?',
    explanation: "Complete call invitation: '15-minute call this week?'",
  },
  {
    regex: /(?:please let me know if you have any)\s*$/i,
    continuation: 'questions or need further details.',
    explanation: "Complete with 'questions or need further details.'",
  },
  {
    regex: /(?:thank you for your)\s*$/i,
    continuation: 'time and consideration.',
    explanation: "Complete with 'time and consideration.'",
  },
  {
    regex: /(?:feel free to reach out)\s*$/i,
    continuation: 'if you need any additional information.',
    explanation: "Complete with 'if you need any additional information.'",
  },
]

/**
 * Concise and clear wording replacements for professional email outreach
 */
const CLARITY_PATTERNS: Array<{ regex: RegExp; replacement: string; message: string }> = [
  {
    regex: /\bin order to\b/gi,
    replacement: 'to',
    message: "Consider using 'to' instead of 'in order to' for conciseness.",
  },
  {
    regex: /\bat this point in time\b/gi,
    replacement: 'now',
    message: "Consider using 'now' or 'currently' for clearer phrasing.",
  },
  {
    regex: /\bdue to the fact that\b/gi,
    replacement: 'because',
    message: "Consider using 'because' instead of wordy 'due to the fact that'.",
  },
  {
    regex: /\bfor the purpose of\b/gi,
    replacement: 'for',
    message: "Consider using 'for' or 'to' for concise outreach.",
  },
  {
    regex: /\bin the event that\b/gi,
    replacement: 'if',
    message: "Consider using 'if' instead of 'in the event that'.",
  },
  {
    regex: /\bwith reference to\b/gi,
    replacement: 'regarding',
    message: "Consider using 'regarding' or 'about' for clearer wording.",
  },
  {
    regex: /\bprior to\b/gi,
    replacement: 'before',
    message: "Consider using 'before' for simpler, more direct phrasing.",
  },
  {
    regex: /\butilize\b/gi,
    replacement: 'use',
    message: "Consider using 'use' instead of 'utilize' for natural flow.",
  },
]

function checkClarityPatterns(text: string): WritingSuggestion[] {
  const list: WritingSuggestion[] = []
  for (const pat of CLARITY_PATTERNS) {
    pat.regex.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = pat.regex.exec(text)) !== null) {
      list.push({
        id: `clarity-${match.index}`,
        type: 'clarity',
        original: match[0],
        replacement: pat.replacement,
        offset: match.index,
        length: match[0].length,
        message: pat.message,
        shortMessage: 'Clearer wording',
      })
    }
  }
  return list
}

/**
 * Fetch suggestions from LanguageTool public API
 */
async function checkLanguageTool(text: string): Promise<WritingSuggestion[]> {
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 4000)

    const params = new URLSearchParams()
    params.append('text', text)
    params.append('language', 'en-US')
    params.append('enabledCategories', 'STYLE,REDUNDANCY,CASING,TYPOS,GRAMMAR')

    const res = await fetch('https://api.languagetool.org/v2/check', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: params.toString(),
      signal: controller.signal,
    })

    clearTimeout(timeout)

    if (!res.ok) {
      return []
    }

    const data = await res.json()
    if (!Array.isArray(data.matches)) return []

    const suggestions: WritingSuggestion[] = []

    for (let i = 0; i < data.matches.length; i++) {
      const match = data.matches[i]
      if (!match.replacements || match.replacements.length === 0) continue

      const original = text.slice(match.offset, match.offset + match.length)
      const topReplacement = match.replacements[0].value

      if (!topReplacement || topReplacement.toLowerCase() === original.toLowerCase()) {
        continue
      }

      const ruleIssueType = match.rule?.issueType || ''
      const catId = match.rule?.category?.id || ''
      let type: 'grammar' | 'spelling' | 'clarity' | 'phrase' = 'grammar'

      if (ruleIssueType === 'misspelling' || catId === 'TYPOS' || catId === 'CASING') {
        type = 'spelling'
      } else if (
        ruleIssueType === 'style' ||
        catId === 'STYLE' ||
        catId === 'REDUNDANCY' ||
        catId === 'CLARITY' ||
        match.message.toLowerCase().includes('consider')
      ) {
        type = 'clarity'
      } else {
        type = 'grammar'
      }

      suggestions.push({
        id: `lt-${i}-${match.offset}`,
        type,
        original,
        replacement: topReplacement,
        offset: match.offset,
        length: match.length,
        message: match.message,
        shortMessage: match.shortMessage,
      })
    }

    return suggestions
  } catch (err: any) {
    return []
  }
}

/**
 * Ultra-fast Groq AI completion (sub-150ms)
 */
async function checkGroqCompletions(
  text: string,
  cursorPosition: number
): Promise<{ ghostText: string; explanation: string } | null> {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey) return null

  try {
    const textBeforeCursor = text.slice(0, cursorPosition)
    if (textBeforeCursor.trim().length < 8) return null

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 2500)

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.1-8b-instant',
        messages: [
          {
            role: 'system',
            content:
              'You are Gmail Smart Compose. Given text written up to the cursor, predict a natural professional continuation of 2 to 6 words. Return ONLY the continuation text, with no quotes, markdown, or punctuation prefix. If the sentence is complete, return NONE.',
          },
          {
            role: 'user',
            content: textBeforeCursor,
          },
        ],
        max_tokens: 18,
        temperature: 0.15,
      }),
      signal: controller.signal,
    })

    clearTimeout(timeout)
    if (!res.ok) return null

    const data = await res.json()
    const candidate = data.choices?.[0]?.message?.content?.trim()
    if (!candidate || candidate.toUpperCase() === 'NONE' || candidate.length > 50) return null

    const cleanCandidate = candidate.replace(/^["'`]|["'`]$/g, '').trim()
    return {
      ghostText: cleanCandidate.startsWith(' ') ? cleanCandidate : ` ${cleanCandidate}`,
      explanation: 'Groq AI Smart Compose suggestion',
    }
  } catch {
    return null
  }
}

/**
 * Google Gemini AI completions
 */
async function checkGeminiCompletions(
  text: string,
  cursorPosition: number
): Promise<{ ghostText: string; explanation: string } | null> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) return null

  try {
    const textBeforeCursor = text.slice(0, cursorPosition)
    if (textBeforeCursor.trim().length < 10) return null

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 3000)

    const prompt = `You are Gmail Smart Compose. Given the current email text:
"${textBeforeCursor}"
Continue the sentence naturally with 2 to 6 words. Return ONLY the continuation text, nothing else. If the sentence is already complete, return NONE.`

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: 20, temperature: 0.2 },
      }),
      signal: controller.signal,
    })

    clearTimeout(timeout)
    if (!res.ok) return null

    const data = await res.json()
    const candidate = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim()
    if (!candidate || candidate.toUpperCase() === 'NONE' || candidate.length > 50) return null

    const clean = candidate.replace(/^["'`]|["'`]$/g, '').trim()
    return {
      ghostText: clean.startsWith(' ') ? clean : ` ${clean}`,
      explanation: 'Gemini AI Smart Compose suggestion',
    }
  } catch {
    return null
  }
}

/**
 * AI Rephrase / Tone Polishing with Groq or Gemini
 */
export async function rephraseEmailWithAI(
  text: string,
  tone: 'professional' | 'concise' | 'friendly' = 'professional'
): Promise<RephraseResult> {
  if (!text || !text.trim()) {
    return {
      success: false,
      rephrased: text,
      original: text,
      tone,
      provider: 'None',
      error: 'Empty text provided',
    }
  }

  // 1. Try Groq AI first
  if (process.env.GROQ_API_KEY) {
    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 5000)

      const promptInstructions = {
        professional: 'Rewrite this cold outreach email to sound polished, compelling, executive-ready, and respectful.',
        concise: 'Shorten this email by 30-50% while retaining all critical value points and personalization tags like {{first_name}} and {{company}}.',
        friendly: 'Rewrite this outreach email with a warm, personable, and approachable tone while remaining professional.',
      }[tone]

      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [
            {
              role: 'system',
              content: `You are an expert cold outreach copywriter. ${promptInstructions} Preserve any personalization tokens such as {{first_name}}, {{company}}, {{email}}. Return ONLY the polished email text. No preamble, no greetings before, no quotes.`,
            },
            {
              role: 'user',
              content: text,
            },
          ],
          temperature: 0.3,
          max_tokens: 500,
        }),
        signal: controller.signal,
      })

      clearTimeout(timeout)
      if (res.ok) {
        const data = await res.json()
        const rephrased = data.choices?.[0]?.message?.content?.trim()
        if (rephrased) {
          return {
            success: true,
            rephrased,
            original: text,
            tone,
            provider: 'Groq AI (Llama 3.3 70B)',
          }
        }
      }
    } catch (err: any) {
      console.warn('[SmartCompose] Groq rephrase failed:', err.message)
    }
  }

  // 2. Try Gemini AI fallback
  if (process.env.GEMINI_API_KEY) {
    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 5000)

      const prompt = `Rewrite this email body to be ${tone}. Preserve all tokens like {{first_name}}, {{company}}. Return ONLY the rewritten email:\n\n${text}`
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: 500, temperature: 0.3 },
        }),
        signal: controller.signal,
      })

      clearTimeout(timeout)
      if (res.ok) {
        const data = await res.json()
        const candidate = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim()
        if (candidate) {
          return {
            success: true,
            rephrased: candidate,
            original: text,
            tone,
            provider: 'Google Gemini AI',
          }
        }
      }
    } catch (err: any) {
      console.warn('[SmartCompose] Gemini rephrase failed:', err.message)
    }
  }

  return {
    success: false,
    rephrased: text,
    original: text,
    tone,
    provider: 'None',
    error: 'AI rephrasing service unavailable',
  }
}

/**
 * Analyze writing and generate Gmail-style inline suggestions
 */
export async function getWritingSuggestions(
  text: string,
  cursorPosition?: number
): Promise<SmartComposeResult> {
  const cleanText = text || ''
  const pos =
    typeof cursorPosition === 'number'
      ? Math.max(0, Math.min(cursorPosition, cleanText.length))
      : cleanText.length

  // Determine active provider string
  let providerName = 'LanguageTool Engine'
  if (process.env.GROQ_API_KEY && process.env.GEMINI_API_KEY) {
    providerName = 'Groq AI + Gemini + LanguageTool'
  } else if (process.env.GROQ_API_KEY) {
    providerName = 'Groq AI (Llama 3.1) & LanguageTool'
  } else if (process.env.GEMINI_API_KEY) {
    providerName = 'Google Gemini AI & LanguageTool'
  }

  // Quick empty check
  if (!cleanText.trim()) {
    return {
      success: true,
      provider: providerName,
      activeGhost: null,
      suggestions: [],
    }
  }

  // Check cache (TTL 30 seconds)
  const cacheKey = getCacheKey(cleanText, pos)
  const cached = cache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result
  }

  // 1. Fetch real grammar & style suggestions from LanguageTool and clarity rules
  const ltSuggestions = await checkLanguageTool(cleanText)
  const claritySuggestions = checkClarityPatterns(cleanText)

  // Merge and deduplicate by offset
  const seenOffsets = new Set<number>()
  const suggestions: WritingSuggestion[] = []

  for (const s of [...ltSuggestions, ...claritySuggestions]) {
    if (!seenOffsets.has(s.offset)) {
      seenOffsets.add(s.offset)
      suggestions.push(s)
    }
  }

  // 2. Identify active suggestion based on cursor position
  let activeGhost: SmartComposeResult['activeGhost'] = null

  // Check if cursor is on or immediately following any grammar/spelling issue
  const nearbySuggestion = suggestions.find(
    (s) => pos >= s.offset && pos <= s.offset + s.length + 2
  )

  if (nearbySuggestion) {
    activeGhost = {
      ghostText: nearbySuggestion.replacement,
      insertAt: nearbySuggestion.offset,
      replaceLength: nearbySuggestion.length,
      fullReplacement: nearbySuggestion.replacement,
      type: nearbySuggestion.type,
      explanation: `${nearbySuggestion.type.toUpperCase()}: Replace "${nearbySuggestion.original}" with "${nearbySuggestion.replacement}"`,
    }
  } else {
    // 3. Try high-speed AI completions (Groq first, then Gemini)
    if (process.env.GROQ_API_KEY) {
      const groqGhost = await checkGroqCompletions(cleanText, pos)
      if (groqGhost) {
        activeGhost = {
          ghostText: groqGhost.ghostText,
          insertAt: pos,
          type: 'phrase',
          explanation: groqGhost.explanation,
        }
      }
    }

    if (!activeGhost && process.env.GEMINI_API_KEY) {
      const geminiGhost = await checkGeminiCompletions(cleanText, pos)
      if (geminiGhost) {
        activeGhost = {
          ghostText: geminiGhost.ghostText,
          insertAt: pos,
          type: 'phrase',
          explanation: geminiGhost.explanation,
        }
      }
    }

    // Fallback to pattern continuations if AI didn't provide ghost
    if (!activeGhost) {
      const textBefore = cleanText.slice(0, pos)
      for (const pat of COMMON_EMAIL_PATTERNS) {
        if (pat.regex.test(textBefore)) {
          activeGhost = {
            ghostText: textBefore.endsWith(' ') ? pat.continuation : ` ${pat.continuation}`,
            insertAt: pos,
            type: 'phrase',
            explanation: pat.explanation,
          }
          break
        }
      }
    }
  }

  const result: SmartComposeResult = {
    success: true,
    provider: providerName,
    activeGhost,
    suggestions: suggestions.slice(0, 10),
  }

  // Save to cache (limit cache size to 200)
  if (cache.size > 200) {
    const oldestKey = cache.keys().next().value
    if (oldestKey) cache.delete(oldestKey)
  }
  cache.set(cacheKey, { result, expiresAt: Date.now() + 30000 })

  return result
}
