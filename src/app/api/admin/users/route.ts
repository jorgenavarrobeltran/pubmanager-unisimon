import { NextRequest } from 'next/server';
import {
  createClient,
  type AdminUserAttributes,
  type SupabaseClient,
} from '@supabase/supabase-js';
import { normalizeAppRole, type Role } from '@/lib/roleAccessMatrix';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { PUBLICACIONES_TEAM_MASTER } from '@/lib/unisimonTeamMaster';
import {
  listAllAuthUsers,
  resolveServerCaller,
  toDbSafeProfileRole,
} from '@/lib/serverCallerAuth';

const SCOPED_JOURNAL_ROLES: readonly Role[] = [
  'editor_revista',
  'editor_libros',
  'editor_jefe',
];

const OFFICIAL_TEAM_ROSTER = PUBLICACIONES_TEAM_MASTER.filter(
  (m) => m.active && m.appRole !== 'admin',
).map((m) => ({
  email: m.email,
  full_name: m.canonicalName,
  role: m.appRole,
  journal_name: m.journalName,
}));

function toDbSafeRole(role: string): Role {
  return toDbSafeProfileRole(role);
}

function getStatelessAnonClient(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

function getServiceAdminClient(): SupabaseClient | null {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return null;
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    serviceKey,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

async function verifyAdminCaller(allowExecutiveRead = false) {
  const caller = await resolveServerCaller();
  if (!caller) {
    return {
      error: Response.json({ error: 'No autenticado' }, { status: 401 }),
      supabase: null,
    };
  }

  const allowed = allowExecutiveRead
    ? caller.role === 'admin' || caller.role === 'vicerrector'
    : caller.role === 'admin';

  if (!caller.active || !allowed) {
    return {
      error: Response.json(
        { error: 'Solo los administradores pueden gestionar usuarios' },
        { status: 403 },
      ),
      supabase: null,
    };
  }
  const supabase = await createServerSupabaseClient();
  return { error: null, supabase, adminUser: caller };
}

export async function GET() {
  const { error } = await verifyAdminCaller(true);
  if (error) return error;

  const adminClient = getServiceAdminClient();
  const roleOverrides: Record<string, Role> = {};
  if (adminClient) {
    const allUsers = await listAllAuthUsers(adminClient);
    for (const u of allUsers) {
      const rawMetaRole =
        (typeof u.app_metadata?.app_role === 'string' && u.app_metadata.app_role) ||
        (typeof u.user_metadata?.app_role === 'string' && u.user_metadata.app_role) ||
        '';
      if (rawMetaRole) {
        roleOverrides[u.id] = normalizeAppRole(rawMetaRole);
      }
    }
  }

  return Response.json({
    hasServiceRoleKey: Boolean(adminClient),
    officialCount: OFFICIAL_TEAM_ROSTER.length,
    roleOverrides,
  });
}

async function upsertUserProfileRow(params: {
  writer: SupabaseClient;
  id: string;
  email: string;
  full_name: string | null;
  dbSafeRole: Role;
  journal_id: string | null;
  avatar_url?: string | null;
}): Promise<{ errorMessage: string | null }> {
  const { writer, id, email, full_name, dbSafeRole, journal_id, avatar_url } = params;

  const fullPayload: Record<string, unknown> = {
    id,
    email,
    full_name: full_name?.trim() || null,
    role: dbSafeRole,
    app_role: dbSafeRole,
    journal_id,
    active: true,
  };
  if (avatar_url) {
    fullPayload.avatar_url = avatar_url;
  }

  let { error: upsertErr } = await writer
    .from('user_profiles')
    .upsert(fullPayload, { onConflict: 'id' });

  if (upsertErr && upsertErr.message.includes('app_role')) {
    const fallbackUpsert = { ...fullPayload };
    delete fallbackUpsert.app_role;
    const retry = await writer
      .from('user_profiles')
      .upsert(fallbackUpsert, { onConflict: 'id' });
    upsertErr = retry.error;
  }

  if (!upsertErr) {
    return { errorMessage: null };
  }

  // Fallback to UPDATE if RLS only permits UPDATE on trigger-created row
  const updatePayload: Record<string, unknown> = {
    full_name: full_name?.trim() || null,
    role: dbSafeRole,
    app_role: dbSafeRole,
    journal_id,
    active: true,
    ...(avatar_url ? { avatar_url } : {}),
  };

  let { error: updErr } = await writer
    .from('user_profiles')
    .update(updatePayload)
    .eq('id', id);

  if (updErr && updErr.message.includes('app_role')) {
    const fallbackUpdate = { ...updatePayload };
    delete fallbackUpdate.app_role;
    const retryUpd = await writer
      .from('user_profiles')
      .update(fallbackUpdate)
      .eq('id', id);
    updErr = retryUpd.error;
  }

  if (updErr) {
    return { errorMessage: `Error guardando perfil: ${updErr.message}` };
  }
  return { errorMessage: null };
}

async function createOrSyncSingleUser(params: {
  email: string;
  password?: string;
  full_name: string | null;
  role: string;
  journal_id: string | null;
  avatar_url?: string | null;
  dbClient: SupabaseClient;
  adminClient: SupabaseClient | null;
  existingProfileId?: string | null;
  resetExistingPassword?: boolean;
}) {
  const {
    email,
    password,
    full_name,
    role,
    journal_id,
    avatar_url,
    dbClient,
    adminClient,
    existingProfileId,
    resetExistingPassword,
  } = params;

  const cleanEmail = email.trim().toLowerCase();
  const dbSafeRole = toDbSafeRole(role);
  const finalJournalId = SCOPED_JOURNAL_ROLES.includes(dbSafeRole)
    ? journal_id || null
    : null;

  let targetUserId = existingProfileId || null;
  let createdNew = false;
  let passwordApplied = false;
  let note = '';

  // Case 1: User already exists in user_profiles
  if (targetUserId) {
    if (adminClient) {
      const { data: existingAuthData } = await adminClient.auth.admin.getUserById(targetUserId);
      const updateAuthPayload: AdminUserAttributes = {
        user_metadata: {
          ...(existingAuthData?.user?.user_metadata || {}),
          full_name: full_name || '',
          role: dbSafeRole,
          app_role: dbSafeRole,
        },
        app_metadata: {
          ...(existingAuthData?.user?.app_metadata || {}),
          role: dbSafeRole,
          app_role: dbSafeRole,
        },
        email_confirm: true,
      };
      if (password && resetExistingPassword) {
        updateAuthPayload.password = password;
      }
      const { error: pwdErr } = await adminClient.auth.admin.updateUserById(
        targetUserId,
        updateAuthPayload,
      );
      if (pwdErr) {
        note = `Perfil actualizado, aviso Auth: ${pwdErr.message}`;
      } else if (password && resetExistingPassword) {
        passwordApplied = true;
      }
    } else if (password && resetExistingPassword) {
      note =
        'Perfil actualizado (agrega SUPABASE_SERVICE_ROLE_KEY en .env.local para sobrescribir claves de cuentas existentes)';
    }
  } else {
    // Case 2: Need to create user in Supabase Auth
    if (!password || password.length < 6) {
      return {
        success: false,
        email: cleanEmail,
        role: dbSafeRole,
        error: 'Se requiere una contraseña de mínimo 6 caracteres',
      };
    }

    if (adminClient) {
      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: cleanEmail,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: full_name || '',
          role: dbSafeRole,
          app_role: dbSafeRole,
        },
        app_metadata: {
          role: dbSafeRole,
          app_role: dbSafeRole,
        },
      });

      if (createErr) {
        // Check if user already exists in auth.users without profile row
        const allUsers = await listAllAuthUsers(adminClient);
        const existingAuth = allUsers.find((u) => u.email?.toLowerCase() === cleanEmail);
        if (existingAuth) {
          targetUserId = existingAuth.id;
          await adminClient.auth.admin.updateUserById(existingAuth.id, {
            password,
            email_confirm: true,
            user_metadata: {
              ...(existingAuth.user_metadata || {}),
              full_name: full_name || '',
              role: dbSafeRole,
              app_role: dbSafeRole,
            },
            app_metadata: {
              ...(existingAuth.app_metadata || {}),
              role: dbSafeRole,
              app_role: dbSafeRole,
            },
          });
          passwordApplied = true;
        } else {
          return {
            success: false,
            email: cleanEmail,
            role: dbSafeRole,
            error: createErr.message,
          };
        }
      } else if (created.user) {
        targetUserId = created.user.id;
        createdNew = true;
        passwordApplied = true;
      }
    } else {
      // Fallback: Stateless anon signUp (never overwrites admin session cookies)
      const stateless = getStatelessAnonClient();
      const { data: signUpData, error: signUpErr } = await stateless.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: full_name || '',
            role: dbSafeRole,
            app_role: dbSafeRole,
          },
        },
      });

      if (signUpErr) {
        return {
          success: false,
          email: cleanEmail,
          role: dbSafeRole,
          error: signUpErr.message,
        };
      }

      if (signUpData.user) {
        if (
          Array.isArray(signUpData.user.identities) &&
          signUpData.user.identities.length === 0
        ) {
          return {
            success: false,
            email: cleanEmail,
            role: dbSafeRole,
            error:
              'El correo ya existe en Auth. Agrega SUPABASE_SERVICE_ROLE_KEY en .env.local para sincronizarlo y asignarle clave.',
          };
        }
        targetUserId = signUpData.user.id;
        createdNew = true;
        passwordApplied = true;
        if (!signUpData.session) {
          note =
            'Creado (verifica en Supabase Authentication → Providers → Email que "Confirm email" esté desactivado para acceso directo)';
        }
      }
    }

    // Small pause so any DB trigger on auth.users completes first
    await new Promise((r) => setTimeout(r, 350));
  }

  if (!targetUserId) {
    return {
      success: false,
      email: cleanEmail,
      role: dbSafeRole,
      error: 'No se pudo obtener el ID del usuario',
    };
  }

  const writer = adminClient || dbClient;
  const { errorMessage } = await upsertUserProfileRow({
    writer,
    id: targetUserId,
    email: cleanEmail,
    full_name,
    dbSafeRole,
    journal_id: finalJournalId,
    avatar_url,
  });

  if (errorMessage) {
    return {
      success: false,
      email: cleanEmail,
      role: dbSafeRole,
      error: errorMessage,
    };
  }

  return {
    success: true,
    id: targetUserId,
    email: cleanEmail,
    full_name,
    role: dbSafeRole,
    createdNew,
    passwordApplied,
    note,
  };
}

interface PostUsersBody {
  action?: string;
  defaultPassword?: string;
  resetExistingPasswords?: boolean;
  email?: string;
  password?: string;
  full_name?: string | null;
  role?: string;
  journal_id?: string | null;
  avatar_url?: string | null;
}

export async function POST(req: NextRequest) {
  const { error, supabase } = await verifyAdminCaller();
  if (error || !supabase) return error!;

  const adminClient = getServiceAdminClient();
  const body = (await req.json()) as PostUsersBody;

  // Batch provision all active official team accounts (excluding admin)
  if (body.action === 'provision_team') {
    const defaultPassword = (body.defaultPassword || '').trim();
    const resetExistingPasswords = Boolean(body.resetExistingPasswords);

    if (!defaultPassword || defaultPassword.length < 6) {
      return Response.json(
        { error: 'Ingresa una contraseña inicial de al menos 6 caracteres' },
        { status: 400 },
      );
    }

    const dbReader = adminClient || supabase;
    const [{ data: existingProfiles }, { data: journals }] = await Promise.all([
      dbReader.from('user_profiles').select('id, email'),
      dbReader.from('journals').select('id, name'),
    ]);

    const emailToId = new Map<string, string>();
    for (const p of (existingProfiles || []) as Array<{ id: string; email: string | null }>) {
      if (p.email) emailToId.set(p.email.toLowerCase().trim(), p.id);
    }

    const journalNameToId = new Map<string, string>();
    for (const j of (journals || []) as Array<{ id: string; name: string | null }>) {
      if (j.name) journalNameToId.set(j.name.toLowerCase().trim(), j.id);
    }

    const results = [];
    for (const member of OFFICIAL_TEAM_ROSTER) {
      const existingId = emailToId.get(member.email.toLowerCase()) || null;
      const resolvedJournalId = member.journal_name
        ? journalNameToId.get(member.journal_name.toLowerCase().trim()) || null
        : null;

      const res = await createOrSyncSingleUser({
        email: member.email,
        password: defaultPassword,
        full_name: member.full_name,
        role: member.role,
        journal_id: resolvedJournalId,
        dbClient: supabase,
        adminClient,
        existingProfileId: existingId,
        resetExistingPassword: resetExistingPasswords,
      });
      results.push({ ...res, journal_name: member.journal_name });
    }

    return Response.json({
      success: true,
      hasServiceRoleKey: Boolean(adminClient),
      results,
    });
  }

  // Single user creation
  const res = await createOrSyncSingleUser({
    email: body.email || '',
    password: body.password || '',
    full_name: body.full_name || null,
    role: body.role || 'asistente',
    journal_id: body.journal_id || null,
    avatar_url: body.avatar_url || null,
    dbClient: supabase,
    adminClient,
  });

  if (!res.success) {
    return Response.json({ error: res.error }, { status: 400 });
  }
  return Response.json(res);
}

interface PatchUserBody {
  id?: string;
  full_name?: string | null;
  role?: string;
  journal_id?: string | null;
  active?: boolean;
  avatar_url?: string | null;
  password?: string;
}

export async function PATCH(req: NextRequest) {
  const { error, supabase } = await verifyAdminCaller();
  if (error || !supabase) return error!;

  const adminClient = getServiceAdminClient();
  const body = (await req.json()) as PatchUserBody;
  const { id, full_name, role, journal_id, active, avatar_url, password } = body;

  if (!id) {
    return Response.json({ error: 'ID de usuario requerido' }, { status: 400 });
  }

  const writer = adminClient || supabase;
  const updateData: Record<string, unknown> = {};
  const dbSafePatchRole: Role | undefined =
    role !== undefined ? toDbSafeRole(role) : undefined;

  if (full_name !== undefined) updateData.full_name = full_name?.trim() || null;
  if (dbSafePatchRole !== undefined) {
    updateData.role = dbSafePatchRole;
    updateData.app_role = dbSafePatchRole;
    updateData.journal_id = SCOPED_JOURNAL_ROLES.includes(dbSafePatchRole)
      ? journal_id || null
      : null;
  } else if (journal_id !== undefined) {
    updateData.journal_id = journal_id || null;
  }
  if (active !== undefined) updateData.active = Boolean(active);
  if (avatar_url !== undefined && avatar_url !== null) updateData.avatar_url = avatar_url;

  if (Object.keys(updateData).length > 0) {
    let { error: updErr } = await writer
      .from('user_profiles')
      .update(updateData)
      .eq('id', id);

    if (updErr && updErr.message.includes('app_role')) {
      const fallbackUpdate = { ...updateData };
      delete fallbackUpdate.app_role;
      const retry = await writer
        .from('user_profiles')
        .update(fallbackUpdate)
        .eq('id', id);
      updErr = retry.error;
    }

    if (updErr) {
      return Response.json({ error: updErr.message }, { status: 400 });
    }
  }

  const cleanPwd = typeof password === 'string' ? password.trim() : '';

  if (adminClient && (dbSafePatchRole !== undefined || full_name !== undefined || cleanPwd.length > 0)) {
    const authPatch: AdminUserAttributes = {};
    if (dbSafePatchRole !== undefined || full_name !== undefined) {
      const { data: existingInfo } = await adminClient.auth.admin.getUserById(id);
      authPatch.user_metadata = {
        ...(existingInfo?.user?.user_metadata || {}),
        ...(full_name !== undefined ? { full_name: full_name?.trim() || '' } : {}),
        ...(dbSafePatchRole !== undefined
          ? { role: dbSafePatchRole, app_role: dbSafePatchRole }
          : {}),
      };
      if (dbSafePatchRole !== undefined) {
        authPatch.app_metadata = {
          ...(existingInfo?.user?.app_metadata || {}),
          role: dbSafePatchRole,
          app_role: dbSafePatchRole,
        };
      }
    }
    if (cleanPwd.length > 0) {
      if (cleanPwd.length < 6) {
        return Response.json(
          { error: 'La contraseña debe tener al menos 6 caracteres' },
          { status: 400 },
        );
      }
      authPatch.password = cleanPwd;
      authPatch.email_confirm = true;
    }
    const { error: pwdErr } = await adminClient.auth.admin.updateUserById(id, authPatch);
    if (pwdErr) {
      return Response.json(
        { error: `Error actualizando Auth: ${pwdErr.message}` },
        { status: 400 },
      );
    }
  } else if (cleanPwd.length > 0 && !adminClient) {
    return Response.json(
      {
        error:
          'Perfil actualizado, pero para cambiar la contraseña de un usuario existente debes agregar SUPABASE_SERVICE_ROLE_KEY en .env.local',
      },
      { status: 400 },
    );
  }

  return Response.json({ success: true });
}
