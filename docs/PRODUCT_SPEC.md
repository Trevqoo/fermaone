# FermaOne — Product Specification

## 1. Product Vision & Positioning
**FermaOne** is an intelligent, multi-tenant Farm & Livestock Management SaaS built to make sophisticated agricultural, veterinary, inventory, operational, and commercial management feel extraordinarily simple.

- **Default language:** French (`fr`), using clear, natural everyday agricultural wording (e.g., *"Ajouter des animaux"*, *"Déplacer"*, *"Donner à manger"*, *"Faire un contrôle"*, *"Signaler un problème"*).
- **Second language:** English (`en`), 100% translated and independently selectable per user.
- **Target users:** Farm owners, organization administrators, farm managers, livestock managers, veterinarians, stock managers, sales teams, finance/accounting staff, observers, and field workers.

## 2. Logical Hierarchy & UX Principle
```
Organization
  └── Farms (country, currency, timezone, language)
        ├── Buildings & Physical Locations (capacity, species compatibility, isolation flag)
        ├── Species & Production Types (Pigs, Poultry [Broilers/Layers], Cattle [Dairy/Meat], Sheep, Goats, Fish, Custom)
        │     └── Lifecycle Phases (configurable thresholds, target buildings, approvals)
        │           └── Animal Lots & Subgroups / Individual Animals (QR/Tag/RFID)
        ├── Reusable Program Templates (Feeding, Health/Treatment, Routine Work — versioned)
        ├── Unified Calendar, Tasks, Reminders & Escalations
        ├── Inventory, Batches, QR Labels & Stock Locations (including Restaurant / Internal units)
        └── CRM Customers, Sales Pipeline, Invoices, Payments, Expenses & Analytics
```
**UX Principle:** Never expose deep database nesting as mandatory user navigation. Owners start from simple visual species universes and guided wizards; employees see only *"Mes tâches"*, *"Mes animaux"*, *"Scanner"*, and *"Signaler"*.

## 3. Non-Negotiable Domain Invariants
1. **Strict Multi-Tenant Isolation:** Every business row is scoped by `organization_id` with server RBAC + PostgreSQL Row-Level Security (RLS).
2. **Living Animal Reconciliation:**
   - `living_count = male_count + female_count + unknown_sex_count` (database CHECK constraint).
   - Unknown sex and unknown age are explicit states (`unknown_sex_count`, `age_unknown = true`), never treated as zero.
   - An animal is never physically present in two buildings at the same time.
   - **Isolation is not duplication:** Isolated animals move into an isolation subgroup/location linked to `origin_lot_id` and remain living animals of that root lot.
   - **Mortality vs Discrepancy:** Unexplained missing counts during movement are logged as `discrepancy_qty` + reason, never falsely marked as dead. Identified individuals can never have death recorded twice (partial UNIQUE constraint).
3. **Planned vs Executed / Submitted vs Approved:**
   - Feeding, health, and routine schedules never auto-mark themselves completed.
   - Employee submission sets `submitted` / `partially_completed` / `blocked`; supervisor approval sets `approved`.
   - Partial treatment (e.g., 20 of 100 animals) preserves `partially_completed` and exact `treated_count`.
4. **Stock & Financial Accuracy:**
   - Quotes/Orders never deduct physical stock. Reservations increment `reserved_qty` (`reserved_qty <= on_hand_qty`). Deliveries deduct physical `on_hand_qty` atomically.
   - Internal transfers (e.g., to a farm restaurant) set `is_external_revenue = false` and never inflate sales revenue.
   - All money uses integer minor units (`BIGINT`) respecting currency decimal rules (`XOF = 0`, `EUR/USD = 2`).
   - Sales Revenue, Collected Cash, Outstanding Receivables, Gross Margin, and Realized Profit are computed and displayed distinctly.
5. **No Fabricated Data:** Missing KPI denominators render *"Données insuffisantes"* / *"Insufficient data"*. Demo environments are explicitly tagged `is_demo = true` with clear demo banners.
