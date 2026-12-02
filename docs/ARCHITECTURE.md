# FermaOne — Architecture Overview

## 1. Modular Monolith Architecture
FermaOne uses a TypeScript-first **Next.js 16 (App Router)** modular monolith backed by **PostgreSQL** (with Drizzle ORM + raw SQL migrations + RLS) and a clean domain boundary layer under `src/domain/`:

```
src/
├── app/
│   ├── (auth)/               # Login, Register, Forgot Password, Invite Acceptance
│   ├── (owner)/              # Owner / Manager / Specialist responsive workspace
│   ├── (worker)/             # Ultra-simple mobile-first Employee workspace
│   ├── onboarding/           # 6-step guided non-technical farm setup wizard
│   └── api/                  # Zod-validated REST Route Handlers (Auth + RBAC + Audit)
├── domain/
│   ├── identity/             # Auth, sessions, MFA, RBAC, invitations, audit trail
│   ├── farms/                # Farms, buildings, map coordinates, capacity & compatibility
│   ├── livestock/            # Species, phases, lots, subgroups, individuals, movements, mortality
│   ├── health/               # Protocols, cases, schedules, partial treatments, isolation, withdrawal
│   ├── programs/             # Versioned program templates, impact preview, conflict detection
│   ├── feeding/              # Feeding plans, actual distribution logs, feed cost allocation
│   ├── tasks/                # Unified task engine, submissions, approvals, reminders, scheduler
│   ├── inventory/            # Products, batches, balances, QR codes, immutable stock ledger
│   ├── commerce/             # CRM, quote->order->reserve->deliver->invoice->payment, internal transfers, finance
│   ├── analytics/            # KPI formulas, dashboard aggregations, smart goals, PDF/XLSX/CSV exports
│   └── sync/                 # Idempotent offline outbox processor & conflict resolver
├── db/
│   ├── migrations/           # Authoritative SQL schema, CHECK constraints, and RLS policies
│   ├── schema/               # Drizzle TypeScript table definitions
│   ├── index.ts              # Pool + PGlite/Postgres connector + withTenantTransaction()
│   └── seed.ts               # Idempotent realistic demo dataset (Org A + Org B isolation)
├── lib/
│   ├── auth/                 # JWT cookie verification, DB session lookup, TOTP MFA, rate limiter, CSRF
│   ├── offline/              # Dexie IndexedDB schema, foreground sync manager, logout purge
│   └── format/               # Integer minor-unit money formatting, locale dates & numbers
├── i18n/                     # Type-safe complete FR (default) & EN dictionaries
└── components/               # Brand SVG, custom species SVGs, Radix UI primitives, shells, charts
```

## 2. Database & Multi-Environment Strategy
- **Development / Local Verification:** `scripts/pg-local-server.ts` runs `@electric-sql/pglite-socket` over TCP (`127.0.0.1:54332`) backed by `data/pgdata`, accessed by Next.js via standard `pg.Pool`.
- **Tests (Vitest):** Each test suite spins up an isolated in-memory `PGlite` database and runs the exact SQL migrations from `src/db/migrations/` so every constraint, index, and RLS policy is verified deterministically.
- **Staging & Production (Supabase / PostgreSQL):** Set `DATABASE_URL` to the managed PostgreSQL/Supabase connection string and optional `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` for remote storage.

## 3. Multi-Tenant Isolation & Defense in Depth
1. Every API route calls `requireAuth()` (verifying signed HTTP-only JWT cookie + active non-revoked `user_sessions` row in DB).
2. `requirePermission(ctx, permission, scope)` checks membership role permissions and optional `membership_scopes` (`farm_id`, `species_id`, `building_id`, `lot_id`).
3. Every database write/read executes inside `withTenantTransaction(orgId, userId, fn)` which runs `SET LOCAL app.current_org_id = '<uuid>'` and `SET LOCAL app.current_user_id = '<uuid>'`, activating PostgreSQL RLS policies on every tenant-scoped table.

## 4. Offline-First PWA & Synchronization Architecture
- **Service Worker (`public/sw.js`):** Caches static shell assets only (`/_next/static/`, `/brand/`, `/manifest.json`). **Never caches `/api/*` JSON responses** to prevent cross-user or stale permission leaks on shared devices.
- **IndexedDB (`Dexie`):** Stores scoped `cachedTasks`, `cachedLots`, `cachedProducts`, and `outboxOperations`.
- **Foreground Reconciler:** Triggers on app open, `visibilitychange`, `online` event (essential for iOS Safari where Background Sync API is absent), and manual *"Synchroniser maintenant"* button.
- **Idempotency & Conflict Detection:** Every queued mutation sends `operationId`, `entityId`, `expectedVersion`, `localTimestamp`. Server records `offline_sync_operations(organization_id, operation_id)` uniquely inside the transaction; version mismatches return `conflict` without overwriting server state and notify the farm owner.
- **Revocation & Logout:** Logout or any `401` response immediately clears local Dexie stores.

## 5. Scheduler & Reminder Engine
- `runSchedulerPass()` in `src/domain/tasks/scheduler.ts` evaluates:
  1. Recurring tasks from active `program_versions`.
  2. Lifecycle phase transition recommendations (age/weight threshold checks without silently moving animals!).
  3. Multi-offset reminders (`-7d`, `-3d`, `-1d`, `0d`, custom) keyed by unique `dedup_key`.
  4. Past-due task escalation (`overdue` transition + manager alert).
- Invocable via `POST /api/cron/scheduler` (secured with `CRON_SECRET` or owner/admin session).
