'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  ExternalLink,
  GraduationCap,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  MetrikDataTable,
  type ColumnDef,
} from '@/components/ui/metrik-data-table';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikLoadingState,
  MetrikSectionCard,
  cn,
  type MetrikBadgeTone,
} from '@/components/ui/metrik-patterns';

interface MetricRow {
  id: string;
  journal_id: string;
  journal_name: string;
  year: number;
  sjr: number | null;
  cite_score: number | null;
  impact_factor: number | null;
  h_index: number | null;
}

interface ScholarJournalRow {
  journalId: string;
  journalName: string;
  hIndexTotal: number;
  hIndexRecent: number;
  i10Total: number;
  citationsTotal: number;
  citationsRecent: number;
  sinceLabel?: string;
  scholarUrl?: string;
}

interface RawMetricQueryRow {
  journal_id: string;
  year: number | string;
  sjr: number | string | null;
  cite_score: number | string | null;
  impact_factor: number | string | null;
  h_index: number | string | null;
  journals?: { name?: string } | Array<{ name?: string }> | null;
}

interface RawScholarEntry {
  journalId?: string;
  journalName?: string;
  hIndexTotal?: number;
  hIndexRecent?: number;
  i10Total?: number;
  citationsTotal?: number;
  citationsRecent?: number;
  sinceLabel?: string;
  scholarUrl?: string;
}

type MetricKey = 'sjr' | 'cite_score' | 'impact_factor' | 'h_index';

interface MetricDefinition {
  key: MetricKey;
  label: string;
  description: string;
  strokeToken: string;
  fillToken: string;
  valueClass: string;
  dotClass: string;
  badgeTone: MetrikBadgeTone;
}

const METRIC_DEFS: readonly MetricDefinition[] = [
  {
    key: 'sjr',
    label: 'SJR',
    description: 'SCImago Journal Rank',
    strokeToken: 'var(--metrik-teal-500)',
    fillToken: 'var(--metrik-teal-100)',
    valueClass: 'text-primary',
    dotClass: 'bg-primary',
    badgeTone: 'primary',
  },
  {
    key: 'cite_score',
    label: 'CiteScore',
    description: 'Scopus CiteScore',
    strokeToken: 'var(--metrik-blue-500)',
    fillToken: 'var(--metrik-blue-100)',
    valueClass: 'text-info',
    dotClass: 'bg-info',
    badgeTone: 'info',
  },
  {
    key: 'impact_factor',
    label: 'Factor de Impacto',
    description: 'Journal Impact Factor',
    strokeToken: 'var(--metrik-amber-500)',
    fillToken: 'var(--metrik-warning-soft)',
    valueClass: 'text-warning',
    dotClass: 'bg-warning',
    badgeTone: 'warning',
  },
  {
    key: 'h_index',
    label: 'Índice H',
    description: 'Índice H citacional',
    strokeToken: 'var(--metrik-coral-500)',
    fillToken: 'var(--metrik-coral-100)',
    valueClass: 'text-accent',
    dotClass: 'bg-accent',
    badgeTone: 'accent',
  },
] as const;

interface SparklineValue {
  year: number;
  val: number;
}

interface SparklineProps {
  values: SparklineValue[];
  minYear: number;
  maxYear: number;
  max: number;
  strokeToken?: string;
  fillToken?: string;
}

function Sparkline({
  values,
  minYear,
  maxYear,
  max,
  strokeToken = 'var(--metrik-teal-500)',
  fillToken = 'var(--metrik-teal-100)',
}: SparklineProps) {
  if (values.length === 0) {
    return <span className="font-mono text-xs text-fg-subtle">—</span>;
  }

  const w = 140;
  const h = 38;
  const padX = 5;
  const padY = 5;
  const safeMax = max > 0 ? max : 1;
  const yearRange = maxYear - minYear || 1;

  const points = values.map((v) => ({
    x:
      values.length === 1 && maxYear === minYear
        ? w / 2
        : padX + ((v.year - minYear) / yearRange) * (w - 2 * padX),
    y: padY + (1 - Math.min(v.val / safeMax, 1)) * (h - 2 * padY),
    val: v.val,
    year: v.year,
  }));

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${h} L ${points[0].x.toFixed(1)} ${h} Z`
      : '';

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label="Tendencia histórica del indicador"
      className="block w-full max-w-[160px] h-10 overflow-visible"
    >
      {areaPath ? (
        <path d={areaPath} fill={fillToken} fillOpacity={0.65} />
      ) : null}
      {points.length > 1 ? (
        <path
          d={linePath}
          fill="none"
          stroke={strokeToken}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
      {points.map((p) => (
        <g key={p.year}>
          <circle
            cx={p.x}
            cy={p.y}
            r={3}
            fill="var(--metrik-surface)"
            stroke={strokeToken}
            strokeWidth={2}
          />
          <title>{`${p.year}: ${p.val}`}</title>
        </g>
      ))}
    </svg>
  );
}

export default function MetricsTimeline() {
  const [data, setData] = useState<MetricRow[]>([]);
  const [scholarList, setScholarList] = useState<ScholarJournalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedJournalId, setSelectedJournalId] = useState<string>('all');

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const supabase = createClient();
          const [metricsRes, gsRes] = await Promise.all([
            supabase
              .from('journal_metrics')
              .select(
                'journal_id, year, sjr, cite_score, impact_factor, h_index, journals!inner(name)',
              )
              .order('year', { ascending: true }),
            fetch('/api/live-sync?action=google-scholar-metrics', {
              cache: 'no-store',
            })
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null),
          ]);

          if (!active) return;

          const raw = (metricsRes.data || []) as unknown as RawMetricQueryRow[];
          const mergedMap = new Map<string, MetricRow>();

          for (const r of raw) {
            const key = `${r.journal_id}_${r.year}`;
            const prev = mergedMap.get(key);
            const sjrVal = r.sjr != null ? Number.parseFloat(String(r.sjr)) : null;
            const csVal =
              r.cite_score != null ? Number.parseFloat(String(r.cite_score)) : null;
            const ifVal =
              r.impact_factor != null
                ? Number.parseFloat(String(r.impact_factor))
                : null;
            const hVal = r.h_index != null ? Number(r.h_index) : null;
            const jRel = Array.isArray(r.journals) ? r.journals[0] : r.journals;

            if (!prev) {
              mergedMap.set(key, {
                id: key,
                journal_id: r.journal_id,
                journal_name: jRel?.name || 'Revista',
                year: Number(r.year),
                sjr: sjrVal,
                cite_score: csVal,
                impact_factor: ifVal,
                h_index: hVal,
              });
            } else {
              mergedMap.set(key, {
                ...prev,
                sjr: prev.sjr ?? sjrVal,
                cite_score: prev.cite_score ?? csVal,
                impact_factor: prev.impact_factor ?? ifVal,
                h_index: Math.max(prev.h_index ?? 0, hVal ?? 0) || null,
              });
            }
          }

          setData(
            Array.from(mergedMap.values()).sort(
              (a, b) =>
                b.year - a.year || a.journal_name.localeCompare(b.journal_name),
            ),
          );

          if (gsRes?.journals) {
            const parsedScholar = Object.values(
              gsRes.journals as Record<string, RawScholarEntry>,
            )
              .map((gs): ScholarJournalRow => ({
                journalId: String(gs.journalId || gs.journalName || ''),
                journalName: String(gs.journalName || 'Revista'),
                hIndexTotal: Number(gs.hIndexTotal || 0),
                hIndexRecent: Number(gs.hIndexRecent || 0),
                i10Total: Number(gs.i10Total || 0),
                citationsTotal: Number(gs.citationsTotal || 0),
                citationsRecent: Number(gs.citationsRecent || 0),
                sinceLabel: gs.sinceLabel ? String(gs.sinceLabel) : undefined,
                scholarUrl: gs.scholarUrl ? String(gs.scholarUrl) : undefined,
              }))
              .sort((a, b) => b.hIndexTotal - a.hIndexTotal);
            setScholarList(parsedScholar);
          }
        } finally {
          if (active) setLoading(false);
        }
      })();
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const {
    journalsList,
    minYear,
    maxYear,
    maxByKey,
  } = useMemo(() => {
    const journalMap = new Map<string, { id: string; name: string; rows: MetricRow[] }>();
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let mSjr = 0.01;
    let mCs = 0.01;
    let mIf = 0.01;
    let mH = 1;

    for (const d of data) {
      if (d.year < minY) minY = d.year;
      if (d.year > maxY) maxY = d.year;
      if ((d.sjr ?? 0) > mSjr) mSjr = d.sjr as number;
      if ((d.cite_score ?? 0) > mCs) mCs = d.cite_score as number;
      if ((d.impact_factor ?? 0) > mIf) mIf = d.impact_factor as number;
      if ((d.h_index ?? 0) > mH) mH = d.h_index as number;

      let group = journalMap.get(d.journal_id);
      if (!group) {
        group = { id: d.journal_id, name: d.journal_name, rows: [] };
        journalMap.set(d.journal_id, group);
      }
      group.rows.push(d);
    }

    const sortedGroups = Array.from(journalMap.values())
      .map((g) => ({
        ...g,
        rows: [...g.rows].sort((a, b) => a.year - b.year),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return {
      journalsList: sortedGroups,
      minYear: Number.isFinite(minY) ? minY : 2020,
      maxYear: Number.isFinite(maxY) ? maxY : 2026,
      maxByKey: {
        sjr: mSjr,
        cite_score: mCs,
        impact_factor: mIf,
        h_index: mH,
      } satisfies Record<MetricKey, number>,
    };
  }, [data]);

  const chipItems = useMemo(
    () => [
      { value: 'all', label: 'Todas las revistas', count: journalsList.length },
      ...journalsList.map((j) => ({
        value: j.id,
        label: j.name,
        count: j.rows.length,
      })),
    ],
    [journalsList],
  );

  const visibleJournals = useMemo(
    () =>
      selectedJournalId === 'all'
        ? journalsList
        : journalsList.filter((j) => j.id === selectedJournalId),
    [journalsList, selectedJournalId],
  );

  const visibleAnnualRows = useMemo(
    () =>
      selectedJournalId === 'all'
        ? data
        : data.filter((r) => r.journal_id === selectedJournalId),
    [data, selectedJournalId],
  );

  const sinceWindowLabel = scholarList[0]?.sinceLabel || 'Últimos 5 años';

  const scholarColumns = useMemo<ColumnDef<ScholarJournalRow>[]>(
    () => [
      {
        id: 'revista',
        header: 'Revista',
        accessorFn: (r) => r.journalName,
        cell: ({ row }) => (
          <span className="font-semibold text-fg">{row.original.journalName}</span>
        ),
      },
      {
        id: 'indice_h',
        header: 'Índice h (Total)',
        accessorFn: (r) => r.hIndexTotal,
        cell: ({ row }) => (
          <div className="text-right font-mono font-bold text-primary tabular-nums">
            {row.original.hIndexTotal}
          </div>
        ),
      },
      {
        id: 'indice_h5',
        header: `Índice h5 (${sinceWindowLabel})`,
        accessorFn: (r) => r.hIndexRecent,
        cell: ({ row }) => (
          <div className="text-right font-mono font-semibold text-info tabular-nums">
            {row.original.hIndexRecent}
          </div>
        ),
      },
      {
        id: 'indice_i10',
        header: 'Índice i10 (Total)',
        accessorFn: (r) => r.i10Total,
        cell: ({ row }) => (
          <div className="text-right font-mono tabular-nums text-fg">
            {row.original.i10Total.toLocaleString('es-CO')}
          </div>
        ),
      },
      {
        id: 'citas_totales',
        header: 'Citas totales',
        accessorFn: (r) => r.citationsTotal,
        cell: ({ row }) => (
          <div className="text-right font-mono font-semibold tabular-nums text-fg">
            {row.original.citationsTotal.toLocaleString('es-CO')}
          </div>
        ),
      },
      {
        id: 'citas_recientes',
        header: `Citas (${sinceWindowLabel})`,
        accessorFn: (r) => r.citationsRecent,
        cell: ({ row }) => (
          <div className="text-right font-mono tabular-nums text-fg-muted">
            {row.original.citationsRecent.toLocaleString('es-CO')}
          </div>
        ),
      },
      {
        id: 'perfil',
        header: 'Perfil oficial',
        accessorFn: (r) => r.scholarUrl || '',
        enableSorting: false,
        cell: ({ row }) =>
          row.original.scholarUrl ? (
            <div className="flex justify-end sm:justify-center">
              <Button
                asChild
                variant="outline"
                size="sm"
                rightIcon={<ExternalLink aria-hidden="true" />}
              >
                <a
                  href={row.original.scholarUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Scholar
                </a>
              </Button>
            </div>
          ) : (
            <span className="text-xs text-fg-subtle">—</span>
          ),
      },
    ],
    [sinceWindowLabel],
  );

  const annualColumns = useMemo<ColumnDef<MetricRow>[]>(
    () => [
      {
        id: 'revista',
        header: 'Revista',
        accessorFn: (r) => r.journal_name,
        cell: ({ row }) => (
          <span className="font-semibold text-fg">{row.original.journal_name}</span>
        ),
      },
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (r) => r.year,
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums text-fg">
            {row.original.year}
          </span>
        ),
      },
      {
        id: 'sjr',
        header: 'SJR',
        accessorFn: (r) => r.sjr ?? -1,
        cell: ({ row }) => (
          <div className="text-right font-mono tabular-nums">
            {row.original.sjr != null ? (
              <span className="font-semibold text-primary">
                {row.original.sjr.toFixed(3)}
              </span>
            ) : (
              <span className="text-fg-subtle">—</span>
            )}
          </div>
        ),
      },
      {
        id: 'citescore',
        header: 'CiteScore',
        accessorFn: (r) => r.cite_score ?? -1,
        cell: ({ row }) => (
          <div className="text-right font-mono tabular-nums">
            {row.original.cite_score != null ? (
              <span className="font-semibold text-info">
                {row.original.cite_score.toFixed(3)}
              </span>
            ) : (
              <span className="text-fg-subtle">—</span>
            )}
          </div>
        ),
      },
      {
        id: 'factor_impacto',
        header: 'Factor de Impacto',
        accessorFn: (r) => r.impact_factor ?? -1,
        cell: ({ row }) => (
          <div className="text-right font-mono tabular-nums">
            {row.original.impact_factor != null ? (
              <span className="font-semibold text-fg">
                {row.original.impact_factor.toFixed(3)}
              </span>
            ) : (
              <span className="text-fg-subtle">—</span>
            )}
          </div>
        ),
      },
      {
        id: 'indice_h',
        header: 'Índice H',
        accessorFn: (r) => r.h_index ?? -1,
        cell: ({ row }) => (
          <div className="text-right font-mono tabular-nums">
            {row.original.h_index != null ? (
              <span className="font-bold text-fg">{row.original.h_index}</span>
            ) : (
              <span className="text-fg-subtle">—</span>
            )}
          </div>
        ),
      },
    ],
    [],
  );

  if (loading) {
    return <MetrikLoadingState kpiCount={4} rows={5} />;
  }

  if (data.length === 0 && scholarList.length === 0) {
    return (
      <EmptyState
        icon={<BarChart3 aria-hidden="true" />}
        title="Sin métricas registradas"
        description="Registra series anuales SJR, CiteScore o Índice H desde el detalle de cada revista científica."
      />
    );
  }

  const selectedJournalName =
    selectedJournalId === 'all'
      ? null
      : journalsList.find((j) => j.id === selectedJournalId)?.name ?? null;

  return (
    <div className="space-y-6 min-w-0">
      {scholarList.length > 0 ? (
        <MetrikSectionCard
          eyebrow="GOOGLE SCHOLAR CITATIONS"
          title={
            <span className="inline-flex items-center gap-2">
              <GraduationCap className="size-4 text-info shrink-0" aria-hidden="true" />
              <span>
                Consolidado Institucional Google Scholar — Índice h, h5 ({sinceWindowLabel}) e i10
              </span>
            </span>
          }
          description="Sincronizado con los perfiles oficiales verificados de Google Scholar Citations."
        >
          <MetrikDataTable
            columns={scholarColumns}
            data={scholarList}
            stackOnMobile
            pageSize={10}
            searchFn={(row, q) => row.journalName.toLowerCase().includes(q)}
            searchPlaceholder="Filtrar revista en Google Scholar..."
            searchAriaLabel="Filtrar consolidado de Google Scholar"
          />
        </MetrikSectionCard>
      ) : null}

      {journalsList.length > 0 ? (
        <div className="space-y-4 min-w-0">
          <MetrikChipFilterBar
            items={chipItems}
            value={selectedJournalId}
            onChange={setSelectedJournalId}
            ariaLabel="Filtrar evolución de métricas por revista"
          />

          <MetrikActiveFilterBar
            visible={selectedJournalId !== 'all'}
            summary={
              <span>
                Mostrando evolución anual de{' '}
                <strong className="text-fg">{selectedJournalName}</strong> (
                {visibleAnnualRows.length} cortes anuales)
              </span>
            }
            onReset={() => setSelectedJournalId('all')}
          />

          <div className="space-y-5 min-w-0">
            {visibleJournals.map((jGroup) => (
              <MetrikSectionCard
                key={jGroup.id}
                eyebrow="TENDENCIA BIBLIOMÉTRICA"
                title={jGroup.name}
                description={`${jGroup.rows.length} cortes anuales registrados (${jGroup.rows[0]?.year ?? minYear}–${jGroup.rows[jGroup.rows.length - 1]?.year ?? maxYear})`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {METRIC_DEFS.map((md) => {
                    const vals: SparklineValue[] = jGroup.rows
                      .filter((r) => r[md.key] != null)
                      .map((r) => ({
                        year: r.year,
                        val: r[md.key] as number,
                      }));

                    if (vals.length === 0) return null;

                    const latest = vals[vals.length - 1];
                    const prev = vals.length >= 2 ? vals[vals.length - 2] : null;
                    const trend = prev ? latest.val - prev.val : 0;
                    const trendPct =
                      prev && prev.val > 0
                        ? Math.abs((trend / prev.val) * 100).toFixed(1)
                        : null;

                    return (
                      <Card
                        key={md.key}
                        className="rounded-xl border border-border bg-bg/50 shadow-none"
                      >
                        <CardContent className="p-4 flex flex-col justify-between gap-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                              {md.label}
                            </span>
                            {trendPct !== null ? (
                              <Badge
                                tone={
                                  trend > 0
                                    ? 'success'
                                    : trend < 0
                                      ? 'danger'
                                      : 'neutral'
                                }
                                size="sm"
                                className="tabular-nums font-mono"
                              >
                                {trend > 0 ? (
                                  <TrendingUp className="size-3" aria-hidden="true" />
                                ) : trend < 0 ? (
                                  <TrendingDown className="size-3" aria-hidden="true" />
                                ) : (
                                  <Minus className="size-3" aria-hidden="true" />
                                )}
                                <span>{trendPct}%</span>
                              </Badge>
                            ) : null}
                          </div>

                          <div className="flex items-baseline gap-2">
                            <span
                              className={cn(
                                'font-display text-2xl font-bold tabular-nums tracking-tight',
                                md.valueClass,
                              )}
                            >
                              {md.key === 'h_index'
                                ? latest.val
                                : latest.val.toFixed(3)}
                            </span>
                            <span className="font-mono text-xs text-fg-subtle tabular-nums">
                              ({latest.year})
                            </span>
                          </div>

                          <Sparkline
                            values={vals}
                            minYear={minYear}
                            maxYear={maxYear}
                            max={maxByKey[md.key]}
                            strokeToken={md.strokeToken}
                            fillToken={md.fillToken}
                          />
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </MetrikSectionCard>
            ))}
          </div>

          <MetrikSectionCard
            eyebrow="REGISTRO HISTÓRICO CONSOLIDADO"
            title="Serie Anual de Indicadores por Revista"
            description="Consulta, ordena y filtra cada corte anual de SJR, CiteScore, Factor de Impacto e Índice H."
          >
            <MetrikDataTable
              columns={annualColumns}
              data={visibleAnnualRows}
              resetKey={selectedJournalId}
              stackOnMobile
              pageSize={15}
              searchFn={(row, q) =>
                row.journal_name.toLowerCase().includes(q) ||
                String(row.year).includes(q)
              }
              searchPlaceholder="Buscar por revista o año..."
              searchAriaLabel="Buscar en la serie anual de métricas"
              onClearFilters={
                selectedJournalId !== 'all'
                  ? () => setSelectedJournalId('all')
                  : undefined
              }
            />

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-4 mt-4 border-t border-border text-xs text-fg-muted">
              {METRIC_DEFS.map((md) => (
                <div key={md.key} className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={cn('size-2.5 rounded-full shrink-0', md.dotClass)}
                  />
                  <span className="font-medium text-fg">{md.label}:</span>
                  <span>{md.description}</span>
                </div>
              ))}
            </div>
          </MetrikSectionCard>
        </div>
      ) : null}
    </div>
  );
}
