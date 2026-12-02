import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { ApiError, handleApiError, requireAuth, withAuthTenantTx } from '@/lib/auth/session';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const record = await withAuthTenantTx(ctx, async (tx) => {
      const r = await tx.client.query<{
        filename: string;
        mime_type: string;
        storage_path: string;
        sha256: string;
        content_bytes: Buffer | Uint8Array | null;
      }>(
        `SELECT filename, mime_type, storage_path, sha256, content_bytes
         FROM uploaded_files
         WHERE id = $1 AND organization_id = $2`,
        [id, ctx.organizationId],
      );
      return r.rows[0];
    });
    if (!record) throw new ApiError(404, 'FILE_NOT_FOUND', 'Fichier introuvable');

    let payload: Uint8Array;
    if (record.content_bytes && record.content_bytes.length > 0) {
      payload = new Uint8Array(record.content_bytes);
    } else {
      const baseDir = path.resolve(
        /*turbopackIgnore: true*/ process.cwd(),
        process.env.UPLOAD_DIR || 'data/uploads',
        ctx.organizationId,
      );
      const fullPath = path.resolve(/*turbopackIgnore: true*/ baseDir, path.basename(record.storage_path));
      if (!fullPath.startsWith(baseDir) || !fs.existsSync(fullPath)) {
        throw new ApiError(404, 'FILE_MISSING', 'Fichier introuvable');
      }
      payload = new Uint8Array(fs.readFileSync(fullPath));
    }

    const safeFilename = record.filename.replace(/[\r\n"]/g, '');
    return new NextResponse(Buffer.from(payload), {
      status: 200,
      headers: {
        'Content-Type': record.mime_type,
        'Content-Disposition': `inline; filename="${safeFilename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=3600',
        ...(record.sha256 ? { ETag: `"${record.sha256}"` } : {}),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
