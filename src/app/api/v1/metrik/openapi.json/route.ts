import { NextRequest } from 'next/server';
import { buildSigedMetrikOpenApiSpec, metrikJsonWithCors } from '@/lib/metrikInteropEngine';

export async function OPTIONS() {
  return metrikJsonWithCors({ ok: true });
}

export async function GET(req: NextRequest) {
  const spec = buildSigedMetrikOpenApiSpec(req.nextUrl.origin);
  return metrikJsonWithCors(spec);
}
