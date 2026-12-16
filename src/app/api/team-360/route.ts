import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  loadApcCloudStore,
  loadTranslationsCloudStore,
  loadCompilatioStore,
  loadEditorsSchoolStore,
} from '@/lib/liveDataEngine';
import { loadArticlesStore } from '@/lib/articlesCloudStore';
import { fetchAllPgRows, loadDocentes360FromPg } from '@/lib/docentesRelationalEngine';
import {
  computeSlaAnalytics,
  computeWeightedMemberEvaluation,
  type RoleProfileDefinition,
  type SlaPolicyRow,
} from '@/lib/slaAndEvaluationEngine';
import { OFFICIAL_UNISIMON_FACULTIES, normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import {
  PUBLICACIONES_TEAM_MASTER,
  OFFICIAL_FACULTY_ACCOUNTS,
  normalizeTeamMemberName,
  resolveCanonicalTeamMember,
} from '@/lib/unisimonTeamMaster';
import {
  canViewProfessorFinancialInvestment,
  normalizeAppRole,
  sanitizeScientificArticleFinancials,
} from '@/lib/roleAccessMatrix';
import { getOrComputeServerCache, invalidateServerCache } from '@/lib/fastModuleCache';
import { listAllAuthUsers } from '@/lib/serverCallerAuth';

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function normStr(s?: string | null): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function pctChange(curr: number, prev: number): number | null {
  if (prev === 0) return curr > 0 ? 100 : 0;
  return Math.round(((curr - prev) / prev) * 1000) / 10;
}

function getDocenteMetrics(d: any) {
  const apcCount = d.apc?.count ?? d.metrics?.apcCount ?? 0;
  const apcTotalCOP = d.apc?.totalCOP ?? d.metrics?.apcTotalCOP ?? 0;
  const apcScopusIndexed = d.apc?.scopusCount ?? d.metrics?.apcScopusIndexed ?? 0;
  const apcCitations = d.apc?.citations ?? d.metrics?.apcCitations ?? 0;
  const translationsCount = d.translations?.count ?? d.metrics?.translationsCount ?? 0;
  const translationsTotalUSD = d.translations?.totalUSD ?? d.metrics?.translationsTotalUSD ?? 0;
  const translationsTotalCOP = d.translations?.totalCOP ?? d.metrics?.translationsTotalCOP ?? 0;
  const booksTotal = d.books?.count ?? d.metrics?.booksTotal ?? 0;
  const booksAsAuthor = d.books?.asAuthor ?? d.metrics?.booksAsAuthor ?? 0;
  const bookChapters = d.books?.asEditorCompiler ?? d.metrics?.bookChapters ?? 0;
  const booksTotalCOP = d.books?.proRataCostCOP ?? d.metrics?.booksTotalCOP ?? 0;
  const totalInvestmentCOP =
    d.totals?.totalInvestmentCOP ??
    d.metrics?.totalInvestmentCOP ??
    apcTotalCOP + translationsTotalCOP + booksTotalCOP;

  return {
    totalInvestmentCOP,
    apcCount,
    apcTotalCOP,
    apcScopusIndexed,
    apcCitations,
    translationsCount,
    translationsTotalUSD,
    translationsTotalCOP,
    booksTotal,
    booksAsAuthor,
    bookChapters,
    booksTotalCOP,
  };
}

async function loadCredentialOverrides(admin: any): Promise<Record<string, { cedula?: string; accessCode?: string }>> {
  try {
    const { data: rows, error } = await admin.from('team_credential_overrides').select('*');
    if (error || !rows) return {};
    const out: Record<string, { cedula?: string; accessCode?: string }> = {};
    for (const r of rows) {
      out[r.target_id] = {
        ...(r.cedula ? { cedula: r.cedula } : {}),
        ...(r.access_code ? { accessCode: r.access_code } : {}),
      };
    }
    return out;
  } catch {
    return {};
  }
}

export async function GET(req: NextRequest) {
  try {
    const supabaseSession = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabaseSession.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const admin = getAdminClient();
    const url = new URL(req.url);
    const forceRefresh = url.searchParams.get('refresh') === '1';
    const currentYear = 2026;
    const prevYear = 2025;

    const core = await getOrComputeServerCache(
      'team-360-core',
      'all',
      async () => {
        // Parallel load of all operational modules from PostgreSQL
        const [
          profilesRes,
          journalsRes,
          journalIdxRes,
          journalArtsRes,
          mentoringRes,
          tasksRes,
          certsRes,
          booksRes,
          facultiesDbRes,
          apcStore,
          translationsStore,
          compilatioStore,
          editorsSchoolStore,
          articlesStore,
          jornadaEditionsDb,
          jornadaPartsDb,
          docentesPayload,
          credOverrides,
          slaPoliciesDb,
          roleProfilesDb,
          baselinesDb,
          ojsIssueStatsRes,
        ] = await Promise.all([
          admin.from('user_profiles').select('id, email, full_name, role, app_role, doc_id, canonical_faculty, journal_id, avatar_url, active, phone, office_extension, adhered_to_publications, administrative_unit, editorial_specialties, bio'),
          admin.from('journals').select('id, name, type, issn_print, issn_online, editor_name, editor_email, h_index, status'),
          admin.from('journal_indexations').select('journal_id, indexer, category, year').in('indexer', ['scopus', 'publindex']).order('year', { ascending: false }),
          admin.from('journal_articles').select('id, journal_id, title, submission_date, last_modified, status, created_at'),
          admin.from('mentoring_sessions').select('id, session_date, action, contact_method, mentor_name, researcher_name, researcher_email, researcher_faculty, researcher_category, group_name, group_code, platform_status, observations'),
          admin.from('tasks').select('id, title, status, priority, category, assigned_to, journal_id, due_date, completed_at, created_at'),
          admin.from('certificates').select('id, certificate_type, consecutive_number, recipient_name, recipient_cedula, title_reference, issue_date, issued_by, status, created_at, document_category, publication_type, editorial_type, generated_data, requester_name, requester_email'),
          admin.from('books').select('id, code, title, isbn_digital, isbn_print, doi, year_published, status, current_stage, faculty_id, repository_url, tipo_minciencias'),
          admin.from('faculties').select('id, name'),
          loadApcCloudStore(),
          loadTranslationsCloudStore(),
          loadCompilatioStore(),
          loadEditorsSchoolStore(),
          loadArticlesStore(),
          fetchAllPgRows<any>(admin, 'jornada_editions', 'id, metadata'),
          fetchAllPgRows<any>(admin, 'jornada_participants', 'id, edition_id, documento, nombre, correo, rol, sede, facultad, grupo, horas_acumuladas, cumple_certificacion, payload'),
          loadDocentes360FromPg(admin),
          loadCredentialOverrides(admin),
          fetchAllPgRows<SlaPolicyRow>(admin, 'editorial_sla_policies', '*', { column: 'service_key', ascending: true }),
          fetchAllPgRows<RoleProfileDefinition>(admin, 'editorial_role_profiles', '*', { column: 'profile_key', ascending: true }),
          fetchAllPgRows<any>(admin, 'team_historical_baselines', '*'),
          admin.from('journal_ojs_issue_stats').select('*'),
        ]);

        return {
          profilesRes,
          journalsRes,
          journalIdxRes,
          journalArtsRes,
          mentoringRes,
          tasksRes,
          certsRes,
          booksRes,
          facultiesDbRes,
          apcStore,
          translationsStore,
          compilatioStore,
          editorsSchoolStore,
          articlesStore,
          jornadaEditionsDb,
          jornadaPartsDb,
          docentesPayload,
          credOverrides,
          slaPoliciesDb,
          roleProfilesDb,
          baselinesDb,
          ojsIssueStatsRes,
        };
      },
      { forceRefresh }
    );

    const {
      profilesRes,
      journalsRes,
      journalIdxRes,
      journalArtsRes,
      mentoringRes,
      tasksRes,
      certsRes,
      booksRes,
      facultiesDbRes,
      apcStore,
      translationsStore,
      compilatioStore,
      editorsSchoolStore,
      articlesStore,
      jornadaEditionsDb,
      jornadaPartsDb,
      docentesPayload,
      credOverrides,
      slaPoliciesDb,
      roleProfilesDb,
      baselinesDb,
      ojsIssueStatsRes,
    } = core;

    const ojsIssueStatsByJournalId = new Map<string, any>();
    for (const row of ojsIssueStatsRes?.data || []) {
      ojsIssueStatsByJournalId.set(row.journal_id, row);
    }

    const profiles = profilesRes.data || [];
    const journals = journalsRes.data || [];
    const journalIdx = journalIdxRes.data || [];
    const journalArts = journalArtsRes.data || [];
    const mentoringSessions = mentoringRes.data || [];
    const tasks = tasksRes.data || [];
    const certificates = certsRes.data || [];
    const books = booksRes.data || [];
    const facIdToName = new Map<string, string>();
    (facultiesDbRes.data || []).forEach((f: any) => {
      facIdToName.set(f.id, normalizeUnisimonFaculty(f.name, '', { fallback: f.name }));
    });

    const jornadasPayload = {
      editions: (jornadaEditionsDb || []).map((ed: any) => ({
        ...(ed.metadata || {}),
        id: ed.id,
        participants: (jornadaPartsDb || [])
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
      })),
    };
    const allDocentes = (docentesPayload?.docentes || []) as any[];

    const profileByEmail = new Map<string, any>();
    profiles.forEach((p: any) => {
      if (p.email) profileByEmail.set(p.email.toLowerCase().trim(), p);
    });

    // 1. Journal Metadata + OJS Articles by Year
    const journalMap = new Map<string, any>();
    for (const j of journals) {
      const scopusRows = journalIdx.filter((i: any) => i.journal_id === j.id && i.indexer === 'scopus');
      const latestScopusYr = scopusRows[0]?.year;
      const bestScopus = scopusRows
        .filter((i: any) => i.year === latestScopusYr)
        .map((i: any) => i.category)
        .sort()[0] || null;
      const publindex = journalIdx.find((i: any) => i.journal_id === j.id && i.indexer === 'publindex')?.category || null;
      const arts = journalArts.filter((a: any) => a.journal_id === j.id);
      let arts2025 = 0;
      let arts2026 = 0;
      for (const a of arts) {
        const yr = Number(String(a.submission_date || a.last_modified || a.created_at || '').slice(0, 4));
        if (yr === prevYear) arts2025++;
        if (yr === currentYear) arts2026++;
      }
      const ojsStat = ojsIssueStatsByJournalId.get(j.id);
      const effective2025 = ojsStat ? Number(ojsStat.articles_published_2025 || 0) : arts2025;
      const effective2026 = ojsStat ? Number(ojsStat.articles_published_2026 || 0) : arts2026;
      const issuesPerYear = ojsStat ? Number(ojsStat.issues_per_year || 2) : 2;
      const avgArticlesPerIssue = ojsStat ? Number(ojsStat.avg_articles_per_issue || 12) : 12;
      const annualExpectedArticles = ojsStat ? Number(ojsStat.annual_expected_articles || 24) : 24;

      journalMap.set(normStr(j.name), {
        id: j.id,
        name: j.name,
        issnPrint: j.issn_print,
        issnOnline: j.issn_online,
        editorName: normalizeTeamMemberName(j.editor_name),
        editorEmail: j.editor_email,
        hIndex: j.h_index || 0,
        scopusQuartile: bestScopus,
        publindexCategory: publindex,
        totalOjsArticles: Math.max(arts.length, effective2025 + effective2026),
        articles2025: effective2025,
        articles2026: effective2026,
        issuesPerYear,
        avgArticlesPerIssue,
        annualExpectedArticles,
        issues2026Summary: ojsStat?.issues_2026_summary || null,
      });
    }

    const allJournalsSummary = Array.from(journalMap.values());
    const totalOjsAllJournals = {
      totalOjsArticles: allJournalsSummary.reduce((s, j) => s + j.totalOjsArticles, 0),
      articles2025: allJournalsSummary.reduce((s, j) => s + j.articles2025, 0),
      articles2026: allJournalsSummary.reduce((s, j) => s + j.articles2026, 0),
      annualExpectedArticles: allJournalsSummary.reduce((s, j) => s + (j.annualExpectedArticles || 24), 0),
      avgHIndex: allJournalsSummary.length
        ? Math.round(allJournalsSummary.reduce((s, j) => s + (j.hIndex || 0), 0) / allJournalsSummary.length)
        : 0,
    };

    // Normalize operational arrays once
    const activeTranslations = (translationsStore.orders || []).filter((o: any) => o.status !== 'Cancelado');
    const isExcludedApc = (status?: string | null) => {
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
    };
    const apcPayments = (apcStore.payments || []).filter((p: any) => !isExcludedApc(p.estado_final));
    const compilatioRecords = compilatioStore.records || [];
    const tracedArticles = articlesStore.articles || [];
    const editorsSchoolFacilitators = new Set(
      (editorsSchoolStore.facultyTeam || []).map((f: any) => normalizeTeamMemberName(f.name))
    );
    const jornadasCoordinatorsText = (jornadasPayload.editions || [])
      .map((e: any) => (Array.isArray(e.coordinators) ? e.coordinators.join(' ') : String(e.coordinators || '')))
      .join(' ')
      .toLowerCase();

    const slaEngine = computeSlaAnalytics({
      slaPolicies: slaPoliciesDb || [],
      tracedArticles,
      translationOrders: activeTranslations,
      apcPayments,
      certificates,
      compilatioRecords,
    });
    const roleProfilesMap = new Map<string, RoleProfileDefinition>(
      (roleProfilesDb || []).map((rp) => [rp.profile_key, rp])
    );
    const baselinesByStaffId = new Map<string, any>(
      (baselinesDb || []).map((b: any) => [b.staff_id, b])
    );
    const booksPublished2026 = books.filter(
      (b: any) => Number(b.year_published) === currentYear || (b.status === 'en_proceso' && b.current_stage)
    ).length;

    // 2. Build Member-by-Member 360° Metrics
    const rawMemberMetrics = PUBLICACIONES_TEAM_MASTER.map(member => {
      const dbProf = profileByEmail.get(member.email.toLowerCase());
      const effectiveCedula = credOverrides[member.id]?.cedula || member.cedula || null;
      const isDepartmentHead =
        member.appRole === 'admin' || member.id === 'team-jorge-navarro';

      // Journal Info
      let journalInfo: any = null;
      if (isDepartmentHead) {
        journalInfo = {
          id: 'all-department-editorial',
          name: '5 Revistas Científicas + Sello Libros',
          role: 'Dirección General del Departamento',
          scopusQuartile: 'Q2–Q4 · Sello Unisimón',
          publindexCategory: 'A2–C · Minciencias',
          hIndex: totalOjsAllJournals.avgHIndex,
          totalOjsArticles: totalOjsAllJournals.totalOjsArticles,
          articles2025: totalOjsAllJournals.articles2025,
          articles2026: totalOjsAllJournals.articles2026,
          annualExpectedArticles: totalOjsAllJournals.annualExpectedArticles,
        };
      } else if (member.id === 'team-sharon-benitez') {
        journalInfo = {
          id: 'all-ojs',
          name: '5 Revistas Científicas (Administración OJS)',
          role: member.journalRole,
          scopusQuartile: 'Q2–Q4 (5 Revistas)',
          publindexCategory: 'A2–C',
          hIndex: totalOjsAllJournals.avgHIndex,
          totalOjsArticles: totalOjsAllJournals.totalOjsArticles,
          articles2025: totalOjsAllJournals.articles2025,
          articles2026: totalOjsAllJournals.articles2026,
          annualExpectedArticles: totalOjsAllJournals.annualExpectedArticles,
        };
      } else if (member.journalName) {
        const jm = journalMap.get(normStr(member.journalName));
        if (jm) {
          journalInfo = { ...jm, role: member.journalRole };
        }
      }

      // Mentoring (Global Department view for Jefatura; individual for collaborators)
      const myMentoring = isDepartmentHead
        ? mentoringSessions
        : mentoringSessions.filter(
            (s: any) =>
              normalizeTeamMemberName(s.mentor_name) === member.canonicalName ||
              (member.id === 'team-sede-cucuta' && normStr(s.mentor_name).includes('fanny')),
          );
      const mCompleted = myMentoring.filter((s: any) => s.action === 'Mentoría completada').length;
      const mScheduled = myMentoring.filter((s: any) => s.action === 'Mentoría agendada').length;
      const mInvitations = myMentoring.filter((s: any) => s.action === 'Invitación enviada').length;
      const baseline2025 = baselinesByStaffId.get(member.id) || null;
      const m2025Db = myMentoring.filter((s: any) => String(s.session_date || '').startsWith(String(prevYear))).length;
      const m2025 = isDepartmentHead
        ? m2025Db
        : Math.max(m2025Db, Number(baseline2025?.mentoring_baseline || 0));
      const m2026 = myMentoring.filter((s: any) => String(s.session_date || '').startsWith(String(currentYear))).length;
      const mUniqueRes = new Set(myMentoring.map((s: any) => s.researcher_name).filter(Boolean)).size;

      // Compilatio Similarity Reviews (Global Department view for Jefatura)
      const myCompilatio = isDepartmentHead
        ? compilatioRecords
        : compilatioRecords.filter(
            (r: any) =>
              normalizeTeamMemberName(r.reviewerName || r.depositorRaw) ===
              member.canonicalName,
          );
      const comp2025Db = myCompilatio.filter((r: any) => Number(r.year) === prevYear).length;
      const comp2025 = isDepartmentHead
        ? comp2025Db
        : Math.max(comp2025Db, Number(baseline2025?.compilatio_baseline || 0));
      const comp2026 = myCompilatio.filter((r: any) => !r.year || Number(r.year) === currentYear).length;
      const compApproved = myCompilatio.filter((r: any) => Number(r.similarityPct ?? r.suspiciousPct ?? 0) <= 20).length;
      const avgSim = myCompilatio.length
        ? Math.round((myCompilatio.reduce((s: number, r: any) => s + (Number(r.similarityPct) || 0), 0) / myCompilatio.length) * 10) / 10
        : 0;

      // Translations Direct (For Jefatura, shows Global Institutional ENAGO portfolio instead of old personal requests)
      const myTransDirect = isDepartmentHead
        ? activeTranslations
        : activeTranslations.filter(
            (o: any) => normalizeTeamMemberName(o.requested_by) === member.canonicalName,
          );
      const trDir2025 = myTransDirect.filter((o: any) => Number(o.year) === prevYear).length;
      const trDir2026 = myTransDirect.filter((o: any) => Number(o.year) === currentYear).length;
      const trDirUsd = Math.round(myTransDirect.reduce((s: number, o: any) => s + (Number(o.fee_usd) || 0), 0) * 100) / 100;
      const trDirWords = myTransDirect.reduce((s: number, o: any) => s + (Number(o.word_count) || 0), 0);
      const trByYear: Record<string, number> = {};
      myTransDirect.forEach((o: any) => {
        if (o.year) trByYear[String(o.year)] = (trByYear[String(o.year)] || 0) + 1;
      });

      // Translations by Assigned Faculty (or Module Supervision for Fernando / Jorge)
      const isGlobalProjects = member.id === 'team-fernando-penaranda' || isDepartmentHead;
      const myTransFaculty = isGlobalProjects
        ? activeTranslations
        : member.assignedFaculty
          ? activeTranslations.filter(
              (o: any) => normalizeUnisimonFaculty(o.facultad, '', { fallback: '' }) === member.assignedFaculty
            )
          : [];
      const trFac2025 = myTransFaculty.filter((o: any) => Number(o.year) === prevYear).length;
      const trFac2026 = myTransFaculty.filter((o: any) => Number(o.year) === currentYear).length;
      const trFacUsd = Math.round(myTransFaculty.reduce((s: number, o: any) => s + (Number(o.fee_usd) || 0), 0) * 100) / 100;

      // APC Payments by Assigned Faculty (or Global for Fernando / Jorge / Luis Ortiz)
      const isGlobalApc = isGlobalProjects || member.id === 'dir-luis-ortiz' || member.id === 'dir-nataly-galan';
      const myApc = isGlobalApc
        ? apcPayments
        : member.assignedFaculty
          ? apcPayments.filter(
              (p: any) => normalizeUnisimonFaculty(p.facultad, p.programa_academico, { fallback: '' }) === member.assignedFaculty
            )
          : [];
      const apc2025Rows = myApc.filter((p: any) => Number(p.year) === prevYear);
      const apc2026Rows = myApc.filter((p: any) => Number(p.year) === currentYear);
      const apcTotalCop = myApc.reduce((s: number, p: any) => s + (Number(p.valor_pagado_pesos) || 0), 0);
      const apc2025Cop = apc2025Rows.reduce((s: number, p: any) => s + (Number(p.valor_pagado_pesos) || 0), 0);
      const apc2026Cop = apc2026Rows.reduce((s: number, p: any) => s + (Number(p.valor_pagado_pesos) || 0), 0);
      const apcScopusCount = myApc.filter((p: any) => p.en_scopus).length;
      const apcQ1Q2Count = myApc.filter((p: any) => p.cuartil === 'Q1' || p.cuartil === 'Q2').length;

      // Traced Articles (`ART-YYYY`)
      const myArticles = isDepartmentHead
        ? tracedArticles
        : tracedArticles.filter(
            (a: any) =>
              normalizeTeamMemberName(a.assignedProfessionalName) === member.canonicalName ||
              (a.assignedProfessionalEmail &&
                a.assignedProfessionalEmail.toLowerCase() === member.email.toLowerCase()),
          );
      const art2025 = myArticles.filter((a: any) => String(a.createdAt || '').startsWith(String(prevYear))).length;
      const art2026 = myArticles.filter((a: any) => String(a.createdAt || '').startsWith(String(currentYear))).length;

      // Planner Tasks (Global Department oversight for Jefatura)
      const myTasks = isDepartmentHead
        ? tasks
        : dbProf
          ? tasks.filter((t: any) => t.assigned_to === dbProf.id)
          : [];
      const tasksCompleted = myTasks.filter((t: any) => normStr(t.status) === 'completada').length;
      const tasksPending = myTasks.length - tasksCompleted;

      // Certificates (Global Department oversight for Jefatura)
      let certsRelated = 0;
      if (isDepartmentHead) {
        certsRelated = certificates.length;
      } else if (member.id === 'team-lizyany-coronado' || member.id === 'dir-luis-ortiz') {
        certsRelated = certificates.filter((c: any) => c.status === 'en_firma' || normStr(c.issued_by).includes('vicerrector') || normStr(c.issued_by).includes('luis')).length;
      } else if (member.id === 'team-yessica-munoz') {
        certsRelated = certificates.length;
      }

      const isEditorsSchoolFacilitator = editorsSchoolFacilitators.has(member.canonicalName);
      const isJornadasCoord =
        jornadasCoordinatorsText.includes(normStr(member.shortName.split(' ')[0])) &&
        (isDepartmentHead || member.id === 'team-heidy-borja' || member.id === 'dir-nataly-galan');

      // Comparable operational actions in 2026 vs 2025
      const trEffective2025 = isGlobalProjects
        ? trFac2025
        : member.assignedFaculty
          ? Math.max(trDir2025, trFac2025)
          : trDir2025;
      const trEffective2026 = isGlobalProjects
        ? trFac2026
        : member.assignedFaculty
          ? Math.max(trDir2026, trFac2026)
          : trDir2026;
      const apcEffective2025 = isGlobalApc || member.assignedFaculty ? apc2025Rows.length : 0;
      const apcEffective2026 = isGlobalApc || member.assignedFaculty ? apc2026Rows.length : 0;

      // Services with multi-year historical series (Traducciones + APC + Expedientes + OJS Revista) for strict YoY comparison
      const comparableHistorical2025 =
        trEffective2025 + apcEffective2025 + art2025 + (member.journalRole === 'Editor(a) en Jefe' ? (journalInfo?.articles2025 || 0) : 0);
      const comparableHistorical2026 =
        trEffective2026 + apcEffective2026 + art2026 + (member.journalRole === 'Editor(a) en Jefe' ? (journalInfo?.articles2026 || 0) : 0);

      // Total 2026 Operational Workload (for Group Mean benchmark across the 8 operational team members)
      const operationalWorkload2026 =
        m2026 +
        comp2026 +
        trEffective2026 +
        apcEffective2026 +
        art2026 +
        tasksCompleted +
        (member.id === 'team-sharon-benitez' ? Math.round((totalOjsAllJournals.articles2026 || 0) * 0.15) : 0);

      const operationalWorkload2025 =
        m2025 +
        comp2025 +
        trEffective2025 +
        apcEffective2025 +
        art2025;

      return {
        ...member,
        profileId: dbProf?.id || null,
        avatarUrl: dbProf?.avatar_url || member.photoUrl || null,
        phone: dbProf?.phone || null,
        officeExtension: dbProf?.office_extension || null,
        adheredToPublications:
          typeof dbProf?.adhered_to_publications === 'boolean'
            ? dbProf.adhered_to_publications
            : member.groupKind === 'liderazgo_publicaciones' || member.groupKind === 'equipo_operativo',
        administrativeUnit:
          dbProf?.administrative_unit ||
          (member.groupKind === 'liderazgo_publicaciones' || member.groupKind === 'equipo_operativo'
            ? 'Departamento de Publicaciones'
            : null),
        editorialSpecialties: Array.isArray(dbProf?.editorial_specialties) ? dbProf.editorial_specialties : [],
        bio: dbProf?.bio || null,
        cedula: effectiveCedula,
        journalInfo,
        mentoring: {
          total: myMentoring.length,
          completed: mCompleted,
          scheduled: mScheduled,
          invitations: mInvitations,
          uniqueResearchers: mUniqueRes,
          y2025: m2025,
          y2026: m2026,
          yoyPct: pctChange(m2026, m2025),
          recent: myMentoring.slice(0, 15),
        },
        compilatio: {
          total: myCompilatio.length,
          approvedLe20: compApproved,
          avgSimilarityPct: avgSim,
          y2025: comp2025,
          y2026: comp2026,
          yoyPct: pctChange(comp2026, comp2025),
          recent: myCompilatio.slice(0, 15),
        },
        translationsDirect: {
          total: myTransDirect.length,
          usdTotal: trDirUsd,
          wordsTotal: trDirWords,
          byYear: trByYear,
          y2025: trDir2025,
          y2026: trDir2026,
          yoyPct: pctChange(trDir2026, trDir2025),
          recent: myTransDirect.slice(0, 15),
        },
        translationsFaculty: {
          scopeLabel: isGlobalProjects ? 'Global Institucional' : member.assignedFaculty || 'Sin facultad asignada',
          total: myTransFaculty.length,
          usdTotal: trFacUsd,
          y2025: trFac2025,
          y2026: trFac2026,
          yoyPct: pctChange(trFac2026, trFac2025),
        },
        apc: {
          scopeLabel: isGlobalApc ? 'Global Institucional' : member.assignedFaculty || 'Sin facultad asignada',
          total: myApc.length,
          copTotal: apcTotalCop,
          scopusCount: apcScopusCount,
          q1q2Count: apcQ1Q2Count,
          y2025: apc2025Rows.length,
          y2026: apc2026Rows.length,
          cop2025: apc2025Cop,
          cop2026: apc2026Cop,
          yoyPct: pctChange(apc2026Rows.length, apc2025Rows.length),
          recent: myApc.slice(0, 15),
        },
        articlesTraceability: {
          total: myArticles.length,
          y2025: art2025,
          y2026: art2026,
        },
        planner: {
          total: myTasks.length,
          completed: tasksCompleted,
          pending: tasksPending,
          completionRate: myTasks.length ? Math.round((tasksCompleted / myTasks.length) * 100) : 100,
          tasks: myTasks,
        },
        certificatesHandled: certsRelated,
        training: {
          editorsSchoolFacilitator: isEditorsSchoolFacilitator,
          jornadasCoordinator: isJornadasCoord,
        },
        workload: {
          operational2026: operationalWorkload2026,
          operational2025: operationalWorkload2025,
          comparable2025: comparableHistorical2025,
          comparable2026: comparableHistorical2026,
          comparableYoyDelta: comparableHistorical2026 - comparableHistorical2025,
          comparableYoyPct: pctChange(comparableHistorical2026, comparableHistorical2025),
        },
      };
    });

    // 3. Compute Group Means (`Equipo Operativo = 8 profesionales`: Coeditores + Danilo + Juan Fernando + Sharon)
    const operationalCohort = rawMemberMetrics.filter(m => m.groupKind === 'equipo_operativo' && m.active);
    const coeditorCohort = operationalCohort.filter(m => m.benchmarkCohort === 'coeditor_gestor');

    const avg = (arr: number[]) =>
      arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : 0;

    const groupMeans = {
      operationalTeamSize: operationalCohort.length,
      coeditorTeamSize: coeditorCohort.length,
      mentoring2026: avg(operationalCohort.map(m => m.mentoring.y2026)),
      mentoringCompleted2026: avg(operationalCohort.map(m => m.mentoring.completed)),
      compilatio2026: avg(operationalCohort.map(m => m.compilatio.y2026)),
      translationsDirectHistorical: avg(operationalCohort.map(m => m.translationsDirect.total)),
      translations2026: avg(
        operationalCohort.map(m =>
          m.assignedFaculty ? Math.max(m.translationsDirect.y2026, m.translationsFaculty.y2026) : m.translationsDirect.y2026
        )
      ),
      translations2025: avg(
        operationalCohort.map(m =>
          m.assignedFaculty ? Math.max(m.translationsDirect.y2025, m.translationsFaculty.y2025) : m.translationsDirect.y2025
        )
      ),
      apcFaculty2026: avg(coeditorCohort.map(m => m.apc.y2026)),
      apcFaculty2025: avg(coeditorCohort.map(m => m.apc.y2025)),
      operationalWorkload2026: avg(operationalCohort.map(m => m.workload.operational2026)),
      comparable2025: avg(operationalCohort.map(m => m.workload.comparable2025)),
      comparable2026: avg(operationalCohort.map(m => m.workload.comparable2026)),
    };

    const enrichedMembers = rawMemberMetrics.map(m => {
      const baseMean = groupMeans.operationalWorkload2026 || 1;
      const performanceIndex = Math.round((m.workload.operational2026 / baseMean) * 100);
      const diffVsGroupMeanPct = performanceIndex - 100;

      const mentoringVsMeanPct = groupMeans.mentoring2026
        ? Math.round(((m.mentoring.y2026 - groupMeans.mentoring2026) / groupMeans.mentoring2026) * 100)
        : 0;
      const compilatioVsMeanPct = groupMeans.compilatio2026
        ? Math.round(((m.compilatio.y2026 - groupMeans.compilatio2026) / groupMeans.compilatio2026) * 100)
        : 0;
      const apcVsCoeditorMeanPct =
        m.assignedFaculty && groupMeans.apcFaculty2026
          ? Math.round(((m.apc.y2026 - groupMeans.apcFaculty2026) / groupMeans.apcFaculty2026) * 100)
          : null;

      const isDepartmentHead =
        m.appRole === 'admin' || m.id === 'team-jorge-navarro';
      const memberSla = isDepartmentHead
        ? slaEngine.departmentSlaSummary
        : slaEngine.forMember(m.canonicalName, m.assignedFaculty);
      const weightedEvaluation = computeWeightedMemberEvaluation({
        member: m,
        memberSla,
        roleProfilesMap,
        booksPublished2026,
        totalOjsArticles2026: totalOjsAllJournals.articles2026 || totalOjsAllJournals.totalOjsArticles || 0,
      });

      return {
        ...m,
        sla: memberSla,
        weightedEvaluation,
        historicalBaseline2025: baselinesByStaffId.get(m.id) || null,
        benchmark: {
          isOperationalCohort: m.groupKind === 'equipo_operativo',
          performanceIndex, // 100 = Media del Equipo Operativo
          diffVsGroupMeanPct,
          weightedScore: weightedEvaluation?.weightedScore ?? null,
          weightedTierLabel: weightedEvaluation?.tierLabel ?? null,
          tier:
            performanceIndex >= 115
              ? 'sobre_media'
              : performanceIndex >= 85
                ? 'en_media'
                : 'bajo_media',
          mentoringVsMeanPct,
          compilatioVsMeanPct,
          apcVsCoeditorMeanPct,
        },
      };
    });

    // 4. Build 6 Official Faculties 360° Summary (with Media de Facultades + 2026 vs 2025)
    const jornadaParticipants = (jornadasPayload.editions || []).flatMap((e: any) => e.participants || []);
    const rawFaculties = OFFICIAL_UNISIMON_FACULTIES.map(facName => {
      const acct = OFFICIAL_FACULTY_ACCOUNTS.find(f => f.facultyName === facName)!;
      const facDocentes = allDocentes.filter((d: any) => d.faculty === facName);
      const facApc = apcPayments.filter(
        (p: any) => normalizeUnisimonFaculty(p.facultad, p.programa_academico, { fallback: '' }) === facName
      );
      const facApc2025 = facApc.filter((p: any) => Number(p.year) === prevYear);
      const facApc2026 = facApc.filter((p: any) => Number(p.year) === currentYear);
      const facTrans = activeTranslations.filter(
        (o: any) => normalizeUnisimonFaculty(o.facultad, '', { fallback: '' }) === facName
      );
      const facTrans2025 = facTrans.filter((o: any) => Number(o.year) === prevYear);
      const facTrans2026 = facTrans.filter((o: any) => Number(o.year) === currentYear);
      const facComp = compilatioRecords.filter(
        (r: any) => normalizeUnisimonFaculty(r.faculty, '', { fallback: '' }) === facName
      );
      const facMentoring = mentoringSessions.filter(
        (s: any) => normalizeUnisimonFaculty(s.researcher_faculty, '', { fallback: '' }) === facName
      );
      const facJornadas = jornadaParticipants.filter(
        (p: any) => normalizeUnisimonFaculty(p.facultad, '', { fallback: '' }) === facName
      );
      const facBooks = books.filter((b: any) => facIdToName.get(b.faculty_id) === facName);

      const totalInvestmentCOP = facDocentes.reduce(
        (s: number, d: any) => s + getDocenteMetrics(d).totalInvestmentCOP,
        0
      );
      const apcCopTotal = facApc.reduce((s: number, p: any) => s + (Number(p.valor_pagado_pesos) || 0), 0);
      const apcScopusIndexed = facApc.filter((p: any) => p.en_scopus).length;
      const apcCitations = facApc.reduce((s: number, p: any) => s + (Number(p.scopus_cited_by) || 0), 0);

      const services2025 = facApc2025.length + facTrans2025.length;
      const services2026 = facApc2026.length + facTrans2026.length;

      return {
        ...acct,
        accessCode: credOverrides[acct.id]?.accessCode || acct.accessCode,
        docentesCount: facDocentes.length,
        docentesWithInvestment: facDocentes.filter((d: any) => getDocenteMetrics(d).totalInvestmentCOP > 0).length,
        docentesWithScopusId: facDocentes.filter((d: any) => Boolean(d.scopusAuthorId)).length,
        totalInvestmentCOP,
        apc: {
          total: facApc.length,
          copTotal: apcCopTotal,
          scopusIndexed: apcScopusIndexed,
          scopusPct: facApc.length ? Math.round((apcScopusIndexed / facApc.length) * 100) : 0,
          citations: apcCitations,
          y2025: facApc2025.length,
          y2026: facApc2026.length,
          yoyPct: pctChange(facApc2026.length, facApc2025.length),
          recent: facApc.slice(0, 20),
        },
        translations: {
          total: facTrans.length,
          usdTotal: Math.round(facTrans.reduce((s: number, o: any) => s + (Number(o.fee_usd) || 0), 0) * 100) / 100,
          y2025: facTrans2025.length,
          y2026: facTrans2026.length,
          yoyPct: pctChange(facTrans2026.length, facTrans2025.length),
          recent: facTrans.slice(0, 20),
        },
        compilatioCount: facComp.length,
        mentoringCount: facMentoring.length,
        jornadas: {
          participants: facJornadas.length,
          certified: facJornadas.filter((p: any) => p.cumpleCertificacion).length,
        },
        booksCount: facBooks.length,
        booksFromDocentes: facDocentes.reduce((s: number, d: any) => s + getDocenteMetrics(d).booksTotal, 0),
        yoy: {
          services2025,
          services2026,
          yoyPct: pctChange(services2026, services2025),
        },
        topDocentes: [...facDocentes]
          .map((d: any) => ({ ...d, metrics: getDocenteMetrics(d) }))
          .sort((a: any, b: any) => (b.metrics?.totalInvestmentCOP || 0) - (a.metrics?.totalInvestmentCOP || 0))
          .slice(0, 25),
      };
    });

    const facAvgInvestment = avg(rawFaculties.map(f => f.totalInvestmentCOP));
    const facAvgServices2026 = avg(rawFaculties.map(f => f.yoy.services2026));
    const faculties360 = rawFaculties.map(f => ({
      ...f,
      vsFacultyMeanInvestmentPct: facAvgInvestment
        ? Math.round(((f.totalInvestmentCOP - facAvgInvestment) / facAvgInvestment) * 100)
        : 0,
      vsFacultyMeanServices2026Pct: facAvgServices2026
        ? Math.round(((f.yoy.services2026 - facAvgServices2026) / facAvgServices2026) * 100)
        : 0,
    }));

    // 5. Department-wide Year-over-Year Summary (`2026 vs 2025`)
    const departmentYoY = {
      apc2025: apcPayments.filter((p: any) => Number(p.year) === prevYear).length,
      apc2026: apcPayments.filter((p: any) => Number(p.year) === currentYear).length,
      apcCop2025: apcPayments
        .filter((p: any) => Number(p.year) === prevYear)
        .reduce((s: number, p: any) => s + (Number(p.valor_pagado_pesos) || 0), 0),
      apcCop2026: apcPayments
        .filter((p: any) => Number(p.year) === currentYear)
        .reduce((s: number, p: any) => s + (Number(p.valor_pagado_pesos) || 0), 0),
      translations2025: activeTranslations.filter((o: any) => Number(o.year) === prevYear).length,
      translations2026: activeTranslations.filter((o: any) => Number(o.year) === currentYear).length,
      mentoring2025: mentoringSessions.filter((s: any) => String(s.session_date || '').startsWith(String(prevYear))).length,
      mentoring2026: mentoringSessions.filter((s: any) => String(s.session_date || '').startsWith(String(currentYear))).length,
      compilatio2026: compilatioRecords.length,
      certificates2026: certificates.length,
      ojsArticles2025: totalOjsAllJournals.articles2025,
      ojsArticles2026: totalOjsAllJournals.articles2026,
    };

    // 6. Optional Personalized Single-Detail Lookup for `/mi-panel`
    const targetType = url.searchParams.get('targetType'); // 'docente' | 'team' | 'faculty'
    const targetId = url.searchParams.get('targetId');

    let resolvedDocenteDetail: any = null;
    const callerProfile = profiles.find((p: any) => p.id === user.id);
    const callerTeamCanonical = resolveCanonicalTeamMember(user.email);
    const callerAppRole = normalizeAppRole(
      callerProfile?.role ||
        callerProfile?.app_role ||
        user.app_metadata?.app_role ||
        user.user_metadata?.app_role ||
        callerTeamCanonical?.appRole ||
        'investigador',
    );
    const isTeamAdmin = callerAppRole === 'admin' || callerAppRole === 'vicerrector';
    const isSupervisor = callerAppRole === 'admin' || callerAppRole === 'vicerrector';
    const canSeeDocenteMoney = canViewProfessorFinancialInvestment(callerAppRole);

    // Security Guard: non-supervisors (including director) ONLY receive their own docente/faculty/team scope in /mi-panel
    const requestedDocenteQuery =
      isSupervisor && targetType === 'docente' && targetId
        ? targetId
        : callerAppRole === 'investigador' ||
            callerAppRole === 'dir_biblioteca' ||
            callerAppRole === 'directora_metrik' ||
            callerAppRole === 'editor_jefe' ||
            callerAppRole === 'director' ||
            callerAppRole === 'vicerrector'
          ? callerProfile?.doc_id || callerTeamCanonical?.cedula || user.user_metadata?.doc_id || user.email
          : null;

    if (requestedDocenteQuery) {
      const qClean = String(requestedDocenteQuery).trim().toLowerCase();
      const qDigits = qClean.replace(/\D/g, '');
      const foundDocente =
        allDocentes.find(
          (d: any) =>
            d.id === requestedDocenteQuery ||
            (qDigits.length >= 5 && String(d.docId || '').replace(/\D/g, '') === qDigits) ||
            (d.email && d.email.toLowerCase() === qClean) ||
            normStr(d.name) === normStr(requestedDocenteQuery)
        ) || null;

      if (foundDocente) {
        const dFac = faculties360.find(f => f.facultyName === foundDocente.faculty) || null;
        const avgPerDocenteInFac =
          dFac && dFac.docentesCount > 0 ? Math.round(dFac.totalInvestmentCOP / dFac.docentesCount) : 0;
        const myCerts = certificates.filter(
          (c: any) =>
            (foundDocente.docId && String(c.recipient_cedula || '').replace(/\D/g, '') === String(foundDocente.docId).replace(/\D/g, '')) ||
            normStr(c.recipient_name).includes(normStr(foundDocente.name)) ||
            normStr(c.requester_name).includes(normStr(foundDocente.name))
        );
        const myMentoringSessions = mentoringSessions.filter(
          (s: any) =>
            normStr(s.researcher_name) === normStr(foundDocente.name) ||
            (foundDocente.email && normStr(s.researcher_email) === normStr(foundDocente.email))
        );
        const myJornadas = jornadaParticipants.filter(
          (p: any) =>
            (foundDocente.docId && String(p.documento || '').replace(/\D/g, '') === String(foundDocente.docId).replace(/\D/g, '')) ||
            normStr(p.nombre) === normStr(foundDocente.name)
        );
        const myTracedArticles = tracedArticles.filter(
          (a: any) =>
            (foundDocente.docId && String(a.docId || '').replace(/\D/g, '') === String(foundDocente.docId).replace(/\D/g, '')) ||
            normStr(a.authorName) === normStr(foundDocente.name)
        );

        const rawMetrics = getDocenteMetrics(foundDocente);
        const safeMetrics = canSeeDocenteMoney
          ? rawMetrics
          : {
              ...rawMetrics,
              totalInvestmentCOP: 0,
              apcTotalCOP: 0,
              translationsTotalUSD: 0,
              translationsTotalCOP: 0,
              booksTotalCOP: 0,
            };
        const rawApcItems = foundDocente.apc?.items || foundDocente.apcItems || [];
        const rawTransItems = foundDocente.translations?.items || foundDocente.translationItems || [];
        const rawBookItems = (foundDocente.books?.items || foundDocente.bookItems || []).map((b: any) => ({
          ...b,
          role: Array.isArray(b.roles) ? b.roles.join(', ') : (b.role || 'Autor'),
          repositoryUrl: b.bongaUrl || b.repositoryUrl || null,
        }));

        resolvedDocenteDetail = {
          ...foundDocente,
          ...(canSeeDocenteMoney
            ? {}
            : {
                totals: foundDocente.totals
                  ? { ...foundDocente.totals, totalInvestmentCOP: 0 }
                  : undefined,
                apc: foundDocente.apc
                  ? { ...foundDocente.apc, totalCOP: 0, items: undefined }
                  : undefined,
                translations: foundDocente.translations
                  ? { ...foundDocente.translations, totalUSD: 0, totalCOP: 0, items: undefined }
                  : undefined,
                books: foundDocente.books
                  ? { ...foundDocente.books, proRataCostCOP: 0, items: undefined }
                  : undefined,
              }),
          mincienciasCategory: foundDocente.categoryMinciencias || foundDocente.mincienciasCategory || '',
          metrics: safeMetrics,
          apcItems: canSeeDocenteMoney
            ? rawApcItems
            : rawApcItems.map((item: any) => ({
                ...item,
                cop: null,
                valor_pagado_pesos: undefined,
                usd: undefined,
              })),
          translationItems: canSeeDocenteMoney
            ? rawTransItems
            : rawTransItems.map((item: any) => ({
                ...item,
                usd: null,
                cop: null,
                fee_usd: undefined,
              })),
          bookItems: canSeeDocenteMoney
            ? rawBookItems
            : rawBookItems.map((b: any) => ({
                ...b,
                proRataCostCOP: null,
                totalBookCostCOP: null,
              })),
          facultyBenchmark: {
            facultyName: foundDocente.faculty,
            avgInvestmentPerDocenteCOP: canSeeDocenteMoney ? avgPerDocenteInFac : null,
            assignedProfessionalName: dFac?.assignedProfessionalName || 'Departamento de Publicaciones',
            assignedProfessionalEmail: dFac?.assignedProfessionalEmail || 'dptopublicaciones@unisimon.edu.co',
          },
          certificatesList: myCerts,
          mentoringList: myMentoringSessions,
          jornadasList: myJornadas,
          tracedArticlesList: canSeeDocenteMoney
            ? myTracedArticles
            : myTracedArticles.map((a: any) => sanitizeScientificArticleFinancials(a)),
        };
      }
    }

    // Compact docentes selector list for Admin "Ver Panel Como..."
    const docentesDirectoryCompact = allDocentes.map((d: any) => {
      const m = getDocenteMetrics(d);
      return {
        id: d.id,
        name: d.name,
        docId: d.docId,
        email: d.email,
        faculty: d.faculty,
        totalInvestmentCOP: m.totalInvestmentCOP,
        apcCount: m.apcCount,
        translationsCount: m.translationsCount,
        booksTotal: m.booksTotal,
      };
    });

    const callerTeamMemberId = resolveCanonicalTeamMember(user.email)?.id || null;
    const callerFacultyName =
      callerProfile?.canonical_faculty || user.user_metadata?.canonical_faculty || null;

    // Enforce strict server-side data scoping by role:
    // - Evaluación individual del equipo editorial (teamMembers / SLA): 100% exclusiva de Jefatura (admin) y Vicerrectoría
    const scopedTeamMembers = isTeamAdmin
      ? enrichedMembers
      : callerAppRole === 'investigador' ||
          callerAppRole === 'dir_biblioteca' ||
          callerAppRole === 'directora_metrik' ||
          callerAppRole === 'decano_facultad' ||
          callerAppRole === 'director'
        ? []
        : enrichedMembers.filter(m => m.id === callerTeamMemberId || m.email.toLowerCase() === (user.email || '').toLowerCase());

    const scopedFaculties = isSupervisor
      ? faculties360
      : callerAppRole === 'decano_facultad'
        ? faculties360.filter(f => f.facultyName === callerFacultyName)
        : [];

    const scopedDocentesCompact = isSupervisor ? docentesDirectoryCompact : [];

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      currentYear,
      prevYear,
      caller: {
        id: user.id,
        email: user.email,
        appRole: callerAppRole,
        docId: callerTeamCanonical?.cedula || user.user_metadata?.doc_id || null,
        canonicalFaculty: callerFacultyName,
        teamMemberId: callerTeamMemberId,
      },
      groupMeans: isTeamAdmin || ['editor_revista', 'editor_libros', 'gestor_mentoria', 'asistente', 'admin_ojs'].includes(callerAppRole) ? groupMeans : null,
      slaSummary: isTeamAdmin ? slaEngine.departmentSlaSummary : null,
      slaPolicies: slaPoliciesDb || [],
      roleProfiles: isTeamAdmin ? roleProfilesDb || [] : [],
      historicalBaselines: isTeamAdmin ? baselinesDb || [] : [],
      departmentYoY: isSupervisor ? departmentYoY : null,
      teamMembers: scopedTeamMembers,
      faculties360: scopedFaculties,
      journalsSummary: isSupervisor ? allJournalsSummary : [],
      docentesDirectoryCompact: scopedDocentesCompact,
      resolvedDocenteDetail,
    });
  } catch (err: any) {
    console.error('[GET /api/team-360] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Error calculando rendimiento 360° del equipo' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const admin = getAdminClient();
    const { data: callerProfile } = await admin
      .from('user_profiles')
      .select('role, active')
      .eq('id', user.id)
      .single();

    if (!callerProfile || callerProfile.active === false || callerProfile.role !== 'admin') {
      return NextResponse.json({ error: 'Solo el Administrador puede actualizar credenciales maestras.' }, { status: 403 });
    }

    const body = await req.json();
    const overrides = await loadCredentialOverrides(admin);

    if (body.action === 'update_member_cedula') {
      const memberId = String(body.memberId || '').trim();
      const cedula = String(body.cedula || '').replace(/\D/g, '');
      const applyAsPassword = Boolean(body.applyAsPassword);

      const member = PUBLICACIONES_TEAM_MASTER.find(m => m.id === memberId);
      if (!member) {
        return NextResponse.json({ error: 'Integrante no encontrado' }, { status: 404 });
      }
      await admin.from('editorial_staff').update({ cedula: cedula || null, updated_at: new Date().toISOString() }).eq('id', memberId);
      await admin.from('team_credential_overrides').upsert(
        {
          target_id: memberId,
          account_kind: 'equipo',
          cedula: cedula || null,
          updated_by: user.email || 'admin',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'target_id' }
      );

      if (process.env.SUPABASE_SERVICE_ROLE_KEY && cedula.length >= 5) {
        const allUsers = await listAllAuthUsers(admin);
        const authUser = allUsers.find(
          (u: any) => (u.email || '').toLowerCase() === member.email.toLowerCase()
        );
        if (authUser) {
          const safePwd = cedula.length >= 6 ? cedula : `USB-${cedula.padStart(5, '0')}`;
          await admin.auth.admin.updateUserById(authUser.id, {
            ...(applyAsPassword ? { password: safePwd } : {}),
            user_metadata: {
              ...(authUser.user_metadata || {}),
              doc_id: cedula,
              ...(applyAsPassword ? { custom_password_changed: false } : {}),
            },
          });
        }
      }

      invalidateServerCache();
      return NextResponse.json({ ok: true, memberId, cedula });
    }

    if (body.action === 'update_faculty_code') {
      const facultyId = String(body.facultyId || '').trim();
      const accessCode = String(body.accessCode || '').trim();
      const fac = OFFICIAL_FACULTY_ACCOUNTS.find(f => f.id === facultyId);
      if (!fac || accessCode.length < 4) {
        return NextResponse.json({ error: 'Facultad o código inválido' }, { status: 400 });
      }
      await admin.from('team_credential_overrides').upsert(
        {
          target_id: facultyId,
          account_kind: 'facultad',
          access_code: accessCode,
          updated_by: user.email || 'admin',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'target_id' }
      );

      if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
        const allUsers = await listAllAuthUsers(admin);
        const authUser = allUsers.find(
          (u: any) => (u.email || '').toLowerCase() === fac.email.toLowerCase()
        );
        if (authUser) {
          const safePwd = accessCode.length >= 6 ? accessCode : `USB-${accessCode.padStart(5, '0')}`;
          await admin.auth.admin.updateUserById(authUser.id, {
            password: safePwd,
            user_metadata: {
              ...(authUser.user_metadata || {}),
              doc_id: accessCode,
              custom_password_changed: false,
            },
          });
        }
      }

      invalidateServerCache();
      return NextResponse.json({ ok: true, facultyId, accessCode });
    }

    if (body.action === 'update_sla_policy') {
      const serviceKey = String(body.service_key || '').trim();
      const maxDays = Math.max(1, Number(body.max_days || 3));
      const mode = body.day_counting_mode === 'calendar_days' ? 'calendar_days' : 'business_days';
      const targetPct = Math.min(100, Math.max(50, Number(body.target_compliance_pct || 90)));

      const { error: slaErr } = await admin
        .from('editorial_sla_policies')
        .update({
          max_days: maxDays,
          day_counting_mode: mode,
          target_compliance_pct: targetPct,
          updated_by: user.email || 'admin',
          updated_at: new Date().toISOString(),
        })
        .eq('service_key', serviceKey);

      if (slaErr) return NextResponse.json({ error: slaErr.message }, { status: 500 });
      invalidateServerCache();
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'update_role_profile') {
      const profileKey = String(body.profile_key || '').trim();
      const kpis = Array.isArray(body.kpis) ? body.kpis : [];
      if (!profileKey || kpis.length === 0) {
        return NextResponse.json({ error: 'Perfil o matriz de KPIs inválida' }, { status: 400 });
      }
      const { error: rpErr } = await admin
        .from('editorial_role_profiles')
        .update({
          kpis,
          updated_by: user.email || 'admin',
          updated_at: new Date().toISOString(),
        })
        .eq('profile_key', profileKey);

      if (rpErr) return NextResponse.json({ error: rpErr.message }, { status: 500 });
      invalidateServerCache();
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'update_historical_baseline') {
      const staffId = String(body.staff_id || '').trim();
      if (!staffId) return NextResponse.json({ error: 'Integrante inválido' }, { status: 400 });
      const { error: blErr } = await admin.from('team_historical_baselines').upsert(
        {
          staff_id: staffId,
          year: 2025,
          mentoring_baseline: Math.max(0, Number(body.mentoring_baseline || 0)),
          compilatio_baseline: Math.max(0, Number(body.compilatio_baseline || 0)),
          certificates_baseline: Math.max(0, Number(body.certificates_baseline || 0)),
          notes: body.notes ? String(body.notes).trim() : null,
          updated_by: user.email || 'admin',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'staff_id' }
      );
      if (blErr) return NextResponse.json({ error: blErr.message }, { status: 500 });
      invalidateServerCache();
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Acción no reconocida' }, { status: 400 });
  } catch (err: any) {
    console.error('[POST /api/team-360] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error guardando credencial' }, { status: 500 });
  }
}
