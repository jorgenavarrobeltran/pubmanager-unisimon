'use client';

import { createContext, useContext, useEffect, useState, useCallback, useRef, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import { resolveCanonicalTeamMember, resolveFacultyAccount } from '@/lib/unisimonTeamMaster';
import {
  ACCESS_MATRIX,
  ALLOWED_REPORTS_BY_ROLE,
  OFFICIAL_ROLES,
  ROLE_LABELS,
  normalizeAppRole,
  roleHasModuleAccess,
  type Role,
} from '@/lib/roleAccessMatrix';
import {
  SIGED_ACTIVITY_THROTTLE_MS,
  SIGED_IDLE_WARNING_MS,
  clearClientSessionStamp,
  isSessionStampExpired,
  readClientSessionStamp,
  writeClientSessionStamp,
} from '@/lib/sessionTimeoutPolicy';
import { toast } from '@juanarenas31/metrik-ui';
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';

export { ACCESS_MATRIX, ALLOWED_REPORTS_BY_ROLE, OFFICIAL_ROLES, ROLE_LABELS, normalizeAppRole, type Role };

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  role: Role;
  journal_id: string | null;
  avatar_url: string | null;
  active: boolean;
  doc_id?: string | null;
  canonical_faculty?: string | null;
  job_title?: string | null;
  phone?: string | null;
  orcid?: string | null;
  scopus_author_id?: string | null;
  cvlac_url?: string | null;
  google_scholar_url?: string | null;
  bio?: string | null;
  notify_email?: boolean;
  onboarding_completed_at?: string | null;
  password_changed_at?: string | null;
  custom_password_changed?: boolean;
  mobile_dock_keys?: string[] | null;
  privacy_policy_version?: string | null;
  privacy_accepted_at?: string | null;
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  hasAccess: (module: string) => boolean;
  isReadOnly: (module: string) => boolean;
  accessLevel: (module: string) => 'full' | 'read' | false;
  canEditJournal: (journalId: string) => boolean;
  allowedReportTypes: string[];
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null, profile: null, loading: true,
  hasAccess: () => false, isReadOnly: () => true,
  accessLevel: () => false, canEditJournal: () => false,
  allowedReportTypes: [], signOut: async () => {},
  refreshProfile: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [supabase] = useState(() => createClient());

  const fetchProfile = useCallback(async (userId: string, authUser?: User | null) => {
    const { data, error } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('id', userId)
      .single();
    if (error) console.error('Error fetching profile:', error);
    if (!data) {
      setProfile(null);
      return;
    }
    const profileRecord = data as UserProfile & Record<string, unknown>;
    const cleanMail = typeof data.email === 'string' ? data.email.toLowerCase().trim() : '';
    const teamMatch = cleanMail ? resolveCanonicalTeamMember(cleanMail) : null;
    const facMatch = cleanMail ? resolveFacultyAccount(cleanMail) : null;

    const rawRoleSource =
      (typeof data.role === 'string' && data.role.trim()) ||
      (typeof profileRecord.app_role === 'string' && profileRecord.app_role.trim()) ||
      (typeof authUser?.app_metadata?.app_role === 'string' && authUser.app_metadata.app_role.trim()) ||
      (typeof authUser?.user_metadata?.app_role === 'string' && authUser.user_metadata.app_role.trim()) ||
      '';

    const effectiveRole: Role = rawRoleSource
      ? normalizeAppRole(rawRoleSource)
      : teamMatch?.appRole
        ? normalizeAppRole(teamMatch.appRole)
        : facMatch
          ? 'decano_facultad'
          : 'investigador';

    const rawDockKeys = authUser?.user_metadata?.mobile_dock_keys;
    const mobileDockKeys = Array.isArray(rawDockKeys)
      ? (rawDockKeys as unknown[]).filter((x): x is string => typeof x === 'string')
      : null;

    setProfile({
      ...profileRecord,
      role: effectiveRole,
      doc_id:
        (typeof profileRecord.doc_id === 'string' && profileRecord.doc_id.trim()
          ? profileRecord.doc_id
          : null) ||
        (authUser?.user_metadata?.doc_id as string | undefined) ||
        teamMatch?.cedula ||
        null,
      canonical_faculty:
        (typeof profileRecord.canonical_faculty === 'string' && profileRecord.canonical_faculty.trim()
          ? profileRecord.canonical_faculty
          : null) ||
        (authUser?.user_metadata?.canonical_faculty as string | undefined) ||
        facMatch?.facultyName ||
        teamMatch?.assignedFaculty ||
        null,
      custom_password_changed: Boolean(
        authUser?.user_metadata?.custom_password_changed || profileRecord.password_changed_at,
      ),
      mobile_dock_keys: mobileDockKeys,
    });
  }, [supabase]);

  const refreshProfile = useCallback(async () => {
    const {
      data: { user: freshUser },
    } = await supabase.auth.getUser();
    const targetUser = freshUser || user;
    if (targetUser) {
      setUser(targetUser);
      await fetchProfile(targetUser.id, targetUser);
    }
  }, [supabase, user, fetchProfile]);

  const lastLoadedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        const { data: { user: u } } = await supabase.auth.getUser();
        if (!mounted) return;
        setUser(u);
        if (u) {
          lastLoadedUserIdRef.current = u.id;
          await fetchProfile(u.id, u);
        }
      } catch {
        if (!mounted) return;
        setUser(null);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    init();

    // IMPORTANT: Keep onAuthStateChange synchronous (never await supabase.from(...) inside it),
    // otherwise GoTrueClient's navigator.locks deadlocks signInWithPassword when stale cookies or multiple tabs exist.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
      if (!mounted) return;
      // Avoid duplicate profile fetch & re-render cascade on INITIAL_SESSION right after init()
      if (event === 'INITIAL_SESSION' && lastLoadedUserIdRef.current) {
        return;
      }
      const u = session?.user ?? null;
      setUser(u);
      if (u) {
        if (event === 'TOKEN_REFRESHED' && lastLoadedUserIdRef.current === u.id) {
          return;
        }
        lastLoadedUserIdRef.current = u.id;
        window.setTimeout(() => {
          if (!mounted) return;
          void fetchProfile(u.id, u).finally(() => {
            if (mounted) setLoading(false);
          });
        }, 0);
      } else {
        lastLoadedUserIdRef.current = null;
        setProfile(null);
        setLoading(false);
      }
    });

    return () => { mounted = false; subscription.unsubscribe(); };
  }, [supabase, fetchProfile]);

  const hasAccess = useCallback((module: string): boolean => {
    if (!profile || profile.active === false) return false;
    return roleHasModuleAccess(profile.role, module);
  }, [profile]);

  const isReadOnly = useCallback((module: string): boolean => {
    if (!profile || profile.active === false) return true;
    if (!roleHasModuleAccess(profile.role, module)) return true;
    return ACCESS_MATRIX[profile.role]?.[module] !== 'full';
  }, [profile]);

  const accessLevel = useCallback((module: string): 'full' | 'read' | false => {
    if (!profile || profile.active === false) return false;
    if (!roleHasModuleAccess(profile.role, module)) return false;
    return ACCESS_MATRIX[profile.role]?.[module] || false;
  }, [profile]);

  const canEditJournal = useCallback((journalId: string): boolean => {
    if (!profile || profile.active === false) return false;
    if (!roleHasModuleAccess(profile.role, 'journals')) return false;
    if (profile.role === 'admin' || profile.role === 'admin_ojs') return true;
    if (
      (profile.role === 'editor_revista' || profile.role === 'editor_libros' || profile.role === 'editor_jefe') &&
      profile.journal_id === journalId
    ) {
      return true;
    }
    return false;
  }, [profile]);

  const REPORT_TO_MODULE_MAP: Record<string, string> = {
    articulos: 'articulos',
    apc: 'apc',
    translations: 'traducciones',
    jornadas: 'jornadas',
    books: 'books',
    journals: 'journals',
    mentoring: 'mentorias',
    finances: 'finances',
    certificates: 'certificates',
    team: 'team',
    editors_school: 'editors-school',
    executive: 'dashboard',
  };

  const allowedReportTypes = profile && profile.active !== false
    ? (ALLOWED_REPORTS_BY_ROLE[profile.role] || []).filter((repKey) => {
        const mappedMod = REPORT_TO_MODULE_MAP[repKey];
        if (!mappedMod) return true;
        return roleHasModuleAccess(profile.role, mappedMod);
      })
    : [];

  const signOut = useCallback(async () => {
    clearClientSessionStamp();
    void supabase.removeAllChannels();
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    window.location.href = '/login';
  }, [supabase]);

  // Cierre automático de sesión por inactividad (45 min) o fin de jornada continua (10 h máx., nunca de un día para otro)
  const activeUserId = user?.id ?? null;
  useEffect(() => {
    if (!activeUserId || typeof window === 'undefined') return;

    let closing = false;
    let warnedForStamp = 0;
    let lastWriteMs = 0;

    // Inicializar marca si es una sesión recién abierta sin marca previa; si ya tenía marca vencida (ej. pestaña del día anterior), cerrarla de inmediato
    const initialStamp = readClientSessionStamp();
    const nowInit = Date.now();
    if (!initialStamp) {
      writeClientSessionStamp(nowInit, true);
      lastWriteMs = nowInit;
    } else if (isSessionStampExpired(initialStamp, nowInit).expired) {
      closing = true;
      clearClientSessionStamp();
      void supabase.removeAllChannels();
      void supabase.auth.signOut().finally(() => {
        setUser(null);
        setProfile(null);
        window.location.assign('/login?reason=timeout');
      });
      return;
    }

    const forceExpireSession = () => {
      if (closing) return;
      closing = true;
      clearClientSessionStamp();
      void supabase.removeAllChannels();
      void supabase.auth.signOut().finally(() => {
        setUser(null);
        setProfile(null);
        window.location.assign('/login?reason=timeout');
      });
    };

    const checkExpiration = () => {
      if (closing) return;
      const stamp = readClientSessionStamp();
      if (!stamp) return;
      const now = Date.now();
      const check = isSessionStampExpired(stamp, now);
      if (check.expired) {
        forceExpireSession();
        return;
      }

      const idleMs = now - stamp.lastActiveMs;
      if (
        idleMs >= SIGED_IDLE_WARNING_MS &&
        warnedForStamp !== stamp.lastActiveMs &&
        document.visibilityState === 'visible'
      ) {
        warnedForStamp = stamp.lastActiveMs;
        toast.warning(
          'Tu sesión se cerrará en 2 minutos por inactividad. Haz clic o mueve el cursor para mantenerla activa.',
        );
      }
    };

    const recordUserActivity = () => {
      if (closing) return;
      const now = Date.now();
      const current = readClientSessionStamp();
      if (current && isSessionStampExpired(current, now).expired) {
        forceExpireSession();
        return;
      }
      if (now - lastWriteMs < SIGED_ACTIVITY_THROTTLE_MS) return;
      lastWriteMs = now;
      warnedForStamp = 0;
      writeClientSessionStamp(now, false);
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        checkExpiration();
      }
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    for (const ev of activityEvents) {
      window.addEventListener(ev, recordUserActivity, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    const watchdogId = window.setInterval(checkExpiration, 30_000);

    return () => {
      window.clearInterval(watchdogId);
      for (const ev of activityEvents) {
        window.removeEventListener(ev, recordUserActivity);
      }
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
    };
  }, [activeUserId, supabase]);

  return (
    <AuthContext.Provider value={{
      user, profile, loading,
      hasAccess, isReadOnly, accessLevel, canEditJournal, allowedReportTypes,
      signOut, refreshProfile,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
