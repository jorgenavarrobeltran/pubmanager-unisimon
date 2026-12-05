'use client';

import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { FilterX, Inbox } from 'lucide-react';
import { DataTable, type ColumnDef, type DataTableProps } from '@juanarenas31/metrik-ui/table';
import { Button, EmptyState, cn } from '@juanarenas31/metrik-ui';
import { MetrikSearchInput } from './metrik-patterns';

export { DataTable, type ColumnDef, type DataTableProps };

export interface MetrikDataTableProps<TData, TValue = unknown> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  /**
   * Clave externa para reiniciar la paginación a la página 1 sin `useEffect` en cascada
   * (cumple `rerender-derived-state-no-effect` de Vercel React Best Practices).
   */
  resetKey?: string | number;
  /**
   * Búsqueda global multicolumna diferida (`useDeferredValue`) integrada sobre la tabla.
   * Si se pasa `searchFn`, no es necesario concatenar columnas artificialmente en `filterColumn`.
   */
  searchFn?: (row: TData, normalizedQuery: string) => boolean;
  searchPlaceholder?: string;
  searchAriaLabel?: string;
  /** Compatibilidad directa con el filtro de una columna de `@juanarenas31/metrik-ui/table`. */
  filterColumn?: string;
  filterPlaceholder?: string;
  pageSize?: number;
  hideToolbar?: boolean;
  /** Apilado móvil en tarjetas etiqueta/valor `< 640px`. Activo (`true`) por defecto. */
  stackOnMobile?: boolean;
  /** Acciones adicionales alineadas junto al buscador superior. */
  toolbarActions?: ReactNode;
  /** Configuración automática de `<EmptyState />` cuando `data` (o la búsqueda) queda vacía. */
  emptyTitle?: string;
  emptyDescription?: string;
  emptyIcon?: ReactNode;
  onClearFilters?: () => void;
  clearFiltersLabel?: string;
  className?: string;
}

export function MetrikDataTable<TData, TValue = unknown>({
  columns,
  data,
  resetKey,
  searchFn,
  searchPlaceholder = 'Buscar registros...',
  searchAriaLabel = 'Buscar en la tabla',
  filterColumn,
  filterPlaceholder,
  pageSize = 15,
  hideToolbar = false,
  stackOnMobile = true,
  toolbarActions,
  emptyTitle = 'No se encontraron registros',
  emptyDescription = 'Ajusta los criterios de búsqueda o restablece los filtros activos.',
  emptyIcon,
  onClearFilters,
  clearFiltersLabel = 'Restablecer filtros',
  className,
}: MetrikDataTableProps<TData, TValue>) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);

  const visibleData = useMemo(() => {
    if (!searchFn) return data;
    const q = deferredQuery.trim().toLowerCase();
    if (!q) return data;
    return data.filter((row) => searchFn(row, q));
  }, [data, deferredQuery, searchFn]);

  const effectiveKey = `${resetKey ?? 'default'}::${searchFn ? deferredQuery.trim().toLowerCase() : ''}`;
  const hasInternalQuery = Boolean(searchFn && query.trim().length > 0);
  const canReset = Boolean(onClearFilters || hasInternalQuery);

  const handleClearAll = () => {
    if (hasInternalQuery) setQuery('');
    onClearFilters?.();
  };

  return (
    <div className={cn('w-full max-w-full min-w-0 space-y-3', className)}>
      {(searchFn || toolbarActions != null) && !hideToolbar ? (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          {searchFn ? (
            <MetrikSearchInput
              value={query}
              onChange={setQuery}
              placeholder={searchPlaceholder}
              ariaLabel={searchAriaLabel}
              className="w-full sm:max-w-sm"
            />
          ) : (
            <div />
          )}
          {toolbarActions != null ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">{toolbarActions}</div>
          ) : null}
        </div>
      ) : null}

      {visibleData.length === 0 ? (
        <EmptyState
          icon={emptyIcon ?? <Inbox aria-hidden="true" />}
          title={emptyTitle}
          description={emptyDescription}
          action={
            canReset ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<FilterX aria-hidden="true" />}
                onClick={handleClearAll}
              >
                {clearFiltersLabel}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <DataTable
          key={effectiveKey}
          columns={columns}
          data={visibleData}
          filterColumn={searchFn ? undefined : filterColumn}
          filterPlaceholder={searchFn ? undefined : filterPlaceholder}
          pageSize={pageSize}
          hideToolbar={hideToolbar}
          stackOnMobile={stackOnMobile}
        />
      )}
    </div>
  );
}
