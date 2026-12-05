# Auditoría Integral de Bugs Funcionales, Accesibilidad y Sobrecarga UI/UX (`Fase 3`)

> **Rama activa:** `feat/metrik-ui-migration` · **Modo:** Solo lectura (ningún arreglo de UI aplicado aún; pendiente aprobación en **`[GATE 1]`**)
> **Normativa contrastada:** `docs/METRIK-UI-RULES.md` (`@juanarenas31/metrik-ui@0.12.0`), `.agents/skills/anti-ai-design/SKILL.md` y `docs/LOGO-MANIFEST.md`.

---

## 1. Resumen Ejecutivo por Zona y Severidad

Se auditaron **28 pantallas y componentes troncales** divididos en 4 zonas paralelas con subagentes `explore`:

| Zona | Módulos auditados | Crítica | Alta | Media | Baja | Total |
|---|---|---:|---:|---:|---:|---:|
| **Zona 1 (Piloto Finanzas & Presupuesto)** | `finances`, `FinanceReconciliationTab`, `apc`, `traducciones`, `aprobaciones` | 4 | 21 | 10 | 0 | **35** |
| **Zona 2 (Shell Global, Login & 360°)** | `AppShell`, `Sidebar`, `NotificationBellBar`, `GlobalCommandPalette`, `login`, `page`, `mi-panel`, `docentes`, `team` | 1 | 17 | 7 | 1 | **26** |
| **Zona 3 (Editorial, Scopus & Certificados)** | `scopus`, `journals`, `books`, `articulos`, `certificates`, `similitud` | 2 | 22 | 16 | 1 | **41** |
| **Zona 4 (Servicios, Formación & Config)** | `solicitar`, `mentorias`, `jornadas`, `editors-school`, `planner`, `reports`, `settings`, `settings/users` | 2 | 19 | 12 | 0 | **33** |
| **TOTAL GLOBAL** | **28 archivos troncales UI** | **9** | **79** | **45** | **2** | **135** |

### Patrones transversales principales detectados
1. **Estética recargada ("anti-IA") repetida en casi todas las vistas:** Banners hero con `linear-gradient(135deg, #04391B, #09843B, #0E7490)`, `backdrop-filter: blur(...)`, marcas de agua gigantes (`265px`), hileras de 5 a 15 tarjetas KPI con `borderLeft` de 6 colores distintos, decenas de emojis (`📊`, `💰`, `⚡`, `🔬`, `✅`) como iconografía y estilos inline `style={{ ... }}` con HEX quemados.
2. **Ausencia de `tabular-nums` en cifras financieras y bibliométricas:** Montos `COP`/`USD`, tasas `TRM`, porcentajes y conteos no usan `font-variant-numeric: tabular-nums` ni alineación numérica consistente a la derecha.
3. **Estados vacíos, de carga y de error incompletos o engañosos:** Varios módulos silencian fallos de red (`.catch(() => {})`) mostrando falsamente estados de éxito vacío (`aprobaciones`, `certificates`, `docentes`) o pantallas en blanco (`jornadas`), y carecen de `<Skeleton />` y `<EmptyState />`.
4. **Deuda de accesibilidad y responsive móvil:** `.sidebar` inaccesible en `<768px` (sin botón hamburguesa), grillas fijas `minmax(400px..460px, 1fr)` que desbordan en móvil, modales hechos con `<div>` fijos sin `<Dialog>` (sin focus trap ni cierre con `Escape`), uso puntual de `prompt()`/`confirm()`/`alert()` nativos y controles sin `<Label htmlFor>` o `aria-label`.

---

## 2. Foco Especial: Hallazgos de la Pantalla Piloto (`/finances` + `FinanceReconciliationTab`)

Estos **18 hallazgos (`Z1-01` a `Z1-18`)** corresponden directamente a la pantalla piloto elegida (`src/app/finances/page.tsx` y `src/components/FinanceReconciliationTab.tsx`) y se propone resolverlos íntegramente en la **Onda 2 (Piloto)**:

| ID | Categoría | Severidad | Ubicación (`ruta:línea`) | Evidencia concreta | Propuesta de arreglo (1 línea) |
|---|---|---|---|---|---|
| **Z1-01** | Funcional | **Crítica** | `src/app/finances/page.tsx:191-220` | `loadData()` silencia fallos con `.catch(() => null)`, ignora `!dwRes.ok` y no revisa `pRes.error`/`sRes.error` de Supabase. | Capturar errores en estado `error` y renderizar `<Alert tone="danger">` con botón `Reintentar`. |
| **Z1-13** | Funcional | **Crítica** | `src/components/FinanceReconciliationTab.tsx:37-51, 57-120` | `loadReconciliation`, `handleRefreshOfficialTrm`, `handleLinkPo` y `handleUnlinkPo` carecen de `catch` y de validación `!res.ok`. | Validar `res.ok` en `try/catch` y mostrar `<Alert tone="danger">` / `toast.error` con opción de reintento. |
| **Z1-02** | Funcional | **Alta** | `src/app/finances/page.tsx:524-683` | `handleImportDatawaveExcel` carece de `catch` ante Excel corrupto y `Number(r[15] \|\| 0)` genera `NaN` si una celda numérica trae símbolos/texto. | Envolver en `try/catch` y sanitizar montos a número finito con fallback seguro `0`. |
| **Z1-03** | Funcional | **Alta** | `src/app/finances/page.tsx:732-740` | `handleDelete()` borra en Supabase sin validar `{ error }` ni usar `try/catch/finally` (`deleting` puede quedar bloqueado en `true`). | Envolver en `try/catch/finally`, validar `{ error }` y notificar con `toast`. |
| **Z1-04** | Bug UI | **Alta** | `src/app/finances/page.tsx:164, 1184-1886` | Durante la carga inicial (`loading`), la vista muestra KPIs en `$0` y tablas vacías sin `<Skeleton />`. | Mostrar `<Skeleton />` estructurado mientras `loading && budgetAccounts.length === 0`. |
| **Z1-05** | Bug UI | **Alta** | `src/app/finances/page.tsx:1007-1178, 1184-1395` | En tab `presupuesto`, cambiar el filtro de año (ej. `2025`) muta la franja de KPIs a Órdenes de Compra mientras la tabla inferior sigue mostrando Presupuesto 2026. | Alinear el selector de año al contexto activo (mostrando aviso claro en Presupuesto 2026 o acotando el filtro histórico a Órdenes/Conciliación). |
| **Z1-09** | Bug UI | **Alta** | `src/app/finances/page.tsx:1217, 1403` | Grillas de gráficos usan `minmax(400px, 1fr)` / `minmax(380px, 1fr)`, causando overflow horizontal en pantallas móviles (`<400px`). | Usar `<Grid>` / `grid-cols-1 lg:grid-cols-2` con `min-w-0`. |
| **Z1-10** | Accesibilidad | **Alta** | `src/app/finances/page.tsx:1298, 1479-1496, 1685, 1757-1771, 1856-1870` | Buscadores/selects sin `<Label>`/`aria-label`, botones icono editar/eliminar sin `aria-label`, y `<tr onClick>` de rubros contables no operable por teclado. | Usar `<Input>`/`<Select>` con `aria-label`/`Label`, `<Button size="icon" aria-label="...">` y botón accesible para expandir rubro. |
| **Z1-11** | Estilos | **Alta** | `src/app/finances/page.tsx:745-854, 1018-1875` | Hero con `linear-gradient`, `blur`, watermark `265px` y mezcla masiva de `style={{ ... }}` y HEX quemados. | Migrar 100% a cabecera ejecutiva limpia y componentes `@juanarenas31/metrik-ui` (`Card`, `Tabs`, `Table`, `Badge`, `Button`). |
| **Z1-12** | Sobrecarga UX | **Alta** | `src/app/finances/page.tsx:658, 1018-1177, 1189-1810` | 6 tarjetas KPI iguales con bordes de 6 colores distintos, cifras sin `tabular-nums`, 3 acciones compitiendo y decenas de emojis en pestañas/títulos/badges. | Compactar en tira analítica Metri-K con `divide-x`/`divide-y` + `tabular-nums`, 1 solo CTA `primary` e iconos `lucide-react`. |
| **Z1-17** | Accesibilidad | **Alta** | `src/components/FinanceReconciliationTab.tsx:284, 296-375, 403-415, 494, 512, 596` | Tarjetas selectoras implementadas como `<div onClick>`, botones icono (`Link2`, `Unlink`, `✕`) e inputs/selects sin `aria-label`, ancho fijo `280px`. | Usar `<Tabs>` / `<button>` accesibles, `aria-label` explícitos y ancho responsive `w-full sm:w-72`. |
| **Z1-18** | Estilos | **Alta** | `src/components/FinanceReconciliationTab.tsx:195-266, 295-375, 458-647` | Franja TRM con `linear-gradient`, estilos inline HEX, emojis y montos COP/TRM alineados a la izquierda sin `tabular-nums`. | Migrar a `<Card>`, `<Alert>`, `<Badge>`, `<Table>` Metri-K con `text-right tabular-nums` en todas las cifras. |
| **Z1-06** | Funcional | **Media** | `src/app/finances/page.tsx:395-398` | `poAnalytics.yearlyHistory` aplica `cerradas`/`transito` pero omite `atipicos` y `duplicadas` cuando `poStateFilter` está activo. | Incluir también `atipicos` y `duplicadas` en el filtrado de `yearlyHistory`. |
| **Z1-07** | Funcional | **Media** | `src/app/finances/page.tsx:980, 1220, 1246, 1274` | Textos quemados (`"200 OC"`, `"$1.835,6 M acumulados"`, `"Enero – Noviembre"`) no se actualizan al importar nuevos cortes DataWave. | Calcular conteo, acumulado y rango de meses dinámicamente desde los datos cargados. |
| **Z1-08** | Bug UI | **Media** | `src/app/finances/page.tsx:1291-1390, 1521-1635, 1721-1777` | Tablas de Presupuesto, Órdenes y Proveedores carecen de estado vacío cuando la búsqueda devuelve 0 resultados. | Renderizar `<EmptyState>` con acción `Limpiar filtros`. |
| **Z1-14** | Funcional | **Media** | `src/components/FinanceReconciliationTab.tsx:44-46` | `loadReconciliation()` sobrescribe `subView` a `'conciliadas'` en cada recarga cuando `ocSinExpediente === 0`. | Fijar la vista inicial únicamente en la primera carga, respetando la pestaña activa del usuario. |
| **Z1-15** | Bug UI | **Media** | `src/components/FinanceReconciliationTab.tsx:441, 546-653` | Tablas truncan con `.slice(0, 60)` / `.slice(0, 80)` sin paginación ni aviso, y faltan `<EmptyState>` en 3 sub-vistas. | Añadir paginación limpia y `<EmptyState>` consistente en las 4 sub-vistas. |
| **Z1-16** | Funcional | **Media** | `src/components/FinanceReconciliationTab.tsx:444, 568` | `key={r.poNumber}` puede colisionar cuando una misma OC tiene múltiples líneas/ítems. | Usar clave compuesta única (`${r.poNumber}-${r.lineIndex ?? idx}`). |

---

## 3. Tabla Maestra Completa de Hallazgos Restantes (Ordenados por Severidad: Crítica → Alta → Media → Baja)

### 3.1. Severidad Crítica (Resto del Repositorio)

| ID | Categoría | Severidad | Ubicación | Evidencia concreta | Propuesta de arreglo (1 línea) |
|---|---|---|---|---|---|
| **Z2-01** | Bug UI | Crítica | `src/components/AppShell.tsx:167-171` (`globals.css:1070-1085`) | En `≤768px` `.sidebar` se oculta con `translateX(-100%)` esperando `.sidebar.open`, pero no existe botón hamburguesa ni estado para abrirla en móvil. | Añadir disparador móvil con `<Sheet side="left">` o estado `mobileOpen` en `AppShell`. |
| **Z3-14** | Funcional | Crítica | `src/app/books/page.tsx:111-125` | `handleDelete` ejecuta 4 borrados secuenciales en cliente sin `try/finally` ni validar `{ error }`, pudiendo dejar datos huérfanos y `deleting` bloqueado. | Ejecutar borrado validando `{ error }` dentro de `try/finally` (o vía endpoint server-side) con feedback `<Alert>`. |
| **Z3-20** | Funcional | Crítica | `src/app/articulos/page.tsx:1057, 1089` | Usa `prompt()` nativo para rechazar cotizaciones/APC; si el usuario pulsa Cancelar (`null`), el fallback `'No aprobada'` ejecuta igualmente el rechazo. | Reemplazar `prompt()` por `<Dialog>` controlado con motivo obligatorio que aborte al cancelar. |
| **Z1-25** | Sobrecarga UX | Crítica | `src/app/apc/page.tsx:1018-1095, 1661-1872, 2275-2285` | Sobrecarga extrema de 15 tarjetas métricas simultáneas con degradados, glassmorphism, `minmax(460px, 1fr)` y decenas de emojis sin `tabular-nums`. | Consolidar en máx. 4 KPIs primarios con `tabular-nums`, `<Tabs>` limpios y grillas responsive. |
| **Z1-30** | Funcional | Crítica | `src/app/aprobaciones/page.tsx:189-214, 878-887` | `loadInbox()` silencia errores de red/HTTP y muestra falsamente `"¡Bandeja al día! No hay trámites pendientes"`. | Diferenciar estado `error` (`<Alert tone="danger">` + Reintentar) de bandeja vacía real. |
| **Z4-11** | Funcional | Crítica | `src/app/jornadas/page.tsx:34, 104-115, 456` | `if (!currentEdition \|\| !analytics) return null` deja la pantalla totalmente en blanco durante la carga o si falla `/api/jornadas`. | Añadir `<Skeleton />` en carga y `<Alert tone="danger">` con reintento ante error. |
| **Z4-28** | Funcional | Crítica | `src/app/settings/page.tsx:22-24, 71-112, 223` | No bloquea acceso visual a roles no-admin en `/settings` y carece de skeleton mientras hidrata `profile`. | Proteger vista para rol `admin` y mostrar `<Skeleton />` mientras hidrata sesión. |

### 3.2. Severidad Alta (Resto del Repositorio)

| ID | Categoría | Severidad | Ubicación | Evidencia concreta | Propuesta de arreglo (1 línea) |
|---|---|---|---|---|---|
| Z1-19 | Bug UI | Alta | `src/app/apc/page.tsx:2918` | Fórmula de paginación muestra `"Mostrando 15 - 30"` en pág. 2 en lugar de `"16 - 30"`. | Calcular límite inferior como `1 + (currentPage - 1) * PAGE_SIZE`. |
| Z1-20 | Funcional | Alta | `src/app/apc/page.tsx:275, 301-347` | `loading` no se renderiza en UI y los 4 fetches silencian errores con `.catch(() => null)`. | Mostrar `<Skeleton />` en carga y `<Alert tone="danger">` si falla la red. |
| Z1-21 | Funcional | Alta | `src/app/apc/page.tsx:3439-3525, 3565-3572` | Formulario de pago lee el DOM con `document.getElementById`, permite doble envío y no verifica `!res.ok`. | Usar estado React controlado, `loading={submitting}` y validación de `res.ok`. |
| Z1-24 | Accesibilidad | Alta | `src/app/apc/page.tsx:1361-1381, 2603-2681, 3052-3662` | 4 modales sin `<Dialog>`, sin `Escape` ni `aria-label`, y filtros sin `Label`. | Migrar modales a `<Dialog>` de Metri-K y añadir `Label`/`aria-label`. |
| Z1-26 | Funcional | Alta | `src/app/traducciones/page.tsx:136-180, 600-696` | Si falla el `POST` al guardar orden/depósito, agrega igualmente el ítem en memoria local perdiéndose al recargar. | No mutar estado confirmado ni cerrar modal cuando falle el `POST`; mostrar `<Alert tone="danger">`. |
| Z1-28 | Accesibilidad | Alta | `src/app/traducciones/page.tsx:747-751, 1013-1083, 1254-1455` | 3 modales sin `Escape`/`aria-modal` y controles de filtro/icono sin `aria-label`. | Migrar a `<Dialog>` y añadir `aria-label` / soporte de teclado. |
| Z1-29 | Estilos | Alta | `src/app/traducciones/page.tsx:776-793, 1477-1655` | Bloque `<style>{STYLES}</style>` de 180 líneas con HEX, gradientes, `translateY(-2px)` y sin `tabular-nums`. | Eliminar CSS embebido y migrar a componentes y tokens `--metrik-*` con `tabular-nums`. |
| Z1-31 | Funcional | Alta | `src/app/aprobaciones/page.tsx:1053-1069` | Botón `"Observar"` devuelve trámite en 1 clic sin confirmación ni observación obligatoria. | Exigir motivo en `<Dialog>` antes de devolver un trámite. |
| Z1-32 | Bug UI | Alta | `src/app/aprobaciones/page.tsx:892, 1459` | Split view con `minmax(380px, 1.05fr) minmax(380px, 1fr)` rompe móvil/tablet (`<776px`). | Cambiar a `grid-cols-1 lg:grid-cols-2` responsive. |
| Z1-34 | Accesibilidad | Alta | `src/app/aprobaciones/page.tsx:623, 724-805, 910, 1475` | Botones solo-icono e inputs sin `aria-label` y tarjetas `<div onClick>` sin teclado. | Añadir `aria-label` y soporte de teclado / `<button>`. |
| Z2-02 | Funcional | Alta | `src/components/AppShell.tsx:124-137` | `window.location.replace` ejecutado durante el render (`return null`). | Mover redirección a `useEffect` con `router.replace()`. |
| Z2-03 | Funcional | Alta | `src/app/mi-panel/page.tsx:160-170, 776-780` | Si falla el API sin caché previa, queda en `"Cargando perfil..."` infinitamente. | Capturar `error` y mostrar `<Alert tone="danger">` con reintento. |
| Z2-04 | Funcional | Alta | `src/app/team/page.tsx:102-120, 218` | `if (loading \|\| !data)` deja spinner infinito si falla la red sin caché. | Separar estado `error` y mostrar `<Alert tone="danger">` con reintento. |
| Z2-05 | Funcional | Alta | `src/app/docentes/page.tsx:231-245, 828-833` | Sin estado `loading` ni `error`: muestra `$0` y estado vacío falso mientras carga o si falla. | Añadir `<Skeleton />` inicial y `<Alert tone="danger">` en error. |
| Z2-06 | Funcional | Alta | `src/app/page.tsx:45-60, 73-81` | Fetch de command-center sin `.catch()` ni botón de reintento. | Capturar errores y habilitar reintento en `<Alert tone="danger">`. |
| Z2-07 | Funcional | Alta | `src/components/GlobalCommandPalette.tsx:85-101` | Búsqueda sin `AbortController` (race condition al teclear) ni manejo de error. | Incorporar `AbortController` y manejo de error limpio. |
| Z2-12 | Bug UI | Alta | `Sidebar.tsx:415,477`, `NotificationBellBar.tsx:225,375`, `docentes/page.tsx:1226` | Colisión de `z-index` entre Sidebar (`100`), BellBar (`45`), modales (`200`/`1000`) y `.ai-chat-fab` (`1000`). | Unificar en tokens `z-sticky` (`10`), `z-dropdown` (`100`), `z-overlay` (`1000`), `z-modal` (`1100`). |
| Z2-13 | Bug UI | Alta | `page.tsx:437`, `mi-panel/page.tsx:2063`, `docentes/page.tsx:1096`, `team/page.tsx:569` | Grids `minmax(420px..460px, 1fr)` desbordan horizontalmente en móviles. | Migrar a `<Grid>` / `grid-cols-1 lg:grid-cols-2` con `min-w-0`. |
| Z2-17 | Accesibilidad | Alta | `Sidebar.tsx:358`, `NotificationBellBar.tsx:498`, `docentes:844`, `team:699` | `<div onClick>` y `<tr onClick>` sin foco ni soporte `Enter`/`Space`. | Usar `<button>`/`<Link>` o roles y manejadores de teclado accesibles. |
| Z2-18 | Accesibilidad | Alta | `login/page.tsx:206,230`, `Sidebar:498`, `mi-panel:747`, `docentes:718`, `team:647` | Múltiples `<input>` y `<select>` sin `<Label htmlFor>` ni `aria-label`. | Asociar `<Label htmlFor>` o `aria-label` en todos los campos. |
| Z2-19 | Accesibilidad | Alta | `login:249`, `Sidebar:481`, `NotificationBellBar:417`, `GlobalCommandPalette:148` | Botones de solo icono (`Eye`, `X`, chevrons) sin `aria-label`. | Añadir `aria-label` descriptivo a todo botón `size="icon"`. |
| Z2-21 | Sobrecarga UX | Alta | `page.tsx:92`, `mi-panel:409`, `docentes:453`, `team:238`, `login:85` | Banners hero con gradientes, `blur` y watermarks de `265px`. | Sustituir por cabeceras ejecutivas Metri-K (`bg-surface`, `border-border`). |
| Z2-22 | Sobrecarga UX | Alta | `GlobalCommandPalette`, `login`, `mi-panel`, `docentes`, `team` | Uso masivo de emojis como iconografía de interfaz. | Reemplazar por iconos `lucide-react` (`size-4`). |
| Z2-23 | Sobrecarga UX | Alta | `mi-panel:783-1796`, `page:289`, `docentes:661`, `team:472` | Apilamiento excesivo (>10 bloques en `mi-panel` sin `<Tabs>`), KPIs de 6 colores y filtro de año duplicado en `docentes`. | Organizar `mi-panel` en `<Tabs>`, compactar KPIs y eliminar filtros duplicados. |
| Z2-24 | Estilos | Alta | Todos los archivos de Zona 2 | Estilos inline `style={{ ... }}` masivos y colores HEX fuera de tokens. | Migrar progresivamente por ondas a componentes y tokens `@juanarenas31/metrik-ui`. |
| Z3-01 | Funcional | Alta | `src/app/scopus/page.tsx:82-100` | `loadCatalog` sin `catch` ni chequeo de `!res.ok`. | Mostrar `<Alert tone="danger">` con reintento ante error. |
| Z3-02 | Funcional | Alta | `src/app/scopus/page.tsx:106-128` | `handleSyncCurrentYear` envía `{ year: 2026 }` quemado y silencia errores en `openDetail`. | Usar `new Date().getFullYear()`, mostrar `toast.error` y `<Spinner />` en detalle. |
| Z3-04 | Accesibilidad | Alta | `src/app/scopus/page.tsx:1289-1385` | Modal de detalle sin `<Dialog>`, sin `Escape` y cierre `<X>` sin `aria-label`. | Migrar a `<Dialog>` de Metri-K. |
| Z3-07 | Estilos | Alta | `src/app/scopus/page.tsx:410-1385` | Estilos inline y HEX quemados en toda la vista. | Migrar a `<Card>`, `<Tabs>`, `<Table>`, `<Badge>`, `<Button>`. |
| Z3-08 | Sobrecarga UX | Alta | `src/app/scopus/page.tsx:410-491, 643-721` | Hero degradado con blur/watermark, 5 KPIs multicolor, emojis y sin `tabular-nums`. | Cabecera limpia Metri-K, tira KPI con `tabular-nums` e iconos `lucide-react`. |
| Z3-12 | Estilos | Alta | `src/app/journals/page.tsx:141-763` | Mezcla de CSS legacy con `style={{ ... }}` y HEX quemados. | Migrar a componentes y tokens `--metrik-*`. |
| Z3-13 | Sobrecarga UX | Alta | `src/app/journals/page.tsx:141-252, 385-452` | Hero degradado, 5 KPIs multicolor, gradientes en cards, emojis y sin `tabular-nums`. | Simplificar cabecera y tarjetas sobre `bg-surface` con `tabular-nums`. |
| Z3-16 | Bug UI | Alta | `src/app/books/page.tsx:888-997` | Tabla de 10 columnas sin contenedor `overflow-x-auto` ni modo `stackable`. | Migrar a `<Table stackable>` / `overflow-x-auto`. |
| Z3-18 | Estilos | Alta | `src/app/books/page.tsx:317-900` | `style={{ ... }}` inline, HEX quemados y loader/empty state artesanales. | Migrar a `@juanarenas31/metrik-ui` (`Skeleton`, `EmptyState`, `Card`, `Table`). |
| Z3-19 | Sobrecarga UX | Alta | `src/app/books/page.tsx:333-442, 596-659` | Hero degradado con watermark, 5 KPIs multicolor, emojis y sin `tabular-nums`. | Unificar cabecera y KPIs con `tabular-nums` e iconos `lucide-react`. |
| Z3-21 | Funcional | Alta | `src/app/articulos/page.tsx:429, 448, 2238, 2244, 2310` | Múltiples `alert()` nativos bloqueantes. | Sustituir por `toast.error()` / `<Alert tone="danger">`. |
| Z3-22 | Funcional | Alta | `src/app/articulos/page.tsx:135-148, 1490-1758, 2200-2316` | Fetches sin `catch`, campos obligatorios sin validar en drawer y lookups sin bloqueo anti-doble clic. | Añadir `try/catch`, validación previa y estado `busy` en botones de consulta. |
| Z3-23 | Accesibilidad | Alta | `src/app/articulos/page.tsx:1270-1312, 2402-2434` | Drawer y modal hechos con `div` fijos sin `<Sheet>`/`<Dialog>` ni tecla `Escape`. | Migrar drawer a `<Sheet>` y modal a `<Dialog>` de Metri-K. |
| Z3-26 | Estilos | Alta | `src/app/articulos/page.tsx:464-2434` | Estilos inline masivos, HEX quemados y toast fijo artesanal. | Migrar a tokens `--metrik-*` y `<Toaster />` oficial. |
| Z3-27 | Sobrecarga UX | Alta | `src/app/articulos/page.tsx:465-2315` | Gradientes en banners/botones, 5 KPIs multicolor, >15 emojis y cifras sin `tabular-nums`. | Eliminar gradientes/emojis y aplicar `tabular-nums` + `lucide-react`. |
| Z3-28 | Bug UI | Alta | `src/app/certificates/page.tsx:919-927` | Tab `firmas` muestra `"¡Excelente! No hay certificados pendientes..."` mientras aún está cargando (`loading`). | Mostrar `<Skeleton />` antes de evaluar lista vacía. |
| Z3-29 | Funcional | Alta | `src/app/certificates/page.tsx:110-184, 209-235, 283-305` | Consultas y mutaciones Supabase ignoran `{ error }` y modales permiten doble envío. | Validar `{ error }` y bloquear botones mientras se guarda. |
| Z3-31 | Accesibilidad | Alta | `src/app/certificates/page.tsx:1048, 1280, 1449-1487` | Modal en `div` fijo sin `<Dialog>`, y controles/botones icono sin `Label`/`aria-label`. | Migrar modal a `<Dialog>` y etiquetar todos los controles. |
| Z3-33 | Estilos | Alta | `src/app/certificates/page.tsx:443-1526` | Estilos inline y HEX quemados en toda la vista (respetando intactos `CertificateSignatureModal` y `certificateGenerator`). | Migrar interfaz administrativa a `@juanarenas31/metrik-ui`. |
| Z3-34 | Sobrecarga UX | Alta | `src/app/certificates/page.tsx:443-1294` | Hero degradado, múltiples CTAs primarios compitiendo, emojis y falta de `tabular-nums`. | Dejar 1 CTA primario, quitar gradientes/emojis y usar `tabular-nums`. |
| Z3-35 | Bug UI | Alta | `src/app/similitud/page.tsx:302-325, 1483-1958` | Pestañas Compilatio muestran KPIs en `0` durante la carga y `loadData` silencia errores. | Mostrar `<Skeleton />` en carga y `<Alert tone="danger">` en fallo. |
| Z3-36 | Funcional | Alta | `src/app/similitud/page.tsx:552-625, 2420, 2488, 2769` | `uploadAttachment` puede disparar promesas no capturadas en `onChange` y falta validar rango `0..100`. | Envolver subidas en `try/catch` con `toast.error` y validar `0..100`. |
| Z3-37 | Accesibilidad | Alta | `src/app/similitud/page.tsx:2256-2293, 2510-2534` | 2 modales sin `<Dialog>`, sin `Escape` y botones `<X>` sin `aria-label`. | Migrar ambos modales a `<Dialog>` de Metri-K. |
| Z3-40 | Estilos | Alta | `src/app/similitud/page.tsx:1154-2810` | Estilos inline, HEX quemados y toast manual en toda la vista. | Migrar a `<Card>`, `<Tabs>`, `<Table>`, `<Badge>`, `<Toaster />`. |
| Z3-41 | Sobrecarga UX | Alta | `src/app/similitud/page.tsx:1154-2559` | Hero degradado con blur/watermark, >15 emojis y porcentajes sin `tabular-nums`. | Cabecera limpia Metri-K, `lucide-react` y `tabular-nums`. |
| Z4-01 | Funcional | Alta | `src/app/solicitar/page.tsx:190-212` | `loadWorkspace` depende de `selectedArticleId`, re-consultando el API completo cada vez que el docente cambia de artículo. | Quitar `selectedArticleId` de las dependencias de `loadWorkspace`. |
| Z4-02 | Funcional | Alta | `src/app/solicitar/page.tsx:190-499` | Cargas, lookups DOI/revista y radicaciones carecen de `catch` y manejo de error visible. | Añadir `try/catch` y `<Alert tone="danger">`. |
| Z4-04 | Accesibilidad | Alta | `src/app/solicitar/page.tsx:778-1255` | Formularios extensos sin `htmlFor`/`id`, sin `<Skeleton />` ni `<EmptyState />`. | Migrar a `<FormField>`/`<Label>`/`<Input>`/`<Select>` de Metri-K. |
| Z4-06 | Funcional | Alta | `src/app/mentorias/page.tsx:237-249, 427-448` | `loadData` ignora errores Supabase y `handleSubmit` permite doble envío sin `submitting`. | Validar errores y añadir `loading={submitting}` en el botón guardar. |
| Z4-07 | Bug UI | Alta | `src/app/mentorias/page.tsx:72, 600, 872, 1502` | Grillas `1fr 1fr` fijas y modal de `620px` fijos rompen pantallas móviles. | Usar `<Grid>` responsive y `<Dialog>` adaptable. |
| Z4-08 | Accesibilidad | Alta | `src/app/mentorias/page.tsx:836, 1038, 1228-1589` | 2 modales sin `<Dialog>`, botones sin `aria-label` y filas `<tr onClick>` sin teclado. | Migrar a `<Dialog>` y añadir etiquetas y navegación por teclado. |
| Z4-12 | Funcional | Alta | `src/app/jornadas/page.tsx:117-134, 320-354` | `persistEditions` actualiza estado optimista sin capturar errores de guardado ni resetear input file. | Validar `res.ok` con `try/catch` y mostrar `<Alert tone="danger">`. |
| Z4-14 | Accesibilidad | Alta | `src/app/jornadas/page.tsx:1169, 1525-1716` | 3 modales en `div` sin `<Dialog>` (2 sin siquiera botón `X` ni Escape). | Migrar los 3 modales a `<Dialog>` de Metri-K. |
| Z4-17 | Funcional | Alta | `src/app/editors-school/page.tsx:111, 174-242, 512-628` | Muestra `0`s al cargar, silencia errores de red y permite doble envío en 3 modales. | Añadir `<Skeleton />`, manejo de error y `loading={savingCloud}`. |
| Z4-19 | Accesibilidad | Alta | `src/app/editors-school/page.tsx:715, 960, 1486, 1687` | Modales con `zIndex: 100` sin `<Dialog>`, y grillas `1fr 1fr 1fr` que rompen móvil. | Migrar a `<Dialog>` y grillas responsive (respetando intacto `brochure_cover.png`). |
| Z4-21 | Funcional | Alta | `src/app/planner/page.tsx:54, 87-98, 136-204` | No aplica `hasAccess('planner')`, ignora `{ error }` en Supabase y permite doble clic en comentarios. | Validar permiso, verificar `{ error }` y bloquear botón al enviar comentario. |
| Z4-22 | Bug UI | Alta | `src/app/planner/page.tsx:178` | Usa `confirm()` nativo para eliminar tareas. | Reemplazar por `<AlertDialog>` de `@juanarenas31/metrik-ui`. |
| Z4-23 | Bug UI | Alta | `src/app/planner/page.tsx:464, 469, 705` | Kanban fijo `repeat(4, 1fr)` + panel lateral `340px` sin wrap colapsa en pantallas medianas/móviles. | Usar `grid-cols-1 md:grid-cols-2 xl:grid-cols-4` y mover detalle a `<Sheet>`. |
| Z4-27 | Sobrecarga UX | Alta | `src/app/reports/page.tsx:147-455` | 13 botones primarios verdes compitiendo a la vez, hero degradado y emojis (respetando intacto `<BoletinEditorial2026 />`). | Usar `<Button variant="outline">` en tarjetas, `<Tabs>` de Metri-K e iconos `lucide-react`. |
| Z4-29 | Bug UI | Alta | `src/app/settings/page.tsx:29-40, 285-300` | `cronFeedback` pinta caja verde de éxito incluso cuando el cron devuelve error, y muestra backticks literales en textos. | Usar `<Alert tone={isError ? 'danger' : 'success'}>` y limpiar el texto visible. |
| Z4-31 | Funcional | Alta | `src/app/settings/users/page.tsx:88-111, 235-243, 587` | `editUser` sin nueva foto envía `avatar_url: null` (riesgo de borrar avatar existente) y no revoca `objectURL`. | Enviar `avatar_url` solo cuando cambie y revocar `URL.createObjectURL`. |
| Z4-32 | Accesibilidad | Alta | `src/app/settings/users/page.tsx:565-800` | Modales sin `<Dialog>`, contraseñas en `type="text"` plano y 13 radio-cards apiladas con emojis. | Migrar a `<Dialog>`, input `type="password"` con toggle accesible y `<Select>`. |

### 3.3. Severidad Media y Baja (Resumen Consolidado)

Los **45 hallazgos Medios** y **2 Bajos** restantes (`Z1-22`, `Z1-23`, `Z1-27`, `Z1-33`, `Z1-35`, `Z2-08`..`Z2-11`, `Z2-14`..`Z2-16`, `Z2-20`, `Z2-25`, `Z2-26`, `Z3-03`, `Z3-05`, `Z3-06`, `Z3-09`..`Z3-11`, `Z3-15`, `Z3-17`, `Z3-24`, `Z3-25`, `Z3-30`, `Z3-32`, `Z3-38`, `Z3-39`, `Z4-03`, `Z4-05`, `Z4-09`, `Z4-10`, `Z4-13`, `Z4-15`, `Z4-16`, `Z4-18`, `Z4-20`, `Z4-24`..`Z4-26`, `Z4-30`, `Z4-33`) corresponden a:
- Bloqueo de doble clic en exportaciones y curaduría (`mi-panel`), fechas malformadas en `traducciones`, instancia duplicada de `<ReadAndPublishAdvisor />` en `apc` (`L2950`), claves `key={idx}` en listas filtrables, paginación en tablas secundarias y sustitución sistemática de emojis/gradientes por componentes `@juanarenas31/metrik-ui` y `tabular-nums` en cada onda de migración.
