export const BOOK_STAGES = [
  { key: 'propuesta', label: 'Recepción de Propuesta', icon: '📥', color: '#E3F2FD' },
  { key: 'revision_tecnica', label: 'Revisión Técnica', icon: '🔍', color: '#E3F2FD' },
  { key: 'evaluacion_pares', label: 'Evaluación de Pares', icon: '👥', color: '#FFF3E0' },
  { key: 'cotizacion', label: 'Cotización con Proveedor', icon: '💰', color: '#FFF3E0' },
  { key: 'orden_compra', label: 'Orden de Compra', icon: '📋', color: '#E8F5E9' },
  { key: 'con_proveedor', label: 'Envío al Proveedor', icon: '📦', color: '#E8F5E9' },
  { key: 'correccion_diagramacion', label: 'Corrección y Diagramación', icon: '✏️', color: '#F3E5F5' },
  { key: 'revision_entrega', label: 'Revisión de Entrega', icon: '✅', color: '#F3E5F5' },
  { key: 'isbn_issn', label: 'Asignación ISBN/ISSN/DOI', icon: '🔢', color: '#FFFDE7' },
  { key: 'publicacion', label: 'Publicación e Impresión', icon: '📚', color: '#C8E6C9' },
] as const;

export const BOOK_TYPES = [
  { key: 'libro_completo', label: 'Libro Completo' },
  { key: 'libro_compilatorio', label: 'Libro Compilatorio' },
  { key: 'memorias', label: 'Memorias' },
  { key: 'cartilla_manual', label: 'Cartilla / Manual / Guía' },
] as const;

export const EDITION_TYPES = [
  { key: 'propio', label: 'Sello Propio' },
  { key: 'coedicion', label: 'Coedición' },
  { key: 'participacion_externa', label: 'Participación Externa' },
] as const;

/**
 * Tipologías de producto que certifica el Departamento de Publicaciones
 * (Modelo de Medición Minciencias 2024 – Convocatoria 957).
 * `tipo` y `subtipo` se guardan en books.tipo_minciencias / books.subtipo_minciencias
 * con los mismos textos ya usados en la base para mantener las estadísticas.
 */
export interface ProductTypology {
  key: string;
  group: 'Nuevo Conocimiento' | 'Divulgación Pública de la Ciencia' | 'Formación';
  label: string;
  tipo: string;
  subtipo: string;
  code: string;
  bookType: 'libro_completo' | 'libro_compilatorio' | 'memorias' | 'cartilla_manual';
  ref: string;
  maxPages?: number;
  requisitos: string;
}

const NC = 'Nuevo Conocimiento';
const DPC = 'Divulgación Pública de la Ciencia';

export const PRODUCT_TYPOLOGIES: ProductTypology[] = [
  // ── Nuevo Conocimiento ──
  {
    key: 'lib_investigacion', group: NC, label: 'Libro resultado de investigación',
    tipo: NC, subtipo: 'Libro resultado de investigación', code: 'LIB', bookType: 'libro_completo',
    ref: 'Num. 2.2.1.3 · Pág. 63-64 · Tabla IV',
    requisitos: 'ISBN, fecha, editorial y lugar · Filiación Unisimón y financiadores · 2 pares ciegos externos · Comité Editorial · Depósito legal · Certificación de la Jefatura.',
  },
  {
    key: 'lib_compilatorio_investigacion', group: NC, label: 'Libro compilatorio con capítulos resultado de investigación',
    tipo: NC, subtipo: 'Libro resultado de investigación', code: 'CAP', bookType: 'libro_compilatorio',
    ref: 'Num. 2.2.1.4 · Pág. 65-66 · Tabla VI',
    requisitos: 'Cada capítulo con autores, páginas y estructura científica autónoma · Libro contenedor con ISBN y evaluación por pares ciegos · Se cuentan los capítulos, no el libro.',
  },
  {
    key: 'lib_traduccion_filologica', group: NC, label: 'Libro de traducción filológica y edición de fuentes',
    tipo: NC, subtipo: 'Libro de traducción filológica y edición de fuentes', code: 'LIB', bookType: 'libro_completo',
    ref: 'Num. 2.2.1.3 · Pág. 63-64',
    requisitos: 'Traducción, edición y anotación crítica de fuentes con marco interpretativo (estudio introductorio, notas, glosarios) · Mismos requisitos del Libro resultado de investigación.',
  },
  // ── Divulgación Pública de la Ciencia ──
  {
    key: 'edicion_revista_libro', group: DPC, label: 'Edición de revista o libro de divulgación',
    tipo: DPC, subtipo: 'Edición de revista o libro', code: 'ERL', bookType: 'libro_compilatorio',
    ref: 'Num. 2.2.3.4.1.7 · Pág. 88 · Tabla XVIII',
    requisitos: 'ISSN/ISBN, fecha, volumen y número · Editor/compilador acreditado en créditos · Solo bajo sello Unisimón · PDF del número completo.',
  },
  {
    key: 'lib_divulgacion', group: DPC, label: 'Libro de divulgación o compilación de divulgación',
    tipo: DPC, subtipo: 'Libro de divulgación y/o compilación', code: 'LIB_DIV', bookType: 'libro_completo',
    ref: 'Num. 2.2.3.4.3.3 · Pág. 93 · Tabla XX',
    requisitos: 'ISBN, fecha, autores, editorial y lugar · Concepto del Comité Editorial · Certificación de la Jefatura · PDF completo en Bonga.',
  },
  {
    key: 'manual_guia_especializada', group: DPC, label: 'Manual o guía especializada',
    tipo: DPC, subtipo: 'Manual y guía especializada', code: 'MAN_GUI', bookType: 'cartilla_manual',
    ref: 'Num. 2.2.3.4.3.4 · Pág. 93-94 · Tabla XX',
    requisitos: 'Derivado de proyecto de investigación (título y código) · ISBN o depósito legal · Certificación del Dpto. de Publicaciones.',
  },
  {
    key: 'cartilla', group: DPC, label: 'Cartilla (publicación no especializada)',
    tipo: DPC, subtipo: 'Cartilla', code: 'PUB_NE', bookType: 'cartilla_manual', maxPages: 25,
    ref: 'Num. 2.2.3.4.2.1 · Pág. 91 · Tabla XIX',
    requisitos: 'Máx. 25 páginas · Título, autores, fecha, institución y lugar · Canal de difusión · PDF en Bonga con URL pública.',
  },
  {
    key: 'manual_no_especializado', group: DPC, label: 'Manual no especializado',
    tipo: DPC, subtipo: 'Manual no especializado', code: 'PUB_NE', bookType: 'cartilla_manual', maxPages: 20,
    ref: 'Num. 2.2.3.4.2.1 · Pág. 91 · Tabla XIX',
    requisitos: 'Máx. 20 páginas · Título, autores, fecha, institución y lugar · Canal de difusión · PDF en Bonga con URL pública.',
  },
  {
    key: 'boletin', group: DPC, label: 'Boletín (digital o impreso)',
    tipo: DPC, subtipo: 'Boletín', code: 'PUB_NE', bookType: 'cartilla_manual', maxPages: 8,
    ref: 'Num. 2.2.3.4.2.1 · Pág. 91 · Tabla XIX',
    requisitos: 'Máx. 8 páginas · Distribución regular · Título, autores, fecha, institución y lugar · PDF en Bonga con URL pública.',
  },
  {
    key: 'boletin_investigacion', group: DPC, label: 'Boletín divulgativo de resultado de investigación',
    tipo: DPC, subtipo: 'Boletín divulgativo de resultado de investigación', code: 'BOL', bookType: 'cartilla_manual',
    ref: 'Pág. 93-95 · Tabla XX',
    requisitos: 'Constancia de distribución regular institucional (semestral, trimestral o mensual) · PDF completo en Bonga con URL pública.',
  },
  // ── Formación ──
  {
    key: 'lib_formacion', group: 'Formación', label: 'Libro de formación',
    tipo: DPC, subtipo: 'Libro de formación', code: 'LIB_FOR', bookType: 'libro_completo',
    ref: 'Num. 2.2.3.4.3.1 · Pág. 93 · Tabla VIII',
    requisitos: 'ISBN · Arbitraje pedagógico · Adopción demostrable en syllabus · Categorías LIB_FOR1 a LIB_FOR4 según citas.',
  },
];

/** Encuentra la tipología que corresponde a un libro ya registrado. */
export function findTypology(tipo?: string | null, subtipo?: string | null, bookType?: string | null) {
  if (!subtipo) return undefined;
  const same = PRODUCT_TYPOLOGIES.filter(t => t.subtipo === subtipo && (!tipo || t.tipo === tipo || t.group === tipo));
  const pool = same.length ? same : PRODUCT_TYPOLOGIES.filter(t => t.subtipo === subtipo);
  return pool.find(t => t.bookType === bookType) || pool[0];
}

export const BOOK_STATUSES = [
  { key: 'en_proceso', label: 'En Proceso', color: '#1565C0' },
  { key: 'publicado', label: 'Publicado', color: '#2E7D32' },
  { key: 'cancelado', label: 'Cancelado', color: '#D32F2F' },
  { key: 'pausado', label: 'Pausado', color: '#FF8F00' },
  { key: 'isbn_fantasma', label: 'ISBN Fantasma', color: '#9E9E9E' },
] as const;

export const INDEXERS = [
  { key: 'scopus', label: 'Scopus', color: '#E65100' },
  { key: 'publindex', label: 'Publindex', color: '#1565C0' },
  { key: 'wos', label: 'Web of Science', color: '#6A1B9A' },
  { key: 'latindex', label: 'Latindex', color: '#00838F' },
  { key: 'scielo', label: 'SciELO', color: '#D32F2F' },
  { key: 'doaj', label: 'DOAJ', color: '#2E7D32' },
  { key: 'redalyc', label: 'Redalyc', color: '#F57F17' },
] as const;

export const SCOPUS_QUARTILES = ['Q1', 'Q2', 'Q3', 'Q4'] as const;
export const PUBLINDEX_CATEGORIES = ['A1', 'A2', 'B', 'C'] as const;

export const EXPENSE_CATEGORIES = [
  { key: 'proveedor', label: 'Pago a Proveedores' },
  { key: 'materiales', label: 'Materiales e Insumos' },
  { key: 'eventos_talleres', label: 'Eventos / Talleres' },
  { key: 'viaticos', label: 'Viáticos' },
  { key: 'suscripciones', label: 'Suscripciones' },
  { key: 'otro', label: 'Otro' },
] as const;

export const SERVICE_TYPES = [
  { key: 'diagramacion', label: 'Diagramación' },
  { key: 'asesoria_editorial', label: 'Asesoría Editorial' },
  { key: 'formacion', label: 'Formación' },
  { key: 'otro', label: 'Otro' },
] as const;

export const CERTIFICATE_TYPES = [
  { key: 'par_evaluador', label: 'Par Evaluador' },
  { key: 'autor', label: 'Autor' },
  { key: 'escuela_editores', label: 'Escuela de Editores' },
  { key: 'comite_editorial', label: 'Comité Editorial' },
  { key: 'generico', label: 'Genérico' },
] as const;

export const NAV_MODULES = [
  { key: 'dashboard', label: 'Dashboard', icon: 'LayoutDashboard', href: '/' },
  { key: 'journals', label: 'Revistas', icon: 'BookOpen', href: '/journals' },
  { key: 'books', label: 'Libros', icon: 'Library', href: '/books' },
  { key: 'editors-school', label: 'Escuela de Editores', icon: 'GraduationCap', href: '/editors-school' },
  { key: 'finances', label: 'Finanzas', icon: 'DollarSign', href: '/finances' },
  { key: 'certificates', label: 'Certificados', icon: 'Award', href: '/certificates' },
  { key: 'policies', label: 'Políticas', icon: 'FileText', href: '/policies' },
  { key: 'reports', label: 'Informes', icon: 'BarChart3', href: '/reports' },
  { key: 'settings', label: 'Configuración', icon: 'Settings', href: '/settings' },
] as const;
