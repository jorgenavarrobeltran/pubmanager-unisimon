import type { SupabaseClient } from '@supabase/supabase-js';
import { getArticlesServiceClient } from './articlesCloudStore';
import { cleanDigits, fetchAllPgRows, normKey } from './docentesRelationalEngine';
import {
  classifyTranslationScope,
  matchTranslationToAuthorScopus,
  normalizeAsciiText,
  type ScopusAuthorPubLike,
  type TranslationOrderLike,
} from './translationBilingualMatcher';

export const DIMENSIONS_AUTH_URL = 'https://app.dimensions.ai/api/auth';
export const DIMENSIONS_DSL_URL = 'https://app.dimensions.ai/api/dsl/v2';

/**
 * Identificadores institucionales oficiales de la Universidad Simón Bolívar (Colombia)
 * en Digital Science Dimensions AI (separados del homónimo en Caracas, Venezuela).
 */
export const UNISIMON_DIMENSIONS_GRID_IDS = [
  'grid.441873.d',   // Sede Principal Barranquilla (ROR https://ror.org/02njbw696)
  'grid.1081854.31', // Sede Cúcuta
] as const;

/* ─── Tipado Explícito de Respuestas Dimensions DSL v2 ───────────────────── */

export interface DimensionsJournalTopArticle {
  id: string;
  doi: string | null;
  title: string;
  year: number | null;
  citations: number;
  fcr: number | null;
  altmetric: number;
}

export interface DimensionsJournalYearlyPoint {
  year: number;
  docs: number;
  citations: number;
}

export interface DimensionsJournalSdgItem {
  id: string;
  name: string;
  count: number;
}

export interface DimensionsJournalMetricsPayload {
  sourceId: string | null;
  officialTitle: string | null;
  yearlySeries: DimensionsJournalYearlyPoint[];
  topCitedArticles: DimensionsJournalTopArticle[];
  topAltmetricArticles: DimensionsJournalTopArticle[];
  sdgBreakdown: DimensionsJournalSdgItem[];
}

export interface DimensionsAuditMatch {
  found: boolean;
  dimensionsId: string | null;
  doi: string | null;
  title: string | null;
  journalTitle: string | null;
  year: number | null;
  docType: string | null;
  citations: number;
  altmetric: number;
  fcr: number | null;
  hasUnisimonGrid: boolean;
  matchScore: number;
  matchedBy: 'doi' | 'title_author' | 'bilingual_author' | 'none';
  checkedAt: string;
}

interface DimensionsDslPublication {
  id?: string;
  doi?: string;
  isbn?: string;
  book_doi?: string;
  book_title?: string;
  title?: string;
  year?: number;
  type?: string;
  times_cited?: number;
  field_citation_ratio?: number | null;
  altmetric?: number | null;
  publisher?: string;
  source_title?: { id?: string; title?: string } | null;
  journal?: { id?: string; title?: string } | null;
  research_orgs?: Array<string | { id?: string; name?: string }>;
  authors?: Array<{ first_name?: string; last_name?: string; raw_affiliation?: string[] }>;
  concepts?: string[];
  category_sdg?: Array<{ id?: string; name?: string }>;
}

interface DimensionsDslResponse {
  _stats?: { total_count?: number };
  publications?: DimensionsDslPublication[];
  source_title?: Array<{
    id?: string;
    title?: string;
    count?: number;
    citations_total?: number;
  }>;
  year?: Array<{ id?: number; count?: number; citations_total?: number }>;
  category_sdg?: Array<{ id?: string; name?: string; count?: number }>;
}

/* ─── Caché en Memoria del JWT de Dimensions (~50 min) ───────────────────── */

let cachedJwt: { token: string; expiresAtMs: number } | null = null;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function isDimensionsConfigured(): boolean {
  return Boolean((process.env.DIMENSIONS_API_KEY || '').trim());
}

export async function getDimensionsJwt(forceRefresh = false): Promise<string> {
  const apiKey = (process.env.DIMENSIONS_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'DIMENSIONS_API_KEY no está configurada en las variables de entorno del servidor.'
    );
  }

  const now = Date.now();
  if (!forceRefresh && cachedJwt && cachedJwt.expiresAtMs > now + 60_000) {
    return cachedJwt.token;
  }

  let lastAuthErr: unknown = null;
  for (let authAttempt = 1; authAttempt <= 3; authAttempt++) {
    try {
      const res = await fetch(DIMENSIONS_AUTH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: apiKey }),
        cache: 'no-store',
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(
          `Error autenticando contra Dimensions AI (HTTP ${res.status}): ${errText.slice(0, 180)}`
        );
      }

      const json = (await res.json()) as { token?: string };
      if (!json.token) {
        throw new Error('Dimensions AI no devolvió un token JWT válido.');
      }

      cachedJwt = {
        token: json.token,
        expiresAtMs: now + 50 * 60 * 1000,
      };
      return json.token;
    } catch (err) {
      lastAuthErr = err;
      if (authAttempt < 3) {
        await sleep(1200 * authAttempt);
      }
    }
  }
  throw lastAuthErr instanceof Error
    ? lastAuthErr
    : new Error('Error de red autenticando contra Dimensions AI.');
}

export async function dimensionsDslQuery(
  dslQuery: string,
  attempt = 1
): Promise<DimensionsDslResponse> {
  const token = await getDimensionsJwt(false);
  let res: Response;
  try {
    res = await fetch(DIMENSIONS_DSL_URL, {
      method: 'POST',
      headers: {
        Authorization: `JWT ${token}`,
        'Content-Type': 'text/plain',
      },
      body: dslQuery,
      cache: 'no-store',
    });
  } catch (netErr) {
    if (attempt <= 3) {
      await sleep(1500 * attempt);
      return dimensionsDslQuery(dslQuery, attempt + 1);
    }
    throw netErr;
  }

  if (res.status === 401 || res.status === 403) {
    if (attempt === 1) {
      await getDimensionsJwt(true);
      return dimensionsDslQuery(dslQuery, 2);
    }
  }

  if (res.status === 429 && attempt <= 3) {
    await sleep(2200 * attempt);
    return dimensionsDslQuery(dslQuery, attempt + 1);
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(
      `Dimensions DSL HTTP ${res.status}: ${errBody.slice(0, 240)}`
    );
  }

  return (await res.json()) as DimensionsDslResponse;
}

/* ─── Utilidades de Normalización ────────────────────────────────────────── */

function formatHyphenatedIssn(raw?: string | null): string | null {
  if (!raw) return null;
  const clean = String(raw).replace(/[^0-9Xx]/g, '').toUpperCase();
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  }
  return null;
}

function cleanDoiKey(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = String(raw)
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .trim()
    .toLowerCase();
  return cleaned.includes('10.') ? cleaned : null;
}

function cleanIsbnDigits(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/[^0-9Xx]/g, '').toUpperCase();
  return digits.length >= 10 ? digits : null;
}

function normalizeTitleComparison(raw?: string | null): string {
  return normalizeAsciiText(raw)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function computeTitleTokenSimilarity(a?: string | null, b?: string | null): number {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'study', 'analysis',
    'del', 'las', 'los', 'una', 'uno', 'para', 'con', 'por', 'sobre', 'entre', 'estudio',
  ]);
  const tokA = normalizeTitleComparison(a)
    .split(' ')
    .filter((t) => t.length >= 3 && !stop.has(t));
  const tokB = normalizeTitleComparison(b)
    .split(' ')
    .filter((t) => t.length >= 3 && !stop.has(t));
  if (tokA.length < 3 || tokB.length < 3) return 0;

  const setA = new Set(tokA);
  const setB = new Set(tokB);
  let inter = 0;
  for (const t of setA) {
    if (setB.has(t)) inter += 1;
  }
  return (2 * inter) / (setA.size + setB.size);
}

function extractResearchOrgIds(pub: DimensionsDslPublication): string[] {
  if (!Array.isArray(pub.research_orgs)) return [];
  return pub.research_orgs
    .map((o) => (typeof o === 'string' ? o : o?.id || ''))
    .filter(Boolean);
}

function hasUnisimonGridOrg(pub: DimensionsDslPublication): boolean {
  const orgs = extractResearchOrgIds(pub);
  return orgs.some((id) =>
    (UNISIMON_DIMENSIONS_GRID_IDS as readonly string[]).includes(id)
  );
}

/* ============================================================================
 * 1. SINCRONIZACIÓN EN VIVO DE LAS 5 REVISTAS CIENTÍFICAS (/journals)
 *    Regla maestra (ediciones-unisimon): JAMÁS sobrescribe `h_index` (Google Scholar).
 * ============================================================================ */

interface JournalDbRow {
  id: string;
  name: string;
  issn_print?: string | null;
  issn_online?: string | null;
  type?: string | null;
}

export async function syncJournalsWithDimensionsLive(existingAdmin?: SupabaseClient) {
  const admin = existingAdmin || getArticlesServiceClient();
  const { data: journalsData, error: jErr } = await admin
    .from('journals')
    .select('id, name, issn_print, issn_online, type');

  if (jErr) {
    throw new Error(`Error consultando revistas en Supabase: ${jErr.message}`);
  }

  const journals = (journalsData || []) as JournalDbRow[];
  const nowIso = new Date().toISOString();
  const summary: Array<{
    id: string;
    name: string;
    sourceId: string | null;
    docsCount: number;
    citations: number;
    fcrAvg: number | null;
    altmetricSum: number;
  }> = [];

  for (const j of journals) {
    const issnList = Array.from(
      new Set(
        [formatHyphenatedIssn(j.issn_print), formatHyphenatedIssn(j.issn_online)].filter(
          (x): x is string => Boolean(x)
        )
      )
    );
    if (issnList.length === 0) continue;

    const issnJson = JSON.stringify(issnList);

    const [aggRes, pubsRes, yrRes, sdgRes] = await Promise.all([
      dimensionsDslQuery(
        `search publications where issn in ${issnJson} return source_title aggregate citations_total`
      ),
      dimensionsDslQuery(
        `search publications where issn in ${issnJson} return publications[id+doi+title+year+times_cited+field_citation_ratio+altmetric+source_title] sort by times_cited desc limit 500`
      ),
      dimensionsDslQuery(
        `search publications where issn in ${issnJson} and year >= 2018 return year aggregate citations_total`
      ),
      dimensionsDslQuery(
        `search publications where issn in ${issnJson} return category_sdg limit 8`
      ),
    ]);

    const srcEntry = (aggRes.source_title || [])[0] || null;
    const pubs = pubsRes.publications || [];
    const totalDocs = Number(
      srcEntry?.count ?? pubsRes._stats?.total_count ?? pubs.length
    );
    const totalCitations = Number(
      srcEntry?.citations_total ??
        pubs.reduce((s, p) => s + Number(p.times_cited || 0), 0)
    );

    let fcrSum = 0;
    let fcrCount = 0;
    let altmetricSum = 0;
    let altmetricDocs = 0;

    for (const p of pubs) {
      const fcr = Number(p.field_citation_ratio);
      if (!Number.isNaN(fcr) && fcr > 0) {
        fcrSum += fcr;
        fcrCount += 1;
      }
      const alt = Number(p.altmetric || 0);
      if (alt > 0) {
        altmetricSum += Math.round(alt);
        altmetricDocs += 1;
      }
    }

    const fcrAvg =
      fcrCount > 0 ? Math.round((fcrSum / fcrCount) * 100) / 100 : null;

    const topCitedArticles: DimensionsJournalTopArticle[] = pubs
      .slice(0, 8)
      .map((p) => ({
        id: String(p.id || ''),
        doi: p.doi || null,
        title: String(p.title || 'Sin título'),
        year: p.year ? Number(p.year) : null,
        citations: Number(p.times_cited || 0),
        fcr:
          p.field_citation_ratio != null
            ? Math.round(Number(p.field_citation_ratio) * 100) / 100
            : null,
        altmetric: Math.round(Number(p.altmetric || 0)),
      }));

    const topAltmetricArticles: DimensionsJournalTopArticle[] = [...pubs]
      .filter((p) => Number(p.altmetric || 0) > 0)
      .sort((a, b) => Number(b.altmetric || 0) - Number(a.altmetric || 0))
      .slice(0, 6)
      .map((p) => ({
        id: String(p.id || ''),
        doi: p.doi || null,
        title: String(p.title || 'Sin título'),
        year: p.year ? Number(p.year) : null,
        citations: Number(p.times_cited || 0),
        fcr:
          p.field_citation_ratio != null
            ? Math.round(Number(p.field_citation_ratio) * 100) / 100
            : null,
        altmetric: Math.round(Number(p.altmetric || 0)),
      }));

    const yearlySeries: DimensionsJournalYearlyPoint[] = (yrRes.year || [])
      .filter((y) => Number(y.id || 0) >= 2018)
      .map((y) => ({
        year: Number(y.id),
        docs: Number(y.count || 0),
        citations: Number(y.citations_total || 0),
      }))
      .sort((a, b) => a.year - b.year);

    const sdgBreakdown: DimensionsJournalSdgItem[] = (sdgRes.category_sdg || []).map(
      (s) => ({
        id: String(s.id || ''),
        name: String(s.name || ''),
        count: Number(s.count || 0),
      })
    );

    const metricsPayload: DimensionsJournalMetricsPayload = {
      sourceId: srcEntry?.id || null,
      officialTitle: srcEntry?.title || j.name,
      yearlySeries,
      topCitedArticles,
      topAltmetricArticles,
      sdgBreakdown,
    };

    const { error: upErr } = await admin
      .from('journals')
      .update({
        dimensions_source_id: srcEntry?.id || null,
        dimensions_docs_count: totalDocs,
        dimensions_citations: totalCitations,
        dimensions_fcr_avg: fcrAvg,
        dimensions_altmetric_sum: altmetricSum,
        dimensions_altmetric_docs: altmetricDocs,
        dimensions_metrics: metricsPayload,
        dimensions_synced_at: nowIso,
      })
      .eq('id', j.id);

    if (upErr) {
      throw new Error(`Error actualizando revista ${j.name}: ${upErr.message}`);
    }

    summary.push({
      id: j.id,
      name: j.name,
      sourceId: srcEntry?.id || null,
      docsCount: totalDocs,
      citations: totalCitations,
      fcrAvg,
      altmetricSum,
    });
  }

  return {
    syncedAt: nowIso,
    journalsUpdated: summary.length,
    journals: summary,
  };
}

/* ============================================================================
 * 2. ENRIQUECIMIENTO DE LIBROS Y CAPÍTULOS (/books — Ediciones Unisimón)
 *    Regla maestra (ediciones-unisimon): Modo estricto de enriquecimiento sobre
 *    obras existentes en `books` y `book_chapters`. JAMÁS inserta libros nuevos.
 * ============================================================================ */

interface BookDbRow {
  id: string;
  title: string;
  isbn_digital?: string | null;
  isbn_print?: string | null;
  doi?: string | null;
  year_published?: number | null;
}

interface ChapterDbRow {
  id: string;
  book_id: string;
  title: string;
  doi?: string | null;
  isbn_digital?: string | null;
  isbn_print?: string | null;
}

export async function syncBooksWithDimensionsLive(existingAdmin?: SupabaseClient) {
  const admin = existingAdmin || getArticlesServiceClient();
  const [books, chapters] = await Promise.all([
    fetchAllPgRows<BookDbRow>(
      admin,
      'books',
      'id, title, isbn_digital, isbn_print, doi, year_published'
    ),
    fetchAllPgRows<ChapterDbRow>(
      admin,
      'book_chapters',
      'id, book_id, title, doi, isbn_digital, isbn_print'
    ),
  ]);

  // 1. Traer todo el catálogo Dimensions de libros/capítulos/monografías de Ediciones Unisimón + GRID Unisimón
  const gridsJson = JSON.stringify(UNISIMON_DIMENSIONS_GRID_IDS);
  const [edicionesRes, orgBooksRes] = await Promise.all([
    dimensionsDslQuery(
      `search publications where (publisher="Ediciones Universidad Simón Bolívar" or publisher="Universidad Simón Bolívar") and type in ["book","chapter","monograph"] return publications[id+doi+isbn+book_doi+book_title+title+type+year+times_cited+field_citation_ratio+altmetric] limit 1000`
    ),
    dimensionsDslQuery(
      `search publications where research_orgs in ${gridsJson} and type in ["book","chapter","monograph"] return publications[id+doi+isbn+book_doi+book_title+title+type+year+times_cited+field_citation_ratio+altmetric] limit 1000`
    ),
  ]);

  const dimPool = new Map<string, DimensionsDslPublication>();
  for (const p of [
    ...(edicionesRes.publications || []),
    ...(orgBooksRes.publications || []),
  ]) {
    if (p.id) dimPool.set(p.id, p);
  }

  // 2. Consultar por lote cualquier DOI explícito registrado en `books` o `book_chapters` que no haya entrado aún
  const knownDois = new Set<string>();
  for (const p of dimPool.values()) {
    const d = cleanDoiKey(p.doi);
    if (d) knownDois.add(d);
  }

  const missingDois = Array.from(
    new Set(
      [...books.map((b) => cleanDoiKey(b.doi)), ...chapters.map((c) => cleanDoiKey(c.doi))].filter(
        (d): d is string => Boolean(d && !knownDois.has(d))
      )
    )
  );

  for (let i = 0; i < missingDois.length; i += 75) {
    const chunk = missingDois.slice(i, i + 75);
    const doiRes = await dimensionsDslQuery(
      `search publications where doi in ${JSON.stringify(chunk)} return publications[id+doi+isbn+book_doi+book_title+title+type+year+times_cited+field_citation_ratio+altmetric] limit 100`
    );
    for (const p of doiRes.publications || []) {
      if (p.id) dimPool.set(p.id, p);
    }
  }

  // Construir índices rápidos O(1) sobre dimPool
  const dimByDoi = new Map<string, DimensionsDslPublication>();
  const dimByIsbn = new Map<string, DimensionsDslPublication>();
  const dimBookByTitle = new Map<string, DimensionsDslPublication>();
  const dimChapterByTitle = new Map<string, DimensionsDslPublication>();

  for (const p of dimPool.values()) {
    const d = cleanDoiKey(p.doi);
    if (d) dimByDoi.set(d, p);
    const bDoi = cleanDoiKey(p.book_doi);
    if (bDoi && p.type !== 'chapter' && !dimByDoi.has(bDoi)) {
      dimByDoi.set(bDoi, p);
    }
    const isbn = cleanIsbnDigits(p.isbn);
    if (isbn && p.type !== 'chapter') {
      dimByIsbn.set(isbn, p);
    }
    const tNorm = normalizeTitleComparison(p.title);
    if (tNorm.length >= 16) {
      if (p.type === 'chapter') {
        if (!dimChapterByTitle.has(tNorm)) dimChapterByTitle.set(tNorm, p);
      } else if (!dimBookByTitle.has(tNorm)) {
        dimBookByTitle.set(tNorm, p);
      }
    }
  }

  const nowIso = new Date().toISOString();
  let matchedChaptersCount = 0;
  const chapterCitationsByBookId = new Map<string, number>();

  // 3. Enriquecer capítulos existentes
  for (const ch of chapters) {
    const cDoi = cleanDoiKey(ch.doi);
    const cTitle = normalizeTitleComparison(ch.title);
    const hit =
      (cDoi ? dimByDoi.get(cDoi) : undefined) ||
      (cTitle.length >= 18 ? dimChapterByTitle.get(cTitle) : undefined);

    if (!hit || !hit.id) continue;
    matchedChaptersCount += 1;

    const cites = Number(hit.times_cited || 0);
    const alt = Math.round(Number(hit.altmetric || 0));
    const fcr =
      hit.field_citation_ratio != null
        ? Math.round(Number(hit.field_citation_ratio) * 100) / 100
        : null;

    if (ch.book_id && cites > 0) {
      chapterCitationsByBookId.set(
        ch.book_id,
        (chapterCitationsByBookId.get(ch.book_id) || 0) + cites
      );
    }

    await admin
      .from('book_chapters')
      .update({
        dimensions_id: hit.id,
        dimensions_citations: cites,
        dimensions_altmetric: alt,
        dimensions_fcr: fcr,
        dimensions_synced_at: nowIso,
      })
      .eq('id', ch.id);
  }

  // Also roll up chapters in Dimensions whose `book_title` matches an existing book even if chapters aren't individually stored
  const bookIdByNormTitle = new Map<string, string>();
  for (const b of books) {
    const bt = normalizeTitleComparison(b.title);
    if (bt.length >= 14) bookIdByNormTitle.set(bt, b.id);
  }
  const externalChapSumByBook = new Map<string, number>();
  for (const p of dimPool.values()) {
    if (p.type !== 'chapter') continue;
    const cites = Number(p.times_cited || 0);
    if (cites <= 0 || !p.book_title) continue;
    const bt = normalizeTitleComparison(p.book_title);
    const bId = bookIdByNormTitle.get(bt);
    if (bId) {
      externalChapSumByBook.set(bId, (externalChapSumByBook.get(bId) || 0) + cites);
    }
  }

  // 4. Enriquecer libros existentes
  let matchedBooksCount = 0;
  let totalBookCitations = 0;

  for (const b of books) {
    const bDoi = cleanDoiKey(b.doi);
    const isbnDig = cleanIsbnDigits(b.isbn_digital);
    const isbnPrn = cleanIsbnDigits(b.isbn_print);
    const bTitle = normalizeTitleComparison(b.title);

    const hit =
      (bDoi ? dimByDoi.get(bDoi) : undefined) ||
      (isbnDig ? dimByIsbn.get(isbnDig) : undefined) ||
      (isbnPrn ? dimByIsbn.get(isbnPrn) : undefined) ||
      (bTitle.length >= 16 ? dimBookByTitle.get(bTitle) : undefined);

    const rolledChapterCites = Math.max(
      chapterCitationsByBookId.get(b.id) || 0,
      externalChapSumByBook.get(b.id) || 0
    );

    if (!hit && rolledChapterCites === 0) continue;

    matchedBooksCount += 1;
    const directCites = Number(hit?.times_cited || 0);
    const alt = Math.round(Number(hit?.altmetric || 0));
    const fcr =
      hit?.field_citation_ratio != null
        ? Math.round(Number(hit.field_citation_ratio) * 100) / 100
        : null;

    totalBookCitations += directCites + rolledChapterCites;

    const patch: Record<string, unknown> = {
      dimensions_id: hit?.id || null,
      dimensions_citations: directCites,
      dimensions_chapters_citations: rolledChapterCites,
      dimensions_altmetric: alt,
      dimensions_fcr: fcr,
      dimensions_synced_at: nowIso,
    };
    // Si el libro no tenía DOI en Supabase pero Dimensions lo verificó por ISBN exacto, enriquecer DOI
    if (!b.doi && hit?.doi && ((isbnDig && dimByIsbn.get(isbnDig)?.id === hit.id) || (isbnPrn && dimByIsbn.get(isbnPrn)?.id === hit.id))) {
      patch.doi = cleanDoiKey(hit.doi);
    }

    await admin.from('books').update(patch).eq('id', b.id);
  }

  return {
    syncedAt: nowIso,
    dimensionsCatalogPoolSize: dimPool.size,
    matchedBooksCount,
    matchedChaptersCount,
    totalBookAndChapterCitations: totalBookCitations,
  };
}

/* ============================================================================
 * 3. CRUCE FORENSE DIMENSIONS SOBRE APC NO INDEXADOS Y TRADUCCIONES ENAGO
 *    Detecta artículos que ya tienen DOI publicado en Dimensions antes de
 *    ingresar a Scopus (o publicados bajo otra afiliación/revista).
 * ============================================================================ */

interface ApcWatchRow {
  id: string;
  year?: number | null;
  investigador?: string | null;
  cedula?: string | null;
  articulo?: string | null;
  revista?: string | null;
  es_proyectado?: boolean | null;
  estado_final?: string | null;
  estado_solicitud?: string | null;
  en_scopus?: boolean | null;
  scopus_doi?: string | null;
  payload?: Record<string, unknown> | null;
}

interface TranslationAuditDbRow {
  id: string;
  assignment_number?: string | null;
  year?: number | null;
  cedula?: string | null;
  investigador_estandarizado?: string | null;
  requested_by?: string | null;
  researcher_team?: string | null;
  manuscript_title?: string | null;
  journal?: string | null;
  notes?: string | null;
  status?: string | null;
  payload?: Record<string, unknown> | null;
}

interface ResearcherLite {
  id: string;
  doc_id?: string | null;
  name?: string | null;
  legal_name?: string | null;
}

function isExcludedApcRow(status?: string | null): boolean {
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

function extractSurnamesTokens(authorName?: string | null): string[] {
  return normalizeAsciiText(authorName)
    .split(' ')
    .filter((t) => t.length >= 4);
}

function dimensionsAuthorMatchesResearcher(
  pub: DimensionsDslPublication,
  candidateNames: Array<string | null | undefined>
): boolean {
  const authorTokens = new Set<string>();
  for (const au of pub.authors || []) {
    const full = normalizeAsciiText(`${au.first_name || ''} ${au.last_name || ''}`);
    for (const tok of full.split(' ')) {
      if (tok.length >= 4) authorTokens.add(tok);
    }
  }
  if (authorTokens.size === 0) return false;

  for (const name of candidateNames) {
    const toks = extractSurnamesTokens(name);
    const hits = toks.filter((t) => authorTokens.has(t));
    if (hits.length >= 2 || (toks.length === 1 && hits.length === 1)) {
      return true;
    }
  }
  return false;
}

export async function syncAuditoriaWithDimensionsLive(existingAdmin?: SupabaseClient) {
  const admin = existingAdmin || getArticlesServiceClient();
  const [apcAll, transAll, researchers, scopusPubs] = await Promise.all([
    fetchAllPgRows<ApcWatchRow>(
      admin,
      'apc_payments',
      'id, year, investigador, cedula, articulo, revista, es_proyectado, estado_final, estado_solicitud, en_scopus, scopus_doi, payload'
    ),
    fetchAllPgRows<TranslationAuditDbRow>(
      admin,
      'translation_orders',
      'id, assignment_number, year, cedula, investigador_estandarizado, requested_by, researcher_team, manuscript_title, journal, notes, status, payload'
    ),
    fetchAllPgRows<ResearcherLite>(
      admin,
      'researchers',
      'id, doc_id, name, legal_name'
    ),
    fetchAllPgRows<{ doi?: string | null }>(
      admin,
      'scopus_institutional_publications',
      'doi'
    ),
  ]);

  const scopusDois = new Set<string>();
  for (const sp of scopusPubs) {
    const d = cleanDoiKey(sp.doi);
    if (d) scopusDois.add(d);
  }

  const resByCedula = new Map<string, ResearcherLite>();
  for (const r of researchers) {
    const c = cleanDigits(r.doc_id);
    if (c) resByCedula.set(c, r);
  }

  const watchlistApc = apcAll.filter(
    (p) =>
      !p.es_proyectado &&
      !p.en_scopus &&
      !isExcludedApcRow(p.estado_final) &&
      !isExcludedApcRow(p.estado_solicitud)
  );

  // 1. Descargar todas las publicaciones Dimensions de Unisimón (2021-2026) en 2 páginas de 1000
  const gridsJson = JSON.stringify(UNISIMON_DIMENSIONS_GRID_IDS);
  const [page1, page2] = await Promise.all([
    dimensionsDslQuery(
      `search publications where research_orgs in ${gridsJson} and year >= 2021 return publications[id+doi+title+year+type+times_cited+altmetric+field_citation_ratio+authors+journal+source_title+research_orgs+concepts] sort by year desc limit 1000 skip 0`
    ),
    dimensionsDslQuery(
      `search publications where research_orgs in ${gridsJson} and year >= 2021 return publications[id+doi+title+year+type+times_cited+altmetric+field_citation_ratio+authors+journal+source_title+research_orgs+concepts] sort by year desc limit 1000 skip 1000`
    ),
  ]);

  const dimUnisimonPubs = new Map<string, DimensionsDslPublication>();
  for (const p of [...(page1.publications || []), ...(page2.publications || [])]) {
    if (p.id) dimUnisimonPubs.set(p.id, p);
  }

  // 2. Consultar DOIs reportados explícitamente en Watchlist APC o Traducciones
  const explicitDois = new Set<string>();
  for (const w of watchlistApc) {
    const trk = (w.payload?.watchlist_tracking || {}) as { reportedDoi?: string | null };
    const d1 = cleanDoiKey(trk.reportedDoi);
    const d2 = cleanDoiKey(w.scopus_doi);
    if (d1) explicitDois.add(d1);
    if (d2) explicitDois.add(d2);
  }
  for (const t of transAll) {
    const aud = (t.payload?.audit_reconciliation || {}) as { reportedDoi?: string | null };
    const d = cleanDoiKey(aud.reportedDoi);
    if (d) explicitDois.add(d);
  }

  const doiList = Array.from(explicitDois);
  for (let i = 0; i < doiList.length; i += 75) {
    const slice = doiList.slice(i, i + 75);
    const res = await dimensionsDslQuery(
      `search publications where doi in ${JSON.stringify(slice)} return publications[id+doi+title+year+type+times_cited+altmetric+field_citation_ratio+authors+journal+source_title+research_orgs] limit 100`
    );
    for (const p of res.publications || []) {
      if (p.id) dimUnisimonPubs.set(p.id, p);
    }
  }

  const dimByDoi = new Map<string, DimensionsDslPublication>();
  const allPoolPubs = Array.from(dimUnisimonPubs.values());
  for (const p of allPoolPubs) {
    const d = cleanDoiKey(p.doi);
    if (d) dimByDoi.set(d, p);
  }

  const nowIso = new Date().toISOString();
  let apcMatchedCount = 0;

  // 3. Cruzar los 81 casos de Watchlist APC (primero contra pool Unisimón/DOI; luego búsqueda puntual por título si no apareció)
  let directTitleQueriesUsed = 0;
  for (const w of watchlistApc) {
    const trk = (w.payload?.watchlist_tracking || {}) as { reportedDoi?: string | null };
    const repDoi = cleanDoiKey(trk.reportedDoi) || cleanDoiKey(w.scopus_doi);
    const cKey = w.cedula ? cleanDigits(w.cedula) : null;
    const resRow = cKey ? resByCedula.get(cKey) : undefined;
    const candidateAuthorNames = [w.investigador, resRow?.name, resRow?.legal_name];

    let matchedPub: DimensionsDslPublication | null =
      repDoi && dimByDoi.has(repDoi) ? dimByDoi.get(repDoi)! : null;
    let matchedBy: DimensionsAuditMatch['matchedBy'] = matchedPub ? 'doi' : 'none';
    let bestScore = matchedPub ? 100 : 0;

    if (!matchedPub && w.articulo && w.articulo.trim().length >= 16) {
      for (const candidate of allPoolPubs) {
        const sim = computeTitleTokenSimilarity(w.articulo, candidate.title);
        if (sim >= 0.72) {
          const authorOk = dimensionsAuthorMatchesResearcher(candidate, candidateAuthorNames);
          const effectiveScore = Math.round((sim * 100) + (authorOk ? 12 : 0));
          if ((sim >= 0.84 || authorOk) && effectiveScore > bestScore) {
            bestScore = Math.min(99, effectiveScore);
            matchedPub = candidate;
            matchedBy = 'title_author';
          }
        }
      }
    }

    // Si aún no apareció en el pool GRID Unisimón (ej. publicado sin GRID aún), consultar título directo en Dimensions (tope seguro 22 consultas por corrida)
    if (
      !matchedPub &&
      w.articulo &&
      w.articulo.trim().length >= 22 &&
      directTitleQueriesUsed < 22
    ) {
      const cleanSearchTitle = w.articulo
        .replace(/["\\]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 140);
      if (cleanSearchTitle.split(' ').length >= 4) {
        directTitleQueriesUsed += 1;
        try {
          const titleRes = await dimensionsDslQuery(
            `search publications in title_only for "${cleanSearchTitle}" where year >= ${Math.max(2020, Number(w.year || 2021) - 1)} return publications[id+doi+title+year+type+times_cited+altmetric+field_citation_ratio+authors+journal+source_title+research_orgs] limit 5`
          );
          for (const cand of titleRes.publications || []) {
            const sim = computeTitleTokenSimilarity(w.articulo, cand.title);
            const authorOk = dimensionsAuthorMatchesResearcher(cand, candidateAuthorNames);
            if ((sim >= 0.78 && authorOk) || sim >= 0.9) {
              matchedPub = cand;
              matchedBy = 'title_author';
              bestScore = Math.min(99, Math.round(sim * 100));
              if (cand.id) {
                dimUnisimonPubs.set(cand.id, cand);
                allPoolPubs.push(cand);
              }
              break;
            }
          }
        } catch {
          // continuar si un título puntual contiene caracteres especiales de DSL
        }
      }
    }

    const prevPayload =
      w.payload && typeof w.payload === 'object' ? w.payload : {};
    const prevDim = (prevPayload.dimensions_audit || null) as DimensionsAuditMatch | null;

    if (matchedPub && matchedPub.id) {
      apcMatchedCount += 1;
      const jTitle =
        matchedPub.journal?.title || matchedPub.source_title?.title || null;
      const nextDim: DimensionsAuditMatch = {
        found: true,
        dimensionsId: matchedPub.id,
        doi: cleanDoiKey(matchedPub.doi) || matchedPub.doi || null,
        title: matchedPub.title || null,
        journalTitle: jTitle,
        year: matchedPub.year ? Number(matchedPub.year) : null,
        docType: matchedPub.type || null,
        citations: Number(matchedPub.times_cited || 0),
        altmetric: Math.round(Number(matchedPub.altmetric || 0)),
        fcr:
          matchedPub.field_citation_ratio != null
            ? Math.round(Number(matchedPub.field_citation_ratio) * 100) / 100
            : null,
        hasUnisimonGrid: hasUnisimonGridOrg(matchedPub),
        matchScore: bestScore,
        matchedBy,
        checkedAt: nowIso,
      };

      await admin
        .from('apc_payments')
        .update({
          payload: {
            ...prevPayload,
            dimensions_audit: nextDim,
          },
        })
        .eq('id', w.id);
    } else if (prevDim?.found) {
      // Limpiar si existía un match obsoleto
      await admin
        .from('apc_payments')
        .update({
          payload: {
            ...prevPayload,
            dimensions_audit: {
              found: false,
              dimensionsId: null,
              doi: null,
              title: null,
              journalTitle: null,
              year: null,
              docType: null,
              citations: 0,
              altmetric: 0,
              fcr: null,
              hasUnisimonGrid: false,
              matchScore: 0,
              matchedBy: 'none',
              checkedAt: nowIso,
            } satisfies DimensionsAuditMatch,
          },
        })
        .eq('id', w.id);
    }
  }

  // 4. Índice por apellido/autor de publicaciones Dimensions para cruzar órdenes nominales ENAGO 2024-2026 no conciliadas en Scopus
  const dimPubsByAuthorToken = new Map<string, ScopusAuthorPubLike[]>();
  const dimRawById = new Map<string, DimensionsDslPublication>();

  for (const p of allPoolPubs) {
    if (!p.id || !p.title) continue;
    const pubDoiKey = cleanDoiKey(p.doi);
    // Excluir del cruce pre-Scopus de traducciones las obras que ya están en scopus_institutional_publications
    if (pubDoiKey && scopusDois.has(pubDoiKey)) continue;
    dimRawById.set(p.id, p);
    const pseudoPub: ScopusAuthorPubLike = {
      eid: p.id, // usamos dimensionsId (`pub.11...`) como identificador único para el matcher bilingüe
      doi: pubDoiKey || p.doi || null,
      title: p.title,
      journal_name: p.journal?.title || p.source_title?.title || null,
      pub_year: p.year ? Number(p.year) : null,
      scimago_quartile: null,
      cited_by_count: Number(p.times_cited || 0),
      auth_keywords: Array.isArray(p.concepts) ? p.concepts.slice(0, 22).join('; ') : null,
    };

    const seenTokens = new Set<string>();
    for (const au of p.authors || []) {
      const full = normKey(`${au.first_name || ''} ${au.last_name || ''}`);
      for (const tok of full.split(' ')) {
        if (tok.length >= 4 && !seenTokens.has(tok)) {
          seenTokens.add(tok);
          if (!dimPubsByAuthorToken.has(tok)) dimPubsByAuthorToken.set(tok, []);
          dimPubsByAuthorToken.get(tok)!.push(pseudoPub);
        }
      }
    }
  }

  let translationsMatchedCount = 0;
  let transDirectTitleQueriesUsed = 0;

  for (const t of transAll) {
    if (t.status === 'Cancelado') continue;
    const rawTitle = String(t.manuscript_title || '').trim();
    if (rawTitle.length < 12) continue;

    const orderLike: TranslationOrderLike = {
      id: t.id,
      assignment_number: t.assignment_number,
      year: t.year,
      manuscript_title: t.manuscript_title,
      journal: t.journal,
      notes: t.notes,
      payload: t.payload as TranslationOrderLike['payload'],
    };
    if (classifyTranslationScope(orderLike) !== 'MANUSCRITO_DOCENTE') continue;

    const prevPayload =
      t.payload && typeof t.payload === 'object' ? t.payload : {};
    const auditRec = (prevPayload.audit_reconciliation || {}) as {
      status?: string | null;
      unlinked?: boolean;
      reportedDoi?: string | null;
    };
    // Si ya está conciliada en Scopus o desvinculada manualmente, no marcar pendiente Dimensions
    if (auditRec.status === 'CONCILIADO_SCOPUS' || auditRec.unlinked) continue;

    const repDoi = cleanDoiKey(auditRec.reportedDoi);
    if (repDoi && !scopusDois.has(repDoi) && dimByDoi.has(repDoi)) {
      const hit = dimByDoi.get(repDoi)!;
      translationsMatchedCount += 1;
      const nextDim: DimensionsAuditMatch = {
        found: true,
        dimensionsId: hit.id || null,
        doi: cleanDoiKey(hit.doi) || hit.doi || null,
        title: hit.title || null,
        journalTitle: hit.journal?.title || hit.source_title?.title || null,
        year: hit.year ? Number(hit.year) : null,
        docType: hit.type || null,
        citations: Number(hit.times_cited || 0),
        altmetric: Math.round(Number(hit.altmetric || 0)),
        fcr:
          hit.field_citation_ratio != null
            ? Math.round(Number(hit.field_citation_ratio) * 100) / 100
            : null,
        hasUnisimonGrid: hasUnisimonGridOrg(hit),
        matchScore: 100,
        matchedBy: 'doi',
        checkedAt: nowIso,
      };
      await admin
        .from('translation_orders')
        .update({
          payload: { ...prevPayload, dimensions_audit: nextDim },
        })
        .eq('id', t.id);
      continue;
    }

    // Recolectar publicaciones Dimensions (aún no en Scopus) de posibles coautores que compartan apellidos con el solicitante
    const tKey = t.cedula ? cleanDigits(t.cedula) : null;
    const resRow = tKey ? resByCedula.get(tKey) : undefined;
    const candidateNames = [
      t.investigador_estandarizado,
      t.requested_by,
      t.researcher_team,
      resRow?.name,
      resRow?.legal_name,
    ];
    const surnameTokens = Array.from(
      new Set([
        ...extractSurnamesTokens(t.investigador_estandarizado),
        ...extractSurnamesTokens(t.requested_by),
        ...extractSurnamesTokens(t.researcher_team),
        ...extractSurnamesTokens(resRow?.name),
        ...extractSurnamesTokens(resRow?.legal_name),
      ])
    );

    const candidateMap = new Map<string, ScopusAuthorPubLike>();
    for (const tok of surnameTokens) {
      for (const pub of dimPubsByAuthorToken.get(tok) || []) {
        const raw = dimRawById.get(pub.eid);
        if (raw && dimensionsAuthorMatchesResearcher(raw, candidateNames)) {
          candidateMap.set(pub.eid, pub);
        }
      }
    }

    let matchedRawHit: DimensionsDslPublication | null = null;
    let matchedScore = 0;
    let matchedKind: DimensionsAuditMatch['matchedBy'] = 'bilingual_author';

    if (candidateMap.size > 0) {
      const matchRes = matchTranslationToAuthorScopus(
        orderLike,
        Array.from(candidateMap.values())
      );
      const best =
        matchRes.bestMatch && matchRes.bestMatch.score >= 42
          ? matchRes.bestMatch
          : null;
      if (best) {
        matchedRawHit = dimRawById.get(best.eid) || null;
        matchedScore = best.score;
      }
    }

    // Rescate por título directo para órdenes recientes (2024-2026) con título en inglés aún sin GRID Unisimón
    if (
      !matchedRawHit &&
      Number(t.year || 0) >= 2024 &&
      rawTitle.length >= 26 &&
      transDirectTitleQueriesUsed < 18 &&
      /\b(the|and|for|with|from|study|analysis|based|among|effect|review|impact|health|patients|learning)\b/i.test(
        rawTitle
      )
    ) {
      const cleanSearchTitle = rawTitle
        .replace(/["\\]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 140);
      if (cleanSearchTitle.split(' ').length >= 4) {
        transDirectTitleQueriesUsed += 1;
        try {
          const titleRes = await dimensionsDslQuery(
            `search publications in title_only for "${cleanSearchTitle}" where year >= ${Math.max(2023, Number(t.year || 2024))} return publications[id+doi+title+year+type+times_cited+altmetric+field_citation_ratio+authors+journal+source_title+research_orgs] limit 5`
          );
          for (const cand of titleRes.publications || []) {
            const candDoi = cleanDoiKey(cand.doi);
            if (candDoi && scopusDois.has(candDoi)) continue;
            const sim = computeTitleTokenSimilarity(rawTitle, cand.title);
            const authorOk = dimensionsAuthorMatchesResearcher(cand, candidateNames);
            if ((sim >= 0.78 && authorOk) || sim >= 0.9) {
              matchedRawHit = cand;
              matchedScore = Math.min(99, Math.round(sim * 100));
              matchedKind = 'title_author';
              break;
            }
          }
        } catch {
          // ignorar error de sintaxis puntual en título libre
        }
      }
    }

    const prevDim = (prevPayload.dimensions_audit || null) as DimensionsAuditMatch | null;

    if (matchedRawHit && matchedRawHit.id) {
      translationsMatchedCount += 1;
      const nextDim: DimensionsAuditMatch = {
        found: true,
        dimensionsId: matchedRawHit.id,
        doi: cleanDoiKey(matchedRawHit.doi) || matchedRawHit.doi || null,
        title: matchedRawHit.title || null,
        journalTitle:
          matchedRawHit.journal?.title || matchedRawHit.source_title?.title || null,
        year: matchedRawHit.year ? Number(matchedRawHit.year) : null,
        docType: matchedRawHit.type || null,
        citations: Number(matchedRawHit.times_cited || 0),
        altmetric: Math.round(Number(matchedRawHit.altmetric || 0)),
        fcr:
          matchedRawHit.field_citation_ratio != null
            ? Math.round(Number(matchedRawHit.field_citation_ratio) * 100) / 100
            : null,
        hasUnisimonGrid: hasUnisimonGridOrg(matchedRawHit),
        matchScore: matchedScore,
        matchedBy: matchedKind,
        checkedAt: nowIso,
      };

      await admin
        .from('translation_orders')
        .update({
          payload: { ...prevPayload, dimensions_audit: nextDim },
        })
        .eq('id', t.id);
    } else if (prevDim?.found) {
      await admin
        .from('translation_orders')
        .update({
          payload: {
            ...prevPayload,
            dimensions_audit: {
              found: false,
              dimensionsId: null,
              doi: null,
              title: null,
              journalTitle: null,
              year: null,
              docType: null,
              citations: 0,
              altmetric: 0,
              fcr: null,
              hasUnisimonGrid: false,
              matchScore: 0,
              matchedBy: 'none',
              checkedAt: nowIso,
            } satisfies DimensionsAuditMatch,
          },
        })
        .eq('id', t.id);
    }
  }

  return {
    syncedAt: nowIso,
    dimensionsPoolChecked: allPoolPubs.length,
    watchlistChecked: watchlistApc.length,
    apcMatchedInDimensions: apcMatchedCount,
    translationsMatchedInDimensions: translationsMatchedCount,
  };
}

export async function syncAllDimensionsModulesLive(existingAdmin?: SupabaseClient) {
  const admin = existingAdmin || getArticlesServiceClient();
  const journals = await syncJournalsWithDimensionsLive(admin);
  const books = await syncBooksWithDimensionsLive(admin);
  const auditoria = await syncAuditoriaWithDimensionsLive(admin);
  return {
    syncedAt: new Date().toISOString(),
    journals,
    books,
    auditoria,
  };
}
