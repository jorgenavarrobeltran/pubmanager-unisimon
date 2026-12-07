import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { resolveCanonicalTeamMember, resolveFacultyAccount } from '@/lib/unisimonTeamMaster';

export type ServerRole =
  | 'admin'
  | 'vicerrector'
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

const VALID_ROLES = new Set<string>([
  'admin',
  'vicerrector',
  'director',
  'decano_facultad',
  'coord_proyectos',
  'gestor_firmas',
  'editor_libros',
  'editor_revista',
  'editor_jefe',
  'admin_ojs',
  'coord_libros',
  'mentor',
  'asistente',
  'apoyo_metrik',
  'apoyo_biblioteca',
  'apoyo_aliado',
  'investigador',
]);

export function getServerAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Maps any logical PubManager role to a PostgreSQL-safe `user_profiles.role` enum/check value.
 */
export function toDbSafeProfileRole(appRole: string): string {
  const allowedDbRoles = new Set([
    'admin',
    'director',
    'editor_libros',
    'editor_revista',
    'coord_libros',
    'mentor',
    'asistente',
  ]);
  if (allowedDbRoles.has(appRole)) return appRole;
  if (appRole === 'coord_proyectos') return 'coord_libros';
  if (appRole === 'editor_jefe') return 'editor_revista';
  if (appRole === 'decano_facultad' || appRole === 'vicerrector') return 'director';
  // gestor_firmas, apoyo_aliado, investigador -> 'asistente' in DB (actual appRole lives in user_metadata.app_role)
  return 'asistente';
}

/**
 * Paginates `admin.auth.admin.listUsers` across ALL pages so >500 users (763 docentes + staff) are never truncated.
 */
export async function listAllAuthUsers(admin: SupabaseClient): Promise<User[]> {
  const all: User[] = [];
  let page = 1;
  const perPage = 500;
  while (page <= 20) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error || !data?.users?.length) break;
    all.push(...data.users);
    if (data.users.length < perPage) break;
    page += 1;
  }
  return all;
}

export interface ServerUserProfileRow {
  id?: string;
  email?: string | null;
  full_name?: string | null;
  role?: string | null;
  journal_id?: string | null;
  active?: boolean | null;
  [key: string]: unknown;
}

export interface ResolvedServerCaller {
  user: User;
  profile: ServerUserProfileRow | null;
  role: ServerRole;
  email: string;
  docId: string | null;
  canonicalFaculty: string | null;
  journalId: string | null;
  active: boolean;
  admin: SupabaseClient;
}

/**
 * Safely authenticates and resolves the caller's exact `ServerRole`, `canonicalFaculty`, and `journalId`
 * without ever querying non-existent columns on `user_profiles` or confusing `user_metadata` vs `app_metadata`.
 */
export async function resolveServerCaller(existingAdmin?: SupabaseClient): Promise<ResolvedServerCaller | null> {
  const supabase = await createServerSupabaseClient();
  let user: User | null = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data?.user ?? null;
  } catch {
    user = null;
  }
  if (!user) return null;

  const admin = existingAdmin || getServerAdminClient();
  const { data: profile } = await admin
    .from('user_profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  const email = (user.email || profile?.email || '').toLowerCase().trim();
  const metaRoleRaw = (user.user_metadata?.app_role || user.app_metadata?.app_role || '') as string;
  const teamMember = email ? resolveCanonicalTeamMember(email) : null;
  const facultyAccount = email ? resolveFacultyAccount(email) : null;

  let resolvedRole: ServerRole = 'investigador';
  if (email === 'jorge.navarro@unisimon.edu.co') {
    resolvedRole = 'admin';
  } else if (teamMember?.appRole && VALID_ROLES.has(teamMember.appRole)) {
    resolvedRole = teamMember.appRole as ServerRole;
  } else if (facultyAccount) {
    resolvedRole = 'decano_facultad';
  } else if (metaRoleRaw && VALID_ROLES.has(metaRoleRaw)) {
    resolvedRole = metaRoleRaw as ServerRole;
  } else if (profile?.role && VALID_ROLES.has(profile.role)) {
    // Prevent accidental privilege escalation when a docente was saved with DB fallback role 'asistente'
    if (profile.role === 'asistente' && !teamMember) {
      resolvedRole = 'investigador';
    } else {
      resolvedRole = profile.role as ServerRole;
    }
  }

  const canonicalFaculty =
    (user.user_metadata?.canonical_faculty as string | undefined) ||
    facultyAccount?.facultyName ||
    teamMember?.assignedFaculty ||
    null;

  const docId =
    (user.user_metadata?.doc_id as string | undefined) ||
    teamMember?.cedula ||
    null;

  return {
    user,
    profile: profile || null,
    role: resolvedRole,
    email,
    docId,
    canonicalFaculty,
    journalId: profile?.journal_id || null,
    active: profile?.active !== false,
    admin,
  };
}
