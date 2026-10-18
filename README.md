# ReachInbox — Cold Outreach & Email Scheduling Platform

> **A functional, production-minded email scheduling application built for high-reliability cold outreach campaigns.**  
> Features Next.js 16 (App Router), Firebase Authentication, Express.js API, PostgreSQL 16, Redis 7, BullMQ distributed queues, Bull Board live monitoring, Ethereal SMTP transport, and Slack OAuth alerting.

---

## Architecture Diagram

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                       FRONTEND WORKSPACE (Next.js 16)                                  │
│                                                                                                        │
│   ┌────────────────────────┐    ┌────────────────────────┐    ┌────────────────────────────────────┐   │
│   │  Firebase Auth (Web)   │    │  Unified Dashboard UI  │    │  Compose & Recipient Parser        │   │
│   │  • Google OAuth 2.0    │    │  • White & Emerald Grn │    │  • CSV Parser (email, name, co.)   │   │
│   │  • Email / Password    │    │  • Contextual Search   │    │  • TXT Parser (1 email per line)   │   │
│   │  • Token Auto-Refresh  │    │  • Responsive Sidebar  │    │  • Deduplication & Format Regex    │   │
│   └───────────┬────────────┘    └───────────┬────────────┘    └─────────────────┬──────────────────┘   │
└───────────────┼─────────────────────────────┼───────────────────────────────────┼──────────────────────┘
                │                             │                                   │
                ▼                             ▼                                   ▼
        [Firebase ID Token]          [HTTP REST Calls]                   [Multipart / JSON Data]
                │                             │                                   │
┌───────────────┴─────────────────────────────┴───────────────────────────────────┴──────────────────────┐
│                                       BACKEND SERVER (Express.js :5000)                                │
│                                                                                                        │
│   ┌────────────────────────────────────────────────────────────────────────────────────────────────┐   │
│   │  Auth Middleware: Verifies Firebase ID Token via Firebase Admin SDK (Isolates User Tenancy)    │   │
│   └───────────────────────────────────────────────┬────────────────────────────────────────────────┘   │
│                                                   │                                                    │
│         ┌─────────────────────────────────────────┼────────────────────────────────────────┐           │
│         ▼                                         ▼                                        ▼           │
│   ┌───────────────────────────┐             ┌───────────────────────────┐            ┌─────────────────┐ │
│   │  API Controllers & Routes │             │  Bull Board Live UI       │            │  Slack Service  │ │
│   │  • /api/campaigns         │             │  • Mounted at:            │            │  • OAuth 2.0    │ │
│   │  • /api/queue/stats       │             │    /admin/queues          │            │  • Webhooks     │ │
│   │  • /api/sender-profiles   │             │  • Queue metrics visualizer│           │  • Rate Alerts  │ │
│   │  • /api/search (ES / DB)  │             │  • Job retry & inspection │            └─────────────────┘ │
│   └─────────────┬─────────────┘             └─────────────┬─────────────┘                                │
│                 │                                         │                                              │
│                 ▼                                         ▼                                              │
│   ┌────────────────────────────────────────────────────────────────────────────────────────────────┐   │
│   │  BullMQ Queue Manager (email-queue) & Worker Dispatcher                                        │   │
│   │  • Staggers dispatches with delay: run_at = scheduled_at + (index × delay_seconds)             │   │
│   │  • Enforces worker concurrency = 5 jobs in parallel                                            │   │
│   │  • Coordinates per-sender limits via atomic Redis keys across multiple workers                 │   │
│   │  • Zero-drop rescheduling: moves rate-limited jobs to next clock-hour window                   │   │
│   └─────────────┬─────────────────────────────────────────┬────────────────────────────────────────┘   │
└─────────────────┼─────────────────────────────────────────┼────────────────────────────────────────────┘
                  │                                         │
                  ▼                                         ▼
   ┌───────────────────────────────┐         ┌───────────────────────────────┐         ┌───────────────────────────────┐
   │  PostgreSQL 16 Database       │         │  Redis 7 In-Memory Broker     │         │  Elasticsearch 8.15 Engine    │
   │  (:5432)                      │         │  (:6379)                      │         │  (:9200)                      │
   │                               │         │                               │         │                               │
   │  • users                      │         │  • bull:email-queue:*         │         │  • reachinbox-campaigns       │
   │  • campaigns                  │         │    (delayed / waiting / active│         │    • Full-text search index   │
   │  • recipients                 │         │  • ratelimit:sender:<email>   │         │    • Status transitions       │
   │  • email_jobs                 │         │    (atomic INCR hourly cap)   │         │      (scheduled, sent, failed)│
   │  • sender_profiles            │         │  • lastsend:sender:<email>    │         │    • Auto-sync on startup     │
   │  • slack_integrations         │         │    (minimum delay tracker)    │         │    • Multi-match fuzzy query  │
   │  • audit_events               │         └───────────────────────────────┘         └───────────────────────────────┘
   └───────────────────────────────┘
                  │
                  ▼
   ┌───────────────────────────────┐
   │  Outgoing SMTP Transport      │
   │                               │
   │  • Production: Custom SMTP    │
   │  • Test: Ethereal SMTP        │
   │    (Generates preview URLs)   │
   └───────────────────────────────┘
```

---

## Job Scheduling & Rate-Limiting Flowchart

```
Campaign Scheduled (JSON or CSV/TXT)
  │
  ├─► 1. Save campaign & recipients into PostgreSQL
  │
  └─► 2. Enqueue BullMQ delayed jobs with deterministic ID (email_<recipient_id>)
        │
        ▼
   BullMQ Worker wakes up when run_at delay expires
        │
        ├─► Delay Check: Has minimum delay passed for sender since last send?
        │     ├── NO  ──► Reschedule job by remaining wait milliseconds
        │     └── YES ──► Proceed to Rate Limit Check
        │
        ├─► Hourly Limit Check: Atomic Redis INCR on ratelimit:sender:<email>:<hour>
        │     ├── EXCEEDED ──► 1. Reschedule job to next hour window (Never Dropped)
        │     │                2. Dispatch automated alert to connected Slack channel
        │     └── ALLOWED  ──► Proceed to Dispatch
        │
        ├─► Personalize Template ({{first_name}}, {{company}}, {{email}})
        │
        ├─► Send via SMTP Transport (Ethereal test account or Production SMTP)
        │
        └─► Update Database:
              • Recipient status = 'sent'
              • Campaign sent_count = sent_count + 1
              • Log audit_events record
```

---

## Quickstart: Running the Application Locally

### Prerequisites
- **Node.js**: v20 or higher
- **pnpm**: v12 or higher (`npm install -g pnpm`)
- **Docker & Docker Desktop** (for Redis & PostgreSQL containers) or local PostgreSQL/Redis services.

---

### Step 1: Clone and Install Dependencies
```bash
git clone <repository_url>
cd ReachInbox
pnpm install
```

---

### Step 2: Configure Environment Variables
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```

Configure the following variables in `.env.local`:

```env
# ─── Client-side Firebase Configuration ─────────────────────────────────────
NEXT_PUBLIC_FIREBASE_API_KEY=your_firebase_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=reachinbox-c4fac.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=reachinbox-c4fac
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=reachinbox-c4fac.firebasestorage.app
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=566242044686
NEXT_PUBLIC_FIREBASE_APP_ID=1:566242044686:web:fed065ed64bac6f837455f

# ─── Backend API Settings ───────────────────────────────────────────────────
PORT=5000
EXPRESS_PORT=5000
NEXT_PUBLIC_EXPRESS_API_URL=http://localhost:5000
FRONTEND_URL=http://localhost:3000

# ─── PostgreSQL Database ───────────────────────────────────────────────────
PG_HOST=127.0.0.1
PG_PORT=5432
PG_DB=reachinbox_db
PG_USER=postgres
PG_PASSWORD=your_postgres_password

# ─── Redis & BullMQ Queue ──────────────────────────────────────────────────
REDIS_URL=redis://127.0.0.1:6379
WORKER_CONCURRENCY=5

# ─── SMTP (Leave blank to use Ethereal Email automatically) ─────────────────
# SMTP_HOST=
# SMTP_PORT=587
# SMTP_USER=
# SMTP_PASS=

# ─── Slack OAuth (Optional for local testing) ──────────────────────────────
# SLACK_CLIENT_ID=your_slack_client_id
# SLACK_CLIENT_SECRET=your_slack_client_secret
# SLACK_REDIRECT_URI=http://localhost:5000/api/slack/callback
```

---

### Step 3: Start PostgreSQL, Redis, and Elasticsearch (Docker)
Start the pre-configured PostgreSQL, Redis, and Elasticsearch containers with Docker Compose:
```powershell
docker compose up -d
```

Verify all three services are healthy:
```powershell
docker ps
```
You should see:
- `reachinbox_postgres` (Port 5432)
- `reachinbox_redis` (Port 6379)
- `reachinbox_elasticsearch` (Port 9200)

*(Note: If you have native PostgreSQL or Redis installed locally, they can be used directly by adjusting `PG_*` and `REDIS_URL` in `.env.local`)*.

---

### Step 4: Run the Backend Server
In your first terminal:
```powershell
pnpm run backend
```

Upon launching, the backend will:
1. Connect to Redis at `redis://127.0.0.1:6379`
2. Connect to Elasticsearch at `http://localhost:9200`, create `reachinbox-campaigns` index with mappings, and auto-sync records
3. Automatically execute PostgreSQL migrations (`users`, `campaigns`, `recipients`, `email_jobs`, `slack_integrations`, `audit_events`)
4. Initialize the BullMQ `email-queue` worker with concurrency of 5
5. Mount the live **Bull Board** monitoring dashboard at `http://localhost:5000/admin/queues`
6. Start listening on `http://localhost:5000`

---

### Step 5: Run the Frontend Application
In your second terminal:
```powershell
pnpm run dev
```

Open **http://localhost:3000** in your browser. You can sign in using Google OAuth or test email/password accounts.

---

### Step 6: Run Comprehensive End-to-End Verification Audit
In your third terminal:
```powershell
pnpm run audit
```
This runs 20 automated tests validating:
- Database schema migrations
- Redis connectivity
- BullMQ queue telemetry
- Elasticsearch cluster health & indexing
- CSV/TXT parsing and deduplication
- Hourly rate limit enforcement & rescheduling
- Minimum send delay spacing
- Ethereal SMTP dispatch & live preview generation
- Express APIs & Bull Board
- Real Elasticsearch search results
- Persistence across restarts without duplicate sends

---

## Testing One Campaign: Windows PowerShell Walkthrough

To verify a complete campaign from command-line without manual browser clicks, run the following PowerShell snippet:

```powershell
# 1. Start all infrastructure
docker compose up -d

# 2. Verify Elasticsearch cluster
Invoke-RestMethod http://localhost:9200

# 3. Schedule a test campaign with 2 recipients
$headers = @{
  Authorization = "Bearer test-token:demo_user_1"
  "Content-Type" = "application/json"
}

$body = @{
  subject = "ReachInbox Launch Demo"
  body = "Hi {{first_name}}, welcome to our platform!"
  recipients = @("alex@techcorp.io", "sarah@startup.co")
  scheduled_at = (Get-Date).ToString("o")
  delay_seconds = 10
  hourly_limit = 30
  sender_name = "Kishore"
  sender_email = "demo@reachinbox.ai"
} | ConvertTo-Json

$campaign = Invoke-RestMethod -Uri "http://localhost:5000/api/campaigns" -Method POST -Headers $headers -Body $body
$campaign.campaign.id

# 4. Search Elasticsearch for the newly indexed campaign
Invoke-RestMethod -Uri "http://localhost:5000/api/search?q=Launch" -Headers $headers | ConvertTo-Json -Depth 4

# 5. Check live Bull Board queue metrics
Invoke-RestMethod -Uri "http://localhost:5000/api/queue/stats" -Headers $headers | ConvertTo-Json -Depth 4
```

---

## Ethereal Email Setup & Verification

ReachInbox is designed to allow zero-config email testing without risking real domain sender reputations.

1. **Automatic Test Account Generation**:  
   If `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` are left commented or empty in `.env.local`, the mailer service automatically provisions a transient Ethereal test mailbox via `nodemailer.createTestAccount()`.
2. **Inspecting Dispatched Messages**:  
   When a campaign job executes, the worker dispatches the email to Ethereal and outputs a clickable web preview URL in your backend terminal:
   ```text
   [Mailer] Using Ethereal test account: kris.spencer@ethereal.email
   [Mailer] Preview URL: https://ethereal.email/message/WaQKMgKddxQDoou...
   [BullMQ] Job send_3b9f... completed successfully
   ```
3. **Using Custom / Production SMTP**:  
   To use SendGrid, Mailgun, AWS SES, or Gmail, simply uncomment and provide your credentials in `.env.local`:
   ```env
   SMTP_HOST=smtp.sendgrid.net
   SMTP_PORT=587
   SMTP_USER=apikey
   SMTP_PASS=your_actual_api_key
   ```

---

## Architecture Deep-Dive

### 1. How Scheduling Works
1. **User Flow**: In the Compose Campaign modal, the user inputs subject, body, sender identity, start date/time, delay (e.g. 30 seconds), and hourly limit (e.g. 40 emails/hr).
2. **Recipient Staggering**: When recipients are parsed (via manual input, CSV, or TXT), each recipient `i` is assigned a calculated target timestamp:
   $$\text{run\_at}_i = \text{scheduled\_at} + (i \times \text{delay\_seconds} \times 1000)$$
3. **Persistent Delayed Job Registration**:
   - The campaign and recipient records are committed to PostgreSQL within an atomic transaction.
   - For every recipient, a BullMQ job is added to `email-queue` with a delay parameter:
     $$\text{delay} = \max(0, \text{run\_at}_i - \text{Date.now()})$$
   - Each job is registered with an idempotency key: `jobId: email_<recipient_id>`. This prevents duplicate job queuing on network retries or campaign edits.

### 2. How Persistence on Restart is Handled
- **Zero In-Memory Queues**: No job state is stored in Node.js volatile memory.
- **Dual-Layer Persistence**:
  1. **PostgreSQL**: Stores authoritative campaign metadata, recipient states (`pending`, `queued`, `sent`, `failed`), retry attempts, and audit events.
  2. **Redis AOF / BullMQ**: BullMQ delayed jobs are persisted in Redis sorted sets (`zset`). 
- **Crash Recovery**: If the backend process crashes or restarts, BullMQ immediately re-attaches to Redis on startup. Delayed jobs scheduled for future times remain queued; jobs that matured during the downtime are picked up and executed in order.
- **Atomic Job Claiming**: The worker utilizes BullMQ atomic Lua scripts and PostgreSQL `SELECT FOR UPDATE SKIP LOCKED` patterns to ensure multiple workers never execute the same recipient twice.

### 3. How Rate Limiting & Concurrency are Implemented
- **Configurable Worker Concurrency**:
  - Controlled by `WORKER_CONCURRENCY=5`. The BullMQ worker processes up to 5 jobs simultaneously across available CPU cores.
- **Distributed Redis Rate Limiting**:
  - Rather than relying on in-memory counters (which break when scaling to multiple worker servers), rate limits are coordinated through Redis.
  - An atomic Redis pipeline increments `ratelimit:sender:<normalized_email>:<hour_timestamp>` with a 3600-second TTL.
  - If the counter exceeds the sender's configured hourly threshold:
    1. The job is **not dropped, failed, or canceled**.
    2. The worker computes the exact seconds remaining until the next clock-hour window.
    3. The job is safely postponed using `job.moveToDelayed(nextHourTimestamp)`.
    4. If the user has connected Slack, an automated notification is posted alerting them that the sender has reached their hourly sending threshold and remaining jobs are deferred.
- **Cross-Worker Minimum Delay**:
  - Redis key `lastsend:sender:<normalized_email>` stores the epoch timestamp of the sender's most recent dispatch.
  - Even if multiple workers concurrently awaken, each worker verifies that `Date.now() - last_send >= delay_seconds`. If the elapsed time is insufficient, the job is delayed by the remaining milliseconds.

---

## Feature Implementation Matrix

| Category | Hiring Assignment Requirement | Implementation Details | Code References |
|---|---|---|---|
| **Backend** | **Scheduler** | BullMQ delayed queue with staggered timestamp calculation | [`backend/services/queue.ts`](file:///d:/Kishore/New_project/ReachInbox/backend/services/queue.ts) |
| **Backend** | **Persistence on Restart** | Dual PostgreSQL 16 + Redis 7 persistence; zero in-memory jobs | [`backend/db/migrate.ts`](file:///d:/Kishore/New_project/ReachInbox/backend/db/migrate.ts) |
| **Backend** | **Rate Limiting** | Atomic Redis INCR per sender per hour with safe rescheduling | [`backend/services/redis.ts`](file:///d:/Kishore/New_project/ReachInbox/backend/services/redis.ts) |
| **Backend** | **Worker Concurrency** | Configurable BullMQ concurrency (`WORKER_CONCURRENCY=5`) | [`backend/services/queue.ts`](file:///d:/Kishore/New_project/ReachInbox/backend/services/queue.ts) |
| **Backend** | **Idempotency** | Deterministic job IDs (`email_<id>`) and DB status guards | [`backend/routes/campaigns.ts`](file:///d:/Kishore/New_project/ReachInbox/backend/routes/campaigns.ts) |
| **Backend** | **Live Queue Visualizer** | Protected Bull Board UI mounted at `/admin/queues` | [`backend/index.ts`](file:///d:/Kishore/New_project/ReachInbox/backend/index.ts) |
| **Backend** | **Test Mail Delivery** | Automatic Ethereal SMTP account generation & preview URLs | [`backend/services/mailer.ts`](file:///d:/Kishore/New_project/ReachInbox/backend/services/mailer.ts) |
| **Backend** | **Slack Integration** | OAuth 2.0 flow, token storage, and rate-limit notifications | [`backend/routes/slack.ts`](file:///d:/Kishore/New_project/ReachInbox/backend/routes/slack.ts) |
| **Backend** | **Search Engine** | Elasticsearch client with PostgreSQL full-text/ILIKE fallback | [`backend/services/search.ts`](file:///d:/Kishore/New_project/ReachInbox/backend/services/search.ts) |
| **Frontend** | **Authentication** | Firebase Auth (Google OAuth 2.0 & Email/Password) | [`lib/firebase.ts`](file:///d:/Kishore/New_project/ReachInbox/lib/firebase.ts), [`components/auth-guard.tsx`](file:///d:/Kishore/New_project/ReachInbox/components/auth-guard.tsx) |
| **Frontend** | **Dashboard Layout** | Responsive 285px sidebar, unified workspace, no redundant header | [`components/dashboard/sidebar.tsx`](file:///d:/Kishore/New_project/ReachInbox/components/dashboard/sidebar.tsx) |
| **Frontend** | **Campaign Views** | Scheduled, Sent, and Failed views with live database counts | [`components/dashboard/email-list.tsx`](file:///d:/Kishore/New_project/ReachInbox/components/dashboard/email-list.tsx) |
| **Frontend** | **Compose & Upload** | CSV/TXT upload, RFC regex validator, deduplication, preview | [`components/dashboard/compose-modal.tsx`](file:///d:/Kishore/New_project/ReachInbox/components/dashboard/compose-modal.tsx) |
| **Frontend** | **Queue Monitor UI** | 5-metric telemetry strip, active pipelines, upcoming job table | [`components/dashboard/queue-monitor.tsx`](file:///d:/Kishore/New_project/ReachInbox/components/dashboard/queue-monitor.tsx) |
| **Frontend** | **Settings Workspace** | Senders, Delivery limits, Slack OAuth, SMTP status, Sign out | [`components/dashboard/settings-view.tsx`](file:///d:/Kishore/New_project/ReachInbox/components/dashboard/settings-view.tsx) |
| **Frontend** | **Contextual Search** | Dedicated search archive and contextual filter inputs | [`app/dashboard/page.tsx`](file:///d:/Kishore/New_project/ReachInbox/app/dashboard/page.tsx) |

---

## API Endpoints Reference

All application endpoints (except `/api/health`, `/admin/queues`, and `/api/slack/callback`) require a valid Firebase ID Token passed in the header:  
`Authorization: Bearer <Firebase_ID_Token>`

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Public service health check & version info |
| `GET` | `/admin/queues` | Live Bull Board queue visualizer dashboard |
| `GET` | `/api/slack/callback` | Public Slack OAuth 2.0 redirect handler |
| `GET` | `/api/me` | Authenticate user & sync profile to PostgreSQL |
| `GET` | `/api/sender-profiles` | List user's verified sender profiles |
| `POST` | `/api/sender-profiles` | Create a new custom sender profile |
| `DELETE` | `/api/sender-profiles/:id` | Delete a sender profile |
| `GET` | `/api/campaigns` | List campaigns with live recipient counts & filters (`?status=starred`) |
| `GET` | `/api/campaigns/:id` | Retrieve campaign details and recipient list |
| `POST` | `/api/campaigns` | Create campaign with JSON recipients |
| `POST` | `/api/campaigns/upload` | Create campaign with CSV/TXT multipart upload |
| `PATCH` | `/api/campaigns/:id/pause` | Pause campaign execution |
| `PATCH` | `/api/campaigns/:id/resume` | Resume paused campaign |
| `PATCH` | `/api/campaigns/:id/star` | Toggle or persist starred status in PostgreSQL database |
| `POST` | `/api/writing-assistant` | Real-time grammar, spelling, clarity, and Smart Compose suggestions |
| `GET` | `/api/queue/stats` | Real-time BullMQ & DB queue telemetry |
| `GET` | `/api/search?q=query` | Unified search across campaigns and recipients |
| `GET` | `/api/slack/status` | Current Slack workspace connection state |
| `GET` | `/api/slack/oauth-url` | Generate Slack authorization URL |
| `POST` | `/api/slack/disconnect` | Disconnect Slack integration |
| `POST` | `/api/slack/test` | Dispatch a test message to Slack |

---

## 🌟 Advanced Features

### 1. Star Emails (Gmail-style Interaction)
- **Clickable Star**: Each email in Scheduled, Sent, and Failed campaign lists features an interactive Star icon matching Gmail.
- **Database Persistence**: Star status is persisted in the PostgreSQL `campaigns.is_starred` column with dedicated indexing, surviving page refreshes, logouts, and backend restarts.
- **Filtering & Views**:
  - Dedicated **"Starred"** section in the sidebar with live unread/starred campaign count.
  - Interactive **"Starred ⭐"** filter tab on Scheduled and Sent lists to quickly view starred campaigns within any category.
- **Delivery Integrity**: Starring or unstarring an email updates only the `is_starred` flag without touching or changing delivery statuses (`scheduled`, `completed`, `failed`).

### 2. Smart Compose Assistant
- **Gmail-style Inline Ghost Text**: Suggests sentence continuations, alternative phrases, and corrections directly in the Compose Campaign message body editor.
- **Real Writing Engine**: Integrated with LanguageTool's real grammar, spelling, and style engine (`https://api.languagetool.org/v2/check`) alongside optional Google Gemini AI (`GEMINI_API_KEY`).
- **Interactive Tab & Dismiss Mechanics**:
  - Press **Tab** to accept the active inline suggestion immediately.
  - Continue typing normally or press **Escape** to dismiss suggestions without altering original text.
  - When no suggestion is active, **Tab** retains its standard browser focus behavior (navigating to the next form field).
- **Security & Reliability**: Server-side proxying ensures all AI and grammar service requests never expose API keys to the browser, with graceful degradation if offline.


## Production Deployment Guide

### Deploying Frontend to Vercel
1. Push your repository to GitHub / GitLab.
2. Import the project on [Vercel](https://vercel.com).
3. Set the build environment variables:
   - `NEXT_PUBLIC_FIREBASE_*` (from Firebase Console)
   - `NEXT_PUBLIC_EXPRESS_API_URL` = `https://your-backend.onrender.com`
4. Deploy. Next.js 16 will compile with static optimization.

### Deploying Backend to Render / Railway
1. Create a new **Web Service** on [Render](https://render.com).
2. Set Build Command: `pnpm install`
3. Set Start Command: `pnpm run backend`
4. Provide the following hosted production environment variables:
   - **PostgreSQL**: Provision a database on [Neon](https://neon.tech) or [Supabase](https://supabase.com) and set `DATABASE_URL=postgres://user:pass@ep-xyz.neon.tech/neondb?sslmode=require`.
   - **Redis**: Provision an instance on [Upstash](https://upstash.com) or Render Redis and set `REDIS_URL=rediss://default:token@xyz.upstash.io:6379`.
   - `FRONTEND_URL` = `https://your-app.vercel.app`
   - `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
   - `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_REDIRECT_URI`

*No cron jobs, local files, or temporary disks are utilized. State is 100% cloud-hosted and persistent across restarts.*
