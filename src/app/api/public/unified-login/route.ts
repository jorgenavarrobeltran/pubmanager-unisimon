import { NextRequest, NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { normalizeAppRole, type Role } from '@/lib/roleAccessMatrix';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import { listAllAuthUsers, toDbSafeProfileRole } from '@/lib/serverCallerAuth';
import {
  PUBLICACIONES_TEAM_MASTER,
  OFFICIAL_FACULTY_ACCOUNTS,
  resolveCanonicalTeamMember,
  resolveFacultyAccount,
} from '@/lib/unisimonTeamMaster';

function resolveInitialRedirectForRole(rawRole?: string | null): string {
  const role: Role = normalizeAppRole(rawRole);
  switch (role) {
    case 'admin':
    case 'vicerrector':
    case 'director':
      return '/';
    case 'coord_proyectos':
      return '/articulos';
    case 'gestor_firmas':
      return '/aprobaciones';
    case 'apoyo_metrik':
      return '/scopus';
    case 'investigador':
    case 'dir_biblioteca':
    case 'directora_metrik':
    case 'gestor_mentoria':
    case 'decano_facultad':
    case 'editor_libros':
    case 'editor_revista':
    case 'admin_ojs':
    case 'asistente':
    case 'editor_jefe':
    default:
      return '/mi-panel';
  }
}

async function safeUpsertLoginProfile(
  adminClient: SupabaseClient,
  payload: {
    id: string;
    email: string;
    full_name: string;
    role: Role;
    active: boolean;
  },
) {
  const withAppRole: Record<string, unknown> = {
    ...payload,
    app_role: payload.role,
  };
  const { error } = await adminClient
    .from('user_profiles')
    .upsert(withAppRole, { onConflict: 'id' });
  if (error && error.message.includes('app_role')) {
    await adminClient.from('user_profiles').upsert(payload, { onConflict: 'id' });
  }
}

function getServiceAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getStatelessAnonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

function toAuthSafePassword(rawPwd: string): string {
  const clean = rawPwd.trim();
  // Supabase Auth requires >= 6 characters; pad rare 5-digit foreign IDs deterministically
  return clean.length >= 6 ? clean : `USB-${clean.padStart(5, '0')}`;
}

interface TeamCredentialOverrideRow {
  target_id: string;
  cedula?: string | null;
  access_code?: string | null;
}

async function loadTeamCredentialOverrides(
  adminClient: SupabaseClient | null,
): Promise<Record<string, { cedula?: string; accessCode?: string }>> {
  if (!adminClient) return {};
  try {
    const { data: rows, error } = await adminClient
      .from('team_credential_overrides')
      .select('*');
    if (error || !rows) return {};
    const out: Record<string, { cedula?: string; accessCode?: string }> = {};
    for (const r of rows as TeamCredentialOverrideRow[]) {
      out[r.target_id] = {
        ...(r.cedula ? { cedula: r.cedula } : {}),
        ...(r.access_code ? { accessCode: r.access_code } : {}),
      };
    }
    return out;
  } catch {
    return {};
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawIdentifier = String(body?.identifier || '').trim();
    const rawPassword = String(body?.password || '').trim();

    if (!rawIdentifier || !rawPassword) {
      return NextResponse.json(
        { error: 'Ingresa tu usuario, cédula o correo institucional y tu contraseña.' },
        { status: 400 }
      );
    }

    const adminClient = getServiceAdminClient();
    const anonClient = getStatelessAnonClient();
    const overrides = await loadTeamCredentialOverrides(adminClient);

    const cleanLower = rawIdentifier.toLowerCase();
    const digitsOnly = rawIdentifier.replace(/\D/g, '');

    // 1. Check Official Faculty Account (6 Academic Units)
    let matchedFaculty = resolveFacultyAccount(rawIdentifier);
    if (!matchedFaculty && digitsOnly.length >= 5) {
      matchedFaculty = OFFICIAL_FACULTY_ACCOUNTS.find(f => {
        const ov = overrides[f.id]?.accessCode || f.accessCode;
        return ov === digitsOnly;
      }) || null;
    }

    if (matchedFaculty) {
      const expectedCode = overrides[matchedFaculty.id]?.accessCode || matchedFaculty.accessCode;
      const candidatePasswords = Array.from(new Set([rawPassword, toAuthSafePassword(rawPassword)]));

      for (const pwd of candidatePasswords) {
        const { data: signOk } = await anonClient.auth.signInWithPassword({
          email: matchedFaculty.email,
          password: pwd,
        });
        if (signOk?.user) {
          return NextResponse.json({
            ok: true,
            resolvedEmail: matchedFaculty.email,
            authPassword: pwd,
            redirectTo: '/mi-panel',
            accountKind: 'facultad',
            displayName: matchedFaculty.facultyName,
          });
        }
      }

      // First-time provision or default access code match (when custom password hasn't been changed)
      if (adminClient && (rawPassword === expectedCode || rawPassword.toLowerCase() === matchedFaculty.username)) {
        const safePwd = toAuthSafePassword(rawPassword);
        const facultyRole = toDbSafeProfileRole('decano_facultad');
        const allUsers = await listAllAuthUsers(adminClient);
        const existing = allUsers.find(
          (u) => (u.email || '').toLowerCase() === matchedFaculty!.email.toLowerCase()
        );
        if (!existing) {
          const { data: created } = await adminClient.auth.admin.createUser({
            email: matchedFaculty.email,
            password: safePwd,
            email_confirm: true,
            user_metadata: {
              full_name: `Decanatura / Dirección — ${matchedFaculty.facultyName}`,
              role: facultyRole,
              app_role: facultyRole,
              canonical_faculty: matchedFaculty.facultyName,
              doc_id: expectedCode,
              username: matchedFaculty.username,
            },
            app_metadata: {
              role: facultyRole,
              app_role: facultyRole,
            },
          });
          if (created?.user) {
            await safeUpsertLoginProfile(adminClient, {
              id: created.user.id,
              email: matchedFaculty.email,
              full_name: `Decanatura / Dirección — ${matchedFaculty.facultyName}`,
              role: facultyRole,
              active: true,
            });
          }
        } else if (!existing.user_metadata?.custom_password_changed) {
          await adminClient.auth.admin.updateUserById(existing.id, {
            password: safePwd,
            email_confirm: true,
          });
        }

        const { data: retryOk } = await anonClient.auth.signInWithPassword({
          email: matchedFaculty.email,
          password: safePwd,
        });
        if (retryOk?.user) {
          return NextResponse.json({
            ok: true,
            resolvedEmail: matchedFaculty.email,
            authPassword: safePwd,
            redirectTo: resolveInitialRedirectForRole('decano_facultad'),
            accountKind: 'facultad',
            displayName: matchedFaculty.facultyName,
          });
        }
      }

      return NextResponse.json({ error: 'Código o contraseña de facultad incorrectos.' }, { status: 401 });
    }

    // 2. Check Publicaciones Team Member / Editor en Jefe / Directivo (by email, username, or cedula)
    let matchedTeam = resolveCanonicalTeamMember(rawIdentifier);
    if (!matchedTeam && digitsOnly.length >= 5) {
      matchedTeam = PUBLICACIONES_TEAM_MASTER.find(m => {
        const effCedula = overrides[m.id]?.cedula || m.cedula;
        return effCedula && effCedula === digitsOnly;
      }) || null;
    }

    if (matchedTeam && matchedTeam.active) {
      const effCedula = overrides[matchedTeam.id]?.cedula || matchedTeam.cedula;
      const teamRole = normalizeAppRole(matchedTeam.appRole);
      const dbSafeRole = toDbSafeProfileRole(teamRole);
      const teamRedirectTo = resolveInitialRedirectForRole(teamRole);
      const candidatePasswords = Array.from(new Set([rawPassword, toAuthSafePassword(rawPassword)]));

      for (const pwd of candidatePasswords) {
        const { data: signOk } = await anonClient.auth.signInWithPassword({
          email: matchedTeam.email,
          password: pwd,
        });
        if (signOk?.user) {
          if (
            adminClient &&
            (signOk.user.user_metadata?.app_role !== dbSafeRole ||
              signOk.user.app_metadata?.app_role !== dbSafeRole)
          ) {
            await adminClient.auth.admin
              .updateUserById(signOk.user.id, {
                user_metadata: {
                  ...(signOk.user.user_metadata || {}),
                  role: dbSafeRole,
                  app_role: dbSafeRole,
                },
                app_metadata: {
                  ...(signOk.user.app_metadata || {}),
                  role: dbSafeRole,
                  app_role: dbSafeRole,
                },
              })
              .catch(() => null);
          }
          return NextResponse.json({
            ok: true,
            resolvedEmail: matchedTeam.email,
            authPassword: pwd,
            redirectTo: teamRedirectTo,
            accountKind: 'equipo',
            displayName: matchedTeam.canonicalName,
          });
        }
      }

      // Allow first-time login with verified Cédula if user has not manually set a custom password yet
      if (adminClient && effCedula && rawPassword === effCedula) {
        const safePwd = toAuthSafePassword(effCedula);
        const allUsers = await listAllAuthUsers(adminClient);
        const existing = allUsers.find(
          (u) => (u.email || '').toLowerCase() === matchedTeam!.email.toLowerCase()
        );
        if (!existing) {
          const { data: created } = await adminClient.auth.admin.createUser({
            email: matchedTeam.email,
            password: safePwd,
            email_confirm: true,
            user_metadata: {
              full_name: matchedTeam.canonicalName,
              role: dbSafeRole,
              app_role: dbSafeRole,
              doc_id: effCedula,
              username: matchedTeam.username,
            },
            app_metadata: {
              role: dbSafeRole,
              app_role: dbSafeRole,
            },
          });
          if (created?.user) {
            await safeUpsertLoginProfile(adminClient, {
              id: created.user.id,
              email: matchedTeam.email,
              full_name: matchedTeam.canonicalName,
              role: dbSafeRole,
              active: true,
            });
          }
        } else if (!existing.user_metadata?.custom_password_changed) {
          await adminClient.auth.admin.updateUserById(existing.id, {
            password: safePwd,
            email_confirm: true,
            user_metadata: {
              ...(existing.user_metadata || {}),
              role: dbSafeRole,
              app_role: dbSafeRole,
              doc_id: effCedula,
            },
            app_metadata: {
              ...(existing.app_metadata || {}),
              role: dbSafeRole,
              app_role: dbSafeRole,
            },
          });
        }
        const { data: retryOk } = await anonClient.auth.signInWithPassword({
          email: matchedTeam.email,
          password: safePwd,
        });
        if (retryOk?.user) {
          return NextResponse.json({
            ok: true,
            resolvedEmail: matchedTeam.email,
            authPassword: safePwd,
            redirectTo: teamRedirectTo,
            accountKind: 'equipo',
            displayName: matchedTeam.canonicalName,
          });
        }
      }

      return NextResponse.json({ error: 'Contraseña incorrecta para la cuenta del equipo editorial.' }, { status: 401 });
    }

    // 3. Check Master Unisimón Docente Directory in PostgreSQL (`public.researchers`)
    let matchedDocente: {
      id: string;
      docId: string | null;
      name: string;
      email: string | null;
      faculty: string;
    } | null = null;

    if (adminClient && (digitsOnly.length >= 4 || cleanLower.includes('@') || cleanLower.includes('.'))) {
      interface ResearcherLoginRow {
        id: string;
        doc_id: string | null;
        doc_id_alt: string | null;
        name: string;
        email: string | null;
        faculty: string | null;
        program: string | null;
      }
      let dbR: ResearcherLoginRow | null = null;
      if (digitsOnly.length >= 4) {
        const { data: r1 } = await adminClient
          .from('researchers')
          .select('id, doc_id, doc_id_alt, name, email, faculty, program')
          .or(`doc_id.eq.${digitsOnly},doc_id_alt.eq.${digitsOnly}`)
          .limit(1)
          .maybeSingle();
        dbR = (r1 as ResearcherLoginRow | null) ?? null;
      } else {
        const candidateMail = cleanLower.includes('@')
          ? cleanLower
          : `${cleanLower}@unisimon.edu.co`;
        const { data: r2 } = await adminClient
          .from('researchers')
          .select('id, doc_id, doc_id_alt, name, email, faculty, program')
          .ilike('email', candidateMail)
          .limit(1)
          .maybeSingle();
        dbR = (r2 as ResearcherLoginRow | null) ?? null;
      }

      if (dbR) {
        matchedDocente = {
          id: dbR.id,
          docId: dbR.doc_id || dbR.doc_id_alt || null,
          name: dbR.name,
          email: dbR.email,
          faculty: normalizeUnisimonFaculty(dbR.faculty, dbR.program || '', { fallback: 'Ciencias de la Salud' }),
        };
      }
    }

    if (matchedDocente) {
      const cleanDocId = matchedDocente.docId ? String(matchedDocente.docId).replace(/\D/g, '') : '';
      const loginEmail =
        (matchedDocente.email && matchedDocente.email.includes('@')
          ? matchedDocente.email.toLowerCase().trim()
          : null) || `cc.${cleanDocId}@docentes.unisimon.edu.co`;

      const candidatePasswords = Array.from(new Set([rawPassword, toAuthSafePassword(rawPassword)]));
      for (const pwd of candidatePasswords) {
        const { data: signOk } = await anonClient.auth.signInWithPassword({
          email: loginEmail,
          password: pwd,
        });
        if (signOk?.user) {
          return NextResponse.json({
            ok: true,
            resolvedEmail: loginEmail,
            authPassword: pwd,
            redirectTo: '/mi-panel',
            accountKind: 'docente',
            displayName: matchedDocente.name,
          });
        }
      }

      // First-time Docente Login: verify entered password matches their verified Cédula
      if (adminClient && cleanDocId && rawPassword.replace(/\D/g, '') === cleanDocId) {
        const safePwd = toAuthSafePassword(cleanDocId);
        const docenteRole = toDbSafeProfileRole('investigador');
        const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
          email: loginEmail,
          password: safePwd,
          email_confirm: true,
          user_metadata: {
            full_name: matchedDocente.name,
            role: docenteRole,
            app_role: docenteRole,
            doc_id: cleanDocId,
            canonical_faculty: matchedDocente.faculty,
          },
          app_metadata: {
            role: docenteRole,
            app_role: docenteRole,
          },
        });

        let userId = created?.user?.id || null;
        if (createErr && !userId) {
          const allUsers = await listAllAuthUsers(adminClient);
          const existing = allUsers.find(
            (u) => (u.email || '').toLowerCase() === loginEmail
          );
          if (existing && !existing.user_metadata?.custom_password_changed) {
            userId = existing.id;
            await adminClient.auth.admin.updateUserById(existing.id, {
              password: safePwd,
              email_confirm: true,
              user_metadata: {
                ...(existing.user_metadata || {}),
                full_name: matchedDocente.name,
                role: docenteRole,
                app_role: docenteRole,
                doc_id: cleanDocId,
                canonical_faculty: matchedDocente.faculty,
              },
              app_metadata: {
                ...(existing.app_metadata || {}),
                role: docenteRole,
                app_role: docenteRole,
              },
            });
          }
        }

        if (userId) {
          await safeUpsertLoginProfile(adminClient, {
            id: userId,
            email: loginEmail,
            full_name: matchedDocente.name,
            role: docenteRole,
            active: true,
          });

          const { data: retryOk } = await anonClient.auth.signInWithPassword({
            email: loginEmail,
            password: safePwd,
          });
          if (retryOk?.user) {
            return NextResponse.json({
              ok: true,
              resolvedEmail: loginEmail,
              authPassword: safePwd,
              redirectTo: resolveInitialRedirectForRole('investigador'),
              accountKind: 'docente',
              displayName: matchedDocente.name,
            });
          }
        }
      }

      return NextResponse.json(
        { error: 'Contraseña incorrecta. Si ingresas por primera vez, tu contraseña inicial es tu número de cédula sin puntos.' },
        { status: 401 }
      );
    }

    // 4. Direct fallback for any standard email / username / doc_id account in Supabase Auth
    let fallbackEmail: string | null = cleanLower.includes('@') ? cleanLower : `${cleanLower}@unisimon.edu.co`;
    if (digitsOnly.length >= 6 && adminClient && !cleanLower.includes('@')) {
      const allUsers = await listAllAuthUsers(adminClient);
      const byDoc = allUsers.find((u) => String(u.user_metadata?.doc_id || '') === digitsOnly);
      if (byDoc?.email) fallbackEmail = byDoc.email.toLowerCase();
    }
    if (fallbackEmail && fallbackEmail.includes('@')) {
      const { data: directOk, error: directErr } = await anonClient.auth.signInWithPassword({
        email: fallbackEmail,
        password: rawPassword,
      });
      if (!directErr && directOk?.user) {
        let profileRole: string | null = null;
        if (adminClient) {
          const { data: pRow } = await adminClient
            .from('user_profiles')
            .select('*')
            .eq('id', directOk.user.id)
            .maybeSingle();
          const rec = pRow as { role?: string | null; app_role?: string | null } | null;
          profileRole = rec?.role || rec?.app_role || null;
        }
        const resolvedFallbackRole = normalizeAppRole(
          profileRole ||
            (directOk.user.app_metadata?.app_role as string | undefined) ||
            (directOk.user.user_metadata?.app_role as string | undefined) ||
            (directOk.user.user_metadata?.role as string | undefined),
        );
        return NextResponse.json({
          ok: true,
          resolvedEmail: fallbackEmail,
          authPassword: rawPassword,
          redirectTo: resolveInitialRedirectForRole(resolvedFallbackRole),
          accountKind: 'general',
          displayName: directOk.user.user_metadata?.full_name || fallbackEmail,
        });
      }
    }

    return NextResponse.json(
      { error: 'No encontramos ese usuario o cédula en el directorio oficial Unisimón, o la contraseña no coincide.' },
      { status: 401 }
    );
  } catch (err: unknown) {
    console.error('[POST /api/public/unified-login] Error:', err);
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Error procesando el inicio de sesión.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
