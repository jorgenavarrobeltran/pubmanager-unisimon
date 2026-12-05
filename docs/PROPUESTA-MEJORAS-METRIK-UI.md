# Propuesta Técnica de Mejoras Upstream para `@juanarenas31/metrik-ui` (`v0.13`)

**Origen:** Validación real en producción sobre **PubManager 360° — Universidad Simón Bolívar** (Next.js 16 App Router + Turbopack + Tailwind CSS v4 + Smartphone iOS/Android `360px–440px`).

---

## 1. Mejoras Prioritarias en `DataTable` (`@juanarenas31/metrik-ui/table`)

1. **Etiquetas legibles en el menú desplegable `"Columnas"`:**
   - **Hoy (`v0.12.0`):** muestra `column.id` literal (`approvedBudget`, `poNumber`).
   - **Propuesta:** resolver la etiqueta con `typeof column.columnDef.header === "string" ? column.columnDef.header : (column.columnDef.meta?.label ?? column.id)`.
2. **Búsqueda global multicolumna diferida + `<EmptyState />` integrado:**
   - Añadir soporte opcional para `globalFilter` (con `useDeferredValue` interno para mantener 60 fps en gama media móvil) sin obligar a concatenar columnas en un `accessorFn` artificial.
   - Soportar `emptyState?: ReactNode` directo cuando el filtrado deja `0` filas.
3. **Estilos y eventos por fila (`onRowClick`, `getRowClassName`):**
   - Permitir resaltar filas con alertas forenses (ej. revistas descontinuadas o diferencias cambiarias TRM) y abrir `<Sheet>` al pulsar una fila.

---

## 2. Resiliencia Mobile-First (`360px–440px`) en `styles.css`

1. **`.metrik-table-stack` en pantallas angostas (`360px`):**
   - Cambiar `td` apilado a `flex-wrap: wrap; align-items: flex-start; min-width: 0; gap: 0.5rem 0.75rem`.
   - Limitar `td[data-label]::before` a `max-width: 44%; white-space: normal` para evitar que encabezados largos empujen los montos fuera del borde derecho.
   - Soportar `td[data-stack-full="true"]` (`flex-direction: column; align-items: stretch`) para celdas que contienen selectores y botones de acción.
2. **Anti-zoom iOS Safari y Safe-Area en `Sheet`:**
   - Garantizar `font-size: 16px` en `Input`, `Select` y `Textarea` bajo `@media (pointer: coarse) and (max-width: 639px)` para evitar el auto-zoom intrusivo de Safari en iPhone.
   - Añadir variante `ResponsiveSheet` que alterne automáticamente entre `side="bottom"` (`max-h-[88dvh]` + `env(safe-area-inset-bottom)` + indicador táctil superior) en smartphone y `side="right"` en escritorio.

---

## 3. Empaquetado Next.js 16, Turbopack y Tailwind CSS v4

1. **Directiva `"use client";` en bundles interactivos (`tsup.config.ts`):**
   - Emitir banner `"use client";` en los puntos de entrada que usan `React.createContext`, `useState` o primitivos Radix para compatibilidad directa con React Server Components en Next.js 16.
2. **Aislamiento estricto del barril raíz (`dist/index.js`):**
   - No re-exportar `DataTable` ni `Calendar` desde `dist/index.js` (mantenerlos exclusivamente en `@juanarenas31/metrik-ui/table` y `@juanarenas31/metrik-ui/calendar`) para respetar `bundle-barrel-imports` y evitar exigir `@tanstack/react-table` / `react-day-picker` en rutas ligeras bajo Turbopack.
3. **Preset oficial `@juanarenas31/metrik-ui/tailwind-v4.css` + `@keyframes` completos de `Sheet`:**
   - Exportar una hoja `@theme inline` lista para `@import` en Tailwind v4 e incluir en `styles.css` los 6 `@keyframes` faltantes (`metrik-slide-in-left/top/bottom` y `out`) que consume `sheetVariants`.

---

## 4. Nuevos Componentes Analíticos Validados en PubManager (Candidatos `v0.13` / `v0.14`)

Ya implementados y probados en `src/components/ui/metrik-patterns.tsx` y `src/components/ui/metrik-data-table.tsx`:
- **`KpiStrip`:** tira ejecutiva con grilla `2×2` móvil, divisores de `1px`, soporte `active` / `onClick` con `startTransition` y `tabular-nums`.
- **`SegmentedBar`:** barra proporcional multicategoría renderizada en SVG puro con tokens `fill-*` (cero estilos inline).
- **`CrossFilterCard`:** tarjeta de distribución y concentración (por facultad, cohorte anual o top entidades) con barras simples o bicolores clicables para filtrado cruzado en vivo.
- **`ChipFilterBar` & `ScrollableTabsList`:** barras horizontales de una sola fila con `scroll-snap` y auto-scroll de pestaña activa para uso con una mano en celular.
