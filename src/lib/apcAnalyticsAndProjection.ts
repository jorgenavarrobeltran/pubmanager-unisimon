import {
  OFFICIAL_UNISIMON_FACULTIES,
  normalizeUnisimonFaculty,
} from '@/lib/unisimonFaculties';

/* ─── Input & Domain Types ───────────────────────────────────────────────── */

export interface ApcAnalyticsPaymentInput {
  id: string;
  year: number;
  cuartil?: string | null;
  valor_pagado_pesos?: number | null;
  valor_retenido_pesos?: number | null;
  moneda?: string | null;
  monto_divisa?: number | null;
  monto_usd_equivalente?: number | null;
  trm_aplicada?: number | null;
  tasa_divisa_usd?: number | null;
  es_proyectado?: boolean;
  estado_final?: string | null;
  en_scopus?: boolean;
  en_scopus_afid_unisimon?: boolean;
  estado_publicacion?: string | null;
  scopus_cited_by?: number | null;
  investigador?: string | null;
  investigador_principal?: string | null;
  cedula?: string | null;
  facultad?: string | null;
  programa_academico?: string | null;
  autor_correspondencia?: string | null;
}

export interface ApcBudgetRecordInput {
  year: number;
  allocated_budget: number;
  notes?: string | null;
  updated_by?: string | null;
  updated_at?: string | null;
}

export type ApcProjectionScenarioKey =
  | 'conservador'
  | 'base'
  | 'expansion'
  | 'personalizado';

export interface SavedApc2027ScenarioConfig {
  kind: 'APC_PROJECTION_2027_V1';
  scenarioKey: ApcProjectionScenarioKey;
  q1Target: number;
  q2Target: number;
  q3Target: number;
  projectedTrm: number;
  editorialInflationPct: number;
  targetBudget2027COP: number;
  savedBy?: string | null;
  savedAt?: string | null;
}

export interface ApcAnnualPeriodMetrics {
  year: number;
  periodKey: string;
  label: string;
  shortLabel: string;
  isProjectedPeriod: boolean;
  allocatedBudgetCOP: number;
  executionPct: number;
  totalArticles: number;
  q1Count: number;
  q2Count: number;
  q3Count: number;
  q4Count: number;
  scCount: number;
  q4AndScCount: number;
  q1Pct: number;
  q2Pct: number;
  q3Pct: number;
  q4Pct: number;
  scPct: number;
  q4AndScPct: number;
  highImpactCount: number;
  highImpactPct: number;
  q1COP: number;
  q2COP: number;
  q3COP: number;
  q4COP: number;
  scCOP: number;
  q4AndScCOP: number;
  q1MillionsCOP: number;
  q2MillionsCOP: number;
  q3MillionsCOP: number;
  q4AndScMillionsCOP: number;
  q1AvgCOP: number;
  q2AvgCOP: number;
  q3AvgCOP: number;
  q4AvgCOP: number;
  q1AvgUSD: number;
  q2AvgUSD: number;
  q3AvgUSD: number;
  totalCOP: number;
  paidFirmCOP: number;
  projectedPendingCOP: number;
  totalMillionsCOP: number;
  totalUSD: number;
  avgCostCOP: number;
  avgCostUSD: number;
  effectiveTrmCOP: number;
  inScopusCount: number;
  inScopusPct: number;
  inScopusUsbAfidCount: number;
  inScopusUsbAfidPct: number;
  totalCitations: number;
  uniqueResearchers: number;
  correspondenciaCount: number;
  correspondenciaPct: number;
  scopusInstitutionalTotal: number;
  scopusSubsidySharePct: number;
}

export interface ApcProjectionScenarioPreset {
  key: Exclude<ApcProjectionScenarioKey, 'personalizado'>;
  label: string;
  shortTag: string;
  rationale: string;
  q1Target: number;
  q2Target: number;
  q3Target: number;
  totalArticles: number;
  highImpactPct: number;
}

export interface ApcFacultyProjection2027Row {
  facultad: string;
  facultadShort: string;
  historical2024_2026: number;
  historical2026: number;
  sharePct: number;
  projectedTotal: number;
  projectedQ1: number;
  projectedQ2: number;
  projectedQ3: number;
  projectedHighImpactPct: number;
  projectedCOP: number;
  projectedUSD: number;
}

export interface Apc2027ProjectionEvaluation {
  q1Target: number;
  q2Target: number;
  q3Target: number;
  q4Target: number;
  totalProjected: number;
  q1Pct: number;
  q2Pct: number;
  q3Pct: number;
  highImpactCount: number;
  highImpactPct: number;
  vs2026ArticlesDelta: number;
  vs2026ArticlesDeltaPct: number;
  vs2026Q1Delta: number;
  vs2026Q2Delta: number;
  vs2026Q3Delta: number;
  projectedTrm: number;
  editorialInflationPct: number;
  baseTariffUSD: { Q1: number; Q2: number; Q3: number };
  projectedUnitUSD: { Q1: number; Q2: number; Q3: number };
  projectedUnitCOP: { Q1: number; Q2: number; Q3: number };
  q1TotalCOP: number;
  q2TotalCOP: number;
  q3TotalCOP: number;
  q1TotalUSD: number;
  q2TotalUSD: number;
  q3TotalUSD: number;
  projectedTotalCOP: number;
  projectedTotalUSD: number;
  weightedAvgArticleCOP: number;
  weightedAvgArticleUSD: number;
  vs2026TotalCOPDelta: number;
  vs2026TotalCOPDeltaPct: number;
  targetBudget2027COP: number;
  budgetExecutionPct: number;
  budgetVarianceCOP: number;
  financeableArticlesWithBudget: number;
  articlesCapacityDelta: number;
  syntheticPeriodMetrics: ApcAnnualPeriodMetrics;
  facultyRows: ApcFacultyProjection2027Row[];
}

export type ComparisonMetricCategory =
  | 'Volumen y Calidad SCImago'
  | 'Ejecución Financiera y TRM'
  | 'Retorno Scopus y Liderazgo';

export type ComparisonDeltaTone =
  | 'positive'
  | 'negative'
  | 'neutral'
  | 'info';

export interface MultiYearComparisonMatrixRow {
  id: string;
  category: ComparisonMetricCategory;
  metricLabel: string;
  metricHint?: string;
  valuesByPeriod: Record<
    string,
    {
      formatted: string;
      secondary?: string;
      rawValue: number;
      isProjected: boolean;
    }
  >;
  deltaFormatted: string;
  deltaSecondary?: string;
  deltaRaw: number;
  deltaTone: ComparisonDeltaTone;
}

/* ─── Constants & Helpers ────────────────────────────────────────────────── */

export const PROJECTION_YEAR_2027 = 2027;
export const LAST_HISTORICAL_APC_YEAR = 2026;

const FX_CROSS_USD: Record<string, number> = {
  USD: 1,
  CHF: 1.20119,
  EUR: 1.095273,
  GBP: 1.310054,
};

const HISTORICAL_ANNUAL_TRM_FALLBACK: Record<number, number> = {
  2019: 3281,
  2020: 3693,
  2021: 3743,
  2022: 4255,
  2023: 4325,
  2024: 4074,
  2025: 4019,
  2026: 3515,
};

const FACULTY_SHORT_LABELS: Record<string, string> = {
  'Ciencias de la Salud': 'Cs. Salud',
  'Ciencias Jurídicas y Sociales': 'Cs. Jurídicas',
  'Ciencias Básicas y Biomédicas': 'Cs. Básicas',
  'Administración y Negocios': 'Admin. y Neg.',
  Ingenierías: 'Ingenierías',
  'Ciencias Sociales y Humanas': 'Cs. Sociales',
};

export function isExcludedApcRecordStatus(status?: string | null): boolean {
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

export function normalizeApcQuartileBucket(
  rawQuartile?: string | null,
): 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C' {
  const q = (rawQuartile || '').toUpperCase().trim();
  if (q === 'Q1' || q === 'Q2' || q === 'Q3' || q === 'Q4') return q;
  return 'S/C';
}

export function resolvePaymentUsdEquivalent(
  p: ApcAnalyticsPaymentInput,
): number {
  const directUsd = Number(p.monto_usd_equivalente) || 0;
  if (directUsd > 0) return directUsd;

  const curr = (p.moneda || 'USD').toUpperCase().trim();
  const rawFx = Number(p.monto_divisa) || 0;
  if (rawFx > 0 && curr !== 'COP') {
    const cross = FX_CROSS_USD[curr] ?? (Number(p.tasa_divisa_usd) || 1);
    return rawFx * cross;
  }

  const cop = Number(p.valor_pagado_pesos) || 0;
  if (cop <= 0) return 0;

  const trm =
    Number(p.trm_aplicada) ||
    HISTORICAL_ANNUAL_TRM_FALLBACK[p.year] ||
    3850;
  return trm > 0 ? cop / trm : 0;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function normalizeSimpleResearcherKey(p: ApcAnalyticsPaymentInput): string {
  const raw = (p.investigador_principal || p.investigador || '').trim();
  if (p.cedula && p.cedula.trim()) {
    const digits = p.cedula.replace(/\D/g, '');
    if (digits.length >= 5) return `cc:${digits}`;
  }
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\b(Y\s+EQUIPO|Y\s+OTROS)\b.*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Reparto entero exacto por Método de Restos Mayores (Hamilton) para que la suma
 * de partes redondeadas coincida exactamente con `targetTotal`.
 */
function apportionIntegersHamilton(
  weights: number[],
  targetTotal: number,
): number[] {
  const cleanTotal = Math.max(0, Math.round(targetTotal));
  if (weights.length === 0) return [];
  if (cleanTotal === 0) return weights.map(() => 0);

  const weightSum = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
  if (weightSum <= 0) {
    const even = Math.floor(cleanTotal / weights.length);
    const rem = cleanTotal - even * weights.length;
    return weights.map((_, idx) => even + (idx < rem ? 1 : 0));
  }

  const exactQuotas = weights.map((w) => (Math.max(0, w) / weightSum) * cleanTotal);
  const floors = exactQuotas.map((q) => Math.floor(q));
  let remainderToDistribute =
    cleanTotal - floors.reduce((acc, v) => acc + v, 0);

  const rankedIndices = exactQuotas
    .map((q, idx) => ({ idx, frac: q - floors[idx], weight: weights[idx] }))
    .sort((a, b) => b.frac - a.frac || b.weight - a.weight || a.idx - b.idx);

  for (let i = 0; i < rankedIndices.length && remainderToDistribute > 0; i++) {
    floors[rankedIndices[i].idx] += 1;
    remainderToDistribute -= 1;
  }

  return floors;
}

/* ─── Saved 2027 Official Scenario Persistence Helpers ───────────────────── */

export function parseSaved2027ScenarioFromBudgets(
  budgets: ApcBudgetRecordInput[],
): {
  config: SavedApc2027ScenarioConfig;
  updatedBy?: string | null;
  updatedAt?: string | null;
} | null {
  const row2027 = budgets.find((b) => Number(b.year) === PROJECTION_YEAR_2027);
  if (!row2027 || !row2027.notes) return null;
  try {
    const parsed = JSON.parse(row2027.notes) as Partial<SavedApc2027ScenarioConfig>;
    if (
      parsed &&
      parsed.kind === 'APC_PROJECTION_2027_V1' &&
      typeof parsed.q1Target === 'number' &&
      typeof parsed.q2Target === 'number' &&
      typeof parsed.q3Target === 'number'
    ) {
      return {
        config: {
          kind: 'APC_PROJECTION_2027_V1',
          scenarioKey: parsed.scenarioKey || 'personalizado',
          q1Target: Math.max(0, Math.round(parsed.q1Target)),
          q2Target: Math.max(0, Math.round(parsed.q2Target)),
          q3Target: Math.max(0, Math.round(parsed.q3Target)),
          projectedTrm:
            Number(parsed.projectedTrm) >= 2000 && Number(parsed.projectedTrm) <= 8000
              ? Number(parsed.projectedTrm)
              : 3708.5,
          editorialInflationPct:
            typeof parsed.editorialInflationPct === 'number'
              ? parsed.editorialInflationPct
              : 3,
          targetBudget2027COP:
            Number(row2027.allocated_budget) > 0
              ? Number(row2027.allocated_budget)
              : Number(parsed.targetBudget2027COP) || 800000000,
          savedBy: parsed.savedBy || row2027.updated_by || null,
          savedAt: parsed.savedAt || row2027.updated_at || null,
        },
        updatedBy: row2027.updated_by || parsed.savedBy || null,
        updatedAt: row2027.updated_at || parsed.savedAt || null,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function serialize2027ScenarioToBudgetRecord(
  config: Omit<SavedApc2027ScenarioConfig, 'kind'>,
): { year: number; allocated_budget: number; notes: string } {
  const payload: SavedApc2027ScenarioConfig = {
    kind: 'APC_PROJECTION_2027_V1',
    ...config,
    q1Target: Math.max(0, Math.round(config.q1Target)),
    q2Target: Math.max(0, Math.round(config.q2Target)),
    q3Target: Math.max(0, Math.round(config.q3Target)),
    targetBudget2027COP: Math.max(0, Math.round(config.targetBudget2027COP)),
  };
  return {
    year: PROJECTION_YEAR_2027,
    allocated_budget: payload.targetBudget2027COP,
    notes: JSON.stringify(payload),
  };
}

/* ─── 1. Single-Pass Annual Metrics Aggregation (2020–2026) ──────────────── */

export function computeHistoricalAnnualApcMetrics(options: {
  payments: ApcAnalyticsPaymentInput[];
  budgets: ApcBudgetRecordInput[];
  yearlyScopusTotals?: Record<string, number>;
  facultyFilter?: string;
}): ApcAnnualPeriodMetrics[] {
  const {
    payments,
    budgets,
    yearlyScopusTotals = {},
    facultyFilter = 'all',
  } = options;

  const budgetByYear = new Map<number, number>();
  for (const b of budgets) {
    const yr = Number(b.year);
    if (Number.isFinite(yr) && yr <= LAST_HISTORICAL_APC_YEAR) {
      budgetByYear.set(yr, Number(b.allocated_budget) || 0);
    }
  }

  interface MutableYearAccumulator {
    totalArticles: number;
    q1Count: number;
    q2Count: number;
    q3Count: number;
    q4Count: number;
    scCount: number;
    q1COP: number;
    q2COP: number;
    q3COP: number;
    q4COP: number;
    scCOP: number;
    q1PaidCount: number;
    q2PaidCount: number;
    q3PaidCount: number;
    q4PaidCount: number;
    q1USD: number;
    q2USD: number;
    q3USD: number;
    q1UsdCount: number;
    q2UsdCount: number;
    q3UsdCount: number;
    paidFirmCOP: number;
    projectedPendingCOP: number;
    paidWithCopCount: number;
    totalUSD: number;
    usdCount: number;
    inScopusCount: number;
    inScopusUsbAfidCount: number;
    totalCitations: number;
    correspondenciaCount: number;
    researchers: Set<string>;
  }

  const yearsSet = new Set<number>([2020, 2021, 2022, 2023, 2024, 2025, 2026]);
  for (const p of payments) {
    if (p.year && p.year >= 2020 && p.year <= LAST_HISTORICAL_APC_YEAR) {
      yearsSet.add(p.year);
    }
  }

  const sortedYears = Array.from(yearsSet).sort((a, b) => a - b);
  const accMap = new Map<number, MutableYearAccumulator>();
  for (const yr of sortedYears) {
    accMap.set(yr, {
      totalArticles: 0,
      q1Count: 0,
      q2Count: 0,
      q3Count: 0,
      q4Count: 0,
      scCount: 0,
      q1COP: 0,
      q2COP: 0,
      q3COP: 0,
      q4COP: 0,
      scCOP: 0,
      q1PaidCount: 0,
      q2PaidCount: 0,
      q3PaidCount: 0,
      q4PaidCount: 0,
      q1USD: 0,
      q2USD: 0,
      q3USD: 0,
      q1UsdCount: 0,
      q2UsdCount: 0,
      q3UsdCount: 0,
      paidFirmCOP: 0,
      projectedPendingCOP: 0,
      paidWithCopCount: 0,
      totalUSD: 0,
      usdCount: 0,
      inScopusCount: 0,
      inScopusUsbAfidCount: 0,
      totalCitations: 0,
      correspondenciaCount: 0,
      researchers: new Set<string>(),
    });
  }

  for (const p of payments) {
    if (isExcludedApcRecordStatus(p.estado_final)) continue;
    const acc = accMap.get(p.year);
    if (!acc) continue;

    if (facultyFilter && facultyFilter !== 'all') {
      const canonFac = normalizeUnisimonFaculty(
        p.facultad || '',
        p.programa_academico || '',
        { fallback: 'Sin Facultad Asignada' },
      );
      if (canonFac !== facultyFilter) continue;
    }

    const q = normalizeApcQuartileBucket(p.cuartil);
    const cop = Number(p.valor_pagado_pesos) || 0;
    const usd = resolvePaymentUsdEquivalent(p);

    acc.totalArticles += 1;
    if (p.es_proyectado) {
      acc.projectedPendingCOP += cop;
    } else {
      acc.paidFirmCOP += cop;
    }
    if (cop > 0) acc.paidWithCopCount += 1;
    if (usd > 0) {
      acc.totalUSD += usd;
      acc.usdCount += 1;
    }

    if (q === 'Q1') {
      acc.q1Count += 1;
      acc.q1COP += cop;
      if (cop > 0) acc.q1PaidCount += 1;
      if (usd > 0) {
        acc.q1USD += usd;
        acc.q1UsdCount += 1;
      }
    } else if (q === 'Q2') {
      acc.q2Count += 1;
      acc.q2COP += cop;
      if (cop > 0) acc.q2PaidCount += 1;
      if (usd > 0) {
        acc.q2USD += usd;
        acc.q2UsdCount += 1;
      }
    } else if (q === 'Q3') {
      acc.q3Count += 1;
      acc.q3COP += cop;
      if (cop > 0) acc.q3PaidCount += 1;
      if (usd > 0) {
        acc.q3USD += usd;
        acc.q3UsdCount += 1;
      }
    } else if (q === 'Q4') {
      acc.q4Count += 1;
      acc.q4COP += cop;
      if (cop > 0) acc.q4PaidCount += 1;
    } else {
      acc.scCount += 1;
      acc.scCOP += cop;
    }

    if (p.en_scopus) acc.inScopusCount += 1;
    if (
      p.en_scopus_afid_unisimon ||
      p.estado_publicacion === 'EN_SCOPUS_UNISIMON'
    ) {
      acc.inScopusUsbAfidCount += 1;
    }
    acc.totalCitations += Number(p.scopus_cited_by) || 0;
    if ((p.autor_correspondencia || '').toUpperCase().trim() === 'SI') {
      acc.correspondenciaCount += 1;
    }

    const resKey = normalizeSimpleResearcherKey(p);
    if (resKey) acc.researchers.add(resKey);
  }

  return sortedYears.map((yr) => {
    const acc = accMap.get(yr)!;
    const total = acc.totalArticles;
    const totalCOP = acc.paidFirmCOP + acc.projectedPendingCOP;
    const allocated = budgetByYear.get(yr) ?? 350000000;
    const highImpactCount = acc.q1Count + acc.q2Count;
    const q4AndScCount = acc.q4Count + acc.scCount;
    const q4AndScCOP = acc.q4COP + acc.scCOP;
    const scopusInst =
      facultyFilter === 'all' ? Number(yearlyScopusTotals[String(yr)]) || 0 : 0;

    return {
      year: yr,
      periodKey: String(yr),
      label: yr === LAST_HISTORICAL_APC_YEAR ? `${yr} · Vigente` : String(yr),
      shortLabel: String(yr),
      isProjectedPeriod: false,
      allocatedBudgetCOP: allocated,
      executionPct: allocated > 0 ? round1((totalCOP / allocated) * 100) : 0,
      totalArticles: total,
      q1Count: acc.q1Count,
      q2Count: acc.q2Count,
      q3Count: acc.q3Count,
      q4Count: acc.q4Count,
      scCount: acc.scCount,
      q4AndScCount,
      q1Pct: total > 0 ? round1((acc.q1Count / total) * 100) : 0,
      q2Pct: total > 0 ? round1((acc.q2Count / total) * 100) : 0,
      q3Pct: total > 0 ? round1((acc.q3Count / total) * 100) : 0,
      q4Pct: total > 0 ? round1((acc.q4Count / total) * 100) : 0,
      scPct: total > 0 ? round1((acc.scCount / total) * 100) : 0,
      q4AndScPct: total > 0 ? round1((q4AndScCount / total) * 100) : 0,
      highImpactCount,
      highImpactPct: total > 0 ? round1((highImpactCount / total) * 100) : 0,
      q1COP: Math.round(acc.q1COP),
      q2COP: Math.round(acc.q2COP),
      q3COP: Math.round(acc.q3COP),
      q4COP: Math.round(acc.q4COP),
      scCOP: Math.round(acc.scCOP),
      q4AndScCOP: Math.round(q4AndScCOP),
      q1MillionsCOP: round1(acc.q1COP / 1_000_000),
      q2MillionsCOP: round1(acc.q2COP / 1_000_000),
      q3MillionsCOP: round1(acc.q3COP / 1_000_000),
      q4AndScMillionsCOP: round1(q4AndScCOP / 1_000_000),
      q1AvgCOP:
        acc.q1PaidCount > 0 ? Math.round(acc.q1COP / acc.q1PaidCount) : 0,
      q2AvgCOP:
        acc.q2PaidCount > 0 ? Math.round(acc.q2COP / acc.q2PaidCount) : 0,
      q3AvgCOP:
        acc.q3PaidCount > 0 ? Math.round(acc.q3COP / acc.q3PaidCount) : 0,
      q4AvgCOP:
        acc.q4PaidCount > 0 ? Math.round(acc.q4COP / acc.q4PaidCount) : 0,
      q1AvgUSD:
        acc.q1UsdCount > 0 ? Math.round(acc.q1USD / acc.q1UsdCount) : 0,
      q2AvgUSD:
        acc.q2UsdCount > 0 ? Math.round(acc.q2USD / acc.q2UsdCount) : 0,
      q3AvgUSD:
        acc.q3UsdCount > 0 ? Math.round(acc.q3USD / acc.q3UsdCount) : 0,
      totalCOP: Math.round(totalCOP),
      paidFirmCOP: Math.round(acc.paidFirmCOP),
      projectedPendingCOP: Math.round(acc.projectedPendingCOP),
      totalMillionsCOP: round1(totalCOP / 1_000_000),
      totalUSD: Math.round(acc.totalUSD),
      avgCostCOP:
        acc.paidWithCopCount > 0
          ? Math.round(totalCOP / acc.paidWithCopCount)
          : 0,
      avgCostUSD:
        acc.usdCount > 0 ? Math.round(acc.totalUSD / acc.usdCount) : 0,
      effectiveTrmCOP:
        acc.totalUSD > 0
          ? Math.round(totalCOP / acc.totalUSD)
          : HISTORICAL_ANNUAL_TRM_FALLBACK[yr] || 3850,
      inScopusCount: acc.inScopusCount,
      inScopusPct: total > 0 ? round1((acc.inScopusCount / total) * 100) : 0,
      inScopusUsbAfidCount: acc.inScopusUsbAfidCount,
      inScopusUsbAfidPct:
        total > 0 ? round1((acc.inScopusUsbAfidCount / total) * 100) : 0,
      totalCitations: acc.totalCitations,
      uniqueResearchers: acc.researchers.size,
      correspondenciaCount: acc.correspondenciaCount,
      correspondenciaPct:
        total > 0 ? round1((acc.correspondenciaCount / total) * 100) : 0,
      scopusInstitutionalTotal: scopusInst,
      scopusSubsidySharePct:
        scopusInst > 0 ? round1((total / scopusInst) * 100) : 0,
    };
  });
}

/* ─── 2. Statistical Presets & 2027 Projection Engine ────────────────────── */

export function buildApc2027ScenarioPresets(
  historicalSeries: ApcAnnualPeriodMetrics[],
): {
  presets: Record<
    Exclude<ApcProjectionScenarioKey, 'personalizado'>,
    ApcProjectionScenarioPreset
  >;
  baseTariffUSD: { Q1: number; Q2: number; Q3: number };
} {
  const byYear = new Map<number, ApcAnnualPeriodMetrics>();
  for (const row of historicalSeries) {
    byYear.set(row.year, row);
  }

  const y2024 = byYear.get(2024);
  const y2025 = byYear.get(2025);
  const y2026 = byYear.get(2026);

  const n2024 = y2024?.totalArticles ?? 62;
  const n2025 = y2025?.totalArticles ?? 83;
  const n2026 = y2026?.totalArticles ?? 87;

  // Tendencia amortiguada (Damped Holt sobre ventana de madurez 2024–2026)
  const recentYoY = Math.max(0, n2026 - n2025);
  const twoYearSlope = Math.max(0, (n2026 - n2024) / 2);
  const dampedAnnualGain = 0.52 * recentYoY + 0.48 * twoYearSlope;
  const baseTotal = Math.max(n2026 + 2, Math.round(n2026 + dampedAnnualGain));

  // Tendencia composicional de cuartiles bajo política vigente (Q4 = 0 desde 2025)
  const q3Share2025 = y2025 && y2025.totalArticles > 0 ? y2025.q3Count / y2025.totalArticles : 0.072;
  const q3Share2026 = y2026 && y2026.totalArticles > 0 ? y2026.q3Count / y2026.totalArticles : 0.046;
  const projectedQ3Share = Math.min(
    0.08,
    Math.max(0.025, q3Share2026 + 0.5 * (q3Share2026 - q3Share2025)),
  );

  const q1WithinHigh2025 =
    y2025 && y2025.highImpactCount > 0
      ? y2025.q1Count / y2025.highImpactCount
      : 0.571;
  const q1WithinHigh2026 =
    y2026 && y2026.highImpactCount > 0
      ? y2026.q1Count / y2026.highImpactCount
      : 0.566;
  const baseQ1WithinHigh = Math.min(
    0.64,
    Math.max(0.52, 0.65 * q1WithinHigh2026 + 0.35 * q1WithinHigh2025 + 0.004),
  );

  const splitQuartiles = (
    targetTotal: number,
    q1HighRatio: number,
    q3Ratio: number,
  ) => {
    const q3 = Math.max(1, Math.round(targetTotal * q3Ratio));
    const remainingHigh = Math.max(0, targetTotal - q3);
    const [q1, q2] = apportionIntegersHamilton(
      [q1HighRatio, 1 - q1HighRatio],
      remainingHigh,
    );
    const sum = q1 + q2 + q3;
    return {
      q1,
      q2,
      q3,
      total: sum,
      highImpactPct: sum > 0 ? round1(((q1 + q2) / sum) * 100) : 0,
    };
  };

  // 1. Escenario Conservador (absorción parcial por convenios Read & Publish APC $0)
  const conservTotal = Math.max(n2026, Math.round(n2026 * 1.025));
  const conservSplit = splitQuartiles(
    conservTotal,
    baseQ1WithinHigh,
    projectedQ3Share,
  );

  // 2. Escenario Base Tendencial (curva amortiguada 2024–2026)
  const baseSplit = splitQuartiles(
    baseTotal,
    baseQ1WithinHigh,
    projectedQ3Share,
  );

  // 3. Escenario Expansión Alto Impacto (impulso adicional Q1)
  const expTotal = Math.max(baseTotal + 6, Math.round(baseTotal * 1.095));
  const expSplit = splitQuartiles(
    expTotal,
    Math.min(0.66, baseQ1WithinHigh + 0.02),
    Math.max(0.02, projectedQ3Share * 0.9),
  );

  // Tarifas reales ponderadas en USD por cuartil (70% vigencia 2026 + 30% vigencia 2025)
  const blendUsd = (u26: number | undefined, u25: number | undefined, fallback: number) => {
    if (u26 && u26 > 0 && u25 && u25 > 0) return Math.round(0.7 * u26 + 0.3 * u25);
    if (u26 && u26 > 0) return Math.round(u26);
    if (u25 && u25 > 0) return Math.round(u25);
    return fallback;
  };

  const baseTariffUSD = {
    Q1: blendUsd(y2026?.q1AvgUSD, y2025?.q1AvgUSD, 2448),
    Q2: blendUsd(y2026?.q2AvgUSD, y2025?.q2AvgUSD, 2163),
    Q3: blendUsd(y2026?.q3AvgUSD, y2025?.q3AvgUSD, 837),
  };

  return {
    presets: {
      conservador: {
        key: 'conservador',
        label: 'Conservador · Contención R&P',
        shortTag: 'Conservador',
        rationale:
          'Estabiliza el volumen financiado (+2,5 %) redirigiendo crecimiento incremental hacia convenios híbridos Read & Publish ($0 APC).',
        q1Target: conservSplit.q1,
        q2Target: conservSplit.q2,
        q3Target: conservSplit.q3,
        totalArticles: conservSplit.total,
        highImpactPct: conservSplit.highImpactPct,
      },
      base: {
        key: 'base',
        label: 'Base Tendencial · Recomendado',
        shortTag: 'Base Tendencial',
        rationale:
          'Tendencia amortiguada (Holt) sobre la ventana 2024–2026 manteniendo restricción 0 % en Q4 y consolidación Q1 + Q2.',
        q1Target: baseSplit.q1,
        q2Target: baseSplit.q2,
        q3Target: baseSplit.q3,
        totalArticles: baseSplit.total,
        highImpactPct: baseSplit.highImpactPct,
      },
      expansion: {
        key: 'expansion',
        label: 'Expansión · Meta Alto Impacto',
        shortTag: 'Expansión Q1',
        rationale:
          'Acelera la producción financiada en revistas de primer cuartil (Q1) para escalamiento en rankings y acreditación.',
        q1Target: expSplit.q1,
        q2Target: expSplit.q2,
        q3Target: expSplit.q3,
        totalArticles: expSplit.total,
        highImpactPct: expSplit.highImpactPct,
      },
    },
    baseTariffUSD,
  };
}

export function evaluateApc2027Projection(options: {
  payments: ApcAnalyticsPaymentInput[];
  historicalSeries: ApcAnnualPeriodMetrics[];
  baseTariffUSD: { Q1: number; Q2: number; Q3: number };
  q1Target: number;
  q2Target: number;
  q3Target: number;
  projectedTrm: number;
  editorialInflationPct: number;
  targetBudget2027COP: number;
  facultyFilter?: string;
}): Apc2027ProjectionEvaluation {
  const {
    payments,
    historicalSeries,
    baseTariffUSD,
    projectedTrm,
    editorialInflationPct,
    targetBudget2027COP,
    facultyFilter = 'all',
  } = options;

  let q1Target = Math.max(0, Math.round(options.q1Target));
  let q2Target = Math.max(0, Math.round(options.q2Target));
  let q3Target = Math.max(0, Math.round(options.q3Target));

  // Distribución por facultad (2024–2026) con método de restos mayores (Hamilton)
  const facStats = new Map<
    string,
    { n24_26: number; n26: number; q1: number; q2: number; q3: number }
  >();
  for (const fac of OFFICIAL_UNISIMON_FACULTIES) {
    facStats.set(fac, { n24_26: 0, n26: 0, q1: 0, q2: 0, q3: 0 });
  }

  let totalFac24_26 = 0;
  for (const p of payments) {
    if (isExcludedApcRecordStatus(p.estado_final)) continue;
    if (p.year < 2024 || p.year > LAST_HISTORICAL_APC_YEAR) continue;
    const canonFac = normalizeUnisimonFaculty(
      p.facultad || '',
      p.programa_academico || '',
      { fallback: 'Sin Facultad Asignada' },
    );
    const entry = facStats.get(canonFac);
    if (!entry) continue;
    entry.n24_26 += 1;
    totalFac24_26 += 1;
    if (p.year === LAST_HISTORICAL_APC_YEAR) entry.n26 += 1;
    const q = normalizeApcQuartileBucket(p.cuartil);
    if (q === 'Q1') entry.q1 += 1;
    else if (q === 'Q2') entry.q2 += 1;
    else if (q === 'Q3') entry.q3 += 1;
  }

  const orderedFaculties = Array.from(facStats.entries());
  const q1ByFac = apportionIntegersHamilton(
    orderedFaculties.map(([, s]) => s.q1 + 0.25 * s.n24_26),
    q1Target,
  );
  const q2ByFac = apportionIntegersHamilton(
    orderedFaculties.map(([, s]) => s.q2 + 0.25 * s.n24_26),
    q2Target,
  );
  const q3ByFac = apportionIntegersHamilton(
    orderedFaculties.map(([, s]) => s.q3 + 0.1 * s.n24_26),
    q3Target,
  );

  // Si se filtra por una facultad en el Comparador, escalamos la columna 2027 a esa facultad
  if (facultyFilter && facultyFilter !== 'all') {
    const facIdx = orderedFaculties.findIndex(([fac]) => fac === facultyFilter);
    if (facIdx >= 0) {
      q1Target = q1ByFac[facIdx];
      q2Target = q2ByFac[facIdx];
      q3Target = q3ByFac[facIdx];
    }
  }

  const totalProjected = q1Target + q2Target + q3Target;
  const highImpactCount = q1Target + q2Target;
  const highImpactPct =
    totalProjected > 0 ? round1((highImpactCount / totalProjected) * 100) : 0;

  const inflationFactor = Math.max(0.5, 1 + editorialInflationPct / 100);
  const cleanTrm = Math.max(2000, projectedTrm || 3708.5);

  const projectedUnitUSD = {
    Q1: Math.round(baseTariffUSD.Q1 * inflationFactor),
    Q2: Math.round(baseTariffUSD.Q2 * inflationFactor),
    Q3: Math.round(baseTariffUSD.Q3 * inflationFactor),
  };

  const projectedUnitCOP = {
    Q1: Math.round(projectedUnitUSD.Q1 * cleanTrm),
    Q2: Math.round(projectedUnitUSD.Q2 * cleanTrm),
    Q3: Math.round(projectedUnitUSD.Q3 * cleanTrm),
  };

  const q1TotalUSD = q1Target * projectedUnitUSD.Q1;
  const q2TotalUSD = q2Target * projectedUnitUSD.Q2;
  const q3TotalUSD = q3Target * projectedUnitUSD.Q3;
  const projectedTotalUSD = q1TotalUSD + q2TotalUSD + q3TotalUSD;

  const q1TotalCOP = q1Target * projectedUnitCOP.Q1;
  const q2TotalCOP = q2Target * projectedUnitCOP.Q2;
  const q3TotalCOP = q3Target * projectedUnitCOP.Q3;
  const projectedTotalCOP = q1TotalCOP + q2TotalCOP + q3TotalCOP;

  const weightedAvgArticleCOP =
    totalProjected > 0
      ? Math.round(projectedTotalCOP / totalProjected)
      : projectedUnitCOP.Q1;
  const weightedAvgArticleUSD =
    totalProjected > 0
      ? Math.round(projectedTotalUSD / totalProjected)
      : projectedUnitUSD.Q1;

  const facultyRows: ApcFacultyProjection2027Row[] = orderedFaculties
    .map(([fac, s], idx) => {
      const pQ1 = q1ByFac[idx];
      const pQ2 = q2ByFac[idx];
      const pQ3 = q3ByFac[idx];
      const pTot = pQ1 + pQ2 + pQ3;
      const pCOP =
        pQ1 * projectedUnitCOP.Q1 +
        pQ2 * projectedUnitCOP.Q2 +
        pQ3 * projectedUnitCOP.Q3;
      const pUSD =
        pQ1 * projectedUnitUSD.Q1 +
        pQ2 * projectedUnitUSD.Q2 +
        pQ3 * projectedUnitUSD.Q3;
      return {
        facultad: fac,
        facultadShort: FACULTY_SHORT_LABELS[fac] || fac,
        historical2024_2026: s.n24_26,
        historical2026: s.n26,
        sharePct:
          totalFac24_26 > 0 ? round1((s.n24_26 / totalFac24_26) * 100) : 0,
        projectedTotal: pTot,
        projectedQ1: pQ1,
        projectedQ2: pQ2,
        projectedQ3: pQ3,
        projectedHighImpactPct:
          pTot > 0 ? round1(((pQ1 + pQ2) / pTot) * 100) : 0,
        projectedCOP: pCOP,
        projectedUSD: pUSD,
      };
    })
    .sort(
      (a, b) =>
        b.projectedTotal - a.projectedTotal || b.projectedCOP - a.projectedCOP,
    );

  const y2026 = historicalSeries.find(
    (r) => r.year === LAST_HISTORICAL_APC_YEAR,
  );
  const base2026Articles = y2026?.totalArticles ?? 0;
  const base2026COP = y2026?.totalCOP ?? 0;

  const vs2026ArticlesDelta = totalProjected - base2026Articles;
  const vs2026ArticlesDeltaPct =
    base2026Articles > 0
      ? round1((vs2026ArticlesDelta / base2026Articles) * 100)
      : 0;

  const vs2026TotalCOPDelta = projectedTotalCOP - base2026COP;
  const vs2026TotalCOPDeltaPct =
    base2026COP > 0 ? round1((vs2026TotalCOPDelta / base2026COP) * 100) : 0;

  const effectiveBudgetCOP =
    facultyFilter && facultyFilter !== 'all'
      ? projectedTotalCOP
      : Math.max(0, Math.round(targetBudget2027COP));

  const budgetExecutionPct =
    effectiveBudgetCOP > 0
      ? round1((projectedTotalCOP / effectiveBudgetCOP) * 100)
      : 0;
  const budgetVarianceCOP = effectiveBudgetCOP - projectedTotalCOP;
  const financeableArticlesWithBudget =
    weightedAvgArticleCOP > 0
      ? Math.floor(effectiveBudgetCOP / weightedAvgArticleCOP)
      : 0;
  const articlesCapacityDelta = financeableArticlesWithBudget - totalProjected;

  // Estimación proporcional de investigadores únicos apoyados y correspondencia a partir de 2026
  const ratioResPerArt =
    y2026 && y2026.totalArticles > 0
      ? y2026.uniqueResearchers / y2026.totalArticles
      : 0.72;
  const corrPct2026 = y2026?.correspondenciaPct ?? 92;
  const estCorrespondencia = Math.round((totalProjected * corrPct2026) / 100);

  const syntheticPeriodMetrics: ApcAnnualPeriodMetrics = {
    year: PROJECTION_YEAR_2027,
    periodKey: String(PROJECTION_YEAR_2027),
    label: '2027 · Proyectado',
    shortLabel: '2027 (Proy.)',
    isProjectedPeriod: true,
    allocatedBudgetCOP: effectiveBudgetCOP,
    executionPct: budgetExecutionPct,
    totalArticles: totalProjected,
    q1Count: q1Target,
    q2Count: q2Target,
    q3Count: q3Target,
    q4Count: 0,
    scCount: 0,
    q4AndScCount: 0,
    q1Pct: totalProjected > 0 ? round1((q1Target / totalProjected) * 100) : 0,
    q2Pct: totalProjected > 0 ? round1((q2Target / totalProjected) * 100) : 0,
    q3Pct: totalProjected > 0 ? round1((q3Target / totalProjected) * 100) : 0,
    q4Pct: 0,
    scPct: 0,
    q4AndScPct: 0,
    highImpactCount,
    highImpactPct,
    q1COP: q1TotalCOP,
    q2COP: q2TotalCOP,
    q3COP: q3TotalCOP,
    q4COP: 0,
    scCOP: 0,
    q4AndScCOP: 0,
    q1MillionsCOP: round1(q1TotalCOP / 1_000_000),
    q2MillionsCOP: round1(q2TotalCOP / 1_000_000),
    q3MillionsCOP: round1(q3TotalCOP / 1_000_000),
    q4AndScMillionsCOP: 0,
    q1AvgCOP: projectedUnitCOP.Q1,
    q2AvgCOP: projectedUnitCOP.Q2,
    q3AvgCOP: projectedUnitCOP.Q3,
    q4AvgCOP: 0,
    q1AvgUSD: projectedUnitUSD.Q1,
    q2AvgUSD: projectedUnitUSD.Q2,
    q3AvgUSD: projectedUnitUSD.Q3,
    totalCOP: projectedTotalCOP,
    paidFirmCOP: 0,
    projectedPendingCOP: projectedTotalCOP,
    totalMillionsCOP: round1(projectedTotalCOP / 1_000_000),
    totalUSD: projectedTotalUSD,
    avgCostCOP: weightedAvgArticleCOP,
    avgCostUSD: weightedAvgArticleUSD,
    effectiveTrmCOP: Math.round(cleanTrm),
    inScopusCount: totalProjected,
    inScopusPct: 100,
    inScopusUsbAfidCount: totalProjected,
    inScopusUsbAfidPct: 100,
    totalCitations: 0,
    uniqueResearchers: Math.max(
      1,
      Math.round(totalProjected * ratioResPerArt),
    ),
    correspondenciaCount: estCorrespondencia,
    correspondenciaPct:
      totalProjected > 0 ? round1((estCorrespondencia / totalProjected) * 100) : 0,
    scopusInstitutionalTotal: 0,
    scopusSubsidySharePct: 0,
  };

  return {
    q1Target,
    q2Target,
    q3Target,
    q4Target: 0,
    totalProjected,
    q1Pct: syntheticPeriodMetrics.q1Pct,
    q2Pct: syntheticPeriodMetrics.q2Pct,
    q3Pct: syntheticPeriodMetrics.q3Pct,
    highImpactCount,
    highImpactPct,
    vs2026ArticlesDelta,
    vs2026ArticlesDeltaPct,
    vs2026Q1Delta: q1Target - (y2026?.q1Count ?? 0),
    vs2026Q2Delta: q2Target - (y2026?.q2Count ?? 0),
    vs2026Q3Delta: q3Target - (y2026?.q3Count ?? 0),
    projectedTrm: cleanTrm,
    editorialInflationPct,
    baseTariffUSD,
    projectedUnitUSD,
    projectedUnitCOP,
    q1TotalCOP,
    q2TotalCOP,
    q3TotalCOP,
    q1TotalUSD,
    q2TotalUSD,
    q3TotalUSD,
    projectedTotalCOP,
    projectedTotalUSD,
    weightedAvgArticleCOP,
    weightedAvgArticleUSD,
    vs2026TotalCOPDelta,
    vs2026TotalCOPDeltaPct,
    targetBudget2027COP: effectiveBudgetCOP,
    budgetExecutionPct,
    budgetVarianceCOP,
    financeableArticlesWithBudget,
    articlesCapacityDelta,
    syntheticPeriodMetrics,
    facultyRows,
  };
}

/* ─── 3. Side-by-Side Multi-Period Comparison Matrix Builder ─────────────── */

function formatSignedInt(delta: number, suffix = ''): string {
  const rounded = Math.round(delta);
  if (rounded === 0) return `0${suffix}`;
  return `${rounded > 0 ? '+' : ''}${rounded.toLocaleString('es-CO')}${suffix}`;
}

function formatSignedMillionsCOP(deltaCOP: number): string {
  const m = round1(deltaCOP / 1_000_000);
  if (Math.abs(m) < 0.05) return '$0M';
  return `${m > 0 ? '+' : '-'}$${Math.abs(m).toLocaleString('es-CO', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}M`;
}

function formatSignedUSD(deltaUSD: number): string {
  const rounded = Math.round(deltaUSD);
  if (rounded === 0) return '$0 USD';
  return `${rounded > 0 ? '+' : '-'}$${Math.abs(rounded).toLocaleString('es-CO')} USD`;
}

function formatSignedPct(base: number, last: number): string | undefined {
  if (base <= 0) return undefined;
  const pct = round1(((last - base) / base) * 100);
  if (Math.abs(pct) < 0.05) return '0,0%';
  return `${pct > 0 ? '+' : ''}${pct.toLocaleString('es-CO', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

function formatSignedPercentagePoints(deltaPp: number): string {
  const clean = round1(deltaPp);
  if (Math.abs(clean) < 0.05) return '0,0 pp';
  return `${clean > 0 ? '+' : ''}${clean.toLocaleString('es-CO', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} pp`;
}

export function buildMultiYearComparisonRows(
  selectedPeriods: ApcAnnualPeriodMetrics[],
): MultiYearComparisonMatrixRow[] {
  if (selectedPeriods.length === 0) return [];
  const sorted = [...selectedPeriods].sort((a, b) => a.year - b.year);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  const makeRow = (spec: {
    id: string;
    category: ComparisonMetricCategory;
    metricLabel: string;
    metricHint?: string;
    extract: (p: ApcAnnualPeriodMetrics) => {
      raw: number;
      formatted: string;
      secondary?: string;
    };
    computeDelta: (
      a: ApcAnnualPeriodMetrics,
      b: ApcAnnualPeriodMetrics,
    ) => {
      raw: number;
      formatted: string;
      secondary?: string;
      tone: ComparisonDeltaTone;
    };
  }): MultiYearComparisonMatrixRow => {
    const valuesByPeriod: MultiYearComparisonMatrixRow['valuesByPeriod'] = {};
    for (const p of sorted) {
      const cell = spec.extract(p);
      valuesByPeriod[p.periodKey] = {
        formatted: cell.formatted,
        secondary: cell.secondary,
        rawValue: cell.raw,
        isProjected: p.isProjectedPeriod,
      };
    }

    const d =
      sorted.length >= 2
        ? spec.computeDelta(first, last)
        : { raw: 0, formatted: '—', tone: 'neutral' as const };

    return {
      id: spec.id,
      category: spec.category,
      metricLabel: spec.metricLabel,
      metricHint: spec.metricHint,
      valuesByPeriod,
      deltaFormatted: d.formatted,
      deltaSecondary: d.secondary,
      deltaRaw: d.raw,
      deltaTone: d.tone,
    };
  };

  return [
    // ── Bloque 1: Volumen y Calidad SCImago ──
    makeRow({
      id: 'total_articulos',
      category: 'Volumen y Calidad SCImago',
      metricLabel: 'Total Artículos Financiados',
      metricHint: 'Pagados + compromisos aprobados (excluye no avalados y REVISAR)',
      extract: (p) => ({
        raw: p.totalArticles,
        formatted: `${p.totalArticles.toLocaleString('es-CO')} art.`,
      }),
      computeDelta: (a, b) => {
        const diff = b.totalArticles - a.totalArticles;
        return {
          raw: diff,
          formatted: formatSignedInt(diff, ' art.'),
          secondary: formatSignedPct(a.totalArticles, b.totalArticles),
          tone: diff > 0 ? 'positive' : diff < 0 ? 'negative' : 'neutral',
        };
      },
    }),
    makeRow({
      id: 'cuartil_q1',
      category: 'Volumen y Calidad SCImago',
      metricLabel: 'Cuartil Q1 (Primer Cuartil)',
      metricHint: 'Top 25 % mundial de impacto SCImago / Scopus',
      extract: (p) => ({
        raw: p.q1Count,
        formatted: `${p.q1Count} art.`,
        secondary: `${p.q1Pct.toLocaleString('es-CO')}% del año · $${p.q1MillionsCOP.toLocaleString('es-CO')}M`,
      }),
      computeDelta: (a, b) => {
        const diff = b.q1Count - a.q1Count;
        return {
          raw: diff,
          formatted: formatSignedInt(diff, ' art.'),
          secondary: formatSignedPercentagePoints(b.q1Pct - a.q1Pct),
          tone: diff > 0 ? 'positive' : diff < 0 ? 'negative' : 'neutral',
        };
      },
    }),
    makeRow({
      id: 'cuartil_q2',
      category: 'Volumen y Calidad SCImago',
      metricLabel: 'Cuartil Q2 (Segundo Cuartil)',
      metricHint: 'Percentil 50–75 % de impacto SCImago / Scopus',
      extract: (p) => ({
        raw: p.q2Count,
        formatted: `${p.q2Count} art.`,
        secondary: `${p.q2Pct.toLocaleString('es-CO')}% del año · $${p.q2MillionsCOP.toLocaleString('es-CO')}M`,
      }),
      computeDelta: (a, b) => {
        const diff = b.q2Count - a.q2Count;
        return {
          raw: diff,
          formatted: formatSignedInt(diff, ' art.'),
          secondary: formatSignedPercentagePoints(b.q2Pct - a.q2Pct),
          tone: diff > 0 ? 'positive' : diff < 0 ? 'info' : 'neutral',
        };
      },
    }),
    makeRow({
      id: 'cuartil_q3',
      category: 'Volumen y Calidad SCImago',
      metricLabel: 'Cuartil Q3 (Tercer Cuartil)',
      metricHint: 'Participación focalizada de impacto medio',
      extract: (p) => ({
        raw: p.q3Count,
        formatted: `${p.q3Count} art.`,
        secondary: `${p.q3Pct.toLocaleString('es-CO')}% del año · $${p.q3MillionsCOP.toLocaleString('es-CO')}M`,
      }),
      computeDelta: (a, b) => {
        const diff = b.q3Count - a.q3Count;
        return {
          raw: diff,
          formatted: formatSignedInt(diff, ' art.'),
          secondary: formatSignedPercentagePoints(b.q3Pct - a.q3Pct),
          tone: 'info',
        };
      },
    }),
    makeRow({
      id: 'cuartil_q4_sc',
      category: 'Volumen y Calidad SCImago',
      metricLabel: 'Cuartil Q4 y Sin Clasificar (S/C)',
      metricHint: 'Restringido a 0 desde la gobernanza editorial 2025',
      extract: (p) => ({
        raw: p.q4AndScCount,
        formatted: `${p.q4AndScCount} art.`,
        secondary:
          p.q4AndScCount > 0
            ? `${p.q4Count} Q4 · ${p.scCount} S/C (${p.q4AndScPct.toLocaleString('es-CO')}%)`
            : '0% · Política activa',
      }),
      computeDelta: (a, b) => {
        const diff = b.q4AndScCount - a.q4AndScCount;
        return {
          raw: diff,
          formatted: formatSignedInt(diff, ' art.'),
          secondary: formatSignedPercentagePoints(
            b.q4AndScPct - a.q4AndScPct,
          ),
          tone: diff <= 0 ? 'positive' : 'negative',
        };
      },
    }),
    makeRow({
      id: 'alto_impacto_pct',
      category: 'Volumen y Calidad SCImago',
      metricLabel: '% Alto Impacto (Q1 + Q2)',
      metricHint: 'Concentración estratégica en cuartiles superiores',
      extract: (p) => ({
        raw: p.highImpactPct,
        formatted: `${p.highImpactPct.toLocaleString('es-CO')}%`,
        secondary: `${p.highImpactCount} de ${p.totalArticles} artículos`,
      }),
      computeDelta: (a, b) => {
        const diff = round1(b.highImpactPct - a.highImpactPct);
        return {
          raw: diff,
          formatted: formatSignedPercentagePoints(diff),
          secondary: formatSignedInt(
            b.highImpactCount - a.highImpactCount,
            ' art. Q1/Q2',
          ),
          tone: diff > 0 ? 'positive' : diff < 0 ? 'negative' : 'neutral',
        };
      },
    }),

    // ── Bloque 2: Ejecución Financiera y TRM ──
    makeRow({
      id: 'bolsa_asignada',
      category: 'Ejecución Financiera y TRM',
      metricLabel: 'Bolsa Presupuestal Asignada (COP)',
      metricHint: 'Techo anual del fondo institucional APC',
      extract: (p) => ({
        raw: p.allocatedBudgetCOP,
        formatted: `$${(p.allocatedBudgetCOP / 1_000_000).toLocaleString('es-CO', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })}M`,
        secondary: `Consumo: ${p.executionPct.toLocaleString('es-CO')}%`,
      }),
      computeDelta: (a, b) => {
        const diff = b.allocatedBudgetCOP - a.allocatedBudgetCOP;
        return {
          raw: diff,
          formatted: formatSignedMillionsCOP(diff),
          secondary: formatSignedPct(
            a.allocatedBudgetCOP,
            b.allocatedBudgetCOP,
          ),
          tone: 'info',
        };
      },
    }),
    makeRow({
      id: 'inversion_total_cop',
      category: 'Ejecución Financiera y TRM',
      metricLabel: 'Inversión Ejecutada / Estimada (COP)',
      metricHint: 'Desembolsos en firme + compromisos proyectados',
      extract: (p) => ({
        raw: p.totalCOP,
        formatted: `$${(p.totalCOP / 1_000_000).toLocaleString('es-CO', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}M`,
        secondary: `$${p.totalCOP.toLocaleString('es-CO')} COP`,
      }),
      computeDelta: (a, b) => {
        const diff = b.totalCOP - a.totalCOP;
        return {
          raw: diff,
          formatted: formatSignedMillionsCOP(diff),
          secondary: formatSignedPct(a.totalCOP, b.totalCOP),
          tone: 'info',
        };
      },
    }),
    makeRow({
      id: 'inversion_usd_eq',
      category: 'Ejecución Financiera y TRM',
      metricLabel: 'Inversión en Divisa Equivalente (USD)',
      metricHint: 'Gasto editorial real aislando fluctuación cambiaria del peso',
      extract: (p) => ({
        raw: p.totalUSD,
        formatted: `$${p.totalUSD.toLocaleString('es-CO')} USD`,
        secondary: `Media $${p.avgCostUSD.toLocaleString('es-CO')} USD/art.`,
      }),
      computeDelta: (a, b) => {
        const diff = b.totalUSD - a.totalUSD;
        return {
          raw: diff,
          formatted: formatSignedUSD(diff),
          secondary: formatSignedPct(a.totalUSD, b.totalUSD),
          tone: 'info',
        };
      },
    }),
    makeRow({
      id: 'ticket_medio_cop',
      category: 'Ejecución Financiera y TRM',
      metricLabel: 'Costo Promedio por Artículo (COP)',
      metricHint: 'Ticket unitario medio liquidado en pesos',
      extract: (p) => ({
        raw: p.avgCostCOP,
        formatted: `$${(p.avgCostCOP / 1_000_000).toLocaleString('es-CO', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}M`,
        secondary: `Q1: $${(p.q1AvgCOP / 1_000_000).toLocaleString('es-CO', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}M COP`,
      }),
      computeDelta: (a, b) => {
        const diff = b.avgCostCOP - a.avgCostCOP;
        return {
          raw: diff,
          formatted: formatSignedMillionsCOP(diff),
          secondary: formatSignedPct(a.avgCostCOP, b.avgCostCOP),
          tone: diff <= 0 ? 'positive' : 'info',
        };
      },
    }),
    makeRow({
      id: 'trm_efectiva',
      category: 'Ejecución Financiera y TRM',
      metricLabel: 'TRM Promedio Efectiva (COP / USD)',
      metricHint: 'Tasa implícita de liquidación cambiaria de la vigencia',
      extract: (p) => ({
        raw: p.effectiveTrmCOP,
        formatted: `$${p.effectiveTrmCOP.toLocaleString('es-CO')}`,
        secondary: p.isProjectedPeriod
          ? 'Tasa supuesta modelo 2027'
          : 'Tasa media ponderada giros',
      }),
      computeDelta: (a, b) => {
        const diff = b.effectiveTrmCOP - a.effectiveTrmCOP;
        return {
          raw: diff,
          formatted: `${diff > 0 ? '+' : diff < 0 ? '-' : ''}$${Math.abs(diff).toLocaleString('es-CO')}`,
          secondary: formatSignedPct(a.effectiveTrmCOP, b.effectiveTrmCOP),
          tone: 'info',
        };
      },
    }),

    // ── Bloque 3: Retorno Scopus y Liderazgo ──
    makeRow({
      id: 'verificados_scopus',
      category: 'Retorno Scopus y Liderazgo',
      metricLabel: 'Artículos Indexados en Scopus',
      metricHint: 'Confirmación bibliométrica y vinculación AF-ID Unisimón',
      extract: (p) => ({
        raw: p.inScopusPct,
        formatted: p.isProjectedPeriod
          ? `${p.totalArticles} meta (100%)`
          : `${p.inScopusCount} / ${p.totalArticles} (${p.inScopusPct.toLocaleString('es-CO')}%)`,
        secondary: p.isProjectedPeriod
          ? 'Escudo ex-ante activo'
          : `${p.inScopusUsbAfidCount} con AF-ID USB · ${p.totalCitations.toLocaleString('es-CO')} citas`,
      }),
      computeDelta: (a, b) => {
        const diff = round1(b.inScopusPct - a.inScopusPct);
        return {
          raw: diff,
          formatted: formatSignedPercentagePoints(diff),
          secondary: formatSignedInt(
            b.inScopusCount - a.inScopusCount,
            ' en Scopus',
          ),
          tone: diff >= 0 ? 'positive' : 'info',
        };
      },
    }),
    makeRow({
      id: 'investigadores_correspondencia',
      category: 'Retorno Scopus y Liderazgo',
      metricLabel: 'Investigadores Únicos y Correspondencia',
      metricHint: 'Autores principales beneficiados y liderazgo institucional',
      extract: (p) => ({
        raw: p.uniqueResearchers,
        formatted: `${p.uniqueResearchers} investigadores`,
        secondary: `${p.correspondenciaPct.toLocaleString('es-CO')}% autor correspondencia USB`,
      }),
      computeDelta: (a, b) => {
        const diff = b.uniqueResearchers - a.uniqueResearchers;
        return {
          raw: diff,
          formatted: formatSignedInt(diff, ' inv.'),
          secondary: formatSignedPercentagePoints(
            b.correspondenciaPct - a.correspondenciaPct,
          ),
          tone: diff >= 0 ? 'positive' : 'neutral',
        };
      },
    }),
  ];
}
