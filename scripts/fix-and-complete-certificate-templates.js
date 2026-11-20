const fs = require('fs');
const path = require('path');
const PizZip = require('pizzip');

const templatesDir = path.join(__dirname, '..', 'public', 'templates');

// Extract official USB letterhead assets from an existing clean template
const refTemplatePath = path.join(templatesDir, 'Certificado-Libro-Formacion.docx');
const refZip = new PizZip(fs.readFileSync(refTemplatePath));
const header1Xml = refZip.file('word/header1.xml').asText();
const header1RelsXml = refZip.file('word/_rels/header1.xml.rels').asText();
const membreteImage = refZip.file('word/media/image1.jpeg').asNodeBuffer();

function escapeXml(unsafe) {
  return String(unsafe).replace(/[<>&'"]/g, c => {
    switch (c) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case "'": return '&apos;';
      case '"': return '&quot;';
      default: return c;
    }
  });
}

function p(text, opts = {}) {
  const { align = 'both', bold = false, sz = '22', spaceAfter = '150', spaceBefore = '0' } = opts;
  const jc = align === 'center' ? 'center' : (align === 'right' ? 'right' : 'both');
  const bTag = bold ? '<w:b/><w:bCs/>' : '';
  return `<w:p><w:pPr><w:jc w:val="${jc}"/><w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}" w:line="276" w:lineRule="auto"/><w:rPr><w:rFonts w:ascii="Roboto" w:hAnsi="Roboto"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:lang w:val="es-CO"/></w:rPr></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Roboto" w:hAnsi="Roboto"/>${bTag}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:lang w:val="es-CO"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}

function signatureBlock(type) {
  if (type === 'jefe') {
    return [
      p('', { spaceAfter: '320' }),
      p('__________________________________', { align: 'center', spaceAfter: '60' }),
      p('JORGE ARMANDO NAVARRO BELTRÁN', { align: 'center', bold: true, spaceAfter: '30' }),
      p('C.C. 1.045.683.896', { align: 'center', spaceAfter: '30' }),
      p('Jefe del Departamento de Publicaciones', { align: 'center', bold: true, spaceAfter: '30' }),
      p('Universidad Simón Bolívar', { align: 'center', spaceAfter: '120' }),
    ].join('');
  }
  return [
    p('', { spaceAfter: '320' }),
    p('__________________________________', { align: 'center', spaceAfter: '60' }),
    p('LUIS EDUARDO ORTIZ OSPINO', { align: 'center', bold: true, spaceAfter: '30' }),
    p('C.C. 72.002.980', { align: 'center', spaceAfter: '30' }),
    p('Vicerrector de Investigación, Extensión e Innovación', { align: 'center', bold: true, spaceAfter: '30' }),
    p('Universidad Simón Bolívar', { align: 'center', spaceAfter: '120' }),
  ].join('');
}

function buildDocumentXml(bodyParagraphsXml) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:wp14="http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:w10="urn:schemas-microsoft-com:office:word" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup" xmlns:wpi="http://schemas.microsoft.com/office/word/2010/wordprocessingInk" xmlns:wne="http://schemas.microsoft.com/office/word/2006/wordml" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" mc:Ignorable="w14 w15 wp14">
<w:body>
${bodyParagraphsXml}
<w:sectPr><w:headerReference w:type="default" r:id="rId6"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1417" w:right="1701" w:bottom="1200" w:left="1701" w:header="708" w:footer="560" w:gutter="0"/><w:cols w:space="708"/><w:docGrid w:linePitch="360"/></w:sectPr>
</w:body></w:document>`;
}

function saveCleanTemplate(filename, bodyXml) {
  const zip = new PizZip(fs.readFileSync(refTemplatePath));
  zip.file('word/media/image1.jpeg', membreteImage);
  zip.file('word/header1.xml', header1Xml);
  zip.file('word/_rels/header1.xml.rels', header1RelsXml);
  zip.file('word/document.xml', buildDocumentXml(bodyXml));
  const outPath = path.join(templatesDir, filename);
  fs.writeFileSync(outPath, zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }));
  console.log('[Generated/Rebuilt]', filename);
}

const MINCIENCIAS_INTRO = 'Una vez verificado el cumplimiento de los criterios descritos en la Convocatoria Nacional de Actualización y Transición para el Reconocimiento y Medición de Grupos de Investigación, Desarrollo Tecnológico o de Innovación y para el Reconocimiento de Investigadores del Sistema Nacional de Ciencia, Tecnología e Innovación (Minciencias), vigente en el año 2024';

// ============================================================================
// 1. REBUILD ALL BROKEN CRÉDITOS TEMPLATES + MISSING EXTERNAL CRÉDITOS
// ============================================================================

// Créditos Libro — Universidad Simón Bolívar
saveCleanTemplate('Créditos-Libro-Universidad Simón Bolívar.docx', [
  p('CERTIFICADO DE VERIFICACIÓN DE LOS CRÉDITOS O FINANCIACIÓN DEL LIBRO RESULTADO DE INVESTIGACIÓN', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Vicerrector de Investigación, Extensión e Innovación de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p(`${MINCIENCIAS_INTRO}, se determinó certificar que el libro resultado de investigación titulado "{libro_titulo}", de autor(es)/autora(s): {autores}, identificado con ISBN: {isbn_completo},{#proyecto_nombre} derivado del proyecto "{proyecto_nombre}"{#acta_inicio} (Acta/Código: {acta_inicio}){/acta_inicio},{/proyecto_nombre} fue financiado por la Universidad Simón Bolívar en el año {anio_financiacion}.`, { spaceAfter: '220' }),
  p('La presente constancia se expide a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('vicerrector'),
].join(''));

// Créditos Libro — Proyecto / Entidad Financiadora
saveCleanTemplate('Créditos-Libro-Proyecto.docx', [
  p('CERTIFICADO DE VERIFICACIÓN DE LOS CRÉDITOS O FINANCIACIÓN DEL LIBRO RESULTADO DE INVESTIGACIÓN', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Vicerrector de Investigación, Extensión e Innovación de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p(`${MINCIENCIAS_INTRO}, se determinó certificar que el libro resultado de investigación titulado "{libro_titulo}", de autor(es)/autora(s): {autores}, identificado con ISBN: {isbn_completo}, se derivó del proyecto de investigación titulado "{proyecto_nombre}"{#proyecto_codigo} (Código: {proyecto_codigo}){/proyecto_codigo}, financiado por {entidad_financiadora} en el año {anio_financiacion}.`, { spaceAfter: '220' }),
  p('La presente constancia se expide a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('vicerrector'),
].join(''));

// Créditos Libro — Editorial Externa (NEW — previously missing!)
saveCleanTemplate('Créditos-Libro_editorial_extranjera.docx', [
  p('CERTIFICADO DE VERIFICACIÓN DE LOS CRÉDITOS O FINANCIACIÓN DEL LIBRO RESULTADO DE INVESTIGACIÓN PUBLICADO POR EDITORIAL EXTERNA', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Vicerrector de Investigación, Extensión e Innovación de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p(`${MINCIENCIAS_INTRO}, y una vez revisada la certificación oficial expedida por la editorial externa {editorial}, se determinó certificar que el libro resultado de investigación titulado "{libro_titulo}", de autor(es)/autora(s): {autores}, con ISBN: {isbn_completo},{#proyecto_nombre} derivado del proyecto "{proyecto_nombre}"{#proyecto_codigo} (Código: {proyecto_codigo}){/proyecto_codigo},{/proyecto_nombre} fue financiado y/o patrocinado por {entidad_financiadora} en el año {anio_financiacion}.`, { spaceAfter: '220' }),
  p('La presente constancia se expide a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('vicerrector'),
].join(''));

// Créditos Capítulo — Universidad Simón Bolívar
saveCleanTemplate('Créditos-Capítulo-Universidad Simón Bolívar.docx', [
  p('CERTIFICADO DE VERIFICACIÓN DE LOS CRÉDITOS O FINANCIACIÓN DEL CAPÍTULO EN LIBRO RESULTADO DE INVESTIGACIÓN', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Vicerrector de Investigación, Extensión e Innovación de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p(`${MINCIENCIAS_INTRO}, se determinó certificar que el capítulo titulado "{capitulo_titulo}", de autor(es)/autora(s): {autores}, publicado en el libro resultado de investigación "{libro_titulo}" (ISBN: {isbn_completo}),{#proyecto_nombre} derivado del proyecto "{proyecto_nombre}"{#acta_inicio} (Acta/Código: {acta_inicio}){/acta_inicio},{/proyecto_nombre} fue financiado por la Universidad Simón Bolívar en el año {anio_financiacion}.`, { spaceAfter: '220' }),
  p('La presente constancia se expide a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('vicerrector'),
].join(''));

// Créditos Capítulo — Proyecto
saveCleanTemplate('Créditos-Capítulo-Proyecto.docx', [
  p('CERTIFICADO DE VERIFICACIÓN DE LOS CRÉDITOS O FINANCIACIÓN DEL CAPÍTULO EN LIBRO RESULTADO DE INVESTIGACIÓN', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Vicerrector de Investigación, Extensión e Innovación de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p(`${MINCIENCIAS_INTRO}, se determinó certificar que el capítulo titulado "{capitulo_titulo}", de autor(es)/autora(s): {autores}, publicado en el libro resultado de investigación "{libro_titulo}" (ISBN: {isbn_completo}), se derivó del proyecto de investigación titulado "{proyecto_nombre}"{#proyecto_codigo} (Código: {proyecto_codigo}){/proyecto_codigo}, financiado por {entidad_financiadora} en el año {anio_financiacion}.`, { spaceAfter: '220' }),
  p('La presente constancia se expide a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('vicerrector'),
].join(''));

// Créditos Capítulo — Editorial Externa
saveCleanTemplate('Créditos-Cap_editorial_extranjera.docx', [
  p('CERTIFICADO DE VERIFICACIÓN DE LOS CRÉDITOS O FINANCIACIÓN DEL CAPÍTULO EN LIBRO RESULTADO DE INVESTIGACIÓN PUBLICADO POR EDITORIAL EXTERNA', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Vicerrector de Investigación, Extensión e Innovación de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p(`${MINCIENCIAS_INTRO}, y una vez revisada la certificación oficial expedida por la editorial externa {editorial}, se determinó certificar que el capítulo titulado "{capitulo_titulo}", de autor(es)/autora(s): {autores}, publicado en el libro resultado de investigación "{libro_titulo}" (ISBN: {isbn_completo}),{#proyecto_nombre} derivado del proyecto "{proyecto_nombre}"{#proyecto_codigo} (Código: {proyecto_codigo}){/proyecto_codigo},{/proyecto_nombre} fue financiado y/o patrocinado por {entidad_financiadora} en el año {anio_financiacion}.`, { spaceAfter: '220' }),
  p('La presente constancia se expide a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('vicerrector'),
].join(''));

// ============================================================================
// 2. CLEAN REBUILD OF PRODUCTS 3 TO 8 (BOTH INTERNO AND EXTERNO!)
// ============================================================================

// Producto 3: Edición de Revistas o Libros (ERL) — Interno & Externo
saveCleanTemplate('Certificado-Edicion-Revista-Libro.docx', [
  p('CERTIFICADO DE EDICIÓN DE REVISTAS O LIBROS CIENTÍFICOS (ERL)', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Jefe del Departamento de Publicaciones de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p('El/la investigador/a {nombre_investigador}, identificado/a con {tipo_documento} No. {numero_documento}, se encuentra formalmente acreditado/a en calidad de {rol_editorial} de la publicación científica titulada "{titulo_publicacion}", identificada con {tipo_codigo}: {codigo_issn_isbn}{#volumen}, volumen/edición: {volumen}{/volumen}{#numero}, número: {numero}{/numero}, publicada en {fecha_publicacion} bajo el Sello Editorial Ediciones Universidad Simón Bolívar.', { spaceAfter: '180' }),
  p('Se expide la presente constancia dando fe de que el ejemplar completo editado se encuentra publicado y disponible con soporte digital en el repositorio institucional o plataforma editorial a través del enlace: {enlace_publicacion}.', { spaceAfter: '220' }),
  p('La presente constancia se expide en la ciudad de Barranquilla, a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('jefe'),
].join(''));

saveCleanTemplate('Certificado-Edicion-Revista-Libro-Externa.docx', [
  p('CERTIFICADO DE VERIFICACIÓN DE EDICIÓN DE REVISTAS O LIBROS CIENTÍFICOS (ERL) — EDITORIAL EXTERNA', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Jefe del Departamento de Publicaciones de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p('Una vez verificada la certificación oficial y la página legal de créditos expedida por la entidad/editorial externa {editorial}, se hace constar que el/la investigador/a {nombre_investigador}, identificado/a con {tipo_documento} No. {numero_documento}, vinculado/a a la Universidad Simón Bolívar, se desempeñó en calidad de {rol_editorial} de la publicación científica titulada "{titulo_publicacion}", identificada con {tipo_codigo}: {codigo_issn_isbn}{#volumen}, volumen/edición: {volumen}{/volumen}{#numero}, número: {numero}{/numero}, publicada en {fecha_publicacion} por {editorial}.', { spaceAfter: '180' }),
  p('El ejemplar completo y sus créditos editoriales verificados se encuentran disponibles para consulta en el enlace: {enlace_publicacion}.', { spaceAfter: '220' }),
  p('La presente constancia se expide en la ciudad de Barranquilla, a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('jefe'),
].join(''));

// Producto 4: Publicación Editorial No Especializada — Interno & Externo
saveCleanTemplate('Certificado-Publicacion-No-Especializada.docx', [
  p('CERTIFICADO DE PUBLICACIÓN EDITORIAL NO ESPECIALIZADA Y CIRCULACIÓN SOCIAL', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Jefe del Departamento de Publicaciones de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p('Se certifica la edición y circulación del producto de apropiación social y divulgación pública de la ciencia en modalidad de {tipo_producto}, titulado "{titulo_publicacion}", de autor(es)/autora(s): {autores}, bajo el Sello Editorial Ediciones Universidad Simón Bolívar{#entidad_aliada} en articulación con {entidad_aliada}{/entidad_aliada}{#proyecto_nombre}, derivado del proyecto de investigación "{proyecto_nombre}"{#proyecto_codigo} (Código: {proyecto_codigo}){/proyecto_codigo}{/proyecto_nombre}.', { spaceAfter: '180' }),
  p('Se deja expresa constancia del cumplimiento de los lineamientos del Modelo de Medición de Minciencias: cuenta con una extensión verificada de {paginas_totales} páginas, dirigida a público no especializado ({publico_objetivo}), con ruta de circulación {ruta_circulacion}{#enfoque_diferencial}, enfoque diferencial ({enfoque_diferencial}){/enfoque_diferencial} y disponibilidad de ejemplar completo en: {url_bonga}.', { spaceAfter: '220' }),
  p('La presente constancia se expide en la ciudad de Barranquilla, a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('jefe'),
].join(''));

saveCleanTemplate('Certificado-Publicacion-No-Especializada-Externa.docx', [
  p('CERTIFICADO DE VERIFICACIÓN DE PUBLICACIÓN EDITORIAL NO ESPECIALIZADA — EDITORIAL EXTERNA', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Jefe del Departamento de Publicaciones de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p('Una vez verificado el soporte oficial expedido por la editorial o entidad externa {editorial}, se valida el producto de divulgación pública de la ciencia en modalidad de {tipo_producto}, titulado "{titulo_publicacion}", de autor(es)/autora(s): {autores}, publicado por {editorial}{#entidad_aliada} en alianza con {entidad_aliada}{/entidad_aliada}{#proyecto_nombre}, derivado del proyecto "{proyecto_nombre}"{#proyecto_codigo} (Código: {proyecto_codigo}){/proyecto_codigo}{/proyecto_nombre}.', { spaceAfter: '180' }),
  p('Se constata el cumplimiento de los criterios de Minciencias: extensión total de {paginas_totales} páginas, orientación a público no especializado ({publico_objetivo}), circulación {ruta_circulacion}{#enfoque_diferencial}, enfoque diferencial ({enfoque_diferencial}){/enfoque_diferencial} y disponibilidad en: {url_bonga}.', { spaceAfter: '220' }),
  p('La presente constancia se expide en la ciudad de Barranquilla, a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('jefe'),
].join(''));

// Producto 5: Libro de Divulgación — Externo (Interno already exists as Aval_LIB_DIV.docx & Certificado-Libro-Divulgacion.docx)
saveCleanTemplate('Certificado-Libro-Divulgacion-Externa.docx', [
  p('CERTIFICADO DE VERIFICACIÓN DE LIBRO DE DIVULGACIÓN PUBLICADO POR EDITORIAL EXTERNA', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Vicerrector de Investigación, Extensión e Innovación de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p(`${MINCIENCIAS_INTRO}, y el certificado expedido por la editorial externa {editorial}, se determinó avalar y certificar como LIBRO DE DIVULGACIÓN DE INVESTIGACIÓN Y/O COMPILACIÓN DE DIVULGACIÓN la obra titulada "{libro_titulo}", de autor(es)/compilador(es): {autores}, identificada con ISBN: {isbn_completo}, publicada por {editorial} en {ciudad}, en el mes de {mes_publicacion} del año {anio_publicacion}{#enlace_repositorio}, disponible en: {enlace_repositorio}{/enlace_repositorio}.`, { spaceAfter: '220' }),
  p('La presente constancia se expide a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('vicerrector'),
].join(''));

// Producto 6: Libro de Formación — Interno (clean) & Externo
saveCleanTemplate('Certificado-Libro-Formacion.docx', [
  p('CERTIFICADO DE VALIDACIÓN DE LIBRO DE FORMACIÓN', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Vicerrector de Investigación, Extensión e Innovación de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p('Una vez revisados los soportes editoriales y curriculares de la obra titulada "{libro_titulo}", de autor(es)/autora(s): {autores}, identificada con ISBN: {isbn_completo}, publicada bajo el Sello Editorial Ediciones Universidad Simón Bolívar en el mes de {mes_publicacion} del año {anio_publicacion}, se valida como LIBRO DE FORMACIÓN de acuerdo con los lineamientos del Modelo de Reconocimiento y Medición de Minciencias.', { spaceAfter: '180' }),
  p('Se certifica su orientación formativo-pedagógica, su arbitraje pedagógico institucional y su adopción curricular en la(s) asignatura(s) o programa(s): {asignaturas_curriculares}{#unidad_academica}, adscrita(s) a {unidad_academica}{/unidad_academica}{#enlace_repositorio}. Disponible en: {enlace_repositorio}{/enlace_repositorio}.', { spaceAfter: '220' }),
  p('La presente constancia se expide a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('vicerrector'),
].join(''));

saveCleanTemplate('Certificado-Libro-Formacion-Externa.docx', [
  p('CERTIFICADO DE VERIFICACIÓN DE LIBRO DE FORMACIÓN PUBLICADO POR EDITORIAL EXTERNA', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Vicerrector de Investigación, Extensión e Innovación de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p('Una vez verificado el certificado de proceso editorial y arbitraje pedagógico expedido por la editorial externa {editorial}, así como los soportes curriculares institucionales, se valida como LIBRO DE FORMACIÓN la obra titulada "{libro_titulo}", de autor(es)/autora(s): {autores}, identificada con ISBN: {isbn_completo}, publicada por {editorial} en el mes de {mes_publicacion} del año {anio_publicacion}.', { spaceAfter: '180' }),
  p('Asimismo, consta su adopción e implementación curricular en la(s) asignatura(s) o programa(s) de la Universidad Simón Bolívar: {asignaturas_curriculares}{#unidad_academica}, adscrita(s) a {unidad_academica}{/unidad_academica}{#enlace_repositorio}. Disponible en: {enlace_repositorio}{/enlace_repositorio}.', { spaceAfter: '220' }),
  p('La presente constancia se expide a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('vicerrector'),
].join(''));

// Producto 7: Manuales y Guías Especializadas — Interno & Externo
saveCleanTemplate('Certificado-Manual-Guia-Especializada.docx', [
  p('CERTIFICADO DE VALIDACIÓN DE MANUALES Y GUÍAS ESPECIALIZADAS', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Vicerrector de Investigación, Extensión e Innovación de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p('Una vez revisados los soportes editoriales de la obra titulada "{titulo_obra}", de autor(es)/autora(s): {autores}, publicada por Ediciones Universidad Simón Bolívar en el mes de {mes_publicacion} del año {anio_publicacion}, con registro ISBN / Depósito Legal: {isbn_deposito}, se valida en la tipología de MANUALES Y GUÍAS ESPECIALIZADAS conforme al Modelo de Medición de Minciencias.', { spaceAfter: '180' }),
  p('Se hace constar que las metodologías, protocolos o procedimientos descritos se derivan directamente del proyecto de investigación "{proyecto_nombre}"{#proyecto_codigo} (Código: {proyecto_codigo}){/proyecto_codigo}{#entidad_financiadora}, financiado/aprobado por {entidad_financiadora}{/entidad_financiadora}{#publico_objetivo}, orientado a la comunidad técnica/beneficiaria: {publico_objetivo}{/publico_objetivo}{#url_bonga}. Disponible en: {url_bonga}{/url_bonga}.', { spaceAfter: '220' }),
  p('La presente constancia se expide a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('vicerrector'),
].join(''));

saveCleanTemplate('Certificado-Manual-Guia-Especializada-Externa.docx', [
  p('CERTIFICADO DE VERIFICACIÓN DE MANUALES Y GUÍAS ESPECIALIZADAS — EDITORIAL EXTERNA', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Vicerrector de Investigación, Extensión e Innovación de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p('Una vez verificado el certificado editorial expedido por la entidad/editorial externa {editorial}, se valida en la tipología de MANUALES Y GUÍAS ESPECIALIZADAS la obra titulada "{titulo_obra}", de autor(es)/autora(s): {autores}, publicada por {editorial} en el mes de {mes_publicacion} del año {anio_publicacion}, con registro ISBN / Depósito Legal: {isbn_deposito}.', { spaceAfter: '180' }),
  p('Se constata que la publicación se deriva del proyecto de investigación "{proyecto_nombre}"{#proyecto_codigo} (Código: {proyecto_codigo}){/proyecto_codigo}{#entidad_financiadora}, financiado/aprobado por {entidad_financiadora}{/entidad_financiadora}{#publico_objetivo}, dirigido a: {publico_objetivo}{/publico_objetivo}{#url_bonga}. Disponible en: {url_bonga}{/url_bonga}.', { spaceAfter: '220' }),
  p('La presente constancia se expide a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('vicerrector'),
].join(''));

// Producto 8: Boletín Divulgativo de Resultado de Investigación — Interno & Externo
saveCleanTemplate('Certificado-Boletin-Divulgativo.docx', [
  p('CERTIFICADO DE BOLETÍN DIVULGATIVO DE RESULTADO DE INVESTIGACIÓN', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Jefe del Departamento de Publicaciones de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p('Se certifica que el boletín divulgativo titulado "{titulo_boletin}", con registro ISSN / código seriado: {identificador_serie}, compila y presenta avances científicos, tecnológicos y académicos derivados de investigación con fines divulgativos bajo el Sello Editorial de la Universidad Simón Bolívar.', { spaceAfter: '180' }),
  p('Se hace constar su periodicidad {periodicidad}, correspondiente a la edición/número {numero} del año {anio_publicacion}, elaborado por {autores}, y disponible en acceso abierto en: {url_bonga}.', { spaceAfter: '220' }),
  p('La presente constancia se expide en la ciudad de Barranquilla, a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('jefe'),
].join(''));

saveCleanTemplate('Certificado-Boletin-Divulgativo-Externa.docx', [
  p('CERTIFICADO DE VERIFICACIÓN DE BOLETÍN DIVULGATIVO DE INVESTIGACIÓN — EDITORIAL EXTERNA', { align: 'center', bold: true, sz: '23', spaceAfter: '240' }),
  p('El suscrito Jefe del Departamento de Publicaciones de la Universidad Simón Bolívar, declara que:', { align: 'center', spaceAfter: '220' }),
  p('Una vez verificada la constancia editorial y el ejemplar oficial emitido por la entidad/editorial externa {editorial}, se valida el boletín divulgativo de resultado de investigación titulado "{titulo_boletin}", identificado con registro ISSN / código seriado: {identificador_serie}, publicado por {editorial}.', { spaceAfter: '180' }),
  p('Se constata su periodicidad {periodicidad}, edición/número {numero} del año {anio_publicacion}, con participación de {autores} (filiación Universidad Simón Bolívar), disponible para consulta pública en: {url_bonga}.', { spaceAfter: '220' }),
  p('La presente constancia se expide en la ciudad de Barranquilla, a los {dia_expedicion} días del mes de {mes_expedicion} del año {anio_expedicion}.', { spaceAfter: '220' }),
  signatureBlock('jefe'),
].join(''));

// ============================================================================
// 3. SANITIZE ALL EXISTING TABLE-BASED TEMPLATES IN-PLACE
//    (Remove numeric garbage 3152775100330 / 2698115750951000, double periods ..,
//     duplicated "se determinó certificar que se determinó certificar", ISBN {cedula}, etc.)
// ============================================================================

for (const file of fs.readdirSync(templatesDir).filter(f => f.endsWith('.docx'))) {
  const fullPath = path.join(templatesDir, file);
  const zip = new PizZip(fs.readFileSync(fullPath));
  const docFile = zip.file('word/document.xml');
  if (!docFile) continue;
  let xml = docFile.asText();
  const orig = xml;

  // Remove stray numeric garbage paragraphs/runs
  xml = xml.replace(/3152775100330/g, '');
  xml = xml.replace(/2698115750951000/g, '');
  xml = xml.replace(/2698115488061000/g, '');

  // Fix duplicated phrase in Créditos-varioscapitulos-usb.docx
  xml = xml.replace(/se determinó certificar que se determinó certificar/g, 'se determinó certificar');

  // Fix double periods at end of expedition line
  xml = xml.replace(/\{anio_expedicion\}\.\./g, '{anio_expedicion}.');
  xml = xml.replace(/<\/w:t><\/w:r><w:r[^>]*><w:rPr>[\s\S]*?<\/w:rPr><w:t>\.\.<\/w:t>/g, '.</w:t>');

  // Fix Declaración de autores ISBN {cedula} and fecha XXX, año XXX
  if (file.toLowerCase().includes('declaraci')) {
    xml = xml.replace(/ISBN \{cedula\}/g, 'ISBN {isbn_digital}');
    xml = xml.replace(/fecha XXX, año XXX/g, '{mes_publicacion} de {anio_publicacion}');
  }

  if (xml !== orig) {
    zip.file('word/document.xml', xml);
    fs.writeFileSync(fullPath, zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }));
    console.log('[Sanitized]', file);
  }
}

console.log('ALL CERTIFICATE TEMPLATES REBUILT & SANITIZED SUCCESSFULLY!');
