import { GoogleGenAI, Type, type FunctionDeclaration, type Part, type Tool } from '@google/genai';
import { NextRequest } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cleanDigits, fetchAllPgRows } from '@/lib/docentesRelationalEngine';
import { loadGoogleScholarCloudStore } from '@/lib/googleScholarEngine';
import { loadFinancesDatawaveStore } from '@/lib/liveDataEngine';
import { OFFICIAL_17_SDGS } from '@/lib/sdgAndCnaEngine';
import { resolveServerCaller } from '@/lib/serverCallerAuth';

const PRIVATE_NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store, no-cache, must-revalidate',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
};

const EXCLUSIVE_OWNER_EMAIL = 'jorge.navarro@unisimon.edu.co';

type ToolArgs = Record<string, unknown>;

function strArg(args: ToolArgs, key: string): string {
  const v = args[key];
  return typeof v === 'string' ? v.trim() : '';
}

function numArg(args: ToolArgs, key: string): number | null {
  const v = args[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function boolArg(args: ToolArgs, key: string): boolean | null {
  const v = args[key];
  if (typeof v === 'boolean') return v;
  return null;
}

function normSearch(raw?: unknown): string {
  if (!raw) return '';
  return String(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function isExcludedApc(status?: unknown): boolean {
  if (!status) return false;
  const s = String(status).toUpperCase().trim();
  return (
    s.includes('NO AVALAD') ||
    s.includes('NO APROBAD') ||
    s.includes('ANULAD') ||
    s.includes('NO PROCEDER') ||
    s === 'DEVUELTA'
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   1. HERRAMIENTAS DE CONSULTA EJECUTIVA 360° (SOLO LECTURA AGREGADA EN SERVIDOR)
   ═══════════════════════════════════════════════════════════════════════════ */

async function queryCertificates(admin: SupabaseClient, args: ToolArgs) {
  const rows = await fetchAllPgRows<Record<string, unknown>>(
    admin,
    'certificates',
    'id, consecutive_number, certificate_type, editorial_type, document_category, publication_type, recipient_name, recipient_cedula, requester_name, requester_email, title_reference, status, issue_date, created_at, generated_data',
    { column: 'created_at', ascending: false }
  );

  const statusFilter = strArg(args, 'status').toLowerCase();
  const typeFilter = strArg(args, 'editorial_type').toUpperCase();
  const yearFilter = numArg(args, 'year');
  const search = normSearch(strArg(args, 'search'));

  const byStatus: Record<string, number> = {};
  const byType: Record<string, number> = {};
  let observedCount = 0;

  for (const r of rows) {
    const st = String(r.status || 'solicitado');
    byStatus[st] = (byStatus[st] || 0) + 1;
    const et = String(r.editorial_type || r.certificate_type || 'OTRO');
    byType[et] = (byType[et] || 0) + 1;
    const gd = (r.generated_data && typeof r.generated_data === 'object'
      ? r.generated_data
      : {}) as Record<string, unknown>;
    if (gd.workflow_status === 'observado') observedCount++;
  }

  const filtered = rows.filter((r) => {
    if (statusFilter) {
      const gd = (r.generated_data && typeof r.generated_data === 'object'
        ? r.generated_data
        : {}) as Record<string, unknown>;
      if (statusFilter === 'observado') {
        if (gd.workflow_status !== 'observado') return false;
      } else if (String(r.status || '').toLowerCase() !== statusFilter) {
        return false;
      }
    }
    if (typeFilter) {
      const et = String(r.editorial_type || r.certificate_type || '').toUpperCase();
      if (!et.includes(typeFilter)) return false;
    }
    if (yearFilter) {
      const dateStr = String(r.issue_date || r.created_at || '');
      if (Number(dateStr.slice(0, 4)) !== yearFilter) return false;
    }
    if (search) {
      const hay = normSearch(
        [
          r.consecutive_number,
          r.recipient_name,
          r.recipient_cedula,
          r.requester_name,
          r.requester_email,
          r.title_reference,
          r.editorial_type,
        ].join(' ')
      );
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  return {
    total_universo: rows.length,
    total_filtrados: filtered.length,
    resumen_por_estado: byStatus,
    devueltos_con_observacion: observedCount,
    resumen_por_tipologia: byType,
    enlaces_rapidos: {
      bandeja_certificados: '/certificates',
      firmas_y_vobo: '/aprobaciones',
    },
    certificados: filtered.slice(0, 15).map((r) => {
      const gd = (r.generated_data && typeof r.generated_data === 'object'
        ? r.generated_data
        : {}) as Record<string, unknown>;
      return {
        codigo: r.consecutive_number || null,
        tipologia: r.editorial_type || r.certificate_type || null,
        obra: r.title_reference || null,
        beneficiario: r.recipient_name || r.requester_name || null,
        cedula: r.recipient_cedula || null,
        estado:
          gd.workflow_status === 'observado'
            ? 'solicitado (observado)'
            : r.status || null,
        autoridad_firma: gd.signer_authority || null,
        fecha: String(r.issue_date || r.created_at || '').slice(0, 10) || null,
      };
    }),
  };
}

async function queryScopusAndSdgs(admin: SupabaseClient, args: ToolArgs) {
  const rows = await fetchAllPgRows<Record<string, unknown>>(
    admin,
    'scopus_institutional_publications',
    'eid, doi, title, journal_name, pub_year, cited_by_count, open_access, unisimon_author_names, campuses, faculty_name, scimago_quartile, has_apc_support, apc_paid_cop, has_enago_support, sdg_goals, sdg_source',
    { column: 'pub_year', ascending: false }
  );

  const year = numArg(args, 'year');
  const quartile = strArg(args, 'quartile').toUpperCase();
  const faculty = normSearch(strArg(args, 'faculty'));
  const sdg = numArg(args, 'sdg');
  const hasApc = boolArg(args, 'has_apc');
  const search = normSearch(strArg(args, 'search'));

  const filtered = rows.filter((r) => {
    if (year && Number(r.pub_year || 0) !== year) return false;
    if (quartile && String(r.scimago_quartile || '').toUpperCase() !== quartile) return false;
    if (faculty && !normSearch(r.faculty_name).includes(faculty)) return false;
    if (hasApc !== null && Boolean(r.has_apc_support) !== hasApc) return false;
    if (sdg && sdg >= 1 && sdg <= 17) {
      const goals = Array.isArray(r.sdg_goals) ? r.sdg_goals.map(Number) : [];
      if (!goals.includes(sdg)) return false;
    }
    if (search) {
      const authors = Array.isArray(r.unisimon_author_names)
        ? r.unisimon_author_names.join(' ')
        : '';
      const hay = normSearch([r.title, r.journal_name, r.doi, r.eid, authors].join(' '));
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const byQuartile: Record<string, number> = {};
  const byFaculty: Record<string, number> = {};
  const sdgCounts = new Map<number, number>();
  let totalCitations = 0;

  for (const r of filtered) {
    const q = String(r.scimago_quartile || 'S/C');
    byQuartile[q] = (byQuartile[q] || 0) + 1;
    const fac = String(r.faculty_name || 'Sin facultad');
    byFaculty[fac] = (byFaculty[fac] || 0) + 1;
    totalCitations += Number(r.cited_by_count || 0);
    if (Array.isArray(r.sdg_goals)) {
      for (const g of r.sdg_goals) {
        const gn = Number(g);
        if (gn >= 1 && gn <= 17) sdgCounts.set(gn, (sdgCounts.get(gn) || 0) + 1);
      }
    }
  }

  const topSdgs = Array.from(sdgCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([goal, count]) => ({
      ods: `ODS ${goal}`,
      nombre: OFFICIAL_17_SDGS.find((x) => x.sdg === goal)?.shortTitle || `ODS ${goal}`,
      articulos: count,
    }));

  const sortedSample = [...filtered]
    .sort(
      (a, b) =>
        Number(b.cited_by_count || 0) - Number(a.cited_by_count || 0) ||
        Number(b.pub_year || 0) - Number(a.pub_year || 0)
    )
    .slice(0, 15)
    .map((r) => ({
      eid: r.eid,
      doi: r.doi || null,
      titulo: r.title,
      revista: r.journal_name || null,
      año: r.pub_year || null,
      cuartil: r.scimago_quartile || 'S/C',
      citas: Number(r.cited_by_count || 0),
      autores_unisimon: Array.isArray(r.unisimon_author_names)
        ? r.unisimon_author_names.slice(0, 4).join('; ')
        : null,
      ods: Array.isArray(r.sdg_goals) ? r.sdg_goals.map((g) => `ODS ${g}`) : [],
      fuente_ods: r.sdg_source || null,
    }));

  return {
    total_articulos: filtered.length,
    total_citas_scopus: totalCitations,
    por_cuartil: byQuartile,
    por_facultad: byFaculty,
    top_ods: topSdgs,
    enlace_modulo: '/scopus',
    articulos_destacados: sortedSample,
  };
}

async function queryJournals(admin: SupabaseClient, args: ToolArgs) {
  const [{ data: journals }, { data: indexations }, scholarStore] = await Promise.all([
    admin.from('journals').select('*').order('name'),
    admin
      .from('journal_indexations')
      .select('journal_id, indexer, category, year, status')
      .order('year', { ascending: false }),
    loadGoogleScholarCloudStore().catch(() => null),
  ]);

  const search = normSearch(strArg(args, 'search'));
  const typeFilter = strArg(args, 'type').toLowerCase();

  const idxByJournal = new Map<string, Array<Record<string, unknown>>>();
  for (const idx of (indexations || []) as Array<Record<string, unknown>>) {
    const jId = String(idx.journal_id || '');
    if (!idxByJournal.has(jId)) idxByJournal.set(jId, []);
    idxByJournal.get(jId)!.push(idx);
  }

  const filtered = ((journals || []) as Array<Record<string, unknown>>).filter((j) => {
    if (typeFilter && String(j.type || '').toLowerCase() !== typeFilter) return false;
    if (search && !normSearch(`${j.name || ''} ${j.area || ''}`).includes(search)) return false;
    return true;
  });

  return {
    total_revistas: filtered.length,
    enlace_modulo: '/journals',
    revistas: filtered.map((j) => {
      const id = String(j.id);
      const idx = idxByJournal.get(id) || [];
      const gs = scholarStore?.journals?.[id];
      return {
        id,
        nombre: j.name,
        tipo: j.type,
        eissn: j.issn_online || j.issn_print || null,
        editor_jefe: j.editor_name || null,
        scopus_cuartil: idx.find((i) => i.indexer === 'scopus')?.category || 'No indexada',
        publindex_categoria: idx.find((i) => i.indexer === 'publindex')?.category || 'Sin categoría',
        scholar_h_index: gs?.hIndexTotal ?? j.h_index ?? null,
        scholar_h5: gs?.hIndexRecent ?? null,
        scholar_citas: gs?.citationsTotal ?? null,
        dimensions_source_id: j.dimensions_source_id || null,
        dimensions_articulos: Number(j.dimensions_docs_count || 0),
        dimensions_citas: Number(j.dimensions_citations || 0),
        dimensions_fcr_promedio: j.dimensions_fcr_avg ?? null,
        dimensions_altmetric: Number(j.dimensions_altmetric_sum || 0),
        ficha_url: `/journals/${id}`,
      };
    }),
  };
}

async function queryBooks(admin: SupabaseClient, args: ToolArgs) {
  const rows = await fetchAllPgRows<Record<string, unknown>>(
    admin,
    'v_books_catalog',
    '*',
    { column: 'year_published', ascending: false }
  );

  const year = numArg(args, 'year');
  const yearFrom = numArg(args, 'year_from');
  const yearTo = numArg(args, 'year_to');
  const bookType = strArg(args, 'book_type').toLowerCase();
  const status = strArg(args, 'status').toLowerCase();
  const authorName = normSearch(strArg(args, 'author_name'));
  const search = normSearch(strArg(args, 'search'));
  const onlyDimensions = boolArg(args, 'in_dimensions');

  const filtered = rows.filter((b) => {
    const yr = Number(b.year_published || 0);
    if (year && yr !== year) return false;
    if (yearFrom && yr < yearFrom) return false;
    if (yearTo && yr > yearTo) return false;
    if (bookType && String(b.book_type || '').toLowerCase() !== bookType) return false;
    if (status && String(b.status || '').toLowerCase() !== status) return false;
    if (onlyDimensions === true) {
      const hasDim =
        Boolean(b.dimensions_id) ||
        Number(b.dimensions_citations || 0) + Number(b.dimensions_chapters_citations || 0) > 0;
      if (!hasDim) return false;
    }
    if (authorName) {
      const authorsStr = Array.isArray(b.author_names)
        ? b.author_names.join(' ')
        : String(b.author_names || '');
      if (!normSearch(authorsStr).includes(authorName)) return false;
    }
    if (search && !normSearch(`${b.title || ''} ${b.isbn_digital || ''} ${b.isbn_print || ''} ${b.doi || ''}`).includes(search)) {
      return false;
    }
    return true;
  });

  const byYear: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  let bongaCount = 0;
  let dimensionsCount = 0;
  let dimensionsCitations = 0;
  let totalDataWaveCop = 0;

  for (const b of filtered) {
    const yk = String(b.year_published || 'Sin año');
    byYear[yk] = (byYear[yk] || 0) + 1;
    const sk = String(b.status || 'en_proceso');
    byStatus[sk] = (byStatus[sk] || 0) + 1;
    if (b.repository_url) bongaCount++;
    const dCit = Math.max(
      Number(b.dimensions_citations || 0),
      Number(b.dimensions_chapters_citations || 0)
    );
    if (b.dimensions_id || dCit > 0) {
      dimensionsCount++;
      dimensionsCitations += dCit;
    }
    totalDataWaveCop += Number(b.final_cost || 0);
  }

  return {
    total_encontrados: filtered.length,
    en_acceso_abierto_bonga: bongaCount,
    en_dimensions_ai: dimensionsCount,
    citas_dimensions_libros_y_capitulos: dimensionsCitations,
    costo_datawave_cruzado_cop: totalDataWaveCop,
    por_estado: byStatus,
    por_año: byYear,
    enlace_modulo: '/books',
    libros: filtered.slice(0, 15).map((b) => ({
      id: b.id,
      titulo: b.title,
      año: b.year_published || null,
      estado: b.status,
      tipologia_minciencias: b.tipo_minciencias || b.book_type || null,
      isbn_digital: b.isbn_digital || null,
      isbn_impreso: b.isbn_print || null,
      doi: b.doi || null,
      bonga_url: b.repository_url || null,
      autores: Array.isArray(b.author_names) ? b.author_names.join(', ') : null,
      citas_dimensions: Math.max(
        Number(b.dimensions_citations || 0),
        Number(b.dimensions_chapters_citations || 0)
      ),
      orden_compra_datawave: b.purchase_order_number || null,
      costo_cop: Number(b.final_cost || 0) || null,
      ficha_url: `/books/${b.id}`,
    })),
  };
}

async function queryChapters(admin: SupabaseClient, args: ToolArgs) {
  const chapters = await fetchAllPgRows<Record<string, unknown>>(
    admin,
    'book_chapters',
    'id, book_id, chapter_number, title, doi, isbn_digital, year, dimensions_id, dimensions_citations, dimensions_altmetric, books(title, year_published, status)'
  );
  const year = numArg(args, 'year');
  const search = normSearch(strArg(args, 'search'));

  const filtered = chapters.filter((c) => {
    const bk = (c.books && typeof c.books === 'object' ? c.books : {}) as Record<string, unknown>;
    if (year && Number(c.year || bk.year_published || 0) !== year) return false;
    if (search && !normSearch(`${c.title || ''} ${bk.title || ''} ${c.doi || ''}`).includes(search)) {
      return false;
    }
    return true;
  });

  return {
    total_capitulos: filtered.length,
    capitulos: filtered.slice(0, 15).map((c) => {
      const bk = (c.books && typeof c.books === 'object' ? c.books : {}) as Record<string, unknown>;
      return {
        capitulo: c.title,
        libro: bk.title || null,
        año: c.year || bk.year_published || null,
        doi: c.doi || null,
        citas_dimensions: Number(c.dimensions_citations || 0),
        libro_url: c.book_id ? `/books/${c.book_id}` : '/books',
      };
    }),
  };
}

async function queryResearcher360(admin: SupabaseClient, args: ToolArgs) {
  const queryRaw = strArg(args, 'query');
  if (!queryRaw) {
    return { error: 'Indica el nombre o número de cédula del docente/investigador.' };
  }
  const qNorm = normSearch(queryRaw);
  const qDigits = cleanDigits(queryRaw);

  const researchers = await fetchAllPgRows<Record<string, unknown>>(
    admin,
    'researchers',
    'id, doc_id, doc_id_alt, name, legal_name, email, faculty, program, campus, orcid, scopus_author_id, scopus_author_ids, group_code, group_name, category_minciencias, contract_status'
  );

  const matches = researchers.filter((r) => {
    if (qDigits && qDigits.length >= 5) {
      const d1 = cleanDigits(String(r.doc_id || ''));
      const d2 = cleanDigits(String(r.doc_id_alt || ''));
      if (d1 === qDigits || d2 === qDigits) return true;
    }
    return normSearch(`${r.name || ''} ${r.legal_name || ''} ${r.email || ''}`).includes(qNorm);
  });

  if (matches.length === 0) {
    return { encontrados: 0, mensaje: `No se encontró investigador con "${queryRaw}".` };
  }

  const top = matches.slice(0, 5);
  const cedulas = top
    .map((r) => cleanDigits(String(r.doc_id || '')))
    .filter((c): c is string => Boolean(c));

  const [apcRows, transRows, certRows, scopusRows] = await Promise.all([
    fetchAllPgRows<Record<string, unknown>>(
      admin,
      'apc_payments',
      'year, investigador, cedula, articulo, revista, cuartil, valor_pagado_pesos, es_proyectado, estado_final, estado_solicitud, en_scopus'
    ),
    fetchAllPgRows<Record<string, unknown>>(
      admin,
      'translation_orders',
      'assignment_number, year, cedula, investigador_estandarizado, requested_by, manuscript_title, fee_usd, fee_cop_estimado, status'
    ),
    fetchAllPgRows<Record<string, unknown>>(
      admin,
      'certificates',
      'consecutive_number, editorial_type, recipient_name, recipient_cedula, title_reference, status, issue_date'
    ),
    fetchAllPgRows<Record<string, unknown>>(
      admin,
      'scopus_institutional_publications',
      'eid, title, pub_year, scimago_quartile, cited_by_count, unisimon_author_ids, unisimon_author_names'
    ),
  ]);

  const profiles = top.map((r) => {
    const ced = cleanDigits(String(r.doc_id || '')) || '';
    const rNameNorm = normSearch(r.name || r.legal_name);
    const auIds = new Set<string>(
      [
        r.scopus_author_id ? String(r.scopus_author_id) : '',
        ...(Array.isArray(r.scopus_author_ids) ? r.scopus_author_ids.map(String) : []),
      ].filter(Boolean)
    );

    const myScopus = scopusRows.filter((sp) => {
      const spIds = Array.isArray(sp.unisimon_author_ids)
        ? sp.unisimon_author_ids.map(String)
        : [];
      if (spIds.some((id) => auIds.has(id))) return true;
      const spNames = Array.isArray(sp.unisimon_author_names)
        ? normSearch(sp.unisimon_author_names.join(' '))
        : '';
      return rNameNorm.length >= 8 && spNames.includes(rNameNorm);
    });

    const myApc = apcRows.filter((p) => {
      if (p.es_proyectado || isExcludedApc(p.estado_final) || isExcludedApc(p.estado_solicitud)) {
        return false;
      }
      const pCed = cleanDigits(String(p.cedula || ''));
      if (ced && pCed === ced) return true;
      return rNameNorm.length >= 8 && normSearch(p.investigador).includes(rNameNorm);
    });

    const myTrans = transRows.filter((t) => {
      if (t.status === 'Cancelado') return false;
      const tCed = cleanDigits(String(t.cedula || ''));
      if (ced && tCed === ced) return true;
      return (
        rNameNorm.length >= 8 &&
        normSearch(`${t.investigador_estandarizado || ''} ${t.requested_by || ''}`).includes(rNameNorm)
      );
    });

    const myCerts = certRows.filter((c) => {
      const cCed = cleanDigits(String(c.recipient_cedula || ''));
      if (ced && cCed === ced) return true;
      return rNameNorm.length >= 8 && normSearch(c.recipient_name).includes(rNameNorm);
    });

    return {
      nombre: r.name || r.legal_name,
      cedula: r.doc_id || null,
      correo: r.email || null,
      facultad: r.faculty || null,
      programa: r.program || null,
      sede: r.campus || null,
      grupo_investigacion: r.group_name ? `${r.group_name} (${r.group_code || ''})` : null,
      categoria_minciencias: r.category_minciencias || null,
      orcid: r.orcid || null,
      scopus_au_id: Array.from(auIds),
      resumen_produccion_y_apoyos: {
        articulos_scopus: myScopus.length,
        citas_scopus: myScopus.reduce((s, x) => s + Number(x.cited_by_count || 0), 0),
        pagos_apc_cantidad: myApc.length,
        pagos_apc_total_cop: myApc.reduce((s, x) => s + Number(x.valor_pagado_pesos || 0), 0),
        traducciones_enago_cantidad: myTrans.length,
        traducciones_enago_total_cop: myTrans.reduce(
          (s, x) => s + Number(x.fee_cop_estimado || 0),
          0
        ),
        certificados_cantidad: myCerts.length,
      },
      ultimos_articulos_scopus: myScopus.slice(0, 5).map((s) => ({
        año: s.pub_year,
        titulo: s.title,
        cuartil: s.scimago_quartile || 'S/C',
        citas: Number(s.cited_by_count || 0),
      })),
      ultimos_certificados: myCerts.slice(0, 5).map((c) => ({
        codigo: c.consecutive_number,
        tipo: c.editorial_type,
        obra: c.title_reference,
        estado: c.status,
      })),
    };
  });

  return {
    encontrados: matches.length,
    cedulas_consultadas: cedulas,
    enlace_modulo: '/docentes',
    perfiles: profiles,
  };
}

async function querySupportsAndAudit(admin: SupabaseClient, args: ToolArgs) {
  const scope = (strArg(args, 'module') || 'all').toLowerCase();
  const year = numArg(args, 'year');
  const faculty = normSearch(strArg(args, 'faculty'));

  const [apcAll, transAll, simAll, afidAll] = await Promise.all([
    fetchAllPgRows<Record<string, unknown>>(
      admin,
      'apc_payments',
      'id, year, investigador, facultad, articulo, revista, cuartil, valor_pagado_pesos, es_proyectado, estado_final, estado_solicitud, en_scopus, payload'
    ),
    fetchAllPgRows<Record<string, unknown>>(
      admin,
      'translation_orders',
      'id, assignment_number, year, investigador_estandarizado, requested_by, facultad, manuscript_title, fee_usd, fee_cop_estimado, word_count, status, payload'
    ),
    fetchAllPgRows<Record<string, unknown>>(
      admin,
      'similarity_reviews',
      'id, year, faculty, reviewer_name, file_name, inferred_author, similarity_pct, ai_pct, status'
    ),
    fetchAllPgRows<Record<string, unknown>>(
      admin,
      'scopus_afid_recoveries',
      'id, year, title, author_name, faculty_name, campus, target_afid, paid_cop, citations, recovery_status, origin_scope, issue_category'
    ),
  ]);

  const apcExec = apcAll.filter((p) => {
    if (p.es_proyectado || isExcludedApc(p.estado_final) || isExcludedApc(p.estado_solicitud)) {
      return false;
    }
    if (year && Number(p.year || 0) !== year) return false;
    if (faculty && !normSearch(p.facultad).includes(faculty)) return false;
    return true;
  });

  const apcWatchlist = apcExec.filter((p) => !p.en_scopus);
  const apcWatchInDimensions = apcWatchlist.filter((p) => {
    const pl = (p.payload && typeof p.payload === 'object' ? p.payload : {}) as Record<
      string,
      unknown
    >;
    const da = (pl.dimensions_audit && typeof pl.dimensions_audit === 'object'
      ? pl.dimensions_audit
      : {}) as Record<string, unknown>;
    return Boolean(da.found);
  });

  const transValid = transAll.filter((t) => {
    if (t.status === 'Cancelado') return false;
    if (year && Number(t.year || 0) !== year) return false;
    if (faculty && !normSearch(t.facultad).includes(faculty)) return false;
    return true;
  });

  const simValid = simAll.filter((s) => {
    if (year && Number(s.year || 0) !== year) return false;
    if (faculty && !normSearch(s.faculty).includes(faculty)) return false;
    return true;
  });

  const afidActive = afidAll.filter((r) => {
    if (
      r.recovery_status === 'RECUPERADO_VERIFICADO' ||
      r.recovery_status === 'DESCARTADO_EXTERNO'
    ) {
      return false;
    }
    if (year && Number(r.year || 0) !== year) return false;
    if (faculty && !normSearch(r.faculty_name).includes(faculty)) return false;
    return true;
  });

  const afidApc = afidActive.filter((r) => r.origin_scope !== 'PRODUCCION_SIN_APC');
  const afidNonApc = afidActive.filter((r) => r.origin_scope === 'PRODUCCION_SIN_APC');

  return {
    filtro_aplicado: { modulo: scope, año: year, facultad: faculty || 'todas' },
    pagos_apc: {
      ejecutados_cantidad: apcExec.length,
      ejecutados_total_cop: apcExec.reduce((s, x) => s + Number(x.valor_pagado_pesos || 0), 0),
      indexados_en_scopus: apcExec.filter((p) => Boolean(p.en_scopus)).length,
      watchlist_no_indexados_scopus: apcWatchlist.length,
      watchlist_ya_publicados_en_dimensions_con_doi: apcWatchInDimensions.length,
      enlace: '/apc',
    },
    traducciones_enago: {
      ordenes_cantidad: transValid.length,
      palabras_totales: transValid.reduce((s, x) => s + Number(x.word_count || 0), 0),
      total_usd: Math.round(transValid.reduce((s, x) => s + Number(x.fee_usd || 0), 0) * 100) / 100,
      total_cop_estimado: transValid.reduce((s, x) => s + Number(x.fee_cop_estimado || 0), 0),
      enlace: '/traducciones',
    },
    similitud_compilatio: {
      revisiones_cantidad: simValid.length,
      aprobadas_meta_20_pct: simValid.filter((x) => Number(x.similarity_pct || 0) <= 20).length,
      enlace: '/similitud',
    },
    auditoria_afid_scopus: {
      total_activos_sin_afid_unisimon: afidActive.length,
      citas_recuperables_totales: afidActive.reduce((s, x) => s + Number(x.citations || 0), 0),
      con_pago_apc_cantidad: afidApc.length,
      con_pago_apc_cop: afidApc.reduce((s, x) => s + Number(x.paid_cop || 0), 0),
      produccion_general_sin_apc_cantidad: afidNonApc.length,
      desviados_homonimia_usb_caracas_60026438: afidActive.filter(
        (x) => x.issue_category === 'HOMONIMIA_USB_VENEZUELA'
      ).length,
      enlace: '/auditoria-retorno?tab=afid',
    },
  };
}

async function queryFinancesDatawave(args: ToolArgs) {
  const store = await loadFinancesDatawaveStore();
  const year = numArg(args, 'year');
  const search = normSearch(strArg(args, 'search'));

  const budget2026 = (store.budgetExecution2026 || []) as Array<Record<string, unknown>>;
  const pos = (store.purchaseOrders || []) as Array<Record<string, unknown>>;

  const filteredPos = pos.filter((po) => {
    if (year && Number(po.year || 0) !== year) return false;
    if (search) {
      const hay = normSearch(
        [po.poNumber, po.provider, po.nit, po.accountCode, po.accountName, po.orderDescription].join(
          ' '
        )
      );
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const totalApproved2026 = budget2026.reduce(
    (s, r) => s + Number(r.approvedBudget ?? r.presupuestoAprobado ?? 0),
    0
  );
  const totalExecuted2026 = budget2026.reduce(
    (s, r) => s + Number(r.totalExecuted ?? r.totalEjecutado ?? 0),
    0
  );

  return {
    fuente_oficial: store.source,
    centro_de_costo: store.costCenter,
    ultima_actualizacion: store.exportedAt || store.updatedAt,
    ejecucion_presupuestal_2026: {
      presupuesto_aprobado_cop: totalApproved2026,
      total_ejecutado_cop: totalExecuted2026,
      porcentaje_ejecucion:
        totalApproved2026 > 0
          ? Math.round((totalExecuted2026 / totalApproved2026) * 1000) / 10
          : 0,
      rubros: budget2026.slice(0, 12),
    },
    ordenes_de_compra_filtradas: {
      cantidad: filteredPos.length,
      monto_total_cop: filteredPos.reduce((s, p) => s + Number(p.amount || 0), 0),
      muestra_reciente: filteredPos.slice(0, 15).map((p) => ({
        orden_compra: p.poNumber,
        fecha: p.date || null,
        año: p.year || null,
        proveedor: p.provider || null,
        nit: p.nit || null,
        cuenta: p.accountName ? `${p.accountCode || ''} ${p.accountName}`.trim() : null,
        monto_cop: Number(p.amount || 0),
        estado: p.orderStatus || null,
        descripcion: p.orderDescription || null,
      })),
    },
    enlace_modulo: '/finances',
  };
}

async function queryPlannerTasks(admin: SupabaseClient, args: ToolArgs) {
  const [tasks, profiles] = await Promise.all([
    fetchAllPgRows<Record<string, unknown>>(
      admin,
      'tasks',
      'id, title, status, priority, category, assigned_to, due_date, created_at',
      { column: 'created_at', ascending: false }
    ),
    fetchAllPgRows<Record<string, unknown>>(admin, 'user_profiles', 'id, full_name, email'),
  ]);

  const nameById = new Map<string, string>();
  for (const p of profiles) {
    nameById.set(String(p.id), String(p.full_name || p.email || 'Sin nombre'));
  }

  const statusFilter = strArg(args, 'status').toLowerCase();
  const categoryFilter = strArg(args, 'category').toLowerCase();

  const filtered = tasks.filter((t) => {
    if (statusFilter && String(t.status || '').toLowerCase() !== statusFilter) return false;
    if (categoryFilter && String(t.category || '').toLowerCase() !== categoryFilter) return false;
    return true;
  });

  const byStatus: Record<string, number> = {};
  for (const t of filtered) {
    const st = String(t.status || 'pendiente');
    byStatus[st] = (byStatus[st] || 0) + 1;
  }

  return {
    total_tareas: filtered.length,
    por_estado: byStatus,
    enlace_modulo: '/planner',
    tareas: filtered.slice(0, 15).map((t) => ({
      titulo: t.title,
      estado: t.status,
      prioridad: t.priority,
      categoria: t.category,
      responsable: t.assigned_to ? nameById.get(String(t.assigned_to)) || 'Asignado' : 'Sin asignar',
      vencimiento: t.due_date || null,
    })),
  };
}

async function getGeneralStats(admin: SupabaseClient) {
  const [
    { count: publishedBooks },
    { count: totalChapters },
    { count: journalsCount },
    { count: scopusCount },
    { count: certsTotal },
    { count: certsPendingSign },
    { count: afidPending },
  ] = await Promise.all([
    admin.from('books').select('id', { count: 'exact', head: true }).eq('status', 'publicado'),
    admin.from('book_chapters').select('id', { count: 'exact', head: true }),
    admin.from('journals').select('id', { count: 'exact', head: true }),
    admin.from('scopus_institutional_publications').select('eid', { count: 'exact', head: true }),
    admin.from('certificates').select('id', { count: 'exact', head: true }),
    admin
      .from('certificates')
      .select('id', { count: 'exact', head: true })
      .in('status', ['solicitado', 'generado', 'en_firma']),
    admin
      .from('scopus_afid_recoveries')
      .select('id', { count: 'exact', head: true })
      .neq('recovery_status', 'RECUPERADO_VERIFICADO')
      .neq('recovery_status', 'DESCARTADO_EXTERNO'),
  ]);

  return {
    libros_publicados: publishedBooks || 0,
    capitulos_registrados: totalChapters || 0,
    revistas_ojs: journalsCount || 0,
    publicaciones_scopus_unisimon: scopusCount || 0,
    certificados_totales: certsTotal || 0,
    certificados_en_tramite_o_firma: certsPendingSign || 0,
    casos_activos_recuperacion_afid_scopus: afidPending || 0,
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   2. ACCIONES ASISTIDAS CON CONFIRMACIÓN HUMANA EXPLÍCITA (SOLO LIBRO/CAPÍTULO)
   ═══════════════════════════════════════════════════════════════════════════ */

async function createBook(admin: SupabaseClient, params: ToolArgs) {
  const payload = {
    title: strArg(params, 'title'),
    subtitle: strArg(params, 'subtitle') || null,
    book_type: strArg(params, 'book_type') || 'libro_completo',
    edition_type: strArg(params, 'edition_type') || 'propio',
    isbn_digital: strArg(params, 'isbn_digital') || null,
    isbn_print: strArg(params, 'isbn_print') || null,
    doi: strArg(params, 'doi') || null,
    issn: strArg(params, 'issn') || null,
    repository_url: strArg(params, 'repository_url') || null,
    editorial: strArg(params, 'editorial') || 'Ediciones Universidad Simón Bolívar',
    current_stage: strArg(params, 'current_stage') || 'propuesta',
    status: strArg(params, 'status') || 'en_proceso',
    year_published: numArg(params, 'year_published'),
    page_count: numArg(params, 'page_count'),
    format: strArg(params, 'format') || 'digital',
    notes: strArg(params, 'notes') || null,
  };

  const { data, error } = await admin.from('books').insert(payload).select().single();
  if (error || !data) return { success: false, error: error?.message || 'Error insertando libro' };

  const authorResults: string[] = [];
  if (Array.isArray(params.authors)) {
    for (const author of params.authors) {
      const name =
        typeof author === 'string'
          ? author.trim()
          : author && typeof author === 'object' && 'name' in author
            ? String((author as { name?: unknown }).name || '').trim()
            : '';
      const role =
        author && typeof author === 'object' && 'role' in author
          ? String((author as { role?: unknown }).role || 'autor').trim()
          : 'autor';
      if (!name) continue;

      const { data: existing } = await admin
        .from('people')
        .select('id')
        .ilike('full_name', name)
        .limit(1)
        .maybeSingle();

      let personId: string;
      if (existing?.id) {
        personId = String(existing.id);
      } else {
        const { data: newPerson, error: pErr } = await admin
          .from('people')
          .insert({ full_name: name })
          .select('id')
          .single();
        if (pErr || !newPerson) {
          authorResults.push(`No se pudo crear autor: ${name}`);
          continue;
        }
        personId = String(newPerson.id);
      }

      const { error: linkErr } = await admin
        .from('book_authors')
        .insert({ book_id: data.id, person_id: personId, role });
      if (linkErr) authorResults.push(`No se pudo vincular: ${name}`);
      else authorResults.push(`${name} (${role})`);
    }
  }

  return {
    success: true,
    book_id: data.id,
    title: data.title,
    autores_registrados: authorResults,
    url: `/books/${data.id}`,
    message: `Libro "${data.title}" creado exitosamente.`,
  };
}

async function createChapter(admin: SupabaseClient, params: ToolArgs) {
  let bookId = strArg(params, 'book_id');
  const bookTitle = strArg(params, 'book_title');
  if (!bookId && bookTitle) {
    const { data } = await admin
      .from('books')
      .select('id')
      .ilike('title', `%${bookTitle}%`)
      .limit(1)
      .maybeSingle();
    if (data?.id) bookId = String(data.id);
    else return { success: false, error: `No se encontró el libro: "${bookTitle}"` };
  }
  if (!bookId) return { success: false, error: 'Se requiere book_id o book_title.' };

  const payload = {
    book_id: bookId,
    title: strArg(params, 'title'),
    start_page: numArg(params, 'start_page') ?? numArg(params, 'page_start'),
    end_page: numArg(params, 'end_page') ?? numArg(params, 'page_end'),
  };

  const { data, error } = await admin.from('book_chapters').insert(payload).select().single();
  if (error || !data) return { success: false, error: error?.message || 'Error creando capítulo' };

  const authorResults: string[] = [];
  if (Array.isArray(params.authors)) {
    for (const rawName of params.authors) {
      const name = String(rawName || '').trim();
      if (!name) continue;
      const { data: existing } = await admin
        .from('people')
        .select('id')
        .ilike('full_name', name)
        .limit(1)
        .maybeSingle();

      let personId: string;
      if (existing?.id) {
        personId = String(existing.id);
      } else {
        const { data: newPerson, error: pErr } = await admin
          .from('people')
          .insert({ full_name: name })
          .select('id')
          .single();
        if (pErr || !newPerson) continue;
        personId = String(newPerson.id);
      }

      await admin
        .from('chapter_authors')
        .insert({ chapter_id: data.id, person_id: personId, role: 'autor' });
      authorResults.push(name);
    }
  }

  return {
    success: true,
    chapter_id: data.id,
    title: data.title,
    autores_registrados: authorResults,
    url: `/books/${bookId}`,
    message: `Capítulo "${data.title}" registrado en el libro.`,
  };
}

async function webSearch(query: string) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { error: 'GEMINI_API_KEY no configurada' };
  try {
    const ai = new GoogleGenAI({ apiKey });
    const res = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [{ role: 'user', parts: [{ text: query }] }],
      config: { tools: [{ googleSearch: {} }], temperature: 0.2, maxOutputTokens: 2048 },
    });
    const text =
      res.candidates?.[0]?.content?.parts
        ?.filter((p) => Boolean(p.text))
        .map((p) => p.text || '')
        .join('') || '';
    const chunks = res.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const sources = chunks
      .map((c) => ({ title: c.web?.title || '', url: c.web?.uri || '' }))
      .filter((s) => Boolean(s.url));
    return { summary: text, sources };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Error en búsqueda web' };
  }
}

/* ─── Declaración tipada de herramientas para Gemini 2.5 Flash ─── */
const FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_general_stats',
    description:
      'Pulso general rápido de SIGED: libros publicados, capítulos, 5 revistas OJS, publicaciones Scopus, certificados (totales y pendientes de firma) y casos activos de recuperación AF-ID.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'query_certificates',
    description:
      'Consultar certificados y avales bibliográficos Minciencias 2024 (LIB, CAP_LIB, LIB_DIV, LIB_FOR, MAN_GUI, ERL, NO_ESP, BOL). Filtra por estado (solicitado, generado, en_firma, atendido, expedido, rechazado, observado), tipología, año o búsqueda por nombre/cédula/título/código USB-YYYY-XXXXXX.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          description:
            'Estado: solicitado, generado, en_firma, atendido, expedido, rechazado u observado',
        },
        editorial_type: {
          type: Type.STRING,
          description: 'Código tipología: LIB, CAP_LIB, LIB_DIV, LIB_FOR, MAN_GUI, ERL, NO_ESP, BOL',
        },
        year: { type: Type.NUMBER, description: 'Año de solicitud o expedición' },
        search: {
          type: Type.STRING,
          description: 'Nombre del docente, cédula, título del libro/capítulo o código USB-...',
        },
      },
    },
  },
  {
    name: 'query_scopus_and_sdgs',
    description:
      'Consultar las 2.412+ publicaciones científicas institucionales en Scopus y su clasificación en los 17 ODS (Dimensions AI + OpenAlex Aurora). Filtra por año, facultad, cuartil (Q1-Q4), ODS (1 a 17), apoyo APC o texto.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        year: { type: Type.NUMBER, description: 'Año de publicación (ej. 2026)' },
        quartile: { type: Type.STRING, description: 'Cuartil SCImago: Q1, Q2, Q3, Q4' },
        faculty: { type: Type.STRING, description: 'Facultad Unisimón (ej. Salud, Ingenierías)' },
        sdg: { type: Type.NUMBER, description: 'Número de ODS entre 1 y 17 (ej. 3 para Salud)' },
        has_apc: { type: Type.BOOLEAN, description: 'Filtrar artículos con pago APC institucional' },
        search: { type: Type.STRING, description: 'Buscar por título, autor, revista, DOI o EID' },
      },
    },
  },
  {
    name: 'query_journals',
    description:
      'Consultar las 5 revistas científicas OJS de Unisimón con sus cuartiles Scopus, categorías Publindex, Índice h y h5 (Google Scholar) e impacto internacional Dimensions AI (artículos, citas, FCR y Altmetric).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        search: { type: Type.STRING, description: 'Nombre o área de la revista' },
        type: { type: Type.STRING, description: 'cientifica o academica' },
      },
    },
  },
  {
    name: 'query_books',
    description:
      'Consultar catálogo de libros del sello Ediciones Universidad Simón Bolívar (ISBN Cámara del Libro, enlaces Bonga, tipología Minciencias, citas Dimensions AI y órdenes de compra DataWave).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        year: { type: Type.NUMBER },
        year_from: { type: Type.NUMBER },
        year_to: { type: Type.NUMBER },
        book_type: { type: Type.STRING },
        status: { type: Type.STRING, description: 'publicado, en_proceso, pausado, cancelado' },
        author_name: { type: Type.STRING },
        in_dimensions: {
          type: Type.BOOLEAN,
          description: 'Si es true, filtra obras indexadas o citadas en Dimensions AI',
        },
        search: { type: Type.STRING, description: 'Título, ISBN o DOI' },
      },
    },
  },
  {
    name: 'query_chapters',
    description: 'Consultar capítulos de libros y sus citaciones en Dimensions AI.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        year: { type: Type.NUMBER },
        search: { type: Type.STRING },
      },
    },
  },
  {
    name: 'query_researcher_360',
    description:
      'Ficha 360° de un docente/investigador por nombre o cédula: facultad, grupo y categoría Minciencias, ORCID, AU-ID Scopus, artículos Scopus, pagos APC, traducciones ENAGO y certificados.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Nombre completo, apellidos o cédula del docente' },
      },
      required: ['query'],
    },
  },
  {
    name: 'query_supports_and_audit',
    description:
      'Consultar apoyos a artículos científicos y Auditoría de Retorno: Pagos APC ejecutados, Watchlist APC no indexados (y cuántos ya salieron con DOI en Dimensions AI), Traducciones ENAGO (UNISIL-*), Similitud Compilatio y Recuperación de filiación AF-ID Scopus (homonimia USB Caracas 60026438 vs variantes temporales).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        module: {
          type: Type.STRING,
          description: 'all, apc, enago, similitud o afid_recovery',
        },
        year: { type: Type.NUMBER, description: 'Vigencia (ej. 2025, 2026)' },
        faculty: { type: Type.STRING, description: 'Facultad Unisimón' },
      },
    },
  },
  {
    name: 'query_finances_datawave',
    description:
      'Consultar ejecución presupuestal oficial 2026 y órdenes de compra DataWave del Centro de Costo 340201008 (Departamento de Publicaciones).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        year: { type: Type.NUMBER, description: 'Año de las órdenes de compra (2021-2026)' },
        search: {
          type: Type.STRING,
          description: 'Proveedor, NIT, número de orden de compra o rubro contable',
        },
      },
    },
  },
  {
    name: 'query_planner_tasks',
    description:
      'Consultar tareas operativas del Planificador (/planner) del equipo de Publicaciones y colaboraciones Metri-K.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: { type: Type.STRING, description: 'pendiente, en_progreso, completada' },
        category: { type: Type.STRING, description: 'editorial, ojs, eventos, metrik, general' },
      },
    },
  },
  {
    name: 'create_book',
    description:
      'Proponer el registro de una ficha de libro cuando Jorge adjunte imagen de portada/página legal o lo solicite explícitamente (siempre requiere confirmación manual).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        subtitle: { type: Type.STRING },
        book_type: { type: Type.STRING },
        edition_type: { type: Type.STRING },
        isbn_digital: { type: Type.STRING },
        isbn_print: { type: Type.STRING },
        doi: { type: Type.STRING },
        repository_url: { type: Type.STRING },
        editorial: { type: Type.STRING },
        year_published: { type: Type.NUMBER },
        page_count: { type: Type.NUMBER },
        format: { type: Type.STRING },
        status: { type: Type.STRING },
        notes: { type: Type.STRING },
        authors: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              role: { type: Type.STRING },
            },
          },
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'create_chapter',
    description:
      'Proponer el registro de un capítulo de libro con confirmación manual explícita.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        book_id: { type: Type.STRING },
        book_title: { type: Type.STRING },
        page_start: { type: Type.NUMBER },
        page_end: { type: Type.NUMBER },
        authors: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['title'],
    },
  },
  {
    name: 'web_search',
    description:
      'Buscar información externa verificada en Google (convocatorias Minciencias, normativas Elsevier/Scopus, DOIs o editoriales externas).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING },
      },
      required: ['query'],
    },
  },
];

const TOOLS: Tool[] = [{ functionDeclarations: FUNCTION_DECLARATIONS }];

async function executeTool(
  admin: SupabaseClient,
  name: string,
  args: ToolArgs
): Promise<Record<string, unknown>> {
  switch (name) {
    case 'get_general_stats':
      return getGeneralStats(admin);
    case 'query_certificates':
      return queryCertificates(admin, args);
    case 'query_scopus_and_sdgs':
      return queryScopusAndSdgs(admin, args);
    case 'query_journals':
      return queryJournals(admin, args);
    case 'query_books':
      return queryBooks(admin, args);
    case 'query_chapters':
      return queryChapters(admin, args);
    case 'query_researcher_360':
      return queryResearcher360(admin, args);
    case 'query_supports_and_audit':
      return querySupportsAndAudit(admin, args);
    case 'query_finances_datawave':
      return queryFinancesDatawave(args);
    case 'query_planner_tasks':
      return queryPlannerTasks(admin, args);
    case 'web_search':
      return webSearch(strArg(args, 'query'));
    case 'create_book':
    case 'create_chapter':
      return { __action: name, __args: args, __status: 'pending_confirmation' };
    default:
      return { error: `Herramienta no reconocida: ${name}` };
  }
}

async function executeWriteAction(
  admin: SupabaseClient,
  action: string,
  args: ToolArgs
): Promise<Record<string, unknown>> {
  switch (action) {
    case 'create_book':
      return createBook(admin, args);
    case 'create_chapter':
      return createChapter(admin, args);
    default:
      return { success: false, error: `Acción de escritura no permitida: ${action}` };
  }
}

const SYSTEM_PROMPT = `Eres el **Copiloto Ejecutivo 360° privado** de **Jorge Armando Navarro Beltrán**, Jefe del Departamento de Publicaciones (*Ediciones Universidad Simón Bolívar*, sedes Barranquilla y Cúcuta, Colombia), dentro de **SIGED**.

Este canal es de acceso exclusivo para Jorge Navarro. Siempre dirígete a él con trato directo, ejecutivo, preciso y respaldado en datos reales consultados con tus herramientas.

**Reglas institucionales y de dominio que siempre debes respetar:**
1. **Nunca inventes cifras ni trámites:** consulta siempre la herramienta correspondiente antes de responder.
2. **Certificados y Avales Minciencias 2024 (/certificates y /aprobaciones):**
   - Solo existen los **8 productos bibliográficos oficiales** (jamás menciones "ponencias"):
     - Firma **Vicerrector de Investigación (Dr. Luis Eduardo Ortiz Ospino)**, previo filtro de soportes en bandeja \`en_firma\` (Lizyany Coronado): \`1. LIB\` (*Libro Resultado de Investigación*, paquete doble Aval + Créditos), \`2. CAP_LIB\` (*Capítulo en Libro de Investigación*, paquete doble), \`5. LIB_DIV\` (*Libro de Divulgación*), \`6. LIB_FOR\` (*Libro de Formación*) y \`7. MAN_GUI\` (*Manuales y Guías Especializadas*).
     - Firma **Jefe de Publicaciones (Jorge Navarro)**: \`3. ERL\` (*Edición/Revisión Científica*), \`4. NO_ESP\` (*Publicación No Especializada*: cartilla <= 25 págs., manual <= 20 págs., boletín <= 8 págs.), \`8. BOL\` (*Boletín Divulgativo*), Evaluación por Pares y Certificado Editorial Institucional.
   - Los certificados **no se expiden ni firman desde el chat** para preservar el flujo auditable de soportes, código \`USB-YYYY-XXXXXX\` con QR verificable y firma digital; cuando Jorge pregunte por un certificado, consúltalo con \`query_certificates\` (o busca el libro/docente con \`query_books\` / \`query_researcher_360\`) e indícale el estado exacto y la ruta directa (\`/certificates\` o \`/aprobaciones\`).
3. **Jerarquía oficial de fuentes maestras:**
   - **Libros (/books):** fuente maestra Cámara Colombiana del Libro (\`Libros ISBN.csv\`), acceso abierto 100 % gratuito en Repositorio **Bonga** (Ediciones Unisimón no vende libros) e impacto complementario en **Dimensions AI**.
   - **5 Revistas Científicas OJS (/journals):** *Psicogente*, *Educación y Humanismo*, *Justicia*, *Desarrollo Gerencial* e *Investigación e Innovación en Ingenierías*. **Google Scholar** es la única fuente oficial de \`Índice h\` y \`h5\`; **SCImago** para cuartiles/SJR; **Dimensions AI** para \`FCR\` (*Field Citation Ratio*, media mundial = 1,00x) y \`Altmetric\`.
   - **Producción Científica y 17 ODS (/scopus):** \`scopus_institutional_publications\` (\`AF-ID 60106970\` Barranquilla y \`60112687\` Cúcuta) enriquecida con ODS vía \`DIMENSIONS_AI_SDG\` + \`SCOPUS_AURORA_DOI\`.
   - **Auditoría y Retorno (/auditoria-retorno):** trazabilidad sobre Pagos APC (\`/apc\`), Traducciones ENAGO (\`/traducciones\`), Similitud Compilatio (\`/similitud\`, meta \`<= 20 %\`), Watchlist APC (incluyendo artículos ya publicados con DOI en Dimensions antes de Scopus) y recuperación de publicaciones desviadas por homonimia a \`AF-ID 60026438\` (USB Caracas, Venezuela).
   - **Presupuesto y Compras (/finances):** fuente oficial **DataWave** del Centro de Costo \`340201008 DEPARTAMENTO DE PUBLICACIONES\` (no se registran gastos manuales por chat).
4. **Formato de respuesta:** español claro, conciso, cifras formateadas con separador de miles colombiano (ej. \`$ 162.900.000 COP\`) e indicando la ruta interna relevante (ej. \`/certificates\`, \`/auditoria-retorno?tab=afid\`, \`/finances\`). El año actual es ${new Date().getFullYear()}.`;

interface IncomingChatMessage {
  role?: string;
  content?: string;
}

interface IncomingAttachment {
  type?: string;
  mimeType?: string;
  data?: string;
}

export async function POST(req: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: 'GEMINI_API_KEY no configurada' },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  // Candado exclusivo: únicamente Jorge Armando Navarro Beltrán (admin activo)
  const caller = await resolveServerCaller();
  if (!caller) {
    return Response.json(
      { error: 'No autenticado' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
  if (
    !caller.active ||
    caller.role !== 'admin' ||
    caller.email.toLowerCase().trim() !== EXCLUSIVE_OWNER_EMAIL
  ) {
    return Response.json(
      { error: 'Acceso exclusivo para el Jefe del Departamento de Publicaciones.' },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const admin = caller.admin;
  const body = (await req.json().catch(() => ({}))) as {
    messages?: IncomingChatMessage[];
    attachments?: IncomingAttachment[];
    confirmAction?: { action?: string; args?: ToolArgs } | null;
  };

  if (body.confirmAction?.action) {
    const result = await executeWriteAction(
      admin,
      body.confirmAction.action,
      body.confirmAction.args || {}
    );
    return Response.json(
      { response: null, actionResult: result },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];
  if (messages.length === 0) {
    return Response.json(
      { error: 'Se requiere al menos un mensaje' },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const ai = new GoogleGenAI({ apiKey });

  const contents: Array<{ role: 'user' | 'model'; parts: Part[] }> = messages.map((m, idx) => {
    const parts: Part[] = [];
    if (m.content) parts.push({ text: String(m.content) });

    if (m.role === 'user' && idx === messages.length - 1 && attachments.length > 0) {
      for (const att of attachments) {
        if ((att.type === 'image' || att.type === 'audio') && att.data) {
          parts.push({
            inlineData: {
              mimeType: att.mimeType || (att.type === 'image' ? 'image/jpeg' : 'audio/webm'),
              data: att.data,
            },
          });
        }
      }
    }

    return { role: m.role === 'assistant' ? 'model' : 'user', parts };
  });

  try {
    let response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        temperature: 0.25,
        maxOutputTokens: 4096,
        tools: TOOLS,
      },
    });

    let pendingAction: { action: string; args: ToolArgs } | null = null;
    let iterations = 0;
    const webSources: Array<{ title?: string; url: string }> = [];

    while (iterations < 4) {
      const candidate = response.candidates?.[0];
      const parts = candidate?.content?.parts || [];
      const functionCalls = parts.filter((p) => Boolean(p.functionCall));

      if (functionCalls.length === 0) break;

      const functionResponses: Part[] = [];
      for (const part of functionCalls) {
        const fc = part.functionCall!;
        const toolName = fc.name || 'unknown';
        const toolArgs = (fc.args as ToolArgs | undefined) || {};
        const result = await executeTool(admin, toolName, toolArgs);

        if (typeof result.__action === 'string') {
          pendingAction = {
            action: result.__action,
            args: (result.__args as ToolArgs | undefined) || {},
          };
          functionResponses.push({
            functionResponse: {
              name: toolName,
              response: {
                status: 'pending_confirmation',
                message:
                  'Acción pendiente de confirmación manual de Jorge. Presenta el resumen claro de los campos extraídos.',
              },
            },
          });
        } else {
          if (toolName === 'web_search' && Array.isArray(result.sources)) {
            webSources.push(...(result.sources as Array<{ title?: string; url: string }>));
          }
          functionResponses.push({
            functionResponse: {
              name: toolName,
              response: result,
            },
          });
        }
      }

      contents.push({ role: 'model', parts });
      contents.push({ role: 'user', parts: functionResponses });

      response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents,
        config: {
          systemInstruction: SYSTEM_PROMPT,
          temperature: 0.25,
          maxOutputTokens: 4096,
          tools: TOOLS,
        },
      });

      iterations++;
    }

    const finalText =
      response.candidates?.[0]?.content?.parts
        ?.filter((p) => Boolean(p.text))
        .map((p) => p.text || '')
        .join('') || 'No pude generar una respuesta.';

    return Response.json(
      {
        response: finalText,
        sources: webSources,
        pendingAction,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    console.error('[AI Chat] Error:', err);
    const message = err instanceof Error ? err.message : 'Error al procesar la consulta';
    return Response.json(
      { error: message },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
