import { NextRequest, NextResponse } from 'next/server';
import { resolveServerCaller, type ServerRole } from '@/lib/serverCallerAuth';
import { isOwnMentoringOnlyRole } from '@/lib/roleAccessMatrix';
import {
  resolveCanonicalTeamMember,
  type CanonicalTeamMember,
} from '@/lib/unisimonTeamMaster';
import { buildRelationalLookupMaps, getRelationalAdminClient } from '@/lib/docentesRelationalEngine';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';

function normText(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function doesSessionBelongToMentor(
  session: { mentor_name?: string | null; mentor_staff_id?: string | null },
  member: CanonicalTeamMember | null,
  fallbackFullName: string,
): boolean {
  if (member?.id && session.mentor_staff_id && session.mentor_staff_id === member.id) {
    return true;
  }
  const rawSessionMentor = String(session.mentor_name || '').trim();
  if (!rawSessionMentor) return false;

  if (member) {
    const resolvedSessionMember = resolveCanonicalTeamMember(rawSessionMentor);
    if (resolvedSessionMember && resolvedSessionMember.id === member.id) {
      return true;
    }
  }

  const normSession = normText(rawSessionMentor);
  const candidates = new Set<string>();
  if (member) {
    candidates.add(normText(member.canonicalName));
    candidates.add(normText(member.shortName));
    for (const alias of member.aliases) {
      candidates.add(normText(alias));
    }
  }
  if (fallbackFullName) {
    candidates.add(normText(fallbackFullName));
  }
  candidates.delete('');

  for (const cand of candidates) {
    if (normSession === cand || (cand.length >= 6 && normSession.includes(cand))) {
      return true;
    }
  }
  return false;
}

const MENTORING_WRITE_ROLES = new Set<ServerRole>([
  'admin',
  'editor_libros',
  'editor_revista',
  'admin_ojs',
  'asistente',
  'gestor_mentoria',
]);

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'Sesión requerida.' }, { status: 401 });
    }
    if (!MENTORING_WRITE_ROLES.has(caller.role)) {
      return NextResponse.json({ error: 'No tienes permisos para registrar mentorías.' }, { status: 403 });
    }

    const body = await req.json();
    const admin = getRelationalAdminClient();
    const maps = await buildRelationalLookupMaps(admin);

    const isOwnMentoringOnly = isOwnMentoringOnlyRole(caller.role);
    const callerName = String(
      caller.profile?.full_name || caller.user.user_metadata?.full_name || caller.email || '',
    ).trim();
    const callerMember =
      resolveCanonicalTeamMember(caller.email) || resolveCanonicalTeamMember(callerName);
    const lockedOwnMentorName = callerMember?.canonicalName || callerName || caller.email;
    const researcherName = String(body.researcher_name || '').trim();
    const mentorName = isOwnMentoringOnly
      ? lockedOwnMentorName
      : String(body.mentor_name || callerName || '').trim();
    if (!researcherName || !mentorName) {
      return NextResponse.json({ error: 'El nombre del investigador y del mentor son obligatorios.' }, { status: 400 });
    }

    const resMatch = maps.findResearcher({ name: researcherName, email: body.researcher_email });
    const staffMatch = maps.resolveStaffId(mentorName);
    const faculty = body.researcher_faculty
      ? normalizeUnisimonFaculty(String(body.researcher_faculty), '', { fallback: String(body.researcher_faculty) })
      : resMatch?.faculty || null;
    const facId = faculty ? maps.facultyNameToId.get(faculty) || null : null;

    const { data: inserted, error } = await admin
      .from('mentoring_sessions')
      .insert({
        session_date: body.session_date || new Date().toISOString().slice(0, 10),
        action: body.action || 'Mentoría completada',
        contact_method: body.contact_method || null,
        mentor_name: mentorName,
        mentor_staff_id: staffMatch?.id || null,
        researcher_id: resMatch?.id || null,
        faculty_id: facId,
        researcher_name: researcherName,
        researcher_email: body.researcher_email || resMatch?.email || null,
        researcher_faculty: faculty,
        researcher_category: body.researcher_category || null,
        researcher_link: body.researcher_link || null,
        group_name: body.group_name || null,
        group_code: body.group_code || null,
        platform_status: body.platform_status || 'Pendiente',
        observations: body.observations || null,
        created_by: caller.user.id,
      })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: `Error al guardar mentoría: ${error.message}` }, { status: 500 });
    }

    return NextResponse.json({ ok: true, session: inserted });
  } catch (err: unknown) {
    console.error('[POST /api/mentorias] Error:', err);
    const msg = err instanceof Error ? err.message : 'Error registrando mentoría';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'Sesión requerida.' }, { status: 401 });
    }
    if (!MENTORING_WRITE_ROLES.has(caller.role)) {
      return NextResponse.json({ error: 'No tienes permisos para actualizar el estado de esta mentoría.' }, { status: 403 });
    }

    const body = await req.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID de sesión requerido.' }, { status: 400 });
    }

    const admin = getRelationalAdminClient();
    const { data: existing, error: fetchErr } = await admin
      .from('mentoring_sessions')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'No se encontró la mentoría solicitada.' }, { status: 404 });
    }

    const isOwnMentoringOnly = isOwnMentoringOnlyRole(caller.role);
    const callerName = String(
      caller.profile?.full_name || caller.user.user_metadata?.full_name || caller.email || '',
    ).trim();
    const callerMember =
      resolveCanonicalTeamMember(caller.email) || resolveCanonicalTeamMember(callerName);
    const lockedOwnMentorName = callerMember?.canonicalName || callerName || caller.email;

    if (
      isOwnMentoringOnly &&
      !doesSessionBelongToMentor(existing, callerMember, callerName)
    ) {
      return NextResponse.json(
        { error: 'Solo puedes gestionar las mentorías registradas a tu cargo.' },
        { status: 403 },
      );
    }

    const nextAction = body.action !== undefined ? String(body.action) : existing.action;
    const nextDate = body.session_date !== undefined ? String(body.session_date) : existing.session_date;
    const nextMethod = body.contact_method !== undefined ? (body.contact_method || null) : existing.contact_method;
    const nextMentor = isOwnMentoringOnly
      ? lockedOwnMentorName
      : body.mentor_name !== undefined
        ? String(body.mentor_name)
        : existing.mentor_name;
    const nextPlatform = body.platform_status !== undefined ? (body.platform_status || null) : existing.platform_status;
    const nextLink = body.researcher_link !== undefined ? (body.researcher_link || null) : existing.researcher_link;
    const nextGroupCode = body.group_code !== undefined ? (body.group_code || null) : existing.group_code;
    const nextGroupName = body.group_name !== undefined ? (body.group_name || null) : existing.group_name;
    const nextObservations = body.observations !== undefined ? (body.observations || null) : existing.observations;

    const { data: updated, error: updErr } = await admin
      .from('mentoring_sessions')
      .update({
        action: nextAction,
        session_date: nextDate,
        contact_method: nextMethod,
        mentor_name: nextMentor,
        platform_status: nextPlatform,
        researcher_link: nextLink,
        group_code: nextGroupCode,
        group_name: nextGroupName,
        observations: nextObservations,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (updErr) {
      return NextResponse.json({ error: `No se pudo actualizar la mentoría: ${updErr.message}` }, { status: 500 });
    }

    // Notify the researcher if their scheduled mentoring was just completed!
    if (
      existing.action !== 'Mentoría completada' &&
      nextAction === 'Mentoría completada' &&
      updated.researcher_email
    ) {
      try {
        const { emitInstitutionalNotification } = await import('@/lib/notificationsEngine');
        await emitInstitutionalNotification({
          recipientEmail: updated.researcher_email,
          category: 'mentorias',
          severity: 'success',
          title: `✅ Mentoría Completada — ${nextMentor}`,
          message: `Tu sesión de mentoría científica del ${nextDate} con ${nextMentor} ha quedado registrada como completada.`,
          actionUrl: '/mi-panel',
          entityCode: `MEN-${String(id).slice(0, 8).toUpperCase()}`,
          actorName: String(caller.profile?.full_name || caller.user.user_metadata?.full_name || nextMentor),
          actorEmail: caller.email,
        });
      } catch {
        // Non-blocking notification
      }
    }

    return NextResponse.json({ ok: true, session: updated });
  } catch (err: unknown) {
    console.error('[PATCH /api/mentorias] Error:', err);
    const msg = err instanceof Error ? err.message : 'Error actualizando mentoría';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
