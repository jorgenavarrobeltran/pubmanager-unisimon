import type { SupabaseClient } from '@supabase/supabase-js';
import {
  cleanDigits,
  fetchAllPgRows,
  normKey,
} from '@/lib/docentesRelationalEngine';
import { elsevierFetchJson } from '@/lib/liveDataEngine';
import {
  isDimensionsConfigured,
  syncAuditoriaWithDimensionsLive,
  type DimensionsAuditMatch,
} from '@/lib/dimensionsEngine';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import {
  normalizeDoi,
  normalizeTextPlain,
} from '@/lib/unisimonProductionVerifier';
import {
  classifyTranslationScope,
  type ConfirmedScopusMeta,
  type TranslationOrderLike,
} from '@/lib/translationBilingualMatcher';
import { emitInstitutionalNotification } from '@/lib/notificationsEngine';
import { invalidateServerCache } from '@/lib/fastModuleCache';

const VIGIA_JOB_NAME = 'vigia-retorno-semanal';
const UNISIMON_OFFICIAL_AFIDS = new Set(['60106970', '60112687']);
const USB_CARACAS_AFID = '60026438';

interface ResearcherVigiaRow {
  id: string;
  doc_id?: string | null;
  doc_id_alt?: string | null;
  name: string;
  legal_name?: string | null;
  email?: string | null;
  faculty?: string | null;
  campus?: string | null;
  scopus_author_id?: string | null;
}

interface ApcVigiaRow {
  id: string;
  year?: number | null;
  researcher_id?: string | null;
  manuscript_id?: string | null;
  investigador: string;
  cedula?: string | null;
  facultad?: string | null;
  articulo: string;
  revista?: string | null;
  cuartil?: string | null;
  valor_pagado_pesos?: number | null;
  es_proyectado?: boolean | null;
  estado_final?: string | null;
  estado_solicitud?: string | null;
  en_scopus?: boolean | null;
  en_scopus_afid_unisimon?: boolean | null;
  scopus_eid?: string | null;
  scopus_doi?: string | null;
  scopus_cited_by?: number | null;
  payload?: Record<string, unknown> | null;
}

interface TranslationVigiaRow {
  id: string;
  assignment_number?: string | null;
  year?: number | null;
  researcher_id?: string | null;
  manuscript_id?: string | null;
  requested_by?: string | null;
  researcher_team?: string | null;
  investigador_estandarizado?: string | null;
  cedula?: string | null;
  researcher_email?: string | null;
  facultad?: string | null;
  manuscript_title?: string | null;
  journal?: string | null;
  quartile?: string | null;
  notes?: string | null;
  status?: string | null;
  payload?: Record<string, unknown> | null;
}

interface ScopusPubVigiaRow {
  eid: string;
  doi?: string | null;
  title: string;
  journal_name?: string | null;
  pub_year?: number | null;
  scimago_quartile?: string | null;
  cited_by_count?: number | null;
}

interface RecoveryLiteRow {
  id: string;
  scopus_eid?: string | null;
  scopus_doi?: string | null;
  apc_payment_id?: string | null;
}

interface ScopusSearchAffiliation {
  afid?: string | null;
  '@id'?: string | null;
  affilname?: string | null;
  'affiliation-city'?: string | null;
  'affiliation-country'?: string | null;
}

interface ScopusSearchEntryLite {
  eid?: string;
  error?: string;
  'prism:doi'?: string | null;
  'dc:title'?: string | null;
  'prism:publicationName'?: string | null;
  'prism:coverDate'?: string | null;
  'citedby-count'?: string | number | null;
  affiliation?: ScopusSearchAffiliation[] | ScopusSearchAffiliation | null;
}

export interface VigiaRetornoRunSummary {
  executedAt: string;
  triggerSource: 'cron' | 'manual';
  dimensionsSynced: boolean;
  apcCheckedCount: number;
  translationsCheckedCount: number;
  apcConsolidatedInScopus: number;
  apcDetectedWithoutAfid: number;
  translationsConsolidatedInScopus: number;
  translationsDetectedWithoutAfid: number;
  liveDoisVerifiedInElsevier: number;
}

export interface VigiaRetornoRunResult {
  ok: boolean;
  deduplicated?: boolean;
  runId?: string | null;
  executionId: string;
  durationMs: number;
  summary: VigiaRetornoRunSummary;
}

export interface SendReturnReminderResult {
  ok: true;
  reminderCount: number;
  lastReminderAt: string;
  emailStatus: 'sent' | 'queued_no_provider' | 'skipped' | 'failed';
  mailtoFallbackHref: string | null;
  recipientEmail: string | null;
}

function isExcludedApc(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toUpperCase().trim();
  return (
    s.includes('NO AVALAD') ||
    s.includes('NO APROBAD') ||
    s.includes('ANULAD') ||
    s.includes('NO PROCEDER') ||
    s === 'DEVUELTA'
  );
}

function cleanAuthorPrimaryName(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/\by\s+equipo\b|\bequipo\b/gi, '')
    .split(/[,;/|]/)[0]
    .replace(/\s+/g, ' ')
    .trim();
}

function isCucutaCampus(campus?: string | null): boolean {
  return normalizeTextPlain(campus).includes('cucuta');
}

function toArray<T>(val: T[] | T | null | undefined): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(
        () => reject(new Error(`Tiempo máximo (${ms}ms) agotado en ${label}`)),
        ms
      )
    ),
  ]);
}

function buildResearcherResolver(researchers: ResearcherVigiaRow[]) {
  const byId = new Map<string, ResearcherVigiaRow>();
  const byCedula = new Map<string, ResearcherVigiaRow>();
  const byEmail = new Map<string, ResearcherVigiaRow>();
  const byName = new Map<string, ResearcherVigiaRow>();

  for (const r of researchers) {
    byId.set(r.id, r);
    const c1 = cleanDigits(r.doc_id);
    const c2 = cleanDigits(r.doc_id_alt);
    if (c1) byCedula.set(c1, r);
    if (c2) byCedula.set(c2, r);
    if (r.email) byEmail.set(normKey(r.email), r);
    if (r.name) byName.set(normKey(r.name), r);
    if (r.legal_name) byName.set(normKey(r.legal_name), r);
  }

  return (params: {
    researcherId?: string | null;
    cedula?: string | null;
    email?: string | null;
    name?: string | null;
    altName?: string | null;
  }): ResearcherVigiaRow | null => {
    if (params.researcherId && byId.has(params.researcherId)) {
      return byId.get(params.researcherId) ?? null;
    }
    const c = cleanDigits(params.cedula);
    if (c && byCedula.has(c)) return byCedula.get(c) ?? null;
    if (params.email && byEmail.has(normKey(params.email))) {
      return byEmail.get(normKey(params.email)) ?? null;
    }
    const n1 = cleanAuthorPrimaryName(params.name);
    if (n1 && byName.has(normKey(n1))) return byName.get(normKey(n1)) ?? null;
    const n2 = cleanAuthorPrimaryName(params.altName);
    if (n2 && byName.has(normKey(n2))) return byName.get(normKey(n2)) ?? null;
    return null;
  };
}

function buildReturnReminderMailtoHref(params: {
  recipientEmail: string | null;
  authorName: string;
  kind: 'apc' | 'traduccion';
  code: string;
  manuscriptTitle: string;
}): string {
  const cleanEmail = String(params.recipientEmail || '')
    .trim()
    .replace(/[^\w.+@-]/g, '');
  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL || 'https://pubmanager-unisimon.vercel.app'
  ).replace(/\/$/, '');
  const serviceLabel =
    params.kind === 'apc'
      ? 'apoyo institucional de pago APC'
      : 'servicio de traducción/edición científica ENAGO';

  const subject = `[SIGED Unisimón] Seguimiento de retorno científico (${params.code}) — Reporte de DOI / Estado Editorial`;
  const body = [
    `Estimado(a) investigador(a) ${params.authorName}:`,
    '',
    `Reciba un cordial saludo desde el Departamento de Publicaciones de la Universidad Simón Bolívar. En el marco del seguimiento al retorno científico de los manuscritos beneficiados con ${serviceLabel}, le agradecemos informarnos el estado editorial actual o el enlace DOI publicado del siguiente expediente:`,
    '',
    `- Código: ${params.code}`,
    `- Manuscrito: ${params.manuscriptTitle}`,
    '',
    `Puede registrar el DOI o estado actualizado directamente en su portal SIGED (${appUrl}/solicitar) o respondiendo a este correo con el enlace de publicación y verificando que su filiación registre "Universidad Simón Bolívar, Colombia".`,
    '',
    'Cordialmente,',
    'Coordinación de Proyectos · Departamento de Publicaciones',
    'Universidad Simón Bolívar',
  ].join('\n');

  return `mailto:${cleanEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * Vigía Automático Semanal de Retorno Científico (Mejora #3):
 * 1) Sincroniza Dimensions AI para detectar nuevos DOIs publicados en APC y Traducciones ENAGO pendientes.
 * 2) Cruza contra scopus_institutional_publications y verifica por lotes de DOIs en vivo contra Elsevier Scopus API.
 * 3) Consolida automáticamente los artículos ya indexados con AF-ID Unisimón o abre caso en scopus_afid_recoveries si carecen de AF-ID.
 * 4) Registra trazabilidad en scheduled_job_runs, invalida caché y notifica a Jefatura y Coordinación de Proyectos.
 */
export async function runWeeklyVigiaRetorno(
  admin: SupabaseClient,
  triggerSource: 'cron' | 'manual',
  actorEmail?: string
): Promise<VigiaRetornoRunResult> {
  const startedAt = Date.now();
  const startedIso = new Date(startedAt).toISOString();
  const dateKey = startedIso.slice(0, 10);
  const executionId =
    triggerSource === 'cron'
      ? `${VIGIA_JOB_NAME}:${dateKey}`
      : `${VIGIA_JOB_NAME}:manual:${startedAt}`;

  if (triggerSource === 'cron') {
    const { data: existingRun } = await admin
      .from('scheduled_job_runs')
      .select('id, status, summary, duration_ms')
      .eq('execution_id', executionId)
      .eq('status', 'completed')
      .maybeSingle();

    if (existingRun) {
      return {
        ok: true,
        deduplicated: true,
        runId: String(existingRun.id || ''),
        executionId,
        durationMs: Number(existingRun.duration_ms || 0),
        summary: (existingRun.summary || {
          executedAt: startedIso,
          triggerSource,
          dimensionsSynced: false,
          apcCheckedCount: 0,
          translationsCheckedCount: 0,
          apcConsolidatedInScopus: 0,
          apcDetectedWithoutAfid: 0,
          translationsConsolidatedInScopus: 0,
          translationsDetectedWithoutAfid: 0,
          liveDoisVerifiedInElsevier: 0,
        }) as VigiaRetornoRunSummary,
      };
    }
  }

  const { data: runRow } = await admin
    .from('scheduled_job_runs')
    .upsert(
      {
        job_name: VIGIA_JOB_NAME,
        execution_id: executionId,
        trigger_source: triggerSource === 'cron' ? 'vercel_cron' : 'manual_admin',
        status: 'running',
        started_at: startedIso,
      },
      { onConflict: 'execution_id' }
    )
    .select('id')
    .maybeSingle();

  const summary: VigiaRetornoRunSummary = {
    executedAt: startedIso,
    triggerSource,
    dimensionsSynced: false,
    apcCheckedCount: 0,
    translationsCheckedCount: 0,
    apcConsolidatedInScopus: 0,
    apcDetectedWithoutAfid: 0,
    translationsConsolidatedInScopus: 0,
    translationsDetectedWithoutAfid: 0,
    liveDoisVerifiedInElsevier: 0,
  };

  try {
    // 1. Actualizar cruce con Dimensions AI si está configurado (acotado a 25s para proteger SLA serverless de 60s)
    if (isDimensionsConfigured()) {
      try {
        await withTimeout(
          syncAuditoriaWithDimensionsLive(admin),
          25_000,
          'Dimensions Live Sync'
        );
        summary.dimensionsSynced = true;
      } catch (dimErr) {
        console.warn('[vigiaRetornoEngine] Dimensions sync warning:', dimErr);
      }
    }

    // 2. Cargar estado fresco desde PostgreSQL
    const [apcAll, transAll, scopusPubs, existingRecoveries, researchers] =
      await Promise.all([
        fetchAllPgRows<ApcVigiaRow>(
          admin,
          'apc_payments',
          'id, year, researcher_id, manuscript_id, investigador, cedula, facultad, articulo, revista, cuartil, valor_pagado_pesos, es_proyectado, estado_final, estado_solicitud, en_scopus, en_scopus_afid_unisimon, scopus_eid, scopus_doi, scopus_cited_by, payload'
        ),
        fetchAllPgRows<TranslationVigiaRow>(
          admin,
          'translation_orders',
          'id, assignment_number, year, researcher_id, manuscript_id, requested_by, researcher_team, investigador_estandarizado, cedula, researcher_email, facultad, manuscript_title, journal, quartile, notes, status, payload'
        ),
        fetchAllPgRows<ScopusPubVigiaRow>(
          admin,
          'scopus_institutional_publications',
          'eid, doi, title, journal_name, pub_year, scimago_quartile, cited_by_count'
        ),
        fetchAllPgRows<RecoveryLiteRow>(
          admin,
          'scopus_afid_recoveries',
          'id, scopus_eid, scopus_doi, apc_payment_id'
        ),
        fetchAllPgRows<ResearcherVigiaRow>(
          admin,
          'researchers',
          'id, doc_id, doc_id_alt, name, legal_name, email, faculty, campus, scopus_author_id'
        ),
      ]);

    const resolveResearcher = buildResearcherResolver(researchers);
    const scopusPubByDoi = new Map<string, ScopusPubVigiaRow>();
    for (const sp of scopusPubs) {
      const d = normalizeDoi(sp.doi);
      if (d && sp.eid) scopusPubByDoi.set(d, sp);
    }

    const existingRecoveryEids = new Set<string>();
    const existingRecoveryApcIds = new Set<string>();
    for (const r of existingRecoveries) {
      if (r.scopus_eid) existingRecoveryEids.add(String(r.scopus_eid).trim());
      if (r.apc_payment_id) existingRecoveryApcIds.add(String(r.apc_payment_id));
    }

    const pendingApcs = apcAll.filter(
      (p) =>
        !p.es_proyectado &&
        !p.en_scopus &&
        !isExcludedApc(p.estado_final) &&
        !isExcludedApc(p.estado_solicitud)
    );

    const pendingTranslations = transAll.filter((t) => {
      if (String(t.status || '').trim() === 'Cancelado') return false;
      const orderLike: TranslationOrderLike = {
        id: t.id,
        assignment_number: t.assignment_number,
        year: t.year,
        manuscript_title: t.manuscript_title,
        journal: t.journal,
        notes: t.notes,
        payload: t.payload as TranslationOrderLike['payload'],
      };
      if (classifyTranslationScope(orderLike) !== 'MANUSCRITO_DOCENTE') {
        return false;
      }
      const auditRec = (t.payload?.audit_reconciliation || {}) as {
        status?: string | null;
        unlinked?: boolean;
      };
      return auditRec.status !== 'CONCILIADO_SCOPUS' && !auditRec.unlinked;
    });

    summary.apcCheckedCount = pendingApcs.length;
    summary.translationsCheckedCount = pendingTranslations.length;

    const nowIso = new Date().toISOString();
    const effectiveActor = actorEmail || 'vigia-retorno-semanal';

    const extractApcCandidateDoi = (apc: ApcVigiaRow): string | null => {
      const wt = (apc.payload?.watchlist_tracking || {}) as {
        reportedDoi?: string | null;
      };
      const dim = (apc.payload?.dimensions_audit || null) as
        | DimensionsAuditMatch
        | null;
      return (
        normalizeDoi(wt.reportedDoi) ||
        normalizeDoi(apc.scopus_doi) ||
        normalizeDoi(dim?.doi) ||
        null
      );
    };

    const extractTranslationCandidateDoi = (
      tr: TranslationVigiaRow
    ): string | null => {
      const rec = (tr.payload?.audit_reconciliation || {}) as {
        reportedDoi?: string | null;
      };
      const dim = (tr.payload?.dimensions_audit || null) as
        | DimensionsAuditMatch
        | null;
      return normalizeDoi(rec.reportedDoi) || normalizeDoi(dim?.doi) || null;
    };

    const consolidateApcInDb = async (
      apc: ApcVigiaRow,
      eid: string,
      doi: string,
      citations: number
    ) => {
      const basePayload =
        apc.payload && typeof apc.payload === 'object' ? apc.payload : {};
      const prevTracking =
        basePayload.watchlist_tracking &&
        typeof basePayload.watchlist_tracking === 'object'
          ? (basePayload.watchlist_tracking as Record<string, unknown>)
          : {};

      const nextPayload: Record<string, unknown> = {
        ...basePayload,
        en_scopus: true,
        en_scopus_afid_unisimon: true,
        scopus_eid: eid,
        scopus_doi: doi,
        watchlist_tracking: {
          ...prevTracking,
          trackingStatus: 'INDEXADO_RECUPERADO',
          reportedDoi: doi,
          updatedBy: effectiveActor,
          updatedAt: nowIso,
        },
      };

      await admin
        .from('apc_payments')
        .update({
          en_scopus: true,
          en_scopus_afid_unisimon: true,
          scopus_eid: eid,
          scopus_doi: doi,
          scopus_cited_by: citations,
          payload: nextPayload,
          updated_by: effectiveActor,
          updated_at: nowIso,
        })
        .eq('id', apc.id);

      if (apc.manuscript_id) {
        await admin
          .from('manuscript_dossiers')
          .update({
            in_scopus: true,
            has_unisimon_afid: true,
            scopus_eid: eid,
            scopus_doi: doi,
            scopus_citations: citations,
            pipeline_stage: 'SCOPUS_CON_AFID',
            updated_at: nowIso,
          })
          .eq('id', apc.manuscript_id);
      }

      summary.apcConsolidatedInScopus += 1;
    };

    const consolidateTranslationInDb = async (
      tr: TranslationVigiaRow,
      confirmedScopus: ConfirmedScopusMeta
    ) => {
      const basePayload =
        tr.payload && typeof tr.payload === 'object' ? tr.payload : {};
      const prevAudit =
        basePayload.audit_reconciliation &&
        typeof basePayload.audit_reconciliation === 'object'
          ? (basePayload.audit_reconciliation as Record<string, unknown>)
          : {};

      const nextAudit = {
        ...prevAudit,
        status: 'CONCILIADO_SCOPUS',
        unlinked: false,
        trackingStatus: 'PUBLICADO_SCOPUS',
        scopusEid: confirmedScopus.eid,
        reportedDoi: confirmedScopus.doi || prevAudit.reportedDoi || null,
        confirmedScopus,
        confirmedBy: effectiveActor,
        confirmedAt: nowIso,
        updatedBy: effectiveActor,
        updatedAt: nowIso,
      };

      await admin
        .from('translation_orders')
        .update({
          payload: {
            ...basePayload,
            audit_reconciliation: nextAudit,
          },
          updated_by: effectiveActor,
          updated_at: nowIso,
        })
        .eq('id', tr.id);

      await admin
        .from('scopus_institutional_publications')
        .update({ has_enago_support: true })
        .eq('eid', confirmedScopus.eid);

      if (tr.manuscript_id) {
        await admin
          .from('manuscript_dossiers')
          .update({
            in_scopus: true,
            has_unisimon_afid: true,
            has_translation: true,
            scopus_eid: confirmedScopus.eid,
            scopus_doi: confirmedScopus.doi,
            pipeline_stage: 'SCOPUS_CON_AFID',
            updated_at: nowIso,
          })
          .eq('id', tr.manuscript_id);
      }

      summary.translationsConsolidatedInScopus += 1;
    };

    // 3. Cruce inmediato contra scopus_institutional_publications por DOI normalizado
    const apcsForLiveElsevier: Array<{ apc: ApcVigiaRow; doi: string }> = [];
    for (const apc of pendingApcs) {
      const doi = extractApcCandidateDoi(apc);
      if (!doi) continue;
      const localPub = scopusPubByDoi.get(doi);
      if (localPub) {
        await consolidateApcInDb(
          apc,
          localPub.eid,
          doi,
          Number(localPub.cited_by_count || 0)
        );
      } else {
        apcsForLiveElsevier.push({ apc, doi });
      }
    }

    const transForLiveElsevier: Array<{ tr: TranslationVigiaRow; doi: string }> =
      [];
    for (const tr of pendingTranslations) {
      const doi = extractTranslationCandidateDoi(tr);
      if (!doi) continue;
      const localPub = scopusPubByDoi.get(doi);
      if (localPub) {
        await consolidateTranslationInDb(tr, {
          eid: localPub.eid,
          doi: localPub.doi || doi,
          title: localPub.title,
          journal: localPub.journal_name || tr.journal || 'Revista Scopus',
          year: Number(localPub.pub_year || tr.year || new Date().getFullYear()),
          quartile: localPub.scimago_quartile || tr.quartile || 'S/C',
          citations: Number(localPub.cited_by_count || 0),
        });
      } else {
        transForLiveElsevier.push({ tr, doi });
      }
    }

    // 4. Verificación en vivo contra Elsevier Scopus Search por lotes de DOIs
    const uniqueLiveDois = Array.from(
      new Set([
        ...apcsForLiveElsevier.map((x) => x.doi),
        ...transForLiveElsevier.map((x) => x.doi),
      ])
    );

    const liveScopusByDoi = new Map<
      string,
      {
        entry: ScopusSearchEntryLite;
        eid: string;
        hasUnisimonAfid: boolean;
        hasUsbCaracasAfid: boolean;
      }
    >();

    for (let i = 0; i < uniqueLiveDois.length; i += 18) {
      const chunk = uniqueLiveDois.slice(i, i + 18);
      const doiClause = chunk.map((d) => `DOI("${d}")`).join(' OR ');
      let searchRes = await elsevierFetchJson(
        `https://api.elsevier.com/content/search/scopus?query=${encodeURIComponent(doiClause)}&view=COMPLETE&count=25`
      );
      if (
        !searchRes.ok &&
        (searchRes.status === 401 ||
          searchRes.status === 403 ||
          searchRes.status === 400)
      ) {
        searchRes = await elsevierFetchJson(
          `https://api.elsevier.com/content/search/scopus?query=${encodeURIComponent(doiClause)}&count=25`
        );
      }
      if (!searchRes.ok) continue;

      summary.liveDoisVerifiedInElsevier += chunk.length;

      const rawEntries = (searchRes.data as {
        'search-results'?: { entry?: ScopusSearchEntryLite[] };
      })?.['search-results']?.entry;
      const validEntries = (Array.isArray(rawEntries) ? rawEntries : []).filter(
        (e) => Boolean(e && !e.error && e.eid)
      );
      if (validEntries.length === 0) continue;

      // Confirmar directamente contra el índice AF-ID de Scopus cuáles EIDs ya tienen 60106970 / 60112687
      const foundEids = validEntries.map((e) => String(e.eid).trim());
      const eidOrClause = foundEids.map((eid) => `EID(${eid})`).join(' OR ');
      const afidConfirmQuery = `(${eidOrClause}) AND (AF-ID(60106970) OR AF-ID(60112687))`;
      const afidConfirmRes = await elsevierFetchJson(
        `https://api.elsevier.com/content/search/scopus?query=${encodeURIComponent(afidConfirmQuery)}&count=25`
      );
      const confirmedUnisimonEids = new Set<string>();
      if (afidConfirmRes.ok) {
        const confEntries = (afidConfirmRes.data as {
          'search-results'?: { entry?: ScopusSearchEntryLite[] };
        })?.['search-results']?.entry;
        for (const ce of Array.isArray(confEntries) ? confEntries : []) {
          if (ce && !ce.error && ce.eid) {
            confirmedUnisimonEids.add(String(ce.eid).trim());
          }
        }
      }

      for (const entry of validEntries) {
        const eid = String(entry.eid).trim();
        const entryDoi = normalizeDoi(entry['prism:doi']);
        if (!entryDoi) continue;

        const affs = toArray(entry.affiliation);
        const affIds = affs
          .map((a) => cleanDigits(a.afid || a['@id'] || ''))
          .filter((id): id is string => Boolean(id));
        const hasUnisimonAfid =
          confirmedUnisimonEids.has(eid) ||
          affIds.some((id) => UNISIMON_OFFICIAL_AFIDS.has(id));
        const hasUsbCaracasAfid = affIds.includes(USB_CARACAS_AFID);

        liveScopusByDoi.set(entryDoi, {
          entry,
          eid,
          hasUnisimonAfid,
          hasUsbCaracasAfid,
        });
      }
    }

    // 4a. Aplicar resultados en vivo sobre APC pendientes
    for (const { apc, doi } of apcsForLiveElsevier) {
      const hit = liveScopusByDoi.get(doi);
      if (!hit) continue;

      const citations =
        parseInt(String(hit.entry['citedby-count'] ?? '0'), 10) || 0;

      if (hit.hasUnisimonAfid) {
        await consolidateApcInDb(apc, hit.eid, doi, citations);
      } else {
        const matchedRes = resolveResearcher({
          researcherId: apc.researcher_id,
          cedula: apc.cedula,
          name: apc.investigador,
        });
        const isCucuta = isCucutaCampus(matchedRes?.campus);
        const campus = isCucuta ? 'Cúcuta' : 'Barranquilla';
        const targetAfid = isCucuta ? '60112687' : '60106970';
        const rawFac = apc.facultad || matchedRes?.faculty || '';
        const canonFac = rawFac
          ? normalizeUnisimonFaculty(rawFac, '', { fallback: rawFac })
          : 'Sin facultad asignada';
        const coverDate = String(hit.entry['prism:coverDate'] || '');
        const pubYear =
          (coverDate ? parseInt(coverDate.slice(0, 4), 10) : 0) ||
          Number(apc.year || new Date().getFullYear());
        const affs = toArray(hit.entry.affiliation);
        const firstAff = affs[0];
        const literalEvidence = firstAff
          ? [
              firstAff.affilname,
              firstAff['affiliation-city'],
              firstAff['affiliation-country'],
            ]
              .filter(Boolean)
              .join(', ')
          : null;

        const basePayload =
          apc.payload && typeof apc.payload === 'object' ? apc.payload : {};
        await admin
          .from('apc_payments')
          .update({
            en_scopus: true,
            en_scopus_afid_unisimon: false,
            scopus_eid: hit.eid,
            scopus_doi: doi,
            scopus_cited_by: citations,
            payload: {
              ...basePayload,
              en_scopus: true,
              en_scopus_afid_unisimon: false,
              scopus_eid: hit.eid,
              scopus_doi: doi,
            },
            updated_by: effectiveActor,
            updated_at: nowIso,
          })
          .eq('id', apc.id);

        if (
          !existingRecoveryEids.has(hit.eid) &&
          !existingRecoveryApcIds.has(apc.id)
        ) {
          await admin.from('scopus_afid_recoveries').upsert(
            {
              id: `afid-vigia-${hit.eid}`,
              apc_payment_id: apc.id,
              manuscript_id: apc.manuscript_id || null,
              researcher_id: matchedRes?.id || apc.researcher_id || null,
              year: pubYear,
              title: String(hit.entry['dc:title'] || apc.articulo).trim(),
              journal:
                String(
                  hit.entry['prism:publicationName'] || apc.revista || ''
                ).trim() || null,
              quartile: apc.cuartil || null,
              scopus_eid: hit.eid,
              scopus_doi: doi,
              scopus_author_id:
                cleanDigits(matchedRes?.scopus_author_id) || null,
              author_name: matchedRes?.name || apc.investigador,
              author_email: matchedRes?.email || null,
              cedula: matchedRes?.doc_id || apc.cedula || null,
              faculty_name: canonFac,
              campus,
              target_afid: targetAfid,
              paid_cop: Number(apc.valor_pagado_pesos || 0),
              citations,
              recovery_status: 'DETECTADO_SIN_AFID',
              origin_scope: 'APC_FINANCIADO',
              issue_category: hit.hasUsbCaracasAfid
                ? 'HOMONIMIA_USB_VENEZUELA'
                : 'AFID_TEMPORAL',
              detected_afid: hit.hasUsbCaracasAfid ? USB_CARACAS_AFID : null,
              literal_affiliation_evidence: literalEvidence,
              updated_by: effectiveActor,
              updated_at: nowIso,
            },
            { onConflict: 'id', ignoreDuplicates: true }
          );
          existingRecoveryEids.add(hit.eid);
          existingRecoveryApcIds.add(apc.id);
          summary.apcDetectedWithoutAfid += 1;
        }
      }
    }

    // 4b. Aplicar resultados en vivo sobre Traducciones ENAGO pendientes
    for (const { tr, doi } of transForLiveElsevier) {
      const hit = liveScopusByDoi.get(doi);
      if (!hit) continue;

      const citations =
        parseInt(String(hit.entry['citedby-count'] ?? '0'), 10) || 0;
      const coverDate = String(hit.entry['prism:coverDate'] || '');
      const pubYear =
        (coverDate ? parseInt(coverDate.slice(0, 4), 10) : 0) ||
        Number(tr.year || new Date().getFullYear());
      const scopusTitle = String(
        hit.entry['dc:title'] || tr.manuscript_title || 'Publicación Scopus'
      ).trim();
      const scopusJournal = String(
        hit.entry['prism:publicationName'] || tr.journal || 'Revista Scopus'
      ).trim();

      if (hit.hasUnisimonAfid) {
        await consolidateTranslationInDb(tr, {
          eid: hit.eid,
          doi,
          title: scopusTitle,
          journal: scopusJournal,
          year: pubYear,
          quartile: tr.quartile || 'S/C',
          citations,
        });
      } else if (!existingRecoveryEids.has(hit.eid)) {
        const matchedRes = resolveResearcher({
          researcherId: tr.researcher_id,
          cedula: tr.cedula,
          email: tr.researcher_email,
          name: tr.investigador_estandarizado,
          altName: tr.researcher_team,
        });
        const isCucuta = isCucutaCampus(matchedRes?.campus);
        const campus = isCucuta ? 'Cúcuta' : 'Barranquilla';
        const targetAfid = isCucuta ? '60112687' : '60106970';
        const rawFac = tr.facultad || matchedRes?.faculty || '';
        const canonFac = rawFac
          ? normalizeUnisimonFaculty(rawFac, '', { fallback: rawFac })
          : 'Sin facultad asignada';

        await admin.from('scopus_afid_recoveries').upsert(
          {
            id: `afid-vigia-${hit.eid}`,
            manuscript_id: tr.manuscript_id || null,
            researcher_id: matchedRes?.id || tr.researcher_id || null,
            year: pubYear,
            title: scopusTitle,
            journal: scopusJournal,
            quartile: tr.quartile || null,
            scopus_eid: hit.eid,
            scopus_doi: doi,
            scopus_author_id: cleanDigits(matchedRes?.scopus_author_id) || null,
            author_name:
              matchedRes?.name ||
              tr.investigador_estandarizado ||
              cleanAuthorPrimaryName(tr.researcher_team) ||
              tr.requested_by ||
              'Investigador Unisimón',
            author_email: tr.researcher_email || matchedRes?.email || null,
            cedula: matchedRes?.doc_id || tr.cedula || null,
            faculty_name: canonFac,
            campus,
            target_afid: targetAfid,
            paid_cop: 0,
            citations,
            recovery_status: 'DETECTADO_SIN_AFID',
            origin_scope: 'PRODUCCION_SIN_APC',
            issue_category: hit.hasUsbCaracasAfid
              ? 'HOMONIMIA_USB_VENEZUELA'
              : 'AFID_TEMPORAL',
            detected_afid: hit.hasUsbCaracasAfid ? USB_CARACAS_AFID : null,
            updated_by: effectiveActor,
            updated_at: nowIso,
          },
          { onConflict: 'id', ignoreDuplicates: true }
        );
        existingRecoveryEids.add(hit.eid);
        summary.translationsDetectedWithoutAfid += 1;
      }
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

    const totalChanges =
      summary.apcConsolidatedInScopus +
      summary.apcDetectedWithoutAfid +
      summary.translationsConsolidatedInScopus +
      summary.translationsDetectedWithoutAfid;

    await emitInstitutionalNotification({
      recipientEmail: 'jorge.navarro@unisimon.edu.co',
      recipientRole: 'coord_proyectos',
      category: 'cron',
      severity: totalChanges > 0 ? 'success' : 'info',
      title: `Vigía Semanal de Retorno Científico (${dateKey})`,
      message: `Revisados ${summary.apcCheckedCount} APC y ${summary.translationsCheckedCount} traducciones ENAGO pendientes (${summary.liveDoisVerifiedInElsevier} DOIs verificados en Elsevier API) · APC consolidados en Scopus: ${summary.apcConsolidatedInScopus} · Nuevos sin AF-ID: ${summary.apcDetectedWithoutAfid + summary.translationsDetectedWithoutAfid} · ENAGO conciliadas: ${summary.translationsConsolidatedInScopus}.`,
      actionUrl: '/auditoria-retorno',
      entityCode: `VIGIA-${dateKey}`,
      actorName:
        triggerSource === 'cron'
          ? 'Vigía Programado SIGED'
          : 'Ejecución Manual Vigía SIGED',
      actorEmail: actorEmail || 'publicaciones@unisimon.edu.co',
      sendEmail: true,
    });

    return {
      ok: true,
      runId: runRow?.id ? String(runRow.id) : null,
      executionId,
      durationMs,
      summary,
    };
  } catch (err: unknown) {
    const finishedAt = Date.now();
    const errMsg =
      err instanceof Error ? err.message : 'Error ejecutando Vigía Semanal';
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

/**
 * Recordatorio Institucional en 1 Clic a Docente con APC o Traducción ENAGO pendiente:
 * Emite notificación en tiempo real (campana SIGED) + correo transaccional (con fallback mailto:)
 * y actualiza reminderCount, lastReminderAt y lastReminderBy en PostgreSQL.
 */
export async function sendReturnFollowupReminder(
  admin: SupabaseClient,
  params: {
    kind: 'apc' | 'traduccion';
    recordId: string;
    actorName: string;
    actorEmail: string;
  }
): Promise<SendReturnReminderResult> {
  const nowIso = new Date().toISOString();
  const researchers = await fetchAllPgRows<ResearcherVigiaRow>(
    admin,
    'researchers',
    'id, doc_id, doc_id_alt, name, legal_name, email, faculty, campus, scopus_author_id'
  );
  const resolveResearcher = buildResearcherResolver(researchers);

  let recipientEmail: string | null = null;
  let authorName = 'Investigador(a) Unisimón';
  let manuscriptTitle = '';
  let entityCode = '';
  let reminderCount = 1;

  if (params.kind === 'apc') {
    const { data: apcData, error: apcErr } = await admin
      .from('apc_payments')
      .select(
        'id, year, researcher_id, investigador, cedula, articulo, revista, payload'
      )
      .eq('id', params.recordId)
      .maybeSingle();

    const apc = apcData as ApcVigiaRow | null;
    if (apcErr || !apc) {
      throw new Error('Registro de pago APC no encontrado.');
    }

    const basePayload =
      apc.payload && typeof apc.payload === 'object' ? apc.payload : {};
    const payloadEmail =
      typeof basePayload.email === 'string'
        ? basePayload.email
        : typeof basePayload.correo === 'string'
          ? basePayload.correo
          : null;

    const matchedRes = resolveResearcher({
      researcherId: apc.researcher_id,
      cedula: apc.cedula,
      email: payloadEmail,
      name: apc.investigador,
    });

    recipientEmail =
      (matchedRes?.email || payloadEmail || '').trim().toLowerCase() || null;
    authorName = matchedRes?.name || apc.investigador || authorName;
    manuscriptTitle =
      String(apc.articulo || '').trim() || 'Artículo con apoyo institucional APC';
    entityCode = `APC-${apc.year || new Date().getFullYear()}-${String(apc.id)
      .slice(0, 8)
      .toUpperCase()}`;

    const prevTracking =
      basePayload.watchlist_tracking &&
      typeof basePayload.watchlist_tracking === 'object'
        ? (basePayload.watchlist_tracking as Record<string, unknown>)
        : {};

    reminderCount = Math.max(0, Number(prevTracking.reminderCount || 0)) + 1;
    const prevStatus = String(prevTracking.trackingStatus || '');
    const nextTrackingStatus =
      !prevStatus ||
      prevStatus === 'PENDIENTE_REVISION' ||
      prevStatus === 'SIN_GESTION'
        ? 'RECLAMADO_DOI_DOCENTE'
        : prevStatus;

    const nextPayload: Record<string, unknown> = {
      ...basePayload,
      watchlist_tracking: {
        ...prevTracking,
        trackingStatus: nextTrackingStatus,
        reminderCount,
        lastReminderAt: nowIso,
        lastReminderBy: params.actorEmail,
        updatedBy: params.actorEmail,
        updatedAt: nowIso,
      },
    };

    const { error: upErr } = await admin
      .from('apc_payments')
      .update({
        payload: nextPayload,
        updated_by: params.actorEmail,
        updated_at: nowIso,
      })
      .eq('id', apc.id);

    if (upErr) {
      throw new Error(`Error registrando recordatorio APC: ${upErr.message}`);
    }
  } else {
    const { data: ordData, error: ordErr } = await admin
      .from('translation_orders')
      .select(
        'id, assignment_number, year, researcher_id, requested_by, researcher_team, investigador_estandarizado, cedula, researcher_email, manuscript_title, journal, payload'
      )
      .eq('id', params.recordId)
      .maybeSingle();

    const order = ordData as TranslationVigiaRow | null;
    if (ordErr || !order) {
      throw new Error('Orden de traducción ENAGO no encontrada.');
    }

    const basePayload =
      order.payload && typeof order.payload === 'object' ? order.payload : {};
    const payloadCedula =
      typeof basePayload.cedula === 'string'
        ? basePayload.cedula
        : typeof basePayload.docente_id === 'string'
          ? basePayload.docente_id
          : null;

    const matchedRes = resolveResearcher({
      researcherId: order.researcher_id,
      cedula: order.cedula || payloadCedula,
      email: order.researcher_email,
      name: order.investigador_estandarizado,
      altName: order.researcher_team,
    });

    recipientEmail =
      (order.researcher_email || matchedRes?.email || '')
        .trim()
        .toLowerCase() || null;
    authorName =
      order.investigador_estandarizado ||
      matchedRes?.name ||
      cleanAuthorPrimaryName(order.researcher_team) ||
      order.requested_by ||
      authorName;
    manuscriptTitle =
      String(order.manuscript_title || '').trim() ||
      `Manuscrito con servicio de traducción ENAGO (${order.assignment_number || order.id})`;
    entityCode = String(order.assignment_number || order.id).trim();

    const prevAudit =
      basePayload.audit_reconciliation &&
      typeof basePayload.audit_reconciliation === 'object'
        ? (basePayload.audit_reconciliation as Record<string, unknown>)
        : {};

    reminderCount = Math.max(0, Number(prevAudit.reminderCount || 0)) + 1;
    const prevTracking = String(prevAudit.trackingStatus || '');
    const nextTrackingStatus =
      !prevTracking || prevTracking === 'SIN_GESTION'
        ? 'REQUERIDO_DOCENTE'
        : prevTracking;

    const nextPayload: Record<string, unknown> = {
      ...basePayload,
      audit_reconciliation: {
        ...prevAudit,
        trackingStatus: nextTrackingStatus,
        reminderCount,
        lastReminderAt: nowIso,
        lastReminderBy: params.actorEmail,
        updatedBy: params.actorEmail,
        updatedAt: nowIso,
      },
    };

    const { error: upErr } = await admin
      .from('translation_orders')
      .update({
        payload: nextPayload,
        updated_by: params.actorEmail,
        updated_at: nowIso,
      })
      .eq('id', order.id);

    if (upErr) {
      throw new Error(
        `Error registrando recordatorio de traducción: ${upErr.message}`
      );
    }
  }

  const serviceTitle =
    params.kind === 'apc'
      ? `Seguimiento de retorno APC (${entityCode}): reporte de DOI o estado editorial`
      : `Seguimiento de traducción ENAGO (${entityCode}): reporte de DOI o estado editorial`;

  const message =
    params.kind === 'apc'
      ? `Estimado(a) ${authorName}: desde el Departamento de Publicaciones hacemos seguimiento al artículo "${manuscriptTitle}" beneficiado con pago institucional APC. Por favor ingresa a SIGED (/solicitar) o informa a Coordinación el DOI publicado o estado actual en la revista verificando la filiación Universidad Simón Bolívar (Colombia).`
      : `Estimado(a) ${authorName}: desde el Departamento de Publicaciones hacemos seguimiento al manuscrito "${manuscriptTitle}" beneficiado con traducción/estilo ENAGO (${entityCode}). Por favor ingresa a SIGED (/solicitar) o informa a Coordinación el DOI publicado o estado actual del sometimiento.`;

  await emitInstitutionalNotification({
    recipientEmail,
    recipientRole: null,
    category: params.kind === 'apc' ? 'apc' : 'traduccion',
    severity: 'info',
    title: serviceTitle,
    message,
    actionUrl: '/solicitar',
    entityCode,
    actorName: params.actorName,
    actorEmail: params.actorEmail,
    sendEmail: Boolean(recipientEmail && recipientEmail.includes('@')),
    metadata: {
      followupKind: params.kind,
      recordId: params.recordId,
      reminderCount,
    },
  });

  let emailStatus: 'sent' | 'queued_no_provider' | 'skipped' | 'failed' =
    'skipped';
  const { data: latestNotif } = await admin
    .from('app_notifications')
    .select('email_status')
    .eq('entity_code', entityCode)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const rawStatus = latestNotif?.email_status;
  if (
    rawStatus === 'sent' ||
    rawStatus === 'queued_no_provider' ||
    rawStatus === 'skipped' ||
    rawStatus === 'failed'
  ) {
    emailStatus = rawStatus;
  }

  const builtMailto = buildReturnReminderMailtoHref({
    recipientEmail,
    authorName,
    kind: params.kind,
    code: entityCode,
    manuscriptTitle,
  });

  const mailtoFallbackHref = emailStatus === 'sent' ? null : builtMailto;

  invalidateServerCache();

  return {
    ok: true,
    reminderCount,
    lastReminderAt: nowIso,
    emailStatus,
    mailtoFallbackHref,
    recipientEmail,
  };
}
