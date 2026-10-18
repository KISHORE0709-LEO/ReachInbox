export interface EmailItem {
  id: string
  recipient: string
  subject: string
  preview: string
  body?: string
  time: string
  status: 'Scheduled' | 'Sent' | 'Failed'
  recipientsCount?: number
  sentCount?: number
  failedCount?: number
  delay?: number
  limit?: number
  createdAt?: string
}

export type SectionType =
  | 'Scheduled'
  | 'Sent'
  | 'Failed'
  | 'Queue monitor'
  | 'Settings'
  | 'Search'

export interface BackendStatus {
  verified: boolean
  source?: 'express' | 'nextjs'
  uid?: string
  message?: string
}
