'use client'

import React, { useEffect, useState, useCallback } from 'react'
import {
  Clock3,
  CheckCircle2,
  AlertCircle,
  Activity,
  Zap,
  RefreshCw,
  Mail,
  ServerCrash,
  WifiOff,
  ExternalLink,
  Database,
  Cpu,
  Layers,
  ShieldCheck,
  HardDrive,
  Terminal,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { fetchWithAuth } from '@/lib/api-client'

interface BullMQStats {
  waiting: number
  active: number
  delayed: number
  completed: number
  failed: number
  total: number
}

interface QueueStats {
  pending: number
  processing: number
  completed: number
  failed: number
  total: number
  bullmq?: BullMQStats
}

interface UpcomingJob {
  id: string
  run_at: string
  status: string
  campaign_subject: string
  recipient_email: string
}

interface ActiveCampaign {
  id: string
  subject: string
  status: string
  scheduled_at: string
  total_recipients: number
  sent_count: number
  failed_count: number
  delay_seconds: number
  hourly_limit: number
  jobs_pending: number
}

interface QueueData {
  stats: QueueStats
  bullBoardUrl?: string
  workerStatus: {
    status: string
    engine?: string
    pollIntervalSeconds?: number
    maxConcurrency: number
  }
  upcomingJobs: UpcomingJob[]
  activeCampaigns: ActiveCampaign[]
}

interface QueueMonitorProps {
  onComposeClick: () => void
}

type QueueCategory = 'pending' | 'delayed' | 'processing' | 'completed' | 'failed'

interface QueueJobItem {
  id: string
  recipient_email: string
  recipient_name?: string | null
  campaign_id: string
  campaign_subject: string
  status: string
  run_at?: string
  finished_at?: string
  attempts: number
  max_attempts: number
  error_message?: string
  delay_seconds?: number
  hourly_limit?: number
  details?: string
}

function StatCard({
  label,
  value,
  sub,
  accent,
  icon: Icon,
  isSelected,
  onClick,
}: {
  label: string
  value: string | number
  sub: string
  accent?: boolean
  icon?: React.ComponentType<{ className?: string }>
  isSelected?: boolean
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left w-full rounded-xl border p-4 transition-all cursor-pointer relative overflow-hidden focus:outline-none ${
        isSelected
          ? 'border-[#164b38] bg-[#f2faf5] ring-2 ring-[#2e7d5b]/30 shadow-sm'
          : 'border-[#e2ebe5] bg-white hover:border-[#cfe1d5] hover:bg-[#fbfdfb] hover:shadow-xs shadow-2xs'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className={`text-[11px] font-semibold uppercase tracking-wider ${isSelected ? 'text-[#164b38]' : 'text-[#708a7f]'}`}>
          {label}
        </span>
        {Icon && (
          <div className={`flex size-7 items-center justify-center rounded-lg transition ${isSelected ? 'bg-[#164b38] text-white' : 'bg-[#f0f8f2] text-[#164b38]'}`}>
            <Icon className="size-3.5" />
          </div>
        )}
      </div>
      <p className={`mt-2 text-2xl font-bold tracking-tight ${isSelected ? 'text-[#164b38]' : accent ? 'text-[#2e7d5b]' : 'text-[#12332a]'}`}>
        {value}
      </p>
      <div className="mt-1 flex items-center justify-between">
        <p className="text-[11px] text-[#708a7f] truncate">{sub}</p>
        {isSelected && (
          <span className="shrink-0 text-[10px] font-semibold text-[#164b38] bg-[#e1f3e7] px-1.5 py-0.5 rounded">
            Selected
          </span>
        )}
      </div>
      {isSelected && (
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-[#2e7d5b]" />
      )}
    </button>
  )
}

function ProgressBar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <div className="mt-2">
      <div className="flex items-center justify-between mb-1 text-[11px]">
        <span className="font-medium text-[#708a7f]">{value} of {max} dispatched</span>
        <span className="font-semibold text-[#164b38]">{pct}% complete</span>
      </div>
      <div className="h-2 w-full rounded-full bg-[#edf3ee] overflow-hidden">
        <div
          className="h-full rounded-full bg-linear-to-r from-[#2e7d5b] to-[#43a277] transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

export function QueueMonitor({ onComposeClick }: QueueMonitorProps) {
  const { user } = useAuth()
  const [data, setData] = useState<QueueData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [backendOnline, setBackendOnline] = useState(true)

  // Interactive selected category and live jobs
  const [selectedCategory, setSelectedCategory] = useState<QueueCategory>('pending')
  const [categoryJobs, setCategoryJobs] = useState<QueueJobItem[]>([])
  const [jobsLoading, setJobsLoading] = useState(false)
  const [jobsError, setJobsError] = useState<string | null>(null)

  const fetchCategoryJobs = useCallback(async (cat: QueueCategory) => {
    if (!user) return
    setJobsLoading(true)
    setJobsError(null)
    try {
      const res = await fetchWithAuth(`/api/queue/jobs?category=${cat}`, { method: 'GET' }, user)
      if (res.ok && res.data?.jobs) {
        setCategoryJobs(res.data.jobs as QueueJobItem[])
      } else {
        setJobsError(res.data?.error || `Failed to fetch ${cat} jobs`)
      }
    } catch (err: any) {
      setJobsError(err.message || 'Error loading live jobs')
    } finally {
      setJobsLoading(false)
    }
  }, [user])

  const fetchStats = useCallback(async () => {
    if (!user) return
    try {
      const res = await fetchWithAuth('/api/queue/stats', { method: 'GET' }, user)
      if (res.ok && res.data) {
        setData(res.data as QueueData)
        setBackendOnline(true)
        setError(null)
        setLastRefreshed(new Date())
      } else if (res.status === 503) {
        setBackendOnline(false)
        setError('Backend offline — queue telemetry unavailable')
      } else {
        setError(res.data?.error || 'Failed to load queue telemetry')
      }
    } catch {
      setBackendOnline(false)
      setError('Cannot reach backend server')
    } finally {
      setLoading(false)
      setIsRefreshing(false)
    }
  }, [user])

  useEffect(() => {
    fetchStats()
    fetchCategoryJobs(selectedCategory)
    const interval = setInterval(() => {
      fetchStats()
      fetchCategoryJobs(selectedCategory)
    }, 6000)
    return () => clearInterval(interval)
  }, [fetchStats, fetchCategoryJobs, selectedCategory])

  const handleCategorySelect = (cat: QueueCategory) => {
    setSelectedCategory(cat)
    fetchCategoryJobs(cat)
  }

  const handleRefresh = async () => {
    setIsRefreshing(true)
    await Promise.all([fetchStats(), fetchCategoryJobs(selectedCategory)])
  }

  const workerOperational = backendOnline && !error

  return (
    <div className="w-full space-y-6">
      {/* ─── Top Header Bar ────────────────────────────────────────────── */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-[#12332a] sm:text-2xl">
              Queue Monitor & Pipeline Operations
            </h1>
            {workerOperational ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e8f6eb] px-2.5 py-0.5 text-xs font-semibold text-[#285841] border border-[#cfe1d5]">
                <span className="size-2 rounded-full bg-[#2e7d5b] animate-pulse" />
                Live Engine
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700 border border-red-200">
                <span className="size-2 rounded-full bg-red-500" />
                Offline
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#5c7a6e] sm:text-sm">
            Real-time distributed BullMQ job telemetry, Redis concurrency slots, and dispatch health.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={`${process.env.NEXT_PUBLIC_EXPRESS_API_URL || 'http://localhost:5000'}/admin/queues`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#cfe1d5] bg-white px-3.5 py-2 text-xs font-semibold text-[#164b38] hover:bg-[#edf7f1] transition shadow-2xs hover:shadow-xs"
          >
            <Zap className="size-3.5 text-[#2e7d5b]" />
            <span>Bull Board UI</span>
            <ExternalLink className="size-3 text-[#708a7f]" />
          </a>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing || loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#dbe9df] bg-white px-3.5 py-2 text-xs font-semibold text-[#476356] transition hover:bg-[#f4f8f5] disabled:opacity-50 shadow-2xs"
          >
            <RefreshCw className={`size-3.5 ${isRefreshing ? 'animate-spin text-[#164b38]' : ''}`} />
            <span>
              {lastRefreshed
                ? `Updated ${lastRefreshed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
                : 'Refresh'}
            </span>
          </button>
        </div>
      </div>

      {/* ─── Top Metric Strip (Widescreen 5 Columns) ───────────────────── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {loading ? (
          [...Array(5)].map((_, i) => (
            <div key={i} className="h-24 rounded-xl border border-[#edf3ee] bg-white p-4 animate-pulse" />
          ))
        ) : data ? (
          <>
            <StatCard
              label="Pending"
              value={data.stats.pending}
              sub="Awaiting dispatch window"
              icon={Clock3}
              isSelected={selectedCategory === 'pending'}
              onClick={() => handleCategorySelect('pending')}
            />
            <StatCard
              label="Delayed"
              value={data.stats.bullmq?.delayed ?? 0}
              sub="Rate-limit / Scheduled"
              icon={Layers}
              isSelected={selectedCategory === 'delayed'}
              onClick={() => handleCategorySelect('delayed')}
            />
            <StatCard
              label="In-Flight"
              value={data.stats.processing}
              sub="Active worker slots"
              icon={Cpu}
              isSelected={selectedCategory === 'processing'}
              onClick={() => handleCategorySelect('processing')}
            />
            <StatCard
              label="Delivered"
              value={data.stats.completed}
              sub="Successfully sent"
              accent
              icon={CheckCircle2}
              isSelected={selectedCategory === 'completed'}
              onClick={() => handleCategorySelect('completed')}
            />
            <StatCard
              label="Failed / Retrying"
              value={data.stats.failed}
              sub="Exponential backoff queue"
              icon={AlertCircle}
              isSelected={selectedCategory === 'failed'}
              onClick={() => handleCategorySelect('failed')}
            />
          </>
        ) : (
          ['Pending', 'Delayed', 'In-Flight', 'Delivered', 'Failed'].map((label) => (
            <div key={label} className="rounded-xl border border-[#edf3ee] bg-white p-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">{label}</span>
              <p className="mt-2 text-2xl font-bold text-[#d1d5db]">–</p>
              <p className="text-[11px] text-[#708a7f]">No telemetry</p>
            </div>
          ))
        )}
      </div>

      {/* ─── Interactive Live Job Inspector (Displays Real Jobs for Clicked Card) ── */}
      <section className="rounded-xl border border-[#cfe1d5] bg-white p-5 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#edf3ee] pb-3 mb-4">
          <div className="flex items-center gap-3">
            <div className={`flex size-9 items-center justify-center rounded-xl ${
              selectedCategory === 'completed'
                ? 'bg-[#e8f6eb] text-[#285841]'
                : selectedCategory === 'failed'
                ? 'bg-red-50 text-red-600'
                : selectedCategory === 'delayed'
                ? 'bg-purple-50 text-purple-700'
                : selectedCategory === 'processing'
                ? 'bg-blue-50 text-blue-700'
                : 'bg-[#f0f8f2] text-[#164b38]'
            }`}>
              {selectedCategory === 'completed' && <CheckCircle2 className="size-4.5" />}
              {selectedCategory === 'failed' && <AlertCircle className="size-4.5" />}
              {selectedCategory === 'delayed' && <Layers className="size-4.5" />}
              {selectedCategory === 'processing' && <Cpu className="size-4.5" />}
              {selectedCategory === 'pending' && <Clock3 className="size-4.5" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[#12332a]">
                  {selectedCategory === 'pending' && 'Pending Email Jobs'}
                  {selectedCategory === 'delayed' && 'BullMQ Delayed Email Jobs'}
                  {selectedCategory === 'processing' && 'In-Flight Email Jobs (Active Workers)'}
                  {selectedCategory === 'completed' && 'Delivered Email Deliveries'}
                  {selectedCategory === 'failed' && 'Failed & Retrying Email Jobs'}
                </h2>
                <span className="rounded-full bg-[#f0f8f2] border border-[#cfe1d5] px-2 py-0.5 text-[11px] font-semibold text-[#164b38]">
                  {categoryJobs.length} {categoryJobs.length === 1 ? 'job' : 'jobs'}
                </span>
              </div>
              <p className="text-xs text-[#708a7f]">
                {selectedCategory === 'pending' && 'Recipients queued in pipeline awaiting scheduled dispatch instant.'}
                {selectedCategory === 'delayed' && 'Live BullMQ delayed set: pacing enforced by 5s minimum spacing or hourly sender limits.'}
                {selectedCategory === 'processing' && 'Active jobs claimed by BullMQ worker threads currently transmitting via SMTP.'}
                {selectedCategory === 'completed' && 'Delivered emails with confirmed SMTP messageId and recipient state.'}
                {selectedCategory === 'failed' && 'Jobs that failed delivery or rate limits, scheduled for automatic exponential backoff.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchCategoryJobs(selectedCategory)}
              disabled={jobsLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#dbe9df] bg-white px-3 py-1.5 text-xs font-semibold text-[#476356] hover:bg-[#f4f8f5] transition disabled:opacity-50"
            >
              <RefreshCw className={`size-3 ${jobsLoading ? 'animate-spin text-[#164b38]' : ''}`} />
              <span>Refresh {selectedCategory}</span>
            </button>
          </div>
        </div>

        {jobsError && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="size-4 text-red-500 shrink-0" />
            <span>{jobsError}</span>
          </div>
        )}

        {jobsLoading ? (
          <div className="space-y-2.5">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-14 rounded-lg border border-[#edf3ee] bg-[#fbfdfb] animate-pulse" />
            ))}
          </div>
        ) : categoryJobs.length > 0 ? (
          <div className="overflow-x-auto rounded-xl border border-[#edf3ee]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f8fdfa] border-b border-[#edf3ee] text-[11px] font-semibold text-[#708a7f] uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3.5">Recipient</th>
                  <th className="py-2.5 px-3.5">Campaign / Subject</th>
                  <th className="py-2.5 px-3.5">Status</th>
                  <th className="py-2.5 px-3.5">Scheduled / Triggered</th>
                  <th className="py-2.5 px-3.5">Attempts</th>
                  <th className="py-2.5 px-3.5">Pacing & Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf3ee]">
                {categoryJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-[#fbfdfb] transition">
                    <td className="py-2.5 px-3.5">
                      <div className="font-semibold text-[#12332a] flex items-center gap-1.5">
                        <Mail className="size-3 text-[#2e7d5b] shrink-0" />
                        <span className="truncate max-w-[180px] sm:max-w-[240px]">{job.recipient_email}</span>
                      </div>
                      {job.recipient_name && (
                        <p className="text-[10px] text-[#708a7f] pl-4.5">{job.recipient_name}</p>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 text-[#12332a]">
                      <span className="font-medium truncate max-w-[200px] block">{job.campaign_subject || 'Untitled'}</span>
                      <span className="text-[10px] font-mono text-[#829c91]">Job: {job.id.slice(0, 16)}...</span>
                    </td>
                    <td className="py-2.5 px-3.5">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        job.status === 'completed'
                          ? 'bg-[#e8f6eb] text-[#285841] border border-[#cfe1d5]'
                          : job.status === 'failed'
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : job.status === 'delayed'
                          ? 'bg-purple-50 text-purple-700 border border-purple-200'
                          : job.status === 'processing'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-[#fff8eb] text-[#9a6a1a] border border-[#f5e2b8]'
                      }`}>
                        {job.status === 'processing' && <span className="size-1.5 rounded-full bg-blue-600 animate-pulse" />}
                        {job.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 text-[#5c7a6e]">
                      <div className="flex items-center gap-1">
                        <Clock3 className="size-3 text-[#708a7f]" />
                        <span>{job.run_at ? new Date(job.run_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'Pending'}</span>
                      </div>
                      <p className="text-[10px] text-[#829c91]">
                        {job.run_at ? new Date(job.run_at).toLocaleDateString([], { month: 'short', day: 'numeric' }) : ''}
                      </p>
                    </td>
                    <td className="py-2.5 px-3.5 text-[#5c7a6e]">
                      <span className="font-medium text-[#12332a]">{job.attempts ?? 1}</span> / {job.max_attempts ?? 3}
                    </td>
                    <td className="py-2.5 px-3.5 text-[11px] text-[#5c7a6e]">
                      <div className="truncate max-w-[260px]">
                        {job.details || (job.error_message ? <span className="text-red-600 font-medium">{job.error_message}</span> : `${job.delay_seconds || 30}s delay · ${job.hourly_limit || 40}/hr limit`)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[#cfe1d5] p-6 text-center">
            <CheckCircle2 className="mx-auto size-7 text-[#2e7d5b] mb-2" />
            <p className="text-xs font-semibold text-[#12332a]">
              No {selectedCategory} jobs currently in queue
            </p>
            <p className="text-[11px] text-[#708a7f] mt-0.5">
              Click another card above to inspect real-time jobs in that state.
            </p>
          </div>
        )}
      </section>

      {/* ─── Error Notification ────────────────────────────────────────── */}
      {error && !loading && (
        <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 shadow-2xs">
          <AlertCircle className="size-5 text-red-500 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-red-700">{error}</p>
            <p className="text-xs text-red-600 mt-0.5">
              Run <code className="bg-red-100 px-1 py-0.5 rounded font-mono">pnpm run backend</code> in your terminal to restore queue operations.
            </p>
          </div>
        </div>
      )}

      {/* ─── Impressive 2-Column Responsive Dashboard Layout ───────────── */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* ── LEFT / MAIN CONTENT AREA (8 Cols on XL) ────────────────── */}
        <div className="space-y-6 xl:col-span-8">
          {/* Active Campaign Pipelines */}
          <section className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between border-b border-[#edf3ee] pb-3 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-[#12332a]">Active Campaign Pipelines</h2>
                <p className="text-xs text-[#708a7f]">Real-time execution state and delivery progression</p>
              </div>
              <span className="rounded-full bg-[#f0f8f2] px-2.5 py-1 text-[11px] font-semibold text-[#285841]">
                {data?.activeCampaigns?.length ?? 0} In Progress
              </span>
            </div>

            {loading ? (
              <div className="space-y-3">
                {[...Array(2)].map((_, i) => (
                  <div key={i} className="h-20 rounded-lg border border-[#edf3ee] bg-[#fbfdfb] animate-pulse" />
                ))}
              </div>
            ) : data && data.activeCampaigns.length > 0 ? (
              <div className="space-y-3.5">
                {data.activeCampaigns.map((c) => (
                  <div key={c.id} className="rounded-xl border border-[#edf3ee] bg-[#fbfdfb] p-4 transition hover:border-[#d7e8dc]">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-[#12332a] truncate">{c.subject}</p>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                              c.status === 'scheduled'
                                ? 'bg-[#fff8eb] text-[#9a6a1a] border border-[#f5e2b8]'
                                : c.status === 'processing'
                                ? 'bg-[#e8f6eb] text-[#285841] border border-[#cfe1d5]'
                                : 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            {c.status === 'processing' && <span className="size-1.5 rounded-full bg-[#2e7d5b] animate-pulse" />}
                            {c.status}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-[#708a7f]">
                          <span className="flex items-center gap-1">
                            <Clock3 className="size-3 text-[#2e7d5b]" />
                            Min Delay: <strong className="text-[#12332a]">{c.delay_seconds}s</strong>
                          </span>
                          <span className="flex items-center gap-1">
                            <ShieldCheck className="size-3 text-[#2e7d5b]" />
                            Sender Ceiling: <strong className="text-[#12332a]">{c.hourly_limit}/hr</strong>
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-sm font-bold text-[#164b38]">{c.jobs_pending}</span>
                        <p className="text-[10px] text-[#708a7f]">queued</p>
                      </div>
                    </div>

                    <ProgressBar value={c.sent_count} max={c.total_recipients} />

                    {c.failed_count > 0 && (
                      <p className="mt-1.5 text-[11px] font-medium text-amber-700 flex items-center gap-1">
                        <AlertCircle className="size-3" />
                        {c.failed_count} delivery attempts failed — scheduled for exponential retry.
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#cfe1d5] p-6 text-center">
                <CheckCircle2 className="mx-auto size-7 text-[#2e7d5b] mb-2" />
                <p className="text-xs font-semibold text-[#12332a]">No active campaigns in queue</p>
                <p className="text-[11px] text-[#708a7f] mt-0.5">All scheduled outreach jobs have finished dispatching.</p>
              </div>
            )}
          </section>

          {/* Upcoming Scheduled Dispatches */}
          <section className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between border-b border-[#edf3ee] pb-3 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-[#12332a]">Upcoming Scheduled Dispatches</h2>
                <p className="text-xs text-[#708a7f]">Chronological sequence of next execution triggers</p>
              </div>
              <span className="text-[11px] font-semibold text-[#708a7f]">
                {data?.upcomingJobs?.length ?? 0} Next Up
              </span>
            </div>

            {loading ? (
              <div className="space-y-2.5">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="h-12 rounded-lg border border-[#edf3ee] bg-[#fbfdfb] animate-pulse" />
                ))}
              </div>
            ) : data && data.upcomingJobs.length > 0 ? (
              <div className="divide-y divide-[#edf3ee] rounded-xl border border-[#edf3ee] overflow-hidden">
                {data.upcomingJobs.map((job) => (
                  <div key={job.id} className="flex items-center justify-between p-3.5 hover:bg-[#fbfdfb] transition">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#e8f6eb] text-xs font-bold text-[#164b38]">
                        {job.recipient_email.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-xs text-[#12332a] truncate">{job.recipient_email}</p>
                        <p className="text-[11px] text-[#708a7f] truncate">{job.campaign_subject}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-3">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#fff8eb] px-2.5 py-1 text-[11px] font-semibold text-[#9a6a1a] border border-[#f5e2b8]">
                        <Clock3 className="size-3" />
                        {new Date(job.run_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#cfe1d5] p-7 text-center">
                <Clock3 className="mx-auto size-7 text-[#829c91] mb-2" />
                <p className="text-xs font-semibold text-[#12332a]">Queue is currently idle</p>
                <p className="text-[11px] text-[#708a7f] mt-0.5 mb-3">Compose and schedule a campaign to watch live jobs appear here.</p>
                <button
                  type="button"
                  onClick={onComposeClick}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#164b38] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1f5e47] transition shadow-2xs"
                >
                  <Mail className="size-3.5" />
                  Compose Campaign
                </button>
              </div>
            )}
          </section>
        </div>

        {/* ── RIGHT / SIDEBAR AREA (4 Cols on XL) ───────────────────── */}
        <div className="space-y-6 xl:col-span-4">
          {/* Worker Engine Architecture Card */}
          <section className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
            <div className="flex items-center gap-2.5 border-b border-[#edf3ee] pb-3 mb-4">
              <div className="flex size-8 items-center justify-center rounded-lg bg-[#e8f6eb] text-[#164b38]">
                <Cpu className="size-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#12332a]">Worker Engine Architecture</h2>
                <p className="text-xs text-[#708a7f]">Persistent asynchronous queue</p>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-[#edf3ee] p-2.5 bg-[#fbfdfb]">
                <span className="text-[#708a7f]">Engine Type</span>
                <span className="font-semibold text-[#164b38]">BullMQ v6 + Redis 7</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[#edf3ee] p-2.5 bg-[#fbfdfb]">
                <span className="text-[#708a7f]">Worker Concurrency</span>
                <span className="font-semibold text-[#12332a]">
                  {data?.workerStatus?.maxConcurrency ?? 5} Parallel Workers
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[#edf3ee] p-2.5 bg-[#fbfdfb]">
                <span className="text-[#708a7f]">Retry Strategy</span>
                <span className="font-semibold text-[#12332a]">Exponential (3 tries)</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[#edf3ee] p-2.5 bg-[#fbfdfb]">
                <span className="text-[#708a7f]">State Persistence</span>
                <span className="font-semibold text-[#285841]">PostgreSQL + Redis</span>
              </div>
            </div>
          </section>

          {/* Rate Limiting & Zero-Drop Rescheduling */}
          <section className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
            <div className="flex items-center gap-2.5 border-b border-[#edf3ee] pb-3 mb-4">
              <div className="flex size-8 items-center justify-center rounded-lg bg-[#e8f6eb] text-[#164b38]">
                <ShieldCheck className="size-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#12332a]">Rate Limit & Idempotency</h2>
                <p className="text-xs text-[#708a7f]">Multi-worker coordination</p>
              </div>
            </div>

            <div className="space-y-2.5 text-xs text-[#5c7a6e]">
              <div className="rounded-lg bg-[#f8faf8] border border-[#edf3ee] p-3 space-y-1.5">
                <p className="font-semibold text-[#12332a] text-[11px] uppercase tracking-wider">Per-Sender Ceiling</p>
                <p className="text-[11px] leading-relaxed text-[#708a7f]">
                  Atomic Redis <code className="bg-[#edf3ee] px-1 rounded text-[#164b38]">INCR</code> pipeline tracks sends across any number of workers.
                </p>
              </div>

              <div className="rounded-lg bg-[#f8faf8] border border-[#edf3ee] p-3 space-y-1.5">
                <p className="font-semibold text-[#12332a] text-[11px] uppercase tracking-wider">Zero-Drop Rescheduling</p>
                <p className="text-[11px] leading-relaxed text-[#708a7f]">
                  Jobs reaching sender limits are moved to the next clock hour window instead of being marked failed or dropped.
                </p>
              </div>

              <div className="rounded-lg bg-[#f8faf8] border border-[#edf3ee] p-3 space-y-1.5">
                <p className="font-semibold text-[#12332a] text-[11px] uppercase tracking-wider">Idempotency Keys</p>
                <p className="text-[11px] leading-relaxed text-[#708a7f]">
                  Each job is locked with deterministic key <code className="bg-[#edf3ee] px-1 rounded text-[#164b38]">email_&lt;id&gt;</code> to prevent duplicate sends.
                </p>
              </div>
            </div>
          </section>

          {/* Infrastructure Topology */}
          <section className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
            <div className="flex items-center gap-2.5 border-b border-[#edf3ee] pb-3 mb-4">
              <div className="flex size-8 items-center justify-center rounded-lg bg-[#e8f6eb] text-[#164b38]">
                <Database className="size-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#12332a]">Service Topology</h2>
                <p className="text-xs text-[#708a7f]">Active communication ports</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-[#edf3ee] p-2.5 bg-[#fbfdfb]">
                <span className="text-[10px] text-[#708a7f] uppercase font-semibold">API Server</span>
                <p className="font-bold text-[#164b38] mt-0.5">Port 5000</p>
              </div>
              <div className="rounded-lg border border-[#edf3ee] p-2.5 bg-[#fbfdfb]">
                <span className="text-[10px] text-[#708a7f] uppercase font-semibold">Redis Queue</span>
                <p className="font-bold text-[#164b38] mt-0.5">Port 6379</p>
              </div>
              <div className="rounded-lg border border-[#edf3ee] p-2.5 bg-[#fbfdfb]">
                <span className="text-[10px] text-[#708a7f] uppercase font-semibold">Postgres DB</span>
                <p className="font-bold text-[#164b38] mt-0.5">Port 5432</p>
              </div>
              <div className="rounded-lg border border-[#edf3ee] p-2.5 bg-[#fbfdfb]">
                <span className="text-[10px] text-[#708a7f] uppercase font-semibold">Web Client</span>
                <p className="font-bold text-[#164b38] mt-0.5">Port 3000</p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
