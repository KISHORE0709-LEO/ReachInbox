'use client'

import React, { useState, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  Inbox,
  Eye,
  EyeOff,
  Loader2,
  ShieldAlert,
  CheckCircle2,
  XCircle,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { getFriendlyErrorMessage } from '@/lib/firebase'
import { GoogleIcon } from '@/components/google-icon'
import { PublicOnlyRoute } from '@/components/auth-guard'

export default function SignupPage() {
  const router = useRouter()
  const { signUpWithEmail, signInWithGoogle } = useAuth()

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [touched, setTouched] = useState({
    fullName: false,
    email: false,
    password: false,
    confirmPassword: false,
  })

  // Password validation analysis
  const passwordCriteria = useMemo(() => {
    return {
      minLength: password.length >= 6,
      hasLetter: /[a-zA-Z]/.test(password),
      hasNumberOrSymbol: /[\d\W]/.test(password),
      strongLength: password.length >= 8,
    }
  }, [password])

  const passwordScore = useMemo(() => {
    if (!password) return 0
    let score = 0
    if (passwordCriteria.minLength) score += 1
    if (passwordCriteria.hasLetter) score += 1
    if (passwordCriteria.hasNumberOrSymbol) score += 1
    if (passwordCriteria.strongLength) score += 1
    return score
  }, [password, passwordCriteria])

  const passwordStrengthLabel = useMemo(() => {
    if (passwordScore === 0) return { label: 'Empty', color: 'bg-gray-200', text: 'text-gray-400' }
    if (passwordScore === 1) return { label: 'Weak', color: 'bg-red-400', text: 'text-red-500' }
    if (passwordScore === 2) return { label: 'Fair', color: 'bg-amber-400', text: 'text-amber-600' }
    if (passwordScore === 3) return { label: 'Good', color: 'bg-[#65a67e]', text: 'text-[#438064]' }
    return { label: 'Strong', color: 'bg-[#164b38]', text: 'text-[#164b38]' }
  }, [passwordScore])

  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const passwordsMatch = password.length > 0 && password === confirmPassword

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault()
    setTouched({
      fullName: true,
      email: true,
      password: true,
      confirmPassword: true,
    })
    setErrorMessage('')

    if (!fullName.trim()) {
      setErrorMessage('Please enter your full name.')
      return
    }

    if (!email.trim() || !isEmailValid) {
      setErrorMessage('Please provide a valid email address.')
      return
    }

    if (password.length < 6) {
      setErrorMessage('Password must be at least 6 characters long.')
      return
    }

    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please verify your passwords.')
      return
    }

    setLoading(true)
    try {
      await signUpWithEmail(email, password, fullName)
      router.push('/dashboard')
    } catch (err: unknown) {
      setErrorMessage(getFriendlyErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleSignUp = async () => {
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

        <div className="relative z-10 w-full max-w-[460px]">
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
                Create your account
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#6a8479]">
                Start scheduling thoughtful outreach campaigns in minutes.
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
                onClick={handleGoogleSignUp}
                disabled={googleLoading || loading}
                className="group relative flex w-full items-center justify-center gap-3 rounded-full border border-[#dbe9df] bg-white px-5 py-3.5 text-sm font-semibold text-[#1f4738] shadow-sm transition hover:border-[#b8d8c2] hover:bg-[#f6faf7] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {googleLoading ? (
                  <Loader2 className="size-4 animate-spin text-[#164b38]" />
                ) : (
                  <GoogleIcon className="size-4" />
                )}
                <span>{googleLoading ? 'Connecting to Google…' : 'Sign up with Google'}</span>
              </button>
            </div>

            {/* Divider */}
            <div className="relative my-7 flex items-center justify-center">
              <div className="w-full border-t border-[#e5eee7]" />
              <span className="absolute bg-white px-3 text-xs font-medium text-[#8ea499]">
                or sign up with email
              </span>
            </div>

            {/* Form */}
            <form onSubmit={handleSignUp} noValidate className="space-y-4">
              {/* Full Name */}
              <div>
                <label
                  htmlFor="fullName"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#438064]"
                >
                  Full name
                </label>
                <div className="mt-1.5">
                  <input
                    id="fullName"
                    name="fullName"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    onBlur={() => setTouched((prev) => ({ ...prev, fullName: true }))}
                    placeholder="Maya Lin"
                    className="w-full rounded-2xl border border-[#dbe9df] bg-[#fbfdfb] px-4 py-3 text-sm text-[#12332a] placeholder-[#9cb3a7] outline-none transition focus:border-[#438064] focus:bg-white focus:ring-4 focus:ring-[#b8f0cc]/40"
                  />
                </div>
              </div>

              {/* Email Address */}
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
                    Please enter a valid email address
                  </p>
                )}
              </div>

              {/* Password */}
              <div>
                <label
                  htmlFor="password"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#438064]"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
                    placeholder="Create a strong password"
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

                {/* Password Strength Indicator */}
                {password.length > 0 && (
                  <div className="mt-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#6d887d]">Strength:</span>
                      <span className={`font-semibold ${passwordStrengthLabel.text}`}>
                        {passwordStrengthLabel.label}
                      </span>
                    </div>

                    {/* Strength Bars */}
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((level) => (
                        <div
                          key={level}
                          className={`h-1.5 rounded-full transition-colors ${
                            passwordScore >= level ? passwordStrengthLabel.color : 'bg-gray-200'
                          }`}
                        />
                      ))}
                    </div>

                    <div className="pt-1 text-[11px] text-[#718c80]">
                      Use at least 6 characters with mixed letters and numbers.
                    </div>
                  </div>
                )}
              </div>

              {/* Confirm Password */}
              <div>
                <label
                  htmlFor="confirmPassword"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#438064]"
                >
                  Confirm password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    onBlur={() => setTouched((prev) => ({ ...prev, confirmPassword: true }))}
                    placeholder="Confirm your password"
                    className={`w-full rounded-2xl border bg-[#fbfdfb] px-4 py-3 pr-11 text-sm text-[#12332a] placeholder-[#9cb3a7] outline-none transition focus:border-[#438064] focus:bg-white focus:ring-4 focus:ring-[#b8f0cc]/40 ${
                      touched.confirmPassword && confirmPassword && !passwordsMatch
                        ? 'border-[#f0caca] bg-[#fffcfc]'
                        : 'border-[#dbe9df]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#88a294] transition hover:text-[#164b38]"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </div>

                {touched.confirmPassword && confirmPassword && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs">
                    {passwordsMatch ? (
                      <span className="flex items-center gap-1 text-[#285841]">
                        <CheckCircle2 className="size-3.5 text-[#4aaf75]" /> Passwords match
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-[#c25454]">
                        <XCircle className="size-3.5" /> Passwords do not match
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading || googleLoading || (confirmPassword.length > 0 && !passwordsMatch)}
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-[#164b38] px-5 py-3.5 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(22,75,56,0.2)] transition-all hover:-translate-y-0.5 hover:bg-[#205d46] hover:shadow-[0_12px_24px_rgba(22,75,56,0.25)] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
              >
                {loading && <Loader2 className="size-4 animate-spin" />}
                <span>{loading ? 'Creating account…' : 'Create ReachInbox Account'}</span>
              </button>
            </form>

            {/* Switch to Login */}
            <div className="mt-8 border-t border-[#edf3ee] pt-6 text-center text-xs text-[#708a7f]">
              Already have an account?{' '}
              <Link
                href="/login"
                className="font-semibold text-[#164b38] transition hover:underline"
              >
                Sign In
              </Link>
            </div>
          </div>

          {/* Privacy & Terms */}
          <p className="mt-6 text-center text-xs text-[#8aa096]">
            By creating an account, you agree to ReachInbox&apos;s privacy principles.
          </p>
        </div>
      </main>
    </PublicOnlyRoute>
  )
}
