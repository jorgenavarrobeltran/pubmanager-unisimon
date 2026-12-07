import { NextRequest } from 'next/server';
import {
  authenticateMetrikApiRequest,
  logMetrikApiCall,
  metrikJsonWithCors,
  queryMetrikEditorialSupports,
} from '@/lib/metrikInteropEngine';

export async function OPTIONS() {
  return metrikJsonWithCors({ ok: true });
}

export async function GET(req: NextRequest) {
  const startedAtMs = Date.now();
  const auth = await authenticateMetrikApiRequest(req, 'read:supports');
  if (!auth.ok) {
    return metrikJsonWithCors({ ok: false, error: auth.error }, auth.status);
  }

  try {
    const sp = req.nextUrl.searchParams;
    const rawKind = (sp.get('kind') || 'all').toLowerCase();
    const kind = (
      ['all', 'apc', 'translations', 'similarity', 'afid_recovery'].includes(rawKind) ? rawKind : 'all'
    ) as 'all' | 'apc' | 'translations' | 'similarity' | 'afid_recovery';
    const yearRaw = sp.get('year');

    const data = await queryMetrikEditorialSupports(auth.admin, {
      kind,
      year: yearRaw ? Number(yearRaw) || null : null,
      docId: sp.get('doc_id'),
      eid: sp.get('eid'),
      limit: sp.get('limit') ? Number(sp.get('limit')) : 200,
      offset: sp.get('offset') ? Number(sp.get('offset')) : 0,
    });

    const totalReturned =
      data.apc_payments.length +
      data.translation_orders.length +
      data.similarity_reviews.length +
      data.afid_recoveries.length;

    await logMetrikApiCall({
      caller: auth,
      req,
      endpoint: '/api/v1/metrik/editorial-supports',
      statusCode: 200,
      recordsCount: totalReturned,
      startedAtMs,
    });

    return metrikJsonWithCors({ ok: true, ...data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error consultando apoyos editoriales';
    return metrikJsonWithCors({ ok: false, error: message }, 500);
  }
}
