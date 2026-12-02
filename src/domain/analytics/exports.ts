import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import { withAuthTenantTx, type AuthContext, requirePermission, ApiError } from '@/lib/auth/session';
import { formatMoney } from '@/lib/format/money';
import { getFinancialSummary } from '@/domain/commerce/service';

export const REPORT_TYPES = [
  'population',
  'movements',
  'health',
  'mortality',
  'feeding',
  'stock',
  'employee_work',
  'sales',
  'customers',
  'financial',
  'profitability',
] as const;

export type ReportType = (typeof REPORT_TYPES)[number];
export type ExportFormat = 'pdf' | 'xlsx' | 'csv';

function enforceReportPermissions(ctx: AuthContext, type: ReportType): void {
  requirePermission(ctx, 'reports.export');
  switch (type) {
    case 'financial':
    case 'profitability':
      requirePermission(ctx, 'finance.read');
      break;
    case 'sales':
    case 'customers':
      if (!ctx.permissions.has('sales.create') && !ctx.permissions.has('finance.read')) {
        requirePermission(ctx, 'finance.read');
      }
      break;
    case 'health':
      requirePermission(ctx, 'health.read');
      break;
    case 'stock':
      requirePermission(ctx, 'stock.read');
      break;
    default:
      requirePermission(ctx, 'animals.read');
      break;
  }
}

export interface ReportDateRange {
  from?: string;
  to?: string;
}

function parseRange(range?: ReportDateRange): { fromDate: Date | null; toDate: Date | null } {
  const fromDate = range?.from ? new Date(`${range.from.slice(0, 10)}T00:00:00.000Z`) : null;
  const toDate = range?.to ? new Date(`${range.to.slice(0, 10)}T23:59:59.999Z`) : null;
  return {
    fromDate: fromDate && !Number.isNaN(fromDate.getTime()) ? fromDate : null,
    toDate: toDate && !Number.isNaN(toDate.getTime()) ? toDate : null,
  };
}

export async function buildReportDataset(
  ctx: AuthContext,
  type: ReportType,
  farmId?: string,
  range?: ReportDateRange,
) {
  enforceReportPermissions(ctx, type);
  const loc = ctx.locale;
  const cur = ctx.organizationCurrency;
  const { fromDate, toDate } = parseRange(range);

  const buildFilter = (dateCol: string, farmCol?: string) => {
    const params: unknown[] = [ctx.organizationId];
    const conds: string[] = [];
    if (farmId && farmCol) {
      params.push(farmId);
      conds.push(`${farmCol} = $${params.length}`);
    }
    if (fromDate) {
      params.push(fromDate);
      conds.push(`${dateCol} >= $${params.length}`);
    }
    if (toDate) {
      params.push(toDate);
      conds.push(`${dateCol} <= $${params.length}`);
    }
    return { sql: conds.length ? `AND ${conds.join(' AND ')}` : '', params };
  };

  if (type === 'financial' || type === 'profitability') {
    const fin = await getFinancialSummary(ctx, farmId, type === 'financial' ? range : undefined);
    if (type === 'financial') {
      return {
        isSnapshot: false,
        title: loc === 'fr' ? 'Rapport financier FermaOne' : 'FermaOne Financial Report',
        summary:
          loc === 'fr'
            ? `CA facturé : ${formatMoney(fin.salesRevenueMinor, cur, loc)} | Encaissé : ${formatMoney(fin.collectedCashMinor, cur, loc)} | Coûts : ${formatMoney(fin.totalCostsMinor, cur, loc)}.`
            : `Invoiced revenue: ${formatMoney(fin.salesRevenueMinor, cur, loc)} | Collected cash: ${formatMoney(fin.collectedCashMinor, cur, loc)} | Costs: ${formatMoney(fin.totalCostsMinor, cur, loc)}.`,
        definition:
          loc === 'fr'
            ? 'Le chiffre d’affaires facturé est distinct de la trésorerie encaissée. Les transferts internes sont exclus du CA externe.'
            : 'Invoiced sales revenue is separate from collected cash. Internal transfers are excluded from external revenue.',
        columns: ['Indicateur', 'Montant'],
        rows: [
          [loc === 'fr' ? 'Chiffre d’affaires facturé' : 'Invoiced sales revenue', formatMoney(fin.salesRevenueMinor, cur, loc)],
          [loc === 'fr' ? 'Trésorerie encaissée' : 'Collected cash', formatMoney(fin.collectedCashMinor, cur, loc)],
          [loc === 'fr' ? 'Créances clients' : 'Outstanding receivables', formatMoney(fin.outstandingReceivablesMinor, cur, loc)],
          [loc === 'fr' ? 'Coûts alimentation' : 'Feed costs', formatMoney(fin.feedCostsMinor, cur, loc)],
          [loc === 'fr' ? 'Coûts vétérinaires' : 'Veterinary costs', formatMoney(fin.vetCostsMinor, cur, loc)],
          [loc === 'fr' ? 'Coûts main-d’œuvre' : 'Staff costs', formatMoney(fin.staffCostsMinor, cur, loc)],
          [loc === 'fr' ? 'Marge brute' : 'Gross margin', formatMoney(fin.grossMarginMinor, cur, loc)],
          [loc === 'fr' ? 'Résultat réalisé (encaissements - coûts)' : 'Realized profit', formatMoney(fin.realizedProfitMinor, cur, loc)],
          [loc === 'fr' ? 'Transferts internes (hors CA)' : 'Internal transfers (non-revenue)', formatMoney(fin.internalTransferCostMinor, cur, loc)],
        ],
      };
    }

    return {
      isSnapshot: true,
      title: loc === 'fr' ? 'Rentabilité par lot' : 'Profitability per Lot',
      summary:
        loc === 'fr'
          ? `Analyse des coûts alloués et ventes par lot (${fin.lotProfitability.length} lots).`
          : `Allocated costs and sales per livestock lot (${fin.lotProfitability.length} lots).`,
      definition: loc === 'fr' ? 'Net estimé = Ventes du lot - Coûts alloués (aliments, véto, dépenses).' : 'Estimated net = Lot sales - Allocated costs.',
      columns: ['Lot', 'Effectif', 'Coûts alloués', 'Ventes lot', 'Net estimé'],
      rows: fin.lotProfitability.map((l) => [
        `${l.code} — ${l.name}`,
        String(l.living_count),
        formatMoney(l.allocatedCostMinor, cur, loc),
        formatMoney(l.lotSalesMinor, cur, loc),
        formatMoney(l.estimatedNetMinor, cur, loc),
      ]),
    };
  }

  return withAuthTenantTx(ctx, async (tx) => {
    switch (type) {
      case 'population': {
        const res = await tx.client.query(
          `SELECT l.code, l.name, s.name_fr, s.name_en, l.living_count, l.male_count, l.female_count, l.unknown_sex_count, b.name AS building_name
           FROM animal_lots l JOIN species s ON s.id = l.species_id LEFT JOIN buildings b ON b.id = l.building_id
           WHERE l.organization_id = $1 AND l.status = 'active' ${farmId ? 'AND l.farm_id = $2' : ''}
           ORDER BY s.code, l.code`,
          farmId ? [ctx.organizationId, farmId] : [ctx.organizationId],
        );
        const total = res.rows.reduce((s, r) => s + Number(r.living_count), 0);
        return {
          isSnapshot: true,
          title: loc === 'fr' ? 'Rapport des effectifs animaux' : 'Animal Population Report',
          summary: loc === 'fr' ? `Total animaux vivants : ${total} sur ${res.rows.length} lots.` : `Total living animals: ${total} across ${res.rows.length} lots.`,
          definition: loc === 'fr' ? 'Effectif vivant = Mâles + Femelles + Sexe inconnu (sans double comptage).' : 'Living = Male + Female + Unknown sex.',
          columns: ['Code', 'Lot', 'Espèce', 'Bâtiment', 'Vivants', 'M', 'F', 'Inconnu'],
          rows: res.rows.map((r) => [
            String(r.code),
            String(r.name),
            String(loc === 'fr' ? r.name_fr : r.name_en),
            String(r.building_name || '-'),
            String(r.living_count),
            String(r.male_count),
            String(r.female_count),
            String(r.unknown_sex_count),
          ]),
        };
      }
      case 'movements': {
        const f = buildFilter('mv.created_at', 'mv.farm_id');
        const res = await tx.client.query(
          `SELECT mv.movement_type, mv.status, sl.code AS src_code, db.name AS dest_bld, mv.planned_qty, mv.departed_qty, mv.arrived_qty, mv.discrepancy_qty, mv.created_at
           FROM animal_movements mv JOIN animal_lots sl ON sl.id = mv.source_lot_id LEFT JOIN buildings db ON db.id = mv.destination_building_id
           WHERE mv.organization_id = $1 ${f.sql} ORDER BY mv.created_at DESC LIMIT 150`,
          f.params,
        );
        return {
          isSnapshot: false,
          title: loc === 'fr' ? 'Rapport des mouvements animaux' : 'Animal Movements Report',
          summary: `${res.rows.length} mouvements enregistrés.`,
          definition: 'Sortis vs Arrivés vs Écart réconcilié.',
          columns: ['Lot source', 'Type', 'Statut', 'Destination', 'Prévu', 'Sorti', 'Arrivé', 'Écart'],
          rows: res.rows.map((r) => [
            String(r.src_code),
            String(r.movement_type),
            String(r.status),
            String(r.dest_bld || '-'),
            String(r.planned_qty),
            String(r.departed_qty ?? '-'),
            String(r.arrived_qty ?? '-'),
            String(r.discrepancy_qty),
          ]),
        };
      }
      case 'health': {
        const f = buildFilter('hs.scheduled_for', 'hs.farm_id');
        const res = await tx.client.query(
          `SELECT hs.title, l.code AS lot_code, hs.action_type, hs.status, hs.planned_count, hs.treated_count, hs.scheduled_for
           FROM health_schedules hs JOIN animal_lots l ON l.id = hs.lot_id
           WHERE hs.organization_id = $1 ${f.sql} ORDER BY hs.scheduled_for DESC`,
          f.params,
        );
        return {
          isSnapshot: false,
          title: loc === 'fr' ? 'Rapport santé & traitements' : 'Health & Treatments Report',
          summary: `${res.rows.length} opérations sanitaires.`,
          definition: 'Distingue le nombre d’animaux prévus des animaux réellement traités.',
          columns: ['Soin', 'Lot', 'Type', 'Statut', 'Prévus', 'Traités'],
          rows: res.rows.map((r) => [
            String(r.title),
            String(r.lot_code),
            String(r.action_type),
            String(r.status),
            String(r.planned_count),
            String(r.treated_count),
          ]),
        };
      }
      case 'mortality': {
        const f = buildFilter('m.occurred_at', 'm.farm_id');
        const res = await tx.client.query(
          `SELECT m.occurred_at, l.code AS lot_code, m.quantity, m.cause
           FROM mortality_events m JOIN animal_lots l ON l.id = m.lot_id
           WHERE m.organization_id = $1 ${f.sql} ORDER BY m.occurred_at DESC`,
          f.params,
        );
        return {
          isSnapshot: false,
          title: loc === 'fr' ? 'Rapport des pertes & mortalités' : 'Mortality & Loss Report',
          summary: `${res.rows.length} événements de mortalité enregistrés.`,
          definition: 'Les écarts inexpliqués lors des transferts ne sont pas comptés comme mortalité sans preuve.',
          columns: ['Date', 'Lot', 'Quantité', 'Cause'],
          rows: res.rows.map((r) => [new Date(String(r.occurred_at)).toISOString().slice(0, 10), String(r.lot_code), String(r.quantity), String(r.cause || '-')]),
        };
      }
      case 'feeding': {
        const f = buildFilter('fl.distributed_at', 'fl.farm_id');
        const res = await tx.client.query(
          `SELECT fl.distributed_at, l.code AS lot_code, sp.name AS product_name, fl.planned_qty, fl.actual_qty, fl.unit, fl.cost_minor, fl.status
           FROM feeding_logs fl JOIN animal_lots l ON l.id = fl.lot_id LEFT JOIN stock_products sp ON sp.id = fl.product_id
           WHERE fl.organization_id = $1 ${f.sql} ORDER BY fl.distributed_at DESC`,
          f.params,
        );
        return {
          isSnapshot: false,
          title: loc === 'fr' ? 'Rapport alimentation' : 'Feeding Consumption Report',
          summary: `${res.rows.length} distributions d’aliment enregistrées.`,
          definition: 'Compare la ration prévue à la quantité réellement distribuée et son coût alloué.',
          columns: ['Date', 'Lot', 'Aliment', 'Prévu', 'Réel', 'Coût', 'Statut'],
          rows: res.rows.map((r) => [
            new Date(String(r.distributed_at)).toISOString().slice(0, 10),
            String(r.lot_code),
            String(r.product_name || '-'),
            `${r.planned_qty} ${r.unit}`,
            `${r.actual_qty} ${r.unit}`,
            formatMoney(Number(r.cost_minor), cur, loc),
            String(r.status),
          ]),
        };
      }
      case 'stock': {
        const res = await tx.client.query(
          `SELECT p.sku, p.name, p.category, p.unit, COALESCE(SUM(sb.on_hand_qty), 0) AS on_hand, COALESCE(SUM(sb.reserved_qty), 0) AS reserved, p.purchase_cost_minor
           FROM stock_products p LEFT JOIN stock_balances sb ON sb.product_id = p.id
           WHERE p.organization_id = $1 GROUP BY p.id ORDER BY p.name`,
          [ctx.organizationId],
        );
        return {
          isSnapshot: true,
          title: loc === 'fr' ? 'Rapport des stocks' : 'Inventory Stock Report',
          summary: `${res.rows.length} produits suivis.`,
          definition: 'Disponible libre = Physique - Réservé.',
          columns: ['SKU', 'Produit', 'Catégorie', 'Physique', 'Réservé', 'Unité', 'Coût unitaire'],
          rows: res.rows.map((r) => [
            String(r.sku),
            String(r.name),
            String(r.category),
            String(r.on_hand),
            String(r.reserved),
            String(r.unit),
            formatMoney(Number(r.purchase_cost_minor), cur, loc),
          ]),
        };
      }
      case 'employee_work': {
        const f = buildFilter('st.due_at', 'st.farm_id');
        const res = await tx.client.query(
          `SELECT st.title, st.status, st.priority, st.due_at, u.full_name AS worker_name
           FROM scheduled_tasks st LEFT JOIN users u ON u.id = st.assigned_to_user_id
           WHERE st.organization_id = $1 ${f.sql} ORDER BY st.due_at DESC LIMIT 150`,
          f.params,
        );
        return {
          isSnapshot: false,
          title: loc === 'fr' ? 'Rapport travail de l’équipe' : 'Employee Work Report',
          summary: `${res.rows.length} tâches suivies.`,
          definition: 'Soumis par l’employé est distinct de Approuvé par le responsable.',
          columns: ['Tâche', 'Assigné à', 'Priorité', 'Statut', 'Échéance'],
          rows: res.rows.map((r) => [
            String(r.title),
            String(r.worker_name || '-'),
            String(r.priority),
            String(r.status),
            new Date(String(r.due_at)).toISOString().slice(0, 10),
          ]),
        };
      }
      case 'sales': {
        const f = buildFilter('so.created_at', 'so.farm_id');
        const res = await tx.client.query(
          `SELECT so.order_number, c.name AS customer_name, so.stage, so.total_minor, so.currency, so.created_at
           FROM sales_orders so JOIN customers c ON c.id = so.customer_id
           WHERE so.organization_id = $1 ${f.sql} ORDER BY so.created_at DESC`,
          f.params,
        );
        return {
          isSnapshot: false,
          title: loc === 'fr' ? 'Rapport des ventes' : 'Sales Report',
          summary: `${res.rows.length} devis/commandes enregistrés.`,
          definition: 'Exclut les transferts internes vers d’autres unités.',
          columns: ['N°', 'Client', 'Étape', 'Montant', 'Date'],
          rows: res.rows.map((r) => [
            String(r.order_number),
            String(r.customer_name),
            String(r.stage),
            formatMoney(Number(r.total_minor), String(r.currency), loc),
            new Date(String(r.created_at)).toISOString().slice(0, 10),
          ]),
        };
      }
      case 'customers': {
        const res = await tx.client.query(
          `SELECT c.name, c.category, c.phone,
                  COALESCE((SELECT SUM(i.total_minor) FROM invoices i WHERE i.customer_id = c.id AND i.status NOT IN ('draft','void')), 0) AS billed,
                  COALESCE((SELECT SUM(i.paid_minor) FROM invoices i WHERE i.customer_id = c.id AND i.status NOT IN ('draft','void')), 0) AS paid
           FROM customers c WHERE c.organization_id = $1 ORDER BY c.name`,
          [ctx.organizationId],
        );
        return {
          isSnapshot: true,
          title: loc === 'fr' ? 'Rapport clients & créances' : 'Customers & Receivables Report',
          summary: `${res.rows.length} clients.`,
          definition: 'Solde restant = Facturé - Encaissé.',
          columns: ['Client', 'Catégorie', 'Téléphone', 'Facturé', 'Encaissé', 'Reste dû'],
          rows: res.rows.map((r) => [
            String(r.name),
            String(r.category),
            String(r.phone || '-'),
            formatMoney(Number(r.billed), cur, loc),
            formatMoney(Number(r.paid), cur, loc),
            formatMoney(Math.max(0, Number(r.billed) - Number(r.paid)), cur, loc),
          ]),
        };
      }
    }
  });
}

export async function exportReportFile(
  ctx: AuthContext,
  type: ReportType,
  format: ExportFormat,
  farmId?: string,
  range?: ReportDateRange,
): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
  if (!REPORT_TYPES.includes(type)) {
    throw new ApiError(400, 'INVALID_REPORT_TYPE', 'Type de rapport invalide');
  }
  const dataset = await buildReportDataset(ctx, type, farmId, range);
  const dateStamp = new Date().toISOString().slice(0, 10);

  if (format === 'csv') {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [
      `# ${dataset.title} — ${ctx.organizationName} (${dateStamp})`,
      `# ${dataset.summary}`,
      dataset.columns.map(esc).join(','),
      ...dataset.rows.map((row) => row.map((cell) => esc(String(cell))).join(',')),
    ];
    // UTF-8 BOM for clean French accent display in Excel
    const csv = '\uFEFF' + lines.join('\r\n');
    return {
      buffer: Buffer.from(csv, 'utf8'),
      contentType: 'text/csv; charset=utf-8',
      filename: `fermaone-${type}-${dateStamp}.csv`,
    };
  }

  if (format === 'xlsx') {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'FermaOne';
    const ws = wb.addWorksheet(type.slice(0, 30));
    ws.addRow([ctx.organizationName]);
    ws.addRow([dataset.title]);
    ws.addRow([dataset.summary]);
    ws.addRow([`Généré le / Generated: ${new Date().toISOString()}`]);
    ws.addRow([]);
    const headerRow = ws.addRow(dataset.columns);
    headerRow.font = { bold: true };
    for (const r of dataset.rows) {
      ws.addRow(r);
    }
    if (dataset.rows.length === 0) {
      ws.addRow([ctx.locale === 'fr' ? 'Données insuffisantes' : 'Insufficient data']);
    }
    ws.addRow([]);
    ws.addRow([dataset.definition]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    return {
      buffer: buf,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `fermaone-${type}-${dateStamp}.xlsx`,
    };
  }

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setFillColor(23, 75, 58);
  doc.rect(0, 0, 595, 68, 'F');
  doc.setTextColor(248, 247, 242);
  doc.setFontSize(17);
  doc.text(dataset.title, 36, 34);
  doc.setFontSize(10);
  doc.text(`${ctx.organizationName} • ${dateStamp}`, 36, 52);

  doc.setTextColor(38, 51, 46);
  doc.setFontSize(10);
  doc.text(dataset.summary.slice(0, 110), 36, 94);
  doc.setFontSize(8);
  doc.setTextColor(84, 100, 93);
  doc.text(dataset.definition.slice(0, 120), 36, 110);

  let y = 136;
  doc.setTextColor(23, 75, 58);
  doc.setFontSize(9);
  doc.text(dataset.columns.join('  |  ').slice(0, 105), 36, y);
  y += 10;
  doc.line(36, y, 558, y);
  y += 14;

  doc.setTextColor(38, 51, 46);
  if (dataset.rows.length === 0) {
    doc.text(ctx.locale === 'fr' ? 'Données insuffisantes pour cette période.' : 'Insufficient data for this period.', 36, y);
  } else {
    for (const row of dataset.rows.slice(0, 35)) {
      doc.text(row.join('  |  ').slice(0, 105), 36, y);
      y += 16;
      if (y > 780) break;
    }
  }

  return {
    buffer: Buffer.from(doc.output('arraybuffer')),
    contentType: 'application/pdf',
    filename: `fermaone-${type}-${dateStamp}.pdf`,
  };
}
