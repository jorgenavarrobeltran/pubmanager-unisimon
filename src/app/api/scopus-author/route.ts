import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getArticlesServiceClient } from '@/lib/articlesCloudStore';
import { elsevierFetchJson } from '@/lib/liveDataEngine';
import { cleanDigits } from '@/lib/docentesRelationalEngine';

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días

export interface AuthorScopusPublication {
  eid: string;
  doi: string | null;
  title: string;
  journal: string;
  issn: string | null;
  coverDate: string | null;
  year: number;
  citedByCount: number;
  subtypeDescription: string;
  openAccess: boolean;
  scopusUrl: string;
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

    // Non-supervisors can only query their own docId/email
    const appRole = user.user_metadata?.app_role;
    const isSupervisor = appRole === 'admin' || appRole === 'director' || user.email === 'jorge.navarro@unisimon.edu.co';
    const effectiveTarget = isSupervisor && rawQueryId
      ? rawQueryId
      : (user.user_metadata?.doc_id || user.email || rawQueryId);

    const cleanTarget = String(effectiveTarget || '').trim().toLowerCase();
    const targetDigits = cleanDigits(cleanTarget);
    const admin = getArticlesServiceClient();

    let docente: any = null;
    if (targetDigits) {
      const { data } = await admin
        .from('researchers')
        .select('id, doc_id, name, email, scopus_author_id, scopus_author_ids')
        .or(`doc_id.eq.${targetDigits},doc_id_alt.eq.${targetDigits}`)
        .limit(1)
        .maybeSingle();
      docente = data;
    }
    if (!docente && cleanTarget.includes('@')) {
      const { data } = await admin
        .from('researchers')
        .select('id, doc_id, name, email, scopus_author_id, scopus_author_ids')
        .ilike('email', cleanTarget)
        .limit(1)
        .maybeSingle();
      docente = data;
    }

    if (!docente) {
      return NextResponse.json({ found: false, scopusIds: [], totalResults: 0, totalCitations: 0, publications: [] });
    }

    const scopusIds: string[] = Array.from(
      new Set(
        [
          ...(Array.isArray(docente.scopus_author_ids) ? docente.scopus_author_ids : []),
          docente.scopus_author_id,
        ]
          .map(x => String(x || '').replace(/\D/g, ''))
          .filter(Boolean)
      )
    );

    if (scopusIds.length === 0) {
      return NextResponse.json({
        found: true,
        docenteName: docente.name,
        scopusIds: [],
        totalResults: 0,
        totalCitations: 0,
        publications: [],
      });
    }

    const authorKey = scopusIds.slice().sort().join('_');

    if (!forceRefresh) {
      const { data: pgCached } = await admin
        .from('researcher_scopus_cache')
        .select('*')
        .eq('author_ids_key', authorKey)
        .maybeSingle();
      if (pgCached && Array.isArray(pgCached.publications)) {
        const ageMs = Date.now() - new Date(pgCached.synced_at || 0).getTime();
        if (ageMs < CACHE_TTL_MS) {
          return NextResponse.json({
            found: true,
            docenteName: pgCached.docente_name || docente.name,
            scopusIds: pgCached.scopus_ids || scopusIds,
            syncedAt: pgCached.synced_at,
            totalResults: Number(pgCached.total_results || pgCached.publications.length),
            totalCitations: Number(pgCached.total_citations || 0),
            publications: pgCached.publications,
            fromCache: true,
          });
        }
      }
    }

    const auQuery = scopusIds.map(id => `AU-ID(${id})`).join(' OR ');
    const encodedQuery = encodeURIComponent(auQuery);

    // Fetch up to 100 publications (4 pages of 25 if needed)
    const publications: AuthorScopusPublication[] = [];
    let totalResults = 0;
    let start = 0;
    const pageSize = 25;

    while (start < 100) {
      const res = await elsevierFetchJson(
        `https://api.elsevier.com/content/search/scopus?query=${encodedQuery}&count=${pageSize}&start=${start}&sort=-coverDate`
      );
      if (!res.ok) break;

      const sr = res.data?.['search-results'] || {};
      if (start === 0) {
        totalResults = parseInt(String(sr['opensearch:totalResults'] || '0'), 10) || 0;
      }
      const entries = Array.isArray(sr.entry) ? sr.entry : [];
      const validEntries = entries.filter((e: any) => e && !e.error && e['dc:title']);
      if (validEntries.length === 0) break;

      for (const e of validEntries) {
        const coverDate = e['prism:coverDate'] || null;
        const yr = coverDate ? parseInt(String(coverDate).slice(0, 4), 10) || 0 : 0;
        const eid = String(e.eid || '');
        publications.push({
          eid,
          doi: e['prism:doi'] || null,
          title: e['dc:title'] || 'Sin título',
          journal: e['prism:publicationName'] || 'Revista indexada en Scopus',
          issn: e['prism:eIssn'] || e['prism:issn'] || null,
          coverDate,
          year: yr,
          citedByCount: parseInt(String(e['citedby-count'] || '0'), 10) || 0,
          subtypeDescription: e.subtypeDescription || 'Article',
          openAccess: String(e.openaccess) === '1' || e.openaccessFlag === true,
          scopusUrl: eid
            ? `https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(eid)}&origin=resultslist`
            : `https://www.scopus.com/authid/detail.uri?authorId=${scopusIds[0]}`,
        });
      }

      start += validEntries.length;
      if (start >= totalResults || validEntries.length < pageSize) break;
    }

    const totalCitations = publications.reduce((sum, p) => sum + (p.citedByCount || 0), 0);
    const payload = {
      found: true,
      docenteName: docente.name,
      scopusIds,
      syncedAt: new Date().toISOString(),
      totalResults: Math.max(totalResults, publications.length),
      totalCitations,
      publications,
    };

    if (publications.length > 0) {
      await admin.from('researcher_scopus_cache').upsert(
        {
          author_ids_key: authorKey,
          researcher_id: docente.id || null,
          docente_name: docente.name,
          scopus_ids: scopusIds,
          total_results: payload.totalResults,
          total_citations: payload.totalCitations,
          publications: payload.publications,
          synced_at: payload.syncedAt,
        },
        { onConflict: 'author_ids_key' }
      );
    }

    return NextResponse.json({ ...payload, fromCache: false });
  } catch (err: any) {
    console.error('[GET /api/scopus-author] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Error consultando publicaciones en Scopus' },
      { status: 500 }
    );
  }
}
