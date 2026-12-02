'use client';

import { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  HelpCircle,
  BookOpen,
  Compass,
  Scale,
  GitBranch,
  MessageSquarePlus,
  Search,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Clock,
  DollarSign,
  Award,
  Library,
  Receipt,
  Languages,
  FileSearch,
  Globe,
  Users,
  BarChart3,
  Send,
  Plus,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

type HelpTab = 'modulos' | 'metodologia' | 'flujos' | 'faq' | 'feedback';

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

const MODULE_GUIDES: ModuleGuideCard[] = [
  {
    key: 'mi-panel',
    moduleKey: 'mi-panel',
    title: 'Mi Panel 360° Personalizado',
    category: 'Principal',
    href: '/mi-panel',
    purpose: 'Concentra en una sola pantalla los indicadores propios del usuario según su rol institucional (producción científica, gestión operativa o consolidado de facultad).',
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
    purpose: 'Punto único digital para que los profesores radiquen solicitudes y consulten la trazabilidad en tiempo real sin correos dispersos.',
    uses: [
      'Solicitar revisión de Similitud Compilatio Magister+ (meta ≤20 %).',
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
    purpose: 'Tablero gerencial con el pulso global del Departamento de Publicaciones filtrable dinámicamente por vigencia y unidad académica.',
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
    purpose: 'Historia clínica completa de cada manuscrito a través de sus 4 etapas: 1. Similitud → 2. Traducción ENAGO → 3. Pago APC → 4. Indexación Scopus.',
    uses: [
      'Coeditores de Facultad: abre automáticamente prefiltrado en su facultad asignada para seguimiento focalizado.',
      'Gestionar revisiones documentales, cargar informes PDF y auditar la bitácora inmutable de decisiones.',
      'Exportar matriz consolidada para reporte semestral a Vicerrectoría y Metri-K.',
    ],
    dataSource: 'Tablas manuscript_dossiers, compilatio_reviews, apc_payments y scopus_institutional_publications',
  },
  {
    key: 'aprobaciones',
    moduleKey: 'aprobaciones',
    title: 'Bandeja Rápida de Firmas, VoBo 1-Clic y Carga Masiva PDF',
    category: 'Administración y Avales',
    href: '/aprobaciones',
    purpose: 'Acelera las firmas ejecutivas y avales eliminando la descarga manual archivo por archivo.',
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
    purpose: 'Gobierna las obras del Sello Editorial Ediciones Unisimón desde recepción de manuscrito y evaluación por pares hasta ONIX 3.0 y Bonga.',
    uses: [
      'Cruzar registros oficiales con la Cámara Colombiana del Libro (ISBN digital ↔ impreso) y repositorio DSpace Bonga.',
      'Ejecutar el Semáforo Preventivo Minciencias para detectar obras sin pares, depósito legal o créditos de proyecto antes de convocatoria.',
      'Controlar el inventario físico de ejemplares en oficina y entregas.',
    ],
    dataSource: 'Tablas books, book_chapters, book_peer_reviews, camlibro_isbn_records y minciencias_product_audits',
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
    purpose: 'Registro y analítica de evaluaciones de originalidad y detección de escritura asistida por IA.',
    uses: [
      'Controlar tasas de aprobación en primer intento (≤20 %) por facultad, programa de posgrado y gestor responsable.',
    ],
    dataSource: 'Tabla compilatio_reviews',
  },
  {
    key: 'traducciones',
    moduleKey: 'traducciones',
    title: 'Traducciones y Edición Científica (ENAGO)',
    category: 'Artículos y Apoyos',
    href: '/traducciones',
    purpose: 'Administra el fondo prepagado en dólares con Crimson Interactive / ENAGO y el consumo por encargo UNISIL.',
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
    purpose: 'Monitorea la ejecución de la bolsa presupuestal anual de APC, retorno en citas Scopus y exposición cambiaria.',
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
    purpose: 'Repositorio relacional de toda la producción científica indexada en Elsevier Scopus con filiación Universidad Simón Bolívar.',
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
    purpose: 'Registra sesiones de acompañamiento personalizado a investigadores y articulación con los 46 grupos Scienti.',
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
    purpose: 'Seguimiento de asistencia, evaluación de satisfacción y certificación (≥80 % de asistencia) en ciclos formativos.',
    uses: [
      'Consultar inscritos, asistencia por sesión y cobertura entre sedes Barranquilla y Cúcuta.',
    ],
    dataSource: 'Tablas de jornadas y participantes',
  },
  {
    key: 'editors-school',
    moduleKey: 'editors-school',
    title: 'Escuela de Editores (PEC — SI2)',
    category: 'Formación y Acompañamiento',
    href: '/editors-school',
    purpose: 'Trazabilidad de las cohortes formativas de semilleros editoriales y pasantías en revistas Unisimón.',
    uses: [
      'Gestionar calificaciones modulares, proyectos integradores y certificación por cohorte.',
    ],
    dataSource: 'Tablas editors_school_cohorts y editors_school_participants',
  },
  {
    key: 'certificates',
    moduleKey: 'certificates',
    title: 'Gestión de Certificados y Avales Bibliográficos con QR',
    category: 'Administración y Avales',
    href: '/certificates',
    purpose: 'Proyección automatizada en plantillas oficiales Word (.docx) sobre los 8 productos Minciencias con estampado de código QR verificable.',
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
    purpose: 'Control presupuestal del Centro de Costo 340201008 y cruce automático entre órdenes de compra DataWave y expedientes operativos.',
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
    purpose: 'Sistema objetivo de medición de cargas, tiempos de respuesta en días hábiles y desempeño ponderado por rol frente a la media grupal.',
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
    purpose: 'Generación de dossieres ejecutivos para Vicerrectoría, acreditación CNA por programa académico y auditoría preventiva para Metri-K.',
    uses: [
      'Exportar dossieres de alta calidad para los 34 programas académicos, boletín ejecutivo de 8 páginas e informes narrativos asistidos por IA.',
    ],
    dataSource: 'Consolidado multitable PostgreSQL + Gemini AI',
  },
];

const GLOSSARY_ITEMS = [
  { term: 'AF-ID (60071447)', def: 'Identificador institucional único de la Universidad Simón Bolívar en Elsevier Scopus. Garantiza que el artículo sume oficialmente a los indicadores de la universidad.' },
  { term: 'APC (Article Processing Charge)', def: 'Cargo de procesamiento cobrado por editoriales científicas internacionales para publicar un artículo aceptado en modalidad de Acceso Abierto inmediato.' },
  { term: 'SJR (SCImago Journal Rank)', def: 'Indicador de prestigio de revistas basado en Scopus que clasifica las publicaciones en cuartiles Q1 (25 % superior), Q2, Q3 y Q4. Es el referente de homologación internacional en Minciencias.' },
  { term: 'SLA (Acuerdo de Nivel de Servicio)', def: 'Tiempo máximo objetivo (medido en días hábiles de Colombia) establecido por el Departamento para atender cada etapa de un trámite editorial.' },
  { term: 'TRM Superfinanciera', def: 'Tasa Representativa del Mercado oficial peso/dólar certificada diariamente por la Superintendencia Financiera de Colombia y sincronizada automáticamente desde Datos Abiertos.' },
  { term: 'Bonga (DSpace)', def: 'Repositorio institucional de Acceso Abierto de la Universidad Simón Bolívar (bonga.unisimon.edu.co) donde se preservan libros, capítulos y producción académica.' },
  { term: 'OJS / OMP (PKP)', def: 'Open Journal Systems (gestión de las 5 revistas científicas) y Open Monograph Press (flujo editorial de libros de investigación).' },
  { term: 'ONIX 3.0', def: 'Estándar XML internacional de la industria del libro para intercambiar metadatos bibliográficos y comerciales con distribuidores, bibliotecas e indexadores.' },
];

function AyudaInner() {
  const { profile, hasAccess } = useAuth();
  const searchParams = useSearchParams();
  const initialTab = (searchParams.get('tab') as HelpTab) || 'modulos';

  const [activeTab, setActiveTab] = useState<HelpTab>(
    ['modulos', 'metodologia', 'flujos', 'faq', 'feedback'].includes(initialTab) ? initialTab : 'modulos'
  );
  const [globalSearch, setGlobalSearch] = useState('');
  const [faqCategory, setFaqCategory] = useState('TODAS');
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  const [faqs, setFaqs] = useState<any[]>([]);
  const [slaPolicies, setSlaPolicies] = useState<any[]>([]);
  const [feedbackList, setFeedbackList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Feedback form
  const [fbModule, setFbModule] = useState('General');
  const [fbType, setFbType] = useState('sugerencia');
  const [fbMessage, setFbMessage] = useState('');
  const [submittingFb, setSubmittingFb] = useState(false);
  const [fbBanner, setFbBanner] = useState<string | null>(null);
  const [adminReplyMap, setAdminReplyMap] = useState<Record<string, string>>({});

  // Admin new FAQ modal
  const [showFaqForm, setShowFaqForm] = useState(false);
  const [newFaqCat, setNewFaqCat] = useState('General');
  const [newFaqAud, setNewFaqAud] = useState<'all' | 'staff'>('all');
  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');

  const isAdmin = profile?.role === 'admin';
  const isExternalOrFaculty = profile?.role === 'investigador' || profile?.role === 'decano_facultad';

  const loadHelpData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/help-center', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setFaqs(json.faqs || []);
        setSlaPolicies(json.slaPolicies || []);
        setFeedbackList(json.feedbackList || []);
        if (json.faqs?.[0]?.id) {
          setOpenFaqId((prev) => prev || json.faqs[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHelpData();
  }, [loadHelpData]);

  useEffect(() => {
    const t = searchParams.get('tab') as HelpTab | null;
    if (t && ['modulos', 'metodologia', 'flujos', 'faq', 'feedback'].includes(t)) {
      setActiveTab(t);
    }
  }, [searchParams]);

  // Filtrar tarjetas de módulos estrictamente a los módulos que el rol del usuario puede usar
  const visibleModules = useMemo(() => {
    const q = globalSearch.toLowerCase().trim();
    return MODULE_GUIDES.filter((m) => {
      if (m.adminOnly && !isAdmin) return false;
      if (profile?.role === 'investigador') {
        if (!['mi-panel', 'ventanilla-docente', 'certificates'].includes(m.key)) return false;
      } else if (profile?.role === 'decano_facultad') {
        if (m.key !== 'mi-panel') return false;
      } else {
        if (!hasAccess(m.moduleKey)) return false;
      }

      if (q) {
        const hay = `${m.title} ${m.category} ${m.purpose} ${m.uses.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [profile?.role, isAdmin, hasAccess, globalSearch]);

  const faqCategories = useMemo(() => {
    const cats = new Set<string>(['TODAS']);
    faqs.forEach((f) => f.category && cats.add(f.category));
    return Array.from(cats);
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

  const handleSubmitFeedback = async (e: React.FormEvent) => {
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
        setFbMessage('');
        setFbBanner('✅ ¡Gracias! Tu comentario quedó guardado en PostgreSQL y notificó en tiempo real a la Jefatura.');
        await loadHelpData();
      }
    } finally {
      setSubmittingFb(false);
    }
  };

  const handleAdminUpdateFeedback = async (id: string, status: string) => {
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
      await loadHelpData();
    }
  };

  const handleCreateFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFaqQ.trim() || !newFaqA.trim()) return;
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
      await loadHelpData();
    }
  };

  return (
    <div className="page-container">
      {/* ─── HERO BANNER INSTITUCIONAL ESMERALDA UNISIMÓN ─── */}
      <div
        style={{
          background: 'linear-gradient(135deg, #04391B 0%, #09843B 48%, #0E7490 100%)',
          borderRadius: '20px',
          padding: '28px 32px',
          color: 'white',
          marginBottom: '20px',
          boxShadow: '0 14px 34px -10px rgba(6, 78, 36, 0.38)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '22px',
        }}
      >
        <div style={{ maxWidth: '680px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              background: 'rgba(255,255,255,0.16)',
              padding: '5px 14px',
              borderRadius: '30px',
              fontSize: '11.5px',
              fontWeight: 700,
              marginBottom: '10px',
              border: '1px solid rgba(255,255,255,0.26)',
            }}
          >
            <HelpCircle size={14} /> DOCUMENTACIÓN VIVA · METODOLOGÍA DE MEDICIÓN & SOPORTE
          </div>
          <h1 style={{ fontSize: '28px', fontWeight: 800, margin: '0 0 8px 0', letterSpacing: '-0.3px' }}>
            Centro de Ayuda, Metodología y Preguntas Frecuentes
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.92)', margin: 0, lineHeight: 1.55 }}>
            Guía interactiva personalizada para tu perfil, criterios técnicos de evaluación (Minciencias, Scopus, Compilatio, TRM y tiempos SLA), flujos paso a paso y buzón directo de retroalimentación.
          </p>
        </div>

        {/* Buscador rápido transversal en Ayuda */}
        <div style={{ minWidth: '290px', flex: '0 1 340px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#A7F3D0', marginBottom: '6px', textTransform: 'uppercase' }}>
            Buscar en manual, fórmulas o FAQs
          </div>
          <div style={{ position: 'relative' }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#04391B' }} />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Ej: Compilatio, TRM, QR, Minciencias, SLA..."
              style={{
                width: '100%',
                padding: '10px 14px 10px 36px',
                borderRadius: '12px',
                border: 'none',
                fontSize: '13px',
                fontWeight: 600,
                color: '#0F172A',
                background: 'white',
                boxShadow: '0 4px 14px rgba(0,0,0,0.14)',
              }}
            />
          </div>
        </div>
      </div>

      {/* ─── PESTAÑAS NAVEGABLES DEL CENTRO DE AYUDA ─── */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          background: 'var(--gray-100)',
          padding: '4px',
          borderRadius: '13px',
          gap: '4px',
          marginBottom: '20px',
        }}
      >
        {[
          { id: 'modulos' as const, label: `Guía de Módulos (${visibleModules.length})`, icon: Compass },
          { id: 'metodologia' as const, label: 'Metodología de Medición y Reglas', icon: Scale },
          { id: 'flujos' as const, label: 'Flujos Paso a Paso', icon: GitBranch },
          { id: 'faq' as const, label: `Preguntas Frecuentes y Glosario (${filteredFaqs.length})`, icon: BookOpen },
          {
            id: 'feedback' as const,
            label: isAdmin
              ? `Buzón de Retroalimentación (${feedbackList.filter((f) => f.status === 'pendiente').length} nuevas)`
              : 'Enviar Retroalimentación',
            icon: MessageSquarePlus,
          },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              style={{
                padding: '9px 16px',
                borderRadius: '9px',
                border: 'none',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: active ? 800 : 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                background: active ? 'white' : 'transparent',
                color: active ? '#09843B' : 'var(--gray-600)',
                boxShadow: active ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              <Icon size={15} /> {t.label}
            </button>
          );
        })}
      </div>

      {/* =====================================================================
       * TAB 1: GUÍA INTERACTIVA DE MÓDULOS Y USOS (PERSONALIZADA POR ROL)
       * ===================================================================== */}
      {activeTab === 'modulos' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '16px' }}>
          {visibleModules.map((m) => (
            <div
              key={m.key}
              className="card"
              style={{
                padding: '20px 22px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                borderTop: '4px solid #09843B',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span
                    style={{
                      fontSize: '10.5px',
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      padding: '2px 9px',
                      borderRadius: '999px',
                      background: '#ECFDF5',
                      color: '#065F46',
                    }}
                  >
                    {m.category}
                  </span>
                </div>
                <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A', margin: '0 0 6px 0' }}>{m.title}</h3>
                <p style={{ fontSize: '12.5px', color: '#475569', lineHeight: 1.55, margin: '0 0 12px 0' }}>{m.purpose}</p>

                <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#0F172A', marginBottom: '6px' }}>
                  Usos principales:
                </div>
                <ul style={{ margin: '0 0 14px 0', paddingLeft: '18px', fontSize: '12px', color: '#334155', lineHeight: 1.55 }}>
                  {m.uses.map((u, idx) => (
                    <li key={idx} style={{ marginBottom: '4px' }}>
                      {u}
                    </li>
                  ))}
                </ul>
              </div>

              <div
                style={{
                  paddingTop: '12px',
                  borderTop: '1px solid #F1F5F9',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                }}
              >
                <span style={{ fontSize: '11px', color: '#64748B' }}>Fuente: {m.dataSource}</span>
                <Link
                  href={m.href === '/certificates' && profile?.role === 'investigador' ? '/solicitar-certificado' : m.href}
                  style={{
                    fontSize: '12px',
                    fontWeight: 800,
                    color: '#09843B',
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Ir al módulo →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* =====================================================================
       * TAB 2: METODOLOGÍA DE MEDICIÓN Y REGLAS INSTITUCIONALES
       * ===================================================================== */}
      {activeTab === 'metodologia' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {/* Bloque 1: Modelo Minciencias Existencia y Calidad */}
          <div className="card" style={{ padding: '22px 24px', borderLeft: '4px solid #09843B' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <ShieldCheck size={20} color="#09843B" />
              <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                1. Metodología del Semáforo Preventivo Minciencias (Existencia y Calidad — Metri-K)
              </h2>
            </div>
            <p style={{ fontSize: '13px', color: '#475569', lineHeight: 1.6, margin: '0 0 14px 0' }}>
              PubManager evalúa preventivamente cada libro, capítulo y artículo frente al Modelo Nacional de Medición de Grupos e Investigadores de Minciencias, clasificándolos en tres estados antes del cierre de ventana:
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '12px' }}>
              <div style={{ padding: '14px', borderRadius: '12px', background: '#ECFDF5', border: '1px solid #A7F3D0' }}>
                <div style={{ fontWeight: 800, fontSize: '13px', color: '#065F46', marginBottom: '4px' }}>
                  🟢 LISTO PARA METRI-K
                </div>
                <div style={{ fontSize: '12px', color: '#166534', lineHeight: 1.5 }}>
                  Cumple el 100 % de criterios de <strong>Existencia</strong> (ISBN/ISSN validado, autores vinculados, Depósito Legal / enlace Bonga o DOI) y de <strong>Calidad</strong> (evaluación por mínimo 2 pares externos anónimos, certificado de créditos de proyecto y cuartil SJR homologado).
                </div>
              </div>
              <div style={{ padding: '14px', borderRadius: '12px', background: '#FFFBEB', border: '1px solid #FDE68A' }}>
                <div style={{ fontWeight: 800, fontSize: '13px', color: '#92400E', marginBottom: '4px' }}>
                  🟡 RIESGO SUBSANABLE (CALIDAD)
                </div>
                <div style={{ fontSize: '12px', color: '#B45309', lineHeight: 1.5 }}>
                  El producto existe y es válido, pero le falta cargar o verificar al menos un soporte documental de máxima categoría (ej. acta de pares evaluadores, vínculo Bonga, cruce Cámara del Libro o cuartil SJR).
                </div>
              </div>
              <div style={{ padding: '14px', borderRadius: '12px', background: '#FEF2F2', border: '1px solid #FECACA' }}>
                <div style={{ fontWeight: 800, fontSize: '13px', color: '#991B1B', marginBottom: '4px' }}>
                  🔴 BLOQUEO DE EXISTENCIA
                </div>
                <div style={{ fontSize: '12px', color: '#B91C1C', lineHeight: 1.5 }}>
                  Carece de un requisito mínimo excluyente en convocatoria (obra publicada sin ISBN, revista sin ISSN homologable o producto sin autor institucional enlazado).
                </div>
              </div>
            </div>
          </div>

          {/* Bloque 2: Lineamientos de Integridad, Anti-depredadoras, ENAGO y APC */}
          <div className="card" style={{ padding: '22px 24px', borderLeft: '4px solid #0284C7' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <Sparkles size={20} color="#0284C7" />
              <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                2. Criterios Técnicos para Apoyos de Similitud, Traducción ENAGO y Pagos APC
              </h2>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px', marginTop: '10px' }}>
              <div style={{ padding: '14px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <div style={{ fontWeight: 800, fontSize: '13px', color: '#0F172A', marginBottom: '4px' }}>
                  🔬 Umbral Compilatio Magister+ (≤ 20 %)
                </div>
                <div style={{ fontSize: '12px', color: '#475569', lineHeight: 1.55 }}>
                  Ningún manuscrito avanza a traducción ENAGO ni a pago APC si supera el <strong>20 % de similitud global</strong> (excluyendo referencias y citas textuales) o presenta alertas críticas de texto sintético no declarado.
                </div>
              </div>
              <div style={{ padding: '14px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <div style={{ fontWeight: 800, fontSize: '13px', color: '#0F172A', marginBottom: '4px' }}>
                  🛡️ Test Anti-Depredadoras (18 Criterios)
                </div>
                <div style={{ fontSize: '12px', color: '#475569', lineHeight: 1.55 }}>
                  Verifica cobertura activa en Scopus/WoS, correspondencia ISSN ↔ editor, tiempos reales de arbitraje, membresía COPE/DOAJ y ausencia en listas de cobertura interrumpida (<em>Discontinued Sources</em>).
                </div>
              </div>
              <div style={{ padding: '14px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <div style={{ fontWeight: 800, fontSize: '13px', color: '#0F172A', marginBottom: '4px' }}>
                  🏛️ Filiación Obligatoria AF-ID 60071447
                </div>
                <div style={{ fontSize: '12px', color: '#475569', lineHeight: 1.55 }}>
                  Todo apoyo exige normalizar la filiación institucional exactamente como <strong>Universidad Simón Bolívar</strong> y correo <code>@unisimon.edu.co</code> para asegurar la captura automática en Scopus.
                </div>
              </div>
            </div>
          </div>

          {/* Bloque 3: Metodología Cambiaria y Bibliométrica */}
          <div className="card" style={{ padding: '22px 24px', borderLeft: '4px solid #7C3AED' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
              <BarChart3 size={20} color="#7C3AED" />
              <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                3. Indicadores Bibliométricos y Metodología Cambiaria (TRM Superfinanciera)
              </h2>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Indicador / Métrica</th>
                    <th>Fuente Oficial Conectada</th>
                    <th>Cómo se calcula e interpreta en PubManager</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ fontWeight: 800 }}>Cuartil SJR (Q1–Q4)</td>
                    <td>SCImago Journal & Country Rank (32.193 revistas)</td>
                    <td>Ordena las revistas de cada categoría temática según citas ponderadas de 3 años. Define la homologación de artículos A1 (Q1), A2 (Q2), B (Q3) y C (Q4).</td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 800 }}>CiteScore & Citas Scopus</td>
                    <td>API Elsevier Scopus</td>
                    <td>Promedio de citaciones recibidas en un año por documentos publicados en los 4 años previos; actualiza el retorno de inversión científica por artículo APC.</td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 800 }}>Índice h e Índice h5</td>
                    <td>Google Scholar Institucional</td>
                    <td>Un índice <em>h5 = 24</em> significa que la revista o investigador posee al menos 24 publicaciones de los últimos 5 años con ≥24 citas cada una.</td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 800 }}>Valor Pagado vs. Proyectado (COP)</td>
                    <td>Superfinanciera (Datos Abiertos 32sa-8pi3) + DataWave</td>
                    <td>Los giros cerrados usan el desembolso real en COP de Tesorería; las facturas aprobadas en tránsito se valorizan multiplicando la divisa original (USD/EUR/GBP/CHF) por la TRM Oficial vigente o escenario Holt.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Bloque 4: Tiempos SLA en Días Hábiles (Solo Equipo / Directivos / Admin) */}
          {!isExternalOrFaculty && (
            <div className="card" style={{ padding: '22px 24px', borderLeft: '4px solid #D97706' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                <Clock size={20} color="#D97706" />
                <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                  4. Metodología de Tiempos de Respuesta (SLA en Días Hábiles de Colombia)
                </h2>
              </div>
              <p style={{ fontSize: '13px', color: '#475569', lineHeight: 1.6, margin: '0 0 12px 0' }}>
                El motor SLA mide la oportunidad de atención descontando sábados, domingos y los festivos oficiales de Colombia. Si una solicitud se radica y atiende el mismo día hábil se registra atención inmediata (0 días).
              </p>

              {slaPolicies.length > 0 && (
                <div style={{ overflowX: 'auto', marginBottom: isAdmin ? '16px' : 0 }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Servicio Editorial</th>
                        <th>Tiempo Máximo Objetivo (SLA)</th>
                        <th>Modalidad de Conteo</th>
                        <th>Meta Institucional de Cumplimiento</th>
                      </tr>
                    </thead>
                    <tbody>
                      {slaPolicies.map((p) => (
                        <tr key={p.service_key}>
                          <td style={{ fontWeight: 700 }}>{p.service_label}</td>
                          <td style={{ fontWeight: 800, color: '#09843B' }}>{p.max_days} días</td>
                          <td>{p.day_counting_mode === 'calendar_days' ? 'Días calendario' : 'Días hábiles Colombia'}</td>
                          <td style={{ fontWeight: 700 }}>≥ {p.target_compliance_pct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {isAdmin && (
                <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#FFFBEB', border: '1px solid #FDE68A', fontSize: '12.5px', color: '#78350F', lineHeight: 1.6 }}>
                  <strong>📐 Fórmula de Evaluación Ponderada por Rol (Exclusivo Jefatura):</strong> Cada integrante se compara únicamente frente a la <strong>Media Grupal de su propia cohorte</strong> (ej. <em>Coeditores/Gestores de Facultad</em> entre sí, <em>Apoyo Transversal</em> entre sí), aplicando pesos porcentuales según las funciones reales de su cargo y tope de normalización al 130 % por indicador para evitar sesgos extremos, combinado con su porcentaje real de cumplimiento SLA.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
       * TAB 3: FLUJOS DE TRABAJO PASO A PASO
       * ===================================================================== */}
      {activeTab === 'flujos' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {[
            {
              title: 'Ruta 1 · Ciclo Integral de un Artículo Científico (4 Etapas)',
              accent: '#09843B',
              steps: [
                { n: 'Paso 1', name: 'Revisión de Similitud (Compilatio)', desc: 'El docente radica el manuscrito en Ventanilla → el gestor genera informe Compilatio Magister+ → requiere ≤20 % para desbloquear apoyos económicos.' },
                { n: 'Paso 2', name: 'Evaluación de Revista + Traducción ENAGO', desc: 'Se valida que la revista destino sea IDÓNEA (18 criterios) → Coordinación cotiza en ENAGO → Dirección otorga VoBo → entrega de manuscrito editado con certificado.' },
                { n: 'Paso 3', name: 'Aprobación y Giro de Pago APC', desc: 'Con carta de aceptación y factura → Publicaciones verifica lineamiento → Proyectos valida datos SWIFT/banco → VoBo Dirección → Autorización Vicerrectoría → Giro Tesorería y cruce OC DataWave.' },
                { n: 'Paso 4', name: 'Captura Scopus AF-ID y Reporte Metri-K', desc: 'Una vez publicado, el conector Scopus / Cron nocturno vincula automáticamente DOI, EID, citas y cuartil SJR al expediente y al Panel 360° del docente.' },
              ],
            },
            {
              title: 'Ruta 2 · Solicitud, Firma Digital y Verificación QR 24/7 de Certificados',
              accent: '#0891B2',
              steps: [
                { n: 'Paso 1', name: 'Radicación con Soportes', desc: 'El investigador solicita su certificado seleccionando una de las 8 tipologías Minciencias y adjuntando evidencias.' },
                { n: 'Paso 2', name: 'Proyección Word con QR Inmutable', desc: 'Gestión Editorial valida metadatos, asigna consecutivo único y genera el documento oficial con código QR apuntando a /verificar/[codigo].' },
                { n: 'Paso 3', name: 'Firma en 1 Clic o Carga Masiva Drag & Drop', desc: 'Vicerrectoría / Gestión de Firmas revisa soportes en pantalla dividida y arrastra los PDFs firmados en lote para emparejamiento automático.' },
                { n: 'Paso 4', name: 'Notificación y Validación Externa', desc: 'El docente recibe alerta inmediata para descargar su PDF firmado y cualquier par externo puede escanear el QR sin login.' },
              ],
            },
            {
              title: 'Ruta 3 · Obra Editorial de Investigación (OMP → Cámara del Libro → Bonga → Minciencias)',
              accent: '#4F46E5',
              steps: [
                { n: 'Paso 1', name: 'Postulación y Originalidad', desc: 'Recepción de la obra completa o compilada, verificación Compilatio y revisión de comité editorial.' },
                { n: 'Paso 2', name: 'Evaluación Doble Ciego (≥ 2 Pares Externos)', desc: 'Asignación en banco de pares externos con control automático de endogamia institucional y actas de dictamen.' },
                { n: 'Paso 3', name: 'ISBN, Corrección, Diagramación y ONIX 3.0', desc: 'Registro ante Cámara Colombiana del Libro (ISBN impreso y digital), asignación de DOI Crossref y exportación XML ONIX 3.0.' },
                { n: 'Paso 4', name: 'Depósito en Bonga y Semáforo Verde Metri-K', desc: 'Sincronización con repositorio Bonga (DSpace) y validación 100 % en el Auditor Preventivo Minciencias.' },
              ],
            },
          ].map((flow, idx) => (
            <div key={idx} className="card" style={{ padding: '22px 24px', borderLeft: `4px solid ${flow.accent}` }}>
              <h3 style={{ fontSize: '16.5px', fontWeight: 800, color: '#0F172A', margin: '0 0 14px 0' }}>{flow.title}</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                {flow.steps.map((s) => (
                  <div
                    key={s.n}
                    style={{
                      padding: '14px',
                      borderRadius: '12px',
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                    }}
                  >
                    <div style={{ fontSize: '11px', fontWeight: 900, color: flow.accent, textTransform: 'uppercase', marginBottom: '4px' }}>
                      {s.n}
                    </div>
                    <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A', marginBottom: '5px' }}>
                      {s.name}
                    </div>
                    <div style={{ fontSize: '12px', color: '#475569', lineHeight: 1.55 }}>{s.desc}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* =====================================================================
       * TAB 4: PREGUNTAS FRECUENTES (FAQ EN POSTGRESQL) + GLOSARIO
       * ===================================================================== */}
      {activeTab === 'faq' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div className="card" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {faqCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFaqCategory(cat)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '999px',
                      border: faqCategory === cat ? '1px solid #09843B' : '1px solid #E2E8F0',
                      background: faqCategory === cat ? '#ECFDF5' : '#F8FAFC',
                      color: faqCategory === cat ? '#065F46' : '#475569',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowFaqForm((v) => !v)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '7px 13px',
                    borderRadius: '9px',
                    border: 'none',
                    background: '#09843B',
                    color: 'white',
                    fontSize: '12px',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={14} /> Agregar Pregunta Frecuente
                </button>
              )}
            </div>

            {isAdmin && showFaqForm && (
              <form
                onSubmit={handleCreateFaq}
                style={{
                  padding: '14px',
                  borderRadius: '12px',
                  background: '#F0FDF4',
                  border: '1px solid #BBF7D0',
                  marginBottom: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    value={newFaqCat}
                    onChange={(e) => setNewFaqCat(e.target.value)}
                    placeholder="Categoría (ej. Pagos APC)"
                    style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px', flex: 1 }}
                  />
                  <select
                    value={newFaqAud}
                    onChange={(e) => setNewFaqAud(e.target.value as 'all' | 'staff')}
                    style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px', background: 'white' }}
                  >
                    <option value="all">Visible para Todos (Docentes y Equipo)</option>
                    <option value="staff">Solo Equipo Interno / Directivos</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={newFaqQ}
                  onChange={(e) => setNewFaqQ(e.target.value)}
                  placeholder="Escribe la pregunta frecuente..."
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}
                />
                <textarea
                  rows={3}
                  value={newFaqA}
                  onChange={(e) => setNewFaqA(e.target.value)}
                  placeholder="Escribe la respuesta oficial..."
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button
                    type="submit"
                    style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#09843B', color: 'white', fontWeight: 800, fontSize: '12.5px', cursor: 'pointer' }}
                  >
                    Guardar en PostgreSQL
                  </button>
                </div>
              </form>
            )}

            {loading ? (
              <div style={{ padding: '24px', textAlign: 'center', color: '#64748B' }}>Cargando preguntas frecuentes...</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {filteredFaqs.map((f) => {
                  const isOpen = openFaqId === f.id;
                  return (
                    <div
                      key={f.id}
                      style={{
                        borderRadius: '12px',
                        border: isOpen ? '1.5px solid #09843B' : '1px solid #E2E8F0',
                        background: isOpen ? '#F0FDF4' : 'white',
                        overflow: 'hidden',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqId(isOpen ? null : f.id)}
                        style={{
                          width: '100%',
                          padding: '13px 16px',
                          border: 'none',
                          background: 'transparent',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '12px',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <div>
                          <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#09843B', textTransform: 'uppercase', marginRight: '8px' }}>
                            {f.category}
                          </span>
                          <span style={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>{f.question}</span>
                        </div>
                        {isOpen ? <ChevronUp size={17} color="#09843B" /> : <ChevronDown size={17} color="#64748B" />}
                      </button>
                      {isOpen && (
                        <div style={{ padding: '0 16px 14px 16px', fontSize: '13px', color: '#334155', lineHeight: 1.6 }}>
                          {f.answer}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Glosario Institucional */}
          <div className="card" style={{ padding: '20px 22px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A', margin: '0 0 12px 0' }}>
              📖 Glosario de Siglas y Conceptos Editoriales
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '12px' }}>
              {filteredGlossary.map((g) => (
                <div key={g.term} style={{ padding: '12px 14px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#04391B', marginBottom: '3px' }}>{g.term}</div>
                  <div style={{ fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>{g.def}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
       * TAB 5: BUZÓN DE RETROALIMENTACIÓN Y SUGERENCIAS EN VIVO
       * ===================================================================== */}
      {activeTab === 'feedback' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '18px', alignItems: 'start' }}>
          <form onSubmit={handleSubmitFeedback} className="card" style={{ padding: '22px 24px' }}>
            <h3 style={{ fontSize: '16.5px', fontWeight: 800, color: '#0F172A', margin: '0 0 6px 0' }}>
              💬 Enviar Retroalimentación o Reportar Ajuste
            </h3>
            <p style={{ fontSize: '12.5px', color: '#475569', margin: '0 0 14px 0', lineHeight: 1.5 }}>
              ¿Encontraste un dato por afinar, necesitas un permiso adicional o tienes una idea de mejora? Tu mensaje llega en tiempo real a la Jefatura de Publicaciones.
            </p>

            {fbBanner && (
              <div style={{ padding: '10px 13px', borderRadius: '10px', background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46', fontSize: '12.5px', fontWeight: 700, marginBottom: '12px' }}>
                {fbBanner}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Módulo relacionado
                </label>
                <select
                  value={fbModule}
                  onChange={(e) => setFbModule(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '13px', background: 'white' }}
                >
                  <option value="General">General / Menú y Permisos</option>
                  {visibleModules.map((m) => (
                    <option key={m.key} value={m.title}>
                      {m.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Tipo de comentario
                </label>
                <select
                  value={fbType}
                  onChange={(e) => setFbType(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '13px', background: 'white' }}
                >
                  <option value="sugerencia">💡 Sugerencia de mejora</option>
                  <option value="dato">📊 Ajuste o revisión de un dato / métrica</option>
                  <option value="permiso">🔐 Solicitud sobre vista o permiso de mi rol</option>
                  <option value="incidencia">🛠️ Reportar error técnico</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Detalle
                </label>
                <textarea
                  rows={4}
                  required
                  value={fbMessage}
                  onChange={(e) => setFbMessage(e.target.value)}
                  placeholder="Cuéntanos qué probaste y qué ajuste o mejora propones..."
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>

              <button
                type="submit"
                disabled={submittingFb || fbMessage.trim().length < 5}
                style={{
                  padding: '10px 16px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#09843B',
                  color: 'white',
                  fontSize: '13px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '7px',
                }}
              >
                <Send size={15} /> {submittingFb ? 'Enviando...' : 'Enviar Retroalimentación'}
              </button>
            </div>
          </form>

          {/* Historial de retroalimentaciones (Todas para Admin / Mis envíos para cada usuario) */}
          <div className="card" style={{ padding: '22px 24px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A', margin: '0 0 12px 0' }}>
              {isAdmin
                ? `📥 Retroalimentación Recibida del Equipo (${feedbackList.length})`
                : `📋 Mis Comentarios Enviados (${feedbackList.length})`}
            </h3>

            {feedbackList.length === 0 ? (
              <div style={{ padding: '24px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                Aún no hay comentarios registrados.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '520px', overflowY: 'auto' }}>
                {feedbackList.map((fb) => (
                  <div
                    key={fb.id}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '11px',
                      border: '1px solid #E2E8F0',
                      background: fb.status === 'aplicado' ? '#F0FDF4' : '#F8FAFC',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                      <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#0F172A' }}>
                        {fb.author_name} · <span style={{ color: '#09843B' }}>{fb.module_name}</span>
                      </span>
                      <span
                        style={{
                          fontSize: '10.5px',
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: '999px',
                          background: fb.status === 'aplicado' ? '#DCFCE7' : '#FEF3C7',
                          color: fb.status === 'aplicado' ? '#166534' : '#92400E',
                          textTransform: 'uppercase',
                        }}
                      >
                        {fb.status}
                      </span>
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#334155', lineHeight: 1.5 }}>{fb.message}</div>
                    {fb.admin_response && (
                      <div style={{ marginTop: '6px', padding: '7px 10px', borderRadius: '8px', background: 'white', border: '1px solid #BBF7D0', fontSize: '12px', color: '#065F46' }}>
                        <strong>Respuesta Jefatura:</strong> {fb.admin_response}
                      </div>
                    )}

                    {isAdmin && (
                      <div style={{ marginTop: '8px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          value={adminReplyMap[fb.id] ?? fb.admin_response ?? ''}
                          onChange={(e) => setAdminReplyMap((prev) => ({ ...prev, [fb.id]: e.target.value }))}
                          placeholder="Respuesta breve opcional al colaborador..."
                          style={{ flex: 1, minWidth: '180px', padding: '5px 9px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '11.5px' }}
                        />
                        <button
                          type="button"
                          onClick={() => handleAdminUpdateFeedback(fb.id, 'aplicado')}
                          style={{ padding: '5px 10px', borderRadius: '7px', border: 'none', background: '#09843B', color: 'white', fontSize: '11px', fontWeight: 800, cursor: 'pointer' }}
                        >
                          ✓ Marcar Aplicado
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AyudaPage() {
  return (
    <Suspense fallback={<div className="page-container" style={{ padding: '40px', color: '#64748B' }}>Cargando Centro de Ayuda...</div>}>
      <AyudaInner />
    </Suspense>
  );
}
