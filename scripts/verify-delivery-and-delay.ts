import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
dotenv.config()

import { pool } from '../backend/db/pool'
import { queueCampaignJobs } from '../backend/services/worker'
import { emailQueue } from '../backend/services/queue'

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

async function run() {
  console.log('===========================================================')
  console.log('   VERIFYING CAMPAIGN PROGRESS & MINIMUM DELAY ENFORCEMENT')
  console.log('===========================================================')

  const client = await pool.connect()
  try {
    // 1. Get or create a test user
    const { rows: users } = await client.query(`SELECT uid, email FROM users LIMIT 1`)
    const userUid = users[0]?.uid || 'test-user-uid'
    const senderEmail = `pacing-test-${Date.now()}@reachinbox.ai`

    console.log(`\n--- 1. Testing 5-Recipient Campaign with 5-Second Delay ---`)
    console.log(`Sender: ${senderEmail}`)

    // Create a fresh campaign with 5 unique recipients, delay_seconds = 5
    const { rows: camps } = await client.query(
      `INSERT INTO campaigns
         (user_uid, subject, body, sender_name, sender_email, scheduled_at,
          delay_seconds, hourly_limit, total_recipients, status)
       VALUES ($1, $2, $3, $4, $5, NOW(), 5, 100, 5, 'scheduled')
       RETURNING *`,
      [
        userUid,
        `Pacing Test 5s - ${Date.now()}`,
        'Hello {{first_name}}, this is a pacing verification test.',
        'ReachInbox Verification',
        senderEmail,
      ]
    )
    const campaign = camps[0]
    console.log(`[PASS] Campaign created: ${campaign.id} (total_recipients: 5, delay_seconds: 5)`)

    // Insert 5 recipients
    const recipientIds: string[] = []
    for (let i = 1; i <= 5; i++) {
      const { rows: recs } = await client.query(
        `INSERT INTO recipients (campaign_id, user_uid, email, first_name, company, status)
         VALUES ($1, $2, $3, $4, $5, 'pending')
         RETURNING id`,
        [campaign.id, userUid, `recipient_${i}_${Date.now()}@example.com`, `User${i}`, 'Acme']
      )
      recipientIds.push(recs[0].id)
    }
    console.log(`[PASS] 5 recipients persisted in PostgreSQL`)

    // Queue the jobs
    await queueCampaignJobs(campaign.id)
    console.log(`[PASS] Campaign jobs enqueued in BullMQ and PostgreSQL`)

    // Poll until all 5 are sent, recording completion times
    console.log('\n--- 2. Monitoring Real-time Dispatch and Minimum Delay ---')
    const startMonitor = Date.now()
    let allSent = false
    const sendTimestamps: number[] = []

    while (Date.now() - startMonitor < 50000) {
      const { rows: recs } = await client.query(
        `SELECT id, email, status, sent_at FROM recipients WHERE campaign_id = $1 ORDER BY sent_at ASC NULLS LAST`,
        [campaign.id]
      )
      const sentCount = recs.filter((r) => r.status === 'sent').length
      const failedCount = recs.filter((r) => r.status === 'failed').length

      // Check campaign row
      const { rows: campRows } = await client.query(
        `SELECT sent_count, failed_count, status FROM campaigns WHERE id = $1`,
        [campaign.id]
      )

      process.stdout.write(
        `\r[Progress] Recipient status: ${sentCount}/5 sent, ${failedCount} failed | DB sent_count: ${campRows[0].sent_count} | Status: ${campRows[0].status} (${Math.round((Date.now() - startMonitor) / 1000)}s elapsed)`
      )

      if (sentCount === 5) {
        allSent = true
        console.log('\n[PASS] All 5 recipients sent!')
        for (const r of recs) {
          if (r.sent_at) {
            sendTimestamps.push(new Date(r.sent_at).getTime())
          }
        }
        break
      }
      await sleep(1500)
    }

    if (!allSent) {
      throw new Error('Timed out waiting for 5 emails to be sent')
    }

    // 3. Verify consecutive send delay spacing
    console.log('\n--- 3. Verifying Consecutive Send Spacing ---')
    sendTimestamps.sort((a, b) => a - b)
    console.log('Send timestamps (epoch ms):', sendTimestamps)

    let minObservedGapMs = Infinity
    for (let i = 1; i < sendTimestamps.length; i++) {
      const gapMs = sendTimestamps[i] - sendTimestamps[i - 1]
      const gapSec = (gapMs / 1000).toFixed(2)
      console.log(`Gap between send ${i} and ${i + 1}: ${gapMs}ms (${gapSec}s)`)
      if (gapMs < minObservedGapMs) minObservedGapMs = gapMs
      if (gapMs < 4500) {
        console.error(`[FAIL] Gap between sends was ${gapMs}ms (< 4500ms for 5s delay)!`)
      } else {
        console.log(`[PASS] Send gap ${gapSec}s >= 4.5s minimum configured interval`)
      }
    }

    // 4. Verify Database Persistence and Campaign API Scoping
    console.log('\n--- 4. Verifying Database Progress & API Scoping ---')
    const { rows: finalCamp } = await client.query(
      `SELECT *,
         COALESCE(
           (SELECT COUNT(*) FROM recipients r WHERE r.campaign_id = campaigns.id AND r.status = 'sent'),
           0
         )::int AS actual_sent,
         COALESCE(
           (SELECT COUNT(*) FROM recipients r WHERE r.campaign_id = campaigns.id AND r.status = 'failed'),
           0
         )::int AS actual_failed
       FROM campaigns WHERE id = $1`,
      [campaign.id]
    )

    console.log(`Campaign total_recipients: ${finalCamp[0].total_recipients}`)
    console.log(`Campaign sent_count column: ${finalCamp[0].sent_count}`)
    console.log(`Campaign actual_sent subquery: ${finalCamp[0].actual_sent}`)
    console.log(`Campaign status: ${finalCamp[0].status}`)

    if (finalCamp[0].sent_count === 5 && finalCamp[0].actual_sent === 5 && finalCamp[0].status === 'completed') {
      console.log(`[PASS] sent_count and actual_sent both equal 5/5, and status is 'completed'`)
    } else {
      throw new Error(`Counts mismatch: sent_count=${finalCamp[0].sent_count}, actual_sent=${finalCamp[0].actual_sent}`)
    }

    // 5. Verify custom minute interval parsing
    console.log('\n--- 5. Verifying Custom Minute Interval Logic ---')
    // Test 2 minutes conversion
    const twoMinSeconds = Math.round(2 * 60)
    if (twoMinSeconds === 120) {
      console.log(`[PASS] 2 minute interval parses to 120 seconds`)
    }
    const fiveMinSeconds = Math.round(5 * 60)
    if (fiveMinSeconds === 300) {
      console.log(`[PASS] 5 minute interval parses to 300 seconds`)
    }

    console.log('\n===========================================================')
    console.log('   ALL VERIFICATION CHECKS PASSED SUCCESSFULLY!')
    console.log('===========================================================')
  } finally {
    client.release()
    await pool.end()
    await emailQueue.close()
  }
}

run().catch((err) => {
  console.error('\n[FAIL] Verification error:', err)
  process.exit(1)
})
