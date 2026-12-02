import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireAuth, requirePermission, verifyCsrfOrigin, withAuthTenantTx } from '@/lib/auth/session';

const schema = z.object({
  companyName: z.string().min(2).max(150),
  address: z.string().max(250).optional(),
  country: z.string().max(10).optional(),
  phone: z.string().max(40).optional(),
  email: z.string().email().optional().or(z.literal('')),
  registrationNumber: z.string().max(80).optional(),
  defaultCurrency: z.string().min(3).max(3).optional(),
  taxEnabled: z.boolean().optional(),
  defaultTaxRateBps: z.number().int().min(0).max(5000).optional(),
  paymentTermsDays: z.number().int().min(0).max(180).optional(),
  bankDetails: z.string().max(300).optional(),
  invoicePrefix: z.string().min(1).max(12).optional(),
  footerTerms: z.string().max(400).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const settings = await withAuthTenantTx(ctx, async (tx) => {
      const r = await tx.client.query(`SELECT * FROM invoice_settings WHERE organization_id = $1`, [ctx.organizationId]);
      return r.rows[0] || null;
    });
    return NextResponse.json({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    requirePermission(ctx, 'settings.manage');
    const body = schema.parse(await req.json());
    await withAuthTenantTx(ctx, async (tx) => {
      await tx.client.query(
        `UPDATE invoice_settings
         SET company_name = $2,
             address = COALESCE($3, address),
             country = COALESCE($4, country),
             phone = COALESCE($5, phone),
             email = COALESCE($6, email),
             registration_number = COALESCE($7, registration_number),
             default_currency = COALESCE($8, default_currency),
             tax_enabled = COALESCE($9, tax_enabled),
             default_tax_rate_bps = COALESCE($10, default_tax_rate_bps),
             payment_terms_days = COALESCE($11, payment_terms_days),
             bank_details = COALESCE($12, bank_details),
             invoice_prefix = COALESCE($13, invoice_prefix),
             footer_terms = COALESCE($14, footer_terms),
             updated_at = NOW()
         WHERE organization_id = $1`,
        [
          ctx.organizationId,
          body.companyName,
          body.address ?? null,
          body.country ?? null,
          body.phone ?? null,
          body.email ?? null,
          body.registrationNumber ?? null,
          body.defaultCurrency?.toUpperCase() ?? null,
          body.taxEnabled ?? null,
          body.defaultTaxRateBps ?? null,
          body.paymentTermsDays ?? null,
          body.bankDetails ?? null,
          body.invoicePrefix ?? null,
          body.footerTerms ?? null,
        ],
      );
    });
    return NextResponse.json({ updated: true });
  } catch (err) {
    return handleApiError(err);
  }
}
