import { jsPDF } from 'jspdf';
import { withAuthTenantTx, type AuthContext, requirePermission, ApiError } from '@/lib/auth/session';
import { computeLineAmountsMinor, formatMoney } from '@/lib/format/money';
import { allocateSexSplit } from '@/domain/livestock/service';
import { recalculateFutureFeedingTasksForLot } from '@/domain/programs/service';
import { recordAudit } from '@/domain/identity/audit';

export async function listCustomers(ctx: AuthContext) {
  if (!ctx.permissions.has('sales.create') && !ctx.permissions.has('finance.read')) {
    requirePermission(ctx, 'sales.create');
  }
  return withAuthTenantTx(ctx, async (tx) => {
    const res = await tx.client.query(
      `SELECT c.*,
              COALESCE((SELECT COUNT(*) FROM sales_orders so WHERE so.customer_id = c.id), 0) AS orders_count,
              COALESCE((SELECT SUM(i.total_minor) FROM invoices i WHERE i.customer_id = c.id AND i.status NOT IN ('draft','void')), 0) AS total_invoiced_minor,
              COALESCE((SELECT SUM(i.paid_minor) FROM invoices i WHERE i.customer_id = c.id AND i.status NOT IN ('draft','void')), 0) AS total_paid_minor
       FROM customers c
       WHERE c.organization_id = $1
       ORDER BY c.name ASC`,
      [ctx.organizationId],
    );
    return res.rows.map((r) => ({
      ...r,
      outstandingMinor: Math.max(0, Number(r.total_invoiced_minor || 0) - Number(r.total_paid_minor || 0)),
    }));
  });
}

export async function createCustomer(
  ctx: AuthContext,
  input: { name: string; companyName?: string; category?: string; phone?: string; email?: string; address?: string; notes?: string },
) {
  requirePermission(ctx, 'sales.create');
  return withAuthTenantTx(ctx, async (tx) => {
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO customers (organization_id, name, company_name, category, phone, email, address, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [
        ctx.organizationId,
        input.name.trim(),
        input.companyName || '',
        input.category || 'standard',
        input.phone || '',
        input.email || '',
        input.address || '',
        input.notes || '',
      ],
    );
    return { id: ins.rows[0].id };
  });
}

export async function updateCustomer(
  ctx: AuthContext,
  customerId: string,
  input: {
    name?: string;
    companyName?: string;
    category?: string;
    phone?: string;
    email?: string;
    address?: string;
    notes?: string;
  },
) {
  requirePermission(ctx, 'sales.create');
  return withAuthTenantTx(ctx, async (tx) => {
    const curRes = await tx.client.query<{
      id: string;
      name: string;
      company_name: string;
      category: string;
      phone: string;
      email: string;
      address: string;
      notes: string;
    }>(`SELECT * FROM customers WHERE id = $1 AND organization_id = $2`, [customerId, ctx.organizationId]);
    const cur = curRes.rows[0];
    if (!cur) throw new ApiError(404, 'CUSTOMER_NOT_FOUND', 'Client introuvable');

    await tx.client.query(
      `UPDATE customers
       SET name = $2, company_name = $3, category = $4, phone = $5, email = $6, address = $7, notes = $8, updated_at = NOW()
       WHERE id = $1 AND organization_id = $9`,
      [
        customerId,
        input.name !== undefined ? input.name.trim() : cur.name,
        input.companyName !== undefined ? input.companyName.trim() : cur.company_name,
        input.category ?? cur.category,
        input.phone !== undefined ? input.phone.trim() : cur.phone,
        input.email !== undefined ? input.email.trim() : cur.email,
        input.address !== undefined ? input.address.trim() : cur.address,
        input.notes !== undefined ? input.notes.trim() : cur.notes,
        ctx.organizationId,
      ],
    );
    return { id: customerId, updated: true };
  });
}

export async function listSalesOrders(ctx: AuthContext, farmId?: string) {
  if (!ctx.permissions.has('sales.create') && !ctx.permissions.has('finance.read')) {
    requirePermission(ctx, 'sales.create');
  }
  return withAuthTenantTx(ctx, async (tx) => {
    const orders = (
      await tx.client.query(
        `SELECT so.*, c.name AS customer_name, c.company_name
         FROM sales_orders so
         JOIN customers c ON c.id = so.customer_id
         WHERE so.organization_id = $1 ${farmId ? 'AND so.farm_id = $2' : ''}
         ORDER BY so.created_at DESC`,
        farmId ? [ctx.organizationId, farmId] : [ctx.organizationId],
      )
    ).rows;

    const lines = (
      await tx.client.query(
        `SELECT sol.*, sp.name AS product_name, l.code AS lot_code
         FROM sales_order_lines sol
         LEFT JOIN stock_products sp ON sp.id = sol.product_id
         LEFT JOIN animal_lots l ON l.id = sol.lot_id
         WHERE sol.organization_id = $1`,
        [ctx.organizationId],
      )
    ).rows;

    return orders.map((o) => ({
      ...o,
      lines: lines.filter((l) => l.order_id === o.id),
    }));
  });
}

export async function createSalesOrder(
  ctx: AuthContext,
  input: {
    farmId: string;
    customerId: string;
    stage?: 'quote' | 'order';
    notes?: string;
    lines: Array<{
      productId?: string | null;
      lotId?: string | null;
      stockLocationId?: string | null;
      description: string;
      quantity: number;
      unit: string;
      unitPriceMinor: number;
      discountMinor?: number;
      taxRateBps?: number;
    }>;
  },
) {
  requirePermission(ctx, 'sales.create', { farmId: input.farmId });
  if (input.lines.length === 0) throw new ApiError(400, 'EMPTY_ORDER', 'Ajoutez au moins une ligne');

  return withAuthTenantTx(ctx, async (tx) => {
    let subtotalMinor = 0;
    let discountMinor = 0;
    let taxMinor = 0;
    let totalMinor = 0;

    const computedLines = input.lines.map((line) => {
      const calc = computeLineAmountsMinor({
        quantity: line.quantity,
        unitPriceMinor: line.unitPriceMinor,
        discountMinor: line.discountMinor ?? 0,
        taxRateBps: line.taxRateBps ?? 0,
      });
      subtotalMinor += calc.grossMinor;
      discountMinor += calc.discountMinor;
      taxMinor += calc.taxMinor;
      totalMinor += calc.lineTotalMinor;
      return { ...line, lineTotalMinor: calc.lineTotalMinor };
    });

    const orderNumber = `CMD-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO sales_orders (
         organization_id, farm_id, customer_id, order_number, stage, currency,
         subtotal_minor, discount_minor, tax_minor, total_minor, notes, created_by_user_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
      [
        ctx.organizationId,
        input.farmId,
        input.customerId,
        orderNumber,
        input.stage || 'quote',
        ctx.organizationCurrency,
        subtotalMinor,
        discountMinor,
        taxMinor,
        totalMinor,
        input.notes || '',
        ctx.userId,
      ],
    );
    const orderId = ins.rows[0].id;

    for (const l of computedLines) {
      await tx.client.query(
        `INSERT INTO sales_order_lines (
           organization_id, order_id, product_id, lot_id, stock_location_id,
           description, quantity, unit, unit_price_minor, discount_minor, tax_rate_bps, line_total_minor
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          ctx.organizationId,
          orderId,
          l.productId ?? null,
          l.lotId ?? null,
          l.stockLocationId ?? null,
          l.description,
          l.quantity,
          l.unit,
          l.unitPriceMinor,
          l.discountMinor ?? 0,
          l.taxRateBps ?? 0,
          l.lineTotalMinor,
        ],
      );
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: input.farmId,
      actorUserId: ctx.userId,
      eventType: 'sales_order.created',
      entityType: 'sales_order',
      entityId: orderId,
      newValues: { orderNumber, stage: input.stage || 'quote', totalMinor },
    });

    return { id: orderId, orderNumber, totalMinor };
  });
}

export async function transitionSalesOrder(
  ctx: AuthContext,
  orderId: string,
  nextStage: 'order' | 'reserved' | 'preparing' | 'delivered' | 'invoiced' | 'cancelled',
) {
  if (nextStage === 'reserved' || nextStage === 'delivered') {
    if (!ctx.permissions.has('sales.approve') && !ctx.permissions.has('sales.create')) {
      requirePermission(ctx, 'sales.approve');
    }
  } else if (nextStage === 'invoiced') {
    if (!ctx.permissions.has('invoices.issue') && !ctx.permissions.has('sales.approve')) {
      requirePermission(ctx, 'invoices.issue');
    }
  } else {
    requirePermission(ctx, 'sales.create');
  }

  return withAuthTenantTx(ctx, async (tx) => {
    const oRes = await tx.client.query<{
      id: string;
      farm_id: string;
      customer_id: string;
      order_number: string;
      stage: string;
      currency: string;
      subtotal_minor: number;
      discount_minor: number;
      tax_minor: number;
      total_minor: number;
    }>(`SELECT * FROM sales_orders WHERE id = $1 AND organization_id = $2`, [orderId, ctx.organizationId]);
    const order = oRes.rows[0];
    if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Commande introuvable');
    if (order.stage === 'cancelled' || order.stage === 'paid') {
      throw new ApiError(409, 'ORDER_FINALIZED', 'Commande déjà clôturée');
    }

    const lines = (
      await tx.client.query<{
        id: string;
        product_id: string | null;
        lot_id: string | null;
        stock_location_id: string | null;
        description: string;
        quantity: string;
        unit: string;
        unit_price_minor: number;
        discount_minor: number;
        tax_rate_bps: number;
        line_total_minor: number;
      }>(`SELECT * FROM sales_order_lines WHERE order_id = $1 AND organization_id = $2`, [order.id, ctx.organizationId])
    ).rows;

    if (nextStage === 'reserved') {
      for (const line of lines) {
        const qty = Number(line.quantity);
        if (line.product_id) {
          const balRes = await tx.client.query<{
            id: string;
            batch_id: string | null;
            stock_location_id: string;
            on_hand_qty: string;
            reserved_qty: string;
          }>(
            `SELECT id, batch_id, stock_location_id, on_hand_qty, reserved_qty
             FROM stock_balances
             WHERE organization_id = $1 AND product_id = $2
               ${line.stock_location_id ? 'AND stock_location_id = $3' : ''}
             ORDER BY (on_hand_qty - reserved_qty) DESC LIMIT 1`,
            line.stock_location_id
              ? [ctx.organizationId, line.product_id, line.stock_location_id]
              : [ctx.organizationId, line.product_id],
          );
          const bal = balRes.rows[0];
          const avail = bal ? Number(bal.on_hand_qty) - Number(bal.reserved_qty) : 0;
          if (!bal || avail < qty) {
            throw new ApiError(409, 'INSUFFICIENT_AVAILABLE_STOCK', `Stock disponible insuffisant (${avail} < ${qty})`);
          }
          await tx.client.query(
            `UPDATE stock_balances SET reserved_qty = reserved_qty + $2, version = version + 1, updated_at = NOW() WHERE id = $1`,
            [bal.id, qty],
          );
          await tx.client.query(
            `INSERT INTO stock_reservations (
               organization_id, order_id, order_line_id, product_id, batch_id, stock_location_id, quantity, status
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'active')`,
            [ctx.organizationId, order.id, line.id, line.product_id, bal.batch_id, bal.stock_location_id, qty],
          );
        }
        if (line.lot_id) {
          const lRes = await tx.client.query<{ living_count: number; withdrawal_until: string | null; is_isolated: boolean }>(
            `SELECT living_count, withdrawal_until, is_isolated FROM animal_lots WHERE id = $1 AND organization_id = $2`,
            [line.lot_id, ctx.organizationId],
          );
          const lot = lRes.rows[0];
          if (!lot || lot.is_isolated || lot.living_count < qty) {
            throw new ApiError(409, 'INSUFFICIENT_ANIMALS', 'Nombre d’animaux disponibles insuffisant ou lot isolé');
          }
          if (lot.withdrawal_until && new Date(lot.withdrawal_until) > new Date()) {
            throw new ApiError(409, 'WITHDRAWAL_ACTIVE', 'Délai d’attente sanitaire actif — vente impossible');
          }
        }
      }
    }

    if (nextStage === 'delivered') {
      const existingReservations = (
        await tx.client.query<{ id: string; order_line_id: string; product_id: string; batch_id: string | null; stock_location_id: string; quantity: string }>(
          `SELECT * FROM stock_reservations WHERE order_id = $1 AND status = 'active'`,
          [order.id],
        )
      ).rows;

      for (const line of lines) {
        const qty = Number(line.quantity);
        if (line.product_id) {
          const resRow = existingReservations.find((r) => r.order_line_id === line.id);
          if (resRow) {
            await tx.client.query(
              `UPDATE stock_balances
               SET on_hand_qty = on_hand_qty - $2,
                   reserved_qty = reserved_qty - $2,
                   version = version + 1, updated_at = NOW()
               WHERE organization_id = $1 AND product_id = $3 AND stock_location_id = $4
                 AND COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::uuid) = COALESCE($5::uuid, '00000000-0000-0000-0000-000000000000'::uuid)`,
              [ctx.organizationId, qty, line.product_id, resRow.stock_location_id, resRow.batch_id],
            );
            await tx.client.query(
              `UPDATE stock_reservations SET status = 'fulfilled', released_at = NOW() WHERE id = $1`,
              [resRow.id],
            );
          } else {
            const balRes = await tx.client.query<{
              id: string;
              batch_id: string | null;
              stock_location_id: string;
              on_hand_qty: string;
              reserved_qty: string;
            }>(
              `SELECT id, batch_id, stock_location_id, on_hand_qty, reserved_qty
               FROM stock_balances WHERE organization_id = $1 AND product_id = $2
               ORDER BY (on_hand_qty - reserved_qty) DESC LIMIT 1`,
              [ctx.organizationId, line.product_id],
            );
            const bal = balRes.rows[0];
            const avail = bal ? Number(bal.on_hand_qty) - Number(bal.reserved_qty) : 0;
            if (!bal || avail < qty) {
              throw new ApiError(409, 'INSUFFICIENT_AVAILABLE_STOCK', `Stock insuffisant pour livraison (${avail} < ${qty})`);
            }
            await tx.client.query(
              `UPDATE stock_balances SET on_hand_qty = on_hand_qty - $2, version = version + 1, updated_at = NOW() WHERE id = $1`,
              [bal.id, qty],
            );
          }

          await tx.client.query(
            `INSERT INTO stock_movements (
               organization_id, farm_id, product_id, movement_type, quantity, unit,
               unit_cost_minor, total_cost_minor, currency, reference_type, reference_id, reason, actor_user_id
             ) VALUES ($1, $2, $3, 'sale_delivery', $4, $5, $6, $7, $8, 'sales_order', $9, $10, $11)`,
            [
              ctx.organizationId,
              order.farm_id,
              line.product_id,
              qty,
              line.unit,
              line.unit_price_minor,
              line.line_total_minor,
              order.currency,
              order.id,
              `Livraison ${order.order_number}`,
              ctx.userId,
            ],
          );
        }

        if (line.lot_id) {
          const lot = (
            await tx.client.query<{
              id: string;
              living_count: number;
              male_count: number;
              female_count: number;
              unknown_sex_count: number;
              withdrawal_until: string | null;
              is_isolated: boolean;
            }>(`SELECT * FROM animal_lots WHERE id = $1 AND organization_id = $2`, [line.lot_id, ctx.organizationId])
          ).rows[0];
          if (!lot || lot.is_isolated || lot.living_count < qty) {
            throw new ApiError(409, 'INSUFFICIENT_ANIMALS', 'Nombre d’animaux insuffisant pour livraison');
          }
          if (lot.withdrawal_until && new Date(lot.withdrawal_until) > new Date()) {
            throw new ApiError(409, 'WITHDRAWAL_ACTIVE', 'Délai d’attente sanitaire actif — livraison refusée');
          }
          const split = allocateSexSplit(lot, Math.round(qty));
          await tx.client.query(
            `UPDATE animal_lots
             SET living_count = living_count - $2, male_count = male_count - $3,
                 female_count = female_count - $4, unknown_sex_count = unknown_sex_count - $5,
                 version = version + 1, updated_at = NOW()
             WHERE id = $1`,
            [lot.id, Math.round(qty), split.maleQty, split.femaleQty, split.unknownSexQty],
          );
          await tx.client.query(
            `INSERT INTO animal_events (organization_id, farm_id, lot_id, event_type, quantity, payload, actor_user_id)
             VALUES ($1, $2, $3, 'sale_delivery', $4, $5::jsonb, $6)`,
            [ctx.organizationId, order.farm_id, lot.id, Math.round(qty), JSON.stringify({ orderId: order.id }), ctx.userId],
          );
          await recalculateFutureFeedingTasksForLot(tx, ctx.organizationId, lot.id);
        }
      }

      await tx.client.query(
        `INSERT INTO deliveries (organization_id, farm_id, order_id, delivery_number, status, delivered_by_user_id)
         VALUES ($1, $2, $3, $4, 'confirmed', $5)`,
        [ctx.organizationId, order.farm_id, order.id, `LIV-${Date.now().toString().slice(-5)}`, ctx.userId],
      );
    }

    let createdInvoiceId: string | null = null;
    if (nextStage === 'invoiced') {
      const settingsRes = await tx.client.query<{ invoice_prefix: string; next_sequence: number; payment_terms_days: number }>(
        `SELECT invoice_prefix, next_sequence, payment_terms_days FROM invoice_settings WHERE organization_id = $1 FOR UPDATE`,
        [ctx.organizationId],
      );
      const settings = settingsRes.rows[0] || { invoice_prefix: 'FAC', next_sequence: 1, payment_terms_days: 14 };
      const year = new Date().getFullYear();
      let seq = Number(settings.next_sequence || 1);
      let invoiceNumber = `${settings.invoice_prefix}-${year}-${String(seq).padStart(4, '0')}`;
      while (
        (
          await tx.client.query(`SELECT 1 FROM invoices WHERE organization_id = $1 AND invoice_number = $2`, [
            ctx.organizationId,
            invoiceNumber,
          ])
        ).rows.length > 0
      ) {
        seq += 1;
        invoiceNumber = `${settings.invoice_prefix}-${year}-${String(seq).padStart(4, '0')}`;
      }
      await tx.client.query(`UPDATE invoice_settings SET next_sequence = $2 WHERE organization_id = $1`, [
        ctx.organizationId,
        seq + 1,
      ]);
      const dueDate = new Date(Date.now() + settings.payment_terms_days * 86400_000).toISOString().slice(0, 10);

      const invRes = await tx.client.query<{ id: string }>(
        `INSERT INTO invoices (
           organization_id, farm_id, customer_id, order_id, invoice_number, status, currency,
           subtotal_minor, discount_minor, tax_minor, total_minor, paid_minor, issued_at, due_date, created_by_user_id
         ) VALUES ($1, $2, $3, $4, $5, 'issued', $6, $7, $8, $9, $10, 0, NOW(), $11, $12) RETURNING id`,
        [
          ctx.organizationId,
          order.farm_id,
          order.customer_id,
          order.id,
          invoiceNumber,
          order.currency,
          order.subtotal_minor,
          order.discount_minor,
          order.tax_minor,
          order.total_minor,
          dueDate,
          ctx.userId,
        ],
      );
      createdInvoiceId = invRes.rows[0].id;
      for (const l of lines) {
        await tx.client.query(
          `INSERT INTO invoice_lines (
             organization_id, invoice_id, description, quantity, unit, unit_price_minor, discount_minor, tax_rate_bps, line_total_minor
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            ctx.organizationId,
            createdInvoiceId,
            l.description,
            l.quantity,
            l.unit,
            l.unit_price_minor,
            l.discount_minor,
            l.tax_rate_bps,
            l.line_total_minor,
          ],
        );
      }
    }

    if (nextStage === 'cancelled') {
      const activeRes = (
        await tx.client.query<{ id: string; product_id: string; batch_id: string | null; stock_location_id: string; quantity: string }>(
          `SELECT * FROM stock_reservations WHERE order_id = $1 AND status = 'active'`,
          [order.id],
        )
      ).rows;
      for (const r of activeRes) {
        await tx.client.query(
          `UPDATE stock_balances SET reserved_qty = GREATEST(0, reserved_qty - $2), version = version + 1 WHERE organization_id = $1 AND product_id = $3 AND stock_location_id = $4`,
          [ctx.organizationId, Number(r.quantity), r.product_id, r.stock_location_id],
        );
        await tx.client.query(`UPDATE stock_reservations SET status = 'released', released_at = NOW() WHERE id = $1`, [r.id]);
      }
    }

    await tx.client.query(`UPDATE sales_orders SET stage = $2, updated_at = NOW() WHERE id = $1`, [order.id, nextStage]);
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: order.farm_id,
      actorUserId: ctx.userId,
      eventType: `sales_order.${nextStage}`,
      entityType: 'sales_order',
      entityId: order.id,
      newValues: { nextStage, createdInvoiceId },
    });

    return { stage: nextStage, createdInvoiceId };
  });
}

export async function createInternalTransfer(
  ctx: AuthContext,
  input: {
    farmId: string;
    productId: string;
    fromLocationId: string;
    toLocationId: string;
    businessUnitName: string;
    quantity: number;
    notes?: string;
  },
) {
  requirePermission(ctx, 'stock.issue', { farmId: input.farmId });
  return withAuthTenantTx(ctx, async (tx) => {
    const prod = (
      await tx.client.query<{ id: string; name: string; unit: string; purchase_cost_minor: number; currency: string }>(
        `SELECT id, name, unit, purchase_cost_minor, currency FROM stock_products WHERE id = $1 AND organization_id = $2`,
        [input.productId, ctx.organizationId],
      )
    ).rows[0];
    if (!prod) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Produit introuvable');

    const bal = (
      await tx.client.query<{ id: string; batch_id: string | null; on_hand_qty: string; reserved_qty: string }>(
        `SELECT id, batch_id, on_hand_qty, reserved_qty
         FROM stock_balances WHERE organization_id = $1 AND product_id = $2 AND stock_location_id = $3
         ORDER BY (on_hand_qty - reserved_qty) DESC LIMIT 1`,
        [ctx.organizationId, prod.id, input.fromLocationId],
      )
    ).rows[0];
    const avail = bal ? Number(bal.on_hand_qty) - Number(bal.reserved_qty) : 0;
    if (!bal || avail < input.quantity) {
      throw new ApiError(409, 'INSUFFICIENT_STOCK', `Stock disponible insuffisant (${avail} < ${input.quantity})`);
    }

    await tx.client.query(
      `UPDATE stock_balances SET on_hand_qty = on_hand_qty - $2, version = version + 1, updated_at = NOW() WHERE id = $1`,
      [bal.id, input.quantity],
    );

    const destBal = (
      await tx.client.query<{ id: string }>(
        `SELECT id FROM stock_balances WHERE organization_id = $1 AND product_id = $2 AND stock_location_id = $3 LIMIT 1`,
        [ctx.organizationId, prod.id, input.toLocationId],
      )
    ).rows[0];
    if (destBal) {
      await tx.client.query(`UPDATE stock_balances SET on_hand_qty = on_hand_qty + $2, version = version + 1 WHERE id = $1`, [
        destBal.id,
        input.quantity,
      ]);
    } else {
      await tx.client.query(
        `INSERT INTO stock_balances (organization_id, product_id, batch_id, stock_location_id, on_hand_qty, reserved_qty)
         VALUES ($1, $2, $3, $4, $5, 0)`,
        [ctx.organizationId, prod.id, bal.batch_id, input.toLocationId, input.quantity],
      );
    }

    const internalCostMinor = Math.round(input.quantity * Number(prod.purchase_cost_minor || 0));

    await tx.client.query(
      `INSERT INTO stock_movements (
         organization_id, farm_id, product_id, batch_id, movement_type, quantity, unit,
         unit_cost_minor, total_cost_minor, currency, from_location_id, to_location_id, reason, actor_user_id
       ) VALUES ($1, $2, $3, $4, 'internal_transfer', $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        ctx.organizationId,
        input.farmId,
        prod.id,
        bal.batch_id,
        input.quantity,
        prod.unit,
        prod.purchase_cost_minor,
        internalCostMinor,
        prod.currency,
        input.fromLocationId,
        input.toLocationId,
        `Transfert interne vers ${input.businessUnitName}`,
        ctx.userId,
      ],
    );

    // is_external_revenue MUST remain FALSE
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO internal_transfers (
         organization_id, farm_id, product_id, batch_id, from_location_id, to_location_id,
         business_unit_name, quantity, unit, internal_cost_minor, currency, is_external_revenue, notes, transferred_by_user_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, FALSE, $12, $13) RETURNING id`,
      [
        ctx.organizationId,
        input.farmId,
        prod.id,
        bal.batch_id,
        input.fromLocationId,
        input.toLocationId,
        input.businessUnitName.trim(),
        input.quantity,
        prod.unit,
        internalCostMinor,
        prod.currency,
        input.notes || '',
        ctx.userId,
      ],
    );

    return { id: ins.rows[0].id, internalCostMinor, isExternalRevenue: false };
  });
}

export async function listInternalTransfers(ctx: AuthContext) {
  if (!ctx.permissions.has('stock.read') && !ctx.permissions.has('sales.create') && !ctx.permissions.has('finance.read')) {
    requirePermission(ctx, 'stock.read');
  }
  return withAuthTenantTx(ctx, async (tx) => {
    const res = await tx.client.query(
      `SELECT it.*, sp.name AS product_name, fl.name AS from_location_name, tl.name AS to_location_name
       FROM internal_transfers it
       JOIN stock_products sp ON sp.id = it.product_id
       JOIN stock_locations fl ON fl.id = it.from_location_id
       JOIN stock_locations tl ON tl.id = it.to_location_id
       WHERE it.organization_id = $1
       ORDER BY it.transferred_at DESC`,
      [ctx.organizationId],
    );
    return res.rows;
  });
}

export async function listInvoices(ctx: AuthContext) {
  if (!ctx.permissions.has('invoices.issue') && !ctx.permissions.has('finance.read')) {
    requirePermission(ctx, 'finance.read');
  }
  return withAuthTenantTx(ctx, async (tx) => {
    const res = await tx.client.query(
      `SELECT i.*, c.name AS customer_name, c.company_name
       FROM invoices i
       JOIN customers c ON c.id = i.customer_id
       WHERE i.organization_id = $1
       ORDER BY i.created_at DESC`,
      [ctx.organizationId],
    );
    return res.rows;
  });
}

export async function recordPayment(
  ctx: AuthContext,
  invoiceId: string,
  input: { amountMinor: number; method: 'cash' | 'mobile_money' | 'transfer' | 'card' | 'check'; reference?: string; notes?: string },
) {
  requirePermission(ctx, 'invoices.issue');
  if (input.amountMinor <= 0) throw new ApiError(400, 'INVALID_AMOUNT', 'Le montant doit être positif');

  return withAuthTenantTx(ctx, async (tx) => {
    const inv = (
      await tx.client.query<{ id: string; farm_id: string; order_id: string | null; currency: string; total_minor: number; paid_minor: number; status: string }>(
        `SELECT * FROM invoices WHERE id = $1 AND organization_id = $2`,
        [invoiceId, ctx.organizationId],
      )
    ).rows[0];
    if (!inv) throw new ApiError(404, 'INVOICE_NOT_FOUND', 'Facture introuvable');
    if (inv.status === 'void' || inv.status === 'credited') {
      throw new ApiError(409, 'INVOICE_NOT_PAYABLE', 'Facture annulée ou créditée');
    }

    const remaining = Number(inv.total_minor) - Number(inv.paid_minor);
    if (input.amountMinor > remaining) {
      throw new ApiError(400, 'OVERPAYMENT', `Le paiement (${input.amountMinor}) dépasse le solde dû (${remaining})`);
    }

    await tx.client.query(
      `INSERT INTO payments (organization_id, invoice_id, amount_minor, currency, method, reference, notes, received_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [ctx.organizationId, inv.id, input.amountMinor, inv.currency, input.method, input.reference || '', input.notes || '', ctx.userId],
    );

    const newPaid = Number(inv.paid_minor) + input.amountMinor;
    const newStatus = newPaid >= Number(inv.total_minor) ? 'paid' : 'partially_paid';

    await tx.client.query(`UPDATE invoices SET paid_minor = $2, status = $3, updated_at = NOW() WHERE id = $1`, [
      inv.id,
      newPaid,
      newStatus,
    ]);

    if (newStatus === 'paid' && inv.order_id) {
      await tx.client.query(`UPDATE sales_orders SET stage = 'paid', updated_at = NOW() WHERE id = $1`, [inv.order_id]);
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: inv.farm_id,
      actorUserId: ctx.userId,
      eventType: 'payment.recorded',
      entityType: 'invoice',
      entityId: inv.id,
      newValues: { amountMinor: input.amountMinor, newPaid, newStatus },
    });

    return { paidMinor: newPaid, status: newStatus, balanceDueMinor: Number(inv.total_minor) - newPaid };
  });
}

export async function issueCreditNote(ctx: AuthContext, invoiceId: string, input: { amountMinor: number; reason: string }) {
  requirePermission(ctx, 'invoices.issue');
  return withAuthTenantTx(ctx, async (tx) => {
    const inv = (
      await tx.client.query<{ id: string; farm_id: string; currency: string; total_minor: number }>(
        `SELECT * FROM invoices WHERE id = $1 AND organization_id = $2`,
        [invoiceId, ctx.organizationId],
      )
    ).rows[0];
    if (!inv) throw new ApiError(404, 'INVOICE_NOT_FOUND', 'Facture introuvable');
    const creditNumber = `AV-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
    await tx.client.query(
      `INSERT INTO credit_notes (organization_id, invoice_id, credit_number, amount_minor, currency, reason, issued_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [ctx.organizationId, inv.id, creditNumber, input.amountMinor, inv.currency, input.reason, ctx.userId],
    );
    if (input.amountMinor >= Number(inv.total_minor)) {
      await tx.client.query(`UPDATE invoices SET status = 'credited', updated_at = NOW() WHERE id = $1`, [inv.id]);
    }
    return { creditNumber };
  });
}

export async function generateInvoicePdfBuffer(ctx: AuthContext, invoiceId: string): Promise<{ buffer: Buffer; filename: string }> {
  if (!ctx.permissions.has('invoices.issue') && !ctx.permissions.has('finance.read')) {
    requirePermission(ctx, 'finance.read');
  }
  const data = await withAuthTenantTx(ctx, async (tx) => {
    const inv = (
      await tx.client.query(
        `SELECT i.*, c.name AS customer_name, c.company_name, c.address AS customer_address, c.phone AS customer_phone
         FROM invoices i JOIN customers c ON c.id = i.customer_id
         WHERE i.id = $1 AND i.organization_id = $2`,
        [invoiceId, ctx.organizationId],
      )
    ).rows[0];
    if (!inv) throw new ApiError(404, 'INVOICE_NOT_FOUND', 'Facture introuvable');
    const lines = (await tx.client.query(`SELECT * FROM invoice_lines WHERE invoice_id = $1`, [invoiceId])).rows;
    const settings = (await tx.client.query(`SELECT * FROM invoice_settings WHERE organization_id = $1`, [ctx.organizationId])).rows[0];
    return { inv, lines, settings };
  });

  const { inv, lines, settings } = data;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const loc = ctx.locale;
  const cur = String(inv.currency || 'XOF');

  doc.setFillColor(23, 75, 58);
  doc.rect(0, 0, 595, 72, 'F');
  doc.setTextColor(248, 247, 242);
  doc.setFontSize(20);
  doc.text(String(settings?.company_name || ctx.organizationName), 40, 38);
  doc.setFontSize(10);
  doc.text(`FACTURE / INVOICE ${String(inv.invoice_number)}`, 40, 56);

  doc.setTextColor(38, 51, 46);
  doc.setFontSize(11);
  doc.text(`${loc === 'fr' ? 'Client' : 'Customer'}: ${String(inv.customer_name)}`, 40, 104);
  if (inv.customer_address) doc.text(String(inv.customer_address), 40, 120);
  doc.text(`${loc === 'fr' ? 'Statut' : 'Status'}: ${String(inv.status)}`, 400, 104);
  if (inv.due_date) doc.text(`${loc === 'fr' ? 'Échéance' : 'Due'}: ${String(inv.due_date)}`, 400, 120);

  let y = 160;
  doc.setFontSize(10);
  doc.text('Description', 40, y);
  doc.text('Qté', 320, y);
  doc.text('Total', 470, y);
  y += 8;
  doc.line(40, y, 555, y);
  y += 18;

  for (const line of lines) {
    doc.text(String(line.description).slice(0, 48), 40, y);
    doc.text(`${String(line.quantity)} ${String(line.unit)}`, 320, y);
    doc.text(formatMoney(Number(line.line_total_minor), cur, loc), 470, y);
    y += 18;
  }

  y += 12;
  doc.line(300, y, 555, y);
  y += 20;
  doc.setFontSize(11);
  doc.text(`Total: ${formatMoney(Number(inv.total_minor), cur, loc)}`, 380, y);
  y += 18;
  doc.text(`${loc === 'fr' ? 'Encaissé' : 'Paid'}: ${formatMoney(Number(inv.paid_minor), cur, loc)}`, 380, y);
  y += 18;
  doc.text(
    `${loc === 'fr' ? 'Reste dû' : 'Balance due'}: ${formatMoney(Number(inv.total_minor) - Number(inv.paid_minor), cur, loc)}`,
    380,
    y,
  );

  if (settings?.footer_terms) {
    doc.setFontSize(9);
    doc.setTextColor(84, 100, 93);
    doc.text(String(settings.footer_terms).slice(0, 110), 40, 780);
  }

  const arrayBuffer = doc.output('arraybuffer');
  return {
    buffer: Buffer.from(arrayBuffer),
    filename: `${String(inv.invoice_number)}.pdf`,
  };
}

export async function recordExpense(
  ctx: AuthContext,
  input: { farmId: string; lotId?: string | null; category: 'feed' | 'veterinary' | 'staff' | 'purchase' | 'utilities' | 'other'; description: string; amountMinor: number },
) {
  if (!ctx.permissions.has('finance.read') && !ctx.permissions.has('settings.manage')) {
    requirePermission(ctx, 'finance.read');
  }
  return withAuthTenantTx(ctx, async (tx) => {
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO expenses (organization_id, farm_id, lot_id, category, description, amount_minor, currency, recorded_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [ctx.organizationId, input.farmId, input.lotId ?? null, input.category, input.description.trim(), input.amountMinor, ctx.organizationCurrency, ctx.userId],
    );
    if (input.lotId && (input.category === 'feed' || input.category === 'veterinary' || input.category === 'purchase' || input.category === 'other')) {
      await tx.client.query(
        `INSERT INTO lot_cost_allocations (organization_id, farm_id, lot_id, category, amount_minor, currency, source_type, source_id, description)
         VALUES ($1, $2, $3, $4, $5, $6, 'expense', $7, $8)`,
        [ctx.organizationId, input.farmId, input.lotId, input.category, input.amountMinor, ctx.organizationCurrency, ins.rows[0].id, input.description],
      );
    }
    return { id: ins.rows[0].id };
  });
}

export async function updateExpense(
  ctx: AuthContext,
  expenseId: string,
  input: {
    category?: 'feed' | 'veterinary' | 'staff' | 'purchase' | 'utilities' | 'other';
    description?: string;
    amountMinor?: number;
  },
) {
  if (!ctx.permissions.has('finance.read') && !ctx.permissions.has('settings.manage')) {
    requirePermission(ctx, 'finance.read');
  }
  return withAuthTenantTx(ctx, async (tx) => {
    const curRes = await tx.client.query<{
      id: string;
      farm_id: string;
      lot_id: string | null;
      category: string;
      description: string;
      amount_minor: string;
    }>(`SELECT id, farm_id, lot_id, category, description, amount_minor FROM expenses WHERE id = $1 AND organization_id = $2`, [
      expenseId,
      ctx.organizationId,
    ]);
    const cur = curRes.rows[0];
    if (!cur) throw new ApiError(404, 'EXPENSE_NOT_FOUND', 'Dépense introuvable');

    const nextCategory = input.category ?? cur.category;
    const nextDescription = input.description !== undefined ? input.description.trim() : cur.description;
    const nextAmount = input.amountMinor ?? Number(cur.amount_minor || 0);

    await tx.client.query(
      `UPDATE expenses SET category = $2, description = $3, amount_minor = $4 WHERE id = $1 AND organization_id = $5`,
      [expenseId, nextCategory, nextDescription, nextAmount, ctx.organizationId],
    );
    await tx.client.query(
      `UPDATE lot_cost_allocations SET category = $2, description = $3, amount_minor = $4
       WHERE organization_id = $1 AND source_type = 'expense' AND source_id = $5`,
      [ctx.organizationId, nextCategory, nextDescription, nextAmount, expenseId],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: cur.farm_id,
      actorUserId: ctx.userId,
      eventType: 'expense.updated',
      entityType: 'expense',
      entityId: expenseId,
      previousValues: { category: cur.category, description: cur.description, amountMinor: Number(cur.amount_minor) },
      newValues: { category: nextCategory, description: nextDescription, amountMinor: nextAmount },
    });
    return { id: expenseId, updated: true };
  });
}

export async function deleteExpense(ctx: AuthContext, expenseId: string) {
  if (!ctx.permissions.has('finance.read') && !ctx.permissions.has('settings.manage')) {
    requirePermission(ctx, 'finance.read');
  }
  return withAuthTenantTx(ctx, async (tx) => {
    const curRes = await tx.client.query<{ id: string; farm_id: string; description: string; amount_minor: string }>(
      `SELECT id, farm_id, description, amount_minor FROM expenses WHERE id = $1 AND organization_id = $2`,
      [expenseId, ctx.organizationId],
    );
    const cur = curRes.rows[0];
    if (!cur) throw new ApiError(404, 'EXPENSE_NOT_FOUND', 'Dépense introuvable');

    await tx.client.query(
      `DELETE FROM lot_cost_allocations WHERE organization_id = $1 AND source_type = 'expense' AND source_id = $2`,
      [ctx.organizationId, expenseId],
    );
    await tx.client.query(`DELETE FROM expenses WHERE id = $1 AND organization_id = $2`, [expenseId, ctx.organizationId]);
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: cur.farm_id,
      actorUserId: ctx.userId,
      eventType: 'expense.deleted',
      entityType: 'expense',
      entityId: expenseId,
      previousValues: { description: cur.description, amountMinor: Number(cur.amount_minor) },
    });
    return { id: expenseId, deleted: true };
  });
}

export interface DateRangeFilter {
  from?: string;
  to?: string;
}

function buildDateBounds(range?: DateRangeFilter): { fromDate: Date | null; toDate: Date | null } {
  const fromDate = range?.from ? new Date(`${range.from.slice(0, 10)}T00:00:00.000Z`) : null;
  const toDate = range?.to ? new Date(`${range.to.slice(0, 10)}T23:59:59.999Z`) : null;
  return {
    fromDate: fromDate && !Number.isNaN(fromDate.getTime()) ? fromDate : null,
    toDate: toDate && !Number.isNaN(toDate.getTime()) ? toDate : null,
  };
}

export async function listExpenses(
  ctx: AuthContext,
  filters?: { farmId?: string; from?: string; to?: string; category?: string; limit?: number },
) {
  requirePermission(ctx, 'finance.read', { farmId: filters?.farmId });
  const { fromDate, toDate } = buildDateBounds(filters);

  return withAuthTenantTx(ctx, async (tx) => {
    const params: unknown[] = [ctx.organizationId];
    const where: string[] = ['e.organization_id = $1'];
    if (filters?.farmId) {
      params.push(filters.farmId);
      where.push(`e.farm_id = $${params.length}`);
    }
    if (filters?.category) {
      params.push(filters.category);
      where.push(`e.category = $${params.length}`);
    }
    if (fromDate) {
      params.push(fromDate);
      where.push(`e.incurred_at >= $${params.length}`);
    }
    if (toDate) {
      params.push(toDate);
      where.push(`e.incurred_at <= $${params.length}`);
    }
    const lim = Math.min(200, Math.max(1, filters?.limit ?? 80));
    params.push(lim);

    const res = await tx.client.query(
      `SELECT e.*, l.code AS lot_code, u.full_name AS recorded_by_name
       FROM expenses e
       LEFT JOIN animal_lots l ON l.id = e.lot_id
       LEFT JOIN users u ON u.id = e.recorded_by_user_id
       WHERE ${where.join(' AND ')}
       ORDER BY e.incurred_at DESC
       LIMIT $${params.length}`,
      params,
    );
    return res.rows;
  });
}

export async function getFinancialSummary(ctx: AuthContext, farmId?: string, range?: DateRangeFilter) {
  requirePermission(ctx, 'finance.read', { farmId });
  const { fromDate, toDate } = buildDateBounds(range);

  return withAuthTenantTx(ctx, async (tx) => {
    const mkFilter = (col: string, baseParams: unknown[], farmCol?: string) => {
      const p = [...baseParams];
      const conds: string[] = [];
      if (farmId && farmCol) {
        p.push(farmId);
        conds.push(`${farmCol} = $${p.length}`);
      }
      if (fromDate) {
        p.push(fromDate);
        conds.push(`${col} >= $${p.length}`);
      }
      if (toDate) {
        p.push(toDate);
        conds.push(`${col} <= $${p.length}`);
      }
      return { sql: conds.length ? `AND ${conds.join(' AND ')}` : '', params: p };
    };

    const invF = mkFilter('COALESCE(issued_at, created_at)', [ctx.organizationId], 'farm_id');
    const invRes = await tx.client.query<{ total: string }>(
      `SELECT COALESCE(SUM(total_minor), 0) AS total
       FROM invoices WHERE organization_id = $1 AND status IN ('issued', 'partially_paid', 'paid') ${invF.sql}`,
      invF.params,
    );
    const credF = mkFilter('cn.issued_at', [ctx.organizationId], 'i.farm_id');
    const creditRes = await tx.client.query<{ total: string }>(
      `SELECT COALESCE(SUM(cn.amount_minor), 0) AS total
       FROM credit_notes cn JOIN invoices i ON i.id = cn.invoice_id
       WHERE cn.organization_id = $1 ${credF.sql}`,
      credF.params,
    );
    const salesRevenueMinor = Math.max(0, Number(invRes.rows[0].total) - Number(creditRes.rows[0].total));

    const payF = mkFilter('p.received_at', [ctx.organizationId], 'i.farm_id');
    const payRes = await tx.client.query<{ total: string }>(
      `SELECT COALESCE(SUM(p.amount_minor), 0) AS total
       FROM payments p JOIN invoices i ON i.id = p.invoice_id
       WHERE p.organization_id = $1 ${payF.sql}`,
      payF.params,
    );
    const collectedCashMinor = Number(payRes.rows[0].total);
    const outstandingReceivablesMinor = Math.max(0, salesRevenueMinor - collectedCashMinor);

    const allocF = mkFilter('allocated_at', [ctx.organizationId], 'farm_id');
    const allocRes = await tx.client.query<{ category: string; total: string }>(
      `SELECT category, COALESCE(SUM(amount_minor), 0) AS total
       FROM lot_cost_allocations
       WHERE organization_id = $1 ${allocF.sql}
       GROUP BY category`,
      allocF.params,
    );
    const expF = mkFilter('incurred_at', [ctx.organizationId], 'farm_id');
    const expRes = await tx.client.query<{ category: string; total: string }>(
      `SELECT category, COALESCE(SUM(amount_minor), 0) AS total
       FROM expenses
       WHERE organization_id = $1 AND lot_id IS NULL ${expF.sql}
       GROUP BY category`,
      expF.params,
    );

    const costMap = new Map<string, number>();
    for (const r of [...allocRes.rows, ...expRes.rows]) {
      costMap.set(r.category, (costMap.get(r.category) ?? 0) + Number(r.total));
    }

    const feedCostsMinor = costMap.get('feed') ?? 0;
    const vetCostsMinor = costMap.get('veterinary') ?? 0;
    const staffCostsMinor = costMap.get('staff') ?? 0;
    const purchaseCostsMinor = costMap.get('purchase') ?? 0;
    const otherCostsMinor = (costMap.get('utilities') ?? 0) + (costMap.get('other') ?? 0);
    const totalCostsMinor = feedCostsMinor + vetCostsMinor + staffCostsMinor + purchaseCostsMinor + otherCostsMinor;

    const grossMarginMinor = salesRevenueMinor - (feedCostsMinor + vetCostsMinor + purchaseCostsMinor);
    const estimatedProfitMinor = salesRevenueMinor - totalCostsMinor;
    const realizedProfitMinor = collectedCashMinor - totalCostsMinor;

    const intF = mkFilter('transferred_at', [ctx.organizationId], 'farm_id');
    const intRes = await tx.client.query<{ total: string }>(
      `SELECT COALESCE(SUM(internal_cost_minor), 0) AS total
       FROM internal_transfers WHERE organization_id = $1 ${intF.sql}`,
      intF.params,
    );
    const internalTransferCostMinor = Number(intRes.rows[0].total);

    const lotProfitability = (
      await tx.client.query<{
        id: string;
        code: string;
        name: string;
        living_count: number;
        allocated_cost_minor: string;
        lot_sales_minor: string;
      }>(
        `SELECT l.id, l.code, l.name, l.living_count,
                COALESCE((SELECT SUM(lca.amount_minor) FROM lot_cost_allocations lca WHERE lca.lot_id = l.id), 0) AS allocated_cost_minor,
                COALESCE((SELECT SUM(sol.line_total_minor) FROM sales_order_lines sol JOIN sales_orders so ON so.id = sol.order_id WHERE sol.lot_id = l.id AND so.stage IN ('delivered','invoiced','paid')), 0) AS lot_sales_minor
         FROM animal_lots l
         WHERE l.organization_id = $1 ${farmId ? 'AND l.farm_id = $2' : ''}
         ORDER BY l.code ASC`,
        farmId ? [ctx.organizationId, farmId] : [ctx.organizationId],
      )
    ).rows.map((r) => ({
      ...r,
      allocatedCostMinor: Number(r.allocated_cost_minor),
      lotSalesMinor: Number(r.lot_sales_minor),
      estimatedNetMinor: Number(r.lot_sales_minor) - Number(r.allocated_cost_minor),
    }));

    const expListF = mkFilter('e.incurred_at', [ctx.organizationId], 'e.farm_id');
    const expensesList = (
      await tx.client.query(
        `SELECT e.*, l.code AS lot_code, u.full_name AS recorded_by_name
         FROM expenses e
         LEFT JOIN animal_lots l ON l.id = e.lot_id
         LEFT JOIN users u ON u.id = e.recorded_by_user_id
         WHERE e.organization_id = $1 ${expListF.sql}
         ORDER BY e.incurred_at DESC LIMIT 80`,
        expListF.params,
      )
    ).rows;

    return {
      currency: ctx.organizationCurrency,
      salesRevenueMinor,
      collectedCashMinor,
      outstandingReceivablesMinor,
      feedCostsMinor,
      vetCostsMinor,
      staffCostsMinor,
      purchaseCostsMinor,
      otherCostsMinor,
      totalCostsMinor,
      grossMarginMinor,
      realizedProfitMinor,
      estimatedProfitMinor,
      internalTransferCostMinor,
      lotProfitability,
      expenses: expensesList,
    };
  });
}
