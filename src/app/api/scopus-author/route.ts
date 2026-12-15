import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getArticlesServiceClient } from '@/lib/articlesCloudStore';
import { cleanDigits } from '@/lib/docentesRelationalEngine';
import { invalidateServerCache } from '@/lib/fastModuleCache';
import { emitInstitutionalNotification } from '@/lib/notificationsEngine';
import {
  auditExistingResearcherWorksViaDoiOjs,
  computeBibliometricIndices,
  fetchAndPersistAuthorImpactMetrics,
  normalizeTextPlain,
  recomputeResearcherUnisimonMetricsFromDb,
  syncResearcherUnisimonProduction,
  verifyAndIncludeWorkForResearcher,
  type AuthorImpactMetrics,
  type UnifiedVerifiedWork,
  type WorkConfidenceStatus,
} from '@/lib/unisimonProductionVerifier';

const SYNC_TTL_MS = 3 * 24 * 60 * 60 * 1000; // 3 días

async function resolveTargetDocente(reqUser: any, rawQueryId: string, admin: any) {
  const appRole = reqUser.user_metadata?.app_role;
  const isSupervisor =
    appRole === 'admin' ||
    appRole === 'vicerrector' ||
    appRole === 'director' ||
    reqUser.email === 'jorge.navarro@unisimon.edu.co' ||
    reqUser.email === 'luis.ortizo@unisimon.edu.co';

  const effectiveTarget =
    isSupervisor && rawQueryId
      ? rawQueryId
      : reqUser.user_metadata?.doc_id || reqUser.email || rawQueryId;

  const cleanTarget = String(effectiveTarget || '').trim().toLowerCase();
  const targetDigits = cleanDigits(cleanTarget);

  const RES_SELECT =
    'id, doc_id, name, legal_name, email, orcid, scopus_author_id, scopus_author_ids, openalex_author_ids, google_scholar_url, books_snapshot, h_index_scopus, h_index_unisimon, i10_index_unisimon, scopus_docs_total, scopus_citations_total, unisimon_docs_total, unisimon_citations_total, scopus_coauthors_count, scopus_pub_range, h_index_openalex, i10_index_openalex, citedness_2yr, author_metrics_synced_at';

  let docente: any = null;
  if (targetDigits) {
    const { data } = await admin
      .from('researchers')
      .select(RES_SELECT)
      .or(`doc_id.eq.${targetDigits},doc_id_alt.eq.${targetDigits}`)
      .limit(1)
      .maybeSingle();
    docente = data;
  }
  if (!docente && cleanTarget.includes('@')) {
    const { data } = await admin
      .from('researchers')
      .select(RES_SELECT)
      .ilike('email', cleanTarget)
      .limit(1)
      .maybeSingle();
    docente = data;
  }

  // Enrich Google Scholar / ORCID from user_profiles if researcher pasted it in /perfil
  if (docente) {
    let profQuery = admin
      .from('user_profiles')
      .select('id, email, doc_id, google_scholar_url, orcid, onboarding_completed_at, password_changed_at');
    if (docente.email) {
      profQuery = profQuery.ilike('email', docente.email);
    } else if (docente.doc_id) {
      profQuery = profQuery.eq('doc_id', docente.doc_id);
    }
    const { data: userProf } = await profQuery.limit(1).maybeSingle();
    if (userProf) {
      if (userProf.google_scholar_url && !docente.google_scholar_url) {
        docente.google_scholar_url = userProf.google_scholar_url;
        await admin
          .from('researchers')
          .update({ google_scholar_url: userProf.google_scholar_url })
          .eq('id', docente.id);
      }
      if (userProf.orcid && !docente.orcid) {
        docente.orcid = userProf.orcid;
      }
      docente._userProfile = userProf;
    }
  }

  return docente;
}

export async function GET(req: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const url = new URL(req.url);
    const forceRefresh = url.searchParams.get('refresh') === '1';
    const rawQueryId = (url.searchParams.get('docId') || '').trim();
    const admin = getArticlesServiceClient();

    const docente = await resolveTargetDocente(user, rawQueryId, admin);
    if (!docente || !docente.doc_id) {
      return NextResponse.json({
        found: false,
        scopusIds: [],
        openalexIds: [],
        totalResults: 0,
        totalCitations: 0,
        publications: [],
        preprints: [],
        nonScopusWorks: [],
        pendingConfirmationWorks: [],
        excludedItems: [],
        curationMap: {},
      });
    }

    const docId = String(docente.doc_id);

    // Check existing verified works in PostgreSQL
    let { data: verifiedRows } = await admin
      .from('researcher_verified_works')
      .select('*')
      .eq('doc_id', docId)
      .order('pub_year', { ascending: false });

    const latestSyncTs =
      verifiedRows && verifiedRows.length > 0
        ? Math.max(...verifiedRows.map((r: any) => new Date(r.updated_at || 0).getTime()))
        : 0;
    const isStale = !latestSyncTs || Date.now() - latestSyncTs > SYNC_TTL_MS;

    let newlyDiscoveredScopusIds: string[] = [];
    if (forceRefresh || !verifiedRows || verifiedRows.length === 0 || isStale) {
      const syncRes = await syncResearcherUnisimonProduction({ admin, docente });
      newlyDiscoveredScopusIds = syncRes.newlyDiscoveredScopusIds;
      docente.scopus_author_ids = syncRes.scopusIds;
      docente.openalex_author_ids = syncRes.openalexIds;

      // Also enrich Bonga books on full sync
      await auditExistingResearcherWorksViaDoiOjs({ admin, docente, forceRefresh }).catch(() => {});

      const reloaded = await admin
        .from('researcher_verified_works')
        .select('*')
        .eq('doc_id', docId)
        .order('pub_year', { ascending: false });
      verifiedRows = reloaded.data || [];
    } else {
      // First-pass OJS/Crossref verification for existing cached rows that predate Ruta 3
      const hasUnauditedDoi = (verifiedRows || []).some(
        (r: any) => r.doi && (r.original_authors_summary === null || r.original_authors_summary === undefined)
      );
      const hasUnauditedBonga = (docente.books_snapshot?.items || []).some(
        (b: any) => b?.bongaUrl && b.bongaAuthorsSummary === undefined
      );
      if (hasUnauditedDoi || hasUnauditedBonga) {
        await auditExistingResearcherWorksViaDoiOjs({ admin, docente, forceRefresh: false }).catch(() => {});
        const reloaded = await admin
          .from('researcher_verified_works')
          .select('*')
          .eq('doc_id', docId)
          .order('pub_year', { ascending: false });
        verifiedRows = reloaded.data || [];
      }
    }

    // Load curation decisions (CONFIRMED / EXCLUDED / PENDING_EXCLUSION)
    const { data: curationRows } = await admin
      .from('researcher_production_curation')
      .select('*')
      .eq('doc_id', docId);

    const curationMap: Record<
      string,
      'CONFIRMED' | 'EXCLUDED' | 'PENDING_EXCLUSION'
    > = {};
    const excludedItems: Array<{
      itemKind: string;
      itemKey: string;
      title: string;
      updatedAt: string;
    }> = [];
    const pendingExclusionItems: Array<{
      itemKind: string;
      itemKey: string;
      title: string;
      reason: string | null;
      updatedAt: string;
    }> = [];

    for (const c of curationRows || []) {
      curationMap[`${c.item_kind}:${c.item_key}`] = c.decision;
      if (c.decision === 'EXCLUDED') {
        excludedItems.push({
          itemKind: c.item_kind,
          itemKey: c.item_key,
          title: c.item_title || c.item_key,
          updatedAt: c.updated_at,
        });
      } else if (c.decision === 'PENDING_EXCLUSION') {
        pendingExclusionItems.push({
          itemKind: c.item_kind,
          itemKey: c.item_key,
          title: c.item_title || c.item_key,
          reason: c.reason || null,
          updatedAt: c.updated_at,
        });
      }
    }

    const mapWork = (
      r: any
    ): UnifiedVerifiedWork & {
      curationKind: 'scopus' | 'preprint' | 'non_scopus';
      journal: string;
      coverDate: string | null;
      subtypeDescription: string;
      scopusUrl: string;
    } => {
      const kindKey: 'scopus' | 'preprint' | 'non_scopus' =
        r.category === 'scopus_unisimon'
          ? 'scopus'
          : r.category === 'preprint_unisimon'
            ? 'preprint'
            : 'non_scopus';
      const decision = curationMap[`${kindKey}:${r.work_key}`] || null;
      return {
        workKey: r.work_key,
        curationKind: kindKey,
        category: r.category,
        eid: r.eid || r.work_key,
        doi: r.doi || null,
        openalexId: r.openalex_id || null,
        title: r.title,
        journalOrServer: r.journal_or_server || 'Publicación Científica',
        journal: r.journal_or_server || 'Publicación Científica',
        issn: r.issn || null,
        coverDate: r.pub_year ? `${r.pub_year}-01-01` : null,
        year: Number(r.pub_year || 0),
        subtype: r.subtype || 'Article',
        subtypeDescription: r.subtype || 'Article',
        citedByCount: Number(r.cited_by_count || 0),
        openAccess: Boolean(r.open_access),
        unisimonAffiliationVerified: Boolean(r.unisimon_affiliation_verified),
        affiliationEvidence: r.affiliation_evidence || 'Filiación Universidad Simón Bolívar verificada',
        discoveredScopusAuId: r.discovered_scopus_auid || null,
        sourceOrigin: r.source_origin || 'scopus_api',
        externalUrl: r.external_url || (r.doi ? `https://doi.org/${r.doi}` : ''),
        scopusUrl: r.external_url || (r.doi ? `https://doi.org/${r.doi}` : ''),
        confidenceStatus: ((r.confidence_status as WorkConfidenceStatus) || 'CONFIRMED_AUTO'),
        originalAuthorsSummary: r.original_authors_summary || null,
        curationDecision: decision,
      };
    };

    const allMapped = (verifiedRows || []).map(mapWork);
    const activeWorks = allMapped.filter((w) => w.curationDecision !== 'EXCLUDED');

    // 🟡 Obras en zona gris (metadato parcial en origen) esperan confirmación explícita del docente antes de sumar métricas
    const pendingConfirmationWorks = activeWorks.filter(
      (w) => w.confidenceStatus === 'PENDING_CONFIRMATION' && w.curationDecision !== 'CONFIRMED'
    );
    const confirmedActiveWorks = activeWorks.filter(
      (w) => w.confidenceStatus !== 'PENDING_CONFIRMATION' || w.curationDecision === 'CONFIRMED'
    );

    const scopusPublications = confirmedActiveWorks.filter((w) => w.category === 'scopus_unisimon');
    const publishedTitleNorms = new Set(
      confirmedActiveWorks
        .filter((w) => w.category === 'scopus_unisimon' || w.category === 'non_scopus_unisimon')
        .map((w) => normalizeTextPlain(w.title))
    );

    const preprints = confirmedActiveWorks
      .filter((w) => w.category === 'preprint_unisimon')
      .map((p) => ({
        ...p,
        convertedToPublished: publishedTitleNorms.has(normalizeTextPlain(p.title)),
      }));

    const nonScopusWorks = confirmedActiveWorks.filter((w) => w.category === 'non_scopus_unisimon');

    const scopusIds: string[] = Array.from(
      new Set(
        [
          ...(Array.isArray(docente.scopus_author_ids) ? docente.scopus_author_ids : []),
          docente.scopus_author_id,
        ]
          .map((x) => String(x || '').replace(/\D/g, ''))
          .filter(Boolean)
      )
    );

    const totalCitations = scopusPublications.reduce((sum, p) => sum + (p.citedByCount || 0), 0);
    const oaCount = scopusPublications.filter((p) => p.openAccess).length;
    const { hIndex: hIndexUnisimon, i10Index: i10IndexUnisimon } = computeBibliometricIndices(
      scopusPublications.map((p) => Number(p.citedByCount || 0))
    );

    const openalexIds: string[] = Array.isArray(docente.openalex_author_ids) ? docente.openalex_author_ids : [];

    // Fetch live profile-level metrics (Elsevier h-index, coauthors, pubRange + OpenAlex 2yr citedness) if not yet populated
    if (
      (forceRefresh || !docente.author_metrics_synced_at) &&
      (scopusIds.length > 0 || openalexIds.length > 0)
    ) {
      const liveM = await fetchAndPersistAuthorImpactMetrics({
        admin,
        researcherId: docente.id,
        scopusIds,
        openalexIds,
        unisimonScopusCitationsList: scopusPublications.map((p) => Number(p.citedByCount || 0)),
      }).catch(() => null);
      if (liveM) {
        if (liveM.hIndexScopus != null) docente.h_index_scopus = liveM.hIndexScopus;
        if (liveM.scopusDocsTotal != null) docente.scopus_docs_total = liveM.scopusDocsTotal;
        if (liveM.scopusCitationsTotal != null) docente.scopus_citations_total = liveM.scopusCitationsTotal;
        if (liveM.scopusCoauthorsCount != null) docente.scopus_coauthors_count = liveM.scopusCoauthorsCount;
        if (liveM.scopusPubRange != null) docente.scopus_pub_range = liveM.scopusPubRange;
        if (liveM.hIndexOpenAlex != null) docente.h_index_openalex = liveM.hIndexOpenAlex;
        if (liveM.i10IndexOpenAlex != null) docente.i10_index_openalex = liveM.i10IndexOpenAlex;
        if (liveM.citedness2yr != null) docente.citedness_2yr = liveM.citedness2yr;
        docente.author_metrics_synced_at = new Date().toISOString();
      }
    }

    const authorMetrics: AuthorImpactMetrics = {
      hIndexScopus: docente.h_index_scopus != null ? Math.max(Number(docente.h_index_scopus), hIndexUnisimon) : (scopusPublications.length > 0 ? hIndexUnisimon : null),
      hIndexUnisimon,
      i10IndexUnisimon,
      scopusDocsTotal: docente.scopus_docs_total != null ? Number(docente.scopus_docs_total) : (scopusPublications.length || null),
      scopusCitationsTotal: docente.scopus_citations_total != null ? Math.max(Number(docente.scopus_citations_total), totalCitations) : totalCitations,
      unisimonDocsTotal: scopusPublications.length,
      unisimonCitationsTotal: totalCitations,
      citesPerPaperUnisimon: scopusPublications.length > 0 ? Number((totalCitations / scopusPublications.length).toFixed(1)) : 0,
      openAccessPctUnisimon: scopusPublications.length > 0 ? Math.round((oaCount / scopusPublications.length) * 100) : 0,
      scopusCoauthorsCount: docente.scopus_coauthors_count != null ? Number(docente.scopus_coauthors_count) : null,
      scopusPubRange: docente.scopus_pub_range || null,
      hIndexOpenAlex: docente.h_index_openalex != null ? Number(docente.h_index_openalex) : null,
      i10IndexOpenAlex: docente.i10_index_openalex != null ? Number(docente.i10_index_openalex) : null,
      citedness2yr: docente.citedness_2yr != null ? Number(docente.citedness_2yr) : null,
      syncedAt: docente.author_metrics_synced_at || null,
    };

    return NextResponse.json({
      found: true,
      docId,
      docenteName: docente.name,
      scopusIds,
      hasMultipleScopusProfiles: scopusIds.length > 1,
      newlyDiscoveredScopusIds,
      openalexIds,
      googleScholarUrl: docente.google_scholar_url || null,
      orcid: docente.orcid || null,
      syncedAt: latestSyncTs ? new Date(latestSyncTs).toISOString() : new Date().toISOString(),
      totalResults: scopusPublications.length,
      totalCitations,
      authorMetrics,
      publications: scopusPublications,
      preprints,
      nonScopusWorks,
      pendingConfirmationWorks,
      excludedItems,
      pendingExclusionItems,
      curationMap,
    });
  } catch (err: any) {
    console.error('[GET /api/scopus-author] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Error consultando producción científica Unisimón' },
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
    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const body = await req.json();
    const action = String(body?.action || '').trim();
    const rawDocId = String(body?.docId || '').trim();
    const admin = getArticlesServiceClient();

    if (action === 'complete_onboarding') {
      const nowIso = new Date().toISOString();
      await admin
        .from('user_profiles')
        .update({
          onboarding_completed_at: nowIso,
          ...(body.passwordChanged ? { password_changed_at: nowIso } : {}),
          updated_at: nowIso,
        })
        .eq('id', user.id);
      return NextResponse.json({ ok: true, onboardingCompletedAt: nowIso });
    }

    const docente = await resolveTargetDocente(user, rawDocId, admin);
    if (!docente || !docente.doc_id) {
      return NextResponse.json(
        { error: 'No se encontró registro de investigador asociado a tu perfil.' },
        { status: 404 }
      );
    }

    // Security check: only self or exclusive Administrator (Jorge Navarro) can mutate a researcher's curation/works
    const appRole = user.user_metadata?.app_role;
    const isAdmin =
      appRole === 'admin' ||
      (user.email || '').toLowerCase().trim() === 'jorge.navarro@unisimon.edu.co';
    const isSelf =
      (docente.email && user.email && docente.email.toLowerCase() === user.email.toLowerCase()) ||
      (user.user_metadata?.doc_id && String(user.user_metadata.doc_id) === String(docente.doc_id));

    if (!isAdmin && !isSelf) {
      return NextResponse.json({ error: 'Solo el titular del perfil o Administración puede modificar la curaduría.' }, { status: 403 });
    }

    const docId = String(docente.doc_id);

    // A) Confirmar, Solicitar Exclusión («No es mía» sujeta a validación de Jorge) o Restaurar una obra del perfil del docente
    if (action === 'curate_item') {
      const itemKind = String(body.itemKind || 'scopus');
      const itemKey = String(body.itemKey || '').trim();
      const itemTitle = String(body.itemTitle || '').trim();
      const rawDecision = String(body.decision || '').toUpperCase();
      const cleanReason = body.reason ? String(body.reason).trim() : null;
      const nowIso = new Date().toISOString();

      if (!itemKey) {
        return NextResponse.json({ error: 'Identificador de obra requerido.' }, { status: 400 });
      }

      if (rawDecision === 'RESTORE') {
        const { data: existingRow } = await admin
          .from('researcher_production_curation')
          .select('id, decision')
          .eq('doc_id', docId)
          .eq('item_kind', itemKind)
          .eq('item_key', itemKey)
          .maybeSingle();

        if (!isAdmin && existingRow?.decision === 'EXCLUDED') {
          return NextResponse.json(
            {
              error:
                'Esta obra fue retirada mediante validación de Administración. Solicita su reactivación al Administrador.',
            },
            { status: 403 }
          );
        }

        await admin
          .from('researcher_production_curation')
          .delete()
          .eq('doc_id', docId)
          .eq('item_kind', itemKind)
          .eq('item_key', itemKey);

        if (isAdmin && itemKind !== 'book') {
          await recomputeResearcherUnisimonMetricsFromDb({
            admin,
            researcherId: docente.id,
            docId,
          }).catch(() => {});
        }

        invalidateServerCache(['docentes-360', 'team-360-core']);
        return NextResponse.json({ ok: true, effectiveDecision: 'RESTORE' });
      }

      if (
        rawDecision === 'CONFIRMED' ||
        rawDecision === 'EXCLUDED' ||
        rawDecision === 'PENDING_EXCLUSION'
      ) {
        // Solo Jorge (admin) aplica EXCLUDED directo; cualquier docente/investigador pasa a PENDING_EXCLUSION
        const effectiveDecision: 'CONFIRMED' | 'EXCLUDED' | 'PENDING_EXCLUSION' =
          rawDecision === 'CONFIRMED'
            ? 'CONFIRMED'
            : isAdmin && rawDecision === 'EXCLUDED'
              ? 'EXCLUDED'
              : 'PENDING_EXCLUSION';

        await admin.from('researcher_production_curation').upsert(
          {
            researcher_id: docente.id,
            doc_id: docId,
            item_kind: itemKind,
            item_key: itemKey,
            item_title: itemTitle || itemKey,
            decision: effectiveDecision,
            reason: cleanReason,
            decided_by_email: user.email || null,
            updated_at: nowIso,
          },
          { onConflict: 'doc_id,item_kind,item_key' }
        );

        if (effectiveDecision === 'CONFIRMED' && itemKind !== 'book') {
          await admin
            .from('researcher_verified_works')
            .update({ confidence_status: 'CONFIRMED_AUTO', updated_at: nowIso })
            .eq('doc_id', docId)
            .eq('work_key', itemKey);
        }

        if (effectiveDecision === 'PENDING_EXCLUSION') {
          await emitInstitutionalNotification({
            recipientEmail: 'jorge.navarro@unisimon.edu.co',
            category: 'sistema',
            severity: 'warning',
            title: `Validar reporte «No es mía» — ${docente.name}`,
            message: `El investigador ${docente.name} (CC ${docId}) solicitó desvincular la obra "${itemTitle || itemKey}" (${itemKind.toUpperCase()}).${cleanReason ? ` Motivo reportado: ${cleanReason}.` : ''} Pendiente de tu validación exclusiva en Firmas y VoBo.`,
            actionUrl: '/aprobaciones?scope=CURACION_OBRA_DOCENTE',
            entityCode: `CC-${docId}`,
            actorName: docente.name,
            actorEmail: user.email || docente.email || null,
            sendEmail: false,
          }).catch(() => {});

          invalidateServerCache(['docentes-360', 'team-360-core']);
          return NextResponse.json({
            ok: true,
            effectiveDecision: 'PENDING_EXCLUSION',
          });
        }

        // Si Jorge (isAdmin) aprobó EXCLUDED directamente:
        if (
          itemKind === 'book' &&
          effectiveDecision === 'EXCLUDED' &&
          docente.books_snapshot?.items
        ) {
          const filteredBooks = (docente.books_snapshot.items || []).filter(
            (b: Record<string, unknown>) =>
              String(b.bookId || b.isbn || b.title) !== itemKey && b.title !== itemTitle
          );
          await admin
            .from('researchers')
            .update({
              books_snapshot: {
                ...docente.books_snapshot,
                count: filteredBooks.length,
                items: filteredBooks,
              },
              updated_at: nowIso,
            })
            .eq('id', docente.id);
        }

        if (itemKind !== 'book') {
          await recomputeResearcherUnisimonMetricsFromDb({
            admin,
            researcherId: docente.id,
            docId,
          }).catch(() => {});
        }

        if (isAdmin && !isSelf && docente.email) {
          await emitInstitutionalNotification({
            recipientEmail: docente.email,
            category: 'sistema',
            severity: effectiveDecision === 'EXCLUDED' ? 'info' : 'success',
            title:
              effectiveDecision === 'EXCLUDED'
                ? 'Solicitud «No es mía» aprobada por Administración'
                : 'Validación de autoría — Obra conservada en tu perfil',
            message:
              effectiveDecision === 'EXCLUDED'
                ? `El Departamento de Publicaciones validó tu reporte y retiró "${itemTitle || itemKey}" de tu ficha personal.`
                : `Tras verificación del Departamento de Publicaciones, la obra "${itemTitle || itemKey}" se conserva vinculada a tu ficha científica.`,
            actionUrl: '/mi-panel',
            entityCode: `CC-${docId}`,
            actorName: 'Administración Publicaciones Unisimón',
            actorEmail: user.email || null,
            sendEmail: false,
          }).catch(() => {});
        }

        invalidateServerCache(['docentes-360', 'team-360-core']);
        return NextResponse.json({ ok: true, effectiveDecision });
      }

      return NextResponse.json({ error: 'Decisión de curaduría inválida.' }, { status: 400 });
    }

    // B) Confirmar en bloque todas las obras visibles
    if (action === 'curate_confirm_all') {
      const items: Array<{ itemKind: string; itemKey: string; itemTitle?: string }> = Array.isArray(body.items)
        ? body.items
        : [];
      if (items.length > 0) {
        const rows = items.map((it) => ({
          researcher_id: docente.id,
          doc_id: docId,
          item_kind: it.itemKind,
          item_key: it.itemKey,
          item_title: it.itemTitle || it.itemKey,
          decision: 'CONFIRMED',
          decided_by_email: user.email || null,
          updated_at: new Date().toISOString(),
        }));
        await admin
          .from('researcher_production_curation')
          .upsert(rows, { onConflict: 'doc_id,item_kind,item_key' });

        const nonBookKeys = items.filter((it) => it.itemKind !== 'book').map((it) => it.itemKey);
        if (nonBookKeys.length > 0) {
          await admin
            .from('researcher_verified_works')
            .update({ confidence_status: 'CONFIRMED_AUTO', updated_at: new Date().toISOString() })
            .eq('doc_id', docId)
            .in('work_key', nonBookKeys);
          await recomputeResearcherUnisimonMetricsFromDb({
            admin,
            researcherId: docente.id,
            docId,
          }).catch(() => {});
        }
      }
      invalidateServerCache(['docentes-360', 'team-360-core']);
      return NextResponse.json({ ok: true, confirmedCount: items.length });
    }

    // B2) Auditar bajo demanda las publicaciones contra su DOI original (Crossref / DataCite / OJS / Bonga)
    if (action === 'audit_dois_ojs') {
      const auditRes = await auditExistingResearcherWorksViaDoiOjs({
        admin,
        docente,
        forceRefresh: Boolean(body.forceRefresh),
      });
      invalidateServerCache(['docentes-360', 'team-360-core']);
      return NextResponse.json({ ok: true, ...auditRes });
    }

    // C) Guardar enlace de Google Scholar / ORCID y ejecutar sincronización cruzada con filiación Unisimón
    if (action === 'save_scholar_and_sync') {
      const scholarUrl = body.googleScholarUrl !== undefined ? String(body.googleScholarUrl || '').trim() : docente.google_scholar_url;
      const orcidVal = body.orcid !== undefined ? String(body.orcid || '').trim() : docente.orcid;

      await admin
        .from('researchers')
        .update({
          google_scholar_url: scholarUrl || null,
          ...(orcidVal ? { orcid: orcidVal } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', docente.id);

      if (docente._userProfile?.id) {
        await admin
          .from('user_profiles')
          .update({
            google_scholar_url: scholarUrl || null,
            ...(orcidVal ? { orcid: orcidVal } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq('id', docente._userProfile.id);
      }

      docente.google_scholar_url = scholarUrl || null;
      if (orcidVal) docente.orcid = orcidVal;

      const syncRes = await syncResearcherUnisimonProduction({ admin, docente });
      invalidateServerCache(['docentes-360', 'team-360-core']);
      return NextResponse.json({ ok: true, ...syncRes });
    }

    // D) Inclusión rápida y verificación automática de una publicación con filiación Unisimón (por DOI, EID o Título)
    if (action === 'verify_and_include') {
      const queryInput = String(body.queryInput || '').trim();
      const result = await verifyAndIncludeWorkForResearcher({
        admin,
        docente,
        queryInput,
        actorEmail: user.email || '',
      });
      if (result.ok) {
        invalidateServerCache(['docentes-360', 'team-360-core']);
      }
      return NextResponse.json(result, { status: result.ok ? 200 : 422 });
    }

    return NextResponse.json({ error: 'Acción no reconocida.' }, { status: 400 });
  } catch (err: any) {
    console.error('[POST /api/scopus-author] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Error procesando curaduría científica' },
      { status: 500 }
    );
  }
}
