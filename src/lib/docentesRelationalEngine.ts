import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { OFFICIAL_UNISIMON_FACULTIES, normalizeUnisimonFaculty } from './unisimonFaculties';
import { resolveCanonicalTeamMember } from './unisimonTeamMaster';
import { getOrComputeServerCache } from './fastModuleCache';

export type AffiliationPurityTier =
  | 'VERIFICADA_FUERTE'
  | 'CON_PENDIENTES_REVISION'
  | 'SOLO_IDENTIFICADORES'
  | 'SIN_TRAZA_EXTERNA';

export type AffiliationAnchorKind =
  | 'AF-ID Scopus'
  | 'GRID Dimensions'
  | 'ORCID'
  | 'ROR OpenAlex';

export interface DocenteAffiliationPurity {
  tier: AffiliationPurityTier;
  confirmedWorksCount: number;
  pendingReviewCount: number;
  rejectedHomonymCount: number;
  anchors: AffiliationAnchorKind[];
}

export function getRelationalAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function cleanDigits(raw?: string | null): string | null {
  const d = String(raw || '').replace(/\D/g, '');
  return d.length >= 4 ? d : null;
}

export function normKey(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s@.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchAllPgRows<T = any>(
  admin: SupabaseClient,
  table: string,
  selectCols = '*',
  orderCol?: { column: string; ascending?: boolean }
): Promise<T[]> {
  const out: T[] = [];
  let from = 0;
  const step = 1000;
  while (true) {
    let q = admin.from(table).select(selectCols);
    if (orderCol) {
      q = q.order(orderCol.column, { ascending: orderCol.ascending ?? true });
    }
    const { data, error } = await q.range(from, from + step - 1);
    if (error) throw new Error(`[${table}] ${error.message}`);
    if (!data || data.length === 0) break;
    out.push(...(data as T[]));
    if (data.length < step) break;
    from += step;
  }
  return out;
}

interface FacultyLookupRow {
  id: string;
  name: string | null;
}

interface ResearcherLookupRow {
  id: string;
  doc_id: string | null;
  doc_id_alt?: string | null;
  name: string;
  legal_name?: string | null;
  email: string | null;
  faculty: string;
  faculty_id: string | null;
}

export interface RelationalLookupMaps {
  facultyNameToId: Map<string, string>;
  findResearcher: (params: {
    cedula?: string | null;
    email?: string | null;
    name?: string | null;
    altName?: string | null;
  }) => { id: string; doc_id: string | null; name: string; email: string | null; faculty: string; faculty_id: string | null } | null;
  resolveStaffId: (rawNameOrEmail?: string | null) => { id: string; canonicalName: string; assignedFaculty: string | null } | null;
}

export async function buildRelationalLookupMaps(admin?: SupabaseClient): Promise<RelationalLookupMaps> {
  const client = admin || getRelationalAdminClient();
  const [faculties, researchers] = await Promise.all([
    fetchAllPgRows<FacultyLookupRow>(client, 'faculties', 'id, name'),
    fetchAllPgRows<ResearcherLookupRow>(client, 'researchers', 'id, doc_id, doc_id_alt, name, legal_name, email, faculty, faculty_id'),
  ]);

  const facultyNameToId = new Map<string, string>();
  for (const f of faculties) {
    if (f.name) facultyNameToId.set(f.name, f.id);
  }

  const byCedula = new Map<string, ResearcherLookupRow>();
  const byEmail = new Map<string, ResearcherLookupRow>();
  const byName = new Map<string, ResearcherLookupRow>();

  for (const r of researchers) {
    const c1 = cleanDigits(r.doc_id);
    const c2 = cleanDigits(r.doc_id_alt);
    if (c1) byCedula.set(c1, r);
    if (c2) byCedula.set(c2, r);
    if (r.email) byEmail.set(normKey(r.email), r);
    if (r.name) byName.set(normKey(r.name), r);
    if (r.legal_name) byName.set(normKey(r.legal_name), r);
  }

  const findResearcher: RelationalLookupMaps['findResearcher'] = ({ cedula, email, name, altName }) => {
    const c = cleanDigits(cedula);
    if (c && byCedula.has(c)) return byCedula.get(c)!;
    if (email && byEmail.has(normKey(email))) return byEmail.get(normKey(email))!;
    if (name && byName.has(normKey(name))) return byName.get(normKey(name))!;
    if (altName && byName.has(normKey(altName))) return byName.get(normKey(altName))!;
    if (name) {
      const firstPart = String(name).split(/[,;/|]/)[0].trim();
      if (firstPart && byName.has(normKey(firstPart))) return byName.get(normKey(firstPart))!;
    }
    return null;
  };

  const resolveStaffId: RelationalLookupMaps['resolveStaffId'] = (raw) => {
    const m = resolveCanonicalTeamMember(raw);
    if (!m) return null;
    return { id: m.id, canonicalName: m.canonicalName, assignedFaculty: m.assignedFaculty };
  };

  return { facultyNameToId, findResearcher, resolveStaffId };
}

export interface CompactDocenteOption {
  id: string;
  docId: string | null;
  docIdAlt: string | null;
  name: string;
  legalName: string | null;
  email: string | null;
  faculty: string;
  program: string | null;
  campus: string;
  groupName: string | null;
  groupCode: string | null;
  categoryMinciencias: string | null;
  orcid: string | null;
  scopusAuthorId: string | null;
  scopusAuthorIds: string[];
}

interface ResearcherCompactRow {
  id: string;
  doc_id?: string | null;
  doc_id_alt?: string | null;
  name: string;
  legal_name?: string | null;
  email?: string | null;
  faculty?: string | null;
  program?: string | null;
  campus?: string | null;
  group_name?: string | null;
  group_code?: string | null;
  category_2024?: string | null;
  orcid?: string | null;
  scopus_author_id?: string | null;
  scopus_author_ids?: string[] | null;
}

export async function loadDocentesCompactFromPg(admin?: SupabaseClient, forceRefresh = false): Promise<CompactDocenteOption[]> {
  return getOrComputeServerCache(
    'docentes-compact',
    'all',
    async () => {
      const client = admin || getRelationalAdminClient();
      const rows = await fetchAllPgRows<ResearcherCompactRow>(
        client,
        'researchers',
        'id, doc_id, doc_id_alt, name, legal_name, email, faculty, program, campus, group_name, group_code, category_2024, orcid, scopus_author_id, scopus_author_ids',
        { column: 'name', ascending: true }
      );

      return rows.map((r) => ({
        id: r.doc_id || r.id,
        docId: r.doc_id || null,
        docIdAlt: r.doc_id_alt || null,
        name: r.name,
        legalName: r.legal_name || null,
        email: r.email || null,
        faculty: normalizeUnisimonFaculty(r.faculty, r.program || '', { fallback: 'Ciencias de la Salud' }),
        program: r.program || null,
        campus: r.campus || 'Barranquilla',
        groupName: r.group_name || null,
        groupCode: r.group_code || null,
        categoryMinciencias: r.category_2024 || null,
        orcid: r.orcid || null,
        scopusAuthorId: r.scopus_author_id || null,
        scopusAuthorIds: Array.isArray(r.scopus_author_ids) ? r.scopus_author_ids : [],
      }));
    },
    { forceRefresh }
  );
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

interface BookSnapshotItemRow {
  bookId?: string;
  id?: string;
  title?: string | null;
  year?: number | string | null;
  roles?: string[];
  isbn?: string | null;
  bongaUrl?: string | null;
  proRataCostCOP?: number | null;
  totalBookCostCOP?: number | null;
  [key: string]: unknown;
}

interface BooksSnapshotPayload {
  count?: number;
  asAuthor?: number;
  asEditorCompiler?: number;
  proRataCostCOP?: number;
  totalObrasCostCOP?: number;
  items?: BookSnapshotItemRow[];
}

interface Researcher360PgRow {
  id: string;
  doc_id?: string | null;
  doc_id_alt?: string | null;
  name: string;
  legal_name?: string | null;
  email?: string | null;
  faculty?: string | null;
  program?: string | null;
  campus?: string | null;
  group_name?: string | null;
  group_code?: string | null;
  category_2024?: string | null;
  orcid?: string | null;
  scopus_author_id?: string | null;
  scopus_author_ids?: string[] | null;
  sources?: string[] | null;
  books_snapshot?: BooksSnapshotPayload | null;
  h_index_scopus?: number | null;
  h_index_unisimon?: number | null;
  i10_index_unisimon?: number | null;
  scopus_docs_total?: number | null;
  scopus_citations_total?: number | null;
  unisimon_docs_total?: number | null;
  unisimon_citations_total?: number | null;
  scopus_coauthors_count?: number | null;
  scopus_pub_range?: string | null;
  h_index_openalex?: number | null;
  i10_index_openalex?: number | null;
  citedness_2yr?: number | null;
}

interface ApcPgRow {
  id: string;
  year?: number | null;
  researcher_id?: string | null;
  cedula?: string | null;
  investigador?: string | null;
  articulo?: string | null;
  revista?: string | null;
  cuartil?: string | null;
  valor_pagado_pesos?: number | null;
  es_proyectado?: boolean | null;
  estado_final?: string | null;
  estado_solicitud?: string | null;
  en_scopus?: boolean | null;
  en_scopus_afid_unisimon?: boolean | null;
  scopus_eid?: string | null;
  scopus_cited_by?: number | null;
}

interface TranslationPgRow {
  id: string;
  assignment_number?: string | null;
  year?: number | null;
  researcher_id?: string | null;
  cedula?: string | null;
  investigador_estandarizado?: string | null;
  researcher_team?: string | null;
  service?: string | null;
  manuscript_title?: string | null;
  journal?: string | null;
  quartile?: string | null;
  word_count?: number | null;
  fee_usd?: number | null;
  fee_cop_estimado?: number | null;
  status?: string | null;
}

interface DossierPgRow {
  id: string;
  article_code?: string | null;
  year?: number | null;
  origin_kind?: string | null;
  researcher_id?: string | null;
  doc_id?: string | null;
  author_name?: string | null;
  title?: string | null;
  journal_name?: string | null;
  quartile?: string | null;
  apc_cost_cop?: number | null;
  translation_cost_usd?: number | null;
}

interface SimilarityPgRow {
  id: string;
  year?: number | null;
  researcher_id?: string | null;
  inferred_author?: string | null;
  file_name?: string | null;
  doc_type?: string | null;
  similarity_pct?: number | null;
  ai_pct?: number | null;
  status?: string | null;
}

interface MentoringPgRow {
  id: string;
  session_date?: string | null;
  action?: string | null;
  mentor_name?: string | null;
  researcher_id?: string | null;
  researcher_name?: string | null;
  researcher_email?: string | null;
}

interface CertificatePgRow {
  id: string;
  consecutive_number?: string | number | null;
  certificate_type?: string | null;
  recipient_name?: string | null;
  recipient_cedula?: string | null;
  title_reference?: string | null;
  status?: string | null;
  issue_date?: string | null;
}

interface JornadaPgRow {
  id: string;
  edition_id?: string | null;
  researcher_id?: string | null;
  documento?: string | null;
  nombre?: string | null;
  horas_acumuladas?: number | null;
  cumple_certificacion?: boolean | null;
}

interface CurationPgRow {
  doc_id?: string | null;
  item_kind?: string | null;
  item_key?: string | null;
  decision?: string | null;
}

interface ScopusInstPgRow {
  eid?: string | null;
  cited_by_count?: number | null;
  open_access?: boolean | null;
  unisimon_author_ids?: string[] | null;
}

interface VerifiedWorkPgRow {
  researcher_id?: string | null;
  doc_id?: string | null;
  work_key: string;
  eid?: string | null;
  category?: string | null;
  cited_by_count?: number | null;
  confidence_status?: string | null;
  unisimon_affiliation_verified?: boolean | null;
  affiliation_evidence?: string | null;
  source_origin?: string | null;
}

/**
 * Ensambla en vivo el consolidado 360° de Docentes Unisimón directamente desde las tablas
 * relacionales de PostgreSQL (researchers + apc_payments + translation_orders + manuscript_dossiers
 * + similarity_reviews + mentoring_sessions + certificates + jornada_participants + books + researcher_verified_works).
 */
export async function loadDocentes360FromPg(admin?: SupabaseClient, forceRefresh = false) {
  return getOrComputeServerCache(
    'docentes-360',
    'all',
    () => computeDocentes360FromPgUncached(admin),
    { forceRefresh }
  );
}

async function computeDocentes360FromPgUncached(admin?: SupabaseClient) {
  const client = admin || getRelationalAdminClient();

  const [
    researchers,
    apcRows,
    transRows,
    dossierRows,
    simRows,
    mentoringRows,
    certRows,
    jornadaRows,
    curationExclusions,
    scopusInstPubs,
    verifiedWorksRows,
  ] = await Promise.all([
    fetchAllPgRows<Researcher360PgRow>(
      client,
      'researchers',
      'id, doc_id, doc_id_alt, name, legal_name, email, faculty, program, campus, group_name, group_code, category_2024, orcid, scopus_author_id, scopus_author_ids, sources, books_snapshot, h_index_scopus, h_index_unisimon, i10_index_unisimon, scopus_docs_total, scopus_citations_total, unisimon_docs_total, unisimon_citations_total, scopus_coauthors_count, scopus_pub_range, h_index_openalex, i10_index_openalex, citedness_2yr'
    ),
    fetchAllPgRows<ApcPgRow>(
      client,
      'apc_payments',
      'id, year, researcher_id, cedula, investigador, articulo, revista, cuartil, valor_pagado_pesos, es_proyectado, estado_final, estado_solicitud, en_scopus, en_scopus_afid_unisimon, scopus_eid, scopus_cited_by'
    ),
    fetchAllPgRows<TranslationPgRow>(
      client,
      'translation_orders',
      'id, assignment_number, year, researcher_id, cedula, investigador_estandarizado, researcher_team, service, manuscript_title, journal, quartile, word_count, fee_usd, fee_cop_estimado, status'
    ),
    fetchAllPgRows<DossierPgRow>(
      client,
      'manuscript_dossiers',
      'id, article_code, year, origin_kind, researcher_id, doc_id, author_name, title, journal_name, quartile, apc_cost_cop, translation_cost_usd'
    ),
    fetchAllPgRows<SimilarityPgRow>(
      client,
      'similarity_reviews',
      'id, year, researcher_id, inferred_author, file_name, doc_type, similarity_pct, ai_pct, status'
    ),
    fetchAllPgRows<MentoringPgRow>(
      client,
      'mentoring_sessions',
      'id, session_date, action, mentor_name, researcher_id, researcher_name, researcher_email'
    ),
    fetchAllPgRows<CertificatePgRow>(
      client,
      'certificates',
      'id, consecutive_number, certificate_type, recipient_name, recipient_cedula, title_reference, status, issue_date'
    ),
    fetchAllPgRows<JornadaPgRow>(
      client,
      'jornada_participants',
      'id, edition_id, researcher_id, documento, nombre, horas_acumuladas, cumple_certificacion'
    ),
    fetchAllPgRows<CurationPgRow>(
      client,
      'researcher_production_curation',
      'doc_id, item_kind, item_key, decision'
    ).catch(() => [] as CurationPgRow[]),
    fetchAllPgRows<ScopusInstPgRow>(
      client,
      'scopus_institutional_publications',
      'eid, cited_by_count, open_access, unisimon_author_ids'
    ).catch(() => [] as ScopusInstPgRow[]),
    fetchAllPgRows<VerifiedWorkPgRow>(
      client,
      'researcher_verified_works',
      'researcher_id, doc_id, work_key, eid, category, cited_by_count, confidence_status, unisimon_affiliation_verified, affiliation_evidence, source_origin'
    ).catch(() => [] as VerifiedWorkPgRow[]),
  ]);

  // Index institutional Scopus papers by Scopus AU-ID for instant fallback Unisimón H-index / i10-index
  const instPubsByAuId = new Map<string, Array<{ eid: string; cites: number; oa: boolean }>>();
  for (const sp of scopusInstPubs || []) {
    const auids: string[] = Array.isArray(sp.unisimon_author_ids) ? sp.unisimon_author_ids : [];
    for (const rawId of auids) {
      const cleanId = String(rawId || '').replace(/\D/g, '');
      if (!cleanId) continue;
      if (!instPubsByAuId.has(cleanId)) instPubsByAuId.set(cleanId, []);
      instPubsByAuId.get(cleanId)!.push({
        eid: String(sp.eid || ''),
        cites: Number(sp.cited_by_count || 0),
        oa: Boolean(sp.open_access),
      });
    }
  }

  const excludedBookKeysByDocId = new Map<string, Set<string>>();
  const curationWorkDecisionByDocKey = new Map<string, 'CONFIRMED' | 'EXCLUDED'>();
  const docIdsWithWorkCuration = new Set<string>();

  for (const cur of curationExclusions || []) {
    if (!cur.doc_id || !cur.item_key) continue;
    const rawDoc = String(cur.doc_id).trim();
    const normDoc = cleanDigits(rawDoc) || rawDoc;
    if (cur.item_kind === 'book') {
      if (cur.decision === 'EXCLUDED') {
        if (!excludedBookKeysByDocId.has(rawDoc)) excludedBookKeysByDocId.set(rawDoc, new Set());
        excludedBookKeysByDocId.get(rawDoc)!.add(String(cur.item_key));
      }
    } else if (cur.decision === 'CONFIRMED' || cur.decision === 'EXCLUDED') {
      docIdsWithWorkCuration.add(normDoc);
      curationWorkDecisionByDocKey.set(`${normDoc}:${cur.item_key}`, cur.decision);
    }
  }

  // Index researchers by UUID, cedula, and normalized name
  const resByUuid = new Map<string, Researcher360PgRow>();
  const uuidByCedula = new Map<string, string>();
  const uuidByName = new Map<string, string>();

  for (const r of researchers) {
    resByUuid.set(r.id, r);
    const c1 = cleanDigits(r.doc_id);
    const c2 = cleanDigits(r.doc_id_alt);
    if (c1) uuidByCedula.set(c1, r.id);
    if (c2) uuidByCedula.set(c2, r.id);
    if (r.name) uuidByName.set(normKey(r.name), r.id);
    if (r.legal_name) uuidByName.set(normKey(r.legal_name), r.id);
  }

  const resolveUuid = (fk?: string | null, ced?: string | null, nm?: string | null): string | null => {
    if (fk && resByUuid.has(fk)) return fk;
    const c = cleanDigits(ced);
    if (c && uuidByCedula.has(c)) return uuidByCedula.get(c)!;
    if (nm && uuidByName.has(normKey(nm))) return uuidByName.get(normKey(nm))!;
    return null;
  };

  // Group child records by researcher UUID
  const apcByRes = new Map<string, ApcPgRow[]>();
  for (const p of apcRows) {
    if (isExcludedApcStatus(p.estado_final) || isExcludedApcStatus(p.estado_solicitud)) continue;
    const uid = resolveUuid(p.researcher_id, p.cedula, p.investigador);
    if (!uid) continue;
    if (!apcByRes.has(uid)) apcByRes.set(uid, []);
    apcByRes.get(uid)!.push(p);
  }

  const transByRes = new Map<string, TranslationPgRow[]>();
  for (const o of transRows) {
    if (o.status === 'Cancelado') continue;
    const uid = resolveUuid(o.researcher_id, o.cedula, o.investigador_estandarizado || o.researcher_team);
    if (!uid) continue;
    if (!transByRes.has(uid)) transByRes.set(uid, []);
    transByRes.get(uid)!.push(o);
  }

  const dossiersByRes = new Map<string, DossierPgRow[]>();
  for (const a of dossierRows) {
    if (a.origin_kind && a.origin_kind !== 'operativo') continue;
    const uid = resolveUuid(a.researcher_id, a.doc_id, a.author_name);
    if (!uid) continue;
    if (!dossiersByRes.has(uid)) dossiersByRes.set(uid, []);
    dossiersByRes.get(uid)!.push(a);
  }

  const simByRes = new Map<string, SimilarityPgRow[]>();
  for (const s of simRows) {
    const uid = resolveUuid(s.researcher_id, null, s.inferred_author);
    if (!uid) continue;
    if (!simByRes.has(uid)) simByRes.set(uid, []);
    simByRes.get(uid)!.push(s);
  }

  const mentByRes = new Map<string, MentoringPgRow[]>();
  for (const m of mentoringRows) {
    const uid = resolveUuid(m.researcher_id, null, m.researcher_name);
    if (!uid) continue;
    if (!mentByRes.has(uid)) mentByRes.set(uid, []);
    mentByRes.get(uid)!.push(m);
  }

  const certsByRes = new Map<string, CertificatePgRow[]>();
  for (const c of certRows) {
    const uid = resolveUuid(null, c.recipient_cedula, c.recipient_name);
    if (!uid) continue;
    if (!certsByRes.has(uid)) certsByRes.set(uid, []);
    certsByRes.get(uid)!.push(c);
  }

  const jornByRes = new Map<string, JornadaPgRow[]>();
  for (const j of jornadaRows) {
    const uid = resolveUuid(j.researcher_id, j.documento, j.nombre);
    if (!uid) continue;
    if (!jornByRes.has(uid)) jornByRes.set(uid, []);
    jornByRes.get(uid)!.push(j);
  }

  const verifiedWorksByRes = new Map<string, VerifiedWorkPgRow[]>();
  for (const w of verifiedWorksRows || []) {
    const uid = resolveUuid(w.researcher_id, w.doc_id, null);
    if (!uid) continue;
    if (!verifiedWorksByRes.has(uid)) verifiedWorksByRes.set(uid, []);
    verifiedWorksByRes.get(uid)!.push(w);
  }

  let withCedula = 0;
  let withEmail = 0;
  let withOrcid = 0;
  let withScopusAuId = 0;
  let activeWithServices = 0;
  let sumApcCOP = 0;
  let sumTranslationsCOP = 0;
  let sumTranslationsUSD = 0;
  let sumBooksProRataCOP = 0;

  const docentes = researchers.map((r) => {
    const canonFac = normalizeUnisimonFaculty(r.faculty, r.program || '', { fallback: 'Ciencias de la Salud' });
    const myApc = (apcByRes.get(r.id) || []).sort((a, b) => (b.year || 0) - (a.year || 0));
    const myTrans = (transByRes.get(r.id) || []).sort((a, b) => (b.year || 0) - (a.year || 0));
    const myDossiers = dossiersByRes.get(r.id) || [];
    const mySim = simByRes.get(r.id) || [];
    const myMent = mentByRes.get(r.id) || [];
    const myCerts = certsByRes.get(r.id) || [];
    const myJorn = jornByRes.get(r.id) || [];
    const myVerifiedWorks = verifiedWorksByRes.get(r.id) || [];

    const apcPaidCOP = myApc.filter((p) => !p.es_proyectado).reduce((s, p) => s + Number(p.valor_pagado_pesos || 0), 0);
    const apcProjCOP = myApc.filter((p) => p.es_proyectado).reduce((s, p) => s + Number(p.valor_pagado_pesos || 0), 0);
    const apcTotalCOP = apcPaidCOP + apcProjCOP;
    const apcQ1 = myApc.filter((p) => p.cuartil === 'Q1').length;
    const apcQ2 = myApc.filter((p) => p.cuartil === 'Q2').length;
    const apcScopusCount = myApc.filter((p) => p.en_scopus).length;
    const apcMissingAfid = myApc.filter((p) => p.en_scopus && !p.en_scopus_afid_unisimon).length;
    const apcCitations = myApc.reduce((s, p) => s + Number(p.scopus_cited_by || 0), 0);

    const transWords = myTrans.reduce((s, o) => s + Number(o.word_count || 0), 0);
    const transUSD = Math.round(myTrans.reduce((s, o) => s + Number(o.fee_usd || 0), 0) * 100) / 100;
    const transCOP = myTrans.reduce(
      (s, o) => s + (Number(o.fee_cop_estimado) || Math.round(Number(o.fee_usd || 0) * 3950)),
      0
    );

    const bSnap: BooksSnapshotPayload = r.books_snapshot && typeof r.books_snapshot === 'object' ? r.books_snapshot : {};
    const exBookSet = r.doc_id ? excludedBookKeysByDocId.get(String(r.doc_id).trim()) : undefined;
    const rawBookItems: BookSnapshotItemRow[] = Array.isArray(bSnap.items) ? bSnap.items : [];
    const bookItems = exBookSet
      ? rawBookItems.filter(
          (b) => !exBookSet.has(String(b.bookId || b.isbn || b.title)) && !exBookSet.has(String(b.title || ''))
        )
      : rawBookItems;
    const booksCount = exBookSet ? bookItems.length : Number(bSnap.count ?? bookItems.length);
    const booksProRataCOP = Number(bSnap.proRataCostCOP || 0);
    const booksTotalObrasCOP = Number(bSnap.totalObrasCostCOP || 0);

    const simAvg =
      mySim.length > 0
        ? Math.round(
            (mySim.reduce((s, x) => s + Number(x.similarity_pct || 0), 0) / mySim.length) * 100
          ) / 100
        : null;

    const activeModulesCount =
      (myApc.length > 0 ? 1 : 0) +
      (myTrans.length > 0 ? 1 : 0) +
      (booksCount > 0 ? 1 : 0) +
      (myDossiers.length > 0 ? 1 : 0) +
      (mySim.length > 0 ? 1 : 0) +
      (myMent.length > 0 ? 1 : 0) +
      (myCerts.length > 0 ? 1 : 0) +
      (myJorn.length > 0 ? 1 : 0);

    const investmentCOP = apcTotalCOP + transCOP + booksProRataCOP;
    const totalProducts = myApc.length + myTrans.length + booksCount;

    if (r.doc_id) withCedula++;
    if (r.email) withEmail++;
    if (r.orcid) withOrcid++;
    if (r.scopus_author_id || (Array.isArray(r.scopus_author_ids) && r.scopus_author_ids.length > 0)) withScopusAuId++;
    if (activeModulesCount > 0) activeWithServices++;

    sumApcCOP += apcTotalCOP;
    sumTranslationsCOP += transCOP;
    sumTranslationsUSD += transUSD;
    sumBooksProRataCOP += booksProRataCOP;

    const allAuIds = Array.from(
      new Set(
        [
          ...(Array.isArray(r.scopus_author_ids) ? r.scopus_author_ids : []),
          r.scopus_author_id,
        ]
          .map((x) => String(x || '').replace(/\D/g, ''))
          .filter(Boolean)
      )
    );

    const normDocKey = cleanDigits(r.doc_id) || (r.doc_id ? String(r.doc_id).trim() : '');
    const hasWorkCuration = Boolean(normDocKey && docIdsWithWorkCuration.has(normDocKey));

    let confirmedWorksCount = 0;
    let pendingReviewCount = 0;
    let rejectedHomonymCount = 0;
    let hasAfidWorkEvidence = false;
    let hasGridDimensionsEvidence = false;
    let hasRorOpenAlexEvidence = false;
    let hasOrcidWorkEvidence = false;

    const blockedEids = new Set<string>();
    const confirmedWorkEids = new Set<string>();
    const cleanUsbCitesMap = new Map<string, { cites: number; isScopus: boolean }>();

    for (const w of myVerifiedWorks) {
      const curDec = normDocKey ? curationWorkDecisionByDocKey.get(`${normDocKey}:${w.work_key}`) : undefined;
      const eidStr = w.eid ? String(w.eid).trim() : '';

      if (curDec === 'EXCLUDED') {
        if (w.confidence_status === 'REJECTED_HOMONYM') {
          rejectedHomonymCount += 1;
        }
        if (eidStr) blockedEids.add(eidStr);
        continue;
      }

      if (w.confidence_status === 'REJECTED_HOMONYM' && curDec !== 'CONFIRMED') {
        rejectedHomonymCount += 1;
        if (eidStr) blockedEids.add(eidStr);
        continue;
      }

      if (
        (w.confidence_status === 'PENDING_CONFIRMATION' || w.unisimon_affiliation_verified === false) &&
        curDec !== 'CONFIRMED'
      ) {
        pendingReviewCount += 1;
        if (eidStr) blockedEids.add(eidStr);
        continue;
      }

      // Confirmed Unisimón work
      confirmedWorksCount += 1;
      if (eidStr) confirmedWorkEids.add(eidStr);

      const evLower = String(w.affiliation_evidence || '').toLowerCase();
      if (
        eidStr ||
        w.category === 'scopus_unisimon' ||
        evLower.includes('af-id') ||
        evLower.includes('60106970') ||
        evLower.includes('60112687') ||
        evLower.includes('60105372')
      ) {
        hasAfidWorkEvidence = true;
      }
      if (
        evLower.includes('dimensions') ||
        evLower.includes('grid.441873.d') ||
        evLower.includes('grid.1081854.31') ||
        evLower.includes('grid unisim')
      ) {
        hasGridDimensionsEvidence = true;
      }
      if (
        w.source_origin === 'openalex_api' ||
        evLower.includes('openalex') ||
        evLower.includes('ror') ||
        evLower.includes('02njbw696')
      ) {
        hasRorOpenAlexEvidence = true;
      }
      if (evLower.includes('orcid')) {
        hasOrcidWorkEvidence = true;
      }

      if (w.category !== 'preprint_unisimon' && w.category !== 'pending_affiliation_review') {
        const dedupKey = eidStr || String(w.work_key);
        const cVal = Number(w.cited_by_count || 0);
        const isScop = Boolean(eidStr || w.category === 'scopus_unisimon');
        const prev = cleanUsbCitesMap.get(dedupKey);
        cleanUsbCitesMap.set(dedupKey, {
          cites: prev ? Math.max(prev.cites, cVal) : cVal,
          isScopus: Boolean(prev?.isScopus || isScop),
        });
      }
    }

    // Merge institutional Scopus papers not blocked/quarantined
    const uniqueInstByEid = new Map<string, { cites: number; oa: boolean }>();
    for (const auid of allAuIds) {
      for (const p of instPubsByAuId.get(auid) || []) {
        if (p.eid && !blockedEids.has(p.eid)) {
          uniqueInstByEid.set(p.eid, { cites: p.cites, oa: p.oa });
        }
      }
    }

    for (const [eid, info] of uniqueInstByEid.entries()) {
      hasAfidWorkEvidence = true;
      if (!confirmedWorkEids.has(eid)) {
        confirmedWorksCount += 1;
        confirmedWorkEids.add(eid);
      }
      const prev = cleanUsbCitesMap.get(eid);
      cleanUsbCitesMap.set(eid, {
        cites: prev ? Math.max(prev.cites, info.cites) : info.cites,
        isScopus: true,
      });
    }

    if (myApc.some((p) => p.en_scopus && p.en_scopus_afid_unisimon)) {
      hasAfidWorkEvidence = true;
    }

    const anchors: AffiliationAnchorKind[] = [];
    if (hasAfidWorkEvidence || allAuIds.length > 0) {
      anchors.push('AF-ID Scopus');
    }
    if (hasGridDimensionsEvidence) {
      anchors.push('GRID Dimensions');
    }
    if (Boolean(r.orcid && String(r.orcid).trim()) || hasOrcidWorkEvidence) {
      anchors.push('ORCID');
    }
    if (hasRorOpenAlexEvidence || r.h_index_openalex != null) {
      anchors.push('ROR OpenAlex');
    }

    let purityTier: AffiliationPurityTier;
    if (pendingReviewCount > 0 || (rejectedHomonymCount > 0 && confirmedWorksCount === 0)) {
      purityTier = 'CON_PENDIENTES_REVISION';
    } else if (confirmedWorksCount > 0 || myApc.some((p) => p.en_scopus && p.en_scopus_afid_unisimon)) {
      purityTier = 'VERIFICADA_FUERTE';
    } else if (anchors.length > 0) {
      purityTier = 'SOLO_IDENTIFICADORES';
    } else {
      purityTier = 'SIN_TRAZA_EXTERNA';
    }

    const affiliationPurity: DocenteAffiliationPurity = {
      tier: purityTier,
      confirmedWorksCount,
      pendingReviewCount,
      rejectedHomonymCount,
      anchors,
    };

    const cleanUsbEntries = Array.from(cleanUsbCitesMap.values());
    const instCiteList = cleanUsbEntries.map((x) => x.cites).sort((a, b) => b - a);
    let calcHUsb = 0;
    for (let i = 0; i < instCiteList.length; i++) {
      if (instCiteList[i] >= i + 1) calcHUsb = i + 1;
      else break;
    }
    const calcI10Usb = instCiteList.filter((c) => c >= 10).length;
    const calcUsbDocs = instCiteList.length;
    const calcUsbCites = instCiteList.reduce((s, c) => s + c, 0);
    const scopusOnlyCites = cleanUsbEntries
      .filter((x) => x.isScopus)
      .map((x) => x.cites)
      .sort((a, b) => b - a);
    let calcHScopusUsb = 0;
    for (let i = 0; i < scopusOnlyCites.length; i++) {
      if (scopusOnlyCites[i] >= i + 1) calcHScopusUsb = i + 1;
      else break;
    }
    const calcScopusUsbDocs = scopusOnlyCites.length;
    const calcScopusUsbCites = scopusOnlyCites.reduce((s, c) => s + c, 0);

    // Anti-inflation rule: never let Math.max re-inflate depurated metrics with stale researcher columns
    const hasAuditedWorks = myVerifiedWorks.length > 0 || hasWorkCuration;
    const hIndexUnisimon = hasAuditedWorks
      ? calcHUsb
      : calcUsbDocs > 0
        ? calcHUsb
        : Number(r.h_index_unisimon ?? 0);
    const i10IndexUnisimon = hasAuditedWorks
      ? calcI10Usb
      : calcUsbDocs > 0
        ? calcI10Usb
        : Number(r.i10_index_unisimon ?? 0);
    const unisimonDocsTotal = hasAuditedWorks
      ? calcUsbDocs
      : calcUsbDocs > 0
        ? calcUsbDocs
        : Number(r.unisimon_docs_total ?? 0);
    const unisimonCitationsTotal = hasAuditedWorks
      ? calcUsbCites
      : calcUsbDocs > 0
        ? calcUsbCites
        : Number(r.unisimon_citations_total ?? 0);

    const hIndexScopus =
      r.h_index_scopus != null
        ? Math.max(Number(r.h_index_scopus), calcHScopusUsb)
        : allAuIds.length > 0 && (calcHScopusUsb > 0 || (!hasAuditedWorks && hIndexUnisimon > 0))
          ? (calcHScopusUsb || hIndexUnisimon)
          : null;
    const scopusDocsTotal =
      r.scopus_docs_total != null
        ? Math.max(Number(r.scopus_docs_total), calcScopusUsbDocs)
        : (calcScopusUsbDocs || (hasAuditedWorks ? null : unisimonDocsTotal || null));
    const scopusCitationsTotal =
      r.scopus_citations_total != null
        ? Math.max(Number(r.scopus_citations_total), calcScopusUsbCites, apcCitations)
        : Math.max(calcScopusUsbCites, hasAuditedWorks ? 0 : unisimonCitationsTotal, apcCitations);

    return {
      id: r.doc_id || r.id,
      docId: r.doc_id || null,
      docIdAlt: r.doc_id_alt || null,
      researcherDbId: r.id,
      name: r.name,
      legalName: r.legal_name || null,
      email: r.email || null,
      faculty: canonFac,
      program: r.program || null,
      campus: r.campus || 'Barranquilla',
      groupName: r.group_name || null,
      groupCode: r.group_code || null,
      categoryMinciencias: r.category_2024 || null,
      orcid: r.orcid || null,
      scopusAuthorId: r.scopus_author_id || allAuIds[0] || null,
      scopusAuthorIds: allAuIds,
      affiliationPurity,
      authorMetrics: {
        hIndexScopus,
        hIndexUnisimon,
        i10IndexUnisimon,
        scopusDocsTotal,
        scopusCitationsTotal,
        unisimonDocsTotal,
        unisimonCitationsTotal,
        citesPerDocUnisimon: unisimonDocsTotal > 0 ? Number((unisimonCitationsTotal / unisimonDocsTotal).toFixed(1)) : 0,
        coauthorsCount: r.scopus_coauthors_count != null ? Number(r.scopus_coauthors_count) : null,
        pubRange: r.scopus_pub_range || null,
        hIndexOpenAlex: r.h_index_openalex != null ? Number(r.h_index_openalex) : null,
        i10IndexOpenAlex: r.i10_index_openalex != null ? Number(r.i10_index_openalex) : null,
        citedness2yr: r.citedness_2yr != null ? Number(r.citedness_2yr) : null,
      },
      sources: Array.isArray(r.sources) && r.sources.length > 0 ? r.sources : ['researchers_pg'],
      apc: {
        count: myApc.length,
        paidCOP: apcPaidCOP,
        projectedCOP: apcProjCOP,
        totalCOP: apcTotalCOP,
        q1: apcQ1,
        q2: apcQ2,
        scopusCount: apcScopusCount,
        missingAfidCount: apcMissingAfid,
        citations: apcCitations,
        items: myApc.map((p) => ({
          id: p.id,
          year: p.year,
          title: p.articulo,
          journal: p.revista,
          quartile: p.cuartil || 'S/C',
          cop: Number(p.valor_pagado_pesos || 0),
          isProjected: Boolean(p.es_proyectado),
          inScopus: Boolean(p.en_scopus),
          scopusEid: p.scopus_eid || null,
          citations: Number(p.scopus_cited_by || 0),
          status: p.estado_final || 'PAGADA',
        })),
      },
      translations: {
        count: myTrans.length,
        words: transWords,
        totalUSD: transUSD,
        totalCOP: transCOP,
        items: myTrans.map((o) => ({
          id: o.id,
          code: o.assignment_number,
          year: o.year,
          service: o.service,
          title: o.manuscript_title,
          journal: o.journal,
          quartile: o.quartile,
          words: Number(o.word_count || 0),
          usd: Number(o.fee_usd || 0),
          cop: Number(o.fee_cop_estimado) || Math.round(Number(o.fee_usd || 0) * 3950),
          status: o.status,
        })),
      },
      books: {
        count: booksCount,
        asAuthor: Number(bSnap.asAuthor ?? 0),
        asEditorCompiler: Number(bSnap.asEditorCompiler ?? 0),
        proRataCostCOP: booksProRataCOP,
        totalObrasCostCOP: booksTotalObrasCOP,
        items: bookItems,
      },
      articulos: {
        count: myDossiers.length,
        items: myDossiers.map((a) => ({
          id: a.id,
          code: a.article_code,
          year: a.year,
          title: a.title,
          journal: a.journal_name,
          quartile: a.quartile,
        })),
      },
      similitud: {
        count: mySim.length,
        avgSimilarityPct: simAvg,
        items: mySim.map((s) => ({
          id: s.id,
          year: s.year,
          title: s.file_name,
          docType: s.doc_type,
          similarityPct: s.similarity_pct,
          aiPct: s.ai_pct,
          status: s.status,
        })),
      },
      mentorias: {
        count: myMent.length,
        items: myMent.map((m) => ({
          id: m.id,
          date: m.session_date,
          action: m.action,
          mentor: m.mentor_name,
        })),
      },
      certificados: {
        count: myCerts.length,
        items: myCerts.map((c) => ({
          id: c.id,
          code: c.consecutive_number,
          type: c.certificate_type,
          title: c.title_reference,
          status: c.status,
          date: c.issue_date,
        })),
      },
      jornadas: {
        count: myJorn.length,
        certifiedCount: myJorn.filter((j) => j.cumple_certificacion).length,
        items: myJorn.map((j) => ({
          id: j.id,
          editionId: j.edition_id,
          hours: Number(j.horas_acumuladas || 0),
          certified: Boolean(j.cumple_certificacion),
        })),
      },
      totals: {
        investmentCOP,
        totalInvestmentCOP: investmentCOP,
        apcCOP: apcTotalCOP,
        translationsCOP: transCOP,
        translationsUSD: transUSD,
        booksProRataCOP,
        booksTotalObrasCOP,
        totalProducts,
        scopusIndexedApc: apcScopusCount,
        scopusCitationsApc: apcCitations,
        activeModulesCount,
      },
    };
  });

  docentes.sort((a, b) => b.totals.investmentCOP - a.totals.investmentCOP || a.name.localeCompare(b.name));

  return {
    updatedAt: new Date().toISOString(),
    source: 'postgresql_relational_core',
    officialFaculties: OFFICIAL_UNISIMON_FACULTIES,
    summary: {
      totalDocentes: docentes.length,
      withCedula,
      withEmail,
      withOrcid,
      withScopusAuId,
      activeWithServices,
      totalInvestmentCOP: sumApcCOP + sumTranslationsCOP + sumBooksProRataCOP,
      totalApcCOP: sumApcCOP,
      totalTranslationsCOP: sumTranslationsCOP,
      totalTranslationsUSD: Math.round(sumTranslationsUSD * 100) / 100,
      totalBooksProRataCOP: sumBooksProRataCOP,
    },
    docentes,
  };
}
