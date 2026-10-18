import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
dotenv.config()

import express, { Request, Response } from 'express'
import cors from 'cors'
import { runMigrations } from './db/migrate'
import { startWorker } from './services/worker'
import { authenticateFirebaseToken } from './middleware/auth'
import { serverAdapter } from './services/queue'
import { initElasticsearch } from './services/search'
import {
  upsertUser,
  getSenderProfiles,
  createSenderProfile,
  deleteSenderProfile,
} from './routes/users'
import {
  listCampaigns,
  getCampaign,
  createCampaign,
  createCampaignWithCSV,
  pauseCampaign,
  resumeCampaign,
  toggleStarCampaign,
  upload,
} from './routes/campaigns'
import { handleWritingAssistant, handleRephraseEmail } from './routes/writing'
import { getQueueStats, getQueueJobs, searchAll, retryJob, retryAllFailed } from './routes/queue'
import {
  attachmentUpload,
  handleUploadAttachments,
  downloadAttachment,
  previewAttachment,
} from './routes/attachments'
import {
  getSlackStatus,
  getSlackOAuthUrl,
  handleSlackOAuthCallback,
  disconnectSlack,
  testSlackNotification,
} from './routes/slack'

const app = express()
const PORT = Number(process.env.EXPRESS_PORT) || Number(process.env.PORT) || 5000

// ─── Middleware ────────────────────────────────────────────────────────────
const allowedOrigins = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []),
]

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (curl, Postman, server-to-server)
      if (!origin) return callback(null, true)
      if (allowedOrigins.includes(origin)) return callback(null, true)
      return callback(new Error(`CORS: origin ${origin} not allowed`))
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
)
app.use(express.json({ limit: '5mb' }))
app.use(express.urlencoded({ extended: true }))

// ─── Public routes ─────────────────────────────────────────────────────────
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    service: 'ReachInbox Express Backend',
    time: new Date().toISOString(),
    version: '2.0.0',
    bullBoard: '/admin/queues',
  })
})

// Slack OAuth redirect callback (public endpoint from Slack)
app.get('/api/slack/callback', handleSlackOAuthCallback)

// Protected Bull Board dashboard for queue monitoring
app.use('/admin/queues', serverAdapter.getRouter())

// ─── Protected routes ──────────────────────────────────────────────────────
// All routes below require a valid Firebase ID token
app.use('/api/me', authenticateFirebaseToken)
app.use('/api/sender-profiles', authenticateFirebaseToken)
app.use('/api/campaigns', authenticateFirebaseToken)
app.use('/api/queue', authenticateFirebaseToken)
app.use('/api/search', authenticateFirebaseToken)
app.use('/api/slack', authenticateFirebaseToken)
app.use('/api/writing-assistant', authenticateFirebaseToken)
app.use('/api/smart-compose', authenticateFirebaseToken)
app.use('/api/attachments', authenticateFirebaseToken)

// User / auth
app.get('/api/me', upsertUser)

// Sender profiles
app.get('/api/sender-profiles', getSenderProfiles)
app.post('/api/sender-profiles', createSenderProfile)
app.delete('/api/sender-profiles/:id', deleteSenderProfile)

// Slack integration
app.get('/api/slack/status', getSlackStatus)
app.get('/api/slack/oauth-url', getSlackOAuthUrl)
app.post('/api/slack/disconnect', disconnectSlack)
app.post('/api/slack/test', testSlackNotification)

// Campaigns — JSON body creation
app.get('/api/campaigns', listCampaigns)
app.get('/api/campaigns/:id', getCampaign)
app.post('/api/campaigns', createCampaign)
app.post('/api/campaigns/upload', upload.single('file'), createCampaignWithCSV)
app.patch('/api/campaigns/:id/pause', pauseCampaign)
app.patch('/api/campaigns/:id/resume', resumeCampaign)
app.patch('/api/campaigns/:id/star', toggleStarCampaign)

// Attachments
app.post('/api/attachments/upload', attachmentUpload.array('files', 10), handleUploadAttachments)
app.get('/api/attachments/:id/download', downloadAttachment)
app.get('/api/attachments/:id/preview', previewAttachment)

// Smart Compose Writing Assistant
app.post('/api/writing-assistant', handleWritingAssistant)
app.post('/api/writing-assistant/rephrase', handleRephraseEmail)
app.post('/api/smart-compose', handleWritingAssistant)

// Queue monitor & Retry
app.get('/api/queue/stats', getQueueStats)
app.get('/api/queue/jobs', getQueueJobs)
app.post('/api/queue/retry/:id', retryJob)
app.post('/api/queue/retry-all-failed', retryAllFailed)

// Search
app.get('/api/search', searchAll)

// ─── Bootstrap ────────────────────────────────────────────────────────────
async function bootstrap() {
  await runMigrations()
  await initElasticsearch().catch(() => {})
  startWorker()

  if (process.env.NODE_ENV !== 'test') {
    app.listen(PORT, () => {
      console.log(`[ReachInbox] Backend listening on http://localhost:${PORT}`)
      console.log(`[ReachInbox] Health: http://localhost:${PORT}/api/health`)
      console.log(`[ReachInbox] Bull Board: http://localhost:${PORT}/admin/queues`)
    })
  }
}

bootstrap().catch((err) => {
  console.error('[ReachInbox] Fatal startup error:', err)
  process.exit(1)
})

export default app
