import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestDatabase, type TestHarness } from '../helpers/test-db';
import { withTenantTransaction } from '@/db';
import { requestPasswordReset } from '@/domain/identity/service';

// Minimal valid 1x1 transparent PNG (67 bytes)
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

describe('Durable PostgreSQL photo uploads & tenant isolation', () => {
  let h: TestHarness;

  beforeAll(async () => {
    h = await setupTestDatabase();
  });

  afterAll(async () => {
    await h.cleanup();
  });

  it('persists uploaded image bytes in PostgreSQL BYTEA and enforces RLS across organizations', async () => {
    const ownerA = await h.authAs(h.seed.ownerAEmail);
    const ownerB = await h.authAs(h.seed.ownerBEmail);
    const sha256 = crypto.createHash('sha256').update(TINY_PNG).digest('hex');

    const fileId = await withTenantTransaction(ownerA.organizationId, ownerA.userId, async (tx) => {
      const ins = await tx.client.query<{ id: string }>(
        `INSERT INTO uploaded_files (
           organization_id, uploaded_by_user_id, filename, mime_type, size_bytes, storage_path, sha256, content_bytes
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [ownerA.organizationId, ownerA.userId, 'case-photo.png', 'image/png', TINY_PNG.length, 'test.png', sha256, TINY_PNG],
      );
      return ins.rows[0].id;
    });

    // Org A reads back identical bytes
    const readA = await withTenantTransaction(ownerA.organizationId, ownerA.userId, async (tx) => {
      const r = await tx.client.query<{ content_bytes: Buffer; mime_type: string }>(
        `SELECT content_bytes, mime_type FROM uploaded_files WHERE id = $1`,
        [fileId],
      );
      return r.rows[0];
    });
    expect(readA).toBeTruthy();
    expect(readA.mime_type).toBe('image/png');
    expect(Buffer.from(readA.content_bytes).equals(TINY_PNG)).toBe(true);

    // Org B cannot see Org A's uploaded file due to RLS
    const readB = await withTenantTransaction(ownerB.organizationId, ownerB.userId, async (tx) => {
      const r = await tx.client.query<{ id: string }>(
        `SELECT id FROM uploaded_files WHERE id = $1`,
        [fileId],
      );
      return r.rows[0];
    });
    expect(readB).toBeUndefined();
  });

  it('requestPasswordReset succeeds gracefully even without email provider configured', async () => {
    const result = await requestPasswordReset('owner@soleildor.demo');
    expect(result.requested).toBe(true);
    expect(result.emailSent).toBe(false);
    expect(result.devToken).toBeTruthy();
  });
});
