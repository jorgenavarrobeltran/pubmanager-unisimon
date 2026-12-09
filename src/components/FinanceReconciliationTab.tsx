'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Link2,
  Unlink,
  Download,
  DollarSign,
  ArrowRightLeft,
  Sparkles,
  Check,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikSectionCard,
  Skeleton,
  toast,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import { logExportDownload } from '@/lib/exportAuditClient';

export interface FinanceReconciliationTabProps {
  canEdit: boolean;
  selectedYearFilter?: string;
}

type SubViewKey = 'oc_sin_exp' | 'conciliadas' | 'exp_sin_oc' | 'fx_diff';
type LineFilterKey = 'ALL' | 'APC' | 'ENAGO' | 'LIBROS';

interface OfficialTrmData {
  usdCop: number;
  eurCop: number;
  gbpCop: number;
  chfCop: number;
  vigenciaDesde: string;
  vigenciaHasta: string;
}

interface PoSuggestion {
  module: string;
  id: string;
  label: string;
}

interface OcSinExpedienteRow {
  poNumber: string;
  year: number;
  date?: string;
  providerName: string;
  accountCode?: string;
  accountName?: string;
  lineType: string;
  description?: string;
  datawaveCop: number;
  moduleRecordId?: string;
  suggestion?: PoSuggestion | null;
}

interface ConciliadaRow {
  poNumber: string;
  year: number;
  date?: string;
  providerName: string;
  lineType: string;
  datawaveCop: number;
  moduleCop: number;
  diffCop: number;
  diffPct: number;
  linkedModule: string;
  linkedEntityId?: string;
  moduleRecordId?: string;
  linkedLabel: string;
  matchMode: string;
  notes?: string;
  verifiedBy?: string;
}

interface ExpedienteSinOcRow {
  module: string;
  id: string;
  year: number;
  code: string;
  title: string;
  owner: string;
  faculty?: string;
  provider?: string;
  amountCop: number;
  currencyLabel: string;
}

interface LinkableEntityOption {
  module: string;
  id: string;
  label: string;
  amountCop: number;
}

interface ReconciliationData {
  trm?: OfficialTrmData | null;
  conciliadas?: ConciliadaRow[];
  ocSinExpediente?: OcSinExpedienteRow[];
  expedientesSinOc?: ExpedienteSinOcRow[];
  diferenciasCambiarias?: ConciliadaRow[];
  linkableEntities?: LinkableEntityOption[];
}

const LINE_FILTER_OPTIONS: readonly { value: LineFilterKey; label: string }[] = [
  { value: 'ALL', label: 'Todas las líneas' },
  { value: 'APC', label: 'Línea APC' },
  { value: 'ENAGO', label: 'Línea ENAGO' },
  { value: 'LIBROS', label: 'Línea LIBROS' },
];

function formatCOP(n: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(n || 0);
}

function getLineBadgeTone(
  raw?: string,
): 'info' | 'success' | 'warning' | 'danger' | 'neutral' {
  const key = String(raw || '').toUpperCase();
  if (key === 'APC') return 'info';
  if (key === 'LIBROS' || key === 'BOOKS') return 'success';
  if (key === 'ENAGO') return 'warning';
  return 'neutral';
}

export default function FinanceReconciliationTab({
  canEdit,
  selectedYearFilter = 'ALL',
}: FinanceReconciliationTabProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshingTrm, setRefreshingTrm] = useState(false);
  const [data, setData] = useState<ReconciliationData | null>(null);
  const [subView, setSubView] = useState<SubViewKey>('oc_sin_exp');
  const [lineFilter, setLineFilter] = useState<LineFilterKey>('ALL');
  const [manualSelection, setManualSelection] = useState<Record<string, string>>({});
  const [savingPo, setSavingPo] = useState<string | null>(null);

  const didAutoSelectSubView = useRef(false);

  const fetchReconciliation = useCallback(async () => {
    try {
      const res = await fetch('/api/finance-reconciliation', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          json?.error || `Error al cargar la conciliación contable (HTTP ${res.status}).`,
        );
      }
      setError(null);
      setData(json as ReconciliationData);
      if (!didAutoSelectSubView.current) {
        didAutoSelectSubView.current = true;
        if ((json?.ocSinExpediente || []).length === 0) {
          setSubView('conciliadas');
        }
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'No fue posible consultar el cruce contable con DataWave.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadReconciliation = useCallback(async () => {
    setLoading(true);
    setError(null);
    await fetchReconciliation();
  }, [fetchReconciliation]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void fetchReconciliation();
    }, 0);
    return () => window.clearTimeout(id);
  }, [fetchReconciliation]);

  const handleSelectSubView = useCallback((nextView: SubViewKey) => {
    didAutoSelectSubView.current = true;
    setSubView(nextView);
  }, []);

  const handleLineFilterChange = useCallback((nextLine: LineFilterKey) => {
    setLineFilter(nextLine);
  }, []);

  const handleResetFilters = useCallback(() => {
    setLineFilter('ALL');
  }, []);

  const handleRefreshOfficialTrm = async () => {
    setRefreshingTrm(true);
    try {
      const res = await fetch('/api/finance-reconciliation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'refresh_trm' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          json?.error || `No fue posible sincronizar la TRM oficial (HTTP ${res.status}).`,
        );
      }
      setData((prev) => (prev ? { ...prev, trm: json.trm } : prev));
      toast.success(
        `TRM Oficial Superfinanciera sincronizada: $${Number(json.trm?.usdCop || 0).toLocaleString(
          'es-CO',
          { minimumFractionDigits: 2, maximumFractionDigits: 2 },
        )} COP/USD (vigencia ${json.trm?.vigenciaDesde || 'actual'}).`,
      );
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Error al sincronizar la TRM oficial.';
      toast.error(message);
    } finally {
      setRefreshingTrm(false);
    }
  };

  const handleLinkPo = useCallback(
    async (
      poNumber: string,
      linkedModule: string,
      linkedEntityId: string,
      linkedEntityLabel: string,
      amountCop: number,
    ) => {
      setSavingPo(poNumber);
      try {
        const res = await fetch('/api/finance-reconciliation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'link_po',
            poNumber,
            linkedModule,
            linkedEntityId,
            linkedEntityLabel,
            reconciledAmountCop: amountCop,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            json?.error ||
              `No fue posible vincular la orden de compra ${poNumber} (HTTP ${res.status}).`,
          );
        }
        toast.success(`Orden de compra ${poNumber} conciliada y sincronizada.`);
        await loadReconciliation();
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Error al vincular la orden de compra.';
        toast.error(message);
      } finally {
        setSavingPo(null);
      }
    },
    [loadReconciliation],
  );

  const handleUnlinkPo = useCallback(
    async (poNumber: string) => {
      setSavingPo(poNumber);
      try {
        const res = await fetch('/api/finance-reconciliation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'unlink_po', poNumber }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            json?.error ||
              `No fue posible desvincular la orden de compra ${poNumber} (HTTP ${res.status}).`,
          );
        }
        toast.success(`Vínculo manual liberado para la orden de compra ${poNumber}.`);
        await loadReconciliation();
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Error al desvincular la orden de compra.';
        toast.error(message);
      } finally {
        setSavingPo(null);
      }
    },
    [loadReconciliation],
  );

  const matchFilter = useCallback(
    (row: {
      year?: number | string;
      lineType?: string;
      linkedModule?: string;
      module?: string;
    }) => {
      if (selectedYearFilter !== 'ALL' && String(row.year) !== String(selectedYearFilter)) {
        return false;
      }
      if (lineFilter !== 'ALL') {
        const lt = String(row.lineType || row.linkedModule || row.module || '').toUpperCase();
        if (lt !== lineFilter) return false;
      }
      return true;
    },
    [selectedYearFilter, lineFilter],
  );

  const filteredOcSinExp = useMemo(
    () => (data?.ocSinExpediente || []).filter((r) => matchFilter(r)),
    [data, matchFilter],
  );

  const filteredConciliadas = useMemo(
    () => (data?.conciliadas || []).filter((r) => matchFilter(r)),
    [data, matchFilter],
  );

  const filteredExpSinOc = useMemo(
    () => (data?.expedientesSinOc || []).filter((r) => matchFilter(r)),
    [data, matchFilter],
  );

  const filteredFxDiff = useMemo(
    () => (data?.diferenciasCambiarias || []).filter((r) => matchFilter(r)),
    [data, matchFilter],
  );

  const linkableEntities = useMemo(() => data?.linkableEntities ?? [], [data]);

  const totalOcSinExpCop = useMemo(
    () => filteredOcSinExp.reduce((acc, r) => acc + Number(r.datawaveCop || 0), 0),
    [filteredOcSinExp],
  );

  const totalConciliadasCop = useMemo(
    () => filteredConciliadas.reduce((acc, r) => acc + Number(r.datawaveCop || 0), 0),
    [filteredConciliadas],
  );

  const totalExpSinOcCop = useMemo(
    () => filteredExpSinOc.reduce((acc, r) => acc + Number(r.amountCop || 0), 0),
    [filteredExpSinOc],
  );

  const ocSinExpColumns = useMemo<ColumnDef<OcSinExpedienteRow>[]>(
    () => [
      {
        id: 'orden',
        header: 'N.° OC / Vigencia',
        accessorFn: (r) =>
          `${r.poNumber} ${r.date || r.year} ${r.providerName} ${r.description || ''} ${r.accountCode || ''}`,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="sm:whitespace-nowrap">
              <div className="font-mono text-xs font-semibold tabular-nums text-fg">
                OC {r.poNumber}
              </div>
              <div className="font-mono text-[11px] tabular-nums text-fg-muted">
                {r.date || r.year}
              </div>
            </div>
          );
        },
      },
      {
        id: 'linea',
        header: 'Línea',
        accessorFn: (r) => r.lineType,
        cell: ({ row }) => (
          <Badge tone={getLineBadgeTone(row.original.lineType)} size="sm">
            {row.original.lineType}
          </Badge>
        ),
      },
      {
        id: 'proveedor',
        header: 'Proveedor / Concepto',
        accessorFn: (r) => r.providerName,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0 max-w-xs">
              <div className="font-medium text-fg break-words sm:truncate" title={r.providerName}>
                {r.providerName}
              </div>
              {r.description && (
                <div className="text-xs text-fg-muted break-words line-clamp-2">
                  {r.description}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'datawave_cop',
        header: 'DataWave (COP)',
        accessorFn: (r) => r.datawaveCop,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs font-semibold tabular-nums text-fg sm:whitespace-nowrap">
            {formatCOP(row.original.datawaveCop)}
          </div>
        ),
      },
      {
        id: 'vinculacion',
        header: 'Vinculación',
        enableSorting: false,
        cell: ({ row }) => {
          const r = row.original;
          const selVal = manualSelection[r.poNumber] || '';
          const isSaving = savingPo === r.poNumber;

          if (!canEdit) {
            return <span className="text-xs text-fg-subtle">Sin vínculo registrado</span>;
          }

          return (
            <div className="w-full max-sm:basis-full max-sm:text-left sm:min-w-[250px] space-y-2">
              {r.suggestion && (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md border border-border bg-surface-muted/60 px-2.5 py-1.5">
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-fg tabular-nums">
                    <Sparkles className="size-4 text-primary shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words sm:line-clamp-1">
                      {r.suggestion.label}
                    </span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={isSaving}
                    disabled={isSaving}
                    leftIcon={<Check className="size-4" aria-hidden="true" />}
                    className="w-full sm:w-auto shrink-0"
                    onClick={() =>
                      void handleLinkPo(
                        r.poNumber,
                        r.suggestion!.module,
                        r.suggestion!.id,
                        r.suggestion!.label,
                        r.datawaveCop,
                      )
                    }
                  >
                    Confirmar sugerido
                  </Button>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <select
                  aria-label="Seleccionar registro editorial para vincular"
                  value={selVal}
                  onChange={(e) =>
                    setManualSelection((prev) => ({
                      ...prev,
                      [r.poNumber]: e.target.value,
                    }))
                  }
                  className="h-8 w-full sm:max-w-[210px] min-w-0 rounded-md border border-border bg-surface px-2 text-xs text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Seleccionar APC / Libro / Bolsa...</option>
                  {linkableEntities.map((ent) => (
                    <option
                      key={`${ent.module}:${ent.id}`}
                      value={`${ent.module}::${ent.id}::${ent.label}`}
                    >
                      {ent.label}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  aria-label="Vincular orden de compra"
                  loading={isSaving}
                  disabled={!selVal || isSaving}
                  leftIcon={<Link2 className="size-4" aria-hidden="true" />}
                  className="w-full sm:w-auto shrink-0"
                  onClick={() => {
                    const [mod, id, ...rest] = selVal.split('::');
                    void handleLinkPo(r.poNumber, mod, id, rest.join('::'), r.datawaveCop);
                  }}
                >
                  Vincular
                </Button>
              </div>
            </div>
          );
        },
      },
    ],
    [canEdit, handleLinkPo, linkableEntities, manualSelection, savingPo],
  );

  const conciliadasColumns = useMemo<ColumnDef<ConciliadaRow>[]>(() => {
    const cols: ColumnDef<ConciliadaRow>[] = [
      {
        id: 'orden',
        header: 'OC DataWave',
        accessorFn: (r) =>
          `${r.poNumber} ${r.date || r.year} ${r.providerName} ${r.linkedLabel} ${r.linkedModule}`,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="sm:whitespace-nowrap">
              <div className="font-mono text-xs font-semibold tabular-nums text-fg">
                OC {r.poNumber}
              </div>
              <div className="font-mono text-[11px] tabular-nums text-fg-muted">
                {r.date || r.year}
              </div>
            </div>
          );
        },
      },
      {
        id: 'modulo',
        header: 'Módulo',
        accessorFn: (r) => r.linkedModule,
        cell: ({ row }) => (
          <Badge tone={getLineBadgeTone(row.original.linkedModule)} size="sm">
            {row.original.linkedModule}
          </Badge>
        ),
      },
      {
        id: 'proveedor',
        header: 'Proveedor',
        accessorFn: (r) => r.providerName,
        cell: ({ row }) => (
          <div
            className="min-w-0 max-w-[220px] font-medium text-fg break-words sm:truncate"
            title={row.original.providerName}
          >
            {row.original.providerName}
          </div>
        ),
      },
      {
        id: 'expediente',
        header: 'Expediente vinculado',
        accessorFn: (r) => r.linkedLabel,
        cell: ({ row }) => (
          <div
            className="min-w-0 max-w-xs text-xs text-fg-muted tabular-nums break-words line-clamp-2"
            title={row.original.linkedLabel}
          >
            {row.original.linkedLabel}
          </div>
        ),
      },
      {
        id: 'datawave_cop',
        header: 'DataWave (COP)',
        accessorFn: (r) => r.datawaveCop,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs font-semibold tabular-nums text-fg sm:whitespace-nowrap">
            {formatCOP(row.original.datawaveCop)}
          </div>
        ),
      },
      {
        id: 'modulo_cop',
        header: 'Módulo (COP)',
        accessorFn: (r) => r.moduleCop,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs font-semibold tabular-nums text-fg sm:whitespace-nowrap">
            {formatCOP(row.original.moduleCop)}
          </div>
        ),
      },
      {
        id: 'diferencia',
        header: 'Dif. TRM / Ret.',
        accessorFn: (r) => Math.abs(r.diffPct || 0),
        cell: ({ row }) => {
          const r = row.original;
          const diffTone =
            r.diffCop === 0
              ? 'success'
              : r.diffPct > 10
                ? 'danger'
                : r.diffPct > 3
                  ? 'warning'
                  : 'neutral';
          return (
            <div className="text-right tabular-nums sm:whitespace-nowrap">
              <Badge tone={diffTone} size="sm" className="font-mono tabular-nums">
                {r.diffCop === 0 ? 'Exacta (0%)' : `${formatCOP(r.diffCop)} (${r.diffPct}%)`}
              </Badge>
            </div>
          );
        },
      },
    ];

    if (canEdit) {
      cols.push({
        id: 'accion',
        header: 'Acción',
        enableSorting: false,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="text-right sm:whitespace-nowrap">
              {r.matchMode === 'verificado' ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  loading={savingPo === r.poNumber}
                  disabled={savingPo === r.poNumber}
                  aria-label={`Liberar vínculo manual de la orden de compra ${r.poNumber}`}
                  leftIcon={<Unlink className="size-4" aria-hidden="true" />}
                  onClick={() => void handleUnlinkPo(r.poNumber)}
                  className="text-danger hover:bg-danger-soft hover:text-danger"
                >
                  Desvincular
                </Button>
              ) : (
                <Badge tone="success" size="sm">
                  Automático
                </Badge>
              )}
            </div>
          );
        },
      });
    }

    return cols;
  }, [canEdit, handleUnlinkPo, savingPo]);

  const expSinOcColumns = useMemo<ColumnDef<ExpedienteSinOcRow>[]>(
    () => [
      {
        id: 'vigencia',
        header: 'Vigencia / Estado',
        accessorFn: (r) => `${r.year} ${r.code}`,
        cell: ({ row }) => {
          const r = row.original;
          const hasTypedPo = r.code.toLowerCase().includes('digitada');
          return (
            <div className="sm:whitespace-nowrap">
              <div className="font-mono text-xs font-semibold tabular-nums text-fg mb-1">
                {r.year}
              </div>
              <Badge
                tone={hasTypedPo ? 'warning' : 'neutral'}
                size="sm"
                className="font-mono tabular-nums"
              >
                {r.code}
              </Badge>
            </div>
          );
        },
      },
      {
        id: 'investigador',
        header: 'Investigador / Facultad',
        accessorFn: (r) =>
          `${r.owner} ${r.faculty || ''} ${r.title} ${r.provider || ''} ${r.code}`,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0 max-w-[230px]">
              <div className="font-medium text-fg break-words sm:truncate" title={r.owner}>
                {r.owner}
              </div>
              {r.faculty && (
                <div
                  className="text-xs text-fg-muted break-words sm:truncate"
                  title={r.faculty}
                >
                  {r.faculty}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'articulo',
        header: 'Artículo / Editorial',
        accessorFn: (r) => r.title,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0 max-w-sm">
              <div className="font-medium text-fg break-words line-clamp-2" title={r.title}>
                {r.title}
              </div>
              {r.provider && (
                <div
                  className="text-xs text-fg-muted break-words sm:truncate"
                  title={r.provider}
                >
                  {r.provider}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'divisa',
        header: 'Divisa original',
        accessorFn: (r) => r.currencyLabel,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs font-medium tabular-nums text-fg-muted sm:whitespace-nowrap">
            {row.original.currencyLabel}
          </div>
        ),
      },
      {
        id: 'pagado_cop',
        header: 'Pagado (COP)',
        accessorFn: (r) => r.amountCop,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs font-semibold tabular-nums text-fg sm:whitespace-nowrap">
            {formatCOP(row.original.amountCop)}
          </div>
        ),
      },
    ],
    [],
  );

  const exportReconciliationExcel = async () => {
    if (!data) {
      toast.error('No hay datos cargados para exportar.');
      return;
    }
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filteredConciliadas), 'OC_Conciliadas');
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(filteredOcSinExp),
        'OC_DataWave_Sin_Expediente',
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(filteredExpSinOc),
        'Pagos_Sin_OC_DataWave',
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(filteredFxDiff),
        'Diferencias_TRM_Retencion',
      );
      const fileName = `Conciliacion_DataWave_Publicaciones_${new Date().toISOString().slice(0, 10)}.xlsx`;
      const periodLabel =
        selectedYearFilter === 'ALL'
          ? 'Histórico completo'
          : `Vigencia ${selectedYearFilter}`;
      const lineLabel =
        lineFilter === 'ALL' ? 'Todas las líneas' : `Línea ${lineFilter}`;
      await downloadStyledInstitutionalWorkbook(wb, fileName, {
        reportTitle: 'Conciliación Contable DataWave y Auditoría Cambiaria TRM',
        subtitle: `${periodLabel} · ${lineLabel}`,
        includeBanner: true,
      });
      logExportDownload({
        moduleKey: 'finances',
        fileName,
        rowCount:
          filteredConciliadas.length +
          filteredOcSinExp.length +
          filteredExpSinOc.length +
          filteredFxDiff.length,
        exportFormat: 'xlsx',
        filterSummary: `Conciliación DataWave · ${periodLabel} · ${lineLabel}`,
      });
      toast.success('Reporte Excel de conciliación descargado.');
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'No fue posible generar el archivo Excel.';
      toast.error(message);
    }
  };

  if (loading && !data) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-live="polite"
        className="space-y-5"
      >
        <span className="sr-only">
          Cruzando órdenes de compra DataWave con APC, libros, ENAGO y TRM oficial...
        </span>

        <Card className="rounded-xl">
          <CardContent className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 px-5 py-4">
            <div className="space-y-2.5 flex-1">
              <Skeleton className="h-3.5 w-64" />
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-3 sm:gap-4">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-5 w-28" />
                <Skeleton className="h-5 w-28" />
                <Skeleton className="h-5 w-28" />
              </div>
              <Skeleton className="h-3.5 w-56" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-8 w-40" />
              <Skeleton className="h-8 w-48" />
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-border bg-border shadow-xs">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="bg-surface px-5 py-4 space-y-2">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-7 w-20" />
              <Skeleton className="h-3.5 w-36" />
            </div>
          ))}
        </div>

        <Card className="rounded-xl">
          <CardContent className="px-4 py-4 sm:px-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2">
              <Skeleton className="h-8 w-64" />
              <Skeleton className="h-9 w-full sm:w-64" />
            </div>
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-11 w-full" />
            ))}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error && !data) {
    return (
      <MetrikErrorState
        title="Error al cargar la conciliación contable"
        message={error}
        onRetry={loadReconciliation}
      />
    );
  }

  const trm = data?.trm;
  const hasActiveFilters = lineFilter !== 'ALL';
  const activeConciliadasRows = subView === 'conciliadas' ? filteredConciliadas : filteredFxDiff;

  const kpiItems: MetrikKpiItem[] = [
    {
      id: 'oc_sin_exp',
      label: 'OC sin Expediente',
      value: filteredOcSinExp.length.toLocaleString('es-CO'),
      hint: `${formatCOP(totalOcSinExpCop)} por vincular`,
      badge: {
        text: filteredOcSinExp.length > 0 ? 'Pendiente' : 'Al día',
        tone: filteredOcSinExp.length > 0 ? 'warning' : 'success',
      },
      icon: <AlertTriangle className="size-4" aria-hidden="true" />,
      active: subView === 'oc_sin_exp',
      onClick: () => handleSelectSubView('oc_sin_exp'),
    },
    {
      id: 'conciliadas',
      label: 'OC Conciliadas',
      value: filteredConciliadas.length.toLocaleString('es-CO'),
      hint: `${formatCOP(totalConciliadasCop)} cruzados`,
      badge: {
        text: 'Cruzado',
        tone: 'success',
      },
      icon: <CheckCircle2 className="size-4" aria-hidden="true" />,
      active: subView === 'conciliadas',
      onClick: () => handleSelectSubView('conciliadas'),
    },
    {
      id: 'exp_sin_oc',
      label: 'Pagos sin OC',
      value: filteredExpSinOc.length.toLocaleString('es-CO'),
      hint: `${formatCOP(totalExpSinOcCop)} en APC 2024–2026`,
      badge: {
        text: 'APC',
        tone: 'info',
      },
      icon: <Link2 className="size-4" aria-hidden="true" />,
      active: subView === 'exp_sin_oc',
      onClick: () => handleSelectSubView('exp_sin_oc'),
    },
    {
      id: 'fx_diff',
      label: 'Diferencia TRM / Retención',
      value: filteredFxDiff.length.toLocaleString('es-CO'),
      hint: 'Desviación > 3% (giro vs factura)',
      badge: {
        text: filteredFxDiff.length > 0 ? '> 3%' : '0%',
        tone: filteredFxDiff.length > 0 ? 'warning' : 'neutral',
      },
      icon: <ArrowRightLeft className="size-4" aria-hidden="true" />,
      active: subView === 'fx_diff',
      onClick: () => handleSelectSubView('fx_diff'),
    },
  ];

  return (
    <div className="space-y-5 min-w-0">
      {error && (
        <MetrikErrorState
          title="No se pudo actualizar la vista de conciliación"
          message={error}
          onRetry={loadReconciliation}
        />
      )}

      {/* Franja TRM Oficial Superfinanciera */}
      {trm && (
        <Card className="rounded-xl">
          <CardContent className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 px-4 py-4 sm:px-5">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <DollarSign className="size-4 text-primary shrink-0" aria-hidden="true" />
                <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Tasa Representativa del Mercado · Superfinanciera (Datos Abiertos Colombia)
                </span>
                <Badge tone="success" size="sm" dot>
                  Oficial
                </Badge>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-x-5 gap-y-2">
                <div className="flex items-baseline gap-1.5 min-w-0">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-fg-subtle">
                    USD
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-fg truncate">
                    $
                    {Number(trm.usdCop || 0).toLocaleString('es-CO', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{' '}
                    COP
                  </span>
                </div>

                <span className="hidden sm:inline text-border" aria-hidden="true">
                  |
                </span>

                <div className="flex items-baseline gap-1.5 min-w-0">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-fg-subtle">
                    EUR
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-fg truncate">
                    ${Number(trm.eurCop || 0).toLocaleString('es-CO')} COP
                  </span>
                </div>

                <span className="hidden sm:inline text-border" aria-hidden="true">
                  |
                </span>

                <div className="flex items-baseline gap-1.5 min-w-0">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-fg-subtle">
                    GBP
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-fg truncate">
                    ${Number(trm.gbpCop || 0).toLocaleString('es-CO')} COP
                  </span>
                </div>

                <span className="hidden sm:inline text-border" aria-hidden="true">
                  |
                </span>

                <div className="flex items-baseline gap-1.5 min-w-0">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-fg-subtle">
                    CHF
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-fg truncate">
                    ${Number(trm.chfCop || 0).toLocaleString('es-CO')} COP
                  </span>
                </div>
              </div>

              <p className="text-xs text-fg-muted tabular-nums">
                Vigencia oficial: <span className="font-medium text-fg">{trm.vigenciaDesde}</span>{' '}
                al <span className="font-medium text-fg">{trm.vigenciaHasta}</span>
              </p>
            </div>

            <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={refreshingTrm}
                leftIcon={<RefreshCw className="size-4" aria-hidden="true" />}
                onClick={handleRefreshOfficialTrm}
              >
                {refreshingTrm ? 'Consultando Superfinanciera...' : 'Sincronizar TRM hoy'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<Download className="size-4" aria-hidden="true" />}
                onClick={exportReconciliationExcel}
              >
                Exportar conciliación (.xlsx)
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Selector de 4 vistas KPI accesible */}
      <MetrikKpiStrip columns={4} items={kpiItems} />

      {/* Tira compacta deslizable de filtro por línea editorial */}
      <Card className="rounded-xl">
        <CardContent className="px-4 py-3 sm:px-5">
          <div
            role="group"
            aria-label="Filtrar por línea editorial"
            className="w-full max-w-full overflow-x-auto flex sm:flex-wrap items-center gap-1.5 pb-0.5 [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {LINE_FILTER_OPTIONS.map((opt) => (
              <Button
                key={opt.value}
                type="button"
                size="sm"
                variant={lineFilter === opt.value ? 'primary' : 'outline'}
                aria-pressed={lineFilter === opt.value}
                onClick={() => handleLineFilterChange(opt.value)}
                className="shrink-0"
              >
                {opt.label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Sub-vista 1: OC sin Expediente */}
      {subView === 'oc_sin_exp' && (
        <MetrikSectionCard
          eyebrow="Cruce DataWave · Pendientes"
          title="Órdenes de compra en DataWave pendientes de vincular a expediente"
          description="Asigna el registro editorial correspondiente (APC, libro o bolsa ENAGO) para cerrar la trazabilidad contable."
          contentClassName="px-4 pb-4 sm:px-5 sm:pb-5"
          actions={
            <Badge
              tone={filteredOcSinExp.length > 0 ? 'warning' : 'success'}
              size="sm"
              className="font-mono tabular-nums"
            >
              {filteredOcSinExp.length.toLocaleString('es-CO')} registros
            </Badge>
          }
        >
          <MetrikDataTable
            resetKey={`oc-sin-exp-${lineFilter}-${selectedYearFilter}`}
            columns={ocSinExpColumns}
            data={filteredOcSinExp}
            filterColumn="orden"
            filterPlaceholder="Filtrar N.° OC, proveedor o concepto..."
            pageSize={15}
            emptyIcon={<CheckCircle2 className="size-6 text-primary" aria-hidden="true" />}
            emptyTitle="Todas las órdenes filtradas están conciliadas"
            emptyDescription="No existen órdenes de compra en DataWave pendientes de vincular para los criterios actuales."
            onClearFilters={hasActiveFilters ? handleResetFilters : undefined}
            clearFiltersLabel="Limpiar filtro de línea"
          />
        </MetrikSectionCard>
      )}

      {/* Sub-vistas 2 y 4: OC Conciliadas y Diferencias TRM / Retención */}
      {(subView === 'conciliadas' || subView === 'fx_diff') && (
        <MetrikSectionCard
          eyebrow={
            subView === 'conciliadas'
              ? 'Cruce DataWave · Conciliadas'
              : 'Auditoría Cambiaria · Desviación > 3%'
          }
          title={
            subView === 'conciliadas'
              ? 'Órdenes de compra conciliadas con expediente editorial'
              : 'Diferencias cambiarias y retenciones superiores al 3%'
          }
          description={
            subView === 'conciliadas'
              ? 'Comparativo entre el valor ejecutado en DataWave y el monto registrado en el módulo operativo.'
              : 'Órdenes conciliadas cuya diferencia entre giro contable y factura supera el 3% y $150.000 COP.'
          }
          contentClassName="px-4 pb-4 sm:px-5 sm:pb-5"
          actions={
            <Badge
              tone={
                subView === 'conciliadas'
                  ? 'success'
                  : activeConciliadasRows.length > 0
                    ? 'warning'
                    : 'neutral'
              }
              size="sm"
              className="font-mono tabular-nums"
            >
              {activeConciliadasRows.length.toLocaleString('es-CO')} registros
            </Badge>
          }
        >
          <MetrikDataTable
            resetKey={`${subView}-${lineFilter}-${selectedYearFilter}`}
            columns={conciliadasColumns}
            data={activeConciliadasRows}
            filterColumn="orden"
            filterPlaceholder="Filtrar OC, proveedor u obra vinculada..."
            pageSize={15}
            emptyIcon={
              subView === 'conciliadas' ? (
                <Link2 className="size-6 text-fg-subtle" aria-hidden="true" />
              ) : (
                <ArrowRightLeft className="size-6 text-fg-subtle" aria-hidden="true" />
              )
            }
            emptyTitle={
              subView === 'conciliadas'
                ? 'Sin órdenes conciliadas para este filtro'
                : 'Sin diferencias cambiarias relevantes'
            }
            emptyDescription={
              subView === 'conciliadas'
                ? 'No se encontraron órdenes de compra conciliadas para la línea o vigencia seleccionada.'
                : 'Ninguna orden conciliada presenta desviaciones superiores al 3% con los filtros aplicados.'
            }
            onClearFilters={hasActiveFilters ? handleResetFilters : undefined}
            clearFiltersLabel="Limpiar filtro de línea"
          />
        </MetrikSectionCard>
      )}

      {/* Sub-vista 3: Pagos APC sin OC DataWave */}
      {subView === 'exp_sin_oc' && (
        <MetrikSectionCard
          eyebrow="Auditoría APC · 2024–2026"
          title="Pagos APC sin orden de compra DataWave cruzada"
          description="Artículos pagados o atendidos cuyo número de orden de compra aún no registra cruce automático con DataWave."
          contentClassName="px-4 pb-4 sm:px-5 sm:pb-5"
          actions={
            <Badge tone="info" size="sm" className="font-mono tabular-nums">
              {filteredExpSinOc.length.toLocaleString('es-CO')} registros
            </Badge>
          }
        >
          <MetrikDataTable
            resetKey={`exp-sin-oc-${lineFilter}-${selectedYearFilter}`}
            columns={expSinOcColumns}
            data={filteredExpSinOc}
            filterColumn="investigador"
            filterPlaceholder="Filtrar investigador, facultad o artículo..."
            pageSize={15}
            emptyIcon={<CheckCircle2 className="size-6 text-primary" aria-hidden="true" />}
            emptyTitle="Sin pagos APC pendientes de orden de compra"
            emptyDescription="No se encontraron expedientes APC sin orden de compra DataWave para los filtros actuales."
            onClearFilters={hasActiveFilters ? handleResetFilters : undefined}
            clearFiltersLabel="Limpiar filtro de línea"
          />
        </MetrikSectionCard>
      )}
    </div>
  );
}
