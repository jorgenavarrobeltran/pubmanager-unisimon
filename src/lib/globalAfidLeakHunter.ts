import type { SupabaseClient } from '@supabase/supabase-js';
import {
  cleanDigits,
  fetchAllPgRows,
} from '@/lib/docentesRelationalEngine';
import { elsevierFetchJson } from '@/lib/liveDataEngine';
import {
  dimensionsDslQuery,
  isDimensionsConfigured,
  UNISIMON_DIMENSIONS_GRID_IDS,
} from '@/lib/dimensionsEngine';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import {
  doesAuthorNameMatchResearcher,
  isUnisimonColombiaAffiliationText,
  normalizeDoi,
  normalizeTextPlain,
} from '@/lib/unisimonProductionVerifier';

const UNISIMON_OFFICIAL_AFIDS = new Set(['60106970', '60112687']);
const USB_CARACAS_AFID = '60026438';
export const UNISIMON_KNOWN_TEMP_AFIDS = [
  '125180280',
  '127637821',
  '124573030',
  '127821983',
  '124647835',
  '133084081',
  '133083788',
  '127579091',
  '133234500',
  '124658644',
  '126381455',
] as const;
const TIME_BUDGET_MS = 32_500;

interface ResearcherHuntRow {
  id: string;
  doc_id?: string | null;
  name: string;
  legal_name?: string | null;
  email?: string | null;
  faculty?: string | null;
  campus?: string | null;
  orcid?: string | null;
  scopus_author_id?: string | null;
  scopus_author_ids?: string[] | null;
}

interface ScopusInstitutionalPubLite {
  eid?: string | null;
  doi?: string | null;
}

interface ApcPaymentHuntRow {
  id: string;
  year?: number | null;
  researcher_id?: string | null;
  manuscript_id?: string | null;
  investigador?: string | null;
  cedula?: string | null;
  facultad?: string | null;
  articulo?: string | null;
  revista?: string | null;
  cuartil?: string | null;
  valor_pagado_pesos?: number | null;
  es_proyectado?: boolean | null;
  estado_final?: string | null;
  estado_solicitud?: string | null;
  scopus_eid?: string | null;
  scopus_doi?: string | null;
}

interface ExistingRecoveryLite {
  id: string;
  scopus_eid?: string | null;
  scopus_doi?: string | null;
  recovery_status?: string | null;
}

interface ScopusAffiliationNode {
  afid?: string | null;
  '@id'?: string | null;
  affilname?: string | null;
  'affiliation-name'?: string | null;
  'affiliation-city'?: string | null;
  'affiliation-country'?: string | null;
}

interface ScopusAuthorAfidRef {
  '$'?: string | null;
  '@id'?: string | null;
}

interface ScopusAuthorNode {
  authid?: string | null;
  '@auid'?: string | null;
  authname?: string | null;
  'given-name'?: string | null;
  surname?: string | null;
  'ce:given-name'?: string | null;
  'ce:surname'?: string | null;
  'preferred-name'?: {
    'given-name'?: string | null;
    surname?: string | null;
  } | null;
  afid?: Array<ScopusAuthorAfidRef | string> | ScopusAuthorAfidRef | string | null;
  affiliation?: Array<{ '@id'?: string | null }> | { '@id'?: string | null } | null;
}

interface ScopusSearchEntry {
  eid?: string;
  error?: string;
  'prism:doi'?: string | null;
  'dc:title'?: string | null;
  'prism:publicationName'?: string | null;
  'prism:coverDate'?: string | null;
  'citedby-count'?: string | number | null;
  'dc:creator'?: string | null;
  affiliation?: ScopusAffiliationNode[] | ScopusAffiliationNode | null;
  author?: ScopusAuthorNode[] | ScopusAuthorNode | null;
}

interface DimensionsAuthorLite {
  first_name?: string;
  last_name?: string;
  raw_affiliation?: string[];
}

interface DimensionsPubLite {
  id?: string;
  doi?: string;
  title?: string;
  year?: number;
  times_cited?: number;
  journal?: { id?: string; title?: string } | null;
  source_title?: { id?: string; title?: string } | null;
  authors?: DimensionsAuthorLite[];
}

export interface GlobalAfidLeakHuntResult {
  scannedResearchers: number;
  newLeaksInserted: number;
  usbCaracasFound: number;
  temporalAfidFound: number;
  totalActiveRecoveries: number;
}

function isExcludedApcStatus(status?: string | null): boolean {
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

function isCucutaCampus(campus?: string | null): boolean {
  const norm = normalizeTextPlain(campus);
  return norm.includes('cucuta');
}

function toArray<T>(val: T[] | T | null | undefined): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function extractAffiliationId(af: ScopusAffiliationNode): string {
  return cleanDigits(af.afid || af['@id'] || '') || '';
}

function formatAffiliationLabel(af: ScopusAffiliationNode): string {
  const name = String(af.affilname || af['affiliation-name'] || '').trim();
  const city = String(af['affiliation-city'] || '').trim();
  const country = String(af['affiliation-country'] || '').trim();
  return [name, city, country].filter(Boolean).join(', ');
}

function extractAuthorAfids(au: ScopusAuthorNode): string[] {
  const out = new Set<string>();
  for (const item of toArray(au.afid)) {
    if (typeof item === 'string') {
      const c = cleanDigits(item);
      if (c) out.add(c);
    } else if (item && typeof item === 'object') {
      const c = cleanDigits(item.$ || item['@id'] || '');
      if (c) out.add(c);
    }
  }
  for (const item of toArray(au.affiliation)) {
    if (item && typeof item === 'object') {
      const c = cleanDigits(item['@id'] || '');
      if (c) out.add(c);
    }
  }
  return Array.from(out);
}

function extractAuthorId(au: ScopusAuthorNode): string {
  return cleanDigits(au.authid || au['@auid'] || '') || '';
}

function extractAuthorFullName(au: ScopusAuthorNode): string {
  const given = String(
    au['given-name'] ||
      au['ce:given-name'] ||
      au['preferred-name']?.['given-name'] ||
      ''
  ).trim();
  const surname = String(
    au.surname ||
      au['ce:surname'] ||
      au['preferred-name']?.surname ||
      ''
  ).trim();
  const combined = `${given} ${surname}`.replace(/\s+/g, ' ').trim();
  return combined || String(au.authname || '').trim();
}

/**
 * Cazador Global de Fuga de Filiación Scopus (Mejora #2):
 * Escanea toda la planta docente (763 investigadores) cruzando Elsevier Scopus API
 * (AF-ID 60026438 USB Caracas + lotes AU-ID) y Dimensions AI (GRID Unisimón Colombia
 * sin AF-ID 60106970 / 60112687 en Scopus) en < 35 segundos.
 */
export async function huntGlobalUnisimonAfidLeaks(
  admin: SupabaseClient,
  opts?: { maxBatches?: number; updatedBy?: string }
): Promise<GlobalAfidLeakHuntResult> {
  const startedAt = Date.now();
  const hasTimeBudget = (reserveMs = 2500) =>
    Date.now() - startedAt < TIME_BUDGET_MS - reserveMs;

  const [researchers, scopusPubs, apcRows, existingRecoveries] =
    await Promise.all([
      fetchAllPgRows<ResearcherHuntRow>(
        admin,
        'researchers',
        'id, doc_id, name, legal_name, email, faculty, campus, orcid, scopus_author_id, scopus_author_ids'
      ),
      fetchAllPgRows<ScopusInstitutionalPubLite>(
        admin,
        'scopus_institutional_publications',
        'eid, doi'
      ),
      fetchAllPgRows<ApcPaymentHuntRow>(
        admin,
        'apc_payments',
        'id, year, researcher_id, manuscript_id, investigador, cedula, facultad, articulo, revista, cuartil, valor_pagado_pesos, es_proyectado, estado_final, estado_solicitud, scopus_eid, scopus_doi'
      ),
      fetchAllPgRows<ExistingRecoveryLite>(
        admin,
        'scopus_afid_recoveries',
        'id, scopus_eid, scopus_doi, recovery_status'
      ),
    ]);

  // 1. Índices de publicaciones ya acreditadas o ya registradas en recuperación
  const institutionalEids = new Set<string>();
  const institutionalDois = new Set<string>();
  for (const sp of scopusPubs) {
    if (sp.eid) institutionalEids.add(String(sp.eid).trim());
    const d = normalizeDoi(sp.doi);
    if (d) institutionalDois.add(d);
  }

  const existingRecoveryIds = new Set<string>();
  const existingRecoveryEids = new Set<string>();
  const existingRecoveryDois = new Set<string>();
  let initialActiveRecoveries = 0;

  for (const rec of existingRecoveries) {
    existingRecoveryIds.add(rec.id);
    if (rec.scopus_eid) existingRecoveryEids.add(String(rec.scopus_eid).trim());
    const d = normalizeDoi(rec.scopus_doi);
    if (d) existingRecoveryDois.add(d);
    if (
      rec.recovery_status !== 'RECUPERADO_VERIFICADO' &&
      rec.recovery_status !== 'DESCARTADO_EXTERNO'
    ) {
      initialActiveRecoveries += 1;
    }
  }

  // 2. Índices de pagos APC ejecutados para detectar si el hallazgo es APC_FINANCIADO
  const apcByEid = new Map<string, ApcPaymentHuntRow>();
  const apcByDoi = new Map<string, ApcPaymentHuntRow>();
  const apcByNormTitle = new Map<string, ApcPaymentHuntRow>();

  for (const apc of apcRows) {
    if (
      apc.es_proyectado ||
      isExcludedApcStatus(apc.estado_final) ||
      isExcludedApcStatus(apc.estado_solicitud)
    ) {
      continue;
    }
    if (apc.scopus_eid) apcByEid.set(String(apc.scopus_eid).trim(), apc);
    const d = normalizeDoi(apc.scopus_doi);
    if (d) apcByDoi.set(d, apc);
    const tKey = normalizeTextPlain(apc.articulo);
    if (tKey.length >= 16) apcByNormTitle.set(tKey, apc);
  }

  // 3. Índices de la planta docente (AU-IDs + tokens de apellido para búsqueda rápida)
  const researchersByAuId = new Map<string, ResearcherHuntRow[]>();
  const researchersByToken = new Map<string, ResearcherHuntRow[]>();
  const distinctAuIds: string[] = [];
  const seenAuIdSet = new Set<string>();

  for (const r of researchers) {
    const rawAuIds = [
      r.scopus_author_id,
      ...(Array.isArray(r.scopus_author_ids) ? r.scopus_author_ids : []),
    ];
    for (const rawId of rawAuIds) {
      const cleanId = cleanDigits(rawId);
      if (!cleanId || cleanId.length < 6) continue;
      if (!researchersByAuId.has(cleanId)) {
        researchersByAuId.set(cleanId, []);
      }
      researchersByAuId.get(cleanId)!.push(r);
      if (!seenAuIdSet.has(cleanId)) {
        seenAuIdSet.add(cleanId);
        distinctAuIds.push(cleanId);
      }
    }

    const nameTokens = new Set<string>(
      `${normalizeTextPlain(r.name)} ${normalizeTextPlain(r.legal_name)}`
        .split(' ')
        .filter((tok) => tok.length >= 3)
    );
    for (const tok of nameTokens) {
      if (!researchersByToken.has(tok)) {
        researchersByToken.set(tok, []);
      }
      researchersByToken.get(tok)!.push(r);
    }
  }

  // Cliente Elsevier Search con degradación automática si view=COMPLETE no está habilitado en la llave
  let completeViewUnsupported = false;
  const searchScopusEntries = async (
    scopusQuery: string,
    count = 25,
    start = 0
  ): Promise<{ entries: ScopusSearchEntry[]; total: number }> => {
    const encoded = encodeURIComponent(scopusQuery);
    if (!completeViewUnsupported) {
      const resComplete = await elsevierFetchJson(
        `https://api.elsevier.com/content/search/scopus?query=${encoded}&view=COMPLETE&count=${count}&start=${start}`
      );
      if (resComplete.ok) {
        const sr = (resComplete.data as {
          'search-results'?: {
            'opensearch:totalResults'?: string | number;
            entry?: ScopusSearchEntry[];
          };
        })?.['search-results'];
        const total =
          parseInt(String(sr?.['opensearch:totalResults'] || '0'), 10) || 0;
        const rawEntries = Array.isArray(sr?.entry) ? sr!.entry : [];
        return {
          entries: rawEntries.filter((e) => Boolean(e && !e.error && e.eid)),
          total,
        };
      }
      if (
        resComplete.status === 401 ||
        resComplete.status === 403 ||
        resComplete.status === 400
      ) {
        completeViewUnsupported = true;
      } else {
        return { entries: [], total: 0 };
      }
    }

    const resStd = await elsevierFetchJson(
      `https://api.elsevier.com/content/search/scopus?query=${encoded}&count=${count}&start=${start}`
    );
    if (!resStd.ok) return { entries: [], total: 0 };
    const sr = (resStd.data as {
      'search-results'?: {
        'opensearch:totalResults'?: string | number;
        entry?: ScopusSearchEntry[];
      };
    })?.['search-results'];
    const total =
      parseInt(String(sr?.['opensearch:totalResults'] || '0'), 10) || 0;
    const rawEntries = Array.isArray(sr?.entry) ? sr!.entry : [];
    return {
      entries: rawEntries.filter((e) => Boolean(e && !e.error && e.eid)),
      total,
    };
  };

  interface CandidateLeak {
    entry: ScopusSearchEntry;
    source: 'usb_caracas_colombia' | 'auid_usb_caracas' | 'dimensions_no_afid';
    dimPub?: DimensionsPubLite;
  }

  const candidatesByEid = new Map<string, CandidateLeak>();

  const registerCandidate = (
    entry: ScopusSearchEntry,
    source: CandidateLeak['source'],
    dimPub?: DimensionsPubLite
  ) => {
    const eid = String(entry.eid || '').trim();
    if (!eid) return;
    if (existingRecoveryEids.has(eid) || institutionalEids.has(eid)) return;
    const d = normalizeDoi(entry['prism:doi']);
    if (d && (existingRecoveryDois.has(d) || institutionalDois.has(d))) return;

    const existing = candidatesByEid.get(eid);
    if (!existing) {
      candidatesByEid.set(eid, { entry, source, dimPub });
    } else if (dimPub && !existing.dimPub) {
      existing.dimPub = dimPub;
    }
  };

  // 4a. Estrategia A: Documentos en AF-ID(60026438) con señales explícitas de Colombia
  if (hasTimeBudget(5000)) {
    const queryA = `AF-ID(${USB_CARACAS_AFID}) AND (AFFIL(Colombia) OR AFFIL(Barranquilla) OR AFFIL(Cucuta) OR AFFIL(unisimon.edu.co)) AND NOT (AF-ID(60106970) OR AF-ID(60112687))`;
    const page1 = await searchScopusEntries(queryA, 25, 0);
    for (const entry of page1.entries) {
      registerCandidate(entry, 'usb_caracas_colombia');
    }
    if (page1.total > 25 && page1.entries.length === 25 && hasTimeBudget(6000)) {
      const page2 = await searchScopusEntries(queryA, 25, 25);
      for (const entry of page2.entries) {
        registerCandidate(entry, 'usb_caracas_colombia');
      }
    }
  }

  // 4a-bis. Perfiles temporales huérfanos verificados de Unisimón Colombia (Metri-K + Publicaciones)
  if (hasTimeBudget(5000)) {
    const tempOr = UNISIMON_KNOWN_TEMP_AFIDS.map((id) => `AF-ID(${id})`).join(' OR ');
    const queryTemp = `(${tempOr}) AND NOT (AF-ID(60106970) OR AF-ID(60112687))`;
    const tempPage = await searchScopusEntries(queryTemp, 25, 0);
    for (const entry of tempPage.entries) {
      registerCandidate(entry, 'usb_caracas_colombia');
    }
  }

  // 4b. Estrategia B: Lotes de 20 AU-IDs de la planta docente contra AF-ID(60026438) (PUBYEAR > 2018)
  const maxBatches = Math.max(1, opts?.maxBatches ?? 14);
  const auIdBatches: string[][] = [];
  for (
    let i = 0;
    i < distinctAuIds.length && auIdBatches.length < maxBatches;
    i += 20
  ) {
    auIdBatches.push(distinctAuIds.slice(i, i + 20));
  }

  for (let w = 0; w < auIdBatches.length; w += 4) {
    if (!hasTimeBudget(7500)) break;
    const wave = auIdBatches.slice(w, w + 4);
    const waveResults = await Promise.all(
      wave.map((batch) => {
        const lote = batch.map((id) => `AU-ID(${id})`).join(' OR ');
        const q = `(${lote}) AND AF-ID(${USB_CARACAS_AFID}) AND PUBYEAR > 2018 AND NOT (AF-ID(60106970) OR AF-ID(60112687))`;
        return searchScopusEntries(q, 25, 0);
      })
    );
    for (const res of waveResults) {
      for (const entry of res.entries) {
        registerCandidate(entry, 'auid_usb_caracas');
      }
    }
  }

  // 4c. Estrategia C: Dimensions AI (GRID Unisimón Colombia >= 2021) cuyo DOI no está en scopus_institutional_publications
  if (isDimensionsConfigured() && hasTimeBudget(6500)) {
    try {
      const gridsJson = JSON.stringify(UNISIMON_DIMENSIONS_GRID_IDS);
      let dimPubs: DimensionsPubLite[] = [];
      try {
        const dslRes = await dimensionsDslQuery(
          `search publications where research_orgs.id in ${gridsJson} and year >= 2021 return publications[id+doi+title+year+times_cited+authors+journal+source_title] sort by year desc limit 1000`
        );
        dimPubs = (dslRes.publications || []) as DimensionsPubLite[];
      } catch {
        const dslFallback = await dimensionsDslQuery(
          `search publications where research_orgs in ${gridsJson} and year >= 2021 return publications[id+doi+title+year+times_cited+authors+journal+source_title] sort by year desc limit 1000`
        );
        dimPubs = (dslFallback.publications || []) as DimensionsPubLite[];
      }

      const dimByDoi = new Map<string, DimensionsPubLite>();
      for (const p of dimPubs) {
        const d = normalizeDoi(p.doi);
        if (!d) continue;
        if (institutionalDois.has(d) || existingRecoveryDois.has(d)) continue;
        if (!dimByDoi.has(d)) {
          dimByDoi.set(d, p);
        }
      }

      const missingDois = Array.from(dimByDoi.keys());
      const doiChunks: string[][] = [];
      for (let i = 0; i < missingDois.length && doiChunks.length < 10; i += 18) {
        doiChunks.push(missingDois.slice(i, i + 18));
      }

      for (let w = 0; w < doiChunks.length; w += 3) {
        if (!hasTimeBudget(3500)) break;
        const wave = doiChunks.slice(w, w + 3);
        const waveResults = await Promise.all(
          wave.map((chunk) => {
            const doiClause = chunk.map((d) => `DOI("${d}")`).join(' OR ');
            const q = `(${doiClause}) AND NOT (AF-ID(60106970) OR AF-ID(60112687))`;
            return searchScopusEntries(q, 25, 0);
          })
        );
        for (const res of waveResults) {
          for (const entry of res.entries) {
            const entryDoi = normalizeDoi(entry['prism:doi']);
            const matchedDim = entryDoi ? dimByDoi.get(entryDoi) : undefined;
            registerCandidate(entry, 'dimensions_no_afid', matchedDim);
          }
        }
      }
    } catch (dimErr) {
      console.warn('[globalAfidLeakHunter] Dimensions cross-check warning:', dimErr);
    }
  }

  // 5. Verificación estricta de autoría docente y armado de filas nuevas para scopus_afid_recoveries
  const findResearcherByStrictFullName = (
    candidateFullName: string
  ): ResearcherHuntRow | null => {
    const tokens = normalizeTextPlain(candidateFullName)
      .split(' ')
      .filter((t) => t.length >= 3);
    if (tokens.length === 0) return null;

    const checkedIds = new Set<string>();
    for (const tok of tokens) {
      const bucket = researchersByToken.get(tok);
      if (!bucket) continue;
      for (const res of bucket) {
        if (checkedIds.has(res.id)) continue;
        checkedIds.add(res.id);
        if (
          doesAuthorNameMatchResearcher(
            candidateFullName,
            res.name,
            res.legal_name,
            { requireFullGivenName: true }
          )
        ) {
          return res;
        }
      }
    }
    return null;
  };

  let abstractLookupsUsed = 0;
  const nowIso = new Date().toISOString();
  const currentYear = new Date().getFullYear();
  const rowsToInsert: Array<Record<string, unknown>> = [];
  let usbCaracasFound = 0;
  let temporalAfidFound = 0;

  for (const cand of candidatesByEid.values()) {
    let entry = cand.entry;
    const eid = String(entry.eid || '').trim();
    const rowId = `afid-global-${eid}`;
    if (
      !eid ||
      existingRecoveryIds.has(rowId) ||
      existingRecoveryEids.has(eid) ||
      institutionalEids.has(eid)
    ) {
      continue;
    }

    // Si Elsevier respondió sin bloque de autores (modo STANDARD), enriquecer vía Abstract API dentro del presupuesto
    if (
      toArray(entry.author).length === 0 &&
      abstractLookupsUsed < 12 &&
      hasTimeBudget(2200)
    ) {
      abstractLookupsUsed += 1;
      const absRes = await elsevierFetchJson(
        `https://api.elsevier.com/content/abstract/eid/${encodeURIComponent(eid)}?view=FULL`
      );
      if (absRes.ok) {
        const resp = (absRes.data as {
          'abstracts-retrieval-response'?: {
            authors?: { author?: ScopusAuthorNode[] | ScopusAuthorNode };
            affiliation?: ScopusAffiliationNode[] | ScopusAffiliationNode;
          };
        })?.['abstracts-retrieval-response'];
        if (resp) {
          entry = {
            ...entry,
            author: resp.authors?.author ?? entry.author,
            affiliation: resp.affiliation ?? entry.affiliation,
          };
        }
      }
    }

    const affiliations = toArray(entry.affiliation);
    const alreadyHasOfficialUnisimonAfid = affiliations.some((af) =>
      UNISIMON_OFFICIAL_AFIDS.has(extractAffiliationId(af))
    );
    if (alreadyHasOfficialUnisimonAfid) {
      continue;
    }

    const scopusAuthors = toArray(entry.author);
    let matchedResearcher: ResearcherHuntRow | null = null;
    let matchedScopusAuId: string | null = null;
    let matchedScopusAuthorNode: ScopusAuthorNode | null = null;

    // Paso A: Match directo por Scopus Author ID (AU-ID) de la planta docente
    for (const au of scopusAuthors) {
      const auId = extractAuthorId(au);
      if (!auId || !researchersByAuId.has(auId)) continue;
      const mappedList = researchersByAuId.get(auId)!;
      const fullName = extractAuthorFullName(au);
      const exactByName =
        mappedList.find((r) =>
          doesAuthorNameMatchResearcher(fullName, r.name, r.legal_name)
        ) || mappedList[0];
      matchedResearcher = exactByName;
      matchedScopusAuId = auId;
      matchedScopusAuthorNode = au;
      break;
    }

    // Paso B: Match estricto por nombre completo (requireFullGivenName: true) en autores Scopus
    if (!matchedResearcher) {
      for (const au of scopusAuthors) {
        const fullName = extractAuthorFullName(au);
        if (!fullName) continue;
        const hit = findResearcherByStrictFullName(fullName);
        if (hit) {
          matchedResearcher = hit;
          matchedScopusAuId = extractAuthorId(au) || null;
          matchedScopusAuthorNode = au;
          break;
        }
      }
    }

    // Paso C: Si proviene de Dimensions GRID Unisimón y Scopus abrevió iniciales, verificar nombre completo en Dimensions
    let dimRawAffiliationEvidence = '';
    if (cand.dimPub?.authors?.length) {
      for (const dimAu of cand.dimPub.authors) {
        const dimFull = `${dimAu.first_name || ''} ${dimAu.last_name || ''}`
          .replace(/\s+/g, ' ')
          .trim();
        if (!dimFull) continue;
        if (!matchedResearcher) {
          const hit = findResearcherByStrictFullName(dimFull);
          if (hit) {
            matchedResearcher = hit;
            const matchingScopusNode = scopusAuthors.find((sa) =>
              doesAuthorNameMatchResearcher(
                extractAuthorFullName(sa),
                hit.name,
                hit.legal_name
              )
            );
            if (matchingScopusNode) {
              matchedScopusAuId = extractAuthorId(matchingScopusNode) || null;
              matchedScopusAuthorNode = matchingScopusNode;
            }
          }
        }
        if (matchedResearcher) {
          const matchedThisAuthor = doesAuthorNameMatchResearcher(
            dimFull,
            matchedResearcher.name,
            matchedResearcher.legal_name
          );
          if (matchedThisAuthor && Array.isArray(dimAu.raw_affiliation)) {
            const usbRaw = dimAu.raw_affiliation.find((ra) =>
              isUnisimonColombiaAffiliationText(ra)
            );
            if (usbRaw) {
              dimRawAffiliationEvidence = usbRaw.trim();
            }
          }
        }
      }
    }

    // Fallback final cuando entry solo trae dc:creator con nombre completo
    if (!matchedResearcher && entry['dc:creator']) {
      matchedResearcher = findResearcherByStrictFullName(
        String(entry['dc:creator'])
      );
    }

    if (!matchedResearcher) {
      continue;
    }

    // Si en Estrategia B (lote AU-ID) el artículo tiene 60026438 únicamente en un coautor venezolano
    // y nuestro investigador tiene enlazado explícitamente otro AF-ID distinto sin señales de Unisimón Colombia, descartar falso positivo
    const authorLinkedAfids = matchedScopusAuthorNode
      ? extractAuthorAfids(matchedScopusAuthorNode)
      : [];
    if (
      cand.source === 'auid_usb_caracas' &&
      authorLinkedAfids.length > 0 &&
      !authorLinkedAfids.includes(USB_CARACAS_AFID)
    ) {
      const affById = new Map<string, ScopusAffiliationNode>();
      for (const af of affiliations) {
        const id = extractAffiliationId(af);
        if (id) affById.set(id, af);
      }
      const authorHasUnisimonText = authorLinkedAfids.some((id) => {
        const node = affById.get(id);
        return node
          ? isUnisimonColombiaAffiliationText(formatAffiliationLabel(node))
          : false;
      });
      if (!authorHasUnisimonText) {
        continue;
      }
    }

    const hasUsbCaracasAfid =
      cand.source === 'usb_caracas_colombia' ||
      cand.source === 'auid_usb_caracas' ||
      affiliations.some(
        (af) => extractAffiliationId(af) === USB_CARACAS_AFID
      ) ||
      authorLinkedAfids.includes(USB_CARACAS_AFID);

    let detectedAfid: string | null = hasUsbCaracasAfid
      ? USB_CARACAS_AFID
      : null;
    let literalEvidence = dimRawAffiliationEvidence;

    for (const af of affiliations) {
      const afId = extractAffiliationId(af);
      const label = formatAffiliationLabel(af);
      if (hasUsbCaracasAfid && afId === USB_CARACAS_AFID && !literalEvidence) {
        literalEvidence = label;
      } else if (
        !hasUsbCaracasAfid &&
        (isUnisimonColombiaAffiliationText(label) ||
          normalizeTextPlain(label).includes('colombia'))
      ) {
        if (!detectedAfid && afId) detectedAfid = afId;
        if (!literalEvidence && label) literalEvidence = label;
      }
    }

    if (!detectedAfid && authorLinkedAfids.length > 0) {
      detectedAfid = authorLinkedAfids[0];
    }
    if (!literalEvidence && affiliations.length > 0) {
      literalEvidence = formatAffiliationLabel(affiliations[0]);
    }

    const cleanDoi = normalizeDoi(entry['prism:doi'] || cand.dimPub?.doi);
    const title = String(
      entry['dc:title'] || cand.dimPub?.title || 'Publicación Scopus sin título'
    ).trim();
    const normTitle = normalizeTextPlain(title);
    const journal =
      String(
        entry['prism:publicationName'] ||
          cand.dimPub?.journal?.title ||
          cand.dimPub?.source_title?.title ||
          ''
      ).trim() || null;

    const coverDate = String(entry['prism:coverDate'] || '').trim();
    const parsedYear = coverDate
      ? parseInt(coverDate.slice(0, 4), 10)
      : Number(cand.dimPub?.year || 0);
    const pubYear =
      !Number.isNaN(parsedYear) && parsedYear >= 1990
        ? parsedYear
        : currentYear;

    const citations =
      parseInt(String(entry['citedby-count'] ?? '0'), 10) ||
      Number(cand.dimPub?.times_cited || 0) ||
      0;

    const matchedApc =
      apcByEid.get(eid) ||
      (cleanDoi ? apcByDoi.get(cleanDoi) : undefined) ||
      (normTitle.length >= 16 ? apcByNormTitle.get(normTitle) : undefined) ||
      null;

    const isCucuta = isCucutaCampus(matchedResearcher.campus);
    const campusLabel = isCucuta ? 'Cúcuta' : 'Barranquilla';
    const targetAfid = isCucuta ? '60112687' : '60106970';

    const rawFaculty =
      matchedResearcher.faculty || matchedApc?.facultad || '';
    const canonicalFaculty = rawFaculty
      ? normalizeUnisimonFaculty(rawFaculty, '', { fallback: rawFaculty })
      : 'Sin facultad asignada';

    const issueCategory = hasUsbCaracasAfid
      ? 'HOMONIMIA_USB_VENEZUELA'
      : 'AFID_TEMPORAL';

    if (hasUsbCaracasAfid) {
      usbCaracasFound += 1;
    } else {
      temporalAfidFound += 1;
    }

    rowsToInsert.push({
      id: rowId,
      apc_payment_id: matchedApc ? matchedApc.id : null,
      manuscript_id: matchedApc?.manuscript_id || null,
      researcher_id: matchedResearcher.id,
      year: pubYear,
      title,
      journal,
      quartile: matchedApc?.cuartil || null,
      scopus_eid: eid,
      scopus_doi: cleanDoi,
      scopus_author_id:
        matchedScopusAuId ||
        cleanDigits(matchedResearcher.scopus_author_id) ||
        null,
      author_name: matchedResearcher.name,
      author_email: matchedResearcher.email || null,
      cedula: matchedResearcher.doc_id || matchedApc?.cedula || null,
      faculty_name: canonicalFaculty,
      campus: campusLabel,
      target_afid: targetAfid,
      paid_cop: matchedApc ? Number(matchedApc.valor_pagado_pesos || 0) : 0,
      citations,
      recovery_status: 'DETECTADO_SIN_AFID',
      origin_scope: matchedApc ? 'APC_FINANCIADO' : 'PRODUCCION_SIN_APC',
      issue_category: issueCategory,
      detected_afid: detectedAfid,
      literal_affiliation_evidence: literalEvidence || null,
      updated_by: opts?.updatedBy || 'cazador-afid-global',
      updated_at: nowIso,
    });

    existingRecoveryIds.add(rowId);
    existingRecoveryEids.add(eid);
    if (cleanDoi) existingRecoveryDois.add(cleanDoi);
  }

  let newLeaksInserted = 0;
  for (let i = 0; i < rowsToInsert.length; i += 50) {
    const chunk = rowsToInsert.slice(i, i + 50);
    const { error } = await admin
      .from('scopus_afid_recoveries')
      .upsert(chunk, { onConflict: 'id', ignoreDuplicates: true });
    if (error) {
      throw new Error(
        `Error insertando nuevos hallazgos en scopus_afid_recoveries: ${error.message}`
      );
    }
    newLeaksInserted += chunk.length;
  }

  return {
    scannedResearchers: researchers.length,
    newLeaksInserted,
    usbCaracasFound,
    temporalAfidFound,
    totalActiveRecoveries: initialActiveRecoveries + newLeaksInserted,
  };
}
