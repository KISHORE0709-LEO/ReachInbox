import { NextRequest, NextResponse } from 'next/server'
import { verifyFirebaseIdToken } from '@/lib/firebase-admin'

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

// In-memory campaign cache for fallback route
const campaignsStore: Record<string, Campaign[]> = {
  default: [
    {
      id: 'seed-1',
      userId: 'default',
      subject: 'A quick idea for Northstar',
      preview: 'Thought your team might find this useful. We recently helped a similar team double conversion…',
      recipientsCount: 48,
      scheduledAt: 'Today, 2:30 PM',
      status: 'Scheduled',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'seed-2',
      userId: 'default',
      subject: 'Following up on our conversation',
      preview: 'Sharing the details we discussed regarding automated email sequences, pacing, and inbox safety…',
      recipientsCount: 12,
      scheduledAt: 'Today, 11:10 AM',
      status: 'Sent',
      createdAt: new Date().toISOString(),
    },
  ],
}

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get('authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return NextResponse.json(
      { error: 'Unauthorized', message: 'Missing Authorization header with Bearer token' },
      { status: 401 }
    )
  }

  const token = authHeader.split('Bearer ')[1].trim()
  const decodedToken = await verifyFirebaseIdToken(token)

  if (!decodedToken) {
    return NextResponse.json(
      { error: 'Unauthorized', message: 'Invalid or expired Firebase ID token' },
      { status: 401 }
    )
  }

  const userId = decodedToken.uid || 'anonymous'
  const userCampaigns = campaignsStore[userId] || campaignsStore['default'] || []

  return NextResponse.json({
    userId,
    campaigns: userCampaigns,
  })
}

export async function POST(request: NextRequest) {
  const authHeader = request.headers.get('authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return NextResponse.json(
      { error: 'Unauthorized', message: 'Missing Authorization header with Bearer token' },
      { status: 401 }
    )
  }

  const token = authHeader.split('Bearer ')[1].trim()
  const decodedToken = await verifyFirebaseIdToken(token)

  if (!decodedToken) {
    return NextResponse.json(
      { error: 'Unauthorized', message: 'Invalid or expired Firebase ID token' },
      { status: 401 }
    )
  }

  const userId = decodedToken.uid
  const body = await request.json().catch(() => ({}))
  const { subject, body: messageBody, recipients, scheduledAt } = body

  const newCampaign: Campaign = {
    id: `camp_${Date.now()}`,
    userId,
    subject: subject || 'Untitled Outreach',
    preview: (messageBody || '').slice(0, 80),
    recipientsCount: Array.isArray(recipients) ? recipients.length : 1,
    scheduledAt: scheduledAt || 'Today',
    status: 'Scheduled',
    createdAt: new Date().toISOString(),
  }

  if (!campaignsStore[userId]) {
    campaignsStore[userId] = []
  }
  campaignsStore[userId].unshift(newCampaign)

  return NextResponse.json(
    {
      message: 'Campaign created and associated with authenticated user',
      campaign: newCampaign,
    },
    { status: 201 }
  )
}
