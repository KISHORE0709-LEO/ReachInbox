# ⚡ ReachInbox — Cold Outreach & Email Scheduling Platform

<div align="center">

![Next.js 16](https://img.shields.io/badge/Next.js%2016-black?style=for-the-badge&logo=next.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript%205.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL%2016-336791?style=for-the-badge&logo=postgresql&logoColor=white)
![Redis 7](https://img.shields.io/badge/Redis%207-DC382D?style=for-the-badge&logo=redis&logoColor=white)
![BullMQ](https://img.shields.io/badge/BullMQ%20Queue-FF5722?style=for-the-badge&logo=redis&logoColor=white)
![Elasticsearch 8](https://img.shields.io/badge/Elasticsearch%208.15-005571?style=for-the-badge&logo=elasticsearch&logoColor=white)
![Groq AI](https://img.shields.io/badge/Groq%20AI-F55036?style=for-the-badge&logo=fastapi&logoColor=white)
![Gemini AI](https://img.shields.io/badge/Google%20Gemini-4285F4?style=for-the-badge&logo=google&logoColor=white)

**An enterprise-grade, high-reliability cold outreach platform featuring distributed queue pacing, Gmail-style Smart Compose powered by Groq & Gemini AI, real-time Elasticsearch indexing, atomic concurrency control, and persistent email starring.**

[Quickstart](#-quickstart-guide) • [Architecture](#-system-architecture) • [Scheduling & Delay Pacing](#-scheduling-minimum-delay--rate-limiting) • [Feature Checklists](#-feature-checklists) • [Smart Compose AI](#-smart-compose-assistant-ai--grammar) • [Star Emails](#-star-emails-system) • [Slack Integration](#-slack-integration--graceful-fallback) • [API Reference](#-api-endpoints-reference) • [Verification Tests](#-verification--audit-tests) • [Known Limitations](#-known-limitations)

</div>

---

## 🌟 Platform Highlights

| Core Capability | Implementation & Technology | Highlights |
| :--- | :--- | :--- |
| **📧 Gmail-Style Email Details** | Real Database Data + Interactive Switcher | Inspect Scheduled/Sent campaigns with From, To, CC/BCC, sent timestamp, formatted HTML body, resolved variable previews per recipient, persistent attachments, and per-recipient delivery statuses with Ethereal sandbox links. |
| **✍️ Rich Email Composer** | Tiptap (ProseMirror) + Formatting Toolbar | Full rich-text formatting: Undo/Redo, Bold, Italic, Underline, Strikethrough, Bullet/Numbered lists, Text Alignment (left/center/right), Links, Clear formatting, Ctrl/Cmd shortcuts, variable chips, and inline AI Smart Compose. |
| **📎 Email Attachments** | Multer Disk Storage + Nodemailer Transport | Attach multiple documents, PDFs, images, and archives (up to 15MB each). Files survive server restarts in persistent `uploads/` storage, validated on frontend/backend, viewable in details, and downloadable with auth. |
| **📊 Interactive Stat Cards** | Clickable Cards + Live Queue Drilldown | Click **Queued, Delivered, Failed, or Delivery Rate** to open a live drilldown panel. Inspect real pending jobs, verified deliveries, failure error logs with **Retry & Retry All Failed** actions, and mathematical delivery rate formulas. |
| **⭐ Star Emails** | PostgreSQL `campaigns.is_starred` + Optimistic UI | Clickable Gmail-style star icon, persistent across refreshes/restarts, dedicated Starred folder & filter tabs. |
| **🤖 Smart Compose Assistant** | Groq (Llama 3.3/3.1) + Gemini AI + LanguageTool | Gmail-style inline ghost text, <kbd>Tab</kbd> acceptance, <kbd>Esc</kbd> dismissal, real grammar/spelling/clarity fixes & 1-click AI rephrasing. |
| **⏱️ Deterministic Scheduler** | BullMQ Delayed Jobs + PostgreSQL `email_jobs` | Exact mathematical start time calculation per recipient: $\text{run\_at}_i = \text{start} + (i \times \text{delay})$. Survives server crashes. |
| **🔒 Concurrency & Delay Pacing** | Atomic Redis Lua Script + BullMQ `moveToDelayed` | Guarantees exact minimum spacing between consecutive sends for the same sender across concurrent workers without blocking sleeps or lock errors. |
| **🛡️ Distributed Rate Limiter** | Redis Atomic Counter (`INCR` + 3600s TTL) | Enforces hourly limits per sender; automatically rolls excess jobs to the next hour window with zero dropped emails. |
| **🔍 Real-Time Search** | Elasticsearch 8.15 cluster + PostgreSQL fallback | Instant fuzzy search across campaign subjects, bodies, recipient emails, and delivery statuses. |
| **📬 Reliable Email Dispatch** | Nodemailer + Ethereal SMTP / Production SMTP | Zero-config automatic sandbox preview URLs for local testing; custom SMTP support for SendGrid, SES, Mailgun. |

---

## 🏗️ System Architecture

```mermaid
flowchart TB
    subgraph Frontend["🖥️ FRONTEND WORKSPACE (Next.js 16 + Tailwind CSS)"]
        UI["Unified Outreach Dashboard\n• Scheduled / Sent / Failed / Starred Views\n• Real-Time Progress Polling (3.5s)\n• Contextual Elasticsearch Search"]
        AuthUI["Firebase Auth\n• Google OAuth 2.0\n• Session Token Refresh"]
        ComposeUI["Smart Compose Modal\n• Inline Ghost Text Editor\n• CSV / TXT Recipient Parser\n• 60-Minute Picker & Custom Interval Units"]
    end

    subgraph Backend["⚙️ BACKEND API & WORKER ENGINE (Express.js :5000)"]
        AuthMid["Auth Middleware\nFirebase Admin SDK Verification"]
        CampCtrl["Campaign Controller\n• CRUD & Uploads\n• Star Toggle Endpoint\n• Correlated Progress SQL"]
        SearchCtrl["Search Controller\nElasticsearch Engine"]
        QueueCtrl["Queue Controller\nBull Board (/admin/queues)"]
        SlackCtrl["Slack OAuth & Webhooks"]
        
        subgraph SmartComposeService["🧠 Smart Compose & AI Assistant"]
            LT["LanguageTool Engine\nGrammar, Spelling & Clarity"]
            GroqAI["Groq AI (Llama 3.3 70B / 3.1 8B)\nUltra-Fast Sub-150ms Completions"]
            GeminiAI["Google Gemini 1.5 Flash\nGenerative Outreach Rephraser"]
        end

        subgraph WorkerEngine["⚡ Distributed Queue Manager & Workers"]
            QueueMgr["BullMQ Queue (email-queue)\n• Deterministic Job IDs (email_<id>)\n• Worker Concurrency = 5"]
            Limiter["Rate Limit & Delay Engine\n• Redis Lua In-Flight Lock\n• Atomic Timestamp Pacing\n• Safe moveToDelayed Rescheduling"]
        end
    end

    subgraph DataStorage["🗄️ PERSISTENCE & DATA SERVICES"]
        PG[("🐘 PostgreSQL 16\n• users\n• campaigns (is_starred)\n• recipients (status, sent_at)\n• email_jobs (run_at, status)\n• sender_profiles\n• slack_integrations\n• audit_events")]
        RD[("🔴 Redis 7 Broker\n• bull:email-queue:*\n• Atomic Lua Slot Keys\n• Hourly Rate Counters")]
        ES[("🔎 Elasticsearch 8.15\nreachinbox-campaigns Index")]
    end

    subgraph Outbound["📨 DISPATCH & NOTIFICATIONS"]
        SMTP["Outgoing SMTP Transport\n• Ethereal Mail (Preview URLs)\n• Production Custom SMTP"]
        SlackApp["Slack Workspace Channel\nRate Limit Breach Alerts"]
    end

    UI --> AuthMid
    ComposeUI --> SmartComposeService
    ComposeUI --> CampCtrl
    CampCtrl --> PG
    CampCtrl --> QueueMgr
    QueueMgr --> RD
    QueueMgr --> Limiter
    Limiter --> RD
    QueueMgr --> SMTP
    QueueMgr --> PG
    QueueMgr --> ES
    QueueMgr -.-> SlackApp
```

---

## ⏱️ Scheduling, Minimum Delay & Rate Limiting

### 1. Mathematical Delay Scheduling
When scheduling a campaign with $N$ recipients, the delivery time for recipient $i$ ($0 \le i < N$) is calculated deterministically:
$$\text{run\_at}_i = \text{scheduled\_at} + (i \times \text{delay\_seconds})$$
- Each recipient record is stored in PostgreSQL with its calculated `run_at` timestamp.
- Each BullMQ job is assigned a deterministic idempotency ID: `email_<recipient_id>`.
- If the server restarts, any pending jobs in the PostgreSQL `email_jobs` table are safely recovered and re-enqueued with remaining delay without creating duplicates.

### 2. Atomic Minimum Send Delay Pacing
To prevent spam penalties and enforce strict spacing between consecutive emails from the same sender across multiple concurrent workers (worker concurrency = 5):
1. **Atomic Lua Reservation**: Before dispatching, the worker runs an atomic Redis Lua script (`acquireSenderDispatchSlot`) checking both an in-flight execution lock and the sender's `lastsend` timestamp.
2. **Safe Rescheduling via BullMQ**: If another worker is actively transmitting or the required delay has not elapsed, the script calculates the exact remaining `waitMs`.
3. The worker invokes `await job.moveToDelayed(Date.now() + waitMs, token)` and throws BullMQ's native `DelayedError`. This moves the job back into BullMQ's delayed state **without holding active worker locks, avoiding lock timeouts, and without blocking sleeps**.
4. Upon successful SMTP dispatch, `releaseSenderDispatchSlot` updates the `lastsend` key to the completion timestamp and clears the lock.

### 3. Hourly Rate Limiting & Zero-Drop Rollover
- Configurable per-sender hourly limit (default: 40 emails/hour, customizable up to 200).
- Backed by atomic Redis sliding counter: `ratelimit:sender:<email>:<YYYYMMDDHH>`.
- When a sender hits their limit:
  - The job is postponed to the start of the next hour window via `moveToDelayed`.
  - A notification alert is dispatched to any connected Slack channel.
  - Zero emails are dropped.

---

## ✅ Feature Checklists

### Backend Engineering Checklist
- [x] **Firebase Admin Authentication**: ID token verification middleware with user extraction and dev mock fallback.
- [x] **PostgreSQL Relational Schema**: 7 relational tables (`users`, `campaigns`, `recipients`, `email_jobs`, `sender_profiles`, `slack_integrations`, `audit_events`) with indexes and foreign keys.
- [x] **Recipient Status Persistence**: Individual recipient status tracked in PostgreSQL (`queued`, `sent`, `failed`) with exact `sent_at` timestamps.
- [x] **Accurate Campaign Progress Aggregation**: Correlated SQL subqueries (`WHERE r.campaign_id = campaigns.id`) calculate true `actual_sent` counts directly from the `recipients` table. BullMQ completion alone is never assumed to be delivery.
- [x] **Idempotency & Duplicate Prevention**: Unique deterministic BullMQ job IDs (`email_<recipient_id>`). In-flight verification in PostgreSQL prevents duplicate sends on retries.
- [x] **Atomic Minimum Delay Enforcement**: Redis Lua scripts ensure consecutive sends from the same sender respect $\ge 5$s (or custom seconds/minutes) spacing across all concurrent workers.
- [x] **Safe BullMQ Rescheduling**: Rescheduling handled cleanly via `job.moveToDelayed()` and `DelayedError`—no blocking sleeps, no lock loss.
- [x] **Hourly Rate Limiter**: Redis atomic window tracking with zero-drop rollover to the next hour.
- [x] **Worker Concurrency**: 5 concurrent BullMQ workers safely orchestrated without race conditions.
- [x] **Ethereal & Production SMTP**: Automatic Ethereal test account generation and live preview URL capture.
- [x] **Elasticsearch Full-Text Engine**: Campaign subjects, bodies, recipients, and statuses indexed in Elasticsearch 8.15 with PostgreSQL fallback.
- [x] **Bull Board Telemetry**: Web monitoring dashboard mounted at `/admin/queues`.
- [x] **Slack OAuth & Webhooks**: Slack OAuth 2.0 flow with rate limit alerts and graceful offline fallback.
- [x] **Smart Compose Backend Engine**: Multi-tier writing assistant combining LanguageTool, Groq (Llama 3.3/3.1), and Google Gemini Flash.

### Frontend Engineering Checklist
- [x] **Firebase Client Auth**: Google OAuth 2.0 and Email/Password authentication with persistent session state.
- [x] **Unified Outreach Dashboard**: Scheduled, Sent, Starred, and Failed folders with live metric counts.
- [x] **Real-Time Progress Polling**: Dynamic background polling (3.5s interval for active campaigns) updating `X/Y sent` progress counters in real time.
- [x] **Star Emails System**: Clickable Gmail-style star icon, optimistic UI updates, persistent in PostgreSQL (`campaigns.is_starred`), dedicated Starred filter and sidebar badge.
- [x] **Gmail-Style Smart Compose Assistant**:
  - Dual-layer synchronized inline ghost text.
  - <kbd>Tab</kbd> acceptance inserting suggestion and moving caret to end.
  - Normal <kbd>Tab</kbd> focus traversal when no suggestion is active.
  - Typing or <kbd>Esc</kbd> dismisses suggestion without altering user text.
  - LanguageTool grammar and spelling error badges.
  - 1-Click AI tone transformations: Professional, Concise, Friendly.
- [x] **Compose Campaign Modal**:
  - Multi-step wizard (Compose → Review & Schedule).
  - Recipient input via text or drag-and-drop file upload.
  - Support for CSV and TXT formats with header mapping (`email`, `first_name`, `company`) and deduplication.
  - Template personalization token preview (`{{first_name}}`, `{{company}}`).
  - 60-Minute Start Time Selector (00 to 59) with 12h (AM/PM) and 24h modes.
  - Editable Send Interval presets (`5s`, `1m`, `2m`, `3m`, `5m`, `10m`) and custom input with `min`/`sec` unit selector.
  - Configurable Hourly Rate Limit (1 to 200).
- [x] **Campaign & Recipient Detail Modal**:
  - Full recipient list with status pills (`Sent`, `Scheduled`, `Failed`).
  - Individual delivery timestamps and direct clickable Ethereal preview links.

---

## 🚀 Quickstart Guide

### Prerequisites
- **Node.js**: v20 or higher
- **pnpm**: v10 or higher (`npm install -g pnpm`)
- **Docker Desktop** (for PostgreSQL, Redis, and Elasticsearch)

---

### Step 1: Clone and Install Dependencies

**Bash (Linux/macOS):**
```bash
git clone https://github.com/KISHORE0709-LEO/ReachInbox.git
cd ReachInbox
pnpm install
```

**PowerShell (Windows):**
```powershell
git clone https://github.com/KISHORE0709-LEO/ReachInbox.git
Set-Location ReachInbox
pnpm install
```

---

### Step 2: Configure Environment Variables

Copy the template file to `.env.local`:

**Bash:**
```bash
cp .env.example .env.local
```

**PowerShell:**
```powershell
Copy-Item .env.example .env.local
```

Populate your `.env.local` settings:
```env
# ─── Firebase Auth (Client-side) ─────────────────────────────────────────────
NEXT_PUBLIC_FIREBASE_API_KEY=your_firebase_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=reachinbox-c4fac.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=reachinbox-c4fac
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=reachinbox-c4fac.firebasestorage.app
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=566242044686
NEXT_PUBLIC_FIREBASE_APP_ID=1:566242044686:web:fed065ed64bac6f837455f

# ─── Backend & Server Configuration ──────────────────────────────────────────
PORT=5000
EXPRESS_PORT=5000
NEXT_PUBLIC_EXPRESS_API_URL=http://localhost:5000
FRONTEND_URL=http://localhost:3000

# ─── PostgreSQL Database ─────────────────────────────────────────────────────
PG_HOST=127.0.0.1
PG_PORT=5432
PG_DB=reachinbox_db
PG_USER=postgres
PG_PASSWORD=postgres

# ─── Redis & Distributed Queue ───────────────────────────────────────────────
REDIS_URL=redis://127.0.0.1:6379
WORKER_CONCURRENCY=5

# ─── Elasticsearch Engine ────────────────────────────────────────────────────
ELASTICSEARCH_URL=http://localhost:9200

# ─── SMTP (Leave blank to generate Ethereal preview URLs automatically) ───────
SMTP_HOST=smtp.ethereal.email
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=

# ─── AI Providers (Smart Compose & Outreach Rewriting) ────────────────────────
GROQ_API_KEY=gsk_your_groq_api_key
GEMINI_API_KEY=your_gemini_api_key

# ─── Slack Alerting (Optional) ───────────────────────────────────────────────
SLACK_CLIENT_ID=your_slack_app_client_id
SLACK_CLIENT_SECRET=your_slack_app_client_secret
SLACK_REDIRECT_URI=http://localhost:5000/api/slack/callback
```

> [!NOTE]
> **Ethereal Mail**: If `SMTP_USER` and `SMTP_PASS` are left empty, ReachInbox automatically creates a test account with Ethereal Email on the fly. Live preview links are printed to the backend console and clickable in the Campaign Details modal!

---

### Step 3: Start Infrastructure with Docker

**Bash & PowerShell:**
```powershell
docker compose up -d
```

Verify the three containers are running:
```powershell
docker ps
```
You should see:
* `reachinbox_postgres` (Port 5432)
* `reachinbox_redis` (Port 6379)
* `reachinbox_elasticsearch` (Port 9200)

---

### Step 4: Start the Backend Service

In your first terminal:
```powershell
pnpm run backend
```
The server will:
1. Connect to Redis & Elasticsearch.
2. Automatically run PostgreSQL schema migrations (`users`, `campaigns`, `recipients`, `email_jobs`, `sender_profiles`, `slack_integrations`, `audit_events`).
3. Launch the BullMQ worker engine with concurrency of 5.
4. Mount the live **Bull Board** monitor at `http://localhost:5000/admin/queues`.

---

### Step 5: Start the Frontend Application

In your second terminal:
```powershell
pnpm run dev
```
Open **http://localhost:3000** in your browser. Sign in using Google OAuth 2.0 or test credentials.

---

## 💬 Slack Integration & Graceful Fallback

ReachInbox supports notifying your team in Slack when a sender hits their configured hourly quota.

### Setting Up Slack OAuth
1. Go to the [Slack API Dashboard](https://api.slack.com/apps) and create a new App.
2. Under **OAuth & Permissions**, add the Redirect URL:
   `http://localhost:5000/api/slack/callback`
3. Add Bot Token Scopes: `chat:write` and `incoming-webhook`.
4. Copy your **Client ID** and **Client Secret** into `.env.local`:
   ```env
   SLACK_CLIENT_ID=your_client_id
   SLACK_CLIENT_SECRET=your_client_secret
   SLACK_REDIRECT_URI=http://localhost:5000/api/slack/callback
   ```
5. In the ReachInbox dashboard, navigate to **Settings → Integrations** and click **Connect Slack**.

### Graceful Disconnected Behavior
If Slack is **not configured** or disconnected:
- ReachInbox logs an informative note: `[Slack] No active webhook configured; skipping alert`.
- The rate limiter continues normal execution, rolling delayed jobs to the next hour with zero errors or unhandled exceptions.

---

## 🧪 Verification & Audit Tests

ReachInbox includes automated test suites covering every aspect of the system.

### 1. Delivery & Delay Pacing Verification (5 Recipients, 5-Second Delay)
```powershell
npx tsx scripts/verify-delivery-and-delay.ts
```
Creates a live campaign with 5 recipients, 5-second delay, and sender concurrency. Verifies:
* Exactly 5/5 recipients marked `sent` in PostgreSQL with delivery timestamps.
* Consecutive sends strictly respect the $\ge 5$s interval (e.g., 6.47s, 5.02s, 10.21s, 7.70s).
* Dashboard progress derived from database (`sent_count: 5`, `actual_sent: 5`, status: `completed`).
* Custom minute interval parsing (e.g., 2m → 120s, 5m → 300s).

### 2. Comprehensive System Audit (20 Tests)
```powershell
pnpm run audit
```
Validates:
* PostgreSQL schema migrations (all 7 tables).
* Redis connectivity and telemetry ping.
* BullMQ queue state and concurrency (concurrency = 5).
* Elasticsearch cluster health and search index.
* CSV/TXT parsing and duplicate stripping.
* Hourly rate limit enforcement and rescheduling.
* Minimum send delay spacing.
* Ethereal SMTP dispatch and preview URL generation.
* API endpoints, Bull Board, and restart persistence.

### 3. Star Emails & Smart Compose Verification Suite (13 Tests)
```powershell
pnpm run test:star-compose
```
Validates:
* Database persistence of `is_starred` in PostgreSQL.
* Delivery status preservation when starring/unstarring.
* Filtered queries by starred status.
* Real spelling correction with LanguageTool (`exmaple` → `example`, `teh` → `the`).
* Real grammar correction (`I has` → `have`).
* Natural outreach phrase continuation with ghost text.
* Clearer wording suggestions (`in order to` → `to`).
* Zero credential or secret leaks.

### 4. Requirement Fixes Verification Suite (6 Tests)
```powershell
pnpm run test:fixes
```
Validates:
* Template personalization with all fields populated.
* Subject line personalization.
* Safe handling of missing recipient fields.
* CSV parsing of multi-word headers (`First Name`, `Company Name`).
* Explicit delay configuration persistence in PostgreSQL.
* Shared Redis minimum delay protection against rapid successive dispatches.

### 5. Gmail-Style Experience & Attachments Suite (16 Tests)
```powershell
pnpm run test:gmail
```
Validates end-to-end:
* PostgreSQL schema migrations: `attachments` table, `campaigns.html_body`, `recipients.preview_url`, `recipients.error_detail`.
* File system disk persistence in `uploads/` surviving restarts.
* Nodemailer dispatch with HTML body and persistent attachments to Ethereal SMTP sandbox.
* Multipart attachment upload validation (MIME-types, 15MB limits, sanitization).
* Attachment linking to campaign and metadata storage in PostgreSQL.
* Personalized variable resolution (`{{first_name}}`, `{{company}}`) in both plaintext and formatted HTML bodies.
* Per-recipient delivery audit reporting with Ethereal preview links and error logs.
* Interactive statistic cards data derivation and mathematical Delivery Rate formula accuracy.

---

## 📎 Email Attachments Architecture & Storage

ReachInbox provides enterprise-grade attachment support built for high reliability and persistence across service restarts:

1. **Storage Location**: Attachments are stored on disk under the persistent `uploads/` directory with secure UUID-based filenames (`<uuid>-<sanitized_name>`).
2. **Database Tracking**: The PostgreSQL `attachments` table records `id`, `campaign_id`, `user_uid`, `original_name`, `stored_name`, `file_path`, `mime_type`, and `file_size`.
3. **Queue & Worker Integration**: When BullMQ workers process scheduled dispatches, they dynamically query PostgreSQL for associated attachments. Files are streamed directly through Nodemailer to Ethereal/SMTP.
4. **Security & Validation**: 
   - Files are validated on both frontend (instant validation) and backend.
   - Prohibited executable extensions (`.exe`, `.bat`, `.cmd`, `.sh`, `.vbs`, etc.) are rejected with HTTP 400.
   - Max file size: 15 MB per file.
   - Safe authenticated download and inline preview routes (`/api/attachments/:id/download`, `/api/attachments/:id/preview`).

---

## 📡 API Endpoints Reference

All protected endpoints accept a Firebase ID Token in the header:  
`Authorization: Bearer <Firebase_ID_Token>`

### Campaign Endpoints
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/campaigns` | List campaigns with live recipient counts (`?status=starred`, `?page=1`) |
| `GET` | `/api/campaigns/:id` | Get single campaign with full recipient list, statuses, and attachments |
| `POST` | `/api/campaigns` | Schedule campaign with JSON recipients, HTML body, attachments, and custom interval |
| `POST` | `/api/campaigns/upload` | Schedule campaign with CSV / TXT multipart file, HTML body, and attachments |
| `PATCH` | `/api/campaigns/:id/star` | **Toggle or persist starred status in PostgreSQL** |
| `PATCH` | `/api/campaigns/:id/pause` | Pause active campaign execution |
| `PATCH` | `/api/campaigns/:id/resume` | Resume paused campaign |

### Attachment Endpoints
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/attachments/upload` | Upload multiple files (PDF, images, docs, archives up to 15MB) |
| `GET` | `/api/attachments/:id/download` | Securely download attachment with original filename |
| `GET` | `/api/attachments/:id/preview` | Inline preview for images and PDF documents |

### Writing Assistant & Smart Compose
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/writing-assistant` | Inline suggestions, grammar/spelling fixes, and ghost text |
| `POST` | `/api/writing-assistant/rephrase` | **AI Polish with chosen tone** (`professional`, `concise`, `friendly`) |
| `POST` | `/api/smart-compose` | Alias endpoint for inline completions |

### Queue Telemetry, Drilldown & Actions
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/queue/stats` | Real-time BullMQ telemetry (waiting, active, delayed, completed, failed) |
| `GET` | `/api/queue/jobs` | Retrieve recent queue jobs with execution metadata (`?category=queued\|delivered\|failed`) |
| `POST` | `/api/queue/retry/:id` | **Retry an individual failed job** |
| `POST` | `/api/queue/retry-all-failed` | **Bulk retry all failed jobs** |
| `GET` | `/admin/queues` | **Live Bull Board web visualizer dashboard** |
| `GET` | `/api/search?q=query` | Real-time full-text search across campaigns via Elasticsearch |

### Integrations & Profile
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/me` | Upsert and synchronize authenticated user profile |
| `GET` | `/api/sender-profiles` | List user's verified sender identities |
| `POST` | `/api/sender-profiles` | Register a new sender address |
| `DELETE` | `/api/sender-profiles/:id` | Remove a sender profile |
| `GET` | `/api/slack/status` | Current Slack workspace integration status |
| `GET` | `/api/slack/oauth-url` | Generate Slack authorization URL |
| `POST` | `/api/slack/disconnect` | Disconnect Slack channel |
| `POST` | `/api/slack/test` | Trigger a test Slack rate-limit alert |

---

## ⚠️ Known Limitations

1. **Elasticsearch Docker Memory**: Elasticsearch 8 requires ~1 GB of RAM in Docker. On low-memory machines, ensure Docker Desktop has at least 4 GB total allocated memory. If Elasticsearch is unreachable, the search API falls back automatically to PostgreSQL `ILIKE` pattern matching.
2. **Ethereal Mail Delivery**: Ethereal is an SMTP sandbox. Messages sent through Ethereal are not delivered to real inboxes; they are safely captured on `ethereal.email` and viewable via the preview URLs in terminal logs and the Campaign Details modal.
3. **Redis Volatility**: Rate limit sliding counters and dispatch locks are stored in Redis. If Redis is restarted without persistent volume mounting (RDB or AOF), current hourly rate limit counters reset.
4. **LanguageTool Public API Rate Limits**: The built-in grammar checker connects to LanguageTool's public API. In high-frequency typing environments, requests are debounced by 400ms to stay within rate limits.

---

<div align="center">

**ReachInbox Platform — High-Reliability Outreach Engine**  
*Cloud-hosted state · Concurrency-safe queue pacing · Real AI Smart Compose*

</div>
