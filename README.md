# LendLoop — Neighborhood Tool Lending Board

**Tagline:** *Borrow what you need. Lend what you don't.*

Full-stack neighborhood tool-lending application built with **Next.js (App Router)**, **TypeScript**, **Clerk**, **Convex**, and **n8n** workflow automation with bidirectional HMAC-SHA256 verification and idempotent reminder write-backs.

---

## Architecture Overview

```
Browser (Next.js App Router + Clerk Auth)
   │
   ├── Public query: tools:listPublicTools  ──► Returns ONLY { _id, name, category }
   │
   └── Authenticated mutations/queries      ──► Convex RBAC (users / tools / loans / loanEvents)
          │
          ├── Immediate event webhook (HMAC-SHA256 signed POST, 3x retry)
          │        └──► n8n Workflow 01: Request Notification
          │
          └── Daily cron 09:00 UTC
                   └──► n8n Workflow 02: Overdue Reminders
                           ├── GET  /api/n8n/overdue-loans  (HMAC signed)
                           ├── Email reminder (borrowerFirstName + toolName + endDate only)
                           └── POST /api/n8n/reminder-ack   (HMAC signed + idempotencyKey)
```

---

## Repository Structure

```
lendloop_fluence_takehome/
├── src/
│   ├── app/
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── Providers.tsx          # Clerk + ConvexProviderWithClerk wiring
│   │   └── LendLoopApp.tsx        # Public catalog + Authenticated views & Admin console
│   └── lib/
│       └── convexRefs.ts          # Typed Convex function references & category maps
├── convex/
│   ├── auth.config.ts             # Clerk JWT issuer integration
│   ├── schema.ts                  # users, tools, loans, loanEvents tables & indexes
│   ├── lib/
│   │   ├── auth.ts                # Server-side RBAC helpers (requireCurrentUser, requireAdminUser)
│   │   └── hmac.ts                # WebCrypto HMAC-SHA256 signing & constant-time verification
│   ├── users.ts                   # Profile sync, admin Trusted Lender badge management
│   ├── tools.ts                   # Public minimal listing query + owner-enforced CRUD + admin moderation
│   ├── loans.ts                   # Overlap-safe borrow requests, owner approvals, overdue query, idempotent ack
│   ├── notifications.ts           # Outbound signed webhook action with 3-attempt retry + error logging
│   └── http.ts                    # Inbound signed HTTP actions for n8n (/api/n8n/*)
├── n8n/
│   └── workflows/
│       ├── 01_request_notification.json
│       ├── 02_overdue_reminders.json
│       └── 03_error_handler.json
├── docker-compose.yml             # Local self-hosted n8n container setup
└── .env.example
```

---

## Local Setup

### 1. Environment Variables
Copy `.env.example` to `.env.local` (for Next.js) and `.env` (for Docker Compose / n8n):
- **Clerk:** Create an application in Clerk, configure a JWT template named `convex`, and set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and `CLERK_JWT_ISSUER_DOMAIN`.
- **Convex:** Run `npx convex dev` to provision a dev deployment, which sets `NEXT_PUBLIC_CONVEX_URL` and `CONVEX_SITE_URL`.
  Push required runtime secrets into your Convex deployment:
  ```bash
  npx convex env set CLERK_JWT_ISSUER_DOMAIN "https://your-clerk-domain.clerk.accounts.dev"
  npx convex env set N8N_REQUEST_WEBHOOK_URL "http://localhost:5678/webhook/lendloop-loan-events"
  npx convex env set LENDLOOP_WEBHOOK_SECRET "your-32-byte-hex-secret"
  ```

### 2. Install & Run Frontend + Convex
```bash
npm install
npx convex dev   # Terminal 1
npm run dev      # Terminal 2 -> http://localhost:3000
```

### 3. Start Local n8n & Import Workflows
```bash
docker compose up -d
```
1. Open `http://localhost:5678` and finish initial local n8n account setup.
2. Import all three files from `n8n/workflows/`:
   - `03_error_handler.json` (set active first so workflows 01 & 02 bind as their error workflow)
   - `01_request_notification.json`
   - `02_overdue_reminders.json`
3. Configure your SMTP credential in n8n under **LendLoop SMTP Credential** (Mailpit or MailHog works cleanly for local testing) and toggle both workflows **Active**.

---

## Security & Data-Minimization Decisions

1. **Zero Public PII Leakage:** `tools:listPublicTools` projects exclusively `{ _id, name, category }`. Even direct unauthenticated API calls cannot read lender names, emails, or loan activity.
2. **Server-Side RBAC in Convex:** Every mutation checks `ctx.auth.getUserIdentity()` and verifies ownership (`existing.ownerId === user._id` or `loan.lenderId === actor._id`) or `user.role === "admin"`.
3. **Bidirectional Webhook Authenticity:**
   - Outbound (`Convex -> n8n`) and inbound (`n8n -> Convex`) requests sign `${timestamp}.${rawPayload}` using **HMAC-SHA256** (`X-LendLoop-Signature` + `X-LendLoop-Timestamp`) with constant-time comparison and a 300-second replay window.
4. **Least-Privilege Payloads:** n8n workflows receive only notification fields (`toolName`, `status`, `startDate`, `endDate`, recipient first name/email). Secrets remain strictly inside environment variables and encrypted n8n credentials—never in exported JSON workflows.
5. **Idempotency & Error Visibility:** Overdue reminders compute a deterministic `idempotencyKey` (`overdue:${loanId}:${YYYY-MM-DD}`) checked against `loanEvents.by_idempotency_key`, preventing duplicate borrower reminders on retries. Failed webhook deliveries log `notification_error` events in Convex and trigger n8n workflow `03_error_handler`.

---

## What Would Change for Production

1. **Replay Cache & Key Rotation:** Store seen `X-LendLoop-Signature` nonces with a 5-minute TTL and support dual active secrets (`CURRENT` / `NEXT`) for zero-downtime key rotation.
2. **Rate Limiting & Abuse Protection:** Place Cloudflare or Upstash rate limiting ahead of public Convex HTTP routes and add email verification enforcement in Clerk before tool publishing.
3. **Managed Transactional Email:** Replace SMTP credentials in n8n with Resend or Postmark with DKIM/SPF verified domains and bounce webhook tracking.
4. **Observability:** Forward n8n execution alerts (`03_error_handler`) and Convex log streams into Sentry / Datadog with correlation IDs (`eventId`).
5. **Automated Overlap & Cancellation Workflows:** Add borrower self-cancellation while `pending` and calendar `.ics` invites upon approval.
