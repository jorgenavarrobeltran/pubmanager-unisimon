'use client';

import { useState, useEffect, useMemo, useCallback, type FormEvent } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  FileSearch,
  GitBranch,
  HelpCircle,
  Inbox,
  MessageSquarePlus,
  Plus,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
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
} from '@/components/ui/metrik-patterns';

const HELP_TABS = ['modulos', 'metodologia', 'flujos', 'faq', 'feedback'] as const;
type HelpTab = (typeof HELP_TABS)[number];

interface ModuleGuideCard {
  key: string;
  moduleKey: string | 'always_docente' | 'always_all';
  title: string;
  category: string;
  href: string;
  purpose: string;
  uses: string[];
  dataSource: string;
  adminOnly?: boolean;
  docenteOnly?: boolean;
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
  interpretation: string;
}

interface WorkflowGuide {
  id: string;
  eyebrow: string;
  title: string;
  badgeText: string;
  badgeTone: MetrikBadgeTone;
  steps: Array<{
    stepNumber: number;
    stepLabel: string;
    name: string;
    desc: string;
  }>;
}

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
      'Docentes: consultar sus artículos Scopus, citas, apoyos APC, traducciones, libros y descargar certificados firmados.',
      'Equipo Editorial: revisar su gestión anual frente a la media de su cohorte y el estado de sus trámites.',
      'Editores en Jefe: alternar con 1 clic entre los indicadores de su revista y su producción como investigador.',
      'Decanaturas y Dirección: explorar el retorno científico e inversión consolidada por Facultad.',
    ],
    dataSource: 'PostgreSQL en vivo + API Elsevier Scopus',
  },
  {
    key: 'ventanilla-docente',
    moduleKey: 'solicitar',
    title: 'Ventanilla Única Docente (7 Servicios)',
    category: 'Servicios al Investigador',
    href: '/solicitar',
    purpose:
      'Punto único digital para que los profesores radiquen solicitudes y consulten la trazabilidad en tiempo real sin correos dispersos.',
    uses: [
      'Solicitar revisión de Similitud Compilatio Magister+ (meta ≤ 20%).',
      'Radicar apoyo de Traducción/Edición ENAGO o Pago de APC con verificación anti-depredadoras integrada.',
      'Agendar Mentoría científica, postular Libro/Capítulo o notificar artículo ya publicado.',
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
      'Tablero gerencial con el pulso global del Departamento de Publicaciones filtrable dinámicamente por vigencia y unidad académica.',
    uses: [
      'Monitorear KPIs consolidados de Scopus, Sello Editorial, Revistas OJS, APC, ENAGO y Certificados.',
      'Identificar alertas operativas y distribución de productos por cuartil Q1–Q4.',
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
      'Historia clínica completa de cada manuscrito a través de sus 4 etapas: 1. Similitud → 2. Traducción ENAGO → 3. Pago APC → 4. Indexación Scopus.',
    uses: [
      'Coeditores de Facultad: abre automáticamente prefiltrado en su facultad asignada para seguimiento focalizado.',
      'Gestionar revisiones documentales, cargar informes PDF y auditar la bitácora inmutable de decisiones.',
      'Exportar matriz consolidada para reporte semestral a Vicerrectoría y Metri-K.',
    ],
    dataSource:
      'Tablas manuscript_dossiers, compilatio_reviews, apc_payments y scopus_institutional_publications',
  },
  {
    key: 'aprobaciones',
    moduleKey: 'aprobaciones',
    title: 'Bandeja Rápida de Firmas, VoBo 1-Clic y Carga Masiva PDF',
    category: 'Administración y Avales',
    href: '/aprobaciones',
    purpose:
      'Acelera las firmas ejecutivas y avales eliminando la descarga manual archivo por archivo.',
    uses: [
      'Visualizar facturas APC, cartas de aceptación, cotizaciones ENAGO y certificados en pantalla dividida.',
      'Aprobar o devolver múltiples trámites seleccionados en un solo clic con registro en auditoría.',
      'Arrastrar decenas de PDFs firmados (Drag & Drop): el motor los empareja automáticamente por código QR, consecutivo o cédula y notifica al autor.',
    ],
    dataSource: 'Tablas certificates y manuscript_dossiers + Supabase Storage',
  },
  {
    key: 'books',
    moduleKey: 'books',
    title: 'Catálogo Editorial de Libros, Bonga y Semáforo Minciencias',
    category: 'Sello Editorial',
    href: '/books',
    purpose:
      'Gobierna las obras del Sello Editorial Ediciones Unisimón desde recepción de manuscrito y evaluación por pares hasta ONIX 3.0 y Bonga.',
    uses: [
      'Cruzar registros oficiales con la Cámara Colombiana del Libro (ISBN digital ↔ impreso) y repositorio DSpace Bonga.',
      'Ejecutar el Semáforo Preventivo Minciencias para detectar obras sin pares, depósito legal o créditos de proyecto antes de convocatoria.',
      'Controlar el inventario físico de ejemplares en oficina y entregas.',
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
    purpose: 'Seguimiento bibliométrico y editorial de las 5 revistas científicas institucionales.',
    uses: [
      'Sincronizar en vivo artículos desde OJS, cuartiles SCImago (32.193 revistas) e índice h/h5 en Google Scholar.',
      'Simular umbrales de citas para ascenso de cuartil SJR/CiteScore y auditar banco de pares externos / endogamia.',
    ],
    dataSource: 'Tablas journals, journal_articles, scimago_journals y google_scholar_profiles',
  },
  {
    key: 'similitud',
    moduleKey: 'similitud',
    title: 'Similitud e Integridad Científica (Compilatio Magister+)',
    category: 'Artículos y Apoyos',
    href: '/similitud',
    purpose:
      'Registro y analítica de evaluaciones de originalidad y detección de escritura asistida por IA.',
    uses: [
      'Controlar tasas de aprobación en primer intento (≤ 20%) por facultad, programa de posgrado y gestor responsable.',
    ],
    dataSource: 'Tabla compilatio_reviews',
  },
  {
    key: 'traducciones',
    moduleKey: 'traducciones',
    title: 'Traducciones y Edición Científica (ENAGO)',
    category: 'Artículos y Apoyos',
    href: '/traducciones',
    purpose:
      'Administra el fondo prepagado en dólares con Crimson Interactive / ENAGO y el consumo por encargo UNISIL.',
    uses: [
      'Monitorear el saldo disponible en USD de la bolsa activa, retenciones, conteo de palabras y cuartil destino.',
      'Coeditores: consultar en modo lectura los encargos de los investigadores de su facultad.',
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
      'Monitorea la ejecución de la bolsa presupuestal anual de APC, retorno en citas Scopus y exposición cambiaria.',
    uses: [
      'Proyectar compromisos en trámite con la TRM Oficial diaria de la Superfinanciera (Datos Abiertos) o modelo Holt.',
      'Auditar cobertura de convenios Read & Publish y verificar indexación efectiva con AF-ID Unisimón.',
    ],
    dataSource: 'Tablas apc_payments, apc_annual_budgets y currency_trm_rates',
  },
  {
    key: 'scopus',
    moduleKey: 'scopus',
    title: 'Catálogo Institucional Scopus (AF-ID 60071447)',
    category: 'Artículos y Apoyos',
    href: '/scopus',
    purpose:
      'Repositorio relacional de toda la producción científica indexada en Elsevier Scopus con filiación Universidad Simón Bolívar.',
    uses: [
      'Filtrar artículos por año, facultad, cuartil SJR, colaboración internacional, acceso abierto y Objetivos de Desarrollo Sostenible (17 ODS).',
    ],
    dataSource: 'Tabla scopus_institutional_publications + Elsevier API',
  },
  {
    key: 'mentorias',
    moduleKey: 'mentorias',
    title: 'Mentorías Científicas y Grupos Scienti',
    category: 'Formación y Acompañamiento',
    href: '/mentorias',
    purpose:
      'Registra sesiones de acompañamiento personalizado a investigadores y articulación con los 46 grupos Scienti.',
    uses: [
      'Documentar acuerdos, compromisos, adopción de Metri-K y cobertura de atención por facultad.',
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
      'Seguimiento de asistencia, evaluación de satisfacción y certificación (≥ 80% de asistencia) en ciclos formativos.',
    uses: ['Consultar inscritos, asistencia por sesión y cobertura entre sedes Barranquilla y Cúcuta.'],
    dataSource: 'Tablas de jornadas y participantes',
  },
  {
    key: 'editors-school',
    moduleKey: 'editors-school',
    title: 'Escuela de Editores (PEC — SI2)',
    category: 'Formación y Acompañamiento',
    href: '/editors-school',
    purpose:
      'Trazabilidad de las cohortes formativas de semilleros editoriales y pasantías en revistas Unisimón.',
    uses: ['Gestionar calificaciones modulares, proyectos integradores y certificación por cohorte.'],
    dataSource: 'Tablas editors_school_cohorts y editors_school_participants',
  },
  {
    key: 'certificates',
    moduleKey: 'certificates',
    title: 'Gestión de Certificados y Avales Bibliográficos con QR',
    category: 'Administración y Avales',
    href: '/certificates',
    purpose:
      'Proyección automatizada en plantillas oficiales Word (.docx) sobre los 8 productos Minciencias con estampado de código QR verificable.',
    uses: [
      'Generar certificados de Sello Propio y Editorial Externa con consecutivo único, enviar a firma de Vicerrectoría y publicar PDF firmado.',
    ],
    dataSource: 'Tabla certificates + verificador público /verificar/[code]',
  },
  {
    key: 'finances',
    moduleKey: 'finances',
    title: 'Finanzas DataWave, Órdenes de Compra y Conciliación',
    category: 'Exclusivo Jefatura',
    href: '/finances',
    purpose:
      'Control presupuestal del Centro de Costo 340201008 y cruce automático entre órdenes de compra DataWave y expedientes operativos.',
    uses: [
      'Importar cortes Excel de DataWave, auditar ejecución mensual y conciliar en 1 clic OC contra APC, Libros y bolsas ENAGO.',
    ],
    dataSource: 'Tablas finance_budget_accounts, finance_purchase_orders y finance_po_reconciliations',
    adminOnly: true,
  },
  {
    key: 'team',
    moduleKey: 'team',
    title: 'Evaluación Ponderada del Equipo y Cumplimiento SLA',
    category: 'Exclusivo Jefatura',
    href: '/team',
    purpose:
      'Sistema objetivo de medición de cargas, tiempos de respuesta en días hábiles y desempeño ponderado por rol frente a la media grupal.',
    uses: [
      'Parametrizar días máximos SLA por servicio, pesos porcentuales por perfil y auditar cuellos de botella.',
    ],
    dataSource: 'Tablas editorial_sla_policies y editorial_role_profiles',
    adminOnly: true,
  },
  {
    key: 'reports',
    moduleKey: 'reports',
    title: 'Centro de Informes Ejecutivos, CNA (34 Prog.), ODS y Auditor Minciencias',
    category: 'Analítica y Sistema',
    href: '/reports',
    purpose:
      'Generación de dossieres ejecutivos para Vicerrectoría, acreditación CNA por programa académico y auditoría preventiva para Metri-K.',
    uses: [
      'Exportar dossieres de alta calidad para los 34 programas académicos, boletín ejecutivo de 8 páginas e informes narrativos asistidos por IA.',
    ],
    dataSource: 'Consolidado multitable PostgreSQL + Gemini AI',
  },
];

const BIBLIOMETRIC_METHODOLOGY_ROWS: BibliometricMethodologyRow[] = [
  {
    id: 'sjr',
    order: 1,
    indicator: 'Cuartil SJR (Q1–Q4)',
    source: 'SCImago Journal & Country Rank (32.193 revistas)',
    domainTag: 'Homologación A1–C',
    interpretation:
      'Ordena las revistas de cada categoría temática según citas ponderadas de 3 años. Define la homologación de artículos A1 (Q1), A2 (Q2), B (Q3) y C (Q4).',
  },
  {
    id: 'citescore',
    order: 2,
    indicator: 'CiteScore y Citas Scopus',
    source: 'API Elsevier Scopus',
    domainTag: 'Impacto Científico',
    interpretation:
      'Promedio de citaciones recibidas en un año por documentos publicados en los 4 años previos; actualiza el retorno de inversión científica por artículo APC.',
  },
  {
    id: 'hindex',
    order: 3,
    indicator: 'Índice h e Índice h5',
    source: 'Google Scholar Institucional',
    domainTag: 'Visibilidad 5 Años',
    interpretation:
      'Un índice h5 = 24 significa que la revista o investigador posee al menos 24 publicaciones de los últimos 5 años con ≥ 24 citas cada una.',
  },
  {
    id: 'trm',
    order: 4,
    indicator: 'Valor Pagado vs. Proyectado (COP)',
    source: 'Superfinanciera (Datos Abiertos 32sa-8pi3) + DataWave',
    domainTag: 'Cambiario TRM',
    interpretation:
      'Los giros cerrados usan el desembolso real en COP de Tesorería; las facturas aprobadas en tránsito se valorizan multiplicando la divisa original (USD/EUR/GBP/CHF) por la TRM Oficial vigente o escenario Holt.',
  },
];

const WORKFLOW_GUIDES: WorkflowGuide[] = [
  {
    id: 'ruta-articulos',
    eyebrow: 'Flujo Operativo 01',
    title: 'Ruta 1 · Ciclo Integral de un Artículo Científico (4 Etapas)',
    badgeText: 'Artículos y Apoyos',
    badgeTone: 'primary',
    steps: [
      {
        stepNumber: 1,
        stepLabel: 'Paso 1',
        name: 'Revisión de Similitud (Compilatio)',
        desc: 'El docente radica el manuscrito en Ventanilla → el gestor genera informe Compilatio Magister+ → requiere ≤ 20% para desbloquear apoyos económicos.',
      },
      {
        stepNumber: 2,
        stepLabel: 'Paso 2',
        name: 'Evaluación de Revista + Traducción ENAGO',
        desc: 'Se valida que la revista destino sea IDÓNEA (18 criterios) → Coordinación cotiza en ENAGO → Dirección otorga VoBo → entrega de manuscrito editado con certificado.',
      },
      {
        stepNumber: 3,
        stepLabel: 'Paso 3',
        name: 'Aprobación y Giro de Pago APC',
        desc: 'Con carta de aceptación y factura → Publicaciones verifica lineamiento → Proyectos valida datos SWIFT/banco → VoBo Dirección → Autorización Vicerrectoría → Giro Tesorería y cruce OC DataWave.',
      },
      {
        stepNumber: 4,
        stepLabel: 'Paso 4',
        name: 'Captura Scopus AF-ID y Reporte Metri-K',
        desc: 'Una vez publicado, el conector Scopus / Cron nocturno vincula automáticamente DOI, EID, citas y cuartil SJR al expediente y al Panel 360° del docente.',
      },
    ],
  },
  {
    id: 'ruta-certificados',
    eyebrow: 'Flujo Operativo 02',
    title: 'Ruta 2 · Solicitud, Firma Digital y Verificación QR 24/7 de Certificados',
    badgeText: 'Certificación con QR',
    badgeTone: 'info',
    steps: [
      {
        stepNumber: 1,
        stepLabel: 'Paso 1',
        name: 'Radicación con Soportes',
        desc: 'El investigador solicita su certificado seleccionando una de las 8 tipologías Minciencias y adjuntando evidencias.',
      },
      {
        stepNumber: 2,
        stepLabel: 'Paso 2',
        name: 'Proyección Word con QR Inmutable',
        desc: 'Gestión Editorial valida metadatos, asigna consecutivo único y genera el documento oficial con código QR apuntando a /verificar/[codigo].',
      },
      {
        stepNumber: 3,
        stepLabel: 'Paso 3',
        name: 'Firma en 1 Clic o Carga Masiva Drag & Drop',
        desc: 'Vicerrectoría / Gestión de Firmas revisa soportes en pantalla dividida y arrastra los PDFs firmados en lote para emparejamiento automático.',
      },
      {
        stepNumber: 4,
        stepLabel: 'Paso 4',
        name: 'Notificación y Validación Externa',
        desc: 'El docente recibe alerta inmediata para descargar su PDF firmado y cualquier par externo puede escanear el QR sin login.',
      },
    ],
  },
  {
    id: 'ruta-libros',
    eyebrow: 'Flujo Operativo 03',
    title: 'Ruta 3 · Obra Editorial de Investigación (OMP → Cámara del Libro → Bonga → Minciencias)',
    badgeText: 'Sello Editorial',
    badgeTone: 'success',
    steps: [
      {
        stepNumber: 1,
        stepLabel: 'Paso 1',
        name: 'Postulación y Originalidad',
        desc: 'Recepción de la obra completa o compilada, verificación Compilatio y revisión de comité editorial.',
      },
      {
        stepNumber: 2,
        stepLabel: 'Paso 2',
        name: 'Evaluación Doble Ciego (≥ 2 Pares Externos)',
        desc: 'Asignación en banco de pares externos con control automático de endogamia institucional y actas de dictamen.',
      },
      {
        stepNumber: 3,
        stepLabel: 'Paso 3',
        name: 'ISBN, Corrección, Diagramación y ONIX 3.0',
        desc: 'Registro ante Cámara Colombiana del Libro (ISBN impreso y digital), asignación de DOI Crossref y exportación XML ONIX 3.0.',
      },
      {
        stepNumber: 4,
        stepLabel: 'Paso 4',
        name: 'Depósito en Bonga y Semáforo Verde Metri-K',
        desc: 'Sincronización con repositorio Bonga (DSpace) y validación 100% en el Auditor Preventivo Minciencias.',
      },
    ],
  },
];

const GLOSSARY_ITEMS = [
  {
    term: 'AF-ID (60071447)',
    def: 'Identificador institucional único de la Universidad Simón Bolívar en Elsevier Scopus. Garantiza que el artículo sume oficialmente a los indicadores de la universidad.',
  },
  {
    term: 'APC (Article Processing Charge)',
    def: 'Cargo de procesamiento cobrado por editoriales científicas internacionales para publicar un artículo aceptado en modalidad de Acceso Abierto inmediato.',
  },
  {
    term: 'SJR (SCImago Journal Rank)',
    def: 'Indicador de prestigio de revistas basado en Scopus que clasifica las publicaciones en cuartiles Q1 (25% superior), Q2, Q3 y Q4. Es el referente de homologación internacional en Minciencias.',
  },
  {
    term: 'SLA (Acuerdo de Nivel de Servicio)',
    def: 'Tiempo máximo objetivo (medido en días hábiles de Colombia) establecido por el Departamento para atender cada etapa de un trámite editorial.',
  },
  {
    term: 'TRM Superfinanciera',
    def: 'Tasa Representativa del Mercado oficial peso/dólar certificada diariamente por la Superintendencia Financiera de Colombia y sincronizada automáticamente desde Datos Abiertos.',
  },
  {
    term: 'Bonga (DSpace)',
    def: 'Repositorio institucional de Acceso Abierto de la Universidad Simón Bolívar (bonga.unisimon.edu.co) donde se preservan libros, capítulos y producción académica.',
  },
  {
    term: 'OJS / OMP (PKP)',
    def: 'Open Journal Systems (gestión de las 5 revistas científicas) y Open Monograph Press (flujo editorial de libros de investigación).',
  },
  {
    term: 'ONIX 3.0',
    def: 'Estándar XML internacional de la industria del libro para intercambiar metadatos bibliográficos y comerciales con distribuidores, bibliotecas e indexadores.',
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

  const [openFaqIds, setOpenFaqIds] = useState<string[]>([]);
  const [faqs, setFaqs] = useState<FaqRecord[]>([]);
  const [slaPolicies, setSlaPolicies] = useState<SlaPolicyRecord[]>([]);
  const [feedbackList, setFeedbackList] = useState<FeedbackRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Feedback form state
  const [fbModule, setFbModule] = useState('General');
  const [fbType, setFbType] = useState('sugerencia');
  const [fbMessage, setFbMessage] = useState('');
  const [submittingFb, setSubmittingFb] = useState(false);
  const [fbBanner, setFbBanner] = useState<string | null>(null);
  const [adminReplyMap, setAdminReplyMap] = useState<Record<string, string>>({});
  const [updatingFbId, setUpdatingFbId] = useState<string | null>(null);

  // Admin new FAQ sheet state
  const [showFaqForm, setShowFaqForm] = useState(false);
  const [savingFaq, setSavingFaq] = useState(false);
  const [newFaqCat, setNewFaqCat] = useState('General');
  const [newFaqAud, setNewFaqAud] = useState<'all' | 'staff'>('all');
  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');

  const isAdmin = profile?.role === 'admin';
  const isExternalOrFaculty =
    profile?.role === 'investigador' || profile?.role === 'decano_facultad';

  // Synchronize URL query parameters cleanly
  useEffect(() => {
    syncParamsToUrl(
      {
        tab: activeTab,
        q: globalSearch.trim(),
        cat: faqCategory,
        modCat: moduleCategory,
      },
      {
        tab: 'modulos',
        q: '',
        cat: 'TODAS',
        modCat: 'TODAS',
      },
    );
  }, [activeTab, globalSearch, faqCategory, moduleCategory]);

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

  // Strict RBAC filtering for modules accessible to the current user role
  const roleScopedModules = useMemo(() => {
    return MODULE_GUIDES.filter((m) => {
      if (m.adminOnly && !isAdmin) return false;
      if (profile?.role === 'investigador') {
        if (!['mi-panel', 'ventanilla-docente', 'certificates'].includes(m.key)) return false;
      } else if (profile?.role === 'decano_facultad') {
        if (m.key !== 'mi-panel') return false;
      } else {
        if (!hasAccess(m.moduleKey)) return false;
      }
      return true;
    });
  }, [profile?.role, isAdmin, hasAccess]);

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
    const q = globalSearch.toLowerCase().trim();
    return roleScopedModules.filter((m) => {
      if (moduleCategory !== 'TODAS' && m.category !== moduleCategory) return false;
      if (q) {
        const hay = `${m.title} ${m.category} ${m.purpose} ${m.uses.join(' ')} ${m.dataSource}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [roleScopedModules, moduleCategory, globalSearch]);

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
    const q = globalSearch.toLowerCase().trim();
    return faqs.filter((f) => {
      if (faqCategory !== 'TODAS' && f.category !== faqCategory) return false;
      if (q) {
        const hay = `${f.category} ${f.question} ${f.answer}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [faqs, faqCategory, globalSearch]);

  const filteredGlossary = useMemo(() => {
    const q = globalSearch.toLowerCase().trim();
    if (!q) return GLOSSARY_ITEMS;
    return GLOSSARY_ITEMS.filter((g) => `${g.term} ${g.def}`.toLowerCase().includes(q));
  }, [globalSearch]);

  const filteredWorkflows = useMemo(() => {
    const q = globalSearch.toLowerCase().trim();
    if (!q) return WORKFLOW_GUIDES;
    return WORKFLOW_GUIDES.filter((flow) => {
      const hay = `${flow.title} ${flow.badgeText} ${flow.steps.map((s) => `${s.name} ${s.desc}`).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [globalSearch]);

  const filteredBibliometricRows = useMemo(() => {
    const q = globalSearch.toLowerCase().trim();
    if (!q) return BIBLIOMETRIC_METHODOLOGY_ROWS;
    return BIBLIOMETRIC_METHODOLOGY_ROWS.filter((r) =>
      `${r.indicator} ${r.source} ${r.domainTag} ${r.interpretation}`.toLowerCase().includes(q),
    );
  }, [globalSearch]);

  const filteredSlaRows = useMemo(() => {
    const q = globalSearch.toLowerCase().trim();
    if (!q) return slaPolicies;
    return slaPolicies.filter((p) => {
      const modeLabel =
        p.day_counting_mode === 'calendar_days' ? 'días calendario' : 'días hábiles colombia';
      return `${p.service_label} ${p.max_days} ${modeLabel} ${p.target_compliance_pct}`
        .toLowerCase()
        .includes(q);
    });
  }, [slaPolicies, globalSearch]);

  const pendingFeedbackCount = useMemo(() => {
    let pending = 0;
    for (const fb of feedbackList) {
      if (fb.status === 'pendiente') pending += 1;
    }
    return pending;
  }, [feedbackList]);

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'kpi-modulos',
        label: 'Módulos Habilitados',
        value: visibleModules.length,
        hint: `De ${roleScopedModules.length} activos para tu perfil`,
        icon: <Compass aria-hidden="true" />,
        active: activeTab === 'modulos',
        onClick: () => setActiveTab('modulos'),
      },
      {
        id: 'kpi-metodologia',
        label: isExternalOrFaculty ? 'Reglas y Métricas' : 'Políticas SLA Activas',
        value: isExternalOrFaculty
          ? BIBLIOMETRIC_METHODOLOGY_ROWS.length
          : slaPolicies.length || BIBLIOMETRIC_METHODOLOGY_ROWS.length,
        hint: isExternalOrFaculty
          ? 'Minciencias, SJR, CiteScore y TRM'
          : 'Días hábiles Colombia y TRM oficial',
        icon: <Scale aria-hidden="true" />,
        active: activeTab === 'metodologia',
        onClick: () => setActiveTab('metodologia'),
      },
      {
        id: 'kpi-faq',
        label: 'FAQs y Glosario',
        value: filteredFaqs.length + filteredGlossary.length,
        hint: `${filteredFaqs.length} respuestas · ${filteredGlossary.length} siglas`,
        icon: <BookOpen aria-hidden="true" />,
        active: activeTab === 'faq',
        onClick: () => setActiveTab('faq'),
      },
      {
        id: 'kpi-feedback',
        label: isAdmin ? 'Buzón de Soporte' : 'Mis Comentarios',
        value: isAdmin ? pendingFeedbackCount : feedbackList.length,
        hint: isAdmin
          ? `${feedbackList.length} registros totales en PostgreSQL`
          : 'Trazabilidad directa con Jefatura',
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
      isExternalOrFaculty,
      slaPolicies.length,
      filteredFaqs.length,
      filteredGlossary.length,
      isAdmin,
      pendingFeedbackCount,
      feedbackList.length,
    ],
  );

  const bibliometricColumns = useMemo<ColumnDef<BibliometricMethodologyRow>[]>(
    () => [
      {
        id: 'indicador',
        header: 'Indicador / Métrica',
        accessorFn: (row) => row.indicator,
        cell: ({ row }) => (
          <div className="space-y-1 min-w-0">
            <div className="font-semibold text-fg">{row.original.indicator}</div>
            <Badge tone="info" size="sm">
              {row.original.domainTag}
            </Badge>
          </div>
        ),
      },
      {
        id: 'fuente_oficial',
        header: 'Fuente Oficial Conectada',
        accessorFn: (row) => row.source,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted">{row.original.source}</span>
        ),
      },
      {
        id: 'interpretacion',
        header: 'Cálculo e Interpretación en PubManager',
        accessorFn: (row) => row.interpretation,
        cell: ({ row }) => (
          <span className="text-sm text-fg leading-relaxed">{row.original.interpretation}</span>
        ),
      },
    ],
    [],
  );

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

  const toggleFaqOpen = useCallback((id: string, nextOpen: boolean) => {
    setOpenFaqIds((prev) => {
      if (nextOpen) {
        return prev.includes(id) ? prev : [...prev, id];
      }
      return prev.filter((item) => item !== id);
    });
  }, []);

  const hasActiveFilters = Boolean(
    globalSearch.trim().length > 0 || faqCategory !== 'TODAS' || moduleCategory !== 'TODAS',
  );

  const handleResetFilters = useCallback(() => {
    setGlobalSearch('');
    setFaqCategory('TODAS');
    setModuleCategory('TODAS');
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
        eyebrow="Documentación Institucional · Metodología & Soporte"
        badgeText="Centro de Ayuda"
        badgeTone="primary"
        title="Centro de Ayuda, Metodología y Preguntas Frecuentes"
        description="Guía interactiva personalizada según tu rol institucional, criterios técnicos de evaluación (Minciencias, Scopus, Compilatio, TRM y tiempos SLA), flujos paso a paso y buzón directo de retroalimentación."
        actions={
          <MetrikShareViewButton
            title="Centro Institucional de Ayuda — PubManager Unisimón"
            summaryText="Consulta la guía de módulos, metodología bibliométrica, políticas SLA y preguntas frecuentes en PubManager."
          />
        }
      />

      {/* Buscador transversal */}
      <Card className="w-full max-w-full min-w-0 rounded-xl">
        <CardContent className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="min-w-0 shrink-0">
            <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
              Búsqueda transversal en vivo
            </div>
            <div className="text-xs text-fg-muted">
              Filtra módulos, fórmulas bibliométricas, rutas operativas, glosario y FAQs
            </div>
          </div>
          <MetrikSearchInput
            value={globalSearch}
            onChange={setGlobalSearch}
            placeholder="Ej: Compilatio, TRM, QR, Minciencias, SLA, AF-ID..."
            ariaLabel="Buscar en manual, fórmulas o preguntas frecuentes"
            className="w-full sm:flex-1 min-w-0"
          />
        </CardContent>
      </Card>

      <MetrikActiveFilterBar
        visible={hasActiveFilters}
        summary={
          <span>
            Filtros activos:{' '}
            {globalSearch.trim() ? (
              <strong className="font-mono text-primary">“{globalSearch.trim()}”</strong>
            ) : null}{' '}
            {moduleCategory !== 'TODAS' ? <span>· Categoría módulo: {moduleCategory} </span> : null}
            {faqCategory !== 'TODAS' ? <span>· Categoría FAQ: {faqCategory}</span> : null}
          </span>
        }
        onReset={handleResetFilters}
      />

      <MetrikKpiStrip items={kpiItems} columns={4} />

      <Tabs
        value={activeTab}
        onValueChange={(next) => setActiveTab(next as HelpTab)}
        className="w-full min-w-0 space-y-4 sm:space-y-5"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="modulos">
            <Compass className="size-4 mr-1.5" aria-hidden="true" />
            <span>Guía de Módulos</span>
            <span className="ml-1.5 font-mono text-xs tabular-nums text-fg-subtle">
              ({visibleModules.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="metodologia">
            <Scale className="size-4 mr-1.5" aria-hidden="true" />
            <span>Metodología y Reglas</span>
          </TabsTrigger>
          <TabsTrigger value="flujos">
            <GitBranch className="size-4 mr-1.5" aria-hidden="true" />
            <span>Flujos Paso a Paso</span>
          </TabsTrigger>
          <TabsTrigger value="faq">
            <BookOpen className="size-4 mr-1.5" aria-hidden="true" />
            <span>Preguntas Frecuentes y Glosario</span>
            <span className="ml-1.5 font-mono text-xs tabular-nums text-fg-subtle">
              ({filteredFaqs.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="feedback">
            <MessageSquarePlus className="size-4 mr-1.5" aria-hidden="true" />
            <span>
              {isAdmin ? 'Buzón de Retroalimentación' : 'Enviar Retroalimentación'}
            </span>
            {isAdmin && pendingFeedbackCount > 0 ? (
              <Badge tone="warning" size="sm" className="ml-1.5 tabular-nums">
                {pendingFeedbackCount} nuevas
              </Badge>
            ) : null}
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {/* =====================================================================
         * TAB 1: GUÍA INTERACTIVA DE MÓDULOS Y USOS (PERSONALIZADA POR ROL)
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
              description="Ajusta el término de búsqueda transversal o restablece la categoría seleccionada."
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
                        <p className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                          {m.purpose}
                        </p>

                        <div className="space-y-1.5">
                          <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                            Usos principales
                          </div>
                          <ul className="list-disc pl-4 space-y-1 text-xs text-fg leading-relaxed">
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
         * TAB 2: METODOLOGÍA DE MEDICIÓN Y REGLAS INSTITUCIONALES
         * ===================================================================== */}
        <TabsContent value="metodologia" className="space-y-5 min-w-0">
          {/* Bloque 1: Semáforo Preventivo Minciencias */}
          <MetrikSectionCard
            eyebrow="Modelo Nacional de Medición"
            title="1. Metodología del Semáforo Preventivo Minciencias (Existencia y Calidad — Metri-K)"
            description="PubManager evalúa preventivamente cada libro, capítulo y artículo frente al Modelo Nacional de Medición de Grupos e Investigadores de Minciencias, clasificándolos en tres estados antes del cierre de ventana."
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 min-w-0">
              <div className="rounded-xl border border-primary/35 bg-primary-soft/30 p-4 space-y-2 min-w-0">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 text-primary shrink-0" aria-hidden="true" />
                  <Badge tone="success" size="sm" dot>
                    Listo para Metri-K
                  </Badge>
                </div>
                <p className="text-xs sm:text-sm text-fg leading-relaxed">
                  Cumple el <span className="font-mono font-semibold tabular-nums">100%</span> de
                  criterios de <strong>Existencia</strong> (ISBN/ISSN validado, autores vinculados,
                  Depósito Legal / enlace Bonga o DOI) y de <strong>Calidad</strong> (evaluación por
                  mínimo 2 pares externos anónimos, certificado de créditos de proyecto y cuartil SJR
                  homologado).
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
                  El producto existe y es válido, pero le falta cargar o verificar al menos un
                  soporte documental de máxima categoría (ej. acta de pares evaluadores, vínculo
                  Bonga, cruce Cámara del Libro o cuartil SJR).
                </p>
              </div>

              <div className="rounded-xl border border-danger/35 bg-danger-soft/35 p-4 space-y-2 min-w-0">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="size-4 text-danger shrink-0" aria-hidden="true" />
                  <Badge tone="danger" size="sm" dot>
                    Bloqueo de Existencia
                  </Badge>
                </div>
                <p className="text-xs sm:text-sm text-fg leading-relaxed">
                  Carece de un requisito mínimo excluyente en convocatoria (obra publicada sin ISBN,
                  revista sin ISSN homologable o producto sin autor institucional enlazado).
                </p>
              </div>
            </div>
          </MetrikSectionCard>

          {/* Bloque 2: Integridad, Anti-depredadoras y Filiación */}
          <MetrikSectionCard
            eyebrow="Integridad Científica y Filiación"
            title="2. Criterios Técnicos para Apoyos de Similitud, Traducción ENAGO y Pagos APC"
            description="Reglas obligatorias de aseguramiento de calidad previas a la aprobación presupuestal."
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 min-w-0">
              <div className="rounded-xl border border-border bg-bg/60 p-4 space-y-2 min-w-0">
                <div className="flex items-center gap-2 text-fg font-display text-sm font-semibold">
                  <FileSearch className="size-4 text-primary shrink-0" aria-hidden="true" />
                  <span>Umbral Compilatio Magister+ (≤ 20%)</span>
                </div>
                <p className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                  Ningún manuscrito avanza a traducción ENAGO ni a pago APC si supera el{' '}
                  <strong className="text-fg tabular-nums">20% de similitud global</strong>{' '}
                  (excluyendo referencias y citas textuales) o presenta alertas críticas de texto
                  sintético no declarado.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-bg/60 p-4 space-y-2 min-w-0">
                <div className="flex items-center gap-2 text-fg font-display text-sm font-semibold">
                  <ShieldCheck className="size-4 text-info shrink-0" aria-hidden="true" />
                  <span>Test Anti-Depredadoras (18 Criterios)</span>
                </div>
                <p className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                  Verifica cobertura activa en Scopus/WoS, correspondencia ISSN ↔ editor, tiempos
                  reales de arbitraje, membresía COPE/DOAJ y ausencia en listas de cobertura
                  interrumpida (<em>Discontinued Sources</em>).
                </p>
              </div>

              <div className="rounded-xl border border-border bg-bg/60 p-4 space-y-2 min-w-0">
                <div className="flex items-center gap-2 text-fg font-display text-sm font-semibold">
                  <Building2 className="size-4 text-primary shrink-0" aria-hidden="true" />
                  <span>Filiación Obligatoria AF-ID 60071447</span>
                </div>
                <p className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                  Todo apoyo exige normalizar la filiación institucional exactamente como{' '}
                  <strong className="text-fg">Universidad Simón Bolívar</strong> y correo{' '}
                  <code className="font-mono text-xs text-primary">@unisimon.edu.co</code> para
                  asegurar la captura automática en Scopus.
                </p>
              </div>
            </div>
          </MetrikSectionCard>

          {/* Bloque 3: Tabla Metodológica Bibliométrica y TRM */}
          <MetrikSectionCard
            eyebrow="Bibliometría y Tasa Cambiaria"
            title="3. Indicadores Bibliométricos y Metodología Cambiaria (TRM Superfinanciera)"
            description="Fuentes oficiales sincronizadas y reglas de cálculo aplicadas en los tableros analíticos."
          >
            <MetrikDataTable
              columns={bibliometricColumns}
              data={filteredBibliometricRows}
              resetKey={globalSearch}
              searchFn={(row, q) =>
                `${row.indicator} ${row.source} ${row.domainTag} ${row.interpretation}`
                  .toLowerCase()
                  .includes(q)
              }
              searchPlaceholder="Filtrar indicador o fuente oficial..."
              searchAriaLabel="Filtrar indicadores bibliométricos y cambiarios"
              pageSize={10}
              stackOnMobile
              emptyIcon={<BarChart3 aria-hidden="true" />}
              emptyTitle="Sin indicadores coincidentes"
              emptyDescription="Ajusta el filtro para visualizar las métricas bibliométricas y cambiarias."
              onClearFilters={globalSearch ? handleResetFilters : undefined}
            />
          </MetrikSectionCard>

          {/* Bloque 4: Tiempos SLA en Días Hábiles (Solo Equipo / Directivos / Admin) */}
          {!isExternalOrFaculty ? (
            <MetrikSectionCard
              eyebrow="Acuerdos de Nivel de Servicio"
              title="4. Metodología de Tiempos de Respuesta (SLA en Días Hábiles de Colombia)"
              description="El motor SLA mide la oportunidad de atención descontando sábados, domingos y los festivos oficiales de Colombia. Si una solicitud se radica y atiende el mismo día hábil se registra atención inmediata (0 días)."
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
                    searchAriaLabel="Filtrar políticas SLA"
                    pageSize={10}
                    stackOnMobile
                    emptyIcon={<Clock aria-hidden="true" />}
                    emptyTitle="Sin políticas SLA para mostrar"
                    emptyDescription="No hay políticas configuradas que coincidan con el criterio actual."
                    onClearFilters={globalSearch ? handleResetFilters : undefined}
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
                      <span className="font-mono font-semibold tabular-nums">130%</span> por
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
         * TAB 3: FLUJOS DE TRABAJO PASO A PASO
         * ===================================================================== */}
        <TabsContent value="flujos" className="space-y-4 min-w-0">
          {filteredWorkflows.length === 0 ? (
            <EmptyState
              icon={<GitBranch aria-hidden="true" />}
              title="Sin rutas operativas coincidentes"
              description="Limpia la búsqueda transversal para consultar las tres rutas institucionales paso a paso."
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
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 min-w-0">
                  {flow.steps.map((s) => (
                    <div
                      key={s.stepLabel}
                      className="rounded-xl border border-border bg-bg/60 p-4 space-y-1.5 min-w-0 flex flex-col justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="font-mono text-[11px] font-semibold uppercase tracking-widest text-primary tabular-nums">
                          {s.stepLabel}
                        </div>
                        <div className="font-display text-sm font-semibold text-fg leading-snug">
                          {s.name}
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed">{s.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </MetrikSectionCard>
            ))
          )}
        </TabsContent>

        {/* =====================================================================
         * TAB 4: PREGUNTAS FRECUENTES (FAQ EN POSTGRESQL) + GLOSARIO
         * ===================================================================== */}
        <TabsContent value="faq" className="space-y-5 min-w-0">
          <MetrikSectionCard
            eyebrow="Base de Conocimiento en Vivo"
            title="Preguntas Frecuentes Institucionales"
            description="Respuestas oficiales sincronizadas desde PostgreSQL según tu audiencia y perfil."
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
                  description="Prueba con otro término de búsqueda o selecciona todas las categorías."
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

                          <CollapsibleContent className="px-4 pb-4 pt-2.5 text-sm text-fg-muted leading-relaxed border-t border-border/60">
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

          {/* Glosario Institucional */}
          <MetrikSectionCard
            eyebrow="Terminología Oficial"
            title="Glosario de Siglas y Conceptos Editoriales"
            description="Definiciones estándar empleadas en auditorías Minciencias, Scopus y procesos editoriales."
          >
            {filteredGlossary.length === 0 ? (
              <EmptyState
                icon={<BookOpen aria-hidden="true" />}
                title="Sin términos coincidentes en el glosario"
                description="Limpia el buscador superior para ver todas las siglas institucionales."
                action={
                  <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                    Mostrar todo el glosario
                  </Button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 min-w-0">
                {filteredGlossary.map((g) => (
                  <div
                    key={g.term}
                    className="rounded-xl border border-border bg-bg/60 p-3.5 space-y-1.5 min-w-0"
                  >
                    <div className="font-mono text-xs font-semibold text-primary break-words">
                      {g.term}
                    </div>
                    <p className="text-xs text-fg-muted leading-relaxed">{g.def}</p>
                  </div>
                ))}
              </div>
            )}
          </MetrikSectionCard>
        </TabsContent>

        {/* =====================================================================
         * TAB 5: BUZÓN DE RETROALIMENTACIÓN Y SUGERENCIAS EN VIVO
         * ===================================================================== */}
        <TabsContent value="feedback" className="min-w-0">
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

      {/* Sheet responsivo exclusivo Jefatura para crear nueva FAQ */}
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
