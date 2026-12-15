'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  XOctagon,
  CheckCircle2,
  Download,
  RefreshCw,
  ExternalLink,
  BookOpen,
  Layers,
  FileText,
  Check,
  SlidersHorizontal,
  Award,
} from 'lucide-react';
import { useAuth, type Role } from '@/contexts/AuthContext';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  Label,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  type MetrikChipFilterItem,
  MetrikErrorState,
  MetrikKpiStrip,
  type MetrikKpiItem,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikResponsiveSheet,
  MetrikSectionCard,
  MetrikSegmentedBar,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Switch,
  cn,
  toast,
  type MetrikBadgeTone,
} from '@/components/ui/metrik-patterns';

export type AuditProductKind = 'ALL' | 'LIBRO' | 'CAPITULO' | 'ARTICULO_SCOPUS';
type ConcreteProductKind = Exclude<AuditProductKind, 'ALL'>;
type SemaphoreStatus = 'LISTO_METRIK' | 'RIESGO_SUBSANABLE' | 'BLOQUEO_EXISTENCIA';
type SemaphoreFilter = 'ALL' | SemaphoreStatus;
type ManualToggleField =
  | 'peerReviewVerified'
  | 'legalDepositVerified'
  | 'fundingCreditVerified'
  | 'affiliationVerified'
  | 'metrikReadyOverride';

interface AuditChecks {
  isbnOrDoi: boolean;
  camlibroOrJournal: boolean;
  bongaOrDeposit: boolean;
  peerReview: boolean;
  fundingCredit: boolean;
  affiliation: boolean;
}

interface ManualAuditFlags {
  peerReviewVerified: boolean;
  legalDepositVerified: boolean;
  fundingCreditVerified: boolean;
  affiliationVerified: boolean;
  metrikReadyOverride: boolean;
  auditorNotes?: string;
  updatedBy?: string | null;
}

interface AuditedProduct {
  productKey: string;
  kind: ConcreteProductKind;
  code: string;
  title: string;
  authors: string;
  faculty: string;
  groupCode: string | null;
  year: number;
  targetTier: string;
  identifier: string;
  url: string | null;
  semaphore: SemaphoreStatus;
  blockers: string[];
  warnings: string[];
  checks: AuditChecks;
  manual: ManualAuditFlags;
}

export interface MincienciasPreventiveAuditorProps {
  defaultKind?: AuditProductKind;
}

const VERIFIER_ROLES = new Set<Role>([
  'admin',
  'director',
  'editor_libros',
  'coord_proyectos',
  'apoyo_metrik',
]);

const SEMAPHORE_WEIGHT: Record<SemaphoreStatus, number> = {
  BLOQUEO_EXISTENCIA: 0,
  RIESGO_SUBSANABLE: 1,
  LISTO_METRIK: 2,
};

const SEMAPHORE_META: Record<
  SemaphoreStatus,
  {
    label: string;
    shortLabel: string;
    tone: MetrikBadgeTone;
    alertTone: 'success' | 'warning' | 'danger';
  }
> = {
  LISTO_METRIK: {
    label: 'Listo para Metri-K',
    shortLabel: 'Listo Metri-K',
    tone: 'success',
    alertTone: 'success',
  },
  RIESGO_SUBSANABLE: {
    label: 'Riesgo subsanable (Calidad)',
    shortLabel: 'Subsanable',
    tone: 'warning',
    alertTone: 'warning',
  },
  BLOQUEO_EXISTENCIA: {
    label: 'Bloqueo de existencia',
    shortLabel: 'Bloqueo Exist.',
    tone: 'danger',
    alertTone: 'danger',
  },
};

const KIND_LABELS: Record<ConcreteProductKind, string> = {
  LIBRO: 'Libro de investigación',
  CAPITULO: 'Capítulo de libro',
  ARTICULO_SCOPUS: 'Artículo Scopus',
};

export default function MincienciasPreventiveAuditor({
  defaultKind = 'ALL',
}: MincienciasPreventiveAuditorProps) {
  const { profile } = useAuth();
  const canVerify = Boolean(profile?.role && VERIFIER_ROLES.has(profile.role));

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [products, setProducts] = useState<AuditedProduct[]>([]);
  const [kindFilter, setKindFilter] = useState<AuditProductKind>(defaultKind);
  const [semaphoreFilter, setSemaphoreFilter] = useState<SemaphoreFilter>('ALL');
  const [facultyFilter, setFacultyFilter] = useState<string>('ALL');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [detailKey, setDetailKey] = useState<string | null>(null);

  const loadAudit = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetch('/api/minciencias-audit', { cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = json?.error || 'No se pudo cargar la auditoría preventiva Minciencias.';
        setError(msg);
        if (isManualRefresh) toast.error(msg);
        return;
      }
      setProducts(Array.isArray(json?.products) ? (json.products as AuditedProduct[]) : []);
      if (isManualRefresh) {
        toast.success('Catálogo re-evaluado frente a reglas de Existencia y Calidad Minciencias.');
      }
    } catch {
      const msg = 'Error de red al consultar el motor de auditoría Minciencias.';
      setError(msg);
      if (isManualRefresh) toast.error(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadAudit(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadAudit]);

  const { faculties, years } = useMemo(() => {
    const facSet = new Set<string>();
    const yrSet = new Set<number>();
    for (const p of products) {
      if (p.faculty) facSet.add(p.faculty);
      if (p.year) yrSet.add(Number(p.year));
    }
    return {
      faculties: Array.from(facSet).sort((a, b) => a.localeCompare(b, 'es')),
      years: Array.from(yrSet).sort((a, b) => b - a),
    };
  }, [products]);

  // Una sola pasada para alcance por facultad/año + conteos por tipología
  const { scopedByFacultyAndYear, kindCounts } = useMemo(() => {
    const scoped: AuditedProduct[] = [];
    const counts: Record<AuditProductKind, number> = {
      ALL: 0,
      LIBRO: 0,
      CAPITULO: 0,
      ARTICULO_SCOPUS: 0,
    };

    for (const p of products) {
      if (facultyFilter !== 'ALL' && p.faculty !== facultyFilter) continue;
      if (yearFilter !== 'ALL' && String(p.year) !== yearFilter) continue;
      scoped.push(p);
      counts.ALL += 1;
      counts[p.kind] += 1;
    }

    return { scopedByFacultyAndYear: scoped, kindCounts: counts };
  }, [products, facultyFilter, yearFilter]);

  // Base filtrada por tipología + facultad + año para KPIs del semáforo en 1 sola pasada
  const { baseFiltered, kpis } = useMemo(() => {
    const list: AuditedProduct[] = [];
    let ready = 0;
    let warn = 0;
    let block = 0;

    for (const p of scopedByFacultyAndYear) {
      if (kindFilter !== 'ALL' && p.kind !== kindFilter) continue;
      list.push(p);
      if (p.semaphore === 'LISTO_METRIK') ready += 1;
      else if (p.semaphore === 'RIESGO_SUBSANABLE') warn += 1;
      else block += 1;
    }

    const total = list.length;
    const pct = total > 0 ? Math.round((ready / total) * 100) : 100;
    const warnPct = total > 0 ? Math.round((warn / total) * 100) : 0;
    const blockPct = total > 0 ? Math.round((block / total) * 100) : 0;

    return {
      baseFiltered: list,
      kpis: { total, ready, warn, block, pct, warnPct, blockPct },
    };
  }, [scopedByFacultyAndYear, kindFilter]);

  const tableRows = useMemo(() => {
    if (semaphoreFilter === 'ALL') return baseFiltered;
    return baseFiltered.filter((p) => p.semaphore === semaphoreFilter);
  }, [baseFiltered, semaphoreFilter]);

  const selectedProduct = useMemo(
    () => (detailKey ? products.find((p) => p.productKey === detailKey) ?? null : null),
    [products, detailKey],
  );

  const toggleManualFlag = useCallback(
    async (p: AuditedProduct, field: ManualToggleField) => {
      if (!canVerify) return;
      setSavingKey(p.productKey);
      const nextManual = {
        ...p.manual,
        [field]: !p.manual[field],
      };
      try {
        const res = await fetch('/api/minciencias-audit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productKey: p.productKey,
            productKind: p.kind,
            targetTier: p.targetTier,
            ...nextManual,
          }),
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => null);
          toast.error(errJson?.error || 'No se pudo actualizar la validación del producto.');
          return;
        }
        toast.success('Validación de auditoría Minciencias actualizada.');
        await loadAudit(true);
      } catch {
        toast.error('Error de conexión al guardar la validación.');
      } finally {
        setSavingKey(null);
      }
    },
    [canVerify, loadAudit],
  );

  const handleExportMetrikExcel = useCallback(async () => {
    if (tableRows.length === 0) {
      toast.error('No hay registros en el filtro actual para exportar.');
      return;
    }
    setExportingExcel(true);
    try {
      const XLSX = await import('xlsx');
      const rows = tableRows.map((p) => ({
        Tipologia: p.kind,
        Categoria_Objetivo_Minciencias: p.targetTier,
        Semaforo_Convocatoria: p.semaphore,
        Ano: p.year,
        Codigo: p.code,
        Identificador_ISBN_DOI: p.identifier,
        Titulo_Producto: p.title,
        Autores_Unisimon: p.authors,
        Facultad: p.faculty,
        Bloqueos_Existencia: (p.blockers || []).join(' | ') || 'Ninguno',
        Alertas_Subsanables_Calidad: (p.warnings || []).join(' | ') || 'Ninguna',
        Aval_Manual_MetriK: p.manual?.metrikReadyOverride ? 'SI' : 'NO',
        Enlace_Repositorio_DOI: p.url || '',
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Auditoria_Minciencias_MetriK');
      const filterParts: string[] = [];
      if (kindFilter !== 'ALL') filterParts.push(KIND_LABELS[kindFilter]);
      if (semaphoreFilter !== 'ALL') filterParts.push(SEMAPHORE_META[semaphoreFilter].label);
      if (facultyFilter !== 'ALL') filterParts.push(facultyFilter);
      if (yearFilter !== 'ALL') filterParts.push(`Año ${yearFilter}`);
      await downloadStyledInstitutionalWorkbook(
        wb,
        `Auditor_Preventivo_Minciencias_MetriK_${new Date().toISOString().slice(0, 10)}.xlsx`,
        {
          reportTitle: 'Auditor Preventivo Convocatoria Minciencias — Semáforo Pre-Corte',
          subtitle:
            filterParts.length > 0
              ? filterParts.join(' · ')
              : 'Todos los productos bibliográficos evaluados',
          includeBanner: true,
        },
      );
      toast.success('Matriz preventiva Minciencias exportada a Excel.');
    } catch {
      toast.error('No fue posible generar el archivo Excel.');
    } finally {
      setExportingExcel(false);
    }
  }, [tableRows, kindFilter, semaphoreFilter, facultyFilter, yearFilter]);

  const hasActiveFilters =
    kindFilter !== defaultKind ||
    semaphoreFilter !== 'ALL' ||
    facultyFilter !== 'ALL' ||
    yearFilter !== 'ALL';

  const handleResetFilters = useCallback(() => {
    setKindFilter(defaultKind);
    setSemaphoreFilter('ALL');
    setFacultyFilter('ALL');
    setYearFilter('ALL');
  }, [defaultKind]);

  const searchAuditRow = useCallback((p: AuditedProduct, q: string) => {
    const hay = `${p.code} ${p.title} ${p.authors} ${p.identifier} ${p.faculty} ${p.targetTier}`.toLowerCase();
    return hay.includes(q);
  }, []);

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'auditados',
        label: 'Productos Auditados',
        value: kpis.total.toLocaleString('es-CO'),
        hint: `Índice de alistamiento: ${kpis.pct}%`,
        icon: <ShieldCheck aria-hidden="true" />,
        active: semaphoreFilter === 'ALL',
        onClick: () => setSemaphoreFilter('ALL'),
      },
      {
        id: 'listos',
        label: 'Listos para Metri-K',
        value: kpis.ready.toLocaleString('es-CO'),
        hint: 'Existencia y calidad verificadas',
        badge: { text: `${kpis.pct}%`, tone: 'success' },
        icon: <CheckCircle2 aria-hidden="true" />,
        active: semaphoreFilter === 'LISTO_METRIK',
        onClick: () =>
          setSemaphoreFilter((prev) => (prev === 'LISTO_METRIK' ? 'ALL' : 'LISTO_METRIK')),
      },
      {
        id: 'subsanables',
        label: 'Riesgo Subsanable',
        value: kpis.warn.toLocaleString('es-CO'),
        hint: 'Falta soporte Bonga, pares o crédito',
        badge: kpis.warn > 0 ? { text: `${kpis.warnPct}%`, tone: 'warning' } : undefined,
        icon: <AlertTriangle aria-hidden="true" />,
        active: semaphoreFilter === 'RIESGO_SUBSANABLE',
        onClick: () =>
          setSemaphoreFilter((prev) =>
            prev === 'RIESGO_SUBSANABLE' ? 'ALL' : 'RIESGO_SUBSANABLE',
          ),
      },
      {
        id: 'bloqueos',
        label: 'Bloqueo de Existencia',
        value: kpis.block.toLocaleString('es-CO'),
        hint: 'Sin ISBN / ISSN o sin autor vinculado',
        badge: kpis.block > 0 ? { text: `${kpis.blockPct}%`, tone: 'danger' } : undefined,
        icon: <XOctagon aria-hidden="true" />,
        active: semaphoreFilter === 'BLOQUEO_EXISTENCIA',
        onClick: () =>
          setSemaphoreFilter((prev) =>
            prev === 'BLOQUEO_EXISTENCIA' ? 'ALL' : 'BLOQUEO_EXISTENCIA',
          ),
      },
    ],
    [kpis, semaphoreFilter],
  );

  const kindChips = useMemo<MetrikChipFilterItem<AuditProductKind>[]>(
    () => [
      {
        value: 'ALL',
        label: 'Todos los productos',
        count: kindCounts.ALL.toLocaleString('es-CO'),
        icon: <ShieldCheck className="size-3.5" aria-hidden="true" />,
      },
      {
        value: 'LIBRO',
        label: 'Libros de investigación',
        count: kindCounts.LIBRO.toLocaleString('es-CO'),
        icon: <BookOpen className="size-3.5" aria-hidden="true" />,
      },
      {
        value: 'CAPITULO',
        label: 'Capítulos de libro',
        count: kindCounts.CAPITULO.toLocaleString('es-CO'),
        icon: <Layers className="size-3.5" aria-hidden="true" />,
      },
      {
        value: 'ARTICULO_SCOPUS',
        label: 'Artículos Scopus (2021–2026)',
        count: kindCounts.ARTICULO_SCOPUS.toLocaleString('es-CO'),
        icon: <FileText className="size-3.5" aria-hidden="true" />,
      },
    ],
    [kindCounts],
  );

  const readinessSegments = useMemo(
    () => [
      {
        id: 'ready',
        label: 'Listos para Metri-K',
        value: kpis.ready,
        tone: 'success' as const,
        detail: `${kpis.ready.toLocaleString('es-CO')} (${kpis.pct}%)`,
      },
      {
        id: 'warn',
        label: 'Riesgo subsanable',
        value: kpis.warn,
        tone: 'warning' as const,
        detail: `${kpis.warn.toLocaleString('es-CO')} (${kpis.warnPct}%)`,
      },
      {
        id: 'block',
        label: 'Bloqueo de existencia',
        value: kpis.block,
        tone: 'danger' as const,
        detail: `${kpis.block.toLocaleString('es-CO')} (${kpis.blockPct}%)`,
      },
    ],
    [kpis],
  );

  const columns = useMemo<ColumnDef<AuditedProduct>[]>(
    () => [
      {
        id: 'semaforo',
        header: 'Semáforo',
        accessorFn: (row) => SEMAPHORE_WEIGHT[row.semaphore],
        cell: ({ row }) => {
          const p = row.original;
          const meta = SEMAPHORE_META[p.semaphore];
          const StatusIcon =
            p.semaphore === 'LISTO_METRIK'
              ? CheckCircle2
              : p.semaphore === 'RIESGO_SUBSANABLE'
                ? AlertTriangle
                : XOctagon;
          return (
            <div className="space-y-1 min-w-0">
              <Badge tone={meta.tone} size="sm" className="inline-flex items-center gap-1">
                <StatusIcon className="size-3 shrink-0" aria-hidden="true" />
                <span>{meta.shortLabel}</span>
              </Badge>
              <div className="font-mono text-[11px] text-fg-muted">Meta: {p.targetTier}</div>
            </div>
          );
        },
      },
      {
        id: 'tipologia',
        header: 'Tipología',
        accessorFn: (row) => row.kind,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs font-semibold text-fg">{KIND_LABELS[p.kind]}</div>
              <div className="font-mono text-[11px] text-primary break-all">{p.identifier}</div>
            </div>
          );
        },
      },
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (row) => Number(row.year) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-fg sm:whitespace-nowrap">
            {row.original.year}
          </span>
        ),
      },
      {
        id: 'producto',
        header: 'Producto y Autores',
        accessorFn: (row) => row.title,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="min-w-0 sm:max-w-md space-y-1">
              <div className="text-sm font-semibold text-fg leading-snug break-words">
                {p.title}
              </div>
              <div className="text-xs text-fg-muted break-words">
                {p.authors} · <span className="text-fg-subtle">{p.faculty}</span>
              </div>
              {p.url ? (
                <a
                  href={p.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-info hover:underline"
                >
                  <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                  <span>Ver Bonga / DOI</span>
                </a>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'hallazgos',
        header: 'Hallazgos y Soportes',
        accessorFn: (row) => row.blockers.length * 100 + row.warnings.length,
        cell: ({ row }) => {
          const p = row.original;
          if (p.blockers.length === 0 && p.warnings.length === 0) {
            return (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
                <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                <span>Soportes en regla</span>
              </span>
            );
          }

          return (
            <div className="min-w-0 sm:max-w-xs space-y-1">
              {p.blockers.map((b, idx) => (
                <div
                  key={`b-${idx}`}
                  className="flex items-start gap-1.5 text-xs font-medium text-danger leading-snug"
                >
                  <XOctagon className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="break-words">{b}</span>
                </div>
              ))}
              {p.warnings.map((w, idx) => (
                <div
                  key={`w-${idx}`}
                  className="flex items-start gap-1.5 text-xs text-fg-muted leading-snug"
                >
                  <AlertTriangle className="size-3.5 shrink-0 mt-0.5 text-warning" aria-hidden="true" />
                  <span className="break-words">{w}</span>
                </div>
              ))}
            </div>
          );
        },
      },
      {
        id: 'subsanacion',
        header: 'Subsanación',
        enableSorting: false,
        cell: ({ row }) => {
          const p = row.original;
          const isSaving = savingKey === p.productKey;

          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center gap-1.5 min-w-0"
            >
              {p.kind !== 'ARTICULO_SCOPUS' ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant={p.checks.peerReview ? 'secondary' : 'outline'}
                    disabled={!canVerify || isSaving}
                    leftIcon={
                      p.checks.peerReview ? (
                        <Check className="size-3 text-success" aria-hidden="true" />
                      ) : undefined
                    }
                    onClick={() => void toggleManualFlag(p, 'peerReviewVerified')}
                    className={cn(
                      p.checks.peerReview && 'border-primary/40 bg-primary-soft/50 text-fg',
                    )}
                  >
                    Pares
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant={p.checks.bongaOrDeposit ? 'secondary' : 'outline'}
                    disabled={!canVerify || isSaving}
                    leftIcon={
                      p.checks.bongaOrDeposit ? (
                        <Check className="size-3 text-success" aria-hidden="true" />
                      ) : undefined
                    }
                    onClick={() => void toggleManualFlag(p, 'legalDepositVerified')}
                    className={cn(
                      p.checks.bongaOrDeposit && 'border-primary/40 bg-primary-soft/50 text-fg',
                    )}
                  >
                    Bonga/Dep.
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant={p.checks.fundingCredit ? 'secondary' : 'outline'}
                    disabled={!canVerify || isSaving}
                    leftIcon={
                      p.checks.fundingCredit ? (
                        <Check className="size-3 text-success" aria-hidden="true" />
                      ) : undefined
                    }
                    onClick={() => void toggleManualFlag(p, 'fundingCreditVerified')}
                    className={cn(
                      p.checks.fundingCredit && 'border-primary/40 bg-primary-soft/50 text-fg',
                    )}
                  >
                    Crédito
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant={p.checks.affiliation ? 'secondary' : 'outline'}
                  disabled={!canVerify || isSaving}
                  leftIcon={
                    p.checks.affiliation ? (
                      <Check className="size-3 text-success" aria-hidden="true" />
                    ) : undefined
                  }
                  onClick={() => void toggleManualFlag(p, 'affiliationVerified')}
                  className={cn(
                    p.checks.affiliation && 'border-primary/40 bg-primary-soft/50 text-fg',
                  )}
                >
                  Filiación AF-ID
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                variant={p.manual.metrikReadyOverride ? 'secondary' : 'outline'}
                disabled={!canVerify || isSaving}
                leftIcon={<Award className="size-3" aria-hidden="true" />}
                onClick={() => void toggleManualFlag(p, 'metrikReadyOverride')}
                className={cn(
                  p.manual.metrikReadyOverride &&
                    'border-primary bg-primary-soft text-teal-800 font-semibold',
                )}
              >
                {p.manual.metrikReadyOverride ? 'Avalado' : 'Avalar'}
              </Button>

              <Button
                type="button"
                size="sm"
                variant="ghost"
                leftIcon={<SlidersHorizontal className="size-3.5" aria-hidden="true" />}
                onClick={() => setDetailKey(p.productKey)}
              >
                Detalle
              </Button>
            </div>
          );
        },
      },
    ],
    [canVerify, savingKey, toggleManualFlag],
  );

  if (loading && products.length === 0) {
    return (
      <div className="metrik-scope w-full max-w-full min-w-0">
        <MetrikLoadingState kpiCount={4} rows={6} />
      </div>
    );
  }

  if (error && products.length === 0) {
    return (
      <div className="metrik-scope w-full max-w-full min-w-0">
        <MetrikErrorState
          title="No fue posible cargar la auditoría preventiva Minciencias"
          message={error}
          onRetry={() => void loadAudit(true)}
        />
      </div>
    );
  }

  const activeFilterParts: string[] = [];
  if (kindFilter !== 'ALL') activeFilterParts.push(KIND_LABELS[kindFilter]);
  if (semaphoreFilter !== 'ALL') activeFilterParts.push(SEMAPHORE_META[semaphoreFilter].label);
  if (facultyFilter !== 'ALL') activeFilterParts.push(facultyFilter);
  if (yearFilter !== 'ALL') activeFilterParts.push(`Año ${yearFilter}`);

  const resetTableKey = `${kindFilter}::${semaphoreFilter}::${facultyFilter}::${yearFilter}`;

  return (
    <div className="metrik-scope w-full max-w-full min-w-0 space-y-4 sm:space-y-5">
      <MetrikPageHeader
        eyebrow="Auditor Preventivo Convocatoria Minciencias"
        badgeText={`Alistamiento ${kpis.pct}%`}
        badgeTone={kpis.pct >= 80 ? 'success' : kpis.pct >= 50 ? 'warning' : 'danger'}
        title="Semáforo Pre-Corte de Productos Bibliográficos"
        description="Verifica antes de la ventana de medición cualquier libro, capítulo o artículo Scopus sin ISBN/ISSN, cruce Cámara del Libro, enlace Bonga, evaluación por pares externos, créditos de proyecto o filiación AF-ID Unisimón."
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={refreshing}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void loadAudit(true)}
            >
              Re-evaluar catálogo
            </Button>
            <MetrikNativeShareButton
              title="Auditor Preventivo Minciencias — SIGED Unisimón"
              text={`Semáforo Preventivo Minciencias: ${kpis.total.toLocaleString('es-CO')} productos auditados · ${kpis.ready.toLocaleString('es-CO')} listos (${kpis.pct}%) · ${kpis.warn.toLocaleString('es-CO')} subsanables · ${kpis.block.toLocaleString('es-CO')} con bloqueo.`}
              label="Compartir corte"
            />
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={exportingExcel}
              leftIcon={<Download aria-hidden="true" />}
              onClick={() => void handleExportMetrikExcel()}
            >
              Exportar Matriz (.xlsx)
            </Button>
          </>
        }
      />

      {/* ─── 4 KPIs INTERACTIVOS DEL SEMÁFORO ─── */}
      <MetrikKpiStrip columns={4} items={kpiItems} />

      {/* ─── BARRA PROPORCIONAL DE ALISTAMIENTO + FILTROS ─── */}
      <Card className="w-full max-w-full min-w-0 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
              Índice de Alistamiento Institucional Pre-Corte
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-fg">
              {kpis.ready.toLocaleString('es-CO')} / {kpis.total.toLocaleString('es-CO')} listos ({kpis.pct}%)
            </span>
          </div>
          <MetrikSegmentedBar
            segments={readinessSegments}
            ariaLabel="Distribución porcentual del semáforo preventivo Minciencias"
          />
        </div>

        <Separator />

        <div className="space-y-3 min-w-0">
          <MetrikChipFilterBar
            items={kindChips}
            value={kindFilter}
            onChange={setKindFilter}
            ariaLabel="Filtrar por tipología bibliográfica"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="minc-faculty-select" className="text-xs text-fg-muted">
                Unidad académica / Facultad
              </Label>
              <Select value={facultyFilter} onValueChange={setFacultyFilter}>
                <SelectTrigger id="minc-faculty-select" className="w-full min-w-0 [&>span]:truncate">
                  <SelectValue placeholder="Todas las facultades" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todas las facultades</SelectItem>
                  {faculties.map((f) => (
                    <SelectItem key={f} value={f}>
                      {f}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="minc-year-select" className="text-xs text-fg-muted">
                Año de publicación
              </Label>
              <Select value={yearFilter} onValueChange={setYearFilter}>
                <SelectTrigger id="minc-year-select" className="w-full min-w-0 [&>span]:truncate">
                  <SelectValue placeholder="Todos los años" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos los años</SelectItem>
                  {years.map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      Año {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </Card>

      <MetrikActiveFilterBar
        visible={hasActiveFilters}
        summary={
          <span>
            Mostrando <strong>{tableRows.length.toLocaleString('es-CO')}</strong> productos
            {activeFilterParts.length > 0 ? ` · ${activeFilterParts.join(' · ')}` : ''}
          </span>
        }
        onReset={handleResetFilters}
      />

      {/* ─── TABLA OPERATIVA DE AUDITORÍA Y SUBSANACIÓN ─── */}
      <MetrikSectionCard
        eyebrow="Matriz Operativa de Subsanación"
        title="Productos Evaluados por Reglas de Existencia y Calidad"
        description={
          canVerify
            ? 'Usa los controles rápidos o abre el detalle de cada producto para registrar soportes verificados de curaduría.'
            : 'Modo consulta: visualización del diagnóstico preventivo por producto bibliográfico.'
        }
      >
        <MetrikDataTable
          columns={columns}
          data={tableRows}
          pageSize={20}
          stackOnMobile
          resetKey={resetTableKey}
          searchFn={searchAuditRow}
          searchPlaceholder="Buscar título, ISBN, DOI, código o autor..."
          searchAriaLabel="Buscar productos en el auditor preventivo Minciencias"
          emptyTitle="No se encontraron productos con estos criterios"
          emptyDescription="Prueba ajustando el filtro de semáforo, tipología, facultad o año."
          onClearFilters={hasActiveFilters ? handleResetFilters : undefined}
        />
      </MetrikSectionCard>

      {/* ─── FICHA Y CHECKLIST TÁCTIL DE SUBSANACIÓN EN SHEET RESPONSIVE ─── */}
      <MetrikResponsiveSheet
        open={selectedProduct !== null}
        onOpenChange={(open) => {
          if (!open) setDetailKey(null);
        }}
        eyebrow={selectedProduct ? `${KIND_LABELS[selectedProduct.kind]} · Año ${selectedProduct.year}` : undefined}
        title={selectedProduct ? selectedProduct.title : 'Detalle de Auditoría'}
        description={
          selectedProduct
            ? `${selectedProduct.authors} · ${selectedProduct.faculty}`
            : undefined
        }
        desktopClassName="sm:max-w-xl"
      >
        {selectedProduct ? (
          <div className="space-y-4 min-w-0">
            <Alert tone={SEMAPHORE_META[selectedProduct.semaphore].alertTone}>
              <AlertTitle>{SEMAPHORE_META[selectedProduct.semaphore].label}</AlertTitle>
              <AlertDescription>
                Categoría objetivo Minciencias: <strong className="font-mono">{selectedProduct.targetTier}</strong> · Identificador:{' '}
                <strong className="font-mono break-all">{selectedProduct.identifier}</strong>
              </AlertDescription>
            </Alert>

            <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-fg-muted">Código interno / EID</span>
                <span className="font-mono font-semibold text-fg break-all">{selectedProduct.code}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-fg-muted">Unidad académica</span>
                <span className="font-medium text-fg text-right">{selectedProduct.faculty}</span>
              </div>
              {selectedProduct.groupCode ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-fg-muted">Grupo Scienti</span>
                  <span className="font-mono font-medium text-fg">{selectedProduct.groupCode}</span>
                </div>
              ) : null}
              {selectedProduct.url ? (
                <div className="pt-1">
                  <a
                    href={selectedProduct.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-info hover:underline"
                  >
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                    <span>Abrir evidencia en Repositorio Bonga / DOI</span>
                  </a>
                </div>
              ) : null}
            </div>

            {(selectedProduct.blockers.length > 0 || selectedProduct.warnings.length > 0) ? (
              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
                <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Hallazgos Detectados
                </div>
                {selectedProduct.blockers.map((b, idx) => (
                  <div key={`sb-${idx}`} className="flex items-start gap-2 text-xs font-medium text-danger">
                    <XOctagon className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{b}</span>
                  </div>
                ))}
                {selectedProduct.warnings.map((w, idx) => (
                  <div key={`sw-${idx}`} className="flex items-start gap-2 text-xs text-fg">
                    <AlertTriangle className="size-4 shrink-0 mt-0.5 text-warning" aria-hidden="true" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Checklist de Subsanación Manual
                </span>
                {!canVerify ? (
                  <Badge tone="neutral" size="sm">
                    Solo lectura
                  </Badge>
                ) : null}
              </div>

              {selectedProduct.kind !== 'ARTICULO_SCOPUS' ? (
                <>
                  <div className="flex items-center justify-between gap-3 py-1.5 border-b border-border">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-fg">Evaluación por pares externos</div>
                      <div className="text-xs text-fg-muted">
                        2 pares evaluadores o acta de comité editorial verificada
                      </div>
                    </div>
                    <Switch
                      checked={selectedProduct.checks.peerReview}
                      disabled={!canVerify || savingKey === selectedProduct.productKey}
                      onCheckedChange={() => void toggleManualFlag(selectedProduct, 'peerReviewVerified')}
                      aria-label="Verificar evaluación por pares externos"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 py-1.5 border-b border-border">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-fg">Repositorio Bonga / Depósito Legal</div>
                      <div className="text-xs text-fg-muted">
                        URL persistente, DOI o constancia de depósito legal
                      </div>
                    </div>
                    <Switch
                      checked={selectedProduct.checks.bongaOrDeposit}
                      disabled={!canVerify || savingKey === selectedProduct.productKey}
                      onCheckedChange={() => void toggleManualFlag(selectedProduct, 'legalDepositVerified')}
                      aria-label="Verificar repositorio Bonga o depósito legal"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 py-1.5 border-b border-border">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-fg">Créditos de proyecto / Aval</div>
                      <div className="text-xs text-fg-muted">
                        Certificado institucional de vinculación a proyecto de investigación
                      </div>
                    </div>
                    <Switch
                      checked={selectedProduct.checks.fundingCredit}
                      disabled={!canVerify || savingKey === selectedProduct.productKey}
                      onCheckedChange={() => void toggleManualFlag(selectedProduct, 'fundingCreditVerified')}
                      aria-label="Verificar certificado de créditos de proyecto"
                    />
                  </div>
                </>
              ) : null}

              <div className="flex items-center justify-between gap-3 py-1.5 border-b border-border">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-fg">Filiación institucional Unisimón</div>
                  <div className="text-xs text-fg-muted">
                    Autores vinculados con cédula / CvLAC y filiación AF-ID verificada
                  </div>
                </div>
                <Switch
                  checked={selectedProduct.checks.affiliation}
                  disabled={!canVerify || savingKey === selectedProduct.productKey}
                  onCheckedChange={() => void toggleManualFlag(selectedProduct, 'affiliationVerified')}
                  aria-label="Verificar filiación institucional Unisimón"
                />
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-fg">Aval directo para cargue Metri-K</div>
                  <div className="text-xs text-fg-muted">
                    Habilita el producto como listo tras validación integral del equipo auditor
                  </div>
                </div>
                <Switch
                  checked={selectedProduct.manual.metrikReadyOverride}
                  disabled={!canVerify || savingKey === selectedProduct.productKey}
                  onCheckedChange={() => void toggleManualFlag(selectedProduct, 'metrikReadyOverride')}
                  aria-label="Otorgar aval manual directo para Metri-K"
                />
              </div>
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </div>
  );
}
