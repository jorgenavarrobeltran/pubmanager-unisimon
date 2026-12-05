'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  BookOpen,
  Building2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  RotateCcw,
  Sliders,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { readInstantClientCache, writeInstantClientCache } from '@/lib/clientFastCache';
import type {
  ExecutiveExportFormat,
  ExecutivePeriodFilter,
} from '@/lib/executiveDocumentsExporter';
import type { JournalQuartilePrediction } from '@/lib/executiveIntelligenceEngine';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  Label,
  MetrikChipFilterBar,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  MetrikSegmentedBar,
  Tabs,
  TabsContent,
  TabsTrigger,
  toast,
  type MetrikChipFilterItem,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';

const JournalQuartilePredictor = dynamic(
  () => import('./JournalQuartilePredictor'),
  {
    ssr: false,
    loading: () => <MetrikLoadingState kpiCount={0} rows={5} />,
  },
);

const fmtCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(n || 0);

const fmtUSD = (n: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n || 0);

type ExecSubTab = 'reports_1click' | 'budget_sim' | 'journals_pred';

interface VicerrectoriaKpis {
  scopus2026: number;
  unifiedDossiersTotal: number;
  q1q2ConcentrationPct: number;
  slaCompliancePct: number;
}

interface FacultyReportSummary {
  facultyId: string;
  facultyName: string;
  assignedProfessionalName?: string;
  associatedJournal?: string;
  docentesCount: number;
  apc2025: number;
  apc2026: number;
  booksVerifiedCount: number;
  totalInvestmentCOP: number;
  vsMeanInvestmentPct: number;
  [key: string]: unknown;
}

interface BudgetSimulatorData {
  apc: {
    allocatedCOP: number;
    committedCOP: number;
    committedCount: number;
    availableCOP: number;
    executionPct: number;
    avgCostCOP: number;
    monthlyBurnCOP: number;
  };
  enago: {
    latestDepositUSD: number;
    orders2026Count: number;
    spent2026USD: number;
    availableUSD: number;
    avgOrderUSD: number;
    monthlyBurnUSD: number;
  };
}

interface ExecutiveIntelData {
  vicerrectoriaReport?: {
    kpis: VicerrectoriaKpis;
    [key: string]: unknown;
  } | null;
  facultyReports?: FacultyReportSummary[];
  teamEvaluationReport?: unknown[];
  budgetSimulator?: BudgetSimulatorData | null;
  journalsPredictor?: JournalQuartilePrediction[];
  [key: string]: unknown;
}

const PERIOD_CHIP_ITEMS: MetrikChipFilterItem<ExecutivePeriodFilter>[] = [
  { value: 'anual', label: 'Anual 2026 vs. 2025' },
  { value: 'T1', label: 'Trimestre 1 (Ene–Mar)' },
  { value: 'T2', label: 'Trimestre 2 (Abr–Jun)' },
  { value: 'T3', label: 'Trimestre 3 (Jul–Sep)' },
  { value: 'T4', label: 'Trimestre 4 (Oct–Dic)' },
];

interface FormatButtonsProps {
  idPrefix: string;
  exportingKey: string | null;
  onExport: (key: string, fmt: ExecutiveExportFormat) => void;
}

function FormatButtons({ idPrefix, exportingKey, onExport }: FormatButtonsProps) {
  const formats: Array<{
    fmt: ExecutiveExportFormat;
    label: string;
    Icon: typeof FileText;
  }> = [
    { fmt: 'docx', label: 'Word (.docx)', Icon: FileText },
    { fmt: 'pdf', label: 'PDF Oficial', Icon: Download },
    { fmt: 'xlsx', label: 'Excel (.xlsx)', Icon: FileSpreadsheet },
  ];

  return (
    <div className="flex flex-wrap items-center gap-2">
      {formats.map(({ fmt, label, Icon }) => {
        const key = `${idPrefix}_${fmt}`;
        const busy = exportingKey === key;
        return (
          <Button
            key={fmt}
            type="button"
            variant="outline"
            size="sm"
            loading={busy}
            disabled={Boolean(exportingKey)}
            leftIcon={<Icon aria-hidden="true" />}
            onClick={() => onExport(key, fmt)}
          >
            {busy ? 'Generando...' : label}
          </Button>
        );
      })}
    </div>
  );
}

export interface ExecutiveIntelligenceCenterProps {
  onOpenBoletinVicerrectoria?: () => void;
}

export default function ExecutiveIntelligenceCenter({
  onOpenBoletinVicerrectoria,
}: ExecutiveIntelligenceCenterProps = {}) {
  const { profile } = useAuth();
  const isSupervisor = profile?.role === 'admin' || profile?.role === 'director';
  const canViewBudgets = isSupervisor || profile?.role === 'coord_proyectos';

  const execCacheKey = `exec-intel:${profile?.id || 'anon'}`;
  const [data, setData] = useState<ExecutiveIntelData | null>(() =>
    readInstantClientCache<ExecutiveIntelData>(execCacheKey),
  );
  const [loading, setLoading] = useState<boolean>(
    () => !readInstantClientCache(execCacheKey),
  );
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<ExecSubTab>('reports_1click');
  const [period, setPeriod] = useState<ExecutivePeriodFilter>('anual');
  const [exportingKey, setExportingKey] = useState<string | null>(null);

  const userTouchedSimRef = useRef(false);

  // Interactive APC Simulator state
  const [simExtraApcBudgetCOP, setSimExtraApcBudgetCOP] = useState<number>(0);
  const [simExtraApcArticles, setSimExtraApcArticles] = useState<number>(6);
  const [simAvgApcCostCOP, setSimAvgApcCostCOP] = useState<number>(() => {
    const cached = readInstantClientCache<ExecutiveIntelData>(execCacheKey);
    return cached?.budgetSimulator?.apc?.avgCostCOP
      ? Math.round(cached.budgetSimulator.apc.avgCostCOP)
      : 7850000;
  });

  // Interactive ENAGO Simulator state
  const [simExtraEnagoDepositUSD, setSimExtraEnagoDepositUSD] = useState<number>(0);
  const [simExtraEnagoManuscripts, setSimExtraEnagoManuscripts] = useState<number>(15);
  const [simAvgEnagoUSD, setSimAvgEnagoUSD] = useState<number>(() => {
    const cached = readInstantClientCache<ExecutiveIntelData>(execCacheKey);
    return cached?.budgetSimulator?.enago?.avgOrderUSD
      ? Math.round(cached.budgetSimulator.enago.avgOrderUSD)
      : 335;
  });

  const loadData = useCallback(
    async (forceSpinner: boolean) => {
      if (!forceSpinner) {
        const cached = readInstantClientCache<ExecutiveIntelData>(execCacheKey);
        if (cached) {
          setData(cached);
        } else {
          setLoading(true);
        }
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await fetch('/api/executive-intelligence', {
          cache: 'no-store',
        });
        if (!res.ok) {
          throw new Error(
            `No fue posible consultar el tablero ejecutivo (HTTP ${res.status}).`,
          );
        }
        const payload = (await res.json()) as ExecutiveIntelData | null;
        if (payload) {
          writeInstantClientCache(execCacheKey, payload);
          setData(payload);
          if (!userTouchedSimRef.current) {
            if (payload.budgetSimulator?.apc?.avgCostCOP) {
              setSimAvgApcCostCOP(
                Math.round(payload.budgetSimulator.apc.avgCostCOP),
              );
            }
            if (payload.budgetSimulator?.enago?.avgOrderUSD) {
              setSimAvgEnagoUSD(
                Math.round(payload.budgetSimulator.enago.avgOrderUSD),
              );
            }
          }
        }
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : 'Error al cargar el Centro de Inteligencia Ejecutiva.',
        );
      } finally {
        setLoading(false);
      }
    },
    [execCacheKey],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  const effectiveTab: ExecSubTab = useMemo(() => {
    if (!canViewBudgets) return 'journals_pred';
    if (
      tab === 'reports_1click' &&
      data &&
      !data.vicerrectoriaReport &&
      !(data.facultyReports && data.facultyReports.length > 0) &&
      (data.journalsPredictor?.length ?? 0) > 0
    ) {
      return 'journals_pred';
    }
    return tab;
  }, [canViewBudgets, tab, data]);

  const apcSimResult = useMemo(() => {
    const apc = data?.budgetSimulator?.apc;
    if (!apc) return null;
    const effectiveBudget = apc.allocatedCOP + simExtraApcBudgetCOP;
    const extraDemandCOP = simExtraApcArticles * simAvgApcCostCOP;
    const projectedFinalBalanceCOP =
      effectiveBudget - apc.committedCOP - extraDemandCOP;
    const maxArticlesPossible = Math.max(
      0,
      Math.floor(
        (effectiveBudget - apc.committedCOP) / Math.max(1, simAvgApcCostCOP),
      ),
    );
    return {
      effectiveBudget,
      extraDemandCOP,
      projectedFinalBalanceCOP,
      maxArticlesPossible,
      isDeficit: projectedFinalBalanceCOP < 0,
    };
  }, [data, simExtraApcBudgetCOP, simExtraApcArticles, simAvgApcCostCOP]);

  const enagoSimResult = useMemo(() => {
    const en = data?.budgetSimulator?.enago;
    if (!en) return null;
    const effectiveAvailableUSD = en.availableUSD + simExtraEnagoDepositUSD;
    const extraDemandUSD = simExtraEnagoManuscripts * simAvgEnagoUSD;
    const projectedFinalUSD =
      Math.round((effectiveAvailableUSD - extraDemandUSD) * 100) / 100;
    const totalManuscriptsCapacity = Math.max(
      0,
      Math.floor(effectiveAvailableUSD / Math.max(1, simAvgEnagoUSD)),
    );
    const monthsRunway =
      en.monthlyBurnUSD > 0
        ? Math.max(
            0,
            Math.round(
              (Math.max(0, projectedFinalUSD) / en.monthlyBurnUSD) * 10,
            ) / 10,
          )
        : 12;
    return {
      effectiveAvailableUSD,
      extraDemandUSD,
      projectedFinalUSD,
      totalManuscriptsCapacity,
      monthsRunway,
      isDeficit: projectedFinalUSD < 0,
    };
  }, [
    data,
    simExtraEnagoDepositUSD,
    simExtraEnagoManuscripts,
    simAvgEnagoUSD,
  ]);

  const executiveKpiItems = useMemo<MetrikKpiItem[]>(() => {
    const kpis = data?.vicerrectoriaReport?.kpis;
    if (!kpis) return [];
    return [
      {
        id: 'scopus_2026',
        label: 'Producción Scopus 2026',
        value: kpis.scopus2026.toLocaleString('es-CO'),
        hint: 'Artículos verificados con filiación USB',
      },
      {
        id: 'dossiers',
        label: 'Tubería Editorial Activa',
        value: kpis.unifiedDossiersTotal.toLocaleString('es-CO'),
        badge: {
          text: `${kpis.q1q2ConcentrationPct}% Q1/Q2`,
          tone: 'primary',
        },
        hint: 'Expedientes integrados en seguimiento',
      },
      {
        id: 'sla',
        label: 'Cumplimiento SLA Equipo',
        value: `${kpis.slaCompliancePct}%`,
        badge: {
          text: kpis.slaCompliancePct >= 85 ? 'En meta' : 'Seguimiento',
          tone: kpis.slaCompliancePct >= 85 ? 'success' : 'warning',
        },
        hint: 'Tiempos de respuesta en días hábiles',
      },
      {
        id: 'faculties',
        label: 'Unidades Académicas',
        value: String((data?.facultyReports || []).length),
        hint: 'Dossiers ejecutivos por decanatura',
      },
    ];
  }, [data]);

  const runExport = async (key: string, fn: () => Promise<void>) => {
    setExportingKey(key);
    try {
      await fn();
      toast.success('Informe oficial descargado.');
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'No fue posible exportar el documento.',
      );
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportVicerrectoria = (
    key: string,
    fmt: ExecutiveExportFormat,
  ) => {
    if (!data) return;
    void runExport(key, async () => {
      const exporter = await import('@/lib/executiveDocumentsExporter');
      await exporter.exportVicerrectoriaReport({
        data,
        period,
        format: fmt,
      });
    });
  };

  const handleExportTeam = (key: string, fmt: ExecutiveExportFormat) => {
    if (!data) return;
    void runExport(key, async () => {
      const exporter = await import('@/lib/executiveDocumentsExporter');
      await exporter.exportTeamEvaluationOfficialReport({
        data,
        format: fmt,
      });
    });
  };

  const handleExportFaculty = (
    key: string,
    faculty: FacultyReportSummary,
    fmt: ExecutiveExportFormat,
  ) => {
    void runExport(key, async () => {
      const exporter = await import('@/lib/executiveDocumentsExporter');
      await exporter.exportFacultyExecutiveReport({
        faculty,
        period,
        format: fmt,
      });
    });
  };

  const resetSimulators = () => {
    userTouchedSimRef.current = false;
    setSimExtraApcBudgetCOP(0);
    setSimExtraApcArticles(6);
    setSimAvgApcCostCOP(
      data?.budgetSimulator?.apc?.avgCostCOP
        ? Math.round(data.budgetSimulator.apc.avgCostCOP)
        : 7850000,
    );
    setSimExtraEnagoDepositUSD(0);
    setSimExtraEnagoManuscripts(15);
    setSimAvgEnagoUSD(
      data?.budgetSimulator?.enago?.avgOrderUSD
        ? Math.round(data.budgetSimulator.enago.avgOrderUSD)
        : 335,
    );
  };

  if (loading && !data) {
    return <MetrikLoadingState kpiCount={4} rows={4} />;
  }

  if (error && !data) {
    return (
      <MetrikErrorState
        title="No se pudo cargar el Centro de Inteligencia Ejecutiva"
        message={error}
        onRetry={() => void loadData(true)}
      />
    );
  }

  if (!data) {
    return (
      <EmptyState
        icon={<Building2 aria-hidden="true" />}
        title="Sin datos ejecutivos disponibles"
        description="Actualiza la vista para consultar los consolidados institucionales."
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw aria-hidden="true" />}
            onClick={() => void loadData(true)}
          >
            Reintentar
          </Button>
        }
      />
    );
  }

  const apc = data.budgetSimulator?.apc;
  const enago = data.budgetSimulator?.enago;

  return (
    <div className="metrik-scope w-full max-w-full min-w-0 space-y-4 sm:space-y-5">
      {error ? (
        <MetrikErrorState
          title="Aviso de sincronización"
          message={error}
          onRetry={() => void loadData(true)}
        />
      ) : null}

      {executiveKpiItems.length > 0 && canViewBudgets ? (
        <MetrikKpiStrip items={executiveKpiItems} columns={4} />
      ) : null}

      <MetrikSectionCard
        eyebrow="FASE 5 · INTELIGENCIA EJECUTIVA Y TOMA DE DECISIONES BASADA EN EVIDENCIA"
        title="Centro Ejecutivo Vicerrectoría, Decanaturas, Simulador APC/ENAGO y Predictor de Revistas"
        description="Descarga consolidados institucionales en 1 clic (Word, PDF y Excel), simula escenarios de agotamiento presupuestal y proyecta ascenso de cuartil en Scopus."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={loading}
            leftIcon={<RefreshCw aria-hidden="true" />}
            onClick={() => void loadData(true)}
          >
            Actualizar datos
          </Button>
        }
      >
        <Tabs
          value={effectiveTab}
          onValueChange={(val) => setTab(val as ExecSubTab)}
        >
          <MetrikScrollableTabsList>
            {canViewBudgets ? (
              <TabsTrigger value="reports_1click" className="gap-1.5">
                <Building2 className="size-4 shrink-0" aria-hidden="true" />
                <span>Informes Oficiales 1-Clic</span>
              </TabsTrigger>
            ) : null}
            {canViewBudgets ? (
              <TabsTrigger value="budget_sim" className="gap-1.5">
                <Sliders className="size-4 shrink-0" aria-hidden="true" />
                <span>Simulador Agotamiento APC + ENAGO</span>
              </TabsTrigger>
            ) : null}
            <TabsTrigger value="journals_pred" className="gap-1.5">
              <Target className="size-4 shrink-0" aria-hidden="true" />
              <span>Predictor 5 Revistas Científicas</span>
            </TabsTrigger>
          </MetrikScrollableTabsList>

          {/* ================================================================ */}
          {/* SUB-TAB 1: INFORMES EJECUTIVOS EN 1 CLIC (WORD / PDF / EXCEL)    */}
          {/* ================================================================ */}
          {canViewBudgets ? (
            <TabsContent value="reports_1click" className="space-y-5 min-w-0">
              <div className="rounded-lg border border-border bg-surface-muted/40 p-3 space-y-2 min-w-0">
                <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Corte del informe oficial
                </div>
                <MetrikChipFilterBar
                  items={PERIOD_CHIP_ITEMS}
                  value={period}
                  onChange={setPeriod}
                  ariaLabel="Seleccionar corte trimestral o anual"
                />
              </div>

              {/* Informes Institucionales Superiores */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 min-w-0">
                {data.vicerrectoriaReport ? (
                  <Card className="flex flex-col justify-between rounded-xl border border-border bg-surface shadow-xs min-w-0">
                    <CardHeader className="px-4 pt-4 pb-2 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          aria-hidden="true"
                          className="inline-flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary shrink-0"
                        >
                          <Building2 className="size-4" />
                        </span>
                        <Badge tone="primary" size="sm">
                          Vicerrectoría
                        </Badge>
                      </div>
                      <CardTitle className="font-display text-base font-semibold text-fg leading-snug">
                        Informe Consolidado para Vicerrectoría de Investigación
                      </CardTitle>
                      <CardDescription className="text-xs sm:text-sm text-fg-muted leading-relaxed tabular-nums">
                        Incluye producción Scopus (
                        {data.vicerrectoriaReport.kpis.scopus2026} art. 2026),
                        tubería de{' '}
                        {data.vicerrectoriaReport.kpis.unifiedDossiersTotal}{' '}
                        expedientes (
                        {data.vicerrectoriaReport.kpis.q1q2ConcentrationPct}%
                        Q1/Q2), fondo APC, paquete ENAGO, 5 revistas,
                        cumplimiento SLA (
                        {data.vicerrectoriaReport.kpis.slaCompliancePct}%) y
                        recuperación AF-ID.
                      </CardDescription>
                    </CardHeader>
                    <CardFooter className="px-4 pb-4 pt-3 mt-2 border-t border-border">
                      <FormatButtons
                        idPrefix="vice"
                        exportingKey={exportingKey}
                        onExport={handleExportVicerrectoria}
                      />
                    </CardFooter>
                  </Card>
                ) : null}

                {/* Boletín Diagramado Vicerrectoría */}
                <Card className="flex flex-col justify-between rounded-xl border border-border bg-surface shadow-xs min-w-0">
                  <CardHeader className="px-4 pt-4 pb-2 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        aria-hidden="true"
                        className="inline-flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary shrink-0"
                      >
                        <BookOpen className="size-4" />
                      </span>
                      <Badge tone="success" size="sm">
                        8 págs. · US Letter
                      </Badge>
                    </div>
                    <CardTitle className="font-display text-base font-semibold text-fg leading-snug">
                      Boletín Ejecutivo para Vicerrectoría (Edición Diagramada)
                    </CardTitle>
                    <CardDescription className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                      Informe editorial diagramado formato revista US Letter
                      para Vicerrectoría de Investigación: libros y FILSAI San
                      Andrés, producción Scopus, apoyos APC, Compilatio, ENAGO,
                      Escuela de Editores, Jornadas y ejecución DataWave.
                    </CardDescription>
                  </CardHeader>
                  <CardFooter className="px-4 pb-4 pt-3 mt-2 border-t border-border flex flex-wrap items-center gap-2">
                    {onOpenBoletinVicerrectoria ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leftIcon={<ExternalLink aria-hidden="true" />}
                        onClick={onOpenBoletinVicerrectoria}
                      >
                        Abrir Visor Diagramado
                      </Button>
                    ) : null}
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      leftIcon={<Download aria-hidden="true" />}
                    >
                      <a
                        href="/boletin/Boletin_Gestion_Editorial_Unisimon_2026.pdf"
                        download="Informe_Boletin_Editorial_Vicerrectoria_2026.pdf"
                      >
                        Descargar PDF Oficial
                      </a>
                    </Button>
                  </CardFooter>
                </Card>

                {isSupervisor ? (
                  <Card className="flex flex-col justify-between rounded-xl border border-border bg-surface shadow-xs min-w-0">
                    <CardHeader className="px-4 pt-4 pb-2 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          aria-hidden="true"
                          className="inline-flex size-9 items-center justify-center rounded-lg bg-info-soft text-info shrink-0"
                        >
                          <Users className="size-4" />
                        </span>
                        <Badge tone="info" size="sm">
                          Evaluación y SLA
                        </Badge>
                      </div>
                      <CardTitle className="font-display text-base font-semibold text-fg leading-snug">
                        Informe Oficial de Evaluación del Equipo y SLA (Fase 3)
                      </CardTitle>
                      <CardDescription className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                        Calificación ponderada al 100% según rol operativo
                        (Coeditores, Líder Similitud, Admin. OJS, Coordinador
                        APC/ENAGO y Firmas) junto con auditoría de tiempos de
                        respuesta en días hábiles.
                      </CardDescription>
                    </CardHeader>
                    <CardFooter className="px-4 pb-4 pt-3 mt-2 border-t border-border">
                      <FormatButtons
                        idPrefix="team"
                        exportingKey={exportingKey}
                        onExport={handleExportTeam}
                      />
                    </CardFooter>
                  </Card>
                ) : null}
              </div>

              {/* Las 6 Unidades Académicas Oficiales (Decanaturas) */}
              {(data.facultyReports || []).length > 0 ? (
                <div className="space-y-3 min-w-0">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                      DOSSIERS POR UNIDAD ACADÉMICA
                    </div>
                    <h4 className="font-display text-base font-semibold text-fg mt-0.5">
                      Informes Ejecutivos Individualizados para las 6 Unidades
                      Académicas Oficiales (Decanaturas)
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 min-w-0">
                    {(data.facultyReports || []).map((f) => (
                      <Card
                        key={f.facultyId}
                        className="flex flex-col justify-between rounded-xl border border-border bg-surface shadow-xs min-w-0"
                      >
                        <CardContent className="px-4 pt-4 pb-3 space-y-2">
                          <div className="font-display text-sm sm:text-base font-semibold text-fg leading-snug">
                            {f.facultyName}
                          </div>
                          <div className="text-xs text-fg-muted tabular-nums">
                            {f.docentesCount} docentes · APC 25→26:{' '}
                            <strong className="font-semibold text-fg">
                              {f.apc2025}→{f.apc2026}
                            </strong>{' '}
                            · Libros:{' '}
                            <strong className="font-semibold text-fg">
                              {f.booksVerifiedCount}
                            </strong>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5 tabular-nums">
                            <span className="font-display text-sm font-bold text-primary">
                              {fmtCOP(f.totalInvestmentCOP)}
                            </span>
                            <Badge
                              tone={
                                f.vsMeanInvestmentPct >= 0
                                  ? 'success'
                                  : 'warning'
                              }
                              size="sm"
                            >
                              {f.vsMeanInvestmentPct >= 0
                                ? `+${f.vsMeanInvestmentPct}%`
                                : `${f.vsMeanInvestmentPct}%`}{' '}
                              vs. media
                            </Badge>
                          </div>
                        </CardContent>
                        <CardFooter className="px-4 pb-3.5 pt-2.5 border-t border-border">
                          <FormatButtons
                            idPrefix={`fac_${f.facultyId}`}
                            exportingKey={exportingKey}
                            onExport={(key, fmt) =>
                              handleExportFaculty(key, f, fmt)
                            }
                          />
                        </CardFooter>
                      </Card>
                    ))}
                  </div>
                </div>
              ) : null}
            </TabsContent>
          ) : null}

          {/* ================================================================ */}
          {/* SUB-TAB 2: SIMULADOR DE AGOTAMIENTO PRESUPUESTAL APC + ENAGO     */}
          {/* ================================================================ */}
          {canViewBudgets ? (
            <TabsContent value="budget_sim" className="space-y-4 min-w-0">
              {apc && enago && apcSimResult && enagoSimResult ? (
                <>
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      leftIcon={<RotateCcw aria-hidden="true" />}
                      onClick={resetSimulators}
                    >
                      Restablecer escenarios
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 min-w-0">
                    {/* Simulador APC (COP) */}
                    <MetrikSectionCard
                      eyebrow="BOLSA INSTITUCIONAL · COP"
                      title="Simulador Bolsa Institucional APC 2026"
                      description="Proyecta el impacto de nuevos artículos Q1/Q2 y adiciones presupuestales sobre la bolsa vigente."
                      actions={
                        <Badge
                          tone={apc.executionPct >= 90 ? 'warning' : 'success'}
                          size="sm"
                        >
                          Ejecución actual: {apc.executionPct}%
                        </Badge>
                      }
                      contentClassName="space-y-4"
                    >
                      <MetrikKpiStrip
                        columns={3}
                        items={[
                          {
                            id: 'apc_alloc',
                            label: 'Bolsa Asignada',
                            value: fmtCOP(apc.allocatedCOP),
                          },
                          {
                            id: 'apc_comm',
                            label: `Comprometido (${apc.committedCount})`,
                            value: fmtCOP(apc.committedCOP),
                          },
                          {
                            id: 'apc_avail',
                            label: 'Disponible Hoy',
                            value: fmtCOP(apc.availableCOP),
                          },
                        ]}
                      />

                      <MetrikSegmentedBar
                        ariaLabel="Distribución proyectada de la bolsa APC"
                        segments={[
                          {
                            id: 'committed',
                            label: 'Comprometido actual',
                            value: Math.max(0, apc.committedCOP),
                            tone: 'info',
                            detail: fmtCOP(apc.committedCOP),
                          },
                          {
                            id: 'sim_demand',
                            label: `Demanda simulada (+${simExtraApcArticles} art.)`,
                            value: Math.max(0, apcSimResult.extraDemandCOP),
                            tone: apcSimResult.isDeficit ? 'danger' : 'warning',
                            detail: fmtCOP(apcSimResult.extraDemandCOP),
                          },
                          {
                            id: 'remaining',
                            label: 'Saldo remanente',
                            value: Math.max(
                              0,
                              apcSimResult.projectedFinalBalanceCOP,
                            ),
                            tone: 'success',
                            detail: fmtCOP(
                              Math.max(0, apcSimResult.projectedFinalBalanceCOP),
                            ),
                          },
                        ]}
                      />

                      <div className="space-y-3.5 pt-1">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <Label htmlFor="sim-apc-articles">
                              Artículos adicionales Q1/Q2 a financiar
                            </Label>
                            <span className="font-mono font-semibold text-fg tabular-nums">
                              +{simExtraApcArticles} artículos
                            </span>
                          </div>
                          <input
                            id="sim-apc-articles"
                            type="range"
                            min={0}
                            max={35}
                            step={1}
                            value={simExtraApcArticles}
                            onChange={(e) => {
                              userTouchedSimRef.current = true;
                              setSimExtraApcArticles(Number(e.target.value));
                            }}
                            className="w-full h-2 rounded-lg accent-primary cursor-pointer"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <Label htmlFor="sim-apc-cost">
                              Costo promedio proyectado por APC
                            </Label>
                            <span className="font-mono font-semibold text-fg tabular-nums">
                              {fmtCOP(simAvgApcCostCOP)}
                            </span>
                          </div>
                          <input
                            id="sim-apc-cost"
                            type="range"
                            min={5000000}
                            max={12000000}
                            step={250000}
                            value={simAvgApcCostCOP}
                            onChange={(e) => {
                              userTouchedSimRef.current = true;
                              setSimAvgApcCostCOP(Number(e.target.value));
                            }}
                            className="w-full h-2 rounded-lg accent-primary cursor-pointer"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <Label htmlFor="sim-apc-extra">
                              Adición presupuestal simulada (Vicerrectoría)
                            </Label>
                            <span className="font-mono font-semibold text-primary tabular-nums">
                              +{fmtCOP(simExtraApcBudgetCOP)}
                            </span>
                          </div>
                          <input
                            id="sim-apc-extra"
                            type="range"
                            min={0}
                            max={350000000}
                            step={10000000}
                            value={simExtraApcBudgetCOP}
                            onChange={(e) => {
                              userTouchedSimRef.current = true;
                              setSimExtraApcBudgetCOP(Number(e.target.value));
                            }}
                            className="w-full h-2 rounded-lg accent-primary cursor-pointer"
                          />
                        </div>
                      </div>

                      <Alert
                        tone={apcSimResult.isDeficit ? 'danger' : 'success'}
                        className="tabular-nums"
                      >
                        <div>
                          <AlertTitle>
                            {apcSimResult.isDeficit
                              ? `Déficit proyectado: requiere adición de ${fmtCOP(Math.abs(apcSimResult.projectedFinalBalanceCOP))}`
                              : `Saldo remanente tras escenario: ${fmtCOP(apcSimResult.projectedFinalBalanceCOP)}`}
                          </AlertTitle>
                          <AlertDescription>
                            Capacidad máxima con bolsa simulada:{' '}
                            <strong>
                              {apcSimResult.maxArticlesPossible} artículos
                              adicionales
                            </strong>{' '}
                            (ritmo mensual actual: {fmtCOP(apc.monthlyBurnCOP)}
                            /mes).
                          </AlertDescription>
                        </div>
                      </Alert>
                    </MetrikSectionCard>

                    {/* Simulador Paquete Prepagado ENAGO (USD) */}
                    <MetrikSectionCard
                      eyebrow="PAQUETE PREPAGADO · USD"
                      title="Simulador Paquete Prepagado ENAGO"
                      description="Estima la autonomía en meses y cobertura de manuscritos del depósito prepagado en dólares."
                      actions={
                        <Badge tone="info" size="sm">
                          Autonomía: {enagoSimResult.monthsRunway} meses
                        </Badge>
                      }
                      contentClassName="space-y-4"
                    >
                      <MetrikKpiStrip
                        columns={3}
                        items={[
                          {
                            id: 'enago_dep',
                            label: 'Último Depósito',
                            value: fmtUSD(enago.latestDepositUSD),
                          },
                          {
                            id: 'enago_spent',
                            label: `Consumo 2026 (${enago.orders2026Count})`,
                            value: fmtUSD(enago.spent2026USD),
                          },
                          {
                            id: 'enago_avail',
                            label: 'Saldo Disponible',
                            value: fmtUSD(enago.availableUSD),
                          },
                        ]}
                      />

                      <MetrikSegmentedBar
                        ariaLabel="Distribución proyectada del paquete ENAGO"
                        segments={[
                          {
                            id: 'spent_2026',
                            label: 'Ejecutado 2026',
                            value: Math.max(0, enago.spent2026USD),
                            tone: 'info',
                            detail: fmtUSD(enago.spent2026USD),
                          },
                          {
                            id: 'sim_enago',
                            label: `Demanda simulada (+${simExtraEnagoManuscripts} ms.)`,
                            value: Math.max(0, enagoSimResult.extraDemandUSD),
                            tone: enagoSimResult.isDeficit
                              ? 'danger'
                              : 'warning',
                            detail: fmtUSD(enagoSimResult.extraDemandUSD),
                          },
                          {
                            id: 'rem_enago',
                            label: 'Saldo proyectado',
                            value: Math.max(0, enagoSimResult.projectedFinalUSD),
                            tone: 'success',
                            detail: fmtUSD(
                              Math.max(0, enagoSimResult.projectedFinalUSD),
                            ),
                          },
                        ]}
                      />

                      <div className="space-y-3.5 pt-1">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <Label htmlFor="sim-enago-ms">
                              Manuscritos adicionales a traducir / editar
                            </Label>
                            <span className="font-mono font-semibold text-fg tabular-nums">
                              +{simExtraEnagoManuscripts} manuscritos
                            </span>
                          </div>
                          <input
                            id="sim-enago-ms"
                            type="range"
                            min={0}
                            max={80}
                            step={1}
                            value={simExtraEnagoManuscripts}
                            onChange={(e) => {
                              userTouchedSimRef.current = true;
                              setSimExtraEnagoManuscripts(
                                Number(e.target.value),
                              );
                            }}
                            className="w-full h-2 rounded-lg accent-primary cursor-pointer"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <Label htmlFor="sim-enago-avg">
                              Costo promedio USD por manuscrito
                            </Label>
                            <span className="font-mono font-semibold text-fg tabular-nums">
                              {fmtUSD(simAvgEnagoUSD)}
                            </span>
                          </div>
                          <input
                            id="sim-enago-avg"
                            type="range"
                            min={180}
                            max={650}
                            step={15}
                            value={simAvgEnagoUSD}
                            onChange={(e) => {
                              userTouchedSimRef.current = true;
                              setSimAvgEnagoUSD(Number(e.target.value));
                            }}
                            className="w-full h-2 rounded-lg accent-primary cursor-pointer"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <Label htmlFor="sim-enago-topup">
                              Recarga prepagada simulada (USD)
                            </Label>
                            <span className="font-mono font-semibold text-primary tabular-nums">
                              +{fmtUSD(simExtraEnagoDepositUSD)}
                            </span>
                          </div>
                          <input
                            id="sim-enago-topup"
                            type="range"
                            min={0}
                            max={80000}
                            step={5000}
                            value={simExtraEnagoDepositUSD}
                            onChange={(e) => {
                              userTouchedSimRef.current = true;
                              setSimExtraEnagoDepositUSD(
                                Number(e.target.value),
                              );
                            }}
                            className="w-full h-2 rounded-lg accent-primary cursor-pointer"
                          />
                        </div>
                      </div>

                      <Alert
                        tone={enagoSimResult.isDeficit ? 'danger' : 'info'}
                        className="tabular-nums"
                      >
                        <div>
                          <AlertTitle>
                            {enagoSimResult.isDeficit
                              ? `Saldo insuficiente: requiere recarga mínima de ${fmtUSD(Math.abs(enagoSimResult.projectedFinalUSD))}`
                              : `Saldo proyectado en bolsa ENAGO: ${fmtUSD(enagoSimResult.projectedFinalUSD)}`}
                          </AlertTitle>
                          <AlertDescription>
                            Cobertura disponible total:{' '}
                            <strong>
                              {enagoSimResult.totalManuscriptsCapacity}{' '}
                              manuscritos
                            </strong>{' '}
                            (consumo promedio 2026:{' '}
                            {fmtUSD(enago.monthlyBurnUSD)}/mes).
                          </AlertDescription>
                        </div>
                      </Alert>
                    </MetrikSectionCard>
                  </div>
                </>
              ) : (
                <EmptyState
                  icon={<TrendingUp aria-hidden="true" />}
                  title="Simulador presupuestal no disponible"
                  description="No se encontraron datos de ejecución APC o ENAGO para simular escenarios."
                />
              )}
            </TabsContent>
          ) : null}

          {/* ================================================================ */}
          {/* SUB-TAB 3: PREDICTOR CITESCORE / SJR DE LAS 5 REVISTAS           */}
          {/* ================================================================ */}
          <TabsContent value="journals_pred" className="min-w-0">
            <JournalQuartilePredictor initialJournals={data.journalsPredictor} />
          </TabsContent>
        </Tabs>
      </MetrikSectionCard>
    </div>
  );
}
