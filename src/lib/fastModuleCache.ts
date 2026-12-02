/**
 * Motor de Caché Inteligente en Memoria del Servidor (Stale-While-Revalidate + Deduplicación + Invalidación Atómica)
 * Elimina el recálculo redundante sobre PostgreSQL al cambiar entre módulos pesados (/team, /mi-panel, /docentes, /scopus, /, /reports)
 * manteniendo consistencia inmediata cuando cualquier endpoint escribe en las tablas.
 */

interface CacheEntry<T = any> {
  value: T;
  updatedAt: number;
  refreshing?: Promise<T>;
}

declare global {
  // eslint-disable-next-line no-var
  var __pubManagerServerCache: Map<string, CacheEntry> | undefined;
  // eslint-disable-next-line no-var
  var __pubManagerInFlight: Map<string, Promise<any>> | undefined;
}

function getCacheMap(): Map<string, CacheEntry> {
  if (!globalThis.__pubManagerServerCache) {
    globalThis.__pubManagerServerCache = new Map<string, CacheEntry>();
  }
  return globalThis.__pubManagerServerCache;
}

function getInFlightMap(): Map<string, Promise<any>> {
  if (!globalThis.__pubManagerInFlight) {
    globalThis.__pubManagerInFlight = new Map<string, Promise<any>>();
  }
  return globalThis.__pubManagerInFlight;
}

export async function getOrComputeServerCache<T>(
  namespace: string,
  subKey: string,
  computeFn: () => Promise<T>,
  options?: {
    freshMs?: number;
    maxStaleMs?: number;
    forceRefresh?: boolean;
  }
): Promise<T> {
  const freshMs = options?.freshMs ?? 90_000; // 90 segundos fresco
  const maxStaleMs = options?.maxStaleMs ?? 15 * 60_000; // 15 minutos SWR en segundo plano
  const forceRefresh = Boolean(options?.forceRefresh);
  const fullKey = `${namespace}:${subKey}`;

  const cache = getCacheMap();
  const inFlight = getInFlightMap();
  const now = Date.now();
  const existing = cache.get(fullKey) as CacheEntry<T> | undefined;

  if (!forceRefresh && existing) {
    const age = now - existing.updatedAt;
    if (age <= freshMs) {
      return existing.value;
    }
    if (age <= maxStaleMs) {
      if (!existing.refreshing) {
        existing.refreshing = computeFn()
          .then((freshVal) => {
            cache.set(fullKey, { value: freshVal, updatedAt: Date.now() });
            return freshVal;
          })
          .catch((err) => {
            const cur = cache.get(fullKey);
            if (cur) delete cur.refreshing;
            console.warn(`[fastModuleCache] Background refresh error (${fullKey}):`, err?.message || err);
            return existing.value;
          });
      }
      return existing.value;
    }
  }

  if (!forceRefresh && inFlight.has(fullKey)) {
    return inFlight.get(fullKey) as Promise<T>;
  }

  const p = computeFn()
    .then((val) => {
      cache.set(fullKey, { value: val, updatedAt: Date.now() });
      inFlight.delete(fullKey);
      return val;
    })
    .catch((err) => {
      inFlight.delete(fullKey);
      throw err;
    });

  inFlight.set(fullKey, p);
  return p;
}

/**
 * Invalida inmediatamente las entradas en memoria afectadas tras cualquier INSERT/UPDATE/DELETE en PostgreSQL.
 */
export function invalidateServerCache(namespaces?: string[]): void {
  const cache = getCacheMap();
  if (!namespaces || namespaces.length === 0 || namespaces.includes('*')) {
    cache.clear();
    return;
  }
  const prefixes = namespaces.map((n) => `${n}:`);
  for (const key of Array.from(cache.keys())) {
    if (prefixes.some((pref) => key.startsWith(pref))) {
      cache.delete(key);
    }
  }
}
