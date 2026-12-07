import { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { PUBLICACIONES_TEAM_MASTER } from '@/lib/unisimonTeamMaster';
import { listAllAuthUsers, resolveServerCaller, toDbSafeProfileRole } from '@/lib/serverCallerAuth';

const OFFICIAL_TEAM_ROSTER = PUBLICACIONES_TEAM_MASTER.filter(
  (m) => m.active && m.appRole !== 'admin'
).map((m) => ({
  email: m.email,
  full_name: m.canonicalName,
  role: m.appRole,
  journal_name: m.journalName,
}));

function toDbSafeRole(role: string): string {
  return toDbSafeProfileRole(role);
}

function getStatelessAnonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

function getServiceAdminClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return null;
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    serviceKey,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

async function verifyAdminCaller(allowExecutiveRead = false) {
  const caller = await resolveServerCaller();
  if (!caller) {
    return { error: Response.json({ error: 'No autenticado' }, { status: 401 }), supabase: null };
  }

  const allowed = allowExecutiveRead
    ? caller.role === 'admin' || caller.role === 'vicerrector'
    : caller.role === 'admin';

  if (!caller.active || !allowed) {
    return { error: Response.json({ error: 'Solo los administradores pueden gestionar usuarios' }, { status: 403 }), supabase: null };
  }
  const supabase = await createServerSupabaseClient();
  return { error: null, supabase, adminUser: caller };
}

export async function GET() {
  const { error } = await verifyAdminCaller(true);
  if (error) return error;

  const adminClient = getServiceAdminClient();
  const roleOverrides: Record<string, string> = {};
  if (adminClient) {
    const allUsers = await listAllAuthUsers(adminClient);
    allUsers.forEach((u: any) => {
      if (u.user_metadata?.app_role) {
        roleOverrides[u.id] = u.user_metadata.app_role;
      }
    });
  }

  return Response.json({
    hasServiceRoleKey: Boolean(adminClient),
    officialCount: OFFICIAL_TEAM_ROSTER.length,
    roleOverrides,
  });
}

async function createOrSyncSingleUser(params: {
  email: string;
  password?: string;
  full_name: string | null;
  role: string;
  journal_id: string | null;
  avatar_url?: string | null;
  dbClient: any;
  adminClient: any | null;
  existingProfileId?: string | null;
  resetExistingPassword?: boolean;
}) {
  const {
    email, password, full_name, role, journal_id, avatar_url,
    dbClient, adminClient, existingProfileId, resetExistingPassword,
  } = params;

  const cleanEmail = email.trim().toLowerCase();
  const dbSafeRole = toDbSafeRole(role);
  const scopedRoles = ['editor_revista', 'editor_libros', 'editor_jefe'];
  const finalJournalId = scopedRoles.includes(role) ? (journal_id || null) : null;

  let targetUserId = existingProfileId || null;
  let createdNew = false;
  let passwordApplied = false;
  let note = '';

  // Case 1: User already exists in user_profiles
  if (targetUserId) {
    if (adminClient) {
      const updateAuthPayload: Record<string, any> = {
        user_metadata: { full_name: full_name || '', role: dbSafeRole, app_role: role },
        email_confirm: true,
      };
      if (password && resetExistingPassword) {
        updateAuthPayload.password = password;
      }
      const { error: pwdErr } = await adminClient.auth.admin.updateUserById(targetUserId, updateAuthPayload);
      if (pwdErr) {
        note = `Perfil actualizado, aviso Auth: ${pwdErr.message}`;
      } else if (password && resetExistingPassword) {
        passwordApplied = true;
      }
    } else if (password && resetExistingPassword) {
      note = 'Perfil actualizado (agrega SUPABASE_SERVICE_ROLE_KEY en .env.local para sobrescribir claves de cuentas existentes)';
    }
  } else {
    // Case 2: Need to create user in Supabase Auth
    if (!password || password.length < 6) {
      return { success: false, email: cleanEmail, error: 'Se requiere una contraseña de mínimo 6 caracteres' };
    }

    if (adminClient) {
      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: cleanEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name: full_name || '', role: dbSafeRole, app_role: role },
      });

      if (createErr) {
        // Check if user already exists in auth.users without profile row
        const allUsers = await listAllAuthUsers(adminClient);
        const existingAuth = allUsers.find((u: any) => u.email?.toLowerCase() === cleanEmail);
        if (existingAuth) {
          targetUserId = existingAuth.id;
          await adminClient.auth.admin.updateUserById(existingAuth.id, {
            password,
            email_confirm: true,
            user_metadata: {
              ...(existingAuth.user_metadata || {}),
              full_name: full_name || '',
              role: dbSafeRole,
              app_role: role,
            },
          });
          passwordApplied = true;
        } else {
          return { success: false, email: cleanEmail, error: createErr.message };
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
          data: { full_name: full_name || '', role: dbSafeRole, app_role: role },
        },
      });

      if (signUpErr) {
        return { success: false, email: cleanEmail, error: signUpErr.message };
      }

      if (signUpData.user) {
        // Supabase returns fake user with empty identities if email is already registered when email enumeration protection is enabled
        if (Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0) {
          return {
            success: false,
            email: cleanEmail,
            error: 'El correo ya existe en Auth. Agrega SUPABASE_SERVICE_ROLE_KEY en .env.local para sincronizarlo y asignarle clave.',
          };
        }
        targetUserId = signUpData.user.id;
        createdNew = true;
        passwordApplied = true;
        if (!signUpData.session) {
          note = 'Creado (verifica en Supabase Authentication → Providers → Email que "Confirm email" esté desactivado para acceso directo)';
        }
      }
    }

    // Small pause so any DB trigger on auth.users completes first
    await new Promise(r => setTimeout(r, 350));
  }

  if (!targetUserId) {
    return { success: false, email: cleanEmail, error: 'No se pudo obtener el ID del usuario' };
  }

  const writer = adminClient || dbClient;
  const profilePayload: Record<string, any> = {
    id: targetUserId,
    email: cleanEmail,
    full_name: full_name?.trim() || null,
    role: dbSafeRole,
    journal_id: finalJournalId,
    active: true,
  };
  if (avatar_url) profilePayload.avatar_url = avatar_url;

  const { error: upsertErr } = await writer
    .from('user_profiles')
    .upsert(profilePayload, { onConflict: 'id' });

  if (upsertErr) {
    // Fallback to update if RLS only permits UPDATE on trigger-created row
    const { error: updErr } = await writer
      .from('user_profiles')
      .update({
        full_name: full_name?.trim() || null,
        role: dbSafeRole,
        journal_id: finalJournalId,
        active: true,
        ...(avatar_url ? { avatar_url } : {}),
      })
      .eq('id', targetUserId);

    if (updErr) {
      return { success: false, email: cleanEmail, error: `Error guardando perfil: ${updErr.message}` };
    }
  }

  return {
    success: true,
    id: targetUserId,
    email: cleanEmail,
    full_name,
    role,
    createdNew,
    passwordApplied,
    note,
  };
}

export async function POST(req: NextRequest) {
  const { error, supabase } = await verifyAdminCaller();
  if (error || !supabase) return error!;

  const adminClient = getServiceAdminClient();
  const body = await req.json();

  // Batch provision all 15 official team accounts
  if (body.action === 'provision_team') {
    const defaultPassword: string = (body.defaultPassword || '').trim();
    const resetExistingPasswords = Boolean(body.resetExistingPasswords);

    if (!defaultPassword || defaultPassword.length < 6) {
      return Response.json({ error: 'Ingresa una contraseña inicial de al menos 6 caracteres' }, { status: 400 });
    }

    const dbReader = adminClient || supabase;
    const [{ data: existingProfiles }, { data: journals }] = await Promise.all([
      dbReader.from('user_profiles').select('id, email'),
      dbReader.from('journals').select('id, name'),
    ]);

    const emailToId = new Map<string, string>();
    (existingProfiles || []).forEach((p: any) => {
      if (p.email) emailToId.set(p.email.toLowerCase().trim(), p.id);
    });

    const journalNameToId = new Map<string, string>();
    (journals || []).forEach((j: any) => {
      if (j.name) journalNameToId.set(j.name.toLowerCase().trim(), j.id);
    });

    const results = [];
    for (const member of OFFICIAL_TEAM_ROSTER) {
      const existingId = emailToId.get(member.email.toLowerCase()) || null;
      const resolvedJournalId = member.journal_name
        ? (journalNameToId.get(member.journal_name.toLowerCase().trim()) || null)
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

export async function PATCH(req: NextRequest) {
  const { error, supabase } = await verifyAdminCaller();
  if (error || !supabase) return error!;

  const adminClient = getServiceAdminClient();
  const body = await req.json();
  const { id, full_name, role, journal_id, active, avatar_url, password } = body;

  if (!id) {
    return Response.json({ error: 'ID de usuario requerido' }, { status: 400 });
  }

  const writer = adminClient || supabase;
  const updateData: Record<string, any> = {};

  if (full_name !== undefined) updateData.full_name = full_name?.trim() || null;
  if (role !== undefined) {
    updateData.role = toDbSafeRole(role);
    const scopedRoles = ['editor_revista', 'editor_libros', 'editor_jefe'];
    updateData.journal_id = scopedRoles.includes(role) ? (journal_id || null) : null;
  } else if (journal_id !== undefined) {
    updateData.journal_id = journal_id || null;
  }
  if (active !== undefined) updateData.active = Boolean(active);
  if (avatar_url !== undefined && avatar_url !== null) updateData.avatar_url = avatar_url;

  if (Object.keys(updateData).length > 0) {
    const { error: updErr } = await writer
      .from('user_profiles')
      .update(updateData)
      .eq('id', id);

    if (updErr) {
      return Response.json({ error: updErr.message }, { status: 400 });
    }
  }

  if (adminClient && (role !== undefined || full_name !== undefined || (password && password.trim().length > 0))) {
    const authPatch: Record<string, any> = {};
    if (role !== undefined || full_name !== undefined) {
      const { data: existingInfo } = await adminClient.auth.admin.getUserById(id);
      authPatch.user_metadata = {
        ...(existingInfo?.user?.user_metadata || {}),
        ...(full_name !== undefined ? { full_name: full_name?.trim() || '' } : {}),
        ...(role !== undefined ? { role: toDbSafeRole(role), app_role: role } : {}),
      };
    }
    if (password && password.trim().length > 0) {
      if (password.trim().length < 6) {
        return Response.json({ error: 'La contraseña debe tener al menos 6 caracteres' }, { status: 400 });
      }
      authPatch.password = password.trim();
      authPatch.email_confirm = true;
    }
    const { error: pwdErr } = await adminClient.auth.admin.updateUserById(id, authPatch);
    if (pwdErr) {
      return Response.json({ error: `Error actualizando Auth: ${pwdErr.message}` }, { status: 400 });
    }
  } else if (password && password.trim().length > 0 && !adminClient) {
    return Response.json({
      error: 'Perfil actualizado, pero para cambiar la contraseña de un usuario existente debes agregar SUPABASE_SERVICE_ROLE_KEY en .env.local',
    }, { status: 400 });
  }

  return Response.json({ success: true });
}
