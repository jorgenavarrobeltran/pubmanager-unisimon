'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  ExternalLink,
  FileText,
  Globe,
  Link2,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  EmptyState,
  METRIK_CHART_AXIS_TICK,
  METRIK_CHART_COLORS,
  METRIK_CHART_TOOLTIP_STYLE,
  MetrikChipFilterBar,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  MetrikSegmentedBar,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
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
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

const JournalForm = dynamic(() => import('@/components/JournalForm'));
const IndexationForm = dynamic(() => import('@/components/IndexationForm'));
const LinkForm = dynamic(() => import('@/components/LinkForm'));
const MetricForm = dynamic(() => import('@/components/MetricForm'));
const JournalArticles = dynamic(
  () => import('@/components/JournalArticles'),
  { loading: () => <MetrikLoadingState kpiCount={5} rows={6} /> },
);

interface JournalDetail {
  id: string;
  name: string;
  type: string;
  issn_print: string | null;
  issn_online: string | null;
  area: string | null;
  specialty: string | null;
  grand_area: string | null;
  ojs_url: string | null;
  google_scholar_url: string | null;
  h_index: number | null;
  editor_name: string | null;
  editor_email: string | null;
  status: string;
  description: string | null;
  faculty_id: string | null;
  dimensions_source_id?: string | null;
  dimensions_docs_count?: number | null;
  dimensions_citations?: number | null;
  dimensions_fcr_avg?: number | null;
  dimensions_altmetric_sum?: number | null;
  dimensions_altmetric_docs?: number | null;
  dimensions_metrics?: {
    sourceId?: string | null;
    officialTitle?: string | null;
    yearlySeries?: Array<{ year: number; docs: number; citations: number }>;
    topCitedArticles?: Array<{
      id: string;
      doi: string | null;
      title: string;
      year: number | null;
      citations: number;
      fcr: number | null;
      altmetric: number;
    }>;
    topAltmetricArticles?: Array<{
      id: string;
      doi: string | null;
      title: string;
      year: number | null;
      citations: number;
      fcr: number | null;
      altmetric: number;
    }>;
    sdgBreakdown?: Array<{ id: string; name: string; count: number }>;
  } | null;
  dimensions_synced_at?: string | null;
}

interface Indexation {
  id: string;
  indexer: string;
  category: string;
  subject_category: string | null;
  year: number;
  status: string;
  notes?: string | null;
}

interface JournalLink {
  id: string;
  link_type: string;
  url: string;
  label: string | null;
}

interface CombinedLinkRow extends JournalLink {
  isSystem: boolean;
}

interface Metric {
  id: string;
  year: number;
  sjr: number | null;
  h_index: number | null;
  cite_score: number | null;
  impact_factor: number | null;
}

interface ScholarYearlyCitation {
  year: number;
  citations: number;
}

interface ScholarMetricsPayload {
  provider?: string;
  profileName?: string;
  scholarUrl?: string;
  updatedAt?: string;
  sinceLabel?: string;
  citationsTotal?: number;
  citationsRecent?: number;
  hIndexTotal?: number;
  hIndexRecent?: number;
  i10Total?: number;
  i10Recent?: number;
  yearlyCitations?: ScholarYearlyCitation[];
}

interface RawMetricRow {
  id: string;
  year: number | string;
  sjr: number | string | null;
  cite_score: number | string | null;
  impact_factor: number | string | null;
  h_index: number | string | null;
}

type MainJournalTab = 'overview' | 'articles';
type IndexerFilterTab = 'all' | 'scopus' | 'publindex' | 'otros';

type DeleteTarget =
  | { kind: 'indexation'; item: Indexation }
  | { kind: 'link'; item: JournalLink }
  | { kind: 'metric'; item: Metric };

type RechartsTooltipValue =
  | number
  | string
  | ReadonlyArray<number | string>
  | undefined;

const INDEXER_LABELS: Record<string, string> = {
  scopus: 'Scopus',
  publindex: 'Publindex',
  latindex: 'Latindex',
  doaj: 'DOAJ',
  redalyc: 'Redalyc',
  scielo: 'SciELO',
  wos: 'Web of Science',
  scimago: 'SCImago',
  google_scholar: 'Google Scholar',
  ojs: 'Portal OJS',
  otro: 'Otro directorio',
};

function indexerLabel(key: string): string {
  return INDEXER_LABELS[key] || key;
}

function getCategoryBadgeTone(category: string): MetrikBadgeTone {
  const normalized = category.trim().toUpperCase();
  if (normalized === 'Q1' || normalized === 'A1') return 'success';
  if (normalized === 'Q2' || normalized === 'A2') return 'primary';
  if (normalized === 'Q3' || normalized === 'B') return 'info';
  if (normalized === 'Q4' || normalized === 'C') return 'warning';
  return 'neutral';
}

function getIndexationStatusMeta(status: string): {
  label: string;
  tone: MetrikBadgeTone;
} {
  if (status === 'vigente') return { label: 'Vigente', tone: 'success' };
  if (status === 'en_tramite') return { label: 'En trámite', tone: 'warning' };
  if (status === 'preliminar') return { label: 'Preliminar', tone: 'info' };
  if (status === 'vencida') return { label: 'Vencida', tone: 'neutral' };
  return { label: status || 'Registrada', tone: 'neutral' };
}

function toSafeTooltipNumber(val: RechartsTooltipValue): number {
  if (Array.isArray(val)) {
    const first = val[0];
    return typeof first === 'number' ? first : Number(first) || 0;
  }
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

export default function JournalDetailPage() {
  const params = useParams();
  const journalId = String(params.id ?? '');
  const { canEditJournal } = useAuth();
  const canEdit = canEditJournal(journalId);

  const [journal, setJournal] = useState<JournalDetail | null>(null);
  const [indexations, setIndexations] = useState<Indexation[]>([]);
  const [links, setLinks] = useState<JournalLink[]>([]);
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [scholarMetrics, setScholarMetrics] = useState<ScholarMetricsPayload | null>(null);
  const [syncingScholar, setSyncingScholar] = useState<boolean>(false);
  const [syncingDimensions, setSyncingDimensions] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [mainTab, setMainTab] = useState<MainJournalTab>('overview');
  const [indexerFilter, setIndexerFilter] = useState<IndexerFilterTab>('all');

  // Sheet & AlertDialog states
  const [showEditJournal, setShowEditJournal] = useState<boolean>(false);
  const [showAddIndexation, setShowAddIndexation] = useState<boolean>(false);
  const [showAddLink, setShowAddLink] = useState<boolean>(false);
  const [showAddMetric, setShowAddMetric] = useState<boolean>(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const loadData = useCallback(async () => {
    try {
      setLoadError(null);
      const supabase = createClient();

      const [jRes, iRes, lRes, mRes, gsRes] = await Promise.all([
        supabase.from('journals').select('*').eq('id', journalId).single(),
        supabase
          .from('journal_indexations')
          .select('*')
          .eq('journal_id', journalId)
          .order('year', { ascending: false }),
        supabase.from('journal_links').select('*').eq('journal_id', journalId),
        supabase
          .from('journal_metrics')
          .select('*')
          .eq('journal_id', journalId)
          .order('year', { ascending: true }),
        fetch(
          `/api/live-sync?action=google-scholar-metrics&journalId=${encodeURIComponent(journalId)}`,
          { cache: 'no-store' },
        )
          .then((r) =>
            r.ok
              ? (r.json() as Promise<{ metrics?: ScholarMetricsPayload } | null>)
              : null,
          )
          .catch(() => null),
      ]);

      if (jRes.error || !jRes.data) {
        setLoadError(
          jRes.error?.message ||
            'No se encontró la revista solicitada en el catálogo institucional.',
        );
        setJournal(null);
        setLoading(false);
        return;
      }

      setJournal(jRes.data as JournalDetail);
      setIndexations((iRes.data ?? []) as Indexation[]);
      setLinks((lRes.data ?? []) as JournalLink[]);

      // Coalesce multiple source rows for the same year so SJR, CiteScore & H-Index display together
      const byYear = new Map<number, Metric>();
      for (const raw of (mRes.data ?? []) as RawMetricRow[]) {
        const yr = Number(raw.year);
        if (!Number.isFinite(yr)) continue;
        const prev = byYear.get(yr);
        const sjrVal = raw.sjr != null ? Number(raw.sjr) : null;
        const csVal = raw.cite_score != null ? Number(raw.cite_score) : null;
        const ifVal = raw.impact_factor != null ? Number(raw.impact_factor) : null;
        const hVal = raw.h_index != null ? Number(raw.h_index) : null;

        if (!prev) {
          byYear.set(yr, {
            id: raw.id,
            year: yr,
            sjr: sjrVal,
            cite_score: csVal,
            impact_factor: ifVal,
            h_index: hVal,
          });
        } else {
          byYear.set(yr, {
            id: prev.sjr != null ? prev.id : raw.id,
            year: yr,
            sjr: prev.sjr ?? sjrVal,
            cite_score: prev.cite_score ?? csVal,
            impact_factor: prev.impact_factor ?? ifVal,
            h_index: Math.max(prev.h_index ?? 0, hVal ?? 0) || null,
          });
        }
      }

      setMetrics(Array.from(byYear.values()).sort((a, b) => a.year - b.year));
      if (gsRes?.metrics) {
        setScholarMetrics(gsRes.metrics);
      }
      setLoading(false);
    } catch {
      setLoadError('Error de red al consultar la ficha bibliométrica de la revista.');
      setLoading(false);
    }
  }, [journalId]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!cancelled) {
        void loadData();
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loadData]);

  const handleSyncScholar = async () => {
    try {
      setSyncingScholar(true);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync-google-scholar' }),
      });

      if (res.ok) {
        toast.success('Indicadores de Google Scholar sincronizados en vivo.');
        await loadData();
      } else {
        toast.error('No se pudo completar la sincronización con Google Scholar.');
      }
    } catch {
      toast.error('Error de conexión al sincronizar Google Scholar.');
    } finally {
      setSyncingScholar(false);
    }
  };

  const handleSyncDimensions = async () => {
    try {
      setSyncingDimensions(true);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync-dimensions', scope: 'journals' }),
      });

      if (res.ok) {
        toast.success('Métricas Dimensions AI (FCR, citas y Altmetric) sincronizadas.');
        await loadData();
      } else {
        toast.error('No se pudo completar la sincronización con Dimensions AI.');
      }
    } catch {
      toast.error('Error de conexión al sincronizar Dimensions AI.');
    } finally {
      setSyncingDimensions(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);

    try {
      const supabase = createClient();
      if (deleteTarget.kind === 'indexation') {
        const { error } = await supabase
          .from('journal_indexations')
          .delete()
          .eq('id', deleteTarget.item.id);
        if (error) throw error;
        toast.success('Registro de indexación eliminado.');
      } else if (deleteTarget.kind === 'link') {
        const { error } = await supabase
          .from('journal_links')
          .delete()
          .eq('id', deleteTarget.item.id);
        if (error) throw error;
        toast.success('Enlace externo eliminado.');
      } else if (deleteTarget.kind === 'metric') {
        const { error } = await supabase
          .from('journal_metrics')
          .delete()
          .eq('id', deleteTarget.item.id);
        if (error) throw error;
        toast.success(`Métricas del año ${deleteTarget.item.year} eliminadas.`);
      }

      setDeleteTarget(null);
      await loadData();
    } catch {
      toast.error('No fue posible eliminar el registro seleccionado.');
    } finally {
      setDeleting(false);
    }
  };

  // Single-pass summary over indexations & metrics
  const summaryStats = useMemo(() => {
    let scopusCount = 0;
    let publindexCount = 0;
    let otherCount = 0;
    let latestScopus: Indexation | null = null;
    let latestPublindex: Indexation | null = null;

    for (const idx of indexations) {
      if (idx.indexer === 'scopus') {
        scopusCount += 1;
        if (!latestScopus || idx.year > latestScopus.year) {
          latestScopus = idx;
        }
      } else if (idx.indexer === 'publindex') {
        publindexCount += 1;
        if (!latestPublindex || idx.year > latestPublindex.year) {
          latestPublindex = idx;
        }
      } else {
        otherCount += 1;
      }
    }

    let latestSjr: Metric | null = null;
    let latestCiteScore: Metric | null = null;
    for (const m of metrics) {
      if (m.sjr != null && (!latestSjr || m.year >= latestSjr.year)) {
        latestSjr = m;
      }
      if (m.cite_score != null && (!latestCiteScore || m.year >= latestCiteScore.year)) {
        latestCiteScore = m;
      }
    }

    return {
      scopusCount,
      publindexCount,
      otherCount,
      latestScopus,
      latestPublindex,
      latestSjr,
      latestCiteScore,
    };
  }, [indexations, metrics]);

  const filteredIndexations = useMemo(() => {
    if (indexerFilter === 'all') return indexations;
    if (indexerFilter === 'scopus') {
      return indexations.filter((i) => i.indexer === 'scopus');
    }
    if (indexerFilter === 'publindex') {
      return indexations.filter((i) => i.indexer === 'publindex');
    }
    return indexations.filter(
      (i) => i.indexer !== 'scopus' && i.indexer !== 'publindex',
    );
  }, [indexations, indexerFilter]);

  const indexationChips = useMemo<MetrikChipFilterItem<IndexerFilterTab>[]>(
    () => [
      { value: 'all', label: 'Todas', count: indexations.length },
      { value: 'scopus', label: 'Scopus', count: summaryStats.scopusCount },
      { value: 'publindex', label: 'Publindex', count: summaryStats.publindexCount },
      { value: 'otros', label: 'Otras bases', count: summaryStats.otherCount },
    ],
    [indexations.length, summaryStats],
  );

  const indexationSegments = useMemo<MetrikSegmentItem[]>(
    () => [
      {
        id: 'seg-scopus',
        label: 'Scopus',
        value: summaryStats.scopusCount,
        tone: 'primary',
        detail: `${summaryStats.scopusCount}`,
      },
      {
        id: 'seg-publindex',
        label: 'Publindex',
        value: summaryStats.publindexCount,
        tone: 'info',
        detail: `${summaryStats.publindexCount}`,
      },
      {
        id: 'seg-other',
        label: 'Otros directorios',
        value: summaryStats.otherCount,
        tone: 'success',
        detail: `${summaryStats.otherCount}`,
      },
    ],
    [summaryStats],
  );

  // Metrics sorted descending for table inspection (ascending preserved for chart)
  const metricsDesc = useMemo(
    () => [...metrics].sort((a, b) => b.year - a.year),
    [metrics],
  );

  // Combined external links (OJS + Scholar + custom links)
  const combinedLinks = useMemo<CombinedLinkRow[]>(() => {
    const rows: CombinedLinkRow[] = [];
    if (journal?.ojs_url) {
      rows.push({
        id: '__system_ojs__',
        link_type: 'ojs',
        label: 'Portal editorial Open Journal Systems (OJS)',
        url: journal.ojs_url,
        isSystem: true,
      });
    }
    const scholarHref = scholarMetrics?.scholarUrl || journal?.google_scholar_url;
    if (scholarHref) {
      rows.push({
        id: '__system_scholar__',
        link_type: 'google_scholar',
        label: 'Perfil oficial de citaciones en Google Scholar',
        url: scholarHref,
        isSystem: true,
      });
    }
    for (const l of links) {
      rows.push({ ...l, isSystem: false });
    }
    return rows;
  }, [journal, links, scholarMetrics]);

  // Column definitions: Indexations
  const indexationColumns = useMemo<ColumnDef<Indexation>[]>(() => {
    const cols: ColumnDef<Indexation>[] = [
      {
        id: 'indexador',
        header: 'Indexador',
        accessorFn: (row) => indexerLabel(row.indexer),
        cell: ({ row }) => (
          <span className="font-medium text-fg">
            {indexerLabel(row.original.indexer)}
          </span>
        ),
      },
      {
        id: 'categoria',
        header: 'Categoría / Cuartil',
        accessorKey: 'category',
        cell: ({ row }) => (
          <Badge tone={getCategoryBadgeTone(row.original.category)} size="sm">
            {row.original.category || '—'}
          </Badge>
        ),
      },
      {
        id: 'especialidad',
        header: 'Área / Subject Category',
        accessorFn: (row) => row.subject_category || 'General',
        cell: ({ row }) => (
          <span className="text-xs sm:text-sm text-fg-muted">
            {row.original.subject_category || 'General'}
          </span>
        ),
      },
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (row) => row.year,
        cell: ({ row }) => (
          <span className="font-mono text-xs sm:text-sm font-semibold tabular-nums text-fg">
            {row.original.year}
          </span>
        ),
      },
      {
        id: 'estado',
        header: 'Estado',
        accessorKey: 'status',
        cell: ({ row }) => {
          const meta = getIndexationStatusMeta(row.original.status);
          return (
            <Badge tone={meta.tone} size="sm" dot>
              {meta.label}
            </Badge>
          );
        },
      },
    ];

    if (canEdit) {
      cols.push({
        id: 'acciones',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Eliminar indexación ${indexerLabel(row.original.indexer)} ${row.original.year}`}
            onClick={() =>
              setDeleteTarget({ kind: 'indexation', item: row.original })
            }
          >
            <Trash2 className="size-4 text-danger" aria-hidden="true" />
          </Button>
        ),
      });
    }

    return cols;
  }, [canEdit]);

  // Column definitions: Annual Metrics
  const metricColumns = useMemo<ColumnDef<Metric>[]>(() => {
    const cols: ColumnDef<Metric>[] = [
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (row) => row.year,
        cell: ({ row }) => (
          <span className="font-mono text-sm font-semibold tabular-nums text-fg">
            {row.original.year}
          </span>
        ),
      },
      {
        id: 'sjr',
        header: 'SJR',
        accessorFn: (row) => row.sjr ?? -1,
        cell: ({ row }) => (
          <span className="font-mono text-sm tabular-nums text-fg sm:block sm:text-right">
            {row.original.sjr != null ? row.original.sjr.toFixed(3) : '—'}
          </span>
        ),
      },
      {
        id: 'citescore',
        header: 'CiteScore',
        accessorFn: (row) => row.cite_score ?? -1,
        cell: ({ row }) => (
          <span className="font-mono text-sm tabular-nums text-fg sm:block sm:text-right">
            {row.original.cite_score != null
              ? row.original.cite_score.toFixed(1)
              : '—'}
          </span>
        ),
      },
      {
        id: 'impact_factor',
        header: 'Impact Factor',
        accessorFn: (row) => row.impact_factor ?? -1,
        cell: ({ row }) => (
          <span className="font-mono text-sm tabular-nums text-fg sm:block sm:text-right">
            {row.original.impact_factor != null
              ? row.original.impact_factor.toFixed(3)
              : '—'}
          </span>
        ),
      },
      {
        id: 'indice_h',
        header: 'Índice h',
        accessorFn: (row) => row.h_index ?? -1,
        cell: ({ row }) => (
          <span className="font-mono text-sm font-semibold tabular-nums text-primary sm:block sm:text-right">
            {row.original.h_index != null ? row.original.h_index : '—'}
          </span>
        ),
      },
    ];

    if (canEdit) {
      cols.push({
        id: 'acciones',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Eliminar métricas del año ${row.original.year}`}
            onClick={() =>
              setDeleteTarget({ kind: 'metric', item: row.original })
            }
          >
            <Trash2 className="size-4 text-danger" aria-hidden="true" />
          </Button>
        ),
      });
    }

    return cols;
  }, [canEdit]);

  // Column definitions: External Links
  const linkColumns = useMemo<ColumnDef<CombinedLinkRow>[]>(
    () => [
      {
        id: 'plataforma',
        header: 'Plataforma',
        accessorFn: (row) => indexerLabel(row.link_type),
        cell: ({ row }) => (
          <Badge
            tone={row.original.isSystem ? 'primary' : 'neutral'}
            size="sm"
          >
            {indexerLabel(row.original.link_type)}
          </Badge>
        ),
      },
      {
        id: 'recurso',
        header: 'Nombre del recurso',
        accessorFn: (row) => row.label || indexerLabel(row.link_type),
        cell: ({ row }) => (
          <span className="font-medium text-fg">
            {row.original.label || indexerLabel(row.original.link_type)}
          </span>
        ),
      },
      {
        id: 'url',
        header: 'Dirección URL',
        accessorKey: 'url',
        cell: ({ row }) => (
          <a
            href={row.original.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-mono text-xs text-info hover:underline break-all max-w-xs"
          >
            <span className="truncate">{row.original.url}</span>
            <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
          </a>
        ),
      },
      {
        id: 'acciones',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div
              data-stack-full="true"
              className="flex flex-wrap items-center gap-1.5"
            >
              <Button
                asChild
                variant="outline"
                size="sm"
                rightIcon={<ExternalLink aria-hidden="true" />}
              >
                <a href={item.url} target="_blank" rel="noopener noreferrer">
                  Abrir
                </a>
              </Button>
              {canEdit && !item.isSystem ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Eliminar enlace ${item.label || indexerLabel(item.link_type)}`}
                  onClick={() =>
                    setDeleteTarget({
                      kind: 'link',
                      item: {
                        id: item.id,
                        link_type: item.link_type,
                        url: item.url,
                        label: item.label,
                      },
                    })
                  }
                >
                  <Trash2 className="size-4 text-danger" aria-hidden="true" />
                </Button>
              ) : null}
            </div>
          );
        },
      },
    ],
    [canEdit],
  );

  const searchIndexationFn = useCallback((row: Indexation, q: string) => {
    return (
      indexerLabel(row.indexer).toLowerCase().includes(q) ||
      row.category.toLowerCase().includes(q) ||
      (row.subject_category ?? '').toLowerCase().includes(q) ||
      String(row.year).includes(q) ||
      row.status.toLowerCase().includes(q)
    );
  }, []);

  const searchLinkFn = useCallback((row: CombinedLinkRow, q: string) => {
    return (
      indexerLabel(row.link_type).toLowerCase().includes(q) ||
      (row.label ?? '').toLowerCase().includes(q) ||
      row.url.toLowerCase().includes(q)
    );
  }, []);

  if (loading) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={4} rows={6} />
      </MetrikPageShell>
    );
  }

  if (loadError || !journal) {
    return (
      <MetrikPageShell>
        <div>
          <Button
            asChild
            variant="outline"
            size="sm"
            leftIcon={<ArrowLeft aria-hidden="true" />}
          >
            <Link href="/journals">Volver a Revistas</Link>
          </Button>
        </div>
        <MetrikErrorState
          title="No fue posible abrir la revista"
          message={
            loadError ??
            'Verifica el enlace o regresa al catálogo de revistas científicas.'
          }
          onRetry={() => void loadData()}
        />
      </MetrikPageShell>
    );
  }

  const effectiveHIndex = scholarMetrics?.hIndexTotal ?? journal.h_index;
  const kpiItems: MetrikKpiItem[] = [
    {
      id: 'issn',
      label: 'ISSN (EN LÍNEA / IMPRESO)',
      value: (
        <span className="font-mono text-base sm:text-xl">
          {journal.issn_online || journal.issn_print || 'Sin ISSN'}
        </span>
      ),
      hint:
        journal.issn_online && journal.issn_print
          ? `Impreso: ${journal.issn_print}`
          : journal.issn_online
            ? 'eISSN electrónico oficial'
            : journal.issn_print
              ? 'ISSN edición impresa'
              : 'Pendiente registro ISSN',
      icon: <BookOpen />,
    },
    {
      id: 'h-index',
      label: 'ÍNDICE H (SCHOLAR)',
      value: effectiveHIndex ?? '—',
      hint: scholarMetrics
        ? `h5: ${scholarMetrics.hIndexRecent ?? '—'} · i10: ${scholarMetrics.i10Total ?? '—'} · ${Number(scholarMetrics.citationsTotal ?? 0).toLocaleString('es-CO')} citas`
        : 'Perfil Google Scholar',
      badge: scholarMetrics ? { text: 'En vivo', tone: 'info' } : undefined,
      icon: <Award />,
    },
    {
      id: 'sjr-citescore',
      label: 'SJR / CITESCORE',
      value:
        summaryStats.latestSjr?.sjr != null
          ? summaryStats.latestSjr.sjr.toFixed(3)
          : summaryStats.latestCiteScore?.cite_score != null
            ? summaryStats.latestCiteScore.cite_score.toFixed(1)
            : '—',
      hint:
        summaryStats.latestCiteScore?.cite_score != null
          ? `CiteScore ${summaryStats.latestCiteScore.cite_score.toFixed(1)} (${summaryStats.latestCiteScore.year})${summaryStats.latestSjr ? ` · SJR ${summaryStats.latestSjr.year}` : ''}`
          : summaryStats.latestSjr
            ? `SCImago (${summaryStats.latestSjr.year})`
            : 'Sin serie anual registrada',
      badge: summaryStats.latestScopus
        ? {
            text: `Scopus ${summaryStats.latestScopus.category}`,
            tone: getCategoryBadgeTone(summaryStats.latestScopus.category),
          }
        : summaryStats.latestPublindex
          ? {
              text: `Publindex ${summaryStats.latestPublindex.category}`,
              tone: getCategoryBadgeTone(summaryStats.latestPublindex.category),
            }
          : undefined,
      icon: <TrendingUp />,
    },
    {
      id: 'dimensions-impact',
      label: 'DIMENSIONS AI (FCR / CITAS)',
      value:
        (journal.dimensions_citations ?? 0) > 0
          ? `${Number(journal.dimensions_citations || 0).toLocaleString('es-CO')} citas`
          : '—',
      hint:
        (journal.dimensions_docs_count ?? 0) > 0
          ? `${Number(journal.dimensions_docs_count || 0).toLocaleString('es-CO')} arts${journal.dimensions_fcr_avg != null ? ` · FCR ${Number(journal.dimensions_fcr_avg).toFixed(2)}x` : ''} · Altmetric ${Number(journal.dimensions_altmetric_sum || 0).toLocaleString('es-CO')}`
          : 'Impacto internacional Dimensions',
      badge:
        journal.dimensions_fcr_avg != null
          ? {
              text: `FCR ${Number(journal.dimensions_fcr_avg).toFixed(2)}x`,
              tone: Number(journal.dimensions_fcr_avg) >= 1 ? 'success' : 'neutral',
            }
          : undefined,
      icon: <Target />,
    },
    {
      id: 'ojs-status',
      label: 'PLATAFORMA OJS',
      value: (
        <span className="text-base sm:text-xl">
          {journal.ojs_url ? 'OJS Conectado' : 'Sin portal OJS'}
        </span>
      ),
      hint: journal.editor_name
        ? `Dirección: ${journal.editor_name}`
        : journal.area || 'Universidad Simón Bolívar',
      badge: {
        text: journal.status === 'activa' ? 'Activa' : journal.status || 'Activa',
        tone: journal.status === 'activa' ? 'success' : 'neutral',
      },
      icon: <Globe />,
    },
  ];

  const subtitleParts = [
    journal.area,
    journal.specialty,
    journal.grand_area,
  ].filter(Boolean);

  const shareSummaryText = [
    `Revista ${journal.name} (${journal.type === 'cientifica' ? 'Científica' : 'Académica'})`,
    journal.issn_online ? `eISSN ${journal.issn_online}` : null,
    effectiveHIndex != null ? `Índice h: ${effectiveHIndex}` : null,
    summaryStats.latestSjr?.sjr != null
      ? `SJR: ${summaryStats.latestSjr.sjr.toFixed(3)}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const scholarBars = Array.isArray(scholarMetrics?.yearlyCitations)
    ? scholarMetrics.yearlyCitations.slice(-10)
    : [];

  const deleteDescription = (() => {
    if (!deleteTarget) return '';
    if (deleteTarget.kind === 'indexation') {
      return `${indexerLabel(deleteTarget.item.indexer)} — Categoría ${deleteTarget.item.category} (${deleteTarget.item.year})`;
    }
    if (deleteTarget.kind === 'link') {
      return deleteTarget.item.label || indexerLabel(deleteTarget.item.link_type);
    }
    return `Indicadores anuales de la vigencia ${deleteTarget.item.year}`;
  })();

  return (
    <MetrikPageShell>
      {/* 1. Header with Back to /journals, Share, Scholar Sync & Edit */}
      <MetrikPageHeader
        eyebrow="FICHA DE REVISTA CIENTÍFICA"
        badgeText={
          journal.type === 'cientifica' ? 'Revista Científica' : 'Revista Académica'
        }
        badgeTone={journal.type === 'cientifica' ? 'primary' : 'info'}
        title={journal.name}
        description={
          subtitleParts.length > 0
            ? subtitleParts.join(' · ')
            : 'Publicación seriada editada por la Universidad Simón Bolívar.'
        }
        actions={
          <>
            <Button
              asChild
              variant="outline"
              size="sm"
              leftIcon={<ArrowLeft aria-hidden="true" />}
            >
              <Link href="/journals">Volver a Revistas</Link>
            </Button>

            <MetrikNativeShareButton
              title={`${journal.name} — PubManager Unisimón`}
              text={shareSummaryText}
              label="Compartir"
            />

            {canEdit ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={
                  <RefreshCw
                    aria-hidden="true"
                    className={cn(syncingScholar && 'animate-spin')}
                  />
                }
                loading={syncingScholar}
                onClick={() => void handleSyncScholar()}
              >
                Sincronizar Scholar
              </Button>
            ) : null}

            {canEdit ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<Target aria-hidden="true" />}
                loading={syncingDimensions}
                onClick={() => void handleSyncDimensions()}
              >
                Sincronizar Dimensions
              </Button>
            ) : null}

            {canEdit ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Pencil aria-hidden="true" />}
                onClick={() => setShowEditJournal(true)}
              >
                Editar Revista
              </Button>
            ) : null}
          </>
        }
      />

      {/* 2. Executive KPI Strip */}
      <MetrikKpiStrip items={kpiItems} columns={5} />

      {/* 3. Main Scrollable Tabs: Overview vs OJS Articles */}
      <Tabs
        value={mainTab}
        onValueChange={(v) =>
          setMainTab(v === 'articles' ? 'articles' : 'overview')
        }
        className="w-full min-w-0 space-y-4 sm:space-y-6"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="overview" className="gap-2">
            <BarChart3 className="size-4" aria-hidden="true" />
            <span>Perfil bibliométrico</span>
          </TabsTrigger>
          <TabsTrigger value="articles" className="gap-2">
            <FileText className="size-4" aria-hidden="true" />
            <span>Artículos y fascículos OJS</span>
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {/* TAB 1: OVERVIEW */}
        <TabsContent value="overview" className="space-y-4 sm:space-y-6 min-w-0">
          {/* Editorial Identity & Scope */}
          {(journal.description ||
            journal.editor_name ||
            journal.editor_email ||
            journal.ojs_url ||
            journal.google_scholar_url) ? (
            <MetrikSectionCard
              eyebrow="IDENTIDAD EDITORIAL"
              title="Alcance disciplinar y dirección científica"
              actions={
                <>
                  {journal.ojs_url ? (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      rightIcon={<ExternalLink aria-hidden="true" />}
                    >
                      <a
                        href={journal.ojs_url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Portal OJS
                      </a>
                    </Button>
                  ) : null}
                  {(() => {
                    const scholarHref =
                      scholarMetrics?.scholarUrl || journal.google_scholar_url;
                    return scholarHref ? (
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        rightIcon={<ExternalLink aria-hidden="true" />}
                      >
                        <a
                          href={scholarHref}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Google Scholar
                        </a>
                      </Button>
                    ) : null;
                  })()}
                </>
              }
            >
              <div className="space-y-4 min-w-0">
                {journal.description ? (
                  <p className="text-sm text-fg leading-relaxed">
                    {journal.description}
                  </p>
                ) : null}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  <div className="rounded-lg border border-border bg-bg/60 px-3.5 py-2.5 min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                      Área temática
                    </div>
                    <div className="text-sm font-medium text-fg mt-0.5 truncate">
                      {journal.area || '—'}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-bg/60 px-3.5 py-2.5 min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                      Especialidad
                    </div>
                    <div className="text-sm font-medium text-fg mt-0.5 truncate">
                      {journal.specialty || '—'}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-bg/60 px-3.5 py-2.5 min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                      Gran área OCDE
                    </div>
                    <div className="text-sm font-medium text-fg mt-0.5 truncate">
                      {journal.grand_area || '—'}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-bg/60 px-3.5 py-2.5 min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                      Editor(a) en jefe
                    </div>
                    <div className="text-sm font-medium text-fg mt-0.5 truncate">
                      {journal.editor_name || '—'}
                    </div>
                    {journal.editor_email ? (
                      <a
                        href={`mailto:${journal.editor_email}`}
                        className="inline-flex items-center gap-1 text-xs text-primary hover:underline truncate max-w-full mt-0.5"
                      >
                        <Mail className="size-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{journal.editor_email}</span>
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>
            </MetrikSectionCard>
          ) : null}

          {/* Google Scholar Live Citation Card */}
          {scholarMetrics ? (
            <MetrikSectionCard
              eyebrow="CITADO POR · GOOGLE SCHOLAR"
              title={`Perfil oficial de citaciones: ${scholarMetrics.profileName || journal.name}`}
              description={
                scholarMetrics.updatedAt
                  ? `Fuente: ${scholarMetrics.provider === 'serpapi' ? 'API estructurada SerpApi' : 'Perfil oficial en vivo'} · Actualizado: ${new Date(scholarMetrics.updatedAt).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}`
                  : 'Métricas de impacto acumuladas y ventana reciente de 5 años.'
              }
              actions={
                scholarMetrics.scholarUrl ? (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    rightIcon={<ExternalLink aria-hidden="true" />}
                  >
                    <a
                      href={scholarMetrics.scholarUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Ver en Scholar
                    </a>
                  </Button>
                ) : undefined
              }
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center min-w-0">
                <div className="lg:col-span-5 min-w-0">
                  <Table stackable>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Indicador</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                        <TableHead className="text-right">
                          {scholarMetrics.sinceLabel || 'Reciente (5 años)'}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow>
                        <TableCell label="Indicador" className="font-medium text-fg">
                          Citaciones totales
                        </TableCell>
                        <TableCell
                          label="Total"
                          className="sm:text-right font-mono font-semibold tabular-nums"
                        >
                          {Number(scholarMetrics.citationsTotal ?? 0).toLocaleString('es-CO')}
                        </TableCell>
                        <TableCell
                          label={scholarMetrics.sinceLabel || 'Reciente'}
                          className="sm:text-right font-mono tabular-nums text-fg-muted"
                        >
                          {Number(scholarMetrics.citationsRecent ?? 0).toLocaleString('es-CO')}
                        </TableCell>
                      </TableRow>

                      <TableRow className="bg-primary-soft/25">
                        <TableCell label="Indicador" className="font-semibold text-primary">
                          Índice h
                        </TableCell>
                        <TableCell
                          label="Total"
                          className="sm:text-right font-mono text-base font-bold tabular-nums text-primary"
                        >
                          {scholarMetrics.hIndexTotal ?? '—'}
                        </TableCell>
                        <TableCell
                          label={scholarMetrics.sinceLabel || 'Reciente'}
                          className="sm:text-right font-mono font-semibold tabular-nums text-primary"
                        >
                          {scholarMetrics.hIndexRecent ?? '—'}{' '}
                          <span className="text-xs font-normal text-fg-muted">(h5)</span>
                        </TableCell>
                      </TableRow>

                      <TableRow>
                        <TableCell label="Indicador" className="font-medium text-fg">
                          Índice i10
                        </TableCell>
                        <TableCell
                          label="Total"
                          className="sm:text-right font-mono font-semibold tabular-nums"
                        >
                          {Number(scholarMetrics.i10Total ?? 0).toLocaleString('es-CO')}
                        </TableCell>
                        <TableCell
                          label={scholarMetrics.sinceLabel || 'Reciente'}
                          className="sm:text-right font-mono tabular-nums text-fg-muted"
                        >
                          {Number(scholarMetrics.i10Recent ?? 0).toLocaleString('es-CO')}
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>

                {scholarBars.length > 0 ? (
                  <div className="lg:col-span-7 min-w-0 space-y-2">
                    <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                      Evolución anual de citaciones en Google Scholar
                    </div>
                    <div className="h-60 sm:h-64 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={scholarBars}
                          margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                            stroke={METRIK_CHART_COLORS.border}
                          />
                          <XAxis
                            dataKey="year"
                            tick={METRIK_CHART_AXIS_TICK}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={METRIK_CHART_AXIS_TICK}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                            formatter={(value: RechartsTooltipValue) => [
                              `${toSafeTooltipNumber(value).toLocaleString('es-CO')} citas`,
                              'Citaciones',
                            ]}
                          />
                          <Bar
                            dataKey="citations"
                            name="Citaciones"
                            fill={METRIK_CHART_COLORS.blue}
                            radius={[4, 4, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                ) : null}
              </div>
            </MetrikSectionCard>
          ) : null}

          {/* Dimensions AI Live Impact Card (FCR, Citations & Altmetric) */}
          {(journal.dimensions_docs_count ?? 0) > 0 ? (
            <MetrikSectionCard
              eyebrow="IMPACTO INTERNACIONAL · DIMENSIONS AI"
              title={`Impacto normalizado (FCR), citaciones y atención social Altmetric`}
              description={
                journal.dimensions_synced_at
                  ? `Fuente: Digital Science Dimensions Analytics API${journal.dimensions_source_id ? ` (${journal.dimensions_source_id})` : ''} · Actualizado: ${new Date(journal.dimensions_synced_at).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}. El Field Citation Ratio (FCR = 1,00 promedio mundial) normaliza el impacto por disciplina y año.`
                  : 'Indicadores vivos de impacto citacional normalizado por área (FCR) y atención social Altmetric.'
              }
              actions={
                journal.dimensions_source_id ? (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    rightIcon={<ExternalLink aria-hidden="true" />}
                  >
                    <a
                      href={`https://app.dimensions.ai/discover/publication?and_facet_source_title=${encodeURIComponent(journal.dimensions_source_id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Ver en Dimensions
                    </a>
                  </Button>
                ) : undefined
              }
            >
              <div className="space-y-5 min-w-0">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
                  <div className="rounded-lg border border-border bg-bg/60 px-3.5 py-2.5 min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                      Artículos en Dimensions
                    </div>
                    <div className="font-display text-xl font-bold text-fg mt-0.5">
                      {Number(journal.dimensions_docs_count || 0).toLocaleString('es-CO')}
                    </div>
                    <div className="text-xs text-fg-muted mt-0.5">
                      Obras OJS con DOI indexadas
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-bg/60 px-3.5 py-2.5 min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                      Citaciones Dimensions
                    </div>
                    <div className="font-display text-xl font-bold text-primary mt-0.5">
                      {Number(journal.dimensions_citations || 0).toLocaleString('es-CO')}
                    </div>
                    <div className="text-xs text-fg-muted mt-0.5">
                      Red global de citación Crossref / Dimensions
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-bg/60 px-3.5 py-2.5 min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                      FCR promedio (área)
                    </div>
                    <div className="font-display text-xl font-bold text-info mt-0.5">
                      {journal.dimensions_fcr_avg != null
                        ? `${Number(journal.dimensions_fcr_avg).toFixed(2)}x`
                        : '—'}
                    </div>
                    <div className="text-xs text-fg-muted mt-0.5">
                      {journal.dimensions_fcr_avg != null &&
                      Number(journal.dimensions_fcr_avg) >= 1
                        ? 'Por encima de la media mundial (1,00x)'
                        : 'Referencia mundial de disciplina = 1,00x'}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-bg/60 px-3.5 py-2.5 min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                      Atención social Altmetric
                    </div>
                    <div className="font-display text-xl font-bold text-fg mt-0.5">
                      {Number(journal.dimensions_altmetric_sum || 0).toLocaleString('es-CO')}
                    </div>
                    <div className="text-xs text-fg-muted mt-0.5">
                      {Number(journal.dimensions_altmetric_docs || 0).toLocaleString('es-CO')}{' '}
                      artículos con menciones externas
                    </div>
                  </div>
                </div>

                {(journal.dimensions_metrics?.topCitedArticles?.length ?? 0) > 0 ? (
                  <div className="space-y-2 min-w-0">
                    <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                      Artículos de mayor impacto citacional en Dimensions AI
                    </div>
                    <Table stackable>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Artículo y DOI</TableHead>
                          <TableHead className="text-right">Año</TableHead>
                          <TableHead className="text-right">Citas</TableHead>
                          <TableHead className="text-right">FCR</TableHead>
                          <TableHead className="text-right">Altmetric</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(journal.dimensions_metrics?.topCitedArticles || [])
                          .slice(0, 5)
                          .map((art) => (
                            <TableRow key={art.id}>
                              <TableCell
                                label="Artículo y DOI"
                                className="font-medium text-fg min-w-0"
                              >
                                <div className="space-y-0.5 min-w-0">
                                  <div className="text-sm text-fg line-clamp-2">
                                    {art.title}
                                  </div>
                                  {art.doi ? (
                                    <a
                                      href={`https://doi.org/${art.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-mono text-xs text-info hover:underline break-all"
                                    >
                                      <span>{art.doi}</span>
                                      <ExternalLink
                                        className="size-3 shrink-0"
                                        aria-hidden="true"
                                      />
                                    </a>
                                  ) : null}
                                </div>
                              </TableCell>
                              <TableCell
                                label="Año"
                                className="sm:text-right font-mono tabular-nums text-fg-muted"
                              >
                                {art.year ?? '—'}
                              </TableCell>
                              <TableCell
                                label="Citas"
                                className="sm:text-right font-mono font-semibold tabular-nums text-primary"
                              >
                                {Number(art.citations || 0).toLocaleString('es-CO')}
                              </TableCell>
                              <TableCell
                                label="FCR"
                                className="sm:text-right font-mono tabular-nums text-fg"
                              >
                                {art.fcr != null ? `${Number(art.fcr).toFixed(2)}x` : '—'}
                              </TableCell>
                              <TableCell
                                label="Altmetric"
                                className="sm:text-right font-mono tabular-nums text-fg-muted"
                              >
                                {art.altmetric > 0
                                  ? Number(art.altmetric).toLocaleString('es-CO')
                                  : '—'}
                              </TableCell>
                            </TableRow>
                          ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : null}
              </div>
            </MetrikSectionCard>
          ) : null}

          {/* Indexations DataTable */}
          <MetrikSectionCard
            eyebrow="INDEXACIÓN Y HOMOLOGACIÓN"
            title="Historial de indexaciones y cuartiles"
            description="Clasificación histórica en Scopus, Publindex (Minciencias), Web of Science y catálogos internacionales."
            actions={
              canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<Plus aria-hidden="true" />}
                  onClick={() => setShowAddIndexation(true)}
                >
                  Agregar indexación
                </Button>
              ) : undefined
            }
          >
            {indexations.length === 0 ? (
              <EmptyState
                icon={<Award aria-hidden="true" />}
                title="Sin registros de indexación"
                description="Registra el historial de cuartiles Scopus, categorías Publindex o indexaciones en directorios académicos."
                action={
                  canEdit ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<Plus aria-hidden="true" />}
                      onClick={() => setShowAddIndexation(true)}
                    >
                      Agregar indexación
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="space-y-4 min-w-0">
                <MetrikSegmentedBar
                  segments={indexationSegments}
                  ariaLabel="Distribución de indexaciones por sistema"
                />

                <MetrikChipFilterBar
                  items={indexationChips}
                  value={indexerFilter}
                  onChange={setIndexerFilter}
                  ariaLabel="Filtrar indexaciones por sistema"
                />

                <MetrikDataTable
                  columns={indexationColumns}
                  data={filteredIndexations}
                  resetKey={indexerFilter}
                  searchFn={searchIndexationFn}
                  searchPlaceholder="Buscar por indexador, cuartil, área o año..."
                  searchAriaLabel="Buscar en el historial de indexaciones"
                  pageSize={10}
                  stackOnMobile
                  emptyTitle="Sin indexaciones en este filtro"
                  emptyDescription="Selecciona otra pestaña de indexador o limpia la búsqueda."
                  onClearFilters={
                    indexerFilter !== 'all'
                      ? () => setIndexerFilter('all')
                      : undefined
                  }
                />
              </div>
            )}
          </MetrikSectionCard>

          {/* Annual Metrics Chart + DataTable */}
          <MetrikSectionCard
            eyebrow="SERIE HISTÓRICA BIBLIOMÉTRICA"
            title="Evolución anual de métricas (SJR, CiteScore, Impact Factor, Índice h)"
            description="Seguimiento consolidado por vigencia anual de impacto científico."
            actions={
              canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<Plus aria-hidden="true" />}
                  onClick={() => setShowAddMetric(true)}
                >
                  Agregar métricas
                </Button>
              ) : undefined
            }
          >
            {metrics.length === 0 ? (
              <EmptyState
                icon={<TrendingUp aria-hidden="true" />}
                title="Sin métricas anuales registradas"
                description="Agrega mediciones de SJR, CiteScore, Impact Factor o Índice h por año."
                action={
                  canEdit ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<Plus aria-hidden="true" />}
                      onClick={() => setShowAddMetric(true)}
                    >
                      Agregar métricas
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="space-y-5 min-w-0">
                <div className="h-60 sm:h-72 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={metrics}
                      margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke={METRIK_CHART_COLORS.border}
                      />
                      <XAxis
                        dataKey="year"
                        tick={METRIK_CHART_AXIS_TICK}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        yAxisId="left"
                        tick={METRIK_CHART_AXIS_TICK}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        tick={METRIK_CHART_AXIS_TICK}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                        formatter={(value: RechartsTooltipValue, name) => {
                          const num = toSafeTooltipNumber(value);
                          const labelStr = String(name ?? '');
                          if (labelStr === 'SJR') return [num.toFixed(3), labelStr];
                          if (labelStr === 'CiteScore') return [num.toFixed(1), labelStr];
                          return [String(num), labelStr];
                        }}
                      />
                      <Legend
                        iconType="circle"
                        iconSize={8}
                        formatter={(val) => (
                          <span className="text-xs text-fg-muted">{val}</span>
                        )}
                      />
                      <Bar
                        yAxisId="left"
                        dataKey="sjr"
                        name="SJR"
                        fill={METRIK_CHART_COLORS.teal}
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        yAxisId="right"
                        dataKey="cite_score"
                        name="CiteScore"
                        fill={METRIK_CHART_COLORS.blue}
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <MetrikDataTable
                  columns={metricColumns}
                  data={metricsDesc}
                  pageSize={10}
                  hideToolbar={metricsDesc.length <= 10}
                  stackOnMobile
                  emptyTitle="Sin métricas registradas"
                />
              </div>
            )}
          </MetrikSectionCard>

          {/* External Links DataTable */}
          <MetrikSectionCard
            eyebrow="DIRECTORIOS Y REPOSITORIOS"
            title="Enlaces externos verificados"
            description="Accesos directos al portal OJS, perfiles de citación y catálogos internacionales."
            actions={
              canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<Plus aria-hidden="true" />}
                  onClick={() => setShowAddLink(true)}
                >
                  Agregar enlace
                </Button>
              ) : undefined
            }
          >
            {combinedLinks.length === 0 ? (
              <EmptyState
                icon={<Link2 aria-hidden="true" />}
                title="Sin enlaces externos registrados"
                description="Vincula los perfiles oficiales de SCImago, Scopus, DOAJ, SciELO o Google Scholar."
                action={
                  canEdit ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<Plus aria-hidden="true" />}
                      onClick={() => setShowAddLink(true)}
                    >
                      Agregar enlace
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <MetrikDataTable
                columns={linkColumns}
                data={combinedLinks}
                searchFn={combinedLinks.length > 5 ? searchLinkFn : undefined}
                searchPlaceholder="Buscar plataforma o URL..."
                searchAriaLabel="Buscar enlaces externos"
                hideToolbar={combinedLinks.length <= 5}
                pageSize={10}
                stackOnMobile
                emptyTitle="No se encontraron enlaces"
              />
            )}
          </MetrikSectionCard>
        </TabsContent>

        {/* TAB 2: ARTICLES & ISSUES */}
        <TabsContent value="articles" className="min-w-0">
          <JournalArticles journalId={journalId} />
        </TabsContent>
      </Tabs>

      {/* Dynamic Forms (only mounted when user has edit privileges) */}
      {canEdit ? (
        <>
          <JournalForm
            isOpen={showEditJournal}
            onClose={() => setShowEditJournal(false)}
            onSaved={() => void loadData()}
            journal={journal}
          />

          <IndexationForm
            isOpen={showAddIndexation}
            onClose={() => setShowAddIndexation(false)}
            onSaved={() => void loadData()}
            journalId={journalId}
          />

          <LinkForm
            isOpen={showAddLink}
            onClose={() => setShowAddLink(false)}
            onSaved={() => void loadData()}
            journalId={journalId}
          />

          <MetricForm
            isOpen={showAddMetric}
            onClose={() => setShowAddMetric(false)}
            onSaved={() => void loadData()}
            journalId={journalId}
          />
        </>
      ) : null}

      {/* Official Metri-K AlertDialog for Destructive Actions */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setDeleteTarget(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar eliminación</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Estás seguro de eliminar permanentemente{' '}
              <strong className="font-semibold text-fg">
                {deleteDescription}
              </strong>
              ? Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDelete();
              }}
              className="bg-danger text-white hover:bg-danger/90"
            >
              {deleting ? 'Eliminando...' : 'Eliminar registro'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MetrikPageShell>
  );
}
