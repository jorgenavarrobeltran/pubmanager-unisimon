/**
 * Política institucional de ciclo de vida de sesión en SIGED Unisimón.
 * - Cierra automáticamente sesiones tras 45 minutos sin interacción del usuario.
 * - Cierra automáticamente sesiones que superen 10 horas continuas (evita sesiones abiertas de un día para otro).
 * - Sincroniza marca de actividad entre pestañas (`localStorage`) y servidor/middleware (`cookie`).
 */

export const SIGED_IDLE_TIMEOUT_MS = 45 * 60 * 1000; // 45 minutos de inactividad
export const SIGED_IDLE_WARNING_MS = 43 * 60 * 1000; // Aviso preventivo 2 min antes
export const SIGED_MAX_SESSION_MS = 10 * 60 * 60 * 1000; // 10 horas máx. continuo (nunca de un día para otro)
export const SIGED_ACTIVITY_THROTTLE_MS = 30 * 1000; // Escritura máx. cada 30s

export const SIGED_ACTIVITY_COOKIE = 'siged_last_active';
export const SIGED_LS_LAST_ACTIVE = 'siged_last_activity_at';
export const SIGED_LS_SESSION_START = 'siged_session_started_at';

// Max-Age de 7 días en la cookie para que la marca de tiempo viaje intacta al día siguiente
// y el Middleware pueda detectar con certeza que la sesión expiró durante la noche.
export const SIGED_ACTIVITY_COOKIE_MAX_AGE_SEC = 7 * 24 * 60 * 60;

export interface ParsedSessionStamp {
  lastActiveMs: number;
  sessionStartMs: number;
}

export function serializeSessionStamp(lastActiveMs: number, sessionStartMs: number): string {
  return `${Math.floor(lastActiveMs)}.${Math.floor(sessionStartMs)}`;
}

export function parseSessionStamp(raw?: string | null): ParsedSessionStamp | null {
  if (!raw) return null;
  const parts = String(raw).trim().split('.');
  const lastActiveMs = Number(parts[0]);
  const sessionStartMs = parts[1] ? Number(parts[1]) : lastActiveMs;
  if (!Number.isFinite(lastActiveMs) || lastActiveMs <= 0) return null;
  if (!Number.isFinite(sessionStartMs) || sessionStartMs <= 0) return null;
  return { lastActiveMs, sessionStartMs };
}

export function isSessionStampExpired(
  stamp: ParsedSessionStamp,
  nowMs = Date.now()
): { expired: boolean; reason: 'idle' | 'max_age' | null } {
  if (nowMs - stamp.lastActiveMs > SIGED_IDLE_TIMEOUT_MS) {
    return { expired: true, reason: 'idle' };
  }
  if (nowMs - stamp.sessionStartMs > SIGED_MAX_SESSION_MS) {
    return { expired: true, reason: 'max_age' };
  }
  return { expired: false, reason: null };
}

export function writeClientSessionStamp(nowMs = Date.now(), resetSessionStart = false): void {
  if (typeof window === 'undefined') return;
  try {
    let startMs = nowMs;
    if (!resetSessionStart) {
      const existingStart = Number(window.localStorage.getItem(SIGED_LS_SESSION_START) || 0);
      if (Number.isFinite(existingStart) && existingStart > 0 && nowMs - existingStart <= SIGED_MAX_SESSION_MS) {
        startMs = existingStart;
      }
    }
    window.localStorage.setItem(SIGED_LS_LAST_ACTIVE, String(Math.floor(nowMs)));
    window.localStorage.setItem(SIGED_LS_SESSION_START, String(Math.floor(startMs)));
    const val = serializeSessionStamp(nowMs, startMs);
    const secureFlag = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${SIGED_ACTIVITY_COOKIE}=${val}; Path=/; Max-Age=${SIGED_ACTIVITY_COOKIE_MAX_AGE_SEC}; SameSite=Lax${secureFlag}`;
  } catch {
    // ignorar si el navegador restringe storage en modo privado estricto
  }
}

export function readClientSessionStamp(): ParsedSessionStamp | null {
  if (typeof window === 'undefined') return null;
  try {
    const lsLast = Number(window.localStorage.getItem(SIGED_LS_LAST_ACTIVE) || 0);
    const lsStart = Number(window.localStorage.getItem(SIGED_LS_SESSION_START) || 0);
    if (Number.isFinite(lsLast) && lsLast > 0) {
      return {
        lastActiveMs: lsLast,
        sessionStartMs: Number.isFinite(lsStart) && lsStart > 0 ? lsStart : lsLast,
      };
    }
    const match = document.cookie.match(
      new RegExp(`(?:^|;\\s*)${SIGED_ACTIVITY_COOKIE}=([^;]+)`)
    );
    return match ? parseSessionStamp(decodeURIComponent(match[1])) : null;
  } catch {
    return null;
  }
}

export function clearClientSessionStamp(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SIGED_LS_LAST_ACTIVE);
    window.localStorage.removeItem(SIGED_LS_SESSION_START);
    window.sessionStorage.removeItem('siged_sla_last_sync_ms');
    document.cookie = `${SIGED_ACTIVITY_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  } catch {
    // ignorar
  }
}
