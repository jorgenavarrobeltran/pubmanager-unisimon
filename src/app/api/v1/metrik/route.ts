import { NextRequest } from 'next/server';
import {
  authenticateMetrikApiRequest,
  logMetrikApiCall,
  metrikJsonWithCors,
  METRIK_TO_SIGED_RECOMMENDED_APIS,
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

  const origin = req.nextUrl.origin;
  const payload = {
    ok: true,
    system: 'SIGED — Sistema de Gestión Editorial de Libros y Revistas Científicas',
    owner: 'Departamento de Publicaciones — Universidad Simón Bolívar',
    version: '1.0.0',
    authenticated_as: auth.partnerName,
    granted_scopes: auth.scopes,
    openapi_spec_url: `${origin}/api/v1/metrik/openapi.json`,
    outbound_endpoints_siged_to_metrik: {
      publications: `${origin}/api/v1/metrik/publications`,
      books: `${origin}/api/v1/metrik/books`,
      journals: `${origin}/api/v1/metrik/journals`,
      editorial_supports: `${origin}/api/v1/metrik/editorial-supports`,
      certificates: `${origin}/api/v1/metrik/certificates`,
      researchers_quality_diff: `${origin}/api/v1/metrik/researchers-quality`,
    },
    inbound_endpoint_metrik_to_siged: {
      ingest: `${origin}/api/v1/metrik/ingest`,
      supported_datasets: ['researcher_contracts', 'author_identifiers', 'research_groups', 'funded_projects'],
      supports_dry_run: true,
    },
    recommended_apis_from_metrik_for_data_quality: METRIK_TO_SIGED_RECOMMENDED_APIS,
  };

  await logMetrikApiCall({
    caller: auth,
    req,
    endpoint: '/api/v1/metrik',
    statusCode: 200,
    recordsCount: 5,
    startedAtMs,
  });

  return metrikJsonWithCors(payload);
}
