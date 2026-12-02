import { NextRequest, NextResponse } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { buildExecutiveIntelligencePayload } from '@/lib/executiveIntelligenceEngine';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import { getOrComputeServerCache } from '@/lib/fastModuleCache';

const ALLOWED_ROLES = new Set([
  'admin',
  'director',
  'coord_proyectos',
  'decano_facultad',
  'editor_jefe',
  'editor_revista',
  'editor_libros',
  'asistente',
  'apoyo_aliado',
]);

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const callerRole = caller.role;
    if (!ALLOWED_ROLES.has(callerRole)) {
      return NextResponse.json(
        { error: 'Acceso restringido a roles directivos, editoriales y decanaturas.' },
        { status: 403 }
      );
    }

    const callerFaculty = caller.canonicalFaculty;
    const normFac = callerFaculty ? normalizeUnisimonFaculty(callerFaculty, '', { fallback: callerFaculty }) : null;
    const forceRefresh = new URL(req.url).searchParams.get('refresh') === '1';

    const payload = await getOrComputeServerCache(
      'executive-intelligence',
      `${callerRole}:${normFac || 'ALL'}:${caller.journalId || 'ALL'}`,
      () =>
        buildExecutiveIntelligencePayload(caller.admin, {
          callerRole,
          callerFaculty: normFac,
          callerJournalId: caller.journalId,
        }),
      { forceRefresh }
    );

    return NextResponse.json(payload);
  } catch (err: any) {
    console.error('[GET /api/executive-intelligence] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Error calculando inteligencia ejecutiva y predictiva' },
      { status: 500 }
    );
  }
}
