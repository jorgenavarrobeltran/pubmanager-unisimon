'use client';

import { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  BarChart3,
  CalendarRange,
  DollarSign,
  Layers,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  ChipSelector,
  Label,
  METRIK_CHART_AXIS_TICK,
  METRIK_CHART_COLORS,
  METRIK_CHART_TOOLTIP_STYLE,
  MetrikKpiStrip,
  MetrikSectionCard,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cn,
  type ChipOption,
  type MetrikBadgeTone,
} from '@/components/ui/metrik-patterns';
import {
  PROJECTION_YEAR_2027,
  buildMultiYearComparisonRows,
  type ApcAnnualPeriodMetrics,
  type ComparisonDeltaTone,
  type MultiYearComparisonMatrixRow,
} from '@/lib/apcAnalyticsAndProjection';

type QuartileChartMode = 'count' | 'share' | 'cop';

export interface ApcYearComparisonTabProps {
  historicalPeriods: ApcAnnualPeriodMetrics[];
  projected2027Period: ApcAnnualPeriodMetrics;
  selectedComparisonYears: string[];
  onChangeComparisonYears: (years: string[]) => void;
  comparisonFaculty: string;
  onChangeComparisonFaculty: (fac: string) => void;
  availableFaculties: string[];
  onDrillDownQuartileYear?: (year: number, quartile?: string) => void;
  onJumpToProjectionTab?: () => void;
}

const QUARTILE_FILLS = {
  Q1: METRIK_CHART_COLORS.teal,
  Q2: METRIK_CHART_COLORS.blue,
  Q3: METRIK_CHART_COLORS.amber,
  Q4_SC: METRIK_CHART_COLORS.coral,
} as const;

function getDeltaBadgeTone(tone: ComparisonDeltaTone): MetrikBadgeTone {
  if (tone === 'positive') return 'success';
  if (tone === 'negative') return 'danger';
  if (tone === 'info') return 'info';
  return 'neutral';
}

export default function ApcYearComparisonTab({
  historicalPeriods,
  projected2027Period,
  selectedComparisonYears,
  onChangeComparisonYears,
  comparisonFaculty,
  onChangeComparisonFaculty,
  availableFaculties,
  onDrillDownQuartileYear,
  onJumpToProjectionTab,
}: ApcYearComparisonTabProps) {
  const [quartileChartMode, setQuartileChartMode] =
    useState<QuartileChartMode>('count');

  const allAvailablePeriods = useMemo(
    () =>
      [...historicalPeriods, projected2027Period].sort(
        (a, b) => a.year - b.year,
      ),
    [historicalPeriods, projected2027Period],
  );

  const chipOptions = useMemo<ChipOption[]>(
    () =>
      allAvailablePeriods.map((p) => ({
        value: p.periodKey,
        label: p.isProjectedPeriod
          ? `${p.year} · Proyectado (${p.totalArticles})`
          : `${p.year} (${p.totalArticles})`,
      })),
    [allAvailablePeriods],
  );

  const selectedPeriodsSorted = useMemo(() => {
    const chosen = new Set(selectedComparisonYears);
    const filtered = allAvailablePeriods.filter((p) => chosen.has(p.periodKey));
    if (filtered.length > 0) return filtered;
    return allAvailablePeriods.filter(
      (p) => p.year === 2025 || p.year === 2026,
    );
  }, [allAvailablePeriods, selectedComparisonYears]);

  const firstPeriod = selectedPeriodsSorted[0];
  const lastPeriod = selectedPeriodsSorted[selectedPeriodsSorted.length - 1];
  const hasMultiplePeriods = selectedPeriodsSorted.length >= 2;
  const includesProjected2027 = selectedPeriodsSorted.some(
    (p) => p.year === PROJECTION_YEAR_2027,
  );

  const comparisonRows = useMemo(
    () => buildMultiYearComparisonRows(selectedPeriodsSorted),
    [selectedPeriodsSorted],
  );

  const handleApplyPreset = (years: number[]) => {
    onChangeComparisonYears(years.map(String));
  };

  /* ─── KPIs Comparativos (Periodo Inicial → Periodo Final) ──────────────── */

  const volumeDelta =
    firstPeriod && lastPeriod
      ? lastPeriod.totalArticles - firstPeriod.totalArticles
      : 0;
  const volumeDeltaPct =
    firstPeriod && lastPeriod && firstPeriod.totalArticles > 0
      ? Math.round(
          ((lastPeriod.totalArticles - firstPeriod.totalArticles) /
            firstPeriod.totalArticles) *
            1000,
        ) / 10
      : 0;
  const highImpactDeltaPp =
    firstPeriod && lastPeriod
      ? Math.round(
          (lastPeriod.highImpactPct - firstPeriod.highImpactPct) * 10,
        ) / 10
      : 0;
  const copDeltaM =
    firstPeriod && lastPeriod
      ? Math.round(
          ((lastPeriod.totalCOP - firstPeriod.totalCOP) / 1_000_000) * 10,
        ) / 10
      : 0;

  /* ─── Columnas: Tabla Desagregada de Cuartiles por Año ─────────────────── */

  const quartileTableColumns = useMemo<
    ColumnDef<ApcAnnualPeriodMetrics>[]
  >(() => {
    return [
      {
        id: 'vigencia',
        header: 'Vigencia',
        accessorFn: (row) => row.year,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
              <span className="font-display font-bold text-sm text-fg">
                {r.year}
              </span>
              {r.isProjectedPeriod ? (
                <Badge tone="info" size="sm" dot>
                  Proyectado
                </Badge>
              ) : r.year === 2026 ? (
                <Badge tone="primary" size="sm" dot>
                  Vigente
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'total_articulos',
        header: 'Total Financiados',
        accessorFn: (row) => row.totalArticles,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="tabular-nums">
              {!r.isProjectedPeriod && onDrillDownQuartileYear ? (
                <button
                  type="button"
                  onClick={() => onDrillDownQuartileYear(r.year)}
                  className="inline-flex items-center gap-1 font-mono text-xs sm:text-sm font-bold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                >
                  <span>{r.totalArticles} art.</span>
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </button>
              ) : (
                <span className="font-mono text-xs sm:text-sm font-bold text-fg">
                  {r.totalArticles} art.
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: 'q1',
        header: 'Cuartil Q1',
        accessorFn: (row) => row.q1Count,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="space-y-0.5 tabular-nums">
              <div className="flex items-center gap-1.5">
                {!r.isProjectedPeriod &&
                r.q1Count > 0 &&
                onDrillDownQuartileYear ? (
                  <button
                    type="button"
                    onClick={() => onDrillDownQuartileYear(r.year, 'Q1')}
                    className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full"
                  >
                    <Badge tone="success" size="sm" className="font-mono">
                      {r.q1Count} Q1 ({r.q1Pct}%)
                    </Badge>
                  </button>
                ) : (
                  <Badge tone="success" size="sm" className="font-mono">
                    {r.q1Count} Q1 ({r.q1Pct}%)
                  </Badge>
                )}
              </div>
              <div className="font-mono text-[11px] text-fg-muted">
                ${r.q1MillionsCOP.toLocaleString('es-CO')}M COP
              </div>
            </div>
          );
        },
      },
      {
        id: 'q2',
        header: 'Cuartil Q2',
        accessorFn: (row) => row.q2Count,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="space-y-0.5 tabular-nums">
              <div className="flex items-center gap-1.5">
                {!r.isProjectedPeriod &&
                r.q2Count > 0 &&
                onDrillDownQuartileYear ? (
                  <button
                    type="button"
                    onClick={() => onDrillDownQuartileYear(r.year, 'Q2')}
                    className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full"
                  >
                    <Badge tone="info" size="sm" className="font-mono">
                      {r.q2Count} Q2 ({r.q2Pct}%)
                    </Badge>
                  </button>
                ) : (
                  <Badge tone="info" size="sm" className="font-mono">
                    {r.q2Count} Q2 ({r.q2Pct}%)
                  </Badge>
                )}
              </div>
              <div className="font-mono text-[11px] text-fg-muted">
                ${r.q2MillionsCOP.toLocaleString('es-CO')}M COP
              </div>
            </div>
          );
        },
      },
      {
        id: 'q3',
        header: 'Cuartil Q3',
        accessorFn: (row) => row.q3Count,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="space-y-0.5 tabular-nums">
              <div className="flex items-center gap-1.5">
                {!r.isProjectedPeriod &&
                r.q3Count > 0 &&
                onDrillDownQuartileYear ? (
                  <button
                    type="button"
                    onClick={() => onDrillDownQuartileYear(r.year, 'Q3')}
                    className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full"
                  >
                    <Badge tone="warning" size="sm" className="font-mono">
                      {r.q3Count} Q3 ({r.q3Pct}%)
                    </Badge>
                  </button>
                ) : (
                  <Badge tone="warning" size="sm" className="font-mono">
                    {r.q3Count} Q3 ({r.q3Pct}%)
                  </Badge>
                )}
              </div>
              <div className="font-mono text-[11px] text-fg-muted">
                ${r.q3MillionsCOP.toLocaleString('es-CO')}M COP
              </div>
            </div>
          );
        },
      },
      {
        id: 'q4_sc',
        header: 'Q4 y S/C',
        accessorFn: (row) => row.q4AndScCount,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="space-y-0.5 tabular-nums">
              <Badge
                tone={r.q4AndScCount === 0 ? 'neutral' : 'accent'}
                size="sm"
                className="font-mono"
              >
                {r.q4AndScCount} ({r.q4AndScPct}%)
              </Badge>
              <div className="font-mono text-[11px] text-fg-subtle">
                {r.q4AndScCount > 0
                  ? `${r.q4Count} Q4 · ${r.scCount} S/C`
                  : 'Restringido'}
              </div>
            </div>
          );
        },
      },
      {
        id: 'alto_impacto',
        header: '% Alto Impacto (Q1+Q2)',
        accessorFn: (row) => row.highImpactPct,
        cell: ({ row }) => {
          const pct = row.original.highImpactPct;
          const tone = pct >= 90 ? 'success' : pct >= 75 ? 'primary' : 'warning';
          return (
            <div className="flex items-center gap-2 min-w-0 sm:w-36 tabular-nums">
              <Progress
                value={Math.min(100, Math.max(0, pct))}
                tone={tone}
                className="flex-1"
              />
              <span className="font-mono text-xs font-bold text-fg shrink-0">
                {pct.toLocaleString('es-CO')}%
              </span>
            </div>
          );
        },
      },
      {
        id: 'inversion_cop',
        header: 'Inversión y Ticket Q1',
        accessorFn: (row) => row.totalCOP,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="sm:text-right space-y-0.5 tabular-nums sm:whitespace-nowrap">
              <div className="font-mono text-xs sm:text-sm font-semibold text-fg">
                ${r.totalMillionsCOP.toLocaleString('es-CO')}M COP
              </div>
              <div className="font-mono text-[11px] text-fg-muted">
                Q1 medio: $
                {(r.q1AvgCOP / 1_000_000).toLocaleString('es-CO', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
                M · TRM ${r.effectiveTrmCOP.toLocaleString('es-CO')}
              </div>
            </div>
          );
        },
      },
    ];
  }, [onDrillDownQuartileYear]);

  /* ─── Columnas Dinámicas: Matriz Comparativa Lado a Lado ───────────────── */

  const matrixColumns = useMemo<
    ColumnDef<MultiYearComparisonMatrixRow>[]
  >(() => {
    const periodCols: ColumnDef<MultiYearComparisonMatrixRow>[] =
      selectedPeriodsSorted.map((p) => ({
        id: `ano_${p.periodKey}`,
        header: p.shortLabel,
        accessorFn: (row) => row.valuesByPeriod[p.periodKey]?.rawValue ?? 0,
        cell: ({ row }) => {
          const cell = row.original.valuesByPeriod[p.periodKey];
          if (!cell) return <span className="text-fg-subtle">—</span>;
          return (
            <div
              className={cn(
                'sm:text-right space-y-0.5 tabular-nums sm:whitespace-nowrap',
                cell.isProjected && 'rounded-md bg-info-soft/35 px-2 py-1',
              )}
            >
              <div
                className={cn(
                  'font-mono text-xs sm:text-sm font-semibold',
                  cell.isProjected ? 'text-info' : 'text-fg',
                )}
              >
                {cell.formatted}
              </div>
              {cell.secondary ? (
                <div className="font-mono text-[10.5px] text-fg-muted">
                  {cell.secondary}
                </div>
              ) : null}
            </div>
          );
        },
      }));

    const deltaHeader =
      hasMultiplePeriods && firstPeriod && lastPeriod
        ? `Variación (${firstPeriod.year} → ${lastPeriod.shortLabel})`
        : 'Variación';

    return [
      {
        id: 'indicador',
        header: 'Indicador Comparado',
        accessorFn: (row) => row.metricLabel,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0 space-y-0.5 text-left">
              <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                {r.category}
              </div>
              <div className="font-semibold text-xs sm:text-sm text-fg break-words">
                {r.metricLabel}
              </div>
              {r.metricHint ? (
                <div className="text-[11px] text-fg-muted">{r.metricHint}</div>
              ) : null}
            </div>
          );
        },
      },
      ...periodCols,
      {
        id: 'variacion',
        header: deltaHeader,
        accessorFn: (row) => row.deltaRaw,
        cell: ({ row }) => {
          const r = row.original;
          if (!hasMultiplePeriods) {
            return (
              <span className="text-xs text-fg-subtle">
                Elige 2+ periodos
              </span>
            );
          }
          return (
            <div className="sm:text-right space-y-1 tabular-nums sm:whitespace-nowrap">
              <div>
                <Badge
                  tone={getDeltaBadgeTone(r.deltaTone)}
                  size="sm"
                  className="font-mono"
                >
                  {r.deltaFormatted}
                </Badge>
              </div>
              {r.deltaSecondary ? (
                <div className="font-mono text-[10.5px] text-fg-muted">
                  {r.deltaSecondary}
                </div>
              ) : null}
            </div>
          );
        },
      },
    ];
  }, [selectedPeriodsSorted, hasMultiplePeriods, firstPeriod, lastPeriod]);

  const comparisonResetKey = `${selectedPeriodsSorted.map((p) => p.periodKey).join(',')}::${comparisonFaculty}`;

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      {/* ─── 1. PANEL DE SELECCIÓN DE PERIODOS A COMPARAR ─────────────────── */}
      <MetrikSectionCard
        eyebrow="COMPARADOR INTERANUAL MULTI-PERIODO"
        title="Selección de Vigencias a Contrastar Lado a Lado"
        description="Elige dos o más años (incluyendo la proyección 2027) para comparar volumen, cuartiles SCImago, ejecución financiera y efecto cambiario."
        actions={
          includesProjected2027 && onJumpToProjectionTab ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              rightIcon={<ArrowRight className="size-3.5" aria-hidden="true" />}
              onClick={onJumpToProjectionTab}
            >
              Ajustar supuestos 2027
            </Button>
          ) : null
        }
        contentClassName="space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 min-w-0">
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                Periodos Activos ({selectedPeriodsSorted.length} seleccionados)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleApplyPreset([2025, 2026])}
                >
                  Bienio 2025–2026
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleApplyPreset([2024, 2025, 2026])}
                >
                  Trienio 2024–2026
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleApplyPreset([2025, 2026, 2027])}
                >
                  2025 · 2026 · 2027 Proy.
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    handleApplyPreset([2020, 2021, 2022, 2023, 2024, 2025, 2026])
                  }
                >
                  Histórico 2020–2026
                </Button>
              </div>
            </div>

            <ChipSelector
              options={chipOptions}
              value={selectedPeriodsSorted.map((p) => p.periodKey)}
              onValueChange={onChangeComparisonYears}
              allowEmpty={false}
            />
          </div>

          <div className="w-full lg:w-72 space-y-1.5 shrink-0 min-w-0">
            <Label htmlFor="apc-comparison-faculty">
              Alcance por Facultad
            </Label>
            <Select
              value={comparisonFaculty}
              onValueChange={onChangeComparisonFaculty}
            >
              <SelectTrigger id="apc-comparison-faculty">
                <SelectValue placeholder="Consolidado Institucional" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  Consolidado Institucional (Todas)
                </SelectItem>
                {availableFaculties.map((f) => (
                  <SelectItem key={f} value={f}>
                    {f}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {!hasMultiplePeriods ? (
          <Alert
            tone="warning"
            icon={<CalendarRange className="size-4" aria-hidden="true" />}
          >
            <AlertTitle className="font-display text-sm font-semibold">
              Selecciona al menos un segundo año para calcular variaciones
            </AlertTitle>
            <AlertDescription className="text-xs">
              Activa otra píldora de vigencia arriba para habilitar las tasas de
              cambio interanuales (deltas en artículos, puntos porcentuales de
              alto impacto y ejecución en pesos/dólares).
            </AlertDescription>
          </Alert>
        ) : null}
      </MetrikSectionCard>

      {/* ─── 2. TIRA DE SÍNTESIS COMPARATIVA ENTRE EXTREMOS ───────────────── */}
      {firstPeriod && lastPeriod ? (
        <MetrikKpiStrip
          columns={4}
          items={[
            {
              id: 'cmp-volumen',
              label: `Artículos (${firstPeriod.year} → ${lastPeriod.shortLabel})`,
              value: hasMultiplePeriods
                ? `${firstPeriod.totalArticles} → ${lastPeriod.totalArticles}`
                : `${firstPeriod.totalArticles}`,
              badge: hasMultiplePeriods
                ? {
                    text: `${volumeDelta >= 0 ? '+' : ''}${volumeDelta} (${volumeDeltaPct >= 0 ? '+' : ''}${volumeDeltaPct}%)`,
                    tone: volumeDelta >= 0 ? 'success' : 'danger',
                  }
                : undefined,
              hint:
                comparisonFaculty === 'all'
                  ? 'Total financiados por vigencia'
                  : `Filtrado: ${comparisonFaculty}`,
              icon: <TrendingUp aria-hidden="true" />,
            },
            {
              id: 'cmp-q1q2',
              label: 'Calidad Q1 + Q2',
              value: hasMultiplePeriods
                ? `${firstPeriod.highImpactPct}% → ${lastPeriod.highImpactPct}%`
                : `${firstPeriod.highImpactPct}%`,
              badge: hasMultiplePeriods
                ? {
                    text: `${highImpactDeltaPp >= 0 ? '+' : ''}${highImpactDeltaPp} pp`,
                    tone: highImpactDeltaPp >= 0 ? 'success' : 'warning',
                  }
                : undefined,
              hint: `Q1 en ${lastPeriod.shortLabel}: ${lastPeriod.q1Count} art. (${lastPeriod.q1Pct}%)`,
              icon: <Award aria-hidden="true" />,
            },
            {
              id: 'cmp-inversion',
              label: 'Inversión Ejecutada (COP)',
              value: hasMultiplePeriods
                ? `$${firstPeriod.totalMillionsCOP}M → $${lastPeriod.totalMillionsCOP}M`
                : `$${firstPeriod.totalMillionsCOP}M`,
              badge: hasMultiplePeriods
                ? {
                    text: `${copDeltaM >= 0 ? '+' : '-'}$${Math.abs(copDeltaM)}M`,
                    tone: 'info',
                  }
                : undefined,
              hint: `Divisa eq.: $${firstPeriod.totalUSD.toLocaleString('es-CO')} → $${lastPeriod.totalUSD.toLocaleString('es-CO')} USD`,
              icon: <DollarSign aria-hidden="true" />,
            },
            {
              id: 'cmp-trm',
              label: 'TRM Media y Ticket Unitario',
              value: hasMultiplePeriods
                ? `$${firstPeriod.effectiveTrmCOP.toLocaleString('es-CO')} → $${lastPeriod.effectiveTrmCOP.toLocaleString('es-CO')}`
                : `$${firstPeriod.effectiveTrmCOP.toLocaleString('es-CO')}`,
              hint: `Ticket medio: $${(firstPeriod.avgCostCOP / 1_000_000).toFixed(2)}M → $${(lastPeriod.avgCostCOP / 1_000_000).toFixed(2)}M COP`,
              icon: <Layers aria-hidden="true" />,
            },
          ]}
        />
      ) : null}

      {/* ─── 3. DESAGREGACIÓN DE CUARTILES POR AÑOS (GRÁFICO + TABLA) ─────── */}
      <MetrikSectionCard
        eyebrow="EVOLUCIÓN DE CALIDAD SCIMAGO POR VIGENCIA"
        title="Desagregación de Cuartiles (Q1, Q2, Q3 y Q4) por Año"
        description="Composición anual de los artículos financiados por cuartil en volumen, participación porcentual e inversión monetaria."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={quartileChartMode === 'count' ? 'secondary' : 'outline'}
              leftIcon={<BarChart3 className="size-3.5" aria-hidden="true" />}
              onClick={() => setQuartileChartMode('count')}
            >
              Artículos (N)
            </Button>
            <Button
              type="button"
              size="sm"
              variant={quartileChartMode === 'share' ? 'secondary' : 'outline'}
              onClick={() => setQuartileChartMode('share')}
            >
              Participación (%)
            </Button>
            <Button
              type="button"
              size="sm"
              variant={quartileChartMode === 'cop' ? 'secondary' : 'outline'}
              onClick={() => setQuartileChartMode('cop')}
            >
              Inversión ($M COP)
            </Button>
          </div>
        }
        contentClassName="space-y-5"
      >
        <div className="h-64 sm:h-80 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={selectedPeriodsSorted}
              margin={{ top: 10, right: 12, left: -10, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke={METRIK_CHART_COLORS.border}
              />
              <XAxis
                dataKey="shortLabel"
                tickLine={false}
                axisLine={false}
                tick={METRIK_CHART_AXIS_TICK}
              />
              <YAxis
                yAxisId="left"
                tickLine={false}
                axisLine={false}
                tick={METRIK_CHART_AXIS_TICK}
                domain={quartileChartMode === 'share' ? [0, 100] : ['auto', 'auto']}
                unit={
                  quartileChartMode === 'share'
                    ? '%'
                    : quartileChartMode === 'cop'
                      ? 'M'
                      : undefined
                }
              />
              {quartileChartMode === 'count' ? (
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tickLine={false}
                  axisLine={false}
                  tick={METRIK_CHART_AXIS_TICK}
                  domain={[0, 100]}
                  unit="%"
                />
              ) : null}
              <RechartsTooltip
                contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                formatter={(val, name) => {
                  const num = Number(val) || 0;
                  const label = String(name ?? '');
                  if (label.includes('%')) {
                    return [`${num.toLocaleString('es-CO')}%`, label];
                  }
                  if (quartileChartMode === 'share') {
                    return [`${num.toLocaleString('es-CO')}%`, label];
                  }
                  if (quartileChartMode === 'cop') {
                    return [`$${num.toLocaleString('es-CO')}M COP`, label];
                  }
                  return [`${num.toLocaleString('es-CO')} artículos`, label];
                }}
              />
              <Legend />
              <Bar
                yAxisId="left"
                stackId="quartiles"
                dataKey={
                  quartileChartMode === 'share'
                    ? 'q1Pct'
                    : quartileChartMode === 'cop'
                      ? 'q1MillionsCOP'
                      : 'q1Count'
                }
                name="Cuartil Q1 (Top)"
                fill={QUARTILE_FILLS.Q1}
                barSize={38}
              />
              <Bar
                yAxisId="left"
                stackId="quartiles"
                dataKey={
                  quartileChartMode === 'share'
                    ? 'q2Pct'
                    : quartileChartMode === 'cop'
                      ? 'q2MillionsCOP'
                      : 'q2Count'
                }
                name="Cuartil Q2 (Alto)"
                fill={QUARTILE_FILLS.Q2}
                barSize={38}
              />
              <Bar
                yAxisId="left"
                stackId="quartiles"
                dataKey={
                  quartileChartMode === 'share'
                    ? 'q3Pct'
                    : quartileChartMode === 'cop'
                      ? 'q3MillionsCOP'
                      : 'q3Count'
                }
                name="Cuartil Q3 (Medio)"
                fill={QUARTILE_FILLS.Q3}
                barSize={38}
              />
              <Bar
                yAxisId="left"
                stackId="quartiles"
                dataKey={
                  quartileChartMode === 'share'
                    ? 'q4AndScPct'
                    : quartileChartMode === 'cop'
                      ? 'q4AndScMillionsCOP'
                      : 'q4AndScCount'
                }
                name="Q4 / Sin Clasificar"
                fill={QUARTILE_FILLS.Q4_SC}
                radius={[5, 5, 0, 0]}
                barSize={38}
              />
              {quartileChartMode === 'count' ? (
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="highImpactPct"
                  name="% Alto Impacto (Q1+Q2)"
                  stroke={METRIK_CHART_COLORS.coral}
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: METRIK_CHART_COLORS.coral }}
                />
              ) : null}
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <MetrikDataTable
          stackOnMobile
          pageSize={10}
          hideToolbar
          resetKey={comparisonResetKey}
          columns={quartileTableColumns}
          data={selectedPeriodsSorted}
        />
      </MetrikSectionCard>

      {/* ─── 4. MATRIZ COMPARATIVA MULTI-AÑO LADO A LADO ──────────────────── */}
      <MetrikSectionCard
        eyebrow="CONTRASTE INTEGRAL DE INDICADORES"
        title="Matriz Comparativa de Métricas por Vigencia"
        description="Comparación transversal de producción, cuartiles, ejecución presupuestal, gasto real en dólares (USD) y retorno Scopus."
        contentClassName="space-y-4"
      >
        <MetrikDataTable
          stackOnMobile
          pageSize={20}
          resetKey={comparisonResetKey}
          columns={matrixColumns}
          data={comparisonRows}
          searchFn={(row, q) =>
            `${row.category} ${row.metricLabel} ${row.metricHint || ''}`
              .toLowerCase()
              .includes(q)
          }
          searchPlaceholder="Filtrar métrica (ej. Q1, TRM, USD, Scopus, Bolsa)..."
          searchAriaLabel="Buscar indicador en la matriz comparativa por años"
        />

        {hasMultiplePeriods && firstPeriod && lastPeriod ? (
          <Alert
            tone="info"
            icon={<Sparkles className="size-4" aria-hidden="true" />}
          >
            <AlertTitle className="font-display text-sm font-semibold">
              Lectura Ejecutiva ({firstPeriod.year} vs. {lastPeriod.shortLabel})
            </AlertTitle>
            <AlertDescription className="text-xs leading-relaxed tabular-nums space-y-1">
              <p>
                Entre <strong className="text-fg">{firstPeriod.year}</strong> y{' '}
                <strong className="text-fg">{lastPeriod.shortLabel}</strong>, los
                artículos financiados pasaron de{' '}
                <strong className="text-fg">{firstPeriod.totalArticles}</strong>{' '}
                a <strong className="text-fg">{lastPeriod.totalArticles}</strong>{' '}
                ({volumeDelta >= 0 ? '+' : ''}
                {volumeDelta} art.), mientras que la proporción de alto impacto{' '}
                <strong className="text-fg">Q1 + Q2</strong> evolucionó del{' '}
                <strong className="text-fg">{firstPeriod.highImpactPct}%</strong>{' '}
                al <strong className="text-fg">{lastPeriod.highImpactPct}%</strong>{' '}
                ({lastPeriod.q1Count} Q1 y {lastPeriod.q2Count} Q2 en{' '}
                {lastPeriod.shortLabel}).
              </p>
              <p>
                En términos cambiarios, la inversión equivalente en divisa pasó
                de{' '}
                <strong className="text-fg">
                  ${firstPeriod.totalUSD.toLocaleString('es-CO')} USD
                </strong>{' '}
                (TRM media ${firstPeriod.effectiveTrmCOP.toLocaleString('es-CO')})
                a{' '}
                <strong className="text-fg">
                  ${lastPeriod.totalUSD.toLocaleString('es-CO')} USD
                </strong>{' '}
                (TRM media ${lastPeriod.effectiveTrmCOP.toLocaleString('es-CO')}
                ), explicando la relación entre volumen financiado y desembolso
                en pesos (${firstPeriod.totalMillionsCOP}M vs. $
                {lastPeriod.totalMillionsCOP}M COP).
              </p>
            </AlertDescription>
          </Alert>
        ) : null}
      </MetrikSectionCard>
    </div>
  );
}
