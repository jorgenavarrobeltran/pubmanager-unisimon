import { NextRequest, NextResponse } from 'next/server';
import { fetchAllPgRows, getRelationalAdminClient } from '@/lib/docentesRelationalEngine';
import { elsevierFetchJson } from '@/lib/liveDataEngine';
import { OFFICIAL_UNISIMON_FACULTIES, normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import { classifyTextIntoSdgs, OFFICIAL_17_SDGS } from '@/lib/sdgAndCnaEngine';
import { lookupJournalInScimago } from '@/lib/scimagoEngine';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import {
  canViewProfessorFinancialInvestment,
  roleHasModuleAccess,
} from '@/lib/roleAccessMatrix';
import { getOrComputeServerCache, invalidateServerCache } from '@/lib/fastModuleCache';

const ALLOWED_ROLES = new Set([
  'admin',
  'vicerrector',
  'director',
  'coord_proyectos',
  'editor_libros',
  'editor_revista',
  'coord_libros',
  'editor_jefe',
  'asistente',
  'apoyo_metrik',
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

interface DiscontinuedSourceAuditRow {
  source_key: string | null;
  official_title: string | null;
  issns: string[] | string | null;
  status: string | null;
  discontinued_date_label: string | null;
  status_reason: string | null;
}

interface DiscontinuedSourcesIndex {
  byIssn: Map<string, DiscontinuedSourceAuditRow>;
  byTitle: Map<string, DiscontinuedSourceAuditRow>;
}

interface ScopusCatalogDbRow {
  eid: string;
  doi?: string | null;
  title: string;
  journal_name?: string | null;
  issn?: string | null;
  e_issn?: string | null;
  volume?: string | null;
  page_range?: string | null;
  cover_date?: string | null;
  pub_year: number;
  subtype?: string | null;
  subtype_description?: string | null;
  cited_by_count?: number | null;
  open_access?: boolean | null;
  creator?: string | null;
  authors_summary?: string | null;
  unisimon_author_names?: string[] | null;
  unisimon_author_ids?: string[] | null;
  campuses?: string[] | null;
  countries?: string[] | null;
  is_international_collab?: boolean | null;
  faculty_name?: string | null;
  program_name?: string | null;
  scimago_quartile?: string | null;
  has_apc_support?: boolean | null;
  apc_payment_id?: string | null;
  apc_paid_cop?: number | null;
  has_enago_support?: boolean | null;
  sdg_goals?: number[] | null;
  sdg_source?: string | null;
  auth_keywords?: string | null;
  abstract_text?: string | null;
  synced_at?: string | null;
}

interface ResearcherSyncRow {
  name?: string | null;
  legal_name?: string | null;
  faculty?: string | null;
  program?: string | null;
  scopus_author_id?: string | null;
  scopus_author_ids?: string[] | null;
}

interface ApcPaymentSyncRow {
  id: string;
  articulo?: string | null;
  scopus_eid?: string | null;
  scopus_doi?: string | null;
  facultad?: string | null;
  programa_academico?: string | null;
  cuartil?: string | null;
  valor_pagado_pesos?: number | string | null;
  sdg_goals?: number[] | null;
  sdg_source?: string | null;
}

interface ElsevierAfidNode {
  $?: string | null;
}

type ElsevierAfidRef = string | ElsevierAfidNode | null | undefined;

interface ElsevierScopusAffiliation {
  afid?: string | number | null;
  'affiliation-country'?: string | null;
}

interface ElsevierScopusAuthor {
  authid?: string | number | null;
  authname?: string | null;
  afid?: ElsevierAfidRef | ElsevierAfidRef[] | null;
}

interface ElsevierScopusEntry {
  error?: string | null;
  eid?: string | null;
  'prism:doi'?: string | null;
  'dc:title'?: string | null;
  'prism:publicationName'?: string | null;
  'prism:issn'?: string | null;
  'prism:eIssn'?: string | null;
  'prism:volume'?: string | null;
  'prism:pageRange'?: string | null;
  'article-number'?: string | null;
  'prism:coverDate'?: string | null;
  subtype?: string | null;
  subtypeDescription?: string | null;
  'citedby-count'?: string | number | null;
  openaccess?: string | number | null;
  openaccessFlag?: boolean | null;
  'dc:creator'?: string | null;
  'dc:description'?: string | null;
  authkeywords?: string | null;
  affiliation?: ElsevierScopusAffiliation | ElsevierScopusAffiliation[] | null;
  author?: ElsevierScopusAuthor | ElsevierScopusAuthor[] | null;
}

interface ElsevierSearchResults {
  entry?: ElsevierScopusEntry[];
  cursor?: {
    '@next'?: string | null;
  } | null;
}

function extractAfidValue(ref: ElsevierAfidRef): string {
  if (!ref) return '';
  if (typeof ref === 'string') return ref;
  return String(ref.$ || '');
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as Record<string, unknown>).message;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return fallback;
}

function cleanIssn8(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = String(raw).toUpperCase().replace(/[^0-9X]/g, '');
  if (!cleaned || /^0+$/.test(cleaned)) return null;
  if (cleaned.length === 8) return cleaned;
  if (cleaned.length === 7) return `0${cleaned}`;
  return null;
}

function extractCleanIssns(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    const out: string[] = [];
    for (const item of raw) {
      for (const code of extractCleanIssns(item)) {
        if (!out.includes(code)) out.push(code);
      }
    }
    return out;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    const direct = cleanIssn8(trimmed);
    if (direct) return [direct];
    const out: string[] = [];
    const parts = trimmed.split(/[,;|/\s[\]"']+/);
    for (const part of parts) {
      const c = cleanIssn8(part);
      if (c && !out.includes(c)) out.push(c);
    }
    return out;
  }
  return [];
}

function normalizeTitleNoAccents(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function loadDiscontinuedSourcesIndex(
  admin: ReturnType<typeof getRelationalAdminClient>,
): Promise<DiscontinuedSourcesIndex> {
  const auditRows: DiscontinuedSourceAuditRow[] = [];
  try {
    const step = 1000;
    let from = 0;
    while (true) {
      const { data, error } = await admin
        .from('scopus_source_coverage_audit')
        .select(
          'source_key, official_title, issns, status, discontinued_date_label, status_reason',
        )
        .eq('status', 'DESCONTINUADA_SCOPUS')
        .range(from, from + step - 1);
      if (error || !Array.isArray(data) || data.length === 0) break;
      auditRows.push(...(data as DiscontinuedSourceAuditRow[]));
      if (data.length < step) break;
      from += step;
    }
  } catch {
    // Fallback silencioso a [] si la tabla aún no existe o falla la consulta
  }

  const byIssn = new Map<string, DiscontinuedSourceAuditRow>();
  const byTitle = new Map<string, DiscontinuedSourceAuditRow>();

  for (const item of auditRows) {
    for (const code of extractCleanIssns(item.issns)) {
      if (!byIssn.has(code)) {
        byIssn.set(code, item);
      }
    }
    const normTitle = normalizeTitleNoAccents(item.official_title);
    if (normTitle.length >= 3 && !byTitle.has(normTitle)) {
      byTitle.set(normTitle, item);
    }
  }

  return { byIssn, byTitle };
}

function enrichRowWithDiscontinuedAudit<
  T extends {
    issn?: string | null;
    e_issn?: string | null;
    journal_name?: string | null;
    subtype?: string | null;
  },
>(
  row: T,
  index: DiscontinuedSourcesIndex,
): T & {
  source_discontinued: boolean;
  source_discontinued_label: string | null;
} {
  const rowIssns = [
    ...extractCleanIssns(row.issn),
    ...extractCleanIssns(row.e_issn),
  ];

  let match: DiscontinuedSourceAuditRow | undefined;
  for (const code of rowIssns) {
    const found = index.byIssn.get(code);
    if (found) {
      match = found;
      break;
    }
  }

  if (!match && rowIssns.length === 0) {
    const subtype = String(row.subtype || '').trim().toLowerCase();
    if (subtype !== 'cp' && subtype !== 'ch' && subtype !== 'bk') {
      const normJournal = normalizeTitleNoAccents(row.journal_name);
      if (normJournal.length >= 3) {
        match = index.byTitle.get(normJournal);
      }
    }
  }

  return {
    ...row,
    source_discontinued: Boolean(match),
    source_discontinued_label: match
      ? String(match.discontinued_date_label || '').trim() ||
        'Cobertura cerrada en Scopus'
      : null,
  };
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
    const canSeePrices = canViewProfessorFinancialInvestment(caller.role, caller.email);

    if (
      !ALLOWED_ROLES.has(effectiveRole) ||
      !roleHasModuleAccess(caller.role, 'scopus', caller.email, caller.docId)
    ) {
      return NextResponse.json({ error: 'Acceso restringido al equipo directivo, decanaturas y editorial.' }, { status: 403 });
    }

    const admin = getRelationalAdminClient();
    const url = new URL(req.url);
    const detailEid = (url.searchParams.get('eid') || '').trim();
    const forceRefresh = url.searchParams.get('refresh') === '1';

    if (detailEid) {
      const [{ data: row, error }, auditIndex] = await Promise.all([
        admin
          .from('scopus_institutional_publications')
          .select('*')
          .eq('eid', detailEid)
          .maybeSingle(),
        loadDiscontinuedSourcesIndex(admin),
      ]);
      if (error) throw error;
      const enrichedPublication = row
        ? enrichRowWithDiscontinuedAudit(row as ScopusCatalogDbRow, auditIndex)
        : null;
      return NextResponse.json({
        publication:
          enrichedPublication && !canSeePrices
            ? { ...enrichedPublication, apc_paid_cop: null }
            : enrichedPublication,
      });
    }

    const facultyScope = effectiveRole === 'decano_facultad' ? caller.canonicalFaculty : null;

    const payload = await getOrComputeServerCache(
      'scopus-catalog-v2',
      facultyScope || 'ALL',
      async () => {
        // Fetch lightweight list columns (excluding abstract_text so 2,400+ rows load in <250ms)
        const [allRows, auditIndex] = await Promise.all([
          fetchAllPgRows<ScopusCatalogDbRow>(
            admin,
            'scopus_institutional_publications',
            'eid, doi, title, journal_name, issn, e_issn, volume, page_range, cover_date, pub_year, subtype, subtype_description, cited_by_count, open_access, creator, authors_summary, unisimon_author_names, campuses, countries, is_international_collab, faculty_name, program_name, scimago_quartile, has_apc_support, apc_payment_id, apc_paid_cop, has_enago_support, sdg_goals, sdg_source, synced_at',
            { column: 'pub_year', ascending: false }
          ),
          loadDiscontinuedSourcesIndex(admin),
        ]);

        const scopedRows = facultyScope ? allRows.filter((r) => r.faculty_name === facultyScope) : allRows;

        scopedRows.sort((a, b) => {
          if (b.pub_year !== a.pub_year) return b.pub_year - a.pub_year;
          const ca = a.cover_date || '';
          const cb = b.cover_date || '';
          if (cb !== ca) return cb.localeCompare(ca);
          return (b.cited_by_count || 0) - (a.cited_by_count || 0);
        });

        const rows = scopedRows.map((r) => enrichRowWithDiscontinuedAudit(r, auditIndex));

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
      canSeePrices,
      ...payload,
      publications: canSeePrices
        ? payload.publications
        : payload.publications.map((pub) => ({ ...pub, apc_paid_cop: null })),
    });
  } catch (err: unknown) {
    console.error('[GET /api/scopus-catalog] Error:', err);
    return NextResponse.json({ error: getErrorMessage(err, 'Error consultando catálogo Scopus') }, { status: 500 });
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

    const body = (await req.json().catch(() => ({}))) as { year?: number | string };
    const targetYear = Number(body?.year || new Date().getFullYear());

    const [researchers, apcRows] = await Promise.all([
      fetchAllPgRows<ResearcherSyncRow>(admin, 'researchers', 'name, legal_name, faculty, program, scopus_author_id, scopus_author_ids'),
      fetchAllPgRows<ApcPaymentSyncRow>(admin, 'apc_payments', 'id, articulo, scopus_eid, scopus_doi, facultad, programa_academico, cuartil, valor_pagado_pesos, sdg_goals, sdg_source'),
    ]);

    const resByAuId = new Map<string, ResearcherSyncRow>();
    for (const r of researchers) {
      const ids = [r.scopus_author_id, ...(Array.isArray(r.scopus_author_ids) ? r.scopus_author_ids : [])]
        .map((x) => String(x || '').replace(/\D/g, ''))
        .filter(Boolean);
      for (const id of ids) resByAuId.set(id, r);
    }

    const apcByEid = new Map<string, ApcPaymentSyncRow>();
    const apcByDoi = new Map<string, ApcPaymentSyncRow>();
    for (const p of apcRows) {
      if (p.scopus_eid) apcByEid.set(String(p.scopus_eid).trim(), p);
      const d = normDoi(p.scopus_doi);
      if (d) apcByDoi.set(d, p);
    }

    // Sync targetYear via Elsevier cursor
    const q = `(AF-ID(60106970) OR AF-ID(60112687)) AND PUBYEAR = ${targetYear}`;
    let cursor = '*';
    const fetchedEntries: ElsevierScopusEntry[] = [];
    let pages = 0;

    while (cursor && pages < 25) {
      const res = await elsevierFetchJson(
        `https://api.elsevier.com/content/search/scopus?query=${encodeURIComponent(q)}&count=25&cursor=${encodeURIComponent(cursor)}&view=COMPLETE`
      );
      if (!res.ok) break;
      const payloadData = (res.data ?? {}) as { 'search-results'?: ElsevierSearchResults };
      const sr: ElsevierSearchResults = payloadData['search-results'] ?? {};
      const batch = Array.isArray(sr.entry)
        ? sr.entry.filter((e): e is ElsevierScopusEntry => Boolean(e && !e.error && e.eid))
        : [];
      if (batch.length === 0) break;
      fetchedEntries.push(...batch);
      const nextCursor = sr.cursor?.['@next'];
      if (!nextCursor || nextCursor === cursor) break;
      cursor = nextCursor;
      pages++;
    }

    const nowIso = new Date().toISOString();
    const upserts = await Promise.all(
      fetchedEntries.map(async (e: ElsevierScopusEntry) => {
        const eid = String(e.eid || '').trim();
        const doi = normDoi(e['prism:doi']);
        const title = String(e['dc:title'] || 'Sin título').trim();
        const journalName = e['prism:publicationName'] || null;
        const issn = e['prism:issn'] || null;
        const eIssn = e['prism:eIssn'] || null;
        const coverDate = e['prism:coverDate'] || null;
        const pubYear = coverDate ? parseInt(String(coverDate).slice(0, 4), 10) || targetYear : targetYear;

        const affs: ElsevierScopusAffiliation[] = Array.isArray(e.affiliation)
          ? e.affiliation
          : e.affiliation
            ? [e.affiliation]
            : [];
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

        const authorsArr: ElsevierScopusAuthor[] = Array.isArray(e.author)
          ? e.author
          : e.author
            ? [e.author]
            : [];
        const allAuthorNames = authorsArr.map((a) => a?.authname || '').filter(Boolean);
        const usbAuIds: string[] = [];
        const usbAuNames: string[] = [];
        let matchedRes: ResearcherSyncRow | null = null;

        for (const a of authorsArr) {
          const auId = String(a?.authid || '').replace(/\D/g, '');
          const dbRes = auId ? resByAuId.get(auId) : null;
          const afidList = Array.isArray(a?.afid)
            ? a.afid.map((x) => extractAfidValue(x))
            : a?.afid
              ? [extractAfidValue(a.afid)]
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
          Array.isArray(apcMatch?.sdg_goals) && apcMatch.sdg_goals.length > 0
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
  } catch (err: unknown) {
    console.error('[POST /api/scopus-catalog] Error:', err);
    return NextResponse.json({ error: getErrorMessage(err, 'Error sincronizando Scopus') }, { status: 500 });
  }
}
