import type { SupabaseClient } from '@supabase/supabase-js';
import {
  lookupJournalMetadataLive,
  type LiveJournalLookupResult,
} from './liveDataEngine';
import {
  dimensionsDslQuery,
  isDimensionsConfigured,
} from './dimensionsEngine';
import {
  normalizeIssnCompact,
  type ScimagoCategoryQuartile,
} from './scimagoEngine';
import { computeJournalDiscontinuationRisk } from './journalDiscontinuationPredictor';

export type JournalShieldTier =
  | 'VERDE_SEGURA'
  | 'AMARILLO_OBSERVACION'
  | 'ROJO_BLOQUEO';

export interface JournalLossShieldVerdict {
  evaluated: boolean;
  found: boolean;
  resolvedTitle: string | null;
  publisher: string | null;
  issn: string | null;
  shieldTier: JournalShieldTier;
  shieldTitle: string;
  shieldReason: string;
  quartile: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C';
  inScopus: boolean;
  scopusActive: boolean;
  scopusDiscontinuedWarning: string | null;
  predictiveScore: number | null;
  predictiveTierLabel: string | null;
  scopeMismatch: boolean;
  volumeInflationAlert: boolean;
  hijackAlert: string | null;
  dimensionsFcrAvg: number | null;
  inDoaj: boolean;
  extractedDomain: string | null;
  urlDomainWarning: string | null;
  urlDomainCritical: boolean;
  checkedAt: string;
}

export interface BatchJournalShieldSummary {
  found: boolean;
  resolvedTitle: string | null;
  publisher: string | null;
  issn: string | null;
  shieldTier: JournalShieldTier;
  shieldTitle: string;
  shieldReason: string;
  quartile: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C';
  inScopus: boolean;
  scopusActive: boolean;
  scopusDiscontinuedWarning: string | null;
  predictiveScore: number | null;
  predictiveTierLabel: string | null;
  scopeMismatch: boolean;
  volumeInflationAlert: boolean;
  hijackAlert: string | null;
  dimensionsFcrAvg: number | null;
  inDoaj: boolean;
  extractedDomain: string | null;
  urlDomainWarning: string | null;
  urlDomainCritical: boolean;
}

/* ─── Caché en Memoria TTL 30 Minutos ────────────────────────────────────── */

const SHIELD_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;

const liveJournalLookupCache = new Map<
  string,
  { expiresAt: number; value: LiveJournalLookupResult }
>();

const dimensionsFcrCache = new Map<
  string,
  { expiresAt: number; value: number | null }
>();

function pruneMapIfNeeded<V>(map: Map<string, { expiresAt: number; value: V }>) {
  if (map.size <= MAX_CACHE_ENTRIES) return;
  const now = Date.now();
  for (const [k, entry] of map.entries()) {
    if (entry.expiresAt <= now) {
      map.delete(k);
    }
  }
  if (map.size > MAX_CACHE_ENTRIES) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) {
      map.delete(firstKey);
    }
  }
}

/* ─── Utilidades de Normalización y Validación Anti-Clonación ────────────── */

const PLACEHOLDER_JOURNAL_TITLES = new Set([
  'por definir',
  'por definir en seleccion',
  'por verificar',
  'sin definir',
  'sn',
  'na',
]);

function normalizeTitleKey(raw?: string | null): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPlaceholderJournalName(raw?: string | null): boolean {
  const norm = normalizeTitleKey(raw);
  return !norm || PLACEHOLDER_JOURNAL_TITLES.has(norm);
}

export function extractFormattedIssn(raw?: string | null): string | null {
  const text = String(raw || '').trim();
  if (!text) return null;
  const hyphenMatch = text.match(/\b(\d{4})-?(\d{3}[\dXx])\b/);
  if (hyphenMatch) {
    return `${hyphenMatch[1]}-${hyphenMatch[2].toUpperCase()}`;
  }
  const compact = normalizeIssnCompact(text);
  if (/^\d{7}[\dX]$/.test(compact)) {
    return `${compact.slice(0, 4)}-${compact.slice(4)}`;
  }
  return null;
}

function extractAllCompactIssns(raw?: string | null): string[] {
  const text = String(raw || '').trim();
  if (!text) return [];
  const matches = text.match(/\d{4}-?\d{3}[\dXx]/g) || [];
  const out = new Set<string>();
  for (const m of matches) {
    const c = normalizeIssnCompact(m);
    if (c.length === 8) out.add(c);
  }
  const direct = normalizeIssnCompact(text);
  if (/^\d{7}[\dX]$/.test(direct)) {
    out.add(direct);
  }
  return Array.from(out);
}

const HIGH_RISK_HIJACK_TLDS = new Set([
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'xyz',
  'top',
  'click',
  'loan',
  'work',
  'buzz',
  'icu',
  'monster',
  'rest',
  'fit',
  'shop',
  'pw',
  'bid',
  'win',
]);

const FREE_HOSTING_SUFFIXES = [
  'blogspot.com',
  'wordpress.com',
  'wixsite.com',
  'weebly.com',
  '000webhostapp.com',
  'sites.google.com',
  'godaddysites.com',
  'jimdosite.com',
];

export function evaluateJournalUrlSafety(
  rawUrl?: string | null,
  hijackAlert?: string | null
): {
  extractedDomain: string | null;
  urlDomainWarning: string | null;
  urlDomainCritical: boolean;
} {
  const cleanUrl = String(rawUrl || '').trim();
  const cleanHijack = String(hijackAlert || '').trim() || null;

  if (!cleanUrl) {
    if (cleanHijack) {
      return {
        extractedDomain: null,
        urlDomainWarning: `Alerta de clonación (Hijacked Journal) registrada para esta revista: ${cleanHijack}`,
        urlDomainCritical: true,
      };
    }
    return {
      extractedDomain: null,
      urlDomainWarning: null,
      urlDomainCritical: false,
    };
  }

  const usesInsecureHttp = /^http:\/\//i.test(cleanUrl);
  const candidateWithProto = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(cleanUrl)
    ? cleanUrl
    : `https://${cleanUrl}`;

  let parsed: URL;
  try {
    parsed = new URL(candidateWithProto);
  } catch {
    return {
      extractedDomain: null,
      urlDomainWarning:
        'La URL ingresada no tiene un formato de dirección web válido. Verifica el enlace oficial del sistema editorial.',
      urlDomainCritical: Boolean(cleanHijack),
    };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '').trim();
  if (!hostname || !hostname.includes('.')) {
    return {
      extractedDomain: hostname || null,
      urlDomainWarning:
        'El dominio ingresado está incompleto. Ingresa la URL completa del portal de envío (ej. https://...).',
      urlDomainCritical: Boolean(cleanHijack),
    };
  }

  if (cleanHijack) {
    return {
      extractedDomain: hostname,
      urlDomainWarning: `Alerta crítica de revista clonada (Hijacked Journal) asociada a esta fuente (${cleanHijack}). Confirma el enlace oficial desde Scopus Source Page antes de postular o pagar.`,
      urlDomainCritical: true,
    };
  }

  if (usesInsecureHttp) {
    return {
      extractedDomain: hostname,
      urlDomainWarning: `El portal ${hostname} utiliza conexión HTTP sin cifrado TLS (http://), señal crítica de portal clonado o inseguro para trámites y pagos editoriales.`,
      urlDomainCritical: true,
    };
  }

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
    return {
      extractedDomain: hostname,
      urlDomainWarning: `La URL apunta a una dirección IP numérica directa (${hostname}) sin dominio institucional verificable.`,
      urlDomainCritical: true,
    };
  }

  if (
    FREE_HOSTING_SUFFIXES.some(
      (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`)
    )
  ) {
    return {
      extractedDomain: hostname,
      urlDomainWarning: `El dominio ${hostname} utiliza alojamiento gratuito no editorial, patrón crítico frecuente en suplantación de revistas científicas.`,
      urlDomainCritical: true,
    };
  }

  const parts = hostname.split('.');
  const tld = parts[parts.length - 1] || '';
  if (HIGH_RISK_HIJACK_TLDS.has(tld)) {
    return {
      extractedDomain: hostname,
      urlDomainWarning: `El dominio ${hostname} emplea una extensión .${tld} de alto riesgo asociada frecuentemente a revistas clonadas (hijacked journals).`,
      urlDomainCritical: true,
    };
  }

  const hyphenCount = (hostname.split('.')[0] || '').split('-').length - 1;
  if (hyphenCount >= 3 || /scopus-|isi-journal|submit-paper/i.test(hostname)) {
    return {
      extractedDomain: hostname,
      urlDomainWarning: `El dominio ${hostname} presenta patrones atípicos de nomenclatura. Verifica que coincida exactamente con el enlace Homepage registrado en Scopus.`,
      urlDomainCritical: false,
    };
  }

  return {
    extractedDomain: hostname,
    urlDomainWarning: null,
    urlDomainCritical: false,
  };
}

/* ─── Consultas con Caché TTL 30 min (Scopus/SCImago + Dimensions FCR) ──── */

async function getCachedLiveJournalLookup(
  queryStr: string,
  faculty?: string | null
): Promise<LiveJournalLookupResult> {
  const cacheKey = `${queryStr.trim().toLowerCase()}::${String(faculty || '')
    .trim()
    .toLowerCase()}`;
  const now = Date.now();
  const hit = liveJournalLookupCache.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    return hit.value;
  }

  const value = await lookupJournalMetadataLive(queryStr, {
    faculty: faculty || undefined,
  });
  pruneMapIfNeeded(liveJournalLookupCache);
  liveJournalLookupCache.set(cacheKey, {
    expiresAt: now + SHIELD_CACHE_TTL_MS,
    value,
  });
  return value;
}

async function getCachedDimensionsFcrAvg(
  formattedIssn: string
): Promise<number | null> {
  if (!isDimensionsConfigured()) return null;
  if (!/^\d{4}-\d{3}[\dX]$/.test(formattedIssn)) return null;

  const now = Date.now();
  const hit = dimensionsFcrCache.get(formattedIssn);
  if (hit && hit.expiresAt > now) {
    return hit.value;
  }

  try {
    const dsl = `search publications where issn = "${formattedIssn}" and year >= 2022 return publications[field_citation_ratio] limit 40`;
    const timeoutPromise = new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), 4500);
    });
    const dslRes = await Promise.race([
      dimensionsDslQuery(dsl),
      timeoutPromise,
    ]);

    let avg: number | null = null;
    if (dslRes && Array.isArray(dslRes.publications)) {
      const fcrValues = dslRes.publications
        .map((p) => p.field_citation_ratio)
        .filter(
          (v): v is number =>
            typeof v === 'number' && Number.isFinite(v) && v >= 0
        );
      if (fcrValues.length > 0) {
        const sum = fcrValues.reduce((acc, v) => acc + v, 0);
        avg = Math.round((sum / fcrValues.length) * 100) / 100;
      }
    }

    pruneMapIfNeeded(dimensionsFcrCache);
    dimensionsFcrCache.set(formattedIssn, {
      expiresAt: now + SHIELD_CACHE_TTL_MS,
      value: avg,
    });
    return avg;
  } catch {
    return null;
  }
}

/* ─── Clasificador Central de Veredicto del Escudo Anti-Pérdida ──────────── */

interface ShieldDecisionInputs {
  found: boolean;
  resolvedTitle: string | null;
  inScopus: boolean;
  scopusActive: boolean;
  scopusDiscontinuedWarning: string | null;
  hijackAlert: string | null;
  predictiveTier: string | null;
  predictiveScore: number | null;
  predictiveSummary: string | null;
  scopeMismatch: boolean;
  volumeInflationAlert: boolean;
  dimensionsFcrAvg: number | null;
  urlDomainWarning: string | null;
  urlDomainCritical: boolean;
  service: string;
}

function classifyJournalShieldVerdict(inputs: ShieldDecisionInputs): {
  shieldTier: JournalShieldTier;
  shieldTitle: string;
  shieldReason: string;
} {
  const normService = inputs.service.trim().toLowerCase();
  const isApc = normService === 'apc' || normService.startsWith('apc_');
  const labelTitle = inputs.resolvedTitle
    ? `"${inputs.resolvedTitle}"`
    : 'La revista consultada';

  // 1. ROJO_BLOQUEO
  const isRed =
    Boolean(inputs.scopusDiscontinuedWarning) ||
    Boolean(inputs.hijackAlert) ||
    inputs.predictiveTier === 'ROJO_CRITICO_O_DESCONTINUADA' ||
    inputs.urlDomainCritical ||
    (isApc && inputs.found && !inputs.scopusActive);

  if (isRed) {
    if (inputs.hijackAlert || inputs.urlDomainCritical) {
      return {
        shieldTier: 'ROJO_BLOQUEO',
        shieldTitle: 'Bloqueo Anti-Pérdida · Alerta de Clonación o Dominio Inseguro',
        shieldReason:
          inputs.urlDomainWarning ||
          inputs.hijackAlert ||
          'Se detectó alerta crítica de suplantación editorial o dominio web inseguro.',
      };
    }
    if (inputs.scopusDiscontinuedWarning) {
      return {
        shieldTier: 'ROJO_BLOQUEO',
        shieldTitle: 'Bloqueo Anti-Pérdida · Revista Descontinuada en Scopus',
        shieldReason: `${inputs.scopusDiscontinuedWarning} Conforme al lineamiento institucional, no se autorizan pagos APC sobre fuentes excluidas por Scopus.`,
      };
    }
    if (inputs.found && (!inputs.inScopus || !inputs.scopusActive)) {
      return {
        shieldTier: 'ROJO_BLOQUEO',
        shieldTitle: 'Bloqueo Anti-Pérdida · Sin Cobertura Activa en Scopus',
        shieldReason: isApc
          ? `${labelTitle} no registra indexación vigente en Elsevier Scopus. Los apoyos de Pago APC exigen cobertura activa verificada.`
          : `${labelTitle} no registra cobertura activa en Elsevier Scopus. Si se trata de una revista OJS institucional o indexada en otro sistema, requiere confirmación expresa de responsabilidad.`,
      };
    }
    return {
      shieldTier: 'ROJO_BLOQUEO',
      shieldTitle: 'Bloqueo Anti-Pérdida · Riesgo Crítico CSAB',
      shieldReason:
        inputs.predictiveSummary ||
        `${labelTitle} presenta score crítico de reevaluación CSAB (${inputs.predictiveScore ?? 100}/100). Se recomienda abstenerse de comprometer recursos financieros.`,
    };
  }

  // 2. AMARILLO_OBSERVACION
  const lowFcr =
    inputs.dimensionsFcrAvg !== null && inputs.dimensionsFcrAvg < 0.45;
  const isYellow =
    !inputs.found ||
    inputs.predictiveTier === 'NIVEL_X_OBSERVACION' ||
    inputs.volumeInflationAlert ||
    lowFcr ||
    Boolean(inputs.urlDomainWarning) ||
    !(inputs.inScopus && inputs.scopusActive);

  if (isYellow) {
    if (!inputs.found) {
      return {
        shieldTier: 'AMARILLO_OBSERVACION',
        shieldTitle: 'En Observación · Fuente No Localizada Automáticamente',
        shieldReason:
          'No se halló coincidencia exacta por ISSN o título en Scopus / SCImago. Verifica la escritura o ingresa el ISSN oficial (XXXX-XXXX) antes de radicar.',
      };
    }

    const warnings: string[] = [];
    if (inputs.volumeInflationAlert) {
      warnings.push(
        'crecimiento atípico de volumen anual (>2.1× promedio trianual en SCImago)'
      );
    }
    if (lowFcr && inputs.dimensionsFcrAvg !== null) {
      warnings.push(
        `impacto relativo Dimensions FCR bajo (${inputs.dimensionsFcrAvg.toFixed(2)} < 0.45)`
      );
    }
    if (inputs.scopeMismatch) {
      warnings.push('posible desalineación temática ASJC respecto a la facultad');
    }
    if (inputs.predictiveTier === 'NIVEL_X_OBSERVACION') {
      warnings.push(
        `clasificación preventiva Nivel X (score CSAB ${inputs.predictiveScore ?? 30}/100)`
      );
    }
    if (inputs.urlDomainWarning) {
      warnings.push(inputs.urlDomainWarning);
    }

    return {
      shieldTier: 'AMARILLO_OBSERVACION',
      shieldTitle: 'Observación Preventiva · Revisar Indicadores Editoriales',
      shieldReason:
        warnings.length > 0
          ? `${labelTitle} mantiene cobertura en Scopus pero presenta señales preventivas: ${warnings.join('; ')}.`
          : inputs.predictiveSummary ||
            `${labelTitle} requiere validación editorial preventiva por parte del mentor.`,
    };
  }

  // 3. VERDE_SEGURA
  return {
    shieldTier: 'VERDE_SEGURA',
    shieldTitle: 'Escudo Validado · Cobertura Scopus Vigente',
    shieldReason:
      inputs.predictiveSummary ||
      `${labelTitle} cuenta con cobertura activa en Elsevier Scopus, métricas estables y sin alertas de clonación o inflación editorial.`,
  };
}

/* ─── 1. Evaluador En Vivo (Formularios /solicitar y Detalle /aprobaciones) ─ */

export async function evaluateJournalLossShield(params: {
  issn?: string | null;
  journalName?: string | null;
  journalUrl?: string | null;
  faculty?: string | null;
  service?: 'apc' | 'traduccion' | string;
}): Promise<JournalLossShieldVerdict> {
  const checkedAt = new Date().toISOString();
  const formattedInputIssn = extractFormattedIssn(params.issn);
  const rawIssnTrim = String(params.issn || '').trim();
  const cleanIssn =
    formattedInputIssn || (rawIssnTrim.length >= 4 ? rawIssnTrim : '');
  const cleanJournalName = isPlaceholderJournalName(params.journalName)
    ? ''
    : String(params.journalName || '').trim();
  const cleanUrl = String(params.journalUrl || '').trim();
  const service = String(params.service || 'apc').trim().toLowerCase();

  const hasLookupQuery =
    cleanIssn.length >= 4 || cleanJournalName.length >= 4;

  if (!hasLookupQuery && !cleanUrl) {
    return {
      evaluated: false,
      found: false,
      resolvedTitle: null,
      publisher: null,
      issn: null,
      shieldTier: 'AMARILLO_OBSERVACION',
      shieldTitle: 'Pendiente de Verificación · Ingresa ISSN o Revista',
      shieldReason:
        'Ingresa al menos el ISSN (XXXX-XXXX) o el nombre oficial de la revista para activar el Escudo Preventivo Anti-Pérdida.',
      quartile: 'S/C',
      inScopus: false,
      scopusActive: false,
      scopusDiscontinuedWarning: null,
      predictiveScore: null,
      predictiveTierLabel: null,
      scopeMismatch: false,
      volumeInflationAlert: false,
      hijackAlert: null,
      dimensionsFcrAvg: null,
      inDoaj: false,
      extractedDomain: null,
      urlDomainWarning: null,
      urlDomainCritical: false,
      checkedAt,
    };
  }

  let liveResult: LiveJournalLookupResult | null = null;
  let dimensionsFcrAvg: number | null = null;

  if (hasLookupQuery) {
    const queryToLookup = cleanIssn.length >= 4 ? cleanIssn : cleanJournalName;
    if (formattedInputIssn) {
      const [lookupRes, fcrRes] = await Promise.all([
        getCachedLiveJournalLookup(queryToLookup, params.faculty),
        getCachedDimensionsFcrAvg(formattedInputIssn),
      ]);
      liveResult = lookupRes;
      dimensionsFcrAvg = fcrRes;
    } else {
      liveResult = await getCachedLiveJournalLookup(
        queryToLookup,
        params.faculty
      );
      const resolvedIssnForDim = extractFormattedIssn(
        liveResult.issnOnline || liveResult.issnPrint
      );
      if (resolvedIssnForDim) {
        dimensionsFcrAvg = await getCachedDimensionsFcrAvg(resolvedIssnForDim);
      }
    }
  }

  const found = Boolean(liveResult?.found);
  const hijackAlert = liveResult?.hijackAlert ?? null;
  const urlSafety = evaluateJournalUrlSafety(cleanUrl, hijackAlert);

  const resolvedTitle = found
    ? liveResult!.title
    : cleanJournalName || null;
  const publisher = found ? liveResult!.publisher : null;
  const resolvedIssn =
    (found
      ? liveResult!.issnOnline || liveResult!.issnPrint
      : null) ||
    formattedInputIssn ||
    (cleanIssn || null);

  const inScopus = Boolean(liveResult?.inScopus);
  const scopusActive = Boolean(liveResult?.scopusActive);
  const scopusDiscontinuedWarning =
    liveResult?.scopusDiscontinuedWarning ?? null;
  const quartile = liveResult?.quartile ?? 'S/C';
  const predictiveRisk = liveResult?.predictiveRisk ?? null;
  const predictiveScore = predictiveRisk?.score ?? null;
  const predictiveTierLabel = predictiveRisk?.tierLabel ?? null;
  const scopeMismatch = Boolean(predictiveRisk?.scopeMismatch);
  const volumeInflationAlert = Boolean(liveResult?.volumeInflationAlert);
  const inDoaj = Boolean(liveResult?.inDoaj);

  const decision = classifyJournalShieldVerdict({
    found,
    resolvedTitle,
    inScopus,
    scopusActive,
    scopusDiscontinuedWarning,
    hijackAlert,
    predictiveTier: predictiveRisk?.tier ?? null,
    predictiveScore,
    predictiveSummary: predictiveRisk?.summaryVerdict ?? null,
    scopeMismatch,
    volumeInflationAlert,
    dimensionsFcrAvg,
    urlDomainWarning: urlSafety.urlDomainWarning,
    urlDomainCritical: urlSafety.urlDomainCritical,
    service,
  });

  return {
    evaluated: true,
    found,
    resolvedTitle,
    publisher,
    issn: resolvedIssn,
    shieldTier: decision.shieldTier,
    shieldTitle: decision.shieldTitle,
    shieldReason: decision.shieldReason,
    quartile,
    inScopus,
    scopusActive,
    scopusDiscontinuedWarning,
    predictiveScore,
    predictiveTierLabel,
    scopeMismatch,
    volumeInflationAlert,
    hijackAlert,
    dimensionsFcrAvg,
    inDoaj,
    extractedDomain: urlSafety.extractedDomain,
    urlDomainWarning: urlSafety.urlDomainWarning,
    urlDomainCritical: urlSafety.urlDomainCritical,
    checkedAt,
  };
}

/* ─── 2. Evaluador Rápido por Lotes para Bandeja /api/approvals-inbox ────── */

interface AuditShieldDbRow {
  source_id?: string | null;
  official_title: string;
  publisher?: string | null;
  issns?: string[] | null;
  status: string;
  discontinued_date_label?: string | null;
  status_reason?: string | null;
  hijack_alert?: string | null;
}

interface ScimagoShieldDbRow {
  source_id: string;
  title: string;
  issns?: string[] | null;
  publisher?: string | null;
  open_access?: boolean | null;
  open_access_diamond?: boolean | null;
  best_quartile?: string | null;
  total_docs_year?: number | null;
  total_docs_3years?: number | null;
  categories?: ScimagoCategoryQuartile[] | null;
}

export async function evaluateBatchApprovalJournalShield(
  admin: SupabaseClient,
  items: Array<{
    key: string;
    issn?: string | null;
    journalName?: string | null;
    journalUrl?: string | null;
    faculty?: string | null;
    service?: 'apc' | 'traduccion' | string;
  }>
): Promise<Map<string, BatchJournalShieldSummary>> {
  const result = new Map<string, BatchJournalShieldSummary>();
  if (items.length === 0) return result;

  const uniqueIssnsSet = new Set<string>();
  const uniqueTitlesMap = new Map<string, string>();

  for (const it of items) {
    for (const c of extractAllCompactIssns(it.issn)) {
      uniqueIssnsSet.add(c);
    }
    if (!isPlaceholderJournalName(it.journalName)) {
      const cleanRaw = String(it.journalName || '').trim();
      const tKey = normalizeTitleKey(cleanRaw);
      if (tKey && cleanRaw.length >= 4 && !uniqueTitlesMap.has(tKey)) {
        uniqueTitlesMap.set(tKey, cleanRaw);
      }
    }
  }

  const uniqueIssns = Array.from(uniqueIssnsSet);
  const uniqueRawTitles = Array.from(uniqueTitlesMap.values()).slice(0, 30);

  // Construir filtro PostgREST seguro para consultar scimago_journals en 1 sola query
  const scimagoOrFilters: string[] = [];
  if (uniqueIssns.length > 0) {
    scimagoOrFilters.push(`issns.ov.{${uniqueIssns.join(',')}}`);
  }
  for (const rawTitle of uniqueRawTitles) {
    const escaped = rawTitle.replace(/[\\"]/g, '').trim();
    if (escaped.length >= 4) {
      scimagoOrFilters.push(`title.ilike."${escaped}"`);
    }
  }

  const scimagoSelectCols =
    'source_id, title, issns, publisher, open_access, open_access_diamond, best_quartile, total_docs_year, total_docs_3years, categories';

  // Exactamente 2 queries rápidas a Supabase en paralelo (cero HTTP externas lentas)
  const [auditRes, scimagoRes] = await Promise.all([
    admin
      .from('scopus_source_coverage_audit')
      .select(
        'source_id, official_title, publisher, issns, status, discontinued_date_label, status_reason, hijack_alert'
      )
      .in('status', ['DESCONTINUADA_SCOPUS', 'NO_INDEXADA_SCOPUS']),
    scimagoOrFilters.length > 0
      ? admin
          .from('scimago_journals')
          .select(scimagoSelectCols)
          .or(scimagoOrFilters.join(','))
          .limit(120)
      : Promise.resolve({ data: [] as ScimagoShieldDbRow[], error: null }),
  ]);

  const auditByIssn = new Map<string, AuditShieldDbRow>();
  const auditByTitle = new Map<string, AuditShieldDbRow>();
  if (!auditRes.error && Array.isArray(auditRes.data)) {
    for (const row of auditRes.data as AuditShieldDbRow[]) {
      const tKey = normalizeTitleKey(row.official_title);
      if (tKey) auditByTitle.set(tKey, row);
      if (Array.isArray(row.issns)) {
        for (const rawI of row.issns) {
          const c = normalizeIssnCompact(rawI);
          if (c.length === 8) auditByIssn.set(c, row);
        }
      }
    }
  }

  const scimagoByIssn = new Map<string, ScimagoShieldDbRow>();
  const scimagoByTitle = new Map<string, ScimagoShieldDbRow>();
  if (!scimagoRes.error && Array.isArray(scimagoRes.data)) {
    for (const row of scimagoRes.data as ScimagoShieldDbRow[]) {
      const tKey = normalizeTitleKey(row.title);
      if (tKey && !scimagoByTitle.has(tKey)) {
        scimagoByTitle.set(tKey, row);
      }
      if (Array.isArray(row.issns)) {
        for (const rawI of row.issns) {
          const c = normalizeIssnCompact(rawI);
          if (c.length === 8 && !scimagoByIssn.has(c)) {
            scimagoByIssn.set(c, row);
          }
        }
      }
    }
  }

  // Aprovechar también el índice SCImago en RAM si ya se encuentra hidratado (0 ms, sin red)
  const memIdx = globalThis.__scimagoMemIndex;

  for (const item of items) {
    const compactIssns = extractAllCompactIssns(item.issn);
    const cleanJournal = isPlaceholderJournalName(item.journalName)
      ? ''
      : String(item.journalName || '').trim();
    const titleKey = normalizeTitleKey(cleanJournal);

    let auditHit: AuditShieldDbRow | null = null;
    for (const c of compactIssns) {
      const hit = auditByIssn.get(c);
      if (hit) {
        auditHit = hit;
        break;
      }
    }
    if (!auditHit && titleKey) {
      auditHit = auditByTitle.get(titleKey) || null;
    }

    let scHit: ScimagoShieldDbRow | null = null;
    for (const c of compactIssns) {
      const hit = scimagoByIssn.get(c);
      if (hit) {
        scHit = hit;
        break;
      }
      if (memIdx?.byIssn.has(c)) {
        const mr = memIdx.byIssn.get(c)!;
        scHit = {
          source_id: mr.sid,
          title: mr.t,
          issns: mr.i,
          publisher: mr.p,
          open_access: mr.oa,
          open_access_diamond: mr.oad,
          best_quartile: mr.q,
          total_docs_year: mr.d1,
          total_docs_3years: mr.d3,
          categories: mr.cats,
        };
        break;
      }
    }
    if (!scHit && titleKey) {
      scHit = scimagoByTitle.get(titleKey) || null;
      if (!scHit && memIdx?.byTitle.has(titleKey)) {
        const mr = memIdx.byTitle.get(titleKey)!;
        scHit = {
          source_id: mr.sid,
          title: mr.t,
          issns: mr.i,
          publisher: mr.p,
          open_access: mr.oa,
          open_access_diamond: mr.oad,
          best_quartile: mr.q,
          total_docs_year: mr.d1,
          total_docs_3years: mr.d3,
          categories: mr.cats,
        };
      }
    }

    const found = Boolean(auditHit || scHit);
    const isDiscontinuedAudit = auditHit?.status === 'DESCONTINUADA_SCOPUS';
    const isNotIndexedAudit = auditHit?.status === 'NO_INDEXADA_SCOPUS';

    const inScopus = Boolean(isDiscontinuedAudit || (!isNotIndexedAudit && scHit));
    const scopusActive = Boolean(!auditHit && scHit);
    const scopusDiscontinuedWarning = auditHit
      ? isDiscontinuedAudit
        ? `Revista descontinuada en Scopus (${auditHit.discontinued_date_label || 'cobertura cerrada'})${auditHit.status_reason ? ` · Causal: ${auditHit.status_reason}` : ''}.`
        : `Fuente auditada sin cobertura activa en Scopus (${auditHit.status_reason || 'No indexada'}).`
      : null;
    const hijackAlert = auditHit?.hijack_alert ?? null;

    const rawQ = String(scHit?.best_quartile || '').toUpperCase();
    const quartile: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C' =
      scopusActive && (rawQ === 'Q1' || rawQ === 'Q2' || rawQ === 'Q3' || rawQ === 'Q4')
        ? rawQ
        : 'S/C';

    const d1 = Number(scHit?.total_docs_year || 0);
    const d3 = Number(scHit?.total_docs_3years || 0);
    const avg3Yr = d3 > 0 ? d3 / 3 : 0;
    const volumeInflationAlert = Boolean(
      scHit && d1 >= 80 && avg3Yr >= 15 && d1 > avg3Yr * 2.1
    );

    const resolvedTitle =
      auditHit?.official_title || scHit?.title || cleanJournal || null;
    const publisher = auditHit?.publisher || scHit?.publisher || null;
    const firstScIssn =
      Array.isArray(scHit?.issns) && scHit!.issns.length > 0
        ? extractFormattedIssn(scHit!.issns[0])
        : null;
    const resolvedIssn = extractFormattedIssn(item.issn) || firstScIssn || null;

    const predictiveRisk = found
      ? computeJournalDiscontinuationRisk({
          inScopus,
          scopusActive,
          discontinuedReason: scopusDiscontinuedWarning,
          hijackAlert,
          quartile,
          trackerCheckedLive: false,
          totalDocsYear: scHit?.total_docs_year ?? null,
          totalDocs3Years: scHit?.total_docs_3years ?? null,
          publisher,
          openAccess: Boolean(scHit?.open_access),
          openAccessDiamond: Boolean(scHit?.open_access_diamond),
          subjectAreaNames: Array.isArray(scHit?.categories)
            ? scHit!.categories.map((c) => c.name)
            : [],
          targetFaculty: item.faculty || null,
        })
      : null;

    const urlSafety = evaluateJournalUrlSafety(item.journalUrl, hijackAlert);

    const decision = classifyJournalShieldVerdict({
      found,
      resolvedTitle,
      inScopus,
      scopusActive,
      scopusDiscontinuedWarning,
      hijackAlert,
      predictiveTier: predictiveRisk?.tier ?? null,
      predictiveScore: predictiveRisk?.score ?? null,
      predictiveSummary: predictiveRisk?.summaryVerdict ?? null,
      scopeMismatch: Boolean(predictiveRisk?.scopeMismatch),
      volumeInflationAlert,
      dimensionsFcrAvg: null,
      urlDomainWarning: urlSafety.urlDomainWarning,
      urlDomainCritical: urlSafety.urlDomainCritical,
      service: String(item.service || 'apc'),
    });

    result.set(item.key, {
      found,
      resolvedTitle,
      publisher,
      issn: resolvedIssn,
      shieldTier: decision.shieldTier,
      shieldTitle: decision.shieldTitle,
      shieldReason: decision.shieldReason,
      quartile,
      inScopus,
      scopusActive,
      scopusDiscontinuedWarning,
      predictiveScore: predictiveRisk?.score ?? null,
      predictiveTierLabel: predictiveRisk?.tierLabel ?? null,
      scopeMismatch: Boolean(predictiveRisk?.scopeMismatch),
      volumeInflationAlert,
      hijackAlert,
      dimensionsFcrAvg: null,
      inDoaj: false,
      extractedDomain: urlSafety.extractedDomain,
      urlDomainWarning: urlSafety.urlDomainWarning,
      urlDomainCritical: urlSafety.urlDomainCritical,
    });
  }

  return result;
}
