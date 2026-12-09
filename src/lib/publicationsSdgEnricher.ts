import type { SupabaseClient } from '@supabase/supabase-js';
import { getArticlesServiceClient } from './articlesCloudStore';
import { fetchAllPgRows } from './docentesRelationalEngine';
import {
  dimensionsDslQuery,
  isDimensionsConfigured,
  UNISIMON_DIMENSIONS_GRID_IDS,
} from './dimensionsEngine';
import { classifyTextIntoSdgs, OFFICIAL_17_SDGS } from './sdgAndCnaEngine';

export interface SdgGoalDetail {
  sdg: number;
  code: string;
  label: string;
  score: number;
  provider: 'dimensions_ai' | 'openalex_aurora_ml' | 'scopus_abstract_nlp' | 'ojs_metadata_nlp';
}

interface DimensionsSdgPubRow {
  id?: string;
  doi?: string;
  title?: string;
  category_sdg?: Array<{ id?: string; name?: string }>;
}

interface ScopusSdgDbRow {
  eid: string;
  doi?: string | null;
  title?: string | null;
  journal_name?: string | null;
  auth_keywords?: string | null;
  abstract_text?: string | null;
  sdg_goals?: number[] | null;
  sdg_source?: string | null;
  sdg_details?: SdgGoalDetail[] | null;
}

interface OjsArticleSdgDbRow {
  id: string;
  journal_id?: string | null;
  title?: string | null;
  section?: string | null;
  keywords?: string | null;
  doi?: string | null;
  sdg_goals?: number[] | null;
  sdg_source?: string | null;
  sdg_details?: SdgGoalDetail[] | null;
}

interface JournalMetaLite {
  id: string;
  name?: string | null;
  area?: string | null;
  specialty?: string | null;
  dimensions_source_id?: string | null;
}

interface ApcSdgDbRow {
  id: string;
  articulo?: string | null;
  revista?: string | null;
  scopus_doi?: string | null;
  sdg_goals?: number[] | null;
  sdg_source?: string | null;
  sdg_details?: SdgGoalDetail[] | null;
  payload?: Record<string, unknown> | null;
}

interface OpenAlexSdgApiItem {
  id?: string;
  score?: number;
  display_name?: string;
}

interface OpenAlexWorkApiItem {
  doi?: string;
  sustainable_development_goals?: OpenAlexSdgApiItem[];
}

function normalizeCleanDoi(raw?: string | null): string | null {
  if (!raw) return null;
  const s = String(raw)
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .replace(/[.,;\s]+$/, '')
    .toLowerCase();
  return /^10\.\d{4,9}\/\S+$/.test(s) ? s : null;
}

function normalizeTitleKey(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getSdgShortLabel(sdg: number): string {
  return OFFICIAL_17_SDGS.find((x) => x.sdg === sdg)?.shortTitle || `ODS ${sdg}`;
}

function parseDimensionsCategorySdg(
  items?: Array<{ id?: string; name?: string }>
): SdgGoalDetail[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const seen = new Set<number>();
  const out: SdgGoalDetail[] = [];

  for (const it of items) {
    let goal = 0;
    const nameMatch = String(it?.name || '').trim().match(/^0?(\d{1,2})\b/);
    if (nameMatch) {
      goal = Number(nameMatch[1]);
    } else if (it?.id && /^\d+$/.test(String(it.id))) {
      const candidate = Number(it.id) - 40000;
      if (candidate >= 1 && candidate <= 17) goal = candidate;
    }

    if (goal >= 1 && goal <= 17 && !seen.has(goal)) {
      seen.add(goal);
      out.push({
        sdg: goal,
        code: `ODS ${goal}`,
        label: getSdgShortLabel(goal),
        score: 1.0,
        provider: 'dimensions_ai',
      });
    }
  }
  return out;
}

function sameIntArray(a?: number[] | null, b?: number[] | null): boolean {
  const arrA = Array.isArray(a) ? a : [];
  const arrB = Array.isArray(b) ? b : [];
  if (arrA.length !== arrB.length) return false;
  for (let i = 0; i < arrA.length; i++) {
    if (Number(arrA[i]) !== Number(arrB[i])) return false;
  }
  return true;
}

async function runInBatches<T>(
  items: T[],
  batchSize: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize);
    await Promise.all(slice.map((item) => worker(item)));
  }
}

export async function syncInstitutionalPublicationsSdgsLive(options?: {
  existingAdmin?: SupabaseClient;
  includeApc?: boolean;
}) {
  const admin = options?.existingAdmin || getArticlesServiceClient();
  const includeApc = options?.includeApc !== false;
  const nowIso = new Date().toISOString();

  const [scopusRows, ojsRows, journals, apcRows] = await Promise.all([
    fetchAllPgRows<ScopusSdgDbRow>(
      admin,
      'scopus_institutional_publications',
      'eid, doi, title, journal_name, auth_keywords, abstract_text, sdg_goals, sdg_source, sdg_details'
    ),
    fetchAllPgRows<OjsArticleSdgDbRow>(
      admin,
      'journal_articles',
      'id, journal_id, title, section, keywords, doi, sdg_goals, sdg_source, sdg_details'
    ),
    fetchAllPgRows<JournalMetaLite>(
      admin,
      'journals',
      'id, name, area, specialty, dimensions_source_id'
    ),
    includeApc
      ? fetchAllPgRows<ApcSdgDbRow>(
          admin,
          'apc_payments',
          'id, articulo, revista, scopus_doi, sdg_goals, sdg_source, sdg_details, payload'
        )
      : Promise.resolve([] as ApcSdgDbRow[]),
  ]);

  const journalById = new Map<string, JournalMetaLite>();
  const dimSourceIds: string[] = [];
  for (const j of journals) {
    journalById.set(j.id, j);
    if (j.dimensions_source_id) dimSourceIds.push(j.dimensions_source_id);
  }

  // 1. Recolectar clasificaciones oficiales `category_sdg` desde Dimensions AI
  const dimSdgByDoi = new Map<string, SdgGoalDetail[]>();
  const dimSdgByTitle = new Map<string, SdgGoalDetail[]>();
  const dimCheckedDois = new Set<string>();

  const registerDimensionsPubs = (pubs?: DimensionsSdgPubRow[]) => {
    for (const p of pubs || []) {
      const d = normalizeCleanDoi(p.doi);
      if (d) dimCheckedDois.add(d);
      const parsed = parseDimensionsCategorySdg(p.category_sdg);
      if (parsed.length === 0) continue;
      if (d) dimSdgByDoi.set(d, parsed);
      const tKey = normalizeTitleKey(p.title);
      if (tKey.length >= 24 && !dimSdgByTitle.has(tKey)) {
        dimSdgByTitle.set(tKey, parsed);
      }
    }
  };

  if (isDimensionsConfigured()) {
    // 1A. Publicaciones de las 5 revistas OJS Unisimón con category_sdg en Dimensions
    const ojsIds =
      dimSourceIds.length > 0
        ? dimSourceIds
        : ['jour.1148387', 'jour.1285012', 'jour.1298834', 'jour.1154443', 'jour.1298855'];
    const [ojsP1, ojsP2] = await Promise.all([
      dimensionsDslQuery(
        `search publications where source_title.id in ${JSON.stringify(ojsIds)} and category_sdg is not empty return publications[id+doi+title+category_sdg] limit 1000 skip 0`
      ),
      dimensionsDslQuery(
        `search publications where source_title.id in ${JSON.stringify(ojsIds)} and category_sdg is not empty return publications[id+doi+title+category_sdg] limit 1000 skip 1000`
      ),
    ]);
    registerDimensionsPubs(ojsP1.publications as DimensionsSdgPubRow[]);
    registerDimensionsPubs(ojsP2.publications as DimensionsSdgPubRow[]);

    // 1B. Publicaciones GRID Unisimón (Barranquilla + Cúcuta) con category_sdg en Dimensions
    const gridsJson = JSON.stringify(UNISIMON_DIMENSIONS_GRID_IDS);
    const [gridP1, gridP2] = await Promise.all([
      dimensionsDslQuery(
        `search publications where research_orgs in ${gridsJson} and category_sdg is not empty return publications[id+doi+title+category_sdg] limit 1000 skip 0`
      ),
      dimensionsDslQuery(
        `search publications where research_orgs in ${gridsJson} and category_sdg is not empty return publications[id+doi+title+category_sdg] limit 1000 skip 1000`
      ),
    ]);
    registerDimensionsPubs(gridP1.publications as DimensionsSdgPubRow[]);
    registerDimensionsPubs(gridP2.publications as DimensionsSdgPubRow[]);

    // 1C. Consulta por lotes de DOIs restantes en Scopus, OJS y APC
    const remainingDois = new Set<string>();
    for (const r of scopusRows) {
      const d = normalizeCleanDoi(r.doi);
      if (d && !dimSdgByDoi.has(d)) remainingDois.add(d);
    }
    for (const r of ojsRows) {
      const d = normalizeCleanDoi(r.doi);
      if (d && !dimSdgByDoi.has(d)) remainingDois.add(d);
    }
    for (const r of apcRows) {
      const d =
        normalizeCleanDoi(r.scopus_doi) ||
        normalizeCleanDoi(String(r.payload?.link_publicacion || ''));
      if (d && !dimSdgByDoi.has(d)) remainingDois.add(d);
    }

    const doiArr = Array.from(remainingDois);
    for (let i = 0; i < doiArr.length; i += 75) {
      const chunk = doiArr.slice(i, i + 75);
      try {
        const res = await dimensionsDslQuery(
          `search publications where doi in ${JSON.stringify(chunk)} and category_sdg is not empty return publications[id+doi+title+category_sdg] limit 100`
        );
        registerDimensionsPubs(res.publications as DimensionsSdgPubRow[]);
      } catch {
        // continuar con siguiente lote si ocurre error puntual
      }
    }
  }

  // 2. Consultar OpenAlex (Aurora / Elsevier ML `sustainable_development_goals`) para DOIs aún sin ML tag
  const openAlexTargetDois = new Set<string>();
  for (const r of scopusRows) {
    const d = normalizeCleanDoi(r.doi);
    if (!d || dimSdgByDoi.has(d)) continue;
    if (
      r.sdg_source === 'SCOPUS_AURORA_DOI' &&
      Array.isArray(r.sdg_goals) &&
      r.sdg_goals.length > 0
    ) {
      continue;
    }
    openAlexTargetDois.add(d);
  }
  for (const r of ojsRows) {
    const d = normalizeCleanDoi(r.doi);
    if (d && !dimSdgByDoi.has(d)) openAlexTargetDois.add(d);
  }

  const oaSdgByDoi = new Map<string, SdgGoalDetail[]>();
  const oaDoisArr = Array.from(openAlexTargetDois);
  for (let i = 0; i < oaDoisArr.length; i += 35) {
    const chunk = oaDoisArr.slice(i, i + 35);
    const filter = chunk.map((d) => `https://doi.org/${d}`).join('|');
    const url = `https://api.openalex.org/works?filter=doi:${encodeURIComponent(filter)}&per-page=50&select=doi,sustainable_development_goals`;
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'PubManagerUnisimon/2.0 (mailto:dptopublicaciones@unisimon.edu.co)',
        },
        cache: 'no-store',
      });
      if (res.ok) {
        const json = (await res.json()) as { results?: OpenAlexWorkApiItem[] };
        for (const w of json.results || []) {
          const wd = normalizeCleanDoi(w.doi);
          if (!wd || !Array.isArray(w.sustainable_development_goals)) continue;
          const details: SdgGoalDetail[] = [];
          for (const g of w.sustainable_development_goals) {
            const m = String(g.id || '').match(/\/sdg\/(\d+)$/);
            const goal = m ? Number(m[1]) : 0;
            const score = Math.round(Number(g.score || 0) * 100) / 100;
            if (goal >= 1 && goal <= 17 && score >= 0.3) {
              details.push({
                sdg: goal,
                code: `ODS ${goal}`,
                label: getSdgShortLabel(goal),
                score,
                provider: 'openalex_aurora_ml',
              });
            }
          }
          details.sort((a, b) => b.score - a.score);
          if (details.length > 0) {
            oaSdgByDoi.set(wd, details.slice(0, 3));
          }
        }
      }
    } catch {
      // continuar si OpenAlex presenta latencia puntual
    }
  }

  // 3. Resolver y actualizar `scopus_institutional_publications` (2.412+ artículos)
  let scopusUpdated = 0;
  let scopusDimensionsCount = 0;
  let scopusAuroraCount = 0;
  let scopusAbstractNlpCount = 0;
  let scopusTotalWithSdg = 0;

  const scopusUpdates: Array<{
    eid: string;
    sdg_goals: number[];
    sdg_source: string;
    sdg_details: SdgGoalDetail[];
  }> = [];

  for (const r of scopusRows) {
    const d = normalizeCleanDoi(r.doi);
    const tKey = normalizeTitleKey(r.title);
    const dimHit =
      (d ? dimSdgByDoi.get(d) : undefined) ||
      (tKey.length >= 26 ? dimSdgByTitle.get(tKey) : undefined);

    let nextGoals: number[] = [];
    let nextSource = '';
    let nextDetails: SdgGoalDetail[] = [];

    if (dimHit && dimHit.length > 0) {
      nextDetails = [...dimHit];
      // Si además tenía OpenAlex Aurora previo o recién consultado, preservar hasta 3 metas combinadas priorizando Dimensions
      const extraOa = (d ? oaSdgByDoi.get(d) : undefined) || [];
      for (const oa of extraOa) {
        if (
          oa.score >= 0.45 &&
          nextDetails.length < 3 &&
          !nextDetails.some((x) => x.sdg === oa.sdg)
        ) {
          nextDetails.push(oa);
        }
      }
      nextGoals = nextDetails.slice(0, 3).map((x) => x.sdg);
      nextSource = 'DIMENSIONS_AI_SDG';
      scopusDimensionsCount++;
    } else if (d && oaSdgByDoi.has(d)) {
      nextDetails = oaSdgByDoi.get(d)!;
      nextGoals = nextDetails.map((x) => x.sdg);
      nextSource = 'SCOPUS_AURORA_DOI';
      scopusAuroraCount++;
    } else if (
      r.sdg_source === 'SCOPUS_AURORA_DOI' &&
      Array.isArray(r.sdg_goals) &&
      r.sdg_goals.length > 0
    ) {
      nextGoals = r.sdg_goals;
      nextSource = 'SCOPUS_AURORA_DOI';
      nextDetails =
        Array.isArray(r.sdg_details) && r.sdg_details.length > 0
          ? r.sdg_details
          : nextGoals.map((g) => ({
              sdg: g,
              code: `ODS ${g}`,
              label: getSdgShortLabel(g),
              score: 0.75,
              provider: 'openalex_aurora_ml',
            }));
      scopusAuroraCount++;
    } else {
      const textBlob = [r.title, r.abstract_text, r.auth_keywords, r.journal_name]
        .filter(Boolean)
        .join(' ');
      const lexGoals = classifyTextIntoSdgs(textBlob, 3);
      if (lexGoals.length > 0) {
        nextGoals = lexGoals;
        nextSource = 'SCOPUS_ABSTRACT_ELS';
        nextDetails = lexGoals.map((g) => ({
          sdg: g,
          code: `ODS ${g}`,
          label: getSdgShortLabel(g),
          score: 0.7,
          provider: 'scopus_abstract_nlp',
        }));
        scopusAbstractNlpCount++;
      } else if (Array.isArray(r.sdg_goals) && r.sdg_goals.length > 0) {
        nextGoals = r.sdg_goals;
        nextSource = r.sdg_source || 'SCOPUS_ABSTRACT_ELS';
        nextDetails = nextGoals.map((g) => ({
          sdg: g,
          code: `ODS ${g}`,
          label: getSdgShortLabel(g),
          score: 0.65,
          provider: 'scopus_abstract_nlp',
        }));
        scopusAbstractNlpCount++;
      }
    }

    if (nextGoals.length > 0) {
      scopusTotalWithSdg++;
      const needsWrite =
        !sameIntArray(r.sdg_goals, nextGoals) ||
        r.sdg_source !== nextSource ||
        !Array.isArray(r.sdg_details) ||
        r.sdg_details.length === 0;
      if (needsWrite) {
        scopusUpdates.push({
          eid: r.eid,
          sdg_goals: nextGoals,
          sdg_source: nextSource,
          sdg_details: nextDetails,
        });
      }
    }
  }

  await runInBatches(scopusUpdates, 25, async (u) => {
    const { error } = await admin
      .from('scopus_institutional_publications')
      .update({
        sdg_goals: u.sdg_goals,
        sdg_source: u.sdg_source,
        sdg_details: u.sdg_details,
        sdg_updated_at: nowIso,
      })
      .eq('eid', u.eid);
    if (!error) scopusUpdated++;
  });

  // 4. Resolver y actualizar `journal_articles` (1.500 artículos OJS de las 5 revistas Unisimón)
  let ojsUpdated = 0;
  let ojsDimensionsCount = 0;
  let ojsAuroraCount = 0;
  let ojsNlpCount = 0;
  let ojsTotalWithSdg = 0;

  const ojsUpdates: Array<{
    id: string;
    sdg_goals: number[];
    sdg_source: string;
    sdg_details: SdgGoalDetail[];
  }> = [];

  for (const r of ojsRows) {
    const d = normalizeCleanDoi(r.doi);
    const tKey = normalizeTitleKey(r.title);
    const jMeta = r.journal_id ? journalById.get(r.journal_id) : undefined;
    const dimHit =
      (d ? dimSdgByDoi.get(d) : undefined) ||
      (tKey.length >= 24 ? dimSdgByTitle.get(tKey) : undefined);

    let nextGoals: number[] = [];
    let nextSource = '';
    let nextDetails: SdgGoalDetail[] = [];

    if (dimHit && dimHit.length > 0) {
      nextDetails = dimHit.slice(0, 3);
      nextGoals = nextDetails.map((x) => x.sdg);
      nextSource = 'DIMENSIONS_AI_SDG';
      ojsDimensionsCount++;
    } else if (d && oaSdgByDoi.has(d)) {
      nextDetails = oaSdgByDoi.get(d)!;
      nextGoals = nextDetails.map((x) => x.sdg);
      nextSource = 'SCOPUS_AURORA_DOI';
      ojsAuroraCount++;
    } else {
      const textBlob = [
        r.title,
        r.keywords,
        r.section,
        jMeta?.name,
        jMeta?.area,
        jMeta?.specialty,
      ]
        .filter(Boolean)
        .join(' ');
      const lexGoals = classifyTextIntoSdgs(textBlob, 2);
      if (lexGoals.length > 0) {
        nextGoals = lexGoals;
        nextSource = 'OJS_METADATA_NLP';
        nextDetails = lexGoals.map((g) => ({
          sdg: g,
          code: `ODS ${g}`,
          label: getSdgShortLabel(g),
          score: 0.65,
          provider: 'ojs_metadata_nlp',
        }));
        ojsNlpCount++;
      }
    }

    if (nextGoals.length > 0) {
      ojsTotalWithSdg++;
      const needsWrite =
        !sameIntArray(r.sdg_goals, nextGoals) ||
        r.sdg_source !== nextSource ||
        !Array.isArray(r.sdg_details) ||
        r.sdg_details.length === 0;
      if (needsWrite) {
        ojsUpdates.push({
          id: r.id,
          sdg_goals: nextGoals,
          sdg_source: nextSource,
          sdg_details: nextDetails,
        });
      }
    }
  }

  await runInBatches(ojsUpdates, 25, async (u) => {
    const { error } = await admin
      .from('journal_articles')
      .update({
        sdg_goals: u.sdg_goals,
        sdg_source: u.sdg_source,
        sdg_details: u.sdg_details,
        sdg_updated_at: nowIso,
      })
      .eq('id', u.id);
    if (!error) ojsUpdated++;
  });

  // 5. Enriquecer también `apc_payments` con `DIMENSIONS_AI_SDG` cuando exista DOI o título exacto en Dimensions
  let apcUpgradedWithDimensions = 0;
  if (includeApc && apcRows.length > 0) {
    const apcUpdates: Array<{
      row: ApcSdgDbRow;
      sdg_goals: number[];
      sdg_details: SdgGoalDetail[];
    }> = [];

    for (const r of apcRows) {
      const d =
        normalizeCleanDoi(r.scopus_doi) ||
        normalizeCleanDoi(String(r.payload?.link_publicacion || ''));
      const tKey = normalizeTitleKey(r.articulo);
      const dimHit =
        (d ? dimSdgByDoi.get(d) : undefined) ||
        (tKey.length >= 26 ? dimSdgByTitle.get(tKey) : undefined);

      if (dimHit && dimHit.length > 0 && r.sdg_source !== 'DIMENSIONS_AI_SDG') {
        const nextDetails = dimHit.slice(0, 3);
        const nextGoals = nextDetails.map((x) => x.sdg);
        apcUpdates.push({
          row: r,
          sdg_goals: nextGoals,
          sdg_details: nextDetails,
        });
      }
    }

    await runInBatches(apcUpdates, 20, async (u) => {
      const prevPayload =
        u.row.payload && typeof u.row.payload === 'object' ? u.row.payload : {};
      const { error } = await admin
        .from('apc_payments')
        .update({
          sdg_goals: u.sdg_goals,
          sdg_source: 'DIMENSIONS_AI_SDG',
          sdg_details: u.sdg_details,
          sdg_updated_at: nowIso,
          payload: {
            ...prevPayload,
            sdg_goals: u.sdg_goals,
            sdg_source: 'DIMENSIONS_AI_SDG',
            sdg_details: u.sdg_details,
          },
        })
        .eq('id', u.row.id);
      if (!error) apcUpgradedWithDimensions++;
    });
  }

  return {
    syncedAt: nowIso,
    dimensionsPoolSdgMatches: dimSdgByDoi.size,
    openAlexNewDoiMatches: oaSdgByDoi.size,
    scopus: {
      totalEvaluated: scopusRows.length,
      totalWithSdg: scopusTotalWithSdg,
      rowsUpdated: scopusUpdated,
      bySource: {
        DIMENSIONS_AI_SDG: scopusDimensionsCount,
        SCOPUS_AURORA_DOI: scopusAuroraCount,
        SCOPUS_ABSTRACT_ELS: scopusAbstractNlpCount,
      },
    },
    ojs: {
      totalEvaluated: ojsRows.length,
      totalWithSdg: ojsTotalWithSdg,
      rowsUpdated: ojsUpdated,
      bySource: {
        DIMENSIONS_AI_SDG: ojsDimensionsCount,
        SCOPUS_AURORA_DOI: ojsAuroraCount,
        OJS_METADATA_NLP: ojsNlpCount,
      },
    },
    apcUpgradedWithDimensions,
  };
}
