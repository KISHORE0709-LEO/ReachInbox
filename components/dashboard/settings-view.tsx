'use client'

import React, { useState, useEffect, useCallback } from 'react'
import {
  ShieldCheck,
  CheckCircle2,
  Lock,
  Server,
  LogOut,
  Plus,
  Trash2,
  Mail,
  User as UserIcon,
  Bell,
  Sliders,
  Check,
  X,
  AlertCircle,
  ExternalLink,
  Flame,
  KeyRound,
  Sparkles,
} from 'lucide-react'
import { User } from 'firebase/auth'
import { BackendStatus } from './types'
import { fetchWithAuth } from '@/lib/api-client'

interface SettingsViewProps {
  user: User | null
  backendStatus: BackendStatus
  onLogout: () => void
}

interface SenderProfile {
  id: string
  sender_name: string
  sender_email: string
  reply_to?: string
  is_default: boolean
}

export function SettingsView({ user, backendStatus, onLogout }: SettingsViewProps) {
  const [profiles, setProfiles] = useState<SenderProfile[]>([])
  const [profilesLoading, setProfilesLoading] = useState(true)
  const [profilesError, setProfilesError] = useState('')

  // New profile form
  const [showAddForm, setShowAddForm] = useState(false)
  const [newName, setNewName] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newReplyTo, setNewReplyTo] = useState('')
  const [newIsDefault, setNewIsDefault] = useState(false)
  const [addingProfile, setAddingProfile] = useState(false)
  const [addError, setAddError] = useState('')

  const displayName = user?.displayName || user?.email?.split('@')[0] || 'Workspace Owner'
  const provider = user?.providerData?.[0]?.providerId === 'google.com' ? 'Google OAuth 2.0' : 'Email / Password'

  // Slack integration state
  const [slackStatus, setSlackStatus] = useState<{
    connected: boolean
    teamName?: string
    channelName?: string
    configured?: boolean
  } | null>(null)
  const [slackActionLoading, setSlackActionLoading] = useState(false)
  const [slackMessage, setSlackMessage] = useState('')

  const fetchProfiles = useCallback(async () => {
    if (!user) return
    setProfilesLoading(true)
    try {
      const res = await fetchWithAuth('/api/sender-profiles', { method: 'GET' }, user)
      if (res.ok) {
        setProfiles(res.data?.profiles || [])
        setProfilesError('')
      } else {
        setProfilesError('Failed to load sender profiles')
      }
    } catch {
      setProfilesError('Backend offline')
    } finally {
      setProfilesLoading(false)
    }
  }, [user])

  const fetchSlackStatus = useCallback(async () => {
    if (!user) return
    try {
      const res = await fetchWithAuth('/api/slack/status', { method: 'GET' }, user)
      if (res.ok && res.data) {
        setSlackStatus(res.data)
      }
    } catch {
      // Backend offline
    }
  }, [user])

  useEffect(() => {
    fetchProfiles()
    fetchSlackStatus()
  }, [fetchProfiles, fetchSlackStatus])

  const handleConnectSlack = async () => {
    setSlackActionLoading(true)
    setSlackMessage('')
    try {
      const res = await fetchWithAuth('/api/slack/oauth-url', { method: 'GET' }, user)
      if (res.ok && res.data?.url) {
        window.location.href = res.data.url
      } else {
        setSlackMessage(res.data?.error || 'Slack OAuth is not configured on the backend.')
      }
    } catch {
      setSlackMessage('Backend is offline.')
    } finally {
      setSlackActionLoading(false)
    }
  }

  const handleDisconnectSlack = async () => {
    if (!confirm('Disconnect Slack workspace integration?')) return
    setSlackActionLoading(true)
    setSlackMessage('')
    try {
      const res = await fetchWithAuth('/api/slack/disconnect', { method: 'POST' }, user)
      if (res.ok) {
        setSlackMessage('Slack disconnected successfully.')
        await fetchSlackStatus()
      }
    } catch {
      setSlackMessage('Failed to disconnect Slack.')
    } finally {
      setSlackActionLoading(false)
    }
  }

  const handleTestSlack = async () => {
    setSlackActionLoading(true)
    setSlackMessage('')
    try {
      const res = await fetchWithAuth('/api/slack/test', { method: 'POST' }, user)
      if (res.ok) {
        setSlackMessage('✓ Test notification delivered to Slack channel!')
      } else {
        setSlackMessage(res.data?.error || 'Failed to send test notification.')
      }
    } catch {
      setSlackMessage('Backend unreachable.')
    } finally {
      setSlackActionLoading(false)
    }
  }

  const handleAddProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setAddingProfile(true)
    setAddError('')
    try {
      const res = await fetchWithAuth(
        '/api/sender-profiles',
        {
          method: 'POST',
          body: JSON.stringify({
            sender_name: newName.trim(),
            sender_email: newEmail.trim(),
            reply_to: newReplyTo.trim() || undefined,
            is_default: newIsDefault,
          }),
        },
        user
      )
      if (res.ok) {
        setNewName('')
        setNewEmail('')
        setNewReplyTo('')
        setNewIsDefault(false)
        setShowAddForm(false)
        await fetchProfiles()
      } else {
        setAddError(res.data?.error || 'Failed to add profile')
      }
    } catch {
      setAddError('Backend offline')
    } finally {
      setAddingProfile(false)
    }
  }

  const handleDeleteProfile = async (id: string) => {
    if (!confirm('Remove this sender profile?')) return
    await fetchWithAuth(`/api/sender-profiles/${id}`, { method: 'DELETE' }, user)
    await fetchProfiles()
  }

  return (
    <div className="w-full space-y-6">
      {/* ─── Page Heading ─────────────────────────────────────────────── */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#12332a] sm:text-2xl">
            Workspace Settings & Integrations
          </h1>
          <p className="mt-1 text-xs text-[#5c7a6e] sm:text-sm">
            Configure sender identities, safe dispatch limits, Slack notifications, and credentials.
          </p>
        </div>
      </div>

      {/* ─── Responsive 2-Column Dashboard Layout (Widescreen) ──────────── */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* ── LEFT / MAIN CONTENT (8 Cols on XL) ───────────────────────── */}
        <div className="space-y-6 xl:col-span-8">
          {/* 1. Sender Profiles */}
          <section className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between border-b border-[#edf3ee] pb-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-lg bg-[#e8f6eb] text-[#164b38]">
                  <Mail className="size-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#12332a]">Sender Profiles</h2>
                  <p className="text-xs text-[#708a7f]">Verified From addresses used when dispatching campaigns</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="flex items-center gap-1.5 rounded-lg border border-[#dbe9df] px-3 py-1.5 text-xs font-semibold text-[#285841] hover:bg-[#f4f8f5] transition shadow-2xs"
              >
                <Plus className="size-3.5" />
                Add Profile
              </button>
            </div>

            {/* Add form */}
            {showAddForm && (
              <form onSubmit={handleAddProfile} className="mb-4 rounded-xl border border-[#dbe9df] bg-[#f8fdf9] p-4 space-y-3">
                <p className="text-xs font-semibold text-[#3b5749] mb-1">New Sender Profile</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-medium text-[#476356] mb-1">Sender Name *</label>
                    <input
                      required
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="e.g. Alex at ReachInbox"
                      className="w-full rounded-lg border border-[#dbe9df] bg-white px-3 py-2 text-sm text-[#12332a] placeholder:text-[#829c91] outline-none focus:border-[#164b38]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#476356] mb-1">From Email *</label>
                    <input
                      required
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full rounded-lg border border-[#dbe9df] bg-white px-3 py-2 text-sm text-[#12332a] placeholder:text-[#829c91] outline-none focus:border-[#164b38]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#476356] mb-1">Reply-To (optional)</label>
                    <input
                      type="email"
                      value={newReplyTo}
                      onChange={(e) => setNewReplyTo(e.target.value)}
                      placeholder="replies@company.com"
                      className="w-full rounded-lg border border-[#dbe9df] bg-white px-3 py-2 text-sm text-[#12332a] placeholder:text-[#829c91] outline-none focus:border-[#164b38]"
                    />
                  </div>
                  <div className="flex items-center gap-2 pt-6">
                    <input
                      type="checkbox"
                      id="is-default"
                      checked={newIsDefault}
                      onChange={(e) => setNewIsDefault(e.target.checked)}
                      className="rounded border-[#dbe9df] text-[#164b38]"
                    />
                    <label htmlFor="is-default" className="text-xs font-medium text-[#3b5749]">
                      Set as default sender
                    </label>
                  </div>
                </div>
                {addError && (
                  <p className="text-xs text-red-600 flex items-center gap-1">
                    <AlertCircle className="size-3" />
                    {addError}
                  </p>
                )}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={addingProfile}
                    className="rounded-lg bg-[#164b38] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1f5e47] disabled:opacity-50 transition"
                  >
                    {addingProfile ? 'Saving…' : 'Save Profile'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="rounded-lg border border-[#dbe9df] px-4 py-1.5 text-xs font-medium text-[#476356] hover:bg-[#f4f8f5] transition"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {/* Profile list */}
            {profilesLoading ? (
              <div className="space-y-2">
                {[...Array(2)].map((_, i) => (
                  <div key={i} className="h-16 rounded-lg border border-[#edf3ee] bg-[#fbfdfb] animate-pulse" />
                ))}
              </div>
            ) : profilesError ? (
              <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-700">
                <AlertCircle className="size-4 shrink-0" />
                {profilesError} — start the backend to manage profiles.
              </div>
            ) : profiles.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#cfe1d5] p-6 text-center">
                <Mail className="mx-auto size-6 text-[#829c91] mb-2" />
                <p className="text-xs font-semibold text-[#12332a]">No custom sender profiles yet</p>
                <p className="text-[11px] text-[#708a7f] mt-0.5">
                  Your campaigns currently default to your verified Firebase account email.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#edf3ee] rounded-xl border border-[#edf3ee] overflow-hidden">
                {profiles.map((p) => (
                  <div key={p.id} className="flex items-center justify-between p-3.5 hover:bg-[#fbfdfb] transition">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex size-9 items-center justify-center rounded-lg bg-[#e8f6eb] text-xs font-bold text-[#285841] shrink-0">
                        {p.sender_name?.[0]?.toUpperCase() || '?'}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-semibold text-[#12332a]">{p.sender_name}</p>
                          {p.is_default && (
                            <span className="rounded-full bg-[#f0f7f2] px-2 py-0.5 text-[10px] font-semibold text-[#285841] border border-[#cfe1d5]">
                              Default
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#708a7f] truncate">{p.sender_email}</p>
                        {p.reply_to && <p className="text-[10px] text-[#829c91]">Reply-to: {p.reply_to}</p>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteProfile(p.id)}
                      className="ml-2 shrink-0 rounded-lg p-2 text-[#708a7f] hover:bg-red-50 hover:text-red-600 transition"
                      title="Remove profile"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 2. Delivery Limits & Rate Limiting Coordination */}
          <section className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
            <div className="flex items-center gap-2.5 border-b border-[#edf3ee] pb-3 mb-4">
              <div className="flex size-8 items-center justify-center rounded-lg bg-[#e8f6eb] text-[#164b38]">
                <Sliders className="size-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#12332a]">Delivery Limits & Anti-Spam Safety</h2>
                <p className="text-xs text-[#708a7f]">Coordinated across all worker instances via atomic Redis keys</p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { label: 'Min Send Delay', value: '30 seconds', note: 'Between each recipient send' },
                { label: 'Sender Ceiling', value: '40 emails/hr', note: 'Safe domain warmup threshold' },
                { label: 'Retry Strategy', value: '3 attempts', note: 'Exponential backoff (10s base)' },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-[#edf3ee] p-3.5 bg-[#fbfdfb]">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">{item.label}</span>
                  <p className="mt-1 text-sm font-bold text-[#12332a]">{item.value}</p>
                  <p className="mt-0.5 text-[11px] text-[#708a7f]">{item.note}</p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-[#708a7f] leading-relaxed">
              These are system defaults. Every campaign can customize its minimum delay and hourly ceiling during composition. When a sender reaches the hourly threshold, BullMQ automatically reschedules remaining jobs to the next hour window without dropping them.
            </p>
          </section>

          {/* 3. Slack Integration */}
          <section className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between border-b border-[#edf3ee] pb-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-lg bg-[#e8f6eb] text-[#164b38]">
                  <Bell className="size-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#12332a]">Slack Workspace Integration</h2>
                  <p className="text-xs text-[#708a7f]">Real-time channel alerts when hourly delivery limits are reached</p>
                </div>
              </div>
              {slackStatus?.connected ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#e8f6eb] px-2.5 py-1 text-[11px] font-semibold text-[#285841] border border-[#cfe1d5]">
                  <CheckCircle2 className="size-3" /> Connected
                </span>
              ) : (
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 border border-slate-200">
                  Disconnected
                </span>
              )}
            </div>

            {slackStatus?.connected ? (
              <div className="rounded-xl bg-[#f8faf8] border border-[#edf3ee] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#12332a]">
                      Workspace: <span className="font-semibold text-[#2e7d5b]">{slackStatus.teamName || 'Active Workspace'}</span>
                    </p>
                    {slackStatus.channelName && (
                      <p className="text-[11px] text-[#708a7f] mt-0.5">
                        Notification Channel: <code className="bg-[#edf3ee] px-1 rounded text-[#164b38]">{slackStatus.channelName}</code>
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTestSlack}
                      disabled={slackActionLoading}
                      className="rounded-lg border border-[#cfe1d5] bg-white px-3 py-1.5 text-xs font-semibold text-[#164b38] hover:bg-[#edf7f1] disabled:opacity-50 transition shadow-2xs"
                    >
                      Send Test Message
                    </button>
                    <button
                      type="button"
                      onClick={handleDisconnectSlack}
                      disabled={slackActionLoading}
                      className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 transition shadow-2xs"
                    >
                      Disconnect
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-[#708a7f]">
                  ReachInbox alerts this Slack channel whenever a sender hits their hourly dispatch limit, jobs get rescheduled, or a campaign finishes.
                </p>
              </div>
            ) : (
              <div className="rounded-xl bg-[#f8faf8] border border-[#edf3ee] p-4 space-y-3">
                <p className="text-xs text-[#5c7a6e]">
                  Connect your Slack workspace to receive automated notifications when:
                </p>
                <ul className="space-y-1 text-[11px] list-disc list-inside text-[#708a7f]">
                  <li>A sender reaches their configured hourly sending threshold (jobs are rescheduled)</li>
                  <li>A scheduled outreach campaign finishes dispatching all recipients</li>
                  <li>Delivery errors or bounces occur</li>
                </ul>

                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleConnectSlack}
                    disabled={slackActionLoading}
                    className="flex items-center gap-2 rounded-lg bg-[#164b38] px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-[#1f5e47] disabled:opacity-50 transition"
                  >
                    <ExternalLink className="size-3.5" />
                    Connect Slack Workspace
                  </button>
                  <span className="text-[11px] text-[#829c91]">
                    Requires <code className="bg-[#edf3ee] px-1 rounded">SLACK_CLIENT_ID</code> in environment variables.
                  </span>
                </div>
              </div>
            )}

            {slackMessage && (
              <div className="mt-3 rounded-lg border border-[#cfe1d5] bg-[#f0f9f3] p-2.5 text-xs text-[#164b38]">
                {slackMessage}
              </div>
            )}
          </section>
        </div>

        {/* ── RIGHT / SIDEBAR AREA (4 Cols on XL) ──────────────────────── */}
        <div className="space-y-6 xl:col-span-4">
          {/* Account Profile Card */}
          <section className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
            <div className="flex items-center gap-2.5 border-b border-[#edf3ee] pb-3 mb-4">
              <div className="flex size-8 items-center justify-center rounded-lg bg-[#e8f6eb] text-[#164b38]">
                <UserIcon className="size-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#12332a]">Workspace Account</h2>
                <p className="text-xs text-[#708a7f]">Active authentication session</p>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">Display Name</dt>
                <dd className="mt-0.5 text-sm font-semibold text-[#12332a]">{displayName}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">Account Email</dt>
                <dd className="mt-0.5 text-xs font-medium text-[#12332a] truncate">{user?.email || '—'}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">Auth Provider</dt>
                <dd className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-[#12332a]">
                  <ShieldCheck className="size-3.5 text-[#2e7d5b]" />
                  {provider}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">Backend Verification</dt>
                <dd className="mt-1">
                  {backendStatus.verified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#e8f6eb] px-2.5 py-0.5 text-xs font-semibold text-[#285841]">
                      <CheckCircle2 className="size-3" /> Token Verified
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                      <AlertCircle className="size-3" /> Not verified
                    </span>
                  )}
                </dd>
              </div>
            </div>
          </section>

          {/* Email Delivery & Transport */}
          <section className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
            <div className="flex items-center gap-2.5 border-b border-[#edf3ee] pb-3 mb-4">
              <div className="flex size-8 items-center justify-center rounded-lg bg-[#e8f6eb] text-[#164b38]">
                <Server className="size-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#12332a]">Email Transport</h2>
                <p className="text-xs text-[#708a7f]">Outgoing SMTP delivery mechanism</p>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-[#edf3ee] p-2.5 bg-[#fbfdfb]">
                <span className="text-[#708a7f]">Transport Mode</span>
                <span className="font-semibold text-[#164b38]">
                  {process.env.NEXT_PUBLIC_SMTP_HOST ? 'Production SMTP' : 'Ethereal Test Account'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[#edf3ee] p-2.5 bg-[#fbfdfb]">
                <span className="text-[#708a7f]">Encryption</span>
                <span className="font-semibold text-[#12332a]">STARTTLS (Port 587)</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[#edf3ee] p-2.5 bg-[#fbfdfb]">
                <span className="text-[#708a7f]">Preview URLs</span>
                <span className="font-semibold text-[#285841]">Logged to terminal</span>
              </div>
            </div>
            <p className="mt-3 text-[11px] text-[#708a7f]">
              When running in test mode, every dispatched email produces a clickable Ethereal URL in backend logs for visual verification.
            </p>
          </section>

          {/* Deliverability Best Practices */}
          <section className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
            <div className="flex items-center gap-2.5 border-b border-[#edf3ee] pb-3 mb-4">
              <div className="flex size-8 items-center justify-center rounded-lg bg-[#e8f6eb] text-[#164b38]">
                <Sparkles className="size-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#12332a]">Outreach Best Practices</h2>
                <p className="text-xs text-[#708a7f]">Maintaining inbox deliverability</p>
              </div>
            </div>

            <ul className="space-y-2 text-[11px] text-[#5c7a6e] list-disc list-inside">
              <li>Keep send pace below 40 emails/hour per mailbox</li>
              <li>Space individual sends with at least 30s delays</li>
              <li>Warm up new sender domains gradually over 2 weeks</li>
              <li>Personalize body copy using CSV attributes</li>
            </ul>
          </section>

          {/* Sign Out Card */}
          <section className="rounded-xl border border-[#fecaca] bg-[#fff5f5] p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold text-[#991b1b]">End Active Session</h3>
                <p className="text-[11px] text-[#b91c1c]/80 mt-0.5">Signs out of Firebase on this device.</p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="flex items-center gap-1.5 rounded-lg bg-[#b91c1c] px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#991b1b]"
              >
                <LogOut className="size-3.5" />
                Sign Out
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
