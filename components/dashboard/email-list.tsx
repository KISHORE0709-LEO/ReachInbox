'use client'

import React, { useState } from 'react'
import {
  Clock3,
  RotateCw,
  Plus,
  ChevronRight,
  Sparkles,
  CheckCircle2,
  FileText,
  Search,
  X,
  WifiOff,
  Mail,
  Star,
} from 'lucide-react'
import { EmailItem, SectionType } from './types'

interface EmailListProps {
  section: SectionType
  emails: EmailItem[]
  onSelectEmail: (email: EmailItem) => void
  onToggleStar?: (id: string, isStarred: boolean) => void
  onComposeClick: () => void
  onRefresh: () => void
  isRefreshing?: boolean
  isLoading?: boolean
  backendOnline?: boolean
  query: string
  onQueryChange: (query: string) => void
  searchSource?: string
}

export function EmailList({
  section,
  emails,
  onSelectEmail,
  onToggleStar,
  onComposeClick,
  onRefresh,
  isRefreshing = false,
  isLoading = false,
  backendOnline = true,
  query,
  onQueryChange,
  searchSource,
}: EmailListProps) {
  const [filterTime, setFilterTime] = useState<'all' | 'today' | 'starred' | 'upcoming'>('all')

  const isSearchPage = section === 'Search'

  const sectionConfig = {
    Scheduled: {
      title: 'Scheduled Campaigns',
      description: 'Active sequences and queued emails waiting for their scheduled delivery window.',
    },
    Sent: {
      title: 'Sent Campaigns',
      description: 'Successfully delivered outreach campaigns and verified dispatches.',
    },
    Starred: {
      title: 'Starred Campaigns',
      description: 'Important outreach campaigns and starred messages across your workspace.',
    },
    Failed: {
      title: 'Failed Deliveries',
      description: 'Campaigns that encountered invalid addresses or rate-limit issues.',
    },
    Search: {
      title: 'Search Outreach',
      description: 'Search across all campaign recipients, subject lines, and email bodies.',
    },
    'Queue monitor': {
      title: 'Queue Monitor',
      description: 'Real-time delivery scheduler and rate limiting worker queue.',
    },
    Settings: {
      title: 'Workspace Settings',
      description: 'Manage outreach credentials, security architecture, and delivery settings.',
    },
  }[section]

  // Filter based on time or starred if applicable
  const displayedEmails = emails.filter((email) => {
    if (filterTime === 'today') {
      return email.time.toLowerCase().includes('today')
    }
    if (filterTime === 'starred') {
      return Boolean(email.isStarred)
    }
    if (filterTime === 'upcoming') {
      return !email.time.toLowerCase().includes('today')
    }
    return true
  })

  // Quick metrics calculations
  const totalScheduled = emails.filter((e) => e.status === 'Scheduled').length
  const totalSent = emails.filter((e) => e.status === 'Sent').length
  const totalFailed = emails.filter((e) => e.status === 'Failed').length

  return (
    <div className="w-full space-y-4">
      {/* 1. Page Heading & Action Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#12332a] sm:text-2xl">
            {sectionConfig.title}
          </h1>
          <p className="mt-1 text-xs text-[#5c7a6e] sm:text-sm">{sectionConfig.description}</p>
        </div>

        {/* Actions & Contextual Search Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Contextual Search Input (displayed inside toolbar on list views) */}
          {!isSearchPage && (
            <div className="relative flex items-center">
              <Search className="absolute left-2.5 size-3.5 text-[#829c91]" />
              <input
                type="text"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder="Filter campaigns..."
                className="h-8 w-40 rounded-lg border border-[#dbe9df] bg-white pl-8 pr-7 text-xs text-[#12332a] placeholder:text-[#829c91] outline-none transition focus:border-[#164b38] focus:ring-1 focus:ring-[#164b38]/20 sm:w-56"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => onQueryChange('')}
                  className="absolute right-2 text-[#829c91] hover:text-[#164b38]"
                  aria-label="Clear filter"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
          )}

          {/* Refresh button */}
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing || isLoading}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-[#e2ebe5] bg-white px-2.5 text-xs font-medium text-[#476356] transition hover:bg-[#f4f8f5] hover:text-[#164b38] disabled:opacity-50"
            title="Refresh campaigns"
          >
            <RotateCw className={`size-3.5 ${isRefreshing || isLoading ? 'animate-spin text-[#164b38]' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* 2. Dedicated Search Bar (on Search Page only) */}
      {isSearchPage && (
        <div className="rounded-xl border border-[#e2ebe5] bg-white p-4 shadow-2xs">
          <label className="block text-xs font-semibold text-[#3b5749] mb-1.5">
            Search Campaign Archives
          </label>
          <div className="relative flex items-center">
            <Search className="absolute left-3 size-4 text-[#829c91]" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Type a recipient email, subject keyword, or message snippet..."
              className="h-10 w-full rounded-lg border border-[#dbe9df] bg-[#f8faf8] pl-9 pr-9 text-sm text-[#12332a] placeholder:text-[#829c91] outline-none transition focus:border-[#164b38] focus:bg-white focus:ring-1 focus:ring-[#164b38]/20"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                className="absolute right-3 text-[#829c91] hover:text-[#164b38]"
                aria-label="Clear search query"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-[#708a7f]">
            <p>
              {query
                ? `Showing results matching "${query}"`
                : 'Search through your scheduled, sent, and failed email dispatches in real-time.'}
            </p>
            {searchSource && (
              <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium ${
                searchSource === 'elasticsearch'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border border-amber-200'
              }`}>
                <span className={`size-1.5 rounded-full ${searchSource === 'elasticsearch' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                {searchSource === 'elasticsearch' ? 'Elasticsearch Engine' : 'PostgreSQL Search Fallback'}
              </span>
            )}
          </div>
        </div>
      )}

      {/* 3. Backend offline warning */}
      {!backendOnline && !isLoading && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <WifiOff className="size-4 text-amber-500 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-amber-800">Backend offline</p>
            <p className="text-[11px] text-amber-700">
              Run <code className="bg-amber-100 px-1 rounded">pnpm run backend</code> in a separate terminal to load live campaign data.
            </p>
          </div>
        </div>
      )}

      {/* 4. Compact Summary Cards */}
      {!isSearchPage && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: 'Queued', value: isLoading ? '…' : String(totalScheduled), note: 'Pending dispatch', icon: <Clock3 className="size-3.5 text-[#9a6a1a]" /> },
            { label: 'Delivered', value: isLoading ? '…' : String(totalSent), note: 'Sent successfully', icon: <CheckCircle2 className="size-3.5 text-[#2e7d5b]" /> },
            { label: 'Failed', value: isLoading ? '…' : String(totalFailed), note: 'Need attention', icon: <span className={`size-2 rounded-full ${totalFailed > 0 ? 'bg-red-500' : 'bg-[#dbe9df]'}`} /> },
            {
              label: 'Delivery Rate',
              value: isLoading ? '…' : (totalSent + totalFailed === 0 ? '—' : `${Math.round((totalSent / (totalSent + totalFailed)) * 100)}%`),
              note: backendOnline ? 'From live data' : 'Backend offline',
              icon: <Sparkles className="size-3.5 text-[#164b38]" />,
            },
          ].map(card => (
            <div key={card.label} className="rounded-xl border border-[#e2ebe5] bg-white p-3.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">{card.label}</span>
                {card.icon}
              </div>
              <p className="mt-1 text-xl font-semibold text-[#12332a]">{card.value}</p>
              <p className="mt-0.5 text-[11px] text-[#708a7f]">{card.note}</p>
            </div>
          ))}
        </div>
      )}

      {/* 4. Filter and Count Bar */}
      <div className="flex items-center justify-between border-b border-[#e2ebe5] pb-2 text-xs text-[#5c7a6e]">
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-[#12332a]">{displayedEmails.length}</span>
          <span>{displayedEmails.length === 1 ? 'campaign' : 'campaigns'}</span>
          {query && (
            <span className="ml-1 text-[11px] text-[#829c91]">
              (matching filter)
            </span>
          )}
        </div>

        {/* Optional Time Filter Tabs */}
        {!isSearchPage && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setFilterTime('all')}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                filterTime === 'all'
                  ? 'bg-[#e8f6eb] text-[#164b38] font-semibold'
                  : 'text-[#708a7f] hover:text-[#164b38]'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilterTime('today')}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                filterTime === 'today'
                  ? 'bg-[#e8f6eb] text-[#164b38] font-semibold'
                  : 'text-[#708a7f] hover:text-[#164b38]'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setFilterTime('starred')}
              className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                filterTime === 'starred'
                  ? 'bg-[#fff8eb] text-[#9a6a1a] font-semibold border border-[#f5e2b8]'
                  : 'text-[#708a7f] hover:text-amber-600'
              }`}
            >
              <Star className={`size-3 ${filterTime === 'starred' ? 'fill-amber-400 text-amber-400' : 'text-[#829c91]'}`} />
              <span>Starred</span>
            </button>
          </div>
        )}
      </div>

      {/* 5. Loading Skeleton */}
      {isLoading && (
        <div className="w-full overflow-hidden rounded-xl border border-[#e2ebe5] bg-white shadow-2xs">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="flex items-center gap-4 border-b border-[#edf3ee] p-3.5 last:border-b-0 animate-pulse">
              <div className="size-7 rounded-full bg-[#edf3ee] shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 w-1/3 rounded bg-[#edf3ee]" />
                <div className="h-2.5 w-2/3 rounded bg-[#edf3ee]" />
              </div>
              <div className="h-5 w-16 rounded-full bg-[#edf3ee]" />
            </div>
          ))}
        </div>
      )}

      {/* 6. Clean Table / Aligned Rows */}
      {!isLoading && displayedEmails.length > 0 ? (
        <div className="w-full overflow-hidden rounded-xl border border-[#e2ebe5] bg-white shadow-2xs">
          {/* Desktop Table Header */}
          <div className="hidden border-b border-[#edf3ee] bg-[#f8faf8] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#708a7f] md:grid md:grid-cols-[32px_1.2fr_2fr_1.1fr_0.9fr_36px] md:items-center md:gap-4">
            <div className="text-center">
              <span className="sr-only">Starred</span>
            </div>
            <div>Recipient</div>
            <div>Subject & Preview</div>
            <div>Schedule / Timing</div>
            <div>Status</div>
            <div className="text-right sr-only">Actions</div>
          </div>

          {/* Email Rows */}
          <div className="divide-y divide-[#edf3ee]">
            {displayedEmails.map((email) => {
              const recipientInitial = email.recipient.charAt(0).toUpperCase()
              const isSent = email.status === 'Sent'
              const isFailed = email.status === 'Failed'

              return (
                <div
                  key={`${email.id || email.recipient}-${email.subject}-${email.time}`}
                  onClick={() => onSelectEmail(email)}
                  className="group flex flex-col gap-2 p-3.5 transition hover:bg-[#f6faf7] cursor-pointer md:grid md:grid-cols-[32px_1.2fr_2fr_1.1fr_0.9fr_36px] md:items-center md:gap-4 md:px-4 md:py-3"
                >
                  {/* Star Icon (Desktop) */}
                  <div className="hidden md:flex items-center justify-center">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onToggleStar?.(email.id, !email.isStarred)
                      }}
                      aria-label={email.isStarred ? 'Unstar campaign' : 'Star campaign'}
                      title={email.isStarred ? 'Unstar campaign' : 'Star campaign'}
                      className="p-1 rounded-md text-[#b4c7bd] hover:text-amber-500 transition hover:bg-amber-50/50"
                    >
                      <Star
                        className={`size-4 transition-colors ${
                          email.isStarred
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-[#b4c7bd] hover:text-amber-400'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Recipient */}
                  <div className="flex items-center gap-2.5 overflow-hidden">
                    {/* Star Icon (Mobile) */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onToggleStar?.(email.id, !email.isStarred)
                      }}
                      aria-label={email.isStarred ? 'Unstar campaign' : 'Star campaign'}
                      title={email.isStarred ? 'Unstar campaign' : 'Star campaign'}
                      className="p-1 rounded-md text-[#b4c7bd] hover:text-amber-500 transition md:hidden"
                    >
                      <Star
                        className={`size-4 transition-colors ${
                          email.isStarred
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-[#b4c7bd] hover:text-amber-400'
                        }`}
                      />
                    </button>
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#e8f6eb] text-xs font-semibold text-[#164b38]">
                      {recipientInitial}
                    </span>
                    <span className="truncate text-xs font-medium text-[#12332a] group-hover:text-[#164b38]">
                      {email.recipient}
                    </span>
                  </div>

                  {/* Subject & Preview */}
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#164b38]">
                      {email.subject}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-[#708a7f]">
                      {email.preview || 'No additional preview text…'}
                    </p>
                  </div>

                  {/* Timing + Progress */}
                  <div className="flex flex-col gap-0.5 text-xs text-[#5c7a6e]">
                    <div className="flex items-center gap-1.5">
                      <Clock3 className="size-3.5 shrink-0 text-[#829c91]" />
                      <span className="truncate text-[11px]">{email.time}</span>
                    </div>
                    {(email.recipientsCount ?? 0) > 0 && (
                      <span className="text-[10px] text-[#829c91] pl-5">
                        {Math.min(email.recipientsCount ?? 0, email.sentCount ?? 0)}/{email.recipientsCount} sent
                        {(email.failedCount ?? 0) > 0 && ` · ${email.failedCount} failed`}
                      </span>
                    )}
                  </div>

                  {/* Status Badge */}
                  <div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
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
                  </div>

                  {/* Row Action Arrow */}
                  <div className="hidden justify-end md:flex">
                    <ChevronRight className="size-4 text-[#a0b5ab] transition group-hover:translate-x-0.5 group-hover:text-[#164b38]" />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ) : !isLoading ? (
        /* Empty State */
        <div className="rounded-xl border border-dashed border-[#cfe1d5] bg-white p-10 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-[#f0f7f2] text-[#2e7d5b]">
            <FileText className="size-6" />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-[#12332a]">
            {query ? 'No matching campaigns' : `No ${section.toLowerCase()} campaigns`}
          </h3>
          <p className="mx-auto mt-1 max-w-sm text-xs text-[#708a7f]">
            {query
              ? `No campaigns matched "${query}". Try different keywords.`
              : !backendOnline
              ? 'Start the backend server to load your campaigns.'
              : 'Use the Compose button in the sidebar to schedule your first campaign.'}
          </p>
          {!query && backendOnline && (
            <div className="mt-4">
              <button
                type="button"
                onClick={onComposeClick}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#164b38] px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#1f5e47]"
              >
                <Mail className="size-3.5" />
                <span>Compose Campaign</span>
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
