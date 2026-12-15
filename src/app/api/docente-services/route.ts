import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { resolveAssignedProfessional } from '@/lib/articlesTypesAndConstants';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import { resolveCanonicalTeamMember, resolveFacultyAccount } from '@/lib/unisimonTeamMaster';
import {
  canViewProfessorFinancialInvestment,
  sanitizeScientificArticleFinancials,
} from '@/lib/roleAccessMatrix';
import { loadArticlesStore } from '@/lib/articlesCloudStore';
import {
  buildRelationalLookupMaps,
  cleanDigits,
  getRelationalAdminClient,
  normKey,
} from '@/lib/docentesRelationalEngine';
import { loadResearcherPreviousManuscripts } from '@/lib/researcherPreviousManuscripts';

interface ResearcherDbRow {
  id: string;
  doc_id?: string | null;
  doc_id_alt?: string | null;
  name?: string | null;
  legal_name?: string | null;
  email?: string | null;
  faculty?: string | null;
  program?: string | null;
  campus?: string | null;
  group_name?: string | null;
  group_code?: string | null;
  category_2024?: string | null;
  orcid?: string | null;
  scopus_author_id?: string | null;
}

interface MentoringSessionDbRow {
  id: string;
  session_date?: string | null;
  action?: string | null;
  contact_method?: string | null;
  mentor_name?: string | null;
  researcher_id?: string | null;
  researcher_name?: string | null;
  researcher_email?: string | null;
  group_name?: string | null;
  observations?: string | null;
  created_at?: string | null;
}

interface CertificateObservationHistorySanitized {
  at: string;
  by: string;
  kind: string;
  note: string;
  previousReviewNote: string | null;
}

interface CertificateWorkflowHistorySanitized {
  at: string;
  stage: string;
  actorName: string;
  action: string;
  detail: string | null;
}

interface CertificateGeneratedDataRaw {
  workflow_status?: unknown;
  review_notes?: unknown;
  observation_notes?: unknown;
  verification_code?: unknown;
  resolution_note?: unknown;
  projected_at?: unknown;
  observed_at?: unknown;
  resubmitted_at?: unknown;
  signed_at?: unknown;
  observation_history?: unknown;
  workflow_history?: unknown;
}

function sanitizePublicActorName(raw: unknown, fallback = 'Equipo Editorial'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (trimmed.includes('@')) {
    const canonical = resolveCanonicalTeamMember(trimmed);
    if (canonical?.shortName) return canonical.shortName;
    return fallback;
  }
  return trimmed.replace(/\s*\([^()]*@[^()]*\)/g, '').trim() || fallback;
}

function sanitizeObservationHistory(
  raw: unknown,
): CertificateObservationHistorySanitized[] {
  if (!Array.isArray(raw)) return [];
  const out: CertificateObservationHistorySanitized[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const at = typeof rec.at === 'string' ? rec.at.trim() : '';
    const note = typeof rec.note === 'string' ? rec.note.trim() : '';
    if (!at && !note) continue;
    out.push({
      at,
      by: sanitizePublicActorName(rec.by, 'Revisión Institucional'),
      kind: typeof rec.kind === 'string' && rec.kind.trim() ? rec.kind.trim() : 'OBSERVADO',
      note,
      previousReviewNote:
        typeof rec.previousReviewNote === 'string' && rec.previousReviewNote.trim()
          ? rec.previousReviewNote.trim()
          : null,
    });
  }
  return out;
}

function sanitizeWorkflowHistory(raw: unknown): CertificateWorkflowHistorySanitized[] {
  if (!Array.isArray(raw)) return [];
  const out: CertificateWorkflowHistorySanitized[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const at = typeof rec.at === 'string' ? rec.at.trim() : '';
    const action = typeof rec.action === 'string' ? rec.action.trim() : '';
    const detail =
      typeof rec.detail === 'string' && rec.detail.trim() ? rec.detail.trim() : null;
    if (!at && !action && !detail) continue;
    out.push({
      at,
      stage:
        typeof rec.stage === 'string' && rec.stage.trim() ? rec.stage.trim() : 'TRAMITE',
      actorName: sanitizePublicActorName(rec.actorName ?? rec.by, 'Equipo Editorial'),
      action,
      detail,
    });
  }
  return out;
}

interface CertificateDbRow {
  id: string;
  consecutive_number?: string | number | null;
  certificate_type?: string | null;
  recipient_name?: string | null;
  recipient_cedula?: string | null;
  title_reference?: string | null;
  status?: string | null;
  issue_date?: string | null;
  file_url?: string | null;
  created_at?: string | null;
  generated_data?: CertificateGeneratedDataRaw | null;
}

interface BookSubmissionDbRow extends Record<string, unknown> {
  id: string;
  researcher_doc_id?: string | null;
  researcher_name?: string | null;
}

export async function GET(req: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const admin = getRelationalAdminClient();
    const url = new URL(req.url);
    const teamCanonical = user.email ? resolveCanonicalTeamMember(user.email) : null;
    const facCanonical = user.email ? resolveFacultyAccount(user.email) : null;
    const appRole =
      user.email?.toLowerCase() === 'jorge.navarro@unisimon.edu.co'
        ? 'admin'
        : teamCanonical?.appRole ||
          (facCanonical ? 'decano_facultad' : null) ||
          user.user_metadata?.app_role ||
          'investigador';
    const isInternalStaff =
      appRole !== 'investigador' ||
      user.email === 'jorge.navarro@unisimon.edu.co' ||
      user.email === 'luis.ortizo@unisimon.edu.co';
    const canSeeMoney = canViewProfessorFinancialInvestment(appRole, user.email);

    const paramDocId = isInternalStaff && url.searchParams.get('docId')
      ? String(url.searchParams.get('docId')).trim()
      : '';
    const paramEmail = isInternalStaff && url.searchParams.get('email')
      ? String(url.searchParams.get('email')).trim().toLowerCase()
      : '';
    const isDelegatingLookup = Boolean(paramDocId || paramEmail);

    const requestedDocId = isDelegatingLookup
      ? paramDocId
      : String(user.user_metadata?.doc_id || '').trim();
    const reqDigits = cleanDigits(requestedDocId);
    const cleanEmail = isDelegatingLookup
      ? paramEmail
      : user.email && !user.email.endsWith('@docentes.unisimon.edu.co')
        ? user.email.toLowerCase()
        : '';

    let matchedDocente: ResearcherDbRow | null = null;
    if (reqDigits) {
      const { data } = await admin
        .from('researchers')
        .select('*')
        .or(`doc_id.eq.${reqDigits},doc_id_alt.eq.${reqDigits}`)
        .limit(1)
        .maybeSingle();
      matchedDocente = (data as ResearcherDbRow | null) ?? null;
    }
    if (!matchedDocente && cleanEmail) {
      const { data } = await admin
        .from('researchers')
        .select('*')
        .ilike('email', cleanEmail)
        .limit(1)
        .maybeSingle();
      matchedDocente = (data as ResearcherDbRow | null) ?? null;
    }

    const docId = matchedDocente?.doc_id || requestedDocId || '';
    const fullName =
      matchedDocente?.name ||
      (isDelegatingLookup ? cleanEmail : user.user_metadata?.full_name || '');
    const faculty = normalizeUnisimonFaculty(
      matchedDocente?.faculty || user.user_metadata?.canonical_faculty || 'Ciencias de la Salud',
      matchedDocente?.program || ''
    );
    const campus: 'Barranquilla' | 'Cúcuta' = matchedDocente?.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
    const assigned = resolveAssignedProfessional(faculty, campus);

    const [articlesStore, mentoringRes, certsRes, bookSubsRes] = await Promise.all([
      loadArticlesStore(),
      admin
        .from('mentoring_sessions')
        .select('id, session_date, action, contact_method, mentor_name, researcher_id, researcher_name, researcher_email, group_name, observations, created_at')
        .order('session_date', { ascending: false }),
      admin
        .from('certificates')
        .select('id, consecutive_number, certificate_type, recipient_name, recipient_cedula, title_reference, status, issue_date, file_url, created_at, generated_data')
        .order('created_at', { ascending: false }),
      admin
        .from('book_submissions')
        .select('*')
        .order('created_at', { ascending: false }),
    ]);

    const docDigitsSet = new Set(
      [cleanDigits(docId), cleanDigits(matchedDocente?.doc_id), cleanDigits(matchedDocente?.doc_id_alt)].filter(
        Boolean
      ) as string[]
    );
    const docenteEmailsSet = new Set(
      [cleanEmail, matchedDocente?.email ? String(matchedDocente.email).trim().toLowerCase() : ''].filter(Boolean)
    );
    const docenteNamesSet = new Set(
      [normKey(fullName), normKey(matchedDocente?.name), normKey(matchedDocente?.legal_name)].filter(
        (k) => k.length >= 4
      )
    );

    const myArticles = (articlesStore.articles || []).filter((a) => {
      if (matchedDocente?.id && a.researcherId === matchedDocente.id) return true;
      const aDigits = cleanDigits(a.docId);
      if (aDigits && docDigitsSet.has(aDigits)) return true;
      const aMail = String(a.authorEmail || '').trim().toLowerCase();
      if (aMail && docenteEmailsSet.has(aMail)) return true;
      const aName = normKey(a.authorName);
      if (aName && docenteNamesSet.has(aName)) return true;
      return false;
    });

    const previousManuscripts = await loadResearcherPreviousManuscripts(admin, {
      researcherId: matchedDocente?.id,
      docIds: [docId, matchedDocente?.doc_id, matchedDocente?.doc_id_alt],
      emails: [cleanEmail, matchedDocente?.email],
      names: [fullName, matchedDocente?.name, matchedDocente?.legal_name],
      existingOperativeArticles: myArticles,
    });

    const mentoringRows = (mentoringRes.data || []) as MentoringSessionDbRow[];
    const myMentoring = mentoringRows.filter(
      (m) =>
        (matchedDocente?.id && m.researcher_id === matchedDocente.id) ||
        (fullName && normKey(m.researcher_name) === normKey(fullName)) ||
        (cleanEmail && normKey(m.researcher_email) === normKey(cleanEmail))
    );

    const certRows = (certsRes.data || []) as CertificateDbRow[];
    const myCertificates = certRows
      .filter(
        (c) =>
          (docId && String(c.recipient_cedula || '').replace(/\D/g, '') === docId.replace(/\D/g, '')) ||
          (fullName && normKey(c.recipient_name).includes(normKey(fullName)))
      )
      .map((c) => {
        const gd =
          c.generated_data && typeof c.generated_data === 'object'
            ? c.generated_data
            : null;
        return {
          ...c,
          generated_data: {
            workflow_status:
              typeof gd?.workflow_status === 'string' ? gd.workflow_status : null,
            review_notes:
              typeof gd?.review_notes === 'string'
                ? gd.review_notes
                : typeof gd?.observation_notes === 'string'
                  ? gd.observation_notes
                  : null,
            verification_code:
              typeof gd?.verification_code === 'string' ? gd.verification_code : null,
            resolution_note:
              typeof gd?.resolution_note === 'string' ? gd.resolution_note : null,
            projected_at: typeof gd?.projected_at === 'string' ? gd.projected_at : null,
            observed_at: typeof gd?.observed_at === 'string' ? gd.observed_at : null,
            resubmitted_at:
              typeof gd?.resubmitted_at === 'string' ? gd.resubmitted_at : null,
            signed_at: typeof gd?.signed_at === 'string' ? gd.signed_at : null,
            observation_history: sanitizeObservationHistory(gd?.observation_history),
            workflow_history: sanitizeWorkflowHistory(gd?.workflow_history),
          },
        };
      });

    const bookSubRows = (bookSubsRes.data || []) as BookSubmissionDbRow[];
    const myBookSubmissions = bookSubRows.filter(
      (b) =>
        (docId && String(b.researcher_doc_id || '').replace(/\D/g, '') === docId.replace(/\D/g, '')) ||
        (fullName && normKey(b.researcher_name) === normKey(fullName))
    );

    return NextResponse.json({
      docente: {
        docId,
        isMatchedResearcher: Boolean(matchedDocente),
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
      articles: canSeeMoney
        ? myArticles
        : myArticles.map((a) => sanitizeScientificArticleFinancials(a)),
      previousManuscripts: canSeeMoney
        ? previousManuscripts
        : previousManuscripts.map((pm) => ({
            ...pm,
            serviceSummary: {
              ...pm.serviceSummary,
              translationFeeUsd: null,
            },
          })),
      mentoring: myMentoring,
      certificates: myCertificates,
      bookSubmissions: myBookSubmissions,
    });
  } catch (err: unknown) {
    console.error('[GET /api/docente-services] Error:', err);
    const msg = err instanceof Error ? err.message : 'Error consultando perfil docente';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

interface DocenteServicesPostBody {
  action?: string;
  researcherName?: string;
  researcherEmail?: string;
  faculty?: string;
  campus?: string;
  preferredDate?: string;
  contactMethod?: string;
  topic?: string;
  notes?: string;
  mincienciasCategory?: string | null;
  program?: string | null;
  groupName?: string | null;
  groupCode?: string | null;
  proposedTitle?: string;
  docId?: string;
  researchGroup?: string | null;
  projectName?: string | null;
  submissionType?: string;
  synopsis?: string | null;
  coauthors?: string | null;
  estimatedPages?: string | number | null;
  manuscriptUrl?: string | null;
  endorsementLetterUrl?: string | null;
  compilatioPct?: string | number | null;
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Debes iniciar sesión.' }, { status: 401 });

    const rawBody: unknown = await req.json();
    const body: DocenteServicesPostBody =
      rawBody && typeof rawBody === 'object' ? (rawBody as DocenteServicesPostBody) : {};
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
        cedula: body.docId || user.user_metadata?.doc_id,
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

      const { emitInstitutionalNotification } = await import('@/lib/notificationsEngine');
      await emitInstitutionalNotification({
        recipientEmail: assigned.professionalEmail,
        recipientRole: 'admin',
        category: 'mentorias',
        severity: 'info',
        title: `🤝 Nueva Solicitud de Mentoría — ${researcherName}`,
        message: `${researcherName} (${faculty}) agendó mentoría sobre "${topic}" para el ${preferredDate}.`,
        actionUrl: `/mentorias?tab=registro&sessionId=${encodeURIComponent(inserted.id)}`,
        entityCode: `MEN-${String(inserted.id).slice(0, 8).toUpperCase()}`,
        actorName: researcherName,
        actorEmail: researcherEmail,
      });

      return NextResponse.json({
        ok: true,
        session: inserted,
        assignedMentor: assigned.professionalName,
        assignedEmail: assigned.professionalEmail,
      });
    }

    if (body.action === 'submit_book_proposal') {
      const proposedTitle = String(body.proposedTitle || '').trim();
      if (!proposedTitle) {
        return NextResponse.json({ error: 'El título propuesto de la obra es obligatorio.' }, { status: 400 });
      }
      const researcherName = String(body.researcherName || user.user_metadata?.full_name || '').trim();
      const docId = cleanDigits(String(body.docId || user.user_metadata?.doc_id || ''));
      const faculty = normalizeUnisimonFaculty(
        String(body.faculty || user.user_metadata?.canonical_faculty || 'Ciencias Jurídicas y Sociales')
      );
      const code = `LIB-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;

      const { data: insertedSub, error } = await admin
        .from('book_submissions')
        .insert({
          submission_code: code,
          researcher_doc_id: docId || null,
          researcher_name: researcherName || 'Investigador Unisimón',
          researcher_email: body.researcherEmail || user.email || null,
          faculty_name: faculty,
          research_group: body.researchGroup || null,
          project_name: body.projectName || null,
          submission_type: body.submissionType || 'libro_investigacion',
          proposed_title: proposedTitle,
          synopsis: body.synopsis || null,
          coauthors: body.coauthors || null,
          estimated_pages: body.estimatedPages ? Number(body.estimatedPages) : null,
          manuscript_url: body.manuscriptUrl || null,
          endorsement_letter_url: body.endorsementLetterUrl || null,
          compilatio_pct: body.compilatioPct ? Number(body.compilatioPct) : null,
          status: 'radicado',
          assigned_editor_email: 'yessica.munoz@unisimon.edu.co',
        })
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ error: `No se pudo radicar la obra: ${error.message}` }, { status: 500 });
      }

      const { emitInstitutionalNotification } = await import('@/lib/notificationsEngine');
      await emitInstitutionalNotification({
        recipientEmail: 'yessica.munoz@unisimon.edu.co',
        recipientRole: 'admin',
        category: 'libros',
        severity: 'info',
        title: `📚 Nueva Postulación de Obra (${code}) — Sello Editorial`,
        message: `${researcherName} (${faculty}) postuló la obra "${proposedTitle}". Lista para revisión técnica OMP.`,
        actionUrl: '/books',
        entityCode: code,
        actorName: researcherName,
        actorEmail: body.researcherEmail || user.email || null,
      });

      return NextResponse.json({
        ok: true,
        submission: insertedSub,
      });
    }

    return NextResponse.json({ error: 'Acción no reconocida' }, { status: 400 });
  } catch (err: unknown) {
    console.error('[POST /api/docente-services] Error:', err);
    const msg = err instanceof Error ? err.message : 'Error procesando solicitud';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
