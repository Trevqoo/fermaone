import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/auth/session';
import { getPlatformSettings } from '@/domain/admin/service';

export async function GET() {
  try {
    const settings = await getPlatformSettings();
    return NextResponse.json({
      subscriptionsEnabled: settings.subscriptions_enabled,
      defaultTrialDays: settings.default_trial_days,
      plans: settings.plans_json,
      paymentInstructionsFr: settings.payment_instructions_fr,
      paymentInstructionsEn: settings.payment_instructions_en,
      supportPhone: settings.support_phone,
      supportEmail: settings.support_email,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
