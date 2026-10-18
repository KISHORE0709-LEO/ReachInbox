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

const ACQUIRE_SLOT_LUA = `
local lastSend = redis.call('get', KEYS[1])
local inflight = redis.call('get', KEYS[2])
local now = tonumber(ARGV[1])
local delayMs = tonumber(ARGV[2])
local jobId = ARGV[3]

if inflight then
  return {0, delayMs}
end

if lastSend then
  local elapsed = now - tonumber(lastSend)
  if elapsed < delayMs then
    return {0, delayMs - elapsed}
  end
end

redis.call('set', KEYS[2], jobId, 'PX', 45000)
return {1, 0}
`

const RELEASE_SLOT_LUA = `
local now = ARGV[1]
local success = ARGV[2]

if success == '1' then
  redis.call('set', KEYS[1], now, 'EX', 86400)
end
redis.call('del', KEYS[2])
return 1
`

/**
 * Acquires a sender dispatch slot atomically via Redis Lua script:
 * 1. Mutual exclusion: ensures only ONE email at a time is in-flight for this sender across all workers.
 * 2. Minimum delay: guarantees at least `delaySeconds * 1000` ms have elapsed since the sender's previous email delivery finished.
 *
 * Returns { allowed: true, waitMs: 0 } or { allowed: false, waitMs: remainingMilliseconds }.
 */
export async function acquireSenderDispatchSlot(
  senderEmail: string,
  delaySeconds: number,
  jobId?: string
): Promise<{ allowed: boolean; waitMs: number }> {
  if (delaySeconds <= 0) return { allowed: true, waitMs: 0 }

  const normalizedSender = senderEmail.trim().toLowerCase()
  const lastSendKey = `lastsend:sender:${normalizedSender}`
  const inflightKey = `inflight:sender:${normalizedSender}`
  const now = Date.now()
  const delayMs = Math.max(0, delaySeconds * 1000)
  const effectiveJobId = jobId || `slot_${now}_${Math.random().toString(36).slice(2)}`

  const res = (await redis.eval(
    ACQUIRE_SLOT_LUA,
    2,
    lastSendKey,
    inflightKey,
    now.toString(),
    delayMs.toString(),
    effectiveJobId
  )) as [number, number]

  const allowed = res[0] === 1
  const waitMs = res[1]

  return { allowed, waitMs }
}

/**
 * Releases the sender dispatch slot after SMTP transmission finishes.
 * If success is true, atomically records the current timestamp as the last send time.
 * Releases the in-flight reservation lock.
 */
export async function releaseSenderDispatchSlot(
  senderEmail: string,
  success: boolean
): Promise<void> {
  const normalizedSender = senderEmail.trim().toLowerCase()
  const lastSendKey = `lastsend:sender:${normalizedSender}`
  const inflightKey = `inflight:sender:${normalizedSender}`
  const now = Date.now()

  await redis.eval(
    RELEASE_SLOT_LUA,
    2,
    lastSendKey,
    inflightKey,
    now.toString(),
    success ? '1' : '0'
  )
}

/**
 * Backward compatible alias for checkAndEnforceDelay
 */
export async function checkAndEnforceDelay(
  senderEmail: string,
  delaySeconds: number,
  jobId?: string
): Promise<{ allowed: boolean; waitMs: number }> {
  return acquireSenderDispatchSlot(senderEmail, delaySeconds, jobId)
}
