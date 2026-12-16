import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import {
  cleanDigits,
  fetchAllPgRows,
  getRelationalAdminClient,
  normKey,
} from '@/lib/docentesRelationalEngine';
import { elsevierFetchJson } from '@/lib/liveDataEngine';
import {
  OFFICIAL_UNISIMON_FACULTIES,
  normalizeUnisimonFaculty,
} from '@/lib/unisimonFaculties';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import {
  canManageScopusAfidTickets,
  canViewProfessorFinancialInvestment,
  isLibraryScopusDirectorRole,
  isZeroPriceTwoTabAuditor,
} from '@/lib/roleAccessMatrix';
import { PUBLICACIONES_TEAM_MASTER } from '@/lib/unisimonTeamMaster';
import {
  getOrComputeServerCache,
  invalidateServerCache,
} from '@/lib/fastModuleCache';
import {
  classifyTranslationScope,
  matchTranslationToAuthorScopus,
  normalizeAsciiText,
  type BilingualCandidateMatch,
  type ConfirmedScopusMeta,
  type ScopusAuthorPubLike,
  type TranslationAuditScope,
  type TranslationOrderPayload,
} from '@/lib/translationBilingualMatcher';
import {
  syncAuditoriaWithDimensionsLive,
  type DimensionsAuditMatch,
} from '@/lib/dimensionsEngine';
import { huntGlobalUnisimonAfidLeaks } from '@/lib/globalAfidLeakHunter';
import {
  runWeeklyVigiaRetorno,
  sendReturnFollowupReminder,
} from '@/lib/vigiaRetornoEngine';

const READ_ROLES = new Set([
  'admin',
  'vicerrector',
  'director',
  'directora_metrik',
  'coord_proyectos',
  'dir_biblioteca',
]);
const EDIT_ROLES = new Set(['admin', 'coord_proyectos']);
const AFID_ALLOWED_POST_ACTIONS = new Set([
  'update_afid_recovery',
  'update_recovery',
  'verify_live_afid',
  'verify_live_scopus',
  'hunt_global_afid_leaks',
]);
const LIBRARY_DIRECTOR_ALLOWED_POST_ACTIONS = new Set([
  'update_afid_recovery',
  'update_recovery',
  'verify_live_afid',
  'verify_live_scopus',
  'hunt_global_afid_leaks',
  'update_apc_watchlist_case',
  'sync_dimensions_audit',
]);

const AUDIT_CACHE_NAMESPACES = [
  'auditoria-retorno-v5',
  'auditoria-retorno-v4',
  'auditoria-retorno-v3',
  'auditoria-retorno-v2',
  'auditoria-retorno-v1',
  'pipeline-afid-v4',
  'pipeline-afid-v3',
  'pipeline-afid-v2',
  'pipeline-afid',
  'command-center',
  'team-360-core',
  'docentes-360',
  'translations-store',
];

export type TranslationReconciliationStatus =
  | 'CONCILIADO_SCOPUS'
  | 'SUGERENCIA_BILINGUE'
  | 'EN_TRANSITO'
  | 'REZAGADO_12M'
  | 'EXENTO_INSTITUCIONAL'
  | 'HISTORICO_SIN_TITULO';

/* ─── Interfaces Explícitas de Filas PostgreSQL ─────────────────────────── */

interface DossierRow {
  id: string;
  article_code?: string | null;
  year?: number | null;
  origin_kind?: string | null;
  researcher_id?: string | null;
  doc_id?: string | null;
  author_name?: string | null;
  faculty_name?: string | null;
  campus?: string | null;
  assigned_staff_id?: string | null;
  title?: string | null;
  journal_name?: string | null;
  quartile?: string | null;
  apc_cost_cop?: number | null;
  translation_cost_usd?: number | null;
  has_similarity?: boolean | null;
  has_translation?: boolean | null;
  has_apc?: boolean | null;
  in_scopus?: boolean | null;
  has_unisimon_afid?: boolean | null;
  scopus_eid?: string | null;
  scopus_doi?: string | null;
  scopus_citations?: number | null;
  pipeline_stage?: string | null;
}

interface RecoveryRow {
  id: string;
  apc_payment_id?: string | null;
  manuscript_id?: string | null;
  researcher_id?: string | null;
  faculty_id?: string | null;
  assigned_staff_id?: string | null;
  year: number;
  title: string;
  journal?: string | null;
  quartile?: string | null;
  scopus_eid?: string | null;
  scopus_doi?: string | null;
  author_name: string;
  author_email?: string | null;
  cedula?: string | null;
  faculty_name?: string | null;
  campus?: string | null;
  target_afid: string;
  paid_cop?: number | null;
  citations?: number | null;
  recovery_status: string;
  elsevier_ticket_code?: string | null;
  contacted_at?: string | null;
  submitted_to_scopus_at?: string | null;
  verified_at?: string | null;
  notes?: string | null;
  updated_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  origin_scope?: 'APC_FINANCIADO' | 'PRODUCCION_SIN_APC' | string | null;
  issue_category?: string | null;
  detected_afid?: string | null;
  scopus_author_id?: string | null;
  literal_affiliation_evidence?: string | null;
}

interface JournalAuditMeta {
  officialTitle?: string | null;
  publisher?: string | null;
  issns?: string[];
  sourceId?: string | null;
  scopusSourceUrl?: string | null;
  status?: string | null;
  discontinuedDateLabel?: string | null;
  latestScopusDocDate?: string | null;
  coverageStartYear?: number | null;
  coverageEndYear?: number | null;
  citeScoreCurrent?: string | null;
  citeScoreTracker?: string | null;
  citeScoreTrackerYear?: number | null;
  statusReason?: string | null;
  hijackAlert?: string | null;
}

interface AfidAuditMeta {
  authorCurrentProfileAffiliation?: string | null;
  issueType?: string | null;
  scopusAuthorId?: string | null;
  [key: string]: unknown;
}

interface WatchlistTrackingMeta {
  trackingStatus?: string | null;
  reportedDoi?: string | null;
  notes?: string | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
  reminderCount?: number | null;
  lastReminderAt?: string | null;
  lastReminderBy?: string | null;
}

interface ApcPayload {
  scopus_journal_audit?: JournalAuditMeta | null;
  scopus_afid_audit?: AfidAuditMeta | null;
  scopus_author_id?: string | null;
  watchlist_tracking?: WatchlistTrackingMeta | null;
  [key: string]: unknown;
}

interface ApcRow {
  id: string;
  year?: number | null;
  researcher_id?: string | null;
  manuscript_id?: string | null;
  investigador: string;
  cedula?: string | null;
  facultad?: string | null;
  articulo: string;
  revista?: string | null;
  issn?: string | null;
  cuartil?: string | null;
  valor_pagado_pesos?: number | null;
  es_proyectado?: boolean | null;
  estado_final?: string | null;
  estado_solicitud?: string | null;
  fecha_pago?: string | null;
  fecha_autorizacion?: string | null;
  en_scopus?: boolean | null;
  en_scopus_afid_unisimon?: boolean | null;
  scopus_eid?: string | null;
  scopus_doi?: string | null;
  scopus_cited_by?: number | null;
  payload?: ApcPayload | null;
}

interface TranslationOrderRow {
  id: string;
  assignment_number?: string | null;
  year?: number | null;
  researcher_id?: string | null;
  faculty_id?: string | null;
  requested_by_staff_id?: string | null;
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
  service?: string | null;
  status?: string | null;
  word_count?: number | null;
  fee_usd?: number | null;
  fee_cop_estimado?: number | null;
  charged_to_deposit?: boolean | null;
  confirmed_on?: string | null;
  delivered_on?: string | null;
  turnaround_days?: number | null;
  inquiry_number?: string | null;
  notes?: string | null;
  payload?: TranslationOrderPayload | null;
  updated_at?: string | null;
}

interface ScopusPubRow extends ScopusAuthorPubLike {
  issn?: string | null;
  e_issn?: string | null;
  cover_date?: string | null;
  subtype?: string | null;
  subtype_description?: string | null;
  open_access?: boolean | null;
  creator?: string | null;
  authors_summary?: string | null;
  unisimon_author_ids?: string[] | null;
  unisimon_author_names?: string[] | null;
  campuses?: string[] | null;
  faculty_name?: string | null;
  has_apc_support?: boolean | null;
  apc_payment_id?: string | null;
  apc_paid_cop?: number | null;
  has_enago_support?: boolean | null;
}

type ScopusCoverageStatus =
  | 'VIGENTE_SCOPUS'
  | 'DESCONTINUADA_SCOPUS'
  | 'NO_INDEXADA_SCOPUS';

interface ScopusSourceCoverageAuditRow {
  source_key: string;
  source_id: string | null;
  official_title: string;
  publisher: string | null;
  issns: string[] | null;
  aggregation_type: string | null;
  status: ScopusCoverageStatus;
  coverage_start_year: number | null;
  coverage_end_year: number | null;
  max_citescore_year: number | null;
  discontinued_date_label: string | null;
  status_reason: string | null;
  hijack_alert: string | null;
}

interface HistoricalDiscontinuedSummary {
  totalHistoricalDocs: number;
  discontinuedDocs: number;
  discontinuedPct: number;
  totalArReDocs: number;
  discontinuedArReDocs: number;
  discontinuedArRePct: number;
  discontinuedJournalsCount: number;
  totalCitations: number;
  discontinuedCitations: number;
  activeAvgCitations: number;
  discontinuedAvgCitations: number;
  preCutoffApcCount: number;
  preCutoffApcCOP: number;
  pct2016_2020: number;
  pct2021_2026: number;
  peak2018Pct: number;
  pct2026: number;
}

interface HistoricalDiscontinuedYearRow {
  year: number;
  totalDocs: number;
  discontinuedDocs: number;
  totalArRe: number;
  discontinuedArRe: number;
  pctArRe: number;
  discontinuedCitations: number;
}

interface HistoricalDiscontinuedFacultyRow {
  faculty: string;
  totalDocs: number;
  discontinuedDocs: number;
  totalArRe: number;
  discontinuedArRe: number;
  pctArRe: number;
  citations: number;
  apcCount: number;
  apcCOP: number;
}

interface HistoricalDiscontinuedJournalRow {
  sourceKey: string;
  sourceId: string | null;
  officialTitle: string;
  publisher: string | null;
  issns: string[];
  discontinuedDateLabel: string | null;
  statusReason: string | null;
  docsCount: number;
  arReCount: number;
  citations: number;
  apcCount: number;
  apcCOP: number;
  minYear: number;
  maxYear: number;
  years: number[];
  faculties: string[];
}

interface HistoricalDiscontinuedArticleRow {
  eid: string;
  doi: string | null;
  year: number;
  subtype: string;
  subtypeLabel: string;
  title: string;
  authors: string;
  faculty: string;
  campuses: string[];
  journal: string;
  officialJournalTitle: string;
  issn: string | null;
  sourceKey: string;
  discontinuedDateLabel: string | null;
  statusReason: string | null;
  citations: number;
  quartile: string | null;
  hasApc: boolean;
  apcCop: number;
}

interface HistoricalDiscontinuedPayload {
  summary: HistoricalDiscontinuedSummary;
  yearlyTrend: HistoricalDiscontinuedYearRow[];
  byFaculty: HistoricalDiscontinuedFacultyRow[];
  journals: HistoricalDiscontinuedJournalRow[];
  articles: HistoricalDiscontinuedArticleRow[];
}

interface ResearcherRow {
  id: string;
  doc_id?: string | null;
  doc_id_alt?: string | null;
  name: string;
  legal_name?: string | null;
  email?: string | null;
  faculty?: string | null;
  program?: string | null;
  campus?: string | null;
  orcid?: string | null;
  scopus_author_id?: string | null;
  scopus_author_ids?: string[] | null;
}

interface StaffRow {
  id: string;
  canonical_name: string;
  short_name?: string | null;
  email: string;
}

interface PostRequestBody {
  action?: string;
  id?: string;
  recovery_status?: string;
  elsevier_ticket_code?: string | null;
  notes?: string | null;
  trackingStatus?: string;
  reportedDoi?: string | null;
  orderId?: string;
  scopusEid?: string;
  scopeOverride?: string | null;
  orderIds?: unknown[];
  kind?: 'apc' | 'traduccion' | string;
  recordId?: string;
  maxBatches?: number;
}

interface ScheduledVigiaRunRow {
  id: string;
  job_name: string;
  execution_id: string;
  trigger_source: string;
  status: string;
  started_at: string;
  finished_at?: string | null;
  duration_ms?: number | null;
  summary?: Record<string, unknown> | null;
  error_message?: string | null;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function isExcludedApc(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toUpperCase().trim();
  return (
    s.includes('NO AVALAD') ||
    s.includes('NO APROBAD') ||
    s.includes('ANULAD') ||
    s.includes('NO PROCEDER') ||
    s === 'DEVUELTA' ||
    s === 'REVISAR'
  );
}

function cleanDoiValue(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = String(raw)
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .trim();
  return cleaned || null;
}

function cleanAuthorLabel(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/\by\s+equipo\b|\bequipo\b/gi, '')
    .split(/[,;/|]/)[0]
    .replace(/\s+/g, ' ')
    .trim();
}

const SUBTYPE_LABELS_ES: Record<string, string> = {
  ar: 'Artículo',
  re: 'Revisión',
  cp: 'Ponencia',
  ch: 'Capítulo de libro',
  bk: 'Libro',
  le: 'Carta',
  ed: 'Editorial',
  no: 'Nota',
  er: 'Fe de erratas',
  sh: 'Encuesta corta',
  dp: 'Artículo de datos',
};

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function cleanIssn8(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = String(raw).toUpperCase().replace(/[^0-9X]/g, '');
  if (!cleaned || /^0+$/.test(cleaned)) return null;
  if (cleaned.length === 8) return cleaned;
  if (cleaned.length === 7) return `0${cleaned}`;
  return null;
}

function extractNormalizedIssns(raw?: string | null): string[] {
  if (!raw) return [];
  const trimmed = String(raw).trim();
  if (!trimmed) return [];
  const direct = cleanIssn8(trimmed);
  if (direct) return [direct];
  const out = new Set<string>();
  const matches =
    trimmed
      .toUpperCase()
      .replace(/\s*-\s*/g, '-')
      .match(/\b\d{3,4}-?\d{3}[\dX]\b|\b\d{6,7}[\dX]\b/g) || [];
  for (const m of matches) {
    const c = cleanIssn8(m);
    if (c) out.add(c);
  }
  for (const part of trimmed.split(/[,;|/\s[\]"']+/)) {
    const c = cleanIssn8(part);
    if (c) out.add(c);
  }
  return Array.from(out);
}

function extractAuditIssnArray(issns?: string[] | null): string[] {
  if (!Array.isArray(issns)) return [];
  const out = new Set<string>();
  for (const raw of issns) {
    for (const code of extractNormalizedIssns(raw)) {
      out.add(code);
    }
  }
  return Array.from(out);
}

function computeMonthsElapsed(
  deliveredOn?: string | null,
  confirmedOn?: string | null,
  year?: number | null,
  nowMs = Date.now()
): number {
  const refStr = deliveredOn || confirmedOn || (year ? `${year}-06-30` : null);
  if (!refStr) return 0;
  const refMs = new Date(refStr).getTime();
  if (Number.isNaN(refMs)) return 0;
  const diffDays = (nowMs - refMs) / 86_400_000;
  return Math.max(0, Math.floor(diffDays / 30.4375));
}

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (!caller.active) {
      return NextResponse.json({ error: 'Cuenta inactiva' }, { status: 403 });
    }
    const isLibraryDirector = isLibraryScopusDirectorRole(caller.role);
    const isTwoTabZeroPrice = isZeroPriceTwoTabAuditor(caller.role);
    const canSeePrices = canViewProfessorFinancialInvestment(caller.role);

    if (!READ_ROLES.has(caller.role)) {
      return NextResponse.json(
        { error: 'Acceso restringido a Dirección y Coordinación de Publicaciones.' },
        { status: 403 }
      );
    }

    const admin = getRelationalAdminClient();
    const forceRefresh = new URL(req.url).searchParams.get('refresh') === '1';

    const cachedData = await getOrComputeServerCache(
      'auditoria-retorno-v5',
      'ALL-v5',
      async () => {
        const [
          dossiersAll,
          recoveriesAll,
          apcAll,
          translationOrdersAll,
          scopusPubsAll,
          researchersAll,
          staffRows,
          coverageAuditRows,
          lastVigiaRun,
        ] = await Promise.all([
          fetchAllPgRows<DossierRow>(
            admin,
            'manuscript_dossiers',
            'id, article_code, year, origin_kind, researcher_id, doc_id, author_name, faculty_name, campus, assigned_staff_id, title, journal_name, quartile, apc_cost_cop, translation_cost_usd, has_similarity, has_translation, has_apc, in_scopus, has_unisimon_afid, scopus_eid, scopus_doi, scopus_citations, pipeline_stage'
          ),
          fetchAllPgRows<RecoveryRow>(
            admin,
            'scopus_afid_recoveries',
            '*',
            { column: 'year', ascending: false }
          ),
          fetchAllPgRows<ApcRow>(
            admin,
            'apc_payments',
            'id, year, researcher_id, manuscript_id, investigador, cedula, facultad, articulo, revista, issn, cuartil, valor_pagado_pesos, es_proyectado, estado_final, estado_solicitud, fecha_pago, fecha_autorizacion, en_scopus, en_scopus_afid_unisimon, scopus_eid, scopus_doi, scopus_cited_by, payload'
          ),
          fetchAllPgRows<TranslationOrderRow>(
            admin,
            'translation_orders',
            'id, assignment_number, year, researcher_id, faculty_id, requested_by_staff_id, manuscript_id, requested_by, researcher_team, investigador_estandarizado, cedula, researcher_email, facultad, manuscript_title, journal, quartile, service, status, word_count, fee_usd, fee_cop_estimado, charged_to_deposit, confirmed_on, delivered_on, turnaround_days, inquiry_number, notes, payload, updated_at'
          ),
          fetchAllPgRows<ScopusPubRow>(
            admin,
            'scopus_institutional_publications',
            'eid, doi, title, journal_name, issn, e_issn, cover_date, pub_year, subtype, subtype_description, cited_by_count, open_access, creator, authors_summary, unisimon_author_ids, unisimon_author_names, campuses, faculty_name, scimago_quartile, has_apc_support, apc_payment_id, apc_paid_cop, has_enago_support, auth_keywords, abstract_text'
          ),
          fetchAllPgRows<ResearcherRow>(
            admin,
            'researchers',
            'id, doc_id, doc_id_alt, name, legal_name, email, faculty, program, campus, orcid, scopus_author_id, scopus_author_ids'
          ),
          fetchAllPgRows<StaffRow>(
            admin,
            'editorial_staff',
            'id, canonical_name, short_name, email'
          ),
          (async (): Promise<ScopusSourceCoverageAuditRow[]> => {
            try {
              const { data, error } = await admin
                .from('scopus_source_coverage_audit')
                .select('*');
              if (error || !Array.isArray(data)) return [];
              return data as ScopusSourceCoverageAuditRow[];
            } catch {
              return [];
            }
          })(),
          (async (): Promise<ScheduledVigiaRunRow | null> => {
            try {
              const { data, error } = await admin
                .from('scheduled_job_runs')
                .select(
                  'id, job_name, execution_id, trigger_source, status, started_at, finished_at, duration_ms, summary, error_message'
                )
                .eq('job_name', 'vigia-retorno-semanal')
                .order('started_at', { ascending: false })
                .limit(1)
                .maybeSingle();
              if (error || !data) return null;
              return data as ScheduledVigiaRunRow;
            } catch {
              return null;
            }
          })(),
        ]);

        const nowMs = Date.now();
        const staffMap = new Map<string, StaffRow>();
        for (const s of staffRows) {
          staffMap.set(s.id, s);
        }

        const dossierById = new Map<string, DossierRow>();
        for (const d of dossiersAll) {
          dossierById.set(d.id, d);
        }

        const apcById = new Map<string, ApcRow>();
        const journalAuditByIssn = new Map<string, JournalAuditMeta>();
        const journalAuditByTitle = new Map<string, JournalAuditMeta>();
        for (const row of apcAll) {
          apcById.set(row.id, row);
          const ja = row?.payload?.scopus_journal_audit;
          if (!ja) continue;
          for (const ii of Array.isArray(ja.issns) ? ja.issns : []) {
            const clean = String(ii).replace(/[^0-9Xx]/g, '').toUpperCase();
            if (clean) journalAuditByIssn.set(clean, ja);
            const padded = cleanIssn8(ii);
            if (padded && !journalAuditByIssn.has(padded)) {
              journalAuditByIssn.set(padded, ja);
            }
          }
          const rawTitleKey = String(row.revista || '').trim().toLowerCase();
          if (rawTitleKey) journalAuditByTitle.set(rawTitleKey, ja);
          const offTitleKey = String(ja.officialTitle || '').trim().toLowerCase();
          if (offTitleKey) journalAuditByTitle.set(offTitleKey, ja);
        }

        // Mapas de cobertura Scopus oficial (scopus_source_coverage_audit)
        const discAuditByIssn = new Map<string, ScopusSourceCoverageAuditRow>();
        const discAuditByNormTitle = new Map<string, ScopusSourceCoverageAuditRow>();
        for (const auditRow of coverageAuditRows) {
          const cleanCodes = extractAuditIssnArray(auditRow.issns);
          const synthesizedJa: JournalAuditMeta = {
            officialTitle: auditRow.official_title,
            publisher: auditRow.publisher,
            issns: cleanCodes.map((c) => `${c.slice(0, 4)}-${c.slice(4)}`),
            sourceId: auditRow.source_id,
            scopusSourceUrl: auditRow.source_id
              ? `https://www.scopus.com/sourceid/${auditRow.source_id}`
              : null,
            status: auditRow.status,
            discontinuedDateLabel: auditRow.discontinued_date_label,
            latestScopusDocDate: null,
            coverageStartYear: auditRow.coverage_start_year,
            coverageEndYear: auditRow.coverage_end_year,
            citeScoreCurrent: null,
            citeScoreTracker: null,
            citeScoreTrackerYear: auditRow.max_citescore_year,
            statusReason: auditRow.status_reason,
            hijackAlert: auditRow.hijack_alert,
          };

          for (const code of cleanCodes) {
            if (!journalAuditByIssn.has(code)) {
              journalAuditByIssn.set(code, synthesizedJa);
            }
            if (
              auditRow.status === 'DESCONTINUADA_SCOPUS' &&
              !discAuditByIssn.has(code)
            ) {
              discAuditByIssn.set(code, auditRow);
            }
          }

          const lowerOff = String(auditRow.official_title || '').trim().toLowerCase();
          if (lowerOff && !journalAuditByTitle.has(lowerOff)) {
            journalAuditByTitle.set(lowerOff, synthesizedJa);
          }
          const normOff = normalizeAsciiText(auditRow.official_title);
          if (normOff && !journalAuditByTitle.has(normOff)) {
            journalAuditByTitle.set(normOff, synthesizedJa);
          }
          if (
            auditRow.status === 'DESCONTINUADA_SCOPUS' &&
            normOff.length >= 3 &&
            !discAuditByNormTitle.has(normOff)
          ) {
            discAuditByNormTitle.set(normOff, auditRow);
          }
        }

        // Índices rápidos de investigadores Unisimón
        const resById = new Map<string, ResearcherRow>();
        const resByCedula = new Map<string, ResearcherRow>();
        const resByEmail = new Map<string, ResearcherRow>();
        const resByName = new Map<string, ResearcherRow>();
        for (const r of researchersAll) {
          resById.set(r.id, r);
          const c1 = cleanDigits(r.doc_id);
          const c2 = cleanDigits(r.doc_id_alt);
          if (c1) resByCedula.set(c1, r);
          if (c2) resByCedula.set(c2, r);
          if (r.email) resByEmail.set(normKey(r.email), r);
          if (r.name) resByName.set(normKey(r.name), r);
          if (r.legal_name) resByName.set(normKey(r.legal_name), r);
        }

        const resolveResearcher = (params: {
          researcherId?: string | null;
          cedula?: string | null;
          email?: string | null;
          name?: string | null;
          altName?: string | null;
        }): ResearcherRow | null => {
          if (params.researcherId && resById.has(params.researcherId)) {
            return resById.get(params.researcherId) ?? null;
          }
          const c = cleanDigits(params.cedula);
          if (c && resByCedula.has(c)) return resByCedula.get(c) ?? null;
          if (params.email && resByEmail.has(normKey(params.email))) {
            return resByEmail.get(normKey(params.email)) ?? null;
          }
          const n1 = cleanAuthorLabel(params.name);
          if (n1 && resByName.has(normKey(n1))) return resByName.get(normKey(n1)) ?? null;
          const n2 = cleanAuthorLabel(params.altName);
          if (n2 && resByName.has(normKey(n2))) return resByName.get(normKey(n2)) ?? null;
          return null;
        };

        // Índices rápidos del catálogo institucional Scopus
        const scopusPubByEid = new Map<string, ScopusPubRow>();
        const scopusPubByDoi = new Map<string, ScopusPubRow>();
        const pubsByAuId = new Map<string, ScopusAuthorPubLike[]>();
        const pubsByAuthorName = new Map<string, ScopusAuthorPubLike[]>();

        for (const pub of scopusPubsAll) {
          if (!pub?.eid) continue;
          scopusPubByEid.set(pub.eid, pub);
          const dClean = cleanDoiValue(pub.doi)?.toLowerCase();
          if (dClean) scopusPubByDoi.set(dClean, pub);

          const auIds: string[] = Array.isArray(pub.unisimon_author_ids)
            ? pub.unisimon_author_ids
            : [];
          for (const rawAuId of auIds) {
            const cleanAu = cleanDigits(rawAuId);
            if (!cleanAu) continue;
            if (!pubsByAuId.has(cleanAu)) pubsByAuId.set(cleanAu, []);
            pubsByAuId.get(cleanAu)!.push(pub);
          }

          const auNames: string[] = Array.isArray(pub.unisimon_author_names)
            ? pub.unisimon_author_names
            : [];
          for (const rawNm of auNames) {
            const k = normKey(rawNm);
            if (!k) continue;
            if (!pubsByAuthorName.has(k)) pubsByAuthorName.set(k, []);
            pubsByAuthorName.get(k)!.push(pub);
          }
        }

        // 1. Casos de Recuperación AF-ID (APC Financiado + Producción General sin APC)
        const defaultCoordProyectosEmail =
          PUBLICACIONES_TEAM_MASTER.find(
            (m) => m.active && m.appRole === 'coord_proyectos'
          )?.email || '';
        const afidRecoveries = recoveriesAll
          .map((r) => {
            const st = r.assigned_staff_id ? staffMap.get(r.assigned_staff_id) : null;
            const linkedApc = r.apc_payment_id ? apcById.get(r.apc_payment_id) : null;
            const afidAudit = linkedApc?.payload?.scopus_afid_audit || null;
            const originScope =
              r.origin_scope === 'PRODUCCION_SIN_APC'
                ? 'PRODUCCION_SIN_APC'
                : 'APC_FINANCIADO';
            const cleanDoi = String(r.scopus_doi || '')
              .replace(/^https?:\/\/doi\.org\//i, '')
              .trim()
              .toLowerCase();
            const profAff = String(afidAudit?.authorCurrentProfileAffiliation || '');
            const profileHealth = !profAff
              ? 'UNISIMON_OK'
              : profAff.includes('60106970') || profAff.includes('60112687')
                ? 'UNISIMON_OK'
                : profAff.includes('60026438')
                  ? 'USB_CARACAS'
                  : 'OTRA_EXTERNA';
            const issueCategory =
              r.issue_category === 'HOMONIMIA_USB_VENEZUELA' ||
              afidAudit?.issueType === 'HOMONIMIA_USB_VENEZUELA' ||
              r.detected_afid === '60026438'
                ? 'HOMONIMIA_USB_VENEZUELA'
                : 'AFID_TEMPORAL';
            const literalEvidence =
              r.literal_affiliation_evidence ||
              afidAudit?.articleRawAffiliationText ||
              null;
            const resolvedAuId =
              afidAudit?.scopusAuthorId ||
              linkedApc?.payload?.scopus_author_id ||
              r.scopus_author_id ||
              null;
            const effectiveAfidAudit = afidAudit || {
              issueType: issueCategory,
              articleIndexedAffiliation:
                issueCategory === 'HOMONIMIA_USB_VENEZUELA'
                  ? 'Universidad Simón Bolívar, Caracas (Venezuela) [AF-ID 60026438]'
                  : 'Variante institucional en Colombia sin enlace a AF-ID oficial',
              articleRawAffiliationText: literalEvidence,
              authorCurrentProfileAffiliation: null,
              scopusAuthorId: resolvedAuId,
            };
            const canonFac = r.faculty_name
              ? normalizeUnisimonFaculty(r.faculty_name, '', { fallback: r.faculty_name })
              : 'Sin facultad asignada';

            return {
              ...r,
              origin_scope: originScope,
              literal_affiliation_evidence: literalEvidence,
              detected_afid:
                r.detected_afid ||
                (issueCategory === 'HOMONIMIA_USB_VENEZUELA' ? '60026438' : null),
              faculty_name: canonFac,
              paid_cop: Number(r.paid_cop || 0),
              citations: Number(r.citations || 0),
              assigned_staff_name:
                st?.short_name || st?.canonical_name || 'Coordinación APC',
              assigned_staff_email:
                st?.email || defaultCoordProyectosEmail,
              scopus_author_id: resolvedAuId,
              scopus_afid_audit: effectiveAfidAudit,
              isMdpi: cleanDoi.startsWith('10.3390/'),
              profileHealth,
              issueCategory,
            };
          })
          .sort(
            (a, b) =>
              b.year - a.year ||
              b.paid_cop - a.paid_cop ||
              b.citations - a.citations
          );

        // 2. Portafolio APC ejecutado, Watchlist y Resumen de Revistas
        const validApc = apcAll.filter(
          (p) => !isExcludedApc(p.estado_final) && !isExcludedApc(p.estado_solicitud)
        );
        const executedApc = validApc.filter((p) => !p.es_proyectado);

        const executedApcByManuscriptId = new Map<string, ApcRow>();
        const executedApcByEid = new Map<string, ApcRow>();
        const executedApcByResId = new Map<string, ApcRow[]>();
        const executedApcByNormTitle = new Map<string, ApcRow>();

        for (const p of executedApc) {
          if (p.manuscript_id) executedApcByManuscriptId.set(p.manuscript_id, p);
          if (p.scopus_eid) executedApcByEid.set(p.scopus_eid, p);
          const tKey = normalizeAsciiText(p.articulo);
          if (tKey && tKey.length >= 12) executedApcByNormTitle.set(tKey, p);
          const rMatch = resolveResearcher({
            researcherId: p.researcher_id,
            cedula: p.cedula,
            name: p.investigador,
          });
          if (rMatch?.id) {
            if (!executedApcByResId.has(rMatch.id)) executedApcByResId.set(rMatch.id, []);
            executedApcByResId.get(rMatch.id)!.push(p);
          }
        }

        const apcWatchlist = executedApc
          .filter((p) => !p.en_scopus)
          .map((p) => {
            let ja: JournalAuditMeta | null = p?.payload?.scopus_journal_audit || null;
            if (!ja) {
              for (const ii of extractNormalizedIssns(p.issn)) {
                if (journalAuditByIssn.has(ii)) {
                  ja = journalAuditByIssn.get(ii) ?? null;
                  break;
                }
              }
              if (!ja && p.revista) {
                ja =
                  journalAuditByTitle.get(String(p.revista).trim().toLowerCase()) ||
                  journalAuditByTitle.get(normalizeAsciiText(p.revista)) ||
                  null;
              }
            }
            const payYear = Number(p.year || 0);
            const rawPayDate = p.fecha_pago || p.fecha_autorizacion || null;
            const effectivePayDate = String(rawPayDate || `${payYear}-12-31`).slice(0, 10);
            const cutoffDate =
              ja?.latestScopusDocDate ||
              (ja?.coverageEndYear ? `${ja.coverageEndYear}-12-31` : null);
            const paidAfterCutoff = Boolean(
              ja?.status === 'DESCONTINUADA_SCOPUS' &&
                cutoffDate &&
                effectivePayDate > cutoffDate
            );
            const isF1000 = /f1000/i.test(String(ja?.officialTitle || p.revista || ''));
            let forensicBucket = 'NO_SCOPUS_O_LIBRO';
            if (ja?.status === 'VIGENTE_SCOPUS') {
              if (ja.hijackAlert) forensicBucket = 'ALERTA_CLONACION';
              else if (isF1000) forensicBucket = 'OPEN_PEER_REVIEW';
              else if (payYear >= 2025) forensicBucket = 'TRANSITO_RECIENTE';
              else forensicBucket = 'REZAGADO_VIGENTE';
            } else if (ja?.status === 'DESCONTINUADA_SCOPUS') {
              forensicBucket = paidAfterCutoff
                ? 'DESCONTINUADA_TRAS_CORTE'
                : 'DESCONTINUADA_ANTES_CORTE';
            }

            const wt = p?.payload?.watchlist_tracking || null;
            const canonFac = p.facultad
              ? normalizeUnisimonFaculty(p.facultad, '', { fallback: p.facultad })
              : 'Sin facultad asignada';

            return {
              id: p.id,
              year: payYear,
              authorName: p.investigador,
              cedula: p.cedula ?? null,
              faculty: canonFac,
              title: p.articulo,
              journal: p.revista ?? null,
              issn: p.issn ?? null,
              quartile: p.cuartil || 'S/C',
              paidCOP: Number(p.valor_pagado_pesos || 0),
              paidDate: rawPayDate,
              cutoffDate,
              paidAfterCutoff,
              forensicBucket,
              status: p.estado_final || 'PAGADA',
              journalAudit: ja,
              tracking: {
                trackingStatus: String(wt?.trackingStatus || 'PENDIENTE_REVISION'),
                reportedDoi: wt?.reportedDoi ? String(wt.reportedDoi) : null,
                notes: wt?.notes ? String(wt.notes) : null,
                updatedBy: wt?.updatedBy ? String(wt.updatedBy) : null,
                updatedAt: wt?.updatedAt ? String(wt.updatedAt) : null,
                reminderCount: Math.max(0, Number(wt?.reminderCount || 0)),
                lastReminderAt: wt?.lastReminderAt ? String(wt.lastReminderAt) : null,
              },
              reminderCount: Math.max(0, Number(wt?.reminderCount || 0)),
              lastReminderAt: wt?.lastReminderAt ? String(wt.lastReminderAt) : null,
              dimensionsAudit:
                (p?.payload?.dimensions_audit as DimensionsAuditMatch | undefined) ||
                null,
            };
          })
          .sort((a, b) => (b.year || 0) - (a.year || 0) || b.paidCOP - a.paidCOP);

        const journalGroupMap = new Map<
          string,
          {
            key: string;
            officialTitle: string;
            publisher: string | null;
            issns: string[];
            sourceId: string | null;
            scopusSourceUrl: string | null;
            status: string;
            discontinuedDateLabel: string | null;
            latestScopusDocDate: string | null;
            coverageStartYear: number | null;
            coverageEndYear: number | null;
            citeScoreCurrent: string | null;
            citeScoreTracker: string | null;
            citeScoreTrackerYear: number | null;
            statusReason: string | null;
            hijackAlert: string | null;
            articlesCount: number;
            paidAfterCutoffCount: number;
            paidBeforeCutoffCount: number;
            totalCOP: number;
            years: number[];
            faculties: string[];
            forensicBuckets: string[];
          }
        >();

        for (const item of apcWatchlist) {
          const ja = item.journalAudit;
          const gKey =
            ja?.sourceId ||
            ja?.officialTitle ||
            String(item.journal || 'Sin revista').trim();
          const st = ja?.status || 'SIN_VERIFICAR';
          if (!journalGroupMap.has(gKey)) {
            journalGroupMap.set(gKey, {
              key: gKey,
              officialTitle: ja?.officialTitle || item.journal || 'Sin revista',
              publisher: ja?.publisher || null,
              issns:
                Array.isArray(ja?.issns) && ja.issns.length > 0
                  ? ja.issns
                  : extractNormalizedIssns(item.issn).map(
                      (x) => `${x.slice(0, 4)}-${x.slice(4)}`
                    ),
              sourceId: ja?.sourceId || null,
              scopusSourceUrl: ja?.scopusSourceUrl || null,
              status: st,
              discontinuedDateLabel: ja?.discontinuedDateLabel || null,
              latestScopusDocDate: ja?.latestScopusDocDate || null,
              coverageStartYear: ja?.coverageStartYear ?? null,
              coverageEndYear: ja?.coverageEndYear ?? null,
              citeScoreCurrent: ja?.citeScoreCurrent || null,
              citeScoreTracker: ja?.citeScoreTracker || null,
              citeScoreTrackerYear: ja?.citeScoreTrackerYear ?? null,
              statusReason: ja?.statusReason || null,
              hijackAlert: ja?.hijackAlert || null,
              articlesCount: 0,
              paidAfterCutoffCount: 0,
              paidBeforeCutoffCount: 0,
              totalCOP: 0,
              years: [],
              faculties: [],
              forensicBuckets: [],
            });
          }
          const grp = journalGroupMap.get(gKey)!;
          grp.articlesCount += 1;
          if (st === 'DESCONTINUADA_SCOPUS') {
            if (item.paidAfterCutoff) grp.paidAfterCutoffCount += 1;
            else grp.paidBeforeCutoffCount += 1;
          }
          grp.totalCOP += item.paidCOP;
          if (item.year && !grp.years.includes(Number(item.year))) {
            grp.years.push(Number(item.year));
            grp.years.sort((a, b) => a - b);
          }
          if (item.faculty && !grp.faculties.includes(item.faculty)) {
            grp.faculties.push(item.faculty);
          }
          if (item.forensicBucket && !grp.forensicBuckets.includes(item.forensicBucket)) {
            grp.forensicBuckets.push(item.forensicBucket);
          }
        }

        const apcJournalSummary = Array.from(journalGroupMap.values()).sort((a, b) => {
          if (a.status !== b.status) {
            const order: Record<string, number> = {
              DESCONTINUADA_SCOPUS: 1,
              VIGENTE_SCOPUS: 2,
              NO_INDEXADA_SCOPUS: 3,
              CAPITULO_LIBRO: 4,
              SIN_VERIFICAR: 5,
            };
            return (order[a.status] || 9) - (order[b.status] || 9);
          }
          if (a.status === 'DESCONTINUADA_SCOPUS') {
            return String(b.latestScopusDocDate || '').localeCompare(
              String(a.latestScopusDocDate || '')
            );
          }
          return b.totalCOP - a.totalCOP;
        });

        // 3. Conciliación Bilingüe de Traducciones ENAGO
        const activeTranslationOrders = translationOrdersAll.filter(
          (o) => String(o.status || '').trim() !== 'Cancelado'
        );

        const collectAuthorScopusPubs = (
          order: TranslationOrderRow,
          matchedRes: ResearcherRow | null
        ): ScopusAuthorPubLike[] => {
          const minYr = Number(order.year || 2021);
          const byEid = new Map<string, ScopusAuthorPubLike>();

          const auIds = new Set<string>();
          const pAu = cleanDigits(order?.payload?.scopus_author_id);
          if (pAu) auIds.add(pAu);
          const rAu = cleanDigits(matchedRes?.scopus_author_id);
          if (rAu) auIds.add(rAu);
          for (const extraAu of Array.isArray(matchedRes?.scopus_author_ids)
            ? matchedRes.scopus_author_ids
            : []) {
            const c = cleanDigits(extraAu);
            if (c) auIds.add(c);
          }

          for (const auId of auIds) {
            for (const pub of pubsByAuId.get(auId) || []) {
              if (Number(pub.pub_year || 0) >= minYr) {
                byEid.set(pub.eid, pub);
              }
            }
          }

          const nameKeys = new Set<string>();
          if (matchedRes?.name) nameKeys.add(normKey(matchedRes.name));
          if (matchedRes?.legal_name) nameKeys.add(normKey(matchedRes.legal_name));
          const stdName = cleanAuthorLabel(order.investigador_estandarizado);
          if (stdName) nameKeys.add(normKey(stdName));
          const teamName = cleanAuthorLabel(order.researcher_team);
          if (teamName) nameKeys.add(normKey(teamName));

          for (const nk of nameKeys) {
            if (!nk) continue;
            for (const pub of pubsByAuthorName.get(nk) || []) {
              if (Number(pub.pub_year || 0) >= minYr) {
                byEid.set(pub.eid, pub);
              }
            }
          }

          return Array.from(byEid.values());
        };

        const doubleInvestedExpedientes = new Map<
          string,
          { year: number; apcCOP: number; transCOP: number }
        >();
        for (const d of dossiersAll) {
          if (d.has_translation && d.has_apc) {
            const linkedApc = executedApcByManuscriptId.get(d.id);
            const expYear = Number(d.year || linkedApc?.year || 0);
            doubleInvestedExpedientes.set(`dossier:${d.id}`, {
              year: expYear,
              apcCOP: Number(d.apc_cost_cop || 0),
              transCOP: Math.round(Number(d.translation_cost_usd || 0) * 3950),
            });
          }
        }

        const translationAuditItems = activeTranslationOrders.map((o) => {
          const basePayload: TranslationOrderPayload =
            o.payload && typeof o.payload === 'object' ? o.payload : {};
          const auditRec =
            basePayload.audit_reconciliation &&
            typeof basePayload.audit_reconciliation === 'object'
              ? basePayload.audit_reconciliation
              : null;
          const aiSugRaw =
            basePayload.ai_scopus_suggestion &&
            typeof basePayload.ai_scopus_suggestion === 'object'
              ? basePayload.ai_scopus_suggestion
              : null;

          const matchedRes = resolveResearcher({
            researcherId: o.researcher_id,
            cedula: o.cedula || basePayload.cedula || basePayload.docente_id,
            email: o.researcher_email,
            name: o.investigador_estandarizado,
            altName: o.researcher_team,
          });

          const authorName =
            o.investigador_estandarizado ||
            matchedRes?.name ||
            cleanAuthorLabel(o.researcher_team) ||
            o.requested_by ||
            'Sin investigador nominal';

          const cedula =
            cleanDigits(o.cedula || basePayload.cedula || basePayload.docente_id) ||
            matchedRes?.doc_id ||
            null;

          const rawFac = o.facultad || basePayload.facultad || matchedRes?.faculty || '';
          const faculty = rawFac
            ? normalizeUnisimonFaculty(rawFac, matchedRes?.program || '', {
                fallback: rawFac,
              })
            : 'Sin facultad asignada';

          const year =
            Number(o.year) ||
            (o.confirmed_on ? parseInt(String(o.confirmed_on).slice(0, 4), 10) : 2021) ||
            2021;
          const feeUSD = Number(o.fee_usd || 0);
          const feeCOP =
            Number(o.fee_cop_estimado) || Math.round(feeUSD * 3950);
          const monthsElapsed = computeMonthsElapsed(
            o.delivered_on,
            o.confirmed_on,
            year,
            nowMs
          );

          const scope: TranslationAuditScope = classifyTranslationScope(o);
          const unlinked = Boolean(auditRec?.unlinked);
          const linkedDossier = o.manuscript_id ? dossierById.get(o.manuscript_id) : null;
          const reportedDoi = cleanDoiValue(auditRec?.reportedDoi);

          // Determinar vínculo confirmado en Scopus (si existe y no fue desvinculado)
          let confirmedScopus: ConfirmedScopusMeta | null = null;

          if (
            auditRec?.status === 'CONCILIADO_SCOPUS' &&
            (auditRec?.scopusEid || auditRec?.confirmedScopus?.eid)
          ) {
            const targetEid = String(
              auditRec.scopusEid || auditRec.confirmedScopus?.eid
            );
            const livePub = scopusPubByEid.get(targetEid);
            if (livePub) {
              confirmedScopus = {
                eid: livePub.eid,
                doi: livePub.doi || null,
                title: livePub.title,
                journal: livePub.journal_name || 'Revista Scopus',
                year: Number(livePub.pub_year || year),
                quartile: livePub.scimago_quartile || 'S/C',
                citations: Number(livePub.cited_by_count || 0),
              };
            } else if (auditRec.confirmedScopus) {
              confirmedScopus = {
                eid: String(auditRec.confirmedScopus.eid),
                doi: auditRec.confirmedScopus.doi || null,
                title: String(auditRec.confirmedScopus.title || o.manuscript_title || ''),
                journal: String(
                  auditRec.confirmedScopus.journal || o.journal || 'Revista Scopus'
                ),
                year: Number(auditRec.confirmedScopus.year || year),
                quartile: String(auditRec.confirmedScopus.quartile || 'S/C'),
                citations: Number(auditRec.confirmedScopus.citations || 0),
              };
            }
          } else if (!unlinked && scope === 'MANUSCRITO_DOCENTE') {
            if (reportedDoi && scopusPubByDoi.has(reportedDoi.toLowerCase())) {
              const pByDoi = scopusPubByDoi.get(reportedDoi.toLowerCase())!;
              confirmedScopus = {
                eid: pByDoi.eid,
                doi: pByDoi.doi || null,
                title: pByDoi.title,
                journal: pByDoi.journal_name || 'Revista Scopus',
                year: Number(pByDoi.pub_year || year),
                quartile: pByDoi.scimago_quartile || 'S/C',
                citations: Number(pByDoi.cited_by_count || 0),
              };
            } else if (
              linkedDossier?.in_scopus &&
              (linkedDossier.scopus_eid || linkedDossier.scopus_doi)
            ) {
              const pByDos =
                (linkedDossier.scopus_eid &&
                  scopusPubByEid.get(linkedDossier.scopus_eid)) ||
                (linkedDossier.scopus_doi &&
                  scopusPubByDoi.get(
                    cleanDoiValue(linkedDossier.scopus_doi)?.toLowerCase() || ''
                  )) ||
                null;
              confirmedScopus = pByDos
                ? {
                    eid: pByDos.eid,
                    doi: pByDos.doi || null,
                    title: pByDos.title,
                    journal: pByDos.journal_name || 'Revista Scopus',
                    year: Number(pByDos.pub_year || year),
                    quartile: pByDos.scimago_quartile || 'S/C',
                    citations: Number(pByDos.cited_by_count || 0),
                  }
                : {
                    eid: String(linkedDossier.scopus_eid || linkedDossier.id),
                    doi: linkedDossier.scopus_doi || null,
                    title: String(linkedDossier.title || o.manuscript_title || ''),
                    journal: String(
                      linkedDossier.journal_name || o.journal || 'Revista Scopus'
                    ),
                    year: Number(linkedDossier.year || year),
                    quartile: String(linkedDossier.quartile || 'S/C'),
                    citations: Number(linkedDossier.scopus_citations || 0),
                  };
            }
          }

          // Cruce bilingüe ES ↔ EN contra producción Scopus del mismo investigador
          let candidateMatches: BilingualCandidateMatch[] = [];
          let bestSuggestion: BilingualCandidateMatch | null = null;
          if (scope === 'MANUSCRITO_DOCENTE') {
            const authorPubs = collectAuthorScopusPubs(o, matchedRes);
            const matchRes = matchTranslationToAuthorScopus(o, authorPubs);
            candidateMatches = matchRes.candidates;
            if (
              !confirmedScopus &&
              matchRes.bestMatch &&
              matchRes.bestMatch.score >= 36
            ) {
              bestSuggestion = matchRes.bestMatch;
            }
          }

          // Cruce con APC (doble inversión Traducción + APC sobre el mismo expediente)
          const normOrderTitle = normalizeAsciiText(o.manuscript_title);
          let matchedApc: ApcRow | null =
            (o.manuscript_id
              ? executedApcByManuscriptId.get(o.manuscript_id) ?? null
              : null) ||
            (confirmedScopus?.eid
              ? executedApcByEid.get(confirmedScopus.eid) ?? null
              : null) ||
            (normOrderTitle.length >= 12
              ? executedApcByNormTitle.get(normOrderTitle) ?? null
              : null) ||
            null;

          if (!matchedApc && scope === 'MANUSCRITO_DOCENTE' && matchedRes?.id) {
            const authorApcs = executedApcByResId.get(matchedRes.id) || [];
            if (authorApcs.length > 0) {
              const apcAsPubs: ScopusAuthorPubLike[] = authorApcs.map((ap) => ({
                eid: String(ap.id),
                doi: ap.scopus_doi || null,
                title: String(ap.articulo || ''),
                journal_name: ap.revista || null,
                pub_year: Number(ap.year || 2021),
                scimago_quartile: ap.cuartil || 'S/C',
                cited_by_count: Number(ap.scopus_cited_by || 0),
              }));
              const apcMatch = matchTranslationToAuthorScopus(o, apcAsPubs);
              if (apcMatch.bestMatch && apcMatch.bestMatch.score >= 68) {
                matchedApc = apcById.get(apcMatch.bestMatch.eid) ?? null;
              }
            }
          }

          if (
            !confirmedScopus &&
            !unlinked &&
            scope === 'MANUSCRITO_DOCENTE' &&
            matchedApc?.en_scopus &&
            (matchedApc.scopus_eid || matchedApc.scopus_doi)
          ) {
            const pByApc =
              (matchedApc.scopus_eid && scopusPubByEid.get(matchedApc.scopus_eid)) ||
              (matchedApc.scopus_doi &&
                scopusPubByDoi.get(
                  cleanDoiValue(matchedApc.scopus_doi)?.toLowerCase() || ''
                )) ||
              null;
            confirmedScopus = pByApc
              ? {
                  eid: pByApc.eid,
                  doi: pByApc.doi || null,
                  title: pByApc.title,
                  journal: pByApc.journal_name || 'Revista Scopus',
                  year: Number(pByApc.pub_year || year),
                  quartile: pByApc.scimago_quartile || 'S/C',
                  citations: Number(pByApc.cited_by_count || 0),
                }
              : {
                  eid: String(matchedApc.scopus_eid || matchedApc.id),
                  doi: matchedApc.scopus_doi || null,
                  title: String(matchedApc.articulo || o.manuscript_title || ''),
                  journal: String(matchedApc.revista || o.journal || 'Revista Scopus'),
                  year: Number(matchedApc.year || year),
                  quartile: String(matchedApc.cuartil || 'S/C'),
                  citations: Number(matchedApc.scopus_cited_by || 0),
                };
            bestSuggestion = null;
          }

          const confirmedScopusPub = confirmedScopus?.eid
            ? scopusPubByEid.get(confirmedScopus.eid)
            : null;
          const alsoHasApc = Boolean(
            matchedApc || linkedDossier?.has_apc || confirmedScopusPub?.has_apc_support
          );
          const apcPaidCOP = Number(
            matchedApc?.valor_pagado_pesos ||
              linkedDossier?.apc_cost_cop ||
              confirmedScopusPub?.apc_paid_cop ||
              0
          );

          if (alsoHasApc) {
            const expKey = o.manuscript_id
              ? `dossier:${o.manuscript_id}`
              : matchedApc?.manuscript_id
                ? `dossier:${matchedApc.manuscript_id}`
                : matchedApc?.id
                  ? `apc:${matchedApc.id}`
                  : `trans:${o.id}`;
            const expYear = Number(
              linkedDossier?.year || matchedApc?.year || year || 0
            );
            const prev = doubleInvestedExpedientes.get(expKey);
            if (!prev) {
              doubleInvestedExpedientes.set(expKey, {
                year: expYear,
                apcCOP: apcPaidCOP,
                transCOP: feeCOP,
              });
            } else {
              doubleInvestedExpedientes.set(expKey, {
                year: prev.year || expYear,
                apcCOP: Math.max(prev.apcCOP, apcPaidCOP),
                transCOP: Math.max(prev.transCOP, feeCOP),
              });
            }
          }

          let reconciliationStatus: TranslationReconciliationStatus;
          if (scope === 'PROPIA_REVISTA_OJS' || scope === 'DOCUMENTO_INSTITUCIONAL') {
            reconciliationStatus = 'EXENTO_INSTITUCIONAL';
          } else if (scope === 'HISTORICO_SIN_TITULO') {
            reconciliationStatus = 'HISTORICO_SIN_TITULO';
          } else if (confirmedScopus) {
            reconciliationStatus = 'CONCILIADO_SCOPUS';
          } else if (bestSuggestion) {
            reconciliationStatus = 'SUGERENCIA_BILINGUE';
          } else if (monthsElapsed >= 12) {
            reconciliationStatus = 'REZAGADO_12M';
          } else {
            reconciliationStatus = 'EN_TRANSITO';
          }

          const trackingStatus = String(
            auditRec?.trackingStatus ||
              (reconciliationStatus === 'CONCILIADO_SCOPUS'
                ? 'PUBLICADO_SCOPUS'
                : 'SIN_GESTION')
          );

          const notes =
            auditRec?.notes !== undefined
              ? auditRec.notes
                ? String(auditRec.notes)
                : null
              : o.notes
                ? String(o.notes)
                : null;

          const aiSuggestion =
            aiSugRaw && aiSugRaw.matchedEid
              ? {
                  matchedEid: String(aiSugRaw.matchedEid),
                  confidence: Number(aiSugRaw.confidence || 0),
                  reason: String(aiSugRaw.reason || ''),
                }
              : null;

          const auditRecReminderMeta = auditRec as
            | (typeof auditRec & {
                reminderCount?: number | null;
                lastReminderAt?: string | null;
              })
            | null;

          return {
            id: String(o.id),
            assignmentNumber: String(o.assignment_number || o.id),
            year,
            authorName,
            cedula,
            faculty,
            title: o.manuscript_title ? String(o.manuscript_title).trim() : null,
            journal: o.journal ? String(o.journal).trim() : null,
            quartile: String(o.quartile || 'S/C'),
            service: String(o.service || 'Traducción + Edición'),
            status: String(o.status || 'Completado'),
            wordCount: Number(o.word_count || 0),
            feeUSD,
            feeCOP,
            confirmedOn: o.confirmed_on ? String(o.confirmed_on) : null,
            deliveredOn: o.delivered_on ? String(o.delivered_on) : null,
            monthsElapsed,
            scope,
            alsoHasApc,
            apcPaidCOP,
            reconciliationStatus,
            trackingStatus,
            confirmedScopus,
            bestSuggestion,
            candidateMatches,
            notes,
            reportedDoi,
            aiSuggestion,
            reminderCount: Math.max(
              0,
              Number(auditRecReminderMeta?.reminderCount || 0)
            ),
            lastReminderAt: auditRecReminderMeta?.lastReminderAt
              ? String(auditRecReminderMeta.lastReminderAt)
              : null,
            dimensionsAudit:
              (o?.payload?.dimensions_audit as DimensionsAuditMatch | undefined) ||
              null,
          };
        });

        // Ordenar: primero nominales 2024–2026 (MANUSCRITO_DOCENTE -> EXENTO 2024+ -> HISTORICO), luego por monto COP descendente
        translationAuditItems.sort((a, b) => {
          const rank = (item: (typeof translationAuditItems)[number]) => {
            if (item.scope === 'MANUSCRITO_DOCENTE') return 0;
            if (item.year >= 2024 && item.scope !== 'HISTORICO_SIN_TITULO') return 1;
            return 2;
          };
          const rDiff = rank(a) - rank(b);
          if (rDiff !== 0) return rDiff;
          return b.feeCOP - a.feeCOP || b.year - a.year;
        });

        // 4. Agregaciones en una sola pasada para globalSummary y byFaculty
        const facultyBuckets = new Map<
          string,
          {
            faculty: string;
            apcExecutedCount: number;
            apcExecutedCOP: number;
            consolidatedApcCount: number;
            consolidatedApcCOP: number;
            missingAfidCount: number;
            missingAfidCOP: number;
            watchlistCount: number;
            watchlistCOP: number;
            discontinuedCOP: number;
            translationsNominalCount: number;
            translationsNominalCOP: number;
            translationsConfirmedCount: number;
            translationsConfirmedCOP: number;
            translationsSuggestedCount: number;
            translationsInTransitCount: number;
            translationsOverdueCount: number;
          }
        >();

        for (const fac of OFFICIAL_UNISIMON_FACULTIES) {
          facultyBuckets.set(fac, {
            faculty: fac,
            apcExecutedCount: 0,
            apcExecutedCOP: 0,
            consolidatedApcCount: 0,
            consolidatedApcCOP: 0,
            missingAfidCount: 0,
            missingAfidCOP: 0,
            watchlistCount: 0,
            watchlistCOP: 0,
            discontinuedCOP: 0,
            translationsNominalCount: 0,
            translationsNominalCOP: 0,
            translationsConfirmedCount: 0,
            translationsConfirmedCOP: 0,
            translationsSuggestedCount: 0,
            translationsInTransitCount: 0,
            translationsOverdueCount: 0,
          });
        }

        interface ApcAnnualSummaryRow {
          year: number;
          faculty: string;
          executedCount: number;
          executedCOP: number;
          consolidatedCount: number;
          consolidatedCOP: number;
          citations: number;
        }

        const apcAnnualMap = new Map<string, ApcAnnualSummaryRow>();

        let apcExecutedCount = 0;
        let apcExecutedCOP = 0;
        let consolidatedApcCount = 0;
        let consolidatedApcCOP = 0;
        let consolidatedApcCitations = 0;

        for (const p of executedApc) {
          const cop = Number(p.valor_pagado_pesos || 0);
          const pYear = Number(p.year || 0);
          apcExecutedCount += 1;
          apcExecutedCOP += cop;

          const canonFac = p.facultad
            ? normalizeUnisimonFaculty(p.facultad, '', { fallback: p.facultad })
            : 'Sin facultad asignada';
          const fb = facultyBuckets.get(canonFac);
          if (fb) {
            fb.apcExecutedCount += 1;
            fb.apcExecutedCOP += cop;
          }

          const annualKey = `${pYear}::${canonFac}`;
          let annualBucket = apcAnnualMap.get(annualKey);
          if (!annualBucket) {
            annualBucket = {
              year: pYear,
              faculty: canonFac,
              executedCount: 0,
              executedCOP: 0,
              consolidatedCount: 0,
              consolidatedCOP: 0,
              citations: 0,
            };
            apcAnnualMap.set(annualKey, annualBucket);
          }
          annualBucket.executedCount += 1;
          annualBucket.executedCOP += cop;

          if (p.en_scopus && p.en_scopus_afid_unisimon) {
            const cites = Number(p.scopus_cited_by || 0);
            consolidatedApcCount += 1;
            consolidatedApcCOP += cop;
            consolidatedApcCitations += cites;
            annualBucket.consolidatedCount += 1;
            annualBucket.consolidatedCOP += cop;
            annualBucket.citations += cites;
            if (fb) {
              fb.consolidatedApcCount += 1;
              fb.consolidatedApcCOP += cop;
            }
          }
        }

        const apcAnnualSummary = Array.from(apcAnnualMap.values()).sort(
          (a, b) => b.year - a.year || b.executedCOP - a.executedCOP
        );

        let missingAfidCount = 0;
        let missingAfidCOP = 0;
        let missingAfidCitations = 0;
        let recoveredVerifiedAfidCount = 0;
        let recoveredVerifiedAfidCOP = 0;
        let generalNonApcAfidCount = 0;
        let generalNonApcAfidCitations = 0;

        for (const r of afidRecoveries) {
          if (r.origin_scope === 'PRODUCCION_SIN_APC') {
            if (
              r.recovery_status !== 'RECUPERADO_VERIFICADO' &&
              r.recovery_status !== 'DESCARTADO_EXTERNO'
            ) {
              generalNonApcAfidCount += 1;
              generalNonApcAfidCitations += r.citations;
            }
            continue;
          }
          if (r.recovery_status === 'RECUPERADO_VERIFICADO') {
            recoveredVerifiedAfidCount += 1;
            recoveredVerifiedAfidCOP += r.paid_cop;
          } else if (r.recovery_status !== 'DESCARTADO_EXTERNO') {
            missingAfidCount += 1;
            missingAfidCOP += r.paid_cop;
            missingAfidCitations += r.citations;
            const fb = facultyBuckets.get(r.faculty_name);
            if (fb) {
              fb.missingAfidCount += 1;
              fb.missingAfidCOP += r.paid_cop;
            }
          }
        }

        let apcWatchlistTotalCount = 0;
        let apcWatchlistTotalCOP = 0;
        let apcWatchlistActiveCount = 0;
        let apcWatchlistActiveCOP = 0;
        let apcDiscontinuedCount = 0;
        let apcDiscontinuedCOP = 0;
        let apcNonScopusCount = 0;
        let apcNonScopusCOP = 0;

        for (const w of apcWatchlist) {
          apcWatchlistTotalCount += 1;
          apcWatchlistTotalCOP += w.paidCOP;

          const fb = facultyBuckets.get(w.faculty);
          if (fb) {
            fb.watchlistCount += 1;
            fb.watchlistCOP += w.paidCOP;
          }

          const jStatus = w.journalAudit?.status;
          if (jStatus === 'VIGENTE_SCOPUS') {
            apcWatchlistActiveCount += 1;
            apcWatchlistActiveCOP += w.paidCOP;
          } else if (jStatus === 'DESCONTINUADA_SCOPUS') {
            apcDiscontinuedCount += 1;
            apcDiscontinuedCOP += w.paidCOP;
            if (fb) {
              fb.discontinuedCOP += w.paidCOP;
            }
          } else {
            apcNonScopusCount += 1;
            apcNonScopusCOP += w.paidCOP;
          }
        }

        let translationsTotalCount = 0;
        let translationsTotalUSD = 0;
        let translationsTotalCOP = 0;
        let consolidatedTranslationsCount = 0;
        let consolidatedTranslationsCOP = 0;
        let exemptTranslationsCount = 0;
        let exemptTranslationsCOP = 0;
        let historicPreNominalTranslationsCount = 0;
        let historicPreNominalTranslationsCOP = 0;
        let translationsNominal2024_2026Count = 0;
        let translationsNominal2024_2026COP = 0;
        let translationsSuggestedMatchCount = 0;
        let translationsSuggestedMatchCOP = 0;
        let translationsInTransitCount = 0;
        let translationsInTransitCOP = 0;
        let translationsOverdueCount = 0;
        let translationsOverdueCOP = 0;

        for (const t of translationAuditItems) {
          translationsTotalCount += 1;
          translationsTotalUSD += t.feeUSD;
          translationsTotalCOP += t.feeCOP;

          if (t.reconciliationStatus === 'EXENTO_INSTITUCIONAL') {
            exemptTranslationsCount += 1;
            exemptTranslationsCOP += t.feeCOP;
            continue;
          }

          if (t.reconciliationStatus === 'HISTORICO_SIN_TITULO') {
            historicPreNominalTranslationsCount += 1;
            historicPreNominalTranslationsCOP += t.feeCOP;
            continue;
          }

          // Manuscrito nominal docente (2024–2026)
          translationsNominal2024_2026Count += 1;
          translationsNominal2024_2026COP += t.feeCOP;

          const fb = facultyBuckets.get(t.faculty);
          if (fb) {
            fb.translationsNominalCount += 1;
            fb.translationsNominalCOP += t.feeCOP;
          }

          if (t.reconciliationStatus === 'CONCILIADO_SCOPUS') {
            consolidatedTranslationsCount += 1;
            consolidatedTranslationsCOP += t.feeCOP;
            if (fb) {
              fb.translationsConfirmedCount += 1;
              fb.translationsConfirmedCOP += t.feeCOP;
            }
          } else if (t.reconciliationStatus === 'SUGERENCIA_BILINGUE') {
            translationsSuggestedMatchCount += 1;
            translationsSuggestedMatchCOP += t.feeCOP;
            if (fb) fb.translationsSuggestedCount += 1;
          } else if (t.reconciliationStatus === 'REZAGADO_12M') {
            translationsOverdueCount += 1;
            translationsOverdueCOP += t.feeCOP;
            if (fb) fb.translationsOverdueCount += 1;
          } else {
            translationsInTransitCount += 1;
            translationsInTransitCOP += t.feeCOP;
            if (fb) fb.translationsInTransitCount += 1;
          }
        }

        translationsTotalUSD = Math.round(translationsTotalUSD * 100) / 100;

        const doubleInvestedItems: Array<{
          year: number;
          apcCOP: number;
          transCOP: number;
        }> = Array.from(doubleInvestedExpedientes.values()).sort(
          (a, b) =>
            b.year - a.year || b.apcCOP + b.transCOP - (a.apcCOP + a.transCOP)
        );
        const doubleInvestedCount = doubleInvestedItems.length;
        let doubleInvestedCOP = 0;
        for (const exp of doubleInvestedItems) {
          doubleInvestedCOP += exp.apcCOP + exp.transCOP;
        }

        const translationsRecoverableCount =
          translationsSuggestedMatchCount +
          translationsInTransitCount +
          translationsOverdueCount;
        const translationsRecoverableCOP =
          translationsSuggestedMatchCOP +
          translationsInTransitCOP +
          translationsOverdueCOP;

        const totalPortfolioCOP = apcExecutedCOP + translationsTotalCOP;
        const recoverableTotalCOP =
          missingAfidCOP + apcWatchlistActiveCOP + translationsRecoverableCOP;

        // 5. Monitor de Revistas Descontinuadas en el Histórico Scopus (una sola pasada)
        const officialFacultySet = new Set<string>(OFFICIAL_UNISIMON_FACULTIES);

        const histYearlyMap = new Map<number, HistoricalDiscontinuedYearRow>();
        for (let yr = 2015; yr <= 2026; yr += 1) {
          histYearlyMap.set(yr, {
            year: yr,
            totalDocs: 0,
            discontinuedDocs: 0,
            totalArRe: 0,
            discontinuedArRe: 0,
            pctArRe: 0,
            discontinuedCitations: 0,
          });
        }

        const histFacultyMap = new Map<string, HistoricalDiscontinuedFacultyRow>();
        for (const fac of OFFICIAL_UNISIMON_FACULTIES) {
          histFacultyMap.set(fac, {
            faculty: fac,
            totalDocs: 0,
            discontinuedDocs: 0,
            totalArRe: 0,
            discontinuedArRe: 0,
            pctArRe: 0,
            citations: 0,
            apcCount: 0,
            apcCOP: 0,
          });
        }

        interface DiscontinuedJournalAccumulator {
          sourceKey: string;
          sourceId: string | null;
          officialTitle: string;
          publisher: string | null;
          issns: string[];
          discontinuedDateLabel: string | null;
          statusReason: string | null;
          docsCount: number;
          arReCount: number;
          citations: number;
          apcCount: number;
          apcCOP: number;
          yearsSet: Set<number>;
          facultiesSet: Set<string>;
        }

        const histJournalMap = new Map<string, DiscontinuedJournalAccumulator>();
        const histDiscontinuedArticles: HistoricalDiscontinuedArticleRow[] = [];

        let totalHistoricalDocs = 0;
        let discontinuedDocs = 0;
        let totalArReDocs = 0;
        let discontinuedArReDocs = 0;
        let totalCitations = 0;
        let discontinuedCitations = 0;
        let preCutoffApcCount = 0;
        let preCutoffApcCOP = 0;

        let arRe2016_2020 = 0;
        let discArRe2016_2020 = 0;
        let arRe2021_2026 = 0;
        let discArRe2021_2026 = 0;
        let arRe2018 = 0;
        let discArRe2018 = 0;
        let arRe2026 = 0;
        let discArRe2026 = 0;

        for (const pub of scopusPubsAll) {
          if (!pub?.eid) continue;
          totalHistoricalDocs += 1;

          const pubYear = Number(pub.pub_year || 0);
          const rawSubtype = String(pub.subtype || '').trim().toLowerCase();
          const isArRe = rawSubtype === 'ar' || rawSubtype === 're';
          const citations = Number(pub.cited_by_count || 0);

          totalCitations += citations;
          if (isArRe) {
            totalArReDocs += 1;
            if (pubYear >= 2016 && pubYear <= 2020) arRe2016_2020 += 1;
            if (pubYear >= 2021 && pubYear <= 2026) arRe2021_2026 += 1;
            if (pubYear === 2018) arRe2018 += 1;
            if (pubYear === 2026) arRe2026 += 1;
          }

          const normFacCandidate = pub.faculty_name
            ? normalizeUnisimonFaculty(pub.faculty_name, '', {
                fallback: 'Sin facultad asignada',
              })
            : 'Sin facultad asignada';
          const canonFac = officialFacultySet.has(normFacCandidate)
            ? normFacCandidate
            : 'Sin facultad asignada';

          let facBucket = histFacultyMap.get(canonFac);
          if (!facBucket) {
            facBucket = {
              faculty: 'Sin facultad asignada',
              totalDocs: 0,
              discontinuedDocs: 0,
              totalArRe: 0,
              discontinuedArRe: 0,
              pctArRe: 0,
              citations: 0,
              apcCount: 0,
              apcCOP: 0,
            };
            histFacultyMap.set('Sin facultad asignada', facBucket);
          }
          facBucket.totalDocs += 1;
          if (isArRe) facBucket.totalArRe += 1;

          const yrBucket = histYearlyMap.get(pubYear);
          if (yrBucket) {
            yrBucket.totalDocs += 1;
            if (isArRe) yrBucket.totalArRe += 1;
          }

          const pubIssns = [
            ...extractNormalizedIssns(pub.issn),
            ...extractNormalizedIssns(pub.e_issn),
          ];
          let matchedAudit: ScopusSourceCoverageAuditRow | undefined;
          for (const code of pubIssns) {
            const found = discAuditByIssn.get(code);
            if (found) {
              matchedAudit = found;
              break;
            }
          }
          if (
            !matchedAudit &&
            pubIssns.length === 0 &&
            rawSubtype !== 'cp' &&
            rawSubtype !== 'ch' &&
            rawSubtype !== 'bk'
          ) {
            const normJournal = normalizeAsciiText(pub.journal_name);
            if (normJournal.length >= 3) {
              matchedAudit = discAuditByNormTitle.get(normJournal);
            }
          }

          if (!matchedAudit) continue;

          discontinuedDocs += 1;
          discontinuedCitations += citations;
          if (isArRe) {
            discontinuedArReDocs += 1;
            if (pubYear >= 2016 && pubYear <= 2020) discArRe2016_2020 += 1;
            if (pubYear >= 2021 && pubYear <= 2026) discArRe2021_2026 += 1;
            if (pubYear === 2018) discArRe2018 += 1;
            if (pubYear === 2026) discArRe2026 += 1;
          }

          const hasApc = Boolean(pub.has_apc_support);
          const apcCop = hasApc
            ? Number(pub.apc_paid_cop || 0) ||
              (pub.apc_payment_id
                ? Number(apcById.get(pub.apc_payment_id)?.valor_pagado_pesos || 0)
                : 0)
            : 0;

          if (hasApc) {
            preCutoffApcCount += 1;
            preCutoffApcCOP += apcCop;
          }

          facBucket.discontinuedDocs += 1;
          if (isArRe) facBucket.discontinuedArRe += 1;
          facBucket.citations += citations;
          if (hasApc) {
            facBucket.apcCount += 1;
            facBucket.apcCOP += apcCop;
          }

          if (yrBucket) {
            yrBucket.discontinuedDocs += 1;
            if (isArRe) yrBucket.discontinuedArRe += 1;
            yrBucket.discontinuedCitations += citations;
          }

          let jAcc = histJournalMap.get(matchedAudit.source_key);
          if (!jAcc) {
            jAcc = {
              sourceKey: matchedAudit.source_key,
              sourceId: matchedAudit.source_id ?? null,
              officialTitle: matchedAudit.official_title,
              publisher: matchedAudit.publisher ?? null,
              issns: extractAuditIssnArray(matchedAudit.issns),
              discontinuedDateLabel: matchedAudit.discontinued_date_label ?? null,
              statusReason: matchedAudit.status_reason ?? null,
              docsCount: 0,
              arReCount: 0,
              citations: 0,
              apcCount: 0,
              apcCOP: 0,
              yearsSet: new Set<number>(),
              facultiesSet: new Set<string>(),
            };
            histJournalMap.set(matchedAudit.source_key, jAcc);
          }
          jAcc.docsCount += 1;
          if (isArRe) jAcc.arReCount += 1;
          jAcc.citations += citations;
          if (hasApc) {
            jAcc.apcCount += 1;
            jAcc.apcCOP += apcCop;
          }
          if (pubYear > 0) jAcc.yearsSet.add(pubYear);
          jAcc.facultiesSet.add(canonFac);

          const usbAuthors = Array.isArray(pub.unisimon_author_names)
            ? pub.unisimon_author_names.filter((nm): nm is string => Boolean(nm))
            : [];
          const authorsLabel =
            usbAuthors.length > 0
              ? usbAuthors.join('; ')
              : String(pub.authors_summary || pub.creator || 'Autor Unisimón');
          const campusesArr = Array.isArray(pub.campuses)
            ? pub.campuses.filter((c): c is string => Boolean(c))
            : [];
          const subtypeCode = rawSubtype || 'ar';
          const subtypeLabel =
            SUBTYPE_LABELS_ES[subtypeCode] ||
            String(pub.subtype_description || 'Artículo');
          const displayIssn =
            pub.issn ||
            pub.e_issn ||
            (pubIssns[0]
              ? `${pubIssns[0].slice(0, 4)}-${pubIssns[0].slice(4)}`
              : jAcc.issns[0]
                ? `${jAcc.issns[0].slice(0, 4)}-${jAcc.issns[0].slice(4)}`
                : null);

          histDiscontinuedArticles.push({
            eid: pub.eid,
            doi: cleanDoiValue(pub.doi),
            year: pubYear,
            subtype: subtypeCode,
            subtypeLabel,
            title: String(pub.title || ''),
            authors: authorsLabel,
            faculty: canonFac,
            campuses: campusesArr,
            journal: String(pub.journal_name || matchedAudit.official_title || ''),
            officialJournalTitle: matchedAudit.official_title,
            issn: displayIssn,
            sourceKey: matchedAudit.source_key,
            discontinuedDateLabel: matchedAudit.discontinued_date_label ?? null,
            statusReason: matchedAudit.status_reason ?? null,
            citations,
            quartile: pub.scimago_quartile ? String(pub.scimago_quartile) : null,
            hasApc,
            apcCop,
          });
        }

        const histYearlyTrend: HistoricalDiscontinuedYearRow[] = Array.from(
          histYearlyMap.values()
        )
          .map((row) => ({
            ...row,
            pctArRe:
              row.totalArRe > 0
                ? round1((row.discontinuedArRe / row.totalArRe) * 100)
                : 0,
          }))
          .sort((a, b) => a.year - b.year);

        const histByFaculty: HistoricalDiscontinuedFacultyRow[] = Array.from(
          histFacultyMap.values()
        )
          .map((row) => ({
            ...row,
            pctArRe:
              row.totalArRe > 0
                ? round1((row.discontinuedArRe / row.totalArRe) * 100)
                : 0,
          }))
          .sort(
            (a, b) =>
              b.discontinuedDocs - a.discontinuedDocs ||
              b.totalDocs - a.totalDocs
          );

        const histJournals: HistoricalDiscontinuedJournalRow[] = Array.from(
          histJournalMap.values()
        )
          .map((acc) => {
            const years = Array.from(acc.yearsSet).sort((a, b) => a - b);
            return {
              sourceKey: acc.sourceKey,
              sourceId: acc.sourceId,
              officialTitle: acc.officialTitle,
              publisher: acc.publisher,
              issns: acc.issns,
              discontinuedDateLabel: acc.discontinuedDateLabel,
              statusReason: acc.statusReason,
              docsCount: acc.docsCount,
              arReCount: acc.arReCount,
              citations: acc.citations,
              apcCount: acc.apcCount,
              apcCOP: acc.apcCOP,
              minYear: years.length > 0 ? years[0] : 0,
              maxYear: years.length > 0 ? years[years.length - 1] : 0,
              years,
              faculties: Array.from(acc.facultiesSet),
            };
          })
          .sort(
            (a, b) =>
              b.docsCount - a.docsCount ||
              b.citations - a.citations ||
              a.officialTitle.localeCompare(b.officialTitle)
          );

        histDiscontinuedArticles.sort(
          (a, b) =>
            b.year - a.year ||
            b.citations - a.citations ||
            a.title.localeCompare(b.title)
        );

        const activeHistoricalDocs = Math.max(
          0,
          totalHistoricalDocs - discontinuedDocs
        );
        const activeHistoricalCitations = Math.max(
          0,
          totalCitations - discontinuedCitations
        );

        const historicalDiscontinued: HistoricalDiscontinuedPayload = {
          summary: {
            totalHistoricalDocs,
            discontinuedDocs,
            discontinuedPct:
              totalHistoricalDocs > 0
                ? round2((discontinuedDocs / totalHistoricalDocs) * 100)
                : 0,
            totalArReDocs,
            discontinuedArReDocs,
            discontinuedArRePct:
              totalArReDocs > 0
                ? round2((discontinuedArReDocs / totalArReDocs) * 100)
                : 0,
            discontinuedJournalsCount: histJournals.length,
            totalCitations,
            discontinuedCitations,
            activeAvgCitations:
              activeHistoricalDocs > 0
                ? round2(activeHistoricalCitations / activeHistoricalDocs)
                : 0,
            discontinuedAvgCitations:
              discontinuedDocs > 0
                ? round2(discontinuedCitations / discontinuedDocs)
                : 0,
            preCutoffApcCount,
            preCutoffApcCOP,
            pct2016_2020:
              arRe2016_2020 > 0
                ? round1((discArRe2016_2020 / arRe2016_2020) * 100)
                : 0,
            pct2021_2026:
              arRe2021_2026 > 0
                ? round1((discArRe2021_2026 / arRe2021_2026) * 100)
                : 0,
            peak2018Pct:
              arRe2018 > 0 ? round1((discArRe2018 / arRe2018) * 100) : 0,
            pct2026: arRe2026 > 0 ? round1((discArRe2026 / arRe2026) * 100) : 0,
          },
          yearlyTrend: histYearlyTrend,
          byFaculty: histByFaculty,
          journals: histJournals,
          articles: histDiscontinuedArticles,
        };

        const apcWatchlistDimensionsFoundCount = apcWatchlist.filter(
          (w) => Boolean(w.dimensionsAudit?.found)
        ).length;
        const translationsDimensionsFoundCount = translationAuditItems.filter(
          (t) =>
            Boolean(t.dimensionsAudit?.found) &&
            t.reconciliationStatus !== 'CONCILIADO_SCOPUS'
        ).length;

        return {
          updatedAt: new Date().toISOString(),
          globalSummary: {
            totalPortfolioCOP,
            apcExecutedCount,
            apcExecutedCOP,
            translationsTotalCount,
            translationsTotalUSD,
            translationsTotalCOP,
            consolidatedApcCount,
            consolidatedApcCOP,
            consolidatedApcCitations,
            consolidatedTranslationsCount,
            consolidatedTranslationsCOP,
            doubleInvestedCount,
            doubleInvestedCOP,
            exemptTranslationsCount,
            exemptTranslationsCOP,
            historicPreNominalTranslationsCount,
            historicPreNominalTranslationsCOP,
            recoverableTotalCOP,
            translationsRecoverableCount,
            translationsRecoverableCOP,
            missingAfidCount,
            missingAfidCOP,
            missingAfidCitations,
            recoveredVerifiedAfidCount,
            recoveredVerifiedAfidCOP,
            generalNonApcAfidCount,
            generalNonApcAfidCitations,
            totalInstitutionalMissingAfidCount:
              missingAfidCount + generalNonApcAfidCount,
            totalInstitutionalMissingAfidCitations:
              missingAfidCitations + generalNonApcAfidCitations,
            apcWatchlistTotalCount,
            apcWatchlistTotalCOP,
            apcWatchlistActiveCount,
            apcWatchlistActiveCOP,
            apcDiscontinuedCount,
            apcDiscontinuedCOP,
            apcNonScopusCount,
            apcNonScopusCOP,
            apcWatchlistDimensionsFoundCount,
            translationsNominal2024_2026Count,
            translationsNominal2024_2026COP,
            translationsSuggestedMatchCount,
            translationsSuggestedMatchCOP,
            translationsInTransitCount,
            translationsInTransitCOP,
            translationsOverdueCount,
            translationsOverdueCOP,
            translationsDimensionsFoundCount,
          },
          byFaculty: Array.from(facultyBuckets.values()),
          apcAnnualSummary,
          doubleInvestedItems,
          afidRecoveries,
          apcWatchlist,
          apcJournalSummary,
          translationAuditItems,
          historicalDiscontinued,
          lastVigiaRun,
        };
      },
      { forceRefresh }
    );

    const buildPriceSanitizedPayload = () => {
      const sanitizedSummary = {
        ...cachedData.globalSummary,
        totalPortfolioCOP: 0,
        apcExecutedCOP: 0,
        translationsTotalUSD: 0,
        translationsTotalCOP: 0,
        consolidatedApcCOP: 0,
        consolidatedTranslationsCOP: 0,
        doubleInvestedCOP: 0,
        exemptTranslationsCOP: 0,
        historicPreNominalTranslationsCOP: 0,
        recoverableTotalCOP: 0,
        translationsRecoverableCOP: 0,
        missingAfidCOP: 0,
        recoveredVerifiedAfidCOP: 0,
        apcWatchlistTotalCOP: 0,
        apcWatchlistActiveCOP: 0,
        apcDiscontinuedCOP: 0,
        apcNonScopusCOP: 0,
        translationsNominal2024_2026COP: 0,
        translationsSuggestedMatchCOP: 0,
        translationsInTransitCOP: 0,
        translationsOverdueCOP: 0,
      };

      const sanitizedAfid = cachedData.afidRecoveries
        .map((item) => ({
          ...item,
          paid_cop: 0,
        }))
        .sort(
          (a, b) =>
            (b.year || 0) - (a.year || 0) ||
            (b.citations || 0) - (a.citations || 0) ||
            a.title.localeCompare(b.title)
        );

      const sanitizedWatchlist = cachedData.apcWatchlist
        .map((item) => ({
          ...item,
          paidCOP: 0,
        }))
        .sort(
          (a, b) =>
            (b.year || 0) - (a.year || 0) ||
            a.title.localeCompare(b.title)
        );

      const journalStatusOrder: Record<string, number> = {
        DESCONTINUADA_SCOPUS: 1,
        VIGENTE_SCOPUS: 2,
        NO_INDEXADA_SCOPUS: 3,
        CAPITULO_LIBRO: 4,
        SIN_VERIFICAR: 5,
      };
      const sanitizedJournals = cachedData.apcJournalSummary
        .map((j) => ({
          ...j,
          totalCOP: 0,
        }))
        .sort((a, b) => {
          if (a.status !== b.status) {
            return (
              (journalStatusOrder[a.status] || 9) -
              (journalStatusOrder[b.status] || 9)
            );
          }
          return (
            b.articlesCount - a.articlesCount ||
            a.officialTitle.localeCompare(b.officialTitle)
          );
        });

      const sanitizedByFaculty = cachedData.byFaculty.map((f) => ({
        ...f,
        apcExecutedCOP: 0,
        consolidatedApcCOP: 0,
        missingAfidCOP: 0,
        watchlistCOP: 0,
        discontinuedCOP: 0,
        translationsNominalCOP: 0,
        translationsConfirmedCOP: 0,
      }));

      const sanitizedAnnual = cachedData.apcAnnualSummary.map((row) => ({
        ...row,
        executedCOP: 0,
        consolidatedCOP: 0,
      }));

      const sanitizedDoubleInvested = cachedData.doubleInvestedItems.map(
        (item) => ({
          ...item,
          apcCOP: 0,
          transCOP: 0,
        })
      );

      const sanitizedTranslations = cachedData.translationAuditItems
        .map((t) => ({
          ...t,
          feeUSD: 0,
          feeCOP: 0,
          apcPaidCOP: 0,
        }))
        .sort(
          (a, b) =>
            (b.year || 0) - (a.year || 0) ||
            String(a.title || '').localeCompare(String(b.title || ''))
        );

      const sanitizedHistorical = cachedData.historicalDiscontinued
        ? {
            ...cachedData.historicalDiscontinued,
            summary: {
              ...cachedData.historicalDiscontinued.summary,
              preCutoffApcCOP: 0,
            },
            byFaculty: cachedData.historicalDiscontinued.byFaculty.map((f) => ({
              ...f,
              apcCOP: 0,
            })),
            journals: cachedData.historicalDiscontinued.journals.map((j) => ({
              ...j,
              apcCOP: 0,
            })),
            articles: cachedData.historicalDiscontinued.articles.map((a) => ({
              ...a,
              apcCop: 0,
            })),
          }
        : undefined;

      return {
        ...cachedData,
        globalSummary: sanitizedSummary,
        afidRecoveries: sanitizedAfid,
        apcWatchlist: sanitizedWatchlist,
        apcJournalSummary: sanitizedJournals,
        byFaculty: sanitizedByFaculty,
        apcAnnualSummary: sanitizedAnnual,
        doubleInvestedItems: sanitizedDoubleInvested,
        translationAuditItems: sanitizedTranslations,
        historicalDiscontinued: sanitizedHistorical,
      };
    };

    if (isTwoTabZeroPrice) {
      const sanitized = buildPriceSanitizedPayload();
      const canEditScopusTickets = canManageScopusAfidTickets(caller.role);
      return NextResponse.json({
        canEdit: false,
        canEditAfid: canEditScopusTickets,
        canEditWatchlist: isLibraryDirector,
        hidePrices: true,
        marioTwoTabMode: true,
        restrictedTabs: ['afid', 'apc-watchlist'],
        afidOnlyMode: false,
        ...sanitized,
        byFaculty: [],
        apcAnnualSummary: [],
        doubleInvestedItems: [],
        translationAuditItems: [],
        historicalDiscontinued: undefined,
      });
    }

    const finalPayload = canSeePrices ? cachedData : buildPriceSanitizedPayload();

    return NextResponse.json({
      canEdit: EDIT_ROLES.has(caller.role),
      canEditAfid: canManageScopusAfidTickets(caller.role),
      canEditWatchlist: canManageScopusAfidTickets(caller.role),
      hidePrices: !canSeePrices,
      marioTwoTabMode: false,
      afidOnlyMode: false,
      ...finalPayload,
    });
  } catch (err: unknown) {
    console.error('[GET /api/auditoria-retorno] Error:', err);
    return NextResponse.json(
      {
        error: getErrorMessage(
          err,
          'Error cargando módulo de Auditoría y Retorno'
        ),
      },
      { status: 500 }
    );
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

    const admin = getRelationalAdminClient();
    const actorEmail = caller.email || 'staff';
    const body = (await req.json()) as PostRequestBody;
    const action = String(body?.action || '').trim();
    const isLibraryDirector = isLibraryScopusDirectorRole(caller.role);
    const canPerformAction =
      EDIT_ROLES.has(caller.role) ||
      (canManageScopusAfidTickets(caller.role) &&
        AFID_ALLOWED_POST_ACTIONS.has(action)) ||
      (isLibraryDirector && LIBRARY_DIRECTOR_ALLOWED_POST_ACTIONS.has(action));

    if (!canPerformAction) {
      return NextResponse.json(
        { error: 'Permisos insuficientes para ejecutar esta operación.' },
        { status: 403 }
      );
    }

    const nowIso = new Date().toISOString();

    /* ─── 1. Actualizar caso de recuperación AF-ID ────────────────────────── */
    if (action === 'update_afid_recovery' || action === 'update_recovery') {
      const id = String(body.id || '').trim();
      const status = String(body.recovery_status || '').trim();
      const ticket =
        body.elsevier_ticket_code !== undefined
          ? String(body.elsevier_ticket_code || '').trim() || null
          : undefined;
      const notes =
        body.notes !== undefined
          ? String(body.notes || '').trim() || null
          : undefined;

      const { data: existingRow, error: exErr } = await admin
        .from('scopus_afid_recoveries')
        .select('*')
        .eq('id', id)
        .single();

      const existing = existingRow as RecoveryRow | null;
      if (exErr || !existing) {
        return NextResponse.json(
          { error: 'Registro de recuperación AF-ID no encontrado.' },
          { status: 404 }
        );
      }

      const patch: Record<string, unknown> = {
        recovery_status: status || existing.recovery_status,
        updated_by: actorEmail,
        updated_at: nowIso,
      };
      if (ticket !== undefined) patch.elsevier_ticket_code = ticket;
      if (notes !== undefined) patch.notes = notes;
      if (status === 'NOTIFICADO_AUTOR' && !existing.contacted_at) {
        patch.contacted_at = nowIso;
      }
      if (status === 'RADICADO_ELSEVIER' && !existing.submitted_to_scopus_at) {
        patch.submitted_to_scopus_at = nowIso;
      }
      if (status === 'RECUPERADO_VERIFICADO') {
        patch.verified_at = nowIso;
      }

      const { error: upErr } = await admin
        .from('scopus_afid_recoveries')
        .update(patch)
        .eq('id', id);
      if (upErr) {
        return NextResponse.json({ error: upErr.message }, { status: 500 });
      }

      if (status === 'RECUPERADO_VERIFICADO') {
        if (existing.apc_payment_id) {
          const { data: apcRowData } = await admin
            .from('apc_payments')
            .select('payload')
            .eq('id', existing.apc_payment_id)
            .maybeSingle();
          const apcRow = apcRowData as { payload?: ApcPayload | null } | null;
          const nextPayload: Record<string, unknown> = {
            ...(apcRow?.payload || {}),
            en_scopus_afid_unisimon: true,
            estado_publicacion: 'EN_SCOPUS_UNISIMON',
          };
          await admin
            .from('apc_payments')
            .update({
              en_scopus_afid_unisimon: true,
              payload: nextPayload,
              updated_at: nowIso,
            })
            .eq('id', existing.apc_payment_id);
        }
        if (existing.manuscript_id) {
          await admin
            .from('manuscript_dossiers')
            .update({
              has_unisimon_afid: true,
              pipeline_stage: 'SCOPUS_CON_AFID',
              updated_at: nowIso,
            })
            .eq('id', existing.manuscript_id);
        }
      }

      invalidateServerCache(AUDIT_CACHE_NAMESPACES);
      return NextResponse.json({ ok: true });
    }

    /* ─── 2. Verificar en vivo AF-ID en Elsevier Scopus API ───────────────── */
    if (action === 'verify_live_afid' || action === 'verify_live_scopus') {
      const id = String(body.id || '').trim();
      const { data: recData, error: rErr } = await admin
        .from('scopus_afid_recoveries')
        .select('*')
        .eq('id', id)
        .single();

      const rec = recData as RecoveryRow | null;
      if (rErr || !rec) {
        return NextResponse.json({ error: 'Caso no encontrado.' }, { status: 404 });
      }

      const cleanDoi = cleanDoiValue(rec.scopus_doi);
      const docFilter = rec.scopus_eid
        ? `EID(${rec.scopus_eid})`
        : cleanDoi
          ? `DOI("${cleanDoi}")`
          : null;

      if (!docFilter) {
        return NextResponse.json({
          ok: false,
          verifiedInScopus: false,
          message:
            'Este registro no posee EID ni DOI cargado para consulta directa en Elsevier API.',
        });
      }

      const q = encodeURIComponent(
        `${docFilter} AND (AF-ID(60106970) OR AF-ID(60112687))`
      );
      const res = await elsevierFetchJson(
        `https://api.elsevier.com/content/search/scopus?query=${q}&count=1`
      );

      if (!res.ok) {
        return NextResponse.json({
          ok: false,
          verifiedInScopus: false,
          message: `No se pudo consultar Elsevier API en este momento (HTTP ${res.status}).`,
        });
      }

      const searchResults = (
        res.data as { 'search-results'?: { 'opensearch:totalResults'?: string | number } } | null
      )?.['search-results'];
      const total =
        parseInt(String(searchResults?.['opensearch:totalResults'] || '0'), 10) || 0;

      if (total > 0) {
        await admin
          .from('scopus_afid_recoveries')
          .update({
            recovery_status: 'RECUPERADO_VERIFICADO',
            verified_at: nowIso,
            updated_by: actorEmail,
            updated_at: nowIso,
          })
          .eq('id', id);

        if (rec.apc_payment_id) {
          const { data: apcRowData } = await admin
            .from('apc_payments')
            .select('payload')
            .eq('id', rec.apc_payment_id)
            .maybeSingle();
          const apcRow = apcRowData as { payload?: ApcPayload | null } | null;
          await admin
            .from('apc_payments')
            .update({
              en_scopus_afid_unisimon: true,
              payload: {
                ...(apcRow?.payload || {}),
                en_scopus_afid_unisimon: true,
                estado_publicacion: 'EN_SCOPUS_UNISIMON',
              },
              updated_at: nowIso,
            })
            .eq('id', rec.apc_payment_id);
        }
        if (rec.manuscript_id) {
          await admin
            .from('manuscript_dossiers')
            .update({
              has_unisimon_afid: true,
              pipeline_stage: 'SCOPUS_CON_AFID',
              updated_at: nowIso,
            })
            .eq('id', rec.manuscript_id);
        }

        invalidateServerCache(AUDIT_CACHE_NAMESPACES);
        return NextResponse.json({
          ok: true,
          verifiedInScopus: true,
          message:
            '¡Confirmado en vivo en Elsevier Scopus! El artículo ya registra el AF-ID oficial de la Universidad Simón Bolívar.',
        });
      }

      return NextResponse.json({
        ok: true,
        verifiedInScopus: false,
        message:
          'Consultado en vivo en Elsevier Scopus: el artículo aún no registra el AF-ID 60106970 / 60112687. Mantener seguimiento ante Scopus Support.',
      });
    }

    /* ─── 3. Actualizar seguimiento de artículo en Watchlist APC ──────────── */
    if (action === 'update_apc_watchlist_case') {
      const id = String(body.id || '').trim();
      if (!id) {
        return NextResponse.json(
          { error: 'Falta identificador de pago APC.' },
          { status: 400 }
        );
      }

      const { data: apcRowData, error: apcErr } = await admin
        .from('apc_payments')
        .select('id, manuscript_id, scopus_doi, en_scopus, en_scopus_afid_unisimon, payload')
        .eq('id', id)
        .maybeSingle();

      const apcRow = apcRowData as ApcRow | null;
      if (apcErr || !apcRow) {
        return NextResponse.json({ error: 'Pago APC no encontrado.' }, { status: 404 });
      }

      const basePayload: ApcPayload =
        apcRow.payload && typeof apcRow.payload === 'object' ? apcRow.payload : {};
      const prevTracking: WatchlistTrackingMeta =
        basePayload.watchlist_tracking &&
        typeof basePayload.watchlist_tracking === 'object'
          ? basePayload.watchlist_tracking
          : {};

      const trackingStatus = String(
        body.trackingStatus || prevTracking.trackingStatus || 'PENDIENTE_REVISION'
      ).trim();
      const reportedDoi =
        body.reportedDoi !== undefined
          ? cleanDoiValue(body.reportedDoi)
          : prevTracking.reportedDoi ?? null;
      const notes =
        body.notes !== undefined
          ? String(body.notes || '').trim() || null
          : prevTracking.notes ?? null;

      const nextTracking = {
        ...prevTracking,
        trackingStatus,
        reportedDoi,
        notes,
        updatedBy: actorEmail,
        updatedAt: nowIso,
      };

      const isIndexedRecovered = trackingStatus === 'INDEXADO_RECUPERADO';
      const nextPayload: Record<string, unknown> = {
        ...basePayload,
        watchlist_tracking: nextTracking,
      };

      const dbPatch: Record<string, unknown> = {
        payload: nextPayload,
        updated_by: actorEmail,
        updated_at: nowIso,
      };

      if (isIndexedRecovered) {
        const resolvedDoi = reportedDoi || apcRow.scopus_doi || null;
        dbPatch.en_scopus = true;
        dbPatch.en_scopus_afid_unisimon = true;
        dbPatch.scopus_doi = resolvedDoi;
        nextPayload.en_scopus = true;
        nextPayload.en_scopus_afid_unisimon = true;
        if (resolvedDoi) nextPayload.scopus_doi = resolvedDoi;
      }

      const { error: upErr } = await admin
        .from('apc_payments')
        .update(dbPatch)
        .eq('id', id);
      if (upErr) {
        return NextResponse.json({ error: upErr.message }, { status: 500 });
      }

      if (isIndexedRecovered && apcRow.manuscript_id) {
        await admin
          .from('manuscript_dossiers')
          .update({
            in_scopus: true,
            has_unisimon_afid: true,
            scopus_doi: reportedDoi || apcRow.scopus_doi || null,
            pipeline_stage: 'SCOPUS_CON_AFID',
            updated_at: nowIso,
          })
          .eq('id', apcRow.manuscript_id);
      }

      invalidateServerCache(AUDIT_CACHE_NAMESPACES);
      return NextResponse.json({ ok: true, tracking: nextTracking });
    }

    /* ─── 4. Confirmar conciliación bilingüe Traducción ENAGO ↔ Scopus ────── */
    if (action === 'confirm_translation_scopus_match') {
      const orderId = String(body.orderId || '').trim();
      const scopusEid = String(body.scopusEid || '').trim();

      if (!orderId || !scopusEid) {
        return NextResponse.json(
          { error: 'Se requieren orderId y scopusEid.' },
          { status: 400 }
        );
      }

      const [{ data: orderRowData, error: oErr }, { data: pubRowData, error: pErr }] =
        await Promise.all([
          admin
            .from('translation_orders')
            .select('id, manuscript_id, payload')
            .eq('id', orderId)
            .maybeSingle(),
          admin
            .from('scopus_institutional_publications')
            .select(
              'eid, doi, title, journal_name, pub_year, scimago_quartile, cited_by_count'
            )
            .eq('eid', scopusEid)
            .maybeSingle(),
        ]);

      const orderRow = orderRowData as TranslationOrderRow | null;
      const pubRow = pubRowData as ScopusPubRow | null;

      if (oErr || !orderRow) {
        return NextResponse.json(
          { error: 'Orden de traducción no encontrada.' },
          { status: 404 }
        );
      }
      if (pErr || !pubRow) {
        return NextResponse.json(
          { error: 'Publicación Scopus no encontrada en el catálogo institucional.' },
          { status: 404 }
        );
      }

      const confirmedScopus: ConfirmedScopusMeta = {
        eid: pubRow.eid,
        doi: pubRow.doi || null,
        title: pubRow.title,
        journal: pubRow.journal_name || 'Revista Scopus',
        year: Number(pubRow.pub_year || 0),
        quartile: pubRow.scimago_quartile || 'S/C',
        citations: Number(pubRow.cited_by_count || 0),
      };

      // Resolver expediente manuscript_dossiers si ya existe por EID
      let effectiveManuscriptId: string | null = orderRow.manuscript_id || null;
      if (!effectiveManuscriptId) {
        const { data: dosByEidData } = await admin
          .from('manuscript_dossiers')
          .select('id')
          .eq('scopus_eid', pubRow.eid)
          .maybeSingle();
        const dosByEid = dosByEidData as { id?: string } | null;
        if (dosByEid?.id) {
          effectiveManuscriptId = dosByEid.id;
        }
      }

      const basePayload: TranslationOrderPayload =
        orderRow.payload && typeof orderRow.payload === 'object'
          ? orderRow.payload
          : {};
      const prevAudit =
        basePayload.audit_reconciliation &&
        typeof basePayload.audit_reconciliation === 'object'
          ? basePayload.audit_reconciliation
          : {};

      const nextAudit = {
        ...prevAudit,
        status: 'CONCILIADO_SCOPUS',
        unlinked: false,
        trackingStatus: 'PUBLICADO_SCOPUS',
        scopusEid: pubRow.eid,
        reportedDoi: pubRow.doi || prevAudit.reportedDoi || null,
        confirmedScopus,
        confirmedBy: actorEmail,
        confirmedAt: nowIso,
        updatedBy: actorEmail,
        updatedAt: nowIso,
      };

      const nextPayload: Record<string, unknown> = {
        ...basePayload,
        audit_reconciliation: nextAudit,
      };
      if (effectiveManuscriptId) {
        nextPayload.manuscript_id = effectiveManuscriptId;
      }

      const orderUpdate: Record<string, unknown> = {
        payload: nextPayload,
        updated_by: actorEmail,
        updated_at: nowIso,
      };
      if (effectiveManuscriptId) {
        orderUpdate.manuscript_id = effectiveManuscriptId;
      }

      const { error: upOrdErr } = await admin
        .from('translation_orders')
        .update(orderUpdate)
        .eq('id', orderRow.id);
      if (upOrdErr) {
        return NextResponse.json({ error: upOrdErr.message }, { status: 500 });
      }

      await admin
        .from('scopus_institutional_publications')
        .update({ has_enago_support: true })
        .eq('eid', pubRow.eid);

      if (effectiveManuscriptId) {
        await admin
          .from('manuscript_dossiers')
          .update({
            in_scopus: true,
            has_unisimon_afid: true,
            has_translation: true,
            scopus_eid: pubRow.eid,
            scopus_doi: pubRow.doi || null,
            pipeline_stage: 'SCOPUS_CON_AFID',
            updated_at: nowIso,
          })
          .eq('id', effectiveManuscriptId);
      }

      invalidateServerCache(AUDIT_CACHE_NAMESPACES);
      return NextResponse.json({ ok: true, confirmedScopus });
    }

    /* ─── 5. Desvincular conciliación Scopus de una orden de traducción ──── */
    if (action === 'unlink_translation_scopus_match') {
      const orderId = String(body.orderId || '').trim();
      if (!orderId) {
        return NextResponse.json({ error: 'Se requiere orderId.' }, { status: 400 });
      }

      const { data: orderRowData, error: oErr } = await admin
        .from('translation_orders')
        .select('id, payload')
        .eq('id', orderId)
        .maybeSingle();

      const orderRow = orderRowData as TranslationOrderRow | null;
      if (oErr || !orderRow) {
        return NextResponse.json(
          { error: 'Orden de traducción no encontrada.' },
          { status: 404 }
        );
      }

      const basePayload: TranslationOrderPayload =
        orderRow.payload && typeof orderRow.payload === 'object'
          ? orderRow.payload
          : {};
      const prevAudit =
        basePayload.audit_reconciliation &&
        typeof basePayload.audit_reconciliation === 'object'
          ? basePayload.audit_reconciliation
          : {};

      const nextAudit = {
        ...prevAudit,
        status: null,
        unlinked: true,
        scopusEid: null,
        confirmedScopus: null,
        confirmedBy: null,
        confirmedAt: null,
        trackingStatus:
          prevAudit.trackingStatus === 'PUBLICADO_SCOPUS'
            ? 'SIN_GESTION'
            : prevAudit.trackingStatus || 'SIN_GESTION',
        updatedBy: actorEmail,
        updatedAt: nowIso,
      };

      const nextPayload: Record<string, unknown> = {
        ...basePayload,
        audit_reconciliation: nextAudit,
      };

      const { error: upErr } = await admin
        .from('translation_orders')
        .update({
          payload: nextPayload,
          updated_by: actorEmail,
          updated_at: nowIso,
        })
        .eq('id', orderRow.id);

      if (upErr) {
        return NextResponse.json({ error: upErr.message }, { status: 500 });
      }

      invalidateServerCache(AUDIT_CACHE_NAMESPACES);
      return NextResponse.json({ ok: true });
    }

    /* ─── 6. Actualizar seguimiento/clasificación de orden de traducción ─── */
    if (action === 'update_translation_audit_case') {
      const orderId = String(body.orderId || '').trim();
      if (!orderId) {
        return NextResponse.json({ error: 'Se requiere orderId.' }, { status: 400 });
      }

      const { data: orderRowData, error: oErr } = await admin
        .from('translation_orders')
        .select('id, payload')
        .eq('id', orderId)
        .maybeSingle();

      const orderRow = orderRowData as TranslationOrderRow | null;
      if (oErr || !orderRow) {
        return NextResponse.json(
          { error: 'Orden de traducción no encontrada.' },
          { status: 404 }
        );
      }

      const basePayload: TranslationOrderPayload =
        orderRow.payload && typeof orderRow.payload === 'object'
          ? orderRow.payload
          : {};
      const prevAudit =
        basePayload.audit_reconciliation &&
        typeof basePayload.audit_reconciliation === 'object'
          ? basePayload.audit_reconciliation
          : {};

      const allowedScopes = new Set<string>([
        'MANUSCRITO_DOCENTE',
        'PROPIA_REVISTA_OJS',
        'DOCUMENTO_INSTITUCIONAL',
        'HISTORICO_SIN_TITULO',
      ]);

      let nextScopeOverride = prevAudit.scopeOverride ?? null;
      if (body.scopeOverride !== undefined) {
        const rawScope = String(body.scopeOverride || '').trim();
        nextScopeOverride = allowedScopes.has(rawScope) ? rawScope : null;
      }

      const nextTrackingStatus =
        body.trackingStatus !== undefined
          ? String(body.trackingStatus || 'SIN_GESTION').trim()
          : prevAudit.trackingStatus || 'SIN_GESTION';

      const nextReportedDoi =
        body.reportedDoi !== undefined
          ? cleanDoiValue(body.reportedDoi)
          : prevAudit.reportedDoi ?? null;

      const nextNotes =
        body.notes !== undefined
          ? String(body.notes || '').trim() || null
          : prevAudit.notes ?? null;

      const nextAudit = {
        ...prevAudit,
        scopeOverride: nextScopeOverride,
        trackingStatus: nextTrackingStatus,
        reportedDoi: nextReportedDoi,
        notes: nextNotes,
        updatedBy: actorEmail,
        updatedAt: nowIso,
      };

      const nextPayload: Record<string, unknown> = {
        ...basePayload,
        audit_reconciliation: nextAudit,
      };

      const { error: upErr } = await admin
        .from('translation_orders')
        .update({
          payload: nextPayload,
          updated_by: actorEmail,
          updated_at: nowIso,
        })
        .eq('id', orderRow.id);

      if (upErr) {
        return NextResponse.json({ error: upErr.message }, { status: 500 });
      }

      invalidateServerCache(AUDIT_CACHE_NAMESPACES);
      return NextResponse.json({ ok: true, auditReconciliation: nextAudit });
    }

    /* ─── 7. Conciliación Semántica Bilingüe asistida por Gemini 2.5 Flash ─ */
    if (action === 'ai_match_translations') {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return NextResponse.json(
          { error: 'GEMINI_API_KEY no configurada en el servidor.' },
          { status: 500 }
        );
      }

      const [ordersAll, scopusPubsAll, researchersAll] = await Promise.all([
        fetchAllPgRows<TranslationOrderRow>(
          admin,
          'translation_orders',
          'id, assignment_number, year, researcher_id, manuscript_id, researcher_team, investigador_estandarizado, cedula, researcher_email, manuscript_title, journal, fee_usd, fee_cop_estimado, status, notes, payload'
        ),
        fetchAllPgRows<ScopusPubRow>(
          admin,
          'scopus_institutional_publications',
          'eid, doi, title, journal_name, pub_year, scimago_quartile, cited_by_count, unisimon_author_ids, unisimon_author_names, auth_keywords, abstract_text'
        ),
        fetchAllPgRows<ResearcherRow>(
          admin,
          'researchers',
          'id, doc_id, doc_id_alt, name, legal_name, email, scopus_author_id, scopus_author_ids'
        ),
      ]);

      const resById = new Map<string, ResearcherRow>();
      const resByCedula = new Map<string, ResearcherRow>();
      const resByEmail = new Map<string, ResearcherRow>();
      const resByName = new Map<string, ResearcherRow>();
      for (const r of researchersAll) {
        resById.set(r.id, r);
        const c1 = cleanDigits(r.doc_id);
        const c2 = cleanDigits(r.doc_id_alt);
        if (c1) resByCedula.set(c1, r);
        if (c2) resByCedula.set(c2, r);
        if (r.email) resByEmail.set(normKey(r.email), r);
        if (r.name) resByName.set(normKey(r.name), r);
        if (r.legal_name) resByName.set(normKey(r.legal_name), r);
      }

      const scopusPubByEid = new Map<string, ScopusPubRow>();
      const pubsByAuId = new Map<string, ScopusAuthorPubLike[]>();
      const pubsByAuthorName = new Map<string, ScopusAuthorPubLike[]>();
      for (const pub of scopusPubsAll) {
        if (!pub?.eid) continue;
        scopusPubByEid.set(pub.eid, pub);
        for (const rawAu of Array.isArray(pub.unisimon_author_ids)
          ? pub.unisimon_author_ids
          : []) {
          const c = cleanDigits(rawAu);
          if (!c) continue;
          if (!pubsByAuId.has(c)) pubsByAuId.set(c, []);
          pubsByAuId.get(c)!.push(pub);
        }
        for (const rawNm of Array.isArray(pub.unisimon_author_names)
          ? pub.unisimon_author_names
          : []) {
          const k = normKey(rawNm);
          if (!k) continue;
          if (!pubsByAuthorName.has(k)) pubsByAuthorName.set(k, []);
          pubsByAuthorName.get(k)!.push(pub);
        }
      }

      const requestedIds = Array.isArray(body?.orderIds)
        ? new Set(body.orderIds.map((x: unknown) => String(x)))
        : null;

      const eligibleBatch: Array<{
        order: TranslationOrderRow;
        authorName: string;
        candidatesForPrompt: ScopusAuthorPubLike[];
        alreadyEvaluated: boolean;
        feeCOP: number;
      }> = [];

      for (const o of ordersAll) {
        if (String(o.status || '').trim() === 'Cancelado') continue;
        if (requestedIds && !requestedIds.has(String(o.id))) continue;
        if (classifyTranslationScope(o) !== 'MANUSCRITO_DOCENTE') continue;

        const basePayload: TranslationOrderPayload =
          o.payload && typeof o.payload === 'object' ? o.payload : {};
        if (basePayload?.audit_reconciliation?.status === 'CONCILIADO_SCOPUS') {
          continue;
        }

        const c = cleanDigits(
          o.cedula || basePayload.cedula || basePayload.docente_id
        );
        const n1 = cleanAuthorLabel(o.investigador_estandarizado);
        const n2 = cleanAuthorLabel(o.researcher_team);
        const matchedRes =
          (o.researcher_id && resById.get(o.researcher_id)) ||
          (c && resByCedula.get(c)) ||
          (o.researcher_email && resByEmail.get(normKey(o.researcher_email))) ||
          (n1 && resByName.get(normKey(n1))) ||
          (n2 && resByName.get(normKey(n2))) ||
          null;

        const minYr = Number(o.year || 2021);
        const authorPubMap = new Map<string, ScopusAuthorPubLike>();

        const auIds = new Set<string>();
        const pAu = cleanDigits(basePayload.scopus_author_id);
        if (pAu) auIds.add(pAu);
        const rAu = cleanDigits(matchedRes?.scopus_author_id);
        if (rAu) auIds.add(rAu);
        for (const extra of Array.isArray(matchedRes?.scopus_author_ids)
          ? matchedRes.scopus_author_ids
          : []) {
          const cleanEx = cleanDigits(extra);
          if (cleanEx) auIds.add(cleanEx);
        }
        for (const auId of auIds) {
          for (const p of pubsByAuId.get(auId) || []) {
            if (Number(p.pub_year || 0) >= minYr) authorPubMap.set(p.eid, p);
          }
        }

        const nameKeys = [
          matchedRes?.name ? normKey(matchedRes.name) : '',
          matchedRes?.legal_name ? normKey(matchedRes.legal_name) : '',
          n1 ? normKey(n1) : '',
          n2 ? normKey(n2) : '',
        ].filter(Boolean);
        for (const nk of nameKeys) {
          for (const p of pubsByAuthorName.get(nk) || []) {
            if (Number(p.pub_year || 0) >= minYr) authorPubMap.set(p.eid, p);
          }
        }

        const allAuthorPubs = Array.from(authorPubMap.values());
        if (allAuthorPubs.length === 0) continue;

        // Pre-ordenar hasta 10 publicaciones más cercanas del autor para optimizar ventana de contexto
        const lexicalRanked = matchTranslationToAuthorScopus(o, allAuthorPubs);
        const topEids = new Set(lexicalRanked.candidates.map((cm) => cm.eid));
        const orderedPubs: ScopusAuthorPubLike[] = [
          ...lexicalRanked.candidates
            .map((cm) => authorPubMap.get(cm.eid))
            .filter((p): p is ScopusAuthorPubLike => Boolean(p)),
          ...allAuthorPubs
            .filter((p) => !topEids.has(p.eid))
            .sort((a, b) => Number(b.pub_year || 0) - Number(a.pub_year || 0)),
        ].slice(0, 10);

        const feeCOP =
          Number(o.fee_cop_estimado) || Math.round(Number(o.fee_usd || 0) * 3950);
        const alreadyEvaluated = Boolean(
          basePayload?.ai_scopus_suggestion || basePayload?.ai_scopus_evaluated_at
        );

        eligibleBatch.push({
          order: o,
          authorName:
            o.investigador_estandarizado ||
            matchedRes?.name ||
            n2 ||
            'Investigador Unisimón',
          candidatesForPrompt: orderedPubs,
          alreadyEvaluated,
          feeCOP,
        });
      }

      // Priorizar las aún no evaluadas por IA y las de mayor cuantía COP (máx. 15)
      eligibleBatch.sort((a, b) => {
        if (a.alreadyEvaluated !== b.alreadyEvaluated) {
          return a.alreadyEvaluated ? 1 : -1;
        }
        return b.feeCOP - a.feeCOP;
      });

      const batch = eligibleBatch.slice(0, 15);
      if (batch.length === 0) {
        return NextResponse.json({
          ok: true,
          evaluatedCount: 0,
          matchedCount: 0,
          suggestions: [],
          message:
            'No hay órdenes nominales pendientes con publicaciones elegibles del autor en Scopus.',
        });
      }

      const promptPayload = batch.map((item) => ({
        orderId: String(item.order.id),
        orderYear: Number(item.order.year || 2024),
        author: item.authorName,
        enagoTitle: String(item.order.manuscript_title || ''),
        targetJournal: item.order.journal || null,
        scopusCandidates: item.candidatesForPrompt.map((p) => ({
          eid: p.eid,
          year: p.pub_year,
          title: p.title,
          journal: p.journal_name || null,
          keywords: p.auth_keywords ? String(p.auth_keywords).slice(0, 220) : null,
          abstractSnippet: p.abstract_text
            ? String(p.abstract_text).slice(0, 380)
            : null,
        })),
      }));

      const promptText = [
        'Eres un auditor bibliométrico experto de la Universidad Simón Bolívar (Colombia).',
        'Para cada encargo de traducción/edición científica ENAGO (`enagoTitle`, usualmente en español o borrador inicial en inglés), evalúa si corresponde al mismo manuscrito científico publicado posteriormente en Elsevier Scopus dentro de `scopusCandidates` del mismo autor.',
        'Ten en cuenta traducción académica Español ↔ Inglés y posibles reformulaciones o recortes de título sugeridos por pares evaluadores (verificando población, método, patología/fenómeno, región geográfica o palabras clave en `abstractSnippet` y `keywords`).',
        'Si ninguno de los candidatos corresponde realmente al mismo estudio, devuelve `matchedEid: null` y `confidence: 0`.',
        'Devuelve EXCLUSIVAMENTE un arreglo JSON válido (sin bloques markdown) con la forma exacta:',
        '`Array<{ "orderId": string, "matchedEid": string | null, "confidence": number, "reason": string }>`',
        'donde `confidence` es un entero entre 0 y 100 y `reason` explica brevemente en español (máx. 160 caracteres) la equivalencia hallada.',
        '',
        'Lote a evaluar:',
        JSON.stringify(promptPayload),
      ].join('\n');

      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{ role: 'user', parts: [{ text: promptText }] }],
        config: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          maxOutputTokens: 4096,
        },
      });

      const rawText =
        (typeof response.text === 'string' ? response.text : '') ||
        response.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('') ||
        '[]';

      const cleanJsonText = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      let parsedResults: Array<{
        orderId: string;
        matchedEid: string | null;
        confidence: number;
        reason: string;
      }> = [];

      try {
        const parsed: unknown = JSON.parse(cleanJsonText);
        if (Array.isArray(parsed)) {
          parsedResults = parsed as Array<{
            orderId: string;
            matchedEid: string | null;
            confidence: number;
            reason: string;
          }>;
        }
      } catch (parseErr: unknown) {
        console.error('[ai_match_translations] Error parseando JSON Gemini:', parseErr);
        return NextResponse.json(
          { error: 'La respuesta del modelo IA no tuvo formato JSON válido.' },
          { status: 502 }
        );
      }

      const batchById = new Map(batch.map((b) => [String(b.order.id), b]));
      let matchedCount = 0;
      const persistedSuggestions: Array<{
        orderId: string;
        matchedEid: string;
        confidence: number;
        reason: string;
      }> = [];

      for (const item of parsedResults) {
        const oid = String(item?.orderId || '').trim();
        const entry = batchById.get(oid);
        if (!entry) continue;

        const mEid = item?.matchedEid ? String(item.matchedEid).trim() : null;
        const conf = Math.max(
          0,
          Math.min(100, Math.round(Number(item?.confidence || 0)))
        );
        const reason = String(item?.reason || '').trim();

        const validCandidateEid = Boolean(
          mEid &&
            scopusPubByEid.has(mEid) &&
            entry.candidatesForPrompt.some((c) => c.eid === mEid)
        );

        const prevPayload: TranslationOrderPayload =
          entry.order.payload && typeof entry.order.payload === 'object'
            ? entry.order.payload
            : {};

        if (validCandidateEid && mEid && conf >= 50) {
          const aiSuggestionObj = {
            matchedEid: mEid,
            confidence: conf,
            reason,
            evaluatedAt: nowIso,
            evaluatedBy: actorEmail,
          };
          const nextPayload: Record<string, unknown> = {
            ...prevPayload,
            ai_scopus_suggestion: aiSuggestionObj,
            ai_scopus_evaluated_at: nowIso,
          };
          await admin
            .from('translation_orders')
            .update({
              payload: nextPayload,
              updated_by: actorEmail,
              updated_at: nowIso,
            })
            .eq('id', oid);

          matchedCount += 1;
          persistedSuggestions.push({
            orderId: oid,
            matchedEid: mEid,
            confidence: conf,
            reason,
          });
        } else {
          const nextPayload: Record<string, unknown> = {
            ...prevPayload,
            ai_scopus_evaluated_at: nowIso,
          };
          await admin
            .from('translation_orders')
            .update({
              payload: nextPayload,
              updated_at: nowIso,
            })
            .eq('id', oid);
        }
      }

      invalidateServerCache(AUDIT_CACHE_NAMESPACES);
      return NextResponse.json({
        ok: true,
        evaluatedCount: batch.length,
        matchedCount,
        suggestions: persistedSuggestions,
      });
    }

    /* ─── 8. Cruce en Vivo con Dimensions AI (Watchlist APC + ENAGO Pre-Scopus) ─ */
    if (action === 'sync_dimensions_audit') {
      const result = await syncAuditoriaWithDimensionsLive(admin);
      invalidateServerCache(AUDIT_CACHE_NAMESPACES);
      return NextResponse.json({
        ok: true,
        result,
      });
    }

    /* ─── 9. Cazador Global de Fugas de Filiación AF-ID en Planta Docente ──── */
    if (action === 'hunt_global_afid_leaks') {
      const maxBatches =
        typeof body.maxBatches === 'number' && body.maxBatches > 0
          ? Math.floor(body.maxBatches)
          : undefined;
      const result = await huntGlobalUnisimonAfidLeaks(admin, {
        maxBatches,
        updatedBy: actorEmail,
      });
      invalidateServerCache(AUDIT_CACHE_NAMESPACES);
      return NextResponse.json({
        ok: true,
        result,
      });
    }

    /* ─── 10. Ejecutar Vigía Semanal de Retorno bajo demanda ───────────────── */
    if (action === 'run_vigia_retorno_now') {
      const result = await runWeeklyVigiaRetorno(admin, 'manual', actorEmail);
      invalidateServerCache(AUDIT_CACHE_NAMESPACES);
      return NextResponse.json({
        ok: true,
        result,
      });
    }

    /* ─── 11. Enviar Recordatorio Institucional en 1 Clic a Docente ────────── */
    if (action === 'send_return_reminder') {
      const rawKind = String(body.kind || '').trim();
      if (rawKind !== 'apc' && rawKind !== 'traduccion') {
        return NextResponse.json(
          { error: 'Tipo de recordatorio inválido (apc | traduccion).' },
          { status: 400 }
        );
      }
      const recordId = String(
        body.recordId || body.id || body.orderId || ''
      ).trim();
      if (!recordId) {
        return NextResponse.json(
          { error: 'Falta identificador del registro a recordar.' },
          { status: 400 }
        );
      }
      const actorName = String(
        caller.profile?.full_name ||
          caller.email ||
          'Coordinación de Proyectos · Publicaciones'
      );
      const reminderResult = await sendReturnFollowupReminder(admin, {
        kind: rawKind,
        recordId,
        actorName,
        actorEmail,
      });
      invalidateServerCache(AUDIT_CACHE_NAMESPACES);
      return NextResponse.json(reminderResult);
    }

    return NextResponse.json({ error: 'Acción no válida' }, { status: 400 });
  } catch (err: unknown) {
    console.error('[POST /api/auditoria-retorno] Error:', err);
    return NextResponse.json(
      {
        error: getErrorMessage(err, 'Error procesando operación de auditoría'),
      },
      { status: 500 }
    );
  }
}
