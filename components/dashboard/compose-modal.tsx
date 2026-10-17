'use client'

import React, { useState } from 'react'
import { X, Send, Users, Calendar, Sliders, Mail, Clock3, AlertCircle } from 'lucide-react'
import { EmailItem } from './types'

interface ComposeModalProps {
  isOpen: boolean
  onClose: () => void
  onSchedule: (emailData: {
    subject: string
    body: string
    recipients: string[]
    scheduledAt: string
    delay: number
    limit: number
  }) => Promise<void>
}

export function ComposeModal({ isOpen, onClose, onSchedule }: ComposeModalProps) {
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [recipientInput, setRecipientInput] = useState('')
  const [recipients, setRecipients] = useState<string[]>([])
  const [startDate, setStartDate] = useState(() => {
    // Default to today + 30 mins in local ISO format suitable for datetime-local
    const d = new Date()
    d.setMinutes(d.getMinutes() + 30)
    const offset = d.getTimezoneOffset() * 60000
    return new Date(d.getTime() - offset).toISOString().slice(0, 16)
  })
  const [delay, setDelay] = useState(30)
  const [limit, setLimit] = useState(40)
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (!isOpen) return null

  function handleRecipientsChange(value: string) {
    setRecipientInput(value)
    const parsed = value
      .split(/[\s,;]+/)
      .map((item) => item.trim().toLowerCase())
      .filter((item) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item))
    setRecipients([...new Set(parsed)])
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!recipients.length || !subject.trim() || !body.trim()) return

    setIsSubmitting(true)
    try {
      await onSchedule({
        subject: subject.trim(),
        body: body.trim(),
        recipients,
        scheduledAt: startDate
          ? new Date(startDate).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              month: 'short',
              day: 'numeric',
            })
          : 'Pending dispatch',
        delay,
        limit,
      })
      onClose()
    } catch (err) {
      console.error('Failed to schedule campaign:', err)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#092419]/45 p-4 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-[#dbe9df] bg-white shadow-2xl animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#edf3ee] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-[#e8f6eb] text-[#164b38]">
              <Mail className="size-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#12332a]">Compose Campaign</h2>
              <p className="text-xs text-[#708a7f]">
                Schedule personalized outreach with automated pacing
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-lg text-[#708a7f] transition hover:bg-[#f4f8f5] hover:text-[#164b38]"
            aria-label="Close compose modal"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Subject Field */}
          <div>
            <label className="block text-xs font-semibold text-[#3b5749] mb-1">
              Campaign Subject Line
            </label>
            <input
              required
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. A quick idea for Northstar"
              className="w-full rounded-lg border border-[#dbe9df] bg-[#fdfefe] px-3.5 py-2 text-sm text-[#12332a] placeholder:text-[#829c91] outline-none transition focus:border-[#164b38] focus:bg-white focus:ring-1 focus:ring-[#164b38]/20"
            />
          </div>

          {/* Recipients Input */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-[#3b5749]">
                Recipients (paste emails, CSV, or comma-separated)
              </label>
              <span className="text-[11px] font-medium text-[#2e7d5b] bg-[#e8f6eb] px-2 py-0.5 rounded-full">
                {recipients.length} valid {recipients.length === 1 ? 'recipient' : 'recipients'}
              </span>
            </div>
            <textarea
              required
              rows={2}
              value={recipientInput}
              onChange={(e) => handleRecipientsChange(e.target.value)}
              placeholder="maya@northstar.co, sam@linework.studio, alex@scale.io"
              className="w-full rounded-lg border border-[#dbe9df] bg-[#fdfefe] px-3.5 py-2 text-sm font-mono text-[#12332a] placeholder:text-[#829c91] outline-none transition focus:border-[#164b38] focus:bg-white focus:ring-1 focus:ring-[#164b38]/20"
            />
          </div>

          {/* Message Body */}
          <div>
            <label className="block text-xs font-semibold text-[#3b5749] mb-1">
              Message Body
            </label>
            <textarea
              required
              rows={5}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Hi there,&#10;&#10;Thought your team might find this useful. Would love to share some insights with you…"
              className="w-full rounded-lg border border-[#dbe9df] bg-[#fdfefe] px-3.5 py-2.5 text-sm text-[#12332a] placeholder:text-[#829c91] outline-none transition focus:border-[#164b38] focus:bg-white focus:ring-1 focus:ring-[#164b38]/20"
            />
          </div>

          {/* Scheduling Controls */}
          <div className="rounded-xl border border-[#edf3ee] bg-[#fbfdfb] p-3.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">
              Delivery Pacing & Window
            </span>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-medium text-[#476356] mb-1">
                  Start Date / Time
                </label>
                <input
                  required
                  type="datetime-local"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-[#dbe9df] bg-white px-2.5 py-1.5 text-xs text-[#12332a] outline-none focus:border-[#164b38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#476356] mb-1">
                  Delay Between Sends (sec)
                </label>
                <input
                  required
                  type="number"
                  min="5"
                  max="300"
                  value={delay}
                  onChange={(e) => setDelay(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#dbe9df] bg-white px-2.5 py-1.5 text-xs text-[#12332a] outline-none focus:border-[#164b38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#476356] mb-1">
                  Hourly Limit
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  max="100"
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#dbe9df] bg-white px-2.5 py-1.5 text-xs text-[#12332a] outline-none focus:border-[#164b38]"
                />
              </div>
            </div>
          </div>

          {/* Modal Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#dbe9df] px-4 py-2 text-xs font-semibold text-[#476356] transition hover:bg-[#f4f8f5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!recipients.length || isSubmitting}
              className="flex items-center gap-1.5 rounded-lg bg-[#164b38] px-4 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#1f5e47] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="size-3.5" />
              <span>{isSubmitting ? 'Scheduling…' : 'Schedule Campaign'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
