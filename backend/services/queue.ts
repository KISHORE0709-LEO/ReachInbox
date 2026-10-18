import { Queue, Worker, Job, DelayedError } from 'bullmq'
import { createBullBoard } from '@bull-board/api'
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter'
import { ExpressAdapter } from '@bull-board/express'
import { redis, checkAndIncrementHourlyLimit, acquireSenderDispatchSlot, releaseSenderDispatchSlot } from './redis'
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
  htmlBody?: string | null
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
    async (job: Job<EmailJobData>, token?: string) => {
      const data = job.data
      const lockToken = token || (job as any).token

      // 0. Idempotency guard: prevent duplicate processing & duplicate sends
      const recipientStatus = await query<{ status: string }>(
        `SELECT status FROM recipients WHERE id = $1`,
        [data.recipientId]
      )
      if (recipientStatus.length && recipientStatus[0].status === 'sent') {
        console.log(`[BullMQ] Recipient ${data.recipientId} (${data.recipientEmail}) already sent. Skipping duplicate send.`)
        return { success: true, duplicateSkipped: true }
      }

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
        await job.moveToDelayed(Date.now() + 60000, lockToken)
        const err = new DelayedError('Campaign paused – rescheduled 60s')
        err.name = 'DelayedError'
        throw err
      }

      // 2. Check per-sender minimum delay & concurrency serialization
      const delayCheck = await acquireSenderDispatchSlot(data.senderEmail, data.delaySeconds, job.id)
      if (!delayCheck.allowed) {
        const rescheduleMs = Math.max(delayCheck.waitMs, 1000)
        console.log(
          `[BullMQ] Enforcing minimum delay (${data.delaySeconds}s): rescheduling job for ${data.senderEmail} by ${rescheduleMs}ms`
        )
        await job.moveToDelayed(Date.now() + rescheduleMs, lockToken)
        const err = new DelayedError(`Min-delay ${data.delaySeconds}s – rescheduled ${rescheduleMs}ms`)
        err.name = 'DelayedError'
        throw err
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

        // Release the dispatch slot since this job is not sending now
        await releaseSenderDispatchSlot(data.senderEmail, false)

        // Trigger real Slack notification
        await sendRateLimitExceededAlert(
          data.userUid,
          data.senderEmail,
          limitCheck.limit,
          campaign.subject || data.subject
        ).catch((err) => console.error('[BullMQ] Slack alert failed:', err.message))

        // Safely move job to delayed without failing or dropping
        await job.moveToDelayed(Date.now() + rescheduleMs, lockToken)
        const err = new DelayedError(`Rate-limited – rescheduled ${limitCheck.resetInSeconds}s`)
        err.name = 'DelayedError'
        throw err
      }

      // 4. Personalize message subject and body safely handling missing fields
      const personalize = (template: string) => {
        if (!template) return ''
        const firstName = (data.firstName || '').trim()
        const company = (data.company || '').trim()
        const email = (data.recipientEmail || '').trim()
        return template
          .replace(/\{\{\s*(?:first_name|name)\s*\}\}/gi, firstName)
          .replace(/\{\{\s*company\s*\}\}/gi, company)
          .replace(/\{\{\s*email\s*\}\}/gi, email)
      }

      const personalizedSubject = personalize(data.subject)
      const personalizedBody = personalize(data.body)

      // Retrieve HTML body and attachments from DB for campaign
      const campDetails = await query<{ html_body: string | null }>(
        `SELECT html_body FROM campaigns WHERE id = $1`,
        [data.campaignId]
      )
      const rawHtml = data.htmlBody || campDetails[0]?.html_body || null
      const personalizedHtml = rawHtml ? personalize(rawHtml) : undefined

      const attRows = await query<{
        original_name: string
        file_path: string
        mime_type: string
      }>(
        `SELECT original_name, file_path, mime_type FROM attachments WHERE campaign_id = $1`,
        [data.campaignId]
      )
      const mailAttachments = attRows.map((a) => ({
        filename: a.original_name,
        path: a.file_path,
        contentType: a.mime_type,
      }))

      // 5. Send Email via Mailer (Ethereal test SMTP or Production SMTP)
      const fromHeader = data.senderName
        ? `"${data.senderName}" <${data.senderEmail}>`
        : data.senderEmail

      // Mark email_job as processing in PostgreSQL
      await query(
        `UPDATE email_jobs SET status = 'processing', started_at = NOW()
         WHERE recipient_id = $1 AND status != 'completed'`,
        [data.recipientId]
      ).catch(() => {})

      let result
      try {
        result = await sendEmail({
          from: fromHeader,
          to: data.recipientEmail,
          subject: personalizedSubject,
          text: personalizedBody,
          html: personalizedHtml,
          attachments: mailAttachments.length ? mailAttachments : undefined,
        })
      } finally {
        await releaseSenderDispatchSlot(data.senderEmail, result?.success ?? false)
      }

      // 6. Idempotent status update in PostgreSQL
      if (result.success) {
        await query(
          `UPDATE recipients
           SET status = 'sent', sent_at = NOW(), preview_url = $2, error_message = NULL, error_detail = NULL
           WHERE id = $1 AND status != 'sent'`,
          [data.recipientId, result.previewUrl || null]
        )

        // Mathematically synchronized counts from recipients table
        await query(
          `UPDATE campaigns
           SET sent_count = (SELECT COUNT(*) FROM recipients WHERE campaign_id = $1 AND status = 'sent'),
               failed_count = (SELECT COUNT(*) FROM recipients WHERE campaign_id = $1 AND status = 'failed'),
               updated_at = NOW()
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
              attachmentCount: mailAttachments.length,
            }),
          ]
        )

        // Mark email_job as completed in PostgreSQL
        await query(
          `UPDATE email_jobs SET status = 'completed', finished_at = NOW()
           WHERE recipient_id = $1`,
          [data.recipientId]
        ).catch(() => {}) // non-critical

        return { success: true, messageId: result.messageId, previewUrl: result.previewUrl }
      } else {
        // Send failed
        await query(
          `UPDATE recipients
           SET status = 'failed', error_message = $1, error_detail = $2
           WHERE id = $3`,
          [result.error || 'SMTP delivery failure', result.error || null, data.recipientId]
        )

        await query(
          `UPDATE campaigns
           SET sent_count = (SELECT COUNT(*) FROM recipients WHERE campaign_id = $1 AND status = 'sent'),
               failed_count = (SELECT COUNT(*) FROM recipients WHERE campaign_id = $1 AND status = 'failed'),
               updated_at = NOW()
           WHERE id = $1`,
          [data.campaignId]
        )

        // Update Elasticsearch status to 'failed'
        updateRecipientSearchStatus(data.recipientId, 'failed', result.error).catch(() => {})

        // Mark email_job as failed in PostgreSQL
        await query(
          `UPDATE email_jobs SET status = 'failed', finished_at = NOW(), error = $1
           WHERE recipient_id = $2 AND status != 'completed'`,
          [result.error || 'SMTP delivery failure', data.recipientId]
        ).catch(() => {}) // non-critical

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
