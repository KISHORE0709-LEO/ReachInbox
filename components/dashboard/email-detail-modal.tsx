'use client'

import React from 'react'
import { X, Clock3 } from 'lucide-react'
import { EmailItem } from './types'

interface EmailDetailModalProps {
  email: EmailItem | null
  onClose: () => void
}

export function EmailDetailModal({ email, onClose }: EmailDetailModalProps) {
  if (!email) return null

  const isSent = email.status === 'Sent'
  const isFailed = email.status === 'Failed'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#092419]/45 p-4 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-[#dbe9df] bg-white shadow-2xl animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#edf3ee] px-6 py-4">
          <div className="flex items-center gap-2">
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
              {email.status}
            </span>
            <span className="text-xs text-[#708a7f]">Campaign Details</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex size-7 items-center justify-center rounded-lg text-[#708a7f] hover:bg-[#f4f8f5] hover:text-[#164b38]"
            aria-label="Close details"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          {/* Subject Line */}
          <div>
            <h3 className="text-lg font-semibold text-[#12332a]">{email.subject}</h3>
          </div>

          {/* Metadata Row */}
          <div className="rounded-xl border border-[#edf3ee] bg-[#fbfdfb] p-3 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[#708a7f]">From / Sender:</span>
              <span className="font-semibold text-[#12332a]">{email.recipient}</span>
            </div>
            {email.recipientsCount !== undefined && (
              <div className="flex items-center justify-between">
                <span className="text-[#708a7f]">Recipients:</span>
                <span className="font-semibold text-[#12332a]">
                  {email.recipientsCount} address{email.recipientsCount !== 1 ? 'es' : ''}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-[#708a7f]">Scheduled At:</span>
              <span className="font-medium text-[#12332a] flex items-center gap-1">
                <Clock3 className="size-3 text-[#829c91]" />
                {email.time}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#708a7f]">Pacing Rule:</span>
              <span className="text-[#2e7d5b] font-medium">
                {email.delay != null
                  ? (email.delay >= 60 && email.delay % 60 === 0
                      ? `${email.delay / 60} min (${email.delay}s)`
                      : `${email.delay}s`)
                  : '30s'} interval
                {' · '}
                {email.limit != null ? email.limit : 40}/hr limit
              </span>
            </div>
          </div>

          {/* Email Body */}
          <div>
            <p className="text-xs font-semibold text-[#3b5749] mb-1.5">Message Content</p>
            <div className="rounded-xl border border-[#e2ebe5] bg-white p-4 text-xs leading-relaxed text-[#12332a] whitespace-pre-wrap max-h-60 overflow-y-auto">
              {email.body || email.preview || 'No message content provided.'}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-[#edf3ee] px-6 py-3 bg-[#f8faf8] flex justify-end">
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
