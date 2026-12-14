import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import { listAllAuthUsers, toDbSafeProfileRole } from '@/lib/serverCallerAuth';
import {
  PUBLICACIONES_TEAM_MASTER,
  OFFICIAL_FACULTY_ACCOUNTS,
  resolveCanonicalTeamMember,
  resolveFacultyAccount,
} from '@/lib/unisimonTeamMaster';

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

async function loadTeamCredentialOverrides(adminClient: any): Promise<Record<string, { cedula?: string; accessCode?: string }>> {
  if (!adminClient) return {};
  try {
    const { data: rows, error } = await adminClient.from('team_credential_overrides').select('*');
    if (error || !rows) return {};
    const out: Record<string, { cedula?: string; accessCode?: string }> = {};
    for (const r of rows) {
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
        const allUsers = await listAllAuthUsers(adminClient);
        const existing = allUsers.find(
          (u: any) => (u.email || '').toLowerCase() === matchedFaculty!.email.toLowerCase()
        );
        if (!existing) {
          const { data: created } = await adminClient.auth.admin.createUser({
            email: matchedFaculty.email,
            password: safePwd,
            email_confirm: true,
            user_metadata: {
              full_name: `Decanatura / Dirección — ${matchedFaculty.facultyName}`,
              role: 'director',
              app_role: 'decano_facultad',
              canonical_faculty: matchedFaculty.facultyName,
              doc_id: expectedCode,
              username: matchedFaculty.username,
            },
          });
          if (created?.user) {
            await adminClient.from('user_profiles').upsert(
              {
                id: created.user.id,
                email: matchedFaculty.email,
                full_name: `Decanatura / Dirección — ${matchedFaculty.facultyName}`,
                role: 'director',
                active: true,
              },
              { onConflict: 'id' }
            );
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
            redirectTo: '/mi-panel',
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
      const candidatePasswords = Array.from(new Set([rawPassword, toAuthSafePassword(rawPassword)]));

      for (const pwd of candidatePasswords) {
        const { data: signOk } = await anonClient.auth.signInWithPassword({
          email: matchedTeam.email,
          password: pwd,
        });
        if (signOk?.user) {
          if (
            adminClient &&
            signOk.user.user_metadata?.app_role !== matchedTeam.appRole
          ) {
            await adminClient.auth.admin
              .updateUserById(signOk.user.id, {
                user_metadata: {
                  ...(signOk.user.user_metadata || {}),
                  app_role: matchedTeam.appRole,
                },
              })
              .catch(() => null);
          }
          const redirectTo =
            matchedTeam.appRole === 'admin'
              ? '/team'
              : matchedTeam.appRole === 'vicerrector'
                ? '/'
                : matchedTeam.appRole === 'director'
                  ? matchedTeam.email.toLowerCase() === 'nataly.galan@unisimon.edu.co'
                    ? '/'
                    : '/mi-panel'
                  : matchedTeam.appRole === 'coord_proyectos'
                  ? '/articulos'
                  : matchedTeam.appRole === 'apoyo_metrik'
                    ? '/scopus'
                    : matchedTeam.appRole === 'apoyo_biblioteca'
                      ? '/auditoria-retorno?tab=afid'
                      : '/mi-panel';
          return NextResponse.json({
            ok: true,
            resolvedEmail: matchedTeam.email,
            authPassword: pwd,
            redirectTo,
            accountKind: 'equipo',
            displayName: matchedTeam.canonicalName,
          });
        }
      }

      // Allow first-time login with verified Cédula if user has not manually set a custom password yet
      if (adminClient && effCedula && rawPassword === effCedula) {
        const safePwd = toAuthSafePassword(effCedula);
        const dbSafeRole = toDbSafeProfileRole(matchedTeam.appRole);
        const allUsers = await listAllAuthUsers(adminClient);
        const existing = allUsers.find(
          (u: any) => (u.email || '').toLowerCase() === matchedTeam!.email.toLowerCase()
        );
        if (!existing) {
          const { data: created } = await adminClient.auth.admin.createUser({
            email: matchedTeam.email,
            password: safePwd,
            email_confirm: true,
            user_metadata: {
              full_name: matchedTeam.canonicalName,
              role: dbSafeRole,
              app_role: matchedTeam.appRole,
              doc_id: effCedula,
              username: matchedTeam.username,
            },
          });
          if (created?.user) {
            await adminClient.from('user_profiles').upsert(
              {
                id: created.user.id,
                email: matchedTeam.email,
                full_name: matchedTeam.canonicalName,
                role: dbSafeRole,
                active: true,
              },
              { onConflict: 'id' }
            );
          }
        } else if (!existing.user_metadata?.custom_password_changed) {
          await adminClient.auth.admin.updateUserById(existing.id, {
            password: safePwd,
            email_confirm: true,
            user_metadata: {
              ...(existing.user_metadata || {}),
              role: dbSafeRole,
              app_role: matchedTeam.appRole,
              doc_id: effCedula,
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
            redirectTo:
              matchedTeam.appRole === 'admin'
                ? '/team'
                : matchedTeam.appRole === 'vicerrector'
                  ? '/'
                  : matchedTeam.appRole === 'director'
                    ? matchedTeam.email.toLowerCase() === 'nataly.galan@unisimon.edu.co'
                      ? '/'
                      : '/mi-panel'
                    : matchedTeam.appRole === 'coord_proyectos'
                    ? '/articulos'
                    : matchedTeam.appRole === 'apoyo_metrik'
                      ? '/scopus'
                      : matchedTeam.appRole === 'apoyo_biblioteca'
                        ? '/auditoria-retorno?tab=afid'
                        : '/mi-panel',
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
      let dbR: any = null;
      if (digitsOnly.length >= 4) {
        const { data: r1 } = await adminClient
          .from('researchers')
          .select('id, doc_id, doc_id_alt, name, email, faculty, program')
          .or(`doc_id.eq.${digitsOnly},doc_id_alt.eq.${digitsOnly}`)
          .limit(1)
          .maybeSingle();
        dbR = r1;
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
        dbR = r2;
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
        const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
          email: loginEmail,
          password: safePwd,
          email_confirm: true,
          user_metadata: {
            full_name: matchedDocente.name,
            role: 'asistente',
            app_role: 'investigador',
            doc_id: cleanDocId,
            canonical_faculty: matchedDocente.faculty,
          },
        });

        let userId = created?.user?.id || null;
        if (createErr && !userId) {
          const allUsers = await listAllAuthUsers(adminClient);
          const existing = allUsers.find(
            (u: any) => (u.email || '').toLowerCase() === loginEmail
          );
          if (existing && !existing.user_metadata?.custom_password_changed) {
            userId = existing.id;
            await adminClient.auth.admin.updateUserById(existing.id, {
              password: safePwd,
              email_confirm: true,
              user_metadata: {
                ...(existing.user_metadata || {}),
                full_name: matchedDocente.name,
                role: 'asistente',
                app_role: 'investigador',
                doc_id: cleanDocId,
                canonical_faculty: matchedDocente.faculty,
              },
            });
          }
        }

        if (userId) {
          await adminClient.from('user_profiles').upsert(
            {
              id: userId,
              email: loginEmail,
              full_name: matchedDocente.name,
              role: 'asistente',
              active: true,
            },
            { onConflict: 'id' }
          );

          const { data: retryOk } = await anonClient.auth.signInWithPassword({
            email: loginEmail,
            password: safePwd,
          });
          if (retryOk?.user) {
            return NextResponse.json({
              ok: true,
              resolvedEmail: loginEmail,
              authPassword: safePwd,
              redirectTo: '/mi-panel',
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
      const byDoc = allUsers.find((u: any) => String(u.user_metadata?.doc_id || '') === digitsOnly);
      if (byDoc?.email) fallbackEmail = byDoc.email.toLowerCase();
    }
    if (fallbackEmail && fallbackEmail.includes('@')) {
      const { data: directOk, error: directErr } = await anonClient.auth.signInWithPassword({
        email: fallbackEmail,
        password: rawPassword,
      });
      if (!directErr && directOk?.user) {
        return NextResponse.json({
          ok: true,
          resolvedEmail: fallbackEmail,
          authPassword: rawPassword,
          redirectTo: '/mi-panel',
          accountKind: 'general',
          displayName: directOk.user.user_metadata?.full_name || fallbackEmail,
        });
      }
    }

    return NextResponse.json(
      { error: 'No encontramos ese usuario o cédula en el directorio oficial Unisimón, o la contraseña no coincide.' },
      { status: 401 }
    );
  } catch (err: any) {
    console.error('[POST /api/public/unified-login] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Error procesando el inicio de sesión.' },
      { status: 500 }
    );
  }
}
