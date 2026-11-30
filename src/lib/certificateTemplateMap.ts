/**
 * Certificate template mapping, official Minciencias 2024 product catalog,
 * Interno vs. Externo requirements checklists, and institutional constants.
 */

import { OFFICIAL_UNISIMON_FACULTIES, TRANSVERSAL_INSTITUTIONAL_UNITS } from './unisimonFaculties';

export type CertificateCategory =
  | 'aval'
  | 'creditos'
  | 'evaluacion'
  | 'erl'
  | 'no_especializada'
  | 'formacion'
  | 'manual_guia'
  | 'boletin'
  | 'certificado_editorial'
  | 'declaracion';

export type OriginType = 'interno' | 'externo';

export type MincienciasProductCode =
  | 'LIB'
  | 'CAP_LIB'
  | 'ERL'
  | 'NO_ESP'
  | 'LIB_DIV'
  | 'LIB_FOR'
  | 'MAN_GUI'
  | 'BOL';

export type PublicationType = 'libro' | 'capitulo' | 'varios_capitulos';
export type EditorialType = 'sello_propio' | 'editorial_extranjera' | 'divulgacion';
export type CreditSource = 'usb' | 'proyecto' | 'editorial_extranjera';
export type SignerAuthority = 'vicerrector' | 'jefe';

export interface TemplateField {
  key: string;
  label: string;
  type: 'text' | 'date' | 'textarea' | 'select';
  required: boolean;
  placeholder?: string;
  options?: { value: string; label: string }[];
}

export interface TemplateConfig {
  id: string;
  category: CertificateCategory;
  label: string;
  description: string;
  templateFile: string;
  signer?: SignerAuthority;
  originType?: OriginType;
  productCode?: MincienciasProductCode;
  fields: TemplateField[];
}

export interface ChecklistItemDef {
  id: string;
  label: string;
  required: boolean;
  hint?: string;
}

export interface MincienciasProductDef {
  number: number;
  code: MincienciasProductCode;
  title: string;
  shortTitle: string;
  block: 'Nuevo Conocimiento' | 'Divulgación Pública' | 'Formación del Recurso Humano';
  certificatesCount: 1 | 2;
  signer: SignerAuthority;
  signerLabel: string;
  icon: string;
  definition: string;
  internalChecklist: ChecklistItemDef[];
  externalChecklist: ChecklistItemDef[];
}

export const UNISIMON_CAMPUSES = ['Barranquilla', 'Cúcuta'] as const;

export const UNISIMON_FACULTIES = [
  ...OFFICIAL_UNISIMON_FACULTIES,
  ...TRANSVERSAL_INSTITUTIONAL_UNITS,
] as const;

export const UNISIMON_RESEARCH_GROUPS = [
  'Altos estudios de frontera',
  'Bio-organizaciones',
  'Ciencias exactas, física y naturales aplicadas - GICEFYNA',
  'Cuidado de enfermería',
  'Derechos humanos, tendencias jurídicas y socio-jurídicas contemporáneas',
  'Desarrollo humano, educación y procesos sociales',
  'Educación, ciencias sociales y humanas',
  'Enfermedades infecciosas y tropicales',
  'Estudios de género, familia y sociedad (GEGFAS)',
  'Estudios interdisciplinario sobre Caribe',
  'Gestión organizacional',
  'GI3A - Grupo de investigación e innovación en ingenierías aplicadas',
  'Grupo de Investigación en Genética (G=I=G)',
  'Grupo de Investigación en Gestión de la Innovación y la Tecnología',
  'Grupo de investigación en modelamiento científico e innovación empresarial - GIMCINE',
  'Grupo estratégico para el mejoramiento aplicado',
  'Historia, sociedad y cultura afrocaribe',
  'Holosapiens',
  'Muévete caribe',
  'Nefrología',
  'Neurociencias del caribe',
  'Pensamiento contable y gestión internacional',
  'Sinapsis educativa y social',
] as const;

export function monthOptions() {
  return [
    { value: 'enero', label: 'Enero' },
    { value: 'febrero', label: 'Febrero' },
    { value: 'marzo', label: 'Marzo' },
    { value: 'abril', label: 'Abril' },
    { value: 'mayo', label: 'Mayo' },
    { value: 'junio', label: 'Junio' },
    { value: 'julio', label: 'Julio' },
    { value: 'agosto', label: 'Agosto' },
    { value: 'septiembre', label: 'Septiembre' },
    { value: 'octubre', label: 'Octubre' },
    { value: 'noviembre', label: 'Noviembre' },
    { value: 'diciembre', label: 'Diciembre' },
  ];
}

// ========================================
// Catalog of the 8 Official Minciencias 2024 Products
// ========================================
export const OFFICIAL_MINCIENCIAS_PRODUCTS: MincienciasProductDef[] = [
  {
    number: 1,
    code: 'LIB',
    title: 'Libro Resultado de Investigación',
    shortTitle: 'Libro de Investigación (LIB)',
    block: 'Nuevo Conocimiento',
    certificatesCount: 2,
    signer: 'vicerrector',
    signerLabel: 'Vicerrector de Investigación, Extensión e Innovación (revisa Lizyany Coronado)',
    icon: '📗',
    definition: 'Publicación original e inédita, resultado de un proceso de investigación concluido, evaluada previamente por dos o más pares académicos externos bajo modalidad doble ciego.',
    internalChecklist: [
      { id: 'int_catalogo', label: 'Obra publicada bajo Ediciones Universidad Simón Bolívar (testigo directo del arbitraje por 2 pares ciegos externos y Comité Editorial)', required: true },
      { id: 'int_isbn', label: 'Registro ISBN oficial y cumplimiento de depósito legal verificados', required: true },
      { id: 'int_financiacion', label: 'Datos de financiación / proyecto / acta de inicio verificados para el 2.º Certificado de Créditos', required: true },
    ],
    externalChecklist: [
      { id: 'ext_cert_editorial', label: 'Certificado oficial expedido por la Editorial Externa (dando fe de evaluación por mínimo 2 pares ciegos externos y proceso editorial)', required: true, hint: 'Obligatorio en publicaciones externas' },
      { id: 'ext_isbn_creditos', label: 'Página legal con ISBN, año/ciudad y mención explícita de filiación a la Universidad Simón Bolívar', required: true },
      { id: 'ext_ejemplar_pdf', label: 'Ejemplar completo en PDF o enlace verificable en repositorio', required: true },
      { id: 'ext_financiacion', label: 'Soporte de proyecto financiado o patrocinio editorial para el 2.º Certificado de Créditos', required: true },
    ],
  },
  {
    number: 2,
    code: 'CAP_LIB',
    title: 'Capítulo en Libro Resultado de Investigación',
    shortTitle: 'Capítulo de Investigación (CAP_LIB)',
    block: 'Nuevo Conocimiento',
    certificatesCount: 2,
    signer: 'vicerrector',
    signerLabel: 'Vicerrector de Investigación, Extensión e Innovación (revisa Lizyany Coronado)',
    icon: '📘',
    definition: 'Publicación original e inédita resultado de investigación que forma parte de un libro compilatorio evaluado por dos o más pares externos y posee unidad temática autónoma.',
    internalChecklist: [
      { id: 'int_libro_comp', label: 'Libro contenedor publicado por Ediciones Universidad Simón Bolívar (testigo directo de evaluación por 2 pares externos)', required: true },
      { id: 'int_pags_isbn', label: 'ISBN del libro contenedor, páginas inicial-final y autoría Unisimón verificados', required: true },
      { id: 'int_financiacion', label: 'Datos de financiación / proyecto / acta de inicio verificados para el 2.º Certificado de Créditos', required: true },
    ],
    externalChecklist: [
      { id: 'ext_cert_editorial', label: 'Certificado oficial expedido por la Editorial Externa (acreditando evaluación por mínimo 2 pares ciegos externos del libro/capítulo)', required: true, hint: 'Obligatorio en publicaciones externas' },
      { id: 'ext_creditos_pags', label: 'Portada, página legal con ISBN, tabla de contenido con páginas inicial-final y filiación Unisimón', required: true },
      { id: 'ext_pdf_capitulo', label: 'PDF completo del capítulo o enlace oficial en repositorio', required: true },
      { id: 'ext_financiacion', label: 'Soporte de financiación o patrocinio editorial para el 2.º Certificado de Créditos', required: true },
    ],
  },
  {
    number: 3,
    code: 'ERL',
    title: 'Ediciones de Revistas Científicas o Libros de Investigación (ERL)',
    shortTitle: 'Edición Revista / Libro (ERL)',
    block: 'Divulgación Pública',
    certificatesCount: 1,
    signer: 'jefe',
    signerLabel: 'Jefe del Departamento de Publicaciones',
    icon: '📰',
    definition: 'Labor editorial académica acreditada como Editor(a) General, Editor(a) Invitado(a) o Compilador(a) de revista científica o libro resultado de investigación.',
    internalChecklist: [
      { id: 'int_rol_ojs', label: 'Rol acreditado (Editor General / Invitado / Compilador) verificado en plataforma OJS o catálogo editorial Unisimón', required: true },
      { id: 'int_issn_url', label: 'ISSN/ISBN, volumen/número y URL oficial verificados', required: true },
    ],
    externalChecklist: [
      { id: 'ext_cert_editorial', label: 'Certificado o constancia oficial expedida por la Revista / Editorial Externa acreditando el rol editorial desempeñado', required: true, hint: 'Obligatorio en publicaciones externas' },
      { id: 'ext_portada_creditos', label: 'Portada, página de créditos editoriales e índice con ISSN/ISBN verificados', required: true },
    ],
  },
  {
    number: 4,
    code: 'NO_ESP',
    title: 'Publicaciones Editoriales No Especializadas (Cartillas, Manuales y Boletines)',
    shortTitle: 'No Especializada (Cartilla/Manual/Boletín)',
    block: 'Divulgación Pública',
    certificatesCount: 1,
    signer: 'jefe',
    signerLabel: 'Jefe del Departamento de Publicaciones',
    icon: '📑',
    definition: 'Productos de apropiación social y comunicación pública de la ciencia para público no especializado: Cartilla (máx. 25 pág.), Manual no especializado (máx. 20 pág.) o Boletín (máx. 8 pág.).',
    internalChecklist: [
      { id: 'int_tope_paginas', label: 'Extensión verificada dentro del tope estricto Minciencias (Cartilla ≤25p, Manual ≤20p, Boletín ≤8p)', required: true },
      { id: 'int_circulacion_bonga', label: 'Proyecto de origen, ruta de circulación social y depósito en Bonga verificados', required: true },
    ],
    externalChecklist: [
      { id: 'ext_cert_editorial', label: 'Certificado o constancia de alianza y circulación expedida por la Editorial / Entidad Externa editora', required: true, hint: 'Obligatorio en publicaciones externas' },
      { id: 'ext_tope_paginas', label: 'Ejemplar PDF cumpliendo el límite máximo de páginas Minciencias (25 / 20 / 8 pág.) y filiación Unisimón', required: true },
    ],
  },
  {
    number: 5,
    code: 'LIB_DIV',
    title: 'Libros o Capítulos de Divulgación de Investigación y/o Compilación',
    shortTitle: 'Libro / Capítulo de Divulgación (LIB_DIV)',
    block: 'Divulgación Pública',
    certificatesCount: 1,
    signer: 'vicerrector',
    signerLabel: 'Vicerrector de Investigación, Extensión e Innovación (revisa Lizyany Coronado)',
    icon: '📙',
    definition: 'Obra o capítulo con ISBN orientado a difundir avances científicos a público amplio en lenguaje accesible, avalado por Comité Editorial.',
    internalChecklist: [
      { id: 'int_comite_isbn', label: 'Concepto favorable de Comité Editorial Unisimón, ISBN y depósito en Bonga verificados', required: true },
    ],
    externalChecklist: [
      { id: 'ext_cert_editorial', label: 'Certificado oficial de la Editorial Externa acreditando evaluación editorial / Comité Editorial', required: true, hint: 'Obligatorio en publicaciones externas' },
      { id: 'ext_isbn_bonga', label: 'ISBN oficial, ejemplar PDF completo y filiación explícita Unisimón verificados', required: true },
    ],
  },
  {
    number: 6,
    code: 'LIB_FOR',
    title: 'Libros de Formación (LIB_FOR)',
    shortTitle: 'Libro de Formación (LIB_FOR)',
    block: 'Formación del Recurso Humano',
    certificatesCount: 1,
    signer: 'vicerrector',
    signerLabel: 'Vicerrector de Investigación, Extensión e Innovación (revisa Lizyany Coronado)',
    icon: '🎓',
    definition: 'Obra con ISBN y arbitraje pedagógico orientada a procesos de enseñanza-aprendizaje e incorporada formalmente en syllabus o programas académicos.',
    internalChecklist: [
      { id: 'int_arbitraje_ped', label: 'Arbitraje pedagógico en Ediciones Unisimón e ISBN verificados', required: true },
      { id: 'int_syllabus', label: 'Soporte de adopción curricular (syllabus / programa analítico de curso) verificado', required: true },
    ],
    externalChecklist: [
      { id: 'ext_cert_editorial', label: 'Certificado oficial de la Editorial Externa acreditando proceso editorial y arbitraje pedagógico', required: true, hint: 'Obligatorio en publicaciones externas' },
      { id: 'ext_syllabus_isbn', label: 'ISBN oficial y constancia de adopción curricular en asignatura/programa de Unisimón verificados', required: true },
    ],
  },
  {
    number: 7,
    code: 'MAN_GUI',
    title: 'Manuales y Guías Especializadas (MAN_GUI)',
    shortTitle: 'Manuales y Guías Especializadas (MAN_GUI)',
    block: 'Divulgación Pública',
    certificatesCount: 1,
    signer: 'vicerrector',
    signerLabel: 'Vicerrector de Investigación, Extensión e Innovación (revisa Lizyany Coronado)',
    icon: '🛠️',
    definition: 'Documento técnico-metodológico con protocolos o procedimientos especializados derivados directamente de un proyecto de investigación formal.',
    internalChecklist: [
      { id: 'int_proy_deposito', label: 'Vínculo con proyecto de investigación (nombre y código), ISBN/depósito legal y URL Bonga verificados', required: true },
    ],
    externalChecklist: [
      { id: 'ext_cert_editorial', label: 'Certificado oficial de la Editorial / Entidad Externa editora del manual o guía especializada', required: true, hint: 'Obligatorio en publicaciones externas' },
      { id: 'ext_proy_deposito', label: 'Vínculo explícito con proyecto de investigación Unisimón, ISBN/depósito legal y PDF verificados', required: true },
    ],
  },
  {
    number: 8,
    code: 'BOL',
    title: 'Boletines Divulgativos de Resultado de Investigación (BOL)',
    shortTitle: 'Boletín Divulgativo (BOL)',
    block: 'Divulgación Pública',
    certificatesCount: 1,
    signer: 'jefe',
    signerLabel: 'Jefe del Departamento de Publicaciones',
    icon: '📢',
    definition: 'Publicación seriada de periodicidad regular (mensual, trimestral o semestral) que difunde avances y resultados de investigación.',
    internalChecklist: [
      { id: 'int_serie_bonga', label: 'Registro ISSN/seriado institucional, periodicidad regular y PDF alojado en Bonga verificados', required: true },
    ],
    externalChecklist: [
      { id: 'ext_cert_editorial', label: 'Constancia oficial expedida por la Entidad / Editorial Externa responsable de la publicación seriada', required: true, hint: 'Obligatorio en publicaciones externas' },
      { id: 'ext_serie_url', label: 'ISSN/código seriado, periodicidad, ejemplar PDF y filiación Unisimón verificados', required: true },
    ],
  },
];

export function getMincienciasProduct(code: MincienciasProductCode): MincienciasProductDef | undefined {
  return OFFICIAL_MINCIENCIAS_PRODUCTS.find(p => p.code === code);
}

/**
 * Resolves the exact template IDs to generate for any combination of:
 * - originType ('interno' | 'externo')
 * - productCode ('LIB' | 'CAP_LIB' | 'ERL' | 'NO_ESP' | 'LIB_DIV' | 'LIB_FOR' | 'MAN_GUI' | 'BOL')
 * - subtype ('libro' | 'capitulo' | 'varios_capitulos')
 * - creditSource ('usb' | 'proyecto' | 'editorial_extranjera')
 * - includePeerReviewCert (optional 3rd certificate in Interno research products)
 */
export function resolveProductBundleTemplates(params: {
  originType: OriginType;
  productCode: MincienciasProductCode;
  subtype?: PublicationType;
  creditSource?: CreditSource;
  includePeerReviewCert?: boolean;
}): { templateId: string; roleLabel: string }[] {
  const {
    originType,
    productCode,
    subtype = 'libro',
    creditSource = originType === 'interno' ? 'usb' : 'editorial_extranjera',
    includePeerReviewCert = false,
  } = params;

  const isExt = originType === 'externo';

  switch (productCode) {
    case 'LIB': {
      const avalId = isExt ? 'aval-libro-extranjera' : 'aval-libro';
      const credId =
        creditSource === 'proyecto'
          ? 'creditos-libro-proyecto'
          : isExt && creditSource === 'editorial_extranjera'
            ? 'creditos-libro-extranjera'
            : 'creditos-libro-usb';
      const bundle: { templateId: string; roleLabel: string }[] = [
        { templateId: avalId, roleLabel: 'Certificado 1 — Aval de Tipología (Libro de Investigación)' },
        { templateId: credId, roleLabel: 'Certificado 2 — Créditos y Financiación' },
      ];
      if (!isExt && includePeerReviewCert) {
        bundle.push({ templateId: 'evaluacion-pares-libro', roleLabel: 'Certificado Adicional — Evaluación por Pares' });
      }
      return bundle;
    }

    case 'CAP_LIB': {
      const isMulti = subtype === 'varios_capitulos';
      const avalId = isMulti
        ? (isExt ? 'aval-varios-capitulos-extranjera' : 'aval-varios-capitulos')
        : (isExt ? 'aval-capitulo-extranjera' : 'aval-capitulo');

      const credId =
        isMulti && creditSource === 'usb' && !isExt
          ? 'creditos-varios-capitulos-usb'
          : creditSource === 'proyecto'
            ? 'creditos-capitulo-proyecto'
            : isExt && creditSource === 'editorial_extranjera'
              ? 'creditos-capitulo-extranjera'
              : 'creditos-capitulo-usb';

      const bundle: { templateId: string; roleLabel: string }[] = [
        { templateId: avalId, roleLabel: 'Certificado 1 — Aval de Tipología (Capítulo de Investigación)' },
        { templateId: credId, roleLabel: 'Certificado 2 — Créditos y Financiación' },
      ];
      if (!isExt && includePeerReviewCert) {
        bundle.push({
          templateId: isMulti ? 'evaluacion-pares-varios-capitulos' : 'evaluacion-pares-capitulo',
          roleLabel: 'Certificado Adicional — Evaluación por Pares',
        });
      }
      return bundle;
    }

    case 'ERL':
      return [{
        templateId: isExt ? 'erl-revista-libro-externa' : 'erl-revista-libro',
        roleLabel: 'Certificado Único — Edición de Revistas o Libros (ERL)',
      }];

    case 'NO_ESP':
      return [{
        templateId: isExt ? 'pub-no-especializada-externa' : 'pub-no-especializada',
        roleLabel: 'Certificado Único — Publicación No Especializada',
      }];

    case 'LIB_DIV': {
      if (subtype === 'capitulo') {
        return [{
          templateId: 'aval-capitulo-divulgacion',
          roleLabel: 'Certificado Único — Capítulo de Divulgación',
        }];
      }
      if (subtype === 'varios_capitulos') {
        return [{
          templateId: 'aval-varios-capitulos-divulgacion',
          roleLabel: 'Certificado Único — Varios Capítulos de Divulgación',
        }];
      }
      return [{
        templateId: isExt ? 'aval-libro-divulgacion-externa' : 'aval-libro-divulgacion',
        roleLabel: 'Certificado Único — Libro de Divulgación',
      }];
    }

    case 'LIB_FOR':
      return [{
        templateId: isExt ? 'libro-formacion-externa' : 'libro-formacion',
        roleLabel: 'Certificado Único — Libro de Formación (LIB_FOR)',
      }];

    case 'MAN_GUI':
      return [{
        templateId: isExt ? 'manual-guia-especializada-externa' : 'manual-guia-especializada',
        roleLabel: 'Certificado Único — Manuales y Guías Especializadas (MAN_GUI)',
      }];

    case 'BOL':
      return [{
        templateId: isExt ? 'boletin-divulgativo-externa' : 'boletin-divulgativo',
        roleLabel: 'Certificado Único — Boletín Divulgativo (BOL)',
      }];
  }
}

// ========================================
// Common fields shared across templates
// ========================================
const commonBookFields: TemplateField[] = [
  { key: 'libro_titulo', label: 'Título del libro', type: 'text', required: true, placeholder: 'Ingrese el título completo del libro' },
  { key: 'autores', label: 'Autor(es)/Autora(s)', type: 'textarea', required: true, placeholder: 'Nombres completos separados por comas' },
  { key: 'isbn_impreso', label: 'ISBN (impreso)', type: 'text', required: false, placeholder: '978-...' },
  { key: 'isbn_digital', label: 'ISBN (digital)', type: 'text', required: false, placeholder: '978-...' },
  { key: 'url_bonga', label: 'Enlace en Repositorio Bonga (si está disponible)', type: 'text', required: false, placeholder: 'https://hdl.handle.net/20.500.12442/...' },
];

const publicationDateFields: TemplateField[] = [
  { key: 'mes_publicacion', label: 'Mes de publicación', type: 'select', required: true, options: monthOptions() },
  { key: 'anio_publicacion', label: 'Año de publicación', type: 'text', required: true, placeholder: '2025' },
];

const expeditionDateFields: TemplateField[] = [
  { key: 'dia_expedicion', label: 'Día de expedición', type: 'text', required: true, placeholder: 'Ej: 19' },
  { key: 'mes_expedicion', label: 'Mes de expedición', type: 'select', required: true, options: monthOptions() },
  { key: 'anio_expedicion', label: 'Año de expedición', type: 'text', required: false, placeholder: '2026' },
];

const chapterField: TemplateField = {
  key: 'capitulo_titulo', label: 'Título del capítulo', type: 'text', required: true, placeholder: 'Ingrese el título del capítulo',
};

const editorialFields: TemplateField[] = [
  { key: 'editorial', label: 'Nombre de la editorial', type: 'text', required: true, placeholder: 'Nombre de la editorial' },
  { key: 'ciudad', label: 'Ciudad de publicación', type: 'text', required: false, placeholder: 'Barranquilla, Colombia' },
];

// ========================================
// Template configurations (All Interno & Externo templates)
// ========================================
export const TEMPLATE_CONFIGS: TemplateConfig[] = [
  // PRODUCTO 1: LIBRO RESULTADO DE INVESTIGACIÓN
  {
    id: 'aval-libro',
    category: 'aval',
    productCode: 'LIB',
    originType: 'interno',
    signer: 'vicerrector',
    label: '1. Aval Tipología — Libro de Investigación (Interno Unisimón)',
    description: 'Certificado 1: Valida que la obra cumple los criterios como Libro resultado de Investigación (Sello Unisimón)',
    templateFile: 'Aval-Libro.docx',
    fields: [...commonBookFields, ...publicationDateFields, ...expeditionDateFields],
  },
  {
    id: 'aval-libro-extranjera',
    category: 'aval',
    productCode: 'LIB',
    originType: 'externo',
    signer: 'vicerrector',
    label: '1. Aval Tipología — Libro de Investigación (Editorial Externa)',
    description: 'Certificado 1: Validación de libro resultado de investigación publicado en editorial externa',
    templateFile: 'Aval-Libro-Editorial extranjera.docx',
    fields: [...commonBookFields, ...editorialFields, ...publicationDateFields, ...expeditionDateFields,
      { key: 'medio_divulgacion', label: 'Medio de divulgación / URL', type: 'text', required: false, placeholder: 'Enlace o repositorio' },
    ],
  },
  {
    id: 'creditos-libro-usb',
    category: 'creditos',
    productCode: 'LIB',
    originType: 'interno',
    signer: 'vicerrector',
    label: '1. Créditos y Financiación — Libro (Financiado por Unisimón)',
    description: 'Certificado 2: Certifica financiación institucional por la Universidad Simón Bolívar',
    templateFile: 'Créditos-Libro-Universidad Simón Bolívar.docx',
    fields: [
      ...commonBookFields,
      { key: 'proyecto_nombre', label: 'Nombre del proyecto (opcional)', type: 'text', required: false, placeholder: 'Nombre del proyecto' },
      { key: 'acta_inicio', label: 'Acta de inicio / Código (opcional)', type: 'text', required: false, placeholder: 'Código o acta' },
      { key: 'anio_financiacion', label: 'Año de financiación', type: 'text', required: true, placeholder: '2025' },
      ...expeditionDateFields,
    ],
  },
  {
    id: 'creditos-libro-proyecto',
    category: 'creditos',
    productCode: 'LIB',
    originType: 'interno',
    signer: 'vicerrector',
    label: '1. Créditos y Financiación — Libro (Proyecto / Entidad)',
    description: 'Certificado 2: Menciona proyecto de investigación, código y entidad financiadora',
    templateFile: 'Créditos-Libro-Proyecto.docx',
    fields: [
      ...commonBookFields,
      { key: 'proyecto_nombre', label: 'Nombre del proyecto', type: 'text', required: true, placeholder: 'Nombre del proyecto de investigación' },
      { key: 'proyecto_codigo', label: 'Código del proyecto / Acta', type: 'text', required: false, placeholder: 'Código oficial' },
      { key: 'entidad_financiadora', label: 'Entidad financiadora', type: 'text', required: true, placeholder: 'Universidad Simón Bolívar / Minciencias' },
      { key: 'anio_financiacion', label: 'Año de financiación', type: 'text', required: true, placeholder: '2025' },
      ...expeditionDateFields,
    ],
  },
  {
    id: 'creditos-libro-extranjera',
    category: 'creditos',
    productCode: 'LIB',
    originType: 'externo',
    signer: 'vicerrector',
    label: '1. Créditos y Financiación — Libro (Editorial Externa)',
    description: 'Certificado 2: Créditos y financiación/patrocinio de libro publicado por editorial externa',
    templateFile: 'Créditos-Libro_editorial_extranjera.docx',
    fields: [
      ...commonBookFields,
      { key: 'editorial', label: 'Editorial externa', type: 'text', required: true, placeholder: 'Nombre de la editorial externa' },
      { key: 'proyecto_nombre', label: 'Nombre del proyecto (si aplica)', type: 'text', required: false, placeholder: 'Proyecto origen' },
      { key: 'proyecto_codigo', label: 'Código del proyecto (si aplica)', type: 'text', required: false, placeholder: 'Código' },
      { key: 'entidad_financiadora', label: 'Entidad financiadora o patrocinadora', type: 'text', required: true, placeholder: 'Entidad o editorial patrocinadora' },
      { key: 'anio_financiacion', label: 'Año de financiación', type: 'text', required: true, placeholder: '2025' },
      ...expeditionDateFields,
    ],
  },
  {
    id: 'evaluacion-pares-libro',
    category: 'evaluacion',
    productCode: 'LIB',
    originType: 'interno',
    signer: 'jefe',
    label: '1. Evaluación por Pares — Libro Completo (Interno)',
    description: 'Constancia de evaluación por dos (2) pares ciegos externos en Ediciones Unisimón',
    templateFile: 'Evaluación por pares-libro.docx',
    fields: [...commonBookFields, ...publicationDateFields, ...expeditionDateFields],
  },

  // PRODUCTO 2: CAPÍTULO EN LIBRO DE INVESTIGACIÓN
  {
    id: 'aval-capitulo',
    category: 'aval',
    productCode: 'CAP_LIB',
    originType: 'interno',
    signer: 'vicerrector',
    label: '2. Aval Tipología — Capítulo Individual (Interno Unisimón)',
    description: 'Certificado 1: Valida capítulo en libro de investigación (Sello Unisimón)',
    templateFile: 'Aval-Capítulo.docx',
    fields: [chapterField, ...commonBookFields, ...publicationDateFields, ...expeditionDateFields],
  },
  {
    id: 'aval-capitulo-extranjera',
    category: 'aval',
    productCode: 'CAP_LIB',
    originType: 'externo',
    signer: 'vicerrector',
    label: '2. Aval Tipología — Capítulo Individual (Editorial Externa)',
    description: 'Certificado 1: Valida capítulo en libro resultado de investigación publicado en editorial externa',
    templateFile: 'Aval-Capítulo-Editorial extranjera.docx',
    fields: [chapterField, ...commonBookFields, ...editorialFields, ...publicationDateFields, ...expeditionDateFields,
      { key: 'paginas', label: 'Pág. inicial – Pág. final', type: 'text', required: false, placeholder: 'Ej: 15-30' },
      { key: 'medio_divulgacion', label: 'Medio de divulgación / URL', type: 'text', required: false, placeholder: 'Enlace o repositorio' },
    ],
  },
  {
    id: 'aval-varios-capitulos',
    category: 'aval',
    productCode: 'CAP_LIB',
    originType: 'interno',
    signer: 'vicerrector',
    label: '2. Aval Tipología — Varios Capítulos (Interno Unisimón)',
    description: 'Certificado 1: Valida múltiples capítulos en obra compilatoria Unisimón',
    templateFile: 'Aval-varioscapitulos.docx',
    fields: [...commonBookFields, { key: 'editores', label: 'Editores / Compiladores', type: 'textarea', required: false }, ...editorialFields, ...publicationDateFields, ...expeditionDateFields],
  },
  {
    id: 'aval-varios-capitulos-extranjera',
    category: 'aval',
    productCode: 'CAP_LIB',
    originType: 'externo',
    signer: 'vicerrector',
    label: '2. Aval Tipología — Varios Capítulos (Editorial Externa)',
    description: 'Certificado 1: Valida múltiples capítulos en editorial externa',
    templateFile: 'aval-varioscapitulos-editorial extranjera.docx',
    fields: [...commonBookFields, ...editorialFields, { key: 'editores', label: 'Editores / Compiladores', type: 'textarea', required: false }, ...publicationDateFields, ...expeditionDateFields],
  },
  {
    id: 'creditos-capitulo-usb',
    category: 'creditos',
    productCode: 'CAP_LIB',
    originType: 'interno',
    signer: 'vicerrector',
    label: '2. Créditos y Financiación — Capítulo (Financiado por Unisimón)',
    description: 'Certificado 2: Créditos y financiación del capítulo por la Universidad Simón Bolívar',
    templateFile: 'Créditos-Capítulo-Universidad Simón Bolívar.docx',
    fields: [
      chapterField,
      ...commonBookFields,
      { key: 'proyecto_nombre', label: 'Nombre del proyecto (opcional)', type: 'text', required: false },
      { key: 'acta_inicio', label: 'Acta de inicio / Código (opcional)', type: 'text', required: false },
      { key: 'anio_financiacion', label: 'Año de financiación', type: 'text', required: true, placeholder: '2025' },
      ...expeditionDateFields,
    ],
  },
  {
    id: 'creditos-capitulo-proyecto',
    category: 'creditos',
    productCode: 'CAP_LIB',
    originType: 'interno',
    signer: 'vicerrector',
    label: '2. Créditos y Financiación — Capítulo (Proyecto / Entidad)',
    description: 'Certificado 2: Proyecto de investigación y entidad financiadora del capítulo',
    templateFile: 'Créditos-Capítulo-Proyecto.docx',
    fields: [
      chapterField,
      ...commonBookFields,
      { key: 'proyecto_nombre', label: 'Nombre del proyecto', type: 'text', required: true },
      { key: 'proyecto_codigo', label: 'Código del proyecto', type: 'text', required: false },
      { key: 'entidad_financiadora', label: 'Entidad financiadora', type: 'text', required: true },
      { key: 'anio_financiacion', label: 'Año de financiación', type: 'text', required: true, placeholder: '2025' },
      ...expeditionDateFields,
    ],
  },
  {
    id: 'creditos-capitulo-extranjera',
    category: 'creditos',
    productCode: 'CAP_LIB',
    originType: 'externo',
    signer: 'vicerrector',
    label: '2. Créditos y Financiación — Capítulo (Editorial Externa)',
    description: 'Certificado 2: Créditos y financiación/patrocinio de capítulo en editorial externa',
    templateFile: 'Créditos-Cap_editorial_extranjera.docx',
    fields: [
      chapterField,
      ...commonBookFields,
      { key: 'editorial', label: 'Editorial externa', type: 'text', required: true },
      { key: 'proyecto_nombre', label: 'Nombre del proyecto (si aplica)', type: 'text', required: false },
      { key: 'proyecto_codigo', label: 'Código del proyecto (si aplica)', type: 'text', required: false },
      { key: 'entidad_financiadora', label: 'Entidad financiadora / patrocinadora', type: 'text', required: true },
      { key: 'anio_financiacion', label: 'Año de financiación', type: 'text', required: true, placeholder: '2025' },
      ...expeditionDateFields,
    ],
  },
  {
    id: 'creditos-varios-capitulos-usb',
    category: 'creditos',
    productCode: 'CAP_LIB',
    originType: 'interno',
    signer: 'vicerrector',
    label: '2. Créditos y Financiación — Varios Capítulos (Unisimón)',
    description: 'Certificado 2: Créditos de múltiples capítulos financiados por Unisimón',
    templateFile: 'Créditos-varioscapitulos-usb.docx',
    fields: [
      { key: 'libro_titulo', label: 'Título del libro contenedor', type: 'text', required: true },
      { key: 'anio_financiacion', label: 'Año de financiación', type: 'text', required: true, placeholder: '2025' },
      { key: 'url_bonga', label: 'Enlace en Repositorio Bonga (si está disponible)', type: 'text', required: false, placeholder: 'https://hdl.handle.net/20.500.12442/...' },
      ...expeditionDateFields,
    ],
  },
  {
    id: 'evaluacion-pares-capitulo',
    category: 'evaluacion',
    productCode: 'CAP_LIB',
    originType: 'interno',
    signer: 'jefe',
    label: '2. Evaluación por Pares — Capítulo Individual (Interno)',
    description: 'Constancia de evaluación por pares ciegos externos para capítulo en libro Unisimón',
    templateFile: 'Evaluación por pares-capitulo.docx',
    fields: [chapterField, ...commonBookFields, ...publicationDateFields, ...expeditionDateFields],
  },
  {
    id: 'evaluacion-pares-varios-capitulos',
    category: 'evaluacion',
    productCode: 'CAP_LIB',
    originType: 'interno',
    signer: 'jefe',
    label: '2. Evaluación por Pares — Varios Capítulos (Interno)',
    description: 'Constancia de evaluación por pares ciegos externos detallando varios capítulos',
    templateFile: 'Evaluación por pares-varios-capitulos.docx',
    fields: [...commonBookFields, { key: 'editores', label: 'Editores', type: 'textarea', required: false }, ...publicationDateFields, ...expeditionDateFields],
  },

  // PRODUCTO 3: EDICIÓN DE REVISTAS O LIBROS (ERL)
  {
    id: 'erl-revista-libro',
    category: 'erl',
    productCode: 'ERL',
    originType: 'interno',
    signer: 'jefe',
    label: '3. Edición de Revistas o Libros — ERL (Interno Unisimón)',
    description: 'Acredita como Editor(a) General, Invitado(a) o Compilador(a) en Sello Editorial Unisimón',
    templateFile: 'Certificado-Edicion-Revista-Libro.docx',
    fields: [
      { key: 'nombre_investigador', label: 'Nombre completo del investigador/a', type: 'text', required: true },
      { key: 'tipo_documento', label: 'Tipo de documento', type: 'select', required: true, options: [
        { value: 'C.C.', label: 'Cédula de Ciudadanía (C.C.)' },
        { value: 'C.E.', label: 'Cédula de Extranjería (C.E.)' },
        { value: 'Pasaporte', label: 'Pasaporte' },
      ]},
      { key: 'numero_documento', label: 'Número de documento', type: 'text', required: true },
      { key: 'rol_editorial', label: 'Rol editorial desempeñado', type: 'select', required: true, options: [
        { value: 'Editor General', label: 'Editor General' },
        { value: 'Editora General', label: 'Editora General' },
        { value: 'Editor Invitado', label: 'Editor Invitado' },
        { value: 'Editora Invitada', label: 'Editora Invitada' },
        { value: 'Compilador', label: 'Compilador' },
        { value: 'Compiladora', label: 'Compiladora' },
      ]},
      { key: 'titulo_publicacion', label: 'Título de la revista o libro', type: 'text', required: true },
      { key: 'tipo_codigo', label: 'Tipo de registro', type: 'select', required: true, options: [
        { value: 'ISSN', label: 'ISSN (Revista)' },
        { value: 'ISBN', label: 'ISBN (Libro)' },
      ]},
      { key: 'codigo_issn_isbn', label: 'Código ISSN o ISBN', type: 'text', required: true },
      { key: 'volumen', label: 'Volumen', type: 'text', required: false },
      { key: 'numero', label: 'Número / Fascículo', type: 'text', required: false },
      { key: 'fecha_publicacion', label: 'Fecha / Período de publicación', type: 'text', required: true },
      { key: 'enlace_publicacion', label: 'URL oficial de la publicación', type: 'text', required: true },
      ...expeditionDateFields,
    ],
  },
  {
    id: 'erl-revista-libro-externa',
    category: 'erl',
    productCode: 'ERL',
    originType: 'externo',
    signer: 'jefe',
    label: '3. Edición de Revistas o Libros — ERL (Editorial Externa)',
    description: 'Valida rol editorial acreditado en revista científica o libro publicado por editorial externa',
    templateFile: 'Certificado-Edicion-Revista-Libro-Externa.docx',
    fields: [
      { key: 'nombre_investigador', label: 'Nombre completo del investigador/a', type: 'text', required: true },
      { key: 'tipo_documento', label: 'Tipo de documento', type: 'select', required: true, options: [
        { value: 'C.C.', label: 'Cédula de Ciudadanía (C.C.)' },
        { value: 'C.E.', label: 'Cédula de Extranjería (C.E.)' },
        { value: 'Pasaporte', label: 'Pasaporte' },
      ]},
      { key: 'numero_documento', label: 'Número de documento', type: 'text', required: true },
      { key: 'rol_editorial', label: 'Rol editorial desempeñado', type: 'select', required: true, options: [
        { value: 'Editor General', label: 'Editor General' },
        { value: 'Editora General', label: 'Editora General' },
        { value: 'Editor Invitado', label: 'Editor Invitado' },
        { value: 'Editora Invitada', label: 'Editora Invitada' },
        { value: 'Compilador', label: 'Compilador' },
        { value: 'Compiladora', label: 'Compiladora' },
      ]},
      { key: 'editorial', label: 'Revista / Editorial externa', type: 'text', required: true },
      { key: 'titulo_publicacion', label: 'Título de la revista o libro', type: 'text', required: true },
      { key: 'tipo_codigo', label: 'Tipo de registro', type: 'select', required: true, options: [
        { value: 'ISSN', label: 'ISSN (Revista)' },
        { value: 'ISBN', label: 'ISBN (Libro)' },
      ]},
      { key: 'codigo_issn_isbn', label: 'Código ISSN o ISBN', type: 'text', required: true },
      { key: 'volumen', label: 'Volumen', type: 'text', required: false },
      { key: 'numero', label: 'Número / Fascículo', type: 'text', required: false },
      { key: 'fecha_publicacion', label: 'Fecha / Período de publicación', type: 'text', required: true },
      { key: 'enlace_publicacion', label: 'URL oficial de la publicación', type: 'text', required: true },
      ...expeditionDateFields,
    ],
  },

  // PRODUCTO 4: PUBLICACIONES NO ESPECIALIZADAS
  {
    id: 'pub-no-especializada',
    category: 'no_especializada',
    productCode: 'NO_ESP',
    originType: 'interno',
    signer: 'jefe',
    label: '4. Publicación No Especializada (Interno Unisimón)',
    description: 'Certifica Cartilla (≤25p), Manual no especializado (≤20p) o Boletín (≤8p) en Sello Unisimón',
    templateFile: 'Certificado-Publicacion-No-Especializada.docx',
    fields: [
      { key: 'tipo_producto', label: 'Subtipología comunicativa', type: 'select', required: true, options: [
        { value: 'Cartilla divulgativa', label: 'Cartilla divulgativa (máx. 25 páginas)' },
        { value: 'Manual no especializado', label: 'Manual no especializado (máx. 20 páginas)' },
        { value: 'Boletín divulgativo', label: 'Boletín divulgativo (máx. 8 páginas)' },
      ]},
      { key: 'titulo_publicacion', label: 'Título de la publicación', type: 'text', required: true },
      { key: 'autores', label: 'Autor(es)/Autora(s)', type: 'textarea', required: true },
      { key: 'entidad_aliada', label: 'Entidad o medio aliado de circulación', type: 'text', required: false },
      { key: 'proyecto_nombre', label: 'Proyecto de investigación origen', type: 'text', required: false },
      { key: 'proyecto_codigo', label: 'Código del proyecto', type: 'text', required: false },
      { key: 'paginas_totales', label: 'Número total de páginas', type: 'text', required: true },
      { key: 'publico_objetivo', label: 'Público objetivo no especializado', type: 'text', required: true },
      { key: 'ruta_circulacion', label: 'Ruta de circulación', type: 'select', required: true, options: [
        { value: 'nacional', label: 'Nacional' },
        { value: 'regional', label: 'Regional' },
        { value: 'ciudadana y comunitaria', label: 'Ciudadana y comunitaria' },
      ]},
      { key: 'enfoque_diferencial', label: 'Enfoque diferencial', type: 'text', required: false },
      { key: 'url_bonga', label: 'URL pública en Bonga', type: 'text', required: true },
      ...expeditionDateFields,
    ],
  },
  {
    id: 'pub-no-especializada-externa',
    category: 'no_especializada',
    productCode: 'NO_ESP',
    originType: 'externo',
    signer: 'jefe',
    label: '4. Publicación No Especializada (Editorial / Entidad Externa)',
    description: 'Valida Cartilla, Manual no especializado o Boletín publicado con entidad/editorial externa',
    templateFile: 'Certificado-Publicacion-No-Especializada-Externa.docx',
    fields: [
      { key: 'editorial', label: 'Editorial o entidad externa editora', type: 'text', required: true },
      { key: 'tipo_producto', label: 'Subtipología comunicativa', type: 'select', required: true, options: [
        { value: 'Cartilla divulgativa', label: 'Cartilla divulgativa (máx. 25 páginas)' },
        { value: 'Manual no especializado', label: 'Manual no especializado (máx. 20 páginas)' },
        { value: 'Boletín divulgativo', label: 'Boletín divulgativo (máx. 8 páginas)' },
      ]},
      { key: 'titulo_publicacion', label: 'Título de la publicación', type: 'text', required: true },
      { key: 'autores', label: 'Autor(es)/Autora(s)', type: 'textarea', required: true },
      { key: 'entidad_aliada', label: 'Alianza estratégica (si aplica)', type: 'text', required: false },
      { key: 'proyecto_nombre', label: 'Proyecto de investigación origen', type: 'text', required: false },
      { key: 'proyecto_codigo', label: 'Código del proyecto', type: 'text', required: false },
      { key: 'paginas_totales', label: 'Número total de páginas', type: 'text', required: true },
      { key: 'publico_objetivo', label: 'Público objetivo no especializado', type: 'text', required: true },
      { key: 'ruta_circulacion', label: 'Ruta de circulación', type: 'select', required: true, options: [
        { value: 'nacional', label: 'Nacional' },
        { value: 'regional', label: 'Regional' },
        { value: 'ciudadana y comunitaria', label: 'Ciudadana y comunitaria' },
      ]},
      { key: 'enfoque_diferencial', label: 'Enfoque diferencial', type: 'text', required: false },
      { key: 'url_bonga', label: 'URL pública / Bonga', type: 'text', required: true },
      ...expeditionDateFields,
    ],
  },

  // PRODUCTO 5: LIBROS / CAPÍTULOS DE DIVULGACIÓN
  {
    id: 'aval-libro-divulgacion',
    category: 'aval',
    productCode: 'LIB_DIV',
    originType: 'interno',
    signer: 'vicerrector',
    label: '5. Libro de Divulgación — LIB_DIV (Interno Unisimón)',
    description: 'Certificado de libro o compilación de divulgación publicado bajo Sello Unisimón',
    templateFile: 'Aval_LIB_DIV.docx',
    fields: [
      ...commonBookFields,
      { key: 'editores', label: 'Compilador(es) / Editor(es)', type: 'textarea', required: false },
      { key: 'editorial', label: 'Editorial', type: 'text', required: false, placeholder: 'Ediciones Universidad Simón Bolívar' },
      { key: 'ciudad', label: 'Ciudad de publicación', type: 'text', required: false, placeholder: 'Barranquilla, Colombia' },
      ...publicationDateFields,
      ...expeditionDateFields,
    ],
  },
  {
    id: 'aval-libro-divulgacion-externa',
    category: 'aval',
    productCode: 'LIB_DIV',
    originType: 'externo',
    signer: 'vicerrector',
    label: '5. Libro de Divulgación — LIB_DIV (Editorial Externa)',
    description: 'Certificado de verificación de libro o compilación de divulgación publicado por editorial externa',
    templateFile: 'Certificado-Libro-Divulgacion-Externa.docx',
    fields: [
      ...commonBookFields,
      ...editorialFields,
      { key: 'enlace_repositorio', label: 'URL de consulta / Bonga', type: 'text', required: false },
      ...publicationDateFields,
      ...expeditionDateFields,
    ],
  },
  {
    id: 'aval-capitulo-divulgacion',
    category: 'aval',
    productCode: 'LIB_DIV',
    signer: 'vicerrector',
    label: '5. Capítulo en Libro de Divulgación — CAP_DIV',
    description: 'Certificado de verificación de capítulo en libro compilación de divulgación',
    templateFile: 'AVAL-CAP-DIVULGACION.docx',
    fields: [
      chapterField, ...commonBookFields, ...editorialFields, ...publicationDateFields, ...expeditionDateFields,
      { key: 'paginas', label: 'Pág. inicial – Pág. final', type: 'text', required: false },
      { key: 'medio_divulgacion', label: 'Medio de divulgación / URL', type: 'text', required: false },
    ],
  },
  {
    id: 'aval-varios-capitulos-divulgacion',
    category: 'aval',
    productCode: 'LIB_DIV',
    signer: 'vicerrector',
    label: '5. Varios Capítulos de Divulgación (Compilatorio)',
    description: 'Certificado de múltiples capítulos de divulgación en obra compilatoria',
    templateFile: 'Aval-Capítulos_DIV.docx',
    fields: [
      { key: 'libro_titulo', label: 'Título del libro contenedor', type: 'text', required: true },
      { key: 'editores', label: 'Compilador(es) / Editor(es)', type: 'textarea', required: false },
      { key: 'isbn_impreso', label: 'ISBN (impreso)', type: 'text', required: false },
      { key: 'isbn_digital', label: 'ISBN (digital)', type: 'text', required: false },
      { key: 'editorial', label: 'Nombre de la editorial', type: 'text', required: false },
      { key: 'ciudad', label: 'Ciudad de publicación', type: 'text', required: false },
      { key: 'url_bonga', label: 'Enlace en Repositorio Bonga (si está disponible)', type: 'text', required: false, placeholder: 'https://hdl.handle.net/20.500.12442/...' },
      ...publicationDateFields,
      ...expeditionDateFields,
    ],
  },

  // PRODUCTO 6: LIBROS DE FORMACIÓN (LIB_FOR)
  {
    id: 'libro-formacion',
    category: 'formacion',
    productCode: 'LIB_FOR',
    originType: 'interno',
    signer: 'vicerrector',
    label: '6. Libro de Formación — LIB_FOR (Interno Unisimón)',
    description: 'Valida orientación formativo-pedagógica, arbitraje pedagógico y adopción curricular (Sello Unisimón)',
    templateFile: 'Certificado-Libro-Formacion.docx',
    fields: [
      ...commonBookFields,
      { key: 'asignaturas_curriculares', label: 'Asignatura(s) o programa donde se implementa', type: 'text', required: true },
      { key: 'unidad_academica', label: 'Facultad / Unidad Académica', type: 'text', required: false },
      { key: 'enlace_repositorio', label: 'URL en repositorio Bonga', type: 'text', required: false },
      ...publicationDateFields,
      ...expeditionDateFields,
    ],
  },
  {
    id: 'libro-formacion-externa',
    category: 'formacion',
    productCode: 'LIB_FOR',
    originType: 'externo',
    signer: 'vicerrector',
    label: '6. Libro de Formación — LIB_FOR (Editorial Externa)',
    description: 'Valida libro de formación publicado por editorial externa con adopción curricular en Unisimón',
    templateFile: 'Certificado-Libro-Formacion-Externa.docx',
    fields: [
      ...commonBookFields,
      { key: 'editorial', label: 'Editorial externa', type: 'text', required: true },
      { key: 'asignaturas_curriculares', label: 'Asignatura(s) o programa donde se implementa', type: 'text', required: true },
      { key: 'unidad_academica', label: 'Facultad / Unidad Académica', type: 'text', required: false },
      { key: 'enlace_repositorio', label: 'URL de consulta / Bonga', type: 'text', required: false },
      ...publicationDateFields,
      ...expeditionDateFields,
    ],
  },

  // PRODUCTO 7: MANUALES Y GUÍAS ESPECIALIZADAS (MAN_GUI)
  {
    id: 'manual-guia-especializada',
    category: 'manual_guia',
    productCode: 'MAN_GUI',
    originType: 'interno',
    signer: 'vicerrector',
    label: '7. Manuales y Guías Especializadas — MAN_GUI (Interno Unisimón)',
    description: 'Certifica manual o guía técnica derivada de proyecto de investigación bajo Sello Unisimón',
    templateFile: 'Certificado-Manual-Guia-Especializada.docx',
    fields: [
      { key: 'titulo_obra', label: 'Título del manual o guía especializada', type: 'text', required: true },
      { key: 'autores', label: 'Autor(es)/Autora(s)', type: 'textarea', required: true },
      { key: 'isbn_deposito', label: 'ISBN o registro de depósito legal', type: 'text', required: true },
      { key: 'proyecto_nombre', label: 'Nombre del proyecto de investigación origen', type: 'text', required: true },
      { key: 'proyecto_codigo', label: 'Código oficial del proyecto', type: 'text', required: false },
      { key: 'entidad_financiadora', label: 'Entidad financiadora / Aprobadora', type: 'text', required: false },
      { key: 'publico_objetivo', label: 'Comunidad técnica destinataria', type: 'text', required: false },
      { key: 'url_bonga', label: 'URL en Bonga', type: 'text', required: false },
      ...publicationDateFields,
      ...expeditionDateFields,
    ],
  },
  {
    id: 'manual-guia-especializada-externa',
    category: 'manual_guia',
    productCode: 'MAN_GUI',
    originType: 'externo',
    signer: 'vicerrector',
    label: '7. Manuales y Guías Especializadas — MAN_GUI (Editorial Externa)',
    description: 'Valida manual o guía especializada publicada por entidad/editorial externa',
    templateFile: 'Certificado-Manual-Guia-Especializada-Externa.docx',
    fields: [
      { key: 'editorial', label: 'Editorial o entidad externa', type: 'text', required: true },
      { key: 'titulo_obra', label: 'Título del manual o guía especializada', type: 'text', required: true },
      { key: 'autores', label: 'Autor(es)/Autora(s)', type: 'textarea', required: true },
      { key: 'isbn_deposito', label: 'ISBN o registro de depósito legal', type: 'text', required: true },
      { key: 'proyecto_nombre', label: 'Nombre del proyecto de investigación origen', type: 'text', required: true },
      { key: 'proyecto_codigo', label: 'Código oficial del proyecto', type: 'text', required: false },
      { key: 'entidad_financiadora', label: 'Entidad financiadora / Aprobadora', type: 'text', required: false },
      { key: 'publico_objetivo', label: 'Comunidad técnica destinataria', type: 'text', required: false },
      { key: 'url_bonga', label: 'URL pública / Bonga', type: 'text', required: false },
      ...publicationDateFields,
      ...expeditionDateFields,
    ],
  },

  // PRODUCTO 8: BOLETINES DIVULGATIVOS (BOL)
  {
    id: 'boletin-divulgativo',
    category: 'boletin',
    productCode: 'BOL',
    originType: 'interno',
    signer: 'jefe',
    label: '8. Boletín Divulgativo — BOL (Interno Unisimón)',
    description: 'Certifica boletín seriado institucional de carácter divulgativo con depósito en Bonga',
    templateFile: 'Certificado-Boletin-Divulgativo.docx',
    fields: [
      { key: 'titulo_boletin', label: 'Título del boletín divulgativo', type: 'text', required: true },
      { key: 'identificador_serie', label: 'ISSN o código de serie institucional', type: 'text', required: true },
      { key: 'autores', label: 'Equipo editorial / Autor(es)', type: 'textarea', required: true },
      { key: 'periodicidad', label: 'Periodicidad', type: 'select', required: true, options: [
        { value: 'mensual', label: 'Mensual' },
        { value: 'trimestral', label: 'Trimestral' },
        { value: 'semestral', label: 'Semestral' },
      ]},
      { key: 'numero', label: 'Número / Edición', type: 'text', required: true },
      { key: 'anio_publicacion', label: 'Año de publicación', type: 'text', required: true },
      { key: 'url_bonga', label: 'URL pública en Bonga', type: 'text', required: true },
      ...expeditionDateFields,
    ],
  },
  {
    id: 'boletin-divulgativo-externa',
    category: 'boletin',
    productCode: 'BOL',
    originType: 'externo',
    signer: 'jefe',
    label: '8. Boletín Divulgativo — BOL (Editorial / Entidad Externa)',
    description: 'Valida boletín divulgativo de resultado de investigación emitido por entidad externa',
    templateFile: 'Certificado-Boletin-Divulgativo-Externa.docx',
    fields: [
      { key: 'editorial', label: 'Entidad o editorial externa', type: 'text', required: true },
      { key: 'titulo_boletin', label: 'Título del boletín divulgativo', type: 'text', required: true },
      { key: 'identificador_serie', label: 'ISSN o código seriado', type: 'text', required: true },
      { key: 'autores', label: 'Equipo editorial / Autor(es)', type: 'textarea', required: true },
      { key: 'periodicidad', label: 'Periodicidad', type: 'select', required: true, options: [
        { value: 'mensual', label: 'Mensual' },
        { value: 'trimestral', label: 'Trimestral' },
        { value: 'semestral', label: 'Semestral' },
      ]},
      { key: 'numero', label: 'Número / Edición', type: 'text', required: true },
      { key: 'anio_publicacion', label: 'Año de publicación', type: 'text', required: true },
      { key: 'url_bonga', label: 'URL pública de consulta', type: 'text', required: true },
      ...expeditionDateFields,
    ],
  },

  // COMPATIBILIDAD ADICIONAL (CERTIFICACIÓN INSTITUCIONAL DE SELLO PROPIO, DECLARACIONES & LEGACY)
  {
    id: 'cert-institucional-editorial',
    category: 'evaluacion',
    productCode: 'LIB',
    originType: 'interno',
    signer: 'jefe',
    label: 'Certificado Institucional, Comité Editorial y Proceso de Arbitraje (Sello Unisimón)',
    description: 'Certifica información institucional de Ediciones Unisimón, Política Editorial (OT-IN-01), Comité Editorial, arbitraje doble ciego y relación detallada de libros publicados',
    templateFile: 'Certificado-Institucional-Proceso-Editorial.docx',
    fields: [
      { key: 'nombre_investigador', label: 'Nombre completo del autor(a) / compilador(a) / editor(a)', type: 'text', required: true, placeholder: 'Ej: PhD Marelys Mulford Hoyos' },
      { key: 'tipo_documento', label: 'Tipo de documento', type: 'select', required: true, options: [
        { value: 'C.C.', label: 'Cédula de Ciudadanía (C.C.)' },
        { value: 'C.E.', label: 'Cédula de Extranjería (C.E.)' },
        { value: 'Pasaporte', label: 'Pasaporte' },
      ]},
      { key: 'numero_documento', label: 'Número de documento', type: 'text', required: true, placeholder: 'Ej: 45.483.837' },
      { key: 'libro_titulo', label: 'Título del libro (o relación de obras)', type: 'text', required: true },
      { key: 'rol_autor', label: 'Rol acreditado en la obra', type: 'text', required: true, placeholder: 'Autora / Coautora / Compiladora / Editora Académica' },
      { key: 'autores', label: 'Autores / Compiladores / Editores', type: 'textarea', required: true },
      { key: 'isbn_digital', label: 'ISBN digital', type: 'text', required: false },
      { key: 'isbn_impreso', label: 'ISBN impreso', type: 'text', required: false },
      { key: 'anio_publicacion', label: 'Año de publicación', type: 'text', required: true, placeholder: '2019' },
      { key: 'paginas_totales', label: 'Extensión (páginas)', type: 'text', required: false, placeholder: 'Ej: 177 páginas' },
      { key: 'formato_edicion', label: 'Modalidad / Formato', type: 'text', required: false, placeholder: 'Edición Virtual (PDF) / Edición Impresa' },
      { key: 'clasificacion_dewey', label: 'Clasificación Dewey / Thema', type: 'text', required: false },
      { key: 'url_bonga', label: 'URL oficial en Repositorio Bonga', type: 'text', required: false, placeholder: 'https://hdl.handle.net/20.500.12442/...' },
      ...expeditionDateFields,
    ],
  },
  {
    id: 'cert-editorial-libro',
    category: 'certificado_editorial',
    productCode: 'LIB',
    originType: 'externo',
    signer: 'vicerrector',
    label: 'Certificado Editorial Externa — Libro',
    description: 'Certificado oficial de verificación de libro publicado en editorial externa',
    templateFile: 'Certificado para EDITORIAL EXTRANJERA_libro.docx',
    fields: [...commonBookFields, ...editorialFields, ...publicationDateFields, { key: 'enlace_repositorio', label: 'Enlace / Repositorio', type: 'text', required: false }, ...expeditionDateFields],
  },
  {
    id: 'cert-editorial-capitulo',
    category: 'certificado_editorial',
    productCode: 'CAP_LIB',
    originType: 'externo',
    signer: 'vicerrector',
    label: 'Certificado Editorial Externa — Capítulo',
    description: 'Certificado oficial de verificación de capítulo publicado en editorial externa',
    templateFile: 'Certificado para EDITORIAL EXTRANJERA_capítulo_libro.docx',
    fields: [chapterField, ...commonBookFields, ...editorialFields, ...publicationDateFields, { key: 'paginas', label: 'Páginas', type: 'text', required: false }, { key: 'enlace_repositorio', label: 'Enlace / Repositorio', type: 'text', required: false }, ...expeditionDateFields],
  },
  {
    id: 'declaracion-autor',
    category: 'declaracion',
    signer: 'jefe',
    label: 'Declaración Juramentada de Autor (Interna)',
    description: 'Declaración jurada de autor sobre evaluación por pares del libro/capítulo',
    templateFile: 'Declaración de autores.docx',
    fields: [
      { key: 'nombre_autor', label: 'Nombre completo del autor', type: 'text', required: true },
      { key: 'nacionalidad', label: 'Nacionalidad', type: 'text', required: true },
      { key: 'cedula', label: 'Cédula de ciudadanía', type: 'text', required: true },
      chapterField,
      { key: 'libro_titulo', label: 'Título del libro', type: 'text', required: true },
      { key: 'isbn_digital', label: 'ISBN', type: 'text', required: false },
      { key: 'editorial', label: 'Editorial', type: 'text', required: true },
      { key: 'ciudad', label: 'Lugar', type: 'text', required: true },
      { key: 'telefono', label: 'Teléfono', type: 'text', required: false },
      { key: 'correo', label: 'Correo electrónico', type: 'text', required: false },
      ...publicationDateFields,
      ...expeditionDateFields,
    ],
  },
  {
    id: 'declaracion-autor-externa',
    category: 'declaracion',
    signer: 'jefe',
    label: 'Declaración Juramentada de Autor (Ed. Externa)',
    description: 'Declaración jurada para publicación en editorial externa',
    templateFile: 'Declaración de autor editorial externa.docx',
    fields: [
      { key: 'nombre_autor', label: 'Nombre completo del autor', type: 'text', required: true },
      { key: 'nacionalidad', label: 'Nacionalidad', type: 'text', required: true },
      { key: 'cedula', label: 'Cédula de ciudadanía', type: 'text', required: true },
      chapterField,
      { key: 'libro_titulo', label: 'Título del libro', type: 'text', required: true },
      { key: 'editorial', label: 'Editorial', type: 'text', required: true },
      { key: 'ciudad', label: 'Lugar', type: 'text', required: true },
      { key: 'telefono', label: 'Teléfono', type: 'text', required: false },
      { key: 'correo', label: 'Correo electrónico', type: 'text', required: false },
      ...publicationDateFields,
      ...expeditionDateFields,
    ],
  },
];

// ========================================
// Helper functions & visual maps
// ========================================
export const CATEGORY_LABELS: Record<CertificateCategory, string> = {
  aval: 'Avales y Tipología',
  creditos: 'Créditos y Financiación',
  evaluacion: 'Evaluación por Pares',
  erl: 'Edición Revistas/Libros (ERL)',
  no_especializada: 'No Especializada (Cartillas/Manuales)',
  formacion: 'Libros de Formación (LIB_FOR)',
  manual_guia: 'Manuales y Guías (MAN_GUI)',
  boletin: 'Boletines Divulgativos (BOL)',
  certificado_editorial: 'Certificados Editorial Externa',
  declaracion: 'Declaraciones de Autores',
};

export const CATEGORY_COLORS: Record<CertificateCategory, { bg: string; color: string; icon: string }> = {
  aval: { bg: '#E8F5E9', color: '#2E7D32', icon: '✅' },
  creditos: { bg: '#E3F2FD', color: '#1565C0', icon: '📋' },
  evaluacion: { bg: '#FBE9E7', color: '#BF360C', icon: '🔍' },
  erl: { bg: '#EDE7F6', color: '#512DA8', icon: '📰' },
  no_especializada: { bg: '#FFF8E1', color: '#F57F17', icon: '📑' },
  formacion: { bg: '#E0F2F1', color: '#00796B', icon: '🎓' },
  manual_guia: { bg: '#FCE4EC', color: '#C2185B', icon: '📘' },
  boletin: { bg: '#E1F5FE', color: '#0288D1', icon: '📢' },
  certificado_editorial: { bg: '#FFF3E0', color: '#E65100', icon: '🏛️' },
  declaracion: { bg: '#F3E5F5', color: '#7B1FA2', icon: '✍️' },
};

export function getTemplatesByCategory(category: CertificateCategory): TemplateConfig[] {
  return TEMPLATE_CONFIGS.filter(t => t.category === category);
}

export function getTemplateById(id: string): TemplateConfig | undefined {
  return TEMPLATE_CONFIGS.find(t => t.id === id);
}
