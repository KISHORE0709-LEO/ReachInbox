import Redis from 'ioredis'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })
dotenv.config()

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379'

export const redis = new Redis(REDIS_URL, {
  maxRetriesPerRequest: null, // Required by BullMQ
  enableReadyCheck: false,
  retryStrategy(times) {
    const delay = Math.min(times * 500, 3000)
    return delay
  },
})

redis.on('connect', () => {
  console.log(`[Redis] Connected to Redis at ${REDIS_URL.replace(/:[^:@]+@/, ':***@')}`)
})

redis.on('error', (err) => {
  console.error('[Redis] Connection error:', err.message)
})

/**
 * Checks and increments the hourly sending counter for a sender email.
 * Returns { allowed: boolean, currentCount: number, limit: number, resetInSeconds: number }
 */
export async function checkAndIncrementHourlyLimit(
  senderEmail: string,
  limit: number
): Promise<{ allowed: boolean; currentCount: number; limit: number; resetInSeconds: number }> {
  const normalizedSender = senderEmail.trim().toLowerCase()
  const currentHourTimestamp = Math.floor(Date.now() / (60 * 60 * 1000))
  const key = `ratelimit:sender:${normalizedSender}:${currentHourTimestamp}`

  // Atomic INCR + EXPIRE via Redis pipeline
  const pipeline = redis.pipeline()
  pipeline.incr(key)
  pipeline.ttl(key)
  const results = await pipeline.exec()

  const currentCount = (results?.[0]?.[1] as number) || 1
  let ttl = (results?.[1]?.[1] as number) || -1

  if (ttl === -1) {
    // Set 1-hour expiry (3600 seconds)
    await redis.expire(key, 3600)
    ttl = 3600
  }

  const allowed = currentCount <= limit
  return {
    allowed,
    currentCount,
    limit,
    resetInSeconds: Math.max(ttl, 60),
  }
}

/**
 * Checks if the minimum delay between emails has passed for a given sender.
 * If not, returns { allowed: false, waitMs: remainingTime }.
 * If allowed, updates the timestamp and returns { allowed: true, waitMs: 0 }.
 */
export async function checkAndEnforceDelay(
  senderEmail: string,
  delaySeconds: number
): Promise<{ allowed: boolean; waitMs: number }> {
  if (delaySeconds <= 0) return { allowed: true, waitMs: 0 }

  const normalizedSender = senderEmail.trim().toLowerCase()
  const key = `lastsend:sender:${normalizedSender}`
  const now = Date.now()

  const lastSendStr = await redis.get(key)
  if (lastSendStr) {
    const lastSendTime = parseInt(lastSendStr, 10)
    const elapsed = now - lastSendTime
    const requiredMs = delaySeconds * 1000

    if (elapsed < requiredMs) {
      return { allowed: false, waitMs: requiredMs - elapsed }
    }
  }

  // Update last send time with a 24-hour TTL
  await redis.set(key, now.toString(), 'EX', 86400)
  return { allowed: true, waitMs: 0 }
}
