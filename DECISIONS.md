# Architecture & Engineering Decisions (`DECISIONS.md`)

This document records the key engineering decisions, trade-offs, mocks, algorithms, and scaling limits for **FlowPilot**.

---

## 1. What Was Built vs. Skipped (and Why)

### Built (Complete End-to-End)
- **Authentication & RBAC:** Email/password signup and login with `bcryptjs` (cost 12), short-lived JWT access tokens (15m in memory), rotating httpOnly refresh tokens with token-family reuse detection, revocable logout, 15-minute single-use password reset tokens, and `user`/`admin` roles with admin user listing & account disable/enable.
- **Subscription Billing & Plan Enforcement:** Three tiers (`Free`, `Pro`, `Business`), server-side website count & schedule enforcement, clean `BillingProvider` abstraction supporting both Razorpay Test Mode and a signed Mock Billing Provider, raw-body HMAC-SHA256 webhook verification with `eventId` deduplication, and safe downgrade handling.
- **Live Website Audit Engine:** Syntax validation, DNS resolution, SSRF private/loopback/metadata IP rejection, live reachability check, `robots.txt` parsing & enforcement, homepage + up to 5 internal pages crawl (`axios` + `cheerio`), technical checks (`HTTPS`, status code, response time, page size, `<title>`, meta description, `H1`, image `alt`, internal links sample, `robots.txt`, `sitemap.xml`, `schema.org`), deterministic `0–100` scoring, and graceful failure recording.
- **Background Job Queue:** MongoDB-backed **Agenda** worker running scheduled and manual audits outside HTTP request handlers, with deterministic idempotency keys, atomic run locks, exponential backoff retries, and plan-based queue priorities (`Business` > `Pro` > `Free`).
- **Gemini AI Recommendations:** Analyzes only the persisted structured JSON audit report (never raw HTML) via Google Gemini (`gemini-3.1-flash-lite-preview`), producing prioritized fixes across SEO, speed, accessibility, and content for `Pro` and `Business` users.
- **Responsive Dashboard & CI:** Next.js App Router + Tailwind CSS dashboard covering all 5 required screens with optimistic create/toggle UI, loading/empty/error states, auto-polling active runs, Vitest unit/security tests, and GitHub Actions CI.

### Skipped / Mocked (with Rationale)
| Area | Choice | Why | Trade-off |
|---|---|---|---|
| **Payment Gateway** | `MockBillingProvider` active by default behind `BillingProvider` interface (auto-switches to `RazorpayBillingProvider` when `RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET` are set) | Razorpay's India merchant onboarding required personal/business PAN KYC before exposing test keys. | Slightly lower realism than an external hosted checkout page in default demo mode, mitigated by routing mock payments through the exact same HMAC-SHA256 signed webhook verifier and state-sync pipeline. |
| **Email Delivery** | `ConsoleMockEmailProvider` behind `EmailProvider` interface + dev reset link preview | Avoids paid SMTP/domain verification while letting reviewers test the single-use password reset flow immediately. | Does not deliver real emails in demo mode; swapping to Resend/Postmark/SMTP requires implementing one `send()` method. |
| **Core Web Vitals (PageSpeed Insights)** | Calls Google PageSpeed API when `PAGESPEED_API_KEY` is set; otherwise returns a clearly tagged `source: "mock"` heuristic derived from measured latency and HTML payload size. | Optional in spec; keeps local/demo audits fast (2–5s instead of 15–30s per URL) and avoids Google API quota exhaustion. | Heuristic LCP/CLS/INP values are approximations, clearly labeled `mock` in the UI and JSON report. |
| **Full-Stack TypeScript** | TypeScript on both Next.js frontend and Express backend (preferred MERN stack with TS) | Eliminates contract drift between frontend API types and Express services; catches queue/model type bugs at compile time. | Adds a fast `tsc` build step. |

---

## 2. Three Hardest Trade-Offs

### Trade-Off 1: Agenda (MongoDB-Only Queue) vs. BullMQ + Redis
- **Decision:** Used **Agenda v5** backed by the existing MongoDB database instead of BullMQ + Redis.
- **Why:** Keeps infrastructure single-datastore (MongoDB Atlas M0 free tier) with zero extra Redis provisioning or connection-limit headaches on free hosting, while still providing persistent jobs, locking (`lockLifetime`), recurring schedules, and native job priorities (`highest` / `normal` / `low`) for Business vs. Pro vs. Free plans.
- **Trade-Off:** MongoDB polling (`processEvery: "3 seconds"`) has higher latency and higher DB write amplification than Redis pub/sub streams. At high scale this becomes a bottleneck (see Section 5).

### Trade-Off 2: Single-Process Web + Worker vs. Split Worker Service
- **Decision:** Run the Agenda worker inside the Express backend process for free-tier deployment simplicity.
- **Why:** Free tiers on Render/Railway give one web service cleanly without paid background worker instances; running Agenda in-process guarantees scheduled and manual audits execute reliably out of the box.
- **Trade-Off:** CPU/network-heavy crawls share the Node event loop and memory with API traffic. Concurrency is intentionally capped (`concurrency: 3`, `maxConcurrency: 5`, 10s request timeout, 2MB HTML cap) to protect API responsiveness.

### Trade-Off 3: Synchronous URL Verification on Add vs. Async-Only Validation
- **Decision:** Perform DNS lookup, SSRF IP validation, and a live test HTTP GET (8s timeout) **before** saving a new website (`POST /api/v1/websites`), while moving the actual multi-page crawl and AI call to the background worker.
- **Why:** Immediately rejects typos, non-existent domains, and private/internal hosts with clear `400` errors before polluting the database or queue.
- **Trade-Off:** Adding a slow website takes 1–3s (covered by pending/optimistic UI in the dashboard).

---

## 3. How Core Systems Work

### 3.1 Idempotency & Retry Safety (Background Jobs)
1. **Deterministic Idempotency Key:**
   - Every scheduled audit computes `idempotencyKey = "${websiteId}:sched:${bucketIso}"`, where `bucketIso` floors the current timestamp to the website's schedule interval (`daily`, `hourly`, or `every_15m`).
   - `AuditRun` has a **unique MongoDB index** on `idempotencyKey`. If overlapping scheduler ticks or a restarted process attempts to enqueue the same window twice, MongoDB rejects the duplicate (`11000`) and the existing `AuditRun` is returned.
2. **Atomic Run Lock:**
   - When the worker picks up a `runId`, it runs an atomic `findOneAndUpdate({ _id: runId, status: { $in: ["queued", "running"] } }, { $set: { status: "running", startedAt: now }, $inc: { attempts: 1 } })`.
   - If a crashed worker restarts after the run already reached `completed` or `failed`, the update matches `0` documents and exits immediately as an idempotent no-op.
3. **Exponential Backoff & Crash Isolation:**
   - Transient failures (`TransientAuditError`: network errors, timeouts, 5xx) reschedule the **same** `AuditRun` back to `queued` with backoff (`15s`, `45s`, up to 3 attempts).
   - Permanent failures (e.g., `robots.txt` disallow, HTTP 403/429 crawler block, exhausted retries) mark the run `failed` with `errorMessage`, advance `nextRunAt`, and never crash the worker.
   - Gemini AI calls run **after** the audit report is persisted, with their own 3-attempt backoff on 429/5xx. If AI fails, the audit report remains saved and `aiError` is recorded.

### 3.2 Refresh Token Rotation & Reuse Detection
- **Access Token:** Short-lived JWT (`15m`) kept only in frontend JS memory (never `localStorage`, minimizing XSS token theft).
- **Refresh Token:** `7d` JWT stored in an `httpOnly`, `SameSite` cookie scoped to `/api/v1/auth`. Only its **SHA-256 hash** is stored in MongoDB (`RefreshToken`) alongside a `familyId`.
- **Rotation:** Every `POST /api/v1/auth/refresh` validates the cookie, verifies the hash exists and is unrevoked, issues a brand-new access + refresh pair in the same `familyId`, and marks the old DB record `revokedAt = now` with `replacedByTokenHash`.
- **Reuse Detection:** If a previously rotated (revoked) refresh token is presented again, FlowPilot assumes token theft and immediately revokes **every active token in that `familyId`**, forcing re-authentication.
- **Logout & Account Disable:** Logout revokes the current refresh token and clears the cookie; password reset or admin disabling revokes **all** refresh tokens for that user.

### 3.3 Webhook Sync & Downgrade Behavior
- **Authenticity:** `POST /api/v1/billing/webhook` is mounted with `express.raw({ type: "application/json" })` **before** `express.json()` so HMAC-SHA256 verification (`timingSafeEqual`) operates on exact raw request bytes.
- **Idempotency:** Every processed webhook inserts a unique `eventId` into `BillingEvent`. Duplicate deliveries from the gateway short-circuit safely without double-applying state transitions.
- **Events Handled:** `payment.captured` / `payment.succeeded`, `plan.changed` / `subscription.updated`, `subscription.cancelled`, and `payment.failed` (sets `subscriptionStatus = "past_due"` without erroneously granting the unpaid upgrade).
- **Downgrade Policy (e.g., Business with 40 websites → Free with limit 1):**
  - FlowPilot **never deletes** websites or historical audit runs on downgrade.
  - It queries active websites sorted by `createdAt` descending, keeps the most recent `maxWebsites` site(s) active (`1` on Free, `10` on Pro), and sets all remaining excess sites to `isActive: false`, `pausedByDowngrade: true`.
  - Remaining active sites also have their `schedule` clamped to the new plan's shortest allowed interval (e.g., `every_15m` → `daily` on Free). If the user upgrades again later, they can resume paused sites with full history intact.

---

## 4. Website Audit Scoring Logic (`0–100`)

Implemented deterministically in `backend/src/services/auditService.ts` (`buildScoredAuditReport`):

$$\text{Overall Score} = \text{round}(0.30 \times \text{SEO} + 0.25 \times \text{Performance} + 0.20 \times \text{Accessibility} + 0.25 \times \text{Technical})$$

Each category starts at `100` and deducts weighted penalties (clamped `0–100`):
- **SEO (30%):** Missing/short `<title>` (`-15/page`, max `-30`), missing `<meta name="description">` (`-10/page`, max `-25`), missing or multiple `<h1>` tags (`-8/page`, max `-20`), missing `sitemap.xml` (`-10`), missing `schema.org` JSON-LD/microdata (`-15`).
- **Performance (25%):** Avg response time > `1800ms` (`-40`) or > `800ms` (`-20`); avg HTML payload > `500KB` (`-30`) or > `200KB` (`-12`).
- **Accessibility (20%):** Missing image `alt` ratio (up to `-45`), missing `<html lang>` (`-20`), missing responsive viewport meta (`-15`).
- **Technical (25%):** Non-HTTPS (`-40`), crawled 4xx/5xx pages (`-20/page`, max `-40`), missing `robots.txt` (`-15`).

---

## 5. Scaling to 10,000 Users — First Bottleneck & Evolution Plan

### Estimated Load at 10,000 Users
Assuming an average of 3 active websites per user (30,000 websites) with mixed Daily/Hourly/15-min schedules, the platform would execute **~500,000–1,000,000 page crawls per day** (~10–25 audit runs/second at peak) plus Gemini AI calls for paid tiers.

### What Breaks First (The #1 Bottleneck)
**The in-process Agenda worker + MongoDB job-queue polling (`agendaJobs`) combined with shared Node.js crawler concurrency will saturate first** — well before Express API routes or MongoDB user lookups do:
1. **MongoDB Write/Lock Contention:** Agenda polls and updates `agendaJobs` documents (`findOneAndUpdate` locks) in the same primary MongoDB instance serving user reads/writes. At dozens of jobs/second, lock contention and IOPS spikes degrade API latency.
2. **Event-Loop & Memory Pressure:** `cheerio` HTML parsing across thousands of pages inside the API server process causes GC pauses and memory spikes, slowing down dashboard requests.
3. **External Rate Limits:** A single outbound IP crawling 30k domains hits WAF/CDN blocks, and a single free-tier Gemini API key hits requests-per-minute (RPM) quotas immediately.

### Step-by-Step Scaling Path
1. **Decouple Workers from API:** Move the audit worker into horizontally scalable stateless worker containers; keep Express purely for HTTP/webhooks.
2. **Migrate Queue from Agenda → BullMQ + Redis:** Redis handles tens of thousands of prioritized delayed jobs/second with minimal latency, freeing MongoDB for primary application data.
3. **Separate Crawl & AI Stages into Two Queues:** `crawl-queue` (high concurrency, per-domain rate limiting) feeds `ai-queue` (strict token-bucket rate limiter matching paid Gemini/Vertex quotas + caching identical report fingerprints).
4. **MongoDB Indexing, Archival & TTL:** Move bulky historical `AuditRun.report.pages` payloads older than 90 days to object storage (S3/R2) keeping lightweight summary docs in MongoDB; add read replicas for dashboard analytics.
5. **Egress & Bot Hygiene:** Use dedicated static egress IPs with documented `FlowPilotBot` reverse DNS and conditional HTTP (`If-None-Match` / `ETag`) to skip unchanged pages.
