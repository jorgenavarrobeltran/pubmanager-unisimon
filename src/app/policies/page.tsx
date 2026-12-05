'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Building2,
  Calendar,
  Download,
  File,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Library,
  Plus,
  Trash2,
  User,
  type LucideIcon,
} from 'lucide-react';
import { FileDropzone } from '@juanarenas31/metrik-ui/forms';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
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
  Card,
  CardContent,
  CardFooter,
  EmptyState,
  Input,
  Label,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikSearchInput,
  MetrikSegmentedBar,
  MetrikShareViewButton,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikKpiItem,
  type MetrikSegmentItem,
  type MetrikSegmentTone,
} from '@/components/ui/metrik-patterns';

/* ─── Tipos y Constantes ─────────────────────────────────────────────────── */

type PolicyCategoryKey =
  | 'general'
  | 'revistas'
  | 'libros'
  | 'administrativo'
  | 'formatos';
type CategoryFilterValue = 'all' | PolicyCategoryKey;
type GroupFilterValue = 'all' | 'normativo' | 'editorial';

const ALLOWED_CATEGORIES: readonly CategoryFilterValue[] = [
  'all',
  'general',
  'revistas',
  'libros',
  'administrativo',
  'formatos',
];

const ALLOWED_GROUPS: readonly GroupFilterValue[] = [
  'all',
  'normativo',
  'editorial',
];

interface PolicyCategoryConfig {
  value: PolicyCategoryKey;
  label: string;
  badgeTone: MetrikBadgeTone;
  segmentTone: MetrikSegmentTone;
  icon: LucideIcon;
}

const CATEGORIES: readonly PolicyCategoryConfig[] = [
  {
    value: 'general',
    label: 'General',
    badgeTone: 'primary',
    segmentTone: 'primary',
    icon: FileCheck2,
  },
  {
    value: 'revistas',
    label: 'Revistas',
    badgeTone: 'info',
    segmentTone: 'info',
    icon: BookOpen,
  },
  {
    value: 'libros',
    label: 'Libros',
    badgeTone: 'success',
    segmentTone: 'success',
    icon: Library,
  },
  {
    value: 'administrativo',
    label: 'Administrativo',
    badgeTone: 'neutral',
    segmentTone: 'neutral',
    icon: Building2,
  },
  {
    value: 'formatos',
    label: 'Formatos / Plantillas',
    badgeTone: 'warning',
    segmentTone: 'warning',
    icon: FolderKanban,
  },
];

interface Policy {
  id: string;
  title: string;
  description: string | null;
  category: string;
  file_url: string;
  file_name: string;
  version: string | null;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

interface UserProfileRow {
  id: string;
  full_name: string | null;
  email: string;
}

interface FileVisualMeta {
  icon: LucideIcon;
  containerClass: string;
  extLabel: string;
}

function getFileVisualMeta(fileName: string): FileVisualMeta {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'pdf') {
    return {
      icon: FileText,
      containerClass: 'bg-danger-soft text-danger border-danger/20',
      extLabel: 'PDF',
    };
  }
  if (ext === 'doc' || ext === 'docx') {
    return {
      icon: FileText,
      containerClass: 'bg-info-soft text-info border-info/20',
      extLabel: 'WORD',
    };
  }
  if (ext === 'xls' || ext === 'xlsx') {
    return {
      icon: FileSpreadsheet,
      containerClass: 'bg-success-soft text-success border-success/20',
      extLabel: 'EXCEL',
    };
  }
  return {
    icon: File,
    containerClass: 'bg-surface-muted text-fg-muted border-border',
    extLabel: ext ? ext.toUpperCase() : 'ARCHIVO',
  };
}

function getCategoryConfig(category: string): PolicyCategoryConfig {
  return CATEGORIES.find((c) => c.value === category) ?? CATEGORIES[0];
}

/* ─── Componente Principal ───────────────────────────────────────────────── */

export default function PoliciesPage() {
  const { profile, isReadOnly: checkReadOnly } = useAuth();
  const isReadOnly = checkReadOnly('policies');

  const [policies, setPolicies] = useState<Policy[]>([]);
  const [users, setUsers] = useState<UserProfileRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Filtros sincronizados con URL
  const [filterCategory, setFilterCategory] = useState<CategoryFilterValue>(() =>
    readInitialUrlParam('categoria', 'all', ALLOWED_CATEGORIES),
  );
  const [groupFilter, setGroupFilter] = useState<GroupFilterValue>(() =>
    readInitialUrlParam('grupo', 'all', ALLOWED_GROUPS),
  );
  const [search, setSearch] = useState<string>(() => readInitialUrlParam('q', ''));
  const deferredSearch = useDeferredValue(search);

  // Sheet Subir Documento
  const [showModal, setShowModal] = useState<boolean>(false);
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [category, setCategory] = useState<PolicyCategoryKey>('general');
  const [version, setVersion] = useState<string>('');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState<boolean>(false);

  // AlertDialog Eliminar Documento
  const [deleteTarget, setDeleteTarget] = useState<Policy | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const syncPoliciesUrl = useCallback(
    (next: {
      categoria?: CategoryFilterValue;
      grupo?: GroupFilterValue;
      q?: string;
    }) => {
      syncParamsToUrl(
        {
          categoria: next.categoria ?? filterCategory,
          grupo: next.grupo ?? groupFilter,
          q: next.q ?? search,
        },
        {
          categoria: 'all',
          grupo: 'all',
          q: '',
        },
      );
    },
    [filterCategory, groupFilter, search],
  );

  const loadData = useCallback(async () => {
    setErrorMessage(null);
    try {
      const supabase = createClient();
      const [pRes, uRes] = await Promise.all([
        supabase
          .from('policies')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase.from('user_profiles').select('id, full_name, email'),
      ]);

      if (pRes.error) throw pRes.error;
      if (uRes.error) throw uRes.error;

      setPolicies((pRes.data as Policy[] | null) ?? []);
      setUsers((uRes.data as UserProfileRow[] | null) ?? []);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No fue posible cargar el repositorio de políticas y lineamientos.';
      setErrorMessage(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timerId = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [loadData]);

  /* ─── Mapas y helpers O(1) ─────────────────────────────────────────────── */

  const usersById = useMemo(() => {
    const map = new Map<string, UserProfileRow>();
    for (const u of users) {
      map.set(u.id, u);
    }
    return map;
  }, [users]);

  const getUploaderName = useCallback(
    (id: string | null): string => {
      if (!id) return 'Sistema';
      const u = usersById.get(id);
      return u?.full_name || u?.email || 'Desconocido';
    },
    [usersById],
  );

  /* ─── Filtrado y métricas en una sola pasada (js-combine-iterations) ───── */

  const {
    filteredPolicies,
    chipCountsByCategory,
    filteredCountsByCategory,
    totalMatchingSearch,
    generalCount,
    editorialCount,
    templatesCount,
  } = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();

    const chipCounts: Record<PolicyCategoryKey, number> = {
      general: 0,
      revistas: 0,
      libros: 0,
      administrativo: 0,
      formatos: 0,
    };

    const filteredCatCounts: Record<PolicyCategoryKey, number> = {
      general: 0,
      revistas: 0,
      libros: 0,
      administrativo: 0,
      formatos: 0,
    };

    const result: Policy[] = [];
    let searchTotal = 0;
    let generalAndAdmin = 0;
    let editorial = 0;
    let templates = 0;

    for (const p of policies) {
      if (q) {
        const matchesTitle = p.title.toLowerCase().includes(q);
        const matchesDesc = (p.description ?? '').toLowerCase().includes(q);
        const matchesFile = p.file_name.toLowerCase().includes(q);
        if (!matchesTitle && !matchesDesc && !matchesFile) continue;
      }

      const catKey = (
        ALLOWED_CATEGORIES.includes(p.category as CategoryFilterValue) &&
        p.category !== 'all'
          ? p.category
          : 'general'
      ) as PolicyCategoryKey;

      chipCounts[catKey] += 1;
      searchTotal += 1;

      if (groupFilter === 'normativo') {
        if (p.category !== 'general' && p.category !== 'administrativo') continue;
      } else if (groupFilter === 'editorial') {
        if (p.category !== 'revistas' && p.category !== 'libros') continue;
      }

      if (filterCategory !== 'all' && p.category !== filterCategory) continue;

      result.push(p);
      filteredCatCounts[catKey] += 1;

      if (p.category === 'general' || p.category === 'administrativo') {
        generalAndAdmin += 1;
      } else if (p.category === 'revistas' || p.category === 'libros') {
        editorial += 1;
      } else if (p.category === 'formatos') {
        templates += 1;
      }
    }

    return {
      filteredPolicies: result,
      chipCountsByCategory: chipCounts,
      filteredCountsByCategory: filteredCatCounts,
      totalMatchingSearch: searchTotal,
      generalCount: generalAndAdmin,
      editorialCount: editorial,
      templatesCount: templates,
    };
  }, [policies, deferredSearch, filterCategory, groupFilter]);

  /* ─── Handlers de filtros ──────────────────────────────────────────────── */

  const handleCategoryChange = useCallback(
    (next: CategoryFilterValue) => {
      setFilterCategory(next);
      setGroupFilter('all');
      syncPoliciesUrl({ categoria: next, grupo: 'all' });
    },
    [syncPoliciesUrl],
  );

  const handleToggleGroup = useCallback(
    (target: GroupFilterValue) => {
      const next: GroupFilterValue = groupFilter === target ? 'all' : target;
      setGroupFilter(next);
      setFilterCategory('all');
      syncPoliciesUrl({ categoria: 'all', grupo: next });
    },
    [groupFilter, syncPoliciesUrl],
  );

  const handleSearchChange = (next: string) => {
    setSearch(next);
    syncPoliciesUrl({ q: next });
  };

  const resetFilters = useCallback(() => {
    setFilterCategory('all');
    setGroupFilter('all');
    setSearch('');
    syncPoliciesUrl({ categoria: 'all', grupo: 'all', q: '' });
  }, [syncPoliciesUrl]);

  const hasPolicyFilters =
    filterCategory !== 'all' || groupFilter !== 'all' || search.trim().length > 0;

  /* ─── Subida y borrado en Supabase Storage + DB ────────────────────────── */

  const openNew = () => {
    setTitle('');
    setDescription('');
    setCategory('general');
    setVersion('');
    setFile(null);
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!title.trim() || !file) return;
    setSaving(true);
    const supabase = createClient();

    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${Math.random().toString(36).substring(2, 15)}_${Date.now()}.${fileExt}`;
      const filePath = `policies/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('policies_files')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage
        .from('policies_files')
        .getPublicUrl(filePath);

      const { error: dbError } = await supabase.from('policies').insert({
        title: title.trim(),
        description: description.trim() || null,
        category,
        file_url: publicUrlData.publicUrl,
        file_name: file.name,
        version: version.trim() || null,
        uploaded_by: profile?.id ?? null,
      });

      if (dbError) throw dbError;

      setShowModal(false);
      toast.success('Documento oficial publicado correctamente.');
      await loadData();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No fue posible subir el documento.';
      toast.error(`Error al guardar: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  const confirmDeletePolicy = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const supabase = createClient();

    try {
      try {
        const pathMatch = deleteTarget.file_url.match(/policies_files\/(.*)$/);
        if (pathMatch && pathMatch[1]) {
          await supabase.storage.from('policies_files').remove([pathMatch[1]]);
        }
      } catch {
        // Continúa eliminando el registro en base de datos si el archivo ya no existía en bucket
      }

      const { error } = await supabase
        .from('policies')
        .delete()
        .eq('id', deleteTarget.id);

      if (error) throw error;

      setDeleteTarget(null);
      toast.success('Documento eliminado del repositorio.');
      await loadData();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No fue posible eliminar el documento.';
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  /* ─── Configuración de KPIs, Barra Segmentada y Chips ──────────────────── */

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'total',
        label: hasPolicyFilters ? 'Documentos Filtrados' : 'Documentos Oficiales',
        value: filteredPolicies.length.toLocaleString('es-CO'),
        hint: hasPolicyFilters
          ? `de ${policies.length} verificados en repositorio`
          : 'Repositorio institucional activo',
        icon: <FileText aria-hidden="true" />,
        active: !hasPolicyFilters,
        onClick: () => {
          setFilterCategory('all');
          setGroupFilter('all');
          syncPoliciesUrl({ categoria: 'all', grupo: 'all' });
        },
      },
      {
        id: 'normativos',
        label: 'Políticas Generales',
        value: generalCount.toLocaleString('es-CO'),
        hint: 'Comité Editorial y gestión administrativa',
        badge: { text: 'Normativo', tone: 'primary' },
        active: groupFilter === 'normativo',
        onClick: () => handleToggleGroup('normativo'),
      },
      {
        id: 'editoriales',
        label: 'Libros y Revistas',
        value: editorialCount.toLocaleString('es-CO'),
        hint: 'Guías específicas Sello y OJS',
        badge: { text: 'Editorial', tone: 'info' },
        active: groupFilter === 'editorial',
        onClick: () => handleToggleGroup('editorial'),
      },
      {
        id: 'formatos',
        label: 'Formatos y Plantillas',
        value: templatesCount.toLocaleString('es-CO'),
        hint: 'Descarga inmediata autorizada',
        badge: { text: 'Plantillas', tone: 'warning' },
        active: filterCategory === 'formatos' && groupFilter === 'all',
        onClick: () =>
          handleCategoryChange(filterCategory === 'formatos' ? 'all' : 'formatos'),
      },
    ],
    [
      hasPolicyFilters,
      filteredPolicies.length,
      policies.length,
      generalCount,
      editorialCount,
      templatesCount,
      groupFilter,
      filterCategory,
      syncPoliciesUrl,
      handleToggleGroup,
      handleCategoryChange,
    ],
  );

  const categorySegments = useMemo<MetrikSegmentItem[]>(
    () =>
      CATEGORIES.map((c) => ({
        id: c.value,
        label: c.label,
        value: filteredCountsByCategory[c.value],
        tone: c.segmentTone,
        detail: `${filteredCountsByCategory[c.value]}`,
      })),
    [filteredCountsByCategory],
  );

  const categoryChipItems = useMemo<MetrikChipFilterItem<CategoryFilterValue>[]>(
    () => [
      { value: 'all', label: 'Todos', count: totalMatchingSearch },
      ...CATEGORIES.map((c) => {
        const Icon = c.icon;
        return {
          value: c.value as CategoryFilterValue,
          label: c.label,
          count: chipCountsByCategory[c.value],
          icon: <Icon aria-hidden="true" />,
        };
      }),
    ],
    [totalMatchingSearch, chipCountsByCategory],
  );

  const activeFilterParts = useMemo(() => {
    const parts: string[] = [];
    if (groupFilter === 'normativo') {
      parts.push('Agrupación: Políticas Generales y Administrativo');
    } else if (groupFilter === 'editorial') {
      parts.push('Agrupación: Libros y Revistas');
    }
    if (filterCategory !== 'all') {
      parts.push(`Categoría: ${getCategoryConfig(filterCategory).label}`);
    }
    if (search.trim()) {
      parts.push(`Búsqueda: "${search.trim()}"`);
    }
    return parts;
  }, [groupFilter, filterCategory, search]);

  const shareSummary = `Repositorio de Políticas y Lineamientos Unisimón: ${filteredPolicies.length} documentos disponibles (${generalCount} normativos, ${editorialCount} guías editoriales, ${templatesCount} formatos).`;

  if (loading && policies.length === 0) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={4} rows={4} />
      </MetrikPageShell>
    );
  }

  return (
    <MetrikPageShell>
      <MetrikPageHeader
        eyebrow="GOBERNANZA EDITORIAL Y NORMATIVIDAD"
        badgeText="Comité y Sello Editorial"
        badgeTone="primary"
        title="Políticas, Lineamientos y Documentos Oficiales"
        description="Repositorio normativo central del Departamento de Publicaciones: políticas editoriales, reglamento del Comité Editorial, lineamientos vigentes de apoyo a la publicación y formatos institucionales."
        actions={
          <>
            <MetrikShareViewButton
              title="Políticas y Lineamientos — PubManager Unisimón"
              summaryText={shareSummary}
            />
            {!isReadOnly ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Plus aria-hidden="true" />}
                onClick={openNew}
              >
                Subir Documento
              </Button>
            ) : null}
          </>
        }
      />

      {errorMessage ? (
        <MetrikErrorState message={errorMessage} onRetry={() => void loadData()} />
      ) : null}

      <MetrikKpiStrip columns={4} items={kpiItems} />

      {/* Distribución por categoría + filtros rápidos + buscador */}
      <Card className="w-full max-w-full min-w-0 rounded-xl">
        <CardContent className="p-4 sm:px-5 sm:py-4 space-y-4">
          {filteredPolicies.length > 0 ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Composición documental por categoría
                </span>
                <span className="font-mono text-xs tabular-nums text-fg-muted">
                  {filteredPolicies.length} documentos activos
                </span>
              </div>
              <MetrikSegmentedBar
                segments={categorySegments}
                ariaLabel="Distribución de documentos oficiales por categoría"
              />
            </div>
          ) : null}

          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <MetrikChipFilterBar
              items={categoryChipItems}
              value={groupFilter === 'all' ? filterCategory : 'all'}
              onChange={handleCategoryChange}
              ariaLabel="Filtrar documentos por categoría"
              className="flex-1"
            />
            <MetrikSearchInput
              value={search}
              onChange={handleSearchChange}
              placeholder="Buscar documento o lineamiento..."
              ariaLabel="Buscar documento o lineamiento oficial"
              className="w-full lg:w-80 shrink-0"
            />
          </div>
        </CardContent>
      </Card>

      <MetrikActiveFilterBar
        visible={hasPolicyFilters}
        summary={
          <span>
            Mostrando <strong className="tabular-nums">{filteredPolicies.length}</strong> de{' '}
            <strong className="tabular-nums">{policies.length}</strong> documentos ·{' '}
            {activeFilterParts.join(' · ')}
          </span>
        }
        onReset={resetFilters}
      />

      {/* Grilla de tarjetas documentales */}
      {filteredPolicies.length === 0 ? (
        <Card className="w-full max-w-full min-w-0 rounded-xl">
          <CardContent className="py-8">
            <EmptyState
              icon={<FileText aria-hidden="true" />}
              title="No se encontraron documentos oficiales"
              description={
                hasPolicyFilters
                  ? 'Ningún documento coincide con la categoría o el término buscado.'
                  : 'Aún no se han cargado políticas o formatos en el repositorio institucional.'
              }
              action={
                hasPolicyFilters ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={resetFilters}
                  >
                    Restablecer filtros
                  </Button>
                ) : !isReadOnly ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    leftIcon={<Plus aria-hidden="true" />}
                    onClick={openNew}
                  >
                    Subir Documento
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 w-full max-w-full min-w-0">
          {filteredPolicies.map((policy) => {
            const fileMeta = getFileVisualMeta(policy.file_name);
            const FileIcon = fileMeta.icon;
            const catCfg = getCategoryConfig(policy.category);

            return (
              <Card
                key={policy.id}
                className="flex flex-col justify-between min-w-0 rounded-xl border border-border bg-surface transition-colors duration-fast hover:border-border-strong overflow-hidden"
              >
                <CardContent className="p-4 sm:p-5 space-y-3 flex-1">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={cn(
                        'size-11 rounded-xl border flex items-center justify-center shrink-0',
                        fileMeta.containerClass,
                      )}
                    >
                      <FileIcon className="size-5" aria-hidden="true" />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={catCfg.badgeTone} size="sm">
                          {catCfg.label}
                        </Badge>
                        {policy.version ? (
                          <Badge tone="neutral" size="sm" className="font-mono tabular-nums">
                            Versión {policy.version}
                          </Badge>
                        ) : null}
                        <span className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle ml-auto">
                          {fileMeta.extLabel}
                        </span>
                      </div>

                      <h2 className="font-display text-base font-semibold text-fg leading-snug break-words">
                        {policy.title}
                      </h2>
                    </div>
                  </div>

                  {policy.description ? (
                    <p className="text-xs sm:text-sm text-fg-muted leading-relaxed line-clamp-2 break-words">
                      {policy.description}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-fg-subtle">
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <User className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{getUploaderName(policy.uploaded_by)}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums shrink-0">
                      <Calendar className="size-3 shrink-0" aria-hidden="true" />
                      <span>
                        {new Date(policy.created_at).toLocaleDateString('es-CO')}
                      </span>
                    </span>
                  </div>
                </CardContent>

                <CardFooter className="border-t border-border bg-surface-muted/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    leftIcon={<Download aria-hidden="true" />}
                  >
                    <a
                      href={policy.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Descargar
                    </a>
                  </Button>

                  <div className="flex items-center gap-1">
                    <MetrikNativeShareButton
                      title={policy.title}
                      text={`${policy.title}${policy.version ? ` (Versión ${policy.version})` : ''} — ${catCfg.label} · Repositorio Oficial PubManager Unisimón.`}
                      url={policy.file_url}
                      variant="ghost"
                      size="sm"
                      label="Compartir"
                    />
                    {!isReadOnly ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Eliminar ${policy.title}`}
                        onClick={() => setDeleteTarget(policy)}
                        className="size-8 text-danger hover:bg-danger-soft hover:text-danger"
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {/* ─── SHEET RESPONSIVE: SUBIR DOCUMENTO OFICIAL ─── */}
      <MetrikResponsiveSheet
        open={showModal}
        onOpenChange={setShowModal}
        eyebrow="REPOSITORIO INSTITUCIONAL"
        title="Subir documento oficial"
        description="Publica lineamientos, reglamentos o plantillas verificadas para consulta y descarga."
        desktopClassName="sm:max-w-lg"
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 w-full">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowModal(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={saving}
              disabled={saving || !title.trim() || !file}
              onClick={() => void handleSave()}
            >
              Guardar Documento
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="policy-title" required>
              Título del documento
            </Label>
            <Input
              id="policy-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Lineamiento de Apoyo a la Publicación"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="policy-description">Descripción</Label>
            <Textarea
              id="policy-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Alcance normativo, comité emisor o resumen del formato..."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="policy-category">Categoría</Label>
              <Select
                value={category}
                onValueChange={(v) => setCategory(v as PolicyCategoryKey)}
              >
                <SelectTrigger id="policy-category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-toast">
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="policy-version">Versión (opcional)</Label>
              <Input
                id="policy-version"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="Ej. 2026, v1.2"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label required>Archivo oficial (PDF, Word, Excel)</Label>
            <FileDropzone
              value={file ? [file] : []}
              onFilesChange={(files) => setFile(files[0] ?? null)}
              accept=".pdf,.doc,.docx,.xls,.xlsx"
              multiple={false}
              disabled={saving}
              hint="Formatos admitidos: PDF, Word (.doc, .docx) o Excel (.xls, .xlsx)"
            />
          </div>
        </div>
      </MetrikResponsiveSheet>

      {/* ─── ALERT DIALOG: CONFIRMACIÓN DE BORRADO ─── */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent className="w-[92vw] max-w-md z-toast">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar documento oficial?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará permanentemente{' '}
              <strong className="text-fg">{deleteTarget?.title}</strong> del
              repositorio normativo y del almacenamiento en nube. Esta acción no se
              puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void confirmDeletePolicy();
              }}
              className="bg-danger text-white hover:bg-coral-700"
            >
              {deleting ? 'Eliminando...' : 'Eliminar documento'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MetrikPageShell>
  );
}
