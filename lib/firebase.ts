import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, Auth } from 'firebase/auth'

export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'AIzaSyC-oP9mVQwh7RlBar0VMAwykHmN40B7GQ4',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || 'reachinbox-c4fac.firebaseapp.com',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'reachinbox-c4fac',
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || 'reachinbox-c4fac.firebasestorage.app',
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '566242044686',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '1:566242044686:web:fed065ed64bac6f837455f',
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || 'G-EQPYB38XWW',
}

// Initialize Firebase App as singleton
export const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig)

// Initialize Firebase Auth
export const auth: Auth = getAuth(app)

// Google Auth Provider configured for ReachInbox
export const googleProvider = new GoogleAuthProvider()
googleProvider.setCustomParameters({
  prompt: 'select_account',
})

/**
 * Translates Firebase Auth error codes into friendly, actionable user messages
 */
export function getFriendlyErrorMessage(error: unknown): string {
  if (!error) return 'An unexpected error occurred. Please try again.'

  const errObj = error as { code?: string; message?: string }
  const code = errObj.code || ''

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Invalid email or password. Please verify your credentials and try again.'
    case 'auth/user-not-found':
      return 'No account was found with this email. Please check the spelling or sign up.'
    case 'auth/email-already-in-use':
      return 'An account already exists with this email address. Please sign in instead.'
    case 'auth/weak-password':
      return 'Password is too weak. Please use at least 6 characters including numbers or symbols.'
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing. Please try again.'
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups for localhost.'
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase. Please add "localhost" to Authorized Domains in your Firebase Console (Authentication > Settings).'
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not enabled in Firebase Console. Please enable Email/Password and Google sign-in in Firebase Authentication > Sign-in method.'
    case 'auth/too-many-requests':
      return 'Access to this account has been temporarily disabled due to many failed login attempts. Please try again later or reset your password.'
    case 'auth/network-request-failed':
      return 'Network connection issue. Please check your internet connection and try again.'
    case 'auth/invalid-email':
      return 'Please enter a valid email address.'
    case 'auth/internal-error':
      return 'Firebase encountered an internal error. Please try again in a few moments.'
    case 'auth/cancelled-popup-request':
      return 'Only one popup request is allowed at a time.'
    default:
      return errObj.message || 'Authentication failed. Please try again.'
  }
}
