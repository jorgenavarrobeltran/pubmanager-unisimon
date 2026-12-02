'use client';

import { createContext, useContext, useEffect, useState, useCallback, useRef, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import { resolveCanonicalTeamMember, resolveFacultyAccount } from '@/lib/unisimonTeamMaster';
import type { User } from '@supabase/supabase-js';

export type Role =
  | 'admin'
  | 'director'
  | 'decano_facultad'
  | 'coord_proyectos'
  | 'gestor_firmas'
  | 'editor_libros'
  | 'editor_revista'
  | 'editor_jefe'
  | 'admin_ojs'
  | 'coord_libros'
  | 'mentor'
  | 'asistente'
  | 'apoyo_metrik'
  | 'apoyo_biblioteca'
  | 'apoyo_aliado'
  | 'investigador';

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
}

// Module access matrix: role -> modules -> 'full' | 'read' | false
// Principio de mínimo privilegio institucional:
// - /team (Evaluación de rendimiento del equipo): exclusivo de Jefatura (admin) y Dirección/Vicerrectoría (director).
// - /docentes (Gasto consolidado por docente): exclusivo de admin, director y coord_proyectos.
// - /certificates (Administración interna de certificados): exclusivo de admin, director, gestor_firmas y editor_libros.
// - investigador (Docentes): únicamente Mi Panel 360°, Mis Artículos (solicitud de Similitud/Traducción/APC/Revista) y Solicitar Certificado.
// - decano_facultad (6 Facultades): únicamente Mi Panel 360° (acotado estrictamente a su propia facultad).
export const ACCESS_MATRIX: Record<Role, Record<string, 'full' | 'read' | false>> = {
  // Jorge Armando Navarro Beltrán — Jefe del Departamento de Publicaciones (ÚNICO con Finanzas, Equipo y Configuración)
  admin: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'full', scopus: 'full', articulos: 'full', similitud: 'full', planner: 'full', journals: 'full', books: 'full', finances: 'full',
    aprobaciones: 'full', certificates: 'full', 'solicitar-certificado': 'full', policies: 'full', 'editors-school': 'full', jornadas: 'full',
    reports: 'full', settings: 'full', team: 'full', mentorias: 'full', apc: 'full', traducciones: 'full', docentes: 'full',
  },
  // Dr. Luis Ortiz (Vicerrector) y Dra. Nataly Galán (Directora de Investigación) — Doble rol: Directivo + Profesor Investigador (su propio Panel 360° docente + Servicios/Certificados como Docente + consulta de Artículos/Apoyos/Docentes/Informes)
  director: {
    'mi-panel': 'full', solicitar: 'full', dashboard: false, scopus: 'read', articulos: 'full', similitud: false, planner: false, journals: false, books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: false, 'editors-school': false, jornadas: false,
    reports: 'read', settings: false, team: false, mentorias: false, apc: 'read', traducciones: 'read', docentes: 'read',
  },
  // Decanatura / Dirección de las 6 Facultades y Departamento Oficiales (ve únicamente su facultad en Mi Panel 360°)
  decano_facultad: {
    'mi-panel': 'full', solicitar: false, dashboard: false, scopus: false, articulos: false, similitud: false, planner: false, journals: false, books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': false, policies: false, 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false,
  },
  // Fernando Alberto Peñaranda — Coordinador de Proyectos (APC, Traducciones ENAGO y Control de Gasto por Docente; Finanzas exclusivo de Jefatura)
  coord_proyectos: {
    'mi-panel': 'full', solicitar: 'read', dashboard: 'read', scopus: 'full', articulos: 'full', similitud: 'read', planner: 'full', journals: false, books: false, finances: false,
    aprobaciones: 'full', certificates: false, 'solicitar-certificado': 'read', policies: 'read', 'editors-school': false, jornadas: false,
    reports: 'read', settings: false, team: false, mentorias: false, apc: 'full', traducciones: 'full', docentes: 'read',
  },
  // Lizyany Coronado Martínez — Gestión de Firmas y Autorizaciones Vicerrectoría
  gestor_firmas: {
    'mi-panel': 'full', solicitar: 'read', dashboard: false, scopus: false, articulos: 'read', similitud: false, planner: false, journals: false, books: 'read', finances: false,
    aprobaciones: 'full', certificates: 'full', 'solicitar-certificado': 'read', policies: 'read', 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false,
  },
  // Yessica del Carmen Muñoz Reyes — Gestora Editorial (Libros + Certificados + Revista Desarrollo Gerencial + Facultad Admón + consulta APC/Traducciones)
  editor_libros: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'full', planner: 'full', journals: 'full', books: 'full', finances: false,
    aprobaciones: 'full', certificates: 'full', 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: false, settings: false, team: false, mentorias: 'full', apc: 'read', traducciones: 'read', docentes: false,
  },
  // Alejandro, Heidy, Jair, Wendy, Danilo y Sede Cúcuta — Coeditores de Revista y Gestores por Facultad (+ APC y Traducciones en lectura)
  editor_revista: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'full', planner: 'full', journals: 'full', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: false, settings: false, team: false, mentorias: 'full', apc: 'read', traducciones: 'read', docentes: false,
  },
  // Sharon Andrea Benítez Ayala — Administradora OJS Transversal (edición de las 5 Revistas Científicas + apoyo editorial)
  admin_ojs: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'full', planner: 'full', journals: 'full', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: false, settings: false, team: false, mentorias: 'full', apc: false, traducciones: false, docentes: false,
  },
  // Ronald Prieto, Yurley Hernández, Paola Sánchez, Sandra Díaz, Wilmar Pineda — Editores en Jefe (su propia revista + doble vista como Docente Investigador)
  editor_jefe: {
    'mi-panel': 'full', solicitar: 'full', dashboard: false, scopus: 'read', articulos: false, similitud: false, planner: 'full', journals: 'full', books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'read', jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false,
  },
  // Juan Fernando Piñerez — Líder Transversal de Similitud Compilatio y Divulgación
  asistente: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'full', planner: 'full', journals: 'read', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: false, settings: false, team: false, mentorias: 'full', apc: false, traducciones: false, docentes: false,
  },
  // Juan Manuel Arenas Perdomo — Gestor Metri-K (Vicerrectoría): consulta analítica + Informes CNA/ODS/Auditor Minciencias, sin manuscritos crudos de Similitud
  apoyo_metrik: {
    'mi-panel': 'full', solicitar: 'read', dashboard: 'read', scopus: 'read', articulos: 'read', similitud: false, planner: 'full', journals: 'read', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'read', policies: 'read', 'editors-school': 'read', jornadas: 'read',
    reports: 'read', settings: false, team: false, mentorias: 'read', apc: 'read', traducciones: 'read', docentes: false,
  },
  // Karen Barraza, Diego Navarro y Edgardo Maíz — Biblioteca: Libros, Bonga, Revistas y Scopus publicados (CERO manuscritos inéditos en Expedientes/Similitud)
  apoyo_biblioteca: {
    'mi-panel': 'full', solicitar: false, dashboard: 'read', scopus: 'read', articulos: false, similitud: false, planner: 'full', journals: 'read', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'read', policies: 'read', 'editors-school': false, jornadas: 'read',
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false,
  },
  // Alias legado de respaldo (apunta al perfil más restrictivo de Biblioteca)
  apoyo_aliado: {
    'mi-panel': 'full', solicitar: false, dashboard: 'read', scopus: 'read', articulos: false, similitud: false, planner: 'full', journals: 'read', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'read', policies: 'read', 'editors-school': false, jornadas: 'read',
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false,
  },
  // Perfiles auxiliares compatibles
  coord_libros: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'read', similitud: 'read', planner: 'full', journals: false, books: 'full', finances: false,
    aprobaciones: false, certificates: 'full', 'solicitar-certificado': 'full', policies: 'read', 'editors-school': false, jornadas: 'read',
    reports: false, settings: false, team: false, mentorias: 'full', apc: false, traducciones: false, docentes: false,
  },
  mentor: {
    'mi-panel': 'full', solicitar: false, dashboard: false, scopus: false, articulos: 'read', similitud: false, planner: false, journals: false, books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': false, policies: false, 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: 'full', apc: false, traducciones: false, docentes: false,
  },
  // Investigador Docente con cuenta por Cédula (Marbel Gravini y los 762 docentes):
  // Ve su Panel 360° y la Ventanilla Única con TODOS los 7 servicios (NUNCA ve módulos administrativos internos).
  investigador: {
    'mi-panel': 'full', solicitar: 'full', dashboard: false, scopus: false, articulos: false, similitud: false, planner: false, journals: false, books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: false, 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false,
  },
};

export const ALLOWED_REPORTS_BY_ROLE: Record<Role, string[]> = {
  admin: ['articulos', 'apc', 'translations', 'jornadas', 'books', 'journals', 'mentoring', 'finances', 'certificates', 'team', 'editors_school', 'executive', 'custom'],
  director: ['articulos', 'apc', 'translations', 'executive'],
  decano_facultad: ['articulos', 'apc', 'translations', 'jornadas', 'mentoring'],
  coord_proyectos: ['articulos', 'apc', 'translations'],
  gestor_firmas: ['certificates'],
  editor_libros: ['articulos', 'books', 'journals', 'jornadas', 'certificates', 'mentoring'],
  editor_revista: ['articulos', 'journals', 'jornadas', 'mentoring'],
  admin_ojs: ['journals'],
  editor_jefe: ['journals'],
  asistente: ['articulos', 'journals', 'books', 'jornadas', 'mentoring'],
  apoyo_metrik: ['articulos', 'apc', 'translations', 'books', 'journals', 'mentoring'],
  apoyo_biblioteca: ['books', 'journals'],
  apoyo_aliado: ['books', 'journals'],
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
    setProfile({
      ...(data as UserProfile),
      role: effectiveRole,
      doc_id: authUser?.user_metadata?.doc_id || teamMatch?.cedula || null,
      canonical_faculty: authUser?.user_metadata?.canonical_faculty || facMatch?.facultyName || teamMatch?.assignedFaculty || null,
    });
  }, [supabase]);

  const refreshProfile = useCallback(async () => {
    if (user) await fetchProfile(user.id, user);
  }, [user, fetchProfile]);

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

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event: string, session: any) => {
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
        await fetchProfile(u.id, u);
      } else {
        lastLoadedUserIdRef.current = null;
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
