'use client';

import { useState, useEffect, useMemo, useCallback, type FormEvent } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  ExternalLink,
  FileSearch,
  FileText,
  GitBranch,
  Globe,
  HelpCircle,
  Inbox,
  Layers,
  Mail,
  MessageSquarePlus,
  Plus,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { PUBLICACIONES_TEAM_MASTER } from '@/lib/unisimonTeamMaster';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  EmptyState,
  Input,
  Label,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikKpiStrip,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSearchInput,
  MetrikSectionCard,
  MetrikSegmentedBar,
  MetrikShareViewButton,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Tabs,
  TabsContent,
  TabsTrigger,
  Textarea,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikKpiItem,
  type MetrikSegmentItem,
} from '@/components/ui/metrik-patterns';

/* ─── Pestañas Diátaxis (6 intenciones separadas + sincronizadas en URL) ─── */

const HELP_TABS = ['modulos', 'flujos', 'metodologia', 'glosario', 'faq', 'feedback'] as const;
type HelpTab = (typeof HELP_TABS)[number];

type GlossaryCategory =
  | 'Bibliometría y Scopus'
  | 'Apoyos APC y ENAGO'
  | 'Sello Editorial y Bonga'
  | 'Certificados Minciencias';

interface ModuleGuideCard {
  key: string;
  moduleKey: string | 'always_all';
  title: string;
  category: string;
  href: string;
  purpose: string;
  uses: string[];
  dataSource: string;
  adminOnly?: boolean;
}

interface FaqRecord {
  id: string;
  category: string;
  audience?: 'all' | 'staff' | string;
  question: string;
  answer: string;
  sort_order?: number;
}

interface SlaPolicyRecord {
  service_key: string;
  service_label: string;
  max_days: number;
  day_counting_mode: 'calendar_days' | 'business_days' | string;
  target_compliance_pct: number;
}

interface FeedbackRecord {
  id: string;
  author_name: string;
  author_email?: string;
  author_role?: string;
  module_name: string;
  feedback_type?: string;
  message: string;
  status: string;
  admin_response?: string | null;
  created_at?: string;
}

interface BibliometricMethodologyRow {
  id: string;
  order: number;
  indicator: string;
  source: string;
  domainTag: string;
  domainTone: MetrikBadgeTone;
  formulaRule: string;
  unitMeasure: string;
  updateFrequency: string;
  auditCriterion: string;
}

interface WorkflowGuide {
  id: string;
  eyebrow: string;
  title: string;
  badgeText: string;
  badgeTone: MetrikBadgeTone;
  moduleAccessAny?: string[];
  externalUrl?: string;
  externalLabel?: string;
  steps: Array<{
    stepNumber: number;
    stepLabel: string;
    name: string;
    desc: string;
  }>;
}

interface GlossaryTermRow {
  id: string;
  term: string;
  category: GlossaryCategory;
  definition: string;
}

interface MincienciasCertReferenceRow {
  id: string;
  order: number;
  code: string;
  productName: string;
  blockName: string;
  signerTitle: string;
  signerDetail: string;
  signerTone: MetrikBadgeTone;
  packageLabel: string;
  requirementsAndCaps: string;
}

interface ScopusRuleBlock {
  id: string;
  eyebrow: string;
  title: string;
  summary: string;
  searchKeywords: string;
}

interface HumanDirectoryItem {
  id: string;
  teamMasterId: string;
  unitLabel: string;
  canonicalFaculty: string | null;
  scopeBadge: 'Facultad' | 'Sede Cúcuta' | 'Transversal';
  scopeTone: MetrikBadgeTone;
  personLabel: string;
  roleSummary: string;
  fallbackEmail: string;
  campus: 'Barranquilla' | 'Cúcuta';
}

/* ─── 1. Guía de Módulos (ISO/IEC/IEEE 26514 — Sincronizada con SIGED) ───── */

const MODULE_GUIDES: ModuleGuideCard[] = [
  {
    key: 'mi-panel',
    moduleKey: 'mi-panel',
    title: 'Mi Panel 360° Personalizado',
    category: 'Principal',
    href: '/mi-panel',
    purpose:
      'Concentra en una sola pantalla los indicadores propios del usuario según su rol institucional (producción científica, gestión operativa o consolidado de facultad).',
    uses: [
      'Docentes: consultar artículos Scopus (AF-ID 60106970 y 60112687), citas, apoyos APC, traducciones, libros y certificados firmados.',
      'Equipo Editorial: revisar su gestión anual en Base 100 frente a la media de su cohorte y el estado de sus trámites.',
      'Editores en Jefe: alternar en 1 clic entre los indicadores de su revista científica y su producción como investigador.',
      'Decanaturas y Dirección: explorar el retorno científico e inversión consolidada por Facultad.',
    ],
    dataSource: 'PostgreSQL en vivo + API Elsevier Scopus',
  },
  {
    key: 'perfil',
    moduleKey: 'always_all',
    title: 'Mi Perfil Institucional y Atajos Móviles',
    category: 'Principal',
    href: '/perfil',
    purpose:
      'Gestiona tu identidad académica verificada, preferencias de seguridad y la personalización de hasta 4 accesos rápidos en la barra inferior del celular.',
    uses: [
      'Personalizar hasta 4 atajos rápidos móviles eligiendo los módulos más frecuentes habilitados para tu rol.',
      'Vincular identificadores académicos oficiales (ORCID, Scopus AU-ID, CvLAC y Google Scholar) y actualizar contraseña.',
      'Configurar alertas por correo institucional sobre avances de trámites y firmas.',
    ],
    dataSource: 'Tabla user_profiles + Supabase Auth Metadata',
  },
  {
    key: 'ventanilla-docente',
    moduleKey: 'solicitar',
    title: 'Ventanilla Única Docente (Expediente Continuo)',
    category: 'Servicios al Investigador',
    href: '/solicitar',
    purpose:
      'Punto único digital para radicar solicitudes y encadenar el ciclo continuo Similitud → Traducción → APC → Publicación sobre un mismo expediente maestro sin duplicados.',
    uses: [
      'Amarrar etapas sucesivas sobre un único expediente ART-YYYY-XXXX, permitiendo editar y actualizar el título en inglés al pasar a ENAGO, APC o publicación final.',
      'Solicitar revisión de Similitud Compilatio Magister+ (meta ≤ 20 %, máx. 3 intentos) y validar revistas en el Verificador de Revistas Científicas (Lista de Verificación: Idoneidad Editorial de Revistas).',
      'Agendar Mentoría científica, postular Libro/Capítulo editorial o notificar artículo publicado en Scopus.',
    ],
    dataSource: 'Tabla manuscript_dossiers + notificaciones en tiempo real',
  },
  {
    key: 'dashboard',
    moduleKey: 'dashboard',
    title: 'Dashboard Ejecutivo Institucional',
    category: 'Principal',
    href: '/',
    purpose:
      'Tablero gerencial con el pulso global del Departamento de Publicaciones filtrable por múltiples vigencias anuales y unidad académica.',
    uses: [
      'Monitorear KPIs consolidados de Scopus (AF-ID 60106970 Barranquilla y 60112687 Cúcuta), Sello Editorial, Revistas OJS, APC, ENAGO y Certificados.',
      'Identificar alertas operativas, compromisos presupuestales y distribución por cuartil SJR Q1–Q4.',
    ],
    dataSource: 'RPC PostgreSQL get_pubmanager_instant_kpis()',
  },
  {
    key: 'articulos',
    moduleKey: 'articulos',
    title: 'Expedientes y Trazabilidad 360° de Artículos (Metri-K)',
    category: 'Artículos y Apoyos',
    href: '/articulos',
    purpose:
      'Historia clínica integral de cada manuscrito a través de sus 4 etapas continuas: 1. Similitud → 2. Traducción ENAGO → 3. Pago APC → 4. Indexación Scopus.',
    uses: [
      'Filtrar cortes acumulados mediante la barra fija multi-año VIGENCIA (selección simultánea de varios años o histórico ≤ 2019).',
      'Coeditores de Facultad: abre prefiltrado en su unidad académica para seguimiento focalizado y carga de soportes.',
      'Auditar la bitácora inmutable de decisiones y exportar matriz ejecutiva para Vicerrectoría y Metri-K.',
    ],
    dataSource:
      'Tablas manuscript_dossiers, compilatio_reviews, apc_payments y scopus_institutional_publications',
  },
  {
    key: 'auditoria-retorno',
    moduleKey: 'auditoria-retorno',
    title: 'Auditoría Forense y Retorno Científico (APC + ENAGO)',
    category: 'Artículos y Apoyos',
    href: '/auditoria-retorno',
    purpose:
      'Consolida el Balance Global APC + ENAGO frente a la producción efectivamente indexada en Scopus, auditando filiación AF-ID, vigencia editorial y trazabilidad bilingüe.',
    uses: [
      'Medir la tasa de retorno efectivo sobre el universo auditable neto (aislando exentos OJS e histórico pre-nominal 2021–2023).',
      'Gestionar la recuperación de filiación AF-ID (60106970 Barranquilla y 60112687 Cúcuta) y desambiguar frente a homónimos externos.',
      'Ejecutar vigilancia activa de revistas vigentes vs. descontinuadas (Pre-corte vs. Post-corte según Scopus Source List).',
      'Conciliar manuscritos Español ↔ Inglés acotados por AU-ID sobre título, abstract y keywords.',
    ],
    dataSource:
      'Cruce apc_payments, translation_orders, scopus_institutional_publications y Scopus Source List',
  },
  {
    key: 'similitud',
    moduleKey: 'similitud',
    title: 'Similitud e Integridad Científica (Compilatio Magister+)',
    category: 'Artículos y Apoyos',
    href: '/similitud',
    purpose:
      'Registro y analítica interactiva de evaluaciones de originalidad textual y detección de escritura asistida por IA con barra fija multi-año VIGENCIA.',
    uses: [
      'Controlar tasas de aprobación (≤ 20 % de similitud y tope de 3 intentos) por facultad, posgrado y depositante Compilatio.',
      'Combinar vigencias anuales en la barra fija VIGENCIA y cruzar expedientes sincronizados con Ventanilla Docente.',
    ],
    dataSource: 'Tabla compilatio_reviews + consolidado Compilatio SHA-1',
  },
  {
    key: 'traducciones',
    moduleKey: 'traducciones',
    title: 'Traducciones y Edición Científica (ENAGO)',
    category: 'Artículos y Apoyos',
    href: '/traducciones',
    purpose:
      'Administra el fondo prepagado en dólares con Crimson Interactive / ENAGO y el consumo por encargo UNISIL con barra fija multi-año VIGENCIA.',
    uses: [
      'Monitorear saldo disponible en USD de la bolsa activa, conteo de palabras, cuartil destino y trazabilidad bilingüe.',
      'Filtrar múltiples años en la barra VIGENCIA y consultar en modo lectura los encargos por facultad.',
    ],
    dataSource: 'Tablas translation_orders y translation_deposits',
  },
  {
    key: 'apc',
    moduleKey: 'apc',
    title: 'Control de Pagos APC y Simulador Cambiario TRM',
    category: 'Artículos y Apoyos',
    href: '/apc',
    purpose:
      'Monitorea la ejecución de la bolsa presupuestal de APC, exposición cambiaria y retorno en Scopus con barra fija multi-año VIGENCIA.',
    uses: [
      'Valorizar compromisos en tránsito con la TRM Oficial diaria de la Superfinanciera (Datos Abiertos 32sa-8pi3) o escenario Holt.',
      'Cruzar vigencias anuales en la barra VIGENCIA, auditar convenios Read & Publish y verificar indexación con AF-ID 60106970 / 60112687.',
    ],
    dataSource: 'Tablas apc_payments, apc_annual_budgets y currency_trm_rates',
  },
  {
    key: 'scopus',
    moduleKey: 'scopus',
    title: 'Catálogo Institucional Scopus (AF-ID 60106970 y 60112687)',
    category: 'Artículos y Apoyos',
    href: '/scopus',
    purpose:
      'Repositorio relacional de la producción científica indexada en Elsevier Scopus bajo los perfiles oficiales de Sede Barranquilla (60106970) y Sede Cúcuta (60112687).',
    uses: [
      'Explorar producción multi-año con la barra fija VIGENCIA por facultad, cuartil SJR Q1–Q4, acceso abierto, colaboración internacional y 17 ODS.',
      'Garantizar atribución exacta a Unisimón excluyendo registros del homónimo externo USB Caracas (AF-ID 60026438).',
    ],
    dataSource: 'Tabla scopus_institutional_publications + Elsevier Scopus API',
  },
  {
    key: 'books',
    moduleKey: 'books',
    title: 'Catálogo Editorial de Libros, Bonga y Semáforo Minciencias',
    category: 'Sello Editorial',
    href: '/books',
    purpose:
      'Gobierna las obras de Acceso Abierto 100 % libre de Ediciones Unisimón desde recepción y arbitraje doble ciego hasta Cámara del Libro y Bonga.',
    uses: [
      'Emparejar ISBN impreso e ISBN digital desde Libros ISBN.csv (Cámara Colombiana del Libro) y enriquecer enlaces persistentes Bonga (hdl.handle.net/20.500.12442/...).',
      'Aplicar el Semáforo Preventivo Minciencias y la regla de extensión (< 49 págs. clasifica como NO_ESP, nunca como LIB).',
      'Controlar inventario físico de ejemplares institucionales y entregas.',
    ],
    dataSource:
      'Tablas books, book_chapters, book_peer_reviews, camlibro_isbn_records y minciencias_product_audits',
  },
  {
    key: 'journals',
    moduleKey: 'journals',
    title: 'Revistas Científicas OJS, Predictor SJR y Endogamia',
    category: 'Sello Editorial',
    href: '/journals',
    purpose:
      'Seguimiento bibliométrico y editorial de las 5 revistas científicas institucionales de la Universidad Simón Bolívar.',
    uses: [
      'Sincronizar fascículos desde OJS, cuartiles SCImago CSV e índice h / h5 exclusivamente desde Google Scholar.',
      'Simular umbrales de citación para ascenso de cuartil SJR/CiteScore y auditar banco de pares externos.',
    ],
    dataSource: 'Tablas journals, journal_articles, scimago_journals y google_scholar_profiles',
  },
  {
    key: 'mentorias',
    moduleKey: 'mentorias',
    title: 'Mentorías Científicas y Grupos Scienti',
    category: 'Formación y Acompañamiento',
    href: '/mentorias',
    purpose:
      'Registra sesiones de acompañamiento personalizado a investigadores y su articulación con los grupos categorizados en Scienti.',
    uses: [
      'Documentar acuerdos de escritura científica, adopción de Metri-K y cobertura de atención por facultad y sede.',
    ],
    dataSource: 'Tablas mentoring_sessions y scienti_groups',
  },
  {
    key: 'jornadas',
    moduleKey: 'jornadas',
    title: 'Jornadas de Capacitación Docente',
    category: 'Formación y Acompañamiento',
    href: '/jornadas',
    purpose:
      'Seguimiento de inscripciones, asistencia, satisfacción y certificación (≥ 80 % de asistencia) en ciclos formativos editoriales.',
    uses: [
      'Consultar participación por sesión y cobertura comparativa entre las sedes Barranquilla y Cúcuta.',
    ],
    dataSource: 'Tablas de jornadas y participantes',
  },
  {
    key: 'editors-school',
    moduleKey: 'editors-school',
    title: 'Escuela de Editores (PEC — SI2)',
    category: 'Formación y Acompañamiento',
    href: '/editors-school',
    purpose:
      'Trazabilidad académica de las cohortes formativas de semilleros editoriales y pasantías en revistas Unisimón.',
    uses: [
      'Gestionar calificaciones modulares, proyectos integradores y certificación por cohorte.',
    ],
    dataSource: 'Tablas editors_school_cohorts y editors_school_participants',
  },
  {
    key: 'aprobaciones',
    moduleKey: 'aprobaciones',
    title: 'Bandeja Rápida de Firmas, VoBo 1-Clic y Carga Masiva PDF',
    category: 'Administración y Avales',
    href: '/aprobaciones',
    purpose:
      'Acelera las firmas ejecutivas y avales institucionales eliminando la revisión dispersa por correo electrónico.',
    uses: [
      'Revisar facturas APC, cartas de aceptación, cotizaciones ENAGO y certificados en pantalla dividida.',
      'Otorgar VoBo o devolver trámites con observaciones trazables y cargar lotes PDF firmados con emparejamiento automático por QR o consecutivo.',
    ],
    dataSource: 'Tablas certificates y manuscript_dossiers + Supabase Storage',
  },
  {
    key: 'certificates',
    moduleKey: 'certificates',
    title: 'Gestión de Certificados y Avales Minciencias 2024 con QR',
    category: 'Administración y Avales',
    href: '/certificates',
    purpose:
      'Proyección automatizada (.docx y .pdf tamaño Carta) sobre los 8 productos oficiales Minciencias 2024 con código QR verificable.',
    uses: [
      'Generar avales de Sello Propio (precargados) y Editorial Externa (con certificado externo obligatorio), inyectar enlace Bonga y publicar PDF con consecutivo USB-YYYY-XXXXXX.',
    ],
    dataSource: 'Tabla certificates + verificador público /verificar/[code]',
  },
  {
    key: 'reports',
    moduleKey: 'reports',
    title: 'Centro de Informes Ejecutivos, CNA (34 Prog.), ODS y Auditor Minciencias',
    category: 'Analítica y Sistema',
    href: '/reports',
    purpose:
      'Generación de dossieres verificables para Vicerrectoría, acreditación de alta calidad CNA por programa académico y auditoría preventiva.',
    uses: [
      'Exportar dossieres para los 34 programas académicos, boletín ejecutivo e informes soportados en las fichas técnicas oficiales.',
    ],
    dataSource: 'Consolidado multitable PostgreSQL + Gemini AI',
  },
  {
    key: 'finances',
    moduleKey: 'finances',
    title: 'Finanzas DataWave, Órdenes de Compra y Conciliación',
    category: 'Exclusivo Jefatura',
    href: '/finances',
    purpose:
      'Control presupuestal del Centro de Costo 340201008 y cruce entre órdenes de compra DataWave y expedientes operativos.',
    uses: [
      'Auditar ejecución mensual por cuenta contable (52111901, 52111902) y conciliar órdenes de compra contra APC, Libros y bolsas ENAGO.',
    ],
    dataSource: 'Tablas finance_budget_accounts, finance_purchase_orders y finance_po_reconciliations',
    adminOnly: true,
  },
  {
    key: 'team',
    moduleKey: 'team',
    title: 'Evaluación Ponderada 360° del Equipo y Cumplimiento SLA',
    category: 'Exclusivo Jefatura',
    href: '/team',
    purpose:
      'Medición objetiva de cargas operativas, tiempos de respuesta en días hábiles y desempeño Base 100 por cohorte funcional.',
    uses: [
      'Parametrizar días máximos SLA por servicio, pesos porcentuales por perfil y auditar cuellos de botella.',
    ],
    dataSource: 'Tablas editorial_sla_policies y editorial_role_profiles',
    adminOnly: true,
  },
];

/* ─── 2. Rutas "¿Cómo hacer...?" (Diátaxis How-To Guides) ────────────────── */

const WORKFLOW_GUIDES: WorkflowGuide[] = [
  {
    id: 'ruta-ciclo-continuo-articulo',
    eyebrow: 'Ruta Paso a Paso 01',
    title:
      'Ruta 1 · Ciclo continuo de un Artículo (Similitud → Traducción → APC → Publicación en /solicitar)',
    badgeText: 'Expediente Único',
    badgeTone: 'primary',
    steps: [
      {
        stepNumber: 1,
        stepLabel: 'Paso 1',
        name: 'Radicación inicial y Similitud (≤ 20 %)',
        desc: 'En /solicitar el docente registra el manuscrito creando el expediente maestro ART-YYYY-XXXX. El gestor ejecuta Compilatio Magister+ (máximo 3 intentos; requiere ≤ 20 % para habilitar apoyos económicos).',
      },
      {
        stepNumber: 2,
        stepLabel: 'Paso 2',
        name: 'Amarre a Traducción ENAGO y título en inglés',
        desc: 'Al solicitar Traducción/Edición se selecciona el mismo expediente previo sin duplicarlo, validando el protocolo institucional de Idoneidad Editorial de Revistas y actualizando el título traducido al inglés (UNISIL-*).',
      },
      {
        stepNumber: 3,
        stepLabel: 'Paso 3',
        name: 'Solicitud de APC sobre el expediente vinculado',
        desc: 'Con carta de aceptación y factura se radica el APC enlazado al expediente, permitiendo ajustar el título definitivo en inglés antes de VoBo de Dirección, Vicerrectoría y giro Tesorería / DataWave.',
      },
      {
        stepNumber: 4,
        stepLabel: 'Paso 4',
        name: 'Notificación de Publicación y Conciliación Scopus',
        desc: 'Publicado el artículo con AF-ID 60106970 (Barranquilla) o 60112687 (Cúcuta), el sistema enlaza DOI, EID, cuartil SJR y conciliación Español ↔ Inglés directamente en Mi Panel 360°.',
      },
    ],
  },
  {
    id: 'ruta-certificados-qr',
    eyebrow: 'Ruta Paso a Paso 02',
    title:
      'Ruta 2 · Solicitud, revisión y firma digital con QR de Certificados y Avales Minciencias 2024',
    badgeText: 'Certificación con QR',
    badgeTone: 'info',
    steps: [
      {
        stepNumber: 1,
        stepLabel: 'Paso 1',
        name: 'Elección de origen y tipología (8 productos)',
        desc: 'El autor elige Sello Editorial Unisimón (precarga ISBN, capítulos y Bonga) o Editorial Externa (exige certificado externo adjunto) respetando topes de páginas (Cartilla ≤ 25, Manual ≤ 20, Boletín ≤ 8, LIB ≥ 49).',
      },
      {
        stepNumber: 2,
        stepLabel: 'Paso 2',
        name: 'Proyección Carta (.docx / .pdf) con Bonga y QR',
        desc: 'Gestión Editorial verifica metadatos, inyecta el handle persistente hdl.handle.net/20.500.12442/... y genera el documento con código único inmutable USB-YYYY-XXXXXX.',
      },
      {
        stepNumber: 3,
        stepLabel: 'Paso 3',
        name: 'Revisión de soportes y firma por autoridad',
        desc: 'En bandeja en_firma, Gestión de Firmas revisa soportes para firma del Vicerrector (LIB, CAP_LIB, LIB_DIV, LIB_FOR, MAN_GUI) o firma directa del Jefe de Publicaciones (ERL, NO_ESP, BOL).',
      },
      {
        stepNumber: 4,
        stepLabel: 'Paso 4',
        name: 'Descarga inmediata y verificación pública 24/7',
        desc: 'El investigador recibe notificación para descargar su PDF firmado y cualquier par evaluador externo valida autenticidad escaneando el QR hacia /verificar/[code] sin iniciar sesión.',
      },
    ],
  },
  {
    id: 'ruta-reclamacion-scopus-support',
    eyebrow: 'Ruta Paso a Paso 03 · Autores y Coordinación Scopus',
    title:
      'Ruta 3 · Cómo solicitar cambio de filiación AF-ID o reclamar artículos en elsevier.support/scopus/contact',
    badgeText: 'Guía Oficial Scopus 2026',
    badgeTone: 'warning',
    externalUrl: 'https://www.elsevier.support/scopus/contact',
    externalLabel: 'Abrir formulario oficial elsevier.support/scopus/contact',
    steps: [
      {
        stepNumber: 1,
        stepLabel: 'Paso 1',
        name: 'Verificar cobertura vigente, ventana de 4 semanas y PDF publicado',
        desc: 'Confirmar que hayan transcurrido mínimo 4 semanas para artículos faltantes (para corrección de filiación AF-ID de un artículo ya visible en Scopus se puede radicar de inmediato) y descargar el PDF publicado (DOI) revisando cómo quedó impresa la filiación: si por autocompletado editorial aparece "Barranquilla, Venezuela" o "Cúcuta, Venezuela", solicitar en paralelo a la revista corregir el país a "Colombia" (política "As published" de Scopus).',
      },
      {
        stepNumber: 2,
        stepLabel: 'Paso 2',
        name: 'Ingresar a elsevier.support/scopus/contact y elegir Rol y Motivo exactos',
        desc: 'Abrir https://www.elsevier.support/scopus/contact, seleccionar en Your Role la opción Author (con correo institucional @unisimon.edu.co) y en Contact Reason elegir Document Correction (para corregir la filiación del artículo hacia AF-ID 60106970 Barranquilla o 60112687 Cúcuta; se pueden incluir hasta <10 artículos propios en un mismo ticket).',
      },
      {
        stepNumber: 3,
        stepLabel: 'Paso 3',
        name: 'Pegar la plantilla técnica en inglés y adjuntar el PDF',
        desc: 'Copiar el bloque en inglés remitido por la Coordinación de Proyectos (EID, DOI, AU-ID, desambiguación geográfica frente a USB Caracas 60026438 y AF-ID objetivo), adjuntar en Attachments el PDF publicado y enviar. Si además su perfil AU-ID muestra otra institución, entrar a su perfil Scopus → Edit profile (Author Feedback Wizard) (~5 a 7 días hábiles).',
      },
      {
        stepNumber: 4,
        stepLabel: 'Paso 4',
        name: 'Reportar el código de ticket a Coordinación de Publicaciones (~21 días hábiles)',
        desc: 'Compartir el número de ticket asignado por Elsevier con Coordinación de Proyectos (fernando.penaranda@unisimon.edu.co) para seguimiento en /auditoria-retorno y verificación automática en vivo contra Elsevier API (~21 días hábiles para corrección de documento, ~17 días hábiles para documento faltante).',
      },
    ],
  },
  {
    id: 'ruta-atajos-moviles-vigencias',
    eyebrow: 'Ruta Paso a Paso 04 · Productividad Móvil',
    title:
      'Ruta 4 · Cómo personalizar tus 4 atajos rápidos de celular y filtrar múltiples vigencias anuales',
    badgeText: 'Mobile-First y Vigencias',
    badgeTone: 'success',
    steps: [
      {
        stepNumber: 1,
        stepLabel: 'Paso 1',
        name: 'Abrir configuración de barra móvil en /perfil',
        desc: 'Ingresa a Mi Perfil (/perfil) desde cualquier dispositivo y ubica la sección de personalización de accesos rápidos móviles habilitados según tu rol.',
      },
      {
        stepNumber: 2,
        stepLabel: 'Paso 2',
        name: 'Fijar hasta 4 módulos frecuentes',
        desc: 'Selecciona hasta 4 módulos prioritarios (ej. Mi Panel, Ventanilla, Aprobaciones o Artículos) y guarda cambios: la barra inferior del celular se actualiza de inmediato.',
      },
      {
        stepNumber: 3,
        stepLabel: 'Paso 3',
        name: 'Combinar años en la barra fija VIGENCIA',
        desc: 'En los tableros analíticos, toca varios años consecutivos o alternos en la barra superior VIGENCIA (ej. 2024 + 2025 o ≤ 2019) para recalcular KPIs y tablas sobre el corte acumulado.',
      },
      {
        stepNumber: 4,
        stepLabel: 'Paso 4',
        name: 'Compartir enlace exacto con filtros activos',
        desc: 'Pulsa Compartir vista en la cabecera para copiar o enviar por WhatsApp/correo la URL sincronizada con pestaña, vigencias y criterios de búsqueda activos.',
      },
    ],
  },
  {
    id: 'ruta-libros-bonga-minciencias',
    eyebrow: 'Ruta Paso a Paso 05 · Sello Editorial',
    title:
      'Ruta 5 · Obra Editorial de Acceso Abierto (OMP → Cámara del Libro → Bonga → Minciencias)',
    badgeText: 'Sello Editorial',
    badgeTone: 'neutral',
    steps: [
      {
        stepNumber: 1,
        stepLabel: 'Paso 1',
        name: 'Postulación, Compilatio y Comité Editorial',
        desc: 'Recepción de la obra completa o compilada, verificación de originalidad en Compilatio Magister+ y aval de apertura del Comité Editorial.',
      },
      {
        stepNumber: 2,
        stepLabel: 'Paso 2',
        name: 'Arbitraje doble ciego (≥ 2 pares externos)',
        desc: 'Evaluación anónima por mínimo 2 pares académicos externos a Unisimón con actas firmadas y verificación de extensión (≥ 49 págs. para LIB).',
      },
      {
        stepNumber: 3,
        stepLabel: 'Paso 3',
        name: 'Registro ISBN unificado y DOI Crossref',
        desc: 'Trámite ante la Cámara Colombiana del Libro emparejando ISBN impreso e ISBN digital en un único registro maestro y marcación ONIX 3.0.',
      },
      {
        stepNumber: 4,
        stepLabel: 'Paso 4',
        name: 'Enriquecimiento Bonga y Semáforo Verde',
        desc: 'Publicación abierta gratuita en Bonga DSpace (hdl.handle.net/20.500.12442/...) y verificación 100 % en el Semáforo Preventivo Minciencias.',
      },
    ],
  },
];

/* ─── 3. Diez Fichas Técnicas Oficiales de Indicadores (CNA / MinTIC 1519) ── */

const BIBLIOMETRIC_METHODOLOGY_ROWS: BibliometricMethodologyRow[] = [
  {
    id: 'sjr-publindex',
    order: 1,
    indicator: 'Cuartil SJR (Q1–Q4) y Homologación Publindex',
    source: 'SCImago Journal & Country Rank (CSV Oficial)',
    domainTag: 'Homologación A1–C',
    domainTone: 'primary',
    formulaRule:
      'Ordena revistas por categoría según citaciones ponderadas de 3 años. Homologación Minciencias vigente: Q1 = A1, Q2 = A2, Q3 = B y Q4 = C sobre el último corte cerrado.',
    unitMeasure: 'Cuartil ordinal (Q1–Q4) / Categoría A1–C',
    updateFrequency: 'Anual (corte oficial SCImago)',
    auditCriterion:
      'Aplica a elegibilidad de apoyos APC, evaluación de revistas propias OJS y clasificación de producción en dossieres CNA por programa.',
  },
  {
    id: 'citescore-scopus',
    order: 2,
    indicator: 'CiteScore y Citaciones en Scopus',
    source: 'API Oficial Elsevier Scopus (Serial Title & Search)',
    domainTag: 'Impacto Científico',
    domainTone: 'info',
    formulaRule:
      'CiteScore = Citaciones en el año t a documentos publicados en [t−3, t] ÷ Total de documentos primarios indexados en [t−3, t]. Alimenta el conteo de citas por artículo apoyado.',
    unitMeasure: 'Promedio de citas por documento (ventana 4 años)',
    updateFrequency: 'Anual oficial + CiteScore Tracker mensual',
    auditCriterion:
      'Excluye preprints, reseñas de libros y resúmenes de congresos conforme al Scopus Content Coverage Guide (Junio 2026).',
  },
  {
    id: 'h-index-scholar',
    order: 3,
    indicator: 'Índice h e Índice h5 de Revistas e Investigadores',
    source: 'Google Scholar Institucional (Fuente Exclusiva)',
    domainTag: 'Visibilidad 5 Años',
    domainTone: 'primary',
    formulaRule:
      'Mayor número h de publicaciones que poseen al menos h citaciones cada una (h5 restringido a los últimos 5 años completos). Regla inquebrantable: jamás es sobrescrito por OpenAlex.',
    unitMeasure: 'Índice entero (h / h5)',
    updateFrequency: 'Sincronización periódica controlada',
    auditCriterion:
      'OpenAlex aporta conteos complementarios de ciencia abierta, pero Google Scholar es la única fuente maestra autorizada para h y h5 de las 5 revistas Unisimón.',
  },
  {
    id: 'afid-unisimon',
    order: 4,
    indicator: 'Filiación Institucional Scopus (AF-ID)',
    source: 'Elsevier Scopus Affiliation Profile (IPW)',
    domainTag: 'Identidad Institucional',
    domainTone: 'success',
    formulaRule:
      'Consolida documentos indexados bajo AF-ID 60106970 (Sede Barranquilla) + AF-ID 60112687 (Sede Cúcuta), aplicando exclusión y desambiguación frente a USB Caracas (AF-ID 60026438).',
    unitMeasure: 'Documentos primarios con AF-ID oficial',
    updateFrequency: 'Sincronización continua API + curaduría IPW',
    auditCriterion:
      'Exige firma institucional Universidad Simón Bolívar y correo @unisimon.edu.co; desvíos de filiación se reclaman ante Scopus Support (SLA ~21 días hábiles).',
  },
  {
    id: 'retorno-efectivo-apc-enago',
    order: 5,
    indicator: 'Tasa de Retorno Efectivo (APC + ENAGO)',
    source: 'Cruce apc_payments + translation_orders + Scopus',
    domainTag: 'Retorno de Inversión',
    domainTone: 'primary',
    formulaRule:
      'Retorno Efectivo (%) = (Apoyos auditables indexados en Scopus con AF-ID Unisimón ÷ Universo Auditable Neto) × 100, aislando exentos OJS propios e histórico pre-nominal 2021–2023.',
    unitMeasure: 'Porcentaje de conversión verificada (%)',
    updateFrequency: 'Tiempo real en /auditoria-retorno',
    auditCriterion:
      'Evita subestimar o distorsionar el retorno separando traducciones institucionales internas (revistas OJS) y registros globales 2021–2023 previos a trazabilidad nominal.',
  },
  {
    id: 'auditoria-forense-corte-scopus',
    order: 6,
    indicator: 'Auditoría Forense de Revistas Scopus (Pre-corte vs. Post-corte)',
    source: 'Elsevier Scopus Source List (Active & Discontinued)',
    domainTag: 'Vigilancia Forense',
    domainTone: 'warning',
    formulaRule:
      'Compara fecha_pago / publicación frente a coverageEndYear y latestScopusDocDate: antes del cese es Descontinuada Pre-corte (cobertura legítima conservada); después es Alerta Post-corte.',
    unitMeasure: 'Clasificación forense por expediente',
    updateFrequency: 'Mensual (actualización Scopus Source List)',
    auditCriterion:
      'Sustenta ante Control Interno que giros ejecutados cuando la revista estaba vigente conservan validez bibliométrica en Scopus aunque el título cese años después.',
  },
  {
    id: 'conciliacion-semantica-bilingue',
    order: 7,
    indicator: 'Conciliación Semántica Bilingüe (Español ↔ Inglés)',
    source: 'Motor Bilingüe SIGED acotado por Scopus AU-ID',
    domainTag: 'Trazabilidad ENAGO',
    domainTone: 'info',
    formulaRule:
      'Restringe candidatos al perfil AU-ID del autor y calcula similitud interlingüe sobre título en español (UNISIL) vs. título, abstract y keywords publicados en inglés con verificación asistida.',
    unitMeasure: 'Paridad verificada Español ↔ Inglés (EID)',
    updateFrequency: 'Continua al sincronizar Scopus y expedientes',
    auditCriterion:
      'Resuelve cambios de título editorial durante el arbitraje internacional sin generar falsos positivos entre autores de distintas disciplinas.',
  },
  {
    id: 'valorizacion-trm-compromisos',
    order: 8,
    indicator: 'Valorización Cambiaria TRM y Compromisos APC',
    source: 'Superfinanciera Datos Abiertos (32sa-8pi3) + DataWave',
    domainTag: 'Presupuesto y TRM',
    domainTone: 'warning',
    formulaRule:
      'Pagos ejecutados toman el desembolso contable real en COP (DataWave CC 340201008); facturas aprobadas en tránsito multiplican divisa original (USD/EUR/GBP/CHF) por TRM Oficial diaria o Holt.',
    unitMeasure: 'Pesos colombianos (COP) y ejecución (%)',
    updateFrequency: 'Diaria automática (TRM Superfinanciera)',
    auditCriterion:
      'Concilia compromisos operativos frente a cuentas contables 52111901 y 52111902 sin mezclar proyecciones cambiarias con giros cerrados en Tesorería.',
  },
  {
    id: 'evaluacion-360-equipo-sla',
    order: 9,
    indicator: 'Evaluación 360° del Equipo Editorial (Base 100) y SLAs',
    source: 'editorial_sla_policies + editorial_role_profiles',
    domainTag: 'Desempeño y SLA',
    domainTone: 'accent',
    formulaRule:
      'Puntaje Base 100 = Σ [ Peso_i × min(130 %, Gestión_i ÷ Media_Cohorte_i) ] integrado con el % de atención dentro del SLA medido en días hábiles de Colombia.',
    unitMeasure: 'Índice ponderado Base 100 y % cumplimiento SLA',
    updateFrequency: 'Tiempo real por vigencia y cohorte',
    auditCriterion:
      'Compara únicamente pares de la misma cohorte funcional (Coeditores de Facultad entre sí; Apoyo Transversal entre sí) descontando fines de semana y festivos colombianos.',
  },
  {
    id: 'elegibilidad-libros-lib-noesp',
    order: 10,
    indicator: 'Elegibilidad de Libros de Investigación (LIB vs NO_ESP)',
    source: 'Libros ISBN.csv (Cámara del Libro) + Bonga DSpace',
    domainTag: 'Sello Editorial y CNA',
    domainTone: 'success',
    formulaRule:
      'Unifica ISBN impreso + digital por título y enlaza handle hdl.handle.net/20.500.12442/... en modo enriquecimiento. Regla UNESCO/Minciencias: obras con < 49 páginas son NO_ESP, nunca LIB.',
    unitMeasure: 'Obras elegibles LIB vs. apropiación NO_ESP',
    updateFrequency: 'En cada corte editorial y auditoría preventiva',
    auditCriterion:
      'Impide altas silenciosas sin confirmación humana y protege la ventana de medición separando cartillas pedagógicas (< 49 págs.) de libros de investigación arbitrados.',
  },
];

/* ─── Bloques Oficiales Elsevier Scopus (Guía Junio 2026 / SLAs Oct 2025) ── */

const SCOPUS_SOURCE_SEGMENTS: MetrikSegmentItem[] = [
  {
    id: 'scopus-active-journals',
    label: 'Fuentes activas indexadas',
    value: 31570,
    tone: 'primary',
    detail: '31.570 activas (64,9 %)',
  },
  {
    id: 'scopus-discontinued-sources',
    label: 'Fuentes descontinuadas / inactivas',
    value: 16790,
    tone: 'warning',
    detail: '16.790 descontinuadas (35,1 %)',
  },
];

const SCOPUS_RULE_BLOCKS: ScopusRuleBlock[] = [
  {
    id: 'scopus-csab-coverage',
    eyebrow: 'Cobertura y Reevaluación CSAB',
    title: 'Universo Scopus Source List y Regla Pre-corte vs. Post-corte',
    summary:
      '31.570 fuentes activas frente a 16.790 descontinuadas (35,1 % histórico), actualización mensual, suspensión de flujo por Outlier Performance y conservación del registro pre-corte.',
    searchKeywords:
      'csab 31.570 31570 16.790 16790 35,1% 49.382 29.905 8.905 gold oa descontinuadas reevaluacion outlier performance suspension flujo pre-corte post-corte re-evaluation@scopus.com',
  },
  {
    id: 'scopus-ingestion-doc-types',
    eyebrow: 'Ingesta y Tipologías Documentales',
    title: 'Tiempos Oficiales de Indexación y Exclusiones Métricas en Scopus',
    summary:
      '2–3 semanas en e-Feeds XML (> 95 % de revistas), ~4 días en Articles-in-Press (AiP, 10.179+ revistas), 4–5 semanas físico; Preprints, Book reviews y Meeting abstracts NO suman métricas.',
    searchKeywords:
      'ingesta 2-3 semanas 2 a 3 semanas e-feeds xml 95% 4 dias articles-in-press aip pubstage 10.179 4-5 semanas fisico preprints arxiv ssrn research square biorxiv medrxiv book reviews conference meeting abstracts citaciones',
  },
  {
    id: 'scopus-support-slas',
    eyebrow: 'Scopus Support · Octubre 2025',
    title: 'Matriz Oficial de SLAs de Reclamación y Formulario elsevier.support/scopus/contact',
    summary:
      '~21 días hábiles para corrección de filiación AF-ID en elsevier.support/scopus/contact (Your Role: Author → Contact Reason: Document Correction + PDF, regla "As published"), ~17 días hábiles para documento faltante y ~5–7 días hábiles vía AFW / IPW.',
    searchKeywords:
      'scopus support octubre 2025 sla 21 dias habiles 17 dias habiles 5 a 7 dias habiles 7 dias 4 semanas afw author feedback wizard ipw institution profile wizard out of scope 60106970 60112687 60026438 au-id af-id elsevier.support/scopus/contact your role author contact reason document correction as published venezuela colombia pdf attachments',
  },
];

/* ─── 4. Glosario Oficial NTC 5854 (24 Términos) + 8 Productos Minciencias ── */

const GLOSSARY_ROWS: GlossaryTermRow[] = [
  {
    id: 'glos-af-id',
    term: 'AF-ID (60106970 / 60112687)',
    category: 'Bibliometría y Scopus',
    definition:
      'Affiliation Identifier único en Elsevier Scopus para la Universidad Simón Bolívar: 60106970 (Sede Barranquilla) y 60112687 (Sede Cúcuta). Desambigua la producción propia frente a USB Caracas (60026438).',
  },
  {
    id: 'glos-au-id',
    term: 'AU-ID',
    category: 'Bibliometría y Scopus',
    definition:
      'Scopus Author Identifier asignado algorítmicamente a cada investigador para consolidar sus publicaciones, citaciones, índice h en Scopus y acotar la conciliación bilingüe Español ↔ Inglés.',
  },
  {
    id: 'glos-eid',
    term: 'EID',
    category: 'Bibliometría y Scopus',
    definition:
      'Electronic Identifier único de cada registro bibliográfico dentro de Elsevier Scopus (formato 2-s2.0-...), utilizado en SIGED como llave primaria inmutable de indexación efectiva.',
  },
  {
    id: 'glos-aip',
    term: 'Article-in-Press (AiP)',
    category: 'Bibliometría y Scopus',
    definition:
      'Artículo aceptado y revisado por pares publicado anticipadamente en línea (PUBSTAGE(AIP)) en 10.179+ revistas de 15 editoriales; aparece en Scopus en ~4 días y se deduplica al salir el fascículo final.',
  },
  {
    id: 'glos-csab',
    term: 'CSAB',
    category: 'Bibliometría y Scopus',
    definition:
      'Content Selection and Advisory Board: comité científico independiente de 17 Subject Chairs que evalúa admisiones y reevalúa revistas en Scopus, suspendiendo el flujo editorial ante alertas éticas u Outlier Performance.',
  },
  {
    id: 'glos-afw-ipw',
    term: 'AFW / IPW',
    category: 'Bibliometría y Scopus',
    definition:
      'Author Feedback Wizard (portal para unificar perfiles AU-ID y asociar obras en ~5–7 días hábiles) e Institution Profile Wizard (canal autorizado para administrar variantes de filiación institucional AF-ID).',
  },
  {
    id: 'glos-sjr',
    term: 'SJR',
    category: 'Bibliometría y Scopus',
    definition:
      'SCImago Journal Rank: métrica de prestigio ponderado en ventana de 3 años que clasifica las revistas en cuartiles Q1 (25 % superior), Q2, Q3 y Q4 para homologación Publindex / Minciencias.',
  },
  {
    id: 'glos-citescore-tracker',
    term: 'CiteScore Tracker',
    category: 'Bibliometría y Scopus',
    definition:
      'Indicador mensual dinámico de Elsevier Scopus que proyecta en tiempo real el desempeño de citaciones de una revista durante el año en curso con la misma fórmula de 4 años del CiteScore anual.',
  },
  {
    id: 'glos-indice-h-h5',
    term: 'Índice h / h5',
    category: 'Bibliometría y Scopus',
    definition:
      'Indicador que equilibra productividad y citación; en las 5 revistas científicas de Unisimón su única fuente oficial es Google Scholar (h5 mide los últimos 5 años completos y nunca se sobrescribe con OpenAlex).',
  },
  {
    id: 'glos-open-access',
    term: 'Open Access (Gold, Hybrid, Green, Bronze)',
    category: 'Apoyos APC y ENAGO',
    definition:
      'Rutas de acceso abierto: Gold (revista 100 % abierta), Hybrid (artículo liberado vía APC o acuerdo Read & Publish), Green (autoarchivo permitido en repositorio institucional como Bonga) y Bronze (lectura gratuita sin licencia abierta explícita).',
  },
  {
    id: 'glos-apc',
    term: 'APC',
    category: 'Apoyos APC y ENAGO',
    definition:
      'Article Processing Charge: cargo editorial internacional para publicar en Acceso Abierto inmediato, sujeto en Unisimón a Compilatio ≤ 20 %, validación de cobertura vigente en Scopus y trazabilidad TRM / DataWave.',
  },
  {
    id: 'glos-read-publish',
    term: 'Read & Publish',
    category: 'Apoyos APC y ENAGO',
    definition:
      'Acuerdos transformativos suscritos vía Consorcio Colombia que habilitan exención total o descuento porcentual en APC para autores de correspondencia con correo institucional @unisimon.edu.co.',
  },
  {
    id: 'glos-unisil',
    term: 'UNISIL',
    category: 'Apoyos APC y ENAGO',
    definition:
      'Prefijo del código consecutivo oficial (UNISIL-*) asignado a cada encargo de traducción académica o revisión de estilo en inglés ejecutado sobre la bolsa prepagada con Crimson Interactive / ENAGO.',
  },
  {
    id: 'glos-compilatio',
    term: 'Compilatio Magister+',
    category: 'Apoyos APC y ENAGO',
    definition:
      'Sistema institucional de integridad científica que audita porcentaje de similitud textual (umbral obligatorio ≤ 20 % y máximo 3 intentos por manuscrito), textos sospechosos y escritura asistida por IA.',
  },
  {
    id: 'glos-ojs',
    term: 'OJS',
    category: 'Sello Editorial y Bonga',
    definition:
      'Open Journal Systems (PKP): plataforma de gestión editorial y arbitraje donde operan las 5 revistas científicas institucionales de Unisimón con sincronización de metadatos y DOI hacia SIGED.',
  },
  {
    id: 'glos-omp',
    term: 'OMP',
    category: 'Sello Editorial y Bonga',
    definition:
      'Open Monograph Press (PKP): plataforma para administrar el flujo editorial de libros y capítulos, dictámenes de evaluación doble ciego por pares externos y metadatos ONIX 3.0.',
  },
  {
    id: 'glos-bonga',
    term: 'Repositorio Bonga',
    category: 'Sello Editorial y Bonga',
    definition:
      'Repositorio institucional DSpace de Acceso Abierto gratuito de la Universidad Simón Bolívar; preserva la producción con handle persistente https://hdl.handle.net/20.500.12442/... inyectado en certificados.',
  },
  {
    id: 'glos-lib',
    term: 'LIB',
    category: 'Certificados Minciencias',
    definition:
      'Libro Resultado de Investigación (Producto 1 Minciencias 2024): obra inédita derivada de proyecto, evaluada por ≥ 2 pares externos doble ciego, con ISBN y extensión ≥ 49 páginas; genera paquete doble firmado por el Vicerrector.',
  },
  {
    id: 'glos-cap-lib',
    term: 'CAP_LIB',
    category: 'Certificados Minciencias',
    definition:
      'Capítulo en Libro Resultado de Investigación (Producto 2 Minciencias 2024): contribución original e independiente en obra compilatoria arbitrada por ≥ 2 pares externos; genera paquete doble firmado por el Vicerrector.',
  },
  {
    id: 'glos-libdiv-libfor-mangui',
    term: 'LIB_DIV / LIB_FOR / MAN_GUI',
    category: 'Certificados Minciencias',
    definition:
      'Productos 5, 6 y 7 Minciencias 2024 con certificado único firmado por el Vicerrector: Libro de Divulgación (Comité Editorial), Libro de Formación (adoptado en syllabus) y Manuales/Guías Especializadas.',
  },
  {
    id: 'glos-erl',
    term: 'ERL',
    category: 'Certificados Minciencias',
    definition:
      'Ediciones de Revistas Científicas o Libros de Investigación (Producto 3 Minciencias 2024): certifica el rol académico de Editor General, Editor Invitado o Compilador; firma el Jefe de Publicaciones.',
  },
  {
    id: 'glos-no-esp',
    term: 'NO_ESP',
    category: 'Certificados Minciencias',
    definition:
      'Publicaciones Editoriales No Especializadas (Producto 4 Minciencias 2024): apropiación social con topes estrictos de páginas (Cartilla ≤ 25, Manual ≤ 20, Boletín ≤ 8) u obras < 49 págs.; firma el Jefe de Publicaciones.',
  },
  {
    id: 'glos-bol',
    term: 'BOL',
    category: 'Certificados Minciencias',
    definition:
      'Boletines Divulgativos de Resultado de Investigación (Producto 8 Minciencias 2024): publicación seriada de periodicidad regular que comunica resultados investigativos; firma el Jefe de Publicaciones.',
  },
  {
    id: 'glos-vobo',
    term: 'VoBo',
    category: 'Certificados Minciencias',
    definition:
      'Visto Bueno digital auditable registrado en SIGED en cada compuerta de control (Publicaciones, Coordinación de Proyectos, Gestión de Firmas, Dirección de Investigación y Vicerrectoría).',
  },
];

const MINCIENCIAS_CERT_REFERENCE_ROWS: MincienciasCertReferenceRow[] = [
  {
    id: 'prod-1-lib',
    order: 1,
    code: '1. LIB',
    productName: 'Libro Resultado de Investigación',
    blockName: 'Nuevo Conocimiento',
    signerTitle: 'Vicerrector de Investigación',
    signerDetail: 'Dr. Luis Eduardo Ortiz Ospino (revisa Lizyany Coronado)',
    signerTone: 'primary',
    packageLabel: 'Paquete doble (Aval + Créditos)',
    requirementsAndCaps:
      'Extensión obligatoria ≥ 49 páginas, ISBN oficial, arbitraje doble ciego por ≥ 2 pares externos, vínculo con proyecto financiado y enlace Bonga. En origen externo exige certificado de la editorial externa.',
  },
  {
    id: 'prod-2-cap-lib',
    order: 2,
    code: '2. CAP_LIB',
    productName: 'Capítulo en Libro Resultado de Investigación',
    blockName: 'Nuevo Conocimiento',
    signerTitle: 'Vicerrector de Investigación',
    signerDetail: 'Dr. Luis Eduardo Ortiz Ospino (revisa Lizyany Coronado)',
    signerTone: 'primary',
    packageLabel: 'Paquete doble (Aval + Créditos)',
    requirementsAndCaps:
      'ISBN del libro contenedor, páginas inicial–final verificadas, arbitraje por ≥ 2 pares externos doble ciego y soporte de financiación. En origen externo exige certificado oficial de la editorial.',
  },
  {
    id: 'prod-3-erl',
    order: 3,
    code: '3. ERL',
    productName: 'Ediciones de Revistas Científicas o Libros de Investigación',
    blockName: 'Divulgación Pública',
    signerTitle: 'Jefe de Publicaciones',
    signerDetail: 'Jorge Armando Navarro Beltrán',
    signerTone: 'info',
    packageLabel: 'Certificado único',
    requirementsAndCaps:
      'Acreditación verificada como Editor(a) General, Editor(a) Invitado(a) o Compilador(a) con ISSN/ISBN, volumen/fascículo o página legal de créditos editoriales.',
  },
  {
    id: 'prod-4-no-esp',
    order: 4,
    code: '4. NO_ESP',
    productName: 'Publicación Editorial No Especializada (Cartilla, Manual o Boletín)',
    blockName: 'Divulgación Pública',
    signerTitle: 'Jefe de Publicaciones',
    signerDetail: 'Jorge Armando Navarro Beltrán',
    signerTone: 'info',
    packageLabel: 'Certificado único',
    requirementsAndCaps:
      'Topes máximos estrictos Minciencias 2024: Cartilla ≤ 25 páginas, Manual no especializado ≤ 20 páginas, Boletín ≤ 8 páginas (incluye obras < 49 págs. no elegibles como LIB).',
  },
  {
    id: 'prod-5-lib-div',
    order: 5,
    code: '5. LIB_DIV',
    productName: 'Libro o Capítulo de Divulgación de Investigación y/o Compilación',
    blockName: 'Divulgación Pública',
    signerTitle: 'Vicerrector de Investigación',
    signerDetail: 'Dr. Luis Eduardo Ortiz Ospino (revisa Lizyany Coronado)',
    signerTone: 'primary',
    packageLabel: 'Certificado único',
    requirementsAndCaps:
      'ISBN oficial, concepto favorable de Comité Editorial, lenguaje accesible para público amplio y depósito en Bonga (o certificado de editorial externa cuando aplique).',
  },
  {
    id: 'prod-6-lib-for',
    order: 6,
    code: '6. LIB_FOR',
    productName: 'Libro de Formación',
    blockName: 'Formación del Recurso Humano',
    signerTitle: 'Vicerrector de Investigación',
    signerDetail: 'Dr. Luis Eduardo Ortiz Ospino (revisa Lizyany Coronado)',
    signerTone: 'primary',
    packageLabel: 'Certificado único',
    requirementsAndCaps:
      'ISBN oficial, arbitraje pedagógico documentado y constancia formal de adopción curricular en syllabus o programa analítico de asignatura Unisimón.',
  },
  {
    id: 'prod-7-man-gui',
    order: 7,
    code: '7. MAN_GUI',
    productName: 'Manuales y Guías Especializadas',
    blockName: 'Divulgación Pública',
    signerTitle: 'Vicerrector de Investigación',
    signerDetail: 'Dr. Luis Eduardo Ortiz Ospino (revisa Lizyany Coronado)',
    signerTone: 'primary',
    packageLabel: 'Certificado único',
    requirementsAndCaps:
      'Protocolo o guía técnico-metodológica derivada directamente de proyecto de investigación formal (código y acta), con ISBN / depósito legal y alojamiento verificable.',
  },
  {
    id: 'prod-8-bol',
    order: 8,
    code: '8. BOL',
    productName: 'Boletín Divulgativo de Resultado de Investigación',
    blockName: 'Divulgación Pública',
    signerTitle: 'Jefe de Publicaciones',
    signerDetail: 'Jorge Armando Navarro Beltrán',
    signerTone: 'info',
    packageLabel: 'Certificado único',
    requirementsAndCaps:
      'Publicación seriada con ISSN o registro seriado institucional, periodicidad regular verificada (mensual, trimestral o semestral), tope orientativo ≤ 8 págs. y enlace Bonga.',
  },
];

/* ─── 6. Directorio Oficial de Contacto Humano (WCAG 2.2 · 3.2.6) ────────── */

const TEAM_MASTER_BY_ID = new Map(PUBLICACIONES_TEAM_MASTER.map((m) => [m.id, m]));

function resolveDirectoryEmail(teamMasterId: string, fallbackEmail: string): string {
  return TEAM_MASTER_BY_ID.get(teamMasterId)?.email || fallbackEmail;
}

const HUMAN_DIRECTORY_ITEMS: HumanDirectoryItem[] = [
  {
    id: 'dir-fac-admin',
    teamMasterId: 'team-yessica-munoz',
    unitLabel: 'Administración y Negocios',
    canonicalFaculty: 'Administración y Negocios',
    scopeBadge: 'Facultad',
    scopeTone: 'primary',
    personLabel: 'Yessica Muñoz Reyes',
    roleSummary: 'Gestora Editorial de Libros · Coeditora Desarrollo Gerencial',
    fallbackEmail: 'yessica.munoz@unisimon.edu.co',
    campus: 'Barranquilla',
  },
  {
    id: 'dir-fac-juridicas',
    teamMasterId: 'team-heidy-borja',
    unitLabel: 'Ciencias Jurídicas y Sociales',
    canonicalFaculty: 'Ciencias Jurídicas y Sociales',
    scopeBadge: 'Facultad',
    scopeTone: 'primary',
    personLabel: 'Heidy Borja Vargas',
    roleSummary: 'Gestora de Facultad · Coeditora Revista Psicogente',
    fallbackEmail: 'heidy.borja@unisimon.edu.co',
    campus: 'Barranquilla',
  },
  {
    id: 'dir-fac-basicas',
    teamMasterId: 'team-jair-padilla',
    unitLabel: 'Ciencias Básicas y Biomédicas',
    canonicalFaculty: 'Ciencias Básicas y Biomédicas',
    scopeBadge: 'Facultad',
    scopeTone: 'primary',
    personLabel: 'Jair Padilla García',
    roleSummary: 'Gestor de Facultad · Coeditor Educación y Humanismo',
    fallbackEmail: 'jair.padillag@unisimon.edu.co',
    campus: 'Barranquilla',
  },
  {
    id: 'dir-fac-ingenierias',
    teamMasterId: 'team-alejandro-corrales',
    unitLabel: 'Facultad de Ingenierías',
    canonicalFaculty: 'Facultad de Ingenierías',
    scopeBadge: 'Facultad',
    scopeTone: 'primary',
    personLabel: 'Alejandro Corrales Barrera',
    roleSummary: 'Gestor de Facultad · Coeditor Inv. e Innovación en Ingenierías',
    fallbackEmail: 'alejandro.corrales@unisimon.edu.co',
    campus: 'Barranquilla',
  },
  {
    id: 'dir-fac-salud',
    teamMasterId: 'team-wendy-almendrales',
    unitLabel: 'Ciencias de la Salud',
    canonicalFaculty: 'Ciencias de la Salud',
    scopeBadge: 'Facultad',
    scopeTone: 'primary',
    personLabel: 'Wendy Almendrales Escobar',
    roleSummary: 'Gestora de Facultad · Coeditora Revista Justicia',
    fallbackEmail: 'wendy.almendrales@unisimon.edu.co',
    campus: 'Barranquilla',
  },
  {
    id: 'dir-depto-humanas',
    teamMasterId: 'team-danilo-valenzuela',
    unitLabel: 'Depto. Ciencias Sociales y Humanas',
    canonicalFaculty: 'Departamento de Ciencias Sociales y Humanas',
    scopeBadge: 'Facultad',
    scopeTone: 'primary',
    personLabel: 'Danilo Valenzuela Luna',
    roleSummary: 'Gestor Metri-K · Responsable Depto. Ciencias Sociales y Humanas',
    fallbackEmail: 'danilo.valenzuela@unisimon.edu.co',
    campus: 'Barranquilla',
  },
  {
    id: 'dir-sede-cucuta',
    teamMasterId: 'team-sede-cucuta',
    unitLabel: 'Sede Cúcuta',
    canonicalFaculty: null,
    scopeBadge: 'Sede Cúcuta',
    scopeTone: 'info',
    personLabel: 'Coord. Investigación Cúcuta (Fanny Pierina Ortega)',
    roleSummary: 'Enlace Editorial, Solicitudes de Artículos y Mentorías en Cúcuta',
    fallbackEmail: 'investigacioncucuta@unisimon.edu.co',
    campus: 'Cúcuta',
  },
  {
    id: 'dir-apc-enago',
    teamMasterId: 'team-fernando-penaranda',
    unitLabel: 'Pagos APC y ENAGO',
    canonicalFaculty: null,
    scopeBadge: 'Transversal',
    scopeTone: 'success',
    personLabel: 'Fernando Peñaranda',
    roleSummary: 'Coordinador de Proyectos (APC, Traducciones UNISIL y Auditoría AF-ID)',
    fallbackEmail: 'fernando.penaranda@unisimon.edu.co',
    campus: 'Barranquilla',
  },
  {
    id: 'dir-similitud-transversal',
    teamMasterId: 'team-juan-pinerez',
    unitLabel: 'Similitud Transversal',
    canonicalFaculty: null,
    scopeBadge: 'Transversal',
    scopeTone: 'success',
    personLabel: 'Juan Fernando Piñerez',
    roleSummary: 'Líder Transversal Compilatio Magister+ (Doctorados, Posgrados y Multifacultad)',
    fallbackEmail: 'juan.pinerez@unisimon.edu.co',
    campus: 'Barranquilla',
  },
  {
    id: 'dir-firmas-vicerrectoria',
    teamMasterId: 'team-lizyany-coronado',
    unitLabel: 'Firmas Vicerrectoría',
    canonicalFaculty: null,
    scopeBadge: 'Transversal',
    scopeTone: 'warning',
    personLabel: 'Lizyany Coronado',
    roleSummary: 'Gestora de Firmas y Avales Minciencias (Bandeja Vicerrectoría)',
    fallbackEmail: 'lizyany.coronado@unisimon.edu.co',
    campus: 'Barranquilla',
  },
];

const FEEDBACK_TYPE_LABELS: Record<string, string> = {
  sugerencia: 'Sugerencia de mejora',
  dato: 'Ajuste o revisión de un dato / métrica',
  permiso: 'Solicitud sobre vista o permiso de mi rol',
  incidencia: 'Reportar incidencia técnica',
};

export default function AyudaPage() {
  const { profile, hasAccess } = useAuth();

  // Lazy URL state initialization without cascading useEffect setState
  const [activeTab, setActiveTab] = useState<HelpTab>(() =>
    readInitialUrlParam<HelpTab>('tab', 'modulos', HELP_TABS),
  );
  const [globalSearch, setGlobalSearch] = useState<string>(() =>
    readInitialUrlParam<string>('q', ''),
  );
  const [faqCategory, setFaqCategory] = useState<string>(() =>
    readInitialUrlParam<string>('cat', 'TODAS'),
  );
  const [moduleCategory, setModuleCategory] = useState<string>(() =>
    readInitialUrlParam<string>('modCat', 'TODAS'),
  );
  const [glossaryCategory, setGlossaryCategory] = useState<string>(() =>
    readInitialUrlParam<string>('glosCat', 'TODAS'),
  );

  const [openFaqIds, setOpenFaqIds] = useState<string[]>([]);
  const [faqs, setFaqs] = useState<FaqRecord[]>([]);
  const [slaPolicies, setSlaPolicies] = useState<SlaPolicyRecord[]>([]);
  const [feedbackList, setFeedbackList] = useState<FeedbackRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // CNA Indicator Technical Sheet detail drawer
  const [selectedIndicatorSheet, setSelectedIndicatorSheet] =
    useState<BibliometricMethodologyRow | null>(null);

  // Feedback form state (100% preserved)
  const [fbModule, setFbModule] = useState('General');
  const [fbType, setFbType] = useState('sugerencia');
  const [fbMessage, setFbMessage] = useState('');
  const [submittingFb, setSubmittingFb] = useState(false);
  const [fbBanner, setFbBanner] = useState<string | null>(null);
  const [adminReplyMap, setAdminReplyMap] = useState<Record<string, string>>({});
  const [updatingFbId, setUpdatingFbId] = useState<string | null>(null);

  // Admin new FAQ sheet state (100% preserved)
  const [showFaqForm, setShowFaqForm] = useState(false);
  const [savingFaq, setSavingFaq] = useState(false);
  const [newFaqCat, setNewFaqCat] = useState('General');
  const [newFaqAud, setNewFaqAud] = useState<'all' | 'staff'>('all');
  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');

  const isAdmin = profile?.role === 'admin';
  const canSeeExecutiveGuides = isAdmin || profile?.role === 'vicerrector';
  const isExternalOrFaculty =
    profile?.role === 'investigador' || profile?.role === 'decano_facultad';

  // Synchronize URL query parameters cleanly (?tab=...&q=...&cat=...&modCat=...&glosCat=...)
  useEffect(() => {
    syncParamsToUrl(
      {
        tab: activeTab,
        q: globalSearch.trim(),
        cat: faqCategory,
        modCat: moduleCategory,
        glosCat: glossaryCategory,
      },
      {
        tab: 'modulos',
        q: '',
        cat: 'TODAS',
        modCat: 'TODAS',
        glosCat: 'TODAS',
      },
    );
  }, [activeTab, globalSearch, faqCategory, moduleCategory, glossaryCategory]);

  const fetchHelpCenterData = useCallback(async () => {
    try {
      const res = await fetch('/api/help-center', { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as {
          faqs?: FaqRecord[];
          slaPolicies?: SlaPolicyRecord[];
          feedbackList?: FeedbackRecord[];
        };
        const nextFaqs = Array.isArray(json.faqs) ? json.faqs : [];
        setFaqs(nextFaqs);
        setSlaPolicies(Array.isArray(json.slaPolicies) ? json.slaPolicies : []);
        setFeedbackList(Array.isArray(json.feedbackList) ? json.feedbackList : []);
        if (nextFaqs[0]?.id) {
          setOpenFaqIds((prev) => (prev.length > 0 ? prev : [nextFaqs[0].id]));
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchHelpCenterData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchHelpCenterData]);

  const normalizedQuery = globalSearch.toLowerCase().trim();

  // Strict RBAC filtering for modules accessible to the current user role
  const roleScopedModules = useMemo(() => {
    return MODULE_GUIDES.filter((m) => {
      if (m.adminOnly && !canSeeExecutiveGuides) return false;
      if (m.moduleKey === 'always_all') return true;
      if (profile?.role === 'investigador') {
        return ['mi-panel', 'perfil', 'ventanilla-docente', 'certificates'].includes(m.key);
      }
      if (profile?.role === 'decano_facultad') {
        return ['mi-panel', 'perfil'].includes(m.key);
      }
      return hasAccess(m.moduleKey);
    });
  }, [profile?.role, canSeeExecutiveGuides, hasAccess]);

  const moduleCategoryItems = useMemo<MetrikChipFilterItem<string>[]>(() => {
    const counts = new Map<string, number>();
    for (const m of roleScopedModules) {
      counts.set(m.category, (counts.get(m.category) ?? 0) + 1);
    }
    const items: MetrikChipFilterItem<string>[] = [
      { value: 'TODAS', label: 'Todos los módulos', count: roleScopedModules.length },
    ];
    for (const [cat, count] of counts.entries()) {
      items.push({ value: cat, label: cat, count });
    }
    return items;
  }, [roleScopedModules]);

  const visibleModules = useMemo(() => {
    return roleScopedModules.filter((m) => {
      if (moduleCategory !== 'TODAS' && m.category !== moduleCategory) return false;
      if (normalizedQuery) {
        const hay =
          `${m.title} ${m.category} ${m.purpose} ${m.uses.join(' ')} ${m.dataSource}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [roleScopedModules, moduleCategory, normalizedQuery]);

  // Optional RBAC filtering for step-by-step workflows (all current routes enabled for every role)
  const roleScopedWorkflows = useMemo(() => {
    return WORKFLOW_GUIDES.filter((flow) => {
      if (!flow.moduleAccessAny || flow.moduleAccessAny.length === 0) return true;
      if (isAdmin) return true;
      return flow.moduleAccessAny.some((modKey) => hasAccess(modKey));
    });
  }, [isAdmin, hasAccess]);

  const filteredWorkflows = useMemo(() => {
    if (!normalizedQuery) return roleScopedWorkflows;
    return roleScopedWorkflows.filter((flow) => {
      const hay =
        `${flow.eyebrow} ${flow.title} ${flow.badgeText} ${flow.externalUrl ?? ''} ${flow.externalLabel ?? ''} ${flow.steps.map((s) => `${s.name} ${s.desc}`).join(' ')}`.toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [roleScopedWorkflows, normalizedQuery]);

  // Methodology & Scopus 2026 filtering
  const filteredBibliometricRows = useMemo(() => {
    if (!normalizedQuery) return BIBLIOMETRIC_METHODOLOGY_ROWS;
    return BIBLIOMETRIC_METHODOLOGY_ROWS.filter((r) =>
      `${r.indicator} ${r.source} ${r.domainTag} ${r.formulaRule} ${r.unitMeasure} ${r.auditCriterion}`
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [normalizedQuery]);

  const filteredScopusRuleBlocks = useMemo(() => {
    if (!normalizedQuery) return SCOPUS_RULE_BLOCKS;
    return SCOPUS_RULE_BLOCKS.filter((b) =>
      `${b.eyebrow} ${b.title} ${b.summary} ${b.searchKeywords}`
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [normalizedQuery]);

  const filteredSlaRows = useMemo(() => {
    if (!normalizedQuery) return slaPolicies;
    return slaPolicies.filter((p) => {
      const modeLabel =
        p.day_counting_mode === 'calendar_days' ? 'días calendario' : 'días hábiles colombia';
      return `${p.service_label} ${p.service_key} ${p.max_days} ${modeLabel} ${p.target_compliance_pct}`
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [slaPolicies, normalizedQuery]);

  const showScopusRuleId = useCallback(
    (blockId: string) => {
      if (!normalizedQuery) return true;
      return filteredScopusRuleBlocks.some((b) => b.id === blockId);
    },
    [normalizedQuery, filteredScopusRuleBlocks],
  );

  const showMincienciasSemaforoBlock = useMemo(() => {
    if (!normalizedQuery) return true;
    const hay =
      'semaforo preventivo minciencias existencia calidad listo para metri-k riesgo subsanable bloqueo isbn issn pares externos bonga compilatio 20% anti-depredadoras 18 criterios filiacion obligatoria af-id 60106970 60112687 @unisimon.edu.co';
    return hay.includes(normalizedQuery);
  }, [normalizedQuery]);

  const metodologiaMatchCount = useMemo(() => {
    if (!normalizedQuery) return BIBLIOMETRIC_METHODOLOGY_ROWS.length;
    return (
      filteredBibliometricRows.length +
      filteredScopusRuleBlocks.length +
      (showMincienciasSemaforoBlock ? 1 : 0) +
      (!isExternalOrFaculty ? filteredSlaRows.length : 0)
    );
  }, [
    normalizedQuery,
    filteredBibliometricRows.length,
    filteredScopusRuleBlocks.length,
    showMincienciasSemaforoBlock,
    isExternalOrFaculty,
    filteredSlaRows.length,
  ]);

  // Glossary & Minciencias 2024 Reference filtering (NTC 5854)
  const glossaryCategoryItems = useMemo<MetrikChipFilterItem<string>[]>(() => {
    const counts = new Map<string, number>();
    for (const g of GLOSSARY_ROWS) {
      counts.set(g.category, (counts.get(g.category) ?? 0) + 1);
    }
    const items: MetrikChipFilterItem<string>[] = [
      { value: 'TODAS', label: 'Todas las áreas', count: GLOSSARY_ROWS.length },
    ];
    for (const [cat, count] of counts.entries()) {
      items.push({ value: cat, label: cat, count });
    }
    return items;
  }, []);

  const filteredGlossaryRows = useMemo(() => {
    return GLOSSARY_ROWS.filter((g) => {
      if (glossaryCategory !== 'TODAS' && g.category !== glossaryCategory) return false;
      if (normalizedQuery) {
        const hay = `${g.term} ${g.category} ${g.definition}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [glossaryCategory, normalizedQuery]);

  const filteredCertReferenceRows = useMemo(() => {
    if (!normalizedQuery) return MINCIENCIAS_CERT_REFERENCE_ROWS;
    return MINCIENCIAS_CERT_REFERENCE_ROWS.filter((r) =>
      `${r.code} ${r.productName} ${r.blockName} ${r.signerTitle} ${r.signerDetail} ${r.packageLabel} ${r.requirementsAndCaps}`
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [normalizedQuery]);

  const glosarioMatchCount = useMemo(() => {
    if (!normalizedQuery) return filteredGlossaryRows.length;
    return filteredGlossaryRows.length + filteredCertReferenceRows.length;
  }, [normalizedQuery, filteredGlossaryRows.length, filteredCertReferenceRows.length]);

  // Dynamic FAQs filtering
  const faqCategoryItems = useMemo<MetrikChipFilterItem<string>[]>(() => {
    const counts = new Map<string, number>();
    for (const f of faqs) {
      if (f.category) {
        counts.set(f.category, (counts.get(f.category) ?? 0) + 1);
      }
    }
    const items: MetrikChipFilterItem<string>[] = [
      { value: 'TODAS', label: 'Todas las categorías', count: faqs.length },
    ];
    for (const [cat, count] of counts.entries()) {
      items.push({ value: cat, label: cat, count });
    }
    return items;
  }, [faqs]);

  const filteredFaqs = useMemo(() => {
    return faqs.filter((f) => {
      if (faqCategory !== 'TODAS' && f.category !== faqCategory) return false;
      if (normalizedQuery) {
        const hay = `${f.category} ${f.question} ${f.answer}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [faqs, faqCategory, normalizedQuery]);

  // Human Directory filtering (WCAG 3.2.6)
  const resolvedDirectoryItems = useMemo(() => {
    return HUMAN_DIRECTORY_ITEMS.map((item) => ({
      ...item,
      email: resolveDirectoryEmail(item.teamMasterId, item.fallbackEmail),
    }));
  }, []);

  const filteredDirectoryItems = useMemo(() => {
    if (!normalizedQuery) return resolvedDirectoryItems;
    return resolvedDirectoryItems.filter((d) =>
      `${d.unitLabel} ${d.personLabel} ${d.roleSummary} ${d.email} ${d.campus}`
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [resolvedDirectoryItems, normalizedQuery]);

  const pendingFeedbackCount = useMemo(() => {
    let pending = 0;
    for (const fb of feedbackList) {
      if (fb.status === 'pendiente') pending += 1;
    }
    return pending;
  }, [feedbackList]);

  const totalGlobalSearchHits = useMemo(() => {
    if (!normalizedQuery) return 0;
    return (
      visibleModules.length +
      filteredWorkflows.length +
      metodologiaMatchCount +
      glosarioMatchCount +
      filteredFaqs.length +
      filteredDirectoryItems.length
    );
  }, [
    normalizedQuery,
    visibleModules.length,
    filteredWorkflows.length,
    metodologiaMatchCount,
    glosarioMatchCount,
    filteredFaqs.length,
    filteredDirectoryItems.length,
  ]);

  // 6 Interactive KPI cards aligned 1-to-1 with the 6 Diátaxis tabs
  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'kpi-modulos',
        label: '1. Guía de Módulos',
        value: visibleModules.length,
        hint: `De ${roleScopedModules.length} activos en tu rol`,
        icon: <Compass aria-hidden="true" />,
        active: activeTab === 'modulos',
        onClick: () => setActiveTab('modulos'),
      },
      {
        id: 'kpi-flujos',
        label: '2. ¿Cómo hacer...?',
        value: filteredWorkflows.length,
        hint: 'Rutas paso a paso accionables',
        icon: <GitBranch aria-hidden="true" />,
        active: activeTab === 'flujos',
        onClick: () => setActiveTab('flujos'),
      },
      {
        id: 'kpi-metodologia',
        label: '3. Fichas CNA y Scopus',
        value: normalizedQuery ? metodologiaMatchCount : BIBLIOMETRIC_METHODOLOGY_ROWS.length,
        hint: '10 fichas + Guía Scopus 2026',
        icon: <Scale aria-hidden="true" />,
        active: activeTab === 'metodologia',
        onClick: () => setActiveTab('metodologia'),
      },
      {
        id: 'kpi-glosario',
        label: '4. Glosario y Normas',
        value: glosarioMatchCount,
        hint: '24 siglas + 8 avales Minciencias',
        icon: <BookOpen aria-hidden="true" />,
        active: activeTab === 'glosario',
        onClick: () => setActiveTab('glosario'),
      },
      {
        id: 'kpi-faq',
        label: '5. Preguntas Frecuentes',
        value: filteredFaqs.length,
        hint: 'Base dinámica en PostgreSQL',
        icon: <HelpCircle aria-hidden="true" />,
        active: activeTab === 'faq',
        onClick: () => setActiveTab('faq'),
      },
      {
        id: 'kpi-feedback',
        label: isAdmin ? '6. Soporte y Buzón' : '6. Contacto y Buzón',
        value: isAdmin ? pendingFeedbackCount : filteredDirectoryItems.length,
        hint: isAdmin
          ? `${feedbackList.length} mensajes · ${resolvedDirectoryItems.length} enlaces`
          : `${resolvedDirectoryItems.length} enlaces por facultad · ${feedbackList.length} envíos`,
        badge:
          isAdmin && pendingFeedbackCount > 0
            ? { text: `${pendingFeedbackCount} nuevas`, tone: 'warning' }
            : undefined,
        icon: <MessageSquarePlus aria-hidden="true" />,
        active: activeTab === 'feedback',
        onClick: () => setActiveTab('feedback'),
      },
    ],
    [
      visibleModules.length,
      roleScopedModules.length,
      activeTab,
      filteredWorkflows.length,
      normalizedQuery,
      metodologiaMatchCount,
      glosarioMatchCount,
      filteredFaqs.length,
      isAdmin,
      pendingFeedbackCount,
      filteredDirectoryItems.length,
      feedbackList.length,
      resolvedDirectoryItems.length,
    ],
  );

  // Table Columns: 10 CNA / MinTIC 1519 Technical Sheets
  const bibliometricColumns = useMemo<ColumnDef<BibliometricMethodologyRow>[]>(
    () => [
      {
        id: 'indicador',
        header: 'Indicador',
        accessorFn: (row) => row.indicator,
        cell: ({ row }) => (
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-[11px] font-semibold text-primary tabular-nums shrink-0">
                {String(row.original.order).padStart(2, '0')}
              </span>
              <span className="font-semibold text-fg break-words">{row.original.indicator}</span>
            </div>
            <div className="pt-0.5" data-stack-full="true">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedIndicatorSheet(row.original)}
                className="h-6 px-2 text-xs text-info hover:text-info"
              >
                Ver ficha técnica CNA completa
              </Button>
            </div>
          </div>
        ),
      },
      {
        id: 'fuente_oficial',
        header: 'Fuente Oficial Maestra',
        accessorFn: (row) => row.source,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted break-words">{row.original.source}</span>
        ),
      },
      {
        id: 'regla_calculo',
        header: 'Fórmula / Regla de Cálculo',
        accessorFn: (row) => row.formulaRule,
        cell: ({ row }) => (
          <span className="text-sm text-fg leading-relaxed tabular-nums">
            {row.original.formulaRule}
          </span>
        ),
      },
      {
        id: 'dominio',
        header: 'Dominio',
        accessorFn: (row) => row.domainTag,
        cell: ({ row }) => (
          <Badge tone={row.original.domainTone} size="sm">
            {row.original.domainTag}
          </Badge>
        ),
      },
    ],
    [],
  );

  // Table Columns: Internal SLA Policies
  const slaColumns = useMemo<ColumnDef<SlaPolicyRecord>[]>(
    () => [
      {
        id: 'servicio',
        header: 'Servicio Editorial',
        accessorFn: (row) => row.service_label,
        cell: ({ row }) => (
          <div className="space-y-0.5 min-w-0">
            <div className="font-semibold text-fg">{row.original.service_label}</div>
            <div className="font-mono text-[11px] text-fg-subtle">{row.original.service_key}</div>
          </div>
        ),
      },
      {
        id: 'dias_sla',
        header: 'Tiempo Máximo Objetivo (SLA)',
        accessorFn: (row) => Number(row.max_days) || 0,
        cell: ({ row }) => (
          <div className="sm:text-right tabular-nums">
            <Badge tone="primary" size="md">
              <span className="font-mono font-semibold tabular-nums">
                {row.original.max_days} días
              </span>
            </Badge>
          </div>
        ),
      },
      {
        id: 'modalidad',
        header: 'Modalidad de Conteo',
        accessorFn: (row) =>
          row.day_counting_mode === 'calendar_days'
            ? 'Días calendario'
            : 'Días hábiles Colombia',
        cell: ({ row }) => (
          <Badge
            tone={row.original.day_counting_mode === 'calendar_days' ? 'neutral' : 'info'}
            size="sm"
          >
            {row.original.day_counting_mode === 'calendar_days'
              ? 'Días calendario'
              : 'Días hábiles Colombia'}
          </Badge>
        ),
      },
      {
        id: 'meta_cumplimiento',
        header: 'Meta Institucional de Cumplimiento',
        accessorFn: (row) => Number(row.target_compliance_pct) || 0,
        cell: ({ row }) => (
          <div className="sm:text-right font-mono font-semibold text-fg tabular-nums">
            ≥ {row.original.target_compliance_pct}%
          </div>
        ),
      },
    ],
    [],
  );

  // Table Columns: 24 Official Glossary Terms (NTC 5854)
  const glossaryColumns = useMemo<ColumnDef<GlossaryTermRow>[]>(
    () => [
      {
        id: 'sigla_termino',
        header: 'Sigla o Término',
        accessorFn: (row) => row.term,
        cell: ({ row }) => (
          <span className="font-mono text-xs sm:text-sm font-semibold text-primary tabular-nums break-words">
            {row.original.term}
          </span>
        ),
      },
      {
        id: 'area_normativa',
        header: 'Categoría',
        accessorFn: (row) => row.category,
        cell: ({ row }) => {
          const toneMap: Record<GlossaryCategory, MetrikBadgeTone> = {
            'Bibliometría y Scopus': 'info',
            'Apoyos APC y ENAGO': 'primary',
            'Sello Editorial y Bonga': 'success',
            'Certificados Minciencias': 'warning',
          };
          return (
            <Badge tone={toneMap[row.original.category]} size="sm">
              {row.original.category}
            </Badge>
          );
        },
      },
      {
        id: 'definicion_oficial',
        header: 'Definición Oficial y Regla en SIGED',
        accessorFn: (row) => row.definition,
        cell: ({ row }) => (
          <span className="text-sm text-fg leading-relaxed tabular-nums">
            {row.original.definition}
          </span>
        ),
      },
    ],
    [],
  );

  // Table Columns: 8 Official Minciencias 2024 Certificate Products
  const certReferenceColumns = useMemo<ColumnDef<MincienciasCertReferenceRow>[]>(
    () => [
      {
        id: 'codigo_producto',
        header: 'Código',
        accessorFn: (row) => row.order,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-primary tabular-nums">
            {row.original.code}
          </span>
        ),
      },
      {
        id: 'producto_minciencias',
        header: 'Producto Oficial Minciencias 2024',
        accessorFn: (row) => row.productName,
        cell: ({ row }) => (
          <div className="space-y-1 min-w-0">
            <div className="font-semibold text-fg break-words">{row.original.productName}</div>
            <div className="font-mono text-[11px] text-fg-subtle">{row.original.blockName}</div>
          </div>
        ),
      },
      {
        id: 'autoridad_firmante',
        header: 'Autoridad Firmante',
        accessorFn: (row) => row.signerTitle,
        cell: ({ row }) => (
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={row.original.signerTone} size="sm" dot>
                {row.original.signerTitle}
              </Badge>
              <Badge tone="neutral" size="sm">
                {row.original.packageLabel}
              </Badge>
            </div>
            <div className="text-xs text-fg-muted">{row.original.signerDetail}</div>
          </div>
        ),
      },
      {
        id: 'requisitos_topes',
        header: 'Requisitos Clave y Topes de Páginas',
        accessorFn: (row) => row.requirementsAndCaps,
        cell: ({ row }) => (
          <span className="text-sm text-fg leading-relaxed tabular-nums">
            {row.original.requirementsAndCaps}
          </span>
        ),
      },
    ],
    [],
  );

  const toggleFaqOpen = useCallback((id: string, nextOpen: boolean) => {
    setOpenFaqIds((prev) => {
      if (nextOpen) {
        return prev.includes(id) ? prev : [...prev, id];
      }
      return prev.filter((item) => item !== id);
    });
  }, []);

  const hasActiveFilters = Boolean(
    normalizedQuery.length > 0 ||
      faqCategory !== 'TODAS' ||
      moduleCategory !== 'TODAS' ||
      glossaryCategory !== 'TODAS',
  );

  const handleResetFilters = useCallback(() => {
    setGlobalSearch('');
    setFaqCategory('TODAS');
    setModuleCategory('TODAS');
    setGlossaryCategory('TODAS');
  }, []);

  const handleSubmitFeedback = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (fbMessage.trim().length < 5) return;
    setSubmittingFb(true);
    setFbBanner(null);
    try {
      const res = await fetch('/api/help-center', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_feedback',
          moduleName: fbModule,
          feedbackType: fbType,
          message: fbMessage,
        }),
      });
      if (res.ok) {
        const msg =
          'Tu comentario quedó guardado en PostgreSQL y notificó en tiempo real a la Jefatura.';
        setFbMessage('');
        setFbBanner(msg);
        toast.success(msg);
        await fetchHelpCenterData();
      } else {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(errJson.error || 'No fue posible registrar tu comentario.');
      }
    } finally {
      setSubmittingFb(false);
    }
  };

  const handleAdminUpdateFeedback = async (id: string, status: string) => {
    setUpdatingFbId(id);
    try {
      const res = await fetch('/api/help-center', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_feedback_status',
          id,
          status,
          adminResponse: adminReplyMap[id] || '',
        }),
      });
      if (res.ok) {
        toast.success('Retroalimentación actualizada y notificada al colaborador.');
        await fetchHelpCenterData();
      } else {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(errJson.error || 'No fue posible actualizar la retroalimentación.');
      }
    } finally {
      setUpdatingFbId(null);
    }
  };

  const handleCreateFaq = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!newFaqQ.trim() || !newFaqA.trim()) return;
    setSavingFaq(true);
    try {
      const res = await fetch('/api/help-center', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upsert_faq',
          category: newFaqCat,
          audience: newFaqAud,
          question: newFaqQ,
          answer: newFaqA,
        }),
      });
      if (res.ok) {
        setNewFaqQ('');
        setNewFaqA('');
        setShowFaqForm(false);
        toast.success('Pregunta frecuente publicada en PostgreSQL.');
        await fetchHelpCenterData();
      } else {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(errJson.error || 'No fue posible guardar la pregunta frecuente.');
      }
    } finally {
      setSavingFaq(false);
    }
  };

  return (
    <MetrikPageShell>
      <MetrikPageHeader
        eyebrow="Centro Institucional de Ayuda · WCAG 2.2 · NTC 5854"
        badgeText="Normativa Minciencias 2024 · Guía Scopus 2026 · Diátaxis"
        badgeTone="primary"
        title="Centro de Ayuda, Metodología y Soporte Institucional"
        description="Documentación personalizada según tu rol bajo arquitectura Diátaxis: orientación por módulo, rutas paso a paso, fichas técnicas CNA, reglas Elsevier Scopus 2026, glosario oficial y directorio humano por facultad."
        actions={
          <MetrikShareViewButton
            title="Centro Institucional de Ayuda — SIGED Unisimón"
            summaryText="Consulta guías por módulo, rutas paso a paso, fichas técnicas CNA, reglas Scopus 2026, glosario Minciencias y directorio de soporte en SIGED."
          />
        }
      />

      {/* 1. Buscador Global Unificado (?q=... sincronizado en URL) */}
      <Card className="w-full max-w-full min-w-0 rounded-xl border-primary/30">
        <CardContent className="p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="min-w-0 shrink-0">
              <div className="font-mono text-[10.5px] uppercase tracking-widest text-primary">
                Buscador global unificado
              </div>
              <div className="text-xs text-fg-muted">
                Filtra al instante módulos, flujos, fichas CNA, reglas Scopus, glosario, FAQs y contactos
              </div>
            </div>
            <MetrikSearchInput
              value={globalSearch}
              onChange={setGlobalSearch}
              placeholder="Buscar en todo el centro de ayuda: indicadores, siglas (AF-ID, SJR, APC, LIB), trámites paso a paso o preguntas frecuentes..."
              ariaLabel="Buscar en todo el centro de ayuda: indicadores, siglas, trámites paso a paso o preguntas frecuentes"
              className="w-full lg:flex-1 min-w-0"
            />
          </div>

          {normalizedQuery.length > 0 ? (
            <div className="pt-2 border-t border-border/70 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="text-fg-muted">
                  Coincidencias para <strong className="font-mono text-fg">“{globalSearch.trim()}”</strong>
                  {' '}
                  (<span className="font-mono font-semibold tabular-nums">{totalGlobalSearchHits}</span>):
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant={activeTab === 'modulos' ? 'secondary' : 'outline'}
                  onClick={() => setActiveTab('modulos')}
                  className="h-7 px-2.5 text-xs tabular-nums"
                >
                  Módulos ({visibleModules.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={activeTab === 'flujos' ? 'secondary' : 'outline'}
                  onClick={() => setActiveTab('flujos')}
                  className="h-7 px-2.5 text-xs tabular-nums"
                >
                  Cómo hacer ({filteredWorkflows.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={activeTab === 'metodologia' ? 'secondary' : 'outline'}
                  onClick={() => setActiveTab('metodologia')}
                  className="h-7 px-2.5 text-xs tabular-nums"
                >
                  Metodología y Scopus 2026 ({metodologiaMatchCount})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={activeTab === 'glosario' ? 'secondary' : 'outline'}
                  onClick={() => setActiveTab('glosario')}
                  className="h-7 px-2.5 text-xs tabular-nums"
                >
                  Glosario y Normas ({glosarioMatchCount})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={activeTab === 'faq' ? 'secondary' : 'outline'}
                  onClick={() => setActiveTab('faq')}
                  className="h-7 px-2.5 text-xs tabular-nums"
                >
                  Preguntas Frecuentes ({filteredFaqs.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={activeTab === 'feedback' ? 'secondary' : 'outline'}
                  onClick={() => setActiveTab('feedback')}
                  className="h-7 px-2.5 text-xs tabular-nums"
                >
                  Contacto ({filteredDirectoryItems.length})
                </Button>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetFilters}
                className="h-7 px-2.5 text-xs shrink-0"
              >
                Limpiar en 1 clic
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <MetrikActiveFilterBar
        visible={hasActiveFilters}
        summary={
          <span>
            Filtros activos:{' '}
            {normalizedQuery ? (
              <strong className="font-mono text-primary">“{globalSearch.trim()}”</strong>
            ) : null}{' '}
            {moduleCategory !== 'TODAS' ? (
              <span>· Categoría módulo: {moduleCategory} </span>
            ) : null}
            {glossaryCategory !== 'TODAS' ? (
              <span>· Área glosario: {glossaryCategory} </span>
            ) : null}
            {faqCategory !== 'TODAS' ? <span>· Categoría FAQ: {faqCategory}</span> : null}
          </span>
        }
        resetLabel="Limpiar filtros"
        onReset={handleResetFilters}
      />

      <MetrikKpiStrip items={kpiItems} columns={6} />

      <Tabs
        value={activeTab}
        onValueChange={(next) => setActiveTab(next as HelpTab)}
        className="w-full min-w-0 space-y-4 sm:space-y-5"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="modulos">
            <Compass className="size-4 mr-1.5" aria-hidden="true" />
            <span>Módulos</span>
            <span className="ml-1.5 font-mono text-xs tabular-nums text-fg-subtle">
              ({visibleModules.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="flujos">
            <GitBranch className="size-4 mr-1.5" aria-hidden="true" />
            <span>Cómo hacer (Flujos)</span>
            <span className="ml-1.5 font-mono text-xs tabular-nums text-fg-subtle">
              ({filteredWorkflows.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="metodologia">
            <Scale className="size-4 mr-1.5" aria-hidden="true" />
            <span>Metodología y Scopus 2026</span>
            <span className="ml-1.5 font-mono text-xs tabular-nums text-fg-subtle">
              ({metodologiaMatchCount})
            </span>
          </TabsTrigger>
          <TabsTrigger value="glosario">
            <BookOpen className="size-4 mr-1.5" aria-hidden="true" />
            <span>Glosario y Normas</span>
            <span className="ml-1.5 font-mono text-xs tabular-nums text-fg-subtle">
              ({glosarioMatchCount})
            </span>
          </TabsTrigger>
          <TabsTrigger value="faq">
            <HelpCircle className="size-4 mr-1.5" aria-hidden="true" />
            <span>Preguntas Frecuentes</span>
            <span className="ml-1.5 font-mono text-xs tabular-nums text-fg-subtle">
              ({filteredFaqs.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="feedback">
            <MessageSquarePlus className="size-4 mr-1.5" aria-hidden="true" />
            <span>Soporte, Contacto y Buzón</span>
            {isAdmin && pendingFeedbackCount > 0 ? (
              <Badge tone="warning" size="sm" className="ml-1.5 tabular-nums">
                {pendingFeedbackCount} nuevas
              </Badge>
            ) : (
              <span className="ml-1.5 font-mono text-xs tabular-nums text-fg-subtle">
                ({filteredDirectoryItems.length})
              </span>
            )}
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {/* =====================================================================
         * TAB 1 (DIÁTAXIS ORIENTATION): GUÍA DE MÓDULOS SEGÚN ROL
         * ===================================================================== */}
        <TabsContent value="modulos" className="space-y-4 min-w-0">
          {moduleCategoryItems.length > 2 ? (
            <MetrikChipFilterBar
              items={moduleCategoryItems}
              value={moduleCategory}
              onChange={setModuleCategory}
              ariaLabel="Filtrar guía de módulos por categoría"
            />
          ) : null}

          {visibleModules.length === 0 ? (
            <EmptyState
              icon={<Compass aria-hidden="true" />}
              title="No se encontraron módulos con ese criterio"
              description="Ajusta la consulta en el buscador global o restablece la categoría activa."
              action={
                <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                  Restablecer filtros
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 min-w-0">
              {visibleModules.map((m) => {
                const resolvedHref =
                  m.href === '/certificates' && profile?.role === 'investigador'
                    ? '/solicitar-certificado'
                    : m.href;
                return (
                  <Card
                    key={m.key}
                    className="flex flex-col justify-between rounded-xl min-w-0 hover:border-border-strong transition-colors duration-fast"
                  >
                    <div>
                      <CardHeader className="px-4 pt-4 pb-2 sm:px-5 sm:pt-5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge
                            tone={m.adminOnly ? 'accent' : 'primary'}
                            size="sm"
                            dot={Boolean(m.adminOnly)}
                          >
                            {m.category}
                          </Badge>
                        </div>
                        <CardTitle className="font-display text-base font-semibold text-fg leading-snug">
                          {m.title}
                        </CardTitle>
                      </CardHeader>

                      <CardContent className="px-4 pb-4 sm:px-5 space-y-3">
                        <p className="text-xs sm:text-sm text-fg-muted leading-relaxed tabular-nums">
                          {m.purpose}
                        </p>

                        <div className="space-y-1.5">
                          <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                            Usos principales
                          </div>
                          <ul className="list-disc pl-4 space-y-1 text-xs text-fg leading-relaxed tabular-nums">
                            {m.uses.map((u, idx) => (
                              <li key={idx}>{u}</li>
                            ))}
                          </ul>
                        </div>
                      </CardContent>
                    </div>

                    <CardFooter className="px-4 py-3 sm:px-5 border-t border-border bg-bg/50 rounded-b-xl flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-fg-muted min-w-0 break-words">
                        Fuente: {m.dataSource}
                      </span>
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        rightIcon={<ArrowRight className="size-3.5" aria-hidden="true" />}
                        className="shrink-0"
                      >
                        <Link href={resolvedHref}>Ir al módulo</Link>
                      </Button>
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* =====================================================================
         * TAB 2 (DIÁTAXIS HOW-TO): ¿CÓMO HACER...? / RUTAS PASO A PASO
         * ===================================================================== */}
        <TabsContent value="flujos" className="space-y-4 min-w-0">
          {filteredWorkflows.length === 0 ? (
            <EmptyState
              icon={<GitBranch aria-hidden="true" />}
              title="Sin rutas paso a paso coincidentes"
              description="Limpia el buscador superior para visualizar todas las rutas operativas habilitadas para tu rol."
              action={
                <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                  Restablecer búsqueda
                </Button>
              }
            />
          ) : (
            filteredWorkflows.map((flow) => (
              <MetrikSectionCard
                key={flow.id}
                eyebrow={flow.eyebrow}
                title={flow.title}
                actions={
                  <Badge tone={flow.badgeTone} size="sm" dot>
                    {flow.badgeText}
                  </Badge>
                }
              >
                <div className="space-y-3.5 min-w-0">
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 min-w-0">
                    {flow.steps.map((s) => (
                      <div
                        key={s.stepLabel}
                        className="rounded-xl border border-border bg-bg/60 p-4 space-y-1.5 min-w-0 flex flex-col justify-between"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="font-mono text-[11px] font-semibold uppercase tracking-widest text-primary tabular-nums">
                            {s.stepLabel}
                          </div>
                          <div className="font-display text-sm font-semibold text-fg leading-snug tabular-nums break-words">
                            {s.name}
                          </div>
                          <p className="text-xs text-fg-muted leading-relaxed tabular-nums break-words">
                            {s.desc}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {flow.externalUrl && flow.externalLabel ? (
                    <div className="pt-3 border-t border-border/70 flex flex-wrap items-center justify-between gap-2 min-w-0">
                      <span className="font-mono text-[11px] text-fg-muted min-w-0 break-all">
                        Enlace directo oficial: {flow.externalUrl}
                      </span>
                      <a
                        href={flow.externalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-info hover:bg-surface-muted/60 hover:border-border-strong transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-w-0 break-words"
                      >
                        <span>{flow.externalLabel}</span>
                        <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    </div>
                  ) : null}
                </div>
              </MetrikSectionCard>
            ))
          )}
        </TabsContent>

        {/* =====================================================================
         * TAB 3 (DIÁTAXIS EXPLANATION): METODOLOGÍA, FICHAS CNA Y SCOPUS 2026
         * ===================================================================== */}
        <TabsContent value="metodologia" className="space-y-5 min-w-0">
          {metodologiaMatchCount === 0 ? (
            <EmptyState
              icon={<Scale aria-hidden="true" />}
              title="Sin fichas técnicas ni reglas Scopus coincidentes"
              description="Limpia el buscador global para inspeccionar las 10 fichas técnicas CNA y la guía oficial Elsevier Scopus 2026."
              action={
                <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                  Restablecer búsqueda
                </Button>
              }
            />
          ) : null}

          {/* A. Tabla de 10 Fichas Técnicas Oficiales de Indicadores (CNA / Res. MinTIC 1519) */}
          {!normalizedQuery || filteredBibliometricRows.length > 0 ? (
            <MetrikSectionCard
              eyebrow="Estándar Acreditación CNA · Res. MinTIC 1519 de 2020"
              title="1. Fichas Técnicas Oficiales de Indicadores Institucionales (10 Indicadores)"
              description="Jerarquía estricta de fuentes maestras, fórmulas de cálculo y criterios de auditoría verificables ante pares académicos del CNA, Vicerrectoría y Control Interno."
            >
              <MetrikDataTable
                columns={bibliometricColumns}
                data={filteredBibliometricRows}
                resetKey={globalSearch}
                searchFn={(row, q) =>
                  `${row.indicator} ${row.source} ${row.domainTag} ${row.formulaRule} ${row.unitMeasure}`
                    .toLowerCase()
                    .includes(q)
                }
                searchPlaceholder="Filtrar ficha técnica por indicador, fuente o dominio..."
                searchAriaLabel="Filtrar las 10 fichas técnicas oficiales de indicadores"
                pageSize={10}
                stackOnMobile
                emptyIcon={<BarChart3 aria-hidden="true" />}
                emptyTitle="Sin fichas técnicas coincidentes"
                emptyDescription="Ajusta el término de búsqueda para visualizar las 10 fichas oficiales."
                onClearFilters={normalizedQuery ? handleResetFilters : undefined}
              />
            </MetrikSectionCard>
          ) : null}

          {/* B. Reglas Oficiales Elsevier Scopus (Guía Junio 2026 + Soporte Octubre 2025) */}
          {!normalizedQuery || filteredScopusRuleBlocks.length > 0 ? (
            <MetrikSectionCard
              eyebrow="Elsevier Scopus Content Coverage Guide (Junio 2026) · Scopus Support (Octubre 2025)"
              title="2. Reglas Oficiales de Cobertura, Ingesta y Soporte Elsevier Scopus"
              description="Parámetros normativos verificados directamente en la documentación primaria de Elsevier para auditoría bibliométrica, vigilancia editorial y reclamaciones."
            >
              <div className="space-y-4 min-w-0">
                {/* Sub-bloque B.1: Cobertura y Reevaluación CSAB */}
                {showScopusRuleId('scopus-csab-coverage') ? (
                  <div className="rounded-xl border border-border bg-bg/60 p-4 sm:p-5 space-y-4 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-mono text-[10.5px] uppercase tracking-widest text-primary">
                          2.1 · Universo Seriado y Reevaluación Continua CSAB
                        </div>
                        <h3 className="font-display text-base font-semibold text-fg">
                          Scopus Source List (Actualización Mensual · 49.382 Títulos Seriados)
                        </h3>
                      </div>
                      <Badge tone="info" size="sm" dot>
                        17 Subject Chairs (CSAB)
                      </Badge>
                    </div>

                    <MetrikSegmentedBar
                      segments={SCOPUS_SOURCE_SEGMENTS}
                      ariaLabel="Proporción de fuentes activas frente a descontinuadas en Scopus Source List"
                    />

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 min-w-0">
                      <div className="rounded-lg border border-border bg-surface p-3.5 space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
                          <Globe className="size-4 text-primary shrink-0" aria-hidden="true" />
                          <span>Composición Activa vs. Histórica</span>
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed tabular-nums">
                          Integra <strong className="text-fg">31.570 fuentes activas</strong>{' '}
                          (29.905 revistas arbitradas —incluyendo 8.905 Gold OA—, 1.514 series de
                          libros y 151 trade journals) frente a{' '}
                          <strong className="text-fg">16.790 descontinuadas (35,1 %)</strong>.
                        </p>
                      </div>

                      <div className="rounded-lg border border-border bg-surface p-3.5 space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
                          <ShieldAlert className="size-4 text-warning shrink-0" aria-hidden="true" />
                          <span>Suspensión durante Reevaluación</span>
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed">
                          Ante alertas éticas o anomalías bibliométricas (
                          <em>Outlier Performance</em>), el CSAB reevalúa la revista y{' '}
                          <strong className="text-fg">suspende temporalmente el flujo de indexación</strong>{' '}
                          hasta emitir dictamen definitivo.
                        </p>
                      </div>

                      <div className="rounded-lg border border-border bg-surface p-3.5 space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
                          <ShieldCheck className="size-4 text-primary shrink-0" aria-hidden="true" />
                          <span>Efecto Pre-corte vs. Post-corte</span>
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed">
                          Los artículos indexados <strong className="text-fg">antes del corte</strong>{' '}
                          se conservan permanentemente en Scopus como registro científico estable;
                          todo artículo posterior al corte queda excluido (cambios de ISSN o
                          editorial no garantizan continuidad automática).
                        </p>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* Sub-bloque B.2: Tiempos de Ingesta y Tipologías Excluidas */}
                {showScopusRuleId('scopus-ingestion-doc-types') ? (
                  <div className="rounded-xl border border-border bg-bg/60 p-4 sm:p-5 space-y-4 min-w-0">
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-mono text-[10.5px] uppercase tracking-widest text-info">
                        2.2 · Ventanas Oficiales de Ingesta desde Editoriales
                      </div>
                      <h3 className="font-display text-base font-semibold text-fg">
                        Tiempos de Indexación en Línea y Elegibilidad Documental
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 min-w-0">
                      <div className="rounded-lg border border-border bg-surface p-3.5 space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-fg">
                            e-Feeds XML / PDF (&gt; 95 % revistas)
                          </span>
                          <Badge tone="primary" size="sm" className="tabular-nums">
                            2–3 semanas
                          </Badge>
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed tabular-nums">
                          Tiempo estándar de procesamiento tras la publicación oficial del artículo
                          en el portal web de la revista científica.
                        </p>
                      </div>

                      <div className="rounded-lg border border-border bg-surface p-3.5 space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-fg">
                            Articles-in-Press (AiP)
                          </span>
                          <Badge tone="success" size="sm" className="tabular-nums">
                            ~4 días
                          </Badge>
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed tabular-nums">
                          Soportado en <strong className="text-fg">10.179+ revistas</strong> de 15
                          grandes editoriales tras envío FTP; se fusiona y deduplica al cerrarse el
                          volumen final.
                        </p>
                      </div>

                      <div className="rounded-lg border border-border bg-surface p-3.5 space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-fg">
                            Entregas Impresas / Físicas
                          </span>
                          <Badge tone="neutral" size="sm" className="tabular-nums">
                            4–5 semanas
                          </Badge>
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed tabular-nums">
                          Aplica únicamente al segmento residual de títulos seriados sin alimentación
                          electrónica automatizada.
                        </p>
                      </div>
                    </div>

                    <Alert
                      tone="warning"
                      icon={<AlertTriangle className="size-4" aria-hidden="true" />}
                    >
                      <AlertTitle>
                        Tipologías documentales que NO suman métricas ni citaciones en Scopus
                      </AlertTitle>
                      <AlertDescription>
                        Solo suman literatura primaria: <strong>Article</strong> (incluye{' '}
                        <em>case reports</em>, <em>technical notes</em> y{' '}
                        <em>short communications</em>), <strong>Review</strong>,{' '}
                        <strong>Short survey</strong>, <strong>Data paper</strong>,{' '}
                        <strong>Conference paper</strong> (texto completo), <strong>Book</strong> y{' '}
                        <strong>Book Chapter</strong>. Por regla oficial de Elsevier, los{' '}
                        <strong>Preprints</strong> (<em>arXiv, SSRN, Research Square, bioRxiv, medRxiv</em>),{' '}
                        <strong>Book reviews</strong> y{' '}
                        <strong>Conference meeting abstracts</strong> no se contabilizan en
                        producción institucional, citaciones ni índice h.
                      </AlertDescription>
                    </Alert>
                  </div>
                ) : null}

                {/* Sub-bloque B.3: Matriz Oficial de SLAs de Scopus Support (Octubre 2025) */}
                {showScopusRuleId('scopus-support-slas') ? (
                  <div className="rounded-xl border border-border bg-bg/60 p-4 sm:p-5 space-y-4 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-mono text-[10.5px] uppercase tracking-widest text-warning">
                          2.3 · Matriz Oficial de SLAs de Scopus Support (Octubre 2025)
                        </div>
                        <h3 className="font-display text-base font-semibold text-fg">
                          Tiempos de Procesamiento en Días Hábiles y Prerrequisitos de Reclamación
                        </h3>
                      </div>
                      <Badge tone="warning" size="sm" dot className="tabular-nums">
                        Ventana previa obligatoria: ≥ 4 semanas
                      </Badge>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 min-w-0">
                      <div className="rounded-lg border border-warning/40 bg-surface p-4 space-y-2 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <Building2 className="size-4 text-warning shrink-0" aria-hidden="true" />
                          <Badge tone="warning" size="md" className="tabular-nums">
                            ~21 días hábiles
                          </Badge>
                        </div>
                        <div className="font-display text-sm font-semibold text-fg">
                          Dato faltante o erróneo en documento (Filiación AF-ID)
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed tabular-nums break-words">
                          Canal: <strong>Document Correction</strong> (
                          <em>Some of my information is missing or incorrect</em>, hasta{' '}
                          <span className="font-mono font-semibold text-fg">&lt;10</span> artículos
                          por ticket). Vincula <strong className="text-fg">AF-ID 60106970</strong>{' '}
                          (Barranquilla) o <strong className="text-fg">60112687</strong> (Cúcuta) y
                          corrige desvíos hacia USB Caracas (60026438).
                        </p>
                      </div>

                      <div className="rounded-lg border border-info/40 bg-surface p-4 space-y-2 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <FileText className="size-4 text-info shrink-0" aria-hidden="true" />
                          <Badge tone="info" size="md" className="tabular-nums">
                            ~17 días hábiles
                          </Badge>
                        </div>
                        <div className="font-display text-sm font-semibold text-fg">
                          Documento faltante en revista activa
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed tabular-nums">
                          Canal: <em>Some of my documents are missing</em>. Exige obligatoriamente
                          que la revista esté vigente en <em>Scopus Source List</em> (de lo
                          contrario se cierra como <em>Out of scope</em>) y haber esperado mínimo{' '}
                          <strong className="text-fg">4 semanas</strong> desde publicación.
                        </p>
                      </div>

                      <div className="rounded-lg border border-primary/40 bg-surface p-4 space-y-2 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <UserCheck className="size-4 text-primary shrink-0" aria-hidden="true" />
                          <Badge tone="primary" size="md" className="tabular-nums">
                            ~5–7 días hábiles
                          </Badge>
                        </div>
                        <div className="font-display text-sm font-semibold text-fg">
                          Corrección o unificación de perfil de autor (AU-ID)
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed tabular-nums">
                          Canal: <strong>Author Feedback Wizard (AFW)</strong> con sincronización
                          mensual ORCID, articulado con el{' '}
                          <strong>Institution Profile Wizard (IPW)</strong> para variantes
                          organizacionales Unisimón.
                        </p>
                      </div>
                    </div>

                    <div className="rounded-lg border border-info/35 bg-surface p-3.5 sm:p-4 space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                        <div className="font-display text-sm font-semibold text-fg min-w-0 break-words">
                          Protocolo directo en formulario oficial y política editorial{' '}
                          <em>“As published”</em>
                        </div>
                        <a
                          href="https://www.elsevier.support/scopus/contact"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg/60 px-2.5 py-1.5 font-mono text-xs font-medium text-info hover:bg-surface-muted/60 hover:border-border-strong transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-w-0 break-all"
                        >
                          <span>elsevier.support/scopus/contact</span>
                          <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                        </a>
                      </div>
                      <p className="text-xs text-fg-muted leading-relaxed tabular-nums break-words">
                        Para corregir filiación institucional de un artículo ya visible en Scopus
                        (radicación inmediata sin esperar 4 semanas), ingresar a{' '}
                        <a
                          href="https://www.elsevier.support/scopus/contact"
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-info hover:underline underline-offset-2 break-all"
                        >
                          https://www.elsevier.support/scopus/contact
                        </a>{' '}
                        eligiendo <strong className="font-mono text-fg">Your Role: Author</strong>{' '}
                        (correo <code className="font-mono text-primary">@unisimon.edu.co</code>) →{' '}
                        <strong className="font-mono text-fg">
                          Contact Reason: Document Correction
                        </strong>{' '}
                        + <strong className="text-fg">PDF publicado</strong> adjunto en{' '}
                        <em>Attachments</em> (consolida hasta{' '}
                        <span className="font-mono font-semibold text-fg">&lt;10</span> artículos
                        propios por ticket). Por la regla{' '}
                        <strong className="text-fg">
                          <em>“As published”</em>
                        </strong>{' '}
                        de Elsevier, si el XML/PDF editorial imprimió por error{' '}
                        <code className="font-mono text-fg">“Barranquilla, Venezuela”</code> o{' '}
                        <code className="font-mono text-fg">“Cúcuta, Venezuela”</code>, el autor
                        debe solicitar en paralelo a la revista corregir el país a{' '}
                        <code className="font-mono text-fg">“Colombia”</code> para blindar la
                        reasignación a <strong className="text-fg">AF-ID 60106970</strong> o{' '}
                        <strong className="text-fg">60112687</strong>.
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>
            </MetrikSectionCard>
          ) : null}

          {/* C. Semáforo Preventivo Minciencias e Integridad Científica */}
          {showMincienciasSemaforoBlock ? (
            <>
              <MetrikSectionCard
                eyebrow="Modelo Nacional de Medición"
                title="3. Semáforo Preventivo Minciencias (Existencia y Calidad — Metri-K)"
                description="Evaluación preventiva de libros, capítulos y artículos frente a los requisitos de Existencia y Calidad antes del cierre de convocatoria."
              >
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 min-w-0">
                  <div className="rounded-xl border border-primary/35 bg-primary-soft/30 p-4 space-y-2 min-w-0">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="size-4 text-primary shrink-0" aria-hidden="true" />
                      <Badge tone="success" size="sm" dot>
                        Listo para Metri-K
                      </Badge>
                    </div>
                    <p className="text-xs sm:text-sm text-fg leading-relaxed tabular-nums">
                      Cumple el <span className="font-mono font-semibold">100 %</span> de criterios
                      de <strong>Existencia</strong> (ISBN/ISSN validado, autores vinculados, handle
                      Bonga o DOI) y de <strong>Calidad</strong> (arbitraje por ≥ 2 pares externos
                      doble ciego, certificado de créditos de proyecto y cuartil SJR homologado).
                    </p>
                  </div>

                  <div className="rounded-xl border border-warning/45 bg-warning-soft/45 p-4 space-y-2 min-w-0">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="size-4 text-warning shrink-0" aria-hidden="true" />
                      <Badge tone="warning" size="sm" dot>
                        Riesgo Subsanable (Calidad)
                      </Badge>
                    </div>
                    <p className="text-xs sm:text-sm text-fg leading-relaxed">
                      El producto existe y es válido, pero requiere completar al menos un soporte
                      documental de máxima categoría (acta de pares externos, vínculo Bonga, cruce
                      Cámara del Libro o verificación de filiación AF-ID).
                    </p>
                  </div>

                  <div className="rounded-xl border border-danger/35 bg-danger-soft/35 p-4 space-y-2 min-w-0">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="size-4 text-danger shrink-0" aria-hidden="true" />
                      <Badge tone="danger" size="sm" dot>
                        Bloqueo de Existencia
                      </Badge>
                    </div>
                    <p className="text-xs sm:text-sm text-fg leading-relaxed tabular-nums">
                      Carece de un requisito mínimo excluyente (obra sin ISBN, extensión &lt; 49
                      páginas postulada como LIB, revista descontinuada Post-corte o producto sin
                      autor institucional vinculado).
                    </p>
                  </div>
                </div>
              </MetrikSectionCard>

              <MetrikSectionCard
                eyebrow="Aseguramiento Previo al Giro"
                title="4. Compuertas Obligatorias para Similitud, Traducción ENAGO y Pagos APC"
                description="Controles técnicos verificados sobre cada expediente antes de comprometer recursos institucionales."
              >
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 min-w-0">
                  <div className="rounded-xl border border-border bg-bg/60 p-4 space-y-2 min-w-0">
                    <div className="flex items-center gap-2 text-fg font-display text-sm font-semibold tabular-nums">
                      <FileSearch className="size-4 text-primary shrink-0" aria-hidden="true" />
                      <span>Umbral Compilatio (≤ 20 % · Máx. 3 intentos)</span>
                    </div>
                    <p className="text-xs sm:text-sm text-fg-muted leading-relaxed tabular-nums">
                      Ningún manuscrito avanza a ENAGO ni APC si supera el{' '}
                      <strong className="text-fg">20 % de similitud textual</strong> (excluyendo
                      referencias y citas) o agota el tope de 3 revisiones sin subsanación.
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-bg/60 p-4 space-y-2 min-w-0">
                    <div className="flex items-center gap-2 text-fg font-display text-sm font-semibold tabular-nums">
                      <ShieldCheck className="size-4 text-info shrink-0" aria-hidden="true" />
                      <span>Idoneidad Editorial de Revistas</span>
                    </div>
                    <p className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                      Audita cobertura vigente en Scopus/WoS, correspondencia ISSN ↔ editorial,
                      tiempos reales de arbitraje, membresía COPE/DOAJ y ausencia en{' '}
                      <em>Discontinued Sources</em>.
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-bg/60 p-4 space-y-2 min-w-0">
                    <div className="flex items-center gap-2 text-fg font-display text-sm font-semibold tabular-nums">
                      <Building2 className="size-4 text-primary shrink-0" aria-hidden="true" />
                      <span>Filiación AF-ID 60106970 y 60112687</span>
                    </div>
                    <p className="text-xs sm:text-sm text-fg-muted leading-relaxed tabular-nums">
                      Exige normalizar la firma institucional como{' '}
                      <strong className="text-fg">Universidad Simón Bolívar</strong> y correo{' '}
                      <code className="font-mono text-xs text-primary">@unisimon.edu.co</code> para
                      indexar automáticamente en Barranquilla (60106970) o Cúcuta (60112687).
                    </p>
                  </div>
                </div>
              </MetrikSectionCard>
            </>
          ) : null}

          {/* D. Políticas SLA Internas en Días Hábiles de Colombia (Preservadas 100 %) */}
          {!isExternalOrFaculty && (!normalizedQuery || filteredSlaRows.length > 0) ? (
            <MetrikSectionCard
              eyebrow="Acuerdos Internos de Nivel de Servicio"
              title="5. Políticas SLA del Departamento de Publicaciones (Días Hábiles Colombia)"
              description="El motor interno SLA mide la oportunidad de respuesta descontando sábados, domingos y festivos nacionales de Colombia. La atención en el mismo día hábil registra 0 días."
            >
              <div className="space-y-4 min-w-0">
                {loading ? (
                  <div className="space-y-2.5">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                ) : (
                  <MetrikDataTable
                    columns={slaColumns}
                    data={filteredSlaRows}
                    resetKey={globalSearch}
                    searchFn={(row, q) => {
                      const mode =
                        row.day_counting_mode === 'calendar_days'
                          ? 'días calendario'
                          : 'días hábiles colombia';
                      return `${row.service_label} ${row.service_key} ${row.max_days} ${mode}`
                        .toLowerCase()
                        .includes(q);
                    }}
                    searchPlaceholder="Filtrar servicio editorial o modalidad SLA..."
                    searchAriaLabel="Filtrar políticas SLA internas"
                    pageSize={10}
                    stackOnMobile
                    emptyIcon={<Clock aria-hidden="true" />}
                    emptyTitle="Sin políticas SLA para mostrar"
                    emptyDescription="No hay políticas internas que coincidan con el criterio actual."
                    onClearFilters={normalizedQuery ? handleResetFilters : undefined}
                  />
                )}

                {isAdmin ? (
                  <Alert tone="warning" icon={<Scale className="size-4" aria-hidden="true" />}>
                    <AlertTitle>
                      Fórmula de Evaluación Ponderada por Rol (Exclusivo Jefatura)
                    </AlertTitle>
                    <AlertDescription>
                      Cada integrante se compara únicamente frente a la{' '}
                      <strong>Media Grupal de su propia cohorte</strong> (ej.{' '}
                      <em>Coeditores/Gestores de Facultad</em> entre sí,{' '}
                      <em>Apoyo Transversal</em> entre sí), aplicando pesos porcentuales según las
                      funciones reales de su cargo y tope de normalización al{' '}
                      <span className="font-mono font-semibold tabular-nums">130 %</span> por
                      indicador para evitar sesgos extremos, combinado con su porcentaje real de
                      cumplimiento SLA.
                    </AlertDescription>
                  </Alert>
                ) : null}
              </div>
            </MetrikSectionCard>
          ) : null}
        </TabsContent>

        {/* =====================================================================
         * TAB 4 (DIÁTAXIS REFERENCE · NTC 5854): GLOSARIO Y REFERENCIA MINCIENCIAS
         * ===================================================================== */}
        <TabsContent value="glosario" className="space-y-5 min-w-0">
          {/* 4.A. Glosario Oficial Buscable y Filtrable (24 Términos Clave) */}
          <MetrikSectionCard
            eyebrow="Transparencia en Lenguaje Claro · NTC 5854 / Res. MinTIC 1519"
            title="1. Glosario Oficial de Siglas Bibliométricas, Editoriales y Normativas (24 Términos)"
            description="Definiciones estandarizadas empleadas en auditorías Scopus, apoyos APC/ENAGO, Repositorio Bonga y certificaciones Minciencias 2024."
          >
            <div className="space-y-4 min-w-0">
              <MetrikChipFilterBar
                items={glossaryCategoryItems}
                value={glossaryCategory}
                onChange={setGlossaryCategory}
                ariaLabel="Filtrar glosario oficial por área temática"
              />

              <MetrikDataTable
                columns={glossaryColumns}
                data={filteredGlossaryRows}
                resetKey={`${globalSearch}::${glossaryCategory}`}
                searchFn={(row, q) =>
                  `${row.term} ${row.category} ${row.definition}`.toLowerCase().includes(q)
                }
                searchPlaceholder="Filtrar entre los 24 términos oficiales (ej. AF-ID, AiP, CSAB, UNISIL, LIB)..."
                searchAriaLabel="Buscar término o sigla en el glosario oficial"
                pageSize={25}
                stackOnMobile
                emptyIcon={<BookOpen aria-hidden="true" />}
                emptyTitle="Sin términos coincidentes en el glosario"
                emptyDescription="Restablece la categoría o el buscador global para consultar las 24 definiciones oficiales."
                onClearFilters={hasActiveFilters ? handleResetFilters : undefined}
              />
            </div>
          </MetrikSectionCard>

          {/* 4.B. Tabla de Referencia Rápida de los 8 Productos de Certificados Minciencias 2024 */}
          <MetrikSectionCard
            eyebrow="Convocatoria Nacional Minciencias 2024"
            title="2. Matriz de Referencia Rápida: 8 Productos Oficiales de Certificación y Autoridades Firmantes"
            description="Reglas de firma institucional (Vicerrector vs. Jefe de Publicaciones), número de certificados expedidos y topes obligatorios de páginas."
          >
            <div className="space-y-4 min-w-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 min-w-0">
                <div className="rounded-lg border border-primary/35 bg-primary-soft/25 p-3 space-y-0.5 min-w-0">
                  <div className="font-mono text-[10.5px] uppercase tracking-widest text-primary">
                    Libro Investigación (LIB)
                  </div>
                  <div className="font-display text-base font-bold text-fg tabular-nums">
                    ≥ 49 páginas
                  </div>
                  <div className="text-xs text-fg-muted">
                    Mínimo obligatorio UNESCO / Minciencias + 2 pares externos
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-0.5 min-w-0">
                  <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                    Cartilla (NO_ESP)
                  </div>
                  <div className="font-display text-base font-bold text-fg tabular-nums">
                    ≤ 25 páginas
                  </div>
                  <div className="text-xs text-fg-muted">
                    Tope máximo estricto para cartillas divulgativas
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-0.5 min-w-0">
                  <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                    Manual No Esp. (NO_ESP)
                  </div>
                  <div className="font-display text-base font-bold text-fg tabular-nums">
                    ≤ 20 páginas
                  </div>
                  <div className="text-xs text-fg-muted">
                    Tope máximo estricto para manuales de apropiación
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-0.5 min-w-0">
                  <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                    Boletín (NO_ESP / BOL)
                  </div>
                  <div className="font-display text-base font-bold text-fg tabular-nums">
                    ≤ 8 páginas
                  </div>
                  <div className="text-xs text-fg-muted">
                    Tope máximo estricto para boletines divulgativos
                  </div>
                </div>
              </div>

              <MetrikDataTable
                columns={certReferenceColumns}
                data={filteredCertReferenceRows}
                resetKey={globalSearch}
                searchFn={(row, q) =>
                  `${row.code} ${row.productName} ${row.blockName} ${row.signerTitle} ${row.requirementsAndCaps}`
                    .toLowerCase()
                    .includes(q)
                }
                searchPlaceholder="Filtrar por código (LIB, CAP_LIB, NO_ESP...), firmante o tope de páginas..."
                searchAriaLabel="Filtrar los 8 productos oficiales de certificados Minciencias 2024"
                pageSize={10}
                stackOnMobile
                emptyIcon={<Award aria-hidden="true" />}
                emptyTitle="Sin productos Minciencias coincidentes"
                emptyDescription="Limpia la búsqueda para consultar los 8 productos oficiales de certificación."
                onClearFilters={normalizedQuery ? handleResetFilters : undefined}
              />
            </div>
          </MetrikSectionCard>
        </TabsContent>

        {/* =====================================================================
         * TAB 5: PREGUNTAS FRECUENTES DINÁMICAS (POSTGRESQL + ADMIN)
         * ===================================================================== */}
        <TabsContent value="faq" className="space-y-5 min-w-0">
          <MetrikSectionCard
            eyebrow="Base de Conocimiento en Vivo"
            title="Preguntas Frecuentes Institucionales"
            description="Respuestas oficiales sincronizadas desde PostgreSQL según tu audiencia y perfil institucional."
            actions={
              isAdmin ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus className="size-4" aria-hidden="true" />}
                  onClick={() => setShowFaqForm(true)}
                >
                  Agregar Pregunta Frecuente
                </Button>
              ) : undefined
            }
          >
            <div className="space-y-4 min-w-0">
              <MetrikChipFilterBar
                items={faqCategoryItems}
                value={faqCategory}
                onChange={setFaqCategory}
                ariaLabel="Filtrar preguntas frecuentes por categoría"
              />

              {loading ? (
                <div className="space-y-2.5">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : filteredFaqs.length === 0 ? (
                <EmptyState
                  icon={<HelpCircle aria-hidden="true" />}
                  title="No se encontraron preguntas frecuentes"
                  description="Prueba con otro término en el buscador global o selecciona todas las categorías."
                  action={
                    hasActiveFilters ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleResetFilters}
                      >
                        Restablecer filtros
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <div className="space-y-2.5 min-w-0">
                  {filteredFaqs.map((f) => {
                    const isOpen = openFaqIds.includes(f.id);
                    return (
                      <Collapsible
                        key={f.id}
                        open={isOpen}
                        onOpenChange={(next) => toggleFaqOpen(f.id, next)}
                      >
                        <div
                          className={cn(
                            'rounded-xl border transition-colors duration-fast min-w-0',
                            isOpen
                              ? 'border-primary/50 bg-primary-soft/20'
                              : 'border-border bg-surface hover:bg-surface-muted/50',
                          )}
                        >
                          <CollapsibleTrigger className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            <div className="min-w-0 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5">
                              <Badge tone="primary" size="sm" className="w-fit shrink-0">
                                {f.category}
                              </Badge>
                              <span className="font-display text-sm font-semibold text-fg break-words">
                                {f.question}
                              </span>
                            </div>
                            <ChevronDown
                              aria-hidden="true"
                              className={cn(
                                'size-4 shrink-0 text-fg-muted transition-transform duration-base',
                                isOpen && 'rotate-180 text-primary',
                              )}
                            />
                          </CollapsibleTrigger>

                          <CollapsibleContent className="px-4 pb-4 pt-2.5 text-sm text-fg-muted leading-relaxed border-t border-border/60 tabular-nums">
                            {f.answer}
                          </CollapsibleContent>
                        </div>
                      </Collapsible>
                    );
                  })}
                </div>
              )}
            </div>
          </MetrikSectionCard>
        </TabsContent>

        {/* =====================================================================
         * TAB 6 (WCAG 2.2 · 3.2.6): DIRECTORIO POR FACULTAD/SEDE + BUZÓN EN VIVO
         * ===================================================================== */}
        <TabsContent value="feedback" className="space-y-5 min-w-0">
          {/* Directorio Oficial de Atención Humana por Facultad, Sede y Rol Transversal */}
          <MetrikSectionCard
            eyebrow="WCAG 2.2 Criterio 3.2.6 (Consistent Help) · Contacto Humano Directo"
            title="Directorio Oficial de Atención Humana por Facultad, Sede y Servicio Transversal"
            description="Cada unidad académica y servicio transversal cuenta con un profesional responsable en el Departamento de Publicaciones para acompañamiento directo."
          >
            {filteredDirectoryItems.length === 0 ? (
              <EmptyState
                icon={<Mail aria-hidden="true" />}
                title="Sin contactos coincidentes con la búsqueda"
                description="Limpia el buscador global para ver los 10 enlaces oficiales por facultad, sede y servicio."
                action={
                  <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                    Mostrar directorio completo
                  </Button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 min-w-0">
                {filteredDirectoryItems.map((contact) => {
                  const isUserFaculty = Boolean(
                    profile?.canonical_faculty &&
                      contact.canonicalFaculty &&
                      profile.canonical_faculty === contact.canonicalFaculty,
                  );
                  const mailtoHref = `mailto:${contact.email}?subject=${encodeURIComponent(
                    `Consulta SIGED Unisimón — ${contact.unitLabel}`,
                  )}`;

                  return (
                    <div
                      key={contact.id}
                      className={cn(
                        'rounded-xl border p-4 flex flex-col justify-between gap-3 min-w-0 transition-colors duration-fast',
                        isUserFaculty
                          ? 'border-primary bg-primary-soft/25'
                          : 'border-border bg-bg/60 hover:border-border-strong',
                      )}
                    >
                      <div className="space-y-2 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <Badge tone={contact.scopeTone} size="sm">
                            {contact.scopeBadge} · {contact.campus}
                          </Badge>
                          {isUserFaculty ? (
                            <Badge tone="success" size="sm" dot>
                              Tu facultad
                            </Badge>
                          ) : null}
                        </div>

                        <div className="font-display text-sm sm:text-base font-semibold text-fg leading-snug break-words">
                          {contact.unitLabel}
                        </div>

                        <div className="space-y-0.5 min-w-0">
                          <div className="text-xs sm:text-sm font-semibold text-primary break-words">
                            {contact.personLabel}
                          </div>
                          <p className="text-xs text-fg-muted leading-relaxed">
                            {contact.roleSummary}
                          </p>
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-border/70 flex flex-wrap items-center justify-between gap-2 min-w-0">
                        <a
                          href={mailtoHref}
                          className="font-mono text-[11px] text-fg-muted hover:text-primary underline-offset-2 hover:underline min-w-0 break-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                        >
                          {contact.email}
                        </a>
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          leftIcon={<Mail className="size-3.5" aria-hidden="true" />}
                          className="shrink-0 bg-surface"
                        >
                          <a
                            href={mailtoHref}
                            aria-label={`Escribir correo institucional a ${contact.personLabel} (${contact.unitLabel})`}
                          >
                            Escribir correo
                          </a>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </MetrikSectionCard>

          {/* Formulario y Bandeja de Retroalimentación (100 % preservados) */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start min-w-0">
            <MetrikSectionCard
              eyebrow="Soporte y Mejora Continua"
              title="Enviar Retroalimentación o Reportar Ajuste"
              description="¿Encontraste un dato por afinar, necesitas un permiso adicional o tienes una idea de mejora? Tu mensaje llega en tiempo real a la Jefatura de Publicaciones."
              className="xl:col-span-1"
            >
              <form onSubmit={handleSubmitFeedback} className="space-y-4 min-w-0">
                {fbBanner ? (
                  <Alert tone="success">
                    <AlertTitle>Comentario registrado</AlertTitle>
                    <AlertDescription>{fbBanner}</AlertDescription>
                  </Alert>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="help-fb-module">Módulo relacionado</Label>
                  <Select value={fbModule} onValueChange={setFbModule}>
                    <SelectTrigger id="help-fb-module" aria-label="Módulo relacionado">
                      <SelectValue placeholder="Selecciona un módulo" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="General">General / Menú y Permisos</SelectItem>
                      {roleScopedModules.map((m) => (
                        <SelectItem key={m.key} value={m.title}>
                          {m.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="help-fb-type">Tipo de comentario</Label>
                  <Select value={fbType} onValueChange={setFbType}>
                    <SelectTrigger id="help-fb-type" aria-label="Tipo de comentario">
                      <SelectValue placeholder="Selecciona el tipo" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sugerencia">Sugerencia de mejora</SelectItem>
                      <SelectItem value="dato">
                        Ajuste o revisión de un dato / métrica
                      </SelectItem>
                      <SelectItem value="permiso">
                        Solicitud sobre vista o permiso de mi rol
                      </SelectItem>
                      <SelectItem value="incidencia">Reportar incidencia técnica</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="help-fb-message" required>
                    Detalle
                  </Label>
                  <Textarea
                    id="help-fb-message"
                    rows={4}
                    required
                    value={fbMessage}
                    onChange={(e) => setFbMessage(e.target.value)}
                    placeholder="Cuéntanos qué probaste y qué ajuste o mejora propones..."
                  />
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  fullWidth
                  loading={submittingFb}
                  disabled={submittingFb || fbMessage.trim().length < 5}
                  leftIcon={<Send className="size-4" aria-hidden="true" />}
                >
                  Enviar Retroalimentación
                </Button>
              </form>
            </MetrikSectionCard>

            <MetrikSectionCard
              eyebrow={isAdmin ? 'Bandeja de Jefatura' : 'Historial Personal'}
              title={
                isAdmin
                  ? `Retroalimentación Recibida del Equipo (${feedbackList.length})`
                  : `Mis Comentarios Enviados (${feedbackList.length})`
              }
              description={
                isAdmin
                  ? 'Responde y marca como aplicados los ajustes reportados por investigadores y equipo.'
                  : 'Estado actualizado y respuestas emitidas por la Jefatura de Publicaciones.'
              }
              className="xl:col-span-2"
            >
              {loading ? (
                <div className="space-y-2.5">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ) : feedbackList.length === 0 ? (
                <EmptyState
                  icon={<Inbox aria-hidden="true" />}
                  title="Aún no hay comentarios registrados"
                  description="Cuando envíes una sugerencia o reporte de ajuste aparecerá aquí con su estado en tiempo real."
                />
              ) : (
                <div className="space-y-3 max-h-[34rem] overflow-y-auto pr-1 min-w-0">
                  {feedbackList.map((fb) => {
                    const isApplied = fb.status === 'aplicado';
                    return (
                      <div
                        key={fb.id}
                        className={cn(
                          'rounded-xl border p-3.5 sm:p-4 space-y-2.5 min-w-0',
                          isApplied
                            ? 'border-primary/35 bg-primary-soft/20'
                            : 'border-border bg-bg/60',
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-fg min-w-0 break-words">
                            <span>{fb.author_name}</span>
                            <span className="mx-1.5 text-fg-subtle">·</span>
                            <span className="text-primary">{fb.module_name}</span>
                            {fb.feedback_type ? (
                              <span className="ml-2 font-mono text-[11px] text-fg-muted">
                                ({FEEDBACK_TYPE_LABELS[fb.feedback_type] || fb.feedback_type})
                              </span>
                            ) : null}
                          </div>
                          <Badge tone={isApplied ? 'success' : 'warning'} size="sm" dot>
                            {fb.status}
                          </Badge>
                        </div>

                        <p className="text-xs sm:text-sm text-fg leading-relaxed break-words">
                          {fb.message}
                        </p>

                        {fb.admin_response ? (
                          <Alert tone="info" className="py-2.5 px-3">
                            <AlertTitle className="text-xs">Respuesta Jefatura</AlertTitle>
                            <AlertDescription className="text-xs">
                              {fb.admin_response}
                            </AlertDescription>
                          </Alert>
                        ) : null}

                        {isAdmin ? (
                          <div className="pt-2 border-t border-border/70 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <Input
                              size="sm"
                              value={adminReplyMap[fb.id] ?? fb.admin_response ?? ''}
                              onChange={(e) =>
                                setAdminReplyMap((prev) => ({
                                  ...prev,
                                  [fb.id]: e.target.value,
                                }))
                              }
                              placeholder="Respuesta breve opcional al colaborador..."
                              aria-label={`Respuesta de Jefatura para ${fb.author_name}`}
                              className="flex-1 min-w-0"
                            />
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              loading={updatingFbId === fb.id}
                              leftIcon={<CheckCircle2 className="size-3.5" aria-hidden="true" />}
                              onClick={() => void handleAdminUpdateFeedback(fb.id, 'aplicado')}
                              className="shrink-0"
                            >
                              Marcar Aplicado
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </MetrikSectionCard>
          </div>
        </TabsContent>
      </Tabs>

      {/* Sheet responsivo de detalle: Ficha Técnica Oficial CNA / Res. MinTIC 1519 */}
      <MetrikResponsiveSheet
        open={selectedIndicatorSheet !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedIndicatorSheet(null);
        }}
        eyebrow={
          selectedIndicatorSheet
            ? `Ficha Técnica CNA #${String(selectedIndicatorSheet.order).padStart(2, '0')} · Res. MinTIC 1519`
            : 'Ficha Técnica CNA'
        }
        title={selectedIndicatorSheet?.indicator ?? 'Detalle del Indicador'}
        description="Especificación metodológica oficial para auditorías de acreditación CNA, Vicerrectoría y Control Interno."
        desktopClassName="sm:max-w-lg"
      >
        {selectedIndicatorSheet ? (
          <div className="space-y-4 text-sm min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={selectedIndicatorSheet.domainTone} size="md" dot>
                {selectedIndicatorSheet.domainTag}
              </Badge>
              <Badge tone="neutral" size="sm" className="tabular-nums">
                {selectedIndicatorSheet.updateFrequency}
              </Badge>
            </div>

            <div className="rounded-xl border border-border bg-bg/60 p-3.5 space-y-1">
              <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                Fuente Oficial Maestra
              </div>
              <div className="font-mono text-xs text-fg break-words">
                {selectedIndicatorSheet.source}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-bg/60 p-3.5 space-y-1">
              <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                Unidad de Medida
              </div>
              <div className="text-sm font-medium text-fg tabular-nums">
                {selectedIndicatorSheet.unitMeasure}
              </div>
            </div>

            <div className="rounded-xl border border-primary/35 bg-primary-soft/20 p-3.5 space-y-1">
              <div className="font-mono text-[10.5px] uppercase tracking-widest text-primary">
                Fórmula y Regla de Cálculo en SIGED
              </div>
              <p className="text-sm text-fg leading-relaxed tabular-nums">
                {selectedIndicatorSheet.formulaRule}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                <Layers className="size-3.5 text-info" aria-hidden="true" />
                <span>Criterio de Verificación y Control Interno</span>
              </div>
              <p className="text-xs sm:text-sm text-fg-muted leading-relaxed tabular-nums">
                {selectedIndicatorSheet.auditCriterion}
              </p>
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* Sheet responsivo exclusivo Jefatura para crear nueva FAQ (100 % preservado) */}
      {isAdmin ? (
        <MetrikResponsiveSheet
          open={showFaqForm}
          onOpenChange={setShowFaqForm}
          eyebrow="Administración Jefatura"
          title="Agregar Pregunta Frecuente"
          description="Publica una nueva respuesta oficial en PostgreSQL definiendo su categoría temática y visibilidad por rol."
          desktopClassName="sm:max-w-lg"
        >
          <form onSubmit={handleCreateFaq} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="faq-new-category" required>
                Categoría temática
              </Label>
              <Input
                id="faq-new-category"
                value={newFaqCat}
                onChange={(e) => setNewFaqCat(e.target.value)}
                placeholder="Ej. Pagos APC, Certificados QR, Libros..."
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="faq-new-audience">Audiencia objetivo</Label>
              <Select
                value={newFaqAud}
                onValueChange={(v) => setNewFaqAud(v as 'all' | 'staff')}
              >
                <SelectTrigger id="faq-new-audience" aria-label="Audiencia objetivo">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Visible para Todos (Docentes y Equipo)</SelectItem>
                  <SelectItem value="staff">Solo Equipo Interno / Directivos</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="faq-new-question" required>
                Pregunta frecuente
              </Label>
              <Input
                id="faq-new-question"
                value={newFaqQ}
                onChange={(e) => setNewFaqQ(e.target.value)}
                placeholder="Escribe la pregunta frecuente..."
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="faq-new-answer" required>
                Respuesta oficial
              </Label>
              <Textarea
                id="faq-new-answer"
                rows={4}
                value={newFaqA}
                onChange={(e) => setNewFaqA(e.target.value)}
                placeholder="Escribe la respuesta oficial..."
                required
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowFaqForm(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={savingFaq}
                disabled={savingFaq || !newFaqQ.trim() || !newFaqA.trim()}
              >
                Guardar en PostgreSQL
              </Button>
            </div>
          </form>
        </MetrikResponsiveSheet>
      ) : null}
    </MetrikPageShell>
  );
}
