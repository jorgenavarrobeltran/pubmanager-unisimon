import * as XLSX from 'xlsx';
import {
  type CertificateCategory,
  type MincienciasProductCode,
  type OriginType,
  resolveProductBundleTemplates,
} from './certificateTemplateMap';

export interface SupportFileLink {
  label: string;
  url: string;
}

export interface FormSubmissionRow {
  rowNumber: number;
  formsId: string;
  nombreCompleto: string;
  tipoDocumento: string;
  numeroDocumento: string;
  correo: string;
  sede: string;
  facultad: string;
  grupoInvestigacion: string;
  originType: OriginType;
  productCode: MincienciasProductCode;
  tipologiaRaw: string;
  tipologiaKey: string;
  targetTemplateId: string;
  bundleTemplateIds: { templateId: string; roleLabel: string }[];
  documentCategory: CertificateCategory;
  supportFiles: SupportFileLink[];
  formData: Record<string, any>;
  rawRow: Record<string, any>;
}

function findValue(row: Record<string, any>, matchers: (string | RegExp)[]): string {
  const keys = Object.keys(row);
  for (const matcher of matchers) {
    for (const key of keys) {
      if (typeof matcher === 'string') {
        if (key.toLowerCase().includes(matcher.toLowerCase())) {
          const val = row[key];
          if (val !== undefined && val !== null && String(val).trim() !== '') {
            return String(val).trim();
          }
        }
      } else if (matcher.test(key)) {
        const val = row[key];
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          return String(val).trim();
        }
      }
    }
  }
  return '';
}

/**
 * Maps a single row from the 79-column Microsoft Forms Excel export into our certificate schema.
 */
export function parseFormsRow(row: Record<string, any>, index: number): FormSubmissionRow | null {
  const confirmVal = findValue(row, ['Antes de continuar']);
  const nombres = findValue(row, [/^Nombres$/i]);
  const apellidos = findValue(row, [/^Apellidos$/i]);
  const numDoc = findValue(row, ['Número de identificación', 'numero de identificación']);

  // Skip incomplete rows where professor chose "No, aún no cuento..." and filled nothing else
  if (confirmVal.toLowerCase().startsWith('no,') && !nombres && !numDoc) {
    return null;
  }

  const formsId = findValue(row, [/^ID$/i]) || String(index + 1);
  const tipoDocRaw = findValue(row, ['Tipo de identificación']);
  const tipoDoc = tipoDocRaw.toLowerCase().includes('extranjer') ? 'C.E.' : 'C.C.';
  const correo = findValue(row, ['Correo institucional', 'Correo electrónico']);
  const sede = findValue(row, [/^Sede$/i]) || 'Barranquilla';
  const facultad = findValue(row, ['Selecciona la Facultad', 'Facultad']);
  const grupo = findValue(row, ['Grupo de investigación']);

  const nombreCompleto =
    nombres && apellidos
      ? `${nombres} ${apellidos}`.trim()
      : nombres || apellidos || findValue(row, [/^Nombre$/i]) || 'Investigador';

  // Column [15] in real Microsoft Forms Excel is named "Column"
  const tipologiaRaw = findValue(row, [
    /^Column$/i,
    'Seleccione el tipo de producto',
    'Tipología de producto',
    'tipo de producto que desea certificar',
  ]);

  const tLower = tipologiaRaw.toLowerCase();
  let productCode: MincienciasProductCode = 'LIB';
  let tipologiaKey = 'libro_investigacion';
  let documentCategory: CertificateCategory = 'aval';

  if (tLower.includes('capítulo') && tLower.includes('investigación')) {
    productCode = 'CAP_LIB';
    tipologiaKey = 'capitulo_investigacion';
    documentCategory = 'aval';
  } else if (tLower.includes('formación')) {
    productCode = 'LIB_FOR';
    tipologiaKey = 'libro_formacion';
    documentCategory = 'formacion';
  } else if (tLower.includes('divulgación')) {
    productCode = 'LIB_DIV';
    tipologiaKey = 'divulgacion';
    documentCategory = 'aval';
  } else if (tLower.includes('manuales') || tLower.includes('guías') || findValue(row, ['Título completo del manual'])) {
    productCode = 'MAN_GUI';
    tipologiaKey = 'manual_guia';
    documentCategory = 'manual_guia';
  } else if (tLower.includes('boletines') || findValue(row, ['Título completo del boletín'])) {
    productCode = 'BOL';
    tipologiaKey = 'boletin';
    documentCategory = 'boletin';
  } else if (tLower.includes('no especializadas') || findValue(row, ['Seleccione la subtipología'])) {
    productCode = 'NO_ESP';
    tipologiaKey = 'no_especializada';
    documentCategory = 'no_especializada';
  } else if (tLower.includes('ediciones de revistas') || findValue(row, ['Título de la revista científica'])) {
    productCode = 'ERL';
    tipologiaKey = 'erl';
    documentCategory = 'erl';
  }

  // Detect Interno vs Externo accurately from columns [19], [20], [28], [29], [47], [72]
  const selloRaw = findValue(row, ['Indique el sello editorial', /^Sello editorial/i]);
  const extEditorialName = findValue(row, ['Si la editorial es externa']);
  const edAndYear = findValue(row, ['Editorial y año de publicación']);

  let originType: OriginType = 'interno';
  if (
    selloRaw.toLowerCase().includes('externa') ||
    (extEditorialName && extEditorialName !== '11') ||
    (edAndYear && !/sim[oó]n\s*bol[ií]var|unisim[oó]n/i.test(edAndYear))
  ) {
    originType = 'externo';
  }

  const editorialResolved =
    originType === 'externo'
      ? (extEditorialName || edAndYear || 'Editorial Externa')
      : 'Ediciones Universidad Simón Bolívar';

  // Extract all attachment URLs from SharePoint / Bonga
  const supportFiles: SupportFileLink[] = [];
  const attachmentColumns: { label: string; matcher: string }[] = [
    { label: 'Certificación Pares / Editorial Externa', matcher: 'Adjunte la certificación de los dos (2) pares' },
    { label: 'PDF Capítulo + Créditos + Cert. Pares', matcher: 'Adjunte PDF del capítulo, créditos del libro' },
    { label: 'Portada, Créditos y Tabla de Contenido (ERL)', matcher: 'Adjunte PDF de la portada' },
    { label: 'Ejemplar No Especializada / Circulación', matcher: 'soporte verificable de circulación' },
    { label: 'Ejemplar / Comité Editorial (Divulgación)', matcher: 'soporte de evaluación por Comité Editorial' },
    { label: 'Arbitraje Pedagógico / Syllabus (Formación)', matcher: 'evidencia de arbitraje pedagógico' },
    { label: 'Ejemplar Manual / Guía Especializada', matcher: 'manual o guía especializada:' },
    { label: 'Ejemplar Boletín Divulgativo', matcher: 'ejemplar completo en PDF del boletín' },
    { label: 'Ejemplar / Registro Legal', matcher: 'soporte de publicación y registro legal' },
    { label: 'Acta de Inicio / Constancia Financiación', matcher: 'constancia de financiación del proyecto' },
  ];

  for (const att of attachmentColumns) {
    const rawUrls = findValue(row, [att.matcher]);
    if (rawUrls && rawUrls.startsWith('http')) {
      rawUrls.split(';').map(u => u.trim()).filter(Boolean).forEach(u => {
        supportFiles.push({ label: att.label, url: u });
      });
    }
  }

  const entidadFin = findValue(row, ['Entidad financiadora o patrocinadora']);
  const proyFin = findValue(row, [
    'Nombre y código del proyecto de investigación financiado',
    'Proyecto de investigación del cual deriva',
  ]);
  const creditSource = proyFin
    ? 'proyecto'
    : originType === 'externo'
      ? 'editorial_extranjera'
      : 'usb';

  const capituloTitulo = findValue(row, ['Título específico del capítulo']);
  const subtype = productCode === 'CAP_LIB' || (productCode === 'LIB_DIV' && capituloTitulo) ? 'capitulo' : 'libro';

  const bundleTemplateIds = resolveProductBundleTemplates({
    originType,
    productCode,
    subtype,
    creditSource,
  });
  const targetTemplateId = bundleTemplateIds[0]?.templateId || 'aval-libro';

  const today = new Date();
  const MONTH_NAMES = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
  ];

  const yearMatch = edAndYear.match(/\b(20\d{2})\b/);
  const anioPub = yearMatch ? yearMatch[1] : String(today.getFullYear());

  const libroTitulo = findValue(row, [
    'Título completo del libro (según registro',
    'Título completo del libro contenedor',
    'Título completo del libro o compendio',
    'Título completo del libro de formación',
    'Título completo de la obra',
  ]);

  const isbnVal = findValue(row, [
    'Código ISBN oficial de la obra',
    'Código ISBN oficial del libro contenedor',
    'Código ISBN o número de registro',
  ]);

  const repoUrl = findValue(row, [
    'Enlace web o del repositorio',
    'URL en repositorio Bonga',
    'Enlace público de consulta',
    'Enlace web de consulta',
    'Enlace web de la revista',
  ]);

  const autoresVal = findValue(row, [
    'Nombre de los autores del libro',
    'Nombre completo del autor o autores del capítulo',
    'Nombre de los autores o compiladores',
    'Nombre de los autores de la publicación',
    'Nombre de los autores del manual',
    'Nombre de los autores o equipo editorial',
    'Nombre de los autores de la obra',
  ]) || nombreCompleto;

  const formData: Record<string, any> = {
    forms_id: formsId,
    origin_type: originType,
    product_code: productCode,
    credit_source: creditSource,
    nombre_investigador: nombreCompleto,
    nombre_autor: nombreCompleto,
    autores: autoresVal,
    cedula: numDoc,
    numero_documento: numDoc,
    tipo_documento: tipoDoc,
    correo,
    facultad,
    unidad_academica: facultad,
    grupo: grupo,
    sede,
    libro_titulo: libroTitulo,
    capitulo_titulo: capituloTitulo,
    titulo_obra: findValue(row, ['Título completo del manual']) || libroTitulo,
    titulo_publicacion: findValue(row, ['Título de la revista científica', 'Título de la publicación']) || libroTitulo,
    titulo_boletin: findValue(row, ['Título completo del boletín divulgativo']),
    isbn_impreso: isbnVal,
    isbn_digital: isbnVal,
    isbn_deposito: isbnVal,
    codigo_issn_isbn: findValue(row, ['Código ISSN']) || isbnVal,
    identificador_serie: findValue(row, ['Código ISSN']) || isbnVal,
    tipo_codigo: findValue(row, ['Código ISSN']) ? 'ISSN' : 'ISBN',
    rol_editorial: findValue(row, ['Indique el rol acreditado']) || 'Editor General',
    volumen: findValue(row, ['Volumen, número y año', 'Número de edición, volumen']),
    numero: findValue(row, ['Número de edición, volumen', 'Volumen, número y año']),
    periodicidad: findValue(row, ['Periodicidad de la publicación']) || 'semestral',
    tipo_producto: findValue(row, ['Seleccione la subtipología']) || 'Cartilla divulgativa',
    entidad_aliada: findValue(row, ['Medio de comunicación, canal o alianza']),
    asignaturas_curriculares: findValue(row, ['Asignatura o programa académico']),
    publico_objetivo: findValue(row, ['Público o comunidad técnica']),
    editorial: editorialResolved,
    mes_publicacion: 'septiembre',
    anio_publicacion: anioPub,
    anio_financiacion: anioPub,
    fecha_publicacion: anioPub,
    dia_expedicion: String(today.getDate()),
    mes_expedicion: MONTH_NAMES[today.getMonth()],
    anio_expedicion: String(today.getFullYear()),
    ciudad: originType === 'interno' ? 'Barranquilla, Colombia' : '',
    paginas: findValue(row, ['Páginas del capítulo']),
    proyecto_nombre: proyFin,
    entidad_financiadora: entidadFin || (originType === 'interno' ? 'Universidad Simón Bolívar' : editorialResolved),
    url_bonga: repoUrl,
    enlace_repositorio: repoUrl,
    enlace_publicacion: repoUrl,
    support_files: supportFiles,
  };

  return {
    rowNumber: index + 1,
    formsId,
    nombreCompleto,
    tipoDocumento: tipoDoc,
    numeroDocumento: numDoc,
    correo,
    sede,
    facultad,
    grupoInvestigacion: grupo,
    originType,
    productCode,
    tipologiaRaw,
    tipologiaKey,
    targetTemplateId,
    bundleTemplateIds,
    documentCategory,
    supportFiles,
    formData,
    rawRow: row,
  };
}

export function parseMicrosoftFormsExcel(buffer: ArrayBuffer | Buffer): FormSubmissionRow[] {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet, { defval: '' });

  return rawRows
    .map((row, index) => parseFormsRow(row, index))
    .filter((r): r is FormSubmissionRow => r !== null);
}
