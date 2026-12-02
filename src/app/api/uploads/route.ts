import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ApiError, handleApiError, requireAuth, verifyCsrfOrigin, withAuthTenantTx } from '@/lib/auth/session';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BYTES = 5 * 1024 * 1024;

function matchesImageMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 12) return false;
  if (mime === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mime === 'image/png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (mime === 'image/webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const formData = await req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      throw new ApiError(400, 'MISSING_FILE', 'Fichier manquant / Missing file');
    }
    if (!ALLOWED_MIME.has(file.type)) {
      throw new ApiError(400, 'UNSUPPORTED_TYPE', 'Formats acceptés : JPEG, PNG, WebP');
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      throw new ApiError(400, 'FILE_TOO_LARGE', 'Taille maximale : 5 Mo');
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    if (!matchesImageMagicBytes(bytes, file.type)) {
      throw new ApiError(400, 'INVALID_FILE_SIGNATURE', 'Signature de fichier invalide');
    }

    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    const ext = file.type === 'image/png' ? '.png' : file.type === 'image/webp' ? '.webp' : '.jpg';
    const safeName = `${crypto.randomUUID()}${ext}`;

    const fileId = await withAuthTenantTx(ctx, async (tx) => {
      const ins = await tx.client.query<{ id: string }>(
        `INSERT INTO uploaded_files (
           organization_id, uploaded_by_user_id, filename, mime_type, size_bytes, storage_path, sha256, content_bytes
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [ctx.organizationId, ctx.userId, file.name.slice(0, 120), file.type, bytes.length, safeName, sha256, bytes],
      );
      return ins.rows[0].id;
    });

    return NextResponse.json(
      { id: fileId, mimeType: file.type, sizeBytes: bytes.length, storage: 'database' },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
