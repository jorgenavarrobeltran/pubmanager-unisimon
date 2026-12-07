import { NextRequest } from 'next/server';
import {
  authenticateMetrikApiRequest,
  logMetrikApiCall,
  metrikJsonWithCors,
  queryMetrikBooksCatalog,
} from '@/lib/metrikInteropEngine';

export async function OPTIONS() {
  return metrikJsonWithCors({ ok: true });
}

export async function GET(req: NextRequest) {
  const startedAtMs = Date.now();
  const auth = await authenticateMetrikApiRequest(req, 'read:books');
  if (!auth.ok) {
    return metrikJsonWithCors({ ok: false, error: auth.error }, auth.status);
  }

  try {
    const sp = req.nextUrl.searchParams;
    const yearRaw = sp.get('year');
    const data = await queryMetrikBooksCatalog(auth.admin, {
      year: yearRaw ? Number(yearRaw) || null : null,
      status: sp.get('status'),
      updatedSince: sp.get('updated_since'),
      includeChapters: sp.get('include_chapters') !== 'false',
      limit: sp.get('limit') ? Number(sp.get('limit')) : 200,
      offset: sp.get('offset') ? Number(sp.get('offset')) : 0,
    });

    await logMetrikApiCall({
      caller: auth,
      req,
      endpoint: '/api/v1/metrik/books',
      statusCode: 200,
      recordsCount: data.items.length,
      startedAtMs,
    });

    return metrikJsonWithCors({ ok: true, ...data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error consultando catálogo de libros';
    return metrikJsonWithCors({ ok: false, error: message }, 500);
  }
}
