'use client'

import React, { createContext, useContext, useEffect, useState } from 'react'
import {
  User,
  UserCredential,
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  signOut,
} from 'firebase/auth'
import { auth, googleProvider } from './firebase'

interface AuthContextType {
  user: User | null
  loading: boolean
  signInWithGoogle: () => Promise<UserCredential>
  signInWithEmail: (email: string, pass: string) => Promise<UserCredential>
  signUpWithEmail: (email: string, pass: string, fullName: string) => Promise<UserCredential>
  sendPasswordReset: (email: string) => Promise<void>
  logout: () => Promise<void>
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // onAuthStateChanged automatically restores session from indexedDB / localStorage
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser)
      setLoading(false)
    })

    return () => unsubscribe()
  }, [])

  const signInWithGoogle = async () => {
    return await signInWithPopup(auth, googleProvider)
  }

  const signInWithEmail = async (email: string, pass: string) => {
    return await signInWithEmailAndPassword(auth, email.trim(), pass)
  }

  const signUpWithEmail = async (email: string, pass: string, fullName: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), pass)
    if (fullName.trim() && cred.user) {
      await updateProfile(cred.user, {
        displayName: fullName.trim(),
      })
      // Sync local user state
      setUser({ ...cred.user, displayName: fullName.trim() } as User)
    }
    return cred
  }

  const sendPasswordReset = async (email: string) => {
    return await sendPasswordResetEmail(auth, email.trim())
  }

  const logout = async () => {
    await signOut(auth)
    setUser(null)
  }

  const getIdToken = async (forceRefresh = false) => {
    if (!auth.currentUser) return null
    return await auth.currentUser.getIdToken(forceRefresh)
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        logout,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
