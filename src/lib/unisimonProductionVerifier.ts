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

  const updatePayload: Record<string, unknown> = {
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

export type WorkConfidenceStatus = 'CONFIRMED_AUTO' | 'PENDING_CONFIRMATION' | 'REJECTED_HOMONYM';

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
  confidenceStatus?: WorkConfidenceStatus;
  originalAuthorsSummary?: string | null;
  curationDecision?: 'CONFIRMED' | 'EXCLUDED' | 'PENDING_EXCLUSION' | null;
  convertedToPublished?: boolean;
}

export function normalizeTextPlain(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/([a-z])['’`´]([a-z])/g, '$1$2')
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
  const rawLower = String(raw).toLowerCase();
  const n = normalizeTextPlain(raw);
  if (
    rawLower.includes('grid.441873.d') ||
    rawLower.includes('grid.1081854.31') ||
    n.includes('grid 441873 d') ||
    n.includes('grid 1081854 31') ||
    n.includes('02njbw696')
  ) {
    return true;
  }
  if (
    n.includes('venezuela') ||
    n.includes('caracas') ||
    n.includes('sartenejas') ||
    n.includes('60026438')
  ) {
    // Exclude Universidad Simón Bolívar (Venezuela, AF-ID 60026438) unless Colombia/Barranquilla/Cúcuta is also explicitly present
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

const NAME_PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'da', 'do', 'dos', 'van', 'von', 'san']);

function extractResearcherTokens(fullName: string, legalName?: string | null): {
  firstTokens: string[];
  lastTokens: string[];
} {
  const clean = normalizeTextPlain(fullName)
    .split(' ')
    .filter((w) => w.length >= 2 && !NAME_PARTICLES.has(w));
  if (legalName) {
    const leg = normalizeTextPlain(legalName)
      .split(' ')
      .filter((w) => w.length >= 2 && !NAME_PARTICLES.has(w));
    if (leg.length >= 3) {
      // Detect if legal_name was stored in "NOMBRE APELLIDO" order instead of standard "APELLIDO1 APELLIDO2 NOMBRE..."
      const sameOrderAsFullName =
        clean.length >= 3 &&
        leg[0] === clean[0] &&
        leg[leg.length - 1] === clean[clean.length - 1] &&
        leg[0] !== leg[leg.length - 1];
      if (sameOrderAsFullName) {
        return {
          firstTokens: leg.slice(0, leg.length - 2),
          lastTokens: leg.slice(-2),
        };
      }
      return {
        lastTokens: leg.slice(0, 2),
        firstTokens: leg.slice(2),
      };
    }
  }
  if (clean.length >= 4) {
    return {
      firstTokens: clean.slice(0, clean.length - 2),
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

function phoneticSpanishKey(word: string): string {
  return word
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/ch/g, 'c')
    .replace(/jh/g, 'j')
    .replace(/^h+/, '')
    .replace(/([bcdfgjklmnprstvz])h/g, '$1')
    .replace(/k/g, 'c')
    .replace(/qu/g, 'c')
    .replace(/z/g, 's')
    .replace(/v/g, 'b')
    .replace(/y/g, 'i')
    .replace(/(.)\1+/g, '$1');
}

function hasSpanishGenderFlip(a: string, b: string): boolean {
  const endA = a[a.length - 1];
  const endB = b[b.length - 1];
  if (endA === endB) return false;
  // Block masculine/feminine flips like fernando/fernanda, camilo/camila, mario/maria, andres/andrea, daniel/daniela, manuel/manuela
  if ((endA === 'o' && endB === 'a') || (endA === 'a' && endB === 'o')) return true;
  if ((endA === 's' && endB === 'a') || (endA === 'a' && endB === 's')) return true;
  if (a.length + 1 === b.length && endB === 'a' && b.startsWith(a)) return true;
  if (b.length + 1 === a.length && endA === 'a' && a.startsWith(b)) return true;
  return false;
}

function areTokensOrthographicallyClose(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length < 4 || b.length < 4) return false;
  if (hasSpanishGenderFlip(a, b)) return false;
  if (phoneticSpanishKey(a) === phoneticSpanishKey(b)) return true;
  if (a.length >= 7 && b.length >= 7 && Math.abs(a.length - b.length) <= 1) {
    // Levenshtein distance <= 1 check for long surnames/names (>=7 chars) without gender flip
    let diffs = 0;
    let i = 0;
    let j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) {
        i++;
        j++;
      } else {
        diffs++;
        if (diffs > 1) return false;
        if (a.length > b.length) i++;
        else if (b.length > a.length) j++;
        else {
          i++;
          j++;
        }
      }
    }
    if (i < a.length || j < b.length) diffs++;
    return diffs <= 1;
  }
  return false;
}

function listIncludesTokenClose(list: string[], target?: string): boolean {
  if (!target) return false;
  return list.some((item) => areTokensOrthographicallyClose(item, target));
}

function areInitialsCompatibleWithUnusedTokens(initials: string[], unusedResearcherTokens: string[]): boolean {
  if (initials.length === 0) return true;
  const pool = unusedResearcherTokens.map((t) => ({
    raw: t[0],
    phonetic: phoneticSpanishKey(t)[0] || t[0],
    used: false,
  }));
  for (const init of initials) {
    const pInit = phoneticSpanishKey(init)[0] || init;
    const match = pool.find((item) => !item.used && (item.raw === init || item.phonetic === pInit));
    if (!match) return false;
    match.used = true;
  }
  return true;
}

export function doesAuthorNameMatchResearcher(
  candidateName: string,
  researcherName: string,
  legalName?: string | null,
  options?: { requireFullGivenName?: boolean }
): boolean {
  const candNorm = normalizeTextPlain(candidateName);
  if (!candNorm) return false;
  const { firstTokens, lastTokens } = extractResearcherTokens(researcherName, legalName);
  const primaryLast = lastTokens[0];
  const secondLast = lastTokens[1];
  const firstMain = firstTokens[0];
  const candParts = candNorm.split(' ').filter(Boolean);
  const requireFullGiven = Boolean(options?.requireFullGivenName);

  const allResTokens = [...firstTokens, ...lastTokens].filter((t) => t && t.length >= 2);
  const particles = NAME_PARTICLES;
  const secondGiven = firstTokens[1];
  // Allow 2nd given name (e.g. "Yaneth" in "Aliz Yaneth", "Dayana" in "Edith Dayana") EXCEPT gender-ambiguous "José María" -> "María"
  const canUseSecondGivenStandalone = Boolean(
    secondGiven &&
      secondGiven.length >= 4 &&
      !(firstMain === 'jose' && secondGiven === 'maria') &&
      !(firstMain === 'maria' && secondGiven === 'jose')
  );

  // Fast-path: both Hispanic surnames AND primary (or valid 2nd) given name match
  // Also tolerates an unrecorded middle given name when researcher DB only has 1 given name (e.g. "José Consuegra Bolívar" -> "José Eusebio Consuegra Bolívar")
  if (
    primaryLast &&
    secondLast &&
    firstMain &&
    listIncludesTokenClose(candParts, primaryLast) &&
    listIncludesTokenClose(candParts, secondLast) &&
    (listIncludesTokenClose(candParts, firstMain) ||
      (canUseSecondGivenStandalone && listIncludesTokenClose(candParts, secondGiven)))
  ) {
    const foreignWords = candParts.filter(
      (p) => p.length >= 3 && !particles.has(p) && !listIncludesTokenClose(allResTokens, p)
    );
    if (foreignWords.length === 0) return true;
    if (
      firstTokens.length === 1 &&
      foreignWords.length === 1 &&
      listIncludesTokenClose(candParts, firstMain) &&
      candParts.indexOf(foreignWords[0]) > 0
    ) {
      return true;
    }
  }

  // Anti-homonym Guard #1: If candidate contains ANY full word (>= 3 chars) not belonging to this researcher's given names or surnames
  // (e.g. "Tirado Romero G.I." or "Galofre-Romero E.I." or "Iván Romero Pérez" vs "Ivon Catherine Romero Pérez"), reject immediately!
  for (const part of candParts) {
    if (part.length >= 3 && !particles.has(part) && !listIncludesTokenClose(allResTokens, part)) {
      return false;
    }
  }

  // Extract 1-letter initials in order of appearance (and split 2-letter non-particle initials like "ng" or "ll" if not a real token)
  const singleInitials: string[] = [];
  for (const p of candParts) {
    if (p.length === 1) {
      singleInitials.push(p);
    } else if (p.length === 2 && !particles.has(p) && !listIncludesTokenClose(allResTokens, p)) {
      singleInitials.push(p[0], p[1]);
    }
  }

  // Compute researcher tokens NOT already spelled out as full words (>=3 chars) in candParts
  const unusedResTokens = allResTokens.filter(
    (t) => !candParts.some((cp) => cp.length >= 3 && areTokensOrthographicallyClose(cp, t))
  );
  if (!areInitialsCompatibleWithUnusedTokens(singleInitials, unusedResTokens)) {
    return false;
  }

  const hasFullFirstMain = Boolean(
    (firstMain && listIncludesTokenClose(candParts, firstMain)) ||
      (canUseSecondGivenStandalone && listIncludesTokenClose(candParts, secondGiven))
  );

  if (primaryLast && listIncludesTokenClose(candParts, primaryLast)) {
    // Both surnames explicitly present
    if (secondLast && listIncludesTokenClose(candParts, secondLast)) {
      if (!firstMain) return !requireFullGiven;
      if (hasFullFirstMain) return true;
      if (requireFullGiven) return false;
      return singleInitials.length > 0 && (singleInitials[0] === firstMain[0] || phoneticSpanishKey(singleInitials[0]) === phoneticSpanishKey(firstMain[0]));
    }
    // Only primary surname present: ALWAYS require FULL primary given name match (never match "Romero I." or "García L.L." alone!)
    if (hasFullFirstMain) {
      // If researcher has two surnames and requireFullGiven is true, require either second surname, second surname initial, or second given name to avoid ultra-common "Luis García" collisions
      if (requireFullGiven && secondLast) {
        const hasSecondGiven = Boolean(firstTokens[1] && listIncludesTokenClose(candParts, firstTokens[1]));
        const hasSecondSurnameInit = singleInitials.includes(secondLast[0]);
        const primaryLastRare = primaryLast.length >= 7 && !['martinez', 'gonzalez', 'rodriguez', 'hernandez', 'fernandez', 'villamizar', 'castillo', 'guerrero', 'sarmiento'].includes(primaryLast);
        return hasSecondGiven || hasSecondSurnameInit || primaryLastRare;
      }
      return true;
    }
    if (!secondLast && firstMain && !requireFullGiven && singleInitials.length > 0 && singleInitials[0] === firstMain[0]) {
      return true;
    }
    return false;
  }

  // Anglo-American parser fallback: second Hispanic surname used as sole surname (e.g. "Nataly Galan Freyle" -> "Freyle, N.G." / "NG Freyle" / "Nataly G. Freyle")
  if (secondLast && secondLast.length >= 4 && listIncludesTokenClose(candParts, secondLast) && firstMain) {
    // Must ALWAYS carry at least evidence of primaryLast (either full primaryLast or its initial) so "Alexander Gómez" never matches "Alexander Ruz Gómez"!
    const hasPrimaryLastEvidence =
      !primaryLast ||
      listIncludesTokenClose(candParts, primaryLast) ||
      singleInitials.includes(primaryLast[0]);

    if (!hasPrimaryLastEvidence) return false;

    if (hasFullFirstMain) {
      return true;
    }
    if (requireFullGiven) return false;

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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ExternalApiRecord = Record<string, any>;

async function fetchJsonSafe(url: string, timeoutMs = 8000): Promise<ExternalApiRecord | null> {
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

export interface OriginalAuthorRecord {
  name: string;
  orcid: string | null;
  institutions: string[];
  source: 'ojs_meta' | 'dspace_meta' | 'crossref' | 'datacite';
}

export interface CachedOriginalMetadata {
  lookupKey: string;
  doi: string | null;
  resolvedUrl: string | null;
  isOjsOrDspace: boolean;
  title: string | null;
  journalOrPublisher: string | null;
  issnOrIsbn: string | null;
  pubYear: number | null;
  authors: OriginalAuthorRecord[];
}

const DOI_CACHE_TTL_MS = 60 * 24 * 60 * 60 * 1000; // 60 días

function decodeHtmlEntitiesBasic(str: string): string {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .trim();
}

function normalizeInvertedCreatorName(raw: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  // DSpace Bonga / Dublin Core often stores "Apellido1 Apellido2, Nombre1 Nombre2"
  if (clean.includes(',')) {
    const [lastPart, firstPart] = clean.split(',', 2).map((s) => s.trim());
    if (firstPart && lastPart) return `${firstPart} ${lastPart}`;
  }
  return clean;
}

/**
 * Ruta 3 — Cascada con Caché en PostgreSQL (`public.doi_original_metadata_cache`):
 * 1) Revisa caché en PostgreSQL (<5 ms).
 * 2) Consulta Crossref (`api.crossref.org/works/{DOI}`) y DataCite (`api.datacite.org/dois/{DOI}`).
 * 3) Si falta afiliación individual por autor (típico en OJS) o es un handle de Bonga (`hdl.handle.net`),
 *    sigue la URL pública y extrae las etiquetas `<meta name="citation_author*">` / `<meta name="DC.creator">`,
 *    deteniéndose de inmediato si existe cualquier bloqueo anti-bot.
 */
export async function getOrFetchOriginalMetadata(params: {
  admin: SupabaseClient;
  doi?: string | null;
  landingUrl?: string | null;
  forceRefresh?: boolean;
}): Promise<CachedOriginalMetadata | null> {
  const { admin, forceRefresh } = params;
  const cleanDoi = normalizeDoi(params.doi);
  const cleanUrl = params.landingUrl ? String(params.landingUrl).trim() : null;
  if (!cleanDoi && !cleanUrl) return null;

  const lookupKey = cleanDoi ? `doi:${cleanDoi}` : `url:${cleanUrl!.toLowerCase()}`;

  if (!forceRefresh) {
    try {
      const { data: cached } = await admin
        .from('doi_original_metadata_cache')
        .select('*')
        .eq('lookup_key', lookupKey)
        .maybeSingle();
      if (cached && cached.fetched_at) {
        const age = Date.now() - new Date(cached.fetched_at).getTime();
        const cachedAuthors = Array.isArray(cached.authors_json) ? cached.authors_json : [];
        if (age < DOI_CACHE_TTL_MS && cachedAuthors.length > 0) {
          return {
            lookupKey: cached.lookup_key,
            doi: cached.doi,
            resolvedUrl: cached.resolved_url,
            isOjsOrDspace: Boolean(cached.is_ojs_or_dspace),
            title: cached.title,
            journalOrPublisher: cached.journal_or_publisher,
            issnOrIsbn: cached.issn_or_isbn,
            pubYear: cached.pub_year,
            authors: cachedAuthors,
          };
        }
      }
    } catch {
      // Proceed to live fetch if cache read fails
    }
  }

  let title: string | null = null;
  let journalOrPublisher: string | null = null;
  let issnOrIsbn: string | null = null;
  let pubYear: number | null = null;
  let resolvedUrl: string | null = cleanUrl;
  let isOjsOrDspace = false;
  const registryAuthors: OriginalAuthorRecord[] = [];

  // Step 1: Crossref (and DataCite fallback) when DOI is available
  if (cleanDoi) {
    const crJson = await fetchJsonSafe(`https://api.crossref.org/works/${encodeURIComponent(cleanDoi)}`, 5000);
    const crMsg = crJson?.message;
    if (crMsg) {
      if (Array.isArray(crMsg.title) && crMsg.title[0]) title = String(crMsg.title[0]).trim();
      if (Array.isArray(crMsg['container-title']) && crMsg['container-title'][0]) {
        journalOrPublisher = String(crMsg['container-title'][0]).trim();
      }
      if (Array.isArray(crMsg.ISSN) && crMsg.ISSN[0]) issnOrIsbn = String(crMsg.ISSN[0]).trim();
      const yrParts =
        crMsg.published?.['date-parts']?.[0] ||
        crMsg['published-online']?.['date-parts']?.[0] ||
        crMsg.created?.['date-parts']?.[0];
      if (Array.isArray(yrParts) && yrParts[0]) pubYear = Number(yrParts[0]) || null;

      for (const au of crMsg.author || []) {
        const full = `${au.given || ''} ${au.family || ''}`.replace(/\s+/g, ' ').trim();
        if (!full) continue;
        const auOrcid = au.ORCID
          ? (String(au.ORCID).match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i)?.[0]?.toUpperCase() || null)
          : null;
        const affs = Array.isArray(au.affiliation)
          ? au.affiliation.map((x: { name?: string }) => String(x?.name || '').trim()).filter(Boolean)
          : [];
        registryAuthors.push({
          name: full,
          orcid: auOrcid,
          institutions: affs,
          source: 'crossref',
        });
      }
    } else {
      // DataCite fallback (Zenodo, Figshare, institutional repositories)
      const dcJson = await fetchJsonSafe(`https://api.datacite.org/dois/${encodeURIComponent(cleanDoi)}`, 4500);
      const attrs = dcJson?.data?.attributes;
      if (attrs) {
        if (Array.isArray(attrs.titles) && attrs.titles[0]?.title) title = String(attrs.titles[0].title).trim();
        if (attrs.publisher) journalOrPublisher = String(attrs.publisher).trim();
        if (attrs.publicationYear) pubYear = Number(attrs.publicationYear) || null;
        for (const cr of attrs.creators || []) {
          const full = cr.givenName && cr.familyName
            ? `${cr.givenName} ${cr.familyName}`.trim()
            : normalizeInvertedCreatorName(String(cr.name || ''));
          if (!full) continue;
          const orcidObj = (cr.nameIdentifiers || []).find((ni: { nameIdentifierScheme?: string; nameIdentifier?: string }) =>
            String(ni?.nameIdentifierScheme || '').toUpperCase().includes('ORCID')
          );
          const auOrcid = orcidObj?.nameIdentifier
            ? (String(orcidObj.nameIdentifier).match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i)?.[0]?.toUpperCase() || null)
            : null;
          const affs = Array.isArray(cr.affiliation)
            ? cr.affiliation.map((a: string | { name?: string }) => String(typeof a === 'string' ? a : a?.name || '').trim()).filter(Boolean)
            : [];
          registryAuthors.push({
            name: full,
            orcid: auOrcid,
            institutions: affs,
            source: 'datacite',
          });
        }
      }
    }
  }

  // Step 2: Follow DOI -> OJS or Bonga Handle -> DSpace when registry lacks per-author affiliations or has 0 authors
  const registryHasAffils = registryAuthors.length > 0 && registryAuthors.some((a) => a.institutions.length > 0);
  const targetLandingUrl = cleanUrl || (cleanDoi ? `https://doi.org/${encodeURIComponent(cleanDoi)}` : null);
  const pageAuthors: OriginalAuthorRecord[] = [];
  const dcFallbackCreators: string[] = [];

  if (targetLandingUrl && (!registryHasAffils || !cleanDoi)) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4800);
      const res = await fetch(targetLandingUrl, {
        headers: {
          Accept: 'text/html,application/xhtml+xml',
          'User-Agent': 'Mozilla/5.0 (compatible; PubManagerAcademicSync/2.0)',
        },
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('html') || ct.includes('xml')) {
          const html = (await res.text()).slice(0, 200_000);
          // Strict anti-CAPTCHA / anti-bot guard: never solve or bypass any gate
          if (!/cf-turnstile|g-recaptcha|hcaptcha|verify you are human|just a moment/i.test(html)) {
            resolvedUrl = res.url;
            isOjsOrDspace = /Open Journal Systems|DSpace|citation_author|DC\.creator|dcterms\.creator|\/article\/view\/|\/handle\//i.test(html);
            const isDspace = /DSpace|\/handle\/20\.500\./i.test(html);

            const metaTagRegex = /<meta\b([^>]+)>/gi;
            let m: RegExpExecArray | null;
            let currentAu: OriginalAuthorRecord | null = null;

            while ((m = metaTagRegex.exec(html)) !== null) {
              const attrs = m[1];
              const nameM = attrs.match(/\bname\s*=\s*["']([^"']+)["']/i);
              const contentM = attrs.match(/\bcontent\s*=\s*["']([^"']*)["']/i);
              if (!nameM || !contentM) continue;
              const key = nameM[1].trim().toLowerCase();
              const val = decodeHtmlEntitiesBasic(contentM[1]);
              if (!val) continue;

              if ((key === 'citation_title' || key === 'dc.title') && !title) title = val;
              else if ((key === 'citation_journal_title' || key === 'citation_publisher' || key === 'dc.publisher') && !journalOrPublisher) {
                journalOrPublisher = val;
              } else if ((key === 'citation_issn' || key === 'citation_isbn') && !issnOrIsbn) {
                issnOrIsbn = val;
              } else if ((key === 'citation_publication_date' || key === 'citation_date' || key === 'dc.date.issued') && !pubYear) {
                const ym = val.match(/\b(19\d{2}|20\d{2})\b/);
                if (ym) pubYear = Number(ym[1]);
              } else if (key === 'citation_author') {
                currentAu = {
                  name: normalizeInvertedCreatorName(val),
                  orcid: null,
                  institutions: [],
                  source: isDspace ? 'dspace_meta' : 'ojs_meta',
                };
                pageAuthors.push(currentAu);
              } else if (key === 'citation_author_institution' && currentAu) {
                currentAu.institutions.push(val);
              } else if (key === 'citation_author_orcid' && currentAu) {
                const om = val.match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i)?.[0]?.toUpperCase() || null;
                if (om) currentAu.orcid = om;
              } else if (key === 'dc.creator' || key === 'dc.creator.personalname' || key === 'dcterms.creator') {
                dcFallbackCreators.push(normalizeInvertedCreatorName(val));
              }
            }

            if (pageAuthors.length === 0 && dcFallbackCreators.length > 0) {
              for (const dcName of dcFallbackCreators) {
                pageAuthors.push({
                  name: dcName,
                  orcid: null,
                  institutions: isDspace ? ['Universidad Simón Bolívar (Repositorio Bonga)'] : [],
                  source: isDspace ? 'dspace_meta' : 'ojs_meta',
                });
              }
            }
          }
        }
      }
    } catch {
      // Non-blocking fallback to Crossref/Scopus
    }
  }

  // Merge pageAuthors (OJS/DSpace) + registryAuthors (Crossref/DataCite)
  let mergedAuthors: OriginalAuthorRecord[] = [];
  if (pageAuthors.length > 0) {
    mergedAuthors = pageAuthors.map((pa, idx) => {
      const reg = registryAuthors[idx];
      return {
        name: pa.name,
        orcid: pa.orcid || reg?.orcid || null,
        institutions: pa.institutions.length > 0 ? pa.institutions : reg?.institutions || [],
        source: pa.source,
      };
    });
  } else {
    mergedAuthors = registryAuthors;
  }

  if (mergedAuthors.length > 0) {
    try {
      await admin.from('doi_original_metadata_cache').upsert(
        {
          lookup_key: lookupKey,
          doi: cleanDoi,
          resolved_url: resolvedUrl,
          is_ojs_or_dspace: isOjsOrDspace,
          title,
          journal_or_publisher: journalOrPublisher,
          issn_or_isbn: issnOrIsbn,
          pub_year: pubYear,
          authors_json: mergedAuthors,
          fetched_at: new Date().toISOString(),
        },
        { onConflict: 'lookup_key' }
      );
    } catch {
      // Ignore cache write errors
    }
  }

  return {
    lookupKey,
    doi: cleanDoi,
    resolvedUrl,
    isOjsOrDspace,
    title,
    journalOrPublisher,
    issnOrIsbn,
    pubYear,
    authors: mergedAuthors,
  };
}

/**
 * Semáforo de 3 niveles (Ruta 3):
 * - 🟢 CONFIRMED_AUTO: coincide ORCID exacto O coincide Nombre + Apellidos completos (sin contradicción de ORCID)
 * - 🔴 REJECTED_HOMONYM: el OJS/Crossref reporta otro ORCID u otros nombres/apellidos incompatibles
 * - 🟡 PENDING_CONFIRMATION: metadato original incompleto/ambiguo (ej. solo iniciales o un solo apellido sin ORCID)
 */
export function evaluateAuthorTrafficLight(params: {
  authors: OriginalAuthorRecord[];
  researcherName: string;
  legalName?: string | null;
  researcherOrcid?: string | null;
  resolvedUrl?: string | null;
  doi?: string | null;
  hasTrustedScopusAnchor?: boolean;
}): {
  status: WorkConfidenceStatus;
  matchedAuthor: OriginalAuthorRecord | null;
  unisimonVerifiedForAuthor: boolean;
  unisimonVerifiedGlobal: boolean;
  authorsSummary: string;
  evidenceLabel: string;
} {
  const { authors, researcherName, legalName, researcherOrcid, resolvedUrl, doi, hasTrustedScopusAnchor } = params;
  const cleanResOrcid = researcherOrcid
    ? (String(researcherOrcid).match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i)?.[0]?.toUpperCase() || null)
    : null;

  const authorsSummary = authors.map((a) => a.name).join('; ');
  if (authors.length === 0) {
    return {
      status: 'CONFIRMED_AUTO',
      matchedAuthor: null,
      unisimonVerifiedForAuthor: false,
      unisimonVerifiedGlobal: false,
      authorsSummary: '',
      evidenceLabel: '',
    };
  }

  const { firstTokens, lastTokens } = extractResearcherTokens(researcherName, legalName);
  const primaryLast = lastTokens[0];
  const secondLast = lastTokens[1];
  const firstMain = firstTokens[0];
  const allowedTokens = new Set<string>([...firstTokens, ...lastTokens].filter((t) => t && t.length >= 2));
  const particles = new Set(['de', 'del', 'la', 'las', 'los', 'da', 'do', 'dos', 'van', 'von', 'san']);

  let unisimonVerifiedGlobal = false;
  for (const au of authors) {
    if (au.institutions.some((inst) => isUnisimonColombiaAffiliationText(inst))) {
      unisimonVerifiedGlobal = true;
    }
  }

  let confirmedMatch: OriginalAuthorRecord | null = null;
  let grayCandidate: OriginalAuthorRecord | null = null;

  for (const au of authors) {
    // 1. Exact ORCID match -> 100% CONFIRMED_AUTO
    if (cleanResOrcid && au.orcid && cleanResOrcid === au.orcid) {
      confirmedMatch = au;
      break;
    }

    // 2. If candidate has a DIFFERENT ORCID than the researcher -> definitely a different person!
    if (cleanResOrcid && au.orcid && cleanResOrcid !== au.orcid) {
      continue;
    }

    // 3. Full strict name match -> CONFIRMED_AUTO
    // Require full given name for CONFIRMED_AUTO unless already backed by a verified Scopus EID/AU-ID anchor
    if (
      doesAuthorNameMatchResearcher(au.name, researcherName, legalName, {
        requireFullGivenName: !hasTrustedScopusAnchor,
      })
    ) {
      // Extra guard: if this specific author explicitly reports non-empty institutions on a non-Scopus work and NONE is Unisimón (foreign homonym on a consortium paper!), skip!
      if (!hasTrustedScopusAnchor && au.institutions.length > 0 && !au.institutions.some((inst) => isUnisimonColombiaAffiliationText(inst))) {
        continue;
      }
      confirmedMatch = au;
      break;
    }

    // 4. Check if this author entry is an incomplete/ambiguous legacy string (e.g. "I. Romero" or "Romero Pérez" without first name)
    const parts = normalizeTextPlain(au.name).split(' ').filter(Boolean);
    const allowedArr = Array.from(allowedTokens);
    const hasIncompatibleWord = parts.some((p) => p.length >= 3 && !particles.has(p) && !listIncludesTokenClose(allowedArr, p));
    if (!hasIncompatibleWord) {
      const sharesAnySurname =
        (primaryLast && listIncludesTokenClose(parts, primaryLast)) ||
        (secondLast && secondLast.length >= 4 && listIncludesTokenClose(parts, secondLast));
      const inits = parts.filter((p) => p.length === 1);
      const firstInitOk = !firstMain || listIncludesTokenClose(parts, firstMain) || (inits.length > 0 && inits[0] === firstMain[0]);
      if (sharesAnySurname && firstInitOk) {
        grayCandidate = au;
      }
    }
  }

  let hostShort = '';
  if (resolvedUrl) {
    try {
      hostShort = new URL(resolvedUrl).hostname.replace(/^www\./, '');
    } catch {}
  }

  if (confirmedMatch) {
    const usbForAu = confirmedMatch.institutions.some((inst) => isUnisimonColombiaAffiliationText(inst));
    // Important: if this specific author reported explicit non-empty institutions on OJS/Crossref and NONE of them is Unisimón
    // (while a coauthor had Unisimón), we still know who the author is, and track `usbForAu` accurately!
    const srcTag =
      confirmedMatch.source === 'ojs_meta'
        ? `OJS (${hostShort || 'Revista'})`
        : confirmedMatch.source === 'dspace_meta'
          ? `Repositorio Bonga`
          : `DOI Crossref (${doi || ''})`;
    const evidenceLabel = `${srcTag}: ${confirmedMatch.name}${confirmedMatch.institutions[0] ? ` — ${confirmedMatch.institutions[0]}` : ''}`;
    return {
      status: 'CONFIRMED_AUTO',
      matchedAuthor: confirmedMatch,
      unisimonVerifiedForAuthor: usbForAu,
      unisimonVerifiedGlobal,
      authorsSummary,
      evidenceLabel,
    };
  }

  if (grayCandidate) {
    return {
      status: 'PENDING_CONFIRMATION',
      matchedAuthor: grayCandidate,
      unisimonVerifiedForAuthor: grayCandidate.institutions.some((inst) => isUnisimonColombiaAffiliationText(inst)),
      unisimonVerifiedGlobal,
      authorsSummary,
      evidenceLabel: `Metadato parcial en ${hostShort || doi || 'publicación'}: "${grayCandidate.name}" — requiere confirmación del docente`,
    };
  }

  return {
    status: 'REJECTED_HOMONYM',
    matchedAuthor: null,
    unisimonVerifiedForAuthor: false,
    unisimonVerifiedGlobal,
    authorsSummary,
    evidenceLabel: '',
  };
}

interface OpenAlexInstitutionRaw {
  id?: string;
  ror?: string;
  country_code?: string;
  display_name?: string;
}

function checkOpenAlexWorkForResearcher(
  work: ExternalApiRecord,
  researcherName: string,
  legalName?: string | null,
  knownOpenAlexIds?: Set<string>,
  cleanOrcid?: string | null
): { verified: boolean; evidence: string } {
  const authorships = Array.isArray(work?.authorships) ? work.authorships : [];
  let globalUsbEvidence = '';

  for (const au of authorships) {
    const insts = Array.isArray(au?.institutions) ? au.institutions : [];
    for (const inst of insts) {
      const idStr = String(inst?.id || '');
      const rorStr = String(inst?.ror || '');
      if (idStr.endsWith(UNISIMON_OPENALEX_INST_ID) || rorStr === UNISIMON_ROR) {
        globalUsbEvidence = 'OpenAlex ROR Oficial Universidad Simón Bolívar (Colombia)';
      } else if (!globalUsbEvidence && inst?.country_code === 'CO' && isUnisimonColombiaAffiliationText(inst?.display_name)) {
        globalUsbEvidence = `Filiación OpenAlex: ${inst.display_name}`;
      }
    }
    const rawAffs = Array.isArray(au?.raw_affiliation_strings) ? au.raw_affiliation_strings : [];
    for (const ra of rawAffs) {
      if (!globalUsbEvidence && isUnisimonColombiaAffiliationText(ra)) {
        globalUsbEvidence = `Filiación declarada en manuscrito: "${String(ra).slice(0, 95)}"`;
      }
    }
  }

  if (!globalUsbEvidence) return { verified: false, evidence: '' };

  // Verify the SPECIFIC authorship belonging to this researcher!
  for (const au of authorships) {
    const auShortId = String(au?.author?.id || '').split('/').pop() || '';
    const auOrcid = String(au?.author?.orcid || '');
    const dispName = String(au?.author?.display_name || au?.raw_author_name || '').trim();

    const sameOrcid = Boolean(cleanOrcid && auOrcid && auOrcid.toUpperCase().includes(cleanOrcid.toUpperCase()));
    if (cleanOrcid && auOrcid && !sameOrcid) {
      continue;
    }

    const matchesByName = doesAuthorNameMatchResearcher(dispName, researcherName, legalName);
    const matchesByKnownId = Boolean(knownOpenAlexIds && auShortId && knownOpenAlexIds.has(auShortId));

    // Even if OpenAlex grouped a paper into a knownOpenAlexId, its display_name on THIS paper must not contradict the researcher!
    if (!sameOrcid && !matchesByName) {
      continue;
    }
    if (!sameOrcid && !matchesByKnownId && !doesAuthorNameMatchResearcher(dispName, researcherName, legalName, { requireFullGivenName: true })) {
      const insts = Array.isArray(au?.institutions) ? au.institutions : [];
      const rawAffs = Array.isArray(au?.raw_affiliation_strings) ? au.raw_affiliation_strings : [];
      const directUsb =
        insts.some(
          (inst: OpenAlexInstitutionRaw) =>
            String(inst?.id || '').endsWith(UNISIMON_OPENALEX_INST_ID) ||
            String(inst?.ror || '') === UNISIMON_ROR ||
            (inst?.country_code === 'CO' && isUnisimonColombiaAffiliationText(inst?.display_name))
        ) || rawAffs.some((ra: string) => isUnisimonColombiaAffiliationText(ra));
      if (!directUsb) continue;
    }

    const insts = Array.isArray(au?.institutions) ? au.institutions : [];
    const rawAffs = Array.isArray(au?.raw_affiliation_strings) ? au.raw_affiliation_strings : [];
    const hasAnyExplicitAffiliation = insts.length > 0 || rawAffs.length > 0;
    const authorHasUsb =
      insts.some(
        (inst: OpenAlexInstitutionRaw) =>
          String(inst?.id || '').endsWith(UNISIMON_OPENALEX_INST_ID) ||
          String(inst?.ror || '') === UNISIMON_ROR ||
          (inst?.country_code === 'CO' && isUnisimonColombiaAffiliationText(inst?.display_name))
      ) || rawAffs.some((ra: string) => isUnisimonColombiaAffiliationText(ra));

    if (authorHasUsb) {
      return { verified: true, evidence: globalUsbEvidence };
    }
    if (!hasAnyExplicitAffiliation && (sameOrcid || matchesByName)) {
      return { verified: true, evidence: globalUsbEvidence };
    }
  }

  return { verified: false, evidence: '' };
}

/**
 * Sincroniza todas las fuentes científicas de un docente (Scopus Multi-AU-ID, ORCID, OpenAlex y Google Scholar),
 * conservando ESTRICTAMENTE las publicaciones con filiación verificada Universidad Simón Bolívar (Colombia),
 * descubriendo automáticamente nuevos Scopus Author IDs por cruce de DOI y separando Scopus, Preprints y No-Scopus.
 */
export function extractScopusAuthorIds(inputs: unknown, maxItems = 12): string[] {
  const rawChunks: string[] = [];
  if (Array.isArray(inputs)) {
    for (const item of inputs) {
      if (Array.isArray(item)) {
        for (const sub of item) {
          if (sub !== null && sub !== undefined) rawChunks.push(String(sub));
        }
      } else if (item !== null && item !== undefined) {
        rawChunks.push(String(item));
      }
    }
  } else if (inputs !== null && inputs !== undefined) {
    rawChunks.push(String(inputs));
  }

  const seen = new Set<string>();
  const out: string[] = [];

  for (const chunk of rawChunks) {
    if (!chunk) continue;
    const urlParamMatches = chunk.matchAll(/authorId\s*=\s*(\d{6,14})/gi);
    for (const m of urlParamMatches) {
      const id = m[1];
      if (id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
        if (out.length >= maxItems) return out;
      }
    }

    const withoutUrls = chunk.replace(/https?:\/\/\S+/gi, ' ');
    const digitMatches = withoutUrls.matchAll(/\b(\d{6,14})\b/g);
    for (const m of digitMatches) {
      const id = m[1];
      if (id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
        if (out.length >= maxItems) return out;
      }
    }
  }

  return out;
}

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
    extractScopusAuthorIds([
      docente.scopus_author_id,
      ...(Array.isArray(docente.scopus_author_ids) ? docente.scopus_author_ids : []),
    ])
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
      const candOrcid = String(cand?.orcid || '');
      const sameOrcid = Boolean(cleanOrcid && candOrcid && candOrcid.toUpperCase().includes(cleanOrcid.toUpperCase()));
      if (cleanOrcid && candOrcid && !sameOrcid) continue;
      if (
        !sameOrcid &&
        !doesAuthorNameMatchResearcher(cand.display_name || '', docente.name, docente.legal_name, {
          requireFullGivenName: true,
        })
      ) {
        continue;
      }

      const hasUsbAffil = (cand.affiliations || []).some(
        (af: { institution?: OpenAlexInstitutionRaw }) =>
          String(af?.institution?.id || '').endsWith(UNISIMON_OPENALEX_INST_ID) ||
          isUnisimonColombiaAffiliationText(af?.institution?.display_name)
      );
      if (hasUsbAffil || sameOrcid) {
        knownOpenAlexIds.add(shortId);
      }
    }
  }

  // 2. Harvest OpenAlex Works WITH Unisimón Affiliation (I4210132036)
  const openAlexWorksMap = new Map<string, ExternalApiRecord>();
  if (knownOpenAlexIds.size > 0) {
    const authorPipe = Array.from(knownOpenAlexIds).join('|');
    const oaUsb = await fetchJsonSafe(
      `https://api.openalex.org/works?filter=institutions.id:${UNISIMON_OPENALEX_INST_ID},authorships.author.id:${authorPipe}&per-page=100`
    );
    for (const w of oaUsb?.results || []) {
      if (
        w?.id &&
        checkOpenAlexWorkForResearcher(w, docente.name, docente.legal_name, knownOpenAlexIds, cleanOrcid).verified
      ) {
        openAlexWorksMap.set(w.id, w);
      }
    }

    // Also check preprints across all profiles of the author where raw_affiliation_strings has Unisimón
    const oaPreprints = await fetchJsonSafe(
      `https://api.openalex.org/works?filter=authorships.author.id:${authorPipe},type:preprint&per-page=50`
    );
    for (const w of oaPreprints?.results || []) {
      if (
        w?.id &&
        checkOpenAlexWorkForResearcher(w, docente.name, docente.legal_name, knownOpenAlexIds, cleanOrcid).verified
      ) {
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
        const authorMatches = (w?.authorships || []).some((au: { author?: { display_name?: string } }) =>
          doesAuthorNameMatchResearcher(au?.author?.display_name || '', docente.name, docente.legal_name)
        );
        const usbCheck = checkOpenAlexWorkForResearcher(
          w,
          docente.name,
          docente.legal_name,
          knownOpenAlexIds,
          cleanOrcid
        );
        if (authorMatches && usbCheck.verified && w?.id) {
          openAlexWorksMap.set(w.id, w);
          // Also capture any newly seen OpenAlex author ID ONLY on full given-name match
          for (const au of w.authorships || []) {
            if (
              doesAuthorNameMatchResearcher(au?.author?.display_name || '', docente.name, docente.legal_name, {
                requireFullGivenName: true,
              })
            ) {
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
        if (
          auid.length >= 6 &&
          doesAuthorNameMatchResearcher(fullPref, docente.name, docente.legal_name, { requireFullGivenName: true })
        ) {
          if (!knownScopusIds.has(auid)) {
            knownScopusIds.add(auid);
            newlyDiscoveredScopusIds.push(auid);
          }
        }
      }
    }
  }

  const scopusEntriesByEid = new Map<string, ExternalApiRecord>();

  const idClauses: string[] = [];
  for (const sid of knownScopusIds) idClauses.push(`AU-ID(${sid})`);
  if (cleanOrcid) idClauses.push(`ORCID(${cleanOrcid})`);

  if (idClauses.length > 0) {
    const scopusUsbQuery = `(${idClauses.join(' OR ')}) AND ${scopusAfClause}`;
    let start = 0;
    while (start < 350) {
      const res = await elsevierFetchJson(
        `https://api.elsevier.com/content/search/scopus?query=${encodeURIComponent(scopusUsbQuery)}&count=25&start=${start}&sort=-coverDate`
      );
      if (!res.ok) break;
      const sr = res.data?.['search-results'] || {};
      const total = parseInt(String(sr['opensearch:totalResults'] || '0'), 10) || 0;
      const entries = (Array.isArray(sr.entry) ? sr.entry : []).filter((e: ExternalApiRecord) => e && !e.error && e.eid);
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
    const entries = (res.data?.['search-results']?.entry || []).filter((e: ExternalApiRecord) => e && !e.error && e.eid);
    for (const e of entries) {
      // Inspect abstract/author metadata BEFORE accepting a DOI-bridge Scopus paper to block mega-consortium homonyms!
      const absRes = await elsevierFetchJson(
        `https://api.elsevier.com/content/abstract/eid/${encodeURIComponent(String(e.eid))}?view=FULL`
      );
      const resp = absRes.data?.['abstracts-retrieval-response'];
      const authors = resp?.authors?.author || [];
      const authorList = Array.isArray(authors) ? authors : authors ? [authors] : [];
      const rawAffs = resp?.affiliation || e.affiliation || [];
      const affList = Array.isArray(rawAffs) ? rawAffs : [rawAffs];

      const hasUsbInScopus = affList.some((af: ExternalApiRecord) => {
        const afid = String(af?.['@id'] || af?.afid || '');
        const afName = String(af?.affilname || af?.['affiliation-name'] || '');
        const afCountry = String(af?.['affiliation-country'] || '');
        return UNISIMON_SCOPUS_AFIDS.includes(afid) || isUnisimonColombiaAffiliationText(`${afName} ${afCountry}`);
      });

      let matchedOnPaper = false;
      for (const au of authorList) {
        const fullPref = `${au?.['ce:given-name'] || au?.['preferred-name']?.['given-name'] || ''} ${au?.['ce:surname'] || au?.['preferred-name']?.surname || ''}`.trim();
        const auid = String(au?.['@auid'] || '').replace(/\D/g, '');
        if (auid && knownScopusIds.has(auid)) {
          matchedOnPaper = true;
        } else if (doesAuthorNameMatchResearcher(fullPref, docente.name, docente.legal_name)) {
          matchedOnPaper = true;
          if (
            auid.length >= 6 &&
            hasUsbInScopus &&
            doesAuthorNameMatchResearcher(fullPref, docente.name, docente.legal_name, { requireFullGivenName: true })
          ) {
            if (!knownScopusIds.has(auid)) {
              knownScopusIds.add(auid);
              newlyDiscoveredScopusIds.push(auid);
            }
          }
        }
      }

      if (!matchedOnPaper && authorList.length === 0 && e['dc:creator']) {
        matchedOnPaper = doesAuthorNameMatchResearcher(String(e['dc:creator']), docente.name, docente.legal_name);
      }

      if (matchedOnPaper && hasUsbInScopus) {
        scopusEntriesByEid.set(String(e.eid), e);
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
  const localQuery = admin
    .from('scopus_institutional_publications')
    .select('eid, doi, title, journal_name, issn, e_issn, pub_year, subtype_description, cited_by_count, open_access, authors_summary, unisimon_author_ids');
  const { data: localScopusRows } =
    knownScopusIds.size > 0
      ? await localQuery.overlaps('unisimon_author_ids', Array.from(knownScopusIds)).limit(400)
      : await localQuery.ilike('authors_summary', `%${lastTokens[0] || docente.name}%`).limit(80);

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
  const candidateRows: Array<{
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
    confidence_status: WorkConfidenceStatus;
    original_authors_summary: string | null;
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

    candidateRows.push({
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
      confidence_status: 'CONFIRMED_AUTO',
      original_authors_summary: null,
    });
  }

  // Add OpenAlex Unisimón Preprints & Non-Scopus Works (skipping those already in Scopus unless it's a Preprint!)
  const seenWorkKeys = new Set(candidateRows.map((r) => r.work_key));

  for (const w of openAlexWorksMap.values()) {
    const doi = normalizeDoi(w.doi);
    const title = String(w.title || w.display_name || '').trim();
    if (!title) continue;
    if (/^(retraction note\b|retracted:)/i.test(title) || String(w.type || '').toLowerCase() === 'retraction') {
      continue;
    }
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

    const usbCheck = checkOpenAlexWorkForResearcher(
      w,
      docente.name,
      docente.legal_name,
      knownOpenAlexIds,
      cleanOrcid
    );
    if (!usbCheck.verified) continue;

    const oaShort = String(w.id || '').split('/').pop() || '';
    const workKey = doi ? `doi:${doi}` : `oa:${oaShort}`;
    if (seenWorkKeys.has(workKey)) continue;
    seenWorkKeys.add(workKey);

    candidateRows.push({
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
      confidence_status: 'CONFIRMED_AUTO',
      original_authors_summary: null,
    });
  }

  // 6. Ruta 3 — Cached Crossref + OJS Cascade & 3-Tier Traffic Light per DOI!
  const confirmedByProfessorKeys = new Set<string>();
  if (docId) {
    const { data: curRows } = await admin
      .from('researcher_production_curation')
      .select('item_key, decision')
      .eq('doc_id', docId)
      .eq('decision', 'CONFIRMED');
    for (const c of curRows || []) {
      if (c.item_key) confirmedByProfessorKeys.add(String(c.item_key));
    }
  }

  const finalRows: typeof candidateRows = [];
  const CONCURRENCY = 6;
  for (let i = 0; i < candidateRows.length; i += CONCURRENCY) {
    const chunk = candidateRows.slice(i, i + CONCURRENCY);
    const verifiedChunk = await Promise.all(
      chunk.map(async (row) => {
        if (!row.doi) return row;
        const origMeta = await getOrFetchOriginalMetadata({ admin, doi: row.doi });
        if (!origMeta || origMeta.authors.length === 0) {
          return { ...row, original_authors_summary: '' };
        }

        const verdict = evaluateAuthorTrafficLight({
          authors: origMeta.authors,
          researcherName: docente.name,
          legalName: docente.legal_name,
          researcherOrcid: cleanOrcid,
          resolvedUrl: origMeta.resolvedUrl,
          doi: row.doi,
          hasTrustedScopusAnchor: Boolean(row.eid),
        });

        const alreadyConfirmed = confirmedByProfessorKeys.has(row.work_key);

        // 🔴 REJECTED_HOMONYM -> discard automatically unless explicitly confirmed by the professor
        if (verdict.status === 'REJECTED_HOMONYM' && !alreadyConfirmed) {
          return null;
        }

        // 🟡 PENDING_CONFIRMATION or 🟢 CONFIRMED_AUTO
        return {
          ...row,
          confidence_status: alreadyConfirmed ? 'CONFIRMED_AUTO' : verdict.status,
          original_authors_summary: verdict.authorsSummary || '',
          affiliation_evidence: verdict.evidenceLabel
            ? `${verdict.evidenceLabel}${row.eid ? ` · Scopus AF-ID ${UNISIMON_SCOPUS_AFID}` : ''}`
            : row.affiliation_evidence,
        };
      })
    );
    for (const item of verifiedChunk) {
      if (item) finalRows.push(item);
    }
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
      .filter((row: { work_key: string; source_origin?: string | null }) => row.source_origin !== 'manual_doi_verified' && !validKeys.has(row.work_key))
      .map((row: { work_key: string }) => row.work_key);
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

  // Only confirmed works count toward Unisimón H-index / i10-index (YELLOW pending works wait for professor confirmation!)
  const unisimonScopusCites = finalRows
    .filter((r) => r.category === 'scopus_unisimon' && r.confidence_status === 'CONFIRMED_AUTO')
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
    orcid?: string | null;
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

  let scopusEntry: ExternalApiRecord | null = null;
  let scopusAbstractAuthors: ExternalApiRecord[] = [];
  let scopusAffils: ExternalApiRecord[] = [];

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
    const entries = (scopusSearch.data?.['search-results']?.entry || []).filter((e: ExternalApiRecord) => e && !e.error && e.eid);
    if (entries.length > 0) {
      const hit: ExternalApiRecord = entries[0];
      scopusEntry = hit;
      const absRes = await elsevierFetchJson(
        `https://api.elsevier.com/content/abstract/eid/${encodeURIComponent(String(hit.eid))}?view=FULL`
      );
      const resp = absRes.data?.['abstracts-retrieval-response'];
      const rawAuthors = resp?.authors?.author || [];
      scopusAbstractAuthors = Array.isArray(rawAuthors) ? rawAuthors : [rawAuthors];
      const rawAff = resp?.affiliation || hit.affiliation || [];
      scopusAffils = Array.isArray(rawAff) ? rawAff : [rawAff];
    }
  }

  // 2. Also query OpenAlex (for full raw affiliation strings, ROR check, Preprints & Non-Scopus)
  const oaWork = doiCandidate
    ? await fetchJsonSafe(`https://api.openalex.org/works/https://doi.org/${doiCandidate}`)
    : await fetchJsonSafe(`https://api.openalex.org/works?search=${encodeURIComponent(raw)}&per-page=3`).then((j) =>
        (j?.results || []).find(
          (w: ExternalApiRecord) =>
            normalizeTextPlain(w?.title) === normalizeTextPlain(raw) ||
            normalizeTextPlain(w?.title).includes(normalizeTextPlain(raw).slice(0, 40))
        ) || null
      );

  // 3. Ruta 3: Cached Crossref + OJS / Bonga cascade on DOI or direct URL
  const effectiveDoi = normalizeDoi(scopusEntry?.['prism:doi'] || oaWork?.doi || doiCandidate);
  const directOjsOrBongaUrl = /^https?:\/\//i.test(raw) && !effectiveDoi ? raw : null;
  const origMeta =
    effectiveDoi || directOjsOrBongaUrl
      ? await getOrFetchOriginalMetadata({
          admin,
          doi: effectiveDoi,
          landingUrl: directOjsOrBongaUrl,
        })
      : null;

  if (!scopusEntry && !oaWork && (!origMeta || origMeta.authors.length === 0)) {
    return {
      ok: false,
      verifiedUnisimon: false,
      authorMatched: false,
      message:
        'No encontramos esta publicación aún en OJS, Crossref, Scopus ni OpenAlex. Verifica que el DOI, enlace OJS o título exacto estén publicados.',
    };
  }

  // Verify Author Match + Discover Scopus AU-ID
  let authorMatched = false;
  let discoveredAuId: string | null = null;
  const detectedAffiliations = new Set<string>();
  let unisimonVerified = false;
  let affiliationEvidence = '';

  const ojsVerdict =
    origMeta && origMeta.authors.length > 0
      ? evaluateAuthorTrafficLight({
          authors: origMeta.authors,
          researcherName: docente.name,
          legalName: docente.legal_name,
          researcherOrcid: docente.orcid,
          resolvedUrl: origMeta.resolvedUrl,
          doi: effectiveDoi,
        })
      : null;

  if (origMeta) {
    for (const au of origMeta.authors) {
      for (const inst of au.institutions) {
        if (inst) detectedAffiliations.add(inst);
      }
    }
  }
  if (ojsVerdict) {
    if (ojsVerdict.status === 'CONFIRMED_AUTO' || ojsVerdict.status === 'PENDING_CONFIRMATION') {
      authorMatched = true;
    }
    if (ojsVerdict.unisimonVerifiedForAuthor || (authorMatched && ojsVerdict.unisimonVerifiedGlobal)) {
      unisimonVerified = true;
      affiliationEvidence = ojsVerdict.evidenceLabel;
    }
  }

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
    const cleanResOrcid = docente.orcid
      ? (String(docente.orcid).match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i)?.[0] || null)
      : null;
    const oaUsb = checkOpenAlexWorkForResearcher(oaWork, docente.name, docente.legal_name, undefined, cleanResOrcid);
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

  if (ojsVerdict && ojsVerdict.status === 'REJECTED_HOMONYM') {
    return {
      ok: false,
      verifiedUnisimon: unisimonVerified,
      authorMatched: false,
      detectedAffiliations: Array.from(detectedAffiliations).slice(0, 5),
      message: `En la publicación original (OJS / Crossref) los autores registrados son: ${ojsVerdict.authorsSummary}. Tu nombre (${docente.name}) no corresponde a ninguno de ellos (homónimo descartado).`,
    };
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
  const doi = normalizeDoi(scopusEntry?.['prism:doi'] || oaWork?.doi || origMeta?.doi || doiCandidate);
  const title = String(scopusEntry?.['dc:title'] || oaWork?.title || origMeta?.title || raw).trim();
  const venue = String(
    scopusEntry?.['prism:publicationName'] ||
      oaWork?.primary_location?.source?.display_name ||
      origMeta?.journalOrPublisher ||
      'Publicación Científica'
  );
  const subtype = String(scopusEntry?.subtypeDescription || oaWork?.type || 'Article');
  const isPre = isPreprintWork(subtype, venue, doi);
  const category: VerifiedWorkCategory = isPre
    ? 'preprint_unisimon'
    : eid
      ? 'scopus_unisimon'
      : 'non_scopus_unisimon';
  const workKey =
    eid ||
    (doi
      ? `doi:${doi}`
      : oaWork?.id
        ? `oa:${String(oaWork.id).split('/').pop()}`
        : `url:${(origMeta?.resolvedUrl || raw).toLowerCase().slice(0, 120)}`);
  const yr = scopusEntry?.['prism:coverDate']
    ? parseInt(String(scopusEntry['prism:coverDate']).slice(0, 4), 10) || new Date().getFullYear()
    : Number(oaWork?.publication_year || origMeta?.pubYear || new Date().getFullYear());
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
      : String(origMeta?.resolvedUrl || oaWork?.id || '');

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
      issn: scopusEntry?.['prism:eIssn'] || scopusEntry?.['prism:issn'] || oaWork?.primary_location?.source?.issn_l || origMeta?.issnOrIsbn || null,
      pub_year: yr,
      subtype: isPre ? 'Preprint' : subtype,
      cited_by_count: cites,
      open_access: oa,
      unisimon_affiliation_verified: true,
      affiliation_evidence: affiliationEvidence,
      discovered_scopus_auid: discoveredAuId,
      source_origin: 'manual_doi_verified',
      external_url: externalUrl,
      confidence_status: 'CONFIRMED_AUTO',
      original_authors_summary: ojsVerdict?.authorsSummary || null,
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
      confidenceStatus: 'CONFIRMED_AUTO',
      originalAuthorsSummary: ojsVerdict?.authorsSummary || null,
      curationDecision: 'CONFIRMED',
    },
  };
}

/**
 * Recalcula `h_index_unisimon`, `i10_index_unisimon`, `unisimon_docs_total` y `unisimon_citations_total`
 * en `public.researchers` usando únicamente obras confirmadas (`CONFIRMED_AUTO` o confirmadas por el docente)
 * y no excluidas.
 */
export async function recomputeResearcherUnisimonMetricsFromDb(params: {
  admin: SupabaseClient;
  researcherId: string;
  docId: string;
}): Promise<{ hIndexUnisimon: number; i10IndexUnisimon: number; docsTotal: number; citationsTotal: number }> {
  const { admin, researcherId, docId } = params;
  const [{ data: works }, { data: curations }] = await Promise.all([
    admin
      .from('researcher_verified_works')
      .select('work_key, category, cited_by_count, confidence_status')
      .eq('doc_id', docId)
      .eq('category', 'scopus_unisimon'),
    admin
      .from('researcher_production_curation')
      .select('item_kind, item_key, decision')
      .eq('doc_id', docId),
  ]);

  const curMap = new Map<string, string>();
  for (const c of curations || []) {
    curMap.set(`${c.item_kind}:${c.item_key}`, c.decision);
  }

  const confirmedCites = (works || [])
    .filter((w: { work_key: string; confidence_status?: string | null }) => {
      const dec = curMap.get(`scopus:${w.work_key}`);
      if (dec === 'EXCLUDED') return false;
      if (w.confidence_status === 'PENDING_CONFIRMATION' && dec !== 'CONFIRMED') return false;
      return true;
    })
    .map((w: { cited_by_count?: number | null }) => Number(w.cited_by_count || 0));

  const { hIndex, i10Index } = computeBibliometricIndices(confirmedCites);
  const citationsTotal = confirmedCites.reduce((s, c) => s + c, 0);

  if (researcherId) {
    await admin
      .from('researchers')
      .update({
        h_index_unisimon: hIndex,
        i10_index_unisimon: i10Index,
        unisimon_docs_total: confirmedCites.length,
        unisimon_citations_total: citationsTotal,
        author_metrics_synced_at: new Date().toISOString(),
      })
      .eq('id', researcherId);
  }

  return {
    hIndexUnisimon: hIndex,
    i10IndexUnisimon: i10Index,
    docsTotal: confirmedCites.length,
    citationsTotal,
  };
}

/**
 * Audita las publicaciones ya registradas de un docente contra la publicación original (Crossref -> DataCite -> OJS / Bonga `<meta>`),
 * poblando `public.doi_original_metadata_cache`, eliminando homónimos (`REJECTED_HOMONYM`), marcando casos grises
 * (`PENDING_CONFIRMATION`) y enriqueciendo libros con enlace Bonga (`books_snapshot`).
 */
export async function auditExistingResearcherWorksViaDoiOjs(params: {
  admin: SupabaseClient;
  docente: {
    id: string;
    doc_id: string;
    name: string;
    legal_name?: string | null;
    orcid?: string | null;
    books_snapshot?: { items?: ExternalApiRecord[]; [key: string]: unknown } | null;
  };
  forceRefresh?: boolean;
}): Promise<{
  checkedCount: number;
  confirmedCount: number;
  pendingCount: number;
  rejectedHomonymsCount: number;
  bongaBooksChecked: number;
}> {
  const { admin, docente, forceRefresh } = params;
  const docId = String(docente.doc_id || '').trim();
  if (!docId) {
    return { checkedCount: 0, confirmedCount: 0, pendingCount: 0, rejectedHomonymsCount: 0, bongaBooksChecked: 0 };
  }

  const [{ data: rows }, { data: curRows }] = await Promise.all([
    admin.from('researcher_verified_works').select('*').eq('doc_id', docId),
    admin
      .from('researcher_production_curation')
      .select('item_key, decision')
      .eq('doc_id', docId)
      .eq('decision', 'CONFIRMED'),
  ]);

  const confirmedKeys = new Set<string>((curRows || []).map((c: { item_key?: string | null }) => String(c.item_key)));

  const targetRows = (rows || []).filter((r: ExternalApiRecord) => {
    if (!r.doi && !/^https?:\/\//i.test(r.external_url || '')) return false;
    if (forceRefresh) return true;
    return r.original_authors_summary === null || r.original_authors_summary === undefined;
  });

  let confirmedCount = 0;
  let pendingCount = 0;
  let rejectedHomonymsCount = 0;
  const keysToDelete: string[] = [];

  const CONCURRENCY = 6;
  for (let i = 0; i < targetRows.length; i += CONCURRENCY) {
    const chunk = targetRows.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async (row: ExternalApiRecord) => {
        const cleanDoi = normalizeDoi(row.doi);
        const directUrl = !cleanDoi && /^https?:\/\//i.test(row.external_url || '') && !String(row.external_url).includes('scopus.com')
          ? String(row.external_url)
          : null;
        if (!cleanDoi && !directUrl) return;

        const origMeta = await getOrFetchOriginalMetadata({
          admin,
          doi: cleanDoi,
          landingUrl: directUrl,
          forceRefresh,
        });

        if (!origMeta || origMeta.authors.length === 0) {
          await admin
            .from('researcher_verified_works')
            .update({ original_authors_summary: '' })
            .eq('id', row.id);
          return;
        }

        const verdict = evaluateAuthorTrafficLight({
          authors: origMeta.authors,
          researcherName: docente.name,
          legalName: docente.legal_name,
          researcherOrcid: docente.orcid,
          resolvedUrl: origMeta.resolvedUrl,
          doi: cleanDoi,
          hasTrustedScopusAnchor: Boolean(row.eid),
        });

        const alreadyConfirmed = confirmedKeys.has(row.work_key) || row.source_origin === 'manual_doi_verified';

        if (verdict.status === 'REJECTED_HOMONYM' && !alreadyConfirmed) {
          keysToDelete.push(row.work_key);
          rejectedHomonymsCount++;
          return;
        }

        const effectiveStatus: WorkConfidenceStatus = alreadyConfirmed ? 'CONFIRMED_AUTO' : verdict.status;
        if (effectiveStatus === 'CONFIRMED_AUTO') confirmedCount++;
        else if (effectiveStatus === 'PENDING_CONFIRMATION') pendingCount++;

        const updatedEvidence = verdict.evidenceLabel
          ? `${verdict.evidenceLabel}${row.eid ? ` · Scopus AF-ID ${UNISIMON_SCOPUS_AFID}` : ''}`
          : row.affiliation_evidence;

        await admin
          .from('researcher_verified_works')
          .update({
            confidence_status: effectiveStatus,
            original_authors_summary: verdict.authorsSummary || '',
            affiliation_evidence: updatedEvidence,
            updated_at: new Date().toISOString(),
          })
          .eq('id', row.id);
      })
    );
  }

  if (keysToDelete.length > 0) {
    await admin
      .from('researcher_verified_works')
      .delete()
      .eq('doc_id', docId)
      .in('work_key', keysToDelete);
  }

  // Enrich Bonga books in `books_snapshot` (non-destructive for collective volumes where DSpace lists compiler)
  let bongaBooksChecked = 0;
  if (docente.books_snapshot?.items && Array.isArray(docente.books_snapshot.items)) {
    let snapshotMutated = false;
    const enrichedItems = await Promise.all(
      docente.books_snapshot.items.map(async (b: ExternalApiRecord) => {
        const bUrl = String(b?.bongaUrl || '').trim();
        if (!bUrl || !/^https?:\/\//i.test(bUrl)) return b;
        if (!forceRefresh && b.bongaAuthorsSummary !== undefined) return b;
        bongaBooksChecked++;
        const meta = await getOrFetchOriginalMetadata({
          admin,
          landingUrl: bUrl,
          forceRefresh,
        });
        if (!meta || meta.authors.length === 0) {
          snapshotMutated = true;
          return { ...b, bongaAuthorsSummary: '' };
        }
        const v = evaluateAuthorTrafficLight({
          authors: meta.authors,
          researcherName: docente.name,
          legalName: docente.legal_name,
          researcherOrcid: docente.orcid,
          resolvedUrl: meta.resolvedUrl,
        });
        snapshotMutated = true;
        return {
          ...b,
          bongaVerified: v.status === 'CONFIRMED_AUTO',
          bongaAuthorsSummary: v.authorsSummary,
        };
      })
    );
    if (snapshotMutated && docente.id) {
      await admin
        .from('researchers')
        .update({
          books_snapshot: {
            ...docente.books_snapshot,
            items: enrichedItems,
          },
        })
        .eq('id', docente.id);
      docente.books_snapshot = { ...docente.books_snapshot, items: enrichedItems };
    }
  }

  if (rejectedHomonymsCount > 0 || pendingCount > 0) {
    await recomputeResearcherUnisimonMetricsFromDb({
      admin,
      researcherId: docente.id,
      docId,
    }).catch(() => {});
  }

  return {
    checkedCount: targetRows.length,
    confirmedCount,
    pendingCount,
    rejectedHomonymsCount,
    bongaBooksChecked,
  };
}
