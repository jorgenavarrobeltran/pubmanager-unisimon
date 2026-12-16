'use client';

import { useMemo } from 'react';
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
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  DollarSign,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Label,
  METRIK_CHART_AXIS_TICK,
  METRIK_CHART_COLORS,
  METRIK_CHART_TOOLTIP_STYLE,
  MetrikKpiStrip,
  MetrikSectionCard,
  MetrikSegmentedBar,
  Progress,
  cn,
  type MetrikBadgeTone,
} from '@/components/ui/metrik-patterns';
import type {
  Apc2027ProjectionEvaluation,
  ApcAnnualPeriodMetrics,
  ApcFacultyProjection2027Row,
  ApcProjectionScenarioKey,
  ApcProjectionScenarioPreset,
  SavedApc2027ScenarioConfig,
} from '@/lib/apcAnalyticsAndProjection';

export interface ApcProjection2027TabProps {
  historicalPeriods: ApcAnnualPeriodMetrics[];
  presets: Record<
    Exclude<ApcProjectionScenarioKey, 'personalizado'>,
    ApcProjectionScenarioPreset
  >;
  activeScenarioKey: ApcProjectionScenarioKey;
  evaluation: Apc2027ProjectionEvaluation;
  savedOfficialConfig: {
    config: SavedApc2027ScenarioConfig;
    updatedBy?: string | null;
    updatedAt?: string | null;
  } | null;
  isDirtyFromOfficial: boolean;
  canEdit: boolean;
  savingOfficial: boolean;
  liveTrmSpot?: number | null;
  onSelectPreset: (
    key: Exclude<ApcProjectionScenarioKey, 'personalizado'>,
  ) => void;
  onChangeQuartileTarget: (q: 'Q1' | 'Q2' | 'Q3', nextValue: number) => void;
  onChangeProjectedTrm: (nextTrm: number) => void;
  onChangeEditorialInflationPct: (nextPct: number) => void;
  onChangeTargetBudget2027COP: (nextCop: number) => void;
  onRestoreOfficialOrBase: () => void;
  onSaveOfficial2027Scenario: () => void;
  onOpenInComparison: () => void;
}

export default function ApcProjection2027Tab({
  historicalPeriods,
  presets,
  activeScenarioKey,
  evaluation,
  savedOfficialConfig,
  isDirtyFromOfficial,
  canEdit,
  savingOfficial,
  liveTrmSpot,
  onSelectPreset,
  onChangeQuartileTarget,
  onChangeProjectedTrm,
  onChangeEditorialInflationPct,
  onChangeTargetBudget2027COP,
  onRestoreOfficialOrBase,
  onSaveOfficial2027Scenario,
  onOpenInComparison,
}: ApcProjection2027TabProps) {
  const trajectoryData = useMemo(
    () =>
      [...historicalPeriods, evaluation.syntheticPeriodMetrics].sort(
        (a, b) => a.year - b.year,
      ),
    [historicalPeriods, evaluation.syntheticPeriodMetrics],
  );

  const y2026 = useMemo(
    () => historicalPeriods.find((p) => p.year === 2026),
    [historicalPeriods],
  );

  const budgetBalanceTone: MetrikBadgeTone =
    evaluation.budgetVarianceCOP >= 0
      ? 'success'
      : evaluation.budgetExecutionPct <= 108
        ? 'warning'
        : 'danger';

  const savedDateLabel = useMemo(() => {
    const raw = savedOfficialConfig?.updatedAt;
    if (!raw) return null;
    const d = new Date(raw);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleDateString('es-CO', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    });
  }, [savedOfficialConfig]);

  const facultyColumns = useMemo<ColumnDef<ApcFacultyProjection2027Row>[]>(
    () => [
      {
        id: 'facultad',
        header: 'Facultad / Unidad Académica',
        accessorFn: (row) => row.facultad,
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5 text-left">
            <div className="font-semibold text-xs sm:text-sm text-fg break-words">
              {row.original.facultad}
            </div>
            <div className="font-mono text-[11px] text-fg-muted tabular-nums">
              Histórico 2024–2026: {row.original.historical2024_2026} art. (
              {row.original.sharePct}% del fondo) · 2026:{' '}
              {row.original.historical2026}
            </div>
          </div>
        ),
      },
      {
        id: 'proyectado_total',
        header: 'Proyectados 2027',
        accessorFn: (row) => row.projectedTotal,
        cell: ({ row }) => (
          <Badge tone="primary" size="sm" className="font-mono tabular-nums">
            {row.original.projectedTotal} art.
          </Badge>
        ),
      },
      {
        id: 'desglose_cuartiles',
        header: 'Cuartiles (Q1 · Q2 · Q3)',
        accessorFn: (row) => row.projectedQ1 * 100 + row.projectedQ2,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="flex flex-wrap items-center gap-1 tabular-nums">
              <Badge tone="success" size="sm" className="font-mono">
                {r.projectedQ1} Q1
              </Badge>
              <Badge tone="info" size="sm" className="font-mono">
                {r.projectedQ2} Q2
              </Badge>
              {r.projectedQ3 > 0 ? (
                <Badge tone="warning" size="sm" className="font-mono">
                  {r.projectedQ3} Q3
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'alto_impacto_fac',
        header: '% Q1 + Q2',
        accessorFn: (row) => row.projectedHighImpactPct,
        cell: ({ row }) => (
          <div className="flex items-center gap-2 min-w-0 sm:w-32 tabular-nums">
            <Progress
              value={Math.min(100, Math.max(0, row.original.projectedHighImpactPct))}
              tone="primary"
              className="flex-1"
            />
            <span className="font-mono text-xs font-semibold text-fg shrink-0">
              {row.original.projectedHighImpactPct}%
            </span>
          </div>
        ),
      },
      {
        id: 'inversion_estimada',
        header: 'Inversión Estimada 2027',
        accessorFn: (row) => row.projectedCOP,
        cell: ({ row }) => (
          <div className="sm:text-right space-y-0.5 tabular-nums sm:whitespace-nowrap">
            <div className="font-mono text-xs sm:text-sm font-semibold text-fg">
              $
              {(row.original.projectedCOP / 1_000_000).toLocaleString('es-CO', {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              })}
              M COP
            </div>
            <div className="font-mono text-[11px] text-fg-muted">
              ${row.original.projectedUSD.toLocaleString('es-CO')} USD
            </div>
          </div>
        ),
      },
    ],
    [],
  );

  const trmQuickOptions = useMemo(() => {
    const list: Array<{ label: string; val: number }> = [];
    if (liveTrmSpot && liveTrmSpot >= 2500) {
      list.push({
        label: `Spot $${Math.round(liveTrmSpot).toLocaleString('es-CO')}`,
        val: Math.round(liveTrmSpot),
      });
    }
    for (const v of [3550, 3700, 3900, 4100]) {
      if (!list.some((x) => Math.abs(x.val - v) < 25)) {
        list.push({ label: `$${v.toLocaleString('es-CO')}`, val: v });
      }
    }
    return list;
  }, [liveTrmSpot]);

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      {/* ─── 1. CABECERA DE GOBERNANZA Y META OFICIAL 2027 ────────────────── */}
      <MetrikSectionCard
        eyebrow="PLANEACIÓN ESTRATÉGICA · VIGENCIA FISCAL 2027"
        title={
          <div className="flex flex-wrap items-center gap-2">
            <span>Proyección de Artículos Financiados y Cuartiles 2027</span>
            {savedOfficialConfig && !isDirtyFromOfficial ? (
              <Badge tone="success" size="sm" dot>
                Meta Oficial 2027 Fijada
              </Badge>
            ) : isDirtyFromOfficial ? (
              <Badge tone="warning" size="sm" dot>
                Simulación en Vivo (Sin guardar)
              </Badge>
            ) : (
              <Badge tone="info" size="sm" dot>
                Modelo Estadístico en Vivo
              </Badge>
            )}
          </div>
        }
        description={
          savedOfficialConfig
            ? `Escenario institucional guardado por ${savedOfficialConfig.updatedBy || 'Coordinación APC'}${savedDateLabel ? ` (${savedDateLabel})` : ''}. Puedes simular variaciones libremente en pantalla.`
            : 'Proyección calculada con tendencia amortiguada (Holt 2024–2026), restricción 0 % en Q4 y tarifas internacionales reales en USD por cuartil.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              rightIcon={<ArrowRight className="size-3.5" aria-hidden="true" />}
              onClick={onOpenInComparison}
            >
              Comparar 2025 · 2026 · 2027
            </Button>
            {isDirtyFromOfficial ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<RotateCcw className="size-3.5" aria-hidden="true" />}
                onClick={onRestoreOfficialOrBase}
              >
                {savedOfficialConfig
                  ? 'Volver a Meta Oficial'
                  : 'Restaurar Base'}
              </Button>
            ) : null}
            {canEdit ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={savingOfficial}
                leftIcon={<Save className="size-3.5" aria-hidden="true" />}
                onClick={onSaveOfficial2027Scenario}
              >
                Guardar como Meta Oficial 2027
              </Button>
            ) : null}
          </div>
        }
        contentClassName="space-y-4"
      >
        {/* 5 KPIs Proyectados Principales (Total, Q1, Q2, Q3 e Inversión) */}
        <MetrikKpiStrip
          columns={5}
          items={[
            {
              id: 'proy-total-2027',
              label: 'Total Proyectado 2027',
              value: evaluation.totalProjected,
              badge: {
                text: `${evaluation.vs2026ArticlesDelta >= 0 ? '+' : ''}${evaluation.vs2026ArticlesDelta} vs. 2026 (${evaluation.vs2026ArticlesDeltaPct >= 0 ? '+' : ''}${evaluation.vs2026ArticlesDeltaPct}%)`,
                tone:
                  evaluation.vs2026ArticlesDelta >= 0 ? 'primary' : 'neutral',
              },
              hint: `Cierre 2026: ${y2026?.totalArticles ?? 87} artículos financiados`,
              icon: <BookOpen aria-hidden="true" />,
            },
            {
              id: 'proy-q1-2027',
              label: 'Proyectados Q1 (Top)',
              value: evaluation.q1Target,
              badge: {
                text: `${evaluation.q1Pct}%`,
                tone: 'success',
              },
              hint: `${evaluation.vs2026Q1Delta >= 0 ? '+' : ''}${evaluation.vs2026Q1Delta} vs. 2026 (${y2026?.q1Count ?? 47}) · $${(evaluation.q1TotalCOP / 1_000_000).toFixed(1)}M`,
              icon: <Award aria-hidden="true" />,
            },
            {
              id: 'proy-q2-2027',
              label: 'Proyectados Q2 (Alto)',
              value: evaluation.q2Target,
              badge: {
                text: `${evaluation.q2Pct}%`,
                tone: 'info',
              },
              hint: `${evaluation.vs2026Q2Delta >= 0 ? '+' : ''}${evaluation.vs2026Q2Delta} vs. 2026 (${y2026?.q2Count ?? 36}) · $${(evaluation.q2TotalCOP / 1_000_000).toFixed(1)}M`,
              icon: <TrendingUp aria-hidden="true" />,
            },
            {
              id: 'proy-q3-2027',
              label: 'Proyectados Q3 (Medio)',
              value: evaluation.q3Target,
              badge: {
                text: `${evaluation.q3Pct}%`,
                tone: 'warning',
              },
              hint: `Q4 = 0 por política · Alto impacto Q1+Q2: ${evaluation.highImpactPct}%`,
              icon: <ShieldCheck aria-hidden="true" />,
            },
            {
              id: 'proy-cop-2027',
              label: 'Presupuesto Estimado 2027',
              value: `$${(evaluation.projectedTotalCOP / 1_000_000).toLocaleString(
                'es-CO',
                {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                },
              )}M`,
              hint: `$${evaluation.projectedTotalUSD.toLocaleString('es-CO')} USD · Media $${(evaluation.weightedAvgArticleCOP / 1_000_000).toFixed(2)}M/art.`,
              icon: <Wallet aria-hidden="true" />,
            },
          ]}
        />
      </MetrikSectionCard>

      {/* ─── 2. ESCENARIOS ESTRATÉGICOS + SIMULADOR DE SUPUESTOS 2027 ─────── */}
      <MetrikSectionCard
        eyebrow="SIMULADOR DE ESCENARIOS Y VARIABLES MACROECONÓMICAS"
        title="Escenarios de Demanda Académica y Parámetros Financieros 2027"
        description="Selecciona uno de los tres escenarios estadísticos o ajusta manualmente los cupos Q1, Q2 y Q3, la TRM esperada y el techo de bolsa."
        contentClassName="space-y-5"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 min-w-0">
          {(['conservador', 'base', 'expansion'] as const).map((key) => {
            const p = presets[key];
            const isSelected = activeScenarioKey === key;
            return (
              <Card
                key={p.key}
                role="button"
                tabIndex={0}
                onClick={() => onSelectPreset(p.key)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectPreset(p.key);
                  }
                }}
                className={cn(
                  'rounded-xl border transition-colors duration-fast cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isSelected
                    ? 'border-primary bg-primary-soft/25'
                    : 'border-border bg-surface hover:bg-surface-muted/50',
                )}
              >
                <CardContent className="p-4 space-y-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-fg">
                      {p.label}
                    </span>
                    {isSelected ? (
                      <Badge tone="primary" size="sm" dot>
                        Activo
                      </Badge>
                    ) : null}
                  </div>

                  <div className="flex items-baseline justify-between gap-2 tabular-nums">
                    <div className="font-display text-2xl font-bold text-fg">
                      {p.totalArticles}{' '}
                      <span className="text-xs font-sans font-normal text-fg-muted">
                        artículos
                      </span>
                    </div>
                    <span className="font-mono text-xs font-semibold text-primary">
                      {p.highImpactPct}% Q1+Q2
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                    <Badge tone="success" size="sm" className="font-mono">
                      {p.q1Target} Q1
                    </Badge>
                    <Badge tone="info" size="sm" className="font-mono">
                      {p.q2Target} Q2
                    </Badge>
                    <Badge tone="warning" size="sm" className="font-mono">
                      {p.q3Target} Q3
                    </Badge>
                  </div>

                  <p className="text-xs text-fg-muted leading-relaxed">
                    {p.rationale}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Controles finos por Cuartil, TRM, Inflación Editorial y Bolsa 2027 */}
        <div className="rounded-xl border border-border bg-surface-muted/40 p-4 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-fg">
              <SlidersHorizontal
                className="size-4 text-primary shrink-0"
                aria-hidden="true"
              />
              <span>Calibración Fina de Metas 2027 («What-If»)</span>
            </div>
            {activeScenarioKey === 'personalizado' ? (
              <Badge tone="info" size="sm">
                Escenario Personalizado Activo
              </Badge>
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="proy-input-q1">Meta Artículos Q1</Label>
              <Input
                id="proy-input-q1"
                type="number"
                min={0}
                max={250}
                value={evaluation.q1Target}
                onChange={(e) =>
                  onChangeQuartileTarget('Q1', Number(e.target.value) || 0)
                }
                className="font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="proy-input-q2">Meta Artículos Q2</Label>
              <Input
                id="proy-input-q2"
                type="number"
                min={0}
                max={250}
                value={evaluation.q2Target}
                onChange={(e) =>
                  onChangeQuartileTarget('Q2', Number(e.target.value) || 0)
                }
                className="font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="proy-input-q3">Meta Artículos Q3</Label>
              <Input
                id="proy-input-q3"
                type="number"
                min={0}
                max={120}
                value={evaluation.q3Target}
                onChange={(e) =>
                  onChangeQuartileTarget('Q3', Number(e.target.value) || 0)
                }
                className="font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="proy-input-trm">TRM 2027 (COP/USD)</Label>
              <Input
                id="proy-input-trm"
                type="number"
                min={2500}
                max={7000}
                step={25}
                value={evaluation.projectedTrm}
                onChange={(e) =>
                  onChangeProjectedTrm(Number(e.target.value) || 3700)
                }
                className="font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="proy-input-inflation">
                Inflación APC USD (%)
              </Label>
              <Input
                id="proy-input-inflation"
                type="number"
                min={-10}
                max={20}
                step={0.5}
                value={evaluation.editorialInflationPct}
                onChange={(e) =>
                  onChangeEditorialInflationPct(Number(e.target.value) || 0)
                }
                className="font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="proy-input-budget">
                Bolsa Objetivo 2027 (COP)
              </Label>
              <Input
                id="proy-input-budget"
                type="number"
                min={100000000}
                step={10000000}
                value={evaluation.targetBudget2027COP}
                onChange={(e) =>
                  onChangeTargetBudget2027COP(Number(e.target.value) || 0)
                }
                className="font-mono tabular-nums"
              />
            </div>
          </div>

          {/* Atajos rápidos de TRM, Inflación y Techo de Bolsa */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 pt-1 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-fg-subtle mr-1">
                TRM rápida:
              </span>
              {trmQuickOptions.map((opt) => (
                <Button
                  key={opt.label}
                  type="button"
                  size="sm"
                  variant={
                    Math.abs(evaluation.projectedTrm - opt.val) < 10
                      ? 'secondary'
                      : 'outline'
                  }
                  onClick={() => onChangeProjectedTrm(opt.val)}
                  className="tabular-nums"
                >
                  {opt.label}
                </Button>
              ))}
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-fg-subtle ml-2 mr-1">
                Inflación USD:
              </span>
              {[
                { label: '0%', val: 0 },
                { label: '+3% STM', val: 3 },
                { label: '+5%', val: 5 },
              ].map((inf) => (
                <Button
                  key={inf.label}
                  type="button"
                  size="sm"
                  variant={
                    Math.abs(evaluation.editorialInflationPct - inf.val) < 0.1
                      ? 'secondary'
                      : 'outline'
                  }
                  onClick={() => onChangeEditorialInflationPct(inf.val)}
                  className="tabular-nums"
                >
                  {inf.label}
                </Button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-fg-subtle mr-1">
                Techo Bolsa:
              </span>
              {[700_000_000, 750_000_000, 800_000_000, 850_000_000].map((b) => (
                <Button
                  key={b}
                  type="button"
                  size="sm"
                  variant={
                    Math.abs(evaluation.targetBudget2027COP - b) < 1_000_000
                      ? 'secondary'
                      : 'outline'
                  }
                  onClick={() => onChangeTargetBudget2027COP(b)}
                  className="tabular-nums"
                >
                  ${b / 1_000_000}M
                </Button>
              ))}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() =>
                  onChangeTargetBudget2027COP(
                    Math.ceil(evaluation.projectedTotalCOP / 1_000_000) *
                      1_000_000,
                  )
                }
              >
                Igualar requerido
              </Button>
            </div>
          </div>
        </div>

        {/* Conciliación Presupuestal 2027: Bolsa Objetivo vs. Costo Proyectado por Cuartil */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
          <div className="rounded-xl border border-border bg-bg/60 p-4 space-y-3 min-w-0 tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] uppercase tracking-wider text-fg-subtle">
                Composición de la Inversión Proyectada 2027
              </span>
              <span className="font-mono text-xs font-bold text-fg">
                ${evaluation.projectedTotalCOP.toLocaleString('es-CO')} COP
              </span>
            </div>
            <MetrikSegmentedBar
              ariaLabel="Distribución de la inversión proyectada 2027 entre Q1, Q2 y Q3"
              segments={[
                {
                  id: 'p27-q1',
                  label: `Q1 (${evaluation.q1Target} art.)`,
                  value: evaluation.q1TotalCOP,
                  tone: 'success',
                  detail: `$${(evaluation.q1TotalCOP / 1_000_000).toFixed(1)}M`,
                },
                {
                  id: 'p27-q2',
                  label: `Q2 (${evaluation.q2Target} art.)`,
                  value: evaluation.q2TotalCOP,
                  tone: 'info',
                  detail: `$${(evaluation.q2TotalCOP / 1_000_000).toFixed(1)}M`,
                },
                ...(evaluation.q3Target > 0
                  ? [
                      {
                        id: 'p27-q3',
                        label: `Q3 (${evaluation.q3Target} art.)`,
                        value: evaluation.q3TotalCOP,
                        tone: 'warning' as const,
                        detail: `$${(evaluation.q3TotalCOP / 1_000_000).toFixed(1)}M`,
                      },
                    ]
                  : []),
              ]}
            />
            <div className="text-xs text-fg-muted flex flex-wrap items-center justify-between gap-2 pt-1">
              <span>
                Variación vs. cierre 2026 ($
                {((y2026?.totalCOP ?? 0) / 1_000_000).toFixed(1)}M):
              </span>
              <strong className="font-mono text-fg">
                {evaluation.vs2026TotalCOPDelta >= 0 ? '+' : '-'}$
                {Math.abs(evaluation.vs2026TotalCOPDelta / 1_000_000).toFixed(1)}
                M ({evaluation.vs2026TotalCOPDeltaPct >= 0 ? '+' : ''}
                {evaluation.vs2026TotalCOPDeltaPct}%)
              </strong>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-bg/60 p-4 space-y-2.5 min-w-0 tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] uppercase tracking-wider text-fg-subtle">
                Capacidad frente a Bolsa Objetivo ($
                {(evaluation.targetBudget2027COP / 1_000_000).toFixed(0)}M COP)
              </span>
              <Badge tone={budgetBalanceTone} size="sm" dot>
                {evaluation.budgetVarianceCOP >= 0
                  ? `Holgura +$${(evaluation.budgetVarianceCOP / 1_000_000).toFixed(1)}M`
                  : `Brecha -$${Math.abs(evaluation.budgetVarianceCOP / 1_000_000).toFixed(1)}M`}
              </Badge>
            </div>

            <Progress
              value={Math.min(100, Math.max(0, evaluation.budgetExecutionPct))}
              tone={
                evaluation.budgetExecutionPct > 100
                  ? 'danger'
                  : evaluation.budgetExecutionPct >= 90
                    ? 'warning'
                    : 'primary'
              }
            />

            <p className="text-xs text-fg-muted leading-relaxed">
              Con un techo de{' '}
              <strong className="font-mono text-fg">
                ${evaluation.targetBudget2027COP.toLocaleString('es-CO')} COP
              </strong>{' '}
              y ticket medio ponderado de{' '}
              <strong className="font-mono text-fg">
                ${(evaluation.weightedAvgArticleCOP / 1_000_000).toFixed(2)}M
              </strong>
              , la bolsa alcanza para financiar directamente{' '}
              <strong className="text-fg">
                {evaluation.financeableArticlesWithBudget} artículos
              </strong>
              {evaluation.articlesCapacityDelta < 0
                ? ` (${Math.abs(evaluation.articlesCapacityDelta)} artículos por cubrir vía adición presupuestal o convenios Read & Publish $0).`
                : ` (cubre el 100 % de los ${evaluation.totalProjected} artículos proyectados).`}
            </p>
          </div>
        </div>
      </MetrikSectionCard>

      {/* ─── 3. CURVA HISTÓRICA 2020–2026 + PROYECCIÓN 2027 Y TARIFAS USD ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-w-0">
        <div className="lg:col-span-2 min-w-0">
          <MetrikSectionCard
            eyebrow="CONTINUIDAD HISTÓRICA 2020–2027"
            title="Trayectoria de Artículos por Cuartil e Inversión ($M COP)"
            description="Empalme visual entre las 7 vigencias ejecutadas (2020–2026) y la meta proyectada para 2027."
          >
            <div className="h-64 sm:h-72 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={trajectoryData}
                  margin={{ top: 10, right: 12, left: -12, bottom: 4 }}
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
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tickLine={false}
                    axisLine={false}
                    tick={METRIK_CHART_AXIS_TICK}
                    unit="M"
                  />
                  <RechartsTooltip
                    contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                    formatter={(val, name) => {
                      const num = Number(val) || 0;
                      const label = String(name ?? '');
                      if (label.includes('Inversión')) {
                        return [`$${num.toLocaleString('es-CO')}M COP`, label];
                      }
                      return [`${num} artículos`, label];
                    }}
                  />
                  <Legend />
                  <Bar
                    yAxisId="left"
                    stackId="q"
                    dataKey="q1Count"
                    name="Q1"
                    fill={METRIK_CHART_COLORS.teal}
                    barSize={28}
                  />
                  <Bar
                    yAxisId="left"
                    stackId="q"
                    dataKey="q2Count"
                    name="Q2"
                    fill={METRIK_CHART_COLORS.blue}
                    barSize={28}
                  />
                  <Bar
                    yAxisId="left"
                    stackId="q"
                    dataKey="q3Count"
                    name="Q3"
                    fill={METRIK_CHART_COLORS.amber}
                    barSize={28}
                  />
                  <Bar
                    yAxisId="left"
                    stackId="q"
                    dataKey="q4AndScCount"
                    name="Q4 / S/C"
                    fill={METRIK_CHART_COLORS.slate}
                    radius={[4, 4, 0, 0]}
                    barSize={28}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="totalMillionsCOP"
                    name="Inversión ($M COP)"
                    stroke={METRIK_CHART_COLORS.coral}
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: METRIK_CHART_COLORS.coral }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </MetrikSectionCard>
        </div>

        <MetrikSectionCard
          eyebrow="COSTEO UNITARIO POR CUARTIL"
          title="Tarifas Base USD y Costo 2027"
          description="Anclaje sobre tarifas reales pagadas en 2025–2026"
          contentClassName="space-y-3"
        >
          {(
            [
              {
                q: 'Q1' as const,
                tone: 'success' as const,
                count: evaluation.q1Target,
                baseUsd: evaluation.baseTariffUSD.Q1,
                projUsd: evaluation.projectedUnitUSD.Q1,
                projCop: evaluation.projectedUnitCOP.Q1,
                subCop: evaluation.q1TotalCOP,
              },
              {
                q: 'Q2' as const,
                tone: 'info' as const,
                count: evaluation.q2Target,
                baseUsd: evaluation.baseTariffUSD.Q2,
                projUsd: evaluation.projectedUnitUSD.Q2,
                projCop: evaluation.projectedUnitCOP.Q2,
                subCop: evaluation.q2TotalCOP,
              },
              {
                q: 'Q3' as const,
                tone: 'warning' as const,
                count: evaluation.q3Target,
                baseUsd: evaluation.baseTariffUSD.Q3,
                projUsd: evaluation.projectedUnitUSD.Q3,
                projCop: evaluation.projectedUnitCOP.Q3,
                subCop: evaluation.q3TotalCOP,
              },
            ] as const
          ).map((item) => (
            <div
              key={item.q}
              className="rounded-xl border border-border bg-bg/60 p-3 space-y-1.5 tabular-nums"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge tone={item.tone} size="sm" className="font-mono">
                    {item.q}
                  </Badge>
                  <span className="text-xs font-semibold text-fg">
                    {item.count} artículos
                  </span>
                </div>
                <span className="font-mono text-xs font-bold text-fg">
                  ${(item.subCop / 1_000_000).toFixed(1)}M COP
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono text-fg-muted">
                <span>
                  Base ${item.baseUsd.toLocaleString('es-CO')} → 2027 $
                  {item.projUsd.toLocaleString('es-CO')} USD
                </span>
                <span>
                  Unit. ${(item.projCop / 1_000_000).toFixed(2)}M COP
                </span>
              </div>
            </div>
          ))}

          <div className="rounded-xl border border-border bg-surface-muted/50 p-3 text-xs text-fg-muted leading-relaxed tabular-nums">
            <div className="flex items-center gap-1.5 font-semibold text-fg mb-1">
              <DollarSign className="size-3.5 text-primary" aria-hidden="true" />
              <span>Fórmula transparente</span>
            </div>
            Tarifa media ponderada USD (70 % 2026 + 30 % 2025) ajustada por{' '}
            <strong className="font-mono text-fg">
              {evaluation.editorialInflationPct >= 0 ? '+' : ''}
              {evaluation.editorialInflationPct}%
            </strong>{' '}
            de inflación editorial STM y liquidada a{' '}
            <strong className="font-mono text-fg">
              ${evaluation.projectedTrm.toLocaleString('es-CO')} COP/USD
            </strong>
            .
          </div>
        </MetrikSectionCard>
      </div>

      {/* ─── 4. DISTRIBUCIÓN REFERENCIAL POR FACULTAD 2027 ────────────────── */}
      <MetrikSectionCard
        eyebrow="ASIGNACIÓN INDICATIVA POR UNIDAD ACADÉMICA"
        title="Distribución Proyectada 2027 por Facultad Oficial"
        description="Reparto entero exacto (método de Hamilton sobre participación real 2024–2026) que suma exactamente el total proyectado institucional."
        actions={
          <Badge tone="neutral" size="sm" className="font-mono tabular-nums">
            <Building2 className="size-3 mr-1" aria-hidden="true" />
            {evaluation.totalProjected} art. distribuidos
          </Badge>
        }
        contentClassName="space-y-4"
      >
        <MetrikDataTable
          stackOnMobile
          pageSize={10}
          hideToolbar
          columns={facultyColumns}
          data={evaluation.facultyRows}
        />

        <Alert
          tone="info"
          icon={<CheckCircle2 className="size-4" aria-hidden="true" />}
        >
          <AlertTitle className="font-display text-sm font-semibold">
            Nota Metodológica de Planeación 2027
          </AlertTitle>
          <AlertDescription className="text-xs leading-relaxed">
            La distribución por facultad es una referencia técnica basada en la
            demanda efectiva del trienio 2024–2026; el Fondo Institucional APC
            opera por mérito y elegibilidad editorial en tiempo real (Q1–Q3 con
            verificación previa del Escudo Anti-Pérdida en Scopus y DOAJ).
          </AlertDescription>
        </Alert>
      </MetrikSectionCard>
    </div>
  );
}
