import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { resolveAssignedProfessional } from '@/lib/articlesTypesAndConstants';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import { loadArticlesStore } from '@/lib/articlesCloudStore';
import {
  buildRelationalLookupMaps,
  cleanDigits,
  getRelationalAdminClient,
  normKey,
} from '@/lib/docentesRelationalEngine';

export async function GET(req: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const admin = getRelationalAdminClient();
    const url = new URL(req.url);
    const appRole = user.user_metadata?.app_role;
    const isSupervisor = appRole === 'admin' || appRole === 'director' || user.email === 'jorge.navarro@unisimon.edu.co';

    const requestedDocId = isSupervisor && url.searchParams.get('docId')
      ? String(url.searchParams.get('docId')).trim()
      : String(user.user_metadata?.doc_id || '').trim();
    const reqDigits = cleanDigits(requestedDocId);
    const cleanEmail = user.email && !user.email.endsWith('@docentes.unisimon.edu.co') ? user.email.toLowerCase() : '';

    let matchedDocente: any = null;
    if (reqDigits) {
      const { data } = await admin
        .from('researchers')
        .select('*')
        .or(`doc_id.eq.${reqDigits},doc_id_alt.eq.${reqDigits}`)
        .limit(1)
        .maybeSingle();
      matchedDocente = data;
    }
    if (!matchedDocente && cleanEmail) {
      const { data } = await admin
        .from('researchers')
        .select('*')
        .ilike('email', cleanEmail)
        .limit(1)
        .maybeSingle();
      matchedDocente = data;
    }

    const docId = matchedDocente?.doc_id || requestedDocId || '';
    const fullName = matchedDocente?.name || user.user_metadata?.full_name || '';
    const faculty = normalizeUnisimonFaculty(
      matchedDocente?.faculty || user.user_metadata?.canonical_faculty || 'Ciencias de la Salud',
      matchedDocente?.program || ''
    );
    const campus: 'Barranquilla' | 'Cúcuta' = matchedDocente?.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
    const assigned = resolveAssignedProfessional(faculty, campus);

    const [articlesStore, mentoringRes, certsRes] = await Promise.all([
      loadArticlesStore(),
      admin
        .from('mentoring_sessions')
        .select('id, session_date, action, contact_method, mentor_name, researcher_id, researcher_name, researcher_email, group_name, observations, created_at')
        .order('session_date', { ascending: false }),
      admin
        .from('certificates')
        .select('id, consecutive_number, certificate_type, recipient_name, recipient_cedula, title_reference, status, issue_date, file_url, created_at')
        .order('created_at', { ascending: false }),
    ]);

    const myArticles = (articlesStore.articles || []).filter(
      (a: any) =>
        (docId && String(a.docId || '').replace(/\D/g, '') === docId.replace(/\D/g, '')) ||
        (cleanEmail && String(a.authorEmail || '').toLowerCase() === cleanEmail) ||
        (fullName && normKey(a.authorName) === normKey(fullName))
    );

    const myMentoring = (mentoringRes.data || []).filter(
      (m: any) =>
        (matchedDocente?.id && m.researcher_id === matchedDocente.id) ||
        (fullName && normKey(m.researcher_name) === normKey(fullName)) ||
        (cleanEmail && normKey(m.researcher_email) === normKey(cleanEmail))
    );

    const myCertificates = (certsRes.data || []).filter(
      (c: any) =>
        (docId && String(c.recipient_cedula || '').replace(/\D/g, '') === docId.replace(/\D/g, '')) ||
        (fullName && normKey(c.recipient_name).includes(normKey(fullName)))
    );

    return NextResponse.json({
      docente: {
        docId,
        name: fullName,
        email: matchedDocente?.email || cleanEmail || '',
        campus,
        faculty,
        program: matchedDocente?.program || '',
        groupName: matchedDocente?.group_name || '',
        groupCode: matchedDocente?.group_code || '',
        mincienciasCategory: matchedDocente?.category_2024 || '',
        orcid: matchedDocente?.orcid || '',
        scopusAuthorId: matchedDocente?.scopus_author_id || '',
        assignedProfessionalName: assigned.professionalName,
        assignedProfessionalEmail: assigned.professionalEmail,
      },
      articles: myArticles,
      mentoring: myMentoring,
      certificates: myCertificates,
    });
  } catch (err: any) {
    console.error('[GET /api/docente-services] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error consultando perfil docente' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Debes iniciar sesión.' }, { status: 401 });

    const body = await req.json();
    const admin = getRelationalAdminClient();

    if (body.action === 'request_mentoring') {
      const researcherName = String(body.researcherName || user.user_metadata?.full_name || '').trim();
      const researcherEmail = String(body.researcherEmail || user.email || '').trim();
      const faculty = normalizeUnisimonFaculty(
        String(body.faculty || user.user_metadata?.canonical_faculty || 'Ciencias de la Salud')
      );
      const campus: 'Barranquilla' | 'Cúcuta' = body.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
      const preferredDate = String(body.preferredDate || new Date().toISOString().slice(0, 10));
      const contactMethod = String(body.contactMethod || 'Teams');
      const topic = String(body.topic || 'Estrategia de publicación científica').trim();
      const notes = String(body.notes || '').trim();

      if (!researcherName) {
        return NextResponse.json({ error: 'El nombre del investigador es obligatorio.' }, { status: 400 });
      }

      const assigned = resolveAssignedProfessional(faculty, campus);
      const maps = await buildRelationalLookupMaps(admin);
      const resMatch = maps.findResearcher({
        cedula: user.user_metadata?.doc_id,
        email: researcherEmail,
        name: researcherName,
      });
      const staff = maps.resolveStaffId(assigned.professionalEmail || assigned.professionalName);
      const facId = maps.facultyNameToId.get(faculty) || null;
      const observationsText = `[Solicitud Docente — Tema: ${topic}]${notes ? ` ${notes}` : ''}`;

      const { data: inserted, error } = await admin
        .from('mentoring_sessions')
        .insert({
          session_date: preferredDate,
          action: 'Mentoría agendada',
          contact_method: contactMethod,
          mentor_name: assigned.professionalName,
          mentor_staff_id: staff?.id || null,
          researcher_id: resMatch?.id || null,
          faculty_id: facId,
          researcher_name: researcherName,
          researcher_email: researcherEmail.endsWith('@docentes.unisimon.edu.co') ? null : researcherEmail,
          researcher_faculty: faculty,
          researcher_category: body.mincienciasCategory || null,
          researcher_role: 'Profesor',
          researcher_program: body.program || null,
          group_name: body.groupName || null,
          group_code: body.groupCode || null,
          researcher_link: body.groupName ? 'Grupo asignado' : 'Sin grupo',
          platform_status: 'Pendiente',
          observations: observationsText,
        })
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ error: `No se pudo registrar la mentoría: ${error.message}` }, { status: 500 });
      }

      return NextResponse.json({
        ok: true,
        session: inserted,
        assignedMentor: assigned.professionalName,
        assignedEmail: assigned.professionalEmail,
      });
    }

    return NextResponse.json({ error: 'Acción no reconocida' }, { status: 400 });
  } catch (err: any) {
    console.error('[POST /api/docente-services] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error procesando solicitud' }, { status: 500 });
  }
}
