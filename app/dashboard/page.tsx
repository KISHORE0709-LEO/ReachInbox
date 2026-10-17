'use client'

import React, { useMemo, useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Inbox, Menu } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { ProtectedRoute } from '@/components/auth-guard'
import { fetchWithAuth } from '@/lib/api-client'
import { Sidebar } from '@/components/dashboard/sidebar'
import { EmailList } from '@/components/dashboard/email-list'
import { SettingsView } from '@/components/dashboard/settings-view'
import { QueueMonitor } from '@/components/dashboard/queue-monitor'
import { ComposeModal } from '@/components/dashboard/compose-modal'
import { EmailDetailModal } from '@/components/dashboard/email-detail-modal'
import { EmailItem, SectionType, BackendStatus } from '@/components/dashboard/types'

const initialEmails: EmailItem[] = [
  {
    id: 'email-1',
    recipient: 'maya@northstar.co',
    subject: 'A quick idea for Northstar',
    preview: 'Thought your team might find this useful. We recently helped a similar team double conversion…',
    body: 'Hi Maya,\n\nThought your team at Northstar might find this useful. We recently helped a similar team double their outreach conversion rate with automated pacing.\n\nWould you be open to a 10-minute chat this Thursday?\n\nBest,\nReachInbox Team',
    time: 'Today, 2:30 PM',
    status: 'Scheduled',
  },
  {
    id: 'email-2',
    recipient: 'sam@linework.studio',
    subject: 'Following up on our conversation',
    preview: 'Sharing the details we discussed regarding automated email sequences, pacing, and inbox safety…',
    body: 'Hi Sam,\n\nSharing the details we discussed regarding automated email sequences, pacing, and inbox safety.\n\nLet me know if you have any questions!\n\nBest,\nReachInbox Team',
    time: 'Today, 11:10 AM',
    status: 'Sent',
  },
  {
    id: 'email-3',
    recipient: 'alex@hypergrowth.tech',
    subject: 'Scaling your sales pipeline safely',
    preview: 'Saw your recent post on outreach automation challenges. ReachInbox handles custom delays natively…',
    body: 'Hi Alex,\n\nSaw your recent post on outreach automation challenges. ReachInbox handles custom delays and warm-up pacing natively to prevent deliverability dips.\n\nWould love your feedback on the approach.\n\nCheers,\nReachInbox Team',
    time: 'Tomorrow, 9:15 AM',
    status: 'Scheduled',
  },
]

export default function DashboardPage() {
  return (
    <ProtectedRoute>
      <DashboardContent />
    </ProtectedRoute>
  )
}

function DashboardContent() {
  const router = useRouter()
  const { user, logout } = useAuth()

  const [section, setSection] = useState<SectionType>('Scheduled')
  const [composeOpen, setComposeOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [selectedEmail, setSelectedEmail] = useState<EmailItem | null>(null)
  const [query, setQuery] = useState('')
  const [emails, setEmails] = useState<EmailItem[]>(initialEmails)
  const [isRefreshing, setIsRefreshing] = useState(false)

  // Backend verification state
  const [backendStatus, setBackendStatus] = useState<BackendStatus>({
    verified: false,
  })

  // Verify Firebase ID token with backend on mount & fetch campaigns
  useEffect(() => {
    let isMounted = true

    async function loadBackendData() {
      if (!user) return
      try {
        // Verify user token
        const resMe = await fetchWithAuth('/api/me', { method: 'GET' }, user)
        if (isMounted && resMe.ok && resMe.data) {
          setBackendStatus({
            verified: true,
            source: resMe.source,
            uid: resMe.data.user?.uid || user.uid,
            message: 'Token verified by Firebase Admin SDK',
          })
        }

        // Fetch any existing campaigns from backend
        const resCampaigns = await fetchWithAuth('/api/campaigns', { method: 'GET' }, user)
        if (isMounted && resCampaigns.ok && Array.isArray(resCampaigns.data?.campaigns)) {
          const backendCampaigns: EmailItem[] = resCampaigns.data.campaigns.map((c: any) => ({
            id: c.id,
            recipient: c.subject.includes('@') ? c.subject : 'team@prospect.co',
            subject: c.subject,
            preview: c.preview || 'Outreach campaign',
            time: c.scheduledAt || 'Today',
            status: c.status || 'Scheduled',
          }))

          if (backendCampaigns.length > 0) {
            setEmails((prev) => {
              const existingIds = new Set(prev.map((e) => e.id))
              const newUnique = backendCampaigns.filter((b) => !existingIds.has(b.id))
              return [...newUnique, ...prev]
            })
          }
        }
      } catch (err) {
        console.warn('Backend verification or data fetch note:', err)
      }
    }

    loadBackendData()
    return () => {
      isMounted = false
    }
  }, [user])

  // Refresh handler
  const handleRefresh = async () => {
    setIsRefreshing(true)
    if (user) {
      try {
        const res = await fetchWithAuth('/api/campaigns', { method: 'GET' }, user)
        if (res.ok && Array.isArray(res.data?.campaigns)) {
          const backendCampaigns: EmailItem[] = res.data.campaigns.map((c: any) => ({
            id: c.id,
            recipient: 'campaign@reachinbox.ai',
            subject: c.subject,
            preview: c.preview,
            time: c.scheduledAt,
            status: c.status,
          }))
          setEmails((prev) => {
            const existingIds = new Set(prev.map((e) => e.id))
            const newOnes = backendCampaigns.filter((b) => !existingIds.has(b.id))
            return [...newOnes, ...prev]
          })
        }
      } catch (err) {
        console.error('Refresh failed:', err)
      }
    }
    setTimeout(() => setIsRefreshing(false), 500)
  }

  // Filtered emails based on search query and active section
  const filteredEmails = useMemo(() => {
    return emails.filter((email) => {
      const matchesQuery =
        !query.trim() ||
        `${email.recipient} ${email.subject} ${email.preview} ${email.body || ''}`
          .toLowerCase()
          .includes(query.toLowerCase())

      if (!matchesQuery) return false

      if (section === 'Search') return true
      if (section === 'Scheduled' || section === 'Sent' || section === 'Failed') {
        return email.status === section
      }
      return true
    })
  }, [emails, query, section])

  // Counts for sidebar badges
  const counts = useMemo(
    () => ({
      scheduled: emails.filter((e) => e.status === 'Scheduled').length,
      sent: emails.filter((e) => e.status === 'Sent').length,
      failed: emails.filter((e) => e.status === 'Failed').length,
    }),
    [emails]
  )

  // Scheduling new campaign
  const handleScheduleCampaign = async ({
    subject,
    body,
    recipients,
    scheduledAt,
    delay,
    limit,
  }: {
    subject: string
    body: string
    recipients: string[]
    scheduledAt: string
    delay: number
    limit: number
  }) => {
    const newItems: EmailItem[] = recipients.map((recipient, idx) => ({
      id: `camp_${Date.now()}_${idx}`,
      recipient,
      subject,
      preview: body.slice(0, 80),
      body,
      time: scheduledAt,
      status: 'Scheduled',
      delay,
      limit,
    }))

    setEmails((current) => [...newItems, ...current])
    setSection('Scheduled')

    // Persist with backend using Firebase ID Token
    if (user) {
      try {
        await fetchWithAuth(
          '/api/campaigns',
          {
            method: 'POST',
            body: JSON.stringify({
              subject,
              body,
              recipients,
              scheduledAt,
              delay,
              limit,
            }),
          },
          user
        )
      } catch (err) {
        console.warn('Backend campaign creation note:', err)
      }
    }
  }

  const handleLogout = async () => {
    try {
      await logout()
      router.push('/login')
    } catch (err) {
      console.error('Logout error:', err)
    }
  }

  return (
    <div className="min-h-screen bg-[#f8faf8] text-[#12332a]">
      {/* Mobile-only compact bar (replaces top header on small devices) */}
      <div className="flex h-13 items-center justify-between border-b border-[#e2ebe5] bg-white px-4 lg:hidden">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-[#164b38] text-white">
            <Inbox className="size-3.5" />
          </span>
          <span className="text-sm font-semibold text-[#164b38]">ReachInbox</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex size-8 items-center justify-center rounded-lg border border-[#e2ebe5] text-[#5c7a6e] hover:bg-[#f4f8f5]"
          aria-label="Open navigation menu"
        >
          <Menu className="size-4" />
        </button>
      </div>

      {/* Unified Workspace Layout (No top horizontal header!) */}
      <div className="flex w-full min-h-screen">
        {/* 1. Left Sidebar with Branding, Profile, Compose & Navigation */}
        <Sidebar
          section={section}
          onSelectSection={(newSec) => {
            setSection(newSec)
            // If switching away from Search, clear the filter query
            if (section === 'Search' && newSec !== 'Search') {
              setQuery('')
            }
          }}
          onComposeClick={() => setComposeOpen(true)}
          onLogout={handleLogout}
          counts={counts}
          user={user}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        {/* 2. Main Workspace Content Area (begins directly with its own title) */}
        <main className="flex-1 overflow-x-hidden p-5 sm:p-7 lg:p-9">
          <div className="mx-auto max-w-6xl">
            {section === 'Queue monitor' ? (
              <QueueMonitor emails={emails} onComposeClick={() => setComposeOpen(true)} />
            ) : section === 'Settings' ? (
              <SettingsView
                user={user}
                backendStatus={backendStatus}
                onLogout={handleLogout}
              />
            ) : (
              <EmailList
                section={section}
                emails={filteredEmails}
                onSelectEmail={setSelectedEmail}
                onComposeClick={() => setComposeOpen(true)}
                onRefresh={handleRefresh}
                isRefreshing={isRefreshing}
                query={query}
                onQueryChange={setQuery}
              />
            )}
          </div>
        </main>
      </div>

      {/* Compose Campaign Modal */}
      <ComposeModal
        isOpen={composeOpen}
        onClose={() => setComposeOpen(false)}
        onSchedule={handleScheduleCampaign}
      />

      {/* Email Detail Inspection Modal */}
      <EmailDetailModal
        email={selectedEmail}
        onClose={() => setSelectedEmail(null)}
      />
    </div>
  )
}
