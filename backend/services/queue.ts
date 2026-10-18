import { Queue, Worker, Job, DelayedError } from 'bullmq'
import { createBullBoard } from '@bull-board/api'
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter'
import { ExpressAdapter } from '@bull-board/express'
import { redis, checkAndIncrementHourlyLimit, checkAndEnforceDelay } from './redis'
import { pool, query } from '../db/pool'
import { sendEmail } from './mailer'
import { sendRateLimitExceededAlert } from './slack'
import { updateRecipientSearchStatus, updateCampaignSearchStatus } from './search'

export const EMAIL_QUEUE_NAME = 'email-queue'

export interface EmailJobData {
  campaignId: string
  recipientId: string
  userUid: string
  recipientEmail: string
  firstName?: string | null
  company?: string | null
  subject: string
  body: string
  senderName: string
  senderEmail: string
  delaySeconds: number
  hourlyLimit: number
}

// ─── BullMQ Queue ──────────────────────────────────────────────────────────
export const emailQueue = new Queue<EmailJobData>(EMAIL_QUEUE_NAME, {
  connection: redis as any,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 10000,
    },
    removeOnComplete: {
      age: 24 * 3600, // keep 24 hours
      count: 1000,
    },
    removeOnFail: {
      age: 7 * 24 * 3600, // keep 7 days
    },
  },
})

// ─── Bull Board Express Adapter ───────────────────────────────────────────
export const serverAdapter = new ExpressAdapter()
serverAdapter.setBasePath('/admin/queues')

createBullBoard({
  queues: [new BullMQAdapter(emailQueue)],
  serverAdapter,
})

// ─── BullMQ Worker ────────────────────────────────────────────────────────
const WORKER_CONCURRENCY = Math.max(1, Number(process.env.WORKER_CONCURRENCY) || 5)

export let emailWorker: Worker<EmailJobData> | null = null

export function startEmailWorker(): Worker<EmailJobData> {
  if (emailWorker) return emailWorker

  console.log(`[BullMQ] Starting email worker (concurrency: ${WORKER_CONCURRENCY})...`)

  emailWorker = new Worker<EmailJobData>(
    EMAIL_QUEUE_NAME,
    async (job: Job<EmailJobData>) => {
      const data = job.data

      // 1. Check campaign status from PostgreSQL
      const campaignRows = await query<{ status: string; subject: string }>(
        `SELECT status, subject FROM campaigns WHERE id = $1`,
        [data.campaignId]
      )
      if (campaignRows.length === 0) {
        console.warn(`[BullMQ] Campaign ${data.campaignId} deleted; dropping job.`)
        return { skipped: true, reason: 'Campaign deleted' }
      }

      const campaign = campaignRows[0]
      if (campaign.status === 'paused') {
        console.log(`[BullMQ] Campaign ${data.campaignId} is paused. Rescheduling job.`)
        await job.moveToDelayed(Date.now() + 60000, job.token)
        throw new DelayedError('Campaign paused – rescheduled 60s')
      }

      // 2. Check per-sender minimum delay
      const delayCheck = await checkAndEnforceDelay(data.senderEmail, data.delaySeconds)
      if (!delayCheck.allowed) {
        // Delay not satisfied yet; reschedule for remaining time
        console.log(
          `[BullMQ] Delay enforcement: waiting ${delayCheck.waitMs}ms for sender ${data.senderEmail}`
        )
        await job.moveToDelayed(Date.now() + Math.max(delayCheck.waitMs, 1000), job.token)
        throw new DelayedError(`Min-delay not met – rescheduled ${delayCheck.waitMs}ms`)
      }

      // 3. Check per-sender hourly rate limit
      const limitCheck = await checkAndIncrementHourlyLimit(
        data.senderEmail,
        data.hourlyLimit || 40
      )

      if (!limitCheck.allowed) {
        // Hourly limit reached!
        const rescheduleMs = limitCheck.resetInSeconds * 1000
        console.warn(
          `[BullMQ] Hourly limit (${limitCheck.limit}/hr) reached for ${data.senderEmail}. Rescheduling job by ${limitCheck.resetInSeconds}s.`
        )

        // Trigger real Slack notification
        await sendRateLimitExceededAlert(
          data.userUid,
          data.senderEmail,
          limitCheck.limit,
          campaign.subject || data.subject
        ).catch((err) => console.error('[BullMQ] Slack alert failed:', err.message))

        // Safely move job to delayed without failing or dropping
        await job.moveToDelayed(Date.now() + rescheduleMs, job.token)
        throw new DelayedError(`Rate-limited – rescheduled ${limitCheck.resetInSeconds}s`)
      }

      // 4. Personalize message body
      let personalizedBody = data.body
      if (data.firstName) {
        personalizedBody = personalizedBody.replace(/\{\{\s*first_name\s*\}\}/gi, data.firstName)
      }
      if (data.company) {
        personalizedBody = personalizedBody.replace(/\{\{\s*company\s*\}\}/gi, data.company)
      }
      personalizedBody = personalizedBody.replace(/\{\{\s*email\s*\}\}/gi, data.recipientEmail)

      // 5. Send Email via Mailer (Ethereal test SMTP or Production SMTP)
      const fromHeader = data.senderName
        ? `"${data.senderName}" <${data.senderEmail}>`
        : data.senderEmail

      const result = await sendEmail({
        from: fromHeader,
        to: data.recipientEmail,
        subject: data.subject,
        text: personalizedBody,
      })

      // 6. Idempotent status update in PostgreSQL
      if (result.success) {
        await query(
          `UPDATE recipients
           SET status = 'sent', sent_at = NOW(), error_message = NULL
           WHERE id = $1`,
          [data.recipientId]
        )

        await query(
          `UPDATE campaigns
           SET sent_count = sent_count + 1, updated_at = NOW()
           WHERE id = $1`,
          [data.campaignId]
        )

        // Update Elasticsearch status to 'sent'
        updateRecipientSearchStatus(data.recipientId, 'sent').catch(() => {})

        // Check if campaign is now complete
        const stats = await query<{
          total_recipients: number
          sent_count: number
          failed_count: number
        }>(
          `SELECT total_recipients, sent_count, failed_count FROM campaigns WHERE id = $1`,
          [data.campaignId]
        )
        if (stats[0] && stats[0].sent_count + stats[0].failed_count >= stats[0].total_recipients) {
          await query(
            `UPDATE campaigns SET status = 'completed', updated_at = NOW() WHERE id = $1`,
            [data.campaignId]
          )
          updateCampaignSearchStatus(data.campaignId, 'completed').catch(() => {})
        }

        // Audit event
        await query(
          `INSERT INTO audit_events (user_uid, event_type, entity_type, entity_id, metadata)
           VALUES ($1, 'email_sent', 'recipient', $2, $3)`,
          [
            data.userUid,
            data.recipientId,
            JSON.stringify({
              email: data.recipientEmail,
              previewUrl: result.previewUrl,
              messageId: result.messageId,
            }),
          ]
        )

        return { success: true, messageId: result.messageId, previewUrl: result.previewUrl }
      } else {
        // Send failed
        await query(
          `UPDATE recipients
           SET status = 'failed', error_message = $1
           WHERE id = $2`,
          [result.error || 'SMTP delivery failure', data.recipientId]
        )

        await query(
          `UPDATE campaigns
           SET failed_count = failed_count + 1, updated_at = NOW()
           WHERE id = $1`,
          [data.campaignId]
        )

        // Update Elasticsearch status to 'failed'
        updateRecipientSearchStatus(data.recipientId, 'failed', result.error).catch(() => {})

        throw new Error(result.error || 'Email dispatch failed')
      }
    },
    {
      connection: redis as any,
      concurrency: WORKER_CONCURRENCY,
    }
  )

  emailWorker.on('completed', (job: Job) => {
    console.log(`[BullMQ] Job ${job.id} completed successfully`)
  })

  emailWorker.on('failed', (job: Job | undefined, err: Error) => {
    console.error(`[BullMQ] Job ${job?.id} failed:`, err.message)
  })

  emailWorker.on('error', (err: Error) => {
    console.error('[BullMQ] Worker encountered error:', err.message)
  })

  return emailWorker
}

/**
 * Get comprehensive queue statistics for BullMQ
 */
export async function getBullQueueStats() {
  const [waiting, active, delayed, completed, failed] = await Promise.all([
    emailQueue.getWaitingCount(),
    emailQueue.getActiveCount(),
    emailQueue.getDelayedCount(),
    emailQueue.getCompletedCount(),
    emailQueue.getFailedCount(),
  ])

  return {
    waiting,
    active,
    delayed,
    completed,
    failed,
    total: waiting + active + delayed + completed + failed,
  }
}
