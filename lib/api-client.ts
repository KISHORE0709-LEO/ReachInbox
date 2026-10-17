import { User } from 'firebase/auth'

const EXPRESS_API_URL = process.env.NEXT_PUBLIC_EXPRESS_API_URL || 'http://localhost:5000'

/**
 * Helper to get fresh Firebase ID token from user
 */
export async function getIdToken(user: User | null, forceRefresh = false): Promise<string | null> {
  if (!user) return null
  try {
    return await user.getIdToken(forceRefresh)
  } catch (error) {
    console.error('Failed to get Firebase ID token:', error)
    return null
  }
}

/**
 * Makes an authenticated request to the Express backend or fallback Next.js API
 */
export async function fetchWithAuth(
  endpoint: string,
  options: RequestInit = {},
  user: User | null
): Promise<{ ok: boolean; status: number; data: any; source: 'express' | 'nextjs' }> {
  const token = await getIdToken(user)

  const headers = new Headers(options.headers || {})
  headers.set('Content-Type', 'application/json')
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  // First try the Express backend
  try {
    const expressUrl = `${EXPRESS_API_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`
    const res = await fetch(expressUrl, {
      ...options,
      headers,
    })
    const data = await res.json().catch(() => null)
    return { ok: res.ok, status: res.status, data, source: 'express' }
  } catch (expressError) {
    // If Express backend is not running, fall back to Next.js internal API
    try {
      const fallbackUrl = `/api/backend${endpoint.startsWith('/') ? endpoint.replace(/^\/api/, '') : `/${endpoint}`}`
      const res = await fetch(fallbackUrl, {
        ...options,
        headers,
      })
      const data = await res.json().catch(() => null)
      return { ok: res.ok, status: res.status, data, source: 'nextjs' }
    } catch (fallbackError) {
      return {
        ok: false,
        status: 503,
        data: { error: 'Backend unreachable', details: String(expressError) },
        source: 'express',
      }
    }
  }
}
