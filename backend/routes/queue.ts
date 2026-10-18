import { Response } from 'express'
import { AuthenticatedRequest } from '../middleware/auth'
import { query } from '../db/pool'
import { getBullQueueStats, emailQueue } from '../services/queue'
import { searchAllEntities } from '../services/search'

/** Queue monitor stats for the authenticated user */
export async function getQueueStats(req: AuthenticatedRequest, res: Response) {
  const uid = req.user!.uid

  // Database stats for current user
  const [dbStats] = await query(
    `SELECT
       COUNT(*) FILTER (WHERE j.status = 'pending')::int      AS pending,
       COUNT(*) FILTER (WHERE j.status = 'processing')::int   AS processing,
       COUNT(*) FILTER (WHERE j.status = 'completed')::int    AS completed,
       COUNT(*) FILTER (WHERE j.status = 'failed')::int       AS failed,
       COUNT(*)::int                                           AS total
     FROM email_jobs j
     WHERE j.user_uid = $1`,
    [uid]
  )

  // Live BullMQ metrics
  let bullStats = { waiting: 0, active: 0, delayed: 0, completed: 0, failed: 0, total: 0 }
  try {
    bullStats = await getBullQueueStats()
  } catch (err: any) {
    console.warn('[Queue] Could not fetch BullMQ stats:', err.message)
  }

  const upcomingJobs = await query(
    `SELECT
       j.id, j.run_at, j.status,
       c.subject AS campaign_subject,
       r.email   AS recipient_email
     FROM email_jobs j
     JOIN campaigns c ON c.id = j.campaign_id
     JOIN recipients r ON r.id = j.recipient_id
     WHERE j.user_uid = $1
       AND j.status = 'pending'
       AND j.run_at > NOW()
     ORDER BY j.run_at ASC
     LIMIT 20`,
    [uid]
  )

  // Active campaigns (not completed/failed)
  const activeCampaigns = await query(
    `SELECT
       c.id, c.subject, c.status, c.scheduled_at,
       c.total_recipients, c.sent_count, c.failed_count,
       c.delay_seconds, c.hourly_limit,
       COUNT(j.id) FILTER (WHERE j.status = 'pending')::int AS jobs_pending
     FROM campaigns c
     LEFT JOIN email_jobs j ON j.campaign_id = c.id
     WHERE c.user_uid = $1
       AND c.status NOT IN ('completed','failed')
     GROUP BY c.id
     ORDER BY c.created_at DESC
     LIMIT 10`,
    [uid]
  )

  res.json({
    stats: {
      ...dbStats,
      bullmq: bullStats,
    },
    bullBoardUrl: '/admin/queues',
    workerStatus: {
      status: 'operational',
      engine: 'BullMQ + Redis with PostgreSQL sync',
      maxConcurrency: Number(process.env.WORKER_CONCURRENCY) || 5,
    },
    upcomingJobs,
    activeCampaigns,
  })
}

/** Search campaigns and recipients (Elasticsearch with PostgreSQL fallback) */
export async function searchAll(req: AuthenticatedRequest, res: Response) {
  const uid = req.user!.uid
  const q = ((req.query.q as string) || '').trim()

  if (!q) return res.json({ source: 'empty', results: [], total: 0 })

  try {
    const searchData = await searchAllEntities(uid, q)
    res.json({
      source: searchData.source,
      results: searchData.hits,
      total: searchData.total,
    })
  } catch (err: any) {
    console.error('[Search] Error in search endpoint:', err.message)
    res.status(500).json({ error: 'Search failed' })
  }
}

/** Get detailed live email jobs categorized for interactive queue monitor */
export async function getQueueJobs(req: AuthenticatedRequest, res: Response) {
  const uid = req.user!.uid
  const category = ((req.query.category as string) || 'pending').toLowerCase()

  try {
    let jobs: any[] = []

    if (category === 'delayed') {
      // 1. Fetch live delayed jobs directly from BullMQ Redis
      try {
        const bullDelayed = await emailQueue.getDelayed(0, 50)
        const userDelayed = bullDelayed.filter((j) => j?.data?.userUid === uid)
        jobs = userDelayed.map((j) => ({
          id: j.id,
          recipient_email: j.data.recipientEmail,
          recipient_name: j.data.firstName || null,
          campaign_id: j.data.campaignId,
          campaign_subject: j.data.subject,
          status: 'delayed',
          run_at: new Date(j.timestamp + (j.delay || 0)).toISOString(),
          attempts: j.attemptsMade || 0,
          max_attempts: j.opts?.attempts || 3,
          delay_seconds: j.data.delaySeconds,
          hourly_limit: j.data.hourlyLimit,
          details: `BullMQ delayed slot: scheduled in ${Math.max(0, Math.round(((j.timestamp + (j.delay || 0)) - Date.now()) / 1000))}s`,
        }))
      } catch (err: any) {
        console.warn('[Queue] Failed fetching BullMQ delayed jobs:', err.message)
      }

      // Supplement with PostgreSQL jobs with run_at > NOW() if BullMQ has none
      if (jobs.length === 0) {
        const dbDelayed = await query(
          `SELECT j.id, j.run_at, j.status, j.attempts, j.max_attempts, j.error,
                  c.id as campaign_id, c.subject as campaign_subject, c.delay_seconds, c.hourly_limit,
                  r.email as recipient_email, r.first_name as recipient_name
           FROM email_jobs j
           JOIN campaigns c ON c.id = j.campaign_id
           JOIN recipients r ON r.id = j.recipient_id
           WHERE j.user_uid = $1
             AND (j.status IN ('pending', 'queued') AND j.run_at > NOW())
           ORDER BY j.run_at ASC
           LIMIT 50`,
          [uid]
        )
        jobs = dbDelayed.map((j: any) => ({
          id: j.id,
          recipient_email: j.recipient_email,
          recipient_name: j.recipient_name,
          campaign_id: j.campaign_id,
          campaign_subject: j.campaign_subject,
          status: 'delayed',
          run_at: j.run_at,
          attempts: j.attempts,
          max_attempts: j.max_attempts,
          delay_seconds: j.delay_seconds,
          hourly_limit: j.hourly_limit,
          details: `Scheduled run time: ${new Date(j.run_at).toLocaleTimeString()}`,
        }))
      }
    } else if (category === 'processing' || category === 'in-flight') {
      // Live active jobs from BullMQ + DB processing
      try {
        const bullActive = await emailQueue.getActive(0, 50)
        const userActive = bullActive.filter((j) => j?.data?.userUid === uid)
        jobs = userActive.map((j) => ({
          id: j.id,
          recipient_email: j.data.recipientEmail,
          recipient_name: j.data.firstName || null,
          campaign_id: j.data.campaignId,
          campaign_subject: j.data.subject,
          status: 'processing',
          run_at: new Date(j.timestamp).toISOString(),
          attempts: j.attemptsMade || 0,
          max_attempts: j.opts?.attempts || 3,
          delay_seconds: j.data.delaySeconds,
          hourly_limit: j.data.hourlyLimit,
          details: 'Active in BullMQ worker thread',
        }))
      } catch (err: any) {
        console.warn('[Queue] Failed fetching BullMQ active jobs:', err.message)
      }

      if (jobs.length === 0) {
        const dbProcessing = await query(
          `SELECT j.id, j.run_at, j.status, j.attempts, j.max_attempts, j.started_at,
                  c.id as campaign_id, c.subject as campaign_subject, c.delay_seconds, c.hourly_limit,
                  r.email as recipient_email, r.first_name as recipient_name
           FROM email_jobs j
           JOIN campaigns c ON c.id = j.campaign_id
           JOIN recipients r ON r.id = j.recipient_id
           WHERE j.user_uid = $1
             AND (j.status = 'processing' OR r.status = 'queued')
           ORDER BY j.started_at DESC NULLS LAST
           LIMIT 50`,
          [uid]
        )
        jobs = dbProcessing.map((j: any) => ({
          id: j.id,
          recipient_email: j.recipient_email,
          recipient_name: j.recipient_name,
          campaign_id: j.campaign_id,
          campaign_subject: j.campaign_subject,
          status: 'processing',
          run_at: j.started_at || j.run_at,
          attempts: j.attempts,
          max_attempts: j.max_attempts,
          delay_seconds: j.delay_seconds,
          hourly_limit: j.hourly_limit,
          details: 'Dispatching via SMTP worker slot',
        }))
      }
    } else if (category === 'completed' || category === 'delivered') {
      const dbCompleted = await query(
        `SELECT j.id, j.run_at, j.finished_at, j.attempts,
                c.id as campaign_id, c.subject as campaign_subject, c.delay_seconds, c.hourly_limit,
                r.email as recipient_email, r.first_name as recipient_name, r.sent_at
         FROM recipients r
         JOIN campaigns c ON c.id = r.campaign_id
         LEFT JOIN email_jobs j ON j.recipient_id = r.id
         WHERE r.user_uid = $1
           AND r.status = 'sent'
         ORDER BY r.sent_at DESC NULLS LAST
         LIMIT 50`,
        [uid]
      )
      jobs = dbCompleted.map((j: any) => ({
        id: j.id || `sent_${j.recipient_email}`,
        recipient_email: j.recipient_email,
        recipient_name: j.recipient_name,
        campaign_id: j.campaign_id,
        campaign_subject: j.campaign_subject,
        status: 'completed',
        run_at: j.sent_at || j.finished_at || j.run_at,
        finished_at: j.sent_at || j.finished_at,
        attempts: j.attempts || 1,
        max_attempts: 3,
        delay_seconds: j.delay_seconds,
        hourly_limit: j.hourly_limit,
        details: 'Delivered successfully via SMTP',
      }))
    } else if (category === 'failed') {
      const dbFailed = await query(
        `SELECT j.id, j.run_at, j.finished_at, j.attempts, j.max_attempts, j.error,
                c.id as campaign_id, c.subject as campaign_subject, c.delay_seconds, c.hourly_limit,
                r.email as recipient_email, r.first_name as recipient_name, r.error_message
         FROM recipients r
         JOIN campaigns c ON c.id = r.campaign_id
         LEFT JOIN email_jobs j ON j.recipient_id = r.id
         WHERE r.user_uid = $1
           AND (r.status = 'failed' OR (j.id IS NOT NULL AND j.status = 'failed'))
         ORDER BY r.created_at DESC
         LIMIT 50`,
        [uid]
      )
      jobs = dbFailed.map((j: any) => ({
        id: j.id || `failed_${j.recipient_email}`,
        recipient_email: j.recipient_email,
        recipient_name: j.recipient_name,
        campaign_id: j.campaign_id,
        campaign_subject: j.campaign_subject,
        status: 'failed',
        run_at: j.finished_at || j.run_at,
        attempts: j.attempts || 1,
        max_attempts: j.max_attempts || 3,
        error_message: j.error_message || j.error || 'Delivery failed',
        delay_seconds: j.delay_seconds,
        hourly_limit: j.hourly_limit,
        details: j.error_message || j.error || 'SMTP delivery failure / rate limit exhausted',
      }))
    } else {
      // Pending
      const dbPending = await query(
        `SELECT j.id, j.run_at, j.status, j.attempts, j.max_attempts,
                c.id as campaign_id, c.subject as campaign_subject, c.delay_seconds, c.hourly_limit,
                r.email as recipient_email, r.first_name as recipient_name
         FROM email_jobs j
         JOIN campaigns c ON c.id = j.campaign_id
         JOIN recipients r ON r.id = j.recipient_id
         WHERE j.user_uid = $1
           AND j.status IN ('pending', 'queued')
           AND r.status NOT IN ('sent', 'failed')
         ORDER BY j.run_at ASC
         LIMIT 50`,
        [uid]
      )
      jobs = dbPending.map((j: any) => ({
        id: j.id,
        recipient_email: j.recipient_email,
        recipient_name: j.recipient_name,
        campaign_id: j.campaign_id,
        campaign_subject: j.campaign_subject,
        status: j.status,
        run_at: j.run_at,
        attempts: j.attempts,
        max_attempts: j.max_attempts,
        delay_seconds: j.delay_seconds,
        hourly_limit: j.hourly_limit,
        details: 'Enqueued in pipeline awaiting execution',
      }))
    }

    res.json({
      category,
      count: jobs.length,
      jobs,
    })
  } catch (err: any) {
    console.error(`[Queue] Error fetching ${category} jobs:`, err.message)
    res.status(500).json({ error: 'Failed to fetch queue jobs' })
  }
}
