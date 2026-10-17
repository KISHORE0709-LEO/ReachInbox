import { query } from '../db/pool'

export interface SlackIntegration {
  id: string
  user_uid: string
  team_id: string
  team_name: string | null
  channel_id: string | null
  channel_name: string | null
  access_token: string
  bot_user_id: string | null
  created_at: string
  updated_at: string
}

/**
 * Retrieve Slack integration for a user
 */
export async function getSlackIntegration(userUid: string): Promise<SlackIntegration | null> {
  const rows = await query<SlackIntegration>(
    `SELECT id, user_uid, team_id, team_name, channel_id, channel_name, access_token, bot_user_id, created_at, updated_at
     FROM slack_integrations
     WHERE user_uid = $1
     LIMIT 1`,
    [userUid]
  )
  return rows[0] || null
}

/**
 * Upsert Slack credentials for a user
 */
export async function saveSlackIntegration(data: {
  userUid: string
  teamId: string
  teamName?: string
  channelId?: string
  channelName?: string
  accessToken: string
  botUserId?: string
}): Promise<SlackIntegration> {
  const rows = await query<SlackIntegration>(
    `INSERT INTO slack_integrations (user_uid, team_id, team_name, channel_id, channel_name, access_token, bot_user_id, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
     ON CONFLICT (user_uid, team_id) DO UPDATE SET
       team_name = EXCLUDED.team_name,
       channel_id = EXCLUDED.channel_id,
       channel_name = EXCLUDED.channel_name,
       access_token = EXCLUDED.access_token,
       bot_user_id = EXCLUDED.bot_user_id,
       updated_at = NOW()
     RETURNING *`,
    [
      data.userUid,
      data.teamId,
      data.teamName || null,
      data.channelId || null,
      data.channelName || null,
      data.accessToken,
      data.botUserId || null,
    ]
  )
  return rows[0]
}

/**
 * Disconnect/delete Slack integration
 */
export async function deleteSlackIntegration(userUid: string): Promise<boolean> {
  const rows = await query(
    `DELETE FROM slack_integrations WHERE user_uid = $1 RETURNING id`,
    [userUid]
  )
  return rows.length > 0
}

/**
 * Post message to connected Slack channel
 */
export async function sendSlackNotification(
  userUid: string,
  text: string,
  blocks?: any[]
): Promise<boolean> {
  try {
    const integration = await getSlackIntegration(userUid)
    if (!integration || !integration.access_token) {
      return false
    }

    const channel = integration.channel_id || '#general'

    const payload: any = {
      channel,
      text,
    }
    if (blocks && blocks.length > 0) {
      payload.blocks = blocks
    }

    const response = await fetch('https://slack.com/api/chat.postMessage', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${integration.access_token}`,
      },
      body: JSON.stringify(payload),
    })

    const result = await response.json()
    if (!result.ok) {
      console.warn(`[Slack] Failed to post message:`, result.error)
      return false
    }

    return true
  } catch (err: any) {
    console.error(`[Slack] Error posting message:`, err.message)
    return false
  }
}

/**
 * Send alert when sender reaches hourly rate limit
 */
export async function sendRateLimitExceededAlert(
  userUid: string,
  senderEmail: string,
  hourlyLimit: number,
  campaignSubject: string
): Promise<boolean> {
  const blocks = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: '⚠️ ReachInbox: Hourly Limit Reached',
        emoji: true,
      },
    },
    {
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: `*Sender:*\n\`${senderEmail}\``,
        },
        {
          type: 'mrkdwn',
          text: `*Hourly Limit:*\n${hourlyLimit} emails/hr`,
        },
        {
          type: 'mrkdwn',
          text: `*Campaign:*\n${campaignSubject}`,
        },
        {
          type: 'mrkdwn',
          text: `*Action:*\nRemaining jobs safely rescheduled to next hour.`,
        },
      ],
    },
  ]

  return sendSlackNotification(
    userUid,
    `⚠️ Hourly sending limit of ${hourlyLimit}/hr reached for ${senderEmail} in campaign "${campaignSubject}". Remaining jobs rescheduled.`,
    blocks
  )
}
