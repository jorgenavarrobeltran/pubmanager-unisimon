import { NextRequest, NextResponse } from 'next/server';
import { getRelationalAdminClient } from '@/lib/docentesRelationalEngine';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { runWeeklyVigiaRetorno } from '@/lib/vigiaRetornoEngine';

export const maxDuration = 60;

const ALLOWED_SESSION_ROLES = new Set(['admin', 'coord_proyectos']);
const HISTORY_READ_ROLES = new Set([
  'admin',
  'vicerrector',
  'coord_proyectos',
  'director',
]);

function isAuthorizedByCronHeader(req: NextRequest): boolean {
  const authHeader = req.headers.get('authorization') || '';
  const cronSecret = process.env.CRON_SECRET;
  return Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);

    if (url.searchParams.get('history') === '1') {
      const caller = await resolveServerCaller();
      if (!caller || !caller.active || !HISTORY_READ_ROLES.has(caller.role)) {
        return NextResponse.json(
          { error: 'No autorizado para consultar la bitácora del Vigía.' },
          { status: 403 }
        );
      }
      const { data: runs } = await caller.admin
        .from('scheduled_job_runs')
        .select('*')
        .eq('job_name', 'vigia-retorno-semanal')
        .order('started_at', { ascending: false })
        .limit(15);
      return NextResponse.json({ runs: runs || [] });
    }

    const isCron = isAuthorizedByCronHeader(req);
    let actorEmail: string | undefined;

    if (!isCron) {
      const caller = await resolveServerCaller();
      if (!caller) {
        return NextResponse.json(
          { error: 'No autorizado para ejecutar el Vigía Semanal.' },
          { status: 401 }
        );
      }
      if (!caller.active || !ALLOWED_SESSION_ROLES.has(caller.role)) {
        return NextResponse.json(
          {
            error:
              'Solo Jefatura o Coordinación de Proyectos pueden disparar el Vigía Semanal.',
          },
          { status: 403 }
        );
      }
      actorEmail = caller.email;
    }

    const admin = getRelationalAdminClient();
    const result = await runWeeklyVigiaRetorno(
      admin,
      isCron ? 'cron' : 'manual',
      actorEmail
    );

    return NextResponse.json(result);
  } catch (err: unknown) {
    console.error('[GET /api/cron/vigia-retorno] Error:', err);
    return NextResponse.json(
      {
        error: getErrorMessage(
          err,
          'Error ejecutando Vigía Semanal de Retorno'
        ),
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const isCron = isAuthorizedByCronHeader(req);
    let actorEmail: string | undefined;

    if (!isCron) {
      const caller = await resolveServerCaller();
      if (!caller) {
        return NextResponse.json(
          { error: 'No autenticado.' },
          { status: 401 }
        );
      }
      if (!caller.active || !ALLOWED_SESSION_ROLES.has(caller.role)) {
        return NextResponse.json(
          {
            error:
              'Solo Jefatura o Coordinación de Proyectos pueden disparar el Vigía Semanal.',
          },
          { status: 403 }
        );
      }
      actorEmail = caller.email;
    }

    const admin = getRelationalAdminClient();
    const result = await runWeeklyVigiaRetorno(
      admin,
      isCron ? 'cron' : 'manual',
      actorEmail
    );

    return NextResponse.json(result);
  } catch (err: unknown) {
    console.error('[POST /api/cron/vigia-retorno] Error:', err);
    return NextResponse.json(
      {
        error: getErrorMessage(
          err,
          'Error disparando Vigía Semanal de Retorno'
        ),
      },
      { status: 500 }
    );
  }
}
