import { NextRequest, NextResponse } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { buildCnaAndSdgIntelligence, syncApcScopusSdgsLive } from '@/lib/sdgAndCnaEngine';
import { syncInstitutionalPublicationsSdgsLive } from '@/lib/publicationsSdgEnricher';
import { getOrComputeServerCache, invalidateServerCache } from '@/lib/fastModuleCache';

const ALLOWED_ROLES = new Set([
  'admin',
  'vicerrector',
  'director',
  'decano_facultad',
  'editor_libros',
  'editor_revista',
  'editor_jefe',
  'asistente',
]);

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const effectiveRole = caller.role;
    if (!ALLOWED_ROLES.has(effectiveRole)) {
      return NextResponse.json({ error: 'Acceso restringido al equipo directivo, decanaturas y editorial.' }, { status: 403 });
    }

    const url = new URL(req.url);
    const windowYears = Number(url.searchParams.get('window') || '7') === 5 ? 5 : 7;
    const requestedFaculty = url.searchParams.get('faculty') || null;
    const facultyScope =
      effectiveRole === 'decano_facultad'
        ? caller.canonicalFaculty
        : requestedFaculty && requestedFaculty !== 'ALL'
          ? requestedFaculty
          : null;

    const forceRefresh = url.searchParams.get('refresh') === '1';
    const payload = await getOrComputeServerCache(
      'cna-sdg',
      `${windowYears}:${facultyScope || 'ALL'}`,
      () => buildCnaAndSdgIntelligence({ windowYears, facultyScope }),
      { forceRefresh }
    );
    return NextResponse.json({
      ...payload,
      canSyncSdgs: effectiveRole === 'admin' || effectiveRole === 'coord_proyectos',
    });
  } catch (err: any) {
    console.error('[GET /api/cna-sdg] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error calculando matriz 17 ODS y CNA' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    if (caller.role !== 'admin' && caller.role !== 'coord_proyectos') {
      return NextResponse.json({ error: 'Solo Dirección o Coordinación pueden ejecutar sincronización masiva de ODS.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const onlyMissing = body?.onlyMissing !== false;
    const apcResult = await syncApcScopusSdgsLive(onlyMissing);
    const catalogResult = await syncInstitutionalPublicationsSdgsLive();
    invalidateServerCache();
    return NextResponse.json({
      ok: true,
      result: {
        ...apcResult,
        catalog: catalogResult,
      },
    });
  } catch (err: any) {
    console.error('[POST /api/cna-sdg] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error sincronizando ODS' }, { status: 500 });
  }
}
