import fs from 'fs';
import path from 'path';
import { getArticlesServiceClient } from './articlesCloudStore';
import { fetchAllPgRows } from './docentesRelationalEngine';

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
  const bySid = new Map<string, any>();
  for (let idx = 0; idx < payload.records.length; idx++) {
    const r = payload.records[idx];
    const sid = String(r.sid || `sjr-${idx + 1}`);
    bySid.set(sid, {
      source_id: sid,
      global_rank: r.r != null ? Number(r.r) : null,
      title: String(r.t || 'Untitled'),
      issns: Array.isArray(r.i) ? r.i : [],
      publisher: r.p || null,
      open_access: Boolean(r.oa),
      open_access_diamond: Boolean(r.oad),
      sjr: r.sjr != null ? Number(r.sjr) : null,
      best_quartile: r.q || 'S/C',
      h_index: Number(r.h || 0),
      total_docs_year: Number(r.d1 || 0),
      total_docs_3years: Number(r.d3 || 0),
      cites_per_doc_2y: r.c2 != null ? Number(r.c2) : null,
      country: r.co || null,
      coverage: r.cov || null,
      categories: Array.isArray(r.cats) ? r.cats : [],
      year: Number(payload.year),
    });
  }
  const allRows = Array.from(bySid.values());
  const batchSize = 500;
  for (let i = 0; i < allRows.length; i += batchSize * 4) {
    const chunks: any[][] = [];
    for (let k = 0; k < 4 && i + k * batchSize < allRows.length; k++) {
      chunks.push(allRows.slice(i + k * batchSize, i + (k + 1) * batchSize));
    }
    await Promise.all(
      chunks.map(async (chunk) => {
        const { error } = await admin.from('scimago_journals').upsert(chunk, { onConflict: 'source_id' });
        if (error) throw new Error(`Error guardando tabla scimago_journals: ${error.message}`);
      })
    );
  }
  await admin.from('scimago_sync_meta').upsert(
    {
      id: 'current',
      year: Number(payload.year),
      total_journals: allRows.length,
      updated_at: payload.updatedAt || new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  globalThis.__scimagoMemIndex = buildMemoryIndex(payload);
}

function mapPgRowToScimagoRecord(r: any): ScimagoJournalRecord {
  return {
    sid: r.source_id,
    r: Number(r.global_rank || 0),
    t: r.title,
    i: Array.isArray(r.issns) ? r.issns : [],
    p: r.publisher || '',
    oa: Boolean(r.open_access),
    oad: Boolean(r.open_access_diamond),
    sjr: r.sjr != null ? Number(r.sjr) : null,
    q: (r.best_quartile as any) || 'S/C',
    h: Number(r.h_index || 0),
    d1: Number(r.total_docs_year || 0),
    d3: Number(r.total_docs_3years || 0),
    c2: r.cites_per_doc_2y != null ? Number(r.cites_per_doc_2y) : null,
    co: r.country || '',
    cov: r.coverage || '',
    cats: Array.isArray(r.categories) ? r.categories : [],
  };
}

export async function getScimagoMemoryIndex(): Promise<ScimagoMemoryIndex | null> {
  if (globalThis.__scimagoMemIndex) {
    return globalThis.__scimagoMemIndex;
  }

  // 1. Load from PostgreSQL tables (`scimago_sync_meta` + `scimago_journals`)
  try {
    const admin = getArticlesServiceClient();
    const { data: meta } = await admin.from('scimago_sync_meta').select('*').eq('id', 'current').maybeSingle();
    if (meta && Number(meta.total_journals) > 0) {
      const rows = await fetchAllPgRows<any>(admin, 'scimago_journals', '*');
      if (rows.length > 0) {
        const payload: ScimagoCloudPayload = {
          year: Number(meta.year),
          updatedAt: meta.updated_at,
          totalJournals: rows.length,
          records: rows.map(mapPgRowToScimagoRecord),
        };
        globalThis.__scimagoMemIndex = buildMemoryIndex(payload);
        return globalThis.__scimagoMemIndex;
      }
    }
  } catch {
    // Fallback to local CSV if present
  }

  // 2. Fallback: parse local scimagojr *.csv in workspace root and persist to PostgreSQL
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
  if (globalThis.__scimagoMemIndex) {
    const idx = globalThis.__scimagoMemIndex;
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

  // Fast indexed PostgreSQL lookup (< 5ms via GIN index on issns / B-tree on lower(title)) without hydrating 32k rows!
  const admin = getArticlesServiceClient();
  const cleanIssns = (params.issns || [])
    .map((x) => (x ? normalizeIssnCompact(x) : ''))
    .filter((x) => x.length === 8);

  if (cleanIssns.length > 0) {
    const { data: hit } = await admin
      .from('scimago_journals')
      .select('*')
      .overlaps('issns', cleanIssns)
      .limit(1)
      .maybeSingle();
    if (hit) {
      return { year: Number(hit.year || 2025), record: mapPgRowToScimagoRecord(hit) };
    }
  }

  if (params.title && params.title.trim()) {
    const { data: hitTitle } = await admin
      .from('scimago_journals')
      .select('*')
      .ilike('title', params.title.trim())
      .limit(1)
      .maybeSingle();
    if (hitTitle) {
      return { year: Number(hitTitle.year || 2025), record: mapPgRowToScimagoRecord(hitTitle) };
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
  const admin = getArticlesServiceClient();
  let metaInfo: { year: number; totalJournals: number; updatedAt: string | null } | null = null;
  if (globalThis.__scimagoMemIndex) {
    metaInfo = {
      year: globalThis.__scimagoMemIndex.year,
      totalJournals: globalThis.__scimagoMemIndex.totalJournals,
      updatedAt: globalThis.__scimagoMemIndex.updatedAt,
    };
  } else {
    const { data: meta } = await admin.from('scimago_sync_meta').select('*').eq('id', 'current').maybeSingle();
    if (meta && Number(meta.total_journals) > 0) {
      metaInfo = {
        year: Number(meta.year),
        totalJournals: Number(meta.total_journals),
        updatedAt: meta.updated_at || null,
      };
    }
  }
  const idx = metaInfo;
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
