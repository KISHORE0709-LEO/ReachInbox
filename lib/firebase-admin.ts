import { initializeApp, getApps, cert, App } from 'firebase-admin/app'
import { getAuth, DecodedIdToken, Auth } from 'firebase-admin/auth'

const apps = getApps()
let adminApp: App

const projectId =
  process.env.FIREBASE_PROJECT_ID ||
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
  'reachinbox-c4fac'

if (!apps.length) {
  if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
    adminApp = initializeApp({
      credential: cert({
        projectId,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      }),
      projectId,
    })
  } else {
    // When service account certs are not provided, initialize with projectId.
    // Firebase Admin can verify public ID tokens using Google's public key infrastructure.
    adminApp = initializeApp({
      projectId,
    })
  }
} else {
  adminApp = apps[0]
}

export const adminAuth: Auth = getAuth(adminApp)

export async function verifyFirebaseIdToken(token: string): Promise<DecodedIdToken | null> {
  try {
    const decoded = await adminAuth.verifyIdToken(token)
    return decoded
  } catch (error) {
    console.error('Firebase Admin verifyIdToken error:', error)
    return null
  }
}

export type { DecodedIdToken }
