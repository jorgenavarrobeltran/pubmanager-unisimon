'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ExternalLink,
  RotateCcw,
  Sliders,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import type {
  CategoryThresholdStats,
  JournalQuartilePrediction,
} from '@/lib/executiveIntelligenceEngine';
import {
  Badge,
  Button,
  EmptyState,
  Label,
  MetrikChipFilterBar,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikSectionCard,
  MetrikSegmentedBar,
  cn,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
} from '@/components/ui/metrik-patterns';
import {
  MetrikDataTable,
  type ColumnDef,
} from '@/components/ui/metrik-data-table';

export interface JournalPredictorProps {
  initialJournals?: JournalQuartilePrediction[];
}

function quartileBadgeTone(q: string | null | undefined): MetrikBadgeTone {
  if (q === 'Q1') return 'success';
  if (q === 'Q2') return 'info';
  if (q === 'Q3') return 'warning';
  if (q === 'Q4') return 'danger';
  return 'neutral';
}

function quartileSortRank(q: string | null | undefined): number {
  if (q === 'Q1') return 4;
  if (q === 'Q2') return 3;
  if (q === 'Q3') return 2;
  if (q === 'Q4') return 1;
  return 0;
}

export default function JournalQuartilePredictor({
  initialJournals,
}: JournalPredictorProps = {}) {
  const hasInitial = Boolean(initialJournals && initialJournals.length > 0);

  const [fetchedJournals, setFetchedJournals] = useState<
    JournalQuartilePrediction[]
  >([]);
  const [scimagoMeta, setScimagoMeta] = useState<{
    year: number;
    total: number;
  }>({ year: 2025, total: 32000 });
  const [fetching, setFetching] = useState<boolean>(() => !hasInitial);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>('');

  // Per-journal simulator overrides (derived cleanly in render without useEffect setState)
  const [simOverrides, setSimOverrides] = useState<
    Record<string, { citations?: number; annualArticles?: number }>
  >({});

  const loadPredictorData = useCallback(async () => {
    setFetching(true);
    setError(null);
    try {
      const res = await fetch('/api/executive-intelligence', {
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(
          `No fue posible consultar el predictor SCImago (HTTP ${res.status}).`,
        );
      }
      const d = (await res.json()) as {
        journalsPredictor?: JournalQuartilePrediction[];
        scimagoCatalogYear?: number;
        scimagoTotalJournals?: number;
      } | null;
      if (d?.journalsPredictor) {
        setFetchedJournals(d.journalsPredictor);
        setScimagoMeta({
          year: d.scimagoCatalogYear || 2025,
          total: d.scimagoTotalJournals || 32000,
        });
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error al consultar umbrales SCImago.',
      );
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (hasInitial) return;
    const id = window.setTimeout(() => {
      void loadPredictorData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [hasInitial, loadPredictorData]);

  const journals = useMemo(
    () => (hasInitial && initialJournals ? initialJournals : fetchedJournals),
    [hasInitial, initialJournals, fetchedJournals],
  );

  const loading = !hasInitial && fetching;

  const activeJournal = useMemo(
    () => journals.find((j) => j.id === selectedId) || journals[0] || null,
    [journals, selectedId],
  );

  const defaultCitations = activeJournal
    ? Math.max(10, activeJournal.additionalCitationsNeeded || 25)
    : 25;
  const defaultAnnualArticles = activeJournal
    ? Math.max(12, Math.round((activeJournal.docsWindow4y || 96) / 4))
    : 24;

  const activeOverride = activeJournal
    ? simOverrides[activeJournal.id]
    : undefined;
  const simAdditionalCitations = activeOverride?.citations ?? defaultCitations;
  const simAnnualArticles =
    activeOverride?.annualArticles ?? defaultAnnualArticles;

  const updateActiveOverride = (patch: {
    citations?: number;
    annualArticles?: number;
  }) => {
    if (!activeJournal) return;
    setSimOverrides((prev) => ({
      ...prev,
      [activeJournal.id]: {
        ...prev[activeJournal.id],
        ...patch,
      },
    }));
  };

  const resetActiveOverride = () => {
    if (!activeJournal) return;
    setSimOverrides((prev) => {
      const next = { ...prev };
      delete next[activeJournal.id];
      return next;
    });
  };

  const simulation = useMemo(() => {
    if (!activeJournal) return null;
    const baseDocs3y = Math.round((activeJournal.docsWindow4y || 96) * 0.75);
    const simulatedDocs4y = Math.max(30, baseDocs3y + simAnnualArticles);
    const simulatedTotalCitations =
      (activeJournal.estimatedCurrentCitations4y || 0) + simAdditionalCitations;
    const simulatedCiteScore =
      Math.round((simulatedTotalCitations / simulatedDocs4y) * 100) / 100;

    const bench = activeJournal.categoryBenchmarks?.[0];
    let achievedQuartile: string = activeJournal.inScopus
      ? 'Q4'
      : 'Postulación CSAB';
    if (bench) {
      if (simulatedCiteScore >= bench.q1MinCitesPerDoc) achievedQuartile = 'Q1';
      else if (simulatedCiteScore >= bench.q2MinCitesPerDoc)
        achievedQuartile = 'Q2';
      else if (simulatedCiteScore >= bench.q3MinCitesPerDoc)
        achievedQuartile = 'Q3';
      else
        achievedQuartile = activeJournal.inScopus
          ? 'Q4'
          : 'Umbral Q4 Scopus';
    }

    return {
      simulatedDocs4y,
      simulatedTotalCitations,
      simulatedCiteScore,
      achievedQuartile,
    };
  }, [activeJournal, simAdditionalCitations, simAnnualArticles]);

  const journalChips = useMemo<MetrikChipFilterItem[]>(
    () =>
      journals.map((j) => ({
        value: j.id,
        label: j.name,
        count: j.bestScopusQuartile,
      })),
    [journals],
  );

  const journalColumns = useMemo<ColumnDef<JournalQuartilePrediction>[]>(
    () => [
      {
        id: 'revista',
        header: 'Revista Científica',
        accessorFn: (row) => row.name,
        cell: ({ row }) => {
          const j = row.original;
          const isSelected = activeJournal?.id === j.id;
          return (
            <button
              type="button"
              onClick={() => setSelectedId(j.id)}
              className={cn(
                'w-full text-left rounded-md py-0.5 transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isSelected ? 'text-primary' : 'text-fg hover:text-primary',
              )}
            >
              <div className="flex flex-wrap items-center gap-1.5 font-semibold leading-snug">
                <span>{j.name}</span>
                {isSelected ? (
                  <Badge tone="primary" size="sm" dot>
                    Activa
                  </Badge>
                ) : null}
              </div>
              <div className="font-mono text-[11px] text-fg-muted mt-0.5 tabular-nums">
                ISSN {j.issn} · h-Scholar: {j.hIndexScholar}
                {j.coeditorName ? ` · ${j.coeditorName}` : ''}
              </div>
            </button>
          );
        },
      },
      {
        id: 'cuartil_actual',
        header: 'Cuartil Actual',
        accessorFn: (row) => quartileSortRank(row.bestScopusQuartile),
        cell: ({ row }) => (
          <Badge
            tone={quartileBadgeTone(row.original.bestScopusQuartile)}
            size="sm"
          >
            {row.original.bestScopusQuartile}
          </Badge>
        ),
      },
      {
        id: 'publindex',
        header: 'Publindex',
        accessorFn: (row) => row.publindexCategory || '',
        cell: ({ row }) => (
          <Badge tone="neutral" size="sm">
            {row.original.publindexCategory || '—'}
          </Badge>
        ),
      },
      {
        id: 'citescore',
        header: 'CiteScore 25 / Tracker 26',
        accessorFn: (row) =>
          row.citeScoreTracker2026 ?? row.citeScoreCurrent ?? -1,
        cell: ({ row }) => {
          const j = row.original;
          return (
            <div className="font-mono text-xs sm:text-sm font-semibold tabular-nums text-fg">
              <span>{j.citeScoreCurrent ?? '—'}</span>
              <span className="text-fg-subtle mx-1">/</span>
              <span className="text-info">{j.citeScoreTracker2026 ?? '—'}</span>
            </div>
          );
        },
      },
      {
        id: 'sjr_actual',
        header: 'SJR Actual',
        accessorFn: (row) => row.sjrCurrent ?? -1,
        cell: ({ row }) => (
          <span className="font-mono text-xs sm:text-sm font-medium tabular-nums text-fg">
            {row.original.sjrCurrent ?? '—'}
          </span>
        ),
      },
      {
        id: 'proyeccion_2027',
        header: 'Proyección 2027',
        accessorFn: (row) => row.projectedCiteScore2027 ?? 0,
        cell: ({ row }) => {
          const j = row.original;
          return (
            <div className="tabular-nums">
              <div className="font-mono text-xs sm:text-sm font-semibold text-primary">
                CS {j.projectedCiteScore2027}
              </div>
              {j.projectedSjr2027 != null ? (
                <div className="font-mono text-[11px] text-fg-muted">
                  SJR {j.projectedSjr2027}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'proxima_meta',
        header: 'Próxima Meta',
        accessorFn: (row) => row.targetNextQuartile,
        cell: ({ row }) => (
          <Badge tone="success" size="sm">
            Meta {row.original.targetNextQuartile}
          </Badge>
        ),
      },
      {
        id: 'brecha_citas',
        header: 'Brecha Citas (4 años)',
        accessorFn: (row) => row.additionalCitationsNeeded ?? 0,
        cell: ({ row }) => {
          const j = row.original;
          const isSelected = activeJournal?.id === j.id;
          return (
            <div
              data-stack-full="true"
              className="flex flex-wrap items-center justify-between sm:justify-end gap-2 tabular-nums"
            >
              <div className="sm:text-right">
                <div className="font-mono text-xs sm:text-sm font-bold text-info">
                  +{j.additionalCitationsNeeded} citas
                </div>
                <div className="text-[11px] text-fg-muted">
                  en {j.docsWindow4y} docs (CS &gt;= {j.targetCiteScoreRequired})
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant={isSelected ? 'secondary' : 'outline'}
                leftIcon={
                  isSelected ? (
                    <Check aria-hidden="true" />
                  ) : (
                    <Sliders aria-hidden="true" />
                  )
                }
                onClick={() => setSelectedId(j.id)}
              >
                {isSelected ? 'Simulando' : 'Simular'}
              </Button>
            </div>
          );
        },
      },
    ],
    [activeJournal?.id],
  );

  const benchmarkColumns = useMemo<ColumnDef<CategoryThresholdStats>[]>(
    () => [
      {
        id: 'categoria',
        header: 'Categoría SCImago / Scopus',
        accessorFn: (row) => row.categoryName,
        cell: ({ row }) => (
          <div>
            <div className="font-medium text-fg leading-snug">
              {row.original.categoryName}
            </div>
            <div className="text-[11px] text-fg-muted tabular-nums">
              {row.original.totalJournalsInCategory.toLocaleString('es-CO')}{' '}
              revistas mundiales
            </div>
          </div>
        ),
      },
      {
        id: 'actual',
        header: 'Actual',
        accessorFn: (row) => quartileSortRank(row.currentQuartile),
        cell: ({ row }) => (
          <Badge
            tone={quartileBadgeTone(row.original.currentQuartile)}
            size="sm"
          >
            {row.original.currentQuartile}
          </Badge>
        ),
      },
      {
        id: 'corte_q3',
        header: 'Corte Q3',
        accessorFn: (row) => row.q3MinCitesPerDoc,
        cell: ({ row }) => (
          <div className="font-mono text-xs tabular-nums">
            <div className="font-semibold text-fg">
              CS {row.original.q3MinCitesPerDoc}
            </div>
            <div className="text-[11px] text-fg-muted">
              SJR {row.original.q3MinSjr}
            </div>
          </div>
        ),
      },
      {
        id: 'corte_q2',
        header: 'Corte Q2',
        accessorFn: (row) => row.q2MinCitesPerDoc,
        cell: ({ row }) => (
          <div className="font-mono text-xs tabular-nums">
            <div className="font-semibold text-fg">
              CS {row.original.q2MinCitesPerDoc}
            </div>
            <div className="text-[11px] text-fg-muted">
              SJR {row.original.q2MinSjr}
            </div>
          </div>
        ),
      },
      {
        id: 'corte_q1',
        header: 'Corte Q1',
        accessorFn: (row) => row.q1MinCitesPerDoc,
        cell: ({ row }) => (
          <div className="font-mono text-xs tabular-nums">
            <div className="font-semibold text-success">
              CS {row.original.q1MinCitesPerDoc}
            </div>
            <div className="text-[11px] text-fg-muted">
              SJR {row.original.q1MinSjr}
            </div>
          </div>
        ),
      },
    ],
    [],
  );

  if (loading) {
    return <MetrikLoadingState kpiCount={2} rows={5} />;
  }

  if (error && journals.length === 0) {
    return (
      <MetrikErrorState
        title="No fue posible cargar el Predictor de Cuartiles"
        message={error}
        onRetry={() => void loadPredictorData()}
      />
    );
  }

  if (journals.length === 0) {
    return (
      <EmptyState
        icon={<BookOpen aria-hidden="true" />}
        title="Sin revistas científicas disponibles"
        description="No hay revistas científicas asociadas a tu perfil actual."
      />
    );
  }

  return (
    <div className="metrik-scope w-full max-w-full min-w-0 space-y-5">
      <MetrikSectionCard
        eyebrow={`CATÁLOGO MUNDIAL SCIMAGO ${scimagoMeta.year} · VENTANA SCOPUS 4 AÑOS`}
        title="Tablero Predictivo de Ascenso de Cuartil (CiteScore y SJR) — 5 Revistas Científicas"
        description={`Umbrales empíricos calculados contra ${scimagoMeta.total.toLocaleString('es-CO')} revistas internacionales. Selecciona una revista en la tabla o en la barra rápida para abrir su simulador táctico.`}
        actions={
          <Badge tone="info" size="sm">
            {journals.length} revistas USB
          </Badge>
        }
      >
        <MetrikDataTable
          columns={journalColumns}
          data={journals}
          stackOnMobile
          pageSize={10}
          searchFn={(row, q) =>
            row.name.toLowerCase().includes(q) ||
            row.issn.toLowerCase().includes(q) ||
            (row.coeditorName || '').toLowerCase().includes(q) ||
            (row.publindexCategory || '').toLowerCase().includes(q) ||
            row.bestScopusQuartile.toLowerCase().includes(q) ||
            row.targetCategoryName.toLowerCase().includes(q)
          }
          searchPlaceholder="Buscar por revista, ISSN, cuartil o categoría..."
          searchAriaLabel="Buscar revistas científicas"
          emptyTitle="No coinciden revistas con la búsqueda"
        />
      </MetrikSectionCard>

      {activeJournal && simulation ? (
        <div className="space-y-3 min-w-0">
          <MetrikChipFilterBar
            items={journalChips}
            value={activeJournal.id}
            onChange={setSelectedId}
            ariaLabel="Cambiar revista activa en el simulador"
          />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 min-w-0">
            {/* Simulador Táctico CiteScore */}
            <MetrikSectionCard
              eyebrow="SIMULADOR TÁCTICO DE DENOMINADOR Y CITACIÓN SCOPUS"
              title={activeJournal.name}
              description={
                <span>
                  Categoría pivote:{' '}
                  <strong className="font-semibold text-fg">
                    {activeJournal.targetCategoryName}
                  </strong>
                </span>
              }
              actions={
                <>
                  {activeOverride ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      leftIcon={<RotateCcw aria-hidden="true" />}
                      onClick={resetActiveOverride}
                    >
                      Restablecer
                    </Button>
                  ) : null}
                  {activeJournal.ojsUrl ? (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      rightIcon={<ExternalLink aria-hidden="true" />}
                    >
                      <a
                        href={activeJournal.ojsUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Portal OJS
                      </a>
                    </Button>
                  ) : null}
                </>
              }
              contentClassName="space-y-4"
            >
              <MetrikKpiStrip
                columns={2}
                items={[
                  {
                    id: 'sim_cs',
                    label: 'CiteScore Resultante Simulado',
                    value: String(simulation.simulatedCiteScore),
                    badge: {
                      text:
                        simulation.simulatedCiteScore >=
                        activeJournal.targetCiteScoreRequired
                          ? 'Cumple meta'
                          : 'En brecha',
                      tone:
                        simulation.simulatedCiteScore >=
                        activeJournal.targetCiteScoreRequired
                          ? 'success'
                          : 'warning',
                    },
                    hint: `Meta ${activeJournal.targetNextQuartile}: >= ${activeJournal.targetCiteScoreRequired}`,
                  },
                  {
                    id: 'sim_q',
                    label: 'Cuartil Proyectado en Escenario',
                    value: simulation.achievedQuartile,
                    badge: {
                      text: activeJournal.ascentProbabilityLabel,
                      tone: quartileBadgeTone(simulation.achievedQuartile),
                    },
                    hint: `Denominador 4 años: ${simulation.simulatedDocs4y} docs`,
                  },
                ]}
              />

              <MetrikSegmentedBar
                ariaLabel="Composición de citas estimadas y citas simuladas"
                segments={[
                  {
                    id: 'base_cites',
                    label: 'Citas estimadas base (4 años)',
                    value: Math.max(
                      0,
                      activeJournal.estimatedCurrentCitations4y || 0,
                    ),
                    tone: 'primary',
                    detail: `${activeJournal.estimatedCurrentCitations4y || 0} citas`,
                  },
                  {
                    id: 'added_cites',
                    label: 'Citas adicionales simuladas',
                    value: Math.max(0, simAdditionalCitations),
                    tone: 'info',
                    detail: `+${simAdditionalCitations} citas`,
                  },
                ]}
              />

              <div className="space-y-4 pt-1">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <Label htmlFor="sim-journal-citations">
                      1. Citas adicionales capturadas en Scopus (ventana 4 años)
                    </Label>
                    <span className="font-mono font-semibold text-info tabular-nums">
                      +{simAdditionalCitations} citas
                    </span>
                  </div>
                  <input
                    id="sim-journal-citations"
                    type="range"
                    min={0}
                    max={250}
                    step={5}
                    value={simAdditionalCitations}
                    onChange={(e) =>
                      updateActiveOverride({
                        citations: Number(e.target.value),
                      })
                    }
                    className="w-full h-2 rounded-lg accent-primary cursor-pointer"
                  />
                  <div className="text-xs text-fg-muted tabular-nums">
                    Citas estimadas base actual:{' '}
                    {activeJournal.estimatedCurrentCitations4y} → Total
                    simulado:{' '}
                    <strong className="font-semibold text-fg">
                      {simulation.simulatedTotalCitations} citas
                    </strong>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <Label htmlFor="sim-journal-articles">
                      2. Artículos publicados en el año (control de volumen)
                    </Label>
                    <span
                      className={cn(
                        'font-mono font-semibold tabular-nums',
                        simAnnualArticles > 32 ? 'text-danger' : 'text-primary',
                      )}
                    >
                      {simAnnualArticles} art./año
                    </span>
                  </div>
                  <input
                    id="sim-journal-articles"
                    type="range"
                    min={12}
                    max={60}
                    step={2}
                    value={simAnnualArticles}
                    onChange={(e) =>
                      updateActiveOverride({
                        annualArticles: Number(e.target.value),
                      })
                    }
                    className="w-full h-2 rounded-lg accent-primary cursor-pointer"
                  />
                  <div className="text-xs text-fg-muted tabular-nums">
                    Denominador 4 años resultante:{' '}
                    <strong className="font-semibold text-fg">
                      {simulation.simulatedDocs4y} documentos citables
                    </strong>
                  </div>
                </div>
              </div>
            </MetrikSectionCard>

            {/* Umbrales por Categoría SCImago y Hoja de Ruta */}
            <MetrikSectionCard
              eyebrow="REFERENCIA INTERNACIONAL SCIMAGO"
              title="Umbrales Empíricos por Categoría Temática y Plan Editorial"
              description="Cortes mínimos de CiteScore (citas/doc) y SJR para Q3, Q2 y Q1 en cada categoría Scopus."
              actions={
                <Badge tone="neutral" size="sm">
                  <Target className="size-3 mr-1" aria-hidden="true" />
                  {(activeJournal.categoryBenchmarks || []).length} categorías
                </Badge>
              }
              contentClassName="space-y-4"
            >
              <MetrikDataTable
                columns={benchmarkColumns}
                data={activeJournal.categoryBenchmarks || []}
                resetKey={activeJournal.id}
                stackOnMobile
                hideToolbar
                pageSize={10}
                emptyTitle="Sin categorías SCImago registradas"
                emptyDescription="Esta revista aún no reporta categorías temáticas homologadas en SCImago."
              />

              {(activeJournal.strategicRecommendations || []).length > 0 ? (
                <div className="rounded-lg border border-border bg-surface-muted/40 p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-fg">
                    <Sparkles
                      className="size-4 text-primary shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Acciones Editoriales Recomendadas (
                      {activeJournal.editorInChief || 'Equipo Editorial'})
                    </span>
                  </div>
                  <ul className="list-disc pl-5 space-y-1 text-xs text-fg-muted leading-relaxed">
                    {(activeJournal.strategicRecommendations || []).map(
                      (rec, idx) => (
                        <li key={idx}>{rec}</li>
                      ),
                    )}
                  </ul>
                </div>
              ) : null}

              {(activeJournal.historicalSeries || []).length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-fg-subtle">
                    <TrendingUp className="size-3.5" aria-hidden="true" />
                    Serie CiteScore:
                  </span>
                  {(activeJournal.historicalSeries || []).map((pt) => (
                    <Badge
                      key={pt.year}
                      tone="neutral"
                      size="sm"
                      className="font-mono tabular-nums"
                    >
                      {pt.year}: {pt.citeScore ?? '—'}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </MetrikSectionCard>
          </div>
        </div>
      ) : null}
    </div>
  );
}
