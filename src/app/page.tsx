import { redirect } from 'next/navigation';
import { getAuthContext } from '@/lib/auth/session';
import { LandingPageClient } from '@/components/landing/LandingPageClient';

export default async function HomePage({
  searchParams,
}: {
  searchParams?: Promise<{ site?: string }>;
}) {
  const ctx = await getAuthContext();
  const params = searchParams ? await searchParams : {};

  if (ctx && params?.site !== '1') {
    if (ctx.roleCode === 'employee') {
      redirect('/worker/tasks');
    }
    redirect('/dashboard');
  }

  return (
    <LandingPageClient
      isAuthenticated={Boolean(ctx)}
      dashboardHref={ctx?.roleCode === 'employee' ? '/worker/tasks' : '/dashboard'}
    />
  );
}
