import { NextRequest, NextResponse } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { roleHasModuleAccess } from '@/lib/roleAccessMatrix';
import {
  getDocentesPurityQuickOverview,
  runBulkDocentesAntiHomonymAudit,
} from '@/lib/docentesPurityAuditor';

export const maxDuration = 60;

export async function GET() {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (!caller.active) {
      return NextResponse.json({ error: 'Cuenta inactiva' }, { status: 403 });
    }
    if (!roleHasModuleAccess(caller.role, 'docentes', caller.email)) {
      return NextResponse.json(
        { error: 'Sin permisos para consultar el diagnóstico de pureza de afiliación docente.' },
        { status: 403 }
      );
    }

    const overview = await getDocentesPurityQuickOverview(caller.admin);
    return NextResponse.json(overview);
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : 'Error consultando el resumen de pureza de afiliación docente.';
    console.error('[GET /api/docentes/purity-audit] Error:', err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (!caller.active) {
      return NextResponse.json({ error: 'Cuenta inactiva' }, { status: 403 });
    }
    if (caller.role !== 'admin') {
      return NextResponse.json(
        {
          error:
            'La depuración masiva anti-homónimos está restringida exclusivamente al rol Administrador.',
        },
        { status: 403 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as { dryRun?: boolean };
    const result = await runBulkDocentesAntiHomonymAudit(caller.admin, {
      dryRun: Boolean(body?.dryRun),
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : 'Error ejecutando la depuración masiva anti-homónimos.';
    console.error('[POST /api/docentes/purity-audit] Error:', err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
