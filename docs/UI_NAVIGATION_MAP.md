# FermaOne — UI & Navigation Map

## 1. Two Distinct Role-Adapted Experiences

### A. Owner / Manager / Specialist Shell (`OwnerShell`)
- **Desktop (`>= 1280px`):** Collapsible left sidebar + top utility bar (Farm Switcher, FR/EN Switcher, Light/Dark Theme, Offline Sync Status Pill, Notification Bell, User Profile / Logout).
- **Tablet (`768px–1279px`):** Collapsible slide-out drawer + responsive multi-column grids.
- **Mobile (`320px–767px`):** Sticky compact top header + slide-over menu drawer + mobile quick actions bar (zero horizontal overflow).

**Permission-filtered Navigation Sections:**
1. `/dashboard` — Tableau de bord / Overview (KPIs, charts, alerts, smart goals)
2. `/animals` — Mes animaux / Livestock Universes (Pigs, Poultry, Cattle, Sheep, Goats, Fish, Custom)
   - `/animals/[speciesCode]` — Species universe & lots list
   - `/animals/lots/[lotId]` — Lot details, subgroups, individuals, movements, audit trail
3. `/farm-map` — Plan de la ferme / Farm Layout & Building Capacity
4. `/programs` — Programmes intelligents / Smart Programs (Feeding, Health, Routine + 9-step Wizard)
5. `/health` — Santé animale / Animal Health, Treatments, Isolation & Withdrawal
6. `/tasks` — Calendrier & Tâches / Calendar, Task Engine & Approvals
7. `/inventory` — Stocks & QR / Inventory, Batches, QR Labels & Ledger
8. `/sales` — Ventes & Clients / CRM, Orders, Deliveries, Internal Transfers & Invoices
9. `/finance` — Finances / Revenue vs Cash, Costs, Lot Profitability & Expenses *(hidden & 403 unless `finance.read`)*
10. `/reports` — Rapports & Exports / 11 Professional PDF/XLSX/CSV Reports
11. `/notifications` — Centre d'alertes / Notifications & Preferences
12. `/settings` — Paramètres / Organization, Farms, Buildings, Species/Phases, Team, Custom Roles, Security/MFA/Sessions, Invoice Config

### B. Employee / Field Worker Shell (`EmployeeShell`)
- Ultra-simple mobile-first app layout with large touch targets (`>= 44px`) and bottom 4-tab bar:
  1. `/worker/tasks` — **Mes tâches** (*"Bonjour — Voici votre travail aujourd'hui"*, Urgent / Aujourd'hui / À venir / Terminé, step-by-step action cards)
  2. `/worker/animals` — **Mes animaux** (only assigned farms/lots/buildings)
  3. `/worker/scanner` — **Scanner** (camera QR + manual SKU fallback, permission-gated actions)
  4. `/worker/report` — **Signaler** (simple incident / mortality / observation / blocked task report with optional photo)
- Header includes: Greeting + Offline Sync indicator (*"En ligne"* / *"Hors ligne — X en attente"* + *"Synchroniser maintenant"*), Notification bell, FR/EN quick switch, Profile/Logout.

### C. Shared Auth & Setup Routes
- `/login`, `/register`, `/forgot-password`, `/invite/[token]`
- `/onboarding` — 6-step beginner-friendly setup wizard (skippable optional steps).

## 2. Mandatory Responsive Breakpoints Tested
`320px` (compact mobile), `375px` (iPhone SE/13), `390px` (standard phone), `768px` (tablet portrait), `1024px` (tablet landscape), `1280px` (laptop), `1440px+` (desktop).
