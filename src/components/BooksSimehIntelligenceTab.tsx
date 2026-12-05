'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Globe,
  Download,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  Inbox,
  ExternalLink,
  FileCode2,
  Send,
} from 'lucide-react';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Badge,
  Button,
  Card,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  type MetrikChipFilterItem,
  MetrikErrorState,
  MetrikKpiStrip,
  type MetrikKpiItem,
  MetrikLoadingState,
  MetrikPageHeader,
  MetrikSectionCard,
  MetrikSegmentedBar,
  type MetrikSegmentItem,
  Separator,
  toast,
} from '@/components/ui/metrik-patterns';

export interface BooksSimehProps {
  canEdit: boolean;
  onCatalogChanged?: () => void;
}

type SimehFilterMode = 'all' | 'doab' | 'missing_doi' | 'missing_bonga' | 'minciencias_ok';

interface SimehSummary {
  totalBooks: number;
  avgMetadataScore: number;
  optimoCount: number;
  doabReadyCount: number;
  crossrefReadyCount: number;
  missingDoiCount: number;
  missingBongaCount: number;
  minciencias4of4Count: number;
  activeSubmissionsCount: number;
}

interface OmpSubmissionRow {
  id: string;
  submission_code: string;
  proposed_title: string;
  submission_type: string;
  project_name?: string | null;
  compilatio_pct?: number | null;
  researcher_name: string;
  faculty_name?: string | null;
  status: string;
  linked_book_id?: string | null;
}

interface SimehBookAuditRow {
  id: string;
  title: string;
  isbn?: string | null;
  year_published?: number | null;
  faculty_name?: string | null;
  status?: string | null;
  doi?: string | null;
  repository_url?: string | null;
  doabReady?: boolean;
  mincienciasReady?: boolean;
  mincienciasPillars: number;
  healthScore: number;
  missingFields: string[];
}

interface SimehIntelligencePayload {
  summary: SimehSummary;
  submissions?: OmpSubmissionRow[];
  booksAudit?: SimehBookAuditRow[];
}

const FILTER_LABELS: Record<SimehFilterMode, string> = {
  all: 'Todas las obras del catálogo',
  doab: 'Aptas DOAB Open Access',
  missing_doi: 'Publicadas sin DOI registrado',
  missing_bonga: 'Publicadas sin enlace Bonga',
  minciencias_ok: 'Blindaje Minciencias 4/4',
};

export default function BooksSimehIntelligenceTab({
  canEdit,
  onCatalogChanged,
}: BooksSimehProps) {
  const [data, setData] = useState<SimehIntelligencePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<SimehFilterMode>('all');
  const [actingId, setActingId] = useState<string | null>(null);

  const loadData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetch('/api/books-20?mode=catalog-intelligence', { cache: 'no-store' });
      if (!res.ok) {
        setError('No se pudo consultar la inteligencia de metadatos SIMEH / OMP.');
        return;
      }
      setData((await res.json()) as SimehIntelligencePayload);
      if (isManualRefresh) {
        toast.success('Auditoría ONIX 3.0, Crossref, DOAB y Bandeja OMP actualizada.');
      }
    } catch {
      setError('Error de red al consultar el motor de inteligencia editorial.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  const handleSubmissionAction = useCallback(
    async (submissionId: string, status: string, promoteToCatalog = false) => {
      setActingId(submissionId);
      try {
        const res = await fetch('/api/books-20', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_submission_status',
            submissionId,
            status,
            promoteToCatalog,
          }),
        });
        if (res.ok) {
          toast.success(
            promoteToCatalog
              ? 'Postulación aprobada e incorporada al catálogo de libros.'
              : 'Postulación enviada a evaluación por pares externos.',
          );
          await loadData(true);
          if (promoteToCatalog) onCatalogChanged?.();
        } else {
          toast.error('No fue posible actualizar el estado de la postulación OMP.');
        }
      } catch {
        toast.error('Error de red al actualizar la postulación OMP.');
      } finally {
        setActingId(null);
      }
    },
    [loadData, onCatalogChanged],
  );

  // Single-pass filter + score band aggregation
  const { filteredAudit, scoreBands } = useMemo(() => {
    const list = data?.booksAudit ?? [];
    const matched: SimehBookAuditRow[] = [];
    let optimal = 0;
    let medium = 0;
    let low = 0;

    for (const b of list) {
      if (b.healthScore >= 82) optimal += 1;
      else if (b.healthScore >= 55) medium += 1;
      else low += 1;

      if (filterMode === 'doab' && !b.doabReady) continue;
      if (filterMode === 'missing_doi' && (b.doi || b.status !== 'publicado')) continue;
      if (filterMode === 'missing_bonga' && (b.repository_url || b.status !== 'publicado')) {
        continue;
      }
      if (filterMode === 'minciencias_ok' && !b.mincienciasReady) continue;

      matched.push(b);
    }

    return {
      filteredAudit: matched,
      scoreBands: { optimal, medium, low },
    };
  }, [data, filterMode]);

  const searchSubmissionRow = useCallback((sub: OmpSubmissionRow, q: string) => {
    if (String(sub.submission_code || '').toLowerCase().includes(q)) return true;
    if (String(sub.proposed_title || '').toLowerCase().includes(q)) return true;
    if (String(sub.researcher_name || '').toLowerCase().includes(q)) return true;
    if (String(sub.faculty_name || '').toLowerCase().includes(q)) return true;
    if (String(sub.project_name || '').toLowerCase().includes(q)) return true;
    return false;
  }, []);

  const searchAuditRow = useCallback((b: SimehBookAuditRow, q: string) => {
    if (String(b.title || '').toLowerCase().includes(q)) return true;
    if (String(b.isbn || '').toLowerCase().includes(q)) return true;
    if (String(b.faculty_name || '').toLowerCase().includes(q)) return true;
    return false;
  }, []);

  const submissionColumns = useMemo<ColumnDef<OmpSubmissionRow>[]>(
    () => [
      {
        id: 'codigo',
        header: 'Código',
        accessorFn: (row) => row.submission_code,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-fg">
            {row.original.submission_code}
          </span>
        ),
      },
      {
        id: 'propuesta',
        header: 'Obra Propuesta / Modalidad',
        accessorFn: (row) => row.proposed_title,
        cell: ({ row }) => {
          const sub = row.original;
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="font-semibold text-sm text-fg break-words">
                {sub.proposed_title}
              </div>
              <div className="text-xs text-fg-muted tabular-nums">
                {sub.submission_type}
                {sub.project_name ? ` · Proy: ${sub.project_name}` : ''}
                {sub.compilatio_pct != null ? ` · Compilatio: ${sub.compilatio_pct}%` : ''}
              </div>
            </div>
          );
        },
      },
      {
        id: 'investigador',
        header: 'Investigador / Facultad',
        accessorFn: (row) => row.researcher_name,
        cell: ({ row }) => {
          const sub = row.original;
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="font-medium text-sm text-fg break-words">
                {sub.researcher_name}
              </div>
              <div className="text-xs text-fg-muted">{sub.faculty_name || 'Sin facultad'}</div>
            </div>
          );
        },
      },
      {
        id: 'estado_omp',
        header: 'Estado OMP',
        accessorFn: (row) => row.status,
        cell: ({ row }) => {
          const st = row.original.status;
          return (
            <Badge tone={st === 'aprobado_produccion' ? 'success' : 'info'} size="sm" dot>
              {st}
            </Badge>
          );
        },
      },
      {
        id: 'gestion',
        header: 'Gestión Editorial',
        cell: ({ row }) => {
          const sub = row.original;
          const isActing = actingId === sub.id;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              {sub.linked_book_id ? (
                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <Link href={`/books/${sub.linked_book_id}`}>Abrir Expediente Libro</Link>
                </Button>
              ) : canEdit ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isActing}
                    leftIcon={<Send aria-hidden="true" />}
                    onClick={() => void handleSubmissionAction(sub.id, 'en_pares_externos', false)}
                  >
                    Enviar a Pares
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={isActing}
                    disabled={isActing}
                    leftIcon={<CheckCircle2 aria-hidden="true" />}
                    onClick={() =>
                      void handleSubmissionAction(sub.id, 'aprobado_produccion', true)
                    }
                  >
                    Aprobar y Crear en Libros
                  </Button>
                </>
              ) : (
                <span className="text-xs text-fg-subtle">En revisión editorial</span>
              )}
            </div>
          );
        },
      },
    ],
    [actingId, canEdit, handleSubmissionAction],
  );

  const auditColumns = useMemo<ColumnDef<SimehBookAuditRow>[]>(
    () => [
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (row) => Number(row.year_published) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-fg-muted">
            {row.original.year_published || '—'}
          </span>
        ),
      },
      {
        id: 'obra',
        header: 'Título de la Obra / Facultad',
        accessorFn: (row) => row.title,
        cell: ({ row }) => {
          const b = row.original;
          return (
            <div className="min-w-0 space-y-0.5">
              <Link
                href={`/books/${b.id}`}
                className="font-semibold text-sm text-fg hover:text-primary transition-colors duration-fast break-words"
              >
                {b.title}
              </Link>
              <div className="text-xs text-fg-muted break-words">
                <span className="font-mono">{b.isbn ? `ISBN: ${b.isbn}` : 'Sin ISBN'}</span>
                {b.faculty_name ? ` · ${b.faculty_name}` : ''}
              </div>
            </div>
          );
        },
      },
      {
        id: 'score_onix',
        header: 'Score ONIX',
        accessorFn: (row) => Number(row.healthScore) || 0,
        cell: ({ row }) => {
          const score = Number(row.original.healthScore) || 0;
          const tone = score >= 82 ? 'success' : score >= 55 ? 'warning' : 'danger';
          return (
            <Badge tone={tone} size="sm" className="font-mono tabular-nums">
              {score}%
            </Badge>
          );
        },
      },
      {
        id: 'minciencias',
        header: 'Minciencias',
        accessorFn: (row) => Number(row.mincienciasPillars) || 0,
        cell: ({ row }) => {
          const b = row.original;
          return (
            <Badge
              tone={b.mincienciasReady ? 'success' : 'neutral'}
              size="sm"
              className="font-mono tabular-nums"
            >
              {b.mincienciasPillars}/4
              {b.mincienciasReady ? (
                <CheckCircle2 className="size-3 ml-1" aria-hidden="true" />
              ) : null}
            </Badge>
          );
        },
      },
      {
        id: 'brechas',
        header: 'Brechas Detectadas',
        accessorFn: (row) => row.missingFields?.length ?? 0,
        cell: ({ row }) => {
          const missing = row.original.missingFields ?? [];
          if (missing.length === 0) {
            return (
              <Badge tone="success" size="sm">
                Metadatos completos
              </Badge>
            );
          }
          return (
            <span className="text-xs text-fg-muted break-words">
              {missing.slice(0, 2).join(' · ')}
              {missing.length > 2 ? ` (+${missing.length - 2})` : ''}
            </span>
          );
        },
      },
      {
        id: 'exportar',
        header: 'Exportar XML / Abrir',
        cell: ({ row }) => {
          const b = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              <Button
                asChild
                size="sm"
                variant="outline"
                leftIcon={<FileCode2 aria-hidden="true" />}
              >
                <a href={`/api/books-20?mode=export-onix&bookId=${b.id}`}>ONIX 3.0</a>
              </Button>
              <Button
                asChild
                size="sm"
                variant="outline"
                leftIcon={<Globe aria-hidden="true" />}
              >
                <a href={`/api/books-20?mode=export-crossref&bookId=${b.id}`}>Crossref</a>
              </Button>
              <Button
                asChild
                size="sm"
                variant="ghost"
                rightIcon={<ExternalLink aria-hidden="true" />}
              >
                <Link href={`/books/${b.id}`}>Ficha</Link>
              </Button>
            </div>
          );
        },
      },
    ],
    [],
  );

  if (loading) {
    return (
      <div className="metrik-scope w-full max-w-full min-w-0">
        <MetrikLoadingState kpiCount={5} rows={6} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="metrik-scope w-full max-w-full min-w-0">
        <MetrikErrorState
          title="No fue posible cargar la inteligencia editorial SIMEH / OMP"
          message={error || 'No se recibieron datos de la auditoría de metadatos.'}
          onRetry={() => void loadData(true)}
        />
      </div>
    );
  }

  const s = data.summary;
  const submissions = data.submissions ?? [];

  const kpiItems: MetrikKpiItem[] = [
    {
      id: 'health',
      label: 'Salud Media Metadatos',
      value: `${s.avgMetadataScore}/100`,
      hint: `${s.optimoCount.toLocaleString('es-CO')} obras en nivel óptimo internacional`,
      badge: {
        text: 'ONIX 3.0',
        tone: s.avgMetadataScore >= 80 ? 'success' : 'primary',
      },
      icon: <Globe />,
      active: filterMode === 'all',
      onClick: () => setFilterMode('all'),
    },
    {
      id: 'doab',
      label: 'Aptos DOAB Open Access',
      value: Number(s.doabReadyCount || 0).toLocaleString('es-CO'),
      hint: 'Con ISBN + Repositorio Bonga + Licencia CC',
      badge: { text: 'DOAB', tone: 'success' },
      icon: <CheckCircle2 />,
      active: filterMode === 'doab',
      onClick: () => setFilterMode(filterMode === 'doab' ? 'all' : 'doab'),
    },
    {
      id: 'crossref',
      label: 'Listos Crossref XML',
      value: Number(s.crossrefReadyCount || 0).toLocaleString('es-CO'),
      hint: `${s.missingDoiCount} publicados aún sin DOI registrado`,
      badge:
        s.missingDoiCount > 0
          ? { text: `${s.missingDoiCount} sin DOI`, tone: 'warning' }
          : { text: 'Completos', tone: 'info' },
      icon: <FileCode2 />,
      active: filterMode === 'missing_doi',
      onClick: () => setFilterMode(filterMode === 'missing_doi' ? 'all' : 'missing_doi'),
    },
    {
      id: 'minciencias',
      label: 'Blindaje Minciencias 4/4',
      value: Number(s.minciencias4of4Count || 0).toLocaleString('es-CO'),
      hint: 'Proyecto + Pares + ISBN/Bonga + Comité',
      badge: { text: '4/4 pilares', tone: 'info' },
      icon: <ShieldCheck />,
      active: filterMode === 'minciencias_ok',
      onClick: () =>
        setFilterMode(filterMode === 'minciencias_ok' ? 'all' : 'minciencias_ok'),
    },
    {
      id: 'omp',
      label: 'Postulaciones OMP Activas',
      value: Number(s.activeSubmissionsCount || 0).toLocaleString('es-CO'),
      hint: 'Radicadas por docentes desde /solicitar',
      badge:
        Number(s.activeSubmissionsCount || 0) > 0
          ? { text: 'Activas', tone: 'warning' }
          : { text: 'Al día', tone: 'neutral' },
      icon: <Inbox />,
    },
  ];

  const filterChips: MetrikChipFilterItem<SimehFilterMode>[] = [
    { value: 'all', label: 'Todas', count: s.totalBooks },
    { value: 'doab', label: 'Aptas DOAB', count: s.doabReadyCount },
    { value: 'missing_doi', label: 'Sin DOI', count: s.missingDoiCount },
    { value: 'missing_bonga', label: 'Sin Bonga', count: s.missingBongaCount },
    {
      value: 'minciencias_ok',
      label: 'Blindaje Minciencias 4/4',
      count: s.minciencias4of4Count,
    },
  ];

  const healthSegments: MetrikSegmentItem[] = [
    {
      id: 'optimal',
      label: 'Óptimo internacional (≥ 82%)',
      value: scoreBands.optimal,
      tone: 'success',
      detail: `${scoreBands.optimal}`,
    },
    {
      id: 'medium',
      label: 'Completitud media (55%–81%)',
      value: scoreBands.medium,
      tone: 'warning',
      detail: `${scoreBands.medium}`,
    },
    {
      id: 'low',
      label: 'Metadatos críticos (< 55%)',
      value: scoreBands.low,
      tone: 'danger',
      detail: `${scoreBands.low}`,
    },
  ];

  return (
    <div className="metrik-scope w-full max-w-full min-w-0 space-y-4 sm:space-y-5">
      {/* Banner Ejecutivo SIMEH + Exportación Masiva ONIX 3.0 */}
      <MetrikPageHeader
        eyebrow="Inteligencia Editorial · Estándar SIMEH (ONIX 3.0 / Crossref / DOAB) + PKP OMP"
        badgeText={`Salud media ${s.avgMetadataScore}/100`}
        badgeTone={
          s.avgMetadataScore >= 80
            ? 'success'
            : s.avgMetadataScore >= 60
              ? 'warning'
              : 'danger'
        }
        title="Auditoría Internacional de Metadatos, Visibilidad DOAB/Crossref y Bandeja OMP"
        description="Audita en tiempo real la completitud ONIX 3.0, cosecha DOAB Open Access, depósitos Crossref XML, blindaje Minciencias y postulaciones radicadas desde la Ventanilla Única Docente."
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={refreshing}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void loadData(true)}
            >
              Actualizar auditoría
            </Button>
            <Button
              asChild
              variant="primary"
              size="sm"
              leftIcon={<Download aria-hidden="true" />}
            >
              <a href="/api/books-20?mode=export-onix&bookId=all">
                Descargar Catálogo ONIX 3.0 XML
              </a>
            </Button>
          </>
        }
      />

      <MetrikKpiStrip columns={5} items={kpiItems} />

      {/* Bandeja OMP de Postulaciones de Libros y Capítulos desde /solicitar */}
      <MetrikSectionCard
        eyebrow="Ventanilla Única Docente · PKP OMP"
        title={`Bandeja OMP de Postulaciones Docentes (${submissions.length.toLocaleString('es-CO')})`}
        description="Conectada en vivo con la Ventanilla Única Docente (/solicitar?servicio=libro)."
      >
        <MetrikDataTable
          columns={submissionColumns}
          data={submissions}
          pageSize={20}
          stackOnMobile
          hideToolbar={submissions.length <= 5}
          searchFn={submissions.length > 5 ? searchSubmissionRow : undefined}
          searchPlaceholder="Buscar código, título propuesto, investigador o facultad..."
          searchAriaLabel="Buscar postulaciones OMP"
          emptyTitle="No hay nuevas postulaciones pendientes en bandeja"
          emptyDescription="Cuando un docente radique un libro o capítulo en /solicitar, aparecerá aquí automáticamente."
        />
      </MetrikSectionCard>

      {/* Matriz SIMEH de Salud de Metadatos y Descarga Individual ONIX / Crossref */}
      <Card className="w-full max-w-full min-w-0 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
              Distribución de Salud de Metadatos ONIX 3.0
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-fg">
              {s.totalBooks.toLocaleString('es-CO')} obras evaluadas
            </span>
          </div>
          <MetrikSegmentedBar
            segments={healthSegments}
            ariaLabel="Distribución de salud de metadatos ONIX 3.0"
          />
        </div>

        <Separator />

        <MetrikChipFilterBar
          items={filterChips}
          value={filterMode}
          onChange={setFilterMode}
          ariaLabel="Filtrar matriz SIMEH por criterio de metadatos"
        />
      </Card>

      <MetrikActiveFilterBar
        visible={filterMode !== 'all'}
        summary={
          <span>
            Filtro activo: <strong>{FILTER_LABELS[filterMode]}</strong> (
            {filteredAudit.length.toLocaleString('es-CO')} obras)
          </span>
        }
        onReset={() => setFilterMode('all')}
      />

      <MetrikSectionCard
        eyebrow="Interoperabilidad Internacional"
        title={`Matriz SIMEH de Salud de Metadatos (${filteredAudit.length.toLocaleString('es-CO')})`}
        description="Descarga individualmente los paquetes XML ONIX 3.0 y Crossref de cada libro o inspecciona las brechas detectadas."
      >
        <MetrikDataTable
          columns={auditColumns}
          data={filteredAudit}
          resetKey={filterMode}
          pageSize={20}
          stackOnMobile
          searchFn={searchAuditRow}
          searchPlaceholder="Filtrar título, ISBN o facultad..."
          searchAriaLabel="Buscar libros en matriz SIMEH"
          emptyTitle="No se encontraron obras para este criterio"
          emptyDescription="Ajusta la búsqueda o restablece el filtro activo de interoperabilidad."
          onClearFilters={filterMode !== 'all' ? () => setFilterMode('all') : undefined}
        />
      </MetrikSectionCard>
    </div>
  );
}
