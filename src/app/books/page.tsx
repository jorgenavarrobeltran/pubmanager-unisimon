'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  Globe,
  Layers,
  Library,
  List,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Target,
  Trash2,
  Upload,
  Users,
  Wallet,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  type BookMincienciasReadiness,
  type BookMincienciasReadinessTier,
  evaluateBookMincienciasReadiness,
} from '@/lib/booksMincienciasReadiness';
import {
  BOOK_STAGES,
  BOOK_STATUSES,
  BOOK_TYPES,
  EDITION_TYPES,
} from '@/lib/constants';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import { logExportDownload } from '@/lib/exportAuditClient';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import type { BookFormRecord } from '@/components/BookForm';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  Label,
  MetrikActiveFilterBar,
  type MetrikBadgeTone,
  MetrikChipFilterBar,
  type MetrikChipFilterItem,
  MetrikCrossFilterCard,
  type MetrikCrossFilterRow,
  MetrikErrorState,
  MetrikKpiStrip,
  type MetrikKpiItem,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  MetrikSegmentedBar,
  type MetrikSegmentItem,
  type MetrikSegmentTone,
  MetrikShareViewButton,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsTrigger,
  toast,
} from '@/components/ui/metrik-patterns';

const BookForm = dynamic(() => import('@/components/BookForm'), {
  loading: () => <MetrikLoadingState kpiCount={4} rows={5} />,
});
const BookStats = dynamic(() => import('@/components/BookStats'), {
  loading: () => <MetrikLoadingState kpiCount={4} rows={5} />,
});
const CamlibroCollaboratorsAudit = dynamic(
  () => import('@/components/CamlibroCollaboratorsAudit'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);
const BooksSimehIntelligenceTab = dynamic(
  () => import('@/components/BooksSimehIntelligenceTab'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);
const OfficePhysicalInventoryTab = dynamic(
  () => import('@/components/OfficePhysicalInventoryTab'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);
const MincienciasPreventiveAuditor = dynamic(
  () => import('@/components/MincienciasPreventiveAuditor'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);

interface Book {
  id: string;
  code: string | null;
  title: string;
  isbn_digital: string | null;
  isbn_print: string | null;
  current_stage: string;
  status: string;
  year_published: number | null;
  book_type: string | null;
  edition_type: string | null;
  editorial: string | null;
  format: string | null;
  tipo_minciencias: string | null;
  subtipo_minciencias: string | null;
  num_authors: number | null;
  num_chapters: number | null;
  author_names?: string[];
  repository_url?: string | null;
  doi?: string | null;
  faculty_name?: string;
  final_cost?: number | null;
  purchase_order_number?: string | null;
  dimensions_id?: string | null;
  dimensions_citations?: number | null;
  dimensions_fcr?: number | null;
  dimensions_altmetric?: number | null;
  dimensions_chapters_citations?: number | null;
  dimensions_synced_at?: string | null;
  page_count?: number | null;
  deposit_number?: string | null;
  has_credit_cert?: boolean | null;
  has_endorsement_cert?: boolean | null;
  has_peer_eval?: boolean | null;
  editorial_committee_act?: string | null;
  research_group_code?: string | null;
  minciencias_category?: string | null;
  open_access?: boolean | null;
  compilatio_pct?: number | null;
  minciencias_readiness?: BookMincienciasReadiness;
  created_at?: string | null;
  updated_at?: string | null;
}

type BookTab =
  | 'catalog'
  | 'minciencias'
  | 'office_inventory'
  | 'stats'
  | 'audit'
  | 'simeh_omp';

type SortOption =
  | 'recent'
  | 'readiness_desc'
  | 'readiness_asc'
  | 'cost_desc'
  | 'year_desc'
  | 'year_asc'
  | 'title_asc'
  | 'title_desc'
  | 'authors_desc'
  | 'chapters_desc';

type ReadinessFilter = 'ALL' | BookMincienciasReadinessTier;

type KpiScopeFilter =
  | 'all'
  | 'bonga'
  | 'isbn_print'
  | 'doi'
  | 'dimensions'
  | 'oc_datawave';

interface SyncNotice {
  tone: 'success' | 'warning' | 'danger';
  title: string;
  message: string;
}

const BOOK_TABS: readonly BookTab[] = [
  'catalog',
  'minciencias',
  'office_inventory',
  'stats',
  'audit',
  'simeh_omp',
];

const READINESS_FILTERS: readonly ReadinessFilter[] = [
  'ALL',
  'LISTO_100',
  'SUBSANABLE',
  'BRECHA_CRITICA',
  'NO_APLICA_NO_ESP',
];

const READINESS_FILTER_LABELS: Record<Exclude<ReadinessFilter, 'ALL'>, string> = {
  LISTO_100: 'Listo 100% Minciencias',
  SUBSANABLE: 'Subsanable (65–99%)',
  BRECHA_CRITICA: 'Brecha crítica (< 65%)',
  NO_APLICA_NO_ESP: 'No Especializada (NO_ESP)',
};

const READINESS_BADGE_TONE: Record<BookMincienciasReadinessTier, MetrikBadgeTone> = {
  LISTO_100: 'success',
  SUBSANABLE: 'warning',
  BRECHA_CRITICA: 'danger',
  NO_APLICA_NO_ESP: 'info',
};

const READINESS_PROGRESS_TONE: Record<
  BookMincienciasReadinessTier,
  'primary' | 'success' | 'warning' | 'danger'
> = {
  LISTO_100: 'success',
  SUBSANABLE: 'warning',
  BRECHA_CRITICA: 'danger',
  NO_APLICA_NO_ESP: 'primary',
};

function resolveBookReadiness(book: Book): BookMincienciasReadiness {
  if (book.minciencias_readiness) {
    return book.minciencias_readiness;
  }
  return evaluateBookMincienciasReadiness(
    book as unknown as Record<string, unknown>,
    [],
  );
}

const UNASSIGNED_FACULTY = 'Sin facultad asignada';

const STATUS_BADGE_TONE: Record<string, MetrikBadgeTone> = {
  publicado: 'success',
  en_proceso: 'info',
  pausado: 'warning',
  cancelado: 'danger',
  isbn_fantasma: 'neutral',
};

const STATUS_SEGMENT_TONE: Record<string, MetrikSegmentTone> = {
  publicado: 'success',
  en_proceso: 'info',
  pausado: 'warning',
  cancelado: 'danger',
  isbn_fantasma: 'neutral',
};

const KPI_SCOPE_LABELS: Record<Exclude<KpiScopeFilter, 'all'>, string> = {
  bonga: 'Acceso abierto Bonga',
  isbn_print: 'Con ISBN impreso',
  doi: 'Con DOI / Crossref',
  dimensions: 'En Dimensions AI',
  oc_datawave: 'Con orden de compra DataWave',
};

const copFormatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});

function formatCOP(amount: number): string {
  return copFormatter.format(amount);
}

function stageLabel(key: string): string {
  return BOOK_STAGES.find((s) => s.key === key)?.label || key;
}

function statusLabel(key: string): string {
  return BOOK_STATUSES.find((s) => s.key === key)?.label || key;
}

function typeLabel(key: string): string {
  return BOOK_TYPES.find((t) => t.key === key)?.label || key || 'Sin clasificar';
}

function editionLabel(key: string): string {
  return EDITION_TYPES.find((e) => e.key === key)?.label || key || '—';
}

export default function BooksPage() {
  const { loading: authLoading, hasAccess, isReadOnly } = useAuth();
  const canEdit = !isReadOnly('books');

  const [books, setBooks] = useState<Book[]>([]);
  const [chapters, setChapters] = useState<{ id: string; book_id: string }[]>([]);
  const [authorLinks, setAuthorLinks] = useState<
    { book_id: string; person_id: string; role: string }[]
  >([]);
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // URL-synced navigation & cross-filtering state
  const [activeTab, setActiveTab] = useState<BookTab>(() =>
    readInitialUrlParam<BookTab>('tab', 'catalog', BOOK_TABS),
  );
  const [stageFilter, setStageFilter] = useState<string>(() =>
    readInitialUrlParam<string>('stage', 'all'),
  );
  const [facultyFilter, setFacultyFilter] = useState<string>(() =>
    readInitialUrlParam<string>('fac', 'all'),
  );
  const [statusFilter, setStatusFilter] = useState<string>(() =>
    readInitialUrlParam<string>('status', 'all'),
  );
  const [typeFilter, setTypeFilter] = useState<string>(() =>
    readInitialUrlParam<string>('type', 'all'),
  );
  const [yearFilter, setYearFilter] = useState<string>(() =>
    readInitialUrlParam<string>('year', 'all'),
  );
  const [readinessFilter, setReadinessFilter] = useState<ReadinessFilter>(() =>
    readInitialUrlParam<ReadinessFilter>('readiness', 'ALL', READINESS_FILTERS),
  );
  const [kpiScopeFilter, setKpiScopeFilter] = useState<KpiScopeFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('recent');

  // Sheets, Forms & Dialogs
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingBook, setEditingBook] = useState<BookFormRecord | null>(null);
  const [loadingEditId, setLoadingEditId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Book | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Sync & CSV upload states
  const [syncingBonga, setSyncingBonga] = useState(false);
  const [syncingDimensions, setSyncingDimensions] = useState(false);
  const [uploadingCamlibro, setUploadingCamlibro] = useState(false);
  const [syncNotice, setSyncNotice] = useState<SyncNotice | null>(null);
  const camlibroFileRef = useRef<HTMLInputElement | null>(null);

  const loadBooks = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/books-catalog', {
        cache: 'no-store',
        headers: { 'X-SIGED-Client': 'books-ui' },
      });
      if (!res.ok) {
        throw new Error(
          'No fue posible consultar el catálogo editorial de libros.',
        );
      }
      const json = await res.json();
      if (Array.isArray(json.books)) {
        setBooks(json.books as Book[]);
        setStatsLoaded(false);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Error de conexión al cargar el catálogo de libros.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const handleReloadCatalog = useCallback(() => {
    void loadBooks(true);
  }, [loadBooks]);

  // Initial load scheduled via macrotask (`react-hooks/set-state-in-effect` compliant)
  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadBooks(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadBooks]);

  // URL query parameter synchronization (`?tab=...&stage=...&fac=...`)
  useEffect(() => {
    syncParamsToUrl(
      {
        tab: activeTab,
        stage: stageFilter,
        fac: facultyFilter,
        status: statusFilter,
        type: typeFilter,
        year: yearFilter,
        readiness: readinessFilter,
      },
      {
        tab: 'catalog',
        stage: 'all',
        fac: 'all',
        status: 'all',
        type: 'all',
        year: 'all',
        readiness: 'ALL',
      },
    );
  }, [
    activeTab,
    stageFilter,
    facultyFilter,
    statusFilter,
    typeFilter,
    yearFilter,
    readinessFilter,
  ]);

  // Lazy-load detailed chapter/author links ONLY when opening the Estadísticas tab
  useEffect(() => {
    if (activeTab !== 'stats' || statsLoaded) return;
    let cancelled = false;
    const id = window.setTimeout(() => {
      fetch('/api/books-catalog?includeStats=1', {
        cache: 'no-store',
        headers: { 'X-SIGED-Client': 'books-ui' },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (cancelled || !json) return;
          if (Array.isArray(json.chapters)) setChapters(json.chapters);
          if (Array.isArray(json.authorLinks)) setAuthorLinks(json.authorLinks);
          setStatsLoaded(true);
        })
        .catch(() => {});
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [activeTab, statsLoaded]);

  // Pre-aggregated map of book_id -> author names + available years & faculties in single pass
  const { bookAuthorsMap, availableYears, availableFaculties } = useMemo(() => {
    const authorsMap = new Map<string, string[]>();
    const yearsSet = new Set<number>();
    const facSet = new Set<string>();

    for (const b of books) {
      if (Array.isArray(b.author_names) && b.author_names.length > 0) {
        authorsMap.set(b.id, b.author_names);
      }
      if (b.year_published) {
        yearsSet.add(b.year_published);
      }
      const fac = b.faculty_name?.trim() || UNASSIGNED_FACULTY;
      facSet.add(fac);
    }

    return {
      bookAuthorsMap: authorsMap,
      availableYears: Array.from(yearsSet).sort((a, b) => b - a),
      availableFaculties: Array.from(facSet).sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
    };
  }, [books]);

  // Context scoped by Year + Type + Faculty (for live counts in Pipeline OMP & Status bars)
  const booksScopedByDimensions = useMemo(() => {
    return books.filter((b) => {
      if (typeFilter !== 'all' && b.book_type !== typeFilter) return false;
      if (yearFilter !== 'all' && b.year_published?.toString() !== yearFilter) {
        return false;
      }
      if (facultyFilter !== 'all') {
        const fac = b.faculty_name?.trim() || UNASSIGNED_FACULTY;
        if (fac !== facultyFilter) return false;
      }
      return true;
    });
  }, [books, typeFilter, yearFilter, facultyFilter]);

  // Stage & Status filtered set (used to compute live Minciencias readiness chip counts)
  const preReadinessFiltered = useMemo(() => {
    return booksScopedByDimensions.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (stageFilter !== 'all' && b.current_stage !== stageFilter) return false;
      return true;
    });
  }, [booksScopedByDimensions, statusFilter, stageFilter]);

  const readinessChipItems = useMemo<MetrikChipFilterItem<ReadinessFilter>[]>(() => {
    let listoCount = 0;
    let subsanableCount = 0;
    let brechaCount = 0;
    let noEspCount = 0;

    for (const b of preReadinessFiltered) {
      const tier = resolveBookReadiness(b).tier;
      if (tier === 'LISTO_100') listoCount++;
      else if (tier === 'SUBSANABLE') subsanableCount++;
      else if (tier === 'BRECHA_CRITICA') brechaCount++;
      else if (tier === 'NO_APLICA_NO_ESP') noEspCount++;
    }

    return [
      {
        value: 'ALL',
        label: 'Todos Minciencias',
        count: preReadinessFiltered.length,
      },
      {
        value: 'LISTO_100',
        label: 'Listos 100%',
        count: listoCount,
        icon: <CheckCircle2 className="size-3.5" aria-hidden="true" />,
      },
      {
        value: 'SUBSANABLE',
        label: 'Subsanables (65–99%)',
        count: subsanableCount,
        icon: <AlertTriangle className="size-3.5" aria-hidden="true" />,
      },
      {
        value: 'BRECHA_CRITICA',
        label: 'Brecha crítica (<65%)',
        count: brechaCount,
        icon: <ShieldAlert className="size-3.5" aria-hidden="true" />,
      },
      {
        value: 'NO_APLICA_NO_ESP',
        label: 'No especializada (NO_ESP)',
        count: noEspCount,
        icon: <BookOpen className="size-3.5" aria-hidden="true" />,
      },
    ];
  }, [preReadinessFiltered]);

  // Base filtered set (before KPI scope toggle so KPI cards keep contextual counts)
  const baseFiltered = useMemo(() => {
    if (readinessFilter === 'ALL') return preReadinessFiltered;
    return preReadinessFiltered.filter(
      (b) => resolveBookReadiness(b).tier === readinessFilter,
    );
  }, [preReadinessFiltered, readinessFilter]);

  // Final filtered set (including interactive KPI scope filter)
  const filtered = useMemo(() => {
    if (kpiScopeFilter === 'all') return baseFiltered;
    return baseFiltered.filter((b) => {
      if (kpiScopeFilter === 'bonga') return Boolean(b.repository_url);
      if (kpiScopeFilter === 'isbn_print') return Boolean(b.isbn_print);
      if (kpiScopeFilter === 'doi') return Boolean(b.doi);
      if (kpiScopeFilter === 'dimensions') {
        return (
          Boolean(b.dimensions_id) ||
          Number(b.dimensions_citations || 0) +
            Number(b.dimensions_chapters_citations || 0) >
            0
        );
      }
      if (kpiScopeFilter === 'oc_datawave') return Number(b.final_cost || 0) > 0;
      return true;
    });
  }, [baseFiltered, kpiScopeFilter]);

  // Sorted data for table and Excel export
  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'recent':
          return (b.created_at || '').localeCompare(a.created_at || '');
        case 'readiness_desc': {
          const rA = resolveBookReadiness(a);
          const rB = resolveBookReadiness(b);
          const rankA =
            rA.tier === 'NO_APLICA_NO_ESP' ? 100.5 : rA.scorePct + (rA.tier === 'LISTO_100' ? 1 : 0);
          const rankB =
            rB.tier === 'NO_APLICA_NO_ESP' ? 100.5 : rB.scorePct + (rB.tier === 'LISTO_100' ? 1 : 0);
          if (rankB !== rankA) return rankB - rankA;
          return (b.year_published || 0) - (a.year_published || 0);
        }
        case 'readiness_asc': {
          const rA = resolveBookReadiness(a);
          const rB = resolveBookReadiness(b);
          const rankA = rA.tier === 'NO_APLICA_NO_ESP' ? 101 : rA.scorePct;
          const rankB = rB.tier === 'NO_APLICA_NO_ESP' ? 101 : rB.scorePct;
          if (rankA !== rankB) return rankA - rankB;
          return (b.year_published || 0) - (a.year_published || 0);
        }
        case 'cost_desc':
          return (Number(b.final_cost) || 0) - (Number(a.final_cost) || 0);
        case 'year_desc':
          return (b.year_published || 0) - (a.year_published || 0);
        case 'year_asc':
          return (a.year_published || 0) - (b.year_published || 0);
        case 'title_asc':
          return a.title.localeCompare(b.title, 'es');
        case 'title_desc':
          return b.title.localeCompare(a.title, 'es');
        case 'authors_desc':
          return (
            (bookAuthorsMap.get(b.id)?.length || b.num_authors || 0) -
            (bookAuthorsMap.get(a.id)?.length || a.num_authors || 0)
          );
        case 'chapters_desc':
          return (b.num_chapters || 0) - (a.num_chapters || 0);
        default:
          return 0;
      }
    });
  }, [filtered, sortBy, bookAuthorsMap]);

  // Single-pass executive KPI aggregation (`js-combine-iterations`)
  const kpiAggregates = useMemo(() => {
    let publishedCount = 0;
    let inProcessCount = 0;
    let bongaLinkedCount = 0;
    let printIsbnCount = 0;
    let digitalIsbnCount = 0;
    let doiCount = 0;
    let dimensionsIndexedCount = 0;
    let dimensionsTotalCitations = 0;
    let totalDataWaveCost = 0;
    let booksWithOcCount = 0;

    for (const b of baseFiltered) {
      if (b.status === 'publicado') publishedCount++;
      if (b.status === 'en_proceso') inProcessCount++;
      if (b.repository_url) bongaLinkedCount++;
      if (b.isbn_print) printIsbnCount++;
      if (b.isbn_digital) digitalIsbnCount++;
      if (b.doi) doiCount++;
      const dimBookCit = Number(b.dimensions_citations || 0);
      const dimChapCit = Number(b.dimensions_chapters_citations || 0);
      const dimTotalCit = Math.max(dimBookCit, dimChapCit);
      if (b.dimensions_id || dimBookCit + dimChapCit > 0) {
        dimensionsIndexedCount++;
        dimensionsTotalCitations += dimTotalCit;
      }
      const cost = Number(b.final_cost || 0);
      if (cost > 0) {
        totalDataWaveCost += cost;
        booksWithOcCount++;
      }
    }

    const totalBase = baseFiltered.length;
    const bongaPct =
      totalBase > 0 ? Math.round((bongaLinkedCount / totalBase) * 100) : 0;

    return {
      totalBase,
      publishedCount,
      inProcessCount,
      bongaLinkedCount,
      bongaPct,
      printIsbnCount,
      digitalIsbnCount,
      doiCount,
      dimensionsIndexedCount,
      dimensionsTotalCitations,
      totalDataWaveCost,
      booksWithOcCount,
    };
  }, [baseFiltered]);

  const hasDimensionFilters = Boolean(
    statusFilter !== 'all' ||
      stageFilter !== 'all' ||
      typeFilter !== 'all' ||
      yearFilter !== 'all' ||
      facultyFilter !== 'all' ||
      readinessFilter !== 'ALL' ||
      kpiScopeFilter !== 'all',
  );

  const executiveKpiItems = useMemo<MetrikKpiItem[]>(() => {
    const toggleScope = (target: Exclude<KpiScopeFilter, 'all'>) => {
      setKpiScopeFilter((prev) => (prev === target ? 'all' : target));
    };

    return [
      {
        id: 'kpi-total-books',
        label: hasDimensionFilters ? 'Obras en Corte' : 'Obras en Catálogo',
        value: filtered.length.toLocaleString('es-CO'),
        hint: hasDimensionFilters
          ? `de ${books.length.toLocaleString('es-CO')} totales · ${kpiAggregates.publishedCount.toLocaleString('es-CO')} publ.`
          : `${kpiAggregates.publishedCount.toLocaleString('es-CO')} publicadas · ${kpiAggregates.inProcessCount.toLocaleString('es-CO')} en proceso`,
        icon: <Library />,
        active: kpiScopeFilter === 'all' && hasDimensionFilters,
        onClick: hasDimensionFilters
          ? () => {
              setKpiScopeFilter('all');
            }
          : undefined,
      },
      {
        id: 'kpi-bonga',
        label: 'Acceso Abierto Bonga',
        value: kpiAggregates.bongaLinkedCount.toLocaleString('es-CO'),
        badge: {
          text: `${kpiAggregates.bongaPct}%`,
          tone: 'success',
        },
        hint: 'Vinculadas a bonga.unisimon.edu.co',
        icon: <Globe />,
        active: kpiScopeFilter === 'bonga',
        onClick: () => toggleScope('bonga'),
      },
      {
        id: 'kpi-isbn-print',
        label: 'Ediciones Impresas',
        value: kpiAggregates.printIsbnCount.toLocaleString('es-CO'),
        hint: `${kpiAggregates.digitalIsbnCount.toLocaleString('es-CO')} con ISBN digital registrado`,
        icon: <BookOpen />,
        active: kpiScopeFilter === 'isbn_print',
        onClick: () => toggleScope('isbn_print'),
      },
      {
        id: 'kpi-doi',
        label: 'Con DOI / Crossref',
        value: kpiAggregates.doiCount.toLocaleString('es-CO'),
        hint: 'Identificador persistente activo',
        icon: <FileCheck2 />,
        active: kpiScopeFilter === 'doi',
        onClick: () => toggleScope('doi'),
      },
      {
        id: 'kpi-dimensions',
        label: 'En Dimensions AI',
        value: kpiAggregates.dimensionsIndexedCount.toLocaleString('es-CO'),
        hint: `${kpiAggregates.dimensionsTotalCitations.toLocaleString('es-CO')} citas en libros y capítulos`,
        icon: <Target />,
        active: kpiScopeFilter === 'dimensions',
        onClick: () => toggleScope('dimensions'),
      },
      {
        id: 'kpi-datawave',
        label: 'Costeo DataWave Cruzado',
        value: formatCOP(kpiAggregates.totalDataWaveCost),
        hint: `${kpiAggregates.booksWithOcCount.toLocaleString('es-CO')} obras con orden de compra`,
        icon: <Wallet />,
        active: kpiScopeFilter === 'oc_datawave',
        onClick: () => toggleScope('oc_datawave'),
      },
    ];
  }, [books.length, filtered.length, hasDimensionFilters, kpiAggregates, kpiScopeFilter]);

  // Pipeline OMP & Status distributions in single pass over `booksScopedByDimensions`
  const { pipelineChipItems, statusSegments, statusChipItems, inProcessTotal } =
    useMemo(() => {
      const stageCounts = new Map<string, number>();
      const allStageCounts = new Map<string, number>();
      const statusCounts = new Map<string, number>();
      let inProcess = 0;

      for (const b of booksScopedByDimensions) {
        statusCounts.set(b.status, (statusCounts.get(b.status) || 0) + 1);
        if (b.status === 'en_proceso') {
          inProcess++;
          stageCounts.set(
            b.current_stage,
            (stageCounts.get(b.current_stage) || 0) + 1,
          );
        }
        if (statusFilter === 'all' || b.status === statusFilter) {
          allStageCounts.set(
            b.current_stage,
            (allStageCounts.get(b.current_stage) || 0) + 1,
          );
        }
      }

      const stageChips: MetrikChipFilterItem<string>[] = [
        {
          value: 'all',
          label: 'Todas las etapas',
          count:
            statusFilter === 'all'
              ? booksScopedByDimensions.length
              : statusCounts.get(statusFilter) || 0,
        },
        ...BOOK_STAGES.map((stage) => ({
          value: stage.key,
          label: stage.label,
          count:
            statusFilter === 'en_proceso'
              ? stageCounts.get(stage.key) || 0
              : allStageCounts.get(stage.key) || 0,
        })),
      ];

      const segments: MetrikSegmentItem[] = BOOK_STATUSES.map((st) => {
        const count = statusCounts.get(st.key) || 0;
        return {
          id: st.key,
          label: st.label,
          value: count,
          tone: STATUS_SEGMENT_TONE[st.key] ?? 'neutral',
          detail: `${count.toLocaleString('es-CO')} obras`,
        };
      }).filter((seg) => seg.value > 0);

      const stChips: MetrikChipFilterItem<string>[] = [
        {
          value: 'all',
          label: 'Todos los estados',
          count: booksScopedByDimensions.length,
        },
        ...BOOK_STATUSES.filter(
          (st) =>
            (statusCounts.get(st.key) || 0) > 0 || statusFilter === st.key,
        ).map((st) => ({
          value: st.key,
          label: st.label,
          count: statusCounts.get(st.key) || 0,
        })),
      ];

      return {
        pipelineChipItems: stageChips,
        statusSegments: segments,
        statusChipItems: stChips,
        inProcessTotal: inProcess,
      };
    }, [booksScopedByDimensions, statusFilter]);

  // Cross-filtering cards: Faculty concentration & Book Type concentration
  const { facultyCrossRows, typeCrossRows } = useMemo(() => {
    const facMap = new Map<
      string,
      { total: number; published: number; cost: number }
    >();
    const typeMap = new Map<
      string,
      { total: number; published: number; bonga: number }
    >();

    for (const b of books) {
      if (yearFilter !== 'all' && b.year_published?.toString() !== yearFilter) {
        continue;
      }
      if (statusFilter !== 'all' && b.status !== statusFilter) continue;
      if (stageFilter !== 'all' && b.current_stage !== stageFilter) continue;

      // Faculty aggregation (respecting typeFilter)
      if (typeFilter === 'all' || b.book_type === typeFilter) {
        const fac = b.faculty_name?.trim() || UNASSIGNED_FACULTY;
        const curFac = facMap.get(fac) || { total: 0, published: 0, cost: 0 };
        curFac.total++;
        if (b.status === 'publicado') curFac.published++;
        curFac.cost += Number(b.final_cost || 0);
        facMap.set(fac, curFac);
      }

      // Type aggregation (respecting facultyFilter)
      const facName = b.faculty_name?.trim() || UNASSIGNED_FACULTY;
      if (facultyFilter === 'all' || facName === facultyFilter) {
        const tKey = b.book_type || 'libro_completo';
        const curType = typeMap.get(tKey) || { total: 0, published: 0, bonga: 0 };
        curType.total++;
        if (b.status === 'publicado') curType.published++;
        if (b.repository_url) curType.bonga++;
        typeMap.set(tKey, curType);
      }
    }

    const totalFacBooks = Array.from(facMap.values()).reduce(
      (s, x) => s + x.total,
      0,
    );
    const facRows: MetrikCrossFilterRow[] = Array.from(facMap.entries())
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 6)
      .map(([fac, info]) => {
        const sharePct =
          totalFacBooks > 0 ? Math.round((info.total / totalFacBooks) * 100) : 0;
        return {
          id: fac,
          label: fac,
          primaryMetric: `${info.total.toLocaleString('es-CO')} (${sharePct}%)`,
          secondaryLeft: `${info.published.toLocaleString('es-CO')} publicadas`,
          secondaryRight: info.cost > 0 ? formatCOP(info.cost) : 'Sin OC',
          sharePct,
          tone: 'primary',
        };
      });

    const totalTypeBooks = Array.from(typeMap.values()).reduce(
      (s, x) => s + x.total,
      0,
    );
    const tRows: MetrikCrossFilterRow[] = BOOK_TYPES.map((t) => {
      const info = typeMap.get(t.key) || { total: 0, published: 0, bonga: 0 };
      const sharePct =
        totalTypeBooks > 0 ? Math.round((info.total / totalTypeBooks) * 100) : 0;
      return {
        id: t.key,
        label: t.label,
        primaryMetric: `${info.total.toLocaleString('es-CO')} (${sharePct}%)`,
        secondaryLeft: `${info.published.toLocaleString('es-CO')} publicadas`,
        secondaryRight: `${info.bonga.toLocaleString('es-CO')} en Bonga`,
        sharePct,
        tone: 'info' as MetrikSegmentTone,
      };
    }).filter((r) => r.sharePct > 0 || typeFilter === r.id);

    return { facultyCrossRows: facRows, typeCrossRows: tRows };
  }, [books, yearFilter, statusFilter, stageFilter, typeFilter, facultyFilter]);

  const handleResetFilters = useCallback(() => {
    setStatusFilter('all');
    setStageFilter('all');
    setTypeFilter('all');
    setYearFilter('all');
    setFacultyFilter('all');
    setReadinessFilter('ALL');
    setKpiScopeFilter('all');
  }, []);

  const handleOpenEditBook = useCallback(async (bookRow: Book) => {
    setLoadingEditId(bookRow.id);
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('books')
        .select('*')
        .eq('id', bookRow.id)
        .single();
      setEditingBook((data as BookFormRecord | null) ?? bookRow);
      setShowForm(true);
    } catch {
      setEditingBook(bookRow);
      setShowForm(true);
    } finally {
      setLoadingEditId(null);
    }
  }, []);

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const supabase = createClient();
      const { data: chs } = await supabase
        .from('book_chapters')
        .select('id')
        .eq('book_id', deleteTarget.id);
      if (chs) {
        for (const ch of chs) {
          await supabase
            .from('chapter_authors')
            .delete()
            .eq('chapter_id', ch.id);
        }
      }
      await supabase
        .from('book_chapters')
        .delete()
        .eq('book_id', deleteTarget.id);
      await supabase
        .from('book_authors')
        .delete()
        .eq('book_id', deleteTarget.id);
      const { error } = await supabase
        .from('books')
        .delete()
        .eq('id', deleteTarget.id);

      if (error) {
        toast.error(`No fue posible eliminar el libro: ${error.message}`);
        return;
      }

      toast.success(`Libro "${deleteTarget.title}" eliminado correctamente.`);
      if (selectedBookId === deleteTarget.id) {
        setSelectedBookId(null);
      }
      setDeleteTarget(null);
      await loadBooks(true);
    } finally {
      setDeleting(false);
    }
  };

  const handleSyncBonga = async () => {
    try {
      setSyncingBonga(true);
      setSyncNotice(null);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync-bonga-books', maxPages: 6 }),
      });
      const data = await res.json();
      if (res.ok) {
        const msg = `Enlaces sincronizados con Bonga (${data.totalBongaBooksChecked} ítems verificados): ${data.updatedExistingCount} libros existentes actualizados con su enlace/DOI oficial en Bonga (0 creaciones automáticas).`;
        setSyncNotice({
          tone: 'success',
          title: 'Sincronización Bonga completada',
          message: msg,
        });
        toast.success('Enlaces oficiales sincronizados con Bonga.');
        await loadBooks(true);
      } else {
        const errMsg = data.error || 'Intente nuevamente.';
        setSyncNotice({
          tone: 'warning',
          title: 'Error al sincronizar con Bonga',
          message: errMsg,
        });
        toast.error(errMsg);
      }
    } catch {
      setSyncNotice({
        tone: 'danger',
        title: 'Error de red',
        message: 'No fue posible conectar con el repositorio institucional Bonga.',
      });
      toast.error('Error de red conectando con Bonga.');
    } finally {
      setSyncingBonga(false);
    }
  };

  const handleSyncDimensionsBooks = async () => {
    try {
      setSyncingDimensions(true);
      setSyncNotice(null);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync-dimensions', scope: 'books' }),
      });
      const data = await res.json();
      if (res.ok) {
        const r = data?.result || {};
        const msg = `Dimensions AI sincronizado (${Number(r.matchedBooksCount || 0).toLocaleString('es-CO')} libros y ${Number(r.matchedChaptersCount || 0).toLocaleString('es-CO')} capítulos cruzados en modo enriquecimiento; ${Number(r.totalBookAndChapterCitations || 0).toLocaleString('es-CO')} citaciones detectadas).`;
        setSyncNotice({
          tone: 'success',
          title: 'Sincronización Dimensions AI completada',
          message: msg,
        });
        toast.success('Libros y capítulos sincronizados con Dimensions AI.');
        await loadBooks(true);
      } else {
        const errMsg = data.error || 'No se pudo sincronizar con Dimensions AI.';
        setSyncNotice({
          tone: 'warning',
          title: 'Error al sincronizar con Dimensions AI',
          message: errMsg,
        });
        toast.error(errMsg);
      }
    } catch {
      setSyncNotice({
        tone: 'danger',
        title: 'Error de red',
        message: 'No fue posible conectar con Dimensions AI.',
      });
      toast.error('Error de red conectando con Dimensions AI.');
    } finally {
      setSyncingDimensions(false);
    }
  };

  const handleUploadCamlibroCsv = async (file: File) => {
    try {
      setUploadingCamlibro(true);
      setSyncNotice(null);
      const fd = new FormData();
      fd.append('source', 'camlibro');
      fd.append('file', file);
      const res = await fetch('/api/live-sync', { method: 'POST', body: fd });
      const data = await res.json();
      if (res.ok) {
        const msg = `Cámara Colombiana del Libro actualizada (${Number(data.totalRecords).toLocaleString('es-CO')} ISBNs procesados): ${data.directIsbnMatches} coincidencias directas, ${data.siblingPairedCount} pares ISBN Impreso y Digital enlazados por título y ${data.enrichedBooksCount} libros enriquecidos.`;
        setSyncNotice({
          tone: 'success',
          title: 'Cruce CSV Cámara del Libro completado',
          message: msg,
        });
        toast.success('Archivo CSV de Cámara del Libro procesado correctamente.');
        await loadBooks(true);
      } else {
        const errMsg = data.error || 'Verifique el formato del archivo.';
        setSyncNotice({
          tone: 'warning',
          title: 'Error procesando CSV de Cámara del Libro',
          message: errMsg,
        });
        toast.error(errMsg);
      }
    } catch {
      setSyncNotice({
        tone: 'danger',
        title: 'Error de red',
        message: 'Error de red al subir el CSV de la Cámara Colombiana del Libro.',
      });
      toast.error('Error de red al subir el CSV.');
    } finally {
      setUploadingCamlibro(false);
      if (camlibroFileRef.current) camlibroFileRef.current.value = '';
    }
  };

  const activeFilterParts = useMemo(() => {
    const parts: string[] = [];
    if (statusFilter !== 'all') parts.push(`Estado: ${statusLabel(statusFilter)}`);
    if (stageFilter !== 'all') parts.push(`Etapa: ${stageLabel(stageFilter)}`);
    if (facultyFilter !== 'all') parts.push(`Facultad: ${facultyFilter}`);
    if (typeFilter !== 'all') parts.push(`Tipo: ${typeLabel(typeFilter)}`);
    if (yearFilter !== 'all') parts.push(`Año: ${yearFilter}`);
    if (readinessFilter !== 'ALL') {
      parts.push(`Minciencias: ${READINESS_FILTER_LABELS[readinessFilter]}`);
    }
    if (kpiScopeFilter !== 'all') {
      parts.push(`Indicador: ${KPI_SCOPE_LABELS[kpiScopeFilter]}`);
    }
    return parts;
  }, [
    statusFilter,
    stageFilter,
    facultyFilter,
    typeFilter,
    yearFilter,
    readinessFilter,
    kpiScopeFilter,
  ]);

  const handleExportLiveExcel = async () => {
    const XLSX = await import('xlsx');
    const rows = sorted.map((b, idx) => {
      const readiness = resolveBookReadiness(b);
      return {
        'N°': idx + 1,
        Código: b.code || '',
        Título: b.title,
        Tipo: typeLabel(b.book_type || ''),
        Estado: statusLabel(b.status),
        Etapa: stageLabel(b.current_stage),
        'Año Publicación': b.year_published || '',
        'ISBN Digital': b.isbn_digital || '',
        'ISBN Impreso': b.isbn_print || '',
        DOI: b.doi || '',
        'Enlace Repositorio Bonga': b.repository_url || '',
        Editorial: b.editorial || 'Ediciones Universidad Simón Bolívar',
        Facultad: b.faculty_name || '',
        Autores: (bookAuthorsMap.get(b.id) || []).join('; '),
        'N° Autores': bookAuthorsMap.get(b.id)?.length || b.num_authors || 0,
        'N° Capítulos': b.num_chapters || 0,
        'Costo Producción DataWave (COP)': Number(b.final_cost || 0) || '',
        'N° Orden Compra DataWave': b.purchase_order_number || '',
        'Clasificación Minciencias': b.tipo_minciencias || '',
        'Alistamiento Minciencias (%)': readiness.scorePct,
        'Estado Minciencias': readiness.tierLabel,
        'Soportes Faltantes':
          readiness.missingChecks.length > 0
            ? readiness.missingChecks.join('; ')
            : 'Ninguno',
      };
    });
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Catálogo Libros Unisimón');
    const fileName = `Catalogo_Vivo_Libros_Unisimon_${new Date().toISOString().slice(0, 10)}.xlsx`;
    await downloadStyledInstitutionalWorkbook(wb, fileName, {
      reportTitle: 'Catálogo Editorial de Libros y Capítulos — Ediciones Unisimón',
      subtitle:
        activeFilterParts.length > 0
          ? activeFilterParts.join(' · ')
          : 'Catálogo completo',
      includeBanner: true,
    });
    logExportDownload({
      moduleKey: 'books',
      fileName,
      rowCount: rows.length,
      exportFormat: 'xlsx',
      filterSummary:
        activeFilterParts.length > 0
          ? activeFilterParts.join(' · ')
          : 'Catálogo completo',
    });
  };

  const searchBookRow = useCallback(
    (row: Book, q: string) => {
      if (row.title.toLowerCase().includes(q)) return true;
      if (row.code && row.code.toLowerCase().includes(q)) return true;
      if (row.isbn_digital && row.isbn_digital.toLowerCase().includes(q)) {
        return true;
      }
      if (row.isbn_print && row.isbn_print.toLowerCase().includes(q)) {
        return true;
      }
      if (row.doi && row.doi.toLowerCase().includes(q)) return true;
      if (row.faculty_name && row.faculty_name.toLowerCase().includes(q)) {
        return true;
      }
      if (
        row.purchase_order_number &&
        row.purchase_order_number.toLowerCase().includes(q)
      ) {
        return true;
      }
      const authors = bookAuthorsMap.get(row.id) || [];
      return authors.some((name) => name.toLowerCase().includes(q));
    },
    [bookAuthorsMap],
  );

  const columns = useMemo<ColumnDef<Book>[]>(
    () => [
      {
        id: 'obra',
        header: 'Obra y Autoría',
        accessorFn: (row) => row.title,
        cell: ({ row }) => {
          const b = row.original;
          const authors = bookAuthorsMap.get(b.id) || [];
          const authorText =
            authors.length === 0
              ? null
              : authors.length <= 2
                ? authors.join(', ')
                : `${authors[0]}, ${authors[1]} +${authors.length - 2}`;

          return (
            <div className="min-w-0 max-w-md space-y-0.5">
              <button
                type="button"
                onClick={() => setSelectedBookId(b.id)}
                className="text-left font-medium text-fg hover:text-primary transition-colors duration-fast line-clamp-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                {b.title}
              </button>
              {authorText ? (
                <div
                  className="flex items-center gap-1 text-xs text-fg-muted truncate"
                  title={authors.join(', ')}
                >
                  <Users className="size-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{authorText}</span>
                </div>
              ) : null}
              {b.faculty_name ? (
                <div className="text-[11px] text-fg-subtle truncate">
                  {b.faculty_name}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'tipologia',
        header: 'Tipología',
        accessorFn: (row) => resolveBookReadiness(row).scorePct,
        cell: ({ row }) => {
          const b = row.original;
          const readiness = resolveBookReadiness(b);
          const missingCount = readiness.missingChecks.length;
          const badgeLabel =
            readiness.tier === 'NO_APLICA_NO_ESP'
              ? 'Minciencias NO_ESP · 100%'
              : readiness.tier === 'LISTO_100' || missingCount === 0
                ? `Minciencias ${readiness.scorePct}%`
                : `Minciencias ${readiness.scorePct}% · -${missingCount} ${missingCount === 1 ? 'soporte' : 'soportes'}`;
          const badgeTooltip =
            missingCount > 0
              ? `${readiness.tierLabel} · Pendiente: ${readiness.missingChecks.join(', ')}`
              : readiness.tierLabel;

          return (
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-1">
                <Badge tone="neutral" size="sm">
                  {typeLabel(b.book_type || '')}
                </Badge>
              </div>
              {b.tipo_minciencias ? (
                <div className="text-[11px] text-fg-muted truncate max-w-[200px]">
                  {b.tipo_minciencias}
                </div>
              ) : null}
              <div>
                <Badge
                  tone={READINESS_BADGE_TONE[readiness.tier]}
                  size="sm"
                  className="font-mono tabular-nums"
                  title={badgeTooltip}
                >
                  {badgeLabel}
                </Badge>
              </div>
            </div>
          );
        },
      },
      {
        id: 'identificadores',
        header: 'ISBN / Bonga',
        accessorFn: (row) => row.isbn_digital || row.isbn_print || row.doi || '',
        cell: ({ row }) => {
          const b = row.original;
          const primaryIsbn = b.isbn_digital || b.isbn_print;
          return (
            <div className="space-y-0.5 min-w-0">
              <div className="font-mono text-xs tabular-nums text-fg">
                {primaryIsbn || '—'}
              </div>
              {b.isbn_digital && b.isbn_print ? (
                <div className="font-mono text-[10.5px] tabular-nums text-fg-subtle">
                  Imp: {b.isbn_print}
                </div>
              ) : null}
              {b.repository_url ? (
                <a
                  href={b.repository_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-info hover:underline"
                >
                  <span>Bonga</span>
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              ) : null}
              {(() => {
                const dimBookCit = Number(b.dimensions_citations || 0);
                const dimChapCit = Number(b.dimensions_chapters_citations || 0);
                const dimTotal = Math.max(dimBookCit, dimChapCit);
                if (!b.dimensions_id && dimBookCit + dimChapCit <= 0) return null;
                return (
                  <div className="pt-0.5 flex flex-wrap gap-1">
                    <Badge
                      tone={dimTotal > 0 ? 'primary' : 'info'}
                      size="sm"
                      className="font-mono tabular-nums"
                      title={`Indexado en Dimensions AI${b.dimensions_id ? ` (${b.dimensions_id})` : ''}${dimChapCit > 0 ? ` · Citas capítulos: ${dimChapCit}` : ''}`}
                    >
                      {dimTotal > 0
                        ? `Dimensions · ${dimTotal} ${dimTotal === 1 ? 'cita' : 'citas'}`
                        : 'Dimensions AI'}
                    </Badge>
                    {Number(b.dimensions_altmetric || 0) > 0 ? (
                      <Badge
                        tone="accent"
                        size="sm"
                        className="font-mono tabular-nums"
                      >
                        Altmetric {Number(b.dimensions_altmetric)}
                      </Badge>
                    ) : null}
                  </div>
                );
              })()}
            </div>
          );
        },
      },
      {
        id: 'etapa',
        header: 'Etapa OMP',
        accessorFn: (row) => stageLabel(row.current_stage),
        cell: ({ row }) => (
          <Badge tone="neutral" size="sm">
            {stageLabel(row.original.current_stage)}
          </Badge>
        ),
      },
      {
        id: 'estado',
        header: 'Estado',
        accessorFn: (row) => statusLabel(row.status),
        cell: ({ row }) => {
          const b = row.original;
          return (
            <Badge
              tone={STATUS_BADGE_TONE[b.status] ?? 'neutral'}
              size="sm"
              dot
            >
              {statusLabel(b.status)}
            </Badge>
          );
        },
      },
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (row) => row.year_published ?? 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-fg">
            {row.original.year_published ?? '—'}
          </span>
        ),
      },
      {
        id: 'costo_oc',
        header: 'Costo / OC DataWave',
        accessorFn: (row) => Number(row.final_cost || 0),
        cell: ({ row }) => {
          const b = row.original;
          const cost = Number(b.final_cost || 0);
          if (cost <= 0) {
            return <span className="text-xs text-fg-subtle">—</span>;
          }
          return (
            <div className="sm:whitespace-nowrap tabular-nums">
              <div className="font-mono text-xs font-semibold text-primary">
                {formatCOP(cost)}
              </div>
              {b.purchase_order_number ? (
                <div className="font-mono text-[10.5px] text-fg-subtle">
                  OC {b.purchase_order_number}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'autores_caps',
        header: 'Autores / Caps.',
        accessorFn: (row) =>
          bookAuthorsMap.get(row.id)?.length || row.num_authors || 0,
        cell: ({ row }) => {
          const b = row.original;
          const authorsCount =
            bookAuthorsMap.get(b.id)?.length || b.num_authors || 0;
          const chaptersCount = b.num_chapters || 0;
          return (
            <div className="font-mono text-xs tabular-nums text-fg-muted sm:whitespace-nowrap">
              <span>{authorsCount} aut.</span>
              <span className="mx-1 text-fg-subtle">·</span>
              <span>{chaptersCount} cap.</span>
            </div>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Acciones',
        cell: ({ row }) => {
          const b = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<Eye aria-hidden="true" />}
                onClick={() => setSelectedBookId(b.id)}
              >
                Ficha
              </Button>
              <Button type="button" variant="outline" size="sm" asChild>
                <Link href={`/books/${b.id}`}>Expediente</Link>
              </Button>
              {canEdit ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    loading={loadingEditId === b.id}
                    aria-label={`Editar libro ${b.title}`}
                    onClick={() => void handleOpenEditBook(b)}
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Eliminar libro ${b.title}`}
                    className="text-danger hover:text-danger hover:bg-danger-soft/50"
                    onClick={() => setDeleteTarget(b)}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </>
              ) : null}
            </div>
          );
        },
      },
    ],
    [bookAuthorsMap, canEdit, handleOpenEditBook, loadingEditId],
  );

  const selectedBook = useMemo(
    () =>
      selectedBookId
        ? books.find((item) => item.id === selectedBookId) ?? null
        : null,
    [books, selectedBookId],
  );

  const resetTableKey = `${statusFilter}|${stageFilter}|${facultyFilter}|${typeFilter}|${yearFilter}|${readinessFilter}|${kpiScopeFilter}|${sortBy}`;

  const shareSummaryText = useMemo(() => {
    const scopeSummary =
      activeFilterParts.length > 0
        ? activeFilterParts.join(' · ')
        : 'Catálogo completo';
    return `Catálogo Editorial Ediciones Unisimón (${filtered.length.toLocaleString('es-CO')} obras · ${scopeSummary}).`;
  }, [activeFilterParts, filtered.length]);

  if (loading || authLoading) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={5} rows={6} />
      </MetrikPageShell>
    );
  }

  if (!hasAccess('books')) {
    return (
      <MetrikPageShell>
        <MetrikSectionCard
          eyebrow="Control de Acceso RBAC"
          title="Módulo de Libros Restringido"
          description="Tu rol institucional actual no incluye permisos de visualización sobre este módulo."
        >
          <EmptyState
            icon={<ShieldAlert aria-hidden="true" />}
            title="Sin acceso al Sello Editorial de Libros"
            description="Si requieres consultar expedientes editoriales o certificaciones, comunícate con la Jefatura de Publicaciones."
          />
        </MetrikSectionCard>
      </MetrikPageShell>
    );
  }

  return (
    <MetrikPageShell>
      <MetrikPageHeader
        eyebrow="SELLO EDITORIAL UNIVERSITARIO · EDICIONES UNISIMÓN"
        badgeText={canEdit ? 'Gestión editorial activa' : 'Modo consulta'}
        badgeTone={canEdit ? 'primary' : 'neutral'}
        title="Catálogo Editorial de Libros y Capítulos"
        description="Gestión integral bajo estándar PKP OMP, metadatos internacionales ONIX 3.0 y Crossref, acceso abierto en Bonga, inventario físico de oficina y trazabilidad financiera DataWave."
        metadata="Líder del módulo: Yessica Muñoz Reyes · yessica.munoz@unisimon.edu.co"
        actions={
          <>
            <MetrikShareViewButton
              title="Catálogo Editorial de Libros — Ediciones Unisimón"
              summaryText={shareSummaryText}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Download aria-hidden="true" />}
              onClick={() => void handleExportLiveExcel()}
            >
              Exportar Excel ({sorted.length.toLocaleString('es-CO')})
            </Button>
            {canEdit ? (
              <>
                <input
                  ref={camlibroFileRef}
                  type="file"
                  accept=".csv,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleUploadCamlibroCsv(file);
                  }}
                />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      loading={syncingBonga || syncingDimensions || uploadingCamlibro}
                      leftIcon={<RefreshCw aria-hidden="true" />}
                      rightIcon={<ChevronDown aria-hidden="true" />}
                    >
                      {syncingBonga
                        ? 'Sync Bonga...'
                        : syncingDimensions
                          ? 'Sync Dimensions...'
                          : uploadingCamlibro
                            ? 'Cargando CSV...'
                            : 'Sincronizar e Importar'}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuLabel>Conectores del Sello Editorial</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={syncingBonga || syncingDimensions || uploadingCamlibro}
                      onSelect={() => void handleSyncBonga()}
                    >
                      <RefreshCw className="size-4 text-primary shrink-0 mr-2" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-fg">Sincronizar Bonga</div>
                        <div className="text-[11px] text-fg-muted">
                          Enlaces handle y DOI en repositorio
                        </div>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={syncingBonga || syncingDimensions || uploadingCamlibro}
                      onSelect={() => void handleSyncDimensionsBooks()}
                    >
                      <Target className="size-4 text-info shrink-0 mr-2" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-fg">Sincronizar Dimensions AI</div>
                        <div className="text-[11px] text-fg-muted">
                          Citas, FCR y Altmetric en vivo
                        </div>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={syncingBonga || syncingDimensions || uploadingCamlibro}
                      onSelect={() => {
                        window.setTimeout(() => {
                          camlibroFileRef.current?.click();
                        }, 0);
                      }}
                    >
                      <Upload className="size-4 text-fg-muted shrink-0 mr-2" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-fg">Importar CSV Cámara Libro</div>
                        <div className="text-[11px] text-fg-muted">
                          Maestro oficial de registros ISBN
                        </div>
                      </div>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus aria-hidden="true" />}
                  onClick={() => {
                    setEditingBook(null);
                    setShowForm(true);
                  }}
                >
                  Nuevo Libro
                </Button>
              </>
            ) : null}
          </>
        }
      />

      {loadError ? (
        <MetrikErrorState
          message={loadError}
          onRetry={() => void loadBooks(false)}
        />
      ) : null}

      {syncNotice ? (
        <Alert tone={syncNotice.tone}>
          <AlertTitle>{syncNotice.title}</AlertTitle>
          <AlertDescription>{syncNotice.message}</AlertDescription>
        </Alert>
      ) : null}

      {/* ─── Franja Ejecutiva de 6 KPIs Interactivos ─── */}
      <MetrikKpiStrip items={executiveKpiItems} columns={6} />

      {/* ─── Navegación Principal de 6 Pestañas (Swipe en Móvil) ─── */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as BookTab)}
        className="w-full max-w-full min-w-0 space-y-4 sm:space-y-6"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="catalog">
            <List className="size-4 mr-1.5" aria-hidden="true" />
            <span>Catálogo ({books.length.toLocaleString('es-CO')})</span>
          </TabsTrigger>
          <TabsTrigger value="minciencias">
            <ShieldCheck className="size-4 mr-1.5" aria-hidden="true" />
            <span>Semáforo Minciencias</span>
          </TabsTrigger>
          <TabsTrigger value="office_inventory">
            <Package className="size-4 mr-1.5" aria-hidden="true" />
            <span>Inventario Oficina</span>
          </TabsTrigger>
          <TabsTrigger value="stats">
            <BarChart3 className="size-4 mr-1.5" aria-hidden="true" />
            <span>Estadísticas</span>
          </TabsTrigger>
          <TabsTrigger value="audit">
            <Users className="size-4 mr-1.5" aria-hidden="true" />
            <span>Auditoría Cámara Libro</span>
          </TabsTrigger>
          <TabsTrigger value="simeh_omp">
            <Globe className="size-4 mr-1.5" aria-hidden="true" />
            <span>ONIX 3.0, Crossref &amp; OMP</span>
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {/* ─── TAB 1: CATÁLOGO EDITORIAL OPERATIVO ─── */}
        <TabsContent
          value="catalog"
          className="space-y-4 sm:space-y-6 min-w-0"
        >
          {/* Pipeline Editorial OMP interactivo */}
          <MetrikSectionCard
            eyebrow="Flujo Editorial PKP OMP"
            title="Pipeline de Obras y Balance por Estado"
            description={`Filtra por etapa activa del proceso editorial (${inProcessTotal.toLocaleString('es-CO')} obras en curso en el corte actual).`}
          >
            <div className="space-y-4 min-w-0">
              <MetrikSegmentedBar
                segments={statusSegments}
                ariaLabel="Distribución proporcional del catálogo por estado editorial"
              />
              <MetrikChipFilterBar
                items={pipelineChipItems}
                value={stageFilter}
                onChange={(next) =>
                  setStageFilter((prev) =>
                    next !== 'all' && prev === next ? 'all' : next,
                  )
                }
                ariaLabel="Filtrar obras por etapa del pipeline editorial OMP"
              />
            </div>
          </MetrikSectionCard>

          {/* Tarjetas Analíticas de Cross-Filtering */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <MetrikCrossFilterCard
              eyebrow="Cross-Filtering por Unidad"
              title="Concentración por Facultad"
              icon={<Building2 />}
              rows={facultyCrossRows}
              selectedId={facultyFilter === 'all' ? null : facultyFilter}
              onSelect={(fac) =>
                setFacultyFilter((prev) => (prev === fac ? 'all' : fac))
              }
            />

            <MetrikCrossFilterCard
              eyebrow="Cross-Filtering Bibliográfico"
              title="Distribución por Tipología de Obra"
              icon={<Layers />}
              rows={typeCrossRows}
              selectedId={typeFilter === 'all' ? null : typeFilter}
              onSelect={(tKey) =>
                setTypeFilter((prev) => (prev === tKey ? 'all' : tKey))
              }
            />
          </div>

          {/* Controles unificados de estado, alistamiento Minciencias y dimensiones */}
          <Card className="w-full max-w-full min-w-0 rounded-xl p-4 space-y-3.5">
            <MetrikChipFilterBar
              items={statusChipItems}
              value={statusFilter}
              onChange={setStatusFilter}
              ariaLabel="Filtrar catálogo por estado editorial"
            />

            <div className="space-y-1.5 pt-1 border-t border-border min-w-0">
              <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                Pre-Validador de Alistamiento Minciencias 2024
              </div>
              <MetrikChipFilterBar
                items={readinessChipItems}
                value={readinessFilter}
                onChange={(next) =>
                  setReadinessFilter((prev) =>
                    next !== 'ALL' && prev === next ? 'ALL' : next,
                  )
                }
                ariaLabel="Filtrar catálogo por nivel de alistamiento Minciencias 2024"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 min-w-0">
              <div className="space-y-1.5 min-w-0">
                <Label
                  htmlFor="books-faculty-filter"
                  className="text-xs text-fg-muted"
                >
                  Facultad / Unidad académica
                </Label>
                <Select
                  value={facultyFilter}
                  onValueChange={setFacultyFilter}
                >
                  <SelectTrigger
                    id="books-faculty-filter"
                    className="w-full min-w-0 [&>span]:truncate"
                  >
                    <SelectValue placeholder="Todas las facultades" />
                  </SelectTrigger>
                  <SelectContent className="metrik-scope">
                    <SelectItem value="all">Todas las facultades</SelectItem>
                    {availableFaculties.map((fac) => (
                      <SelectItem key={fac} value={fac}>
                        {fac}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label
                  htmlFor="books-type-filter"
                  className="text-xs text-fg-muted"
                >
                  Tipología de libro
                </Label>
                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger
                    id="books-type-filter"
                    className="w-full min-w-0 [&>span]:truncate"
                  >
                    <SelectValue placeholder="Todos los tipos" />
                  </SelectTrigger>
                  <SelectContent className="metrik-scope">
                    <SelectItem value="all">Todos los tipos</SelectItem>
                    {BOOK_TYPES.map((t) => (
                      <SelectItem key={t.key} value={t.key}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label
                  htmlFor="books-year-filter"
                  className="text-xs text-fg-muted"
                >
                  Año de publicación
                </Label>
                <Select value={yearFilter} onValueChange={setYearFilter}>
                  <SelectTrigger
                    id="books-year-filter"
                    className="w-full min-w-0 [&>span]:truncate tabular-nums"
                  >
                    <SelectValue placeholder="Todos los años" />
                  </SelectTrigger>
                  <SelectContent className="metrik-scope">
                    <SelectItem value="all">Todos los años</SelectItem>
                    {availableYears.map((y) => (
                      <SelectItem key={y} value={y.toString()}>
                        Año {y}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label
                  htmlFor="books-sort-select"
                  className="text-xs text-fg-muted"
                >
                  Orden del listado
                </Label>
                <Select
                  value={sortBy}
                  onValueChange={(val) => setSortBy(val as SortOption)}
                >
                  <SelectTrigger
                    id="books-sort-select"
                    className="w-full min-w-0 [&>span]:truncate"
                  >
                    <SelectValue placeholder="Ordenar por" />
                  </SelectTrigger>
                  <SelectContent className="metrik-scope">
                    <SelectItem value="recent">Más recientes</SelectItem>
                    <SelectItem value="readiness_desc">
                      Alistamiento Minciencias (100% primero)
                    </SelectItem>
                    <SelectItem value="readiness_asc">
                      Alistamiento Minciencias (brechas primero)
                    </SelectItem>
                    <SelectItem value="cost_desc">
                      Mayor costo OC DataWave
                    </SelectItem>
                    <SelectItem value="year_desc">
                      Año publicación (recientes)
                    </SelectItem>
                    <SelectItem value="year_asc">
                      Año publicación (antiguos)
                    </SelectItem>
                    <SelectItem value="title_asc">Título A → Z</SelectItem>
                    <SelectItem value="title_desc">Título Z → A</SelectItem>
                    <SelectItem value="authors_desc">Más autores</SelectItem>
                    <SelectItem value="chapters_desc">Más capítulos</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </Card>

          <MetrikActiveFilterBar
            visible={hasDimensionFilters}
            summary={
              <span>
                Mostrando{' '}
                <strong>{filtered.length.toLocaleString('es-CO')}</strong> de{' '}
                {books.length.toLocaleString('es-CO')} obras
                {activeFilterParts.length > 0
                  ? ` · ${activeFilterParts.join(' · ')}`
                  : ''}
              </span>
            }
            onReset={handleResetFilters}
          />

          <MetrikSectionCard
            eyebrow="Base Maestra de Libros"
            title="Catálogo Vivo de Obras y Capítulos"
            description="Selecciona cualquier obra para consultar su ficha técnica rápida o abrir el expediente integral OMP."
          >
            <MetrikDataTable
              columns={columns}
              data={sorted}
              pageSize={20}
              stackOnMobile
              resetKey={resetTableKey}
              searchFn={searchBookRow}
              searchPlaceholder="Buscar por título, ISBN, DOI, OC, facultad o autor..."
              searchAriaLabel="Buscar libros en el catálogo editorial"
              emptyTitle={
                books.length === 0
                  ? 'Sin libros registrados en el catálogo'
                  : 'Sin obras coincidentes con los filtros'
              }
              emptyDescription={
                books.length === 0
                  ? 'Registra la primera obra editorial para iniciar el seguimiento OMP.'
                  : 'Ajusta la búsqueda o restablece los filtros activos.'
              }
              onClearFilters={hasDimensionFilters ? handleResetFilters : undefined}
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* ─── TAB 2: SEMÁFORO MINCIENCIAS ─── */}
        <TabsContent value="minciencias" className="min-w-0">
          {activeTab === 'minciencias' ? (
            <MincienciasPreventiveAuditor defaultKind="LIBRO" />
          ) : null}
        </TabsContent>

        {/* ─── TAB 3: INVENTARIO FÍSICO DE OFICINA ─── */}
        <TabsContent value="office_inventory" className="min-w-0">
          {activeTab === 'office_inventory' ? (
            <OfficePhysicalInventoryTab canEdit={canEdit} />
          ) : null}
        </TabsContent>

        {/* ─── TAB 4: ESTADÍSTICAS ─── */}
        <TabsContent value="stats" className="min-w-0">
          {activeTab === 'stats' ? (
            <BookStats
              books={books}
              chapters={chapters}
              authorLinks={authorLinks}
            />
          ) : null}
        </TabsContent>

        {/* ─── TAB 5: AUDITORÍA CÁMARA DEL LIBRO ─── */}
        <TabsContent value="audit" className="min-w-0">
          {activeTab === 'audit' ? (
            <CamlibroCollaboratorsAudit
              canEdit={canEdit}
              onChanged={handleReloadCatalog}
            />
          ) : null}
        </TabsContent>

        {/* ─── TAB 6: ONIX 3.0, CROSSREF & OMP ─── */}
        <TabsContent value="simeh_omp" className="min-w-0">
          {activeTab === 'simeh_omp' ? (
            <BooksSimehIntelligenceTab
              canEdit={canEdit}
              onCatalogChanged={handleReloadCatalog}
            />
          ) : null}
        </TabsContent>
      </Tabs>

      {/* ─── Ficha Técnica Rápida del Libro en Sheet Responsive ─── */}
      <MetrikResponsiveSheet
        open={selectedBook !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedBookId(null);
        }}
        eyebrow={
          selectedBook
            ? `${typeLabel(selectedBook.book_type || '')}${selectedBook.year_published ? ` · Año ${selectedBook.year_published}` : ''}`
            : undefined
        }
        title={selectedBook ? selectedBook.title : 'Ficha Técnica'}
        description={
          selectedBook
            ? selectedBook.faculty_name ||
              selectedBook.editorial ||
              'Ediciones Universidad Simón Bolívar'
            : undefined
        }
        desktopClassName="sm:max-w-xl metrik-scope"
        footer={
          selectedBook ? (
            <div className="flex flex-wrap items-center justify-end gap-2 w-full">
              {canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={loadingEditId === selectedBook.id}
                  leftIcon={<Pencil aria-hidden="true" />}
                  onClick={() => {
                    const target = selectedBook;
                    setSelectedBookId(null);
                    void handleOpenEditBook(target);
                  }}
                >
                  Editar metadatos
                </Button>
              ) : null}
              <Button type="button" variant="primary" size="sm" asChild>
                <Link href={`/books/${selectedBook.id}`}>
                  Abrir expediente completo
                </Link>
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedBook ? (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  tone={STATUS_BADGE_TONE[selectedBook.status] ?? 'neutral'}
                  size="sm"
                  dot
                >
                  {statusLabel(selectedBook.status)}
                </Badge>
                <Badge tone="neutral" size="sm">
                  {stageLabel(selectedBook.current_stage)}
                </Badge>
              </div>

              <MetrikNativeShareButton
                size="sm"
                variant="outline"
                label="Compartir ficha"
                title={selectedBook.title}
                text={`Obra editorial: "${selectedBook.title}" · ${typeLabel(selectedBook.book_type || '')}${selectedBook.year_published ? ` (${selectedBook.year_published})` : ''} · ISBN: ${selectedBook.isbn_digital || selectedBook.isbn_print || 'En trámite'}${selectedBook.doi ? ` · DOI: ${selectedBook.doi}` : ''}.`}
                url={
                  selectedBook.repository_url ||
                  (typeof window !== 'undefined'
                    ? `${window.location.origin}/books/${selectedBook.id}`
                    : undefined)
                }
              />
            </div>

            {(() => {
              const readiness = resolveBookReadiness(selectedBook);
              return (
                <div className="rounded-xl border border-border bg-surface p-3.5 sm:p-4 space-y-3 min-w-0">
                  <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                        Convocatoria Minciencias · Soportes en Vivo
                      </div>
                      <h3 className="font-display text-sm font-semibold text-fg">
                        Pre-Validador de Requisitos Minciencias 2024
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Badge
                        tone={READINESS_BADGE_TONE[readiness.tier]}
                        size="sm"
                        dot
                      >
                        {readiness.tierLabel}
                      </Badge>
                      <span className="font-display text-lg font-bold tabular-nums text-fg">
                        {readiness.scorePct}%
                      </span>
                    </div>
                  </div>

                  <Progress
                    value={readiness.scorePct}
                    tone={READINESS_PROGRESS_TONE[readiness.tier]}
                    aria-label="Porcentaje de alistamiento Minciencias 2024"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-muted tabular-nums">
                    <span>
                      {readiness.passedChecks.length} de{' '}
                      {readiness.checkpoints.length} puntos de control verificados
                    </span>
                    <span>
                      {readiness.issuedCertsCount > 0
                        ? `${readiness.issuedCertsCount} ${readiness.issuedCertsCount === 1 ? 'certificado oficial expedido' : 'certificados oficiales expedidos'}`
                        : 'Sin certificados expedidos cruzados aún'}
                    </span>
                  </div>

                  <div className="space-y-2 min-w-0">
                    {readiness.checkpoints.map((cp) => (
                      <div
                        key={cp.id}
                        className="flex items-start gap-2.5 rounded-lg border border-border bg-surface-muted/40 px-3 py-2 text-xs min-w-0"
                      >
                        {cp.passed ? (
                          <CheckCircle2
                            className="size-4 text-success shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        ) : (
                          <AlertTriangle
                            className="size-4 text-warning shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        )}
                        <div className="flex-1 min-w-0 space-y-0.5">
                          <div className="flex items-start justify-between gap-2 min-w-0">
                            <span className="font-medium text-fg break-words">
                              {cp.label}
                            </span>
                            <span className="font-mono text-[10.5px] tabular-nums text-fg-subtle shrink-0">
                              {cp.weight}%
                            </span>
                          </div>
                          <p className="text-[11px] text-fg-muted break-words">
                            {cp.detail}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {hasAccess('certificates') ? (
                      <Button type="button" variant="outline" size="sm" asChild>
                        <Link href="/certificates">
                          <Award className="size-3.5" aria-hidden="true" />
                          <span>Gestionar en Certificados</span>
                        </Link>
                      </Button>
                    ) : null}
                    {canEdit ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        loading={loadingEditId === selectedBook.id}
                        leftIcon={<Pencil aria-hidden="true" />}
                        onClick={() => {
                          const target = selectedBook;
                          setSelectedBookId(null);
                          void handleOpenEditBook(target);
                        }}
                      >
                        Editar libro
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-lg border border-border bg-surface-muted/40 p-3 min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  ISBN Digital
                </div>
                <div className="mt-1 font-mono font-semibold tabular-nums text-fg break-all">
                  {selectedBook.isbn_digital || '—'}
                </div>
              </div>

              <div className="rounded-lg border border-border bg-surface-muted/40 p-3 min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  ISBN Impreso
                </div>
                <div className="mt-1 font-mono font-semibold tabular-nums text-fg break-all">
                  {selectedBook.isbn_print || '—'}
                </div>
              </div>

              <div className="rounded-lg border border-border bg-surface-muted/40 p-3 min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  DOI / Crossref
                </div>
                <div className="mt-1 font-mono font-semibold text-fg break-all">
                  {selectedBook.doi || '—'}
                </div>
              </div>

              <div className="rounded-lg border border-border bg-surface-muted/40 p-3 min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  Edición y Formato
                </div>
                <div className="mt-1 font-medium text-fg">
                  {editionLabel(selectedBook.edition_type || '')} ·{' '}
                  {selectedBook.format || 'Digital'}
                </div>
              </div>

              <div className="rounded-lg border border-border bg-surface-muted/40 p-3 min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  Autores y Capítulos
                </div>
                <div className="mt-1 font-mono font-semibold tabular-nums text-fg">
                  {bookAuthorsMap.get(selectedBook.id)?.length ||
                    selectedBook.num_authors ||
                    0}{' '}
                  autores · {selectedBook.num_chapters || 0} capítulos
                </div>
              </div>

              <div className="rounded-lg border border-border bg-surface-muted/40 p-3 min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  Costeo DataWave
                </div>
                <div className="mt-1 font-mono font-semibold tabular-nums text-primary">
                  {Number(selectedBook.final_cost || 0) > 0
                    ? `${formatCOP(Number(selectedBook.final_cost))}${selectedBook.purchase_order_number ? ` · OC ${selectedBook.purchase_order_number}` : ''}`
                    : 'Sin OC asociada'}
                </div>
              </div>
            </div>

            {selectedBook.tipo_minciencias || selectedBook.subtipo_minciencias ? (
              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1 text-xs">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Clasificación Minciencias
                </div>
                <div className="font-semibold text-fg">
                  {selectedBook.tipo_minciencias || '—'}
                </div>
                {selectedBook.subtipo_minciencias ? (
                  <div className="text-fg-muted">
                    {selectedBook.subtipo_minciencias}
                  </div>
                ) : null}
              </div>
            ) : null}

            {(selectedBook.dimensions_id ||
              Number(selectedBook.dimensions_citations || 0) +
                Number(selectedBook.dimensions_chapters_citations || 0) >
                0) ? (
              <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5 space-y-2 text-xs tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    Impacto Internacional · Dimensions AI
                  </span>
                  {selectedBook.dimensions_id ? (
                    <a
                      href={`https://app.dimensions.ai/details/sources/publication/${encodeURIComponent(selectedBook.dimensions_id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold text-info hover:underline"
                    >
                      <span>{selectedBook.dimensions_id}</span>
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Citas obra
                    </div>
                    <div className="font-display text-base font-bold text-primary mt-0.5">
                      {Number(selectedBook.dimensions_citations || 0).toLocaleString(
                        'es-CO',
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Citas capítulos
                    </div>
                    <div className="font-display text-base font-bold text-fg mt-0.5">
                      {Number(
                        selectedBook.dimensions_chapters_citations || 0,
                      ).toLocaleString('es-CO')}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      FCR
                    </div>
                    <div className="font-display text-base font-bold text-info mt-0.5">
                      {selectedBook.dimensions_fcr != null
                        ? `${Number(selectedBook.dimensions_fcr).toFixed(2)}x`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Altmetric
                    </div>
                    <div className="font-display text-base font-bold text-fg mt-0.5">
                      {Number(selectedBook.dimensions_altmetric || 0).toLocaleString(
                        'es-CO',
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {(bookAuthorsMap.get(selectedBook.id) || []).length > 0 ? (
              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2 text-xs">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Autores Vinculados
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(bookAuthorsMap.get(selectedBook.id) || []).map(
                    (authorName) => (
                      <Badge key={authorName} tone="neutral" size="sm">
                        {authorName}
                      </Badge>
                    ),
                  )}
                </div>
              </div>
            ) : null}

            {selectedBook.repository_url ? (
              <div className="pt-1">
                <a
                  href={selectedBook.repository_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-info hover:underline"
                >
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  <span>Consultar acceso abierto en Repositorio Bonga</span>
                </a>
              </div>
            ) : null}
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* ─── Formulario Editorial en Sheet Responsive (Carga Dinámica) ─── */}
      {showForm ? (
        <BookForm
          key={editingBook?.id || 'new'}
          isOpen={showForm}
          onClose={() => {
            setShowForm(false);
            setEditingBook(null);
          }}
          onSaved={handleReloadCatalog}
          book={editingBook}
        />
      ) : null}

      {/* ─── Confirmación Oficial de Eliminación en Cascada ─── */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent className="metrik-scope">
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar libro del catálogo</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Confirmas eliminar permanentemente{' '}
              <strong className="font-semibold text-fg">
                {deleteTarget?.title}
              </strong>
              ? Se eliminarán en cascada todos sus capítulos y las asignaciones de autores asociadas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void handleDelete();
              }}
              className="bg-danger text-white hover:bg-danger/90"
            >
              {deleting ? 'Eliminando...' : 'Eliminar libro'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MetrikPageShell>
  );
}
