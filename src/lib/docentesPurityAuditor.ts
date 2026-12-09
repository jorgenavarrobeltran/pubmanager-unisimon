import type { SupabaseClient } from '@supabase/supabase-js';
import {
  cleanDigits,
  fetchAllPgRows,
  getRelationalAdminClient,
  loadDocentes360FromPg,
  type AffiliationAnchorKind,
  type AffiliationPurityTier,
} from './docentesRelationalEngine';
import {
  dimensionsDslQuery,
  isDimensionsConfigured,
  UNISIMON_DIMENSIONS_GRID_IDS,
} from './dimensionsEngine';
import {
  computeBibliometricIndices,
  doesAuthorNameMatchResearcher,
  normalizeDoi,
  normalizeTextPlain,
  UNISIMON_SCOPUS_AFIDS,
  type OriginalAuthorRecord,
  type WorkConfidenceStatus,
} from './unisimonProductionVerifier';
import { invalidateServerCache } from './fastModuleCache';
import { normalizeUnisimonFaculty } from './unisimonFaculties';

/* ─── Types ──────────────────────────────────────────────────────────────── */

interface AuditResearcherRow {
  id: string;
  doc_id?: string | null;
  doc_id_alt?: string | null;
  name: string;
  legal_name?: string | null;
  faculty?: string | null;
  program?: string | null;
  orcid?: string | null;
  scopus_author_id?: string | null;
  scopus_author_ids?: string[] | null;
  h_index_unisimon?: number | null;
  i10_index_unisimon?: number | null;
  unisimon_docs_total?: number | null;
  unisimon_citations_total?: number | null;
}

interface AuditVerifiedWorkRow {
  id: string;
  researcher_id?: string | null;
  doc_id?: string | null;
  work_key: string;
  category?: string | null;
  eid?: string | null;
  doi?: string | null;
  title?: string | null;
  pub_year?: number | null;
  cited_by_count?: number | null;
  unisimon_affiliation_verified?: boolean | null;
  affiliation_evidence?: string | null;
  source_origin?: string | null;
  confidence_status?: string | null;
  original_authors_summary?: string | null;
}

interface AuditCurationRow {
  researcher_id?: string | null;
  doc_id?: string | null;
  item_kind?: string | null;
  item_key?: string | null;
  decision?: string | null;
}

interface AuditScopusInstRow {
  eid?: string | null;
  doi?: string | null;
  title?: string | null;
  cited_by_count?: number | null;
  authors_summary?: string | null;
  unisimon_author_ids?: string[] | null;
}

interface AuditDoiCacheRow {
  lookup_key?: string | null;
  doi?: string | null;
  authors_json?: OriginalAuthorRecord[] | null;
}

interface DimensionsGridIndexedWork {
  id: string;
  doi: string | null;
  normTitle: string;
  year: number | null;
  citations: number;
  authorNames: string[];
  rawAffiliations: string[];
}

export interface DocentePuritySampleAdjustment {
  researcherId: string;
  docId: string | null;
  name: string;
  faculty: string;
  previousDocs: number;
  newDocs: number;
  previousHIndex: number;
  newHIndex: number;
  rejectedHomonyms: number;
  quarantinedPending: number;
  backedByDimensionsGrid: number;
}

export interface BulkDocentesPurityAuditResult {
  dryRun: boolean;
  auditedAt: string;
  durationMs: number;
  dimensionsQueried: boolean;
  dimensionsGridCorpusSize: number;
  totalResearchers: number;
  verifiedWorksConfirmed: number;
  worksBackedByDimensionsGrid: number;
  worksQuarantinedPending: number;
  homonymsRejected: number;
  researchersMetricsAdjusted: number;
  sampleAdjustments: DocentePuritySampleAdjustment[];
}

export interface DocentesPurityQuickOverview {
  updatedAt: string;
  dimensionsConfigured: boolean;
  totalResearchers: number;
  tiers: Record<AffiliationPurityTier, number>;
  anchors: Record<AffiliationAnchorKind, number>;
  worksTotals: {
    confirmedWorks: number;
    pendingReviewWorks: number;
    rejectedHomonymWorks: number;
  };
}

/* ─── Pure Affiliation & Homonym Helpers ─────────────────────────────────── */

export function hasCaracasUsbWithoutColombia(raw?: string | null): boolean {
  if (!raw) return false;
  const rawLower = String(raw).toLowerCase();
  const n = normalizeTextPlain(raw);
  const hasCaracasMarker =
    n.includes('60026438') ||
    n.includes('venezuela') ||
    n.includes('caracas') ||
    n.includes('sartenejas') ||
    n.includes('estado miranda');
  if (!hasCaracasMarker) return false;

  const hasColombiaMarker =
    rawLower.includes('grid.441873.d') ||
    rawLower.includes('grid.1081854.31') ||
    n.includes('grid 441873 d') ||
    n.includes('grid 1081854 31') ||
    n.includes('02njbw696') ||
    n.includes('colombia') ||
    n.includes('barranquilla') ||
    n.includes('cucuta') ||
    n.includes('60106970') ||
    n.includes('60112687') ||
    n.includes('60105372');

  return !hasColombiaMarker;
}

function extractCleanOrcid(raw?: string | null): string | null {
  if (!raw) return null;
  return String(raw).match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i)?.[0]?.toUpperCase() || null;
}

const NAME_PARTICLES_SET = new Set([
  'de',
  'del',
  'la',
  'las',
  'los',
  'da',
  'do',
  'dos',
  'van',
  'von',
  'san',
]);

/**
 * Checks whether `candidateName` (including abbreviated Scopus `authors_summary` forms like
 * `"Kuzmar I."`, `"Bermúdez V."`, `"Villamizar V.V.A."`) is compatible with the researcher
 * without containing any contradictory full given name / foreign surname token (like `"Iván"` vs `"Ivon"`).
 * Also handles HR records where `name` and `legal_name` are reversed halves of each other.
 */
function isCandidateCompatibleAbbreviatedOrFull(
  candidateName: string,
  researcherName: string,
  legalName?: string | null
): { matchesFull: boolean; matchesAbbreviatedOrLoose: boolean } {
  const fullDirect =
    doesAuthorNameMatchResearcher(candidateName, researcherName, legalName, {
      requireFullGivenName: true,
    }) ||
    (legalName
      ? doesAuthorNameMatchResearcher(candidateName, legalName, null, {
          requireFullGivenName: true,
        })
      : false);

  if (fullDirect) {
    return { matchesFull: true, matchesAbbreviatedOrLoose: true };
  }

  const looseDirect =
    doesAuthorNameMatchResearcher(candidateName, researcherName, legalName, {
      requireFullGivenName: false,
    }) ||
    (legalName
      ? doesAuthorNameMatchResearcher(candidateName, legalName, null, {
          requireFullGivenName: false,
        })
      : false);

  if (looseDirect) {
    return { matchesFull: false, matchesAbbreviatedOrLoose: true };
  }

  // Handle abbreviated Scopus strings like "Kuzmar I.", "Bermúdez V.", "Vargas S.", "Villamizar V.V.A."
  const candParts = normalizeTextPlain(candidateName).split(' ').filter(Boolean);
  if (candParts.length === 0) {
    return { matchesFull: false, matchesAbbreviatedOrLoose: false };
  }

  const resWords = Array.from(
    new Set(
      `${normalizeTextPlain(researcherName)} ${normalizeTextPlain(legalName || '')}`
        .split(' ')
        .filter((w) => w.length >= 2 && !NAME_PARTICLES_SET.has(w))
    )
  );
  if (resWords.length === 0) {
    return { matchesFull: false, matchesAbbreviatedOrLoose: false };
  }

  // Any full word (>= 3 chars) in candidate MUST exist in researcher's words (blocks "Iván Romero" vs "Ivon Romero" and foreign surnames)
  const fullCandWords = candParts.filter((p) => p.length >= 3 && !NAME_PARTICLES_SET.has(p));
  if (fullCandWords.length === 0) {
    return { matchesFull: false, matchesAbbreviatedOrLoose: false };
  }
  for (const cw of fullCandWords) {
    const tokenExists = resWords.some(
      (rw) =>
        rw === cw ||
        (rw.length >= 5 &&
          cw.length >= 5 &&
          rw[0] === cw[0] &&
          rw[rw.length - 1] === cw[cw.length - 1] &&
          Math.abs(rw.length - cw.length) <= 1)
    );
    if (!tokenExists) {
      return { matchesFull: false, matchesAbbreviatedOrLoose: false };
    }
  }

  // Remaining 1-2 letter initials must match unused researcher tokens
  const unusedInitialsPool = resWords
    .filter((rw) => !fullCandWords.includes(rw))
    .map((rw) => rw[0]);
  const candInitials: string[] = [];
  for (const p of candParts) {
    if (p.length === 1) {
      candInitials.push(p);
    } else if (p.length === 2 && !NAME_PARTICLES_SET.has(p) && !resWords.includes(p)) {
      candInitials.push(p[0], p[1]);
    }
  }
  if (candInitials.length === 0) {
    return { matchesFull: false, matchesAbbreviatedOrLoose: false };
  }

  const poolCopy = [...unusedInitialsPool];
  for (const ci of candInitials) {
    const idx = poolCopy.indexOf(ci);
    if (idx === -1) {
      return { matchesFull: false, matchesAbbreviatedOrLoose: false };
    }
    poolCopy.splice(idx, 1);
  }

  return { matchesFull: false, matchesAbbreviatedOrLoose: true };
}

async function fetchDimensionsGridBlockSafe(startYear: number, endYear: number, gridsJson: string) {
  const fields = 'publications[id+doi+title+year+times_cited+authors]';
  const primaryDsl = `search publications where research_orgs.id in ${gridsJson} and year >= ${startYear} and year <= ${endYear} return ${fields} sort by times_cited desc limit 500`;
  try {
    return await dimensionsDslQuery(primaryDsl);
  } catch {
    try {
      const fallbackDsl = `search publications where research_orgs in ${gridsJson} and year >= ${startYear} and year <= ${endYear} return ${fields} sort by times_cited desc limit 500`;
      return await dimensionsDslQuery(fallbackDsl);
    } catch {
      return { publications: [] };
    }
  }
}

async function harvestUnisimonDimensionsGridCorpus(): Promise<{
  queried: boolean;
  corpusSize: number;
  byDoi: Map<string, DimensionsGridIndexedWork>;
  byNormTitle: Map<string, DimensionsGridIndexedWork>;
}> {
  const byDoi = new Map<string, DimensionsGridIndexedWork>();
  const byNormTitle = new Map<string, DimensionsGridIndexedWork>();

  if (!isDimensionsConfigured()) {
    return { queried: false, corpusSize: 0, byDoi, byNormTitle };
  }

  const gridsJson = JSON.stringify(UNISIMON_DIMENSIONS_GRID_IDS);
  // Warm Dimensions JWT cache with the 2025..2026 block, then fetch remaining 3 blocks in parallel
  const block2526 = await fetchDimensionsGridBlockSafe(2025, 2026, gridsJson);
  const [block1820, block2122, block2324] = await Promise.all([
    fetchDimensionsGridBlockSafe(2018, 2020, gridsJson),
    fetchDimensionsGridBlockSafe(2021, 2022, gridsJson),
    fetchDimensionsGridBlockSafe(2023, 2024, gridsJson),
  ]);

  const seenIds = new Set<string>();
  const allPubs = [
    ...(block1820.publications || []),
    ...(block2122.publications || []),
    ...(block2324.publications || []),
    ...(block2526.publications || []),
  ];

  for (const pub of allPubs) {
    const pid = String(pub.id || '').trim();
    if (!pid || seenIds.has(pid)) continue;
    seenIds.add(pid);

    const cleanDoi = normalizeDoi(pub.doi);
    const normTitle = normalizeTextPlain(pub.title);
    const authorNames: string[] = [];
    const rawAffiliations: string[] = [];

    for (const au of pub.authors || []) {
      const full = `${au.first_name || ''} ${au.last_name || ''}`.replace(/\s+/g, ' ').trim();
      if (full) authorNames.push(full);
      if (Array.isArray(au.raw_affiliation)) {
        for (const aff of au.raw_affiliation) {
          if (aff) rawAffiliations.push(String(aff));
        }
      }
    }

    const entry: DimensionsGridIndexedWork = {
      id: pid,
      doi: cleanDoi,
      normTitle,
      year: pub.year ? Number(pub.year) : null,
      citations: Number(pub.times_cited || 0),
      authorNames,
      rawAffiliations,
    };

    if (cleanDoi) {
      byDoi.set(cleanDoi, entry);
    }
    if (normTitle.length >= 20 && !byNormTitle.has(normTitle)) {
      byNormTitle.set(normTitle, entry);
    }
  }

  return {
    queried: true,
    corpusSize: seenIds.size,
    byDoi,
    byNormTitle,
  };
}

/* ─── Fast Overview for GET /api/docentes/purity-audit ───────────────────── */

export async function getDocentesPurityQuickOverview(
  existingAdmin?: SupabaseClient
): Promise<DocentesPurityQuickOverview> {
  const admin = existingAdmin || getRelationalAdminClient();
  const consolidated = await loadDocentes360FromPg(admin);

  const tiers: Record<AffiliationPurityTier, number> = {
    VERIFICADA_FUERTE: 0,
    CON_PENDIENTES_REVISION: 0,
    SOLO_IDENTIFICADORES: 0,
    SIN_TRAZA_EXTERNA: 0,
  };

  const anchors: Record<AffiliationAnchorKind, number> = {
    'AF-ID Scopus': 0,
    'GRID Dimensions': 0,
    ORCID: 0,
    'ROR OpenAlex': 0,
  };

  let confirmedWorks = 0;
  let pendingReviewWorks = 0;
  let rejectedHomonymWorks = 0;

  for (const d of consolidated.docentes) {
    const p = d.affiliationPurity;
    if (!p) continue;
    tiers[p.tier] = (tiers[p.tier] || 0) + 1;
    for (const anc of p.anchors) {
      anchors[anc] = (anchors[anc] || 0) + 1;
    }
    confirmedWorks += p.confirmedWorksCount;
    pendingReviewWorks += p.pendingReviewCount;
    rejectedHomonymWorks += p.rejectedHomonymCount;
  }

  return {
    updatedAt: consolidated.updatedAt,
    dimensionsConfigured: isDimensionsConfigured(),
    totalResearchers: consolidated.docentes.length,
    tiers,
    anchors,
    worksTotals: {
      confirmedWorks,
      pendingReviewWorks,
      rejectedHomonymWorks,
    },
  };
}

/* ─── Bulk Anti-Homonym & Affiliation Purity Engine (POST) ───────────────── */

export async function runBulkDocentesAntiHomonymAudit(
  existingAdmin?: SupabaseClient,
  opts?: { dryRun?: boolean }
): Promise<BulkDocentesPurityAuditResult> {
  const startedAt = Date.now();
  const dryRun = Boolean(opts?.dryRun);
  const admin = existingAdmin || getRelationalAdminClient();

  // a) Load PostgreSQL relational tables + b) Dimensions AI GRID corpus in parallel
  const [
    [researchers, verifiedWorks, curations, scopusInstPubs, doiCacheRows],
    dimensionsCorpus,
  ] = await Promise.all([
    Promise.all([
      fetchAllPgRows<AuditResearcherRow>(
        admin,
        'researchers',
        'id, doc_id, doc_id_alt, name, legal_name, faculty, program, orcid, scopus_author_id, scopus_author_ids, h_index_unisimon, i10_index_unisimon, unisimon_docs_total, unisimon_citations_total'
      ),
      fetchAllPgRows<AuditVerifiedWorkRow>(
        admin,
        'researcher_verified_works',
        'id, researcher_id, doc_id, work_key, category, eid, doi, title, pub_year, cited_by_count, unisimon_affiliation_verified, affiliation_evidence, source_origin, confidence_status, original_authors_summary'
      ).catch(() => [] as AuditVerifiedWorkRow[]),
      fetchAllPgRows<AuditCurationRow>(
        admin,
        'researcher_production_curation',
        'researcher_id, doc_id, item_kind, item_key, decision'
      ).catch(() => [] as AuditCurationRow[]),
      fetchAllPgRows<AuditScopusInstRow>(
        admin,
        'scopus_institutional_publications',
        'eid, doi, title, cited_by_count, authors_summary, unisimon_author_ids'
      ).catch(() => [] as AuditScopusInstRow[]),
      fetchAllPgRows<AuditDoiCacheRow>(
        admin,
        'doi_original_metadata_cache',
        'lookup_key, doi, authors_json'
      ).catch(() => [] as AuditDoiCacheRow[]),
    ]),
    harvestUnisimonDimensionsGridCorpus(),
  ]);

  // Build O(1) lookup maps
  const resById = new Map<string, AuditResearcherRow>();
  const resByCedula = new Map<string, AuditResearcherRow>();
  for (const r of researchers) {
    resById.set(r.id, r);
    const c1 = cleanDigits(r.doc_id);
    const c2 = cleanDigits(r.doc_id_alt);
    if (c1) resByCedula.set(c1, r);
    if (c2) resByCedula.set(c2, r);
  }

  const curationByResAndWork = new Map<string, 'CONFIRMED' | 'EXCLUDED'>();
  for (const cur of curations) {
    if (!cur.item_key || cur.item_kind === 'book') continue;
    if (cur.decision !== 'CONFIRMED' && cur.decision !== 'EXCLUDED') continue;
    const targetRes =
      (cur.researcher_id && resById.get(cur.researcher_id)) ||
      (cur.doc_id && cleanDigits(cur.doc_id) ? resByCedula.get(cleanDigits(cur.doc_id)!) : undefined);
    if (targetRes) {
      curationByResAndWork.set(`${targetRes.id}:${cur.item_key}`, cur.decision);
    }
    if (cur.doc_id) {
      const cDoc = cleanDigits(cur.doc_id) || String(cur.doc_id).trim();
      curationByResAndWork.set(`doc:${cDoc}:${cur.item_key}`, cur.decision);
    }
  }

  const doiCacheByDoi = new Map<string, OriginalAuthorRecord[]>();
  for (const dc of doiCacheRows) {
    const d = normalizeDoi(dc.doi) || (dc.lookup_key?.startsWith('doi:') ? normalizeDoi(dc.lookup_key.slice(4)) : null);
    if (d && Array.isArray(dc.authors_json) && dc.authors_json.length > 0) {
      doiCacheByDoi.set(d, dc.authors_json);
    }
  }

  const scopusInstByEid = new Map<string, AuditScopusInstRow>();
  const scopusInstByAuId = new Map<string, AuditScopusInstRow[]>();
  for (const sp of scopusInstPubs) {
    const eid = sp.eid ? String(sp.eid).trim() : '';
    if (eid) scopusInstByEid.set(eid, sp);
    const auids = Array.isArray(sp.unisimon_author_ids) ? sp.unisimon_author_ids : [];
    for (const rawId of auids) {
      const cleanId = String(rawId || '').replace(/\D/g, '');
      if (!cleanId) continue;
      if (!scopusInstByAuId.has(cleanId)) scopusInstByAuId.set(cleanId, []);
      scopusInstByAuId.get(cleanId)!.push(sp);
    }
  }

  // Per-researcher tracking accumulators
  const perResCleanCites = new Map<string, Map<string, number>>();
  const perResBlockedKeys = new Map<string, Set<string>>();
  const perResSeenDois = new Map<string, Set<string>>();
  const perResStats = new Map<
    string,
    { rejected: number; pending: number; gridBacked: number }
  >();

  for (const r of researchers) {
    perResCleanCites.set(r.id, new Map());
    perResBlockedKeys.set(r.id, new Set());
    perResSeenDois.set(r.id, new Set());
    perResStats.set(r.id, { rejected: 0, pending: 0, gridBacked: 0 });
  }

  let verifiedWorksConfirmed = 0;
  let worksBackedByDimensionsGrid = 0;
  let worksQuarantinedPending = 0;
  let homonymsRejected = 0;

  // Batched updates for `researcher_verified_works`
  const bulkStatusOnlyIds = new Map<string, string[]>(); // key: `${status}|${verified}`
  const evidenceEnrichedUpdates: Array<{
    id: string;
    confidence_status: WorkConfidenceStatus;
    unisimon_affiliation_verified: boolean;
    affiliation_evidence: string;
  }> = [];

  // c) Audit every row of `researcher_verified_works`
  for (const row of verifiedWorks) {
    const researcher =
      (row.researcher_id ? resById.get(row.researcher_id) : undefined) ||
      (row.doc_id && cleanDigits(row.doc_id) ? resByCedula.get(cleanDigits(row.doc_id)!) : undefined);

    if (!researcher) continue;

    const blockedSet = perResBlockedKeys.get(researcher.id)!;
    const cleanCitesMap = perResCleanCites.get(researcher.id)!;
    const seenDoisSet = perResSeenDois.get(researcher.id)!;
    const rStats = perResStats.get(researcher.id)!;

    const docKey = cleanDigits(researcher.doc_id) || String(researcher.doc_id || '').trim();
    const curationDec =
      curationByResAndWork.get(`${researcher.id}:${row.work_key}`) ||
      (docKey ? curationByResAndWork.get(`doc:${docKey}:${row.work_key}`) : undefined);

    const eidStr = row.eid ? String(row.eid).trim() : '';
    const cleanDoi =
      normalizeDoi(row.doi) ||
      (row.work_key.startsWith('doi:') ? normalizeDoi(row.work_key.slice(4)) : null);

    if (curationDec === 'EXCLUDED') {
      if (eidStr) blockedSet.add(eidStr);
      if (cleanDoi) blockedSet.add(`doi:${cleanDoi}`);
      blockedSet.add(row.work_key);
      if (row.confidence_status === 'REJECTED_HOMONYM') {
        homonymsRejected += 1;
        rStats.rejected += 1;
      }
      continue;
    }

    const cleanResOrcid = extractCleanOrcid(researcher.orcid);
    const normTitle = normalizeTextPlain(row.title);

    const dimByDoiHit = cleanDoi ? dimensionsCorpus.byDoi.get(cleanDoi) : undefined;
    const dimHit =
      dimByDoiHit ||
      (!cleanDoi && normTitle.length >= 20 ? dimensionsCorpus.byNormTitle.get(normTitle) : undefined);

    const dimHasCaracasOnly = Boolean(
      dimHit &&
        dimHit.rawAffiliations.length > 0 &&
        dimHit.rawAffiliations.every((aff) => hasCaracasUsbWithoutColombia(aff))
    );

    const dimAuthorMatchesLoose = Boolean(
      dimHit &&
        (dimHit.authorNames.length === 0 ||
          dimHit.authorNames.some(
            (nm) =>
              isCandidateCompatibleAbbreviatedOrFull(nm, researcher.name, researcher.legal_name)
                .matchesAbbreviatedOrLoose
          ))
    );

    const backedByDimensionsGrid = Boolean(dimHit && !dimHasCaracasOnly && dimAuthorMatchesLoose);
    // Dimensions DSL limits authors array on mega-consortium papers; only flag contradiction on small author lists (<= 12)
    const dimExactDoiAuthorContradicts = Boolean(
      dimByDoiHit &&
        dimByDoiHit.authorNames.length > 0 &&
        dimByDoiHit.authorNames.length <= 12 &&
        !dimAuthorMatchesLoose
    );

    const cachedAuthors = cleanDoi ? doiCacheByDoi.get(cleanDoi) || [] : [];
    const summaryAuthors = String(row.original_authors_summary || '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    const instScopusRow = eidStr ? scopusInstByEid.get(eidStr) : undefined;
    const instScopusAuthors = instScopusRow?.authors_summary
      ? String(instScopusRow.authors_summary)
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const candidateAuthorNames: string[] =
      cachedAuthors.length > 0
        ? cachedAuthors.map((a) => a.name).filter(Boolean)
        : summaryAuthors.length > 0
          ? summaryAuthors
          : dimByDoiHit && dimByDoiHit.authorNames.length > 0
            ? dimByDoiHit.authorNames
            : instScopusAuthors;

    const isCaracasHomonym =
      hasCaracasUsbWithoutColombia(row.affiliation_evidence) ||
      (cachedAuthors.length > 0 &&
        cachedAuthors.every(
          (a) =>
            Array.isArray(a.institutions) &&
            a.institutions.length > 0 &&
            a.institutions.every((inst) => hasCaracasUsbWithoutColombia(inst))
        ));

    const hasExactOrcidMatch = Boolean(
      cleanResOrcid &&
        cachedAuthors.some((a) => a.orcid && a.orcid.toUpperCase() === cleanResOrcid)
    );

    const looseMatchingCachedAuthors = cachedAuthors.filter((a) =>
      doesAuthorNameMatchResearcher(a.name, researcher.name, researcher.legal_name, {
        requireFullGivenName: false,
      })
    );
    const hasOrcidContradiction = Boolean(
      cleanResOrcid &&
        !hasExactOrcidMatch &&
        looseMatchingCachedAuthors.length > 0 &&
        looseMatchingCachedAuthors.every((a) => Boolean(a.orcid && a.orcid.toUpperCase() !== cleanResOrcid))
    );

    const hasScopusAnchor =
      Boolean(eidStr) ||
      UNISIMON_SCOPUS_AFIDS.some((af) => String(row.affiliation_evidence || '').includes(af));

    const hasStrongAnchor =
      (hasScopusAnchor && !isCaracasHomonym) ||
      backedByDimensionsGrid ||
      Boolean(cleanResOrcid) ||
      hasExactOrcidMatch;

    const isCuratedConfirmed =
      curationDec === 'CONFIRMED' || row.source_origin === 'manual_doi_verified';

    let nextStatus: WorkConfidenceStatus = 'CONFIRMED_AUTO';
    let nextVerified = Boolean(row.unisimon_affiliation_verified ?? true);

    if (isCuratedConfirmed) {
      nextStatus = 'CONFIRMED_AUTO';
      nextVerified = true;
    } else if (isCaracasHomonym || hasOrcidContradiction || dimExactDoiAuthorContradicts) {
      nextStatus = 'REJECTED_HOMONYM';
      nextVerified = false;
    } else if (hasExactOrcidMatch) {
      nextStatus = 'CONFIRMED_AUTO';
      nextVerified = backedByDimensionsGrid ? true : Boolean(row.unisimon_affiliation_verified ?? true);
    } else if (candidateAuthorNames.length > 0) {
      let matchesLoose = false;
      let matchesFull = false;
      for (const nm of candidateAuthorNames) {
        const cmp = isCandidateCompatibleAbbreviatedOrFull(
          nm,
          researcher.name,
          researcher.legal_name
        );
        if (cmp.matchesAbbreviatedOrLoose) matchesLoose = true;
        if (cmp.matchesFull) matchesFull = true;
      }
      // Note: Scopus `authors_summary` truncates at 15 authors on multi-center clinical trials
      const isTruncatedAuthorList =
        cachedAuthors.length === 0 && candidateAuthorNames.length >= 15 && hasScopusAnchor;

      if (!matchesLoose && !isTruncatedAuthorList) {
        nextStatus = 'REJECTED_HOMONYM';
        nextVerified = false;
      } else if (!matchesFull && !hasStrongAnchor) {
        nextStatus = 'PENDING_CONFIRMATION';
        nextVerified = Boolean(row.unisimon_affiliation_verified);
      } else {
        nextStatus = 'CONFIRMED_AUTO';
        nextVerified =
          backedByDimensionsGrid || hasScopusAnchor
            ? true
            : Boolean(row.unisimon_affiliation_verified ?? true);
      }
    } else {
      if (row.confidence_status === 'REJECTED_HOMONYM') {
        nextStatus = 'REJECTED_HOMONYM';
        nextVerified = false;
      } else if (row.confidence_status === 'PENDING_CONFIRMATION' && !backedByDimensionsGrid) {
        nextStatus = 'PENDING_CONFIRMATION';
        nextVerified = Boolean(row.unisimon_affiliation_verified);
      } else {
        nextStatus = 'CONFIRMED_AUTO';
        nextVerified = backedByDimensionsGrid ? true : Boolean(row.unisimon_affiliation_verified ?? true);
      }
    }

    let nextEvidence = String(row.affiliation_evidence || '').trim();
    if (backedByDimensionsGrid && nextStatus !== 'REJECTED_HOMONYM') {
      nextVerified = true;
      if (!nextEvidence.includes('Dimensions GRID Unisimón')) {
        nextEvidence = nextEvidence
          ? `${nextEvidence} · Dimensions GRID Unisimón`
          : 'Dimensions GRID Unisimón';
      }
    }

    // Queue persistence if anything changed
    const prevStatus = (row.confidence_status || 'CONFIRMED_AUTO') as WorkConfidenceStatus;
    const prevVerified = Boolean(row.unisimon_affiliation_verified);
    const prevEvidence = String(row.affiliation_evidence || '').trim();

    if (
      row.id &&
      (nextStatus !== prevStatus || nextVerified !== prevVerified || nextEvidence !== prevEvidence)
    ) {
      if (nextEvidence !== prevEvidence) {
        evidenceEnrichedUpdates.push({
          id: row.id,
          confidence_status: nextStatus,
          unisimon_affiliation_verified: nextVerified,
          affiliation_evidence: nextEvidence,
        });
      } else {
        const groupKey = `${nextStatus}|${nextVerified ? '1' : '0'}`;
        if (!bulkStatusOnlyIds.has(groupKey)) bulkStatusOnlyIds.set(groupKey, []);
        bulkStatusOnlyIds.get(groupKey)!.push(row.id);
      }
    }

    // Tally audit counters & per-researcher clean works
    if (nextStatus === 'REJECTED_HOMONYM') {
      homonymsRejected += 1;
      rStats.rejected += 1;
      if (eidStr) blockedSet.add(eidStr);
      if (cleanDoi) blockedSet.add(`doi:${cleanDoi}`);
      blockedSet.add(row.work_key);
    } else if (nextStatus === 'PENDING_CONFIRMATION' || !nextVerified) {
      worksQuarantinedPending += 1;
      rStats.pending += 1;
      if (eidStr) blockedSet.add(eidStr);
      if (cleanDoi) blockedSet.add(`doi:${cleanDoi}`);
      blockedSet.add(row.work_key);
    } else {
      verifiedWorksConfirmed += 1;
      if (backedByDimensionsGrid) {
        worksBackedByDimensionsGrid += 1;
        rStats.gridBacked += 1;
      }
      if (cleanDoi) seenDoisSet.add(cleanDoi);

      if (row.category !== 'preprint_unisimon' && row.category !== 'pending_affiliation_review') {
        const dedupKey = eidStr || (cleanDoi ? `doi:${cleanDoi}` : row.work_key);
        const citesVal = Number(row.cited_by_count || 0);
        const prevCites = cleanCitesMap.get(dedupKey);
        cleanCitesMap.set(dedupKey, prevCites != null ? Math.max(prevCites, citesVal) : citesVal);
      }
    }
  }

  // Persist changed `researcher_verified_works` rows in fast batches when not dryRun
  const nowIso = new Date().toISOString();
  if (!dryRun) {
    for (const [groupKey, ids] of bulkStatusOnlyIds.entries()) {
      const [statusStr, verifiedFlag] = groupKey.split('|');
      for (let i = 0; i < ids.length; i += 200) {
        const chunkIds = ids.slice(i, i + 200);
        await admin
          .from('researcher_verified_works')
          .update({
            confidence_status: statusStr as WorkConfidenceStatus,
            unisimon_affiliation_verified: verifiedFlag === '1',
            updated_at: nowIso,
          })
          .in('id', chunkIds);
      }
    }

    const WORK_CONCURRENCY = 25;
    for (let i = 0; i < evidenceEnrichedUpdates.length; i += WORK_CONCURRENCY) {
      const chunk = evidenceEnrichedUpdates.slice(i, i + WORK_CONCURRENCY);
      await Promise.all(
        chunk.map((u) =>
          admin
            .from('researcher_verified_works')
            .update({
              confidence_status: u.confidence_status,
              unisimon_affiliation_verified: u.unisimon_affiliation_verified,
              affiliation_evidence: u.affiliation_evidence,
              updated_at: nowIso,
            })
            .eq('id', u.id)
        )
      );
    }
  }

  // d) Recompute clean bibliometric metrics across all 763 researchers (confirmed works + clean institutional Scopus AU-IDs)
  const researcherMetricPatches: Array<{
    id: string;
    unisimon_docs_total: number;
    unisimon_citations_total: number;
    h_index_unisimon: number;
    i10_index_unisimon: number;
  }> = [];
  const allAdjustments: DocentePuritySampleAdjustment[] = [];

  for (const r of researchers) {
    const blockedSet = perResBlockedKeys.get(r.id)!;
    const cleanCitesMap = perResCleanCites.get(r.id)!;
    const seenDoisSet = perResSeenDois.get(r.id)!;
    const rStats = perResStats.get(r.id)!;

    const allAuIds = Array.from(
      new Set(
        [
          ...(Array.isArray(r.scopus_author_ids) ? r.scopus_author_ids : []),
          r.scopus_author_id,
        ]
          .map((x) => String(x || '').replace(/\D/g, ''))
          .filter((x) => x.length >= 6)
      )
    );

    for (const auid of allAuIds) {
      for (const sp of scopusInstByAuId.get(auid) || []) {
        const eid = sp.eid ? String(sp.eid).trim() : '';
        if (!eid || blockedSet.has(eid)) continue;
        const spDoi = normalizeDoi(sp.doi);
        if (spDoi && blockedSet.has(`doi:${spDoi}`)) continue;

        const docKey = cleanDigits(r.doc_id) || String(r.doc_id || '').trim();
        const curDec =
          curationByResAndWork.get(`${r.id}:${eid}`) ||
          (docKey ? curationByResAndWork.get(`doc:${docKey}:${eid}`) : undefined);
        if (curDec === 'EXCLUDED') continue;

        // Verify AU-ID cleanliness against researcher's name when authors_summary is not truncated (< 15 authors)
        if (curDec !== 'CONFIRMED' && sp.authors_summary) {
          const chunks = String(sp.authors_summary)
            .split(';')
            .map((s) => s.trim())
            .filter(Boolean);
          if (chunks.length > 0 && chunks.length < 15) {
            const matchesAnyChunk = chunks.some(
              (ch) =>
                isCandidateCompatibleAbbreviatedOrFull(ch, r.name, r.legal_name)
                  .matchesAbbreviatedOrLoose
            );
            if (!matchesAnyChunk) {
              homonymsRejected += 1;
              rStats.rejected += 1;
              blockedSet.add(eid);
              continue;
            }
          }
        }

        const alreadyCounted = cleanCitesMap.has(eid) || Boolean(spDoi && seenDoisSet.has(spDoi));
        const spCites = Number(sp.cited_by_count || 0);

        if (!alreadyCounted) {
          verifiedWorksConfirmed += 1;
          if (spDoi) {
            seenDoisSet.add(spDoi);
            const dimHit = dimensionsCorpus.byDoi.get(spDoi);
            if (
              dimHit &&
              (dimHit.authorNames.length === 0 ||
                dimHit.authorNames.some(
                  (nm) =>
                    isCandidateCompatibleAbbreviatedOrFull(nm, r.name, r.legal_name)
                      .matchesAbbreviatedOrLoose
                ))
            ) {
              worksBackedByDimensionsGrid += 1;
              rStats.gridBacked += 1;
            }
          }
          cleanCitesMap.set(eid, spCites);
        } else if (cleanCitesMap.has(eid)) {
          cleanCitesMap.set(eid, Math.max(cleanCitesMap.get(eid)!, spCites));
        }
      }
    }

    const citeList = Array.from(cleanCitesMap.values());
    const { hIndex: newH, i10Index: newI10 } = computeBibliometricIndices(citeList);
    const newDocs = citeList.length;
    const newCites = citeList.reduce((acc, c) => acc + c, 0);

    const prevDocs = Number(r.unisimon_docs_total ?? 0);
    const prevCites = Number(r.unisimon_citations_total ?? 0);
    const prevH = Number(r.h_index_unisimon ?? 0);
    const prevI10 = Number(r.i10_index_unisimon ?? 0);

    const metricsChanged =
      newDocs !== prevDocs ||
      newCites !== prevCites ||
      newH !== prevH ||
      newI10 !== prevI10 ||
      (newDocs > 0 && r.unisimon_docs_total == null);

    if (metricsChanged) {
      researcherMetricPatches.push({
        id: r.id,
        unisimon_docs_total: newDocs,
        unisimon_citations_total: newCites,
        h_index_unisimon: newH,
        i10_index_unisimon: newI10,
      });

      allAdjustments.push({
        researcherId: r.id,
        docId: r.doc_id || null,
        name: r.name,
        faculty: normalizeUnisimonFaculty(r.faculty, r.program || '', {
          fallback: 'Ciencias de la Salud',
        }),
        previousDocs: prevDocs,
        newDocs,
        previousHIndex: prevH,
        newHIndex: newH,
        rejectedHomonyms: rStats.rejected,
        quarantinedPending: rStats.pending,
        backedByDimensionsGrid: rStats.gridBacked,
      });
    }
  }

  if (!dryRun && researcherMetricPatches.length > 0) {
    const RES_CONCURRENCY = 25;
    for (let i = 0; i < researcherMetricPatches.length; i += RES_CONCURRENCY) {
      const chunk = researcherMetricPatches.slice(i, i + RES_CONCURRENCY);
      await Promise.all(
        chunk.map((patch) =>
          admin
            .from('researchers')
            .update({
              unisimon_docs_total: patch.unisimon_docs_total,
              unisimon_citations_total: patch.unisimon_citations_total,
              h_index_unisimon: patch.h_index_unisimon,
              i10_index_unisimon: patch.i10_index_unisimon,
              author_metrics_synced_at: nowIso,
            })
            .eq('id', patch.id)
        )
      );
    }
  }

  if (!dryRun) {
    invalidateServerCache(['docentes-360']);
  }

  const sampleAdjustments = allAdjustments
    .sort(
      (a, b) =>
        b.rejectedHomonyms +
        b.quarantinedPending -
        (a.rejectedHomonyms + a.quarantinedPending) ||
        Math.abs(b.previousDocs - b.newDocs) - Math.abs(a.previousDocs - a.newDocs) ||
        a.name.localeCompare(b.name, 'es')
    )
    .slice(0, 25);

  return {
    dryRun,
    auditedAt: nowIso,
    durationMs: Date.now() - startedAt,
    dimensionsQueried: dimensionsCorpus.queried,
    dimensionsGridCorpusSize: dimensionsCorpus.corpusSize,
    totalResearchers: researchers.length,
    verifiedWorksConfirmed,
    worksBackedByDimensionsGrid,
    worksQuarantinedPending,
    homonymsRejected,
    researchersMetricsAdjusted: researcherMetricPatches.length,
    sampleAdjustments,
  };
}
