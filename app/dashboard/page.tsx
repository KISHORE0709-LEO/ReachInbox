'use client'

import React, { useMemo, useState, useEffect, useCallback } from 'react'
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

// ─── Status mapping from backend → frontend ───────────────────────────────
function mapBackendStatus(s: string, actualSent?: number, totalRecipients?: number): 'Scheduled' | 'Sent' | 'Failed' {
  if (s === 'completed') return 'Sent'
  if (s === 'failed') return 'Failed'
  if (totalRecipients && totalRecipients > 0 && actualSent !== undefined && actualSent >= totalRecipients) {
    return 'Sent'
  }
  return 'Scheduled'
}

function backendCampaignToEmailItem(c: any): EmailItem {
  const total = Number(c.total_recipients) || 0
  const rawSent = c.actual_sent !== undefined && c.actual_sent !== null
    ? Number(c.actual_sent)
    : (Number(c.sent_count) || 0)
  const rawFailed = c.actual_failed !== undefined && c.actual_failed !== null
    ? Number(c.actual_failed)
    : (Number(c.failed_count) || 0)
  return {
    id: c.id,
    recipient: c.sender_email || 'campaign@reachinbox.ai',
    subject: c.subject,
    preview: c.body ? c.body.slice(0, 120) : 'No preview',
    body: c.body,
    time: c.scheduled_at
      ? new Date(c.scheduled_at).toLocaleString([], {
        month: 'short', day: 'numeric',
        hour: '2-digit', minute: '2-digit',
      })
      : 'Pending',
    status: mapBackendStatus(c.status, rawSent, total),
    isStarred: Boolean(c.is_starred),
    recipientsCount: total,
    sentCount: Math.min(total, Math.max(0, rawSent)),
    failedCount: Math.min(total, Math.max(0, rawFailed)),
    delay: c.delay_seconds,
    limit: c.hourly_limit,
    createdAt: c.created_at,
  }
}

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
  const [emails, setEmails] = useState<EmailItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [backendOnline, setBackendOnline] = useState(false)
  const [searchResults, setSearchResults] = useState<{ source: string; items: EmailItem[] } | null>(null)
  const [isSearching, setIsSearching] = useState(false)

  // Backend verification state
  const [backendStatus, setBackendStatus] = useState<BackendStatus>({ verified: false })

  // ─── Fetch campaigns from backend ─────────────────────────────────────
  const loadCampaigns = useCallback(async (showRefresh = false) => {
    if (!user) return
    if (showRefresh) setIsRefreshing(true)

    try {
      const res = await fetchWithAuth('/api/campaigns?limit=50', { method: 'GET' }, user)
      if (res.ok && Array.isArray(res.data?.campaigns)) {
        const mapped = res.data.campaigns.map(backendCampaignToEmailItem)
        setEmails(mapped)
        setBackendOnline(true)
      } else if (res.status === 503 || res.data?.error === 'Backend unreachable') {
        setBackendOnline(false)
      }
    } catch {
      setBackendOnline(false)
    } finally {
      setIsLoading(false)
      if (showRefresh) setTimeout(() => setIsRefreshing(false), 500)
    }
  }, [user])

  // ─── Verify token and load on mount ───────────────────────────────────
  useEffect(() => {
    if (!user) return
    let mounted = true

    async function init() {
      try {
        const resMe = await fetchWithAuth('/api/me', { method: 'GET' }, user)
        if (mounted && resMe.ok && resMe.data) {
          setBackendStatus({
            verified: true,
            source: resMe.source,
            uid: resMe.data.uid || user!.uid,
            message: 'Token verified',
          })
          setBackendOnline(true)
        }
      } catch {
        // backend offline; still show UI
      }
      if (mounted) await loadCampaigns()
    }

    init()
    return () => { mounted = false }
  }, [user, loadCampaigns])

  // ─── Live polling for delivery progress ─────────────────────────────────
  useEffect(() => {
    if (!user) return

    // Poll frequently (every 3.5s) if there are campaigns waiting to complete
    const hasActive = emails.some(
      (e) => e.status === 'Scheduled' || (e.recipientsCount && (e.sentCount || 0) < e.recipientsCount)
    )
    const intervalMs = hasActive ? 3500 : 15000

    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadCampaigns(false)
      }
    }, intervalMs)

    return () => clearInterval(timer)
  }, [user, emails, loadCampaigns])

  // ─── Schedule campaign ─────────────────────────────────────────────────
  const handleScheduleCampaign = useCallback(async (data: {
    subject: string
    body: string
    html_body?: string
    attachments?: Array<{
      originalName: string
      storedName: string
      filePath: string
      mimeType: string
      fileSize: number
    }>
    recipients: (string | { email: string; first_name?: string; company?: string })[]
    scheduledAt: string
    delay: number
    limit: number
    senderName?: string
    senderEmail?: string
    csvFile?: File | null
  }) => {
    if (!user) throw new Error('Not authenticated')

    let res
    if (data.csvFile) {
      // Multipart upload
      const form = new FormData()
      form.append('file', data.csvFile)
      form.append('subject', data.subject)
      form.append('body', data.body)
      if (data.html_body) form.append('html_body', data.html_body)
      if (data.attachments && data.attachments.length) {
        form.append('attachments', JSON.stringify(data.attachments))
      }
      form.append('scheduled_at', new Date(data.scheduledAt).toISOString())
      form.append('delay_seconds', String(data.delay))
      form.append('hourly_limit', String(data.limit))
      if (data.senderName) form.append('sender_name', data.senderName)
      if (data.senderEmail) form.append('sender_email', data.senderEmail)

      const token = await user.getIdToken()
      const raw = await fetch(`${process.env.NEXT_PUBLIC_EXPRESS_API_URL || 'http://localhost:5000'}/api/campaigns/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      })
      const json = await raw.json().catch(() => null)
      res = { ok: raw.ok, status: raw.status, data: json, source: 'express' as const }
    } else {
      res = await fetchWithAuth('/api/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          subject: data.subject,
          body: data.body,
          html_body: data.html_body,
          attachments: data.attachments,
          recipients: data.recipients,
          scheduled_at: data.scheduledAt ? new Date(data.scheduledAt).toISOString() : new Date().toISOString(),
          delay_seconds: data.delay,
          hourly_limit: data.limit,
          sender_name: data.senderName,
          sender_email: data.senderEmail,
        }),
      }, user)
    }

    if (!res.ok) {
      const errMsg = res.data?.error || res.data?.detail || 'Campaign creation failed'
      throw new Error(errMsg)
    }

    // Optimistic add + refresh
    if (res.data?.campaign) {
      const newItem = backendCampaignToEmailItem(res.data.campaign)
      setEmails(prev => [newItem, ...prev])
    }
    setSection('Scheduled')
    // Reload after short delay to get accurate status from DB
    setTimeout(() => loadCampaigns(), 1500)
  }, [user, loadCampaigns])

  // ─── Logout ────────────────────────────────────────────────────────────
  const handleLogout = async () => {
    try {
      await logout()
      router.push('/login')
    } catch (err) {
      console.error('Logout error:', err)
    }
  }

  // ─── Toggle Star Status ────────────────────────────────────────────────
  const handleToggleStar = useCallback(async (id: string, newStarred: boolean) => {
    // Optimistic UI update
    setEmails(prev => prev.map(e => e.id === id ? { ...e, isStarred: newStarred } : e))
    try {
      const res = await fetchWithAuth(`/api/campaigns/${id}/star`, {
        method: 'PATCH',
        body: JSON.stringify({ is_starred: newStarred }),
      }, user)
      if (!res.ok) {
        // Revert on API error
        setEmails(prev => prev.map(e => e.id === id ? { ...e, isStarred: !newStarred } : e))
      }
    } catch (err) {
      console.error('[Star] Failed to toggle star:', err)
      // Revert on network error
      setEmails(prev => prev.map(e => e.id === id ? { ...e, isStarred: !newStarred } : e))
    }
  }, [user])

  // ─── Real Elasticsearch Search for 'Search' section ───────────────────
  useEffect(() => {
    if (section !== 'Search') {
      setSearchResults(null)
      return
    }

    const trimmed = query.trim()
    if (!trimmed) {
      setSearchResults(null)
      return
    }

    let active = true
    setIsSearching(true)

    const timer = setTimeout(async () => {
      try {
        const res = await fetchWithAuth(`/api/search?q=${encodeURIComponent(trimmed)}`, { method: 'GET' }, user)
        if (!active) return

        if (res.ok && res.data) {
          const rawItems = Array.isArray(res.data.results) ? res.data.results : []
          const mapped: EmailItem[] = rawItems.map((r: any) => ({
            id: r.id || r.campaign_id || r.recipient_id,
            recipient: r.email || r.recipient || 'Outreach Campaign',
            subject: r.subject || 'No subject',
            preview: r.preview || (r.body ? r.body.slice(0, 120) : ''),
            body: r.body,
            time: r.time
              ? new Date(r.time).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Indexed',
            status: mapBackendStatus(r.status),
          }))
          setSearchResults({
            source: res.data.source || 'elasticsearch',
            items: mapped,
          })
        } else {
          setSearchResults({
            source: 'error',
            items: [],
          })
        }
      } catch {
        if (active) {
          setSearchResults({
            source: 'error',
            items: [],
          })
        }
      } finally {
        if (active) setIsSearching(false)
      }
    }, 300)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [section, query, user])

  // ─── Filtered emails ───────────────────────────────────────────────────
  const filteredEmails = useMemo(() => {
    if (section === 'Search') {
      if (searchResults) return searchResults.items
      return emails
    }

    return emails.filter(email => {
      const matchesQuery =
        !query.trim() ||
        `${email.recipient} ${email.subject} ${email.preview} ${email.body || ''}`
          .toLowerCase()
          .includes(query.toLowerCase())

      if (!matchesQuery) return false
      if (section === 'Starred') {
        return Boolean(email.isStarred)
      }
      if (section === 'Scheduled' || section === 'Sent' || section === 'Failed') {
        return email.status === section
      }
      return true
    })
  }, [emails, query, section, searchResults])

  // ─── Sidebar counts ────────────────────────────────────────────────────
  const counts = useMemo(() => ({
    scheduled: emails.filter(e => e.status === 'Scheduled').length,
    sent: emails.filter(e => e.status === 'Sent').length,
    failed: emails.filter(e => e.status === 'Failed').length,
    starred: emails.filter(e => Boolean(e.isStarred)).length,
  }), [emails])

  return (
    <div className="min-h-screen bg-[#f8faf8] text-[#12332a]">
      {/* Mobile compact bar */}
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

      <div className="flex w-full min-h-screen">
        {/* Sidebar */}
        <Sidebar
          section={section}
          onSelectSection={newSec => {
            setSection(newSec)
            if (section === 'Search' && newSec !== 'Search') setQuery('')
          }}
          onComposeClick={() => setComposeOpen(true)}
          onLogout={handleLogout}
          counts={counts}
          user={user}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        {/* Main content */}
        <main className="flex-1 overflow-x-hidden p-5 sm:p-7 lg:p-9">
          <div className="w-full max-w-[1480px] mx-auto">
            {section === 'Queue monitor' ? (
              <QueueMonitor onComposeClick={() => setComposeOpen(true)} />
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
                onToggleStar={handleToggleStar}
                onComposeClick={() => setComposeOpen(true)}
                onRefresh={() => loadCampaigns(true)}
                isRefreshing={isRefreshing}
                isLoading={isLoading || isSearching}
                backendOnline={backendOnline}
                query={query}
                onQueryChange={setQuery}
                searchSource={section === 'Search' ? searchResults?.source : undefined}
              />
            )}
          </div>
        </main>
      </div>

      {/* Compose Modal */}
      <ComposeModal
        isOpen={composeOpen}
        onClose={() => setComposeOpen(false)}
        onSchedule={handleScheduleCampaign}
      />

      {/* Email Detail Modal */}
      <EmailDetailModal
        email={selectedEmail}
        onClose={() => setSelectedEmail(null)}
      />
    </div>
  )
}
