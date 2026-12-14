'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  BellRing,
  Camera,
  CheckCheck,
  ChevronDown,
  Clock,
  DollarSign,
  FileSignature,
  HelpCircle,
  Inbox,
  KeyRound,
  LogOut,
  MailCheck,
  Menu,
  Moon,
  Sparkles,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  cn,
} from '@/components/ui/metrik-patterns';
import { useAuth } from '@/contexts/AuthContext';
import { useSigedTheme } from '@/lib/sigedTheme';
import { createClient } from '@/lib/supabase/client';

const TOPBAR_ROLE_LABELS: Record<string, string> = {
  admin: 'Administrador',
  vicerrector: 'Vicerrectoría de Inv.',
  director: 'Vista Ejecutiva',
  decano_facultad: 'Decanatura / Facultad',
  coord_proyectos: 'Coord. de Proyectos',
  gestor_firmas: 'Firmas Vicerrectoría',
  editor_libros: 'Gestora Editorial',
  editor_revista: 'Coeditor(a) Revista',
  admin_ojs: 'Admin. OJS (5 Revistas)',
  editor_jefe: 'Editor(a) en Jefe',
  coord_libros: 'Coord. de Libros',
  mentor: 'Mentor(a)',
  asistente: 'Apoyo Editorial',
  apoyo_metrik: 'Gestor Metri-K',
  apoyo_biblioteca: 'Dir. Biblioteca · Scopus',
  apoyo_aliado: 'Equipo Aliado',
  investigador: 'Docente Investigador',
};

type NotificationSeverity = 'info' | 'success' | 'warning' | 'critical';
type NotificationFilter = 'all' | 'unread' | 'sla';

interface NotificationItem {
  id: string;
  category: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  action_url: string | null;
  entity_code: string | null;
  actor_name: string | null;
  is_read: boolean;
  email_status: string;
  created_at: string;
}

interface NotificationsApiResponse {
  notifications?: NotificationItem[];
  unreadCount?: number;
}

interface ApprovalsSummaryResponse {
  totalMyPending?: number;
}

interface TrmResponse {
  trm?: {
    usdCop?: number;
    vigenciaDesde?: string;
  };
}

const APPROVAL_ROLES = new Set(['admin', 'vicerrector', 'gestor_firmas', 'editor_libros']);

const SEVERITY_CARD_STYLES: Record<
  NotificationSeverity,
  { dotClass: string; unreadClass: string }
> = {
  critical: {
    dotClass: 'bg-danger',
    unreadClass: 'bg-danger-soft/30 hover:bg-danger-soft/45 border-l-2 border-l-danger',
  },
  warning: {
    dotClass: 'bg-warning',
    unreadClass: 'bg-warning-soft/45 hover:bg-warning-soft/65 border-l-2 border-l-warning',
  },
  success: {
    dotClass: 'bg-success',
    unreadClass: 'bg-success-soft/35 hover:bg-success-soft/55 border-l-2 border-l-success',
  },
  info: {
    dotClass: 'bg-info',
    unreadClass: 'bg-info-soft/35 hover:bg-info-soft/55 border-l-2 border-l-info',
  },
};

function formatNotificationDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('es-CO', { day: '2-digit', month: 'short' });
}

export default function NotificationBellBar({
  onOpenMobileMenu,
}: {
  onOpenMobileMenu?: () => void;
} = {}) {
  const { profile, user, hasAccess, signOut } = useAuth();
  const { isDark, toggleTheme } = useSigedTheme();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState<number>(0);
  const [trmToday, setTrmToday] = useState<{ usdCop: number; vigenciaDesde?: string } | null>(null);
  const [syncingSla, setSyncingSla] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [pushPerm, setPushPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported',
  );
  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const isNatalyDirector =
    (profile?.email || '').toLowerCase().trim() === 'nataly.galan@unisimon.edu.co';
  const canUseApprovalsInbox = Boolean(
    (profile?.role && APPROVAL_ROLES.has(profile.role)) || isNatalyDirector,
  );
  const canSeeTrm = Boolean(
    profile?.role && ['admin', 'vicerrector', 'director', 'coord_proyectos'].includes(profile.role),
  );
  const canEvaluateSla = Boolean(
    profile?.role && !['investigador', 'decano_facultad', 'apoyo_metrik'].includes(profile.role),
  );

  const userId = user?.id ?? null;
  const userRole = profile?.role ?? null;
  const userEmail = (profile?.email || user?.email || '').toLowerCase().trim();
  const wsConnectedRef = useRef<boolean>(false);
  const lastHiddenAtRef = useRef<number>(0);

  const isRowTargetedToMe = useCallback(
    (row: Record<string, unknown>): boolean => {
      const targetMail = String(row.recipient_email || '')
        .toLowerCase()
        .trim();
      const targetRole = String(row.recipient_role || '').trim();
      const cat = String(row.category || '').trim();
      if (userRole === 'admin') {
        return (
          (Boolean(targetMail) && targetMail === userEmail) ||
          targetRole === 'admin' ||
          cat === 'sla' ||
          cat === 'cron'
        );
      }
      return (
        (Boolean(targetMail) && targetMail === userEmail) ||
        (Boolean(targetRole) && targetRole === userRole)
      );
    },
    [userEmail, userRole],
  );

  const loadNotifications = useCallback(async () => {
    if (!userId) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as NotificationsApiResponse;
        setNotifications(json.notifications ?? []);
        setUnreadCount(Number(json.unreadCount ?? 0));
      }
    } catch {
      // ignore transient network errors
    }
  }, [userId]);

  const loadAuxCounters = useCallback(async () => {
    if (!userId || !userRole) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    if (canUseApprovalsInbox) {
      fetch('/api/approvals-inbox?summary=1', { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<ApprovalsSummaryResponse>) : null))
        .then((j) => {
          if (j && typeof j.totalMyPending === 'number') {
            setPendingApprovalsCount(j.totalMyPending);
          }
        })
        .catch(() => {});
    }
    if (canSeeTrm) {
      fetch('/api/finance-reconciliation?onlyTrm=1', { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<TrmResponse>) : null))
        .then((j) => {
          if (typeof j?.trm?.usdCop === 'number' && j.trm.usdCop > 0) {
            setTrmToday({ usdCop: j.trm.usdCop, vigenciaDesde: j.trm.vigenciaDesde });
          }
        })
        .catch(() => {});
    }
  }, [userId, userRole, canUseApprovalsInbox, canSeeTrm]);

  useEffect(() => {
    if (!userId) return;
    const initTimer = window.setTimeout(() => {
      void loadNotifications();
      void loadAuxCounters();
    }, 0);

    // Evaluar vencimientos SLA como máximo 1 vez cada 30 minutos por sesión (evita llamadas repetidas al navegar)
    let tSla: number | undefined;
    if (userRole && !['investigador', 'decano_facultad', 'apoyo_metrik'].includes(userRole)) {
      const SLA_COOLDOWN_MS = 30 * 60 * 1000;
      let shouldRunSla = true;
      try {
        const lastRun = Number(window.sessionStorage.getItem('siged_sla_last_sync_ms') || 0);
        if (lastRun > 0 && Date.now() - lastRun < SLA_COOLDOWN_MS) {
          shouldRunSla = false;
        }
      } catch {
        // ignore storage errors
      }
      if (shouldRunSla) {
        tSla = window.setTimeout(() => {
          try {
            window.sessionStorage.setItem('siged_sla_last_sync_ms', String(Date.now()));
          } catch {
            // ignore
          }
          fetch('/api/notifications', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'sync_sla_alerts' }),
          }).catch(() => {});
        }, 3200);
      }
    }

    return () => {
      window.clearTimeout(initTimer);
      if (tSla !== undefined) {
        window.clearTimeout(tSla);
      }
    };
  }, [userId, userRole, loadNotifications, loadAuxCounters]);

  // Register lightweight PWA Service Worker + Optimistic VoBo listener
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          swRegRef.current = reg;
        })
        .catch(() => {});
    }

    const onOptimisticVoBo = (e: Event) => {
      const detail = (e as CustomEvent<{ delta?: number; exact?: number }>).detail;
      if (!detail) return;
      if (typeof detail.exact === 'number') {
        setPendingApprovalsCount(Math.max(0, detail.exact));
      } else if (typeof detail.delta === 'number') {
        const deltaValue = detail.delta;
        setPendingApprovalsCount((prev) => Math.max(0, prev + deltaValue));
      }
    };
    window.addEventListener('pubmanager-approvals-updated', onOptimisticVoBo);
    return () => window.removeEventListener('pubmanager-approvals-updated', onOptimisticVoBo);
  }, []);

  // Sync App Badging API (globito contador en el ícono instalado en celular/escritorio)
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    const navWithBadge = navigator as Navigator & {
      setAppBadge?: (count?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    const badgeTotal = Math.max(
      0,
      unreadCount + (canUseApprovalsInbox ? pendingApprovalsCount : 0),
    );
    if (badgeTotal > 0 && typeof navWithBadge.setAppBadge === 'function') {
      navWithBadge.setAppBadge(badgeTotal).catch(() => {});
    } else if (badgeTotal === 0 && typeof navWithBadge.clearAppBadge === 'function') {
      navWithBadge.clearAppBadge().catch(() => {});
    }
  }, [unreadCount, pendingApprovalsCount, canUseApprovalsInbox]);

  const requestMobilePushAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setPushPerm(perm);
      if (perm === 'granted' && swRegRef.current) {
        swRegRef.current
          .showNotification('SIGED Unisimón — Alertas Activas', {
            body: 'Recibirás avisos inmediatos en este dispositivo cuando ingrese un VoBo o trámite urgente.',
            icon: '/boletin/monograma-unisimon.png',
            badge: '/boletin/monograma-unisimon.png',
            data: { url: '/' },
          })
          .catch(() => {});
      }
    } catch {
      // ignore
    }
  };

  // Canal WebSocket puro (Supabase Realtime `wss://`) sin polling repetitivo HTTP
  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`pubmanager-live-bell-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'app_notifications' },
        (payload: {
          eventType?: string;
          new?: Record<string, unknown>;
          old?: Record<string, unknown>;
        }) => {
          const ev = payload.eventType;
          const newRow = payload.new;
          const oldRow = payload.old;

          if (ev === 'INSERT' && newRow && newRow.id) {
            if (!isRowTargetedToMe(newRow)) return;
            const mapped: NotificationItem = {
              id: String(newRow.id),
              category: String(newRow.category || 'sistema'),
              severity: (newRow.severity as NotificationSeverity) || 'info',
              title: String(newRow.title || 'Nueva notificación'),
              message: String(newRow.message || ''),
              action_url: newRow.action_url ? String(newRow.action_url) : null,
              entity_code: newRow.entity_code ? String(newRow.entity_code) : null,
              actor_name: newRow.actor_name ? String(newRow.actor_name) : null,
              is_read: Boolean(newRow.is_read),
              email_status: String(newRow.email_status || 'skipped'),
              created_at: String(newRow.created_at || new Date().toISOString()),
            };

            setNotifications((prev) => {
              if (prev.some((n) => n.id === mapped.id)) return prev;
              const next = [mapped, ...prev].slice(0, 60);
              setUnreadCount(next.filter((x) => !x.is_read).length);
              return next;
            });

            if (canUseApprovalsInbox) {
              void loadAuxCounters();
            }

            if (
              typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              const title = mapped.title || 'Nueva alerta en SIGED';
              const body = mapped.message || '';
              const url = mapped.action_url || '/';
              if (swRegRef.current) {
                swRegRef.current
                  .showNotification(title, {
                    body,
                    icon: '/boletin/monograma-unisimon.png',
                    badge: '/boletin/monograma-unisimon.png',
                    data: { url },
                  })
                  .catch(() => {});
              } else {
                try {
                  new Notification(title, {
                    body,
                    icon: '/boletin/monograma-unisimon.png',
                  });
                } catch {
                  // ignore
                }
              }
            }
          } else if (ev === 'UPDATE' && newRow && newRow.id) {
            const targetId = String(newRow.id);
            setNotifications((prev) => {
              if (!prev.some((n) => n.id === targetId)) return prev;
              const next = prev.map((n) =>
                n.id === targetId
                  ? { ...n, is_read: Boolean(newRow.is_read) }
                  : n,
              );
              setUnreadCount(next.filter((x) => !x.is_read).length);
              return next;
            });
          } else if (ev === 'DELETE' && oldRow && oldRow.id) {
            const targetId = String(oldRow.id);
            setNotifications((prev) => {
              if (!prev.some((n) => n.id === targetId)) return prev;
              const next = prev.filter((n) => n.id !== targetId);
              setUnreadCount(next.filter((x) => !x.is_read).length);
              return next;
            });
          }
        },
      )
      .subscribe((status: string) => {
        wsConnectedRef.current = status === 'SUBSCRIBED';
      });

    // Solo respaldar cada 5 min si el WebSocket estuviera desconectado Y la pestaña está visible en primer plano
    const degradedFallbackInterval = window.setInterval(() => {
      if (
        !wsConnectedRef.current &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible'
      ) {
        void loadNotifications();
      }
    }, 300_000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        lastHiddenAtRef.current = Date.now();
      } else if (
        document.visibilityState === 'visible' &&
        lastHiddenAtRef.current > 0 &&
        Date.now() - lastHiddenAtRef.current > 10 * 60 * 1000 &&
        !wsConnectedRef.current
      ) {
        void loadNotifications();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      wsConnectedRef.current = false;
      window.clearInterval(degradedFallbackInterval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void supabase.removeChannel(channel);
    };
  }, [
    userId,
    canUseApprovalsInbox,
    isRowTargetedToMe,
    loadNotifications,
    loadAuxCounters,
  ]);

  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (ev: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const markRead = async (id: string) => {
    await fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark_read', id }),
    });
    if (id === 'all') {
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } else {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    }
  };

  const handleOpenNotification = async (n: NotificationItem) => {
    if (!n.is_read) {
      await markRead(n.id);
    }
    setOpen(false);
    if (n.action_url) {
      let targetUrl = n.action_url;
      const focusParam = encodeURIComponent(n.id);
      if (
        targetUrl === '/mentorias' ||
        (n.category === 'mentorias' &&
          targetUrl.startsWith('/mentorias') &&
          !targetUrl.includes('tab='))
      ) {
        const qPart = n.actor_name ? `&q=${encodeURIComponent(n.actor_name)}` : '';
        targetUrl = `/mentorias?tab=registro${qPart}&t=${focusParam}`;
      } else if (n.category === 'mentorias' && targetUrl.startsWith('/mentorias')) {
        targetUrl = `${targetUrl}${targetUrl.includes('?') ? '&' : '?'}t=${focusParam}`;
      }
      router.push(targetUrl);
    }
  };

  const handleSyncSla = async () => {
    setSyncingSla(true);
    try {
      await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync_sla_alerts' }),
      });
      await loadNotifications();
    } finally {
      setSyncingSla(false);
    }
  };

  const handleSendTest = async () => {
    setSendingTest(true);
    try {
      await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_test' }),
      });
      await loadNotifications();
    } finally {
      setSendingTest(false);
    }
  };

  if (!user || !profile) return null;

  const slaCount = notifications.reduce(
    (acc, item) => (item.category === 'sla' ? acc + 1 : acc),
    0,
  );

  const filteredList = notifications.filter((n) => {
    if (filter === 'unread') return !n.is_read;
    if (filter === 'sla') return n.category === 'sla';
    return true;
  });

  const initials = (profile.full_name || profile.email || 'US')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const firstName = (profile.full_name || 'Mi Perfil').split(' ')[0] || 'Perfil';
  const roleLabel = TOPBAR_ROLE_LABELS[profile.role] || profile.role;
  const secondaryIdentity = profile.email?.endsWith('@docentes.unisimon.local')
    ? `Doc: ${profile.doc_id || ''}`
    : profile.email;

  return (
    <header className="metrik-scope print:hidden sticky top-0 z-30 h-12 sm:h-14 px-3 sm:px-6 bg-surface/95 backdrop-blur border-b border-border flex items-center justify-end gap-1.5 sm:gap-2.5">
      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={onOpenMobileMenu}
        aria-label="Abrir menú principal"
        className="lg:hidden mr-auto size-8 sm:size-9 shrink-0"
      >
        <Menu className="size-4" aria-hidden="true" />
      </Button>

      {canSeeTrm && trmToday !== null ? (
        <Link
          href={
            profile.role === 'admin' || profile.role === 'vicerrector'
              ? '/finances?tab=conciliacion'
              : '/apc'
          }
          title={
            profile.role === 'admin' || profile.role === 'vicerrector'
              ? 'TRM Oficial Superfinanciera · Clic para Conciliación Contable DataWave'
              : 'TRM Oficial Superfinanciera · Clic para Simulador Cambiario APC'
          }
          className="hidden md:inline-flex shrink-0 no-underline rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Badge
            tone="primary"
            size="sm"
            className="hidden md:inline-flex items-center gap-1 font-mono tabular-nums hover:opacity-90 transition-opacity"
          >
            <DollarSign className="size-3 shrink-0" aria-hidden="true" />
            <span>TRM Hoy: ${Math.round(trmToday.usdCop).toLocaleString('es-CO')} COP</span>
          </Badge>
        </Link>
      ) : null}

      {canUseApprovalsInbox ? (
        <Link
          href="/aprobaciones"
          className={cn(
            'inline-flex h-8 items-center gap-1.5 rounded-md border px-2 sm:px-3 text-xs font-medium no-underline transition-colors duration-fast shrink-0',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            pendingApprovalsCount > 0
              ? 'border-warning/50 bg-warning-soft/50 text-fg hover:bg-warning-soft/80'
              : 'border-border bg-surface text-fg hover:bg-surface-muted/70',
          )}
        >
          <FileSignature className="size-3.5 text-fg-muted shrink-0" aria-hidden="true" />
          <span className="md:hidden">VoBo</span>
          <span className="hidden md:inline">
            {isNatalyDirector ? 'Aprobar APC y Traducciones' : 'Firmas y VoBo'}
          </span>
          {pendingApprovalsCount > 0 ? (
            <Badge tone="warning" size="sm" className="tabular-nums">
              {pendingApprovalsCount}
            </Badge>
          ) : null}
        </Link>
      ) : null}

      {pushPerm === 'default' ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void requestMobilePushAlerts()}
          title="Activar notificaciones instantáneas en este dispositivo"
          leftIcon={<BellRing className="size-3.5 text-primary" aria-hidden="true" />}
          className="h-8 px-2 sm:px-2.5 text-xs shrink-0"
        >
          <span className="sm:hidden">Push</span>
          <span className="hidden sm:inline">Activar Push</span>
        </Button>
      ) : null}

      <Button
        asChild
        variant="ghost"
        size="sm"
        className="hidden lg:inline-flex h-8 px-2.5 text-xs text-fg-muted hover:text-fg shrink-0"
      >
        <Link
          href="/ayuda"
          aria-label="Centro de Ayuda y FAQ"
          title="Centro de Ayuda, Metodología de Medición, Preguntas Frecuentes y Buzón de Retroalimentación"
          className="no-underline inline-flex items-center gap-1.5"
        >
          <HelpCircle className="size-3.5 text-primary shrink-0" aria-hidden="true" />
          <span>Ayuda & FAQ</span>
        </Link>
      </Button>

      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={toggleTheme}
        aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
        title={isDark ? 'Cambiar a tema claro (predeterminado)' : 'Cambiar a tema oscuro'}
        className="size-8 shrink-0"
      >
        {isDark ? (
          <Sun className="size-3.5 text-warning" aria-hidden="true" />
        ) : (
          <Moon className="size-3.5 text-fg-muted" aria-hidden="true" />
        )}
      </Button>

      <div ref={dropdownRef} className="static sm:relative shrink-0">
        <Button
          type="button"
          variant={open ? 'secondary' : 'outline'}
          size="sm"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label="Campana de notificaciones"
          className={cn(
            'h-8 px-2.5 sm:px-3 text-xs gap-1.5',
            open && 'border-primary bg-primary-soft/50 text-fg',
          )}
        >
          <Bell className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Alertas</span>
          {unreadCount > 0 ? (
            <Badge tone="danger" size="sm" className="tabular-nums">
              {unreadCount > 99 ? '99+' : unreadCount}
            </Badge>
          ) : null}
        </Button>

        {open ? (
          <div
            role="dialog"
            aria-label="Centro de notificaciones en vivo"
            className="fixed inset-x-3 top-13 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[26rem] max-w-[calc(100vw-1.5rem)] bg-surface border border-border rounded-xl shadow-lg overflow-hidden z-50"
          >
            <div className="px-4 py-3 border-b border-border bg-surface flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-display text-sm font-semibold text-fg truncate">
                  Centro de Notificaciones
                </div>
                <div className="text-[11px] text-fg-muted tabular-nums mt-0.5">
                  {unreadCount} sin leer · Tiempo real + correo institucional
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {unreadCount > 0 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void markRead('all')}
                    title="Marcar todas como leídas"
                    leftIcon={<CheckCheck className="size-3.5" aria-hidden="true" />}
                    className="h-7 px-2 text-xs"
                  >
                    Marcar leídas
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setOpen(false)}
                  aria-label="Cerrar bandeja de notificaciones"
                  className="size-7 text-fg-muted hover:text-fg"
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            <div className="px-3 py-2 border-b border-border bg-surface-muted/50 flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Filtrar notificaciones"
                className="inline-flex items-center gap-1 rounded-lg bg-surface-muted p-0.5"
              >
                {(
                  [
                    { key: 'all', label: 'Todas', count: notifications.length },
                    { key: 'unread', label: 'No leídas', count: unreadCount },
                    { key: 'sla', label: 'SLA', count: slaCount },
                  ] as const
                ).map((tab) => {
                  const active = filter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFilter(tab.key)}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs transition-colors duration-fast tabular-nums',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active
                          ? 'bg-surface text-fg font-semibold shadow-xs'
                          : 'text-fg-muted hover:text-fg font-medium',
                      )}
                    >
                      <span>{tab.label}</span>
                      <span className="font-mono text-[10.5px] text-fg-subtle">
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {canEvaluateSla ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={syncingSla}
                    onClick={() => void handleSyncSla()}
                    leftIcon={<Clock className="size-3.5" aria-hidden="true" />}
                    className="h-7 px-2.5 text-xs bg-surface"
                  >
                    Evaluar SLA
                  </Button>
                ) : null}
                {profile.role === 'admin' ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    loading={sendingTest}
                    onClick={() => void handleSendTest()}
                    aria-label="Enviar alerta de prueba"
                    title="Enviar alerta de prueba"
                    className="size-7 text-fg-muted hover:text-primary"
                  >
                    <Sparkles className="size-3.5" aria-hidden="true" />
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="max-h-96 overflow-y-auto divide-y divide-border">
              {filteredList.length === 0 ? (
                <div className="px-5 py-9 text-center">
                  <div className="mx-auto mb-2.5 size-10 rounded-full bg-surface-muted text-fg-subtle flex items-center justify-center">
                    <Inbox className="size-5" aria-hidden="true" />
                  </div>
                  <p className="text-xs font-medium text-fg">Sin notificaciones</p>
                  <p className="text-xs text-fg-muted mt-0.5">
                    No tienes alertas registradas en esta vista.
                  </p>
                </div>
              ) : (
                filteredList.map((n) => {
                  const styleSpec =
                    SEVERITY_CARD_STYLES[n.severity] ?? SEVERITY_CARD_STYLES.info;
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => void handleOpenNotification(n)}
                      className={cn(
                        'w-full text-left px-4 py-3 transition-colors duration-fast',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                        n.is_read
                          ? 'bg-surface hover:bg-surface-muted/60'
                          : styleSpec.unreadClass,
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex items-center gap-2">
                          {!n.is_read ? (
                            <span
                              aria-hidden="true"
                              className={cn(
                                'size-2 rounded-full shrink-0',
                                styleSpec.dotClass,
                              )}
                            />
                          ) : null}
                          <span
                            className={cn(
                              'text-xs text-fg line-clamp-2',
                              n.is_read ? 'font-medium' : 'font-semibold',
                            )}
                          >
                            {n.title}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[10.5px] text-fg-subtle tabular-nums shrink-0">
                          <Clock className="size-3" aria-hidden="true" />
                          <span>{formatNotificationDate(n.created_at)}</span>
                        </span>
                      </div>

                      <p className="text-xs text-fg-muted mt-1 leading-relaxed line-clamp-3">
                        {n.message}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-fg-muted">
                        {n.entity_code ? (
                          <Badge tone="neutral" size="sm" className="font-mono">
                            {n.entity_code}
                          </Badge>
                        ) : null}
                        <span className="inline-flex items-center gap-1">
                          <MailCheck
                            className={cn(
                              'size-3 shrink-0',
                              n.email_status === 'sent' ? 'text-success' : 'text-fg-subtle',
                            )}
                            aria-hidden="true"
                          />
                          <span>
                            {n.email_status === 'sent'
                              ? 'Correo enviado'
                              : 'Registrada en bandeja'}
                          </span>
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        ) : null}
      </div>

      <DropdownMenu
        onOpenChange={(nextOpen) => {
          if (nextOpen) setOpen(false);
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Abrir menú de mi perfil"
            className={cn(
              'inline-flex h-8 sm:h-9 items-center gap-1.5 sm:gap-2 rounded-full border border-border bg-surface hover:bg-surface-muted/70 py-1 pl-1 pr-2 sm:pr-2.5 text-xs font-semibold text-fg transition-colors duration-fast shrink-0',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            )}
          >
            {profile.avatar_url ? (
              <Image
                src={profile.avatar_url}
                alt={profile.full_name || 'Mi perfil'}
                width={28}
                height={28}
                unoptimized
                className="size-6 sm:size-7 rounded-full object-cover ring-1 ring-primary/40 shrink-0"
              />
            ) : (
              <span className="size-6 sm:size-7 rounded-full bg-primary text-primary-fg text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                {initials}
              </span>
            )}
            <span className="hidden sm:inline max-w-28 truncate">{firstName}</span>
            <ChevronDown
              className="hidden sm:inline size-3.5 text-fg-subtle shrink-0"
              aria-hidden="true"
            />
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" sideOffset={8} className="w-64 rounded-xl p-1.5">
          <DropdownMenuLabel className="px-2.5 py-2 font-normal normal-case tracking-normal">
            <div className="flex items-center gap-2.5">
              {profile.avatar_url ? (
                <Image
                  src={profile.avatar_url}
                  alt={profile.full_name || 'Mi foto'}
                  width={36}
                  height={36}
                  unoptimized
                  className="size-9 rounded-lg object-cover ring-1 ring-primary/40 shrink-0"
                />
              ) : (
                <div className="size-9 rounded-lg bg-primary text-primary-fg font-display text-xs font-bold flex items-center justify-center shrink-0">
                  {initials}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-fg truncate">
                  {profile.full_name || 'Usuario Institucional'}
                </div>
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary truncate mt-0.5">
                  {roleLabel}
                </div>
                <div className="text-[11px] text-fg-muted truncate mt-0.5">
                  {secondaryIdentity}
                </div>
              </div>
            </div>
          </DropdownMenuLabel>

          <DropdownMenuSeparator />

          <DropdownMenuItem asChild className="cursor-pointer">
            <Link href="/perfil" className="no-underline flex items-center gap-2.5">
              <Camera className="size-4 text-primary shrink-0" aria-hidden="true" />
              <span>Mi Perfil y Subir Foto</span>
            </Link>
          </DropdownMenuItem>

          <DropdownMenuItem
            onSelect={() => {
              window.dispatchEvent(new CustomEvent('siged-open-password-modal'));
            }}
            className="cursor-pointer flex items-center gap-2.5"
          >
            <KeyRound className="size-4 text-fg-muted shrink-0" aria-hidden="true" />
            <span>Cambiar contraseña</span>
          </DropdownMenuItem>

          {hasAccess('mi-panel') ? (
            <DropdownMenuItem asChild className="cursor-pointer">
              <Link href="/mi-panel" className="no-underline flex items-center gap-2.5">
                <UserCheck className="size-4 text-info shrink-0" aria-hidden="true" />
                <span>Mi Panel 360°</span>
              </Link>
            </DropdownMenuItem>
          ) : null}

          <DropdownMenuItem
            onSelect={() => {
              toggleTheme();
            }}
            className="cursor-pointer flex items-center justify-between gap-2.5"
          >
            <span className="inline-flex items-center gap-2.5">
              {isDark ? (
                <Sun className="size-4 text-warning shrink-0" aria-hidden="true" />
              ) : (
                <Moon className="size-4 text-fg-muted shrink-0" aria-hidden="true" />
              )}
              <span>{isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}</span>
            </span>
            <Badge tone="neutral" size="sm">
              {isDark ? 'Oscuro' : 'Claro'}
            </Badge>
          </DropdownMenuItem>

          <DropdownMenuItem asChild className="cursor-pointer">
            <Link href="/ayuda" className="no-underline flex items-center gap-2.5">
              <HelpCircle className="size-4 text-fg-muted shrink-0" aria-hidden="true" />
              <span>Ayuda, Metodología y FAQ</span>
            </Link>
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <DropdownMenuItem
            destructive
            onSelect={() => {
              void signOut();
            }}
            className="cursor-pointer font-medium"
          >
            <LogOut className="size-4 shrink-0" aria-hidden="true" />
            <span>Cerrar sesión</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
