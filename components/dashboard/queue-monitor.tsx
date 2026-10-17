'use client'

import React from 'react'
import {
  Clock3,
  CheckCircle2,
  AlertCircle,
  Activity,
  Layers,
  Zap,
  ArrowRight,
  ShieldCheck,
  Calendar,
} from 'lucide-react'
import { EmailItem } from './types'

interface QueueMonitorProps {
  emails: EmailItem[]
  onComposeClick: () => void
}

export function QueueMonitor({ emails, onComposeClick }: QueueMonitorProps) {
  const scheduledEmails = emails.filter((e) => e.status === 'Scheduled')

  return (
    <div className="w-full max-w-4xl space-y-5">
      {/* Page Heading */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#12332a] sm:text-2xl">
          Queue Monitor
        </h1>
        <p className="mt-1 text-xs text-[#5c7a6e] sm:text-sm">
          Live scheduler telemetry, worker pacing status, and dispatch throttling.
        </p>
      </div>

      {/* Engine Status Hero */}
      <div className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-[#e8f6eb] text-[#164b38]">
              <Activity className="size-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[#12332a]">Scheduler Engine Active</h2>
                <span className="flex size-2 rounded-full bg-[#2e7d5b] animate-pulse" />
              </div>
              <p className="text-xs text-[#5c7a6e]">
                Worker listening for scheduled delivery triggers with 30s jitter protection.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#f0f7f2] px-2.5 py-1 text-xs font-semibold text-[#285841]">
              <CheckCircle2 className="size-3.5 text-[#2e7d5b]" />
              Queue Ready
            </span>
          </div>
        </div>

        {/* Telemetry Grid */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-[#edf3ee] bg-[#fbfdfb] p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">
              Pending in Queue
            </span>
            <p className="mt-1 text-lg font-semibold text-[#12332a]">
              {scheduledEmails.length}
            </p>
            <p className="text-[10px] text-[#708a7f]">Awaiting trigger</p>
          </div>

          <div className="rounded-lg border border-[#edf3ee] bg-[#fbfdfb] p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">
              Dispatch Pacing
            </span>
            <p className="mt-1 text-lg font-semibold text-[#12332a]">30 sec</p>
            <p className="text-[10px] text-[#708a7f]">Per-recipient delay</p>
          </div>

          <div className="rounded-lg border border-[#edf3ee] bg-[#fbfdfb] p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">
              Hourly Throttle
            </span>
            <p className="mt-1 text-lg font-semibold text-[#12332a]">40 / hr</p>
            <p className="text-[10px] text-[#708a7f]">Safe sender threshold</p>
          </div>

          <div className="rounded-lg border border-[#edf3ee] bg-[#fbfdfb] p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">
              Worker Health
            </span>
            <p className="mt-1 text-lg font-semibold text-[#2e7d5b]">Operational</p>
            <p className="text-[10px] text-[#708a7f]">Zero backpressure</p>
          </div>
        </div>
      </div>

      {/* Live Queued Items */}
      <div className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
        <h3 className="text-sm font-semibold text-[#12332a]">Upcoming Scheduled Dispatches</h3>
        <p className="text-xs text-[#708a7f]">Emails prioritized in the current execution window</p>

        {scheduledEmails.length > 0 ? (
          <div className="mt-3 divide-y divide-[#edf3ee] rounded-lg border border-[#edf3ee] overflow-hidden">
            {scheduledEmails.map((item) => (
              <div
                key={item.id || item.recipient}
                className="flex items-center justify-between p-3 text-xs"
              >
                <div className="flex items-center gap-3">
                  <Clock3 className="size-4 text-[#9a6a1a]" />
                  <div>
                    <p className="font-semibold text-[#12332a]">{item.recipient}</p>
                    <p className="text-[11px] text-[#708a7f] truncate max-w-md">{item.subject}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[#fff8eb] px-2 py-0.5 text-[10px] font-medium text-[#9a6a1a] border border-[#f5e2b8]">
                    {item.time}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-[#cfe1d5] p-6 text-center">
            <Clock3 className="mx-auto size-6 text-[#829c91]" />
            <p className="mt-2 text-xs font-medium text-[#12332a]">Queue is currently idle</p>
            <p className="mt-0.5 text-[11px] text-[#708a7f]">
              All scheduled campaigns have been processed or queue is clear.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
