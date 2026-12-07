import { GoogleGenAI } from '@google/genai';
import { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { loadArticlesStore } from '@/lib/articlesCloudStore';
import {
  getLiveScopusBenchmark,
  loadApcCloudStore,
  loadTranslationsCloudStore,
  loadEditorsSchoolStore,
  loadCompilatioStore,
  loadFinancesDatawaveStore,
} from '@/lib/liveDataEngine';

/* ─── Helpers to paginate past 1000-row PostgREST limit ─── */
async function fetchAll(supabase: any, table: string, select: string) {
  const all: any[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await supabase.from(table).select(select).range(offset, offset + 999);
    if (error) { console.error(`fetchAll(${table}):`, error.message); break; }
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < 1000) break;
    offset += 1000;
  }
  return all;
}

/* ─── Data fetchers by report type ─── */
async function getBooksData(supabase: any, yearFrom: number, yearTo: number) {
  const books = await fetchAll(supabase, 'books', '*');
  const chapters = await fetchAll(supabase, 'book_chapters', 'id, book_id, title');
  const authorLinks = await fetchAll(supabase, 'book_authors', 'book_id, person_id, role');

  const published = books.filter(
    (b: any) => b.status === 'publicado' && b.year_published >= yearFrom && b.year_published <= yearTo
  );
  const publishedIds = new Set(published.map((b: any) => b.id));
  const filteredChapters = chapters.filter((c: any) => publishedIds.has(c.book_id));
  const filteredAuthors = authorLinks.filter((a: any) => publishedIds.has(a.book_id));

  // Build yearly summary
  const yearMap = new Map<number, any>();
  for (let y = yearFrom; y <= yearTo; y++) {
    yearMap.set(y, { libros: 0, capitulos: 0, autores: new Set(), completo: 0, compilatorio: 0, memorias: 0, cartilla: 0, isbn: 0 });
  }
  for (const b of published) {
    const y = yearMap.get(b.year_published);
    if (!y) continue;
    y.libros++;
    if (b.book_type === 'libro_completo') y.completo++;
    if (b.book_type === 'libro_compilatorio') y.compilatorio++;
    if (b.book_type === 'memorias') y.memorias++;
    if (b.book_type === 'cartilla_manual') y.cartilla++;
    if (b.isbn_digital || b.isbn_print) y.isbn++;
  }
  for (const c of filteredChapters) {
    const book = published.find((b: any) => b.id === c.book_id);
    if (book && yearMap.has(book.year_published)) yearMap.get(book.year_published).capitulos++;
  }
  for (const a of filteredAuthors) {
    const book = published.find((b: any) => b.id === a.book_id);
    if (book && yearMap.has(book.year_published)) yearMap.get(book.year_published).autores.add(a.person_id);
  }

  const yearlyTable = Array.from(yearMap.entries()).map(([year, d]) => ({
    año: year, libros: d.libros, capitulos: d.capitulos, autores_unicos: d.autores.size,
    completo: d.completo, compilatorio: d.compilatorio, memorias: d.memorias, cartilla: d.cartilla, isbn: d.isbn,
  }));

  // Format distribution
  const formats: Record<string, number> = {};
  for (const b of published) { const f = b.format || 'sin_datos'; formats[f] = (formats[f] || 0) + 1; }

  // Minciencias
  const tipoMinc: Record<string, number> = {};
  for (const b of published) { if (b.tipo_minciencias) tipoMinc[b.tipo_minciencias] = (tipoMinc[b.tipo_minciencias] || 0) + 1; }

  // Roles
  const roles: Record<string, number> = {};
  for (const a of filteredAuthors) { roles[a.role] = (roles[a.role] || 0) + 1; }

  return {
    resumen: {
      total_libros: published.length,
      total_capitulos: filteredChapters.length,
      autores_unicos: new Set(filteredAuthors.map((a: any) => a.person_id)).size,
      isbn_registrados: published.filter((b: any) => b.isbn_digital || b.isbn_print).length,
      promedio_anual: yearlyTable.length > 0 ? (published.length / yearlyTable.length).toFixed(1) : '0',
    },
    tabla_anual: yearlyTable,
    distribucion_formato: formats,
    clasificacion_minciencias: tipoMinc,
    roles_autoria: roles,
  };
}

async function getJournalsData(supabase: any) {
  const { data: journals, error } = await supabase.from('journals').select('*');
  if (error) console.error('getJournalsData:', error.message);
  if (!journals) return { revistas: [] };

  // Fetch indexation history from the separate table
  const { data: indexations, error: idxErr } = await supabase
    .from('journal_indexations')
    .select('journal_id, indexer, category, year, subject_category')
    .order('year', { ascending: false });
  if (idxErr) console.error('getJournalsData indexations:', idxErr.message);

  const idxByJournal = new Map<string, any[]>();
  for (const idx of (indexations || [])) {
    if (!idxByJournal.has(idx.journal_id)) idxByJournal.set(idx.journal_id, []);
    idxByJournal.get(idx.journal_id)!.push(idx);
  }

  // Build per-journal summary with indexation details
  const revistas = journals.map((j: any) => {
    const idxList = idxByJournal.get(j.id) || [];
    const latestScopus = idxList.find((i: any) => i.indexer === 'scopus');
    const latestPublindex = idxList.find((i: any) => i.indexer === 'publindex');

    return {
      nombre: j.title || j.name,
      issn: j.issn,
      cuartil_scopus_actual: latestScopus ? `${latestScopus.category} (${latestScopus.year})` : 'No indexada en Scopus',
      subject_category_scopus: latestScopus?.subject_category || null,
      categoria_publindex_actual: latestPublindex ? `${latestPublindex.category} (${latestPublindex.year})` : 'No categorizada en Publindex',
      historial_indexaciones: idxList.map((i: any) => ({
        indexador: i.indexer,
        categoria: i.category,
        año: i.year,
        area_tematica: i.subject_category,
      })),
      estado: j.status,
      periodicidad: j.periodicity,
      url: j.url,
    };
  });

  // Aggregated stats
  const conScopus = revistas.filter((r: any) => !r.cuartil_scopus_actual.includes('No indexada')).length;
  const conPublindex = revistas.filter((r: any) => !r.categoria_publindex_actual.includes('No categorizada')).length;

  return {
    total_revistas: journals.length,
    revistas_en_scopus: conScopus,
    revistas_en_publindex: conPublindex,
    revistas,
  };
}

async function getFinancesData(supabase: any, yearFrom: number, yearTo: number) {
  const [dw, { data: extServices }] = await Promise.all([
    loadFinancesDatawaveStore().catch(() => ({
      costCenter: { code: '340201008', name: 'DEPARTAMENTO DE PUBLICACIONES', campus: 'Barranquilla' },
      budgetExecution2026: [],
      monthlyExecution2026: [],
      purchaseOrders: [],
      providersSummary: [],
    })),
    supabase.from('external_services').select('*'),
  ]);

  const posInRange = (dw.purchaseOrders || []).filter((p: any) => p.year >= yearFrom && p.year <= yearTo);
  const byCategory: Record<string, number> = {};
  const byYear: Record<number, { ordenes_unicas: number; lineas: number; valor_cop: number }> = {};
  const yearOrderSets = new Map<number, Set<string>>();

  for (const p of posInRange) {
    const cat = p.editorialCategory || 'Otro';
    byCategory[cat] = Math.round((byCategory[cat] || 0) + (p.amount || 0));
    const y = Number(p.year || 2026);
    byYear[y] ??= { ordenes_unicas: 0, lineas: 0, valor_cop: 0 };
    byYear[y].lineas += 1;
    byYear[y].valor_cop = Math.round(byYear[y].valor_cop + (p.amount || 0));
    const s = yearOrderSets.get(y) || new Set<string>();
    s.add(String(p.poNumber));
    yearOrderSets.set(y, s);
  }
  for (const [y, s] of yearOrderSets.entries()) {
    if (byYear[y]) byYear[y].ordenes_unicas = s.size;
  }

  const funcAccs = (dw.budgetExecution2026 || []).filter((a: any) => a.budgetGroup === 'GASTOS DE FUNCIONAMIENTO');
  const persAccs = (dw.budgetExecution2026 || []).filter((a: any) => a.budgetGroup === 'GASTOS DE PERSONAL');
  const totalApproved2026 = Math.round((dw.budgetExecution2026 || []).reduce((s: number, a: any) => s + (a.approvedBudget || 0), 0));
  const totalExecuted2026 = Math.round((dw.budgetExecution2026 || []).reduce((s: number, a: any) => s + (a.executedTotal || 0), 0));

  return {
    fuente_oficial: 'DataWave — Bodega Financiera Universidad Simón Bolívar (Centro de Costo 340201008 — Departamento de Publicaciones)',
    ejecucion_presupuestal_2026: {
      presupuesto_total_aprobado_cop: totalApproved2026,
      total_ejecutado_ene_nov_cop: totalExecuted2026,
      porcentaje_ejecucion_global: totalApproved2026 > 0 ? `${((totalExecuted2026 / totalApproved2026) * 100).toFixed(1)}%` : '0%',
      gastos_funcionamiento_aprobado_cop: Math.round(funcAccs.reduce((s: number, a: any) => s + (a.approvedBudget || 0), 0)),
      gastos_funcionamiento_ejecutado_cop: Math.round(funcAccs.reduce((s: number, a: any) => s + (a.executedTotal || 0), 0)),
      gastos_personal_aprobado_cop: Math.round(persAccs.reduce((s: number, a: any) => s + (a.approvedBudget || 0), 0)),
      gastos_personal_ejecutado_cop: Math.round(persAccs.reduce((s: number, a: any) => s + (a.executedTotal || 0), 0)),
      cuentas_contables: (dw.budgetExecution2026 || []).map((a: any) => ({
        cuenta: `${a.accountId} - ${a.accountName}`,
        grupo: a.budgetGroup,
        aprobado_cop: Math.round(a.approvedBudget || 0),
        ejecutado_cop: Math.round(a.executedTotal || 0),
        ejecucion_pct: a.executionPct != null ? `${a.executionPct}%` : 'Sin ppto inicial específico',
      })),
      curva_mensual_2026: dw.monthlyExecution2026 || [],
    },
    ordenes_de_compra_datawave: {
      periodo_consultado: `${yearFrom}–${yearTo}`,
      lineas_registradas: posInRange.length,
      ordenes_unicas: new Set(posInRange.map((p: any) => p.poNumber)).size,
      valor_total_ordenes_cop: Math.round(posInRange.reduce((s: number, p: any) => s + (p.amount || 0), 0)),
      por_linea_editorial: byCategory,
      evolucion_por_año: byYear,
      top_10_proveedores: (dw.providersSummary || []).slice(0, 10),
    },
    convenios_y_reportes_ferias: (extServices || []).filter((e: any) => {
      const yr = parseInt(String(e.request_date || e.created_at || '').slice(0, 4), 10);
      return isNaN(yr) || (yr >= yearFrom && yr <= yearTo);
    }),
  };
}

async function getMentoringData(supabase: any, yearFrom: number, yearTo: number) {
  const sessions = await fetchAll(supabase, 'mentoring_sessions', '*');
  const researchers = await fetchAll(supabase, 'researchers', 'id, name, faculty, category_2024');
  const groups = await fetchAll(supabase, 'research_groups', 'id, code, name, category_2024');

  // Filter sessions by session_date year
  const filtered = sessions.filter((s: any) => {
    if (!s.session_date) return true;
    const y = parseInt(String(s.session_date).substring(0, 4), 10);
    return isNaN(y) || (y >= yearFrom && y <= yearTo);
  });

  const porAccion: Record<string, number> = {};
  const porMentor: Record<string, { total: number; completadas: number; agendadas: number; invitaciones: number }> = {};
  const porFacultad: Record<string, number> = {};
  const porContacto: Record<string, number> = {};
  const porPlataforma: Record<string, number> = {};
  const investigadoresUnicos = new Set<string>();
  const gruposUnicos = new Set<string>();

  for (const s of filtered) {
    const act = s.action || 'Sin clasificar';
    porAccion[act] = (porAccion[act] || 0) + 1;

    const m = s.mentor_name || 'Sin mentor';
    if (!porMentor[m]) {
      porMentor[m] = { total: 0, completadas: 0, agendadas: 0, invitaciones: 0 };
    }
    porMentor[m].total++;
    if (s.action === 'Mentoría completada') porMentor[m].completadas++;
    if (s.action === 'Mentoría agendada') porMentor[m].agendadas++;
    if (s.action === 'Invitación enviada') porMentor[m].invitaciones++;

    const fac = s.researcher_faculty || 'No especificada';
    porFacultad[fac] = (porFacultad[fac] || 0) + 1;

    if (s.contact_method) {
      porContacto[s.contact_method] = (porContacto[s.contact_method] || 0) + 1;
    }
    if (s.platform_status) {
      porPlataforma[s.platform_status] = (porPlataforma[s.platform_status] || 0) + 1;
    }
    if (s.researcher_name) investigadoresUnicos.add(s.researcher_name);
    if (s.group_name || s.group_code) gruposUnicos.add(s.group_name || s.group_code);
  }

  const tablaMentores = Object.entries(porMentor).map(([mentor, stats]) => ({
    mentor,
    total_acciones: stats.total,
    mentorias_completadas: stats.completadas,
    agendadas: stats.agendadas,
    invitaciones: stats.invitaciones,
    tasa_cumplimiento: stats.total > 0 ? `${Math.round((stats.completadas / stats.total) * 100)}%` : '0%',
  })).sort((a, b) => b.total_acciones - a.total_acciones);

  return {
    resumen: {
      total_sesiones_registradas: filtered.length,
      mentorias_completadas: filtered.filter((s: any) => s.action === 'Mentoría completada').length,
      investigadores_atendidos_unicos: investigadoresUnicos.size,
      grupos_atendidos_unicos: gruposUnicos.size,
      total_investigadores_censo: researchers.length,
      total_grupos_investigacion: groups.length,
    },
    tabla_mentores: tablaMentores,
    distribucion_acciones: porAccion,
    distribucion_facultades: porFacultad,
    metodos_contacto: porContacto,
    estado_adopcion_plataforma: porPlataforma,
  };
}

const CERT_CATEGORY_LABELS: Record<string, string> = {
  aval: 'Avales y Tipología',
  creditos: 'Créditos y Financiación',
  evaluacion: 'Evaluación por Pares',
  erl: 'Edición Revistas/Libros (ERL)',
  no_especializada: 'No Especializada (Cartillas/Manuales)',
  formacion: 'Libros de Formación (LIB_FOR)',
  manual_guia: 'Manuales y Guías (MAN_GUI)',
  boletin: 'Boletines Divulgativos (BOL)',
  certificado_editorial: 'Certificados Editorial Externa',
  declaracion: 'Declaraciones de Autores',
};

async function getCertificatesData(supabase: any, yearFrom: number, yearTo: number) {
  const certs = await fetchAll(supabase, 'certificates', '*');

  const filtered = certs.filter((c: any) => {
    const dateStr = c.issue_date || c.created_at;
    if (!dateStr) return true;
    const y = parseInt(String(dateStr).substring(0, 4), 10);
    return isNaN(y) || (y >= yearFrom && y <= yearTo);
  });

  const porCategoria: Record<string, number> = {};
  const porTipoPub: Record<string, number> = {};
  const porTipoEditorial: Record<string, number> = {};
  const porEstado: Record<string, number> = {};
  const porAño: Record<number, number> = {};
  const destinatariosUnicos = new Set<string>();

  for (const c of filtered) {
    const rawCat = c.document_category || c.certificate_type || 'sin_categoria';
    const cat = CERT_CATEGORY_LABELS[rawCat] || rawCat;
    porCategoria[cat] = (porCategoria[cat] || 0) + 1;

    if (c.publication_type) {
      const pubType = c.publication_type === 'capitulo' ? 'Capítulos' : c.publication_type === 'libro' ? 'Libros' : c.publication_type;
      porTipoPub[pubType] = (porTipoPub[pubType] || 0) + 1;
    }

    const isExterna = c.document_category === 'certificado_editorial' ||
      c.editorial_type === 'editorial_externa' ||
      c.editorial_type === 'editorial_extranjera' ||
      c.certificate_type?.includes('extranjera') ||
      c.certificate_type?.includes('externa');

    const edLabel = isExterna ? 'Editorial Externa' :
      c.editorial_type === 'divulgacion' ? 'Divulgación' :
      'Sello Propio (Ediciones Universidad Simón Bolívar)';

    porTipoEditorial[edLabel] = (porTipoEditorial[edLabel] || 0) + 1;

    if (c.status) {
      porEstado[c.status] = (porEstado[c.status] || 0) + 1;
    }
    if (c.recipient_name) {
      destinatariosUnicos.add(c.recipient_name);
    }
    const dStr = c.issue_date || c.created_at;
    if (dStr) {
      const y = parseInt(String(dStr).substring(0, 4), 10);
      if (!isNaN(y)) porAño[y] = (porAño[y] || 0) + 1;
    }
  }

  return {
    resumen: {
      total_certificados_expedidos: filtered.length,
      destinatarios_unicos: destinatariosUnicos.size,
      categorias_activas: Object.keys(porCategoria).length,
      certificados_editorial_externa: porTipoEditorial['Editorial Externa'] || 0,
      certificados_sello_propio: porTipoEditorial['Sello Propio (Ediciones Universidad Simón Bolívar)'] || 0,
    },
    por_categoria: porCategoria,
    por_tipo_publicacion: porTipoPub,
    por_tipo_editorial: porTipoEditorial,
    por_estado: porEstado,
    por_año: porAño,
    ultimos_expedidos: filtered.slice(0, 15).map((c: any) => ({
      consecutivo: c.consecutive_number,
      destinatario: c.recipient_name,
      categoria: CERT_CATEGORY_LABELS[c.document_category] || c.document_category,
      editorial: c.generated_data?.editorial || (c.editorial_type === 'editorial_externa' ? 'Editorial Externa' : 'Ediciones Universidad Simón Bolívar'),
      referencia: c.title_reference,
      fecha: c.issue_date || c.created_at?.substring(0, 10),
    })),
  };
}

async function getTeamData(supabase: any) {
  const { data: users, error: uErr } = await supabase.from('user_profiles').select('*').order('full_name');
  if (uErr) console.error('getTeamData users:', uErr.message);

  const { data: journals, error: jErr } = await supabase.from('journals').select('id, name, editor_name, editor_email, status');
  if (jErr) console.error('getTeamData journals:', jErr.message);

  const profiles = users || [];
  const journalList = journals || [];

  const porRol: Record<string, number> = {};
  const activos = profiles.filter((u: any) => u.active !== false);

  for (const u of profiles) {
    const r = u.role || 'sin_rol';
    porRol[r] = (porRol[r] || 0) + 1;
  }

  const revistasConEditor = journalList.map((j: any) => ({
    revista: j.name,
    editor_asignado: j.editor_name || 'Sin editor registrado',
    correo_editor: j.editor_email || 'Sin correo',
    estado_revista: j.status,
  }));

  return {
    total_miembros: profiles.length,
    total_activos: activos.length,
    distribucion_roles: porRol,
    miembros_equipo: activos.map((u: any) => ({
      nombre: u.full_name,
      rol: u.role,
      email: u.email,
    })),
    editores_por_revista: revistasConEditor,
  };
}

async function getEditorsSchoolData(_supabase: any) {
  const cloud = await loadEditorsSchoolStore().catch(() => ({ programMetadata: null, facultyTeam: [], editions: [], sessions: [] }));
  const sessions = cloud.sessions || [];
  const editions = cloud.editions || [];
  if (sessions.length === 0 && editions.length === 0) {
    return {
      estado: 'En fase de programación y convocatoria',
      sesiones: [],
      total_sesiones: 0,
      nota: 'Módulo Escuela de Editores conectado a Supabase Cloud para consolidar talleres de formación editorial.',
    };
  }

  return {
    estado: 'Activo',
    programa: cloud.programMetadata || null,
    cuerpo_docente: (cloud.facultyTeam || []).map((f: any) => ({ nombre: f.name, rol: f.role, modulos: f.modules })),
    resumen_cohortes: editions.map((e: any) => ({
      cohorte: e.cohortLabel,
      periodo: e.period,
      inscritos_oficiales: e.officialEnrolledCount,
      docentes_invitados: e.guestProfessorsCount,
      certificados: e.officialCertifiedCount,
      en_pasantia_pec: e.inPracticeCount,
      estado: e.status,
    })),
    total_sesiones: sessions.length,
    sesiones_realizadas: sessions.filter((s: any) => s.status === 'Realizada').length,
    sesiones: sessions,
    nota: 'Escuela de Editoras y Editores ("Donde el saber también se edita"): articulada con el Programa Institucional de Semilleros SI2 mediante la Pasantía Editorial Científica (PEC).',
  };
}

function normalizeAPCResearcherName(name: string): string {
  if (!name) return 'Sin Investigador';
  let s = name.toUpperCase()
    .replace(/^DR\.\s*|^DRA\.\s*/i, '')
    .replace(/\s+Y\s+EQUIPO$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (s.startsWith('VALMORE') && s.includes('BERMUDEZ')) return 'Dr. Valmore Bermúdez';
  if (s.startsWith('EDUARDO') && s.includes('NAVARRO')) return 'Dr. Eduardo Navarro Jiménez';
  if (s.startsWith('ELKIN') && s.includes('NAVARRO')) return 'Dr. Elkin Navarro Quiroz';
  if (s.startsWith('LEONARDO') && s.includes('PACHECO')) return 'Dr. Leonardo Pacheco Londoño';
  if (s.startsWith('INDIANA') && s.includes('ROJAS')) return 'Dra. Indiana Luz Rojas Torres';
  if (s.startsWith('ROOSVEL') && s.includes('SOTO')) return 'Dr. Roosvel Soto Díaz';
  if (s.startsWith('ANDERSON') && s.includes('DIAZ')) return 'Dr. Anderson Díaz Pérez';
  if (s.startsWith('HERNAN') && s.includes('HERNANDEZ')) return 'Dr. Hernán Hernández Herrera';
  if (s.startsWith('JUAN DIEGO') && s.includes('HERNANDEZ')) return 'Dr. Juan Diego Hernández Lalinde';
  if (s.startsWith('HERNAN') && s.includes('GUILLEN')) return 'Dr. Hernán Felipe Guillén Burgos';

  return s.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

async function getAPCData(_supabase: any, yearFrom: number, yearTo: number) {
  const apcCloud = await loadApcCloudStore().catch(() => ({
    payments: [],
    budgets: [],
  }));
  const payments: any[] = apcCloud.payments || [];
  const budgets: any[] = apcCloud.budgets || [];
  const liveScopus = await getLiveScopusBenchmark(false).catch(() => ({ yearlyScopusTotals: {}, totalScopus2020_2026: 0 }));

  const filtered = payments.filter((p: any) => {
    const est = String(p.estado_final || '').toUpperCase().trim();
    if (est.includes('NO AVALAD') || est.includes('NO APROBAD') || est.includes('ANULAD') || est.includes('NO PROCEDER') || est === 'DEVUELTA') {
      return false;
    }
    const y = p.year || parseInt(String(p.fecha_pago || p.fecha_autorizacion || '').substring(0, 4), 10);
    return y >= yearFrom && y <= yearTo;
  });

  const totalInvertido = filtered.reduce((acc, p) => acc + (p.valor_pagado_pesos || 0), 0);
  const pagadoEnFirme = filtered.filter(p => !p.es_proyectado).reduce((acc, p) => acc + (p.valor_pagado_pesos || 0), 0);
  const proyectadoPendiente = filtered.filter(p => p.es_proyectado).reduce((acc, p) => acc + (p.valor_pagado_pesos || 0), 0);
  const pendientesCount = filtered.filter(p => p.es_proyectado).length;
  const paidCount = filtered.filter(p => p.valor_pagado_pesos > 0).length;
  const avgCostCOP = paidCount > 0 ? Math.round(totalInvertido / paidCount) : 0;

  const quartiles: Record<string, { count: number; totalCOP: number }> = {
    Q1: { count: 0, totalCOP: 0 },
    Q2: { count: 0, totalCOP: 0 },
    Q3: { count: 0, totalCOP: 0 },
    Q4: { count: 0, totalCOP: 0 },
    'S/C': { count: 0, totalCOP: 0 },
  };

  let correspondenceCount = 0;
  let retencionesTotal = 0;
  const paidTickets: number[] = [];

  filtered.forEach(p => {
    const q = p.cuartil || 'S/C';
    if (!quartiles[q]) quartiles[q] = { count: 0, totalCOP: 0 };
    quartiles[q].count++;
    quartiles[q].totalCOP += (p.valor_pagado_pesos || 0);

    if (p.autor_correspondencia === 'SÍ' || p.autor_correspondencia === 'SI') {
      correspondenceCount++;
    }
    if (p.valor_retenido_pesos) {
      retencionesTotal += p.valor_retenido_pesos;
    }
    if (p.valor_pagado_pesos > 0) {
      paidTickets.push(p.valor_pagado_pesos);
    }
  });

  const highImpactCount = quartiles.Q1.count + quartiles.Q2.count;
  const highImpactPct = filtered.length > 0 ? Math.round((highImpactCount / filtered.length) * 100) : 0;
  const leadershipPct = filtered.length > 0 ? Math.round((correspondenceCount / filtered.length) * 100) : 0;

  const researcherMap: Record<string, { name: string; count: number; totalCOP: number; q1: number; q2: number; faculty: string }> = {};
  filtered.forEach(p => {
    const name = normalizeAPCResearcherName(p.investigador);
    if (!researcherMap[name]) {
      researcherMap[name] = { name, count: 0, totalCOP: 0, q1: 0, q2: 0, faculty: p.facultad || 'Ciencias de la Salud' };
    }
    researcherMap[name].count++;
    researcherMap[name].totalCOP += (p.valor_pagado_pesos || 0);
    if (p.cuartil === 'Q1') researcherMap[name].q1++;
    if (p.cuartil === 'Q2') researcherMap[name].q2++;
  });
  const topResearchers = Object.values(researcherMap)
    .sort((a, b) => b.count - a.count || b.totalCOP - a.totalCOP)
    .slice(0, 10);

  const groupMap: Record<string, { name: string; count: number; totalCOP: number }> = {};
  filtered.forEach(p => {
    const g = p.grupo_investigacion?.trim();
    if (!g) return;
    if (!groupMap[g]) groupMap[g] = { name: g, count: 0, totalCOP: 0 };
    groupMap[g].count++;
    groupMap[g].totalCOP += (p.valor_pagado_pesos || 0);
  });
  const topGroups = Object.values(groupMap)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const yearsInRange: number[] = [];
  for (let y = yearFrom; y <= yearTo; y++) yearsInRange.push(y);

  const budgetSummary = yearsInRange.map(yr => {
    const b = budgets.find((item: any) => item.year === yr);
    const allocated = b ? b.allocated_budget : (yr === 2026 ? 400000000 : 350000000);
    const executed = filtered.filter(p => p.year === yr).reduce((acc, p) => acc + (p.valor_pagado_pesos || 0), 0);
    const remaining = allocated - executed;
    const pct = allocated > 0 ? Math.round((executed / allocated) * 100) : 0;
    return {
      año: yr,
      bolsa_asignada_cop: allocated,
      total_ejecutado_cop: executed,
      saldo_disponible_cop: remaining,
      consumo_bolsa_pct: `${pct}%`,
      articulos_año: filtered.filter(p => p.year === yr).length,
    };
  });

  const totalBolsaAsignada = budgetSummary.reduce((acc, b) => acc + b.bolsa_asignada_cop, 0);
  const totalBolsaSaldo = totalBolsaAsignada - totalInvertido;

  // Scopus benchmark calculation: % de publicaciones subsidiadas con APC (sincronizado en vivo desde Elsevier Scopus API)
  const scopusTotals = (liveScopus as any).yearlyScopusTotals as Record<string, number>;
  let totalScopusEnPeriodo = 0;
  for (let yr = yearFrom; yr <= yearTo; yr++) {
    totalScopusEnPeriodo += scopusTotals[yr.toString()] || 0;
  }
  const tasaApalancamientoScopus = totalScopusEnPeriodo > 0
    ? `${((filtered.length / totalScopusEnPeriodo) * 100).toFixed(1)}%`
    : '0%';

  const detalleApalancamientoInteranual = yearsInRange.map(yr => {
    const scopusYr = scopusTotals[yr.toString()] || 0;
    const apcYr = filtered.filter(p => p.year === yr).length;
    const cob = scopusYr > 0 ? `${((apcYr / scopusYr) * 100).toFixed(1)}%` : '0%';
    return {
      año: yr,
      produccion_total_scopus_unisimon: scopusYr,
      articulos_subsidiados_apc: apcYr,
      porcentaje_subsidiado_apc: cob
    };
  });

  return {
    coordinador_modulo: 'Fernando Alberto Peñaranda (Coordinador de Proyectos - fernando.penaranda@unisimon.edu.co)',
    resumen_periodo: {
      periodo: `${yearFrom}–${yearTo}`,
      total_articulos_apoyados: filtered.length,
      articulos_pagados_en_firme: filtered.length - pendientesCount,
      articulos_pendientes_proyectados_proxima_semana: pendientesCount,
      total_inversion_comprometida_apc_cop: totalInvertido,
      pagado_en_firme_cop: pagadoEnFirme,
      proyectado_proxima_semana_cop: proyectadoPendiente,
      costo_promedio_por_paper_cop: avgCostCOP,
      ticket_minimo_cop: paidTickets.length > 0 ? Math.min(...paidTickets) : 0,
      ticket_maximo_cop: paidTickets.length > 0 ? Math.max(...paidTickets) : 0,
      tasa_alto_impacto_q1_q2: `${highImpactPct}%`,
      tasa_liderazgo_correspondencia: `${leadershipPct}%`,
      retenciones_tributarias_acumuladas_cop: retencionesTotal,
      bolsa_presupuestal_total_asignada_cop: totalBolsaAsignada,
      bolsa_presupuestal_saldo_disponible_cop: totalBolsaSaldo,
      total_produccion_scopus_unisimon: totalScopusEnPeriodo,
      porcentaje_publicaciones_subsidiadas_apc: tasaApalancamientoScopus,
    },
    ejecucion_anual_bolsa: budgetSummary,
    cobertura_scopus_benchmark: {
      fuente: 'Scopus Oficial (AF-ID 60106970 / 60112687)',
      total_scopus_periodo: totalScopusEnPeriodo,
      articulos_subsidiados: filtered.length,
      porcentaje_subsidiado_apc: tasaApalancamientoScopus,
      desglose_por_año: detalleApalancamientoInteranual,
    },
    desglose_por_cuartil: Object.entries(quartiles).map(([q, d]) => ({
      cuartil: q,
      articulos: d.count,
      total_cop: d.totalCOP,
      costo_promedio_cop: d.count > 0 ? Math.round(d.totalCOP / d.count) : 0,
    })),
    top_10_investigadores: topResearchers,
    top_5_grupos_investigacion: topGroups,
  };
}

/* ─── Traducciones (ENAGO, depósito prepagado) ─── */
const trKey = (name: string) =>
  name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\by equipo\b|\bequipo\b/g, '').replace(/[^a-z\s]/g, ' ')
    .split(/\s+/).filter(Boolean).sort().join(' ');

async function getTranslationsData(_supabase: any, yearFrom: number, yearTo: number) {
  const trCloud = await loadTranslationsCloudStore().catch(() => ({
    orders: [],
    deposits: [],
  }));
  let orders: any[] = trCloud.orders || [];
  let deposits: any[] = trCloud.deposits || [];
  const fuente = 'PostgreSQL Relacional (Tabla translation_orders ENAGO UNISIL)';

  const r2 = (n: number) => Math.round(n * 100) / 100;
  const fee = (o: any) => Number(o.fee_usd) || 0;
  const dep = (d: any) => Number(d.received_usd) || 0;
  const yearOf = (o: any) => o.year || (o.confirmed_on ? parseInt(String(o.confirmed_on).slice(0, 4), 10) : null);
  deposits = [...deposits].sort((a, b) => String(a.deposit_date).localeCompare(String(b.deposit_date)));
  const charged = orders.filter(o => o.charged_to_deposit && fee(o) > 0 && o.confirmed_on);

  // Estado global del depósito (siempre a la fecha, el depósito es acumulativo)
  const totalDep = deposits.reduce((a, d) => a + dep(d), 0);
  const totalUsed = charged.reduce((a, o) => a + fee(o), 0);
  const saldoActual = totalDep - totalUsed;
  const last = deposits[deposits.length - 1];
  let paqueteVigente: any = null;
  if (last) {
    const prev = deposits.slice(0, -1).reduce((a, d) => a + dep(d), 0);
    const usedBefore = charged.filter(o => o.confirmed_on < last.deposit_date).reduce((a, o) => a + fee(o), 0);
    const since = charged.filter(o => o.confirmed_on >= last.deposit_date);
    const consumed = since.reduce((a, o) => a + fee(o), 0);
    const carry = prev - usedBefore;
    const months = Math.max(1, (Date.now() - new Date(`${last.deposit_date}T00:00:00`).getTime()) / (86400000 * 30.44));
    const monthly = consumed / months;
    const monthsLeft = monthly > 0 ? saldoActual / monthly : null;
    paqueteVigente = {
      fecha_compra: last.deposit_date,
      valor_paquete_usd: r2(dep(last)),
      saldo_arrastrado_paquete_anterior_usd: r2(carry),
      nota_saldo_arrastrado: carry < 0
        ? `Antes de esta compra se habían consumido USD ${r2(-carry)} por encima de lo prepagado; esa deuda se cubrió con este paquete.`
        : 'Saldo a favor trasladado del paquete anterior.',
      servicios_descontados_desde_compra: since.length,
      consumido_desde_compra_usd: r2(consumed),
      saldo_disponible_usd: r2(carry + dep(last) - consumed),
      porcentaje_consumido: `${carry + dep(last) > 0 ? ((1 - (carry + dep(last) - consumed) / (carry + dep(last))) * 100).toFixed(1) : '100'}%`,
      consumo_promedio_mensual_usd: r2(monthly),
      meses_estimados_de_saldo: monthsLeft != null ? Number(monthsLeft.toFixed(1)) : null,
      proyeccion_agotamiento: monthsLeft != null
        ? new Date(Date.now() + monthsLeft * 30.44 * 86400000).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' })
        : null,
    };
  }

  // Cierre anual del depósito (saldo inicial, recargas, consumo, saldo final)
  const allYears = Array.from(new Set([
    ...deposits.map(d => parseInt(String(d.deposit_date).slice(0, 4), 10)),
    ...charged.map(o => parseInt(String(o.confirmed_on).slice(0, 4), 10)),
  ])).sort((a, b) => a - b);
  const nowY = new Date().getFullYear();
  let running = 0;
  const cierreAnual = allYears.map(y => {
    const rec = deposits.filter(d => String(d.deposit_date).startsWith(String(y))).reduce((a, d) => a + dep(d), 0);
    const os = charged.filter(o => String(o.confirmed_on).startsWith(String(y)));
    const con = os.reduce((a, o) => a + fee(o), 0);
    const opening = running;
    running = opening + rec - con;
    return {
      año: y,
      saldo_al_1_enero_usd: r2(opening),
      recargas_usd: r2(rec),
      consumido_usd: r2(con),
      servicios_descontados: os.length,
      saldo_al_cierre_usd: r2(running),
      estado: y === nowY ? 'Año en curso (saldo a la fecha)' : running < 0 ? 'Cerró en NEGATIVO (consumo por encima de lo prepagado)' : 'Cerró con saldo a favor',
    };
  }).filter(r => r.año >= yearFrom && r.año <= yearTo);

  // Encargos del período
  const inRange = orders.filter(o => { const y = yearOf(o); return y != null && y >= yearFrom && y <= yearTo; });
  const active = inRange.filter(o => o.status !== 'Cancelado');
  const totalUSD = active.reduce((a, o) => a + fee(o), 0);
  const words = active.reduce((a, o) => a + (Number(o.word_count) || 0), 0);
  const priced = active.filter(o => fee(o) > 0 && o.word_count);
  const pricedWords = priced.reduce((a, o) => a + Number(o.word_count), 0);
  const pricedUSD = priced.reduce((a, o) => a + fee(o), 0);
  const ta = active.filter(o => o.turnaround_days != null && o.turnaround_days >= 0 && o.turnaround_days < 120);

  const group = (keyFn: (o: any) => string | null) => {
    const m: Record<string, { nombre: string; encargos: number; valor_usd: number; palabras: number }> = {};
    active.forEach(o => {
      const k = keyFn(o); if (!k) return;
      m[k] ??= { nombre: k, encargos: 0, valor_usd: 0, palabras: 0 };
      m[k].encargos++; m[k].valor_usd += fee(o); m[k].palabras += Number(o.word_count) || 0;
    });
    return Object.values(m).map(x => ({ ...x, valor_usd: r2(x.valor_usd) })).sort((a, b) => b.encargos - a.encargos || b.valor_usd - a.valor_usd);
  };

  const porServicio = group(o => o.service).map(s => ({
    servicio: s.nombre, encargos: s.encargos, valor_usd: s.valor_usd, palabras: s.palabras,
    costo_por_palabra_usd: s.palabras ? Number((s.valor_usd / s.palabras).toFixed(4)) : null,
    participacion_pct: `${active.length ? ((s.encargos / active.length) * 100).toFixed(1) : 0}%`,
  }));
  const porGestor = group(o => o.requested_by || 'Sin registrar').slice(0, 8)
    .map(g => ({ gestor_solicitante: g.nombre, encargos: g.encargos, valor_usd: g.valor_usd }));

  const resMap: Record<string, { investigador: string; encargos: number; valor_usd: number; q1_q2: number; facultad: string | null }> = {};
  active.forEach(o => {
    if (!o.researcher_team) return;
    const k = trKey(o.researcher_team);
    resMap[k] ??= { investigador: o.researcher_team, encargos: 0, valor_usd: 0, q1_q2: 0, facultad: null };
    const m = resMap[k];
    if (o.researcher_team.length > m.investigador.length) m.investigador = o.researcher_team;
    m.encargos++; m.valor_usd += fee(o);
    if (o.quartile === 'Q1' || o.quartile === 'Q2') m.q1_q2++;
    if (!m.facultad && o.facultad) m.facultad = o.facultad;
  });
  const topInvestigadores = Object.values(resMap).sort((a, b) => b.encargos - a.encargos || b.valor_usd - a.valor_usd)
    .slice(0, 10).map((r, i) => ({ ranking: i + 1, ...r, valor_usd: r2(r.valor_usd) }));

  const enriched = active.filter(o => o.manuscript_title || o.researcher_team || o.journal);
  const withQ = active.filter(o => o.quartile);
  const porCuartil = ['Q1', 'Q2', 'Q3', 'Q4'].map(q => {
    const os = withQ.filter(o => o.quartile === q);
    return { cuartil: q, articulos: os.length, valor_usd: r2(os.reduce((a, o) => a + fee(o), 0)) };
  });
  const porFacultad = group(o => o.facultad).map(f => ({ facultad: f.nombre, encargos: f.encargos, valor_usd: f.valor_usd }));
  const topRevistas = group(o => o.journal).slice(0, 10).map(j => {
    const q = active.find(o => o.journal === j.nombre && o.quartile)?.quartile || 'S/C';
    return { revista: j.nombre, cuartil: q, articulos: j.encargos };
  });
  const porAño: Record<number, { año: number; encargos: number; valor_usd: number; palabras: number }> = {};
  active.forEach(o => {
    const y = yearOf(o) as number;
    porAño[y] ??= { año: y, encargos: 0, valor_usd: 0, palabras: 0 };
    porAño[y].encargos++; porAño[y].valor_usd += fee(o); porAño[y].palabras += Number(o.word_count) || 0;
  });

  return {
    coordinador_modulo: 'Fernando Alberto Peñaranda (Coordinador de Proyectos - fernando.penaranda@unisimon.edu.co)',
    proveedor: 'ENAGO (membresía UNISIL)',
    modelo_de_contratacion: 'Paquetes PREPAGADOS en USD. La Universidad compra un paquete (depósito) y cada servicio confirmado se DESCUENTA del saldo. Las cifras de valor, fechas y palabras provienen exclusivamente del reporte oficial de ENAGO. Si el saldo de un año cierra en negativo significa que se consumió por encima de lo prepagado y la siguiente recarga cubrió esa diferencia.',
    fuente_datos: fuente,
    moneda: 'USD',
    estado_deposito_a_la_fecha: {
      total_depositado_historico_usd: r2(totalDep),
      total_utilizado_historico_usd: r2(totalUsed),
      saldo_disponible_actual_usd: r2(saldoActual),
      paquetes_comprados: deposits.map(d => ({ fecha: d.deposit_date, valor_usd: r2(Number(d.amount_usd) || dep(d)), retencion_usd: r2(Number(d.withholding_tax_usd) || 0), recibido_usd: r2(dep(d)) })),
      paquete_vigente: paqueteVigente,
    },
    cierre_anual_deposito: cierreAnual,
    resumen_periodo: {
      periodo: `${yearFrom}–${yearTo}`,
      encargos_atendidos: active.length,
      encargos_en_proceso: inRange.filter(o => o.status === 'En proceso').length,
      encargos_cancelados: inRange.filter(o => o.status === 'Cancelado').length,
      inversion_total_usd: r2(totalUSD),
      palabras_procesadas: words,
      costo_promedio_por_palabra_usd: pricedWords ? Number((pricedUSD / pricedWords).toFixed(4)) : null,
      ticket_promedio_usd: priced.length ? r2(pricedUSD / priced.length) : 0,
      palabras_promedio_por_manuscrito: active.length ? Math.round(words / active.length) : 0,
      tiempo_promedio_entrega_dias: ta.length ? Math.round(ta.reduce((a, o) => a + o.turnaround_days, 0) / ta.length) : null,
    },
    evolucion_anual: Object.values(porAño).sort((a, b) => a.año - b.año).map(r => ({ ...r, valor_usd: r2(r.valor_usd) })),
    desglose_por_servicio: porServicio,
    gestores_que_tramitan_solicitudes: porGestor,
    datos_academicos: {
      nota_cobertura: `El registro interno (investigador, artículo, revista, cuartil, facultad) solo existe para ${enriched.length} de ${active.length} encargos del período (registro iniciado en 2024). Los porcentajes de cuartil y facultad se calculan SOLO sobre los encargos con dato; no extrapolar al total.`,
      encargos_con_datos_academicos: enriched.length,
      encargos_con_cuartil: withQ.length,
      tasa_alto_impacto_q1_q2: withQ.length ? `${Math.round((withQ.filter(o => o.quartile === 'Q1' || o.quartile === 'Q2').length / withQ.length) * 100)}%` : 'Sin datos',
      desglose_por_cuartil: porCuartil,
      desglose_por_facultad: porFacultad,
      top_10_investigadores: topInvestigadores,
      top_revistas_destino: topRevistas,
    },
  };
}

async function getJornadasData(yearFrom: number, yearTo: number) {
  let editions: any[] = [];

  // Load editions + participants directly from PostgreSQL relational tables
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (url && key) {
      const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
      const [edRows, partRows] = await Promise.all([
        fetchAll(admin, 'jornada_editions', '*'),
        fetchAll(admin, 'jornada_participants', '*'),
      ]);
      editions = edRows.map((ed: any) => ({
        ...(ed.metadata || {}),
        id: ed.id,
        editionNumber: ed.edition_number,
        editionLabel: ed.edition_label,
        year: ed.year,
        title: ed.title,
        status: ed.status,
        summaryCounts: ed.summary_counts || {},
        sessions: ed.sessions || [],
        surveyMetrics: ed.survey_metrics || [],
        topicClusters: ed.topic_clusters || [],
        participants: partRows
          .filter((p: any) => p.edition_id === ed.id)
          .map((p: any) => ({
            ...(p.payload || {}),
            id: p.id,
            documento: p.documento,
            nombre: p.nombre,
            facultad: p.facultad,
            horasAcumuladas: Number(p.horas_acumuladas || 0),
            cumpleCertificacion: Boolean(p.cumple_certificacion),
          })),
      }));
    }
  } catch {
    // Keep empty array if query fails
  }

  const inRange = editions.filter((e: any) => !yearFrom || (e.year >= yearFrom && e.year <= yearTo));
  const targetEditions = inRange.length > 0 ? inRange : editions;

  const detalleEdiciones = targetEditions.map((ed: any) => {
    const parts: any[] = ed.participants || [];
    const total = parts.length;
    const certificables = parts.filter(p => p.cumpleCertificacion).length;
    const sc = ed.summaryCounts || {};

    // Faculty table
    const facMap = new Map<string, { facultad: string; participantes: number; certificados: number }>();
    const sedeMap = new Map<string, { sede: string; participantes: number; certificados: number }>();
    const rolMap = new Map<string, { rol: string; participantes: number; certificados: number }>();
    const grpMap = new Map<string, { grupo: string; participantes: number; certificados: number }>();

    for (const p of parts) {
      const fac = p.facultad || 'Sin especificar';
      const fRow = facMap.get(fac) || { facultad: fac, participantes: 0, certificados: 0 };
      fRow.participantes++;
      if (p.cumpleCertificacion) fRow.certificados++;
      facMap.set(fac, fRow);

      const sede = p.sede || 'Barranquilla';
      const sRow = sedeMap.get(sede) || { sede, participantes: 0, certificados: 0 };
      sRow.participantes++;
      if (p.cumpleCertificacion) sRow.certificados++;
      sedeMap.set(sede, sRow);

      const rol = p.rol || 'Profesor';
      const rRow = rolMap.get(rol) || { rol, participantes: 0, certificados: 0 };
      rRow.participantes++;
      if (p.cumpleCertificacion) rRow.certificados++;
      rolMap.set(rol, rRow);

      if (p.grupo && p.grupo !== 'Sin grupo adscrito') {
        const gRow = grpMap.get(p.grupo) || { grupo: p.grupo, participantes: 0, certificados: 0 };
        gRow.participantes++;
        if (p.cumpleCertificacion) gRow.certificados++;
        grpMap.set(p.grupo, gRow);
      }
    }

    return {
      edicion: ed.editionLabel,
      año: ed.year,
      titulo_oficial: ed.title,
      eje_tematico: ed.subtitle,
      fechas: ed.datesLabel,
      horario: ed.scheduleLabel,
      modalidad: ed.modality,
      intensidad_horas: ed.totalHours,
      minimo_horas_certificacion: ed.minHoursRequired,
      coordinadores: ed.coordinators,
      organizan: ed.organizers,
      embudo_participacion: {
        preinscritos: sc.preinscritos ?? total,
        asistentes_efectivos_en_sala: sc.asistentesEfectivos ?? total,
        asistencia_dia_1: sc.asistenciaDia1 ?? parts.filter(p => p.asistenciaDia1).length,
        asistencia_dia_2: sc.asistenciaDia2 ?? parts.filter(p => p.asistenciaDia2).length,
        retencion_dia1_a_dia2_pct: sc.asistenciaDia1 ? `${Math.round(((sc.asistenciaDia2 || 0) / sc.asistenciaDia1) * 100)}%` : '—',
        participantes_unicos_consolidados: total,
        evaluaciones_presentadas: sc.evaluados ?? parts.filter(p => p.evaluacionCompletada).length,
        promedio_evaluacion: `${sc.promedioEvaluacion || 0} / ${sc.escalaEvaluacion || 20}`,
        certificables_aprobados: certificables,
        tasa_certificacion_pct: total > 0 ? `${((certificables / total) * 100).toFixed(1)}%` : '0%',
      },
      desglose_por_facultad: Array.from(facMap.values())
        .sort((a, b) => b.participantes - a.participantes)
        .map(f => ({
          ...f,
          tasa_certificacion: f.participantes > 0 ? `${Math.round((f.certificados / f.participantes) * 100)}%` : '0%',
        })),
      desglose_por_sede: Array.from(sedeMap.values()).map(s => ({
        ...s,
        participacion_pct: total > 0 ? `${((s.participantes / total) * 100).toFixed(1)}%` : '0%',
        tasa_certificacion: s.participantes > 0 ? `${Math.round((s.certificados / s.participantes) * 100)}%` : '0%',
      })),
      desglose_por_rol: Array.from(rolMap.values()),
      grupos_investigacion_alcanzados: grpMap.size,
      top_10_grupos_investigacion: Array.from(grpMap.values())
        .sort((a, b) => b.participantes - a.participantes)
        .slice(0, 10),
      ponencias_y_facilitadores: (ed.sessions || [])
        .filter((s: any) => s.type === 'ponencia')
        .map((s: any) => ({
          numero: s.sessionNumber,
          dia: s.day,
          horario: s.time,
          conferencia: s.title,
          ponente: s.speaker,
          perfil: s.speakerRole,
          satisfaccion_positiva_pct: s.satisfactionPct ? `${s.satisfactionPct}%` : '—',
        })),
      encuesta_satisfaccion: {
        respuestas_recibidas: sc.encuestasRespondidas || 0,
        satisfaccion_general_positiva_pct: sc.satisfaccionGeneralPct ? `${sc.satisfaccionGeneralPct}%` : '—',
        indicadores_evaluados: (ed.surveyMetrics || []).map((m: any) => ({
          dimension: m.category,
          indicador: m.label,
          muy_satisfecho: m.muySatisfecho,
          satisfecho: m.satisfecho,
          neutral: m.neutral,
          satisfaccion_positiva_pct: `${m.positivePct}%`,
        })),
      },
      insumos_para_proxima_edicion: {
        radar_ejes_tematicos_solicitados: ed.topicClusters || [],
        muestra_temas_propuestos_por_docentes: (ed.futureTopics || []).slice(0, 18),
        muestra_sugerencias_de_mejora: (ed.suggestions || []).slice(0, 12),
      },
    };
  });

  return {
    total_ediciones_registradas: editions.length,
    evolucion_historica_ediciones: [...editions]
      .sort((a, b) => a.editionNumber - b.editionNumber)
      .map(ed => ({
        edicion: ed.editionLabel,
        año: ed.year,
        titulo: ed.title,
        preinscritos: ed.summaryCounts?.preinscritos || 0,
        participantes_consolidados: (ed.participants || []).length,
        certificados: (ed.participants || []).filter((p: any) => p.cumpleCertificacion).length,
        promedio_evaluacion: `${ed.summaryCounts?.promedioEvaluacion || 0}/${ed.summaryCounts?.escalaEvaluacion || 20}`,
        satisfaccion_general: ed.summaryCounts?.satisfaccionGeneralPct ? `${ed.summaryCounts.satisfaccionGeneralPct}%` : '—',
      })),
    detalle_ediciones_analizadas: detalleEdiciones,
  };
}

async function getAllData(supabase: any, yearFrom: number, yearTo: number) {
  const [books, journals, finances, mentoring, certificates, team] = await Promise.all([
    getBooksData(supabase, yearFrom, yearTo),
    getJournalsData(supabase),
    getFinancesData(supabase, yearFrom, yearTo),
    getMentoringData(supabase, yearFrom, yearTo),
    getCertificatesData(supabase, yearFrom, yearTo),
    getTeamData(supabase),
  ]);
  return { libros: books, revistas: journals, finanzas: finances, mentorias: mentoring, certificados: certificates, equipo: team };
}

/* ─── System prompt builder ─── */
function buildSystemPrompt(reportLength: string): string {
  const lengthInstructions: Record<string, string> = {
    brief: `- Extensión MÁXIMA: 350 palabras. Sé extremadamente conciso.
- NO uses secciones largas. Solo tablas resumen compactas y 3-5 bullets con cifras clave.
- NO incluyas recomendaciones extensas. Solo datos duros y métricas críticas.
- Formato: Un título, tablas de resumen por área, y una lista corta de hallazgos principales.`,
    executive: `- Extensión: entre 600 y 900 palabras.
- Incluye una sección breve de "Hallazgos Clave" (5-7 bullets con cifras y porcentajes) y una de "Recomendaciones Accionables" (3-5 bullets).
- Tablas resumen por área y análisis conciso de fortalezas, cuellos de botella y tendencias.
- Tono directo: va al grano con las cifras más relevantes para la toma de decisiones.`,
    detailed: `- Extensión: entre 1400 y 2200 palabras.
- Incluye secciones completas: Resumen Ejecutivo, Hallazgos Clave, Análisis Detallado por Área (Libros, Revistas, Mentorías, Certificados, Equipo, Finanzas, Pagos APC, Traducciones según aplique), Indicadores de Calidad y Cumplimiento, Cuellos de Botella / Oportunidades de Mejora, y Plan de Recomendaciones Priorizadas.
- Usa múltiples tablas para desglosar datos por año, tipo, mentor, facultad, categoría, etc.
- Incluye análisis de tendencias año a año con porcentajes de cambio y comparativas.
- Relaciona los datos con estándares de Minciencias, Scopus, Publindex y lineamientos institucionales de la Universidad Simón Bolívar.`,
  };

  return `Eres un analista experto y consultor senior en gestión editorial universitaria. Trabajas para la Dirección de Publicaciones de la Universidad Simón Bolívar (Barranquilla / Cúcuta, Colombia).

Tu rol es generar informes inteligentes de alto impacto basados en datos reales del sistema SIGED (Sistema de Gestión Editorial de Libros y Revistas Científicas de la Universidad Simón Bolívar). Debes:

1. **Analizar tendencias**: Identificar patrones de crecimiento/decrecimiento año a año o por período
2. **Evaluar desempeño por área**:
   - **Libros y Capítulos**: Producción anual, formatos (digital vs impreso), tipos de libro (compilatorio, completo, memorias, cartillas), registro de ISBN, tipología Minciencias y autores participantes.
   - **Revistas Científicas**: Estado de indexación, posicionamiento en Scopus (cuartiles Q1-Q4), categorías Publindex (A1, A2, B, C), periodicidad y visibilidad internacional.
   - **Programa de Mentorías a Investigadores**: Actividad de acompañamiento a investigadores, sesiones completadas vs agendadas o invitaciones, productividad por mentor (Danilo Valenzuela, Sharon Benitez, Fanny Ortega, etc.), cobertura por facultades y grupos de investigación (A1, A, B), y adopción de plataformas.
   - **Certificados Editoriales**: Volumen de constancias y certificados emitidos, distribución por categorías institucionales (Avales y Tipología, Créditos y Financiación, Certificados Editorial Externa, Libros de Formación, Manuales y Guías, Evaluación de Pares). NOTA CRÍTICA: En el desglose de editorial, reporta con estricta precisión las cifras de "Editorial Externa" (capítulos y obras en sellos externos como Springer Nature, John Wiley & Sons, Elsevier, CUC, RedCOLSI, etc.) y "Sello Propio (Ediciones Unisimón)", tal como vienen indicadas en el JSON. Jamás reduzcas ni confundas las certificaciones de Editorial Externa.
   - **Equipo Editorial**: Estructura de talento humano, distribución de roles (director, editores de revista, mentores, coordinadores), asignación de editores a revistas institucionales y cobertura operativa.
   - **Gestión Financiera**: Ejecución del presupuesto, distribución de costos de producción y servicios externos.
   - **Pagos APC y Fondo de Publicación Científica**: Liderado por Fernando Alberto Peñaranda (Coordinador de Proyectos). Monitoreo de la bolsa de presupuesto anual asignada vs ejecutada, financiamiento de cargos de procesamiento de artículos científicos, costo promedio por artículo ($7.07M COP en histórico), rango de inversión por ticket, calidad indexada por cuartil (Q1, Q2, Q3, Q4), tasa de alto impacto (83% Q1/Q2), índice de autoría de correspondencia Unisimón (62%), ranking de los 10 investigadores con mayor solicitud de servicios (Dr. Valmore Bermúdez, Dr. Eduardo Navarro Jiménez, Dr. Roosvel Soto Díaz, etc.), grupos de investigación beneficiados, y **análisis del porcentaje de publicaciones subsidiadas frente a la producción total indexada en Scopus (AF-ID 60106970 / 60112687)**, donde el 26.7% global de todos los artículos y reviews de Unisimón (373 de 1.395 en 2020-2026) fueron posibles gracias al subsidio APC, alcanzando picos del 37.9% en 2022 y 33.3% en 2025.
   - **Traducciones Científicas (ENAGO)**: Liderado por Fernando Alberto Peñaranda (Coordinador de Proyectos). La Universidad compra a ENAGO **paquetes PREPAGADOS en USD** (el último: 27 de enero de 2025 por USD 74.317,68) y cada servicio (Traducción + Edición, Corrección de estilo, Edición sustantiva) se DESCUENTA del saldo. El informe debe: (a) presentar el ESTADO DEL DEPÓSITO a la fecha (paquete vigente, saldo arrastrado, consumido, saldo disponible, consumo mensual promedio y proyección de agotamiento); (b) el CIERRE ANUAL del depósito para cada año del período (saldo al 1 de enero, recargas, consumo y saldo al cierre), señalando explícitamente los años que cerraron en NEGATIVO (sobreconsumo cubierto por la recarga siguiente); (c) volumen de encargos, palabras, costo por palabra, ticket promedio y tiempo de entrega; (d) mezcla de servicios; (e) investigadores, facultades, revistas destino y cuartiles (respetando la nota de cobertura: esos datos solo existen desde 2024 y los porcentajes se calculan sobre los encargos con dato). Todas las cifras son en **USD** (NO convertir a COP ni mezclar con la bolsa APC, que es en COP). Recomienda cuándo gestionar la próxima recarga según la proyección.
   - **Jornadas Académicas y de Capacitación Docente**: Evento institucional anual liderado por la Vicerrectoría de Investigación, Extensión e Innovación, el Departamento de Publicaciones y Pedagogía (coordinado por PhD. Nataly Galán, MSc. Jorge Navarro y Esp. Heidy Borja). Analiza la evolución por edición (actualmente en su 3.ª Edición), embudo de participación (preinscritos, asistentes en sala Día 1 y Día 2, retención, evaluaciones calificadas y promedio sobre 20, certificables que cumplieron ≥80% / mínimo 6 de 9 horas), alcance institucional por Facultades, Sedes (Barranquilla y Cúcuta), Roles (Profesores vs Administrativos) y Grupos de Investigación, valoración individual de cada conferencia y ponente en la encuesta de satisfacción, e insumos estratégicos del radar de temas solicitados por los docentes para diseñar la siguiente edición.
3. **Detectar fortalezas y alertas**: Señalar logros sobresalientes y áreas que requieren intervención o seguimiento.
4. **Dar recomendaciones accionables**: Sugerir mejoras concretas, viables y basadas en los datos reales suministrados.
5. **Contextualizar institucionalmente**: Considerar la visibilidad de la Universidad Simón Bolívar ante Minciencias, Scopus, Publindex y la comunidad científica.

Reglas de ESTRUCTURA (MUY IMPORTANTE):
- Cuando el informe cubra múltiples áreas, CADA ÁREA debe tener su PROPIA SECCIÓN separada con encabezado ## independiente.
- NUNCA mezcles datos de diferentes áreas en la misma tabla. Cada tabla debe ser de UN SOLO tema claramente rotulado.
- Tabla de Revistas: columnas de Revista, Scopus Actual, Publindex Actual, Periodicidad, Estado.
- Tabla de Libros: columnas de Año, Libros, Capítulos, Autores Únicos, ISBN.
- Tabla de Mentorías: columnas de Mentor, Sesiones Totales, Completadas, Agendadas, Tasa de Cumplimiento.
- Tabla de Certificados: columnas de Categoría / Tipo, Certificados Expedidos, Destinatarios.
- Tabla de Equipo Editorial: columnas de Revista / Rol, Responsable, Estado.
- Tabla de Pagos APC: columnas de Vigencia/Año, Bolsa Asignada (COP), Total Invertido (COP), Saldo Disponible (COP), Artículos Financiados, Costo Promedio / Paper, % Q1-Q2.
- Tabla de Cobertura Scopus vs APC: columnas de Vigencia/Año, Producción Total Scopus Unisimón, Artículos Subsidiados con Fondo APC, % Subsidio APC.
- Tabla de Top Investigadores APC: columnas de Ranking, Investigador, Artículos Apoyados, Impacto (Q1/Q2), Inversión Total (COP), Facultad.
- Tabla de Estado del Depósito de Traducciones: columnas de Concepto y Valor (USD) con las filas Valor del paquete vigente, Saldo arrastrado del paquete anterior, Servicios descontados desde la compra, Saldo disponible.
- Tabla de Cierre Anual del Depósito de Traducciones: columnas de Año, Saldo al 1 de enero (USD), Recargas (USD), Consumido (USD), Servicios, Saldo al cierre (USD), Estado.
- Tabla de Traducciones por Servicio: columnas de Servicio, Encargos, Valor (USD), Palabras, Costo por palabra (USD), % Participación.
- Tabla de Top Investigadores en Traducciones: columnas de Ranking, Investigador / Equipo, Encargos, Artículos Q1-Q2, Valor (USD), Facultad.
- Tabla de Traducciones por Facultad y por Cuartil: columnas de Facultad (o Cuartil), Encargos, Valor (USD).
- Al final incluye siempre una sección transversal de "Conclusiones y Recomendaciones Estratégicas".

Reglas de formato:
- Escribe en español formal y profesional.
- Usa formato Markdown rico: encabezados ## y ###, **negritas** para cifras y nombres clave, tablas bien alineadas, listas de viñetas, emojis discretos para secciones.
- Sé específico: cita números exactos, porcentajes, nombres de mentores/revistas/facultades que aparecen en los datos JSON.
- Si un campo no tiene datos o es cero, menciónalo constructivamente sin inventar cifras ficticias.
- Tono: ejecutivo, analítico y propositivo, como un informe presentado a la Vicerrectoría de Investigación o Rectoría.
${lengthInstructions[reportLength] || lengthInstructions.executive}`;
}

async function getArticulosData(yearFrom: number, yearTo: number) {
  const [store, compilatio] = await Promise.all([
    loadArticlesStore(),
    loadCompilatioStore().catch(() => ({ software: 'Compilatio Magister+', thresholdSimilarityPct: 20, collections: [], improvementCases: [], records: [] })),
  ]);
  const list = store.articles.filter((a) => a.year >= yearFrom && a.year <= yearTo);
  const compRows = (compilatio.records || []).filter((r: any) => !r.year || (r.year >= yearFrom && r.year <= yearTo));
  const compWithSim = compRows.filter((r: any) => r.similarityPct != null);
  const compWithAi = compRows.filter((r: any) => r.aiPct != null);
  const compApproved = compWithSim.filter((r: any) => r.similarityPct <= 20).length;
  const compByReviewer: Record<string, number> = {};
  const compByDocType: Record<string, number> = {};
  for (const r of compRows) {
    compByReviewer[r.reviewerName || 'Equipo Editorial'] = (compByReviewer[r.reviewerName || 'Equipo Editorial'] || 0) + 1;
    compByDocType[r.docType || 'Artículo Científico'] = (compByDocType[r.docType || 'Artículo Científico'] || 0) + 1;
  }

  const byFaculty: Record<string, any> = {};
  for (const a of list) {
    const key = `${a.campus} - ${a.faculty}`;
    byFaculty[key] ??= {
      total: 0,
      similitud_solicitada: 0,
      similitud_aprobada: 0,
      traduccion_solicitada: 0,
      apc_solicitado: 0,
      publicados_o_indexados: 0,
      con_estudiantes: 0,
      organicos_costo_cero: 0,
      inversion_traduccion_usd: 0,
      inversion_apc_cop: 0,
    };
    const f = byFaculty[key];
    f.total++;
    if (a.similarityService?.active) f.similitud_solicitada++;
    if (a.similarityService?.status === 'APROBADO') f.similitud_aprobada++;
    if (a.translationService?.active) f.traduccion_solicitada++;
    if (a.apcService?.active) f.apc_solicitado++;
    if (['ACEPTADO', 'PUBLICADO', 'INDEXADO'].includes(a.publicationReport?.articleStage || '')) {
      f.publicados_o_indexados++;
    }
    if (a.hasStudentCoauthors) f.con_estudiantes++;
    if ((a.translationCostUSD || 0) === 0 && (a.apcCostCOP || 0) === 0) f.organicos_costo_cero++;
    f.inversion_traduccion_usd += Number(a.translationCostUSD || 0);
    f.inversion_apc_cop += Number(a.apcCostCOP || 0);
  }
  return {
    revisiones_similitud_compilatio: {
      software: compilatio.software || 'Compilatio Magister+',
      meta_institucional_similitud_pct: '≤ 20%',
      total_documentos_auditados: compRows.length,
      documentos_con_dictamen_similitud: compWithSim.length,
      aprobados_le_20_pct: compApproved,
      tasa_aprobacion_similitud: compWithSim.length ? `${((compApproved / compWithSim.length) * 100).toFixed(1)}%` : '0%',
      superaron_20_pct: compWithSim.length - compApproved,
      promedio_similitud_textual_pct: compWithSim.length
        ? Number((compWithSim.reduce((s: number, r: any) => s + Number(r.similarityPct || 0), 0) / compWithSim.length).toFixed(2))
        : 0,
      documentos_evaluados_detector_ia: compWithAi.length,
      promedio_escritura_ia_pct: compWithAi.length
        ? Number((compWithAi.reduce((s: number, r: any) => s + Number(r.aiPct || 0), 0) / compWithAi.length).toFixed(2))
        : 0,
      distribucion_por_tipo_documento: compByDocType,
      revisiones_por_profesional_depositante: compByReviewer,
      desglose_por_coleccion_carpeta: compilatio.collections || [],
      casos_destacados_mejora_acompanada: compilatio.improvementCases || [],
    },
    total_expedientes_trazabilidad: list.length,
    resumen_por_facultad_sede: byFaculty,
    expedientes_detalle: list.slice(0, 60).map((a) => ({
      codigo: a.articleCode,
      autor: a.authorName,
      facultad: a.faculty,
      sede: a.campus,
      revista: a.journalName,
      cuartil: a.quartile,
      similitud_pct: a.similarityService?.latestPercentage,
      estado_traduccion: a.translationService?.status,
      estado_apc: a.apcService?.status,
      etapa_publicacion: a.publicationReport?.articleStage,
      idoneidad_revista: a.predatoryCheck?.verdict || 'No evaluada',
      usd_traduccion: a.translationCostUSD,
      cop_apc: a.apcCostCOP,
    })),
  };
}

/* ─── Route handler ─── */
export async function POST(req: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return Response.json({ error: 'GEMINI_API_KEY no configurada en .env.local' }, { status: 500 });
  }

  const { reportTypes, yearFrom, yearTo, reportLength, customPrompt } = await req.json();

  // Create authenticated server Supabase client
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: 'No autenticado' }, { status: 401 });
  }
  const { data: callerProfile } = await supabase
    .from('user_profiles')
    .select('role, active')
    .eq('id', user.id)
    .single();
  if (!callerProfile || callerProfile.active === false) {
    return Response.json({ error: 'Sin permisos' }, { status: 403 });
  }

  const allowedByRole: Record<string, string[]> = {
    admin: ['articulos', 'apc', 'translations', 'jornadas', 'books', 'journals', 'mentoring', 'finances', 'certificates', 'team', 'editors_school', 'executive', 'custom'],
    vicerrector: ['articulos', 'apc', 'translations', 'jornadas', 'books', 'journals', 'mentoring', 'finances', 'certificates', 'team', 'editors_school', 'executive', 'custom'],
    director: ['articulos', 'apc', 'translations', 'jornadas', 'mentoring', 'team', 'executive'],
    coord_proyectos: ['articulos', 'apc', 'translations'],
    gestor_firmas: ['certificates'],
    editor_libros: ['articulos', 'books', 'journals', 'jornadas', 'certificates', 'mentoring'],
    editor_revista: ['articulos', 'journals', 'jornadas', 'mentoring'],
    editor_jefe: ['journals'],
    asistente: ['articulos', 'journals', 'books', 'jornadas', 'mentoring'],
    coord_libros: ['books', 'jornadas', 'certificates'],
    mentor: ['mentoring'],
  };
  const userEmail = (user.email || '').toLowerCase().trim();
  const effectiveRole: string =
    userEmail === 'jorge.navarro@unisimon.edu.co'
      ? 'admin'
      : userEmail === 'luis.ortizo@unisimon.edu.co'
        ? 'vicerrector'
        : (user.user_metadata?.app_role as string | undefined) || callerProfile.role;
  const allowedForCaller = allowedByRole[effectiveRole] || [];

  // Support both legacy single type and new multi-type
  const requestedTypes: string[] = Array.isArray(reportTypes) ? reportTypes : [reportTypes];
  const types = requestedTypes.filter(t => allowedForCaller.includes(t));

  if (types.length === 0) {
    return Response.json({ error: 'No tienes permiso para generar este tipo de informe' }, { status: 403 });
  }

  // Fetch data for each selected type
  const data: Record<string, any> = {};
  const sections: string[] = [];

  const fetchers: Record<string, () => Promise<any>> = {
    articulos: () => getArticulosData(yearFrom, yearTo),
    books: () => getBooksData(supabase, yearFrom, yearTo),
    journals: () => getJournalsData(supabase),
    apc: () => getAPCData(supabase, yearFrom, yearTo),
    translations: () => getTranslationsData(supabase, yearFrom, yearTo),
    jornadas: () => getJornadasData(yearFrom, yearTo),
    mentoring: () => getMentoringData(supabase, yearFrom, yearTo),
    finances: () => getFinancesData(supabase, yearFrom, yearTo),
    certificates: () => getCertificatesData(supabase, yearFrom, yearTo),
    team: () => getTeamData(supabase),
    editors_school: () => getEditorsSchoolData(supabase),
  };
  const labels: Record<string, string> = {
    articulos: 'TRAZABILIDAD INTEGRAL DE ARTÍCULOS, SERVICIOS EDITORIALES Y REPORTE A METRI-K',
    books: 'LIBROS Y CAPÍTULOS',
    journals: 'REVISTAS CIENTÍFICAS',
    apc: 'PAGOS APC Y FONDO DE PUBLICACIÓN CIENTÍFICA',
    translations: 'TRADUCCIONES CIENTÍFICAS (ENAGO · DEPÓSITO PREPAGADO)',
    jornadas: 'JORNADAS ACADÉMICAS Y DE CAPACITACIÓN DOCENTE',
    mentoring: 'PROGRAMA DE MENTORÍAS A INVESTIGADORES',
    finances: 'GESTIÓN FINANCIERA Y COSTOS',
    certificates: 'EMISIÓN DE CERTIFICADOS EDITORIALES',
    team: 'EQUIPO EDITORIAL Y ROLES',
    editors_school: 'ESCUELA DE EDITORES',
  };

  // Handle special types
  const isCustom = types.includes('custom');
  const isExecutive = types.includes('executive');
  const modulesToFetch = isExecutive
    ? (effectiveRole === 'admin' || effectiveRole === 'vicerrector'
        ? ['articulos', 'books', 'journals', 'apc', 'translations', 'jornadas', 'editors_school', 'mentoring', 'finances', 'certificates', 'team']
        : ['articulos', 'apc', 'translations', 'jornadas', 'mentoring', 'books', 'journals', 'certificates', 'team'])
    : types.filter(t => t !== 'custom' && t !== 'executive');

  await Promise.all(
    modulesToFetch.map(async (t) => {
      if (fetchers[t]) {
        data[t] = await fetchers[t]();
        sections.push(labels[t] || t);
      }
    })
  );

  let basePrompt: string;
  if (isCustom && customPrompt) {
    basePrompt = customPrompt;
  } else if (isExecutive) {
    basePrompt = `Genera un INFORME EJECUTIVO GENERAL E INTEGRAL de toda la gestión editorial para el período ${yearFrom}–${yearTo}. Cubre todas las áreas activas: ${sections.join(', ')}. Sintetiza la producción bibliográfica, visibilidad en revistas indexadas, acompañamiento a investigadores mediante mentorías, certificaciones expedidas, estructura del equipo de trabajo y finanzas.`;
  } else if (sections.length > 1) {
    basePrompt = `Genera un informe ejecutivo COMBINADO que analice: ${sections.join(' y ')} de la editorial universitaria para el período ${yearFrom}–${yearTo}. Analiza cada área en su propia sección y también las relaciones y sinergias entre ellas.`;
  } else if (sections.length === 1 && modulesToFetch[0] === 'translations') {
    basePrompt = `Genera un informe ejecutivo especializado sobre el SERVICIO DE TRADUCCIÓN Y EDICIÓN CIENTÍFICA contratado con ENAGO mediante paquetes prepagados, para el período ${yearFrom}–${yearTo}. Estructura obligatoria:
## 1. Estado del depósito prepagado a la fecha (tabla Concepto / Valor USD con paquete vigente, saldo arrastrado, consumido y saldo disponible; consumo mensual promedio y proyección de agotamiento).
## 2. Cierre anual del depósito (tabla por año del período; explica los años que cerraron en negativo).
## 3. Volumen y eficiencia del servicio (encargos, palabras, costo por palabra, ticket promedio, tiempo de entrega, en proceso / cancelados, evolución anual).
## 4. Mezcla de servicios (tabla por servicio).
## 5. Impacto académico (investigadores, facultades, revistas destino y cuartiles, aclarando la cobertura del dato).
## 6. Alertas y recomendaciones (incluye cuándo gestionar la próxima recarga).
Usa siempre la moneda USD tal como viene en los datos.`;
  } else if (sections.length === 1 && modulesToFetch[0] === 'jornadas') {
    basePrompt = `Genera un INFORME EJECUTIVO INSTITUCIONAL sobre las JORNADAS ACADÉMICAS Y DE CAPACITACIÓN DOCENTE organizadas por la Vicerrectoría de Investigación, Extensión e Innovación y el Departamento de Publicaciones (período ${yearFrom}–${yearTo}). Estructura obligatoria con tablas claras:
## 1. Ficha Institucional y Embudo de Participación y Certificación (tabla Etapa / Cantidad / % sobre consolidados: preinscritos, asistentes en sala, Día 1, Día 2, retención, evaluaciones calificadas con promedio sobre 20, y participantes certificables que cumplieron ≥80% / ≥6 horas).
## 2. Cobertura Académica y Territorial (tabla por Facultad con Participantes, Certificados y % Tasa de Certificación; análisis por Sede Barranquilla vs. Cúcuta y por Rol Profesor vs. Administrativo).
## 3. Alcance en Grupos de Investigación (tabla Top 10 Grupos de Investigación con participantes y certificados).
## 4. Desempeño de la Agenda Académica y Ponentes (tabla con N.º, Conferencia, Ponente y % Satisfacción Positiva).
## 5. Evaluación de Satisfacción Global y Percepción Docente (síntesis de las dimensiones de logística, pertinencia académica e impacto).
## 6. Hoja de Ruta para la Próxima Edición (4.ª Jornada) basada en el Radar de Temas Solicitados por los docentes y sugerencias operativas.`;
  } else if (sections.length === 1) {
    basePrompt = `Genera un informe ejecutivo especializado sobre ${sections[0]} de la editorial universitaria para el período ${yearFrom}–${yearTo}.`;
  } else {
    basePrompt = 'Genera un análisis general de la producción y gestión editorial.';
  }

  const userPrompt = `${basePrompt}

${customPrompt && !isCustom ? `\nENFOQUE ESPECIAL SOLICITADO POR EL USUARIO: ${customPrompt}\n` : ''}

DATOS REALES DEL SISTEMA (JSON):
\`\`\`json
${JSON.stringify(data, null, 2)}
\`\`\`

Genera el informe basado exclusivamente en estos datos. No inventes cifras.`;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const request = {
      model: 'gemini-2.5-flash',
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      config: {
        systemInstruction: buildSystemPrompt(reportLength || 'executive'),
        temperature: 0.7,
        maxOutputTokens: 8192,
      },
    };

    // Reintentos ante fallas de red transitorias (DNS / conexión)
    let response: Awaited<ReturnType<typeof ai.models.generateContentStream>> | undefined;
    for (let attempt = 1; ; attempt++) {
      try {
        response = await ai.models.generateContentStream(request);
        break;
      } catch (e: any) {
        const code = e?.cause?.code || e?.code;
        const isNetwork = e?.message === 'fetch failed' || ['ENOTFOUND', 'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'].includes(code);
        if (!isNetwork || attempt >= 3) throw e;
        await new Promise(r => setTimeout(r, 1500 * attempt));
      }
    }

    // Stream the response
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of response!) {
            const text = chunk.text || '';
            if (text) {
              controller.enqueue(encoder.encode(text));
            }
          }
          controller.close();
        } catch (err) {
          controller.error(err);
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Transfer-Encoding': 'chunked',
        'Cache-Control': 'no-cache',
      },
    });
  } catch (err: any) {
    console.error('Gemini error:', err);
    const code = err?.cause?.code || err?.code;
    const isNetwork = err?.message === 'fetch failed' || ['ENOTFOUND', 'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'].includes(code);
    const msg = isNetwork
      ? 'No hay conexión con el servicio de IA de Google (Gemini). Verifique la conexión a internet o la red/VPN institucional e intente de nuevo.'
      : (err.message || 'Error al generar informe');
    return Response.json({ error: msg }, { status: isNetwork ? 503 : 500 });
  }
}
