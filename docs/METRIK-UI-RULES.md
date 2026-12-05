# Reglas Oficiales de Diseño y Uso de `@juanarenas31/metrik-ui` (`v0.12.0`)

> **Fuentes verificadas directamente:**
> - `node_modules/@juanarenas31/metrik-ui/package.json` (`v0.12.0`)
> - `node_modules/@juanarenas31/metrik-ui/README.md`
> - `node_modules/@juanarenas31/metrik-ui/dist/tokens.css`
> - `node_modules/@juanarenas31/metrik-ui/dist/styles.css`
> - `node_modules/@juanarenas31/metrik-ui/dist/tailwind-preset.js`
> - `node_modules/@juanarenas31/metrik-ui/dist/*.d.ts` (`index.d.ts`, `forms.d.ts`, `table.d.ts`, `calendar.d.ts`, `layout.d.ts`, `charts.d.ts`, `command.d.ts`)
> - Catálogo vivo oficial: `https://ui-metrik-example.vercel.app/#marca`

---

## 1. Inicialización y Arquitectura CSS en Next.js 16 + Tailwind v4

1. **Orden de capas CSS (`src/app/globals.css`):**
   ```css
   @layer theme, base, legacy, components, utilities;
   ```
   - `tokens.css` y `tailwindcss/theme.css` se cargan en `layer(theme)`.
   - El CSS histórico de pantallas aún no migradas vive encapsulado en `@layer legacy` para que las clases utilitarias de Tailwind (`layer(utilities)`) de `@juanarenas31/metrik-ui` ganen siempre en cascada sin activar el *Preflight* destructivo sobre pantallas antiguas.
   - Se declara `@source "../../node_modules/@juanarenas31/metrik-ui/dist/**/*.js";` para que `@tailwindcss/postcss` v4 compile todas las clases internas de la librería.
2. **Requisito de Cliente (`'use client'`) en Next.js 16 App Router *(verificado en `dist/index.js`)*:**
   - Los archivos compilados en `node_modules/@juanarenas31/metrik-ui/dist/*.js` **no** incluyen la directiva `"use client";` en su primera línea y usan hooks de React/Radix (`createContext`, `useState`, `forwardRef`).
   - **Regla obligatoria:** Todo archivo o wrapper de patrón que importe componentes JS de `@juanarenas31/metrik-ui` DEBE tener `'use client';` al inicio (o consumirse desde un Client Component).
3. **Dependencias Peer y Bundler Turbopack *(verificado en `dist/index.js:1-3` y `dist/chunk-WBSVG3VB.js:8`)*:**
   - Aunque `package.json` declara `recharts`, `@tanstack/react-table` y `react-day-picker` como `peerDependenciesMeta.*.optional = true`, el entry principal `dist/index.js` re-exporta estáticamente `chunk-WBSVG3VB.js` (`@tanstack/react-table`) y `chunk-OCQZCAY5.js` (`react-day-picker`).
   - En **Turbopack (Next.js 16)**, importar del barril raíz `@juanarenas31/metrik-ui` requiere que `@tanstack/react-table` y `react-day-picker` estén instalados (o importar exclusivamente subpaths puros como `@juanarenas31/metrik-ui/layout` / `@juanarenas31/metrik-ui/forms` si no están instalados).
   - Para gráficos, PubManager mantiene `recharts@^3.8.1` directo estilizado con las variables CSS `--metrik-*` (evitando el conflicto con `peerOptional recharts@^2.15.0` de `@juanarenas31/metrik-ui/charts`).

---

## 2. Sistema de Color Oficial Metri-K (`tokens.css` + `#marca`)

**Prohibido usar colores HEX arbitrarios o estilos inline con colores quemados en pantallas migradas.** Todo color proviene de tokens semánticos o de las rampas de Metri-K:

### 2.1. Identidad de Marca (`#marca`)
- **Primario (Teal Metri-K):** `#009F97` (`--metrik-teal-500` / `--metrik-primary` / `bg-primary`, `text-primary`)
  - Hover primario: `#1EA486` (`--metrik-teal-600` / `hover:bg-primary-hover`)
  - Superficie suave primaria: `#D6F4EA` (`--metrik-teal-100` / `bg-primary-soft`)
  - Escala oscura institucional: `#0A4838` (`--metrik-teal-900`) y `#062B22` (`--metrik-teal-950`)
- **Acento / Destructivo (Coral Metri-K):** `#FF485B` (`--metrik-coral-500` / `--metrik-accent` / `bg-accent`)
  - Peligro / Error: `#D94E5D` (`--metrik-coral-600` / `--metrik-danger` / `text-danger`, `bg-danger-soft`)
- **Información Académica / Datos / Enlaces (Blue Metri-K):** `#266CAE` (`--metrik-blue-500` / `--metrik-info` / `text-info`, `bg-info-soft`, `text-info-fg` `#1A4977`)
- **Advertencia (Amber Metri-K):** `#E7A300` (`--metrik-amber-500` / `--metrik-warning` / `bg-warning-soft` `#FCEFCF`)
- **Éxito (Success):** `#1EA486` (`--metrik-teal-600` / `--metrik-success` / `bg-success-soft` `#D6F4EA`)

### 2.2. Superficies, Texto y Bordes (Rampa Slate Fría)
| Token CSS | Clase Tailwind | Valor Light | Valor Dark (`.dark`) | Uso obligatorio |
|---|---|---|---|---|
| `--metrik-bg` | `bg-bg` | `#FAFBFC` (`slate-50`) | `#0F1216` (`slate-950`) | Fondo general de página |
| `--metrik-surface` | `bg-surface` | `#FFFFFF` | `#1A2028` (`slate-900`) | Tarjetas (`Card`), tablas y contenedores |
| `--metrik-surface-muted` | `bg-surface-muted` | `#F1F3F5` (`slate-100`) | `#2C3743` (`slate-800`) | Cabeceras sutiles, hovers, fondos de chips/tabs |
| `--metrik-surface-elev` | `bg-surface-elev` | `#FFFFFF` | `#2C3743` (`slate-800`) | Popovers, modales, dropdowns |
| `--metrik-border` | `border-border` | `#E3E6EA` (`slate-200`) | `#444A52` (`slate-700`) | Bordes estándar de tarjetas, inputs y divisores |
| `--metrik-border-strong` | `border-border-strong` | `#CBD0D6` (`slate-300`) | `#5B626C` (`slate-600`) | Bordes enfatizados en hover/focus |
| `--metrik-fg` | `text-fg` | `#2C3743` (`slate-800`) | `#FAFBFC` (`slate-50`) | Texto principal |
| `--metrik-fg-muted` | `text-fg-muted` | `#7A828C` (`slate-500`) | `#A4ABB4` (`slate-400`) | Subtítulos, descripciones y metadatos |
| `--metrik-fg-subtle` | `text-fg-subtle` | `#A4ABB4` (`slate-400`) | `#7A828C` (`slate-500`) | Etiquetas `MONO` en mayúsculas, captions |

### 2.3. Paleta Categórica para Gráficos Analíticos (`README.md`)
Orden perceptual obligatorio para series de datos:
1. `var(--metrik-teal-500)` (`#009F97`) — Serie principal / ejecutado
2. `var(--metrik-blue-500)` (`#266CAE`) — Segunda serie / proyección / datos comparados
3. `var(--metrik-coral-500)` (`#FF485B`) — Alerta / brecha / énfasis
4. `var(--metrik-amber-500)` (`#E7A300`) — Pendiente / compromiso en trámite
5. `var(--metrik-slate-400)` (`#A4ABB4`) — Línea base / histórico de referencia

---

## 3. Tipografía y Cifras Tabulares (`#tipografia`)

Cargadas desde Google Fonts en `src/app/layout.tsx`:
- **Display / Títulos y cifras hero (`font-display`):** `'Bricolage Grotesque', sans-serif`
- **Cuerpo e interfaz (`font-sans`):** `'Hanken Grotesk', sans-serif`
- **Etiquetas técnicas, códigos, OC, ISSN, DOI y encabezados de sección (`font-mono`):** `'JetBrains Mono', monospace`

**Escala tipográfica oficial:**
- **Display:** `font-display text-3xl sm:text-4xl font-bold tracking-tight text-fg` (30–36px)
- **Título de sección:** `font-display text-xl sm:text-2xl font-semibold text-fg` (20–24px)
- **Título de tarjeta (`CardTitle`):** `font-display text-base font-semibold text-fg` (16px)
- **Cuerpo:** `font-sans text-sm sm:text-base text-fg` (14–16px)
- **Secundario / Ayuda:** `text-sm text-fg-muted` (14px)
- **Micro-etiqueta de categoría / KPI (`Mono / 12`):** `font-mono text-[11px] uppercase tracking-widest text-fg-subtle`
- **Regla obligatoria para números:** Todo KPI monetario (`COP`, `USD`), conteo, porcentaje o celda numérica de tabla DEBE llevar `tabular-nums` (`.metrik-tabular`).

---

## 4. Radios, Sombras, Movimiento y Z-Index (`tokens.css`)

- **Border Radius:**
  - `rounded-sm` → `4px` (`--metrik-radius-sm`)
  - `rounded-md` → `8px` (`--metrik-radius-md`) — botones, inputs, badges cuadrados
  - `rounded-lg` → `12px` (`--metrik-radius-lg`) — contenedores internos, tablas
  - `rounded-xl` → `16px` (`--metrik-radius-xl`) — `Card` estándar
  - `rounded-full` → `9999px` — `Badge` tipo pastilla
- **Sombras (sutiles, sin elevaciones exageradas):**
  - `shadow-xs` → `0 1px 2px rgba(20,28,40,.06)` (estándar en `Card` e inputs)
  - `shadow-sm` → `0 2px 6px rgba(20,28,40,.08), 0 1px 2px rgba(20,28,40,.04)`
  - `shadow-md` → `0 6px 16px rgba(20,28,40,.10), 0 2px 4px rgba(20,28,40,.06)` (dropdowns/popovers)
  - `shadow-lg` → `0 16px 40px rgba(20,28,40,.18), 0 6px 12px rgba(20,28,40,.08)` (modales/sheets)
- **Transiciones:** `duration-fast` (`120ms`), `duration-base` (`200ms`), `duration-slow` (`320ms`), curva `ease-metrik` (`cubic-bezier(.2,.7,.2,1)`).
- **Z-Index:** `z-sticky` (`10`), `z-dropdown` (`100`), `z-overlay` (`1000`), `z-modal` (`1100`), `z-toast` (`1500`).

---

## 5. Inventario Verificado de Componentes y Props Principales

| Componente | Import | Props / Variantes verificadas en `.d.ts` |
|---|---|---|
| `Button` | `@juanarenas31/metrik-ui` | `variant`: `"primary" \| "secondary" \| "outline" \| "ghost" \| "danger" \| "link"`; `size`: `"sm" \| "md" \| "lg" \| "icon"`; `loading?: boolean`; `leftIcon?: ReactNode`; `rightIcon?: ReactNode`; `fullWidth?: boolean`; `asChild?: boolean` |
| `Badge` | `@juanarenas31/metrik-ui` | `tone`: `"neutral" \| "primary" \| "accent" \| "info" \| "success" \| "warning" \| "danger" \| "solid"`; `size`: `"sm" \| "md" \| "lg"`; `dot?: boolean` |
| `Card` | `@juanarenas31/metrik-ui` | Compound: `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` |
| `Alert` | `@juanarenas31/metrik-ui` | `tone`: `"info" \| "success" \| "warning" \| "danger"`; `icon?: ReactNode \| false` + `AlertTitle`, `AlertDescription` |
| `Tabs` | `@juanarenas31/metrik-ui` | `Tabs`, `TabsList` (`variant?: "underline" \| "pill"`), `TabsTrigger`, `TabsContent` |
| `Table` | `@juanarenas31/metrik-ui/table` | `Table` (`stackable?: boolean`, `containerClassName?: string`), `TableHeader`, `TableBody`, `TableFooter`, `TableRow`, `TableHead`, `TableCell` (`label?: string` requerido cuando `stackable={true}`) |
| `DataTable` | `@juanarenas31/metrik-ui/table` | `columns: ColumnDef[]`, `data`, `filterColumn`, `filterPlaceholder`, `pageSize`, `hideToolbar`, `stackOnMobile` (default `true`) |
| `Dialog` / `AlertDialog` | `@juanarenas31/metrik-ui` | `Dialog`, `DialogTrigger`, `DialogContent`, `DialogHeader`, `DialogTitle`, `DialogDescription`, `DialogFooter`, `DialogClose` |
| `Sheet` | `@juanarenas31/metrik-ui` | Drawer lateral: `Sheet`, `SheetTrigger`, `SheetContent` (`side`: `"right" \| "left" \| "top" \| "bottom"`), `SheetHeader`, `SheetTitle`, `SheetDescription`, `SheetFooter` |
| `Input` / `Textarea` / `Label` | `@juanarenas31/metrik-ui/forms` | `Input` (`size`: `"sm" \| "md" \| "lg"`, `state`: `"default" \| "success" \| "error"`), `Textarea` (`invalid?: boolean`), `Label` (`required?: boolean`) |
| `Select` | `@juanarenas31/metrik-ui/forms` | Radix Select: `Select`, `SelectTrigger`, `SelectValue`, `SelectContent`, `SelectItem`, `SelectGroup`, `SelectLabel` |
| `FloatingInput` / `FloatingSelect` / `FloatingTextarea` / `FloatingDatePicker` | `@juanarenas31/metrik-ui/calendar` | Campos con label flotante integrado (`label: string`) |
| `ChipSelector` | `@juanarenas31/metrik-ui/forms` | `options: { value, label }[]`, `value: string[]`, `onValueChange`, `allowEmpty?: boolean` |
| `AdvancedFilter` | `@juanarenas31/metrik-ui` | Filtro declarativo universal: `fields: FilterField[]`, `values`, `onChange`, `onApply`, `onReset`, `collapsible` |
| `EmptyState` | `@juanarenas31/metrik-ui` | `icon?: ReactNode`, `title: string`, `description?: string`, `action?: ReactNode` |
| `Skeleton` / `Spinner` / `Progress` | `@juanarenas31/metrik-ui` | `Skeleton` (`circle?: boolean`), `Spinner` (`size`: `"sm" \| "md" \| "lg" \| "xl"`), `Progress` (`value`, `tone`) |
| `Container` / `Grid` / `Stack` / `Separator` / `ScrollArea` | `@juanarenas31/metrik-ui/layout` | Primitivas tipadas de disposición flex/grid sin CSS ad-hoc |
| `Tooltip` / `Popover` / `HoverCard` / `DropdownMenu` | `@juanarenas31/metrik-ui` | Primitivas accesibles sobre Radix |
| `Toaster` / `toast` | `@juanarenas31/metrik-ui` | Notificaciones toast vía `sonner` estilizadas con tokens Metri-K |

---

## 6. Prohibiciones, Tablas, Mobile-First y Rendimiento React (`Post-Piloto`)

### 6.1. Prohibiciones Estrictas
1. **Cero `style={{ ... }}` en JSX:** prohibido usar estilos inline para colores, bordes, radios, tipografías, sombras o anchos dinámicos (para barras proporcionales usar `<Progress />`, `<MetrikSegmentedBar />` o `<MetrikCrossFilterCard />` basados en SVG `<rect>` con clases `fill-*`).
2. **Cero emojis decorativos:** usar exclusivamente iconos vectoriales de `lucide-react` (`size-4` / `size-3.5`) con `aria-hidden="true"`.
3. **Cero saltos en hover:** eliminar `transform: translateY(-2px)`; usar transición sutil de borde/fondo (`hover:bg-surface-muted/60`).
4. **Logos intocables:** prohibido alterar cualquier activo o bloque de `docs/LOGO-MANIFEST.md`.

### 6.2. Estándar Obligatorio de Tablas (`DataTable-First` + `Sheet-for-Detail`)
1. **Matriz de decisión obligatoria:**
   - Todo listado operativo (`> 5` filas, búsqueda, ordenamiento o paginación) **DEBE** usar `<MetrikDataTable />` importado desde `@/components/ui/metrik-data-table` (`stackOnMobile={true}` activo por defecto, `<EmptyState />` integrado y búsqueda diferida `useDeferredValue`).
   - Prohibido construir buscadores paralelos o paginación manual con `<Table>` básico. `<Table>` básico solo se permite en micro-tablas estáticas (`≤ 5` filas fijas) o dentro de un `<Sheet>` / `<Dialog>`.
2. **Prohibido usar sub-filas `colSpan` desplegables:** todo desglose maestro-detalle de una fila se abre en `<MetrikResponsiveSheet />` (que actúa automáticamente como *Bottom Sheet* `88dvh` en celular `< 640px` y como *Side Drawer* derecho en escritorio `≥ 640px`).
3. **Contrato obligatorio de `ColumnDef`:**
   - `id`: sustantivo corto y legible en español (`'cuenta'`, `'proveedor'`, `'monto_cop'`), ya que `metrik-ui` lo muestra en el menú **Columnas**.
   - `header`: **siempre `string` plano** en español (`'Monto (COP)'`). **Prohibido pasar JSX en `header`**, porque `metrik-ui` inyecta `header` en `td[data-label]` para las tarjetas móviles.
   - `accessorFn`: devolver `number` puro en columnas monetarias/porcentuales para ordenamiento matemático real.
   - Celdas con controles interactivos (`Select` + `Button`) deben envolverse con `data-stack-full="true"` o contenedor `w-full flex flex-wrap gap-2`.

### 6.3. Estándar Mobile-First (`360px–440px`) y Modern Web Guidance
1. **Contenedores sin desborde horizontal:** todo contenedor flex/grid lleva `min-w-0`. Prohibido usar `min-w-[...]` sin prefijo `sm:` o `md:`. Prohibido usar `whitespace-nowrap` en celdas de tabla sin prefijo `sm:whitespace-nowrap`.
2. **Navegación de pestañas y chips en una sola fila:** usar siempre `<MetrikScrollableTabsList />` y `<MetrikChipFilterBar />` (swipe táctil con `snap-x` en móvil, cero filas envueltas confusas).
3. **Safe-Area, `100dvh` y anti-zoom iOS:** `MetrikPageShell` aplica `min-h-[100dvh]` y margen inferior seguro (`safe-area-inset-bottom` + espacio para botón flotante). En pantallas táctiles (`pointer: coarse` `< 640px`), los inputs mantienen `16px` para impedir el auto-zoom intrusivo de iOS Safari.
4. **Gráficos Recharts en móvil:** usar contenedor `h-60 sm:h-72 w-full min-w-0`; en barras horizontales, `YAxis width` máximo `112` con etiquetas truncadas legibles.

### 6.4. Reglas de Rendimiento (`Vercel React Best Practices`)
1. **`bundle-barrel-imports` (`CRITICAL`):** importar `<MetrikDataTable />` desde `@/components/ui/metrik-data-table` (que consume `@juanarenas31/metrik-ui/table`), nunca re-exportar `DataTable` ni `Calendar` en barriles globales.
2. **`bundle-conditional` + `bundle-dynamic-imports` (`CRITICAL`):**
   - **Prohibido** hacer `import * as XLSX from 'xlsx'` (o `jspdf`, `docx`, `jszip`) en el tope de páginas o componentes. Siempre cargarlos bajo demanda dentro del handler: `const XLSX = await import('xlsx')`.
   - Sub-pestañas pesadas y formularios modales secundarios se cargan con `next/dynamic`.
3. **`rerender-derived-state-no-effect` (`MEDIUM`):** prohibido llamar `setState` síncronamente dentro de `useEffect` para derivar estado o reiniciar páginas (usar cálculo en render o `resetKey`).
4. **`js-combine-iterations` + `rendering-conditional-render` (`MEDIUM`):** calcular múltiples KPIs y distribuciones en una sola pasada `for...of` + `Map`, y usar ternarios explícitos (`count > 0 ? <Badge>...</Badge> : null`) en lugar de `{count && ...}`.
5. **Lo que NO existe aún en `@juanarenas31/metrik-ui` (`v0.12.0`):** `Sidebar` / `AppShell` y tarjetas analíticas de *cross-filtering* se proveen mediante `src/components/ui/metrik-patterns.tsx` (`MetrikKpiStrip`, `MetrikSegmentedBar`, `MetrikCrossFilterCard`, `MetrikActiveFilterBar`, `MetrikResponsiveSheet`).
