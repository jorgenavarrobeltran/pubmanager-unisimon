import { NextRequest } from 'next/server';
import {
  authenticateMetrikApiRequest,
  logMetrikApiCall,
  metrikJsonWithCors,
  queryMetrikJournalsCatalog,
} from '@/lib/metrikInteropEngine';

export async function OPTIONS() {
  return metrikJsonWithCors({ ok: true });
}

export async function GET(req: NextRequest) {
  const startedAtMs = Date.now();
  const auth = await authenticateMetrikApiRequest(req, 'read:journals');
  if (!auth.ok) {
    return metrikJsonWithCors({ ok: false, error: auth.error }, auth.status);
  }

  try {
    const data = await queryMetrikJournalsCatalog(auth.admin);

    await logMetrikApiCall({
      caller: auth,
      req,
      endpoint: '/api/v1/metrik/journals',
      statusCode: 200,
      recordsCount: data.items.length,
      startedAtMs,
    });

    return metrikJsonWithCors({ ok: true, ...data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error consultando revistas científicas';
    return metrikJsonWithCors({ ok: false, error: message }, 500);
  }
}
