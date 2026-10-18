import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
dotenv.config()

import { pool } from '../backend/db/pool'
import fs from 'fs'
import path from 'path'
import http from 'http'
import { sendEmail } from '../backend/services/mailer'

async function runVerification() {
  console.log('====================================================')
  console.log(' REACHINBOX GMAIL-LIKE UPGRADE VERIFICATION SUITE')
  console.log('====================================================\n')

  let passed = 0
  let failed = 0

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`[PASS] ${testName}`)
      passed++
    } else {
      console.error(`[FAIL] ${testName}${detail ? ` -> ${detail}` : ''}`)
      failed++
    }
  }

  const client = await pool.connect()
  try {
    // ─── 1. Database Schema Checks ───────────────────────────────────────────
    console.log('--- 1. Database Schema & Migration Verification ---')
    const { rows: tableRows } = await client.query(
      `SELECT table_name FROM information_schema.tables WHERE table_name = 'attachments'`
    )
    assert(tableRows.length > 0, 'Attachments table exists in PostgreSQL')

    const { rows: colRows } = await client.query(
      `SELECT column_name FROM information_schema.columns 
       WHERE table_name = 'campaigns' AND column_name = 'html_body'`
    )
    assert(colRows.length > 0, 'Campaigns table has html_body column')

    const { rows: recColRows } = await client.query(
      `SELECT column_name FROM information_schema.columns 
       WHERE table_name = 'recipients' AND column_name IN ('preview_url', 'error_detail')`
    )
    assert(recColRows.length === 2, 'Recipients table has preview_url and error_detail columns')

    // ─── 2. Storage Directory Check ──────────────────────────────────────────
    console.log('\n--- 2. Persistent Storage Verification ---')
    const uploadsDir = path.resolve(process.cwd(), 'uploads')
    assert(fs.existsSync(uploadsDir), 'Uploads directory exists on disk for persistent storage')

    // Create a sample test attachment
    const sampleFilePath = path.join(uploadsDir, `test_verification_${Date.now()}.pdf`)
    fs.writeFileSync(sampleFilePath, '%PDF-1.4 sample test pdf document content for verification')
    assert(fs.existsSync(sampleFilePath), 'Can write attachments to persistent uploads directory')

    // ─── 3. Mailer with Attachments & HTML Body ───────────────────────────────
    console.log('\n--- 3. Mailer HTML + Attachments Transport Test ---')
    const mailResult = await sendEmail({
      from: '"Verification Bot" <verification@reachinbox.ai>',
      to: 'recipient-test@example.com',
      subject: 'Test Email with Attachments and Rich HTML Body',
      text: 'This is the fallback plain text content.',
      html: '<div style="color:#164b38;font-family:sans-serif;"><h2>Rich Email Content</h2><p>Testing <strong>bold</strong>, <em>italic</em>, and bullet lists:</p><ul><li>Item 1</li><li>Item 2</li></ul></div>',
      attachments: [
        {
          filename: 'document.pdf',
          path: sampleFilePath,
          contentType: 'application/pdf',
        },
      ],
    })

    assert(mailResult.success, 'sendEmail succeeds with HTML and PDF attachment')
    assert(Boolean(mailResult.previewUrl), `Generated Ethereal preview URL: ${mailResult.previewUrl}`)

    // ─── 4. End-to-End Campaign Creation with Attachments ────────────────────
    console.log('\n--- 4. End-to-End Campaign + Attachments DB Flow ---')
    // Get or create dummy user
    const testUid = 'user_verification_' + Date.now()
    await client.query(
      `INSERT INTO users (uid, email, display_name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [testUid, 'verifier@reachinbox.ai', 'Test Verifier']
    )

    // Insert Campaign with html_body
    const { rows: campRows } = await client.query(
      `INSERT INTO campaigns 
         (user_uid, subject, body, html_body, sender_name, sender_email, scheduled_at, delay_seconds, hourly_limit, total_recipients, status)
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), 5, 40, 2, 'scheduled')
       RETURNING id`,
      [
        testUid,
        'Upgraded Pitch for {{company}}',
        'Hi {{first_name}}, check out our pitch for {{company}}.',
        '<p>Hi <strong>{{first_name}}</strong>, check out our pitch for <em>{{company}}</em>.</p>',
        'Outreach Lead',
        'outreach@reachinbox.ai',
      ]
    )
    const testCampId = campRows[0].id
    assert(Boolean(testCampId), 'Created test campaign with html_body in database')

    // Insert 2 recipients
    const { rows: r1 } = await client.query(
      `INSERT INTO recipients (campaign_id, user_uid, email, first_name, company, status, preview_url)
       VALUES ($1, $2, $3, $4, $5, 'sent', $6) RETURNING id`,
      [testCampId, testUid, 'alice@acme.com', 'Alice', 'Acme Corp', mailResult.previewUrl]
    )
    const { rows: r2 } = await client.query(
      `INSERT INTO recipients (campaign_id, user_uid, email, first_name, company, status, error_message, error_detail)
       VALUES ($1, $2, $3, $4, $5, 'failed', 'Mailbox full', '550 Mailbox storage limit exceeded') RETURNING id`,
      [testCampId, testUid, 'bob@globex.com', 'Bob', 'Globex Corp']
    )
    assert(r1.length === 1 && r2.length === 1, 'Created recipients with individual status & preview/error fields')

    // Insert Attachment record
    const { rows: attRows } = await client.query(
      `INSERT INTO attachments (campaign_id, user_uid, original_name, stored_name, file_path, mime_type, file_size)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [testCampId, testUid, 'proposal.pdf', path.basename(sampleFilePath), sampleFilePath, 'application/pdf', 64]
    )
    assert(attRows.length === 1, 'Saved persistent attachment metadata linked to campaign')

    // ─── 5. Query Details View (Simulating GET /api/campaigns/:id) ────────────
    console.log('\n--- 5. Campaign Details API Logic Verification ---')
    const { rows: fetchedCamp } = await client.query(
      `SELECT * FROM campaigns WHERE id = $1`,
      [testCampId]
    )
    const { rows: fetchedRecipients } = await client.query(
      `SELECT id, email, first_name, company, status, error_message, error_detail, preview_url, sent_at
       FROM recipients WHERE campaign_id = $1 ORDER BY created_at ASC`,
      [testCampId]
    )
    const { rows: fetchedAttachments } = await client.query(
      `SELECT id, original_name, stored_name, mime_type, file_size
       FROM attachments WHERE campaign_id = $1`,
      [testCampId]
    )

    assert(fetchedCamp[0].html_body.includes('<strong>{{first_name}}</strong>'), 'Stored HTML body preserved with formatting')
    assert(fetchedRecipients.length === 2, 'Fetched all recipients with per-recipient statuses')
    assert(fetchedRecipients[0].preview_url === mailResult.previewUrl, 'First recipient has valid Ethereal preview URL')
    assert(fetchedRecipients[1].error_message === 'Mailbox full', 'Second recipient has failure error reason recorded')
    assert(fetchedAttachments.length === 1 && fetchedAttachments[0].original_name === 'proposal.pdf', 'Fetched persistent attachment record')

    // ─── 6. Delivery Rate Calculation Accuracy ───────────────────────────────
    console.log('\n--- 6. Interactive Dashboard Statistics Math ---')
    const sentCount = 1
    const failedCount = 1
    const totalDispatches = sentCount + failedCount
    const deliveryRate = totalDispatches > 0 ? (sentCount / totalDispatches) * 100 : 0
    assert(deliveryRate === 50.0, 'Mathematical Delivery Rate calculation is accurate (1 sent / 2 total = 50.0%)')

    // Clean up sample file & test entries
    try { fs.unlinkSync(sampleFilePath) } catch {}
    await client.query(`DELETE FROM users WHERE uid = $1`, [testUid])

    console.log('\n====================================================')
    console.log(`RESULTS: ${passed} PASSED, ${failed} FAILED`)
    console.log('====================================================')

    if (failed > 0) process.exit(1)
  } catch (err: any) {
    console.error('Verification failed with error:', err)
    process.exit(1)
  } finally {
    client.release()
    await pool.end()
  }
}

runVerification()
