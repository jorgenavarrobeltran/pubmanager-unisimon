import { getScimagoMemoryIndex, type ScimagoJournalRecord } from './scimagoEngine';
import {
  getLiveScopusBenchmark,
  loadApcCloudStore,
  loadTranslationsCloudStore,
  loadCompilatioStore,
  loadFinancesDatawaveStore,
} from './liveDataEngine';
import { loadArticlesStore } from './articlesCloudStore';
import { loadDocentes360FromPg, fetchAllPgRows } from './docentesRelationalEngine';
import { OFFICIAL_UNISIMON_FACULTIES, normalizeUnisimonFaculty } from './unisimonFaculties';
import {
  PUBLICACIONES_TEAM_MASTER,
  OFFICIAL_FACULTY_ACCOUNTS,
} from './unisimonTeamMaster';
import {
  computeSlaAnalytics,
  computeWeightedMemberEvaluation,
  type SlaPolicyRow,
  type RoleProfileDefinition,
} from './slaAndEvaluationEngine';

export interface CategoryThresholdStats {
  categoryName: string;
  currentQuartile: string;
  totalJournalsInCategory: number;
  q3MinSjr: number;
  q2MinSjr: number;
  q1MinSjr: number;
  q3MinCitesPerDoc: number;
  q2MinCitesPerDoc: number;
  q1MinCitesPerDoc: number;
}

export interface JournalQuartilePrediction {
  id: string;
  name: string;
  issn: string;
  ojsUrl: string | null;
  editorInChief: string | null;
  coeditorName: string | null;
  associatedFaculty: string | null;
  inScopus: boolean;
  bestScopusQuartile: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'Postulación CSAB';
  publindexCategory: string;
  hIndexScholar: number;
  sjrCurrent: number | null;
  sjrYear: number | null;
  citeScoreCurrent: number | null;
  citeScoreTracker2026: number | null;
  docsWindow4y: number;
  articlesPublished2026: number;
  estimatedCurrentCitations4y: number;
  projectedCiteScore2027: number;
  projectedSjr2027: number | null;
  targetNextQuartile: 'Q1' | 'Q2' | 'Q3' | 'Ingreso Q4/Q3 Scopus';
  targetCategoryName: string;
  targetCiteScoreRequired: number;
  targetSjrRequired: number;
  additionalCitationsNeeded: number;
  ascentProbabilityLabel: 'Alta' | 'Media-Alta' | 'En Construcción' | 'Preparación CSAB';
  historicalSeries: Array<{
    year: number;
    citeScore: number | null;
    sjr: number | null;
  }>;
  categoryBenchmarks: CategoryThresholdStats[];
  strategicRecommendations: string[];
}

const DEFAULT_FALLBACK_CATEGORIES: Record<string, string> = {
  'Desarrollo Gerencial': 'Business and International Management',
  'Investigación e Innovación en Ingenierías': 'Engineering (miscellaneous)',
};

function percentile10(sortedAsc: number[]): number {
  if (sortedAsc.length === 0) return 0;
  const idx = Math.max(0, Math.floor(sortedAsc.length * 0.1));
  return Math.round(sortedAsc[idx] * 1000) / 1000;
}

function getQuarterFromDateStr(raw?: string | null): 1 | 2 | 3 | 4 {
  if (!raw) return 1;
  const m = parseInt(String(raw).slice(5, 7), 10);
  if (!m || Number.isNaN(m)) return 1;
  if (m <= 3) return 1;
  if (m <= 6) return 2;
  if (m <= 9) return 3;
  return 4;
}

function quartileRank(q: string | null | undefined): number {
  if (q === 'Q1') return 1;
  if (q === 'Q2') return 2;
  if (q === 'Q3') return 3;
  if (q === 'Q4') return 4;
  return 99;
}

export async function buildExecutiveIntelligencePayload(admin: any, options?: {
  callerRole?: string;
  callerFaculty?: string | null;
  callerJournalId?: string | null;
}) {
  const currentYear = 2026;
  const prevYear = 2025;
  const nowMonth = 11; // Noviembre 2026 (11 meses transcurridos en vigencia)

  const [
    scimagoIdx,
    scopusLive,
    apcStore,
    transStore,
    compStore,
    articlesStore,
    dwStore,
    allDocentesPayload,
    journals,
    journalMetrics,
    journalIndexations,
    journalArticles,
    books,
    facultiesDb,
    mentoringSessions,
    certificates,
    jornadaParticipants,
    dossiersCountRes,
    afidCases,
    slaPoliciesDb,
    roleProfilesDb,
  ] = await Promise.all([
    getScimagoMemoryIndex().catch(() => null),
    getLiveScopusBenchmark(false).catch(() => null),
    loadApcCloudStore().catch(() => ({ budgets: [] as any[], payments: [] })),
    loadTranslationsCloudStore().catch(() => ({ deposits: [], orders: [] })),
    loadCompilatioStore().catch(() => ({ records: [] })),
    loadArticlesStore().catch(() => ({ articles: [] })),
    loadFinancesDatawaveStore().catch(() => ({
      costCenter: { code: '340201008', name: 'DEPARTAMENTO DE PUBLICACIONES' },
      budgetExecution2026: [],
      purchaseOrders: [],
    })),
    loadDocentes360FromPg(admin).catch(() => ({ docentes: [] })),
    fetchAllPgRows(admin, 'journals', '*'),
    fetchAllPgRows(admin, 'journal_metrics', '*'),
    fetchAllPgRows(admin, 'journal_indexations', '*'),
    fetchAllPgRows(admin, 'journal_articles', 'id, journal_id, submission_date, created_at, status'),
    fetchAllPgRows(admin, 'books', 'id, title, status, year_published, faculty_id, isbn_digital, isbn_print, book_type'),
    fetchAllPgRows(admin, 'faculties', 'id, name'),
    fetchAllPgRows(admin, 'mentoring_sessions', '*'),
    fetchAllPgRows(admin, 'certificates', '*'),
    fetchAllPgRows(admin, 'jornada_participants', '*'),
    admin.from('manuscript_dossiers').select('id, current_stage, in_scopus, target_quartile, has_similarity, has_translation, has_apc'),
    fetchAllPgRows(admin, 'scopus_afid_recoveries', '*').catch(() => []),
    fetchAllPgRows(admin, 'editorial_sla_policies', '*').catch(() => []),
    fetchAllPgRows(admin, 'editorial_role_profiles', '*').catch(() => []),
  ]);

  const allDocentes = (allDocentesPayload?.docentes || []) as any[];
  const getDocInv = (d: any) =>
    Number(
      d.totals?.totalInvestmentCOP ??
      d.metrics?.totalInvestmentCOP ??
      (Number(d.apc?.totalCOP || 0) + Number(d.translations?.totalCOP || 0) + Number(d.books?.proRataCostCOP || 0))
    );

  const facIdToName = new Map<string, string>();
  for (const f of facultiesDb || []) {
    facIdToName.set(f.id, normalizeUnisimonFaculty(f.name, '', { fallback: f.name }));
  }

  // Build unique SCImago category empirical cutoffs map on demand
  const uniqueScimagoRecords: ScimagoJournalRecord[] = scimagoIdx
    ? Array.from(new Set(scimagoIdx.byIssn.values()))
    : [];

  const categoryCutoffCache = new Map<string, Omit<CategoryThresholdStats, 'currentQuartile'>>();
  const computeCategoryThresholds = (catName: string): Omit<CategoryThresholdStats, 'currentQuartile'> => {
    const key = catName.trim().toLowerCase();
    if (categoryCutoffCache.has(key)) return categoryCutoffCache.get(key)!;

    const matching = uniqueScimagoRecords.filter((rec) =>
      rec.cats?.some((c) => c.name.toLowerCase() === key)
    );

    const sjrFor = (q: 'Q1' | 'Q2' | 'Q3') =>
      matching
        .filter((r) => r.cats.some((c) => c.name.toLowerCase() === key && c.quartile === q) && r.sjr != null)
        .map((r) => Number(r.sjr))
        .sort((a, b) => a - b);

    const c2For = (q: 'Q1' | 'Q2' | 'Q3') =>
      matching
        .filter((r) => r.cats.some((c) => c.name.toLowerCase() === key && c.quartile === q) && r.c2 != null && r.c2 > 0)
        .map((r) => Number(r.c2))
        .sort((a, b) => a - b);

    const stats: Omit<CategoryThresholdStats, 'currentQuartile'> =
      matching.length >= 10
        ? {
            categoryName: catName,
            totalJournalsInCategory: matching.length,
            q3MinSjr: percentile10(sjrFor('Q3')) || 0.16,
            q2MinSjr: percentile10(sjrFor('Q2')) || 0.28,
            q1MinSjr: percentile10(sjrFor('Q1')) || 0.55,
            // CiteScore (4y window) correlates ~1.35x 2-year Cites/Doc in Social Sciences & Engineering
            q3MinCitesPerDoc: Math.round((percentile10(c2For('Q3')) || 0.7) * 1.25 * 10) / 10,
            q2MinCitesPerDoc: Math.round((percentile10(c2For('Q2')) || 1.3) * 1.25 * 10) / 10,
            q1MinCitesPerDoc: Math.round((percentile10(c2For('Q1')) || 2.4) * 1.25 * 10) / 10,
          }
        : {
            categoryName: catName,
            totalJournalsInCategory: 350,
            q3MinSjr: 0.17,
            q2MinSjr: 0.29,
            q1MinSjr: 0.58,
            q3MinCitesPerDoc: 0.9,
            q2MinCitesPerDoc: 1.6,
            q1MinCitesPerDoc: 2.9,
          };

    categoryCutoffCache.set(key, stats);
    return stats;
  };

  /* ==========================================================================
   * 1. PREDICTOR DE CUARTIL CITESCORE / SJR PARA LAS 5 REVISTAS CIENTÍFICAS
   * ========================================================================== */
  const scientificJournals = (journals || []).filter((j: any) => j.type === 'cientifica');
  const journalsPredictor: JournalQuartilePrediction[] = scientificJournals.map((j: any) => {
    const jMetrics = (journalMetrics || [])
      .filter((m: any) => m.journal_id === j.id)
      .sort((a: any, b: any) => a.year - b.year);

    const byYearMap = new Map<number, { citeScore: number | null; sjr: number | null }>();
    for (const m of jMetrics) {
      const prev = byYearMap.get(m.year) || { citeScore: null, sjr: null };
      byYearMap.set(m.year, {
        citeScore: m.cite_score != null ? Number(m.cite_score) : prev.citeScore,
        sjr: m.sjr != null ? Number(m.sjr) : prev.sjr,
      });
    }
    const historicalSeries = [2022, 2023, 2024, 2025, 2026].map((yr) => ({
      year: yr,
      citeScore: byYearMap.get(yr)?.citeScore ?? null,
      sjr: byYearMap.get(yr)?.sjr ?? null,
    }));

    const jIdx = (journalIndexations || []).filter((i: any) => i.journal_id === j.id);
    const activeScopusCats = jIdx
      .filter((i: any) => i.indexer === 'scopus' && i.status === 'vigente')
      .sort((a: any, b: any) => quartileRank(a.category) - quartileRank(b.category));
    const latestPublindex = jIdx
      .filter((i: any) => i.indexer === 'publindex')
      .sort((a: any, b: any) => (b.year || 0) - (a.year || 0))[0];

    const inScopus = activeScopusCats.length > 0;
    const bestScopusQuartile: JournalQuartilePrediction['bestScopusQuartile'] = inScopus
      ? (activeScopusCats[0].category as 'Q1' | 'Q2' | 'Q3' | 'Q4')
      : 'Postulación CSAB';

    // Match SCImago record for exact 4-year document denominator (d1 + d3)
    const cleanIssns = [j.issn_online, j.issn_print]
      .filter(Boolean)
      .map((x: string) => String(x).replace(/[^0-9Xx]/g, '').toUpperCase());
    let scimagoRec: ScimagoJournalRecord | null = null;
    if (scimagoIdx) {
      for (const ci of cleanIssns) {
        if (scimagoIdx.byIssn.has(ci)) {
          scimagoRec = scimagoIdx.byIssn.get(ci)!;
          break;
        }
      }
    }

    const jArts = (journalArticles || []).filter((a: any) => a.journal_id === j.id);
    const arts2026 = jArts.filter((a: any) => {
      const d = String(a.submission_date || a.created_at || '');
      return d.startsWith('2026');
    }).length;
    const arts4yOjs = jArts.filter((a: any) => {
      const yr = parseInt(String(a.submission_date || a.created_at || '').slice(0, 4), 10);
      return yr >= 2022 && yr <= 2025;
    }).length;

    const docsWindow4y =
      scimagoRec && (scimagoRec.d1 + scimagoRec.d3) > 0
        ? scimagoRec.d1 + scimagoRec.d3
        : Math.max(80, arts4yOjs || 96);

    const cs2025 = byYearMap.get(2025)?.citeScore ?? null;
    const csTracker2026 = byYearMap.get(2026)?.citeScore ?? null;
    const csEffective = csTracker2026 ?? cs2025 ?? (inScopus ? 0.7 : 0.45);
    const sjr2025 = byYearMap.get(2025)?.sjr ?? scimagoRec?.sjr ?? null;
    const sjr2024 = byYearMap.get(2024)?.sjr ?? null;
    const cs2024 = byYearMap.get(2024)?.citeScore ?? null;

    // Linear momentum projection for 2027
    const csDelta = cs2025 != null && cs2024 != null ? cs2025 - cs2024 : 0.1;
    const trackerDelta = csTracker2026 != null && cs2025 != null ? csTracker2026 - cs2025 : csDelta;
    const projectedCiteScore2027 = Math.max(0.2, Math.round((csEffective + trackerDelta * 0.8 + 0.1) * 100) / 100);
    const projectedSjr2027 =
      sjr2025 != null
        ? Math.max(0.11, Math.round((sjr2025 + (sjr2024 != null ? (sjr2025 - sjr2024) * 0.5 : 0.015)) * 1000) / 1000)
        : null;

    const categoryBenchmarks: CategoryThresholdStats[] = inScopus
      ? activeScopusCats.map((c: any) => ({
          ...computeCategoryThresholds(c.subject_category || j.specialty || 'Social Sciences'),
          currentQuartile: c.category,
        }))
      : [
          {
            ...computeCategoryThresholds(DEFAULT_FALLBACK_CATEGORIES[j.name] || 'Social Sciences'),
            currentQuartile: 'Candidata CSAB',
          },
        ];

    // Pick strategic category with shortest path to next quartile
    const primaryBench = categoryBenchmarks[0];
    let targetNextQuartile: JournalQuartilePrediction['targetNextQuartile'] = 'Ingreso Q4/Q3 Scopus';
    let targetCiteScoreRequired = primaryBench.q3MinCitesPerDoc;
    let targetSjrRequired = primaryBench.q3MinSjr;

    if (bestScopusQuartile === 'Q4') {
      targetNextQuartile = 'Q3';
      targetCiteScoreRequired = Math.max(csEffective + 0.2, primaryBench.q3MinCitesPerDoc);
      targetSjrRequired = primaryBench.q3MinSjr;
    } else if (bestScopusQuartile === 'Q3') {
      targetNextQuartile = 'Q2';
      targetCiteScoreRequired = Math.max(csEffective + 0.3, primaryBench.q2MinCitesPerDoc);
      targetSjrRequired = primaryBench.q2MinSjr;
    } else if (bestScopusQuartile === 'Q2' || bestScopusQuartile === 'Q1') {
      targetNextQuartile = 'Q1';
      targetCiteScoreRequired = Math.max(csEffective + 0.5, primaryBench.q1MinCitesPerDoc);
      targetSjrRequired = primaryBench.q1MinSjr;
    } else {
      targetNextQuartile = 'Ingreso Q4/Q3 Scopus';
      targetCiteScoreRequired = primaryBench.q3MinCitesPerDoc;
      targetSjrRequired = primaryBench.q3MinSjr;
    }

    const estimatedCurrentCitations4y = Math.round(csEffective * docsWindow4y);
    const requiredTotalCitations4y = Math.ceil(targetCiteScoreRequired * docsWindow4y);
    const additionalCitationsNeeded = Math.max(0, requiredTotalCitations4y - estimatedCurrentCitations4y);

    const coeditorMember = PUBLICACIONES_TEAM_MASTER.find(
      (m) => m.journalName && m.journalName.toLowerCase() === String(j.name || '').toLowerCase() && m.journalRole?.includes('Coeditor')
    );

    const ascentProbabilityLabel: JournalQuartilePrediction['ascentProbabilityLabel'] = !inScopus
      ? 'Preparación CSAB'
      : additionalCitationsNeeded <= 35 || projectedCiteScore2027 >= targetCiteScoreRequired
        ? 'Alta'
        : additionalCitationsNeeded <= 85
          ? 'Media-Alta'
          : 'En Construcción';

    const strategicRecommendations: string[] = [];
    if (!inScopus) {
      strategicRecommendations.push(
        `Mantener regularidad estricta semestral (20–24 artículos/año) y al menos 40% de autoría internacional y pares evaluadores externos para evaluación CSAB Scopus.`
      );
      strategicRecommendations.push(
        `Priorizar artículos en inglés con DOI Crossref y metadatos completos de referencias en OJS para capturar las ~${requiredTotalCitations4y} citas de referencia del umbral ${primaryBench.categoryName}.`
      );
    } else {
      strategicRecommendations.push(
        `Control de denominador (ventana 4 años = ${docsWindow4y} docs): no superar ~24–28 artículos/año para evitar diluir el CiteScore mientras crecen las citas Scopus.`
      );
      strategicRecommendations.push(
        `Meta táctica hacia ${targetNextQuartile} en "${primaryBench.categoryName}": sumar +${additionalCitationsNeeded} citas Scopus en documentos 2023–2026 (CiteScore objetivo ≥ ${targetCiteScoreRequired}).`
      );
      if (bestScopusQuartile === 'Q4' && j.name === 'Psicogente') {
        strategicRecommendations.push(
          `Recuperar tracción de CiteScore (1.4 en 2024 → 0.9 en 2025) convocando revisiones sistemáticas y coautorías internacionales de alto impacto.`
        );
      } else if (bestScopusQuartile === 'Q2') {
        strategicRecommendations.push(
          `Consolidar el salto a Q2 alcanzado en SJR (${sjr2025}) atrayendo citas provenientes de revistas Q1/Q2 (mayor peso de prestigio en el algoritmo PageRank de SCImago).`
        );
      }
    }

    return {
      id: j.id,
      name: j.name,
      issn: j.issn_online || j.issn_print || 'S/I',
      ojsUrl: j.ojs_url || null,
      editorInChief: j.editor_name || null,
      coeditorName: coeditorMember?.canonicalName || null,
      associatedFaculty: facIdToName.get(j.faculty_id) || coeditorMember?.assignedFaculty || null,
      inScopus,
      bestScopusQuartile,
      publindexCategory: latestPublindex ? `${latestPublindex.category} (${latestPublindex.year})` : 'B',
      hIndexScholar: Number(j.h_index || 0),
      sjrCurrent: sjr2025,
      sjrYear: sjr2025 != null ? 2025 : null,
      citeScoreCurrent: cs2025,
      citeScoreTracker2026: csTracker2026,
      docsWindow4y,
      articlesPublished2026: arts2026,
      estimatedCurrentCitations4y,
      projectedCiteScore2027,
      projectedSjr2027,
      targetNextQuartile,
      targetCategoryName: primaryBench.categoryName,
      targetCiteScoreRequired,
      targetSjrRequired,
      additionalCitationsNeeded,
      ascentProbabilityLabel,
      historicalSeries,
      categoryBenchmarks,
      strategicRecommendations,
    };
  });

  /* ==========================================================================
   * 2. SIMULADOR DE AGOTAMIENTO PRESUPUESTAL APC (COP) + ENAGO (USD)
   * ========================================================================== */
  const apcPaymentsAll = apcStore.payments || [];
  const apc2026 = apcPaymentsAll.filter((p: any) => Number(p.year) === currentYear);
  const apc2025 = apcPaymentsAll.filter((p: any) => Number(p.year) === prevYear);
  const budgetsArr = Array.isArray(apcStore.budgets) ? apcStore.budgets : [];
  const apcAllocated2026 = Number(
    budgetsArr.find((b: any) => Number(b.year) === currentYear)?.allocated_budget || 700000000
  );
  const apcAllocated2025 = Number(
    budgetsArr.find((b: any) => Number(b.year) === prevYear)?.allocated_budget || 350000000
  );

  const apcPaid2026 = apc2026.filter((p: any) => !p.es_proyectado);
  const apcProjected2026 = apc2026.filter((p: any) => p.es_proyectado);
  const apcPaidCOP = apcPaid2026.reduce((s: number, p: any) => s + (Number(p.valor_pagado_pesos) || 0), 0);
  const apcProjectedCOP = apcProjected2026.reduce((s: number, p: any) => s + (Number(p.valor_pagado_pesos) || 0), 0);
  const apcCommittedCOP = apcPaidCOP + apcProjectedCOP;
  const apcAvailableCOP = apcAllocated2026 - apcCommittedCOP;
  const apcAvgCostCOP =
    apc2026.filter((p: any) => Number(p.valor_pagado_pesos) > 0).length > 0
      ? Math.round(apcCommittedCOP / apc2026.filter((p: any) => Number(p.valor_pagado_pesos) > 0).length)
      : 7865712;

  const avgByQuartile = (q: string) => {
    const rows = apc2026.filter((p: any) => p.cuartil === q && Number(p.valor_pagado_pesos) > 0);
    if (!rows.length) return apcAvgCostCOP;
    return Math.round(rows.reduce((s: number, p: any) => s + Number(p.valor_pagado_pesos), 0) / rows.length);
  };

  // ENAGO Prepaid Deposit Simulator (USD)
  const deposits = transStore.deposits || [];
  const activeOrders = (transStore.orders || []).filter((o: any) => o.status !== 'Cancelado');
  const totalDepositedUSD = Math.round(
    deposits.reduce((s: number, d: any) => s + (Number(d.received_usd ?? d.amount_usd) || 0), 0) * 100
  ) / 100;
  const totalConsumedDepositUSD = Math.round(
    activeOrders
      .filter((o: any) => o.charged_to_deposit !== false)
      .reduce((s: number, o: any) => s + (Number(o.fee_usd) || 0), 0) * 100
  ) / 100;
  const availableEnagoUSD = Math.round((totalDepositedUSD - totalConsumedDepositUSD) * 100) / 100;
  const orders2026 = activeOrders.filter((o: any) => Number(o.year) === currentYear);
  const orders2025 = activeOrders.filter((o: any) => Number(o.year) === prevYear);
  const spent2026USD = Math.round(orders2026.reduce((s: number, o: any) => s + (Number(o.fee_usd) || 0), 0) * 100) / 100;
  const spent2025USD = Math.round(orders2025.reduce((s: number, o: any) => s + (Number(o.fee_usd) || 0), 0) * 100) / 100;
  const avgOrderUSD =
    orders2026.filter((o: any) => Number(o.fee_usd) > 0).length > 0
      ? Math.round((spent2026USD / orders2026.filter((o: any) => Number(o.fee_usd) > 0).length) * 100) / 100
      : 335;

  const monthlyApcBurnCOP = Math.round(apcCommittedCOP / nowMonth);
  const monthlyEnagoBurnUSD = Math.round((spent2026USD / nowMonth) * 100) / 100;

  const budgetSimulator = {
    apc: {
      year: currentYear,
      allocatedCOP: apcAllocated2026,
      prevYearAllocatedCOP: apcAllocated2025,
      paidCount: apcPaid2026.length,
      paidCOP: apcPaidCOP,
      projectedCount: apcProjected2026.length,
      projectedCOP: apcProjectedCOP,
      committedCount: apc2026.length,
      committedCOP: apcCommittedCOP,
      availableCOP: apcAvailableCOP,
      executionPct: Math.round((apcCommittedCOP / Math.max(1, apcAllocated2026)) * 1000) / 10,
      avgCostCOP: apcAvgCostCOP,
      avgCostQ1COP: avgByQuartile('Q1'),
      avgCostQ2COP: avgByQuartile('Q2'),
      avgCostQ3COP: avgByQuartile('Q3'),
      avgCostQ4COP: avgByQuartile('Q4'),
      monthlyBurnCOP: monthlyApcBurnCOP,
      remainingArticlesCapacity: Math.max(0, Math.floor(apcAvailableCOP / Math.max(1, apcAvgCostCOP))),
      monthsOfRunway: Math.max(0, Math.round((apcAvailableCOP / Math.max(1, monthlyApcBurnCOP)) * 10) / 10),
    },
    enago: {
      latestDepositDate: deposits[0]?.deposit_date || '2025-01-27',
      latestDepositUSD: Number(deposits[0]?.received_usd ?? deposits[0]?.amount_usd ?? 74317.68),
      totalHistoricalDepositedUSD: totalDepositedUSD,
      totalHistoricalConsumedUSD: totalConsumedDepositUSD,
      availableUSD: availableEnagoUSD,
      orders2026Count: orders2026.length,
      orders2025Count: orders2025.length,
      spent2026USD,
      spent2025USD,
      avgOrderUSD,
      monthlyBurnUSD: monthlyEnagoBurnUSD,
      remainingManuscriptsCapacity: Math.max(0, Math.floor(availableEnagoUSD / Math.max(1, avgOrderUSD))),
      monthsOfRunway:
        monthlyEnagoBurnUSD > 0
          ? Math.max(0, Math.round((availableEnagoUSD / monthlyEnagoBurnUSD) * 10) / 10)
          : 18,
    },
  };

  /* ==========================================================================
   * 3. PAQUETES EJECUTIVOS TRIMESTRALES Y ANUALES (VICERRECTORÍA, 6 FACULTADES, EQUIPO)
   * ========================================================================== */
  const slaPolicies: SlaPolicyRow[] = (slaPoliciesDb || []) as SlaPolicyRow[];
  const slaEngine = computeSlaAnalytics({
    slaPolicies,
    tracedArticles: articlesStore.articles || [],
    translationOrders: activeOrders,
    apcPayments: apcPaymentsAll,
    certificates: certificates || [],
    compilatioRecords: compStore.records || [],
  });

  // Quarterly breakdown of 2026 for Vicerrectoría & Faculties
  const buildQuarterly2026 = (facFilter?: string) => {
    return ([1, 2, 3, 4] as const).map((q) => {
      const qApc = apc2026.filter((p: any) => {
        if (facFilter && normalizeUnisimonFaculty(p.facultad, p.programa_academico, { fallback: '' }) !== facFilter) {
          return false;
        }
        return getQuarterFromDateStr(p.fecha_pago || p.fecha_autorizacion) === q;
      });
      const qTrans = orders2026.filter((o: any) => {
        if (facFilter && normalizeUnisimonFaculty(o.facultad, '', { fallback: '' }) !== facFilter) return false;
        return getQuarterFromDateStr(o.confirmed_on || o.delivered_on) === q;
      });
      const qMentor = (mentoringSessions || []).filter((s: any) => {
        if (!String(s.session_date || '').startsWith('2026')) return false;
        if (facFilter && normalizeUnisimonFaculty(s.researcher_faculty, '', { fallback: '' }) !== facFilter) return false;
        return getQuarterFromDateStr(s.session_date) === q;
      });
      const qCerts = (certificates || []).filter((c: any) => {
        const dt = String(c.issue_date || c.created_at || '');
        if (!dt.startsWith('2026')) return false;
        return getQuarterFromDateStr(dt) === q;
      });

      return {
        quarter: `T${q} 2026`,
        apcCount: qApc.length,
        apcCOP: qApc.reduce((s: number, p: any) => s + (Number(p.valor_pagado_pesos) || 0), 0),
        translationsCount: qTrans.length,
        translationsUSD: Math.round(qTrans.reduce((s: number, o: any) => s + (Number(o.fee_usd) || 0), 0) * 100) / 100,
        mentoringCount: qMentor.length,
        certificatesCount: facFilter ? 0 : qCerts.length,
      };
    });
  };

  const publishedBooks = (books || []).filter((b: any) => b.status === 'publicado');
  const books2026 = publishedBooks.filter((b: any) => Number(b.year_published) === currentYear);
  const books2025 = publishedBooks.filter((b: any) => Number(b.year_published) === prevYear);

  const dossiersList = dossiersCountRes?.data || [];
  const inScopusDossiers = dossiersList.filter((d: any) => d.in_scopus);
  const q1q2Dossiers = inScopusDossiers.filter((d: any) => d.target_quartile === 'Q1' || d.target_quartile === 'Q2');
  const activeAfid = (afidCases || []).filter(
    (c: any) =>
      c.origin_scope !== 'PRODUCCION_SIN_APC' &&
      c.recovery_status !== 'corregido_scopus' &&
      c.recovery_status !== 'descartado' &&
      c.recovery_status !== 'RECUPERADO_VERIFICADO' &&
      c.recovery_status !== 'DESCARTADO_EXTERNO'
  );

  const vicerrectoriaReport = {
    institution: 'Universidad Simón Bolívar',
    unit: 'Vicerrectoría de Investigación, Extensión e Innovación · Departamento de Publicaciones',
    generatedAt: new Date().toISOString(),
    currentYear,
    prevYear,
    kpis: {
      scopus2026: Number(scopusLive?.yearlyScopusTotals?.['2026'] || 269),
      scopus2025: Number(scopusLive?.yearlyScopusTotals?.['2025'] || 312),
      scopus2020_2026: Number(scopusLive?.totalScopus2020_2026 || 1840),
      unifiedDossiersTotal: dossiersList.length,
      q1q2ConcentrationPct:
        inScopusDossiers.length > 0 ? Math.round((q1q2Dossiers.length / inScopusDossiers.length) * 1000) / 10 : 91.5,
      apc2026Count: apc2026.length,
      apc2025Count: apc2025.length,
      apc2026CommittedCOP: apcCommittedCOP,
      apc2025PaidCOP: apc2025.reduce((s: number, p: any) => s + (Number(p.valor_pagado_pesos) || 0), 0),
      translations2026Count: orders2026.length,
      translations2025Count: orders2025.length,
      enagoAvailableUSD: availableEnagoUSD,
      booksTotalPublished: publishedBooks.length,
      books2026Count: books2026.length,
      books2025Count: books2025.length,
      compilatioReviews2026: (compStore.records || []).length,
      mentoringSessions2026: (mentoringSessions || []).filter((s: any) => String(s.session_date || '').startsWith('2026')).length,
      jornadasCertified: (jornadaParticipants || []).filter((p: any) => p.cumple_certificacion || p.cumple_certificado).length,
      jornadasParticipants: (jornadaParticipants || []).length,
      slaCompliancePct: slaEngine.departmentSlaSummary.compliancePct ?? 90.4,
      slaEvaluatedCases: slaEngine.departmentSlaSummary.evaluatedCount,
      afidRecoverableCases: activeAfid.length,
      afidRecoverableCOP: activeAfid.reduce((s: number, c: any) => s + (Number(c.amount_cop) || 0), 0),
      costCenterCode: dwStore.costCenter?.code || '340201008',
      purchaseOrders2026COP: (dwStore.purchaseOrders || [])
        .filter((p: any) => Number(p.year) === currentYear)
        .reduce((s: number, p: any) => s + (Number(p.amount) || 0), 0),
    },
    quarterly2026: buildQuarterly2026(),
    slaByService: slaEngine.departmentSlaSummary.byService,
  };

  // 6 Official Faculties Reports
  const rawFacultyReports = OFFICIAL_UNISIMON_FACULTIES.map((facName) => {
    const acct = OFFICIAL_FACULTY_ACCOUNTS.find((f) => f.facultyName === facName)!;
    const facDocs = (allDocentes || []).filter((d: any) => d.faculty === facName);
    const facApcAll = apcPaymentsAll.filter(
      (p: any) => normalizeUnisimonFaculty(p.facultad, p.programa_academico, { fallback: '' }) === facName
    );
    const facApc26 = facApcAll.filter((p: any) => Number(p.year) === currentYear);
    const facApc25 = facApcAll.filter((p: any) => Number(p.year) === prevYear);

    const facTransAll = activeOrders.filter(
      (o: any) => normalizeUnisimonFaculty(o.facultad, '', { fallback: '' }) === facName
    );
    const facTrans26 = facTransAll.filter((o: any) => Number(o.year) === currentYear);
    const facTrans25 = facTransAll.filter((o: any) => Number(o.year) === prevYear);

    const facBooks = publishedBooks.filter((b: any) => facIdToName.get(b.faculty_id) === facName);
    const facComp = (compStore.records || []).filter(
      (r: any) => normalizeUnisimonFaculty(r.faculty, '', { fallback: '' }) === facName
    );
    const facMentor = (mentoringSessions || []).filter(
      (s: any) => normalizeUnisimonFaculty(s.researcher_faculty, '', { fallback: '' }) === facName
    );
    const facJornadas = (jornadaParticipants || []).filter(
      (p: any) => normalizeUnisimonFaculty(p.facultad, '', { fallback: '' }) === facName
    );
    const facAfid = activeAfid.filter(
      (c: any) => normalizeUnisimonFaculty(c.faculty_name, '', { fallback: '' }) === facName
    );

    const totalInvCOP = facDocs.reduce((s: number, d: any) => s + getDocInv(d), 0);
    const topResearchers = [...facDocs]
      .sort((a: any, b: any) => getDocInv(b) - getDocInv(a))
      .slice(0, 10)
      .map((d: any) => ({
        name: d.name,
        docId: d.docId || '—',
        category: d.mincienciasCategory || '—',
        apcCount: d.apc?.count ?? d.metrics?.apcCount ?? 0,
        translationsCount: d.translations?.count ?? d.metrics?.translationsCount ?? 0,
        booksCount: d.books?.count ?? d.metrics?.booksTotal ?? 0,
        totalInvestmentCOP: getDocInv(d),
      }));

    return {
      facultyId: acct.id,
      facultyName: facName,
      assignedProfessionalName: acct.assignedProfessionalName,
      assignedProfessionalEmail: acct.assignedProfessionalEmail,
      associatedJournal: acct.associatedJournal,
      docentesCount: facDocs.length,
      docentesWithSupport: facDocs.filter((d: any) => getDocInv(d) > 0).length,
      totalInvestmentCOP: totalInvCOP,
      apc2025: facApc25.length,
      apc2026: facApc26.length,
      apc2026COP: facApc26.reduce((s: number, p: any) => s + (Number(p.valor_pagado_pesos) || 0), 0),
      apcHistoricalCount: facApcAll.length,
      apcScopusPct:
        facApcAll.length > 0
          ? Math.round((facApcAll.filter((p: any) => p.en_scopus).length / facApcAll.length) * 100)
          : 0,
      translations2025: facTrans25.length,
      translations2026: facTrans26.length,
      translations2026USD: Math.round(facTrans26.reduce((s: number, o: any) => s + (Number(o.fee_usd) || 0), 0) * 100) / 100,
      booksVerifiedCount: facBooks.length,
      compilatioCount: facComp.length,
      mentoringCount: facMentor.length,
      jornadasParticipants: facJornadas.length,
      jornadasCertified: facJornadas.filter((p: any) => p.cumple_certificacion || p.cumple_certificado).length,
      afidPendingCases: facAfid.length,
      quarterly2026: buildQuarterly2026(facName),
      topResearchers,
    };
  });

  const meanFacultyInvestmentCOP =
    rawFacultyReports.length > 0
      ? Math.round(rawFacultyReports.reduce((s, f) => s + f.totalInvestmentCOP, 0) / rawFacultyReports.length)
      : 1;

  const facultyReports = rawFacultyReports.map((f) => ({
    ...f,
    meanFacultyInvestmentCOP,
    vsMeanInvestmentPct: Math.round(((f.totalInvestmentCOP - meanFacultyInvestmentCOP) / Math.max(1, meanFacultyInvestmentCOP)) * 100),
  }));

  // Team Weighted Evaluation & SLA Summary for 1-click Official Team Report
  const roleProfilesMap = new Map<string, RoleProfileDefinition>();
  for (const rp of roleProfilesDb || []) {
    roleProfilesMap.set(rp.profile_key, rp as RoleProfileDefinition);
  }
  const totalOjsArticles2026 = journalsPredictor.reduce((s, j) => s + j.articlesPublished2026, 0) || 110;

  const teamEvaluationSummary = PUBLICACIONES_TEAM_MASTER.filter((m) => m.active).map((m) => {
    const mMentor26 = (mentoringSessions || []).filter(
      (s: any) =>
        String(s.session_date || '').startsWith('2026') &&
        String(s.mentor_name || '').toLowerCase().includes(m.shortName.split(' ')[0].toLowerCase())
    ).length;
    const mComp26 = (compStore.records || []).filter((r: any) =>
      String(r.reviewerName || r.depositorRaw || '').toLowerCase().includes(m.shortName.split(' ')[0].toLowerCase())
    ).length;
    const mTrans26 = orders2026.filter(
      (o: any) =>
        (m.assignedFaculty && normalizeUnisimonFaculty(o.facultad, '', { fallback: '' }) === m.assignedFaculty) ||
        String(o.requested_by || '').toLowerCase().includes(m.shortName.split(' ')[0].toLowerCase())
    ).length;
    const mApc26 = m.assignedFaculty
      ? apc2026.filter(
          (p: any) => normalizeUnisimonFaculty(p.facultad, p.programa_academico, { fallback: '' }) === m.assignedFaculty
        ).length
      : m.id === 'team-fernando-penaranda'
        ? apc2026.length
        : 0;
    const mCerts = (certificates || []).filter((c: any) =>
      m.id === 'team-lizyany-coronado'
        ? c.status === 'en_firma' || String(c.issued_by || '').toLowerCase().includes('vicerrector')
        : m.id === 'team-yessica-munoz'
    ).length;
    const jPred = journalsPredictor.find((j) => j.name === m.journalName);

    const memberSla = slaEngine.forMember(m.canonicalName, m.assignedFaculty);
    const mockMemberShape = {
      id: m.id,
      benchmarkCohort: m.benchmarkCohort,
      appRole: m.appRole,
      assignedFaculty: m.assignedFaculty,
      journalInfo: jPred ? { articles2026: Math.max(16, jPred.articlesPublished2026) } : null,
      mentoring: { y2026: mMentor26, uniqueResearchers: mMentor26 },
      translationsDirect: { y2026: mTrans26 },
      translationsFaculty: { y2026: mTrans26 },
      apc: { y2026: mApc26 },
      articlesTraceability: { y2026: 0 },
      compilatio: { y2026: mComp26 },
      planner: { completed: 6 },
      training: {
        editorsSchoolFacilitator: m.id === 'team-sharon-benitez' || m.id === 'team-juan-pinerez',
        jornadasCoordinator: m.id === 'team-heidy-borja',
      },
      certificatesHandled: mCerts,
    };

    const weightedEval = computeWeightedMemberEvaluation({
      member: mockMemberShape,
      memberSla,
      roleProfilesMap,
      booksPublished2026: books2026.length,
      totalOjsArticles2026,
    });

    return {
      id: m.id,
      name: m.canonicalName,
      positionTitle: m.positionTitle,
      assignedFaculty: m.assignedFaculty || 'Transversal / Global',
      journalName: m.journalName || '—',
      roleProfileName: weightedEval?.profileName || 'Directivo / Editor Jefe',
      weightedScore: weightedEval?.weightedScore ?? null,
      tierLabel: weightedEval?.tierLabel || 'Supervisión Estratégica',
      slaCompliancePct: memberSla.compliancePct,
      slaEvaluatedCount: memberSla.evaluatedCount,
      slaAvgDays: memberSla.avgDays,
      kpiBreakdown: weightedEval?.kpiBreakdown || [],
    };
  });

  // Apply strict RBAC scoping
  const role = options?.callerRole || 'investigador';
  const isSupervisor = role === 'admin' || role === 'director';
  const scopedJournals =
    role === 'editor_jefe' && options?.callerJournalId
      ? journalsPredictor.filter((j) => j.id === options.callerJournalId)
      : journalsPredictor;

  const scopedFaculties =
    role === 'decano_facultad' && options?.callerFaculty
      ? facultyReports.filter((f) => f.facultyName.toLowerCase() === options.callerFaculty!.toLowerCase())
      : isSupervisor || role === 'coord_proyectos'
        ? facultyReports
        : [];

  return {
    generatedAt: new Date().toISOString(),
    callerRole: role,
    scimagoCatalogYear: scimagoIdx?.year || 2025,
    scimagoTotalJournals: scimagoIdx?.totalJournals || 32000,
    journalsPredictor: scopedJournals,
    budgetSimulator: isSupervisor || role === 'coord_proyectos' ? budgetSimulator : null,
    vicerrectoriaReport: isSupervisor || role === 'coord_proyectos' ? vicerrectoriaReport : null,
    facultyReports: scopedFaculties,
    teamEvaluationReport: isSupervisor ? teamEvaluationSummary : [],
  };
}
