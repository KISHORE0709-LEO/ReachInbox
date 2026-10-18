import { Request, Response } from 'express'
import { AuthenticatedRequest } from '../middleware/auth'
import { query, pool } from '../db/pool'
import { parseRecipients } from '../services/csv-parser'
import { queueCampaignJobs } from '../services/worker'
import multer from 'multer'

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (_req, file, cb) => {
    if (
      file.mimetype === 'text/csv' ||
      file.mimetype === 'text/plain' ||
      file.originalname.endsWith('.csv') ||
      file.originalname.endsWith('.txt')
    ) {
      cb(null, true)
    } else {
      cb(new Error('Only CSV or TXT files are allowed'))
    }
  },
})

/** List campaigns for the authenticated user */
export async function listCampaigns(req: AuthenticatedRequest, res: Response) {
  const uid = req.user!.uid
  const status = req.query.status as string | undefined
  const page = Math.max(1, Number(req.query.page) || 1)
  const limit = Math.min(50, Number(req.query.limit) || 20)
  const offset = (page - 1) * limit

  let whereClause = `WHERE user_uid = $1`
  const params: any[] = [uid]

  const starred = req.query.starred === 'true' || req.query.starred === '1'
  if (status === 'starred' || starred) {
    whereClause += ` AND is_starred = TRUE`
  } else if (status && status !== 'all') {
    whereClause += ` AND status = $${params.length + 1}`
    params.push(status)
  }

  const campaigns = await query(
    `SELECT *,
       COALESCE(
         (SELECT COUNT(*) FROM recipients r WHERE r.campaign_id = campaigns.id AND r.status = 'sent'),
         0
       )::int AS actual_sent,
       COALESCE(
         (SELECT COUNT(*) FROM recipients r WHERE r.campaign_id = campaigns.id AND r.status = 'failed'),
         0
       )::int AS actual_failed,
       COALESCE(
         (SELECT COUNT(*) FROM email_jobs j WHERE j.campaign_id = campaigns.id AND j.status = 'pending'),
         0
       )::int AS jobs_pending
     FROM campaigns
     ${whereClause}
     ORDER BY created_at DESC
     LIMIT ${limit} OFFSET ${offset}`,
    params
  )

  const [{ total }] = await query(
    `SELECT COUNT(*)::int AS total FROM campaigns ${whereClause}`,
    params
  )

  res.json({ campaigns, total, page, limit })
}

/** Get a single campaign with recipients and attachments */
export async function getCampaign(req: AuthenticatedRequest, res: Response) {
  const { id } = req.params
  const uid = req.user!.uid

  const rows = await query(
    `SELECT *,
       COALESCE(
         (SELECT COUNT(*) FROM recipients r WHERE r.campaign_id = campaigns.id AND r.status = 'sent'),
         0
       )::int AS actual_sent,
       COALESCE(
         (SELECT COUNT(*) FROM recipients r WHERE r.campaign_id = campaigns.id AND r.status = 'failed'),
         0
       )::int AS actual_failed
     FROM campaigns WHERE id = $1 AND user_uid = $2`,
    [id, uid]
  )
  if (!rows.length) return res.status(404).json({ error: 'Campaign not found' })

  const recipients = await query(
    `SELECT id, email, first_name, company, status, error_message, error_detail, preview_url, sent_at, created_at
     FROM recipients WHERE campaign_id = $1 ORDER BY created_at ASC LIMIT 300`,
    [id]
  )

  const attachments = await query(
    `SELECT id, original_name, stored_name, mime_type, file_size, created_at
     FROM attachments WHERE campaign_id = $1 ORDER BY created_at ASC`,
    [id]
  )

  res.json({ campaign: rows[0], recipients, attachments })
}

/** Helper to insert attachments into DB */
async function insertAttachments(
  client: any,
  campaignId: string,
  uid: string,
  attachmentsList: any[]
) {
  if (!Array.isArray(attachmentsList) || !attachmentsList.length) return

  for (const att of attachmentsList) {
    if (att && (att.originalName || att.original_name)) {
      const origName = att.originalName || att.original_name
      const storedName = att.storedName || att.stored_name || origName
      const filePath = att.filePath || att.file_path || ''
      const mimeType = att.mimeType || att.mime_type || 'application/octet-stream'
      const fileSize = Number(att.fileSize || att.file_size || 0)

      await client.query(
        `INSERT INTO attachments
           (campaign_id, user_uid, original_name, stored_name, file_path, mime_type, file_size)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [campaignId, uid, origName, storedName, filePath, mimeType, fileSize]
      )
    }
  }
}

/** Create a campaign from JSON body (inline recipient emails) */
export async function createCampaign(req: AuthenticatedRequest, res: Response) {
  const uid = req.user!.uid
  const {
    subject,
    body,
    html_body,
    attachments: inputAttachments,
    recipients: recipientEmails,
    sender_name,
    sender_email,
    scheduled_at,
    delay_seconds = 30,
    hourly_limit = 40,
  } = req.body

  if (!subject || !body) {
    return res.status(400).json({ error: 'subject and body are required' })
  }

  // Resolve sender
  let effectiveSenderName = sender_name
  let effectiveSenderEmail = sender_email

  if (!effectiveSenderEmail) {
    const defaults = await query(
      `SELECT sender_name, sender_email FROM sender_profiles
       WHERE user_uid = $1 AND is_default = TRUE LIMIT 1`,
      [uid]
    )
    if (defaults.length) {
      effectiveSenderName = defaults[0].sender_name
      effectiveSenderEmail = defaults[0].sender_email
    } else {
      // Fallback to user's Firebase email
      const users = await query(`SELECT email FROM users WHERE uid = $1`, [uid])
      effectiveSenderEmail = users[0]?.email || 'noreply@reachinbox.ai'
    }
  }

  // Validate recipients and extract names/companies if provided
  const rawList = Array.isArray(recipientEmails) ? recipientEmails : []
  const recipientsList: Array<{ email: string; first_name?: string | null; company?: string | null }> = []
  const seenEmails = new Set<string>()

  for (const item of rawList) {
    let email = ''
    let firstName: string | null = null
    let company: string | null = null

    if (typeof item === 'string') {
      email = item.trim().toLowerCase()
    } else if (item && typeof item === 'object') {
      email = (item.email || '').trim().toLowerCase()
      firstName = (item.first_name || item.firstName || item.name || '').trim() || null
      company = (item.company || '').trim() || null
    }

    if (email && email.includes('@') && !seenEmails.has(email)) {
      seenEmails.add(email)
      recipientsList.push({ email, first_name: firstName, company })
    }
  }

  if (!recipientsList.length) {
    return res.status(400).json({ error: 'At least one valid recipient email is required' })
  }

  let finalDelay = 30
  if (req.body.delay_minutes !== undefined && req.body.delay_minutes !== null && req.body.delay_minutes !== '') {
    finalDelay = Math.max(1, Math.round(Number(req.body.delay_minutes) * 60))
  } else if (req.body.interval_minutes !== undefined && req.body.interval_minutes !== null && req.body.interval_minutes !== '') {
    finalDelay = Math.max(1, Math.round(Number(req.body.interval_minutes) * 60))
  } else if (delay_seconds !== undefined && delay_seconds !== null && delay_seconds !== '') {
    finalDelay = Math.max(1, Number(delay_seconds))
  }
  const finalLimit = hourly_limit !== undefined && hourly_limit !== null && hourly_limit !== ''
    ? Math.max(1, Number(hourly_limit))
    : 40

  const scheduledAt = scheduled_at ? new Date(scheduled_at) : new Date()

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    // Insert campaign with html_body
    const { rows: campRows } = await client.query(
      `INSERT INTO campaigns
         (user_uid, subject, body, html_body, sender_name, sender_email, scheduled_at,
          delay_seconds, hourly_limit, total_recipients, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'scheduled')
       RETURNING *`,
      [
        uid, subject, body, html_body || null,
        effectiveSenderName || null,
        effectiveSenderEmail,
        scheduledAt,
        finalDelay, finalLimit, recipientsList.length,
      ]
    )
    const campaign = campRows[0]

    // Insert recipients with optional personalization fields
    for (const r of recipientsList) {
      await client.query(
        `INSERT INTO recipients (campaign_id, user_uid, email, first_name, company)
         VALUES ($1,$2,$3,$4,$5)`,
        [campaign.id, uid, r.email, r.first_name || null, r.company || null]
      )
    }

    // Insert attachments
    if (inputAttachments) {
      let attArray = inputAttachments
      if (typeof inputAttachments === 'string') {
        try { attArray = JSON.parse(inputAttachments) } catch {}
      }
      await insertAttachments(client, campaign.id, uid, attArray)
    }

    await client.query('COMMIT')

    // Queue jobs in BullMQ & PostgreSQL, and index in Elasticsearch
    await queueCampaignJobs(campaign.id).catch(console.error)

    res.status(201).json({ campaign })
  } catch (err: any) {
    await client.query('ROLLBACK')
    console.error('[Campaigns] Create error:', err.message)
    res.status(500).json({ error: 'Failed to create campaign', detail: err.message })
  } finally {
    client.release()
  }
}

/** Upload CSV/TXT recipients for a new campaign */
export async function createCampaignWithCSV(req: AuthenticatedRequest, res: Response) {
  const uid = req.user!.uid
  const file = (req as any).file as Express.Multer.File | undefined

  const {
    subject, body, html_body, attachments: inputAttachments,
    sender_name, sender_email,
    scheduled_at, delay_seconds = 30, hourly_limit = 40,
  } = req.body

  if (!subject || !body) {
    return res.status(400).json({ error: 'subject and body are required' })
  }

  if (!file) {
    return res.status(400).json({ error: 'CSV or TXT file is required' })
  }

  const parsed = parseRecipients(file.buffer, file.mimetype)

  if (!parsed.recipients.length) {
    return res.status(400).json({
      error: 'No valid email addresses found in file',
      parseErrors: parsed.errors,
    })
  }

  // Resolve sender
  let effectiveSenderName = sender_name
  let effectiveSenderEmail = sender_email
  if (!effectiveSenderEmail) {
    const defaults = await query(
      `SELECT sender_name, sender_email FROM sender_profiles
       WHERE user_uid = $1 AND is_default = TRUE LIMIT 1`,
      [uid]
    )
    if (defaults.length) {
      effectiveSenderName = defaults[0].sender_name
      effectiveSenderEmail = defaults[0].sender_email
    } else {
      const users = await query(`SELECT email FROM users WHERE uid = $1`, [uid])
      effectiveSenderEmail = users[0]?.email || 'noreply@reachinbox.ai'
    }
  }

  const scheduledAt = scheduled_at ? new Date(scheduled_at) : new Date()

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    let finalDelay = 30
    if (req.body.delay_minutes !== undefined && req.body.delay_minutes !== null && req.body.delay_minutes !== '') {
      finalDelay = Math.max(1, Math.round(Number(req.body.delay_minutes) * 60))
    } else if (req.body.interval_minutes !== undefined && req.body.interval_minutes !== null && req.body.interval_minutes !== '') {
      finalDelay = Math.max(1, Math.round(Number(req.body.interval_minutes) * 60))
    } else if (delay_seconds !== undefined && delay_seconds !== null && delay_seconds !== '') {
      finalDelay = Math.max(1, Number(delay_seconds))
    }
    const finalLimit = hourly_limit !== undefined && hourly_limit !== null && hourly_limit !== ''
      ? Math.max(1, Number(hourly_limit))
      : 40

    const { rows: campRows } = await client.query(
      `INSERT INTO campaigns
         (user_uid, subject, body, html_body, sender_name, sender_email, scheduled_at,
          delay_seconds, hourly_limit, total_recipients, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'scheduled')
       RETURNING *`,
      [
        uid, subject, body, html_body || null,
        effectiveSenderName || null, effectiveSenderEmail,
        scheduledAt, finalDelay, finalLimit, parsed.recipients.length,
      ]
    )
    const campaign = campRows[0]

    for (const r of parsed.recipients) {
      await client.query(
        `INSERT INTO recipients (campaign_id, user_uid, email, first_name, company)
         VALUES ($1,$2,$3,$4,$5)`,
        [campaign.id, uid, r.email, r.first_name || null, r.company || null]
      )
    }

    if (inputAttachments) {
      let attArray = inputAttachments
      if (typeof inputAttachments === 'string') {
        try { attArray = JSON.parse(inputAttachments) } catch {}
      }
      await insertAttachments(client, campaign.id, uid, attArray)
    }

    await client.query('COMMIT')
    await queueCampaignJobs(campaign.id).catch(console.error)

    res.status(201).json({
      campaign,
      parseResult: {
        total: parsed.recipients.length,
        duplicates: parsed.duplicates,
        skipped: parsed.skipped,
        errors: parsed.errors,
      },
    })
  } catch (err: any) {
    await client.query('ROLLBACK')
    res.status(500).json({ error: 'Failed to create campaign', detail: err.message })
  } finally {
    client.release()
  }
}

/** Pause a campaign (stops new jobs from processing) */
export async function pauseCampaign(req: AuthenticatedRequest, res: Response) {
  const { id } = req.params
  await query(
    `UPDATE campaigns SET status='paused', updated_at=NOW()
     WHERE id=$1 AND user_uid=$2`,
    [id, req.user!.uid]
  )
  res.json({ id, status: 'paused' })
}

/** Resume a paused campaign */
export async function resumeCampaign(req: AuthenticatedRequest, res: Response) {
  const id = String(req.params.id)
  await query(
    `UPDATE campaigns SET status='scheduled', updated_at=NOW()
     WHERE id=$1 AND user_uid=$2`,
    [id, req.user!.uid]
  )
  queueCampaignJobs(id).catch(console.error)
  res.json({ id, status: 'scheduled' })
}

/** Toggle or set starred status of a campaign */
export async function toggleStarCampaign(req: AuthenticatedRequest, res: Response) {
  const { id } = req.params
  const uid = req.user!.uid
  const { is_starred } = req.body || {}

  let queryText = ''
  let params: any[] = []

  if (typeof is_starred === 'boolean') {
    queryText = `UPDATE campaigns SET is_starred = $1, updated_at = NOW() WHERE id = $2 AND user_uid = $3 RETURNING *`
    params = [is_starred, id, uid]
  } else {
    queryText = `UPDATE campaigns SET is_starred = NOT is_starred, updated_at = NOW() WHERE id = $1 AND user_uid = $2 RETURNING *`
    params = [id, uid]
  }

  const rows = await query(queryText, params)
  if (!rows.length) {
    return res.status(404).json({ error: 'Campaign not found' })
  }

  res.json({ id, is_starred: Boolean(rows[0].is_starred), campaign: rows[0] })
}
