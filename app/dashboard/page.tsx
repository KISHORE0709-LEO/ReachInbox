'use client'

import React, { useMemo, useState, useEffect } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import {
  BarChart3,
  Clock3,
  FileText,
  Inbox,
  LogOut,
  Plus,
  Search,
  Settings,
  Send,
  XCircle,
  ShieldCheck,
  CheckCircle2,
  ChevronDown,
  User as UserIcon,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { ProtectedRoute } from '@/components/auth-guard'
import { fetchWithAuth } from '@/lib/api-client'

const seedEmails = [
  {
    recipient: 'maya@northstar.co',
    subject: 'A quick idea for Northstar',
    preview: 'Thought your team might find this useful…',
    time: 'Today, 2:30 PM',
    status: 'Scheduled',
  },
  {
    recipient: 'sam@linework.studio',
    subject: 'Following up on our conversation',
    preview: 'Sharing the details we discussed…',
    time: 'Today, 11:10 AM',
    status: 'Sent',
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

  const [section, setSection] = useState('Scheduled')
  const [composeOpen, setComposeOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [emails, setEmails] = useState(seedEmails)
  const [recipients, setRecipients] = useState<string[]>([])

  // Backend verification state
  const [backendStatus, setBackendStatus] = useState<{
    verified: boolean
    source?: 'express' | 'nextjs'
    uid?: string
    message?: string
  }>({ verified: false })

  // Verify Firebase ID token with backend on mount
  useEffect(() => {
    let isMounted = true

    async function verifyBackendToken() {
      if (!user) return
      try {
        const res = await fetchWithAuth('/api/me', { method: 'GET' }, user)
        if (isMounted && res.ok && res.data) {
          setBackendStatus({
            verified: true,
            source: res.source,
            uid: res.data.user?.uid || user.uid,
            message: 'Token verified by Firebase Admin SDK',
          })
        }
      } catch (err) {
        console.warn('Backend token verification attempt:', err)
      }
    }

    verifyBackendToken()
    return () => {
      isMounted = false
    }
  }, [user])

  const filtered = useMemo(
    () =>
      emails.filter(
        (email) =>
          `${email.recipient} ${email.subject} ${email.preview}`
            .toLowerCase()
            .includes(query.toLowerCase()) &&
          (section === 'Search' || section === 'Scheduled' || email.status === section)
      ),
    [emails, query, section]
  )

  function parseRecipients(value: string) {
    const parsed = value
      .split(/[\s,;]+/)
      .map((item) => item.trim().toLowerCase())
      .filter((item) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item))
    setRecipients([...new Set(parsed)])
  }

  async function schedule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const subject = String(data.get('subject') || 'Untitled campaign')
    const body = String(data.get('body') || '')
    const start = String(data.get('start') || 'Pending backend confirmation')

    const newEmails = recipients.map((recipient) => ({
      recipient,
      subject,
      preview: body.slice(0, 64),
      time: start,
      status: 'Scheduled' as const,
    }))

    setEmails((current) => [...newEmails, ...current])
    setComposeOpen(false)
    setSection('Scheduled')

    // Also persist with Express / Next.js backend with Firebase ID Token
    if (user) {
      fetchWithAuth(
        '/api/campaigns',
        {
          method: 'POST',
          body: JSON.stringify({
            subject,
            body,
            recipients,
            scheduledAt: start,
          }),
        },
        user
      ).catch(() => {})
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

  const displayName = user?.displayName || user?.email?.split('@')[0] || 'Workspace Owner'
  const userInitial = displayName.charAt(0).toUpperCase()

  const nav = [
    ['Scheduled', Clock3],
    ['Sent', Send],
    ['Failed', XCircle],
    ['Search', Search],
    ['Queue monitor', BarChart3],
    ['Settings', Settings],
  ] as const

  return (
    <main className="min-h-screen bg-[#f7faf8] text-[#173c2d]">
      {/* Header */}
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-[#deebe1] bg-white px-4 sm:px-7">
        <div className="flex items-center gap-2.5 font-semibold">
          <span className="flex size-8 items-center justify-center rounded-full bg-[#b8f0cc] text-[#164b38]">
            <Inbox className="size-4" />
          </span>
          <span className="text-base tracking-tight text-[#164b38]">ReachInbox</span>
        </div>

        {/* Global Search */}
        <div className="flex flex-1 justify-center px-4">
          <label className="flex w-full max-w-xl items-center gap-2 rounded-full bg-[#f0f6f1] px-4 py-2 text-sm text-[#789186]">
            <Search className="size-4" />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setSection('Search')
              }}
              placeholder="Search emails and campaigns"
              className="w-full bg-transparent outline-none placeholder:text-[#9bb0a3]"
            />
          </label>
        </div>

        {/* User Profile & Actions */}
        <div className="relative flex items-center gap-3">
          <button
            type="button"
            onClick={() => setUserMenuOpen(!userMenuOpen)}
            className="flex items-center gap-2.5 rounded-full border border-[#dbe9df] bg-[#fbfdfb] p-1.5 pr-3 transition hover:border-[#b8d8c2] hover:bg-[#f3f9f4]"
            aria-label="User profile menu"
          >
            {user?.photoURL ? (
              <Image
                src={user.photoURL}
                alt={displayName}
                width={32}
                height={32}
                className="size-8 rounded-full object-cover"
              />
            ) : (
              <span className="flex size-8 items-center justify-center rounded-full bg-[#b8f0cc] text-xs font-bold text-[#164b38]">
                {userInitial}
              </span>
            )}

            <div className="hidden text-left sm:block">
              <p className="max-w-[130px] truncate text-xs font-semibold leading-none text-[#12332a]">
                {displayName}
              </p>
              <p className="max-w-[130px] truncate text-[11px] text-[#708a7f]">{user?.email}</p>
            </div>

            <ChevronDown className="size-3 text-[#708a7f]" />
          </button>

          {/* User Profile Dropdown */}
          {userMenuOpen && (
            <div className="absolute right-0 top-14 z-50 w-72 rounded-2xl border border-[#dbe9df] bg-white p-4 shadow-xl">
              <div className="border-b border-[#edf3ee] pb-3">
                <div className="flex items-center gap-2.5">
                  {user?.photoURL ? (
                    <Image
                      src={user.photoURL}
                      alt={displayName}
                      width={40}
                      height={40}
                      className="size-10 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex size-10 items-center justify-center rounded-full bg-[#b8f0cc] text-sm font-bold text-[#164b38]">
                      {userInitial}
                    </span>
                  )}
                  <div className="overflow-hidden">
                    <p className="truncate text-sm font-semibold text-[#12332a]">{displayName}</p>
                    <p className="truncate text-xs text-[#708a7f]">{user?.email}</p>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-[#e8f6eb] px-2.5 py-1.5 text-[11px] font-medium text-[#285841]">
                  <ShieldCheck className="size-3.5 text-[#3c9a65]" />
                  <span>Authenticated via Firebase</span>
                </div>
              </div>

              <div className="py-2 text-xs text-[#708a7f]">
                <p className="text-[10px] uppercase font-bold text-[#8fa79c]">User UID</p>
                <p className="font-mono text-[11px] text-[#285841] truncate">{user?.uid}</p>
              </div>

              <div className="border-t border-[#edf3ee] pt-2">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-[#c25454] transition hover:bg-[#fff5f5]"
                >
                  <LogOut className="size-4" />
                  Sign Out
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex">
        {/* Sidebar */}
        <aside className="hidden min-h-[calc(100vh-4rem)] w-64 border-r border-[#deebe1] bg-white p-4 md:block">
          <button
            onClick={() => setComposeOpen(true)}
            className="mb-6 flex w-full items-center justify-center gap-2 rounded-full bg-[#164b38] px-4 py-3 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(22,75,56,0.15)] transition hover:bg-[#205d46]"
          >
            <Plus className="size-4" /> Compose Campaign
          </button>

          <nav className="flex flex-col gap-1">
            {nav.map(([label, Icon]) => (
              <button
                key={label}
                onClick={() => setSection(label)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                  section === label
                    ? 'bg-[#e8f6eb] font-semibold text-[#164b38]'
                    : 'text-[#71897e] hover:bg-[#f2f8f3]'
                }`}
              >
                <Icon className="size-4" />
                {label}
              </button>
            ))}
          </nav>

          {/* Backend Status Card in Sidebar */}
          <div className="mt-8 rounded-2xl border border-[#deebe1] bg-[#f8faf8] p-3.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="flex size-2 rounded-full bg-[#3c9a65] animate-pulse" />
              <span className="font-semibold text-[#164b38]">Firebase Auth Active</span>
            </div>
            <p className="mt-1 text-[11px] text-[#708a7f]">
              Session persisted and ID tokens verified on API calls.
            </p>
          </div>
        </aside>

        {/* Content Area */}
        <section className="w-full p-5 sm:p-8">
          <div className="mb-7 flex items-center justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#65a67e]">
                Workspace
              </p>
              <h1 className="mt-2 text-3xl font-semibold tracking-[-0.04em]">{section}</h1>
              <p className="mt-2 text-sm text-[#789186]">
                Keep your outreach paced, visible, and intentional.
              </p>
            </div>

            <button
              onClick={() => setComposeOpen(true)}
              className="flex items-center gap-2 rounded-full bg-[#164b38] px-4 py-2.5 text-sm font-semibold text-white md:hidden"
            >
              <Plus className="size-4" /> Compose
            </button>
          </div>

          {/* Backend Security Card */}
          <div className="mb-6 rounded-2xl border border-[#dbe9df] bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-xl bg-[#b8f0cc] text-[#164b38]">
                  <ShieldCheck className="size-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-[#12332a]">
                      Backend Authentication & Security
                    </h3>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#e8f6eb] px-2 py-0.5 text-[10px] font-semibold text-[#285841]">
                      <CheckCircle2 className="size-3 text-[#3c9a65]" />
                      ID Token Active
                    </span>
                  </div>
                  <p className="text-xs text-[#708a7f]">
                    Authenticated as <strong className="text-[#164b38]">{user?.email}</strong> ·
                    UID: <span className="font-mono text-[11px]">{user?.uid}</span>
                  </p>
                </div>
              </div>

              <div className="text-xs text-[#708a7f]">
                {backendStatus.verified ? (
                  <span className="inline-flex items-center gap-1.5 text-[#285841]">
                    <span className="size-2 rounded-full bg-[#3c9a65]" />
                    Verified by Firebase Admin ({backendStatus.source})
                  </span>
                ) : (
                  <span className="text-[#89a497]">Verifying token with backend…</span>
                )}
              </div>
            </div>
          </div>

          {section === 'Queue monitor' ? (
            <div className="rounded-3xl border border-[#deebe1] bg-white p-7">
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-2xl bg-[#e8f6eb] text-[#3c9761]">
                  <Clock3 className="size-5" />
                </div>
                <div>
                  <h2 className="font-semibold">Queue is ready</h2>
                  <p className="text-sm text-[#789186]">
                    Backend queue metrics appear when the scheduler is connected.
                  </p>
                </div>
              </div>
            </div>
          ) : section === 'Settings' ? (
            <div className="rounded-3xl border border-[#deebe1] bg-white p-7 space-y-4">
              <h2 className="font-semibold text-lg">Workspace & Account Settings</h2>
              <div className="rounded-2xl border border-[#e5eee7] bg-[#fbfdfb] p-5 space-y-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#65a67e]">Account Name</p>
                    <p className="text-sm font-medium text-[#12332a]">{displayName}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#65a67e]">Account Email</p>
                    <p className="text-sm font-medium text-[#12332a]">{user?.email}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#65a67e]">
                      Authentication Method
                    </p>
                    <p className="text-sm font-medium text-[#12332a]">
                      {user?.providerData?.[0]?.providerId === 'google.com'
                        ? 'Google OAuth'
                        : 'Email / Password'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#65a67e]">Firebase UID</p>
                    <p className="font-mono text-xs text-[#12332a] truncate">{user?.uid}</p>
                  </div>
                </div>

                <div className="border-t border-[#edf3ee] pt-4 flex justify-end">
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex items-center gap-2 rounded-full border border-[#f0caca] bg-[#fff5f5] px-4 py-2 text-xs font-semibold text-[#c25454] transition hover:bg-[#ffebeb]"
                  >
                    <LogOut className="size-3.5" /> Log Out of Workspace
                  </button>
                </div>
              </div>
            </div>
          ) : filtered.length ? (
            <div className="overflow-hidden rounded-3xl border border-[#deebe1] bg-white">
              {filtered.map((email) => (
                <article
                  key={`${email.recipient}-${email.subject}-${email.time}`}
                  className="flex flex-col gap-3 border-b border-[#edf3ee] p-5 last:border-0 sm:grid sm:grid-cols-[1.2fr_2fr_auto] sm:items-center"
                >
                  <div>
                    <p className="text-sm font-semibold">{email.recipient}</p>
                    <p className="mt-1 text-xs text-[#8ca196]">{email.time}</p>
                  </div>
                  <div>
                    <p className="text-sm font-medium">{email.subject}</p>
                    <p className="mt-1 truncate text-sm text-[#82988b]">{email.preview}</p>
                  </div>
                  <span
                    className={`w-fit rounded-full px-3 py-1 text-xs font-semibold ${
                      email.status === 'Sent'
                        ? 'bg-[#e8f6eb] text-[#3c9761]'
                        : 'bg-[#fff5df] text-[#9a7434]'
                    }`}
                  >
                    {email.status}
                  </span>
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-[#cfe1d5] bg-white p-12 text-center">
              <FileText className="mx-auto size-8 text-[#9fc7aa]" />
              <h2 className="mt-4 font-semibold">Nothing here yet</h2>
              <p className="mt-2 text-sm text-[#82988b]">
                Compose a campaign to see your emails in this view.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Compose Campaign Modal */}
      {composeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#092419]/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={schedule}
            className="w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl sm:p-8"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#65a67e]">
                  New campaign
                </p>
                <h2 className="mt-2 text-2xl font-semibold">Compose and schedule</h2>
              </div>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                aria-label="Close compose"
              >
                <XCircle className="size-5 text-[#789186] hover:text-[#164b38]" />
              </button>
            </div>

            <div className="mt-7 grid gap-4">
              <input
                required
                name="subject"
                placeholder="Subject"
                className="rounded-xl border border-[#dbe9df] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#b8f0cc]"
              />
              <textarea
                required
                name="body"
                placeholder="Write your message…"
                rows={5}
                className="rounded-xl border border-[#dbe9df] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#b8f0cc]"
              />
              <textarea
                required
                onChange={(event) => parseRecipients(event.target.value)}
                placeholder="Recipients — paste emails, CSV, or TXT"
                rows={3}
                className="rounded-xl border border-[#dbe9df] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#b8f0cc]"
              />
              <div className="flex items-center justify-between text-xs text-[#789186]">
                <span>{recipients.length} valid unique recipients</span>
                <span>Invalid addresses are ignored</span>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="text-xs font-semibold text-[#547366]">
                  Start date/time
                  <input
                    required
                    type="datetime-local"
                    name="start"
                    className="mt-2 w-full rounded-xl border border-[#dbe9df] px-3 py-2.5 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold text-[#547366]">
                  Min delay (sec)
                  <input
                    required
                    min="1"
                    defaultValue="30"
                    type="number"
                    name="delay"
                    className="mt-2 w-full rounded-xl border border-[#dbe9df] px-3 py-2.5 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold text-[#547366]">
                  Hourly limit
                  <input
                    required
                    min="1"
                    defaultValue="40"
                    type="number"
                    name="limit"
                    className="mt-2 w-full rounded-xl border border-[#dbe9df] px-3 py-2.5 text-sm"
                  />
                </label>
              </div>
            </div>

            <button
              disabled={!recipients.length}
              className="mt-7 flex w-full items-center justify-center gap-2 rounded-full bg-[#164b38] py-3.5 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(22,75,56,0.2)] transition hover:bg-[#205d46] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="size-4" /> Review and schedule
            </button>
          </form>
        </div>
      )}
    </main>
  )
}
