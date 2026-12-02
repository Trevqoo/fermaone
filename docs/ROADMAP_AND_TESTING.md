# FermaOne — Development Roadmap & Testing Strategy

## 1. Phased Implementation Checklist
- [x] **Phase 0:** Project scaffolding, compatible TypeScript/Next.js 16 dependencies, environment config, and full architecture/design documentation.
- [ ] **Phase 1:** PostgreSQL schema + migrations + RLS, auth + MFA + session revocation, 28-permission RBAC, design system, FR/EN dictionaries, Owner & Employee shells, 6-step Onboarding, Demo Seed (Org A + Org B).
- [ ] **Phase 2:** Livestock universes, lot/subgroup/individual tracking, visual Farm Map, smart movements & partial reconciliation, mortality vs discrepancy, Health protocols/treatments/isolation/withdrawal.
- [ ] **Phase 3:** Reusable Smart Programs + 9-step wizard + version impact preview, Smart Feeding & lot cost allocation, Unified Calendar & Task engine, Employee mobile execution, Scheduler & Notification Center.
- [ ] **Phase 4:** Inventory, batches, QR label generation & scanner, atomic stock ledger, Dexie IndexedDB offline queue, foreground iOS-safe sync & conflict resolution.
- [ ] **Phase 5:** Customer CRM, Quote→Order→Reserve→Deliver→Invoice→Payment pipeline, Internal transfers (`is_external_revenue = false`), PDF invoicing with integer minor-unit math, Financial dashboard.
- [ ] **Phase 6:** Owner Analytics & Smart Goals (*"Données insuffisantes"* on missing data), 11 permission-gated PDF/XLSX/CSV reports, full Settings module, Playwright E2E + 7-viewport responsive check + live browser visual verification.

## 2. Testing Pyramid
1. **Unit Tests (`tests/unit/`):**
   - Monetary arithmetic (`XOF` 0 decimals, `EUR/USD` 2 decimals, tax BPS, discounts).
   - i18n dictionary parity (100% key parity between `fr.ts` and `en.ts`).
   - Animal count reconciliation & movement math helpers.
   - TOTP MFA generation/verification & RBAC permission evaluation.
2. **Integration & Invariant Tests (`tests/integration/`)** (executed against isolated in-memory `PGlite` running authoritative SQL migrations + RLS):
   - Auth, MFA, session revocation, cross-tenant IDOR/RLS isolation, privilege-escalation prevention, employee scope enforcement.
   - 100-pig lot split (80 growth, 15 observation, 3 isolation, 2 deaths → 98 living), incompatible building rejection, double-death constraint, partial treatment (`20/100`), withdrawal block.
   - Program assignment species check, program edit preserving completed history, scheduler deduplication & overdue escalation, employee submit vs supervisor approve.
   - Inventory QR lookup, negative stock rejection, offline sync exact-once idempotency, version conflict detection, revoked session sync denial.
   - Sales quote/order/reservation/delivery/invoice/payment flow, internal restaurant transfer revenue isolation, finance 403 for employee, 11 report export permissions.
3. **End-to-End & Responsive Browser Tests (`tests/e2e/` via Playwright):**
   - Complete Section 26 multi-role acceptance workflow against running Next.js + PostgreSQL socket server.
   - Responsive audit across `320px`, `375px`, `390px`, `768px`, `1024px`, `1280px`, `1440px` verifying zero horizontal overflow, zero console/page errors, zero HTTP 500s, accessible dialogs, and working FR↔EN switching.
