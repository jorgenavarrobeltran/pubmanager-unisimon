'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  Badge,
  Button,
  EmptyState,
  MetrikErrorState,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  Skeleton,
  Tabs,
  TabsTrigger,
  type MetrikBadgeTone,
} from '@/components/ui/metrik-patterns';

type TaskViewFilter = 'mine' | 'team';

interface TaskRow {
  id: string;
  title: string;
  status: string;
  priority: string;
  due_date: string | null;
  assigned_to: string | null;
}

function isTaskOverdue(dueDate: string | null): boolean {
  if (!dueDate) return false;
  const trimmed = dueDate.trim();
  if (!trimmed) return false;
  const parsed =
    trimmed.length === 10
      ? new Date(`${trimmed}T23:59:59`)
      : new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getTime() < Date.now();
}

function formatDueDate(dueDate: string): string {
  const trimmed = dueDate.trim();
  const parsed =
    trimmed.length === 10
      ? new Date(`${trimmed}T12:00:00`)
      : new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return dueDate;
  return parsed.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
}

function resolvePriorityBadge(priority: string): {
  label: string;
  tone: MetrikBadgeTone;
} {
  const normalized = (priority || '').toLowerCase().trim();
  if (normalized === 'alta') {
    return { label: 'Prioridad alta', tone: 'danger' };
  }
  if (normalized === 'media') {
    return { label: 'Prioridad media', tone: 'warning' };
  }
  return { label: 'Prioridad baja', tone: 'success' };
}

function formatTaskStatus(status: string): string {
  const cleaned = (status || '').replace(/_/g, ' ').trim();
  if (!cleaned) return 'Pendiente';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export default function DashboardTasks() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const profileId = profile?.id ?? null;

  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [viewFilter, setViewFilter] = useState<TaskViewFilter>('mine');

  const loadTasks = useCallback(
    async (manual = false) => {
      if (!profileId) {
        setLoading(false);
        return;
      }

      if (manual) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMessage(null);

      try {
        const supabase = createClient();
        let query = supabase
          .from('tasks')
          .select('id, title, status, priority, due_date, assigned_to')
          .neq('status', 'completada')
          .order('due_date', { ascending: true, nullsFirst: false });

        if (!isAdmin || viewFilter === 'mine') {
          query = query.eq('assigned_to', profileId);
        }

        const { data, error } = await query.limit(5);
        if (error) {
          throw new Error(error.message);
        }

        setTasks((data as TaskRow[] | null) ?? []);
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'No fue posible consultar las tareas pendientes.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isAdmin, profileId, viewFilter],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadTasks(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadTasks]);

  return (
    <MetrikSectionCard
      eyebrow="PLANIFICADOR OPERATIVO"
      title="Tareas Prioritarias"
      description="Próximas entregas pendientes ordenadas por fecha de vencimiento."
      actions={
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            loading={refreshing}
            aria-label="Actualizar tareas prioritarias"
            onClick={() => void loadTasks(true)}
          >
            <RefreshCw aria-hidden="true" />
          </Button>
          <Button
            asChild
            variant="outline"
            size="sm"
            rightIcon={<ArrowUpRight aria-hidden="true" />}
          >
            <Link href="/planner">Ver planificador</Link>
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {isAdmin ? (
          <Tabs
            value={viewFilter}
            onValueChange={(next) =>
              setViewFilter(next === 'team' ? 'team' : 'mine')
            }
          >
            <MetrikScrollableTabsList>
              <TabsTrigger value="mine">Mis tareas</TabsTrigger>
              <TabsTrigger value="team">Del equipo</TabsTrigger>
            </MetrikScrollableTabsList>
          </Tabs>
        ) : null}

        {loading ? (
          <div className="space-y-2.5" role="status" aria-busy="true">
            <span className="sr-only">Cargando tareas prioritarias...</span>
            <Skeleton className="h-14 w-full rounded-lg" />
            <Skeleton className="h-14 w-full rounded-lg" />
            <Skeleton className="h-14 w-full rounded-lg" />
            <Skeleton className="h-14 w-full rounded-lg" />
          </div>
        ) : errorMessage ? (
          <MetrikErrorState
            title="Error al consultar el planificador"
            message={errorMessage}
            onRetry={() => void loadTasks(true)}
          />
        ) : tasks.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 aria-hidden="true" />}
            title="Sin tareas pendientes"
            description={
              viewFilter === 'team'
                ? 'El equipo editorial no registra entregas pendientes en este momento.'
                : 'No tienes tareas operativas pendientes en este momento.'
            }
            action={
              <Button
                asChild
                variant="outline"
                size="sm"
                rightIcon={<ArrowUpRight aria-hidden="true" />}
              >
                <Link href="/planner">Abrir planificador</Link>
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface overflow-hidden">
            {tasks.map((task) => {
              const priorityBadge = resolvePriorityBadge(task.priority);
              const overdue = isTaskOverdue(task.due_date);

              return (
                <li key={task.id} className="min-w-0">
                  <Link
                    href="/planner"
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-3.5 py-3 hover:bg-surface-muted/60 transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm font-semibold text-fg break-words">
                        {task.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={priorityBadge.tone} size="sm" dot>
                          {priorityBadge.label}
                        </Badge>
                        <Badge tone="neutral" size="sm">
                          {formatTaskStatus(task.status)}
                        </Badge>
                      </div>
                    </div>

                    {task.due_date ? (
                      <div className="shrink-0 flex items-center">
                        <Badge
                          tone={overdue ? 'danger' : 'info'}
                          size="sm"
                          className="tabular-nums"
                        >
                          <Clock
                            aria-hidden="true"
                            className="size-3 mr-1 shrink-0"
                          />
                          <span>
                            {overdue ? 'Vencida · ' : 'Vence · '}
                            {formatDueDate(task.due_date)}
                          </span>
                        </Badge>
                      </div>
                    ) : (
                      <div className="shrink-0 flex items-center">
                        <Badge tone="neutral" size="sm">
                          Sin fecha límite
                        </Badge>
                      </div>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </MetrikSectionCard>
  );
}
