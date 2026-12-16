import { NextRequest, NextResponse } from 'next/server';
import { getRelationalAdminClient } from '@/lib/docentesRelationalEngine';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { syncOfficialSuperfinancieraTrm } from '@/lib/trmEngine';
import { getLiveScopusBenchmark } from '@/lib/liveDataEngine';
import { syncAllOjsJournalsViaRestApi } from '@/lib/ojsAndScientiEngines';
import { syncGoogleScholarJournalsLive } from '@/lib/googleScholarEngine';
import { emitInstitutionalNotification, syncSlaBreachNotifications } from '@/lib/notificationsEngine';
import { invalidateServerCache } from '@/lib/fastModuleCache';

export const maxDuration = 60;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`Tiempo máximo (${ms}ms) agotado en ${label}`)), ms)
    ),
  ]);
}

async function runEditorialScheduledPipeline(opts: {
  triggerSource: 'vercel_cron' | 'manual_admin';
  includeWeeklyDigest: boolean;
  actorEmail?: string;
}) {
  const admin = getRelationalAdminClient();
  const startedAt = Date.now();
  const startedIso = new Date(startedAt).toISOString();
  const dateKey = startedIso.slice(0, 10);
  const jobName = opts.includeWeeklyDigest ? 'weekly-executive-digest' : 'nightly-editorial-sync';
  const executionId =
    opts.triggerSource === 'vercel_cron'
      ? `${jobName}:${dateKey}`
      : `${jobName}:manual:${startedAt}`;

  // Idempotencia para ejecuciones automáticas del mismo día
  if (opts.triggerSource === 'vercel_cron') {
    const { data: existing } = await admin
      .from('scheduled_job_runs')
      .select('id, status, summary')
      .eq('execution_id', executionId)
      .eq('status', 'completed')
      .maybeSingle();
    if (existing) {
      return { deduplicated: true, runId: existing.id, summary: existing.summary };
    }
  }

  const { data: runRow } = await admin
    .from('scheduled_job_runs')
    .upsert(
      {
        job_name: jobName,
        execution_id: executionId,
        trigger_source: opts.triggerSource,
        status: 'running',
        started_at: startedIso,
      },
      { onConflict: 'execution_id' }
    )
    .select('id')
    .maybeSingle();

  const summary: {
    executedAt: string;
    steps: Record<string, Record<string, unknown>>;
  } = {
    executedAt: startedIso,
    steps: {},
  };

  try {
    // 1. TRM Oficial Superfinanciera
    try {
      const trm = await syncOfficialSuperfinancieraTrm(admin, true);
      summary.steps.trm = { ok: true, usdCop: trm.usdCop, vigenciaDesde: trm.vigenciaDesde };
    } catch (e: unknown) {
      summary.steps.trm = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }

    // 2. Benchmark Elsevier Scopus Institucional
    try {
      const scopus = await getLiveScopusBenchmark(false);
      summary.steps.scopus = {
        ok: true,
        total2020_2026: scopus?.totalScopus2020_2026 || 0,
        year2026: scopus?.yearlyScopusTotals?.['2026'] || 0,
      };
    } catch (e: unknown) {
      summary.steps.scopus = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }

    // 3. Portales OJS (5 Revistas Científicas) + Google Scholar (paralelizados dentro del presupuesto serverless de 60s)
    try {
      const [ojsRes, scholarRes] = await Promise.all([
        withTimeout(syncAllOjsJournalsViaRestApi(), 32000, 'OJS').catch(() => null),
        withTimeout(syncGoogleScholarJournalsLive(false), 15000, 'Scholar').catch(() => null),
      ]);
      summary.steps.journals = {
        ok: true,
        ojsSynced: Boolean(ojsRes),
        scholarUpdatedAt: scholarRes?.updatedAt || null,
      };
    } catch (e: unknown) {
      summary.steps.journals = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }

    // 4. Barrido de Alertas Preventivas SLA y Certificados
    try {
      const slaRes = await syncSlaBreachNotifications();
      summary.steps.slaAlerts = { ok: true, ...slaRes };
    } catch (e: unknown) {
      summary.steps.slaAlerts = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }

    // 5. Corte Ejecutivo Semanal (Lunes automáticos o disparo manual ejecutivo)
    if (opts.includeWeeklyDigest) {
      const [{ count: certsEnFirma }, { count: totalBooks }, { count: totalApc }] = await Promise.all([
        admin.from('certificates').select('id', { count: 'exact', head: true }).eq('status', 'en_firma'),
        admin.from('books').select('id', { count: 'exact', head: true }),
        admin.from('apc_payments').select('id', { count: 'exact', head: true }).eq('year', 2026),
      ]);

      await emitInstitutionalNotification({
        recipientRole: 'admin',
        category: 'cron',
        severity: 'info',
        title: `📊 Corte Ejecutivo Semanal SIGED (${dateKey})`,
        message: `TRM Oficial: $${Number(summary.steps.trm?.usdCop || 0).toLocaleString('es-CO')} COP/USD · Scopus 2026: ${summary.steps.scopus?.year2026 || 0} arts. · Pagos APC 2026: ${totalApc || 0} · Libros en catálogo: ${totalBooks || 0} · Certificados en firma: ${certsEnFirma || 0}.`,
        actionUrl: '/reports',
        entityCode: `DIGEST-${dateKey}`,
        actorName: 'Motor Programado SIGED',
        actorEmail: opts.actorEmail || 'publicaciones@unisimon.edu.co',
      });

      summary.steps.weeklyDigest = {
        ok: true,
        certsEnFirma: certsEnFirma || 0,
        totalBooks: totalBooks || 0,
        totalApc2026: totalApc || 0,
      };
    }

    const finishedAt = Date.now();
    const durationMs = finishedAt - startedAt;
    await admin
      .from('scheduled_job_runs')
      .update({
        status: 'completed',
        finished_at: new Date(finishedAt).toISOString(),
        duration_ms: durationMs,
        summary,
        error_message: null,
      })
      .eq('execution_id', executionId);

    invalidateServerCache();
    return { ok: true, runId: runRow?.id, executionId, durationMs, summary };
  } catch (err: unknown) {
    const finishedAt = Date.now();
    const errMsg = err instanceof Error ? err.message : 'Error en job programado';
    await admin
      .from('scheduled_job_runs')
      .update({
        status: 'failed',
        finished_at: new Date(finishedAt).toISOString(),
        duration_ms: finishedAt - startedAt,
        summary,
        error_message: errMsg,
      })
      .eq('execution_id', executionId);
    throw err;
  }
}

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);

    // Modo Bitácora para panel de Configuración (/settings)
    if (url.searchParams.get('history') === '1') {
      const caller = await resolveServerCaller();
      if (!caller || (caller.role !== 'admin' && caller.role !== 'vicerrector')) {
        return NextResponse.json({ error: 'Solo administración puede consultar la bitácora Cron.' }, { status: 403 });
      }
      const { data: runs } = await caller.admin
        .from('scheduled_job_runs')
        .select('*')
        .order('started_at', { ascending: false })
        .limit(15);
      return NextResponse.json({ runs: runs || [] });
    }

    // Invocación automática desde Vercel Cron (Authorization: Bearer <CRON_SECRET>)
    const authHeader = req.headers.get('authorization') || '';
    const cronSecret = process.env.CRON_SECRET;
    const isAuthorizedCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

    if (!isAuthorizedCron) {
      const caller = await resolveServerCaller();
      if (!caller || caller.role !== 'admin') {
        return NextResponse.json({ error: 'No autorizado para ejecutar Cron.' }, { status: 401 });
      }
    }

    const isMondayUtc = new Date().getUTCDay() === 1;
    const result = await runEditorialScheduledPipeline({
      triggerSource: isAuthorizedCron ? 'vercel_cron' : 'manual_admin',
      includeWeeklyDigest: isMondayUtc,
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    console.error('[GET /api/cron/editorial-sync] Error:', err);
    const errMsg = err instanceof Error ? err.message : 'Error ejecutando cron editorial';
    return NextResponse.json({ error: errMsg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller || caller.role !== 'admin') {
      return NextResponse.json({ error: 'Solo Jefatura puede disparar el job programado manualmente.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const includeWeeklyDigest = body.mode === 'weekly_digest';

    const result = await runEditorialScheduledPipeline({
      triggerSource: 'manual_admin',
      includeWeeklyDigest,
      actorEmail: caller.email,
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    console.error('[POST /api/cron/editorial-sync] Error:', err);
    const errMsg = err instanceof Error ? err.message : 'Error disparando sincronización';
    return NextResponse.json({ error: errMsg }, { status: 500 });
  }
}
