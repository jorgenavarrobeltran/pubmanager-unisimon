'use client';

import { createContext, useContext, useEffect, useState, useCallback, useRef, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { User } from '@supabase/supabase-js';

export type Role =
  | 'admin'
  | 'director'
  | 'coord_proyectos'
  | 'gestor_firmas'
  | 'editor_libros'
  | 'editor_revista'
  | 'editor_jefe'
  | 'coord_libros'
  | 'mentor'
  | 'asistente'
  | 'investigador';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  role: Role;
  journal_id: string | null;
  avatar_url: string | null;
  active: boolean;
}

// Module access matrix: role -> modules -> 'full' | 'read' | false
export const ACCESS_MATRIX: Record<Role, Record<string, 'full' | 'read' | false>> = {
  // Jorge Navarro — Jefe del Departamento de Publicaciones
  admin: {
    dashboard: 'full', articulos: 'full', planner: 'full', journals: 'full', books: 'full', finances: 'full',
    certificates: 'full', policies: 'full', 'editors-school': 'full', jornadas: 'full',
    reports: 'full', settings: 'full', team: 'full', mentorias: 'full', apc: 'full', traducciones: 'full',
  },
  // Dr. Luis Ortiz (Vicerrector) y Dra. Nataly Galán (Directora) — Vista Ejecutiva + Bandeja Aprobación Traducción/APC
  director: {
    dashboard: 'read', articulos: 'full', planner: false, journals: false, books: false, finances: false,
    certificates: false, policies: 'read', 'editors-school': false, jornadas: 'read',
    reports: 'read', settings: false, team: 'read', mentorias: 'read', apc: 'read', traducciones: 'read',
  },
  // Fernando Alberto Peñaranda — Coordinador de Proyectos (APC, Traducciones ENAGO y Trazabilidad Financiera)
  coord_proyectos: {
    dashboard: 'read', articulos: 'full', planner: 'full', journals: false, books: false, finances: false,
    certificates: false, policies: 'read', 'editors-school': false, jornadas: false,
    reports: 'read', settings: false, team: 'read', mentorias: 'read', apc: 'full', traducciones: 'full',
  },
  // Lizyany Coronado Martínez — Gestión de Firmas y Autorizaciones Vicerrectoría
  gestor_firmas: {
    dashboard: 'read', articulos: 'full', planner: false, journals: false, books: false, finances: false,
    certificates: 'full', policies: 'read', 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false,
  },
  // Yessica Muñoz — Gestora Editorial (Facultad de Administración y Negocios + Libros + Certificados)
  editor_libros: {
    dashboard: 'read', articulos: 'full', planner: 'full', journals: 'full', books: 'full', finances: false,
    certificates: 'full', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: 'read', settings: false, team: 'read', mentorias: 'full', apc: false, traducciones: false,
  },
  // Alejandro, Heidy, Jair, Wendy, Danilo y Sede Cúcuta — Profesionales por Facultad y Coeditores
  editor_revista: {
    dashboard: 'read', articulos: 'full', planner: 'full', journals: 'full', books: 'read', finances: false,
    certificates: 'read', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: 'read', settings: false, team: 'read', mentorias: 'full', apc: false, traducciones: false,
  },
  // Ronald Prieto, Yurley Hernández, Paola Sánchez, Sandra Díaz, Wilmar Pineda — Editores en Jefe
  editor_jefe: {
    dashboard: 'read', articulos: 'read', planner: 'full', journals: 'full', books: false, finances: false,
    certificates: false, policies: 'read', 'editors-school': 'read', jornadas: false,
    reports: 'read', settings: false, team: 'read', mentorias: false, apc: false, traducciones: false,
  },
  // Sharon Benítez y Juan Fernando Piñerez — Apoyo Editorial
  asistente: {
    dashboard: 'read', articulos: 'full', planner: 'full', journals: 'read', books: 'read', finances: false,
    certificates: false, policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: 'read', settings: false, team: 'read', mentorias: 'full', apc: false, traducciones: false,
  },
  // Perfiles auxiliares compatibles
  coord_libros: {
    dashboard: 'read', articulos: 'read', planner: 'full', journals: false, books: 'full', finances: false,
    certificates: 'full', policies: 'read', 'editors-school': false, jornadas: 'read',
    reports: 'read', settings: false, team: 'read', mentorias: 'full', apc: false, traducciones: false,
  },
  mentor: {
    dashboard: 'read', articulos: 'read', planner: false, journals: false, books: false, finances: false,
    certificates: false, policies: 'read', 'editors-school': false, jornadas: false,
    reports: 'read', settings: false, team: 'read', mentorias: 'full', apc: false, traducciones: false,
  },
  // Investigador Docente con cuenta propia
  investigador: {
    dashboard: false, articulos: 'full', planner: false, journals: false, books: false, finances: false,
    certificates: 'read', policies: 'read', 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false,
  },
};

export const ALLOWED_REPORTS_BY_ROLE: Record<Role, string[]> = {
  admin: ['articulos', 'apc', 'translations', 'jornadas', 'books', 'journals', 'mentoring', 'finances', 'certificates', 'team', 'editors_school', 'executive', 'custom'],
  director: ['articulos', 'apc', 'translations', 'jornadas', 'mentoring', 'team', 'executive'],
  coord_proyectos: ['articulos', 'apc', 'translations'],
  gestor_firmas: ['certificates'],
  editor_libros: ['articulos', 'books', 'journals', 'jornadas', 'certificates', 'mentoring'],
  editor_revista: ['articulos', 'journals', 'jornadas', 'mentoring'],
  editor_jefe: ['journals'],
  asistente: ['articulos', 'journals', 'books', 'jornadas', 'mentoring'],
  coord_libros: ['books', 'jornadas', 'certificates'],
  mentor: ['mentoring'],
  investigador: [],
};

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
  const supabaseRef = useRef(createClient());
  const supabase = supabaseRef.current;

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
    const metaRole = authUser?.user_metadata?.app_role as Role | undefined;
    const cleanMail = data.email?.toLowerCase()?.trim();
    const effectiveRole: Role = metaRole && ACCESS_MATRIX[metaRole]
      ? metaRole
      : cleanMail === 'fernando.penaranda@unisimon.edu.co'
        ? 'coord_proyectos'
        : cleanMail === 'lizyany.coronado@unisimon.edu.co'
          ? 'gestor_firmas'
          : (data.role as Role);
    setProfile({ ...(data as UserProfile), role: effectiveRole });
  }, [supabase]);

  const refreshProfile = useCallback(async () => {
    if (user) await fetchProfile(user.id, user);
  }, [user, fetchProfile]);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      const { data: { user: u } } = await supabase.auth.getUser();
      if (!mounted) return;
      setUser(u);
      if (u) await fetchProfile(u.id, u);
      setLoading(false);
    };
    init();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event: any, session: any) => {
      if (!mounted) return;
      const u = session?.user ?? null;
      setUser(u);
      if (u) {
        await fetchProfile(u.id, u);
      } else {
        setProfile(null);
      }
      setLoading(false);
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
    if (profile.role === 'admin') return true;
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
