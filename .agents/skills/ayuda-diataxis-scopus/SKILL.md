---
name: ayuda-diataxis-scopus
description: >-
  Estándar normativo, metodológico y de arquitectura de contenidos para el Centro de Ayuda y Metodología (/ayuda) y las auditorías bibliométricas en SIGED Unisimón. Combina el Framework Diátaxis, WCAG 2.2 (3.2.6 Consistent Help), ISO/IEC/IEEE 26514, NTC 5854 / Res. MinTIC 1519 (Preguntas Frecuentes, Glosario y Fichas Técnicas de Indicadores CNA) y las reglas oficiales del Elsevier Scopus Content Coverage Guide (Junio 2026) y SLAs de Scopus Support (Octubre 2025). Activar siempre que se actualice /ayuda, se creen nuevos módulos/indicadores o se documenten criterios de cobertura/reclamación Scopus.
---

# Arquitectura de Ayuda Institucional (Diátaxis + WCAG 2.2 + NTC 5854) y Reglas Oficiales Scopus 2026

## 1. Marco de Arquitectura y Cumplimiento del Menú de Ayuda (`/ayuda`)

Todo cambio o ampliación en `/ayuda` y en las ayudas contextuales de SIGED debe cumplir simultáneamente cuatro estándares:

1. **Framework Diátaxis (Separación por intención del usuario, sin mezclar teoría con pasos):**
   - **Guías por Módulo y Primeros Pasos (*Tutorials / Orientation*):** Qué hace cada módulo habilitado para el rol del usuario y con qué fuente oficial trabaja.
   - **Rutas "¿Cómo hacer...?" (*How-to Guides*):** Pasos numerados, breves y accionables para resolver trámites reales (`Similitud → Traducción → APC → Publicación`, certificados con QR, personalización móvil).
   - **Referencia y Glosario (*Reference*):** Definiciones exactas de siglas editoriales/bibliométricas, SLAs en días hábiles, matriz de autoridades firmantes y topes de páginas Minciencias 2024 (`Cartilla ≤ 25`, `Manual ≤ 20`, `Boletín ≤ 8`).
   - **Metodología y Fichas Técnicas (*Explanation*):** Fórmulas, jerarquía de fuentes de verdad, ventanas de ingesta y sustento normativo ante pares del CNA, Vicerrectoría y Control Interno.
2. **WCAG 2.2 — Criterio `3.2.6 Consistent Help` (Nivel A) y Accesibilidad:**
   - Mantener acceso consistente a `/ayuda` en toda la plataforma y exponer claramente **mecanismos de contacto humano** (directorio de gestores por cada una de las 6 Facultades, Sede Cúcuta, Coordinación Proyectos y Firmas Vicerrectoría).
   - Cero trampas de teclado; acordeones `<Collapsible>` y tablas `<MetrikDataTable>` semánticamente accesibles.
3. **Heurística #10 de Jakob Nielsen + ISO/IEC/IEEE 26514:**
   - **Buscador global unificado** en la parte superior que filtre simultáneamente módulos, flujos paso a paso, fichas técnicas, glosario y preguntas frecuentes.
   - Mantener `/ayuda` actualizado en paralelo con cada lanzamiento funcional y filtrar tarjetas operativas según el rol del usuario autenticado.
4. **NTC 5854 (ICONTEC) / Res. MinTIC 1519 de 2020 y Acreditación CNA:**
   - Garantizar siempre las 3 piezas de transparencia institucional en lenguaje claro: **(a) Preguntas Frecuentes (FAQ)**, **(b) Glosario Oficial** y **(c) Fichas Técnicas de Indicadores**.

---

## 2. Reglas Oficiales de Cobertura, Ingesta y Soporte Elsevier Scopus (`Junio 2026` / `Octubre 2025`)

Fuentes primarias verificadas: *Elsevier Scopus Content Coverage Guide (Updated March/June 2026)* y *Scopus Support Correction Workflow (Updated Oct 2025)*.

### 2.1. Universo y Evaluación de Revistas (CSAB)
- **Scopus Source List (actualización mensual):** `49.382` títulos seriados totales: **`31.570` activos** (`29.905` revistas científicas activas —incluyendo `8.905` Gold OA—, `1.514` series de libros y `151` *trade journals*) y **`16.790` títulos inactivos/descontinuados** (`35,1 %` del histórico seriado), más `470.000+` libros y `105M+` registros.
- **Reevaluación continua y suspensión de flujo (*Outlier Performance* & Ética):**
  - El **CSAB (*Content Selection and Advisory Board*, 17 Subject Chairs)** reevalúa revistas marcadas por anomalías bibliométricas (*outlier performance*) o alertas éticas (`re-evaluation@scopus.com`).
  - **Durante la reevaluación, el flujo de indexación queda suspendido (*content flow suspended*)** para evitar que entren artículos hasta emitir decisión final.
- **Efecto jurídico-bibliométrico de la Descontinuación (Pre-corte vs. Post-corte):**
  - Cuando una revista es descontinuada, **los artículos ya indexados antes del corte permanecen en Scopus** como registro científico estable (salvo retiro excepcional por fraude editorial severo comprobado), pero **ningún artículo posterior al corte es indexado** y aplica período de embargo.
- **Política de cambios en la revista:** Cambios de nombre, ISSN, editorial propietaria o gobierno editorial son auditados y **no garantizan continuidad automática** en Scopus.

### 2.2. Tiempos Oficiales de Ingesta y Tipologías Documentales
- **Ingesta estándar desde editoriales:**
  - **e-Feeds electrónicos (XML/PDF, >95 % de revistas):** Aparecen indexados en Scopus en promedio entre **`2 y 3 semanas`** tras publicarse en la web de la editorial.
  - **Entregas impresas/físicas residuales:** Tardan entre **`4 y 5 semanas`**.
  - **Articles-in-Press (`AiP`, `PUBSTAGE(AIP)`):** Soportado en `10.179+` revistas de 15 grandes editoriales (*Elsevier, Springer Nature, Wiley, Taylor & Francis, IEEE, SAGE, Oxford, Cambridge, Emerald, Wolters Kluwer, De Gruyter, Bentham, Brill, KeAi, World Scientific*). Una vez recibido por FTP, aparece online en **`~4 días`** y se deduplica al salir el fascículo final.
- **Qué cuenta y qué NO cuenta en métricas Scopus:**
  - **SÍ cuentan (literatura primaria):** `Article` (incluye *case reports*, *technical notes* y *short communications*), `Review`, `Short survey`, `Data paper`, `Conference paper` (solo artículo completo, nunca solo resumen), `Book` y `Book Chapter`.
  - **NO se indexan o NO suman métricas/citaciones:** **Preprints** (*arXiv, SSRN, Research Square, bioRxiv, medRxiv* — visibles en perfil pero **no afectan conteos ni índice h**), **Reseñas de libros (*Book reviews*)** y **Resúmenes de congresos (*Conference meeting abstracts*)**.

### 2.3. Tiempos Oficiales (SLAs) y Prerrequisitos de Reclamación ante *Scopus Support*
1. **Prerrequisitos obligatorios antes de abrir ticket en Elsevier:**
   - **Verificar cobertura vigente (*Content Coverage Guide / Source List*):** Si la revista está descontinuada fuera de cobertura o la obra es demasiado antigua, Elsevier declara la solicitud **fuera de alcance (*Out of scope*)** y la cierra.
   - **Respetar ventana mínima de `4 semanas` desde publicación:** Artículos publicados hace menos de **4 semanas** están en tránsito normal de ingesta; **no** radicar reclamo de documento faltante antes de cumplir 4 semanas.
   - **Solicitudes masivas (`10+` artículos, libros completos o actas):** Requieren tiempo extendido de curaduría.
2. **SLAs oficiales de procesamiento de Elsevier (en días hábiles) y canales:**
   - **Dato faltante o incorrecto en documento publicado (ej. corrección de filiación `AF-ID` `60106970` Barranquilla / `60112687` Cúcuta o desambiguación frente a USB Caracas `60026438`):** **`~21 días hábiles`** (*Some of my information is missing or incorrect in my document(s)*).
   - **Documento publicado faltante en Scopus (en revista activa, tras >4 semanas de publicado):** **`~17 días hábiles`** (*Some of my documents are missing*).
   - **Corrección o unificación de perfil de autor (`AU-ID`):** **`~5 a 7 días hábiles`** mediante **Scopus Author Feedback Wizard (`AFW`)** (sincronización mensual automática con `ORCID`).
   - **Variantes de perfil organizacional Unisimón (`AF-ID`):** Gestión institucional autorizada mediante **Institution Profile Wizard (`IPW`)**.

### 3.5. Protocolo Operativo en `https://www.elsevier.support/scopus/contact` y Regla *"As published"*
- **URL directa oficial de radicación:** `https://www.elsevier.support/scopus/contact`
- **Combinación exacta para investigadores (`investigador` / `decano_facultad`) y acompañamiento de Coordinación (`coord_proyectos`):**
  - **Your Role:** `Author` (registrando obligatoriamente correo institucional `@unisimon.edu.co`).
  - **Contact Reason:** `Document Correction` (para corregir filiación `AF-ID` hacia `60106970` Sede Barranquilla o `60112687` Sede Cúcuta; cuando el documento ya figura en Scopus se radica de inmediato sin esperar las `4 semanas` de artículos faltantes).
  - **Soportes y consolidación:** Pegar bloque técnico en inglés (`EID`, `DOI`, `AU-ID`, `AF-ID` destino y desambiguación frente a USB Caracas `60026438`), adjuntar en *Attachments* el **PDF final publicado (`DOI`)** y consolidar **`<10` artículos propios** por ticket (evitando la cola extendida de `10+`). Si el perfil `AU-ID` también muestra otra institución principal, actualizar en paralelo vía *Edit profile (Author Feedback Wizard, `~5 a 7 días hábiles`)*.
- **Las 3 patologías forenses reales de Unisimón y su blindaje frente a la regla *"As published"*:**
  1. **`"Barranquilla, Venezuela"` o `"Cúcuta, Venezuela"` en XML editorial:** Generado por autocompletado de gestores editoriales al digitar *"Universidad Simón Bolívar"*. Bajo la política ***"As published"*** de Elsevier (Scopus refleja el país impreso en el PDF/XML), además de radicar `Document Correction` aportando dirección física colombiana y correo `@unisimon.edu.co`, el autor debe solicitar en paralelo a la revista corregir el país a `"Colombia"` en metadatos XML / *corrigendum*.
  2. **`"Universidad Simón Bolívar, Venezuela"` sin ciudad:** Cuando el PDF publicado omite Barranquilla/Cúcuta e imprime `"Venezuela"`, Scopus suele denegar el traslado directo a `60106970` / `60112687` invocando *"As published"*. Se blinda tramitando fe de erratas o corrección editorial de metadatos con la revista y anexando constancia editorial + correo `@unisimon.edu.co` al ticket.
  3. **`AF-ID` temporal no canónico en Colombia o centro interno (`Macondolab`):** El PDF publicado ya imprime `"Colombia"` (o centro adscrito de Unisimón), por lo que **cumple nativamente la regla *"As published"*** y procede de inmediato mediante `Document Correction` (`~21 días hábiles`) o agrupación jerárquica en **Institution Profile Wizard (`IPW`)** hacia `AF-ID 60106970` (Barranquilla) o `60112687` (Cúcuta).
