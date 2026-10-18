'use client'

import React, { useState, useEffect, useMemo } from 'react'
import {
  X,
  Clock3,
  CheckCircle2,
  AlertCircle,
  Download,
  FileText,
  Image as ImageIcon,
  FileArchive,
  ExternalLink,
  RotateCw,
  ChevronDown,
  ChevronUp,
  User,
  Eye,
  Paperclip,
  ArrowLeft,
  Mail,
  ShieldCheck,
  Send,
  Building,
} from 'lucide-react'
import { EmailItem } from './types'
import { useAuth } from '@/lib/auth-context'
import { fetchWithAuth } from '@/lib/api-client'

interface RecipientDetail {
  id: string
  email: string
  first_name?: string | null
  company?: string | null
  status: 'pending' | 'queued' | 'sent' | 'failed' | 'bounced'
  error_message?: string | null
  error_detail?: string | null
  preview_url?: string | null
  sent_at?: string | null
  created_at?: string
}

interface AttachmentDetail {
  id: string
  campaign_id: string
  original_name: string
  stored_name: string
  mime_type: string
  file_size: number
  created_at: string
}

interface CampaignDetail {
  id: string
  subject: string
  body: string
  html_body?: string | null
  sender_name?: string | null
  sender_email: string
  status: string
  scheduled_at: string
  delay_seconds: number
  hourly_limit: number
  total_recipients: number
  sent_count: number
  failed_count: number
  is_starred: boolean
  created_at: string
  actual_sent?: number
  actual_failed?: number
}

interface EmailDetailModalProps {
  email: EmailItem | null
  onClose: () => void
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

function getFileIcon(mimeType: string) {
  if (mimeType.startsWith('image/')) return <ImageIcon className="size-4 text-emerald-600" />
  if (mimeType.includes('pdf')) return <FileText className="size-4 text-red-500" />
  if (mimeType.includes('zip') || mimeType.includes('compressed')) return <FileArchive className="size-4 text-amber-500" />
  return <FileText className="size-4 text-blue-500" />
}

export function EmailDetailModal({ email, onClose }: EmailDetailModalProps) {
  const { user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null)
  const [recipients, setRecipients] = useState<RecipientDetail[]>([])
  const [attachments, setAttachments] = useState<AttachmentDetail[]>([])
  const [error, setError] = useState('')
  const [showRecipientDetails, setShowRecipientDetails] = useState(false)
  const [selectedRecipientId, setSelectedRecipientId] = useState<string>('all')
  const [retryingId, setRetryingId] = useState<string | null>(null)
  const [retryMessage, setRetryMessage] = useState<string | null>(null)

  // Fetch full live campaign data from backend
  useEffect(() => {
    if (!email?.id || !user) return

    let isMounted = true
    setLoading(true)
    setError('')

    async function loadDetails() {
      try {
        const res = await fetchWithAuth(`/api/campaigns/${email!.id}`, { method: 'GET' }, user)
        if (isMounted) {
          if (res.ok && res.data?.campaign) {
            setCampaign(res.data.campaign)
            setRecipients(Array.isArray(res.data.recipients) ? res.data.recipients : [])
            setAttachments(Array.isArray(res.data.attachments) ? res.data.attachments : [])
          } else {
            setError(res.data?.error || 'Failed to load campaign details')
          }
        }
      } catch (err: any) {
        if (isMounted) setError(err.message || 'Network error loading campaign details')
      } finally {
        if (isMounted) setLoading(false)
      }
    }

    loadDetails()
    return () => {
      isMounted = false
    }
  }, [email?.id, user])

  // Resolve personalized variables
  const resolvedContent = useMemo(() => {
    const rawBody = campaign?.body || email?.body || ''
    const rawHtml = campaign?.html_body || null

    if (selectedRecipientId === 'all') {
      return { body: rawBody, html: rawHtml, recipient: null }
    }

    const targetRecipient = recipients.find((r) => r.id === selectedRecipientId)
    if (!targetRecipient) {
      return { body: rawBody, html: rawHtml, recipient: null }
    }

    const firstName = (targetRecipient.first_name || '').trim()
    const company = (targetRecipient.company || '').trim()
    const emailAddr = (targetRecipient.email || '').trim()

    const resolve = (tpl: string) =>
      tpl
        .replace(/\{\{\s*(?:first_name|name)\s*\}\}/gi, firstName || 'there')
        .replace(/\{\{\s*company\s*\}\}/gi, company || 'your company')
        .replace(/\{\{\s*email\s*\}\}/gi, emailAddr)

    return {
      body: resolve(rawBody),
      html: rawHtml ? resolve(rawHtml) : null,
      recipient: targetRecipient,
    }
  }, [campaign, email, selectedRecipientId, recipients])

  // Retry failed delivery
  const handleRetryRecipient = async (recipientId: string) => {
    if (!user) return
    setRetryingId(recipientId)
    setRetryMessage(null)

    try {
      const res = await fetchWithAuth(
        `/api/queue/retry/${recipientId}`,
        { method: 'POST' },
        user
      )
      if (res.ok) {
        setRetryMessage('Delivery re-queued successfully!')
        // Update local status to queued
        setRecipients((prev) =>
          prev.map((r) =>
            r.id === recipientId
              ? { ...r, status: 'queued', error_message: null, error_detail: null }
              : r
          )
        )
      } else {
        setRetryMessage(res.data?.error || 'Failed to retry delivery')
      }
    } catch {
      setRetryMessage('Network error while retrying')
    } finally {
      setRetryingId(null)
      setTimeout(() => setRetryMessage(null), 4000)
    }
  }

  // Download attachment handler with auth
  const handleDownloadAttachment = async (att: AttachmentDetail) => {
    if (!user) return
    try {
      const token = await user.getIdToken()
      const backendUrl = process.env.NEXT_PUBLIC_EXPRESS_API_URL || 'http://localhost:5000'
      const response = await fetch(`${backendUrl}/api/attachments/${att.id}/download`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) throw new Error('Download failed')

      const blob = await response.blob()
      const downloadUrl = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = downloadUrl
      link.download = att.original_name
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(downloadUrl)
    } catch (err: any) {
      alert(`Could not download attachment: ${err.message}`)
    }
  }

  if (!email) return null

  const isSent = (campaign?.status === 'completed') || email.status === 'Sent'
  const isFailed = (campaign?.status === 'failed') || email.status === 'Failed'
  const isScheduled = !isSent && !isFailed

  const effectiveSubject = campaign?.subject || email.subject
  const effectiveSenderName = campaign?.sender_name || 'ReachInbox Outreach'
  const effectiveSenderEmail = campaign?.sender_email || email.recipient
  const effectiveDate = campaign?.scheduled_at || email.createdAt || new Date().toISOString()

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#092419]/55 p-2 sm:p-4 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
    >
      <div className="relative flex flex-col w-full max-w-4xl max-h-[92vh] overflow-hidden rounded-2xl border border-[#dbe9df] bg-white shadow-2xl animate-in zoom-in-95 duration-200">
        {/* Top Gmail Navigation Toolbar */}
        <div className="flex items-center justify-between border-b border-[#e2ebe5] bg-[#f8faf8] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold text-[#3b5749] hover:bg-[#ebf3ed] hover:text-[#164b38] transition"
              title="Back to email list"
            >
              <ArrowLeft className="size-4" />
              <span>Back</span>
            </button>
            <div className="h-4 w-px bg-[#dbe9df]" />
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                isSent
                  ? 'border border-[#c4e6ce] bg-[#e8f6eb] text-[#285841]'
                  : isFailed
                  ? 'border border-[#fecaca] bg-[#fef2f2] text-[#991b1b]'
                  : 'border border-[#f5e2b8] bg-[#fff8eb] text-[#9a6a1a]'
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  isSent ? 'bg-[#2e7d5b]' : isFailed ? 'bg-[#dc2626]' : 'bg-[#d97706]'
                }`}
              />
              {isSent ? 'Sent' : isFailed ? 'Failed' : 'Scheduled'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden text-[11px] text-[#708a7f] sm:inline">
              Pacing: {campaign?.delay_seconds ?? email.delay ?? 30}s delay · {campaign?.hourly_limit ?? email.limit ?? 40}/hr
            </span>
            <button
              type="button"
              onClick={onClose}
              className="flex size-7 items-center justify-center rounded-lg text-[#708a7f] hover:bg-[#ebf3ed] hover:text-[#164b38] transition"
              aria-label="Close"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Email Subject Title */}
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <h2 className="text-xl font-bold tracking-tight text-[#12332a] sm:text-2xl">
              {effectiveSubject}
            </h2>
            <span className="text-xs text-[#708a7f]">
              {new Date(effectiveDate).toLocaleString(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </span>
          </div>

          {/* Sender & Recipient Header (Gmail-Style) */}
          <div className="rounded-xl border border-[#edf3ee] bg-[#fbfdfb] p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                {/* Sender Avatar */}
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#164b38] font-bold text-white shadow-xs">
                  {effectiveSenderName.charAt(0).toUpperCase()}
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-[#12332a]">
                      {effectiveSenderName}
                    </span>
                    <span className="text-xs text-[#708a7f]">
                      &lt;{effectiveSenderEmail}&gt;
                    </span>
                  </div>

                  {/* To Line */}
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#5c7a6e]">
                    <span>to</span>
                    {recipients.length > 0 ? (
                      recipients.slice(0, 3).map((r) => (
                        <span
                          key={r.id}
                          className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 font-medium text-[#12332a] border border-[#dbe9df]"
                        >
                          {r.first_name ? `${r.first_name} (${r.email})` : r.email}
                        </span>
                      ))
                    ) : (
                      <span className="font-medium text-[#12332a]">
                        {email.recipientsCount || 1} recipient{email.recipientsCount !== 1 ? 's' : ''}
                      </span>
                    )}

                    {recipients.length > 3 && (
                      <span className="text-[11px] text-[#708a7f]">
                        +{recipients.length - 3} more
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowRecipientDetails((prev) => !prev)}
                      className="ml-1 inline-flex items-center gap-0.5 text-[11px] font-medium text-[#164b38] hover:underline"
                    >
                      {showRecipientDetails ? 'hide details' : 'details'}
                      {showRecipientDetails ? (
                        <ChevronUp className="size-3" />
                      ) : (
                        <ChevronDown className="size-3" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Delivery Status Summary */}
              <div className="text-right shrink-0">
                <span className="text-xs font-semibold text-[#12332a]">
                  {campaign?.sent_count ?? email.sentCount ?? 0} / {campaign?.total_recipients ?? email.recipientsCount ?? 1} sent
                </span>
                {(campaign?.failed_count ?? email.failedCount ?? 0) > 0 && (
                  <p className="text-[11px] font-medium text-red-600">
                    {campaign?.failed_count ?? email.failedCount} delivery failure{((campaign?.failed_count ?? email.failedCount) || 0) > 1 ? 's' : ''}
                  </p>
                )}
              </div>
            </div>

            {/* Expanded Gmail Metadata Details */}
            {showRecipientDetails && (
              <div className="mt-3 border-t border-[#edf3ee] pt-3 text-xs text-[#5c7a6e] grid grid-cols-1 sm:grid-cols-2 gap-2 animate-in fade-in duration-150">
                <div>
                  <span className="font-semibold text-[#12332a]">From: </span>
                  {effectiveSenderName} &lt;{effectiveSenderEmail}&gt;
                </div>
                <div>
                  <span className="font-semibold text-[#12332a]">Reply-to: </span>
                  {effectiveSenderEmail}
                </div>
                <div>
                  <span className="font-semibold text-[#12332a]">Date: </span>
                  {new Date(effectiveDate).toUTCString()}
                </div>
                <div>
                  <span className="font-semibold text-[#12332a]">Security: </span>
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <ShieldCheck className="size-3.5" /> Ethereal SMTP TLS Encrypted
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Personalization Variable Preview Switcher */}
          {recipients.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e2ebe5] bg-[#f8faf8] px-3.5 py-2">
              <div className="flex items-center gap-2 text-xs text-[#3b5749]">
                <User className="size-3.5 text-[#164b38]" />
                <span className="font-semibold">Resolved Personalization Preview:</span>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={selectedRecipientId}
                  onChange={(e) => setSelectedRecipientId(e.target.value)}
                  className="rounded-md border border-[#dbe9df] bg-white px-2.5 py-1 text-xs text-[#12332a] outline-none focus:border-[#164b38]"
                >
                  <option value="all">Raw template (&#123;&#123;first_name&#125;&#125;, &#123;&#123;company&#125;&#125;)</option>
                  {recipients.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.first_name ? `${r.first_name} - ${r.email}` : r.email} ({r.status})
                    </option>
                  ))}
                </select>

                {resolvedContent.recipient && (
                  <span className="text-[11px] text-[#708a7f] hidden sm:inline">
                    Showing resolved copy for {resolvedContent.recipient.email}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Email Body Message (Formatted HTML or clean text) */}
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#708a7f]">
              Email Content
            </h3>
            <div className="min-h-[160px] rounded-xl border border-[#e2ebe5] bg-white p-5 text-sm text-[#12332a] shadow-xs">
              {resolvedContent.html ? (
                <div
                  className="prose prose-sm max-w-none text-[#12332a] leading-relaxed [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_a]:text-[#164b38] [&_a]:underline"
                  dangerouslySetInnerHTML={{ __html: resolvedContent.html }}
                />
              ) : (
                <div className="whitespace-pre-wrap leading-relaxed font-sans text-xs sm:text-sm">
                  {resolvedContent.body || 'No content provided in this email.'}
                </div>
              )}
            </div>
          </div>

          {/* Attachments Section */}
          {attachments.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#708a7f]">
                <Paperclip className="size-3.5 text-[#164b38]" />
                <span>Attachments ({attachments.length})</span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#e2ebe5] bg-[#fbfdfb] p-3 shadow-2xs hover:bg-[#f4f8f5] transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white border border-[#e2ebe5]">
                        {getFileIcon(att.mime_type)}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#12332a]" title={att.original_name}>
                          {att.original_name}
                        </p>
                        <p className="text-[10px] text-[#708a7f]">
                          {formatFileSize(att.file_size)} · {att.mime_type.split('/')[1]?.toUpperCase() || 'FILE'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDownloadAttachment(att)}
                        className="flex size-7 items-center justify-center rounded-lg border border-[#dbe9df] bg-white text-[#164b38] hover:bg-[#164b38] hover:text-white transition"
                        title="Download attachment"
                      >
                        <Download className="size-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Per-Recipient Delivery Status Breakdown */}
          <div className="space-y-2 pt-2 border-t border-[#edf3ee]">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#708a7f]">
                Recipient Delivery Audit ({recipients.length})
              </h3>
              {retryMessage && (
                <span className="text-xs font-medium text-[#164b38] animate-in fade-in">
                  {retryMessage}
                </span>
              )}
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-6 text-xs text-[#708a7f]">
                <RotateCw className="size-4 animate-spin text-[#164b38] mr-2" />
                <span>Loading recipient delivery records...</span>
              </div>
            ) : recipients.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#dbe9df] p-4 text-center text-xs text-[#708a7f]">
                No individual recipient records found for this campaign.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#e2ebe5] bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#edf3ee] bg-[#f8faf8] text-[11px] font-semibold text-[#5c7a6e]">
                    <tr>
                      <th className="px-3.5 py-2.5">Recipient</th>
                      <th className="px-3.5 py-2.5">Status</th>
                      <th className="px-3.5 py-2.5">Timestamp</th>
                      <th className="px-3.5 py-2.5">Ethereal Preview / Details</th>
                      <th className="px-3.5 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf3ee]">
                    {recipients.map((r) => {
                      const rSent = r.status === 'sent'
                      const rFailed = r.status === 'failed'
                      const rQueued = r.status === 'queued' || r.status === 'pending'

                      return (
                        <tr key={r.id} className="hover:bg-[#fbfdfb] transition">
                          <td className="px-3.5 py-2.5">
                            <div className="font-semibold text-[#12332a]">{r.email}</div>
                            {(r.first_name || r.company) && (
                              <div className="text-[10px] text-[#708a7f]">
                                {[r.first_name, r.company].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                rSent
                                  ? 'border border-[#c4e6ce] bg-[#e8f6eb] text-[#285841]'
                                  : rFailed
                                  ? 'border border-[#fecaca] bg-[#fef2f2] text-[#991b1b]'
                                  : 'border border-[#f5e2b8] bg-[#fff8eb] text-[#9a6a1a]'
                              }`}
                            >
                              <span
                                className={`size-1.5 rounded-full ${
                                  rSent ? 'bg-[#2e7d5b]' : rFailed ? 'bg-[#dc2626]' : 'bg-[#d97706]'
                                }`}
                              />
                              {r.status.toUpperCase()}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-[#5c7a6e]">
                            {r.sent_at
                              ? new Date(r.sent_at).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  second: '2-digit',
                                })
                              : r.created_at
                              ? new Date(r.created_at).toLocaleDateString()
                              : 'Pending slot'}
                          </td>
                          <td className="px-3.5 py-2.5">
                            {r.preview_url ? (
                              <a
                                href={r.preview_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-[#164b38] hover:underline"
                                title="Open Ethereal web sandbox preview"
                              >
                                <span>View in Ethereal</span>
                                <ExternalLink className="size-3" />
                              </a>
                            ) : rFailed ? (
                              <span className="text-red-600 text-[11px]" title={r.error_detail || r.error_message || ''}>
                                {r.error_message || 'SMTP delivery failure'}
                              </span>
                            ) : (
                              <span className="text-[#829c91] text-[11px]">Awaiting worker slot</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right">
                            {rFailed ? (
                              <button
                                type="button"
                                onClick={() => handleRetryRecipient(r.id)}
                                disabled={retryingId === r.id}
                                className="inline-flex items-center gap-1 rounded bg-[#164b38] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#1f5e47] disabled:opacity-50"
                              >
                                <RotateCw className={`size-3 ${retryingId === r.id ? 'animate-spin' : ''}`} />
                                <span>Retry</span>
                              </button>
                            ) : (
                              <span className="text-[#829c91] text-[11px]">—</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Modal Bottom Action Bar */}
        <div className="flex items-center justify-between border-t border-[#e2ebe5] bg-[#f8faf8] px-6 py-3">
          <div className="flex items-center gap-2 text-xs text-[#708a7f]">
            <span>ID: {email.id.slice(0, 8)}...</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#164b38] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1f5e47]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
