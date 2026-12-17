# Security Architecture & Known Gaps (`SECURITY.md`)

## 1. Security Measures Implemented

### Authentication & Session Security
- **Password Hashing:** All passwords are hashed with `bcryptjs` (cost factor `12`). Plaintext passwords are never logged or stored.
- **Short-Lived Access Tokens + Rotating Refresh Tokens:**
  - Access JWTs expire in `15m` and are stored in frontend JavaScript memory (not `localStorage`), reducing XSS token-exfiltration exposure.
  - Refresh tokens are stored in `httpOnly` cookies (`SameSite=Lax` in dev, `SameSite=None; Secure` in production) scoped strictly to `/api/v1/auth`.
  - Refresh tokens are stored in MongoDB only as **SHA-256 hashes** (`RefreshToken.tokenHash`).
  - **Reuse Detection:** Replaying an already-rotated refresh token revokes the entire `familyId` session chain.
- **Password Reset Tokens:** 32-byte cryptographically random tokens (`crypto.randomBytes`), stored SHA-256 hashed, valid for **15 minutes**, single-use (consumed atomically via `findOneAndUpdate`), and revoking all existing refresh sessions on reset.
- **Uniform Forgot-Password Response:** Prevents email enumeration by returning the same response whether or not the email exists.
- **Account Disabling:** Disabling a user in the Admin Panel immediately revokes all refresh sessions and blocks every authenticated request (`requireAuth` checks `user.isDisabled` on the DB record).

### Authorization & Server-Side Enforcement
- **Role-Based Access Control (RBAC):** Admin routes enforce `requireAuth` + `requireRole("admin")`; administrators cannot disable their own account.
- **Tenant Isolation:** All website queries filter strictly by `{ _id, userId: req.user._id }`, preventing IDOR across user accounts.
- **Server-Side Plan Limits:** Website quotas (`1` / `10` / `∞`), allowed audit schedules (`daily` / `hourly` / `every_15m`), and AI eligibility are enforced inside `websiteService`, `billingService`, and `auditWorker` — never trusted from the client.

### Website Crawler & SSRF Defense
- **Strict Protocol & Host Filtering:** Only `http://` and `https://` are allowed; `localhost`, `.local`, `.internal`, and bare hostnames are rejected.
- **DNS Resolution + Private IP Blocking:** Before saving a URL, `validateLivePublicWebsiteUrl` resolves all A/AAAA DNS records (`dns.promises.lookup({ all: true })`) and blocks private/loopback/link-local/CGNAT/cloud-metadata IPv4 & IPv6 ranges (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.169.254`, `::1`, `fc00::/7`, `fe80::/10`).
- **Bounded Crawling:** Hard timeouts (`10s` per page), `maxRedirects: 4`, `maxContentLength: 2MB`, max `5` internal pages, explicit `FlowPilotBot/1.0` User-Agent, and `robots.txt` compliance.

### Billing & Webhook Security
- **Raw-Body HMAC-SHA256 Verification:** `POST /api/v1/billing/webhook` parses raw bytes via `express.raw()` before JSON parsing and validates signatures using `crypto.timingSafeEqual` to prevent timing attacks.
- **Webhook Idempotency:** Unique `BillingEvent.eventId` prevents replay of captured webhooks.

### Prompt Injection & AI Boundary
- **Structured Report Only:** Only the sanitized structured JSON `AuditReport` metrics and issues are sent to Gemini — **never raw scraped HTML** — significantly reducing prompt-injection surface from malicious third-party websites.

### HTTP & API Hardening
- `helmet()` security headers on all responses.
- Strict CORS (`credentials: true`, restricted to configured `FRONTEND_URL`).
- Zod schema validation on every request body (`auth`, `websites`, `billing`, `admin`).
- Rate limiting (`express-rate-limit`) on `/api/v1/auth` routes (60 req / 15 min per IP).
- JSON body size capped at `256kb`; stack traces hidden in production error responses.

---

## 2. Known Security Gaps & Production Hardening Checklist

1. **DNS Rebinding TOCTOU (SSRF Edge Case):** DNS lookup happens before `axios` connects; a malicious authoritative DNS server with a 0s TTL could resolve to a public IP during validation and a private IP (`169.254.169.254`) during the actual crawl. **Mitigation for production:** Use a custom HTTP/HTTPS `lookup` agent hook inside `axios` that validates the resolved socket IP right at TCP connect time and validates every redirect target.
2. **In-Memory Rate Limiting:** `express-rate-limit` currently uses an in-memory store, which resets on restarts and does not synchronize across multiple backend replicas. **Mitigation:** Switch to a Redis-backed rate-limit store (`rate-limit-redis`).
3. **Mocked Reset Link Preview Flag:** `EXPOSE_DEV_RESET_LINK=true` returns the reset path in the `/forgot-password` JSON response for reviewer convenience without SMTP. In real production, this **must** be set to `false` and paired with a real transactional email provider (Resend/Postmark).
4. **No Email Verification on Signup / No MFA:** Users can sign up without proving email ownership. **Mitigation:** Add signed email verification tokens before enabling background crawls and optional TOTP MFA for admin accounts.
5. **Prompt Injection via `<title>` Field:** Even though raw HTML is excluded, page `<title>` strings are included in the JSON sent to Gemini. **Mitigation:** Strip control characters, truncate titles to 120 chars, and enforce strict JSON schema validation on AI output (output schema filtering is already applied).
6. **Per-User Crawl Abuse Quotas:** Manual "Run Audit Now" has an active-run lock (preventing parallel spam on one site), but a Business user with many sites could still trigger high outbound crawl volume. **Mitigation:** Add per-user daily manual-trigger quotas and per-domain crawl cooldowns.
