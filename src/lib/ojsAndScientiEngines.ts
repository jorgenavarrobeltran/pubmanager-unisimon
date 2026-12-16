import https from 'https';
import { getArticlesServiceClient } from './articlesCloudStore';

const SCIENTI_UNISIMON_URL =
  'https://scienti.minciencias.gov.co/ciencia-war/busquedaGrupoXInstitucionGrupos.do?codInst=603&sglPais=&sgDepartamento=&maxRows=100&grupos_tr_=true&grupos_p_=1&grupos_mr_=100';

export interface ScientiGroupMeta {
  code: string;
  name: string;
  leaderName: string;
  category: string;
  convocatoria: string;
  gruplacUrl: string | null;
}

export interface OjsEditorialStatsRecord {
  journalId: string;
  journalName: string;
  slug: string;
  syncedAt: string;
  totalSubmissionsInOjs: number;
  submissionsReceived: number;
  submissionsAccepted: number;
  submissionsDeclined: number;
  submissionsDeclinedDeskReject: number;
  submissionsDeclinedPostReview: number;
  submissionsPublished: number;
  submissionsInProgress: number;
  acceptanceRatePct: number;
  rejectionRatePct: number;
  daysToDecision: number | null;
}

function extractOjsSlug(ojsUrl: string | null | undefined): string | null {
  if (!ojsUrl) return null;
  const m = ojsUrl.match(/\/index\.php\/([^/?#]+)/i);
  return m ? m[1].trim() : null;
}

function pickLocalizedText(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'object') {
    const rec = val as Record<string, unknown>;
    return (
      rec.es_ES ||
      rec.es_CO ||
      rec.en_US ||
      Object.values(rec).find((v) => typeof v === 'string' && v.trim().length > 0) ||
      ''
    )
      .toString()
      .trim();
  }
  return '';
}

function mapOjsStatusAndStage(status: number, stageId: number): string {
  // OJS 3.x: STATUS_QUEUED=1, STATUS_PUBLISHED=3, STATUS_DECLINED=4, STATUS_SCHEDULED=5
  if (status === 3 || status === 5) return 'Publicado';
  if (status === 4) return 'Rechazado';
  // stageId=3 is External Review
  if (stageId === 3) return 'Revisión';
  return 'Envío';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchOjsApi(slug: string, endpoint: string, queryParams = ''): Promise<{ ok: boolean; status: number; data: any }> {
  const token = (process.env.OJS_API_TOKEN || '').trim();
  if (!token) return { ok: false, status: 401, data: null };

  const sep = endpoint.includes('?') ? '&' : '?';
  const url = `https://revistas.unisimon.edu.co/index.php/${slug}/api/v1/${endpoint}${sep}apiToken=${encodeURIComponent(token)}${queryParams}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'PubManagerUnisimon/2.0' },
      cache: 'no-store',
      signal: AbortSignal.timeout(22000),
    });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    const data = await res.json();
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

export async function loadOjsEditorialStatsStore(): Promise<Record<string, OjsEditorialStatsRecord>> {
  const admin = getArticlesServiceClient();
  const { data: rows, error } = await admin.from('journal_ojs_editorial_stats').select('*');
  if (error || !rows) return {};
  const out: Record<string, OjsEditorialStatsRecord> = {};
  for (const r of rows) {
    out[r.journal_id] = {
      journalId: r.journal_id,
      journalName: r.journal_name || '',
      slug: r.slug || '',
      syncedAt: r.synced_at,
      totalSubmissionsInOjs: Number(r.total_submissions_in_ojs || 0),
      submissionsReceived: Number(r.submissions_received || 0),
      submissionsAccepted: Number(r.submissions_accepted || 0),
      submissionsDeclined: Number(r.submissions_declined || 0),
      submissionsDeclinedDeskReject: Number(r.submissions_declined_desk_reject || 0),
      submissionsDeclinedPostReview: Number(r.submissions_declined_post_review || 0),
      submissionsPublished: Number(r.submissions_published || 0),
      submissionsInProgress: Number(r.submissions_in_progress || 0),
      acceptanceRatePct: Number(r.acceptance_rate_pct || 0),
      rejectionRatePct: Number(r.rejection_rate_pct || 0),
      daysToDecision: r.days_to_decision != null ? Number(r.days_to_decision) : null,
    };
  }
  return out;
}

/**
 * Conector Oficial OJS REST API v1 (usando OJS_API_TOKEN):
 * 1) Sincroniza envíos vivos (`Publicado`, `Rechazado`, `Revisión`, `Envío`) en `journal_articles`.
 * 2) Sincroniza lecturas de resumen y descargas PDF/HTML (`stats/publications`) en `article_views` para las 5 revistas.
 * 3) Extrae indicadores editoriales oficiales (`stats/editorial`) y los guarda en Supabase Cloud.
 */
export async function syncAllOjsJournalsViaRestApi(submissionsLimit = 100, viewsLimit = 80) {
  const token = (process.env.OJS_API_TOKEN || '').trim();
  if (!token) {
    return { enabled: false, journalsSynced: 0, details: [] };
  }

  const admin = getArticlesServiceClient();
  const { data: journals } = await admin
    .from('journals')
    .select('id, name, ojs_url, area, specialty');
  if (!journals || journals.length === 0) {
    return { enabled: true, journalsSynced: 0, details: [] };
  }

  const [{ classifyTextIntoSdgs, OFFICIAL_17_SDGS }, statsStore] = await Promise.all([
    import('./sdgAndCnaEngine'),
    loadOjsEditorialStatsStore(),
  ]);

  interface OjsSubmissionPublicationPayload {
    id?: number;
    fullTitle?: unknown;
    title?: unknown;
    locale?: string;
    datePublished?: string;
    urlPublished?: string;
    authorsStringShort?: string;
    'pub-id::doi'?: string;
  }

  interface OjsSubmissionItemPayload {
    id?: number;
    status?: number;
    stageId?: number;
    locale?: string;
    dateSubmitted?: string;
    lastModified?: string;
    urlPublished?: string;
    currentPublicationId?: number;
    publications?: OjsSubmissionPublicationPayload[];
  }

  interface OjsViewItemPayload {
    publication?: { id?: number; fullTitle?: unknown };
    abstractViews?: number;
    galleyViews?: number;
    pdfViews?: number;
    htmlViews?: number;
    otherViews?: number;
  }

  interface OjsEditorialStatEntry {
    key?: string;
    value?: number;
  }

  interface ExistingArticleLite {
    id: string;
    ojs_id: number | null;
    status: string | null;
    doi: string | null;
  }

  interface ExistingViewLite {
    id: string;
    article_ojs_id: number | null;
  }

  const perJournalResults = await Promise.all(
    journals.map(async (j) => {
      const slug = extractOjsSlug(j.ojs_url);
      if (!slug) return null;

      // 1–3. Fetch OJS endpoints and current DB rows for this journal in parallel
      const [subRes, viewsRes, edRes, existingArtsRes, existingViewsRes] = await Promise.all([
        fetchOjsApi(
          slug,
          'submissions',
          `&count=${submissionsLimit}&orderBy=dateSubmitted&orderDirection=DESC`
        ),
        fetchOjsApi(slug, 'stats/publications', `&count=${viewsLimit}`),
        fetchOjsApi(slug, 'stats/editorial'),
        admin
          .from('journal_articles')
          .select('id, ojs_id, status, doi')
          .eq('journal_id', j.id)
          .range(0, 4999),
        admin
          .from('article_views')
          .select('id, article_ojs_id')
          .eq('journal_id', j.id)
          .range(0, 4999),
      ]);

      let submissionsInserted = 0;
      let submissionsUpdated = 0;
      const totalInOjs = Number(subRes.data?.itemsMax || 0);
      const nowIso = new Date().toISOString();

      if (subRes.ok && Array.isArray(subRes.data?.items)) {
        const byOjsId = new Map<number, ExistingArticleLite>();
        for (const r of (existingArtsRes.data || []) as ExistingArticleLite[]) {
          if (r.ojs_id != null) byOjsId.set(Number(r.ojs_id), r);
        }

        const articlesToInsert: Array<Record<string, unknown>> = [];
        const articlesToUpdate: Array<{ id: string; status: string; doi: string | null; last_modified: string }> = [];
        const seenInsertIds = new Set<number>();

        for (const sub of subRes.data.items as OjsSubmissionItemPayload[]) {
          const ojsId = Number(sub.id);
          if (!ojsId) continue;

          const pub =
            (sub.publications || []).find((p) => p.id === sub.currentPublicationId) ||
            sub.publications?.[0] ||
            {};
          const title = pickLocalizedText(pub.fullTitle) || pickLocalizedText(pub.title);
          if (!title || title.length < 5) continue;
          if (/^(preliminares|tabla de contenido|contenido)$/i.test(title)) continue;

          const mappedStatus = mapOjsStatusAndStage(Number(sub.status), Number(sub.stageId));
          const doi = pub['pub-id::doi'] ? String(pub['pub-id::doi']).trim() : null;
          const subDate = sub.dateSubmitted
            ? `${String(sub.dateSubmitted).replace(' ', 'T')}+00:00`
            : pub.datePublished
            ? `${pub.datePublished}T00:00:00+00:00`
            : nowIso;
          const modDate = sub.lastModified
            ? `${String(sub.lastModified).replace(' ', 'T')}+00:00`
            : subDate;

          const existing = byOjsId.get(ojsId);
          if (existing) {
            if (existing.status !== mappedStatus || (!existing.doi && doi)) {
              articlesToUpdate.push({
                id: existing.id,
                status: mappedStatus,
                doi: doi || existing.doi,
                last_modified: modDate,
              });
            }
          } else if (!seenInsertIds.has(ojsId)) {
            seenInsertIds.add(ojsId);
            const textBlob = [title, j.name, j.area, j.specialty].filter(Boolean).join(' ');
            const lexGoals = classifyTextIntoSdgs(textBlob, 2);
            const sdgDetails =
              lexGoals.length > 0
                ? lexGoals.map((g) => ({
                    sdg: g,
                    code: `ODS ${g}`,
                    label: OFFICIAL_17_SDGS.find((x) => x.sdg === g)?.shortTitle || `ODS ${g}`,
                    score: 0.65,
                    provider: 'ojs_metadata_nlp',
                  }))
                : [];

            articlesToInsert.push({
              journal_id: j.id,
              ojs_id: ojsId,
              title: title.slice(0, 500),
              language: pub.locale || sub.locale || 'es_ES',
              doi,
              ojs_url: pub.urlPublished || sub.urlPublished || null,
              status: mappedStatus,
              submission_date: subDate,
              last_modified: modDate,
              source: pub.authorsStringShort || null,
              ...(lexGoals.length > 0
                ? {
                    sdg_goals: lexGoals,
                    sdg_source: 'OJS_METADATA_NLP',
                    sdg_details: sdgDetails,
                    sdg_updated_at: nowIso,
                  }
                : {}),
            });
          }
        }

        if (articlesToInsert.length > 0) {
          const { error: insErr } = await admin.from('journal_articles').insert(articlesToInsert);
          if (!insErr) submissionsInserted = articlesToInsert.length;
        }

        if (articlesToUpdate.length > 0) {
          await Promise.all(
            articlesToUpdate.map(async (upd) => {
              const { error: updErr } = await admin
                .from('journal_articles')
                .update({
                  status: upd.status,
                  doi: upd.doi,
                  last_modified: upd.last_modified,
                })
                .eq('id', upd.id);
              if (!updErr) submissionsUpdated++;
            })
          );
        }
      }

      // Batch upsert/insert Publication Abstract Views & PDF/Galley Downloads
      let viewsSynced = 0;
      if (viewsRes.ok && Array.isArray(viewsRes.data?.items)) {
        const viewByOjsId = new Map<number, string>();
        for (const v of (existingViewsRes.data || []) as ExistingViewLite[]) {
          if (v.article_ojs_id != null) viewByOjsId.set(Number(v.article_ojs_id), v.id);
        }

        const viewsToUpdate: Array<Record<string, unknown>> = [];
        const viewsToInsert: Array<Record<string, unknown>> = [];
        const seenViewOjsIds = new Set<number>();

        for (const vItem of viewsRes.data.items as OjsViewItemPayload[]) {
          const pubObj = vItem.publication || {};
          const artOjsId = Number(pubObj.id);
          if (!artOjsId || seenViewOjsIds.has(artOjsId)) continue;
          seenViewOjsIds.add(artOjsId);

          const vTitle = pickLocalizedText(pubObj.fullTitle) || `Artículo #${artOjsId}`;
          const rowPayload = {
            journal_id: j.id,
            article_ojs_id: artOjsId,
            title: vTitle.slice(0, 500),
            abstract_views: Number(vItem.abstractViews || 0),
            total_galley_views: Number(vItem.galleyViews || 0),
            pdf_views: Number(vItem.pdfViews || 0),
            html_views: Number(vItem.htmlViews || 0),
            other_views: Number(vItem.otherViews || 0),
          };

          const existingViewId = viewByOjsId.get(artOjsId);
          if (existingViewId) {
            viewsToUpdate.push({ id: existingViewId, ...rowPayload });
          } else {
            viewsToInsert.push(rowPayload);
          }
          viewsSynced++;
        }

        await Promise.all([
          viewsToUpdate.length > 0
            ? admin.from('article_views').upsert(viewsToUpdate, { onConflict: 'id' })
            : Promise.resolve(),
          viewsToInsert.length > 0
            ? admin.from('article_views').insert(viewsToInsert)
            : Promise.resolve(),
        ]);
      }

      // Parse Official Editorial Stats (/api/v1/stats/editorial)
      let received = 0,
        accepted = 0,
        declined = 0,
        deskReject = 0,
        postReviewReject = 0,
        published = 0,
        inProgress = 0,
        daysToDecision: number | null = null;

      if (edRes.ok && Array.isArray(edRes.data)) {
        const edEntries = edRes.data as OjsEditorialStatEntry[];
        const getVal = (key: string) => {
          const found = edEntries.find((x) => x.key === key);
          return found ? Number(found.value || 0) : 0;
        };
        received = getVal('submissionsReceived');
        accepted = getVal('submissionsAccepted');
        declined = getVal('submissionsDeclined');
        deskReject = getVal('submissionsDeclinedDeskReject');
        postReviewReject = getVal('submissionsDeclinedPostReview');
        published = getVal('submissionsPublished');
        inProgress = getVal('submissionsInProgress');
        const dtd = getVal('daysToDecision');
        daysToDecision = dtd > 0 ? dtd : null;
      }

      const decided = accepted + declined;
      const rejectionRatePct = decided > 0 ? Math.round((declined / decided) * 1000) / 10 : 0;
      const acceptanceRatePct = decided > 0 ? Math.round((accepted / decided) * 1000) / 10 : 0;

      const statRec: OjsEditorialStatsRecord = {
        journalId: j.id,
        journalName: j.name,
        slug,
        syncedAt: nowIso,
        totalSubmissionsInOjs: totalInOjs || statsStore[j.id]?.totalSubmissionsInOjs || 0,
        submissionsReceived: received,
        submissionsAccepted: accepted,
        submissionsDeclined: declined,
        submissionsDeclinedDeskReject: deskReject,
        submissionsDeclinedPostReview: postReviewReject,
        submissionsPublished: published,
        submissionsInProgress: inProgress,
        acceptanceRatePct,
        rejectionRatePct,
        daysToDecision,
      };

      return {
        statRec,
        detail: {
          journalName: j.name,
          slug,
          totalInOjs: statRec.totalSubmissionsInOjs,
          submissionsInserted,
          submissionsUpdated,
          viewsSynced,
          inProgress,
          rejectionRatePct,
        },
      };
    })
  );

  const details: Array<{
    journalName: string;
    slug: string;
    totalInOjs: number;
    submissionsInserted: number;
    submissionsUpdated: number;
    viewsSynced: number;
    inProgress: number;
    rejectionRatePct: number;
  }> = [];

  for (const res of perJournalResults) {
    if (!res) continue;
    statsStore[res.statRec.journalId] = res.statRec;
    details.push(res.detail);
  }

  const ojsRows = Object.values(statsStore).map((r) => ({
    journal_id: r.journalId,
    journal_name: r.journalName || null,
    slug: r.slug || null,
    total_submissions_in_ojs: Number(r.totalSubmissionsInOjs || 0),
    submissions_received: Number(r.submissionsReceived || 0),
    submissions_accepted: Number(r.submissionsAccepted || 0),
    submissions_declined: Number(r.submissionsDeclined || 0),
    submissions_declined_desk_reject: Number(r.submissionsDeclinedDeskReject || 0),
    submissions_declined_post_review: Number(r.submissionsDeclinedPostReview || 0),
    submissions_published: Number(r.submissionsPublished || 0),
    submissions_in_progress: Number(r.submissionsInProgress || 0),
    acceptance_rate_pct: Number(r.acceptanceRatePct || 0),
    rejection_rate_pct: Number(r.rejectionRatePct || 0),
    days_to_decision: r.daysToDecision != null ? Number(r.daysToDecision) : null,
    synced_at: r.syncedAt || new Date().toISOString(),
  }));
  if (ojsRows.length > 0) {
    await admin.from('journal_ojs_editorial_stats').upsert(ojsRows, { onConflict: 'journal_id' });
  }

  await syncOjsIssueBenchmarksLive().catch(() => null);

  return {
    enabled: true,
    syncedAt: new Date().toISOString(),
    journalsSynced: details.length,
    details,
  };
}

/**
 * Sincroniza fascículo por fascículo (`/api/v1/issues` + `/api/v1/issues/{id}`) en las 5 revistas OJS
 * para obtener el promedio empírico real de artículos publicados por número (ventana cerrada 2023-2025)
 * y el conteo exacto de artículos publicados en los fascículos de 2024, 2025 y 2026.
 */
export async function syncOjsIssueBenchmarksLive() {
  const token = (process.env.OJS_API_TOKEN || '').trim();
  if (!token) return { enabled: false, rows: [] };

  const admin = getArticlesServiceClient();
  const { data: journals } = await admin.from('journals').select('id, name, ojs_url');
  if (!journals || journals.length === 0) return { enabled: true, rows: [] };

  const currentYear = new Date().getFullYear();

  interface OjsIssueLitePayload {
    id?: number;
    year?: number;
    volume?: string | number | null;
    number?: string | number | null;
    datePublished?: string | null;
    articles?: unknown[];
  }

  const issueResults = await Promise.all(
    journals.map(async (j) => {
      const slug = extractOjsSlug(j.ojs_url);
      if (!slug) return null;

      const listRes = await fetchOjsApi(slug, 'issues', '&isPublished=true&count=12');
      if (!listRes.ok || !Array.isArray(listRes.data?.items)) return null;

      const topIssues = (listRes.data.items as OjsIssueLitePayload[]).slice(0, 10);
      const detailedIssues = await Promise.all(
        topIssues.map(async (iss) => {
          const detRes = await fetchOjsApi(slug, `issues/${iss.id}`);
          const det = (detRes.ok && detRes.data ? detRes.data : iss) as OjsIssueLitePayload;
          const articlesCount = Array.isArray(det.articles) ? det.articles.length : 0;
          return {
            id: Number(iss.id),
            year: Number(iss.year || 0),
            volume: iss.volume ?? null,
            number: String(iss.number ?? ''),
            datePublished: iss.datePublished ? String(iss.datePublished).slice(0, 10) : null,
            articlesCount,
          };
        })
      );

      const closedBaselineIssues = detailedIssues.filter(
        (x) => x.year >= currentYear - 3 && x.year <= currentYear - 1 && x.articlesCount > 0
      );
      const issuesByClosedYear = new Map<number, number>();
      for (const x of closedBaselineIssues) {
        issuesByClosedYear.set(x.year, (issuesByClosedYear.get(x.year) || 0) + 1);
      }
      const issuesPerYear =
        issuesByClosedYear.size > 0
          ? Math.max(
              1,
              Math.round(
                Array.from(issuesByClosedYear.values()).reduce((a, b) => a + b, 0) / issuesByClosedYear.size
              )
            )
          : 2;

      const avgPerIssue =
        closedBaselineIssues.length > 0
          ? Math.round(
              (closedBaselineIssues.reduce((acc, x) => acc + x.articlesCount, 0) / closedBaselineIssues.length) * 10
            ) / 10
          : 12;

      const annualExpected = Math.max(issuesPerYear, Math.round(avgPerIssue * issuesPerYear));

      const pub2024 = detailedIssues
        .filter((x) => x.year === 2024)
        .reduce((acc, x) => acc + x.articlesCount, 0);
      const pub2025 = detailedIssues
        .filter((x) => x.year === 2025)
        .reduce((acc, x) => acc + x.articlesCount, 0);
      const issues2026 = detailedIssues.filter((x) => x.year === 2026);
      const pub2026 = issues2026.reduce((acc, x) => acc + x.articlesCount, 0);

      const issues2026Summary = issues2026
        .slice()
        .reverse()
        .map((x) => `Vol. ${x.volume || ''} Núm. ${x.number} (${x.articlesCount} art.)`)
        .join(' + ');

      return {
        journal_id: j.id,
        journal_name: j.name,
        slug,
        issues_per_year: issuesPerYear,
        avg_articles_per_issue: avgPerIssue,
        annual_expected_articles: annualExpected,
        articles_published_2024: pub2024,
        articles_published_2025: pub2025,
        articles_published_2026: pub2026,
        issues_2026_summary: issues2026Summary || null,
        recent_issues: detailedIssues,
        synced_at: new Date().toISOString(),
      };
    })
  );

  const upserts = issueResults.filter((x): x is NonNullable<typeof x> => x !== null);

  if (upserts.length > 0) {
    await admin.from('journal_ojs_issue_stats').upsert(upserts, { onConflict: 'journal_id' });
  }

  return { enabled: true, rows: upserts };
}

/* ============================================================================
 * SINCRONIZACIÓN OFICIAL SCIENTI MINCIENCIAS (codInst=603 — 46 Grupos Unisimón)
 * ============================================================================ */
function fetchLatin1Html(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: { 'User-Agent': 'PubManagerUnisimon/2.0' },
        rejectUnauthorized: false,
        timeout: 15000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          const ct = (res.headers['content-type'] || '').toLowerCase();
          resolve(ct.includes('8859') || ct.includes('latin1') ? buf.toString('latin1') : buf.toString('utf8'));
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Tiempo de espera agotado conectando con Scienti Minciencias'));
    });
    req.on('error', reject);
  });
}

function toTitleCaseName(raw: string): string {
  const lowerParticles = new Set(['de', 'del', 'la', 'las', 'los', 'y']);
  return (raw || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w, idx) => {
      const lw = w.toLowerCase();
      if (idx > 0 && lowerParticles.has(lw)) return lw;
      return lw.charAt(0).toUpperCase() + lw.slice(1);
    })
    .join(' ');
}

export async function loadScientiGroupsMetaStore(): Promise<Record<string, ScientiGroupMeta>> {
  const admin = getArticlesServiceClient();
  const { data: rows, error } = await admin.from('scienti_groups_directory').select('*');
  if (error || !rows) return {};
  const out: Record<string, ScientiGroupMeta> = {};
  for (const g of rows) {
    out[g.code] = {
      code: g.code,
      name: g.name,
      leaderName: g.leader_name || '',
      category: g.category || '',
      convocatoria: g.convocatoria || '',
      gruplacUrl: g.gruplac_url || null,
    };
  }
  return out;
}

export async function syncScientiGroupsLive() {
  const admin = getArticlesServiceClient();
  const html = await fetchLatin1Html(SCIENTI_UNISIMON_URL);

  const rowMatches = [...html.matchAll(/<tr[^>]*class="(?:odd|even)"[^>]*>([\s\S]*?)<\/tr>/gi)];
  if (rowMatches.length === 0) {
    throw new Error('Scienti Minciencias no devolvió filas de grupos en este momento.');
  }

  interface ExistingResearchGroupRow {
    id: string;
    code?: string | null;
    category_2024?: string | null;
    mentor_email?: string | null;
    mentor_name?: string | null;
  }

  const { data: existingGroups } = await admin.from('research_groups').select('*');
  const byCode = new Map<string, ExistingResearchGroupRow>();
  for (const g of (existingGroups || []) as ExistingResearchGroupRow[]) {
    if (g.code) byCode.set(String(g.code).trim().toUpperCase(), g);
  }

  const metaMap: Record<string, ScientiGroupMeta> = await loadScientiGroupsMetaStore();
  let insertedCount = 0;
  let updatedCount = 0;
  let callLabel = 'Convocatoria 957 de 2024';

  for (const m of rowMatches) {
    const tds = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((td) =>
      td[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    );
    const code = (tds[1] || '').toUpperCase();
    const name = tds[2] || '';
    const rawLeader = tds[3] || '';
    const leaderFormatted = toTitleCaseName(rawLeader);
    const rawCat = (tds[6] || '').replace(/^Categor[ií]a\s+/i, '').trim() || 'Reconocido';
    if (tds[7]) callLabel = tds[7];
    if (!code.startsWith('COL') || !name) continue;

    const hrefMatch = m[1].match(/href="([^"]*gruplac[^"]*)"/i);
    const gruplacUrl = hrefMatch ? hrefMatch[1].trim() : null;

    metaMap[code] = {
      code,
      name,
      leaderName: leaderFormatted,
      category: rawCat,
      convocatoria: callLabel,
      gruplacUrl,
    };

    const existing = byCode.get(code);
    if (existing) {
      const patch: Record<string, unknown> = {};
      if (existing.category_2024 !== rawCat) patch.category_2024 = rawCat;
      // Separate Leader from Mentor: if mentor_email is empty and mentor_name had the raw Scienti leader, clear mentor_name
      if (
        !existing.mentor_email &&
        existing.mentor_name &&
        existing.mentor_name.toLowerCase().trim() === rawLeader.toLowerCase().trim()
      ) {
        patch.mentor_name = null;
      }
      if (Object.keys(patch).length > 0) {
        patch.updated_at = new Date().toISOString();
        const { error } = await admin.from('research_groups').update(patch).eq('id', existing.id);
        if (!error) updatedCount++;
      }
    } else {
      const { error } = await admin.from('research_groups').insert({
        code,
        name,
        category_2024: rawCat,
        mentor_name: null,
        member_count: 0,
      });
      if (!error) insertedCount++;
    }
  }

  const scientiRows = Object.values(metaMap).map((g) => ({
    code: g.code,
    name: g.name,
    leader_name: g.leaderName || null,
    category: g.category || null,
    convocatoria: g.convocatoria || null,
    gruplac_url: g.gruplacUrl || null,
    synced_at: new Date().toISOString(),
  }));
  if (scientiRows.length > 0) {
    await admin.from('scienti_groups_directory').upsert(scientiRows, { onConflict: 'code' });
  }

  return {
    syncedAt: new Date().toISOString(),
    convocatoria: callLabel,
    totalScientiGroups: rowMatches.length,
    insertedCount,
    updatedCount,
    leadersSynced: Object.keys(metaMap).length,
  };
}
