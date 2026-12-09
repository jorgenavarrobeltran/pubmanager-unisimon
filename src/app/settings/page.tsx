'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  RefreshCw,
  Users,
  Building2,
  Briefcase,
  GraduationCap,
  ShieldCheck,
  ShieldAlert,
  Clock,
  Play,
  Sparkles,
  ArrowRight,
  Webhook,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { isPrivacyPilotAdminEmail } from '@/lib/privacyPolicyMaster';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikSectionCard,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

const LegalGovernanceAdminPanel = dynamic(
  () => import('@/components/LegalGovernanceAdminPanel'),
  { ssr: false },
);

interface CronStepTrm {
  usdCop?: number;
}

interface CronStepScopus {
  year2026?: number | string;
}

interface CronStepSla {
  emitted?: number;
}

interface CronRunSummary {
  steps?: {
    trm?: CronStepTrm;
    scopus?: CronStepScopus;
    slaAlerts?: CronStepSla;
  };
}

interface CronRunRow {
  id: string;
  started_at: string;
  job_name: string;
  trigger_source?: string;
  status: string;
  duration_ms?: number | null;
  summary?: CronRunSummary | null;
}

interface SettingsModuleCard {
  id: string;
  icon: LucideIcon;
  tag: string;
  badgeTone: MetrikBadgeTone;
  title: string;
  desc: string;
  href: string;
  adminOnly?: boolean;
}

const MODULE_CARDS: SettingsModuleCard[] = [
  {
    id: 'metrik-api',
    icon: Webhook,
    tag: 'API v1 + OpenAPI 3.1',
    badgeTone: 'primary',
    title: 'Interoperabilidad API SIGED ↔ Metri-K',
    desc: 'Gobierno de llaves M2M (SHA-256), 6 endpoints REST certificados para Metri-K, webhook de ingesta de maestros (contratos, ORCID/CvLAC, grupos y proyectos SI2) y auditoría.',
    href: '/settings/metrik-api',
    adminOnly: true,
  },
  {
    id: 'sync',
    icon: RefreshCw,
    tag: 'Conectores API + CSV',
    badgeTone: 'primary',
    title: 'Bases de Datos y Sincronización Viva',
    desc: 'Centro maestro para actualizar Elsevier Scopus, Google Scholar, portales OJS, Bonga, Scienti, SCImago y Cámara Colombiana del Libro.',
    href: '/settings/sync',
    adminOnly: true,
  },
  {
    id: 'users',
    icon: Users,
    tag: '13 Roles RBAC',
    badgeTone: 'info',
    title: 'Usuarios, Roles y Permisos RBAC',
    desc: 'Administración de cuentas institucionales, asignación de roles operativos y matriz de acceso a módulos.',
    href: '/settings/users',
    adminOnly: true,
  },
  {
    id: 'faculties',
    icon: Building2,
    tag: 'Estructura Académica',
    badgeTone: 'neutral',
    title: '6 Facultades Oficiales y Credenciales',
    desc: 'Estructura académica homologada (5 facultades + Departamento de Ciencias Sociales y Humanas) y gestores asignados.',
    href: '/team',
  },
  {
    id: 'providers',
    icon: Briefcase,
    tag: 'CC 340201008',
    badgeTone: 'warning',
    title: 'Proveedores Editoriales y DataWave',
    desc: 'Directorio de proveedores contratados bajo el Centro de Costo 340201008 (corrección, diseño, impresión, ENAGO y APC).',
    href: '/finances',
  },
  {
    id: 'researchers',
    icon: GraduationCap,
    tag: 'Base Docente',
    badgeTone: 'success',
    title: 'Directorio Maestro de Investigadores (762)',
    desc: 'Base unificada de docentes con cédula, ORCID, AU-ID Scopus, categoría Minciencias y trazabilidad de apoyos.',
    href: '/docentes',
  },
];

function formatCronSummaryText(r: CronRunRow): string {
  const trmVal = r.summary?.steps?.trm?.usdCop
    ? `$${Number(r.summary.steps.trm.usdCop).toLocaleString('es-CO')}`
    : 'OK';
  const scopusVal = r.summary?.steps?.scopus?.year2026 ?? 'OK';
  const slaVal = r.summary?.steps?.slaAlerts?.emitted ?? 0;
  return `TRM: ${trmVal} · Scopus 2026: ${scopusVal} · Alertas SLA: ${slaVal}`;
}

export default function SettingsPage() {
  const { profile, loading: authLoading } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const isLegalCustodian = isAdmin && isPrivacyPilotAdminEmail(profile?.email);
  const canViewSettings = isAdmin || profile?.role === 'vicerrector';

  const [cronRuns, setCronRuns] = useState<CronRunRow[]>([]);
  const [loadingCron, setLoadingCron] = useState(false);
  const [runningCronMode, setRunningCronMode] = useState<'nightly' | 'weekly_digest' | null>(null);
  const [cronFeedback, setCronFeedback] = useState<{
    tone: 'success' | 'danger';
    message: string;
  } | null>(null);

  const loadCronHistory = useCallback(async () => {
    if (!canViewSettings) return;
    setLoadingCron(true);
    try {
      const res = await fetch('/api/cron/editorial-sync?history=1', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setCronRuns(Array.isArray(json.runs) ? json.runs : []);
      }
    } catch {
      // Fallo silencioso de historial inicial
    } finally {
      setLoadingCron(false);
    }
  }, [canViewSettings]);

  useEffect(() => {
    if (!canViewSettings) return;
    const timer = window.setTimeout(() => {
      void loadCronHistory();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [canViewSettings, loadCronHistory]);

  const handleTriggerCronNow = async (mode: 'nightly' | 'weekly_digest') => {
    setRunningCronMode(mode);
    setCronFeedback(null);
    const jobLabel =
      mode === 'weekly_digest' ? 'Corte Ejecutivo Semanal' : 'Sincronización Nocturna';
    try {
      const res = await fetch('/api/cron/editorial-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      const data = await res.json();
      if (res.ok) {
        const secs = (Number(data.durationMs || 0) / 1000).toFixed(1);
        const msg = `Job "${jobLabel}" completado en ${secs} s y registrado en PostgreSQL.`;
        setCronFeedback({ tone: 'success', message: msg });
        toast.success(msg);
        await loadCronHistory();
      } else {
        const errMsg = data.error || 'No se pudo completar el job programado.';
        setCronFeedback({ tone: 'danger', message: errMsg });
        toast.error(errMsg);
      }
    } catch {
      const netMsg = 'Error de red ejecutando sincronización.';
      setCronFeedback({ tone: 'danger', message: netMsg });
      toast.error(netMsg);
    } finally {
      setRunningCronMode(null);
    }
  };

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'conectores',
        label: 'Conectores Activos',
        value: '8 APIs',
        hint: 'Scopus · Scholar · OJS · Bonga · TRM',
        badge: { text: 'En vivo', tone: 'success' },
        icon: <RefreshCw />,
      },
      {
        id: 'unidades',
        label: 'Unidades Académicas',
        value: '6 Oficiales',
        hint: '5 Facultades + Ciencias Sociales',
        icon: <Building2 />,
      },
      {
        id: 'programas',
        label: 'Programas CNA',
        value: '34 Prog.',
        hint: 'Barranquilla y Cúcuta homologados',
        icon: <GraduationCap />,
      },
      {
        id: 'cron',
        label: 'Cron Nocturno',
        value: '02:00 AM',
        hint: 'Diario + Corte Ejecutivo Lunes',
        badge: { text: 'Automático', tone: 'info' },
        icon: <Clock />,
      },
    ],
    [],
  );

  const cronColumns = useMemo<ColumnDef<CronRunRow>[]>(
    () => [
      {
        id: 'fecha',
        header: 'Fecha / Hora',
        accessorFn: (r) => new Date(r.started_at).getTime() || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-medium text-fg tabular-nums sm:whitespace-nowrap">
            {new Date(row.original.started_at).toLocaleString('es-CO')}
          </span>
        ),
      },
      {
        id: 'job',
        header: 'Job Programado',
        accessorFn: (r) => r.job_name || '',
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-fg">
            {row.original.job_name}
          </span>
        ),
      },
      {
        id: 'origen',
        header: 'Origen',
        accessorFn: (r) =>
          r.trigger_source === 'vercel_cron' ? 'Automático Vercel Cron' : 'Manual Jefatura',
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted">
            {row.original.trigger_source === 'vercel_cron'
              ? 'Automático Vercel Cron'
              : 'Manual Jefatura'}
          </span>
        ),
      },
      {
        id: 'estado',
        header: 'Estado',
        accessorFn: (r) => r.status || '',
        cell: ({ row }) => {
          const completed = row.original.status === 'completed';
          return (
            <Badge tone={completed ? 'success' : 'danger'} size="sm" dot>
              {row.original.status}
            </Badge>
          );
        },
      },
      {
        id: 'duracion',
        header: 'Duración (s)',
        accessorFn: (r) => Number(r.duration_ms ?? 0),
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg tabular-nums sm:whitespace-nowrap">
            {row.original.duration_ms
              ? `${(row.original.duration_ms / 1000).toFixed(1)} s`
              : '—'}
          </span>
        ),
      },
      {
        id: 'resumen',
        header: 'Resumen Operativo',
        accessorFn: (r) => formatCronSummaryText(r),
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted tabular-nums">
            {formatCronSummaryText(row.original)}
          </span>
        ),
      },
    ],
    [],
  );

  const searchCronRun = useCallback((row: CronRunRow, q: string) => {
    const haystack = [
      row.job_name,
      row.status,
      row.trigger_source === 'vercel_cron' ? 'automático vercel cron' : 'manual jefatura',
      new Date(row.started_at).toLocaleString('es-CO'),
      formatCronSummaryText(row),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  }, []);

  const visibleCards = useMemo(
    () => MODULE_CARDS.filter((c) => !c.adminOnly || isAdmin),
    [isAdmin],
  );

  if (authLoading) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={4} rows={4} />
      </MetrikPageShell>
    );
  }

  if (profile && !canViewSettings) {
    return (
      <MetrikPageShell>
        <Card className="rounded-xl">
          <CardHeader>
            <EmptyState
              icon={<ShieldAlert aria-hidden="true" />}
              title="Acceso restringido a Jefatura"
              description="Solo el perfil Administrador puede gestionar la Configuración General, los conectores maestros y la matriz RBAC."
              action={
                <Button asChild variant="primary" size="sm">
                  <Link href="/">Ir al inicio</Link>
                </Button>
              }
            />
          </CardHeader>
        </Card>
      </MetrikPageShell>
    );
  }

  return (
    <MetrikPageShell>
      <MetrikPageHeader
        eyebrow="Administración del sistema · Arquitectura Supabase & APIs"
        badgeText="PostgreSQL + Cron 02:00 AM"
        badgeTone="primary"
        title="Configuración General y Sincronización"
        description="Panel central de gobierno técnico de SIGED: conectores externos en vivo (Scopus, Scholar, OJS, Bonga, Scienti, Superfinanciera), automatización nocturna Cron y control RBAC."
        metadata={
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-fg-muted">
            <ShieldCheck className="size-3.5 text-primary shrink-0" aria-hidden="true" />
            <span>13 roles RBAC · Cero archivos JSON estáticos</span>
          </span>
        }
      />

      <MetrikKpiStrip columns={4} items={kpiItems} />

      {isLegalCustodian ? <LegalGovernanceAdminPanel /> : null}

      {isAdmin ? (
        <MetrikSectionCard
          eyebrow="Motor programado desatendido · vercel.json (0 7 * * * UTC / 02:00 AM COL)"
          title="Sincronización Automática Nocturna y Corte Ejecutivo Semanal"
          description="Actualiza diariamente TRM Superfinanciera, Scopus AF-ID, OJS 5 Revistas, Google Scholar y alertas SLA; cada lunes emite el resumen ejecutivo a Jefatura."
          actions={
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Actualizar bitácora de ejecuciones Cron"
                disabled={loadingCron || runningCronMode !== null}
                onClick={() => void loadCronHistory()}
              >
                <RefreshCw
                  className={cn('size-4', loadingCron && 'animate-spin')}
                  aria-hidden="true"
                />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={runningCronMode === 'nightly'}
                disabled={runningCronMode !== null}
                leftIcon={<Play aria-hidden="true" />}
                onClick={() => void handleTriggerCronNow('nightly')}
              >
                {runningCronMode === 'nightly'
                  ? 'Sincronizando conectores...'
                  : 'Ejecutar sincronización ahora'}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={runningCronMode === 'weekly_digest'}
                disabled={runningCronMode !== null}
                leftIcon={<Sparkles aria-hidden="true" />}
                onClick={() => void handleTriggerCronNow('weekly_digest')}
              >
                {runningCronMode === 'weekly_digest'
                  ? 'Generando corte...'
                  : 'Disparar corte ejecutivo semanal'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {cronFeedback !== null ? (
              <Alert tone={cronFeedback.tone}>
                <AlertDescription>{cronFeedback.message}</AlertDescription>
              </Alert>
            ) : null}

            <MetrikDataTable
              columns={cronColumns}
              data={cronRuns}
              searchFn={searchCronRun}
              searchPlaceholder="Buscar por job, origen, fecha o resumen..."
              searchAriaLabel="Buscar ejecuciones en bitácora Cron"
              pageSize={10}
              stackOnMobile
              emptyTitle="Sin ejecuciones registradas aún"
              emptyDescription="Dispara una sincronización manual o espera el corte programado de las 02:00 AM COL."
            />
          </div>
        </MetrikSectionCard>
      ) : null}

      <section aria-label="Módulos de configuración institucional" className="space-y-3 min-w-0">
        <div className="min-w-0">
          <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
            Gobierno y catálogos maestros
          </div>
          <h2 className="font-display text-lg sm:text-xl font-semibold text-fg mt-0.5">
            Módulos de Configuración Operativa
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 min-w-0">
          {visibleCards.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                href={item.href}
                className="group block h-full min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card className="h-full flex flex-col justify-between rounded-xl border border-border bg-surface transition-colors duration-fast group-hover:border-border-strong group-hover:bg-surface-muted/40">
                  <CardHeader className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="size-10 rounded-lg bg-primary-soft/60 text-primary flex items-center justify-center shrink-0">
                        <Icon className="size-5" aria-hidden="true" />
                      </div>
                      <Badge tone={item.badgeTone} size="sm">
                        {item.tag}
                      </Badge>
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <CardTitle className="font-display text-base font-semibold text-fg">
                        {item.title}
                      </CardTitle>
                      <CardDescription className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                        {item.desc}
                      </CardDescription>
                    </div>
                  </CardHeader>

                  <CardFooter className="px-4 py-3 sm:px-5 border-t border-border flex items-center justify-between text-xs font-semibold text-primary">
                    <span>Abrir configuración</span>
                    <ArrowRight
                      className="size-4 shrink-0 transition-transform duration-fast group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </CardFooter>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>
    </MetrikPageShell>
  );
}
