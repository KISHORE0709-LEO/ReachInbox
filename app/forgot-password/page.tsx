'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Inbox, Loader2, ShieldAlert, CheckCircle2, Mail } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { getFriendlyErrorMessage } from '@/lib/firebase'
import { PublicOnlyRoute } from '@/components/auth-guard'

export default function ForgotPasswordPage() {
  const { sendPasswordReset } = useAuth()

  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [success, setSuccess] = useState(false)
  const [submittedEmail, setSubmittedEmail] = useState('')
  const [touched, setTouched] = useState(false)

  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault()
    setTouched(true)
    setErrorMessage('')

    if (!email.trim()) {
      setErrorMessage('Please enter your email address.')
      return
    }

    if (!isEmailValid) {
      setErrorMessage('Please enter a valid email address.')
      return
    }

    setLoading(true)
    try {
      await sendPasswordReset(email)
      setSubmittedEmail(email.trim())
      setSuccess(true)
    } catch (err: unknown) {
      setErrorMessage(getFriendlyErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <PublicOnlyRoute>
      <main className="relative flex min-h-screen items-center justify-center bg-[#f8faf8] px-4 py-12 text-[#12332a] sm:px-6">
        {/* Soft emerald ambient glow */}
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-96 bg-[radial-gradient(circle_at_50%_0%,rgba(182,235,207,0.38),transparent_65%)]" />

        <div className="relative z-10 w-full max-w-[440px]">
          {/* Card Container */}
          <div className="rounded-[28px] border border-[#dbe9df] bg-white p-7 shadow-[0_24px_70px_rgba(28,77,56,0.08)] sm:p-9">
            {/* Top Navigation */}
            <div className="flex items-center justify-between">
              <Link
                href="/login"
                className="group inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#6a8479] transition hover:text-[#164b38]"
              >
                <ArrowLeft className="size-3.5 transition-transform group-hover:-translate-x-0.5" />
                Back to Sign in
              </Link>

              <div className="flex items-center gap-1.5 rounded-full bg-[#f0f8f2] px-2.5 py-1 text-[11px] font-semibold text-[#285841]">
                <span className="size-1.5 rounded-full bg-[#4aaf75]" />
                ReachInbox
              </div>
            </div>

            {/* Branding Header */}
            <div className="mt-8">
              <div className="flex size-12 items-center justify-center rounded-2xl bg-[#b8f0cc] text-[#164b38] shadow-[0_8px_20px_rgba(22,75,56,0.12)]">
                <Inbox className="size-6" />
              </div>
              <h1 className="mt-6 text-2xl font-bold tracking-[-0.035em] text-[#12372b] sm:text-3xl">
                Reset your password
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#6a8479]">
                Enter your account email and we&apos;ll send you a genuine password reset link via
                Firebase.
              </p>
            </div>

            {/* Success State */}
            {success ? (
              <div className="mt-7 space-y-6">
                <div className="rounded-2xl border border-[#cde8d5] bg-[#f2faf4] p-5">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-[#3c9a65]" />
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-[#1c4b38]">
                        Password reset link sent!
                      </p>
                      <p className="text-xs leading-relaxed text-[#547366]">
                        We dispatched a reset email to{' '}
                        <strong className="text-[#12332a]">{submittedEmail}</strong>. Please check
                        your inbox (and spam folder) to reset your password.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSuccess(false)
                      setEmail('')
                      setTouched(false)
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-full border border-[#dbe9df] bg-white py-3 text-xs font-semibold text-[#164b38] transition hover:bg-[#f3f9f4]"
                  >
                    <Mail className="size-3.5" /> Send to another email address
                  </button>

                  <Link
                    href="/login"
                    className="flex w-full items-center justify-center rounded-full bg-[#164b38] py-3 text-sm font-semibold text-white transition hover:bg-[#205d46]"
                  >
                    Return to Sign In
                  </Link>
                </div>
              </div>
            ) : (
              /* Request Reset Form */
              <form onSubmit={handleReset} noValidate className="mt-7 space-y-5">
                {/* Error Banner */}
                {errorMessage && (
                  <div
                    role="alert"
                    aria-live="polite"
                    className="flex items-start gap-3 rounded-2xl border border-[#f0caca] bg-[#fff5f5] p-4 text-xs font-medium leading-5 text-[#9a4d4d]"
                  >
                    <ShieldAlert className="mt-0.5 size-4 shrink-0 text-[#c25454]" />
                    <div className="flex-1">{errorMessage}</div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="email"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#438064]"
                  >
                    Account email address
                  </label>
                  <div className="mt-1.5">
                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      onBlur={() => setTouched(true)}
                      placeholder="name@company.com"
                      className={`w-full rounded-2xl border bg-[#fbfdfb] px-4 py-3 text-sm text-[#12332a] placeholder-[#9cb3a7] outline-none transition focus:border-[#438064] focus:bg-white focus:ring-4 focus:ring-[#b8f0cc]/40 ${
                        touched && email && !isEmailValid
                          ? 'border-[#f0caca] bg-[#fffcfc]'
                          : 'border-[#dbe9df]'
                      }`}
                    />
                  </div>
                  {touched && email && !isEmailValid && (
                    <p className="mt-1.5 text-xs text-[#c25454]">
                      Please enter a valid email address
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-[#164b38] px-5 py-3.5 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(22,75,56,0.2)] transition-all hover:-translate-y-0.5 hover:bg-[#205d46] hover:shadow-[0_12px_24px_rgba(22,75,56,0.25)] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
                >
                  {loading && <Loader2 className="size-4 animate-spin" />}
                  <span>{loading ? 'Sending reset link…' : 'Send password reset link'}</span>
                </button>

                <div className="border-t border-[#edf3ee] pt-5 text-center text-xs text-[#708a7f]">
                  Remembered your password?{' '}
                  <Link
                    href="/login"
                    className="font-semibold text-[#164b38] transition hover:underline"
                  >
                    Sign in here
                  </Link>
                </div>
              </form>
            )}
          </div>

          <p className="mt-6 text-center text-xs text-[#8aa096]">
            Password reset emails are delivered securely via Firebase Authentication.
          </p>
        </div>
      </main>
    </PublicOnlyRoute>
  )
}
