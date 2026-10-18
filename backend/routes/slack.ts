import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
dotenv.config()

import { Request, Response } from 'express'
import {
  getSlackIntegration,
  saveSlackIntegration,
  deleteSlackIntegration,
  sendSlackNotification,
} from '../services/slack'
import { query } from '../db/pool'

export function getSlackConfig() {
  return {
    clientId: process.env.SLACK_CLIENT_ID,
    clientSecret: process.env.SLACK_CLIENT_SECRET,
    redirectUri:
      process.env.SLACK_REDIRECT_URI || 'http://localhost:5000/api/slack/callback',
  }
}

/**
 * GET /api/slack/status
 * Returns whether user has Slack connected
 */
export async function getSlackStatus(req: Request, res: Response) {
  const uid = (req as any).user?.uid
  if (!uid) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  const { clientId, clientSecret } = getSlackConfig()
  const isConfigured = Boolean(clientId && clientSecret)

  const integration = await getSlackIntegration(uid)
  if (!integration) {
    res.json({
      connected: false,
      configured: isConfigured,
    })
    return
  }

  res.json({
    connected: true,
    teamName: integration.team_name,
    channelName: integration.channel_name,
    connectedAt: integration.created_at,
    configured: isConfigured,
  })
}

/**
 * GET /api/slack/oauth-url
 * Returns authorization URL to initiate Slack OAuth flow
 */
export async function getSlackOAuthUrl(req: Request, res: Response) {
  const uid = (req as any).user?.uid
  if (!uid) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  const { clientId, redirectUri } = getSlackConfig()

  if (!clientId) {
    res.status(400).json({
      error: 'Slack is not configured. Please set SLACK_CLIENT_ID in your environment variables.',
    })
    return
  }

  const scopes = 'chat:write,channels:read,incoming-webhook'
  const state = Buffer.from(JSON.stringify({ uid, ts: Date.now() })).toString('base64')

  const url = `https://slack.com/oauth/v2/authorize?client_id=${clientId}&scope=${encodeURIComponent(
    scopes
  )}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(
    state
  )}`

  res.json({ url })
}

/**
 * GET /api/slack/callback
 * Handles OAuth code exchange from Slack
 */
export async function handleSlackOAuthCallback(req: Request, res: Response) {
  const code = req.query.code as string
  const state = req.query.state as string

  if (!code || !state) {
    res.status(400).send('Missing code or state')
    return
  }

  let uid: string
  try {
    const parsed = JSON.parse(Buffer.from(state, 'base64').toString('utf-8'))
    uid = parsed.uid
  } catch {
    res.status(400).send('Invalid state payload')
    return
  }

  const { clientId, clientSecret, redirectUri } = getSlackConfig()

  try {
    const tokenRes = await fetch('https://slack.com/api/oauth.v2.access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId || '',
        client_secret: clientSecret || '',
        code,
        redirect_uri: redirectUri,
      }),
    })

    const tokenData = await tokenRes.json()
    if (!tokenData.ok) {
      res.status(400).send(`Slack OAuth error: ${tokenData.error}`)
      return
    }

    await saveSlackIntegration({
      userUid: uid,
      teamId: tokenData.team?.id || tokenData.team_id,
      teamName: tokenData.team?.name,
      channelId: tokenData.incoming_webhook?.channel_id,
      channelName: tokenData.incoming_webhook?.channel,
      accessToken: tokenData.access_token,
      botUserId: tokenData.bot_user_id,
    })

    // Log audit event
    await query(
      `INSERT INTO audit_events (user_uid, event_type, entity_type, metadata)
       VALUES ($1, 'slack_connected', 'integration', $2)`,
      [uid, JSON.stringify({ team: tokenData.team?.name })]
    )

    // Redirect user back to dashboard settings
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000'
    res.redirect(`${frontendUrl}/dashboard?section=Settings&slack=connected`)
  } catch (err: any) {
    console.error('[Slack] OAuth callback error:', err)
    res.status(500).send(`Internal error during Slack authorization: ${err.message}`)
  }
}

/**
 * POST /api/slack/disconnect
 * Disconnects Slack integration
 */
export async function disconnectSlack(req: Request, res: Response) {
  const uid = (req as any).user?.uid
  if (!uid) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  const success = await deleteSlackIntegration(uid)
  res.json({ success, message: success ? 'Slack disconnected' : 'No integration found' })
}

/**
 * POST /api/slack/test
 * Sends a test notification to verified Slack channel
 */
export async function testSlackNotification(req: Request, res: Response) {
  const uid = (req as any).user?.uid
  if (!uid) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  const sent = await sendSlackNotification(
    uid,
    '🔔 Test message from ReachInbox! Slack integration is working properly.'
  )

  if (!sent) {
    res.status(400).json({
      error: 'Failed to send test message. Check your channel permissions or reconnect Slack.',
    })
    return
  }

  res.json({ success: true, message: 'Test message sent to your Slack channel!' })
}
