import { NextRequest, NextResponse } from 'next/server';
import { buildReportDataset, exportReportFile, REPORT_TYPES, type ExportFormat, type ReportType } from '@/domain/analytics/exports';
import { ApiError, handleApiError, requireAuth } from '@/lib/auth/session';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const sp = req.nextUrl.searchParams;
    const type = (sp.get('type') || 'population') as ReportType;
    const format = (sp.get('format') || 'json') as ExportFormat | 'json';
    const farmId = sp.get('farmId') || undefined;
    const from = sp.get('from') || undefined;
    const to = sp.get('to') || undefined;

    if (!REPORT_TYPES.includes(type)) {
      throw new ApiError(400, 'INVALID_REPORT_TYPE', 'Type de rapport invalide');
    }

    if (format === 'json') {
      const preview = await buildReportDataset(ctx, type, farmId, { from, to });
      return NextResponse.json(preview);
    }

    if (format !== 'pdf' && format !== 'xlsx' && format !== 'csv') {
      throw new ApiError(400, 'INVALID_FORMAT', 'Format non supporté (pdf, xlsx, csv)');
    }

    const { buffer, contentType, filename } = await exportReportFile(ctx, type, format, farmId, { from, to });
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
