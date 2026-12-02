# FermaOne — Permission Matrix & RBAC Model

## 1. Fine-Grained Permission Keys (28 Core Permissions)
- **Livestock:** `animals.read`, `animals.create`, `animals.update`, `animals.move.request`, `animals.move.confirm`, `animals.death.record`
- **Health:** `health.read`, `health.plan`, `health.record`, `health.approve`
- **Programs & Feeding:** `feeding.manage`, `programs.manage`
- **Tasks:** `tasks.assign`, `tasks.complete`, `tasks.approve`
- **Stock:** `stock.read`, `stock.receive`, `stock.issue`, `stock.adjust`
- **Commerce & Finance:** `sales.create`, `sales.approve`, `invoices.issue`, `finance.read`, `reports.export`
- **Administration:** `users.invite`, `users.manage`, `settings.manage`, `roles.manage`

## 2. Default Role Matrix

| Role | Scope | Livestock | Health | Programs & Feeding | Tasks | Stock | Commerce & Finance | Admin |
|---|---|---|---|---|---|---|---|---|
| **Owner (`owner`)** | Organization-wide | Full | Full + Approve | Full | Full + Approve | Full | Full + Finance | Full + Owner-only ops |
| **Org Admin (`org_admin`)** | Organization-wide | Full | Full | Full | Full + Approve | Full | Sales + Finance | Invite, Users, Settings (cannot delete org or strip Owner) |
| **Farm Manager (`farm_manager`)** | Assigned farm(s) | Full | Read, Plan, Record | Full | Assign, Complete, Approve | Read, Receive, Issue, Adjust | Sales Create, Reports Export | Invite scoped farm staff |
| **Livestock Manager (`livestock_manager`)** | Assigned farm / species | Full | Read, Plan, Record | Full | Assign, Complete, Approve | Read, Issue | None | None |
| **Employee (`employee`)** | Assigned farm / building / lot | Read (scoped), Move confirm | Read (approved), Record observation | None (executes assigned feed tasks) | Complete assigned only | Read/Issue ONLY if scoped/granted | None (403 on all finance/sales) | None |
| **Veterinarian (`veterinarian`)** | Assigned farm(s) | Read, Update health | Full + `health.approve` | Health programs only | Complete, Approve health | Read, Issue vet products | None | None |
| **Stock Manager (`stock_manager`)** | Assigned farm / warehouses | Read | None | None | Complete stock tasks | Full (`read, receive, issue, adjust`) | None | Reports (`stock` only) |
| **Sales Manager (`sales_manager`)** | Organization / assigned farm | Read | None | None | Complete delivery tasks | Read | `sales.create`, `sales.approve`, `invoices.issue` | Reports (`sales`, `customers`) |
| **Finance / Accounting (`finance`)** | Organization-wide | Read | None | None | None | Read | `finance.read`, `invoices.issue`, `reports.export` | None |
| **Read-Only Observer (`observer`)** | Assigned farm(s) | `animals.read` | `health.read` | None | None | `stock.read` | None | None |

## 3. Anti-Escalation & Scoping Rules
1. **No Self-Escalation:** A user calling `POST /api/team/roles` or `PATCH /api/team/members` can only assign permissions they themselves possess (unless `owner`).
2. **Owner-Only Guards:** Transferring organization ownership, deleting farms, or modifying the `owner` role requires active membership with `role.code === 'owner'`.
3. **Scoped Filtering:** Whenever `membership_scopes` exist for a member (e.g., an employee assigned only to `VOL-001` poultry or `Farm 1`), API endpoints filter queries and reject mutations targeting out-of-scope `farm_id`, `species_id`, `building_id`, or `lot_id` with HTTP `403 Forbidden`.
4. **Export Guard:** `GET /api/reports/export?type=...` checks BOTH `reports.export` AND the domain permission for that report (`finance.read` for financial/profitability reports, `sales.create` or `finance.read` for sales/customers, `health.read` for health, `stock.read` for stock).
