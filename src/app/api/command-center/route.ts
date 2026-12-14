import { NextRequest, NextResponse } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import {
  getLiveScopusBenchmark,
  loadApcCloudStore,
  loadTranslationsCloudStore,
  loadCompilatioStore,
  loadFinancesDatawaveStore,
} from '@/lib/liveDataEngine';
import { loadArticlesStore } from '@/lib/articlesCloudStore';
import { computeSlaAnalytics, type SlaPolicyRow } from '@/lib/slaAndEvaluationEngine';
import { fetchAllPgRows } from '@/lib/docentesRelationalEngine';
import { getOrComputeServerCache } from '@/lib/fastModuleCache';
import { roleHasModuleAccess } from '@/lib/roleAccessMatrix';

const MODULE_NAV_ENTRIES: Array<{ module: string; title: string; subtitle: string; href: string; keywords: string }> = [
  { module: 'mi-panel', title: 'Mi Panel 360°', subtitle: 'Producción científica e indicadores personalizados', href: '/mi-panel', keywords: 'mi panel 360 perfil produccion' },
  { module: 'dashboard', title: 'Dashboard Institucional', subtitle: 'Centro de comando ejecutivo del Departamento de Publicaciones', href: '/', keywords: 'dashboard inicio resumen kpis' },
  { module: 'planner', title: 'Planificador Editorial', subtitle: 'Tablero operativo de tareas y entregas', href: '/planner', keywords: 'planificador tareas kanban agenda' },
  { module: 'articulos', title: 'Expedientes de Artículos', subtitle: 'Trazabilidad de manuscritos, cotizaciones INQ/UNISIL y apoyos APC', href: '/articulos', keywords: 'expedientes articulos manuscritos trazabilidad' },
  { module: 'similitud', title: 'Similitud Compilatio', subtitle: 'Revisiones antiplagio e integridad académica (≤20%)', href: '/similitud', keywords: 'similitud compilatio antiplagio ithenticate' },
  { module: 'traducciones', title: 'Traducciones ENAGO', subtitle: 'Paquete prepagado, cotizaciones INQ y órdenes UNISIL', href: '/traducciones', keywords: 'traducciones enago inq unisil ingles' },
  { module: 'apc', title: 'Pagos APC', subtitle: 'Financiación de artículos aceptados y control presupuestal', href: '/apc', keywords: 'pagos apc facturas revistas desembolsos' },
  { module: 'scopus', title: 'Producción Scopus', subtitle: 'Catálogo institucional AF-ID y métricas bibliométricas', href: '/scopus', keywords: 'scopus elsevier catalogo afid citas' },
  { module: 'books', title: 'Libros Sello Editorial', subtitle: 'Catálogo de libros y capítulos Unisimón', href: '/books', keywords: 'libros capitulos isbn bonga sello editorial' },
  { module: 'journals', title: 'Revistas Científicas', subtitle: 'Gestión OJS de revistas institucionales', href: '/journals', keywords: 'revistas ojs issn publindex' },
  { module: 'mentorias', title: 'Mentorías Científicas', subtitle: 'Acompañamiento a investigadores y grupos Scienti', href: '/mentorias', keywords: 'mentorias acompañamiento grupos scienti' },
  { module: 'jornadas', title: 'Jornadas de Capacitación', subtitle: 'Sesiones de formación docente y asistencia', href: '/jornadas', keywords: 'jornadas capacitacion formacion talleres' },
  { module: 'editors-school', title: 'Escuela de Editores', subtitle: 'Semillero y formación editorial', href: '/editors-school', keywords: 'escuela editores pec semillero' },
  { module: 'aprobaciones', title: 'Aprobaciones y VoBo', subtitle: 'Bandeja rápida de visto bueno y firmas', href: '/aprobaciones', keywords: 'aprobaciones vobo firmas direccion' },
  { module: 'certificates', title: 'Gestión de Certificados', subtitle: 'Expedición y control de certificados y avales', href: '/certificates', keywords: 'certificados avales minciencias' },
  { module: 'finances', title: 'Finanzas y Compras DataWave', subtitle: 'Órdenes de compra y conciliación presupuestal', href: '/finances', keywords: 'finanzas datawave compras presupuesto' },
  { module: 'team', title: 'Equipo y Rendimiento', subtitle: 'Indicadores SLA y gestión del equipo editorial', href: '/team', keywords: 'equipo rendimiento sla personal' },
  { module: 'policies', title: 'Políticas y Lineamientos', subtitle: 'Normatividad editorial vigente', href: '/policies', keywords: 'politicas lineamientos reglamentos' },
  { module: 'docentes', title: 'Docentes 360° (Gastos)', subtitle: 'Directorio e inversión histórica por investigador', href: '/docentes', keywords: 'docentes 360 investigadores directorio gastos' },
  { module: 'reports', title: 'Informes', subtitle: 'Generador de informes asistidos por IA y analítica', href: '/reports', keywords: 'informes reportes ia estadisticas' },
  { module: 'settings', title: 'Configuración', subtitle: 'Parámetros generales del sistema', href: '/settings', keywords: 'configuracion ajustes sistema' },
];

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const admin = caller.admin;
    const callerRole = caller.role;
    const callerEmail = caller.email;
    const isSupervisor =
      callerRole === 'admin' || callerRole === 'vicerrector' || callerRole === 'director';
    const isStaff = callerRole !== 'investigador' && callerRole !== 'decano_facultad';

    const canSeeBooks = roleHasModuleAccess(callerRole, 'books', callerEmail);
    const canSeeJournals = roleHasModuleAccess(callerRole, 'journals', callerEmail);
    const canSeeDocentes = roleHasModuleAccess(callerRole, 'docentes', callerEmail);
    const canSeeScopus = roleHasModuleAccess(callerRole, 'scopus', callerEmail);
    const canSeeApc = roleHasModuleAccess(callerRole, 'apc', callerEmail);
    const canSeeTraducciones = roleHasModuleAccess(callerRole, 'traducciones', callerEmail);
    const canSeeArticulos = roleHasModuleAccess(callerRole, 'articulos', callerEmail);
    const canSeeSimilitud = roleHasModuleAccess(callerRole, 'similitud', callerEmail);
    const canSeeCertificates = roleHasModuleAccess(callerRole, 'certificates', callerEmail);
    const canSeeFinances = roleHasModuleAccess(callerRole, 'finances', callerEmail);

    const url = new URL(req.url);
    const qRaw = (url.searchParams.get('q') || '').trim();

    /* ========================================================================
     * MODO A: BUSCADOR UNIVERSAL OMNIBOX (Ctrl + K) — ACOTADO A MÓDULOS CON ACCESO
     * ======================================================================== */
    if (qRaw.length >= 2) {
      const qSafe = qRaw.replace(/[%_]/g, '');
      const qNorm = qSafe
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

      const results: Array<{
        id: string;
        category: string;
        title: string;
        subtitle: string;
        href: string;
        badge?: string;
        module: string;
      }> = [];

      // 1. Coincidencias directas de navegación únicamente sobre módulos permitidos al usuario
      for (const nav of MODULE_NAV_ENTRIES) {
        if (!roleHasModuleAccess(callerRole, nav.module, callerEmail)) continue;
        const hay = `${nav.title} ${nav.subtitle} ${nav.keywords}`
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();
        if (hay.includes(qNorm)) {
          results.push({
            id: `nav_${nav.module}`,
            category: 'Módulo Habilitado',
            title: nav.title,
            subtitle: nav.subtitle,
            href: nav.href,
            badge: 'Ir a Módulo',
            module: nav.module,
          });
        }
      }

      // 2. Consultas en PostgreSQL estrictamente para las tablas de módulos a los que el usuario tiene acceso
      const [booksRes, journalsRes, researchersRes, scopusInstRes, apcRes, transRes, poRes, certsRes, articlesStore, compStore] =
        await Promise.all([
          canSeeBooks
            ? admin
                .from('v_books_catalog')
                .select('id, title, isbn_print, isbn_digital, year_published, purchase_order_number')
                .or(
                  canSeeFinances
                    ? `title.ilike.%${qSafe}%,isbn_print.ilike.%${qSafe}%,isbn_digital.ilike.%${qSafe}%,purchase_order_number.ilike.%${qSafe}%`
                    : `title.ilike.%${qSafe}%,isbn_print.ilike.%${qSafe}%,isbn_digital.ilike.%${qSafe}%`
                )
                .limit(5)
            : Promise.resolve({ data: [] }),
          canSeeJournals
            ? (() => {
                let jq = admin
                  .from('journals')
                  .select('id, name, issn_online, h_index')
                  .or(`name.ilike.%${qSafe}%,issn_online.ilike.%${qSafe}%`);
                if (callerRole === 'editor_jefe' && caller.journalId) {
                  jq = jq.eq('id', caller.journalId);
                }
                return jq.limit(4);
              })()
            : Promise.resolve({ data: [] }),
          canSeeDocentes
            ? admin
                .from('researchers')
                .select('id, doc_id, name, faculty')
                .or(`name.ilike.%${qSafe}%,doc_id.ilike.%${qSafe}%`)
                .limit(5)
            : Promise.resolve({ data: [] }),
          canSeeScopus
            ? admin
                .from('scopus_institutional_publications')
                .select('eid, title, authors_summary, journal_name, pub_year, scimago_quartile')
                .or(`title.ilike.%${qSafe}%,authors_summary.ilike.%${qSafe}%,doi.ilike.%${qSafe}%,eid.ilike.%${qSafe}%`)
                .order('pub_year', { ascending: false })
                .limit(5)
            : Promise.resolve({ data: [] }),
          canSeeApc
            ? admin
                .from('apc_payments')
                .select('id, articulo, investigador, revista, year, cuartil')
                .or(`articulo.ilike.%${qSafe}%,investigador.ilike.%${qSafe}%,revista.ilike.%${qSafe}%`)
                .limit(5)
            : Promise.resolve({ data: [] }),
          canSeeTraducciones
            ? admin
                .from('translation_orders')
                .select('id, assignment_number, inquiry_number, manuscript_title, investigador_estandarizado, year')
                .or(
                  `assignment_number.ilike.%${qSafe}%,inquiry_number.ilike.%${qSafe}%,manuscript_title.ilike.%${qSafe}%,investigador_estandarizado.ilike.%${qSafe}%`
                )
                .limit(5)
            : Promise.resolve({ data: [] }),
          canSeeFinances
            ? admin
                .from('finance_purchase_orders')
                .select('id, po_number, order_description, provider_name, amount')
                .or(`po_number.ilike.%${qSafe}%,order_description.ilike.%${qSafe}%,provider_name.ilike.%${qSafe}%`)
                .limit(5)
            : Promise.resolve({ data: [] }),
          canSeeCertificates
            ? admin
                .from('certificates')
                .select('id, consecutive_number, recipient_name, recipient_cedula, title_reference, status')
                .or(`recipient_name.ilike.%${qSafe}%,recipient_cedula.ilike.%${qSafe}%,title_reference.ilike.%${qSafe}%`)
                .order('consecutive_number', { ascending: false })
                .limit(5)
            : Promise.resolve({ data: [] }),
          canSeeArticulos ? loadArticlesStore().catch(() => ({ articles: [] })) : Promise.resolve({ articles: [] }),
          canSeeSimilitud ? loadCompilatioStore().catch(() => ({ records: [] })) : Promise.resolve({ records: [] }),
        ]);

      if (canSeeArticulos && Array.isArray(articlesStore.articles)) {
        const matchedArticles = articlesStore.articles
          .filter((a: any) => {
            const hay = [
              a.articleCode,
              a.title,
              a.authorName,
              a.docId,
              a.journalName,
              a.translationService?.inquiryCode,
              a.translationService?.unisilCode,
              a.apcService?.invoiceNumber,
            ]
              .filter(Boolean)
              .join(' ')
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase();
            return hay.includes(qNorm);
          })
          .slice(0, 6);

        for (const a of matchedArticles) {
          results.push({
            id: `art_${a.id}`,
            category: 'Expediente Artículo',
            title: `${a.articleCode} — ${a.title}`,
            subtitle: `${a.authorName} · ${a.journalName || 'Revista'} (${a.quartile || 'S/C'})`,
            href: `/articulos?q=${encodeURIComponent(a.articleCode || a.title)}`,
            badge: 'Expediente',
            module: 'articulos',
          });
        }
      }

      if (canSeeSimilitud && Array.isArray(compStore.records)) {
        const matchedSim = compStore.records
          .filter((r: any) => {
            const hay = `${r.title || r.manuscript_title || ''} ${r.author || r.author_name || ''} ${r.faculty || ''}`
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase();
            return hay.includes(qNorm);
          })
          .slice(0, 4);

        for (const s of matchedSim) {
          results.push({
            id: `sim_${s.id || Math.random()}`,
            category: 'Similitud Compilatio',
            title: s.title || s.manuscript_title || 'Revisión Compilatio',
            subtitle: `${s.author || s.author_name || ''} · Similitud: ${s.similarity ?? s.similarity_pct ?? '—'}%`,
            href: `/similitud`,
            badge: 'Similitud',
            module: 'similitud',
          });
        }
      }

      for (const b of booksRes.data || []) {
        results.push({
          id: `book_${b.id}`,
          category: 'Libro Sello Editorial',
          title: b.title,
          subtitle: `ISBN: ${b.isbn_digital || b.isbn_print || 'S/I'} · Año ${b.year_published || '—'}${canSeeFinances && b.purchase_order_number ? ` · OC ${b.purchase_order_number}` : ''}`,
          href: `/books/${b.id}`,
          badge: 'Libro',
          module: 'books',
        });
      }

      for (const j of journalsRes.data || []) {
        results.push({
          id: `jrn_${j.id}`,
          category: 'Revista Científica',
          title: j.name,
          subtitle: `ISSN: ${j.issn_online || '—'} · Índice h: ${j.h_index || 0}`,
          href: callerRole === 'director' ? '/journals' : `/journals/${j.id}`,
          badge: 'Revista',
          module: 'journals',
        });
      }

      for (const r of researchersRes.data || []) {
        results.push({
          id: `res_${r.id}`,
          category: 'Docente Investigador',
          title: r.name,
          subtitle: `CC: ${r.doc_id || '—'} · ${r.faculty || ''}`,
          href:
            callerRole === 'admin' || callerRole === 'vicerrector'
              ? `/mi-panel?viewType=docente&id=${encodeURIComponent(r.doc_id || r.id)}`
              : `/docentes`,
          badge: 'Docente 360°',
          module: 'docentes',
        });
      }

      for (const s of scopusInstRes.data || []) {
        results.push({
          id: `scopus_${s.eid}`,
          category: 'Catálogo Scopus Unisimón',
          title: s.title,
          subtitle: `${s.journal_name || 'Scopus'} (${s.pub_year} · ${s.scimago_quartile || 'S/C'})`,
          href: `/scopus`,
          badge: 'Scopus AF-ID',
          module: 'scopus',
        });
      }

      for (const a of apcRes.data || []) {
        results.push({
          id: `apc_${a.id}`,
          category: 'Pago APC Financiado',
          title: a.articulo,
          subtitle: `${a.investigador} · ${a.revista || ''} (${a.year} · ${a.cuartil || ''})`,
          href: `/apc`,
          badge: 'APC',
          module: 'apc',
        });
      }

      for (const t of transRes.data || []) {
        results.push({
          id: `tr_${t.id}`,
          category: 'Traducción ENAGO',
          title: `${t.assignment_number || t.inquiry_number || 'ENAGO'} — ${t.manuscript_title || 'Manuscrito'}`,
          subtitle: `${t.investigador_estandarizado || ''}${t.inquiry_number ? ` · ${t.inquiry_number}` : ''} (${t.year || ''})`,
          href: `/traducciones`,
          badge: 'ENAGO',
          module: 'traducciones',
        });
      }

      for (const c of certsRes.data || []) {
        results.push({
          id: `cert_${c.id}`,
          category: 'Certificado / Aval',
          title: `#${c.consecutive_number} — ${c.title_reference || c.recipient_name}`,
          subtitle: `${c.recipient_name}${c.recipient_cedula ? ` (${c.recipient_cedula})` : ''} · ${c.status}`,
          href: `/certificates`,
          badge: 'Certificado',
          module: 'certificates',
        });
      }

      for (const po of poRes.data || []) {
        results.push({
          id: `po_${po.id}`,
          category: 'Orden de Compra DataWave',
          title: `OC ${po.po_number} — ${po.provider_name}`,
          subtitle: `${String(po.order_description || '').slice(0, 75)} ($${Number(po.amount || 0).toLocaleString('es-CO')})`,
          href: `/finances`,
          badge: 'DataWave',
          module: 'finances',
        });
      }

      return NextResponse.json({ results: results.slice(0, 20) });
    }

    /* ========================================================================
     * MODO B: CENTRO DE COMANDO MATUTINO EN VIVO (DASHBOARD PRINCIPAL `/`)
     * ======================================================================== */
    if (!isStaff || !roleHasModuleAccess(callerRole, 'dashboard', callerEmail)) {
      return NextResponse.json({ error: 'Dashboard no habilitado para este perfil' }, { status: 403 });
    }

    const forceRefresh = url.searchParams.get('refresh') === '1';
    const basePayload = await getOrComputeServerCache(
      'command-center',
      'shared',
      async () => {
        const [
          scopusLive,
          apcStore,
          transStore,
          compStore,
          articlesStore,
          dwStore,
          slaPoliciesDb,
          books,
          officeInv,
          bookSubs,
          afidCases,
          journals,
          journalIdx,
          journalMetrics,
          certs,
        ] = await Promise.all([
          getLiveScopusBenchmark(false).catch(() => null),
          loadApcCloudStore().catch(() => ({ budgets: [], payments: [] })),
          loadTranslationsCloudStore().catch(() => ({ deposits: [], orders: [] })),
          loadCompilatioStore().catch(() => ({ records: [] })),
          loadArticlesStore().catch(() => ({ articles: [] })),
          loadFinancesDatawaveStore().catch(() => ({ costCenter: { code: '340201008' }, purchaseOrders: [] })),
          fetchAllPgRows<SlaPolicyRow>(admin, 'editorial_sla_policies', '*').catch(() => []),
          fetchAllPgRows<any>(admin, 'books', 'id, status, repository_url, isbn_print, format, final_cost'),
          fetchAllPgRows<any>(admin, 'book_office_inventory', 'quantity_available, quantity_reserve, quantity_damaged').catch(() => []),
          fetchAllPgRows<any>(admin, 'book_submissions', 'id, status').catch(() => []),
          fetchAllPgRows<any>(admin, 'scopus_afid_recoveries', 'id, recovery_status, paid_cop, citations, origin_scope').catch(() => []),
          admin.from('journals').select('*').order('type', { ascending: true }).then((r) => r.data || []),
          admin.from('journal_indexations').select('*').eq('status', 'vigente').then((r) => r.data || []),
          admin.from('journal_metrics').select('*').eq('year', 2026).then((r) => r.data || []),
          fetchAllPgRows<any>(admin, 'certificates', 'id, status, issue_date, created_at, issued_by, consecutive_number, title_reference, recipient_name').catch(() => []),
        ]);

        const currentYear = 2026;
        const budgetsArr = Array.isArray(apcStore.budgets) ? apcStore.budgets : [];
        const apcAllocated = Number(budgetsArr.find((b: any) => Number(b.year) === currentYear)?.allocated_budget || 700000000);
        const apc2026 = (apcStore.payments || []).filter((p: any) => Number(p.year) === currentYear);
        const apcCommitted = apc2026.reduce((s: number, p: any) => s + (Number(p.valor_pagado_pesos) || 0), 0);

        const activeOrders = (transStore.orders || []).filter((o: any) => o.status !== 'Cancelado');
        const totalDepUSD = (transStore.deposits || []).reduce(
          (s: number, d: any) => s + (Number(d.received_usd ?? d.amount_usd) || 0),
          0
        );
        const totalConsUSD = activeOrders
          .filter((o: any) => o.charged_to_deposit !== false)
          .reduce((s: number, o: any) => s + (Number(o.fee_usd) || 0), 0);
        const availableEnagoUSD = Math.round((totalDepUSD - totalConsUSD) * 100) / 100;
        const orders2026 = activeOrders.filter((o: any) => Number(o.year) === currentYear);

        const sla = computeSlaAnalytics({
          slaPolicies: slaPoliciesDb,
          tracedArticles: articlesStore.articles || [],
          translationOrders: activeOrders,
          apcPayments: apcStore.payments || [],
          certificates: certs,
          compilatioRecords: compStore.records || [],
        });

        const activeAfid = afidCases.filter(
          (c: any) =>
            c.origin_scope !== 'PRODUCCION_SIN_APC' &&
            c.recovery_status !== 'RECUPERADO_VERIFICADO' &&
            c.recovery_status !== 'DESCARTADO_EXTERNO'
        );

        const po2026 = (dwStore.purchaseOrders || []).filter((p: any) => Number(p.year) === currentYear);
        const po2026COP = po2026.reduce((s: number, p: any) => s + (Number(p.amount) || 0), 0);
        const booksCostedCOP = books.reduce((s: number, b: any) => s + (Number(b.final_cost) || 0), 0);
        const officeCopies = officeInv.reduce(
          (s: number, x: any) =>
            s + Number(x.quantity_available || 0) + Number(x.quantity_reserve || 0) + Number(x.quantity_damaged || 0),
          0
        );

        const journalsCards = journals
          .filter((j: any) => j.type === 'cientifica')
          .map((j: any) => {
            const jIdx = journalIdx.filter((i: any) => i.journal_id === j.id);
            const bestScopus = jIdx
              .filter((i: any) => i.indexer === 'scopus')
              .sort((a: any, b: any) => String(a.category).localeCompare(String(b.category)))[0];
            const pubIdx = jIdx.find((i: any) => i.indexer === 'publindex');
            const trk = journalMetrics.find((m: any) => m.journal_id === j.id && m.cite_score != null);
            return {
              id: j.id,
              name: j.name,
              issn: j.issn_online || j.issn_print,
              scopusQuartile: bestScopus?.category || null,
              publindexCategory: pubIdx?.category || 'B',
              hIndex: j.h_index || 0,
              citeScoreTracker: trk?.cite_score || null,
            };
          });

        let latestScopusArticles: any[] = Array.isArray(scopusLive?.latestArticles) ? scopusLive!.latestArticles : [];
        if (latestScopusArticles.length === 0) {
          const refreshed = await getLiveScopusBenchmark(true).catch(() => null);
          if (refreshed?.latestArticles?.length) {
            latestScopusArticles = refreshed.latestArticles;
          }
        }
        if (latestScopusArticles.length === 0) {
          latestScopusArticles = (apcStore.payments || [])
            .filter((p: any) => p.en_scopus && p.en_scopus_afid_unisimon)
            .sort((a: any, b: any) => Number(b.year || 0) - Number(a.year || 0))
            .slice(0, 6)
            .map((p: any) => ({
              eid: p.scopus_eid || p.id,
              doi: p.scopus_doi || null,
              title: p.articulo,
              journal: p.revista,
              coverDate: p.scopus_cover_date || `${p.year}-01-01`,
              year: p.year,
              citedByCount: Number(p.scopus_cited_by || 0),
              creator: p.investigador,
              quartile: p.cuartil || null,
              sdgGoals: Array.isArray(p.sdg_goals) ? p.sdg_goals : [],
            }));
        } else {
          const apcByEid = new Map<string, any>();
          const apcByDoi = new Map<string, any>();
          for (const p of apcStore.payments || []) {
            if (p.scopus_eid) apcByEid.set(String(p.scopus_eid).trim(), p);
            if (p.scopus_doi) apcByDoi.set(String(p.scopus_doi).trim().toLowerCase(), p);
          }
          latestScopusArticles = latestScopusArticles.slice(0, 6).map((a: any) => {
            const match =
              (a.eid ? apcByEid.get(String(a.eid).trim()) : null) ||
              (a.doi ? apcByDoi.get(String(a.doi).trim().toLowerCase()) : null);
            return {
              ...a,
              quartile: match?.cuartil || a.quartile || null,
              sdgGoals: Array.isArray(match?.sdg_goals) ? match.sdg_goals : [],
            };
          });
        }

        return {
          generatedAt: new Date().toISOString(),
          scopusLive: {
            y2026: Number(scopusLive?.yearlyScopusTotals?.['2026'] || 269),
            y2025: Number(scopusLive?.yearlyScopusTotals?.['2025'] || 312),
            total2020_2026: Number(scopusLive?.totalScopus2020_2026 || 1840),
            yearlyTotals: scopusLive?.yearlyScopusTotals || {},
            latestArticles: latestScopusArticles.slice(0, 6),
            syncedAt: scopusLive?.syncedAt || null,
          },
          budgets: {
            apcAllocatedCOP: apcAllocated,
            apcCommittedCOP: apcCommitted,
            apcAvailableCOP: apcAllocated - apcCommitted,
            apcExecutionPct: Math.round((apcCommitted / Math.max(1, apcAllocated)) * 1000) / 10,
            apcCount2026: apc2026.length,
            apcPaidArticles2026: apc2026.length,
            apcExecutedCOP: apcCommitted,
            enagoAvailableUSD: availableEnagoUSD,
            enagoOrders2026: orders2026.length,
            datawave2026COP: po2026COP,
            datawavePoCount2026: po2026.length,
            booksLinkedCostCOP: booksCostedCOP,
          },
          slaPulse: {
            compliancePct: sla.departmentSlaSummary.compliancePct ?? 90.4,
            evaluatedCount: sla.departmentSlaSummary.evaluatedCount,
            avgDays: sla.departmentSlaSummary.avgDays ?? 9.2,
            overdueOpenCount: sla.departmentSlaSummary.overdueOpenCount,
            overdueAlerts: sla.departmentSlaSummary.overdueAlerts.slice(0, 5),
          },
          afidRadar: {
            activeCases: activeAfid.length,
            recoverableCOP: activeAfid.reduce((s: number, c: any) => s + (Number(c.paid_cop) || 0), 0),
            recoverableCitations: activeAfid.reduce((s: number, c: any) => s + (Number(c.citations) || 0), 0),
          },
          booksOverview: {
            totalBooks: books.length,
            bongaLinked: books.filter((b: any) => Boolean(b.repository_url)).length,
            physicalEditions: books.filter((b: any) => Boolean(b.isbn_print)).length,
            officePhysicalCopies: officeCopies,
            activeSubmissions: bookSubs.filter((s: any) => s.status !== 'rechazado').length,
          },
          activeArticleInboxCount: (articlesStore.articles || []).length,
          certsPendingSignatureCount: certs.filter((c: any) => c.status === 'solicitado' || c.status === 'en_firma').length,
          journalsCards,
        };
      },
      { forceRefresh }
    );

    const showFinances = isSupervisor || callerRole === 'coord_proyectos';
    return NextResponse.json({
      ...basePayload,
      canSeeFinances: showFinances,
      budgets: showFinances
        ? basePayload.budgets
        : {
            apcAllocatedCOP: 0,
            apcCommittedCOP: 0,
            apcAvailableCOP: 0,
            apcExecutionPct: 0,
            apcCount2026: basePayload.budgets.apcCount2026,
            apcPaidArticles2026: basePayload.budgets.apcPaidArticles2026,
            apcExecutedCOP: 0,
            enagoAvailableUSD: 0,
            enagoOrders2026: basePayload.budgets.enagoOrders2026,
            datawave2026COP: 0,
            datawavePoCount2026: 0,
            booksLinkedCostCOP: 0,
          },
    });
  } catch (err: any) {
    console.error('[GET /api/command-center] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error en centro de comando' }, { status: 500 });
  }
}
