import QRCode from 'qrcode';
import { withAuthTenantTx, type AuthContext, requirePermission, hasScopeAccess, ApiError } from '@/lib/auth/session';
import { recordAudit } from '@/domain/identity/audit';

export async function listInventoryOverview(ctx: AuthContext, farmId?: string) {
  requirePermission(ctx, 'stock.read', { farmId });
  return withAuthTenantTx(ctx, async (tx) => {
    const locations = (
      await tx.client.query(
        `SELECT * FROM stock_locations WHERE organization_id = $1 AND is_active = TRUE ORDER BY name ASC`,
        [ctx.organizationId],
      )
    ).rows;

    const suppliers = (
      await tx.client.query(`SELECT * FROM suppliers WHERE organization_id = $1 ORDER BY name ASC`, [
        ctx.organizationId,
      ])
    ).rows;

    const products = (
      await tx.client.query(
        `SELECT p.*, s.name AS supplier_name,
                COALESCE(SUM(sb.on_hand_qty), 0) AS total_on_hand,
                COALESCE(SUM(sb.reserved_qty), 0) AS total_reserved
         FROM stock_products p
         LEFT JOIN suppliers s ON s.id = p.supplier_id
         LEFT JOIN stock_balances sb ON sb.product_id = p.id
         WHERE p.organization_id = $1 AND p.is_active = TRUE
         GROUP BY p.id, s.name
         ORDER BY p.name ASC`,
        [ctx.organizationId],
      )
    ).rows.map((p) => {
      const onHand = Number(p.total_on_hand || 0);
      const reserved = Number(p.total_reserved || 0);
      const available = Math.max(0, onHand - reserved);
      const threshold = Number(p.min_threshold || 0);
      return {
        ...p,
        onHandQty: onHand,
        reservedQty: reserved,
        availableQty: available,
        lowStock: available <= threshold,
        valuationMinor: Math.round(onHand * Number(p.purchase_cost_minor || 0)),
      };
    });

    const balances = (
      await tx.client.query(
        `SELECT sb.*, p.name AS product_name, p.sku, p.unit, sl.name AS location_name, sl.location_type,
                ib.batch_number, ib.expires_at
         FROM stock_balances sb
         JOIN stock_products p ON p.id = sb.product_id
         JOIN stock_locations sl ON sl.id = sb.stock_location_id
         LEFT JOIN inventory_batches ib ON ib.id = sb.batch_id
         WHERE sb.organization_id = $1
         ORDER BY p.name ASC, sl.name ASC`,
        [ctx.organizationId],
      )
    ).rows;

    const movements = (
      await tx.client.query(
        `SELECT sm.*, p.name AS product_name, p.sku,
                fl.name AS from_location_name, tl.name AS to_location_name,
                l.code AS lot_code, u.full_name AS actor_name
         FROM stock_movements sm
         JOIN stock_products p ON p.id = sm.product_id
         LEFT JOIN stock_locations fl ON fl.id = sm.from_location_id
         LEFT JOIN stock_locations tl ON tl.id = sm.to_location_id
         LEFT JOIN animal_lots l ON l.id = sm.lot_id
         LEFT JOIN users u ON u.id = sm.actor_user_id
         WHERE sm.organization_id = $1
         ORDER BY sm.occurred_at DESC LIMIT 80`,
        [ctx.organizationId],
      )
    ).rows;

    return { products, balances, locations, suppliers, movements };
  });
}

export async function createProduct(
  ctx: AuthContext,
  input: {
    farmId?: string | null;
    supplierId?: string | null;
    sku: string;
    name: string;
    category: 'feed' | 'veterinary' | 'vaccine' | 'equipment' | 'supplies' | 'packaging' | 'sale_product';
    unit: string;
    purchaseCostMinor: number;
    salePriceMinor?: number;
    minThreshold?: number;
    description?: string;
    targetSpeciesCodes?: string[];
    photoFileId?: string | null;
  },
) {
  if (!ctx.permissions.has('stock.receive') && !ctx.permissions.has('settings.manage')) {
    requirePermission(ctx, 'stock.receive');
  }

  const targetCodes = (input.targetSpeciesCodes || [])
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  return withAuthTenantTx(ctx, async (tx) => {
    if (input.photoFileId) {
      const fRes = await tx.client.query<{ id: string }>(
        `SELECT id FROM uploaded_files WHERE id = $1 AND organization_id = $2`,
        [input.photoFileId, ctx.organizationId],
      );
      if (!fRes.rows[0]) throw new ApiError(404, 'FILE_NOT_FOUND', 'Photo produit introuvable');
    }

    const sku = input.sku.trim().toUpperCase();
    const qrCode = `FO-PRD-${sku}`;
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO stock_products (
         organization_id, farm_id, supplier_id, sku, qr_code, name, category, unit,
         purchase_cost_minor, sale_price_minor, currency, min_threshold, description, target_species_codes, photo_file_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15) RETURNING id`,
      [
        ctx.organizationId,
        input.farmId ?? null,
        input.supplierId ?? null,
        sku,
        qrCode,
        input.name.trim(),
        input.category,
        input.unit.trim(),
        input.purchaseCostMinor,
        input.salePriceMinor ?? 0,
        ctx.organizationCurrency,
        input.minThreshold ?? 0,
        input.description || '',
        JSON.stringify(targetCodes),
        input.photoFileId ?? null,
      ],
    );
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: input.farmId ?? null,
      actorUserId: ctx.userId,
      eventType: 'stock_product.created',
      entityType: 'stock_product',
      entityId: ins.rows[0].id,
      newValues: { sku, qrCode, name: input.name, category: input.category, targetSpeciesCodes: targetCodes, photoFileId: input.photoFileId ?? null },
    });
    return { id: ins.rows[0].id, sku, qrCode };
  });
}

export async function updateProduct(
  ctx: AuthContext,
  productId: string,
  input: {
    name?: string;
    category?: 'feed' | 'veterinary' | 'vaccine' | 'equipment' | 'supplies' | 'packaging' | 'sale_product';
    unit?: string;
    purchaseCostMinor?: number;
    salePriceMinor?: number;
    minThreshold?: number;
    targetSpeciesCodes?: string[];
    photoFileId?: string | null;
  },
) {
  if (!ctx.permissions.has('stock.receive') && !ctx.permissions.has('settings.manage')) {
    requirePermission(ctx, 'stock.receive');
  }
  return withAuthTenantTx(ctx, async (tx) => {
    const existing = await tx.client.query<{
      id: string;
      name: string;
      category: string;
      unit: string;
      purchase_cost_minor: string;
      sale_price_minor: string;
      min_threshold: string;
      target_species_codes: string[];
      photo_file_id: string | null;
    }>(`SELECT * FROM stock_products WHERE id = $1 AND organization_id = $2`, [productId, ctx.organizationId]);
    const cur = existing.rows[0];
    if (!cur) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Produit introuvable');

    if (input.photoFileId) {
      const fRes = await tx.client.query<{ id: string }>(
        `SELECT id FROM uploaded_files WHERE id = $1 AND organization_id = $2`,
        [input.photoFileId, ctx.organizationId],
      );
      if (!fRes.rows[0]) throw new ApiError(404, 'FILE_NOT_FOUND', 'Photo produit introuvable');
    }

    const nextName = input.name !== undefined ? input.name.trim() : cur.name;
    const nextCategory = input.category ?? cur.category;
    const nextUnit = input.unit !== undefined ? input.unit.trim() : cur.unit;
    const nextPurchaseCost = input.purchaseCostMinor ?? Number(cur.purchase_cost_minor || 0);
    const nextSalePrice = input.salePriceMinor ?? Number(cur.sale_price_minor || 0);
    const nextMinThreshold = input.minThreshold ?? Number(cur.min_threshold || 0);
    const nextTargets =
      input.targetSpeciesCodes !== undefined
        ? input.targetSpeciesCodes.map((s) => s.trim().toLowerCase()).filter(Boolean)
        : Array.isArray(cur.target_species_codes)
          ? cur.target_species_codes
          : [];
    const nextPhotoId = input.photoFileId !== undefined ? input.photoFileId : cur.photo_file_id;

    await tx.client.query(
      `UPDATE stock_products
       SET name = $2,
           category = $3,
           unit = $4,
           purchase_cost_minor = $5,
           sale_price_minor = $6,
           min_threshold = $7,
           target_species_codes = $8::jsonb,
           photo_file_id = $9,
           updated_at = NOW()
       WHERE id = $1 AND organization_id = $10`,
      [
        productId,
        nextName,
        nextCategory,
        nextUnit,
        nextPurchaseCost,
        nextSalePrice,
        nextMinThreshold,
        JSON.stringify(nextTargets),
        nextPhotoId,
        ctx.organizationId,
      ],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      eventType: 'product.updated',
      entityType: 'stock_product',
      entityId: productId,
      previousValues: { name: cur.name, purchaseCostMinor: Number(cur.purchase_cost_minor), salePriceMinor: Number(cur.sale_price_minor) },
      newValues: { name: nextName, purchaseCostMinor: nextPurchaseCost, salePriceMinor: nextSalePrice, minThreshold: nextMinThreshold },
    });

    return { id: productId, updated: true, photoFileId: nextPhotoId };
  });
}

export async function updateProductPhoto(ctx: AuthContext, productId: string, photoFileId: string | null) {
  return updateProduct(ctx, productId, { photoFileId });
}

export async function createStockLocation(
  ctx: AuthContext,
  input: { farmId?: string | null; code: string; name: string; locationType: 'main_warehouse' | 'farm_warehouse' | 'building' | 'treatment' | 'restaurant' | 'other' },
) {
  requirePermission(ctx, 'stock.adjust');
  return withAuthTenantTx(ctx, async (tx) => {
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO stock_locations (organization_id, farm_id, code, name, location_type)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [ctx.organizationId, input.farmId ?? null, input.code.trim().toUpperCase(), input.name.trim(), input.locationType],
    );
    return { id: ins.rows[0].id };
  });
}

export async function generateProductQrSvg(ctx: AuthContext, productId: string) {
  requirePermission(ctx, 'stock.read');
  const product = await withAuthTenantTx(ctx, async (tx) => {
    const res = await tx.client.query<{ id: string; sku: string; qr_code: string; name: string; unit: string }>(
      `SELECT id, sku, qr_code, name, unit FROM stock_products WHERE id = $1 AND organization_id = $2`,
      [productId, ctx.organizationId],
    );
    return res.rows[0];
  });
  if (!product) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Produit introuvable');
  const svg = await QRCode.toString(product.qr_code, { type: 'svg', margin: 2, width: 220 });
  return { product, svg };
}

export async function lookupQrCode(ctx: AuthContext, rawCode: string) {
  const code = rawCode.trim();
  return withAuthTenantTx(ctx, async (tx) => {
    // Check stock product first
    if (ctx.permissions.has('stock.read')) {
      const pRes = await tx.client.query(
        `SELECT * FROM stock_products WHERE organization_id = $1 AND (qr_code = $2 OR sku = $2) LIMIT 1`,
        [ctx.organizationId, code],
      );
      if (pRes.rows[0]) {
        const prod = pRes.rows[0];
        const balances = (
          await tx.client.query(
            `SELECT sb.*, sl.name AS location_name, sl.location_type, ib.batch_number, ib.expires_at
             FROM stock_balances sb
             JOIN stock_locations sl ON sl.id = sb.stock_location_id
             LEFT JOIN inventory_batches ib ON ib.id = sb.batch_id
             WHERE sb.product_id = $1 AND sb.organization_id = $2`,
            [prod.id, ctx.organizationId],
          )
        ).rows;
        return {
          kind: 'product' as const,
          product: prod,
          balances,
          permittedActions: {
            receive: ctx.permissions.has('stock.receive'),
            issue: ctx.permissions.has('stock.issue'),
            adjust: ctx.permissions.has('stock.adjust'),
          },
        };
      }
    }

    // Check individual animal, lot, or building (supports both raw codes and FO-BLD- / FO-LOT- QR prefixes)
    if (ctx.permissions.has('animals.read')) {
      const normalizedLotCode = code.replace(/^FO-LOT-/i, '');
      const normalizedBuildingCode = code.replace(/^FO-BLD-/i, '');
      const seeRestricted =
        ctx.isOwner ||
        ctx.permissions.has('health.approve') ||
        ctx.permissions.has('settings.manage') ||
        ctx.permissions.has('users.manage');

      const aRes = await tx.client.query(
        `SELECT ia.*, l.code AS lot_code, l.name AS lot_name, l.farm_id, l.species_id, l.building_id,
                COALESCE(lp.is_restricted, FALSE) AS phase_is_restricted,
                b.name AS building_name
         FROM individual_animals ia
         JOIN animal_lots l ON l.id = ia.lot_id
         LEFT JOIN lifecycle_phases lp ON lp.id = l.lifecycle_phase_id
         LEFT JOIN buildings b ON b.id = l.building_id
         WHERE ia.organization_id = $1 AND (UPPER(ia.qr_code) = UPPER($2) OR UPPER(ia.tag_number) = UPPER($2) OR UPPER(COALESCE(ia.rfid_code, '')) = UPPER($2))
         LIMIT 1`,
        [ctx.organizationId, code],
      );
      if (aRes.rows[0]) {
        const ani = aRes.rows[0];
        if (
          (!ani.phase_is_restricted || seeRestricted) &&
          hasScopeAccess(ctx, {
            farmId: ani.farm_id as string,
            speciesId: ani.species_id as string,
            buildingId: (ani.building_id as string | null) ?? undefined,
            lotId: ani.lot_id as string,
          })
        ) {
          return {
            kind: 'animal' as const,
            animal: ani,
          };
        }
      }

      const lRes = await tx.client.query(
        `SELECT l.id, l.farm_id, l.species_id, l.building_id, l.code, l.name, l.living_count, l.health_status, l.is_isolated,
                COALESCE(lp.is_restricted, FALSE) AS phase_is_restricted,
                s.code AS species_code, s.name_fr AS species_name_fr, s.name_en AS species_name_en,
                b.name AS building_name, lp.name_fr AS phase_name_fr, lp.name_en AS phase_name_en
         FROM animal_lots l
         JOIN species s ON s.id = l.species_id
         LEFT JOIN buildings b ON b.id = l.building_id
         LEFT JOIN lifecycle_phases lp ON lp.id = l.lifecycle_phase_id
         WHERE l.organization_id = $1 AND UPPER(l.code) = UPPER($2)
         LIMIT 1`,
        [ctx.organizationId, normalizedLotCode],
      );
      if (lRes.rows[0]) {
        const lot = lRes.rows[0];
        if (
          (!lot.phase_is_restricted || seeRestricted) &&
          hasScopeAccess(ctx, {
            farmId: lot.farm_id as string,
            speciesId: lot.species_id as string,
            buildingId: (lot.building_id as string | null) ?? undefined,
            lotId: lot.id as string,
          })
        ) {
          return {
            kind: 'lot' as const,
            lot,
          };
        }
      }

      const bRes = await tx.client.query(
        `SELECT b.id, b.farm_id, b.code, b.name, b.max_capacity, b.is_isolation, b.compatible_species_codes,
                COALESCE(SUM(l.living_count) FILTER (WHERE l.status = 'active'), 0)::int AS occupancy
         FROM buildings b
         LEFT JOIN animal_lots l ON l.building_id = b.id
         WHERE b.organization_id = $1 AND UPPER(b.code) = UPPER($2)
         GROUP BY b.id
         LIMIT 1`,
        [ctx.organizationId, normalizedBuildingCode],
      );
      if (bRes.rows[0]) {
        const bld = bRes.rows[0];
        if (hasScopeAccess(ctx, { farmId: bld.farm_id as string, buildingId: bld.id as string })) {
          const bLots = (
            await tx.client.query(
              `SELECT l.id, l.farm_id, l.species_id, l.building_id, l.code, l.name, l.living_count,
                      COALESCE(lp.is_restricted, FALSE) AS phase_is_restricted,
                      s.code AS species_code, s.name_fr AS species_name_fr, s.name_en AS species_name_en
               FROM animal_lots l
               JOIN species s ON s.id = l.species_id
               LEFT JOIN lifecycle_phases lp ON lp.id = l.lifecycle_phase_id
               WHERE l.organization_id = $1 AND l.building_id = $2 AND l.status = 'active' AND l.living_count > 0
               ORDER BY l.code ASC`,
              [ctx.organizationId, bld.id],
            )
          ).rows.filter(
            (l) =>
              (!l.phase_is_restricted || seeRestricted) &&
              hasScopeAccess(ctx, {
                farmId: l.farm_id as string,
                speciesId: l.species_id as string,
                buildingId: (l.building_id as string | null) ?? undefined,
                lotId: l.id as string,
              }),
          );
          return {
            kind: 'building' as const,
            building: bld,
            lots: bLots,
          };
        }
      }
    }

    throw new ApiError(404, 'QR_NOT_FOUND', `Référence QR introuvable ou non autorisée : ${code}`);
  });
}

export async function recordStockMovement(
  ctx: AuthContext,
  input: {
    farmId?: string | null;
    productId: string;
    movementType: 'receive' | 'issue' | 'transfer' | 'adjust' | 'damage_expire';
    quantity: number;
    fromLocationId?: string | null;
    toLocationId?: string | null;
    lotId?: string | null;
    batchNumber?: string;
    expiresAt?: string | null;
    unitCostMinor?: number;
    reason?: string;
    expectedVersion?: number;
    adjustDirection?: 'increase' | 'decrease';
  },
) {
  if (input.movementType === 'receive') requirePermission(ctx, 'stock.receive', { farmId: input.farmId });
  else if (input.movementType === 'issue' || input.movementType === 'transfer') {
    requirePermission(ctx, 'stock.issue', { farmId: input.farmId });
  } else {
    requirePermission(ctx, 'stock.adjust', { farmId: input.farmId });
  }

  if (input.quantity <= 0) {
    throw new ApiError(400, 'INVALID_QUANTITY', 'La quantité doit être positive');
  }

  return withAuthTenantTx(ctx, async (tx) => {
    const prodRes = await tx.client.query<{
      id: string;
      name: string;
      category: string;
      unit: string;
      purchase_cost_minor: number;
      currency: string;
      min_threshold: string;
      farm_id: string | null;
      target_species_codes: string[];
    }>(`SELECT * FROM stock_products WHERE id = $1 AND organization_id = $2`, [input.productId, ctx.organizationId]);
    const prod = prodRes.rows[0];
    if (!prod) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Produit introuvable');

    if (input.movementType === 'issue' && input.lotId) {
      const lotSpRes = await tx.client.query<{ code: string; name_fr: string; lot_code: string }>(
        `SELECT s.code, s.name_fr, l.code AS lot_code
         FROM animal_lots l
         JOIN species s ON s.id = l.species_id
         WHERE l.id = $1 AND l.organization_id = $2`,
        [input.lotId, ctx.organizationId],
      );
      const lotSp = lotSpRes.rows[0];
      if (!lotSp) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot cible introuvable');
      const targetCodes = Array.isArray(prod.target_species_codes) ? prod.target_species_codes : [];
      if (targetCodes.length > 0 && !targetCodes.includes(lotSp.code)) {
        throw new ApiError(
          400,
          'SPECIES_PRODUCT_MISMATCH',
          `Ce produit (${prod.name}) correspond à une autre espèce et ne peut pas être distribué au lot ${lotSp.lot_code} (${lotSp.name_fr})`,
        );
      }
    }

    const effectiveCostMinor = input.unitCostMinor ?? Number(prod.purchase_cost_minor || 0);
    const totalCostMinor = Math.round(input.quantity * effectiveCostMinor);
    const farmId = input.farmId ?? prod.farm_id;

    let batchId: string | null = null;
    if (input.batchNumber) {
      const bRes = await tx.client.query<{ id: string }>(
        `INSERT INTO inventory_batches (organization_id, product_id, batch_number, expires_at, unit_cost_minor)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (organization_id, product_id, batch_number) DO UPDATE
         SET unit_cost_minor = EXCLUDED.unit_cost_minor
         RETURNING id`,
        [ctx.organizationId, prod.id, input.batchNumber.trim(), input.expiresAt || null, effectiveCostMinor],
      );
      batchId = bRes.rows[0].id;
    }

    const deductFromLocation = async (locId: string, qty: number) => {
      const balRes = await tx.client.query<{
        id: string;
        batch_id: string | null;
        on_hand_qty: string;
        reserved_qty: string;
        version: number;
      }>(
        `SELECT id, batch_id, on_hand_qty, reserved_qty, version
         FROM stock_balances
         WHERE organization_id = $1 AND product_id = $2 AND stock_location_id = $3
           ${batchId ? 'AND batch_id = $4' : ''}
         ORDER BY (on_hand_qty - reserved_qty) DESC
         LIMIT 1`,
        batchId ? [ctx.organizationId, prod.id, locId, batchId] : [ctx.organizationId, prod.id, locId],
      );
      const bal = balRes.rows[0];
      if (!bal) {
        throw new ApiError(409, 'INSUFFICIENT_STOCK', `Aucun stock disponible pour ${prod.name} à cet emplacement`);
      }
      if (input.expectedVersion !== undefined && bal.version !== input.expectedVersion) {
        throw new ApiError(
          409,
          'VERSION_CONFLICT',
          `Conflit de version sur ${prod.name} (version attendue ${input.expectedVersion}, serveur ${bal.version})`,
        );
      }
      const available = Number(bal.on_hand_qty) - Number(bal.reserved_qty);
      if (available < qty) {
        throw new ApiError(
          409,
          'INSUFFICIENT_STOCK',
          `Stock insuffisant pour ${prod.name} (disponible : ${available}, demandé : ${qty})`,
        );
      }
      await tx.client.query(
        `UPDATE stock_balances SET on_hand_qty = on_hand_qty - $2, version = version + 1, updated_at = NOW() WHERE id = $1`,
        [bal.id, qty],
      );
      return bal.batch_id;
    };

    const addToLocation = async (locId: string, qty: number, targetBatchId: string | null) => {
      const existing = await tx.client.query<{ id: string; version: number }>(
        `SELECT id, version FROM stock_balances
         WHERE organization_id = $1 AND product_id = $2 AND stock_location_id = $3
           AND COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::uuid) = COALESCE($4::uuid, '00000000-0000-0000-0000-000000000000'::uuid)`,
        [ctx.organizationId, prod.id, locId, targetBatchId],
      );
      if (existing.rows[0]) {
        if (input.expectedVersion !== undefined && existing.rows[0].version !== input.expectedVersion) {
          throw new ApiError(409, 'VERSION_CONFLICT', 'Conflit de version sur le solde de stock');
        }
        await tx.client.query(
          `UPDATE stock_balances SET on_hand_qty = on_hand_qty + $2, version = version + 1, updated_at = NOW() WHERE id = $1`,
          [existing.rows[0].id, qty],
        );
      } else {
        await tx.client.query(
          `INSERT INTO stock_balances (organization_id, product_id, batch_id, stock_location_id, on_hand_qty, reserved_qty)
           VALUES ($1, $2, $3, $4, $5, 0)`,
          [ctx.organizationId, prod.id, targetBatchId, locId, qty],
        );
      }
    };

    if (input.movementType === 'receive') {
      if (!input.toLocationId) throw new ApiError(400, 'MISSING_LOCATION', 'Emplacement de destination requis');
      await addToLocation(input.toLocationId, input.quantity, batchId);
    } else if (input.movementType === 'issue' || input.movementType === 'damage_expire') {
      if (!input.fromLocationId) throw new ApiError(400, 'MISSING_LOCATION', 'Emplacement source requis');
      batchId = (await deductFromLocation(input.fromLocationId, input.quantity)) ?? batchId;
    } else if (input.movementType === 'transfer') {
      if (!input.fromLocationId || !input.toLocationId) {
        throw new ApiError(400, 'MISSING_LOCATION', 'Emplacements source et destination requis');
      }
      batchId = (await deductFromLocation(input.fromLocationId, input.quantity)) ?? batchId;
      await addToLocation(input.toLocationId, input.quantity, batchId);
    } else if (input.movementType === 'adjust') {
      if (input.adjustDirection === 'decrease') {
        if (!input.fromLocationId) throw new ApiError(400, 'MISSING_LOCATION', 'Emplacement requis');
        batchId = (await deductFromLocation(input.fromLocationId, input.quantity)) ?? batchId;
      } else {
        const loc = input.toLocationId || input.fromLocationId;
        if (!loc) throw new ApiError(400, 'MISSING_LOCATION', 'Emplacement requis');
        await addToLocation(loc, input.quantity, batchId);
      }
    }

    const movRes = await tx.client.query<{ id: string }>(
      `INSERT INTO stock_movements (
         organization_id, farm_id, product_id, batch_id, movement_type, quantity, unit,
         unit_cost_minor, total_cost_minor, currency, from_location_id, to_location_id,
         lot_id, reason, actor_user_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING id`,
      [
        ctx.organizationId,
        farmId,
        prod.id,
        batchId,
        input.movementType,
        input.quantity,
        prod.unit,
        effectiveCostMinor,
        totalCostMinor,
        prod.currency,
        input.fromLocationId ?? null,
        input.toLocationId ?? null,
        input.lotId ?? null,
        input.reason || '',
        ctx.userId,
      ],
    );

    if (input.movementType === 'issue' && input.lotId && farmId) {
      const cat = prod.category === 'veterinary' || prod.category === 'vaccine' ? 'veterinary' : 'feed';
      await tx.client.query(
        `INSERT INTO lot_cost_allocations (
           organization_id, farm_id, lot_id, category, amount_minor, currency, source_type, source_id, description
         ) VALUES ($1, $2, $3, $4, $5, $6, 'stock_movement', $7, $8)`,
        [
          ctx.organizationId,
          farmId,
          input.lotId,
          cat,
          totalCostMinor,
          prod.currency,
          movRes.rows[0].id,
          `${prod.name} (${input.quantity} ${prod.unit})`,
        ],
      );
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId,
      actorUserId: ctx.userId,
      eventType: `stock.${input.movementType}`,
      entityType: 'stock_movement',
      entityId: movRes.rows[0].id,
      newValues: { productId: prod.id, quantity: input.quantity, totalCostMinor, lotId: input.lotId },
    });

    return { movementId: movRes.rows[0].id, totalCostMinor };
  });
}
