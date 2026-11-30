import { getArticlesServiceClient, ARTICLES_BUCKET } from './articlesCloudStore';
import { CAMLIBRO_STORE_PATH } from './camlibroEngine';

export const BONGA_BASE_URL = 'https://bonga.unisimon.edu.co/server/api';
export const BONGA_LIBROS_COMMUNITY_UUID = 'bc250185-7cd3-42d5-af6c-082e9ea00b4d';
export const BONGA_ARTICULOS_COLLECTION_UUID = '0a6003b2-44a4-4b0a-9670-e901bbd6ccfe';

export interface BongaItemSummary {
  uuid: string;
  handle: string;
  handleUrl: string;
  title: string;
  authors: string[];
  issuedYear: number | null;
  isbnDigital: string | null;
  isbnPrint: string | null;
  doi: string | null;
  publisher: string | null;
  facultyHint: string | null;
  docType: string | null;
}

function normalizeDigitsIsbn(raw: string | null | undefined): string {
  return (raw || '').replace(/[^0-9Xx]/g, '').toUpperCase();
}

function formatCleanIsbn(raw: string): string | null {
  const m = raw.match(/(97[89][-\s0-9]{10,16}|\d{9}[0-9Xx])/);
  if (!m) return null;
  const digits = m[1].replace(/[^0-9Xx]/g, '').toUpperCase();
  if (digits.length === 13) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 10)}-${digits.slice(10, 12)}-${digits.slice(12)}`;
  }
  return digits;
}

function normalizeBookTitle(t: string | null | undefined): string {
  return (t || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseBongaObject(obj: any): BongaItemSummary | null {
  const it = obj?._embedded?.indexableObject || obj;
  if (!it || (!it.name && !it.metadata?.['dc.title']?.[0]?.value)) return null;
  // Ignorar comunidades ("Libros") y colecciones ("Obras José Consuegra Higgins") de DSpace
  if (it.type && String(it.type).toLowerCase() !== 'item') return null;

  const m = it.metadata || {};
  const title = (m['dc.title']?.[0]?.value || it.name || '').trim();
  if (!title) return null;

  const handle = it.handle || '';
  const uriVal = m['dc.identifier.uri']?.[0]?.value || (handle ? `https://hdl.handle.net/${handle}` : '');

  const rawIsbns: string[] = (m['dc.identifier.isbn'] || []).map((x: any) => String(x?.value || ''));
  let isbnDigital: string | null = null;
  let isbnPrint: string | null = null;

  for (const raw of rawIsbns) {
    const formatted = formatCleanIsbn(raw);
    if (!formatted) continue;
    const lower = raw.toLowerCase();
    if (lower.includes('impres')) {
      isbnPrint = isbnPrint || formatted;
    } else if (lower.includes('digital') || lower.includes('electr') || lower.includes('online')) {
      isbnDigital = isbnDigital || formatted;
    } else if (!isbnDigital) {
      isbnDigital = formatted;
    } else if (!isbnPrint) {
      isbnPrint = formatted;
    }
  }

  const doiRaw = m['dc.identifier.doi']?.[0]?.value || null;
  const doi = doiRaw ? String(doiRaw).replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim() : null;

  const issuedStr = m['dc.date.issued']?.[0]?.value || '';
  const yrMatch = String(issuedStr).match(/\b(19|20)\d{2}\b/);
  const issuedYear = yrMatch ? parseInt(yrMatch[0], 10) : null;

  const publishers: string[] = (m['dc.publisher'] || []).map((x: any) => String(x?.value || '').trim()).filter(Boolean);
  const publisher = publishers[0] || 'Ediciones Universidad Simón Bolívar';
  const facultyHint = publishers.find((p) => /facultad/i.test(p)) || null;

  const authors: string[] = (m['dc.contributor.author'] || [])
    .map((x: any) => {
      const rawName = String(x?.value || '').trim();
      if (!rawName) return '';
      if (rawName.includes(',')) {
        const [last, first] = rawName.split(',').map((s) => s.trim());
        return `${first || ''} ${last || ''}`.trim();
      }
      return rawName;
    })
    .filter(Boolean);

  const docType = m['dc.type.spa']?.[0]?.value || m['dc.type.driver']?.[0]?.value || null;

  return {
    uuid: it.uuid || it.id || '',
    handle,
    handleUrl: uriVal,
    title,
    authors,
    issuedYear,
    isbnDigital,
    isbnPrint,
    doi,
    publisher,
    facultyHint,
    docType,
  };
}

/**
 * Busca en tiempo real cualquier libro, capítulo o artículo en el repositorio Bonga (DSpace 7.6.1).
 */
export async function searchBongaLive(
  queryStr: string,
  scope: 'all' | 'books' | 'articles' = 'all'
): Promise<{ totalFound: number; items: BongaItemSummary[] }> {
  const clean = (queryStr || '').trim();
  if (!clean) return { totalFound: 0, items: [] };

  const scopeParam =
    scope === 'books'
      ? `&scope=${BONGA_LIBROS_COMMUNITY_UUID}`
      : scope === 'articles'
      ? `&scope=${BONGA_ARTICULOS_COLLECTION_UUID}`
      : '';

  const url = `${BONGA_BASE_URL}/discover/search/objects?query=${encodeURIComponent(clean)}${scopeParam}&size=10`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'PubManagerUnisimon/2.0' },
    cache: 'no-store',
  });
  if (!res.ok) {
    // If scoped search found nothing or failed, fallback to global Bonga search
    if (scope !== 'all') return searchBongaLive(clean, 'all');
    return { totalFound: 0, items: [] };
  }

  const json = await res.json();
  const sr = json?._embedded?.searchResult;
  const total = Number(sr?.page?.totalElements || 0);
  const rawObjs = sr?._embedded?.objects || [];
  const items = rawObjs.map(parseBongaObject).filter(Boolean) as BongaItemSummary[];

  if (items.length === 0 && scope !== 'all') {
    return searchBongaLive(clean, 'all');
  }

  return { totalFound: total, items };
}

/**
 * Sincroniza todos los libros de la comunidad "Libros" de Bonga (DSpace 7.6.1) contra la tabla `books` de Supabase:
 * 1) Completa automáticamente `repository_url`, `year_published`, `isbn_digital`, `isbn_print` y `doi` en libros ya existentes.
 * 2) Inserta automáticamente los libros nuevos publicados en Bonga que aún no estaban en PubManager + vincula sus autores.
 */
export async function syncBooksWithBongaLive(maxPages = 6) {
  const admin = getArticlesServiceClient();

  // Fetch all existing books, faculties & official Cámara Colombiana del Libro ISBN master (Source of Truth!)
  const [{ data: existingBooks, error: bErr }, { data: faculties }, camlibroBlobRes] = await Promise.all([
    admin.from('books').select('id, title, isbn_digital, isbn_print, doi, repository_url, year_published, faculty_id, status'),
    admin.from('faculties').select('id, name'),
    admin.storage.from(ARTICLES_BUCKET).download(CAMLIBRO_STORE_PATH),
  ]);
  if (bErr) throw new Error(`Error leyendo libros en Supabase: ${bErr.message}`);

  // Build Source-of-Truth ISBN whitelist from Cámara Colombiana del Libro
  const validCamlibroIsbns = new Set<string>();
  if (!camlibroBlobRes.error && camlibroBlobRes.data) {
    try {
      const camMaster = JSON.parse(await camlibroBlobRes.data.text());
      for (const rec of camMaster?.records || []) {
        const clean = normalizeDigitsIsbn(rec?.ISBN);
        if (clean.length >= 10) validCamlibroIsbns.add(clean);
      }
    } catch {
      // ignore malformed cache
    }
  }

  const byIsbn = new Map<string, any>();
  const byTitle = new Map<string, any>();
  const byHandle = new Map<string, any>();

  for (const b of existingBooks || []) {
    const d1 = normalizeDigitsIsbn(b.isbn_digital);
    const d2 = normalizeDigitsIsbn(b.isbn_print);
    if (d1.length >= 10) byIsbn.set(d1, b);
    if (d2.length >= 10) byIsbn.set(d2, b);
    const tKey = normalizeBookTitle(b.title);
    if (tKey) byTitle.set(tKey, b);
    if (b.repository_url) byHandle.set(String(b.repository_url).trim().toLowerCase(), b);
  }

  // Fetch Bonga Libros pages (newest first, 100 per page -> up to 600 books covering all 470+ items!)
  const bongaBooks: BongaItemSummary[] = [];
  let totalElementsInBonga = 0;

  for (let page = 0; page < maxPages; page++) {
    const url = `${BONGA_BASE_URL}/discover/search/objects?scope=${BONGA_LIBROS_COMMUNITY_UUID}&size=100&page=${page}&sort=dc.date.accessioned,DESC`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'PubManagerUnisimon/2.0' },
      cache: 'no-store',
    });
    if (!res.ok) break;
    const json = await res.json();
    const sr = json?._embedded?.searchResult;
    totalElementsInBonga = Number(sr?.page?.totalElements || totalElementsInBonga);
    const objs = sr?._embedded?.objects || [];
    if (objs.length === 0) break;

    for (const o of objs) {
      const parsed = parseBongaObject(o);
      if (parsed) bongaBooks.push(parsed);
    }

    const totalPages = Number(sr?.page?.totalPages || 1);
    if (page + 1 >= totalPages) break;
  }

  let updatedExistingCount = 0;
  let newBooksInserted = 0;
  let skippedExternalCount = 0;
  const newlyAddedTitles: string[] = [];

  for (const item of bongaBooks) {
    const cleanDig = normalizeDigitsIsbn(item.isbnDigital);
    const cleanPrn = normalizeDigitsIsbn(item.isbnPrint);
    const tKey = normalizeBookTitle(item.title);
    const hKey = (item.handleUrl || '').toLowerCase();

    const digInCamlibro = cleanDig.length >= 10 && validCamlibroIsbns.has(cleanDig);
    const prnInCamlibro = cleanPrn.length >= 10 && validCamlibroIsbns.has(cleanPrn);
    const isVerifiedUnisimonIsbn = digInCamlibro || prnInCamlibro;

    const matched =
      (hKey && byHandle.get(hKey)) ||
      (cleanDig.length >= 10 && byIsbn.get(cleanDig)) ||
      (cleanPrn.length >= 10 && byIsbn.get(cleanPrn)) ||
      (tKey.length >= 12 && byTitle.get(tKey)) ||
      null;

    // Match faculty_id if Bonga metadata includes Faculty name
    let matchedFacultyId: string | null = null;
    if (item.facultyHint && faculties) {
      const fNorm = normalizeBookTitle(item.facultyHint);
      const foundFac = faculties.find((f: any) => fNorm.includes(normalizeBookTitle(f.name)) || normalizeBookTitle(f.name).includes(fNorm));
      if (foundFac) matchedFacultyId = foundFac.id;
    }

    if (matched) {
      const patch: Record<string, any> = {};
      if (!matched.repository_url && item.handleUrl) patch.repository_url = item.handleUrl;
      if (!matched.year_published && item.issuedYear) patch.year_published = item.issuedYear;
      // Solo asignar ISBN desde Bonga si está validado en la Cámara Colombiana del Libro
      if (!matched.isbn_digital && item.isbnDigital && digInCamlibro) patch.isbn_digital = item.isbnDigital;
      if (!matched.isbn_print && item.isbnPrint && prnInCamlibro) patch.isbn_print = item.isbnPrint;
      if (!matched.doi && item.doi) patch.doi = item.doi;
      if (!matched.faculty_id && matchedFacultyId) patch.faculty_id = matchedFacultyId;

      if (Object.keys(patch).length > 0) {
        patch.updated_at = new Date().toISOString();
        const { error: upErr } = await admin.from('books').update(patch).eq('id', matched.id);
        if (!upErr) {
          updatedExistingCount++;
          Object.assign(matched, patch);
        }
      }
    } else {
      // NUNCA crear libros nuevos automáticamente desde Bonga:
      // La inclusión de nuevas obras se realiza únicamente a petición expresa del administrador desde la bandeja de Cámara del Libro.
      skippedExternalCount++;
    }
  }

  return {
    syncedAt: new Date().toISOString(),
    totalBongaBooksChecked: bongaBooks.length,
    totalElementsInBonga,
    newBooksInserted,
    updatedExistingCount,
    skippedExternalCount,
    newlyAddedTitles: newlyAddedTitles.slice(0, 15),
  };
}
