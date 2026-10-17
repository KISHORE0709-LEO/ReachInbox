import express, { Request, Response, NextFunction } from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import { verifyFirebaseIdToken, DecodedIdToken } from '../lib/firebase-admin'

dotenv.config({ path: '.env.local' })
dotenv.config()

const app = express()
const PORT = process.env.EXPRESS_PORT || process.env.PORT || 5000

// Middleware
app.use(
  cors({
    origin: ['http://localhost:3000', 'http://127.0.0.1:3000'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
)
app.use(express.json())

// Extend Express Request to include authenticated user
export interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken
}

// Authentication Middleware using Firebase Admin SDK
export async function authenticateFirebaseToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Missing or malformed Authorization header with Bearer token',
    })
  }

  const idToken = authHeader.split('Bearer ')[1].trim()
  const decodedToken = await verifyFirebaseIdToken(idToken)

  if (!decodedToken) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Invalid or expired Firebase ID token',
    })
  }

  // Associate request with authenticated user
  req.user = decodedToken
  next()
}

// Public health check route
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    service: 'ReachInbox Express Backend',
    time: new Date().toISOString(),
  })
})

// Protected user profile route
app.get('/api/me', authenticateFirebaseToken, (req: AuthenticatedRequest, res: Response) => {
  res.json({
    message: 'User authenticated successfully with Firebase Admin',
    user: {
      uid: req.user?.uid,
      email: req.user?.email,
      name: req.user?.name || req.user?.email?.split('@')[0],
      picture: req.user?.picture,
      authTime: req.user?.auth_time,
    },
  })
})

// In-memory campaign store keyed by user UID
interface Campaign {
  id: string
  userId: string
  subject: string
  preview: string
  recipientsCount: number
  scheduledAt: string
  status: 'Scheduled' | 'Sent' | 'Draft'
  createdAt: string
}

const userCampaignsStore: Record<string, Campaign[]> = {
  // Demo seed campaigns for testing
  default: [
    {
      id: 'seed-1',
      userId: 'default',
      subject: 'A quick idea for Northstar',
      preview: 'Thought your team might find this useful…',
      recipientsCount: 48,
      scheduledAt: 'Today, 2:30 PM',
      status: 'Scheduled',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'seed-2',
      userId: 'default',
      subject: 'Following up on our conversation',
      preview: 'Sharing the details we discussed…',
      recipientsCount: 12,
      scheduledAt: 'Today, 11:10 AM',
      status: 'Sent',
      createdAt: new Date().toISOString(),
    },
  ],
}

// Protected: Get campaigns associated with the authenticated user
app.get('/api/campaigns', authenticateFirebaseToken, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.uid || 'anonymous'
  const userCampaigns = userCampaignsStore[userId] || userCampaignsStore['default'] || []
  res.json({
    userId,
    campaigns: userCampaigns,
  })
})

// Protected: Create a campaign associated with the authenticated user
app.post('/api/campaigns', authenticateFirebaseToken, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.uid
  if (!userId) {
    return res.status(401).json({ error: 'User UID missing' })
  }

  const { subject, body, recipients, scheduledAt } = req.body
  const newCampaign: Campaign = {
    id: `camp_${Date.now()}`,
    userId,
    subject: subject || 'Untitled Outreach',
    preview: (body || '').slice(0, 80),
    recipientsCount: Array.isArray(recipients) ? recipients.length : 1,
    scheduledAt: scheduledAt || 'Scheduled now',
    status: 'Scheduled',
    createdAt: new Date().toISOString(),
  }

  if (!userCampaignsStore[userId]) {
    userCampaignsStore[userId] = []
  }
  userCampaignsStore[userId].unshift(newCampaign)

  res.status(201).json({
    message: 'Campaign created and associated with authenticated user',
    campaign: newCampaign,
  })
})

// Start server
if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`[ReachInbox Express Server] Running on http://localhost:${PORT}`)
  })
}

export default app
