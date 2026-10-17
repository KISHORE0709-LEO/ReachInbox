'use client'

import React, { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth-context'
import { Inbox, Loader2 } from 'lucide-react'

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login')
    }
  }, [user, loading, router])

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#f8faf8] px-4">
        <div className="flex flex-col items-center text-center">
          <div className="relative flex size-14 items-center justify-center rounded-2xl bg-[#b8f0cc] text-[#164b38] shadow-[0_8px_24px_rgba(22,75,56,0.15)] animate-pulse">
            <Inbox className="size-7" />
          </div>
          <div className="mt-5 flex items-center gap-2 text-sm font-medium text-[#5c7a6e]">
            <Loader2 className="size-4 animate-spin text-[#164b38]" />
            Loading your workspace…
          </div>
        </div>
      </div>
    )
  }

  if (!user) {
    return null
  }

  return <>{children}</>
}

export function PublicOnlyRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading && user) {
      router.replace('/dashboard')
    }
  }, [user, loading, router])

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#f8faf8]">
        <div className="flex size-12 items-center justify-center rounded-2xl bg-[#b8f0cc] text-[#164b38] animate-pulse">
          <Inbox className="size-6" />
        </div>
      </div>
    )
  }

  if (user) {
    return null
  }

  return <>{children}</>
}
