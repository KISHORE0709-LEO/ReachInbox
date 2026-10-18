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

**A high-reliability, enterprise-grade cold outreach platform featuring distributed queue pacing, Gmail-style Smart Compose powered by Groq & Gemini AI, real-time Elasticsearch indexing, and persistent email starring.**

[Quickstart](#-quickstart-guide) • [System Architecture](#-system-architecture) • [Smart Compose AI](#-smart-compose-assistant-ai--grammar) • [Star Emails](#-star-emails-system) • [Rate Limiter & Worker Engine](#-precision-scheduling--rate-limiting) • [API Reference](#-api-endpoints-reference) • [Verification Tests](#-verification--audit-tests)

</div>

---

## 🌟 Platform Highlights

| Core Capability | Implementation & Technology | Highlights |
| :--- | :--- | :--- |
| **⭐ Star Emails** | PostgreSQL `campaigns.is_starred` + Optimistic UI | Clickable Gmail-style star icon, persistent across refreshes/restarts, dedicated Starred folder & filter tabs. |
| **🤖 Smart Compose Assistant** | Groq (Llama 3.3/3.1) + Gemini AI + LanguageTool | Gmail-style inline ghost text, <kbd>Tab</kbd> acceptance, <kbd>Esc</kbd> dismissal, real grammar/spelling/clarity fixes & 1-click AI rephrasing. |
| **⏱️ Deterministic Scheduler** | BullMQ Delayed Jobs + In-place wait | Calculated mathematical delay per recipient: $\text{run\_at}_i = \text{start} + (i \times \text{delay})$. Survives server crashes. |
| **🛡️ Distributed Rate Limiter** | Redis Atomic Counter (`INCR` + 3600s TTL) | Enforces hourly limits per sender; automatically rolls excess jobs to the next hour with zero dropped emails. |
| **🔒 Minimum Delay Spacing** | Redis Sender Timestamp tracker | Guarantees exact spacing between consecutive emails from the same sender, preventing spam-filter penalties. |
| **🔍 Real-Time Search** | Elasticsearch 8.15 cluster + PostgreSQL fallback | Instant fuzzy search across campaign subjects, bodies, recipient emails, and delivery statuses. |
| **📊 Queue Monitor & Bull Board** | Bull Board UI mounted at `/admin/queues` | Live telemetry strip, worker concurrency monitor, active/delayed/completed counters, and manual retry controls. |
| **📬 Reliable Email Dispatch** | Nodemailer + Ethereal SMTP / Production SMTP | Zero-config automatic sandbox preview URLs for local testing; custom SMTP support for SendGrid, SES, Mailgun. |
| **💬 Slack Alerting** | Slack OAuth 2.0 + Incoming Webhook service | Automated notification dispatches when senders reach their configured hourly quota. |

---

## 🏗️ System Architecture

```mermaid
flowchart TB
    subgraph Frontend["🖥️ FRONTEND WORKSPACE (Next.js 16 + Tailwind CSS)"]
        UI["Unified Outreach Dashboard\n• Scheduled / Sent / Failed / Starred Views\n• Real-Time Metrics & Contextual Search"]
        AuthUI["Firebase Auth\n• Google OAuth 2.0\n• Session Token Refresh"]
        ComposeUI["Smart Compose Modal\n• Inline Ghost Text Editor\n• CSV / TXT Recipient Parser\n• Date & 12h/24h Time Picker"]
    end

    subgraph Backend["⚙️ BACKEND API & WORKER ENGINE (Express.js :5000)"]
        AuthMid["Auth Middleware\nFirebase Admin SDK Verification"]
        CampCtrl["Campaign Controller\n• CRUD & Uploads\n• Star Toggle Endpoint"]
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
            Limiter["Rate Limit & Delay Engine\n• Minimum Delay: lastsend:sender:<email>\n• Hourly Cap: ratelimit:sender:<email>:<hour>"]
        end
    end

    subgraph DataStorage["🗄️ PERSISTENCE & DATA SERVICES"]
        PG[("🐘 PostgreSQL 16\n• users\n• campaigns (is_starred)\n• recipients\n• email_jobs\n• sender_profiles\n• slack_integrations\n• audit_events")]
        RD[("🔴 Redis 7 Broker\n• bull:email-queue:*\n• Atomic INCR Rate Keys\n• Delay Timestamps")]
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

## 🧠 Smart Compose Assistant (AI & Grammar)

ReachInbox includes a **Gmail-style inline writing assistant** built directly into the Compose Campaign message body editor. It blends real-time grammar checking with high-speed LLM inference.

```mermaid
sequenceDiagram
    autonumber
    actor User as ✍️ User (Typing)
    participant Editor as 📝 Smart Compose Editor
    participant API as 🚀 Express API (:5000)
    participant Engine as 🧠 Smart Compose Service
    participant LT as 📘 LanguageTool API
    participant AI as ⚡ Groq / Gemini AI

    User->>Editor: Types message (e.g., "Looking forward to hearing ")
    Editor->>Editor: 400ms Debounce Timer
    Editor->>API: POST /api/writing-assistant { text, cursorPosition }
    API->>Engine: getWritingSuggestions(text, pos)
    
    par Parallel Language & AI Inspection
        Engine->>LT: Check grammar, spelling, conciseness
        LT-->>Engine: Grammar & spelling fixes (e.g., "teh" -> "the", "has" -> "have")
    and
        Engine->>AI: Predict natural professional continuation
        AI-->>Engine: Ghost continuation (e.g., "from you soon.")
    end

    Engine-->>API: { activeGhost, suggestions, provider }
    API-->>Editor: Render suggestions
    Editor->>Editor: Render inline faint gray ghost text: "from you soon. [Tab]"

    alt User accepts suggestion
        User->>Editor: Presses [Tab]
        Editor->>Editor: Inserts suggestion, positions caret at end, clears ghost
    else User dismisses suggestion
        User->>Editor: Presses [Esc] or continues typing
        Editor->>Editor: Immediately dismisses ghost without altering text
    end
```

### Key Capabilities:
1. **Gmail-Style Ghost Overlay**: Dual-layer synchronized mirror renders ghost completions seamlessly beside the caret.
2. **Tab Key Acceptance**: Pressing <kbd>Tab</kbd> accepts the active suggestion immediately. When no suggestion is active, <kbd>Tab</kbd> retains standard browser focus navigation to the next field.
3. **Typing & Escape Dismissal**: The user's original text is **never changed automatically**. Typing continues uninterrupted or pressing <kbd>Esc</kbd> clears the suggestion.
4. **Real Writing Engine**:
   - **LanguageTool API** detects subject-verb agreement errors, wrong articles, typos, and style issues.
   - **Groq AI (`llama-3.1-8b-instant` / `llama-3.3-70b-versatile`)** provides sub-150ms next-phrase predictions.
   - **Google Gemini AI (`gemini-1.5-flash`)** provides generative continuation.
5. **1-Click AI Polish & Rephrasing**: Includes quick tone transformation buttons:
   - 👔 **Professional**: Executive-ready cold outreach phrasing.
   - ⚡ **Concise**: Shortens text by 30-50% while preserving personalization tokens (`{{first_name}}`, `{{company}}`).
   - 😊 **Friendly**: Warm, personable, and approachable tone.

---

## ⭐ Star Emails System

```mermaid
stateDiagram-v2
    [*] --> Scheduled: Campaign Created
    Scheduled --> Processing: Worker awakens at run_at
    Processing --> Sent: SMTP dispatch verified
    Processing --> Failed: Invalid address / bounce

    state "⭐ Starred State (Orthogonal Flag)" as StarredState {
        Unstarred --> Starred: Click Star Icon (PATCH /api/campaigns/:id/star)
        Starred --> Unstarred: Click Star Icon (is_starred = false)
    }

    note right of StarredState
        • Persisted in PostgreSQL campaigns.is_starred
        • Dedicated index: idx_campaigns_starred
        • Does NOT modify delivery status
        • Survives refreshes, logouts & restarts
    end note
```

- **Interactive Star Icon**: Rendered beside every campaign row in Scheduled, Sent, and Failed views.
- **Database Persistence**: Updates `campaigns.is_starred = TRUE/FALSE` in PostgreSQL.
- **Dedicated Starred Views**:
  - **Sidebar Section**: Quick access to all starred campaigns with live counter badge.
  - **Filter Tabs**: Toggle between **All**, **Today**, and **Starred ⭐** directly within Scheduled and Sent views.
- **Delivery Independence**: Starring an email has zero impact on worker dispatch, delivery timing, or rate limits.

---

## ⏱️ Precision Scheduling & Rate Limiting

```mermaid
flowchart TD
    Start([Campaign Scheduled with N Recipients]) --> CalcDelay["Calculate run_at for each recipient i:\nrun_at = scheduled_at + (i * delay_seconds)"]
    CalcDelay --> DBWrite["1. Atomic Write to PostgreSQL\n• campaigns table\n• recipients table\n• email_jobs table"]
    DBWrite --> QueueAdd["2. Register Delayed Job in BullMQ\n• Job ID: email_<recipient_id>\n• delay = run_at - now()"]
    
    QueueAdd --> WorkerWake["BullMQ Worker awakens when delay expires"]
    WorkerWake --> MinDelayCheck{"Has minimum delay passed\nsince sender's last dispatch?\n(Redis lastsend:sender:<email>)"}
    
    MinDelayCheck -- "No (waitMs remaining)" --> InPlaceWait["Wait in-place (await setTimeout)\nKeeps job lock active & prevents lock expiration"]
    InPlaceWait --> HourlyCheck
    MinDelayCheck -- "Yes" --> HourlyCheck{"Hourly limit reached?\nAtomic Redis INCR on\nratelimit:sender:<email>:<hour>"}
    
    HourlyCheck -- "Limit Exceeded" --> Reschedule["1. Zero-Drop Rollover: Postpone to next clock-hour window\n2. Send Alert to connected Slack Workspace"]
    HourlyCheck -- "Within Limit" --> Personalize["Personalize Email Template\n• {{first_name}} -> First Name\n• {{company}} -> Company Name\n• {{email}} -> Recipient Email"]
    
    Personalize --> SMTPDispatch["Send via SMTP Transport\n(Ethereal Test Mailbox or Production SMTP)"]
    SMTPDispatch --> DBUpdate["Update Records in PostgreSQL:\n• recipients.status = 'sent'\n• campaigns.sent_count += 1\n• audit_events logged"]
    DBUpdate --> ESIndex["Sync Updated Status to Elasticsearch Engine"]
    ESIndex --> Finish([Job Completed Successfully])
```

---

## 🚀 Quickstart Guide

### Prerequisites
- **Node.js**: v20 or higher
- **pnpm**: v12 or higher (`npm install -g pnpm`)
- **Docker Desktop** (for PostgreSQL, Redis, and Elasticsearch)

---

### Step 1: Clone and Install Dependencies
```bash
git clone https://github.com/KISHORE0709-LEO/ReachInbox.git
cd ReachInbox
pnpm install
```

---

### Step 2: Configure Environment Variables
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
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
PG_PASSWORD=your_postgres_password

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

---

### Step 3: Start Infrastructure with Docker
Launch PostgreSQL, Redis, and Elasticsearch containers with a single command:
```powershell
docker compose up -d
```

Verify all three containers are healthy:
```powershell
docker ps
```
You will see:
* `reachinbox_postgres` (Port 5432)
* `reachinbox_redis` (Port 6379)
* `reachinbox_elasticsearch` (Port 9200)

---

### Step 4: Start the Backend Service
In your first terminal:
```powershell
pnpm run backend
```
The server will automatically:
1. Connect to Redis & Elasticsearch.
2. Execute idempotent PostgreSQL migrations (`users`, `campaigns`, `recipients`, `email_jobs`, `slack_integrations`, `audit_events`).
3. Launch the BullMQ worker engine with concurrency of 5.
4. Mount the live **Bull Board** monitor at `http://localhost:5000/admin/queues`.

---

### Step 5: Start the Frontend Application
In your second terminal:
```powershell
pnpm run dev
```
Open **http://localhost:3000** in your browser. Sign in using Google OAuth 2.0 or email credentials.

---

## 🧪 Verification & Audit Tests

ReachInbox includes automated test suites covering every aspect of the system.

### 1. Star Emails & Smart Compose Verification Suite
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
* Security guarantee: zero internal secret leaks in responses.

### 2. Comprehensive System Audit (20 Tests)
```powershell
pnpm run audit
```
Validates:
* PostgreSQL schema migrations (all 7 tables).
* Redis connectivity and telemetry.
* BullMQ queue state and concurrency.
* Elasticsearch cluster health and search index.
* CSV/TXT parsing and duplicate stripping.
* Hourly rate limit enforcement and rescheduling.
* Minimum send delay spacing.
* Ethereal SMTP dispatch and preview URL generation.
* API endpoints, Bull Board, and restart persistence.

### 3. Bulk 20-Recipient Pacing Test
```powershell
pnpm run test:bulk
```
Executes a live 20-recipient blast with 5-second minimum delay, validating that exactly 20/20 emails are sent with zero duplicate sends and zero BullMQ lock errors.

---

## 📡 API Endpoints Reference

All protected endpoints require a Firebase ID Token in the header:  
`Authorization: Bearer <Firebase_ID_Token>`

### Campaign & Outreach Endpoints
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/campaigns` | List campaigns with live recipient counts (`?status=starred`, `?page=1`) |
| `GET` | `/api/campaigns/:id` | Get single campaign with full recipient list |
| `POST` | `/api/campaigns` | Schedule campaign with JSON recipients |
| `POST` | `/api/campaigns/upload` | Schedule campaign with CSV / TXT multipart file |
| `PATCH` | `/api/campaigns/:id/star` | **Toggle or persist starred status in PostgreSQL** |
| `PATCH` | `/api/campaigns/:id/pause` | Pause active campaign execution |
| `PATCH` | `/api/campaigns/:id/resume` | Resume paused campaign |

### Smart Compose & Writing Assistant
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/writing-assistant` | Analyze text for grammar, spelling, clarity, and inline ghost completions |
| `POST` | `/api/writing-assistant/rephrase` | **AI Polish text with chosen tone** (`professional`, `concise`, `friendly`) |
| `POST` | `/api/smart-compose` | Alias endpoint for inline completions |

### Queue Telemetry & Search
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/queue/stats` | Real-time BullMQ telemetry (waiting, active, delayed, completed, failed) |
| `GET` | `/api/queue/jobs` | Retrieve recent queue jobs with execution metadata |
| `GET` | `/admin/queues` | **Live Bull Board web visualizer dashboard** |
| `GET` | `/api/search?q=query` | Real-time full-text search across campaigns via Elasticsearch |

### User & Slack Integrations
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

## 🚢 Production Deployment

### Frontend Deployment (Vercel)
1. Push your repository to GitHub.
2. Import project into [Vercel](https://vercel.com).
3. Set environment variables:
   - `NEXT_PUBLIC_FIREBASE_*` (from Firebase Console)
   - `NEXT_PUBLIC_EXPRESS_API_URL` = `https://your-backend.onrender.com`
4. Deploy with Next.js 16 static optimization.

### Backend Deployment (Render / Railway)
1. Create a **Web Service** on [Render](https://render.com) or [Railway](https://railway.app).
2. Set Build Command: `pnpm install`
3. Set Start Command: `pnpm run backend`
4. Connect managed cloud databases:
   - **PostgreSQL**: [Neon](https://neon.tech) or [Supabase](https://supabase.com) (`DATABASE_URL=postgres://...`)
   - **Redis**: [Upstash](https://upstash.com) (`REDIS_URL=rediss://...`)
   - **Elasticsearch**: [Elastic Cloud](https://cloud.elastic.co) (`ELASTICSEARCH_URL=https://...`)
   - Add `GROQ_API_KEY` and `GEMINI_API_KEY`.

---

<div align="center">

**Built with pride for high-scale, reliable cold outreach.**  
*100% cloud-hosted state · Zero dropped emails · Real AI Smart Compose*

</div>
