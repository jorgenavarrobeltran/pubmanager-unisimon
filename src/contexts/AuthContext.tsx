'use client';

import { createContext, useContext, useEffect, useState, useCallback, useRef, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import { resolveCanonicalTeamMember, resolveFacultyAccount } from '@/lib/unisimonTeamMaster';
import {
  ACCESS_MATRIX,
  ALLOWED_REPORTS_BY_ROLE,
  type Role,
} from '@/lib/roleAccessMatrix';
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';

export { ACCESS_MATRIX, ALLOWED_REPORTS_BY_ROLE, type Role };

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
    const metaRole = (authUser?.user_metadata?.app_role || authUser?.app_metadata?.app_role) as Role | undefined;
    const cleanMail = data.email?.toLowerCase()?.trim();
    const teamMatch = cleanMail ? resolveCanonicalTeamMember(cleanMail) : null;
    const facMatch = cleanMail ? resolveFacultyAccount(cleanMail) : null;
    let effectiveRole: Role = 'investigador';
    if (cleanMail === 'jorge.navarro@unisimon.edu.co') {
      effectiveRole = 'admin';
    } else if (teamMatch?.appRole && ACCESS_MATRIX[teamMatch.appRole as Role]) {
      effectiveRole = teamMatch.appRole as Role;
    } else if (facMatch) {
      effectiveRole = 'decano_facultad';
    } else if (metaRole && ACCESS_MATRIX[metaRole]) {
      effectiveRole = metaRole;
    } else if (data.role && ACCESS_MATRIX[data.role as Role]) {
      effectiveRole = data.role === 'asistente' && !teamMatch ? 'investigador' : (data.role as Role);
    }
    const rawDockKeys = authUser?.user_metadata?.mobile_dock_keys;
    const mobileDockKeys = Array.isArray(rawDockKeys)
      ? (rawDockKeys as unknown[]).filter((x): x is string => typeof x === 'string')
      : null;

    const profileRecord = data as UserProfile & Record<string, unknown>;
    setProfile({
      ...profileRecord,
      role: effectiveRole,
      doc_id:
        (authUser?.user_metadata?.doc_id as string | undefined) ||
        (typeof profileRecord.doc_id === 'string' ? profileRecord.doc_id : null) ||
        teamMatch?.cedula ||
        null,
      canonical_faculty:
        (authUser?.user_metadata?.canonical_faculty as string | undefined) ||
        (typeof profileRecord.canonical_faculty === 'string'
          ? profileRecord.canonical_faculty
          : null) ||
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
    const access = ACCESS_MATRIX[profile.role]?.[module];
    return access === 'full' || access === 'read';
  }, [profile]);

  const isReadOnly = useCallback((module: string): boolean => {
    if (!profile || profile.active === false) return true;
    return ACCESS_MATRIX[profile.role]?.[module] !== 'full';
  }, [profile]);

  const accessLevel = useCallback((module: string): 'full' | 'read' | false => {
    if (!profile || profile.active === false) return false;
    return ACCESS_MATRIX[profile.role]?.[module] || false;
  }, [profile]);

  const canEditJournal = useCallback((journalId: string): boolean => {
    if (!profile || profile.active === false) return false;
    if (profile.role === 'admin' || profile.role === 'admin_ojs') return true;
    if (
      (profile.role === 'editor_revista' || profile.role === 'editor_libros' || profile.role === 'editor_jefe') &&
      profile.journal_id === journalId
    ) {
      return true;
    }
    return false;
  }, [profile]);

  const allowedReportTypes = profile && profile.active !== false
    ? (ALLOWED_REPORTS_BY_ROLE[profile.role] || [])
    : [];

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    window.location.href = '/login';
  }, [supabase]);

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
