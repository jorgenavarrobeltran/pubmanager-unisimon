import { getArticlesServiceClient } from './articlesCloudStore';
import { fetchAllPgRows } from './docentesRelationalEngine';
import { getScimagoStatusSummary } from './liveDataEngine';
import { loadGoogleScholarCloudStore } from './googleScholarEngine';
import { loadOjsEditorialStatsStore, loadScientiGroupsMetaStore } from './ojsAndScientiEngines';

async function loadAllCamlibroRecordsFromPg(): Promise<Array<Record<string, string>>> {
  const admin = getArticlesServiceClient();
  const rows = await fetchAllPgRows<any>(admin, 'camlibro_isbn_records', 'raw_record');
  return rows
    .map((r) => (r.raw_record && typeof r.raw_record === 'object' ? (r.raw_record as Record<string, string>) : null))
    .filter(Boolean) as Array<Record<string, string>>;
}

export interface CamlibroPairedExample {
  bookId: string;
  title: string;
  addedField: 'isbn_print' | 'isbn_digital';
  addedIsbn: string;
  siblingIsbn: string | null;
}

export interface CamlibroSyncSummary {
  updatedAt: string;
  source: string;
  totalRecords: number;
  directIsbnMatches: number;
  siblingPairedCount: number;
  enrichedBooksCount: number;
  unmatchedCount: number;
  pairedExamples: CamlibroPairedExample[];
}

export function normIsbn(s?: string | null): string {
  return String(s || '').replace(/[^0-9Xx]/g, '').toUpperCase();
}

function normBookTitle(s?: string | null): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isDigitalCamlibroRecord(rec: Record<string, string>): boolean {
  const pubType = String(rec['Tipo de publicación'] || '').toLowerCase();
  const prodFmt = String(rec['Formato del producto'] || '').toLowerCase();
  const soporte = String(rec['Tipo de soporte'] || '').toLowerCase();
  const medio = String(rec['Medio electrónico o digital'] || '').toLowerCase();

  if (pubType.includes('impreso') || pubType.includes('papel')) return false;
  if (
    pubType.includes('electr') ||
    pubType.includes('digital') ||
    pubType.includes('linea') ||
    pubType.includes('línea') ||
    prodFmt.includes('pdf') ||
    prodFmt.includes('epub') ||
    soporte.includes('digital') ||
    medio !== ''
  ) {
    return true;
  }
  return false;
}

/**
 * Parsea el archivo oficial `Libros ISBN.csv` exportado de la Cámara Colombiana del Libro.
 * Soporta delimitador `|` (estándar CamLibro) o `;`, reconstruyendo filas partidas por saltos de línea en reseñas.
 */
export function parseCamlibroCsvContent(rawText: string): Array<Record<string, string>> {
  const cleanText = String(rawText || '').replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n/);
  if (lines.length < 2) return [];

  const delimiter = lines[0].includes('|') ? '|' : ';';
  const headers = lines[0]
    .split(delimiter)
    .map((h) => h.replace(/^"|"$/g, '').trim())
    .filter(Boolean);

  if (!headers.some((h) => h.toUpperCase() === 'ISBN')) {
    throw new Error('El archivo CSV no contiene la columna oficial "ISBN" de la Cámara Colombiana del Libro.');
  }

  const rawRecords: string[] = [];
  for (let i = 1; i < lines.length; i++) {
    const ln = lines[i];
    if (!ln.trim()) continue;
    const trimmed = ln.replace(/^"/, '').trim();
    if (/^97[89][-\d]/.test(trimmed) || rawRecords.length === 0) {
      rawRecords.push(ln);
    } else {
      rawRecords[rawRecords.length - 1] += ' ' + ln;
    }
  }

  return rawRecords
    .map((ln) => {
      const cols = ln.split(delimiter);
      const obj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        obj[h] = String(cols[idx] || '').replace(/^"|"$/g, '').trim();
      });
      return obj;
    })
    .filter((o) => normIsbn(o.ISBN).length >= 10);
}

function buildMetadataPatchFromCamlibro(b: any, rec: Record<string, string>): Record<string, any> {
  const patch: Record<string, any> = {};
  if (!b.materia_dewey && rec['Materia']) patch.materia_dewey = rec['Materia'];
  if (!b.thema && rec['Thema']) patch.thema = rec['Thema'];
  if (!b.public_audience && rec['Público objetivo']) patch.public_audience = rec['Público objetivo'];
  if (!b.availability_status && (rec['Disponibilidad'] || rec['Estatus en el catálogo'])) {
    patch.availability_status = [rec['Disponibilidad'], rec['Estatus en el catálogo']].filter(Boolean).join(' - ');
  }
  if (!b.binding_type && rec['Tipo de encuadernación']) patch.binding_type = rec['Tipo de encuadernación'];
  if (!b.paper_type && rec['Tipo de papel']) patch.paper_type = rec['Tipo de papel'];
  if (!b.weight_grams && rec['Peso (gr)'] && !isNaN(Number(rec['Peso (gr)']))) {
    patch.weight_grams = Number(rec['Peso (gr)']);
  }
  if (!b.print_type && rec['Tipo de impresión']) patch.print_type = rec['Tipo de impresión'];
  if (!b.gramaje && rec['Gramaje']) patch.gramaje = rec['Gramaje'];
  if (!b.page_count && rec['No. páginas'] && Number(rec['No. páginas']) > 0) {
    patch.page_count = Number(rec['No. páginas']);
  }
  if (!b.ink_colors && rec['No. tintas']) patch.ink_colors = rec['No. tintas'];
  if (!b.size_dimensions && rec['Tamaño (anchoxalto)'] && rec['Tamaño (anchoxalto)'] !== 'x') {
    patch.size_dimensions = rec['Tamaño (anchoxalto)'];
  }
  if (!b.edition_number && rec['Número de edición'] && Number(rec['Número de edición']) > 0) {
    patch.edition_number = Number(rec['Número de edición']);
  }
  if (!b.publication_date && rec['Fecha de aparición']) patch.publication_date = rec['Fecha de aparición'];
  if (!b.isbn_request_date && rec['Fecha de solicitud']) patch.isbn_request_date = rec['Fecha de solicitud'];
  if (!b.camara_sello && rec['Sello editorial']) patch.camara_sello = rec['Sello editorial'];
  if (!b.language && rec['Idioma']) patch.language = rec['Idioma'];
  if (rec['Carácter Científico o Cultural'] === 'Sí' && !b.is_scientific_cultural) {
    patch.is_scientific_cultural = true;
  }
  if (!b.subtitle && rec['Subtítulo']) patch.subtitle = rec['Subtítulo'];
  return patch;
}

/**
 * Procesa `Libros ISBN.csv`, cruza por ISBN directo + empareja hermanos Impreso <-> Digital por título exacto,
 * enriquece metadatos en `books` y guarda el respaldo maestro en Supabase Storage.
 */
export async function importCamlibroCsvAndSync(csvContent: string): Promise<CamlibroSyncSummary> {
  const records = parseCamlibroCsvContent(csvContent);
  if (records.length === 0) {
    throw new Error('No se encontraron registros ISBN válidos en el archivo cargado.');
  }

  const admin = getArticlesServiceClient();
  const { data: allBooks, error: bErr } = await admin.from('books').select('*');
  if (bErr || !allBooks) {
    throw new Error(bErr?.message || 'Error consultando tabla books en Supabase');
  }

  const byIsbn = new Map<string, any>();
  const byTitle = new Map<string, any[]>();

  for (const b of allBooks) {
    if (b.isbn_digital) byIsbn.set(normIsbn(b.isbn_digital), b);
    if (b.isbn_print) byIsbn.set(normIsbn(b.isbn_print), b);

    const mainT = normBookTitle(b.title);
    const fullT = normBookTitle([b.title, b.subtitle].filter(Boolean).join(' '));
    if (mainT.length >= 12) {
      if (!byTitle.has(mainT)) byTitle.set(mainT, []);
      byTitle.get(mainT)!.push(b);
    }
    if (fullT.length >= 12 && fullT !== mainT) {
      if (!byTitle.has(fullT)) byTitle.set(fullT, []);
      byTitle.get(fullT)!.push(b);
    }
  }

  let directIsbnMatches = 0;
  let siblingPairedCount = 0;
  let unmatchedCount = 0;
  const pairedExamples: CamlibroPairedExample[] = [];
  const patchesById = new Map<string, Record<string, any>>();

  const queuePatch = (bookId: string, patch: Record<string, any>) => {
    if (Object.keys(patch).length === 0) return;
    const prev = patchesById.get(bookId) || {};
    patchesById.set(bookId, { ...prev, ...patch });
  };

  for (const rec of records) {
    const clean = normIsbn(rec.ISBN);
    const directBook = byIsbn.get(clean);
    if (directBook) {
      directIsbnMatches++;
      const metaPatch = buildMetadataPatchFromCamlibro(directBook, rec);
      Object.assign(directBook, metaPatch);
      queuePatch(directBook.id, metaPatch);
      continue;
    }

    // Paso 2: Emparejamiento Impreso <-> Digital por título exacto sin ambigüedad
    const recMain = normBookTitle(rec['Título']);
    const recFull = normBookTitle([rec['Título'], rec['Subtítulo']].filter(Boolean).join(' '));
    const candidates = byTitle.get(recFull) || byTitle.get(recMain) || [];
    const isDigital = isDigitalCamlibroRecord(rec);
    const targetField: 'isbn_digital' | 'isbn_print' = isDigital ? 'isbn_digital' : 'isbn_print';

    const validCandidates = candidates.filter((b) => !b[targetField]);
    if (validCandidates.length === 1) {
      const targetBook = validCandidates[0];
      const siblingIsbn = isDigital ? targetBook.isbn_print : targetBook.isbn_digital;
      const metaPatch = buildMetadataPatchFromCamlibro(targetBook, rec);
      metaPatch[targetField] = rec.ISBN;

      const willHaveDigital = Boolean(isDigital ? rec.ISBN : targetBook.isbn_digital);
      const willHavePrint = Boolean(!isDigital ? rec.ISBN : targetBook.isbn_print);
      if (willHaveDigital && willHavePrint && targetBook.format !== 'ambos') {
        metaPatch.format = 'ambos';
      }

      Object.assign(targetBook, metaPatch);
      byIsbn.set(clean, targetBook);
      queuePatch(targetBook.id, metaPatch);

      siblingPairedCount++;
      pairedExamples.push({
        bookId: targetBook.id,
        title: targetBook.title,
        addedField: targetField,
        addedIsbn: rec.ISBN,
        siblingIsbn: siblingIsbn || null,
      });
    } else {
      unmatchedCount++;
    }
  }

  const patchEntries = Array.from(patchesById.entries());
  let enrichedBooksCount = 0;
  for (let i = 0; i < patchEntries.length; i += 25) {
    const batch = patchEntries.slice(i, i + 25);
    const results = await Promise.all(
      batch.map(([id, patch]) => admin.from('books').update(patch).eq('id', id))
    );
    enrichedBooksCount += results.filter((r) => !r.error).length;
  }

  const updatedAt = new Date().toISOString();
  const masterPayload = {
    updatedAt,
    source: 'Cámara Colombiana del Libro (Libros ISBN.csv)',
    totalRecords: records.length,
    directIsbnMatches,
    siblingPairedCount,
    enrichedBooksCount,
    unmatchedCount,
    pairedExamples: pairedExamples.slice(0, 50),
    records,
  };

  const camRowsByIsbn = new Map<string, any>();
  for (const r of records) {
    const clean = normIsbn(r.ISBN);
    if (!clean) continue;
    const reqDate = r['Fecha Solicitud'] || r['Fecha'] || null;
    const yrMatch = String(reqDate || '').match(/\b(19|20)\d{2}\b/);
    camRowsByIsbn.set(clean, {
      isbn_clean: clean,
      isbn_raw: r.ISBN || clean,
      title: r['Título'] || r['Titulo'] || null,
      format_medium: r['Sustrato'] || r['Formato'] || null,
      request_date: reqDate,
      year_registered: yrMatch ? parseInt(yrMatch[0], 10) : null,
      authors_raw: r['Autores'] || r['Colaboradores'] || null,
      raw_record: r,
      updated_at: updatedAt,
    });
  }
  const camRows = Array.from(camRowsByIsbn.values());
  for (let i = 0; i < camRows.length; i += 200) {
    const { error } = await admin.from('camlibro_isbn_records').upsert(camRows.slice(i, i + 200), { onConflict: 'isbn_clean' });
    if (error) throw new Error(`Error guardando camlibro_isbn_records: ${error.message}`);
  }
  await admin.from('camlibro_sync_meta').upsert(
    {
      id: 'current',
      source: masterPayload.source,
      total_records: camRows.length,
      direct_isbn_matches: directIsbnMatches,
      sibling_paired_count: siblingPairedCount,
      enriched_books_count: enrichedBooksCount,
      unmatched_count: unmatchedCount,
      paired_examples: pairedExamples.slice(0, 50),
      updated_at: updatedAt,
    },
    { onConflict: 'id' }
  );

  return {
    updatedAt,
    source: masterPayload.source,
    totalRecords: records.length,
    directIsbnMatches,
    siblingPairedCount,
    enrichedBooksCount,
    unmatchedCount,
    pairedExamples: pairedExamples.slice(0, 25),
  };
}

export async function getCamlibroStatusSummary() {
  const admin = getArticlesServiceClient();
  const { data: meta, error } = await admin.from('camlibro_sync_meta').select('*').eq('id', 'current').maybeSingle();
  if (error || !meta || Number(meta.total_records || 0) === 0) {
    return {
      loaded: false,
      updatedAt: null,
      totalRecords: 0,
      directIsbnMatches: 0,
      siblingPairedCount: 0,
    };
  }
  return {
    loaded: true,
    updatedAt: meta.updated_at || null,
    totalRecords: Number(meta.total_records || 0),
    directIsbnMatches: Number(meta.direct_isbn_matches || 0),
    siblingPairedCount: Number(meta.sibling_paired_count || 0),
    enrichedBooksCount: Number(meta.enriched_books_count || 0),
  };
}

/**
 * Devuelve el estado consolidado de las 7 bases de datos externas de PubManager
 * para el Centro de Sincronización en `/settings/sync` (100% desde tablas PostgreSQL).
 */
export async function getDataSyncHubStatus() {
  const admin = getArticlesServiceClient();

  const [
    { data: scopusCache },
    scholarStore,
    ojsStore,
    scientiStore,
    scimagoStatus,
    camlibroStatus,
    booksCountRes,
    bongaBooksCountRes,
    bothIsbnBooksRes,
    journalArticlesCountRes,
  ] = await Promise.all([
    admin.from('scopus_benchmark_cache').select('*').eq('id', 'current').maybeSingle(),
    loadGoogleScholarCloudStore(),
    loadOjsEditorialStatsStore(),
    loadScientiGroupsMetaStore(),
    getScimagoStatusSummary(),
    getCamlibroStatusSummary(),
    admin.from('books').select('id', { count: 'exact', head: true }),
    admin.from('books').select('id', { count: 'exact', head: true }).not('repository_url', 'is', null),
    admin.from('books').select('id', { count: 'exact', head: true }).not('isbn_digital', 'is', null).not('isbn_print', 'is', null),
    admin.from('journal_articles').select('id', { count: 'exact', head: true }),
  ]);

  let scopusUpdatedAt: string | null = null;
  let scopusTotalDocs = 0;
  let scopusCurrentYearDocs = 0;
  if (scopusCache) {
    scopusUpdatedAt = scopusCache.synced_at || null;
    scopusTotalDocs = Number(scopusCache.total_all_years || scopusCache.total_2020_2026 || 0);
    const yr = String(new Date().getFullYear());
    scopusCurrentYearDocs = Number((scopusCache.yearly_totals as any)?.[yr] || 0);
  }

  const ojsEntries = Object.values(ojsStore || {}) as any[];
  const ojsUpdatedAt = ojsEntries.length > 0 ? ojsEntries[0]?.syncedAt || ojsEntries[0]?.updatedAt || null : null;

  const scientiEntries = Object.values(scientiStore || {}) as any[];
  const scientiUpdatedAt =
    (scientiStore as any)?._updatedAt ||
    (scientiEntries.length > 0 ? scientiEntries[0]?.syncedAt || scientiEntries[0]?.updatedAt || null : null);

  return {
    checkedAt: new Date().toISOString(),
    connectors: {
      scopus: {
        updatedAt: scopusUpdatedAt,
        totalDocs: scopusTotalDocs,
        currentYearDocs: scopusCurrentYearDocs,
      },
      googleScholar: {
        updatedAt: scholarStore?.updatedAt || null,
        providerMode: scholarStore?.providerMode || 'direct_public_profile',
        journalsCount: Object.keys(scholarStore?.journals || {}).length,
      },
      ojs: {
        updatedAt: ojsUpdatedAt,
        journalsSynced: ojsEntries.length,
        totalArticles: journalArticlesCountRes.count || 0,
      },
      bonga: {
        totalBooks: booksCountRes.count || 0,
        linkedToBonga: bongaBooksCountRes.count || 0,
        dualIsbnBooks: bothIsbnBooksRes.count || 0,
      },
      scienti: {
        updatedAt: scientiUpdatedAt,
        groupsCount: scientiEntries.filter((x) => x && typeof x === 'object' && (x.code || x.groupCode || x.leaderName)).length || scientiEntries.length,
      },
      scimago: scimagoStatus,
      camlibro: camlibroStatus,
    },
  };
}

/* ============================================================================
 * AUDITORÍA Y CONCILIACIÓN DE AUTORES / EDITORES / COMPILADORES (CamLibro vs DB)
 * ============================================================================ */

const IGNORED_TECHNICAL_ROLES = [
  'corrector',
  'disenador',
  'fotografo',
  'ilustrador',
  'prologuista',
  'asistido por',
];

function normPersonText(s?: string | null): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normPhoneticPerson(s?: string | null): string {
  return normPersonText(s).replace(/z/g, 's');
}

function smallEditDistance(a: string, b: string, maxDist = 2): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
      if (dp[i][j] < rowMin) rowMin = dp[i][j];
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[m][n];
}

export function mapCamlibroRoleToDbRole(rawRole?: string | null): string {
  const s = normPersonText(rawRole || 'autor');
  if (s.includes('compilad')) return 'Compilador';
  if (s.includes('coordinad')) return 'Coordinador';
  if (s.includes('editor') || s.includes('director')) return 'Editor';
  if (s.includes('traduct')) return 'Traductor';
  return 'Autor';
}

function canonicalRoleBucket(role?: string | null): string {
  const s = normPersonText(role || 'autor');
  if (s.includes('compilad')) return 'compilador';
  if (s.includes('coordinad')) return 'coordinador';
  if (s.includes('editor') || s.includes('director')) return 'editor';
  if (s.includes('colaborad')) return 'colaborador';
  if (s.includes('traduct')) return 'traductor';
  return 'autor';
}

export interface ParsedCamlibroCollaborator {
  rawName: string;
  fullName: string;
  firstNames: string;
  lastNames: string;
  country: string;
  camRole: string;
  mappedRole: string;
}

export function parseCamlibroCollaborators(raw?: string | null): ParsedCamlibroCollaborator[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((entry) => {
      const segs = entry.split('/').map((s) => s.trim());
      const rawName = segs[0] || '';
      const country = segs[1] || '';
      const camRole = segs[2] || 'Autor';
      let fullName = rawName;
      let lastNames = '';
      let firstNames = '';
      if (rawName.includes(',')) {
        const [ln, fn] = rawName.split(',').map((x) => x.trim());
        lastNames = ln || '';
        firstNames = fn || '';
        fullName = `${firstNames} ${lastNames}`.trim();
      }
      return {
        rawName,
        fullName: fullName.replace(/\s+/g, ' ').trim(),
        firstNames,
        lastNames,
        country,
        camRole,
        mappedRole: mapCamlibroRoleToDbRole(camRole),
      };
    })
    .filter((c) => {
      if (!c.fullName || /^varios(\s+autores)?$/i.test(c.fullName)) return false;
      const nr = normPersonText(c.camRole);
      if (IGNORED_TECHNICAL_ROLES.some((tech) => nr.includes(tech))) return false;
      return true;
    });
}

export function personNamesMatch(
  cam: { fullName: string; lastNames?: string },
  dbFullName: string
): boolean {
  const nCam = normPhoneticPerson(cam.fullName);
  const nDb = normPhoneticPerson(dbFullName);
  if (!nCam || !nDb) return false;
  if (nCam === nDb) return true;

  const minLen = Math.min(nCam.length, nDb.length);
  if (minLen >= 12 && smallEditDistance(nCam, nDb, 2) <= 2) return true;
  if (minLen >= 8 && smallEditDistance(nCam, nDb, 1) <= 1) return true;

  const rawCamTokens = nCam.split(' ').filter((t) => t.length >= 2);
  const rawDbTokens = nDb.split(' ').filter((t) => t.length >= 2);
  const tCam = Array.from(new Set(rawCamTokens));
  const tDb = Array.from(new Set(rawDbTokens));
  if (tCam.length === 0 || tDb.length === 0) return false;

  const shorter = tCam.length <= tDb.length ? tCam : tDb;
  const longerSet = new Set(tCam.length <= tDb.length ? tDb : tCam);
  const hits = shorter.filter((t) => longerSet.has(t)).length;

  // Require first given name OR primary surname anchor so two people sharing only given names never collide
  const firstNameMatches = rawCamTokens[0] === rawDbTokens[0];
  const lastTokenMatches = rawCamTokens[rawCamTokens.length - 1] === rawDbTokens[rawDbTokens.length - 1];
  const explicitSurname = normPhoneticPerson((cam.lastNames || '').split(/\s+/)[0]);
  const surnameAnchorOk = explicitSurname ? longerSet.has(explicitSurname) || nDb.includes(explicitSurname) : lastTokenMatches;

  if (shorter.length >= 2 && hits === shorter.length && (firstNameMatches || surnameAnchorOk)) return true;
  if (shorter.length >= 3 && hits >= shorter.length - 1 && firstNameMatches && surnameAnchorOk) {
    return true;
  }
  return false;
}

export interface BookCollaboratorAuditItem {
  bookId: string;
  title: string;
  year: number | null;
  isbnDigital: string | null;
  isbnPrint: string | null;
  numChapters: number;
  status: 'exact' | 'zero_in_db' | 'missing_in_db' | 'extra_in_db' | 'mixed_diff' | 'role_diff';
  camCollaborators: Array<{
    fullName: string;
    camRole: string;
    mappedRole: string;
    state: 'matched' | 'in_chapter_only' | 'missing';
  }>;
  dbAuthors: Array<{
    linkId: string;
    personId: string;
    fullName: string;
    cedula: string | null;
    role: string;
    state: 'matched' | 'dual_role_valid' | 'role_diff' | 'extra' | 'duplicate_in_db';
    expectedRole?: string;
  }>;
  chapterAuthorsCount: number;
  missingCompletelyCount: number;
  inChaptersOnlyCount: number;
  extraInDbCount: number;
  duplicateSameRoleCount: number;
  roleDiffCount: number;
}

export async function auditCamlibroCollaboratorsLive() {
  const admin = getArticlesServiceClient();
  const records = await loadAllCamlibroRecordsFromPg();
  if (records.length === 0) {
    throw new Error('Aún no existen registros en la tabla camlibro_isbn_records. Sube primero Libros ISBN.csv.');
  }

  const camByIsbn = new Map<string, Record<string, string>>();
  for (const r of records) {
    if (r.ISBN) camByIsbn.set(normIsbn(r.ISBN), r);
  }

  const { data: books } = await admin
    .from('books')
    .select('id, title, isbn_digital, isbn_print, year_published, num_chapters')
    .order('year_published', { ascending: false, nullsFirst: false });

  // Fetch all book_authors with people
  const allBookAuthors: any[] = [];
  let offset = 0;
  while (true) {
    const { data } = await admin
      .from('book_authors')
      .select('id, book_id, person_id, role, author_order, people(full_name, cedula)')
      .range(offset, offset + 999);
    if (!data || data.length === 0) break;
    allBookAuthors.push(...data);
    if (data.length < 1000) break;
    offset += 1000;
  }

  // Fetch all book_chapters & chapter_authors so compilatory books know who is already in chapters
  const allChapters: Array<{ id: string; book_id: string }> = [];
  let chOff = 0;
  while (true) {
    const { data } = await admin.from('book_chapters').select('id, book_id').range(chOff, chOff + 999);
    if (!data || data.length === 0) break;
    allChapters.push(...data);
    if (data.length < 1000) break;
    chOff += 1000;
  }
  const bookIdByChapterId = new Map<string, string>();
  const chapterCountByBook = new Map<string, number>();
  for (const ch of allChapters) {
    bookIdByChapterId.set(ch.id, ch.book_id);
    chapterCountByBook.set(ch.book_id, (chapterCountByBook.get(ch.book_id) || 0) + 1);
  }

  const allChapterAuthors: any[] = [];
  let caOff = 0;
  while (true) {
    const { data } = await admin
      .from('chapter_authors')
      .select('chapter_id, person_id, people(full_name)')
      .range(caOff, caOff + 999);
    if (!data || data.length === 0) break;
    allChapterAuthors.push(...data);
    if (data.length < 1000) break;
    caOff += 1000;
  }

  const chapterPeopleByBook = new Map<string, string[]>();
  for (const ca of allChapterAuthors) {
    const bId = bookIdByChapterId.get(ca.chapter_id);
    const fName = ca.people?.full_name;
    if (!bId || !fName) continue;
    if (!chapterPeopleByBook.has(bId)) chapterPeopleByBook.set(bId, []);
    const list = chapterPeopleByBook.get(bId)!;
    if (!list.includes(fName)) list.push(fName);
  }

  const dbAuthorsByBook = new Map<string, any[]>();
  for (const a of allBookAuthors) {
    if (!dbAuthorsByBook.has(a.book_id)) dbAuthorsByBook.set(a.book_id, []);
    dbAuthorsByBook.get(a.book_id)!.push({
      linkId: a.id,
      personId: a.person_id,
      fullName: a.people?.full_name || '',
      cedula: a.people?.cedula || null,
      role: a.role || 'Autor',
    });
  }

  const items: BookCollaboratorAuditItem[] = [];

  for (const b of books || []) {
    const recDig = b.isbn_digital ? camByIsbn.get(normIsbn(b.isbn_digital)) : null;
    const recPrn = b.isbn_print ? camByIsbn.get(normIsbn(b.isbn_print)) : null;
    if (!recDig && !recPrn) continue;

    // Merge collaborators across digital + print ISBNs preserving distinct roles per person (e.g. Editor + Autor)
    const mergedCam: ParsedCamlibroCollaborator[] = [];
    for (const rec of [recDig, recPrn].filter(Boolean) as Array<Record<string, string>>) {
      for (const c of parseCamlibroCollaborators(rec['Colaboradores'])) {
        const cBucket = canonicalRoleBucket(c.mappedRole);
        const existingSameRole = mergedCam.find(
          (ex) => personNamesMatch(c, ex.fullName) && canonicalRoleBucket(ex.mappedRole) === cBucket
        );
        if (!existingSameRole) {
          mergedCam.push(c);
        }
      }
    }
    if (mergedCam.length === 0) continue;

    // Sort rawDbList so entries WITH cedula come before entries without cedula (so duplicates mark the cedula-less copy!)
    const rawDbList = [...(dbAuthorsByBook.get(b.id) || [])].sort(
      (x, y) => (y.cedula ? 1 : 0) - (x.cedula ? 1 : 0)
    );
    const chNames = chapterPeopleByBook.get(b.id) || [];
    const matchedDbIndices = new Set<number>();
    const matchedCamIndices = new Set<number>();
    const roleDiffByDbIdx = new Map<number, string>();

    // Pass 1: Exact person + exact role bucket match
    mergedCam.forEach((camC, camIdx) => {
      const cBucket = canonicalRoleBucket(camC.mappedRole);
      const dbIdx = rawDbList.findIndex(
        (dbA, idx) =>
          !matchedDbIndices.has(idx) &&
          personNamesMatch(camC, dbA.fullName) &&
          canonicalRoleBucket(dbA.role) === cBucket
      );
      if (dbIdx !== -1) {
        matchedCamIndices.add(camIdx);
        matchedDbIndices.add(dbIdx);
      }
    });

    // Pass 2: Same person with different role (when unmatched on both sides)
    mergedCam.forEach((camC, camIdx) => {
      if (matchedCamIndices.has(camIdx)) return;
      const dbIdx = rawDbList.findIndex(
        (dbA, idx) => !matchedDbIndices.has(idx) && personNamesMatch(camC, dbA.fullName)
      );
      if (dbIdx !== -1) {
        matchedCamIndices.add(camIdx);
        matchedDbIndices.add(dbIdx);
        if (canonicalRoleBucket(rawDbList[dbIdx].role) !== canonicalRoleBucket(camC.mappedRole)) {
          roleDiffByDbIdx.set(dbIdx, camC.mappedRole);
        }
      }
    });

    const camOut: BookCollaboratorAuditItem['camCollaborators'] = mergedCam.map((camC, camIdx) => {
      if (matchedCamIndices.has(camIdx)) {
        return {
          fullName: camC.fullName,
          camRole: camC.camRole,
          mappedRole: camC.mappedRole,
          state: 'matched',
        };
      }
      // Also check if this person is already matched in DB under a complementary role (e.g. CamLibro has Autor + Editor, DB has Editor + chapter Author)
      const inChapter = chNames.some((cn) => personNamesMatch(camC, cn));
      const alreadyInDbOtherRole = rawDbList.some((dbA) => personNamesMatch(camC, dbA.fullName));
      return {
        fullName: camC.fullName,
        camRole: camC.camRole,
        mappedRole: camC.mappedRole,
        state: inChapter || (alreadyInDbOtherRole && canonicalRoleBucket(camC.mappedRole) === 'autor')
          ? 'in_chapter_only'
          : 'missing',
      };
    });

    // Classify DB rows: distinguish legitimate Dual Role (Autor + Editor/Compilador) vs TRUE Same-Role Duplicate!
    const seenPersonRoleInDb = new Set<string>();
    const dbOut: BookCollaboratorAuditItem['dbAuthors'] = rawDbList.map((dbA, idx) => {
      const rBucket = canonicalRoleBucket(dbA.role);
      const normKey = `${normPersonText(dbA.fullName)}__${rBucket}`;
      const isSameRoleDup = seenPersonRoleInDb.has(normKey);
      seenPersonRoleInDb.add(normKey);

      if (isSameRoleDup) {
        return {
          ...dbA,
          state: 'duplicate_in_db',
        };
      }

      if (matchedDbIndices.has(idx)) {
        const expected = roleDiffByDbIdx.get(idx);
        return {
          ...dbA,
          state: expected ? 'role_diff' : 'matched',
          expectedRole: expected,
        };
      }

      // Check if this same person matched CamLibro under a DIFFERENT role (e.g. Editor/Compilador + Autor -> legitimate dual role!)
      const hasOtherMatchedRoleForSamePerson = rawDbList.some(
        (other, otherIdx) =>
          otherIdx !== idx &&
          matchedDbIndices.has(otherIdx) &&
          personNamesMatch({ fullName: dbA.fullName }, other.fullName) &&
          canonicalRoleBucket(other.role) !== rBucket
      );

      if (hasOtherMatchedRoleForSamePerson) {
        return {
          ...dbA,
          state: 'dual_role_valid',
        };
      }

      return {
        ...dbA,
        state: 'extra',
      };
    });

    const missingCompletelyCount = camOut.filter((c) => c.state === 'missing').length;
    const inChaptersOnlyCount = camOut.filter((c) => c.state === 'in_chapter_only').length;
    const duplicateSameRoleCount = dbOut.filter((d) => d.state === 'duplicate_in_db').length;
    const extraInDbCount = dbOut.filter((d) => d.state === 'extra' || d.state === 'duplicate_in_db').length;
    const roleDiffCount = dbOut.filter((d) => d.state === 'role_diff').length;

    let status: BookCollaboratorAuditItem['status'] = 'exact';
    if (rawDbList.length === 0 && missingCompletelyCount > 0) {
      status = 'zero_in_db';
    } else if (missingCompletelyCount > 0 && extraInDbCount > 0) {
      status = 'mixed_diff';
    } else if (missingCompletelyCount > 0) {
      status = 'missing_in_db';
    } else if (extraInDbCount > 0) {
      status = 'extra_in_db';
    } else if (roleDiffCount > 0) {
      status = 'role_diff';
    }

    items.push({
      bookId: b.id,
      title: b.title,
      year: b.year_published ?? null,
      isbnDigital: b.isbn_digital ?? null,
      isbnPrint: b.isbn_print ?? null,
      numChapters: chapterCountByBook.get(b.id) || b.num_chapters || 0,
      status,
      camCollaborators: camOut,
      dbAuthors: dbOut,
      chapterAuthorsCount: chNames.length,
      missingCompletelyCount,
      inChaptersOnlyCount,
      extraInDbCount,
      duplicateSameRoleCount,
      roleDiffCount,
    });
  }

  const counts = {
    totalCrossedBooks: items.length,
    exact: items.filter((i) => i.status === 'exact').length,
    zeroInDb: items.filter((i) => i.status === 'zero_in_db').length,
    missingInDb: items.filter((i) => i.status === 'missing_in_db').length,
    extraInDb: items.filter((i) => i.status === 'extra_in_db').length,
    mixedDiff: items.filter((i) => i.status === 'mixed_diff').length,
    roleDiff: items.filter((i) => i.status === 'role_diff').length,
  };

  const { data: camMeta } = await admin.from('camlibro_sync_meta').select('updated_at').eq('id', 'current').maybeSingle();

  return {
    auditedAt: new Date().toISOString(),
    camlibroUpdatedAt: camMeta?.updated_at || null,
    counts,
    items,
  };
}

/**
 * Concilia de forma controlada un libro en `book_authors` frente a los registros oficiales de Cámara del Libro:
 * - `add_missing`: vincula en `book_authors` las personas faltantes (reutilizando `people` existente si coincide el nombre).
 * - `sync_roles`: actualiza `role` en `book_authors` según el rol oficial en Cámara del Libro (`Compilador`, `Editor`, `Coordinador`, `Autor`).
 * - `remove_link`: elimina un vínculo específico sobrante o duplicado en `book_authors`.
 */
export async function reconcileBookCollaboratorsWithCamlibro(params: {
  bookId: string;
  mode: 'add_missing' | 'sync_roles' | 'remove_link';
  linkId?: string;
}) {
  const admin = getArticlesServiceClient();
  const { bookId, mode, linkId } = params;

  if (mode === 'remove_link') {
    if (!linkId) throw new Error('Debe indicar el linkId a desvincular.');
    await admin.from('book_authors').delete().eq('id', linkId).eq('book_id', bookId);
    const { count } = await admin.from('book_authors').select('id', { count: 'exact', head: true }).eq('book_id', bookId);
    await admin.from('books').update({ num_authors: count || 0 }).eq('id', bookId);
    return { ok: true, mode, bookId, newAuthorCount: count || 0 };
  }

  const audit = await auditCamlibroCollaboratorsLive();
  const item = audit.items.find((x) => x.bookId === bookId);
  if (!item) {
    throw new Error('No se encontró el libro en el cruce con Cámara del Libro.');
  }

  if (mode === 'sync_roles') {
    const toUpdate = item.dbAuthors.filter((d) => d.state === 'role_diff' && d.expectedRole);
    for (const d of toUpdate) {
      await admin.from('book_authors').update({ role: d.expectedRole }).eq('id', d.linkId);
    }
    return { ok: true, mode, bookId, updatedRoles: toUpdate.length };
  }

  if (mode === 'add_missing') {
    const missingList = item.camCollaborators.filter((c) => c.state === 'missing');
    if (missingList.length === 0) {
      return { ok: true, mode, bookId, addedCount: 0 };
    }

    // Load all people once (preferring records WITH cedula first) to match normalized names
    const allPeople: Array<{ id: string; full_name: string; cedula?: string | null }> = [];
    let pOff = 0;
    while (true) {
      const { data } = await admin.from('people').select('id, full_name, cedula').range(pOff, pOff + 999);
      if (!data || data.length === 0) break;
      allPeople.push(...data);
      if (data.length < 1000) break;
      pOff += 1000;
    }
    allPeople.sort((a, b) => (b.cedula ? 1 : 0) - (a.cedula ? 1 : 0));

    let orderCursor = item.dbAuthors.length + 1;
    let addedCount = 0;

    for (const m of missingList) {
      let existingPerson = allPeople.find((p) => normPersonText(p.full_name) === normPersonText(m.fullName));
      if (!existingPerson) {
        existingPerson = allPeople.find((p) => personNamesMatch({ fullName: m.fullName }, p.full_name));
      }

      let personId = existingPerson?.id || null;
      if (!personId) {
        const { data: createdPerson, error: pErr } = await admin
          .from('people')
          .insert({
            full_name: m.fullName,
            institution: 'Universidad Simón Bolívar',
          })
          .select('id, full_name, cedula')
          .single();
        if (!pErr && createdPerson) {
          personId = createdPerson.id;
          allPeople.push(createdPerson);
        }
      }

      if (personId) {
        // Allow same person to hold multiple DIFFERENT roles (e.g. Editor + Autor), only block same role duplicate
        const targetBucket = canonicalRoleBucket(m.mappedRole);
        const alreadyHasSameRole = item.dbAuthors.some(
          (d) =>
            (d.personId === personId || personNamesMatch({ fullName: m.fullName }, d.fullName)) &&
            canonicalRoleBucket(d.role) === targetBucket
        );
        if (!alreadyHasSameRole) {
          const { error: insErr } = await admin.from('book_authors').insert({
            book_id: bookId,
            person_id: personId,
            role: m.mappedRole,
            author_order: orderCursor++,
          });
          if (!insErr) addedCount++;
        }
      }
    }

    const { count } = await admin.from('book_authors').select('id', { count: 'exact', head: true }).eq('book_id', bookId);
    await admin.from('books').update({ num_authors: count || 0 }).eq('id', bookId);
    return { ok: true, mode, bookId, addedCount, newAuthorCount: count || 0 };
  }

  throw new Error(`Modo de conciliación no soportado: ${mode}`);
}

/**
 * Agrega en bloque a PubManager TODOS los autores, editores, compiladores y coordinadores
 * que figuran en la Cámara Colombiana del Libro y faltan en los libros cruzados por ISBN,
 * reutilizando personas existentes en `people` (priorizando registros con cédula) y respetando doble rol.
 */
export async function reconcileAllMissingCollaboratorsFromCamlibro() {
  const admin = getArticlesServiceClient();
  const audit = await auditCamlibroCollaboratorsLive();
  const targetItems = audit.items.filter((it) => it.missingCompletelyCount > 0);

  if (targetItems.length === 0) {
    return {
      ok: true,
      booksUpdated: 0,
      newPeopleCreated: 0,
      authorLinksInserted: 0,
    };
  }

  // 1. Load all existing people once (sorted with cedula first)
  const allPeople: Array<{ id: string; full_name: string; cedula?: string | null }> = [];
  let pOff = 0;
  while (true) {
    const { data } = await admin.from('people').select('id, full_name, cedula').range(pOff, pOff + 999);
    if (!data || data.length === 0) break;
    allPeople.push(...data);
    if (data.length < 1000) break;
    pOff += 1000;
  }
  allPeople.sort((a, b) => (b.cedula ? 1 : 0) - (a.cedula ? 1 : 0));

  const byExactPhonetic = new Map<string, { id: string; full_name: string; cedula?: string | null }>();
  for (const p of allPeople) {
    const k = normPhoneticPerson(p.full_name);
    if (k && !byExactPhonetic.has(k)) byExactPhonetic.set(k, p);
  }

  const findExistingPerson = (fullName: string) => {
    const k = normPhoneticPerson(fullName);
    if (!k) return null;
    const direct = byExactPhonetic.get(k);
    if (direct) return direct;
    const fuzzy = allPeople.find((p) => personNamesMatch({ fullName }, p.full_name));
    if (fuzzy) {
      byExactPhonetic.set(k, fuzzy);
      return fuzzy;
    }
    return null;
  };

  // 2. Collect unique genuinely new people to insert first
  const missingNamesToCreate = new Map<string, string>(); // phoneticKey -> display fullName
  for (const item of targetItems) {
    for (const m of item.camCollaborators) {
      if (m.state !== 'missing') continue;
      const k = normPhoneticPerson(m.fullName);
      if (!k) continue;
      if (!findExistingPerson(m.fullName) && !missingNamesToCreate.has(k)) {
        missingNamesToCreate.set(k, m.fullName);
      }
    }
  }

  let newPeopleCreated = 0;
  const newPeoplePayloads = Array.from(missingNamesToCreate.values()).map((fullName) => ({
    full_name: fullName,
    institution: 'Universidad Simón Bolívar',
  }));

  for (let i = 0; i < newPeoplePayloads.length; i += 100) {
    const chunk = newPeoplePayloads.slice(i, i + 100);
    const { data: inserted, error } = await admin.from('people').insert(chunk).select('id, full_name, cedula');
    if (!error && inserted) {
      newPeopleCreated += inserted.length;
      for (const p of inserted) {
        allPeople.push(p);
        const k = normPhoneticPerson(p.full_name);
        if (k && !byExactPhonetic.has(k)) byExactPhonetic.set(k, p);
      }
    } else {
      for (const singlePerson of chunk) {
        const { data: oneP, error: oneErr } = await admin
          .from('people')
          .insert(singlePerson)
          .select('id, full_name, cedula')
          .single();
        if (!oneErr && oneP) {
          newPeopleCreated++;
          allPeople.push(oneP);
          const k = normPhoneticPerson(oneP.full_name);
          if (k && !byExactPhonetic.has(k)) byExactPhonetic.set(k, oneP);
        }
      }
    }
  }

  // 3. Build all missing book_authors rows (respecting dual roles while preventing same-role duplicates)
  const linksToInsert: Array<{ book_id: string; person_id: string; role: string; author_order: number }> = [];
  const touchedBookIds = new Set<string>();

  for (const item of targetItems) {
    let orderCursor = item.dbAuthors.length + 1;
    const existingRoleKeys = new Set<string>(
      item.dbAuthors.map((d) => `${normPhoneticPerson(d.fullName)}__${canonicalRoleBucket(d.role)}`)
    );
    const existingPersonRoleIds = new Set<string>(
      item.dbAuthors.map((d) => `${d.personId}__${canonicalRoleBucket(d.role)}`)
    );

    for (const m of item.camCollaborators) {
      if (m.state !== 'missing') continue;
      const person = findExistingPerson(m.fullName);
      if (!person) continue;

      const rBucket = canonicalRoleBucket(m.mappedRole);
      const nameRoleKey = `${normPhoneticPerson(m.fullName)}__${rBucket}`;
      const idRoleKey = `${person.id}__${rBucket}`;
      if (existingRoleKeys.has(nameRoleKey) || existingPersonRoleIds.has(idRoleKey)) continue;

      existingRoleKeys.add(nameRoleKey);
      existingPersonRoleIds.add(idRoleKey);
      touchedBookIds.add(item.bookId);

      linksToInsert.push({
        book_id: item.bookId,
        person_id: person.id,
        role: m.mappedRole,
        author_order: orderCursor++,
      });
    }
  }

  let authorLinksInserted = 0;
  for (let i = 0; i < linksToInsert.length; i += 100) {
    const chunk = linksToInsert.slice(i, i + 100);
    const { error } = await admin.from('book_authors').insert(chunk);
    if (!error) {
      authorLinksInserted += chunk.length;
    } else {
      for (const singleRow of chunk) {
        const { error: rowErr } = await admin.from('book_authors').insert(singleRow);
        if (!rowErr) authorLinksInserted++;
      }
    }
  }

  // 4. Refresh num_authors on all updated books
  const touchedList = Array.from(touchedBookIds);
  if (touchedList.length > 0) {
    const allCounts = new Map<string, number>();
    let off = 0;
    while (true) {
      const { data } = await admin.from('book_authors').select('book_id').range(off, off + 999);
      if (!data || data.length === 0) break;
      for (const r of data) {
        allCounts.set(r.book_id, (allCounts.get(r.book_id) || 0) + 1);
      }
      if (data.length < 1000) break;
      off += 1000;
    }

    for (let i = 0; i < touchedList.length; i += 30) {
      const batchIds = touchedList.slice(i, i + 30);
      await Promise.all(
        batchIds.map((bId) =>
          admin
            .from('books')
            .update({ num_authors: allCounts.get(bId) || 0 })
            .eq('id', bId)
        )
      );
    }
  }

  return {
    ok: true,
    booksUpdated: touchedList.length,
    newPeopleCreated,
    authorLinksInserted,
  };
}

/* ============================================================================
 * BANDEJA BAJO DEMANDA: OBRAS EN CÁMARA DEL LIBRO AÚN NO INCLUIDAS EN PUBMANAGER
 * (Con detección de Cartillas / Folletos por número de páginas, tipo y público)
 * ============================================================================ */

export interface PendingCamlibroWork {
  workKey: string;
  title: string;
  subtitle: string | null;
  year: number;
  requestDate: string | null;
  appearDate: string | null;
  isbnDigital: string | null;
  isbnPrint: string | null;
  pageCount: number | null;
  sizeDimensions: string | null;
  productType: string | null;
  materiaDewey: string | null;
  audience: string | null;
  coeditor: string | null;
  isScientificCultural: boolean;
  likelyCartilla: boolean;
  cartillaReasons: string[];
  collaborators: Array<{ fullName: string; mappedRole: string }>;
}

function groupPendingWorksFromMaster(
  records: Array<Record<string, string>>,
  existingIsbns: Set<string>,
  existingTitles: Set<string>
): { works: PendingCamlibroWork[]; rawRowsByKey: Map<string, Array<Record<string, string>>> } {
  const grouped = new Map<string, Array<Record<string, string>>>();

  for (const r of records) {
    const clean = normIsbn(r.ISBN);
    if (!clean || existingIsbns.has(clean)) continue;
    const tNorm = normBookTitle(r['Título']);
    if (tNorm && existingTitles.has(tNorm)) continue;

    const key = tNorm.length >= 8 ? `title__${tNorm}` : `isbn__${clean}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(r);
  }

  const works: PendingCamlibroWork[] = [];

  for (const [workKey, rows] of grouped.entries()) {
    let isbnDigital: string | null = null;
    let isbnPrint: string | null = null;
    let pageCount: number | null = null;
    let sizeDimensions: string | null = null;
    let productType: string | null = null;
    let subtitle: string | null = null;
    let requestDate: string | null = null;
    let appearDate: string | null = null;
    let materiaDewey: string | null = null;
    let audience: string | null = null;
    let coeditor: string | null = null;
    let isScientificCultural = false;

    const collabs: Array<{ fullName: string; mappedRole: string }> = [];

    for (const r of rows) {
      if (isDigitalCamlibroRecord(r)) {
        isbnDigital = isbnDigital || r.ISBN;
      } else {
        isbnPrint = isbnPrint || r.ISBN;
      }

      const pgs = Number(r['No. páginas'] || 0);
      if (pgs > 0 && (!pageCount || pgs > pageCount)) pageCount = pgs;
      if (!sizeDimensions && r['Tamaño (anchoxalto)'] && r['Tamaño (anchoxalto)'] !== 'x') {
        sizeDimensions = r['Tamaño (anchoxalto)'];
      }
      if (r['Tipo de producto'] && (!productType || productType === 'Libro')) {
        productType = r['Tipo de producto'];
      }
      if (!subtitle && r['Subtítulo']) subtitle = r['Subtítulo'];
      if (!requestDate && r['Fecha de solicitud']) requestDate = r['Fecha de solicitud'];
      if (!appearDate && r['Fecha de aparición']) appearDate = r['Fecha de aparición'];
      if (!materiaDewey && r['Materia']) materiaDewey = r['Materia'];
      if (!audience && r['Público objetivo']) audience = r['Público objetivo'];
      if (!coeditor && r['Coeditor']) coeditor = r['Coeditor'];
      if (r['Carácter Científico o Cultural'] === 'Sí') isScientificCultural = true;

      for (const c of parseCamlibroCollaborators(r['Colaboradores'])) {
        const cBucket = canonicalRoleBucket(c.mappedRole);
        if (
          !collabs.some(
            (ex) => personNamesMatch(c, ex.fullName) && canonicalRoleBucket(ex.mappedRole) === cBucket
          )
        ) {
          collabs.push({ fullName: c.fullName, mappedRole: c.mappedRole });
        }
      }
    }

    const title = rows[0]['Título'] || 'Sin título';
    const yearStr = (appearDate || requestDate || '').slice(0, 4);
    const year = /^\d{4}$/.test(yearStr) ? parseInt(yearStr, 10) : 0;

    // Heurística editorial para distinguir Libro vs. Cartilla / Folleto / Guía escolar
    const cartillaReasons: string[] = [];
    if (pageCount != null && pageCount < 49) {
      cartillaReasons.push(`${pageCount} págs. (< 49 págs. estándar UNESCO)`);
    }
    if (productType && /folleto|cuaderno|cartilla|plegable/i.test(productType)) {
      cartillaReasons.push(`Tipo: ${productType}`);
    }
    if (/cartilla|folleto|cuaderno|gu[ií]a pr[aá]ctica|\bondas\b/i.test(title)) {
      cartillaReasons.push('Título sugiere cartilla / proyecto Ondas');
    }
    if (audience && /preescolar|infantil|primaria|bachillerato/i.test(audience)) {
      cartillaReasons.push(`Público escolar (${audience})`);
    }

    works.push({
      workKey,
      title,
      subtitle,
      year,
      requestDate,
      appearDate,
      isbnDigital,
      isbnPrint,
      pageCount,
      sizeDimensions,
      productType: productType || (isbnPrint ? 'Libro' : 'Publicación electrónica'),
      materiaDewey,
      audience,
      coeditor,
      isScientificCultural,
      likelyCartilla: cartillaReasons.length > 0,
      cartillaReasons,
      collaborators: collabs,
    });
  }

  works.sort((a, b) => (b.requestDate || '').localeCompare(a.requestDate || ''));
  return { works, rawRowsByKey: grouped };
}

export async function listUnimportedCamlibroWorks() {
  const admin = getArticlesServiceClient();
  const [records, { data: allBooks }] = await Promise.all([
    loadAllCamlibroRecordsFromPg(),
    admin.from('books').select('id, title, isbn_digital, isbn_print'),
  ]);

  if (records.length === 0) {
    return { totalPending: 0, recent2020PlusCount: 0, works: [] as PendingCamlibroWork[] };
  }

  const existingIsbns = new Set<string>();
  const existingTitles = new Set<string>();
  for (const b of allBooks || []) {
    if (b.isbn_digital) existingIsbns.add(normIsbn(b.isbn_digital));
    if (b.isbn_print) existingIsbns.add(normIsbn(b.isbn_print));
    const tNorm = normBookTitle(b.title);
    if (tNorm.length >= 12) existingTitles.add(tNorm);
  }

  const { works } = groupPendingWorksFromMaster(records, existingIsbns, existingTitles);
  return {
    totalPending: works.length,
    recent2020PlusCount: works.filter((w) => w.year >= 2020).length,
    works,
  };
}

/**
 * Importa ÚNICAMENTE las obras seleccionadas manualmente por el Administrador desde la bandeja
 * de Cámara del Libro, creando su ficha unificada (ISBN Impreso + Digital) y vinculando autores/compiladores.
 */
export async function importSelectedCamlibroWorks(workKeys: string[]) {
  const requestedSet = new Set((workKeys || []).filter(Boolean));
  if (requestedSet.size === 0) {
    throw new Error('Debe seleccionar al menos una obra para importar.');
  }

  const admin = getArticlesServiceClient();
  const [records, { data: allBooks }] = await Promise.all([
    loadAllCamlibroRecordsFromPg(),
    admin.from('books').select('id, title, isbn_digital, isbn_print'),
  ]);
  if (records.length === 0) {
    throw new Error('No se encontraron registros maestros de Cámara del Libro en PostgreSQL.');
  }

  const existingIsbns = new Set<string>();
  const existingTitles = new Set<string>();
  for (const b of allBooks || []) {
    if (b.isbn_digital) existingIsbns.add(normIsbn(b.isbn_digital));
    if (b.isbn_print) existingIsbns.add(normIsbn(b.isbn_print));
    const tNorm = normBookTitle(b.title);
    if (tNorm.length >= 12) existingTitles.add(tNorm);
  }

  const { works, rawRowsByKey } = groupPendingWorksFromMaster(records, existingIsbns, existingTitles);
  const selectedWorks = works.filter((w) => requestedSet.has(w.workKey));

  if (selectedWorks.length === 0) {
    return { ok: true, importedBooks: 0, linkedCollaborators: 0 };
  }

  // Load people directory (preferring cedula records)
  const allPeople: Array<{ id: string; full_name: string; cedula?: string | null }> = [];
  let pOff = 0;
  while (true) {
    const { data } = await admin.from('people').select('id, full_name, cedula').range(pOff, pOff + 999);
    if (!data || data.length === 0) break;
    allPeople.push(...data);
    if (data.length < 1000) break;
    pOff += 1000;
  }
  allPeople.sort((a, b) => (b.cedula ? 1 : 0) - (a.cedula ? 1 : 0));

  let importedBooks = 0;
  let linkedCollaborators = 0;

  for (const w of selectedWorks) {
    const rawRows = rawRowsByKey.get(w.workKey) || [];
    const basePatch: Record<string, any> = {};
    for (const r of rawRows) {
      Object.assign(basePatch, buildMetadataPatchFromCamlibro(basePatch, r));
    }

    const insertBookPayload: Record<string, any> = {
      ...basePatch,
      title: w.title.slice(0, 500),
      subtitle: w.subtitle,
      book_type: 'libro_completo',
      edition_type: w.coeditor ? 'coedicion' : 'propio',
      isbn_digital: w.isbnDigital,
      isbn_print: w.isbnPrint,
      editorial: 'Ediciones Universidad Simón Bolívar',
      current_stage: 'publicacion',
      status: 'publicado',
      format: w.isbnDigital && w.isbnPrint ? 'ambos' : w.isbnPrint ? 'impreso' : 'digital',
      year_published: w.year > 0 ? w.year : new Date().getFullYear(),
      page_count: w.pageCount,
      num_authors: w.collaborators.length,
    };

    const { data: createdBook, error: insErr } = await admin
      .from('books')
      .insert(insertBookPayload)
      .select('id')
      .single();

    if (insErr || !createdBook?.id) continue;
    importedBooks++;

    let orderIdx = 1;
    for (const col of w.collaborators) {
      let person =
        allPeople.find((p) => normPhoneticPerson(p.full_name) === normPhoneticPerson(col.fullName)) ||
        allPeople.find((p) => personNamesMatch({ fullName: col.fullName }, p.full_name)) ||
        null;

      if (!person) {
        const { data: newP } = await admin
          .from('people')
          .insert({ full_name: col.fullName, institution: 'Universidad Simón Bolívar' })
          .select('id, full_name, cedula')
          .single();
        if (newP) {
          person = newP;
          allPeople.push(newP);
        }
      }

      if (person?.id) {
        const { error: linkErr } = await admin.from('book_authors').insert({
          book_id: createdBook.id,
          person_id: person.id,
          role: col.mappedRole,
          author_order: orderIdx++,
        });
        if (!linkErr) linkedCollaborators++;
      }
    }
  }

  return { ok: true, importedBooks, linkedCollaborators };
}
