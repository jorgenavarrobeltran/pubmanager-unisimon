'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Flag,
  Layers,
  LayoutGrid,
  Library,
  List,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  Tag,
  Trash2,
  User,
  type LucideIcon,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@juanarenas31/metrik-ui';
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
  MetrikSectionCard,
  MetrikSegmentedBar,
  MetrikShareViewButton,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Textarea,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikKpiItem,
  type MetrikSegmentItem,
  type MetrikSegmentTone,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

/* ─── Tipos y constantes ─────────────────────────────────────────────────── */

type TaskStatusKey = 'pendiente' | 'en_progreso' | 'revision' | 'completada';
type StatusFilterValue = 'all' | TaskStatusKey | 'activas' | 'vencidas';
type PriorityKey = 'alta' | 'media' | 'baja';
type PriorityFilterValue = 'all' | PriorityKey;
type CategoryKey =
  | 'revista'
  | 'libro'
  | 'certificado'
  | 'administrativo'
  | 'metrik'
  | 'otro';
type CategoryFilterValue = 'all' | CategoryKey;
type ViewMode = 'kanban' | 'list';

const ALLOWED_VIEWS: readonly ViewMode[] = ['kanban', 'list'];
const ALLOWED_STATUS_FILTERS: readonly StatusFilterValue[] = [
  'all',
  'pendiente',
  'en_progreso',
  'revision',
  'completada',
  'activas',
  'vencidas',
];
const ALLOWED_PRIORITY_FILTERS: readonly PriorityFilterValue[] = [
  'all',
  'alta',
  'media',
  'baja',
];
const ALLOWED_CATEGORY_FILTERS: readonly CategoryFilterValue[] = [
  'all',
  'revista',
  'libro',
  'certificado',
  'administrativo',
  'metrik',
  'otro',
];

const FULL_BOARD_PLANNER_ROLES = new Set<string>([
  'admin',
  'vicerrector',
  'director',
  'coord_proyectos',
  'editor_libros',
]);

const UNASSIGNED_SELECT_VALUE = '__unassigned__';
const NO_JOURNAL_SELECT_VALUE = '__none__';

interface StatusColumnConfig {
  key: TaskStatusKey;
  label: string;
  order: number;
  badgeTone: MetrikBadgeTone;
  segmentTone: MetrikSegmentTone;
  headerSurfaceClass: string;
  icon: LucideIcon;
}

const STATUS_COLS: readonly StatusColumnConfig[] = [
  {
    key: 'pendiente',
    label: 'Pendiente',
    order: 0,
    badgeTone: 'neutral',
    segmentTone: 'neutral',
    headerSurfaceClass: 'bg-surface border-border text-fg-muted',
    icon: Clock,
  },
  {
    key: 'en_progreso',
    label: 'En Progreso',
    order: 1,
    badgeTone: 'info',
    segmentTone: 'info',
    headerSurfaceClass: 'bg-info-soft/70 border-info/25 text-info',
    icon: ChevronRight,
  },
  {
    key: 'revision',
    label: 'Revisión',
    order: 2,
    badgeTone: 'warning',
    segmentTone: 'warning',
    headerSurfaceClass: 'bg-warning-soft/80 border-warning/30 text-warning',
    icon: AlertTriangle,
  },
  {
    key: 'completada',
    label: 'Completada',
    order: 3,
    badgeTone: 'success',
    segmentTone: 'success',
    headerSurfaceClass: 'bg-success-soft/80 border-success/30 text-success',
    icon: CheckCircle2,
  },
];

interface PriorityOptionConfig {
  value: PriorityKey;
  label: string;
  weight: number;
  badgeTone: MetrikBadgeTone;
}

const PRIORITY_OPTIONS: readonly PriorityOptionConfig[] = [
  { value: 'alta', label: 'Alta', weight: 3, badgeTone: 'danger' },
  { value: 'media', label: 'Media', weight: 2, badgeTone: 'warning' },
  { value: 'baja', label: 'Baja', weight: 1, badgeTone: 'success' },
];

interface CategoryOptionConfig {
  value: CategoryKey;
  label: string;
  icon: LucideIcon;
}

const CATEGORY_OPTIONS: readonly CategoryOptionConfig[] = [
  { value: 'revista', label: 'Revista', icon: BookOpen },
  { value: 'libro', label: 'Libro', icon: Library },
  { value: 'certificado', label: 'Certificado', icon: Award },
  { value: 'administrativo', label: 'Administrativo', icon: Building2 },
  { value: 'metrik', label: 'Metri-K', icon: Layers },
  { value: 'otro', label: 'Otro', icon: Tag },
];

interface Task {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  category: string;
  assigned_to: string | null;
  created_by: string | null;
  journal_id: string | null;
  due_date: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface TaskMutationPayload {
  title?: string;
  description?: string | null;
  status: string;
  priority?: string;
  category?: string;
  assigned_to?: string | null;
  journal_id?: string | null;
  due_date?: string | null;
  completed_at?: string;
  created_by?: string | null;
  updated_at: string;
}

interface UserProfileRow {
  id: string;
  full_name: string | null;
  email: string;
  avatar_url: string | null;
  role: string;
}

interface JournalRow {
  id: string;
  name: string;
}

interface TaskCommentRow {
  id: string;
  task_id: string;
  user_id: string;
  content: string;
  created_at: string;
}

function parseLocalDay(dateStr: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? new Date(`${dateStr}T12:00:00`)
    : new Date(dateStr);
}

function checkIsOverdue(task: Task, nowMs: number): boolean {
  if (!nowMs || !task.due_date || task.status === 'completada') return false;
  const endOfDueDay = /^\d{4}-\d{2}-\d{2}$/.test(task.due_date)
    ? new Date(`${task.due_date}T23:59:59`)
    : new Date(task.due_date);
  return endOfDueDay.getTime() < nowMs;
}

function getStatusCol(status: string): StatusColumnConfig {
  return STATUS_COLS.find((s) => s.key === status) ?? STATUS_COLS[0];
}

function getPriorityConfig(priority: string): PriorityOptionConfig {
  return PRIORITY_OPTIONS.find((p) => p.value === priority) ?? PRIORITY_OPTIONS[1];
}

function getCategoryConfig(category: string): CategoryOptionConfig {
  return CATEGORY_OPTIONS.find((c) => c.value === category) ?? CATEGORY_OPTIONS[4];
}

/* ─── Componente Principal ───────────────────────────────────────────────── */

export default function PlannerPage() {
  const { profile, isReadOnly: checkReadOnly } = useAuth();
  const isReadOnly = checkReadOnly('planner');

  const [tasks, setTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<UserProfileRow[]>([]);
  const [journals, setJournals] = useState<JournalRow[]>([]);
  const [referenceNowMs, setReferenceNowMs] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Estado sincronizado en URL
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    readInitialUrlParam('vista', 'kanban', ALLOWED_VIEWS),
  );
  const [filterStatus, setFilterStatus] = useState<StatusFilterValue>(() =>
    readInitialUrlParam('estado', 'all', ALLOWED_STATUS_FILTERS),
  );
  const [filterUser, setFilterUser] = useState<string>(() =>
    readInitialUrlParam('integrante', 'all'),
  );
  const [filterPriority, setFilterPriority] = useState<PriorityFilterValue>(() =>
    readInitialUrlParam('prioridad', 'all', ALLOWED_PRIORITY_FILTERS),
  );
  const [filterCategory, setFilterCategory] = useState<CategoryFilterValue>(() =>
    readInitialUrlParam('categoria', 'all', ALLOWED_CATEGORY_FILTERS),
  );

  // Sheet Crear / Editar tarea
  const [showModal, setShowModal] = useState<boolean>(false);
  const [editTask, setEditTask] = useState<Task | null>(null);
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [status, setStatus] = useState<TaskStatusKey>('pendiente');
  const [priority, setPriority] = useState<PriorityKey>('media');
  const [category, setCategory] = useState<CategoryKey>('otro');
  const [assignedTo, setAssignedTo] = useState<string>(UNASSIGNED_SELECT_VALUE);
  const [journalId, setJournalId] = useState<string>(NO_JOURNAL_SELECT_VALUE);
  const [dueDate, setDueDate] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);

  // Sheet Detalle y Comentarios
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [comments, setComments] = useState<TaskCommentRow[]>([]);
  const [newComment, setNewComment] = useState<string>('');
  const [loadingComments, setLoadingComments] = useState<boolean>(false);
  const [sendingComment, setSendingComment] = useState<boolean>(false);

  // AlertDialog Eliminación
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const syncPlannerUrl = useCallback(
    (next: {
      vista?: ViewMode;
      estado?: StatusFilterValue;
      integrante?: string;
      prioridad?: PriorityFilterValue;
      categoria?: CategoryFilterValue;
    }) => {
      syncParamsToUrl(
        {
          vista: next.vista ?? viewMode,
          estado: next.estado ?? filterStatus,
          integrante: next.integrante ?? filterUser,
          prioridad: next.prioridad ?? filterPriority,
          categoria: next.categoria ?? filterCategory,
        },
        {
          vista: 'kanban',
          estado: 'all',
          integrante: 'all',
          prioridad: 'all',
          categoria: 'all',
        },
      );
    },
    [viewMode, filterStatus, filterUser, filterPriority, filterCategory],
  );

  const loadData = useCallback(async () => {
    setErrorMessage(null);
    try {
      const supabase = createClient();
      const [tRes, uRes, jRes] = await Promise.all([
        supabase.from('tasks').select('*').order('created_at', { ascending: false }),
        supabase
          .from('user_profiles')
          .select('id, full_name, email, avatar_url, role')
          .eq('active', true),
        supabase.from('journals').select('id, name').order('name'),
      ]);

      if (tRes.error) throw tRes.error;
      if (uRes.error) throw uRes.error;
      if (jRes.error) throw jRes.error;

      setTasks((tRes.data as Task[] | null) ?? []);
      setUsers((uRes.data as UserProfileRow[] | null) ?? []);
      setJournals((jRes.data as JournalRow[] | null) ?? []);
      setReferenceNowMs(Date.now());
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No fue posible cargar las actividades del planificador editorial.';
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

  /* ─── Mapas de consulta rápida O(1) ────────────────────────────────────── */

  const usersById = useMemo(() => {
    const map = new Map<string, UserProfileRow>();
    for (const u of users) {
      map.set(u.id, u);
    }
    return map;
  }, [users]);

  const journalsById = useMemo(() => {
    const map = new Map<string, string>();
    for (const j of journals) {
      map.set(j.id, j.name);
    }
    return map;
  }, [journals]);

  const getUserName = useCallback(
    (id: string | null): string => {
      if (!id) return 'Sin asignar';
      const u = usersById.get(id);
      return u?.full_name || u?.email || 'Desconocido';
    },
    [usersById],
  );

  const assignableUsers = useMemo(() => {
    const isFacultyGenericEmail = (mail: string) =>
      /^(facultad\.|depto\.humanas@)/i.test(mail.trim());
    return users
      .filter((u) => !isFacultyGenericEmail(u.email || ''))
      .sort((a, b) =>
        (a.full_name || a.email).localeCompare(b.full_name || b.email, 'es-CO'),
      );
  }, [users]);

  /* ─── Visibilidad RBAC por rol + revista ───────────────────────────────── */

  const roleScopedTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (profile && !FULL_BOARD_PLANNER_ROLES.has(profile.role)) {
        const isMine = t.assigned_to === profile.id || t.created_by === profile.id;
        const isMyJournal = Boolean(
          profile.journal_id && t.journal_id === profile.journal_id,
        );
        if (profile.role === 'editor_jefe' || profile.role === 'editor_revista') {
          if (!isMine && !isMyJournal) return false;
        } else if (!isMine) {
          return false;
        }
      }
      return true;
    });
  }, [tasks, profile]);

  /* ─── Filtrado interactivo + métricas en una sola pasada ───────────────── */

  const {
    filteredTasks,
    categoryCounts,
    pendingCount,
    inProgressCount,
    reviewCount,
    completedCount,
    overdueCount,
  } = useMemo(() => {
    const catMap: Record<CategoryKey, number> = {
      revista: 0,
      libro: 0,
      certificado: 0,
      administrativo: 0,
      metrik: 0,
      otro: 0,
    };

    const result: Task[] = [];
    let pending = 0;
    let inProgress = 0;
    let review = 0;
    let completed = 0;
    let overdue = 0;

    for (const t of roleScopedTasks) {
      if (filterUser !== 'all' && t.assigned_to !== filterUser) continue;
      if (filterPriority !== 'all' && t.priority !== filterPriority) continue;

      const catKey = (
        ALLOWED_CATEGORY_FILTERS.includes(t.category as CategoryFilterValue) &&
        t.category !== 'all'
          ? t.category
          : 'otro'
      ) as CategoryKey;
      catMap[catKey] += 1;

      if (filterCategory !== 'all' && t.category !== filterCategory) continue;

      const taskOverdue = checkIsOverdue(t, referenceNowMs);
      if (filterStatus !== 'all') {
        if (filterStatus === 'activas') {
          if (t.status !== 'en_progreso' && t.status !== 'revision') continue;
        } else if (filterStatus === 'vencidas') {
          if (!taskOverdue) continue;
        } else if (t.status !== filterStatus) {
          continue;
        }
      }

      result.push(t);
      if (t.status === 'pendiente') pending += 1;
      else if (t.status === 'en_progreso') inProgress += 1;
      else if (t.status === 'revision') review += 1;
      else if (t.status === 'completada') completed += 1;

      if (taskOverdue) overdue += 1;
    }

    return {
      filteredTasks: result,
      categoryCounts: catMap,
      pendingCount: pending,
      inProgressCount: inProgress,
      reviewCount: review,
      completedCount: completed,
      overdueCount: overdue,
    };
  }, [roleScopedTasks, filterUser, filterPriority, filterCategory, filterStatus, referenceNowMs]);

  const tasksByStatus = useMemo(() => {
    const buckets: Record<TaskStatusKey, Task[]> = {
      pendiente: [],
      en_progreso: [],
      revision: [],
      completada: [],
    };
    for (const t of filteredTasks) {
      const key = (
        t.status === 'en_progreso' ||
        t.status === 'revision' ||
        t.status === 'completada'
          ? t.status
          : 'pendiente'
      ) as TaskStatusKey;
      buckets[key].push(t);
    }
    return buckets;
  }, [filteredTasks]);

  const selectedTask = useMemo(
    () =>
      selectedTaskId ? (tasks.find((t) => t.id === selectedTaskId) ?? null) : null,
    [tasks, selectedTaskId],
  );

  /* ─── Handlers de filtros y vistas ─────────────────────────────────────── */

  const handleViewChange = (next: ViewMode) => {
    setViewMode(next);
    syncPlannerUrl({ vista: next });
  };

  const handleStatusToggle = useCallback(
    (target: StatusFilterValue) => {
      const next: StatusFilterValue =
        target === 'all' ? 'all' : filterStatus === target ? 'all' : target;
      setFilterStatus(next);
      syncPlannerUrl({ estado: next });
    },
    [filterStatus, syncPlannerUrl],
  );

  const handleStatusSelectChange = (value: string) => {
    const next = (
      ALLOWED_STATUS_FILTERS.includes(value as StatusFilterValue) ? value : 'all'
    ) as StatusFilterValue;
    setFilterStatus(next);
    syncPlannerUrl({ estado: next });
  };

  const handleUserChange = (value: string) => {
    setFilterUser(value);
    syncPlannerUrl({ integrante: value });
  };

  const handlePriorityChange = (value: string) => {
    const next = (
      ALLOWED_PRIORITY_FILTERS.includes(value as PriorityFilterValue) ? value : 'all'
    ) as PriorityFilterValue;
    setFilterPriority(next);
    syncPlannerUrl({ prioridad: next });
  };

  const handleCategoryChange = (next: CategoryFilterValue) => {
    setFilterCategory(next);
    syncPlannerUrl({ categoria: next });
  };

  const resetAllFilters = useCallback(() => {
    setFilterStatus('all');
    setFilterUser('all');
    setFilterPriority('all');
    setFilterCategory('all');
    syncPlannerUrl({
      estado: 'all',
      integrante: 'all',
      prioridad: 'all',
      categoria: 'all',
    });
  }, [syncPlannerUrl]);

  const hasPlannerFilters =
    filterStatus !== 'all' ||
    filterUser !== 'all' ||
    filterPriority !== 'all' ||
    filterCategory !== 'all';

  /* ─── CRUD de tareas y comentarios ─────────────────────────────────────── */

  const loadComments = useCallback(async (taskId: string) => {
    setLoadingComments(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('task_comments')
        .select('*')
        .eq('task_id', taskId)
        .order('created_at');
      if (error) throw error;
      setComments((data as TaskCommentRow[] | null) ?? []);
    } catch {
      toast.error('No se pudieron cargar los comentarios de la tarea.');
    } finally {
      setLoadingComments(false);
    }
  }, []);

  const openDetail = useCallback(
    (task: Task) => {
      setSelectedTaskId(task.id);
      setNewComment('');
      void loadComments(task.id);
    },
    [loadComments],
  );

  const openNew = () => {
    const isMetrikCaller =
      profile?.role === 'apoyo_metrik' ||
      (profile?.email || '').toLowerCase().trim() === 'ivon.romero@unisimon.edu.co';
    setEditTask(null);
    setTitle('');
    setDescription('');
    setStatus('pendiente');
    setPriority('media');
    setCategory(isMetrikCaller ? 'metrik' : 'otro');
    setAssignedTo(UNASSIGNED_SELECT_VALUE);
    setJournalId(NO_JOURNAL_SELECT_VALUE);
    setDueDate('');
    setShowModal(true);
  };

  const openEdit = (task: Task) => {
    setEditTask(task);
    setTitle(task.title);
    setDescription(task.description ?? '');
    setStatus(
      task.status === 'en_progreso' ||
        task.status === 'revision' ||
        task.status === 'completada'
        ? task.status
        : 'pendiente',
    );
    setPriority(
      task.priority === 'alta' || task.priority === 'baja' ? task.priority : 'media',
    );
    setCategory(
      task.category === 'revista' ||
        task.category === 'libro' ||
        task.category === 'certificado' ||
        task.category === 'administrativo' ||
        task.category === 'metrik'
        ? task.category
        : 'otro',
    );
    setAssignedTo(task.assigned_to || UNASSIGNED_SELECT_VALUE);
    setJournalId(task.journal_id || NO_JOURNAL_SELECT_VALUE);
    setDueDate(task.due_date ?? '');
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!title.trim()) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const resolvedAssigned =
        assignedTo === UNASSIGNED_SELECT_VALUE ? null : assignedTo;
      const resolvedJournal =
        category === 'revista' && journalId !== NO_JOURNAL_SELECT_VALUE
          ? journalId
          : null;

      const payload: TaskMutationPayload = {
        title: title.trim(),
        description: description.trim() || null,
        status,
        priority,
        category,
        assigned_to: resolvedAssigned,
        journal_id: resolvedJournal,
        due_date: dueDate || null,
        updated_at: new Date().toISOString(),
      };

      if (status === 'completada' && (!editTask || editTask.status !== 'completada')) {
        payload.completed_at = new Date().toISOString();
      }

      if (editTask) {
        const { error } = await supabase
          .from('tasks')
          .update(payload)
          .eq('id', editTask.id);
        if (error) throw error;
        toast.success('Actividad actualizada correctamente.');
      } else {
        payload.created_by = profile?.id ?? null;
        const { error } = await supabase.from('tasks').insert(payload);
        if (error) throw error;
        toast.success('Nueva actividad creada en el tablero.');
      }

      setShowModal(false);
      await loadData();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No fue posible guardar la actividad.';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const moveTask = useCallback(async (taskId: string, newStatus: TaskStatusKey) => {
    try {
      const supabase = createClient();
      const nowIso = new Date().toISOString();
      const update: TaskMutationPayload = {
        status: newStatus,
        updated_at: nowIso,
      };
      if (newStatus === 'completada') {
        update.completed_at = nowIso;
      }
      const { error } = await supabase.from('tasks').update(update).eq('id', taskId);
      if (error) throw error;

      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, ...update } : t)),
      );
      const col = getStatusCol(newStatus);
      toast.success(`Estado actualizado a ${col.label}.`);
    } catch {
      toast.error('No se pudo mover la actividad de estado.');
    }
  }, []);

  const confirmDeleteTask = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('tasks')
        .delete()
        .eq('id', deleteTarget.id);
      if (error) throw error;

      if (selectedTaskId === deleteTarget.id) {
        setSelectedTaskId(null);
      }
      setDeleteTarget(null);
      toast.success('Actividad eliminada permanentemente.');
      await loadData();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo eliminar la actividad.';
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  const addComment = async () => {
    if (!newComment.trim() || !selectedTask) return;
    setSendingComment(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from('task_comments').insert({
        task_id: selectedTask.id,
        user_id: profile?.id,
        content: newComment.trim(),
      });
      if (error) throw error;
      setNewComment('');
      await loadComments(selectedTask.id);
      toast.success('Comentario registrado.');
    } catch {
      toast.error('No fue posible publicar el comentario.');
    } finally {
      setSendingComment(false);
    }
  };

  /* ─── Indicadores KPI y barra segmentada ───────────────────────────────── */

  const completionPct =
    filteredTasks.length > 0
      ? Math.round((completedCount / filteredTasks.length) * 100)
      : 0;

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'total',
        label: hasPlannerFilters ? 'Actividades Filtradas' : 'Total Actividades',
        value: filteredTasks.length.toLocaleString('es-CO'),
        hint: hasPlannerFilters
          ? `de ${roleScopedTasks.length} asignadas · ${pendingCount} pend.`
          : `${pendingCount} pendientes por iniciar`,
        icon: <LayoutGrid aria-hidden="true" />,
        active: filterStatus === 'all' && !hasPlannerFilters,
        onClick: () => handleStatusToggle('all'),
      },
      {
        id: 'activas',
        label: 'En Progreso y Revisión',
        value: (inProgressCount + reviewCount).toLocaleString('es-CO'),
        hint: `${inProgressCount} en ejecución · ${reviewCount} en revisión`,
        badge: { text: 'Activas', tone: 'info' },
        active: filterStatus === 'activas',
        onClick: () => handleStatusToggle('activas'),
      },
      {
        id: 'completadas',
        label: 'Completadas',
        value: completedCount.toLocaleString('es-CO'),
        hint: `${completionPct}% de avance sobre la vista`,
        badge: { text: `${completionPct}%`, tone: 'success' },
        active: filterStatus === 'completada',
        onClick: () => handleStatusToggle('completada'),
      },
      {
        id: 'vencidas',
        label: 'Alertas de Vencimiento',
        value: overdueCount.toLocaleString('es-CO'),
        hint:
          overdueCount > 0 ? 'Requieren atención prioritaria' : 'Cronograma al día',
        badge:
          overdueCount > 0
            ? { text: 'Atención', tone: 'danger' }
            : { text: 'Al día', tone: 'primary' },
        active: filterStatus === 'vencidas',
        onClick: () => handleStatusToggle('vencidas'),
      },
    ],
    [
      hasPlannerFilters,
      filteredTasks.length,
      roleScopedTasks.length,
      pendingCount,
      inProgressCount,
      reviewCount,
      completedCount,
      completionPct,
      overdueCount,
      filterStatus,
      handleStatusToggle,
    ],
  );

  const statusSegments = useMemo<MetrikSegmentItem[]>(
    () => [
      {
        id: 'pendiente',
        label: 'Pendiente',
        value: pendingCount,
        tone: 'neutral',
        detail: `${pendingCount}`,
      },
      {
        id: 'en_progreso',
        label: 'En Progreso',
        value: inProgressCount,
        tone: 'info',
        detail: `${inProgressCount}`,
      },
      {
        id: 'revision',
        label: 'Revisión',
        value: reviewCount,
        tone: 'warning',
        detail: `${reviewCount}`,
      },
      {
        id: 'completada',
        label: 'Completada',
        value: completedCount,
        tone: 'success',
        detail: `${completedCount}`,
      },
    ],
    [pendingCount, inProgressCount, reviewCount, completedCount],
  );

  const categoryChipItems = useMemo<MetrikChipFilterItem<CategoryFilterValue>[]>(() => {
    const totalForChips = Object.values(categoryCounts).reduce((a, b) => a + b, 0);
    return [
      { value: 'all', label: 'Todas', count: totalForChips },
      ...CATEGORY_OPTIONS.map((c) => {
        const Icon = c.icon;
        return {
          value: c.value as CategoryFilterValue,
          label: c.label,
          count: categoryCounts[c.value],
          icon: <Icon aria-hidden="true" />,
        };
      }),
    ];
  }, [categoryCounts]);

  /* ─── Columnas para Lista Operativa (<MetrikDataTable />) ──────────────── */

  const tableColumns = useMemo<ColumnDef<Task>[]>(() => {
    return [
      {
        id: 'tarea',
        header: 'Actividad',
        accessorFn: (row) => row.title,
        cell: ({ row }) => {
          const t = row.original;
          const journalName = t.journal_id ? journalsById.get(t.journal_id) : null;
          return (
            <div className="min-w-0 space-y-0.5">
              <button
                type="button"
                onClick={() => openDetail(t)}
                className="text-left font-medium text-fg hover:text-primary transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm break-words"
              >
                {t.title}
              </button>
              {journalName ? (
                <div className="font-mono text-[11px] text-fg-subtle truncate">
                  {journalName}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'estado',
        header: 'Estado',
        accessorFn: (row) => getStatusCol(row.status).order,
        cell: ({ row }) => {
          const sc = getStatusCol(row.original.status);
          return (
            <Badge tone={sc.badgeTone} size="sm" dot>
              {sc.label}
            </Badge>
          );
        },
      },
      {
        id: 'prioridad',
        header: 'Prioridad',
        accessorFn: (row) => getPriorityConfig(row.priority).weight,
        cell: ({ row }) => {
          const pr = getPriorityConfig(row.original.priority);
          return (
            <Badge tone={pr.badgeTone} size="sm">
              {pr.label}
            </Badge>
          );
        },
      },
      {
        id: 'responsable',
        header: 'Responsable',
        accessorFn: (row) => getUserName(row.assigned_to),
        cell: ({ row }) => {
          const assigned = row.original.assigned_to
            ? usersById.get(row.original.assigned_to)
            : undefined;
          const label = getUserName(row.original.assigned_to);
          return (
            <div className="inline-flex items-center gap-2 min-w-0">
              <Avatar size="sm">
                {assigned?.avatar_url ? (
                  <AvatarImage src={assigned.avatar_url} alt="" />
                ) : null}
                <AvatarFallback>
                  {(assigned?.full_name || assigned?.email || '?')[0]}
                </AvatarFallback>
              </Avatar>
              <span className="text-sm text-fg truncate">{label}</span>
            </div>
          );
        },
      },
      {
        id: 'vencimiento',
        header: 'Fecha límite',
        accessorFn: (row) =>
          row.due_date ? parseLocalDay(row.due_date).getTime() : Number.MAX_SAFE_INTEGER,
        cell: ({ row }) => {
          const t = row.original;
          if (!t.due_date) {
            return <span className="text-xs text-fg-subtle">Sin fecha</span>;
          }
          const overdue = checkIsOverdue(t, referenceNowMs);
          const formatted = parseLocalDay(t.due_date).toLocaleDateString('es-CO');
          return (
            <div className="inline-flex flex-wrap items-center gap-1.5 tabular-nums sm:whitespace-nowrap">
              <span
                className={cn(
                  'font-mono text-xs',
                  overdue ? 'font-semibold text-danger' : 'text-fg-muted',
                )}
              >
                {formatted}
              </span>
              {overdue ? (
                <Badge tone="danger" size="sm">
                  Vencida
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'categoria',
        header: 'Categoría',
        accessorFn: (row) => getCategoryConfig(row.category).label,
        cell: ({ row }) => {
          const cat = getCategoryConfig(row.original.category);
          const Icon = cat.icon;
          return (
            <span className="inline-flex items-center gap-1.5 text-xs text-fg-muted">
              <Icon className="size-3.5 text-fg-subtle shrink-0" aria-hidden="true" />
              <span>{cat.label}</span>
            </span>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => (
          <div data-stack-full="true" className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Eye aria-hidden="true" />}
              onClick={() => openDetail(row.original)}
            >
              Detalle
            </Button>
          </div>
        ),
      },
    ];
  }, [journalsById, usersById, getUserName, openDetail, referenceNowMs]);

  const searchTaskFn = useCallback(
    (task: Task, q: string): boolean => {
      if (task.title.toLowerCase().includes(q)) return true;
      if (task.description && task.description.toLowerCase().includes(q)) return true;
      if (getUserName(task.assigned_to).toLowerCase().includes(q)) return true;
      if (getCategoryConfig(task.category).label.toLowerCase().includes(q)) return true;
      const jName = task.journal_id ? journalsById.get(task.journal_id) : undefined;
      if (jName && jName.toLowerCase().includes(q)) return true;
      return false;
    },
    [getUserName, journalsById],
  );

  /* ─── Resúmenes para filtros activos y compartir ───────────────────────── */

  const activeFilterLabels = useMemo(() => {
    const parts: string[] = [];
    if (filterStatus !== 'all') {
      if (filterStatus === 'activas') parts.push('Estado: En progreso y revisión');
      else if (filterStatus === 'vencidas') parts.push('Estado: Con fecha vencida');
      else parts.push(`Estado: ${getStatusCol(filterStatus).label}`);
    }
    if (filterCategory !== 'all') {
      parts.push(`Categoría: ${getCategoryConfig(filterCategory).label}`);
    }
    if (filterPriority !== 'all') {
      parts.push(`Prioridad: ${getPriorityConfig(filterPriority).label}`);
    }
    if (filterUser !== 'all') {
      parts.push(`Responsable: ${getUserName(filterUser)}`);
    }
    return parts;
  }, [filterStatus, filterCategory, filterPriority, filterUser, getUserName]);

  const shareSummary = `Planificador Editorial Unisimón: ${filteredTasks.length} actividades (${completedCount} completadas, ${inProgressCount + reviewCount} en curso/revisión, ${overdueCount} vencidas).`;
  const tableResetKey = `${filterStatus}|${filterUser}|${filterPriority}|${filterCategory}`;

  if (loading && tasks.length === 0) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={4} rows={5} />
      </MetrikPageShell>
    );
  }

  return (
    <MetrikPageShell>
      <MetrikPageHeader
        eyebrow="GESTIÓN OPERATIVA Y CRONOGRAMAS"
        badgeText={isReadOnly ? 'Solo lectura' : 'Tablero colaborativo'}
        badgeTone={isReadOnly ? 'neutral' : 'primary'}
        title="Planificador de Actividades Editoriales"
        description="Tablero Kanban y lista operativa para asignar, priorizar y dar seguimiento a entregables de revistas OJS, libros del Sello Editorial y tareas transversales."
        actions={
          <>
            <div
              role="group"
              aria-label="Selector de vista del planificador"
              className="inline-flex items-center rounded-lg border border-border bg-surface-muted p-0.5 gap-0.5"
            >
              <Button
                type="button"
                size="sm"
                variant={viewMode === 'kanban' ? 'secondary' : 'ghost'}
                leftIcon={<LayoutGrid aria-hidden="true" />}
                aria-pressed={viewMode === 'kanban'}
                onClick={() => handleViewChange('kanban')}
                className={cn(
                  viewMode === 'kanban' && 'bg-surface shadow-xs text-fg',
                )}
              >
                Kanban
              </Button>
              <Button
                type="button"
                size="sm"
                variant={viewMode === 'list' ? 'secondary' : 'ghost'}
                leftIcon={<List aria-hidden="true" />}
                aria-pressed={viewMode === 'list'}
                onClick={() => handleViewChange('list')}
                className={cn(
                  viewMode === 'list' && 'bg-surface shadow-xs text-fg',
                )}
              >
                <span>Lista</span>
                <span className="font-mono text-[11px] tabular-nums text-fg-subtle ml-1">
                  ({filteredTasks.length})
                </span>
              </Button>
            </div>

            <MetrikShareViewButton
              title="Planificador Editorial — SIGED Unisimón"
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
                Nueva Tarea
              </Button>
            ) : null}
          </>
        }
      />

      {errorMessage ? (
        <MetrikErrorState message={errorMessage} onRetry={() => void loadData()} />
      ) : null}

      <MetrikKpiStrip columns={4} items={kpiItems} />

      {/* Barra proporcional por los 4 estados + filtros operativos */}
      <Card className="w-full max-w-full min-w-0 rounded-xl">
        <CardContent className="p-4 sm:px-5 sm:py-4 space-y-4">
          {filteredTasks.length > 0 ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Conciliación por etapa operativa
                </span>
                <span className="font-mono text-xs tabular-nums text-fg-muted">
                  {completedCount} / {filteredTasks.length} completadas ({completionPct}%)
                </span>
              </div>
              <MetrikSegmentedBar
                segments={statusSegments}
                ariaLabel="Distribución proporcional de tareas por estado"
              />
            </div>
          ) : null}

          <div className="space-y-3">
            <MetrikChipFilterBar
              items={categoryChipItems}
              value={filterCategory}
              onChange={handleCategoryChange}
              ariaLabel="Filtrar tareas por categoría"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="min-w-0 space-y-1">
                <Label
                  htmlFor="planner-filter-user"
                  className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle"
                >
                  Integrante
                </Label>
                <Select value={filterUser} onValueChange={handleUserChange}>
                  <SelectTrigger id="planner-filter-user" aria-label="Filtrar por integrante">
                    <SelectValue placeholder="Todos los integrantes" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos los integrantes</SelectItem>
                    {assignableUsers.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.full_name || u.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="min-w-0 space-y-1">
                <Label
                  htmlFor="planner-filter-priority"
                  className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle"
                >
                  Prioridad
                </Label>
                <Select value={filterPriority} onValueChange={handlePriorityChange}>
                  <SelectTrigger id="planner-filter-priority" aria-label="Filtrar por prioridad">
                    <SelectValue placeholder="Todas las prioridades" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas las prioridades</SelectItem>
                    {PRIORITY_OPTIONS.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="min-w-0 space-y-1">
                <Label
                  htmlFor="planner-filter-status"
                  className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle"
                >
                  Estado de flujo
                </Label>
                <Select value={filterStatus} onValueChange={handleStatusSelectChange}>
                  <SelectTrigger id="planner-filter-status" aria-label="Filtrar por estado">
                    <SelectValue placeholder="Todos los estados" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos los estados</SelectItem>
                    {STATUS_COLS.map((s) => (
                      <SelectItem key={s.key} value={s.key}>
                        {s.label}
                      </SelectItem>
                    ))}
                    <SelectItem value="activas">En progreso y revisión</SelectItem>
                    <SelectItem value="vencidas">Con fecha vencida</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <MetrikActiveFilterBar
        visible={hasPlannerFilters}
        summary={
          <span>
            Mostrando <strong className="tabular-nums">{filteredTasks.length}</strong> de{' '}
            <strong className="tabular-nums">{roleScopedTasks.length}</strong> actividades ·{' '}
            {activeFilterLabels.join(' · ')}
          </span>
        }
        onReset={resetAllFilters}
      />

      {/* ─── VISTA KANBAN RESPONSIVE O VISTA LISTA OPERATIVA ─── */}
      {viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 w-full max-w-full min-w-0">
          {STATUS_COLS.map((col) => {
            const colTasks = tasksByStatus[col.key];
            const ColIcon = col.icon;
            return (
              <section
                key={col.key}
                aria-label={`Columna ${col.label}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const taskId = e.dataTransfer.getData('taskId');
                  if (taskId && !isReadOnly) {
                    void moveTask(taskId, col.key);
                  }
                }}
                className="flex flex-col gap-2.5 min-w-0 rounded-xl border border-border bg-surface-muted/45 p-3 xl:min-h-[420px]"
              >
                <div
                  className={cn(
                    'flex items-center justify-between gap-2 rounded-lg border px-3 py-2',
                    col.headerSurfaceClass,
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <ColIcon className="size-4 shrink-0" aria-hidden="true" />
                    <h2 className="font-display text-sm font-semibold truncate">
                      {col.label}
                    </h2>
                  </div>
                  <Badge tone={col.badgeTone} size="sm" className="tabular-nums shrink-0">
                    {colTasks.length}
                  </Badge>
                </div>

                <div className="flex flex-col gap-2.5 min-w-0">
                  {colTasks.length > 0 ? (
                    colTasks.map((task) => (
                      <TaskKanbanCard
                        key={task.id}
                        task={task}
                        assignedUser={
                          task.assigned_to ? usersById.get(task.assigned_to) : undefined
                        }
                        journalName={
                          task.journal_id ? journalsById.get(task.journal_id) : undefined
                        }
                        isOverdue={checkIsOverdue(task, referenceNowMs)}
                        isSelected={selectedTaskId === task.id}
                        onSelect={() => openDetail(task)}
                        onMove={!isReadOnly ? moveTask : undefined}
                      />
                    ))
                  ) : (
                    <div className="rounded-lg border border-dashed border-border bg-surface/50 px-3 py-6 text-center text-xs text-fg-subtle">
                      Sin actividades en {col.label.toLowerCase()}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <MetrikSectionCard
          eyebrow="LISTA OPERATIVA"
          title="Seguimiento detallado de actividades"
          description="Filtra, ordena por prioridad o vencimiento y pulsa cualquier fila para consultar o comentar."
        >
          <MetrikDataTable
            columns={tableColumns}
            data={filteredTasks}
            resetKey={tableResetKey}
            searchFn={searchTaskFn}
            searchPlaceholder="Buscar por título, descripción, integrante o revista..."
            searchAriaLabel="Buscar actividades editoriales"
            stackOnMobile
            pageSize={20}
            onClearFilters={hasPlannerFilters ? resetAllFilters : undefined}
            emptyTitle="No se encontraron actividades"
            emptyDescription="Ajusta los filtros activos o registra una nueva tarea en el cronograma."
          />
        </MetrikSectionCard>
      )}

      {/* ─── SHEET RESPONSIVE: DETALLE Y COMENTARIOS DE TAREA ─── */}
      <MetrikResponsiveSheet
        open={selectedTask !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTaskId(null);
        }}
        eyebrow="DETALLE DE ACTIVIDAD"
        title={selectedTask?.title ?? 'Actividad editorial'}
        description={
          selectedTask
            ? `${getCategoryConfig(selectedTask.category).label}${
                selectedTask.journal_id && journalsById.get(selectedTask.journal_id)
                  ? ` · ${journalsById.get(selectedTask.journal_id)}`
                  : ''
              }`
            : undefined
        }
        desktopClassName="sm:max-w-xl"
      >
        {selectedTask ? (
          <div className="space-y-5">
            {/* Acciones rápidas superiores */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={getStatusCol(selectedTask.status).badgeTone} size="md" dot>
                  {getStatusCol(selectedTask.status).label}
                </Badge>
                <Badge tone={getPriorityConfig(selectedTask.priority).badgeTone} size="md">
                  Prioridad {getPriorityConfig(selectedTask.priority).label}
                </Badge>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <MetrikNativeShareButton
                  title={`Actividad: ${selectedTask.title}`}
                  text={`Actividad editorial: ${selectedTask.title} (${getStatusCol(selectedTask.status).label} · Prioridad ${getPriorityConfig(selectedTask.priority).label} · Responsable: ${getUserName(selectedTask.assigned_to)}).`}
                  size="sm"
                  variant="outline"
                />
                {!isReadOnly ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<Pencil aria-hidden="true" />}
                      onClick={() => openEdit(selectedTask)}
                    >
                      Editar
                    </Button>
                    {profile?.role !== 'apoyo_metrik' ||
                    selectedTask.created_by === profile?.id ? (
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        leftIcon={<Trash2 aria-hidden="true" />}
                        onClick={() => setDeleteTarget(selectedTask)}
                      >
                        Eliminar
                      </Button>
                    ) : null}
                  </>
                ) : null}
              </div>
            </div>

            {selectedTask.description ? (
              <div className="rounded-lg border border-border bg-surface-muted/40 p-3.5 text-sm text-fg leading-relaxed whitespace-pre-wrap break-words">
                {selectedTask.description}
              </div>
            ) : null}

            {/* Cambio rápido de estado */}
            {!isReadOnly ? (
              <div className="space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Mover a etapa
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {STATUS_COLS.map((col) => {
                    const active = selectedTask.status === col.key;
                    const Icon = col.icon;
                    return (
                      <Button
                        key={col.key}
                        type="button"
                        size="sm"
                        variant={active ? 'secondary' : 'outline'}
                        leftIcon={<Icon aria-hidden="true" />}
                        aria-pressed={active}
                        onClick={() => {
                          if (!active) void moveTask(selectedTask.id, col.key);
                        }}
                        className={cn(
                          'justify-start',
                          active && 'border-primary bg-primary-soft text-teal-800',
                        )}
                      >
                        <span className="truncate">{col.label}</span>
                      </Button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Ficha de metadatos */}
            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5">
              <DetailMetaRow
                icon={<User aria-hidden="true" />}
                label="Asignado a"
                value={getUserName(selectedTask.assigned_to)}
              />
              <DetailMetaRow
                icon={<Flag aria-hidden="true" />}
                label="Prioridad"
                value={getPriorityConfig(selectedTask.priority).label}
              />
              <DetailMetaRow
                icon={<Calendar aria-hidden="true" />}
                label="Fecha límite"
                value={
                  selectedTask.due_date
                    ? parseLocalDay(selectedTask.due_date).toLocaleDateString('es-CO')
                    : 'Sin fecha definida'
                }
                emphasizeDanger={checkIsOverdue(selectedTask, referenceNowMs)}
              />
              <DetailMetaRow
                icon={<Tag aria-hidden="true" />}
                label="Categoría"
                value={getCategoryConfig(selectedTask.category).label}
              />
              {selectedTask.journal_id && journalsById.get(selectedTask.journal_id) ? (
                <DetailMetaRow
                  icon={<BookOpen aria-hidden="true" />}
                  label="Revista OJS"
                  value={journalsById.get(selectedTask.journal_id) ?? ''}
                />
              ) : null}
              {selectedTask.created_by ? (
                <DetailMetaRow
                  icon={<User aria-hidden="true" />}
                  label="Creado por"
                  value={getUserName(selectedTask.created_by)}
                />
              ) : null}
            </div>

            {/* Hilo de comentarios */}
            <div className="border-t border-border pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-fg inline-flex items-center gap-2">
                  <MessageSquare className="size-4 text-fg-subtle" aria-hidden="true" />
                  <span>Comentarios</span>
                </h3>
                <Badge tone="neutral" size="sm" className="tabular-nums">
                  {comments.length}
                </Badge>
              </div>

              <div className="space-y-2">
                {loadingComments ? (
                  <div className="flex items-center gap-2 py-4 text-xs text-fg-muted">
                    <Spinner size="sm" />
                    <span>Cargando comentarios...</span>
                  </div>
                ) : comments.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border bg-surface-muted/30 px-3 py-4 text-center text-xs text-fg-subtle">
                    Sin comentarios registrados todavía.
                  </p>
                ) : (
                  comments.map((c) => {
                    const commenter = usersById.get(c.user_id);
                    return (
                      <div
                        key={c.id}
                        className="rounded-lg border border-border bg-surface-muted/40 px-3 py-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-fg truncate">
                            {commenter?.full_name || commenter?.email || 'Integrante'}
                          </span>
                          <span className="font-mono text-[11px] text-fg-subtle tabular-nums shrink-0">
                            {new Date(c.created_at).toLocaleDateString('es-CO')}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-fg-muted leading-snug break-words">
                          {c.content}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              {!isReadOnly ? (
                <div className="flex items-center gap-2 pt-1">
                  <Input
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void addComment();
                      }
                    }}
                    placeholder="Escribe un comentario operativo..."
                    aria-label="Nuevo comentario para la actividad"
                    disabled={sendingComment}
                  />
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    loading={sendingComment}
                    disabled={sendingComment || !newComment.trim()}
                    leftIcon={<Send aria-hidden="true" />}
                    onClick={() => void addComment()}
                    className="shrink-0"
                  >
                    Enviar
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* ─── SHEET RESPONSIVE: CREAR / EDITAR TAREA ─── */}
      <MetrikResponsiveSheet
        open={showModal}
        onOpenChange={setShowModal}
        eyebrow={editTask ? 'EDICIÓN DE ACTIVIDAD' : 'NUEVA ACTIVIDAD EDITORIAL'}
        title={editTask ? 'Editar tarea' : 'Registrar nueva tarea'}
        description="Asigna responsable, prioridad, categoría y fecha compromiso para seguimiento del equipo."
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
              disabled={saving || !title.trim()}
              onClick={() => void handleSave()}
            >
              {editTask ? 'Guardar cambios' : 'Crear tarea'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="task-title" required>
              Título de la actividad
            </Label>
            <Input
              id="task-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Corrección de estilo fascículo Vol. 28 N.º 2"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-description">Descripción e instrucciones</Label>
            <Textarea
              id="task-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detalles técnicos, entregables esperados o enlaces de referencia..."
              rows={3}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="task-status">Estado</Label>
              <Select
                value={status}
                onValueChange={(v) => setStatus(v as TaskStatusKey)}
              >
                <SelectTrigger id="task-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-toast">
                  {STATUS_COLS.map((s) => (
                    <SelectItem key={s.key} value={s.key}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="task-priority">Prioridad</Label>
              <Select
                value={priority}
                onValueChange={(v) => setPriority(v as PriorityKey)}
              >
                <SelectTrigger id="task-priority">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-toast">
                  {PRIORITY_OPTIONS.map((p) => (
                    <SelectItem key={p.value} value={p.value}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="task-assigned">Asignar a</Label>
              <Select value={assignedTo} onValueChange={setAssignedTo}>
                <SelectTrigger id="task-assigned">
                  <SelectValue placeholder="Sin asignar" />
                </SelectTrigger>
                <SelectContent className="z-toast">
                  <SelectItem value={UNASSIGNED_SELECT_VALUE}>Sin asignar</SelectItem>
                  {assignableUsers.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.full_name || u.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="task-category">Categoría</Label>
              <Select
                value={category}
                onValueChange={(v) => setCategory(v as CategoryKey)}
              >
                <SelectTrigger id="task-category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-toast">
                  {CATEGORY_OPTIONS.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="task-due-date">Fecha límite</Label>
              <Input
                id="task-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>

            {category === 'revista' ? (
              <div className="space-y-1.5">
                <Label htmlFor="task-journal">Revista asociada</Label>
                <Select value={journalId} onValueChange={setJournalId}>
                  <SelectTrigger id="task-journal">
                    <SelectValue placeholder="Seleccionar revista..." />
                  </SelectTrigger>
                  <SelectContent className="z-toast">
                    <SelectItem value={NO_JOURNAL_SELECT_VALUE}>
                      Sin revista específica
                    </SelectItem>
                    {journals.map((j) => (
                      <SelectItem key={j.id} value={j.id}>
                        {j.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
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
            <AlertDialogTitle>¿Eliminar actividad permanentemente?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará la tarea{' '}
              <strong className="text-fg">{deleteTarget?.title}</strong> junto con su
              historial de seguimiento. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void confirmDeleteTask();
              }}
              className="bg-danger text-white hover:bg-coral-700"
            >
              {deleting ? 'Eliminando...' : 'Eliminar tarea'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MetrikPageShell>
  );
}

/* ─── Subcomponentes Tipados ─────────────────────────────────────────────── */

interface TaskKanbanCardProps {
  task: Task;
  assignedUser?: UserProfileRow;
  journalName?: string;
  isOverdue: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onMove?: (taskId: string, newStatus: TaskStatusKey) => Promise<void>;
}

function TaskKanbanCard({
  task,
  assignedUser,
  journalName,
  isOverdue,
  isSelected,
  onSelect,
  onMove,
}: TaskKanbanCardProps) {
  const pr = getPriorityConfig(task.priority);
  const cat = getCategoryConfig(task.category);
  const CatIcon = cat.icon;
  const currentIdx = STATUS_COLS.findIndex((s) => s.key === task.status);
  const prevCol = currentIdx > 0 ? STATUS_COLS[currentIdx - 1] : null;
  const nextCol =
    currentIdx >= 0 && currentIdx < STATUS_COLS.length - 1
      ? STATUS_COLS[currentIdx + 1]
      : null;

  return (
    <Card
      draggable={Boolean(onMove)}
      onDragStart={(e) => {
        if (!onMove) return;
        e.dataTransfer.setData('taskId', task.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      className={cn(
        'w-full min-w-0 rounded-xl border bg-surface p-3 transition-colors duration-fast shadow-xs',
        onMove ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
        isSelected
          ? 'border-primary ring-2 ring-primary/25'
          : 'border-border hover:border-border-strong',
      )}
    >
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={onSelect}
            className="text-left font-sans text-sm font-semibold text-fg leading-snug hover:text-primary transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm flex-1 min-w-0 break-words"
          >
            {task.title}
          </button>
          <Badge tone={pr.badgeTone} size="sm" className="shrink-0">
            {pr.label}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-fg-muted">
          <span className="inline-flex items-center gap-1">
            <CatIcon className="size-3 text-fg-subtle shrink-0" aria-hidden="true" />
            <span>{cat.label}</span>
          </span>
          {journalName ? (
            <span className="font-mono text-[10.5px] text-fg-subtle truncate max-w-full">
              · {journalName}
            </span>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={onSelect}
            className="inline-flex items-center gap-1.5 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          >
            <Avatar size="sm">
              {assignedUser?.avatar_url ? (
                <AvatarImage src={assignedUser.avatar_url} alt="" />
              ) : null}
              <AvatarFallback>
                {(assignedUser?.full_name || assignedUser?.email || '?')[0]}
              </AvatarFallback>
            </Avatar>
            <span className="text-xs text-fg-muted truncate">
              {assignedUser?.full_name?.split(' ')[0] ||
                assignedUser?.email ||
                'Sin asignar'}
            </span>
          </button>

          {task.due_date ? (
            <Badge
              tone={isOverdue ? 'danger' : 'neutral'}
              size="sm"
              className="font-mono tabular-nums shrink-0"
            >
              {parseLocalDay(task.due_date).toLocaleDateString('es-CO', {
                day: 'numeric',
                month: 'short',
              })}
            </Badge>
          ) : null}
        </div>

        {onMove && (prevCol || nextCol) ? (
          <div className="flex items-center justify-between gap-1.5 border-t border-border pt-2">
            {prevCol ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<ChevronLeft aria-hidden="true" />}
                onClick={(e) => {
                  e.stopPropagation();
                  void onMove(task.id, prevCol.key);
                }}
                className="h-7 px-2 text-[11px] text-fg-muted"
              >
                {prevCol.label}
              </Button>
            ) : (
              <span />
            )}
            {nextCol ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                rightIcon={<ChevronRight aria-hidden="true" />}
                onClick={(e) => {
                  e.stopPropagation();
                  void onMove(task.id, nextCol.key);
                }}
                className="h-7 px-2 text-[11px] text-fg-muted ml-auto"
              >
                {nextCol.label}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

interface DetailMetaRowProps {
  icon: ReactNode;
  label: string;
  value: string;
  emphasizeDanger?: boolean;
}

function DetailMetaRow({
  icon,
  label,
  value,
  emphasizeDanger = false,
}: DetailMetaRowProps) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <div className="inline-flex items-center gap-2 text-fg-muted shrink-0">
        <span className="text-fg-subtle [&>svg]:size-3.5">{icon}</span>
        <span>{label}</span>
      </div>
      <span
        className={cn(
          'font-medium text-right break-words tabular-nums',
          emphasizeDanger ? 'text-danger font-semibold' : 'text-fg',
        )}
      >
        {value}
      </span>
    </div>
  );
}
