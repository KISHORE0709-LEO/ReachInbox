# ReachInbox — Cold Outreach & Email Scheduling Platform

A functional, production-minded email scheduling platform built with Next.js, Firebase Auth, Express, PostgreSQL, Redis, BullMQ, and Bull Board.

---

## Architecture Overview

```
┌─────────────────────────────────┐     Firebase ID Token      ┌────────────────────────────────────────┐
│  Next.js 16 (App Router)        │ ─────────────────────────► │  Express.js API (Port 5000)            │
│  (Vercel Ready)                 │                            │  (Render / Long-running Host)          │
│                                 │ ◄───────────────────────── │                                        │
│  • Firebase Auth (Google+Pass)  │       JSON responses       │  • Firebase Admin Token Verification   │
│  • White & Emerald Green Theme  │                            │  • Bull Board UI (/admin/queues)       │
│  • Compose (CSV/TXT Upload)     │                            │  • Slack OAuth & Automated Alerts      │
│  • Live Queue Telemetry         │                            │  • Elasticsearch + Full-text Fallback  │
│  • Sender & Rate Limit Settings │                            │  • Ethereal SMTP with Preview URLs     │
└─────────────────────────────────┘                            └───────────────────┬────────────────────┘
                                                                                   │
                                              ┌────────────────────────────────────┴────────────────────────────────────┐
                                              ▼                                                                         ▼
                               ┌───────────────────────────────┐                                         ┌───────────────────────────────┐
                               │  PostgreSQL 16 Database       │                                         │  Redis 7 + BullMQ Queue       │
                               │  • users                      │                                         │  • Persistent delayed jobs    │
                               │  • campaigns                  │                                         │  • Configurable concurrency   │
                               │  • recipients                 │                                         │  • Cross-worker rate limits   │
                               │  • sender_profiles            │                                         │  • Cross-worker minimum delay │
                               │  • slack_integrations         │                                         │  • Safe job rescheduling      │
                               │  • audit_events               │                                         │  • Exponential backoff retries│
                               └───────────────────────────────┘                                         └───────────────────────────────┘
```

---

## Core Features Implemented

### 1. Polished Responsive UI (White & Emerald Green)
- **Unified Workspace Layout**: Eliminated redundant horizontal headers; branding and user profile integrated cleanly in the left sidebar (285px).
- **Single Primary Action**: One prominent `Compose Campaign` button in the sidebar; redundant "New Campaign" buttons eliminated.
- **Contextual Search**: Search bar is placed contextually inside toolbar/search views instead of occupying global space.
- **Live Queue Monitor**: Real-time worker engine telemetry, active worker concurrency, live BullMQ counters (`Pending`, `Delayed`, `In-Flight`, `Completed`, `Failed`), upcoming jobs timeline, and direct button to Bull Board.
- **Organized Settings View**:
  1. Account profile & token verification status
  2. Sender profiles management (custom From address & default selection)
  3. Delivery limits & safety thresholds
  4. Slack workspace integration (OAuth, channel routing, test message, disconnect)
  5. Email delivery / SMTP configuration
  6. Secure session sign out

### 2. BullMQ + Redis Queue Engine
- Persistent delayed email jobs with BullMQ and Redis.
- Configurable worker concurrency (`WORKER_CONCURRENCY=5`).
- Redis-backed coordination across multiple workers:
  - **Minimum delay between sends**: Enforces delay per sender email (`delay_seconds`).
  - **Per-sender hourly limits**: Atomic Redis pipeline tracking (`ratelimit:sender:<email>:<hour>`).
  - **Safe Rescheduling**: When hourly limits are reached, jobs are **never dropped or lost**; they are automatically rescheduled to the start of the next hour window.
  - **Exponential Backoff**: Automatic retry policy for transient SMTP failures (3 attempts, 10s base delay).

### 3. Protected Bull Board Dashboard
- Real-time queue visualizer mounted at `/admin/queues`.
- Inspect active, waiting, delayed, completed, and failed jobs.
- Retry failed jobs or pause queues directly from the browser.

### 4. Real Slack OAuth & Hourly Limit Alerts
- OAuth 2.0 authorization flow (`/api/slack/oauth-url` → `/api/slack/callback`).
- Secure token persistence in PostgreSQL `slack_integrations` table.
- Real-time notification dispatched to Slack when a sender hits the hourly threshold.
- Interactive connection controls in Settings: "Connect Slack", "Send Test Message", and "Disconnect".

### 5. Compose Workflow & Recipient Parser
- Support for both **CSV** (with required `email`, optional `first_name`, optional `company`) and **TXT** files (one email per line).
- Automatic normalization, RFC-compliant email regex validation, and duplicate elimination.
- Live recipient preview table and validation summary before scheduling.
- Variable personalization: `{{first_name}}`, `{{company}}`, `{{email}}`.
- 2-step confirmation with schedule timeline estimate.

### 6. Search Service (Elasticsearch + Fallback)
- Dual-engine search architecture:
  - Connects to **Elasticsearch** when `ELASTICSEARCH_URL` is set, querying multi-match with fuzziness.
  - Automatically falls back to PostgreSQL full-text/`ILIKE` search if Elasticsearch is offline or unconfigured, ensuring search **never fails or returns 500**.

### 7. SMTP Delivery (Ethereal + Production)
- When no production SMTP is specified, automatically generates an **Ethereal test account**.
- Logs clickable web preview URLs for every sent email in the terminal.
- Production SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`) supported via STARTTLS/TLS.

---

## Quickstart & Local Development

### 1. Clone & Install Dependencies
```bash
git clone <repo-url>
cd ReachInbox
pnpm install
```

### 2. Configure Environment Variables
```bash
cp .env.example .env.local
```
Review `.env.local`:
- PostgreSQL credentials (`PG_HOST`, `PG_PORT`, `PG_USER`, `PG_PASSWORD`, `PG_DB`).
- Redis URL (`REDIS_URL=redis://127.0.0.1:6379`).
- Firebase client configuration (already pre-populated for testing).

### 3. Start PostgreSQL and Redis (Docker Compose)
```bash
docker compose up -d
```
Verify containers are running:
```bash
docker ps
```

### 4. Start the Express Backend
```bash
pnpm run backend
```
You will see:
```
[Redis] Connected to Redis at redis://127.0.0.1:6379
[DB] Running migrations...
[DB] Migrations complete ✓
[BullMQ] Starting email worker (concurrency: 5)...
[Worker] Started — polling every 5s
[ReachInbox] Backend listening on http://localhost:5000
[ReachInbox] Health: http://localhost:5000/api/health
[ReachInbox] Bull Board: http://localhost:5000/admin/queues
```

### 5. Start the Next.js Frontend
```bash
pnpm run dev
```
Open **http://localhost:3000** in your browser.

---

## API Reference

All protected endpoints require `Authorization: Bearer <Firebase_ID_Token>`.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Public service health & Bull Board URL |
| `GET` | `/admin/queues` | Live Bull Board queue dashboard |
| `GET` | `/api/slack/callback` | Slack OAuth redirect handler |
| `GET` | `/api/me` | Authenticate user & sync profile |
| `GET` | `/api/sender-profiles` | List user sender profiles |
| `POST` | `/api/sender-profiles` | Create new sender profile |
| `DELETE` | `/api/sender-profiles/:id` | Remove sender profile |
| `GET` | `/api/campaigns` | List campaigns with live recipient counts |
| `GET` | `/api/campaigns/:id` | Get campaign details & recipients |
| `POST` | `/api/campaigns` | Create campaign with JSON recipients |
| `POST` | `/api/campaigns/upload` | Create campaign with CSV/TXT multipart upload |
| `PATCH` | `/api/campaigns/:id/pause` | Pause campaign dispatching |
| `PATCH` | `/api/campaigns/:id/resume`| Resume paused campaign |
| `GET` | `/api/queue/stats` | Real-time BullMQ & DB queue telemetry |
| `GET` | `/api/search?q=keyword` | Unified search across campaigns and recipients |
| `GET` | `/api/slack/status` | Current Slack integration state |
| `GET` | `/api/slack/oauth-url` | Generate Slack OAuth URL |
| `POST` | `/api/slack/disconnect` | Disconnect Slack integration |
| `POST` | `/api/slack/test` | Send test notification to Slack |

---

## Production Deployment Guide

### Frontend → Vercel
1. Import repository on [Vercel](https://vercel.com).
2. Set Environment Variables:
   - `NEXT_PUBLIC_FIREBASE_*` (from Firebase Console)
   - `NEXT_PUBLIC_EXPRESS_API_URL` = `https://your-backend.onrender.com`
3. Deploy! Next.js App Router builds automatically with static optimization.

### Backend → Render / Railway
1. Create a new **Web Service** on [Render](https://render.com).
2. Build Command: `pnpm install`
3. Start Command: `pnpm run backend`
4. Set Environment Variables:
   - `DATABASE_URL` = Hosted PostgreSQL URL (Supabase, Neon, or Render PostgreSQL).
   - `REDIS_URL` = Hosted Redis URL (Upstash Redis or Render Redis).
   - `FRONTEND_URL` = `https://your-app.vercel.app`
   - `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
   - `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_REDIRECT_URI`
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`

### Replacing Local Storage with Cloud Services
- **PostgreSQL**: Set `DATABASE_URL=postgres://user:pass@ep-xyz.neon.tech/neondb?sslmode=require` (Neon or Supabase).
- **Redis**: Set `REDIS_URL=rediss://default:token@xyz.upstash.io:6379` (Upstash Redis).
- State is 100% cloud-hosted; no local disks, in-memory queues, or cron jobs are relied upon.
