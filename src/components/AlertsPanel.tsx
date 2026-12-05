'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Eye,
  Info,
  Mail,
  Newspaper,
  RefreshCw,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Badge,
  Button,
  Collapsible,
  CollapsibleContent,
  EmptyState,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikNativeShareButton,
  MetrikResponsiveSheet,
  MetrikSectionCard,
  Skeleton,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

type AlertSeverity = 'critical' | 'warning' | 'info';
type AlertCategory = 'pares' | 'libros' | 'revistas' | 'finanzas';
type AlertFilterKey = 'all' | AlertCategory;

interface AlertDetailRow {
  reviewer?: string;
  email?: string | null;
  article?: string;
  journal?: string;
  days_overdue?: number;
  assigned?: string | null;
  confirmed?: string | null;
  title?: string;
  book?: string;
  stage?: string | null;
  responsible?: string | null;
  last_update?: string | null;
  started?: string | null;
  status?: string | null;
  submitted?: string | null;
}

interface EditorialAlert {
  id: string;
  type: AlertSeverity;
  category: AlertCategory;
  title: string;
  description: string;
  details?: AlertDetailRow[];
  actionUrl?: string;
  actionLabel?: string;
}

interface AlertsSummary {
  pares_sin_responder: number;
  evaluaciones_sin_entregar: number;
  libros_en_proceso: number;
  articulos_pendientes: number;
  total_alertas: number;
  alertas_criticas: number;
  alertas_warning: number;
}

interface AlertsApiResponse {
  alerts?: EditorialAlert[];
  summary?: AlertsSummary | null;
  error?: string;
}

const SEVERITY_META: Record<
  AlertSeverity,
  { label: string; tone: MetrikBadgeTone }
> = {
  critical: { label: 'Crítica', tone: 'danger' },
  warning: { label: 'Atención', tone: 'warning' },
  info: { label: 'Seguimiento', tone: 'info' },
};

const CATEGORY_LABELS: Record<AlertCategory, string> = {
  pares: 'Pares evaluadores',
  libros: 'Sello Editorial',
  revistas: 'Revistas OJS',
  finanzas: 'Presupuesto y fondos',
};

function renderSeverityIcon(type: AlertSeverity): ReactNode {
  if (type === 'critical') {
    return <AlertTriangle aria-hidden="true" className="size-4 text-danger shrink-0" />;
  }
  if (type === 'warning') {
    return <AlertCircle aria-hidden="true" className="size-4 text-warning shrink-0" />;
  }
  return <Info aria-hidden="true" className="size-4 text-info shrink-0" />;
}

function renderCategoryIcon(category: AlertCategory): ReactNode {
  if (category === 'pares') return <Users aria-hidden="true" />;
  if (category === 'libros') return <BookOpen aria-hidden="true" />;
  if (category === 'revistas') return <Newspaper aria-hidden="true" />;
  return <Wallet aria-hidden="true" />;
}

function stripLeadingEmojis(rawTitle: string): string {
  return rawTitle
    .replace(
      /^[\u2600-\u27BF\uFE00-\uFE0F\u200D\uD83C-\uDBFF\uDC00-\uDFFF\s]+/,
      '',
    )
    .trim();
}

function parseTimestamp(raw?: string | null): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const parsed =
    trimmed.length === 10
      ? new Date(`${trimmed}T12:00:00`)
      : new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

function formatSafeDate(raw?: string | null): string {
  if (!raw) return '—';
  const ts = parseTimestamp(raw);
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatBookStageOrResp(row: AlertDetailRow): string {
  if (row.stage) {
    const cleaned = row.stage.replace(/_/g, ' ').trim();
    return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : 'En proceso';
  }
  if (row.responsible) {
    return `Resp.: ${row.responsible}`;
  }
  return 'Evaluación de pares';
}

const PEER_COLUMNS: ColumnDef<AlertDetailRow>[] = [
  {
    id: 'evaluador',
    header: 'Evaluador',
    accessorFn: (row) => row.reviewer || 'Sin nombre',
    cell: ({ row }) => (
      <span className="font-semibold text-fg break-words">
        {row.original.reviewer || 'Sin nombre'}
      </span>
    ),
  },
  {
    id: 'articulo',
    header: 'Artículo',
    accessorFn: (row) => row.article || '',
    cell: ({ row }) => (
      <span
        className="text-fg break-words line-clamp-2"
        title={row.original.article}
      >
        {row.original.article || '—'}
      </span>
    ),
  },
  {
    id: 'revista',
    header: 'Revista',
    accessorFn: (row) => row.journal || '',
    cell: ({ row }) => (
      <span className="text-fg-muted break-words">
        {row.original.journal || '—'}
      </span>
    ),
  },
  {
    id: 'dias_vencido',
    header: 'Días vencido',
    accessorFn: (row) => Number(row.days_overdue || 0),
    cell: ({ row }) => {
      const days = Number(row.original.days_overdue || 0);
      const tone: MetrikBadgeTone =
        days > 90 ? 'danger' : days > 30 ? 'warning' : 'info';
      return (
        <Badge tone={tone} size="sm" className="tabular-nums">
          {days} d
        </Badge>
      );
    },
  },
  {
    id: 'contacto',
    header: 'Contacto',
    accessorFn: (row) => row.email || '',
    cell: ({ row }) =>
      row.original.email ? (
        <div data-stack-full="true" className="flex flex-wrap gap-2">
          <Button
            asChild
            variant="outline"
            size="sm"
            leftIcon={<Mail aria-hidden="true" />}
          >
            <a href={`mailto:${row.original.email}`}>Escribir</a>
          </Button>
        </div>
      ) : (
        <span className="text-xs text-fg-subtle">Sin correo</span>
      ),
  },
];

const BOOK_COLUMNS: ColumnDef<AlertDetailRow>[] = [
  {
    id: 'libro',
    header: 'Obra editorial',
    accessorFn: (row) => row.title || row.book || '',
    cell: ({ row }) => (
      <span className="font-semibold text-fg break-words">
        {row.original.title || row.original.book || 'Obra sin título'}
      </span>
    ),
  },
  {
    id: 'etapa',
    header: 'Etapa / Responsable',
    accessorFn: (row) => formatBookStageOrResp(row),
    cell: ({ row }) => (
      <Badge tone="neutral" size="sm">
        {formatBookStageOrResp(row.original)}
      </Badge>
    ),
  },
  {
    id: 'actualizacion',
    header: 'Último registro',
    accessorFn: (row) => parseTimestamp(row.last_update || row.started),
    cell: ({ row }) => (
      <span className="font-mono text-xs text-fg-muted tabular-nums">
        {formatSafeDate(row.original.last_update || row.original.started)}
      </span>
    ),
  },
];

const JOURNAL_COLUMNS: ColumnDef<AlertDetailRow>[] = [
  {
    id: 'articulo',
    header: 'Artículo',
    accessorFn: (row) => row.title || '',
    cell: ({ row }) => (
      <span
        className="font-semibold text-fg break-words line-clamp-2"
        title={row.original.title}
      >
        {row.original.title || '—'}
      </span>
    ),
  },
  {
    id: 'revista',
    header: 'Revista',
    accessorFn: (row) => row.journal || '',
    cell: ({ row }) => (
      <span className="text-fg-muted break-words">
        {row.original.journal || '—'}
      </span>
    ),
  },
  {
    id: 'estado',
    header: 'Estado OJS',
    accessorFn: (row) => row.status || '',
    cell: ({ row }) => (
      <Badge tone="warning" size="sm">
        {row.original.status || 'En revisión'}
      </Badge>
    ),
  },
  {
    id: 'enviado',
    header: 'Fecha envío',
    accessorFn: (row) => parseTimestamp(row.submitted),
    cell: ({ row }) => (
      <span className="font-mono text-xs text-fg-muted tabular-nums">
        {formatSafeDate(row.original.submitted)}
      </span>
    ),
  },
];

const GENERIC_COLUMNS: ColumnDef<AlertDetailRow>[] = [
  {
    id: 'concepto',
    header: 'Concepto',
    accessorFn: (row) => row.title || row.article || row.book || '',
    cell: ({ row }) => (
      <span className="font-semibold text-fg break-words">
        {row.original.title || row.original.article || row.original.book || '—'}
      </span>
    ),
  },
];

function resolveAlertColumns(category: AlertCategory): ColumnDef<AlertDetailRow>[] {
  if (category === 'pares') return PEER_COLUMNS;
  if (category === 'libros') return BOOK_COLUMNS;
  if (category === 'revistas') return JOURNAL_COLUMNS;
  return GENERIC_COLUMNS;
}

export default function AlertsPanel() {
  const [alerts, setAlerts] = useState<EditorialAlert[]>([]);
  const [summary, setSummary] = useState<AlertsSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<AlertFilterKey>('all');
  const [sheetAlert, setSheetAlert] = useState<EditorialAlert | null>(null);

  const loadAlerts = useCallback(async (manual = false) => {
    if (manual) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setErrorMessage(null);

    try {
      const res = await fetch('/api/ai-alerts', { cache: 'no-store' });
      const payload = (await res.json()) as AlertsApiResponse;
      if (!res.ok || payload.error) {
        throw new Error(payload.error || 'No fue posible analizar las alertas.');
      }
      setAlerts(Array.isArray(payload.alerts) ? payload.alerts : []);
      setSummary(payload.summary ?? null);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Error inesperado al cargar alertas tempranas.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadAlerts(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadAlerts]);

  const toggleExpand = (alertId: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [alertId]: !prev[alertId],
    }));
  };

  const metrics = useMemo(() => {
    let criticalCount = 0;
    let warningCount = 0;
    const byCategory: Record<AlertCategory, number> = {
      pares: 0,
      libros: 0,
      revistas: 0,
      finanzas: 0,
    };

    for (const item of alerts) {
      if (item.type === 'critical') criticalCount += 1;
      if (item.type === 'warning') warningCount += 1;
      if (item.category in byCategory) {
        byCategory[item.category] += 1;
      }
    }

    return { criticalCount, warningCount, byCategory };
  }, [alerts]);

  const filteredAlerts = useMemo(
    () =>
      filter === 'all'
        ? alerts
        : alerts.filter((item) => item.category === filter),
    [alerts, filter],
  );

  const summaryKpiItems = useMemo<MetrikKpiItem[]>(() => {
    if (!summary) return [];
    return [
      {
        id: 'pares-sin-responder',
        label: 'Pares sin responder',
        value: summary.pares_sin_responder.toLocaleString('es-CO'),
        hint: 'Invitaciones OJS vencidas sin respuesta',
        icon: <Users aria-hidden="true" />,
        active: filter === 'pares',
        onClick: () =>
          setFilter((prev) => (prev === 'pares' ? 'all' : 'pares')),
      },
      {
        id: 'evaluaciones-sin-entregar',
        label: 'Dictámenes sin entregar',
        value: summary.evaluaciones_sin_entregar.toLocaleString('es-CO'),
        hint: 'Evaluaciones aceptadas con plazo vencido',
        icon: <Clock aria-hidden="true" />,
        active: filter === 'pares',
        onClick: () =>
          setFilter((prev) => (prev === 'pares' ? 'all' : 'pares')),
      },
      {
        id: 'articulos-pendientes',
        label: 'Artículos pendientes',
        value: summary.articulos_pendientes.toLocaleString('es-CO'),
        hint: `${summary.libros_en_proceso.toLocaleString('es-CO')} obras en proceso editorial`,
        icon: <Newspaper aria-hidden="true" />,
        active: filter === 'revistas',
        onClick: () =>
          setFilter((prev) => (prev === 'revistas' ? 'all' : 'revistas')),
      },
    ];
  }, [filter, summary]);

  const chipItems = useMemo<MetrikChipFilterItem<AlertFilterKey>[]>(() => {
    const candidates: MetrikChipFilterItem<AlertFilterKey>[] = [
      { value: 'all', label: 'Todas', count: alerts.length },
      {
        value: 'pares',
        label: 'Pares',
        count: metrics.byCategory.pares,
        icon: <Users aria-hidden="true" />,
      },
      {
        value: 'libros',
        label: 'Libros',
        count: metrics.byCategory.libros,
        icon: <BookOpen aria-hidden="true" />,
      },
      {
        value: 'revistas',
        label: 'Revistas',
        count: metrics.byCategory.revistas,
        icon: <Newspaper aria-hidden="true" />,
      },
      {
        value: 'finanzas',
        label: 'Finanzas',
        count: metrics.byCategory.finanzas,
        icon: <Wallet aria-hidden="true" />,
      },
    ];

    return candidates.filter(
      (c) =>
        c.value === 'all' ||
        c.value === filter ||
        Number(c.count ?? 0) > 0,
    );
  }, [alerts.length, filter, metrics.byCategory]);

  return (
    <>
      <MetrikSectionCard
        eyebrow="VIGILANCIA PREVENTIVA Y SLA"
        title="Alertas Tempranas Editoriales"
        description="Detección proactiva de cuellos de botella en evaluación de pares, revistas OJS, libros y fondos."
        actions={
          <>
            {metrics.criticalCount > 0 ? (
              <Badge tone="danger" size="sm" dot className="tabular-nums">
                {metrics.criticalCount} crítica
                {metrics.criticalCount !== 1 ? 's' : ''}
              </Badge>
            ) : null}
            {metrics.warningCount > 0 ? (
              <Badge tone="warning" size="sm" dot className="tabular-nums">
                {metrics.warningCount} atención
              </Badge>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={refreshing}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void loadAlerts(true)}
            >
              Actualizar
            </Button>
          </>
        }
      >
        {loading ? (
          <div className="space-y-4" role="status" aria-busy="true">
            <span className="sr-only">Analizando alertas tempranas...</span>
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-3 gap-3">
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
            </div>
            <Skeleton className="h-9 w-full max-w-md rounded-lg" />
            <div className="space-y-2.5">
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
            </div>
          </div>
        ) : errorMessage ? (
          <MetrikErrorState
            title="Error en vigilancia preventiva"
            message={errorMessage}
            onRetry={() => void loadAlerts(true)}
          />
        ) : (
          <div className="space-y-4">
            {summaryKpiItems.length > 0 ? (
              <MetrikKpiStrip columns={3} items={summaryKpiItems} />
            ) : null}

            {alerts.length > 0 ? (
              <MetrikChipFilterBar
                items={chipItems}
                value={filter}
                onChange={setFilter}
                ariaLabel="Filtrar alertas tempranas por categoría"
              />
            ) : null}

            <MetrikActiveFilterBar
              visible={filter !== 'all'}
              summary={
                <span>
                  Filtro activo:{' '}
                  <strong>
                    {filter !== 'all' ? CATEGORY_LABELS[filter] : ''}
                  </strong>{' '}
                  ({filteredAlerts.length} alerta
                  {filteredAlerts.length !== 1 ? 's' : ''})
                </span>
              }
              onReset={() => setFilter('all')}
              resetLabel="Ver todas"
            />

            {filteredAlerts.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 aria-hidden="true" />}
                title="Sin alertas activas en este corte"
                description={
                  filter === 'all'
                    ? 'Todos los indicadores preventivos se encuentran dentro de los umbrales operativos.'
                    : 'No se registran alertas tempranas en la categoría seleccionada.'
                }
                action={
                  filter !== 'all' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setFilter('all')}
                    >
                      Mostrar todas las categorías
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="space-y-3">
                {filteredAlerts.map((alert) => {
                  const severityMeta = SEVERITY_META[alert.type];
                  const details = Array.isArray(alert.details)
                    ? alert.details
                    : [];
                  const hasDetails = details.length > 0;
                  const isExpanded = Boolean(expandedIds[alert.id]);
                  const cleanTitle = stripLeadingEmojis(alert.title);

                  return (
                    <Collapsible
                      key={alert.id}
                      open={isExpanded}
                      onOpenChange={() => {
                        if (hasDetails) toggleExpand(alert.id);
                      }}
                      className="w-full min-w-0 rounded-xl border border-border bg-surface px-3.5 py-3.5 sm:px-4 sm:py-4 space-y-3"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                        <div className="min-w-0 flex items-start gap-3">
                          <div className="mt-0.5">
                            {renderSeverityIcon(alert.type)}
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge tone={severityMeta.tone} size="sm" dot>
                                {severityMeta.label}
                              </Badge>
                              <Badge tone="neutral" size="sm">
                                <span
                                  aria-hidden="true"
                                  className="mr-1 inline-flex [&>svg]:size-3"
                                >
                                  {renderCategoryIcon(alert.category)}
                                </span>
                                {CATEGORY_LABELS[alert.category]}
                              </Badge>
                            </div>
                            <h4 className="font-display text-sm sm:text-base font-semibold text-fg break-words">
                              {cleanTitle}
                            </h4>
                            <p className="text-xs sm:text-sm text-fg-muted leading-relaxed break-words">
                              {alert.description}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {alert.actionUrl ? (
                            <Button
                              asChild
                              variant="outline"
                              size="sm"
                              rightIcon={<ExternalLink aria-hidden="true" />}
                            >
                              <Link href={alert.actionUrl}>
                                {alert.actionLabel || 'Ir al módulo'}
                              </Link>
                            </Button>
                          ) : null}

                          {hasDetails ? (
                            <>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                leftIcon={<Eye aria-hidden="true" />}
                                onClick={() => setSheetAlert(alert)}
                              >
                                Ficha ({details.length})
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                rightIcon={
                                  isExpanded ? (
                                    <ChevronUp aria-hidden="true" />
                                  ) : (
                                    <ChevronDown aria-hidden="true" />
                                  )
                                }
                                onClick={() => toggleExpand(alert.id)}
                              >
                                {isExpanded
                                  ? 'Ocultar'
                                  : `Casos (${details.length})`}
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </div>

                      {hasDetails ? (
                        <CollapsibleContent className="pt-3 border-t border-border space-y-2">
                          <MetrikDataTable
                            columns={resolveAlertColumns(alert.category)}
                            data={details}
                            resetKey={alert.id}
                            pageSize={10}
                            hideToolbar
                            stackOnMobile
                            emptyTitle="Sin casos detallados"
                          />
                          {details.length >= 5 ? (
                            <p className="text-xs text-fg-subtle tabular-nums">
                              Mostrando los {details.length} casos prioritarios
                              detectados en este corte.
                            </p>
                          ) : null}
                        </CollapsibleContent>
                      ) : null}
                    </Collapsible>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </MetrikSectionCard>

      <MetrikResponsiveSheet
        open={sheetAlert !== null}
        onOpenChange={(open) => {
          if (!open) setSheetAlert(null);
        }}
        eyebrow={
          sheetAlert
            ? `ALERTA TEMPRANA · ${CATEGORY_LABELS[sheetAlert.category].toUpperCase()}`
            : undefined
        }
        title={sheetAlert ? stripLeadingEmojis(sheetAlert.title) : 'Detalle de alerta'}
        description={sheetAlert?.description}
        desktopClassName="sm:max-w-2xl"
        footer={
          sheetAlert ? (
            <div className="flex flex-wrap items-center justify-end gap-2 w-full">
              <MetrikNativeShareButton
                title={stripLeadingEmojis(sheetAlert.title)}
                text={`${stripLeadingEmojis(sheetAlert.title)} — ${sheetAlert.description}`}
                label="Compartir alerta"
              />
              {sheetAlert.actionUrl ? (
                <Button
                  asChild
                  variant="primary"
                  size="sm"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <Link href={sheetAlert.actionUrl}>
                    {sheetAlert.actionLabel || 'Ir al módulo'}
                  </Link>
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      >
        {sheetAlert && Array.isArray(sheetAlert.details) ? (
          <MetrikDataTable
            columns={resolveAlertColumns(sheetAlert.category)}
            data={sheetAlert.details}
            resetKey={`sheet-${sheetAlert.id}`}
            pageSize={10}
            hideToolbar
            stackOnMobile
          />
        ) : null}
      </MetrikResponsiveSheet>
    </>
  );
}
