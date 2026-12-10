'use client';

import { useCallback, useSyncExternalStore } from 'react';

export type SigedTheme = 'light' | 'dark';

/**
 * Clave explícita de preferencia de usuario en SIGED.
 * Separa la elección consciente del usuario respecto a `metrik-theme`,
 * evitando que el valor automático `"system"` de `Toaster` fuerce tema oscuro
 * según el sistema operativo cuando el usuario nunca lo solicitó.
 */
export const SIGED_THEME_STORAGE_KEY = 'siged-theme-preference';
export const METRIK_INTERNAL_THEME_KEY = 'metrik-theme';
const SIGED_THEME_EVENT = 'siged-theme-change';

export function readStoredSigedTheme(): SigedTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    const explicit = window.localStorage.getItem(SIGED_THEME_STORAGE_KEY);
    return explicit === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function applySigedThemeToDom(theme: SigedTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('light', theme === 'light');
  root.style.colorScheme = theme;
}

export function setSigedTheme(next: SigedTheme): void {
  const safeTheme: SigedTheme = next === 'dark' ? 'dark' : 'light';
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SIGED_THEME_STORAGE_KEY, safeTheme);
      window.localStorage.setItem(METRIK_INTERNAL_THEME_KEY, safeTheme);
    } catch {
      // ignore storage quota / private mode restrictions
    }
    applySigedThemeToDom(safeTheme);
    window.dispatchEvent(new CustomEvent<SigedTheme>(SIGED_THEME_EVENT, { detail: safeTheme }));
  }
}

export function toggleSigedTheme(): SigedTheme {
  const current = readStoredSigedTheme();
  const next: SigedTheme = current === 'dark' ? 'light' : 'dark';
  setSigedTheme(next);
  return next;
}

function subscribeSigedTheme(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === SIGED_THEME_STORAGE_KEY ||
      event.key === METRIK_INTERNAL_THEME_KEY
    ) {
      const resolved = readStoredSigedTheme();
      applySigedThemeToDom(resolved);
      onStoreChange();
    }
  };

  window.addEventListener(SIGED_THEME_EVENT, onStoreChange);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(SIGED_THEME_EVENT, onStoreChange);
    window.removeEventListener('storage', handleStorage);
  };
}

function getSigedThemeSnapshot(): SigedTheme {
  return readStoredSigedTheme();
}

function getSigedThemeServerSnapshot(): SigedTheme {
  return 'light';
}

export function useSigedTheme() {
  const theme = useSyncExternalStore(
    subscribeSigedTheme,
    getSigedThemeSnapshot,
    getSigedThemeServerSnapshot,
  );

  const handleSetTheme = useCallback((next: SigedTheme) => {
    setSigedTheme(next);
  }, []);

  const handleToggleTheme = useCallback(() => {
    return toggleSigedTheme();
  }, []);

  return {
    theme,
    isDark: theme === 'dark',
    setTheme: handleSetTheme,
    toggleTheme: handleToggleTheme,
  };
}
