'use client'

import React from 'react'
import Image from 'next/image'
import {
  Inbox,
  Clock3,
  Send,
  XCircle,
  BarChart3,
  Settings,
  Plus,
  Search,
  X,
  LogOut,
  Sparkles,
  Star,
} from 'lucide-react'
import { User } from 'firebase/auth'
import { SectionType } from './types'

interface SidebarProps {
  section: SectionType
  onSelectSection: (section: SectionType) => void
  onComposeClick: () => void
  onLogout: () => void
  counts: {
    scheduled: number
    sent: number
    failed: number
    starred: number
  }
  user: User | null
  mobileOpen: boolean
  onCloseMobile: () => void
}

export function Sidebar({
  section,
  onSelectSection,
  onComposeClick,
  onLogout,
  counts,
  user,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const displayName = user?.displayName || user?.email?.split('@')[0] || 'Workspace Owner'
  const userInitial = displayName.charAt(0).toUpperCase()

  interface NavItem {
    label: SectionType
    icon: React.ComponentType<{ className?: string }>
    count?: number
  }

  interface NavSection {
    group: string
    items: NavItem[]
  }

  const navSections: NavSection[] = [
    {
      group: 'CAMPAIGNS',
      items: [
        { label: 'Scheduled', icon: Clock3, count: counts.scheduled },
        { label: 'Sent', icon: Send, count: counts.sent },
        { label: 'Starred', icon: Star, count: counts.starred },
        { label: 'Failed', icon: XCircle, count: counts.failed },
      ],
    },
    {
      group: 'MONITORING & TOOLS',
      items: [
        { label: 'Queue monitor', icon: BarChart3 },
        { label: 'Search', icon: Search },
      ],
    },
    {
      group: 'PREFERENCES',
      items: [{ label: 'Settings', icon: Settings }],
    },
  ]

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div className="space-y-4">
        {/* 1. Branding (Logo & ReachInbox Name) */}
        <div className="flex items-center justify-between px-2 pt-1 pb-1">
          <div
            onClick={() => {
              onSelectSection('Scheduled')
              if (mobileOpen) onCloseMobile()
            }}
            className="flex cursor-pointer items-center gap-2.5 transition hover:opacity-90"
          >
            <span className="flex size-8 items-center justify-center rounded-lg bg-[#164b38] text-white shadow-xs">
              <Inbox className="size-4" />
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-base font-semibold tracking-tight text-[#164b38]">
                ReachInbox
              </span>
              <span className="rounded-md bg-[#e8f6eb] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#2e7d5b]">
                Pro
              </span>
            </div>
          </div>
        </div>

        {/* 2. User Profile Card (Clean, under branding, not duplicated at bottom) */}
        <div className="rounded-xl border border-[#e2ebe5] bg-[#fbfdfb] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 overflow-hidden">
              {user?.photoURL ? (
                <Image
                  src={user.photoURL}
                  alt={displayName}
                  width={32}
                  height={32}
                  className="size-8 rounded-lg object-cover"
                />
              ) : (
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#e8f6eb] text-xs font-bold text-[#164b38]">
                  {userInitial}
                </span>
              )}
              <div className="overflow-hidden text-left">
                <p className="truncate text-xs font-semibold text-[#12332a] leading-tight">
                  {displayName}
                </p>
                <p className="truncate text-[11px] text-[#708a7f]">{user?.email || 'Active workspace'}</p>
              </div>
            </div>

            {/* Quick Status Pill */}
            <span
              className="flex shrink-0 size-2 rounded-full bg-[#3c9a65]"
              title="Session Authenticated"
            />
          </div>
        </div>

        {/* 3. Prominent Compose Campaign Button */}
        <div>
          <button
            type="button"
            onClick={() => {
              onComposeClick()
              if (mobileOpen) onCloseMobile()
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#164b38] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1f5e47] active:scale-[0.99]"
          >
            <Plus className="size-4 shrink-0" />
            <span>Compose Campaign</span>
          </button>
        </div>

        {/* 4. Navigation Sections */}
        <nav className="space-y-4 pt-1">
          {navSections.map((group) => (
            <div key={group.group}>
              <p className="px-2.5 pb-1.5 text-[10px] font-semibold tracking-wider text-[#829c91] uppercase">
                {group.group}
              </p>
              <div className="space-y-0.5">
                {group.items.map(({ label, icon: Icon, count }) => {
                  const isActive = section === label
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        onSelectSection(label)
                        if (mobileOpen) onCloseMobile()
                      }}
                      className={`relative flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                        isActive
                          ? 'bg-[#e8f6eb] text-[#164b38] font-semibold shadow-2xs'
                          : 'text-[#476356] hover:bg-[#f3f8f4] hover:text-[#164b38]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon
                          className={`size-4 shrink-0 ${
                            isActive ? 'text-[#164b38]' : 'text-[#658375]'
                          }`}
                        />
                        <span>{label}</span>
                      </div>

                      {typeof count === 'number' && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                            isActive
                              ? 'bg-white text-[#164b38] shadow-2xs'
                              : 'bg-[#edf4ef] text-[#5c7a6e]'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* 5. Clean, Minimal Sidebar Footer with Sign Out */}
      <div className="border-t border-[#edf3ee] pt-3 px-1">
        <button
          type="button"
          onClick={() => {
            if (mobileOpen) onCloseMobile()
            onLogout()
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#708a7f] transition hover:bg-[#fff5f5] hover:text-[#b91c1c]"
        >
          <LogOut className="size-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  )

  return (
    <>
      {/* Desktop Sidebar: 285px fixed width, full height */}
      <aside className="hidden h-screen w-[285px] shrink-0 flex-col border-r border-[#e2ebe5] bg-white p-4 lg:flex sticky top-0">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />

          {/* Drawer panel */}
          <div className="relative z-10 flex h-full w-[285px] max-w-[85vw] flex-col border-r border-[#e2ebe5] bg-white p-4 shadow-2xl animate-in slide-in-from-left duration-200">
            {/* Header with Close button */}
            <div className="mb-3 flex items-center justify-between border-b border-[#edf3ee] pb-2">
              <span className="text-xs font-semibold text-[#708a7f]">Navigation</span>
              <button
                type="button"
                onClick={onCloseMobile}
                className="flex size-7 items-center justify-center rounded-lg text-[#708a7f] hover:bg-[#f4f8f5] hover:text-[#164b38]"
                aria-label="Close menu"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Sidebar content */}
            <div className="flex-1 overflow-y-auto">{sidebarContent}</div>
          </div>
        </div>
      )}
    </>
  )
}
