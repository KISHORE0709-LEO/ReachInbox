import { Response } from 'express'
import { AuthenticatedRequest } from '../middleware/auth'
import { query } from '../db/pool'
import { getBullQueueStats } from '../services/queue'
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
