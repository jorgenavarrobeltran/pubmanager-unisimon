import { NextRequest } from 'next/server';
import {
  authenticateMetrikApiRequest,
  logMetrikApiCall,
  metrikJsonWithCors,
  queryMetrikResearchersQualityDiff,
} from '@/lib/metrikInteropEngine';

export async function OPTIONS() {
  return metrikJsonWithCors({ ok: true });
}

export async function GET(req: NextRequest) {
  const startedAtMs = Date.now();
  const auth = await authenticateMetrikApiRequest(req, 'read:quality_diff');
  if (!auth.ok) {
    return metrikJsonWithCors({ ok: false, error: auth.error }, auth.status);
  }

  try {
    const sp = req.nextUrl.searchParams;
    const data = await queryMetrikResearchersQualityDiff(auth.admin, {
      onlyGaps: sp.get('only_gaps') === 'true' || sp.get('only_gaps') === '1',
      faculty: sp.get('faculty'),
      limit: sp.get('limit') ? Number(sp.get('limit')) : 300,
      offset: sp.get('offset') ? Number(sp.get('offset')) : 0,
    });

    await logMetrikApiCall({
      caller: auth,
      req,
      endpoint: '/api/v1/metrik/researchers-quality',
      statusCode: 200,
      recordsCount: data.items.length,
      startedAtMs,
    });

    return metrikJsonWithCors({ ok: true, ...data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error consultando calidad maestra de investigadores';
    return metrikJsonWithCors({ ok: false, error: message }, 500);
  }
}
