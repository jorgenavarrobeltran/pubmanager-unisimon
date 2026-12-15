import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getArticlesServiceClient } from '@/lib/articlesCloudStore';
import { cleanDigits, fetchAllPgRows } from '@/lib/docentesRelationalEngine';
import { isExecutiveSupervisorRole } from '@/lib/roleAccessMatrix';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { OFFICIAL_17_SDGS } from '@/lib/sdgAndCnaEngine';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import { PUBLICACIONES_TEAM_MASTER } from '@/lib/unisimonTeamMaster';

export type MetrikApiScope =
  | 'read:books'
  | 'read:journals'
  | 'read:supports'
  | 'read:certificates'
  | 'read:quality_diff'
  | 'ingest:master_data';

export const ALL_METRIK_API_SCOPES: MetrikApiScope[] = [
  'read:books',
  'read:journals',
  'read:supports',
  'read:certificates',
  'read:quality_diff',
  'ingest:master_data',
];

export interface AuthenticatedMetrikCaller {
  ok: true;
  admin: SupabaseClient;
  authMode: 'api_key_db' | 'api_key_env' | 'admin_session';
  apiKeyId: string | null;
  partnerName: string;
  scopes: MetrikApiScope[];
}

export interface RejectedMetrikCaller {
  ok: false;
  status: number;
  error: string;
}

// In-memory per-instance sliding window counter (complements DB audit trail)
const rateWindowMap = new Map<string, { windowMinute: number; count: number }>();

export function hashApiKeySha256(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey.trim(), 'utf8').digest('hex');
}

export function generatePlaintextMetrikApiKey(): {
  plaintextKey: string;
  keyPrefix: string;
  keyHash: string;
} {
  const randomHex = crypto.randomBytes(24).toString('hex');
  const plaintextKey = `siged_mk_${randomHex}`;
  const keyPrefix = `${plaintextKey.slice(0, 17)}...${plaintextKey.slice(-4)}`;
  const keyHash = hashApiKeySha256(plaintextKey);
  return { plaintextKey, keyPrefix, keyHash };
}

function extractRawApiKey(req: NextRequest): string | null {
  const headerKey = req.headers.get('x-siged-api-key')?.trim();
  if (headerKey) return headerKey;
  const authHeader = req.headers.get('authorization')?.trim() || '';
  if (/^bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^bearer\s+/i, '').trim();
  }
  return null;
}

function checkRateLimit(bucketId: string, maxPerMinute: number): boolean {
  const nowMinute = Math.floor(Date.now() / 60_000);
  const entry = rateWindowMap.get(bucketId);
  if (!entry || entry.windowMinute !== nowMinute) {
    rateWindowMap.set(bucketId, { windowMinute: nowMinute, count: 1 });
    return true;
  }
  if (entry.count >= maxPerMinute) {
    return false;
  }
  entry.count += 1;
  return true;
}

export async function authenticateMetrikApiRequest(
  req: NextRequest,
  requiredScope?: MetrikApiScope
): Promise<AuthenticatedMetrikCaller | RejectedMetrikCaller> {
  const admin = getArticlesServiceClient();
  const rawKey = extractRawApiKey(req);

  // 1. Machine-to-Machine API Key flow
  if (rawKey) {
    const envFallbackKey = (process.env.SIGED_METRIK_API_KEY || '').trim();
    if (envFallbackKey && envFallbackKey.length >= 24 && rawKey === envFallbackKey) {
      if (!checkRateLimit('env:metrik', 180)) {
        return { ok: false, status: 429, error: 'Límite de peticiones por minuto excedido (180 req/min).' };
      }
      return {
        ok: true,
        admin,
        authMode: 'api_key_env',
        apiKeyId: null,
        partnerName: 'Metri-K Unisimón (ENV)',
        scopes: ALL_METRIK_API_SCOPES,
      };
    }

    const keyHash = hashApiKeySha256(rawKey);
    const { data: keyRow } = await admin
      .from('external_api_keys')
      .select('id, partner_name, scopes, rate_limit_per_minute, active, expires_at, revoked_at, total_calls')
      .eq('key_hash', keyHash)
      .maybeSingle();

    if (!keyRow || !keyRow.active || keyRow.revoked_at) {
      return {
        ok: false,
        status: 401,
        error: 'Llave API inválida o revocada. Solicita una credencial vigente al Departamento de Publicaciones (SIGED).',
      };
    }

    if (keyRow.expires_at && new Date(keyRow.expires_at).getTime() < Date.now()) {
      return {
        ok: false,
        status: 401,
        error: 'La llave API ha expirado. Solicita rotación de credencial en SIGED (/settings/metrik-api).',
      };
    }

    const limitPerMin = Math.max(10, Number(keyRow.rate_limit_per_minute || 120));
    if (!checkRateLimit(`key:${keyRow.id}`, limitPerMin)) {
      return {
        ok: false,
        status: 429,
        error: `Límite de velocidad excedido (${limitPerMin} peticiones/minuto).`,
      };
    }

    const scopes = (Array.isArray(keyRow.scopes) ? keyRow.scopes : []) as MetrikApiScope[];
    if (requiredScope && !scopes.includes(requiredScope)) {
      return {
        ok: false,
        status: 403,
        error: `La credencial no posee el alcance requerido: "${requiredScope}".`,
      };
    }

    // Non-blocking usage counter update
    void admin
      .from('external_api_keys')
      .update({
        last_used_at: new Date().toISOString(),
        total_calls: Number(keyRow.total_calls || 0) + 1,
      })
      .eq('id', keyRow.id)
      .then(() => {}, () => {});

    return {
      ok: true,
      admin,
      authMode: 'api_key_db',
      apiKeyId: String(keyRow.id),
      partnerName: String(keyRow.partner_name || 'Metri-K Unisimón'),
      scopes,
    };
  }

  // 2. Interactive Admin Session fallback (for testing directly from SIGED /settings/metrik-api)
  try {
    const sessionCaller = await resolveServerCaller(admin);
    const isAdmin =
      Boolean(sessionCaller?.active) &&
      (isExecutiveSupervisorRole(sessionCaller?.role) ||
        sessionCaller?.role === 'director');

    if (isAdmin && sessionCaller) {
      return {
        ok: true,
        admin,
        authMode: 'admin_session',
        apiKeyId: null,
        partnerName: `Sesión Admin SIGED (${sessionCaller.email || sessionCaller.role})`,
        scopes: ALL_METRIK_API_SCOPES,
      };
    }
  } catch {
    // Ignore cookie parse issues on external calls
  }

  return {
    ok: false,
    status: 401,
    error:
      'Autenticación requerida. Envía el encabezado "Authorization: Bearer siged_mk_..." o "X-SIGED-API-Key: siged_mk_...".',
  };
}

export async function logMetrikApiCall(params: {
  caller: AuthenticatedMetrikCaller;
  req: NextRequest;
  endpoint: string;
  statusCode: number;
  recordsCount: number;
  startedAtMs: number;
}): Promise<void> {
  const { caller, req, endpoint, statusCode, recordsCount, startedAtMs } = params;
  try {
    const ip =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      null;
    const qs = req.nextUrl.search ? req.nextUrl.search.slice(0, 240) : null;
    await caller.admin.from('external_api_audit_logs').insert({
      api_key_id: caller.apiKeyId,
      partner_name: caller.partnerName,
      method: req.method,
      endpoint,
      query_summary: qs,
      status_code: statusCode,
      records_count: recordsCount,
      duration_ms: Math.max(0, Date.now() - startedAtMs),
      ip_address: ip,
    });
  } catch {
    // Audit logging must never break primary API response
  }
}

export function metrikJsonWithCors(payload: unknown, status = 200): NextResponse {
  return NextResponse.json(payload, {
    status,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-SIGED-API-Key',
      'Cache-Control': 'no-store',
    },
  });
}

/* ============================================================================
 * CATÁLOGO DE PROPUESTA BILATERAL DE CALIDAD DE DATOS (METRI-K -> SIGED)
 * ============================================================================ */
export const METRIK_TO_SIGED_RECOMMENDED_APIS = [
  {
    datasetKind: 'researcher_contracts',
    priority: 'P0 · Crítico',
    title: '1. Maestro Contractual y Ventanas de Vinculación Docente (SI2 / Talento Humano)',
    suggestedEndpointFromMetrik: 'GET /api/v1/siged/researcher-contracts?updated_since=YYYY-MM-DD',
    pushToSigedEndpoint: 'POST /api/v1/metrik/ingest (dataset_kind = "researcher_contracts")',
    keyFields: [
      'doc_id (cédula canónica)',
      'legal_name',
      'email (@unisimon.edu.co)',
      'faculty (6 facultades oficiales)',
      'program (programa académico adscrito)',
      'campus (Barranquilla | Cúcuta)',
      'contract_status (ACTIVO | RETIRADO | LICENCIA)',
      'hire_date (fecha exacta de ingreso)',
      'termination_date (fecha exacta de retiro, si aplica)',
      'metrik_person_id',
    ],
    dataQualityImpactOnSiged:
      'Permite validar matemáticamente si la fecha de publicación (cover_date) de un artículo Scopus/OpenAlex cae dentro de la ventana laboral activa del investigador en Unisimón, completa el 100 % de programas académicos faltantes, reemplaza códigos sintéticos DOC-* y bloquea apoyos APC/ENAGO a personal desvinculado.',
  },
  {
    datasetKind: 'author_identifiers',
    priority: 'P0 · Crítico',
    title: '2. Diccionario Canónico de Identificadores Curados de Autor',
    suggestedEndpointFromMetrik: 'GET /api/v1/siged/author-identifiers',
    pushToSigedEndpoint: 'POST /api/v1/metrik/ingest (dataset_kind = "author_identifiers")',
    keyFields: [
      'doc_id',
      'orcid (0000-0000-0000-000X)',
      'cvlac_id (código Scienti / Minciencias)',
      'scopus_author_ids (array verificado sin homónimos)',
      'google_scholar_url',
      'verified_by_human (boolean)',
    ],
    dataQualityImpactOnSiged:
      'Elimina homónimos residuales, completa los ORCID y códigos CvLAC faltantes en el directorio docente y unifica investigadores que registraron dos cuentas ORCID distintas a lo largo de su carrera.',
  },
  {
    datasetKind: 'research_groups',
    priority: 'P1 · Alto',
    title: '3. Maestro Oficial de Grupos GrupLAC, Categorías Minciencias y Membresía Activa',
    suggestedEndpointFromMetrik: 'GET /api/v1/siged/research-groups',
    pushToSigedEndpoint: 'POST /api/v1/metrik/ingest (dataset_kind = "research_groups")',
    keyFields: [
      'code (ej. COL0012345)',
      'name (denominación exacta GrupLAC)',
      'category_2024 (A1 | A | B | C | Reconocido)',
      'faculty',
      'leader_doc_id',
      'active_member_doc_ids (array de cédulas vinculadas en la ventana)',
    ],
    dataQualityImpactOnSiged:
      'Homologa al 100 % la atribución por grupo y categoría Minciencias en Libros, Capítulos, Mentorías, Certificados Bibliográficos y Pagos APC, evitando nombres de grupo digitados manualmente.',
  },
  {
    datasetKind: 'funded_projects',
    priority: 'P1 · Alto',
    title: '4. Maestro de Proyectos de Investigación Financiados (SI2) y Rubros Editoriales',
    suggestedEndpointFromMetrik: 'GET /api/v1/siged/funded-projects',
    pushToSigedEndpoint: 'POST /api/v1/metrik/ingest (dataset_kind = "funded_projects")',
    keyFields: [
      'project_code (código interno SI2)',
      'title',
      'principal_investigator_doc_id',
      'co_investigator_doc_ids',
      'group_code',
      'status (EN_EJECUCION | CERRADO | PRORROGA)',
      'approved_apc_budget_cop',
      'approved_translation_budget_cop',
      'approved_book_budget_cop',
    ],
    dataQualityImpactOnSiged:
      'Valida en vivo en Ventanilla Docente (/solicitar) y en Libros cuando un manuscrito declara derivarse de un proyecto interno, cruzando inversión aprobada en SI2 contra productos publicados.',
  },
  {
    datasetKind: 'scival_scopus_reconciliation',
    priority: 'P2 · Estratégico',
    title: '5. Corte Oficial SciVal / SNIES / CNA para Conciliación Cero-Discrepancias',
    suggestedEndpointFromMetrik: 'GET /api/v1/siged/scival-cna-cut?year=2025',
    pushToSigedEndpoint: 'Comparación automática contra GET /api/v1/metrik/researchers-quality y /editorial-supports',
    keyFields: [
      'eid / doi / isbn',
      'reported_window (SNIES | CNA | QS | SCImago_Inst)',
      'assigned_faculty',
      'assigned_group_code',
      'attributed_doc_ids',
    ],
    dataQualityImpactOnSiged:
      'Garantiza que las cifras reportadas por el Departamento de Publicaciones (SIGED) y las reportadas por Metri-K a Rectoría, CNA y Rankings Internacionales cuadren al 100 % sin diferencias de corte.',
  },
];

/* ============================================================================
 * 1. OUTBOUND: LIBROS Y CAPÍTULOS (EDICIONES UNIVERSIDAD SIMÓN BOLÍVAR)
 * ============================================================================ */
export async function queryMetrikBooksCatalog(
  admin: SupabaseClient,
  params: {
    year?: number | null;
    status?: string | null;
    updatedSince?: string | null;
    includeChapters?: boolean;
    limit?: number;
    offset?: number;
  }
) {
  const limit = Math.min(500, Math.max(1, params.limit || 200));
  const offset = Math.max(0, params.offset || 0);

  const [books, faculties, bookAuthors, chapters, chapterAuthors, people] = await Promise.all([
    fetchAllPgRows<Record<string, unknown>>(admin, 'books', '*'),
    fetchAllPgRows<{ id: string; name: string }>(admin, 'faculties', 'id, name'),
    fetchAllPgRows<{ book_id: string; person_id: string; role: string | null; author_order: number | null }>(
      admin,
      'book_authors',
      'book_id, person_id, role, author_order'
    ),
    params.includeChapters !== false
      ? fetchAllPgRows<Record<string, unknown>>(admin, 'book_chapters', '*')
      : Promise.resolve([]),
    params.includeChapters !== false
      ? fetchAllPgRows<{ chapter_id: string; person_id: string; role: string | null; author_order: number | null }>(
          admin,
          'chapter_authors',
          'chapter_id, person_id, role, author_order'
        )
      : Promise.resolve([]),
    fetchAllPgRows<{ id: string; cedula: string | null; full_name: string; email: string | null; orcid: string | null; institution: string | null }>(
      admin,
      'people',
      'id, cedula, full_name, email, orcid, institution'
    ),
  ]);

  const facById = new Map(faculties.map((f) => [f.id, f.name]));
  const personById = new Map(people.map((p) => [p.id, p]));

  const authorsByBook = new Map<string, Array<Record<string, unknown>>>();
  for (const ba of bookAuthors) {
    const p = personById.get(ba.person_id);
    if (!p) continue;
    if (!authorsByBook.has(ba.book_id)) authorsByBook.set(ba.book_id, []);
    authorsByBook.get(ba.book_id)!.push({
      doc_id: cleanDigits(p.cedula),
      full_name: p.full_name,
      email: p.email || null,
      orcid: p.orcid || null,
      institution: p.institution || null,
      role: ba.role || 'Autor',
      order: ba.author_order ?? 1,
    });
  }

  const authorsByChapter = new Map<string, Array<Record<string, unknown>>>();
  for (const ca of chapterAuthors) {
    const p = personById.get(ca.person_id);
    if (!p) continue;
    if (!authorsByChapter.has(ca.chapter_id)) authorsByChapter.set(ca.chapter_id, []);
    authorsByChapter.get(ca.chapter_id)!.push({
      doc_id: cleanDigits(p.cedula),
      full_name: p.full_name,
      orcid: p.orcid || null,
      role: ca.role || 'Autor de capítulo',
      order: ca.author_order ?? 1,
    });
  }

  const chaptersByBook = new Map<string, Array<Record<string, unknown>>>();
  for (const ch of chapters) {
    const bId = String(ch.book_id || '');
    if (!bId) continue;
    if (!chaptersByBook.has(bId)) chaptersByBook.set(bId, []);
    const chId = String(ch.id || '');
    chaptersByBook.get(bId)!.push({
      id: chId,
      code: ch.code || null,
      chapter_number: ch.chapter_number ?? null,
      title: ch.title,
      doi: ch.doi || null,
      start_page: ch.start_page ?? null,
      end_page: ch.end_page ?? null,
      year: ch.year ?? null,
      tipo_minciencias: ch.tipo_minciencias || null,
      minciencias_category: ch.minciencias_category || null,
      authors: authorsByChapter.get(chId) || [],
    });
  }

  const sinceTs = params.updatedSince ? new Date(params.updatedSince).getTime() : 0;

  const filtered = books.filter((b) => {
    if (params.year && Number(b.year_published || 0) !== params.year) return false;
    if (params.status && String(b.status || '').toLowerCase() !== params.status.toLowerCase()) return false;
    if (sinceTs && !Number.isNaN(sinceTs)) {
      const upd = new Date(String(b.updated_at || b.created_at || 0)).getTime();
      if (upd < sinceTs) return false;
    }
    return true;
  });

  filtered.sort((a, b) => Number(b.year_published || 0) - Number(a.year_published || 0));

  const slice = filtered.slice(offset, offset + limit).map((b) => {
    const id = String(b.id);
    const rawFac = b.faculty_id ? facById.get(String(b.faculty_id)) || null : null;
    return {
      id,
      code: b.code || null,
      title: b.title,
      subtitle: b.subtitle || null,
      editorial: b.editorial || 'Ediciones Universidad Simón Bolívar',
      book_type: b.book_type || null,
      status: b.status || null,
      year_published: b.year_published ? Number(b.year_published) : null,
      published_date: b.published_date || b.publication_date || null,
      isbn_digital: b.isbn_digital || null,
      isbn_print: b.isbn_print || null,
      doi: b.doi || null,
      bonga_repository_url: b.repository_url || b.url_doi || null,
      faculty: rawFac ? normalizeUnisimonFaculty(rawFac, '', { fallback: rawFac }) : null,
      research_group_code: b.research_group_code || null,
      tipo_minciencias: b.tipo_minciencias || null,
      subtipo_minciencias: b.subtipo_minciencias || null,
      minciencias_category: b.minciencias_category || null,
      page_count: b.page_count ? Number(b.page_count) : null,
      open_access: Boolean(b.open_access ?? true),
      in_doab: Boolean(b.in_doab),
      in_scopus_books: Boolean(b.in_scopus_books),
      sdg_goals: Array.isArray(b.sdg_goals) ? b.sdg_goals : [],
      authors: authorsByBook.get(id) || [],
      ...(params.includeChapters !== false ? { chapters: chaptersByBook.get(id) || [] } : {}),
      updated_at: b.updated_at || b.created_at || null,
    };
  });

  return {
    total: filtered.length,
    limit,
    offset,
    has_more: offset + limit < filtered.length,
    items: slice,
  };
}

/* ============================================================================
 * 2. OUTBOUND: LAS 5 REVISTAS CIENTÍFICAS INSTITUCIONALES (OJS + SCIMAGO + PUBLINDEX)
 * ============================================================================ */
export async function queryMetrikJournalsCatalog(admin: SupabaseClient) {
  const [journals, faculties, metrics, indexations] = await Promise.all([
    fetchAllPgRows<Record<string, unknown>>(admin, 'journals', '*'),
    fetchAllPgRows<{ id: string; name: string }>(admin, 'faculties', 'id, name'),
    fetchAllPgRows<Record<string, unknown>>(admin, 'journal_metrics', '*', { column: 'year', ascending: false }),
    fetchAllPgRows<Record<string, unknown>>(admin, 'journal_indexations', '*', { column: 'year', ascending: false }),
  ]);

  const facById = new Map(faculties.map((f) => [f.id, f.name]));
  const metricsByJournal = new Map<string, Array<Record<string, unknown>>>();
  for (const m of metrics) {
    const jId = String(m.journal_id || '');
    if (!jId) continue;
    if (!metricsByJournal.has(jId)) metricsByJournal.set(jId, []);
    metricsByJournal.get(jId)!.push({
      year: m.year ? Number(m.year) : null,
      sjr: m.sjr != null ? Number(m.sjr) : null,
      cite_score: m.cite_score != null ? Number(m.cite_score) : null,
      impact_factor: m.impact_factor != null ? Number(m.impact_factor) : null,
      h_index: m.h_index != null ? Number(m.h_index) : null,
      source: m.source || null,
    });
  }

  const idxByJournal = new Map<string, Array<Record<string, unknown>>>();
  for (const ix of indexations) {
    const jId = String(ix.journal_id || '');
    if (!jId) continue;
    if (!idxByJournal.has(jId)) idxByJournal.set(jId, []);
    idxByJournal.get(jId)!.push({
      indexer: ix.indexer,
      category: ix.category || null,
      subject_category: ix.subject_category || null,
      year: ix.year ? Number(ix.year) : null,
      status: ix.status || null,
      start_date: ix.start_date || null,
      end_date: ix.end_date || null,
    });
  }

  const items = journals.map((j) => {
    const id = String(j.id);
    const rawFac = j.faculty_id ? facById.get(String(j.faculty_id)) || null : null;
    const jMetrics = metricsByJournal.get(id) || [];
    const jIndex = idxByJournal.get(id) || [];
    return {
      id,
      name: j.name,
      issn_print: j.issn_print || null,
      issn_online: j.issn_online || null,
      faculty: rawFac ? normalizeUnisimonFaculty(rawFac, '', { fallback: rawFac }) : null,
      editor_name: j.editor_name || null,
      editor_email: j.editor_email || null,
      ojs_url: j.ojs_url || null,
      google_scholar_url: j.google_scholar_url || null,
      area: j.area || null,
      grand_area: j.grand_area || null,
      h_index_scholar: j.h_index != null ? Number(j.h_index) : null,
      status: j.status || 'activa',
      latest_metric: jMetrics[0] || null,
      metrics_history: jMetrics,
      indexations: jIndex,
      updated_at: j.updated_at || j.created_at || null,
    };
  });

  return {
    total: items.length,
    items,
  };
}

/* ============================================================================
 * 3. OUTBOUND: APOYOS EDITORIALES (APC + TRADUCCIONES ENAGO + SIMILITUD + AF-ID)
 * ============================================================================ */
export async function queryMetrikEditorialSupports(
  admin: SupabaseClient,
  params: {
    kind?: 'all' | 'apc' | 'translations' | 'similarity' | 'afid_recovery';
    year?: number | null;
    docId?: string | null;
    eid?: string | null;
    limit?: number;
    offset?: number;
  }
) {
  const kind = params.kind || 'all';
  const limit = Math.min(500, Math.max(1, params.limit || 200));
  const offset = Math.max(0, params.offset || 0);
  const targetDoc = cleanDigits(params.docId);
  const targetEid = params.eid?.trim() || null;

  const [apcRows, transRows, simRows, afidRows] = await Promise.all([
    kind === 'all' || kind === 'apc'
      ? fetchAllPgRows<Record<string, unknown>>(
          admin,
          'apc_payments',
          'id, year, cedula, investigador, facultad, programa_academico, articulo, revista, cuartil, es_proyectado, estado_final, en_scopus, en_scopus_afid_unisimon, scopus_eid, scopus_doi, scopus_cited_by'
        )
      : Promise.resolve([]),
    kind === 'all' || kind === 'translations'
      ? fetchAllPgRows<Record<string, unknown>>(
          admin,
          'translation_orders',
          'id, assignment_number, year, cedula, investigador_estandarizado, faculty, service, manuscript_title, journal, quartile, word_count, status'
        )
      : Promise.resolve([]),
    kind === 'all' || kind === 'similarity'
      ? fetchAllPgRows<Record<string, unknown>>(
          admin,
          'similarity_reviews',
          'id, year, inferred_author, faculty, file_name, doc_type, similarity_pct, ai_pct, status'
        )
      : Promise.resolve([]),
    kind === 'all' || kind === 'afid_recovery'
      ? fetchAllPgRows<Record<string, unknown>>(
          admin,
          'scopus_afid_recoveries',
          'id, year, title, journal, quartile, scopus_eid, scopus_doi, author_name, cedula, faculty_name, campus, target_afid, citations, recovery_status, origin_scope, issue_category, detected_afid, scopus_author_id'
        ).catch(() => [])
      : Promise.resolve([]),
  ]);

  const filterApc = apcRows.filter((r) => {
    if (params.year && Number(r.year || 0) !== params.year) return false;
    if (targetDoc && cleanDigits(String(r.cedula || '')) !== targetDoc) return false;
    if (targetEid && String(r.scopus_eid || '') !== targetEid) return false;
    return true;
  });

  const filterTrans = transRows.filter((r) => {
    if (params.year && Number(r.year || 0) !== params.year) return false;
    if (targetDoc && cleanDigits(String(r.cedula || '')) !== targetDoc) return false;
    return true;
  });

  const filterSim = simRows.filter((r) => {
    if (params.year && Number(r.year || 0) !== params.year) return false;
    return true;
  });

  const filterAfid = afidRows.filter((r) => {
    if (params.year && Number(r.pub_year || r.year || 0) !== params.year) return false;
    if (targetEid && String(r.scopus_eid || r.eid || '') !== targetEid) return false;
    return true;
  });

  return {
    filters: { kind, year: params.year || null, doc_id: targetDoc, eid: targetEid, limit, offset },
    summary: {
      apc_count: filterApc.length,
      translations_count: filterTrans.length,
      similarity_reviews_count: filterSim.length,
      afid_recoveries_count: filterAfid.length,
    },
    apc_payments: filterApc.slice(offset, offset + limit),
    translation_orders: filterTrans.slice(offset, offset + limit),
    similarity_reviews: filterSim.slice(offset, offset + limit),
    afid_recoveries: filterAfid.slice(offset, offset + limit),
  };
}

/* ============================================================================
 * 4. OUTBOUND: CERTIFICADOS Y AVALES BIBLIOGRÁFICOS
 * ============================================================================ */
export async function queryMetrikCertificates(
  admin: SupabaseClient,
  params: {
    year?: number | null;
    docId?: string | null;
    editorialType?: string | null;
    limit?: number;
    offset?: number;
  }
) {
  const limit = Math.min(500, Math.max(1, params.limit || 200));
  const offset = Math.max(0, params.offset || 0);
  const targetDoc = cleanDigits(params.docId);

  const certs = await fetchAllPgRows<Record<string, unknown>>(
    admin,
    'certificates',
    'id, consecutive_number, certificate_type, document_category, publication_type, editorial_type, recipient_name, recipient_cedula, title_reference, issue_date, status, created_at',
    { column: 'consecutive_number', ascending: false }
  );

  const filtered = certs.filter((c) => {
    if (params.year) {
      const yr = String(c.issue_date || c.created_at || '').slice(0, 4);
      if (Number(yr) !== params.year) return false;
    }
    if (targetDoc && cleanDigits(String(c.recipient_cedula || '')) !== targetDoc) return false;
    if (params.editorialType && String(c.editorial_type || '').toLowerCase() !== params.editorialType.toLowerCase()) {
      return false;
    }
    return true;
  });

  const appOrigin = (process.env.NEXT_PUBLIC_APP_URL || 'https://pubmanager-unisimon.vercel.app').replace(/\/$/, '');

  return {
    total: filtered.length,
    limit,
    offset,
    has_more: offset + limit < filtered.length,
    items: filtered.slice(offset, offset + limit).map((c) => ({
      id: c.id,
      consecutive_number: c.consecutive_number,
      certificate_type: c.certificate_type,
      document_category: c.document_category || null,
      publication_type: c.publication_type || null,
      editorial_type: c.editorial_type || null,
      recipient_name: c.recipient_name,
      recipient_doc_id: cleanDigits(String(c.recipient_cedula || '')),
      title_reference: c.title_reference || null,
      issue_date: c.issue_date || null,
      status: c.status || null,
      public_verification_url: c.consecutive_number ? `${appOrigin}/verificar/${c.consecutive_number}` : null,
    })),
  };
}

/* ============================================================================
 * 5. OUTBOUND: DIAGNÓSTICO DE CALIDAD MAESTRA DE INVESTIGADORES (DATA QUALITY DIFF)
 * ============================================================================ */
export async function queryMetrikResearchersQualityDiff(
  admin: SupabaseClient,
  params: {
    onlyGaps?: boolean;
    faculty?: string | null;
    limit?: number;
    offset?: number;
  }
) {
  const limit = Math.min(800, Math.max(1, params.limit || 300));
  const offset = Math.max(0, params.offset || 0);

  const rows = await fetchAllPgRows<Record<string, unknown>>(
    admin,
    'researchers',
    'id, doc_id, doc_id_alt, name, legal_name, email, faculty, program, campus, group_code, group_name, category_2024, orcid, cvlac_id, scopus_author_id, scopus_author_ids, openalex_author_ids, google_scholar_url, h_index_unisimon, i10_index_unisimon, unisimon_docs_total, unisimon_citations_total, h_index_scopus, scopus_docs_total, contract_status, hire_date, termination_date, metrik_person_id, metrik_synced_at, updated_at',
    { column: 'name', ascending: true }
  );

  let withOrcid = 0;
  let withCvlac = 0;
  let withContractWindow = 0;
  let withProgram = 0;
  let withGroupCode = 0;
  let withScopusId = 0;

  const enriched = rows.map((r) => {
    const rawDoc = String(r.doc_id || '').trim();
    const isSyntheticDoc = !rawDoc || /^DOC-/i.test(rawDoc) || !/^\d{4,15}$/.test(rawDoc);
    const hasOrcid = Boolean(r.orcid && String(r.orcid).trim());
    const hasCvlac = Boolean(r.cvlac_id && String(r.cvlac_id).trim());
    const hasContract = Boolean(r.contract_status && r.hire_date);
    const hasProgram = Boolean(r.program && String(r.program).trim());
    const hasGroup = Boolean(r.group_code && String(r.group_code).trim());
    const hasLegal = Boolean(r.legal_name && String(r.legal_name).trim());
    const scopusIds = Array.isArray(r.scopus_author_ids) ? (r.scopus_author_ids as string[]) : [];
    const hasScopus = scopusIds.length > 0 || Boolean(r.scopus_author_id);

    if (hasOrcid) withOrcid++;
    if (hasCvlac) withCvlac++;
    if (hasContract) withContractWindow++;
    if (hasProgram) withProgram++;
    if (hasGroup) withGroupCode++;
    if (hasScopus) withScopusId++;

    const gaps: string[] = [];
    if (isSyntheticDoc) gaps.push('SYNTHETIC_OR_MISSING_DOC_ID');
    if (!hasContract) gaps.push('MISSING_CONTRACT_WINDOW');
    if (!hasOrcid) gaps.push('MISSING_ORCID');
    if (!hasCvlac) gaps.push('MISSING_CVLAC_ID');
    if (!hasProgram) gaps.push('MISSING_ACADEMIC_PROGRAM');
    if (!hasGroup) gaps.push('MISSING_GROUP_CODE');
    if (!hasLegal) gaps.push('MISSING_LEGAL_NAME');

    const canonFac = normalizeUnisimonFaculty(String(r.faculty || ''), String(r.program || ''), {
      fallback: 'Ciencias de la Salud',
    });

    return {
      doc_id: rawDoc || null,
      doc_id_alt: r.doc_id_alt || null,
      metrik_person_id: r.metrik_person_id || null,
      name: r.name,
      legal_name: r.legal_name || null,
      email: r.email || null,
      faculty: canonFac,
      program: r.program || null,
      campus: r.campus || 'Barranquilla',
      group_code: r.group_code || null,
      group_name: r.group_name || null,
      category_minciencias: r.category_2024 || null,
      orcid: r.orcid || null,
      cvlac_id: r.cvlac_id || null,
      scopus_author_ids: scopusIds,
      openalex_author_ids: Array.isArray(r.openalex_author_ids) ? r.openalex_author_ids : [],
      bibliometrics: {
        h_index_unisimon: Number(r.h_index_unisimon || 0),
        i10_index_unisimon: Number(r.i10_index_unisimon || 0),
        unisimon_docs_total: Number(r.unisimon_docs_total || 0),
        unisimon_citations_total: Number(r.unisimon_citations_total || 0),
        h_index_scopus: r.h_index_scopus != null ? Number(r.h_index_scopus) : null,
        scopus_docs_total: r.scopus_docs_total != null ? Number(r.scopus_docs_total) : null,
      },
      contract: {
        status: r.contract_status || null,
        hire_date: r.hire_date || null,
        termination_date: r.termination_date || null,
      },
      quality_gaps: gaps,
      metrik_synced_at: r.metrik_synced_at || null,
    };
  });

  const filtered = enriched.filter((item) => {
    if (params.onlyGaps && item.quality_gaps.length === 0) return false;
    if (params.faculty && item.faculty.toLowerCase() !== params.faculty.toLowerCase()) return false;
    return true;
  });

  const totalRes = rows.length || 1;
  const pct = (n: number) => Math.round((n / totalRes) * 1000) / 10;

  return {
    completeness_summary: {
      total_researchers: rows.length,
      with_orcid: { count: withOrcid, pct: pct(withOrcid) },
      with_scopus_auid_verified: { count: withScopusId, pct: pct(withScopusId) },
      with_group_code: { count: withGroupCode, pct: pct(withGroupCode) },
      with_academic_program: { count: withProgram, pct: pct(withProgram) },
      with_cvlac_id: { count: withCvlac, pct: pct(withCvlac), requested_from_metrik: true },
      with_contract_window: { count: withContractWindow, pct: pct(withContractWindow), requested_from_metrik: true },
    },
    total_filtered: filtered.length,
    limit,
    offset,
    has_more: offset + limit < filtered.length,
    items: filtered.slice(offset, offset + limit),
  };
}

/* ============================================================================
 * 6. INBOUND: PROCESADOR DE MAESTROS ENVIADOS POR METRI-K -> SIGED (CON DRY-RUN)
 * ============================================================================ */
export type MetrikInboundDatasetKind =
  | 'researcher_contracts'
  | 'author_identifiers'
  | 'research_groups'
  | 'funded_projects';

export async function processMetrikInboundBatch(params: {
  caller: AuthenticatedMetrikCaller;
  datasetKind: MetrikInboundDatasetKind;
  dryRun: boolean;
  records: Array<Record<string, unknown>>;
}) {
  const { caller, datasetKind, dryRun, records } = params;
  const admin = caller.admin;
  const nowIso = new Date().toISOString();

  let appliedCount = 0;
  let skippedCount = 0;
  const sampleChanges: Array<Record<string, unknown>> = [];
  const warnings: string[] = [];

  if (datasetKind === 'researcher_contracts' || datasetKind === 'author_identifiers') {
    const existing = await fetchAllPgRows<Record<string, unknown>>(
      admin,
      'researchers',
      'id, doc_id, doc_id_alt, name, legal_name, email, faculty, program, campus, orcid, cvlac_id, scopus_author_ids, google_scholar_url, contract_status, hire_date, termination_date, metrik_person_id'
    );
    const byDoc = new Map<string, Record<string, unknown>>();
    const byEmail = new Map<string, Record<string, unknown>>();
    for (const r of existing) {
      const d1 = cleanDigits(String(r.doc_id || ''));
      const d2 = cleanDigits(String(r.doc_id_alt || ''));
      if (d1) byDoc.set(d1, r);
      if (d2) byDoc.set(d2, r);
      if (r.email) byEmail.set(String(r.email).trim().toLowerCase(), r);
    }

    for (const rec of records) {
      const d = cleanDigits(String(rec.doc_id || rec.cedula || ''));
      const em = String(rec.email || '').trim().toLowerCase();
      const target = (d && byDoc.get(d)) || (em && byEmail.get(em)) || null;
      if (!target) {
        skippedCount++;
        continue;
      }

      const patch: Record<string, unknown> = {};
      if (datasetKind === 'researcher_contracts') {
        if (rec.contract_status) patch.contract_status = String(rec.contract_status).trim().toUpperCase();
        if (rec.hire_date) patch.hire_date = String(rec.hire_date).slice(0, 10);
        if (rec.termination_date !== undefined) {
          patch.termination_date = rec.termination_date ? String(rec.termination_date).slice(0, 10) : null;
        }
        if (rec.program && !target.program) patch.program = String(rec.program).trim();
        if (rec.legal_name && !target.legal_name) patch.legal_name = String(rec.legal_name).trim();
        if (rec.campus) patch.campus = String(rec.campus).trim();
        if (rec.faculty) {
          patch.faculty = normalizeUnisimonFaculty(String(rec.faculty), String(rec.program || target.program || ''), {
            fallback: String(target.faculty || 'Ciencias de la Salud'),
          });
        }
        if (rec.metrik_person_id) patch.metrik_person_id = String(rec.metrik_person_id).trim();
      } else {
        if (rec.orcid) {
          const m = String(rec.orcid).match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i);
          if (m) {
            const incomingOrcid = `https://orcid.org/${m[0].toUpperCase()}`;
            if (!target.orcid) {
              patch.orcid = incomingOrcid;
            } else if (!String(target.orcid).toUpperCase().includes(m[0].toUpperCase())) {
              warnings.push(
                `Discrepancia ORCID en ${target.name} (${target.doc_id}): SIGED=${target.orcid} vs Metri-K=${incomingOrcid}`
              );
            }
          }
        }
        if (rec.cvlac_id) patch.cvlac_id = String(rec.cvlac_id).trim();
        if (rec.google_scholar_url && !target.google_scholar_url) {
          patch.google_scholar_url = String(rec.google_scholar_url).trim();
        }
        if (Array.isArray(rec.scopus_author_ids) && rec.verified_by_human === true) {
          const cleanIds = rec.scopus_author_ids
            .map((x) => String(x || '').replace(/\D/g, ''))
            .filter((x) => x.length >= 6);
          if (cleanIds.length > 0) {
            patch.scopus_author_ids = cleanIds;
            patch.scopus_author_id = cleanIds[0];
          }
        }
      }

      if (Object.keys(patch).length === 0) {
        skippedCount++;
        continue;
      }

      patch.metrik_synced_at = nowIso;
      patch.updated_at = nowIso;

      if (!dryRun) {
        await admin.from('researchers').update(patch).eq('id', String(target.id));
      }
      appliedCount++;
      if (sampleChanges.length < 15) {
        sampleChanges.push({
          doc_id: target.doc_id,
          name: target.name,
          updated_fields: Object.keys(patch).filter((k) => k !== 'updated_at' && k !== 'metrik_synced_at'),
        });
      }
    }
  } else if (datasetKind === 'research_groups') {
    for (const rec of records) {
      const code = String(rec.code || rec.group_code || '').trim().toUpperCase();
      const name = String(rec.name || rec.group_name || '').trim();
      if (!code || !name) {
        skippedCount++;
        continue;
      }
      const payload = {
        code,
        name,
        category_2024: rec.category_2024 ? String(rec.category_2024).trim().toUpperCase() : null,
        member_count: rec.member_count != null ? Number(rec.member_count) : null,
        updated_at: nowIso,
      };
      if (!dryRun) {
        const { data: ex } = await admin.from('research_groups').select('id').eq('code', code).maybeSingle();
        if (ex?.id) {
          await admin.from('research_groups').update(payload).eq('id', ex.id);
        } else {
          await admin.from('research_groups').insert(payload);
        }
        if (Array.isArray(rec.active_member_doc_ids) && rec.active_member_doc_ids.length > 0) {
          const memberDocs = rec.active_member_doc_ids
            .map((x) => cleanDigits(String(x || '')))
            .filter((x): x is string => Boolean(x));
          if (memberDocs.length > 0) {
            await admin
              .from('researchers')
              .update({ group_code: code, group_name: name, metrik_synced_at: nowIso })
              .in('doc_id', memberDocs);
          }
        }
      }
      appliedCount++;
      if (sampleChanges.length < 15) {
        sampleChanges.push({ group_code: code, name, category: payload.category_2024 });
      }
    }
  } else if (datasetKind === 'funded_projects') {
    for (const rec of records) {
      const projectCode = String(rec.project_code || '').trim();
      const title = String(rec.title || '').trim();
      if (!projectCode || !title) {
        skippedCount++;
        continue;
      }
      const row = {
        project_code: projectCode,
        title,
        principal_investigator_doc_id: cleanDigits(String(rec.principal_investigator_doc_id || '')),
        principal_investigator_name: rec.principal_investigator_name ? String(rec.principal_investigator_name).trim() : null,
        co_investigator_doc_ids: Array.isArray(rec.co_investigator_doc_ids)
          ? rec.co_investigator_doc_ids.map((x) => cleanDigits(String(x || ''))).filter(Boolean)
          : [],
        faculty: rec.faculty ? normalizeUnisimonFaculty(String(rec.faculty), '', { fallback: String(rec.faculty) }) : null,
        campus: rec.campus ? String(rec.campus).trim() : 'Barranquilla',
        group_code: rec.group_code ? String(rec.group_code).trim().toUpperCase() : null,
        group_name: rec.group_name ? String(rec.group_name).trim() : null,
        call_name: rec.call_name ? String(rec.call_name).trim() : null,
        status: rec.status ? String(rec.status).trim().toUpperCase() : 'EN_EJECUCION',
        start_date: rec.start_date ? String(rec.start_date).slice(0, 10) : null,
        end_date: rec.end_date ? String(rec.end_date).slice(0, 10) : null,
        approved_apc_budget_cop: Number(rec.approved_apc_budget_cop || 0),
        approved_translation_budget_cop: Number(rec.approved_translation_budget_cop || 0),
        approved_book_budget_cop: Number(rec.approved_book_budget_cop || 0),
        synced_from: caller.partnerName,
        updated_at: nowIso,
      };
      if (!dryRun) {
        await admin.from('funded_research_projects').upsert(row, { onConflict: 'project_code' });
      }
      appliedCount++;
      if (sampleChanges.length < 15) {
        sampleChanges.push({ project_code: projectCode, title, status: row.status });
      }
    }
  }

  const diffSummary = {
    sample_changes: sampleChanges,
    warnings: warnings.slice(0, 25),
  };

  await admin.from('metrik_inbound_sync_batches').insert({
    api_key_id: caller.apiKeyId,
    partner_name: caller.partnerName,
    dataset_kind: datasetKind,
    dry_run: dryRun,
    received_count: records.length,
    applied_count: appliedCount,
    skipped_count: skippedCount,
    diff_summary: diffSummary,
  });

  return {
    ok: true,
    dataset_kind: datasetKind,
    dry_run: dryRun,
    received_count: records.length,
    applied_count: appliedCount,
    skipped_count: skippedCount,
    diff_summary: diffSummary,
  };
}

/* ============================================================================
 * 6B. OUTBOUND: PUBLICACIONES CIENTÍFICAS EN BASE DE DATOS (SCOPUS + ARTÍCULOS OJS)
 * ============================================================================ */
export async function queryMetrikPublicationsCatalog(
  admin: SupabaseClient,
  params: {
    source?: 'all' | 'scopus' | 'ojs';
    year?: number | null;
    faculty?: string | null;
    quartile?: string | null;
    sdg?: string | null;
    eid?: string | null;
    doi?: string | null;
    limit?: number;
    offset?: number;
  }
) {
  const source = params.source || 'scopus';
  const limit = Math.min(1000, Math.max(1, params.limit || 300));
  const offset = Math.max(0, params.offset || 0);
  const targetEid = params.eid?.trim() || null;
  const targetDoi = params.doi
    ?.trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .toLowerCase() || null;
  const targetQuartile = params.quartile?.trim().toUpperCase() || null;
  const targetFaculty = params.faculty?.trim().toLowerCase() || null;
  const targetSdgs = params.sdg
    ? Array.from(
        new Set(
          params.sdg
            .split(/[,;\s|]+/)
            .map((x) => Number(x.replace(/[^0-9]/g, '')))
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= 17)
        )
      )
    : [];

  const sdgTitleByNum = new Map<number, string>(
    OFFICIAL_17_SDGS.map((s) => [s.sdg, `${s.code}: ${s.shortTitle}`])
  );

  const normalizeRowSdgs = (raw: unknown): number[] => {
    if (!Array.isArray(raw)) return [];
    return raw
      .map((n) => Number(n))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 17);
  };

  const [scopusRows, ojsRows, journals] = await Promise.all([
    source === 'all' || source === 'scopus'
      ? fetchAllPgRows<Record<string, unknown>>(
          admin,
          'scopus_institutional_publications',
          'eid, doi, title, journal_name, issn, e_issn, cover_date, pub_year, subtype, subtype_description, cited_by_count, open_access, creator, authors_summary, unisimon_author_ids, unisimon_author_names, campuses, faculty_name, scimago_quartile, has_apc_support, has_enago_support, sdg_goals, sdg_source, sdg_details, sdg_updated_at, updated_at',
          { column: 'pub_year', ascending: false }
        )
      : Promise.resolve([]),
    source === 'all' || source === 'ojs'
      ? fetchAllPgRows<Record<string, unknown>>(
          admin,
          'journal_articles',
          'id, journal_id, ojs_id, title, section, language, keywords, doi, ojs_url, status, submission_date, last_modified, source, article_type, sdg_goals, sdg_source, sdg_details, sdg_updated_at, created_at'
        ).catch(() => [])
      : Promise.resolve([]),
    source === 'all' || source === 'ojs'
      ? fetchAllPgRows<{ id: string; name: string }>(admin, 'journals', 'id, name').catch(() => [])
      : Promise.resolve([]),
  ]);

  const journalNameById = new Map(journals.map((j) => [j.id, j.name]));

  const filteredScopus = scopusRows
    .filter((r) => {
      if (params.year && Number(r.pub_year || 0) !== params.year) return false;
      if (targetEid && String(r.eid || '').trim() !== targetEid) return false;
      if (targetDoi) {
        const clean = String(r.doi || '')
          .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
          .trim()
          .toLowerCase();
        if (clean !== targetDoi) return false;
      }
      if (targetQuartile && String(r.scimago_quartile || '').toUpperCase() !== targetQuartile) {
        return false;
      }
      if (targetFaculty && !String(r.faculty_name || '').toLowerCase().includes(targetFaculty)) {
        return false;
      }
      if (targetSdgs.length > 0) {
        const goals = normalizeRowSdgs(r.sdg_goals);
        if (!targetSdgs.some((g) => goals.includes(g))) return false;
      }
      return true;
    })
    .map((r) => {
      const goals = normalizeRowSdgs(r.sdg_goals);
      return {
        ...r,
        sdg_goals: goals,
        sdg_labels: goals.map((g) => sdgTitleByNum.get(g) || `ODS ${g}`),
        sdg_source: r.sdg_source || null,
        sdg_details: Array.isArray(r.sdg_details) ? r.sdg_details : [],
      };
    });

  const filteredOjs = ojsRows
    .filter((r) => {
      if (params.year) {
        const yr = Number(String(r.submission_date || r.last_modified || r.created_at || '').slice(0, 4));
        if (yr !== params.year) return false;
      }
      if (targetDoi) {
        const clean = String(r.doi || '')
          .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
          .trim()
          .toLowerCase();
        if (clean !== targetDoi) return false;
      }
      if (targetSdgs.length > 0) {
        const goals = normalizeRowSdgs(r.sdg_goals);
        if (!targetSdgs.some((g) => goals.includes(g))) return false;
      }
      return true;
    })
    .map((r) => {
      const goals = normalizeRowSdgs(r.sdg_goals);
      return {
        ...r,
        journal_name: r.journal_id ? journalNameById.get(String(r.journal_id)) || null : null,
        sdg_goals: goals,
        sdg_labels: goals.map((g) => sdgTitleByNum.get(g) || `ODS ${g}`),
        sdg_source: r.sdg_source || null,
        sdg_details: Array.isArray(r.sdg_details) ? r.sdg_details : [],
      };
    });

  const sdgScopusCounts = new Map<number, { count: number; citations: number }>();
  const sdgOjsCounts = new Map<number, number>();
  const sourceProvenance: Record<string, number> = {};
  let scopusWithSdg = 0;
  let ojsWithSdg = 0;

  for (const r of filteredScopus) {
    if (r.sdg_goals.length > 0) {
      scopusWithSdg++;
      const srcKey = String(r.sdg_source || 'UNSPECIFIED');
      sourceProvenance[srcKey] = (sourceProvenance[srcKey] || 0) + 1;
    }
    const cit = Number((r as Record<string, unknown>).cited_by_count || 0);
    for (const g of r.sdg_goals) {
      const prev = sdgScopusCounts.get(g) || { count: 0, citations: 0 };
      prev.count += 1;
      prev.citations += cit;
      sdgScopusCounts.set(g, prev);
    }
  }

  for (const r of filteredOjs) {
    if (r.sdg_goals.length > 0) {
      ojsWithSdg++;
      const srcKey = String(r.sdg_source || 'UNSPECIFIED');
      sourceProvenance[srcKey] = (sourceProvenance[srcKey] || 0) + 1;
    }
    for (const g of r.sdg_goals) {
      sdgOjsCounts.set(g, (sdgOjsCounts.get(g) || 0) + 1);
    }
  }

  const sdgBreakdown = OFFICIAL_17_SDGS.map((def) => {
    const sc = sdgScopusCounts.get(def.sdg) || { count: 0, citations: 0 };
    const oj = sdgOjsCounts.get(def.sdg) || 0;
    return {
      sdg: def.sdg,
      code: def.code,
      title: def.shortTitle,
      full_title: def.fullTitle,
      color: def.color,
      scopus_count: sc.count,
      scopus_citations: sc.citations,
      ojs_count: oj,
      total_count: sc.count + oj,
    };
  });

  return {
    filters: {
      source,
      year: params.year || null,
      faculty: params.faculty || null,
      quartile: targetQuartile,
      sdg: targetSdgs.length > 0 ? targetSdgs : null,
      eid: targetEid,
      doi: targetDoi,
      limit,
      offset,
    },
    summary: {
      scopus_publications_total: filteredScopus.length,
      scopus_publications_with_sdg: scopusWithSdg,
      scopus_citations_total: filteredScopus.reduce(
        (s, x) => s + Number((x as Record<string, unknown>).cited_by_count || 0),
        0
      ),
      ojs_articles_total: filteredOjs.length,
      ojs_articles_with_sdg: ojsWithSdg,
      sdg_provenance: sourceProvenance,
      sdg_breakdown: sdgBreakdown,
    },
    scopus_publications:
      source === 'all' || source === 'scopus'
        ? {
            total: filteredScopus.length,
            has_more: offset + limit < filteredScopus.length,
            items: filteredScopus.slice(offset, offset + limit),
          }
        : undefined,
    ojs_articles:
      source === 'all' || source === 'ojs'
        ? {
            total: filteredOjs.length,
            has_more: offset + limit < filteredOjs.length,
            items: filteredOjs.slice(offset, offset + limit),
          }
        : undefined,
  };
}

/* ============================================================================
 * 7. ESPECIFICACIÓN OPENAPI 3.1.0 OFICIAL (SIGED <-> METRI-K)
 * ============================================================================ */
export function buildSigedMetrikOpenApiSpec(origin: string) {
  const baseUrl = origin.replace(/\/$/, '');
  const adminContactEmail =
    PUBLICACIONES_TEAM_MASTER.find((m) => m.active && m.appRole === 'admin')
      ?.email || '';
  return {
    openapi: '3.1.0',
    info: {
      title: 'SIGED Unisimón — API Institucional de Interoperabilidad Bidireccional con Metri-K',
      version: '1.0.0',
      summary:
        'Sistema de Gestión Editorial de Libros y Revistas Científicas — Departamento de Publicaciones · Universidad Simón Bolívar',
      description:
        'API RESTful M2M para intercambio certificado de producción editorial (Libros, Capítulos, 5 Revistas Científicas OJS, Apoyos APC/ENAGO/Compilatio y Certificados QR) e ingesta bidireccional de maestros institucionales desde Metri-K / SI2 orientados a calidad maestra de datos.',
      contact: {
        name: 'Jefatura Departamento de Publicaciones — Universidad Simón Bolívar',
        email: adminContactEmail,
      },
    },
    servers: [{ url: baseUrl, description: 'Servidor Oficial SIGED Unisimón' }],
    security: [{ BearerApiKey: [] }, { HeaderApiKey: [] }],
    components: {
      securitySchemes: {
        BearerApiKey: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'siged_mk_<48_hex>',
          description: 'Llave API emitida en SIGED (/settings/metrik-api).',
        },
        HeaderApiKey: {
          type: 'apiKey',
          in: 'header',
          name: 'X-SIGED-API-Key',
          description: 'Alternativa por encabezado X-SIGED-API-Key.',
        },
      },
    },
    paths: {
      '/api/v1/metrik': {
        get: {
          operationId: 'getInteropIndex',
          summary: 'Índice de descubrimiento, estado del conector y contrato bilateral de datos',
          responses: { '200': { description: 'Estado activo y listado de endpoints disponibles.' } },
        },
      },
      '/api/v1/metrik/publications': {
        get: {
          operationId: 'listScientificPublicationsDatabase',
          summary: 'Base de datos completa de publicaciones científicas institucionales (Scopus AF-ID + Artículos OJS)',
          parameters: [
            {
              name: 'source',
              in: 'query',
              schema: { type: 'string', enum: ['scopus', 'ojs', 'all'], default: 'scopus' },
              description: 'Fuente de publicación en base de datos: scopus (2.412+ artículos), ojs (5 revistas Unisimón) o all.',
            },
            { name: 'year', in: 'query', schema: { type: 'integer' }, description: 'Año de publicación (ej. 2026)' },
            { name: 'faculty', in: 'query', schema: { type: 'string' }, description: 'Facultad oficial Unisimón' },
            { name: 'quartile', in: 'query', schema: { type: 'string' }, description: 'Cuartil SCImago (Q1, Q2, Q3, Q4)' },
            { name: 'sdg', in: 'query', schema: { type: 'string' }, description: 'Filtrar por ODS (1 a 17, soporta varios separados por coma, ej. ?sdg=3 o ?sdg=3,4)' },
            { name: 'eid', in: 'query', schema: { type: 'string' }, description: 'Scopus EID exacto' },
            { name: 'doi', in: 'query', schema: { type: 'string' }, description: 'DOI exacto' },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 300, maximum: 1000 } },
            { name: 'offset', in: 'query', schema: { type: 'integer', default: 0 } },
          ],
          responses: { '200': { description: 'Registros directos de la base de datos de publicaciones Scopus y OJS.' } },
        },
      },
      '/api/v1/metrik/books': {
        get: {
          operationId: 'listBooksCatalog',
          summary: 'Catálogo certificado de Libros y Capítulos (Ediciones Universidad Simón Bolívar)',
          parameters: [
            { name: 'year', in: 'query', schema: { type: 'integer' }, description: 'Año de publicación (ej. 2025)' },
            { name: 'status', in: 'query', schema: { type: 'string' }, description: 'Estado editorial (ej. publicado)' },
            { name: 'updated_since', in: 'query', schema: { type: 'string', format: 'date-time' } },
            { name: 'include_chapters', in: 'query', schema: { type: 'boolean', default: true } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 200, maximum: 500 } },
            { name: 'offset', in: 'query', schema: { type: 'integer', default: 0 } },
          ],
          responses: { '200': { description: 'Listado paginado de libros, capítulos y autores normalizados.' } },
        },
      },
      '/api/v1/metrik/journals': {
        get: {
          operationId: 'listInstitutionalJournals',
          summary: 'Las 5 Revistas Científicas Institucionales (métricas SJR/CiteScore/h5 e indexaciones)',
          responses: { '200': { description: 'Inventario y series históricas de las 5 revistas científicas OJS.' } },
        },
      },
      '/api/v1/metrik/editorial-supports': {
        get: {
          operationId: 'listEditorialSupports',
          summary: 'Apoyos a artículos científicos: Pagos APC, Traducciones ENAGO, Similitud y Recuperación AF-ID',
          parameters: [
            {
              name: 'kind',
              in: 'query',
              schema: { type: 'string', enum: ['all', 'apc', 'translations', 'similarity', 'afid_recovery'] },
            },
            { name: 'year', in: 'query', schema: { type: 'integer' } },
            { name: 'doc_id', in: 'query', schema: { type: 'string' }, description: 'Cédula del investigador' },
            { name: 'eid', in: 'query', schema: { type: 'string' }, description: 'Scopus EID (2-s2.0-...)' },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 200, maximum: 500 } },
            { name: 'offset', in: 'query', schema: { type: 'integer', default: 0 } },
          ],
          responses: { '200': { description: 'Resumen financiero y registros operativos filtrados.' } },
        },
      },
      '/api/v1/metrik/certificates': {
        get: {
          operationId: 'listBibliographicCertificates',
          summary: 'Certificados y avales bibliográficos emitidos con URL de verificación QR',
          parameters: [
            { name: 'year', in: 'query', schema: { type: 'integer' } },
            { name: 'doc_id', in: 'query', schema: { type: 'string' } },
            { name: 'editorial_type', in: 'query', schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 200, maximum: 500 } },
            { name: 'offset', in: 'query', schema: { type: 'integer', default: 0 } },
          ],
          responses: { '200': { description: 'Listado de certificados firmados y metadatos Minciencias.' } },
        },
      },
      '/api/v1/metrik/researchers-quality': {
        get: {
          operationId: 'getResearchersQualityDiff',
          summary: 'Directorio de investigadores con diagnóstico de brechas de calidad maestra (Data Quality Diff)',
          parameters: [
            {
              name: 'only_gaps',
              in: 'query',
              schema: { type: 'boolean', default: false },
              description: 'Si es true, devuelve solo investigadores con campos faltantes que Metri-K puede completar.',
            },
            { name: 'faculty', in: 'query', schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 300, maximum: 800 } },
            { name: 'offset', in: 'query', schema: { type: 'integer', default: 0 } },
          ],
          responses: { '200': { description: 'Indicadores de completitud y brechas nominales por investigador.' } },
        },
      },
      '/api/v1/metrik/ingest': {
        post: {
          operationId: 'ingestMetrikMasterData',
          summary: 'Receptor de maestros validados enviados por Metri-K hacia SIGED (soporta dry_run)',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['dataset_kind', 'records'],
                  properties: {
                    dataset_kind: {
                      type: 'string',
                      enum: ['researcher_contracts', 'author_identifiers', 'research_groups', 'funded_projects'],
                    },
                    dry_run: {
                      type: 'boolean',
                      default: false,
                      description: 'Si es true, simula la actualización y devuelve el diff sin escribir en tablas maestras.',
                    },
                    records: {
                      type: 'array',
                      items: { type: 'object' },
                    },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Resultado del lote procesado y alertas de discrepancia detectadas.' } },
        },
      },
    },
    'x-siged-metrik-bilateral-contract': METRIK_TO_SIGED_RECOMMENDED_APIS,
  };
}
