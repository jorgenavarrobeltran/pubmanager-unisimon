'use client';

import {
  Suspense,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  Award,
  BarChart3,
  BookOpen,
  Camera,
  ChevronDown,
  ClipboardList,
  DollarSign,
  FileSearch,
  FileText,
  GitBranch,
  Globe,
  GraduationCap,
  Handshake,
  HelpCircle,
  KeyRound,
  Languages,
  LayoutDashboard,
  Library,
  LogOut,
  Megaphone,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Presentation,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
  UserCheck,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { isMarioBonfanteScopusAuditor } from '@/lib/roleAccessMatrix';
import { useSigedTheme } from '@/lib/sigedTheme';
import { createClient } from '@/lib/supabase/client';
import SigedLogo from '@/components/SigedLogo';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Label,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  cn,
  toast,
} from '@/components/ui/metrik-patterns';

function ActiveServicioSync({
  onSync,
}: {
  onSync: (servicio: string, tab: string) => void;
}) {
  const sp = useSearchParams();
  const s = sp.get('servicio') || '';
  const t = sp.get('tab') || '';
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onSync(s, t);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [s, t, onSync]);

  useEffect(() => {
    const syncFromWindowLocation = () => {
      const params = new URLSearchParams(window.location.search);
      onSync(params.get('servicio') || '', params.get('tab') || '');
    };
    window.addEventListener('siged-url-params-synced', syncFromWindowLocation);
    window.addEventListener('popstate', syncFromWindowLocation);
    return () => {
      window.removeEventListener('siged-url-params-synced', syncFromWindowLocation);
      window.removeEventListener('popstate', syncFromWindowLocation);
    };
  }, [onSync]);

  return null;
}

function subscribeTabletRail(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const mql = window.matchMedia('(min-width: 769px) and (max-width: 1024px)');
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
}

function getTabletRailSnapshot() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(min-width: 769px) and (max-width: 1024px)').matches
  );
}

function subscribeMobileDrawer(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const mql = window.matchMedia('(max-width: 768px)');
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
}

function getMobileDrawerSnapshot() {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches;
}

function getServerFalseSnapshot() {
  return false;
}

const iconMap = {
  LayoutDashboard,
  ClipboardList,
  BookOpen,
  Library,
  GraduationCap,
  DollarSign,
  Award,
  FileText,
  BarChart3,
  Settings,
  Users,
  Handshake,
  Receipt,
  Languages,
  Presentation,
  GitBranch,
  FileSearch,
  Megaphone,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Globe,
  HelpCircle,
  User,
} satisfies Record<string, LucideIcon>;

type IconName = keyof typeof iconMap;

interface NavSectionHeader {
  section: string;
}

interface NavLinkItem {
  key: string;
  label: string;
  icon: IconName;
  href: string;
  module?: string;
  badge?: '360°' | 'VoBo' | '1-Clic';
  dualDocenteOnly?: boolean;
  natalyOnly?: boolean;
  alwaysVisible?: boolean;
}

type NavEntry = NavSectionHeader | NavLinkItem;

function isSectionHeader(entry: NavEntry): entry is NavSectionHeader {
  return 'section' in entry;
}

// Menú limpio por destinos reales para Docentes Investigadores (Opción A: 1 URL = 1 Módulo, cero redundancia)
const DOCENTE_NAV_ITEMS: NavEntry[] = [
  { section: 'Mi Espacio Docente' },
  { key: 'doc-panel', label: 'Mi Producción 360°', icon: 'UserCheck', href: '/mi-panel', badge: '360°' },
  { key: 'doc-tramites', label: 'Mis Solicitudes en Curso', icon: 'ClipboardList', href: '/solicitar?servicio=mis-tramites' },
  { key: 'doc-ventanilla', label: 'Ventanilla de Servicios', icon: 'Sparkles', href: '/solicitar' },
  { key: 'doc-revista', label: 'Verificador de Revistas', icon: 'ShieldCheck', href: '/verificar-revista' },
  { key: 'doc-certificado', label: 'Certificados y Avales', icon: 'Award', href: '/solicitar-certificado' },

  { section: 'Soporte y Metodología' },
  { key: 'doc-ayuda', label: 'Ayuda, Metodología y FAQ', icon: 'HelpCircle', href: '/ayuda' },
];

// module key must match the key in AuthContext ACCESS_MATRIX
const NAV_ITEMS: NavEntry[] = [
  { section: 'Principal' },
  { key: 'mi-panel', label: 'Mi Panel 360°', icon: 'UserCheck', href: '/mi-panel', module: 'mi-panel', badge: '360°' },
  { key: 'dashboard', label: 'Dashboard', icon: 'LayoutDashboard', href: '/', module: 'dashboard' },
  { key: 'planner', label: 'Planificador', icon: 'ClipboardList', href: '/planner', module: 'planner' },

  { section: 'Sello Editorial' },
  { key: 'books', label: 'Libros', icon: 'Library', href: '/books', module: 'books' },
  { key: 'journals', label: 'Revistas', icon: 'BookOpen', href: '/journals', module: 'journals' },

  { section: 'Servicios como Docente' },
  { key: 'solicitar-jefe', label: 'Ventanilla Docente', icon: 'Sparkles', href: '/solicitar', module: 'solicitar', dualDocenteOnly: true },
  { key: 'certificado-dual', label: 'Solicitar Certificado', icon: 'Award', href: '/solicitar-certificado', module: 'solicitar-certificado', dualDocenteOnly: true },

  { section: 'Artículos y Apoyos' },
  { key: 'aprobaciones-nataly', label: 'Aprobar APC y Traducciones', icon: 'ShieldCheck', href: '/aprobaciones', badge: 'VoBo', natalyOnly: true },
  { key: 'articulos', label: 'Expedientes Artículos', icon: 'GitBranch', href: '/articulos', module: 'articulos' },
  { key: 'verificar-revista', label: 'Verificador de Revistas', icon: 'ShieldCheck', href: '/verificar-revista', alwaysVisible: true },
  { key: 'similitud', label: 'Similitud Compilatio', icon: 'FileSearch', href: '/similitud', module: 'similitud' },
  { key: 'traducciones', label: 'Traducciones', icon: 'Languages', href: '/traducciones', module: 'traducciones' },
  { key: 'apc', label: 'Pagos APC', icon: 'Receipt', href: '/apc', module: 'apc' },
  { key: 'auditoria-retorno', label: 'Auditoría y Retorno', icon: 'ShieldCheck', href: '/auditoria-retorno', module: 'auditoria-retorno' },
  { key: 'scopus', label: 'Producción Scopus', icon: 'Globe', href: '/scopus', module: 'scopus' },

  { section: 'Formación y Acompañamiento' },
  { key: 'mentorias', label: 'Mentorías', icon: 'Handshake', href: '/mentorias', module: 'mentorias' },
  { key: 'jornadas', label: 'Jornadas Capacitación', icon: 'Presentation', href: '/jornadas', module: 'jornadas' },
  { key: 'editors-school', label: 'Escuela de Editores', icon: 'GraduationCap', href: '/editors-school', module: 'editors-school' },

  { section: 'Administración y Avales' },
  { key: 'aprobaciones', label: 'Firmas y VoBo Rápido', icon: 'ShieldCheck', href: '/aprobaciones', module: 'aprobaciones', badge: '1-Clic' },
  { key: 'solicitar-certificado', label: 'Solicitar Certificado', icon: 'Award', href: '/solicitar-certificado', module: 'solicitar-certificado' },
  { key: 'certificates', label: 'Certificados (Gestión)', icon: 'Award', href: '/certificates', module: 'certificates' },
  { key: 'finances', label: 'Finanzas', icon: 'DollarSign', href: '/finances', module: 'finances' },
  { key: 'team', label: 'Equipo y Rendimiento', icon: 'Users', href: '/team', module: 'team' },
  { key: 'policies', label: 'Políticas', icon: 'FileText', href: '/policies', module: 'policies' },

  { section: 'Analítica y Sistema' },
  { key: 'docentes', label: 'Docentes 360° (Gastos)', icon: 'Users', href: '/docentes', module: 'docentes', badge: '360°' },
  { key: 'reports', label: 'Informes', icon: 'BarChart3', href: '/reports', module: 'reports' },
  { key: 'settings', label: 'Configuración', icon: 'Settings', href: '/settings', module: 'settings' },
  { key: 'ayuda', label: 'Ayuda y Metodología', icon: 'HelpCircle', href: '/ayuda', alwaysVisible: true },
];

const ROLE_LABELS: Record<string, string> = {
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

const APPROVAL_ROLES = new Set(['admin', 'vicerrector', 'gestor_firmas', 'editor_libros']);

export interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

interface NavSectionGroup {
  section: string;
  items: Array<NavLinkItem & { isActive: boolean }>;
  hasActiveItem: boolean;
}

export default function Sidebar({
  mobileOpen = false,
  onCloseMobile,
  collapsed = false,
  onToggleCollapse,
}: SidebarProps = {}) {
  const pathname = usePathname();
  const { user, profile, hasAccess, signOut, loading } = useAuth();
  const { isDark, toggleTheme } = useSigedTheme();
  const [activeServicio, setActiveServicio] = useState('');
  const [activeTabParam, setActiveTabParam] = useState('');
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [pendingApprovals, setPendingApprovals] = useState<number>(0);

  const isMobileDrawer = useSyncExternalStore(
    subscribeMobileDrawer,
    getMobileDrawerSnapshot,
    getServerFalseSnapshot,
  );
  const isTabletRail = useSyncExternalStore(
    subscribeTabletRail,
    getTabletRailSnapshot,
    getServerFalseSnapshot,
  );
  const isCollapsedView = isMobileDrawer ? false : Boolean(isTabletRail || collapsed);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const isNatalyDirector =
    (profile?.email || '').toLowerCase().trim() === 'nataly.galan@unisimon.edu.co';
  const canApprovals = Boolean(
    (profile?.role && APPROVAL_ROLES.has(profile.role)) ||
      isNatalyDirector ||
      hasAccess('aprobaciones'),
  );

  useEffect(() => {
    if (!user || !canApprovals) return;
    let active = true;

    const timerId = window.setTimeout(() => {
      fetch('/api/approvals-inbox?summary=1', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { totalMyPending?: unknown } | null) => {
          if (active && j && typeof j.totalMyPending === 'number') {
            setPendingApprovals(Math.max(0, j.totalMyPending));
          }
        })
        .catch(() => {});
    }, 0);

    const onApprovalsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ delta?: number; exact?: number }>).detail;
      if (!detail) return;
      if (typeof detail.exact === 'number') {
        setPendingApprovals(Math.max(0, detail.exact));
      } else if (typeof detail.delta === 'number') {
        const delta = detail.delta;
        setPendingApprovals((prev) => Math.max(0, prev + delta));
      }
    };

    window.addEventListener('pubmanager-approvals-updated', onApprovalsUpdated);
    return () => {
      active = false;
      window.clearTimeout(timerId);
      window.removeEventListener('pubmanager-approvals-updated', onApprovalsUpdated);
    };
  }, [user, canApprovals]);

  // Password change modal
  const [showPwdModal, setShowPwdModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState('');
  const [pwdSuccess, setPwdSuccess] = useState(false);

  useEffect(() => {
    const handleOpenPasswordModal = () => {
      setPwdError('');
      setPwdSuccess(false);
      setNewPassword('');
      setConfirmPassword('');
      setShowPwdModal(true);
    };
    window.addEventListener('siged-open-password-modal', handleOpenPasswordModal);
    return () => {
      window.removeEventListener('siged-open-password-modal', handleOpenPasswordModal);
    };
  }, []);

  const filteredItems = useMemo<NavEntry[]>(() => {
    const isMarioAuditor = isMarioBonfanteScopusAuditor(
      profile?.email,
      profile?.doc_id,
    );
    const supportSectionIdx = DOCENTE_NAV_ITEMS.findIndex(
      (entry) => isSectionHeader(entry) && entry.section.startsWith('Soporte'),
    );
    const splitIdx = supportSectionIdx >= 0 ? supportSectionIdx : DOCENTE_NAV_ITEMS.length;
    const docenteItemsForCaller: NavEntry[] = isMarioAuditor
      ? [
          ...DOCENTE_NAV_ITEMS.slice(0, splitIdx),
          { section: 'Auditoría y Retorno' },
          {
            key: 'mario-afid',
            label: 'Recuperación AF-ID',
            icon: 'Globe',
            href: '/auditoria-retorno?tab=afid',
          },
          {
            key: 'mario-watchlist',
            label: 'APC No Indexados',
            icon: 'ShieldCheck',
            href: '/auditoria-retorno?tab=apc-watchlist',
          },
          ...DOCENTE_NAV_ITEMS.slice(splitIdx),
        ]
      : DOCENTE_NAV_ITEMS;

    const visibleItems: NavEntry[] =
      profile?.role === 'investigador'
        ? docenteItemsForCaller
        : NAV_ITEMS.filter((item) => {
            if (isSectionHeader(item)) return true;
            if (loading || !profile) return item.key === 'mi-panel';
            const isDualDocente =
              profile.role === 'editor_jefe' ||
              profile.role === 'director' ||
              profile.role === 'vicerrector';
            if (item.natalyOnly) {
              return isNatalyDirector;
            }
            if (item.dualDocenteOnly && !isDualDocente) {
              return false;
            }
            if (
              item.key === 'solicitar-certificado' &&
              (hasAccess('certificates') || isDualDocente)
            ) {
              return false;
            }
            if (item.alwaysVisible) {
              return true;
            }
            if (item.module) {
              return hasAccess(item.module);
            }
            return false;
          });

    return visibleItems.filter((item, i) => {
      if (isSectionHeader(item)) {
        const next = visibleItems[i + 1];
        if (!next || isSectionHeader(next)) return false;
      }
      return true;
    });
  }, [profile, loading, isNatalyDirector, hasAccess]);

  const sectionGroups = useMemo<NavSectionGroup[]>(() => {
    const groups: NavSectionGroup[] = [];
    let currentGroup: NavSectionGroup | null = null;

    for (const entry of filteredItems) {
      if (isSectionHeader(entry)) {
        currentGroup = {
          section: entry.section,
          items: [],
          hasActiveItem: false,
        };
        groups.push(currentGroup);
        continue;
      }

      const [hrefPath, hrefQuery] = entry.href.split('?');
      const parsedQuery = hrefQuery ? new URLSearchParams(hrefQuery) : null;
      const expectedServicio = parsedQuery ? parsedQuery.get('servicio') : null;
      const expectedTab = parsedQuery ? parsedQuery.get('tab') : null;
      const isActive = expectedServicio
        ? pathname === hrefPath && activeServicio === expectedServicio
        : expectedTab
          ? pathname === hrefPath && (activeTabParam || 'afid') === expectedTab
          : hrefPath === '/solicitar'
            ? pathname === '/solicitar' && activeServicio !== 'mis-tramites'
            : entry.href === '/'
              ? pathname === '/'
              : pathname === hrefPath ||
                pathname.startsWith(`${hrefPath}/`);

      if (!currentGroup) {
        currentGroup = {
          section: 'Navegación',
          items: [],
          hasActiveItem: false,
        };
        groups.push(currentGroup);
      }

      currentGroup.items.push({ ...entry, isActive });
      if (isActive) {
        currentGroup.hasActiveItem = true;
      }
    }

    return groups.filter((g) => g.items.length > 0);
  }, [filteredItems, pathname, activeServicio, activeTabParam]);

  const handlePasswordChange = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPwdError('');
    if (newPassword.length < 6) {
      setPwdError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('Las contraseñas no coinciden.');
      return;
    }
    setPwdSaving(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
      data: { custom_password_changed: true },
    });
    setPwdSaving(false);
    if (error) {
      setPwdError(error.message);
      return;
    }
    setPwdSuccess(true);
    setNewPassword('');
    setConfirmPassword('');
    toast.success('Contraseña actualizada exitosamente.');
    window.setTimeout(() => {
      setShowPwdModal(false);
      setPwdSuccess(false);
    }, 900);
  };

  const userDisplayName =
    profile?.full_name || user?.email?.split('@')[0] || 'Usuario';
  const userRoleLabel = profile
    ? ROLE_LABELS[profile.role] || profile.role
    : 'Cargando...';
  const userInitials = (
    profile?.full_name ||
    profile?.email ||
    user?.email ||
    '?'
  )
    .substring(0, 2)
    .toUpperCase();

  const openCommandPalette = () => {
    onCloseMobile?.();
    window.dispatchEvent(new CustomEvent('open-command-palette'));
  };

  return (
    <TooltipProvider delayDuration={180}>
      <Suspense fallback={null}>
        <ActiveServicioSync
          onSync={(serv, tab) => {
            setActiveServicio(serv);
            setActiveTabParam(tab);
          }}
        />
      </Suspense>

      <aside
        className={cn(
          'sidebar metrik-scope bg-surface text-fg border-r border-border flex flex-col select-none print:hidden',
          collapsed && 'is-collapsed',
          mobileOpen && 'open',
        )}
      >
        {/* Cabecera de marca institucional (LOGO-MANIFEST.md: SIGED + Universidad Simón Bolívar) */}
        <div
          className={cn(
            'min-h-[60px] border-b border-border flex items-center',
            isCollapsedView
              ? 'flex-col justify-center gap-1.5 px-2 py-2.5'
              : 'justify-between gap-2.5 px-3.5 py-3',
          )}
        >
          <SigedLogo
            className="sidebar-logo size-9 shadow-xs"
            title="SIGED — Universidad Simón Bolívar"
          />

          {!isCollapsedView ? (
            <div className="sidebar-title min-w-0 flex-1">
              <h1 className="font-display text-[15px] font-bold tracking-tight text-fg truncate leading-tight">
                SIGED
              </h1>
              <span className="text-[11px] text-fg-muted truncate block leading-tight">
                Universidad Simón Bolívar
              </span>
            </div>
          ) : null}

          {!isTabletRail && onToggleCollapse ? (
            isCollapsedView ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={onToggleCollapse}
                    aria-label="Expandir panel lateral"
                    className="hidden lg:inline-flex size-7 items-center justify-center rounded-md text-fg-muted hover:bg-surface-muted hover:text-fg transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <PanelLeftOpen className="size-4" aria-hidden="true" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right" className="z-modal">
                  Expandir panel lateral
                </TooltipContent>
              </Tooltip>
            ) : (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Colapsar panel lateral"
                className="hidden lg:inline-flex size-7 items-center justify-center rounded-md text-fg-muted hover:bg-surface-muted hover:text-fg transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <PanelLeftClose className="size-4" aria-hidden="true" />
              </button>
            )
          ) : null}

          {!isCollapsedView && onCloseMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Cerrar menú lateral"
              className="lg:hidden inline-flex size-8 items-center justify-center rounded-md text-fg-muted hover:bg-surface-muted hover:text-fg transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        {/* Buscador rápido Ctrl+K */}
        <div
          className={cn(
            'pt-3 pb-2',
            isCollapsedView ? 'px-2.5 flex justify-center' : 'px-3',
          )}
        >
          {isCollapsedView ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label="Buscar (Ctrl+K)"
                  onClick={openCommandPalette}
                  className="size-9 inline-flex items-center justify-center rounded-lg border border-border bg-bg text-fg-muted hover:border-border-strong hover:text-fg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Search className="size-4 shrink-0" aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" className="z-modal">
                Buscar (Ctrl+K)
              </TooltipContent>
            </Tooltip>
          ) : (
            <button
              type="button"
              onClick={openCommandPalette}
              className="w-full flex items-center justify-between gap-2 rounded-lg border border-border bg-bg px-2.5 py-2 text-xs font-medium text-fg-muted hover:border-border-strong hover:text-fg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Search className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Buscar...</span>
              </span>
              <kbd className="font-mono text-[10px] font-semibold rounded border border-border bg-surface px-1.5 py-0.5 text-fg-subtle shrink-0">
                Ctrl+K
              </kbd>
            </button>
          )}
        </div>

        {/* Navegación principal por secciones plegables sin flechas de scrollbar de Windows */}
        <nav
          aria-label="Navegación principal"
          className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-2 space-y-0.5 [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-button]:hidden [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-transparent hover:[&::-webkit-scrollbar-thumb]:bg-border-strong"
        >
          {sectionGroups.map((group, groupIdx) => {
            const isSectionCollapsed =
              !isCollapsedView &&
              !group.hasActiveItem &&
              Boolean(collapsedSections[group.section]);

            return (
              <div key={group.section} className="space-y-0.5">
                {isCollapsedView ? (
                  groupIdx > 0 ? (
                    <div
                      className="my-1.5 mx-2 h-px bg-border/80"
                      aria-hidden="true"
                    />
                  ) : null
                ) : (
                  <button
                    type="button"
                    aria-expanded={!isSectionCollapsed}
                    onClick={() => {
                      if (group.hasActiveItem) return;
                      setCollapsedSections((prev) => ({
                        ...prev,
                        [group.section]: !prev[group.section],
                      }));
                    }}
                    className={cn(
                      'w-full flex items-center justify-between px-2 pb-1 font-mono text-[10px] font-semibold uppercase tracking-widest text-fg-subtle hover:text-fg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm',
                      groupIdx === 0 ? 'pt-1' : 'pt-3.5',
                    )}
                  >
                    <span className="truncate">{group.section}</span>
                    {!group.hasActiveItem ? (
                      <ChevronDown
                        className={cn(
                          'size-3 shrink-0 transition-transform duration-fast',
                          isSectionCollapsed && '-rotate-90',
                        )}
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                )}

                {!isSectionCollapsed
                  ? group.items.map((item) => {
                      const Icon = iconMap[item.icon];
                      const isApprovalItem =
                        item.key === 'aprobaciones' ||
                        item.key === 'aprobaciones-nataly';

                      const linkElement = (
                        <Link
                          href={item.href}
                          onClick={() => onCloseMobile?.()}
                          aria-current={item.isActive ? 'page' : undefined}
                          className={cn(
                            'group relative flex items-center rounded-lg text-[13px] transition-colors min-w-0 no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            isCollapsedView
                              ? 'justify-center px-0 py-2.5'
                              : 'gap-2.5 px-2.5 py-2',
                            item.isActive
                              ? "bg-primary-soft/55 text-fg font-semibold before:content-[''] before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-r before:bg-primary"
                              : 'text-fg-muted font-medium hover:bg-surface-muted/80 hover:text-fg',
                          )}
                        >
                          <Icon
                            className={cn(
                              'size-4 shrink-0',
                              item.isActive
                                ? 'text-primary'
                                : 'text-fg-subtle group-hover:text-fg',
                            )}
                            aria-hidden="true"
                          />

                          {!isCollapsedView ? (
                            <>
                              <span className="truncate flex-1">{item.label}</span>

                              {isApprovalItem ? (
                                pendingApprovals > 0 ? (
                                  <Badge
                                    size="sm"
                                    tone="warning"
                                    className="ml-auto shrink-0 whitespace-nowrap font-mono text-[10px] tabular-nums"
                                  >
                                    {pendingApprovals} VoBo
                                  </Badge>
                                ) : (
                                  <Badge
                                    size="sm"
                                    tone="neutral"
                                    className="ml-auto shrink-0 whitespace-nowrap font-mono text-[10px]"
                                  >
                                    1-Clic
                                  </Badge>
                                )
                              ) : item.badge === '360°' ? (
                                <Badge
                                  size="sm"
                                  tone="primary"
                                  className="ml-auto shrink-0 whitespace-nowrap font-mono text-[10px]"
                                >
                                  360°
                                </Badge>
                              ) : null}
                            </>
                          ) : isApprovalItem && pendingApprovals > 0 ? (
                            <span
                              aria-hidden="true"
                              className="absolute top-1.5 right-2 size-2 rounded-full bg-warning"
                            />
                          ) : null}
                        </Link>
                      );

                      if (isCollapsedView) {
                        const tooltipText =
                          isApprovalItem && pendingApprovals > 0
                            ? `${item.label} (${pendingApprovals} VoBo)`
                            : item.label;
                        return (
                          <Tooltip key={item.key}>
                            <TooltipTrigger asChild>{linkElement}</TooltipTrigger>
                            <TooltipContent side="right" className="z-modal">
                              {tooltipText}
                            </TooltipContent>
                          </Tooltip>
                        );
                      }

                      return <div key={item.key}>{linkElement}</div>;
                    })
                  : null}
              </div>
            );
          })}
        </nav>

        {/* Pie de usuario exclusivo para el cajón móvil (< 768px, zona ergonómica del pulgar); en escritorio el perfil único vive arriba a la derecha */}
        <div className="md:hidden border-t border-border p-2.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Cuenta de ${userDisplayName}`}
                className={cn(
                  'w-full flex items-center rounded-lg p-1.5 hover:bg-surface-muted/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-w-0',
                  isCollapsedView ? 'justify-center' : 'gap-2.5 text-left',
                )}
              >
                {profile?.avatar_url ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={profile.avatar_url}
                    alt={profile.full_name || 'Mi foto'}
                    className="size-8.5 rounded-lg object-cover border border-border shrink-0"
                  />
                ) : (
                  <div className="size-8.5 rounded-lg bg-primary-soft text-primary font-display text-xs font-bold flex items-center justify-center shrink-0">
                    {userInitials}
                  </div>
                )}

                {!isCollapsedView ? (
                  <>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-fg truncate">
                        {userDisplayName}
                      </div>
                      <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary truncate">
                        {userRoleLabel}
                      </div>
                    </div>
                    <ChevronDown
                      className="size-3.5 text-fg-subtle shrink-0"
                      aria-hidden="true"
                    />
                  </>
                ) : null}
              </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent side="top" align="start" className="w-60 z-modal">
              <DropdownMenuLabel className="normal-case font-normal px-2.5 py-2">
                <div className="text-xs font-semibold text-fg truncate">
                  {userDisplayName}
                </div>
                <div className="font-mono text-[11px] text-fg-muted truncate mt-0.5">
                  {profile?.email || user?.email || ''}
                </div>
              </DropdownMenuLabel>

              <DropdownMenuSeparator />

              <DropdownMenuItem asChild>
                <Link
                  href="/perfil"
                  onClick={() => onCloseMobile?.()}
                  className="no-underline"
                >
                  <Camera className="size-4 text-primary shrink-0" aria-hidden="true" />
                  <span>Mi Perfil y Subir Foto</span>
                </Link>
              </DropdownMenuItem>

              <DropdownMenuItem
                onSelect={() => {
                  toggleTheme();
                }}
              >
                {isDark ? (
                  <Sun className="size-4 text-warning shrink-0" aria-hidden="true" />
                ) : (
                  <Moon className="size-4 text-fg-muted shrink-0" aria-hidden="true" />
                )}
                <span>{isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}</span>
              </DropdownMenuItem>

              <DropdownMenuItem
                onSelect={() => {
                  setPwdError('');
                  setPwdSuccess(false);
                  setNewPassword('');
                  setConfirmPassword('');
                  setShowPwdModal(true);
                }}
              >
                <KeyRound className="size-4 text-fg-muted shrink-0" aria-hidden="true" />
                <span>Cambiar contraseña</span>
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem
                destructive
                onSelect={() => {
                  void signOut();
                }}
                className="text-danger"
              >
                <LogOut className="size-4 shrink-0" aria-hidden="true" />
                <span>Cerrar Sesión</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>

      {/* Modal Cambiar mi contraseña 100% Metri-K */}
      <Dialog open={showPwdModal} onOpenChange={setShowPwdModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Cambiar mi contraseña</DialogTitle>
            <DialogDescription>
              Ingresa una nueva contraseña segura de al menos 6 caracteres para tu cuenta institucional.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handlePasswordChange} className="mt-2 space-y-4">
            {pwdError ? (
              <Alert tone="danger">
                <AlertDescription>{pwdError}</AlertDescription>
              </Alert>
            ) : null}

            {pwdSuccess ? (
              <Alert tone="success">
                <AlertDescription>
                  Contraseña actualizada exitosamente.
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="sidebar-new-password" required>
                Nueva contraseña
              </Label>
              <Input
                id="sidebar-new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                state={pwdError ? 'error' : 'default'}
                autoComplete="new-password"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sidebar-confirm-password" required>
                Confirmar nueva contraseña
              </Label>
              <Input
                id="sidebar-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repite la contraseña"
                state={pwdError ? 'error' : 'default'}
                autoComplete="new-password"
                required
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowPwdModal(false)}
                disabled={pwdSaving}
              >
                Cancelar
              </Button>
              <Button type="submit" variant="primary" loading={pwdSaving}>
                {pwdSaving ? 'Guardando...' : 'Actualizar contraseña'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}
