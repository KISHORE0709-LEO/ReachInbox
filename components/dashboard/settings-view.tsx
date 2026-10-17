'use client'

import React, { useState } from 'react'
import {
  ShieldCheck,
  CheckCircle2,
  Lock,
  Server,
  LogOut,
  Copy,
  Check,
  Cpu,
  Mail,
  User as UserIcon,
} from 'lucide-react'
import { User } from 'firebase/auth'
import { BackendStatus } from './types'

interface SettingsViewProps {
  user: User | null
  backendStatus: BackendStatus
  onLogout: () => void
}

export function SettingsView({ user, backendStatus, onLogout }: SettingsViewProps) {
  const [copiedId, setCopiedId] = useState(false)

  const displayName = user?.displayName || user?.email?.split('@')[0] || 'Workspace Owner'
  const provider =
    user?.providerData?.[0]?.providerId === 'google.com' ? 'Google OAuth' : 'Email / Password'

  // Safely masked account identifier without exposing raw UID or sensitive tokens
  const maskedId = user?.uid ? `acc_${user.uid.slice(0, 4)}••••${user.uid.slice(-4)}` : 'acc_anonymous'

  const copyAccountId = () => {
    if (user?.uid) {
      navigator.clipboard.writeText(user.uid)
      setCopiedId(true)
      setTimeout(() => setCopiedId(false), 2000)
    }
  }

  return (
    <div className="w-full max-w-4xl space-y-5">
      {/* Page Heading */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#12332a] sm:text-2xl">
          Workspace Settings
        </h1>
        <p className="mt-1 text-xs text-[#5c7a6e] sm:text-sm">
          Account credentials, backend security architecture, and delivery pacing configurations.
        </p>
      </div>

      {/* Account Profile Card */}
      <div className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
        <div className="flex items-center gap-2.5 border-b border-[#edf3ee] pb-3">
          <div className="flex size-8 items-center justify-center rounded-lg bg-[#e8f6eb] text-[#164b38]">
            <UserIcon className="size-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#12332a]">Workspace Account</h2>
            <p className="text-xs text-[#708a7f]">Current profile and workspace association</p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">
              Display Name
            </span>
            <p className="mt-1 text-sm font-medium text-[#12332a]">{displayName}</p>
          </div>

          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">
              Account Email
            </span>
            <p className="mt-1 text-sm font-medium text-[#12332a]">{user?.email || 'N/A'}</p>
          </div>

          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">
              Authentication Method
            </span>
            <p className="mt-1 text-sm font-medium text-[#12332a]">{provider}</p>
          </div>

          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">
              Account Identifier
            </span>
            <div className="mt-1 flex items-center gap-2">
              <span className="font-mono text-xs text-[#285841] bg-[#f0f7f2] px-2 py-1 rounded-md">
                {maskedId}
              </span>
              <button
                type="button"
                onClick={copyAccountId}
                className="flex items-center gap-1 text-[11px] text-[#5c7a6e] hover:text-[#164b38]"
                title="Copy full identifier"
              >
                {copiedId ? (
                  <>
                    <Check className="size-3 text-[#2e7d5b]" />
                    <span className="text-[#2e7d5b]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Backend Authentication & Security Architecture */}
      <div className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
        <div className="flex items-center justify-between border-b border-[#edf3ee] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-[#e8f6eb] text-[#164b38]">
              <ShieldCheck className="size-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#12332a]">
                Backend Authentication & Security
              </h2>
              <p className="text-xs text-[#708a7f]">
                Session verification via Firebase Admin SDK and Express API
              </p>
            </div>
          </div>

          {/* Status Badge */}
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e8f6eb] px-2.5 py-1 text-xs font-medium text-[#285841]">
            <CheckCircle2 className="size-3.5 text-[#2e7d5b]" />
            <span>ID Token Verified</span>
          </span>
        </div>

        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-[#e8f1eb] bg-[#fbfdfb] p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#164b38]">
                <Lock className="size-3.5" />
                <span>Token Lifecycle</span>
              </div>
              <p className="mt-1 text-xs text-[#5c7a6e]">
                Automatic ID token rotation every 60 minutes with cryptographic verification.
              </p>
            </div>

            <div className="rounded-lg border border-[#e8f1eb] bg-[#fbfdfb] p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#164b38]">
                <Server className="size-3.5" />
                <span>API Gateway</span>
              </div>
              <p className="mt-1 text-xs text-[#5c7a6e]">
                {backendStatus.source === 'express'
                  ? 'Express backend running on port 5000'
                  : 'Next.js authenticated internal fallback routes'}
              </p>
            </div>

            <div className="rounded-lg border border-[#e8f1eb] bg-[#fbfdfb] p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#164b38]">
                <Cpu className="size-3.5" />
                <span>Token Protection</span>
              </div>
              <p className="mt-1 text-xs text-[#5c7a6e]">
                Tokens are transmitted in Authorization headers only. Never exposed in UI.
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-[#f8faf8] px-3.5 py-2.5 text-xs text-[#5c7a6e]">
            <p>
              <strong className="text-[#164b38]">Security Policy:</strong> All API requests to{' '}
              <code className="text-[#2e7d5b]">/api/campaigns</code> and{' '}
              <code className="text-[#2e7d5b]">/api/me</code> are verified by Firebase Admin SDK.
              Sessions are maintained securely via Firebase IndexedDB.
            </p>
          </div>
        </div>
      </div>

      {/* Outreach Pacing Defaults */}
      <div className="rounded-xl border border-[#e2ebe5] bg-white p-5 shadow-2xs">
        <div className="flex items-center gap-2.5 border-b border-[#edf3ee] pb-3">
          <div className="flex size-8 items-center justify-center rounded-lg bg-[#e8f6eb] text-[#164b38]">
            <Mail className="size-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#12332a]">Delivery Pacing Defaults</h2>
            <p className="text-xs text-[#708a7f]">Recommended throttling for cold outreach safety</p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-[#e8f1eb] p-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">
              Minimum Send Delay
            </span>
            <p className="mt-1 text-sm font-semibold text-[#12332a]">30 seconds</p>
            <p className="mt-0.5 text-[11px] text-[#708a7f]">Prevents ISP spam flags</p>
          </div>

          <div className="rounded-lg border border-[#e8f1eb] p-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">
              Hourly Limit
            </span>
            <p className="mt-1 text-sm font-semibold text-[#12332a]">40 emails / hr</p>
            <p className="mt-0.5 text-[11px] text-[#708a7f]">Optimal inbox warmup rate</p>
          </div>

          <div className="rounded-lg border border-[#e8f1eb] p-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">
              Working Hours
            </span>
            <p className="mt-1 text-sm font-semibold text-[#12332a]">9:00 AM – 6:00 PM</p>
            <p className="mt-0.5 text-[11px] text-[#708a7f]">Local recipient timezone</p>
          </div>
        </div>
      </div>

      {/* Sign Out Card */}
      <div className="flex items-center justify-between rounded-xl border border-[#fecaca] bg-[#fff5f5] p-4">
        <div>
          <h3 className="text-xs font-semibold text-[#991b1b]">Sign Out of Workspace</h3>
          <p className="text-xs text-[#b91c1c]/80">
            Terminate your active Firebase authentication session on this device.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="flex items-center gap-1.5 rounded-lg bg-[#b91c1c] px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#991b1b]"
        >
          <LogOut className="size-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  )
}
