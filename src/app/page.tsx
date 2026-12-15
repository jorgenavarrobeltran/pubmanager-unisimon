'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Award,
  BookOpen,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Languages,
  Library,
  Receipt,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useAuth, type Role } from '@/contexts/AuthContext';
import {
  readInstantClientCache,
  writeInstantClientCache,
} from '@/lib/clientFastCache';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  MetrikActiveFilterBar,
  MetrikCrossFilterCard,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikSectionCard,
  MetrikSegmentedBar,
  MetrikShareViewButton,
  Skeleton,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikCrossFilterRow,
  type MetrikKpiItem,
  type MetrikSegmentTone,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

function SectionFallbackSkeleton() {
  return (
    <Card className="w-full max-w-full min-w-0 rounded-xl">
      <CardContent className="p-4 sm:p-5 space-y-3">
        <Skeleton className="h-3.5 w-36" />
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-16 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
      </CardContent>
    </Card>
  );
}

const AlertsPanel = dynamic(() => import('@/components/AlertsPanel'), {
  ssr: false,
  loading: () => <SectionFallbackSkeleton />,
});

const DashboardTasks = dynamic(() => import('@/components/DashboardTasks'), {
  ssr: false,
  loading: () => <SectionFallbackSkeleton />,
});

type QuartileBucket = 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C';
type QuartileFilter = 'all' | QuartileBucket;

const ALLOWED_QUARTILE_FILTERS: readonly QuartileFilter[] = [
  'all',
  'Q1',
  'Q2',
  'Q3',
  'Q4',
  'S/C',
];

const QUARTILE_BUCKETS: readonly QuartileBucket[] = [
  'Q1',
  'Q2',
  'Q3',
  'Q4',
  'S/C',
];

interface LatestScopusArticle {
  eid?: string | null;
  doi?: string | null;
  title: string;
  journal?: string | null;
  coverDate?: string | null;
  year?: number | string | null;
  citedByCount?: number | null;
  creator?: string | null;
  quartile?: string | null;
  sdgGoals?: number[];
}

interface JournalSummaryCard {
  id: string;
  name: string;
  issn?: string | null;
  scopusQuartile?: string | null;
  publindexCategory: string;
  hIndex: number;
  citeScoreTracker?: number | string | null;
}

interface SlaOverdueCase {
  serviceKey: string;
  serviceLabel: string;
  referenceCode: string;
  title: string;
  requesterName: string;
  assignedStaffName: string;
  elapsedDays: number;
  maxDays: number;
  unitLabel: string;
}

interface CommandCenterPayload {
  generatedAt?: string;
  canSeeFinances?: boolean;
  scopusLive?: {
    y2026?: number;
    y2025?: number;
    total2020_2026?: number;
    yearlyTotals?: Record<string, number>;
    latestArticles?: LatestScopusArticle[];
    syncedAt?: string | null;
  };
  budgets?: {
    apcAllocatedCOP?: number;
    apcCommittedCOP?: number;
    apcAvailableCOP?: number;
    apcExecutionPct?: number;
    apcCount2026?: number;
    apcPaidArticles2026?: number;
    apcExecutedCOP?: number;
    enagoAvailableUSD?: number;
    enagoOrders2026?: number;
    datawave2026COP?: number;
    datawavePoCount2026?: number;
    booksLinkedCostCOP?: number;
  };
  slaPulse?: {
    compliancePct?: number;
    evaluatedCount?: number;
    avgDays?: number;
    overdueOpenCount?: number;
    overdueAlerts?: SlaOverdueCase[];
  };
  afidRadar?: {
    activeCases?: number;
    recoverableCOP?: number;
    recoverableCitations?: number;
  };
  booksOverview?: {
    totalBooks?: number;
    bongaLinked?: number;
    physicalEditions?: number;
    officePhysicalCopies?: number;
    activeSubmissions?: number;
  };
  activeArticleInboxCount?: number;
  certsPendingSignatureCount?: number;
  journalsCards?: JournalSummaryCard[];
}

const fmtCOP = (n?: number | null): string =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(Number(n || 0));

const fmtUSD = (n?: number | null): string =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Number(n || 0));

function normalizeQuartile(raw?: string | null): QuartileBucket {
  const clean = (raw || '').trim().toUpperCase();
  if (clean === 'Q1' || clean === 'Q2' || clean === 'Q3' || clean === 'Q4') {
    return clean;
  }
  return 'S/C';
}

function resolveQuartileBadgeTone(raw?: string | null): MetrikBadgeTone {
  const bucket = normalizeQuartile(raw);
  if (bucket === 'Q1') return 'success';
  if (bucket === 'Q2') return 'info';
  if (bucket === 'Q3') return 'warning';
  if (bucket === 'Q4') return 'primary';
  return 'neutral';
}

function resolveQuartileSegmentTone(bucket: QuartileBucket): MetrikSegmentTone {
  if (bucket === 'Q1') return 'primary';
  if (bucket === 'Q2') return 'info';
  if (bucket === 'Q3') return 'warning';
  if (bucket === 'Q4') return 'success';
  return 'neutral';
}

function resolveRoleDisplayLabel(role?: Role | null): string {
  switch (role) {
    case 'admin':
      return 'Jefatura del Departamento de Publicaciones';
    case 'vicerrector':
      return 'Vicerrectoría de Investigación, Extensión e Innovación';
    case 'director':
      return 'Dirección Institucional de Investigación';
    case 'directora_metrik':
      return 'Dirección Metri-K';
    case 'coord_proyectos':
      return 'Coordinación de Proyectos Editoriales';
    case 'gestor_firmas':
      return 'Gestión de Firmas y Avales — Vicerrectoría';
    case 'dir_biblioteca':
      return 'Dirección de Biblioteca · Administración Scopus';
    case 'gestor_mentoria':
      return 'Gestión de Mentoría Investigativa';
    case 'editor_libros':
      return 'Gestión Editorial — Libros y Certificación';
    case 'editor_revista':
      return 'Coedición Científica y Gestión por Facultad';
    case 'admin_ojs':
      return 'Administración Transversal OJS';
    case 'editor_jefe':
      return 'Edición en Jefe de Revista Científica';
    case 'asistente':
      return 'Integridad Académica y Divulgación';
    case 'decano_facultad':
      return 'Decanatura / Dirección de Unidad Académica';
    case 'apoyo_metrik':
      return 'Analítica Editorial y Seguimiento';
    case 'investigador':
      return 'Docente Investigador';
    default:
      return 'Equipo Editorial Unisimón';
  }
}

function resolveNoDashboardRedirectRoute(role?: Role | null): string | null {
  switch (role) {
    case 'directora_metrik':
    case 'gestor_mentoria':
    case 'dir_biblioteca':
    case 'gestor_firmas':
    case 'editor_jefe':
    case 'decano_facultad':
    case 'investigador':
      return '/mi-panel';
    case 'coord_proyectos':
      return '/articulos';
    case 'apoyo_metrik':
      return '/scopus';
    default:
      return null;
  }
}

const SLA_OVERDUE_COLUMNS: ColumnDef<SlaOverdueCase>[] = [
  {
    id: 'referencia',
    header: 'Referencia',
    accessorFn: (row) => row.referenceCode || '',
    cell: ({ row }) => (
      <span className="font-mono text-xs font-semibold text-fg">
        {row.original.referenceCode || '—'}
      </span>
    ),
  },
  {
    id: 'servicio',
    header: 'Servicio',
    accessorFn: (row) => row.serviceLabel || '',
    cell: ({ row }) => (
      <Badge tone="neutral" size="sm">
        {row.original.serviceLabel}
      </Badge>
    ),
  },
  {
    id: 'asunto',
    header: 'Manuscrito / Solicitud',
    accessorFn: (row) => row.title || '',
    cell: ({ row }) => (
      <div className="min-w-0 space-y-0.5">
        <p className="font-semibold text-fg break-words line-clamp-2">
          {row.original.title}
        </p>
        <p className="text-xs text-fg-muted break-words">
          Solicita: {row.original.requesterName || '—'} · Resp.:{' '}
          {row.original.assignedStaffName || 'Por asignar'}
        </p>
      </div>
    ),
  },
  {
    id: 'tiempo_sla',
    header: 'Tiempo transcurrido',
    accessorFn: (row) => Number(row.elapsedDays || 0),
    cell: ({ row }) => (
      <Badge tone="danger" size="sm" className="tabular-nums">
        {row.original.elapsedDays} / {row.original.maxDays}{' '}
        {row.original.unitLabel}
      </Badge>
    ),
  },
];

export default function DashboardPage() {
  const router = useRouter();
  const { profile, hasAccess } = useAuth();

  const canSeeFinances = hasAccess('finances') || hasAccess('apc');
  const canSeeJournals = hasAccess('journals');
  const canSeePlanner = hasAccess('planner');
  const canSeeAlerts =
    profile?.role === 'admin' ||
    profile?.role === 'vicerrector' ||
    profile?.role === 'director' ||
    profile?.role === 'editor_libros' ||
    profile?.role === 'editor_revista';
  const canOpenJournalProfile = profile?.role !== 'director';

  const cacheKey = `command-center:${profile?.id || 'anon'}`;

  const [data, setData] = useState<CommandCenterPayload | null>(() =>
    readInstantClientCache<CommandCenterPayload>(cacheKey),
  );
  const [loading, setLoading] = useState<boolean>(
    () => !readInstantClientCache<CommandCenterPayload>(cacheKey),
  );
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [quartileFilter, setQuartileFilter] = useState<QuartileFilter>(() =>
    readInitialUrlParam('cuartil', 'all', ALLOWED_QUARTILE_FILTERS),
  );
  const [selectedArticle, setSelectedArticle] =
    useState<LatestScopusArticle | null>(null);
  const [slaSheetOpen, setSlaSheetOpen] = useState<boolean>(false);

  const handleToggleQuartile = useCallback((bucket: QuartileFilter) => {
    setQuartileFilter((prev) => {
      const next: QuartileFilter =
        bucket === 'all' ? 'all' : prev === bucket ? 'all' : bucket;
      syncParamsToUrl({ cuartil: next }, { cuartil: 'all' });
      return next;
    });
  }, []);

  const loadCommandCenter = useCallback(
    async (forceRefresh = false) => {
      const cached = !forceRefresh
        ? readInstantClientCache<CommandCenterPayload>(cacheKey)
        : null;

      if (cached) {
        setData(cached);
        setLoading(false);
      } else if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      if (forceRefresh) {
        setRefreshing(true);
      }
      setErrorMessage(null);

      try {
        const endpoint = forceRefresh
          ? '/api/command-center?refresh=1'
          : '/api/command-center';
        const res = await fetch(endpoint, { cache: 'no-store' });
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(
            errPayload?.error ||
              'No fue posible sincronizar el Centro de Comando Editorial.',
          );
        }

        const json = (await res.json()) as CommandCenterPayload;
        writeInstantClientCache(cacheKey, json);
        setData(json);
        if (forceRefresh) {
          toast.success('Centro de Comando sincronizado en tiempo real.');
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo cargar el pulso operativo institucional.';
        setErrorMessage(msg);
        if (forceRefresh) {
          toast.error(msg);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [cacheKey],
  );

  const fallbackNoDashboardRoute = resolveNoDashboardRedirectRoute(profile?.role);

  useEffect(() => {
    if (fallbackNoDashboardRoute) {
      router.replace(fallbackNoDashboardRoute);
      return;
    }
    if (profile && !hasAccess('dashboard')) {
      router.replace(hasAccess('mi-panel') ? '/mi-panel' : '/articulos');
      return;
    }
    const id = window.setTimeout(() => {
      void loadCommandCenter(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [fallbackNoDashboardRoute, hasAccess, loadCommandCenter, profile, router]);

  const sc = data?.scopusLive;
  const bg = data?.budgets;
  const sla = data?.slaPulse;
  const afid = data?.afidRadar;
  const bks = data?.booksOverview;

  const showFinancialAmounts =
    canSeeFinances && Boolean(data?.canSeeFinances);

  const journalsList = useMemo<JournalSummaryCard[]>(
    () => (Array.isArray(data?.journalsCards) ? data.journalsCards : []),
    [data],
  );

  const latestArticles = useMemo<LatestScopusArticle[]>(
    () => (Array.isArray(sc?.latestArticles) ? sc.latestArticles : []),
    [sc],
  );

  const quartileAnalytics = useMemo(() => {
    const counts: Record<
      QuartileBucket,
      { articles: number; journals: number }
    > = {
      Q1: { articles: 0, journals: 0 },
      Q2: { articles: 0, journals: 0 },
      Q3: { articles: 0, journals: 0 },
      Q4: { articles: 0, journals: 0 },
      'S/C': { articles: 0, journals: 0 },
    };

    for (const art of latestArticles) {
      const q = normalizeQuartile(art.quartile);
      counts[q].articles += 1;
    }

    if (canSeeJournals) {
      for (const j of journalsList) {
        const q = normalizeQuartile(j.scopusQuartile);
        counts[q].journals += 1;
      }
    }

    const totalItems = Math.max(
      1,
      latestArticles.length + (canSeeJournals ? journalsList.length : 0),
    );

    const rows: MetrikCrossFilterRow[] = QUARTILE_BUCKETS.map((bucket) => {
      const c = counts[bucket];
      const combined = c.articles + c.journals;
      const pct = Math.round((combined / totalItems) * 1000) / 10;
      const label =
        bucket === 'S/C'
          ? 'Publindex / En indexación (S/C)'
          : `Cuartil Scopus ${bucket}`;

      return {
        id: bucket,
        label,
        primaryMetric: `${combined} reg.`,
        secondaryLeft: `${c.articles} pub. recientes`,
        secondaryRight: canSeeJournals
          ? `${c.journals} rev. Unisimón`
          : `${pct.toFixed(0)}% del corte`,
        sharePct: pct,
        tone: resolveQuartileSegmentTone(bucket),
      };
    });

    return { rows };
  }, [canSeeJournals, journalsList, latestArticles]);

  const filteredJournals = useMemo(() => {
    if (quartileFilter === 'all') return journalsList;
    return journalsList.filter(
      (j) => normalizeQuartile(j.scopusQuartile) === quartileFilter,
    );
  }, [journalsList, quartileFilter]);

  const filteredArticles = useMemo(() => {
    if (quartileFilter === 'all') return latestArticles;
    return latestArticles.filter(
      (art) => normalizeQuartile(art.quartile) === quartileFilter,
    );
  }, [latestArticles, quartileFilter]);

  const executiveKpis = useMemo<MetrikKpiItem[]>(() => {
    if (!data) return [];

    const scY2026 = Number(sc?.y2026 || 0);
    const scY2025 = Number(sc?.y2025 || 0);
    const scAccum = Number(sc?.total2020_2026 || 0);

    const apcPct = Number(bg?.apcExecutionPct || 0);
    const apcAvail = Number(bg?.apcAvailableCOP || 0);
    const apcCount = Number(bg?.apcCount2026 || 0);
    const apcPaidCount = Number(bg?.apcPaidArticles2026 || 0);
    const apcExec = Number(bg?.apcExecutedCOP || 0);

    const enagoAvail = Number(bg?.enagoAvailableUSD || 0);
    const enagoOrders = Number(bg?.enagoOrders2026 || 0);

    const dwCop = Number(bg?.datawave2026COP || 0);
    const dwPoCount = Number(bg?.datawavePoCount2026 || 0);
    const booksCost = Number(bg?.booksLinkedCostCOP || 0);

    const slaPct = Number(sla?.compliancePct || 0);
    const slaAvg = Number(sla?.avgDays || 0);
    const slaOverdue = Number(sla?.overdueOpenCount || 0);

    const totalBooks = Number(bks?.totalBooks || 0);
    const bongaCount = Number(bks?.bongaLinked || 0);
    const printCount = Number(bks?.physicalEditions || 0);

    const activeArticles = Number(data.activeArticleInboxCount || 0);
    const pendingCerts = Number(data.certsPendingSignatureCount || 0);

    const item1: MetrikKpiItem = {
      id: 'scopus-produccion',
      label: 'Producción Scopus',
      value: scY2026.toLocaleString('es-CO'),
      badge: { text: '2026', tone: 'primary' },
      hint: `${scY2025.toLocaleString('es-CO')} en 2025 · ${scAccum.toLocaleString('es-CO')} acum.`,
      icon: <Globe aria-hidden="true" />,
      onClick: hasAccess('scopus')
        ? () => router.push('/scopus')
        : undefined,
    };

    const item2: MetrikKpiItem = showFinancialAmounts
      ? {
          id: 'bolsa-apc',
          label: `Bolsa APC 2026 (${apcPct}%)`,
          value: fmtCOP(apcAvail),
          badge:
            apcPct >= 90
              ? { text: 'Alerta ≥90%', tone: 'warning' }
              : { text: 'Disponible', tone: 'success' },
          hint: `Libres · ${apcCount.toLocaleString('es-CO')} apoyos gestionados`,
          icon: <Receipt aria-hidden="true" />,
          onClick: hasAccess('apc') ? () => router.push('/apc') : undefined,
        }
      : hasAccess('apc')
        ? {
            id: 'apoyos-apc-conteo',
            label: 'Apoyos APC 2026',
            value: apcCount.toLocaleString('es-CO'),
            badge: { text: '2026', tone: 'info' },
            hint: 'Artículos con gestión APC registrada',
            icon: <Receipt aria-hidden="true" />,
            onClick: () => router.push('/apc'),
          }
        : {
            id: 'expedientes-activos',
            label: 'Expedientes Artículos',
            value: activeArticles.toLocaleString('es-CO'),
            badge: { text: 'Activos', tone: 'info' },
            hint: 'Manuscritos en trazabilidad editorial',
            icon: <FileText aria-hidden="true" />,
            onClick: hasAccess('articulos')
              ? () => router.push('/articulos')
              : undefined,
          };

    const item3: MetrikKpiItem = showFinancialAmounts
      ? {
          id: 'saldo-enago',
          label: 'Saldo Prepagado ENAGO',
          value: fmtUSD(enagoAvail),
          badge:
            enagoAvail < 10000
              ? { text: 'Bajo umbral', tone: 'warning' }
              : { text: 'USD', tone: 'info' },
          hint: `${enagoOrders.toLocaleString('es-CO')} órdenes gestionadas en 2026`,
          icon: <Languages aria-hidden="true" />,
          onClick: hasAccess('traducciones')
            ? () => router.push('/traducciones')
            : undefined,
        }
      : hasAccess('traducciones')
        ? {
            id: 'ordenes-enago-conteo',
            label: 'Traducciones ENAGO',
            value: enagoOrders.toLocaleString('es-CO'),
            badge: { text: '2026', tone: 'info' },
            hint: 'Órdenes UNISIL gestionadas en 2026',
            icon: <Languages aria-hidden="true" />,
            onClick: () => router.push('/traducciones'),
          }
        : {
            id: 'revistas-ojs-conteo',
            label: 'Revistas Científicas',
            value: journalsList.length.toLocaleString('es-CO'),
            badge: { text: 'OJS', tone: 'info' },
            hint: 'Revistas científicas institucionales',
            icon: <BookOpen aria-hidden="true" />,
            onClick: hasAccess('journals')
              ? () => router.push('/journals')
              : undefined,
          };

    const item4: MetrikKpiItem = {
      id: 'cumplimiento-sla',
      label: 'Cumplimiento SLA Equipo',
      value: `${slaPct}%`,
      badge:
        slaPct >= 90
          ? { text: 'En meta', tone: 'success' }
          : { text: 'Seguimiento', tone: 'warning' },
      hint: `Prom. ${slaAvg} días · ${slaOverdue.toLocaleString('es-CO')} alertas abiertas`,
      icon: <ShieldCheck aria-hidden="true" />,
      onClick: hasAccess('team') ? () => router.push('/team') : undefined,
    };

    const item5: MetrikKpiItem = {
      id: 'sello-editorial-bonga',
      label: 'Sello Editorial & Bonga',
      value: totalBooks.toLocaleString('es-CO'),
      badge: { text: 'Catálogo', tone: 'primary' },
      hint: `${bongaCount.toLocaleString('es-CO')} en Bonga · ${printCount.toLocaleString('es-CO')} impresos`,
      icon: <Library aria-hidden="true" />,
      onClick: hasAccess('books') ? () => router.push('/books') : undefined,
    };

    const item6: MetrikKpiItem =
      showFinancialAmounts && hasAccess('finances')
        ? {
            id: 'compras-datawave',
            label: 'Compras DataWave 2026',
            value: fmtCOP(dwCop),
            badge: { text: `${dwPoCount} OC`, tone: 'neutral' },
            hint: `${fmtCOP(booksCost)} vinculados a libros`,
            icon: <Wallet aria-hidden="true" />,
            onClick: () => router.push('/finances'),
          }
        : showFinancialAmounts && hasAccess('apc')
          ? {
              id: 'fondo-apc-ejecutado',
              label: 'Fondo APC Ejecutado',
              value: fmtCOP(apcExec),
              badge: { text: '2026', tone: 'primary' },
              hint: `${apcPaidCount.toLocaleString('es-CO')} artículos financiados en 2026`,
              icon: <Receipt aria-hidden="true" />,
              onClick: () => router.push('/apc'),
            }
          : {
              id: 'bandeja-operativa',
              label: 'Bandeja Operativa Activa',
              value: (activeArticles + pendingCerts).toLocaleString('es-CO'),
              badge:
                pendingCerts > 0
                  ? { text: `${pendingCerts} avales`, tone: 'warning' }
                  : { text: 'Al día', tone: 'success' },
              hint: `${activeArticles.toLocaleString('es-CO')} artículos · ${pendingCerts.toLocaleString('es-CO')} avales`,
              icon: <Award aria-hidden="true" />,
              onClick: hasAccess('certificates')
                ? () => router.push('/certificates')
                : hasAccess('articulos')
                  ? () => router.push('/articulos')
                  : undefined,
            };

    return [item1, item2, item3, item4, item5, item6];
  }, [
    bg,
    bks,
    data,
    hasAccess,
    journalsList.length,
    router,
    sc,
    showFinancialAmounts,
    sla,
  ]);

  if (fallbackNoDashboardRoute || (profile && !hasAccess('dashboard'))) {
    return null;
  }

  if (loading && !data) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={6} rows={5} />
      </MetrikPageShell>
    );
  }

  if (!data) {
    return (
      <MetrikPageShell>
        <MetrikErrorState
          title="No se pudo cargar el pulso operativo"
          message={
            errorMessage ||
            'No fue posible obtener la información del Centro de Comando Editorial.'
          }
          onRetry={() => void loadCommandCenter(true)}
        />
        <Card className="w-full max-w-full min-w-0 rounded-xl">
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="text-sm text-fg-muted">
              Puedes acceder directamente a tu vista personalizada e indicadores
              individuales en Mi Panel 360°.
            </div>
            <Button
              asChild
              variant="primary"
              size="sm"
              rightIcon={<ArrowUpRight aria-hidden="true" />}
            >
              <Link href="/mi-panel">Ir a Mi Panel 360°</Link>
            </Button>
          </CardContent>
        </Card>
      </MetrikPageShell>
    );
  }

  const firstName = (profile?.full_name || 'Equipo Editorial')
    .trim()
    .split(/\s+/)[0];
  const roleLabel = resolveRoleDisplayLabel(profile?.role);

  const apcAllocatedCOP = Number(bg?.apcAllocatedCOP || 0);
  const apcCommittedCOP = Number(bg?.apcCommittedCOP || 0);
  const apcAvailableCOP = Number(bg?.apcAvailableCOP || 0);
  const apcExecutionPct = Number(bg?.apcExecutionPct || 0);

  const afidActiveCases = Number(afid?.activeCases || 0);
  const afidRecoverableCOP = Number(afid?.recoverableCOP || 0);
  const afidRecoverableCitations = Number(afid?.recoverableCitations || 0);

  const slaCompliancePct = Number(sla?.compliancePct || 0);
  const slaAvgDays = Number(sla?.avgDays || 0);
  const slaOverdueCount = Number(sla?.overdueOpenCount || 0);
  const slaOverdueAlerts = Array.isArray(sla?.overdueAlerts)
    ? sla.overdueAlerts
    : [];

  const totalBooksCount = Number(bks?.totalBooks || 0);
  const bongaLinkedCount = Number(bks?.bongaLinked || 0);
  const physicalEditionsCount = Number(bks?.physicalEditions || 0);
  const activeSubmissionsCount = Number(bks?.activeSubmissions || 0);

  const scY2026Count = Number(sc?.y2026 || 0);
  const scTotalAccum = Number(sc?.total2020_2026 || 0);

  return (
    <MetrikPageShell>
      {/* 1. Cabecera Ejecutiva Institucional */}
      <MetrikPageHeader
        eyebrow="CENTRO DE COMANDO EDITORIAL · UNIVERSIDAD SIMÓN BOLÍVAR"
        badgeText="Tiempo Real"
        badgeTone="primary"
        title={`Hola, ${firstName} — Centro de Comando 360°`}
        description={
          <span>
            <strong className="font-semibold text-fg">{roleLabel}</strong>
            {profile?.email ? ` (${profile.email})` : ''} · SLA equipo{' '}
            <span className="font-mono font-semibold text-fg tabular-nums">
              {slaCompliancePct}%
            </span>{' '}
            ·{' '}
            <span className="font-mono font-semibold text-fg tabular-nums">
              {scY2026Count.toLocaleString('es-CO')}
            </span>{' '}
            publicaciones Scopus AF-ID en 2026.
          </span>
        }
        actions={
          <>
            <MetrikShareViewButton
              title="Centro de Comando Editorial — Unisimón"
              summaryText={`Pulso Editorial Unisimón: ${scY2026Count} publicaciones Scopus 2026 · Cumplimiento SLA ${slaCompliancePct}%.`}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={refreshing}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void loadCommandCenter(true)}
            >
              Actualizar
            </Button>
          </>
        }
      />

      {/* 2. Tira Ejecutiva de 6 KPIs Interactivos */}
      <MetrikKpiStrip columns={6} items={executiveKpis} />

      {/* 3. Radar Estratégico Institucional + Cross-Filtering por Cuartil */}
      <MetrikSectionCard
        eyebrow="CONCILIACIÓN OPERATIVA Y FOCO BIBLIOMÉTRICO"
        title="Radar Estratégico Institucional"
        description="Seguimiento proporcional de bolsas presupuestales, cumplimiento SLA del equipo, cobertura Bonga y foco por cuartil."
        actions={
          <>
            {showFinancialAmounts && hasAccess('apc') ? (
              <Button
                asChild
                variant="secondary"
                size="sm"
                rightIcon={<ArrowUpRight aria-hidden="true" />}
              >
                <Link href="/apc">Bolsa APC</Link>
              </Button>
            ) : null}
            {hasAccess('scopus') ? (
              <Button
                asChild
                variant="outline"
                size="sm"
                rightIcon={<ArrowUpRight aria-hidden="true" />}
              >
                <Link href="/scopus">Scopus y AF-ID</Link>
              </Button>
            ) : null}
            {hasAccess('reports') ? (
              <Button
                asChild
                variant="outline"
                size="sm"
                rightIcon={<ArrowUpRight aria-hidden="true" />}
              >
                <Link href="/reports">Informes 1-Clic</Link>
              </Button>
            ) : null}
          </>
        }
      >
        <div className="space-y-4">
          {showFinancialAmounts &&
          (apcExecutionPct >= 90 || afidActiveCases > 0) ? (
            <Alert tone="warning">
              <AlertTitle>
                Prioridad estratégica de bolsa APC y recuperación AF-ID
              </AlertTitle>
              <AlertDescription className="tabular-nums">
                Bolsa APC 2026 al <strong>{apcExecutionPct}%</strong> (saldo
                libre: <strong>{fmtCOP(apcAvailableCOP)}</strong> — priorizar
                convenios <em>Read &amp; Publish</em>) ·{' '}
                <strong>
                  {afidActiveCases.toLocaleString('es-CO')} artículos
                  financiados
                </strong>{' '}
                en gestión de recuperación{' '}
                <span className="font-mono text-xs">AF-ID</span> (
                <strong>{fmtCOP(afidRecoverableCOP)}</strong> ·{' '}
                {afidRecoverableCitations.toLocaleString('es-CO')} citas
                Scopus).
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Barras Proporcionales de Conciliación Operativa */}
            <div className="min-w-0 rounded-xl border border-border bg-bg/60 p-4 space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                {showFinancialAmounts && apcAllocatedCOP > 0 ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                        Conciliación Bolsa APC 2026
                      </span>
                      <span className="font-mono text-xs font-semibold text-fg tabular-nums">
                        Techo: {fmtCOP(apcAllocatedCOP)}
                      </span>
                    </div>
                    <MetrikSegmentedBar
                      ariaLabel="Conciliación de la Bolsa APC 2026"
                      segments={[
                        {
                          id: 'apc-comprometido',
                          label: 'Comprometido',
                          value: Math.max(0, apcCommittedCOP),
                          tone: apcExecutionPct >= 90 ? 'warning' : 'primary',
                          detail: `${fmtCOP(apcCommittedCOP)} (${apcExecutionPct}%)`,
                        },
                        {
                          id: 'apc-disponible',
                          label: 'Saldo libre',
                          value: Math.max(0, apcAvailableCOP),
                          tone: 'success',
                          detail: fmtCOP(Math.max(0, apcAvailableCOP)),
                        },
                      ]}
                    />
                  </div>
                ) : null}

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                      Cumplimiento SLA Departamental
                    </span>
                    <span className="font-mono text-xs font-semibold text-fg tabular-nums">
                      Prom. {slaAvgDays} d
                    </span>
                  </div>
                  <MetrikSegmentedBar
                    ariaLabel="Cumplimiento SLA del Departamento"
                    segments={[
                      {
                        id: 'sla-cumplido',
                        label: 'En término SLA',
                        value: Math.max(0, slaCompliancePct),
                        tone: 'primary',
                        detail: `${slaCompliancePct}%`,
                      },
                      {
                        id: 'sla-mora',
                        label: 'Desviación / Mora',
                        value: Math.max(
                          0,
                          Math.round((100 - slaCompliancePct) * 10) / 10,
                        ),
                        tone: slaOverdueCount > 0 ? 'danger' : 'neutral',
                        detail: `${slaOverdueCount} abiertas`,
                      },
                    ]}
                  />
                </div>

                {totalBooksCount > 0 ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                        Sello Editorial en Repositorio Bonga
                      </span>
                      <span className="font-mono text-xs font-semibold text-fg tabular-nums">
                        {totalBooksCount.toLocaleString('es-CO')} obras
                      </span>
                    </div>
                    <MetrikSegmentedBar
                      ariaLabel="Cobertura del Sello Editorial en Bonga"
                      segments={[
                        {
                          id: 'bonga-activo',
                          label: 'Acceso abierto Bonga',
                          value: Math.max(0, bongaLinkedCount),
                          tone: 'info',
                          detail: `${bongaLinkedCount} vinculadas`,
                        },
                        {
                          id: 'bonga-impreso',
                          label: 'Impreso / En catalogación',
                          value: Math.max(
                            0,
                            totalBooksCount - bongaLinkedCount,
                          ),
                          tone: 'neutral',
                          detail: `${physicalEditionsCount} con ISBN impreso · ${activeSubmissionsCount} en curso`,
                        },
                      ]}
                    />
                  </div>
                ) : null}
              </div>

              {slaOverdueAlerts.length > 0 ? (
                <div className="pt-2 border-t border-border flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-fg-muted tabular-nums">
                    {slaOverdueAlerts.length} caso
                    {slaOverdueAlerts.length !== 1 ? 's' : ''} prioritario
                    {slaOverdueAlerts.length !== 1 ? 's' : ''} con SLA vencido
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<Eye aria-hidden="true" />}
                    onClick={() => setSlaSheetOpen(true)}
                  >
                    Ver casos SLA ({slaOverdueAlerts.length})
                  </Button>
                </div>
              ) : null}
            </div>

            {/* Tarjeta Analítica de Filtro Cruzado por Cuartil */}
            <MetrikCrossFilterCard
              eyebrow="FILTRO CRUZADO EN VIVO"
              title="Distribución por Cuartil (Revistas y Scopus)"
              icon={<Award aria-hidden="true" />}
              rows={quartileAnalytics.rows}
              selectedId={quartileFilter === 'all' ? null : quartileFilter}
              onSelect={(id) => handleToggleQuartile(id as QuartileBucket)}
              footer={
                <p className="text-[11px] text-fg-muted">
                  Selecciona un cuartil para filtrar en simultáneo las revistas
                  institucionales y las últimas publicaciones Scopus.
                </p>
              }
            />
          </div>
        </div>
      </MetrikSectionCard>

      {/* Cinta de filtro cruzado activo */}
      <MetrikActiveFilterBar
        visible={quartileFilter !== 'all'}
        summary={
          <span>
            Filtro activo:{' '}
            <strong>
              {quartileFilter === 'S/C'
                ? 'Publindex / Sin cuartil Scopus (S/C)'
                : `Cuartil Scopus ${quartileFilter}`}
            </strong>{' '}
            — mostrando{' '}
            {canSeeJournals ? (
              <>
                <strong>{filteredJournals.length}</strong> revista
                {filteredJournals.length !== 1 ? 's' : ''} y{' '}
              </>
            ) : null}
            <strong>{filteredArticles.length}</strong> publicación
            {filteredArticles.length !== 1 ? 'es' : ''} reciente
            {filteredArticles.length !== 1 ? 's' : ''}.
          </span>
        }
        onReset={() => handleToggleQuartile('all')}
      />

      {/* 4. Grilla Mobile-First: 5 Revistas Científicas Unisimón + Últimas Publicaciones Scopus */}
      <div
        className={cn(
          'grid grid-cols-1 gap-4',
          canSeeJournals && 'lg:grid-cols-2',
        )}
      >
        {canSeeJournals ? (
          <MetrikSectionCard
            eyebrow="PORTAL EDITORIAL OJS"
            title="Las 5 Revistas Científicas Unisimón"
            description="Categorización vigente en Scopus, Publindex Minciencias e índice h."
            actions={
              <Button
                asChild
                variant="outline"
                size="sm"
                rightIcon={<ArrowUpRight aria-hidden="true" />}
              >
                <Link href="/journals">Predictor y Endogamia</Link>
              </Button>
            }
          >
            {filteredJournals.length === 0 ? (
              <EmptyState
                icon={<BookOpen aria-hidden="true" />}
                title="Sin revistas en este cuartil"
                description="Ninguna revista institucional coincide con el cuartil seleccionado."
                action={
                  quartileFilter !== 'all' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleToggleQuartile('all')}
                    >
                      Mostrar las {journalsList.length} revistas
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <ul className="space-y-2.5">
                {filteredJournals.map((j) => (
                  <li key={j.id} className="min-w-0">
                    <Link
                      href={canOpenJournalProfile ? `/journals/${j.id}` : '/journals'}
                      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-xl border border-border bg-surface px-3.5 py-3 hover:bg-surface-muted/60 transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="font-display text-sm font-semibold text-fg break-words">
                          {j.name}
                        </div>
                        <div className="text-xs text-fg-muted tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono">
                            ISSN {j.issn || '—'}
                          </span>
                          <span>
                            · Índice h Scholar:{' '}
                            <strong className="font-mono text-fg">
                              {j.hIndex}
                            </strong>
                          </span>
                          {j.citeScoreTracker ? (
                            <span>
                              · Tracker 2026:{' '}
                              <strong className="font-mono text-fg">
                                {j.citeScoreTracker}
                              </strong>
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {j.scopusQuartile ? (
                          <Badge
                            tone={resolveQuartileBadgeTone(j.scopusQuartile)}
                            size="sm"
                          >
                            Scopus {j.scopusQuartile}
                          </Badge>
                        ) : null}
                        <Badge tone="info" size="sm">
                          Publindex {j.publindexCategory}
                        </Badge>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </MetrikSectionCard>
        ) : null}

        <MetrikSectionCard
          eyebrow="ELSEVIER SCOPUS · AF-ID UNISIMÓN"
          title="Últimas Publicaciones Indexadas en Scopus"
          description={`Histórico acumulado 2020–2026: ${scTotalAccum.toLocaleString('es-CO')} publicaciones institucionales.`}
          actions={
            <>
              {hasAccess('scopus') ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  rightIcon={<ArrowUpRight aria-hidden="true" />}
                >
                  <Link href="/scopus">
                    Ver catálogo ({scTotalAccum.toLocaleString('es-CO')})
                  </Link>
                </Button>
              ) : null}
              <Button
                asChild
                variant="ghost"
                size="sm"
                rightIcon={<ExternalLink aria-hidden="true" />}
              >
                <a
                  href="https://bonga.unisimon.edu.co"
                  target="_blank"
                  rel="noreferrer"
                >
                  Bonga
                </a>
              </Button>
            </>
          }
        >
          {filteredArticles.length === 0 ? (
            <EmptyState
              icon={<TrendingUp aria-hidden="true" />}
              title="Sin publicaciones en este cuartil"
              description="No hay artículos recientes que coincidan con el cuartil filtrado."
              action={
                quartileFilter !== 'all' ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleToggleQuartile('all')}
                  >
                    Restablecer filtro
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <ul className="space-y-2.5">
              {filteredArticles.map((art, index) => {
                const cleanDoi = art.doi
                  ? String(art.doi).replace(/^https?:\/\/doi\.org\//i, '')
                  : null;
                const hasScopusRecord =
                  Boolean(art.eid) && String(art.eid).startsWith('2-s2.0-');

                return (
                  <li
                    key={art.eid || `${art.title}-${index}`}
                    className="min-w-0 rounded-xl border border-border bg-surface px-3.5 py-3 space-y-2 hover:bg-surface-muted/40 transition-colors duration-fast"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedArticle(art)}
                      className="w-full text-left font-sans text-sm font-semibold text-fg hover:text-primary transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm break-words"
                    >
                      {art.title}
                    </button>

                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-fg-muted">
                      <div className="min-w-0 break-words">
                        <strong className="text-primary font-semibold">
                          {art.journal || 'Revista indexada'}
                        </strong>
                        {art.creator ? ` · ${art.creator}` : ''}{' '}
                        <span className="font-mono tabular-nums">
                          (
                          {art.coverDate
                            ? art.coverDate.slice(0, 7)
                            : art.year || '2026'}
                          )
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {art.quartile ? (
                          <Badge
                            tone={resolveQuartileBadgeTone(art.quartile)}
                            size="sm"
                          >
                            {art.quartile}
                          </Badge>
                        ) : null}

                        {typeof art.citedByCount === 'number' ? (
                          <Badge
                            tone="neutral"
                            size="sm"
                            className="tabular-nums"
                          >
                            {art.citedByCount.toLocaleString('es-CO')} citas
                          </Badge>
                        ) : null}

                        {Array.isArray(art.sdgGoals) &&
                        art.sdgGoals.length > 0 ? (
                          <Badge tone="info" size="sm" className="tabular-nums">
                            {art.sdgGoals.map((g) => `ODS ${g}`).join(' · ')}
                          </Badge>
                        ) : null}

                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          leftIcon={<Eye aria-hidden="true" />}
                          onClick={() => setSelectedArticle(art)}
                        >
                          Ficha
                        </Button>

                        {hasScopusRecord ? (
                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            rightIcon={<ExternalLink aria-hidden="true" />}
                          >
                            <a
                              href={`https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(String(art.eid))}&origin=resultslist`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Scopus
                            </a>
                          </Button>
                        ) : null}

                        {cleanDoi ? (
                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            rightIcon={<ExternalLink aria-hidden="true" />}
                          >
                            <a
                              href={`https://doi.org/${cleanDoi}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              DOI
                            </a>
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </MetrikSectionCard>
      </div>

      {/* 5. Alertas Tempranas Editoriales y Tareas Prioritarias (carga dinámica) */}
      {canSeeAlerts ? <AlertsPanel /> : null}
      {canSeePlanner ? <DashboardTasks /> : null}

      {/* Sheet 1: Ficha Bibliométrica de Publicación Scopus */}
      <MetrikResponsiveSheet
        open={selectedArticle !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedArticle(null);
        }}
        eyebrow="FICHA BIBLIOMÉTRICA · AF-ID UNISIMÓN"
        title={selectedArticle?.title || 'Publicación Scopus'}
        description={selectedArticle?.journal || 'Registro indexado en Scopus'}
        footer={
          selectedArticle ? (
            <div className="flex flex-wrap items-center justify-end gap-2 w-full">
              <MetrikNativeShareButton
                title={selectedArticle.title}
                text={`${selectedArticle.title} — ${selectedArticle.journal || 'Scopus Unisimón'}`}
                url={
                  selectedArticle.doi
                    ? `https://doi.org/${String(selectedArticle.doi).replace(/^https?:\/\/doi\.org\//i, '')}`
                    : undefined
                }
                label="Compartir artículo"
              />
              {selectedArticle.eid &&
              String(selectedArticle.eid).startsWith('2-s2.0-') ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <a
                    href={`https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(String(selectedArticle.eid))}&origin=resultslist`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Abrir en Scopus
                  </a>
                </Button>
              ) : null}
              {selectedArticle.doi ? (
                <Button
                  asChild
                  variant="primary"
                  size="sm"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <a
                    href={`https://doi.org/${String(selectedArticle.doi).replace(/^https?:\/\/doi\.org\//i, '')}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Resolver DOI
                  </a>
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      >
        {selectedArticle ? (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                tone={resolveQuartileBadgeTone(selectedArticle.quartile)}
                size="md"
              >
                {selectedArticle.quartile
                  ? `Cuartil ${selectedArticle.quartile}`
                  : 'Indexado en Scopus'}
              </Badge>
              {typeof selectedArticle.citedByCount === 'number' ? (
                <Badge tone="neutral" size="md" className="tabular-nums">
                  {selectedArticle.citedByCount.toLocaleString('es-CO')} citas
                  registradas
                </Badge>
              ) : null}
              {Array.isArray(selectedArticle.sdgGoals) &&
              selectedArticle.sdgGoals.length > 0 ? (
                <Badge tone="info" size="md" className="tabular-nums">
                  {selectedArticle.sdgGoals.map((g) => `ODS ${g}`).join(' · ')}
                </Badge>
              ) : null}
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-border bg-bg/60 p-4">
              <div className="space-y-0.5">
                <dt className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Autor principal / Correspondencia
                </dt>
                <dd className="font-medium text-fg break-words">
                  {selectedArticle.creator || 'Filiación Unisimón'}
                </dd>
              </div>
              <div className="space-y-0.5">
                <dt className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Fecha de publicación
                </dt>
                <dd className="font-mono text-fg tabular-nums">
                  {selectedArticle.coverDate || selectedArticle.year || '2026'}
                </dd>
              </div>
              <div className="space-y-0.5">
                <dt className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Identificador Scopus (EID)
                </dt>
                <dd className="font-mono text-xs text-fg break-all">
                  {selectedArticle.eid || '—'}
                </dd>
              </div>
              <div className="space-y-0.5">
                <dt className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  DOI Oficial
                </dt>
                <dd className="font-mono text-xs text-fg break-all">
                  {selectedArticle.doi || '—'}
                </dd>
              </div>
            </dl>
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* Sheet 2: Casos SLA Departamental en Mora */}
      <MetrikResponsiveSheet
        open={slaSheetOpen}
        onOpenChange={setSlaSheetOpen}
        eyebrow="CUMPLIMIENTO OPERATIVO · SLA DEPARTAMENTAL"
        title="Casos Prioritarios con SLA Vencido"
        description={`Cumplimiento global actual: ${slaCompliancePct}% · Promedio de atención: ${slaAvgDays} días.`}
        desktopClassName="sm:max-w-2xl"
        footer={
          hasAccess('team') ? (
            <div className="flex justify-end w-full">
              <Button
                asChild
                variant="primary"
                size="sm"
                rightIcon={<ArrowUpRight aria-hidden="true" />}
              >
                <Link href="/team">Ir a Rendimiento y SLA del Equipo</Link>
              </Button>
            </div>
          ) : undefined
        }
      >
        <MetrikDataTable
          columns={SLA_OVERDUE_COLUMNS}
          data={slaOverdueAlerts}
          resetKey="sla-overdue-sheet"
          pageSize={10}
          hideToolbar
          stackOnMobile
          emptyTitle="Sin alertas SLA abiertas"
        />
      </MetrikResponsiveSheet>
    </MetrikPageShell>
  );
}
