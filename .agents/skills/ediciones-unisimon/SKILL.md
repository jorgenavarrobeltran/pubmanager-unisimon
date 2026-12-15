---
name: ediciones-unisimon
description: >-
  Reglas institucionales, editoriales, normativas (Minciencias 2024) y técnicas de PubManager Unisimón (Departamento de Publicaciones — Ediciones Universidad Simón Bolívar). Usar esta skill siempre que se trabaje en libros/ISBN, sincronización con Bonga, revistas científicas (Google Scholar, SCImago, OJS, OpenAlex), servicios de apoyo a artículos (iThenticate, Enago, APC, Scopus/Scienti), certificados/avales (.docx, .pdf, QR, firmas y visor multipágina), maquetación UI institucional o base de datos Supabase en este repositorio.
---

# Ediciones Unisimón — Guía Institucional y Técnica (`pubmanager-unisimon`)

Esta skill codifica las reglas de negocio, criterios editoriales de Minciencias, jerarquía de fuentes de datos y estándares técnicos del **Departamento de Publicaciones de la Universidad Simón Bolívar** (*Ediciones Universidad Simón Bolívar*, sedes **Barranquilla** y **Cúcuta**).

---

## 1. Contexto Institucional y Autoridades Firmantes

- **Filosofía del Sello Editorial:** *Ediciones Universidad Simón Bolívar* **no comercializa ni vende libros**; su misión es **democratizar la ciencia poniéndola al alcance gratuito de todos** mediante acceso abierto 100 % libre (consulta y descarga directa en el Repositorio Institucional Bonga).
- **Sedes oficiales:** `Barranquilla` y `Cúcuta`.
- **Autoridades de firma en certificados y avales (`SignerAuthority`):**
  1. **`vicerrector` — Vicerrector de Investigación, Extensión e Innovación:** Dr. Luis Eduardo Ortiz Ospino.
     - Pasa primero por revisión de soportes en bandeja `en_firma` (*Firmas Vicerrectoría* — rol `gestor_firmas`, Lizyany Coronado).
     - La imagen PNG de la firma se almacena de forma privada en `private_signatures/vicerrector/firma_luis_ortiz.png` (nunca exponer rutas privadas sin control de sesión/rol).
  2. **`jefe` — Jefe del Departamento de Publicaciones:** Jorge Armando Navarro Beltrán.

---

## 2. Jerarquía Oficial de Fuentes de Verdad (Reglas de Datos)

Cada entidad tiene una **única fuente maestra** para sus indicadores críticos. Ningún script o sincronizador secundario puede sobrescribir el dato maestro:

### A. Libros y Capítulos (`/books` — tablas `books`, `book_authors`, `book_chapters`, `people`)
1. **Fuente maestra de catálogo e ISBN:** `Libros ISBN.csv` de la **Cámara Colombiana del Libro**.
   - Emparejar **ISBN Impreso** e **ISBN Digital** en un **único registro de libro** cuando correspondan al mismo título editorial.
2. **Roles de autoría:** Respetar estrictamente la diferencia entre `Autor` y `Editor` / `Compilador` / `Coordinador` / `Colaborador`.
   - **Excepción legítima de doble rol:** Una misma persona puede figurar como *Compilador(a)/Editor(a)* de la obra completa (`book_authors`) y simultáneamente como *Autor(a)* de uno o más capítulos (`book_chapters`). Nunca eliminar uno de los dos roles al depurar duplicados.
3. **Clasificación UNESCO / Minciencias:** Obras con **`< 49` páginas**, folletos, memorias cortas o cartillas pedagógicas (p. ej. *Programa Ondas*) se clasifican como `cartilla` / `no_especializada`, **nunca** como libro resultado de investigación (`LIB`).
4. **Prohibición de altas silenciosas:** Al cargar archivos CSV o correr sincronizadores externos, **jamás crear libros nuevos automáticamente** en `books` sin confirmación explícita del usuario; mostrar primero reporte de coincidencias y faltantes.

### B. Repositorio Institucional Bonga (`src/lib/bongaEngine.ts`)
- Opera en **modo estricto de enriquecimiento** sobre libros ya existentes en `books`.
- Filtrar exclusivamente registros DSpace con `it.type === 'item'` (excluir comunidades, colecciones y documentos autoarchivados de editoriales externas).
- Solo actualiza `repository_url` —normalizado siempre al handle persistente `https://hdl.handle.net/20.500.12442/...`— y `doi`.

### C. Revistas Científicas (`/journals` — 5 revistas institucionales Unisimón)
- **Google Scholar:** Única fuente oficial para **`h_index` (Índice h)** e **`h5`**.
- **OpenAlex:** Alimenta conteos generales de obras y citaciones abiertas, pero **jamás debe sobrescribir `h_index`** proveniente de Google Scholar.
- **SCImago CSV:** Fuente oficial para cuartiles (`Q1`–`Q4`), `SJR` y el verificador global de revistas.
- **OJS (Open Journal Systems):** Fuente para sincronizar volúmenes, números/fascículos y metadatos de artículos publicados.

### D. Producción Científica Institucional
- **Elsevier Scopus API Oficial:** Consulta por afiliaciones institucionales de la Universidad Simón Bolívar (Barranquilla + Cúcuta).
- **Scienti (Minciencias):** Referencia oficial para grupos de investigación y categorización de investigadores.

---

## 3. Servicios de Apoyo a Publicación Científica (`Artículos y Apoyos`)

Los **3 servicios institucionales de apoyo** convergen en el expediente maestro de **Trazabilidad de Artículos** (`src/app/articulos/page.tsx` y `/api/articles`):

1. **Revisión de Similitud e Integridad Científica — Compilatio Magister+ / iThenticate (`/similitud`):**
   - **Consolidado oficial Compilatio (`public.similarity_reviews` y `public.similarity_metadata` en Supabase PostgreSQL):** Integra los reportes CSV exportados por el equipo desde **Compilatio** (`ID del documento` SHA-1, `Nombre del fichero`, `Depositante`, `Porcentaje de textos sospechosos`, `Similitudes`, `Textos potencialmente generados por la IA` e `Idiomas no reconocidos`) cubriendo tanto artículos/capítulos científicos como tesis doctorales, de maestría y trabajos de investigación.
   - **Equivalencia oficial de cuentas depositantes en Compilatio:**
     - `Usb Psicologia-Revista Psicogente` -> **Heidy Milena Borja Vargas** (*Facultad de Ciencias Jurídicas y Sociales*).
     - `Revista De Educacion Y Humanismo` -> **Jair Antonio Padilla García** (*Facultad de Ciencias Básicas y Biomédicas*).
     - `ALEJANDRO CORRALES BARRERA` -> **Alejandro Corrales Barrera** (*Facultad de Ingenierías*).
     - `YESSICA DEL CARMEN MUÑOZ REYES` -> **Yessica del Carmen Muñoz Reyes** (*Facultad de Administración y Negocios*).
     - `JUAN FERNANDO PINERES PEREZ` -> **Juan Fernando Piñerez Pérez** (*Apoyo Editorial Transversal — Doctorados, Posgrados y Multifacultad*).
   - **Sincronización bidireccional con `/api/articles`:** Bandeja operativa de solicitudes por manuscrito (`ART-YYYY-XXXX`).
   - **Meta institucional de aprobación:** porcentaje de similitud textual **`≤ 20%`**.
   - **Tope operativo:** máximo **`3` intentos/revisiones** por manuscrito.
2. **Traducciones y Estilo — Enago (`/traducciones`):**
   - Control de bolsa institucional de palabras contratadas, códigos de seguimiento (`UNISIL-*`) y trazabilidad por manuscrito.
3. **Pagos de APC (`/apc`):**
   - Validación de revista en catálogo SCImago (`Q1`–`Q4`), elegibilidad normativa y cruce con ejecución presupuestal en `/finances`.

### E. Gestión Presupuestal y Compras (`/finances` — DataWave Bodega Financiera)
- **Centro de Costo oficial:** `340201008` — `DEPARTAMENTO DE PUBLICACIONES` (Sucursal `Barranquilla`).
- **Fuente maestra contable y contractual (`public.finance_datawave_snapshots` y `public.finance_purchase_orders` en Supabase PostgreSQL):**
  1. **Reporte de Ejecución Presupuestal DataWave:** Trazabilidad mensual (`Enero` a `Diciembre`) por cuenta contable (`52111901 PUBLICACIONES`, `52111902 SUSCRIPCIONES Y AFILIACIONES`, movilidad, suministros y `GASTOS DE PERSONAL`), contrastando *Presupuesto aprobado* frente a *Total ejecutado*.
  2. **Órdenes de Compra DataWave (`2021–2026`):** Registro nominal por `Número de orden de compra`, `NIT`, `Proveedor`, cuenta contable y estado (`CERRADO / TOTALMENTE UTILIZADA` vs `APLICADO / NO UTILIZADA` para compromisos en tránsito), alimentando también el directorio maestro en `providers`.
  3. **Coherencia con Acceso Abierto:** *Ediciones Unisimón* no tiene operación comercial de venta de libros; únicamente registra convenios interinstitucionales de coedición (ej. *ASCUN*) o liquidaciones puntuales de estands colectivos gremiales (*ASEUC*).

---

## 4. Certificados y Avales Minciencias 2024 (`/certificates`)

Archivos clave:
- Catálogo normativo y plantillas: `src/lib/certificateTemplateMap.ts`
- Motor `.docx` + `.pdf` vectorial + QR + Bonga: `src/lib/certificateGenerator.ts`
- Visor multipágina y firma digital: `src/components/CertificateSignatureModal.tsx`
- Portal público de solicitud y verificación: `src/app/solicitar-certificado/page.tsx` y `src/app/verificar/[code]/page.tsx`

### Reglas Normativas y Técnicas Obligatorias
1. **Ramificación raíz `OriginType` (`interno` vs `externo`):**
   - **`interno` (Sello Editorial Unisimón):** La universidad es testigo editorial directo; precargar título, ISBN, año, autores, capítulos y `url_bonga` desde el catálogo interno.
   - **`externo` (Editorial Externa Nacional/Internacional):** Exigir checklist completo de soportes adjuntos del investigador, incluyendo obligatoriamente el certificado emitido por la editorial externa.
2. **Catálogo de los 8 Productos Oficiales (Convocatoria Minciencias 2024):**
   - **`1. LIB`** (*Libro Resultado de Investigación*) y **`2. CAP_LIB`** (*Capítulo en Libro de Investigación*): Generan **paquete doble** (*Aval Institucional de Tipología* + *Certificado de Créditos y Financiación*). Firma: **Vicerrector**.
   - **`5. LIB_DIV`** (*Libro de Divulgación*), **`6. LIB_FOR`** (*Libro de Formación*) y **`7. MAN_GUI`** (*Manuales y Guías Especializadas*): Certificado único. Firma: **Vicerrector**.
   - **`3. ERL`** (*Edición/Revisión Científica*), **`4. NO_ESP`** (*Publicación No Especializada*), **`8. BOL`** (*Boletín Divulgativo*), más *Evaluación por Pares* y *Certificado Editorial Institucional*: Firma: **Jefe de Publicaciones**.
   - **Topes estrictos de páginas en `4. NO_ESP`:** Cartilla **`≤ 25` págs.**, Manual **`≤ 20` págs.**, Boletín **`≤ 8` págs.**.
3. **Restricción PostgreSQL `certificates_status_check`:**
   - La columna `certificates.status` **solo** acepta: `'solicitado' | 'generado' | 'en_firma' | 'atendido' | 'expedido' | 'rechazado'`.
   - Cuando un certificado se devuelve con observaciones al solicitante o a proyección, guardar `status = 'solicitado'` junto con `generated_data.workflow_status = 'observado'` y el motivo en `generated_data.observation_notes`.
4. **Enriquecimiento automático en `.docx` y `.pdf`:**
   - Si el libro cuenta con enlace en Bonga (`url_bonga` / `enlace_repositorio` / `books.repository_url`), inyectar siempre enlace clicable normalizado (`normalizeBongaUrl` + `injectBongaLinkIfMissing` en `.docx` y `pdf.link(...)` en `jsPDF`) cuando la plantilla base no lo haya impreso ya.
   - Todo certificado expedido lleva código único inmutable `USB-YYYY-XXXXXX` con QR verificable en `/verificar/[code]`.
5. **Maquetación de tablas y paginación Carta en Visor y PDF:**
   - Hojas tamaño **US Letter (`790 × 1022 px`)** paginadas con repetición de encabezados de tabla (`paginateCertificateStructure`).
   - Usar siempre `table-layout: fixed` y `resolveTableColumnSpec` alineado entre HTML y `jsPDF`:
     - `Nombre del Capítulo | Autores | Páginas` -> **`50% / 35% / 15%`**
     - `Autor(es) | Título/Capítulo | Páginas` -> **`35% / 50% / 15%`**
     - `No./Cap. | Título | Autores` -> **`8% / 52% / 40%`**
     - 4 columnas (`No. | Capítulo | Autores | Páginas`) -> **`8% / 46% / 33% / 13%`**
     - 2 columnas ficha (`Campo | Valor`) -> **`30% / 70%`**
   - Respetar un margen inferior seguro **`≥ 120 px`** (`USABLE_PAGE_BUDGET = 698`) en cada página para que ninguna fila de tabla ni bloque de firma invada el pie de página del membrete institucional.

---

## 5. Identidad Visual Institucional y Maquetación UI

- **Identidad gráfica fija:** Mantener la estética institucional propia de Unisimón:
  - Fuente **`Inter`** en toda la interfaz administrativa (reservar serif/Times únicamente para la hoja simulada del certificado oficial).
  - Barra lateral verde oscuro institucional (`--primary: #09843B`, `--primary-800`, `--primary-900`) estructurada en **6 secciones fijas**: `Principal`, `Sello Editorial`, `Artículos y Apoyos`, `Formación y Acompañamiento`, `Administración y Avales`, `Analítica y Sistema`.
- **Alineación y márgenes uniformes (`24px × 32px` full-width):**
  - Todos los módulos internos deben usar `.page-header` (`padding: 24px 32px 0`) y `.page-content` (`padding: 20px 32px 40px`) ocupando el ancho útil completo junto al sidebar.
  - Las barras de pestañas `.sticky-toolbar` usan `margin: 0 32px`.
  - **No** agregar contenedores con `maxWidth: 1440px` / `margin: 0 auto` ni paddings distintos (`26px`/`28px`) que rompan la alineación izquierda/derecha entre módulos.

---

## 6. Entorno Técnico, MCPs y Verificación

1. **Next.js 16 (`AGENTS.md`):** Antes de usar APIs de enrutamiento, caché, `cookies()`, `headers()` o configuración de Next.js 16, verificar `node_modules/next/dist/docs/` o consultar el servidor MCP **`context7`**.
2. **Sincronización híbrida OneDrive (Windows + MacBook Pro):**
   - Mantener `turbopackFileSystemCacheForDev: false` en `next.config.ts` para prevenir corrupción o bloqueos `EBUSY`/`EPERM` de OneDrive sobre `.next`.
   - En Windows PowerShell 5.1 no usar `&&`; encadenar comandos dependientes con `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`.
3. **Supabase MCP (`supabase_mcp`):**
   - Usar las herramientas MCP de Supabase para inspeccionar tablas, políticas RLS, migraciones y tipos TypeScript. Jamás imprimir ni exponer secretos de `.env.local` (`SUPABASE_SERVICE_ROLE_KEY`, claves API).
4. **Validación obligatoria antes de entregar cambios:**
   - Ejecutar `npx tsc --noEmit` y confirmar salida limpia (`exit 0`).
   - Cuando el cambio afecte UI, visor de documentos o rutas API, comprobar respuesta `HTTP 200` en el servidor local (`http://localhost:3000`).
