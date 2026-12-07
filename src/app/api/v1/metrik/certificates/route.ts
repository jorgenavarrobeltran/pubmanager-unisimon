import { NextRequest } from 'next/server';
import {
  authenticateMetrikApiRequest,
  logMetrikApiCall,
  metrikJsonWithCors,
  queryMetrikCertificates,
} from '@/lib/metrikInteropEngine';

export async function OPTIONS() {
  return metrikJsonWithCors({ ok: true });
}

export async function GET(req: NextRequest) {
  const startedAtMs = Date.now();
  const auth = await authenticateMetrikApiRequest(req, 'read:certificates');
  if (!auth.ok) {
    return metrikJsonWithCors({ ok: false, error: auth.error }, auth.status);
  }

  try {
    const sp = req.nextUrl.searchParams;
    const yearRaw = sp.get('year');
    const data = await queryMetrikCertificates(auth.admin, {
      year: yearRaw ? Number(yearRaw) || null : null,
      docId: sp.get('doc_id'),
      editorialType: sp.get('editorial_type'),
      limit: sp.get('limit') ? Number(sp.get('limit')) : 200,
      offset: sp.get('offset') ? Number(sp.get('offset')) : 0,
    });

    await logMetrikApiCall({
      caller: auth,
      req,
      endpoint: '/api/v1/metrik/certificates',
      statusCode: 200,
      recordsCount: data.items.length,
      startedAtMs,
    });

    return metrikJsonWithCors({ ok: true, ...data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error consultando certificados bibliográficos';
    return metrikJsonWithCors({ ok: false, error: message }, 500);
  }
}
