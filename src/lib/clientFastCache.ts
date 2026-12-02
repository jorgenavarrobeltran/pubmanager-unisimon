'use client';

/**
 * Caché Instantáneo SWR en Cliente para navegación en 0 ms entre módulos de PubManager.
 * Devuelve el último estado verificado del usuario al instante (sin pantallas de bloqueo)
 * mientras revalida silenciosamente contra PostgreSQL en segundo plano.
 */

interface ClientCacheRecord<T = any> {
  data: T;
  ts: number;
}

const memCache = new Map<string, ClientCacheRecord>();
const STORAGE_PREFIX = 'pm_pg_swr_v1:';
const MAX_CLIENT_AGE_MS = 20 * 60_000; // 20 minutos

function storageKey(key: string): string {
  return `${STORAGE_PREFIX}${key}`;
}

export function readInstantClientCache<T = any>(key: string): T | null {
  const mem = memCache.get(key);
  if (mem && Date.now() - mem.ts <= MAX_CLIENT_AGE_MS) {
    return mem.data as T;
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClientCacheRecord<T>;
    if (!parsed || Date.now() - parsed.ts > MAX_CLIENT_AGE_MS) {
      window.sessionStorage.removeItem(storageKey(key));
      return null;
    }
    memCache.set(key, parsed);
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeInstantClientCache<T = any>(key: string, data: T): void {
  const rec: ClientCacheRecord<T> = { data, ts: Date.now() };
  memCache.set(key, rec);
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(rec);
    // Avoid exceeding 5MB sessionStorage quota with huge payloads (> 1.8 MB stays in RAM memCache)
    if (serialized.length < 1_800_000) {
      window.sessionStorage.setItem(storageKey(key), serialized);
    }
  } catch {
    // Ignore quota errors; in-memory Map still serves instant navigation across routes
  }
}

export function invalidateInstantClientCache(keyPrefix?: string): void {
  if (!keyPrefix) {
    memCache.clear();
  } else {
    for (const k of Array.from(memCache.keys())) {
      if (k.startsWith(keyPrefix)) memCache.delete(k);
    }
  }
  if (typeof window === 'undefined') return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        const clean = k.slice(STORAGE_PREFIX.length);
        if (!keyPrefix || clean.startsWith(keyPrefix)) {
          toRemove.push(k);
        }
      }
    }
    toRemove.forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export async function fetchAndCacheJson<T = any>(
  cacheKey: string,
  url: string,
  forceNetwork = false
): Promise<T | null> {
  if (!forceNetwork) {
    const mem = memCache.get(cacheKey);
    // If fetched within the last 15 seconds in this exact tab, skip redundant network roundtrip
    if (mem && Date.now() - mem.ts < 15_000) {
      return mem.data as T;
    }
  }
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) return null;
  const json = (await res.json()) as T;
  if (json) {
    writeInstantClientCache(cacheKey, json);
  }
  return json;
}
