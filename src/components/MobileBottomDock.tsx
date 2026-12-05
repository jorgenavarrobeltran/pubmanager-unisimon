'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Award,
  BookOpen,
  ClipboardList,
  FileSignature,
  GitBranch,
  Globe,
  HelpCircle,
  Languages,
  LayoutDashboard,
  Menu,
  Receipt,
  Sparkles,
  User,
  UserCheck,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

interface DockItem {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  badgeCount?: number;
}

const APPROVAL_ROLES = new Set(['admin', 'gestor_firmas', 'editor_libros']);

export default function MobileBottomDock({
  onOpenMenu,
}: {
  onOpenMenu?: () => void;
}) {
  const pathname = usePathname();
  const { profile, user, hasAccess } = useAuth();
  const [pendingVoBo, setPendingVoBo] = useState<number>(0);

  const isNatalyDirector =
    (profile?.email || '').toLowerCase().trim() === 'nataly.galan@unisimon.edu.co';
  const canApprovals = Boolean(
    (profile?.role && APPROVAL_ROLES.has(profile.role)) || isNatalyDirector,
  );

  useEffect(() => {
    if (!user || !canApprovals) return;
    let active = true;

    const fetchCount = () => {
      fetch('/api/approvals-inbox?summary=1', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (active && j && typeof j.totalMyPending === 'number') {
            setPendingVoBo(j.totalMyPending);
          }
        })
        .catch(() => {});
    };

    fetchCount();

    const onOptimisticDelta = (e: Event) => {
      const detail = (e as CustomEvent<{ delta?: number; exact?: number }>).detail;
      if (!detail) return;
      if (typeof detail.exact === 'number') {
        setPendingVoBo(Math.max(0, detail.exact));
      } else if (typeof detail.delta === 'number') {
        setPendingVoBo((prev) => Math.max(0, prev + detail.delta!));
      }
    };

    window.addEventListener('pubmanager-approvals-updated', onOptimisticDelta);
    return () => {
      active = false;
      window.removeEventListener('pubmanager-approvals-updated', onOptimisticDelta);
    };
  }, [user, canApprovals]);

  if (!user || !profile || profile.active === false) return null;
  if (
    pathname.startsWith('/login') ||
    pathname.startsWith('/boletin-print') ||
    pathname.startsWith('/verificar')
  ) {
    return null;
  }

  const role = profile.role;
  let items: DockItem[] = [];

  if (role === 'admin') {
    items = [
      { key: 'dash', label: 'Inicio', href: '/', icon: LayoutDashboard },
      { key: 'scopus', label: 'Scopus', href: '/scopus', icon: Globe },
      { key: 'apc', label: 'APC', href: '/apc', icon: Receipt },
      {
        key: 'vobo',
        label: 'VoBo',
        href: '/aprobaciones',
        icon: FileSignature,
        badgeCount: pendingVoBo,
      },
    ];
  } else if (role === 'coord_proyectos') {
    items = [
      { key: 'art', label: 'Artículos', href: '/articulos', icon: GitBranch },
      { key: 'scopus', label: 'Scopus', href: '/scopus', icon: Globe },
      { key: 'apc', label: 'APC', href: '/apc', icon: Receipt },
      { key: 'enago', label: 'ENAGO', href: '/traducciones', icon: Languages },
    ];
  } else if (role === 'director' || role === 'gestor_firmas') {
    items = [
      { key: 'panel', label: 'Mi 360°', href: '/mi-panel', icon: UserCheck },
      ...(canApprovals
        ? [
            {
              key: 'vobo',
              label: 'VoBo',
              href: '/aprobaciones',
              icon: FileSignature,
              badgeCount: pendingVoBo,
            },
          ]
        : []),
      ...(hasAccess('scopus')
        ? [{ key: 'scopus', label: 'Scopus', href: '/scopus', icon: Globe }]
        : []),
      { key: 'art', label: 'Artículos', href: '/articulos', icon: GitBranch },
    ].slice(0, 4);
  } else if (role === 'investigador') {
    items = [
      { key: 'panel', label: 'Mi 360°', href: '/mi-panel', icon: UserCheck },
      { key: 'sol', label: 'Solicitar', href: '/solicitar', icon: Sparkles },
      {
        key: 'tram',
        label: 'Trámites',
        href: '/solicitar?servicio=mis-tramites',
        icon: ClipboardList,
      },
      {
        key: 'cert',
        label: 'Certificados',
        href: '/solicitar-certificado',
        icon: Award,
      },
    ];
  } else if (role === 'decano_facultad') {
    items = [
      { key: 'panel', label: 'Facultad', href: '/mi-panel', icon: UserCheck },
      { key: 'ayuda', label: 'Ayuda', href: '/ayuda', icon: HelpCircle },
      { key: 'perfil', label: 'Perfil', href: '/perfil', icon: User },
    ];
  } else {
    items = [
      ...(hasAccess('mi-panel')
        ? [{ key: 'panel', label: 'Mi 360°', href: '/mi-panel', icon: UserCheck }]
        : []),
      ...(hasAccess('articulos')
        ? [{ key: 'art', label: 'Artículos', href: '/articulos', icon: GitBranch }]
        : []),
      ...(hasAccess('scopus')
        ? [{ key: 'scopus', label: 'Scopus', href: '/scopus', icon: Globe }]
        : []),
      ...(hasAccess('journals')
        ? [{ key: 'rev', label: 'Revistas', href: '/journals', icon: BookOpen }]
        : []),
    ].slice(0, 4);
  }

  const isItemActive = (href: string) => {
    const cleanHref = href.split('?')[0];
    if (cleanHref === '/') return pathname === '/';
    return pathname === cleanHref || pathname.startsWith(`${cleanHref}/`);
  };

  return (
    <nav
      aria-label="Accesos rápidos móviles"
      className="sm:hidden print:hidden fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur-md shadow-md pb-[max(0.35rem,env(safe-area-inset-bottom))]"
    >
      <div className="grid grid-cols-5 items-stretch px-1 pt-1">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isItemActive(item.href);
          return (
            <Link
              key={item.key}
              href={item.href}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 px-1 text-[10.5px] font-medium transition-colors no-underline ${
                active
                  ? 'text-primary font-semibold bg-primary-soft/45'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon className="size-[18px]" aria-hidden="true" />
                {item.badgeCount && item.badgeCount > 0 ? (
                  <span className="absolute -top-1.5 -right-3 inline-flex min-w-[16px] h-4 items-center justify-center rounded-full bg-accent px-1 font-mono text-[9.5px] font-bold text-white tabular-nums">
                    {item.badgeCount > 99 ? '99+' : item.badgeCount}
                  </span>
                ) : null}
              </span>
              <span className="truncate max-w-full leading-tight">{item.label}</span>
            </Link>
          );
        })}

        {onOpenMenu ? (
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Abrir menú completo"
            className="flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 px-1 text-[10.5px] font-medium text-fg-muted hover:text-fg transition-colors"
          >
            <Menu className="size-[18px]" aria-hidden="true" />
            <span className="truncate max-w-full leading-tight">Menú</span>
          </button>
        ) : null}
      </div>
    </nav>
  );
}
