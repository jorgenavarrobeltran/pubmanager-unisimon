'use client';

/**
 * Lee un parámetro inicial desde `window.location.search` de forma segura en cliente
 * sin requerir `useEffect` en cascada (`rerender-lazy-state-init`).
 */
export function readInitialUrlParam<T extends string>(
  key: string,
  fallback: T,
  allowedValues?: readonly T[],
): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = new URLSearchParams(window.location.search).get(key);
    if (!raw) return fallback;
    if (allowedValues && !allowedValues.includes(raw as T)) {
      return fallback;
    }
    return raw as T;
  } catch {
    return fallback;
  }
}

/**
 * Sincroniza filtros activos en la barra de direcciones (`?tab=...&facultad=...`)
 * usando `history.replaceState` sin recargar la página ni perder posición de scroll.
 */
export function syncParamsToUrl(
  updates: Record<string, string | null | undefined>,
  defaults: Record<string, string> = {},
): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    for (const [key, val] of Object.entries(updates)) {
      const defVal = defaults[key];
      if (
        val === undefined ||
        val === null ||
        val === '' ||
        val === 'all' ||
        val === 'ALL' ||
        (defVal !== undefined && val === defVal)
      ) {
        url.searchParams.delete(key);
      } else {
        url.searchParams.set(key, val);
      }
    }
    const nextHref = `${url.pathname}${url.search}${url.hash}`;
    const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextHref !== currentHref) {
      window.history.replaceState(window.history.state, '', nextHref);
      window.dispatchEvent(new Event('siged-url-params-synced'));
    }
  } catch {
    // Ignore history security exceptions in restricted iframes
  }
}
