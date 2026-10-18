import { Request, Response } from 'express'
import { getWritingSuggestions, rephraseEmailWithAI } from '../services/smart-compose'

export async function handleWritingAssistant(req: Request, res: Response) {
  try {
    const { text, cursorPosition } = req.body || {}

    if (typeof text !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'text field is required and must be a string',
        suggestions: [],
      })
    }

    const pos = typeof cursorPosition === 'number' ? cursorPosition : text.length
    const result = await getWritingSuggestions(text, pos)

    return res.json(result)
  } catch (err: any) {
    console.error('[WritingAssistant] Error analyzing text:', err.message)
    return res.status(200).json({
      success: false,
      provider: 'LanguageTool',
      activeGhost: null,
      suggestions: [],
      error: 'Writing assistance temporarily unavailable',
    })
  }
}

export async function handleRephraseEmail(req: Request, res: Response) {
  try {
    const { text, tone = 'professional' } = req.body || {}
    if (!text || typeof text !== 'string') {
      return res.status(400).json({ success: false, error: 'text is required' })
    }

    const result = await rephraseEmailWithAI(text, tone)
    return res.json(result)
  } catch (err: any) {
    console.error('[WritingAssistant] Rephrase error:', err.message)
    return res.status(200).json({
      success: false,
      rephrased: req.body?.text || '',
      error: 'Rephrasing temporarily unavailable',
    })
  }
}
