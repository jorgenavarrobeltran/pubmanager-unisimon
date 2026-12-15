'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Building2,
  ExternalLink,
  FileSearch,
  FileSpreadsheet,
  FolderKanban,
  Globe,
  GitBranch,
  Languages,
  Receipt,
} from 'lucide-react';
import { OFFICIAL_UNISIMON_FACULTIES } from '@/lib/unisimonFaculties';
import {
  formatVigenciaSelectionLabel,
  matchesVigenciaYear,
} from '@/lib/vigenciaMultiSelect';
import { useAuth } from '@/contexts/AuthContext';
import {
  canViewProfessorFinancialInvestment,
  isUnitLockedOperationalRole,
} from '@/lib/roleAccessMatrix';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import {
  Badge,
  Button,
  Card,
  Label,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikCrossFilterCard,
  MetrikKpiStrip,
  MetrikNativeShareButton,
  MetrikResponsiveSheet,
  MetrikSectionCard,
  MetrikSegmentedBar,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cn,
  type MetrikChipFilterItem,
  type MetrikCrossFilterRow,
  type MetrikKpiItem,
  type MetrikSegmentItem,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

const cop = (n: number) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(n || 0);

const usd = (n: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(n || 0);

const PAGE_SIZE = 25;
const YEARS_LIST = ['2026', '2025', '2024', '2023', '2022', '2021', '2020'] as const;

export interface DossierSimilarityStep {
  active?: boolean;
  pct?: number | null;
  aiPct?: number | null;
  reviewer?: string | null;
  status?: string | null;
}

export interface DossierTranslationStep {
  active?: boolean;
  unisilCode?: string | null;
  service?: string | null;
  wordCount?: number | null;
  feeUSD?: number | null;
  confirmedOn?: string | null;
  deliveredOn?: string | null;
  turnaroundDays?: number | null;
  status?: string | null;
}

export interface DossierApcStep {
  active?: boolean;
  apcId?: string | null;
  publisher?: string | null;
  purchaseOrder?: string | null;
  paidDate?: string | null;
  paidCOP?: number | null;
  currency?: string | null;
  originalAmount?: number | null;
  status?: string | null;
}

export interface DossierScopusStep {
  active?: boolean;
  hasUnisimonAfid?: boolean;
  eid?: string | null;
  doi?: string | null;
  citations?: number | null;
  sdgGoals?: number[];
}

export interface ArticleLifecycleDossier {
  id?: string;
  articleCode?: string;
  year?: number | string;
  originKind?: 'operativo' | 'historico_consolidado' | string;
  authorName?: string;
  authorEmail?: string | null;
  docId?: string | null;
  faculty?: string;
  campus?: string;
  title?: string;
  journalName?: string;
  quartile?: string;
  pipelineStage?: string;
  operationalArticleId?: string | null;
  steps?: {
    similarity?: DossierSimilarityStep;
    translation?: DossierTranslationStep;
    apc?: DossierApcStep;
    scopus?: DossierScopusStep;
  };
}

export interface UnifiedArticleLifecycleExplorerProps {
  dossiers: ArticleLifecycleDossier[];
  initialQuery?: string;
  activeOperationalCount?: number;
  onOpenOperationalDrawer?: (articleId: string) => void;
  externalSelectedYears?: readonly string[];
  onToggleExternalYear?: (val: string) => void;
  hideInternalYearBar?: boolean;
  hideFacultyDistribution?: boolean;
}

const JOURNEY_LABELS: Record<string, string> = {
  ALL: 'Todos los artículos',
  FULL_3: 'Ruta completa (Similitud + ENAGO + APC)',
  MULTI: '2 o más servicios cruzados',
  SIM: 'Revisión de Similitud Compilatio',
  TRANS: 'Traducción y Edición ENAGO',
  APC: 'Financiados con Pago APC',
  SCOPUS_OK: 'Indexados en Elsevier Scopus',
  APC_PENDING_SCOPUS: 'APC pagado en tránsito a Scopus',
  OPERATIVO: 'En trámite activo de ventanilla',
};

function matchesJourney(d: ArticleLifecycleDossier, journey: string): boolean {
  if (journey === 'ALL') return true;
  const st = d.steps || {};
  const svcCount =
    (st.similarity?.active ? 1 : 0) +
    (st.translation?.active ? 1 : 0) +
    (st.apc?.active ? 1 : 0);
  if (journey === 'FULL_3') return svcCount === 3;
  if (journey === 'MULTI') return svcCount >= 2;
  if (journey === 'SIM') return Boolean(st.similarity?.active);
  if (journey === 'TRANS') return Boolean(st.translation?.active);
  if (journey === 'APC') return Boolean(st.apc?.active);
  if (journey === 'SCOPUS_OK') return Boolean(st.scopus?.active);
  if (journey === 'APC_PENDING_SCOPUS') return Boolean(st.apc?.active && !st.scopus?.active);
  if (journey === 'OPERATIVO') return d.originKind === 'operativo';
  return true;
}

function matchesQuartile(d: ArticleLifecycleDossier, qf: string): boolean {
  if (qf === 'ALL') return true;
  if (qf === 'Q1_Q2') return d.quartile === 'Q1' || d.quartile === 'Q2';
  return d.quartile === qf;
}

function buildSearchHaystack(d: ArticleLifecycleDossier): string {
  const st = d.steps || {};
  return [
    d.articleCode,
    d.title,
    d.authorName,
    d.docId,
    d.faculty,
    d.journalName,
    st.translation?.unisilCode,
    st.apc?.purchaseOrder,
    st.scopus?.doi,
    st.scopus?.eid,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function searchDossierRow(row: ArticleLifecycleDossier, normalizedQuery: string): boolean {
  return buildSearchHaystack(row).includes(normalizedQuery);
}

function buildDossierShareText(
  d: ArticleLifecycleDossier,
  canSeeMoney: boolean,
): string {
  const st = d.steps || {};
  const simLine = st.similarity?.active
    ? `Similitud Compilatio: ${st.similarity.pct != null ? `${st.similarity.pct}%` : 'Evaluado'}`
    : 'Similitud: Sin registro';
  const transLine = st.translation?.active
    ? `Traducción ENAGO: ${st.translation.unisilCode || 'Activo'}${canSeeMoney ? ` (${usd(Number(st.translation.feeUSD || 0))} USD)` : ''}`
    : 'Traducción ENAGO: Sin encargo';
  const apcLine = st.apc?.active
    ? `Pago APC: ${canSeeMoney ? cop(Number(st.apc.paidCOP || 0)) : st.apc.status || 'Activo'}${st.apc.purchaseOrder ? ` · OC ${st.apc.purchaseOrder}` : ''}`
    : 'Pago APC: Sin desembolso';
  const scopusLine = st.scopus?.active
    ? `Scopus: Indexado (${st.scopus.eid || 'Verificado'}) · ${st.scopus.citations || 0} citaciones${st.scopus.doi ? ` · https://doi.org/${String(st.scopus.doi).replace(/^https?:\/\/doi\.org\//i, '')}` : ''}`
    : 'Scopus: En proceso editorial';

  return [
    `Expediente ${d.articleCode || 'S/C'} · Vigencia ${d.year || '—'}`,
    `Artículo: ${d.title || 'Sin título'}`,
    `Investigador(a): ${d.authorName || '—'} · ${d.faculty || '—'}`,
    `Revista: ${d.journalName || 'Por definir'} (${d.quartile || 'S/C'})`,
    `1. ${simLine}`,
    `2. ${transLine}`,
    `3. ${apcLine}`,
    `4. ${scopusLine}`,
    'SIGED — Universidad Simón Bolívar',
  ].join('\n');
}

export default function UnifiedArticleLifecycleExplorer({
  dossiers,
  initialQuery = '',
  activeOperationalCount = 0,
  onOpenOperationalDrawer,
  externalSelectedYears,
  onToggleExternalYear,
  hideInternalYearBar = false,
  hideFacultyDistribution = false,
}: UnifiedArticleLifecycleExplorerProps) {
  const { hasAccess, profile } = useAuth();
  const canSeeMoney = canViewProfessorFinancialInvestment(profile?.role);
  const isUnitLockedGestor =
    profile?.role === 'gestor_mentoria' || isUnitLockedOperationalRole(profile?.role);
  const lockedSingleFaculty =
    isUnitLockedGestor && profile?.canonical_faculty
      ? profile.canonical_faculty
      : null;
  const hideMultiFacultyControls =
    hideFacultyDistribution || isUnitLockedGestor || Boolean(lockedSingleFaculty);
  const hasExternalYears = externalSelectedYears !== undefined;

  // Prefiltro automático por facultad para coeditores / gestores sin setState en useEffect
  const roleDefaultFaculty =
    (profile?.role === 'editor_revista' || profile?.role === 'editor_libros') &&
    profile?.canonical_faculty
      ? profile.canonical_faculty
      : 'ALL';

  const [manualFacultyFilter, setManualFacultyFilter] = useState<string | null>(null);
  const facultyFilter =
    lockedSingleFaculty ?? (manualFacultyFilter ?? roleDefaultFaculty);

  const [yearFilter, setYearFilter] = useState('ALL');
  const [journeyFilter, setJourneyFilter] = useState('ALL');
  const [quartileFilter, setQuartileFilter] = useState('ALL');
  const [exporting, setExporting] = useState(false);

  // Manejo reactivo de initialQuery (ej. ?q=UNISIL-...) sin efectos síncronos en cascada
  const [dismissedInitialQuery, setDismissedInitialQuery] = useState<string | null>(null);
  const trimmedInitialQuery = initialQuery.trim();
  const activeInitialQuery =
    trimmedInitialQuery.length > 0 && dismissedInitialQuery !== trimmedInitialQuery
      ? trimmedInitialQuery
      : '';

  const [manualSelectedDossier, setManualSelectedDossier] =
    useState<ArticleLifecycleDossier | null>(null);
  const [closedAutoMatchKey, setClosedAutoMatchKey] = useState<string | null>(null);

  const autoMatchedDossier = useMemo(() => {
    const q = trimmedInitialQuery.toLowerCase();
    if (!q || dossiers.length === 0) return null;
    const matches = dossiers.filter((d) =>
      `${d.articleCode || ''} ${d.title || ''} ${d.steps?.translation?.unisilCode || ''} ${d.steps?.scopus?.doi || ''} ${d.steps?.scopus?.eid || ''}`
        .toLowerCase()
        .includes(q),
    );
    return matches.length === 1 ? matches[0] : null;
  }, [trimmedInitialQuery, dossiers]);

  const autoMatchKey = autoMatchedDossier
    ? `${trimmedInitialQuery}::${autoMatchedDossier.id ?? autoMatchedDossier.articleCode ?? ''}`
    : null;

  const selectedDossier =
    manualSelectedDossier ??
    (autoMatchKey && closedAutoMatchKey !== autoMatchKey ? autoMatchedDossier : null);

  const closeDossierSheet = () => {
    setManualSelectedDossier(null);
    if (autoMatchKey) setClosedAutoMatchKey(autoMatchKey);
  };

  // Cálculo analítico unificado en pasadas eficientes (js-combine-iterations)
  const analytics = useMemo(() => {
    const q = activeInitialQuery.toLowerCase();
    const yearCounts: Record<string, number> = { ALL: 0 };
    const facultyStatsMap = new Map<
      string,
      { count: number; scopusCount: number; q1q2Count: number; apcCOP: number; trUSD: number }
    >();
    for (const f of OFFICIAL_UNISIMON_FACULTIES) {
      facultyStatsMap.set(f, { count: 0, scopusCount: 0, q1q2Count: 0, apcCOP: 0, trUSD: 0 });
    }

    const contextDossiers: ArticleLifecycleDossier[] = [];
    const filteredDossiers: ArticleLifecycleDossier[] = [];

    let ctxFull3 = 0;
    let ctxMulti = 0;
    let ctxSim = 0;
    let ctxTrans = 0;
    let ctxApc = 0;
    let ctxScopus = 0;
    let ctxApcPending = 0;
    let ctxOperativo = 0;

    let operativoCount = 0;
    let simCount = 0;
    let trCount = 0;
    let trUSD = 0;
    let apcCount = 0;
    let apcCOP = 0;
    let scopusCount = 0;
    let q1q2Count = 0;
    let citations = 0;

    let segScopusHighImpact = 0;
    let segScopusOther = 0;
    let segFundedInTransit = 0;
    let segEditorialReview = 0;

    for (const d of dossiers) {
      const okQuery = !q || buildSearchHaystack(d).includes(q);
      if (!okQuery) continue;

      const okYear =
        externalSelectedYears !== undefined
          ? matchesVigenciaYear(d.year, externalSelectedYears)
          : yearFilter === 'ALL' || String(d.year) === yearFilter;
      const okFaculty = facultyFilter === 'ALL' || d.faculty === facultyFilter;
      const okQuartile = matchesQuartile(d, quartileFilter);
      const okJourney = matchesJourney(d, journeyFilter);

      // 1. Conteos por año (respetan Facultad + Cuartil + Ruta + Query)
      if (okFaculty && okQuartile && okJourney) {
        yearCounts.ALL = (yearCounts.ALL || 0) + 1;
        const yk = String(d.year || '');
        if (yk) yearCounts[yk] = (yearCounts[yk] || 0) + 1;
      }

      // 2. Estadísticas por Facultad (respetan Año + Cuartil + Ruta + Query para cross-filtering)
      if (okYear && okQuartile && okJourney) {
        const facKey = d.faculty || 'Sin Facultad Asignada';
        const prev = facultyStatsMap.get(facKey) ?? {
          count: 0,
          scopusCount: 0,
          q1q2Count: 0,
          apcCOP: 0,
          trUSD: 0,
        };
        prev.count += 1;
        if (d.steps?.scopus?.active) prev.scopusCount += 1;
        if (d.quartile === 'Q1' || d.quartile === 'Q2') prev.q1q2Count += 1;
        prev.apcCOP += Number(d.steps?.apc?.paidCOP || 0);
        prev.trUSD += Number(d.steps?.translation?.feeUSD || 0);
        facultyStatsMap.set(facKey, prev);
      }

      // 3. Base contextual (Año + Facultad + Cuartil + Query, antes de filtrar Ruta)
      if (okYear && okFaculty && okQuartile) {
        contextDossiers.push(d);
        const st = d.steps || {};
        const svcCount =
          (st.similarity?.active ? 1 : 0) +
          (st.translation?.active ? 1 : 0) +
          (st.apc?.active ? 1 : 0);
        if (svcCount === 3) ctxFull3 += 1;
        if (svcCount >= 2) ctxMulti += 1;
        if (st.similarity?.active) ctxSim += 1;
        if (st.translation?.active) ctxTrans += 1;
        if (st.apc?.active) ctxApc += 1;
        if (st.scopus?.active) ctxScopus += 1;
        if (st.apc?.active && !st.scopus?.active) ctxApcPending += 1;
        if (d.originKind === 'operativo') ctxOperativo += 1;

        // 4. Expedientes finales filtrados y KPIs en vivo
        if (okJourney) {
          filteredDossiers.push(d);
          if (d.originKind === 'operativo') operativoCount += 1;
          if (st.similarity?.active) simCount += 1;
          if (st.translation?.active) {
            trCount += 1;
            trUSD += Number(st.translation.feeUSD || 0);
          }
          if (st.apc?.active) {
            apcCount += 1;
            apcCOP += Number(st.apc.paidCOP || 0);
          }
          const isHighImpact = d.quartile === 'Q1' || d.quartile === 'Q2';
          if (isHighImpact) q1q2Count += 1;
          if (st.scopus?.active) {
            scopusCount += 1;
            citations += Number(st.scopus.citations || 0);
            if (isHighImpact) segScopusHighImpact += 1;
            else segScopusOther += 1;
          } else if (st.apc?.active || st.translation?.active) {
            segFundedInTransit += 1;
          } else {
            segEditorialReview += 1;
          }
        }
      }
    }

    const totalFacultyBase = Array.from(facultyStatsMap.values()).reduce(
      (acc, v) => acc + v.count,
      0,
    );
    const facultyRows: MetrikCrossFilterRow[] = OFFICIAL_UNISIMON_FACULTIES.map((fac) => {
      const s = facultyStatsMap.get(fac) ?? {
        count: 0,
        scopusCount: 0,
        q1q2Count: 0,
        apcCOP: 0,
        trUSD: 0,
      };
      const pct = totalFacultyBase > 0 ? (s.count / totalFacultyBase) * 100 : 0;
      const scopusPct = totalFacultyBase > 0 ? (s.scopusCount / totalFacultyBase) * 100 : 0;
      return {
        id: fac,
        label: fac,
        primaryMetric: `${s.count.toLocaleString('es-CO')} art.`,
        secondaryLeft: `${s.scopusCount} Scopus · ${s.q1q2Count} Q1/Q2`,
        secondaryRight:
          canSeeMoney && s.apcCOP > 0
            ? cop(s.apcCOP)
            : canSeeMoney && s.trUSD > 0
              ? `${usd(s.trUSD)} USD`
              : `${pct.toFixed(0)}%`,
        sharePct: scopusPct,
        tone: 'primary',
        secondarySharePct: Math.max(0, pct - scopusPct),
        secondaryTone: 'info',
      };
    });

    const ctxTotal = Math.max(1, contextDossiers.length);
    const journeyRows: MetrikCrossFilterRow[] = [
      {
        id: 'MULTI',
        label: '2 o más servicios cruzados',
        primaryMetric: `${ctxMulti.toLocaleString('es-CO')} art.`,
        secondaryLeft: `${ctxFull3} con ruta triple completa (1+2+3)`,
        secondaryRight: `${((ctxMulti / ctxTotal) * 100).toFixed(1)}%`,
        sharePct: (ctxMulti / ctxTotal) * 100,
        tone: 'primary',
      },
      {
        id: 'SIM',
        label: 'Paso 1 · Similitud Compilatio',
        primaryMetric: `${ctxSim.toLocaleString('es-CO')} art.`,
        secondaryLeft: 'Evaluación antiplagio e IA generativa',
        secondaryRight: `${((ctxSim / ctxTotal) * 100).toFixed(1)}%`,
        sharePct: (ctxSim / ctxTotal) * 100,
        tone: 'info',
      },
      {
        id: 'TRANS',
        label: 'Paso 2 · Traducción ENAGO',
        primaryMetric: `${ctxTrans.toLocaleString('es-CO')} art.`,
        secondaryLeft: 'Edición académica internacional',
        secondaryRight: `${((ctxTrans / ctxTotal) * 100).toFixed(1)}%`,
        sharePct: (ctxTrans / ctxTotal) * 100,
        tone: 'info',
      },
      {
        id: 'APC',
        label: 'Paso 3 · Financiación APC',
        primaryMetric: `${ctxApc.toLocaleString('es-CO')} art.`,
        secondaryLeft: `${ctxApcPending} en tránsito a indexación Scopus`,
        secondaryRight: `${((ctxApc / ctxTotal) * 100).toFixed(1)}%`,
        sharePct: (ctxApc / ctxTotal) * 100,
        tone: 'success',
      },
      {
        id: 'SCOPUS_OK',
        label: 'Paso 4 · Indexados en Scopus',
        primaryMetric: `${ctxScopus.toLocaleString('es-CO')} art.`,
        secondaryLeft: 'Publicación científica verificada',
        secondaryRight: `${((ctxScopus / ctxTotal) * 100).toFixed(1)}%`,
        sharePct: (ctxScopus / ctxTotal) * 100,
        tone: 'primary',
      },
    ];

    const portfolioSegments: MetrikSegmentItem[] = [
      {
        id: 'scopus-q1q2',
        label: 'Scopus Alto Impacto (Q1/Q2)',
        value: segScopusHighImpact,
        tone: 'success',
        detail: `${segScopusHighImpact.toLocaleString('es-CO')} art.`,
      },
      {
        id: 'scopus-other',
        label: 'Scopus Q3/Q4/S.C.',
        value: segScopusOther,
        tone: 'primary',
        detail: `${segScopusOther.toLocaleString('es-CO')} art.`,
      },
      {
        id: 'in-transit',
        label: 'Con Apoyo ENAGO/APC en Tránsito',
        value: segFundedInTransit,
        tone: 'warning',
        detail: `${segFundedInTransit.toLocaleString('es-CO')} art.`,
      },
      {
        id: 'editorial-prep',
        label: 'Revisión / Preparación Editorial',
        value: segEditorialReview,
        tone: 'info',
        detail: `${segEditorialReview.toLocaleString('es-CO')} art.`,
      },
    ];

    return {
      yearCounts,
      contextDossiers,
      filteredDossiers,
      facultyRows,
      journeyRows,
      portfolioSegments,
      total: filteredDossiers.length,
      operativoCount,
      simCount,
      trCount,
      trUSD,
      apcCount,
      apcCOP,
      scopusCount,
      q1q2Count,
      citations,
      ctxFull3,
      ctxMulti,
      ctxSim,
      ctxTrans,
      ctxApc,
      ctxScopus,
      ctxApcPending,
      ctxOperativo,
    };
  }, [
    dossiers,
    activeInitialQuery,
    externalSelectedYears,
    yearFilter,
    facultyFilter,
    quartileFilter,
    journeyFilter,
    canSeeMoney,
  ]);

  const { filteredDossiers, contextDossiers, yearCounts } = analytics;

  const hasYearFilter = hasExternalYears
    ? externalSelectedYears.length > 0
    : yearFilter !== 'ALL';

  const activeYearLabel = hasExternalYears
    ? externalSelectedYears.length > 0
      ? formatVigenciaSelectionLabel(externalSelectedYears)
      : null
    : yearFilter !== 'ALL'
      ? yearFilter
      : null;

  const hasFilters =
    hasYearFilter ||
    (!hideMultiFacultyControls && facultyFilter !== 'ALL') ||
    journeyFilter !== 'ALL' ||
    quartileFilter !== 'ALL' ||
    activeInitialQuery !== '';

  const resetFilters = () => {
    if (hasExternalYears) {
      onToggleExternalYear?.('ALL');
    } else {
      setYearFilter('ALL');
    }
    setManualFacultyFilter(hideMultiFacultyControls ? null : 'ALL');
    setJourneyFilter('ALL');
    setQuartileFilter('ALL');
    if (trimmedInitialQuery.length > 0) {
      setDismissedInitialQuery(trimmedInitialQuery);
    }
  };

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'ALL',
        label: hasFilters ? 'Expedientes Filtrados' : 'Expedientes Históricos',
        value: analytics.total.toLocaleString('es-CO'),
        hint: hasFilters
          ? `de ${dossiers.length.toLocaleString('es-CO')} históricos${activeYearLabel ? ` · Vigencia ${activeYearLabel}` : ''}`
          : `${(activeOperationalCount || analytics.operativoCount).toLocaleString('es-CO')} en ventanilla activa`,
        icon: <FolderKanban aria-hidden="true" />,
        active: journeyFilter === 'ALL' && hasFilters,
        onClick: () => setJourneyFilter('ALL'),
      },
      {
        id: 'SIM',
        label: 'Paso 1 · Similitud',
        value: analytics.simCount.toLocaleString('es-CO'),
        hint: 'Manuscritos evaluados en Compilatio',
        icon: <FileSearch aria-hidden="true" />,
        active: journeyFilter === 'SIM',
        onClick: () => setJourneyFilter((prev) => (prev === 'SIM' ? 'ALL' : 'SIM')),
      },
      {
        id: 'TRANS',
        label: 'Paso 2 · Traducción ENAGO',
        value: analytics.trCount.toLocaleString('es-CO'),
        hint: canSeeMoney
          ? `${usd(analytics.trUSD)} USD invertidos en edición`
          : 'Manuscritos con traducción/edición ENAGO',
        icon: <Languages aria-hidden="true" />,
        active: journeyFilter === 'TRANS',
        onClick: () => setJourneyFilter((prev) => (prev === 'TRANS' ? 'ALL' : 'TRANS')),
      },
      {
        id: 'APC',
        label: 'Paso 3 · Pagos APC',
        value: analytics.apcCount.toLocaleString('es-CO'),
        hint: canSeeMoney
          ? `${cop(analytics.apcCOP)} desembolsados`
          : 'Manuscritos con apoyo institucional APC',
        icon: <Receipt aria-hidden="true" />,
        active: journeyFilter === 'APC',
        onClick: () => setJourneyFilter((prev) => (prev === 'APC' ? 'ALL' : 'APC')),
      },
      {
        id: 'SCOPUS_OK',
        label: 'Paso 4 · En Scopus',
        value: analytics.scopusCount.toLocaleString('es-CO'),
        hint:
          analytics.scopusCount > 0
            ? `${analytics.q1q2Count.toLocaleString('es-CO')} Q1/Q2 · ${analytics.citations.toLocaleString('es-CO')} citaciones`
            : 'Artículos trazados ya indexados',
        icon: <Globe aria-hidden="true" />,
        active: journeyFilter === 'SCOPUS_OK',
        onClick: () =>
          setJourneyFilter((prev) => (prev === 'SCOPUS_OK' ? 'ALL' : 'SCOPUS_OK')),
      },
    ],
    [
      analytics,
      activeOperationalCount,
      activeYearLabel,
      canSeeMoney,
      dossiers.length,
      hasFilters,
      journeyFilter,
    ],
  );

  const yearChipItems = useMemo<MetrikChipFilterItem[]>(
    () => [
      {
        value: 'ALL',
        label: 'Histórico 2020–2026',
        count: yearCounts.ALL ?? dossiers.length,
      },
      ...YEARS_LIST.map((y) => ({
        value: y,
        label: y,
        count: yearCounts[y] ?? 0,
      })),
    ],
    [yearCounts, dossiers.length],
  );

  const lifecycleColumns = useMemo<ColumnDef<ArticleLifecycleDossier>[]>(
    () => [
      {
        id: 'codigo_anio',
        header: 'Código / Año',
        accessorFn: (row) => `${row.year || 0}-${row.articleCode || ''}`,
        cell: ({ row }) => {
          const d = row.original;
          return (
            <div className="space-y-1 sm:whitespace-nowrap">
              <div className="font-mono text-xs font-semibold text-fg">
                {d.articleCode || 'S/C'}
              </div>
              <div className="text-xs text-fg-muted tabular-nums">Vigencia {d.year}</div>
              {d.originKind === 'operativo' ? (
                <Badge tone="primary" size="sm">
                  En Ventanilla
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'articulo_revista',
        header: 'Artículo y Revista',
        accessorFn: (row) => row.title || '',
        cell: ({ row }) => {
          const d = row.original;
          return (
            <div className="min-w-0 max-w-md space-y-1 text-left">
              <button
                type="button"
                onClick={() => setManualSelectedDossier(d)}
                className="text-left font-medium text-xs sm:text-sm text-fg hover:text-primary transition-colors duration-fast line-clamp-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {d.title || 'Manuscrito sin título'}
              </button>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-info font-medium">
                <BookOpen className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate max-w-[240px]">{d.journalName || 'Por definir'}</span>
                {d.quartile && d.quartile !== 'S/C' ? (
                  <Badge
                    tone={
                      d.quartile === 'Q1'
                        ? 'success'
                        : d.quartile === 'Q2'
                          ? 'info'
                          : 'neutral'
                    }
                    size="sm"
                  >
                    {d.quartile}
                  </Badge>
                ) : null}
              </div>
            </div>
          );
        },
      },
      {
        id: 'investigador_facultad',
        header: 'Investigador y Facultad',
        accessorFn: (row) => row.authorName || '',
        cell: ({ row }) => {
          const d = row.original;
          return (
            <div className="min-w-0 max-w-[220px] space-y-0.5 text-left">
              <div className="text-xs sm:text-sm font-medium text-fg break-words">
                {d.authorName || 'Investigador Unisimón'}
              </div>
              <div className="text-xs text-fg-muted break-words">{d.faculty || '—'}</div>
            </div>
          );
        },
      },
      {
        id: 'ruta_servicios',
        header: 'Línea de Tiempo (1 → 4)',
        accessorFn: (row) => {
          const st = row.steps || {};
          return (
            (st.similarity?.active ? 1 : 0) +
            (st.translation?.active ? 1 : 0) +
            (st.apc?.active ? 1 : 0) +
            (st.scopus?.active ? 1 : 0)
          );
        },
        cell: ({ row }) => {
          const st = row.original.steps || {};
          return (
            <div
              data-stack-full="true"
              className="flex flex-wrap items-center gap-1 min-w-0"
            >
              <Badge tone={st.similarity?.active ? 'info' : 'neutral'} size="sm">
                1. Similitud
                {st.similarity?.pct != null ? ` (${st.similarity.pct}%)` : ''}
              </Badge>
              <ArrowRight
                className="size-3 text-fg-subtle shrink-0 hidden sm:inline"
                aria-hidden="true"
              />
              <Badge tone={st.translation?.active ? 'primary' : 'neutral'} size="sm">
                2. {st.translation?.unisilCode || 'ENAGO'}
              </Badge>
              <ArrowRight
                className="size-3 text-fg-subtle shrink-0 hidden sm:inline"
                aria-hidden="true"
              />
              <Badge tone={st.apc?.active ? 'success' : 'neutral'} size="sm">
                3. APC
              </Badge>
              <ArrowRight
                className="size-3 text-fg-subtle shrink-0 hidden sm:inline"
                aria-hidden="true"
              />
              <Badge tone={st.scopus?.active ? 'success' : 'neutral'} size="sm">
                4.{' '}
                {st.scopus?.active
                  ? `Scopus (${st.scopus.citations || 0} cit.)`
                  : 'Scopus'}
              </Badge>
            </div>
          );
        },
      },
      ...(canSeeMoney
        ? ([
            {
              id: 'inversion_total',
              header: 'Inversión Total',
              accessorFn: (row) =>
                Number(row.steps?.apc?.paidCOP || 0) +
                Number(row.steps?.translation?.feeUSD || 0) * 4000,
              cell: ({ row }) => {
                const st = row.original.steps || {};
                const feeUSD = Number(st.translation?.feeUSD || 0);
                const paidCOP = Number(st.apc?.paidCOP || 0);
                return (
                  <div className="text-right tabular-nums sm:whitespace-nowrap space-y-0.5">
                    {feeUSD > 0 ? (
                      <div className="font-mono text-xs font-semibold text-info">
                        {usd(feeUSD)} USD
                      </div>
                    ) : null}
                    {paidCOP > 0 ? (
                      <div className="font-mono text-xs font-semibold text-primary">
                        {cop(paidCOP)}
                      </div>
                    ) : null}
                    {feeUSD <= 0 && paidCOP <= 0 ? (
                      <span className="font-mono text-xs text-fg-subtle">$0</span>
                    ) : null}
                  </div>
                );
              },
            },
          ] as ColumnDef<ArticleLifecycleDossier>[])
        : []),
      {
        id: 'ficha',
        header: 'Ficha',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end sm:justify-center">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setManualSelectedDossier(row.original)}
            >
              Historia 360°
            </Button>
          </div>
        ),
      },
    ],
    [canSeeMoney],
  );

  const handleExportExcel = async () => {
    if (exporting || filteredDossiers.length === 0) return;
    setExporting(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const rows = filteredDossiers.map((d, idx) => ({
        N: idx + 1,
        Codigo_Expediente: d.articleCode,
        Anio: d.year,
        Origen:
          d.originKind === 'operativo' ? 'Trámite Ventanilla' : 'Histórico Consolidado',
        Investigador: d.authorName,
        Cedula: d.docId || '',
        Facultad_Oficial: d.faculty,
        Sede: d.campus,
        Titulo_Articulo: d.title,
        Revista: d.journalName,
        Cuartil: d.quartile,
        Paso_1_Similitud: d.steps?.similarity?.active
          ? d.steps.similarity.pct != null
            ? `${d.steps.similarity.pct}%`
            : 'Evaluado'
          : '—',
        Paso_2_Traduccion_ENAGO: d.steps?.translation?.active
          ? d.steps.translation.unisilCode || 'Sí'
          : '—',
        ...(canSeeMoney
          ? { Inversion_ENAGO_USD: Number(d.steps?.translation?.feeUSD || 0) }
          : {}),
        Paso_3_Pago_APC: d.steps?.apc?.active ? d.steps.apc.status || 'PAGADA' : '—',
        ...(canSeeMoney
          ? { Inversion_APC_COP: Number(d.steps?.apc?.paidCOP || 0) }
          : {}),
        Paso_4_Indexado_Scopus: d.steps?.scopus?.active ? 'SÍ' : 'NO',
        EID_Scopus: d.steps?.scopus?.eid || '',
        DOI: d.steps?.scopus?.doi || '',
        Citaciones_Scopus: Number(d.steps?.scopus?.citations || 0),
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(rows),
        'Historico 360 Articulos',
      );
      const subtitleParts: string[] = [];
      if (activeYearLabel) subtitleParts.push(`Vigencia: ${activeYearLabel}`);
      if (facultyFilter !== 'ALL') subtitleParts.push(facultyFilter);
      if (quartileFilter !== 'ALL') subtitleParts.push(`Cuartil ${quartileFilter}`);
      if (journeyFilter !== 'ALL') {
        subtitleParts.push(JOURNEY_LABELS[journeyFilter] || journeyFilter);
      }
      await downloadStyledInstitutionalWorkbook(
        wb,
        `Historico_360_Expedientes_Articulos_${filteredDossiers.length}.xlsx`,
        {
          reportTitle: 'Explorador Histórico 360° de Expedientes de Artículos Científicos',
          subtitle:
            subtitleParts.length > 0
              ? subtitleParts.join(' · ')
              : `${filteredDossiers.length} expedientes consolidados (2020–2026)`,
          includeBanner: true,
        },
      );
    } finally {
      setExporting(false);
    }
  };

  const yearKey = hasExternalYears
    ? externalSelectedYears.join(',')
    : yearFilter;
  const resetKey = `${yearKey}|${facultyFilter}|${journeyFilter}|${quartileFilter}|${activeInitialQuery}`;

  const activeFilterParts: string[] = [];
  if (activeYearLabel) activeFilterParts.push(`Vigencia: ${activeYearLabel}`);
  if (!hideMultiFacultyControls && facultyFilter !== 'ALL') {
    activeFilterParts.push(facultyFilter);
  }
  if (quartileFilter !== 'ALL') {
    activeFilterParts.push(quartileFilter === 'Q1_Q2' ? 'Cuartil Q1 + Q2' : `Cuartil ${quartileFilter}`);
  }
  if (journeyFilter !== 'ALL') {
    activeFilterParts.push(JOURNEY_LABELS[journeyFilter] || journeyFilter);
  }
  if (activeInitialQuery) {
    activeFilterParts.push(`Consulta "${activeInitialQuery}"`);
  }

  return (
    <div className="metrik-scope w-full max-w-full min-w-0 space-y-4 sm:space-y-5">
      {/* 1. Tira Ejecutiva de 5 KPIs Interactivos */}
      <MetrikKpiStrip items={kpiItems} columns={5} />

      {/* 2. Filtro Rápido por Vigencias + Composición Proporcional */}
      <Card className="w-full max-w-full min-w-0 rounded-xl bg-surface p-3.5 sm:p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
            {hideInternalYearBar
              ? 'COMPOSICIÓN Y MADUREZ DE PORTAFOLIO'
              : 'VIGENCIAS CONSOLIDADAS Y MADUREZ DE PORTAFOLIO'}
          </span>
          <span className="text-xs text-fg-muted tabular-nums">
            <strong className="text-fg">{filteredDossiers.length.toLocaleString('es-CO')}</strong>{' '}
            expedientes en el corte actual
          </span>
        </div>

        {!hideInternalYearBar ? (
          <MetrikChipFilterBar
            items={yearChipItems}
            value={yearFilter}
            onChange={setYearFilter}
            ariaLabel="Filtrar expedientes por año de vigencia"
          />
        ) : null}

        <MetrikSegmentedBar
          segments={analytics.portfolioSegments}
          ariaLabel="Composición del portafolio de artículos por madurez editorial"
        />
      </Card>

      {/* 3. Tarjetas Analíticas de Cross-Filtering (ocultas en perfiles acotados a una unidad académica) */}
      {!hideMultiFacultyControls ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
          <MetrikCrossFilterCard
            eyebrow="FILTRO CRUZADO POR UNIDAD ACADÉMICA"
            title="Concentración por Facultad Oficial"
            icon={<Building2 aria-hidden="true" />}
            rows={analytics.facultyRows}
            selectedId={facultyFilter !== 'ALL' ? facultyFilter : null}
            onSelect={(id) =>
              setManualFacultyFilter(facultyFilter === id ? 'ALL' : id)
            }
          />

          <MetrikCrossFilterCard
            eyebrow="FILTRO CRUZADO POR ETAPA"
            title="Flujo por Ruta de Servicios Editoriales"
            icon={<GitBranch aria-hidden="true" />}
            rows={analytics.journeyRows}
            selectedId={journeyFilter !== 'ALL' ? journeyFilter : null}
            onSelect={(id) =>
              setJourneyFilter((prev) => (prev === id ? 'ALL' : id))
            }
          />
        </div>
      ) : null}

      {/* 4. Cinta de Filtros Activos */}
      <MetrikActiveFilterBar
        visible={hasFilters}
        summary={
          <span>
            Mostrando{' '}
            <strong className="font-semibold">
              {filteredDossiers.length.toLocaleString('es-CO')}
            </strong>{' '}
            de {dossiers.length.toLocaleString('es-CO')} expedientes ·{' '}
            {activeFilterParts.join(' · ')}
          </span>
        }
        onReset={resetFilters}
      />

      {/* 5. Controles Select + Tabla Histórica 360° */}
      <MetrikSectionCard
        eyebrow="DIRECTORIO TRAZABLE 2020–2026"
        title="Explorador Histórico 360° de Artículos"
        description="Trazabilidad unificada por manuscrito desde revisión de similitud Compilatio, traducción ENAGO y pago APC hasta indexación oficial en Scopus."
      >
        <div
          className={cn(
            'grid grid-cols-1 gap-3 mb-4 min-w-0',
            hideMultiFacultyControls ? 'sm:grid-cols-2' : 'sm:grid-cols-3',
          )}
        >
          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="lifecycle-journey-select" className="text-xs">
              Ruta de Servicios Editoriales
            </Label>
            <Select value={journeyFilter} onValueChange={setJourneyFilter}>
              <SelectTrigger id="lifecycle-journey-select" className="w-full">
                <SelectValue placeholder="Seleccione ruta editorial" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">
                  Todos los artículos ({contextDossiers.length})
                </SelectItem>
                <SelectItem value="FULL_3">
                  Ruta completa: 3 servicios ({analytics.ctxFull3})
                </SelectItem>
                <SelectItem value="MULTI">
                  Con 2 o más servicios cruzados ({analytics.ctxMulti})
                </SelectItem>
                <SelectItem value="SIM">
                  Pasaron por Similitud Compilatio ({analytics.ctxSim})
                </SelectItem>
                <SelectItem value="TRANS">
                  Pasaron por Traducción ENAGO ({analytics.ctxTrans})
                </SelectItem>
                <SelectItem value="APC">
                  Financiados con Pago APC ({analytics.ctxApc})
                </SelectItem>
                <SelectItem value="SCOPUS_OK">
                  Ya indexados en Scopus ({analytics.ctxScopus})
                </SelectItem>
                <SelectItem value="APC_PENDING_SCOPUS">
                  APC pagado en tránsito a Scopus ({analytics.ctxApcPending})
                </SelectItem>
                <SelectItem value="OPERATIVO">
                  En trámite activo de ventanilla ({analytics.ctxOperativo})
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {!hideMultiFacultyControls ? (
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="lifecycle-faculty-select" className="text-xs">
                Facultad Oficial
              </Label>
              <Select
                value={facultyFilter}
                onValueChange={(v) => setManualFacultyFilter(v)}
              >
                <SelectTrigger id="lifecycle-faculty-select" className="w-full">
                  <SelectValue placeholder="Todas las facultades" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todas las 6 unidades académicas</SelectItem>
                  {OFFICIAL_UNISIMON_FACULTIES.map((f) => (
                    <SelectItem key={f} value={f}>
                      {f}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="lifecycle-quartile-select" className="text-xs">
              Cuartil de Revista
            </Label>
            <Select value={quartileFilter} onValueChange={setQuartileFilter}>
              <SelectTrigger id="lifecycle-quartile-select" className="w-full">
                <SelectValue placeholder="Todos los cuartiles" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todos los cuartiles</SelectItem>
                <SelectItem value="Q1_Q2">Alto Impacto (Q1 + Q2)</SelectItem>
                <SelectItem value="Q1">Solo Q1</SelectItem>
                <SelectItem value="Q2">Solo Q2</SelectItem>
                <SelectItem value="Q3">Solo Q3</SelectItem>
                <SelectItem value="Q4">Solo Q4</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <MetrikDataTable
          stackOnMobile
          pageSize={PAGE_SIZE}
          resetKey={resetKey}
          searchFn={searchDossierRow}
          searchPlaceholder="Buscar por título, autor, cédula, UNISIL, ART, OC, DOI o EID..."
          searchAriaLabel="Buscar expediente histórico de artículo"
          columns={lifecycleColumns}
          data={filteredDossiers}
          onClearFilters={hasFilters ? resetFilters : undefined}
          emptyTitle="Sin expedientes para este corte"
          emptyDescription="No hay manuscritos que coincidan con la combinación actual de vigencia, facultad, cuartil o ruta editorial."
          toolbarActions={
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={exporting}
              disabled={filteredDossiers.length === 0}
              leftIcon={<FileSpreadsheet aria-hidden="true" />}
              onClick={handleExportExcel}
            >
              Exportar Excel ({filteredDossiers.length})
            </Button>
          }
        />
      </MetrikSectionCard>

      {/* 6. Sheet Maestro-Detalle: Historia Clínica Editorial 360° */}
      <MetrikResponsiveSheet
        open={Boolean(selectedDossier)}
        onOpenChange={(open) => {
          if (!open) closeDossierSheet();
        }}
        desktopClassName="sm:max-w-2xl"
        eyebrow={
          selectedDossier
            ? `${selectedDossier.articleCode || 'EXPEDIENTE'} · VIGENCIA ${selectedDossier.year || '—'}`
            : undefined
        }
        title={selectedDossier?.title || 'Historia 360° del Artículo'}
        description={
          selectedDossier ? (
            <span>
              Investigador(a):{' '}
              <strong className="text-fg">{selectedDossier.authorName || '—'}</strong>
              {selectedDossier.docId ? ` (CC ${selectedDossier.docId})` : ''} · Revista:{' '}
              <strong className="text-fg">
                {selectedDossier.journalName || 'Por definir'}
              </strong>
            </span>
          ) : undefined
        }
        footer={
          selectedDossier ? (
            <div className="flex flex-wrap items-center justify-end gap-2 w-full">
              <MetrikNativeShareButton
                title={`Historia 360° · ${selectedDossier.articleCode || 'Artículo'}`}
                text={buildDossierShareText(selectedDossier, canSeeMoney)}
                label="Compartir 360°"
              />
              {selectedDossier.operationalArticleId && onOpenOperationalDrawer ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  rightIcon={<ArrowRight aria-hidden="true" />}
                  onClick={() => {
                    const targetId = selectedDossier.operationalArticleId!;
                    closeDossierSheet();
                    onOpenOperationalDrawer(targetId);
                  }}
                >
                  Abrir en Ventanilla Operativa
                </Button>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={closeDossierSheet}
              >
                Cerrar
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedDossier ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="solid" size="sm">
                {selectedDossier.articleCode || 'S/C'}
              </Badge>
              <Badge tone="primary" size="sm">
                Vigencia {selectedDossier.year} · Cuartil{' '}
                {selectedDossier.quartile || 'S/C'}
              </Badge>
              {selectedDossier.faculty ? (
                <Badge tone="neutral" size="sm">
                  {selectedDossier.faculty}
                </Badge>
              ) : null}
              {selectedDossier.campus ? (
                <Badge tone="neutral" size="sm">
                  Sede {selectedDossier.campus}
                </Badge>
              ) : null}
              {selectedDossier.originKind === 'operativo' ? (
                <Badge tone="info" size="sm" dot>
                  Trámite en Ventanilla
                </Badge>
              ) : null}
            </div>

            <MetrikKpiStrip
              columns={3}
              items={[
                {
                  id: 'dossier-enago',
                  label: canSeeMoney ? 'Inversión ENAGO' : 'Traducción ENAGO',
                  value: canSeeMoney
                    ? `${usd(Number(selectedDossier.steps?.translation?.feeUSD || 0))} USD`
                    : selectedDossier.steps?.translation?.active
                      ? selectedDossier.steps.translation.unisilCode || 'Activa'
                      : 'Sin encargo',
                  hint: selectedDossier.steps?.translation?.service || 'Edición académica',
                },
                {
                  id: 'dossier-apc',
                  label: canSeeMoney ? 'Desembolso APC' : 'Apoyo APC',
                  value: canSeeMoney
                    ? cop(Number(selectedDossier.steps?.apc?.paidCOP || 0))
                    : selectedDossier.steps?.apc?.active
                      ? selectedDossier.steps.apc.status || 'Activo'
                      : 'Sin apoyo',
                  hint: selectedDossier.steps?.apc?.purchaseOrder
                    ? `OC ${selectedDossier.steps.apc.purchaseOrder}`
                    : 'Fondo APC Unisimón',
                },
                {
                  id: 'dossier-scopus',
                  label: 'Citaciones Scopus',
                  value: Number(
                    selectedDossier.steps?.scopus?.citations || 0,
                  ).toLocaleString('es-CO'),
                  hint: selectedDossier.steps?.scopus?.active
                    ? selectedDossier.steps.scopus.eid || 'Indexación verificada'
                    : 'Pendiente de indexación',
                },
              ]}
            />

            {/* Línea de Tiempo Cronológica de 4 Etapas */}
            <div className="space-y-3">
              {/* Etapa 1: Similitud */}
              <div
                className={cn(
                  'rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3',
                  selectedDossier.steps?.similarity?.active
                    ? 'border-info/35 bg-info-soft/35'
                    : 'border-border bg-bg/60',
                )}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <FileSearch
                    className={cn(
                      'size-4 shrink-0 mt-0.5',
                      selectedDossier.steps?.similarity?.active
                        ? 'text-info'
                        : 'text-fg-subtle',
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs sm:text-sm font-semibold text-fg">
                      1. Revisión de Similitud (Compilatio Magister+)
                    </div>
                    <div className="text-xs text-fg-muted tabular-nums">
                      {selectedDossier.steps?.similarity?.active
                        ? `Similitud registrada: ${
                            selectedDossier.steps.similarity.pct != null
                              ? `${selectedDossier.steps.similarity.pct}%`
                              : 'Evaluado'
                          }${
                            selectedDossier.steps.similarity.reviewer
                              ? ` · Revisor: ${selectedDossier.steps.similarity.reviewer}`
                              : ''
                          }`
                        : 'No registra solicitud previa de similitud en este expediente.'}
                    </div>
                  </div>
                </div>
                {selectedDossier.steps?.similarity?.active && hasAccess('similitud') ? (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    rightIcon={<ArrowRight aria-hidden="true" />}
                    className="shrink-0 bg-surface"
                  >
                    <Link href="/similitud">Ir a Similitud</Link>
                  </Button>
                ) : null}
              </div>

              {/* Etapa 2: Traducción ENAGO */}
              <div
                className={cn(
                  'rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3',
                  selectedDossier.steps?.translation?.active
                    ? 'border-primary/35 bg-primary-soft/35'
                    : 'border-border bg-bg/60',
                )}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Languages
                    className={cn(
                      'size-4 shrink-0 mt-0.5',
                      selectedDossier.steps?.translation?.active
                        ? 'text-primary'
                        : 'text-fg-subtle',
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs sm:text-sm font-semibold text-fg">
                      2. Traducción y Edición Científica (ENAGO)
                    </div>
                    <div className="text-xs text-fg-muted tabular-nums">
                      {selectedDossier.steps?.translation?.active
                        ? `${selectedDossier.steps.translation.unisilCode || 'Encargo ENAGO'} · ${
                            selectedDossier.steps.translation.service || 'Edición académica'
                          }${
                            selectedDossier.steps.translation.wordCount
                              ? ` · ${Number(selectedDossier.steps.translation.wordCount).toLocaleString('es-CO')} palabras`
                              : ''
                          }${
                            canSeeMoney
                              ? ` · Costo: ${usd(Number(selectedDossier.steps.translation.feeUSD || 0))} USD`
                              : ''
                          }`
                        : 'Sin encargo de traducción ENAGO asociado.'}
                    </div>
                  </div>
                </div>
                {selectedDossier.steps?.translation?.active &&
                hasAccess('traducciones') ? (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    rightIcon={<ArrowRight aria-hidden="true" />}
                    className="shrink-0 bg-surface"
                  >
                    <Link href="/traducciones">Ir a Traducciones</Link>
                  </Button>
                ) : null}
              </div>

              {/* Etapa 3: Pago APC */}
              <div
                className={cn(
                  'rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3',
                  selectedDossier.steps?.apc?.active
                    ? 'border-success/40 bg-success-soft/35'
                    : 'border-border bg-bg/60',
                )}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Receipt
                    className={cn(
                      'size-4 shrink-0 mt-0.5',
                      selectedDossier.steps?.apc?.active
                        ? 'text-success'
                        : 'text-fg-subtle',
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs sm:text-sm font-semibold text-fg">
                      3. Financiación de Pago APC
                    </div>
                    <div className="text-xs text-fg-muted tabular-nums">
                      {selectedDossier.steps?.apc?.active
                        ? `Editorial: ${selectedDossier.steps.apc.publisher || 'Internacional'}${
                            canSeeMoney
                              ? ` · Desembolso: ${cop(Number(selectedDossier.steps.apc.paidCOP || 0))}`
                              : ` · Estado: ${selectedDossier.steps.apc.status || 'Activo'}`
                          }${
                            selectedDossier.steps.apc.purchaseOrder
                              ? ` · OC ${selectedDossier.steps.apc.purchaseOrder}`
                              : ''
                          }${
                            selectedDossier.steps.apc.paidDate
                              ? ` · Fecha: ${selectedDossier.steps.apc.paidDate}`
                              : ''
                          }`
                        : 'Sin desembolso del Fondo APC Unisimón.'}
                    </div>
                  </div>
                </div>
                {selectedDossier.steps?.apc?.active && hasAccess('apc') ? (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    rightIcon={<ArrowRight aria-hidden="true" />}
                    className="shrink-0 bg-surface"
                  >
                    <Link href="/apc">Ir a Pagos APC</Link>
                  </Button>
                ) : null}
              </div>

              {/* Etapa 4: Publicación en Scopus */}
              <div
                className={cn(
                  'rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3',
                  selectedDossier.steps?.scopus?.active
                    ? 'border-success/40 bg-success-soft/35'
                    : 'border-warning/40 bg-warning-soft/35',
                )}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Globe
                    className={cn(
                      'size-4 shrink-0 mt-0.5',
                      selectedDossier.steps?.scopus?.active
                        ? 'text-success'
                        : 'text-warning',
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs sm:text-sm font-semibold text-fg">
                      4. Indexación Científica en Elsevier Scopus
                    </div>
                    <div className="text-xs text-fg-muted tabular-nums">
                      {selectedDossier.steps?.scopus?.active
                        ? `Indexado (${selectedDossier.steps.scopus.eid || 'Verificado'}) · ${
                            selectedDossier.steps.scopus.citations || 0
                          } citaciones${
                            selectedDossier.steps.scopus.sdgGoals?.length
                              ? ` · ${selectedDossier.steps.scopus.sdgGoals
                                  .map((g) => `ODS ${g}`)
                                  .join(' · ')}`
                              : ''
                          }`
                        : 'En proceso editorial / pendiente de aparición en Elsevier Scopus.'}
                    </div>
                  </div>
                </div>
                {selectedDossier.steps?.scopus?.doi ? (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    rightIcon={<ExternalLink aria-hidden="true" />}
                    className="shrink-0 bg-surface"
                  >
                    <a
                      href={`https://doi.org/${String(
                        selectedDossier.steps.scopus.doi,
                      ).replace(/^https?:\/\/doi\.org\//i, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Abrir DOI
                    </a>
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </div>
  );
}
