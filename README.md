# FlowPilot — Automated Website Audits & AI Performance Insights

FlowPilot is a full-stack subscription SaaS built with the MERN + Next.js stack. Users sign up, pick a subscription plan (**Free**, **Pro**, or **Business**), add real public websites, and let an idempotent background worker crawl and audit each site on a schedule. For **Pro** and **Business** plans, Google Gemini analyzes the saved structured audit JSON (never raw HTML) and produces prioritized SEO, speed, accessibility, and content recommendations.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 16 (App Router, TypeScript) + Tailwind CSS v4 + Lucide Icons |
| **Backend** | Node.js 22 + Express + TypeScript (`routes → controllers → services → data`) |
| **Database** | MongoDB + Mongoose |
| **Background Jobs** | Agenda (MongoDB-backed persistent queue with priority & locking) |
| **Website Audit** | `axios` + `cheerio` + `robots.txt` parser + SSRF-safe DNS validator |
| **AI Suggestions** | Google Gemini API (`gemini-3.1-flash-lite-preview`, free tier) |
| **Billing** | `BillingProvider` interface supporting **Razorpay Test Mode** & **Mock Billing Provider** (HMAC-SHA256 signed webhooks) |
| **CI** | GitHub Actions (`.github/workflows/ci.yml` — lint, typecheck, unit tests, builds) |

---

## Quick Start (Local Setup in Under 10 Minutes)

### Prerequisites
- **Node.js 20+** (tested on Node 22 LTS)
- **MongoDB** (local `mongodb://127.0.0.1:27017/flowpilot` OR free **MongoDB Atlas M0** URI)
- **Free Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey) *(optional if testing Free plan only)*

### 1. Clone & Configure Backend
```bash
cd backend
npm install
```

Create `backend/.env`:
```env
NODE_ENV=development
PORT=5000
FRONTEND_URL=http://localhost:3000
MONGODB_URI=mongodb://127.0.0.1:27017/flowpilot
JWT_ACCESS_SECRET=replace-with-strong-32-char-secret
JWT_REFRESH_SECRET=replace-with-another-strong-32-char-secret
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_DAYS=7
RAZORPAY_WEBHOOK_SECRET=flowpilot_webhook_dev_secret
GEMINI_API_KEY=your-free-gemini-api-key
GEMINI_MODEL=gemini-3.1-flash-lite-preview
EXPOSE_DEV_RESET_LINK=true
```
*(Optional: add `RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET` to switch from the signed Mock Billing Provider to live Razorpay Test Mode, or `PAGESPEED_API_KEY` for live Google PageSpeed CWV.)*

### 2. Seed Demo & Admin Accounts
```bash
npm run seed
```
This creates two ready-to-use accounts:
- **Demo User (Pro Plan — AI Enabled):** `demo@flowpilot.dev` / `Demo@12345`
- **Admin Account (Business Plan + Admin Panel):** `admin@flowpilot.dev` / `Admin@12345`

### 3. Start Backend Server (Port 5000)
```bash
npm run dev
```
Verify health: `GET http://localhost:5000/health`

### 4. Configure & Start Frontend (Port 3000)
Open a second terminal:
```bash
cd frontend
npm install
echo "NEXT_PUBLIC_API_URL=http://localhost:5000/api/v1" > .env.local
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

---

## Subscription Plans & Server-Side Limits

| Plan | Price (Test Mode) | Active Websites | Shortest Schedule | AI Suggestions | Queue Priority |
|---|---|---|---|---|---|
| **Free** | ₹0 / mo | 1 | Daily | No (audit report only) | Low (`0`) |
| **Pro** | ₹999 / mo | 10 | Hourly | Yes (Gemini AI) | Normal (`10`) |
| **Business** | ₹2,999 / mo | Unlimited | Every 15 min | Yes (Gemini AI) | Highest (`20`) |

All plan limits are enforced on the Express backend (`403 Forbidden` if bypassed via API).

### Testing Payments (Zero Setup)
- **Mock Billing Provider (default):** Go to **Dashboard → Billing & Plan**, click **Switch to Pro** or **Switch to Business**, and use the Test Checkout modal to test both **Pay Now (Simulate Success)** and **Simulate Payment Failed Webhook**. Both flows emit real HMAC-SHA256 signed webhook payloads verified by the webhook handler.
- **Razorpay Test Mode (optional):** Add `RAZORPAY_KEY_ID` (`rzp_test_...`) and `RAZORPAY_KEY_SECRET` to `backend/.env` (and `NEXT_PUBLIC_RAZORPAY_KEY_ID` to `frontend/.env.local`). FlowPilot automatically switches to Razorpay Checkout and verifies `razorpay_signature` + `x-razorpay-signature` webhooks.

---

## Testing & Verification

### Backend Tests, Lint & Build
```bash
cd backend
npm run lint
npm run typecheck
npm test
npm run build
```

### Frontend Lint & Build
```bash
cd frontend
npm run lint
npm run build
```

### Suggested End-to-End Walkthrough
1. Sign up on `/signup` → redirects to `/login` → log in to `/dashboard`.
2. Try adding a fake domain (`https://nonexistent-xyz-999.com`) → rejected with DNS error.
3. Add two real websites (e.g., `https://example.com`, `https://nodejs.org`) on a Pro/Business plan.
4. Watch the Agenda background worker crawl homepage + up to 5 internal pages, save the structured JSON report (`0–100`), and attach Gemini AI recommendations.
5. Upgrade/downgrade in **Billing & Plan** and verify excess active websites are safely paused (never deleted) on downgrade.
6. Log in as `admin@flowpilot.dev` to open **Admin Panel** (`/dashboard/admin`) and disable/enable user accounts.

---

## Deployment Notes (Free Tier)
- **Frontend (Vercel):** Set root directory to `frontend` and env var `NEXT_PUBLIC_API_URL=https://<your-backend-url>/api/v1`.
- **Backend (Render / Railway):** Set root directory to `backend`, build command `npm install --include=dev && npm run build`, start command `npm start`, and configure `MONGODB_URI` (Atlas M0), `FRONTEND_URL` (your Vercel URL), `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `GEMINI_API_KEY`, and `RAZORPAY_WEBHOOK_SECRET`.

---

## Additional Documentation
- [`DECISIONS.md`](./DECISIONS.md) — Architecture choices, 3 hardest trade-offs, idempotency, token rotation, webhook sync, scoring formula, and scaling to 10k users.
- [`SECURITY.md`](./SECURITY.md) — Security controls implemented and known gaps.
