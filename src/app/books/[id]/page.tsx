'use client';

import { useCallback, useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  Globe,
  GripVertical,
  Hash,
  Inbox,
  Layers,
  Library,
  Package,
  Pencil,
  PenTool,
  Plus,
  Search,
  Target,
  Trash2,
  Truck,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  BOOK_STAGES,
  BOOK_STATUSES,
  BOOK_TYPES,
  EDITION_TYPES,
  findTypology,
} from '@/lib/constants';
import type { BookFormRecord } from '@/components/BookForm';
import type { ChapterData } from '@/components/ChapterForm';
import type { BookAuthor } from '@/components/AuthorAssigner';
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
  EmptyState,
  type MetrikBadgeTone,
  MetrikErrorState,
  MetrikKpiStrip,
  type MetrikKpiItem,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikSectionCard,
  Progress,
  cn,
  toast,
} from '@/components/ui/metrik-patterns';

const BookForm = dynamic(() => import('@/components/BookForm'));
const ChapterForm = dynamic(() => import('@/components/ChapterForm'));
const AuthorAssigner = dynamic(() => import('@/components/AuthorAssigner'));
const BookOmpWorkspace = dynamic(
  () => import('@/components/BookOmpWorkspace'),
  { loading: () => <MetrikLoadingState kpiCount={3} rows={4} /> },
);

interface BookDetail extends BookFormRecord {
  id: string;
  title: string;
  current_stage: string;
  status: string;
  num_authors: number | null;
  num_chapters: number | null;
  deposit_number: string | null;
  estimated_cost: number | null;
  final_cost: number | null;
  purchase_order_number?: string | null;
  dimensions_id?: string | null;
  dimensions_citations?: number | null;
  dimensions_fcr?: number | null;
  dimensions_altmetric?: number | null;
  dimensions_chapters_citations?: number | null;
  dimensions_synced_at?: string | null;
}

type Chapter = ChapterData;

interface Author {
  id: string;
  person_id: string;
  role: string | null;
  author_order: number | null;
  full_name: string;
  cedula: string | null;
  institution: string | null;
  email: string | null;
}

interface RawAuthorJoinRow {
  id: string;
  person_id: string;
  role: string | null;
  author_order: number | null;
  chapter_id?: string;
  people?: {
    full_name?: string | null;
    cedula?: string | null;
    institution?: string | null;
    email?: string | null;
  } | null;
}

const STATUS_BADGE_TONE: Record<string, MetrikBadgeTone> = {
  publicado: 'success',
  en_proceso: 'info',
  pausado: 'warning',
  cancelado: 'danger',
  isbn_fantasma: 'neutral',
};

function renderStageIcon(stageKey: string): ReactNode {
  switch (stageKey) {
    case 'propuesta':
      return <Inbox className="size-4" aria-hidden="true" />;
    case 'revision_tecnica':
      return <Search className="size-4" aria-hidden="true" />;
    case 'evaluacion_pares':
      return <Users className="size-4" aria-hidden="true" />;
    case 'cotizacion':
      return <Wallet className="size-4" aria-hidden="true" />;
    case 'orden_compra':
      return <FileText className="size-4" aria-hidden="true" />;
    case 'con_proveedor':
      return <Truck className="size-4" aria-hidden="true" />;
    case 'correccion_diagramacion':
      return <PenTool className="size-4" aria-hidden="true" />;
    case 'revision_entrega':
      return <CheckCircle2 className="size-4" aria-hidden="true" />;
    case 'isbn_issn':
      return <Hash className="size-4" aria-hidden="true" />;
    case 'publicacion':
      return <BookOpen className="size-4" aria-hidden="true" />;
    default:
      return <Layers className="size-4" aria-hidden="true" />;
  }
}

const formatCOP = (amount: number) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(amount || 0);

function mapJoinToAuthor(raw: RawAuthorJoinRow): Author {
  return {
    id: raw.id,
    person_id: raw.person_id,
    role: raw.role,
    author_order: raw.author_order,
    full_name: raw.people?.full_name || 'Sin nombre',
    cedula: raw.people?.cedula ?? null,
    institution: raw.people?.institution ?? null,
    email: raw.people?.email ?? null,
  };
}

export default function BookDetailPage() {
  const params = useParams();
  const bookId = params.id as string;
  const { isReadOnly } = useAuth();
  const canEdit = !isReadOnly('books');

  const [book, setBook] = useState<BookDetail | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [chapterAuthors, setChapterAuthors] = useState<Record<string, Author[]>>(
    {},
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Sheet & Dialog states
  const [showEditBook, setShowEditBook] = useState(false);
  const [showAddChapter, setShowAddChapter] = useState(false);
  const [editChapter, setEditChapter] = useState<Chapter | null>(null);
  const [selectedChapterSheetId, setSelectedChapterSheetId] = useState<
    string | null
  >(null);
  const [authorTarget, setAuthorTarget] = useState<{
    type: 'book' | 'chapter';
    id: string;
  } | null>(null);

  const [deleteChapter, setDeleteChapter] = useState<Chapter | null>(null);
  const [deleteAuthor, setDeleteAuthor] = useState<Author | null>(null);
  const [deleteChapterAuthor, setDeleteChapterAuthor] = useState<{
    author: Author;
    chapterId: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Chapter reordering state
  const [reorderMode, setReorderMode] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const fetchBookData = useCallback(
    async (isCancelled?: () => boolean) => {
      try {
        const supabase = createClient();
        const [bRes, cRes, aRes] = await Promise.all([
          supabase.from('books').select('*').eq('id', bookId).single(),
          supabase
            .from('book_chapters')
            .select('*')
            .eq('book_id', bookId)
            .order('chapter_number', { ascending: true }),
          supabase
            .from('book_authors')
            .select('*, people(full_name, cedula, institution, email)')
            .eq('book_id', bookId)
            .order('author_order', { ascending: true }),
        ]);

        if (isCancelled?.()) return;

        if (bRes.error && bRes.error.code !== 'PGRST116') {
          setLoadError(bRes.error.message);
          setLoading(false);
          return;
        }

        const loadedChapters = (cRes.data as Chapter[] | null) || [];
        const loadedAuthors = (
          (aRes.data as RawAuthorJoinRow[] | null) || []
        ).map(mapJoinToAuthor);

        let groupedChapterAuthors: Record<string, Author[]> = {};
        if (loadedChapters.length > 0) {
          const chapterIds = loadedChapters.map((ch) => ch.id);
          const { data: chAuthRows } = await supabase
            .from('chapter_authors')
            .select('*, people(full_name, cedula, institution, email)')
            .in('chapter_id', chapterIds)
            .order('author_order', { ascending: true });

          if (isCancelled?.()) return;

          const nextMap: Record<string, Author[]> = {};
          for (const row of (chAuthRows as RawAuthorJoinRow[] | null) || []) {
            if (!row.chapter_id) continue;
            if (!nextMap[row.chapter_id]) {
              nextMap[row.chapter_id] = [];
            }
            nextMap[row.chapter_id].push(mapJoinToAuthor(row));
          }
          groupedChapterAuthors = nextMap;
        }

        setBook((bRes.data as BookDetail | null) ?? null);
        setChapters(loadedChapters);
        setAuthors(loadedAuthors);
        setChapterAuthors(groupedChapterAuthors);
        setLoadError(null);
      } catch {
        if (!isCancelled?.()) {
          setLoadError('No fue posible cargar la ficha del libro.');
        }
      } finally {
        if (!isCancelled?.()) {
          setLoading(false);
        }
      }
    },
    [bookId],
  );

  // Deferred initial load (zero synchronous setState inside useEffect)
  useEffect(() => {
    let cancelled = false;
    const timerId = window.setTimeout(() => {
      void fetchBookData(() => cancelled);
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [fetchBookData]);

  const reloadData = useCallback(() => {
    void fetchBookData();
  }, [fetchBookData]);

  const loadChapterAuthors = useCallback(
    async (chapterId: string, force = false) => {
      if (!force && chapterAuthors[chapterId]) return;
      const supabase = createClient();
      const { data } = await supabase
        .from('chapter_authors')
        .select('*, people(full_name, cedula, institution, email)')
        .eq('chapter_id', chapterId)
        .order('author_order', { ascending: true });

      setChapterAuthors((prev) => ({
        ...prev,
        [chapterId]: ((data as RawAuthorJoinRow[] | null) || []).map(
          mapJoinToAuthor,
        ),
      }));
    },
    [chapterAuthors],
  );

  const handleDeleteChapter = async () => {
    if (!deleteChapter) return;
    setDeleting(true);
    const supabase = createClient();
    await supabase
      .from('chapter_authors')
      .delete()
      .eq('chapter_id', deleteChapter.id);
    await supabase.from('book_chapters').delete().eq('id', deleteChapter.id);
    const { count } = await supabase
      .from('book_chapters')
      .select('id', { count: 'exact', head: true })
      .eq('book_id', bookId);
    await supabase
      .from('books')
      .update({ num_chapters: count })
      .eq('id', bookId);

    setChapterAuthors((prev) => {
      const next = { ...prev };
      delete next[deleteChapter.id];
      return next;
    });
    if (selectedChapterSheetId === deleteChapter.id) {
      setSelectedChapterSheetId(null);
    }
    setDeleting(false);
    setDeleteChapter(null);
    toast.success('Capítulo eliminado del libro.');
    reloadData();
  };

  const handleDeleteChapterAuthor = async () => {
    if (!deleteChapterAuthor) return;
    setDeleting(true);
    const supabase = createClient();
    await supabase
      .from('chapter_authors')
      .delete()
      .eq('id', deleteChapterAuthor.author.id);
    await loadChapterAuthors(deleteChapterAuthor.chapterId, true);
    setDeleting(false);
    setDeleteChapterAuthor(null);
    toast.success('Autor desasignado del capítulo.');
  };

  const saveChapterOrder = useCallback(
    async (reordered: Chapter[]) => {
      setReordering(true);
      const supabase = createClient();
      await Promise.all(
        reordered.map((ch, i) =>
          supabase
            .from('book_chapters')
            .update({ chapter_number: i + 1 })
            .eq('id', ch.id),
        ),
      );
      setReordering(false);
      toast.success('Orden de capítulos actualizado.');
      reloadData();
    },
    [reloadData],
  );

  const moveChapterByOffset = useCallback(
    (fromIdx: number, delta: -1 | 1) => {
      const toIdx = fromIdx + delta;
      if (toIdx < 0 || toIdx >= chapters.length) return;
      const reordered = [...chapters];
      const [moved] = reordered.splice(fromIdx, 1);
      reordered.splice(toIdx, 0, moved);
      const renumbered = reordered.map((ch, idx) => ({
        ...ch,
        chapter_number: idx + 1,
      }));
      setChapters(renumbered);
      void saveChapterOrder(renumbered);
    },
    [chapters, saveChapterOrder],
  );

  const handleDragStart = (idx: number) => {
    setDragIdx(idx);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>, idx: number) => {
    e.preventDefault();
    setDragOverIdx(idx);
  };

  const handleDrop = (dropIdx: number) => {
    if (dragIdx === null || dragIdx === dropIdx) {
      setDragIdx(null);
      setDragOverIdx(null);
      return;
    }
    const reordered = [...chapters];
    const [moved] = reordered.splice(dragIdx, 1);
    reordered.splice(dropIdx, 0, moved);
    const renumbered = reordered.map((ch, idx) => ({
      ...ch,
      chapter_number: idx + 1,
    }));
    setChapters(renumbered);
    setDragIdx(null);
    setDragOverIdx(null);
    void saveChapterOrder(renumbered);
  };

  const handleDragEnd = () => {
    setDragIdx(null);
    setDragOverIdx(null);
  };

  const handleDeleteAuthor = async () => {
    if (!deleteAuthor) return;
    setDeleting(true);
    const supabase = createClient();
    await supabase.from('book_authors').delete().eq('id', deleteAuthor.id);
    const { count } = await supabase
      .from('book_authors')
      .select('id', { count: 'exact', head: true })
      .eq('book_id', bookId);
    await supabase
      .from('books')
      .update({ num_authors: count })
      .eq('id', bookId);
    setDeleting(false);
    setDeleteAuthor(null);
    toast.success('Autor desasignado del libro.');
    reloadData();
  };

  const advanceStage = async (newStage: string) => {
    if (!canEdit || !book || book.current_stage === newStage) return;
    const supabase = createClient();
    await supabase
      .from('books')
      .update({ current_stage: newStage })
      .eq('id', bookId);
    const targetLabel =
      BOOK_STAGES.find((s) => s.key === newStage)?.label ?? newStage;
    toast.success(`Etapa actualizada a: ${targetLabel}`);
    reloadData();
  };

  const openChapterSheet = useCallback(
    (ch: Chapter) => {
      setSelectedChapterSheetId(ch.id);
      void loadChapterAuthors(ch.id);
    },
    [loadChapterAuthors],
  );

  const selectedChapterForSheet = useMemo(
    () => chapters.find((ch) => ch.id === selectedChapterSheetId) ?? null,
    [chapters, selectedChapterSheetId],
  );

  const authorColumns = useMemo<ColumnDef<Author>[]>(() => {
    const cols: ColumnDef<Author>[] = [
      {
        id: 'orden',
        header: 'Orden',
        accessorFn: (a, idx) => a.author_order ?? idx + 1,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted tabular-nums">
            {row.original.author_order ?? row.index + 1}
          </span>
        ),
      },
      {
        id: 'nombre',
        header: 'Nombre completo',
        accessorFn: (a) => a.full_name,
        cell: ({ row }) => (
          <div className="space-y-0.5 min-w-0">
            <div className="font-semibold text-fg break-words">
              {row.original.full_name}
            </div>
            {row.original.email ? (
              <div className="text-xs text-fg-subtle break-all">
                {row.original.email}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'cedula',
        header: 'Cédula',
        accessorFn: (a) => a.cedula || '',
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted tabular-nums">
            {row.original.cedula || '—'}
          </span>
        ),
      },
      {
        id: 'rol',
        header: 'Rol',
        accessorFn: (a) => a.role || 'autor',
        cell: ({ row }) => (
          <Badge tone="neutral" size="sm">
            {row.original.role || 'autor'}
          </Badge>
        ),
      },
      {
        id: 'institucion',
        header: 'Institución',
        accessorFn: (a) => a.institution || '',
        cell: ({ row }) => (
          <span className="text-fg-muted">
            {row.original.institution || '—'}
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
          <div
            data-stack-full="true"
            className="w-full flex flex-wrap items-center sm:justify-end gap-1.5"
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Desasignar a ${row.original.full_name}`}
              onClick={() => setDeleteAuthor(row.original)}
            >
              <Trash2 className="size-4 text-danger" aria-hidden="true" />
            </Button>
          </div>
        ),
      });
    }

    return cols;
  }, [canEdit]);

  const chapterIndexById = useMemo(() => {
    const map = new Map<string, number>();
    chapters.forEach((ch, idx) => {
      map.set(ch.id, idx);
    });
    return map;
  }, [chapters]);

  const chapterColumns = useMemo<ColumnDef<Chapter>[]>(() => {
    const cols: ColumnDef<Chapter>[] = [
      {
        id: 'capitulo',
        header: 'Capítulo',
        accessorFn: (ch, idx) => ch.chapter_number ?? idx + 1,
        cell: ({ row }) => {
          const realIdx = chapterIndexById.get(row.original.id) ?? row.index;
          const displayNum = row.original.chapter_number ?? realIdx + 1;
          return (
            <Badge tone="neutral" size="sm">
              <span className="font-mono tabular-nums">Cap. {displayNum}</span>
            </Badge>
          );
        },
      },
      {
        id: 'titulo',
        header: 'Título del capítulo',
        accessorFn: (ch) => ch.title,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => openChapterSheet(row.original)}
            className="text-left font-semibold text-fg hover:text-primary transition-colors duration-fast break-words focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          >
            {row.original.title}
          </button>
        ),
      },
      {
        id: 'identificadores',
        header: 'ISBN / DOI',
        accessorFn: (ch) =>
          ch.isbn_digital || ch.doi || ch.isbn_print || '',
        cell: ({ row }) => {
          const ch = row.original;
          if (!ch.isbn_digital && !ch.isbn_print && !ch.doi) {
            return <span className="text-xs text-fg-subtle">—</span>;
          }
          return (
            <div className="space-y-0.5 font-mono text-xs text-fg-muted tabular-nums">
              {ch.isbn_digital ? <div>ISBN-D: {ch.isbn_digital}</div> : null}
              {ch.isbn_print ? <div>ISBN-I: {ch.isbn_print}</div> : null}
              {ch.doi ? <div className="break-all">DOI: {ch.doi}</div> : null}
            </div>
          );
        },
      },
      {
        id: 'paginas',
        header: 'Páginas',
        accessorFn: (ch) => ch.start_page ?? 0,
        cell: ({ row }) => {
          const ch = row.original;
          return ch.start_page != null && ch.end_page != null ? (
            <span className="font-mono text-xs text-fg-muted tabular-nums sm:whitespace-nowrap">
              pp. {ch.start_page}–{ch.end_page}
            </span>
          ) : (
            <span className="text-xs text-fg-subtle">—</span>
          );
        },
      },
      {
        id: 'dimensions',
        header: 'Dimensions AI',
        accessorFn: (ch) => Number(ch.dimensions_citations || 0),
        cell: ({ row }) => {
          const ch = row.original;
          const cit = Number(ch.dimensions_citations || 0);
          const alt = Number(ch.dimensions_altmetric || 0);
          if (!ch.dimensions_id && cit <= 0 && alt <= 0) {
            return <span className="text-xs text-fg-subtle">—</span>;
          }
          return (
            <div className="flex flex-wrap items-center gap-1 tabular-nums">
              <Badge
                tone={cit > 0 ? 'primary' : 'info'}
                size="sm"
                className="font-mono"
              >
                {cit > 0
                  ? `${cit} ${cit === 1 ? 'cita' : 'citas'}`
                  : 'Indexado'}
              </Badge>
              {ch.dimensions_fcr != null ? (
                <Badge tone="neutral" size="sm" className="font-mono">
                  FCR {Number(ch.dimensions_fcr).toFixed(2)}x
                </Badge>
              ) : null}
              {alt > 0 ? (
                <Badge tone="accent" size="sm" className="font-mono">
                  Alt {alt}
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'autores',
        header: 'Autores',
        accessorFn: (ch) => chapterAuthors[ch.id]?.length ?? 0,
        cell: ({ row }) => {
          const ch = row.original;
          const count = chapterAuthors[ch.id]?.length ?? 0;
          return (
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Users aria-hidden="true" />}
              onClick={() => openChapterSheet(ch)}
            >
              <span className="tabular-nums">
                {count} {count === 1 ? 'autor' : 'autores'}
              </span>
            </Button>
          );
        },
      },
    ];

    if (canEdit) {
      cols.push({
        id: 'acciones',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => {
          const ch = row.original;
          const idx = chapterIndexById.get(ch.id) ?? 0;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center sm:justify-end gap-1"
            >
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Subir capítulo ${ch.title}`}
                disabled={idx === 0 || reordering}
                onClick={() => moveChapterByOffset(idx, -1)}
              >
                <ArrowUp className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Bajar capítulo ${ch.title}`}
                disabled={idx === chapters.length - 1 || reordering}
                onClick={() => moveChapterByOffset(idx, 1)}
              >
                <ArrowDown className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Editar capítulo ${ch.title}`}
                onClick={() => setEditChapter(ch)}
              >
                <Pencil className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Eliminar capítulo ${ch.title}`}
                onClick={() => setDeleteChapter(ch)}
              >
                <Trash2 className="size-4 text-danger" aria-hidden="true" />
              </Button>
            </div>
          );
        },
      });
    }

    return cols;
  }, [
    canEdit,
    chapterAuthors,
    chapterIndexById,
    chapters.length,
    moveChapterByOffset,
    openChapterSheet,
    reordering,
  ]);

  if (loading) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={6} rows={5} />
      </MetrikPageShell>
    );
  }

  if (loadError) {
    return (
      <MetrikPageShell>
        <MetrikErrorState
          title="Error al cargar la ficha del libro"
          message={loadError}
          onRetry={() => {
            setLoading(true);
            setLoadError(null);
            void fetchBookData();
          }}
        />
      </MetrikPageShell>
    );
  }

  if (!book) {
    return (
      <MetrikPageShell>
        <EmptyState
          icon={<BookOpen aria-hidden="true" />}
          title="Libro no encontrado"
          description="El identificador solicitado no existe en el catálogo editorial o fue eliminado."
          action={
            <Button type="button" variant="outline" size="sm" asChild>
              <Link href="/books">
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Volver al catálogo de libros</span>
              </Link>
            </Button>
          }
        />
      </MetrikPageShell>
    );
  }

  const stage = BOOK_STAGES.find((s) => s.key === book.current_stage);
  const stageIdx = BOOK_STAGES.findIndex((s) => s.key === book.current_stage);
  const resolvedStageIdx = stageIdx >= 0 ? stageIdx : 0;
  const progressPct = Math.round(
    ((resolvedStageIdx + 1) / BOOK_STAGES.length) * 100,
  );

  const st = BOOK_STATUSES.find((s) => s.key === book.status);
  const typeLabel =
    BOOK_TYPES.find((t) => t.key === book.book_type)?.label ||
    book.book_type ||
    'Obra académica';
  const edLabel =
    EDITION_TYPES.find((t) => t.key === book.edition_type)?.label ||
    book.edition_type ||
    'Sello Propio';
  const typology = findTypology(
    book.tipo_minciencias,
    book.subtipo_minciencias,
    book.book_type,
  );

  const effectiveFinalCost = Number(book.final_cost || 0);
  const effectiveEstCost = Number(book.estimated_cost || 0);

  const kpiItems: MetrikKpiItem[] = [
    {
      id: 'isbn_digital',
      label: 'ISBN Digital',
      value: (
        <span className="font-mono text-sm sm:text-base">
          {book.isbn_digital || 'Sin asignar'}
        </span>
      ),
      hint: edLabel,
      icon: <BookOpen />,
    },
    {
      id: 'isbn_print',
      label: 'ISBN Impreso',
      value: (
        <span className="font-mono text-sm sm:text-base">
          {book.isbn_print || 'Sin asignar'}
        </span>
      ),
      hint: book.deposit_number
        ? `Depósito: ${book.deposit_number}`
        : book.format || 'Formato editorial',
      icon: <Library />,
    },
    {
      id: 'doi',
      label: 'DOI Crossref / Dimensions',
      value: (
        <span className="font-mono text-sm sm:text-base break-all">
          {book.doi || 'Sin DOI'}
        </span>
      ),
      hint:
        book.dimensions_id ||
        Number(book.dimensions_citations || 0) +
          Number(book.dimensions_chapters_citations || 0) >
          0
          ? `Dimensions AI: ${Math.max(Number(book.dimensions_citations || 0), Number(book.dimensions_chapters_citations || 0))} citas${book.dimensions_fcr != null ? ` · FCR ${Number(book.dimensions_fcr).toFixed(2)}x` : ''}`
          : book.issn
            ? `ISSN: ${book.issn}`
            : book.year_published
              ? `Publicación ${book.year_published}`
              : 'Año pendiente',
      badge:
        book.dimensions_id ||
        Number(book.dimensions_citations || 0) +
          Number(book.dimensions_chapters_citations || 0) >
          0
          ? { text: 'Dimensions', tone: 'primary' }
          : undefined,
      icon: <Globe />,
    },
    {
      id: 'extension',
      label: 'Páginas y Capítulos',
      value: book.page_count
        ? `${book.page_count} págs.`
        : `${chapters.length} cap.`,
      hint: `${authors.length} autor(es) · ${chapters.length} capítulo(s)`,
      icon: <Layers />,
    },
    {
      id: 'tiraje',
      label: 'Tiraje Editorial',
      value:
        book.print_run != null && book.print_run > 0
          ? `${book.print_run} ej.`
          : 'Digital',
      hint: typeLabel,
      icon: <Package />,
    },
    {
      id: 'costo_oc',
      label: 'Costo Real / OC',
      value:
        effectiveFinalCost > 0
          ? formatCOP(effectiveFinalCost)
          : effectiveEstCost > 0
            ? formatCOP(effectiveEstCost)
            : 'Sin OC',
      hint: book.purchase_order_number
        ? `OC DataWave: ${book.purchase_order_number}`
        : 'Edición digital interna / S/C',
      badge: book.purchase_order_number
        ? { text: 'OC', tone: 'success' }
        : undefined,
      icon: <Wallet />,
    },
  ];

  const shareSummaryParts = [
    book.title,
    book.subtitle ? `(${book.subtitle})` : null,
    book.editorial || 'Ediciones Universidad Simón Bolívar',
    book.year_published ? `Año: ${book.year_published}` : null,
    book.isbn_digital ? `ISBN Digital: ${book.isbn_digital}` : null,
    book.isbn_print ? `ISBN Impreso: ${book.isbn_print}` : null,
    book.doi ? `DOI: ${book.doi}` : null,
  ].filter(Boolean);

  const selectedSheetAuthors = selectedChapterForSheet
    ? chapterAuthors[selectedChapterForSheet.id] || []
    : [];

  return (
    <MetrikPageShell>
      {/* ─── Cabecera Institucional del Expediente ─── */}
      <MetrikPageHeader
        eyebrow="Catálogo Editorial · Ficha Individual de Libro"
        badgeText={st?.label ?? book.status}
        badgeTone={STATUS_BADGE_TONE[book.status] ?? 'neutral'}
        title={book.title}
        description={
          <div className="space-y-1.5">
            {book.subtitle ? (
              <p className="text-sm sm:text-base text-fg-muted italic break-words">
                {book.subtitle}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted tabular-nums">
              <span>{typeLabel}</span>
              <span>·</span>
              <span>{edLabel}</span>
              {book.editorial ? (
                <>
                  <span>·</span>
                  <span>{book.editorial}</span>
                </>
              ) : null}
              {book.year_published ? (
                <>
                  <span>·</span>
                  <span className="font-mono">{book.year_published}</span>
                </>
              ) : null}
              {typology ? (
                <Badge tone="info" size="sm">
                  {typology.code} · {typology.label}
                </Badge>
              ) : null}
              {(book.dimensions_id ||
                Number(book.dimensions_citations || 0) +
                  Number(book.dimensions_chapters_citations || 0) >
                  0) ? (
                <Badge tone="primary" size="sm" className="font-mono tabular-nums">
                  <Target className="size-3" aria-hidden="true" />
                  <span>
                    Dimensions AI ·{' '}
                    {Math.max(
                      Number(book.dimensions_citations || 0),
                      Number(book.dimensions_chapters_citations || 0),
                    )}{' '}
                    citas
                  </span>
                </Badge>
              ) : null}
            </div>
          </div>
        }
        actions={
          <>
            <Button type="button" variant="ghost" size="sm" asChild>
              <Link href="/books">
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Volver a Libros</span>
              </Link>
            </Button>

            {book.dimensions_id ? (
              <Button type="button" variant="outline" size="sm" asChild>
                <a
                  href={`https://app.dimensions.ai/details/sources/publication/${encodeURIComponent(book.dimensions_id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  <span>Ver en Dimensions</span>
                </a>
              </Button>
            ) : null}

            {book.repository_url ? (
              <Button type="button" variant="outline" size="sm" asChild>
                <a
                  href={book.repository_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  <span>
                    {book.repository_url.includes('bonga')
                      ? 'Ver en Bonga'
                      : book.repository_url.includes('doi.org')
                        ? 'Ver DOI'
                        : 'Ver publicación'}
                  </span>
                </a>
              </Button>
            ) : null}

            <MetrikNativeShareButton
              title={`${book.title} — Ediciones Unisimón`}
              text={shareSummaryParts.join(' · ')}
              url={
                typeof window !== 'undefined' ? window.location.href : undefined
              }
              label="Compartir"
            />

            {canEdit ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Pencil aria-hidden="true" />}
                onClick={() => setShowEditBook(true)}
              >
                Editar Libro
              </Button>
            ) : null}
          </>
        }
      />

      {/* ─── Tira Ejecutiva de Metadatos Clave ─── */}
      <MetrikKpiStrip columns={6} items={kpiItems} />

      {/* ─── Trazabilidad de Proyecto y Grupo Scienti (si aplica) ─── */}
      {book.project_name || book.research_group_code ? (
        <Alert tone="info">
          <AlertTitle>Vinculación a Investigación Institucional</AlertTitle>
          <AlertDescription>
            {book.project_name ? (
              <span>
                <strong className="font-semibold text-fg">Proyecto:</strong>{' '}
                {book.project_name}
              </span>
            ) : null}
            {book.project_name && book.research_group_code ? (
              <span> · </span>
            ) : null}
            {book.research_group_code ? (
              <span className="font-mono tabular-nums">
                <strong className="font-sans font-semibold text-fg">
                  Grupo Scienti:
                </strong>{' '}
                {book.research_group_code}
              </span>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {/* ─── Pipeline Visual OMP ─── */}
      <MetrikSectionCard
        eyebrow="Flujo Editorial OMP"
        title="Progreso de Producción del Libro"
        description={
          canEdit
            ? 'Selecciona cualquier etapa para actualizar el estado operativo del manuscrito.'
            : 'Estado actual de avance dentro de la ruta editorial institucional.'
        }
        actions={
          stage ? (
            <Badge
              tone={book.status === 'publicado' ? 'success' : 'primary'}
              size="md"
              dot
            >
              <span className="tabular-nums">
                Etapa {resolvedStageIdx + 1}/{BOOK_STAGES.length}: {stage.label}
              </span>
            </Badge>
          ) : null
        }
      >
        <div className="space-y-4 min-w-0">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-fg-muted tabular-nums">
              <span>Avance acumulado del flujo editorial</span>
              <span className="font-mono font-semibold text-fg">
                {progressPct}%
              </span>
            </div>
            <Progress
              value={progressPct}
              tone={book.status === 'publicado' ? 'success' : 'primary'}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 xl:grid-cols-10 gap-2 min-w-0">
            {BOOK_STAGES.map((s, idx) => {
              const isCompleted = idx < resolvedStageIdx;
              const isActive = idx === resolvedStageIdx;

              return (
                <button
                  key={s.key}
                  type="button"
                  disabled={!canEdit}
                  aria-current={isActive ? 'step' : undefined}
                  title={
                    canEdit ? `Mover a etapa: ${s.label}` : s.label
                  }
                  onClick={() => {
                    void advanceStage(s.key);
                  }}
                  className={cn(
                    'flex flex-col justify-between gap-2 rounded-xl border p-2.5 text-left transition-colors duration-fast min-w-0',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    !canEdit && 'cursor-default',
                    isActive
                      ? 'border-primary bg-primary-soft/45 text-fg ring-1 ring-primary/30'
                      : isCompleted
                        ? 'border-success/40 bg-success-soft/35 text-fg hover:bg-success-soft/55'
                        : 'border-border bg-surface text-fg-muted hover:bg-surface-muted/60',
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5 w-full">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span
                      className={cn(
                        'shrink-0',
                        isActive
                          ? 'text-primary'
                          : isCompleted
                            ? 'text-success'
                            : 'text-fg-subtle',
                      )}
                    >
                      {isCompleted ? (
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                      ) : (
                        renderStageIcon(s.key)
                      )}
                    </span>
                  </div>

                  <span
                    className={cn(
                      'text-xs leading-snug line-clamp-2 break-words',
                      isActive ? 'font-semibold text-fg' : 'font-medium',
                    )}
                  >
                    {s.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </MetrikSectionCard>

      {/* ─── Autores del Libro ─── */}
      <MetrikSectionCard
        eyebrow="Autoría y Créditos"
        title={`Autores del Libro (${authors.length})`}
        description="Investigadores, compiladores y editores académicos acreditados en la obra."
        actions={
          canEdit ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<UserPlus aria-hidden="true" />}
              onClick={() => setAuthorTarget({ type: 'book', id: bookId })}
            >
              Agregar autor
            </Button>
          ) : null
        }
      >
        {authors.length === 0 ? (
          <EmptyState
            icon={<Users aria-hidden="true" />}
            title="Sin autores asignados"
            description="Busca personas por nombre o cédula en el directorio institucional, o crea un nuevo registro."
            action={
              canEdit ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<UserPlus aria-hidden="true" />}
                  onClick={() => setAuthorTarget({ type: 'book', id: bookId })}
                >
                  Agregar autor
                </Button>
              ) : undefined
            }
          />
        ) : (
          <MetrikDataTable
            columns={authorColumns}
            data={authors}
            stackOnMobile
            hideToolbar={authors.length <= 5}
            searchFn={
              authors.length > 5
                ? (a, q) =>
                    a.full_name.toLowerCase().includes(q) ||
                    (a.cedula || '').toLowerCase().includes(q) ||
                    (a.institution || '').toLowerCase().includes(q) ||
                    (a.role || '').toLowerCase().includes(q)
                : undefined
            }
            searchPlaceholder="Buscar autor por nombre, cédula o institución..."
            searchAriaLabel="Buscar autores del libro"
            pageSize={10}
          />
        )}
      </MetrikSectionCard>

      {/* ─── Capítulos del Libro ─── */}
      <MetrikSectionCard
        eyebrow="Estructura Compilatoria"
        title={`Capítulos (${chapters.length})`}
        description="Estructura de capítulos con paginación, identificadores DOI/ISBN individuales y autoría por capítulo."
        actions={
          canEdit ? (
            <>
              {chapters.length > 1 ? (
                <Button
                  type="button"
                  variant={reorderMode ? 'secondary' : 'outline'}
                  size="sm"
                  leftIcon={<GripVertical aria-hidden="true" />}
                  onClick={() => setReorderMode((prev) => !prev)}
                >
                  {reorderMode
                    ? 'Volver a vista de tabla'
                    : 'Reordenar arrastrando'}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<Plus aria-hidden="true" />}
                onClick={() => setShowAddChapter(true)}
              >
                Agregar capítulo
              </Button>
            </>
          ) : null
        }
      >
        {chapters.length === 0 ? (
          <EmptyState
            icon={<FileText aria-hidden="true" />}
            title="Sin capítulos registrados"
            description="Agrega capítulos individuales para libros compilatorios, obras colectivas o memorias."
            action={
              canEdit ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<Plus aria-hidden="true" />}
                  onClick={() => setShowAddChapter(true)}
                >
                  Agregar capítulo
                </Button>
              ) : undefined
            }
          />
        ) : reorderMode && canEdit ? (
          <div className="space-y-2.5 min-w-0">
            <Alert tone="info">
              <AlertTitle>Modo de reordenamiento activo</AlertTitle>
              <AlertDescription>
                Arrastra cada fila desde el control izquierdo o usa las flechas para cambiar la secuencia oficial de capítulos.
              </AlertDescription>
            </Alert>

            <div className="divide-y divide-border rounded-xl border border-border bg-surface overflow-hidden">
              {chapters.map((ch, idx) => {
                const isDragged = dragIdx === idx;
                const isDropTarget =
                  dragOverIdx === idx && dragIdx !== null && dragIdx !== idx;
                const count = chapterAuthors[ch.id]?.length ?? 0;

                return (
                  <div
                    key={ch.id}
                    draggable
                    onDragStart={() => handleDragStart(idx)}
                    onDragOver={(e) => handleDragOver(e, idx)}
                    onDrop={() => handleDrop(idx)}
                    onDragEnd={handleDragEnd}
                    className={cn(
                      'flex flex-wrap sm:flex-nowrap items-center gap-3 px-3.5 py-3 transition-colors duration-fast hover:bg-surface-muted/60 min-w-0',
                      isDragged && 'opacity-40',
                      isDropTarget && 'border-t-2 border-t-primary bg-primary-soft/25',
                    )}
                  >
                    <span
                      title="Arrastra para reordenar"
                      className="cursor-grab text-fg-subtle hover:text-fg shrink-0"
                    >
                      <GripVertical className="size-4" aria-hidden="true" />
                    </span>

                    <Badge tone="neutral" size="sm" className="shrink-0">
                      <span className="font-mono tabular-nums">
                        Cap. {ch.chapter_number ?? idx + 1}
                      </span>
                    </Badge>

                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-sm text-fg break-words">
                        {ch.title}
                      </div>
                      <div className="text-xs text-fg-muted font-mono tabular-nums flex flex-wrap gap-x-3 gap-y-0.5">
                        {ch.start_page != null && ch.end_page != null ? (
                          <span>
                            pp. {ch.start_page}–{ch.end_page}
                          </span>
                        ) : null}
                        {ch.isbn_digital ? <span>{ch.isbn_digital}</span> : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 ml-auto">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openChapterSheet(ch)}
                      >
                        <span className="tabular-nums">{count} aut.</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Subir capítulo ${ch.title}`}
                        disabled={idx === 0 || reordering}
                        onClick={() => moveChapterByOffset(idx, -1)}
                      >
                        <ArrowUp className="size-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Bajar capítulo ${ch.title}`}
                        disabled={idx === chapters.length - 1 || reordering}
                        onClick={() => moveChapterByOffset(idx, 1)}
                      >
                        <ArrowDown className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <MetrikDataTable
            columns={chapterColumns}
            data={chapters}
            stackOnMobile
            hideToolbar={chapters.length <= 5}
            searchFn={
              chapters.length > 5
                ? (ch, q) =>
                    ch.title.toLowerCase().includes(q) ||
                    (ch.isbn_digital || '').toLowerCase().includes(q) ||
                    (ch.isbn_print || '').toLowerCase().includes(q) ||
                    (ch.doi || '').toLowerCase().includes(q)
                : undefined
            }
            searchPlaceholder="Buscar capítulo por título, ISBN o DOI..."
            searchAriaLabel="Buscar capítulos del libro"
            pageSize={15}
          />
        )}
      </MetrikSectionCard>

      {/* ─── Notas Editoriales ─── */}
      {book.notes ? (
        <MetrikSectionCard
          eyebrow="Observaciones Internas"
          title="Notas Editoriales"
        >
          <p className="text-sm text-fg-muted whitespace-pre-wrap break-words leading-relaxed">
            {book.notes}
          </p>
        </MetrikSectionCard>
      ) : null}

      {/* ─── Libros 2.0: Expediente OMP + SIMEH (ONIX 3.0 / Crossref) + Minciencias + ERP Kardex ─── */}
      <BookOmpWorkspace
        bookId={bookId}
        canEdit={canEdit}
        onBookUpdated={reloadData}
      />

      {/* ─── Sheet Maestro-Detalle de Capítulo y sus Autores ─── */}
      <MetrikResponsiveSheet
        open={Boolean(selectedChapterForSheet)}
        onOpenChange={(open) => {
          if (!open) setSelectedChapterSheetId(null);
        }}
        eyebrow={
          selectedChapterForSheet
            ? `Capítulo ${selectedChapterForSheet.chapter_number ?? ''}`
            : 'Detalle de Capítulo'
        }
        title={selectedChapterForSheet?.title || 'Capítulo'}
        description="Metadatos bibliográficos y gestión de autores vinculados específicamente a este capítulo."
        desktopClassName="sm:max-w-lg metrik-scope"
        footer={
          selectedChapterForSheet ? (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              {canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<Pencil aria-hidden="true" />}
                  onClick={() => {
                    const target = selectedChapterForSheet;
                    setSelectedChapterSheetId(null);
                    setEditChapter(target);
                  }}
                >
                  Editar metadatos
                </Button>
              ) : (
                <div />
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setSelectedChapterSheetId(null)}
              >
                Cerrar
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedChapterForSheet ? (
          <div className="space-y-4 min-w-0">
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-surface-muted/40 p-3.5 text-xs tabular-nums">
              <div className="min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  Paginación
                </div>
                <div className="font-semibold text-fg mt-0.5">
                  {selectedChapterForSheet.start_page != null &&
                  selectedChapterForSheet.end_page != null
                    ? `pp. ${selectedChapterForSheet.start_page}–${selectedChapterForSheet.end_page}`
                    : 'Sin rango'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  Año
                </div>
                <div className="font-mono font-semibold text-fg mt-0.5">
                  {selectedChapterForSheet.year || book.year_published || '—'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  ISBN Digital
                </div>
                <div className="font-mono text-fg mt-0.5 break-all">
                  {selectedChapterForSheet.isbn_digital || '—'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  DOI Crossref
                </div>
                <div className="font-mono text-fg mt-0.5 break-all">
                  {selectedChapterForSheet.doi || '—'}
                </div>
              </div>
            </div>

            {selectedChapterForSheet.notes ? (
              <div className="rounded-lg border border-border bg-surface p-3 text-xs text-fg-muted whitespace-pre-wrap break-words">
                {selectedChapterForSheet.notes}
              </div>
            ) : null}

            <div className="space-y-2.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-semibold text-fg tabular-nums">
                  Autores del capítulo ({selectedSheetAuthors.length})
                </h4>
                {canEdit ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    leftIcon={<UserPlus aria-hidden="true" />}
                    onClick={() =>
                      setAuthorTarget({
                        type: 'chapter',
                        id: selectedChapterForSheet.id,
                      })
                    }
                  >
                    Asignar autor
                  </Button>
                ) : null}
              </div>

              {selectedSheetAuthors.length === 0 ? (
                <EmptyState
                  icon={<Users aria-hidden="true" />}
                  title="Sin autores en este capítulo"
                  description="Selecciona investigadores del libro o busca en el directorio institucional."
                />
              ) : (
                <div className="space-y-2 min-w-0">
                  {selectedSheetAuthors.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5 min-w-0"
                    >
                      <div className="min-w-0">
                        <div className="font-sans text-sm font-semibold text-fg truncate">
                          {a.full_name}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-fg-muted tabular-nums">
                          {a.cedula ? (
                            <span className="font-mono">CC: {a.cedula}</span>
                          ) : null}
                          <Badge tone="neutral" size="sm">
                            {a.role || 'autor'}
                          </Badge>
                        </div>
                      </div>
                      {canEdit ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Desasignar a ${a.full_name} del capítulo`}
                          onClick={() =>
                            setDeleteChapterAuthor({
                              author: a,
                              chapterId: selectedChapterForSheet.id,
                            })
                          }
                        >
                          <Trash2
                            className="size-4 text-danger"
                            aria-hidden="true"
                          />
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* ─── Formularios en Sheet Responsive (Carga Dinámica) ─── */}
      {showEditBook ? (
        <BookForm
          key={`${book.id}-${book.updated_at ?? ''}`}
          isOpen={showEditBook}
          onClose={() => setShowEditBook(false)}
          onSaved={reloadData}
          book={book}
        />
      ) : null}

      {showAddChapter || Boolean(editChapter) ? (
        <ChapterForm
          isOpen={showAddChapter || Boolean(editChapter)}
          onClose={() => {
            setShowAddChapter(false);
            setEditChapter(null);
          }}
          onSaved={reloadData}
          bookId={bookId}
          chapter={editChapter}
        />
      ) : null}

      {authorTarget ? (
        <AuthorAssigner
          isOpen
          onClose={() => setAuthorTarget(null)}
          onSaved={() => {
            const target = authorTarget;
            reloadData();
            if (target.type === 'chapter') {
              setSelectedChapterSheetId(target.id);
              void loadChapterAuthors(target.id, true);
            }
          }}
          targetType={authorTarget.type}
          targetId={authorTarget.id}
          bookId={bookId}
          bookAuthors={
            authors.map((a): BookAuthor => ({
              person_id: a.person_id,
              full_name: a.full_name,
              cedula: a.cedula,
              role: a.role,
              institution: a.institution,
            }))
          }
        />
      ) : null}

      {/* ─── Confirmaciones Oficiales en AlertDialog ─── */}
      <AlertDialog
        open={Boolean(deleteChapter)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteChapter(null);
        }}
      >
        <AlertDialogContent className="metrik-scope">
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar capítulo</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Confirmas eliminar permanentemente el capítulo{' '}
              <strong className="font-semibold text-fg">
                {deleteChapter?.title}
              </strong>
              ? También se eliminarán las vinculaciones de autores de este capítulo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void handleDeleteChapter();
              }}
              className="bg-danger text-white hover:bg-danger/90"
            >
              {deleting ? 'Eliminando...' : 'Eliminar capítulo'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(deleteAuthor)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteAuthor(null);
        }}
      >
        <AlertDialogContent className="metrik-scope">
          <AlertDialogHeader>
            <AlertDialogTitle>Desasignar autor del libro</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Confirmas desasignar a{' '}
              <strong className="font-semibold text-fg">
                {deleteAuthor?.full_name}
              </strong>{' '}
              de los créditos principales de este libro?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void handleDeleteAuthor();
              }}
              className="bg-danger text-white hover:bg-danger/90"
            >
              {deleting ? 'Desasignando...' : 'Desasignar autor'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(deleteChapterAuthor)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteChapterAuthor(null);
        }}
      >
        <AlertDialogContent className="metrik-scope">
          <AlertDialogHeader>
            <AlertDialogTitle>Desasignar autor del capítulo</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Confirmas desasignar a{' '}
              <strong className="font-semibold text-fg">
                {deleteChapterAuthor?.author.full_name}
              </strong>{' '}
              de este capítulo?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void handleDeleteChapterAuthor();
              }}
              className="bg-danger text-white hover:bg-danger/90"
            >
              {deleting ? 'Desasignando...' : 'Desasignar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MetrikPageShell>
  );
}
