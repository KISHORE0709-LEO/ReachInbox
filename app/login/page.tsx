'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Inbox, Eye, EyeOff, Loader2, ShieldAlert } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { getFriendlyErrorMessage } from '@/lib/firebase'
import { GoogleIcon } from '@/components/google-icon'
import { PublicOnlyRoute } from '@/components/auth-guard'

export default function LoginPage() {
  const router = useRouter()
  const { signInWithGoogle, signInWithEmail } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [touched, setTouched] = useState({ email: false, password: false })

  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const isPasswordValid = password.length >= 6

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    setTouched({ email: true, password: true })
    setErrorMessage('')

    if (!email.trim()) {
      setErrorMessage('Please enter your email address.')
      return
    }

    if (!isEmailValid) {
      setErrorMessage('Please enter a valid email address.')
      return
    }

    if (!password) {
      setErrorMessage('Please enter your password.')
      return
    }

    setLoading(true)
    try {
      await signInWithEmail(email, password)
      router.push('/dashboard')
    } catch (err: unknown) {
      setErrorMessage(getFriendlyErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setErrorMessage('')
    setGoogleLoading(true)
    try {
      await signInWithGoogle()
      router.push('/dashboard')
    } catch (err: unknown) {
      setErrorMessage(getFriendlyErrorMessage(err))
    } finally {
      setGoogleLoading(false)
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
                href="/"
                className="group inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#6a8479] transition hover:text-[#164b38]"
              >
                <ArrowLeft className="size-3.5 transition-transform group-hover:-translate-x-0.5" />
                Back to Home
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
                Welcome back
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#6a8479]">
                Sign in to schedule thoughtful outreach and keep every send in view.
              </p>
            </div>

            {/* Error Banner */}
            {errorMessage && (
              <div
                role="alert"
                aria-live="polite"
                className="mt-6 flex items-start gap-3 rounded-2xl border border-[#f0caca] bg-[#fff5f5] p-4 text-xs font-medium leading-5 text-[#9a4d4d]"
              >
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-[#c25454]" />
                <div className="flex-1">{errorMessage}</div>
              </div>
            )}

            {/* Continue with Google */}
            <div className="mt-7">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={googleLoading || loading}
                className="group relative flex w-full items-center justify-center gap-3 rounded-full border border-[#dbe9df] bg-white px-5 py-3.5 text-sm font-semibold text-[#1f4738] shadow-sm transition hover:border-[#b8d8c2] hover:bg-[#f6faf7] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {googleLoading ? (
                  <Loader2 className="size-4 animate-spin text-[#164b38]" />
                ) : (
                  <GoogleIcon className="size-4" />
                )}
                <span>{googleLoading ? 'Connecting to Google…' : 'Continue with Google'}</span>
              </button>
            </div>

            {/* Divider */}
            <div className="relative my-7 flex items-center justify-center">
              <div className="w-full border-t border-[#e5eee7]" />
              <span className="absolute bg-white px-3 text-xs font-medium text-[#8ea499]">
                or continue with email
              </span>
            </div>

            {/* Email/Password Form */}
            <form onSubmit={handleEmailSignIn} noValidate className="space-y-4">
              {/* Email Field */}
              <div>
                <label
                  htmlFor="email"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#438064]"
                >
                  Email address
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
                    onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
                    placeholder="name@company.com"
                    className={`w-full rounded-2xl border bg-[#fbfdfb] px-4 py-3 text-sm text-[#12332a] placeholder-[#9cb3a7] outline-none transition focus:border-[#438064] focus:bg-white focus:ring-4 focus:ring-[#b8f0cc]/40 ${
                      touched.email && email && !isEmailValid
                        ? 'border-[#f0caca] bg-[#fffcfc]'
                        : 'border-[#dbe9df]'
                    }`}
                  />
                </div>
                {touched.email && email && !isEmailValid && (
                  <p className="mt-1.5 text-xs text-[#c25454]">
                    Please enter a valid email address (e.g. name@domain.com)
                  </p>
                )}
              </div>

              {/* Password Field */}
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="password"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#438064]"
                  >
                    Password
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-semibold text-[#285841] transition hover:text-[#164b38] hover:underline"
                  >
                    Forgot Password?
                  </Link>
                </div>
                <div className="relative mt-1.5">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
                    placeholder="••••••••"
                    className="w-full rounded-2xl border border-[#dbe9df] bg-[#fbfdfb] px-4 py-3 pr-11 text-sm text-[#12332a] placeholder-[#9cb3a7] outline-none transition focus:border-[#438064] focus:bg-white focus:ring-4 focus:ring-[#b8f0cc]/40"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#88a294] transition hover:text-[#164b38]"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading || googleLoading}
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-[#164b38] px-5 py-3.5 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(22,75,56,0.2)] transition-all hover:-translate-y-0.5 hover:bg-[#205d46] hover:shadow-[0_12px_24px_rgba(22,75,56,0.25)] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
              >
                {loading && <Loader2 className="size-4 animate-spin" />}
                <span>{loading ? 'Signing in…' : 'Sign in to ReachInbox'}</span>
              </button>
            </form>

            {/* Switch to Signup */}
            <div className="mt-8 border-t border-[#edf3ee] pt-6 text-center text-xs text-[#708a7f]">
              Don&apos;t have an account yet?{' '}
              <Link
                href="/signup"
                className="font-semibold text-[#164b38] transition hover:underline"
              >
                Create Account
              </Link>
            </div>
          </div>

          {/* Privacy & Security note */}
          <p className="mt-6 text-center text-xs text-[#8aa096]">
            Secure session encrypted and authenticated via Firebase.
          </p>
        </div>
      </main>
    </PublicOnlyRoute>
  )
}
