'use client'

import React, { useState, useRef, useEffect } from 'react'
import Image from 'next/image'
import {
  Inbox,
  Search,
  ChevronDown,
  LogOut,
  Settings,
  BarChart3,
  Menu,
  X,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react'
import { User } from 'firebase/auth'
import { SectionType } from './types'

interface HeaderProps {
  user: User | null
  query: string
  onQueryChange: (query: string) => void
  onSectionSelect: (section: SectionType) => void
  onComposeClick: () => void
  onLogout: () => void
  onMobileMenuToggle: () => void
  mobileMenuOpen: boolean
}

export function Header({
  user,
  query,
  onQueryChange,
  onSectionSelect,
  onComposeClick,
  onLogout,
  onMobileMenuToggle,
  mobileMenuOpen,
}: HeaderProps) {
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const displayName = user?.displayName || user?.email?.split('@')[0] || 'Workspace Owner'
  const userInitial = displayName.charAt(0).toUpperCase()

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setUserMenuOpen(false)
      }
      // Global Ctrl+K / Cmd+K search shortcut
      if ((event.ctrlKey || event.metaKey) && event.key === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  return (
    <header className="sticky top-0 z-40 flex h-14 w-full items-center justify-between border-b border-[#e2ebe5] bg-white px-4 sm:px-6">
      {/* Left: Branding & Mobile Menu Toggle */}
      <div className="flex items-center gap-3">
        {/* Mobile menu trigger */}
        <button
          type="button"
          onClick={onMobileMenuToggle}
          className="flex size-9 items-center justify-center rounded-lg border border-[#e2ebe5] text-[#4a685a] transition hover:bg-[#f4f8f5] hover:text-[#164b38] lg:hidden"
          aria-label={mobileMenuOpen ? 'Close navigation' : 'Open navigation'}
        >
          {mobileMenuOpen ? <X className="size-4.5" /> : <Menu className="size-4.5" />}
        </button>

        {/* Logo */}
        <div
          onClick={() => onSectionSelect('Scheduled')}
          className="flex cursor-pointer items-center gap-2.5 transition hover:opacity-90"
        >
          <span className="flex size-8 items-center justify-center rounded-lg bg-[#164b38] text-white shadow-xs">
            <Inbox className="size-4" />
          </span>
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-semibold tracking-tight text-[#164b38]">
              ReachInbox
            </span>
            <span className="hidden rounded-md bg-[#e8f6eb] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#2e7d5b] sm:inline-block">
              Outreach
            </span>
          </div>
        </div>
      </div>

      {/* Center: Global Search Field */}
      <div className="mx-4 flex flex-1 max-w-lg items-center">
        <label className="relative flex w-full items-center rounded-lg border border-[#dbe9df] bg-[#f8faf8] px-3 py-1.5 text-sm transition focus-within:border-[#164b38] focus-within:bg-white focus-within:ring-1 focus-within:ring-[#164b38]/20">
          <Search className="size-4 shrink-0 text-[#829c91]" />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => {
              onQueryChange(e.target.value)
              if (e.target.value.trim()) {
                onSectionSelect('Search')
              }
            }}
            placeholder="Search recipients, subjects, campaigns..."
            className="ml-2 w-full bg-transparent text-sm text-[#12332a] placeholder:text-[#829c91] outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                onQueryChange('')
                onSectionSelect('Scheduled')
              }}
              className="text-[#829c91] hover:text-[#164b38]"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          ) : (
            <kbd className="hidden shrink-0 rounded border border-[#dbe9df] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#829c91] sm:inline-block">
              Ctrl K
            </kbd>
          )}
        </label>
      </div>

      {/* Right: Quick Action & User Profile Dropdown */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* User Profile Menu */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setUserMenuOpen((prev) => !prev)}
            className="flex items-center gap-2 rounded-lg border border-[#e2ebe5] bg-[#fafcfa] p-1 pr-2.5 transition hover:border-[#c5dcd0] hover:bg-[#f2f7f4] focus:outline-none focus:ring-2 focus:ring-[#164b38]/10"
            aria-expanded={userMenuOpen}
            aria-haspopup="true"
            aria-label="User profile menu"
          >
            {user?.photoURL ? (
              <Image
                src={user.photoURL}
                alt={displayName}
                width={28}
                height={28}
                className="size-7 rounded-md object-cover"
              />
            ) : (
              <span className="flex size-7 items-center justify-center rounded-md bg-[#e8f6eb] text-xs font-bold text-[#164b38]">
                {userInitial}
              </span>
            )}

            <div className="hidden text-left sm:block">
              <p className="max-w-[120px] truncate text-xs font-semibold leading-tight text-[#12332a]">
                {displayName}
              </p>
            </div>

            <ChevronDown
              className={`size-3 text-[#708a7f] transition-transform duration-150 ${
                userMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* User Profile Dropdown Card */}
          {userMenuOpen && (
            <div className="absolute right-0 top-12 z-50 w-64 rounded-xl border border-[#e2ebe5] bg-white p-2 shadow-lg animate-in fade-in zoom-in-95 duration-100">
              <div className="border-b border-[#edf3ee] px-2.5 py-2">
                <p className="truncate text-xs font-semibold text-[#12332a]">{displayName}</p>
                <p className="truncate text-[11px] text-[#708a7f]">{user?.email}</p>
                <div className="mt-2 flex items-center gap-1.5 rounded-md bg-[#e8f6eb] px-2 py-1 text-[11px] font-medium text-[#285841]">
                  <CheckCircle2 className="size-3 text-[#2e7d5b]" />
                  <span>Authenticated via Firebase</span>
                </div>
              </div>

              <div className="py-1">
                <button
                  type="button"
                  onClick={() => {
                    onSectionSelect('Settings')
                    setUserMenuOpen(false)
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#2d4a3e] transition hover:bg-[#f4f8f5]"
                >
                  <Settings className="size-3.5 text-[#5c7a6e]" />
                  Workspace Settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSectionSelect('Queue monitor')
                    setUserMenuOpen(false)
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#2d4a3e] transition hover:bg-[#f4f8f5]"
                >
                  <BarChart3 className="size-3.5 text-[#5c7a6e]" />
                  Queue Monitor
                </button>
              </div>

              <div className="border-t border-[#edf3ee] pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false)
                    onLogout()
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#b91c1c] transition hover:bg-[#fef2f2]"
                >
                  <LogOut className="size-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
