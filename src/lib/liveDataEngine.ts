import { getArticlesServiceClient } from './articlesCloudStore';
import { buildRelationalLookupMaps, cleanDigits, fetchAllPgRows } from './docentesRelationalEngine';
import { getOrComputeServerCache, invalidateServerCache } from './fastModuleCache';
import { normalizeUnisimonFaculty } from './unisimonFaculties';
import {
  lookupJournalInScimago,
  normalizeIssnCompact,
  parseScimagoCsvContent,
  saveScimagoCloudPayload,
  getScimagoMemoryIndex,
  evaluateScimagoFreshness,
  type ScimagoCategoryQuartile,
} from './scimagoEngine';
import { syncAllOjsJournalsViaRestApi } from './ojsAndScientiEngines';
import { syncGoogleScholarJournalsLive } from './googleScholarEngine';
import {
  computeJournalDiscontinuationRisk,
  type JournalPredictiveRiskResult,
} from './journalDiscontinuationPredictor';

const UNISIMON_AFIDS = ['60106970', '60112687'];
const BENCHMARK_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas de vigencia automática en PostgreSQL

const DEFAULT_SCOPUS_QUERY = '(AF-ID(60106970) OR AF-ID(60112687)) AND (DOCTYPE(ar) OR DOCTYPE(re))';
const DEFAULT_SCOPUS_INSTITUTIONS = [
  'Universidad Simón Bolívar — Barranquilla (AF-ID 60106970)',
  'Universidad Simón Bolívar — Cúcuta (AF-ID 60112687)',
];
const DEFAULT_SCOPUS_DOCTYPES = ['Article (ar)', 'Review (re)'];

let preferKeyOnlyInProcess = false;

function getElsevierCredentials() {
  const apiKey = (process.env.ELSEVIER_API_KEY || '').trim();
  const instToken = (process.env.ELSEVIER_INST_TOKEN || '').trim();
  return { apiKey, instToken };
}

/**
 * Cliente inteligente para Elsevier Scopus API:
 * 1) Intenta con X-ELS-APIKey + X-ELS-Insttoken (si existe y no falló asociación).
 * 2) Si Elsevier responde que el InstToken no está asociado a la API Key, reintenta
 *    automáticamente solo con X-ELS-APIKey (autenticación IP institucional Unisimón).
 */
export async function elsevierFetchJson(url: string): Promise<{ ok: boolean; status: number; data: any; authMode: string }> {
  const { apiKey, instToken } = getElsevierCredentials();
  if (!apiKey) {
    return { ok: false, status: 401, data: { error: 'ELSEVIER_API_KEY no configurada en .env.local' }, authMode: 'none' };
  }

  const doReq = async (withInstToken: boolean) => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-ELS-APIKey': apiKey,
      'User-Agent': 'PubManagerUnisimon/2.0 (mailto:dptopublicaciones@unisimon.edu.co)',
    };
    if (withInstToken && instToken) {
      headers['X-ELS-Insttoken'] = instToken;
    }
    const res = await fetch(url, { headers, cache: 'no-store' });
    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { raw: text.slice(0, 500) };
    }
    return { ok: res.ok, status: res.status, data: parsed, elsStatus: res.headers.get('x-els-status') || '' };
  };

  if (instToken && !preferKeyOnlyInProcess) {
    const r1 = await doReq(true);
    if (r1.ok) {
      return { ok: true, status: r1.status, data: r1.data, authMode: 'apikey+insttoken' };
    }
    const msg = JSON.stringify(r1.data || '') + ' ' + r1.elsStatus;
    if (r1.status === 401 && /Institution Token is not associated/i.test(msg)) {
      preferKeyOnlyInProcess = true;
    } else if (r1.status === 404) {
      return { ok: false, status: 404, data: r1.data, authMode: 'apikey+insttoken' };
    }
  }

  const r2 = await doReq(false);
  return { ok: r2.ok, status: r2.status, data: r2.data, authMode: 'apikey-campus-ip' };
}

/* ============================================================================
 * 1. PRODUCCIÓN CIENTÍFICA SCOPUS UNISIMÓN EN VIVO (Reemplaza scopus-benchmark.json)
 * ============================================================================ */
export interface LiveScopusArticleSummary {
  eid: string;
  doi: string | null;
  title: string;
  journal: string;
  issn: string | null;
  coverDate: string | null;
  year: number;
  citedByCount: number;
  subtypeDescription: string;
  creator: string | null;
  openAccess: boolean;
}

export interface LiveScopusBenchmarkPayload {
  query: string;
  source: string;
  isLive: boolean;
  authMode: string;
  syncedAt: string;
  institutions: string[];
  documentTypes: string[];
  yearlyScopusTotals: Record<string, number>;
  totalScopus2020_2026: number;
  totalAllActiveYears: number;
  latestArticles: LiveScopusArticleSummary[];
}

export async function getLiveScopusBenchmark(forceRefresh = false): Promise<LiveScopusBenchmarkPayload> {
  return getOrComputeServerCache(
    'scopus-benchmark',
    'current',
    async () => {
      const admin = getArticlesServiceClient();
      const { data: pgCached } = await admin
        .from('scopus_benchmark_cache')
        .select('*')
        .eq('id', 'current')
        .maybeSingle();

      if (!forceRefresh && pgCached) {
        const ageMs = Date.now() - new Date(pgCached.synced_at || 0).getTime();
        if (
          pgCached.yearly_totals &&
          Array.isArray(pgCached.latest_articles) &&
          pgCached.latest_articles.length > 0 &&
          ageMs < BENCHMARK_TTL_MS
        ) {
          return {
            query: pgCached.query || DEFAULT_SCOPUS_QUERY,
            source: pgCached.source || 'PostgreSQL (Elsevier Scopus API)',
            isLive: Boolean(pgCached.is_live),
            authMode: pgCached.auth_mode || 'postgresql',
            syncedAt: pgCached.synced_at,
            institutions: Array.isArray(pgCached.institutions) ? pgCached.institutions : DEFAULT_SCOPUS_INSTITUTIONS,
            documentTypes: Array.isArray(pgCached.document_types) ? pgCached.document_types : DEFAULT_SCOPUS_DOCTYPES,
            yearlyScopusTotals: pgCached.yearly_totals as Record<string, number>,
            totalScopus2020_2026: Number(pgCached.total_2020_2026 || 0),
            totalAllActiveYears: Number(pgCached.total_all_years || 0),
            latestArticles: pgCached.latest_articles as LiveScopusArticleSummary[],
          };
        }
      }

      const currentYear = new Date().getFullYear();
      const years: number[] = [];
      for (let y = 2020; y <= Math.max(2026, currentYear); y++) {
        years.push(y);
      }

      const yearlyTotals: Record<string, number> = {
        ...((pgCached?.yearly_totals as Record<string, number>) || {}),
      };
      let anyLiveOk = false;
      let detectedAuthMode = 'postgresql';

      // Fetch yearly counts in parallel from Elsevier Scopus Search API
      await Promise.all(
        years.map(async (yr) => {
          const q = encodeURIComponent(`(AF-ID(60106970) OR AF-ID(60112687)) AND PUBYEAR = ${yr} AND (DOCTYPE(ar) OR DOCTYPE(re))`);
          const res = await elsevierFetchJson(`https://api.elsevier.com/content/search/scopus?query=${q}&count=1`);
          if (res.ok) {
            const totalStr = res.data?.['search-results']?.['opensearch:totalResults'];
            const parsed = parseInt(String(totalStr ?? ''), 10);
            if (!isNaN(parsed)) {
              yearlyTotals[String(yr)] = parsed;
              anyLiveOk = true;
              detectedAuthMode = res.authMode;
            }
          }
        })
      );

      // Fetch latest 20 published Unisimón articles in Scopus (2025-2026 sorted by coverDate desc)
      let latestArticles: LiveScopusArticleSummary[] = [];
      if (anyLiveOk) {
        const qRecent = encodeURIComponent(
          `(AF-ID(60106970) OR AF-ID(60112687)) AND PUBYEAR > ${currentYear - 2} AND (DOCTYPE(ar) OR DOCTYPE(re))`
        );
        let recentRes = await elsevierFetchJson(
          `https://api.elsevier.com/content/search/scopus?query=${qRecent}&count=20&sort=-coverDate`
        );
        if (!recentRes.ok || !(recentRes.data?.['search-results']?.entry?.length > 0)) {
          recentRes = await elsevierFetchJson(
            `https://api.elsevier.com/content/search/scopus?query=${qRecent}&count=15`
          );
        }
        const entries = recentRes.ok
          ? recentRes.data?.['search-results']?.entry || []
          : [];
        for (const e of entries) {
          if (!e || e.error) continue;
          const cover = e['prism:coverDate'] || null;
          const yr = cover ? parseInt(String(cover).slice(0, 4), 10) || currentYear : currentYear;
          latestArticles.push({
            eid: e.eid || '',
            doi: e['prism:doi'] || null,
            title: e['dc:title'] || 'Sin título',
            journal: e['prism:publicationName'] || 'Revista indexada',
            issn: e['prism:eIssn'] || e['prism:issn'] || null,
            coverDate: cover,
            year: yr,
            citedByCount: parseInt(String(e['citedby-count'] || '0'), 10) || 0,
            subtypeDescription: e.subtypeDescription || 'Article',
            creator: e['dc:creator'] || null,
            openAccess: String(e.openaccess) === '1' || e.openaccessFlag === true,
          });
        }
      } else if (Array.isArray(pgCached?.latest_articles)) {
        latestArticles = pgCached.latest_articles as LiveScopusArticleSummary[];
      }

      // If yearlyTotals was empty on offline fallback, compute directly from scopus_institutional_publications table!
      if (Object.keys(yearlyTotals).length === 0) {
        const { data: pubYears } = await admin
          .from('scopus_institutional_publications')
          .select('pub_year')
          .gte('pub_year', 2020);
        for (const row of pubYears || []) {
          const k = String(row.pub_year);
          yearlyTotals[k] = (yearlyTotals[k] || 0) + 1;
        }
      }

      const total2020_2026 = [2020, 2021, 2022, 2023, 2024, 2025, 2026].reduce(
        (sum, y) => sum + (Number(yearlyTotals[String(y)]) || 0),
        0
      );
      const totalAllActiveYears = Object.values(yearlyTotals).reduce((sum, n) => sum + (Number(n) || 0), 0);
      const nowIso = new Date().toISOString();

      const payload: LiveScopusBenchmarkPayload = {
        query: DEFAULT_SCOPUS_QUERY,
        source: anyLiveOk
          ? 'Elsevier Scopus API (Sincronizado en PostgreSQL)'
          : pgCached?.source || 'PostgreSQL (Catálogo Institucional Scopus)',
        isLive: anyLiveOk || Boolean(pgCached?.is_live),
        authMode: detectedAuthMode,
        syncedAt: anyLiveOk ? nowIso : pgCached?.synced_at || nowIso,
        institutions: DEFAULT_SCOPUS_INSTITUTIONS,
        documentTypes: DEFAULT_SCOPUS_DOCTYPES,
        yearlyScopusTotals: yearlyTotals,
        totalScopus2020_2026: total2020_2026,
        totalAllActiveYears,
        latestArticles,
      };

      if (anyLiveOk || !pgCached) {
        await admin.from('scopus_benchmark_cache').upsert(
          {
            id: 'current',
            query: payload.query,
            source: payload.source,
            is_live: payload.isLive,
            auth_mode: payload.authMode,
            institutions: payload.institutions,
            document_types: payload.documentTypes,
            yearly_totals: payload.yearlyScopusTotals,
            total_2020_2026: payload.totalScopus2020_2026,
            total_all_years: payload.totalAllActiveYears,
            latest_articles: payload.latestArticles,
            synced_at: payload.syncedAt,
          },
          { onConflict: 'id' }
        );
      }

      return payload;
    },
    { freshMs: 5 * 60_000, maxStaleMs: 30 * 60_000, forceRefresh }
  );
}

/* ============================================================================
 * 2. CONSULTA EN VIVO DE REVISTAS (Elsevier Serial Title API + DOAJ + OpenAlex)
 * ============================================================================ */
export interface LiveJournalLookupResult {
  found: boolean;
  title: string;
  publisher: string;
  issnPrint: string | null;
  issnOnline: string | null;
  inScopus: boolean;
  scopusActive: boolean;
  scopusDiscontinuedWarning: string | null;
  hijackAlert: string | null;
  coverageYears: string | null;
  quartile: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C';
  scimagoQuartile: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C' | null;
  citeScoreQuartile: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C';
  scimagoYear: number | null;
  scimagoCategories: ScimagoCategoryQuartile[];
  openAccessDiamond: boolean;
  totalDocsYear: number | null;
  totalDocs3Years: number | null;
  volumeInflationAlert: boolean;
  bestPercentile: number | null;
  citeScoreCurrent: number | null;
  citeScoreCurrentYear: number | null;
  citeScoreTracker: number | null;
  citeScoreTrackerYear: number | null;
  sjr: number | null;
  sjrYear: number | null;
  snip: number | null;
  snipYear: number | null;
  hIndex: number | null;
  inDoaj: boolean;
  openAccess: boolean;
  subjectAreas: Array<{ code: string; name: string; percentile?: number }>;
  scopusUrl: string | null;
  scimagoUrl: string | null;
  sourcesChecked: string[];
  predictiveRisk: JournalPredictiveRiskResult | null;
}

function formatIssn(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const clean = String(raw).replace(/[^0-9Xx]/g, '').toUpperCase();
  if (clean.length === 8) return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  return raw.trim() || null;
}

interface ScopusDiscontinuedShieldRow {
  source_id?: string | null;
  official_title: string;
  publisher?: string | null;
  issns?: string[] | null;
  status: string;
  discontinued_date_label?: string | null;
  status_reason?: string | null;
  hijack_alert?: string | null;
}

interface ScopusDiscontinuedShieldIndex {
  byIssn: Map<string, ScopusDiscontinuedShieldRow>;
  byTitle: Map<string, ScopusDiscontinuedShieldRow>;
}

function normalizeShieldTitleKey(raw: string | null | undefined): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractCompactIssns(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const text = String(raw);
  const matches = text.match(/\d{4}-?\d{3}[\dXx]/g) || [];
  const out = new Set<string>();
  for (const m of matches) {
    const c = normalizeIssnCompact(m);
    if (c.length === 8) out.add(c);
  }
  const direct = normalizeIssnCompact(text);
  if (direct.length === 8) out.add(direct);
  return Array.from(out);
}

async function getScopusDiscontinuedShieldIndex(): Promise<ScopusDiscontinuedShieldIndex> {
  return getOrComputeServerCache(
    'scopus-discontinued-shield',
    'all',
    async () => {
      const byIssn = new Map<string, ScopusDiscontinuedShieldRow>();
      const byTitle = new Map<string, ScopusDiscontinuedShieldRow>();
      try {
        const admin = getArticlesServiceClient();
        const { data, error } = await admin
          .from('scopus_source_coverage_audit')
          .select(
            'source_id, official_title, publisher, issns, status, discontinued_date_label, status_reason, hijack_alert'
          )
          .in('status', ['DESCONTINUADA_SCOPUS', 'NO_INDEXADA_SCOPUS']);

        if (!error && Array.isArray(data)) {
          for (const row of data as ScopusDiscontinuedShieldRow[]) {
            const titleKey = normalizeShieldTitleKey(row.official_title);
            if (titleKey) {
              byTitle.set(titleKey, row);
            }
            if (Array.isArray(row.issns)) {
              for (const item of row.issns) {
                const compact = normalizeIssnCompact(item);
                if (compact.length === 8) {
                  byIssn.set(compact, row);
                }
              }
            }
          }
        }
      } catch (err) {
        console.warn('[liveDataEngine] scopus_source_coverage_audit lookup warning:', err);
      }
      return { byIssn, byTitle };
    },
    { freshMs: 10 * 60_000, maxStaleMs: 30 * 60_000 }
  );
}

function percentileToQuartile(pct: number | null): 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C' {
  if (pct == null || isNaN(pct)) return 'S/C';
  if (pct >= 75) return 'Q1';
  if (pct >= 50) return 'Q2';
  if (pct >= 25) return 'Q3';
  return 'Q4';
}

export async function lookupJournalMetadataLive(
  queryStr: string,
  opts?: { faculty?: string }
): Promise<LiveJournalLookupResult> {
  const cleanQuery = (queryStr || '').trim();
  const isIssnLike = /^\d{4}-?\d{3}[\dXx]$/.test(cleanQuery);
  const formattedIssn = isIssnLike ? formatIssn(cleanQuery)! : null;
  const compactIssn = formattedIssn ? formattedIssn.replace('-', '') : null;

  const sourcesChecked: string[] = [];
  let entry: any = null;

  // 1. Elsevier Serial Title API (CITESCORE view gives SJR, SNIP, CiteScore, Tracker, Percentiles & Coverage)
  if (compactIssn) {
    const sr = await elsevierFetchJson(`https://api.elsevier.com/content/serial/title/issn/${compactIssn}?view=CITESCORE`);
    sourcesChecked.push('Elsevier Scopus Serial API');
    if (sr.ok) {
      entry = sr.data?.['serial-metadata-response']?.entry?.[0] || null;
      if (entry?.error) entry = null;
    }
  } else if (cleanQuery.length >= 3) {
    const sr = await elsevierFetchJson(
      `https://api.elsevier.com/content/serial/title?title=${encodeURIComponent(cleanQuery)}&view=CITESCORE&count=5`
    );
    sourcesChecked.push('Elsevier Scopus Serial API');
    if (sr.ok) {
      const list = sr.data?.['serial-metadata-response']?.entry || [];
      const valid = list.filter((x: any) => x && !x.error);
      entry =
        valid.find((x: any) => String(x['dc:title'] || '').toLowerCase() === cleanQuery.toLowerCase()) ||
        valid[0] ||
        null;
    }
  }

  let issnPrint = formatIssn(entry?.['prism:issn']) || formattedIssn;
  let issnOnline = formatIssn(entry?.['prism:eIssn']) || formattedIssn;
  const primaryIssn = issnOnline || issnPrint || formattedIssn;

  // 2. Query OpenAlex Sources, DOAJ & Scopus Discontinued Shield in parallel
  const [oaRes, doajRes, shieldIndex] = await Promise.all([
    primaryIssn
      ? fetch(`https://api.openalex.org/sources/issn:${primaryIssn}`, {
        headers: { 'User-Agent': 'PubManagerUnisimon/2.0 (mailto:dptopublicaciones@unisimon.edu.co)' },
        cache: 'no-store',
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
      : fetch(`https://api.openalex.org/sources?search=${encodeURIComponent(cleanQuery)}&per-page=1`, {
        headers: { 'User-Agent': 'PubManagerUnisimon/2.0 (mailto:dptopublicaciones@unisimon.edu.co)' },
        cache: 'no-store',
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => j?.results?.[0] || null)
        .catch(() => null),
    primaryIssn
      ? fetch(`https://doaj.org/api/search/journals/issn:${primaryIssn}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
      : Promise.resolve(null),
    getScopusDiscontinuedShieldIndex(),
  ]);

  sourcesChecked.push('OpenAlex', 'DOAJ', 'SCImago SJR Master CSV', 'Escudo Cobertura Scopus');

  if (!issnPrint && Array.isArray(oaRes?.issn)) {
    issnPrint = formatIssn(oaRes.issn[0]);
  }
  if (!issnOnline && oaRes?.issn_l) {
    issnOnline = formatIssn(oaRes.issn_l);
  }

  // Lookup in Official SCImago SJR Master Index (32,193 journals)
  const scimagoHit = await lookupJournalInScimago({
    issns: [issnOnline, issnPrint, formattedIssn, ...(Array.isArray(oaRes?.issn) ? oaRes.issn : [])],
    title: entry?.['dc:title'] || oaRes?.display_name || cleanQuery,
  });

  if (!issnPrint && scimagoHit?.record.i?.[1]) {
    issnPrint = formatIssn(scimagoHit.record.i[1]);
  }
  if (!issnOnline && scimagoHit?.record.i?.[0]) {
    issnOnline = formatIssn(scimagoHit.record.i[0]);
  }

  // If OpenAlex/SCImago gave an alternate ISSN and Scopus missed on the first ISSN, try the second ISSN once!
  const candidateAltIssns = [
    ...(Array.isArray(oaRes?.issn) ? oaRes.issn : []),
    ...(scimagoHit?.record.i || []),
  ];
  if (!entry && candidateAltIssns.length > 0) {
    for (const alt of candidateAltIssns) {
      const compactAlt = String(alt).replace('-', '');
      if (compactAlt && compactAlt !== compactIssn) {
        const srAlt = await elsevierFetchJson(`https://api.elsevier.com/content/serial/title/issn/${compactAlt}?view=CITESCORE`);
        if (srAlt.ok) {
          const cand = srAlt.data?.['serial-metadata-response']?.entry?.[0];
          if (cand && !cand.error) {
            entry = cand;
            break;
          }
        }
      }
    }
  }

  // 3. Cross-check against scopus_source_coverage_audit (discontinued / excluded shield)
  let auditMatch: ScopusDiscontinuedShieldRow | null = null;
  const allCandidateIssnStrings = [
    issnOnline,
    issnPrint,
    formattedIssn,
    formatIssn(entry?.['prism:eIssn']),
    formatIssn(entry?.['prism:issn']),
    ...candidateAltIssns.map((item) => String(item)),
  ];
  for (const rawCand of allCandidateIssnStrings) {
    const compacts = extractCompactIssns(rawCand);
    for (const c of compacts) {
      const hit = shieldIndex.byIssn.get(c);
      if (hit) {
        auditMatch = hit;
        break;
      }
    }
    if (auditMatch) break;
  }

  if (!auditMatch) {
    const candidateTitles = [
      cleanQuery,
      typeof entry?.['dc:title'] === 'string' ? entry['dc:title'] : null,
      scimagoHit?.record.t ?? null,
      typeof oaRes?.display_name === 'string' ? oaRes.display_name : null,
    ];
    for (const rawTitle of candidateTitles) {
      const tKey = normalizeShieldTitleKey(rawTitle);
      if (tKey) {
        const hit = shieldIndex.byTitle.get(tKey);
        if (hit) {
          auditMatch = hit;
          break;
        }
      }
    }
  }

  if (auditMatch && Array.isArray(auditMatch.issns)) {
    if (!issnOnline && auditMatch.issns[0]) {
      issnOnline = formatIssn(auditMatch.issns[0]);
    }
    if (!issnPrint && auditMatch.issns[1]) {
      issnPrint = formatIssn(auditMatch.issns[1]);
    }
  }

  if (!entry && !oaRes && !(doajRes?.total > 0) && !scimagoHit && !auditMatch) {
    return {
      found: false,
      title: cleanQuery,
      publisher: '',
      issnPrint,
      issnOnline,
      inScopus: false,
      scopusActive: false,
      scopusDiscontinuedWarning: null,
      hijackAlert: null,
      coverageYears: null,
      quartile: 'S/C',
      scimagoQuartile: null,
      citeScoreQuartile: 'S/C',
      scimagoYear: null,
      scimagoCategories: [],
      openAccessDiamond: false,
      totalDocsYear: null,
      totalDocs3Years: null,
      volumeInflationAlert: false,
      bestPercentile: null,
      citeScoreCurrent: null,
      citeScoreCurrentYear: null,
      citeScoreTracker: null,
      citeScoreTrackerYear: null,
      sjr: null,
      sjrYear: null,
      snip: null,
      snipYear: null,
      hIndex: null,
      inDoaj: false,
      openAccess: false,
      subjectAreas: [],
      scopusUrl: null,
      scimagoUrl: null,
      sourcesChecked,
      predictiveRisk: null,
    };
  }

  const scRec = scimagoHit?.record || null;
  const currentYear = new Date().getFullYear();
  const covStart = entry?.coverageStartYear || null;
  const covStartYear = covStart != null ? parseInt(String(covStart), 10) : null;
  const covEndRaw = entry?.coverageEndYear ? parseInt(String(entry.coverageEndYear), 10) : null;
  const covEnd = covEndRaw != null && !Number.isNaN(covEndRaw) ? covEndRaw : null;

  const isAuditDiscontinued = auditMatch?.status === 'DESCONTINUADA_SCOPUS';
  const isAuditNotIndexed = auditMatch?.status === 'NO_INDEXADA_SCOPUS';

  const inScopus = isAuditNotIndexed
    ? false
    : isAuditDiscontinued
      ? true
      : Boolean(entry || scRec);

  const csInfo = entry?.citeScoreYearInfoList || {};
  const hasTracker = Boolean(csInfo.citeScoreTracker);
  const isRecentlyAdmittedInScopus =
    covStartYear != null &&
    !Number.isNaN(covStartYear) &&
    covStartYear >= currentYear - 1 &&
    (covEnd == null || covEnd >= currentYear);

  const scopusActive =
    isAuditDiscontinued || isAuditNotIndexed
      ? false
      : entry
        ? Boolean(hasTracker || isRecentlyAdmittedInScopus)
        : Boolean(
            scRec &&
              (!scRec.cov ||
                scRec.cov.includes(String(currentYear)) ||
                scRec.cov.includes(String(currentYear - 1)))
          );

  let scopusDiscontinuedWarning: string | null = null;
  if (auditMatch) {
    const reasonDetail =
      auditMatch.discontinued_date_label &&
      auditMatch.status_reason &&
      !auditMatch.discontinued_date_label
        .toLowerCase()
        .includes(auditMatch.status_reason.toLowerCase())
        ? `${auditMatch.discontinued_date_label} — ${auditMatch.status_reason}`
        : auditMatch.discontinued_date_label ||
          auditMatch.status_reason ||
          'cobertura cancelada';
    const baseMsg = `Revista excluida / sin cobertura activa en Scopus (${reasonDetail}). No elegible para apoyo institucional de Pago APC ni Traducción.`;
    scopusDiscontinuedWarning = auditMatch.hijack_alert
      ? `${baseMsg} ${auditMatch.hijack_alert}`
      : baseMsg;
  } else if (inScopus && !scopusActive) {
    scopusDiscontinuedWarning = `Revista excluida / sin cobertura activa en Scopus (${
      covEnd ? `cobertura hasta ${covEnd}` : scRec?.cov || 'sin CiteScore Tracker vigente'
    }). No elegible para apoyo institucional de Pago APC ni Traducción.`;
  }

  const sjrObj = entry?.SJRList?.SJR?.[0];
  const snipObj = entry?.SNIPList?.SNIP?.[0];
  const sjr = sjrObj?.['$'] ? parseFloat(String(sjrObj['$'])) : (scRec?.sjr ?? null);
  const sjrYear = sjrObj?.['@year'] ? parseInt(String(sjrObj['@year']), 10) : (scimagoHit?.year ?? null);
  const snip = snipObj?.['$'] ? parseFloat(String(snipObj['$'])) : null;
  const snipYear = snipObj?.['@year'] ? parseInt(String(snipObj['@year']), 10) : null;

  const citeScoreCurrent = csInfo.citeScoreCurrentMetric ? parseFloat(String(csInfo.citeScoreCurrentMetric)) : null;
  const citeScoreCurrentYear = csInfo.citeScoreCurrentMetricYear ? parseInt(String(csInfo.citeScoreCurrentMetricYear), 10) : null;
  const citeScoreTracker = csInfo.citeScoreTracker ? parseFloat(String(csInfo.citeScoreTracker)) : null;
  const citeScoreTrackerYear = csInfo.citeScoreTrackerYear ? parseInt(String(csInfo.citeScoreTrackerYear), 10) : null;

  const rawSubjects = Array.isArray(entry?.['subject-area'])
    ? entry['subject-area']
    : entry?.['subject-area']
      ? [entry['subject-area']]
      : [];
  const subjNameByCode = new Map<string, string>();
  for (const s of rawSubjects) {
    if (s?.['@code']) subjNameByCode.set(String(s['@code']), String(s['$'] || s['@abbrev'] || s['@code']));
  }

  const yearInfos = Array.isArray(csInfo.citeScoreYearInfo)
    ? csInfo.citeScoreYearInfo
    : csInfo.citeScoreYearInfo
      ? [csInfo.citeScoreYearInfo]
      : [];
  const completeYearObj = yearInfos.find((y: any) => y?.['@status'] === 'Complete') || yearInfos[0] || null;
  const rankListRaw =
    completeYearObj?.citeScoreInformationList?.[0]?.citeScoreInfo?.[0]?.citeScoreSubjectRank ||
    completeYearObj?.citeScoreInformationList?.citeScoreInfo?.citeScoreSubjectRank ||
    [];
  const rankList = Array.isArray(rankListRaw) ? rankListRaw : [rankListRaw].filter(Boolean);

  let bestPercentile: number | null = null;
  const subjectAreas: Array<{ code: string; name: string; percentile?: number }> = [];
  for (const r of rankList) {
    const code = String(r?.subjectCode || '');
    const pct = r?.percentile != null ? parseInt(String(r.percentile), 10) : undefined;
    if (pct != null && !isNaN(pct)) {
      if (bestPercentile == null || pct > bestPercentile) bestPercentile = pct;
    }
    subjectAreas.push({
      code,
      name: subjNameByCode.get(code) || `Categoría ${code}`,
      percentile: pct,
    });
  }
  if (subjectAreas.length === 0 && rawSubjects.length > 0) {
    for (const s of rawSubjects) {
      subjectAreas.push({ code: String(s['@code'] || ''), name: String(s['$'] || '') });
    }
  }

  const citeScoreQuartile = scopusActive ? percentileToQuartile(bestPercentile) : 'S/C';
  const scimagoQuartile = scRec ? scRec.q : null;
  // Official Institutional & Minciencias Quartile: prioritize SCImago SJR Best Quartile when active!
  const officialQuartile: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C' =
    scopusActive && scimagoQuartile && scimagoQuartile !== 'S/C'
      ? scimagoQuartile
      : citeScoreQuartile;

  // Automatic P11 Volume Inflation Detection from SCImago (Docs in latest year vs avg of previous 3 years)
  const avg3Yr = scRec && scRec.d3 > 0 ? scRec.d3 / 3 : 0;
  const volumeInflationAlert = Boolean(scRec && scRec.d1 >= 80 && avg3Yr >= 15 && scRec.d1 > avg3Yr * 2.1);

  const inDoaj = Boolean((doajRes?.total && doajRes.total > 0) || oaRes?.is_in_doaj);
  const openAccess = Boolean(String(entry?.openaccess) === '1' || scRec?.oa || inDoaj || oaRes?.is_oa);
  const hIndex = oaRes?.summary_stats?.h_index ?? scRec?.h ?? null;
  const scopusSourceId = entry?.['source-id'] || auditMatch?.source_id || scRec?.sid || null;
  const scopusUrl = scopusSourceId ? `https://www.scopus.com/sourceid/${scopusSourceId}` : null;
  const scimagoUrl = scRec?.sid ? `https://www.scimagojr.com/journalsearch.php?q=${scRec.sid}&tip=sid&clean=0` : null;

  const resolvedTitle =
    !entry && auditMatch
      ? auditMatch.official_title
      : entry?.['dc:title'] ||
        auditMatch?.official_title ||
        scRec?.t ||
        oaRes?.display_name ||
        doajRes?.results?.[0]?.bibjson?.title ||
        cleanQuery;

  const resolvedPublisher =
    !entry && auditMatch
      ? auditMatch.publisher || ''
      : entry?.['dc:publisher'] ||
        auditMatch?.publisher ||
        scRec?.p ||
        oaRes?.host_organization_name ||
        doajRes?.results?.[0]?.bibjson?.publisher?.name ||
        'Editorial no registrada';

  const scimagoCategories = scRec?.cats || [];
  const openAccessDiamond = Boolean(scRec?.oad);
  const totalDocsYear = scRec?.d1 ?? null;
  const totalDocs3Years = scRec?.d3 ?? null;
  const hijackAlert = auditMatch?.hijack_alert ?? null;

  const combinedSubjectAreaNames = Array.from(
    new Set(
      [...subjectAreas.map((s) => s.name), ...scimagoCategories.map((c) => c.name)]
        .map((n) => String(n || '').trim())
        .filter((n) => n.length > 0)
    )
  );

  const predictiveRisk = computeJournalDiscontinuationRisk({
    inScopus,
    scopusActive,
    discontinuedReason: scopusDiscontinuedWarning,
    hijackAlert,
    quartile: officialQuartile,
    bestPercentile,
    citeScoreCurrent,
    citeScoreTracker,
    trackerCheckedLive: Boolean(entry),
    totalDocsYear,
    totalDocs3Years,
    publisher: resolvedPublisher,
    inDoaj,
    openAccess,
    openAccessDiamond,
    subjectAreaNames: combinedSubjectAreaNames,
    targetFaculty: opts?.faculty || null,
  });

  return {
    found: true,
    title: resolvedTitle,
    publisher: resolvedPublisher,
    issnPrint,
    issnOnline,
    inScopus,
    scopusActive,
    scopusDiscontinuedWarning,
    hijackAlert,
    coverageYears: covStart
      ? `${covStart} – ${
          covEnd ||
          (scopusActive ? 'Presente' : auditMatch?.discontinued_date_label || 'Cobertura cerrada')
        }`
      : auditMatch?.discontinued_date_label || scRec?.cov || null,
    quartile: officialQuartile,
    scimagoQuartile,
    citeScoreQuartile,
    scimagoYear: scimagoHit?.year ?? null,
    scimagoCategories,
    openAccessDiamond,
    totalDocsYear,
    totalDocs3Years,
    volumeInflationAlert,
    bestPercentile,
    citeScoreCurrent,
    citeScoreCurrentYear,
    citeScoreTracker,
    citeScoreTrackerYear,
    sjr,
    sjrYear,
    snip,
    snipYear,
    hIndex,
    inDoaj,
    openAccess,
    subjectAreas,
    scopusUrl,
    scimagoUrl,
    sourcesChecked,
    predictiveRisk,
  };
}

/* ============================================================================
 * 3. CONSULTA EN VIVO DE ARTÍCULO POR DOI O SCOPUS EID (Incluye lógica Python @auid)
 * ============================================================================ */
export interface LiveArticleAuthor {
  fullName: string;
  scopusAuthorId: string | null;
  affiliationId: string | null;
  isUnisimon: boolean;
}

export interface LiveArticleLookupResult {
  found: boolean;
  source: string;
  eid: string | null;
  doi: string | null;
  title: string;
  journalName: string;
  issn: string | null;
  publisher: string;
  publicationDate: string | null;
  year: number;
  citedByCount: number;
  quartile: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C';
  citeScore: number | null;
  sjr: number | null;
  authors: LiveArticleAuthor[];
  unisimonAuthors: LiveArticleAuthor[];
  correspondingAuthor: string | null;
}

export async function lookupArticleMetadataLive(rawQuery: string): Promise<LiveArticleLookupResult> {
  const cleaned = (rawQuery || '')
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .trim();

  const isEid = /^2-s2\.0-\d+$/i.test(cleaned);

  // 1. Try Elsevier Abstract Retrieval API (view=FULL)
  const absUrl = isEid
    ? `https://api.elsevier.com/content/abstract/eid/${encodeURIComponent(cleaned)}?view=FULL`
    : `https://api.elsevier.com/content/abstract/doi/${cleaned}?view=FULL`;

  const absRes = await elsevierFetchJson(absUrl);
  if (absRes.ok && absRes.data?.['abstracts-retrieval-response']) {
    const resp = absRes.data['abstracts-retrieval-response'];
    const core = resp.coredata || {};
    let authorsRaw = resp?.authors?.author || [];
    if (authorsRaw && !Array.isArray(authorsRaw)) authorsRaw = [authorsRaw];

    // Exact extraction logic from institutional Python script (@auid + preferred-name + current affiliation)
    const authors: LiveArticleAuthor[] = authorsRaw.map((autorInfo: any) => {
      const pref = autorInfo?.['preferred-name'] || {};
      let fullName = '';
      if (pref && (pref['given-name'] || pref.surname)) {
        fullName = `${pref['given-name'] || ''} ${pref.surname || ''}`.trim();
      } else if (autorInfo?.['ce:given-name'] || autorInfo?.['ce:surname']) {
        fullName = `${autorInfo['ce:given-name'] || ''} ${autorInfo['ce:surname'] || ''}`.trim();
      } else {
        fullName = autorInfo?.['ce:indexed-name'] || 'Autor';
      }

      const scopusAuthorId = autorInfo?.['@auid'] || null;
      const affInfo = autorInfo?.affiliation;
      let affiliationId: string | null = null;
      const allAffIds: string[] = [];
      if (Array.isArray(affInfo)) {
        for (const af of affInfo) {
          if (af?.['@id']) allAffIds.push(String(af['@id']));
          if (af?.['@current'] === 'true' && af?.['@id']) affiliationId = String(af['@id']);
        }
        if (!affiliationId && allAffIds.length > 0) affiliationId = allAffIds[0];
      } else if (affInfo && typeof affInfo === 'object' && affInfo['@id']) {
        affiliationId = String(affInfo['@id']);
        allAffIds.push(affiliationId);
      }

      const isUnisimon = allAffIds.some((id) => UNISIMON_AFIDS.includes(id));
      return { fullName, scopusAuthorId, affiliationId, isUnisimon };
    });

    const corrPerson = resp?.item?.bibrecord?.head?.correspondence?.person;
    const correspondingAuthor = corrPerson
      ? `${corrPerson['ce:given-name'] || ''} ${corrPerson['ce:surname'] || corrPerson['ce:indexed-name'] || ''}`.trim()
      : null;

    const rawIssn = core['prism:eIssn'] || core['prism:issn'] || null;
    const issnStr = Array.isArray(rawIssn) ? formatIssn(rawIssn[0]) : formatIssn(String(rawIssn || '').split(' ')[0]);
    const journalMeta = issnStr ? await lookupJournalMetadataLive(issnStr) : null;

    const coverDate = core['prism:coverDate'] || null;
    const year = coverDate ? parseInt(String(coverDate).slice(0, 4), 10) || new Date().getFullYear() : new Date().getFullYear();

    return {
      found: true,
      source: 'Elsevier Scopus API (Vista FULL)',
      eid: core.eid || (isEid ? cleaned : null),
      doi: core['prism:doi'] || (!isEid ? cleaned : null),
      title: core['dc:title'] || '',
      journalName: core['prism:publicationName'] || journalMeta?.title || '',
      issn: issnStr || journalMeta?.issnOnline || journalMeta?.issnPrint || null,
      publisher: journalMeta?.publisher || core['dc:publisher'] || '',
      publicationDate: coverDate,
      year,
      citedByCount: parseInt(String(core['citedby-count'] || '0'), 10) || 0,
      quartile: journalMeta?.quartile || 'S/C',
      citeScore: journalMeta?.citeScoreCurrent ?? null,
      sjr: journalMeta?.sjr ?? null,
      authors,
      unisimonAuthors: authors.filter((a) => a.isUnisimon),
      correspondingAuthor,
    };
  }

  // 2. Fallback to Crossref + OpenAlex if DOI is not yet in Scopus
  if (!isEid && cleaned.includes('/')) {
    const crRes = await fetch(`https://api.crossref.org/works/${cleaned}`, {
      headers: { 'User-Agent': 'PubManagerUnisimon/2.0 (mailto:dptopublicaciones@unisimon.edu.co)' },
      cache: 'no-store',
    }).catch(() => null);

    if (crRes && crRes.ok) {
      const crJson = await crRes.json();
      const msg = crJson?.message || {};
      const issnCandidate = formatIssn(msg.ISSN?.[0]);
      const journalMeta = issnCandidate ? await lookupJournalMetadataLive(issnCandidate) : null;
      const dateParts = msg.published?.['date-parts']?.[0] || msg.created?.['date-parts']?.[0] || [];
      const pubYear = Number(dateParts[0]) || new Date().getFullYear();
      const pubDate =
        dateParts.length >= 3
          ? `${dateParts[0]}-${String(dateParts[1]).padStart(2, '0')}-${String(dateParts[2]).padStart(2, '0')}`
          : dateParts.length >= 1
            ? `${dateParts[0]}-01-01`
            : null;

      const authors: LiveArticleAuthor[] = (msg.author || []).map((a: any) => {
        const affText = JSON.stringify(a.affiliation || '').toLowerCase();
        const isUnisimon = affText.includes('simón bolívar') || affText.includes('simon bolivar');
        return {
          fullName: `${a.given || ''} ${a.family || ''}`.trim() || a.name || 'Autor',
          scopusAuthorId: null,
          affiliationId: null,
          isUnisimon,
        };
      });

      return {
        found: true,
        source: 'Crossref + Scopus Journal API',
        eid: null,
        doi: msg.DOI || cleaned,
        title: Array.isArray(msg.title) ? msg.title[0] || '' : String(msg.title || ''),
        journalName: (Array.isArray(msg['container-title']) ? msg['container-title'][0] : msg['container-title']) || journalMeta?.title || '',
        issn: issnCandidate || null,
        publisher: journalMeta?.publisher || msg.publisher || '',
        publicationDate: pubDate,
        year: pubYear,
        citedByCount: Number(msg['is-referenced-by-count'] || 0),
        quartile: journalMeta?.quartile || 'S/C',
        citeScore: journalMeta?.citeScoreCurrent ?? null,
        sjr: journalMeta?.sjr ?? null,
        authors,
        unisimonAuthors: authors.filter((a) => a.isUnisimon),
        correspondingAuthor: null,
      };
    }
  }

  return {
    found: false,
    source: 'none',
    eid: null,
    doi: null,
    title: '',
    journalName: '',
    issn: null,
    publisher: '',
    publicationDate: null,
    year: new Date().getFullYear(),
    citedByCount: 0,
    quartile: 'S/C',
    citeScore: null,
    sjr: null,
    authors: [],
    unisimonAuthors: [],
    correspondingAuthor: null,
  };
}

/* ============================================================================
 * 4. SINCRONIZADOR EN VIVO DE LAS 5 REVISTAS UNISIMÓN (Scopus + OpenAlex + OJS/Crossref)
 * ============================================================================ */
export async function syncUnisimonJournalsLive() {
  const admin = getArticlesServiceClient();
  // Primero sincronizamos Google Scholar (Índice h Total, h5 Desde 2021, i10 y citas anuales)
  const scholarPayload = await syncGoogleScholarJournalsLive(true).catch(() => null);

  const { data: journals, error: jErr } = await admin.from('journals').select('*');
  if (jErr || !journals) {
    throw new Error(jErr?.message || 'No se pudieron consultar las revistas en Supabase');
  }

  const summary: Array<{
    journalName: string;
    inScopus: boolean;
    scimagoBestQuartile: string | null;
    scimagoCategoriesSynced: number;
    sjr: number | null;
    citeScore: number | null;
    citeScoreTracker: number | null;
    hIndex: number | null;
    hIndexRecent5y: number | null;
    scholarCitations: number | null;
    newArticlesImported: number;
  }> = [];

  for (const j of journals) {
    const issn = j.issn_online || j.issn_print;
    const meta = issn ? await lookupJournalMetadataLive(issn) : null;
    const scholarRec = scholarPayload?.journals?.[j.id] || null;

    // 1. Priorizar siempre el Índice h oficial de Google Scholar sobre OpenAlex/SCImago
    const nextHIndex = scholarRec?.hIndexTotal ?? j.h_index ?? meta?.hIndex ?? null;
    if (nextHIndex != null && nextHIndex !== j.h_index) {
      await admin.from('journals').update({ h_index: nextHIndex, updated_at: new Date().toISOString() }).eq('id', j.id);
    }

    // 1b. Sync Official SCImago SJR Quartiles per Subject Category into journal_indexations!
    let scimagoCategoriesSynced = 0;
    if (meta?.scimagoYear && meta.scimagoCategories && meta.scimagoCategories.length > 0) {
      const targetYear = meta.scimagoYear;
      // Mark prior scopus years as vencida
      await admin
        .from('journal_indexations')
        .update({ status: 'vencida' })
        .eq('journal_id', j.id)
        .eq('indexer', 'scopus')
        .lt('year', targetYear);

      const { data: existingIdx } = await admin
        .from('journal_indexations')
        .select('id, subject_category, category')
        .eq('journal_id', j.id)
        .eq('indexer', 'scopus')
        .eq('year', targetYear);

      for (const cat of meta.scimagoCategories) {
        if (cat.quartile === 'S/C') continue;
        const match = (existingIdx || []).find(
          (row: any) => String(row.subject_category || '').toLowerCase() === cat.name.toLowerCase()
        );
        if (match?.id) {
          await admin
            .from('journal_indexations')
            .update({ category: cat.quartile, subject_category: cat.name, status: 'vigente' })
            .eq('id', match.id);
        } else {
          await admin.from('journal_indexations').insert({
            journal_id: j.id,
            indexer: 'scopus',
            category: cat.quartile,
            subject_category: cat.name,
            year: targetYear,
            status: 'vigente',
          });
        }
        scimagoCategoriesSynced++;
      }
    }

    // 2. Multi-year SJR & CiteScore History (2018-2026) via Elsevier Serial API (?date=2018-2026)
    if (issn && meta?.inScopus) {
      const compactIssn = issn.replace(/[^0-9Xx]/g, '');
      const multiRes = await elsevierFetchJson(
        `https://api.elsevier.com/content/serial/title/issn/${compactIssn}?date=2018-2026&view=CITESCORE`
      );
      const multiEntry = multiRes.ok ? multiRes.data?.['serial-metadata-response']?.entry?.[0] : null;
      if (multiEntry && !multiEntry.error) {
        const sjrMap = new Map<number, number>();
        for (const sItem of multiEntry?.SJRList?.SJR || []) {
          const yr = parseInt(String(sItem?.['@year'] || ''), 10);
          const val = parseFloat(String(sItem?.['$'] || ''));
          if (!isNaN(yr) && !isNaN(val)) sjrMap.set(yr, val);
        }
        const csMap = new Map<number, { cs: number; status: string }>();
        for (const cItem of multiEntry?.citeScoreYearInfoList?.citeScoreYearInfo || []) {
          const yr = parseInt(String(cItem?.['@year'] || ''), 10);
          const val = parseFloat(String(cItem?.citeScoreInformationList?.[0]?.citeScoreInfo?.[0]?.citeScore || ''));
          if (!isNaN(yr) && !isNaN(val)) csMap.set(yr, { cs: val, status: cItem?.['@status'] || 'Complete' });
        }

        const allMetricYears = Array.from(new Set([...sjrMap.keys(), ...csMap.keys()])).sort();
        for (const yr of allMetricYears) {
          const sjrVal = sjrMap.get(yr) ?? null;
          const csObj = csMap.get(yr);
          const csVal = csObj ? csObj.cs : null;
          const { data: existingM } = await admin
            .from('journal_metrics')
            .select('id, h_index')
            .eq('journal_id', j.id)
            .eq('year', yr)
            .maybeSingle();

          const metricRow = {
            journal_id: j.id,
            year: yr,
            sjr: sjrVal,
            cite_score: csVal,
            h_index:
              yr === new Date().getFullYear() && scholarRec?.hIndexTotal
                ? scholarRec.hIndexTotal
                : existingM?.h_index ?? (yr >= 2025 ? nextHIndex : null),
            source: csObj?.status === 'In-Progress' ? 'scopus_tracker' : 'scopus',
          };
          if (existingM?.id) {
            await admin.from('journal_metrics').update(metricRow).eq('id', existingM.id);
          } else {
            await admin.from('journal_metrics').insert(metricRow);
          }
        }
      }
    } else if (nextHIndex != null) {
      const yr = new Date().getFullYear();
      const { data: existingM } = await admin
        .from('journal_metrics')
        .select('id')
        .eq('journal_id', j.id)
        .eq('year', yr)
        .maybeSingle();
      if (!existingM?.id) {
        await admin.from('journal_metrics').insert({
          journal_id: j.id,
          year: yr,
          h_index: nextHIndex,
          source: 'openalex',
        });
      }
    }

    // 3. Auto-import newly published OJS articles via Crossref Journal Works API (by ISSN)
    let newArticlesImported = 0;
    if (issn) {
      const crWorks = await fetch(
        `https://api.crossref.org/journals/${encodeURIComponent(issn)}/works?rows=35&sort=published&order=desc`,
        {
          headers: { 'User-Agent': 'PubManagerUnisimon/2.0 (mailto:dptopublicaciones@unisimon.edu.co)' },
          cache: 'no-store',
        }
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

      const items = crWorks?.message?.items || [];
      if (items.length > 0) {
        const { data: existingArts } = await admin
          .from('journal_articles')
          .select('doi, title, ojs_id')
          .eq('journal_id', j.id);

        const existingDois = new Set(
          (existingArts || [])
            .map((a: any) => String(a.doi || '').toLowerCase().replace(/^https?:\/\/doi\.org\//i, '').trim())
            .filter(Boolean)
        );
        const existingTitles = new Set(
          (existingArts || []).map((a: any) => String(a.title || '').toLowerCase().trim()).filter(Boolean)
        );
        const existingOjsIds = new Set((existingArts || []).map((a: any) => Number(a.ojs_id)).filter(Boolean));

        for (const item of items) {
          const cleanDoi = String(item.DOI || '').toLowerCase().trim();
          const title = (Array.isArray(item.title) ? item.title[0] : item.title || '').trim();
          if (!title || title.length < 8) continue;
          if (/^(editorial|presentaci[oó]n|contenido|tabla de contenido|preliminares)$/i.test(title)) continue;
          if ((cleanDoi && existingDois.has(cleanDoi)) || existingTitles.has(title.toLowerCase())) continue;

          // Extract numeric OJS article ID from Unisimón DOI (e.g. 10.17081/psico.29.56.8375 -> 8375)
          const ojsMatch = cleanDoi.match(/\.(\d{3,7})$/);
          const candidateOjsId = ojsMatch ? parseInt(ojsMatch[1], 10) : null;
          if (candidateOjsId && existingOjsIds.has(candidateOjsId)) continue;

          const dp = item.published?.['date-parts']?.[0] || item.created?.['date-parts']?.[0] || [];
          const pubDate =
            dp.length >= 3
              ? `${dp[0]}-${String(dp[1]).padStart(2, '0')}-${String(dp[2]).padStart(2, '0')}T00:00:00+00:00`
              : dp.length >= 1
                ? `${dp[0]}-01-01T00:00:00+00:00`
                : new Date().toISOString();

          const rawAbstract = String(item.abstract || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          const insertPayload: Record<string, any> = {
            journal_id: j.id,
            ojs_id: candidateOjsId,
            title: title.slice(0, 500),
            abstract: rawAbstract ? rawAbstract.slice(0, 10000) : null,
            section: 'Artículos de investigación',
            language: item.language || 'es_ES',
            doi: cleanDoi || null,
            ojs_url: item.URL || (cleanDoi ? `https://doi.org/${cleanDoi}` : null),
            status: 'Publicado',
            submission_date: pubDate,
            last_modified: pubDate,
          };

          const { data: insertedArt, error: insErr } = await admin
            .from('journal_articles')
            .insert(insertPayload)
            .select('id')
            .single();

          if (!insErr && insertedArt?.id) {
            newArticlesImported++;
            existingDois.add(cleanDoi);
            existingTitles.add(title.toLowerCase());
            if (candidateOjsId) existingOjsIds.add(candidateOjsId);

            // Insert article_authors
            const itemAuthors = Array.isArray(item.author) ? item.author : [];
            if (itemAuthors.length > 0) {
              const authorRows = itemAuthors.map((au: any, idx: number) => ({
                article_id: insertedArt.id,
                author_order: idx + 1,
                first_name: au.given || '',
                last_name: au.family || au.name || '',
                orcid: au.ORCID ? String(au.ORCID).replace(/^https?:\/\/orcid\.org\//i, '') : null,
                affiliation: au.affiliation?.[0]?.name || null,
              }));
              await admin.from('article_authors').insert(authorRows);
            }
          }
        }
      }
    }

    summary.push({
      journalName: j.name,
      inScopus: Boolean(meta?.inScopus),
      scimagoBestQuartile: meta?.scimagoQuartile || null,
      scimagoCategoriesSynced,
      sjr: meta?.sjr ?? null,
      citeScore: meta?.citeScoreCurrent ?? null,
      citeScoreTracker: meta?.citeScoreTracker ?? null,
      hIndex: nextHIndex,
      hIndexRecent5y: scholarRec?.hIndexRecent ?? null,
      scholarCitations: scholarRec?.citationsTotal ?? null,
      newArticlesImported,
    });
  }

  // 4. Also run native OJS REST API v1 sync (submissions in review/rejected, abstract & PDF views, editorial stats)
  const ojsRestSync = await syncAllOjsJournalsViaRestApi(100, 80).catch((e) => ({
    enabled: false,
    error: e?.message || 'Error en OJS REST API',
    details: [],
  }));

  return {
    syncedAt: new Date().toISOString(),
    journalsProcessed: summary.length,
    totalNewArticles: summary.reduce((s, x) => s + x.newArticlesImported, 0),
    scholarProvider: scholarPayload?.providerMode || 'direct_public_profile',
    details: summary,
    ojsRestSync,
  };
}

export async function importScimagoCsvAndSync(csvContent: string, explicitYear?: number) {
  const payload = parseScimagoCsvContent(csvContent, explicitYear);
  await saveScimagoCloudPayload(payload);
  const journalSync = await syncUnisimonJournalsLive();
  return {
    scimagoYear: payload.year,
    totalScimagoJournals: payload.totalJournals,
    updatedAt: payload.updatedAt,
    journalSync,
  };
}

export async function getScimagoStatusSummary() {
  const admin = getArticlesServiceClient();
  const { data: latestSjrRow } = await admin
    .from('journal_metrics')
    .select('year, sjr')
    .not('sjr', 'is', null)
    .order('year', { ascending: false })
    .limit(1)
    .maybeSingle();

  const freshness = await evaluateScimagoFreshness(latestSjrRow?.year ?? null);
  return {
    loaded: freshness.loaded,
    year: freshness.loadedYear,
    expectedYear: freshness.expectedYear,
    totalJournals: freshness.totalJournals,
    updatedAt: freshness.updatedAt,
    status: freshness.status,
    severity: freshness.severity,
    nextExpectedWindow: freshness.nextExpectedWindow,
    title: freshness.title,
    message: freshness.message,
    downloadUrl: freshness.downloadUrl,
  };
}

/* ============================================================================
 * 5. PERSISTENCIA RELACIONAL 100% POSTGRESQL PARA APC, TRADUCCIONES, ESCUELA, COMPILATIO Y DATAWAVE
 * ============================================================================ */
export async function loadApcCloudStore(forceRefresh = false) {
  return getOrComputeServerCache(
    'apc-store',
    'all',
    async () => {
      const admin = getArticlesServiceClient();
      const [paymentRows, budgetRows] = await Promise.all([
        fetchAllPgRows<any>(admin, 'apc_payments', 'id, year, consecutive, facultad, cedula, investigador, sdg_goals, sdg_source, sdg_details, payload, updated_at', {
          column: 'year',
          ascending: false,
        }),
        fetchAllPgRows<any>(admin, 'apc_budgets', 'year, allocated_budget, notes, updated_by, updated_at', {
          column: 'year',
          ascending: true,
        }),
      ]);

      let latestUpdated = new Date(0).toISOString();
      const payments = paymentRows.map((r) => {
        if (r.updated_at && r.updated_at > latestUpdated) latestUpdated = r.updated_at;
        const base = r.payload && typeof r.payload === 'object' ? r.payload : {};
        return {
          ...base,
          id: r.id,
          year: r.year,
          consecutive: r.consecutive ?? base.consecutive,
          investigador: r.investigador || base.investigador,
          cedula: r.cedula || base.cedula || null,
          sdg_goals: Array.isArray(r.sdg_goals) && r.sdg_goals.length > 0 ? r.sdg_goals : base.sdg_goals || [],
          sdg_source: r.sdg_source || base.sdg_source || null,
          sdg_details: Array.isArray(r.sdg_details) && r.sdg_details.length > 0 ? r.sdg_details : base.sdg_details || [],
          facultad: normalizeUnisimonFaculty(r.facultad || base.facultad, base.programa_academico || '', {
            fallback: r.facultad || base.facultad || 'Ciencias de la Salud',
          }),
        };
      });

      const budgets = budgetRows.map((b) => ({
        year: Number(b.year),
        allocated_budget: Number(b.allocated_budget || 0),
        notes: b.notes || null,
        updated_by: b.updated_by || null,
        updated_at: b.updated_at || null,
      }));

      return {
        updatedAt: latestUpdated > '1971' ? latestUpdated : new Date().toISOString(),
        source: 'postgresql',
        payments,
        budgets,
      };
    },
    { forceRefresh }
  );
}

export async function saveApcCloudStore(payload: { payments?: any[]; budgets?: any[]; updatedBy?: string }) {
  const admin = getArticlesServiceClient();
  const maps = await buildRelationalLookupMaps(admin);
  const updatedBy = payload.updatedBy || 'system';
  const nowIso = new Date().toISOString();

  if (Array.isArray(payload.budgets)) {
    const bRows = payload.budgets.map((b) => ({
      year: Number(b.year),
      allocated_budget: Number(b.allocated_budget || 0),
      notes: b.notes || null,
      updated_by: updatedBy,
      updated_at: nowIso,
    }));
    if (bRows.length > 0) {
      await admin.from('apc_budgets').upsert(bRows, { onConflict: 'year' });
    }
  }

  if (Array.isArray(payload.payments)) {
    const existing = await fetchAllPgRows<any>(admin, 'apc_payments', 'id');
    const incomingIds = new Set(payload.payments.map((p) => String(p.id)));
    const deletedIds = existing.map((r) => r.id).filter((id) => !incomingIds.has(id));
    if (deletedIds.length > 0) {
      await admin.from('apc_payments').delete().in('id', deletedIds);
    }

    const pRows = payload.payments.map((p, idx) => {
      const resMatch = maps.findResearcher({
        cedula: p.cedula,
        name: p.investigador,
        altName: p.autor_correspondencia,
      });
      const canonFac = normalizeUnisimonFaculty(p.facultad, p.programa_academico || '', {
        fallback: resMatch?.faculty || 'Ciencias de la Salud',
      });
      const facId = maps.facultyNameToId.get(canonFac) || null;
      const cleanCedula = cleanDigits(p.cedula) || resMatch?.doc_id || p.cedula || null;
      const cleanPayload = { ...p, facultad: canonFac, cedula: cleanCedula };

      return {
        id: String(p.id || `apc-${p.year || 2026}-${idx + 1}`),
        year: Number(p.year || new Date().getFullYear()),
        consecutive: p.consecutive != null ? Number(p.consecutive) : null,
        researcher_id: resMatch?.id || null,
        faculty_id: facId,
        investigador: p.investigador || resMatch?.name || 'Investigador Unisimón',
        cedula: cleanCedula,
        facultad: canonFac,
        programa_academico: p.programa_academico || null,
        grupo_investigacion: p.grupo_investigacion || null,
        articulo: p.articulo || 'Sin título',
        revista: p.revista || null,
        issn: p.issn || null,
        cuartil: p.cuartil || null,
        beneficiario: p.beneficiario || null,
        moneda: p.moneda || null,
        monto_divisa: p.monto_divisa != null ? Number(p.monto_divisa) : null,
        valor_pagado_pesos: Number(p.valor_pagado_pesos || 0),
        valor_retenido_pesos: Number(p.valor_retenido_pesos || 0),
        es_proyectado: Boolean(p.es_proyectado),
        estado_solicitud: p.estado_solicitud || null,
        estado_final: p.estado_final || null,
        fecha_autorizacion: p.fecha_autorizacion || null,
        fecha_pago: p.fecha_pago || null,
        autorizado_por: p.autorizado_por || null,
        orden_compra: p.orden_compra || null,
        en_scopus: Boolean(p.en_scopus),
        en_scopus_afid_unisimon: Boolean(p.en_scopus_afid_unisimon),
        scopus_eid: p.scopus_eid || null,
        scopus_doi: p.scopus_doi || null,
        scopus_cited_by: Number(p.scopus_cited_by || 0),
        sdg_goals: Array.isArray(p.sdg_goals) ? p.sdg_goals : [],
        sdg_source: p.sdg_source || null,
        sdg_details: Array.isArray(p.sdg_details) ? p.sdg_details : [],
        payload: cleanPayload,
        updated_by: updatedBy,
        updated_at: nowIso,
      };
    });

    for (let i = 0; i < pRows.length; i += 200) {
      const { error } = await admin.from('apc_payments').upsert(pRows.slice(i, i + 200), { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }
  }

  invalidateServerCache();
  return loadApcCloudStore(true);
}

export async function loadTranslationsCloudStore(forceRefresh = false) {
  return getOrComputeServerCache(
    'translations-store',
    'all',
    async () => {
      const admin = getArticlesServiceClient();
      const [orderRows, depositRows] = await Promise.all([
        fetchAllPgRows<any>(admin, 'translation_orders', 'id, assignment_number, facultad, requested_by, payload, updated_at', {
          column: 'confirmed_on',
          ascending: false,
        }),
        fetchAllPgRows<any>(admin, 'translation_deposits', 'id, deposit_date, amount_usd, withholding_tax_usd, received_usd, notes, payload, updated_at', {
          column: 'deposit_date',
          ascending: true,
        }),
      ]);

      let latestUpdated = new Date(0).toISOString();
      const orders = orderRows.map((r) => {
        if (r.updated_at && r.updated_at > latestUpdated) latestUpdated = r.updated_at;
        const base = r.payload && typeof r.payload === 'object' ? r.payload : {};
        const facRaw = r.facultad || base.facultad || null;
        return {
          ...base,
          id: r.id,
          assignment_number: r.assignment_number,
          requested_by: r.requested_by || base.requested_by || null,
          facultad: facRaw ? normalizeUnisimonFaculty(facRaw, '', { fallback: facRaw }) : null,
        };
      });

      const deposits = depositRows.map((d) => ({
        ...(d.payload && typeof d.payload === 'object' ? d.payload : {}),
        id: d.id,
        deposit_date: d.deposit_date,
        amount_usd: Number(d.amount_usd || 0),
        withholding_tax_usd: Number(d.withholding_tax_usd || 0),
        received_usd: Number(d.received_usd || 0),
        notes: d.notes || null,
      }));

      return {
        updatedAt: latestUpdated > '1971' ? latestUpdated : new Date().toISOString(),
        source: 'postgresql',
        orders,
        deposits,
      };
    },
    { forceRefresh }
  );
}

export async function saveTranslationsCloudStore(payload: { orders?: any[]; deposits?: any[]; updatedBy?: string }) {
  const admin = getArticlesServiceClient();
  const maps = await buildRelationalLookupMaps(admin);
  const updatedBy = payload.updatedBy || 'system';
  const nowIso = new Date().toISOString();

  if (Array.isArray(payload.deposits)) {
    const existingDep = await fetchAllPgRows<any>(admin, 'translation_deposits', 'id');
    const incomingDepIds = new Set(payload.deposits.map((d) => String(d.id)));
    const removedDepIds = existingDep.map((d) => d.id).filter((id) => !incomingDepIds.has(id));
    if (removedDepIds.length > 0) {
      await admin.from('translation_deposits').delete().in('id', removedDepIds);
    }

    const dRows = payload.deposits.map((d, idx) => ({
      id: String(d.id || `DEP-${d.deposit_date || idx}`),
      deposit_date: d.deposit_date,
      amount_usd: Number(d.amount_usd || 0),
      withholding_tax_usd: Number(d.withholding_tax_usd || 0),
      received_usd: Number(d.received_usd ?? d.amount_usd ?? 0),
      notes: d.notes || null,
      payload: d,
      updated_at: nowIso,
    }));
    if (dRows.length > 0) {
      await admin.from('translation_deposits').upsert(dRows, { onConflict: 'id' });
    }
  }

  if (Array.isArray(payload.orders)) {
    const existingOrd = await fetchAllPgRows<any>(admin, 'translation_orders', 'id');
    const incomingOrdIds = new Set(payload.orders.map((o) => String(o.id || o.assignment_number)));
    const removedOrdIds = existingOrd.map((o) => o.id).filter((id) => !incomingOrdIds.has(id));
    if (removedOrdIds.length > 0) {
      await admin.from('translation_orders').delete().in('id', removedOrdIds);
    }

    const oRows = payload.orders.map((o, idx) => {
      const resMatch = maps.findResearcher({
        cedula: o.cedula || o.docente_id,
        email: o.researcher_email,
        name: o.investigador_estandarizado,
        altName: o.researcher_team,
      });
      const staff = maps.resolveStaffId(o.requested_by);
      const rawFac = o.facultad || resMatch?.faculty || null;
      const canonFac = rawFac ? normalizeUnisimonFaculty(rawFac, '', { fallback: '' }) || null : null;
      const facId = canonFac ? maps.facultyNameToId.get(canonFac) || null : null;
      const assignNum = String(o.assignment_number || o.id || `UNISIL-${idx + 1}`).trim();
      const canonReqBy = staff ? staff.canonicalName : o.requested_by || null;
      const cleanCedula = cleanDigits(o.cedula || o.docente_id) || resMatch?.doc_id || null;
      const cleanPayload = {
        ...o,
        id: String(o.id || assignNum),
        assignment_number: assignNum,
        requested_by: canonReqBy,
        facultad: canonFac,
        cedula: cleanCedula,
      };

      return {
        id: String(o.id || assignNum),
        assignment_number: assignNum,
        year: o.year != null ? Number(o.year) : null,
        researcher_id: resMatch?.id || null,
        faculty_id: facId,
        requested_by_staff_id: staff?.id || null,
        requested_by: canonReqBy,
        researcher_team: o.researcher_team || null,
        investigador_estandarizado: o.investigador_estandarizado || resMatch?.name || null,
        cedula: cleanCedula,
        researcher_email: o.researcher_email || resMatch?.email || null,
        facultad: canonFac,
        manuscript_title: o.manuscript_title || null,
        journal: o.journal || null,
        quartile: o.quartile || null,
        service: o.service || null,
        status: o.status || null,
        word_count: o.word_count != null ? Number(o.word_count) : null,
        fee_usd: Number(o.fee_usd || 0),
        fee_cop_estimado: Number(o.fee_cop_estimado || Math.round(Number(o.fee_usd || 0) * 3950)),
        charged_to_deposit: o.charged_to_deposit !== false,
        confirmed_on: o.confirmed_on || null,
        delivered_on: o.delivered_on || null,
        turnaround_days: o.turnaround_days != null ? Number(o.turnaround_days) : null,
        inquiry_number: o.inquiry_number || null,
        notes: o.notes || null,
        payload: cleanPayload,
        updated_by: updatedBy,
        updated_at: nowIso,
      };
    });

    for (let i = 0; i < oRows.length; i += 200) {
      const { error } = await admin.from('translation_orders').upsert(oRows.slice(i, i + 200), { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }
  }

  invalidateServerCache();
  return loadTranslationsCloudStore(true);
}

export interface EditorsSchoolSession {
  id: string;
  title: string;
  speaker: string;
  sessionDate: string;
  modality: 'Presencial' | 'Virtual' | 'Híbrida';
  targetAudience: string;
  attendeesCount: number;
  status: 'Programada' | 'Realizada' | 'Cancelada';
  recordingOrMaterialUrl?: string | null;
  notes?: string | null;
  createdAt: string;
}

export async function loadEditorsSchoolStore(forceRefresh = false): Promise<{
  updatedAt: string;
  source: string;
  programMetadata?: any;
  facultyTeam?: any[];
  editions?: any[];
  sessions: EditorsSchoolSession[];
}> {
  return getOrComputeServerCache(
    'editors-school-store',
    'all',
    async () => {
      const admin = getArticlesServiceClient();
      const [
        { data: metaRow },
        facultyRows,
        cohortRows,
        cohortSessionRows,
        cohortPartRows,
        genSessionRows,
      ] = await Promise.all([
        admin.from('editor_school_program_meta').select('*').eq('id', 'default').maybeSingle(),
        fetchAllPgRows<any>(admin, 'editor_school_faculty_team', '*', { column: 'sort_order', ascending: true }),
        fetchAllPgRows<any>(admin, 'editor_school_cohorts', '*', { column: 'cohort_number', ascending: true }),
        fetchAllPgRows<any>(admin, 'editor_school_cohort_sessions', '*', { column: 'session_number', ascending: true }),
        fetchAllPgRows<any>(admin, 'editor_school_cohort_participants', '*', { column: 'nombre', ascending: true }),
        fetchAllPgRows<any>(admin, 'editor_school_general_sessions', '*', { column: 'session_date', ascending: false }),
      ]);

      const sesByCohort = new Map<string, any[]>();
      for (const s of cohortSessionRows) {
        const list = sesByCohort.get(s.cohort_id) || [];
        list.push({
          id: s.id,
          number: s.session_number,
          date: s.session_date || '',
          dateLabel: s.date_label || '',
          time: s.time_label || '',
          hours: Number(s.hours || 2),
          modality: s.modality || 'Virtual',
          title: s.title || '',
          speaker: s.speaker || '',
          topics: s.topics || '',
          status: s.status || 'Realizada',
          recordingOrMaterialUrl: s.recording_url || null,
          notes: s.notes || null,
        });
        sesByCohort.set(s.cohort_id, list);
      }

      const partByCohort = new Map<string, any[]>();
      for (const p of cohortPartRows) {
        const list = partByCohort.get(p.cohort_id) || [];
        list.push({
          id: p.id,
          documento: p.documento || '',
          nombre: p.nombre,
          correo: p.correo || '',
          telefono: p.telefono || '',
          edad: p.edad,
          genero: p.genero || '',
          nivel: p.nivel || '',
          programa: p.programa || '',
          facultad: p.facultad || '',
          sede: p.sede || 'Barranquilla',
          semestre: p.semestre,
          promedio: p.promedio != null ? Number(p.promedio) : null,
          rol: p.rol || 'Estudiante',
          inscrito: Boolean(p.inscrito),
          certificado: Boolean(p.certificado),
          enPasantia: Boolean(p.en_pasantia),
          estado: p.estado || '',
        });
        partByCohort.set(p.cohort_id, list);
      }

      const editions = cohortRows.map((c) => ({
        id: c.id,
        cohortNumber: Number(c.cohort_number),
        cohortLabel: c.cohort_label,
        period: c.period || '',
        year: Number(c.year || 2026),
        title: c.title || '',
        subtitle: c.subtitle || '',
        datesLabel: c.dates_label || '',
        scheduleLabel: c.schedule_label || '',
        modality: c.modality || '',
        status: c.status || '',
        totalHours: Number(c.total_hours || 0),
        theoreticalHours: Number(c.theoretical_hours || 0),
        practicalHours: Number(c.practical_hours || 0),
        minAttendancePct: Number(c.min_attendance_pct || 80),
        elitePoints: Number(c.elite_points || 0),
        officialEnrolledCount: Number(c.official_enrolled_count || 0),
        guestProfessorsCount: Number(c.guest_professors_count || 0),
        officialCertifiedCount: Number(c.official_certified_count || 0),
        inPracticeCount: Number(c.in_practice_count || 0),
        brochureUrl: c.brochure_url || undefined,
        coverUrl: c.cover_url || undefined,
        description: c.description || '',
        sessions: sesByCohort.get(c.id) || [],
        participants: partByCohort.get(c.id) || [],
      }));

      const facultyTeam = facultyRows.map((f) => ({
        id: f.id,
        name: f.name,
        role: f.role || '',
        credentials: f.credentials || '',
        bio: f.bio || '',
        photoUrl: f.photo_url || '',
        modules: Array.isArray(f.modules) ? f.modules : [],
      }));

      const sessions: EditorsSchoolSession[] = genSessionRows.map((g) => ({
        id: g.id,
        title: g.title,
        speaker: g.speaker || '',
        sessionDate: g.session_date || '',
        modality: (g.modality as any) || 'Virtual',
        targetAudience: g.target_audience || '',
        attendeesCount: Number(g.attendees_count || 0),
        status: (g.status as any) || 'Realizada',
        recordingOrMaterialUrl: g.recording_url || null,
        notes: g.notes || null,
        createdAt: g.created_at || new Date().toISOString(),
      }));

      return {
        updatedAt: metaRow?.updated_at || new Date().toISOString(),
        source: 'postgresql',
        programMetadata: metaRow?.metadata || null,
        facultyTeam,
        editions,
        sessions,
      };
    },
    { forceRefresh }
  );
}

export async function saveEditorsSchoolStore(
  sessionsOrPayload: EditorsSchoolSession[] | { sessions?: EditorsSchoolSession[]; editions?: any[]; facultyTeam?: any[]; programMetadata?: any },
  updatedBy = 'system'
) {
  const admin = getArticlesServiceClient();
  const isArray = Array.isArray(sessionsOrPayload);
  const nowIso = new Date().toISOString();

  if (!isArray && sessionsOrPayload.programMetadata !== undefined) {
    await admin.from('editor_school_program_meta').upsert(
      { id: 'default', metadata: sessionsOrPayload.programMetadata || {}, updated_by: updatedBy, updated_at: nowIso },
      { onConflict: 'id' }
    );
  } else {
    await admin.from('editor_school_program_meta').upsert(
      { id: 'default', updated_by: updatedBy, updated_at: nowIso },
      { onConflict: 'id' }
    );
  }

  if (!isArray && Array.isArray(sessionsOrPayload.facultyTeam)) {
    const fRows = sessionsOrPayload.facultyTeam.map((f, idx) => ({
      id: String(f.id || `fac-school-${idx + 1}`),
      name: String(f.name || ''),
      role: f.role || null,
      credentials: f.credentials || null,
      bio: f.bio || null,
      photo_url: f.photoUrl || null,
      modules: Array.isArray(f.modules) ? f.modules : [],
      sort_order: idx + 1,
      updated_at: nowIso,
    }));
    if (fRows.length > 0) {
      await admin.from('editor_school_faculty_team').upsert(fRows, { onConflict: 'id' });
    }
  }

  if (!isArray && Array.isArray(sessionsOrPayload.editions)) {
    const incomingCohortIds = new Set(sessionsOrPayload.editions.map((e, i) => String(e.id || `cohort-${e.cohortNumber || i + 1}`)));
    const existingCohorts = await fetchAllPgRows<any>(admin, 'editor_school_cohorts', 'id');
    const removedCohorts = existingCohorts.map((c) => c.id).filter((id) => !incomingCohortIds.has(id));
    if (removedCohorts.length > 0) {
      await admin.from('editor_school_cohorts').delete().in('id', removedCohorts);
    }

    for (const ed of sessionsOrPayload.editions) {
      const cohortId = String(ed.id || `cohort-${ed.cohortNumber}`);
      await admin.from('editor_school_cohorts').upsert(
        {
          id: cohortId,
          cohort_number: Number(ed.cohortNumber || 1),
          cohort_label: String(ed.cohortLabel || `Cohorte ${ed.cohortNumber}`),
          period: ed.period || null,
          year: Number(ed.year || 2026),
          title: ed.title || null,
          subtitle: ed.subtitle || null,
          dates_label: ed.datesLabel || null,
          schedule_label: ed.scheduleLabel || null,
          modality: ed.modality || null,
          status: ed.status || null,
          total_hours: Number(ed.totalHours || 0),
          theoretical_hours: Number(ed.theoreticalHours || 0),
          practical_hours: Number(ed.practicalHours || 0),
          min_attendance_pct: Number(ed.minAttendancePct || 80),
          elite_points: Number(ed.elitePoints || 0),
          official_enrolled_count: Number(ed.officialEnrolledCount || 0),
          guest_professors_count: Number(ed.guestProfessorsCount || 0),
          official_certified_count: Number(ed.officialCertifiedCount || 0),
          in_practice_count: Number(ed.inPracticeCount || 0),
          brochure_url: ed.brochureUrl || null,
          cover_url: ed.coverUrl || null,
          description: ed.description || null,
          updated_at: nowIso,
        },
        { onConflict: 'id' }
      );

      if (Array.isArray(ed.sessions)) {
        const sIds = new Set(ed.sessions.map((s: any, idx: number) => String(s.id || `${cohortId}-ses-${idx + 1}`)));
        const { data: exS } = await admin.from('editor_school_cohort_sessions').select('id').eq('cohort_id', cohortId);
        const remS = (exS || []).map((r: any) => r.id).filter((id: string) => !sIds.has(id));
        if (remS.length > 0) await admin.from('editor_school_cohort_sessions').delete().in('id', remS);

        const sRows = ed.sessions.map((s: any, idx: number) => ({
          id: String(s.id || `${cohortId}-ses-${idx + 1}`),
          cohort_id: cohortId,
          session_number: s.number != null ? Number(s.number) : idx + 1,
          session_date: s.date || null,
          date_label: s.dateLabel || null,
          time_label: s.time || null,
          hours: Number(s.hours || 2),
          modality: s.modality || 'Virtual',
          title: s.title || '',
          speaker: s.speaker || '',
          topics: s.topics || '',
          status: s.status || 'Programada',
          recording_url: s.recordingOrMaterialUrl || null,
          notes: s.notes || null,
          updated_at: nowIso,
        }));
        if (sRows.length > 0) {
          await admin.from('editor_school_cohort_sessions').upsert(sRows, { onConflict: 'id' });
        }
      }

      if (Array.isArray(ed.participants)) {
        const pIds = new Set(ed.participants.map((p: any, idx: number) => String(p.id || `${cohortId}-part-${idx + 1}`)));
        const { data: exP } = await admin.from('editor_school_cohort_participants').select('id').eq('cohort_id', cohortId);
        const remP = (exP || []).map((r: any) => r.id).filter((id: string) => !pIds.has(id));
        if (remP.length > 0) await admin.from('editor_school_cohort_participants').delete().in('id', remP);

        const pRows = ed.participants.map((p: any, idx: number) => ({
          id: String(p.id || `${cohortId}-part-${idx + 1}`),
          cohort_id: cohortId,
          documento: p.documento ? String(p.documento) : null,
          nombre: String(p.nombre || 'Participante'),
          correo: p.correo || null,
          telefono: p.telefono || null,
          edad: p.edad != null ? Number(p.edad) : null,
          genero: p.genero || null,
          nivel: p.nivel || null,
          programa: p.programa || null,
          facultad: p.facultad || null,
          sede: p.sede || 'Barranquilla',
          semestre: p.semestre != null ? Number(p.semestre) : null,
          promedio: p.promedio != null ? Number(p.promedio) : null,
          rol: p.rol || 'Estudiante',
          inscrito: p.inscrito !== false,
          certificado: Boolean(p.certificado),
          en_pasantia: Boolean(p.enPasantia),
          estado: p.estado || null,
          updated_at: nowIso,
        }));
        if (pRows.length > 0) {
          await admin.from('editor_school_cohort_participants').upsert(pRows, { onConflict: 'id' });
        }
      }
    }
  }

  const nextGenSessions = isArray ? sessionsOrPayload : sessionsOrPayload.sessions;
  if (Array.isArray(nextGenSessions)) {
    const gIds = new Set(nextGenSessions.map((s, idx) => String(s.id || `gen-ses-${idx + 1}`)));
    const exG = await fetchAllPgRows<any>(admin, 'editor_school_general_sessions', 'id');
    const remG = exG.map((r) => r.id).filter((id) => !gIds.has(id));
    if (remG.length > 0) await admin.from('editor_school_general_sessions').delete().in('id', remG);

    const gRows = nextGenSessions.map((s, idx) => ({
      id: String(s.id || `gen-ses-${idx + 1}`),
      title: String(s.title || 'Sesión'),
      speaker: s.speaker || null,
      session_date: s.sessionDate || null,
      modality: s.modality || 'Virtual',
      target_audience: s.targetAudience || null,
      attendees_count: Number(s.attendeesCount || 0),
      status: s.status || 'Realizada',
      recording_url: s.recordingOrMaterialUrl || null,
      notes: s.notes || null,
      created_at: s.createdAt || nowIso,
      updated_at: nowIso,
    }));
    if (gRows.length > 0) {
      await admin.from('editor_school_general_sessions').upsert(gRows, { onConflict: 'id' });
    }
  }

  invalidateServerCache();
  return loadEditorsSchoolStore(true);
}

export async function loadCompilatioStore(forceRefresh = false): Promise<{
  updatedAt: string;
  updatedBy?: string;
  software: string;
  thresholdSimilarityPct: number;
  collections: Record<string, unknown>[];
  improvementCases: Record<string, unknown>[];
  records: Array<{
    id: string;
    year: number;
    faculty?: string;
    reviewerName?: string;
    docHash?: string;
    sourceFile?: string;
    collectionId?: string;
    collectionLabel?: string;
    docType?: string;
    fileName?: string;
    inferredAuthor?: string | null;
    depositorRaw?: string;
    suspiciousPct?: number | null;
    similarityPct?: number | null;
    aiPct?: number | null;
    unrecognizedLangPct?: number | null;
    status?: string;
    software?: string;
    title?: string;
    manuscript_title?: string;
    author?: string;
    author_name?: string;
    similarity?: number | null;
    similarity_pct?: number | null;
    [key: string]: unknown;
  }>;
}> {
  interface CompilatioRecordPayload {
    year?: number | string | null;
    faculty?: string;
    reviewerName?: string;
    docHash?: string;
    sourceFile?: string;
    collectionId?: string;
    collectionLabel?: string;
    docType?: string;
    fileName?: string;
    inferredAuthor?: string | null;
    depositorRaw?: string;
    suspiciousPct?: number | null;
    similarityPct?: number | null;
    aiPct?: number | null;
    unrecognizedLangPct?: number | null;
    status?: string;
    software?: string;
    title?: string;
    manuscript_title?: string;
    author?: string;
    author_name?: string;
    similarity?: number | null;
    similarity_pct?: number | null;
    [key: string]: unknown;
  }

  interface SimilarityReviewRow {
    id: string;
    year?: number | null;
    faculty?: string | null;
    reviewer_name?: string | null;
    payload?: CompilatioRecordPayload | null;
    updated_at?: string | null;
  }

  return getOrComputeServerCache(
    'compilatio-store',
    'v2',
    async () => {
      const admin = getArticlesServiceClient();
      const [{ data: meta }, recRows] = await Promise.all([
        admin.from('similarity_metadata').select('*').eq('id', 'default').maybeSingle(),
        fetchAllPgRows<SimilarityReviewRow>(
          admin,
          'similarity_reviews',
          'id, year, faculty, reviewer_name, payload, updated_at'
        ),
      ]);

      const records = recRows.map((r) => {
        const base: CompilatioRecordPayload =
          r.payload && typeof r.payload === 'object' ? r.payload : {};
        const parsedYear = Number(
          r.payload?.year ||
            r.year ||
            (r.updated_at ? new Date(r.updated_at).getFullYear() : new Date().getFullYear())
        );
        return {
          ...base,
          id: r.id,
          year:
            Number.isFinite(parsedYear) && parsedYear > 0
              ? parsedYear
              : new Date().getFullYear(),
          faculty: r.faculty || base.faculty || undefined,
          reviewerName: r.reviewer_name || base.reviewerName || undefined,
        };
      });

      return {
        updatedAt: String(meta?.updated_at || new Date().toISOString()),
        updatedBy: meta?.updated_by ? String(meta.updated_by) : 'postgresql',
        software: String(meta?.software || 'Compilatio Magister+'),
        thresholdSimilarityPct: Number(meta?.threshold_similarity_pct || 20),
        collections: Array.isArray(meta?.collections)
          ? (meta.collections as Record<string, unknown>[])
          : [],
        improvementCases: Array.isArray(meta?.improvement_cases)
          ? (meta.improvement_cases as Record<string, unknown>[])
          : [],
        records,
      };
    },
    { forceRefresh }
  );
}

export async function saveCompilatioStore(
  payload: { records?: any[]; collections?: any[]; improvementCases?: any[] },
  updatedBy = 'system'
) {
  const admin = getArticlesServiceClient();
  const maps = await buildRelationalLookupMaps(admin);
  const current = await loadCompilatioStore();
  const nowIso = new Date().toISOString();

  const nextCollections = Array.isArray(payload.collections) ? payload.collections : current.collections;
  const nextCases = Array.isArray(payload.improvementCases) ? payload.improvementCases : current.improvementCases;

  await admin.from('similarity_metadata').upsert(
    {
      id: 'default',
      software: current.software || 'Compilatio Magister+',
      threshold_similarity_pct: current.thresholdSimilarityPct || 20,
      collections: nextCollections,
      improvement_cases: nextCases,
      updated_by: updatedBy,
      updated_at: nowIso,
    },
    { onConflict: 'id' }
  );

  if (Array.isArray(payload.records)) {
    const existing = await fetchAllPgRows<any>(admin, 'similarity_reviews', 'id');
    const incomingIds = new Set(payload.records.map((r) => String(r.id || r.docHash)));
    const removedIds = existing.map((r) => r.id).filter((id) => !incomingIds.has(id));
    if (removedIds.length > 0) {
      await admin.from('similarity_reviews').delete().in('id', removedIds);
    }

    const rRows = payload.records.map((r, idx) => {
      const staff = maps.resolveStaffId(r.reviewerName || r.depositorRaw);
      const resMatch = r.inferredAuthor ? maps.findResearcher({ name: r.inferredAuthor }) : null;
      const canonFac = normalizeUnisimonFaculty(r.faculty, '', {
        fallback: resMatch?.faculty || staff?.assignedFaculty || 'Ciencias Jurídicas y Sociales',
      });
      const facId = maps.facultyNameToId.get(canonFac) || null;
      const canonRev = staff ? staff.canonicalName : r.reviewerName || null;
      const cleanPayload = { ...r, faculty: canonFac, reviewerName: canonRev };

      return {
        id: String(r.id || r.docHash || `sim-${idx + 1}`),
        doc_hash: r.docHash || null,
        year: Number(r.year || 2026),
        faculty_id: facId,
        reviewer_staff_id: staff?.id || null,
        researcher_id: resMatch?.id || null,
        faculty: canonFac,
        reviewer_name: canonRev,
        depositor_raw: r.depositorRaw || null,
        collection_id: r.collectionId || null,
        collection_label: r.collectionLabel || null,
        doc_type: r.docType || null,
        file_name: r.fileName || null,
        inferred_author: r.inferredAuthor || null,
        suspicious_pct: r.suspiciousPct != null ? Number(r.suspiciousPct) : null,
        similarity_pct: r.similarityPct != null ? Number(r.similarityPct) : null,
        ai_pct: r.aiPct != null ? Number(r.aiPct) : null,
        unrecognized_lang_pct: r.unrecognizedLangPct != null ? Number(r.unrecognizedLangPct) : null,
        status: r.status || null,
        payload: cleanPayload,
        updated_at: nowIso,
      };
    });

    for (let i = 0; i < rRows.length; i += 200) {
      const { error } = await admin.from('similarity_reviews').upsert(rRows.slice(i, i + 200), { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }
  }

  invalidateServerCache();
  return loadCompilatioStore(true);
}

export async function loadFinancesDatawaveStore(forceRefresh = false): Promise<{
  updatedAt: string;
  updatedBy?: string;
  source: string;
  exportedAt?: string;
  costCenter: { code: string; name: string; campus: string };
  budgetExecution2026: any[];
  monthlyExecution2026: any[];
  purchaseOrders: any[];
  providersSummary: any[];
}> {
  return getOrComputeServerCache(
    'finances-store',
    'all',
    async () => {
      const admin = getArticlesServiceClient();
      const [{ data: snap }, poRows] = await Promise.all([
        admin.from('finance_datawave_snapshots').select('*').eq('id', 'current').maybeSingle(),
        fetchAllPgRows<any>(admin, 'finance_purchase_orders', 'id, payload, po_date', {
          column: 'po_date',
          ascending: false,
        }),
      ]);

      const purchaseOrders = poRows.map((r) => ({
        ...(r.payload && typeof r.payload === 'object' ? r.payload : {}),
        id: r.id,
      }));

      return {
        updatedAt: snap?.updated_at || new Date().toISOString(),
        updatedBy: snap?.updated_by || 'postgresql',
        source: snap?.source || 'DataWave — Bodega Financiera Universidad Simón Bolívar',
        exportedAt: snap?.exported_at || undefined,
        costCenter:
          snap?.cost_center && snap.cost_center.code
            ? snap.cost_center
            : { code: '340201008', name: 'DEPARTAMENTO DE PUBLICACIONES', campus: 'Barranquilla' },
        budgetExecution2026: Array.isArray(snap?.budget_execution_2026) ? snap.budget_execution_2026 : [],
        monthlyExecution2026: Array.isArray(snap?.monthly_execution_2026) ? snap.monthly_execution_2026 : [],
        purchaseOrders,
        providersSummary: Array.isArray(snap?.providers_summary) ? snap.providers_summary : [],
      };
    },
    { forceRefresh }
  );
}

export async function saveFinancesDatawaveStore(
  payload: {
    budgetExecution2026?: any[];
    monthlyExecution2026?: any[];
    purchaseOrders?: any[];
    providersSummary?: any[];
    exportedAt?: string;
  },
  updatedBy = 'system'
) {
  const admin = getArticlesServiceClient();
  const current = await loadFinancesDatawaveStore();
  const nowIso = new Date().toISOString();

  await admin.from('finance_datawave_snapshots').upsert(
    {
      id: 'current',
      source: current.source,
      cost_center: current.costCenter,
      budget_execution_2026: Array.isArray(payload.budgetExecution2026) ? payload.budgetExecution2026 : current.budgetExecution2026,
      monthly_execution_2026: Array.isArray(payload.monthlyExecution2026) ? payload.monthlyExecution2026 : current.monthlyExecution2026,
      providers_summary: Array.isArray(payload.providersSummary) ? payload.providersSummary : current.providersSummary,
      exported_at: payload.exportedAt || current.exportedAt || new Date().toLocaleString('es-CO'),
      updated_by: updatedBy,
      updated_at: nowIso,
    },
    { onConflict: 'id' }
  );

  if (Array.isArray(payload.purchaseOrders)) {
    const existing = await fetchAllPgRows<any>(admin, 'finance_purchase_orders', 'id');
    const incomingIds = new Set(payload.purchaseOrders.map((po, idx) => String(po.id || `po-${po.poNumber}-${idx + 1}`)));
    const removedIds = existing.map((r) => r.id).filter((id) => !incomingIds.has(id));
    if (removedIds.length > 0) {
      await admin.from('finance_purchase_orders').delete().in('id', removedIds);
    }

    const poRows = payload.purchaseOrders.map((po, idx) => ({
      id: String(po.id || `po-${po.poNumber || idx}-${idx + 1}`),
      po_number: String(po.poNumber || ''),
      po_date: po.date || null,
      year: po.year != null ? Number(po.year) : null,
      provider_nit: po.nit || null,
      provider_name: po.provider || null,
      account_code: po.accountCode || null,
      account_name: po.accountName || null,
      order_description: po.orderDescription || null,
      amount: Number(po.amount || 0),
      status: po.orderStatus || null,
      payload: po,
      updated_at: nowIso,
    }));

    for (let i = 0; i < poRows.length; i += 200) {
      const { error } = await admin.from('finance_purchase_orders').upsert(poRows.slice(i, i + 200), { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }
  }

  invalidateServerCache();
  return loadFinancesDatawaveStore(true);
}
