import type {
  CellObject,
  ColInfo,
  Hyperlink,
  Range,
  RowInfo,
  WorkBook,
  WorkSheet,
} from 'xlsx';

export interface StyledExcelOptions {
  /** Título ejecutivo para el cabezote institucional (si includeBanner !== false). */
  reportTitle?: string;
  /** Subtítulo opcional (filtros aplicados, vigencia, alcance). */
  subtitle?: string;
  /**
   * Por defecto `true`: inserta cabezote verde institucional Universidad Simón Bolívar (2 filas + 1 espaciadora),
   * inmoviliza paneles en la fila 4 y activa autofiltro en la fila 4.
   * Pasar `false` en plantillas re-importables o contratos de fila 1 estricta (inmoviliza fila 1 y estiliza encabezados en fila 1 sin desplazar filas).
   */
  includeBanner?: boolean;
}

const XLSX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Índices canónicos en `<cellXfs>` dentro de `xl/styles.xml`.
 * Cada constante coincide 1:1 con la posición exacta del nodo `<xf>` generado en `buildInstitutionalStylesXml()`.
 */
const STYLE_ID = {
  DEFAULT: 0,
  BANNER_TITLE: 1,
  BANNER_SUBTITLE: 2,
  SPACER: 3,
  TABLE_HEADER: 4,
  TEXT_WHITE: 5,
  TEXT_ZEBRA: 6,
  CODE_WHITE: 7,
  CODE_ZEBRA: 8,
  INT_WHITE: 9,
  INT_ZEBRA: 10,
  COP_WHITE: 11,
  COP_ZEBRA: 12,
  PILL_CORAL: 13,
  PILL_BLUE: 14,
  PILL_EMERALD: 15,
  SECTION_SUBHEADER: 16,
  HYPERLINK: 17,
  TOTAL_TEXT: 18,
  TOTAL_INT: 19,
  TOTAL_COP: 20,
  USD_WHITE: 21,
  USD_ZEBRA: 22,
  PCT_DEC_WHITE: 23,
  PCT_DEC_ZEBRA: 24,
  PILL_AMBER: 25,
  TOTAL_USD: 26,
  TOTAL_DEC: 27,
  THOUSANDS_DEC_WHITE: 28,
  THOUSANDS_DEC_ZEBRA: 29,
  DATE_WHITE: 30,
  DATE_ZEBRA: 31,
} as const;

type ColumnSemanticKind =
  | 'code'
  | 'usd'
  | 'cop'
  | 'percentage'
  | 'pill'
  | 'doi'
  | 'eid'
  | 'general';

interface ColumnAnalysis {
  rawHeader: string;
  normHeader: string;
  tokens: string[];
  kind: ColumnSemanticKind;
  isPillCandidate: boolean;
  isDoiColumn: boolean;
  isEidColumn: boolean;
}

interface SheetPostProcessPlan {
  freezeRow: number;
  rowHeightsByRow1: Map<number, number>;
  cellStyles: Map<string, number>;
}

const INVALID_XML_CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;
const MAX_EXCEL_CELL_CHARS = 32760;

const CODE_EXACT_TOKENS = new Set<string>([
  'anio',
  'ano',
  'year',
  'vigencia',
  'cedula',
  'cc',
  'issn',
  'eissn',
  'isbn',
  'codigo',
  'code',
  'id',
  'auid',
  'afid',
  'orcid',
  'eid',
  'doi',
  'consecutivo',
  'orden',
  'oc',
  'nit',
  'telefono',
  'celular',
  'radicado',
  'ticket',
]);

const PERCENTAGE_TOKENS = new Set<string>([
  'pct',
  'porcentaje',
  'tasa',
  'retorno',
  'similitud',
  'cumplimiento',
  'alistamiento',
  'logro',
]);

const USD_TOKENS = new Set<string>(['usd', 'divisa', 'dolar', 'dolares']);

const COP_DIRECT_TOKENS = new Set<string>(['cop', 'pesos']);

const COP_AMOUNT_TOKENS = new Set<string>([
  'valor',
  'monto',
  'costo',
  'costos',
  'presupuesto',
  'ejecutado',
  'inversion',
  'pagado',
  'retenido',
  'aprobado',
  'bolsa',
  'saldo',
  'tarifa',
  'honorarios',
  'subtotal',
  'iva',
  'comprometido',
  'disponible',
  'facturado',
  'trm',
]);

const NON_MONETARY_COUNT_TOKENS = new Set<string>([
  'articulos',
  'casos',
  'documentos',
  'libros',
  'capitulos',
  'certificados',
  'ordenes',
  'docentes',
  'investigadores',
  'sesiones',
  'citas',
  'revisiones',
]);

const PILL_HEADER_TOKENS = new Set<string>([
  'cuartil',
  'quartile',
  'estado',
  'status',
  'riesgo',
  'veredicto',
  'semaforo',
  'categoria',
  'tipologia',
  'decision',
]);

function normalizeTokenText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function sanitizeCellString(input: string): string {
  const cleaned = input.replace(INVALID_XML_CONTROL_CHARS_RE, '');
  if (cleaned.length <= MAX_EXCEL_CELL_CHARS) {
    return cleaned;
  }
  return `${cleaned.slice(0, MAX_EXCEL_CELL_CHARS - 3)}...`;
}

function humanizeSheetTitle(sheetName: string): string {
  const cleaned = sheetName
    .replace(/^(\d+)[_-]+/, '$1. ')
    .replace(/_+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'Reporte Institucional';
}

function humanizeColumnHeader(rawHeader: string): string {
  const trimmed = sanitizeCellString(rawHeader).trim();
  if (trimmed.includes('_') && !trimmed.includes(' ')) {
    return trimmed.replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return trimmed;
}

function sanitizeExcelSheetName(
  rawName: string,
  usedNames: Set<string>,
  fallbackIndex: number,
): string {
  const base =
    rawName
      .replace(/[:\\/?*[\]]/g, ' ')
      .replace(/'/g, '’')
      .replace(/\s+/g, ' ')
      .trim() || `Hoja_${fallbackIndex}`;

  let candidate = base.slice(0, 31).trim() || `Hoja_${fallbackIndex}`;
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const tag = `_${suffix}`;
    candidate = `${base.slice(0, Math.max(1, 31 - tag.length)).trim()}${tag}`;
    suffix += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function formatColombiaTimestamp(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('es-CO', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function isCellValueNonEmpty(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  if (typeof val === 'string') return val.trim().length > 0;
  if (typeof val === 'number') return Number.isFinite(val);
  return true;
}

function countNonEmptyCells(row: readonly unknown[]): number {
  let count = 0;
  for (let i = 0; i < row.length; i += 1) {
    if (isCellValueNonEmpty(row[i])) count += 1;
  }
  return count;
}

function lastNonEmptyColumnIndex(row: readonly unknown[]): number {
  for (let i = row.length - 1; i >= 0; i -= 1) {
    if (isCellValueNonEmpty(row[i])) return i;
  }
  return -1;
}

function analyzeColumnHeader(rawHeader: string): ColumnAnalysis {
  const normHeader = normalizeTokenText(rawHeader);
  const tokens = normHeader.split(/[^a-z0-9]+/).filter(Boolean);

  const isDoiColumn =
    normHeader === 'doi' ||
    normHeader.endsWith('_doi') ||
    tokens.includes('doi');

  const isEidColumn = tokens.includes('eid') || /\beid\b/.test(normHeader);

  const isPillCandidate =
    tokens.some((t) => PILL_HEADER_TOKENS.has(t)) ||
    /\b(cuartil|quartile|estado|status|riesgo|veredicto|semaforo|categoria|tipologia|decision)\b/.test(
      normHeader,
    );

  const isCodeColumn =
    tokens.some((t) => CODE_EXACT_TOKENS.has(t)) ||
    normHeader === 'no' ||
    normHeader === '#' ||
    normHeader.startsWith('no.') ||
    /\b(doc_id|item_no|au[-_ ]?id|af[-_ ]?id|no\.|nro)\b/.test(normHeader);

  if (isCodeColumn) {
    return {
      rawHeader,
      normHeader,
      tokens,
      kind: isDoiColumn ? 'doi' : isEidColumn ? 'eid' : 'code',
      isPillCandidate,
      isDoiColumn,
      isEidColumn,
    };
  }

  const hasExplicitCop =
    tokens.some((t) => COP_DIRECT_TOKENS.has(t)) ||
    normHeader.includes('$ cop');
  const hasExplicitUsd =
    tokens.some((t) => USD_TOKENS.has(t)) &&
    !hasExplicitCop &&
    !tokens.includes('trm');

  const hasPercentageSignal =
    normHeader.includes('%') ||
    tokens.some((t) => PERCENTAGE_TOKENS.has(t));

  if (hasPercentageSignal && !hasExplicitCop && !hasExplicitUsd) {
    return {
      rawHeader,
      normHeader,
      tokens,
      kind: 'percentage',
      isPillCandidate,
      isDoiColumn,
      isEidColumn,
    };
  }

  if (hasExplicitUsd) {
    return {
      rawHeader,
      normHeader,
      tokens,
      kind: 'usd',
      isPillCandidate,
      isDoiColumn,
      isEidColumn,
    };
  }

  const hasCopAmountToken = tokens.some((t) => COP_AMOUNT_TOKENS.has(t));
  const hasStrongMoneyWord =
    hasExplicitCop ||
    tokens.some((t) =>
      [
        'valor',
        'monto',
        'costo',
        'costos',
        'presupuesto',
        'inversion',
        'bolsa',
        'saldo',
        'tarifa',
        'honorarios',
        'subtotal',
        'iva',
        'trm',
      ].includes(t),
    );
  const hasOnlyCountNouns =
    !hasStrongMoneyWord &&
    tokens.some((t) => NON_MONETARY_COUNT_TOKENS.has(t));

  if (hasExplicitCop || (hasCopAmountToken && !hasOnlyCountNouns)) {
    return {
      rawHeader,
      normHeader,
      tokens,
      kind: 'cop',
      isPillCandidate,
      isDoiColumn,
      isEidColumn,
    };
  }

  return {
    rawHeader,
    normHeader,
    tokens,
    kind: isPillCandidate ? 'pill' : 'general',
    isPillCandidate,
    isDoiColumn,
    isEidColumn,
  };
}

function detectHyperlinkTarget(
  val: string,
  col: ColumnAnalysis,
): string | null {
  const trimmed = val.trim();
  if (!trimmed) return null;

  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    return trimmed;
  }

  if (col.isDoiColumn) {
    const doiMatch = /^(?:https?:\/\/(?:dx\.)?doi\.org\/)?(10\.\d{4,9}\/\S+)$/i.exec(
      trimmed,
    );
    if (doiMatch) {
      return `https://doi.org/${doiMatch[1]}`;
    }
  }

  if (col.isEidColumn && /^2-s2\.0-\d+$/i.test(trimmed)) {
    return `https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(
      trimmed,
    )}&origin=resultslist`;
  }

  return null;
}

function detectSemanticPillStyle(
  val: string,
  col: ColumnAnalysis,
): number | null {
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 36) return null;

  const upper = trimmed.toUpperCase();
  if (upper === 'Q1') return STYLE_ID.PILL_EMERALD;
  if (upper === 'Q2') return STYLE_ID.PILL_BLUE;
  if (upper === 'Q3') return STYLE_ID.PILL_AMBER;
  if (upper === 'Q4') return STYLE_ID.PILL_CORAL;

  if (!col.isPillCandidate) return null;

  const v = normalizeTokenText(trimmed);

  // 1. Coral Alerta (13): prioridad máxima para capturar negaciones y alertas críticas
  if (
    v === 'q4' ||
    v.includes('descontinuad') ||
    v.includes('rechazad') ||
    v.includes('critico') ||
    v.includes('bloqueo') ||
    v.includes('bloquead') ||
    v.includes('homonimia') ||
    v.includes('clon') ||
    v.includes('alerta') ||
    v.includes('vencid') ||
    v.includes('anulad') ||
    v.includes('no cumple') ||
    v.includes('incumple')
  ) {
    return STYLE_ID.PILL_CORAL;
  }

  // 2. Ámbar Seguimiento (25)
  if (
    v === 'q3' ||
    v.includes('pendiente') ||
    v.includes('observa') ||
    v.includes('subsanable') ||
    v.includes('nivel x') ||
    v.includes('seguimiento') ||
    v.includes('rezagad') ||
    v.includes('ajuste') ||
    v.includes('tramite')
  ) {
    return STYLE_ID.PILL_AMBER;
  }

  // 3. Verde Esmeralda (15)
  const startsNegated = v.startsWith('no ') || v.startsWith('sin ');
  if (
    v === 'q1' ||
    (!startsNegated &&
      (v.includes('aprobado') ||
        v.includes('aprobada') ||
        v.includes('expedido') ||
        v.includes('expedida') ||
        v.includes('pagada') ||
        v.includes('pagado') ||
        v.includes('vigente') ||
        v.includes('segura') ||
        v.includes('seguro') ||
        v.includes('consolidado') ||
        v.includes('consolidada') ||
        v.includes('listo') ||
        v.includes('lista') ||
        v.includes('recuperado') ||
        v.includes('recuperada') ||
        v.includes('cumple') ||
        v.includes('confirmado') ||
        v.includes('confirmada') ||
        v.includes('verificada') ||
        v.includes('verificado')))
  ) {
    return STYLE_ID.PILL_EMERALD;
  }

  // 4. Azul Institucional (14)
  if (
    v === 'q2' ||
    v.includes('en firma') ||
    v.includes('postulado') ||
    v.includes('postulada') ||
    v.includes('aceptado') ||
    v.includes('aceptada') ||
    v.includes('publicado') ||
    v.includes('publicada') ||
    v.includes('temporal') ||
    v.includes('en proceso') ||
    v.includes('gestion')
  ) {
    return STYLE_ID.PILL_BLUE;
  }

  return null;
}

function isTotalsRow(row: readonly unknown[]): boolean {
  for (let c = 0; c < row.length; c += 1) {
    const val = row[c];
    if (!isCellValueNonEmpty(val)) continue;
    if (typeof val !== 'string') return false;
    return val.trim().startsWith('TOTAL');
  }
  return false;
}

function resolveDataCellStyle(params: {
  val: unknown;
  col: ColumnAnalysis;
  isZebra: boolean;
  isTotalRow: boolean;
  hasHyperlink: boolean;
}): number {
  const { val, col, isZebra, isTotalRow, hasHyperlink } = params;

  if (isTotalRow) {
    if (typeof val === 'number' && Number.isFinite(val)) {
      if (col.kind === 'code' || col.kind === 'doi' || col.kind === 'eid') {
        return STYLE_ID.TOTAL_TEXT;
      }
      if (col.kind === 'cop') return STYLE_ID.TOTAL_COP;
      if (col.kind === 'usd') return STYLE_ID.TOTAL_USD;
      if (col.kind === 'percentage' || !Number.isInteger(val)) {
        return STYLE_ID.TOTAL_DEC;
      }
      return STYLE_ID.TOTAL_INT;
    }
    return STYLE_ID.TOTAL_TEXT;
  }

  if (hasHyperlink) {
    return STYLE_ID.HYPERLINK;
  }

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return isZebra ? STYLE_ID.DATE_ZEBRA : STYLE_ID.DATE_WHITE;
  }

  if (typeof val === 'boolean') {
    return isZebra ? STYLE_ID.CODE_ZEBRA : STYLE_ID.CODE_WHITE;
  }

  if (typeof val === 'number' && Number.isFinite(val)) {
    if (col.kind === 'code' || col.kind === 'doi' || col.kind === 'eid') {
      return isZebra ? STYLE_ID.CODE_ZEBRA : STYLE_ID.CODE_WHITE;
    }
    if (col.kind === 'usd') {
      return isZebra ? STYLE_ID.USD_ZEBRA : STYLE_ID.USD_WHITE;
    }
    if (col.kind === 'cop') {
      return isZebra ? STYLE_ID.COP_ZEBRA : STYLE_ID.COP_WHITE;
    }
    if (col.kind === 'percentage') {
      return isZebra ? STYLE_ID.PCT_DEC_ZEBRA : STYLE_ID.PCT_DEC_WHITE;
    }
    if (Number.isInteger(val)) {
      return isZebra ? STYLE_ID.INT_ZEBRA : STYLE_ID.INT_WHITE;
    }
    if (Math.abs(val) >= 1000) {
      return isZebra
        ? STYLE_ID.THOUSANDS_DEC_ZEBRA
        : STYLE_ID.THOUSANDS_DEC_WHITE;
    }
    return isZebra ? STYLE_ID.PCT_DEC_ZEBRA : STYLE_ID.PCT_DEC_WHITE;
  }

  if (typeof val === 'string') {
    const pillStyle = detectSemanticPillStyle(val, col);
    if (pillStyle !== null) {
      return pillStyle;
    }
    if (col.kind === 'code' || col.kind === 'eid' || col.kind === 'doi') {
      return isZebra ? STYLE_ID.CODE_ZEBRA : STYLE_ID.CODE_WHITE;
    }
  }

  return isZebra ? STYLE_ID.TEXT_ZEBRA : STYLE_ID.TEXT_WHITE;
}

function buildCellObject(
  val: unknown,
  existingLink?: Hyperlink,
  autoLinkTarget?: string | null,
): CellObject {
  let cell: CellObject;

  if (val === null || val === undefined || val === '') {
    cell = { t: 's', v: '' };
  } else if (typeof val === 'number') {
    if (Number.isFinite(val)) {
      cell = { t: 'n', v: val };
    } else {
      cell = { t: 's', v: '' };
    }
  } else if (typeof val === 'boolean') {
    cell = { t: 'b', v: val };
  } else if (val instanceof Date && !Number.isNaN(val.getTime())) {
    cell = { t: 'd', v: val };
  } else if (typeof val === 'string') {
    cell = { t: 's', v: sanitizeCellString(val) };
  } else {
    cell = { t: 's', v: sanitizeCellString(String(val)) };
  }

  if (autoLinkTarget) {
    cell.l = { Target: autoLinkTarget };
  } else if (existingLink?.Target) {
    cell.l = { ...existingLink };
  }

  return cell;
}

function shiftFormulaRows(formula: string, rowOffset: number): string {
  if (rowOffset === 0) return formula;
  return formula.replace(
    /(\$?)([A-Z]{1,3})(\$?)(\d+)\b/g,
    (_m, colDollar: string, colLetters: string, rowDollar: string, rowDigits: string) => {
      const nextRow = Number.parseInt(rowDigits, 10) + rowOffset;
      return `${colDollar}${colLetters}${rowDollar}${nextRow}`;
    },
  );
}

function estimateCellVisualWidth(val: unknown, col: ColumnAnalysis): number {
  if (val === null || val === undefined || val === '') return 0;

  if (typeof val === 'number' && Number.isFinite(val)) {
    const intDigits = String(Math.trunc(Math.abs(val))).length;
    if (col.kind === 'code') return intDigits + 3;
    const groupedDigits = intDigits + Math.floor(Math.max(0, intDigits - 1) / 3);
    if (col.kind === 'cop') return groupedDigits + 5;
    if (col.kind === 'usd') return groupedDigits + 10;
    if (col.kind === 'percentage' || !Number.isInteger(val)) {
      return groupedDigits + 6;
    }
    return groupedDigits + 3;
  }

  if (typeof val === 'boolean') return 10;
  if (val instanceof Date) return 13;

  const text = String(val);
  if (!text) return 0;
  const lines = text.split(/\r?\n/);
  let maxLine = 0;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].length > maxLine) maxLine = lines[i].length;
  }
  return maxLine + 3;
}

function computeDataRowHeight(
  row: readonly unknown[],
  colWidths: readonly number[],
  isTotal: boolean,
): number {
  if (isTotal) return 26;

  let maxEstimatedLines = 1;
  let maxTextLen = 0;

  for (let c = 0; c < row.length; c += 1) {
    const val = row[c];
    if (typeof val !== 'string' || val.length === 0) continue;
    if (val.length > maxTextLen) maxTextLen = val.length;
    const explicitLines = val.split(/\r?\n/);
    const colW = Math.max(12, (colWidths[c] ?? 18) - 2);
    let linesForCell = 0;
    for (let i = 0; i < explicitLines.length; i += 1) {
      linesForCell += Math.max(1, Math.ceil(explicitLines[i].length / colW));
    }
    if (linesForCell > maxEstimatedLines) {
      maxEstimatedLines = linesForCell;
    }
  }

  if (maxEstimatedLines >= 3 || maxTextLen > 115) return 32;
  if (maxEstimatedLines === 2 || maxTextLen > 55) return 28;
  return 24;
}

/**
 * Construye `xl/styles.xml` 100% conforme a ISO/IEC 29500-1 (`CT_Stylesheet`).
 * Todos los atributos `count` se calculan directamente desde `.length` de sus nodos hijos
 * para imposibilitar discrepancias que disparen avisos de reparación en Microsoft Excel.
 */
function buildInstitutionalStylesXml(): string {
  const numFmtNodes: string[] = [
    '<numFmt numFmtId="164" formatCode="&quot;$ &quot;#,##0"/>',
    '<numFmt numFmtId="165" formatCode="&quot;USD $&quot;#,##0.00"/>',
    '<numFmt numFmtId="166" formatCode="yyyy-mm-dd"/>',
  ];

  const fontNodes: string[] = [
    // 0: Base
    '<font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/><family val="2"/></font>',
    // 1: Banner Title (13pt bold white)
    '<font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>',
    // 2: Banner Subtitle (9.5pt bold institutional green #063B27)
    '<font><b/><sz val="9.5"/><color rgb="FF063B27"/><name val="Calibri"/><family val="2"/></font>',
    // 3: Table Header (10pt bold white)
    '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>',
    // 4: Body Regular (10pt #0F172A)
    '<font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/><family val="2"/></font>',
    // 5: Code / Identifier (9.5pt #334155)
    '<font><sz val="9.5"/><color rgb="FF334155"/><name val="Calibri"/><family val="2"/></font>',
    // 6: Bold Metric / Integer / Totals (10pt bold #0F172A)
    '<font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/><family val="2"/></font>',
    // 7: Bold Currency COP Institutional Green (10pt bold #063B27)
    '<font><b/><sz val="10"/><color rgb="FF063B27"/><name val="Calibri"/><family val="2"/></font>',
    // 8: Pill Coral Alert (9.5pt bold #991B1B)
    '<font><b/><sz val="9.5"/><color rgb="FF991B1B"/><name val="Calibri"/><family val="2"/></font>',
    // 9: Pill Institutional Blue (9.5pt bold #1E40AF)
    '<font><b/><sz val="9.5"/><color rgb="FF1E40AF"/><name val="Calibri"/><family val="2"/></font>',
    // 10: Pill Emerald Success (9.5pt bold #065F46)
    '<font><b/><sz val="9.5"/><color rgb="FF065F46"/><name val="Calibri"/><family val="2"/></font>',
    // 11: Clickable Hyperlink (10pt underlined #1D4ED8)
    '<font><u/><sz val="10"/><color rgb="FF1D4ED8"/><name val="Calibri"/><family val="2"/></font>',
    // 12: Pill Amber Follow-up (9.5pt bold #92400E)
    '<font><b/><sz val="9.5"/><color rgb="FF92400E"/><name val="Calibri"/><family val="2"/></font>',
    // 13: Section Subheader (10pt bold #063B27)
    '<font><b/><sz val="10"/><color rgb="FF063B27"/><name val="Calibri"/><family val="2"/></font>',
    // 14: Currency USD Bold Slate-Blue (10pt bold #0F4C81)
    '<font><b/><sz val="10"/><color rgb="FF0F4C81"/><name val="Calibri"/><family val="2"/></font>',
  ];

  const fillNodes: string[] = [
    // 0 & 1: Obligatorios por especificación Microsoft Excel OOXML
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
    // 2: Verde Institucional #063B27
    '<fill><patternFill patternType="solid"><fgColor rgb="FF063B27"/><bgColor indexed="64"/></patternFill></fill>',
    // 3: Menta Suave #E6F5EF
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE6F5EF"/><bgColor indexed="64"/></patternFill></fill>',
    // 4: Encabezado Tabla #0F2922
    '<fill><patternFill patternType="solid"><fgColor rgb="FF0F2922"/><bgColor indexed="64"/></patternFill></fill>',
    // 5: Blanco puro #FFFFFF
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor indexed="64"/></patternFill></fill>',
    // 6: Cebra suave #F6FAF8
    '<fill><patternFill patternType="solid"><fgColor rgb="FFF6FAF8"/><bgColor indexed="64"/></patternFill></fill>',
    // 7: Píldora Coral Alerta #FEE2E2
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/><bgColor indexed="64"/></patternFill></fill>',
    // 8: Píldora Azul Institucional #DBEAFE
    '<fill><patternFill patternType="solid"><fgColor rgb="FFDBEAFE"/><bgColor indexed="64"/></patternFill></fill>',
    // 9: Píldora Verde Esmeralda #D1FAE5
    '<fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/><bgColor indexed="64"/></patternFill></fill>',
    // 10: Totales / Sub-sección Menta Contable #ECFDF5
    '<fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/><bgColor indexed="64"/></patternFill></fill>',
    // 11: Píldora Ámbar Seguimiento #FEF3C7
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/><bgColor indexed="64"/></patternFill></fill>',
  ];

  // Orden estricto ISO/IEC 29500 CT_Border: left -> right -> top -> bottom -> diagonal
  const borderNodes: string[] = [
    // 0: Sin borde
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
    // 1: Grilla ejecutiva sutil #CBD5E1
    '<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>',
    // 2: Borde inferior Teal #009F97 (cabezote fila 2 y sub-encabezados)
    '<border><left/><right/><top/><bottom style="medium"><color rgb="FF009F97"/></bottom><diagonal/></border>',
    // 3: Borde de encabezado #0F2922 + acento inferior Teal #009F97
    '<border><left style="thin"><color rgb="FF1E3F35"/></left><right style="thin"><color rgb="FF1E3F35"/></right><top style="thin"><color rgb="FF0F2922"/></top><bottom style="medium"><color rgb="FF009F97"/></bottom><diagonal/></border>',
    // 4: Borde contable de fila TOTAL (superior medium + inferior double #063B27)
    '<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="medium"><color rgb="FF063B27"/></top><bottom style="double"><color rgb="FF063B27"/></bottom><diagonal/></border>',
  ];

  const cellStyleXfNodes: string[] = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>',
  ];

  const cellXfNodes: string[] = [
    // 0: DEFAULT
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    // 1: BANNER_TITLE (#063B27, blanco bold 13pt)
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>',
    // 2: BANNER_SUBTITLE (#E6F5EF, #063B27 bold 9.5pt, borde inferior Teal #009F97)
    '<xf numFmtId="0" fontId="2" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1" wrapText="1"/></xf>',
    // 3: SPACER
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyFill="1" applyBorder="1"/>',
    // 4: TABLE_HEADER (#0F2922, blanco bold 10pt centrado con wrapText)
    '<xf numFmtId="0" fontId="3" fillId="4" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
    // 5: TEXT_WHITE
    '<xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>',
    // 6: TEXT_ZEBRA
    '<xf numFmtId="0" fontId="4" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>',
    // 7: CODE_WHITE (centrado, sin separador de miles)
    '<xf numFmtId="0" fontId="5" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
    // 8: CODE_ZEBRA (centrado, sin separador de miles)
    '<xf numFmtId="0" fontId="5" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
    // 9: INT_WHITE (#,##0 bold derecha)
    '<xf numFmtId="3" fontId="6" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
    // 10: INT_ZEBRA (#,##0 bold derecha)
    '<xf numFmtId="3" fontId="6" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
    // 11: COP_WHITE ("$ "#,##0 derecha)
    '<xf numFmtId="164" fontId="7" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
    // 12: COP_ZEBRA ("$ "#,##0 derecha)
    '<xf numFmtId="164" fontId="7" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
    // 13: PILL_CORAL
    '<xf numFmtId="0" fontId="8" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
    // 14: PILL_BLUE
    '<xf numFmtId="0" fontId="9" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
    // 15: PILL_EMERALD
    '<xf numFmtId="0" fontId="10" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
    // 16: SECTION_SUBHEADER
    '<xf numFmtId="0" fontId="13" fillId="10" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>',
    // 17: HYPERLINK
    '<xf numFmtId="0" fontId="11" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>',
    // 18: TOTAL_TEXT
    '<xf numFmtId="0" fontId="6" fillId="10" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>',
    // 19: TOTAL_INT (#,##0)
    '<xf numFmtId="3" fontId="6" fillId="10" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
    // 20: TOTAL_COP ("$ "#,##0)
    '<xf numFmtId="164" fontId="7" fillId="10" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
    // 21: USD_WHITE ("USD $"#,##0.00 derecha)
    '<xf numFmtId="165" fontId="14" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
    // 22: USD_ZEBRA ("USD $"#,##0.00 derecha)
    '<xf numFmtId="165" fontId="14" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
    // 23: PCT_DEC_WHITE (0.00 numFmtId="2" derecha — jamás multiplica escala 0..100 por 100)
    '<xf numFmtId="2" fontId="4" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
    // 24: PCT_DEC_ZEBRA (0.00 numFmtId="2" derecha — jamás multiplica escala 0..100 por 100)
    '<xf numFmtId="2" fontId="4" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
    // 25: PILL_AMBER
    '<xf numFmtId="0" fontId="12" fillId="11" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
    // 26: TOTAL_USD ("USD $"#,##0.00)
    '<xf numFmtId="165" fontId="14" fillId="10" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
    // 27: TOTAL_DEC (0.00)
    '<xf numFmtId="2" fontId="6" fillId="10" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
    // 28: THOUSANDS_DEC_WHITE (#,##0.00)
    '<xf numFmtId="4" fontId="4" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
    // 29: THOUSANDS_DEC_ZEBRA (#,##0.00)
    '<xf numFmtId="4" fontId="4" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
    // 30: DATE_WHITE (yyyy-mm-dd)
    '<xf numFmtId="166" fontId="5" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
    // 31: DATE_ZEBRA (yyyy-mm-dd)
    '<xf numFmtId="166" fontId="5" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
  ];

  const cellStyleNodes: string[] = [
    '<cellStyle name="Normal" xfId="0" builtinId="0"/>',
  ];

  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    `<numFmts count="${numFmtNodes.length}">${numFmtNodes.join('')}</numFmts>`,
    `<fonts count="${fontNodes.length}">${fontNodes.join('')}</fonts>`,
    `<fills count="${fillNodes.length}">${fillNodes.join('')}</fills>`,
    `<borders count="${borderNodes.length}">${borderNodes.join('')}</borders>`,
    `<cellStyleXfs count="${cellStyleXfNodes.length}">${cellStyleXfNodes.join('')}</cellStyleXfs>`,
    `<cellXfs count="${cellXfNodes.length}">${cellXfNodes.join('')}</cellXfs>`,
    `<cellStyles count="${cellStyleNodes.length}">${cellStyleNodes.join('')}</cellStyles>`,
    '<dxfs count="0"/>',
    '<tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>',
    '</styleSheet>',
  ].join('');
}

function buildStandardTabularWorksheet(params: {
  XLSX: typeof import('xlsx');
  origWs: WorkSheet;
  aoa: unknown[][];
  rawSheetName: string;
  options?: StyledExcelOptions;
  fechaColombia: string;
  insertBanner: boolean;
}): { ws: WorkSheet; plan: SheetPostProcessPlan } {
  const {
    XLSX,
    origWs,
    aoa,
    rawSheetName,
    options,
    fechaColombia,
    insertBanner,
  } = params;

  let maxCols = 0;
  for (let r = 0; r < aoa.length; r += 1) {
    const rowLastIdx = lastNonEmptyColumnIndex(aoa[r] || []);
    const rowWidth =
      r === 0 ? Math.max(rowLastIdx + 1, (aoa[0] || []).length) : rowLastIdx + 1;
    if (rowWidth > maxCols) maxCols = rowWidth;
  }
  maxCols = Math.max(1, maxCols);
  const lastColIdx = maxCols - 1;

  const origHeaderRow = aoa[0] || [];
  const displayHeaders: string[] = [];
  const columnAnalyses: ColumnAnalysis[] = [];

  for (let c = 0; c < maxCols; c += 1) {
    const rawVal = origHeaderRow[c];
    const rawHeader =
      rawVal === null || rawVal === undefined || String(rawVal).trim() === ''
        ? `Columna ${c + 1}`
        : String(rawVal).trim();
    displayHeaders.push(
      insertBanner ? humanizeColumnHeader(rawHeader) : sanitizeCellString(rawHeader),
    );
    columnAnalyses.push(analyzeColumnHeader(rawHeader));
  }

  const newWs: WorkSheet = {};
  const cellStyles = new Map<string, number>();
  const rowHeightsByRow1 = new Map<number, number>();
  const rowsInfo: RowInfo[] = [];
  const merges: Range[] = [];

  const rowOffset = insertBanner ? 3 : 0;
  const headerRow0 = insertBanner ? 3 : 0;
  const freezeRow = insertBanner ? 4 : 1;

  if (insertBanner) {
    const humanizedSheet = humanizeSheetTitle(rawSheetName);
    const titleText = `UNIVERSIDAD SIMÓN BOLÍVAR — SIGED · ${(
      options?.reportTitle || humanizedSheet
    ).toUpperCase()}`;
    const subtitleText = `${
      options?.subtitle ? `${options.subtitle} · ` : ''
    }Hoja: ${humanizedSheet} · Generado: ${fechaColombia} · Uso institucional (Ley 1581 de 2012)`;

    for (let c = 0; c < maxCols; c += 1) {
      const addrRow1 = XLSX.utils.encode_cell({ r: 0, c });
      newWs[addrRow1] = {
        t: 's',
        v: c === 0 ? sanitizeCellString(titleText) : '',
      };
      cellStyles.set(addrRow1, STYLE_ID.BANNER_TITLE);

      const addrRow2 = XLSX.utils.encode_cell({ r: 1, c });
      newWs[addrRow2] = {
        t: 's',
        v: c === 0 ? sanitizeCellString(subtitleText) : '',
      };
      cellStyles.set(addrRow2, STYLE_ID.BANNER_SUBTITLE);
    }

    if (lastColIdx >= 1) {
      merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: lastColIdx } });
      merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: lastColIdx } });
    }

    rowsInfo[0] = { hpt: 30 };
    rowsInfo[1] = { hpt: 22 };
    rowsInfo[2] = { hpt: 10 };
    rowHeightsByRow1.set(1, 30);
    rowHeightsByRow1.set(2, 22);
    rowHeightsByRow1.set(3, 10);
  }

  // Fila de encabezados (fila 4 si insertBanner === true, fila 1 si insertBanner === false)
  for (let c = 0; c < maxCols; c += 1) {
    const addr = XLSX.utils.encode_cell({ r: headerRow0, c });
    newWs[addr] = { t: 's', v: displayHeaders[c] };
    cellStyles.set(addr, STYLE_ID.TABLE_HEADER);
  }
  rowsInfo[headerRow0] = { hpt: 28 };
  rowHeightsByRow1.set(headerRow0 + 1, 28);

  // Anchos óptimos de columna midiendo encabezados y hasta las primeras 250 filas de datos (ignorando banner)
  const colWidths: number[] = new Array<number>(maxCols).fill(10);
  const sampleDataEnd = Math.min(aoa.length, 251);
  for (let c = 0; c < maxCols; c += 1) {
    const headerLen = displayHeaders[c].length;
    // Los encabezados tienen wrapText="1" y 28pt (2 líneas cómodas)
    let best = headerLen <= 20 ? headerLen + 4 : Math.ceil(headerLen * 0.72) + 4;
    for (let r = 1; r < sampleDataEnd; r += 1) {
      const val = (aoa[r] || [])[c];
      const est = estimateCellVisualWidth(val, columnAnalyses[c]);
      if (est > best) best = est;
    }
    colWidths[c] = Math.max(10, Math.min(52, best));
  }

  // Filas de datos (preservando tipos numéricos, booleanos, fechas, enlaces, comentarios y fórmulas)
  const totalOriginalRows = aoa.length;
  for (let origR = 1; origR < totalOriginalRows; origR += 1) {
    const rowValues = aoa[origR] || [];
    const targetR = origR + rowOffset;
    const isLastDataRow = origR === totalOriginalRows - 1;
    const isTotal = isLastDataRow && isTotalsRow(rowValues);
    const isZebra = !isTotal && (origR - 1) % 2 === 1;

    for (let c = 0; c < maxCols; c += 1) {
      const origAddr = XLSX.utils.encode_cell({ r: origR, c });
      const origCell = origWs[origAddr] as CellObject | undefined;
      const rawVal =
        origCell?.t === 'd' && origCell.v instanceof Date
          ? origCell.v
          : rowValues[c];

      const col = columnAnalyses[c];
      const autoLink =
        typeof rawVal === 'string'
          ? detectHyperlinkTarget(rawVal, col)
          : null;

      const cell = buildCellObject(rawVal, origCell?.l, autoLink);
      if (typeof origCell?.f === 'string' && origCell.f.length > 0) {
        cell.f = shiftFormulaRows(origCell.f, rowOffset);
      }
      if (origCell?.c && origCell.c.length > 0) {
        cell.c = origCell.c;
      }

      const targetAddr = XLSX.utils.encode_cell({ r: targetR, c });
      newWs[targetAddr] = cell;

      const styleId = resolveDataCellStyle({
        val: rawVal,
        col,
        isZebra,
        isTotalRow: isTotal,
        hasHyperlink: Boolean(cell.l?.Target),
      });
      cellStyles.set(targetAddr, styleId);
    }

    const hpt = computeDataRowHeight(rowValues, colWidths, isTotal);
    rowsInfo[targetR] = { hpt };
    rowHeightsByRow1.set(targetR + 1, hpt);
  }

  // Desplazar cualquier merge original que existiera en filas de datos
  const origMerges = origWs['!merges'] || [];
  for (let i = 0; i < origMerges.length; i += 1) {
    const m = origMerges[i];
    if (m.e.c > m.s.c || m.e.r > m.s.r) {
      merges.push({
        s: { r: m.s.r + rowOffset, c: m.s.c },
        e: { r: m.e.r + rowOffset, c: Math.min(lastColIdx, m.e.c) },
      });
    }
  }

  const lastRow0 = Math.max(headerRow0, totalOriginalRows - 1 + rowOffset);
  newWs['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: lastRow0, c: lastColIdx },
  });
  newWs['!cols'] = colWidths.map((wch): ColInfo => ({ wch }));
  newWs['!rows'] = rowsInfo;
  if (merges.length > 0) {
    newWs['!merges'] = merges;
  }

  if (maxCols >= 2) {
    const filterRef = XLSX.utils.encode_range({
      s: { r: headerRow0, c: 0 },
      e: { r: lastRow0, c: lastColIdx },
    });
    newWs['!autofilter'] = { ref: filterRef };
  }

  return {
    ws: newWs,
    plan: {
      freezeRow,
      rowHeightsByRow1,
      cellStyles,
    },
  };
}

function buildCustomCoverWorksheet(params: {
  XLSX: typeof import('xlsx');
  origWs: WorkSheet;
  aoa: unknown[][];
}): { ws: WorkSheet; plan: SheetPostProcessPlan } {
  const { XLSX, origWs, aoa } = params;

  let maxCols = 1;
  for (let r = 0; r < aoa.length; r += 1) {
    const lastIdx = lastNonEmptyColumnIndex(aoa[r] || []);
    if (lastIdx + 1 > maxCols) maxCols = lastIdx + 1;
  }
  const origMerges = (origWs['!merges'] || []).filter(
    (m) => m.e.c > m.s.c || m.e.r > m.s.r,
  );
  for (let i = 0; i < origMerges.length; i += 1) {
    if (origMerges[i].e.c + 1 > maxCols) {
      maxCols = origMerges[i].e.c + 1;
    }
  }
  const lastColIdx = maxCols - 1;

  const newWs: WorkSheet = {};
  const cellStyles = new Map<string, number>();
  const rowHeightsByRow1 = new Map<number, number>();
  const rowsInfo: RowInfo[] = [];

  const mergedSpanCells = new Set<string>();
  const row0HasMerge = origMerges.some((m) => m.s.r === 0);
  for (let i = 0; i < origMerges.length; i += 1) {
    const m = origMerges[i];
    if (m.e.c > m.s.c) {
      for (let r = m.s.r; r <= m.e.r; r += 1) {
        for (let c = m.s.c; c <= m.e.c; c += 1) {
          mergedSpanCells.add(XLSX.utils.encode_cell({ r, c }));
        }
      }
    }
  }

  let activeColumns: ColumnAnalysis[] = [];
  for (let c = 0; c < maxCols; c += 1) {
    activeColumns.push(analyzeColumnHeader(`Columna ${c + 1}`));
  }

  let firstDetectedHeaderRow0: number | null = null;
  let zebraCounter = 0;
  let prevRowWasBoundary = true;

  const colWidths: number[] = new Array<number>(maxCols).fill(12);

  for (let r = 0; r < aoa.length; r += 1) {
    const rowValues = aoa[r] || [];
    const nonEmpty = countNonEmptyCells(rowValues);
    const rowLastCol = Math.max(0, lastNonEmptyColumnIndex(rowValues));

    if (r === 0) {
      const spanEnd = row0HasMerge ? lastColIdx : Math.max(lastColIdx, rowLastCol);
      for (let c = 0; c <= spanEnd; c += 1) {
        const addr = XLSX.utils.encode_cell({ r: 0, c });
        const origCell = origWs[addr] as CellObject | undefined;
        newWs[addr] = buildCellObject(rowValues[c], origCell?.l, null);
        cellStyles.set(addr, STYLE_ID.BANNER_TITLE);
      }
      rowsInfo[0] = { hpt: 30 };
      rowHeightsByRow1.set(1, 30);
      prevRowWasBoundary = true;
      continue;
    }

    if (nonEmpty === 0) {
      rowsInfo[r] = { hpt: 12 };
      rowHeightsByRow1.set(r + 1, 12);
      prevRowWasBoundary = true;
      zebraCounter = 0;
      continue;
    }

    const rowHasHorizontalMerge = origMerges.some(
      (m) => m.s.r === r && m.e.r === r && m.e.c > m.s.c,
    );

    if (r === 1 && (nonEmpty <= 1 || rowHasHorizontalMerge)) {
      for (let c = 0; c <= lastColIdx; c += 1) {
        const addr = XLSX.utils.encode_cell({ r: 1, c });
        const origCell = origWs[addr] as CellObject | undefined;
        newWs[addr] = buildCellObject(rowValues[c], origCell?.l, null);
        cellStyles.set(addr, STYLE_ID.BANNER_SUBTITLE);
      }
      rowsInfo[1] = { hpt: 22 };
      rowHeightsByRow1.set(2, 22);
      prevRowWasBoundary = true;
      continue;
    }

    if (nonEmpty === 1 && typeof rowValues[rowLastCol] === 'string') {
      const spanEnd = rowHasHorizontalMerge ? lastColIdx : rowLastCol;
      for (let c = 0; c <= spanEnd; c += 1) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const origCell = origWs[addr] as CellObject | undefined;
        newWs[addr] = buildCellObject(rowValues[c], origCell?.l, null);
        cellStyles.set(addr, STYLE_ID.SECTION_SUBHEADER);
      }
      rowsInfo[r] = { hpt: 24 };
      rowHeightsByRow1.set(r + 1, 24);
      prevRowWasBoundary = true;
      zebraCounter = 0;
      continue;
    }

    // Detectar fila de encabezados de sub-tabla
    let allNonEmptyAreStrings = nonEmpty >= 2;
    for (let c = 0; c <= rowLastCol; c += 1) {
      const v = rowValues[c];
      if (!isCellValueNonEmpty(v)) continue;
      if (typeof v !== 'string') {
        allNonEmptyAreStrings = false;
        break;
      }
    }
    const isSubTableHeader =
      prevRowWasBoundary && allNonEmptyAreStrings && !isTotalsRow(rowValues);

    if (isSubTableHeader) {
      if (firstDetectedHeaderRow0 === null && r <= 4) {
        firstDetectedHeaderRow0 = r;
      }
      activeColumns = [];
      for (let c = 0; c < maxCols; c += 1) {
        const rawHdr = isCellValueNonEmpty(rowValues[c])
          ? String(rowValues[c]).trim()
          : '';
        activeColumns.push(analyzeColumnHeader(rawHdr || `Columna ${c + 1}`));
      }
      for (let c = 0; c <= rowLastCol; c += 1) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const rawHdr = isCellValueNonEmpty(rowValues[c])
          ? humanizeColumnHeader(String(rowValues[c]))
          : '';
        newWs[addr] = { t: 's', v: rawHdr };
        cellStyles.set(addr, STYLE_ID.TABLE_HEADER);
        if (!mergedSpanCells.has(addr) && rawHdr.length > 0) {
          const est =
            rawHdr.length <= 20
              ? rawHdr.length + 4
              : Math.ceil(rawHdr.length * 0.72) + 4;
          if (est > colWidths[c]) colWidths[c] = est;
        }
      }
      rowsInfo[r] = { hpt: 28 };
      rowHeightsByRow1.set(r + 1, 28);
      prevRowWasBoundary = false;
      zebraCounter = 0;
      continue;
    }

    // Fila de datos de sub-tabla
    const nextRowNonEmpty =
      r + 1 < aoa.length ? countNonEmptyCells(aoa[r + 1] || []) : 0;
    const isEndOfBlock = r === aoa.length - 1 || nextRowNonEmpty === 0;
    const isTotal = isEndOfBlock && isTotalsRow(rowValues);
    const isZebra = !isTotal && zebraCounter % 2 === 1;
    zebraCounter += 1;
    prevRowWasBoundary = false;

    let lastNamedColIdx = -1;
    for (let k = activeColumns.length - 1; k >= 0; k -= 1) {
      const hdr = activeColumns[k].rawHeader;
      if (hdr !== '' && !/^Columna \d+$/.test(hdr)) {
        lastNamedColIdx = k;
        break;
      }
    }
    const activeSpanEnd = Math.max(rowLastCol, lastNamedColIdx);
    const colLimit = Math.min(lastColIdx, Math.max(rowLastCol, activeSpanEnd));

    for (let c = 0; c <= colLimit; c += 1) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const origCell = origWs[addr] as CellObject | undefined;
      const rawVal =
        origCell?.t === 'd' && origCell.v instanceof Date
          ? origCell.v
          : rowValues[c];
      const col = activeColumns[c] || analyzeColumnHeader(`Columna ${c + 1}`);
      const autoLink =
        typeof rawVal === 'string'
          ? detectHyperlinkTarget(rawVal, col)
          : null;

      const cell = buildCellObject(rawVal, origCell?.l, autoLink);
      if (typeof origCell?.f === 'string' && origCell.f.length > 0) {
        cell.f = origCell.f;
      }
      if (origCell?.c && origCell.c.length > 0) {
        cell.c = origCell.c;
      }
      newWs[addr] = cell;

      const styleId = resolveDataCellStyle({
        val: rawVal,
        col,
        isZebra,
        isTotalRow: isTotal,
        hasHyperlink: Boolean(cell.l?.Target),
      });
      cellStyles.set(addr, styleId);

      if (r <= 255 && !mergedSpanCells.has(addr)) {
        const est = estimateCellVisualWidth(rawVal, col);
        if (est > colWidths[c]) colWidths[c] = est;
      }
    }

    const clampedWidths = colWidths.map((w) => Math.max(10, Math.min(52, w)));
    const hpt = computeDataRowHeight(rowValues, clampedWidths, isTotal);
    rowsInfo[r] = { hpt };
    rowHeightsByRow1.set(r + 1, hpt);
  }

  newWs['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: Math.max(0, aoa.length - 1), c: lastColIdx },
  });
  newWs['!cols'] = colWidths.map(
    (w): ColInfo => ({ wch: Math.max(10, Math.min(52, w)) }),
  );
  newWs['!rows'] = rowsInfo;
  if (origMerges.length > 0) {
    newWs['!merges'] = origMerges;
  }
  if (origWs['!autofilter']) {
    newWs['!autofilter'] = origWs['!autofilter'];
  }

  const freezeRow =
    firstDetectedHeaderRow0 !== null ? firstDetectedHeaderRow0 + 1 : 1;

  return {
    ws: newWs,
    plan: {
      freezeRow,
      rowHeightsByRow1,
      cellStyles,
    },
  };
}

function applyPostProcessToWorksheetXml(
  rawXml: string,
  plan: SheetPostProcessPlan,
  isFirstSheet: boolean,
): string {
  let xml = rawXml;

  // 1. Inmovilizar paneles (<pane ... state="frozen"/> dentro de <sheetView>)
  if (plan.freezeRow > 0) {
    const topLeft = `A${plan.freezeRow + 1}`;
    const paneXml = `<pane ySplit="${plan.freezeRow}" topLeftCell="${topLeft}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="${topLeft}" sqref="${topLeft}"/>`;

    if (/<sheetView\b[^>]*\/>/.test(xml)) {
      xml = xml.replace(
        /<sheetView\b([^>]*?)\/>/,
        (_m, attrs: string) => {
          const withTab =
            isFirstSheet && !/\btabSelected=/.test(attrs)
              ? ` tabSelected="1"${attrs}`
              : attrs;
          return `<sheetView${withTab}>${paneXml}</sheetView>`;
        },
      );
    } else if (!/<pane\b/.test(xml)) {
      xml = xml.replace(
        /<sheetView\b([^>]*)>/,
        (_m, attrs: string) => `<sheetView${attrs}>${paneXml}`,
      );
    }
  }

  // 2. Asegurar alturas ht y customHeight="1" en cada <row r="...">
  if (plan.rowHeightsByRow1.size > 0) {
    xml = xml.replace(
      /<row\b([^>]*?)(\/?)>/g,
      (fullMatch, attrs: string, selfClose: string) => {
        const rMatch = /\br="(\d+)"/.exec(attrs);
        if (!rMatch) return fullMatch;
        const row1 = Number.parseInt(rMatch[1], 10);
        const hpt = plan.rowHeightsByRow1.get(row1);
        if (!hpt) return fullMatch;
        let nextAttrs = attrs
          .replace(/\s+\bht="[^"]*"/g, '')
          .replace(/\s+\bcustomHeight="[^"]*"/g, '');
        nextAttrs = `${nextAttrs} ht="${hpt}" customHeight="1"`;
        return `<row${nextAttrs}${selfClose}>`;
      },
    );
  }

  // 3. Inyectar atributo de estilo s="..." en cada celda <c r="..."> (y limpiar cualquier s heredado)
  xml = xml.replace(
    /<c(\s[^>]*?)(\/?)>/g,
    (fullMatch, rawAttrs: string, selfClose: string) => {
      const refMatch = /\br="([A-Z]+\d+)"/.exec(rawAttrs);
      if (!refMatch) return fullMatch;
      const cellRef = refMatch[1];
      const styleId = plan.cellStyles.get(cellRef) ?? 0;
      const cleanedAttrs = rawAttrs.replace(/\s+\bs="[^"]*"/g, '');
      if (styleId <= 0) {
        return `<c${cleanedAttrs}${selfClose}>`;
      }
      const withStyle = cleanedAttrs.replace(
        /\br="([A-Z]+\d+)"/,
        `r="$1" s="${styleId}"`,
      );
      return `<c${withStyle}${selfClose}>`;
    },
  );

  return xml;
}

/**
 * Transforma un `WorkBook` de SheetJS en un binario `.xlsx` institucional (OOXML ISO/IEC 29500)
 * con cabezote Universidad Simón Bolívar, tipificación numérica/contable semántica, enlaces clicables,
 * píldoras de estado/cuartil, paneles inmovilizados, autofiltro y ajuste óptimo de columnas.
 */
export async function buildStyledInstitutionalWorkbookBytes(
  wb: WorkBook,
  options?: StyledExcelOptions,
): Promise<Uint8Array> {
  const XLSX = await import('xlsx');
  const PizZipMod = await import('pizzip');
  const PizZip =
    PizZipMod.default ||
    (PizZipMod as unknown as typeof PizZipMod.default);

  const includeBanner = options?.includeBanner !== false;
  const fechaColombia = formatColombiaTimestamp();

  const workingWb = XLSX.utils.book_new();
  workingWb.Props = {
    Title: options?.reportTitle || 'Reporte Institucional SIGED Unisimón',
    Subject:
      options?.subtitle ||
      'Sistema Integrado de Gestión Editorial — Universidad Simón Bolívar',
    Author: 'SIGED · Departamento de Publicaciones — Universidad Simón Bolívar',
    Company: 'Universidad Simón Bolívar',
    CreatedDate: new Date(),
    ...wb.Props,
  };

  const sheetPlans: SheetPostProcessPlan[] = [];
  const usedSheetNames = new Set<string>();

  const sourceSheetNames = wb.SheetNames || [];
  for (let idx = 0; idx < sourceSheetNames.length; idx += 1) {
    const rawSheetName = sourceSheetNames[idx];
    const safeSheetName = sanitizeExcelSheetName(
      rawSheetName,
      usedSheetNames,
      idx + 1,
    );
    const origWs = wb.Sheets?.[rawSheetName];

    if (!origWs) {
      const emptyWs = XLSX.utils.aoa_to_sheet([]);
      XLSX.utils.book_append_sheet(workingWb, emptyWs, safeSheetName);
      sheetPlans.push({
        freezeRow: 0,
        rowHeightsByRow1: new Map(),
        cellStyles: new Map(),
      });
      continue;
    }

    const aoa = XLSX.utils.sheet_to_json<unknown[]>(origWs, {
      header: 1,
      raw: true,
      defval: '',
    });

    if (aoa.length === 0) {
      const emptyCopy: WorkSheet = { ...origWs };
      XLSX.utils.book_append_sheet(workingWb, emptyCopy, safeSheetName);
      sheetPlans.push({
        freezeRow: 0,
        rowHeightsByRow1: new Map(),
        cellStyles: new Map(),
      });
      continue;
    }

    const hasRow0Merge = (origWs['!merges'] || []).some((m) => m.s.r === 0);
    const row0NonEmpty = countNonEmptyCells(aoa[0] || []);
    let maxSubsequentNonEmptyCols = 0;
    for (let r = 1; r < Math.min(aoa.length, 40); r += 1) {
      const cnt = countNonEmptyCells(aoa[r] || []);
      if (cnt > maxSubsequentNonEmptyCols) {
        maxSubsequentNonEmptyCols = cnt;
      }
    }
    const alreadyCustomLayout =
      hasRow0Merge || (row0NonEmpty <= 1 && maxSubsequentNonEmptyCols >= 3);

    if (alreadyCustomLayout && includeBanner) {
      const built = buildCustomCoverWorksheet({
        XLSX,
        origWs,
        aoa,
      });
      XLSX.utils.book_append_sheet(workingWb, built.ws, safeSheetName);
      sheetPlans.push(built.plan);
    } else {
      const built = buildStandardTabularWorksheet({
        XLSX,
        origWs,
        aoa,
        rawSheetName,
        options,
        fechaColombia,
        insertBanner: includeBanner && !hasRow0Merge,
      });
      XLSX.utils.book_append_sheet(workingWb, built.ws, safeSheetName);
      sheetPlans.push(built.plan);
    }
  }

  // Preservar visibilidad de hojas ocultas si existían en wb.Workbook.Sheets
  if (wb.Workbook?.Sheets && wb.Workbook.Sheets.length > 0) {
    if (!workingWb.Workbook) workingWb.Workbook = {};
    workingWb.Workbook.Sheets = workingWb.SheetNames.map((name, i) => ({
      name,
      Hidden: wb.Workbook?.Sheets?.[i]?.Hidden,
    }));
  }

  // Caso borde: workbook sin hojas (Excel exige al menos 1 worksheet válida)
  if (workingWb.SheetNames.length === 0) {
    const fallbackWs = XLSX.utils.aoa_to_sheet([['Sin registros disponibles']]);
    XLSX.utils.book_append_sheet(workingWb, fallbackWs, 'Reporte');
    sheetPlans.push({
      freezeRow: 0,
      rowHeightsByRow1: new Map(),
      cellStyles: new Map(),
    });
  }

  const rawOut = XLSX.write(workingWb, {
    type: 'array',
    bookType: 'xlsx',
    bookSST: true,
  }) as ArrayBuffer | Uint8Array | number[];

  const rawBytes =
    rawOut instanceof Uint8Array
      ? rawOut
      : rawOut instanceof ArrayBuffer
        ? new Uint8Array(rawOut)
        : new Uint8Array(rawOut);

  const zip = new PizZip(rawBytes);

  // 1. Reemplazar xl/styles.xml con la hoja de estilos ejecutiva ISO/IEC 29500
  zip.file('xl/styles.xml', buildInstitutionalStylesXml());

  // 2. Normalizar _xlnm._FilterDatabase en xl/workbook.xml con referencias absolutas y hidden="1"
  const wbXmlEntry = zip.file('xl/workbook.xml');
  if (wbXmlEntry) {
    let wbXml = wbXmlEntry.asText();
    wbXml = wbXml.replace(
      /<definedName\b([^>]*?\bname="_xlnm\._FilterDatabase"[^>]*?)>([^<]+)<\/definedName>/g,
      (_m, attrs: string, refText: string) => {
        const withHidden = /\bhidden=/.test(attrs)
          ? attrs
          : `${attrs} hidden="1"`;
        const absRef = refText.replace(
          /!([A-Z]+)(\d+):([A-Z]+)(\d+)$/,
          (_rm, c1: string, r1: string, c2: string, r2: string) =>
            `!$${c1}$${r1}:$${c2}$${r2}`,
        );
        return `<definedName${withHidden}>${absRef}</definedName>`;
      },
    );
    zip.file('xl/workbook.xml', wbXml);
  }

  // 3. Post-procesar cada xl/worksheets/sheet{i}.xml
  for (let idx = 0; idx < sheetPlans.length; idx += 1) {
    const sheetPath = `xl/worksheets/sheet${idx + 1}.xml`;
    const sheetEntry = zip.file(sheetPath);
    if (!sheetEntry) continue;
    const updatedXml = applyPostProcessToWorksheetXml(
      sheetEntry.asText(),
      sheetPlans[idx],
      idx === 0,
    );
    zip.file(sheetPath, updatedXml);
  }

  return zip.generate({
    type: 'uint8array',
    compression: 'DEFLATE',
  });
}

function normalizeExcelFileName(fileName: string): string {
  const trimmed = fileName
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .trim();
  const base = trimmed || 'Reporte_SIGED_Unisimon.xlsx';
  return /\.xlsx$/i.test(base) ? base : `${base}.xlsx`;
}

/**
 * Estiliza un `WorkBook` institucionalmente y dispara su descarga directa en el navegador.
 */
export async function downloadStyledInstitutionalWorkbook(
  wb: WorkBook,
  fileName: string,
  options?: StyledExcelOptions,
): Promise<void> {
  const bytes = await buildStyledInstitutionalWorkbookBytes(wb, options);
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }

  const cleanFileName = normalizeExcelFileName(fileName);
  const safeArrayBuffer = new Uint8Array(bytes).buffer;
  const blob = new Blob([safeArrayBuffer], { type: XLSX_MIME_TYPE });
  const objectUrl = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = cleanFileName;
  anchor.rel = 'noopener';
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1500);
}
