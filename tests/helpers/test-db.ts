import { PGlite } from '@electric-sql/pglite';
import { setTestPglite } from '@/db';
import { applyMigrations } from '@/db/migrate';
import { runDemoSeed, type SeedSummary } from '@/db/seed';
import { loginWithEmailPassword } from '@/domain/identity/service';
import { resolveAuthFromToken, type AuthContext } from '@/lib/auth/session';

export interface TestHarness {
  pglite: PGlite;
  seed: SeedSummary;
  cleanup: () => Promise<void>;
  authAs: (email: string) => Promise<AuthContext>;
}

export async function setupTestDatabase(): Promise<TestHarness> {
  process.env.AUTH_SECRET = process.env.AUTH_SECRET || 'test-auth-secret-key-at-least-32-chars-long';
  process.env.MFA_ENCRYPTION_KEY =
    process.env.MFA_ENCRYPTION_KEY || 'test-mfa-encryption-key-at-least-32-chars';

  const pglite = new PGlite();
  await pglite.waitReady;
  await applyMigrations(pglite);
  setTestPglite(pglite);

  const seed = await runDemoSeed('FermaDemo2026!');

  return {
    pglite,
    seed,
    cleanup: async () => {
      setTestPglite(undefined);
      await pglite.close();
    },
    authAs: async (email: string) => {
      const res = await loginWithEmailPassword({ email, password: 'FermaDemo2026!' });
      if (res.mfaRequired) throw new Error('Unexpected MFA required in test helper');
      const ctx = await resolveAuthFromToken(res.token);
      if (!ctx) throw new Error(`Failed to resolve auth context for ${email}`);
      return ctx;
    },
  };
}
