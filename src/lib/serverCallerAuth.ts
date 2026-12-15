import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { normalizeAppRole, type Role } from '@/lib/roleAccessMatrix';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { resolveCanonicalTeamMember, resolveFacultyAccount } from '@/lib/unisimonTeamMaster';

export type ServerRole = Role;

export function getServerAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Normaliza cualquier rol lógico a uno de los 16 roles oficiales de `public.user_profiles.role`.
 */
export function toDbSafeProfileRole(appRole: string): Role {
  return normalizeAppRole(appRole);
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
  app_role?: string | null;
  doc_id?: string | null;
  canonical_faculty?: string | null;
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
 * prioritizing the authoritative PostgreSQL `public.user_profiles.role`.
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
  const teamMember = email ? resolveCanonicalTeamMember(email) : null;
  const facultyAccount = email ? resolveFacultyAccount(email) : null;

  const rawRoleSource =
    (typeof profile?.role === 'string' && profile.role.trim()) ||
    (typeof profile?.app_role === 'string' && profile.app_role.trim()) ||
    (typeof user.app_metadata?.app_role === 'string' && user.app_metadata.app_role.trim()) ||
    (typeof user.user_metadata?.app_role === 'string' && user.user_metadata.app_role.trim()) ||
    '';

  let resolvedRole: ServerRole;
  if (rawRoleSource) {
    resolvedRole = normalizeAppRole(rawRoleSource);
  } else if (teamMember?.appRole) {
    resolvedRole = normalizeAppRole(teamMember.appRole);
  } else if (facultyAccount) {
    resolvedRole = 'decano_facultad';
  } else {
    resolvedRole = 'investigador';
  }

  const canonicalFaculty =
    (typeof profile?.canonical_faculty === 'string' && profile.canonical_faculty.trim()
      ? profile.canonical_faculty.trim()
      : undefined) ||
    (typeof user.user_metadata?.canonical_faculty === 'string' && user.user_metadata.canonical_faculty.trim()
      ? user.user_metadata.canonical_faculty.trim()
      : undefined) ||
    facultyAccount?.facultyName ||
    teamMember?.assignedFaculty ||
    null;

  const docId =
    (typeof profile?.doc_id === 'string' && profile.doc_id.trim()
      ? profile.doc_id.trim()
      : undefined) ||
    (typeof user.user_metadata?.doc_id === 'string' && user.user_metadata.doc_id.trim()
      ? user.user_metadata.doc_id.trim()
      : undefined) ||
    teamMember?.cedula ||
    null;

  return {
    user,
    profile: profile || null,
    role: resolvedRole,
    email,
    docId,
    canonicalFaculty,
    journalId: (profile?.journal_id as string | null) || null,
    active: profile?.active !== false,
    admin,
  };
}
