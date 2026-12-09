'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Download,
  UserPlus,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Tag,
  Plus,
  BookOpen,
  FileWarning,
  Users,
  Inbox,
  Building2,
  Database,
  SlidersHorizontal,
} from 'lucide-react';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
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
  Checkbox,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  type MetrikChipFilterItem,
  MetrikErrorState,
  MetrikKpiStrip,
  type MetrikKpiItem,
  MetrikLoadingState,
  MetrikPageHeader,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  MetrikSegmentedBar,
  type MetrikSegmentItem,
  Separator,
  Tabs,
  TabsContent,
  TabsTrigger,
  toast,
  type MetrikBadgeTone,
} from '@/components/ui/metrik-patterns';

interface AuditItem {
  bookId: string;
  title: string;
  year: number | null;
  isbnDigital: string | null;
  isbnPrint: string | null;
  numChapters: number;
  status: 'exact' | 'zero_in_db' | 'missing_in_db' | 'extra_in_db' | 'mixed_diff' | 'role_diff';
  camCollaborators: Array<{
    fullName: string;
    camRole: string;
    mappedRole: string;
    state: 'matched' | 'in_chapter_only' | 'missing';
  }>;
  dbAuthors: Array<{
    linkId: string;
    personId: string;
    fullName: string;
    cedula: string | null;
    role: string;
    state: 'matched' | 'dual_role_valid' | 'role_diff' | 'extra' | 'duplicate_in_db';
    expectedRole?: string;
  }>;
  chapterAuthorsCount: number;
  missingCompletelyCount: number;
  inChaptersOnlyCount: number;
  extraInDbCount: number;
  duplicateSameRoleCount?: number;
  roleDiffCount: number;
}

interface AuditCounts {
  totalCrossedBooks: number;
  exact: number;
  zeroInDb: number;
  missingInDb: number;
  extraInDb: number;
  mixedDiff: number;
  [key: string]: number;
}

interface PendingWork {
  workKey: string;
  title: string;
  subtitle: string | null;
  year: number;
  requestDate: string | null;
  appearDate: string | null;
  isbnDigital: string | null;
  isbnPrint: string | null;
  pageCount: number | null;
  sizeDimensions: string | null;
  productType: string | null;
  materiaDewey: string | null;
  audience: string | null;
  coeditor: string | null;
  isScientificCultural: boolean;
  likelyCartilla: boolean;
  cartillaReasons: string[];
  collaborators: Array<{ fullName: string; mappedRole: string }>;
}

type StatusFilter =
  | 'all_diffs'
  | 'missing'
  | 'zero_in_db'
  | 'extra'
  | 'role_diff'
  | 'exact'
  | 'all';

type EraFilter = 'recent' | 'historical' | 'all';
type KindFilter = 'all' | 'books_only' | 'cartillas_only';

const STATUS_META: Record<
  AuditItem['status'],
  { label: string; shortLabel: string; tone: MetrikBadgeTone }
> = {
  exact: {
    label: 'Coincide 100%',
    shortLabel: 'Exacto 100%',
    tone: 'success',
  },
  zero_in_db: {
    label: 'Sin autores en SIGED (0)',
    shortLabel: '0 autores en DB',
    tone: 'danger',
  },
  missing_in_db: {
    label: 'Autor/Editor de menos en SIGED',
    shortLabel: 'Falta en DB',
    tone: 'warning',
  },
  extra_in_db: {
    label: 'Autor de más / Duplicado en SIGED',
    shortLabel: 'Sobra / Duplicado',
    tone: 'accent',
  },
  mixed_diff: {
    label: 'Diferencia cruzada (faltan y sobran)',
    shortLabel: 'Diferencia cruzada',
    tone: 'danger',
  },
  role_diff: {
    label: 'Rol distinto (Autor vs Editor/Compilador)',
    shortLabel: 'Rol distinto',
    tone: 'info',
  },
};

const FILTER_LABELS: Record<StatusFilter, string> = {
  all_diffs: 'Con diferencias',
  zero_in_db: 'Sin autores en DB',
  missing: 'Faltan en DB',
  extra: 'Sobran / Duplicados',
  role_diff: 'Rol distinto',
  exact: 'Exactos',
  all: 'Todos los libros cruzados',
};

export interface CamlibroCollaboratorsAuditProps {
  canEdit: boolean;
  onChanged?: () => void;
}

export default function CamlibroCollaboratorsAudit({
  canEdit,
  onChanged,
}: CamlibroCollaboratorsAuditProps) {
  const [subView, setSubView] = useState<'collaborators' | 'pending_works'>('collaborators');
  const [audit, setAudit] = useState<{
    counts: AuditCounts;
    items: AuditItem[];
    camlibroUpdatedAt: string | null;
  } | null>(null);
  const [pendingData, setPendingData] = useState<{
    totalPending: number;
    recent2020PlusCount: number;
    works: PendingWork[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Collaborators view state
  const [filter, setFilter] = useState<StatusFilter>('all_diffs');
  const [activeAuditBookId, setActiveAuditBookId] = useState<string | null>(null);
  const [unlinkTarget, setUnlinkTarget] = useState<{
    bookId: string;
    linkId: string;
    personLabel: string;
  } | null>(null);

  // Pending works (on-demand import) view state
  const [eraFilter, setEraFilter] = useState<EraFilter>('recent');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    tone: 'success' | 'warning' | 'danger';
    message: string;
  } | null>(null);

  const loadAll = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [auditRes, pendingRes] = await Promise.all([
        fetch('/api/live-sync?action=camlibro-collaborators-audit', { cache: 'no-store' }),
        fetch('/api/live-sync?action=camlibro-pending-works', { cache: 'no-store' }),
      ]);
      if (!auditRes.ok) {
        setError('No se pudo cargar la auditoría de la Cámara Colombiana del Libro.');
        return;
      }
      setAudit(await auditRes.json());
      if (pendingRes.ok) {
        setPendingData(await pendingRes.json());
      }
    } catch {
      setError('Error de red al consultar datos oficiales de la Cámara Colombiana del Libro.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadAll(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadAll]);

  const handleReconcile = useCallback(
    async (
      bookId: string,
      mode: 'add_missing' | 'sync_roles' | 'remove_link',
      linkId?: string,
    ) => {
      try {
        const key = `${bookId}_${mode}_${linkId || ''}`;
        setBusyKey(key);
        setBanner(null);
        const res = await fetch('/api/live-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reconcile-camlibro-book', bookId, mode, linkId }),
        });
        const data = await res.json();
        if (res.ok) {
          const msg =
            mode === 'add_missing'
              ? `Se agregaron ${data.addedCount} autor(es)/editor(es) faltantes según la Cámara Colombiana del Libro.`
              : mode === 'sync_roles'
                ? `Se actualizaron ${data.updatedRoles} rol(es) editoriales (Compilador / Editor / Autor) según la Cámara del Libro.`
                : 'Autor sobrante o duplicado desvinculado del libro.';
          setBanner({ tone: 'success', message: msg });
          toast.success(msg);
          await loadAll(true);
          onChanged?.();
        } else {
          const errMsg = `Error al conciliar: ${data.error || 'Intente nuevamente'}`;
          setBanner({ tone: 'warning', message: errMsg });
          toast.error(errMsg);
        }
      } catch {
        const errMsg = 'Error de red ejecutando la conciliación.';
        setBanner({ tone: 'danger', message: errMsg });
        toast.error(errMsg);
      } finally {
        setBusyKey(null);
      }
    },
    [loadAll, onChanged],
  );

  const handleBulkAddAllMissing = async () => {
    try {
      setBusyKey('bulk_add_all');
      setBanner(null);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reconcile-all-missing-camlibro' }),
      });
      const data = await res.json();
      if (res.ok) {
        const msg = `Conciliación masiva completada: ${data.authorLinksInserted} vínculos de autor/editor agregados en ${data.booksUpdated} libros (${data.newPeopleCreated} nuevas fichas creadas en Directorio).`;
        setBanner({ tone: 'success', message: msg });
        toast.success(msg);
        await loadAll(true);
        onChanged?.();
      } else {
        const errMsg = `Error en conciliación masiva: ${data.error || 'Intente nuevamente'}`;
        setBanner({ tone: 'warning', message: errMsg });
        toast.error(errMsg);
      }
    } catch {
      const errMsg = 'Error de red ejecutando la conciliación masiva.';
      setBanner({ tone: 'danger', message: errMsg });
      toast.error(errMsg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleImportWorks = useCallback(
    async (keysToImport: string[]) => {
      if (keysToImport.length === 0) return;
      try {
        setBusyKey('import_works');
        setBanner(null);
        const res = await fetch('/api/live-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'import-selected-camlibro-works',
            workKeys: keysToImport,
          }),
        });
        const data = await res.json();
        if (res.ok) {
          const msg = `Se incluyeron ${data.importedBooks} obra(s) seleccionada(s) en SIGED junto con ${data.linkedCollaborators} vínculo(s) de autores/compiladores.`;
          setBanner({ tone: 'success', message: msg });
          toast.success(msg);
          setSelectedKeys((prev) => {
            const next = new Set(prev);
            for (const k of keysToImport) {
              next.delete(k);
            }
            return next;
          });
          await loadAll(true);
          onChanged?.();
        } else {
          const errMsg = `Error al incluir obras seleccionadas: ${data.error || 'Intente nuevamente'}`;
          setBanner({ tone: 'warning', message: errMsg });
          toast.error(errMsg);
        }
      } catch {
        const errMsg = 'Error de red al incluir las obras seleccionadas.';
        setBanner({ tone: 'danger', message: errMsg });
        toast.error(errMsg);
      } finally {
        setBusyKey(null);
      }
    },
    [loadAll, onChanged],
  );

  const toggleSelectWork = useCallback((key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  // Single-pass audit aggregation + filtered items
  const { roleDiffBooksCount, filteredItems } = useMemo(() => {
    const items = audit?.items ?? [];
    let roleDiffTotal = 0;
    const matched: AuditItem[] = [];

    for (const item of items) {
      if (item.roleDiffCount > 0) {
        roleDiffTotal += 1;
      }

      if (filter === 'all_diffs' && item.status === 'exact') continue;
      if (filter === 'missing' && item.status !== 'missing_in_db' && item.status !== 'mixed_diff') continue;
      if (filter === 'zero_in_db' && item.status !== 'zero_in_db') continue;
      if (filter === 'extra' && item.status !== 'extra_in_db' && item.status !== 'mixed_diff') continue;
      if (filter === 'role_diff' && item.roleDiffCount === 0) continue;
      if (filter === 'exact' && item.status !== 'exact') continue;

      matched.push(item);
    }

    return { roleDiffBooksCount: roleDiffTotal, filteredItems: matched };
  }, [audit, filter]);

  const { filteredPendingWorks, kindCounts } = useMemo(() => {
    const works = pendingData?.works ?? [];
    let booksCount = 0;
    let cartillasCount = 0;
    const filtered: PendingWork[] = [];

    for (const w of works) {
      if (eraFilter === 'recent' && w.year < 2020) continue;
      if (eraFilter === 'historical' && w.year >= 2020) continue;

      if (w.likelyCartilla) cartillasCount += 1;
      else booksCount += 1;

      if (kindFilter === 'books_only' && w.likelyCartilla) continue;
      if (kindFilter === 'cartillas_only' && !w.likelyCartilla) continue;

      filtered.push(w);
    }

    return {
      filteredPendingWorks: filtered,
      kindCounts: {
        all: booksCount + cartillasCount,
        books: booksCount,
        cartillas: cartillasCount,
      },
    };
  }, [pendingData, eraFilter, kindFilter]);

  const activeAuditItem = useMemo(() => {
    if (!activeAuditBookId || !audit?.items) return null;
    return audit.items.find((it) => it.bookId === activeAuditBookId) ?? null;
  }, [activeAuditBookId, audit]);

  const exportAuditExcel = async () => {
    if (!audit?.items) return;
    setExportingExcel(true);
    try {
      const XLSX = await import('xlsx');
      const rows = audit.items.map((it, idx) => ({
        'N°': idx + 1,
        'Estado Auditoría': STATUS_META[it.status].label,
        'Año': it.year || '',
        'Título del Libro': it.title,
        'ISBN Digital': it.isbnDigital || '',
        'ISBN Impreso': it.isbnPrint || '',
        'Total Cámara del Libro': it.camCollaborators.length,
        'Total SIGED (Libro)': it.dbAuthors.length,
        'Autores en Capítulos': it.chapterAuthorsCount,
        'Faltan en SIGED (Autor de menos)': it.camCollaborators
          .filter((col) => col.state === 'missing')
          .map((col) => `${col.fullName} (${col.mappedRole})`)
          .join('; '),
        'Están solo en Capítulos (Obra compilada)': it.camCollaborators
          .filter((col) => col.state === 'in_chapter_only')
          .map((col) => `${col.fullName} (${col.mappedRole})`)
          .join('; '),
        'Sobran o Duplicados en SIGED (Autor de más)': it.dbAuthors
          .filter((d) => d.state === 'extra' || d.state === 'duplicate_in_db')
          .map((d) => `${d.fullName} (${d.role}${d.state === 'duplicate_in_db' ? ' - DUPLICADO' : ''})`)
          .join('; '),
        'Diferencias de Rol Editorial': it.dbAuthors
          .filter((d) => d.state === 'role_diff')
          .map((d) => `${d.fullName}: SIGED="${d.role}" vs Cámara="${d.expectedRole}"`)
          .join('; '),
        'Lista Completa Cámara del Libro': it.camCollaborators
          .map((col) => `${col.fullName} (${col.camRole})`)
          .join('; '),
        'Lista Completa SIGED': it.dbAuthors
          .map((d) => `${d.fullName} (${d.role})`)
          .join('; '),
      }));

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Auditoría Autores ISBN');
      await downloadStyledInstitutionalWorkbook(
        wb,
        `Auditoria_Autores_CamaraLibro_vs_SIGED_${new Date().toISOString().slice(0, 10)}.xlsx`,
        {
          reportTitle: 'Auditoría Oficial ISBN — Cámara Colombiana del Libro vs. SIGED',
          subtitle: audit.camlibroUpdatedAt
            ? `Corte oficial Cámara del Libro: ${String(audit.camlibroUpdatedAt).slice(0, 10)}`
            : `${audit.items.length} obras cruzadas`,
          includeBanner: true,
        },
      );
      toast.success('Reporte Excel de auditoría ISBN descargado.');
    } finally {
      setExportingExcel(false);
    }
  };

  const searchCollaboratorRow = useCallback((item: AuditItem, q: string) => {
    if (item.title.toLowerCase().includes(q)) return true;
    if ((item.isbnDigital || '').toLowerCase().includes(q)) return true;
    if ((item.isbnPrint || '').toLowerCase().includes(q)) return true;
    if (item.camCollaborators.some((c) => c.fullName.toLowerCase().includes(q))) return true;
    if (item.dbAuthors.some((d) => d.fullName.toLowerCase().includes(q))) return true;
    return false;
  }, []);

  const searchPendingRow = useCallback((w: PendingWork, q: string) => {
    if (w.title.toLowerCase().includes(q)) return true;
    if ((w.subtitle || '').toLowerCase().includes(q)) return true;
    if ((w.isbnDigital || '').toLowerCase().includes(q)) return true;
    if ((w.isbnPrint || '').toLowerCase().includes(q)) return true;
    if (w.collaborators.some((c) => c.fullName.toLowerCase().includes(q))) return true;
    return false;
  }, []);

  const collaboratorColumns = useMemo<ColumnDef<AuditItem>[]>(
    () => [
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (row) => row.year ?? 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-fg-muted">
            {row.original.year ?? '—'}
          </span>
        ),
      },
      {
        id: 'obra',
        header: 'Obra e ISBN',
        accessorFn: (row) => row.title,
        cell: ({ row }) => {
          const item = row.original;
          const st = STATUS_META[item.status];
          return (
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={st.tone} size="sm" dot>
                  {st.shortLabel}
                </Badge>
                {item.numChapters > 0 ? (
                  <Badge tone="info" size="sm">
                    {item.numChapters} cap. · {item.chapterAuthorsCount} aut.
                  </Badge>
                ) : null}
              </div>
              <div className="font-semibold text-sm text-fg break-words">{item.title}</div>
              <div className="font-mono text-[11px] text-fg-muted break-all">
                {item.isbnDigital ? `Digital: ${item.isbnDigital}` : ''}
                {item.isbnDigital && item.isbnPrint ? ' · ' : ''}
                {item.isbnPrint ? `Impreso: ${item.isbnPrint}` : ''}
                {!item.isbnDigital && !item.isbnPrint ? 'Sin ISBN registrado' : ''}
              </div>
            </div>
          );
        },
      },
      {
        id: 'camlibro',
        header: 'Cámara del Libro',
        accessorFn: (row) => row.camCollaborators.length,
        cell: ({ row }) => {
          const item = row.original;
          const preview = item.camCollaborators.slice(0, 3);
          const remaining = item.camCollaborators.length - preview.length;
          return (
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-mono font-semibold tabular-nums text-fg">
                  {item.camCollaborators.length} reg.
                </span>
                {item.missingCompletelyCount > 0 ? (
                  <Badge tone="danger" size="sm">
                    {item.missingCompletelyCount} falta(n)
                  </Badge>
                ) : null}
                {item.inChaptersOnlyCount > 0 ? (
                  <Badge tone="info" size="sm">
                    {item.inChaptersOnlyCount} en cap.
                  </Badge>
                ) : null}
              </div>
              <div className="text-xs text-fg-muted line-clamp-2">
                {preview.map((c) => `${c.fullName} (${c.mappedRole})`).join(', ')}
                {remaining > 0 ? ` +${remaining}` : ''}
              </div>
            </div>
          );
        },
      },
      {
        id: 'pubmanager',
        header: 'SIGED (Libro)',
        accessorFn: (row) => row.dbAuthors.length,
        cell: ({ row }) => {
          const item = row.original;
          const extraCount = item.dbAuthors.filter(
            (d) => d.state === 'extra' || d.state === 'duplicate_in_db',
          ).length;
          const preview = item.dbAuthors.slice(0, 3);
          const remaining = item.dbAuthors.length - preview.length;
          return (
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-mono font-semibold tabular-nums text-fg">
                  {item.dbAuthors.length} vinc.
                </span>
                {extraCount > 0 ? (
                  <Badge tone="warning" size="sm">
                    {extraCount} de más/dup.
                  </Badge>
                ) : null}
                {item.roleDiffCount > 0 ? (
                  <Badge tone="info" size="sm">
                    {item.roleDiffCount} rol distinto
                  </Badge>
                ) : null}
              </div>
              {item.dbAuthors.length === 0 ? (
                <div className="text-xs text-danger font-medium">Sin autores vinculados</div>
              ) : (
                <div className="text-xs text-fg-muted line-clamp-2">
                  {preview.map((d) => `${d.fullName} (${d.role})`).join(', ')}
                  {remaining > 0 ? ` +${remaining}` : ''}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Conciliación',
        cell: ({ row }) => {
          const item = row.original;
          const addBusy = busyKey === `${item.bookId}_add_missing_`;
          const syncBusy = busyKey === `${item.bookId}_sync_roles_`;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              {canEdit && item.missingCompletelyCount > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={addBusy}
                  disabled={busyKey !== null}
                  leftIcon={<UserPlus aria-hidden="true" />}
                  onClick={() => void handleReconcile(item.bookId, 'add_missing')}
                >
                  +{item.missingCompletelyCount} faltante(s)
                </Button>
              ) : null}
              {canEdit && item.roleDiffCount > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={syncBusy}
                  disabled={busyKey !== null}
                  leftIcon={<Tag aria-hidden="true" />}
                  onClick={() => void handleReconcile(item.bookId, 'sync_roles')}
                >
                  Igualar {item.roleDiffCount} rol(es)
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                leftIcon={<SlidersHorizontal aria-hidden="true" />}
                onClick={() => setActiveAuditBookId(item.bookId)}
              >
                Detalle
              </Button>
              <Button
                asChild
                size="sm"
                variant="ghost"
                rightIcon={<ExternalLink aria-hidden="true" />}
              >
                <Link href={`/books/${item.bookId}`}>Ficha</Link>
              </Button>
            </div>
          );
        },
      },
    ],
    [busyKey, canEdit, handleReconcile],
  );

  const pendingColumns = useMemo<ColumnDef<PendingWork>[]>(() => {
    const cols: ColumnDef<PendingWork>[] = [];

    if (canEdit) {
      cols.push({
        id: 'seleccion',
        header: 'Selección',
        cell: ({ row }) => {
          const w = row.original;
          const isSelected = selectedKeys.has(w.workKey);
          return (
            <Checkbox
              checked={isSelected}
              onCheckedChange={() => toggleSelectWork(w.workKey)}
              aria-label={`Seleccionar obra ${w.title}`}
            />
          );
        },
      });
    }

    cols.push(
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (row) => row.year || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-fg-muted">
            {row.original.year || 'S/F'}
          </span>
        ),
      },
      {
        id: 'perfil',
        header: 'Perfil Editorial',
        accessorFn: (row) => (row.likelyCartilla ? 1 : 0),
        cell: ({ row }) => {
          const w = row.original;
          return (
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {w.likelyCartilla ? (
                  <Badge tone="warning" size="sm">
                    <FileWarning className="size-3 mr-1" aria-hidden="true" />
                    Posible Cartilla / Guía
                  </Badge>
                ) : (
                  <Badge tone="success" size="sm">
                    <BookOpen className="size-3 mr-1" aria-hidden="true" />
                    Libro{w.pageCount ? ` (${w.pageCount} págs.)` : ' (Digital)'}
                  </Badge>
                )}
                {w.pageCount && w.likelyCartilla ? (
                  <Badge tone="neutral" size="sm" className="tabular-nums">
                    {w.pageCount} págs.
                  </Badge>
                ) : null}
                {w.coeditor ? (
                  <Badge tone="info" size="sm">
                    Coedición: {w.coeditor}
                  </Badge>
                ) : null}
              </div>
              {w.likelyCartilla && w.cartillaReasons.length > 0 ? (
                <div className="text-[11px] text-fg-muted">
                  {w.cartillaReasons.join(' · ')}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'obra',
        header: 'Obra e ISBN',
        accessorFn: (row) => row.title,
        cell: ({ row }) => {
          const w = row.original;
          return (
            <div className="min-w-0 space-y-1">
              <div className="font-semibold text-sm text-fg break-words">{w.title}</div>
              {w.subtitle ? (
                <div className="text-xs italic text-fg-muted break-words">{w.subtitle}</div>
              ) : null}
              <div className="font-mono text-[11px] text-fg-muted break-all">
                {w.isbnDigital ? `ISBN Digital: ${w.isbnDigital}` : ''}
                {w.isbnDigital && w.isbnPrint ? ' · ' : ''}
                {w.isbnPrint ? `ISBN Impreso: ${w.isbnPrint}` : ''}
                {w.requestDate ? ` · Solicitud: ${w.requestDate}` : ''}
              </div>
            </div>
          );
        },
      },
      {
        id: 'colaboradores',
        header: 'Colaboradores',
        accessorFn: (row) => row.collaborators.length,
        cell: ({ row }) => {
          const w = row.original;
          if (w.collaborators.length === 0) {
            return <span className="text-xs text-fg-subtle">Sin colaboradores listados</span>;
          }
          const preview = w.collaborators.slice(0, 4);
          const extra = w.collaborators.length - preview.length;
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="font-mono text-xs font-semibold tabular-nums text-fg">
                {w.collaborators.length} registrado(s)
              </div>
              <div className="text-xs text-fg-muted line-clamp-2">
                {preview.map((col) => `${col.fullName} (${col.mappedRole})`).join(', ')}
                {extra > 0 ? ` y ${extra} más` : ''}
              </div>
            </div>
          );
        },
      },
    );

    if (canEdit) {
      cols.push({
        id: 'accion',
        header: 'Incorporación',
        cell: ({ row }) => {
          const w = row.original;
          return (
            <div data-stack-full="true" className="w-full flex justify-end">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busyKey !== null}
                leftIcon={<Plus aria-hidden="true" />}
                onClick={() => void handleImportWorks([w.workKey])}
              >
                Incluir en SIGED
              </Button>
            </div>
          );
        },
      });
    }

    return cols;
  }, [busyKey, canEdit, handleImportWorks, selectedKeys, toggleSelectWork]);

  if (loading) {
    return (
      <div className="metrik-scope w-full max-w-full min-w-0">
        <MetrikLoadingState kpiCount={4} rows={6} />
      </div>
    );
  }

  if (error || !audit) {
    return (
      <div className="metrik-scope w-full max-w-full min-w-0">
        <MetrikErrorState
          title="No fue posible cargar la auditoría de la Cámara Colombiana del Libro"
          message={error || 'No se recibieron datos del motor de sincronización ISBN.'}
          onRetry={() => void loadAll(true)}
        />
      </div>
    );
  }

  const c = audit.counts;
  const totalDiffs = c.totalCrossedBooks - c.exact;
  const totalMissingBooks = c.missingInDb + c.mixedDiff + c.zeroInDb;
  const totalExtraBooks = c.extraInDb + c.mixedDiff;
  const exactPct =
    c.totalCrossedBooks > 0 ? Math.round((c.exact / c.totalCrossedBooks) * 100) : 0;

  const collaboratorKpis: MetrikKpiItem[] = [
    {
      id: 'crossed',
      label: 'Libros Cruzados (ISBN)',
      value: c.totalCrossedBooks.toLocaleString('es-CO'),
      hint: `${c.exact.toLocaleString('es-CO')} coinciden al 100%`,
      badge: { text: `${exactPct}% exactos`, tone: exactPct >= 80 ? 'success' : 'info' },
      icon: <BookOpen />,
      active: filter === 'all',
      onClick: () => setFilter(filter === 'all' ? 'all_diffs' : 'all'),
    },
    {
      id: 'missing',
      label: 'Autor / Editor de menos',
      value: totalMissingBooks.toLocaleString('es-CO'),
      hint: `${c.zeroInDb.toLocaleString('es-CO')} libros tienen 0 autores en DB`,
      badge:
        totalMissingBooks > 0
          ? { text: 'Por agregar', tone: 'warning' }
          : { text: 'Al día', tone: 'success' },
      icon: <UserPlus />,
      active: filter === 'missing' || filter === 'zero_in_db',
      onClick: () => setFilter(filter === 'missing' ? 'all_diffs' : 'missing'),
    },
    {
      id: 'extra',
      label: 'Autor de más / Duplicado',
      value: totalExtraBooks.toLocaleString('es-CO'),
      hint: 'En SIGED pero no en Cámara',
      badge:
        totalExtraBooks > 0
          ? { text: 'Por depurar', tone: 'danger' }
          : { text: 'Sin excesos', tone: 'success' },
      icon: <AlertTriangle />,
      active: filter === 'extra',
      onClick: () => setFilter(filter === 'extra' ? 'all_diffs' : 'extra'),
    },
    {
      id: 'role_diff',
      label: 'Diferencia de Rol',
      value: roleDiffBooksCount.toLocaleString('es-CO'),
      hint: 'Autor vs. Compilador / Editor',
      badge:
        roleDiffBooksCount > 0
          ? { text: 'Roles', tone: 'info' }
          : { text: 'Alineados', tone: 'success' },
      icon: <Tag />,
      active: filter === 'role_diff',
      onClick: () => setFilter(filter === 'role_diff' ? 'all_diffs' : 'role_diff'),
    },
  ];

  const auditSegments: MetrikSegmentItem[] = [
    {
      id: 'exact',
      label: 'Coincidencia exacta',
      value: c.exact,
      tone: 'success',
      detail: `${c.exact} (${exactPct}%)`,
    },
    {
      id: 'missing_zero',
      label: 'Faltantes / 0 en DB',
      value: c.missingInDb + c.zeroInDb,
      tone: 'warning',
      detail: `${c.missingInDb + c.zeroInDb}`,
    },
    {
      id: 'extra_mixed',
      label: 'Sobran / Mixtos',
      value: c.extraInDb + c.mixedDiff,
      tone: 'danger',
      detail: `${c.extraInDb + c.mixedDiff}`,
    },
    {
      id: 'roles',
      label: 'Rol distinto',
      value: Math.max(
        0,
        c.totalCrossedBooks -
          c.exact -
          (c.missingInDb + c.zeroInDb) -
          (c.extraInDb + c.mixedDiff),
      ),
      tone: 'info',
    },
  ];

  const statusChips: MetrikChipFilterItem<StatusFilter>[] = [
    { value: 'all_diffs', label: 'Con diferencias', count: totalDiffs },
    { value: 'zero_in_db', label: 'Sin autores en DB', count: c.zeroInDb },
    { value: 'missing', label: 'Faltan en DB', count: c.missingInDb + c.mixedDiff },
    { value: 'extra', label: 'Sobran / Duplicados', count: totalExtraBooks },
    { value: 'role_diff', label: 'Rol distinto', count: roleDiffBooksCount },
    { value: 'exact', label: 'Exactos', count: c.exact },
    { value: 'all', label: 'Todos', count: c.totalCrossedBooks },
  ];

  const historicalPendingCount = Math.max(
    0,
    (pendingData?.totalPending ?? 0) - (pendingData?.recent2020PlusCount ?? 0),
  );

  const eraChips: MetrikChipFilterItem<EraFilter>[] = [
    { value: 'recent', label: '2020 – 2026', count: pendingData?.recent2020PlusCount ?? 0 },
    { value: 'historical', label: 'Históricos 2001 – 2019', count: historicalPendingCount },
    { value: 'all', label: 'Todos los años', count: pendingData?.totalPending ?? 0 },
  ];

  const kindChips: MetrikChipFilterItem<KindFilter>[] = [
    { value: 'all', label: 'Todos los formatos', count: kindCounts.all },
    { value: 'books_only', label: 'Solo perfil Libro', count: kindCounts.books },
    { value: 'cartillas_only', label: 'Posibles Cartillas / Ondas', count: kindCounts.cartillas },
  ];

  const allVisiblePendingSelected =
    filteredPendingWorks.length > 0 &&
    filteredPendingWorks.every((w) => selectedKeys.has(w.workKey));

  const toggleSelectAllVisiblePending = () => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allVisiblePendingSelected) {
        for (const w of filteredPendingWorks) next.delete(w.workKey);
      } else {
        for (const w of filteredPendingWorks) next.add(w.workKey);
      }
      return next;
    });
  };

  return (
    <div className="metrik-scope w-full max-w-full min-w-0 space-y-4 sm:space-y-5">
      <MetrikPageHeader
        eyebrow="Auditoría Oficial ISBN · Cámara Colombiana del Libro"
        badgeText={
          audit.camlibroUpdatedAt
            ? `Corte ${String(audit.camlibroUpdatedAt).slice(0, 10)}`
            : `${c.totalCrossedBooks} obras cruzadas`
        }
        badgeTone={totalDiffs === 0 ? 'success' : 'warning'}
        title="Conciliación de Autores, Roles Editoriales e ISBNs Pendientes"
        description="Contrasta el registro oficial de camlibro.com.co frente al catálogo de SIGED para alinear coautorías, roles editoriales e incorporar obras faltantes bajo criterio curatorial."
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={refreshing}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void loadAll(true)}
            >
              Recalcular cruce
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={exportingExcel}
              leftIcon={<Download aria-hidden="true" />}
              onClick={() => void exportAuditExcel()}
            >
              Exportar Auditoría (.xlsx)
            </Button>
            {canEdit && totalMissingBooks > 0 ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={busyKey === 'bulk_add_all'}
                disabled={busyKey !== null}
                leftIcon={<UserPlus aria-hidden="true" />}
                onClick={() => void handleBulkAddAllMissing()}
              >
                Agregar faltantes ({totalMissingBooks})
              </Button>
            ) : null}
          </>
        }
      />

      {banner ? (
        <Alert tone={banner.tone}>
          <AlertTitle>Resultado de conciliación</AlertTitle>
          <AlertDescription>{banner.message}</AlertDescription>
        </Alert>
      ) : null}

      <Tabs
        value={subView}
        onValueChange={(v) => setSubView(v as 'collaborators' | 'pending_works')}
        className="w-full min-w-0"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="collaborators" className="gap-1.5">
            <Users className="size-4" aria-hidden="true" />
            <span>Cruce de Autores / Editores</span>
            <span className="font-mono text-xs tabular-nums text-fg-subtle">
              ({c.totalCrossedBooks})
            </span>
          </TabsTrigger>
          <TabsTrigger value="pending_works" className="gap-1.5">
            <Inbox className="size-4" aria-hidden="true" />
            <span>ISBNs en Cámara no incluidos</span>
            <span className="font-mono text-xs tabular-nums text-fg-subtle">
              ({pendingData?.recent2020PlusCount ?? 0} de 2020–2026)
            </span>
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {/* ===================== VISTA 1: CRUCE DE AUTORES / EDITORES ===================== */}
        <TabsContent value="collaborators" className="mt-4 space-y-4 min-w-0">
          <MetrikKpiStrip columns={4} items={collaboratorKpis} />

          <Card className="w-full max-w-full min-w-0 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Alineación Editorial Cámara del Libro vs. SIGED
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-fg">
                  {c.exact.toLocaleString('es-CO')} / {c.totalCrossedBooks.toLocaleString('es-CO')}{' '}
                  exactos ({exactPct}%)
                </span>
              </div>
              <MetrikSegmentedBar
                segments={auditSegments}
                ariaLabel="Distribución de estados de auditoría ISBN"
              />
            </div>

            <Separator />

            <MetrikChipFilterBar
              items={statusChips}
              value={filter}
              onChange={setFilter}
              ariaLabel="Filtrar libros por estado de conciliación"
            />
          </Card>

          <MetrikActiveFilterBar
            visible={filter !== 'all_diffs'}
            summary={
              <span>
                Filtro activo: <strong>{FILTER_LABELS[filter]}</strong> ({filteredItems.length}{' '}
                obras)
              </span>
            }
            onReset={() => setFilter('all_diffs')}
            resetLabel="Volver a diferencias"
          />

          <MetrikSectionCard
            eyebrow="Matriz de Conciliación"
            title={`Libros Auditados (${filteredItems.length.toLocaleString('es-CO')})`}
            description="Usa los botones rápidos para agregar coautores faltantes o igualar roles editoriales, o abre Detalle para auditar colaborador por colaborador."
          >
            <MetrikDataTable
              columns={collaboratorColumns}
              data={filteredItems}
              resetKey={filter}
              pageSize={20}
              stackOnMobile
              searchFn={searchCollaboratorRow}
              searchPlaceholder="Buscar por título, ISBN o nombre de autor/editor..."
              searchAriaLabel="Buscar libros en auditoría Cámara del Libro"
              emptyTitle="Sin libros en este estado de auditoría"
              emptyDescription="No existen diferencias para el filtro seleccionado o puedes restablecer los filtros."
              onClearFilters={filter !== 'all_diffs' ? () => setFilter('all_diffs') : undefined}
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* ===================== VISTA 2: BANDEJA BAJO DEMANDA DE ISBNs NO INCLUIDOS ===================== */}
        <TabsContent value="pending_works" className="mt-4 space-y-4 min-w-0">
          <Alert tone="info">
            <AlertTitle>Importación manual bajo criterio curatorial</AlertTitle>
            <AlertDescription>
              Aquí aparecen las obras registradas en el archivo oficial de la Cámara Colombiana del
              Libro que aún no están en el catálogo de SIGED. Se identifican preventivamente
              las que perfilan como <strong>Cartillas, Folletos o Guías Ondas</strong> (menos de 49
              páginas, formato folleto/cuaderno o público escolar) para incorporar únicamente libros
              académicos y científicos pertinentes.
            </AlertDescription>
          </Alert>

          <Card className="w-full max-w-full min-w-0 rounded-xl p-4 sm:p-5 space-y-3">
            <MetrikChipFilterBar
              items={eraChips}
              value={eraFilter}
              onChange={setEraFilter}
              ariaLabel="Filtrar obras pendientes por periodo"
            />
            <Separator />
            <MetrikChipFilterBar
              items={kindChips}
              value={kindFilter}
              onChange={setKindFilter}
              ariaLabel="Filtrar obras pendientes por formato editorial"
            />
          </Card>

          <MetrikActiveFilterBar
            visible={eraFilter !== 'recent' || kindFilter !== 'all'}
            summary={
              <span>
                Mostrando <strong>{filteredPendingWorks.length.toLocaleString('es-CO')}</strong>{' '}
                obras pendientes según el periodo y perfil seleccionados.
              </span>
            }
            onReset={() => {
              setEraFilter('recent');
              setKindFilter('all');
            }}
          />

          <MetrikSectionCard
            eyebrow="Bandeja Curatorial ISBN"
            title={`Obras Pendientes de Incorporación (${filteredPendingWorks.length.toLocaleString('es-CO')})`}
            description="Selecciona una o varias obras para crearlas en el catálogo junto con sus vínculos de autoría y compilación."
          >
            <MetrikDataTable
              columns={pendingColumns}
              data={filteredPendingWorks}
              resetKey={`${eraFilter}::${kindFilter}`}
              pageSize={20}
              stackOnMobile
              searchFn={searchPendingRow}
              searchPlaceholder="Buscar por ISBN, título, subtítulo o autor..."
              searchAriaLabel="Buscar ISBNs pendientes de incorporar"
              emptyTitle="No hay obras pendientes para este filtro"
              emptyDescription="Prueba cambiando el rango temporal o el filtro de perfil editorial."
              onClearFilters={
                eraFilter !== 'recent' || kindFilter !== 'all'
                  ? () => {
                      setEraFilter('recent');
                      setKindFilter('all');
                    }
                  : undefined
              }
              toolbarActions={
                canEdit ? (
                  <>
                    {filteredPendingWorks.length > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={toggleSelectAllVisiblePending}
                      >
                        {allVisiblePendingSelected
                          ? 'Deseleccionar visibles'
                          : 'Seleccionar visibles'}
                      </Button>
                    ) : null}
                    {selectedKeys.size > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        loading={busyKey === 'import_works'}
                        disabled={busyKey !== null}
                        leftIcon={<Plus aria-hidden="true" />}
                        onClick={() => void handleImportWorks(Array.from(selectedKeys))}
                      >
                        Incluir {selectedKeys.size} seleccionada(s)
                      </Button>
                    ) : null}
                  </>
                ) : undefined
              }
            />
          </MetrikSectionCard>
        </TabsContent>
      </Tabs>

      {/* ===================== SHEET DE CONCILIACIÓN DETALLADA POR OBRA ===================== */}
      <MetrikResponsiveSheet
        open={Boolean(activeAuditItem)}
        onOpenChange={(open) => {
          if (!open) setActiveAuditBookId(null);
        }}
        eyebrow="Auditoría Detallada de Colaboradores"
        title={activeAuditItem?.title ?? 'Detalle del libro'}
        description={
          activeAuditItem
            ? `${activeAuditItem.year ? `Año ${activeAuditItem.year} · ` : ''}${STATUS_META[activeAuditItem.status].label}`
            : undefined
        }
        desktopClassName="sm:max-w-xl"
        footer={
          activeAuditItem ? (
            <div className="w-full flex flex-wrap items-center justify-end gap-2">
              {canEdit && activeAuditItem.missingCompletelyCount > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  loading={busyKey === `${activeAuditItem.bookId}_add_missing_`}
                  disabled={busyKey !== null}
                  leftIcon={<UserPlus aria-hidden="true" />}
                  onClick={() => void handleReconcile(activeAuditItem.bookId, 'add_missing')}
                >
                  Agregar {activeAuditItem.missingCompletelyCount} faltante(s)
                </Button>
              ) : null}
              {canEdit && activeAuditItem.roleDiffCount > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={busyKey === `${activeAuditItem.bookId}_sync_roles_`}
                  disabled={busyKey !== null}
                  leftIcon={<Tag aria-hidden="true" />}
                  onClick={() => void handleReconcile(activeAuditItem.bookId, 'sync_roles')}
                >
                  Igualar {activeAuditItem.roleDiffCount} rol(es)
                </Button>
              ) : null}
              <Button
                asChild
                size="sm"
                variant="outline"
                rightIcon={<ExternalLink aria-hidden="true" />}
              >
                <Link href={`/books/${activeAuditItem.bookId}`}>Abrir ficha del libro</Link>
              </Button>
            </div>
          ) : undefined
        }
      >
        {activeAuditItem ? (
          <div className="space-y-4 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={STATUS_META[activeAuditItem.status].tone} dot>
                {activeAuditItem.status === 'exact' ? (
                  <CheckCircle2 className="size-3.5 mr-1" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="size-3.5 mr-1" aria-hidden="true" />
                )}
                {STATUS_META[activeAuditItem.status].label}
              </Badge>
              {activeAuditItem.numChapters > 0 ? (
                <Badge tone="info" className="tabular-nums">
                  {activeAuditItem.numChapters} cap. ({activeAuditItem.chapterAuthorsCount} autores
                  en capítulos)
                </Badge>
              ) : null}
            </div>

            <div className="rounded-lg border border-border bg-surface-muted/50 px-3.5 py-2.5 font-mono text-xs text-fg-muted break-all">
              {activeAuditItem.isbnDigital ? `ISBN Digital: ${activeAuditItem.isbnDigital}` : ''}
              {activeAuditItem.isbnDigital && activeAuditItem.isbnPrint ? ' · ' : ''}
              {activeAuditItem.isbnPrint ? `ISBN Impreso: ${activeAuditItem.isbnPrint}` : ''}
              {!activeAuditItem.isbnDigital && !activeAuditItem.isbnPrint
                ? 'Sin ISBN registrado'
                : ''}
            </div>

            {/* Bloque Cámara Colombiana del Libro */}
            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-fg">
                  <Building2 className="size-4 text-info shrink-0" aria-hidden="true" />
                  <span>Cámara Colombiana del Libro</span>
                </div>
                <Badge tone="neutral" size="sm" className="tabular-nums">
                  {activeAuditItem.camCollaborators.length}
                </Badge>
              </div>

              <div className="space-y-1.5">
                {activeAuditItem.camCollaborators.map((col, idx) => (
                  <div
                    key={`${col.fullName}_${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-bg px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-fg break-words">{col.fullName}</span>{' '}
                      <span className="text-fg-muted">({col.mappedRole})</span>
                    </div>
                    {col.state === 'missing' ? (
                      <Badge tone="danger" size="sm">
                        FALTA EN DB
                      </Badge>
                    ) : col.state === 'in_chapter_only' ? (
                      <Badge tone="info" size="sm">
                        EN CAPÍTULO
                      </Badge>
                    ) : (
                      <Badge tone="success" size="sm">
                        COINCIDE
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Bloque PubManager Nivel Libro */}
            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-fg">
                  <Database className="size-4 text-primary shrink-0" aria-hidden="true" />
                  <span>SIGED — Nivel Libro</span>
                </div>
                <Badge tone="neutral" size="sm" className="tabular-nums">
                  {activeAuditItem.dbAuthors.length}
                </Badge>
              </div>

              {activeAuditItem.dbAuthors.length === 0 ? (
                <Alert tone="danger">
                  <AlertDescription>
                    Ningún autor o editor vinculado a nivel de libro en SIGED.
                  </AlertDescription>
                </Alert>
              ) : (
                <div className="space-y-1.5">
                  {activeAuditItem.dbAuthors.map((d) => {
                    const isExtra = d.state === 'extra' || d.state === 'duplicate_in_db';
                    const isRoleDiff = d.state === 'role_diff';
                    const isDualValid = d.state === 'dual_role_valid';
                    return (
                      <div
                        key={d.linkId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-bg px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-fg break-words">{d.fullName}</span>{' '}
                          <span className="text-fg-muted">
                            ({d.role}
                            {isRoleDiff ? ` → Cámara: ${d.expectedRole}` : ''})
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isDualValid ? (
                            <Badge tone="success" size="sm">
                              DOBLE ROL
                            </Badge>
                          ) : null}
                          {d.state === 'duplicate_in_db' ? (
                            <Badge tone="danger" size="sm">
                              MISMO ROL x2
                            </Badge>
                          ) : null}
                          {d.state === 'extra' ? (
                            <Badge tone="warning" size="sm">
                              DE MÁS
                            </Badge>
                          ) : null}
                          {isRoleDiff ? (
                            <Badge tone="info" size="sm">
                              ROL DISTINTO
                            </Badge>
                          ) : null}
                          {canEdit && isExtra ? (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={busyKey !== null}
                              aria-label={`Desvincular a ${d.fullName} del libro`}
                              onClick={() =>
                                setUnlinkTarget({
                                  bookId: activeAuditItem.bookId,
                                  linkId: d.linkId,
                                  personLabel: d.fullName,
                                })
                              }
                            >
                              <Trash2 className="size-3.5 text-danger" aria-hidden="true" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* Confirmación accesible para desvincular autor sobrante/duplicado */}
      <AlertDialog
        open={Boolean(unlinkTarget)}
        onOpenChange={(open) => {
          if (!open) setUnlinkTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desvincular colaborador sobrante o duplicado</AlertDialogTitle>
            <AlertDialogDescription>
              {unlinkTarget
                ? `¿Confirmas desvincular a "${unlinkTarget.personLabel}" de los autores principales de este libro? Esta acción no elimina su ficha en el Directorio.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!unlinkTarget) return;
                const target = unlinkTarget;
                setUnlinkTarget(null);
                void handleReconcile(target.bookId, 'remove_link', target.linkId);
              }}
            >
              Confirmar desvinculación
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
