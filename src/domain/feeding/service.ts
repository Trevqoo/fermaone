import { withAuthTenantTx, type AuthContext, requirePermission, ApiError } from '@/lib/auth/session';
import { recordAudit } from '@/domain/identity/audit';

export async function listFeedingOverview(ctx: AuthContext, farmId?: string) {
  requirePermission(ctx, 'animals.read', { farmId });
  return withAuthTenantTx(ctx, async (tx) => {
    const plans = (
      await tx.client.query(
        `SELECT fp.*, l.code AS lot_code, l.name AS lot_name, l.living_count, sp.name AS product_name
         FROM feeding_plans fp
         JOIN animal_lots l ON l.id = fp.lot_id
         LEFT JOIN stock_products sp ON sp.id = fp.product_id
         WHERE fp.organization_id = $1 ${farmId ? 'AND fp.farm_id = $2' : ''}
         ORDER BY fp.created_at DESC`,
        farmId ? [ctx.organizationId, farmId] : [ctx.organizationId],
      )
    ).rows;

    const logs = (
      await tx.client.query(
        `SELECT fl.*, l.code AS lot_code, l.name AS lot_name, sp.name AS product_name, u.full_name AS worker_name
         FROM feeding_logs fl
         JOIN animal_lots l ON l.id = fl.lot_id
         LEFT JOIN stock_products sp ON sp.id = fl.product_id
         LEFT JOIN users u ON u.id = fl.distributed_by_user_id
         WHERE fl.organization_id = $1 ${farmId ? 'AND fl.farm_id = $2' : ''}
         ORDER BY fl.distributed_at DESC LIMIT 50`,
        farmId ? [ctx.organizationId, farmId] : [ctx.organizationId],
      )
    ).rows;

    return { plans, logs };
  });
}

export async function recordFeedingLog(
  ctx: AuthContext,
  input: {
    lotId: string;
    feedingPlanId?: string | null;
    taskId?: string | null;
    productId?: string | null;
    batchId?: string | null;
    stockLocationId?: string | null;
    plannedQty: number;
    actualQty: number;
    unit?: string;
    notes?: string;
    allowShortageDefer?: boolean;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const lotRes = await tx.client.query<{
      id: string;
      farm_id: string;
      species_id: string;
      code: string;
      species_code: string;
      species_name_fr: string;
    }>(
      `SELECT l.id, l.farm_id, l.species_id, l.code, s.code AS species_code, s.name_fr AS species_name_fr
       FROM animal_lots l
       JOIN species s ON s.id = l.species_id
       WHERE l.id = $1 AND l.organization_id = $2`,
      [input.lotId, ctx.organizationId],
    );
    const lot = lotRes.rows[0];
    if (!lot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable');

    requirePermission(ctx, 'tasks.complete', { farmId: lot.farm_id, speciesId: lot.species_id, lotId: lot.id });

    let costMinor = 0;
    let currency = ctx.organizationCurrency;
    let status: 'completed' | 'partial' | 'shortage_deferred' =
      input.actualQty < input.plannedQty ? 'partial' : 'completed';

    if (input.productId && input.actualQty > 0) {
      const pRes = await tx.client.query<{
        id: string;
        name: string;
        category: string;
        unit: string;
        purchase_cost_minor: number;
        currency: string;
        target_species_codes: string[];
      }>(
        `SELECT id, name, category, unit, purchase_cost_minor, currency, target_species_codes
         FROM stock_products WHERE id = $1 AND organization_id = $2`,
        [input.productId, ctx.organizationId],
      );
      const prod = pRes.rows[0];
      if (!prod) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Aliment introuvable');
      if (prod.category !== 'feed') {
        throw new ApiError(
          400,
          'PRODUCT_CATEGORY_MISMATCH',
          'Ce produit n’est pas un aliment et ne peut pas être distribué comme nourriture',
        );
      }
      const targetCodes = Array.isArray(prod.target_species_codes) ? prod.target_species_codes : [];
      if (targetCodes.length > 0 && !targetCodes.includes(lot.species_code)) {
        throw new ApiError(
          400,
          'SPECIES_PRODUCT_MISMATCH',
          `Cet aliment (${prod.name}) correspond à une autre espèce animale et ne peut pas être donné au lot ${lot.code} (${lot.species_name_fr})`,
        );
      }
      currency = prod.currency;

      // Locate stock balance row
      const balRes = await tx.client.query<{
        id: string;
        stock_location_id: string;
        batch_id: string | null;
        on_hand_qty: string;
        reserved_qty: string;
      }>(
        `SELECT id, stock_location_id, batch_id, on_hand_qty, reserved_qty
         FROM stock_balances
         WHERE organization_id = $1 AND product_id = $2
           ${input.stockLocationId ? 'AND stock_location_id = $3' : ''}
         ORDER BY (on_hand_qty - reserved_qty) DESC
         LIMIT 1`,
        input.stockLocationId ? [ctx.organizationId, prod.id, input.stockLocationId] : [ctx.organizationId, prod.id],
      );
      const bal = balRes.rows[0];
      const available = bal ? Number(bal.on_hand_qty) - Number(bal.reserved_qty) : 0;

      if (!bal || available < input.actualQty) {
        if (!input.allowShortageDefer) {
          throw new ApiError(
            409,
            'INSUFFICIENT_STOCK',
            `Stock insuffisant pour ${prod.name} (disponible : ${available} ${prod.unit}, demandé : ${input.actualQty} ${prod.unit})`,
          );
        }
        status = 'shortage_deferred';
      } else {
        await tx.client.query(
          `UPDATE stock_balances
           SET on_hand_qty = on_hand_qty - $2, version = version + 1, updated_at = NOW()
           WHERE id = $1`,
          [bal.id, input.actualQty],
        );

        costMinor = Math.round(input.actualQty * Number(prod.purchase_cost_minor));
        await tx.client.query(
          `INSERT INTO stock_movements (
             organization_id, farm_id, product_id, batch_id, movement_type, quantity, unit,
             unit_cost_minor, total_cost_minor, currency, from_location_id, lot_id,
             reference_type, reference_id, reason, actor_user_id
           ) VALUES ($1, $2, $3, $4, 'issue', $5, $6, $7, $8, $9, $10, $11, 'feeding', $12, $13, $14)`,
          [
            ctx.organizationId,
            lot.farm_id,
            prod.id,
            bal.batch_id,
            input.actualQty,
            prod.unit,
            prod.purchase_cost_minor,
            costMinor,
            currency,
            bal.stock_location_id,
            lot.id,
            input.taskId || 'direct',
            `Alimentation lot ${lot.code}`,
            ctx.userId,
          ],
        );

        if (costMinor > 0) {
          await tx.client.query(
            `INSERT INTO lot_cost_allocations (
               organization_id, farm_id, lot_id, category, amount_minor, currency, source_type, source_id, description
             ) VALUES ($1, $2, $3, 'feed', $4, $5, 'feeding_log', $6, $7)`,
            [
              ctx.organizationId,
              lot.farm_id,
              lot.id,
              costMinor,
              currency,
              input.taskId || 'direct',
              `${prod.name} (${input.actualQty} ${prod.unit})`,
            ],
          );
        }
      }
    }

    const effectiveQty = status === 'shortage_deferred' ? 0 : input.actualQty;
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO feeding_logs (
         organization_id, farm_id, lot_id, feeding_plan_id, task_id, product_id, batch_id,
         planned_qty, actual_qty, unit, cost_minor, currency, status, notes, distributed_by_user_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING id`,
      [
        ctx.organizationId,
        lot.farm_id,
        lot.id,
        input.feedingPlanId ?? null,
        input.taskId ?? null,
        input.productId ?? null,
        input.batchId ?? null,
        input.plannedQty,
        effectiveQty,
        input.unit || 'kg',
        costMinor,
        currency,
        status,
        input.notes || '',
        ctx.userId,
      ],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: lot.farm_id,
      actorUserId: ctx.userId,
      eventType: 'feeding.logged',
      entityType: 'feeding_log',
      entityId: ins.rows[0].id,
      newValues: { lotId: lot.id, plannedQty: input.plannedQty, actualQty: effectiveQty, costMinor, status },
    });

    return { id: ins.rows[0].id, costMinor, status };
  });
}
