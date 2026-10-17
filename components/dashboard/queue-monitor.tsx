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
  PauseCircle,
  PlayCircle,
  ServerCrash,
  Wifi,
  WifiOff,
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

function StatCard({ label, value, sub, accent }: {
  label: string; value: string | number; sub: string; accent?: boolean
}) {
  return (
    <div className="rounded-lg border border-[#edf3ee] bg-[#fbfdfb] p-3">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">{label}</span>
      <p className={`mt-1 text-lg font-semibold ${accent ? 'text-[#2e7d5b]' : 'text-[#12332a]'}`}>{value}</p>
      <p className="text-[10px] text-[#708a7f]">{sub}</p>
    </div>
  )
}

function ProgressBar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <div className="mt-1.5">
      <div className="flex items-center justify-between mb-0.5">
        <span className="text-[10px] text-[#708a7f]">{value} / {max} sent</span>
        <span className="text-[10px] font-semibold text-[#285841]">{pct}%</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-[#edf3ee] overflow-hidden">
        <div
          className="h-full rounded-full bg-[#2e7d5b] transition-all"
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
        setError('Backend offline — queue data unavailable')
      } else {
        setError(res.data?.error || 'Failed to load queue stats')
      }
    } catch {
      setBackendOnline(false)
      setError('Cannot reach backend')
    } finally {
      setLoading(false)
      setIsRefreshing(false)
    }
  }, [user])

  useEffect(() => {
    fetchStats()
    // Auto-refresh every 8s
    const interval = setInterval(fetchStats, 8000)
    return () => clearInterval(interval)
  }, [fetchStats])

  const handleRefresh = async () => {
    setIsRefreshing(true)
    await fetchStats()
  }

  const workerOperational = backendOnline && !error

  return (
    <div className="w-full max-w-4xl space-y-5">
      {/* Page Heading */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#12332a] sm:text-2xl">Queue Monitor</h1>
          <p className="mt-1 text-xs text-[#5c7a6e] sm:text-sm">
            Live scheduler telemetry, worker health, and dispatch status.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={isRefreshing || loading}
          className="flex items-center gap-1.5 rounded-lg border border-[#dbe9df] px-3 py-1.5 text-xs font-medium text-[#476356] transition hover:bg-[#f4f8f5] disabled:opacity-50"
        >
          <RefreshCw className={`size-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          {lastRefreshed ? `Updated ${lastRefreshed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Refresh'}
        </button>
      </div>

      {/* Engine Status Hero */}
      <div className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className={`flex size-10 items-center justify-center rounded-xl ${workerOperational ? 'bg-[#e8f6eb] text-[#164b38]' : 'bg-red-50 text-red-600'}`}>
              {workerOperational ? <Activity className="size-5" /> : <ServerCrash className="size-5" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[#12332a]">
                  {workerOperational ? 'Scheduler Engine Active' : 'Backend Unreachable'}
                </h2>
                {workerOperational
                  ? <span className="flex size-2 rounded-full bg-[#2e7d5b] animate-pulse" />
                  : <span className="flex size-2 rounded-full bg-red-500" />
                }
              </div>
              <p className="text-xs text-[#5c7a6e]">
                {workerOperational
                  ? `Worker polling every ${data?.workerStatus.pollIntervalSeconds ?? 5}s · max ${data?.workerStatus.maxConcurrency ?? 3} concurrent jobs`
                  : 'Start the backend with: pnpm run backend'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={`${process.env.NEXT_PUBLIC_EXPRESS_API_URL || 'http://localhost:5000'}/admin/queues`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#cfe1d5] bg-white px-3 py-1.5 text-xs font-semibold text-[#164b38] hover:bg-[#edf7f1] transition shadow-2xs"
            >
              <Zap className="size-3.5 text-[#2e7d5b]" />
              Bull Board
            </a>
            {backendOnline
              ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#f0f7f2] px-2.5 py-1 text-xs font-semibold text-[#285841]">
                  <CheckCircle2 className="size-3.5 text-[#2e7d5b]" />
                  BullMQ Ready
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
                  <WifiOff className="size-3.5" />
                  Offline
                </span>
              )}
          </div>
        </div>

        {/* Telemetry Grid */}
        {loading ? (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="rounded-lg border border-[#edf3ee] bg-[#fbfdfb] p-3 animate-pulse">
                <div className="h-3 w-20 rounded bg-[#e8f1eb] mb-2" />
                <div className="h-6 w-12 rounded bg-[#e8f1eb]" />
              </div>
            ))}
          </div>
        ) : data ? (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <StatCard label="Pending" value={data.stats.pending} sub="Awaiting dispatch" />
            <StatCard
              label="Delayed"
              value={data.stats.bullmq?.delayed ?? 0}
              sub="Scheduled / Rate-limited"
            />
            <StatCard label="In-Flight" value={data.stats.processing} sub="Active worker concurrency" />
            <StatCard label="Completed" value={data.stats.completed} sub="Successfully sent" accent />
            <StatCard label="Failed" value={data.stats.failed} sub="Needs attention" />
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(['Pending', 'Processing', 'Completed', 'Failed'] as const).map(label => (
              <div key={label} className="rounded-lg border border-[#edf3ee] bg-[#fbfdfb] p-3">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">{label}</span>
                <p className="mt-1 text-lg font-semibold text-[#d1d5db]">–</p>
                <p className="text-[10px] text-[#708a7f]">No data</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Error State */}
      {error && !loading && (
        <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4">
          <AlertCircle className="size-5 text-red-500 shrink-0" />
          <div>
            <p className="text-sm font-medium text-red-700">{error}</p>
            <p className="text-xs text-red-600 mt-0.5">
              Run <code className="bg-red-100 px-1 py-0.5 rounded">pnpm run backend</code> in a separate terminal to start the API server.
            </p>
          </div>
        </div>
      )}

      {/* Active Campaigns */}
      {data && data.activeCampaigns.length > 0 && (
        <div className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
          <h3 className="text-sm font-semibold text-[#12332a] mb-0.5">Active Campaigns</h3>
          <p className="text-xs text-[#708a7f] mb-3">Campaigns currently in the dispatch pipeline</p>

          <div className="space-y-3">
            {data.activeCampaigns.map(c => (
              <div key={c.id} className="rounded-lg border border-[#edf3ee] p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-[#12332a] truncate">{c.subject}</p>
                    <div className="mt-0.5 flex items-center gap-2 flex-wrap">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        c.status === 'scheduled' ? 'bg-[#fff8eb] text-[#9a6a1a] border border-[#f5e2b8]' :
                        c.status === 'processing' ? 'bg-[#e8f6eb] text-[#285841]' :
                        c.status === 'paused' ? 'bg-gray-100 text-gray-600' :
                        'bg-[#f0f7f2] text-[#285841]'
                      }`}>
                        {c.status === 'processing' && <span className="size-1.5 rounded-full bg-[#2e7d5b] animate-pulse" />}
                        {c.status.charAt(0).toUpperCase() + c.status.slice(1)}
                      </span>
                      <span className="text-[10px] text-[#708a7f]">{c.delay_seconds}s delay · {c.hourly_limit}/hr limit</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-semibold text-[#12332a]">{c.jobs_pending}</p>
                    <p className="text-[10px] text-[#708a7f]">jobs pending</p>
                  </div>
                </div>
                <ProgressBar value={c.sent_count} max={c.total_recipients} />
                {c.failed_count > 0 && (
                  <p className="mt-1 text-[10px] text-red-500">{c.failed_count} failed · will retry</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Upcoming Jobs */}
      <div className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
        <h3 className="text-sm font-semibold text-[#12332a]">Upcoming Scheduled Dispatches</h3>
        <p className="text-xs text-[#708a7f] mb-3">Next jobs queued in execution window</p>

        {loading ? (
          <div className="space-y-2">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-12 rounded-lg border border-[#edf3ee] bg-[#fbfdfb] animate-pulse" />
            ))}
          </div>
        ) : data && data.upcomingJobs.length > 0 ? (
          <div className="divide-y divide-[#edf3ee] rounded-lg border border-[#edf3ee] overflow-hidden">
            {data.upcomingJobs.map(job => (
              <div key={job.id} className="flex items-center justify-between p-3 text-xs hover:bg-[#fbfdfb]">
                <div className="flex items-center gap-3 min-w-0">
                  <Clock3 className="size-4 text-[#9a6a1a] shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-[#12332a] truncate">{job.recipient_email}</p>
                    <p className="text-[11px] text-[#708a7f] truncate max-w-xs">{job.campaign_subject}</p>
                  </div>
                </div>
                <span className="ml-2 shrink-0 rounded-full bg-[#fff8eb] px-2 py-0.5 text-[10px] font-medium text-[#9a6a1a] border border-[#f5e2b8]">
                  {new Date(job.run_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        ) : !loading ? (
          <div className="rounded-lg border border-dashed border-[#cfe1d5] p-6 text-center">
            <Clock3 className="mx-auto size-6 text-[#829c91]" />
            <p className="mt-2 text-xs font-medium text-[#12332a]">Queue is currently idle</p>
            <p className="mt-0.5 text-[11px] text-[#708a7f]">No pending jobs. Schedule a campaign to see activity here.</p>
            <button
              type="button"
              onClick={onComposeClick}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#164b38] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1f5e47] transition"
            >
              <Mail className="size-3.5" />
              Compose Campaign
            </button>
          </div>
        ) : null}
      </div>

      {/* Worker Config */}
      {data && (
        <div className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
          <h3 className="text-sm font-semibold text-[#12332a] mb-3">Worker Configuration</h3>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg border border-[#edf3ee] bg-[#fbfdfb] p-3 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">Poll Interval</p>
              <p className="mt-1 text-base font-semibold text-[#12332a]">{data.workerStatus.pollIntervalSeconds}s</p>
            </div>
            <div className="rounded-lg border border-[#edf3ee] bg-[#fbfdfb] p-3 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">Concurrency</p>
              <p className="mt-1 text-base font-semibold text-[#12332a]">{data.workerStatus.maxConcurrency} jobs</p>
            </div>
            <div className="rounded-lg border border-[#edf3ee] bg-[#fbfdfb] p-3 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">Health</p>
              <p className="mt-1 text-base font-semibold text-[#2e7d5b]">Operational</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
