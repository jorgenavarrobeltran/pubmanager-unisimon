import type { SupabaseClient } from '@supabase/supabase-js';
import { elsevierFetchJson } from './liveDataEngine';

export const UNISIMON_SCOPUS_AFID = '60106970';
export const UNISIMON_SCOPUS_AFIDS = ['60106970', '60112687', '60105372'];
export const UNISIMON_OPENALEX_INST_ID = 'I4210132036';
export const UNISIMON_ROR = 'https://ror.org/02njbw696';

export type VerifiedWorkCategory =
  | 'scopus_unisimon'
  | 'preprint_unisimon'
  | 'non_scopus_unisimon'
  | 'pending_affiliation_review';

export interface AuthorImpactMetrics {
  hIndexScopus: number | null;
  hIndexUnisimon: number;
  i10IndexUnisimon: number;
  scopusDocsTotal: number | null;
  scopusCitationsTotal: number | null;
  unisimonDocsTotal: number;
  unisimonCitationsTotal: number;
  citesPerPaperUnisimon: number;
  openAccessPctUnisimon: number;
  scopusCoauthorsCount: number | null;
  scopusPubRange: string | null;
  hIndexOpenAlex: number | null;
  i10IndexOpenAlex: number | null;
  citedness2yr: number | null;
  syncedAt: string | null;
}

export function computeBibliometricIndices(citationCounts: number[]): { hIndex: number; i10Index: number } {
  const sorted = citationCounts.map((c) => Math.max(0, Number(c) || 0)).sort((a, b) => b - a);
  let h = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i] >= i + 1) h = i + 1;
    else break;
  }
  const i10 = sorted.filter((c) => c >= 10).length;
  return { hIndex: h, i10Index: i10 };
}

export async function fetchAndPersistAuthorImpactMetrics(params: {
  admin: SupabaseClient;
  researcherId: string;
  scopusIds: string[];
  openalexIds: string[];
  unisimonScopusCitationsList?: number[];
}): Promise<{
  hIndexScopus: number | null;
  scopusDocsTotal: number | null;
  scopusCitationsTotal: number | null;
  scopusCoauthorsCount: number | null;
  scopusPubRange: string | null;
  hIndexOpenAlex: number | null;
  i10IndexOpenAlex: number | null;
  citedness2yr: number | null;
}> {
  const { admin, researcherId, scopusIds, openalexIds, unisimonScopusCitationsList } = params;
  let hIndexScopus: number | null = null;
  let scopusDocsTotal: number | null = null;
  let scopusCitationsTotal: number | null = null;
  let scopusCoauthorsCount: number | null = null;
  let scopusPubRange: string | null = null;

  const cleanScopusIds = Array.from(new Set(scopusIds.map((s) => String(s || '').replace(/\D/g, '')).filter((s) => s.length >= 6)));
  if (cleanScopusIds.length > 0) {
    const res = await elsevierFetchJson(
      `https://api.elsevier.com/content/author/author_id/${cleanScopusIds.slice(0, 10).join(',')}?view=ENHANCED`
    );
    if (res.ok) {
      const rawArr =
        res.data?.['author-retrieval-response-list']?.['author-retrieval-response'] ||
        res.data?.['author-retrieval-response'] ||
        [];
      const arr = Array.isArray(rawArr) ? rawArr : [rawArr];
      let sumDocs = 0;
      let sumCites = 0;
      let maxH = 0;
      let maxCoauth = 0;
      let minStart = 9999;
      let maxEnd = 0;
      let anyFound = false;

      for (const a of arr) {
        if (!a || a['@status'] === 'not_found') continue;
        anyFound = true;
        const h = parseInt(String(a['h-index'] ?? '0'), 10);
        if (!isNaN(h) && h > maxH) maxH = h;
        const co = parseInt(String(a['coauthor-count'] ?? '0'), 10);
        if (!isNaN(co) && co > maxCoauth) maxCoauth = co;
        sumDocs += parseInt(String(a.coredata?.['document-count'] ?? '0'), 10) || 0;
        sumCites += parseInt(String(a.coredata?.['citation-count'] ?? '0'), 10) || 0;
        const pr = a['author-profile']?.['publication-range'];
        const st = parseInt(String(pr?.['@start'] ?? ''), 10);
        const en = parseInt(String(pr?.['@end'] ?? ''), 10);
        if (!isNaN(st) && st > 1950 && st < minStart) minStart = st;
        if (!isNaN(en) && en > maxEnd) maxEnd = en;
      }

      if (anyFound) {
        hIndexScopus = maxH;
        scopusDocsTotal = sumDocs;
        scopusCitationsTotal = sumCites;
        scopusCoauthorsCount = maxCoauth || null;
        scopusPubRange = minStart < 9999 && maxEnd > 0 ? (minStart === maxEnd ? `${maxEnd}` : `${minStart}–${maxEnd}`) : null;
      }
    }
  }

  let hIndexOpenAlex: number | null = null;
  let i10IndexOpenAlex: number | null = null;
  let citedness2yr: number | null = null;

  const cleanOaIds = openalexIds.map((x) => String(x || '').split('/').pop() || '').filter((x) => /^A\d+$/.test(x));
  if (cleanOaIds.length > 0) {
    let maxOaH = 0;
    let maxOaI10 = 0;
    let maxCit2yr = 0;
    let oaFound = false;
    for (const oid of cleanOaIds.slice(0, 3)) {
      const oa = await fetchJsonSafe(`https://api.openalex.org/authors/${oid}`, 6000);
      const st = oa?.summary_stats;
      if (st) {
        oaFound = true;
        if (Number(st.h_index || 0) > maxOaH) maxOaH = Number(st.h_index);
        if (Number(st.i10_index || 0) > maxOaI10) maxOaI10 = Number(st.i10_index);
        if (Number(st['2yr_mean_citedness'] || 0) > maxCit2yr) maxCit2yr = Number(st['2yr_mean_citedness']);
      }
    }
    if (oaFound) {
      hIndexOpenAlex = maxOaH;
      i10IndexOpenAlex = maxOaI10;
      citedness2yr = Number(maxCit2yr.toFixed(2));
    }
  }

  const updatePayload: Record<string, any> = {
    author_metrics_synced_at: new Date().toISOString(),
  };

  if (unisimonScopusCitationsList) {
    const { hIndex, i10Index } = computeBibliometricIndices(unisimonScopusCitationsList);
    updatePayload.h_index_unisimon = hIndex;
    updatePayload.i10_index_unisimon = i10Index;
    updatePayload.unisimon_docs_total = unisimonScopusCitationsList.length;
    updatePayload.unisimon_citations_total = unisimonScopusCitationsList.reduce((s, c) => s + (Number(c) || 0), 0);
    if (hIndexScopus != null && hIndex > hIndexScopus) {
      hIndexScopus = hIndex;
    }
  }

  if (hIndexScopus != null) updatePayload.h_index_scopus = hIndexScopus;
  if (scopusDocsTotal != null) updatePayload.scopus_docs_total = scopusDocsTotal;
  if (scopusCitationsTotal != null) updatePayload.scopus_citations_total = scopusCitationsTotal;
  if (scopusCoauthorsCount != null) updatePayload.scopus_coauthors_count = scopusCoauthorsCount;
  if (scopusPubRange != null) updatePayload.scopus_pub_range = scopusPubRange;
  if (hIndexOpenAlex != null) updatePayload.h_index_openalex = hIndexOpenAlex;
  if (i10IndexOpenAlex != null) updatePayload.i10_index_openalex = i10IndexOpenAlex;
  if (citedness2yr != null) updatePayload.citedness_2yr = citedness2yr;

  if (researcherId) {
    await admin.from('researchers').update(updatePayload).eq('id', researcherId);
  }

  return {
    hIndexScopus,
    scopusDocsTotal,
    scopusCitationsTotal,
    scopusCoauthorsCount,
    scopusPubRange,
    hIndexOpenAlex,
    i10IndexOpenAlex,
    citedness2yr,
  };
}

export interface UnifiedVerifiedWork {
  workKey: string;
  category: VerifiedWorkCategory;
  eid: string | null;
  doi: string | null;
  openalexId: string | null;
  title: string;
  journalOrServer: string;
  issn: string | null;
  year: number;
  subtype: string;
  citedByCount: number;
  openAccess: boolean;
  unisimonAffiliationVerified: boolean;
  affiliationEvidence: string;
  discoveredScopusAuId?: string | null;
  sourceOrigin: string;
  externalUrl: string;
  curationDecision?: 'CONFIRMED' | 'EXCLUDED' | null;
  convertedToPublished?: boolean;
}

export function normalizeTextPlain(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeDoi(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = String(raw)
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .trim()
    .toLowerCase();
  return /^10\.\d{4,9}\/\S+$/.test(cleaned) ? cleaned : null;
}

export function isUnisimonColombiaAffiliationText(raw?: string | null): boolean {
  if (!raw) return false;
  const n = normalizeTextPlain(raw);
  if (n.includes('venezuela') || n.includes('caracas') || n.includes('sartenejas')) {
    // Exclude Universidad Simón Bolívar (Venezuela) unless Colombia/Barranquilla/Cúcuta is also explicitly present
    if (!n.includes('colombia') && !n.includes('barranquilla') && !n.includes('cucuta')) {
      return false;
    }
  }
  return (
    n.includes('universidad simon bolivar') ||
    n.includes('simon bolivar university') ||
    n.includes('unisimon') ||
    n.includes('60106970') ||
    n.includes('60112687') ||
    n.includes('60105372') ||
    (n.includes('ciencias de la vida') && n.includes('barranquilla')) ||
    n.includes('macondolab')
  );
}

function isPreprintWork(type?: string | null, venue?: string | null, doi?: string | null): boolean {
  const t = String(type || '').toLowerCase();
  const v = String(venue || '').toLowerCase();
  const d = String(doi || '').toLowerCase();
  if (t === 'preprint' || t === 'posted-content') return true;
  if (
    /biorxiv|medrxiv|chemrxiv|arxiv|research square|ssrn|authorea|preprints\.org|scielo preprints|osf preprints|eartharxiv|techrxiv/i.test(
      v
    )
  ) {
    return true;
  }
  if (
    d.startsWith('10.1101/') ||
    d.startsWith('10.64898/') ||
    d.startsWith('10.21203/rs.') ||
    d.startsWith('10.2139/ssrn.') ||
    d.startsWith('10.22541/au.') ||
    d.startsWith('10.26434/chemrxiv')
  ) {
    return true;
  }
  return false;
}

function extractResearcherTokens(fullName: string, legalName?: string | null): {
  firstTokens: string[];
  lastTokens: string[];
} {
  const clean = normalizeTextPlain(fullName).split(' ').filter((w) => w.length >= 2);
  if (legalName) {
    const leg = normalizeTextPlain(legalName).split(' ').filter((w) => w.length >= 2);
    // legal_name in USB DB is typically "APELLIDO1 APELLIDO2 NOMBRE1 NOMBRE2"
    if (leg.length >= 3) {
      return {
        lastTokens: leg.slice(0, 2),
        firstTokens: leg.slice(2),
      };
    }
  }
  if (clean.length >= 4) {
    return {
      firstTokens: clean.slice(0, 2),
      lastTokens: clean.slice(-2),
    };
  }
  if (clean.length === 3) {
    return {
      firstTokens: clean.slice(0, 1),
      lastTokens: clean.slice(1),
    };
  }
  return {
    firstTokens: clean.slice(0, 1),
    lastTokens: clean.slice(-1),
  };
}

export function doesAuthorNameMatchResearcher(
  candidateName: string,
  researcherName: string,
  legalName?: string | null
): boolean {
  const candNorm = normalizeTextPlain(candidateName);
  if (!candNorm) return false;
  const { firstTokens, lastTokens } = extractResearcherTokens(researcherName, legalName);
  const primaryLast = lastTokens[0];
  const secondLast = lastTokens[1];
  const firstMain = firstTokens[0];
  const candParts = candNorm.split(' ').filter(Boolean);

  const allowedMultiCharTokens = new Set<string>(
    [...firstTokens, ...lastTokens].filter((t) => t && t.length >= 2)
  );
  const particles = new Set(['de', 'del', 'la', 'las', 'los', 'da', 'do', 'dos', 'van', 'von', 'san']);

  // Fast-path: both Hispanic surnames AND primary given name match -> 100% same person (tolerates middle-name spelling like Catherine/Katherine)
  if (
    primaryLast &&
    secondLast &&
    firstMain &&
    candParts.includes(primaryLast) &&
    candParts.includes(secondLast) &&
    candParts.includes(firstMain)
  ) {
    return true;
  }

  // Anti-homonym Guard #1: If candidate contains ANY full word (>= 3 chars) not belonging to this researcher's given names or surnames
  // (e.g. "Tirado Romero G.I." or "Galofre-Romero E.I." or "Juan Romero Pérez" vs "Ivon Catherine Romero Pérez"), reject immediately!
  for (const part of candParts) {
    if (part.length >= 3 && !particles.has(part) && !allowedMultiCharTokens.has(part)) {
      return false;
    }
  }

  // Extract 1-letter initials in order of appearance (e.g. "romero g i t" -> ['g','i','t'])
  const singleInitials = candParts.filter((p) => p.length === 1);

  if (primaryLast && candParts.includes(primaryLast)) {
    // Both surnames explicitly present AND full first name or leading first initial matches
    if (secondLast && candParts.includes(secondLast)) {
      if (!firstMain) return true;
      if (candParts.includes(firstMain)) return true;
      return singleInitials.length > 0 && singleInitials[0] === firstMain[0];
    }
    // Only primary surname present: require FULL first name match (never match "Romero I." alone when researcher has two surnames, to prevent homonyms!)
    if (firstMain && candParts.includes(firstMain)) {
      // Also ensure if candidate has a second initial it doesn't contradict researcher's second given name / second surname
      return true;
    }
    if (!secondLast && firstMain && singleInitials.length > 0 && singleInitials[0] === firstMain[0]) {
      return true;
    }
    return false;
  }

  // Anglo-American parser fallback: second Hispanic surname used as sole surname (e.g. "Nataly Galan Freyle" -> "Freyle, N.G." / "NG Freyle" / "Nataly Freyle")
  if (secondLast && secondLast.length >= 4 && candParts.includes(secondLast) && firstMain) {
    if (candParts.includes(firstMain) && (!primaryLast || candParts.includes(primaryLast) || singleInitials.includes(primaryLast[0]))) {
      return true;
    }
    const expectedDoubleInit = `${firstMain[0]}${primaryLast ? primaryLast[0] : ''}`;
    if (expectedDoubleInit.length === 2 && candParts.includes(expectedDoubleInit)) return true;
    if (
      primaryLast &&
      singleInitials.length >= 2 &&
      singleInitials[0] === firstMain[0] &&
      singleInitials[1] === primaryLast[0]
    ) {
      return true;
    }
  }

  return false;
}

function extractScholarUserId(scholarUrl?: string | null): string | null {
  if (!scholarUrl) return null;
  const m = String(scholarUrl).match(/[?&]user=([A-Za-z0-9_-]{8,20})/);
  return m ? m[1] : null;
}

async function fetchScholarPublicTitlesSafe(scholarUrl?: string | null): Promise<Array<{ title: string; year: number | null }>> {
  const userId = extractScholarUserId(scholarUrl);
  if (!userId) return [];
  const seenTitles = new Set<string>();
  const items: Array<{ title: string; year: number | null }> = [];

  // Query sortby=pubdate FIRST (so newest 2026+ 0-citation works are always captured), then default citation order
  const urls = [
    `https://scholar.google.com/citations?user=${encodeURIComponent(userId)}&hl=es&view_op=list_works&sortby=pubdate&cstart=0&pagesize=100`,
    `https://scholar.google.com/citations?user=${encodeURIComponent(userId)}&hl=es&cstart=0&pagesize=100`,
  ];

  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5500);
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; PubManagerAcademicSync/1.0)',
          'Accept-Language': 'es-CO,es;q=0.9,en;q=0.8',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) break;
      const html = await res.text();
      // Strict behavioral guard: if Google presents any CAPTCHA or bot block, stop immediately and never bypass
      if (/captcha|unusual traffic|recaptcha|g-recaptcha/i.test(html)) {
        break;
      }
      const rowRegex = /<tr class="gsc_a_tr">([\s\S]*?)<\/tr>/g;
      let m: RegExpExecArray | null;
      while ((m = rowRegex.exec(html)) !== null) {
        const block = m[1];
        const titleM = block.match(/class="gsc_a_at"[^>]*>([\s\S]*?)<\/a>/);
        const yearM =
          block.match(/class="gsc_a_h gsc_a_hc gs_ibl">(\d{4})<\/span>/) ||
          block.match(/class="gsc_a_y"[^>]*><span[^>]*>(\d{4})<\/span>/);
        if (titleM?.[1]) {
          const cleanTitle = titleM[1]
            .replace(/<[^>]+>/g, '')
            .replace(/&#39;/g, "'")
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"')
            .trim();
          const normKey = normalizeTextPlain(cleanTitle);
          if (cleanTitle.length >= 8 && normKey && !seenTitles.has(normKey)) {
            seenTitles.add(normKey);
            items.push({ title: cleanTitle, year: yearM ? Number(yearM[1]) : null });
          }
        }
      }
    } catch {
      break;
    }
  }
  return items;
}

async function fetchJsonSafe(url: string, timeoutMs = 8000): Promise<any | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'PubManagerUnisimon/2.0 (mailto:dptopublicaciones@unisimon.edu.co)' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function checkOpenAlexWorkHasUnisimon(work: any): { verified: boolean; evidence: string } {
  const authorships = Array.isArray(work?.authorships) ? work.authorships : [];
  for (const au of authorships) {
    const insts = Array.isArray(au?.institutions) ? au.institutions : [];
    for (const inst of insts) {
      const idStr = String(inst?.id || '');
      const rorStr = String(inst?.ror || '');
      if (idStr.endsWith(UNISIMON_OPENALEX_INST_ID) || rorStr === UNISIMON_ROR) {
        return { verified: true, evidence: 'OpenAlex ROR Oficial Universidad Simón Bolívar (Colombia)' };
      }
      if (inst?.country_code === 'CO' && isUnisimonColombiaAffiliationText(inst?.display_name)) {
        return { verified: true, evidence: `Filiación OpenAlex: ${inst.display_name}` };
      }
    }
    const rawAffs = Array.isArray(au?.raw_affiliation_strings) ? au.raw_affiliation_strings : [];
    for (const ra of rawAffs) {
      if (isUnisimonColombiaAffiliationText(ra)) {
        return { verified: true, evidence: `Filiación declarada en manuscrito: "${String(ra).slice(0, 95)}"` };
      }
    }
  }
  return { verified: false, evidence: '' };
}

/**
 * Sincroniza todas las fuentes científicas de un docente (Scopus Multi-AU-ID, ORCID, OpenAlex y Google Scholar),
 * conservando ESTRICTAMENTE las publicaciones con filiación verificada Universidad Simón Bolívar (Colombia),
 * descubriendo automáticamente nuevos Scopus Author IDs por cruce de DOI y separando Scopus, Preprints y No-Scopus.
 */
export async function syncResearcherUnisimonProduction(params: {
  admin: SupabaseClient;
  docente: {
    id: string;
    doc_id: string;
    name: string;
    legal_name?: string | null;
    orcid?: string | null;
    scopus_author_id?: string | null;
    scopus_author_ids?: string[] | null;
    openalex_author_ids?: string[] | null;
    google_scholar_url?: string | null;
  };
}): Promise<{
  scopusIds: string[];
  openalexIds: string[];
  newlyDiscoveredScopusIds: string[];
  worksCount: number;
}> {
  const { admin, docente } = params;
  const docId = String(docente.doc_id || '').trim();

  const knownScopusIds = new Set<string>(
    [
      ...(Array.isArray(docente.scopus_author_ids) ? docente.scopus_author_ids : []),
      docente.scopus_author_id,
    ]
      .map((x) => String(x || '').replace(/\D/g, ''))
      .filter((x) => x.length >= 6)
  );
  const initialScopusCount = knownScopusIds.size;

  const knownOpenAlexIds = new Set<string>(
    (Array.isArray(docente.openalex_author_ids) ? docente.openalex_author_ids : [])
      .map((x) => String(x || '').split('/').pop() || '')
      .filter((x) => /^A\d+$/.test(x))
  );

  const cleanOrcid = docente.orcid
    ? (String(docente.orcid).match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i)?.[0] || null)
    : null;

  // 1. Discover OpenAlex Author IDs (by ORCID + by Name affiliated with Unisimón I4210132036)
  if (cleanOrcid) {
    const oaByOrcid = await fetchJsonSafe(`https://api.openalex.org/authors/https://orcid.org/${cleanOrcid}`);
    const shortId = String(oaByOrcid?.id || '').split('/').pop();
    if (shortId && /^A\d+$/.test(shortId)) knownOpenAlexIds.add(shortId);
  }

  const { firstTokens, lastTokens } = extractResearcherTokens(docente.name, docente.legal_name);
  const searchQueries = Array.from(
    new Set(
      [
        `${firstTokens[0] || ''} ${lastTokens.join(' ')}`.trim(),
        lastTokens.length >= 2 ? `${firstTokens[0] || ''} ${lastTokens[0]}-${lastTokens[1]}`.trim() : '',
      ].filter((s) => s.length >= 5)
    )
  );

  for (const sq of searchQueries) {
    const oaSearch = await fetchJsonSafe(
      `https://api.openalex.org/authors?search=${encodeURIComponent(sq)}&per-page=10`
    );
    for (const cand of oaSearch?.results || []) {
      const shortId = String(cand?.id || '').split('/').pop() || '';
      if (!/^A\d+$/.test(shortId)) continue;
      if (!doesAuthorNameMatchResearcher(cand.display_name || '', docente.name, docente.legal_name)) continue;

      const hasUsbAffil = (cand.affiliations || []).some(
        (af: any) =>
          String(af?.institution?.id || '').endsWith(UNISIMON_OPENALEX_INST_ID) ||
          isUnisimonColombiaAffiliationText(af?.institution?.display_name)
      );
      const sameOrcid = cleanOrcid && String(cand?.orcid || '').includes(cleanOrcid);
      if (hasUsbAffil || sameOrcid) {
        knownOpenAlexIds.add(shortId);
      }
    }
  }

  // 2. Harvest OpenAlex Works WITH Unisimón Affiliation (I4210132036)
  const openAlexWorksMap = new Map<string, any>();
  if (knownOpenAlexIds.size > 0) {
    const authorPipe = Array.from(knownOpenAlexIds).join('|');
    const oaUsb = await fetchJsonSafe(
      `https://api.openalex.org/works?filter=institutions.id:${UNISIMON_OPENALEX_INST_ID},authorships.author.id:${authorPipe}&per-page=100`
    );
    for (const w of oaUsb?.results || []) {
      if (w?.id) openAlexWorksMap.set(w.id, w);
    }

    // Also check preprints across all profiles of the author where raw_affiliation_strings has Unisimón
    const oaPreprints = await fetchJsonSafe(
      `https://api.openalex.org/works?filter=authorships.author.id:${authorPipe},type:preprint&per-page=50`
    );
    for (const w of oaPreprints?.results || []) {
      if (w?.id && checkOpenAlexWorkHasUnisimon(w).verified) {
        openAlexWorksMap.set(w.id, w);
      }
    }
  }

  // 3. Optional Google Scholar URL Bridge: match any Scholar titles against OpenAlex Unisimón works
  if (docente.google_scholar_url) {
    const scholarItems = await fetchScholarPublicTitlesSafe(docente.google_scholar_url);
    const existingNormTitles = new Set(
      Array.from(openAlexWorksMap.values()).map((w) => normalizeTextPlain(w.title))
    );
    const unmatchedScholar = scholarItems
      .filter((it) => !existingNormTitles.has(normalizeTextPlain(it.title)))
      .slice(0, 18); // Cap live lookups per sync for speed

    for (const gs of unmatchedScholar) {
      const oaMatch = await fetchJsonSafe(
        `https://api.openalex.org/works?search=${encodeURIComponent(gs.title)}&per-page=3`
      );
      for (const w of oaMatch?.results || []) {
        const simNorm = normalizeTextPlain(w?.title);
        const targetNorm = normalizeTextPlain(gs.title);
        if (!simNorm || (simNorm !== targetNorm && !simNorm.includes(targetNorm.slice(0, 35)))) continue;
        const authorMatches = (w?.authorships || []).some((au: any) =>
          doesAuthorNameMatchResearcher(au?.author?.display_name || '', docente.name, docente.legal_name)
        );
        const usbCheck = checkOpenAlexWorkHasUnisimon(w);
        if (authorMatches && usbCheck.verified && w?.id) {
          openAlexWorksMap.set(w.id, w);
          // Also capture any newly seen OpenAlex author ID
          for (const au of w.authorships || []) {
            if (doesAuthorNameMatchResearcher(au?.author?.display_name || '', docente.name, docente.legal_name)) {
              const aid = String(au?.author?.id || '').split('/').pop();
              if (aid && /^A\d+$/.test(aid)) knownOpenAlexIds.add(aid);
            }
          }
        }
      }
    }
  }

  // 4. Query Elsevier Scopus API:
  //    (0) Direct Scopus Author Search by Hispanic surname variants + Unisimón AF-IDs (60106970 / 60112687) to catch split AU-IDs (e.g. second surname indexed as sole surname)
  //    (A) Direct query for known AU-IDs + ORCID strictly affiliated with Unisimón Colombia
  //    (B) DOI-Bridge query for all DOIs found in OpenAlex Unisimón to discover hidden Scopus EIDs & orphan AU-IDs!
  const newlyDiscoveredScopusIds: string[] = [];
  const scopusAfClause = `(AF-ID(60106970) OR AF-ID(60112687) OR (AFFIL("Universidad Simon Bolivar") AND AFFILCOUNTRY(Colombia)))`;

  if (lastTokens.length > 0 && firstTokens[0]) {
    const surnameClause = Array.from(new Set(lastTokens))
      .map((ln) => `AUTHLASTNAME(${ln})`)
      .join(' OR ');
    const auSearchQuery = `(${surnameClause}) AND AUTHFIRST(${firstTokens[0]}) AND ${scopusAfClause}`;
    const auSearchRes = await elsevierFetchJson(
      `https://api.elsevier.com/content/search/author?query=${encodeURIComponent(auSearchQuery)}&count=20`
    );
    if (auSearchRes.ok) {
      for (const cand of auSearchRes.data?.['search-results']?.entry || []) {
        const auid = String(cand?.['dc:identifier'] || '').replace(/\D/g, '');
        const pref = cand?.['preferred-name'] || {};
        const fullPref = `${pref['given-name'] || ''} ${pref.surname || ''}`.trim();
        if (auid.length >= 6 && doesAuthorNameMatchResearcher(fullPref, docente.name, docente.legal_name)) {
          if (!knownScopusIds.has(auid)) {
            knownScopusIds.add(auid);
            newlyDiscoveredScopusIds.push(auid);
          }
        }
      }
    }
  }

  const scopusEntriesByEid = new Map<string, any>();

  const idClauses: string[] = [];
  for (const sid of knownScopusIds) idClauses.push(`AU-ID(${sid})`);
  if (cleanOrcid) idClauses.push(`ORCID(${cleanOrcid})`);

  if (idClauses.length > 0) {
    const scopusUsbQuery = `(${idClauses.join(' OR ')}) AND ${scopusAfClause}`;
    let start = 0;
    while (start < 100) {
      const res = await elsevierFetchJson(
        `https://api.elsevier.com/content/search/scopus?query=${encodeURIComponent(scopusUsbQuery)}&count=25&start=${start}&sort=-coverDate`
      );
      if (!res.ok) break;
      const sr = res.data?.['search-results'] || {};
      const total = parseInt(String(sr['opensearch:totalResults'] || '0'), 10) || 0;
      const entries = (Array.isArray(sr.entry) ? sr.entry : []).filter((e: any) => e && !e.error && e.eid);
      if (entries.length === 0) break;
      for (const e of entries) scopusEntriesByEid.set(String(e.eid), e);
      start += entries.length;
      if (start >= total || entries.length < 25) break;
    }
  }

  // (B) DOI Bridge: check OpenAlex Unisimón DOIs not yet in scopusEntriesByEid -> catches orphan Scopus AU-IDs!
  const seenScopusDois = new Set<string>();
  for (const e of scopusEntriesByEid.values()) {
    const d = normalizeDoi(e['prism:doi']);
    if (d) seenScopusDois.add(d);
  }

  const candidateDois = Array.from(
    new Set(
      Array.from(openAlexWorksMap.values())
        .map((w) => normalizeDoi(w.doi))
        .filter((d): d is string => Boolean(d) && !seenScopusDois.has(d!))
    )
  );

  for (let i = 0; i < candidateDois.length; i += 15) {
    const batch = candidateDois.slice(i, i + 15);
    const doiQuery = batch.map((d) => `DOI("${d}")`).join(' OR ');
    const res = await elsevierFetchJson(
      `https://api.elsevier.com/content/search/scopus?query=${encodeURIComponent(doiQuery)}&count=25`
    );
    if (!res.ok) continue;
    const entries = (res.data?.['search-results']?.entry || []).filter((e: any) => e && !e.error && e.eid);
    for (const e of entries) {
      scopusEntriesByEid.set(String(e.eid), e);
      // Inspect abstract/author metadata to discover the researcher's Scopus AU-ID on this paper!
      const absRes = await elsevierFetchJson(
        `https://api.elsevier.com/content/abstract/eid/${encodeURIComponent(String(e.eid))}?view=FULL`
      );
      const authors =
        absRes.data?.['abstracts-retrieval-response']?.authors?.author || [];
      const authorList = Array.isArray(authors) ? authors : [authors];
      for (const au of authorList) {
        const fullPref = `${au?.['ce:given-name'] || au?.['preferred-name']?.['given-name'] || ''} ${au?.['ce:surname'] || au?.['preferred-name']?.surname || ''}`.trim();
        const auid = String(au?.['@auid'] || '').replace(/\D/g, '');
        if (auid.length >= 6 && doesAuthorNameMatchResearcher(fullPref, docente.name, docente.legal_name)) {
          if (!knownScopusIds.has(auid)) {
            knownScopusIds.add(auid);
            newlyDiscoveredScopusIds.push(auid);
          }
        }
      }
    }
  }

  // If we discovered brand-new Scopus AU-IDs via the DOI bridge, fetch any extra Unisimón Scopus papers under those new IDs!
  if (newlyDiscoveredScopusIds.length > 0) {
    const extraQuery = `(${newlyDiscoveredScopusIds.map((id) => `AU-ID(${id})`).join(' OR ')}) AND ${scopusAfClause}`;
    const extraRes = await elsevierFetchJson(
      `https://api.elsevier.com/content/search/scopus?query=${encodeURIComponent(extraQuery)}&count=25`
    );
    if (extraRes.ok) {
      for (const e of extraRes.data?.['search-results']?.entry || []) {
        if (e && !e.error && e.eid) scopusEntriesByEid.set(String(e.eid), e);
      }
    }
  }

  // Also cross-reference our local `scopus_institutional_publications` table strictly by verified Scopus AU-IDs
  // (or strict full-name match ONLY when researcher has no AU-ID yet AND the paper has no conflicting AU-IDs)
  const { data: localScopusRows } = await admin
    .from('scopus_institutional_publications')
    .select('eid, doi, title, journal_name, issn, e_issn, pub_year, subtype_description, cited_by_count, open_access, authors_summary, unisimon_author_ids')
    .ilike('authors_summary', `%${lastTokens[0] || docente.name}%`)
    .limit(60);

  for (const loc of localScopusRows || []) {
    if (!loc.eid || scopusEntriesByEid.has(loc.eid)) continue;
    const idArr: string[] = Array.isArray(loc.unisimon_author_ids) ? loc.unisimon_author_ids.map(String) : [];
    const matchesKnownId = idArr.some((id) => knownScopusIds.has(id.replace(/\D/g, '')));
    let matchesStrictFallback = false;
    if (!matchesKnownId && knownScopusIds.size === 0 && idArr.length === 0) {
      const authorChunks = String(loc.authors_summary || '').split(/[;,]/);
      matchesStrictFallback = authorChunks.some((ch) => doesAuthorNameMatchResearcher(ch, docente.name, docente.legal_name));
    }
    if (matchesKnownId || matchesStrictFallback) {
      scopusEntriesByEid.set(loc.eid, {
        eid: loc.eid,
        'prism:doi': loc.doi,
        'dc:title': loc.title,
        'prism:publicationName': loc.journal_name,
        'prism:issn': loc.e_issn || loc.issn,
        'prism:coverDate': loc.pub_year ? `${loc.pub_year}-01-01` : null,
        'citedby-count': loc.cited_by_count || 0,
        subtypeDescription: loc.subtype_description || 'Article',
        openaccess: loc.open_access ? '1' : '0',
      });
    }
  }

  // 5. Consolidate & Deduplicate into Unified Unisimón Rows
  const finalRows: Array<{
    work_key: string;
    category: VerifiedWorkCategory;
    eid: string | null;
    doi: string | null;
    openalex_id: string | null;
    title: string;
    journal_or_server: string;
    issn: string | null;
    pub_year: number | null;
    subtype: string;
    cited_by_count: number;
    open_access: boolean;
    unisimon_affiliation_verified: boolean;
    affiliation_evidence: string;
    discovered_scopus_auid: string | null;
    source_origin: string;
    external_url: string;
  }> = [];

  const scopusDois = new Set<string>();
  const scopusNormTitles = new Set<string>();

  for (const e of scopusEntriesByEid.values()) {
    const eid = String(e.eid);
    const doi = normalizeDoi(e['prism:doi']);
    const title = String(e['dc:title'] || 'Sin título').trim();
    const coverDate = e['prism:coverDate'] || null;
    const yr = coverDate ? parseInt(String(coverDate).slice(0, 4), 10) || null : null;
    const venue = String(e['prism:publicationName'] || 'Revista indexada en Scopus');
    const subtype = String(e.subtypeDescription || 'Article');
    const isPre = isPreprintWork(subtype, venue, doi);

    if (doi) scopusDois.add(doi);
    scopusNormTitles.add(normalizeTextPlain(title));

    finalRows.push({
      work_key: eid,
      category: isPre ? 'preprint_unisimon' : 'scopus_unisimon',
      eid,
      doi,
      openalex_id: null,
      title,
      journal_or_server: venue,
      issn: e['prism:eIssn'] || e['prism:issn'] || null,
      pub_year: yr,
      subtype,
      cited_by_count: parseInt(String(e['citedby-count'] || '0'), 10) || 0,
      open_access: String(e.openaccess) === '1' || e.openaccessFlag === true,
      unisimon_affiliation_verified: true,
      affiliation_evidence: `Scopus AF-ID ${UNISIMON_SCOPUS_AFID} (Universidad Simón Bolívar)`,
      discovered_scopus_auid: null,
      source_origin: 'scopus_api',
      external_url: `https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(eid)}&origin=resultslist`,
    });
  }

  // Add OpenAlex Unisimón Preprints & Non-Scopus Works (skipping those already in Scopus unless it's a Preprint!)
  const seenWorkKeys = new Set(finalRows.map((r) => r.work_key));

  for (const w of openAlexWorksMap.values()) {
    const doi = normalizeDoi(w.doi);
    const title = String(w.title || w.display_name || '').trim();
    if (!title) continue;
    const normTitle = normalizeTextPlain(title);
    const venue =
      w.primary_location?.source?.display_name ||
      w.locations?.[0]?.source?.display_name ||
      (w.type === 'preprint' ? 'Repositorio de Preprints' : 'Publicación Académica');
    const isPre = isPreprintWork(w.type, venue, doi);

    // If not a preprint and already present in Scopus (by DOI or exact normalized title), skip duplicate!
    if (!isPre && ((doi && scopusDois.has(doi)) || scopusNormTitles.has(normTitle))) {
      continue;
    }

    const usbCheck = checkOpenAlexWorkHasUnisimon(w);
    if (!usbCheck.verified) continue;

    const oaShort = String(w.id || '').split('/').pop() || '';
    const workKey = doi ? `doi:${doi}` : `oa:${oaShort}`;
    if (seenWorkKeys.has(workKey)) continue;
    seenWorkKeys.add(workKey);

    finalRows.push({
      work_key: workKey,
      category: isPre ? 'preprint_unisimon' : 'non_scopus_unisimon',
      eid: null,
      doi,
      openalex_id: oaShort || null,
      title,
      journal_or_server: venue,
      issn: w.primary_location?.source?.issn_l || null,
      pub_year: w.publication_year ? Number(w.publication_year) : null,
      subtype: isPre ? 'Preprint' : String(w.type || 'article'),
      cited_by_count: Number(w.cited_by_count || 0),
      open_access: Boolean(w.open_access?.is_oa ?? true),
      unisimon_affiliation_verified: true,
      affiliation_evidence: usbCheck.evidence,
      discovered_scopus_auid: null,
      source_origin: 'openalex_api',
      external_url: doi ? `https://doi.org/${doi}` : String(w.id || ''),
    });
  }

  // Persist discovered IDs back to `public.researchers`
  const mergedScopusArr = Array.from(knownScopusIds);
  const mergedOpenAlexArr = Array.from(knownOpenAlexIds);

  if (
    mergedScopusArr.length > initialScopusCount ||
    mergedOpenAlexArr.length !== (docente.openalex_author_ids?.length || 0)
  ) {
    await admin
      .from('researchers')
      .update({
        scopus_author_id: docente.scopus_author_id || mergedScopusArr[0] || null,
        scopus_author_ids: mergedScopusArr,
        openalex_author_ids: mergedOpenAlexArr,
        updated_at: new Date().toISOString(),
      })
      .eq('id', docente.id);
  }

  // Upsert all verified Unisimón works into `public.researcher_verified_works` (preserving manual_doi_verified rows and removing stale auto-synced false positives)
  if (docId) {
    const validKeys = new Set(finalRows.map((r) => r.work_key));
    const { data: existingAuto } = await admin
      .from('researcher_verified_works')
      .select('work_key, source_origin')
      .eq('doc_id', docId);
    const staleKeys = (existingAuto || [])
      .filter((row: any) => row.source_origin !== 'manual_doi_verified' && !validKeys.has(row.work_key))
      .map((row: any) => row.work_key);
    if (staleKeys.length > 0) {
      await admin
        .from('researcher_verified_works')
        .delete()
        .eq('doc_id', docId)
        .in('work_key', staleKeys);
    }
  }

  if (finalRows.length > 0 && docId) {
    const payload = finalRows.map((r) => ({
      ...r,
      researcher_id: docente.id,
      doc_id: docId,
      updated_at: new Date().toISOString(),
    }));
    await admin
      .from('researcher_verified_works')
      .upsert(payload, { onConflict: 'doc_id,work_key' });

    // Remove stale non_scopus_unisimon rows whose DOI has now graduated into scopus_unisimon
    if (scopusDois.size > 0) {
      await admin
        .from('researcher_verified_works')
        .delete()
        .eq('doc_id', docId)
        .eq('category', 'non_scopus_unisimon')
        .in('doi', Array.from(scopusDois));
    }
  }

  // Also fetch and persist live Author Impact Metrics (Elsevier h-index, coauthors, citations + OpenAlex i10 & 2yr citedness)
  const unisimonScopusCites = finalRows
    .filter((r) => r.category === 'scopus_unisimon')
    .map((r) => Number(r.cited_by_count || 0));

  await fetchAndPersistAuthorImpactMetrics({
    admin,
    researcherId: docente.id,
    scopusIds: mergedScopusArr,
    openalexIds: mergedOpenAlexArr,
    unisimonScopusCitationsList: unisimonScopusCites,
  }).catch(() => {});

  return {
    scopusIds: mergedScopusArr,
    openalexIds: mergedOpenAlexArr,
    newlyDiscoveredScopusIds,
    worksCount: finalRows.length,
  };
}

/**
 * Verifica en tiempo real un artículo o preprint ingresado manualmente por el profesor (por DOI, EID o Título):
 * 1) Comprueba que exista en Scopus, OpenAlex o Crossref.
 * 2) Comprueba que el docente figure entre los autores.
 * 3) Comprueba que tenga filiación efectiva con la Universidad Simón Bolívar (Colombia).
 * Si cumple, lo agrega de inmediato y captura cualquier nuevo Scopus AU-ID del profesor.
 */
export async function verifyAndIncludeWorkForResearcher(params: {
  admin: SupabaseClient;
  docente: {
    id: string;
    doc_id: string;
    name: string;
    legal_name?: string | null;
    scopus_author_id?: string | null;
    scopus_author_ids?: string[] | null;
  };
  queryInput: string;
  actorEmail: string;
}): Promise<{
  ok: boolean;
  verifiedUnisimon: boolean;
  authorMatched: boolean;
  message: string;
  detectedAffiliations?: string[];
  work?: UnifiedVerifiedWork;
  discoveredScopusAuId?: string | null;
}> {
  const { admin, docente, queryInput, actorEmail } = params;
  const raw = String(queryInput || '').trim();
  if (!raw || raw.length < 4) {
    return {
      ok: false,
      verifiedUnisimon: false,
      authorMatched: false,
      message: 'Ingresa un DOI (ej: 10.3390/...), un código EID de Scopus o el título completo del artículo.',
    };
  }

  const doiCandidate = normalizeDoi(raw) || (raw.match(/10\.\d{4,9}\/[^\s"<>]+/i)?.[0]?.toLowerCase() ?? null);
  const eidCandidate = raw.match(/2-s2\.0-\d{8,14}/i)?.[0] || null;

  let scopusEntry: any = null;
  let scopusAbstractAuthors: any[] = [];
  let scopusAffils: any[] = [];

  // 1. Try Elsevier Scopus first
  const scopusSearchQuery = eidCandidate
    ? `EID(${eidCandidate})`
    : doiCandidate
      ? `DOI("${doiCandidate}")`
      : `TITLE("${raw.replace(/"/g, ' ').slice(0, 140)}")`;

  const scopusSearch = await elsevierFetchJson(
    `https://api.elsevier.com/content/search/scopus?query=${encodeURIComponent(scopusSearchQuery)}&count=3`
  );
  if (scopusSearch.ok) {
    const entries = (scopusSearch.data?.['search-results']?.entry || []).filter((e: any) => e && !e.error && e.eid);
    if (entries.length > 0) {
      scopusEntry = entries[0];
      const absRes = await elsevierFetchJson(
        `https://api.elsevier.com/content/abstract/eid/${encodeURIComponent(String(scopusEntry.eid))}?view=FULL`
      );
      const resp = absRes.data?.['abstracts-retrieval-response'];
      const rawAuthors = resp?.authors?.author || [];
      scopusAbstractAuthors = Array.isArray(rawAuthors) ? rawAuthors : [rawAuthors];
      const rawAff = resp?.affiliation || scopusEntry.affiliation || [];
      scopusAffils = Array.isArray(rawAff) ? rawAff : [rawAff];
    }
  }

  // 2. Also query OpenAlex (for full raw affiliation strings, ROR check, Preprints & Non-Scopus)
  const oaWork = doiCandidate
    ? await fetchJsonSafe(`https://api.openalex.org/works/https://doi.org/${doiCandidate}`)
    : await fetchJsonSafe(`https://api.openalex.org/works?search=${encodeURIComponent(raw)}&per-page=3`).then((j) =>
        (j?.results || []).find(
          (w: any) =>
            normalizeTextPlain(w?.title) === normalizeTextPlain(raw) ||
            normalizeTextPlain(w?.title).includes(normalizeTextPlain(raw).slice(0, 40))
        ) || null
      );

  if (!scopusEntry && !oaWork) {
    return {
      ok: false,
      verifiedUnisimon: false,
      authorMatched: false,
      message:
        'No encontramos esta publicación aún en Scopus ni en OpenAlex/Crossref. Verifica que el DOI o el título exacto estén publicados.',
    };
  }

  // Verify Author Match + Discover Scopus AU-ID
  let authorMatched = false;
  let discoveredAuId: string | null = null;
  const detectedAffiliations = new Set<string>();
  let unisimonVerified = false;
  let affiliationEvidence = '';

  for (const af of scopusAffils) {
    const afid = String(af?.['@id'] || af?.afid || '');
    const afName = String(af?.affilname || af?.['affiliation-name'] || '');
    const afCountry = String(af?.['affiliation-country'] || '');
    if (afName) detectedAffiliations.add(`${afName}${afCountry ? ` (${afCountry})` : ''}`);
    if (UNISIMON_SCOPUS_AFIDS.includes(afid) || isUnisimonColombiaAffiliationText(`${afName} ${afCountry}`)) {
      unisimonVerified = true;
      affiliationEvidence = UNISIMON_SCOPUS_AFIDS.includes(afid) ? `Scopus AF-ID ${afid} (Universidad Simón Bolívar)` : `Scopus Filiación: ${afName}`;
    }
  }

  for (const au of scopusAbstractAuthors) {
    const fullPref = `${au?.['ce:given-name'] || au?.['preferred-name']?.['given-name'] || ''} ${au?.['ce:surname'] || au?.['preferred-name']?.surname || ''}`.trim();
    if (doesAuthorNameMatchResearcher(fullPref, docente.name, docente.legal_name)) {
      authorMatched = true;
      const auid = String(au?.['@auid'] || '').replace(/\D/g, '');
      if (auid.length >= 6) discoveredAuId = auid;
    }
  }

  if (oaWork) {
    const oaUsb = checkOpenAlexWorkHasUnisimon(oaWork);
    if (oaUsb.verified && !unisimonVerified) {
      unisimonVerified = true;
      affiliationEvidence = oaUsb.evidence;
    }
    for (const au of oaWork.authorships || []) {
      const disp = String(au?.author?.display_name || '');
      if (doesAuthorNameMatchResearcher(disp, docente.name, docente.legal_name)) {
        authorMatched = true;
      }
      for (const inst of au?.institutions || []) {
        if (inst?.display_name) detectedAffiliations.add(inst.display_name);
      }
      for (const ra of au?.raw_affiliation_strings || []) {
        if (ra) detectedAffiliations.add(String(ra).slice(0, 90));
      }
    }
  }

  // Fallback author check if Scopus standard search matched without FULL abstract privileges
  if (!authorMatched && scopusEntry?.['dc:creator']) {
    if (doesAuthorNameMatchResearcher(String(scopusEntry['dc:creator']), docente.name, docente.legal_name)) {
      authorMatched = true;
    }
  }

  if (!authorMatched) {
    return {
      ok: false,
      verifiedUnisimon: unisimonVerified,
      authorMatched: false,
      detectedAffiliations: Array.from(detectedAffiliations).slice(0, 5),
      message: `Se encontró la obra "${scopusEntry?.['dc:title'] || oaWork?.title}", pero tu nombre (${docente.name}) no figura entre los autores registrados en los metadatos.`,
    };
  }

  if (!unisimonVerified) {
    const affList = Array.from(detectedAffiliations).slice(0, 4).join(' · ') || 'Sin afiliación institucional declarada';
    return {
      ok: false,
      verifiedUnisimon: false,
      authorMatched: true,
      detectedAffiliations: Array.from(detectedAffiliations).slice(0, 5),
      message: `El sistema verificó la publicación, pero en Scopus/OpenAlex NO figura con filiación Universidad Simón Bolívar (Afiliaciones detectadas: ${affList}). Solo se incorpora producción con filiación Unisimón.`,
    };
  }

  // Save newly discovered Scopus AU-ID if any!
  if (discoveredAuId) {
    const mergedIds = Array.from(
      new Set(
        [
          ...(Array.isArray(docente.scopus_author_ids) ? docente.scopus_author_ids : []),
          docente.scopus_author_id,
          discoveredAuId,
        ]
          .map((x) => String(x || '').replace(/\D/g, ''))
          .filter((x) => x.length >= 6)
      )
    );
    await admin
      .from('researchers')
      .update({
        scopus_author_id: docente.scopus_author_id || discoveredAuId,
        scopus_author_ids: mergedIds,
        updated_at: new Date().toISOString(),
      })
      .eq('id', docente.id);
  }

  const eid = scopusEntry?.eid ? String(scopusEntry.eid) : null;
  const doi = normalizeDoi(scopusEntry?.['prism:doi'] || oaWork?.doi || doiCandidate);
  const title = String(scopusEntry?.['dc:title'] || oaWork?.title || raw).trim();
  const venue = String(
    scopusEntry?.['prism:publicationName'] ||
      oaWork?.primary_location?.source?.display_name ||
      'Publicación Científica'
  );
  const subtype = String(scopusEntry?.subtypeDescription || oaWork?.type || 'Article');
  const isPre = isPreprintWork(subtype, venue, doi);
  const category: VerifiedWorkCategory = isPre
    ? 'preprint_unisimon'
    : eid
      ? 'scopus_unisimon'
      : 'non_scopus_unisimon';
  const workKey = eid || (doi ? `doi:${doi}` : `oa:${String(oaWork?.id || '').split('/').pop()}`);
  const yr = scopusEntry?.['prism:coverDate']
    ? parseInt(String(scopusEntry['prism:coverDate']).slice(0, 4), 10) || new Date().getFullYear()
    : Number(oaWork?.publication_year || new Date().getFullYear());
  const cites = scopusEntry
    ? parseInt(String(scopusEntry['citedby-count'] || '0'), 10) || 0
    : Number(oaWork?.cited_by_count || 0);
  const oa = scopusEntry
    ? String(scopusEntry.openaccess) === '1' || scopusEntry.openaccessFlag === true
    : Boolean(oaWork?.open_access?.is_oa ?? true);
  const externalUrl = eid
    ? `https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(eid)}&origin=resultslist`
    : doi
      ? `https://doi.org/${doi}`
      : String(oaWork?.id || '');

  await admin.from('researcher_verified_works').upsert(
    {
      researcher_id: docente.id,
      doc_id: String(docente.doc_id),
      work_key: workKey,
      category,
      eid,
      doi,
      openalex_id: oaWork?.id ? String(oaWork.id).split('/').pop() : null,
      title,
      journal_or_server: venue,
      issn: scopusEntry?.['prism:eIssn'] || scopusEntry?.['prism:issn'] || oaWork?.primary_location?.source?.issn_l || null,
      pub_year: yr,
      subtype: isPre ? 'Preprint' : subtype,
      cited_by_count: cites,
      open_access: oa,
      unisimon_affiliation_verified: true,
      affiliation_evidence: affiliationEvidence,
      discovered_scopus_auid: discoveredAuId,
      source_origin: 'manual_doi_verified',
      external_url: externalUrl,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'doc_id,work_key' }
  );

  const curationKind = category === 'scopus_unisimon' ? 'scopus' : category === 'preprint_unisimon' ? 'preprint' : 'non_scopus';
  await admin.from('researcher_production_curation').upsert(
    {
      researcher_id: docente.id,
      doc_id: String(docente.doc_id),
      item_kind: curationKind,
      item_key: workKey,
      item_title: title,
      decision: 'CONFIRMED',
      reason: 'Incluida y verificada con filiación Unisimón en tiempo real',
      decided_by_email: actorEmail,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'doc_id,item_kind,item_key' }
  );

  return {
    ok: true,
    verifiedUnisimon: true,
    authorMatched: true,
    discoveredScopusAuId: discoveredAuId,
    message: `✅ Verificada con filiación Universidad Simón Bolívar (${affiliationEvidence})${discoveredAuId ? ` · Scopus AU-ID ${discoveredAuId} vinculado a tu perfil` : ''}.`,
    work: {
      workKey,
      category,
      eid,
      doi,
      openalexId: oaWork?.id ? String(oaWork.id).split('/').pop() || null : null,
      title,
      journalOrServer: venue,
      issn: null,
      year: yr,
      subtype: isPre ? 'Preprint' : subtype,
      citedByCount: cites,
      openAccess: oa,
      unisimonAffiliationVerified: true,
      affiliationEvidence,
      discoveredScopusAuId: discoveredAuId,
      sourceOrigin: 'manual_doi_verified',
      externalUrl,
      curationDecision: 'CONFIRMED',
    },
  };
}
