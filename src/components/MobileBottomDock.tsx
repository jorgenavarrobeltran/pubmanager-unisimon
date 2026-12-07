'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  Award,
  BarChart3,
  BookOpen,
  ClipboardList,
  DollarSign,
  FileSearch,
  FileSignature,
  GitBranch,
  Globe,
  GraduationCap,
  Handshake,
  HelpCircle,
  Languages,
  LayoutDashboard,
  Library,
  Menu,
  Presentation,
  Receipt,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  resolveEffectiveMobileDockOptions,
  type MobileDockIconName,
} from '@/lib/mobileDockCatalog';

const DOCK_ICON_MAP: Record<MobileDockIconName, LucideIcon> = {
  Library,
  BookOpen,
  ClipboardList,
  Users,
  LayoutDashboard,
  UserCheck,
  GitBranch,
  FileSearch,
  Languages,
  Receipt,
  ShieldCheck,
  Globe,
  FileSignature,
  Award,
  DollarSign,
  BarChart3,
  Handshake,
  Presentation,
  GraduationCap,
  Sparkles,
  User,
  HelpCircle,
};

const APPROVAL_ROLES = new Set(['admin', 'vicerrector', 'gestor_firmas', 'editor_libros']);

function ActiveQuerySync({ onSync }: { onSync: (query: string) => void }) {
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onSync(query);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [query, onSync]);
  return null;
}

export default function MobileBottomDock({
  onOpenMenu,
}: {
  onOpenMenu?: () => void;
}) {
  const pathname = usePathname();
  const { profile, user, hasAccess } = useAuth();
  const [pendingVoBo, setPendingVoBo] = useState<number>(0);
  const [activeQuery, setActiveQuery] = useState<string>('');
  const [liveDockOverride, setLiveDockOverride] = useState<
    string[] | null | undefined
  >(undefined);

  useEffect(() => {
    const onDockUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ keys: string[] | null }>).detail;
      if (!detail || !('keys' in detail)) return;
      if (Array.isArray(detail.keys)) {
        setLiveDockOverride(
          detail.keys.filter((key): key is string => typeof key === 'string'),
        );
      } else if (detail.keys === null) {
        setLiveDockOverride(null);
      }
    };

    window.addEventListener('pubmanager-mobile-dock-updated', onDockUpdated);
    return () => {
      window.removeEventListener(
        'pubmanager-mobile-dock-updated',
        onDockUpdated,
      );
    };
  }, []);

  const options = useMemo(() => {
    if (!user || !profile || profile.active === false) return [];
    return resolveEffectiveMobileDockOptions({
      customKeys:
        liveDockOverride !== undefined
          ? liveDockOverride
          : profile.mobile_dock_keys,
      role: profile.role,
      email: profile.email,
      hasAccess,
    });
  }, [user, profile, liveDockOverride, hasAccess]);

  const isNatalyDirector =
    (profile?.email || '').toLowerCase().trim() ===
    'nataly.galan@unisimon.edu.co';
  const canApprovals = Boolean(
    (profile?.role && APPROVAL_ROLES.has(profile.role)) || isNatalyDirector,
  );
  const hasVoBoDockItem = useMemo(
    () => options.some((option) => option.supportsVoBoBadge === true),
    [options],
  );
  const shouldTrackVoBo = Boolean(user && canApprovals && hasVoBoDockItem);

  useEffect(() => {
    if (!shouldTrackVoBo) return;
    let active = true;

    const fetchCount = () => {
      fetch('/api/approvals-inbox?summary=1', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { totalMyPending?: unknown } | null) => {
          if (active && j && typeof j.totalMyPending === 'number') {
            setPendingVoBo(j.totalMyPending);
          }
        })
        .catch(() => {});
    };

    fetchCount();

    const onOptimisticDelta = (e: Event) => {
      const detail = (e as CustomEvent<{ delta?: number; exact?: number }>)
        .detail;
      if (!detail) return;
      if (typeof detail.exact === 'number') {
        setPendingVoBo(Math.max(0, detail.exact));
      } else if (typeof detail.delta === 'number') {
        const delta = detail.delta;
        setPendingVoBo((prev) => Math.max(0, prev + delta));
      }
    };

    window.addEventListener('pubmanager-approvals-updated', onOptimisticDelta);
    return () => {
      active = false;
      window.removeEventListener(
        'pubmanager-approvals-updated',
        onOptimisticDelta,
      );
    };
  }, [shouldTrackVoBo]);

  const currentSearchParams = useMemo(
    () => new URLSearchParams(activeQuery),
    [activeQuery],
  );

  if (!user || !profile || profile.active === false) return null;
  if (
    pathname.startsWith('/login') ||
    pathname.startsWith('/boletin-print') ||
    pathname === '/verificar' ||
    pathname.startsWith('/verificar/')
  ) {
    return null;
  }

  const totalSlots = options.length + (onOpenMenu ? 1 : 0);
  if (totalSlots === 0) return null;

  const gridColsClass =
    totalSlots <= 2
      ? 'grid-cols-2'
      : totalSlots === 3
        ? 'grid-cols-3'
        : totalSlots === 4
          ? 'grid-cols-4'
          : 'grid-cols-5';

  const isItemActive = (href: string): boolean => {
    if (href.includes('?')) {
      const [cleanHref, queryPart] = href.split('?');
      if (pathname !== cleanHref) return false;
      const expectedParams = new URLSearchParams(queryPart);
      for (const [paramKey, paramValue] of expectedParams.entries()) {
        if (currentSearchParams.get(paramKey) !== paramValue) {
          return false;
        }
      }
      return true;
    }

    if (href === '/') return pathname === '/';
    if (href === '/solicitar') {
      return (
        pathname === '/solicitar' &&
        currentSearchParams.get('servicio') !== 'mis-tramites'
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <nav
      aria-label="Accesos rápidos móviles"
      className="sm:hidden print:hidden fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur-md shadow-md pb-[max(0.35rem,env(safe-area-inset-bottom))]"
    >
      <Suspense fallback={null}>
        <ActiveQuerySync onSync={setActiveQuery} />
      </Suspense>

      <div className={`grid ${gridColsClass} items-stretch px-1 pt-1 min-w-0`}>
        {options.map((option) => {
          const Icon = DOCK_ICON_MAP[option.iconName] || LayoutDashboard;
          const active = isItemActive(option.href);
          const badgeCount =
            option.supportsVoBoBadge && shouldTrackVoBo ? pendingVoBo : 0;

          return (
            <Link
              key={option.key}
              href={option.href}
              aria-current={active ? 'page' : undefined}
              className={`relative min-w-0 flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 px-1 text-[10.5px] font-medium transition-colors no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                active
                  ? 'text-primary font-semibold bg-primary-soft/45'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon className="size-[18px]" aria-hidden="true" />
                {badgeCount > 0 ? (
                  <span className="absolute -top-1.5 -right-3 inline-flex min-w-4 h-4 items-center justify-center rounded-full bg-accent px-1 font-mono text-[9.5px] font-bold text-white tabular-nums">
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </span>
                ) : null}
              </span>
              <span className="truncate max-w-full leading-tight">
                {option.label}
              </span>
            </Link>
          );
        })}

        {onOpenMenu ? (
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Abrir menú completo"
            className="min-w-0 flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 px-1 text-[10.5px] font-medium text-fg-muted hover:text-fg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Menu className="size-[18px]" aria-hidden="true" />
            <span className="truncate max-w-full leading-tight">Menú</span>
          </button>
        ) : null}
      </div>
    </nav>
  );
}
