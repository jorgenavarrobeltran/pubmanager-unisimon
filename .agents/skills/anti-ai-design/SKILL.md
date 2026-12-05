---
name: anti-ai-design
description: Criterios estrictos de diseño analítico institucional y anti-UI genérica de IA, subordinados 100% a docs/METRIK-UI-RULES.md (@juanarenas31/metrik-ui). Activar siempre antes de diseñar, auditar o migrar pantallas UI.
---

# Diseño Analítico Institucional Anti-IA (Subordinado a Metri-K UI)

> **REGLA DE PRECEDENCIA ABSOLUTA:**
> **Primero mandan las reglas de `docs/METRIK-UI-RULES.md` (`@juanarenas31/metrik-ui`).** Si cualquier directriz de esta skill entrara en conflicto con un componente, token o convención oficial de `METRIK-UI-RULES.md`, **siempre gana `METRIK-UI-RULES.md`**.

---

## 1. Señales de "UI hecha por IA" ESTRICTAMENTE PROHIBIDAS

1. **Prohibido usar degradados decorativos arbitrarios:**
   - Nada de `linear-gradient(135deg, ...)` morados, arcoíris, cian-esmeralda o fondos multicolores en banners hero, tarjetas o botones.
   - En Metri-K la jerarquía se construye con superficies limpias (`bg-bg` `#FAFBFC`, `bg-surface` `#FFFFFF`, `bg-surface-muted` `#F1F3F5`), bordes de 1px (`border-border` `#E3E6EA`) y acentos puntuales (`primary` `#009F97`, `coral` `#FF485B`, `info` `#266CAE`).
2. **Prohibido usar emojis como iconografía de interfaz:**
   - Nada de `💰`, `📊`, `⚡`, `🔬`, `🏢`, `✅`, `⚠️` en títulos de sección, pestañas (`TabsTrigger`), cabeceras de tabla, KPIs o botones.
   - Sustituir siempre por iconos vectoriales limpios de `lucide-react` (`size-4` o `size-3.5`) con color semántico (`text-fg-muted`, `text-primary`, `text-info`, `text-danger`) o prescindir del icono cuando el texto basta.
3. **Prohibido el *inline-style soup* y colores mágicos:**
   - Cero `style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: '14px', ... }}`.
   - Usar exclusivamente componentes `<Card>`, `<Badge>`, `<Alert>`, `<Button>`, `<Tabs>`, `<Table>` y tokens de `@juanarenas31/metrik-ui`.
4. **Prohibido el ruido de tarjetas decorativas mudas, PERO fomentadas las tarjetas analíticas de *cross-filtering*:**
   - **Prohibido:** hileras de tarjetas meramente decorativas con bordes gruesos de 6 colores (`borderLeft: '5px solid ...'`), sombras pesadas o `transform: translateY(-2px)`.
   - **Exigido en módulos analíticos:** estructurar indicadores en capas sobrias e **interactivas (clic filtra en vivo)**:
     1. Tira principal `<MetrikKpiStrip />` (grilla compacta `2×2` en celular, divisores limpios de `1px`) + `<MetrikSegmentedBar />` cuando haya conciliación de bolsa/portafolio.
     2. Tarjetas de distribución y concentración `<MetrikCrossFilterCard />` (por facultad, vigencia, estado forense o top entidades) acompañadas de `<MetrikActiveFilterBar />` para limpiar filtros en 1 clic.
5. **Prohibidas tablas improvisadas y filas `colSpan` anidadas:**
   - Nada de tablas manuales con paginadores caseros ni sub-filas `colSpan` desplegables que rompen el móvil; usar siempre `<MetrikDataTable />` (`stackOnMobile`) y abrir detalles en `<MetrikResponsiveSheet />` (*Bottom Sheet* en celular / *Side Drawer* en PC).
6. **Prohibido el glassmorphism gratuito y exceso de animación:**
   - Nada de `backdrop-filter: blur(...)` decorativo en banners internos ni marcas de agua gigantes rotadas en el fondo de las cabeceras.
   - Solo transiciones funcionales de `metrik-ui` (`duration-fast` `120ms` / `duration-base` `200ms`).
7. **Prohibido inventar textos de relleno, eslóganes grandilocuentes o subtítulos redundantes:**
   - Cabeceras concisas y operativas: índice corto en `font-mono text-[11px] uppercase tracking-widest text-fg-subtle`, título en `font-display text-xl sm:text-2xl font-bold text-fg`, y una sola línea útil en `text-sm text-fg-muted` cuando aporta contexto real.
8. **Prohibido competir con múltiples botones primarios en la misma vista:**
   - Máximo **1 acción primaria (`<Button variant="primary">`)** por bloque/pantalla; las acciones secundarias usan `variant="outline"`, `variant="secondary"` o `variant="ghost"`.

---

## 2. Criterios Positivos de Excelencia Analítica (Metri-K)

1. **Tipografía con intención:**
   - `font-display` (`Bricolage Grotesque`) en títulos y cifras principales.
   - `font-sans` (`Hanken Grotesk`) en cuerpo, controles y celdas textuales.
   - `font-mono` (`JetBrains Mono`) en códigos (OC, NIT, DOI, ISSN, cédulas), etiquetas superiores de KPI y metadatos técnicos.
   - **`tabular-nums` obligatorio** en toda cifra financiera, conteo, porcentaje y columna numérica alineada a la derecha (`text-right tabular-nums`).
2. **Densidad de información ejecutiva sin sobrecarga:**
   - Priorizar lectura rápida: lo crítico arriba (resumen ejecutivo + filtros compactos), el desglose en pestañas limpias (`<Tabs>` con `<TabsList variant="underline">` o `"pill"`) y detalles extensos en `<Sheet>` o `<Collapsible>` en lugar de apilar 8 bloques gigantes en una sola página vertical interminable.
3. **Estados completos y honestos en cada vista:**
   - **Carga:** `<Skeleton />` o `<Spinner />` alineado a la estructura real (nunca texto suelto o parpadeo brusco).
   - **Vacío:** `<EmptyState icon={...} title="..." description="..." action={...} />`.
   - **Error / Advertencia:** `<Alert tone="danger" | "warning">` con mensaje claro y acción de reintento.
4. **Accesibilidad real (WCAG AA):**
   - Todo `<Input>` / `<Select>` vinculado a `<Label htmlFor="...">` (o `FloatingInput` / `FloatingSelect`).
   - Todo botón de solo icono (`size="icon"`) lleva `aria-label` explícito.
   - Foco visible intacto (`focus-visible:ring-2`) y tablas responsive (`stackable` con `label` en cada `TableCell` o contenedor horizontal limpio).
5. **Respeto absoluto a `docs/LOGO-MANIFEST.md`:**
   - Los logos y escudos institucionales jamás se alteran, recolorean ni reemplazan.
