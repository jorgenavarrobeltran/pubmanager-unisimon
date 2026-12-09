'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Award,
  BookOpen,
  Building2,
  ExternalLink,
  FileSpreadsheet,
  Layers,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { OFFICIAL_UNISIMON_FACULTIES } from '@/lib/unisimonFaculties';
import {
  formatVigenciaSelectionLabel,
  matchesVigenciaYear,
  serializeVigenciaYears,
} from '@/lib/vigenciaMultiSelect';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Label,
  METRIK_CHART_AXIS_TICK,
  METRIK_CHART_COLORS,
  MetrikActiveFilterBar,
  MetrikKpiStrip,
  MetrikNativeShareButton,
  MetrikResponsiveSheet,
  MetrikSectionCard,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';

/* ─── Exact Backend Contract (GET /api/auditoria-retorno) ────────────────── */

export interface HistoricalDiscontinuedSummary {
  totalHistoricalDocs: number;
  discontinuedDocs: number;
  discontinuedPct: number;
  totalArReDocs: number;
  discontinuedArReDocs: number;
  discontinuedArRePct: number;
  discontinuedJournalsCount: number;
  totalCitations: number;
  discontinuedCitations: number;
  activeAvgCitations: number;
  discontinuedAvgCitations: number;
  preCutoffApcCount: number;
  preCutoffApcCOP: number;
  pct2016_2020: number;
  pct2021_2026: number;
  peak2018Pct: number;
  pct2026: number;
}

export interface HistoricalDiscontinuedYearRow {
  year: number;
  totalDocs: number;
  discontinuedDocs: number;
  totalArRe: number;
  discontinuedArRe: number;
  pctArRe: number;
  discontinuedCitations: number;
}

export interface HistoricalDiscontinuedFacultyRow {
  faculty: string;
  totalDocs: number;
  discontinuedDocs: number;
  totalArRe: number;
  discontinuedArRe: number;
  pctArRe: number;
  citations: number;
  apcCount: number;
  apcCOP: number;
}

export interface HistoricalDiscontinuedJournalRow {
  sourceKey: string;
  sourceId: string | null;
  officialTitle: string;
  publisher: string | null;
  issns: string[];
  discontinuedDateLabel: string | null;
  statusReason: string | null;
  docsCount: number;
  arReCount: number;
  citations: number;
  apcCount: number;
  apcCOP: number;
  minYear: number;
  maxYear: number;
  years: number[];
  faculties: string[];
}

export interface HistoricalDiscontinuedArticleRow {
  eid: string;
  doi: string | null;
  year: number;
  subtype: string;
  subtypeLabel: string;
  title: string;
  authors: string;
  faculty: string;
  campuses: string[];
  journal: string;
  officialJournalTitle: string;
  issn: string | null;
  sourceKey: string;
  discontinuedDateLabel: string | null;
  statusReason: string | null;
  citations: number;
  quartile: string | null;
  hasApc: boolean;
  apcCop: number;
}

export interface HistoricalDiscontinuedPayload {
  summary: HistoricalDiscontinuedSummary;
  yearlyTrend: HistoricalDiscontinuedYearRow[];
  byFaculty: HistoricalDiscontinuedFacultyRow[];
  journals: HistoricalDiscontinuedJournalRow[];
  articles: HistoricalDiscontinuedArticleRow[];
}

export interface HistoricalDiscontinuedTabProps {
  payload?: HistoricalDiscontinuedPayload | null;
  selectedYears: string[];
  onClearYears: () => void;
  facultyFilter: string;
  onFacultyFilterChange: (val: string) => void;
}

type ExplorerViewMode = 'revistas' | 'articulos';

interface DisplayFacultyBreakdownRow extends HistoricalDiscontinuedFacultyRow {
  scopedDocs: number;
  scopedCitations: number;
  scopedApcCount: number;
  scopedApcCOP: number;
}

/* ─── Pure Formatting & Link Helpers ─────────────────────────────────────── */

const formatCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(n || 0);

const formatCompactCOP = (n: number) => {
  const v = Number(n || 0);
  if (v >= 1_000_000_000) return `$ ${(v / 1_000_000_000).toFixed(2)} mil M`;
  if (v >= 1_000_000) return `$ ${(v / 1_000_000).toFixed(1)} M`;
  return formatCOP(v);
};

const formatInt = (n: number) => new Intl.NumberFormat('es-CO').format(n || 0);

const formatDecimal1 = (n: number) =>
  new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Number.isFinite(n) ? n : 0);

const normalizeSearch = (raw?: string | null) =>
  String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

function getQuartileTone(q?: string | null): MetrikBadgeTone {
  if (q === 'Q1') return 'success';
  if (q === 'Q2') return 'info';
  if (q === 'Q3') return 'warning';
  if (q === 'Q4') return 'primary';
  return 'neutral';
}

function buildScopusRecordUrl(eid: string): string {
  return `https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(eid)}&origin=resultslist`;
}

function buildScopusSourceUrl(sourceId: string): string {
  return `https://www.scopus.com/sourceid/${encodeURIComponent(sourceId)}`;
}

function buildDoiUrl(doi: string): string {
  const clean = doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim();
  return `https://doi.org/${clean}`;
}

function shortenJournalHintTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed.length <= 28) return trimmed;
  return `${trimmed.slice(0, 26).trimEnd()}…`;
}

function buildArticleShareText(article: HistoricalDiscontinuedArticleRow): string {
  return [
    `Registro Histórico Pre-Corte en Scopus (${article.year})`,
    `Título: ${article.title}`,
    `Autores: ${article.authors}`,
    `Facultad: ${article.faculty}${article.campuses.length > 0 ? ` (${article.campuses.join(', ')})` : ''}`,
    `Revista: ${article.officialJournalTitle || article.journal}${article.issn ? ` · ISSN ${article.issn}` : ''}`,
    `Corte Scopus: ${article.discontinuedDateLabel || 'Descontinuada CSAB'}`,
    `Impacto: ${formatInt(article.citations)} citas Scopus · EID ${article.eid}`,
  ].join('\n');
}

/* ─── Custom Recharts Tooltip (Zero inline styles, pure Metri-K tokens) ──── */

interface HistoricalTrendTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: HistoricalDiscontinuedYearRow }>;
}

function renderHistoricalTrendTooltip({
  active,
  payload,
}: HistoricalTrendTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload as HistoricalDiscontinuedYearRow | undefined;
  if (!row) return null;

  return (
    <div className="rounded-md border border-border bg-surface-elev px-3 py-2.5 shadow-md text-xs text-fg tabular-nums space-y-1">
      <div className="font-mono text-[11px] font-semibold text-fg border-b border-border pb-1">
        Vigencia {row.year}
      </div>
      <div className="flex items-center justify-between gap-4 pt-0.5">
        <span className="text-fg-muted">% ar+re en descontinuadas:</span>
        <span className="font-mono font-bold text-danger">
          {formatDecimal1(row.pctArRe)}%
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-fg-muted">Artículos + Revisiones (ar+re):</span>
        <span className="font-mono text-fg">
          {formatInt(row.discontinuedArRe)} / {formatInt(row.totalArRe)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-fg-muted">Total documentos Scopus:</span>
        <span className="font-mono text-fg">
          {formatInt(row.discontinuedDocs)} / {formatInt(row.totalDocs)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-fg-muted">Citas acumuladas:</span>
        <span className="font-mono text-fg">
          {formatInt(row.discontinuedCitations)}
        </span>
      </div>
    </div>
  );
}

/* ─── Component ──────────────────────────────────────────────────────────── */

export default function HistoricalDiscontinuedTab({
  payload,
  selectedYears,
  onClearYears,
  facultyFilter,
  onFacultyFilterChange,
}: HistoricalDiscontinuedTabProps) {
  const [viewMode, setViewMode] = useState<ExplorerViewMode>('revistas');
  const [selectedSourceKey, setSelectedSourceKey] = useState<string>('all');
  const [selectedArticleEid, setSelectedArticleEid] = useState<string | null>(
    null,
  );
  const [exportingExcel, setExportingExcel] = useState(false);

  const normalizedFaculty =
    facultyFilter && facultyFilter !== 'ALL' ? facultyFilter : 'all';
  const hasYearFilter = selectedYears.length > 0;
  const hasFacultyFilter = normalizedFaculty !== 'all';
  const vigenciaResetToken = serializeVigenciaYears(selectedYears, 'ALL');

  /* ─── Single-Pass Scoped Aggregation ─────────────────────────────────── */

  const derived = useMemo(() => {
    if (!payload) return null;

    const baseJournalByKey = new Map<string, HistoricalDiscontinuedJournalRow>();
    for (const j of payload.journals) {
      baseJournalByKey.set(j.sourceKey, j);
    }

    let yearTotalDocs = 0;
    let yearTotalArRe = 0;
    if (hasYearFilter) {
      for (const yRow of payload.yearlyTrend) {
        if (matchesVigenciaYear(yRow.year, selectedYears)) {
          yearTotalDocs += yRow.totalDocs;
          yearTotalArRe += yRow.totalArRe;
        }
      }
    }

    const facultyYearBucket = new Map<
      string,
      { docs: number; citations: number; apcCount: number; apcCOP: number }
    >();

    const journalAggMap = new Map<
      string,
      {
        base: HistoricalDiscontinuedJournalRow | undefined;
        fallbackTitle: string;
        fallbackIssn: string | null;
        fallbackDate: string | null;
        fallbackReason: string | null;
        docsCount: number;
        arReCount: number;
        citations: number;
        apcCount: number;
        apcCOP: number;
        minYear: number;
        maxYear: number;
        yearsSet: Set<number>;
        facultiesSet: Set<string>;
      }
    >();

    const scopedArticles: HistoricalDiscontinuedArticleRow[] = [];
    let scopedDocs = 0;
    let scopedArRe = 0;
    let scopedCitations = 0;
    let scopedApcCount = 0;
    let scopedApcCOP = 0;

    for (const art of payload.articles) {
      if (!matchesVigenciaYear(art.year, selectedYears)) {
        continue;
      }

      // Accumulate per-faculty metrics across selectedYears BEFORE faculty filter
      let fBucket = facultyYearBucket.get(art.faculty);
      if (!fBucket) {
        fBucket = { docs: 0, citations: 0, apcCount: 0, apcCOP: 0 };
        facultyYearBucket.set(art.faculty, fBucket);
      }
      fBucket.docs += 1;
      fBucket.citations += art.citations;
      if (art.hasApc) {
        fBucket.apcCount += 1;
        fBucket.apcCOP += art.apcCop;
      }

      if (hasFacultyFilter && art.faculty !== normalizedFaculty) {
        continue;
      }

      scopedArticles.push(art);
      scopedDocs += 1;
      const isArRe = art.subtype === 'ar' || art.subtype === 're';
      if (isArRe) scopedArRe += 1;
      scopedCitations += art.citations;
      if (art.hasApc) {
        scopedApcCount += 1;
        scopedApcCOP += art.apcCop;
      }

      if (hasYearFilter || hasFacultyFilter) {
        let jAgg = journalAggMap.get(art.sourceKey);
        if (!jAgg) {
          jAgg = {
            base: baseJournalByKey.get(art.sourceKey),
            fallbackTitle: art.officialJournalTitle || art.journal,
            fallbackIssn: art.issn,
            fallbackDate: art.discontinuedDateLabel,
            fallbackReason: art.statusReason,
            docsCount: 0,
            arReCount: 0,
            citations: 0,
            apcCount: 0,
            apcCOP: 0,
            minYear: art.year,
            maxYear: art.year,
            yearsSet: new Set<number>(),
            facultiesSet: new Set<string>(),
          };
          journalAggMap.set(art.sourceKey, jAgg);
        }
        jAgg.docsCount += 1;
        if (isArRe) jAgg.arReCount += 1;
        jAgg.citations += art.citations;
        if (art.hasApc) {
          jAgg.apcCount += 1;
          jAgg.apcCOP += art.apcCop;
        }
        if (art.year < jAgg.minYear) jAgg.minYear = art.year;
        if (art.year > jAgg.maxYear) jAgg.maxYear = art.year;
        if (art.year > 0) jAgg.yearsSet.add(art.year);
        if (art.faculty) jAgg.facultiesSet.add(art.faculty);
      }
    }

    let filteredJournals: HistoricalDiscontinuedJournalRow[];
    if (!hasYearFilter && !hasFacultyFilter) {
      filteredJournals = [...payload.journals].sort(
        (a, b) => b.docsCount - a.docsCount || b.citations - a.citations,
      );
    } else {
      filteredJournals = Array.from(journalAggMap.entries())
        .map(([sourceKey, agg]) => {
          const base = agg.base;
          return {
            sourceKey,
            sourceId: base?.sourceId ?? null,
            officialTitle: base?.officialTitle || agg.fallbackTitle,
            publisher: base?.publisher ?? null,
            issns:
              base && base.issns.length > 0
                ? base.issns
                : agg.fallbackIssn
                  ? [agg.fallbackIssn]
                  : [],
            discontinuedDateLabel:
              base?.discontinuedDateLabel ?? agg.fallbackDate ?? null,
            statusReason: base?.statusReason ?? agg.fallbackReason ?? null,
            docsCount: agg.docsCount,
            arReCount: agg.arReCount,
            citations: agg.citations,
            apcCount: agg.apcCount,
            apcCOP: agg.apcCOP,
            minYear: agg.minYear,
            maxYear: agg.maxYear,
            years: Array.from(agg.yearsSet).sort((a, b) => a - b),
            faculties: Array.from(agg.facultiesSet),
          };
        })
        .sort((a, b) => b.docsCount - a.docsCount || b.citations - a.citations);
    }

    const useGlobalMetrics = !hasYearFilter && !hasFacultyFilter;
    const displayDiscontinuedDocs = useGlobalMetrics
      ? payload.summary.discontinuedDocs
      : scopedDocs;
    const displayCitations = useGlobalMetrics
      ? payload.summary.discontinuedCitations
      : scopedCitations;
    const displayAvgCitations = useGlobalMetrics
      ? payload.summary.discontinuedAvgCitations
      : scopedDocs > 0
        ? Math.round((scopedCitations / scopedDocs) * 10) / 10
        : 0;
    const displayPreCutoffApcCount = useGlobalMetrics
      ? payload.summary.preCutoffApcCount
      : scopedApcCount;
    const displayPreCutoffApcCOP = useGlobalMetrics
      ? payload.summary.preCutoffApcCOP
      : scopedApcCOP;

    let displayTotalDocs = payload.summary.totalHistoricalDocs;
    let displayArRePct = payload.summary.discontinuedArRePct;
    let hasExactDenominator = true;

    if (hasYearFilter && !hasFacultyFilter) {
      displayTotalDocs = yearTotalDocs;
      displayArRePct =
        yearTotalArRe > 0
          ? Math.round((scopedArRe / yearTotalArRe) * 1000) / 10
          : 0;
      hasExactDenominator = yearTotalDocs > 0;
    } else if (!hasYearFilter && hasFacultyFilter) {
      const facMeta = payload.byFaculty.find(
        (f) => f.faculty === normalizedFaculty,
      );
      displayTotalDocs = facMeta?.totalDocs ?? 0;
      displayArRePct =
        facMeta?.pctArRe ??
        (facMeta && facMeta.totalArRe > 0
          ? Math.round((scopedArRe / facMeta.totalArRe) * 1000) / 10
          : 0);
      hasExactDenominator = Boolean(facMeta && facMeta.totalDocs > 0);
    } else if (hasYearFilter && hasFacultyFilter) {
      displayTotalDocs = 0;
      displayArRePct = 0;
      hasExactDenominator = false;
    }

    const top3Docs = filteredJournals
      .slice(0, 3)
      .reduce((acc, j) => acc + j.docsCount, 0);
    const top3SharePct =
      displayDiscontinuedDocs > 0
        ? Math.round((top3Docs / displayDiscontinuedDocs) * 1000) / 10
        : 0;

    // Build 6 Official Faculties rows preserving cross-filter visibility
    const baseFacMap = new Map<string, HistoricalDiscontinuedFacultyRow>();
    for (const f of payload.byFaculty) {
      baseFacMap.set(f.faculty, f);
    }

    const facultyRows: DisplayFacultyBreakdownRow[] =
      OFFICIAL_UNISIMON_FACULTIES.map((facName) => {
        const base = baseFacMap.get(facName);
        const yrBucket = facultyYearBucket.get(facName);
        const globalDiscDocs = base?.discontinuedDocs ?? 0;
        const globalCitations = base?.citations ?? 0;
        const globalApcCount = base?.apcCount ?? 0;
        const globalApcCOP = base?.apcCOP ?? 0;

        return {
          faculty: facName,
          totalDocs: base?.totalDocs ?? 0,
          discontinuedDocs: globalDiscDocs,
          totalArRe: base?.totalArRe ?? 0,
          discontinuedArRe: base?.discontinuedArRe ?? 0,
          pctArRe: base?.pctArRe ?? 0,
          citations: globalCitations,
          apcCount: globalApcCount,
          apcCOP: globalApcCOP,
          scopedDocs: hasYearFilter ? (yrBucket?.docs ?? 0) : globalDiscDocs,
          scopedCitations: hasYearFilter
            ? (yrBucket?.citations ?? 0)
            : globalCitations,
          scopedApcCount: hasYearFilter
            ? (yrBucket?.apcCount ?? 0)
            : globalApcCount,
          scopedApcCOP: hasYearFilter ? (yrBucket?.apcCOP ?? 0) : globalApcCOP,
        };
      }).sort(
        (a, b) =>
          b.scopedDocs - a.scopedDocs ||
          b.discontinuedDocs - a.discontinuedDocs,
      );

    return {
      baseJournalByKey,
      scopedArticles,
      scopedArRe,
      filteredJournals,
      facultyRows,
      displayDiscontinuedDocs,
      displayTotalDocs,
      displayArRePct,
      hasExactDenominator,
      displayCitations,
      displayAvgCitations,
      displayPreCutoffApcCount,
      displayPreCutoffApcCOP,
      top3SharePct,
      useGlobalMetrics,
    };
  }, [payload, selectedYears, hasYearFilter, hasFacultyFilter, normalizedFaculty]);

  const tableArticles = useMemo(() => {
    if (!derived) return [];
    if (selectedSourceKey === 'all') return derived.scopedArticles;
    return derived.scopedArticles.filter(
      (a) => a.sourceKey === selectedSourceKey,
    );
  }, [derived, selectedSourceKey]);

  const selectedJournalMeta = useMemo(() => {
    if (!derived || selectedSourceKey === 'all') return null;
    return derived.baseJournalByKey.get(selectedSourceKey) ?? null;
  }, [derived, selectedSourceKey]);

  const selectedArticle = useMemo(() => {
    if (!payload || !selectedArticleEid) return null;
    return payload.articles.find((a) => a.eid === selectedArticleEid) ?? null;
  }, [payload, selectedArticleEid]);

  /* ─── KPI Strip Items ────────────────────────────────────────────────── */

  const kpiItems = useMemo<MetrikKpiItem[]>(() => {
    if (!payload || !derived) return [];
    const { summary } = payload;

    const top3Hint = derived.useGlobalMetrics
      ? 'AVFT, Rev. Lat. Hipertensión y Espacios'
      : derived.filteredJournals.length > 0
        ? derived.filteredJournals
            .slice(0, 3)
            .map((j) => shortenJournalHintTitle(j.officialTitle))
            .join(', ')
        : 'Sin fuentes en el filtro actual';

    return [
      {
        id: 'hist-docs',
        label: 'Histórico en Descontinuadas',
        value: `${formatInt(derived.displayDiscontinuedDocs)} docs`,
        badge: {
          text: derived.hasExactDenominator
            ? `${formatDecimal1(derived.displayArRePct)}% de ar+re`
            : `${formatInt(derived.scopedArRe)} ar+re`,
          tone: 'danger',
        },
        hint: derived.hasExactDenominator
          ? `Sobre ${formatInt(derived.displayTotalDocs)} publicaciones históricas en Scopus`
          : `Corte cruzado (${formatVigenciaSelectionLabel(selectedYears)} · ${normalizedFaculty})`,
        icon: <BookOpen aria-hidden="true" />,
        active: viewMode === 'articulos',
        onClick: () => setViewMode('articulos'),
      },
      {
        id: 'hist-gobernanza',
        label: 'Impacto Gobernanza Editorial',
        value: `${formatDecimal1(summary.peak2018Pct)}% (2018) → ${formatDecimal1(summary.pct2026)}% (2026)`,
        badge: {
          text: 'Caída estructural',
          tone: 'success',
        },
        hint: `2016–2020: ${formatDecimal1(summary.pct2016_2020)}% vs. 2021–2026: ${formatDecimal1(summary.pct2021_2026)}%`,
        icon: <TrendingDown aria-hidden="true" />,
      },
      {
        id: 'hist-revistas',
        label: 'Revistas Identificadas',
        value: `${formatInt(derived.filteredJournals.length)} fuentes`,
        badge: {
          text: `Top 3 concentra ${formatDecimal1(derived.top3SharePct)}%`,
          tone: 'info',
        },
        hint: top3Hint,
        icon: <Layers aria-hidden="true" />,
        active: viewMode === 'revistas',
        onClick: () => setViewMode('revistas'),
      },
      {
        id: 'hist-citas',
        label: 'Brecha de Impacto Citacional',
        value: `${formatDecimal1(derived.displayAvgCitations)} vs. ${formatDecimal1(summary.activeAvgCitations)} citas/doc`,
        badge: {
          text: `${formatInt(derived.displayCitations)} citas acum.`,
          tone: 'warning',
        },
        hint: `${formatInt(derived.displayPreCutoffApcCount)} con pago APC pre-corte (${formatCOP(derived.displayPreCutoffApcCOP)})`,
        icon: <Award aria-hidden="true" />,
      },
    ];
  }, [payload, derived, selectedYears, normalizedFaculty, viewMode]);

  /* ─── Handlers & Dynamic Excel Export (4 Sheets) ─────────────────────── */

  const handleInspectJournalArticles = useCallback((sourceKey: string) => {
    setSelectedSourceKey(sourceKey);
    setViewMode('articulos');
  }, []);

  const handleExportHistoricalExcel = useCallback(async () => {
    if (!payload || !derived) return;
    try {
      setExportingExcel(true);
      const XLSX = await import('xlsx');

      const sheet1CurvaAnual = payload.yearlyTrend.map((row) => ({
        Anio: row.year,
        Total_Publicaciones_Scopus: row.totalDocs,
        Docs_En_Descontinuadas: row.discontinuedDocs,
        Total_Articulos_Revisiones_ArRe: row.totalArRe,
        ArRe_En_Descontinuadas: row.discontinuedArRe,
        Porcentaje_ArRe_Descontinuadas: row.pctArRe,
        Citas_Acumuladas_Descontinuadas: row.discontinuedCitations,
      }));

      const sheet2PorFacultad = derived.facultyRows.map((row) => ({
        Facultad_Oficial: row.faculty,
        Total_Publicaciones_Scopus: row.totalDocs,
        Docs_En_Descontinuadas_Historico: row.discontinuedDocs,
        Total_ArRe: row.totalArRe,
        ArRe_En_Descontinuadas: row.discontinuedArRe,
        Porcentaje_ArRe_Descontinuadas: row.pctArRe,
        Docs_En_Filtro_Vigencia: row.scopedDocs,
        Citas_Acumuladas: row.scopedCitations,
        Casos_APC_PreCorte: row.scopedApcCount,
        Monto_APC_PreCorte_COP: row.scopedApcCOP,
      }));

      const sheet3Revistas = derived.filteredJournals.map((j) => ({
        Revista_Oficial_Scopus: j.officialTitle,
        Editorial: j.publisher || '',
        ISSNs: j.issns.join(', '),
        Source_ID_Scopus: j.sourceId || '',
        Articulos_Unisimon: j.docsCount,
        Articulos_ArRe: j.arReCount,
        Ventana_Publicacion:
          j.minYear === j.maxYear
            ? String(j.minYear)
            : `${j.minYear}–${j.maxYear}`,
        Anios_Publicacion: j.years.join(', '),
        Citas_Acumuladas: j.citations,
        Casos_APC_PreCorte: j.apcCount,
        Monto_APC_PreCorte_COP: j.apcCOP,
        Fecha_Corte_Scopus: j.discontinuedDateLabel || '',
        Motivo_Corte_Scopus: j.statusReason || '',
        Facultades: j.faculties.join('; '),
      }));

      const sheet4Articulos = tableArticles.map((a) => ({
        Anio: a.year,
        EID_Scopus: a.eid,
        DOI: a.doi || '',
        Tipologia: a.subtypeLabel || a.subtype,
        Titulo: a.title,
        Autores: a.authors,
        Facultad_Oficial: a.faculty,
        Sedes: a.campuses.join(', '),
        Revista_Publicada: a.journal,
        Revista_Oficial_Scopus: a.officialJournalTitle,
        ISSN: a.issn || '',
        Cuartil: a.quartile || '',
        Citas_Scopus: a.citations,
        Pago_APC_PreCorte: a.hasApc ? 'SÍ' : 'NO',
        Monto_APC_PreCorte_COP: a.apcCop || 0,
        Fecha_Corte_Revista: a.discontinuedDateLabel || '',
        Motivo_Corte_Scopus: a.statusReason || '',
      }));

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(sheet1CurvaAnual),
        '1_Curva_Anual',
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(sheet2PorFacultad),
        '2_Por_Facultad',
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(sheet3Revistas),
        '3_Revistas_Descontinuadas',
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(sheet4Articulos),
        '4_Articulos_PreCorte',
      );

      const stamp = new Date().toISOString().slice(0, 10);
      await downloadStyledInstitutionalWorkbook(
        wb,
        `Auditoria_Historica_Revistas_Descontinuadas_Unisimon_${stamp}.xlsx`,
        {
          reportTitle: 'Auditoría Histórica Pre-Corte en Revistas Descontinuadas de Scopus',
          subtitle: `Vigencia: ${formatVigenciaSelectionLabel(selectedYears)} · Facultad: ${normalizedFaculty === 'all' ? 'Todas las facultades' : normalizedFaculty}`,
          includeBanner: true,
        },
      );
      toast.success(
        `Auditoría histórica exportada a Excel (4 hojas · ${formatInt(sheet4Articulos.length)} documentos).`,
      );
    } catch {
      toast.error(
        'No fue posible generar el libro Excel de auditoría histórica.',
      );
    } finally {
      setExportingExcel(false);
    }
  }, [payload, derived, tableArticles, selectedYears, normalizedFaculty]);

  /* ─── Search & Table Column Definitions ──────────────────────────────── */

  const searchJournalFn = useCallback(
    (row: HistoricalDiscontinuedJournalRow, q: string) => {
      const hay = normalizeSearch(
        [
          row.officialTitle,
          row.publisher,
          row.issns.join(' '),
          row.sourceId,
          row.discontinuedDateLabel,
          row.statusReason,
          row.faculties.join(' '),
        ]
          .filter(Boolean)
          .join(' '),
      );
      return normalizeSearch(q)
        .split(/\s+/)
        .filter(Boolean)
        .every((token) => hay.includes(token));
    },
    [],
  );

  const searchArticleFn = useCallback(
    (row: HistoricalDiscontinuedArticleRow, q: string) => {
      const hay = normalizeSearch(
        [
          row.title,
          row.authors,
          row.journal,
          row.officialJournalTitle,
          row.issn,
          row.eid,
          row.doi,
          row.faculty,
          row.campuses.join(' '),
          String(row.year),
          row.discontinuedDateLabel,
        ]
          .filter(Boolean)
          .join(' '),
      );
      return normalizeSearch(q)
        .split(/\s+/)
        .filter(Boolean)
        .every((token) => hay.includes(token));
    },
    [],
  );

  const journalColumns = useMemo<
    ColumnDef<HistoricalDiscontinuedJournalRow>[]
  >(
    () => [
      {
        id: 'revista',
        header: 'Revista Oficial e ISSN',
        accessorFn: (r) => r.officialTitle,
        cell: ({ row }) => {
          const j = row.original;
          return (
            <div className="min-w-0 max-w-md space-y-0.5">
              <div className="text-xs sm:text-sm font-semibold text-fg break-words">
                {j.officialTitle}
              </div>
              <div className="text-xs text-fg-muted break-words">
                {j.publisher || 'Editorial no especificada'}
              </div>
              <div className="font-mono text-[11px] text-fg-subtle tabular-nums break-words">
                {j.issns.length > 0
                  ? `ISSN ${j.issns.join(', ')}`
                  : 'ISSN sin registro'}
                {j.sourceId ? ` · Source ID ${j.sourceId}` : ''}
              </div>
            </div>
          );
        },
      },
      {
        id: 'articulos',
        header: 'Artículos Unisimón',
        accessorFn: (r) => r.docsCount,
        cell: ({ row }) => {
          const j = row.original;
          return (
            <div className="text-right tabular-nums space-y-0.5">
              <div className="font-mono text-xs sm:text-sm font-semibold text-fg">
                {`${formatInt(j.docsCount)} docs`}
              </div>
              <div className="font-mono text-[11px] text-fg-muted">
                {`${formatInt(j.arReCount)} ar+re`}
              </div>
            </div>
          );
        },
      },
      {
        id: 'ventana',
        header: 'Ventana Pub.',
        accessorFn: (r) => r.maxYear,
        cell: ({ row }) => {
          const j = row.original;
          const rangeLabel =
            j.minYear === j.maxYear
              ? String(j.minYear)
              : `${j.minYear}–${j.maxYear}`;
          return (
            <div className="tabular-nums space-y-0.5">
              <div className="font-mono text-xs font-semibold text-fg">
                {rangeLabel}
              </div>
              <div className="text-[11px] text-fg-muted">
                {`${j.faculties.length} unidad${j.faculties.length === 1 ? '' : 'es'}`}
              </div>
            </div>
          );
        },
      },
      {
        id: 'citas',
        header: 'Citas',
        accessorFn: (r) => r.citations,
        cell: ({ row }) => {
          const j = row.original;
          const avg = j.docsCount > 0 ? j.citations / j.docsCount : 0;
          return (
            <div className="text-right tabular-nums space-y-0.5">
              <div className="font-mono text-xs sm:text-sm font-semibold text-fg">
                {formatInt(j.citations)}
              </div>
              <div className="font-mono text-[11px] text-fg-muted">
                {`${formatDecimal1(avg)} c/doc`}
              </div>
            </div>
          );
        },
      },
      {
        id: 'apc_precorte',
        header: 'APC Pre-corte',
        accessorFn: (r) => r.apcCOP,
        cell: ({ row }) => {
          const j = row.original;
          return (
            <div className="text-right tabular-nums space-y-0.5">
              {j.apcCount > 0 ? (
                <>
                  <div className="font-mono text-xs font-semibold text-fg">
                    {formatCOP(j.apcCOP)}
                  </div>
                  <div className="text-[11px] text-fg-muted">
                    {`${formatInt(j.apcCount)} pago${j.apcCount === 1 ? '' : 's'}`}
                  </div>
                </>
              ) : (
                <span className="font-mono text-xs text-fg-subtle">
                  Sin APC
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: 'corte_scopus',
        header: 'Fecha / Motivo de Corte en Scopus',
        accessorFn: (r) => r.discontinuedDateLabel || '',
        cell: ({ row }) => {
          const j = row.original;
          return (
            <div className="min-w-0 max-w-xs space-y-1 tabular-nums">
              <Badge tone="danger" size="sm" dot>
                {j.discontinuedDateLabel || 'Descontinuada CSAB'}
              </Badge>
              {j.statusReason ? (
                <div className="text-[11px] text-fg-muted line-clamp-2 break-words">
                  {j.statusReason}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Acciones',
        cell: ({ row }) => {
          const j = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleInspectJournalArticles(j.sourceKey)}
                className="tabular-nums"
              >
                {`Ver artículos (${formatInt(j.docsCount)})`}
              </Button>
              {j.sourceId ? (
                <Button
                  asChild
                  size="sm"
                  variant="ghost"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <a
                    href={buildScopusSourceUrl(j.sourceId)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Scopus
                  </a>
                </Button>
              ) : null}
            </div>
          );
        },
      },
    ],
    [handleInspectJournalArticles],
  );

  const articleColumns = useMemo<
    ColumnDef<HistoricalDiscontinuedArticleRow>[]
  >(
    () => [
      {
        id: 'publicacion',
        header: 'Artículo y Autores',
        accessorFn: (r) => r.title,
        cell: ({ row }) => {
          const a = row.original;
          return (
            <div className="min-w-0 max-w-md space-y-1">
              <div className="text-xs sm:text-sm font-semibold text-fg leading-snug break-words">
                {a.title}
              </div>
              <div className="text-xs text-fg-muted line-clamp-2 break-words">
                {a.authors}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 tabular-nums">
                <Badge tone="neutral" size="sm">
                  {a.subtypeLabel || a.subtype}
                </Badge>
                {a.quartile ? (
                  <Badge tone={getQuartileTone(a.quartile)} size="sm">
                    {a.quartile}
                  </Badge>
                ) : null}
                {a.hasApc ? (
                  <Badge tone="warning" size="sm">
                    {`APC pre-corte: ${formatCompactCOP(a.apcCop)}`}
                  </Badge>
                ) : null}
              </div>
            </div>
          );
        },
      },
      {
        id: 'facultad_anio',
        header: 'Facultad y Año',
        accessorFn: (r) => r.year,
        cell: ({ row }) => {
          const a = row.original;
          return (
            <div className="min-w-0 space-y-0.5 tabular-nums">
              <div className="font-mono text-xs font-bold text-fg">
                {`Vigencia ${a.year}`}
              </div>
              <div className="text-xs text-fg-muted break-words">
                {a.faculty}
              </div>
              {a.campuses.length > 0 ? (
                <div className="font-mono text-[10.5px] text-fg-subtle break-words">
                  {a.campuses.join(' · ')}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'revista_corte',
        header: 'Revista y Corte Scopus',
        accessorFn: (r) => r.officialJournalTitle || r.journal,
        cell: ({ row }) => {
          const a = row.original;
          return (
            <div className="min-w-0 max-w-xs space-y-0.5 tabular-nums">
              <div className="text-xs font-semibold text-fg break-words">
                {a.officialJournalTitle || a.journal}
              </div>
              {a.issn ? (
                <div className="font-mono text-[10.5px] text-fg-subtle">
                  {`ISSN ${a.issn}`}
                </div>
              ) : null}
              <div className="font-mono text-[10.5px] text-danger">
                {`Corte: ${a.discontinuedDateLabel || 'Descontinuada CSAB'}`}
              </div>
              {a.statusReason ? (
                <div className="text-[10.5px] text-fg-muted line-clamp-1 break-words">
                  {a.statusReason}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'citas',
        header: 'Citas',
        accessorFn: (r) => r.citations,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs sm:text-sm font-semibold text-fg tabular-nums">
            {formatInt(row.original.citations)}
          </div>
        ),
      },
      {
        id: 'enlaces',
        header: 'Trazabilidad Scopus / DOI',
        accessorFn: (r) => r.eid,
        cell: ({ row }) => {
          const a = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              <Button
                asChild
                size="sm"
                variant="outline"
                rightIcon={<ExternalLink aria-hidden="true" />}
              >
                <a
                  href={buildScopusRecordUrl(a.eid)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono tabular-nums"
                >
                  {a.eid}
                </a>
              </Button>
              {a.doi ? (
                <Button
                  asChild
                  size="sm"
                  variant="ghost"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <a
                    href={buildDoiUrl(a.doi)}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono"
                  >
                    DOI
                  </a>
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setSelectedArticleEid(a.eid)}
              >
                Ficha
              </Button>
            </div>
          );
        },
      },
    ],
    [],
  );

  /* ─── Empty Fallback if Payload Unavailable ──────────────────────────── */

  if (!payload || !derived) {
    return (
      <Card className="w-full max-w-full min-w-0 rounded-xl bg-surface">
        <CardContent className="px-4 py-8 sm:px-6">
          <EmptyState
            icon={<BookOpen aria-hidden="true" />}
            title="Serie histórica en sincronización"
            description="Pulsa Actualizar en la cabecera para cargar la auditoría histórica de publicaciones pre-corte en revistas descontinuadas de Scopus."
          />
        </CardContent>
      </Card>
    );
  }

  const maxFacultyPct = derived.facultyRows.reduce(
    (mx, r) => Math.max(mx, r.pctArRe),
    0,
  );

  return (
    <div className="space-y-4 min-w-0">
      {/* 1. Tira Ejecutiva de Indicadores */}
      <MetrikKpiStrip columns={4} items={kpiItems} />

      {/* 2. Cinta Normativa Oficial (Scopus Coverage Guide Jun 2026) + Excel */}
      <section
        aria-label="Criterio normativo oficial sobre archivo pre-corte en Scopus"
        className="rounded-xl border border-border bg-surface-muted/50 p-3.5 sm:p-4 min-w-0 tabular-nums"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 min-w-0">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <ShieldCheck
                className="size-4 text-info shrink-0"
                aria-hidden="true"
              />
              <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle break-words">
                Criterio Normativo Oficial · Elsevier Scopus Content Coverage Guide (Junio 2026)
              </span>
              <Badge tone="info" size="sm" className="font-mono">
                Pre-cutoff Archival Record
              </Badge>
              <Badge tone="warning" size="sm" className="font-mono">
                Censura por la Derecha
              </Badge>
            </div>
            <p className="text-xs text-fg-muted leading-relaxed break-words max-w-4xl">
              Esta auditoría mide únicamente{' '}
              <strong className="text-fg">
                artículos indexados antes del corte
              </strong>{' '}
              (<em>pre-cutoff</em>), que permanecen legítimamente en Scopus por
              haberse publicado dentro de la ventana activa previa a la
              descontinuación CSAB. Por{' '}
              <strong className="text-fg">censura por la derecha</strong>, los
              años antiguos acumulan mayor tiempo de exposición a cierres
              posteriores, mientras que los artículos enviados{' '}
              <strong className="text-fg">después</strong> del corte rebotan
              fuera de Scopus (ver pestaña{' '}
              <strong className="text-fg">APC No Indexados</strong>:{' '}
              <span className="font-mono font-semibold text-fg">46</span> casos
              · <span className="font-mono font-semibold text-fg">$123,7 M</span>
              , incluidos{' '}
              <span className="font-mono font-semibold text-fg">6</span> giros
              de <span className="font-mono font-semibold text-fg">2026</span>).
              Para evaluar el riesgo ex-ante sobre títulos vigentes, consulta el{' '}
              <Link
                href="/verificar-revista?tab=radar-activas"
                className="font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                Radar Predictivo de Revistas Activas
              </Link>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              asChild
              variant="outline"
              size="sm"
              leftIcon={<ShieldCheck aria-hidden="true" />}
            >
              <Link href="/verificar-revista?tab=radar-activas">
                Radar Predictivo Activas
              </Link>
            </Button>
            <Link
              href="/ayuda?tab=metodologia"
              className="text-xs font-semibold text-info hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm px-1 py-0.5"
            >
              Guía Scopus 2026
            </Link>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={exportingExcel}
              leftIcon={<FileSpreadsheet aria-hidden="true" />}
              onClick={() => void handleExportHistoricalExcel()}
            >
              Exportar Auditoría Histórica Excel
            </Button>
          </div>
        </div>
      </section>

      {/* 3. Grilla Ejecutiva (Curva Histórica 2015–2026 + 6 Facultades Oficiales) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0">
        <div className="lg:col-span-7 min-w-0">
          <MetrikSectionCard
            eyebrow="REFERENCIA ESTRATÉGICA INSTITUCIONAL · SERIE PRE-CORTE 2015–2026"
            title="Evolución Anual (% ar+re en Revistas Descontinuadas)"
            description={
              <>
                Mide únicamente{' '}
                <strong className="text-fg">
                  artículos indexados antes del corte
                </strong>{' '}
                (<em>pre-cutoff</em>), donde los años antiguos tienen mayor
                tiempo acumulado de exposición a cierres posteriores (
                <em>censura por la derecha</em>), mientras que los artículos
                enviados <strong className="text-fg">después</strong> del corte
                rebotan fuera de Scopus (ver pestaña{' '}
                <strong className="text-fg">APC No Indexados</strong>:{' '}
                <span className="font-mono tabular-nums text-fg">46</span> casos
                · <span className="font-mono tabular-nums text-fg">$123,7 M</span>
                , incluidos{' '}
                <span className="font-mono tabular-nums text-fg">6</span> giros
                de <span className="font-mono tabular-nums text-fg">2026</span>
                ). Consulta el{' '}
                <Link
                  href="/verificar-revista?tab=radar-activas"
                  className="font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                >
                  Radar Predictivo de Revistas Activas
                </Link>
                .
              </>
            }
          >
            <div className="w-full min-w-0">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart
                  data={payload.yearlyTrend}
                  margin={{ top: 8, right: 12, left: -8, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={METRIK_CHART_COLORS.border}
                  />
                  <XAxis
                    dataKey="year"
                    tick={METRIK_CHART_AXIS_TICK}
                    stroke={METRIK_CHART_COLORS.border}
                  />
                  <YAxis
                    unit="%"
                    width={46}
                    tick={METRIK_CHART_AXIS_TICK}
                    stroke={METRIK_CHART_COLORS.border}
                  />
                  <Tooltip
                    content={(props) => renderHistoricalTrendTooltip(props)}
                    cursor={{ fill: 'var(--metrik-surface-muted)' }}
                  />
                  <Bar
                    dataKey="pctArRe"
                    name="% ar+re en descontinuadas"
                    fill="var(--color-danger, var(--metrik-danger))"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </MetrikSectionCard>
        </div>

        <div className="lg:col-span-5 min-w-0">
          <MetrikSectionCard
            eyebrow="DESGLOSE POR UNIDAD ACADÉMICA"
            title="6 Facultades Oficiales"
            description="Haz clic en una facultad para filtrar revistas y artículos nominales."
            actions={
              hasFacultyFilter ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onFacultyFilterChange('all')}
                >
                  Ver todas
                </Button>
              ) : undefined
            }
          >
            <div className="space-y-1.5 min-w-0 tabular-nums">
              {derived.facultyRows.map((row) => {
                const isActive = normalizedFaculty === row.faculty;
                const barWidth =
                  maxFacultyPct > 0
                    ? Math.max(0, Math.min(100, (row.pctArRe / maxFacultyPct) * 100))
                    : 0;

                return (
                  <button
                    key={row.faculty}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() =>
                      onFacultyFilterChange(isActive ? 'all' : row.faculty)
                    }
                    className={cn(
                      'w-full text-left rounded-lg border px-2.5 py-2 transition-colors duration-fast min-w-0',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isActive
                        ? 'border-primary bg-primary-soft/35'
                        : 'border-border bg-bg/60 hover:bg-surface-muted/70',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-fg min-w-0">
                      <span className="inline-flex items-center gap-1.5 truncate min-w-0">
                        <Building2
                          className="size-3.5 text-fg-subtle shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">{row.faculty}</span>
                      </span>
                      <span className="font-mono text-danger shrink-0">
                        {`${formatDecimal1(row.pctArRe)}% ar+re`}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-fg-muted mt-0.5 min-w-0">
                      <span className="truncate">
                        {hasYearFilter
                          ? `${formatInt(row.scopedDocs)} en vigencia · ${formatInt(row.discontinuedDocs)} / ${formatInt(row.totalDocs)} hist.`
                          : `${formatInt(row.discontinuedDocs)} / ${formatInt(row.totalDocs)} docs`}
                      </span>
                      <span className="shrink-0 font-mono text-[10.5px]">
                        {`${formatInt(row.scopedCitations)} citas`}
                      </span>
                    </div>

                    <svg
                      aria-hidden="true"
                      viewBox="0 0 100 4"
                      preserveAspectRatio="none"
                      className="w-full h-1.5 rounded-full overflow-hidden bg-surface-muted mt-1.5 block"
                    >
                      {barWidth > 0 ? (
                        <rect
                          x={0}
                          y={0}
                          width={barWidth}
                          height={4}
                          className={isActive ? 'fill-primary' : 'fill-danger'}
                        />
                      ) : null}
                    </svg>
                  </button>
                );
              })}
            </div>
          </MetrikSectionCard>
        </div>
      </div>

      {/* 4. Explorador Dual: Por Revista vs. Por Artículo Nominal */}
      <MetrikSectionCard
        eyebrow="EXPLORADOR FORENSE PRE-CORTE EN SCOPUS"
        title="Fuentes Descontinuadas y Publicaciones Nominales Indexadas"
        description="Inspecciona las fuentes editoriales identificadas con su fecha/motivo oficial de corte en Scopus o consulta el detalle nominal por artículo, autor, EID y DOI."
        actions={
          <>
            <div
              role="group"
              aria-label="Modo de visualización de auditoría histórica"
              className="inline-flex flex-wrap items-center rounded-lg border border-border bg-surface-muted p-0.5"
            >
              <Button
                type="button"
                size="sm"
                variant={viewMode === 'revistas' ? 'secondary' : 'ghost'}
                onClick={() => setViewMode('revistas')}
                className="tabular-nums"
              >
                {`Por Revista (${formatInt(derived.filteredJournals.length)})`}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={viewMode === 'articulos' ? 'secondary' : 'ghost'}
                onClick={() => setViewMode('articulos')}
                className="tabular-nums"
              >
                {`Por Artículo Nominal (${formatInt(tableArticles.length)})`}
              </Button>
            </div>

            <div className="w-full sm:w-60 min-w-0">
              <Label htmlFor="hist-disc-faculty-select" className="sr-only">
                Filtrar histórico de descontinuadas por facultad
              </Label>
              <Select
                value={normalizedFaculty}
                onValueChange={onFacultyFilterChange}
              >
                <SelectTrigger id="hist-disc-faculty-select" className="w-full">
                  <SelectValue placeholder="Todas las facultades" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas las facultades</SelectItem>
                  {OFFICIAL_UNISIMON_FACULTIES.map((fac) => (
                    <SelectItem key={fac} value={fac}>
                      {fac}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </>
        }
      >
        <div className="space-y-3.5 min-w-0">
          <MetrikActiveFilterBar
            visible={selectedSourceKey !== 'all'}
            summary={
              <span>
                Inspeccionando artículos de la revista:{' '}
                <strong>
                  {selectedJournalMeta?.officialTitle || selectedSourceKey}
                </strong>{' '}
                ({formatInt(tableArticles.length)} documentos en el filtro
                actual)
              </span>
            }
            onReset={() => setSelectedSourceKey('all')}
            resetLabel="Mostrar todas las revistas"
          />

          {viewMode === 'revistas' ? (
            <MetrikDataTable
              columns={journalColumns}
              data={derived.filteredJournals}
              resetKey={`hist-jrn::${normalizedFaculty}::${vigenciaResetToken}`}
              searchFn={searchJournalFn}
              searchPlaceholder="Buscar por revista oficial, editorial, ISSN, Source ID o motivo de corte..."
              searchAriaLabel="Buscar revistas descontinuadas históricas"
              pageSize={15}
              emptyTitle="No hay revistas descontinuadas en este filtro"
              emptyDescription="Ajusta los años seleccionados en la barra VIGENCIA o restablece el filtro de facultad."
              onClearFilters={() => {
                setSelectedSourceKey('all');
                onFacultyFilterChange('all');
                onClearYears();
              }}
            />
          ) : (
            <MetrikDataTable
              columns={articleColumns}
              data={tableArticles}
              resetKey={`hist-art::${normalizedFaculty}::${selectedSourceKey}::${vigenciaResetToken}`}
              searchFn={searchArticleFn}
              searchPlaceholder="Buscar por título, autor, revista, ISSN, EID o DOI..."
              searchAriaLabel="Buscar artículos nominales históricos en revistas descontinuadas"
              pageSize={15}
              emptyTitle="No se encontraron artículos nominales con estos filtros"
              emptyDescription="Prueba limpiando el filtro de revista específica, ajustando la vigencia o restableciendo la facultad."
              onClearFilters={() => {
                setSelectedSourceKey('all');
                onFacultyFilterChange('all');
                onClearYears();
              }}
            />
          )}
        </div>
      </MetrikSectionCard>

      {/* Ficha Lateral / Bottom Sheet de Detalle Nominal de Artículo */}
      <MetrikResponsiveSheet
        open={Boolean(selectedArticle)}
        onOpenChange={(open) => {
          if (!open) setSelectedArticleEid(null);
        }}
        eyebrow={
          selectedArticle
            ? `ARCHIVO PRE-CORTE SCOPUS · VIGENCIA ${selectedArticle.year}`
            : 'ARCHIVO PRE-CORTE SCOPUS'
        }
        title={selectedArticle?.officialJournalTitle || 'Detalle de Publicación'}
        description={
          selectedArticle
            ? `${selectedArticle.faculty} · EID ${selectedArticle.eid}`
            : undefined
        }
        desktopClassName="sm:max-w-xl"
        footer={
          selectedArticle ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <MetrikNativeShareButton
                title={`Auditoría Histórica Scopus (${selectedArticle.eid}) — Unisimón`}
                text={buildArticleShareText(selectedArticle)}
                url={buildScopusRecordUrl(selectedArticle.eid)}
                label="Compartir ficha"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedArticleEid(null)}
              >
                Cerrar
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedArticle ? (
          <div className="space-y-4 min-w-0 tabular-nums">
            <div className="rounded-xl border border-border bg-bg/60 p-3.5 space-y-2.5 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="info" size="sm">
                  Indexado Pre-corte en Scopus
                </Badge>
                <Badge tone="neutral" size="sm">
                  {selectedArticle.subtypeLabel || selectedArticle.subtype}
                </Badge>
                {selectedArticle.quartile ? (
                  <Badge
                    tone={getQuartileTone(selectedArticle.quartile)}
                    size="sm"
                  >
                    {selectedArticle.quartile}
                  </Badge>
                ) : null}
              </div>

              <div className="text-sm font-semibold text-fg leading-snug break-words">
                {selectedArticle.title}
              </div>

              <div className="text-xs text-fg-muted break-words">
                <span className="font-semibold text-fg">Autores: </span>
                {selectedArticle.authors}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-xs">
                <div className="rounded-lg border border-border bg-surface px-2.5 py-2">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Vigencia Pub.
                  </div>
                  <div className="font-mono font-bold text-fg mt-0.5">
                    {selectedArticle.year}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-surface px-2.5 py-2">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Citas Scopus
                  </div>
                  <div className="font-mono font-bold text-fg mt-0.5">
                    {formatInt(selectedArticle.citations)}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-surface px-2.5 py-2 col-span-2 sm:col-span-1">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    APC Pre-corte
                  </div>
                  <div className="font-mono font-semibold text-fg mt-0.5">
                    {selectedArticle.hasApc
                      ? formatCOP(selectedArticle.apcCop)
                      : 'Sin apoyo APC'}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2 text-xs min-w-0">
              <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                Trazabilidad de la Fuente Descontinuada
              </div>
              <div className="text-sm font-semibold text-fg break-words">
                {selectedArticle.officialJournalTitle || selectedArticle.journal}
              </div>
              {selectedArticle.issn ? (
                <div className="font-mono text-fg-muted">
                  {`ISSN: ${selectedArticle.issn}`}
                </div>
              ) : null}
              <div className="font-mono text-danger">
                {`Fecha de corte Scopus: ${selectedArticle.discontinuedDateLabel || 'Descontinuada CSAB'}`}
              </div>
              {selectedArticle.statusReason ? (
                <div className="text-fg-muted break-words">
                  <span className="font-semibold text-fg">Motivo oficial: </span>
                  {selectedArticle.statusReason}
                </div>
              ) : null}
              {selectedArticle.campuses.length > 0 ? (
                <div className="text-fg-muted">
                  <span className="font-semibold text-fg">Sede(s): </span>
                  {selectedArticle.campuses.join(', ')}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <a
                    href={buildScopusRecordUrl(selectedArticle.eid)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Abrir registro en Scopus ({selectedArticle.eid})
                  </a>
                </Button>
                {selectedArticle.doi ? (
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    rightIcon={<ExternalLink aria-hidden="true" />}
                  >
                    <a
                      href={buildDoiUrl(selectedArticle.doi)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Abrir DOI ({selectedArticle.doi})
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
