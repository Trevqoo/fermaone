import type { TxContext } from '@/db';

export const PERMISSION_DEFINITIONS = [
  { key: 'animals.read', category: 'livestock', labelFr: 'Voir les animaux', labelEn: 'View animals' },
  { key: 'animals.create', category: 'livestock', labelFr: 'Ajouter des animaux', labelEn: 'Register animals' },
  { key: 'animals.update', category: 'livestock', labelFr: 'Modifier les fiches animaux', labelEn: 'Update animal records' },
  { key: 'animals.move.request', category: 'livestock', labelFr: 'Préparer des déplacements', labelEn: 'Prepare animal movements' },
  { key: 'animals.move.confirm', category: 'livestock', labelFr: 'Confirmer des déplacements', labelEn: 'Confirm animal movements' },
  { key: 'animals.death.record', category: 'livestock', labelFr: 'Enregistrer les pertes', labelEn: 'Record animal deaths' },
  { key: 'health.read', category: 'health', labelFr: 'Voir la santé et les soins', labelEn: 'View health and treatments' },
  { key: 'health.plan', category: 'health', labelFr: 'Planifier des soins', labelEn: 'Plan health schedules' },
  { key: 'health.record', category: 'health', labelFr: 'Enregistrer des observations et soins', labelEn: 'Record health checks & treatments' },
  { key: 'health.approve', category: 'health', labelFr: 'Approuver les soins vétérinaires', labelEn: 'Approve veterinary treatments' },
  { key: 'feeding.manage', category: 'feeding', labelFr: 'Gérer l’alimentation', labelEn: 'Manage feeding' },
  { key: 'programs.manage', category: 'programs', labelFr: 'Gérer les programmes intelligents', labelEn: 'Manage smart programs' },
  { key: 'tasks.assign', category: 'tasks', labelFr: 'Assigner des tâches', labelEn: 'Assign tasks' },
  { key: 'tasks.complete', category: 'tasks', labelFr: 'Exécuter et envoyer des tâches', labelEn: 'Complete and submit tasks' },
  { key: 'tasks.approve', category: 'tasks', labelFr: 'Approuver le travail terminé', labelEn: 'Approve completed work' },
  { key: 'stock.read', category: 'stock', labelFr: 'Voir les stocks', labelEn: 'View inventory' },
  { key: 'stock.receive', category: 'stock', labelFr: 'Réceptionner du stock', labelEn: 'Receive stock' },
  { key: 'stock.issue', category: 'stock', labelFr: 'Sortir et distribuer du stock', labelEn: 'Issue stock' },
  { key: 'stock.adjust', category: 'stock', labelFr: 'Ajuster et inventorier le stock', labelEn: 'Adjust stock' },
  { key: 'sales.create', category: 'commerce', labelFr: 'Créer des clients et commandes', labelEn: 'Create customers and orders' },
  { key: 'sales.approve', category: 'commerce', labelFr: 'Valider commandes et livraisons', labelEn: 'Approve orders and deliveries' },
  { key: 'invoices.issue', category: 'commerce', labelFr: 'Émettre des factures et encaisser', labelEn: 'Issue invoices and record payments' },
  { key: 'finance.read', category: 'finance', labelFr: 'Consulter les finances et marges', labelEn: 'View financial data and margins' },
  { key: 'reports.export', category: 'reports', labelFr: 'Exporter des rapports', labelEn: 'Export reports' },
  { key: 'users.invite', category: 'admin', labelFr: 'Inviter des membres', labelEn: 'Invite team members' },
  { key: 'users.manage', category: 'admin', labelFr: 'Gérer les membres et accès', labelEn: 'Manage members and access' },
  { key: 'settings.manage', category: 'admin', labelFr: 'Modifier les paramètres', labelEn: 'Manage settings' },
  { key: 'roles.manage', category: 'admin', labelFr: 'Créer et modifier les rôles', labelEn: 'Manage roles and permissions' },
] as const;

export type PermissionKey = (typeof PERMISSION_DEFINITIONS)[number]['key'];

export const ALL_PERMISSIONS: PermissionKey[] = PERMISSION_DEFINITIONS.map((p) => p.key);

export interface SystemRoleTemplate {
  code: string;
  nameFr: string;
  nameEn: string;
  descriptionFr: string;
  descriptionEn: string;
  isOwnerOnly: boolean;
  permissions: PermissionKey[];
}

export const SYSTEM_ROLE_TEMPLATES: SystemRoleTemplate[] = [
  {
    code: 'owner',
    nameFr: 'Propriétaire',
    nameEn: 'Owner',
    descriptionFr: 'Accès complet à toute l’organisation, finances et sécurité.',
    descriptionEn: 'Full access across the entire organization, finances, and security.',
    isOwnerOnly: true,
    permissions: ALL_PERMISSIONS,
  },
  {
    code: 'org_admin',
    nameFr: 'Administrateur d’organisation',
    nameEn: 'Organization Administrator',
    descriptionFr: 'Gère les fermes, équipes et opérations sans pouvoir supprimer le propriétaire.',
    descriptionEn: 'Manages farms, teams, and operations without owner-transfer rights.',
    isOwnerOnly: false,
    permissions: ALL_PERMISSIONS.filter((p) => p !== 'roles.manage'),
  },
  {
    code: 'farm_manager',
    nameFr: 'Responsable de ferme',
    nameEn: 'Farm Manager',
    descriptionFr: 'Supervise l’élevage, les programmes, les tâches, le stock et les ventes de sa ferme.',
    descriptionEn: 'Supervises livestock, programs, tasks, stock, and sales for assigned farms.',
    isOwnerOnly: false,
    permissions: [
      'animals.read', 'animals.create', 'animals.update', 'animals.move.request', 'animals.move.confirm', 'animals.death.record',
      'health.read', 'health.plan', 'health.record',
      'feeding.manage', 'programs.manage',
      'tasks.assign', 'tasks.complete', 'tasks.approve',
      'stock.read', 'stock.receive', 'stock.issue', 'stock.adjust',
      'sales.create', 'reports.export', 'users.invite',
    ],
  },
  {
    code: 'livestock_manager',
    nameFr: 'Chef d’élevage',
    nameEn: 'Livestock Manager',
    descriptionFr: 'Pilote les lots, mouvements, alimentation et soins quotidiens.',
    descriptionEn: 'Manages animal lots, movements, feeding, and daily care.',
    isOwnerOnly: false,
    permissions: [
      'animals.read', 'animals.create', 'animals.update', 'animals.move.request', 'animals.move.confirm', 'animals.death.record',
      'health.read', 'health.plan', 'health.record',
      'feeding.manage', 'programs.manage',
      'tasks.assign', 'tasks.complete', 'tasks.approve',
      'stock.read', 'stock.issue',
    ],
  },
  {
    code: 'employee',
    nameFr: 'Employé / Ouvrier agricole',
    nameEn: 'Farm Employee',
    descriptionFr: 'Interface simple pour exécuter les tâches, voir ses animaux et signaler.',
    descriptionEn: 'Simplified workspace for tasks, assigned animals, scanning, and reporting.',
    isOwnerOnly: false,
    permissions: [
      'animals.read', 'animals.move.confirm', 'health.read', 'health.record', 'tasks.complete',
    ],
  },
  {
    code: 'veterinarian',
    nameFr: 'Vétérinaire',
    nameEn: 'Veterinary Professional',
    descriptionFr: 'Valide les protocoles sanitaires, gère les traitements et l’isolement.',
    descriptionEn: 'Approves veterinary protocols, administers treatments, and manages isolation.',
    isOwnerOnly: false,
    permissions: [
      'animals.read', 'animals.update', 'animals.death.record',
      'health.read', 'health.plan', 'health.record', 'health.approve',
      'programs.manage', 'tasks.complete', 'tasks.approve',
      'stock.read', 'stock.issue', 'reports.export',
    ],
  },
  {
    code: 'stock_manager',
    nameFr: 'Gestionnaire de stock',
    nameEn: 'Stock Manager',
    descriptionFr: 'Réceptionne, transfère, inventorie et suit les lots et QR codes.',
    descriptionEn: 'Receives, issues, transfers, counts inventory, and manages QR labels.',
    isOwnerOnly: false,
    permissions: [
      'animals.read', 'tasks.complete',
      'stock.read', 'stock.receive', 'stock.issue', 'stock.adjust',
      'reports.export',
    ],
  },
  {
    code: 'sales_manager',
    nameFr: 'Responsable commercial',
    nameEn: 'Sales Manager',
    descriptionFr: 'Gère clients, devis, commandes, livraisons et facturation.',
    descriptionEn: 'Manages customers, quotes, orders, deliveries, and invoicing.',
    isOwnerOnly: false,
    permissions: [
      'animals.read', 'stock.read', 'tasks.complete',
      'sales.create', 'sales.approve', 'invoices.issue', 'reports.export',
    ],
  },
  {
    code: 'finance',
    nameFr: 'Comptable / Finance',
    nameEn: 'Finance & Accounting',
    descriptionFr: 'Suit les factures, paiements, dépenses, marges et rapports financiers.',
    descriptionEn: 'Tracks invoices, payments, expenses, margins, and financial reports.',
    isOwnerOnly: false,
    permissions: [
      'animals.read', 'stock.read', 'invoices.issue', 'finance.read', 'reports.export',
    ],
  },
  {
    code: 'observer',
    nameFr: 'Observateur (lecture seule)',
    nameEn: 'Read-Only Observer',
    descriptionFr: 'Consulte les troupeaux, la santé et le stock sans modification.',
    descriptionEn: 'Views livestock, health, and inventory in read-only mode.',
    isOwnerOnly: false,
    permissions: ['animals.read', 'health.read', 'stock.read'],
  },
];

export async function seedPermissionsAndSystemRoles(tx: TxContext): Promise<Record<string, string>> {
  for (const perm of PERMISSION_DEFINITIONS) {
    await tx.client.query(
      `INSERT INTO permissions (key, category, label_fr, label_en)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (key) DO UPDATE SET
         category = EXCLUDED.category,
         label_fr = EXCLUDED.label_fr,
         label_en = EXCLUDED.label_en`,
      [perm.key, perm.category, perm.labelFr, perm.labelEn],
    );
  }

  const roleMap: Record<string, string> = {};
  for (const tmpl of SYSTEM_ROLE_TEMPLATES) {
    const existing = await tx.client.query<{ id: string }>(
      `SELECT id FROM roles WHERE organization_id IS NULL AND code = $1`,
      [tmpl.code],
    );
    let roleId = existing.rows[0]?.id;
    if (!roleId) {
      const inserted = await tx.client.query<{ id: string }>(
        `INSERT INTO roles (organization_id, code, name_fr, name_en, description_fr, description_en, is_system, is_owner_only)
         VALUES (NULL, $1, $2, $3, $4, $5, TRUE, $6)
         RETURNING id`,
        [tmpl.code, tmpl.nameFr, tmpl.nameEn, tmpl.descriptionFr, tmpl.descriptionEn, tmpl.isOwnerOnly],
      );
      roleId = inserted.rows[0].id;
    } else {
      await tx.client.query(
        `UPDATE roles SET name_fr = $2, name_en = $3, description_fr = $4, description_en = $5, is_owner_only = $6 WHERE id = $1`,
        [roleId, tmpl.nameFr, tmpl.nameEn, tmpl.descriptionFr, tmpl.descriptionEn, tmpl.isOwnerOnly],
      );
    }

    await tx.client.query(`DELETE FROM role_permissions WHERE role_id = $1`, [roleId]);
    for (const pKey of tmpl.permissions) {
      await tx.client.query(
        `INSERT INTO role_permissions (role_id, permission_key) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [roleId, pKey],
      );
    }
    roleMap[tmpl.code] = roleId;
  }

  return roleMap;
}
