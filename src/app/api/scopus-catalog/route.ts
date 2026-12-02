import { NextRequest, NextResponse } from 'next/server';
import { fetchAllPgRows, getRelationalAdminClient } from '@/lib/docentesRelationalEngine';
import { elsevierFetchJson } from '@/lib/liveDataEngine';
import { OFFICIAL_UNISIMON_FACULTIES, normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import { classifyTextIntoSdgs, OFFICIAL_17_SDGS } from '@/lib/sdgAndCnaEngine';
import { lookupJournalInScimago } from '@/lib/scimagoEngine';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { getOrComputeServerCache, invalidateServerCache } from '@/lib/fastModuleCache';

const ALLOWED_ROLES = new Set([
  'admin',
  'director',
  'coord_proyectos',
  'editor_libros',
  'editor_revista',
  'coord_libros',
  'editor_jefe',
  'asistente',
  'apoyo_aliado',
  'decano_facultad',
]);

function normDoi(raw?: string | null): string | null {
  if (!raw) return null;
  const s = String(raw)
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .replace(/[.,;\s]+$/, '')
    .toLowerCase();
  return /^10\.\d{4,9}\/\S+$/.test(s) ? s : null;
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

    if (!ALLOWED_ROLES.has(effectiveRole)) {
      return NextResponse.json({ error: 'Acceso restringido al equipo directivo, decanaturas y editorial.' }, { status: 403 });
    }

    const admin = getRelationalAdminClient();
    const url = new URL(req.url);
    const detailEid = (url.searchParams.get('eid') || '').trim();
    const forceRefresh = url.searchParams.get('refresh') === '1';

    if (detailEid) {
      const { data: row, error } = await admin
        .from('scopus_institutional_publications')
        .select('*')
        .eq('eid', detailEid)
        .maybeSingle();
      if (error) throw error;
      return NextResponse.json({ publication: row });
    }

    const facultyScope = effectiveRole === 'decano_facultad' ? caller.canonicalFaculty : null;

    const payload = await getOrComputeServerCache(
      'scopus-catalog',
      facultyScope || 'ALL',
      async () => {
        // Fetch lightweight list columns (excluding abstract_text so 2,400+ rows load in <250ms)
        const allRows = await fetchAllPgRows<any>(
          admin,
          'scopus_institutional_publications',
          'eid, doi, title, journal_name, issn, e_issn, volume, page_range, cover_date, pub_year, subtype, subtype_description, cited_by_count, open_access, creator, authors_summary, unisimon_author_names, campuses, countries, is_international_collab, faculty_name, program_name, scimago_quartile, has_apc_support, apc_payment_id, apc_paid_cop, has_enago_support, sdg_goals, sdg_source, synced_at',
          { column: 'pub_year', ascending: false }
        );

        const rows = facultyScope ? allRows.filter((r) => r.faculty_name === facultyScope) : allRows;

        rows.sort((a, b) => {
          if (b.pub_year !== a.pub_year) return b.pub_year - a.pub_year;
          const ca = a.cover_date || '';
          const cb = b.cover_date || '';
          if (cb !== ca) return cb.localeCompare(ca);
          return (b.cited_by_count || 0) - (a.cited_by_count || 0);
        });

        const totalCitations = rows.reduce((s, r) => s + Number(r.cited_by_count || 0), 0);
        const articlesAndReviews = rows.filter((r) => r.subtype === 'ar' || r.subtype === 're').length;
        const q1Count = rows.filter((r) => r.scimago_quartile === 'Q1').length;
        const q2Count = rows.filter((r) => r.scimago_quartile === 'Q2').length;
        const withApcCount = rows.filter((r) => r.has_apc_support).length;
        const intlCount = rows.filter((r) => r.is_international_collab).length;
        const oaCount = rows.filter((r) => r.open_access).length;
        const cucutaCount = rows.filter((r) => Array.isArray(r.campuses) && r.campuses.includes('Cúcuta')).length;

        const byYearMap = new Map<number, { year: number; total: number; withApc: number; organic: number; q1q2: number }>();
        const countryCounts = new Map<string, number>();

        for (const r of rows) {
          const yr = Number(r.pub_year || 0);
          if (yr >= 2015) {
            if (!byYearMap.has(yr)) byYearMap.set(yr, { year: yr, total: 0, withApc: 0, organic: 0, q1q2: 0 });
            const b = byYearMap.get(yr)!;
            b.total++;
            if (r.has_apc_support) b.withApc++;
            else b.organic++;
            if (r.scimago_quartile === 'Q1' || r.scimago_quartile === 'Q2') b.q1q2++;
          }
          for (const c of r.countries || []) {
            if (c && !/^colombia$/i.test(c)) {
              countryCounts.set(c, (countryCounts.get(c) || 0) + 1);
            }
          }
        }

        const yearlySeries = Array.from(byYearMap.values()).sort((a, b) => a.year - b.year);
        const topPartnerCountries = Array.from(countryCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .map(([country, count]) => ({ country, count }));

        return {
          facultyScope,
          faculties: OFFICIAL_UNISIMON_FACULTIES,
          sdgDefinitions: OFFICIAL_17_SDGS,
          summary: {
            totalPublications: rows.length,
            articlesAndReviews,
            otherDocTypes: rows.length - articlesAndReviews,
            totalCitations,
            q1Count,
            q2Count,
            q1q2Pct: rows.length > 0 ? Math.round(((q1Count + q2Count) / rows.length) * 1000) / 10 : 0,
            withApcCount,
            organicNoApcCount: rows.length - withApcCount,
            internationalCollabCount: intlCount,
            internationalCollabPct: rows.length > 0 ? Math.round((intlCount / rows.length) * 1000) / 10 : 0,
            openAccessCount: oaCount,
            cucutaCount,
            syncedAt: rows[0]?.synced_at || null,
          },
          yearlySeries,
          topPartnerCountries,
          publications: rows,
        };
      },
      { forceRefresh }
    );

    return NextResponse.json({
      canSync: effectiveRole === 'admin' || effectiveRole === 'coord_proyectos',
      ...payload,
    });
  } catch (err: any) {
    console.error('[GET /api/scopus-catalog] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error consultando catálogo Scopus' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    const admin = getRelationalAdminClient();
    const effectiveRole = caller.role;

    if (effectiveRole !== 'admin' && effectiveRole !== 'coord_proyectos') {
      return NextResponse.json({ error: 'Solo Dirección o Coordinación pueden sincronizar Scopus.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const targetYear = Number(body?.year || new Date().getFullYear());

    const [researchers, apcRows] = await Promise.all([
      fetchAllPgRows<any>(admin, 'researchers', 'name, legal_name, faculty, program, scopus_author_id, scopus_author_ids'),
      fetchAllPgRows<any>(admin, 'apc_payments', 'id, articulo, scopus_eid, scopus_doi, facultad, programa_academico, cuartil, valor_pagado_pesos, sdg_goals, sdg_source'),
    ]);

    const resByAuId = new Map<string, any>();
    for (const r of researchers) {
      const ids = [r.scopus_author_id, ...(Array.isArray(r.scopus_author_ids) ? r.scopus_author_ids : [])]
        .map((x) => String(x || '').replace(/\D/g, ''))
        .filter(Boolean);
      for (const id of ids) resByAuId.set(id, r);
    }

    const apcByEid = new Map<string, any>();
    const apcByDoi = new Map<string, any>();
    for (const p of apcRows) {
      if (p.scopus_eid) apcByEid.set(String(p.scopus_eid).trim(), p);
      const d = normDoi(p.scopus_doi);
      if (d) apcByDoi.set(d, p);
    }

    // Sync targetYear via Elsevier cursor
    const q = `(AF-ID(60106970) OR AF-ID(60112687)) AND PUBYEAR = ${targetYear}`;
    let cursor = '*';
    const fetchedEntries: any[] = [];
    let pages = 0;

    while (cursor && pages < 25) {
      const res = await elsevierFetchJson(
        `https://api.elsevier.com/content/search/scopus?query=${encodeURIComponent(q)}&count=25&cursor=${encodeURIComponent(cursor)}&view=COMPLETE`
      );
      if (!res.ok) break;
      const sr = res.data?.['search-results'] || {};
      const batch = Array.isArray(sr.entry) ? sr.entry.filter((e: any) => e && !e.error && e.eid) : [];
      if (batch.length === 0) break;
      fetchedEntries.push(...batch);
      const nextCursor = sr.cursor?.['@next'];
      if (!nextCursor || nextCursor === cursor) break;
      cursor = nextCursor;
      pages++;
    }

    const nowIso = new Date().toISOString();
    const upserts = await Promise.all(
      fetchedEntries.map(async (e: any) => {
        const eid = String(e.eid).trim();
        const doi = normDoi(e['prism:doi']);
        const title = String(e['dc:title'] || 'Sin título').trim();
        const journalName = e['prism:publicationName'] || null;
        const issn = e['prism:issn'] || null;
        const eIssn = e['prism:eIssn'] || null;
        const coverDate = e['prism:coverDate'] || null;
        const pubYear = coverDate ? parseInt(String(coverDate).slice(0, 4), 10) || targetYear : targetYear;

        const affs = Array.isArray(e.affiliation) ? e.affiliation : e.affiliation ? [e.affiliation] : [];
        const campusesSet = new Set<string>();
        const countriesSet = new Set<string>();
        for (const af of affs) {
          const afid = String(af?.afid || '');
          if (afid === '60106970') campusesSet.add('Barranquilla');
          if (afid === '60112687') campusesSet.add('Cúcuta');
          if (af?.['affiliation-country']) countriesSet.add(String(af['affiliation-country']).trim());
        }
        if (campusesSet.size === 0) campusesSet.add('Barranquilla');
        const countries = Array.from(countriesSet);
        const isIntl = countries.some((c) => c && !/^colombia$/i.test(c));

        const authorsArr = Array.isArray(e.author) ? e.author : e.author ? [e.author] : [];
        const allAuthorNames = authorsArr.map((a: any) => a?.authname || '').filter(Boolean);
        const usbAuIds: string[] = [];
        const usbAuNames: string[] = [];
        let matchedRes: any = null;

        for (const a of authorsArr) {
          const auId = String(a?.authid || '').replace(/\D/g, '');
          const dbRes = auId ? resByAuId.get(auId) : null;
          const afidList = Array.isArray(a?.afid)
            ? a.afid.map((x: any) => String(x?.$ || x || ''))
            : a?.afid
              ? [String(a.afid.$ || a.afid)]
              : [];
          if (afidList.includes('60106970') || afidList.includes('60112687') || dbRes) {
            if (auId && !usbAuIds.includes(auId)) usbAuIds.push(auId);
            const nm = dbRes?.name || a?.authname;
            if (nm && !usbAuNames.includes(nm)) usbAuNames.push(nm);
            if (!matchedRes && dbRes) matchedRes = dbRes;
          }
        }

        const apcMatch = apcByEid.get(eid) || (doi ? apcByDoi.get(doi) : null) || null;
        const scMatch = await lookupJournalInScimago({
          issns: [issn || '', eIssn || ''].filter(Boolean),
          title: journalName || '',
        }).catch(() => null);

        const quartile =
          apcMatch?.cuartil && /^Q[1-4]$/.test(apcMatch.cuartil)
            ? apcMatch.cuartil
            : scMatch?.record?.q || 'S/C';

        const rawFac = apcMatch?.facultad || matchedRes?.faculty || '';
        const facultyName = rawFac
          ? normalizeUnisimonFaculty(rawFac, '', { fallback: rawFac })
          : null;

        const sdgGoals =
          apcMatch?.sdg_goals?.length > 0
            ? apcMatch.sdg_goals
            : classifyTextIntoSdgs([title, e['dc:description'], e.authkeywords, journalName].filter(Boolean).join(' '), 3);

        return {
          eid,
          doi: e['prism:doi'] || null,
          title,
          journal_name: journalName,
          issn,
          e_issn: eIssn,
          volume: e['prism:volume'] || null,
          page_range: e['prism:pageRange'] || e['article-number'] || null,
          cover_date: coverDate,
          pub_year: pubYear,
          subtype: e.subtype || 'ar',
          subtype_description: e.subtypeDescription || 'Article',
          cited_by_count: parseInt(String(e['citedby-count'] || '0'), 10) || 0,
          open_access: String(e.openaccess) === '1' || e.openaccessFlag === true,
          creator: e['dc:creator'] || allAuthorNames[0] || null,
          authors_summary: allAuthorNames.slice(0, 15).join('; ') || e['dc:creator'] || null,
          unisimon_author_ids: usbAuIds,
          unisimon_author_names: usbAuNames,
          campuses: Array.from(campusesSet),
          countries,
          is_international_collab: isIntl,
          faculty_name: facultyName,
          program_name: apcMatch?.programa_academico || matchedRes?.program || null,
          scimago_quartile: quartile,
          has_apc_support: Boolean(apcMatch),
          apc_payment_id: apcMatch?.id || null,
          apc_paid_cop: Number(apcMatch?.valor_pagado_pesos || 0),
          sdg_goals: sdgGoals,
          sdg_source: apcMatch?.sdg_source || (sdgGoals.length > 0 ? 'SCOPUS_ABSTRACT_ELS' : null),
          auth_keywords: e.authkeywords ? String(e.authkeywords).slice(0, 1500) : null,
          abstract_text: e['dc:description'] ? String(e['dc:description']).slice(0, 4000) : null,
          synced_at: nowIso,
        };
      })
    );

    if (upserts.length > 0) {
      for (let i = 0; i < upserts.length; i += 150) {
        await admin.from('scopus_institutional_publications').upsert(upserts.slice(i, i + 150), { onConflict: 'eid' });
      }
    }

    invalidateServerCache();
    return NextResponse.json({ ok: true, year: targetYear, syncedCount: upserts.length });
  } catch (err: any) {
    console.error('[POST /api/scopus-catalog] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error sincronizando Scopus' }, { status: 500 });
  }
}
