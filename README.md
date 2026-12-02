<div align="center">

<img src="./public/brand/fermaone-logo.svg" alt="FermaOne Logo" height="52" />

<br /><br />

# FermaOne

**Multi-Tenant Intelligent Farm & Livestock Management SaaS (PostgreSQL RLS · Offline-First Field PWA · Bilingual FR/EN)**

<p>
  <a href="https://fermaone-app.netlify.app"><img src="https://img.shields.io/badge/Live_App-fermaone--app.netlify.app-14532D?style=for-the-badge&logo=netlify&logoColor=00C7B7" alt="Live Production App" /></a>
  <a href="https://github.com/Trevqoo/fermaone/actions/workflows/ci.yml"><img src="https://github.com/Trevqoo/fermaone/actions/workflows/ci.yml/badge.svg" alt="CI Status" /></a>
  <img src="https://img.shields.io/badge/Security-PostgreSQL_RLS_+_TOTP_MFA-0F172A?style=for-the-badge" alt="PostgreSQL RLS + MFA" />
  <img src="https://img.shields.io/badge/Languages-FR%20|%20EN-15803D?style=for-the-badge" alt="FR EN" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-16A34A?style=for-the-badge" alt="MIT License" /></a>
</p>

<p>
  <img src="https://img.shields.io/badge/Next.js_16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/React_19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS_v4-38B2AC?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/PostgreSQL_RLS-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL RLS" />
  <img src="https://img.shields.io/badge/Drizzle_ORM-C5F74F?style=flat-square&logo=drizzle&logoColor=black" alt="Drizzle ORM" />
  <img src="https://img.shields.io/badge/Dexie_Offline_PWA-7C3AED?style=flat-square" alt="Dexie Offline PWA" />
  <img src="https://img.shields.io/badge/Playwright-2EAD33?style=flat-square&logo=playwright&logoColor=white" alt="Playwright" />
</p>

<a href="https://fermaone-app.netlify.app">
  <img src="./docs/assets/fermaone-live-ui.png" alt="FermaOne Live Web Platform Interface" width="100%" />
</a>

</div>

---

## Overview

**FermaOne** is a production-oriented, multi-tenant livestock and farm management SaaS platform engineered for simplicity in the field and strict operational & financial accuracy for **farm owners, managers, veterinarians, stock managers, and accountants**.

- **Live Production App:** [fermaone-app.netlify.app](https://fermaone-app.netlify.app)

---

## Architecture & Security Model

```mermaid
flowchart TB
    subgraph Roles["Role-Adapted Interfaces (FR / EN)"]
        MGR["Management Shell\nOwner · Manager · Vet · Stock · Finance\nCapacity Map · Smart Programs · CRM · 11 Reports"]
        WRK["Field Worker Mobile PWA\n4 Tabs: Tasks · Animals · QR Scanner · Report\nDexie IndexedDB Offline Queue + Foreground Sync"]
    end

    subgraph API["Next.js 16 Route Handlers & Security Layer"]
        SEC["28-Permission Scoped RBAC\nFarm / Species / Building / Lot Scoping\nTOTP MFA · CSRF Protection · Session Revocation"]
        INV["Domain Invariants Engine\nReconciled Herd Counts · Zero Double-Counting\nInteger Minor-Unit Finance (XOF / EUR / USD)"]
    end

    subgraph DB["PostgreSQL + Drizzle ORM"]
        RLS["FORCE ROW LEVEL SECURITY\nTenant-Isolated via fermaone_app\nAppend-Only audit_logs"]
    end

    MGR & WRK --> SEC --> INV --> RLS
```

---

## Key Capabilities

- **Multi-Tenant Security & RBAC:** Server-enforced **28-permission RBAC** with farm/species/building/lot scoping, PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY` via `fermaone_app`), TOTP MFA, remote session revocation, CSRF origin protection, and append-only `audit_logs`.
- **Bilingual Experience (`fr` default & `en`):** Clear, everyday French agricultural wording with 100% English translation switchable per user.
- **Role-Adapted Shells:**
  - **Owner / Manager / Specialist:** Responsive sidebar dashboard, species universes, farm capacity map, smart programs, animal health & isolation, stock & QR codes, CRM & sales pipeline, finance, 11 exportable PDF/Excel reports, and settings.
  - **Employee / Worker:** Simplified mobile-first 4-tab PWA (`Mes tâches`, `Mes animaux`, `Scanner`, `Signaler`) with offline-capable **Dexie IndexedDB** queue and foreground iOS-safe synchronization.
- **Strict Domain Invariants:**
  - Reconciled live counts (`male + female + unknown_sex = living_count`), explicit unknown age/sex support, zero double-counting during isolation/splits, and partial movement discrepancy tracking.
  - Reusable versioned Smart Programs that recalculate future uncompleted tasks while preserving historical completed records.
  - Integer minor-unit monetary arithmetic (`XOF`, `EUR`, `USD`), separate `reserved_qty` vs `on_hand_qty`, internal transfers excluded from external revenue, and `"Données insuffisantes"` when metrics lack denominators.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Radix UI, Recharts, Dexie IndexedDB, Service Worker PWA |
| **Backend & DB** | Next.js Route Handlers, Drizzle ORM + SQL migrations, PostgreSQL (`pg` + local `PGLiteSocketServer` for zero-setup dev, or managed Supabase/PostgreSQL in prod), Zod v4 |
| **Documents & QR** | `jspdf`, `exceljs`, `qrcode`, `html5-qrcode` |
| **Testing** | Vitest (unit & integration with in-memory PGlite) + Playwright (E2E & 7-viewport responsive matrix) |

---

## Local Setup & Commands

1. Copy `.env.example` to `.env.local` and configure `AUTH_SECRET`, `MFA_ENCRYPTION_KEY`, `CRON_SECRET`, and `DATABASE_URL`.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the local PostgreSQL socket server (`127.0.0.1:54332`):
   ```bash
   npm run db:server
   ```
4. Apply database migrations & seed demo organizations (`Ferme Pilote Soleil d'Or [DÉMO]` and `Domaine Horizon Vert [DÉMO B]`):
   ```bash
   npm run db:push
   npm run db:seed
   ```
5. Start development or production server on `http://127.0.0.1:3095`:
   ```bash
   npm run dev
   # or:
   npm run build && npm run start
   ```

## Verification Commands

```bash
npm run typecheck   # TypeScript validation
npm run lint        # ESLint checks
npm run test        # Vitest unit + integration + domain invariant suites
npm run build       # Production Next.js build
npm run test:e2e    # Playwright end-to-end & 7-viewport responsive suite
```

## Demo Accounts (Local Demo Seed Only)

When `FERMAONE_ENABLE_DEMO_SEED=true`, seeded demo accounts use the password configured in `FERMAONE_DEMO_PASSWORD` inside `.env.local`:
- **Owner (Org A):** `owner@soleildor.demo` · **Farm Manager:** `manager@soleildor.demo` · **Veterinarian:** `vet@soleildor.demo`
- **Workers:** `worker.porcs@soleildor.demo` · `worker.volailles@soleildor.demo`
- **Stock / Finance:** `stock@soleildor.demo` · `finance@soleildor.demo`
- **Tenant B Owner (RLS isolation check):** `owner@horizonvert.demo`

## Production Deployment (Supabase / Managed PostgreSQL)

1. Point `DATABASE_URL` to your Supabase / PostgreSQL database and run `npm run db:push`.
2. Set fresh random production secrets (`AUTH_SECRET`, `MFA_ENCRYPTION_KEY`, `CRON_SECRET`) and set `FERMAONE_ENABLE_DEMO_SEED=false`.
3. Schedule an authenticated `POST /api/cron/scheduler` call (header `x-cron-secret: <CRON_SECRET>`) every 15 minutes for automated reminders and overdue task escalations.

---

## Documentation Index

- [Architecture Specification](./docs/ARCHITECTURE.md)
- [Database Model & RLS](./docs/DATABASE_MODEL.md)
- [28-Permission RBAC Matrix](./docs/PERMISSION_MATRIX.md)
- [Product Specification](./docs/PRODUCT_SPEC.md)
- [Design System](./docs/DESIGN_SYSTEM.md)
- [UI Navigation Map](./docs/UI_NAVIGATION_MAP.md)
- [Roadmap & Testing Strategy](./docs/ROADMAP_AND_TESTING.md)
