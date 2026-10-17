import { NextRequest, NextResponse } from 'next/server'
import { verifyFirebaseIdToken } from '@/lib/firebase-admin'

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get('authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return NextResponse.json(
      { error: 'Unauthorized', message: 'Missing Authorization header with Bearer token' },
      { status: 401 }
    )
  }

  const token = authHeader.split('Bearer ')[1].trim()
  const decodedToken = await verifyFirebaseIdToken(token)

  if (!decodedToken) {
    return NextResponse.json(
      { error: 'Unauthorized', message: 'Invalid or expired Firebase ID token' },
      { status: 401 }
    )
  }

  return NextResponse.json({
    authenticated: true,
    message: 'Firebase token verified successfully by backend Firebase Admin SDK',
    user: {
      uid: decodedToken.uid,
      email: decodedToken.email,
      name: decodedToken.name || decodedToken.email?.split('@')[0],
      picture: decodedToken.picture || null,
      authTime: decodedToken.auth_time,
      signInProvider: decodedToken.firebase?.sign_in_provider,
    },
  })
}
