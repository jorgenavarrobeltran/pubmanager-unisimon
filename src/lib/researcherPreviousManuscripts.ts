import type { SupabaseClient } from '@supabase/supabase-js';
import {
  type PreviousManuscriptItem,
  type QuartileType,
  type ScientificArticle,
} from './articlesTypesAndConstants';
import { cleanDigits, fetchAllPgRows, normKey } from './docentesRelationalEngine';

export interface ResearcherPreviousManuscriptsIdentity {
  researcherId?: string | null;
  docIds?: Array<string | null | undefined>;
  emails?: Array<string | null | undefined>;
  names?: Array<string | null | undefined>;
  existingOperativeArticles?: ScientificArticle[];
}

interface DossierDbRow {
  id: string;
  article_code: string | null;
  year: number | null;
  origin_kind: string | null;
  researcher_id: string | null;
  doc_id: string | null;
  author_name: string | null;
  author_email: string | null;
  title: string | null;
  journal_name: string | null;
  issn: string | null;
  quartile: string | null;
  translation_cost_usd: number | string | null;
  has_similarity: boolean | null;
  has_translation: boolean | null;
  has_apc: boolean | null;
  in_scopus: boolean | null;
  scopus_doi: string | null;
  pipeline_stage: string | null;
  payload: Record<string, unknown> | null;
}

interface TranslationDbRow {
  id: string;
  assignment_number: string | null;
  year: number | null;
  researcher_id: string | null;
  manuscript_id: string | null;
  cedula: string | null;
  researcher_email: string | null;
  investigador_estandarizado: string | null;
  researcher_team: string | null;
  manuscript_title: string | null;
  journal: string | null;
  quartile: string | null;
  service: string | null;
  status: string | null;
  word_count: number | string | null;
  fee_usd: number | string | null;
  confirmed_on: string | null;
  delivered_on: string | null;
}

interface SimilarityDbRow {
  id: string;
  doc_hash: string | null;
  year: number | null;
  researcher_id: string | null;
  doc_type: string | null;
  file_name: string | null;
  inferred_author: string | null;
  depositor_raw: string | null;
  similarity_pct: number | string | null;
  ai_pct: number | string | null;
  status: string | null;
  payload: Record<string, unknown> | null;
  updated_at: string | null;
}

const SPANISH_MARKERS = [
  'de ',
  'la ',
  'el ',
  'los ',
  'las ',
  'en ',
  'para ',
  'del ',
  'estudio ',
  'análisis ',
  'analisis ',
];

function asStr(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asNum(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

function detectProbableTitleLanguage(
  rawTitle?: string | null,
  explicitLanguage?: string | null
): 'Español' | 'Inglés' | 'Portugués' | 'Otro' {
  if (explicitLanguage === 'Portugués' || explicitLanguage === 'Otro') {
    return explicitLanguage;
  }
  const title = String(rawTitle || '').trim();
  if (!title) {
    return explicitLanguage === 'Español' ? 'Español' : 'Inglés';
  }
  if (/[áéíóúñü¿¡]/i.test(title)) {
    return 'Español';
  }
  const padded = ` ${title
    .toLowerCase()
    .replace(/[^a-záéíóúñü\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
  for (const marker of SPANISH_MARKERS) {
    if (padded.includes(` ${marker}`)) {
      return 'Español';
    }
  }
  return 'Inglés';
}

function normalizeQuartileValue(raw?: unknown): QuartileType | null {
  if (!raw) return null;
  const s = String(raw).trim().toUpperCase();
  if (s === 'Q1' || s === 'Q2' || s === 'Q3' || s === 'Q4') return s;
  if (s === 'S/C' || s === 'SIN_CUARTIL' || s === 'SIN CUARTIL' || s === 'SC') return 'S/C';
  return null;
}

function cleanCompilatioFileName(rawFileName?: string | null, fallbackCode?: string): string {
  const cleaned = String(rawFileName || '')
    .replace(/\.(pdf|docx?|rtf|odt|txt)$/i, '')
    .replace(/[_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || `Manuscrito revisado (${fallbackCode || 'Compilatio'})`;
}

function isMeaningfulTitleKey(tKey: string): boolean {
  if (!tKey || tKey.length < 10) return false;
  if (/^(\d+\s*)?(art|articulo|articulo original|documento|manuscrito|paper|sin titulo)$/.test(tKey)) {
    return false;
  }
  return true;
}

function expandInstitutionalEmails(rawEmails?: Array<string | null | undefined>): Set<string> {
  const out = new Set<string>();
  for (const raw of rawEmails || []) {
    const clean = String(raw || '').trim().toLowerCase();
    if (!clean || !clean.includes('@')) continue;
    out.add(clean);
    const [localPart, domain] = clean.split('@');
    if (localPart && domain === 'unisimon.edu.co') {
      out.add(`${localPart}@unisimonbolivar.edu.co`);
    } else if (localPart && domain === 'unisimonbolivar.edu.co') {
      out.add(`${localPart}@unisimon.edu.co`);
    }
  }
  return out;
}

export async function loadResearcherPreviousManuscripts(
  admin: SupabaseClient,
  identity: ResearcherPreviousManuscriptsIdentity
): Promise<PreviousManuscriptItem[]> {
  const targetResId = identity.researcherId ? String(identity.researcherId).trim() : null;

  const docIdSet = new Set<string>();
  for (const rawDoc of identity.docIds || []) {
    const d = cleanDigits(rawDoc);
    if (d) docIdSet.add(d);
  }

  const emailSet = expandInstitutionalEmails(identity.emails);

  const nameSet = new Set<string>();
  for (const rawName of identity.names || []) {
    const k = normKey(rawName);
    if (k && k.length >= 4) nameSet.add(k);
  }

  const existingOp = Array.isArray(identity.existingOperativeArticles)
    ? identity.existingOperativeArticles
    : [];

  if (
    !targetResId &&
    docIdSet.size === 0 &&
    emailSet.size === 0 &&
    nameSet.size === 0 &&
    existingOp.length === 0
  ) {
    return [];
  }

  const matchesAuthorName = (candidate?: string | null): boolean => {
    if (!candidate || nameSet.size === 0) return false;
    const full = normKey(candidate);
    if (!full) return false;
    if (nameSet.has(full)) return true;
    const stripped = full.replace(/\s+(y otros|et al|y compania|y cia)\b.*$/, '').trim();
    if (stripped && nameSet.has(stripped)) return true;
    const segments = String(candidate).split(/[,;/|]/);
    if (segments.length > 1) {
      for (const seg of segments) {
        const sk = normKey(seg);
        if (sk && nameSet.has(sk)) return true;
      }
    }
    return false;
  };

  const [dossierRows, translationRows, similarityRows] = await Promise.all([
    fetchAllPgRows<DossierDbRow>(
      admin,
      'manuscript_dossiers',
      'id, article_code, year, origin_kind, researcher_id, doc_id, author_name, author_email, title, journal_name, issn, quartile, translation_cost_usd, has_similarity, has_translation, has_apc, in_scopus, scopus_doi, pipeline_stage, payload',
      { column: 'year', ascending: false }
    ).catch((): DossierDbRow[] => []),
    fetchAllPgRows<TranslationDbRow>(
      admin,
      'translation_orders',
      'id, assignment_number, year, researcher_id, manuscript_id, cedula, researcher_email, investigador_estandarizado, researcher_team, manuscript_title, journal, quartile, service, status, word_count, fee_usd, confirmed_on, delivered_on',
      { column: 'year', ascending: false }
    ).catch((): TranslationDbRow[] => []),
    fetchAllPgRows<SimilarityDbRow>(
      admin,
      'similarity_reviews',
      'id, doc_hash, year, researcher_id, doc_type, file_name, inferred_author, depositor_raw, similarity_pct, ai_pct, status, payload, updated_at',
      { column: 'year', ascending: false }
    ).catch((): SimilarityDbRow[] => []),
  ]);

  // Single-pass lookup maps for cross-enrichment
  const dossierById = new Map<string, DossierDbRow>();
  for (const d of dossierRows) {
    if (d.id) dossierById.set(String(d.id), d);
  }

  const transByDossierId = new Map<string, TranslationDbRow>();
  const transByIdOrCode = new Map<string, TranslationDbRow>();
  for (const o of translationRows) {
    if (o.status === 'Cancelado') continue;
    if (o.id) transByIdOrCode.set(String(o.id), o);
    if (o.assignment_number) {
      const codeUpper = String(o.assignment_number).trim().toUpperCase();
      transByIdOrCode.set(codeUpper, o);
      transByIdOrCode.set(String(o.assignment_number).trim(), o);
    }
    if (o.manuscript_id) {
      transByDossierId.set(String(o.manuscript_id), o);
    }
  }

  const simByIdOrHash = new Map<string, SimilarityDbRow>();
  for (const s of similarityRows) {
    if (s.id) simByIdOrHash.set(String(s.id), s);
    if (s.doc_hash) simByIdOrHash.set(String(s.doc_hash), s);
  }

  // Deduplication sets across all 4 stages
  const seenOperativeIds = new Set<string>();
  const seenHistoricoIds = new Set<string>();
  const seenTransIds = new Set<string>();
  const seenSimIds = new Set<string>();
  const seenTitleKeys = new Set<string>();

  const markTitleCovered = (raw?: string | null) => {
    const k = normKey(raw);
    if (isMeaningfulTitleKey(k)) {
      seenTitleKeys.add(k);
    }
  };

  const markTransCovered = (raw?: string | null) => {
    const v = String(raw || '').trim();
    if (!v) return;
    seenTransIds.add(v);
    seenTransIds.add(v.toUpperCase());
  };

  const markSimCovered = (raw?: string | null) => {
    const v = String(raw || '').trim();
    if (!v) return;
    seenSimIds.add(v);
  };

  const matchesDossier = (d: DossierDbRow): boolean => {
    if (targetResId && d.researcher_id && String(d.researcher_id) === targetResId) return true;
    const dDoc = cleanDigits(d.doc_id);
    if (dDoc && docIdSet.has(dDoc)) return true;
    const dMail = String(d.author_email || '').trim().toLowerCase();
    if (dMail && emailSet.has(dMail)) return true;
    if (matchesAuthorName(d.author_name)) return true;
    return false;
  };

  const out: PreviousManuscriptItem[] = [];

  // =========================================================================
  // (1) Expedientes Operativos (existingOperativeArticles + manuscript_dossiers 'operativo')
  // =========================================================================
  const pushOperativeArticle = (art: ScientificArticle, dRow?: DossierDbRow) => {
    if (!art?.id || seenOperativeIds.has(art.id)) return;
    seenOperativeIds.add(art.id);

    if (art.historicoDossierId) {
      seenHistoricoIds.add(String(art.historicoDossierId));
    }

    const linkedTr =
      transByDossierId.get(art.id) ||
      (art.transId ? transByIdOrCode.get(String(art.transId)) : null) ||
      (art.translationService?.unisilCode
        ? transByIdOrCode.get(String(art.translationService.unisilCode).trim())
        : null);

    const linkedSim = art.simId ? simByIdOrHash.get(String(art.simId)) : null;

    markSimCovered(art.simId);
    markSimCovered(linkedSim?.id);
    markSimCovered(linkedSim?.doc_hash);
    markTransCovered(art.transId);
    markTransCovered(art.translationService?.unisilCode);
    markTransCovered(linkedTr?.id);
    markTransCovered(linkedTr?.assignment_number);

    markTitleCovered(art.title);
    markTitleCovered(art.originalTitle);
    markTitleCovered(dRow?.title);
    markTitleCovered(linkedTr?.manuscript_title);
    if (Array.isArray(art.titleHistory)) {
      for (const th of art.titleHistory) {
        markTitleCovered(th?.title);
      }
    }

    const inScopus = Boolean(
      dRow?.in_scopus ||
        art.publicationReport?.eidScopus ||
        art.publicationReport?.articleStage === 'PUBLICADO' ||
        art.publicationReport?.articleStage === 'INDEXADO'
    );

    const simPct =
      asNum(art.similarityService?.latestPercentage) ?? asNum(linkedSim?.similarity_pct);

    const dRowTransUsd = asNum(dRow?.translation_cost_usd);
    const feeUsd =
      asNum(art.translationService?.quotedAmountUSD) ??
      asNum(linkedTr?.fee_usd) ??
      (dRowTransUsd != null && dRowTransUsd > 0 ? dRowTransUsd : null);

    const wordCount =
      asNum(art.translationService?.wordCount) ?? asNum(linkedTr?.word_count);

    const displayTitle = art.title || dRow?.title || 'Manuscrito en proceso';

    out.push({
      key: `op:${art.id}`,
      sourceKind: 'operativo',
      operationalArticleId: art.id,
      sourceRecordId: art.id,
      code: art.articleCode || dRow?.article_code || art.id,
      title: displayTitle,
      originalTitle: art.originalTitle || null,
      journalName: art.journalName || dRow?.journal_name || null,
      publisher: art.publisher || null,
      issn: art.issn || dRow?.issn || null,
      quartile: normalizeQuartileValue(art.quartile || dRow?.quartile),
      language: detectProbableTitleLanguage(displayTitle, art.language),
      year: Number(art.year || dRow?.year || new Date().getFullYear()),
      serviceSummary: {
        hasSimilarity: Boolean(art.similarityService?.active || dRow?.has_similarity || linkedSim),
        similarityPct: simPct,
        similarityStatus: art.similarityService?.active ? art.similarityService.status : null,
        hasTranslation: Boolean(art.translationService?.active || dRow?.has_translation || linkedTr),
        unisilCode: art.translationService?.unisilCode || linkedTr?.assignment_number || null,
        translationStatus: art.translationService?.active
          ? art.translationService.status
          : linkedTr?.status || null,
        translationFeeUsd: feeUsd,
        translationWordCount: wordCount,
        hasApc: Boolean(art.apcService?.active || dRow?.has_apc),
        apcStatus: art.apcService?.active ? art.apcService.status : null,
        inScopus,
        publicationStatus: art.publicationReport?.active
          ? art.publicationReport.status
          : inScopus
            ? 'PUBLICADO'
            : null,
        doi: art.publicationReport?.doi || dRow?.scopus_doi || null,
      },
      linkRefs: {
        simId: art.simId || linkedSim?.id || null,
        transId: art.transId || linkedTr?.id || art.translationService?.unisilCode || null,
        historicoDossierId: art.historicoDossierId || null,
      },
    });
  };

  for (const opArt of existingOp) {
    pushOperativeArticle(opArt, dossierById.get(opArt.id));
  }

  for (const d of dossierRows) {
    const kind = d.origin_kind || 'operativo';
    if (kind !== 'operativo') continue;
    if (seenOperativeIds.has(d.id)) continue;
    if (!matchesDossier(d)) continue;
    if (d.payload && typeof d.payload === 'object') {
      pushOperativeArticle(d.payload as unknown as ScientificArticle, d);
    }
  }

  // =========================================================================
  // (2) Expedientes Históricos Consolidados (manuscript_dossiers 'historico_consolidado')
  // =========================================================================
  for (const d of dossierRows) {
    if (d.origin_kind !== 'historico_consolidado') continue;
    if (!matchesDossier(d)) continue;
    if (seenHistoricoIds.has(d.id)) continue;

    const p = asRecord(d.payload);
    const pTransId = asStr(p.transId);
    const pSimId = asStr(p.simId);
    const pOrigTitle = asStr(p.originalTitle);

    if (pTransId && seenTransIds.has(pTransId.toUpperCase())) continue;

    const rawTitle = String(d.title || asStr(p.title) || '').trim();
    const tKey = normKey(rawTitle);
    if (isMeaningfulTitleKey(tKey) && seenTitleKeys.has(tKey)) continue;

    const linkedTr =
      transByDossierId.get(d.id) ||
      (pTransId ? transByIdOrCode.get(pTransId) : null);
    const linkedSim = pSimId ? simByIdOrHash.get(pSimId) : null;

    seenHistoricoIds.add(d.id);
    markSimCovered(pSimId);
    markSimCovered(linkedSim?.id);
    markSimCovered(linkedSim?.doc_hash);
    markTransCovered(pTransId);
    markTransCovered(linkedTr?.id);
    markTransCovered(linkedTr?.assignment_number);
    markTitleCovered(rawTitle);
    markTitleCovered(pOrigTitle);
    markTitleCovered(linkedTr?.manuscript_title);

    const pSimService = asRecord(p.similarityService);
    const simPct =
      asNum(p.similarityPct) ??
      asNum(pSimService.latestPercentage) ??
      asNum(linkedSim?.similarity_pct);

    const dTransUsd = asNum(d.translation_cost_usd);
    const feeUsd =
      (dTransUsd != null && dTransUsd > 0 ? dTransUsd : null) ??
      asNum(linkedTr?.fee_usd);

    const wordCount = asNum(linkedTr?.word_count) ?? asNum(p.wordCount);

    const displayTitle =
      rawTitle || linkedTr?.manuscript_title || `Expediente histórico ${d.article_code || d.id}`;
    const inScopus = Boolean(d.in_scopus);

    out.push({
      key: `hist:${d.id}`,
      sourceKind: 'historico_consolidado',
      operationalArticleId: null,
      sourceRecordId: d.id,
      code: d.article_code || d.id,
      title: displayTitle,
      originalTitle: pOrigTitle,
      journalName: d.journal_name || asStr(p.journalName) || linkedTr?.journal || null,
      publisher: asStr(p.publisher),
      issn: d.issn || asStr(p.issn) || null,
      quartile: normalizeQuartileValue(d.quartile || p.quartile || linkedTr?.quartile),
      language: detectProbableTitleLanguage(displayTitle, asStr(p.language)),
      year: Number(d.year || asNum(p.year) || new Date().getFullYear()),
      serviceSummary: {
        hasSimilarity: Boolean(d.has_similarity || pSimId || linkedSim),
        similarityPct: simPct,
        similarityStatus:
          simPct != null
            ? simPct <= 20
              ? 'APROBADO'
              : 'REQUIERE_AJUSTES'
            : d.has_similarity
              ? 'EVALUADO'
              : null,
        hasTranslation: Boolean(d.has_translation || pTransId || linkedTr),
        unisilCode:
          linkedTr?.assignment_number ||
          asStr(p.unisilCode) ||
          (pTransId && pTransId.toUpperCase().startsWith('UNISIL') ? pTransId : null),
        translationStatus:
          linkedTr?.status || asStr(p.translationStatus) || (d.has_translation ? 'Completado' : null),
        translationFeeUsd: feeUsd,
        translationWordCount: wordCount,
        hasApc: Boolean(d.has_apc || p.apcId),
        apcStatus: d.has_apc ? asStr(p.apcStatus) || 'PAGADO' : null,
        inScopus,
        publicationStatus: inScopus ? 'INDEXADO_SCOPUS' : d.pipeline_stage || null,
        doi: d.scopus_doi || asStr(p.doi) || null,
      },
      linkRefs: {
        simId: pSimId || linkedSim?.id || null,
        transId: linkedTr?.id || pTransId || null,
        historicoDossierId: d.id,
      },
    });
  }

  // =========================================================================
  // (3) Encargos de Traducción ENAGO (translation_orders / UNISIL-*)
  // =========================================================================
  for (const o of translationRows) {
    if (String(o.status || '').trim() === 'Cancelado') continue;

    const rawTitle = String(o.manuscript_title || '').trim();
    const matchedByResId = Boolean(
      targetResId && o.researcher_id && String(o.researcher_id) === targetResId
    );
    if (!rawTitle && !matchedByResId) continue;

    const oDoc = cleanDigits(o.cedula);
    const oMail = String(o.researcher_email || '').trim().toLowerCase();
    const isMatch =
      matchedByResId ||
      Boolean(oDoc && docIdSet.has(oDoc)) ||
      Boolean(oMail && emailSet.has(oMail)) ||
      matchesAuthorName(o.investigador_estandarizado) ||
      matchesAuthorName(o.researcher_team);

    if (!isMatch) continue;

    const codeStr = String(o.assignment_number || o.id || '').trim();
    if (seenTransIds.has(String(o.id)) || (codeStr && seenTransIds.has(codeStr.toUpperCase()))) {
      continue;
    }
    if (
      o.manuscript_id &&
      (seenOperativeIds.has(String(o.manuscript_id)) ||
        seenHistoricoIds.has(String(o.manuscript_id)))
    ) {
      continue;
    }

    const tKey = normKey(rawTitle);
    if (isMeaningfulTitleKey(tKey) && seenTitleKeys.has(tKey)) continue;

    markTransCovered(o.id);
    markTransCovered(codeStr);
    markTitleCovered(rawTitle);

    const displayTitle =
      rawTitle || `Encargo ENAGO ${codeStr}${o.service ? ` (${o.service})` : ''}`;
    const inferredYear =
      Number(o.year) ||
      (o.confirmed_on ? parseInt(String(o.confirmed_on).slice(0, 4), 10) : 0) ||
      new Date().getFullYear();

    out.push({
      key: `trans:${o.id}`,
      sourceKind: 'translation_order',
      operationalArticleId: null,
      sourceRecordId: o.id,
      code: codeStr || o.id,
      title: displayTitle,
      originalTitle: rawTitle || null,
      journalName: o.journal ? String(o.journal).trim() : null,
      publisher: null,
      issn: null,
      quartile: normalizeQuartileValue(o.quartile),
      language: rawTitle ? detectProbableTitleLanguage(rawTitle) : 'Inglés',
      year: inferredYear,
      serviceSummary: {
        hasSimilarity: false,
        similarityPct: null,
        similarityStatus: null,
        hasTranslation: true,
        unisilCode: o.assignment_number || null,
        translationStatus: o.status || 'Completado',
        translationFeeUsd: asNum(o.fee_usd),
        translationWordCount: asNum(o.word_count),
        hasApc: false,
        apcStatus: null,
        inScopus: false,
        publicationStatus: null,
        doi: null,
      },
      linkRefs: {
        simId: null,
        transId: o.id,
        historicoDossierId: null,
      },
    });
  }

  // =========================================================================
  // (4) Revisiones de Similitud Compilatio (similarity_reviews)
  // =========================================================================
  for (const s of similarityRows) {
    const p = asRecord(s.payload);
    const matchedByResId = Boolean(
      targetResId && s.researcher_id && String(s.researcher_id) === targetResId
    );
    const sDoc = cleanDigits(asStr(p.docId) || asStr(p.cedula));
    const sMail = (asStr(p.authorEmail) || asStr(p.email) || '').toLowerCase();
    const isMatch =
      matchedByResId ||
      Boolean(sDoc && docIdSet.has(sDoc)) ||
      Boolean(sMail && emailSet.has(sMail)) ||
      matchesAuthorName(s.inferred_author || asStr(p.inferredAuthor) || asStr(p.authorName));

    if (!isMatch) continue;

    if (
      seenSimIds.has(String(s.id)) ||
      (s.doc_hash && seenSimIds.has(String(s.doc_hash)))
    ) {
      continue;
    }

    const shortHash = String(s.doc_hash || s.id || '')
      .slice(0, 8)
      .toUpperCase();
    const code = `SIM-${s.year || 2026}-${shortHash || 'DOC'}`;
    const cleanTitle = cleanCompilatioFileName(s.file_name, code);
    const tKey = normKey(cleanTitle);
    const rawKey = normKey(s.file_name);
    if (
      (isMeaningfulTitleKey(tKey) && seenTitleKeys.has(tKey)) ||
      (isMeaningfulTitleKey(rawKey) && seenTitleKeys.has(rawKey))
    ) {
      continue;
    }

    markSimCovered(s.id);
    markSimCovered(s.doc_hash);
    markTitleCovered(cleanTitle);

    const simPct = asNum(s.similarity_pct);

    out.push({
      key: `sim:${s.id}`,
      sourceKind: 'compilatio',
      operationalArticleId: null,
      sourceRecordId: s.id,
      code,
      title: cleanTitle,
      originalTitle: cleanTitle,
      journalName: asStr(p.journalName),
      publisher: asStr(p.publisher),
      issn: asStr(p.issn),
      quartile: normalizeQuartileValue(p.quartile),
      language: detectProbableTitleLanguage(cleanTitle),
      year: Number(s.year || new Date().getFullYear()),
      serviceSummary: {
        hasSimilarity: true,
        similarityPct: simPct,
        similarityStatus:
          simPct != null
            ? simPct <= 20
              ? 'APROBADO'
              : 'REQUIERE_AJUSTES'
            : s.status || 'EVALUADO',
        hasTranslation: false,
        unisilCode: null,
        translationStatus: null,
        translationFeeUsd: null,
        translationWordCount: null,
        hasApc: false,
        apcStatus: null,
        inScopus: false,
        publicationStatus: null,
        doi: null,
      },
      linkRefs: {
        simId: s.id,
        transId: null,
        historicoDossierId: null,
      },
    });
  }

  // Sort prioritizing !inScopus first, then year descending, then source hierarchy
  const sourceRank: Record<PreviousManuscriptItem['sourceKind'], number> = {
    operativo: 0,
    historico_consolidado: 1,
    translation_order: 2,
    compilatio: 3,
  };

  out.sort((a, b) => {
    const aScopus = a.serviceSummary.inScopus ? 1 : 0;
    const bScopus = b.serviceSummary.inScopus ? 1 : 0;
    if (aScopus !== bScopus) return aScopus - bScopus;
    if ((b.year || 0) !== (a.year || 0)) return (b.year || 0) - (a.year || 0);
    return sourceRank[a.sourceKind] - sourceRank[b.sourceKind];
  });

  return out;
}
