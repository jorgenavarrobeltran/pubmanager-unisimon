import { NextRequest, NextResponse } from 'next/server';
import {
  fetchAllPgRows,
  getRelationalAdminClient,
} from '@/lib/docentesRelationalEngine';
import { getOrComputeServerCache } from '@/lib/fastModuleCache';
import {
  computeJournalDiscontinuationRisk,
  type JournalPredictiveRiskResult,
} from '@/lib/journalDiscontinuationPredictor';
import {
  getScimagoMemoryIndex,
  type ScimagoCategoryQuartile,
  type ScimagoJournalRecord,
} from '@/lib/scimagoEngine';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import {
  OFFICIAL_UNISIMON_FACULTIES,
  normalizeUnisimonFaculty,
} from '@/lib/unisimonFaculties';

/* ─── Contratos Públicos del Endpoint ────────────────────────────────────── */

export interface ActiveRadarJournalItem {
  journalKey: string;
  title: string;
  publisher: string | null;
  issn: string | null;
  quartile: string;
  unisimonTotalDocs: number;
  unisimonRecentDocs: number;
  unisimonRecentApcCount: number;
  unisimonCitations: number;
  topFaculties: string[];
  totalDocsYear: number | null;
  volumeSurgeRatio: number | null;
  predictiveRisk: JournalPredictiveRiskResult;
  totalDocs3Years?: number | null;
  sjr?: number | null;
  openAccess?: boolean;
  openAccessDiamond?: boolean;
  categories?: string[];
  scopusUrl?: string | null;
  scimagoUrl?: string | null;
}

export interface DiscontinuedCatalogItem {
  sourceKey: string;
  sourceId: string | null;
  officialTitle: string;
  publisher: string | null;
  issns: string[];
  status: 'DESCONTINUADA_SCOPUS' | 'NO_INDEXADA_SCOPUS';
  discontinuedDateLabel: string | null;
  statusReason: string | null;
  hijackAlert: string | null;
  unisimonIndexedPreCutoffDocs: number;
  unisimonUnindexedApcCount: number;
  unisimonCitations: number;
  lastUnisimonYear: number | null;
}

export interface JournalRiskRadarSummary {
  activeAuditedCount: number;
  nivelXCount: number;
  volumeSurgeCount: number;
  highConcentrationCount: number;
  discontinuedCatalogCount: number;
  totalHistoricalPreCutoffDocs: number;
  totalUnindexedApcBounced: number;
}

export interface JournalRiskRadarPayload {
  updatedAt: string;
  summary: JournalRiskRadarSummary;
  activeRadarJournals: ActiveRadarJournalItem[];
  discontinuedCatalog: DiscontinuedCatalogItem[];
}

/* ─── Interfaces Estrictas de Filas PostgreSQL ───────────────────────────── */

interface ScopusSourceCoverageAuditDbRow {
  source_key: string;
  source_id?: string | null;
  official_title: string;
  publisher?: string | null;
  issns?: string[] | null;
  aggregation_type?: string | null;
  status: string;
  coverage_start_year?: number | null;
  coverage_end_year?: number | null;
  max_citescore_year?: number | null;
  discontinued_date_label?: string | null;
  status_reason?: string | null;
  hijack_alert?: string | null;
}

interface ScopusInstitutionalPubDbRow {
  eid: string;
  journal_name?: string | null;
  issn?: string | null;
  e_issn?: string | null;
  pub_year?: number | null;
  subtype?: string | null;
  cited_by_count?: number | null;
  faculty_name?: string | null;
  scimago_quartile?: string | null;
  has_apc_support?: boolean | null;
}

interface ApcJournalAuditPayloadMeta {
  officialTitle?: string | null;
  publisher?: string | null;
  issns?: string[] | null;
  sourceId?: string | null;
  status?: string | null;
  discontinuedDateLabel?: string | null;
  statusReason?: string | null;
  hijackAlert?: string | null;
}

interface ApcPaymentPayload {
  scopus_journal_audit?: ApcJournalAuditPayloadMeta | null;
}

interface ApcPaymentDbRow {
  year?: number | null;
  facultad?: string | null;
  revista?: string | null;
  issn?: string | null;
  cuartil?: string | null;
  en_scopus?: boolean | null;
  es_proyectado?: boolean | null;
  estado_final?: string | null;
  estado_solicitud?: string | null;
  payload?: ApcPaymentPayload | null;
}

interface ScimagoJournalFallbackDbRow {
  source_id: string;
  global_rank?: number | null;
  title: string;
  issns?: string[] | null;
  publisher?: string | null;
  open_access?: boolean | null;
  open_access_diamond?: boolean | null;
  sjr?: number | null;
  best_quartile?: string | null;
  h_index?: number | null;
  total_docs_year?: number | null;
  total_docs_3years?: number | null;
  cites_per_doc_2y?: number | null;
  country?: string | null;
  coverage?: string | null;
  categories?: ScimagoCategoryQuartile[] | null;
  year?: number | null;
}

/* ─── Utilidades Puras de Normalización ──────────────────────────────────── */

const OFFICIAL_FACULTY_SET = new Set<string>(OFFICIAL_UNISIMON_FACULTIES);
const QUARTILE_RANK: Record<string, number> = {
  Q1: 4,
  Q2: 3,
  Q3: 2,
  Q4: 1,
  'S/C': 0,
};

function normalizeAsciiTitle(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanIssn8(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = String(raw).toUpperCase().replace(/[^0-9X]/g, '');
  if (!cleaned || /^0+$/.test(cleaned)) return null;
  if (cleaned.length === 8) return cleaned;
  if (cleaned.length === 7) return `0${cleaned}`;
  return null;
}

function formatIssnHyphenated(compact8: string): string {
  const clean = cleanIssn8(compact8);
  if (!clean) return compact8;
  return `${clean.slice(0, 4)}-${clean.slice(4)}`;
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

function isExcludedApcStatus(status?: string | null): boolean {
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

function normalizeQuartileCode(
  raw?: string | null
): 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C' {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'Q1' || s === 'Q2' || s === 'Q3' || s === 'Q4') return s;
  return 'S/C';
}

function pickBetterQuartile(
  current: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C',
  candidate: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C'
): 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C' {
  return (QUARTILE_RANK[candidate] ?? 0) > (QUARTILE_RANK[current] ?? 0)
    ? candidate
    : current;
}

function parseMaxCoverageYear(cov?: string | null): number | null {
  if (!cov) return null;
  const lower = cov.toLowerCase();
  if (lower.includes('ongoing') || lower.includes('present')) return 9999;
  const years = cov.match(/\b(19|20)\d{2}\b/g);
  if (!years || years.length === 0) return null;
  let maxYr = 0;
  for (const y of years) {
    const n = parseInt(y, 10);
    if (n > maxYr) maxYr = n;
  }
  return maxYr > 0 ? maxYr : null;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

/* ─── Acumulador Interno de Revistas Activas ─────────────────────────────── */

interface ActiveJournalAccumulator {
  journalKey: string;
  scRec: ScimagoJournalRecord | null;
  fallbackTitle: string;
  fallbackPublisher: string | null;
  issnsSet: Set<string>;
  fallbackQuartile: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C';
  hijackAlert: string | null;
  hasVigenteAuditFlag: boolean;
  unisimonTotalDocs: number;
  unisimonDocs2022_2026: number;
  unisimonRecentDocs: number; // 2023–2026
  unisimonApc2022_2026: number;
  unisimonRecentApcCount: number; // 2024–2026 (incluidos en tránsito)
  unisimonCitations: number;
  facultyCounts: Map<string, number>;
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

    const forceRefresh = new URL(req.url).searchParams.get('refresh') === '1';

    const payload = await getOrComputeServerCache<JournalRiskRadarPayload>(
      'journal-risk-radar',
      'v1',
      async () => {
        const admin = getRelationalAdminClient();

        const [coverageAuditRows, scopusPubsAll, apcAll, memIndex] =
          await Promise.all([
            fetchAllPgRows<ScopusSourceCoverageAuditDbRow>(
              admin,
              'scopus_source_coverage_audit',
              '*'
            ),
            fetchAllPgRows<ScopusInstitutionalPubDbRow>(
              admin,
              'scopus_institutional_publications',
              'eid, journal_name, issn, e_issn, pub_year, subtype, cited_by_count, faculty_name, scimago_quartile, has_apc_support'
            ),
            fetchAllPgRows<ApcPaymentDbRow>(
              admin,
              'apc_payments',
              'year, facultad, revista, issn, cuartil, en_scopus, es_proyectado, estado_final, estado_solicitud, payload'
            ),
            getScimagoMemoryIndex(),
          ]);

        // Resolver índice SCImago en memoria (con fallback directo a tabla scimago_journals si fuera nulo)
        let scimagoYear = memIndex?.year ?? 2025;
        const scimagoByIssn = new Map<string, ScimagoJournalRecord>(
          memIndex ? memIndex.byIssn : []
        );
        const scimagoByTitle = new Map<string, ScimagoJournalRecord>(
          memIndex ? memIndex.byTitle : []
        );

        if (!memIndex) {
          const fallbackRows = await fetchAllPgRows<ScimagoJournalFallbackDbRow>(
            admin,
            'scimago_journals',
            'source_id, global_rank, title, issns, publisher, best_quartile, total_docs_year, total_docs_3years, open_access, open_access_diamond, categories, coverage, sjr, h_index, cites_per_doc_2y, country, year'
          );
          for (const r of fallbackRows) {
            if (r.year && r.year > 0) scimagoYear = r.year;
            const rec: ScimagoJournalRecord = {
              sid: r.source_id,
              r: Number(r.global_rank || 0),
              t: r.title,
              i: Array.isArray(r.issns) ? r.issns : [],
              p: r.publisher || '',
              oa: Boolean(r.open_access),
              oad: Boolean(r.open_access_diamond),
              sjr: r.sjr != null ? Number(r.sjr) : null,
              q: normalizeQuartileCode(r.best_quartile),
              h: Number(r.h_index || 0),
              d1: Number(r.total_docs_year || 0),
              d3: Number(r.total_docs_3years || 0),
              c2: r.cites_per_doc_2y != null ? Number(r.cites_per_doc_2y) : null,
              co: r.country || '',
              cov: r.coverage || '',
              cats: Array.isArray(r.categories) ? r.categories : [],
            };
            for (const code of rec.i) {
              const c8 = cleanIssn8(code);
              if (c8 && !scimagoByIssn.has(c8)) scimagoByIssn.set(c8, rec);
            }
            const tKey = normalizeAsciiTitle(rec.t);
            if (tKey && !scimagoByTitle.has(tKey)) scimagoByTitle.set(tKey, rec);
          }
        }

        // 1. Inicializar las 52 fuentes del catálogo de cobertura excluida / descontinuada
        const catalogByKey = new Map<string, DiscontinuedCatalogItem>();
        const discOnlyByIssn = new Map<string, DiscontinuedCatalogItem>();
        const discOnlyByNormTitle = new Map<string, DiscontinuedCatalogItem>();
        const excludedBySourceId = new Map<string, DiscontinuedCatalogItem>();
        const excludedByIssn = new Map<string, DiscontinuedCatalogItem>();
        const excludedByNormTitle = new Map<string, DiscontinuedCatalogItem>();

        const journalAuditByIssn = new Map<string, ApcJournalAuditPayloadMeta>();
        const journalAuditByTitle = new Map<string, ApcJournalAuditPayloadMeta>();

        for (const row of apcAll) {
          const ja = row?.payload?.scopus_journal_audit;
          if (!ja) continue;
          for (const rawIssn of Array.isArray(ja.issns) ? ja.issns : []) {
            const c8 = cleanIssn8(rawIssn);
            if (c8 && !journalAuditByIssn.has(c8)) {
              journalAuditByIssn.set(c8, ja);
            }
          }
          const rawRevLower = String(row.revista || '').trim().toLowerCase();
          if (rawRevLower) journalAuditByTitle.set(rawRevLower, ja);
          const offLower = String(ja.officialTitle || '').trim().toLowerCase();
          if (offLower) journalAuditByTitle.set(offLower, ja);
          const offNorm = normalizeAsciiTitle(ja.officialTitle);
          if (offNorm) journalAuditByTitle.set(offNorm, ja);
        }

        for (const auditRow of coverageAuditRows) {
          const cleanCodes = extractAuditIssnArray(auditRow.issns);
          const formattedIssns = cleanCodes.map((c) => formatIssnHyphenated(c));
          const synthesizedJa: ApcJournalAuditPayloadMeta = {
            officialTitle: auditRow.official_title,
            publisher: auditRow.publisher ?? null,
            issns: formattedIssns,
            sourceId: auditRow.source_id ?? null,
            status: auditRow.status,
            discontinuedDateLabel: auditRow.discontinued_date_label ?? null,
            statusReason: auditRow.status_reason ?? null,
            hijackAlert: auditRow.hijack_alert ?? null,
          };

          for (const code of cleanCodes) {
            if (!journalAuditByIssn.has(code)) {
              journalAuditByIssn.set(code, synthesizedJa);
            }
          }
          const lowerOff = String(auditRow.official_title || '').trim().toLowerCase();
          if (lowerOff && !journalAuditByTitle.has(lowerOff)) {
            journalAuditByTitle.set(lowerOff, synthesizedJa);
          }
          const normOff = normalizeAsciiTitle(auditRow.official_title);
          if (normOff && !journalAuditByTitle.has(normOff)) {
            journalAuditByTitle.set(normOff, synthesizedJa);
          }

          if (
            auditRow.status !== 'DESCONTINUADA_SCOPUS' &&
            auditRow.status !== 'NO_INDEXADA_SCOPUS'
          ) {
            continue;
          }

          const item: DiscontinuedCatalogItem = {
            sourceKey: auditRow.source_key,
            sourceId: auditRow.source_id ?? null,
            officialTitle: auditRow.official_title,
            publisher: auditRow.publisher ?? null,
            issns: formattedIssns,
            status: auditRow.status,
            discontinuedDateLabel: auditRow.discontinued_date_label ?? null,
            statusReason: auditRow.status_reason ?? null,
            hijackAlert: auditRow.hijack_alert ?? null,
            unisimonIndexedPreCutoffDocs: 0,
            unisimonUnindexedApcCount: 0,
            unisimonCitations: 0,
            lastUnisimonYear: null,
          };

          catalogByKey.set(item.sourceKey, item);
          if (item.sourceId) {
            excludedBySourceId.set(String(item.sourceId), item);
          }
          for (const code of cleanCodes) {
            if (!excludedByIssn.has(code)) {
              excludedByIssn.set(code, item);
            }
            if (
              item.status === 'DESCONTINUADA_SCOPUS' &&
              !discOnlyByIssn.has(code)
            ) {
              discOnlyByIssn.set(code, item);
            }
          }
          if (normOff.length >= 3) {
            if (!excludedByNormTitle.has(normOff)) {
              excludedByNormTitle.set(normOff, item);
            }
            if (
              item.status === 'DESCONTINUADA_SCOPUS' &&
              !discOnlyByNormTitle.has(normOff)
            ) {
              discOnlyByNormTitle.set(normOff, item);
            }
          }
        }

        // 2. Mapa unificado de revistas ACTIVAS
        const activeMap = new Map<string, ActiveJournalAccumulator>();
        const seenIssnToActiveKey = new Map<string, string>();
        const seenTitleToActiveKey = new Map<string, string>();

        const getOrCreateActiveAccumulator = (params: {
          issns: string[];
          rawTitle: string | null | undefined;
          rawPublisher?: string | null;
          hijackAlert?: string | null;
          hasVigenteAuditFlag?: boolean;
        }): ActiveJournalAccumulator | null => {
          const cleanTitle = String(params.rawTitle || '').trim();
          const normTitle = normalizeAsciiTitle(cleanTitle);
          if (params.issns.length === 0 && normTitle.length < 3) {
            return null;
          }

          // Excluir cualquier fuente que ya esté en el catálogo de descontinuadas / no indexadas
          for (const code of params.issns) {
            if (excludedByIssn.has(code)) return null;
          }
          if (normTitle.length >= 3 && excludedByNormTitle.has(normTitle)) {
            return null;
          }

          // Resolver en SCImago Master Index
          let scRec: ScimagoJournalRecord | null = null;
          for (const code of params.issns) {
            const hit = scimagoByIssn.get(code);
            if (hit) {
              scRec = hit;
              break;
            }
          }
          if (!scRec && normTitle.length >= 3) {
            scRec = scimagoByTitle.get(normTitle) ?? null;
          }

          // Verificar de nuevo contra el escudo usando los ISSNs/título oficiales de SCImago
          if (scRec) {
            if (scRec.sid && excludedBySourceId.has(scRec.sid)) return null;
            for (const code of scRec.i) {
              const c8 = cleanIssn8(code);
              if (c8 && excludedByIssn.has(c8)) return null;
            }
            const scNormTitle = normalizeAsciiTitle(scRec.t);
            if (scNormTitle && excludedByNormTitle.has(scNormTitle)) return null;
          }

          let key: string | undefined;
          if (scRec) {
            key = scRec.sid
              ? `sid:${scRec.sid}`
              : `issn:${scRec.i[0] || normTitle}`;
          } else {
            for (const code of params.issns) {
              const existingKey = seenIssnToActiveKey.get(code);
              if (existingKey) {
                key = existingKey;
                break;
              }
            }
            if (!key && normTitle) {
              key = seenTitleToActiveKey.get(normTitle);
            }
            if (!key) {
              key =
                params.issns.length > 0
                  ? `issn:${params.issns[0]}`
                  : `title:${normTitle}`;
            }
          }

          let acc = activeMap.get(key);
          if (!acc) {
            acc = {
              journalKey: key,
              scRec,
              fallbackTitle: scRec?.t || cleanTitle || 'Revista científica',
              fallbackPublisher:
                scRec?.p || (params.rawPublisher?.trim() || null),
              issnsSet: new Set<string>(),
              fallbackQuartile: scRec?.q || 'S/C',
              hijackAlert: params.hijackAlert || null,
              hasVigenteAuditFlag: Boolean(params.hasVigenteAuditFlag),
              unisimonTotalDocs: 0,
              unisimonDocs2022_2026: 0,
              unisimonRecentDocs: 0,
              unisimonApc2022_2026: 0,
              unisimonRecentApcCount: 0,
              unisimonCitations: 0,
              facultyCounts: new Map<string, number>(),
            };
            activeMap.set(key, acc);
          } else {
            if (!acc.scRec && scRec) {
              acc.scRec = scRec;
              acc.fallbackTitle = scRec.t || acc.fallbackTitle;
              acc.fallbackPublisher = scRec.p || acc.fallbackPublisher;
              acc.fallbackQuartile = pickBetterQuartile(
                acc.fallbackQuartile,
                scRec.q
              );
            }
            if (!acc.fallbackPublisher && params.rawPublisher?.trim()) {
              acc.fallbackPublisher = params.rawPublisher.trim();
            }
            if (!acc.hijackAlert && params.hijackAlert) {
              acc.hijackAlert = params.hijackAlert;
            }
            if (params.hasVigenteAuditFlag) {
              acc.hasVigenteAuditFlag = true;
            }
          }

          for (const code of params.issns) {
            acc.issnsSet.add(code);
            seenIssnToActiveKey.set(code, key);
          }
          if (scRec) {
            for (const code of scRec.i) {
              const c8 = cleanIssn8(code);
              if (c8) {
                acc.issnsSet.add(c8);
                seenIssnToActiveKey.set(c8, key);
              }
            }
            const scNorm = normalizeAsciiTitle(scRec.t);
            if (scNorm) seenTitleToActiveKey.set(scNorm, key);
          }
          if (normTitle) {
            seenTitleToActiveKey.set(normTitle, key);
          }

          return acc;
        };

        // 3. Una sola pasada sobre scopus_institutional_publications
        let totalHistoricalPreCutoffDocs = 0;

        for (const pub of scopusPubsAll) {
          if (!pub?.eid) continue;
          const pubYear = Number(pub.pub_year || 0);
          const citations = Number(pub.cited_by_count || 0);
          const rawSubtype = String(pub.subtype || '').trim().toLowerCase();
          const pubIssns = Array.from(
            new Set([
              ...extractNormalizedIssns(pub.issn),
              ...extractNormalizedIssns(pub.e_issn),
            ])
          );

          // Cruce canónico contra fuentes descontinuadas (417 docs históricos pre-corte)
          let matchedDisc: DiscontinuedCatalogItem | undefined;
          for (const code of pubIssns) {
            const hit = discOnlyByIssn.get(code);
            if (hit) {
              matchedDisc = hit;
              break;
            }
          }
          if (
            !matchedDisc &&
            pubIssns.length === 0 &&
            rawSubtype !== 'cp' &&
            rawSubtype !== 'ch' &&
            rawSubtype !== 'bk'
          ) {
            const normJournal = normalizeAsciiTitle(pub.journal_name);
            if (normJournal.length >= 3) {
              matchedDisc = discOnlyByNormTitle.get(normJournal);
            }
          }

          if (matchedDisc) {
            totalHistoricalPreCutoffDocs += 1;
            matchedDisc.unisimonIndexedPreCutoffDocs += 1;
            matchedDisc.unisimonCitations += citations;
            if (pubYear > 0) {
              matchedDisc.lastUnisimonYear =
                matchedDisc.lastUnisimonYear != null
                  ? Math.max(matchedDisc.lastUnisimonYear, pubYear)
                  : pubYear;
            }
            continue;
          }

          // Excluir actas cp / libros bk / capítulos ch sin ISSN seriado
          const isNonSerialType =
            rawSubtype === 'cp' || rawSubtype === 'bk' || rawSubtype === 'ch';
          if (isNonSerialType && pubIssns.length === 0) {
            continue;
          }
          if (rawSubtype === 'bk' || rawSubtype === 'ch') {
            // Libros o capítulos monográficos que no corresponden a revista científica en SCImago
            const hasScimagoSerial = pubIssns.some((c) => scimagoByIssn.has(c));
            if (!hasScimagoSerial) continue;
          }

          let auditHint: ApcJournalAuditPayloadMeta | undefined;
          for (const code of pubIssns) {
            if (journalAuditByIssn.has(code)) {
              auditHint = journalAuditByIssn.get(code);
              break;
            }
          }
          if (!auditHint && pub.journal_name) {
            auditHint =
              journalAuditByTitle.get(pub.journal_name.trim().toLowerCase()) ||
              journalAuditByTitle.get(normalizeAsciiTitle(pub.journal_name));
          }
          if (
            auditHint?.status === 'DESCONTINUADA_SCOPUS' ||
            auditHint?.status === 'NO_INDEXADA_SCOPUS' ||
            auditHint?.status === 'CAPITULO_LIBRO'
          ) {
            continue;
          }

          const acc = getOrCreateActiveAccumulator({
            issns: pubIssns,
            rawTitle: pub.journal_name,
            rawPublisher: auditHint?.publisher ?? null,
            hijackAlert: auditHint?.hijackAlert ?? null,
            hasVigenteAuditFlag: auditHint?.status === 'VIGENTE_SCOPUS',
          });
          if (!acc) continue;

          acc.unisimonTotalDocs += 1;
          acc.unisimonCitations += citations;
          if (pubYear >= 2022 && pubYear <= 2026) {
            acc.unisimonDocs2022_2026 += 1;
          }
          if (pubYear >= 2023 && pubYear <= 2026) {
            acc.unisimonRecentDocs += 1;
          }

          const pubQuartile = normalizeQuartileCode(pub.scimago_quartile);
          if (pubYear >= 2021 && pubQuartile !== 'S/C') {
            acc.fallbackQuartile = pickBetterQuartile(
              acc.fallbackQuartile,
              pubQuartile
            );
          }

          if (pub.faculty_name) {
            const canonFac = normalizeUnisimonFaculty(pub.faculty_name, '', {
              fallback: '',
            });
            if (OFFICIAL_FACULTY_SET.has(canonFac)) {
              const weight = pubYear >= 2022 ? 2 : 1;
              acc.facultyCounts.set(
                canonFac,
                (acc.facultyCounts.get(canonFac) ?? 0) + weight
              );
            }
          }
        }

        // 4. Una sola pasada sobre apc_payments (conteo 46 rebotados + APC recientes 2024–2026 en activas)
        let totalUnindexedApcBounced = 0;

        for (const apc of apcAll) {
          if (
            isExcludedApcStatus(apc.estado_final) ||
            isExcludedApcStatus(apc.estado_solicitud)
          ) {
            continue;
          }

          const apcYear = Number(apc.year || 0);
          const apcIssns = extractNormalizedIssns(apc.issn);
          let ja: ApcJournalAuditPayloadMeta | null =
            apc.payload?.scopus_journal_audit ?? null;

          if (!ja) {
            for (const code of apcIssns) {
              if (journalAuditByIssn.has(code)) {
                ja = journalAuditByIssn.get(code) ?? null;
                break;
              }
            }
            if (!ja && apc.revista) {
              ja =
                journalAuditByTitle.get(apc.revista.trim().toLowerCase()) ||
                journalAuditByTitle.get(normalizeAsciiTitle(apc.revista)) ||
                null;
            }
          }

          // Conteo de APC ejecutados no indexados en fuentes descontinuadas/excluidas
          if (!apc.es_proyectado && !apc.en_scopus) {
            if (ja?.status === 'DESCONTINUADA_SCOPUS') {
              totalUnindexedApcBounced += 1;
            }

            let catItem: DiscontinuedCatalogItem | undefined;
            if (ja?.sourceId && excludedBySourceId.has(String(ja.sourceId))) {
              catItem = excludedBySourceId.get(String(ja.sourceId));
            }
            if (!catItem) {
              const allCandidateCodes = [
                ...apcIssns,
                ...extractAuditIssnArray(ja?.issns ?? null),
              ];
              for (const code of allCandidateCodes) {
                const hit = excludedByIssn.get(code);
                if (hit) {
                  catItem = hit;
                  break;
                }
              }
            }
            if (!catItem) {
              const normOff = normalizeAsciiTitle(ja?.officialTitle);
              const normRev = normalizeAsciiTitle(apc.revista);
              catItem =
                (normOff ? excludedByNormTitle.get(normOff) : undefined) ||
                (normRev ? excludedByNormTitle.get(normRev) : undefined);
            }

            if (catItem) {
              catItem.unisimonUnindexedApcCount += 1;
              if (apcYear > 0) {
                catItem.lastUnisimonYear =
                  catItem.lastUnisimonYear != null
                    ? Math.max(catItem.lastUnisimonYear, apcYear)
                    : apcYear;
              }
              continue;
            }
          }

          if (
            ja?.status === 'DESCONTINUADA_SCOPUS' ||
            ja?.status === 'NO_INDEXADA_SCOPUS' ||
            ja?.status === 'CAPITULO_LIBRO'
          ) {
            continue;
          }

          const allApcIssns = Array.from(
            new Set([
              ...apcIssns,
              ...extractAuditIssnArray(ja?.issns ?? null),
            ])
          );

          const acc = getOrCreateActiveAccumulator({
            issns: allApcIssns,
            rawTitle: ja?.officialTitle || apc.revista,
            rawPublisher: ja?.publisher ?? null,
            hijackAlert: ja?.hijackAlert ?? null,
            hasVigenteAuditFlag: ja?.status === 'VIGENTE_SCOPUS',
          });
          if (!acc) continue;

          if (apcYear >= 2022 && apcYear <= 2026) {
            acc.unisimonApc2022_2026 += 1;
          }
          if (apcYear >= 2024 && apcYear <= 2026) {
            acc.unisimonRecentApcCount += 1;
          }

          const apcQ = normalizeQuartileCode(apc.cuartil);
          if (apcQ !== 'S/C') {
            acc.fallbackQuartile = pickBetterQuartile(acc.fallbackQuartile, apcQ);
          }

          if (apc.facultad && apcYear >= 2022) {
            const canonFac = normalizeUnisimonFaculty(apc.facultad, '', {
              fallback: '',
            });
            if (OFFICIAL_FACULTY_SET.has(canonFac)) {
              acc.facultyCounts.set(
                canonFac,
                (acc.facultyCounts.get(canonFac) ?? 0) + 1
              );
            }
          }
        }

        // 5. Evaluar riesgo predictivo en las revistas ACTIVAS con actividad 2022–2026
        interface ScoredActiveCandidate {
          item: ActiveRadarJournalItem;
          selectionPriority: number;
        }

        const scoredCandidates: ScoredActiveCandidate[] = [];

        for (const acc of activeMap.values()) {
          if (acc.unisimonDocs2022_2026 === 0 && acc.unisimonApc2022_2026 === 0) {
            continue;
          }

          // Debe existir evidencia de indexación Scopus/SCImago activa
          if (
            !acc.scRec &&
            acc.unisimonTotalDocs === 0 &&
            !acc.hasVigenteAuditFlag
          ) {
            continue;
          }

          // Si SCImago reporta explícitamente un rango de cobertura cerrado hace >= 2 años y no hay auditoría vigente, omitir
          if (acc.scRec?.cov && !acc.hasVigenteAuditFlag) {
            const maxCovYr = parseMaxCoverageYear(acc.scRec.cov);
            if (maxCovYr != null && maxCovYr < scimagoYear - 1 && acc.unisimonRecentDocs === 0) {
              continue;
            }
          }

          const scRec = acc.scRec;
          const quartile: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C' =
            scRec && scRec.q !== 'S/C' ? scRec.q : acc.fallbackQuartile;

          const topFaculties = Array.from(acc.facultyCounts.entries())
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .slice(0, 3)
            .map(([fac]) => fac);

          const categories = scRec ? scRec.cats.map((c) => c.name) : [];
          const isMultidisciplinary = categories.some((c) =>
            normalizeAsciiTitle(c).startsWith('multidisciplinary')
          );

          // Evaluar contra la facultad principal; si hay coautoría interfacultad legítima en topFaculties, verificar si alguna coincide
          let evaluatedRisk = computeJournalDiscontinuationRisk({
            inScopus: true,
            scopusActive: true,
            hijackAlert: acc.hijackAlert,
            quartile,
            trackerCheckedLive: false,
            totalDocsYear: scRec?.d1 ?? null,
            totalDocs3Years: scRec?.d3 ?? null,
            publisher: scRec?.p || acc.fallbackPublisher,
            openAccess: Boolean(scRec?.oa),
            openAccessDiamond: Boolean(scRec?.oad),
            subjectAreaNames: categories,
            targetFaculty: isMultidisciplinary ? null : (topFaculties[0] ?? null),
            unisimonDocsRecent: acc.unisimonRecentDocs,
          });

          if (
            evaluatedRisk.scopeMismatch &&
            !isMultidisciplinary &&
            topFaculties.length > 1
          ) {
            for (let idx = 1; idx < topFaculties.length; idx += 1) {
              const altRisk = computeJournalDiscontinuationRisk({
                inScopus: true,
                scopusActive: true,
                hijackAlert: acc.hijackAlert,
                quartile,
                trackerCheckedLive: false,
                totalDocsYear: scRec?.d1 ?? null,
                totalDocs3Years: scRec?.d3 ?? null,
                publisher: scRec?.p || acc.fallbackPublisher,
                openAccess: Boolean(scRec?.oa),
                openAccessDiamond: Boolean(scRec?.oad),
                subjectAreaNames: categories,
                targetFaculty: topFaculties[idx],
                unisimonDocsRecent: acc.unisimonRecentDocs,
              });
              if (!altRisk.scopeMismatch) {
                evaluatedRisk = altRisk;
                break;
              }
            }
          }

          const firstCompactIssn =
            scRec?.i?.[0] || Array.from(acc.issnsSet)[0] || null;
          const formattedIssn = firstCompactIssn
            ? formatIssnHyphenated(firstCompactIssn)
            : null;

          const item: ActiveRadarJournalItem = {
            journalKey: acc.journalKey,
            title: scRec?.t || acc.fallbackTitle,
            publisher: scRec?.p || acc.fallbackPublisher || null,
            issn: formattedIssn,
            quartile,
            unisimonTotalDocs: acc.unisimonTotalDocs,
            unisimonRecentDocs: acc.unisimonRecentDocs,
            unisimonRecentApcCount: acc.unisimonRecentApcCount,
            unisimonCitations: acc.unisimonCitations,
            topFaculties,
            totalDocsYear: scRec?.d1 ?? null,
            volumeSurgeRatio: evaluatedRisk.volumeSurgeRatio,
            predictiveRisk: evaluatedRisk,
            totalDocs3Years: scRec?.d3 ?? null,
            sjr: scRec?.sjr ?? null,
            openAccess: Boolean(scRec?.oa),
            openAccessDiamond: Boolean(scRec?.oad),
            categories,
            scopusUrl: scRec?.sid
              ? `https://www.scopus.com/sourceid/${scRec.sid}`
              : null,
            scimagoUrl: scRec?.sid
              ? `https://www.scimagojr.com/journalsearch.php?q=${scRec.sid}&tip=sid&clean=0`
              : null,
          };

          const isHighConc =
            (quartile === 'Q3' || quartile === 'Q4' || quartile === 'S/C') &&
            acc.unisimonRecentDocs >= 10;
          const hasSurge =
            evaluatedRisk.volumeSurgeRatio != null &&
            evaluatedRisk.volumeSurgeRatio >= 1.65;
          const isNivelX = evaluatedRisk.score >= 30;

          const selectionPriority =
            (isHighConc ? 500 : 0) +
            (isNivelX && (acc.unisimonRecentDocs >= 2 || acc.unisimonRecentApcCount >= 1)
              ? 350
              : 0) +
            (hasSurge && (acc.unisimonRecentDocs >= 2 || acc.unisimonRecentApcCount >= 1)
              ? 250
              : 0) +
            acc.unisimonRecentApcCount * 15 +
            acc.unisimonRecentDocs * 10 +
            acc.unisimonDocs2022_2026 * 4 +
            Math.min(25, acc.unisimonTotalDocs) +
            evaluatedRisk.score * 0.5;

          scoredCandidates.push({ item, selectionPriority });
        }

        // Seleccionar Top 120 revistas activas más relevantes para el radar institucional y ordenar por score desc, unisimonRecentDocs desc
        const activeRadarJournals = scoredCandidates
          .sort(
            (a, b) =>
              b.selectionPriority - a.selectionPriority ||
              b.item.predictiveRisk.score - a.item.predictiveRisk.score ||
              b.item.unisimonRecentDocs - a.item.unisimonRecentDocs
          )
          .slice(0, 120)
          .map((entry) => entry.item)
          .sort(
            (a, b) =>
              b.predictiveRisk.score - a.predictiveRisk.score ||
              b.unisimonRecentDocs - a.unisimonRecentDocs ||
              b.unisimonRecentApcCount - a.unisimonRecentApcCount ||
              b.unisimonTotalDocs - a.unisimonTotalDocs ||
              a.title.localeCompare(b.title)
          );

        // 6. Ordenar catálogo de las 52 fuentes descontinuadas / no indexadas
        const discontinuedCatalog = Array.from(catalogByKey.values()).sort(
          (a, b) => {
            const totalA =
              a.unisimonIndexedPreCutoffDocs + a.unisimonUnindexedApcCount;
            const totalB =
              b.unisimonIndexedPreCutoffDocs + b.unisimonUnindexedApcCount;
            if (totalB !== totalA) return totalB - totalA;
            return a.officialTitle.localeCompare(b.officialTitle);
          }
        );

        // 7. Resumen ejecutivo sincronizado 1:1
        let nivelXCount = 0;
        let volumeSurgeCount = 0;
        let highConcentrationCount = 0;

        for (const j of activeRadarJournals) {
          if (
            j.predictiveRisk.tier === 'NIVEL_X_OBSERVACION' ||
            j.predictiveRisk.tier === 'ROJO_CRITICO_O_DESCONTINUADA'
          ) {
            nivelXCount += 1;
          }
          if (j.volumeSurgeRatio != null && j.volumeSurgeRatio >= 1.65) {
            volumeSurgeCount += 1;
          }
          if (
            (j.quartile === 'Q3' ||
              j.quartile === 'Q4' ||
              j.quartile === 'S/C') &&
            j.unisimonRecentDocs >= 10
          ) {
            highConcentrationCount += 1;
          }
        }

        const summary: JournalRiskRadarSummary = {
          activeAuditedCount: activeRadarJournals.length,
          nivelXCount,
          volumeSurgeCount,
          highConcentrationCount,
          discontinuedCatalogCount: discontinuedCatalog.length,
          totalHistoricalPreCutoffDocs,
          totalUnindexedApcBounced,
        };

        return {
          updatedAt: new Date().toISOString(),
          summary,
          activeRadarJournals,
          discontinuedCatalog,
        };
      },
      { freshMs: 15 * 60_000, maxStaleMs: 30 * 60_000, forceRefresh }
    );

    return NextResponse.json(payload);
  } catch (err: unknown) {
    console.error('[GET /api/journal-risk-radar] Error:', err);
    return NextResponse.json(
      {
        error: getErrorMessage(
          err,
          'Error calculando el Radar Predictivo de Revistas Scopus'
        ),
      },
      { status: 500 }
    );
  }
}
