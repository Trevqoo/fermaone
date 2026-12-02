/**
 * FermaOne — Netlify Scheduled Function (Hourly UTC Cron)
 * Triggers POST /api/cron/scheduler across all organizations to:
 *  - dispatch task reminders (D-7, D-3, D-1, D-0)
 *  - escalate overdue tasks to managers/owners
 *  - generate dynamic age/phase recommendations for active livestock lots
 */
export default async function fermaoneScheduler(req, context) {
  let nextRun = null;
  try {
    const payload = await req.json();
    nextRun = payload?.next_run ?? null;
  } catch {
    // Manual or test invocations may have an empty body
  }

  const cronSecret =
    globalThis.Netlify?.env?.get('CRON_SECRET') || process.env.CRON_SECRET;
  const siteUrl = (
    globalThis.Netlify?.env?.get('URL') ||
    process.env.URL ||
    context?.site?.url ||
    'https://fermaone-app.netlify.app'
  ).replace(/\/+$/, '');

  if (!cronSecret) {
    console.error('[fermaone-scheduler] CRON_SECRET is not configured — skipping run.');
    return;
  }

  const endpoint = `${siteUrl}/api/cron/scheduler`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'x-cron-secret': cronSecret,
      'x-fermaone-trigger': 'netlify-scheduled-function',
      Accept: 'application/json',
    },
  });

  const bodyText = await res.text();
  if (!res.ok) {
    console.error(
      `[fermaone-scheduler] Scheduler endpoint returned HTTP ${res.status}: ${bodyText.slice(0, 400)}`,
    );
    throw new Error(`FermaOne scheduler failed with HTTP ${res.status}`);
  }

  console.log(
    `[fermaone-scheduler] OK next_run=${nextRun ?? 'n/a'} response=${bodyText.slice(0, 400)}`,
  );
}

export const config = {
  // Runs every hour on the hour (UTC)
  schedule: '0 * * * *',
};
