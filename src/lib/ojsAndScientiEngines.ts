import https from 'https';
import { getArticlesServiceClient, ARTICLES_BUCKET } from './articlesCloudStore';

const OJS_EDITORIAL_STATS_PATH = 'state/ojs_editorial_stats.json';
const SCIENTI_GROUPS_META_PATH = 'state/scienti_groups_metadata.json';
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

function pickLocalizedText(val: any): string {
  if (!val) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'object') {
    return (
      val.es_ES ||
      val.es_CO ||
      val.en_US ||
      Object.values(val).find((v) => typeof v === 'string' && v.trim().length > 0) ||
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

async function fetchOjsApi(slug: string, endpoint: string, queryParams = ''): Promise<{ ok: boolean; status: number; data: any }> {
  const token = (process.env.OJS_API_TOKEN || '').trim();
  if (!token) return { ok: false, status: 401, data: null };

  const sep = endpoint.includes('?') ? '&' : '?';
  const url = `https://revistas.unisimon.edu.co/index.php/${slug}/api/v1/${endpoint}${sep}apiToken=${encodeURIComponent(token)}${queryParams}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'PubManagerUnisimon/2.0' },
      cache: 'no-store',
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
  const { data: blob, error } = await admin.storage.from(ARTICLES_BUCKET).download(OJS_EDITORIAL_STATS_PATH);
  if (error || !blob) return {};
  try {
    return JSON.parse(await blob.text()) || {};
  } catch {
    return {};
  }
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
  const { data: journals } = await admin.from('journals').select('id, name, ojs_url');
  if (!journals || journals.length === 0) {
    return { enabled: true, journalsSynced: 0, details: [] };
  }

  const statsStore = await loadOjsEditorialStatsStore();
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

  for (const j of journals) {
    const slug = extractOjsSlug(j.ojs_url);
    if (!slug) continue;

    // 1. Fetch latest submissions from OJS /api/v1/submissions
    const subRes = await fetchOjsApi(
      slug,
      'submissions',
      `&count=${submissionsLimit}&orderBy=dateSubmitted&orderDirection=DESC`
    );

    let submissionsInserted = 0;
    let submissionsUpdated = 0;
    const totalInOjs = Number(subRes.data?.itemsMax || 0);

    if (subRes.ok && Array.isArray(subRes.data?.items)) {
      const { data: existingRows } = await admin
        .from('journal_articles')
        .select('id, ojs_id, status, doi')
        .eq('journal_id', j.id);

      const byOjsId = new Map<number, any>();
      for (const r of existingRows || []) {
        if (r.ojs_id != null) byOjsId.set(Number(r.ojs_id), r);
      }

      for (const sub of subRes.data.items) {
        const ojsId = Number(sub.id);
        if (!ojsId) continue;

        const pub =
          (sub.publications || []).find((p: any) => p.id === sub.currentPublicationId) ||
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
          : new Date().toISOString();
        const modDate = sub.lastModified
          ? `${String(sub.lastModified).replace(' ', 'T')}+00:00`
          : subDate;

        const existing = byOjsId.get(ojsId);
        if (existing) {
          if (existing.status !== mappedStatus || (!existing.doi && doi)) {
            await admin
              .from('journal_articles')
              .update({
                status: mappedStatus,
                doi: doi || existing.doi,
                last_modified: modDate,
              })
              .eq('id', existing.id);
            submissionsUpdated++;
          }
        } else {
          const { error: insErr } = await admin.from('journal_articles').insert({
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
          });
          if (!insErr) {
            submissionsInserted++;
            byOjsId.set(ojsId, { ojs_id: ojsId, status: mappedStatus, doi });
          }
        }
      }
    }

    // 2. Sync Publication Abstract Views & PDF/Galley Downloads (/api/v1/stats/publications)
    const viewsRes = await fetchOjsApi(slug, 'stats/publications', `&count=${viewsLimit}`);
    let viewsSynced = 0;

    if (viewsRes.ok && Array.isArray(viewsRes.data?.items)) {
      const { data: existingViews } = await admin
        .from('article_views')
        .select('id, article_ojs_id')
        .eq('journal_id', j.id);
      const viewByOjsId = new Map<number, string>();
      for (const v of existingViews || []) {
        if (v.article_ojs_id != null) viewByOjsId.set(Number(v.article_ojs_id), v.id);
      }

      for (const vItem of viewsRes.data.items) {
        const pubObj = vItem.publication || {};
        const artOjsId = Number(pubObj.id);
        if (!artOjsId) continue;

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
          await admin.from('article_views').update(rowPayload).eq('id', existingViewId);
        } else {
          await admin.from('article_views').insert(rowPayload);
        }
        viewsSynced++;
      }
    }

    // 3. Sync Official Editorial Stats (/api/v1/stats/editorial)
    const edRes = await fetchOjsApi(slug, 'stats/editorial');
    let received = 0,
      accepted = 0,
      declined = 0,
      deskReject = 0,
      postReviewReject = 0,
      published = 0,
      inProgress = 0,
      daysToDecision: number | null = null;

    if (edRes.ok && Array.isArray(edRes.data)) {
      const getVal = (key: string) => {
        const found = edRes.data.find((x: any) => x.key === key);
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

    statsStore[j.id] = {
      journalId: j.id,
      journalName: j.name,
      slug,
      syncedAt: new Date().toISOString(),
      totalSubmissionsInOjs: totalInOjs,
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

    details.push({
      journalName: j.name,
      slug,
      totalInOjs,
      submissionsInserted,
      submissionsUpdated,
      viewsSynced,
      inProgress,
      rejectionRatePct,
    });
  }

  await admin.storage.from(ARTICLES_BUCKET).upload(
    OJS_EDITORIAL_STATS_PATH,
    Buffer.from(JSON.stringify(statsStore, null, 2), 'utf8'),
    { contentType: 'application/json', upsert: true }
  );

  return {
    enabled: true,
    syncedAt: new Date().toISOString(),
    journalsSynced: details.length,
    details,
  };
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
  const { data: blob, error } = await admin.storage.from(ARTICLES_BUCKET).download(SCIENTI_GROUPS_META_PATH);
  if (error || !blob) return {};
  try {
    return JSON.parse(await blob.text()) || {};
  } catch {
    return {};
  }
}

export async function syncScientiGroupsLive() {
  const admin = getArticlesServiceClient();
  const html = await fetchLatin1Html(SCIENTI_UNISIMON_URL);

  const rowMatches = [...html.matchAll(/<tr[^>]*class="(?:odd|even)"[^>]*>([\s\S]*?)<\/tr>/gi)];
  if (rowMatches.length === 0) {
    throw new Error('Scienti Minciencias no devolvió filas de grupos en este momento.');
  }

  const { data: existingGroups } = await admin.from('research_groups').select('*');
  const byCode = new Map<string, any>();
  for (const g of existingGroups || []) {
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
      const patch: Record<string, any> = {};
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

  await admin.storage.from(ARTICLES_BUCKET).upload(
    SCIENTI_GROUPS_META_PATH,
    Buffer.from(JSON.stringify(metaMap, null, 2), 'utf8'),
    { contentType: 'application/json', upsert: true }
  );

  return {
    syncedAt: new Date().toISOString(),
    convocatoria: callLabel,
    totalScientiGroups: rowMatches.length,
    insertedCount,
    updatedCount,
    leadersSynced: Object.keys(metaMap).length,
  };
}
