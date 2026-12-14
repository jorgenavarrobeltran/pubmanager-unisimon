'use client';

import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Camera,
  ClipboardList,
  FileSearch,
  GitBranch,
  Globe,
  HelpCircle,
  Inbox,
  Languages,
  Library,
  Moon,
  Receipt,
  Search,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  Badge,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Spinner,
  cn,
  type MetrikBadgeTone,
} from '@/components/ui/metrik-patterns';
import { isExecutiveSupervisorRole } from '@/lib/roleAccessMatrix';
import { useSigedTheme } from '@/lib/sigedTheme';
import { useAuth } from '@/contexts/AuthContext';

interface CommandCenterResult {
  id: string;
  category: string;
  title: string;
  subtitle?: string;
  href: string;
  badge?: string;
  module?: string;
}

interface CommandCenterApiResponse {
  results?: CommandCenterResult[];
}

interface QuickModuleLink {
  mod?: string;
  label: string;
  href: string;
  icon: LucideIcon;
}

interface UniversalCommandRoute {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  href: string;
  badge: string;
  keywords: string;
  adminOnly?: boolean;
}

const UNIVERSAL_COMMAND_ROUTES: UniversalCommandRoute[] = [
  {
    id: 'nav_verificar_revista',
    category: 'Módulo Habilitado',
    title: 'Verificador de Revistas Científicas',
    subtitle:
      'Protocolo institucional de reputación e idoneidad editorial, cobertura Scopus/DOAJ, cuartil CiteScore/SCImago y radar CSAB',
    href: '/verificar-revista',
    badge: 'Ir a Módulo',
    keywords:
      'verificador revistas cientificas idoneidad editorial reputacion depredadora scopus radar descontinuada citescore cuartil verificar csab doaj scimago malas practicas',
  },
  {
    id: 'nav_metrik_api',
    category: 'Módulo Habilitado',
    title: 'Interoperabilidad API SIGED ↔ Metri-K',
    subtitle:
      'Gobernanza de llaves API M2M SHA-256, OpenAPI 3.1, endpoints editoriales e ingesta de maestros Metri-K',
    href: '/settings/metrik-api',
    badge: 'Configuración API',
    keywords:
      'api metrik interoperabilidad openapi llaves token webhook ingest calidad datos maestros configuracion',
    adminOnly: true,
  },
];

function normalizeSearchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const MODULE_QUICK_CATALOG: QuickModuleLink[] = [
  { mod: 'mi-panel', label: 'Mi Panel 360°', href: '/mi-panel', icon: UserCheck },
  { mod: 'aprobaciones', label: 'Aprobaciones y VoBo', href: '/aprobaciones', icon: ShieldCheck },
  { mod: 'articulos', label: 'Expedientes Artículos', href: '/articulos', icon: GitBranch },
  {
    label: 'Verificador de Revistas Científicas',
    href: '/verificar-revista',
    icon: ShieldCheck,
  },
  { mod: 'apc', label: 'Pagos APC', href: '/apc', icon: Receipt },
  { mod: 'traducciones', label: 'Traducciones ENAGO', href: '/traducciones', icon: Languages },
  { mod: 'auditoria-retorno', label: 'Auditoría y Retorno', href: '/auditoria-retorno', icon: ShieldCheck },
  { mod: 'similitud', label: 'Similitud Compilatio', href: '/similitud', icon: FileSearch },
  { mod: 'books', label: 'Libros', href: '/books', icon: Library },
  { mod: 'journals', label: 'Revistas', href: '/journals', icon: BookOpen },
  { mod: 'scopus', label: 'Producción Scopus', href: '/scopus', icon: Globe },
  { mod: 'docentes', label: 'Docentes 360°', href: '/docentes', icon: Users },
  { mod: 'reports', label: 'Informes', href: '/reports', icon: BarChart3 },
  { mod: 'planner', label: 'Planificador', href: '/planner', icon: ClipboardList },
];

function resolveBadgeTone(item: CommandCenterResult): MetrikBadgeTone {
  if (item.category === 'Módulo Habilitado') return 'primary';
  if (
    item.module === 'apc' ||
    item.module === 'finances' ||
    item.module === 'auditoria-retorno'
  ) {
    return 'warning';
  }
  if (item.module === 'scopus' || item.module === 'books' || item.module === 'journals') {
    return 'info';
  }
  if (item.module === 'aprobaciones' || item.module === 'certificates') return 'success';
  return 'neutral';
}

export default function GlobalCommandPalette() {
  const router = useRouter();
  const { profile, hasAccess } = useAuth();
  const { isDark, toggleTheme } = useSigedTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CommandCenterResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isNatalyDirector =
    (profile?.email || '').toLowerCase().trim() === 'nataly.galan@unisimon.edu.co';

  const canModule = useCallback(
    (mod: string) => (mod === 'aprobaciones' && isNatalyDirector ? true : hasAccess(mod)),
    [hasAccess, isNatalyDirector],
  );

  const handleClose = useCallback(() => {
    setOpen(false);
    setQuery('');
    setResults([]);
    setLoading(false);
    setActiveIndex(0);
  }, []);

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (nextOpen) {
        setOpen(true);
      } else {
        handleClose();
      }
    },
    [handleClose],
  );

  const handleNavigate = useCallback(
    (href: string) => {
      handleClose();
      router.push(href);
    },
    [handleClose, router],
  );

  const handleQueryChange = useCallback((nextValue: string) => {
    setQuery(nextValue);
    setActiveIndex(0);
    if (nextValue.trim().length < 2) {
      setResults([]);
      setLoading(false);
    }
  }, []);

  const dynamicPlaceholder = useMemo(() => {
    const enabledHints: string[] = [];
    if (canModule('docentes')) enabledHints.push('cédula o docente');
    if (canModule('articulos')) enabledHints.push('radicado o título de artículo');
    if (canModule('traducciones')) enabledHints.push('código INQ / UNISIL');
    if (canModule('apc')) enabledHints.push('pago APC');
    if (canModule('similitud')) enabledHints.push('similitud Compilatio');
    if (canModule('books')) enabledHints.push('libro o ISBN');
    if (canModule('journals')) enabledHints.push('revista o ISSN');
    if (canModule('scopus')) enabledHints.push('publicación Scopus');
    if (canModule('certificates')) enabledHints.push('certificado');
    if (canModule('finances')) enabledHints.push('OC DataWave');
    enabledHints.push('verificador de revistas');

    return enabledHints.length > 0
      ? `Buscar por ${enabledHints.slice(0, 4).join(', ')}...`
      : 'Buscar en tus módulos habilitados...';
  }, [canModule]);

  const enabledModules = useMemo(
    () => MODULE_QUICK_CATALOG.filter((m) => (m.mod ? canModule(m.mod) : true)),
    [canModule],
  );

  const quickLinks = useMemo<QuickModuleLink[]>(
    () => [
      ...enabledModules.slice(0, 6),
      { label: 'Mi Perfil y Foto', href: '/perfil', icon: Camera },
      { label: 'Ayuda y Metodología', href: '/ayuda', icon: HelpCircle },
    ],
    [enabledModules],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => {
          if (prev) {
            setQuery('');
            setResults([]);
            setLoading(false);
            setActiveIndex(0);
            return false;
          }
          return true;
        });
      }
    };
    const onCustomOpen = () => setOpen(true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('open-command-palette', onCustomOpen);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('open-command-palette', onCustomOpen);
    };
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/command-center?q=${encodeURIComponent(q)}`, {
          cache: 'no-store',
        });
        if (!cancelled && res.ok) {
          const json = (await res.json()) as CommandCenterApiResponse;
          const filtered = (json.results ?? []).filter((item) =>
            item.module ? canModule(item.module) : true,
          );
          setResults(filtered);
          setActiveIndex(0);
        }
      } catch {
        if (!cancelled) {
          setResults([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, canModule]);

  const isSearching = query.trim().length >= 2;

  const mergedResults = useMemo<CommandCenterResult[]>(() => {
    if (!isSearching) return [];
    const tokens = normalizeSearchText(query).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return results;

    const isAdminUser = isExecutiveSupervisorRole(profile?.role, profile?.email);

    const localMatches: CommandCenterResult[] = [];
    for (const cmd of UNIVERSAL_COMMAND_ROUTES) {
      if (cmd.adminOnly && !isAdminUser) continue;
      const haystack = normalizeSearchText(
        `${cmd.title} ${cmd.subtitle} ${cmd.keywords}`,
      );
      if (tokens.every((tok) => haystack.includes(tok))) {
        localMatches.push({
          id: cmd.id,
          category: cmd.category,
          title: cmd.title,
          subtitle: cmd.subtitle,
          href: cmd.href,
          badge: cmd.badge,
        });
      }
    }

    if (localMatches.length === 0) return results;
    const seenHrefs = new Set(localMatches.map((m) => m.href));
    return [...localMatches, ...results.filter((r) => !seenHrefs.has(r.href))];
  }, [isSearching, query, results, profile?.role, profile?.email]);

  const groupedResults = useMemo(() => {
    const groupMap = new Map<
      string,
      Array<{ item: CommandCenterResult; flatIndex: number }>
    >();
    let idx = 0;
    for (const item of mergedResults) {
      const cat = item.category || 'Resultados';
      const bucket = groupMap.get(cat);
      if (bucket) {
        bucket.push({ item, flatIndex: idx });
      } else {
        groupMap.set(cat, [{ item, flatIndex: idx }]);
      }
      idx += 1;
    }
    return Array.from(groupMap.entries());
  }, [mergedResults]);

  const flatResultOrder = useMemo(
    () => groupedResults.flatMap(([, entries]) => entries.map((e) => e.item)),
    [groupedResults],
  );

  const handleInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      handleClose();
      return;
    }

    const activePoolLength = isSearching ? flatResultOrder.length : quickLinks.length;
    if (activePoolLength === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % activePoolLength);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + activePoolLength) % activePoolLength);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const clampedIndex = Math.min(activeIndex, activePoolLength - 1);
      const targetHref = isSearching
        ? flatResultOrder[clampedIndex]?.href
        : quickLinks[clampedIndex]?.href;
      if (targetHref) {
        handleNavigate(targetHref);
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        hideCloseButton
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          inputRef.current?.focus();
        }}
        className="metrik-scope sm:max-w-xl p-0 overflow-hidden gap-0"
      >
        <DialogTitle className="sr-only">Buscador rápido institucional</DialogTitle>
        <DialogDescription className="sr-only">
          Busca módulos habilitados, docentes, expedientes, libros, revistas, pagos APC y
          órdenes de compra.
        </DialogDescription>

        <div className="flex items-center gap-2.5 border-b border-border bg-surface px-4 py-3">
          <Search className="size-4 text-primary shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder={dynamicPlaceholder}
            aria-label="Término de búsqueda rápida"
            className="flex-1 min-w-0 bg-transparent border-0 outline-none text-sm text-fg placeholder:text-fg-subtle"
          />
          {loading ? <Spinner size="sm" label="Consultando resultados" /> : null}
          {query.length > 0 ? (
            <button
              type="button"
              onClick={() => handleQueryChange('')}
              aria-label="Limpiar búsqueda"
              className="inline-flex size-6 items-center justify-center rounded-sm text-fg-subtle hover:bg-surface-muted hover:text-fg transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar buscador (Escape)"
            className="inline-flex items-center justify-center rounded-md border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-fg-muted hover:text-fg transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
          >
            ESC
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 bg-surface">
          {!isSearching ? (
            <div className="p-2 space-y-3">
              <div className="px-1">
                <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                  Accesos rápidos habilitados
                </div>
                <p className="text-xs text-fg-muted mt-0.5">
                  Escribe al menos 2 caracteres para buscar en vivo dentro de tus módulos con
                  permiso
                  {enabledModules.length > 0
                    ? ` (${enabledModules.map((m) => m.label).join(', ')})`
                    : ''}
                  .
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {quickLinks.map((quick, idx) => {
                  const Icon = quick.icon;
                  const active = activeIndex === idx;
                  return (
                    <button
                      key={quick.href}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleNavigate(quick.href)}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors duration-fast min-w-0',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active
                          ? 'border-primary/50 bg-primary-soft/40 text-fg'
                          : 'border-border bg-bg/60 text-fg hover:bg-surface-muted/70',
                      )}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <Icon className="size-3.5 text-primary shrink-0" aria-hidden="true" />
                        <span className="truncate">{quick.label}</span>
                      </span>
                      <ArrowRight
                        className="size-3.5 text-fg-subtle shrink-0"
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          ) : loading && flatResultOrder.length === 0 ? (
            <div className="py-10 px-4 flex flex-col items-center justify-center gap-2 text-center">
              <Spinner size="md" label="Consultando PostgreSQL en vivo" />
              <p className="text-xs text-fg-muted">Consultando base de datos en vivo...</p>
            </div>
          ) : flatResultOrder.length === 0 ? (
            <div className="py-10 px-4 flex flex-col items-center justify-center gap-2 text-center">
              <div className="size-9 rounded-full bg-surface-muted text-fg-subtle flex items-center justify-center">
                <Inbox className="size-4" aria-hidden="true" />
              </div>
              <p className="text-xs font-medium text-fg">Sin coincidencias</p>
              <p className="text-xs text-fg-muted">
                No se encontraron resultados para «{query.trim()}» en tus módulos habilitados.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {groupedResults.map(([categoryName, entries], groupOffset) => {
                const priorCount = groupedResults
                  .slice(0, groupOffset)
                  .reduce((sum, [, list]) => sum + list.length, 0);

                return (
                  <div key={categoryName} className="space-y-0.5">
                    <div className="px-2.5 pt-1.5 pb-1 font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                      {categoryName}
                    </div>
                    {entries.map((entry, localIdx) => {
                      const orderIdx = priorCount + localIdx;
                      const active = activeIndex === orderIdx;
                      const { item } = entry;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(orderIdx)}
                          onClick={() => handleNavigate(item.href)}
                          className={cn(
                            'w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-fast min-w-0',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            active
                              ? 'bg-primary-soft/45 text-fg'
                              : 'hover:bg-surface-muted/70 text-fg',
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <Badge tone={resolveBadgeTone(item)} size="sm">
                                {item.badge || item.category}
                              </Badge>
                              <span className="text-xs sm:text-[13px] font-semibold text-fg truncate">
                                {item.title}
                              </span>
                            </div>
                            {item.subtitle ? (
                              <p className="text-xs text-fg-muted mt-0.5 truncate">
                                {item.subtitle}
                              </p>
                            ) : null}
                          </div>
                          <ArrowRight
                            className="size-3.5 text-fg-subtle shrink-0"
                            aria-hidden="true"
                          />
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="border-t border-border bg-surface-muted/50 px-4 py-2 flex items-center justify-between gap-3 text-[11px] text-fg-muted">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-border bg-surface px-1 font-mono text-[10px]">
                ↑↓
              </kbd>
              <span>Navegar</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-border bg-surface px-1 font-mono text-[10px]">
                ↵
              </kbd>
              <span>Abrir</span>
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-fg hover:bg-surface-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isDark ? (
                <Sun className="size-3 text-warning shrink-0" aria-hidden="true" />
              ) : (
                <Moon className="size-3 text-fg-muted shrink-0" aria-hidden="true" />
              )}
              <span>{isDark ? 'Tema claro' : 'Tema oscuro'}</span>
            </button>
            <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
              Ctrl + K
            </span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
