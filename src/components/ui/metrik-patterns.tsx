'use client';

import {
  startTransition,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Calendar, FilterX, RotateCcw, Search, Share2, X } from 'lucide-react';
import { shareInstitutionalItem } from '@/lib/nativeShare';
import { useSigedTheme } from '@/lib/sigedTheme';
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
  AlertDialogTrigger,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  ChipSelector,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  Input,
  Label,
  Progress,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  Separator,
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Skeleton,
  Spinner,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Toaster,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  cn,
  toast,
  useDebounce,
  useDisclosure,
} from '@juanarenas31/metrik-ui';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@juanarenas31/metrik-ui/table';

export {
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
  AlertDialogTrigger,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  ChipSelector,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  Input,
  Label,
  Progress,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  Separator,
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Skeleton,
  Spinner,
  Switch,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Toaster,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  cn,
  toast,
  useDebounce,
  useDisclosure,
};

export type {
  AlertProps,
  BadgeProps,
  ButtonProps,
  ChipOption,
  ChipSelectorProps,
  DialogContentProps,
  EmptyStateProps,
  InputProps,
  LabelProps,
  ProgressProps,
  SeparatorProps,
  SheetContentProps,
  SkeletonProps,
  SpinnerProps,
  TextareaProps,
  ToasterProps,
  TooltipContentProps,
} from '@juanarenas31/metrik-ui';

export type { TableCellProps, TableProps } from '@juanarenas31/metrik-ui/table';

export type MetrikBadgeTone =
  | 'primary'
  | 'info'
  | 'success'
  | 'warning'
  | 'danger'
  | 'neutral'
  | 'accent';

/* ─── Hook SSR-safe sin cascading renders para detectar viewport móvil ───── */

function subscribeMobileQuery(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const mql = window.matchMedia('(max-width: 639px)');
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
}

function getMobileSnapshot() {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches;
}

function getMobileServerSnapshot() {
  return false;
}

export function useIsMobileViewport(): boolean {
  return useSyncExternalStore(
    subscribeMobileQuery,
    getMobileSnapshot,
    getMobileServerSnapshot,
  );
}

/* ─── 1. MetrikPageShell ─────────────────────────────────────────────────── */

export interface MetrikPageShellProps {
  children: ReactNode;
  className?: string;
}

export function MetrikPageShell({ children, className }: MetrikPageShellProps) {
  const { theme } = useSigedTheme();
  return (
    <div
      className={cn(
        'metrik-scope w-full max-w-full min-w-0 overflow-x-clip min-h-[100dvh] bg-bg text-fg font-sans px-3 pt-4 pb-[max(7.25rem,calc(5.75rem+env(safe-area-inset-bottom)))] sm:px-6 sm:py-6 lg:px-8 space-y-4 sm:space-y-6',
        className,
      )}
    >
      {children}
      <Toaster theme={theme} />
    </div>
  );
}

/* ─── 2. MetrikPageHeader ────────────────────────────────────────────────── */

export interface MetrikPageHeaderProps {
  eyebrow?: string;
  badgeText?: string;
  badgeTone?: MetrikBadgeTone;
  title: string;
  description?: ReactNode;
  metadata?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function MetrikPageHeader({
  eyebrow,
  badgeText,
  badgeTone,
  title,
  description,
  metadata,
  actions,
  className,
}: MetrikPageHeaderProps) {
  return (
    <header
      className={cn(
        'w-full max-w-full min-w-0 rounded-xl border border-border bg-surface px-4 py-4 sm:px-6 sm:py-5 shadow-xs',
        className,
      )}
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          {(eyebrow || badgeText) ? (
            <div className="flex flex-wrap items-center gap-2.5">
              {eyebrow ? (
                <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  {eyebrow}
                </span>
              ) : null}
              {badgeText ? (
                <Badge tone={badgeTone ?? 'primary'} size="sm" dot>
                  {badgeText}
                </Badge>
              ) : null}
            </div>
          ) : null}
          <h1
            className={cn(
              'font-display text-xl sm:text-2xl lg:text-[28px] font-bold tracking-tight text-fg break-words',
              (eyebrow || badgeText) && 'mt-1.5',
            )}
          >
            {title}
          </h1>
          {description != null ? (
            <div className="text-sm text-fg-muted mt-1 max-w-3xl">
              {description}
            </div>
          ) : null}
        </div>

        {(metadata != null || actions != null) ? (
          <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
            {metadata != null ? (
              <div className="text-xs text-fg-muted">{metadata}</div>
            ) : null}
            {actions != null ? (
              <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
                {actions}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </header>
  );
}

/* ─── 3. MetrikKpiStrip ──────────────────────────────────────────────────── */

export interface MetrikKpiItem {
  id: string;
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  badge?: {
    text: string;
    tone?: MetrikBadgeTone;
  };
  icon?: ReactNode;
  active?: boolean;
  onClick?: () => void;
}

export interface MetrikKpiStripProps {
  items: MetrikKpiItem[];
  columns?: 2 | 3 | 4 | 5 | 6;
  className?: string;
}

const KPI_GRID_COLS: Record<2 | 3 | 4 | 5 | 6, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-2 lg:grid-cols-4',
  5: 'grid-cols-2 lg:grid-cols-3 xl:grid-cols-5',
  6: 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-6',
};

export function MetrikKpiStrip({
  items,
  columns,
  className,
}: MetrikKpiStripProps) {
  if (items.length === 0) return null;

  const resolvedColumns =
    columns ?? (Math.min(Math.max(items.length, 2), 6) as 2 | 3 | 4 | 5 | 6);

  return (
    <div
      className={cn(
        'w-full max-w-full min-w-0 grid gap-px overflow-hidden rounded-xl border border-border bg-border shadow-xs',
        KPI_GRID_COLS[resolvedColumns],
        className,
      )}
    >
      {items.map((item) => {
        const inner = (
          <>
            <div className="flex items-start justify-between gap-1.5 sm:gap-2">
              <span className="font-mono text-[10px] sm:text-[10.5px] uppercase tracking-wider sm:tracking-widest text-fg-subtle leading-tight line-clamp-2">
                {item.label}
              </span>
              {(item.badge || item.icon) ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  {item.badge ? (
                    <Badge tone={item.badge.tone ?? 'neutral'} size="sm">
                      {item.badge.text}
                    </Badge>
                  ) : null}
                  {item.icon ? (
                    <span
                      aria-hidden="true"
                      className={cn(
                        'text-fg-subtle shrink-0 [&>svg]:size-3.5 sm:[&>svg]:size-4',
                        item.badge ? 'hidden sm:inline-flex' : 'inline-flex',
                      )}
                    >
                      {item.icon}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="font-display text-lg sm:text-2xl font-bold tabular-nums text-fg tracking-tight break-words">
              {item.value}
            </div>

            {item.hint != null ? (
              <div className="text-[11px] sm:text-xs text-fg-muted tabular-nums line-clamp-2">
                {item.hint}
              </div>
            ) : null}
          </>
        );

        if (item.onClick) {
          const handleClick = item.onClick;
          return (
            <div key={item.id} className="bg-surface flex min-w-0">
              <button
                type="button"
                onClick={() => startTransition(() => handleClick())}
                aria-pressed={Boolean(item.active)}
                className={cn(
                  'w-full px-3.5 py-3 sm:px-5 sm:py-4 flex flex-col justify-between gap-1.5 min-w-0',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  'text-left transition-colors duration-fast',
                  item.active
                    ? 'bg-primary-soft/35 border-t-2 border-t-primary'
                    : 'bg-surface hover:bg-surface-muted/60',
                )}
              >
                {inner}
              </button>
            </div>
          );
        }

        return (
          <div
            key={item.id}
            className={cn(
              'bg-surface px-3.5 py-3 sm:px-5 sm:py-4 flex flex-col justify-between gap-1.5 min-w-0',
              item.active && 'border-t-2 border-t-primary',
            )}
          >
            {inner}
          </div>
        );
      })}
    </div>
  );
}

/* ─── 4. MetrikSectionCard ───────────────────────────────────────────────── */

export interface MetrikSectionCardProps {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  noPadding?: boolean;
}

export function MetrikSectionCard({
  eyebrow,
  title,
  description,
  actions,
  children,
  className,
  contentClassName,
  noPadding,
}: MetrikSectionCardProps) {
  return (
    <Card
      className={cn(
        'w-full max-w-full min-w-0 rounded-xl',
        noPadding && 'overflow-hidden',
        className,
      )}
    >
      <CardHeader
        className={cn(
          'flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 px-4 pt-4 pb-3 sm:px-5 sm:pt-5 sm:pb-4',
          noPadding && 'border-b border-border',
        )}
      >
        <div className="min-w-0 space-y-1">
          {eyebrow ? (
            <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
              {eyebrow}
            </div>
          ) : null}
          <CardTitle className="font-display text-base font-semibold text-fg">
            {title}
          </CardTitle>
          {description != null ? (
            <CardDescription className="text-xs sm:text-sm text-fg-muted">
              {description}
            </CardDescription>
          ) : null}
        </div>

        {actions != null ? (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {actions}
          </div>
        ) : null}
      </CardHeader>

      <CardContent
        className={cn(
          noPadding ? 'px-0 pb-0' : 'px-4 pb-4 sm:px-5 sm:pb-5',
          contentClassName,
        )}
      >
        {children}
      </CardContent>
    </Card>
  );
}

/* ─── 5. MetrikScrollableTabsList (Modern Web Guidance: single-row swipe) ── */

export interface MetrikScrollableTabsListProps {
  children: ReactNode;
  className?: string;
}

export function MetrikScrollableTabsList({
  children,
  className,
}: MetrikScrollableTabsListProps) {
  const handleTabClick = (e: MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement | null)?.closest('[role="tab"]');
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  return (
    <div
      onClick={handleTabClick}
      className="w-full max-w-full min-w-0 overflow-x-auto overscroll-x-contain snap-x snap-proximity border-b border-border [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <TabsList
        variant="underline"
        className={cn(
          'w-max min-w-full justify-start gap-4 sm:gap-6 border-b-0 px-0.5 [&>[role=tab]]:snap-start [&>[role=tab]]:shrink-0',
          className,
        )}
      >
        {children}
      </TabsList>
    </div>
  );
}

/* ─── 6. MetrikChipFilterBar (Swipe táctil en móvil + wrap en escritorio) ── */

export interface MetrikChipFilterItem<T extends string = string> {
  value: T;
  label: string;
  count?: number | string;
  icon?: ReactNode;
}

export interface MetrikChipFilterBarProps<T extends string = string> {
  items: MetrikChipFilterItem<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  className?: string;
}

export function MetrikChipFilterBar<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel = 'Filtros rápidos',
  className,
}: MetrikChipFilterBarProps<T>) {
  if (items.length === 0) return null;

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        'w-full max-w-full min-w-0 flex items-center gap-2 overflow-x-auto sm:flex-wrap sm:overflow-visible overscroll-x-contain snap-x snap-proximity pb-1 sm:pb-0 [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        className,
      )}
    >
      {items.map((item) => {
        const active = item.value === value;
        return (
          <Button
            key={item.value}
            type="button"
            size="sm"
            variant={active ? 'secondary' : 'outline'}
            leftIcon={item.icon}
            aria-pressed={active}
            onClick={() => startTransition(() => onChange(item.value))}
            className={cn(
              'shrink-0 snap-start',
              active && 'border-primary bg-primary-soft text-teal-800',
            )}
          >
            <span>{item.label}</span>
            {item.count !== undefined ? (
              <span className="font-mono text-[11px] tabular-nums opacity-75 ml-1">
                ({item.count})
              </span>
            ) : null}
          </Button>
        );
      })}
    </div>
  );
}

/* ─── 6b. MetrikVigenciaBar (Barra sticky multi-año estándar SIGED) ──────── */

export interface MetrikVigenciaItem {
  value: string; // 'ALL' para Histórico Completo, '2026', '2025', ..., 'LE_2019'
  label: string;
  count?: number;
}

export interface MetrikVigenciaBarProps {
  items: readonly MetrikVigenciaItem[];
  selectedYears: readonly string[];
  onToggleYear: (value: string) => void;
  onClear?: () => void;
  sticky?: boolean;
  label?: string;
  ariaLabel?: string;
  className?: string;
}

export function MetrikVigenciaBar({
  items,
  selectedYears,
  onToggleYear,
  onClear,
  sticky = true,
  label = 'VIGENCIA',
  ariaLabel = 'Filtrar por vigencia anual (selección múltiple)',
  className,
}: MetrikVigenciaBarProps) {
  if (items.length === 0) return null;

  return (
    <div
      className={cn(
        'w-full max-w-full min-w-0 rounded-xl border border-border bg-surface/95 backdrop-blur px-3.5 py-2.5 sm:px-4 shadow-xs flex flex-col sm:flex-row sm:items-center gap-2.5',
        sticky && 'sticky top-12 sm:top-14 z-sticky',
        className,
      )}
    >
      <div className="flex items-center justify-between sm:justify-start gap-2 text-fg-subtle shrink-0">
        <div className="flex items-center gap-2">
          <Calendar className="size-4 shrink-0" aria-hidden="true" />
          <span className="font-mono text-[11px] uppercase tracking-widest">
            {label}
          </span>
        </div>
      </div>

      <div
        role="group"
        aria-label={ariaLabel}
        className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto sm:flex-wrap sm:overflow-visible overscroll-x-contain snap-x snap-proximity pb-1 sm:pb-0 [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item) => {
          const isAll = item.value === 'ALL' || item.value === 'all';
          const isActive = isAll
            ? selectedYears.length === 0
            : selectedYears.includes(item.value);

          return (
            <Button
              key={item.value}
              type="button"
              size="sm"
              variant={isActive ? 'secondary' : 'outline'}
              aria-pressed={isActive}
              onClick={() => startTransition(() => onToggleYear(item.value))}
              className={cn(
                'shrink-0 snap-start',
                isActive && 'border border-primary bg-primary-soft text-teal-800',
              )}
            >
              <span>{item.label}</span>
              {typeof item.count === 'number' ? (
                <span
                  className={cn(
                    'font-mono text-[11px] tabular-nums',
                    isActive ? 'text-teal-700' : 'text-fg-subtle',
                  )}
                >
                  ({item.count.toLocaleString('es-CO')})
                </span>
              ) : null}
            </Button>
          );
        })}

        {selectedYears.length > 1 ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() =>
              startTransition(() => (onClear ? onClear() : onToggleYear('ALL')))
            }
            className="shrink-0 text-xs text-fg-muted hover:text-fg"
          >
            <X className="size-3.5" aria-hidden="true" />
            <span>{`${selectedYears.length} años · Todos`}</span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/* ─── 7. MetrikSegmentedBar (Barra proporcional cero inline-styles) ──────── */

export type MetrikSegmentTone =
  | 'primary'
  | 'info'
  | 'success'
  | 'warning'
  | 'danger'
  | 'neutral';

const SEGMENT_FILL_CLASSES: Record<MetrikSegmentTone, string> = {
  primary: 'fill-primary',
  info: 'fill-info',
  success: 'fill-success',
  warning: 'fill-warning',
  danger: 'fill-danger',
  neutral: 'fill-border-strong',
};

const SEGMENT_DOT_CLASSES: Record<MetrikSegmentTone, string> = {
  primary: 'bg-primary',
  info: 'bg-info',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  neutral: 'bg-border-strong',
};

export interface MetrikSegmentItem {
  id: string;
  label: string;
  value: number;
  tone?: MetrikSegmentTone;
  detail?: string;
}

export interface MetrikSegmentedBarProps {
  segments: MetrikSegmentItem[];
  showLegend?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function MetrikSegmentedBar({
  segments,
  showLegend = true,
  ariaLabel = 'Distribución proporcional',
  className,
}: MetrikSegmentedBarProps) {
  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  if (total <= 0) return null;

  const { rects } = segments
    .filter((s) => s.value > 0)
    .reduce<{
      cursor: number;
      rects: Array<MetrikSegmentItem & { start: number; pct: number }>;
    }>(
      (acc, s) => {
        const pct = (Math.max(0, s.value) / total) * 100;
        const nextRect = { ...s, start: acc.cursor, pct };
        return {
          cursor: acc.cursor + pct,
          rects: [...acc.rects, nextRect],
        };
      },
      { cursor: 0, rects: [] },
    );

  return (
    <div className={cn('w-full min-w-0 space-y-2', className)}>
      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox="0 0 100 6"
        preserveAspectRatio="none"
        className="w-full h-2.5 rounded-full overflow-hidden bg-surface-muted block"
      >
        {rects.map((r) => (
          <rect
            key={r.id}
            x={r.start}
            y={0}
            width={r.pct}
            height={6}
            className={SEGMENT_FILL_CLASSES[r.tone ?? 'primary']}
          >
            <title>{`${r.label}: ${r.detail ?? `${r.pct.toFixed(1)}%`}`}</title>
          </rect>
        ))}
      </svg>

      {showLegend ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted tabular-nums">
          {rects.map((r) => (
            <div key={r.id} className="inline-flex items-center gap-1.5 min-w-0">
              <span
                aria-hidden="true"
                className={cn(
                  'size-2 rounded-full shrink-0',
                  SEGMENT_DOT_CLASSES[r.tone ?? 'primary'],
                )}
              />
              <span className="truncate font-medium text-fg">{r.label}</span>
              <span className="font-mono text-[11px] text-fg-subtle">
                {r.detail ?? `${r.pct.toFixed(1)}%`}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ─── 8. MetrikCrossFilterCard (Tarjetas analíticas interactivas) ────────── */

export interface MetrikCrossFilterRow {
  id: string;
  label: string;
  primaryMetric: ReactNode;
  secondaryLeft?: ReactNode;
  secondaryRight?: ReactNode;
  /** Porcentaje principal (0–100) para la barra horizontal. */
  sharePct: number;
  tone?: MetrikSegmentTone;
  /** Porcentaje secundario opcional (ej. vigentes vs. cerradas en barra bicolor). */
  secondarySharePct?: number;
  secondaryTone?: MetrikSegmentTone;
}

export interface MetrikCrossFilterCardProps {
  eyebrow?: string;
  title: string;
  icon?: ReactNode;
  rows: MetrikCrossFilterRow[];
  selectedId?: string | null;
  onSelect: (id: string) => void;
  footer?: ReactNode;
  className?: string;
}

export function MetrikCrossFilterCard({
  eyebrow,
  title,
  icon,
  rows,
  selectedId,
  onSelect,
  footer,
  className,
}: MetrikCrossFilterCardProps) {
  return (
    <Card className={cn('w-full max-w-full min-w-0 rounded-xl bg-surface', className)}>
      <CardHeader className="px-4 pt-3.5 pb-2.5 flex flex-row items-center justify-between gap-2">
        <div className="min-w-0">
          {eyebrow ? (
            <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
              {eyebrow}
            </div>
          ) : null}
          <CardTitle className="font-display text-sm font-semibold text-fg truncate">
            {title}
          </CardTitle>
        </div>
        {icon ? (
          <span aria-hidden="true" className="text-fg-subtle shrink-0 [&>svg]:size-4">
            {icon}
          </span>
        ) : null}
      </CardHeader>

      <CardContent className="px-3.5 pb-3.5 space-y-1.5">
        {rows.map((row) => {
          const active = selectedId === row.id;
          const p1 = Math.max(0, Math.min(100, row.sharePct));
          const p2 = Math.max(0, Math.min(100 - p1, row.secondarySharePct ?? 0));
          return (
            <button
              key={row.id}
              type="button"
              aria-pressed={active}
              onClick={() => startTransition(() => onSelect(row.id))}
              className={cn(
                'w-full text-left rounded-lg border px-2.5 py-2 transition-colors duration-fast tabular-nums',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'border-primary bg-primary-soft/35'
                  : 'border-border bg-bg/60 hover:bg-surface-muted/70',
              )}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-fg">
                <span className="truncate">{row.label}</span>
                <span className="font-mono shrink-0">{row.primaryMetric}</span>
              </div>

              {(row.secondaryLeft != null || row.secondaryRight != null) ? (
                <div className="flex items-center justify-between gap-2 text-[11px] text-fg-muted mt-0.5">
                  <span className="truncate">{row.secondaryLeft}</span>
                  <span className="shrink-0">{row.secondaryRight}</span>
                </div>
              ) : null}

              <svg
                aria-hidden="true"
                viewBox="0 0 100 4"
                preserveAspectRatio="none"
                className="w-full h-1.5 rounded-full overflow-hidden bg-surface-muted mt-1.5 block"
              >
                {p1 > 0 ? (
                  <rect
                    x={0}
                    y={0}
                    width={p1}
                    height={4}
                    className={SEGMENT_FILL_CLASSES[row.tone ?? 'primary']}
                  />
                ) : null}
                {p2 > 0 ? (
                  <rect
                    x={p1}
                    y={0}
                    width={p2}
                    height={4}
                    className={SEGMENT_FILL_CLASSES[row.secondaryTone ?? 'danger']}
                  />
                ) : null}
              </svg>
            </button>
          );
        })}

        {footer != null ? <div className="pt-1.5">{footer}</div> : null}
      </CardContent>
    </Card>
  );
}

/* ─── 9. MetrikActiveFilterBar (Cinta de filtro activo + 1-clic reset) ───── */

export interface MetrikActiveFilterBarProps {
  visible: boolean;
  summary: ReactNode;
  onReset: () => void;
  resetLabel?: string;
  className?: string;
}

export function MetrikActiveFilterBar({
  visible,
  summary,
  onReset,
  resetLabel = 'Restablecer filtros',
  className,
}: MetrikActiveFilterBarProps) {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'w-full flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-primary/40 bg-primary-soft/30 px-3.5 py-2.5 text-xs text-fg tabular-nums',
        className,
      )}
    >
      <div className="min-w-0 font-medium">{summary}</div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        leftIcon={<FilterX aria-hidden="true" />}
        onClick={() => startTransition(() => onReset())}
        className="bg-surface shrink-0"
      >
        {resetLabel}
      </Button>
    </div>
  );
}

/* ─── 10. MetrikResponsiveSheet (Bottom Sheet móvil / Side Drawer PC) ────── */

export interface MetrikResponsiveSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  desktopClassName?: string;
}

export function MetrikResponsiveSheet({
  open,
  onOpenChange,
  eyebrow,
  title,
  description,
  children,
  footer,
  desktopClassName = 'sm:max-w-lg',
}: MetrikResponsiveSheetProps) {
  const isMobile = useIsMobileViewport();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? 'bottom' : 'right'}
        className={cn(
          'overflow-y-auto',
          isMobile
            ? 'w-full max-w-full max-h-[88dvh] rounded-t-2xl pb-[max(1.25rem,env(safe-area-inset-bottom))]'
            : cn('w-[92vw]', desktopClassName),
        )}
      >
        {isMobile ? (
          <div
            aria-hidden="true"
            className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-border-strong/60"
          />
        ) : null}

        <SheetHeader>
          {eyebrow ? (
            <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
              {eyebrow}
            </div>
          ) : null}
          <SheetTitle>{title}</SheetTitle>
          {description != null ? (
            <SheetDescription>{description}</SheetDescription>
          ) : null}
        </SheetHeader>

        <div className="mt-5 space-y-4">{children}</div>

        {footer != null ? <SheetFooter className="mt-6">{footer}</SheetFooter> : null}
      </SheetContent>
    </Sheet>
  );
}

/* ─── 11. MetrikSearchInput ──────────────────────────────────────────────── */

export interface MetrikSearchInputProps {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  ariaLabel: string;
  className?: string;
}

export function MetrikSearchInput({
  value,
  onChange,
  placeholder = 'Buscar...',
  ariaLabel,
  className,
}: MetrikSearchInputProps) {
  return (
    <div className={cn('relative flex items-center', className)}>
      <Search
        aria-hidden="true"
        className="absolute left-3 size-4 text-fg-subtle pointer-events-none"
      />
      <Input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="pl-9 pr-8 [&::-webkit-search-cancel-button]:hidden"
      />
      {value.length > 0 ? (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Limpiar búsqueda"
          className="absolute right-2 inline-flex size-6 items-center justify-center rounded-sm text-fg-subtle transition-colors duration-fast hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

/* ─── 11b. MetrikShareViewButton & MetrikNativeShareButton ──────────────── */

export interface MetrikShareViewButtonProps {
  title: string;
  summaryText?: string;
  label?: string;
  className?: string;
}

export function MetrikShareViewButton({
  title,
  summaryText = 'Corte analítico filtrado desde SIGED — Universidad Simón Bolívar.',
  label = 'Compartir vista',
  className,
}: MetrikShareViewButtonProps) {
  const handleShare = async () => {
    const outcome = await shareInstitutionalItem({
      title,
      text: summaryText,
      url: typeof window !== 'undefined' ? window.location.href : undefined,
    });
    if (outcome === 'copied') {
      toast.success('Enlace exacto con los filtros activos copiado al portapapeles.');
    } else if (outcome === 'failed') {
      toast.error('No fue posible compartir el enlace en este navegador.');
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      leftIcon={<Share2 aria-hidden="true" />}
      onClick={handleShare}
      className={className}
    >
      {label}
    </Button>
  );
}

export interface MetrikNativeShareButtonProps {
  title: string;
  text: string;
  url?: string;
  label?: string;
  size?: 'sm' | 'md';
  variant?: 'outline' | 'secondary' | 'ghost';
  className?: string;
}

export function MetrikNativeShareButton({
  title,
  text,
  url,
  label = 'Compartir',
  size = 'sm',
  variant = 'outline',
  className,
}: MetrikNativeShareButtonProps) {
  const handleShare = async () => {
    const outcome = await shareInstitutionalItem({ title, text, url });
    if (outcome === 'copied') {
      toast.success('Resumen copiado al portapapeles listo para WhatsApp o correo.');
    } else if (outcome === 'failed') {
      toast.error('No se pudo compartir la ficha.');
    }
  };

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      leftIcon={<Share2 aria-hidden="true" />}
      onClick={handleShare}
      className={className}
    >
      {label}
    </Button>
  );
}

/* ─── 12. MetrikLoadingState & MetrikErrorState ──────────────────────────── */

export interface MetrikLoadingStateProps {
  kpiCount?: number;
  rows?: number;
  className?: string;
}

export function MetrikLoadingState({
  kpiCount = 4,
  rows = 5,
  className,
}: MetrikLoadingStateProps) {
  const resolvedColumns = Math.min(Math.max(kpiCount, 2), 6) as
    | 2
    | 3
    | 4
    | 5
    | 6;

  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className={cn('w-full max-w-full min-w-0 space-y-4 sm:space-y-6', className)}
    >
      <span className="sr-only">Cargando información...</span>

      <div className="w-full max-w-full min-w-0 rounded-xl border border-border bg-surface px-4 py-4 sm:px-6 sm:py-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-2.5 flex-1 min-w-0">
            <Skeleton className="h-3 w-28 sm:w-32" />
            <Skeleton className="h-7 w-48 sm:w-80" />
            <Skeleton className="h-4 w-full max-w-md" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-9 w-24 sm:w-28" />
            <Skeleton className="h-9 w-28 sm:w-32" />
          </div>
        </div>
      </div>

      {kpiCount > 0 ? (
        <div
          className={cn(
            'w-full max-w-full min-w-0 grid gap-px overflow-hidden rounded-xl border border-border bg-border shadow-xs',
            KPI_GRID_COLS[resolvedColumns],
          )}
        >
          {Array.from({ length: kpiCount }).map((_, idx) => (
            <div
              key={idx}
              className="bg-surface px-3.5 py-3 sm:px-5 sm:py-4 flex flex-col justify-between gap-2 min-w-0"
            >
              <Skeleton className="h-3 w-20 sm:w-24" />
              <Skeleton className="h-6 sm:h-7 w-24 sm:w-32" />
              <Skeleton className="h-3 w-16 sm:w-20" />
            </div>
          ))}
        </div>
      ) : null}

      <Card className="w-full max-w-full min-w-0 rounded-xl">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 pt-4 pb-3 sm:px-5 sm:pt-5 sm:pb-4 border-b border-border">
          <div className="space-y-2 min-w-0">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-5 w-40 sm:w-48" />
          </div>
          <Skeleton className="h-9 w-full sm:w-56" />
        </CardHeader>
        <CardContent className="px-4 py-4 sm:px-5 space-y-3">
          {Array.from({ length: rows }).map((_, idx) => (
            <Skeleton key={idx} className="h-10 w-full" />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

export interface MetrikErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}

export function MetrikErrorState({
  title = 'Error al cargar los datos',
  message,
  onRetry,
  className,
}: MetrikErrorStateProps) {
  return (
    <Alert tone="danger" className={cn('items-start', className)}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <AlertTitle>{title}</AlertTitle>
          <AlertDescription>{message}</AlertDescription>
        </div>
        {onRetry ? (
          <div className="shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<RotateCcw aria-hidden="true" />}
              onClick={onRetry}
              className="bg-surface"
            >
              Reintentar
            </Button>
          </div>
        ) : null}
      </div>
    </Alert>
  );
}

/* ─── 13. Constantes para Recharts con tokens CSS Metri-K ────────────────── */

export const METRIK_CHART_COLORS = {
  teal: 'var(--metrik-teal-500)',
  tealDark: 'var(--metrik-teal-700)',
  tealSoft: 'var(--metrik-teal-200)',
  blue: 'var(--metrik-blue-500)',
  blueDark: 'var(--metrik-blue-700)',
  coral: 'var(--metrik-coral-500)',
  amber: 'var(--metrik-amber-500)',
  slate: 'var(--metrik-slate-400)',
  border: 'var(--metrik-border)',
  categorical: [
    'var(--metrik-teal-500)',
    'var(--metrik-blue-500)',
    'var(--metrik-coral-500)',
    'var(--metrik-amber-500)',
    'var(--metrik-teal-700)',
    'var(--metrik-blue-700)',
    'var(--metrik-slate-400)',
  ],
} as const;

export const METRIK_CHART_TOOLTIP_STYLE: CSSProperties = {
  backgroundColor: 'var(--metrik-surface-elev)',
  borderColor: 'var(--metrik-border)',
  borderWidth: '1px',
  borderStyle: 'solid',
  borderRadius: 'var(--metrik-radius-md)',
  boxShadow: 'var(--metrik-shadow-md)',
  color: 'var(--metrik-fg)',
  fontFamily: 'var(--font-sans)',
  fontSize: '12px',
  fontVariantNumeric: 'tabular-nums',
  padding: '8px 12px',
};

export const METRIK_CHART_AXIS_TICK: {
  fill: string;
  fontSize: number;
  fontFamily: string;
} = {
  fill: 'var(--metrik-fg-muted)',
  fontSize: 11,
  fontFamily: 'var(--font-mono)',
};
