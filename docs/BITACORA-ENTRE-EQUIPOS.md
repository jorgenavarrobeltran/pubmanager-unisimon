# Bitácora de Sincronización entre Equipos (Portátil Mac ↔ PC Oficina)

> **Propósito:** Mantener sincronizado el contexto técnico, funcional y de pendientes entre el agente de **Portátil Mac** (`/Users/joarnabe/Proyectos/pubmanager-unisimon`, 100 % local) y el agente del **PC de Oficina** (Windows sincronizado con OneDrive).
>
> **Protocolo obligatorio al cambiar de equipo:**
> 1. **Al iniciar en el PC de la Oficina (o en el Portátil):** esperar a que OneDrive esté en reposo (en Windows), revisar `git status`, ejecutar `git pull origin main` y leer la última entrada de este documento.
> 2. **Antes de cerrar sesión en cualquier equipo:** actualizar este archivo con lo realizado, decisiones tomadas y tareas pendientes, y hacer `git commit` + `git push origin main`.

---

## Sesión: 2026-12-05 / 2026-12-06 — Equipo: Portátil Mac (`joarnabe`)

### 1. Resumen Ejecutivo de lo Implementado

Se diseñaron, implementaron y verificaron (`tsc --noEmit` = `0`, `eslint` = `0` errores/advertencias) dos frentes estratégicos sobre la trazabilidad y el retorno financiero de los apoyos a publicación científica (**\$3.616,7 M COP** entre **Pagos APC \$2.852,3 M** y **Traducciones ENAGO \$764,4 M**):

#### A. Frente 1 — Amarre Continuo `Similitud → Traducción → APC → Publicación` en `/solicitar`
- **Problema resuelto:** Antes, `/api/docente-services` y `/api/public/researcher-portal` solo consultaban `articlesStore` (`origin_kind = 'operativo'`), ignorando las revisiones de **Compilatio** (`similarity_reviews`), las órdenes **`UNISIL-*` de ENAGO** (`translation_orders`) y los expedientes consolidados (`manuscript_dossiers`). Además, al elegir un expediente existente en `/solicitar`, se ocultaban los campos de **Título** y **Revista**, impidiendo actualizar el título cuando pasaba de **español a inglés** o cambiaba tras arbitraje por pares.
- **Solución implementada:**
  - Nuevo motor compartido `src/lib/researcherPreviousManuscripts.ts` (`loadResearcherPreviousManuscripts`) que unifica y deduplica en cascada: `(1) operativo -> (2) historico_consolidado -> (3) translation_orders -> (4) similarity_reviews` para el investigador autenticado o consultado por cédula/correo.
  - En `src/app/solicitar/page.tsx`: cuando el docente entra a **Paso 02 (`traduccion`)**, **Paso 03 (`apc`)** o **Paso 04 (`publicacion`)** y tiene manuscritos previos, el formulario abre por defecto en **"Vincular a manuscrito previo"**, ofrece buscador instantáneo, preselecciona el mejor candidato del flujo y **mantiene visibles y editables el Título actual (ej. versión en inglés) y la Revista definitiva**.
  - Si el título cambia respecto al antecedente, se conserva `originalTitle` + `titleHistory` + `auditTrail` sobre el **mismo expediente maestro**, y si el antecedente provenía de Compilatio o de una orden `UNISIL-*` sin expediente operativo previo, `POST /api/public/researcher-portal` (`create_article` con `linkedPrevious`) lo materializa conservando sus pasos previos y enlazando `translation_orders.manuscript_id`.

#### B. Frente 2 — Nuevo Módulo Independiente: **`Auditoría y Retorno`** (`/auditoria-retorno`)
- **Ubicación en menú lateral:** Sección `Artículos y Apoyos` → **`Auditoría y Retorno`** (entre `Pagos APC` y `Producción Scopus`) + acceso rápido en `Ctrl+K` (`GlobalCommandPalette`).
- **Permisos RBAC estrictos (`src/lib/roleAccessMatrix.ts` y `/api/auditoria-retorno`):**
  - `admin` (Jorge Navarro): `'full'` (gestión activa completa).
  - `coord_proyectos` (Fernando Peñaranda): `'full'` (gestión activa completa).
  - `director` (Dr. Luis Ortiz — Vicerrector y Dra. Nataly Galán — Directora de Investigación): `'read'` (vista ejecutiva y exportación Excel, sin edición).
  - Todos los demás 13 roles: `false`.
- **Arquitectura del módulo (`/auditoria-retorno` + `/api/auditoria-retorno`):**
  1. **Pestaña `resumen` (`Balance Global APC + ENAGO`):** Cuadre contable completo sobre los **\$3.616,7 M COP**, separando *Consolidado en Scopus con AF-ID Unisimón*, *Capital Recuperable en Gestión*, *Doble Inversión (`Traducción + APC`)*, *Exentos Institucionales* (revistas propias OJS como *Desarrollo Gerencial* / documentos UNESCO) e *Histórico pre-nominal ENAGO `2021–2023`* (147 facturas sin título para no distorsionar la conversión nominal `2024–2026`), más desglose interactivo por las 6 Facultades Oficiales.
  2. **Pestaña `afid` (`Recuperación AF-ID Scopus` · 17 casos · \$162,9 M · 76 citas):** Gestión directa de artículos financiados publicados en Scopus sin `AF-ID` Unisimón (homonimia USB Caracas `60026438`, MDPI XML, perfiles desviados), con generador en 1 clic de reclamo en inglés para *Elsevier Scopus Support* (`EID`, `DOI`, `AU-ID`, filiación literal del PDF y `AF-ID` objetivo `60106970` / `60112687`), verificación en vivo contra Elsevier API (`verify_live_afid`) y registro de tickets (`update_afid_recovery`).
  3. **Pestaña `apc-watchlist` (`APC No Indexados` · 81 casos · \$326,5 M):** Convierte la antigua lista pasiva en **bandeja operativa activa** (`update_apc_watchlist_case` persistido en `apc_payments.payload.watchlist_tracking`), separando los **32 artículos recuperables en revistas vigentes (\$192,8 M)** de los **46 en revistas descontinuadas por Scopus (\$123,5 M, pre-corte vs post-corte / clonación)** con vista *Por Artículo* y *Por Revista*.
  4. **Pestaña `traducciones` (`Traducciones ENAGO` · \$764,4 M — `src/components/TranslationsBilingualAuditTab.tsx`):**
     - Motor bilingüe `src/lib/translationBilingualMatcher.ts` (~170 términos académicos ES → EN + raíces/cognados científicos + rescate ponderado en `abstract_text` y `auth_keywords` para títulos recortados o reformulados por revisores pares, ej. `UNISIL-408`, `UNISIL-352`, `UNISIL-373`).
     - Confirmación de vínculo `UNISIL-* ↔ EID Scopus` en **1 clic** (`confirm_translation_scopus_match`), guardando dentro de `translation_orders.payload.audit_reconciliation` (seguro frente a `saveTranslationsCloudStore`), marcando `scopus_institutional_publications.has_enago_support = true` y actualizando `manuscript_dossiers`.
     - Botón bajo demanda **"Analizar casos dudosos con IA Bilingüe"** (`ai_match_translations` con `@google/genai` `gemini-2.5-flash`) y reclasificación manual de alcance (`PROPIA_REVISTA_OJS`, `DOCUMENTO_INSTITUCIONAL`, `MANUSCRITO_DOCENTE`) y seguimiento (`>= 12 meses` rezagados).

### 2. Archivos Creados y Modificados en esta Sesión
- **Creados:**
  - `src/lib/researcherPreviousManuscripts.ts`
  - `src/lib/translationBilingualMatcher.ts`
  - `src/app/api/auditoria-retorno/route.ts`
  - `src/components/TranslationsBilingualAuditTab.tsx`
  - `src/app/auditoria-retorno/page.tsx`
  - `docs/BITACORA-ENTRE-EQUIPOS.md`
- **Modificados:**
  - `src/lib/articlesTypesAndConstants.ts`
  - `src/app/api/docente-services/route.ts`
  - `src/app/api/public/researcher-portal/route.ts`
  - `src/app/solicitar/page.tsx`
  - `src/lib/roleAccessMatrix.ts`
  - `src/components/AppShell.tsx`
  - `src/components/Sidebar.tsx`
  - `src/components/GlobalCommandPalette.tsx`
  - `AGENTS.md`

#### C. Frente 3 — Barra Fija (`sticky`) Multi-Año **`VIGENCIA`** en todo el bloque `Artículos y Apoyos`
- **Requerimiento implementado:** Estandarizar el filtro visual de `VIGENCIA` (`Histórico Completo`, `2026 · Vigente`, `2025`, `2024`, ..., `≤ 2019`) en los **6 módulos de `Artículos y Apoyos`**, dejándolo **fijo al hacer scroll (`sticky top-12 sm:top-14 z-sticky`)**, **persistente sin importar el submenú o pestaña activa** (incluyendo `afid` en `/scopus` y `/apc`), y con **selección múltiple de varias fechas/años al mismo tiempo** (`?year=2026,2025`).
- **Componentes y utilidades creadas:**
  - `src/lib/vigenciaMultiSelect.ts` (`parseInitialVigenciaYears`, `serializeVigenciaYears`, `toggleVigenciaYear`, `matchesVigenciaYear`, `matchesAnyVigenciaYear`, `formatVigenciaSelectionLabel`, `buildVigenciaItemsFromCounts`).
  - `<MetrikVigenciaBar />` en `src/components/ui/metrik-patterns.tsx`.
- **Módulos actualizados:**
  1. `/articulos` (`src/app/articulos/page.tsx` + `src/components/UnifiedArticleLifecycleExplorer.tsx`)
  2. `/similitud` (`src/app/similitud/page.tsx` + `loadCompilatioStore` en `src/lib/liveDataEngine.ts` proyectando columna SQL `year`)
  3. `/traducciones` (`src/app/traducciones/page.tsx`)
  4. `/apc` (`src/app/apc/page.tsx` — además se retiró la antigua pestaña duplicada `Auditoría AF-ID Scopus` dejando `/apc` enfocado en sus 5 pestañas presupuestales y operativas, con redirección automática de `/apc?tab=afid` hacia `/auditoria-retorno`)
  5. `/auditoria-retorno` (`src/app/auditoria-retorno/page.tsx` + `src/components/TranslationsBilingualAuditTab.tsx` + `apcAnnualSummary` / `doubleInvestedItems` en `src/app/api/auditoria-retorno/route.ts`)
  6. `/scopus` (`src/app/scopus/page.tsx` — además se retiró la antigua pestaña duplicada `Recuperación y Auditoría AF-ID` dejando `/scopus` 100 % enfocado en las 4 pestañas de producción consolidada, con redirección automática de enlaces heredados `/scopus?tab=afid` hacia `/auditoria-retorno`)

#### D. Fix Crítico de Autenticación en Navegadores con Pestañas o Cookies Previas (`login` + `AuthContext`)
- **Causa raíz detectada:** En `@supabase/auth-js`, `signInWithPassword` mantiene un bloqueo `navigator.locks` mientras espera a todos los suscriptores de `onAuthStateChange`. Como `AuthContext.tsx` hacía `await fetchProfile(...)` dentro de `onAuthStateChange` (que a su vez invocaba `getSession()`), cuando existían cookies vencidas o dos pestañas abiertas del mismo dominio en Chrome normal, `signInWithPassword` entraba en *deadlock* infinito en `"Verificando acceso..."` (mientras que en incógnito sin pestañas ni cookies previas pasaba). Además, `router.push(...)` + `router.refresh()` en el mismo ciclo competían en Next.js 16.
- **Solución aplicada (`src/contexts/AuthContext.tsx` y `src/app/login/page.tsx`):**
  1. `onAuthStateChange` ahora es 100 % síncrono y difiere `fetchProfile` fuera del bloqueo de `GoTrueClient` (`window.setTimeout(..., 0)`).
  2. Antes de `signInWithPassword`, `/login` limpia cualquier estado local expirado (`signOut({ scope: 'local' })`) y al autenticar navega con `window.location.assign(...)` enviando las nuevas cookies limpias directamente al Middleware de Vercel.

#### E. Barra Inferior Móvil Inteligente por Rol/Persona y Personalizable por Usuario (`MobileBottomDock` + `/perfil`)
- **Problema resuelto:** En celular, la barra inferior tenía atajos genéricos que no reflejaban la labor diaria de cada cargo (y repetía `VoBo` que ya aparece en la barra superior de `admin`).
- **Solución implementada:**
  - Nuevo catálogo maestro `src/lib/mobileDockCatalog.ts` con **16 configuraciones predeterminadas por rol y persona** (`admin`: *Libros · Revistas · Planificador · Equipo*; `coord_proyectos`: *Artículos · APC · ENAGO · Auditoría*; `director` Dra. Nataly vs Dr. Luis Ortiz; `gestor_firmas`; `editor_libros`; `coord_libros`; `editor_revista` con revista propia vs gestor territorial; `admin_ojs`; `asistente` Juan Fernando con *Similitud*; `editor_jefe`; `decano_facultad`; `apoyo_metrik`; `apoyo_biblioteca`; `mentor`; `investigador`).
  - Persistencia por usuario en `auth.users.user_metadata.mobile_dock_keys` mediante rama dedicada `action: 'update_mobile_dock'` en `PATCH /api/profile` (`src/app/api/profile/route.ts`) e hidratación reactiva en `src/contexts/AuthContext.tsx`.
  - Nuevo selector interactivo **"Mis atajos rápidos en celular"** dentro de `Mi Perfil` (`src/app/perfil/page.tsx`, pestaña `3. Contraseña y Accesos`), con vista previa numerada, reordenamiento, límite de 1 a 4 atajos permitidos para su rol, actualización en `0 ms` en vivo (`pubmanager-mobile-dock-updated`) y botón para restaurar los predeterminados del cargo.

#### F. Renovación Normativa del Centro de Ayuda (`/ayuda`) bajo Diátaxis + NTC 5854 + Guía Oficial Scopus 2026 y SLAs Elsevier en `/auditoria-retorno`
- **Estándares e insumos oficiales codificados en skill del proyecto (`.agents/skills/ayuda-diataxis-scopus/SKILL.md`):**
  - **Framework Diátaxis** (*Guía por Módulo*, *¿Cómo hacer...?*, *Metodología y Fichas CNA*, *Glosario Oficial*, *FAQ* y *Soporte Humano*), **WCAG 2.2 SC `3.2.6` (Consistent Help)**, **ISO/IEC/IEEE 26514**, **Heurística #10 de Nielsen** y **NTC 5854 / Res. MinTIC 1519 + CNA**.
  - **Elsevier *Scopus Content Coverage Guide* (Ed. Marzo/Junio 2026) + *Scopus Support Workflow & SLAs* (Oct 2025):** universo `49.382` seriadas (`31.570` activas vs. `16.790` descontinuadas — `35,1 %`), suspensión durante reevaluación CSAB por *Outlier Performance* o ética, regla **Pre-corte (permanece en Scopus) vs. Post-corte (*Out of scope*)**, tiempos de ingesta (`2–3 sem` XML `>95 %`, `~4 días` *AiP* en `10.179+` revistas, `4–5 sem` físico), espera mínima obligatoria de **`4 semanas`** post-publicación antes de reclamar, exclusión métrica de *Preprints / Book reviews / Meeting abstracts*, y SLAs oficiales de soporte Elsevier (**`~21 días hábiles`** metadatos/`AF-ID` en documento, **`~17 días hábiles`** documento faltante, **`~5–7 días hábiles`** perfil de autor vía *AFW* e institucional vía *IPW*).
- **Cambios implementados y verificados (`tsc --noEmit` = `0`, `eslint` = `0`):**
  1. **`.agents/skills/ayuda-diataxis-scopus/SKILL.md`:** Nueva skill institucional reutilizable para futuras auditorías bibliométricas y evoluciones de `/ayuda`.
  2. **`src/app/auditoria-retorno/page.tsx`:** Cintas ejecutivas oficiales `ElsevierAfidSlaGuide` y `ElsevierWatchlistAdmissibilityGuide` tanto en las pestañas `afid` y `apc-watchlist` como dentro de sus `<MetrikResponsiveSheet />` de gestión forense, con enlace contextual WCAG `3.2.6` hacia `/ayuda?tab=metodologia`.
  3. **`src/app/ayuda/page.tsx`:**
     - Buscador global unificado en cabecera (`?q=...`) con contadores vivos de coincidencias por pestaña y limpieza en 1 clic.
     - Corrección definitiva de `AF-ID` oficial Unisimón en todas las guías: **`60106970` (Sede Barranquilla)** y **`60112687` (Sede Cúcuta)**, documentando homonimia con USB Caracas (`60026438`).
     - Nuevas guías de `/auditoria-retorno` (filtrada por RBAC), `/perfil` (personalizador de 4 atajos móviles), amarre continuo bilingüe en `/solicitar` y barra fija multi-año `VIGENCIA`.
     - **6 pestañas Diátaxis:** `modulos`, `flujos` (5 rutas paso a paso incluyendo reclamación ante *Elsevier Support* con SLAs oficiales), `metodologia` (**10 Fichas Técnicas de Indicadores CNA** + bloque completo *Guía Oficial Scopus 2026 / SLAs Elsevier*), `glosario` (**24 términos oficiales buscables** + matriz de los **8 Productos de Certificados Minciencias 2024**), `faq` y `feedback` (**Directorio de Contacto Humano de 10 enlaces por Facultad/Coordinación** cumpliendo WCAG `3.2.6`).
  4. **Base de datos Supabase (`public.help_center_faqs`):** Corrección del `AF-ID` antiguo (`60071447` → `60106970` / `60112687`) e inserción idempotente de 5 nuevas FAQs oficiales (atajos móviles, amarre bilingüe en `/solicitar`, tiempos de ingesta y SLAs Elsevier, reevaluación/descontinuación CSAB y exclusión métrica de *Preprints*).

#### G. Kit de Acompañamiento al Autor (`https://www.elsevier.support/scopus/contact`) para Fernando Peñaranda (`coord_proyectos`) — Verificado contra los 17 PDFs Originales
- **Hallazgo forense definitivo sobre los 17 casos reales (`12 investigadores únicos` · \$162,9 M · 76 citas):**
  - **Concentración multi-artículo:** 3 investigadores concentran **8 de los 17 artículos (47 %)**: *Valmore Bermúdez* (4), *Neida Albornoz* (2) y *Juan Gabriel Rivera* (2), radicables en 1 solo ticket consolidado por autor (`<10` artículos mantiene el SLA estándar de `~21 días hábiles`).
  - **Verificación directa sobre las portadas/PDFs publicados (17 de 17 elegibles para aprobación directa en Scopus sin *Corrigendum*):**
    1) **14 casos de Homonimia USB Caracas (`60026438`):** Ninguno de los PDFs publicados dice `"Venezuela"`; todos imprimen **`Colombia`** + correo `@unisimon.edu.co` (fue el parser automático de Scopus el que sobreescribió `"Venezuela"`). En `10.62754/joe.v4i1.6358` (*Journal of Ecohumanism*), las notas al pie `¹` (`Raúl Prada Núñez`, `r_prada@unisimon.edu.co`) y `²` (`Mariana Peñaloza`, `mariana.penaloza@unisimon.edu.co`) en pág. `4593` dicen literalmente `"Universidad Simón Bolívar, Colombia"` (Sede Cúcuta, `AF-ID 60112687`).
    2) **1 caso `Macondolab` (`10.1155/er/3189967` — Wiley):** El superíndice `⁴` en pág. 1 dice `"College of Business and Administration, Center for Business Growth—Macondolab, Barranquilla, Colombia"` (`AF-ID` temporal `133421111`), y justo debajo la línea de correspondencia imprime **`juan.rivera@unisimon.edu.co`**, respaldando documentalmente la fusión al `AF-ID 60106970` sin tocar Wiley.
    3) **2 casos `AF-ID` temporal con variante en Colombia (`"Universisdad Simón Bolivar"` y `"Simón Bolivar University"`):** Enlace directo al `AF-ID 60106970` en `~21 días hábiles`.
  - **Saneamiento en Supabase (`public.scopus_afid_recoveries` y `public.researchers`):**
    - Completados **17 de 17 correos institucionales verificados** (`author_email` al 100 % para apertura directa de `mailto:`).
    - Corregidos `campus = 'Cúcuta'` y `target_afid = '60112687'` en `afid-apc-2025-017` (*María Antonia Cuberos*) y `afid-apc-2025-007` (*Mariana Peñaloza*), y corregido `journal = 'Social Sciences'` en `afid-apc-2025-005` (`10.3390/socsci14020094`).
- **Herramientas implementadas en `/auditoria-retorno` (`src/app/auditoria-retorno/page.tsx`) y `/ayuda` (`src/app/ayuda/page.tsx`):**
  - Actualización de todos los enlaces al formulario oficial directo **`https://www.elsevier.support/scopus/contact`** (`Your Role: Author` → `Contact Reason: Document Correction` + adjunto PDF).
  - **Cinta Táctica de Agrupación por Autor** en la pestaña `afid` con acceso en 1 clic a los investigadores multi-artículo.
  - **Kit de Guía al Autor en `SHEET 1`:** diagnóstico forense verificado por PDF + alerta complementaria de *Author Feedback Wizard (`~5–7 días hábiles`)* cuando el `AU-ID` está desviado, modo consolidado por autor activo por defecto, correo institucional visible y plantillas en 1 clic (`Guía completa al autor en ES`, `Preparar correo mailto:` con destinatario precargado, y `Texto técnico en inglés para elsevier.support/scopus/contact` citando las pruebas exactas de pág. 1).
  - **Ruta 3 universal en `/ayuda?tab=flujos`:** habilitada para todos los roles (incluidos docentes `investigador`) con enlace directo a `https://www.elsevier.support/scopus/contact`.

#### H. Monitor del Histórico de Publicaciones en Revistas Descontinuadas de Scopus (`417` docs · `37` revistas) y Escudo Preventivo en 3 Capas
- **Auditoría en vivo contra `Elsevier Scopus Serial Title API (?view=CITESCORE)` sobre las `2.412` publicaciones históricas (`889` fuentes, `2007–2026`):**
  - **`417` documentos históricos** (`17,29 %` del total; **`416` de `2.032` = `20,47 %`** de los Artículos + Revisiones `ar+re`) están publicados en **37 revistas hoy descontinuadas/inactivas en Scopus** (permanecen indexados por ser previos a la fecha de corte; `14` tuvieron APC pre-corte por \$32,4 M COP y acumulan `1.735` citas: `4,16` citas/doc vs. `10,91` en fuentes vigentes).
  - **Concentración Pareto:** Top 3 (*AVFT* `148`, *Rev. Latinoamericana de Hipertensión* `102` y *Espacios* `60`) concentra **`310` artículos (`74,3 %`)** y el Top 10 concentra **`377` (`90,4 %`)**.
  - **Impacto demostrado de la Gobernanza Editorial:** caída estructural del **`48,0 %` en `2016–2020`** (pico de **`62,4 %` en `2018`**) al **`4,5 %` en `2021–2026`** (**`0,0 %` en `2026`**).
- **Base de datos e implementación en 3 capas (`tsc --noEmit` = `0`, `eslint` = `0`):**
  1. **Tabla maestra `public.scopus_source_coverage_audit` en Supabase:** migración DDL con índice GIN sobre `issns` y **52 fuentes auditadas** (`50` `DESCONTINUADA_SCOPUS` + `2` `NO_INDEXADA_SCOPUS`, unificando las 37 históricas y las de *Watchlist APC*).
  2. **Capa 1 — Nueva 5.ª pestaña `Histórico Descontinuadas` en `/auditoria-retorno` (`src/components/HistoricalDiscontinuedTab.tsx`, `src/app/auditoria-retorno/page.tsx`, `src/app/api/auditoria-retorno/route.ts`):** restringida a Jefatura, Fernando Peñaranda y Dirección/Vicerrectoría; incluye KPIs ejecutivos, gráfica Recharts `2015–2026`, desglose interactivo por las 6 Facultades, explorador dual `Por Revista (37)` / `Por Artículo Nominal (417)` sincronizado con `<MetrikVigenciaBar />` y exportación Excel de 4 hojas.
  3. **Capa 2 — Sello discreto por artículo en `/scopus` (`src/app/api/scopus-catalog/route.ts`, `src/app/scopus/page.tsx`):** badge sobrio `Fuente hoy inactiva · Válido pre-corte` junto al nombre de la revista, nota explicativa en el panel lateral y columna `Estado_Cobertura_Revista_Scopus` en el Excel.
  4. **Capa 3 — Escudo Preventivo Ex-Ante en `/verificar-revista` y `/solicitar` (`src/lib/liveDataEngine.ts`, `src/components/JournalPredatoryChecker.tsx`, `src/app/solicitar/page.tsx`, `src/app/api/public/researcher-portal/route.ts`):** corrección de `scopusActive` cuando `citeScoreTracker` es nulo en cierres 2025/2026, marcación automática en `'NO'` del criterio de cobertura Scopus en el evaluador de 15 preguntas, alerta roja inmediata en `/solicitar` y bloqueo en frontend y backend (`HTTP 400`) ante nuevas solicitudes de Pago APC sobre revistas descontinuadas.

#### I. Elevación de **`Evaluador Anti-Depredadoras`** (`/verificar-revista`) al Menú Lateral Principal y Radar Predictivo CSAB (`0–100`)
- **Decisión arquitectónica y metodológica del usuario:**
  - Sacar el Evaluador Anti-Depredadoras de la sub-pestaña oculta `/articulos?tab=verificador` (con redirección automática limpia hacia `/verificar-revista`) y elevarlo como **módulo principal de primer nivel** en la sección `Artículos y Apoyos` del menú lateral (`src/components/Sidebar.tsx` y `Ctrl+K` en `src/components/GlobalCommandPalette.tsx`), visible para todos los roles.
  - En lugar de depender únicamente de series históricas con *censura por la derecha* (donde los años antiguos acumulan más tiempo de exposición a expulsiones posteriores, nota aclarada en `src/components/HistoricalDiscontinuedTab.tsx`), incorporar un **modelo predictivo hacia adelante** sobre revistas activas basado en los **5 marcos cienciométricos internacionales** (*Elsevier Scopus Radar + Regla de 2 años CSAB $\le 50\ \%$ pares*, *Inflación de Volumen de Hanson, Crosetto et al. 2024*, *Detector de Deriva Temática / Scope Drift ASJC vs. Facultad*, *Registro Noruego Nivel X de concentración* y *Gobernanza Editorial / DOAJ*).
- **Componentes y endpoints creados/actualizados (`tsc --noEmit` = `0`, `eslint` = `0`):**
  1. **`src/lib/journalDiscontinuationPredictor.ts` (nuevo):** Motor puro `computeJournalDiscontinuationRisk` que calcula puntaje `0–100`, clasifica en `VERDE_SEGURA`, `NIVEL_X_OBSERVACION` o `ROJO_CRITICO_O_DESCONTINUADA`, mide `volumeSurgeRatio`, detecta `scopeMismatch` entre la Facultad del manuscrito y las categorías ASJC de la revista (atrapando casos como *Enfermería/Negocios* en revistas de *Prostodoncia* o *Arqueometría*) y desglosa los 5 factores.
  2. **`src/lib/liveDataEngine.ts` + `src/app/api/live-sync/route.ts`:** Enriquecimiento de `lookupJournalMetadataLive(query, { faculty })` con `predictiveRisk` en tiempo real.
  3. **`src/app/api/journal-risk-radar/route.ts` (nuevo):** Endpoint cacheado (`15 min`) accesible a todos los perfiles autenticados (cero PII) que evalúa las **120 principales revistas activas** utilizadas por Unisimón (`2022–2026`) y sirve además el **Catálogo Oficial Abierto de las 52 Revistas Descontinuadas / Excluidas**.
  4. **`src/components/JournalPredatoryChecker.tsx` y `src/app/verificar-revista/page.tsx`:** Selector de Facultad objetivo para validar *Scope Drift* en vivo, tarjeta visual del **Índice Predictivo CSAB (`0–100`)**, navegación en **3 pestañas** (`Evaluador y Predictor en Vivo`, `Radar Portafolio Activo Unisimón` y `Revistas Descontinuadas / Bloqueadas · 52`) con salto en 1 clic hacia el evaluador y exportación Excel de 2 hojas.

### 3. Siguientes Evoluciones Opcionales / Ideas Conversadas (Pendientes de Decisión)
1. **Conector de Corresponsabilidad Docente (`Mi Panel 360°` / `/solicitar` / `/aprobaciones`):** Mostrar alerta preventiva cuando un investigador solicita un nuevo pago APC o traducción teniendo un artículo financiado anterior pendiente de subsanar filiación `AF-ID`, con APC pagado sin DOI o con traducción entregada `≥ 12 meses` sin reporte editorial.
2. **Amarres internos para gestores:** Extender el selector de manuscritos previos también a los modales administrativos internos de `+ Nueva orden` en `/traducciones` y registro manual en `/apc` cuando el trámite lo radica un gestor en nombre del docente.
3. **Nota técnica sobre `.agents/agents/programador.md`:** En Antigravity conviene revisar su frontmatter de permisos de escritura si en alguna sesión se instancia en modo solo lectura (en esta sesión se resolvió con `define_subagent` `EnableWriteTools: true`).

---

## Sesión: 2026-12-07 — Equipo: PC Oficina (Windows)

### 1. Resumen Ejecutivo de lo Implementado

#### A. Barrido Masivo y Saneamiento Forense de Falsos Positivos en Producción Investigadora (`764` investigadores)
- **Diagnóstico forense ejecutado sobre el 100 % del directorio (`764` investigadores, `298` con `Scopus AU-ID`, `483` perfiles únicos consultados contra `Elsevier Author Retrieval API ?view=ENHANCED`, `2.412` artículos en `scopus_institutional_publications`, `523` registros en `researcher_verified_works` y `3.757` personas en `people` / `book_authors` / `chapter_authors`):**
  1. **Endurecimiento de 6 reglas en `src/lib/unisimonProductionVerifier.ts` (`tsc --noEmit` = `0`, `eslint` = `0`):**
     - Bloqueo de variaciones masculino/femenino a distancia Levenshtein 1 (`hasSpanishGenderFlip`: ej. *Fernando/Fernanda*, *Camilo/Camila*, *Andrés/Andrea*, *Daniel/Daniela*, *Mario/María*).
     - Validación posicional y de conteo completo de iniciales (`areInitialsCompatibleWithUnusedTokens`, bloqueando ej. `García L.L.` frente a `Luis Eduardo`, `Luis Humberto` o `Diego Luis`).
     - Exigencia de nombre de pila completo (`requireFullGivenName: true`) o coincidencia exacta de `ORCID` antes de auto-adoptar nuevos `Scopus AU-ID` u `OpenAlex Author ID` (impidiendo adoptar perfiles solo con inicial como `I. Romero-Pérez` `58204146500`).
     - Verificación de afiliación **individual por autor** en OpenAlex (`checkOpenAlexWorkForResearcher`) y verificación previa de autor + `AF-ID` Unisimón en el puente `DOI → Scopus`, eliminando la contaminación por coautoría en consorcios médicos internacionales de cientos de autores.
     - Soporte lingüístico colombiano sin falsos negativos: detección automática del orden en `legal_name` (`APELLIDO NOMBRE` vs. `NOMBRE APELLIDO`), preservación de apóstrofos (`D'Janon`), uso legítimo del 2.º nombre de pila (*Aliz Yaneth → Yaneth*, *Edith Dayana → Dayana*, *Jihde Tatiana → Tatiana*, bloqueando explícitamente la ambigüedad de género *José María → María*), tolerancia de 2.º nombre omitido en ficha cuando coinciden 1.er nombre + ambos apellidos (*Dr. José Eusebio Consuegra Bolívar*, *Eduardo Antonio Palencia Ramos*), y ampliación de paginación Scopus (`start < 350` + `.overlaps('unisimon_author_ids', ...)` hasta `400` registros) para investigadores prolíficos (`>100` artículos como *Dr. Valmore Bermúdez*).
  2. **Saneamiento aplicado en Supabase (`public.researchers`, `public.scopus_institutional_publications`, `public.researcher_verified_works` y `public.doi_original_metadata_cache`):**
     - **`74` investigadores saneados en `public.researchers`** (`0` colisiones de `AU-ID` restantes en toda la base): eliminadas **`13` asignaciones homónimas confirmadas** (incluyendo `56906908900` y `57209244116` con **45 artículos** de *Alexander De Jesús Pulido-Rojano* que inflaban a *Ronald Antonio Prieto Pulido*; `58399544800` *García L.L.* de robótica asignado a 3 docentes de Salud; `58343859600` *Martha Martínez* en Fisioterapia; `57221314396` *Manuel Andrés Cantillo Villanueva* en *Jeyms Villanueva Cantillo*; `58204146500` en *Ivon Catherine Romero Pérez*; `57203140933` en *Juan Carlos Calabria*; `57217157108` en *Kenny Jesús García*) + **`81` `AU-ID` fantasma/fusionados** sin documentos, recalculando `h_index_unisimon`, `i10_index_unisimon`, `unisimon_docs_total` y métricas Scopus globales.
     - **`56` publicaciones corregidas en `public.scopus_institutional_publications`** (`unisimon_author_names` reconciliados con el autor real para no estampar nombres de docentes homónimos en `/scopus`).
     - **`2` libros homónimos depurados en `researchers.books_snapshot`** (*Juan Diego Hernández Albarracín* vs. *Juan Diego Hernández Lalinde* en `c3702c57...`, y *José María Rincón Ramón* vs. *María Rincón* en `5e482933...`).
     - **Auditoría completa `Crossref / DataCite / OpenAlex` sobre la totalidad de perfiles en `public.researcher_verified_works`:** eliminadas **`56` obras falsas positivas** adicionales (ej. los 4 consorcios médicos extranjeros `INICC`/`ARIA` en *Alexander Ruz Gómez*, 26 registros sin filiación Unisimón Colombia en *Valmore Bermúdez*, 9 en *Leonardo Pacheco*, 5 en *Anderson Díaz*, 4 en *Roosvel Soto*, 3 en *Elkin Navarro*, 2 en *Luis Eduardo Ortiz*, 1 en *Ivon Romero*, 1 en *Nataly Galán*, 1 en *Melissa Teherán*), clasificados `6` casos de metadato parcial en `PENDING_CONFIRMATION` y completadas las `253` obras institucionales verificadas del *Dr. Valmore Bermúdez* (`h_index_unisimon = 30`, `i10_index_unisimon = 72`).

#### B. Arquitectura, Migración e Implementación de la API Bidireccional `SIGED ↔ Metri-K` (`/api/v1/metrik/*` + `/settings/metrik-api`)
- **Principio institucional:** `SIGED` es propiedad 100 % del **Departamento de Publicaciones — Universidad Simón Bolívar**; **Metri-K** es un departamento aliado independiente. Se construyó un canal M2M bidireccional autenticado por `SHA-256` (`Authorization: Bearer siged_mk_...` o `X-SIGED-API-Key`), con alcances granulares (`scopes`), límite deslizante de peticiones por minuto, trazabilidad completa y especificación pública **OpenAPI 3.1.0**.
- **1. Migración en Supabase (`siged_metrik_interoperability_v1`):**
  - Nuevas columnas en `public.researchers`: `contract_status`, `hire_date`, `termination_date`, `cvlac_id`, `metrik_person_id`, `metrik_synced_at`.
  - Nuevas tablas con RLS habilitado: `public.funded_research_projects` (maestro de proyectos financiados SI2 con rubro editorial), `public.external_api_keys` (hash `SHA-256` sin texto plano, `key_prefix`, `scopes`, `rate_limit_per_minute`, `total_calls`, `last_used_at`, `revoked_at`), `public.external_api_audit_logs` y `public.metrik_inbound_sync_batches`.
- **2. API REST Saliente (`SIGED → Metri-K`) + OpenAPI 3.1.0 (`tsc --noEmit` = `0`, `eslint` = `0`):**
  - `GET /api/v1/metrik/openapi.json` (público): contrato OpenAPI 3.1.0 listo para importar en Postman, Swagger, Python, R, Power BI o pipelines ETL de Metri-K.
  - `GET /api/v1/metrik`: manifiesto del conector, estado de salud y catálogo de endpoints salientes/entrantes.
  - `GET /api/v1/metrik/books`: catálogo certificado de **Libros y Capítulos** del Sello Editorial *Ediciones Universidad Simón Bolívar* (ISBN digital/impreso, DOI, URI Repositorio Bonga, tipología Minciencias, facultad y coautores normalizados con cédula y ORCID).
  - `GET /api/v1/metrik/journals`: las **5 Revistas Científicas Institucionales** (*Psicogente*, *Educación y Humanismo*, *Desarrollo Gerencial*, *Investigación e Innovación en Ingenierías* y *Justicia*) con métricas vigentes e históricas (`SJR`, `CiteScore`, cuartil, índice `h` e indexaciones).
  - `GET /api/v1/metrik/editorial-supports`: ejecución financiera y trazabilidad nominal de **Pagos APC**, **Traducciones ENAGO (`UNISIL-*`)**, **Revisiones de Similitud Compilatio** y **Casos de Recuperación `AF-ID` Scopus**.
  - `GET /api/v1/metrik/certificates`: **Certificados y Avales Bibliográficos** firmados digitalmente con enlace público QR (`/verificar/[code]`), diferenciando Sello Propio vs. Editorial Externa.
  - `GET /api/v1/metrik/researchers-quality`: **Diagnóstico de Calidad Maestra Docente (*Data Quality Diff*)** con los `AU-ID` Scopus ya depurados contra homónimos (`0` colisiones), métricas `h`/`i10` Unisimón y vector explícito de brechas (`quality_gaps`: `missing_contract_window`, `missing_cvlac_id`, `missing_orcid`, `missing_group_code`, etc.) para enriquecimiento directo desde Metri-K.
- **3. Receptor Entrante y Propuesta de 5 Maestros Solicitados (`Metri-K → SIGED`):**
  - Endpoint operativo `POST /api/v1/metrik/ingest` con modo seguro `dry_run: true/false` y registro de lotes en `metrik_inbound_sync_batches` para recibir los **5 datasets maestros** que elevan la calidad de datos de `SIGED`:
    1. **`researcher_contracts` (`P0`):** Vinculación contractual de Talento Humano / Nómina con fechas exactas `hire_date` y `termination_date`, sede y programa académico (elimina falsos positivos temporales de producción publicada antes del ingreso o después del retiro de Unisimón).
    2. **`author_identifiers` (`P0`):** Diccionario canónico validado `Cédula ↔ Correo @unisimon ↔ ORCID ↔ Código CvLAC Scienti ↔ Scopus AU-ID`.
    3. **`research_groups` (`P1`):** Maestro oficial **GrupLAC / Minciencias** (`COL...`, categoría `A1/A/B/C`, facultad, líderes e integrantes activos) para cuadrar al 100 % las cifras por grupo entre `SIGED` y `Metri-K`.
    4. **`funded_projects` (`P1`):** Proyectos internos/externos **SI2** con código oficial, investigador principal y rubro aprobado para Libros, APC o Traducción (trazabilidad financiera *Proyecto SI2 → Inversión Editorial → Producto Scopus/Bonga*).
    5. **`scival_scopus_reconciliation` (`P2`):** Cortes oficiales de **SciVal / Ranking SNA / Acreditación CNA** (`EID` validados por ventana oficial, `FWCI` y percentiles Top 10 %) para alinear los tableros de ambos departamentos sin discrepancias de fecha de corte.
- **4. Consola de Gobernanza en Configuración (`/settings/metrik-api`):**
  - Nueva tarjeta administrativa en `/settings` y atajo en `Ctrl+K` (`GlobalCommandPalette.tsx`), restringida a `admin` (y consulta ejecutiva de `vicerrector`), construida 100 % sobre `@juanarenas31/metrik-ui` (`0` hex hardcodeados, `0` estilos inline) para emitir/revocar llaves `siged_mk_...` (mostradas una sola vez), probar los 5 endpoints salientes en vivo, ejecutar simulaciones `dry_run` de ingesta y auditar logs M2M.

#### C. Directrices de Vicerrectoría de Investigación (Reunión con Dr. Luis Eduardo Ortiz Ospino)
1. **Acceso Ejecutivo a los 24 Módulos para el Vicerrector (`luis.ortizo@unisimon.edu.co`, CC `72002980`):**
   - Creación del rol dedicado **`vicerrector`** en `Role` y `ServerRole` (`src/lib/roleAccessMatrix.ts`, `src/lib/serverCallerAuth.ts`, `src/lib/unisimonTeamMaster.ts` y metadatos `auth.users` en Supabase), separado de `director` para no alterar el alcance actual de Dirección de Investigación (`nataly.galan@unisimon.edu.co`).
   - Habilitación de los **24 módulos** de `SIGED`: **acción activa (`full`)** en `Firmas y VoBo Rápido` (`/aprobaciones`, tanto `APC_AUTH_VICERRECTORIA` como `CERT_EN_FIRMA`), firma digital de `Certificados`, `Expedientes Artículos`, `Mi Panel 360°` (con selector ejecutivo completo `Equipo Pub. · 6 Facultades · 764 Docentes`) y `Ventanilla Docente` (`/solicitar`); y **consulta ejecutiva (`read`)** en `Dashboard`, `Finanzas`, `Equipo y Rendimiento`, `Informes` (los 13 tipos de reportes + Dossiers CNA/17 ODS + Inteligencia Ejecutiva), `Configuración` (`/settings`, `/settings/users`, `/settings/sync`, `/settings/metrik-api`), `Libros`, `Revistas`, `Similitud`, `Traducciones`, `Pagos APC`, `Auditoría y Retorno`, `Producción Scopus`, `Mentorías`, `Jornadas`, `Escuela de Editores`, `Políticas`, `Docentes 360°` y `Asistente IA` (modo consulta).
2. **Privacidad Financiera frente a Profesores (Ocultación Hermética UI + API JSON):**
   - Implementación centralizada de `canViewProfessorFinancialInvestment` y `sanitizeScientificArticleFinancials` en `src/lib/roleAccessMatrix.ts`: únicamente **Jefatura (`admin`), Vicerrectoría (`vicerrector`), Dirección de Investigación (`director`), Coordinación APC/ENAGO (`coord_proyectos`) y Decanaturas (`decano_facultad`)** visualizan montos en dinero (`$ COP` / `$ USD`) invertidos en docentes.
   - **Sanitización en Backend (cero fuga en Red / DevTools):** `GET /api/team-360`, `GET /api/docente-services`, `GET` y `POST /api/public/researcher-portal` (con resolución server-side de `fee_usd` desde `translation_orders` al enlazar antecedentes `UNISIL-*` para no perder contabilidad interna) y `GET /api/articles` eliminan `totalInvestmentCOP`, `apcTotalCOP`, `translationsTotalUSD`, `booksTotalCOP`, `avgInvestmentPerDocenteCOP`, `cop`, `usd`, `proRataCostCOP`, `quotedAmountUSD`, `paidAmountCOP`, `translationFeeUsd` y menciones monetarias en `auditTrail` cuando el consultante es profesor (`investigador`, `editor_jefe`, `mentor`) o consulta pública.
   - **Ocultación en Interfaz (`src/app/mi-panel/page.tsx`, `src/app/solicitar/page.tsx`, `src/components/ResearcherPortalWorkspace.tsx`):** Para perfiles docentes se ocultan el KPI `Inversión Recibida` (y media de facultad en COP), la tarjeta `Composición Financiera`, la columna `Valor Pagado (COP)` en tabla APC, la columna `Valor (USD)` en tabla ENAGO, los totales monetarios en subtítulos y la caja `Inversión Institucional Acumulada`, conservando intactos los conteos académicos, estados editoriales, códigos `UNISIL-*`, cuartiles y citas Scopus.

#### D. Aprovisionamiento de Acceso Focalizado para el Equipo de la Ing. Ivon Romero (`Metri-K`)
- **Alcance exacto solicitado por la Ing. Ivon Catherine Romero Pérez (`ivon.romero@unisimon.edu.co`):**
  - Acotación del rol `apoyo_metrik` en `src/lib/roleAccessMatrix.ts` exclusivamente a **vista (`read`) de `Producción Scopus` (`/scopus`)** y **`Evaluador Anti-Depredadoras y Radar CSAB` (`/verificar-revista`)** (+ `Mi Perfil y Foto` `/perfil` y `Ayuda y Metodología` `/ayuda`), con todos los demás 23 módulos en `false`, redirección directa post-login a `/scopus` (`middleware.ts`, `unified-login/route.ts`, `AppShell.tsx`) y barra móvil preconfigurada (`['scopus', 'verificar-revista', 'perfil', 'ayuda']`).
- **3 cuentas aprovisionadas y verificadas en `PUBLICACIONES_TEAM_MASTER` (`groupKind: 'apoyo_aliado'`, `benchmarkCohort: 'ninguno'`), `auth.users` y `public.user_profiles`:**
  1. **Luis Diego Varela Ariza** (`luis.varelaa@unisimon.edu.co`, usuario `luis.varelaa`, CC `1234888783` — conserva su contraseña personal previamente configurada).
  2. **Juan Manuel Arenas Perdomo** (`juan.arenas1@unisimon.edu.co`, usuario `juan.arenas1`, CC `1003895357` — cuenta nueva verificada con clave inicial institucional `Unisimon2026*`).
  3. **Jorge Luis Altamar Jiménez** (`jorge.altamar@unisimon.edu.co`, usuario `jorge.altamar` — cuenta nueva verificada con clave inicial institucional `Unisimon2026*`).

#### E. Ampliación de Módulos de Consulta para Dirección de Investigación (`Dra. Nataly Galán`) y Liderazgo Metri-K (`Ing. Ivon Romero` · rol `director`)
- **5 módulos adicionales habilitados en modo consulta (`read`) en `ACCESS_MATRIX.director` (`src/lib/roleAccessMatrix.ts`, `src/lib/supabase/middleware.ts`, `src/app/api/public/unified-login/route.ts`):**
  1. **`Dashboard Ejecutivo` (`/`):** Habilitado como pantalla principal de aterrizaje post-login (adaptada dinámicamente por permisos de rol).
  2. **`Planificador Editorial` (`/planner`):** Tablero Kanban y lista en modo `'Solo lectura'`.
  3. **`Libros` (`/books`):** Catálogo del Sello Editorial en modo consulta.
  4. **`Revistas Científicas` (`/journals` — vista general exclusiva):** Habilitado el tablero general `/journals` (tarjetas, líneas de tiempo de indexación/métricas, predictor de cuartil y endogamia/pares) **bloqueando en 4 capas el ingreso al perfil individual `/journals/[id]`** (`middleware.ts`, `AppShell.tsx`, `src/app/journals/page.tsx`, `src/app/page.tsx` y resultados `Ctrl+K` en `src/app/api/command-center/route.ts`).
  5. **`Similitud Compilatio` (`/similitud`):** Consulta de revisiones de integridad científica en modo lectura.

### 2. Archivos Creados y Modificados en esta Sesión
- **Creados:**
  - `src/lib/metrikInteropEngine.ts`
  - `src/app/api/v1/metrik/route.ts`
  - `src/app/api/v1/metrik/openapi.json/route.ts`
  - `src/app/api/v1/metrik/books/route.ts`
  - `src/app/api/v1/metrik/journals/route.ts`
  - `src/app/api/v1/metrik/editorial-supports/route.ts`
  - `src/app/api/v1/metrik/certificates/route.ts`
  - `src/app/api/v1/metrik/researchers-quality/route.ts`
  - `src/app/api/v1/metrik/ingest/route.ts`
  - `src/app/api/settings/metrik-keys/route.ts`
  - `src/app/settings/metrik-api/page.tsx`
- **Modificados:**
  - `src/lib/unisimonProductionVerifier.ts`
  - `src/lib/roleAccessMatrix.ts`
  - `src/lib/articlesCloudStore.ts`
  - `src/lib/unisimonTeamMaster.ts`
  - `src/lib/serverCallerAuth.ts`
  - `src/lib/mobileDockCatalog.ts`
  - `src/lib/supabase/middleware.ts`
  - `src/contexts/AuthContext.tsx`
  - `src/components/AppShell.tsx`
  - `src/components/Sidebar.tsx`
  - `src/components/MobileBottomDock.tsx`
  - `src/components/NotificationBellBar.tsx`
  - `src/components/GlobalCommandPalette.tsx`
  - `src/components/ResearcherPortalWorkspace.tsx`
  - `src/app/page.tsx`
  - `src/app/journals/page.tsx`
  - `src/app/mi-panel/page.tsx`
  - `src/app/perfil/page.tsx`
  - `src/app/solicitar/page.tsx`
  - `src/app/certificates/page.tsx`
  - `src/app/ayuda/page.tsx`
  - `src/app/settings/page.tsx`
  - `src/app/settings/users/page.tsx`
  - `src/app/settings/sync/page.tsx`
  - `src/app/api/public/unified-login/route.ts`
  - `src/app/api/public/researcher-portal/route.ts`
  - `src/app/api/docente-services/route.ts`
  - `src/app/api/team-360/route.ts`
  - `src/app/api/articles/route.ts`
  - `src/app/api/approvals-inbox/route.ts`
  - `src/app/api/auditoria-retorno/route.ts`
  - `src/app/api/executive-intelligence/route.ts`
  - `src/app/api/cna-sdg/route.ts`
  - `src/app/api/ai-report/route.ts`
  - `src/app/api/ai-chat/route.ts`
  - `src/app/api/ai-alerts/route.ts`
  - `src/app/api/books-inventory/route.ts`
  - `src/app/api/cloud-store/route.ts`
  - `src/app/api/command-center/route.ts`
  - `src/app/api/docentes/route.ts`
  - `src/app/api/finance-reconciliation/route.ts`
  - `src/app/api/live-sync/route.ts`
  - `src/app/api/minciencias-audit/route.ts`
  - `src/app/api/peer-bank/route.ts`
  - `src/app/api/pipeline-afid/route.ts`
  - `src/app/api/profile/route.ts`
  - `src/app/api/scopus-author/route.ts`
  - `src/app/api/scopus-catalog/route.ts`
  - `src/app/api/certificates/sign/route.ts`
  - `src/app/api/cron/editorial-sync/route.ts`
  - `src/app/api/admin/users/route.ts`
  - `docs/BITACORA-ENTRE-EQUIPOS.md`

### 3. Pendientes Abiertos para Siguiente Paso
1. **Radicación del Lote Masivo Institucional ante Elsevier (`https://www.elsevier.support/scopus/contact`):** Descargar `Elsevier_Scopus_Batch_Affiliation_Correction_Unisimon_Colombia.xlsx` y copiar la carta oficial en inglés desde `/auditoria-retorno?tab=afid` → **«Paquete Masivo Institucional Elsevier (51)»** para radicar los **51 artículos verificados (288 citas)** en un solo ticket administrativo (`Librarian / Administrator` → `Affiliation Correction`) y solicitar la regla permanente de desambiguación Colombia vs. Venezuela (`60106970` / `60112687` vs. `60026438`).
2. **Conector de Corresponsabilidad Docente** (`Mi Panel 360°` / `/solicitar` / `/aprobaciones`) y **selector de manuscritos previos en modales internos** (`/traducciones` y `/apc`).

---

## Actualización Intra-Sesión: 2026-12-07 (Tarde) — Equipo: PC Oficina (Windows)

### 1. Resumen Ejecutivo de lo Implementado

#### E. Expansión del Alcance de `director` (5 Módulos Generales, Bloqueo de Fichas Individuales de Revistas)
- Habilitados en modo lectura (`'read'`) para `director` (Dra. Nataly Galán e Ing. Ivon Romero): `Dashboard Ejecutivo` (`/`), `Planificador` (`/planner`), `Libros` (`/books`), `Similitud` (`/similitud`) y vista general de `Revistas` (`/journals`), manteniendo bloqueo en 4 capas sobre las fichas individuales `/journals/[id]` (`src/lib/supabase/middleware.ts`, `src/components/AppShell.tsx`, `src/app/journals/page.tsx` y `src/app/journals/[id]/page.tsx`).

#### F. Detección Global Forense de Fuga `AF-ID` Scopus (`2018–2026`) + Paquete Masivo Institucional para Elsevier (`51` publicaciones · `288` citas)
- **Barrido forense en 3 radares (`2018–2026`):**
  - Se escanearon `4.876` obras en OpenAlex (perfiles Colombia y homónimo Venezuela) + `392` `AU-ID` verificados + búsquedas geográficas directas en Elsevier Scopus API (`NOT AF-ID(60106970) AND NOT AF-ID(60112687)`), aplicando verificación estricta por cadena individual de autor (`Simón Bolívar / Unisimón` + marcador geográfico colombiano o correo `@unisimon.edu.co` en la misma filiación, excluyendo biografías externas de egresados).
  - **Hallazgo consolidado:** Además de los **`17` artículos financiados con APC** (**\$162,9 M COP** · `76` citas; `14` en USB Caracas `60026438` + `3` temporales), se identificaron y cargaron **`34` publicaciones institucionales adicionales sin APC** (**`212` citas Scopus**; `12` desviadas a `AF-ID 60026438` USB Caracas + `22` en variantes sin enlazar), conformando un universo institucional recuperable de **`51` publicaciones en Scopus y `288` citas** (`26` en `60026438` USB Caracas + `25` en variantes temporales).
- **Migración SQL en Supabase (`scopus_afid_recoveries_general_scope_v1`):**
  - Nuevas columnas en `public.scopus_afid_recoveries`: `origin_scope` (`'APC_FINANCIADO' | 'PRODUCCION_SIN_APC'`), `issue_category`, `detected_afid`, `scopus_author_id` y `literal_affiliation_evidence`.
- **Separación contable estricta (invariante financiero intacto):**
  - En `/api/auditoria-retorno`, `/api/command-center`, `/api/pipeline-afid`, `src/lib/executiveIntelligenceEngine.ts` y `effectivePortfolio` de `src/app/auditoria-retorno/page.tsx`, todos los indicadores financieros del portafolio de **\$3.616,7 M COP** (`missingAfidCount = 17`, `missingAfidCOP = $162,9 M`, alertas de bolsa APC y matriz por facultad) filtran estrictamente `origin_scope !== 'PRODUCCION_SIN_APC'`.
- **Nuevas capacidades en `/auditoria-retorno?tab=afid` (`src/app/auditoria-retorno/page.tsx`):**
  1. **Selector de alcance en vivo:** `Universo Institucional (51 · 288 citas)` · `Con Pago APC (17 · $162,9 M · 76 citas)` · `Producción General sin APC (34 · 212 citas)` sincronizado con la barra multi-año `VIGENCIA`.
  2. **Evidencia literal impresa en tabla, ficha forense y plantillas:** muestra el texto exacto impreso en el PDF/XML publicado y etiqueta `Sin APC · General` en lugar de `$ 0`.
  3. **Generador en 1 clic «Paquete Masivo Institucional Elsevier (.xlsx + Carta EN)»:** descarga `Elsevier_Scopus_Batch_Affiliation_Correction_Unisimon_Colombia.xlsx` con 2 hojas en inglés (`1_Batch_Affiliation_List` con los 51 `EID`/`DOI`/`AU-ID`/filiación impresa y `2_Disambiguation_Rule_Request` con los marcadores geográficos y dominios `@unisimon.edu.co`) más carta corporativa oficial en inglés firmada por Jefatura de Publicaciones (`Librarian / Administrator` → `Affiliation Correction`) solicitando tanto la reasignación masiva como la regla permanente de desambiguación en el parser de Scopus.

### 2. Archivos Modificados en esta Actualización
- `src/app/api/auditoria-retorno/route.ts`
- `src/app/auditoria-retorno/page.tsx`
- `src/components/TranslationsBilingualAuditTab.tsx`
- `src/app/api/command-center/route.ts`
- `src/app/api/pipeline-afid/route.ts`
- `src/lib/executiveIntelligenceEngine.ts`
- `docs/BITACORA-ENTRE-EQUIPOS.md`

#### G. Migración de Cuentas Metri-K por Cargo (`gestor1/2/3_metrik`), Planificador Colaborativo y Endpoint `/api/v1/metrik/publications`
- **Cuentas institucionales por cargo (`apoyo_metrik`) y revocación de correos personales:**
  - Creadas en Supabase Auth + `public.user_profiles` (contraseña inicial `Unisimon2026*`):
    - `gestor1_metrik@unisimon.edu.co` → **Gestor 1 Metri-K (Luis Varela)**
    - `gestor2_metrik@unisimon.edu.co` → **Gestor 2 Metri-K (Jorge Altamar)**
    - `gestor3_metrik@unisimon.edu.co` → **Gestor 3 Metri-K (Juan Arenas)**
  - Eliminadas las cuentas personales `jorge.altamar@unisimon.edu.co` y `juan.arenas1@unisimon.edu.co` y revocados los privilegios `apoyo_metrik` de `luis.varelaa@unisimon.edu.co` (restaurado únicamente como docente `investigador`).
- **Planificador colaborativo (`/planner` — `src/app/planner/page.tsx`, `src/lib/roleAccessMatrix.ts` + migración `tasks_allow_metrik_category_v1`):**
  - Habilitado `planner: 'full'` para `director` (Ing. Ivon Romero puede crear, asignar y hacer seguimiento de tareas tanto a su equipo `gestor1/2/3_metrik` como al equipo del Departamento de Publicaciones) con nueva categoría `Metri-K`.
  - Habilitado `planner: 'full'` para `apoyo_metrik` bajo aislamiento `isMine` (`assigned_to === profile.id || created_by === profile.id`), de modo que cada gestor Metri-K ve y actualiza únicamente las tareas asignadas a su cargo sin visualizar tareas internas de Publicaciones.
- **Endpoint directo a base de datos de publicaciones (`GET /api/v1/metrik/publications`):**
  - Expone directamente `public.scopus_institutional_publications` (`2.412+` registros) y `public.journal_articles` (OJS) en JSON paginado (`?source=scopus|ojs|all&year=...&faculty=...&quartile=...&limit=...&offset=...`) usando la misma llave `siged_mk_...` ya emitida.

---

## Sesión: 2026-12-09 — Equipo: PC Oficina (Windows)

### 1. Resumen Ejecutivo de lo Implementado

#### Integración Oficial en Vivo con Digital Science Dimensions Analytics API (`DSL v2`) en `/journals`, `/books` y `/auditoria-retorno`
- **Configuración segura de entorno:**
  - Variable `DIMENSIONS_API_KEY` configurada como variable cifrada (`encrypted`) en Vercel (`production`, `preview`, `development`) y en `.env.local` local (jamás expuesta en código fuente ni en Git).
- **Migraciones SQL en Supabase:**
  1. `dimensions_ai_enrichment_v1`: columnas `dimensions_source_id`, `dimensions_docs_count`, `dimensions_citations`, `dimensions_fcr_avg`, `dimensions_altmetric_sum`, `dimensions_altmetric_docs`, `dimensions_metrics` (`JSONB`) y `dimensions_synced_at` en `public.journals`; columnas `dimensions_id`, `dimensions_citations`, `dimensions_fcr`, `dimensions_altmetric`, `dimensions_chapters_citations` y `dimensions_synced_at` en `public.books`; y columnas `dimensions_id`, `dimensions_citations`, `dimensions_altmetric`, `dimensions_fcr` y `dimensions_synced_at` en `public.book_chapters`.
  2. `v_books_catalog_include_dimensions_v1`: proyección de las métricas Dimensions en `public.v_books_catalog` para `GET /api/books-catalog`.
- **Motor `src/lib/dimensionsEngine.ts` + `src/app/api/live-sync/route.ts` (respeto absoluto a jerarquía de fuentes maestras):**
  - Identificadores oficiales Unisimón Colombia en Dimensions: `grid.441873.d` (Barranquilla) y `grid.1081854.31` (Cúcuta), separados de homónimos externos.
  - **Revistas Científicas (`/journals` y `/journals/[id]`):** sincronización en vivo de las 5 revistas OJS institucionales (`1.560` artículos indexados · `3.942` citas Dimensions · `FCR` de `0,71x` a `3,26x` · `Altmetric 526`), mostrando KPIs, badges `FCR` y `Altmetric`, top artículos citados con DOI y botón `Sync Dimensions` sin tocar `h_index` / `h5` de Google Scholar.
  - **Libros y Capítulos (`/books` y `/books/[id]`):** enriquecimiento estricto sin crear libros nuevos (`84` libros y `110` capítulos vinculados, `104` citaciones), con KPI interactivo `En Dimensions AI`, badges en catálogo, impacto por capítulo y botón `Sync Dimensions`.
  - **Auditoría y Retorno (`/auditoria-retorno` — `apc-watchlist` y `traducciones`):** cruce automático y bajo demanda (`Cruzar con Dimensions AI`) que detecta **`37` artículos del *Watchlist APC*** y **`5` manuscritos traducidos con *ENAGO*** ya publicados con DOI en Dimensions antes de ingresar a Scopus, con chips de filtro dedicados y copia del DOI al expediente en 1 clic.

### 2. Archivos Creados y Modificados en esta Sesión
- **Creado:**
  - `src/lib/dimensionsEngine.ts`
- **Modificados:**
  - `src/app/api/live-sync/route.ts`
  - `src/types/journal.ts`
  - `src/services/journalService.ts`
  - `src/app/journals/page.tsx`
  - `src/app/journals/[id]/page.tsx`
  - `src/app/books/page.tsx`
  - `src/app/books/[id]/page.tsx`
  - `src/components/ChapterForm.tsx`
  - `src/app/api/auditoria-retorno/route.ts`
  - `src/app/auditoria-retorno/page.tsx`
  - `src/components/TranslationsBilingualAuditTab.tsx`
  - `docs/BITACORA-ENTRE-EQUIPOS.md`

#### Barrido Masivo de los 17 ODS (`Dimensions AI category_sdg` + `OpenAlex Aurora ML` + `Abstract NLP`) y Exposición en `GET /api/v1/metrik/publications`
- **Migración SQL (`publications_sdg_enrichment_v1`):** añadidas columnas `sdg_details` (`jsonb`) y `sdg_updated_at` (`timestamptz`) en `public.scopus_institutional_publications`, y `sdg_goals` (`integer[]`), `sdg_source`, `sdg_details` y `sdg_updated_at` en `public.journal_articles`, con índices `GIN` sobre `sdg_goals`.
- **Nuevo motor `src/lib/publicationsSdgEnricher.ts` (`syncInstitutionalPublicationsSdgsLive`, conectado a `POST /api/cna-sdg` y `POST /api/live-sync` `action: 'sync-publications-sdgs'`):**
  - **Scopus (`2.412` artículos evaluados → `2.325` etiquetados con ODS, `96,4 %`):** `940` vía clasificador supervisado oficial `DIMENSIONS_AI_SDG` (`category_sdg`), `745` vía `SCOPUS_AURORA_DOI` (OpenAlex Aurora/Elsevier ML `score >= 0.30`) y `640` vía `SCOPUS_ABSTRACT_ELS` (resumen + palabras clave).
  - **OJS (`1.500` artículos de las 5 revistas Unisimón → `1.500` etiquetados, `100 %`):** `73` vía `DIMENSIONS_AI_SDG`, `279` vía `SCOPUS_AURORA_DOI` y `1.148` vía `OJS_METADATA_NLP`.
  - **Pagos APC (`public.apc_payments`):** `219` artículos actualizados con `DIMENSIONS_AI_SDG`.
- **API de Interoperabilidad Metri-K (`src/lib/metrikInteropEngine.ts` + `src/app/api/v1/metrik/publications/route.ts`):**
  - Cada registro Scopus y OJS devuelve ahora `sdg_goals`, `sdg_labels`, `sdg_source` y `sdg_details`.
  - Nuevo parámetro de filtro `?sdg=` (ej. `?sdg=3` o `?sdg=3,4`) y matriz agregada `summary.sdg_breakdown` (17 ODS con conteos Scopus, citas Scopus y conteos OJS) + `summary.sdg_provenance`.

#### Hardening de Seguridad y Optimización de Recursos (Auditoría Sharon: `/api/books-catalog`, WebSocket `/api/notifications` y Expiración de Sesión)
1. **Blindaje de `GET /api/books-catalog` (`src/app/api/books-catalog/route.ts` + `src/app/books/page.tsx`):**
   - Bloqueo explícito (`403`) de acceso directo pegando la URL en el navegador (`sec-fetch-dest === 'document'` / ausencia de encabezado interno `X-SIGED-Client: books-ui`).
   - Validación estricta de usuario activo (`resolveServerCaller()`) y permiso RBAC explícito sobre `books` (`roleHasModuleAccess(caller.role, 'books')`), redacción automática de campos contables DataWave (`final_cost`, `estimated_cost`, `purchase_order_number`) para todo rol sin acceso a `finances`, y cabeceras `Cache-Control: private, no-store, no-cache, must-revalidate`.
2. **Notificaciones por WebSocket Puro sin *Polling* Repetitivo (`enable_app_notifications_realtime_ws_v1` + `src/components/NotificationBellBar.tsx`):**
   - Habilitada replicación lógica en vivo `ALTER PUBLICATION supabase_realtime ADD TABLE public.app_notifications` (`REPLICA IDENTITY FULL`) con política RLS `SELECT` evaluada sobre `auth.jwt()` para que el WebSocket `wss://.../realtime/v1/websocket` entregue eventos `INSERT` / `UPDATE` / `DELETE` directamente en memoria del cliente.
   - Eliminado el `setInterval` constante de `45s` hacia `GET /api/notifications` (cero llamadas repetidas mientras el WebSocket está `SUBSCRIBED` o cuando la pestaña está oculta `visibilityState === 'hidden'`), y aplicado *cooldown* de `30 min` en `sessionStorage` sobre `sync_sla_alerts`.
3. **Cierre Automático de Sesión por Inactividad (`45 min`) y Jornada Continua (`10 h` máx. — `src/lib/sessionTimeoutPolicy.ts`, `src/contexts/AuthContext.tsx`, `src/lib/supabase/middleware.ts`, `src/app/login/page.tsx`):**
   - Aviso preventivo Metri-K `2 minutos` antes de expirar por inactividad y desconexión automática de WebSockets + `signOut()` al cumplir `45 min` sin interacción o `10 h` desde el inicio de sesión (impidiendo que ninguna sesión permanezca abierta de un día para otro), reforzado también en el Middleware de servidor mediante la cookie `siged_last_active`.

#### Copiloto Ejecutivo 360° Privado Exclusivo para Jefatura (`jorge.navarro@unisimon.edu.co`)
- **Restricción exclusiva en UI y servidor (`src/components/AppShell.tsx` y `src/app/api/ai-chat/route.ts`):**
  - El widget flotante y el endpoint `POST /api/ai-chat` ahora son exclusivos para la cuenta activa `jorge.navarro@unisimon.edu.co` (`role === 'admin'`), respondiendo `403` a cualquier otro usuario o rol.
- **Conexión de 10 herramientas de consulta 360° agregadas en servidor (`src/app/api/ai-chat/route.ts` y `src/components/AIChatWidget.tsx`):**
  - Conectados en tiempo real: `query_certificates` (los 8 productos Minciencias 2024, estados `en_firma`, `expedido`, `observado` y códigos `USB-YYYY-XXXXXX`), `query_scopus_and_sdgs` (2.412+ artículos Scopus y 17 ODS), `query_journals` (5 revistas OJS con Google Scholar `h`/`h5` + Dimensions `FCR`/`Altmetric`), `query_books` y `query_chapters` (Cámara del Libro, Bonga, Dimensions y OC DataWave), `query_researcher_360` (ficha integral por nombre/cédula), `query_supports_and_audit` (APC, ENAGO, Compilatio, Watchlist en Dimensions y fuga `AF-ID 60026438`), `query_finances_datawave` (presupuesto y órdenes de compra del CC `340201008`) y `query_planner_tasks`, retirando `create_expense` de la antigua tabla `expenses`.

#### Compuerta Auditable de Habeas Data y Confidencialidad (`Ley 1581 de 2012` / `Decreto 1074 de 2015` / `Ley 1273 de 2009` — Modo Piloto en Perfil de Jefatura)
- **Migración SQL (`data_privacy_consents_v1`):**
  - Añadidas `privacy_policy_version` (`text`) y `privacy_accepted_at` (`timestamptz`) en `public.user_profiles`.
  - Creada tabla forense `public.data_privacy_consents` con RLS (`user_id`, `email`, `full_name`, `doc_id`, `role`, `consent_scope`, `policy_version`, `policy_sha256`, `ip_address`, `user_agent`, `accepted_at`) para cumplir el deber de prueba de la autorización (**Art. 2.2.2.25.2.5 Decreto 1074 de 2015**).
- **Motor normativo y API (`src/lib/privacyPolicyMaster.ts` + `src/app/api/privacy-consent/route.ts`):**
  - Dos alcances canónicos diferenciados (`Versión 2026.1`) alineados con la Política Oficial de la Universidad Simón Bolívar (`NIT 890.104.633-9`, `habeasdata@unisimon.edu.co`, Circular Externa 002 de 2024 SIC):
    1. `titular_y_encargado_confidencialidad` (Equipo Editorial, Directivos, Decanaturas y Aliados Metri-K/Biblioteca): autorización propia + compromiso expreso de reserva y circulación restringida (**Art. 4 lit. h Ley 1581 de 2012** y **Ley 1273 de 2009**).
    2. `titular_docente` (Docentes e Investigadores): autorización expresa e informada para trámites editoriales, bibliometría, ODS y certificados con QR.
  - Desplegado inicialmente con `PRIVACY_PILOT_ONLY_JORGE = true` para que **solo `jorge.navarro@unisimon.edu.co`** vea la compuerta bloqueante y pueda revisar ambas redacciones antes de activarlo para todos los usuarios (`PRIVACY_PILOT_ONLY_JORGE = false`).
- **UI Metri-K Mínima No Invasiva (`src/components/PrivacyConsentGateModal.tsx`, `src/components/AppShell.tsx`, `src/contexts/AuthContext.tsx`, `src/app/perfil/page.tsx`):**
  - Ventana flotante compacta (`max-w-md`) sobre la interfaz de SIGED con resumen ejecutivo de 2 líneas, casilla desmarcada por defecto (*conducta inequívoca*) y enlace desplegable **`Ver detalle completo y cláusulas`** (`showDetail` expande a `max-w-2xl` las 4 cláusulas jurídicas bajo demanda). Incluye pausa de precargas de datos hasta aceptar, conmutador piloto (`Piloto: Equipo` / `Piloto: Docente`) y botón **"Volver a ver ventana Habeas Data"** en el toast y en `/perfil?tab=seguridad`.

#### Despliegue Integral de las 6 Mejoras Estratégicas de Alto Valor Institucional
1. **Escudo Preventivo Anti-Pérdida antes de Solicitar o Aprobar APC y ENAGO (`src/lib/journalLossShield.ts`, `src/app/api/journal-shield/route.ts`, `src/components/JournalLossShieldBanner.tsx`, `src/app/solicitar/page.tsx`, `src/app/api/public/researcher-portal/route.ts`, `src/app/api/approvals-inbox/route.ts`, `src/app/aprobaciones/page.tsx`):**
   - Cruza en tiempo real ISSN, título y URL oficial de envío (`#article-journal-url`) contra Elsevier Serial Title API, `scopus_source_coverage_audit` (descontinuadas y alertas de clonación), SCImago SJR, DOAJ, predictor CSAB (`0–100`) y **Dimensions AI `FCR`** (`VERDE_SEGURA`, `AMARILLO_OBSERVACION`, `ROJO_BLOQUEO`).
   - Bloquea preventivamente pagos APC en revistas riesgosas/descontinuadas/clonadas, exige confirmación expresa en traducciones ENAGO no indexadas y muestra el semáforo directo en cada tarjeta y vista de firma de `/aprobaciones`.
2. **Cazador Global de Fuga de Filiación `USB Caracas AF-ID 60026438` → `Unisimón Colombia` en Toda la Planta Docente (`src/lib/globalAfidLeakHunter.ts`, `src/app/api/auditoria-retorno/route.ts`, `src/app/auditoria-retorno/page.tsx`):**
   - Extiende la recuperación más allá de los 17 casos APC, barriendo los `763` docentes en Elsevier Scopus (`AF-ID(60026438)` + señales Colombia y lotes `AU-ID(...)`) y Dimensions AI (`grid.441873.d` / `grid.1081854.31`), clasificando `origin_scope` (`APC_FINANCIADO` vs `PRODUCCION_SIN_APC` sin distorsionar las bolsas contables de APC).
3. **Vigía Automático Semanal de Retorno APC/ENAGO y Recordatorios en 1 Clic (`src/lib/vigiaRetornoEngine.ts`, `src/app/api/cron/vigia-retorno/route.ts`, `vercel.json`, `src/components/TranslationsBilingualAuditTab.tsx`):**
   - Cron semanal (`0 11 * * 1` en `vercel.json` + botón bajo demanda **`Ejecutar Vigía Semanal`**) que detecta automáticamente artículos APC/ENAGO recién indexados en Scopus o Dimensions, consolida su retorno y notifica por WebSocket a Jefatura y Coordinación de Proyectos.
   - Botón **`Recordar`** en 1 clic sobre casos rezagados (`apc-watchlist` y `traducciones`) que envía notificación a la campana SIGED + correo transaccional / `mailto:` prellenado con enlace directo a `/solicitar` y contador auditable `Recordado (N)`.
4. **Depuración Masiva Anti-Homónimos en los `763` Perfiles Docentes (`src/lib/docentesPurityAuditor.ts`, `src/app/api/docentes/purity-audit/route.ts`, `src/lib/unisimonProductionVerifier.ts`, `src/lib/docentesRelationalEngine.ts`, `src/app/docentes/page.tsx`):**
   - Incorpora los anclajes **Dimensions `GRID` (`grid.441873.d`, `grid.1081854.31`)**, **Scopus `AF-ID`**, **`ROR` (`02njbw696`)** y **`ORCID`** para aislar homónimos (`REJECTED_HOMONYM` / `PENDING_CONFIRMATION`), recalcular `h-index` y conteos limpios sin re-inflación `Math.max`, y exponer filtros interactivos + tarjeta `<MetrikCrossFilterCard />` de Pureza de Afiliación en `/docentes`.
5. **Pre-Validador de Alistamiento Minciencias 2024 (`0–100 %`) en Catálogo de Libros (`src/lib/booksMincienciasReadiness.ts`, `src/app/api/books-catalog/route.ts`, `src/app/books/page.tsx` + migración `legal_export_audit_and_books_minciencias_v1`):**
   - Evalúa en vivo los 6 requisitos documentales Minciencias 2024 por libro (cruzando `v_books_catalog` contra `public.certificates` expedidos y excluyendo normativamente obras `NO_ESP` / `< 49` páginas), con chips de filtro, barra `<Progress />` y lista de brechas subsanables en el `<MetrikResponsiveSheet>`.
6. **Cierre del Blindaje Legal `Ley 1581` + `Ley 1273` (`src/lib/privacyPolicyMaster.ts`, `src/lib/exportAuditClient.ts`, `src/app/api/audit-exports/route.ts`, `src/components/LegalGovernanceAdminPanel.tsx`, `src/app/settings/page.tsx` y exportadores Excel):**
   - Activada globalmente (`PRIVACY_PILOT_ONLY_JORGE = false`) la ventana mínima de Habeas Data y confidencialidad para los **17 roles**, instrumentada la bitácora inmutable de descargas `public.audit_export_logs` (`Ley 1273`) en los exportadores institucionales, e integrada en `/settings` la **Bóveda Legal (`SHA-256` + Bitácora de Descargas)** bloqueada exclusivamente para `jorge.navarro@unisimon.edu.co`.
7. **Ajuste Visual en Gráfico Benchmark de `/team` y Claridad de KPI en `/similitud` (`src/app/team/page.tsx`, `src/app/similitud/page.tsx`):**
   - Ampliado `margin.top` (`8 -> 28`) y `offset` de la etiqueta `Media (...)` en `ReferenceLine` de Recharts en `/team` para que nunca quede recortada en el borde superior del SVG.
   - Renombrado el quinto KPI de Compilatio en `/similitud` a **`Promedio Textos Sospechosos`** con subtítulo autoexplicativo **`Media global (Similitud + IA) · N docs`** y tooltip metodológico.
8. **Auditoría Forense `EID` por `EID` de los 11 `AF-ID` Temporales Hallados con Metri-K (`src/lib/globalAfidLeakHunter.ts` + `public.scopus_afid_recoveries`):**
   - Inspeccionados en `abstract/eid/{eid}?view=FULL` los `24` `EID` únicos de `125180280, 127637821, 124573030, 127821983, 124647835, 133084081, 133083788, 127579091, 133234500, 124658644, 126381455` (`132564587` está en `0` docs): **24 de 24 (100 %)** corresponden legítimamente a docentes con cédula verificada de Unisimón Colombia (`7` ya co-acreditados en `60106970`/`60112687`, `8` ya existentes en `scopus_afid_recoveries` enriquecidos con su `detected_afid`, y **`9` nuevos `EID` insertados** en `scopus_afid_recoveries`, subiendo la bandeja activa a **`69` casos**).
9. **Motor Centralizado de Formato Ejecutivo Institucional para Todos los Excel de SIGED (`src/lib/institutionalExcelStyler.ts` + 27 exportadores):**
   - Reemplazadas el 100 % de las descargas `XLSX.writeFile` / `saveAs` planas en los **27 módulos y generadores Excel** por `downloadStyledInstitutionalWorkbook` (`SpreadsheetML / OOXML` vía `pizzip`, cero dependencias nuevas y carga dinámica diferida).
   - Aplica automáticamente cabezote verde institucional Universidad Simón Bolívar (con opción `includeBanner: false` en plantillas re-importables para conservar encabezados en Fila 1), paneles inmovilizados (`Freeze Panes`), autofiltros activos, filas cebra, bordes finos, formato moneda COP/USD, miles, hipervínculos clicables automáticos (`DOI`, `EID` Scopus, URLs) y píldoras semánticas de color (`Q1–Q4`, estados y semáforos).

### 3. Actualización Oficial del Isotipo Editorial-Digital de SIGED (`2026-12-10` — **Opción D Aplicada**)
- **Contexto y decisión implementada:** Para eliminar cualquier pareidolia botánica del isotipo anterior (5 hojas en abanico radial) y reflejar que las revistas científicas de Unisimón son **100 % digitales** y la mayoría de los libros también, se adoptó e implementó la **`Opción D` (*Portal E-Book / Tablet Editorial + Libro Abierto y Píxeles de Ciencia Abierta*)** con trazos vectoriales puros (`fill` cerrados sin dependencia de `stroke`, legibles desde `16×16 px` hasta alta resolución) en la paleta institucional (`#063B27`, `#FFFFFF`, `#009F97`, `#7FD5B8`).
- **Archivos actualizados:**
  1. `src/components/SigedLogo.tsx` (Menú lateral `Sidebar`, `Login` y compuerta `Habeas Data`)
  2. `public/siged-logo.svg` (Activo vectorial público y `manifest.webmanifest` PWA)
  3. `src/app/icon.svg` (Favicon vectorial dinámico de pestañas del navegador en Next.js App Router)
  4. `docs/LOGO-MANIFEST.md` (conservando intactos `0 files changed` en `public/boletin/*`, `public/downloads/*`, `public/editors-school/*`, `public/jornadas/*` y `src/app/favicon.ico`).

### 4. Tema Claro Predeterminado para Todos los Usuarios + Conmutador Libre Claro / Oscuro (`2026-12-10`)
- **Causa raíz corregida:** En `@juanarenas31/metrik-ui`, `<Toaster />` invocaba internamente `useTheme("system")`, guardando `localStorage["metrik-theme"] = "system"` y activando automáticamente `.dark` en `<html>` a cualquier usuario cuyo Windows/Mac/celular tuviera modo oscuro en el sistema operativo (además de que Tailwind v4 sin `@custom-variant dark` evalúa `dark:*` por `@media (prefers-color-scheme: dark)`).
- **Solución implementada:**
  1. **Script síncrono anti-parpadeo en `<head>` (`src/app/layout.tsx`) + `@custom-variant dark (&:where(.dark, .dark *));` (`src/app/metrik-tailwind.css`) + motor `src/lib/sigedTheme.ts` (`useSigedTheme`):**
     - Fija **`Tema Claro` (`light`) como predeterminado universal para el 100 % de los usuarios** (migrando incluso navegadores donde `metrik-theme` había quedado en `"system"`), salvo cuando el usuario elija explícitamente `Tema Oscuro` (`siged-theme-preference = 'dark'`).
     - Sincroniza en `0 ms` `<html class="light|dark">`, `color-scheme`, `localStorage['metrik-theme']` y `<Toaster theme={theme} />` en `MetrikPageShell`.
  2. **Controles de cambio Claro / Oscuro a 1 clic en toda la aplicación:**
     - Botón de luna/sol en la barra superior global (`src/components/NotificationBellBar.tsx`) + opción dentro del menú desplegable de perfil superior.
     - Opción en el menú de usuario del panel lateral (`src/components/Sidebar.tsx`).
     - Botón superior derecho en la pantalla de ingreso (`src/app/login/page.tsx`) y botón rápido en el pie de `Ctrl + K` (`src/components/GlobalCommandPalette.tsx`).
     - Tarjeta interactiva **"Tema visual de la plataforma (`Tema Claro` predeterminado / `Tema Oscuro`)"** en `Mi Perfil` (`src/app/perfil/page.tsx`, pestaña `3. Contraseña y Accesos`).

### 5. Pendiente Abierto para Retomar Mañana (`2026-12-11`) — Auditoría de Permisos de Registro (`APC`, `Traducción` y `Similitud`) en Danilo y Todo el Equipo
- **Requerimiento reportado por Jorge:** *"Revisé el perfil de Danilo y no le aparece la opción de registrar pago APC, ni traducción ni similitud; revisa si también ocurre en los otros perfiles del grupo"* (pospuesto por Jorge: *"lo miramos mañana"*).
- **Hallazgos forenses exactos ya diagnosticados (listos para corregir apenas Jorge confirme alcance):**
  1. **Ventanilla de Solicitudes (`/solicitar`: Similitud, Traducción, Pago APC) oculta en `Sidebar` y `Mi Panel 360°` para TODO el equipo operativo:**
     - Aunque `src/lib/roleAccessMatrix.ts` asigna `solicitar: 'full'` a `editor_revista` (**Danilo Valenzuela, Alejandro Corrales, Heidy Borja, Jair Padilla, Wendy Almendrales, Sede Cúcuta**), `editor_libros` (**Yessica Muñoz**), `admin_ojs` (**Sharon Benítez**) y `asistente` (**Juan Fernando Piñerez**), en `src/components/Sidebar.tsx` (`líneas 206 y 368–377`) el ítem `Ventanilla Docente (/solicitar)` tiene `dualDocenteOnly: true` restringido solo a `editor_jefe | director | vicerrector`, ocultándoles por completo los accesos rápidos para radicar Similitud, Traducción o Pago APC (y en `src/app/mi-panel/page.tsx` la vista `mode === 'team'` tampoco muestra accesos rápidos de radicación).
  2. **Bloqueos `HTTP 403` ocultos en Backend para el equipo:**
     - En `src/app/api/cloud-store/route.ts` (`líneas 17–18`) y `src/app/api/articles/route.ts` (`línea 79`), `READ_ROLES_BY_MODULE.apc` y `READ_ROLES_BY_MODULE.traducciones` solo incluían `['admin', 'vicerrector', 'director', 'coord_proyectos']`, devolviendo `403` a `editor_revista` (Danilo, Alejandro, Heidy, Jair, Wendy) y `editor_libros` (Yessica) al abrir `/apc` y `/traducciones`.
     - En `src/app/api/articles/route.ts` (`línea 35`) y `src/app/articulos/page.tsx` (`línea 2742`), `ARTICLES_STAFF_ROLES` y `canPublicationsEdit` omitían `'admin_ojs'` (Sharon Benítez) pese a tener `articulos: 'full'`.
  3. **Definición pendiente con Jorge mañana al iniciar:**
     - Confirmar si para **Danilo y los gestores de facultad (`Yessica, Alejandro, Heidy, Jair, Wendy, Sede Cúcuta`)** —y para **Sharon / Juan Fernando**— desea:
       - **(A)** Habilitarles la radicación de solicitudes por Ventanilla/Expedientes (con flujo de VoBo) + creación directa en Similitud y lectura real en `/apc` y `/traducciones` (manteniendo giros contables finales en Jorge y Fernando Peñaranda), **o**
       - **(B)** Habilitarles también `+ Registrar Pago APC` directo en `/apc` y `+ Nuevo Encargo` directo en `/traducciones` (reservando `Ajustar Bolsa` / `Registrar Depósito` exclusivamente a Jorge y Fernando).

### 6. Perfil `investigador` + Acceso Exclusivo Sin Precios a 2 Pestañas de `/auditoria-retorno` para **Mario Alfonso Bonfante Aldana** y Blindaje Financiero por Artículo (`2026-12-14`)
- **Cuenta activa en Supabase (`auth.users`, `public.user_profiles` y `public.researchers`):**
  - **Titular:** `Mario Alfonso Bonfante Aldana` (*Director de Biblioteca · Líder de Normalización Institucional ante Scopus*).
  - **Credenciales de acceso:** `73193163`, `mario.bonfante` o `mario.bonfante@unisimon.edu.co` · **Contraseña inicial:** `73193163`.
  - **Perfil base:** `investigador` (`accountKind: "docente"`, aterriza en `/mi-panel` con las vistas estándar de investigador: *Mi Producción 360°*, *Mi Perfil y Foto*, *Mis Solicitudes en Curso*, *Solicitar Servicios* y *Ayuda*; **sin acceso** a *Dashboard*, *Planificador*, *Libros*, *Revistas*, *Producción Scopus*, *Políticas* ni *Jornadas*).
- **Único módulo adicional habilitado para Mario Bonfante (`isMarioBonfanteScopusAuditor` en `src/lib/roleAccessMatrix.ts`, `src/components/Sidebar.tsx`, `src/lib/mobileDockCatalog.ts`, `src/app/api/auditoria-retorno/route.ts` y `src/app/auditoria-retorno/page.tsx`):**
  - En su menú lateral de investigador aparece una sección dedicada **`Auditoría y Retorno`** con únicamente dos accesos sincronizados por URL (`?tab=`):
    1. **`Recuperación AF-ID`** (`/auditoria-retorno?tab=afid`)
    2. **`APC No Indexados`** (`/auditoria-retorno?tab=apc-watchlist`)
  - Se ocultan y excluyen en servidor y cliente las demás pestañas (`resumen`, `traducciones`, `historico-descontinuadas`), la tira superior patrimonial y el botón `Exportar Excel Integral`.
  - Puede gestionar estados y tickets Elsevier (`update_afid_recovery`), verificar `AF-ID` en vivo (`verify_live_afid`), ejecutar `Cazar Fugas Planta Docente` (`hunt_global_afid_leaks`), descargar el **Paquete Masivo Institucional Elsevier (`.xlsx` + Carta EN firmada a su nombre)**, cruzar con **Dimensions AI** (`sync_dimensions_audit`) y actualizar seguimiento/DOI en `apc-watchlist` (`update_apc_watchlist_case`).
- **Blindaje estricto de confidencialidad financiera por artículo (`canViewProfessorFinancialInvestment` — solo 4 cuentas autorizadas):**
  - La inversión financiera individual por artículo o docente (`$ COP` / `$ USD`) quedó restringida **exclusivamente** a:
    1. `jorge.navarro@unisimon.edu.co` (Jorge Armando Navarro Beltrán — Jefe Depto. Publicaciones)
    2. `luis.ortizo@unisimon.edu.co` (Dr. Luis Eduardo Ortiz Ospino — Vicerrector de Investigación)
    3. `nataly.galan@unisimon.edu.co` (Dra. Nataly Julieth Galán Freyle — Directora de Investigación)
    4. `fernando.penaranda@unisimon.edu.co` (Fernando Alberto Peñaranda — Coordinador de Proyectos APC y Traducciones ENAGO)
  - Para Mario Bonfante (cuyo perfil Scopus `AU-ID 57192267481` + ORCID `0000-0001-5852-5051` + OpenAlex `A5052118856` también quedó sincronizado en vivo en Supabase) y cualquier usuario fuera de esas 4 cuentas: `GET /api/auditoria-retorno` redacta en `0` todos los campos `*COP` / `*USD` y reordena por vigencia/citas/conteo (sin revelar ranking de pagos), la UI elimina columnas `Monto Pagado`, `Inversión Acumulada`, cajas `Desembolso APC` y cifras monetarias en KPIs, `GET /api/scopus-catalog` + `/scopus` ocultan `apc_paid_cop`, `metrikInteropEngine.ts` excluye montos unitarios por artículo, y para el perfil `director` de Ing. Ivon Romero (`ivon.romero@unisimon.edu.co`) quedan ocultos y bloqueados `Dashboard`, `Docentes 360° (Gastos)`, `Similitud Compilatio`, `Traducciones`, `Pagos APC` y `Finanzas`, conservando **`Auditoría y Retorno`** en el mismo modo de 2 pestañas sin precios (`tab=afid` y `tab=apc-watchlist`) que Mario Bonfante.

### 7. Arquitectura Limpia de Portal del Investigador (`Opción A`: `1 URL = 1 Destino Real`, Cero Redundancia en `Sidebar` y `/solicitar` — `2026-12-14`)
- **Problema UX/IA resuelto (`ISO 9241-110/125`, Ley de Hick y `WCAG 2.2 SC 3.2.3`):** El menú lateral del investigador (`DOCENTE_NAV_ITEMS`) mostraba 7 enlaces distintos que abrían exactamente la misma ruta `/solicitar` mientras la página renderizaba al mismo tiempo las 4 tarjetas KPI de trámites, 8 tarjetas de servicio (incluyendo duplicados de *Evaluar Revista* y *Certificados Minciencias*) y el formulario activo, sin diferenciar visualmente **Mis Solicitudes en Curso** (`/solicitar?servicio=mis-tramites`) de **Ventanilla de Servicios** (`/solicitar`).
- **Solución implementada y verificada (`tsc --noEmit` = `0`, `eslint` = `0`):**
  1. **`src/components/Sidebar.tsx` + `src/lib/useUrlSyncedState.ts`:**
     - `DOCENTE_NAV_ITEMS` consolidado en destinos reales únicos: **`Mi Espacio Docente`** (*Mi Producción 360°* `/mi-panel`, *Mis Solicitudes en Curso* `/solicitar?servicio=mis-tramites`, *Ventanilla de Servicios* `/solicitar`, *Verificador de Revistas* `/verificar-revista`, *Certificados y Avales* `/solicitar-certificado`), **`Auditoría Scopus`** (**1 único enlace `Auditoría y Retorno` `/auditoria-retorno`**, exclusivo para Mario Bonfante, navegando internamente entre sus 2 pestañas *Recuperación AF-ID* y *APC No Indexados* bajo el título *Auditoría y Retorno Scopus*) y **`Soporte y Metodología`** (*Ayuda, Metodología y FAQ* `/ayuda`).
     - **Desduplicación ergonómica del Perfil (`Opción 1` — Ley de Jakob / NN/g + Zona del Pular de Steven Hoober):** eliminado `Mi Perfil y Foto` de la lista lateral de módulos (`DOCENTE_NAV_ITEMS` y `NAV_ITEMS`) y oculto en escritorio (`md:hidden`, `>= 768px`) el bloque inferior del `Sidebar`, dejando en computador **un único menú de perfil arriba a la derecha** (`NotificationBellBar.tsx`, enriquecido con el cargo institucional y el disparador directo del modal `Cambiar contraseña`) mientras en celular (`< 768px`) se conserva además en la base del cajón `Menú` al alcance del pulgar.
     - Renombrado institucional transversal de `/verificar-revista`: **`Verificador de Revistas`** en el menú lateral (`Sidebar`, barra móvil y botones cortos) y **`Verificador de Revistas Científicas`** en la cabecera del módulo y `Ctrl+K`, alineado con el instrumento oficial de Unisimón (*Lista de Verificación: Idoneidad Editorial de Revistas — Protocolo para la verificación de reputación e idoneidad de revistas científicas y la detección de malas prácticas editoriales*).
     - **Restricción de gobernanza en `/verificar-revista` (`canViewPredictiveJournalRadar` en `src/lib/roleAccessMatrix.ts`):** ocultada para perfiles docentes (`investigador`, `mentor`, `editor_jefe`, `decano_facultad`) y consultas sin sesión la pestaña **`Radar Portafolio Activo Unisimón`** (`?tab=radar-activas`, con redirección limpia a `evaluador` si ingresan por URL), así como el bloque del *Índice Predictivo de Riesgo CSAB (`0–100`)* y la hoja `1_Radar_Revistas_Activas` del Excel (dejando a los profesores únicamente el Verificador de Idoneidad aprobado y el catálogo oficial de revistas descontinuadas, mientras Vicerrectoría, Dirección, Publicaciones y Metri-K conservan la vista completa).
     - Resaltado activo mutuamente excluyente entre `/solicitar?servicio=mis-tramites` y `/solicitar`.
  2. **`src/app/solicitar/page.tsx` + `src/app/mi-panel/page.tsx`:**
     - Lectura reactiva directa de `useSearchParams()` bajo `<Suspense>` + estado optimista acoplado a `router.replace(..., { scroll: false })` para sincronización instantánea en `0 ms` al alternar entre menú lateral y botones internos (con URL explícita en los 6 servicios, incluyendo `/solicitar?servicio=similitud` para Revisión de Similitud, y redirección de `?servicio=revista` heredado hacia `/verificar-revista`).
     - **Vista enfocada `Mis Solicitudes en Curso` (`?servicio=mis-tramites`):** muestra cabecera propia con botón primario `Nueva solicitud`, la tira de 4 KPIs de conteo, la franja de identidad docente y las 4 pestañas de seguimiento (*Artículos*, *Mentorías*, *Libros OMP* y *Certificados*), **sin** mostrar la cuadrícula de radicación ni formularios.
     - **Vista enfocada `Ventanilla de Servicios` (`/solicitar`):** muestra cabecera `6 Servicios en Línea` con acceso rápido `Mis solicitudes (N)`, la franja de identidad docente, una cuadrícula limpia `3×2` con **solo los 6 flujos reales de radicación en línea** (`01 Revisión de Similitud`, `02 Traducción y Estilo`, `03 Pago de APC`, `04 Notificar Publicación`, `05 Agendar Mentoría`, `06 Postular Libro / Cap.`) y el formulario activo, eliminando botones/tarjetas duplicadas de *Evaluar Revista* y *Certificados*.
  3. **Gobernanza Exclusiva sobre Reportes Docentes `«No es mía»` (`PENDING_EXCLUSION` — validación única por `jorge.navarro@unisimon.edu.co`):**
     - Migración aplicada en Supabase (`allow_pending_exclusion_curation_decision`) habilitando `decision = 'PENDING_EXCLUSION'` en `public.researcher_production_curation`.
     - Cuando cualquier docente o investigador (incluido Mario Bonfante) pulsa **`No es mía`** en `Mi Panel 360°` o en `DocenteFirstLoginWizard`, se abre un diálogo de confirmación con selección de motivo (*Homonimia*, *No coautor*, *Otra institución*), la obra **permanece visible y contabilizada** con etiqueta **`En validación Admin`** (con opción de *Cancelar* si fue un clic accidental) y se emite notificación en tiempo real **exclusivamente a `jorge.navarro@unisimon.edu.co`**.
     - Integrado el tipo `CURACION_OBRA_DOCENTE` en `/api/approvals-inbox` y `/aprobaciones` (**visible y accionable únicamente para `role === 'admin' / jorge.navarro@unisimon.edu.co`**), así como botones directos `Aprobar retiro` / `Conservar` al inspeccionar la ficha del docente en `/mi-panel?inspectDocId=...`, notificando al docente una vez resuelto.
  4. **Soporte Multi-Perfil `Scopus Author ID(s)` en `Mi Perfil` (`src/app/perfil/page.tsx`, `src/app/api/profile/route.ts`, `src/lib/unisimonProductionVerifier.ts`, `src/app/api/scopus-author/route.ts`):**
     - Nuevo extractor canónico `extractScopusAuthorIds` que separa códigos múltiples por coma/espacio o extrae `authorId=...` desde URLs completas de Scopus (`scopus.com/authid/detail.uri?authorId=...`), evitando cualquier concatenación accidental de dígitos.
     - En `/perfil?tab=redes`, reemplazado el campo simple por un gestor interactivo de múltiples **`Scopus Author ID(s)`** con píldoras individuales, designación de `Principal`, enlaces directos de verificación en Scopus, enlace al *Scopus Author Feedback Wizard* cuando hay `> 1` ID, y sincronización bidireccional tanto con `user_profiles.scopus_author_id` como con `researchers.scopus_author_id` + `researchers.scopus_author_ids` (`text[]`).

---

## Sesión: 2026-12-14 (Noche) — Equipo: Portátil Mac (`joarnabe`)

### 1. Circuito Cerrado de Devolución Subsanable, Rechazo Motivado y Reenvío en Certificados, Aprobaciones, Artículos, Similitud y Portal Docente

Se auditaron y cerraron de extremo a extremo (`tsc --noEmit` = `0`, `eslint` = `0`) los **3 escenarios de devolución/observación, rechazo y subsanación** conversados en la jornada:

#### A. Escenario 1 — Certificados Minciencias (`Lizyany Coronado ↔ Jefatura / Edición de Libros` — `/certificates`, `CertificateForm` y `/api/certificates/observe`)
- **Nuevo endpoint `POST /api/certificates/observe` (`src/app/api/certificates/observe/route.ts`):**
  - `action: 'observe'`: exige motivo obligatorio (`>= 4` caracteres), respeta estrictamente el CHECK constraint PostgreSQL `certificates_status_check` (`status = 'solicitado'` + `generated_data.workflow_status = 'observado'` o `status = 'rechazado'`), registra `observed_by`, `observed_at` y `observation_history`, sincroniza hermanos no firmados en paquetes dobles si aplica y **emite notificación inmediata en campana + correo a `jorge.navarro@unisimon.edu.co` (`admin`) y a `editor_libros`**.
  - `action: 'resubmit_to_sign'`: archiva la observación anterior en `observation_history` (`kind: 'SUBSANADO'`), limpia `review_notes`, restaura `workflow_status` a `'en_firma'` o `'generado'`, guarda `resolution_note` (*qué se corrigió*) y **notifica de inmediato a `lizyany.coronado@unisimon.edu.co` (`gestor_firmas`)** para que firme la versión corregida.
- **Corrección asistida sin duplicar paquetes dobles (`src/components/CertificateForm.tsx`, `src/app/certificates/page.tsx`, `src/app/api/certificates/sign/route.ts`):**
  - Al abrir **`Corregir y Reenviar`** sobre un certificado observado, el asistente abre directamente en el **Paso 3 (`Datos del Certificado`)** con el checklist precargado, muestra arriba un `<Alert tone="warning">` con la observación exacta de Liz y habilita el campo **`Nota de corrección realizada`** (que luego Liz visualiza como `Subsanado: ...` en Bandeja y en `Firma Vicerrectoría`).
  - Normalizado `request_channel` a `'correo' | 'formulario'` respetando `certificates_request_channel_check`, corregida la duplicación del 2.º certificado al re-proyectar paquetes dobles (`LIB` / `CAP_LIB` actualizan su hermano por `batch_group_id` en vez de insertar duplicado), y añadida notificación al docente también al firmar desde el visor en vivo (`POST /api/certificates/sign`).

#### B. Escenario 2 — Decisiones Ejecutivas de Dirección (`Dra. Nataly Galán`), Proyectos (`Fernando Peñaranda`) y Vicerrectoría (`Dr. Luis Ortiz` / `Liz`) en `/aprobaciones` y `/articulos`
- **Separación explícita entre `Devolver para subsanar` (`DEVOLVER`) vs. `Rechazar definitivamente` (`RECHAZAR`) con motivo obligatorio (`>= 4` caracteres):**
  - En `/aprobaciones` (`src/app/aprobaciones/page.tsx`), se reemplazó el botón de observación muda en 1 clic por un `<Dialog>` accesible Metri-K con selector de disposición (`Devolver para subsanar / corregir` vs. `Rechazar definitivamente`), motivo obligatorio y vista previa de destinatarios notificados.
  - En `/api/approvals-inbox` y `/api/articles`, se corrigieron todos los bugs de enrutamiento de notificaciones:
    - Cuando **Dirección no aprueba un APC**, ya **no** notifica por error a Lizyany Coronado; ahora notifica con el motivo exacto a **Jorge Navarro (`admin`), Fernando Peñaranda (`coord_proyectos`), el profesional asignado de facultad y el docente** (sanitizando `0` cifras en COP/USD para docentes y roles sin acceso financiero).
    - Cuando **Proyectos devuelve un APC** por factura/banco, ya **no** notifica a Dirección como verificado; notifica al docente, al profesional enlace y a Jefatura.
    - Cuando **Vicerrectoría devuelve o rechaza un APC**, se eliminó el texto erróneo *"Habilitado para giro en Tesorería"* y se notifica a Jefatura, Proyectos, Dirección, profesional enlace y docente.
  - Al corregir y re-escalar una cotización ENAGO o un trámite APC, las decisiones negativas previas se archivan automáticamente en `decisionHistory` y se limpian las banderas rojas obsoletas.

#### C. Escenario 3 — Devolución / Rechazo Operativo del Equipo de Publicaciones (`Similitud`, `Traducción`, `APC`) y Subsanación en 1 Clic en el Portal Docente (`/solicitar`)
- **Nuevos estados y capacidades operativas (`src/lib/articlesTypesAndConstants.ts`, `src/app/api/articles/route.ts`, `src/app/articulos/page.tsx`, `src/app/similitud/page.tsx`):**
  - **Similitud sin quemar intentos (`return_or_reject_similarity` → `DEVUELTO_FORMAL` / `RECHAZADO_PUBLICACIONES`):** Si el docente adjuntó un PDF escaneado ilegible, archivo equivocado o incumple requisitos formales, el profesional puede devolverlo **sin consumirle 1 de sus 3 intentos Compilatio** (retirando el slot pendiente no evaluado). Cuando sí evalúa `% > 20`, se exigen observaciones obligatorias y se incluyen en la notificación al autor.
  - **Traducción ENAGO en Publicaciones (`translation_publications_review` → `DEVUELTA_CORRECCION` / `RECHAZADA_PUBLICACIONES`):** Nuevo control en Paso 1 de Traducción dentro de `/articulos` para que el equipo pueda devolver al docente para subsanar o rechazar motivadamente antes de cotizar `INQ`.
  - **APC y Vicerrectoría/Proyectos en `/articulos`:** Habilitadas las opciones `Devolver para subsanar` vs. `Rechazar definitivamente` con motivo obligatorio en los 4 pasos tanto en el Drawer como en la pestaña `Firmas y Avales`.
- **Visibilidad completa y reenvío sin atascos para el investigador (`src/app/solicitar/page.tsx`, `src/components/ResearcherPortalWorkspace.tsx`, `src/app/api/public/researcher-portal/route.ts`, `src/app/api/docente-services/route.ts`):**
  - En **`Mis Solicitudes en Curso` (`/solicitar?servicio=mis-tramites`)**, el docente ahora ve alerta superior de trámites por subsanar, el **motivo exacto** escrito por el gestor o Dirección debajo de los badges y en la ficha lateral (junto al enlace al PDF de Compilatio y observaciones de certificados), y el botón directo **`Subsanar y reenviar`**.
  - Corregido `activateServiceForOperativeArticle`: prioriza `primarySubsanarServiceKey` para abrir directamente el formulario del servicio observado con el expediente `op:<id>` precargado (en lugar de saltar por error a *Notificar Publicación*), bloquea reactivaciones sobre rechazos definitivos (`HTTP 400` + aviso en UI) y **notifica en tiempo real al profesional asignado de Publicaciones** (y a Proyectos en APC/Traducción) apenas el docente envía la subsanación.

#### D. Trazabilidad y Bitácora Inmutable 100 % Visible en Certificados, Aprobaciones y Portal Docente
- **Motor y Visor de Bitácora en Certificados (`src/lib/certificateHistory.ts`, `src/app/certificates/page.tsx`, `src/app/api/public/certificate-request/route.ts`, `src/app/api/certificates/observe/route.ts`, `src/app/api/certificates/sign/route.ts`, `src/app/api/certificates/upload/route.ts`, `src/components/CertificateForm.tsx`):**
  - Registro automático de cada hito en `generated_data.workflow_history` (`SOLICITADO`, `PROYECTADO`, `EN_FIRMA`, `OBSERVADO`, `SUBSANADO`, `EXPEDIDO`, `ENTREGADO`, `RECHAZADO`, `ESTADO`) en todas las vías (radicación pública, proyección, observaciones, subsanaciones, firma en visor, carga de PDF firmado, carga en lote y cambios de estado como `Marcar Entregado`), con síntesis retrocompatible para todos los certificados históricos.
  - Nuevo botón **`Bitácora (N)`** y visor `<MetrikResponsiveSheet>` tanto en **Bandeja General** como en **Firma Vicerrectoría** (`/certificates`), mostrando el conteo de devoluciones/subsanaciones y la línea de tiempo completa.
- **Antecedentes de Subsanación y Bitácora en `/aprobaciones` (`src/app/api/approvals-inbox/route.ts`, `src/app/aprobaciones/page.tsx`):**
  - Cuando un trámite (`ENAGO`, `APC` o `Certificado`) regresa corregido tras una observación previa, las tarjetas muestran el badge **`Subsanado · Reenvío #N`** y el visor despliega arriba un `<Alert tone="info">` (**"Trámite subsanado tras observación previa"** con qué se observó y cómo se corrigió), seguido del bloque colapsable **`Bitácora e historial del trámite (N)`**.
- **Línea de Tiempo Sin Recortes en el Portal Docente (`src/app/solicitar/page.tsx`, `src/app/api/docente-services/route.ts`):**
  - Eliminado el corte `.slice(0, 5)` en la `Ficha` de Artículos: ahora muestra el **100 % de `auditTrail`** con filtro rápido por etapa (`Todos · Similitud · ENAGO · APC · Publicación · Expediente`), historial de títulos (`titleHistory`) y sanitización financiera/de correos internos, además de un nuevo botón **`Bitácora`** para consultar la línea de tiempo completa de sus **Certificados**.

### 2. Archivos Creados y Modificados en esta Sesión
- **Creados:**
  - `src/app/api/certificates/observe/route.ts`
  - `src/lib/certificateHistory.ts`
- **Modificados:**
  - `src/lib/articlesTypesAndConstants.ts`
  - `src/lib/slaAndEvaluationEngine.ts`
  - `src/lib/articlesCloudStore.ts`
  - `src/app/api/public/certificate-request/route.ts`
  - `src/app/api/certificates/sign/route.ts`
  - `src/app/api/certificates/upload/route.ts`
  - `src/components/CertificateForm.tsx`
  - `src/app/certificates/page.tsx`
  - `src/app/api/approvals-inbox/route.ts`
  - `src/app/api/articles/route.ts`
  - `src/app/api/public/researcher-portal/route.ts`
  - `src/app/api/docente-services/route.ts`
  - `src/app/aprobaciones/page.tsx`
  - `src/app/similitud/page.tsx`
  - `src/app/articulos/page.tsx`
  - `src/app/solicitar/page.tsx`
  - `src/components/ResearcherPortalWorkspace.tsx`
  - `docs/BITACORA-ENTRE-EQUIPOS.md`

### 3. Pendientes Abiertos para Siguiente Sesión
1. ~~**Permisos operativos de Danilo Valenzuela y el equipo (`APC`, `Traducción` y `Similitud`):**~~ **Resuelto en sesión `2026-12-15` (PC Oficina).**
2. **Insumos Estratégicos Consortia S.A.S. (`Consorcio Colombia` Acuerdos Transformativos *Read & Publish* + `Consortia Papyrus` Dataverse `papyrus-datos.co`):**
   - En `public.apc_payments` (`2024–2026`), Unisimón desembolsó **\$310,6 M COP** (47 pagos) en editoriales del ecosistema Consorcio Colombia concentrados en revistas **Gold OA puras excluidas del paquete básico híbrido** (*Scientific Reports* \$86,8 M, *BMC/Discover* \$97,5 M, *Dove/Cogent* \$64,2 M, *Elsevier Gold OA* \$47,6 M). Queda listo para decidir si integramos el **Detector de Convenios *Read & Publish* (APC \$0 en híbridas vs. alerta Gold OA)** en `/verificar-revista` y `/solicitar`, y el campo opcional `dataset_doi` (*Digital Commons Data* / *Consortia Papyrus*) en `/articulos` y `/books`.

---

## Sesión: 2026-12-15 — Equipo: PC de Oficina (Windows)

### 1. Habilitación Operativa Integral para Danilo Valenzuela y Equipo de Gestores/Mentores (`Similitud`, `Traducción ENAGO`, `Pago APC` y `Mentorías`) con Blindaje Financiero Estricto de 4 Cuentas

Se implementó y verificó (`tsc --noEmit` = `0`, `eslint` = `0`) la arquitectura operativa aprobada para **Danilo Valenzuela** (`danilo.valenzuela@unisimon.edu.co`, `editor_revista`) y los gestores operativos del equipo (`editor_revista`, `editor_libros`, `admin_ojs`, `asistente`, `coord_libros`), permitiéndoles recibir y radicar solicitudes de sus grupos de investigación sin exponer montos de inversión financiera por artículo:

1. **Matriz RBAC y Menú Lateral (`src/lib/roleAccessMatrix.ts`, `src/components/Sidebar.tsx`, `src/lib/mobileDockCatalog.ts`):**
   - Habilitado **`Ventanilla de Servicios` (`/solicitar`)** en la sección `Artículos y Apoyos` del menú lateral para todos los roles con `hasAccess('solicitar')` (eliminando la entrada duplicada `solicitar-jefe` `dualDocenteOnly`) e incluido `/solicitar` como atajo móvil predeterminado para `editor_revista` sin revista propia (Danilo y Sede Cúcuta).
   - **Perfil individualizado único para Danilo Valenzuela (`isDaniloValenzuelaAccount` — `danilo.valenzuela@unisimon.edu.co`):** bloqueados explícitamente en `roleHasModuleAccess`, `AuthContext` (`hasAccess`, `isReadOnly`, `accessLevel`, `canEditJournal`, `allowedReportTypes`), `AppShell`, `Ctrl+K` y endpoints backend (`/api/command-center`, `/api/books-catalog`, `/api/books-20`, `/api/books-inventory`, `/api/jornadas`, `/api/cloud-store?module=editors-school`, `/api/scopus-catalog`) los **6 módulos fuera de su alcance**: **`Dashboard` (`/`)**, **`Libros` (`/books`)**, **`Revistas` (`/journals`)**, **`Jornadas de Capacitación` (`/jornadas`)**, **`Escuela de Editores` (`/editors-school`)** y **`Producción Scopus` (`/scopus`)**, además de ajustar el primer KPI de su `Mi Panel 360°` a **`Unidad / Alcance`** en lugar de *Revista a Cargo*.
   - **Módulos `Similitud Compilatio` (`/similitud`), `Traducciones` (`/traducciones`) y `Pagos APC` (`/apc`) estandarizados en modo Seguimiento y Respuesta sin precios para Danilo y el equipo operativo (`editor_revista`, `editor_libros`, `admin_ojs`, `asistente`):**
     - En **`/similitud`**, para perfiles operativos no ejecutivos (`!isExecutiveSimilitud`), se simplificó la navegación a **solo dos submenús**: **`Bandeja de Solicitudes`** (`?tab=bandeja`, pestaña predeterminada) e **`Histórico de Similitud`** (`?tab=compilatio_list`), ocultando `Analítica y Métricas` y `Asignación por Facultad` (reservadas a las 4 cuentas directivas/financieras) y dejando `Importar CSV` exclusivo para dirección y líder transversal (`asistente`).
     - Nuevo componente compartido `src/components/OperationalServiceInboxPanel.tsx` integrado como primera pestaña **`Bandeja de Solicitudes`** (`?tab=bandeja`, predeterminada para gestores/mentores y prefiltrada a *Mis solicitudes asignadas*) tanto en **`/traducciones`** (junto a **`Histórico de Traducciones`**) como en **`/apc`**, permitiendo revisar soportes, avalar la Ficha Técnica del Mentor hacia Fernando Peñaranda, devolver al profesor para subsanación o rechazar motivadamente, más seguimiento del historial `UNISIL` / artículos APC en Scopus.
     - Sanitización estricta en servidor (`GET /api/cloud-store?module=apc` y `module=traducciones`) y ocultamiento visual total de bolsas presupuestales, depósitos prepagados, TRM y columnas/KPIs en **\$ USD** y **\$ COP** para cualquier cuenta fuera de las 4 financieras autorizadas (`jorge.navarro@unisimon.edu.co`, `luis.ortizo@unisimon.edu.co`, `nataly.galan@unisimon.edu.co` y `fernando.penaranda@unisimon.edu.co`), manteniendo `/docentes` exclusivo de esas 4 cuentas.
     - En **`Histórico de Traducciones`** (`/traducciones?tab=tabla` y `GET /api/cloud-store?module=traducciones`), para todos los perfiles operativos (`!canSeeMoney`), se muestran **únicamente los encargos `UNISIL-*` gestionados efectivamente por cada miembro (`requested_by`)** (respetando que los registros históricos fueron tramitados por Jorge Navarro, Wendy Almendrales, Heidy Borja, Yessica Muñoz, Jair Padilla, etc., mientras que las nuevas solicitudes en vivo en `Bandeja de Solicitudes` se enrutan por unidad asignada y al confirmarse registran en `requested_by` al mentor que avaló la ficha).
   - Añadido `'admin_ojs'` (Sharon Benítez) a `ARTICLES_STAFF_ROLES` y `canPublicationsEdit`, y reforzado `sanitizeScientificArticleFinancials` para limpiar también `withholdingCOP` y `auditTrail[].detail`.
2. **Modo Gestor Editorial y Buscador por Nombre / Grupo en `/solicitar` (`src/app/solicitar/page.tsx`, `src/app/api/public/researcher-portal/route.ts`, `src/app/api/docente-services/route.ts`):**
   - Cuando un gestor operativo ingresa a `/solicitar`, se activa automáticamente el **Modo Gestor Editorial** permitiendo buscar a cualquier profesor por **nombre, apellido, grupo de investigación, cédula o correo `@unisimon.edu.co`** (`GET /api/public/researcher-portal?search=...`, restringido a personal interno autenticado para búsqueda nominal conforme a Ley 1581).
   - Al seleccionar al investigador, `GET /api/docente-services?docId=...&email=...` mantiene cargado su expediente completo (`articles`, `previousManuscripts`, `mentoring`, `certificates`, `bookSubmissions`) para radicar **Similitud, Traducción ENAGO, Pago APC o Mentoría** en su nombre sin sobrescribirlo con el perfil del gestor.
3. **Barra Operativa Rápida en `Mi Panel 360°` (`src/app/mi-panel/page.tsx`):**
   - Añadida en la vista `mode === 'team'` la barra de **Bandejas de Seguimiento y Respuesta · Solicitudes Asignadas** con acceso directo en 1 clic a **`Bandeja Similitud`** (`/similitud?tab=bandeja`), **`Bandeja Traducciones`** (`/traducciones?tab=bandeja`), **`Bandeja Pagos APC`** (`/apc?tab=bandeja`), **`Mentorías`** (`/mentorias`) y **`Caso especial (Ventanilla)`** (`/solicitar`).
4. **Radicación Multi-Servicio y Sanitización Visual Total en `/articulos` (`src/app/articulos/page.tsx`, `src/app/api/articles/route.ts`, `src/components/UnifiedArticleLifecycleExplorer.tsx`, `src/lib/metrikExcelExporter.ts`):**
   - Ampliado `+ Radicar Expediente` (`QuickCreateSheetContent` + `create_internal_article_request`) para elegir entre **`Revisión de Similitud`**, **`Traducción / Estilo ENAGO`** y **`Solicitud Pago APC`**, con buscador instantáneo de investigador por nombre/grupo/cédula/correo y carga opcional de soportes.
   - Separada en la pestaña `2. Traducción ENAGO` del expediente la acción **`save_translation_mentor_sheet`** (*Avalar Ficha del Mentor y Remitir a Proyectos*) para que los mentores verifiquen lineamientos y remitan a Fernando Peñaranda sin manipular ni visualizar valores en USD (`quote_translation` queda reservado a `canSeeMoney`), y sanitizada toda respuesta `POST /api/articles`.
   - Ocultadas para perfiles `!canSeeMoney` todas las columnas, KPIs, etiquetas de cabecera y columnas Excel de costos (`Costo Acumulado`, `Inversión Total`, `Inversión Traducción USD`, `Inversión APC COP`), corrigiendo además el conteo de artículos `Sin apoyo ENAGO / APC` cuando los costos vienen sanitizados en `0`.
   - En el perfil de **Danilo Valenzuela** (`isDaniloValenzuelaAccount`), `/articulos` y `UnifiedArticleLifecycleExplorer` acotan el universo exclusivamente al **`Departamento de Ciencias Sociales y Humanas`** y ocultan las gráficas de comparación multifacultad/etapa (`Concentración por Facultad Oficial`, `Flujo por Ruta de Servicios Editoriales` y `Distribución por Facultad Oficial`) y selectores de otras facultades.
   - En **`/mentorias`** (`src/app/mentorias/page.tsx` y `src/app/api/mentorias/route.ts`), el perfil de **Danilo Valenzuela** muestra y gestiona únicamente las mentorías realizadas por Danilo (`Danilo Valenzuela Luna`), ocultando las gráficas y filtros comparativos frente a otros mentores (`Acciones por Mentor` y `Adopción Plataforma Metri-K por Mentor`).

### 2. Archivos Creados y Modificados en esta Sesión
- **Creado:**
  - `src/components/OperationalServiceInboxPanel.tsx`
- **Modificados:**
  - `src/lib/roleAccessMatrix.ts`
  - `src/lib/articlesCloudStore.ts`
  - `src/lib/unisimonTeamMaster.ts`
  - `src/lib/mobileDockCatalog.ts`
  - `src/lib/metrikExcelExporter.ts`
  - `src/contexts/AuthContext.tsx`
  - `src/components/Sidebar.tsx`
  - `src/components/UnifiedArticleLifecycleExplorer.tsx`
  - `src/app/api/articles/route.ts`
  - `src/app/api/books-20/route.ts`
  - `src/app/api/books-inventory/route.ts`
  - `src/app/api/cloud-store/route.ts`
  - `src/app/api/docente-services/route.ts`
  - `src/app/api/jornadas/route.ts`
  - `src/app/api/mentorias/route.ts`
  - `src/app/api/public/researcher-portal/route.ts`
  - `src/app/api/scopus-catalog/route.ts`
  - `src/app/apc/page.tsx`
  - `src/app/articulos/page.tsx`
  - `src/app/mentorias/page.tsx`
  - `src/app/similitud/page.tsx`
  - `src/app/solicitar/page.tsx`
  - `src/app/traducciones/page.tsx`
  - `src/app/mi-panel/page.tsx`
  - `docs/BITACORA-ENTRE-EQUIPOS.md`

---

## Sesión: 2026-12-15 (Continuación) — Equipo: PC Oficina Windows (`jorge.navarro`)

### 1. Simplificación Arquitectónica Total RBAC: 16 Roles Oficiales y Cero Parches por Correo

Siguiendo la directriz de Jefatura (*"debemos trabajar es por roles... revisar toda la app si hay parches de este tipo, la idea es simplificar la app"*), se eliminó la deuda histórica del `CHECK` heredado de 6 roles en PostgreSQL y se migró toda la aplicación (Base de Datos + Núcleo RBAC + Navegación + Módulos + Rutas API + Notificaciones) a **16 roles oficiales de primera clase**, con **0 roles huérfanos** y **0 excepciones de permisos quemadas por correo personal o cédula**:

1. **Migración en Vivo en Supabase PostgreSQL (`yonklzparwtjdwzltivr` · migración `unify_16_official_rbac_roles`):**
   - Actualizada la restricción `user_profiles_role_check` y `user_profiles_app_role_check` con los **16 roles canónicos** (`DEFAULT 'investigador'`):
     `admin`, `vicerrector`, `director`, `directora_metrik`, `coord_proyectos`, `gestor_firmas`, `dir_biblioteca`, `gestor_mentoria`, `editor_libros`, `editor_revista`, `admin_ojs`, `asistente`, `editor_jefe`, `decano_facultad`, `apoyo_metrik`, `investigador`.
   - Sincronizadas las **34 cuentas existentes** en `public.user_profiles` (`role = app_role`), `auth.users` (`raw_user_meta_data` y `raw_app_meta_data`) y `public.editorial_staff`:
     - **Ing. Ivon Catherine Romero Pérez** (`ivon.romero@unisimon.edu.co`) -> `directora_metrik` (nuevo rol ejecutivo sin exposición financiera, vista de 2 pestañas `afid` + `apc-watchlist` en `/auditoria-retorno`).
     - **Mario Alfonso Bonfante Aldana** (`mario.bonfante@unisimon.edu.co`) -> `dir_biblioteca` (nuevo rol: portal docente completo + gestión activa de tickets de reclamación AF-ID/watchlist en `/auditoria-retorno` con 0 montos financieros).
     - **Danilo Valenzuela Luna** (`danilo.valenzuela@unisimon.edu.co`) -> `gestor_mentoria` (nuevo rol operativo sin precios, acotado a su unidad `canonical_faculty`, histórico propio en Traducciones UNISIL, mentorías propias en `/mentorias`, bandejas de 2 submenús en `/similitud` y `/traducciones`, y sin `dashboard`, `books`, `journals`, `jornadas`, `editors-school` ni `scopus`).
     - **Dra. Nataly Julieth Galán Freyle** (`nataly.galan@unisimon.edu.co`) -> única titular de `director` (`aprobaciones: 'full'` nativamente en matriz RBAC + acceso financiero).
     - **Dr. Luis Eduardo Ortiz Ospino** -> `vicerrector`; **Fernando Alberto Peñaranda** -> `coord_proyectos` (acceso completo a `Expedientes Artículos`, `Verificador de Revistas`, `Similitud Compilatio`, `Traducciones`, `Pagos APC`, `Auditoría y Retorno` y `Planificador`, más `docentes: 'read'` e `informes: 'read'`, **sin** `Ventanilla de Servicios` ni `Producción Scopus`); **Lizyany Coronado** -> `gestor_firmas`; **Sharon Benítez** -> `admin_ojs`; **5 Editores en Jefe** -> `editor_jefe`; **6 Decanaturas** -> `decano_facultad`; **3 Gestores Metri-K** -> `apoyo_metrik`; cuentas docentes que habían caído en `'asistente'` -> `investigador`.
     - **Nota operativa:** **Wendy Johana Almendrales Escobar** se conserva temporalmente activa como `editor_revista` (`Ciencias de la Salud`) hasta que se contrate su reemplazo oficial.
   - Actualizadas `public.current_app_role()` (leyendo `user_profiles.role` en vivo antes del JWT cacheado), `public.handle_new_user()` y **22 políticas RLS** eliminando `'coord_libros'`, `'mentor'` y correos quemados.

2. **Núcleo RBAC, Autenticación, Navegación y Notificaciones por Rol (66 archivos refactorizados):**
   - Eliminados los 4 roles huérfanos (`coord_libros`, `mentor`, `apoyo_biblioteca`, `apoyo_aliado`, conservando mapeo defensivo `normalizeAppRole` para JWT antiguos en caché) y eliminadas las funciones por persona (`isMarioBonfanteScopusAuditor`, `isDaniloValenzuelaAccount`, `isPrivacyPilotAdminEmail`).
   - Centralizadas en `src/lib/roleAccessMatrix.ts` funciones puras basadas **únicamente en `role`**: `roleHasModuleAccess`, `canViewProfessorFinancialInvestment` (`admin | vicerrector | director | coord_proyectos`), `isExecutiveSupervisorRole`, `isZeroPriceTwoTabAuditor`, `canManageScopusAfidTickets`, `isLibraryScopusDirectorRole`, `isUnitLockedOperationalRole`, `isOwnMentoringOnlyRole`, `canAccessApprovalsInbox` y `canViewPredictiveJournalRadar`.
   - `src/lib/notificationsEngine.ts` ahora resuelve destinatarios activos directamente desde `public.user_profiles` + `PUBLICACIONES_TEAM_MASTER` por `recipientRole` (`emitRoleNotifications`), eliminando todos los `recipientEmail` personales quemados en `/api/articles`, `/api/approvals-inbox`, `/api/certificates/*`, `/api/docente-services`, `/api/public/*`, `/api/cron/editorial-sync`, `/api/help-center` y `vigiaRetornoEngine.ts`.
   - Corregido también un bug de orden de Hooks React (`react-hooks/rules-of-hooks`) en `src/app/page.tsx`.
   - **Verificación:** `tsc --noEmit` = `0` errores; `eslint --max-warnings=0` = `0` errores / `0` advertencias.

### 2. Sincronización Quirúrgica y Cierre de Tesorería Pagos APC 2025–2026 (`CONTROL_PAGOS_APC_2020-2026-2_(1).xlsx` — Fernando Peñaranda)

Se auditó y sincronizó sin pérdida de enriquecimientos históricos (`scopus_eid`, `sdg_goals`, `watchlist_tracking`, `manuscript_id`) la relación oficial actualizada por Fernando Peñaranda directamente en Supabase PostgreSQL (`public.apc_payments`, `public.researchers`, `public.scopus_institutional_publications` y `public.manuscript_dossiers`):

1. **Traslado Contable por Caja a Vigencia 2026 (`apc-2025-083` — Indiana Luz Rojas Torres y equipo, factura `ijnmr_442_24`, *Iranian Journal of Nursing and Midwifery Research*, DOI `10.4103/ijnmr.ijnmr_442_24`):**
   - Autorizado en noviembre de 2025 pero pagado por Tesorería el **`2026-01-20`** por **\$2.037.750 COP**. Por directriz de Jefatura, se retiró de 2025 y quedó oficialmente como consecutivo `#1` de **2026** (eliminando el duplicado interanual; `2025` queda en **`85` registros / `83` pagados por \$750.892.117 COP** y el universo global se mantiene en **`412` registros únicos**).
2. **Conciliación Exacta al Centavo de Vigencia 2026 (`92` registros totales sobre bolsa de \$700.000.000 COP):**
   - **`86` PAGADAS reales por Tesorería (`es_proyectado = false`, `fuente_cop = 'TESORERIA_REAL'`):** **\$671.823.350 COP** (`671.823.350,48` exactos = **`95,97 %`** ejecutado), incluyendo la liquidación definitiva en noviembre/diciembre de 2026 de 13 de los 15 compromisos que figuraban proyectados (`apc-2026-077`, `079`, `080`, `082`..`091`) y el ajuste de las estimaciones TRM previas (`001..076`) al giro real en pesos reportado por Tesorería.
   - **`1` PENDIENTE DE PAGO proyectado (`es_proyectado = true`):** `apc-2026-078` (*Hernán Felipe Guillén Burgos y equipo*, *Brain Sciences*, factura `4510851`, `2.400 CHF`, proyectado **\$10.691.071 COP**), ya publicado e indexado en Scopus con filiación Unisimón (`DOI: 10.3390/brainsci16090926`, `EID: 2-s2.0-105051433235`).
   - **`1` EN REVISIÓN (`REVISAR`, \$0 COP):** `apc-2026-081` (*Gustavo José Aroca Martínez*, *Frontiers in Nephrology*, `728 USD`, nota `"ESTE PAGO APARECE EN EDITORIAL QUE YA SE HIZO"`), liberando el vínculo proyectado previo sobre `2-s2.0-85186456116`.
   - **`4` NO AVALADAS (\$0 COP):** `apc-2026-026`, `apc-2026-030`, `apc-2026-050`, `apc-2026-053`.
3. **Saneamiento Relacional de Cédula Cruzada (`Alexander De Jesús Pulido Rojano` vs. `Ronald Antonio Prieto Pulido`):**
   - Eliminado `doc_id_alt = '8540335'` que estaba mal asociado a *Ronald Antonio Prieto Pulido* (`doc_id = '450452'`), creada la ficha titular de **`Alexander De Jesús Pulido Rojano`** (`doc_id = '8540335'`, *Facultad de Ingenierías — Ingeniería Industrial*, grupo *GEMAS*, `AU-ID 56906908900` y `57209244116`, `45` artículos Scopus Unisimón, `227` citas, `h = 9`, `i10 = 8`) y reasignados sus **4 pagos APC** y expedientes (`apc-2021-033`, `apc-2025-055`, `apc-2026-016` y `apc-2026-084`), conservando `apc-2026-051` en *Ronald Antonio Prieto Pulido*.
4. **Sincronización Bidireccional en Cascada:**
   - Actualizados tanto columnas SQL como `payload` JSONB en `public.apc_payments` (para consistencia 100 % entre `/apc` vía `loadApcCloudStore` y `/auditoria-retorno`), montos `apc_paid_cop` y citas en `public.scopus_institutional_publications` (`73` de los `87` artículos pagados/comprometidos de 2026 ya en Scopus; `71` con AF-ID Unisimón) y expedientes históricos y operativos en `public.manuscript_dossiers`.
5. **Depuración de 9 Archivos JSON Semilla Heredados (`~5,48 MB` retirados de `src/lib/`):**
   - Verificado que el 100 % de las tablas en Supabase PostgreSQL son la única fuente de verdad activa y que ningún módulo o ruta de `src/` los importaba, se eliminaron del repositorio `apc-initial-data.json`, `compilatio-initial-data.json`, `editors-school-initial-data.json`, `finances-datawave-initial-data.json`, `jornadas-initial-data.json`, `scopus-benchmark.json`, `translations-initial-data.json`, `unisimon-authors-scopus.json` y `unisimon-docentes-master.json`.

### 3. Sincronización Quirúrgica de Traducciones ENAGO Cierre 2026 (`TRAD ENAGO` — Fernando Peñaranda)

Se auditó el Excel actualizado de traducciones ENAGO (`114` filas `2024–2026`) contra `public.translation_orders` y `public.translation_deposits`, preservando intactas las `246` órdenes previas conciliadas con el portal corporativo ENAGO (`UNISIL-1` a `UNISIL-436`) e incorporando los **11 nuevos registros de cierre octubre–diciembre 2026** (omitiendo la fila 106 por estar tachada `strikethrough` como primera cotización descartada de `UNISIL-437`):

1. **9 nuevos encargos completados con cargo a bolsa prepagada (`UNISIL-437` a `UNISIL-445` · \$5.430,31 USD · `57.218` palabras):**
   - **`UNISIL-437` a `UNISIL-440` (\$2.039,10 USD · `24.340` palabras):** 4 artículos editoriales entregados en octubre de 2026 para la *Revista Investigación e Innovación en Ingenierías* (*Alejandro Corrales Barrera*), clasificados automáticamente con `scopeOverride: 'PROPIA_REVISTA_OJS'` en `/auditoria-retorno`.
   - **`UNISIL-441` (\$1.102,42 USD · `8.601` palabras):** artículo editorial de la *Revista Desarrollo Gerencial* (*Yessica del Carmen Muñoz Reyes*), clasificado automáticamente como `PROPIA_REVISTA_OJS`.
   - **`UNISIL-442` a `UNISIL-445` (\$2.288,79 USD · `24.277` palabras):** 4 manuscritos docentes completados (*Mostapha Ahmad* `UNISIL-442`, *Myriam Esther Ortiz Padilla* `UNISIL-443`, *Adriana Marcela Cáceres Martelo* `UNISIL-444` y *Viviana Cervantes Atia* `UNISIL-445`), creando simultáneamente sus expedientes `HIST-2026-0700` a `HIST-2026-0703` (`TRADUCCION_ENTREGADA`) en `public.manuscript_dossiers` para continuidad inmediata en `/solicitar`.
2. **2 solicitudes en cotización / revisión (`status = 'En proceso'`, `charged_to_deposit = false`):**
   - `INQ-9152808826` (*Ingrith Dayana Rodríguez Gutiérrez*, `8.819` palabras, cotizado en **\$1.190,56 USD** sin descontar aún de bolsa hasta confirmación de código `UNISIL`).
   - `INQ-8154903526` (*Yessica del Carmen Muñoz Reyes*, recién enviada a cotización en diciembre de 2026).
3. **Saldo actualizado de la bolsa prepagada ENAGO:**
   - Total depositado (4 bolsas): **\$209.317,68 USD** · Total consumido (`257` registros históricos, `33` en vigencia 2026): **\$190.684,40 USD** · **Saldo disponible en bolsa: \$18.633,28 USD**.

### 4. Barrido Completo en Vivo contra APIs Externas (Elsevier Scopus 2026 + Dimensions AI + Vigía de Retorno + 17 ODS)

Tras cargar los cierres de APC y Traducciones ENAGO, se ejecutaron en vivo sin límite de tiempo serverless los tres motores externos de enriquecimiento sobre Supabase PostgreSQL:

1. **Catálogo Nominal Elsevier Scopus 2026 (`scopus_institutional_publications`):**
   - Descargadas **`317` publicaciones de 2026** (`14` páginas cursor `COMPLETE`), incorporando **`20` nuevos EIDs recién indexados por Elsevier** (el catálogo nominal institucional sube de `2.412` a **`2.432` publicaciones**).
2. **Dimensions AI + Vigía de Retorno Elsevier (`dimensionsEngine.ts` + `vigiaRetornoEngine.ts`):**
   - Cruzadas **`1.309` publicaciones institucionales en Dimensions AI** (`grid.441873.d` / `grid.1081854.31`) sin recorte de `25 s`, enriqueciendo `28` casos en Watchlist APC y `5` en Traducciones ENAGO con métricas Dimensions/Altmetric/FCR.
   - Verificados **`33` DOIs en vivo ante Elsevier Scopus** y consolidados automáticamente **`2` pagos APC adicionales** que ya aparecieron indexados con `AF-ID` Unisimón (en 2026 quedan **`74` de `87` artículos APC ya en Scopus** — `72` con `AF-ID` Unisimón confirmado y solo `13` giros recientes en ventana normal de ingesta editorial).
3. **Clasificación Multi-Fuente de los 17 ODS (`sdgAndCnaEngine.ts` + `publicationsSdgEnricher.ts`):**
   - Cruzados `1.652` registros con **Dimensions AI SDG** y `327` nuevos DOIs con **OpenAlex Aurora ML** + resúmenes Elsevier: **`2.344` de `2.432` artículos Scopus** (`950` Dimensions + `752` Aurora + `642` Elsevier Abstract), **`81` de `87` pagos APC 2026** y **`1.517` de `1.517` artículos OJS (`100 %`)** quedaron con ODS actualizados.

### 5. Pendientes Abiertos
- Cuando Jefatura informe la contratación del reemplazo de **Wendy Almendrales** (`Ciencias de la Salud` / Coedición *Justicia*), crear su cuenta oficial y pasar a Wendy a `historico_inactivo`.
- Seguimiento de Tesorería al único giro APC pendiente de cierre 2026 (`apc-2026-078`, `2.400 CHF`, *Brain Sciences*), definición final de `apc-2026-081` (`REVISAR`), y confirmación en bolsa ENAGO de las cotizaciones `INQ-9152808826` e `INQ-8154903526`.

---

## Sesión: 2026-12-15 (Noche) — Equipo: Portátil Mac (`joarnabe`)

### 1. Corrección Global de Layout Flexbox en `<MetrikPageHeader />` y Homologación de Conectores (`Sincronizar e Importar ▾`) en `/books` y `/journals`
- **Causa raíz resuelta (`src/components/ui/metrik-patterns.tsx`):** El bloque derecho de `<MetrikPageHeader />` (`metadata` + `actions`) tenía `shrink-0` y `sm:w-auto` sin tope de ancho mientras el bloque izquierdo del título tenía solo `min-w-0` (`min-width: 0px`); en portátiles (`~1280–1440px`), cuando se acumulaban 6 botones + `metadata` (~1.215 px), Flexbox aplastaba el título a una columna de ~90 px.
  - Se reubicó `metadata` debajo de `description` dentro del bloque izquierdo (`flex-1 min-w-0 xl:min-w-[24rem]`), se eliminó el `shrink-0` rígido de `actions` (`xl:max-w-[55%] flex-wrap xl:justify-end`, alineado arriba `xl:items-start`) y se blindó preventivamente `<MetrikSectionCard />`.
- **Homologación del Sello Editorial (`Opción B` en `src/app/books/page.tsx` y `src/app/journals/page.tsx`):**
  - En **`/books`**, se agruparon *Sincronizar Bonga*, *Sincronizar Dimensions AI* e *Importar CSV Cámara Libro* dentro del menú desplegable **`Sincronizar e Importar ▾`** (dejando en primer plano `Compartir vista`, `Exportar Excel`, `Sincronizar e Importar ▾` y `+ Nuevo Libro`).
  - En **`/journals`**, se agruparon *Sincronizar OJS + Scopus + Scholar*, *Sincronizar Dimensions AI* e *Importar CSV Anual SCImago* bajo el mismo menú **`Sincronizar e Importar ▾`** (`Compartir vista` · `Sincronizar e Importar ▾` · `+ Nueva Revista`).

---

## Sesión: 2026-12-16 (Mañana) — Equipo: PC Oficina Windows (`jorge.navarro`)

### 1. Exclusión del Estado `REVISAR` en Contadores de Giros Desembolsados y Artículos Financiados APC
- **Causa raíz corregida:** El estado nuevo `REVISAR` (`apc-2026-081`, *Gustavo José Aroca Martínez*, \$0 COP, *"ESTE PAGO APARECE EN EDITORIAL QUE YA SE HIZO"*) no figuraba aún en `isExcludedApcStatus` / `isExcludedApc`, haciendo que `/apc` mostrara `87 giros desembolsados` (en lugar de `86`) y `88 artículos financiados` (en lugar de `87`).
- **Solución aplicada (12 archivos homologados):** Se añadió `s === 'REVISAR'` a `isExcludedApcStatus` / `isExcludedApc` en `src/app/apc/page.tsx` (además de exigir `val > 0` para incrementar `paidFirmCount` y asignar badge ámbar `warning` en el Registro Nominal de 92 filas) y en todos los motores analíticos (`auditoria-retorno`, `finance-reconciliation`, `journal-risk-radar`, `pipeline-afid`, `ai-chat`, `ai-report`, `dimensionsEngine`, `docentesRelationalEngine`, `globalAfidLeakHunter`, `sdgAndCnaEngine` y `vigiaRetornoEngine`).

### 2. Ampliación Ejecutiva de Métricas en `/apc`: `Comparativo por Años` (Cuartiles Desagregados) y `Proyección 2027` (Esquema Híbrido con Meta Oficial)
- **Alcance RBAC estricto (`canViewProfessorFinancialInvestment`):** Habilitado exclusivamente para los **4 roles ejecutivos/financieros** (`admin`, `coord_proyectos`, `director` y `vicerrector`), oculto e inaccesible para los otros 12 roles.
- **Nuevas capacidades implementadas (`tsc --noEmit` = `0`, `eslint --max-warnings=0` = `0`):**
  1. **Motor Analítico y Estadístico (`src/lib/apcAnalyticsAndProjection.ts`):**
     - Agregación anual en una sola pasada (`2020–2026`) de conteos y porcentajes por cuartil (`Q1`, `Q2`, `Q3`, `Q4`, `S/C`), inversión COP, inversión equivalente en USD (aislando el efecto cambiario), TRM efectiva de liquidación, retorno Scopus y liderazgo institucional.
     - **Modelo de Proyección 2027:** tendencia amortiguada (Holt sobre ventana `2024–2026`) y reparto composicional bajo política `Q4 = 0` (`Base Tendencial`: **`96` artículos** — **`53` Q1 · `40` Q2 · `3` Q3** · `96,9 %` alto impacto, más escenarios *Conservador* `89` y *Expansión* `105`), costeo anclado a tarifas reales ponderadas en USD (`70 %` 2026 + `30 %` 2025) $\times$ inflación editorial STM $\times$ TRM 2027, análisis de capacidad frente a Bolsa Objetivo 2027 y distribución referencial por Facultad mediante reparto entero exacto de Hamilton.
  2. **Nueva Pestaña `Comparativo por Años` (`?tab=comparativo` — `src/components/ApcYearComparisonTab.tsx`):**
     - Selector multi-periodo libre (`ChipSelector`: 2 o más años entre `2020–2026` + columna opcional `2027 · Proyectado`), atajos en 1 clic y filtro opcional por Facultad, sincronizados en URL (`?cmp=...&cmpFac=...`).
     - **Desagregación anual de cuartiles** en gráfico Recharts con conmutador de 3 lecturas (`Artículos N` · `Participación %` · `Inversión $M COP`), tabla anual interactiva (*drill-down* directo al `Registro Nominal APC`) y matriz comparativa lado a lado de 13 indicadores con variaciones (`Δ`, `Δ %` y `pp`).
  3. **Nueva Pestaña `Proyección 2027` (`?tab=proyeccion` — `src/components/ApcProjection2027Tab.tsx`):**
     - Esquema híbrido: simulador interactivo «What-If» en vivo para los 4 roles + botón **`Guardar como Meta Oficial 2027`** (exclusivo `admin` y `coord_proyectos`, persistido quirúrgicamente en `public.apc_budgets` `year = 2027` sin mezclar con el consolidado histórico `2020–2026`).
  4. **Exportación Excel y Limpieza UI (`src/lib/apcExcelGenerator.ts`, `src/app/apc/page.tsx`, `src/app/api/cloud-store/route.ts`, `src/lib/liveDataEngine.ts`):**
     - Añadidas al Excel institucional las hojas **`Cuartiles por Año`** y **`Proyección 2027`**, tipado estricto sin `any` y eliminado el bloque `<ReadAndPublishAdvisor />` duplicado dentro de `Bolsas Anuales`.
- **Archivos creados:** `src/lib/apcAnalyticsAndProjection.ts`, `src/components/ApcYearComparisonTab.tsx`, `src/components/ApcProjection2027Tab.tsx`.
- **Archivos modificados:** `src/app/apc/page.tsx`, `src/lib/apcExcelGenerator.ts`, `src/app/api/cloud-store/route.ts`, `src/lib/liveDataEngine.ts`, `docs/BITACORA-ENTRE-EQUIPOS.md`.

### 3. Visión 100 % Global de Jefatura (`admin`) sin Restricciones ni Residuos Operativos Pre-Jefatura
- **Causa raíz corregida:**
  1. En `/apc`, `/traducciones` y `/similitud`, durante los primeros milisegundos de hidratación de `AuthContext` (`profile === null`), `canSeeMoney` evaluaba `false`, inyectando `?tab=bandeja` en la URL y disparando en `/traducciones` el filtro de colaborador `requested_by` (limitando temporalmente a los `61` encargos históricos de Jorge previos al `15-ene-2026`). Además, `Bandeja de Solicitudes` había quedado ubicada como primera pestaña por delante de los tableros ejecutivos.
  2. En `/api/team-360` y `/mi-panel`, la ficha `team-jorge-navarro` (`admin`) medía contadores individuales de colaborador (`0` mentorías 2026, `0` Compilatio, `61` traducciones directas históricas) y enlazaba sus botones rápidos a `?tab=bandeja`.
- **Solución implementada (`tsc --noEmit` = `0`, `eslint --max-warnings=0` = `0`):**
  1. **Invariante `isUnrestrictedAdminRole` (`src/lib/roleAccessMatrix.ts`) + espera de `authLoading` y orden ejecutivo de pestañas** en `src/app/apc/page.tsx`, `src/app/traducciones/page.tsx`, `src/app/similitud/page.tsx`, `src/app/articulos/page.tsx` y `src/components/OperationalServiceInboxPanel.tsx`: los roles directivos/financieros abren siempre en los tableros ejecutivos globales (`Analítica e Impacto`, `Paquete Prepagado y Saldo`, `Analítica y Métricas`) con el 100 % de los registros sin recortes por colaborador.
  2. **Ficha 360° de Dirección General del Departamento** en `src/app/api/team-360/route.ts`, `src/lib/slaAndEvaluationEngine.ts` (`jefatura_publicaciones_global`), `src/app/mi-panel/page.tsx` y `src/app/team/page.tsx` (apertura inicial en `cohort = 'todos'` sin doble conteo de supervisión): muestra exclusivamente el consolidado global del Departamento (*5 Revistas + Sello Libros*, total institucional de *Mentorías*, *Similitud Compilatio*, *Traducciones ENAGO*, *Pagos APC*, *Certificados* y *SLA Global*) con accesos directos a los tableros globales.

---

## Sesión: 2026-12-16 (Tarde) — Equipo: Portátil Mac (`joarnabe`)

### 1. Sincronización Paginada en Vivo de la API REST v1 de OJS (`revistas.unisimon.edu.co`) y Optimización Serverless para Vercel
- **Actualización en vivo sobre Supabase PostgreSQL (`yonklzparwtjdwzltivr` — compartida con Vercel):**
  - **`public.journal_articles` (`1.519` -> `2.207` registros):** Incorporados **`+688` manuscritos/artículos** y actualizadas **`8` transiciones de estado/DOI** (`5` en *Ingenierías*, `2` en *Educación y Humanismo*, `1` en *Justicia*) frente al corte previo del `2026-12-02`.
  - **Clasificación ODS sin regresión (`690` registros):** Etiquetados con `OJS_METADATA_NLP` únicamente los `690` registros nuevos/sin etiqueta ODS, preservando intactas todas las etiquetas `DIMENSIONS_AI_SDG` y `SCOPUS_AURORA_DOI` previas, así como los índices *h* oficiales de Google Scholar (*Psicogente* `60`, *Educación y Humanismo* `47`, *Desarrollo Gerencial* `32`, *Justicia* `31`, *Ingenierías* `25`).
  - **`public.journal_ojs_editorial_stats` y `public.journal_ojs_issue_stats`:** Actualizados los **`6.717` envíos históricos en OJS** (`202` activos en curso), tasas de aceptación/rechazo, tiempos de decisión y los **`10` fascículos publicados en 2026** (`113` artículos en total: *Ingenierías* `28`, *Justicia* `26`, *Educación y Humanismo* `25`, *Psicogente* `18`, *Desarrollo Gerencial* `16`).
  - **`public.article_views`:** Actualizados `1.000` registros (`200` por revista), totalizando `3.588.779` vistas de resumen y `3.524.598` descargas de texto completo trazadas.
- **Optimización del conector OJS para ejecución confiable en Vercel Serverless y Cron Nocturno (`0 7 * * *`):**
  - **Causa raíz detectada:** `syncAllOjsJournalsViaRestApi()` recorría las 5 revistas en serie y ejecutaba `400+` `UPDATE`/`INSERT` secuenciales uno por uno (~110 s), excediendo el corte de `18 s` del Cron nocturno (`src/app/api/cron/editorial-sync/route.ts`) y la falta de `maxDuration` en `/api/live-sync`.
  - **Archivos modificados (`tsc --noEmit` = `0`, `eslint --max-warnings=0` = `0`):**
    1. `src/lib/ojsAndScientiEngines.ts`: Paralelización `Promise.all` de las 5 revistas y sus endpoints (`submissions`, `stats/publications`, `stats/editorial`, `issues`), escrituras por lote (`insert` masivo con clasificación ODS inmediata y `upsert` por `id` en `article_views`), `.range(0, 4999)` para evitar truncamiento sobre `1.000` filas y `AbortSignal.timeout(22000)`.
    2. `src/app/api/live-sync/route.ts`: Añadido `export const maxDuration = 60;`.
    3. `src/app/api/cron/editorial-sync/route.ts`: Ampliada la ventana paralela del paso OJS a `32.000 ms` y depurado tipado estricto TypeScript.
- **Pendientes abiertos vigentes:**
  - Creación de cuenta oficial cuando ingrese el reemplazo de **Wendy Almendrales** (`Ciencias de la Salud` / Coedición *Justicia*).
  - Seguimiento de Tesorería al giro APC `apc-2026-078` (`2.400 CHF`, *Brain Sciences*), revisión de `apc-2026-081` y confirmación en bolsa ENAGO de `INQ-9152808826` e `INQ-8154903526`.
