import fs from 'fs';
import path from 'path';
import { getArticlesServiceClient, ARTICLES_BUCKET } from './articlesCloudStore';

export const SCIMAGO_CLOUD_PATH = 'state/scimago_master_index.json';

export interface ScimagoCategoryQuartile {
  name: string;
  quartile: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C';
}

export interface ScimagoJournalRecord {
  sid: string;              // Sourceid in Scopus/SCImago
  r: number;                // Global Rank
  t: string;                // Title
  i: string[];              // Normalized 8-char ISSNs (e.g. ["25904566", "01247441"])
  p: string;                // Publisher
  oa: boolean;              // Open Access
  oad: boolean;             // Open Access Diamond
  sjr: number | null;       // Numeric SJR (e.g. 0.296)
  q: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C'; // SJR Best Quartile
  h: number;                // SCImago H-index
  d1: number;               // Total Docs (year)
  d3: number;               // Total Docs (previous 3 years)
  c2: number | null;        // Citations / Doc (2 years)
  co: string;               // Country
  cov: string;              // Coverage string (e.g. "2020-2025")
  cats: ScimagoCategoryQuartile[]; // Exact SJR quartiles per category
}

export interface ScimagoCloudPayload {
  year: number;
  updatedAt: string;
  totalJournals: number;
  records: ScimagoJournalRecord[];
}

interface ScimagoMemoryIndex {
  year: number;
  updatedAt: string;
  totalJournals: number;
  byIssn: Map<string, ScimagoJournalRecord>;
  byTitle: Map<string, ScimagoJournalRecord>;
}

declare global {
  // eslint-disable-next-line no-var
  var __scimagoMemIndex: ScimagoMemoryIndex | undefined;
}

function splitSemicolonCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ';' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseScimagoDecimal(val: string | undefined): number | null {
  if (!val) return null;
  const n = parseFloat(val.replace(',', '.'));
  return isNaN(n) ? null : n;
}

function normalizeTitleKey(t: string): string {
  return (t || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeIssnCompact(issn: string): string {
  return (issn || '').replace(/[^0-9Xx]/g, '').toUpperCase();
}

export function parseScimagoCsvContent(csvContent: string, explicitYear?: number): ScimagoCloudPayload {
  const cleanText = csvContent.replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('El archivo CSV de SCImago está vacío o no tiene filas válidas.');
  }

  const header = splitSemicolonCsvLine(lines[0]);
  const colIdx = (pattern: RegExp, fallback: number) => {
    const idx = header.findIndex((h) => pattern.test(h));
    return idx >= 0 ? idx : fallback;
  };

  // Detect year from "Total Docs. (2025)" header if not explicitly passed
  let detectedYear = explicitYear || 2025;
  const docsYearHeader = header.find((h) => /Total Docs\.\s*\((\d{4})\)/i.test(h));
  if (!explicitYear && docsYearHeader) {
    const m = docsYearHeader.match(/\((\d{4})\)/);
    if (m) detectedYear = parseInt(m[1], 10);
  }

  const iRank = colIdx(/^Rank$/i, 0);
  const iSid = colIdx(/^Sourceid$/i, 1);
  const iTitle = colIdx(/^Title$/i, 2);
  const iIssn = colIdx(/^Issn$/i, 4);
  const iPub = colIdx(/^Publisher$/i, 5);
  const iOA = colIdx(/^Open Access$/i, 6);
  const iOAD = colIdx(/^Open Access Diamond$/i, 7);
  const iSjr = colIdx(/^SJR$/i, 8);
  const iBestQ = colIdx(/^SJR Best Quartile$/i, 9);
  const iH = colIdx(/^H index$/i, 10);
  const iDocs1 = colIdx(/^Total Docs\.\s*\(\d{4}\)$/i, 11);
  const iDocs3 = colIdx(/^Total Docs\.\s*\(3years\)$/i, 12);
  const iCites2 = colIdx(/^Citations \/ Doc\.\s*\(2years\)$/i, 16);
  const iCountry = colIdx(/^Country$/i, 20);
  const iCov = colIdx(/^Coverage$/i, 23);
  const iCats = colIdx(/^Categories$/i, 24);

  const records: ScimagoJournalRecord[] = [];

  for (let idx = 1; idx < lines.length; idx++) {
    const cols = splitSemicolonCsvLine(lines[idx]);
    if (cols.length < 10) continue;

    const title = cols[iTitle] || '';
    if (!title) continue;

    const rawIssns = (cols[iIssn] || '')
      .split(',')
      .map((s) => normalizeIssnCompact(s))
      .filter((s) => s.length === 8);

    const rawQ = (cols[iBestQ] || '').toUpperCase();
    const bestQ: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C' =
      rawQ === 'Q1' || rawQ === 'Q2' || rawQ === 'Q3' || rawQ === 'Q4' ? rawQ : 'S/C';

    const catsRaw = cols[iCats] || '';
    const cats: ScimagoCategoryQuartile[] = [];
    for (const part of catsRaw.split(';')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const m = trimmed.match(/^(.*?)\s*\((Q[1-4])\)\s*$/i);
      if (m) {
        cats.push({
          name: m[1].trim(),
          quartile: m[2].toUpperCase() as 'Q1' | 'Q2' | 'Q3' | 'Q4',
        });
      } else {
        cats.push({ name: trimmed, quartile: bestQ });
      }
    }

    records.push({
      sid: cols[iSid] || '',
      r: parseInt(cols[iRank] || '0', 10) || idx,
      t: title,
      i: rawIssns,
      p: cols[iPub] || '',
      oa: /^yes$/i.test(cols[iOA] || ''),
      oad: /^yes$/i.test(cols[iOAD] || ''),
      sjr: parseScimagoDecimal(cols[iSjr]),
      q: bestQ,
      h: parseInt(cols[iH] || '0', 10) || 0,
      d1: parseInt(cols[iDocs1] || '0', 10) || 0,
      d3: parseInt(cols[iDocs3] || '0', 10) || 0,
      c2: parseScimagoDecimal(cols[iCites2]),
      co: cols[iCountry] || '',
      cov: cols[iCov] || '',
      cats,
    });
  }

  return {
    year: detectedYear,
    updatedAt: new Date().toISOString(),
    totalJournals: records.length,
    records,
  };
}

function buildMemoryIndex(payload: ScimagoCloudPayload): ScimagoMemoryIndex {
  const byIssn = new Map<string, ScimagoJournalRecord>();
  const byTitle = new Map<string, ScimagoJournalRecord>();

  for (const rec of payload.records) {
    for (const issn of rec.i) {
      if (!byIssn.has(issn)) byIssn.set(issn, rec);
    }
    const tKey = normalizeTitleKey(rec.t);
    if (tKey && !byTitle.has(tKey)) byTitle.set(tKey, rec);
  }

  return {
    year: payload.year,
    updatedAt: payload.updatedAt,
    totalJournals: payload.totalJournals,
    byIssn,
    byTitle,
  };
}

export async function saveScimagoCloudPayload(payload: ScimagoCloudPayload): Promise<void> {
  const admin = getArticlesServiceClient();
  const buf = Buffer.from(JSON.stringify(payload), 'utf8');
  const { error } = await admin.storage.from(ARTICLES_BUCKET).upload(SCIMAGO_CLOUD_PATH, buf, {
    contentType: 'application/json',
    upsert: true,
  });
  if (error) {
    throw new Error(`Error guardando índice SCImago en Supabase Storage: ${error.message}`);
  }
  globalThis.__scimagoMemIndex = buildMemoryIndex(payload);
}

export async function getScimagoMemoryIndex(): Promise<ScimagoMemoryIndex | null> {
  if (globalThis.__scimagoMemIndex) {
    return globalThis.__scimagoMemIndex;
  }

  // 1. Try downloading from Supabase Cloud Storage
  try {
    const admin = getArticlesServiceClient();
    const { data: blob, error } = await admin.storage.from(ARTICLES_BUCKET).download(SCIMAGO_CLOUD_PATH);
    if (!error && blob) {
      const payload = JSON.parse(await blob.text()) as ScimagoCloudPayload;
      if (payload && Array.isArray(payload.records) && payload.records.length > 0) {
        globalThis.__scimagoMemIndex = buildMemoryIndex(payload);
        return globalThis.__scimagoMemIndex;
      }
    }
  } catch {
    // Fallback to local CSV if present
  }

  // 2. Fallback: parse local scimagojr *.csv in workspace root and upload to cloud automatically!
  try {
    const rootDir = process.cwd();
    const files = fs
      .readdirSync(rootDir)
      .filter((f) => /^scimagojr.*\.csv$/i.test(f))
      .sort()
      .reverse();
    if (files.length > 0) {
      const csvPath = path.join(rootDir, files[0]);
      const csvText = fs.readFileSync(csvPath, 'utf8');
      const payload = parseScimagoCsvContent(csvText);
      await saveScimagoCloudPayload(payload).catch(() => {});
      globalThis.__scimagoMemIndex = buildMemoryIndex(payload);
      return globalThis.__scimagoMemIndex;
    }
  } catch {
    // Ignore when running on serverless without local CSV
  }

  return null;
}

export async function lookupJournalInScimago(params: {
  issns?: Array<string | null | undefined>;
  title?: string | null;
}): Promise<{ year: number; record: ScimagoJournalRecord } | null> {
  const idx = await getScimagoMemoryIndex();
  if (!idx) return null;

  for (const raw of params.issns || []) {
    if (!raw) continue;
    const clean = normalizeIssnCompact(raw);
    if (clean.length === 8 && idx.byIssn.has(clean)) {
      return { year: idx.year, record: idx.byIssn.get(clean)! };
    }
  }

  if (params.title) {
    const tKey = normalizeTitleKey(params.title);
    if (tKey && idx.byTitle.has(tKey)) {
      return { year: idx.year, record: idx.byTitle.get(tKey)! };
    }
  }

  return null;
}

export interface ScimagoFreshnessStatus {
  loaded: boolean;
  loadedYear: number | null;
  expectedYear: number;
  totalJournals: number;
  updatedAt: string | null;
  status: 'up_to_date' | 'upcoming_window' | 'outdated';
  severity: 'ok' | 'info' | 'warning' | 'critical';
  nextExpectedWindow: string;
  title: string;
  message: string;
  downloadUrl: string;
}

/**
 * Evalúa si el archivo maestro anual de SCImago está vigente o requiere actualización.
 * Regla oficial SCImago: el ranking del año (Y - 1) se publica anualmente entre abril y mayo del año Y.
 * Además, si Scopus API ya reporta un año SJR mayor (detectedSjrYearInScopus > loadedYear), dispara alerta inmediata.
 */
export async function evaluateScimagoFreshness(detectedSjrYearInScopus?: number | null): Promise<ScimagoFreshnessStatus> {
  const idx = await getScimagoMemoryIndex();
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0 = Enero, 3 = Abril, 4 = Mayo
  const downloadUrl = 'https://www.scimagojr.com/journalrank.php';

  // Desde mayo (mes >= 4) ya debe estar cargado (currentYear - 1); entre enero y abril sigue vigente (currentYear - 2)
  const calendarExpectedYear = currentMonth >= 4 ? currentYear - 1 : currentYear - 2;
  const expectedYear = Math.max(calendarExpectedYear, detectedSjrYearInScopus || 0);

  if (!idx) {
    return {
      loaded: false,
      loadedYear: null,
      expectedYear,
      totalJournals: 0,
      updatedAt: null,
      status: 'outdated',
      severity: 'critical',
      nextExpectedWindow: `Mayo ${currentYear}`,
      title: '🚨 Base anual de cuartiles SCImago no cargada',
      message: `No se encontró el catálogo anual de SCImago en la nube. Descargue el CSV oficial (${expectedYear}) desde scimagojr.com y cárguelo en Revistas → CSV Anual SCImago.`,
      downloadUrl,
    };
  }

  // Caso 1: Scopus API ya detectó un nuevo año SJR publicado o ya pasó mayo sin subir el nuevo corte
  if (idx.year < expectedYear) {
    const isCritical = (detectedSjrYearInScopus && detectedSjrYearInScopus > idx.year) || currentMonth >= 5 || idx.year < expectedYear - 1;
    return {
      loaded: true,
      loadedYear: idx.year,
      expectedYear,
      totalJournals: idx.totalJournals,
      updatedAt: idx.updatedAt,
      status: 'outdated',
      severity: isCritical ? 'critical' : 'warning',
      nextExpectedWindow: 'Disponible ahora',
      title: `🔔 Actualizar archivo anual SCImago: disponible corte ${expectedYear} (actual: ${idx.year})`,
      message: `El catálogo cargado corresponde a SCImago ${idx.year} y ya corresponde actualizar al corte ${expectedYear}. Ingrese a scimagojr.com, haga clic en "Download data" y suba el nuevo CSV en el módulo de Revistas.`,
      downloadUrl,
    };
  }

  // Caso 2: Estamos en abril (mes === 3) y el corte cargado es currentYear - 2 -> aviso preventivo de ventana anual
  if (currentMonth === 3 && idx.year === currentYear - 2) {
    return {
      loaded: true,
      loadedYear: idx.year,
      expectedYear: currentYear - 1,
      totalJournals: idx.totalJournals,
      updatedAt: idx.updatedAt,
      status: 'upcoming_window',
      severity: 'info',
      nextExpectedWindow: `Abril – Mayo ${currentYear}`,
      title: `📅 Próxima actualización anual SCImago ${currentYear - 1} (ventana abril–mayo)`,
      message: `SCImago suele publicar entre finales de abril y mayo el ranking ${currentYear - 1}. Revise periódicamente scimagojr.com para descargar y subir el nuevo CSV apenas salga.`,
      downloadUrl,
    };
  }

  // Caso 3: Totalmente al día (ej. en 2026 con SCImago 2025 cargado -> vigente hasta mayo de 2027)
  const nextUpdateYear = idx.year + 2;
  return {
    loaded: true,
    loadedYear: idx.year,
    expectedYear,
    totalJournals: idx.totalJournals,
    updatedAt: idx.updatedAt,
    status: 'up_to_date',
    severity: 'ok',
    nextExpectedWindow: `Mayo ${nextUpdateYear}`,
    title: `Base SCImago ${idx.year} al día (${idx.totalJournals.toLocaleString('es-CO')} revistas)`,
    message: `Cuartiles oficiales SJR ${idx.year} activos en toda la plataforma. El sistema generará alerta automática de renovación en abril–mayo de ${nextUpdateYear} (o antes si Scopus detecta un nuevo corte SJR).`,
    downloadUrl,
  };
}
