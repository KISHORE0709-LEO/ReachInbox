'use client'

import { useState } from 'react'
import { ArrowLeft, Inbox, Loader2, ShieldAlert } from 'lucide-react'
import Link from 'next/link'

export default function LoginPage() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function signIn() {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/auth/google', { redirect: 'manual' })
      if (response.status === 503) {
        setError('Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the backend, then try again.')
        return
      }
      if (!response.ok) throw new Error('Unable to start Google sign-in.')
      window.location.assign(response.url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Google sign-in.')
    } finally {
      setLoading(false)
    }
  }

  return <main className="flex min-h-screen items-center justify-center bg-[#f8faf8] px-5 text-[#12332a]">
    <div className="w-full max-w-md rounded-[28px] border border-[#dbe9df] bg-white p-8 shadow-[0_24px_70px_rgba(28,77,56,0.1)] sm:p-10">
      <Link href="/" className="inline-flex items-center gap-2 text-sm text-[#6a8479] hover:text-[#164b38]"><ArrowLeft className="size-4" /> Back home</Link>
      <div className="mt-10 flex size-12 items-center justify-center rounded-2xl bg-[#b8f0cc] text-[#164b38]"><Inbox className="size-6" /></div>
      <h1 className="mt-6 text-3xl font-semibold tracking-[-0.04em]">Welcome to ReachInbox</h1>
      <p className="mt-3 text-sm leading-6 text-[#6a8479]">Sign in to schedule thoughtful outreach and keep every send in view.</p>
      {error && <div role="alert" className="mt-6 flex gap-3 rounded-2xl border border-[#f0caca] bg-[#fff5f5] p-4 text-sm leading-5 text-[#9a4d4d]"><ShieldAlert className="mt-0.5 size-4 shrink-0" />{error}</div>}
      <button onClick={signIn} disabled={loading} className="mt-8 flex w-full items-center justify-center gap-3 rounded-full bg-[#164b38] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#205d46] disabled:cursor-not-allowed disabled:opacity-70">{loading ? <Loader2 className="size-4 animate-spin" /> : <span className="text-base font-bold">G</span>}{loading ? 'Connecting to Google…' : 'Continue with Google'}</button>
      <p className="mt-6 text-center text-xs leading-5 text-[#8aa096]">Your account and campaigns are protected by your backend session.</p>
    </div>
  </main>
}
