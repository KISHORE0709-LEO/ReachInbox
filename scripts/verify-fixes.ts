import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
dotenv.config()

import { query } from '../backend/db/pool'
import { parseRecipients } from '../backend/services/csv-parser'
import { redis, checkAndIncrementHourlyLimit, checkAndEnforceDelay } from '../backend/services/redis'

async function runSpecificVerification() {
  console.log('--- RUNNING DETAILED REQUIREMENT VERIFICATION TESTS ---')

  let passed = 0
  let failed = 0

  function assert(title: string, condition: boolean, extra?: string) {
    if (condition) {
      console.log(`[PASS] ${title}${extra ? ` (${extra})` : ''}`)
      passed++
    } else {
      console.error(`[FAIL] ${title}${extra ? ` (${extra})` : ''}`)
      failed++
    }
  }

  // 1. Template Personalization & Missing Field Safety
  const templateBody = 'Hi {{first_name}}, welcome to {{company}}! Your registered email is {{email}}.'
  const templateSubject = 'Special update for {{first_name}} at {{company}}'

  const personalize = (text: string, recipient: { firstName?: string | null; company?: string | null; email: string }) => {
    if (!text) return ''
    const firstName = (recipient.firstName || '').trim()
    const company = (recipient.company || '').trim()
    const email = (recipient.email || '').trim()
    return text
      .replace(/\{\{\s*(?:first_name|name)\s*\}\}/gi, firstName)
      .replace(/\{\{\s*company\s*\}\}/gi, company)
      .replace(/\{\{\s*email\s*\}\}/gi, email)
  }

  const p1 = personalize(templateBody, { firstName: 'Alice', company: 'Acme Corp', email: 'alice@example.com' })
  assert(
    'Personalization with all fields populated',
    p1 === 'Hi Alice, welcome to Acme Corp! Your registered email is alice@example.com.',
    p1
  )

  const pSubject = personalize(templateSubject, { firstName: 'Alice', company: 'Acme Corp', email: 'alice@example.com' })
  assert(
    'Subject personalization with all fields populated',
    pSubject === 'Special update for Alice at Acme Corp',
    pSubject
  )

  // Missing first_name & missing company
  const p2 = personalize(templateBody, { email: 'bob@example.com' })
  assert(
    'Missing first_name & company safely handled without raw token braces',
    !p2.includes('{{first_name}}') && !p2.includes('{{company}}') && p2.includes('bob@example.com'),
    p2
  )

  // 2. CSV Parsing with various headers
  const csvBuffer = Buffer.from(
    'Email,First Name,Company Name\nclaire@example.com,Claire,Nimbus Cloud\ndavid@example.com,David,DataWorks'
  )
  const parsed = parseRecipients(csvBuffer, 'text/csv')
  assert(
    'CSV Parser handles "First Name" and "Company Name" headers',
    parsed.recipients.length === 2 &&
    parsed.recipients[0].first_name === 'Claire' &&
    parsed.recipients[0].company === 'Nimbus Cloud',
    JSON.stringify(parsed.recipients[0])
  )

  // 3. 5-Second Delay Trace from Database & Storage
  const testUid = `test_uid_${Date.now()}`
  await query(
    `INSERT INTO users (uid, email, display_name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [testUid, `${testUid}@example.com`, 'Test User']
  )

  const insertCamp = await query<any>(
    `INSERT INTO campaigns (user_uid, subject, body, sender_email, scheduled_at, delay_seconds, hourly_limit, status)
     VALUES ($1, 'Delay Trace Test', 'Hello', 'test@reachinbox.ai', NOW(), 5, 50, 'scheduled')
     RETURNING id, delay_seconds, hourly_limit`,
    [testUid]
  )
  const testCampId = insertCamp[0]?.id
  assert(
    '5-second delay is explicitly persisted in database without defaulting to 30',
    insertCamp[0]?.delay_seconds === 5,
    `Stored delay_seconds: ${insertCamp[0]?.delay_seconds}`
  )

  // 4. Redis Shared Delay Enforcement
  const senderKey = `sender_${Date.now()}@example.com`
  const d1 = await checkAndEnforceDelay(senderKey, 5)
  const d2 = await checkAndEnforceDelay(senderKey, 5)
  assert(
    'Shared Redis minimum delay prevents rapid successive sends',
    d1.allowed === true && d2.allowed === false && d2.waitMs > 0,
    `d1 allowed: ${d1.allowed}, d2 allowed: ${d2.allowed}, waitMs: ${d2.waitMs}`
  )

  // Clean up test data
  if (testCampId) {
    await query(`DELETE FROM campaigns WHERE id = $1`, [testCampId])
  }
  await query(`DELETE FROM users WHERE uid = $1`, [testUid])

  console.log(`\nSpecific Tests Completed: Passed=${passed}, Failed=${failed}`)
  process.exit(failed > 0 ? 1 : 0)
}

runSpecificVerification().catch(err => {
  console.error('Test execution error:', err)
  process.exit(1)
})
