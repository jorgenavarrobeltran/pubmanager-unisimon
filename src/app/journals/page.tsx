'use client';

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Eye,
  Globe,
  GraduationCap,
  LayoutGrid,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Target,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { JournalProvider } from '@/contexts/JournalContext';
import { useJournalsBoard } from '@/hooks/journals/useJournalsBoard';
import { useAuth } from '@/contexts/AuthContext';
import { journalService } from '@/services/journalService';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import type { Journal } from '@/types';
import type { IndexerKind } from '@/components/IndexationTimeline';
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikCrossFilterCard,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSearchInput,
  MetrikSegmentedBar,
  MetrikShareViewButton,
  SheetFooter,
  Tabs,
  TabsContent,
  TabsTrigger,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikCrossFilterRow,
} from '@/components/ui/metrik-patterns';

const IndexationTimeline = dynamic(
  () => import('@/components/IndexationTimeline'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={4} /> },
);

const MetricsTimeline = dynamic(
  () => import('@/components/MetricsTimeline'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={4} /> },
);

const JournalQuartilePredictor = dynamic(
  () => import('@/components/JournalQuartilePredictor'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={4} /> },
);

const PeerBankAndEndogamyPanel = dynamic(
  () => import('@/components/PeerBankAndEndogamyPanel'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={4} /> },
);

const JournalForm = dynamic(
  () => import('@/components/JournalForm'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={4} /> },
);

const JOURNAL_TABS = [
  'cards',
  'timeline',
  'metrics',
  'predictor',
  'peer_endogamy',
] as const;
type JournalTab = (typeof JOURNAL_TABS)[number];

const TYPE_FILTERS = ['all', 'cientifica', 'academica'] as const;
type TypeFilter = (typeof TYPE_FILTERS)[number];

const INDEX_FILTERS = [
  'all',
  'scopus',
  'Q1',
  'Q2',
  'Q3',
  'Q4',
  'sin_scopus',
  'publindex',
  'A1',
  'A2',
  'B',
  'C',
  'sin_publindex',
] as const;
type IndexFilter = (typeof INDEX_FILTERS)[number];

const INDEXER_TABS = ['publindex', 'scopus'] as const;

const URL_DEFAULTS: Record<string, string> = {
  tab: 'cards',
  q: '',
  tipo: 'all',
  idx: 'all',
  indexer: 'publindex',
};

interface SyncFeedback {
  tone: 'success' | 'warning' | 'danger';
  title: string;
  message: string;
}

interface ScimagoStatusPayload {
  status?: string;
  severity?: string;
  title?: string;
  message?: string;
  downloadUrl?: string;
  totalJournals?: number;
  nextExpectedWindow?: string;
}

interface ScholarJournalSummary {
  hIndexTotal: number;
  hIndexRecent: number;
  i10Total: number;
  citationsTotal: number;
  citationsRecent: number;
  sinceLabel?: string;
  scholarUrl?: string;
}

function getQuartileBadgeTone(quartile?: string): MetrikBadgeTone {
  if (quartile === 'Q1') return 'primary';
  if (quartile === 'Q2') return 'success';
  if (quartile === 'Q3') return 'warning';
  if (quartile === 'Q4') return 'danger';
  return 'neutral';
}

function getPublindexBadgeTone(category?: string): MetrikBadgeTone {
  if (category === 'A1') return 'primary';
  if (category === 'A2') return 'info';
  if (category === 'B') return 'warning';
  if (category === 'C') return 'danger';
  return 'neutral';
}

function describeIndexFilter(idx: IndexFilter): string {
  switch (idx) {
    case 'scopus':
      return 'Indexadas en Scopus';
    case 'sin_scopus':
      return 'En ruta / Sin cuartil Scopus';
    case 'publindex':
      return 'Categorizadas en Publindex';
    case 'sin_publindex':
      return 'Sin categoría Publindex';
    case 'Q1':
    case 'Q2':
    case 'Q3':
    case 'Q4':
      return `Scopus ${idx}`;
    case 'A1':
    case 'A2':
    case 'B':
    case 'C':
      return `Publindex ${idx}`;
    default:
      return 'Todas';
  }
}

function JournalsPageContent() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const isEditorJefe = profile?.role === 'editor_jefe';
  const canOpenJournalProfile = profile?.role !== 'director';
  const board = useJournalsBoard();

  const [view, setView] = useState<JournalTab>(() =>
    readInitialUrlParam('tab', 'cards', JOURNAL_TABS),
  );
  const [searchQuery, setSearchQuery] = useState<string>(() =>
    readInitialUrlParam('q', ''),
  );
  const deferredSearch = useDeferredValue(searchQuery);

  const [filter, setFilter] = useState<TypeFilter>(() =>
    readInitialUrlParam('tipo', 'all', TYPE_FILTERS),
  );
  const [indexFilter, setIndexFilter] = useState<IndexFilter>(() =>
    readInitialUrlParam('idx', 'all', INDEX_FILTERS),
  );
  const [timelineTab, setTimelineTab] = useState<IndexerKind>(() =>
    readInitialUrlParam('indexer', 'publindex', INDEXER_TABS),
  );

  const [syncingOjs, setSyncingOjs] = useState(false);
  const [syncingDimensions, setSyncingDimensions] = useState(false);
  const [uploadingScimago, setUploadingScimago] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<SyncFeedback | null>(null);
  const [syncTick, setSyncTick] = useState(0);
  const [scimagoStatus, setScimagoStatus] =
    useState<ScimagoStatusPayload | null>(null);
  const [scholarMap, setScholarMap] = useState<
    Record<string, ScholarJournalSummary>
  >({});

  const [detailJournal, setDetailJournal] = useState<Journal | null>(null);
  const [journalToDelete, setJournalToDelete] = useState<Journal | null>(null);
  const [deletingJournal, setDeletingJournal] = useState(false);

  const scimagoFileRef = useRef<HTMLInputElement | null>(null);

  const canSyncJournals =
    profile?.role === 'admin' ||
    profile?.role === 'admin_ojs' ||
    profile?.role === 'editor_revista' ||
    profile?.role === 'editor_jefe';

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const [scimagoRes, gsRes] = await Promise.all([
            fetch('/api/live-sync?action=scimago-status', {
              cache: 'no-store',
            })
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null),
            fetch('/api/live-sync?action=google-scholar-metrics', {
              cache: 'no-store',
            })
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null),
          ]);

          if (!active) return;
          if (scimagoRes) setScimagoStatus(scimagoRes);
          if (gsRes?.journals) setScholarMap(gsRes.journals);
        } catch {
          // Ignore non-critical live-sync metadata errors
        }
      })();
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [syncTick]);

  const handleTabChange = useCallback((nextRaw: string) => {
    const next = (
      JOURNAL_TABS.includes(nextRaw as JournalTab) ? nextRaw : 'cards'
    ) as JournalTab;
    setView(next);
    syncParamsToUrl({ tab: next }, URL_DEFAULTS);
  }, []);

  const handleSearchChange = useCallback((nextQ: string) => {
    setSearchQuery(nextQ);
    syncParamsToUrl({ q: nextQ.trim() }, URL_DEFAULTS);
  }, []);

  const handleTypeFilterChange = useCallback((nextTipo: TypeFilter) => {
    setFilter(nextTipo);
    syncParamsToUrl({ tipo: nextTipo }, URL_DEFAULTS);
  }, []);

  const toggleIndexFilter = useCallback((target: IndexFilter) => {
    setIndexFilter((prev) => {
      const next = prev === target ? 'all' : target;
      syncParamsToUrl({ idx: next }, URL_DEFAULTS);
      return next;
    });
  }, []);

  const handleIndexerChange = useCallback((nextIndexer: IndexerKind) => {
    setTimelineTab(nextIndexer);
    syncParamsToUrl({ indexer: nextIndexer }, URL_DEFAULTS);
  }, []);

  const handleResetFilters = useCallback(() => {
    setSearchQuery('');
    setFilter('all');
    setIndexFilter('all');
    syncParamsToUrl({ q: '', tipo: 'all', idx: 'all' }, URL_DEFAULTS);
  }, []);

  const handleUploadScimagoCsv = async (file: File) => {
    try {
      setUploadingScimago(true);
      setSyncFeedback(null);
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/live-sync', { method: 'POST', body: fd });
      const data = await res.json();
      if (res.ok) {
        const message = `Catálogo Mundial SCImago ${data.scimagoYear} actualizado en la nube (${Number(data.totalScimagoJournals).toLocaleString('es-CO')} revistas) y cuartiles SJR sincronizados en Revistas Unisimón.`;
        setSyncFeedback({
          tone: 'success',
          title: 'Catálogo SCImago actualizado',
          message,
        });
        toast.success('Catálogo anual SCImago actualizado.');
        setSyncTick((t) => t + 1);
        await board.loadJournals();
      } else {
        const errMsg = data.error || 'Formato inválido';
        setSyncFeedback({
          tone: 'warning',
          title: 'Error procesando CSV de SCImago',
          message: errMsg,
        });
        toast.error(errMsg);
      }
    } catch {
      setSyncFeedback({
        tone: 'danger',
        title: 'Error de red',
        message: 'No fue posible subir el archivo CSV de SCImago.',
      });
      toast.error('Error de red al subir el CSV de SCImago.');
    } finally {
      setUploadingScimago(false);
      if (scimagoFileRef.current) scimagoFileRef.current.value = '';
    }
  };

  const handleSyncLiveJournals = async () => {
    try {
      setSyncingOjs(true);
      setSyncFeedback(null);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync-unisimon-journals' }),
      });
      const data = await res.json();
      if (res.ok) {
        const message = `Sincronización completada (${data.journalsProcessed} revistas): Índice h y h5 (Google Scholar), CiteScore / Tracker 2026, SJR y ${data.totalNewArticles} artículos nuevos importados desde OJS / Crossref.`;
        setSyncFeedback({
          tone: 'success',
          title: 'Sincronización completada',
          message,
        });
        toast.success('Métricas y artículos OJS sincronizados.');
        setSyncTick((t) => t + 1);
        await board.loadJournals();
      } else {
        const errMsg = data.error || 'Intente nuevamente';
        setSyncFeedback({
          tone: 'warning',
          title: 'Error al sincronizar',
          message: errMsg,
        });
        toast.error(errMsg);
      }
    } catch {
      setSyncFeedback({
        tone: 'danger',
        title: 'Error de red',
        message: 'No se pudo completar la sincronización con OJS / Scholar.',
      });
      toast.error('Error de red al sincronizar revistas.');
    } finally {
      setSyncingOjs(false);
    }
  };

  const handleSyncDimensionsJournals = async () => {
    try {
      setSyncingDimensions(true);
      setSyncFeedback(null);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync-dimensions', scope: 'journals' }),
      });
      const data = await res.json();
      if (res.ok) {
        const updatedCount = Number(data?.result?.journalsUpdated ?? 5);
        const message = `Dimensions AI sincronizado en vivo (${updatedCount} revistas): artículos indexados, citaciones Dimensions, impacto normalizado FCR y atención social Altmetric actualizados.`;
        setSyncFeedback({
          tone: 'success',
          title: 'Dimensions AI sincronizado',
          message,
        });
        toast.success('Métricas Dimensions AI (FCR y Altmetric) actualizadas.');
        setSyncTick((t) => t + 1);
        await board.loadJournals();
      } else {
        const errMsg = data.error || 'No se pudo sincronizar con Dimensions AI.';
        setSyncFeedback({
          tone: 'warning',
          title: 'Error en Dimensions AI',
          message: errMsg,
        });
        toast.error(errMsg);
      }
    } catch {
      setSyncFeedback({
        tone: 'danger',
        title: 'Error de red',
        message: 'No se pudo completar la sincronización con Dimensions AI.',
      });
      toast.error('Error de red al sincronizar Dimensions AI.');
    } finally {
      setSyncingDimensions(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!journalToDelete) return;
    setDeletingJournal(true);
    try {
      const result = await journalService.deleteJournal(journalToDelete.id);
      if (result.success) {
        toast.success(result.message || 'Revista eliminada correctamente.');
        if (detailJournal?.id === journalToDelete.id) {
          setDetailJournal(null);
        }
        setJournalToDelete(null);
        await board.loadJournals();
      } else {
        toast.error(result.message || 'No fue posible eliminar la revista.');
      }
    } catch {
      toast.error('Error del servidor al eliminar la revista.');
    } finally {
      setDeletingJournal(false);
    }
  };

  const assignedJournalId = profile?.journal_id ?? null;

  const roleJournals = useMemo(
    () =>
      board.journals.filter((j) => {
        if (isEditorJefe && assignedJournalId && j.id !== assignedJournalId) {
          return false;
        }
        return true;
      }),
    [board.journals, isEditorJefe, assignedJournalId],
  );

  const portfolioStats = useMemo(() => {
    let scientificCount = 0;
    let academicCount = 0;
    const scopusDist: Record<'Q1' | 'Q2' | 'Q3' | 'Q4' | 'sin_scopus', number> = {
      Q1: 0,
      Q2: 0,
      Q3: 0,
      Q4: 0,
      sin_scopus: 0,
    };
    const publindexDist: Record<'A1' | 'A2' | 'B' | 'C' | 'sin_publindex', number> =
      {
        A1: 0,
        A2: 0,
        B: 0,
        C: 0,
        sin_publindex: 0,
      };

    for (const j of roleJournals) {
      if (j.type === 'cientifica') scientificCount += 1;
      else if (j.type === 'academica') academicCount += 1;

      const sq = j.scopus_quartile;
      if (sq === 'Q1' || sq === 'Q2' || sq === 'Q3' || sq === 'Q4') {
        scopusDist[sq] += 1;
      } else {
        scopusDist.sin_scopus += 1;
      }

      const pc = j.publindex_category;
      if (pc === 'A1' || pc === 'A2' || pc === 'B' || pc === 'C') {
        publindexDist[pc] += 1;
      } else {
        publindexDist.sin_publindex += 1;
      }
    }

    return { scientificCount, academicCount, scopusDist, publindexDist };
  }, [roleJournals]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();

    return roleJournals.filter((j) => {
      if (filter !== 'all' && j.type !== filter) return false;

      if (indexFilter !== 'all') {
        if (indexFilter === 'scopus' && !j.scopus_quartile) return false;
        if (indexFilter === 'sin_scopus' && j.scopus_quartile) return false;
        if (indexFilter === 'publindex' && !j.publindex_category) return false;
        if (indexFilter === 'sin_publindex' && j.publindex_category) return false;
        if (
          (indexFilter === 'Q1' ||
            indexFilter === 'Q2' ||
            indexFilter === 'Q3' ||
            indexFilter === 'Q4') &&
          j.scopus_quartile !== indexFilter
        ) {
          return false;
        }
        if (
          (indexFilter === 'A1' ||
            indexFilter === 'A2' ||
            indexFilter === 'B' ||
            indexFilter === 'C') &&
          j.publindex_category !== indexFilter
        ) {
          return false;
        }
      }

      if (q) {
        const haystack = [
          j.name,
          j.editor_name,
          j.area,
          j.specialty,
          j.issn_online,
          j.issn_print,
          j.scopus_quartile,
          j.publindex_category,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [roleJournals, filter, indexFilter, deferredSearch]);

  const kpiMetrics = useMemo(() => {
    let scopusCount = 0;
    let publindexCount = 0;
    let totalScholarCitations = 0;
    let totalDimensionsDocs = 0;
    let totalDimensionsCitations = 0;
    let totalDimensionsAltmetric = 0;
    let fcrSum = 0;
    let fcrCount = 0;
    let bestJournal = { name: '—', h: 0, h5: 0 };

    for (const j of filtered) {
      if (j.scopus_quartile) scopusCount += 1;
      if (j.publindex_category) publindexCount += 1;

      const gs = scholarMap[j.id];
      totalScholarCitations += Number(gs?.citationsTotal || 0);

      totalDimensionsDocs += Number(j.dimensions_docs_count || 0);
      totalDimensionsCitations += Number(j.dimensions_citations || 0);
      totalDimensionsAltmetric += Number(j.dimensions_altmetric_sum || 0);
      if (j.dimensions_fcr_avg != null && Number(j.dimensions_fcr_avg) > 0) {
        fcrSum += Number(j.dimensions_fcr_avg);
        fcrCount += 1;
      }

      const h = Number(gs?.hIndexTotal || j.h_index || 0);
      const h5 = Number(gs?.hIndexRecent || 0);
      if (h > bestJournal.h) {
        bestJournal = { name: j.name, h, h5 };
      }
    }

    return {
      scopusCount,
      publindexCount,
      totalScholarCitations,
      totalDimensionsDocs,
      totalDimensionsCitations,
      totalDimensionsAltmetric,
      avgDimensionsFcr:
        fcrCount > 0 ? Math.round((fcrSum / fcrCount) * 100) / 100 : null,
      topScholarJournal: bestJournal,
    };
  }, [filtered, scholarMap]);

  const scopusCrossRows = useMemo<MetrikCrossFilterRow[]>(() => {
    const total = Math.max(1, roleJournals.length);
    const defs: Array<{
      id: IndexFilter;
      label: string;
      count: number;
      tone: 'primary' | 'success' | 'warning' | 'danger' | 'neutral';
      hint: string;
    }> = [
      {
        id: 'Q1',
        label: 'Cuartil Q1 (Top 25%)',
        count: portfolioStats.scopusDist.Q1,
        tone: 'primary',
        hint: 'Máxima visibilidad global SJR',
      },
      {
        id: 'Q2',
        label: 'Cuartil Q2 (Top 50%)',
        count: portfolioStats.scopusDist.Q2,
        tone: 'success',
        hint: 'Alto impacto internacional',
      },
      {
        id: 'Q3',
        label: 'Cuartil Q3 (Top 75%)',
        count: portfolioStats.scopusDist.Q3,
        tone: 'warning',
        hint: 'Consolidación internacional',
      },
      {
        id: 'Q4',
        label: 'Cuartil Q4 (Top 100%)',
        count: portfolioStats.scopusDist.Q4,
        tone: 'danger',
        hint: 'Indexación base SJR',
      },
      {
        id: 'sin_scopus',
        label: 'En ruta de indexación SJR',
        count: portfolioStats.scopusDist.sin_scopus,
        tone: 'neutral',
        hint: 'Seguimiento CiteScore / OJS',
      },
    ];

    return defs
      .filter((d) => d.count > 0)
      .map((d) => ({
        id: d.id,
        label: d.label,
        primaryMetric: `${d.count} rev.`,
        secondaryLeft: d.hint,
        secondaryRight: `${Math.round((d.count / total) * 100)}%`,
        sharePct: (d.count / total) * 100,
        tone: d.tone,
      }));
  }, [roleJournals.length, portfolioStats.scopusDist]);

  const publindexCrossRows = useMemo<MetrikCrossFilterRow[]>(() => {
    const total = Math.max(1, roleJournals.length);
    const defs: Array<{
      id: IndexFilter;
      label: string;
      count: number;
      tone: 'primary' | 'info' | 'warning' | 'danger' | 'neutral';
      hint: string;
    }> = [
      {
        id: 'A1',
        label: 'Categoría A1 Minciencias',
        count: portfolioStats.publindexDist.A1,
        tone: 'primary',
        hint: 'Máxima clasificación nacional',
      },
      {
        id: 'A2',
        label: 'Categoría A2 Minciencias',
        count: portfolioStats.publindexDist.A2,
        tone: 'info',
        hint: 'Alta clasificación nacional',
      },
      {
        id: 'B',
        label: 'Categoría B Minciencias',
        count: portfolioStats.publindexDist.B,
        tone: 'warning',
        hint: 'Clasificación media vigente',
      },
      {
        id: 'C',
        label: 'Categoría C Minciencias',
        count: portfolioStats.publindexDist.C,
        tone: 'danger',
        hint: 'Clasificación básica vigente',
      },
      {
        id: 'sin_publindex',
        label: 'En proceso de homologación',
        count: portfolioStats.publindexDist.sin_publindex,
        tone: 'neutral',
        hint: 'Pendiente convocatoria Publindex',
      },
    ];

    return defs
      .filter((d) => d.count > 0)
      .map((d) => ({
        id: d.id,
        label: d.label,
        primaryMetric: `${d.count} rev.`,
        secondaryLeft: d.hint,
        secondaryRight: `${Math.round((d.count / total) * 100)}%`,
        sharePct: (d.count / total) * 100,
        tone: d.tone,
      }));
  }, [roleJournals.length, portfolioStats.publindexDist]);

  const scimagoTotalCount = Number(scimagoStatus?.totalJournals || 32193);
  const hasActiveFilters =
    searchQuery.trim().length > 0 || filter !== 'all' || indexFilter !== 'all';
  const editingJournal = board.currentJournal?.id ? board.currentJournal : null;

  if (board.isListLoading) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={5} rows={6} />
      </MetrikPageShell>
    );
  }

  return (
    <MetrikPageShell>
      <MetrikPageHeader
        eyebrow="PUBLICACIONES SERIADAS OJS · SCOPUS & PUBLINDEX"
        badgeText={
          isEditorJefe
            ? 'Gestión Editorial Asignada'
            : 'Acceso Abierto Diamante'
        }
        badgeTone="primary"
        title="Revistas Científicas Universidad Simón Bolívar"
        description={
          <div className="space-y-1">
            <p>
              {isEditorJefe
                ? 'Gestión editorial, seguimiento de métricas de citación y control de pares evaluadores de tu revista asignada.'
                : 'Seguimiento en tiempo real de cuartiles SCImago SJR, CiteScore Tracker, índice h y h5 en Google Scholar, predictor de ascenso de cuartil y control preventivo de endogamia editorial.'}
            </p>
            <p className="text-xs text-fg-subtle">
              Coordinación OJS: Sharon Andrea Benítez Ayala (Administradora OJS · 5
              Coeditores Ejecutivos) ·{' '}
              <span className="font-mono">sharon.benitez@unisimon.edu.co</span>
            </p>
          </div>
        }
        actions={
          <>
            <MetrikShareViewButton
              title="Revistas Científicas — Universidad Simón Bolívar"
              summaryText={`Portafolio OJS Unisimón (${filtered.length} revistas, ${kpiMetrics.scopusCount} en Scopus SJR, ${kpiMetrics.totalScholarCitations.toLocaleString('es-CO')} citas en Google Scholar).`}
            />

            {canSyncJournals ? (
              <>
                <input
                  ref={scimagoFileRef}
                  type="file"
                  accept=".csv"
                  className="hidden"
                  aria-label="Subir archivo CSV anual de SCImago"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleUploadScimagoCsv(file);
                  }}
                />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      loading={syncingOjs || syncingDimensions || uploadingScimago}
                      leftIcon={<RefreshCw aria-hidden="true" />}
                      rightIcon={<ChevronDown aria-hidden="true" />}
                    >
                      {syncingOjs
                        ? 'Sincronizando OJS...'
                        : syncingDimensions
                          ? 'Sync Dimensions...'
                          : uploadingScimago
                            ? 'Indexando SCImago...'
                            : 'Sincronizar e Importar'}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-72">
                    <DropdownMenuLabel>Conectores de Revistas Científicas</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={syncingOjs || syncingDimensions || uploadingScimago}
                      onSelect={() => void handleSyncLiveJournals()}
                    >
                      <RefreshCw className="size-4 text-primary shrink-0 mr-2" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-fg">
                          Sincronizar OJS + Scopus + Scholar
                        </div>
                        <div className="text-[11px] text-fg-muted">
                          Índice h y h5, cuartiles, CiteScore y artículos OJS
                        </div>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={syncingOjs || syncingDimensions || uploadingScimago}
                      onSelect={() => void handleSyncDimensionsJournals()}
                    >
                      <Target className="size-4 text-info shrink-0 mr-2" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-fg">Sincronizar Dimensions AI</div>
                        <div className="text-[11px] text-fg-muted">
                          Artículos indexados, citas, FCR y Altmetric
                        </div>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={syncingOjs || syncingDimensions || uploadingScimago}
                      onSelect={() => {
                        window.setTimeout(() => {
                          scimagoFileRef.current?.click();
                        }, 0);
                      }}
                    >
                      <Upload className="size-4 text-fg-muted shrink-0 mr-2" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-fg">Importar CSV Anual SCImago</div>
                        <div className="text-[11px] text-fg-muted">
                          Catálogo oficial descargado de scimagojr.com
                        </div>
                      </div>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : null}

            {isAdmin ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Plus aria-hidden="true" />}
                onClick={board.handleOpenCreate}
              >
                Nueva Revista
              </Button>
            ) : null}
          </>
        }
      />

      {/* ─── ALERTAS OPERATIVAS DE CATÁLOGO Y SINCRONIZACIÓN ─── */}
      {scimagoStatus && scimagoStatus.status !== 'up_to_date' ? (
        <Alert
          tone={scimagoStatus.severity === 'critical' ? 'danger' : 'warning'}
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <AlertTitle>
                {scimagoStatus.title || 'Actualización anual SCImago pendiente'}
              </AlertTitle>
              <AlertDescription>{scimagoStatus.message}</AlertDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {scimagoStatus.downloadUrl ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                  className="bg-surface"
                >
                  <a
                    href={scimagoStatus.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    1. Descargar en SCImago
                  </a>
                </Button>
              ) : null}
              {canSyncJournals ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<Upload aria-hidden="true" />}
                  onClick={() => scimagoFileRef.current?.click()}
                >
                  2. Subir CSV nuevo
                </Button>
              ) : null}
            </div>
          </div>
        </Alert>
      ) : null}

      {syncFeedback ? (
        <Alert tone={syncFeedback.tone}>
          <AlertTitle>{syncFeedback.title}</AlertTitle>
          <AlertDescription>{syncFeedback.message}</AlertDescription>
        </Alert>
      ) : null}

      {/* ─── TIRA EJECUTIVA DE 6 KPIs + CONCILIACIÓN PROPORCIONAL ─── */}
      <MetrikKpiStrip
        columns={6}
        items={[
          {
            id: 'total_journals',
            label: hasActiveFilters
              ? 'Revistas filtradas'
              : 'Revistas científicas OJS',
            value: filtered.length,
            hint: `${kpiMetrics.publindexCount} categorizadas vigentes en Publindex`,
            icon: <BookOpen aria-hidden="true" />,
            active: !hasActiveFilters,
            onClick: hasActiveFilters ? handleResetFilters : undefined,
          },
          {
            id: 'scopus_indexed',
            label: 'Indexadas en Scopus',
            value: `${kpiMetrics.scopusCount} (${filtered.length > 0 ? Math.round((kpiMetrics.scopusCount / filtered.length) * 100) : 0}%)`,
            hint: 'Clic para filtrar indexadas SJR',
            icon: <Award aria-hidden="true" />,
            active: indexFilter === 'scopus',
            onClick: () => toggleIndexFilter('scopus'),
          },
          {
            id: 'scholar_citations',
            label: 'Citas Google Scholar',
            value:
              kpiMetrics.totalScholarCitations > 0
                ? kpiMetrics.totalScholarCitations.toLocaleString('es-CO')
                : '—',
            hint: 'Impacto citacional acumulado OJS',
            icon: <BarChart3 aria-hidden="true" />,
          },
          {
            id: 'top_h_index',
            label: 'Mayor Índice h Scholar',
            value:
              kpiMetrics.topScholarJournal.h > 0
                ? `h ${kpiMetrics.topScholarJournal.h}`
                : '—',
            hint:
              kpiMetrics.topScholarJournal.h > 0
                ? `${kpiMetrics.topScholarJournal.name} (h5: ${kpiMetrics.topScholarJournal.h5})`
                : 'Visibilidad regional académica',
            icon: <TrendingUp aria-hidden="true" />,
          },
          {
            id: 'dimensions_impact',
            label: 'Impacto Dimensions AI',
            value:
              kpiMetrics.totalDimensionsCitations > 0
                ? `${kpiMetrics.totalDimensionsCitations.toLocaleString('es-CO')} citas`
                : '—',
            hint:
              kpiMetrics.totalDimensionsDocs > 0
                ? `${kpiMetrics.totalDimensionsDocs.toLocaleString('es-CO')} arts${kpiMetrics.avgDimensionsFcr != null ? ` · FCR ${kpiMetrics.avgDimensionsFcr.toFixed(2)}x` : ''} · Altmetric ${kpiMetrics.totalDimensionsAltmetric.toLocaleString('es-CO')}`
                : 'Sincronización Dimensions DSL v2',
            icon: <Target aria-hidden="true" />,
          },
          {
            id: 'scimago_world',
            label: 'Catálogo mundial SCImago',
            value: scimagoTotalCount.toLocaleString('es-CO'),
            hint:
              scimagoStatus?.status === 'up_to_date'
                ? `Al día · Corte: ${scimagoStatus?.nextExpectedWindow || 'Mayo 2027'}`
                : 'Pendiente actualización anual CSV',
            icon: <Globe aria-hidden="true" />,
          },
        ]}
      />

      {roleJournals.length > 0 ? (
        <Card className="rounded-xl border border-border bg-surface shadow-xs">
          <CardContent className="p-4 sm:px-5 sm:py-4 grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
            <div className="space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                  Composición Scopus / SCImago SJR
                </span>
                <span className="font-mono text-xs tabular-nums text-fg-muted">
                  {roleJournals.length - portfolioStats.scopusDist.sin_scopus} de{' '}
                  {roleJournals.length} indexadas
                </span>
              </div>
              <MetrikSegmentedBar
                ariaLabel="Distribución de revistas por cuartil Scopus SJR"
                segments={[
                  {
                    id: 'q1',
                    label: 'Q1',
                    value: portfolioStats.scopusDist.Q1,
                    tone: 'primary',
                    detail: `${portfolioStats.scopusDist.Q1}`,
                  },
                  {
                    id: 'q2',
                    label: 'Q2',
                    value: portfolioStats.scopusDist.Q2,
                    tone: 'success',
                    detail: `${portfolioStats.scopusDist.Q2}`,
                  },
                  {
                    id: 'q3',
                    label: 'Q3',
                    value: portfolioStats.scopusDist.Q3,
                    tone: 'warning',
                    detail: `${portfolioStats.scopusDist.Q3}`,
                  },
                  {
                    id: 'q4',
                    label: 'Q4',
                    value: portfolioStats.scopusDist.Q4,
                    tone: 'danger',
                    detail: `${portfolioStats.scopusDist.Q4}`,
                  },
                  {
                    id: 'sin_scopus',
                    label: 'En ruta SJR',
                    value: portfolioStats.scopusDist.sin_scopus,
                    tone: 'neutral',
                    detail: `${portfolioStats.scopusDist.sin_scopus}`,
                  },
                ]}
              />
            </div>

            <div className="space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                  Composición Publindex Minciencias
                </span>
                <span className="font-mono text-xs tabular-nums text-fg-muted">
                  {roleJournals.length - portfolioStats.publindexDist.sin_publindex}{' '}
                  de {roleJournals.length} categorizadas
                </span>
              </div>
              <MetrikSegmentedBar
                ariaLabel="Distribución de revistas por categoría Publindex"
                segments={[
                  {
                    id: 'a1',
                    label: 'A1',
                    value: portfolioStats.publindexDist.A1,
                    tone: 'primary',
                    detail: `${portfolioStats.publindexDist.A1}`,
                  },
                  {
                    id: 'a2',
                    label: 'A2',
                    value: portfolioStats.publindexDist.A2,
                    tone: 'info',
                    detail: `${portfolioStats.publindexDist.A2}`,
                  },
                  {
                    id: 'b',
                    label: 'B',
                    value: portfolioStats.publindexDist.B,
                    tone: 'warning',
                    detail: `${portfolioStats.publindexDist.B}`,
                  },
                  {
                    id: 'c',
                    label: 'C',
                    value: portfolioStats.publindexDist.C,
                    tone: 'danger',
                    detail: `${portfolioStats.publindexDist.C}`,
                  },
                  {
                    id: 'sin_pub',
                    label: 'Sin categoría',
                    value: portfolioStats.publindexDist.sin_publindex,
                    tone: 'neutral',
                    detail: `${portfolioStats.publindexDist.sin_publindex}`,
                  },
                ]}
              />
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* ─── NAVEGACIÓN DE 5 PESTAÑAS CON SINCRONIZACIÓN URL (?tab=...) ─── */}
      <Tabs value={view} onValueChange={handleTabChange} className="space-y-4">
        <MetrikScrollableTabsList>
          <TabsTrigger value="cards">
            <LayoutGrid className="size-4 mr-1.5" aria-hidden="true" />
            <span>Revistas</span>
            <span className="ml-1.5 font-mono text-[11px] tabular-nums text-fg-subtle">
              ({filtered.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="timeline">
            <BarChart3 className="size-4 mr-1.5" aria-hidden="true" />
            <span>Histórico Indexación</span>
          </TabsTrigger>
          <TabsTrigger value="metrics">
            <TrendingUp className="size-4 mr-1.5" aria-hidden="true" />
            <span>Evolución Métricas</span>
          </TabsTrigger>
          <TabsTrigger value="predictor">
            <Target className="size-4 mr-1.5" aria-hidden="true" />
            <span>Predictor Cuartil</span>
          </TabsTrigger>
          <TabsTrigger value="peer_endogamy">
            <ShieldCheck className="size-4 mr-1.5" aria-hidden="true" />
            <span>Pares y Endogamia</span>
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {/* ─── TAB 1: PORTAFOLIO DE REVISTAS (TARJETAS + CROSS-FILTERING) ─── */}
        <TabsContent value="cards" className="space-y-4">
          {roleJournals.length > 1 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <MetrikCrossFilterCard
                eyebrow="CROSS-FILTERING SJR"
                title="Cuartiles Scopus / SCImago"
                icon={<Globe aria-hidden="true" />}
                rows={scopusCrossRows}
                selectedId={indexFilter}
                onSelect={(id) => toggleIndexFilter(id as IndexFilter)}
              />
              <MetrikCrossFilterCard
                eyebrow="CROSS-FILTERING NACIONAL"
                title="Categorización Publindex Minciencias"
                icon={<Award aria-hidden="true" />}
                rows={publindexCrossRows}
                selectedId={indexFilter}
                onSelect={(id) => toggleIndexFilter(id as IndexFilter)}
              />
            </div>
          ) : null}

          <Card className="rounded-xl border border-border bg-surface shadow-xs">
            <CardContent className="p-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <MetrikSearchInput
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder="Buscar por nombre, área, editor o ISSN..."
                ariaLabel="Buscar revista científica por nombre, área o ISSN"
                className="w-full sm:max-w-md"
              />

              {portfolioStats.academicCount > 0 ? (
                <MetrikChipFilterBar
                  ariaLabel="Filtrar por tipo de revista"
                  value={filter}
                  onChange={handleTypeFilterChange}
                  items={[
                    {
                      value: 'all',
                      label: 'Todas',
                      count: roleJournals.length,
                    },
                    {
                      value: 'cientifica',
                      label: 'Científicas',
                      count: portfolioStats.scientificCount,
                    },
                    {
                      value: 'academica',
                      label: 'Académicas',
                      count: portfolioStats.academicCount,
                    },
                  ]}
                  className="sm:w-auto"
                />
              ) : (
                <div className="inline-flex items-center gap-2 text-xs font-medium text-fg-muted">
                  <CheckCircle2
                    className="size-4 text-primary shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Acceso Abierto Diamante (OJS) · Sin cobro de APC a autores
                  </span>
                </div>
              )}
            </CardContent>
          </Card>

          <MetrikActiveFilterBar
            visible={hasActiveFilters}
            summary={
              <span>
                Mostrando <strong className="text-fg">{filtered.length}</strong> de{' '}
                {roleJournals.length} revistas
                {indexFilter !== 'all'
                  ? ` · Índice: ${describeIndexFilter(indexFilter)}`
                  : ''}
                {filter !== 'all'
                  ? ` · Tipo: ${filter === 'cientifica' ? 'Científica' : 'Académica'}`
                  : ''}
                {searchQuery.trim()
                  ? ` · Búsqueda: "${searchQuery.trim()}"`
                  : ''}
              </span>
            }
            onReset={handleResetFilters}
          />

          {filtered.length === 0 ? (
            <EmptyState
              icon={<BookOpen aria-hidden="true" />}
              title="No se encontraron revistas"
              description="Ajusta los criterios de búsqueda o restablece los filtros interactivos."
              action={
                hasActiveFilters ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleResetFilters}
                  >
                    Restablecer filtros
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filtered.map((j) => {
                const gs = scholarMap[j.id];
                const shareSummary = [
                  `${j.name} (${j.type === 'cientifica' ? 'Revista Científica OJS' : 'Revista Académica'})`,
                  j.issn_online ? `eISSN: ${j.issn_online}` : null,
                  j.scopus_quartile ? `Scopus ${j.scopus_quartile}` : null,
                  j.publindex_category ? `Publindex ${j.publindex_category}` : null,
                  gs
                    ? `Google Scholar h: ${gs.hIndexTotal} · h5: ${gs.hIndexRecent} (${Number(gs.citationsTotal).toLocaleString('es-CO')} citas)`
                    : j.h_index
                      ? `Índice h: ${j.h_index}`
                      : null,
                ]
                  .filter(Boolean)
                  .join(' · ');

                const targetJournalPath = canOpenJournalProfile
                  ? `/journals/${j.id}`
                  : '/journals';
                const journalDetailUrl =
                  typeof window !== 'undefined'
                    ? `${window.location.origin}${targetJournalPath}`
                    : targetJournalPath;

                const cardHeaderInner = (
                  <>
                    <div
                      aria-hidden="true"
                      className={cn(
                        'size-11 rounded-xl border flex items-center justify-center shrink-0',
                        j.type === 'cientifica'
                          ? 'bg-primary-soft border-primary/25 text-primary'
                          : 'bg-warning-soft border-warning/30 text-warning',
                      )}
                    >
                      <BookOpen className="size-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <CardTitle
                        className={cn(
                          'font-display text-base font-semibold text-fg transition-colors duration-fast',
                          canOpenJournalProfile && 'group-hover:text-primary',
                        )}
                      >
                        {j.name}
                      </CardTitle>
                      <p className="font-mono text-[11px] text-fg-muted mt-0.5 truncate">
                        {j.issn_online ? `eISSN: ${j.issn_online}` : 'Sin eISSN'}
                        {j.issn_print ? ` · Print: ${j.issn_print}` : ''}
                      </p>
                    </div>
                  </>
                );

                return (
                  <Card
                    key={j.id}
                    className="rounded-xl border border-border bg-surface shadow-xs hover:border-border-strong transition-colors duration-fast flex flex-col justify-between min-w-0"
                  >
                    <div>
                      <CardHeader className="px-4 pt-4 pb-3 flex flex-row items-start justify-between gap-3">
                        {canOpenJournalProfile ? (
                          <Link
                            href={`/journals/${j.id}`}
                            className="flex items-start gap-3 min-w-0 flex-1 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                          >
                            {cardHeaderInner}
                          </Link>
                        ) : (
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            {cardHeaderInner}
                          </div>
                        )}

                        {isAdmin ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Eliminar revista ${j.name}`}
                            onClick={() => setJournalToDelete(j)}
                            className="shrink-0 text-fg-subtle hover:text-danger hover:bg-danger-soft/50"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        ) : null}
                      </CardHeader>

                      <CardContent className="px-4 pb-3 space-y-3">
                        {j.area || j.specialty ? (
                          <p className="text-xs text-fg-muted line-clamp-2">
                            {[j.area, j.specialty].filter(Boolean).join(' · ')}
                          </p>
                        ) : null}

                        <div className="flex flex-wrap gap-1.5">
                          <Badge
                            tone={j.type === 'cientifica' ? 'primary' : 'warning'}
                            size="sm"
                          >
                            {j.type === 'cientifica'
                              ? 'Científica OJS'
                              : 'Académica'}
                          </Badge>

                          {j.scopus_quartile ? (
                            <Badge
                              tone={getQuartileBadgeTone(j.scopus_quartile)}
                              size="sm"
                              className="font-mono font-bold"
                            >
                              Scopus {j.scopus_quartile}
                            </Badge>
                          ) : null}

                          {j.publindex_category ? (
                            <Badge
                              tone={getPublindexBadgeTone(j.publindex_category)}
                              size="sm"
                              className="font-mono font-semibold"
                            >
                              Publindex {j.publindex_category}
                            </Badge>
                          ) : null}

                          {gs ? (
                            <>
                              <Badge
                                tone="info"
                                size="sm"
                                className="tabular-nums"
                                title={`Google Scholar — Índice h Total: ${gs.hIndexTotal} | h5 (${gs.sinceLabel || '5 años'}): ${gs.hIndexRecent} | i10: ${gs.i10Total}`}
                              >
                                <GraduationCap
                                  className="size-3"
                                  aria-hidden="true"
                                />
                                <span>
                                  h: {gs.hIndexTotal} · h5: {gs.hIndexRecent}
                                </span>
                              </Badge>
                              <Badge
                                tone="neutral"
                                size="sm"
                                className="font-mono tabular-nums"
                                title={`Citas recientes (${gs.sinceLabel || '5 años'}): ${Number(gs.citationsRecent).toLocaleString('es-CO')}`}
                              >
                                {Number(gs.citationsTotal).toLocaleString('es-CO')}{' '}
                                citas
                              </Badge>
                            </>
                          ) : j.h_index ? (
                            <Badge
                              tone="neutral"
                              size="sm"
                              className="font-mono tabular-nums"
                            >
                              Índice h: {j.h_index}
                            </Badge>
                          ) : null}

                          {(j.dimensions_docs_count ?? 0) > 0 ? (
                            <>
                              <Badge
                                tone="primary"
                                size="sm"
                                className="font-mono tabular-nums"
                                title={`Dimensions AI (${j.dimensions_source_id || 'OJS'}): ${Number(j.dimensions_docs_count || 0).toLocaleString('es-CO')} artículos · ${Number(j.dimensions_citations || 0).toLocaleString('es-CO')} citas`}
                              >
                                Dimensions:{' '}
                                {Number(j.dimensions_docs_count || 0).toLocaleString(
                                  'es-CO',
                                )}{' '}
                                arts ·{' '}
                                {Number(j.dimensions_citations || 0).toLocaleString(
                                  'es-CO',
                                )}{' '}
                                citas
                              </Badge>
                              {j.dimensions_fcr_avg != null ? (
                                <Badge
                                  tone={
                                    Number(j.dimensions_fcr_avg) >= 1
                                      ? 'success'
                                      : 'neutral'
                                  }
                                  size="sm"
                                  className="font-mono tabular-nums"
                                  title="Field Citation Ratio (Dimensions AI): 1,00 representa el promedio mundial normalizado por disciplina y año"
                                >
                                  FCR {Number(j.dimensions_fcr_avg).toFixed(2)}x
                                </Badge>
                              ) : null}
                              {(j.dimensions_altmetric_sum ?? 0) > 0 ? (
                                <Badge
                                  tone="accent"
                                  size="sm"
                                  className="font-mono tabular-nums"
                                  title={`Atención social y mediática Altmetric acumulada en ${Number(j.dimensions_altmetric_docs || 0)} artículos`}
                                >
                                  Altmetric{' '}
                                  {Number(
                                    j.dimensions_altmetric_sum || 0,
                                  ).toLocaleString('es-CO')}
                                </Badge>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      </CardContent>
                    </div>

                    <CardFooter className="px-4 py-3 border-t border-border flex flex-wrap items-center justify-between gap-2">
                      {canOpenJournalProfile ? (
                        <Button
                          asChild
                          variant="secondary"
                          size="sm"
                          rightIcon={<ArrowRight aria-hidden="true" />}
                        >
                          <Link href={`/journals/${j.id}`}>Abrir revista</Link>
                        </Button>
                      ) : (
                        <Badge tone="neutral" size="sm">
                          Vista general
                        </Badge>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          leftIcon={<Eye aria-hidden="true" />}
                          onClick={() => setDetailJournal(j)}
                        >
                          Detalle
                        </Button>
                        <MetrikNativeShareButton
                          title={`${j.name} — Revista Científica Unisimón`}
                          text={shareSummary}
                          url={journalDetailUrl}
                          label="Compartir"
                          variant="outline"
                          size="sm"
                        />
                      </div>
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* ─── TAB 2: HISTÓRICO DE INDEXACIÓN ─── */}
        <TabsContent value="timeline">
          <IndexationTimeline
            indexer={timelineTab}
            onIndexerChange={handleIndexerChange}
          />
        </TabsContent>

        {/* ─── TAB 3: EVOLUCIÓN DE MÉTRICAS ─── */}
        <TabsContent value="metrics">
          <MetricsTimeline />
        </TabsContent>

        {/* ─── TAB 4: PREDICTOR DE CUARTIL ─── */}
        <TabsContent value="predictor">
          <JournalQuartilePredictor />
        </TabsContent>

        {/* ─── TAB 5: PARES Y ENDOGAMIA ─── */}
        <TabsContent value="peer_endogamy">
          <PeerBankAndEndogamyPanel />
        </TabsContent>
      </Tabs>

      {/* ─── SHEET DE FICHA EJECUTIVA RÁPIDA DE REVISTA ─── */}
      <MetrikResponsiveSheet
        open={Boolean(detailJournal)}
        onOpenChange={(open) => {
          if (!open) setDetailJournal(null);
        }}
        eyebrow="FICHA EDITORIAL OJS"
        title={detailJournal?.name || 'Detalle de revista'}
        description={
          detailJournal
            ? [detailJournal.area, detailJournal.specialty]
                .filter(Boolean)
                .join(' · ') || 'Publicación seriada Universidad Simón Bolívar'
            : undefined
        }
        desktopClassName="sm:max-w-xl"
      >
        {detailJournal ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge
                tone={detailJournal.type === 'cientifica' ? 'primary' : 'warning'}
                dot
              >
                {detailJournal.type === 'cientifica'
                  ? 'Revista Científica OJS'
                  : 'Revista Académica'}
              </Badge>
              {detailJournal.scopus_quartile ? (
                <Badge
                  tone={getQuartileBadgeTone(detailJournal.scopus_quartile)}
                  className="font-mono font-bold"
                >
                  Scopus {detailJournal.scopus_quartile}
                </Badge>
              ) : null}
              {detailJournal.publindex_category ? (
                <Badge
                  tone={getPublindexBadgeTone(detailJournal.publindex_category)}
                  className="font-mono font-semibold"
                >
                  Publindex {detailJournal.publindex_category}
                </Badge>
              ) : null}
            </div>

            {scholarMap[detailJournal.id] ? (
              <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-border bg-surface-muted/50 p-3.5 text-xs tabular-nums">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Índice h
                  </div>
                  <div className="font-display text-lg font-bold text-primary mt-0.5">
                    {scholarMap[detailJournal.id].hIndexTotal}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Índice h5
                  </div>
                  <div className="font-display text-lg font-bold text-info mt-0.5">
                    {scholarMap[detailJournal.id].hIndexRecent}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Citas totales
                  </div>
                  <div className="font-display text-lg font-bold text-fg mt-0.5">
                    {Number(
                      scholarMap[detailJournal.id].citationsTotal,
                    ).toLocaleString('es-CO')}
                  </div>
                </div>
              </div>
            ) : null}

            {(detailJournal.dimensions_docs_count ?? 0) > 0 ? (
              <div className="space-y-2 rounded-xl border border-border bg-surface-muted/40 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    Impacto Internacional · Dimensions AI
                  </span>
                  {detailJournal.dimensions_source_id ? (
                    <span className="font-mono text-[10px] text-fg-muted">
                      {detailJournal.dimensions_source_id}
                    </span>
                  ) : null}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Artículos
                    </div>
                    <div className="font-display text-base font-bold text-fg mt-0.5">
                      {Number(
                        detailJournal.dimensions_docs_count || 0,
                      ).toLocaleString('es-CO')}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Citas Dimensions
                    </div>
                    <div className="font-display text-base font-bold text-primary mt-0.5">
                      {Number(
                        detailJournal.dimensions_citations || 0,
                      ).toLocaleString('es-CO')}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      FCR promedio
                    </div>
                    <div className="font-display text-base font-bold text-info mt-0.5">
                      {detailJournal.dimensions_fcr_avg != null
                        ? `${Number(detailJournal.dimensions_fcr_avg).toFixed(2)}x`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Altmetric
                    </div>
                    <div className="font-display text-base font-bold text-fg mt-0.5">
                      {Number(
                        detailJournal.dimensions_altmetric_sum || 0,
                      ).toLocaleString('es-CO')}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {detailJournal.description ? (
              <p className="text-sm text-fg-muted leading-relaxed">
                {detailJournal.description}
              </p>
            ) : null}

            <dl className="space-y-2 text-sm">
              <div className="flex flex-col sm:flex-row sm:justify-between gap-1 py-1.5 border-b border-border">
                <dt className="text-fg-muted">eISSN / ISSN impreso</dt>
                <dd className="font-mono text-xs text-fg sm:text-right">
                  {[
                    detailJournal.issn_online
                      ? `eISSN ${detailJournal.issn_online}`
                      : null,
                    detailJournal.issn_print
                      ? `Print ${detailJournal.issn_print}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'No registrado'}
                </dd>
              </div>
              <div className="flex flex-col sm:flex-row sm:justify-between gap-1 py-1.5 border-b border-border">
                <dt className="text-fg-muted">Editor(a) en jefe</dt>
                <dd className="font-medium text-fg sm:text-right">
                  {detailJournal.editor_name || 'Por asignar'}
                </dd>
              </div>
              <div className="flex flex-col sm:flex-row sm:justify-between gap-1 py-1.5 border-b border-border">
                <dt className="text-fg-muted">Correo editorial</dt>
                <dd className="font-mono text-xs text-fg sm:text-right break-all">
                  {detailJournal.editor_email || 'No registrado'}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap gap-2">
              {detailJournal.ojs_url ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <a
                    href={detailJournal.ojs_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Portal OJS
                  </a>
                </Button>
              ) : null}
              {detailJournal.google_scholar_url ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <a
                    href={detailJournal.google_scholar_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Google Scholar
                  </a>
                </Button>
              ) : null}
            </div>

            <SheetFooter className="pt-4 border-t border-border">
              <MetrikNativeShareButton
                title={`${detailJournal.name} — Universidad Simón Bolívar`}
                text={`${detailJournal.name} · ${detailJournal.scopus_quartile ? `Scopus ${detailJournal.scopus_quartile}` : 'Portal OJS Unisimón'} · ${detailJournal.publindex_category ? `Publindex ${detailJournal.publindex_category}` : ''}`}
                url={
                  typeof window !== 'undefined'
                    ? `${window.location.origin}${canOpenJournalProfile ? `/journals/${detailJournal.id}` : '/journals'}`
                    : canOpenJournalProfile
                      ? `/journals/${detailJournal.id}`
                      : '/journals'
                }
                label="Compartir ficha"
              />
              {isAdmin ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<Pencil aria-hidden="true" />}
                  onClick={() => {
                    const target = detailJournal;
                    setDetailJournal(null);
                    void board.handleOpenEdit(target);
                  }}
                >
                  Editar
                </Button>
              ) : null}
              {canOpenJournalProfile ? (
                <Button
                  asChild
                  variant="secondary"
                  size="sm"
                  rightIcon={<ArrowRight aria-hidden="true" />}
                >
                  <Link href={`/journals/${detailJournal.id}`}>
                    Ir al tablero completo
                  </Link>
                </Button>
              ) : null}
            </SheetFooter>
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* ─── CONFIRMACIÓN ACCESIBLE DE BORRADO (<AlertDialog>) ─── */}
      <AlertDialog
        open={Boolean(journalToDelete)}
        onOpenChange={(open) => {
          if (!open && !deletingJournal) setJournalToDelete(null);
        }}
      >
        <AlertDialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar revista científica?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción eliminará permanentemente{' '}
              <strong className="text-fg">{journalToDelete?.name}</strong> junto
              con sus indexaciones, enlaces y series históricas asociadas. No se
              puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingJournal}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={deletingJournal}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDelete();
              }}
              className="bg-danger text-white hover:bg-danger/90"
            >
              {deletingJournal ? 'Eliminando...' : 'Sí, eliminar revista'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ─── FORMULARIO DE CREACIÓN / EDICIÓN DE REVISTA (CARGA DINÁMICA) ─── */}
      {board.isFormOpen ? (
        <JournalForm
          key={editingJournal?.id || 'new'}
          isOpen={board.isFormOpen}
          onClose={() => board.setIsFormOpen(false)}
          onSaved={board.loadJournals}
          journal={editingJournal}
        />
      ) : null}
    </MetrikPageShell>
  );
}

export default function JournalsPage() {
  return (
    <JournalProvider>
      <JournalsPageContent />
    </JournalProvider>
  );
}
