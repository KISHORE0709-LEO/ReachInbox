/**
 * PostgreSQL-native job worker.
 *
 * Polls the `email_jobs` table for pending/due jobs and processes them
 * with per-campaign rate limiting (hourly_limit + delay_seconds from the campaign).
 * No Redis required — state is fully in PostgreSQL.
 */
import { pool, query } from '../db/pool'
import { sendEmail } from './mailer'
import { emailQueue, startEmailWorker } from './queue'
import { indexCampaign } from './search'

const POLL_INTERVAL_MS = 5000  // How often to poll for new jobs
const MAX_CONCURRENCY = 3       // Max jobs processed simultaneously

// NOTE: Email sending is handled exclusively by the BullMQ worker (services/queue.ts).
// This PostgreSQL worker only queues jobs and monitors for stalled jobs that need
// to be re-enqueued into BullMQ (e.g. after a restart where BullMQ lost them).

interface Job {
  id: string
  campaign_id: string
  recipient_id: string
  user_uid: string
  status: string
  attempts: number
  max_attempts: number
  run_at: string
}

interface Campaign {
  id: string
  subject: string
  body: string
  sender_name: string
  sender_email: string
  delay_seconds: number
  hourly_limit: number
}

interface Recipient {
  id: string
  email: string
  first_name: string | null
  company: string | null
}

/** Rate limiter: tracks sends per campaign in the current hour window */
const hourlySendCount = new Map<string, { count: number; windowStart: number }>()

function checkHourlyLimit(campaignId: string, limit: number): boolean {
  const now = Date.now()
  const windowMs = 60 * 60 * 1000
  const entry = hourlySendCount.get(campaignId)

  if (!entry || now - entry.windowStart > windowMs) {
    hourlySendCount.set(campaignId, { count: 0, windowStart: now })
    return true // fresh window, allowed
  }

  if (entry.count >= limit) return false // rate limited

  return true
}

function incrementHourlySend(campaignId: string) {
  const entry = hourlySendCount.get(campaignId)
  if (entry) entry.count++
}

/** Claim up to N pending jobs atomically using SELECT FOR UPDATE SKIP LOCKED */
async function claimJobs(limit: number): Promise<Job[]> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { rows } = await client.query<Job>(
      `SELECT * FROM email_jobs
       WHERE status = 'pending'
         AND run_at <= NOW()
       ORDER BY run_at ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [limit]
    )
    if (rows.length > 0) {
      const ids = rows.map((r) => r.id)
      await client.query(
        `UPDATE email_jobs
         SET status = 'processing', started_at = NOW()
         WHERE id = ANY($1::uuid[])`,
        [ids]
      )
    }
    await client.query('COMMIT')
    return rows
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

async function getCampaign(id: string): Promise<Campaign | null> {
  const rows = await query<Campaign>(
    `SELECT id, subject, body, sender_name, sender_email, delay_seconds, hourly_limit
     FROM campaigns WHERE id = $1`,
    [id]
  )
  return rows[0] || null
}

async function getRecipient(id: string): Promise<Recipient | null> {
  const rows = await query<Recipient>(
    `SELECT id, email, first_name, company FROM recipients WHERE id = $1`,
    [id]
  )
  return rows[0] || null
}

function personalizeBody(template: string, recipient: Recipient): string {
  return template
    .replace(/\{\{first_name\}\}/gi, recipient.first_name || 'there')
    .replace(/\{\{company\}\}/gi, recipient.company || 'your company')
    .replace(/\{\{email\}\}/gi, recipient.email)
}

async function completeJob(jobId: string, recipientId: string, campaignId: string) {
  await pool.query(
    `UPDATE email_jobs SET status='completed', finished_at=NOW() WHERE id=$1`,
    [jobId]
  )
  await pool.query(
    `UPDATE recipients SET status='sent', sent_at=NOW() WHERE id=$1`,
    [recipientId]
  )
  await pool.query(
    `UPDATE campaigns SET sent_count = sent_count + 1, updated_at=NOW() WHERE id=$1`,
    [campaignId]
  )
}

async function failJob(jobId: string, recipientId: string, campaignId: string, error: string, attempts: number, maxAttempts: number, delay: number) {
  if (attempts >= maxAttempts) {
    // Permanently failed
    await pool.query(
      `UPDATE email_jobs SET status='failed', finished_at=NOW(), error=$2, attempts=$3 WHERE id=$1`,
      [jobId, error, attempts]
    )
    await pool.query(
      `UPDATE recipients SET status='failed', error_message=$2 WHERE id=$1`,
      [recipientId, error]
    )
    await pool.query(
      `UPDATE campaigns SET failed_count = failed_count + 1, updated_at=NOW() WHERE id=$1`,
      [campaignId]
    )
  } else {
    // Retry with exponential back-off
    const backoff = Math.pow(2, attempts) * 60  // 60s, 120s, 240s
    await pool.query(
      `UPDATE email_jobs
       SET status='pending', attempts=$2, error=$3,
           run_at = NOW() + ($4 || ' seconds')::INTERVAL
       WHERE id=$1`,
      [jobId, attempts, error, backoff]
    )
  }
}

async function processJob(job: Job): Promise<void> {
  const campaign = await getCampaign(job.campaign_id)
  const recipient = await getRecipient(job.recipient_id)

  if (!campaign || !recipient) {
    await pool.query(
      `UPDATE email_jobs SET status='failed', finished_at=NOW(), error='Campaign or recipient not found' WHERE id=$1`,
      [job.id]
    )
    return
  }

  // Check hourly rate limit for this campaign
  if (!checkHourlyLimit(job.campaign_id, campaign.hourly_limit)) {
    // Re-queue to run after current hour window
    const nextWindow = new Date(Date.now() + 60 * 60 * 1000)
    await pool.query(
      `UPDATE email_jobs SET status='pending', run_at=$2 WHERE id=$1`,
      [job.id, nextWindow]
    )
    console.log(`[Worker] Campaign ${job.campaign_id} rate-limited; rescheduled job ${job.id}`)
    return
  }

  const personalizedBody = personalizeBody(campaign.body, recipient)
  const fromAddress = campaign.sender_name
    ? `"${campaign.sender_name}" <${campaign.sender_email}>`
    : campaign.sender_email

  const result = await sendEmail({
    from: fromAddress,
    to: recipient.email,
    subject: campaign.subject,
    text: personalizedBody,
  })

  if (result.success) {
    incrementHourlySend(job.campaign_id)
    await completeJob(job.id, job.recipient_id, job.campaign_id)
    console.log(`[Worker] ✓ Sent to ${recipient.email} (job ${job.id})`)

    // Respect delay between sends within same campaign
    if (campaign.delay_seconds > 0) {
      await new Promise((r) => setTimeout(r, campaign.delay_seconds * 1000))
    }
  } else {
    const newAttempts = job.attempts + 1
    await failJob(
      job.id, job.recipient_id, job.campaign_id,
      result.error || 'Unknown error',
      newAttempts, job.max_attempts, campaign.delay_seconds
    )
    console.warn(`[Worker] ✗ Failed to send to ${recipient.email}: ${result.error}`)
  }
}

let _workerRunning = false

export async function startWorker() {
  if (_workerRunning) return
  _workerRunning = true

  // Start BullMQ Worker — this is the ONLY sender of emails
  try {
    startEmailWorker()
  } catch (err: any) {
    console.warn('[BullMQ] Worker start warning:', err.message)
  }

  console.log(`[Worker] Started — polling every ${POLL_INTERVAL_MS / 1000}s for stalled jobs`)

  const tick = async () => {
    if (!_workerRunning) return
    try {
      // Only re-enqueue jobs that are stuck in 'pending' state but not in BullMQ
      // (happens after restart if Redis was flushed)
      await reEnqueueStalledJobs()
    } catch (err: any) {
      console.error('[Worker] Poll error:', err.message)
    }
    setTimeout(tick, POLL_INTERVAL_MS)
  }

  setTimeout(tick, 2000) // slight startup delay
}

export function stopWorker() {
  _workerRunning = false
  console.log('[Worker] Stopped')
}

/**
 * Re-enqueue pending DB jobs that aren't in BullMQ (after Redis flush / restart).
 * BullMQ is the source of truth for delivery; PostgreSQL is the persistence layer.
 */
async function reEnqueueStalledJobs() {
  // Only find genuinely stalled/orphaned jobs (> 2 minutes past run_at) whose recipients haven't completed
  const { rows: stalledJobs } = await pool.query(
    `SELECT j.*, r.email, r.first_name, r.company,
            c.subject, c.body, c.html_body, c.sender_name, c.sender_email,
            c.delay_seconds, c.hourly_limit, c.user_uid as campaign_user_uid
     FROM email_jobs j
     JOIN recipients r ON r.id = j.recipient_id
     JOIN campaigns c ON c.id = j.campaign_id
     WHERE j.status = 'pending'
       AND r.status NOT IN ('sent', 'failed')
       AND j.run_at <= NOW() - INTERVAL '2 minutes'
     LIMIT 20`
  )

  if (stalledJobs.length === 0) return

  const { emailQueue } = await import('./queue')
  let requeued = 0

  for (const job of stalledJobs) {
    try {
      // Mark as queued immediately to prevent repeated re-enqueueing on every poll tick
      await pool.query(
        `UPDATE email_jobs SET status = 'queued' WHERE id = $1`,
        [job.id]
      )
      await emailQueue.add(
        `send_${job.recipient_id}`,
        {
          campaignId: job.campaign_id,
          recipientId: job.recipient_id,
          userUid: job.user_uid,
          recipientEmail: job.email,
          firstName: job.first_name,
          company: job.company,
          subject: job.subject,
          body: job.body,
          htmlBody: job.html_body,
          senderName: job.sender_name || 'ReachInbox',
          senderEmail: job.sender_email,
          delaySeconds: job.delay_seconds ?? 30,
          hourlyLimit: job.hourly_limit ?? 40,
        },
        {
          jobId: `email_${job.recipient_id}`, // idempotent — won't duplicate
          delay: Math.max(0, new Date(job.run_at).getTime() - Date.now()),
        }
      )
      requeued++
    } catch {
      // Job already exists in BullMQ — that's fine
    }
  }

  if (requeued > 0) {
    console.log(`[Worker] Re-enqueued ${requeued} stalled job(s) into BullMQ`)
  }
}

/** Queue jobs for a campaign's recipients, starting at scheduled_at, staggered by delay_seconds */
export async function queueCampaignJobs(campaignId: string) {
  const client = await pool.connect()
  try {
    // Get campaign info
    const { rows: campaigns } = await client.query(
      `SELECT id, user_uid, subject, body, html_body, sender_name, sender_email, scheduled_at, delay_seconds, hourly_limit
       FROM campaigns WHERE id = $1`,
      [campaignId]
    )
    if (!campaigns.length) throw new Error('Campaign not found')
    const campaign = campaigns[0]
    const baseTime = new Date(campaign.scheduled_at).getTime()
    const delayMs = (campaign.delay_seconds ?? 30) * 1000

    // Get pending recipients (no job yet)
    const { rows: recipients } = await client.query(
      `SELECT r.id, r.user_uid, r.email, r.first_name, r.company
       FROM recipients r
       LEFT JOIN email_jobs j ON j.recipient_id = r.id
       WHERE r.campaign_id = $1
         AND r.status = 'pending'
         AND j.id IS NULL`,
      [campaignId]
    )

    if (!recipients.length) {
      console.log(`[Worker] No un-queued recipients for campaign ${campaignId}`)
      return
    }

    // Insert jobs staggered by delay
    await client.query('BEGIN')
    for (let i = 0; i < recipients.length; i++) {
      const r = recipients[i]
      const runAt = new Date(baseTime + i * delayMs)
      await client.query(
        `INSERT INTO email_jobs (campaign_id, recipient_id, user_uid, run_at, status)
         VALUES ($1, $2, $3, $4, 'queued')
         ON CONFLICT (recipient_id) DO UPDATE SET status = 'queued', run_at = EXCLUDED.run_at`,
        [campaignId, r.id, r.user_uid, runAt]
      )
      await client.query(
        `UPDATE recipients SET status = 'queued' WHERE id = $1`,
        [r.id]
      )

      // Add to BullMQ emailQueue with persistent delayed scheduling & idempotency key
      try {
        const delayFromNow = Math.max(0, runAt.getTime() - Date.now())
        await emailQueue.add(
          `send_${r.id}`,
          {
            campaignId,
            recipientId: r.id,
            userUid: r.user_uid,
            recipientEmail: r.email,
            firstName: r.first_name,
            company: r.company,
            subject: campaign.subject,
            body: campaign.body,
            htmlBody: campaign.html_body,
            senderName: campaign.sender_name || 'ReachInbox',
            senderEmail: campaign.sender_email,
            delaySeconds: campaign.delay_seconds ?? 30,
            hourlyLimit: campaign.hourly_limit ?? 40,
          },
          {
            jobId: `email_${r.id}`, // Idempotency
            delay: delayFromNow,
          }
        )
      } catch (queueErr: any) {
        console.warn(`[BullMQ] Failed to add job to BullMQ queue:`, queueErr.message)
      }
    }

    await client.query(
      `UPDATE campaigns SET status = 'scheduled', updated_at = NOW() WHERE id = $1`,
      [campaignId]
    )
    await client.query('COMMIT')
    console.log(`[Worker] Queued ${recipients.length} jobs in BullMQ & PostgreSQL for campaign ${campaignId}`)

    // Index campaign & recipients in search
    indexCampaign(
      {
        id: campaign.id,
        user_uid: campaign.user_uid,
        subject: campaign.subject,
        body: campaign.body,
        sender_email: campaign.sender_email,
        status: 'scheduled',
      },
      recipients.map((r: any) => ({ id: r.id, email: r.email, status: 'queued' }))
    ).catch(() => {})
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}
