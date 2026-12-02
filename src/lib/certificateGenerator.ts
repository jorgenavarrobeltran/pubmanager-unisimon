/**
 * Certificate generator using docxtemplater + dynamic OpenXML QR Code & Digital Signature injection
 * + In-App Structured Preview Extractor + Official Vector PDF Generator (jsPDF + autoTable).
 */
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { saveAs } from 'file-saver';
import { getTemplateById } from './certificateTemplateMap';

export function generateVerificationCode(seedYear?: number): string {
  const year = seedYear || new Date().getFullYear();
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let token = '';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i++) {
      token += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      token += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `USB-${year}-${token}`;
}

function escapeXml(str: string): string {
  return String(str || '').replace(/[<>&'"]/g, (c) => {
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

function decodeXmlEntities(str: string): string {
  return String(str || '')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  if (typeof atob === 'function') {
    const bin = atob(base64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

export function normalizeBongaUrl(raw?: string | null): string {
  const clean = String(raw || '').trim();
  if (!clean || !/^https?:\/\//i.test(clean)) return '';
  return clean
    .replace(/^http:\/\/hdl\.handle\.net\//i, 'https://hdl.handle.net/')
    .replace(/^http:\/\/bonga\.unisimon\.edu\.co\//i, 'https://bonga.unisimon.edu.co/');
}

function normalizeCertificatePlaceholders(
  rawData: Record<string, any>,
  templateOriginType?: string
): Record<string, any> {
  const data: Record<string, any> = { ...rawData };
  const isbnParts = [
    data.isbn_digital ? `${data.isbn_digital} (digital)` : '',
    data.isbn_impreso ? `${data.isbn_impreso} (impreso)` : '',
  ].filter(Boolean);
  if (!data.isbn_completo) {
    data.isbn_completo = isbnParts.join(' / ') || data.isbn_deposito || data.codigo_issn_isbn || 'En registro editorial';
  }
  if (!data.editorial && (data.origin_type === 'interno' || templateOriginType === 'interno')) {
    data.editorial = 'Ediciones Universidad Simón Bolívar';
  }
  if (!data.ciudad && (data.origin_type === 'interno' || templateOriginType === 'interno')) {
    data.ciudad = 'Barranquilla, Colombia';
  }
  if (!data.entidad_financiadora) {
    data.entidad_financiadora =
      data.origin_type === 'externo' ? data.editorial || 'Entidad Externa' : 'Universidad Simón Bolívar';
  }
  if (!data.anio_financiacion) {
    data.anio_financiacion = data.anio_publicacion || String(new Date().getFullYear());
  }

  const resolvedRepoUrl = normalizeBongaUrl(
    data.url_bonga ||
      data.enlace_repositorio ||
      data.repository_url ||
      (typeof data.medio_divulgacion === 'string' && /^https?:\/\//i.test(data.medio_divulgacion)
        ? data.medio_divulgacion
        : '')
  );
  if (resolvedRepoUrl) {
    if (!data.url_bonga) data.url_bonga = resolvedRepoUrl;
    else data.url_bonga = normalizeBongaUrl(data.url_bonga) || data.url_bonga;
    if (!data.enlace_repositorio) data.enlace_repositorio = resolvedRepoUrl;
    if (!data.medio_divulgacion) data.medio_divulgacion = resolvedRepoUrl;
  }
  if (Array.isArray(data.capitulos) && data.capitulos.length > 0) {
    data.capitulos = data.capitulos.map((ch: any, idx: number) => {
      const num = ch.cap_numero || String(idx + 1);
      const pagsRaw = String(ch.paginas || '').trim();
      const cleanPags = !pagsRaw || pagsRaw === 'S/P' || pagsRaw === '---' || pagsRaw === '-'
        ? 'Edición digital'
        : pagsRaw;
      const autoresStr = ch.cap_autores || ch.autores || 'Autor(es) registrado(s)';
      return {
        ...ch,
        cap_numero: num,
        cap_titulo: String(ch.cap_titulo || ch.title || '').replace(/\s+/g, ' ').trim(),
        cap_autores: autoresStr,
        paginas: cleanPags,
        cap_autores_pags: `${autoresStr}${cleanPags !== 'Edición digital' ? ` (Págs. ${cleanPags})` : ''}`,
      };
    });
  }
  const now = new Date();
  const months = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
  ];
  if (!data.dia_expedicion) data.dia_expedicion = String(now.getDate());
  if (!data.mes_expedicion) data.mes_expedicion = months[now.getMonth()];
  if (!data.anio_expedicion) data.anio_expedicion = String(now.getFullYear());
  return data;
}

/**
 * Automatically injects a clickable institutional repository reference paragraph
 * into any certificate when `url_bonga` / `enlace_repositorio` is available and
 * the Word template did not already render the link in its body text.
 */
function injectBongaLinkIfMissing(zip: PizZip, rawRepoUrl?: string): void {
  const repoUrl = normalizeBongaUrl(rawRepoUrl);
  if (!repoUrl) return;

  const docFile = zip.file('word/document.xml');
  if (!docFile) return;
  let docXml = docFile.asText();

  const plainText = decodeXmlEntities(
    (docXml.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) || [])
      .map((t) => t.replace(/<[^>]+>/g, ''))
      .join('')
  );
  const bareTarget = repoUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  if (plainText.includes(repoUrl) || (bareTarget.length > 8 && plainText.includes(bareTarget))) {
    return;
  }

  const isBongaHandle = /bonga\.unisimon\.edu\.co|20\.500\.12442/i.test(repoUrl);
  const prefixLabel = isBongaHandle
    ? 'Disponible para consulta pública en el Repositorio Institucional Bonga: '
    : 'Enlace oficial de consulta en repositorio: ';

  const relId = 'rIdBongaLink97';
  const relsFile = zip.file('word/_rels/document.xml.rels');
  let hasRel = false;
  if (relsFile) {
    let relsXml = relsFile.asText();
    if (!relsXml.includes(`Id="${relId}"`)) {
      relsXml = relsXml.replace(
        '</Relationships>',
        `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(repoUrl)}" TargetMode="External"/></Relationships>`
      );
      zip.file('word/_rels/document.xml.rels', relsXml);
    }
    hasRel = true;
  }

  const linkRunXml =
    `<w:r><w:rPr><w:rFonts w:ascii="Roboto" w:hAnsi="Roboto"/><w:color w:val="09843B"/><w:u w:val="single"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr>` +
    `<w:t xml:space="preserve">${escapeXml(repoUrl)}</w:t></w:r>`;

  const bongaParaXml =
    `<w:p><w:pPr><w:jc w:val="both"/><w:spacing w:before="80" w:after="100" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Roboto" w:hAnsi="Roboto"/><w:b/><w:bCs/><w:color w:val="1E293B"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr>` +
    `<w:t xml:space="preserve">${escapeXml(prefixLabel)}</w:t></w:r>` +
    (hasRel
      ? `<w:hyperlink r:id="${relId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${linkRunXml}</w:hyperlink>`
      : linkRunXml) +
    `</w:p>`;

  const expParaRegex = /<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?(?:constancia se expide|se firma y expide|se firma en|dado en barranquilla)(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/i;
  if (expParaRegex.test(docXml)) {
    docXml = docXml.replace(expParaRegex, (m) => `${bongaParaXml}${m}`);
  } else {
    const lineParaRegex = /<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?_{8,}(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/;
    if (lineParaRegex.test(docXml)) {
      docXml = docXml.replace(lineParaRegex, (m) => `${bongaParaXml}${m}`);
    }
  }
  zip.file('word/document.xml', docXml);
}

/**
 * Automatically injects a structured OpenXML table of chapters & authors per chapter
 * into any book/editorial certificate when `capitulos` is provided and the template
 * did not already render a `{#capitulos}` loop table.
 */
function injectChaptersTableIfMissing(
  zip: PizZip,
  rawTemplateXml: string,
  capitulos?: Array<{ cap_numero?: string; cap_titulo?: string; cap_autores?: string; paginas?: string }>
): void {
  if (!Array.isArray(capitulos) || capitulos.length === 0) return;
  // Skip if template natively rendered {#capitulos} loop
  if (rawTemplateXml.includes('{#capitulos}')) return;

  const docFile = zip.file('word/document.xml');
  if (!docFile) return;
  let docXml = docFile.asText();

  const hasExplicitPages = capitulos.some(
    (c) => c.paginas && c.paginas !== 'Edición digital' && c.paginas !== 'S/P'
  );

  const headingXml =
    `<w:p><w:pPr><w:keepNext/><w:spacing w:before="140" w:after="60" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Roboto" w:hAnsi="Roboto"/><w:b/><w:bCs/><w:color w:val="064E27"/><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr>` +
    `<w:t xml:space="preserve">${escapeXml(`RELACIÓN DE CAPÍTULOS Y AUTORES POR CAPÍTULO (${capitulos.length} CAPÍTULOS REGISTRADOS)`)}</w:t></w:r></w:p>`;

  const gridXml = hasExplicitPages
    ? `<w:tblGrid><w:gridCol w:w="680"/><w:gridCol w:w="4520"/><w:gridCol w:w="2920"/><w:gridCol w:w="1100"/></w:tblGrid>`
    : `<w:tblGrid><w:gridCol w:w="720"/><w:gridCol w:w="5100"/><w:gridCol w:w="3400"/></w:tblGrid>`;

  const headerCells = [
    { w: hasExplicitPages ? 680 : 720, t: 'Cap.' },
    { w: hasExplicitPages ? 4520 : 5100, t: 'Título del Capítulo' },
    { w: hasExplicitPages ? 2920 : 3400, t: 'Autor(es) / Autora(s) del Capítulo' },
    ...(hasExplicitPages ? [{ w: 1100, t: 'Páginas' }] : []),
  ]
    .map(
      (col) =>
        `<w:tc><w:tcPr><w:tcW w:w="${col.w}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="064E27"/><w:vAlign w:val="center"/></w:tcPr>` +
        `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="20" w:after="20"/></w:pPr>` +
        `<w:r><w:rPr><w:rFonts w:ascii="Roboto" w:hAnsi="Roboto"/><w:b/><w:color w:val="FFFFFF"/><w:sz w:val="17"/><w:szCs w:val="17"/></w:rPr><w:t>${escapeXml(col.t)}</w:t></w:r></w:p></w:tc>`
    )
    .join('');

  const bodyRowsXml = capitulos
    .map((ch, idx) => {
      const fill = idx % 2 === 0 ? 'F8FAFC' : 'FFFFFF';
      const num = ch.cap_numero || String(idx + 1);
      const cells = [
        { w: hasExplicitPages ? 680 : 720, t: num, jc: 'center', bold: true },
        { w: hasExplicitPages ? 4520 : 5100, t: ch.cap_titulo || '', jc: 'both', bold: false },
        { w: hasExplicitPages ? 2920 : 3400, t: ch.cap_autores || '', jc: 'left', bold: false },
        ...(hasExplicitPages ? [{ w: 1100, t: ch.paginas || '', jc: 'center', bold: false }] : []),
      ]
        .map(
          (c) =>
            `<w:tc><w:tcPr><w:tcW w:w="${c.w}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/><w:vAlign w:val="center"/></w:tcPr>` +
            `<w:p><w:pPr><w:jc w:val="${c.jc}"/><w:spacing w:before="15" w:after="15" w:line="220" w:lineRule="auto"/></w:pPr>` +
            `<w:r><w:rPr><w:rFonts w:ascii="Roboto" w:hAnsi="Roboto"/>${c.bold ? '<w:b/>' : ''}<w:color w:val="1E293B"/><w:sz w:val="17"/><w:szCs w:val="17"/></w:rPr><w:t xml:space="preserve">${escapeXml(c.t)}</w:t></w:r></w:p></w:tc>`
        )
        .join('');
      return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells}</w:tr>`;
    })
    .join('');

  const tableXml =
    headingXml +
    `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>` +
    `<w:tblBorders>` +
      `<w:top w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>` +
      `<w:left w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>` +
      `<w:bottom w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>` +
      `<w:right w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>` +
      `<w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>` +
      `<w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>` +
    `</w:tblBorders>` +
    `<w:tblCellMar><w:top w:w="45" w:type="dxa"/><w:left w:w="85" w:type="dxa"/><w:bottom w:w="45" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tblCellMar>` +
    `</w:tblPr>${gridXml}<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${headerCells}</w:tr>${bodyRowsXml}</w:tbl>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="80"/></w:pPr></w:p>`;

  const expParaRegex = /<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?(?:constancia se expide|se firma y expide|se firma en|dado en barranquilla)(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/i;
  if (expParaRegex.test(docXml)) {
    docXml = docXml.replace(expParaRegex, (m) => `${tableXml}${m}`);
  } else {
    const lineParaRegex = /<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?_{8,}(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/;
    if (lineParaRegex.test(docXml)) {
      docXml = docXml.replace(lineParaRegex, (m) => `${tableXml}${m}`);
    }
  }
  zip.file('word/document.xml', docXml);
}

async function injectSignatureIntoDocx(zip: PizZip, signatureDataUrl: string): Promise<void> {
  const sigBytes = dataUrlToUint8Array(signatureDataUrl);
  zip.file('word/media/firma_vicerrector.png', sigBytes);

  const ctFile = zip.file('[Content_Types].xml');
  if (ctFile) {
    let ctXml = ctFile.asText();
    if (!/Extension="png"/i.test(ctXml)) {
      ctXml = ctXml.replace('</Types>', '<Default Extension="png" ContentType="image/png"/></Types>');
      zip.file('[Content_Types].xml', ctXml);
    }
  }

  const relId = 'rIdVicerrectorSig98';
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile) {
    let relsXml = relsFile.asText();
    if (!relsXml.includes(`Id="${relId}"`)) {
      relsXml = relsXml.replace(
        '</Relationships>',
        `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/firma_vicerrector.png"/></Relationships>`
      );
      zip.file('word/_rels/document.xml.rels', relsXml);
    }
  }

  // Exact aspect ratio 1000:311 (~5.1 cm wide x 1.58 cm high) centered right above the signature line
  const cx = 1836000;
  const cy = 571000;
  const sigDrawingXml =
    `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="120" w:after="0"/></w:pPr>` +
    `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">` +
    `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:docPr id="9801" name="Firma Vicerrector"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="9802" name="firma_vicerrector.png"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${relId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;

  const docFile = zip.file('word/document.xml');
  if (docFile) {
    let docXml = docFile.asText();
    // Insert right before the paragraph containing ____________
    const lineParaRegex = /<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?_{8,}(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/;
    if (lineParaRegex.test(docXml)) {
      docXml = docXml.replace(lineParaRegex, (match) => `${sigDrawingXml}${match}`);
    } else {
      const nameRegex = /<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?LUIS EDUARDO ORTIZ(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/i;
      if (nameRegex.test(docXml)) {
        docXml = docXml.replace(nameRegex, (match) => `${sigDrawingXml}${match}`);
      }
    }
    zip.file('word/document.xml', docXml);
  }
}

async function injectQrVerificationBlockIntoDocx(
  zip: PizZip,
  opts: {
    verificationCode: string;
    verificationUrl: string;
    consecutiveLabel: string;
  }
): Promise<string> {
  const qrDataUrl = await QRCode.toDataURL(opts.verificationUrl, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 220,
    color: { dark: '#111827', light: '#FFFFFF' },
  });
  const qrBytes = dataUrlToUint8Array(qrDataUrl);

  zip.file('word/media/qr_verify.png', qrBytes);

  const ctFile = zip.file('[Content_Types].xml');
  if (ctFile) {
    let ctXml = ctFile.asText();
    if (!/Extension="png"/i.test(ctXml)) {
      ctXml = ctXml.replace('</Types>', '<Default Extension="png" ContentType="image/png"/></Types>');
      zip.file('[Content_Types].xml', ctXml);
    }
  }

  const relId = 'rIdQrVerify99';
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile) {
    let relsXml = relsFile.asText();
    if (!relsXml.includes(`Id="${relId}"`)) {
      relsXml = relsXml.replace(
        '</Relationships>',
        `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/qr_verify.png"/></Relationships>`
      );
      zip.file('word/_rels/document.xml.rels', relsXml);
    }
  }

  const emuSize = 630000;
  const qrDrawingXml = `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${emuSize}" cy="${emuSize}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="9901" name="QR Verificacion USB"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="9902" name="qr_verify.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emuSize}" cy="${emuSize}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;

  const verificationTableXml =
    `<w:p><w:pPr><w:spacing w:before="140" w:after="40"/></w:pPr></w:p>` +
    `<w:tbl>` +
      `<w:tblPr>` +
        `<w:tblW w:w="5000" w:type="pct"/>` +
        `<w:tblBorders>` +
          `<w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>` +
          `<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
        `</w:tblBorders>` +
        `<w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="60" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar>` +
      `</w:tblPr>` +
      `<w:tblGrid><w:gridCol w:w="1350"/><w:gridCol w:w="7488"/></w:tblGrid>` +
      `<w:tr>` +
        `<w:tc><w:tcPr><w:tcW w:w="1350" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>` +
          `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="20" w:after="20"/></w:pPr><w:r>${qrDrawingXml}</w:r></w:p>` +
        `</w:tc>` +
        `<w:tc><w:tcPr><w:tcW w:w="7488" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>` +
          `<w:p><w:pPr><w:spacing w:before="20" w:after="30" w:line="220" w:lineRule="auto"/></w:pPr>` +
            `<w:r><w:rPr><w:rFonts w:ascii="Roboto" w:hAnsi="Roboto"/><w:b/><w:color w:val="09843B"/><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr><w:t xml:space="preserve">VERIFICACIÓN DE AUTENTICIDAD DIGITAL — UNIVERSIDAD SIMÓN BOLÍVAR</w:t></w:r>` +
          `</w:p>` +
          `<w:p><w:pPr><w:spacing w:before="0" w:after="25" w:line="220" w:lineRule="auto"/></w:pPr>` +
            `<w:r><w:rPr><w:rFonts w:ascii="Roboto" w:hAnsi="Roboto"/><w:b/><w:color w:val="1F2937"/><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr><w:t xml:space="preserve">${escapeXml(`Consecutivo: ${opts.consecutiveLabel}   |   Código QR: ${opts.verificationCode}`)}</w:t></w:r>` +
          `</w:p>` +
          `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="220" w:lineRule="auto"/></w:pPr>` +
            `<w:r><w:rPr><w:rFonts w:ascii="Roboto" w:hAnsi="Roboto"/><w:color w:val="4B5563"/><w:sz w:val="15"/><w:szCs w:val="15"/></w:rPr><w:t xml:space="preserve">${escapeXml(`Valide este documento escaneando el código QR o consultando: ${opts.verificationUrl}`)}</w:t></w:r>` +
          `</w:p>` +
        `</w:tc>` +
      `</w:tr>` +
    `</w:tbl>`;

  const docFile = zip.file('word/document.xml');
  if (docFile) {
    let docXml = docFile.asText();
    const sectIdx = docXml.lastIndexOf('<w:sectPr');
    if (sectIdx !== -1) {
      docXml = docXml.slice(0, sectIdx) + verificationTableXml + docXml.slice(sectIdx);
    } else {
      docXml = docXml.replace('</w:body>', `${verificationTableXml}</w:body>`);
    }
    zip.file('word/document.xml', docXml);
  }

  return qrDataUrl;
}

export interface RenderedDocBlock {
  type: 'paragraph' | 'table';
  text?: string;
  align?: 'center' | 'justify' | 'left';
  bold?: boolean;
  rows?: string[][];
}

export interface RenderedCertificateStructure {
  success: boolean;
  error?: string;
  title: string;
  bodyBlocks: RenderedDocBlock[];
  expeditionLine: string;
  signerLines: string[];
  verificationCode: string;
  verificationUrl: string;
  qrDataUrl: string;
  consecutiveLabel: string;
  templateLabel: string;
  errorDetail?: string;
}

/**
 * Renders the exact .docx template in memory (zero file download) so Lizyany / Admin
 * can read the 100% real text, tables, expedition date, and QR right inside the app.
 */
export async function extractRenderedCertificateStructure(
  templateId: string,
  rawData: Record<string, any>,
  consecutiveNumber?: number | string,
  baseOrigin?: string
): Promise<RenderedCertificateStructure> {
  const template = getTemplateById(templateId);
  if (!template) {
    return {
      success: false,
      error: `Plantilla "${templateId}" no encontrada`,
      title: '',
      bodyBlocks: [],
      expeditionLine: '',
      signerLines: [],
      verificationCode: '',
      verificationUrl: '',
      qrDataUrl: '',
      consecutiveLabel: '',
      templateLabel: '',
    };
  }

  try {
    const response = await fetch(`/templates/${encodeURIComponent(template.templateFile)}`);
    if (!response.ok) {
      throw new Error(`No se pudo cargar /templates/${template.templateFile}`);
    }
    const zip = new PizZip(await response.arrayBuffer());
    const rawTemplateXml = zip.file('word/document.xml')?.asText() || '';
    const data = normalizeCertificatePlaceholders(rawData, template.originType);

    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: () => '',
    });
    doc.render(data);

    injectBongaLinkIfMissing(doc.getZip(), data.url_bonga || data.enlace_repositorio);
    injectChaptersTableIfMissing(doc.getZip(), rawTemplateXml, data.capitulos);

    const docXml = doc.getZip().file('word/document.xml')?.asText() || '';
    const bodyMatch = docXml.match(/<w:body>([\s\S]*?)<\/w:body>/);
    const bodyXml = bodyMatch ? bodyMatch[1] : docXml;

    // Tokenize top-level <w:p> and <w:tbl> in exact document order
    const tokenRegex = /<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>/g;
    const rawTokens = bodyXml.match(tokenRegex) || [];

    let title = '';
    const bodyBlocks: RenderedDocBlock[] = [];
    let expeditionLine = '';
    const signerLines: string[] = [];
    let reachedSignatureZone = false;

    for (const tok of rawTokens) {
      if (tok.startsWith('<w:tbl')) {
        const trMatches = tok.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || [];
        const rows: string[][] = [];
        for (const tr of trMatches) {
          const tcMatches = tr.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || [];
          const cells = tcMatches.map((tc) => {
            const pTexts = (tc.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [])
              .map((p) =>
                decodeXmlEntities(
                  (p.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) || [])
                    .map((t) => t.replace(/<[^>]+>/g, ''))
                    .join('')
                ).trim()
              )
              .filter(Boolean);
            return pTexts.join('\n');
          });
          if (cells.some(Boolean)) rows.push(cells);
        }
        if (rows.length > 0) {
          bodyBlocks.push({ type: 'table', rows });
        }
      } else {
        const text = decodeXmlEntities(
          (tok.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) || [])
            .map((t) => t.replace(/<[^>]+>/g, ''))
            .join('')
        )
          .replace(/\s+\.\s*$/, '.')
          .replace(/\s+/g, ' ')
          .trim();

        if (!text) continue;

        if (/^_{5,}/.test(text)) {
          reachedSignatureZone = true;
          continue;
        }
        if (reachedSignatureZone) {
          signerLines.push(text);
          continue;
        }
        if (/constancia se expide|se firma en|dado en barranquilla/i.test(text)) {
          expeditionLine = text;
          continue;
        }
        const isCentered = /w:jc\s+w:val="center"/i.test(tok);
        const isBold = /<w:b\b(?![^>]*w:val="0")/i.test(tok);

        if (!title && (isBold || isCentered || text === text.toUpperCase())) {
          title = text;
          continue;
        }

        bodyBlocks.push({
          type: 'paragraph',
          text,
          align: isCentered ? 'center' : 'justify',
          bold: isBold && text.length < 140,
        });
      }
    }

    if (signerLines.length === 0) {
      signerLines.push(
        'LUIS EDUARDO ORTIZ OSPINO',
        'C.C. 72.002.980',
        'Vicerrector de Investigación, Extensión e Innovación',
        'Universidad Simón Bolívar'
      );
    }

    const verificationCode: string =
      data.verification_code ||
      generateVerificationCode(Number(data.anio_expedicion) || new Date().getFullYear());

    const browserOrigin =
      typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
    const origin =
      baseOrigin ||
      (process.env.NEXT_PUBLIC_APP_URL && (!browserOrigin || browserOrigin.includes('localhost') || browserOrigin.includes('127.0.0.1'))
        ? process.env.NEXT_PUBLIC_APP_URL
        : browserOrigin || process.env.NEXT_PUBLIC_APP_URL || 'https://pubmanager-unisimon.vercel.app');

    const verificationUrl = `${origin.replace(/\/$/, '')}/verificar/${encodeURIComponent(verificationCode)}`;
    const qrDataUrl = await QRCode.toDataURL(verificationUrl, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 220,
      color: { dark: '#111827', light: '#FFFFFF' },
    });

    const consecutiveLabel = String(consecutiveNumber ?? data.consecutive_number ?? 'S/N');

    return {
      success: true,
      title,
      bodyBlocks,
      expeditionLine,
      signerLines,
      verificationCode,
      verificationUrl,
      qrDataUrl,
      consecutiveLabel,
      templateLabel: template.label,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Error procesando vista previa del certificado',
      title: '',
      bodyBlocks: [],
      expeditionLine: '',
      signerLines: [],
      verificationCode: '',
      verificationUrl: '',
      qrDataUrl: '',
      consecutiveLabel: '',
      templateLabel: template.label,
    };
  }
}

async function fetchPublicAssetAsDataUrl(assetPath: string): Promise<string | null> {
  try {
    const res = await fetch(assetPath);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Generates BOTH the official non-editable Signed PDF (vector Letter size with USB letterhead,
 * green institutional border, exact table/paragraphs, Vicerrector transparent signature, QR & footer)
 * AND the signed .docx archive in memory for immediate publishing to Supabase Storage!
 */
export async function buildSignedCertificatePdfAndDocx(params: {
  templateId: string;
  rawData: Record<string, any>;
  consecutiveNumber?: number | string;
  signatureDataUrl?: string;
  baseOrigin?: string;
}): Promise<{
  success: boolean;
  error?: string;
  pdfBlob?: Blob;
  docxBlob?: Blob;
  verificationCode?: string;
  verificationUrl?: string;
}> {
  const { templateId, rawData, consecutiveNumber, signatureDataUrl, baseOrigin } = params;

  const structure = await extractRenderedCertificateStructure(
    templateId,
    rawData,
    consecutiveNumber,
    baseOrigin
  );
  if (!structure.success) {
    return { success: false, error: structure.error };
  }

  // 1. Generate Signed DOCX with embedded signature + QR
  const signedDocxRes = await generateCertificate(
    templateId,
    { ...rawData, verification_code: structure.verificationCode },
    consecutiveNumber,
    { autoDownload: false, baseOrigin, signatureDataUrl }
  );

  // 2. Load Full-Page Institutional Membrete Background (/downloads/header_image1.jpeg is 1699x2199 full-page US Letter!)
  const fullLetterheadDataUrl = await fetchPublicAssetAsDataUrl('/downloads/header_image1.jpeg');

  // 3. Build US Letter PDF (215.9mm x 279.4mm) with full-bleed official Membrete USB background
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageW = 215.9;
  const pageH = 279.4;
  const marginX = 20;
  const contentW = pageW - marginX * 2;

  const drawFrameAndHeaderFooter = () => {
    if (fullLetterheadDataUrl) {
      pdf.addImage(fullLetterheadDataUrl, 'JPEG', 0, 0, pageW, pageH);
    } else {
      pdf.setDrawColor(9, 132, 59);
      pdf.setLineWidth(0.55);
      pdf.roundedRect(7.5, 7.5, pageW - 15, pageH - 15, 2.5, 2.5, 'S');
    }
  };

  drawFrameAndHeaderFooter();
  let curY = 43;

  // Title
  if (structure.title) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11.5);
    pdf.setTextColor(15, 23, 42);
    const titleLines = pdf.splitTextToSize(structure.title, contentW - 8);
    pdf.text(titleLines, pageW / 2, curY, { align: 'center' });
    curY += titleLines.length * 5.2 + 5;
  }

  // Body blocks (paragraphs & tables)
  for (const blk of structure.bodyBlocks) {
    if (curY > 218) {
      pdf.addPage('letter', 'portrait');
      drawFrameAndHeaderFooter();
      curY = 42;
    }

    if (blk.type === 'paragraph' && blk.text) {
      const urlMatch = blk.text.match(/(https?:\/\/[^\s)]+)/i);
      const isBongaLine = /Repositorio Institucional Bonga|Enlace oficial de consulta/i.test(blk.text);
      pdf.setFont('helvetica', blk.bold ? 'bold' : 'normal');
      pdf.setFontSize(10);
      if (isBongaLine) {
        pdf.setTextColor(9, 132, 59);
      } else {
        pdf.setTextColor(25, 33, 44);
      }
      const lines = pdf.splitTextToSize(blk.text, contentW);
      if (blk.align === 'center') {
        pdf.text(lines, pageW / 2, curY, { align: 'center' });
      } else {
        pdf.text(lines, marginX, curY, {
          maxWidth: contentW,
          align: urlMatch ? 'left' : 'justify',
        });
      }
      const blockHeight = lines.length * 4.7;
      if (urlMatch) {
        pdf.link(marginX, curY - 3.6, contentW, blockHeight + 1.5, { url: urlMatch[1] });
      }
      curY += blockHeight + 3.5;
    } else if (blk.type === 'table' && blk.rows && blk.rows.length > 0) {
      const colCount = Math.max(...blk.rows.map((r) => r.length));
      const hasHeaderRow = blk.rows.length > 1 && colCount >= 3;
      const h0 = String(blk.rows[0]?.[0] || '').trim().toLowerCase();
      const h1 = String(blk.rows[0]?.[1] || '').trim().toLowerCase();
      const isCol0Number = /^(cap\.?|no\.?|#|n[°ºo]\.?)$/i.test(h0);
      const isCol0Author = h0.includes('autor') && (h1.includes('titulo') || h1.includes('título') || h1.includes('cap'));

      const resolvedColStyles: Record<number, any> =
        colCount === 2
          ? {
              0: { fontStyle: 'bold', cellWidth: 52, halign: 'left', fillColor: [241, 245, 249] },
              1: { cellWidth: contentW - 52, halign: 'left' },
            }
          : colCount === 3 && isCol0Number
            ? {
                0: { fontStyle: 'bold', cellWidth: 14, halign: 'center' },
                1: { cellWidth: 92, halign: 'left' },
                2: { cellWidth: contentW - 106, halign: 'left' },
              }
            : colCount === 3 && isCol0Author
              ? {
                  0: { cellWidth: 61.5, halign: 'left' },
                  1: { cellWidth: 88.4, halign: 'left' },
                  2: { cellWidth: contentW - 149.9, halign: 'center' },
                }
              : colCount === 3
                ? {
                    0: { cellWidth: 88.4, halign: 'left' },
                    1: { cellWidth: 61.5, halign: 'left' },
                    2: { cellWidth: contentW - 149.9, halign: 'center' },
                  }
                : colCount === 4
                  ? {
                      0: { fontStyle: 'bold', cellWidth: 14, halign: 'center' },
                      1: { cellWidth: 81, halign: 'left' },
                      2: { cellWidth: 58, halign: 'left' },
                      3: { cellWidth: contentW - 153, halign: 'center' },
                    }
                  : {};

      let lastDrawnPage = pdf.getNumberOfPages();
      autoTable(pdf, {
        startY: curY,
        margin: { left: marginX, right: marginX, top: 42, bottom: 42 },
        head: hasHeaderRow ? [blk.rows[0]] : undefined,
        body: hasHeaderRow ? blk.rows.slice(1) : blk.rows,
        theme: 'plain',
        headStyles: {
          font: 'helvetica',
          fontStyle: 'bold',
          fontSize: 8.5,
          fillColor: [6, 78, 39],
          textColor: [255, 255, 255],
          halign: 'center',
          cellPadding: 2.2,
          lineColor: [148, 163, 184],
          lineWidth: 0.25,
        },
        styles: {
          font: 'helvetica',
          fontSize: 8.4,
          cellPadding: 2.0,
          textColor: [20, 28, 38],
          lineColor: [155, 168, 182],
          lineWidth: 0.25,
          valign: 'middle',
        },
        alternateRowStyles: hasHeaderRow ? { fillColor: [248, 250, 252] } : undefined,
        columnStyles: resolvedColStyles,
        willDrawPage: (hookData) => {
          if (hookData.pageNumber > lastDrawnPage) {
            drawFrameAndHeaderFooter();
            lastDrawnPage = hookData.pageNumber;
          }
        },
      });
      curY = ((pdf as any).lastAutoTable?.finalY || curY + 25) + 5.5;
    }
  }

  // Expedition line
  if (structure.expeditionLine) {
    if (curY > 222) {
      pdf.addPage('letter', 'portrait');
      drawFrameAndHeaderFooter();
      curY = 42;
    }
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.8);
    pdf.setTextColor(25, 33, 44);
    const expLines = pdf.splitTextToSize(structure.expeditionLine, contentW);
    pdf.text(expLines, marginX, curY);
    curY += expLines.length * 4.6 + 4;
  }

  // Ensure enough vertical room for Signature + Signer lines + QR before footer
  if (curY > 202) {
    pdf.addPage('letter', 'portrait');
    drawFrameAndHeaderFooter();
    curY = 55;
  } else {
    curY = Math.max(curY + 2, 184);
  }

  // Stamp Vicerrector Transparent PNG Signature right over the line!
  const sigW = 52;
  const sigH = 16.2; // 1000:311 exact aspect ratio
  if (signatureDataUrl) {
    pdf.addImage(signatureDataUrl, 'PNG', (pageW - sigW) / 2, curY, sigW, sigH);
  }
  const lineY = curY + sigH - 0.8;
  pdf.setDrawColor(30, 41, 59);
  pdf.setLineWidth(0.35);
  pdf.line((pageW - 68) / 2, lineY, (pageW + 68) / 2, lineY);

  let sigTextY = lineY + 4.3;
  structure.signerLines.forEach((line, idx) => {
    pdf.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
    pdf.setFontSize(idx === 0 ? 9.8 : 9);
    pdf.setTextColor(15, 23, 42);
    pdf.text(line, pageW / 2, sigTextY, { align: 'center' });
    sigTextY += 4.1;
  });

  // QR Verification Box right above the built-in footer of header_image1.jpeg
  const qrBoxY = pageH - 46.5;
  pdf.setDrawColor(203, 213, 225);
  pdf.setLineWidth(0.25);
  pdf.line(marginX, qrBoxY - 1.5, pageW - marginX, qrBoxY - 1.5);

  if (structure.qrDataUrl) {
    pdf.addImage(structure.qrDataUrl, 'PNG', marginX, qrBoxY, 16, 16);
  }
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(9, 132, 59);
  pdf.text(
    'VERIFICACIÓN DE AUTENTICIDAD DIGITAL — UNIVERSIDAD SIMÓN BOLÍVAR',
    marginX + 19,
    qrBoxY + 4.2
  );
  pdf.setTextColor(30, 41, 59);
  pdf.text(
    `Consecutivo: ${structure.consecutiveLabel}   |   Código QR: ${structure.verificationCode}`,
    marginX + 19,
    qrBoxY + 8.6
  );
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(71, 85, 105);
  pdf.text(
    `Valide este certificado escaneando el código QR o en: ${structure.verificationUrl}`,
    marginX + 19,
    qrBoxY + 12.8
  );

  const pdfBlob = pdf.output('blob');

  return {
    success: true,
    pdfBlob,
    docxBlob: signedDocxRes.blob,
    verificationCode: structure.verificationCode,
    verificationUrl: structure.verificationUrl,
  };
}

export interface GenerateCertificateResult {
  success: boolean;
  fileName: string;
  blob?: Blob;
  verificationCode?: string;
  verificationUrl?: string;
  error?: string;
}

/**
 * Generate a certificate .docx file from a template and data, embedding QR verification
 * (and optional digital signature PNG when provided).
 */
export async function generateCertificate(
  templateId: string,
  rawData: Record<string, any>,
  consecutiveNumber?: number | string,
  options?: { autoDownload?: boolean; baseOrigin?: string; signatureDataUrl?: string }
): Promise<GenerateCertificateResult> {
  const template = getTemplateById(templateId);
  if (!template) {
    return { success: false, fileName: '', error: `Plantilla "${templateId}" no encontrada` };
  }

  const autoDownload = options?.autoDownload !== false;

  try {
    const response = await fetch(`/templates/${encodeURIComponent(template.templateFile)}`);
    if (!response.ok) {
      return {
        success: false,
        fileName: '',
        error: `No se pudo cargar la plantilla: ${template.templateFile}`,
      };
    }

    const arrayBuffer = await response.arrayBuffer();
    const zip = new PizZip(arrayBuffer);
    const rawTemplateXml = zip.file('word/document.xml')?.asText() || '';
    const data = normalizeCertificatePlaceholders(rawData, template.originType);

    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: () => '',
    });

    doc.render(data);

    injectBongaLinkIfMissing(doc.getZip(), data.url_bonga || data.enlace_repositorio);
    injectChaptersTableIfMissing(doc.getZip(), rawTemplateXml, data.capitulos);

    const verificationCode: string =
      data.verification_code ||
      generateVerificationCode(Number(data.anio_expedicion) || new Date().getFullYear());

    const browserOrigin =
      typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
    const origin =
      options?.baseOrigin ||
      (process.env.NEXT_PUBLIC_APP_URL && (!browserOrigin || browserOrigin.includes('localhost') || browserOrigin.includes('127.0.0.1'))
        ? process.env.NEXT_PUBLIC_APP_URL
        : browserOrigin || process.env.NEXT_PUBLIC_APP_URL || 'https://pubmanager-unisimon.vercel.app');

    const verificationUrl = `${origin.replace(/\/$/, '')}/verificar/${encodeURIComponent(verificationCode)}`;
    const certNum = consecutiveNumber ?? data.consecutive_number ?? 'S/N';

    if (options?.signatureDataUrl) {
      await injectSignatureIntoDocx(doc.getZip(), options.signatureDataUrl);
    }

    await injectQrVerificationBlockIntoDocx(doc.getZip(), {
      verificationCode,
      verificationUrl,
      consecutiveLabel: String(certNum),
    });

    const output = doc.getZip().generate({
      type: 'blob',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      compression: 'DEFLATE',
    });

    const numPrefix = certNum && certNum !== 'S/N' ? `${certNum}-` : '';
    const dateStr = new Date().toISOString().slice(0, 10);
    const cleanName = template.label
      .replace(/[^a-zA-ZáéíóúñÁÉÍÓÚÑ0-9\s]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 55);
    const recipientName = (data.nombre_autor || data.nombre_investigador || data.autores || '')
      .split(',')[0]
      .trim()
      .replace(/[\n\r]+/g, '')
      .replace(/[^a-zA-ZáéíóúñÁÉÍÓÚÑ0-9\s]/g, '')
      .replace(/\s+/g, '-')
      .slice(0, 35);
    const fileName = `${numPrefix}${cleanName}${recipientName ? '-' + recipientName : ''}-${dateStr}.docx`;

    if (autoDownload) {
      saveAs(output, fileName);
    }

    return {
      success: true,
      fileName,
      blob: output,
      verificationCode,
      verificationUrl,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido';
    console.error('Error generating certificate:', error);
    return { success: false, fileName: '', error: message };
  }
}

export function getCertificatePreview(
  templateId: string,
  data: Record<string, string>
): { label: string; value: string }[] {
  const template = getTemplateById(templateId);
  if (!template) return [];

  return template.fields
    .filter((field) => data[field.key])
    .map((field) => ({
      label: field.label,
      value: data[field.key],
    }));
}
