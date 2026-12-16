'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from '@juanarenas31/metrik-ui';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Award,
  BookOpen,
  Building2,
  Check,
  ClipboardList,
  Download,
  ExternalLink,
  Eye,
  FileSearch,
  Handshake,
  KeyRound,
  Languages,
  Phone,
  Receipt,
  RefreshCw,
  Save,
  Shield,
  Target,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  invalidateInstantClientCache,
  readInstantClientCache,
  writeInstantClientCache,
} from '@/lib/clientFastCache';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import KpiHelpTooltip from '@/components/KpiHelpTooltip';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Label,
  METRIK_CHART_AXIS_TICK,
  METRIK_CHART_COLORS,
  METRIK_CHART_TOOLTIP_STYLE,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikCrossFilterCard,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  MetrikSegmentedBar,
  MetrikShareViewButton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsTrigger,
  toast,
  type MetrikChipFilterItem,
  type MetrikCrossFilterRow,
  type MetrikKpiItem,
  type MetrikSegmentItem,
} from '@/components/ui/metrik-patterns';
import type {
  DocenteCompact360,
  Faculty360,
  Team360Payload,
  TeamMember360,
} from '@/components/TeamSlaAndGoalsTab';

const TeamSlaAndGoalsTab = dynamic(
  () => import('@/components/TeamSlaAndGoalsTab'),
  {
    loading: () => <MetrikLoadingState kpiCount={3} rows={5} />,
  },
);

type ActiveTab =
  | 'rendimiento'
  | 'metas_sla'
  | 'facultades'
  | 'organigrama'
  | 'credenciales';

type CohortFilter =
  | 'operativo'
  | 'coeditores'
  | 'liderazgo'
  | 'directivos'
  | 'editores_jefe'
  | 'todos';

type MetricFocus =
  | 'all'
  | 'mentoring'
  | 'compilatio'
  | 'apc'
  | 'translations'
  | 'ojs';

const ALLOWED_TABS: readonly ActiveTab[] = [
  'rendimiento',
  'metas_sla',
  'facultades',
  'organigrama',
  'credenciales',
];

const ALLOWED_COHORTS: readonly CohortFilter[] = [
  'operativo',
  'coeditores',
  'liderazgo',
  'directivos',
  'editores_jefe',
  'todos',
];

const COHORT_LABELS: Record<CohortFilter, string> = {
  operativo: 'Núcleo Operativo',
  coeditores: 'Coeditores / Gestores de Facultad',
  liderazgo: 'Jefatura, Proyectos y Firmas',
  directivos: 'Directivos Institucionales',
  editores_jefe: 'Editores en Jefe de Revistas',
  todos: 'Todo el Equipo y Directivos',
};

const METRIC_FOCUS_LABELS: Record<Exclude<MetricFocus, 'all'>, string> = {
  mentoring: 'Con mentorías ejecutadas (2026)',
  compilatio: 'Con revisiones Compilatio (2026)',
  apc: 'Con gestión de pagos APC (2026)',
  translations: 'Con traducciones ENAGO (2026)',
  ojs: 'Con artículos OJS atribuidos (2026)',
};

const TRANSVERSAL_FACULTY_KEY = '__transversal__';

function copShort(n: number): string {
  if (!n) return '$0';
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  return `$${Math.round(n / 1_000)}K`;
}

function formatSignedPct(pct: number | null | undefined, suffix = '%'): string {
  if (pct === null || pct === undefined || Number.isNaN(pct)) return '—';
  return pct > 0 ? `+${pct}${suffix}` : `${pct}${suffix}`;
}

function getInitials(name: string): string {
  return String(name || 'US')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
}

function truncateChartLabel(label: string, maxLen = 14): string {
  const clean = String(label || '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function memberMatchesCohort(m: TeamMember360, cohort: CohortFilter): boolean {
  if (cohort === 'todos') return true;
  if (cohort === 'operativo') return m.groupKind === 'equipo_operativo';
  if (cohort === 'coeditores') return m.benchmarkCohort === 'coeditor_gestor';
  if (cohort === 'liderazgo') return m.groupKind === 'liderazgo_publicaciones';
  if (cohort === 'directivos') return m.groupKind === 'directivo_institucional';
  if (cohort === 'editores_jefe') return m.groupKind === 'editor_jefe_revista';
  return true;
}

function getMemberTranslations2026(m: TeamMember360): number {
  const direct = m.translationsDirect?.y2026 || 0;
  if (!m.assignedFaculty) return direct;
  return Math.max(direct, m.translationsFaculty?.y2026 || 0);
}

function getMemberTranslations2025(m: TeamMember360): number {
  const direct = m.translationsDirect?.y2025 || 0;
  if (!m.assignedFaculty) return direct;
  return Math.max(direct, m.translationsFaculty?.y2025 || 0);
}

function memberMatchesMetricFocus(m: TeamMember360, focus: MetricFocus): boolean {
  if (focus === 'all') return true;
  if (focus === 'mentoring') return (m.mentoring?.y2026 || 0) > 0;
  if (focus === 'compilatio') return (m.compilatio?.y2026 || 0) > 0;
  if (focus === 'apc') return (m.apc?.y2026 || 0) > 0;
  if (focus === 'translations') return getMemberTranslations2026(m) > 0;
  if (focus === 'ojs') return (m.journalOjs?.y2026 || 0) > 0;
  return true;
}

function DeltaBadge({
  pct,
  suffix = '%',
}: {
  pct: number | null | undefined;
  suffix?: string;
}) {
  if (pct === null || pct === undefined || Number.isNaN(pct)) {
    return <span className="font-mono text-xs text-fg-subtle">—</span>;
  }
  const pos = pct > 0;
  const zero = pct === 0;
  const tone = zero ? 'neutral' : pos ? 'success' : 'warning';

  return (
    <Badge tone={tone} size="sm" className="tabular-nums gap-0.5">
      {!zero ? (
        pos ? (
          <ArrowUpRight className="size-3" aria-hidden="true" />
        ) : (
          <ArrowDownRight className="size-3" aria-hidden="true" />
        )
      ) : null}
      <span>{pos ? `+${pct}${suffix}` : `${pct}${suffix}`}</span>
    </Badge>
  );
}

export default function TeamPerformancePage() {
  const { hasAccess, profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const profileId = profile ? profile.id : 'anon';
  const cacheKey = `team-360:main:${profileId || 'anon'}`;

  const [data, setData] = useState<Team360Payload | null>(() =>
    readInstantClientCache<Team360Payload>(cacheKey),
  );
  const [loading, setLoading] = useState<boolean>(
    () => !readInstantClientCache<Team360Payload>(cacheKey),
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    readInitialUrlParam<ActiveTab>('tab', 'rendimiento', ALLOWED_TABS),
  );
  const [cohortFilter, setCohortFilter] = useState<CohortFilter>(() =>
    readInitialUrlParam<CohortFilter>('cohort', 'todos', ALLOWED_COHORTS),
  );
  const [facultyFilter, setFacultyFilter] = useState<string>(() =>
    readInitialUrlParam<string>('facultad', 'all'),
  );
  const [metricFocus, setMetricFocus] = useState<MetricFocus>('all');
  const [selectedMember, setSelectedMember] = useState<TeamMember360 | null>(null);

  // Diálogo limpio de asignación/edición de Cédula para equipo (Admin)
  const [editingCredMember, setEditingCredMember] = useState<TeamMember360 | null>(null);
  const [cedulaDraft, setCedulaDraft] = useState<string>('');
  const [applyPwdDraft, setApplyPwdDraft] = useState<boolean>(true);
  const [savingCred, setSavingCred] = useState<boolean>(false);

  const resolvedTab: ActiveTab =
    activeTab === 'credenciales' && !isAdmin ? 'rendimiento' : activeTab;

  const loadData = useCallback(
    async (forceRefresh = false) => {
      const cached = !forceRefresh
        ? readInstantClientCache<Team360Payload>(cacheKey)
        : null;
      if (cached) {
        setData(cached);
        setLoading(false);
      } else {
        setLoading(true);
      }
      setErrorMessage(null);
      try {
        const res = await fetch(
          `/api/team-360${forceRefresh ? '?refresh=1' : ''}`,
          { cache: 'no-store' },
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = (await res.json()) as Team360Payload;
        writeInstantClientCache(cacheKey, json);
        setData(json);
      } catch {
        setErrorMessage(
          'No fue posible consolidar las métricas 360° del equipo editorial en este momento.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [cacheKey],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  useEffect(() => {
    syncParamsToUrl(
      {
        tab: resolvedTab,
        cohort: cohortFilter,
        facultad: facultyFilter,
      },
      {
        tab: 'rendimiento',
        cohort: 'todos',
        facultad: 'all',
      },
    );
  }, [resolvedTab, cohortFilter, facultyFilter]);

  const handleRefresh = async () => {
    setRefreshing(true);
    invalidateInstantClientCache('team-360');
    await loadData(true);
    toast.success('Indicadores 360° del equipo actualizados desde PostgreSQL.');
  };

  const handleExportExcel = async () => {
    if (!data || exportingExcel) return;
    setExportingExcel(true);
    try {
      const { exportTeamPerformanceToExcel } = await import(
        '@/lib/teamPerformanceExcel'
      );
      exportTeamPerformanceToExcel(data);
      toast.success('Evaluación 360° exportada a Excel.');
    } catch {
      toast.error('No se pudo generar el informe Excel.');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleResetFilters = useCallback(() => {
    setCohortFilter('todos');
    setFacultyFilter('all');
    setMetricFocus('all');
  }, []);

  const toggleMetricFocus = useCallback((next: Exclude<MetricFocus, 'all'>) => {
    setMetricFocus((prev) => (prev === next ? 'all' : next));
  }, []);

  const openCedulaDialog = useCallback((member: TeamMember360) => {
    setEditingCredMember(member);
    setCedulaDraft(member.cedula || '');
    setApplyPwdDraft(true);
  }, []);

  const handleSaveMemberCedula = async () => {
    if (!editingCredMember) return;
    const cleanCedula = cedulaDraft.replace(/\D/g, '');
    if (!cleanCedula) {
      toast.error('Ingresa un número de cédula válido.');
      return;
    }
    setSavingCred(true);
    try {
      const res = await fetch('/api/team-360', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_member_cedula',
          memberId: editingCredMember.id,
          cedula: cleanCedula,
          applyAsPassword: applyPwdDraft,
        }),
      });
      if (res.ok) {
        invalidateInstantClientCache('team-360');
        toast.success('Cédula actualizada y sincronizada para acceso institucional.');
        setEditingCredMember(null);
        setCedulaDraft('');
        await loadData(true);
      } else {
        toast.error('No fue posible actualizar la cédula del integrante.');
      }
    } catch {
      toast.error('Error de conexión al guardar la cédula.');
    } finally {
      setSavingCred(false);
    }
  };

  /* ─── Colecciones Derivadas y Analítica en Una Sola Pasada ──────────────── */

  const activeMembers = useMemo<TeamMember360[]>(() => {
    if (!data?.teamMembers) return [];
    return data.teamMembers.filter((m) => m.active);
  }, [data]);

  const facultiesList = useMemo<Faculty360[]>(() => {
    return data?.faculties360 ?? [];
  }, [data]);

  const docentesSorted = useMemo<DocenteCompact360[]>(() => {
    const raw = data?.docentesDirectoryCompact ?? [];
    return [...raw].sort(
      (a, b) => (b.totalInvestmentCOP || 0) - (a.totalInvestmentCOP || 0),
    );
  }, [data]);

  const analytics = useMemo(() => {
    const cohortCounts: Record<CohortFilter, number> = {
      operativo: 0,
      coeditores: 0,
      liderazgo: 0,
      directivos: 0,
      editores_jefe: 0,
      todos: activeMembers.length,
    };
    const cohortWorkloads: Record<CohortFilter, number> = {
      operativo: 0,
      coeditores: 0,
      liderazgo: 0,
      directivos: 0,
      editores_jefe: 0,
      todos: 0,
    };

    const facultyBucketMap = new Map<
      string,
      {
        key: string;
        label: string;
        members: number;
        workload: number;
        apcAndTr: number;
      }
    >();

    const filteredMembers: TeamMember360[] = [];
    let sumWorkload = 0;
    let sumMent = 0;
    let sumComp = 0;
    let sumApc26 = 0;
    let sumApc25 = 0;
    let sumTr26 = 0;
    let sumTr25 = 0;
    let sumOjs = 0;

    for (const m of activeMembers) {
      const isGlobalLeadershipSupervisor =
        m.appRole === 'admin' ||
        m.id === 'team-jorge-navarro' ||
        m.id === 'team-fernando-penaranda' ||
        m.groupKind === 'directivo_institucional';
      const opLoad = m.workload?.operational2026 || 0;
      if (!isGlobalLeadershipSupervisor) {
        cohortWorkloads.todos += opLoad;
      }

      if (m.groupKind === 'equipo_operativo') {
        cohortCounts.operativo += 1;
        cohortWorkloads.operativo += opLoad;
      }
      if (m.benchmarkCohort === 'coeditor_gestor') {
        cohortCounts.coeditores += 1;
        cohortWorkloads.coeditores += opLoad;
      }
      if (m.groupKind === 'liderazgo_publicaciones') {
        cohortCounts.liderazgo += 1;
        cohortWorkloads.liderazgo += opLoad;
      }
      if (m.groupKind === 'directivo_institucional') {
        cohortCounts.directivos += 1;
        cohortWorkloads.directivos += opLoad;
      }
      if (m.groupKind === 'editor_jefe_revista') {
        cohortCounts.editores_jefe += 1;
        cohortWorkloads.editores_jefe += opLoad;
      }

      const facKey = m.assignedFaculty || TRANSVERSAL_FACULTY_KEY;
      const facLabel = m.assignedFaculty || 'Gestión Transversal / Multifacultad';
      if (!isGlobalLeadershipSupervisor) {
        const existingBucket = facultyBucketMap.get(facKey) ?? {
          key: facKey,
          label: facLabel,
          members: 0,
          workload: 0,
          apcAndTr: 0,
        };
        existingBucket.members += 1;
        existingBucket.workload += opLoad;
        existingBucket.apcAndTr += (m.apc?.y2026 || 0) + getMemberTranslations2026(m);
        facultyBucketMap.set(facKey, existingBucket);
      }

      const matchesCohort = memberMatchesCohort(m, cohortFilter);
      const matchesFaculty =
        facultyFilter === 'all' ||
        (facultyFilter === TRANSVERSAL_FACULTY_KEY
          ? !m.assignedFaculty
          : m.assignedFaculty === facultyFilter);
      const matchesFocus = memberMatchesMetricFocus(m, metricFocus);

      if (matchesCohort && matchesFaculty && matchesFocus) {
        filteredMembers.push(m);
        if (
          !isGlobalLeadershipSupervisor ||
          cohortFilter === 'liderazgo' ||
          cohortFilter === 'directivos'
        ) {
          sumWorkload += opLoad;
          sumMent += m.mentoring?.y2026 || 0;
          sumComp += m.compilatio?.y2026 || 0;
          sumApc26 += m.apc?.y2026 || 0;
          sumApc25 += m.apc?.y2025 || 0;
          sumTr26 += getMemberTranslations2026(m);
          sumTr25 += getMemberTranslations2025(m);
          sumOjs += m.journalOjs?.y2026 || 0;
        }
      }
    }

    const nMembers = filteredMembers.length;
    const avgWorkload = nMembers > 0 ? Number((sumWorkload / nMembers).toFixed(1)) : 0;

    const totalAllWorkload = Math.max(1, cohortWorkloads.todos);
    const cohortRows: MetrikCrossFilterRow[] = (
      [
        'operativo',
        'coeditores',
        'liderazgo',
        'editores_jefe',
        'directivos',
      ] as CohortFilter[]
    ).map((key) => ({
      id: key,
      label: COHORT_LABELS[key],
      primaryMetric: `${cohortCounts[key]} pers.`,
      secondaryLeft: `Carga 2026: ${cohortWorkloads[key]} gestiones`,
      secondaryRight:
        cohortCounts[key] > 0
          ? `Prom: ${(cohortWorkloads[key] / cohortCounts[key]).toFixed(1)}`
          : '—',
      sharePct: (cohortWorkloads[key] / totalAllWorkload) * 100,
      tone: key === 'operativo' ? 'primary' : key === 'coeditores' ? 'info' : 'neutral',
    }));

    const sortedFacBuckets = Array.from(facultyBucketMap.values()).sort(
      (a, b) => b.workload - a.workload,
    );
    const maxFacWorkload = Math.max(
      1,
      ...sortedFacBuckets.map((bucket) => bucket.workload),
    );
    const facultyRows: MetrikCrossFilterRow[] = sortedFacBuckets.map((bucket) => ({
      id: bucket.key,
      label: bucket.label,
      primaryMetric: `${bucket.workload} gest.`,
      secondaryLeft: `${bucket.members} integrante${bucket.members === 1 ? '' : 's'}`,
      secondaryRight: `APC+Trad: ${bucket.apcAndTr}`,
      sharePct: (bucket.workload / maxFacWorkload) * 100,
      tone: bucket.key === TRANSVERSAL_FACULTY_KEY ? 'info' : 'primary',
    }));

    return {
      cohortCounts,
      cohortRows,
      facultyRows,
      filteredMembers,
      nMembers,
      avgWorkload,
      sumMent,
      sumComp,
      sumApc26,
      sumApc25,
      sumTr26,
      sumTr25,
      sumOjs,
    };
  }, [activeMembers, cohortFilter, facultyFilter, metricFocus]);

  const operationalChartData = useMemo(() => {
    return activeMembers
      .filter((m) => m.groupKind === 'equipo_operativo')
      .sort((a, b) => b.workload.operational2026 - a.workload.operational2026)
      .map((m) => ({
        name: truncateChartLabel(m.shortName || m.canonicalName, 14),
        fullName: m.canonicalName,
        carga2026: m.workload.operational2026,
        index: m.benchmark.performanceIndex,
      }));
  }, [activeMembers]);

  const yoyChartData = useMemo(() => {
    return activeMembers
      .filter((m) => m.benchmarkCohort === 'coeditor_gestor')
      .map((m) => ({
        name: truncateChartLabel(
          m.shortName.split(' ').slice(0, 2).join(' '),
          12,
        ),
        facultad: m.assignedFaculty || '',
        y2025: m.workload.comparable2025,
        y2026: m.workload.comparable2026,
      }));
  }, [activeMembers]);

  const facultySegments = useMemo<MetrikSegmentItem[]>(() => {
    const tones: Array<MetrikSegmentItem['tone']> = [
      'primary',
      'info',
      'success',
      'warning',
      'danger',
      'neutral',
    ];
    return facultiesList.map((f, idx) => ({
      id: f.id,
      label: f.facultyName,
      value: Math.max(0, f.totalInvestmentCOP || 0),
      tone: tones[idx % tones.length],
      detail: copShort(f.totalInvestmentCOP || 0),
    }));
  }, [facultiesList]);

  const isFiltered =
    cohortFilter !== 'todos' ||
    facultyFilter !== 'all' ||
    metricFocus !== 'all';

  const kpiItems = useMemo<MetrikKpiItem[]>(() => {
    if (!data) return [];
    const gm = data.groupMeans;
    const yoy = data.departmentYoY;

    const dispAvgWorkload = isFiltered
      ? analytics.avgWorkload
      : gm.operationalWorkload2026;
    const dispMent = isFiltered ? analytics.sumMent : yoy.mentoring2026;
    const dispComp = isFiltered ? analytics.sumComp : yoy.compilatio2026;
    const dispApc26 = isFiltered ? analytics.sumApc26 : yoy.apc2026;
    const dispApc25 = isFiltered ? analytics.sumApc25 : yoy.apc2025;
    const dispTr26 = isFiltered ? analytics.sumTr26 : yoy.translations2026;
    const dispTr25 = isFiltered ? analytics.sumTr25 : yoy.translations2025;
    const dispOjs = isFiltered ? analytics.sumOjs : yoy.ojsArticles2026;

    const dispApcDelta = dispApc25
      ? Math.round(((dispApc26 - dispApc25) / dispApc25) * 1000) / 10
      : 0;
    const dispTrDelta = dispTr25
      ? Math.round(((dispTr26 - dispTr25) / dispTr25) * 1000) / 10
      : 0;

    return [
      {
        id: 'kpi-workload',
        label: isFiltered ? 'Media Selección' : `Media Grupal (${data.currentYear})`,
        value: `${dispAvgWorkload} gest.`,
        hint: isFiltered
          ? `${analytics.nMembers} integrantes filtrados`
          : `Sobre ${gm.operationalTeamSize} profesionales operativos`,
        icon: <Award aria-hidden="true" />,
        active: isFiltered && metricFocus === 'all',
        onClick: () => setMetricFocus('all'),
      },
      {
        id: 'kpi-mentoring',
        label: 'Mentorías Ejecutadas',
        value: dispMent,
        hint: isFiltered
          ? `Media filtro: ${analytics.nMembers ? (dispMent / analytics.nMembers).toFixed(1) : 0}`
          : `Media equipo: ${gm.mentoring2026} por integrante`,
        icon: <Handshake aria-hidden="true" />,
        active: metricFocus === 'mentoring',
        onClick: () => toggleMetricFocus('mentoring'),
      },
      {
        id: 'kpi-compilatio',
        label: 'Similitud Compilatio',
        value: dispComp,
        hint: isFiltered
          ? 'Revisiones atribuidas al filtro'
          : `Media: ${gm.compilatio2026} · Líder: Juan F. Piñerez`,
        icon: <FileSearch aria-hidden="true" />,
        active: metricFocus === 'compilatio',
        onClick: () => toggleMetricFocus('compilatio'),
      },
      {
        id: 'kpi-apc',
        label: `Pagos APC (${data.currentYear} vs ${String(data.prevYear).slice(-2)})`,
        value: dispApc26,
        badge: {
          text: formatSignedPct(dispApcDelta),
          tone:
            dispApcDelta > 0
              ? 'success'
              : dispApcDelta < 0
                ? 'warning'
                : 'neutral',
        },
        hint: isFiltered
          ? `${data.prevYear} en selección: ${dispApc25} art.`
          : `${data.prevYear}: ${yoy.apc2025} art. (${copShort(yoy.apcCop2025)})`,
        icon: <Receipt aria-hidden="true" />,
        active: metricFocus === 'apc',
        onClick: () => toggleMetricFocus('apc'),
      },
      {
        id: 'kpi-translations',
        label: 'Traducciones ENAGO',
        value: dispTr26,
        badge: {
          text: formatSignedPct(dispTrDelta),
          tone:
            dispTrDelta > 0
              ? 'success'
              : dispTrDelta < 0
                ? 'warning'
                : 'neutral',
        },
        hint: isFiltered
          ? `${data.prevYear} en selección: ${dispTr25} encargos`
          : `${data.prevYear}: ${yoy.translations2025} encargos · 246 hist.`,
        icon: <Languages aria-hidden="true" />,
        active: metricFocus === 'translations',
        onClick: () => toggleMetricFocus('translations'),
      },
      {
        id: 'kpi-ojs',
        label: 'Revistas OJS y Avales',
        value: `${dispOjs} art.`,
        hint: `${yoy.certificates2026} certificados/avales en ${data.currentYear}`,
        icon: <BookOpen aria-hidden="true" />,
        active: metricFocus === 'ojs',
        onClick: () => toggleMetricFocus('ojs'),
      },
    ];
  }, [data, isFiltered, analytics, metricFocus, toggleMetricFocus]);

  const serviceMixSegments = useMemo<MetrikSegmentItem[]>(() => {
    if (!data) return [];
    const yoy = data.departmentYoY;
    const ment = isFiltered ? analytics.sumMent : yoy.mentoring2026;
    const comp = isFiltered ? analytics.sumComp : yoy.compilatio2026;
    const tr = isFiltered ? analytics.sumTr26 : yoy.translations2026;
    const apc = isFiltered ? analytics.sumApc26 : yoy.apc2026;
    const ojs = isFiltered ? analytics.sumOjs : yoy.ojsArticles2026;

    return [
      {
        id: 'seg-ment',
        label: 'Mentorías',
        value: ment,
        tone: 'primary',
        detail: `${ment}`,
      },
      {
        id: 'seg-comp',
        label: 'Compilatio',
        value: comp,
        tone: 'info',
        detail: `${comp}`,
      },
      {
        id: 'seg-tr',
        label: 'Traducciones',
        value: tr,
        tone: 'warning',
        detail: `${tr}`,
      },
      {
        id: 'seg-apc',
        label: 'Pagos APC',
        value: apc,
        tone: 'success',
        detail: `${apc}`,
      },
      {
        id: 'seg-ojs',
        label: 'Artículos OJS',
        value: ojs,
        tone: 'neutral',
        detail: `${ojs}`,
      },
    ];
  }, [data, isFiltered, analytics]);

  const cohortChips = useMemo<MetrikChipFilterItem<CohortFilter>[]>(() => {
    return [
      {
        value: 'operativo',
        label: 'Núcleo Operativo',
        count: analytics.cohortCounts.operativo,
        icon: <UserCheck aria-hidden="true" />,
      },
      {
        value: 'coeditores',
        label: 'Coeditores Facultad',
        count: analytics.cohortCounts.coeditores,
        icon: <BookOpen aria-hidden="true" />,
      },
      {
        value: 'liderazgo',
        label: 'Jefatura y Proyectos',
        count: analytics.cohortCounts.liderazgo,
        icon: <Award aria-hidden="true" />,
      },
      {
        value: 'editores_jefe',
        label: 'Editores en Jefe',
        count: analytics.cohortCounts.editores_jefe,
        icon: <Users aria-hidden="true" />,
      },
      {
        value: 'directivos',
        label: 'Directivos',
        count: analytics.cohortCounts.directivos,
        icon: <Building2 aria-hidden="true" />,
      },
      {
        value: 'todos',
        label: 'Todos',
        count: analytics.cohortCounts.todos,
      },
    ];
  }, [analytics]);

  /* ─── Columnas para MetrikDataTable (100% stackOnMobile + accessorFn) ────── */

  const memberColumns = useMemo<ColumnDef<TeamMember360>[]>(() => {
    const groupMean = data?.groupMeans.operationalWorkload2026 ?? 0;

    return [
      {
        id: 'integrante',
        header: 'Integrante y Rol',
        accessorFn: (row) => row.canonicalName,
        cell: ({ row }) => {
          const m = row.original;
          return (
            <button
              type="button"
              onClick={() => setSelectedMember(m)}
              className="flex items-center gap-2.5 text-left min-w-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
            >
              <Avatar size="sm" className="shrink-0 border border-border">
                {m.avatarUrl ? (
                  <AvatarImage src={m.avatarUrl} alt={m.canonicalName} />
                ) : null}
                <AvatarFallback className="bg-primary-soft text-primary font-semibold text-xs">
                  {getInitials(m.canonicalName)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="font-semibold text-fg group-hover:text-primary transition-colors duration-fast">
                  {m.canonicalName}
                </div>
                <div className="text-xs text-fg-muted">{m.positionTitle}</div>
              </div>
            </button>
          );
        },
      },
      {
        id: 'revista',
        header: 'Revista a Cargo',
        accessorFn: (row) => row.journalInfo?.name ?? '',
        cell: ({ row }) => {
          const j = row.original.journalInfo;
          if (!j) {
            return (
              <span className="text-xs text-fg-subtle">
                Apoyo / Gestión Transversal
              </span>
            );
          }
          return (
            <div className="min-w-0 sm:text-left">
              <div className="font-semibold text-primary">{j.name}</div>
              <div className="text-[11px] text-fg-muted tabular-nums">
                {`${j.scopusQuartile || 'Indexada'} · h=${j.hIndex ?? 0} · ${j.articles2026 ?? 0} art.`}
              </div>
            </div>
          );
        },
      },
      {
        id: 'facultad',
        header: 'Facultad Asignada',
        accessorFn: (row) => row.assignedFaculty ?? 'Multifacultad / Institucional',
        cell: ({ row }) => {
          const fac = row.original.assignedFaculty;
          return fac ? (
            <span className="font-medium text-fg">{fac}</span>
          ) : (
            <span className="text-xs text-fg-muted">
              Multifacultad / Institucional
            </span>
          );
        },
      },
      {
        id: 'mentorias',
        header: 'Mentorías 2026',
        accessorFn: (row) => row.mentoring?.y2026 ?? 0,
        cell: ({ row }) => {
          const m = row.original;
          const isOp = m.benchmark.isOperationalCohort;
          return (
            <div className="sm:text-right tabular-nums">
              <div className="font-semibold text-info">{m.mentoring.y2026}</div>
              <div className="text-[11px] text-fg-muted">
                {`${m.mentoring.completed} comp.${
                  isOp
                    ? ` (${formatSignedPct(m.benchmark.mentoringVsMeanPct)})`
                    : ''
                }`}
              </div>
            </div>
          );
        },
      },
      {
        id: 'compilatio',
        header: 'Similitud Compilatio',
        accessorFn: (row) => row.compilatio?.y2026 ?? 0,
        cell: ({ row }) => {
          const m = row.original;
          return (
            <div className="sm:text-right tabular-nums">
              <div className="font-semibold text-fg">{m.compilatio.y2026}</div>
              <div className="text-[11px] text-fg-muted">
                {m.compilatio.total > 0
                  ? `${m.compilatio.approvedLe20} ≤20%`
                  : '—'}
              </div>
            </div>
          );
        },
      },
      {
        id: 'traducciones',
        header: 'Traducciones (Dir / Fac)',
        accessorFn: (row) => getMemberTranslations2026(row),
        cell: ({ row }) => {
          const m = row.original;
          return (
            <div className="sm:text-right tabular-nums">
              <div className="font-medium text-fg">
                {`${m.translationsDirect.total} hist. `}
                <span className="text-info font-semibold">
                  {`(${m.translationsDirect.y2026} dir.)`}
                </span>
              </div>
              {m.assignedFaculty ? (
                <div className="text-[11px] text-fg-muted">
                  {`Fac: ${m.translationsFaculty.y2025} → `}
                  <strong className="font-semibold text-fg">
                    {m.translationsFaculty.y2026}
                  </strong>
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'pagos_apc',
        header: 'Pagos APC (25→26)',
        accessorFn: (row) => row.apc?.y2026 ?? 0,
        cell: ({ row }) => {
          const m = row.original;
          if ((m.apc?.total ?? 0) <= 0) {
            return <span className="font-mono text-xs text-fg-subtle">—</span>;
          }
          return (
            <div className="sm:text-right tabular-nums">
              <div className="font-semibold text-fg">
                {`${m.apc.y2025} → `}
                <span className="text-primary">{m.apc.y2026}</span>
              </div>
              <div className="text-[11px] text-fg-muted">
                {`${m.apc.total} hist. (${copShort(m.apc.copTotal)})`}
              </div>
            </div>
          );
        },
      },
      {
        id: 'cumplimiento_sla',
        header: 'Cumplimiento SLA',
        accessorFn: (row) => row.sla?.compliancePct ?? -1,
        cell: ({ row }) => {
          const sla = row.original.sla;
          if (!sla || sla.compliancePct == null) {
            return <span className="font-mono text-xs text-fg-subtle">—</span>;
          }
          const pct = sla.compliancePct;
          return (
            <div className="sm:text-right tabular-nums space-y-0.5">
              <Badge
                tone={pct >= 90 ? 'success' : pct >= 75 ? 'warning' : 'danger'}
                size="sm"
                className="tabular-nums"
              >
                {`${pct}% SLA`}
              </Badge>
              <div className="text-[11px] text-fg-muted">
                {`Prom: ${sla.avgDays ?? '—'} d (${sla.evaluatedCount} casos)`}
              </div>
            </div>
          );
        },
      },
      {
        id: 'evaluacion_rol',
        header: 'Evaluación Ponderada Rol',
        accessorFn: (row) => row.weightedEvaluation?.weightedScore ?? -1,
        cell: ({ row }) => {
          const we = row.original.weightedEvaluation;
          if (!we) {
            return <span className="font-mono text-xs text-fg-subtle">—</span>;
          }
          const score = we.weightedScore;
          return (
            <div className="sm:text-right tabular-nums space-y-0.5">
              <Badge
                tone={
                  score >= 95 ? 'success' : score >= 75 ? 'info' : 'warning'
                }
                size="sm"
                className="tabular-nums"
              >
                {`${score} pts`}
              </Badge>
              <div className="text-[11px] text-fg-muted">{we.tierLabel}</div>
            </div>
          );
        },
      },
      {
        id: 'indice_media',
        header: 'Índice vs. Media',
        accessorFn: (row) =>
          row.benchmark.isOperationalCohort
            ? row.benchmark.performanceIndex
            : -1,
        cell: ({ row }) => {
          const m = row.original;
          if (!m.benchmark.isOperationalCohort) {
            return (
              <span className="text-xs text-fg-muted">
                {m.groupKind === 'editor_jefe_revista'
                  ? 'Editor(a) en Jefe'
                  : 'Rol Directivo / Coord.'}
              </span>
            );
          }
          const idx = m.benchmark.performanceIndex;
          return (
            <div className="sm:text-right tabular-nums space-y-0.5">
              <Badge
                tone={idx >= 110 ? 'success' : idx >= 85 ? 'info' : 'warning'}
                size="sm"
                className="tabular-nums"
              >
                {`${idx} pts (${formatSignedPct(m.benchmark.diffVsGroupMeanPct)})`}
              </Badge>
              <div className="text-[11px] text-fg-muted">
                {`${m.workload.operational2026} vs media ${groupMean}`}
              </div>
            </div>
          );
        },
      },
      {
        id: 'variacion_yoy',
        header: '2026 vs. 2025',
        accessorFn: (row) => row.workload.comparableYoyPct ?? -9999,
        cell: ({ row }) => {
          const m = row.original;
          if (
            m.workload.comparable2025 <= 0 &&
            m.workload.comparable2026 <= 0
          ) {
            return (
              <span className="text-xs text-fg-muted">Base 2026 activa</span>
            );
          }
          return (
            <div className="sm:text-right tabular-nums space-y-0.5">
              <DeltaBadge pct={m.workload.comparableYoyPct} />
              <div className="text-[11px] text-fg-muted">
                {`${m.workload.comparable2025} → ${m.workload.comparable2026}`}
              </div>
            </div>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Acción',
        enableSorting: false,
        cell: ({ row }) => {
          const m = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedMember(m)}
              >
                Ficha 360°
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link
                  href={`/mi-panel?viewType=team&id=${encodeURIComponent(m.id)}`}
                  className="inline-flex items-center gap-1"
                >
                  <span>Panel</span>
                  <ExternalLink className="size-3" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          );
        },
      },
    ];
  }, [data]);

  const facultyColumns = useMemo<ColumnDef<Faculty360>[]>(
    () => [
      {
        id: 'facultad',
        header: 'Facultad / Departamento Oficial',
        accessorFn: (row) => row.facultyName,
        cell: ({ row }) => (
          <span className="font-semibold text-fg">
            {row.original.facultyName}
          </span>
        ),
      },
      {
        id: 'gestor',
        header: 'Gestor(a) Publicaciones',
        accessorFn: (row) => row.assignedProfessionalName,
        cell: ({ row }) => (
          <div className="min-w-0 sm:text-left">
            <div className="font-medium text-fg">
              {row.original.assignedProfessionalName}
            </div>
            <div className="text-xs text-fg-muted">
              {row.original.assignedProfessionalEmail}
            </div>
          </div>
        ),
      },
      {
        id: 'docentes',
        header: 'Docentes',
        accessorFn: (row) => row.docentesCount,
        cell: ({ row }) => (
          <div className="sm:text-right tabular-nums">
            <div className="font-semibold text-fg">
              {row.original.docentesCount}
            </div>
            <div className="text-[11px] text-fg-muted">
              {`${row.original.docentesWithInvestment} financiados`}
            </div>
          </div>
        ),
      },
      {
        id: 'inversion_cop',
        header: 'Inversión Total',
        accessorFn: (row) => row.totalInvestmentCOP,
        cell: ({ row }) => (
          <span className="font-semibold text-primary tabular-nums">
            {copShort(row.original.totalInvestmentCOP)}
          </span>
        ),
      },
      {
        id: 'vs_media_facultad',
        header: 'Vs. Media Fac.',
        accessorFn: (row) => row.vsFacultyMeanInvestmentPct,
        cell: ({ row }) => (
          <DeltaBadge pct={row.original.vsFacultyMeanInvestmentPct} />
        ),
      },
      {
        id: 'apc_evolucion',
        header: 'APC (2025→2026)',
        accessorFn: (row) => row.apc.y2026,
        cell: ({ row }) => (
          <div className="sm:text-right tabular-nums space-y-0.5">
            <div className="font-semibold text-fg">
              {`${row.original.apc.y2025} → ${row.original.apc.y2026}`}
            </div>
            <DeltaBadge pct={row.original.apc.yoyPct} />
          </div>
        ),
      },
      {
        id: 'en_scopus',
        header: 'En Scopus',
        accessorFn: (row) => row.apc.scopusPct,
        cell: ({ row }) => (
          <div className="sm:text-right tabular-nums">
            <div className="font-semibold text-fg">
              {`${row.original.apc.scopusPct}%`}
            </div>
            <div className="text-[11px] text-fg-muted">
              {`${row.original.apc.citations} citas`}
            </div>
          </div>
        ),
      },
      {
        id: 'traducciones_fac',
        header: 'Traducciones (25→26)',
        accessorFn: (row) => row.translations.y2026,
        cell: ({ row }) => (
          <div className="sm:text-right tabular-nums">
            <div className="font-semibold text-fg">
              {`${row.original.translations.y2025} → ${row.original.translations.y2026}`}
            </div>
            <div className="text-[11px] text-fg-muted">
              {`${row.original.translations.total} hist.`}
            </div>
          </div>
        ),
      },
      {
        id: 'mentorias_compilatio',
        header: 'Mentorías / Compilatio',
        accessorFn: (row) => row.mentoringCount + row.compilatioCount,
        cell: ({ row }) => (
          <span className="text-xs text-fg tabular-nums">
            <strong className="font-semibold">
              {row.original.mentoringCount}
            </strong>
            {' ment. · '}
            <strong className="font-semibold">
              {row.original.compilatioCount}
            </strong>
            {' sim.'}
          </span>
        ),
      },
      {
        id: 'panel_decanatura',
        header: 'Panel Decanatura',
        enableSorting: false,
        cell: ({ row }) => (
          <div
            data-stack-full="true"
            className="w-full flex flex-wrap items-center justify-end"
          >
            <Button asChild variant="secondary" size="sm">
              <Link
                href={`/mi-panel?viewType=faculty&id=${encodeURIComponent(row.original.id)}`}
                className="inline-flex items-center gap-1.5"
              >
                <span>Ver Panel Facultad</span>
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  const facultyCredColumns = useMemo<ColumnDef<Faculty360>[]>(
    () => [
      {
        id: 'unidad_academica',
        header: 'Unidad Académica Oficial',
        accessorFn: (row) => row.facultyName,
        cell: ({ row }) => (
          <span className="font-semibold text-fg">
            {row.original.facultyName}
          </span>
        ),
      },
      {
        id: 'usuario_corto',
        header: 'Usuario Corto',
        accessorFn: (row) => row.username ?? '',
        cell: ({ row }) => (
          <code className="font-mono text-xs bg-surface-muted px-2 py-0.5 rounded-sm text-fg">
            {row.original.username || '—'}
          </code>
        ),
      },
      {
        id: 'codigo_inicial',
        header: 'Código Inicial',
        accessorFn: (row) => row.accessCode ?? '',
        cell: ({ row }) => (
          <code className="font-mono text-xs bg-surface-muted px-2 py-0.5 rounded-sm text-fg tabular-nums">
            {row.original.accessCode || '—'}
          </code>
        ),
      },
      {
        id: 'correo_cuenta',
        header: 'Correo de Cuenta',
        accessorFn: (row) => row.email ?? '',
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted">
            {row.original.email || '—'}
          </span>
        ),
      },
      {
        id: 'vista_previa',
        header: 'Vista Previa',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="w-full flex justify-end">
            <Button asChild variant="outline" size="sm">
              <Link
                href={`/mi-panel?viewType=faculty&id=${encodeURIComponent(row.original.id)}`}
                className="inline-flex items-center gap-1"
              >
                <span>Ver Panel</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  const memberCredColumns = useMemo<ColumnDef<TeamMember360>[]>(
    () => [
      {
        id: 'integrante',
        header: 'Integrante',
        accessorFn: (row) => row.canonicalName,
        cell: ({ row }) => (
          <div className="min-w-0 sm:text-left">
            <div className="font-semibold text-fg">
              {row.original.canonicalName}
            </div>
            <div className="text-xs text-fg-muted">
              {row.original.positionTitle}
            </div>
          </div>
        ),
      },
      {
        id: 'usuario_corto',
        header: 'Usuario Corto',
        accessorFn: (row) => row.username ?? '',
        cell: ({ row }) => (
          <code className="font-mono text-xs bg-surface-muted px-2 py-0.5 rounded-sm text-fg">
            {row.original.username || '—'}
          </code>
        ),
      },
      {
        id: 'cedula_acceso',
        header: 'Cédula (Usuario / Clave)',
        accessorFn: (row) => row.cedula ?? '',
        cell: ({ row }) =>
          row.original.cedula ? (
            <code className="font-mono text-xs bg-primary-soft text-primary font-semibold px-2 py-0.5 rounded-sm tabular-nums">
              {row.original.cedula}
            </code>
          ) : (
            <Badge tone="neutral" size="sm">
              Sin cédula asignada
            </Badge>
          ),
      },
      {
        id: 'correo_institucional',
        header: 'Correo Institucional',
        accessorFn: (row) => row.email,
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted">{row.original.email}</span>
        ),
      },
      {
        id: 'acciones_credencial',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => {
          const m = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<KeyRound aria-hidden="true" />}
                onClick={() => openCedulaDialog(m)}
              >
                {m.cedula ? 'Editar Cédula' : 'Asignar Cédula'}
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link
                  href={`/mi-panel?viewType=team&id=${encodeURIComponent(m.id)}`}
                  className="inline-flex items-center gap-1"
                >
                  <span>Panel</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          );
        },
      },
    ],
    [openCedulaDialog],
  );

  const docenteCredColumns = useMemo<ColumnDef<DocenteCompact360>[]>(
    () => [
      {
        id: 'docente',
        header: 'Docente Investigador',
        accessorFn: (row) => row.name,
        cell: ({ row }) => (
          <span className="font-semibold text-fg">{row.original.name}</span>
        ),
      },
      {
        id: 'cedula_docente',
        header: 'Usuario y Clave Inicial (Cédula)',
        accessorFn: (row) => row.docId ?? '',
        cell: ({ row }) =>
          row.original.docId ? (
            <code className="font-mono text-xs bg-surface-muted px-2 py-0.5 rounded-sm text-fg tabular-nums">
              {row.original.docId}
            </code>
          ) : (
            <span className="text-xs text-fg-subtle">Sin cédula</span>
          ),
      },
      {
        id: 'facultad_docente',
        header: 'Facultad Oficial',
        accessorFn: (row) => row.faculty ?? '',
        cell: ({ row }) => (
          <span className="text-xs text-fg">
            {row.original.faculty || '—'}
          </span>
        ),
      },
      {
        id: 'inversion_acumulada',
        header: 'Inversión Acumulada',
        accessorFn: (row) => row.totalInvestmentCOP || 0,
        cell: ({ row }) => (
          <span className="font-semibold text-primary tabular-nums">
            {copShort(row.original.totalInvestmentCOP || 0)}
          </span>
        ),
      },
      {
        id: 'vista_docente',
        header: 'Vista Previa',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="w-full flex justify-end">
            <Button asChild variant="outline" size="sm">
              <Link
                href={`/mi-panel?viewType=docente&id=${encodeURIComponent(
                  row.original.docId || row.original.id,
                )}`}
                className="inline-flex items-center gap-1"
              >
                <span>Ver Panel Docente</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  const memberSearchFn = useCallback((m: TeamMember360, q: string) => {
    const haystack = `${m.canonicalName} ${m.positionTitle} ${m.assignedFaculty || ''} ${m.journalInfo?.name || ''}`.toLowerCase();
    return haystack.includes(q);
  }, []);

  const facultySearchFn = useCallback((f: Faculty360, q: string) => {
    const haystack = `${f.facultyName} ${f.assignedProfessionalName} ${f.assignedProfessionalEmail}`.toLowerCase();
    return haystack.includes(q);
  }, []);

  const facultyCredSearchFn = useCallback((f: Faculty360, q: string) => {
    const haystack = `${f.facultyName} ${f.username || ''} ${f.email || ''}`.toLowerCase();
    return haystack.includes(q);
  }, []);

  const memberCredSearchFn = useCallback((m: TeamMember360, q: string) => {
    const haystack = `${m.canonicalName} ${m.username || ''} ${m.cedula || ''} ${m.email}`.toLowerCase();
    return haystack.includes(q);
  }, []);

  const docenteCredSearchFn = useCallback((d: DocenteCompact360, q: string) => {
    const haystack = `${d.name} ${d.docId || ''} ${d.faculty || ''}`.toLowerCase();
    return haystack.includes(q);
  }, []);

  const selectedMemberKpis = useMemo<MetrikKpiItem[]>(() => {
    if (!selectedMember || !data) return [];
    const gm = data.groupMeans;

    return [
      {
        id: 'sheet-index',
        label: 'Índice vs. Media Equipo',
        value: selectedMember.benchmark.isOperationalCohort
          ? `${selectedMember.benchmark.performanceIndex} pts`
          : 'Supervisión',
        hint: `Carga ${data.currentYear}: ${selectedMember.workload.operational2026} (Media: ${gm.operationalWorkload2026})`,
        icon: <Award aria-hidden="true" />,
      },
      {
        id: 'sheet-mentoring',
        label: `Mentorías ${data.currentYear}`,
        value: selectedMember.mentoring.y2026,
        hint: `${selectedMember.mentoring.completed} completadas · Media: ${gm.mentoring2026}`,
        icon: <Handshake aria-hidden="true" />,
      },
      {
        id: 'sheet-compilatio',
        label: 'Similitud Compilatio',
        value: selectedMember.compilatio.y2026,
        hint: `${selectedMember.compilatio.approvedLe20} aprobadas ≤20% · Media: ${gm.compilatio2026}`,
        icon: <FileSearch aria-hidden="true" />,
      },
      {
        id: 'sheet-yoy',
        label: `Evolución ${data.prevYear} → ${data.currentYear}`,
        value: `${selectedMember.workload.comparable2025} → ${selectedMember.workload.comparable2026}`,
        badge:
          selectedMember.workload.comparableYoyPct != null
            ? {
                text: formatSignedPct(selectedMember.workload.comparableYoyPct),
                tone:
                  selectedMember.workload.comparableYoyPct > 0
                    ? 'success'
                    : selectedMember.workload.comparableYoyPct < 0
                      ? 'warning'
                      : 'neutral',
              }
            : undefined,
        hint: 'Traducciones + APC + Expedientes',
        icon: <TrendingUp aria-hidden="true" />,
      },
    ];
  }, [selectedMember, data]);

  /* ─── Guardas de Acceso, Carga y Error ──────────────────────────────────── */

  if (!hasAccess('team')) {
    return (
      <MetrikPageShell>
        <Card className="rounded-xl">
          <CardContent className="py-12">
            <EmptyState
              icon={<Shield aria-hidden="true" />}
              title="Acceso restringido"
              description="No tienes permisos para consultar el rendimiento consolidado del equipo editorial."
            />
          </CardContent>
        </Card>
      </MetrikPageShell>
    );
  }

  if (loading && !data) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={6} rows={7} />
      </MetrikPageShell>
    );
  }

  if (!data) {
    return (
      <MetrikPageShell>
        <MetrikErrorState
          title="No se pudo cargar el tablero 360° del equipo"
          message={
            errorMessage ||
            'Ocurrió un inconveniente al consultar el servicio consolidado del equipo editorial.'
          }
          onRetry={() => void loadData(true)}
        />
      </MetrikPageShell>
    );
  }

  const gm = data.groupMeans;
  const activeFacultyLabel =
    facultyFilter === 'all'
      ? null
      : facultyFilter === TRANSVERSAL_FACULTY_KEY
        ? 'Gestión Transversal / Multifacultad'
        : facultyFilter;

  const activeFilterSummaryParts: string[] = [];
  if (cohortFilter !== 'todos') {
    activeFilterSummaryParts.push(`Cohorte: ${COHORT_LABELS[cohortFilter]}`);
  }
  if (activeFacultyLabel) {
    activeFilterSummaryParts.push(`Unidad: ${activeFacultyLabel}`);
  }
  if (metricFocus !== 'all') {
    activeFilterSummaryParts.push(
      `Indicador: ${METRIC_FOCUS_LABELS[metricFocus]}`,
    );
  }

  const memberShareSummary = selectedMember
    ? [
        `Ficha 360° — ${selectedMember.canonicalName} (${selectedMember.positionTitle})`,
        selectedMember.benchmark.isOperationalCohort
          ? `Índice Base 100: ${selectedMember.benchmark.performanceIndex} pts (${formatSignedPct(selectedMember.benchmark.diffVsGroupMeanPct)} vs. media)`
          : `Carga ${data.currentYear}: ${selectedMember.workload.operational2026} gestiones`,
        selectedMember.weightedEvaluation
          ? `Evaluación Ponderada Rol: ${selectedMember.weightedEvaluation.weightedScore} pts (${selectedMember.weightedEvaluation.tierLabel})`
          : null,
        `Mentorías ${data.currentYear}: ${selectedMember.mentoring.y2026} · Compilatio: ${selectedMember.compilatio.y2026} · APC: ${selectedMember.apc.y2026}`,
      ]
        .filter(Boolean)
        .join(' | ')
    : '';

  const selectedMemberPanelUrl =
    selectedMember && typeof window !== 'undefined'
      ? `${window.location.origin}/mi-panel?viewType=team&id=${encodeURIComponent(
          selectedMember.id,
        )}`
      : undefined;

  return (
    <MetrikPageShell>
      {/* ─── CABECERA EJECUTIVA METRI-K ────────────────────────────────────── */}
      <MetrikPageHeader
        eyebrow="EVALUACIÓN DE DESEMPEÑO Y SLA · DEPARTAMENTO DE PUBLICACIONES"
        badgeText={`${gm.operationalTeamSize} operativos · ${facultiesList.length} facultades`}
        badgeTone="primary"
        title="Equipo de Publicaciones — Rendimiento 360°"
        description={`Trazabilidad nominal ponderada Base 100 del equipo editorial, coeditores de revistas, Juan Fernando Piñerez y Sharon Benítez frente a la media grupal y al año anterior (${data.currentYear} vs. ${data.prevYear}). Dirección General: Jorge Armando Navarro Beltrán.`}
        actions={
          <>
            <MetrikShareViewButton
              title="Equipo de Publicaciones — Rendimiento 360°"
              summaryText={`Corte analítico 360° del Equipo Editorial Unisimón (${data.currentYear} vs. ${data.prevYear}) · Media operativa: ${gm.operationalWorkload2026} gestiones.`}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={refreshing}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void handleRefresh()}
            >
              Actualizar
            </Button>
            <Button asChild variant="secondary" size="sm">
              <Link
                href="/mi-panel"
                className="inline-flex items-center gap-1.5"
              >
                <Eye className="size-4" aria-hidden="true" />
                <span>Simulador 360°</span>
              </Link>
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={exportingExcel}
              leftIcon={<Download aria-hidden="true" />}
              onClick={() => void handleExportExcel()}
            >
              Exportar Evaluación Excel
            </Button>
          </>
        }
      />

      {errorMessage ? (
        <Alert tone="warning">
          <AlertTitle>Mostrando último corte verificado en caché</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {/* ─── FRANJA INTERACTIVA DE 6 KPIs DEL EQUIPO ───────────────────────── */}
      <MetrikKpiStrip items={kpiItems} columns={6} />

      <MetrikActiveFilterBar
        visible={isFiltered}
        summary={`Filtro activo (${analytics.nMembers} integrantes): ${activeFilterSummaryParts.join(' · ')}`}
        onReset={handleResetFilters}
      />

      {/* ─── NAVEGACIÓN DE 5 PESTAÑAS CON SWIPE TÁCTIL EN MÓVIL ────────────── */}
      <Tabs
        value={resolvedTab}
        onValueChange={(val) => setActiveTab(val as ActiveTab)}
        className="w-full min-w-0 space-y-4 sm:space-y-6"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="rendimiento" className="gap-1.5">
            <TrendingUp className="size-4" aria-hidden="true" />
            <span>Rendimiento y SLA</span>
          </TabsTrigger>
          <TabsTrigger value="metas_sla" className="gap-1.5">
            <ClipboardList className="size-4" aria-hidden="true" />
            <span>Metas y Políticas SLA</span>
          </TabsTrigger>
          <TabsTrigger value="facultades" className="gap-1.5">
            <Building2 className="size-4" aria-hidden="true" />
            <span>{`Por Facultad (${facultiesList.length})`}</span>
          </TabsTrigger>
          <TabsTrigger value="organigrama" className="gap-1.5">
            <Users className="size-4" aria-hidden="true" />
            <span>Directorio y Revistas</span>
          </TabsTrigger>
          {isAdmin ? (
            <TabsTrigger value="credenciales" className="gap-1.5">
              <KeyRound className="size-4" aria-hidden="true" />
              <span>Credenciales Cédula</span>
            </TabsTrigger>
          ) : null}
        </MetrikScrollableTabsList>

        {/* ================================================================ */}
        {/* PESTAÑA 1: RENDIMIENTO, BENCHMARK BASE 100 Y MATRIZ MAESTRA      */}
        {/* ================================================================ */}
        <TabsContent value="rendimiento" className="space-y-4 sm:space-y-6">
          {/* Chips rápidos de cohorte + mezcla proporcional de servicios */}
          <Card className="w-full min-w-0 rounded-xl">
            <CardContent className="p-4 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Segmentación por cohorte funcional
                </span>
                <span className="text-xs text-fg-muted tabular-nums">
                  {`Mostrando ${analytics.nMembers} de ${activeMembers.length} integrantes activos`}
                </span>
              </div>

              <MetrikChipFilterBar
                items={cohortChips}
                value={cohortFilter}
                onChange={setCohortFilter}
                ariaLabel="Filtrar equipo por cohorte funcional"
              />

              <div className="pt-1 border-t border-border">
                <MetrikSegmentedBar
                  segments={serviceMixSegments}
                  ariaLabel={`Composición proporcional de servicios editoriales ${data.currentYear}`}
                />
              </div>
            </CardContent>
          </Card>

          {/* Tarjetas analíticas interactivas de Cross-Filtering */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <MetrikCrossFilterCard
              eyebrow="FILTRO CRUZADO POR COHORTE"
              title="Distribución de Carga por Cohorte Editorial"
              icon={<Users aria-hidden="true" />}
              rows={analytics.cohortRows}
              selectedId={cohortFilter}
              onSelect={(id) => {
                const next = id as CohortFilter;
                setCohortFilter((prev) => (prev === next ? 'todos' : next));
              }}
            />

            <MetrikCrossFilterCard
              eyebrow="FILTRO CRUZADO POR ADSCRIPCIÓN"
              title={`Carga Operativa ${data.currentYear} por Facultad Asignada`}
              icon={<Building2 aria-hidden="true" />}
              rows={analytics.facultyRows}
              selectedId={facultyFilter === 'all' ? null : facultyFilter}
              onSelect={(id) =>
                setFacultyFilter((prev) => (prev === id ? 'all' : id))
              }
            />
          </div>

          {/* 2 Gráficos Recharts Benchmark */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <MetrikSectionCard
              eyebrow="BENCHMARK INTERNO BASE 100"
              title={`Carga Operativa Integral ${data.currentYear} vs. Media Grupal`}
              description={`Suma de Mentorías + Revisiones Compilatio + Traducciones + APC Facultad + Planificador. Línea coral punteada = Media Grupal (${gm.operationalWorkload2026}).`}
            >
              <div className="h-72 sm:h-80 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart
                    data={operationalChartData}
                    layout="vertical"
                    margin={{ left: 4, right: 24, top: 28, bottom: 6 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={METRIK_CHART_COLORS.border}
                      horizontal={false}
                    />
                    <XAxis type="number" tick={METRIK_CHART_AXIS_TICK} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={112}
                      tick={METRIK_CHART_AXIS_TICK}
                    />
                    <RechartsTooltip
                      contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                      formatter={(value) => [
                        String(value ?? 0),
                        `Gestiones ${data.currentYear}`,
                      ]}
                    />
                    <ReferenceLine
                      x={gm.operationalWorkload2026}
                      stroke={METRIK_CHART_COLORS.coral}
                      strokeDasharray="4 4"
                      strokeWidth={2}
                      label={{
                        value: `Media (${gm.operationalWorkload2026})`,
                        position: 'top',
                        offset: 6,
                        fill: METRIK_CHART_COLORS.coral,
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    />
                    <Bar
                      dataKey="carga2026"
                      name={`Gestiones ${data.currentYear}`}
                      radius={[0, 6, 6, 0]}
                    >
                      {operationalChartData.map((entry, idx) => (
                        <Cell
                          key={`${entry.fullName}-${idx}`}
                          fill={
                            entry.carga2026 >= gm.operationalWorkload2026
                              ? METRIK_CHART_COLORS.teal
                              : METRIK_CHART_COLORS.blue
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </MetrikSectionCard>

            <MetrikSectionCard
              eyebrow="SERIE HISTÓRICA COMPARABLE"
              title={`Comparativo Interanual ${data.prevYear} vs. ${data.currentYear} por Gestor`}
              description="Evolución de servicios comparables con serie histórica verificada (Pagos APC + Traducciones ENAGO + Expedientes por Facultad asignada)."
            >
              <div className="h-64 sm:h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart
                    data={yoyChartData}
                    margin={{ left: 0, right: 12, top: 10, bottom: 6 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={METRIK_CHART_COLORS.border}
                      vertical={false}
                    />
                    <XAxis dataKey="name" tick={METRIK_CHART_AXIS_TICK} />
                    <YAxis
                      allowDecimals={false}
                      tick={METRIK_CHART_AXIS_TICK}
                    />
                    <RechartsTooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                    <Legend iconType="circle" />
                    <Bar
                      dataKey="y2025"
                      name={`Año ${data.prevYear}`}
                      fill={METRIK_CHART_COLORS.slate}
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="y2026"
                      name={`Año ${data.currentYear}`}
                      fill={METRIK_CHART_COLORS.teal}
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </MetrikSectionCard>
          </div>

          {/* Matriz Maestra Operativa */}
          <MetrikSectionCard
            eyebrow="TRAZABILIDAD INDIVIDUAL 360°"
            title="Matriz Maestra de Rendimiento Individual, Coeditores, Juan Fernando y Sharon"
            description="Selecciona el nombre de cualquier integrante o el botón Ficha 360° para inspeccionar su expediente ponderado por rol y comparativo frente a la media del equipo."
          >
            <MetrikDataTable
              stackOnMobile
              columns={memberColumns}
              data={analytics.filteredMembers}
              resetKey={`${cohortFilter}::${facultyFilter}::${metricFocus}`}
              searchFn={memberSearchFn}
              searchPlaceholder="Buscar persona, cargo, revista o facultad..."
              searchAriaLabel="Buscar integrante en la matriz de rendimiento"
              onClearFilters={isFiltered ? handleResetFilters : undefined}
              emptyTitle="Sin integrantes para los filtros seleccionados"
              emptyDescription="Prueba restableciendo los filtros de cohorte, facultad o indicador."
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* ================================================================ */}
        {/* PESTAÑA 2: METAS ANUALES, POLÍTICAS SLA Y LÍNEA BASE 2025        */}
        {/* ================================================================ */}
        <TabsContent value="metas_sla" className="space-y-4 sm:space-y-6">
          <TeamSlaAndGoalsTab
            data={data}
            isAdmin={isAdmin}
            onSaved={async (msg) => {
              invalidateInstantClientCache('team-360');
              toast.success(msg);
              await loadData(true);
            }}
          />
        </TabsContent>

        {/* ================================================================ */}
        {/* PESTAÑA 3: COMPARATIVO DE LAS 6 FACULTADES OFICIALES             */}
        {/* ================================================================ */}
        <TabsContent value="facultades" className="space-y-4 sm:space-y-6">
          <MetrikSectionCard
            eyebrow="DESEMPEÑO POR UNIDAD ACADÉMICA"
            title="Rendimiento Consolidado de las 6 Unidades Académicas Oficiales y Gestor Asignado"
            description={`Comparativo de inversión acumulada, indexación Scopus, servicios ${data.currentYear} vs. ${data.prevYear} y desviación frente al promedio de las 6 facultades.`}
            contentClassName="space-y-4"
          >
            {facultySegments.length > 0 ? (
              <div className="rounded-lg border border-border bg-bg/60 px-3.5 py-3">
                <MetrikSegmentedBar
                  segments={facultySegments}
                  ariaLabel="Participación en la inversión acumulada por unidad académica"
                />
              </div>
            ) : null}

            <MetrikDataTable
              stackOnMobile
              columns={facultyColumns}
              data={facultiesList}
              searchFn={facultySearchFn}
              searchPlaceholder="Buscar facultad o gestor asignado..."
              searchAriaLabel="Buscar unidad académica oficial"
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* ================================================================ */}
        {/* PESTAÑA 4: DIRECTORIO ORGÁNICO Y REVISTAS CIENTÍFICAS            */}
        {/* ================================================================ */}
        <TabsContent value="organigrama" className="space-y-4 sm:space-y-6">
          {[
            {
              eyebrow: 'DIRECCIÓN Y COORDINACIÓN',
              title: 'Jefatura, Coordinación de Proyectos y Firmas',
              kind: 'liderazgo_publicaciones',
            },
            {
              eyebrow: 'NÚCLEO OPERATIVO',
              title:
                'Equipo Operativo: Coeditores de Revistas, Gestores por Facultad, Juan Fernando y Sharon',
              kind: 'equipo_operativo',
            },
            {
              eyebrow: 'DIRECCIÓN CIENTÍFICA DE REVISTAS',
              title:
                'Editores en Jefe de las 5 Revistas Científicas Institucionales',
              kind: 'editor_jefe_revista',
            },
            {
              eyebrow: 'GOBIERNO INSTITUCIONAL',
              title: 'Vicerrectoría y Dirección de Investigación',
              kind: 'directivo_institucional',
            },
          ].map((sec) => {
            const list = activeMembers.filter((m) => m.groupKind === sec.kind);
            if (list.length === 0) return null;

            return (
              <MetrikSectionCard
                key={sec.kind}
                eyebrow={sec.eyebrow}
                title={`${sec.title} (${list.length})`}
              >
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 min-w-0">
                  {list.map((m) => (
                    <Card
                      key={m.id}
                      className="w-full min-w-0 rounded-xl border border-border bg-bg/40 flex flex-col justify-between"
                    >
                      <CardHeader className="px-4 pt-4 pb-3 space-y-2.5">
                        <div className="flex items-start gap-3 min-w-0">
                          <Avatar size="md" className="shrink-0 border border-border">
                            {m.avatarUrl ? (
                              <AvatarImage
                                src={m.avatarUrl}
                                alt={m.canonicalName}
                              />
                            ) : null}
                            <AvatarFallback className="bg-primary-soft text-primary font-semibold text-xs">
                              {getInitials(m.canonicalName)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 space-y-0.5">
                            <CardTitle className="font-display text-sm font-semibold text-fg leading-snug">
                              {m.canonicalName}
                            </CardTitle>
                            <div className="text-xs text-fg-muted">
                              {m.positionTitle}
                            </div>
                            <div className="font-mono text-[11px] text-fg-subtle break-all">
                              {m.email}
                            </div>
                          </div>
                        </div>

                        {(m.journalInfo || m.assignedFaculty) ? (
                          <div className="flex flex-wrap gap-1.5">
                            {m.journalInfo ? (
                              <Badge tone="primary" size="sm" className="gap-1">
                                <BookOpen
                                  className="size-3 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate">
                                  {m.journalInfo.name}
                                </span>
                              </Badge>
                            ) : null}
                            {m.assignedFaculty ? (
                              <Badge tone="info" size="sm" className="gap-1">
                                <Building2
                                  className="size-3 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate">
                                  {m.assignedFaculty}
                                </span>
                              </Badge>
                            ) : null}
                          </div>
                        ) : null}
                      </CardHeader>

                      <CardFooter className="px-4 py-3 border-t border-border flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-fg-muted tabular-nums">
                          <strong className="font-semibold text-fg">
                            {m.mentoring.y2026}
                          </strong>
                          {' ment. · '}
                          <strong className="font-semibold text-fg">
                            {m.compilatio.y2026}
                          </strong>
                          {' sim. · '}
                          <strong className="font-semibold text-fg">
                            {m.translationsDirect.total}
                          </strong>
                          {' trad.'}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedMember(m)}
                          >
                            Ficha
                          </Button>
                          <Button asChild variant="outline" size="sm">
                            <Link
                              href={`/mi-panel?viewType=team&id=${encodeURIComponent(m.id)}`}
                              className="inline-flex items-center gap-1"
                            >
                              <span>Abrir Panel</span>
                              <ArrowRight
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            </Link>
                          </Button>
                        </div>
                      </CardFooter>
                    </Card>
                  ))}
                </div>
              </MetrikSectionCard>
            );
          })}
        </TabsContent>

        {/* ================================================================ */}
        {/* PESTAÑA 5: CREDENCIALES Y ACCESOS POR CÉDULA (SOLO ADMIN)        */}
        {/* ================================================================ */}
        {isAdmin ? (
          <TabsContent value="credenciales" className="space-y-4 sm:space-y-6">
            <Alert tone="info" icon={<KeyRound aria-hidden="true" />}>
              <AlertTitle>
                Esquema Unificado de Acceso por Cédula y Usuario Institucional
              </AlertTitle>
              <AlertDescription>
                <ul className="mt-1.5 list-disc pl-4 space-y-1 text-xs sm:text-sm">
                  <li>
                    <strong>Docentes Investigadores Unisimón:</strong> ingresan en{' '}
                    <code className="font-mono text-xs">/login</code> digitando
                    su <strong>Cédula</strong> como usuario y su misma{' '}
                    <strong>Cédula</strong> como contraseña inicial.
                  </li>
                  <li>
                    <strong>Equipo de Publicaciones y Editores:</strong> pueden
                    autenticarse con su <strong>Correo</strong>, su{' '}
                    <strong>Usuario corto</strong> (ej.{' '}
                    <code className="font-mono text-xs">juan.pinerez</code>,{' '}
                    <code className="font-mono text-xs">sharon.benitez</code>) o
                    su <strong>Cédula</strong>.
                  </li>
                  <li>
                    <strong>6 Facultades y Departamento:</strong> disponen de
                    usuario corto institucional y código inicial{' '}
                    <code className="font-mono text-xs">340201</code>–
                    <code className="font-mono text-xs">340206</code>.
                  </li>
                </ul>
              </AlertDescription>
            </Alert>

            <MetrikSectionCard
              eyebrow="CUENTAS DE DECANATURA"
              title="1. Credenciales de las 6 Facultades y Departamento Oficiales"
              description="Accesos institucionales habilitados para consulta ejecutiva por decanatura."
            >
              <MetrikDataTable
                stackOnMobile
                columns={facultyCredColumns}
                data={facultiesList}
                searchFn={facultyCredSearchFn}
                searchPlaceholder="Buscar facultad, usuario corto o correo..."
                searchAriaLabel="Buscar credenciales de facultad"
              />
            </MetrikSectionCard>

            <MetrikSectionCard
              eyebrow="CUENTAS DEL EQUIPO EDITORIAL"
              title="2. Credenciales del Equipo de Publicaciones y Editores (Asignación de Cédula)"
              description="Administra el número de documento habilitado como credencial unificada de acceso para integrantes del equipo y editores."
            >
              <MetrikDataTable
                stackOnMobile
                columns={memberCredColumns}
                data={activeMembers}
                searchFn={memberCredSearchFn}
                searchPlaceholder="Buscar integrante, usuario corto, cédula o correo..."
                searchAriaLabel="Buscar credenciales del equipo editorial"
              />
            </MetrikSectionCard>

            <MetrikSectionCard
              eyebrow="DIRECTORIO DE INVESTIGADORES"
              title={`3. Buscador de Credenciales de Docentes Investigadores (${docentesSorted.length} habilitados por Cédula)`}
              description="Usuario = Cédula · Contraseña inicial = Cédula. Selecciona Ver Panel Docente para auditar la vista individual de cada investigador."
            >
              <MetrikDataTable
                stackOnMobile
                pageSize={15}
                columns={docenteCredColumns}
                data={docentesSorted}
                searchFn={docenteCredSearchFn}
                searchPlaceholder="Buscar docente por nombre, cédula o facultad..."
                searchAriaLabel="Buscar credenciales de docente investigador"
              />
            </MetrikSectionCard>
          </TabsContent>
        ) : null}
      </Tabs>

      {/* ─── DIÁLOGO LIMPIO PARA EDICIÓN DE CÉDULA DEL EQUIPO (ADMIN) ──────── */}
      <Dialog
        open={Boolean(editingCredMember)}
        onOpenChange={(open) => {
          if (!open) setEditingCredMember(null);
        }}
      >
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingCredMember?.cedula
                ? 'Actualizar Cédula de Acceso'
                : 'Asignar Cédula de Acceso'}
            </DialogTitle>
            <DialogDescription>
              {editingCredMember
                ? `${editingCredMember.canonicalName} · ${editingCredMember.email}`
                : 'Configuración de credencial institucional por cédula.'}
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveMemberCedula();
            }}
            className="space-y-4 py-1"
          >
            <div className="space-y-1.5">
              <Label htmlFor="member-cedula-input" required>
                Número de Cédula (solo dígitos)
              </Label>
              <Input
                id="member-cedula-input"
                type="text"
                inputMode="numeric"
                value={cedulaDraft}
                onChange={(e) => setCedulaDraft(e.target.value)}
                placeholder="Ej. 1140850123"
                className="tabular-nums font-mono"
              />
            </div>

            <div className="flex items-start gap-2.5 rounded-lg border border-border bg-bg/60 p-3">
              <Checkbox
                id="member-cedula-pwd-check"
                checked={applyPwdDraft}
                onCheckedChange={(checked) =>
                  setApplyPwdDraft(checked === true)
                }
                className="mt-0.5"
              />
              <Label
                htmlFor="member-cedula-pwd-check"
                className="text-xs leading-relaxed font-normal text-fg cursor-pointer"
              >
                Establecer esta cédula también como contraseña de acceso en el
                esquema unificado institucional.
              </Label>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditingCredMember(null)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={savingCred}
                leftIcon={<Save aria-hidden="true" />}
              >
                Guardar Credencial
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ─── SHEET RESPONSIVE: FICHA INDIVIDUAL 360° DEL INTEGRANTE ────────── */}
      <MetrikResponsiveSheet
        open={Boolean(selectedMember)}
        onOpenChange={(open) => {
          if (!open) setSelectedMember(null);
        }}
        eyebrow="EXPEDIENTE DE RENDIMIENTO INDIVIDUAL 360°"
        title={selectedMember?.canonicalName ?? 'Ficha Individual'}
        description={
          selectedMember
            ? `${selectedMember.positionTitle} · ${selectedMember.email}`
            : undefined
        }
        desktopClassName="sm:max-w-3xl"
        footer={
          selectedMember ? (
            <div className="w-full flex flex-wrap items-center justify-end gap-2">
              <MetrikNativeShareButton
                title={`Ficha 360° — ${selectedMember.canonicalName}`}
                text={memberShareSummary}
                url={selectedMemberPanelUrl}
                label="Compartir ficha"
              />
              <Button asChild variant="primary" size="sm">
                <Link
                  href={`/mi-panel?viewType=team&id=${encodeURIComponent(selectedMember.id)}`}
                  className="inline-flex items-center gap-1.5"
                >
                  <span>Abrir en Mi Panel 360°</span>
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedMember ? (
          <div className="space-y-4">
            {/* Identificación y adscripción */}
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-bg/60 p-3.5">
              <Avatar size="lg" className="shrink-0 border border-border">
                {selectedMember.avatarUrl ? (
                  <AvatarImage
                    src={selectedMember.avatarUrl}
                    alt={selectedMember.canonicalName}
                  />
                ) : null}
                <AvatarFallback className="bg-primary-soft text-primary font-bold text-sm">
                  {getInitials(selectedMember.canonicalName)}
                </AvatarFallback>
              </Avatar>

              <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                <Badge
                  tone={
                    selectedMember.adheredToPublications ? 'success' : 'info'
                  }
                  size="sm"
                  className="gap-1"
                >
                  <Check className="size-3" aria-hidden="true" />
                  <span>
                    {selectedMember.adheredToPublications
                      ? 'Adscrito(a) al Dpto. de Publicaciones'
                      : `Unidad Aliada: ${selectedMember.administrativeUnit || 'Externa'}`}
                  </span>
                </Badge>

                {selectedMember.assignedFaculty ? (
                  <Badge tone="primary" size="sm" className="gap-1">
                    <Building2 className="size-3" aria-hidden="true" />
                    <span>{selectedMember.assignedFaculty}</span>
                  </Badge>
                ) : null}

                {selectedMember.phone ? (
                  <Badge
                    tone="neutral"
                    size="sm"
                    className="gap-1 tabular-nums"
                  >
                    <Phone className="size-3" aria-hidden="true" />
                    <span>
                      {selectedMember.phone}
                      {selectedMember.officeExtension
                        ? ` · Ext. ${selectedMember.officeExtension}`
                        : ''}
                    </span>
                  </Badge>
                ) : null}
              </div>
            </div>

            {/* KPIs comparativos del integrante */}
            <MetrikKpiStrip items={selectedMemberKpis} columns={4} />

            {/* Revista científica a cargo */}
            {selectedMember.journalInfo ? (
              <Card className="rounded-xl border border-primary/30 bg-primary-soft/25">
                <CardContent className="p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-primary">
                    <BookOpen className="size-3.5" aria-hidden="true" />
                    <span>
                      {`Revista Científica a Cargo (${selectedMember.journalInfo.role || 'Gestión Editorial'})`}
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                    <strong className="font-display text-sm sm:text-base font-semibold text-fg">
                      {selectedMember.journalInfo.name}
                    </strong>
                    <span className="text-xs text-fg-muted tabular-nums">
                      {`Scopus: ${selectedMember.journalInfo.scopusQuartile || '—'} · Publindex: ${selectedMember.journalInfo.publindexCategory || '—'} · h=${selectedMember.journalInfo.hIndex ?? 0} · OJS: ${selectedMember.journalInfo.totalOjsArticles ?? 0} (${selectedMember.journalInfo.articles2026 ?? 0} en ${data.currentYear})`}
                    </span>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {/* Evaluación ponderada según perfil de rol */}
            {selectedMember.weightedEvaluation ? (
              <Card className="rounded-xl border border-border bg-surface">
                <CardHeader className="px-4 pt-4 pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-info">
                    <Target className="size-3.5" aria-hidden="true" />
                    <span>
                      {`Evaluación Ponderada (${selectedMember.weightedEvaluation.profileName})`}
                    </span>
                  </div>
                  <Badge
                    tone="success"
                    size="sm"
                    className="tabular-nums shrink-0"
                  >
                    {`Puntaje Ponderado: ${selectedMember.weightedEvaluation.weightedScore} pts · ${selectedMember.weightedEvaluation.tierLabel}`}
                  </Badge>
                </CardHeader>
                <CardContent className="px-4 pb-4">
                  <Table stackable>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Indicador del Rol</TableHead>
                        <TableHead className="sm:text-right">Peso</TableHead>
                        <TableHead className="sm:text-right">
                          Ejecutado / Meta
                        </TableHead>
                        <TableHead className="sm:text-right">Avance</TableHead>
                        <TableHead className="sm:text-right">Puntos</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedMember.weightedEvaluation.kpiBreakdown.map(
                        (k) => (
                          <TableRow key={k.key}>
                            <TableCell
                              label="Indicador del Rol"
                              data-stack-full="true"
                              className="font-medium text-fg"
                            >
                              <span className="inline-flex items-center">
                                <span>{k.label}</span>
                                <KpiHelpTooltip
                                  title={k.label}
                                  sourceText={
                                    k.helpSource ||
                                    `Registros ${data.currentYear}: ${k.actual} ${k.unit}.`
                                  }
                                  targetText={
                                    k.helpTarget ||
                                    `Meta anual: ${k.target} ${k.unit}.`
                                  }
                                  formulaText={k.helpFormula}
                                />
                              </span>
                            </TableCell>
                            <TableCell
                              label="Peso"
                              className="sm:text-right font-semibold tabular-nums"
                            >
                              {`${k.weight}%`}
                            </TableCell>
                            <TableCell
                              label="Ejecutado / Meta"
                              className="sm:text-right tabular-nums"
                            >
                              <strong className="font-semibold text-fg">
                                {k.actual}
                              </strong>
                              {` / ${k.target} ${k.unit}`}
                            </TableCell>
                            <TableCell
                              label="Avance"
                              className="sm:text-right tabular-nums"
                            >
                              <Badge
                                tone={
                                  k.achievementPct >= 90 ? 'success' : 'info'
                                }
                                size="sm"
                                className="tabular-nums"
                              >
                                {`${k.achievementPct}%`}
                              </Badge>
                            </TableCell>
                            <TableCell
                              label="Puntos"
                              className="sm:text-right font-semibold text-fg tabular-nums"
                            >
                              {`${k.weightedPoints} pts`}
                            </TableCell>
                          </TableRow>
                        ),
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            ) : null}

            {/* Responsabilidades Oficiales Centralizadas */}
            {(selectedMember.responsibilities?.length ?? 0) > 0 ? (
              <Card className="rounded-xl border border-border bg-bg/40">
                <CardHeader className="px-4 pt-3.5 pb-2">
                  <CardTitle className="font-display text-sm font-semibold text-fg">
                    Responsabilidades Oficiales Centralizadas
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-4 pb-4">
                  <ul className="list-disc pl-4 space-y-1.5 text-xs sm:text-sm text-fg-muted leading-relaxed">
                    {(selectedMember.responsibilities ?? []).map((r, idx) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ) : null}
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </MetrikPageShell>
  );
}
