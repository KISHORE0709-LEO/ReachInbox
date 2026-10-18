import { pool } from './pool'

const MIGRATION_SQL = `
-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Users table: mirrors Firebase Auth uid
CREATE TABLE IF NOT EXISTS users (
  uid           TEXT PRIMARY KEY,
  email         TEXT UNIQUE NOT NULL,
  display_name  TEXT,
  photo_url     TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Sender profiles: each user can have multiple verified sender addresses
CREATE TABLE IF NOT EXISTS sender_profiles (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_uid      TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  sender_name   TEXT NOT NULL,
  sender_email  TEXT NOT NULL,
  reply_to      TEXT,
  is_default    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Campaigns: one campaign = one email blast to multiple recipients
CREATE TABLE IF NOT EXISTS campaigns (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_uid          TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  subject           TEXT NOT NULL,
  body              TEXT NOT NULL,
  html_body         TEXT,
  sender_id         UUID REFERENCES sender_profiles(id) ON DELETE SET NULL,
  sender_name       TEXT,
  sender_email      TEXT,
  status            TEXT NOT NULL DEFAULT 'scheduled'
                    CHECK (status IN ('scheduled','processing','completed','failed','paused')),
  scheduled_at      TIMESTAMPTZ NOT NULL,
  delay_seconds     INTEGER NOT NULL DEFAULT 30,
  hourly_limit      INTEGER NOT NULL DEFAULT 40,
  total_recipients  INTEGER NOT NULL DEFAULT 0,
  sent_count        INTEGER NOT NULL DEFAULT 0,
  failed_count      INTEGER NOT NULL DEFAULT 0,
  is_starred        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Recipients: individual email targets linked to a campaign
CREATE TABLE IF NOT EXISTS recipients (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id    UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  user_uid       TEXT NOT NULL,
  email          TEXT NOT NULL,
  first_name     TEXT,
  company        TEXT,
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','queued','sent','failed','bounced')),
  error_message  TEXT,
  error_detail   TEXT,
  preview_url    TEXT,
  sent_at        TIMESTAMPTZ,
  job_id         TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Attachments: files uploaded with a campaign, stored on disk until delivery
CREATE TABLE IF NOT EXISTS attachments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id    UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  user_uid       TEXT NOT NULL,
  original_name  TEXT NOT NULL,
  stored_name    TEXT NOT NULL,
  file_path      TEXT NOT NULL,
  mime_type      TEXT NOT NULL,
  file_size      BIGINT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Jobs queue: PostgreSQL-native job table
CREATE TABLE IF NOT EXISTS email_jobs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id    UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  recipient_id   UUID NOT NULL REFERENCES recipients(id) ON DELETE CASCADE,
  user_uid       TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','processing','completed','failed')),
  attempts       INTEGER NOT NULL DEFAULT 0,
  max_attempts   INTEGER NOT NULL DEFAULT 3,
  run_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at     TIMESTAMPTZ,
  finished_at    TIMESTAMPTZ,
  error          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for job polling
CREATE INDEX IF NOT EXISTS idx_email_jobs_status_run_at
  ON email_jobs (status, run_at)
  WHERE status IN ('pending', 'failed');

CREATE INDEX IF NOT EXISTS idx_email_jobs_campaign ON email_jobs (campaign_id);
CREATE INDEX IF NOT EXISTS idx_recipients_campaign ON recipients (campaign_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_user ON campaigns (user_uid);
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns (status);
CREATE INDEX IF NOT EXISTS idx_attachments_campaign ON attachments (campaign_id);

-- Slack integrations per user
CREATE TABLE IF NOT EXISTS slack_integrations (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_uid       TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  team_id        TEXT NOT NULL,
  team_name      TEXT,
  channel_id     TEXT,
  channel_name   TEXT,
  access_token   TEXT NOT NULL,
  bot_user_id    TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_uid, team_id)
);

-- Audit log for traceability
CREATE TABLE IF NOT EXISTS audit_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_uid     TEXT NOT NULL,
  event_type   TEXT NOT NULL,
  entity_type  TEXT,
  entity_id    TEXT,
  metadata     JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_events (user_uid, created_at DESC);
`

export async function runMigrations() {
  const client = await pool.connect()
  try {
    console.log('[DB] Running migrations...')
    await client.query(MIGRATION_SQL)

    // email_jobs: allow 'queued' status + unique index on recipient_id
    await client.query(`
      ALTER TABLE email_jobs DROP CONSTRAINT IF EXISTS email_jobs_status_check;
      ALTER TABLE email_jobs ADD CONSTRAINT email_jobs_status_check
        CHECK (status IN ('pending', 'queued', 'processing', 'completed', 'failed'));
      CREATE UNIQUE INDEX IF NOT EXISTS idx_email_jobs_recipient_unique ON email_jobs (recipient_id);
    `)

    // Idempotent column/index additions for existing installations
    await client.query(`
      ALTER TABLE campaigns   ADD COLUMN IF NOT EXISTS is_starred  BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE campaigns   ADD COLUMN IF NOT EXISTS html_body   TEXT;
      ALTER TABLE recipients  ADD COLUMN IF NOT EXISTS error_detail TEXT;
      ALTER TABLE recipients  ADD COLUMN IF NOT EXISTS preview_url  TEXT;
      CREATE INDEX IF NOT EXISTS idx_campaigns_starred
        ON campaigns (user_uid, is_starred) WHERE is_starred = TRUE;
    `)

    // attachments table if it didn't exist before this migration run
    await client.query(`
      CREATE TABLE IF NOT EXISTS attachments (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        campaign_id    UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
        user_uid       TEXT NOT NULL,
        original_name  TEXT NOT NULL,
        stored_name    TEXT NOT NULL,
        file_path      TEXT NOT NULL,
        mime_type      TEXT NOT NULL,
        file_size      BIGINT NOT NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_attachments_campaign ON attachments (campaign_id);
    `)

    console.log('[DB] Migrations complete ✓')
  } catch (err: any) {
    console.error('[DB] Migration error:', err.message)
    throw err
  } finally {
    client.release()
  }
}
