import { getArticlesServiceClient } from './articlesCloudStore';

const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas de caché automática en PostgreSQL para cuidar límites de Google Scholar

/**
 * Mapeo institucional oficial de los perfiles de Google Scholar Citations
 * de las 5 revistas científicas de la Universidad Simón Bolívar.
 */
export const UNISIMON_SCHOLAR_PROFILES_BY_ID: Record<string, string> = {
  '85e7b727-c7c6-4535-a64c-4441caed3d17': 'vfUS4BoAAAAJ', // Justicia
  '3ceba12b-a865-45b7-9eef-45aecbb161da': '8W_FQIEAAAAJ', // Desarrollo Gerencial
  '01e09d21-f5be-4f28-b0b6-8919e41eea40': 'DhzkRJMAAAAJ', // Educación y Humanismo
  '9d41e3f1-ad73-45b9-9b90-6b24f1f17cf4': '7q6noXoAAAAJ', // Investigación e Innovación en Ingenierías
  '7a977743-5416-490a-8227-e1c81cf4a7f9': '3lxWJYoAAAAJ', // Psicogente
};

export interface GoogleScholarYearlyCitation {
  year: number;
  citations: number;
}

export interface GoogleScholarJournalMetrics {
  journalId: string;
  journalName: string;
  scholarUserId: string;
  scholarUrl: string;
  profileName: string | null;
  sinceLabel: string;
  citationsTotal: number;
  citationsRecent: number;
  hIndexTotal: number;
  hIndexRecent: number; // Índice h5 / ventana reciente de 5 años (clave para Publindex)
  i10Total: number;
  i10Recent: number;
  yearlyCitations: GoogleScholarYearlyCitation[];
  provider: 'serpapi' | 'direct_public_profile' | 'cached_fallback';
  updatedAt: string;
}

export interface GoogleScholarStorePayload {
  updatedAt: string;
  providerMode: 'serpapi' | 'direct_public_profile';
  gatedCount: number;
  note?: string;
  journals: Record<string, GoogleScholarJournalMetrics>;
}

/**
 * Extrae el parámetro `user=...` de cualquier URL de Google Scholar Citations
 * (ej. scholar.google.com o scholar.google.es, con o sin authuser/hl).
 */
export function extractScholarUserId(urlOrId?: string | null): string | null {
  if (!urlOrId) return null;
  const trimmed = urlOrId.trim();
  if (/^[A-Za-z0-9_-]{12}$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const u = parsed.searchParams.get('user');
    if (u && /^[A-Za-z0-9_-]{8,20}$/.test(u)) return u;
  } catch {
    const match = trimmed.match(/[?&]user=([A-Za-z0-9_-]{8,20})/);
    if (match?.[1]) return match[1];
  }
  return null;
}

export function buildCanonicalScholarUrl(scholarUserId: string): string {
  return `https://scholar.google.com/citations?user=${encodeURIComponent(scholarUserId)}&hl=es`;
}

/**
 * Lee las métricas de Google Scholar desde las tablas PostgreSQL (`journal_scholar_metrics` + `journal_scholar_sync_meta`).
 */
export async function loadGoogleScholarCloudStore(): Promise<GoogleScholarStorePayload | null> {
  const admin = getArticlesServiceClient();
  const [{ data: meta }, { data: rows, error }] = await Promise.all([
    admin.from('journal_scholar_sync_meta').select('*').eq('id', 'current').maybeSingle(),
    admin.from('journal_scholar_metrics').select('*'),
  ]);
  if (error || !rows || rows.length === 0) return null;

  const journals: Record<string, GoogleScholarJournalMetrics> = {};
  let latestUpdated = meta?.updated_at || new Date(0).toISOString();
  for (const r of rows) {
    if (r.updated_at && r.updated_at > latestUpdated) latestUpdated = r.updated_at;
    journals[r.journal_id] = {
      journalId: r.journal_id,
      journalName: r.journal_name || '',
      scholarUserId: r.scholar_user_id || '',
      scholarUrl: r.scholar_url || '',
      profileName: r.profile_name || null,
      sinceLabel: r.since_label || 'Desde 2021',
      citationsTotal: Number(r.citations_total || 0),
      citationsRecent: Number(r.citations_recent || 0),
      hIndexTotal: Number(r.h_index_total || 0),
      hIndexRecent: Number(r.h_index_recent || 0),
      i10Total: Number(r.i10_total || 0),
      i10Recent: Number(r.i10_recent || 0),
      yearlyCitations: Array.isArray(r.yearly_citations) ? r.yearly_citations : [],
      provider: (r.provider as any) || 'direct_public_profile',
      updatedAt: r.updated_at || latestUpdated,
    };
  }

  return {
    updatedAt: latestUpdated,
    providerMode: (meta?.provider_mode as any) || 'direct_public_profile',
    gatedCount: Number(meta?.gated_count || 0),
    note: meta?.note || undefined,
    journals,
  };
}

async function saveGoogleScholarCloudStore(payload: GoogleScholarStorePayload): Promise<void> {
  const admin = getArticlesServiceClient();
  const nowIso = payload.updatedAt || new Date().toISOString();
  const rows = Object.values(payload.journals || {}).map((m) => ({
    journal_id: m.journalId,
    journal_name: m.journalName || null,
    scholar_user_id: m.scholarUserId || null,
    scholar_url: m.scholarUrl || null,
    profile_name: m.profileName || null,
    since_label: m.sinceLabel || 'Desde 2021',
    citations_total: Number(m.citationsTotal || 0),
    citations_recent: Number(m.citationsRecent || 0),
    h_index_total: Number(m.hIndexTotal || 0),
    h_index_recent: Number(m.hIndexRecent || 0),
    i10_total: Number(m.i10Total || 0),
    i10_recent: Number(m.i10Recent || 0),
    yearly_citations: Array.isArray(m.yearlyCitations) ? m.yearlyCitations : [],
    provider: m.provider || 'direct_public_profile',
    updated_at: m.updatedAt || nowIso,
  }));
  if (rows.length > 0) {
    await admin.from('journal_scholar_metrics').upsert(rows, { onConflict: 'journal_id' });
  }
  await admin.from('journal_scholar_sync_meta').upsert(
    {
      id: 'current',
      provider_mode: payload.providerMode,
      gated_count: Number(payload.gatedCount || 0),
      note: payload.note || null,
      updated_at: nowIso,
    },
    { onConflict: 'id' }
  );
}

/**
 * Opción A (API estructurada oficial de terceros): SerpApi (`engine=google_scholar_author`).
 * Se activa automáticamente si existe `SERPAPI_KEY` en `.env.local` o variables de entorno del servidor.
 * Plan gratuito permanente: 100 consultas/mes (5 revistas = solo 5 créditos por sincronización).
 */
async function fetchViaSerpApi(scholarUserId: string, apiKey: string): Promise<{
  ok: boolean;
  gated?: boolean;
  profileName?: string | null;
  sinceLabel?: string;
  citationsTotal?: number;
  citationsRecent?: number;
  hIndexTotal?: number;
  hIndexRecent?: number;
  i10Total?: number;
  i10Recent?: number;
  yearlyCitations?: GoogleScholarYearlyCitation[];
}> {
  const url = `https://serpapi.com/search.json?engine=google_scholar_author&author_id=${encodeURIComponent(
    scholarUserId
  )}&hl=es&api_key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, { cache: 'no-store' }).catch(() => null);
  if (!res || !res.ok) return { ok: false };
  const json = await res.json().catch(() => null);
  if (!json || json.error) return { ok: false };

  const table: any[] = Array.isArray(json?.cited_by?.table) ? json.cited_by.table : [];
  const citationsObj = table[0]?.citations || {};
  const hIndexObj = table[1]?.h_index || {};
  const i10Obj = table[2]?.i10_index || {};

  const sinceKey = Object.keys(citationsObj).find((k) => k.startsWith('since_')) || 'since_2021';
  const sinceYear = sinceKey.replace('since_', '');
  const sinceLabel = /^\d{4}$/.test(sinceYear) ? `Desde ${sinceYear}` : 'Últimos 5 años';

  const graphRaw: any[] = Array.isArray(json?.cited_by?.graph) ? json.cited_by.graph : [];
  const yearlyCitations: GoogleScholarYearlyCitation[] = graphRaw
    .map((g) => ({ year: Number(g.year), citations: Number(g.citations || 0) }))
    .filter((g) => !isNaN(g.year) && g.year >= 1990);

  return {
    ok: true,
    profileName: json?.author?.name || null,
    sinceLabel,
    citationsTotal: Number(citationsObj.all || 0),
    citationsRecent: Number(citationsObj[sinceKey] || 0),
    hIndexTotal: Number(hIndexObj.all || 0),
    hIndexRecent: Number(hIndexObj[sinceKey] || 0),
    i10Total: Number(i10Obj.all || 0),
    i10Recent: Number(i10Obj[sinceKey] || 0),
    yearlyCitations,
  };
}

/**
 * Opción B (Lectura directa y cortés del perfil público `citations?user=...`):
 * Respeta estrictamente controles anti-bot: si Google devuelve estado != 200 o CAPTCHA,
 * se detiene de inmediato sin reintentos invasivos y conserva la caché en Supabase.
 */
async function fetchViaPublicProfile(scholarUserId: string): Promise<{
  ok: boolean;
  gated: boolean;
  profileName?: string | null;
  sinceLabel?: string;
  citationsTotal?: number;
  citationsRecent?: number;
  hIndexTotal?: number;
  hIndexRecent?: number;
  i10Total?: number;
  i10Recent?: number;
  yearlyCitations?: GoogleScholarYearlyCitation[];
}> {
  const url = buildCanonicalScholarUrl(scholarUserId);
  const res = await fetch(url, {
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'es-CO,es;q=0.9',
      'User-Agent': 'Mozilla/5.0 (compatible; PubManagerUnisimon/1.0)',
    },
    cache: 'no-store',
  }).catch(() => null);

  if (!res) return { ok: false, gated: false };
  const html = await res.text().catch(() => '');
  if (
    res.status !== 200 ||
    !html ||
    /gs_captcha|recaptcha|sorry\/index|unusual traffic|tr[aá]fico inusual/i.test(html)
  ) {
    return { ok: false, gated: true };
  }

  const nameMatch = html.match(/id="gsc_prf_in"[^>]*>([^<]+)</);
  const stdCells = [...html.matchAll(/class="gsc_rsb_std"[^>]*>([^<]+)</g)].map((m) =>
    Number(String(m[1]).replace(/[^\d]/g, '') || 0)
  );
  if (stdCells.length < 6) {
    return { ok: false, gated: false };
  }

  const years = [...html.matchAll(/class="gsc_g_t"[^>]*>(\d{4})</g)].map((m) => Number(m[1]));
  const counts = [...html.matchAll(/class="gsc_g_al"[^>]*>(\d+)</g)].map((m) => Number(m[1]));
  const sinceHeader = (html.match(/Desde\s+\d{4}/i) || [])[0] || 'Desde 2021';

  return {
    ok: true,
    gated: false,
    profileName: nameMatch ? nameMatch[1].trim() : null,
    sinceLabel: sinceHeader,
    citationsTotal: stdCells[0] ?? 0,
    citationsRecent: stdCells[1] ?? 0,
    hIndexTotal: stdCells[2] ?? 0,
    hIndexRecent: stdCells[3] ?? 0,
    i10Total: stdCells[4] ?? 0,
    i10Recent: stdCells[5] ?? 0,
    yearlyCitations: years.map((yr, idx) => ({ year: yr, citations: counts[idx] ?? 0 })),
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sincroniza el Índice h (Total y 5 años / h5), Índice i10 y citas anuales de Google Scholar
 * para todas las revistas de Unisimón con perfil registrado.
 */
export async function syncGoogleScholarJournalsLive(force = false): Promise<GoogleScholarStorePayload> {
  const cached = await loadGoogleScholarCloudStore();
  if (!force && cached?.updatedAt) {
    const ageMs = Date.now() - new Date(cached.updatedAt).getTime();
    if (!isNaN(ageMs) && ageMs < CACHE_TTL_MS && Object.keys(cached.journals || {}).length > 0) {
      return cached;
    }
  }

  const admin = getArticlesServiceClient();
  const { data: journals, error } = await admin.from('journals').select('id, name, google_scholar_url, h_index');
  if (error || !journals) {
    if (cached) return cached;
    throw new Error(error?.message || 'No se pudieron consultar las revistas para sincronizar Google Scholar');
  }

  const serpApiKey = (process.env.SERPAPI_KEY || '').trim();
  const nextMap: Record<string, GoogleScholarJournalMetrics> = { ...(cached?.journals || {}) };
  let gatedCount = 0;
  const currentYear = new Date().getFullYear();

  for (const j of journals) {
    const scholarUserId =
      extractScholarUserId(j.google_scholar_url) || UNISIMON_SCHOLAR_PROFILES_BY_ID[j.id] || null;
    if (!scholarUserId) continue;

    const canonicalUrl = buildCanonicalScholarUrl(scholarUserId);
    let result: Awaited<ReturnType<typeof fetchViaPublicProfile>> | null = null;
    let usedProvider: 'serpapi' | 'direct_public_profile' | 'cached_fallback' = 'direct_public_profile';

    if (serpApiKey) {
      const serp = await fetchViaSerpApi(scholarUserId, serpApiKey);
      if (serp.ok) {
        usedProvider = 'serpapi';
        result = {
          ok: true,
          gated: false,
          profileName: serp.profileName,
          sinceLabel: serp.sinceLabel,
          citationsTotal: serp.citationsTotal,
          citationsRecent: serp.citationsRecent,
          hIndexTotal: serp.hIndexTotal,
          hIndexRecent: serp.hIndexRecent,
          i10Total: serp.i10Total,
          i10Recent: serp.i10Recent,
          yearlyCitations: serp.yearlyCitations,
        };
      }
    }

    if (!result) {
      result = await fetchViaPublicProfile(scholarUserId);
      // Pausa cortés entre consultas para evitar ráfagas hacia Google Scholar
      await sleep(350);
    }

    if (result.ok && (result.hIndexTotal ?? 0) > 0) {
      const record: GoogleScholarJournalMetrics = {
        journalId: j.id,
        journalName: j.name,
        scholarUserId,
        scholarUrl: canonicalUrl,
        profileName: result.profileName || j.name,
        sinceLabel: result.sinceLabel || 'Desde 2021',
        citationsTotal: result.citationsTotal ?? 0,
        citationsRecent: result.citationsRecent ?? 0,
        hIndexTotal: result.hIndexTotal ?? 0,
        hIndexRecent: result.hIndexRecent ?? 0,
        i10Total: result.i10Total ?? 0,
        i10Recent: result.i10Recent ?? 0,
        yearlyCitations: result.yearlyCitations || [],
        provider: usedProvider,
        updatedAt: new Date().toISOString(),
      };
      nextMap[j.id] = record;

      // Actualizar URL canónica de Google Scholar e Índice h oficial en tabla `journals`
      if (j.google_scholar_url !== canonicalUrl || j.h_index !== record.hIndexTotal) {
        await admin
          .from('journals')
          .update({
            google_scholar_url: canonicalUrl,
            h_index: record.hIndexTotal,
            updated_at: new Date().toISOString(),
          })
          .eq('id', j.id);
      }

      // Actualizar `h_index` del año vigente en `journal_metrics` sin duplicar filas
      const { data: existingRows } = await admin
        .from('journal_metrics')
        .select('id, sjr, cite_score, h_index')
        .eq('journal_id', j.id)
        .eq('year', currentYear)
        .order('sjr', { ascending: false, nullsFirst: false });

      if (existingRows && existingRows.length > 0) {
        const primary = existingRows[0];
        if (primary.h_index !== record.hIndexTotal) {
          await admin.from('journal_metrics').update({ h_index: record.hIndexTotal }).eq('id', primary.id);
        }
      } else {
        await admin.from('journal_metrics').insert({
          journal_id: j.id,
          year: currentYear,
          h_index: record.hIndexTotal,
          source: 'google_scholar',
        });
      }
    } else {
      if (result.gated) gatedCount++;
      if (nextMap[j.id]) {
        nextMap[j.id] = { ...nextMap[j.id], provider: 'cached_fallback' };
      }
      // Aun si estuvo limitado temporalmente, garantizamos que la URL oficial quede registrada
      if (j.google_scholar_url !== canonicalUrl) {
        await admin.from('journals').update({ google_scholar_url: canonicalUrl }).eq('id', j.id);
      }
    }
  }

  const payload: GoogleScholarStorePayload = {
    updatedAt: new Date().toISOString(),
    providerMode: serpApiKey ? 'serpapi' : 'direct_public_profile',
    gatedCount,
    note:
      gatedCount > 0
        ? `Google Scholar limitó temporalmente ${gatedCount} consulta(s); se conservaron los últimos indicadores verificados en la nube. Configure SERPAPI_KEY en el servidor si requiere inmunidad ante límites de IP.`
        : undefined,
    journals: nextMap,
  };

  await saveGoogleScholarCloudStore(payload);
  return payload;
}
