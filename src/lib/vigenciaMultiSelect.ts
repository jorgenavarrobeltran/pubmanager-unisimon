export const VIGENCIA_LE_2019 = 'LE_2019';

export interface VigenciaChipItem {
  value: string;
  label: string;
  count?: number;
}

export interface BuildVigenciaItemsOptions {
  currentYear?: number;
  minIndividualYear?: number;
  alwaysIncludeYears?: readonly number[];
  includeLe2019IfZero?: boolean;
  allLabel?: string;
}

function compareVigenciaTokens(a: string, b: string): number {
  if (a === b) return 0;
  if (a === VIGENCIA_LE_2019) return 1;
  if (b === VIGENCIA_LE_2019) return -1;

  const numA = Number(a);
  const numB = Number(b);
  const isNumA = Number.isFinite(numA) && a.trim() !== '';
  const isNumB = Number.isFinite(numB) && b.trim() !== '';

  if (isNumA && isNumB) {
    return numB - numA;
  }
  if (isNumA) return -1;
  if (isNumB) return 1;
  return b.localeCompare(a, 'es');
}

function normalizeVigenciaTokens(tokens: Iterable<string>): string[] {
  const unique = new Set<string>();
  for (const raw of tokens) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) continue;
    const upper = trimmed.toUpperCase();
    if (upper === 'ALL') continue;
    if (upper === VIGENCIA_LE_2019) {
      unique.add(VIGENCIA_LE_2019);
      continue;
    }
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum) && asNum > 0) {
      unique.add(String(Math.trunc(asNum)));
    } else {
      unique.add(trimmed);
    }
  }
  return Array.from(unique).sort(compareVigenciaTokens);
}

function isYearCountMap(
  input: ReadonlyMap<number, number> | Record<string, number>,
): input is ReadonlyMap<number, number> {
  return input instanceof Map;
}

/**
 * Lee el parámetro inicial de vigencia multi-año desde `window.location.search`
 * en cliente (`typeof window === 'undefined'` -> `[]`).
 * `''`, `'ALL'` o `'all'` devuelven `[]` (Histórico Completo).
 */
export function parseInitialVigenciaYears(paramName = 'year'): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const rawValues = new URLSearchParams(window.location.search).getAll(
      paramName,
    );
    if (rawValues.length === 0) return [];
    const parts: string[] = [];
    for (const raw of rawValues) {
      if (!raw) continue;
      for (const piece of raw.split(',')) {
        parts.push(piece);
      }
    }
    return normalizeVigenciaTokens(parts);
  } catch {
    return [];
  }
}

/**
 * Serializa los años seleccionados para sincronizar en URL (`'2026,2025'` o `emptyToken`).
 */
export function serializeVigenciaYears(
  selectedYears: readonly string[],
  emptyToken: 'ALL' | 'all' = 'ALL',
): string {
  if (selectedYears.length === 0) return emptyToken;
  const normalized = normalizeVigenciaTokens(selectedYears);
  if (normalized.length === 0) return emptyToken;
  return normalized.join(',');
}

/**
 * Alterna (toggle) un año en la selección múltiple de vigencia.
 * Hacer clic en `'ALL'`/`'all'` o desmarcar todos regresa a `[]` (Histórico Completo).
 */
export function toggleVigenciaYear(
  prev: readonly string[],
  clickedValue: string,
): string[] {
  const trimmed = clickedValue.trim();
  if (!trimmed || trimmed === 'ALL' || trimmed === 'all') {
    return [];
  }

  const canonicalClicked =
    trimmed.toUpperCase() === VIGENCIA_LE_2019
      ? VIGENCIA_LE_2019
      : Number.isFinite(Number(trimmed)) && Number(trimmed) > 0
        ? String(Math.trunc(Number(trimmed)))
        : trimmed;

  const normalizedPrev = normalizeVigenciaTokens(prev);

  if (normalizedPrev.includes(canonicalClicked)) {
    const next = normalizedPrev.filter((item) => item !== canonicalClicked);
    return next.length === 0 ? [] : next;
  }

  return normalizeVigenciaTokens([...normalizedPrev, canonicalClicked]);
}

/**
 * Evalúa si un año individual coincide con la selección activa de vigencia.
 * Cuando `selectedYears` es `[]`, incluye todo el universo (incluso registros sin año).
 */
export function matchesVigenciaYear(
  rawYear: number | string | null | undefined,
  selectedYears: readonly string[],
): boolean {
  if (selectedYears.length === 0) return true;
  if (rawYear === null || rawYear === undefined || rawYear === '') return false;

  const yr = Number(rawYear);
  if (!Number.isFinite(yr) || yr <= 0) return false;
  if (yr <= 2019 && selectedYears.includes(VIGENCIA_LE_2019)) return true;

  return selectedYears.includes(String(Math.trunc(yr)));
}

/**
 * Evalúa si un arreglo de años (ej. producción histórica de una revista)
 * intersecta con la selección activa de vigencia.
 */
export function matchesAnyVigenciaYear(
  rawYears: ReadonlyArray<number | string> | null | undefined,
  selectedYears: readonly string[],
): boolean {
  if (selectedYears.length === 0) return true;
  return Boolean(rawYears?.some((y) => matchesVigenciaYear(y, selectedYears)));
}

/**
 * Genera una etiqueta legible para cintas de filtros activos o resúmenes compartidos.
 */
export function formatVigenciaSelectionLabel(
  selectedYears: readonly string[],
  allLabel = 'Histórico Completo',
): string {
  if (selectedYears.length === 0) return allLabel;
  const normalized = normalizeVigenciaTokens(selectedYears);
  if (normalized.length === 0) return allLabel;

  return normalized
    .map((yr) => (yr === VIGENCIA_LE_2019 ? '≤ 2019' : yr))
    .join(', ');
}

/**
 * Construye los chips estándar de la barra `VIGENCIA` a partir del conteo por año.
 */
export function buildVigenciaItemsFromCounts(
  yearCounts: ReadonlyMap<number, number> | Record<string, number>,
  totalCount: number,
  options?: BuildVigenciaItemsOptions,
): VigenciaChipItem[] {
  const currentYear = options?.currentYear ?? 2026;
  const minIndividualYear = options?.minIndividualYear ?? 2020;
  const allLabel = options?.allLabel ?? 'Histórico Completo';

  const byYear = new Map<number, number>();
  let le2019Count = 0;
  let maxPositiveYear = 0;

  if (isYearCountMap(yearCounts)) {
    for (const [rawKey, rawVal] of yearCounts.entries()) {
      const yr = Math.trunc(Number(rawKey));
      const count = Number(rawVal);
      if (!Number.isFinite(yr) || yr <= 0 || !Number.isFinite(count) || count <= 0) {
        continue;
      }
      if (yr <= 2019) {
        le2019Count += count;
      } else {
        const nextCount = (byYear.get(yr) ?? 0) + count;
        byYear.set(yr, nextCount);
        if (nextCount > 0 && yr > maxPositiveYear) {
          maxPositiveYear = yr;
        }
      }
    }
  } else {
    for (const [rawKey, rawVal] of Object.entries(yearCounts)) {
      const count = Number(rawVal);
      if (!Number.isFinite(count) || count <= 0) continue;

      const trimmedKey = rawKey.trim();
      if (!trimmedKey) continue;

      if (trimmedKey.toUpperCase() === VIGENCIA_LE_2019) {
        le2019Count += count;
        continue;
      }

      const yr = Math.trunc(Number(trimmedKey));
      if (!Number.isFinite(yr) || yr <= 0) continue;

      if (yr <= 2019) {
        le2019Count += count;
      } else {
        const nextCount = (byYear.get(yr) ?? 0) + count;
        byYear.set(yr, nextCount);
        if (nextCount > 0 && yr > maxPositiveYear) {
          maxPositiveYear = yr;
        }
      }
    }
  }

  const hasHistoricalData =
    le2019Count > 0 || (byYear.get(minIndividualYear) ?? 0) > 0;

  const alwaysSet = new Set<number>();
  let maxAlwaysYear = 0;

  if (options?.alwaysIncludeYears !== undefined) {
    for (const yr of options.alwaysIncludeYears) {
      const cleanYr = Math.trunc(yr);
      if (Number.isFinite(cleanYr) && cleanYr > 0) {
        alwaysSet.add(cleanYr);
        if (cleanYr > maxAlwaysYear) {
          maxAlwaysYear = cleanYr;
        }
      }
    }
  } else if (hasHistoricalData) {
    for (let yr = currentYear; yr >= minIndividualYear; yr -= 1) {
      alwaysSet.add(yr);
    }
    maxAlwaysYear = currentYear;
  } else {
    alwaysSet.add(currentYear);
    maxAlwaysYear = currentYear;
  }

  const topYear = Math.max(currentYear, maxPositiveYear, maxAlwaysYear);

  const items: VigenciaChipItem[] = [
    {
      value: 'ALL',
      label: allLabel,
      count: totalCount,
    },
  ];

  for (let yr = topYear; yr >= minIndividualYear; yr -= 1) {
    const count = byYear.get(yr) ?? 0;
    if (count > 0 || alwaysSet.has(yr)) {
      items.push({
        value: String(yr),
        label: yr === currentYear ? `${yr} · Vigente` : String(yr),
        count,
      });
    }
  }

  if (le2019Count > 0 || options?.includeLe2019IfZero) {
    items.push({
      value: VIGENCIA_LE_2019,
      label: '≤ 2019',
      count: le2019Count,
    });
  }

  return items;
}
