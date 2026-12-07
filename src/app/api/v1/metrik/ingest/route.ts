import { NextRequest } from 'next/server';
import { invalidateServerCache } from '@/lib/fastModuleCache';
import {
  authenticateMetrikApiRequest,
  logMetrikApiCall,
  metrikJsonWithCors,
  processMetrikInboundBatch,
  type MetrikInboundDatasetKind,
} from '@/lib/metrikInteropEngine';

const VALID_DATASETS = new Set<MetrikInboundDatasetKind>([
  'researcher_contracts',
  'author_identifiers',
  'research_groups',
  'funded_projects',
]);

export async function OPTIONS() {
  return metrikJsonWithCors({ ok: true });
}

export async function POST(req: NextRequest) {
  const startedAtMs = Date.now();
  const auth = await authenticateMetrikApiRequest(req, 'ingest:master_data');
  if (!auth.ok) {
    return metrikJsonWithCors({ ok: false, error: auth.error }, auth.status);
  }

  try {
    const body = (await req.json()) as {
      dataset_kind?: string;
      dry_run?: boolean;
      records?: unknown[];
    };

    const datasetKind = String(body?.dataset_kind || '').trim() as MetrikInboundDatasetKind;
    if (!VALID_DATASETS.has(datasetKind)) {
      return metrikJsonWithCors(
        {
          ok: false,
          error:
            'dataset_kind inválido. Valores permitidos: researcher_contracts, author_identifiers, research_groups, funded_projects.',
        },
        400
      );
    }

    if (!Array.isArray(body?.records) || body.records.length === 0) {
      return metrikJsonWithCors({ ok: false, error: 'Se requiere un arreglo "records" con al menos 1 registro.' }, 400);
    }
    if (body.records.length > 2000) {
      return metrikJsonWithCors({ ok: false, error: 'Máximo 2.000 registros por lote.' }, 400);
    }

    const dryRun = Boolean(body.dry_run);
    const cleanRecords = body.records.filter(
      (r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object' && !Array.isArray(r)
    );

    const result = await processMetrikInboundBatch({
      caller: auth,
      datasetKind,
      dryRun,
      records: cleanRecords,
    });

    if (!dryRun && result.applied_count > 0) {
      invalidateServerCache(['docentes-360', 'docentes-compact']);
    }

    await logMetrikApiCall({
      caller: auth,
      req,
      endpoint: `/api/v1/metrik/ingest (${datasetKind}${dryRun ? ' · dry_run' : ''})`,
      statusCode: 200,
      recordsCount: result.applied_count,
      startedAtMs,
    });

    return metrikJsonWithCors(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error procesando lote de ingesta desde Metri-K';
    return metrikJsonWithCors({ ok: false, error: message }, 500);
  }
}
