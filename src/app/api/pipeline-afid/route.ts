import { NextRequest, NextResponse } from 'next/server';
import { fetchAllPgRows, getRelationalAdminClient } from '@/lib/docentesRelationalEngine';
import { elsevierFetchJson } from '@/lib/liveDataEngine';
import { OFFICIAL_UNISIMON_FACULTIES } from '@/lib/unisimonFaculties';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { getOrComputeServerCache, invalidateServerCache } from '@/lib/fastModuleCache';
import { PUBLICACIONES_TEAM_MASTER } from '@/lib/unisimonTeamMaster';

const READ_ROLES = new Set([
  'admin',
  'vicerrector',
  'director',
  'directora_metrik',
  'coord_proyectos',
  'dir_biblioteca',
  'editor_libros',
  'editor_revista',
  'admin_ojs',
  'asistente',
  'apoyo_metrik',
  'decano_facultad',
]);
const EDIT_ROLES = new Set([
  'admin',
  'coord_proyectos',
  'dir_biblioteca',
  'editor_libros',
  'editor_revista',
  'asistente',
]);

function isExcludedApc(status?: string | null): boolean {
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

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (!caller.active) {
      return NextResponse.json({ error: 'Cuenta inactiva' }, { status: 403 });
    }

    const effectiveRole = caller.role;

    if (!READ_ROLES.has(effectiveRole)) {
      return NextResponse.json({ error: 'Acceso restringido al equipo editorial y directivo.' }, { status: 403 });
    }

    const admin = getRelationalAdminClient();
    const facultyScope = effectiveRole === 'decano_facultad' ? caller.canonicalFaculty : null;
    const forceRefresh = new URL(req.url).searchParams.get('refresh') === '1';

    const cachedData = await getOrComputeServerCache(
      'pipeline-afid-v4',
      facultyScope || 'ALL',
      async () => {
        const [dossiersAll, recoveriesAll, apcAll, staffRows] = await Promise.all([
      fetchAllPgRows<any>(
        admin,
        'manuscript_dossiers',
        'id, article_code, year, origin_kind, author_name, doc_id, faculty_name, campus, assigned_staff_id, title, journal_name, quartile, apc_cost_cop, translation_cost_usd, has_similarity, has_translation, has_apc, in_scopus, has_unisimon_afid, scopus_eid, scopus_doi, scopus_citations, pipeline_stage'
      ),
      fetchAllPgRows<any>(
        admin,
        'scopus_afid_recoveries',
        '*',
        { column: 'year', ascending: false }
      ),
      fetchAllPgRows<any>(
        admin,
        'apc_payments',
        'id, year, investigador, cedula, facultad, articulo, revista, issn, cuartil, valor_pagado_pesos, es_proyectado, estado_final, estado_solicitud, fecha_pago, fecha_autorizacion, en_scopus, en_scopus_afid_unisimon, scopus_eid, scopus_doi, scopus_cited_by, payload'
      ),
      fetchAllPgRows<any>(admin, 'editorial_staff', 'id, canonical_name, short_name, email'),
    ]);

    const staffMap = new Map<string, any>(staffRows.map((s) => [s.id, s]));
    const apcById = new Map<string, any>(apcAll.map((a) => [a.id, a]));

    // Build reusable journal audit lookup across apcAll payloads (by sourceId, compact ISSN, or normalized title)
    const journalAuditByIssn = new Map<string, any>();
    const journalAuditByTitle = new Map<string, any>();
    for (const row of apcAll) {
      const ja = row?.payload?.scopus_journal_audit;
      if (!ja) continue;
      for (const ii of Array.isArray(ja.issns) ? ja.issns : []) {
        const clean = String(ii).replace(/[^0-9Xx]/g, '').toUpperCase();
        if (clean) journalAuditByIssn.set(clean, ja);
      }
      const rawTitleKey = String(row.revista || '').trim().toLowerCase();
      if (rawTitleKey) journalAuditByTitle.set(rawTitleKey, ja);
      const offTitleKey = String(ja.officialTitle || '').trim().toLowerCase();
      if (offTitleKey) journalAuditByTitle.set(offTitleKey, ja);
    }

    const extractNormalizedIssns = (raw?: string | null): string[] => {
      if (!raw) return [];
      const matches = String(raw).toUpperCase().replace(/\s*-\s*/g, '-').match(/\b\d{4}-?\d{3}[\dX]\b|\b\d{7}[\dX]\b/g) || [];
      const out = new Set<string>();
      for (const m of matches) {
        let c = m.replace(/[^0-9X]/g, '');
        if (c.length === 7) c = '0' + c;
        if (c.length === 8) out.add(c);
      }
      return Array.from(out);
    };

    const dossiers = facultyScope
      ? dossiersAll.filter((d) => d.faculty_name === facultyScope)
      : dossiersAll;

    const defaultCoordProyectosEmail =
      PUBLICACIONES_TEAM_MASTER.find(
        (m) => m.active && m.appRole === 'coord_proyectos',
      )?.email || null;
    const apcScopedRecoveries = recoveriesAll.filter(
      (r) => r.origin_scope !== 'PRODUCCION_SIN_APC'
    );
    const recoveries = (facultyScope
      ? apcScopedRecoveries.filter((r) => r.faculty_name === facultyScope)
      : apcScopedRecoveries
    )
      .map((r) => {
        const st = r.assigned_staff_id ? staffMap.get(r.assigned_staff_id) : null;
        const linkedApc = r.apc_payment_id ? apcById.get(r.apc_payment_id) : null;
        const afidAudit = linkedApc?.payload?.scopus_afid_audit || null;
        const cleanDoi = String(r.scopus_doi || '').replace(/^https?:\/\/doi\.org\//i, '').trim().toLowerCase();
        const profAff = String(afidAudit?.authorCurrentProfileAffiliation || '');
        const profileHealth =
          profAff.includes('60106970') || profAff.includes('60112687')
            ? 'UNISIMON_OK'
            : profAff.includes('60026438')
              ? 'USB_CARACAS'
              : 'OTRA_EXTERNA';
        const issueCategory =
          afidAudit?.issueType === 'HOMONIMIA_USB_VENEZUELA'
            ? 'HOMONIMIA_USB_VENEZUELA'
            : 'AFID_TEMPORAL';
        return {
          ...r,
          paid_cop: Number(r.paid_cop || 0),
          citations: Number(r.citations || 0),
          assigned_staff_name: st?.short_name || st?.canonical_name || 'Coordinación APC',
          assigned_staff_email: st?.email || defaultCoordProyectosEmail,
          scopus_author_id: afidAudit?.scopusAuthorId || linkedApc?.payload?.scopus_author_id || null,
          scopus_afid_audit: afidAudit,
          isMdpi: cleanDoi.startsWith('10.3390/'),
          profileHealth,
          issueCategory,
        };
      })
      .sort((a, b) => b.year - a.year || b.paid_cop - a.paid_cop);

    const validApc = apcAll.filter(
      (p) =>
        !isExcludedApc(p.estado_final) &&
        !isExcludedApc(p.estado_solicitud) &&
        (!facultyScope || p.facultad === facultyScope)
    );
    const executedApc = validApc.filter((p) => !p.es_proyectado);
    const executedConsolidatedAfid = executedApc.filter((p) => p.en_scopus && p.en_scopus_afid_unisimon);

    const pendingScopusWatchlist = executedApc
      .filter((p) => !p.en_scopus)
      .map((p) => {
        let ja = p?.payload?.scopus_journal_audit || null;
        if (!ja) {
          for (const ii of extractNormalizedIssns(p.issn)) {
            if (journalAuditByIssn.has(ii)) {
              ja = journalAuditByIssn.get(ii);
              break;
            }
          }
          if (!ja && p.revista) {
            ja = journalAuditByTitle.get(String(p.revista).trim().toLowerCase()) || null;
          }
        }
        const payYear = Number(p.year || 0);
        const rawPayDate = p.fecha_pago || p.fecha_autorizacion || null;
        const effectivePayDate = String(rawPayDate || `${payYear}-12-31`).slice(0, 10);
        const cutoffDate =
          ja?.latestScopusDocDate || (ja?.coverageEndYear ? `${ja.coverageEndYear}-12-31` : null);
        const paidAfterCutoff = Boolean(
          ja?.status === 'DESCONTINUADA_SCOPUS' && cutoffDate && effectivePayDate > cutoffDate
        );
        const isF1000 = /f1000/i.test(String(ja?.officialTitle || p.revista || ''));
        let forensicBucket = 'NO_SCOPUS_O_LIBRO';
        if (ja?.status === 'VIGENTE_SCOPUS') {
          if (ja.hijackAlert) forensicBucket = 'ALERTA_CLONACION';
          else if (isF1000) forensicBucket = 'OPEN_PEER_REVIEW';
          else if (payYear >= 2025) forensicBucket = 'TRANSITO_RECIENTE';
          else forensicBucket = 'REZAGADO_VIGENTE';
        } else if (ja?.status === 'DESCONTINUADA_SCOPUS') {
          forensicBucket = paidAfterCutoff ? 'DESCONTINUADA_TRAS_CORTE' : 'DESCONTINUADA_ANTES_CORTE';
        }
        return {
          id: p.id,
          year: payYear,
          authorName: p.investigador,
          cedula: p.cedula,
          faculty: p.facultad,
          title: p.articulo,
          journal: p.revista,
          issn: p.issn,
          quartile: p.cuartil || 'S/C',
          paidCOP: Number(p.valor_pagado_pesos || 0),
          paidDate: rawPayDate,
          cutoffDate,
          paidAfterCutoff,
          forensicBucket,
          status: p.estado_final || 'PAGADA',
          journalAudit: ja,
        };
      })
      .sort((a, b) => (b.year || 0) - (a.year || 0) || b.paidCOP - a.paidCOP);

    // Aggregate journal status breakdown across pendingScopusWatchlist
    const journalGroupMap = new Map<string, {
      key: string;
      officialTitle: string;
      publisher: string | null;
      issns: string[];
      sourceId: string | null;
      scopusSourceUrl: string | null;
      status: string;
      discontinuedDateLabel: string | null;
      latestScopusDocDate: string | null;
      coverageStartYear: number | null;
      coverageEndYear: number | null;
      citeScoreCurrent: string | null;
      citeScoreTracker: string | null;
      citeScoreTrackerYear: number | null;
      statusReason: string | null;
      hijackAlert: string | null;
      articlesCount: number;
      paidAfterCutoffCount: number;
      paidBeforeCutoffCount: number;
      totalCOP: number;
      years: number[];
      faculties: string[];
      forensicBuckets: string[];
    }>();

    for (const item of pendingScopusWatchlist) {
      const ja = item.journalAudit;
      const gKey = ja?.sourceId || ja?.officialTitle || String(item.journal || 'Sin revista').trim();
      const st = ja?.status || 'SIN_VERIFICAR';
      if (!journalGroupMap.has(gKey)) {
        journalGroupMap.set(gKey, {
          key: gKey,
          officialTitle: ja?.officialTitle || item.journal || 'Sin revista',
          publisher: ja?.publisher || null,
          issns: Array.isArray(ja?.issns) && ja.issns.length > 0 ? ja.issns : extractNormalizedIssns(item.issn).map((x) => `${x.slice(0, 4)}-${x.slice(4)}`),
          sourceId: ja?.sourceId || null,
          scopusSourceUrl: ja?.scopusSourceUrl || null,
          status: st,
          discontinuedDateLabel: ja?.discontinuedDateLabel || null,
          latestScopusDocDate: ja?.latestScopusDocDate || null,
          coverageStartYear: ja?.coverageStartYear ?? null,
          coverageEndYear: ja?.coverageEndYear ?? null,
          citeScoreCurrent: ja?.citeScoreCurrent || null,
          citeScoreTracker: ja?.citeScoreTracker || null,
          citeScoreTrackerYear: ja?.citeScoreTrackerYear ?? null,
          statusReason: ja?.statusReason || null,
          hijackAlert: ja?.hijackAlert || null,
          articlesCount: 0,
          paidAfterCutoffCount: 0,
          paidBeforeCutoffCount: 0,
          totalCOP: 0,
          years: [],
          faculties: [],
          forensicBuckets: [],
        });
      }
      const grp = journalGroupMap.get(gKey)!;
      grp.articlesCount += 1;
      if (st === 'DESCONTINUADA_SCOPUS') {
        if (item.paidAfterCutoff) grp.paidAfterCutoffCount += 1;
        else grp.paidBeforeCutoffCount += 1;
      }
      grp.totalCOP += item.paidCOP;
      if (item.year && !grp.years.includes(Number(item.year))) {
        grp.years.push(Number(item.year));
        grp.years.sort((a, b) => a - b);
      }
      if (item.faculty && !grp.faculties.includes(item.faculty)) {
        grp.faculties.push(item.faculty);
      }
      if (item.forensicBucket && !grp.forensicBuckets.includes(item.forensicBucket)) {
        grp.forensicBuckets.push(item.forensicBucket);
      }
    }

    const pendingJournalSummary = Array.from(journalGroupMap.values()).sort((a, b) => {
      if (a.status !== b.status) {
        const order: Record<string, number> = {
          DESCONTINUADA_SCOPUS: 1,
          VIGENTE_SCOPUS: 2,
          NO_INDEXADA_SCOPUS: 3,
          CAPITULO_LIBRO: 4,
          SIN_VERIFICAR: 5,
        };
        return (order[a.status] || 9) - (order[b.status] || 9);
      }
      if (a.status === 'DESCONTINUADA_SCOPUS') {
        return String(b.latestScopusDocDate || '').localeCompare(String(a.latestScopusDocDate || ''));
      }
      return b.totalCOP - a.totalCOP;
    });

    const discontinuedWatchItems = pendingScopusWatchlist.filter((p) => p.journalAudit?.status === 'DESCONTINUADA_SCOPUS');
    const activeWatchItems = pendingScopusWatchlist.filter((p) => p.journalAudit?.status === 'VIGENTE_SCOPUS');
    const nonScopusWatchItems = pendingScopusWatchlist.filter(
      (p) => p.journalAudit?.status !== 'DESCONTINUADA_SCOPUS' && p.journalAudit?.status !== 'VIGENTE_SCOPUS'
    );

    // Funnel & Cross-Service Metrics
    const withSimilarity = dossiers.filter((d) => d.has_similarity).length;
    const withTranslation = dossiers.filter((d) => d.has_translation).length;
    const withApc = dossiers.filter((d) => d.has_apc).length;
    const multiService = dossiers.filter(
      (d) => (d.has_similarity ? 1 : 0) + (d.has_translation ? 1 : 0) + (d.has_apc ? 1 : 0) >= 2
    );
    const inScopusDossiers = dossiers.filter((d) => d.in_scopus);
    const inScopusWithAfid = inScopusDossiers.filter((d) => d.has_unisimon_afid);
    const q1q2Published = inScopusDossiers.filter((d) => d.quartile === 'Q1' || d.quartile === 'Q2').length;

    const activeMissingAfid = recoveries.filter(
      (r) => r.recovery_status !== 'RECUPERADO_VERIFICADO' && r.recovery_status !== 'DESCARTADO_EXTERNO'
    );
    const recoveredAfid = recoveries.filter((r) => r.recovery_status === 'RECUPERADO_VERIFICADO');

    const byFaculty = OFFICIAL_UNISIMON_FACULTIES.filter((f) => !facultyScope || f === facultyScope).map((fac) => {
      const fd = dossiers.filter((d) => d.faculty_name === fac);
      const fPub = fd.filter((d) => d.in_scopus);
      const fQ1Q2 = fPub.filter((d) => d.quartile === 'Q1' || d.quartile === 'Q2').length;
      const fMissingAfid = activeMissingAfid.filter((r) => r.faculty_name === fac).length;
      const fPendingScopus = pendingScopusWatchlist.filter((p) => p.faculty === fac).length;
      return {
        faculty: fac,
        dossiers: fd.length,
        similarity: fd.filter((d) => d.has_similarity).length,
        translations: fd.filter((d) => d.has_translation).length,
        apc: fd.filter((d) => d.has_apc).length,
        scopusPublished: fPub.length,
        q1q2Count: fQ1Q2,
        q1q2Pct: fPub.length > 0 ? Math.round((fQ1Q2 / fPub.length) * 1000) / 10 : 0,
        pendingScopus: fPendingScopus,
        missingAfid: fMissingAfid,
      };
    });

    const years = Array.from(new Set(dossiers.map((d) => Number(d.year)).filter((y) => y >= 2020))).sort((a, b) => a - b);
    const byYear = years.map((yr) => {
      const yd = dossiers.filter((d) => Number(d.year) === yr);
      return {
        year: yr,
        similarity: yd.filter((d) => d.has_similarity).length,
        translations: yd.filter((d) => d.has_translation).length,
        apc: yd.filter((d) => d.has_apc).length,
        scopusPublished: yd.filter((d) => d.in_scopus).length,
        scopusWithAfid: yd.filter((d) => d.in_scopus && d.has_unisimon_afid).length,
      };
    });

        return {
          updatedAt: new Date().toISOString(),
          funnel: {
            totalUnifiedDossiers: dossiers.length,
            withSimilarity,
            withTranslation,
            withApc,
            multiServiceCount: multiService.length,
            inScopusCount: inScopusDossiers.length,
            inScopusWithAfidCount: inScopusWithAfid.length,
            apcToScopusConversionPct:
              withApc > 0 ? Math.round((inScopusDossiers.length / withApc) * 1000) / 10 : 0,
            q1q2PublishedCount: q1q2Published,
            q1q2SharePct:
              inScopusDossiers.length > 0 ? Math.round((q1q2Published / inScopusDossiers.length) * 1000) / 10 : 0,
            pendingScopusCount: pendingScopusWatchlist.length,
            pendingScopusCOP: pendingScopusWatchlist.reduce((s, p) => s + p.paidCOP, 0),
            pendingDiscontinuedArticlesCount: discontinuedWatchItems.length,
            pendingDiscontinuedJournalsCount: pendingJournalSummary.filter((j) => j.status === 'DESCONTINUADA_SCOPUS').length,
            pendingDiscontinuedCOP: discontinuedWatchItems.reduce((s, p) => s + p.paidCOP, 0),
            pendingActiveArticlesCount: activeWatchItems.length,
            pendingActiveJournalsCount: pendingJournalSummary.filter((j) => j.status === 'VIGENTE_SCOPUS').length,
            pendingActiveCOP: activeWatchItems.reduce((s, p) => s + p.paidCOP, 0),
            pendingNonScopusArticlesCount: nonScopusWatchItems.length,
            pendingNonScopusCOP: nonScopusWatchItems.reduce((s, p) => s + p.paidCOP, 0),
            missingAfidActiveCount: activeMissingAfid.length,
            recoveredAfidCount: recoveredAfid.length,
            atRiskCOP: activeMissingAfid.reduce((s, r) => s + r.paid_cop, 0),
            atRiskCitations: activeMissingAfid.reduce((s, r) => s + r.citations, 0),
            overlapAfidVsPendingCount: activeMissingAfid.filter((r) =>
              pendingScopusWatchlist.some((p) => p.id === r.apc_payment_id)
            ).length,
          },
          apcPortfolio: {
            totalExecutedCount: executedApc.length,
            totalExecutedCOP: executedApc.reduce((s, p) => s + Number(p.valor_pagado_pesos || 0), 0),
            consolidatedAfidCount: executedConsolidatedAfid.length,
            consolidatedAfidCOP: executedConsolidatedAfid.reduce((s, p) => s + Number(p.valor_pagado_pesos || 0), 0),
            consolidatedAfidCitations: executedConsolidatedAfid.reduce((s, p) => s + Number(p.scopus_cited_by || 0), 0),
            missingAfidCount: activeMissingAfid.length,
            missingAfidCOP: activeMissingAfid.reduce((s, r) => s + r.paid_cop, 0),
            missingAfidCitations: activeMissingAfid.reduce((s, r) => s + r.citations, 0),
            pendingActiveCount: activeWatchItems.length,
            pendingActiveCOP: activeWatchItems.reduce((s, p) => s + p.paidCOP, 0),
            pendingClosedOrNonScopusCount: discontinuedWatchItems.length + nonScopusWatchItems.length,
            pendingClosedOrNonScopusCOP:
              discontinuedWatchItems.reduce((s, p) => s + p.paidCOP, 0) +
              nonScopusWatchItems.reduce((s, p) => s + p.paidCOP, 0),
          },
          byFaculty,
          byYear,
          multiServiceItems: multiService
            .sort((a, b) => (b.year || 0) - (a.year || 0) || Number(b.apc_cost_cop || 0) - Number(a.apc_cost_cop || 0))
            .slice(0, 60),
          afidRecoveries: recoveries,
          pendingScopusWatchlist,
          pendingJournalSummary,
        };
      },
      { forceRefresh }
    );

    return NextResponse.json({
      canEdit: EDIT_ROLES.has(effectiveRole),
      ...cachedData,
    });
  } catch (err: any) {
    console.error('[GET /api/pipeline-afid] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Error cargando tubería De Borrador a Scopus' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (!caller.active) return NextResponse.json({ error: 'Cuenta inactiva' }, { status: 403 });

    const admin = getRelationalAdminClient();
    const user = { id: caller.user.id, email: caller.email };
    const effectiveRole = caller.role;

    if (!EDIT_ROLES.has(effectiveRole)) {
      return NextResponse.json({ error: 'Sin permisos para modificar casos de recuperación AF-ID.' }, { status: 403 });
    }

    const body = await req.json();
    const action = String(body?.action || '').trim();
    const nowIso = new Date().toISOString();

    if (action === 'update_recovery') {
      const id = String(body.id || '').trim();
      const status = String(body.recovery_status || '').trim();
      const ticket = body.elsevier_ticket_code !== undefined ? String(body.elsevier_ticket_code || '').trim() || null : undefined;
      const notes = body.notes !== undefined ? String(body.notes || '').trim() || null : undefined;

      const { data: existing, error: exErr } = await admin
        .from('scopus_afid_recoveries')
        .select('*')
        .eq('id', id)
        .single();

      if (exErr || !existing) {
        return NextResponse.json({ error: 'Registro de recuperación no encontrado.' }, { status: 404 });
      }

      const patch: Record<string, any> = {
        recovery_status: status || existing.recovery_status,
        updated_by: user.email || 'staff',
        updated_at: nowIso,
      };
      if (ticket !== undefined) patch.elsevier_ticket_code = ticket;
      if (notes !== undefined) patch.notes = notes;
      if (status === 'NOTIFICADO_AUTOR' && !existing.contacted_at) patch.contacted_at = nowIso;
      if (status === 'RADICADO_ELSEVIER' && !existing.submitted_to_scopus_at) patch.submitted_to_scopus_at = nowIso;
      if (status === 'RECUPERADO_VERIFICADO') patch.verified_at = nowIso;

      const { error: upErr } = await admin.from('scopus_afid_recoveries').update(patch).eq('id', id);
      if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });

      // Propagate recovery across apc_payments and manuscript_dossiers when verified!
      if (status === 'RECUPERADO_VERIFICADO') {
        if (existing.apc_payment_id) {
          const { data: apcRow } = await admin
            .from('apc_payments')
            .select('payload')
            .eq('id', existing.apc_payment_id)
            .maybeSingle();
          const nextPayload = {
            ...(apcRow?.payload || {}),
            en_scopus_afid_unisimon: true,
            estado_publicacion: 'EN_SCOPUS_UNISIMON',
          };
          await admin
            .from('apc_payments')
            .update({ en_scopus_afid_unisimon: true, payload: nextPayload, updated_at: nowIso })
            .eq('id', existing.apc_payment_id);
        }
        if (existing.manuscript_id) {
          await admin
            .from('manuscript_dossiers')
            .update({ has_unisimon_afid: true, pipeline_stage: 'SCOPUS_CON_AFID', updated_at: nowIso })
            .eq('id', existing.manuscript_id);
        }
      }

      invalidateServerCache(['pipeline-afid-v3', 'pipeline-afid-v2', 'pipeline-afid', 'command-center', 'team-360-core']);
      return NextResponse.json({ ok: true });
    }

    if (action === 'verify_live_scopus') {
      const id = String(body.id || '').trim();
      const { data: rec, error: rErr } = await admin
        .from('scopus_afid_recoveries')
        .select('*')
        .eq('id', id)
        .single();
      if (rErr || !rec) {
        return NextResponse.json({ error: 'Caso no encontrado.' }, { status: 404 });
      }

      const cleanDoi = String(rec.scopus_doi || '').replace(/^https?:\/\/doi\.org\//i, '').trim();
      const docFilter = rec.scopus_eid
        ? `EID(${rec.scopus_eid})`
        : cleanDoi
          ? `DOI("${cleanDoi}")`
          : null;

      if (!docFilter) {
        return NextResponse.json({
          ok: false,
          verifiedInScopus: false,
          message: 'Este registro no posee EID ni DOI cargado para consulta directa en Elsevier API.',
        });
      }

      const q = encodeURIComponent(`${docFilter} AND (AF-ID(60106970) OR AF-ID(60112687))`);
      const res = await elsevierFetchJson(`https://api.elsevier.com/content/search/scopus?query=${q}&count=1`);

      if (!res.ok) {
        return NextResponse.json({
          ok: false,
          verifiedInScopus: false,
          message: `No se pudo consultar Elsevier API en este momento (HTTP ${res.status}).`,
        });
      }

      const total = parseInt(String(res.data?.['search-results']?.['opensearch:totalResults'] || '0'), 10) || 0;
      if (total > 0) {
        await admin
          .from('scopus_afid_recoveries')
          .update({
            recovery_status: 'RECUPERADO_VERIFICADO',
            verified_at: nowIso,
            updated_by: user.email || 'elsevier_api',
            updated_at: nowIso,
          })
          .eq('id', id);

        if (rec.apc_payment_id) {
          const { data: apcRow } = await admin
            .from('apc_payments')
            .select('payload')
            .eq('id', rec.apc_payment_id)
            .maybeSingle();
          await admin
            .from('apc_payments')
            .update({
              en_scopus_afid_unisimon: true,
              payload: { ...(apcRow?.payload || {}), en_scopus_afid_unisimon: true, estado_publicacion: 'EN_SCOPUS_UNISIMON' },
              updated_at: nowIso,
            })
            .eq('id', rec.apc_payment_id);
        }
        if (rec.manuscript_id) {
          await admin
            .from('manuscript_dossiers')
            .update({ has_unisimon_afid: true, pipeline_stage: 'SCOPUS_CON_AFID', updated_at: nowIso })
            .eq('id', rec.manuscript_id);
        }

        invalidateServerCache(['pipeline-afid-v3', 'pipeline-afid-v2', 'pipeline-afid', 'command-center', 'team-360-core']);
        return NextResponse.json({
          ok: true,
          verifiedInScopus: true,
          message: '¡Confirmado en vivo en Elsevier Scopus! El artículo ya registra el AF-ID oficial de la Universidad Simón Bolívar.',
        });
      }

      return NextResponse.json({
        ok: true,
        verifiedInScopus: false,
        message: 'Consultado en vivo en Elsevier Scopus: el artículo aún no registra el AF-ID 60106970 / 60112687. Mantener seguimiento ante Scopus Support.',
      });
    }

    return NextResponse.json({ error: 'Acción no válida' }, { status: 400 });
  } catch (err: any) {
    console.error('[POST /api/pipeline-afid] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error procesando solicitud' }, { status: 500 });
  }
}
