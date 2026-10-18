'use client'

import React, { useState, useRef, useCallback } from 'react'
import {
  X,
  Send,
  Mail,
  Upload,
  Users,
  CheckCircle2,
  AlertCircle,
  Clock3,
  Zap,
  ChevronDown,
  FileText,
  Trash2,
  Paperclip,
  RotateCw,
} from 'lucide-react'
import { SmartComposeEditor } from './smart-compose-editor'
import { useAuth } from '@/lib/auth-context'

export interface AttachedFile {
  originalName: string
  storedName: string
  filePath: string
  mimeType: string
  fileSize: number
  previewUrl?: string
}

interface RecipientPreview {
  email: string
  first_name?: string
  company?: string
}

interface ComposeModalProps {
  isOpen: boolean
  onClose: () => void
  onSchedule: (data: {
    subject: string
    body: string
    html_body?: string
    attachments?: AttachedFile[]
    recipients: (string | { email: string; first_name?: string; company?: string })[]
    scheduledAt: string
    delay: number
    limit: number
    senderName?: string
    senderEmail?: string
    csvFile?: File | null
  }) => Promise<void>
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function parseInlineEmails(raw: string): RecipientPreview[] {
  const lines = raw.split(/[\r\n]+/).map(l => l.trim()).filter(Boolean)
  const results: RecipientPreview[] = []
  const seen = new Set<string>()

  for (const line of lines) {
    // 1. Format: "Alice Smith <alice@example.com>" or "Alice <alice@example.com>"
    const angleMatch = line.match(/^(.*?)[<]([^\s@]+@[^\s@]+\.[^\s@]+)[>]/)
    if (angleMatch) {
      const email = angleMatch[2].toLowerCase().trim()
      const name = angleMatch[1].trim().replace(/^["']|["']$/g, '')
      if (EMAIL_RE.test(email) && !seen.has(email)) {
        seen.add(email)
        results.push({ email, first_name: name || undefined })
      }
      continue
    }

    // 2. Format: "alice@example.com, Alice, Acme Corp" or "alice@example.com, Alice"
    if (line.includes(',')) {
      const parts = line.split(',').map(p => p.trim().replace(/^["']|["']$/g, ''))
      const emailPart = parts.find(p => EMAIL_RE.test(p))
      if (emailPart) {
        const email = emailPart.toLowerCase().trim()
        const otherParts = parts.filter(p => p !== emailPart)
        if (!seen.has(email)) {
          seen.add(email)
          results.push({
            email,
            first_name: otherParts[0] || undefined,
            company: otherParts[1] || undefined,
          })
        }
        continue
      }
    }

    // 3. Fallback: split by whitespace or semicolons
    const tokens = line.split(/[\s;]+/).map(t => t.trim().toLowerCase()).filter(t => EMAIL_RE.test(t))
    for (const email of tokens) {
      if (!seen.has(email)) {
        seen.add(email)
        results.push({ email })
      }
    }
  }

  return results
}

function defaultScheduledAt() {
  const d = new Date()
  d.setMinutes(d.getMinutes() + 30)
  const offset = d.getTimezoneOffset() * 60000
  return new Date(d.getTime() - offset).toISOString().slice(0, 16)
}

type Step = 'compose' | 'review'

export function ComposeModal({ isOpen, onClose, onSchedule }: ComposeModalProps) {
  const { user } = useAuth()
  const [step, setStep] = useState<Step>('compose')

  // Form fields
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [htmlBody, setHtmlBody] = useState('')
  const [senderName, setSenderName] = useState('')
  const [senderEmail, setSenderEmail] = useState('')
  const [recipientInput, setRecipientInput] = useState('')
  const [inlineRecipients, setInlineRecipients] = useState<RecipientPreview[]>([])
  const [csvFile, setCsvFile] = useState<File | null>(null)
  const [csvPreview, setCsvPreview] = useState<RecipientPreview[]>([])
  const [csvError, setCsvError] = useState('')
  const [delay, setDelay] = useState(30)
  const [limit, setLimit] = useState(40)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  // Email Attachments state
  const [attachments, setAttachments] = useState<AttachedFile[]>([])
  const [isUploadingAttachments, setIsUploadingAttachments] = useState(false)
  const [attachmentError, setAttachmentError] = useState('')
  const attachmentInputRef = useRef<HTMLInputElement>(null)

  const handleAttachmentFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return
    setAttachmentError('')

    const fileArr = Array.from(files)
    // Check individual and total size limit
    for (const f of fileArr) {
      if (f.size > 15 * 1024 * 1024) {
        setAttachmentError(`"${f.name}" exceeds the 15MB file size limit.`)
        return
      }
    }

    setIsUploadingAttachments(true)
    try {
      const formData = new FormData()
      fileArr.forEach((f) => formData.append('files', f))

      const token = user ? await user.getIdToken() : ''
      const backendUrl = process.env.NEXT_PUBLIC_EXPRESS_API_URL || 'http://localhost:5000'
      const res = await fetch(`${backendUrl}/api/attachments/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      })
      const json = await res.json()
      if (res.ok && Array.isArray(json.attachments)) {
        const newItems: AttachedFile[] = json.attachments.map((att: any, idx: number) => {
          const match = fileArr[idx]
          let previewUrl: string | undefined = undefined
          if (match && match.type.startsWith('image/')) {
            try { previewUrl = URL.createObjectURL(match) } catch {}
          }
          return {
            originalName: att.originalName,
            storedName: att.storedName,
            filePath: att.filePath,
            mimeType: att.mimeType,
            fileSize: att.fileSize,
            previewUrl,
          }
        })
        setAttachments((prev) => [...prev, ...newItems])
      } else {
        setAttachmentError(json.error || 'Failed to upload attachment')
      }
    } catch (err: any) {
      setAttachmentError(err.message || 'Network error uploading attachment')
    } finally {
      setIsUploadingAttachments(false)
    }
  }

  // Date & Time picker state (AM/PM & 24h aware with timezone)
  const [timeMode, setTimeMode] = useState<'12h' | '24h'>('12h')
  const [datePart, setDatePart] = useState(() => {
    const d = new Date(Date.now() + 30 * 60000)
    return d.toISOString().slice(0, 10)
  })
  const [hourPart, setHourPart] = useState<number>(() => {
    const d = new Date(Date.now() + 30 * 60000)
    const h = d.getHours()
    return h % 12 === 0 ? 12 : h % 12
  })
  const [minutePart, setMinutePart] = useState<number>(() => {
    const d = new Date(Date.now() + 30 * 60000)
    return d.getMinutes()
  })
  const [intervalUnit, setIntervalUnit] = useState<'min' | 'sec'>('sec')
  const [intervalValue, setIntervalValue] = useState<number>(30)
  const effectiveDelay = intervalUnit === 'min'
    ? Math.max(1, Math.round(Number(intervalValue || 1) * 60))
    : Math.max(1, Number(intervalValue || 5))
  const [periodPart, setPeriodPart] = useState<'AM' | 'PM'>(() => {
    const d = new Date(Date.now() + 30 * 60000)
    return d.getHours() >= 12 ? 'PM' : 'AM'
  })
  const [h24Part, setH24Part] = useState<number>(() => {
    const d = new Date(Date.now() + 30 * 60000)
    return d.getHours()
  })

  const timezoneInfo = React.useMemo(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local'
      const offsetMin = -new Date().getTimezoneOffset()
      const sign = offsetMin >= 0 ? '+' : '-'
      const h = Math.floor(Math.abs(offsetMin) / 60)
      const m = Math.abs(offsetMin) % 60
      return `${tz} (UTC${sign}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')})`
    } catch {
      return 'Local Time'
    }
  }, [])

  const scheduledDateObj = React.useMemo(() => {
    try {
      const [y, m, d] = (datePart || new Date().toISOString().slice(0, 10)).split('-').map(Number)
      let finalHour = 0
      if (timeMode === '12h') {
        const raw = hourPart % 12
        finalHour = periodPart === 'PM' ? raw + 12 : raw
      } else {
        finalHour = Math.min(23, Math.max(0, h24Part))
      }
      return new Date(y, m - 1, d, finalHour, minutePart, 0)
    } catch {
      return new Date(Date.now() + 30 * 60000)
    }
  }, [datePart, hourPart, minutePart, periodPart, h24Part, timeMode])

  const applyPreset = useCallback((minutesFromNow: number) => {
    const d = new Date(Date.now() + minutesFromNow * 60000)
    setDatePart(d.toISOString().slice(0, 10))
    const h = d.getHours()
    setHourPart(h % 12 === 0 ? 12 : h % 12)
    setH24Part(h)
    setPeriodPart(h >= 12 ? 'PM' : 'AM')
    setMinutePart(d.getMinutes())
  }, [])

  const applyTomorrowMorning = useCallback(() => {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    d.setHours(9, 0, 0, 0)
    setDatePart(d.toISOString().slice(0, 10))
    setHourPart(9)
    setH24Part(9)
    setPeriodPart('AM')
    setMinutePart(0)
  }, [])

  const fileInputRef = useRef<HTMLInputElement>(null)

  const allRecipients: RecipientPreview[] = csvFile ? csvPreview : inlineRecipients

  const handleRecipientsChange = useCallback((value: string) => {
    setRecipientInput(value)
    if (!csvFile) {
      setInlineRecipients(parseInlineEmails(value))
    }
  }, [csvFile])

  const handleFileSelect = useCallback((file: File | null) => {
    if (!file) {
      setCsvFile(null)
      setCsvPreview([])
      setCsvError('')
      return
    }

    const ext = file.name.split('.').pop()?.toLowerCase()
    if (ext !== 'csv' && ext !== 'txt') {
      setCsvError('Only CSV or TXT files are supported')
      return
    }

    setCsvFile(file)
    setCsvError('')

    const reader = new FileReader()
    reader.onload = (e) => {
      const text = e.target?.result as string || ''
      const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
      const firstLine = lines[0] || ''
      const isCSV = firstLine.toLowerCase().includes('email') || firstLine.includes(',')

      if (isCSV) {
        const headers = firstLine.split(',').map(h => h.trim().toLowerCase())
        const emailIdx = headers.findIndex(h => h === 'email')
        const nameIdx = headers.findIndex(h => h.includes('name'))
        const companyIdx = headers.findIndex(h => h === 'company' || h === 'organization')

        if (emailIdx === -1) {
          setCsvError('CSV must have an "email" column header')
          setCsvFile(null)
          return
        }

        const parsed: RecipientPreview[] = []
        const seen = new Set<string>()
        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(',').map(c => c.trim().replace(/^"|"$/g, ''))
          const email = cols[emailIdx]?.toLowerCase()
          if (!email || !EMAIL_RE.test(email) || seen.has(email)) continue
          seen.add(email)
          parsed.push({
            email,
            first_name: nameIdx >= 0 ? cols[nameIdx] || undefined : undefined,
            company: companyIdx >= 0 ? cols[companyIdx] || undefined : undefined,
          })
        }
        setCsvPreview(parsed)
      } else {
        const parsed: RecipientPreview[] = []
        const seen = new Set<string>()
        for (const line of lines) {
          const email = line.toLowerCase()
          if (!EMAIL_RE.test(email) || seen.has(email)) continue
          seen.add(email)
          parsed.push({ email })
        }
        setCsvPreview(parsed)
      }
    }
    reader.readAsText(file)
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    const file = e.dataTransfer.files[0]
    if (file) handleFileSelect(file)
  }, [handleFileSelect])

  const canProceed = subject.trim() && body.trim() && allRecipients.length > 0

  async function handleSubmit() {
    if (!canProceed) return
    setIsSubmitting(true)
    setSubmitError('')
    try {
      await onSchedule({
        subject: subject.trim(),
        body: body.trim(),
        html_body: htmlBody.trim() || undefined,
        attachments: attachments.length ? attachments : undefined,
        recipients: allRecipients.map(r => ({
          email: r.email,
          first_name: r.first_name,
          company: r.company,
        })),
        scheduledAt: scheduledDateObj.toISOString(),
        delay: effectiveDelay,
        limit,
        senderName: senderName.trim() || undefined,
        senderEmail: senderEmail.trim() || undefined,
        csvFile: csvFile || null,
      })
      handleClose()
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to schedule campaign. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleClose() {
    setStep('compose')
    setSubject('')
    setBody('')
    setHtmlBody('')
    setAttachments([])
    setAttachmentError('')
    setSenderName('')
    setSenderEmail('')
    setRecipientInput('')
    setInlineRecipients([])
    setCsvFile(null)
    setCsvPreview([])
    setCsvError('')
    applyPreset(30)
    setDelay(30)
    setLimit(40)
    setSubmitError('')
    onClose()
  }

  if (!isOpen) return null

  // Estimate schedule duration
  const estimatedMinutes = allRecipients.length > 0
    ? Math.ceil((allRecipients.length * delay) / 60)
    : 0

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#092419]/40 p-4 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && handleClose()}
    >
      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#dbe9df] bg-white shadow-2xl">

        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#edf3ee] bg-white px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-[#e8f6eb] text-[#164b38]">
              <Mail className="size-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#12332a]">
                {step === 'compose' ? 'Compose Campaign' : 'Review & Schedule'}
              </h2>
              <p className="text-xs text-[#708a7f]">
                {step === 'compose'
                  ? 'Configure your outreach campaign'
                  : `${allRecipients.length} recipients · est. ${estimatedMinutes}m dispatch`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Step indicators */}
            <div className="flex items-center gap-1.5 mr-2">
              {(['compose', 'review'] as Step[]).map((s, i) => (
                <div
                  key={s}
                  className={`h-1.5 rounded-full transition-all ${
                    step === s ? 'w-5 bg-[#164b38]' : i < ['compose','review'].indexOf(step) ? 'w-3 bg-[#2e7d5b]' : 'w-3 bg-[#dbe9df]'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="flex size-8 items-center justify-center rounded-lg text-[#708a7f] transition hover:bg-[#f4f8f5] hover:text-[#164b38]"
              aria-label="Close"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Step 1: Compose */}
        {step === 'compose' && (
          <div className="p-6 space-y-5">
            {/* Sender */}
            <div className="rounded-xl border border-[#edf3ee] bg-[#fbfdfb] p-4 space-y-3">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">
                Sender Identity
              </span>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#3b5749] mb-1">Sender Name</label>
                  <input
                    type="text"
                    value={senderName}
                    onChange={e => setSenderName(e.target.value)}
                    placeholder="Your Name or Company"
                    className="w-full rounded-lg border border-[#dbe9df] bg-white px-3 py-2 text-sm text-[#12332a] placeholder:text-[#829c91] outline-none focus:border-[#164b38] focus:ring-1 focus:ring-[#164b38]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#3b5749] mb-1">From Email (optional)</label>
                  <input
                    type="email"
                    value={senderEmail}
                    onChange={e => setSenderEmail(e.target.value)}
                    placeholder="uses default if empty"
                    className="w-full rounded-lg border border-[#dbe9df] bg-white px-3 py-2 text-sm text-[#12332a] placeholder:text-[#829c91] outline-none focus:border-[#164b38] focus:ring-1 focus:ring-[#164b38]/20"
                  />
                </div>
              </div>
            </div>

            {/* Subject */}
            <div>
              <label className="block text-xs font-semibold text-[#3b5749] mb-1.5">
                Subject Line <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={subject}
                onChange={e => setSubject(e.target.value)}
                placeholder="e.g. A quick idea for {{company}}"
                className="w-full rounded-lg border border-[#dbe9df] bg-[#fdfefe] px-3.5 py-2.5 text-sm text-[#12332a] placeholder:text-[#829c91] outline-none transition focus:border-[#164b38] focus:bg-white focus:ring-1 focus:ring-[#164b38]/20"
              />
            </div>

            {/* Body with formatting toolbar */}
            <div>
              <label className="block text-xs font-semibold text-[#3b5749] mb-1.5">
                Message Body <span className="text-red-500">*</span>
              </label>
              <SmartComposeEditor
                rows={6}
                value={body}
                htmlValue={htmlBody}
                onChange={(plainText, richHtml) => {
                  setBody(plainText)
                  if (richHtml) setHtmlBody(richHtml)
                }}
                placeholder={"Hi {{first_name}},\n\nThought your team at {{company}} might find this useful…\n\nBest,\nYour Name"}
              />
              <p className="mt-1 text-[11px] text-[#829c91]">
                Use <code className="text-[#2e7d5b]">{'{{first_name}}'}</code>, <code className="text-[#2e7d5b]">{'{{company}}'}</code>, <code className="text-[#2e7d5b]">{'{{email}}'}</code> for personalization · Press <kbd className="font-mono bg-[#edf3ee] px-1 py-0.2 rounded text-[10px] text-[#285841]">Tab</kbd> to accept writing suggestions
              </p>
            </div>

            {/* Attachments Section */}
            <div className="space-y-2 rounded-xl border border-[#edf3ee] bg-[#fbfdfb] p-3.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[#3b5749] flex items-center gap-1.5">
                  <Paperclip className="size-3.5 text-[#164b38]" />
                  <span>Attachments</span>
                  {attachments.length > 0 && (
                    <span className="text-[11px] text-[#708a7f] font-normal">
                      ({attachments.length} attached)
                    </span>
                  )}
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => attachmentInputRef.current?.click()}
                    disabled={isUploadingAttachments}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#dbe9df] bg-white px-2.5 py-1 text-xs font-medium text-[#164b38] hover:bg-[#edf7f1] transition disabled:opacity-50"
                  >
                    <Paperclip className="size-3" />
                    <span>Attach files</span>
                  </button>
                  <input
                    ref={attachmentInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) handleAttachmentFiles(e.target.files)
                      if (attachmentInputRef.current) attachmentInputRef.current.value = ''
                    }}
                  />
                </div>
              </div>

              {/* Uploading progress banner */}
              {isUploadingAttachments && (
                <div className="flex items-center gap-2 rounded-lg border border-[#c4e6ce] bg-[#e8f6eb] p-2.5 text-xs text-[#164b38]">
                  <RotateCw className="size-3.5 animate-spin" />
                  <span>Uploading files to persistent storage...</span>
                </div>
              )}

              {/* Attachment upload error */}
              {attachmentError && (
                <p className="flex items-center gap-1 text-[11px] text-red-600">
                  <AlertCircle className="size-3" />
                  <span>{attachmentError}</span>
                </p>
              )}

              {/* Attached file cards */}
              {attachments.length > 0 ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {attachments.map((att, idx) => (
                    <div
                      key={att.storedName || idx}
                      className="flex items-center justify-between gap-2.5 rounded-lg border border-[#dbe9df] bg-white p-2.5 shadow-2xs hover:bg-[#f4f8f5] transition"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {att.previewUrl ? (
                          <img
                            src={att.previewUrl}
                            alt={att.originalName}
                            className="size-8 rounded object-cover border border-[#dbe9df]"
                          />
                        ) : (
                          <div className="flex size-8 shrink-0 items-center justify-center rounded bg-[#f4f8f5] border border-[#dbe9df]">
                            <FileText className="size-4 text-[#164b38]" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#12332a]" title={att.originalName}>
                            {att.originalName}
                          </p>
                          <p className="text-[10px] text-[#708a7f]">{Math.round(att.fileSize / 1024)} KB</p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded p-1 text-[#708a7f] hover:bg-[#fee2e2] hover:text-red-600 transition"
                        title="Remove attachment"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-[#829c91]">
                  PDF, documents, spreadsheets, images, or archives up to 15MB each. Survives restarts and dispatches via Ethereal SMTP.
                </p>
              )}
            </div>

            {/* Recipients */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-[#3b5749]">
                  Recipients <span className="text-red-500">*</span>
                </label>
                {allRecipients.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#e8f6eb] px-2 py-0.5 text-[11px] font-semibold text-[#285841]">
                    <CheckCircle2 className="size-3" />
                    {allRecipients.length} valid
                  </span>
                )}
              </div>

              {/* CSV Upload Zone */}
              <div
                onDrop={handleDrop}
                onDragOver={e => e.preventDefault()}
                className={`mb-2 rounded-lg border-2 border-dashed p-4 text-center transition cursor-pointer ${
                  csvFile ? 'border-[#2e7d5b] bg-[#f0f9f2]' : 'border-[#d0e5d8] bg-[#fbfdfb] hover:border-[#2e7d5b] hover:bg-[#f5fbf6]'
                }`}
                onClick={() => !csvFile && fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt"
                  className="hidden"
                  onChange={e => handleFileSelect(e.target.files?.[0] || null)}
                />
                {csvFile ? (
                  <div className="flex items-center justify-between px-2">
                    <div className="flex items-center gap-2">
                      <FileText className="size-4 text-[#2e7d5b]" />
                      <div className="text-left">
                        <p className="text-xs font-semibold text-[#12332a]">{csvFile.name}</p>
                        <p className="text-[11px] text-[#5c7a6e]">{csvPreview.length} valid recipients parsed</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); handleFileSelect(null); fileInputRef.current && (fileInputRef.current.value = '') }}
                      className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-[#b91c1c] hover:bg-[#fff5f5]"
                    >
                      <Trash2 className="size-3" />
                      Remove
                    </button>
                  </div>
                ) : (
                  <>
                    <Upload className="mx-auto size-5 text-[#829c91] mb-1.5" />
                    <p className="text-xs font-medium text-[#3b5749]">Drop CSV / TXT file here, or click to browse</p>
                    <p className="mt-0.5 text-[11px] text-[#829c91]">CSV: requires <code>email</code> column · optional <code>first_name</code>, <code>company</code></p>
                  </>
                )}
              </div>

              {csvError && (
                <p className="mb-2 flex items-center gap-1 text-[11px] text-red-600">
                  <AlertCircle className="size-3" /> {csvError}
                </p>
              )}

              {/* Or inline paste */}
              {!csvFile && (
                <textarea
                  rows={2}
                  value={recipientInput}
                  onChange={e => handleRecipientsChange(e.target.value)}
                  placeholder="Or paste emails: maya@company.co, sam@studio.io, alex@scale.tech"
                  className="w-full rounded-lg border border-[#dbe9df] bg-[#fdfefe] px-3.5 py-2 text-sm font-mono text-[#12332a] placeholder:text-[#829c91] outline-none transition focus:border-[#164b38] focus:ring-1 focus:ring-[#164b38]/20"
                />
              )}
            </div>

            {/* Delivery Controls & Unambiguous Time Picker */}
            <div className="rounded-xl border border-[#edf3ee] bg-[#fbfdfb] p-4 space-y-4">
              <div className="flex items-center justify-between border-b border-[#edf3ee] pb-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">
                  Schedule Start & Delivery Pacing
                </span>
                <span className="text-[10px] font-medium text-[#2e7d5b] bg-[#edf7f1] px-2 py-0.5 rounded-md">
                  {timezoneInfo}
                </span>
              </div>

              {/* Quick Presets */}
              <div>
                <label className="block text-[11px] font-medium text-[#476356] mb-1.5">Quick Presets</label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyPreset(1)}
                    className="rounded-lg border border-[#dbe9df] bg-white px-2.5 py-1 text-[11px] font-medium text-[#285841] hover:bg-[#edf7f1] transition"
                  >
                    Send Now (+1m)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset(15)}
                    className="rounded-lg border border-[#dbe9df] bg-white px-2.5 py-1 text-[11px] font-medium text-[#285841] hover:bg-[#edf7f1] transition"
                  >
                    In 15 Mins
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset(60)}
                    className="rounded-lg border border-[#dbe9df] bg-white px-2.5 py-1 text-[11px] font-medium text-[#285841] hover:bg-[#edf7f1] transition"
                  >
                    In 1 Hour
                  </button>
                  <button
                    type="button"
                    onClick={applyTomorrowMorning}
                    className="rounded-lg border border-[#dbe9df] bg-white px-2.5 py-1 text-[11px] font-medium text-[#285841] hover:bg-[#edf7f1] transition"
                  >
                    Tomorrow 9:00 AM
                  </button>
                </div>
              </div>

              {/* Start Date & Time Controls */}
              <div className="grid gap-3 sm:grid-cols-12 items-end">
                {/* Date */}
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-medium text-[#476356] mb-1">Date</label>
                  <input
                    type="date"
                    value={datePart}
                    onChange={e => setDatePart(e.target.value)}
                    className="w-full rounded-lg border border-[#dbe9df] bg-white px-2.5 py-1.5 text-xs text-[#12332a] outline-none focus:border-[#164b38]"
                  />
                </div>

                {/* Time Mode & Pickers */}
                <div className="sm:col-span-7">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-medium text-[#476356]">Start Time</label>
                    <div className="flex rounded-md border border-[#dbe9df] bg-[#edf3ee] p-0.5 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setTimeMode('12h')}
                        className={`px-1.5 py-0.5 rounded font-medium ${timeMode === '12h' ? 'bg-white text-[#164b38] shadow-2xs font-semibold' : 'text-[#708a7f]'}`}
                      >
                        12h (AM/PM)
                      </button>
                      <button
                        type="button"
                        onClick={() => setTimeMode('24h')}
                        className={`px-1.5 py-0.5 rounded font-medium ${timeMode === '24h' ? 'bg-white text-[#164b38] shadow-2xs font-semibold' : 'text-[#708a7f]'}`}
                      >
                        24h
                      </button>
                    </div>
                  </div>

                  {timeMode === '12h' ? (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={hourPart}
                        onChange={e => setHourPart(Number(e.target.value))}
                        className="flex-1 rounded-lg border border-[#dbe9df] bg-white px-2 py-1.5 text-xs text-[#12332a] outline-none focus:border-[#164b38]"
                      >
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(h => (
                          <option key={h} value={h}>{String(h).padStart(2, '0')}</option>
                        ))}
                      </select>
                      <span className="text-xs font-bold text-[#708a7f]">:</span>
                      <select
                        value={minutePart}
                        onChange={e => setMinutePart(Number(e.target.value))}
                        className="flex-1 rounded-lg border border-[#dbe9df] bg-white px-2 py-1.5 text-xs text-[#12332a] outline-none focus:border-[#164b38]"
                      >
                        {[...Array(60)].map((_, m) => (
                          <option key={m} value={m}>{String(m).padStart(2, '0')}</option>
                        ))}
                      </select>
                      <div className="flex rounded-lg border border-[#dbe9df] overflow-hidden shrink-0">
                        <button
                          type="button"
                          onClick={() => setPeriodPart('AM')}
                          className={`px-2.5 py-1.5 text-xs font-bold transition ${periodPart === 'AM' ? 'bg-[#164b38] text-white' : 'bg-white text-[#476356] hover:bg-[#edf7f1]'}`}
                        >
                          AM
                        </button>
                        <button
                          type="button"
                          onClick={() => setPeriodPart('PM')}
                          className={`px-2.5 py-1.5 text-xs font-bold transition ${periodPart === 'PM' ? 'bg-[#164b38] text-white' : 'bg-white text-[#476356] hover:bg-[#edf7f1]'}`}
                        >
                          PM
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={h24Part}
                        onChange={e => setH24Part(Number(e.target.value))}
                        className="flex-1 rounded-lg border border-[#dbe9df] bg-white px-2 py-1.5 text-xs text-[#12332a] outline-none focus:border-[#164b38]"
                      >
                        {[...Array(24)].map((_, h) => (
                          <option key={h} value={h}>{String(h).padStart(2, '0')}:00 ({h % 12 === 0 ? 12 : h % 12} {h >= 12 ? 'PM' : 'AM'})</option>
                        ))}
                      </select>
                      <span className="text-xs font-bold text-[#708a7f]">:</span>
                      <select
                        value={minutePart}
                        onChange={e => setMinutePart(Number(e.target.value))}
                        className="flex-1 rounded-lg border border-[#dbe9df] bg-white px-2 py-1.5 text-xs text-[#12332a] outline-none focus:border-[#164b38]"
                      >
                        {[...Array(60)].map((_, m) => (
                          <option key={m} value={m}>{String(m).padStart(2, '0')}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {/* Unambiguous confirmation badge */}
              <div className="rounded-lg bg-[#f0f8f2] border border-[#cfe1d5] p-2 flex items-center gap-2">
                <Clock3 className="size-3.5 text-[#2e7d5b] shrink-0" />
                <p className="text-[11px] text-[#164b38] leading-tight">
                  Scheduled for: <strong>{scheduledDateObj.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</strong> at{' '}
                  <strong className="underline decoration-[#2e7d5b] decoration-2 underline-offset-2">
                    {scheduledDateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}
                  </strong>{' '}
                  ({scheduledDateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}) · {timezoneInfo}
                </p>
              </div>

              {/* Rate & Delay Limits */}
              <div className="grid gap-3 sm:grid-cols-2 pt-1 border-t border-[#edf3ee]">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-medium text-[#476356]">Interval Between Sends</label>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => { setIntervalUnit('sec'); setIntervalValue(5); }}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition ${effectiveDelay === 5 ? 'bg-[#164b38] text-white font-semibold' : 'bg-[#edf3ee] text-[#5c7a6e] hover:bg-[#e2ebe5]'}`}
                      >
                        5s
                      </button>
                      <button
                        type="button"
                        onClick={() => { setIntervalUnit('min'); setIntervalValue(1); }}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition ${effectiveDelay === 60 ? 'bg-[#164b38] text-white font-semibold' : 'bg-[#edf3ee] text-[#5c7a6e] hover:bg-[#e2ebe5]'}`}
                      >
                        1m
                      </button>
                      <button
                        type="button"
                        onClick={() => { setIntervalUnit('min'); setIntervalValue(2); }}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition ${effectiveDelay === 120 ? 'bg-[#164b38] text-white font-semibold' : 'bg-[#edf3ee] text-[#5c7a6e] hover:bg-[#e2ebe5]'}`}
                      >
                        2m
                      </button>
                      <button
                        type="button"
                        onClick={() => { setIntervalUnit('min'); setIntervalValue(3); }}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition ${effectiveDelay === 180 ? 'bg-[#164b38] text-white font-semibold' : 'bg-[#edf3ee] text-[#5c7a6e] hover:bg-[#e2ebe5]'}`}
                      >
                        3m
                      </button>
                      <button
                        type="button"
                        onClick={() => { setIntervalUnit('min'); setIntervalValue(5); }}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition ${effectiveDelay === 300 ? 'bg-[#164b38] text-white font-semibold' : 'bg-[#edf3ee] text-[#5c7a6e] hover:bg-[#e2ebe5]'}`}
                      >
                        5m
                      </button>
                      <button
                        type="button"
                        onClick={() => { setIntervalUnit('min'); setIntervalValue(10); }}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition ${effectiveDelay === 600 ? 'bg-[#164b38] text-white font-semibold' : 'bg-[#edf3ee] text-[#5c7a6e] hover:bg-[#e2ebe5]'}`}
                      >
                        10m
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="1"
                      max={intervalUnit === 'min' ? 60 : 3600}
                      value={intervalValue}
                      onChange={e => setIntervalValue(Math.max(1, Number(e.target.value)))}
                      className="flex-1 rounded-lg border border-[#dbe9df] bg-white px-2.5 py-1.5 text-xs text-[#12332a] outline-none focus:border-[#164b38]"
                    />
                    <select
                      value={intervalUnit}
                      onChange={e => setIntervalUnit(e.target.value as 'min' | 'sec')}
                      className="w-24 rounded-lg border border-[#dbe9df] bg-white px-2 py-1.5 text-xs text-[#12332a] outline-none focus:border-[#164b38]"
                    >
                      <option value="min">Minute(s)</option>
                      <option value="sec">Second(s)</option>
                    </select>
                  </div>
                  <span className="text-[10px] text-[#708a7f] block mt-0.5">
                    Pacing: {effectiveDelay >= 60 ? `${(effectiveDelay / 60).toFixed(effectiveDelay % 60 === 0 ? 0 : 1)} min (${effectiveDelay}s)` : `${effectiveDelay}s`} interval between sends
                  </span>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#476356] mb-1">Hourly Limit</label>
                  <input
                    type="number"
                    min="1" max="200"
                    value={limit}
                    onChange={e => setLimit(Math.max(1, Number(e.target.value)))}
                    className="w-full rounded-lg border border-[#dbe9df] bg-white px-2.5 py-1.5 text-xs text-[#12332a] outline-none focus:border-[#164b38]"
                  />
                  <span className="text-[10px] text-[#708a7f] block mt-0.5">Max emails dispatched per 60-min window</span>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleClose}
                className="rounded-lg border border-[#dbe9df] px-4 py-2 text-xs font-semibold text-[#476356] transition hover:bg-[#f4f8f5]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setStep('review')}
                disabled={!canProceed}
                className="flex items-center gap-1.5 rounded-lg bg-[#164b38] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#1f5e47] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Review Campaign
                <ChevronDown className="size-3.5 -rotate-90" />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Review */}
        {step === 'review' && (
          <div className="p-6 space-y-5">
            {/* Summary card */}
            <div className="rounded-xl border border-[#edf3ee] bg-[#f8fdf9] p-4 space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-[#edf3ee]">
                <CheckCircle2 className="size-4 text-[#2e7d5b]" />
                <h3 className="text-sm font-semibold text-[#12332a]">Campaign Summary</h3>
              </div>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">Subject</dt>
                  <dd className="mt-0.5 font-medium text-[#12332a] truncate">{subject}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">Recipients</dt>
                  <dd className="mt-0.5 font-medium text-[#12332a]">{allRecipients.length} addresses</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">Sender</dt>
                  <dd className="mt-0.5 font-medium text-[#12332a] truncate">
                    {senderName || senderEmail || 'Default sender'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">Start Time</dt>
                  <dd className="mt-0.5 font-medium text-[#12332a]">
                    {scheduledDateObj.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} at{' '}
                    <strong>{scheduledDateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}</strong>{' '}
                    ({scheduledDateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}) · {timezoneInfo}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">Delay / Send</dt>
                  <dd className="mt-0.5 font-medium text-[#12332a]">
                    {effectiveDelay >= 60 && effectiveDelay % 60 === 0 ? `${effectiveDelay / 60} min (${effectiveDelay}s)` : `${effectiveDelay}s`} between each
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">Hourly cap</dt>
                  <dd className="mt-0.5 font-medium text-[#12332a]">{limit} / hr</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">Attachments</dt>
                  <dd className="mt-0.5 font-medium text-[#12332a]">
                    {attachments.length > 0
                      ? `${attachments.length} file(s) (${attachments.map(a => a.originalName).join(', ')})`
                      : 'None'}
                  </dd>
                </div>
              </dl>
              <div className="mt-1 rounded-lg bg-[#e8f6eb] px-3 py-2 flex items-center gap-2">
                <Clock3 className="size-3.5 text-[#2e7d5b] shrink-0" />
                <p className="text-[11px] text-[#285841]">
                  Estimated dispatch time: <strong>~{estimatedMinutes} minutes</strong> · completes around{' '}
                  {scheduledDateObj
                    ? new Date(scheduledDateObj.getTime() + estimatedMinutes * 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })
                    : 'N/A'}
                </p>
              </div>
            </div>

            {/* Recipient preview */}
            <div className="rounded-xl border border-[#edf3ee] bg-white overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 bg-[#fbfdfb] border-b border-[#edf3ee]">
                <div className="flex items-center gap-1.5">
                  <Users className="size-3.5 text-[#5c7a6e]" />
                  <span className="text-xs font-semibold text-[#3b5749]">
                    Recipients Preview ({allRecipients.length})
                  </span>
                </div>
                {allRecipients.length > 5 && (
                  <span className="text-[11px] text-[#708a7f]">showing first 5</span>
                )}
              </div>
              <div className="divide-y divide-[#edf3ee]">
                {allRecipients.slice(0, 5).map((r, i) => (
                  <div key={i} className="flex items-center justify-between px-4 py-2 text-xs">
                    <div className="flex items-center gap-2.5">
                      <div className="flex size-6 items-center justify-center rounded-full bg-[#e8f6eb] text-[10px] font-bold text-[#285841]">
                        {r.email[0].toUpperCase()}
                      </div>
                      <div>
                        <p className="font-medium text-[#12332a]">{r.email}</p>
                        {(r.first_name || r.company) && (
                          <p className="text-[11px] text-[#708a7f]">
                            {[r.first_name, r.company].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="rounded-full bg-[#f0f7f2] px-2 py-0.5 text-[10px] font-medium text-[#285841]">
                      #{i + 1}
                    </span>
                  </div>
                ))}
                {allRecipients.length > 5 && (
                  <div className="px-4 py-2 text-[11px] text-[#708a7f] text-center bg-[#fbfdfb]">
                    +{allRecipients.length - 5} more recipients in queue
                  </div>
                )}
              </div>
            </div>

            {submitError && (
              <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5">
                <AlertCircle className="size-4 text-red-500 shrink-0" />
                <p className="text-xs text-red-700">{submitError}</p>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setStep('compose')}
                className="rounded-lg border border-[#dbe9df] px-4 py-2 text-xs font-semibold text-[#476356] transition hover:bg-[#f4f8f5]"
              >
                ← Back to Edit
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="flex items-center gap-1.5 rounded-lg bg-[#164b38] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#1f5e47] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="size-3.5" />
                {isSubmitting ? 'Scheduling…' : 'Confirm & Schedule'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
