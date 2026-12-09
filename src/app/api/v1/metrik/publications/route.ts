import { NextRequest } from 'next/server';
import {
  authenticateMetrikApiRequest,
  logMetrikApiCall,
  metrikJsonWithCors,
  queryMetrikPublicationsCatalog,
} from '@/lib/metrikInteropEngine';

export async function OPTIONS() {
  return metrikJsonWithCors({ ok: true });
}

export async function GET(req: NextRequest) {
  const startedAtMs = Date.now();
  const auth = await authenticateMetrikApiRequest(req);
  if (!auth.ok) {
    return metrikJsonWithCors({ ok: false, error: auth.error }, auth.status);
  }

  try {
    const sp = req.nextUrl.searchParams;
    const rawSource = (sp.get('source') || 'scopus').toLowerCase();
    const source =
      rawSource === 'ojs' || rawSource === 'all' ? rawSource : 'scopus';
    const yearRaw = sp.get('year');

    const data = await queryMetrikPublicationsCatalog(auth.admin, {
      source,
      year: yearRaw ? Number(yearRaw) || null : null,
      faculty: sp.get('faculty'),
      quartile: sp.get('quartile'),
      sdg: sp.get('sdg'),
      eid: sp.get('eid'),
      doi: sp.get('doi'),
      limit: sp.get('limit') ? Number(sp.get('limit')) : 300,
      offset: sp.get('offset') ? Number(sp.get('offset')) : 0,
    });

    const returnedCount =
      (data.scopus_publications?.items.length || 0) +
      (data.ojs_articles?.items.length || 0);

    await logMetrikApiCall({
      caller: auth,
      req,
      endpoint: '/api/v1/metrik/publications',
      statusCode: 200,
      recordsCount: returnedCount,
      startedAtMs,
    });

    return metrikJsonWithCors({ ok: true, ...data });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : 'Error consultando base de datos de publicaciones';
    return metrikJsonWithCors({ ok: false, error: message }, 500);
  }
}
