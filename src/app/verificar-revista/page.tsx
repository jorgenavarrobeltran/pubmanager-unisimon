'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Layers,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  fetchAndCacheJson,
  readInstantClientCache,
} from '@/lib/clientFastCache';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import { useAuth } from '@/contexts/AuthContext';
import { canViewPredictiveJournalRadar } from '@/lib/roleAccessMatrix';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  MetrikSegmentedBar,
  MetrikShareViewButton,
  Progress,
  Separator,
  Tabs,
  TabsContent,
  TabsTrigger,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikKpiItem,
  type MetrikSegmentItem,
} from '@/components/ui/metrik-patterns';

/* ─── Contratos Tipados del Radar Predictivo y Catálogo CSAB ─────────────── */

type PredictiveRiskTier =
  | 'VERDE_SEGURA'
  | 'NIVEL_X_OBSERVACION'
  | 'ROJO_CRITICO_O_DESCONTINUADA';

type PredictiveFactorStatus = 'ok' | 'warning' | 'danger' | 'neutral';

interface RadarPredictiveRiskFactor {
  key: string;
  label: string;
  methodologyRef: string;
  status: PredictiveFactorStatus;
  pointsAdded: number;
  maxPoints: number;
  metricValue: string;
  explanation: string;
}

interface RadarPredictiveRisk {
  score: number;
  tier: PredictiveRiskTier;
  tierLabel: string;
  summaryVerdict: string;
  volumeSurgeRatio: number | null;
  scopeMismatch: boolean;
  factors: RadarPredictiveRiskFactor[];
}

interface ActiveRadarJournalItem {
  journalKey: string;
  title: string;
  publisher: string | null;
  issn: string | null;
  quartile: string;
  unisimonTotalDocs: number;
  unisimonRecentDocs: number;
  unisimonRecentApcCount: number;
  unisimonCitations: number;
  topFaculties: string[];
  totalDocsYear: number | null;
  volumeSurgeRatio: number | null;
  predictiveRisk: RadarPredictiveRisk;
}

interface DiscontinuedCatalogItem {
  sourceKey: string;
  sourceId: string | null;
  officialTitle: string;
  publisher: string | null;
  issns: string[];
  status: 'DESCONTINUADA_SCOPUS' | 'NO_INDEXADA_SCOPUS';
  discontinuedDateLabel: string | null;
  statusReason: string | null;
  hijackAlert: string | null;
  unisimonIndexedPreCutoffDocs: number;
  unisimonUnindexedApcCount: number;
  unisimonCitations: number;
  lastUnisimonYear: number | null;
}

interface JournalRiskRadarResponse {
  updatedAt: string;
  summary: {
    activeAuditedCount: number;
    nivelXCount: number;
    volumeSurgeCount: number;
    highConcentrationCount: number;
    discontinuedCatalogCount: number;
    totalHistoricalPreCutoffDocs: number;
    totalUnindexedApcBounced: number;
  };
  activeRadarJournals: ActiveRadarJournalItem[];
  discontinuedCatalog: DiscontinuedCatalogItem[];
}

interface JournalPredatoryCheckerSeedProps {
  initialJournalName?: string;
  initialIssn?: string;
  initialFaculty?: string;
  autoRunOnMount?: boolean;
}

interface CheckerSeedState {
  key: string;
  journalName: string;
  issn: string;
  faculty: string;
  autoRun: boolean;
}

const JournalPredatoryChecker = dynamic<JournalPredatoryCheckerSeedProps>(
  () => import('@/components/JournalPredatoryChecker'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);

/* ─── Constantes de Navegación y Filtros Sincronizados con URL ───────────── */

const VERIFICAR_TABS = ['evaluador', 'radar-activas', 'descontinuadas'] as const;
type VerificarTab = (typeof VERIFICAR_TABS)[number];

const RADAR_FILTERS = [
  'TODAS',
  'NIVEL_X',
  'VOLUMEN',
  'CONCENTRACION',
  'SEGURAS',
] as const;
type RadarFilter = (typeof RADAR_FILTERS)[number];

const CATALOG_FILTERS = [
  'TODAS',
  'DESCONTINUADA_SCOPUS',
  'NO_INDEXADA_SCOPUS',
  'CLONACION',
  'CON_APC_REBOTADO',
] as const;
type CatalogFilter = (typeof CATALOG_FILTERS)[number];

const RADAR_CACHE_KEY = 'journal_risk_radar_v1';

const RADAR_FILTER_LABELS: Record<RadarFilter, string> = {
  TODAS: 'Todas las activas',
  NIVEL_X: 'En Observación Nivel X / Riesgo >= 30',
  VOLUMEN: 'Inflación de Volumen >= 1,65x',
  CONCENTRACION: 'Concentración Unisimón >= 10 docs',
  SEGURAS: 'Nivel Verde · Sólidas',
};

const CATALOG_FILTER_LABELS: Record<CatalogFilter, string> = {
  TODAS: 'Todo el catálogo bloqueado',
  DESCONTINUADA_SCOPUS: 'Descontinuadas de Scopus',
  NO_INDEXADA_SCOPUS: 'No Indexadas en Scopus',
  CLONACION: 'Con alerta de clonación / hijacking',
  CON_APC_REBOTADO: 'Con giros APC rebotados post-corte',
};

const SCIENTIFIC_PREDICTORS: ReadonlyArray<{
  code: string;
  title: string;
  detail: string;
}> = [
  {
    code: 'P1',
    title: 'Elsevier Radar + Regla 2 años (<= 50% pares)',
    detail: 'Rendimiento de citación, autocitas anómalas y permanencia mínima frente a revistas homólogas ASJC.',
  },
  {
    code: 'P2',
    title: 'Inflación de Volumen (>= 1,65x · Hanson et al.)',
    detail: 'Crecimiento abrupto de artículos anuales frente a la media trianual previa (sobreproducción / números especiales).',
  },
  {
    code: 'P3',
    title: 'Deriva Temática ASJC (Scope Mismatch)',
    detail: 'Desalineación entre las áreas temáticas declaradas de la revista y la facultad/línea disciplinar sometida.',
  },
  {
    code: 'P4',
    title: 'Concentración Institucional (Nivel X Noruego)',
    detail: 'Acumulación reiterada de publicaciones institucionales en fuentes Q3/Q4 con señales de baja selectividad.',
  },
  {
    code: 'P5',
    title: 'Gobernanza Editorial y Registro DOAJ',
    detail: 'Transparencia del comité editorial, políticas de revisión por pares, cobros APC verificables y sello DOAJ.',
  },
];

/* ─── Utilidades Puras de Presentación y Ordenamiento ────────────────────── */

function getQuartileBadgeTone(quartile: string): MetrikBadgeTone {
  const clean = quartile.trim().toUpperCase();
  if (clean === 'Q1') return 'primary';
  if (clean === 'Q2') return 'success';
  if (clean === 'Q3') return 'warning';
  if (clean === 'Q4') return 'danger';
  return 'neutral';
}

function getQuartileSortRank(quartile: string): number {
  const clean = quartile.trim().toUpperCase();
  if (clean === 'Q1') return 1;
  if (clean === 'Q2') return 2;
  if (clean === 'Q3') return 3;
  if (clean === 'Q4') return 4;
  return 99;
}

function getRiskTierMeta(tier: PredictiveRiskTier): {
  shortLabel: string;
  tone: MetrikBadgeTone;
} {
  if (tier === 'VERDE_SEGURA') {
    return { shortLabel: 'Verde', tone: 'success' };
  }
  if (tier === 'NIVEL_X_OBSERVACION') {
    return { shortLabel: 'Nivel X', tone: 'warning' };
  }
  return { shortLabel: 'Crítico', tone: 'danger' };
}

function getFactorStatusMeta(status: PredictiveFactorStatus): {
  label: string;
  tone: MetrikBadgeTone;
} {
  if (status === 'ok') return { label: 'Sin alerta', tone: 'success' };
  if (status === 'warning') return { label: 'Observación', tone: 'warning' };
  if (status === 'danger') return { label: 'Riesgo alto', tone: 'danger' };
  return { label: 'Referencial', tone: 'neutral' };
}

function resolveVolumeRatio(item: ActiveRadarJournalItem): number | null {
  const raw = item.volumeSurgeRatio ?? item.predictiveRisk.volumeSurgeRatio;
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return null;
  return raw;
}

function matchesActiveRadarFilter(
  item: ActiveRadarJournalItem,
  filter: RadarFilter,
): boolean {
  if (filter === 'TODAS') return true;
  const ratio = resolveVolumeRatio(item);
  if (filter === 'NIVEL_X') {
    return (
      item.predictiveRisk.tier !== 'VERDE_SEGURA' ||
      item.predictiveRisk.score >= 30
    );
  }
  if (filter === 'VOLUMEN') {
    return ratio !== null && ratio >= 1.65;
  }
  if (filter === 'CONCENTRACION') {
    return item.unisimonTotalDocs >= 10 || item.unisimonRecentDocs >= 10;
  }
  return (
    item.predictiveRisk.tier === 'VERDE_SEGURA' &&
    item.predictiveRisk.score < 30
  );
}

function matchesDiscontinuedFilter(
  item: DiscontinuedCatalogItem,
  filter: CatalogFilter,
): boolean {
  if (filter === 'TODAS') return true;
  if (filter === 'DESCONTINUADA_SCOPUS') {
    return item.status === 'DESCONTINUADA_SCOPUS';
  }
  if (filter === 'NO_INDEXADA_SCOPUS') {
    return item.status === 'NO_INDEXADA_SCOPUS';
  }
  if (filter === 'CLONACION') {
    return Boolean(item.hijackAlert && item.hijackAlert.trim().length > 0);
  }
  return item.unisimonUnindexedApcCount > 0;
}

/* ─── Página Principal del Módulo de 3 Pestañas ──────────────────────────── */

export default function VerificarRevistaPublicPage() {
  const { profile } = useAuth();
  const canSeePredictiveRadar = canViewPredictiveJournalRadar(profile?.role);
  const seedSeqRef = useRef(0);

  const [activeTab, setActiveTab] = useState<VerificarTab>(() =>
    readInitialUrlParam<VerificarTab>('tab', 'evaluador', VERIFICAR_TABS),
  );
  const effectiveActiveTab: VerificarTab =
    !canSeePredictiveRadar && activeTab === 'radar-activas' ? 'evaluador' : activeTab;
  const [radarFilter, setRadarFilter] = useState<RadarFilter>(() =>
    readInitialUrlParam<RadarFilter>('seg', 'TODAS', RADAR_FILTERS),
  );
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>(() =>
    readInitialUrlParam<CatalogFilter>('cat', 'TODAS', CATALOG_FILTERS),
  );

  const [checkerSeed, setCheckerSeed] = useState<CheckerSeedState>(() => {
    const journalName = readInitialUrlParam('journal', '');
    const issn = readInitialUrlParam('issn', '');
    const faculty = readInitialUrlParam('faculty', '');
    const hasInitialQuery =
      journalName.trim().length > 0 || issn.trim().length > 0;
    return {
      key: hasInitialQuery ? `url-seed-${journalName}-${issn}` : 'initial',
      journalName,
      issn,
      faculty,
      autoRun: hasInitialQuery,
    };
  });

  const [radarData, setRadarData] = useState<JournalRiskRadarResponse | null>(() =>
    readInstantClientCache<JournalRiskRadarResponse>(RADAR_CACHE_KEY),
  );
  const [radarError, setRadarError] = useState<string | null>(null);
  const [initialFetchDone, setInitialFetchDone] = useState<boolean>(
    () => readInstantClientCache<JournalRiskRadarResponse>(RADAR_CACHE_KEY) !== null,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  const [selectedActiveDetail, setSelectedActiveDetail] =
    useState<ActiveRadarJournalItem | null>(null);
  const [selectedDiscontinuedDetail, setSelectedDiscontinuedDetail] =
    useState<DiscontinuedCatalogItem | null>(null);

  // Sincronización limpia con barra de direcciones para enlaces compartibles
  useEffect(() => {
    syncParamsToUrl(
      {
        tab: effectiveActiveTab,
        seg: canSeePredictiveRadar ? radarFilter : 'TODAS',
        cat: catalogFilter,
      },
      {
        tab: 'evaluador',
        seg: 'TODAS',
        cat: 'TODAS',
      },
    );
  }, [effectiveActiveTab, canSeePredictiveRadar, radarFilter, catalogFilter]);

  // Carga SWR en segundo plano (0 ms si existe en caché cliente; cero setState síncrono)
  useEffect(() => {
    let cancelled = false;

    async function hydrateRadar() {
      try {
        const json = await fetchAndCacheJson<JournalRiskRadarResponse>(
          RADAR_CACHE_KEY,
          '/api/journal-risk-radar',
        );
        if (cancelled) return;
        if (json) {
          setRadarData(json);
          setRadarError(null);
        } else {
          setRadarError(
            (prev) =>
              prev ??
              'No fue posible obtener el radar predictivo y catálogo de revistas excluidas.',
          );
        }
      } catch {
        if (!cancelled) {
          setRadarError(
            'Error de conexión al consultar el radar predictivo de revistas.',
          );
        }
      } finally {
        if (!cancelled) {
          setInitialFetchDone(true);
        }
      }
    }

    void hydrateRadar();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRefreshRadar = useCallback(async () => {
    setIsRefreshing(true);
    setRadarError(null);
    try {
      const json = await fetchAndCacheJson<JournalRiskRadarResponse>(
        RADAR_CACHE_KEY,
        '/api/journal-risk-radar',
        true,
      );
      if (json) {
        setRadarData(json);
        toast.success('Radar predictivo y catálogo oficial actualizados.');
      } else {
        setRadarError(
          'No fue posible actualizar los datos del radar predictivo.',
        );
      }
    } catch {
      setRadarError(
        'Error de red al intentar actualizar el radar predictivo.',
      );
    } finally {
      setIsRefreshing(false);
      setInitialFetchDone(true);
    }
  }, []);

  const handleLaunchLiveEvaluator = useCallback(
    (params: {
      journalName: string;
      issn?: string | null;
      faculty?: string | null;
    }) => {
      seedSeqRef.current += 1;
      setCheckerSeed({
        key: `live-seed-${seedSeqRef.current}`,
        journalName: params.journalName,
        issn: params.issn ?? '',
        faculty: params.faculty ?? '',
        autoRun: true,
      });
      setSelectedActiveDetail(null);
      setSelectedDiscontinuedDetail(null);
      setActiveTab('evaluador');
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [],
  );

  const handleResetEvaluatorSeed = useCallback(() => {
    seedSeqRef.current += 1;
    setCheckerSeed({
      key: `reset-seed-${seedSeqRef.current}`,
      journalName: '',
      issn: '',
      faculty: '',
      autoRun: false,
    });
  }, []);

  const handleExportExcel = useCallback(async () => {
    setExportingExcel(true);
    try {
      let payload = radarData;
      if (!payload) {
        payload = await fetchAndCacheJson<JournalRiskRadarResponse>(
          RADAR_CACHE_KEY,
          '/api/journal-risk-radar',
        );
        if (payload) {
          setRadarData(payload);
        }
      }

      if (!payload) {
        toast.error(
          'No hay datos disponibles del radar para exportar en este momento.',
        );
        return;
      }

      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      const activeSheetRows = payload.activeRadarJournals.map((item, index) => {
        const ratio = resolveVolumeRatio(item);
        return {
          No: index + 1,
          Revista_Activa: item.title,
          Editorial: item.publisher ?? 'No reportada',
          ISSN: item.issn ?? 'S/D',
          Cuartil_SCImago: item.quartile || 'S/C',
          Score_Predictivo_CSAB_0_100: item.predictiveRisk.score,
          Nivel_Preventivo: item.predictiveRisk.tierLabel,
          Codigo_Nivel: item.predictiveRisk.tier,
          Ratio_Inflacion_Volumen_vs_3a: ratio !== null ? Number(ratio.toFixed(2)) : '',
          Docs_Globales_Anio: item.totalDocsYear ?? '',
          Deriva_Tematica_ASJC: item.predictiveRisk.scopeMismatch ? 'SI' : 'NO',
          Arts_Unisimon_Recientes_2023_2026: item.unisimonRecentDocs,
          Arts_Unisimon_Historicos: item.unisimonTotalDocs,
          Giros_APC_Recientes: item.unisimonRecentApcCount,
          Citaciones_Unisimon: item.unisimonCitations,
          Facultades_Principales: item.topFaculties.join(' | '),
          Dictamen_Preventivo_CSAB: item.predictiveRisk.summaryVerdict,
        };
      });

      const discontinuedSheetRows = payload.discontinuedCatalog.map(
        (item, index) => ({
          No: index + 1,
          Revista_Excluida_Oficial: item.officialTitle,
          Editorial: item.publisher ?? 'No reportada',
          ISSN_eISSN: item.issns.join(', ') || 'S/D',
          Scopus_Source_ID: item.sourceId ?? 'S/D',
          Estado_Oficial:
            item.status === 'DESCONTINUADA_SCOPUS'
              ? 'Descontinuada de Scopus'
              : 'No Indexada en Scopus',
          Fecha_Corte_CSAB: item.discontinuedDateLabel ?? 'S/D',
          Motivo_Corte_CSAB: item.statusReason ?? 'Exclusión editorial oficial',
          Alerta_Clonacion_Hijacking: item.hijackAlert ?? 'Sin alerta reportada',
          Arts_Unisimon_PreCorte_Validos: item.unisimonIndexedPreCutoffDocs,
          Giros_APC_Rebotados_PostCorte: item.unisimonUnindexedApcCount,
          Citaciones_Unisimon: item.unisimonCitations,
          Ultimo_Anio_Unisimon: item.lastUnisimonYear ?? '',
        }),
      );

      const wsDiscontinued = XLSX.utils.json_to_sheet(discontinuedSheetRows);
      wsDiscontinued['!cols'] = [
        { wch: 6 },
        { wch: 44 },
        { wch: 28 },
        { wch: 22 },
        { wch: 18 },
        { wch: 24 },
        { wch: 18 },
        { wch: 44 },
        { wch: 42 },
        { wch: 20 },
        { wch: 20 },
        { wch: 16 },
        { wch: 16 },
      ];

      const dateStamp = new Date().toISOString().slice(0, 10);

      if (canSeePredictiveRadar) {
        const wsActive = XLSX.utils.json_to_sheet(activeSheetRows);
        wsActive['!cols'] = [
          { wch: 6 },
          { wch: 42 },
          { wch: 28 },
          { wch: 14 },
          { wch: 12 },
          { wch: 18 },
          { wch: 26 },
          { wch: 26 },
          { wch: 18 },
          { wch: 16 },
          { wch: 14 },
          { wch: 20 },
          { wch: 18 },
          { wch: 16 },
          { wch: 16 },
          { wch: 34 },
          { wch: 56 },
        ];

        XLSX.utils.book_append_sheet(wb, wsActive, '1_Radar_Revistas_Activas');
        XLSX.utils.book_append_sheet(
          wb,
          wsDiscontinued,
          '2_52_Revistas_Descontinuadas',
        );

        await downloadStyledInstitutionalWorkbook(
          wb,
          `Radar_Predictivo_y_Catalogo_Descontinuadas_Unisimon_${dateStamp}.xlsx`,
          {
            reportTitle:
              'Radar Predictivo CSAB de Revistas Activas y Catálogo de Fuentes Excluidas',
            subtitle: `Portafolio activo auditado: ${payload.activeRadarJournals.length} revistas · Catálogo excluido: ${payload.discontinuedCatalog.length} fuentes`,
            includeBanner: true,
          },
        );
        toast.success(
          'Libro Excel exportado con las 2 hojas institucionales del radar y catálogo.',
        );
      } else {
        XLSX.utils.book_append_sheet(
          wb,
          wsDiscontinued,
          'Revistas_Descontinuadas_Scopus',
        );

        await downloadStyledInstitutionalWorkbook(
          wb,
          `Catalogo_Revistas_Descontinuadas_Scopus_Unisimon_${dateStamp}.xlsx`,
          {
            reportTitle:
              'Catálogo Institucional de Fuentes Descontinuadas o Excluidas de Scopus',
            subtitle: `Fuentes excluidas registradas para verificación docente: ${payload.discontinuedCatalog.length} revistas`,
            includeBanner: true,
          },
        );
        toast.success(
          'Catálogo Excel de revistas descontinuadas exportado exitosamente.',
        );
      }
    } catch {
      toast.error('Ocurrió un error al generar el archivo Excel.');
    } finally {
      setExportingExcel(false);
    }
  }, [canSeePredictiveRadar, radarData]);

  const isRadarLoading =
    !initialFetchDone && radarData === null && radarError === null;

  /* ─── Agregaciones en una sola pasada (Active Radar) ───────────────────── */

  const activeAggregates = useMemo(() => {
    const list = radarData?.activeRadarJournals ?? [];
    let nivelX = 0;
    let volume = 0;
    let concentration = 0;
    let safe = 0;
    let greenTier = 0;
    let observationTier = 0;
    let criticalTier = 0;

    for (const item of list) {
      const ratio = resolveVolumeRatio(item);
      if (
        item.predictiveRisk.tier !== 'VERDE_SEGURA' ||
        item.predictiveRisk.score >= 30
      ) {
        nivelX += 1;
      }
      if (ratio !== null && ratio >= 1.65) {
        volume += 1;
      }
      if (item.unisimonTotalDocs >= 10 || item.unisimonRecentDocs >= 10) {
        concentration += 1;
      }
      if (
        item.predictiveRisk.tier === 'VERDE_SEGURA' &&
        item.predictiveRisk.score < 30
      ) {
        safe += 1;
      }

      if (item.predictiveRisk.tier === 'VERDE_SEGURA') {
        greenTier += 1;
      } else if (item.predictiveRisk.tier === 'NIVEL_X_OBSERVACION') {
        observationTier += 1;
      } else {
        criticalTier += 1;
      }
    }

    return {
      total: list.length,
      nivelX,
      volume,
      concentration,
      safe,
      greenTier,
      observationTier,
      criticalTier,
    };
  }, [radarData]);

  const activeChipItems = useMemo<MetrikChipFilterItem<RadarFilter>[]>(
    () => [
      {
        value: 'TODAS',
        label: 'Todas las activas',
        count: activeAggregates.total,
      },
      {
        value: 'NIVEL_X',
        label: 'En Observación Nivel X / Riesgo >= 30',
        count: activeAggregates.nivelX,
      },
      {
        value: 'VOLUMEN',
        label: 'Inflación de Volumen >= 1,65x',
        count: activeAggregates.volume,
      },
      {
        value: 'CONCENTRACION',
        label: 'Concentración Unisimón >= 10 docs',
        count: activeAggregates.concentration,
      },
      {
        value: 'SEGURAS',
        label: 'Nivel Verde · Sólidas',
        count: activeAggregates.safe,
      },
    ],
    [activeAggregates],
  );

  const activeSegments = useMemo<MetrikSegmentItem[]>(
    () => [
      {
        id: 'verde',
        label: 'Nivel Verde · Sólidas',
        value: activeAggregates.greenTier,
        tone: 'success',
        detail: `${activeAggregates.greenTier.toLocaleString('es-CO')} revistas`,
      },
      {
        id: 'nivel-x',
        label: 'En Observación Preventiva (Nivel X)',
        value: activeAggregates.observationTier,
        tone: 'warning',
        detail: `${activeAggregates.observationTier.toLocaleString('es-CO')} revistas`,
      },
      {
        id: 'critico',
        label: 'Riesgo Crítico CSAB',
        value: activeAggregates.criticalTier,
        tone: 'danger',
        detail: `${activeAggregates.criticalTier.toLocaleString('es-CO')} revistas`,
      },
    ],
    [activeAggregates],
  );

  const filteredActiveJournals = useMemo(() => {
    const list = radarData?.activeRadarJournals ?? [];
    if (radarFilter === 'TODAS') return list;
    return list.filter((item) => matchesActiveRadarFilter(item, radarFilter));
  }, [radarData, radarFilter]);

  const activeRadarKpis = useMemo<MetrikKpiItem[]>(() => {
    const summary = radarData?.summary;
    return [
      {
        id: 'activas-auditadas',
        label: 'Revistas Activas Auditadas',
        value: (summary?.activeAuditedCount ?? 0).toLocaleString('es-CO'),
        hint: 'Portafolio activo Unisimón 2023–2026',
        badge: { text: 'Portafolio', tone: 'primary' },
        icon: <ShieldCheck aria-hidden="true" />,
        active: radarFilter === 'TODAS',
        onClick: () => setRadarFilter('TODAS'),
      },
      {
        id: 'nivel-x-observacion',
        label: 'En Observación Preventiva (Nivel X)',
        value: (summary?.nivelXCount ?? 0).toLocaleString('es-CO'),
        hint: 'Revisión previa antes de someter o girar APC',
        badge: { text: 'Nivel X', tone: 'warning' },
        icon: <AlertTriangle aria-hidden="true" />,
        active: radarFilter === 'NIVEL_X',
        onClick: () =>
          setRadarFilter((prev) => (prev === 'NIVEL_X' ? 'TODAS' : 'NIVEL_X')),
      },
      {
        id: 'inflacion-volumen',
        label: 'Alerta Inflación de Volumen (>=1,65x)',
        value: (summary?.volumeSurgeCount ?? 0).toLocaleString('es-CO'),
        hint: 'Metodología Elsevier Radar / Hanson et al.',
        badge: { text: '>= 1,65x', tone: 'danger' },
        icon: <TrendingUp aria-hidden="true" />,
        active: radarFilter === 'VOLUMEN',
        onClick: () =>
          setRadarFilter((prev) => (prev === 'VOLUMEN' ? 'TODAS' : 'VOLUMEN')),
      },
      {
        id: 'alta-concentracion',
        label: 'Alta Concentración Unisimón (Q3/Q4)',
        value: (summary?.highConcentrationCount ?? 0).toLocaleString('es-CO'),
        hint: 'Metodología Registro Noruego Nivel X',
        badge: { text: 'Q3 / Q4', tone: 'info' },
        icon: <Layers aria-hidden="true" />,
        active: radarFilter === 'CONCENTRACION',
        onClick: () =>
          setRadarFilter((prev) =>
            prev === 'CONCENTRACION' ? 'TODAS' : 'CONCENTRACION',
          ),
      },
    ];
  }, [radarData, radarFilter]);

  /* ─── Agregaciones en una sola pasada (Catálogo 52 Descontinuadas) ─────── */

  const catalogAggregates = useMemo(() => {
    const list = radarData?.discontinuedCatalog ?? [];
    let discontinuedScopus = 0;
    let notIndexedScopus = 0;
    let hijack = 0;
    let apcBounced = 0;

    for (const item of list) {
      if (item.status === 'DESCONTINUADA_SCOPUS') {
        discontinuedScopus += 1;
      } else {
        notIndexedScopus += 1;
      }
      if (item.hijackAlert && item.hijackAlert.trim().length > 0) {
        hijack += 1;
      }
      if (item.unisimonUnindexedApcCount > 0) {
        apcBounced += 1;
      }
    }

    return {
      total: list.length,
      discontinuedScopus,
      notIndexedScopus,
      hijack,
      apcBounced,
    };
  }, [radarData]);

  const catalogChipItems = useMemo<MetrikChipFilterItem<CatalogFilter>[]>(() => {
    const items: MetrikChipFilterItem<CatalogFilter>[] = [
      {
        value: 'TODAS',
        label: 'Todo el catálogo',
        count: catalogAggregates.total,
      },
      {
        value: 'DESCONTINUADA_SCOPUS',
        label: 'Descontinuadas de Scopus',
        count: catalogAggregates.discontinuedScopus,
      },
      {
        value: 'NO_INDEXADA_SCOPUS',
        label: 'No Indexadas en Scopus',
        count: catalogAggregates.notIndexedScopus,
      },
    ];
    if (catalogAggregates.hijack > 0) {
      items.push({
        value: 'CLONACION',
        label: 'Con alerta de clonación',
        count: catalogAggregates.hijack,
      });
    }
    if (catalogAggregates.apcBounced > 0) {
      items.push({
        value: 'CON_APC_REBOTADO',
        label: 'Con giros APC rebotados',
        count: catalogAggregates.apcBounced,
      });
    }
    return items;
  }, [catalogAggregates]);

  const filteredDiscontinuedCatalog = useMemo(() => {
    const list = radarData?.discontinuedCatalog ?? [];
    if (catalogFilter === 'TODAS') return list;
    return list.filter((item) => matchesDiscontinuedFilter(item, catalogFilter));
  }, [radarData, catalogFilter]);

  const discontinuedKpis = useMemo<MetrikKpiItem[]>(() => {
    const summary = radarData?.summary;
    const totalBlocked = summary?.discontinuedCatalogCount ?? 52;
    const compositionHint =
      catalogAggregates.total > 0
        ? `${catalogAggregates.discontinuedScopus} descontinuadas + ${catalogAggregates.notIndexedScopus} no indexadas`
        : '50 descontinuadas + 2 no indexadas';

    return [
      {
        id: 'fuentes-bloqueadas',
        label: 'Fuentes Bloqueadas en Catálogo',
        value: totalBlocked.toLocaleString('es-CO'),
        hint: compositionHint,
        badge: { text: 'Catálogo CSAB', tone: 'danger' },
        icon: <ShieldAlert aria-hidden="true" />,
        active: catalogFilter === 'TODAS',
        onClick: () => setCatalogFilter('TODAS'),
      },
      {
        id: 'historicos-pre-corte',
        label: 'Artículos Históricos Pre-Corte',
        value: (summary?.totalHistoricalPreCutoffDocs ?? 0).toLocaleString(
          'es-CO',
        ),
        hint: 'Permanecen válidos en archivo Scopus',
        badge: { text: 'Válidos pre-corte', tone: 'info' },
        icon: <BookOpen aria-hidden="true" />,
      },
      {
        id: 'apc-rebotados-post-corte',
        label: 'Giros APC Rebotados Post-Corte',
        value: (summary?.totalUnindexedApcBounced ?? 0).toLocaleString('es-CO'),
        hint: 'Motivo del bloqueo ex-ante en /solicitar',
        badge: { text: 'Bloqueo ex-ante', tone: 'warning' },
        icon: <XCircle aria-hidden="true" />,
        active: catalogFilter === 'CON_APC_REBOTADO',
        onClick: () =>
          setCatalogFilter((prev) =>
            prev === 'CON_APC_REBOTADO' ? 'TODAS' : 'CON_APC_REBOTADO',
          ),
      },
    ];
  }, [radarData, catalogAggregates, catalogFilter]);

  /* ─── Búsqueda y Columnas de MetrikDataTable ───────────────────────────── */

  const searchActiveRadarRow = useCallback(
    (row: ActiveRadarJournalItem, q: string) => {
      const haystack = `${row.title} ${row.publisher ?? ''} ${row.issn ?? ''} ${row.quartile} ${row.predictiveRisk.tierLabel} ${row.topFaculties.join(' ')}`.toLowerCase();
      return haystack.includes(q);
    },
    [],
  );

  const searchDiscontinuedRow = useCallback(
    (row: DiscontinuedCatalogItem, q: string) => {
      const statusLabel =
        row.status === 'DESCONTINUADA_SCOPUS'
          ? 'descontinuada de scopus'
          : 'no indexada en scopus';
      const haystack = `${row.officialTitle} ${row.publisher ?? ''} ${row.issns.join(' ')} ${row.sourceId ?? ''} ${statusLabel} ${row.discontinuedDateLabel ?? ''} ${row.statusReason ?? ''} ${row.hijackAlert ?? ''}`.toLowerCase();
      return haystack.includes(q);
    },
    [],
  );

  const activeRadarColumns = useMemo<ColumnDef<ActiveRadarJournalItem>[]>(
    () => [
      {
        id: 'revista_activa',
        header: 'Revista Activa e ISSN',
        accessorFn: (row) => row.title,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="space-y-1 min-w-0">
              <div className="font-semibold text-fg leading-snug break-words">
                {item.title}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
                <span className="break-words">
                  {item.publisher ?? 'Editorial no reportada'}
                </span>
                <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                  {item.issn ? `ISSN ${item.issn}` : 'ISSN S/D'}
                </span>
                {item.predictiveRisk.scopeMismatch ? (
                  <Badge tone="warning" size="sm">
                    Deriva ASJC
                  </Badge>
                ) : null}
              </div>
            </div>
          );
        },
      },
      {
        id: 'cuartil',
        header: 'Cuartil',
        accessorFn: (row) => getQuartileSortRank(row.quartile),
        cell: ({ row }) => {
          const q = row.original.quartile || 'S/C';
          return (
            <Badge tone={getQuartileBadgeTone(q)} size="sm" className="font-mono">
              {q}
            </Badge>
          );
        },
      },
      {
        id: 'score_predictivo',
        header: 'Score Predictivo CSAB',
        accessorFn: (row) => row.predictiveRisk.score,
        cell: ({ row }) => {
          const risk = row.original.predictiveRisk;
          const meta = getRiskTierMeta(risk.tier);
          return (
            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              <Badge tone={meta.tone} size="sm" dot>
                {meta.shortLabel}
              </Badge>
              <span className="font-mono text-xs font-semibold text-fg tabular-nums">
                {`${risk.score}/100`}
              </span>
            </div>
          );
        },
      },
      {
        id: 'dinamica_volumen',
        header: 'Dinámica Volumen',
        accessorFn: (row) => resolveVolumeRatio(row) ?? 0,
        cell: ({ row }) => {
          const item = row.original;
          const ratio = resolveVolumeRatio(item);
          const isSurge = ratio !== null && ratio >= 1.65;
          return (
            <div className="space-y-0.5 tabular-nums min-w-0">
              <div
                className={cn(
                  'font-mono text-xs font-semibold',
                  isSurge ? 'text-danger' : 'text-fg',
                )}
              >
                {ratio !== null ? `${ratio}x vs 3a` : 'Estable / S/D'}
              </div>
              {item.totalDocsYear !== null ? (
                <div className="text-[11px] text-fg-subtle tabular-nums">
                  {`${item.totalDocsYear.toLocaleString('es-CO')} docs/año global`}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'uso_unisimon',
        header: 'Uso Unisimón (2023–26)',
        accessorFn: (row) => row.unisimonRecentDocs,
        cell: ({ row }) => {
          const item = row.original;
          const mainFaculty = item.topFaculties[0] ?? null;
          return (
            <div className="space-y-1 tabular-nums min-w-0">
              <div className="text-xs text-fg font-medium">
                <span>{`${item.unisimonRecentDocs.toLocaleString('es-CO')} arts. recientes`}</span>
                <span className="text-fg-subtle">{` · ${item.unisimonTotalDocs.toLocaleString('es-CO')} hist.`}</span>
                {item.unisimonRecentApcCount > 0 ? (
                  <span className="text-primary font-semibold">{` · ${item.unisimonRecentApcCount.toLocaleString('es-CO')} APCs`}</span>
                ) : (
                  <span className="text-fg-subtle">{' · 0 APCs'}</span>
                )}
              </div>
              {mainFaculty ? (
                <div className="text-[11px] text-fg-muted break-words">
                  {item.topFaculties.length > 1
                    ? `${mainFaculty} (+${item.topFaculties.length - 1})`
                    : mainFaculty}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'accion',
        header: 'Acción',
        accessorFn: (row) => row.predictiveRisk.score,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center gap-1.5"
            >
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<ShieldCheck aria-hidden="true" />}
                onClick={() =>
                  handleLaunchLiveEvaluator({
                    journalName: item.title,
                    issn: item.issn,
                    faculty: item.topFaculties[0] ?? '',
                  })
                }
              >
                Evaluar en vivo
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<Eye aria-hidden="true" />}
                onClick={() => setSelectedActiveDetail(item)}
              >
                Factores
              </Button>
            </div>
          );
        },
      },
    ],
    [handleLaunchLiveEvaluator],
  );

  const discontinuedColumns = useMemo<ColumnDef<DiscontinuedCatalogItem>[]>(
    () => [
      {
        id: 'revista_excluida',
        header: 'Revista Excluida / Descontinuada',
        accessorFn: (row) => row.officialTitle,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="space-y-1 min-w-0">
              <div className="font-semibold text-fg leading-snug break-words">
                {item.officialTitle}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-fg-muted">
                <span className="break-words">
                  {item.publisher ?? 'Editorial no reportada'}
                </span>
                {item.sourceId ? (
                  <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                    {`Source ID ${item.sourceId}`}
                  </span>
                ) : null}
              </div>
            </div>
          );
        },
      },
      {
        id: 'issn',
        header: 'ISSN / e-ISSN',
        accessorFn: (row) => row.issns.join(', '),
        cell: ({ row }) => {
          const issns = row.original.issns;
          return issns.length > 0 ? (
            <div className="flex flex-col gap-0.5 font-mono text-xs text-fg tabular-nums">
              {issns.map((code) => (
                <span key={code}>{code}</span>
              ))}
            </div>
          ) : (
            <span className="font-mono text-xs text-fg-subtle">S/D</span>
          );
        },
      },
      {
        id: 'estado_oficial',
        header: 'Estado Oficial',
        accessorFn: (row) => row.status,
        cell: ({ row }) => {
          const item = row.original;
          const isDiscontinued = item.status === 'DESCONTINUADA_SCOPUS';
          return (
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  tone={isDiscontinued ? 'danger' : 'warning'}
                  size="sm"
                  dot
                >
                  {isDiscontinued
                    ? 'Descontinuada de Scopus'
                    : 'No Indexada en Scopus'}
                </Badge>
                {item.hijackAlert ? (
                  <Badge tone="accent" size="sm">
                    Alerta de clonación
                  </Badge>
                ) : null}
              </div>
              {item.hijackAlert ? (
                <p className="text-[11px] text-danger leading-snug break-words">
                  {item.hijackAlert}
                </p>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'fecha_motivo_corte',
        header: 'Fecha y Motivo de Corte CSAB',
        accessorFn: (row) =>
          `${row.discontinuedDateLabel ?? ''} ${row.statusReason ?? ''}`,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="space-y-1 min-w-0">
              <div className="font-mono text-xs font-semibold text-fg tabular-nums">
                {item.discontinuedDateLabel ?? 'Exclusión permanente'}
              </div>
              <div className="text-xs text-fg-muted leading-relaxed break-words">
                {item.statusReason ?? 'Excluida del índice activo de Scopus.'}
              </div>
            </div>
          );
        },
      },
      {
        id: 'antecedente_unisimon',
        header: 'Antecedente Unisimón',
        accessorFn: (row) =>
          row.unisimonIndexedPreCutoffDocs + row.unisimonUnindexedApcCount,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="space-y-1 tabular-nums min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-medium text-fg">
                  {`${item.unisimonIndexedPreCutoffDocs.toLocaleString('es-CO')} pre-corte`}
                </span>
                <span className="text-fg-subtle">·</span>
                {item.unisimonUnindexedApcCount > 0 ? (
                  <Badge tone="danger" size="sm" className="tabular-nums">
                    {`${item.unisimonUnindexedApcCount.toLocaleString('es-CO')} rebotados APC`}
                  </Badge>
                ) : (
                  <span className="text-fg-muted">0 rebotados APC</span>
                )}
              </div>
              {item.lastUnisimonYear !== null ? (
                <div className="font-mono text-[11px] text-fg-subtle tabular-nums">
                  {`Último registro: ${item.lastUnisimonYear} · ${item.unisimonCitations.toLocaleString('es-CO')} citas`}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'accion',
        header: 'Acción',
        accessorFn: (row) => row.unisimonUnindexedApcCount,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center gap-1.5"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<ShieldAlert aria-hidden="true" />}
                onClick={() =>
                  handleLaunchLiveEvaluator({
                    journalName: item.officialTitle,
                    issn: item.issns[0] ?? '',
                    faculty: '',
                  })
                }
              >
                Probar en verificador
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<Eye aria-hidden="true" />}
                onClick={() => setSelectedDiscontinuedDetail(item)}
              >
                Ficha
              </Button>
            </div>
          );
        },
      },
    ],
    [handleLaunchLiveEvaluator],
  );

  return (
    <MetrikPageShell>
      <div className="mx-auto w-full max-w-6xl min-w-0 space-y-4 sm:space-y-6">
        <MetrikPageHeader
          eyebrow="LISTA DE VERIFICACIÓN · IDONEIDAD EDITORIAL UNISIMÓN"
          badgeText={
            canSeePredictiveRadar
              ? 'Reputación · Vigencia Scopus · CSAB'
              : 'Reputación · Vigencia Scopus · DOAJ'
          }
          badgeTone="primary"
          title="Verificador de Revistas Científicas"
          description={
            canSeePredictiveRadar
              ? 'Protocolo institucional para la verificación de reputación e idoneidad editorial de revistas científicas, vigencia activa en Scopus / DOAJ, Índice Predictivo de Riesgo de Descontinuación CSAB (0–100) y detección de malas prácticas editoriales antes de postular o solicitar APC.'
              : 'Protocolo institucional para la verificación de reputación e idoneidad editorial de revistas científicas, vigencia activa en Scopus / DOAJ, catálogo oficial de fuentes descontinuadas y detección de malas prácticas editoriales antes de postular o solicitar APC.'
          }
          actions={
            <>
              <MetrikShareViewButton
                title="Verificador de Revistas Científicas — SIGED Unisimón"
                summaryText={
                  canSeePredictiveRadar
                    ? 'Protocolo institucional de reputación e idoneidad editorial de revistas científicas, vigencia Scopus/DOAJ, Índice Predictivo CSAB (0–100) y catálogo de fuentes descontinuadas.'
                    : 'Protocolo institucional de reputación e idoneidad editorial de revistas científicas, vigencia Scopus/DOAJ y catálogo de fuentes descontinuadas.'
                }
                label="Compartir vista"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={exportingExcel}
                leftIcon={<Download aria-hidden="true" />}
                onClick={() => void handleExportExcel()}
              >
                {canSeePredictiveRadar
                  ? 'Exportar Radar y Catálogo Excel'
                  : 'Exportar Catálogo Excel'}
              </Button>
              <Button
                asChild
                variant="secondary"
                size="sm"
                leftIcon={<FileText aria-hidden="true" />}
              >
                <Link href="/solicitar">Ir a Ventanilla Docente</Link>
              </Button>
            </>
          }
        />

        <Tabs
          value={effectiveActiveTab}
          onValueChange={(next) => setActiveTab(next as VerificarTab)}
          className="w-full min-w-0 space-y-4 sm:space-y-5"
        >
          <MetrikScrollableTabsList>
            <TabsTrigger value="evaluador">
              <ShieldCheck className="size-4 mr-1.5" aria-hidden="true" />
              <span>Verificador de Idoneidad en Vivo</span>
            </TabsTrigger>

            {canSeePredictiveRadar ? (
              <TabsTrigger value="radar-activas">
                <TrendingUp className="size-4 mr-1.5" aria-hidden="true" />
                <span>Radar Portafolio Activo Unisimón</span>
                {radarData?.summary.activeAuditedCount !== undefined ? (
                  <span className="ml-1.5 font-mono text-xs tabular-nums text-fg-subtle">
                    ({radarData.summary.activeAuditedCount.toLocaleString('es-CO')})
                  </span>
                ) : null}
              </TabsTrigger>
            ) : null}

            <TabsTrigger value="descontinuadas">
              <ShieldAlert className="size-4 mr-1.5" aria-hidden="true" />
              <span>Revistas Descontinuadas / Bloqueadas</span>
              <span className="ml-1.5 font-mono text-xs tabular-nums text-fg-subtle">
                ({(radarData?.summary.discontinuedCatalogCount ?? 52).toLocaleString('es-CO')})
              </span>
            </TabsTrigger>
          </MetrikScrollableTabsList>

          {/* =================================================================
           * PESTAÑA 1: EVALUADOR Y PREDICTOR EN VIVO
           * ================================================================= */}
          <TabsContent value="evaluador" className="space-y-4 min-w-0">
            {checkerSeed.autoRun &&
            (checkerSeed.journalName.trim().length > 0 ||
              checkerSeed.issn.trim().length > 0) ? (
              <MetrikActiveFilterBar
                visible
                summary={
                  <span>
                    Evaluación en vivo pre-cargada desde el radar:{' '}
                    <strong className="text-fg">
                      {checkerSeed.journalName || checkerSeed.issn}
                    </strong>
                    {checkerSeed.issn ? (
                      <span className="font-mono text-fg-muted">{` · ISSN ${checkerSeed.issn}`}</span>
                    ) : null}
                    {checkerSeed.faculty ? (
                      <span className="text-fg-muted">{` · ${checkerSeed.faculty}`}</span>
                    ) : null}
                  </span>
                }
                resetLabel="Nueva consulta en blanco"
                onReset={handleResetEvaluatorSeed}
              />
            ) : null}

            <JournalPredatoryChecker
              key={checkerSeed.key}
              initialJournalName={checkerSeed.journalName}
              initialIssn={checkerSeed.issn}
              initialFaculty={checkerSeed.faculty}
              autoRunOnMount={checkerSeed.autoRun}
            />
          </TabsContent>

          {/* =================================================================
           * PESTAÑA 2: RADAR PREVENTIVO PORTAFOLIO ACTIVO UNISIMÓN (2023–2026)
           * (Visible únicamente para equipo interno, Dirección y Vicerrectoría)
           * ================================================================= */}
          {canSeePredictiveRadar ? (
          <TabsContent value="radar-activas" className="space-y-4 sm:space-y-5 min-w-0">
            {isRadarLoading ? (
              <MetrikLoadingState kpiCount={4} rows={6} />
            ) : radarError && !radarData ? (
              <MetrikErrorState
                title="No fue posible cargar el Radar de Revistas Activas"
                message={radarError}
                onRetry={() => void handleRefreshRadar()}
              />
            ) : (
              <>
                <MetrikKpiStrip items={activeRadarKpis} columns={4} />

                <Card className="w-full max-w-full min-w-0 rounded-xl bg-surface">
                  <CardContent className="px-4 py-4 sm:px-5 space-y-3.5 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 text-fg-subtle">
                          <Scale className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                          <span className="font-mono text-[11px] uppercase tracking-widest">
                            5 Predictores Científicos de Riesgo de Descontinuación CSAB
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-fg-muted">
                          Vigilancia prospectiva sobre revistas actualmente activas en Scopus donde publica Unisimón (2023–2026), anticipando señales de re-evaluación CSAB antes de nuevos envíos o giros APC.
                        </p>
                      </div>

                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        rightIcon={<ArrowRight aria-hidden="true" />}
                        className="shrink-0"
                      >
                        <Link href="/ayuda?tab=metodologia">
                          Metodología Scopus 2026
                        </Link>
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 min-w-0">
                      {SCIENTIFIC_PREDICTORS.map((pred) => (
                        <div
                          key={pred.code}
                          className="rounded-lg border border-border bg-bg/70 px-3 py-2.5 space-y-1 min-w-0"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10.5px] font-semibold text-primary">
                              {pred.code}
                            </span>
                            <span className="text-xs font-semibold text-fg leading-tight break-words">
                              {pred.title}
                            </span>
                          </div>
                          <p className="text-[11px] text-fg-muted leading-snug">
                            {pred.detail}
                          </p>
                        </div>
                      ))}
                    </div>

                    {activeAggregates.total > 0 ? (
                      <div className="pt-1">
                        <MetrikSegmentedBar
                          segments={activeSegments}
                          ariaLabel="Distribución del portafolio activo según nivel de riesgo predictivo CSAB"
                        />
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                <MetrikChipFilterBar
                  items={activeChipItems}
                  value={radarFilter}
                  onChange={setRadarFilter}
                  ariaLabel="Segmentar revistas activas del portafolio Unisimón"
                />

                <MetrikActiveFilterBar
                  visible={radarFilter !== 'TODAS'}
                  summary={
                    <span>
                      Segmento activo:{' '}
                      <strong className="text-fg">
                        {RADAR_FILTER_LABELS[radarFilter]}
                      </strong>
                      {` · ${filteredActiveJournals.length.toLocaleString('es-CO')} de ${activeAggregates.total.toLocaleString('es-CO')} revistas`}
                    </span>
                  }
                  onReset={() => setRadarFilter('TODAS')}
                />

                <MetrikSectionCard
                  eyebrow="VIGILANCIA PREVENTIVA 2023–2026 · PORTAFOLIO ACTIVO"
                  title="Radar de Revistas Activas con Producción o Apoyo APC Unisimón"
                  description="Pulsa «Evaluar en vivo» para abrir cualquier revista en el protocolo completo de 15 criterios o «Factores» para inspeccionar su puntaje CSAB factor por factor."
                  actions={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      loading={isRefreshing}
                      leftIcon={<RefreshCw aria-hidden="true" />}
                      onClick={() => void handleRefreshRadar()}
                    >
                      Actualizar radar
                    </Button>
                  }
                >
                  <MetrikDataTable
                    columns={activeRadarColumns}
                    data={filteredActiveJournals}
                    resetKey={radarFilter}
                    searchFn={searchActiveRadarRow}
                    searchPlaceholder="Buscar por revista, ISSN, editorial, cuartil o facultad..."
                    searchAriaLabel="Buscar revistas activas en el radar predictivo"
                    pageSize={15}
                    onClearFilters={
                      radarFilter !== 'TODAS'
                        ? () => setRadarFilter('TODAS')
                        : undefined
                    }
                    emptyTitle="Sin revistas activas en este segmento"
                    emptyDescription="Prueba con otro término de búsqueda o restablece el filtro rápido del radar."
                  />
                </MetrikSectionCard>
              </>
            )}
          </TabsContent>
          ) : null}

          {/* =================================================================
           * PESTAÑA 3: CATÁLOGO OFICIAL DE 52 REVISTAS DESCONTINUADAS / EXCLUIDAS
           * ================================================================= */}
          <TabsContent value="descontinuadas" className="space-y-4 sm:space-y-5 min-w-0">
            {isRadarLoading ? (
              <MetrikLoadingState kpiCount={3} rows={6} />
            ) : radarError && !radarData ? (
              <MetrikErrorState
                title="No fue posible cargar el Catálogo de Revistas Descontinuadas"
                message={radarError}
                onRetry={() => void handleRefreshRadar()}
              />
            ) : (
              <>
                <MetrikKpiStrip items={discontinuedKpis} columns={3} />

                <Alert tone="warning">
                  <AlertTitle>
                    Regla Oficial de Cobertura Scopus CSAB (Pre-Corte vs. Post-Corte)
                  </AlertTitle>
                  <AlertDescription>
                    Los artículos indexados antes de la fecha oficial de corte del CSAB conservan su validez histórica en Scopus, pero todo nuevo sometimiento o solicitud de pago APC hacia estas fuentes queda bloqueado preventivamente en la Ventanilla Docente.
                  </AlertDescription>
                </Alert>

                <MetrikChipFilterBar
                  items={catalogChipItems}
                  value={catalogFilter}
                  onChange={setCatalogFilter}
                  ariaLabel="Filtrar catálogo oficial de revistas excluidas"
                />

                <MetrikActiveFilterBar
                  visible={catalogFilter !== 'TODAS'}
                  summary={
                    <span>
                      Filtro de catálogo:{' '}
                      <strong className="text-fg">
                        {CATALOG_FILTER_LABELS[catalogFilter]}
                      </strong>
                      {` · ${filteredDiscontinuedCatalog.length.toLocaleString('es-CO')} de ${catalogAggregates.total.toLocaleString('es-CO')} fuentes`}
                    </span>
                  }
                  onReset={() => setCatalogFilter('TODAS')}
                />

                <MetrikSectionCard
                  eyebrow="LISTA DE EXCLUSIÓN PREVENTIVA EX-ANTE · SCOPUS SOURCE LIST"
                  title="Catálogo Abierto de Fuentes Descontinuadas por CSAB o No Indexadas"
                  description="Consulta pública transparente por título, ISSN, editorial o motivo de exclusión. Pulsa «Probar en evaluador» para verificar en tiempo real la alerta de bloqueo."
                >
                  <MetrikDataTable
                    columns={discontinuedColumns}
                    data={filteredDiscontinuedCatalog}
                    resetKey={catalogFilter}
                    searchFn={searchDiscontinuedRow}
                    searchPlaceholder="Buscar por revista, ISSN, editorial o motivo de corte..."
                    searchAriaLabel="Buscar en el catálogo de revistas descontinuadas"
                    pageSize={15}
                    onClearFilters={
                      catalogFilter !== 'TODAS'
                        ? () => setCatalogFilter('TODAS')
                        : undefined
                    }
                    emptyTitle="No se encontraron fuentes con ese criterio"
                    emptyDescription="Ajusta la búsqueda o selecciona todo el catálogo bloqueado."
                  />
                </MetrikSectionCard>
              </>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* ─── Sheet Maestro-Detalle: Factores CSAB de Revista Activa ─────────── */}
      <MetrikResponsiveSheet
        open={selectedActiveDetail !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedActiveDetail(null);
        }}
        eyebrow="DESGLOSE PREDICTIVO CSAB · 5 FACTORES"
        title={selectedActiveDetail?.title ?? 'Detalle de revista activa'}
        description={
          selectedActiveDetail
            ? `${selectedActiveDetail.publisher ?? 'Editorial no reportada'} · ${selectedActiveDetail.issn ? `ISSN ${selectedActiveDetail.issn}` : 'ISSN S/D'} · Cuartil ${selectedActiveDetail.quartile || 'S/C'}`
            : undefined
        }
        desktopClassName="sm:max-w-xl"
        footer={
          selectedActiveDetail ? (
            <div className="w-full flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedActiveDetail(null)}
              >
                Cerrar
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<ShieldCheck aria-hidden="true" />}
                onClick={() =>
                  handleLaunchLiveEvaluator({
                    journalName: selectedActiveDetail.title,
                    issn: selectedActiveDetail.issn,
                    faculty: selectedActiveDetail.topFaculties[0] ?? '',
                  })
                }
              >
                Evaluar en vivo (15 criterios)
              </Button>
            </div>
          ) : null
        }
      >
        {selectedActiveDetail ? (
          <div className="space-y-4 min-w-0 tabular-nums">
            <div className="rounded-xl border border-border bg-bg/70 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge
                  tone={getRiskTierMeta(selectedActiveDetail.predictiveRisk.tier).tone}
                  size="md"
                  dot
                >
                  {selectedActiveDetail.predictiveRisk.tierLabel}
                </Badge>
                <span className="font-display text-lg font-bold text-fg tabular-nums">
                  {`${selectedActiveDetail.predictiveRisk.score} / 100 pts`}
                </span>
              </div>

              <Progress
                value={Math.min(100, Math.max(0, selectedActiveDetail.predictiveRisk.score))}
                tone={
                  selectedActiveDetail.predictiveRisk.tier === 'VERDE_SEGURA'
                    ? 'success'
                    : selectedActiveDetail.predictiveRisk.tier === 'NIVEL_X_OBSERVACION'
                      ? 'warning'
                      : 'danger'
                }
              />

              <p className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                {selectedActiveDetail.predictiveRisk.summaryVerdict}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-lg border border-border bg-surface p-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  Recientes 23–26
                </div>
                <div className="font-display text-base font-bold text-fg mt-0.5 tabular-nums">
                  {selectedActiveDetail.unisimonRecentDocs.toLocaleString('es-CO')}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-surface p-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  Histórico Total
                </div>
                <div className="font-display text-base font-bold text-fg mt-0.5 tabular-nums">
                  {selectedActiveDetail.unisimonTotalDocs.toLocaleString('es-CO')}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-surface p-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  Apoyos APC
                </div>
                <div className="font-display text-base font-bold text-fg mt-0.5 tabular-nums">
                  {selectedActiveDetail.unisimonRecentApcCount.toLocaleString('es-CO')}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-surface p-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  Citas Unisimón
                </div>
                <div className="font-display text-base font-bold text-fg mt-0.5 tabular-nums">
                  {selectedActiveDetail.unisimonCitations.toLocaleString('es-CO')}
                </div>
              </div>
            </div>

            {selectedActiveDetail.topFaculties.length > 0 ? (
              <div className="space-y-1.5">
                <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                  Facultades Unisimón con mayor presencia
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedActiveDetail.topFaculties.map((fac) => (
                    <Badge key={fac} tone="info" size="sm">
                      {fac}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}

            <Separator />

            <div className="space-y-2.5">
              <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                Factores Evaluados por el Modelo Predictivo
              </div>
              {selectedActiveDetail.predictiveRisk.factors.map((factor) => {
                const factorMeta = getFactorStatusMeta(factor.status);
                return (
                  <div
                    key={factor.key}
                    className="rounded-xl border border-border bg-surface p-3 space-y-1.5 min-w-0"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-fg break-words">
                          {factor.label}
                        </div>
                        <div className="font-mono text-[10.5px] text-fg-subtle">
                          {factor.methodologyRef}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge tone={factorMeta.tone} size="sm">
                          {factor.metricValue}
                        </Badge>
                        <span className="font-mono text-xs font-semibold text-fg tabular-nums">
                          {`+${factor.pointsAdded}/${factor.maxPoints}`}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-fg-muted leading-relaxed">
                      {factor.explanation}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* ─── Sheet Maestro-Detalle: Ficha de Revista Descontinuada ──────────── */}
      <MetrikResponsiveSheet
        open={selectedDiscontinuedDetail !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedDiscontinuedDetail(null);
        }}
        eyebrow="FICHA FORENSE CSAB · FUENTE BLOQUEADA"
        title={
          selectedDiscontinuedDetail?.officialTitle ??
          'Detalle de fuente excluida'
        }
        description={
          selectedDiscontinuedDetail
            ? `${selectedDiscontinuedDetail.publisher ?? 'Editorial no reportada'}${selectedDiscontinuedDetail.sourceId ? ` · Scopus Source ID ${selectedDiscontinuedDetail.sourceId}` : ''}`
            : undefined
        }
        desktopClassName="sm:max-w-lg"
        footer={
          selectedDiscontinuedDetail ? (
            <div className="w-full flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedDiscontinuedDetail(null)}
              >
                Cerrar
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<ShieldAlert aria-hidden="true" />}
                onClick={() =>
                  handleLaunchLiveEvaluator({
                    journalName: selectedDiscontinuedDetail.officialTitle,
                    issn: selectedDiscontinuedDetail.issns[0] ?? '',
                    faculty: '',
                  })
                }
              >
                Probar bloqueo en verificador
              </Button>
            </div>
          ) : null
        }
      >
        {selectedDiscontinuedDetail ? (
          <div className="space-y-4 min-w-0 tabular-nums">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                tone={
                  selectedDiscontinuedDetail.status === 'DESCONTINUADA_SCOPUS'
                    ? 'danger'
                    : 'warning'
                }
                size="md"
                dot
              >
                {selectedDiscontinuedDetail.status === 'DESCONTINUADA_SCOPUS'
                  ? 'Descontinuada de Scopus'
                  : 'No Indexada en Scopus'}
              </Badge>
              {selectedDiscontinuedDetail.discontinuedDateLabel ? (
                <Badge tone="neutral" size="md" className="font-mono">
                  {selectedDiscontinuedDetail.discontinuedDateLabel}
                </Badge>
              ) : null}
            </div>

            {selectedDiscontinuedDetail.hijackAlert ? (
              <Alert tone="danger">
                <AlertTitle>Alerta de Clonación / Hijacked Journal</AlertTitle>
                <AlertDescription>
                  {selectedDiscontinuedDetail.hijackAlert}
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
              <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                Identificadores Oficiales y Motivo de Corte CSAB
              </div>
              <div className="text-xs text-fg">
                <span className="text-fg-muted">ISSN / e-ISSN: </span>
                <span className="font-mono font-semibold">
                  {selectedDiscontinuedDetail.issns.join(', ') || 'S/D'}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                {selectedDiscontinuedDetail.statusReason ??
                  'Exclusión editorial determinada en evaluación oficial del Content Selection & Advisory Board (CSAB).'}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg border border-border bg-bg/70 p-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  Pre-Corte Válidos
                </div>
                <div className="font-display text-base font-bold text-fg mt-0.5 tabular-nums">
                  {selectedDiscontinuedDetail.unisimonIndexedPreCutoffDocs.toLocaleString(
                    'es-CO',
                  )}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-bg/70 p-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  APC Rebotados
                </div>
                <div className="font-display text-base font-bold text-danger mt-0.5 tabular-nums">
                  {selectedDiscontinuedDetail.unisimonUnindexedApcCount.toLocaleString(
                    'es-CO',
                  )}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-bg/70 p-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  Citas Históricas
                </div>
                <div className="font-display text-base font-bold text-fg mt-0.5 tabular-nums">
                  {selectedDiscontinuedDetail.unisimonCitations.toLocaleString(
                    'es-CO',
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-bg/60 p-3 flex items-start gap-2.5 text-xs text-fg-muted">
              <CheckCircle2
                className="size-4 shrink-0 text-primary mt-0.5"
                aria-hidden="true"
              />
              <span>
                Esta fuente se encuentra integrada en la validación automática de la Ventanilla Docente (`/solicitar`) para impedir compromisos presupuestales APC sobre títulos sin cobertura vigente en Scopus.
              </span>
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </MetrikPageShell>
  );
}
