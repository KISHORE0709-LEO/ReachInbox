import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
dotenv.config()

import { query } from '../backend/db/pool'
import { getWritingSuggestions } from '../backend/services/smart-compose'

async function runVerification() {
  console.log('===========================================================')
  console.log('   VERIFYING STAR EMAILS & SMART COMPOSE ASSISTANT')
  console.log('===========================================================')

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

  // ─────────────────────────────────────────────────────────────────────────
  // TEST SUITE 1: Star Emails Persistence & Delivery Status Integrity
  // ─────────────────────────────────────────────────────────────────────────
  console.log('\n--- 1. Testing Star Emails Database Persistence ---')

  // Find or create a test campaign
  let testCampaigns = await query<any>('SELECT * FROM campaigns ORDER BY created_at DESC LIMIT 1')
  if (!testCampaigns.length) {
    const users = await query<any>('SELECT uid FROM users LIMIT 1')
    const userUid = users[0]?.uid || 'test-user-uid'
    const newCamp = await query<any>(
      `INSERT INTO campaigns (user_uid, subject, body, sender_name, sender_email, scheduled_at, status, total_recipients)
       VALUES ($1, 'Star Test Campaign', 'Testing star persistence', 'Test Sender', 'test@reachinbox.ai', NOW(), 'scheduled', 1)
       RETURNING *`,
      [userUid]
    )
    testCampaigns = newCamp
  }

  const camp = testCampaigns[0]
  console.log(`Using campaign ID: ${camp.id}, Initial Status: ${camp.status}, Initial Starred: ${camp.is_starred}`)

  // 1. Star the campaign
  await query('UPDATE campaigns SET is_starred = TRUE, updated_at = NOW() WHERE id = $1', [camp.id])
  const [starredCamp] = await query<any>('SELECT id, status, is_starred FROM campaigns WHERE id = $1', [camp.id])

  assert('Campaign is_starred persisted as TRUE in database', starredCamp.is_starred === true, `is_starred=${starredCamp.is_starred}`)
  assert('Starring did NOT alter delivery status', starredCamp.status === camp.status, `status=${starredCamp.status}`)

  // 2. Filter starred campaigns
  const starredList = await query<any>('SELECT id, is_starred FROM campaigns WHERE is_starred = TRUE')
  const foundInStarred = starredList.some((c: any) => c.id === camp.id)
  assert('Filtered query (is_starred = TRUE) correctly includes the starred campaign', foundInStarred, `Total starred: ${starredList.length}`)

  // 3. Unstar the campaign
  await query('UPDATE campaigns SET is_starred = FALSE, updated_at = NOW() WHERE id = $1', [camp.id])
  const [unstarredCamp] = await query<any>('SELECT id, status, is_starred FROM campaigns WHERE id = $1', [camp.id])

  assert('Campaign can be unstarred (is_starred = FALSE)', unstarredCamp.is_starred === false, `is_starred=${unstarredCamp.is_starred}`)
  assert('Unstarring did NOT alter delivery status', unstarredCamp.status === camp.status, `status=${unstarredCamp.status}`)

  // 4. Persistence across fresh database queries
  await query('UPDATE campaigns SET is_starred = TRUE WHERE id = $1', [camp.id])
  const [refreshedCamp] = await query<any>('SELECT id, is_starred FROM campaigns WHERE id = $1', [camp.id])
  assert('Starred status survives database query refresh', refreshedCamp.is_starred === true)

  // ─────────────────────────────────────────────────────────────────────────
  // TEST SUITE 2: Smart Compose Assistant Writing Engine
  // ─────────────────────────────────────────────────────────────────────────
  console.log('\n--- 2. Testing Smart Compose Writing Engine ---')

  // A. Real spelling correction test via LanguageTool
  const spellResult = await getWritingSuggestions('This is a exmaple of teh test.')
  console.log('Spelling test suggestions count:', spellResult.suggestions.length)
  const foundExample = spellResult.suggestions.some(
    (s) => s.type === 'spelling' && (s.replacement.toLowerCase() === 'example' || s.original.toLowerCase() === 'exmaple')
  )
  const foundThe = spellResult.suggestions.some(
    (s) => s.type === 'spelling' && (s.replacement.toLowerCase() === 'the' || s.original.toLowerCase() === 'teh')
  )
  assert('Real spelling correction detects "exmaple" → "example"', foundExample, JSON.stringify(spellResult.suggestions.map(s => `${s.original}->${s.replacement}`)))
  assert('Real spelling correction detects "teh" → "the"', foundThe)

  // B. Real grammar correction test via LanguageTool
  const grammarResult = await getWritingSuggestions('I has an idea for your team.')
  console.log('Grammar test suggestions count:', grammarResult.suggestions.length)
  const foundHave = grammarResult.suggestions.some(
    (s) => s.type === 'grammar' && (s.replacement.toLowerCase() === 'have' || s.original.toLowerCase() === 'has')
  )
  assert('Real grammar correction detects "I has" → "have"', foundHave, JSON.stringify(grammarResult.suggestions.map(s => `${s.original}->${s.replacement}`)))

  // C. Natural phrase continuation test
  const phraseResult = await getWritingSuggestions('Looking forward to hearing ')
  assert(
    'Phrase continuation provides Gmail-style ghost text for "Looking forward to hearing "',
    phraseResult.activeGhost !== null && phraseResult.activeGhost.ghostText.includes('from you soon'),
    phraseResult.activeGhost?.ghostText
  )

  // D. Real clearer wording / style improvement test
  const clarityResult = await getWritingSuggestions('We should do this in order to improve efficiency.')
  const foundClarity = clarityResult.suggestions.some(
    (s) => (s.original.toLowerCase().includes('in order to') && s.replacement.toLowerCase() === 'to') || s.type === 'clarity'
  )
  assert('Clearer wording suggests concise alternative for "in order to" → "to"', foundClarity, JSON.stringify(clarityResult.suggestions.map(s => `${s.original}->${s.replacement}`)))

  // E. Graceful error handling with empty input
  const emptyResult = await getWritingSuggestions('')
  assert('Empty text handled gracefully with no errors', emptyResult.success === true && emptyResult.suggestions.length === 0)

  // F. Security check: No API keys leaked in responses
  const serialized = JSON.stringify([spellResult, grammarResult, phraseResult, clarityResult])
  const leaksKey =
    serialized.includes(process.env.PG_PASSWORD || '___') ||
    serialized.includes(process.env.FIREBASE_PRIVATE_KEY?.slice(20, 50) || '___')
  assert('No internal secrets or credentials leaked in responses', !leaksKey)

  console.log('\n===========================================================')
  console.log(`SUMMARY: ${passed} passed, ${failed} failed`)
  console.log('===========================================================')

  if (failed > 0) {
    process.exit(1)
  }
}

runVerification()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Test execution failed:', err)
    process.exit(1)
  })
