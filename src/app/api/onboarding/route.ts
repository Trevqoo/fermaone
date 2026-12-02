import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';
import { completeGuidedOnboarding } from '@/domain/onboarding/service';

const onboardingSchema = z.object({
  organizationName: z.string().min(2).max(150).optional(),
  farmName: z.string().min(2).max(150).optional(),
  country: z.string().min(2).max(5).optional(),
  currency: z.string().min(3).max(3).optional(),
  language: z.enum(['fr', 'en']).optional(),
  timezone: z.string().min(2).max(80).optional(),
  speciesCodes: z.array(z.string().min(1).max(40)).optional(),
  buildings: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        speciesCode: z.string().min(1).max(40),
        capacity: z.number().int().min(1).max(500000),
      }),
    )
    .optional(),
  includeIsolationZone: z.boolean().optional(),
  enableStarterVaccinePlan: z.boolean().optional(),
  firstLot: z
    .object({
      enabled: z.boolean(),
      speciesCode: z.string().min(1).max(40),
      name: z.string().max(120),
      animalCount: z.number().int().min(1).max(500000),
      ageDays: z.number().int().min(0).max(15000).nullable().optional(),
    })
    .optional(),
  starterFeed: z
    .object({
      enabled: z.boolean(),
      feedName: z.string().max(120),
      dailyFeedPerAnimalKg: z.number().positive().max(200),
      initialStockKg: z.number().min(0).max(1000000).optional(),
    })
    .optional(),
  firstEmployee: z
    .object({
      enabled: z.boolean(),
      fullName: z.string().max(120),
      username: z.string().max(60),
      password: z.string().max(120),
      speciesCodes: z.array(z.string()).optional(),
    })
    .optional(),
  // Legacy flat fields
  speciesCode: z.string().optional(),
  buildingName: z.string().max(120).optional(),
  buildingCapacity: z.number().int().min(1).max(100000).optional(),
  lotName: z.string().max(120).optional(),
  animalCount: z.number().int().min(1).max(100000).optional(),
  feedName: z.string().max(120).optional(),
  dailyFeedPerAnimalKg: z.number().positive().optional(),
  inviteEmail: z.string().email().optional().or(z.literal('')),
});

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = onboardingSchema.parse(await req.json());
    const result = await completeGuidedOnboarding(ctx, body);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
