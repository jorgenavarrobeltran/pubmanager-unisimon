/**
 * Certificate generator using docxtemplater + dynamic OpenXML QR Code injection.
 * Loads a .docx template from /public/templates/, replaces placeholders,
 * embeds an official verification QR Code at the bottom of the document,
 * and returns both the Blob (for Supabase Storage upload) and optional auto-download.
 */
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import QRCode from 'qrcode';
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
  return String(str || '').replace(/[<>&'"]/g, c => {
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

async function injectQrVerificationBlockIntoDocx(
  zip: PizZip,
  opts: {
    verificationCode: string;
    verificationUrl: string;
    consecutiveLabel: string;
  }
): Promise<void> {
  const qrDataUrl = await QRCode.toDataURL(opts.verificationUrl, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 220,
    color: { dark: '#111827', light: '#FFFFFF' },
  });
  const qrBytes = dataUrlToUint8Array(qrDataUrl);

  // 1. Add PNG media into docx archive
  zip.file('word/media/qr_verify.png', qrBytes);

  // 2. Ensure [Content_Types].xml allows PNG
  const ctFile = zip.file('[Content_Types].xml');
  if (ctFile) {
    let ctXml = ctFile.asText();
    if (!/Extension="png"/i.test(ctXml)) {
      ctXml = ctXml.replace('</Types>', '<Default Extension="png" ContentType="image/png"/></Types>');
      zip.file('[Content_Types].xml', ctXml);
    }
  }

  // 3. Register relationship in word/_rels/document.xml.rels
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

  // 4. Build OpenXML verification footer block (1.75cm QR + institutional verification metadata)
  const emuSize = 630000; // ~1.75 cm square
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
 * Generate a certificate .docx file from a template and data, embedding QR verification.
 */
export async function generateCertificate(
  templateId: string,
  rawData: Record<string, any>,
  consecutiveNumber?: number | string,
  options?: { autoDownload?: boolean; baseOrigin?: string }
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

    // Normalize derived helper placeholders so templates never print blank values
    const data: Record<string, any> = { ...rawData };
    const isbnParts = [
      data.isbn_digital ? `${data.isbn_digital} (digital)` : '',
      data.isbn_impreso ? `${data.isbn_impreso} (impreso)` : '',
    ].filter(Boolean);
    if (!data.isbn_completo) {
      data.isbn_completo = isbnParts.join(' / ') || data.isbn_deposito || data.codigo_issn_isbn || 'En registro editorial';
    }
    if (!data.editorial && (data.origin_type === 'interno' || template.originType === 'interno')) {
      data.editorial = 'Ediciones Universidad Simón Bolívar';
    }
    if (!data.ciudad && (data.origin_type === 'interno' || template.originType === 'interno')) {
      data.ciudad = 'Barranquilla, Colombia';
    }
    if (!data.entidad_financiadora) {
      data.entidad_financiadora = data.origin_type === 'externo'
        ? (data.editorial || 'Entidad Externa')
        : 'Universidad Simón Bolívar';
    }
    if (!data.anio_financiacion) {
      data.anio_financiacion = data.anio_publicacion || String(new Date().getFullYear());
    }
    if (!data.medio_divulgacion && data.enlace_repositorio) {
      data.medio_divulgacion = data.enlace_repositorio;
    }
    if (!data.enlace_repositorio && data.url_bonga) {
      data.enlace_repositorio = data.url_bonga;
    }
    if (!data.url_bonga && data.enlace_repositorio) {
      data.url_bonga = data.enlace_repositorio;
    }

    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: () => '',
    });

    doc.setData(data);
    doc.render();

    // Generate or preserve immutable QR verification code
    const verificationCode: string =
      data.verification_code ||
      generateVerificationCode(Number(data.anio_expedicion) || new Date().getFullYear());

    const origin =
      options?.baseOrigin ||
      (typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://pubmanager.unisimon.edu.co');

    const verificationUrl = `${origin.replace(/\/$/, '')}/verificar/${encodeURIComponent(verificationCode)}`;
    const certNum = consecutiveNumber ?? data.consecutive_number ?? 'S/N';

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
    .filter(field => data[field.key])
    .map(field => ({
      label: field.label,
      value: data[field.key],
    }));
}
