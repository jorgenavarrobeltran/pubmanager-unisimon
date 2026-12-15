import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getRelationalAdminClient } from '@/lib/docentesRelationalEngine';
import { resolveCanonicalTeamMember, resolveFacultyAccount } from '@/lib/unisimonTeamMaster';
import { OFFICIAL_UNISIMON_FACULTIES, normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import { invalidateServerCache } from '@/lib/fastModuleCache';
import { normalizeAppRole, type Role } from '@/lib/roleAccessMatrix';
import { extractScopusAuthorIds } from '@/lib/unisimonProductionVerifier';
import {
  MAX_MOBILE_DOCK_ITEMS,
  MOBILE_DOCK_CATALOG,
  isDockOptionAllowed,
} from '@/lib/mobileDockCatalog';

interface ResearcherLookupRow {
  id: string;
  doc_id: string | null;
  name: string | null;
  email: string | null;
  faculty: string | null;
  program: string | null;
  campus: string | null;
  category_2024: string | null;
  group_name: string | null;
  orcid: string | null;
  scopus_author_id: string | null;
  scopus_author_ids: string[] | null;
  research_lines: string[] | null;
  phone: string | null;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB

function sanitizeText(v: unknown, maxLen = 300): string | null {
  if (v === undefined || v === null) return null;
  const trimmed = String(v).trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function sanitizeStringArray(v: unknown, maxItems = 20, maxItemLen = 120): string[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of v) {
    const clean = sanitizeText(raw, maxItemLen);
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      out.push(clean);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const admin = getRelationalAdminClient();
    const { data: profileRow } = await admin
      .from('user_profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    const cleanEmail = String(profileRow?.email || user.email || '').toLowerCase().trim();
    const teamMatch = cleanEmail ? resolveCanonicalTeamMember(cleanEmail) : null;
    const facMatch = cleanEmail ? resolveFacultyAccount(cleanEmail) : null;
    const effectiveCedula =
      profileRow?.doc_id ||
      user.user_metadata?.doc_id ||
      teamMatch?.cedula ||
      null;

    // Enrich with assigned journal name if applicable
    let journalName: string | null = teamMatch?.journalName || null;
    const journalId = profileRow?.journal_id || null;
    if (!journalName && journalId) {
      const { data: jRow } = await admin
        .from('journals')
        .select('name')
        .eq('id', journalId)
        .maybeSingle();
      journalName = jRow?.name || null;
    }

    // Enrich with researcher record if user is a Docente Investigador or Editor en Jefe
    let researcherRow: ResearcherLookupRow | null = null;
    if (effectiveCedula) {
      const { data: rByDoc } = await admin
        .from('researchers')
        .select('id, doc_id, name, email, faculty, program, campus, category_2024, group_name, orcid, scopus_author_id, scopus_author_ids, research_lines, phone')
        .eq('doc_id', String(effectiveCedula).trim())
        .maybeSingle();
      researcherRow = (rByDoc as ResearcherLookupRow | null) ?? null;
    }
    if (!researcherRow && cleanEmail && !cleanEmail.endsWith('@docentes.unisimon.local')) {
      const { data: rByMail } = await admin
        .from('researchers')
        .select('id, doc_id, name, email, faculty, program, campus, category_2024, group_name, orcid, scopus_author_id, scopus_author_ids, research_lines, phone')
        .ilike('email', cleanEmail)
        .maybeSingle();
      researcherRow = (rByMail as ResearcherLookupRow | null) ?? null;
    }

    // Determine effective role & smart defaults for team vs docente
    const rawEffectiveRole =
      (typeof profileRow?.role === 'string' && profileRow.role.trim()) ||
      (typeof profileRow?.app_role === 'string' && profileRow.app_role.trim()) ||
      (typeof user.app_metadata?.app_role === 'string' && user.app_metadata.app_role.trim()) ||
      (typeof user.user_metadata?.app_role === 'string' && user.user_metadata.app_role.trim()) ||
      teamMatch?.appRole ||
      (facMatch ? 'decano_facultad' : null) ||
      'investigador';
    const effectiveRole: Role = normalizeAppRole(rawEffectiveRole);

    const isProfessorProfile =
      effectiveRole === 'investigador' ||
      effectiveRole === 'editor_jefe' ||
      effectiveRole === 'director' ||
      effectiveRole === 'vicerrector' ||
      ((effectiveRole === 'apoyo_metrik' ||
        effectiveRole === 'directora_metrik' ||
        effectiveRole === 'dir_biblioteca' ||
        effectiveRole === 'gestor_mentoria') &&
        Boolean(researcherRow));
    const isStaffProfile = effectiveRole !== 'investigador';

    const defaultAdheredToPub =
      typeof profileRow?.adhered_to_publications === 'boolean'
        ? profileRow.adhered_to_publications
        : teamMatch
          ? teamMatch.groupKind === 'liderazgo_publicaciones' || teamMatch.groupKind === 'equipo_operativo'
          : false;

    const defaultLinkageType =
      profileRow?.staff_linkage_type ||
      (teamMatch?.groupKind === 'liderazgo_publicaciones' || teamMatch?.groupKind === 'equipo_operativo'
        ? 'administrativo_publicaciones'
        : teamMatch?.groupKind === 'apoyo_aliado'
          ? 'administrativo_aliado'
          : teamMatch?.groupKind === 'editor_jefe_revista'
            ? 'docente_editor_revista'
            : effectiveRole === 'vicerrector' ||
                effectiveRole === 'director' ||
                effectiveRole === 'directora_metrik' ||
                effectiveRole === 'decano_facultad'
              ? 'directivo_academico'
              : effectiveRole === 'dir_biblioteca'
                ? 'administrativo_aliado'
                : effectiveRole === 'gestor_mentoria'
                  ? 'administrativo_publicaciones'
                  : isProfessorProfile
                    ? 'docente_investigador'
                    : 'administrativo_publicaciones');

    const defaultAdminUnit =
      profileRow?.administrative_unit ||
      (defaultAdheredToPub
        ? 'Departamento de Publicaciones'
        : effectiveRole === 'dir_biblioteca'
          ? 'Sistema de Bibliotecas'
          : effectiveRole === 'apoyo_metrik' ||
              effectiveRole === 'directora_metrik' ||
              effectiveRole === 'director' ||
              effectiveRole === 'vicerrector'
            ? 'Vicerrectoría de Investigación, Extensión e Innovación'
            : effectiveRole === 'gestor_mentoria'
              ? facMatch?.facultyName || teamMatch?.assignedFaculty || 'Departamento de Publicaciones'
              : facMatch?.facultyName || teamMatch?.assignedFaculty || researcherRow?.faculty || '');

    const savedSpecs = Array.isArray(profileRow?.editorial_specialties)
      ? profileRow.editorial_specialties
      : [];
    const savedLines = Array.isArray(profileRow?.research_lines) && profileRow.research_lines.length > 0
      ? profileRow.research_lines
      : Array.isArray(researcherRow?.research_lines)
        ? researcherRow.research_lines
        : [];

    const rawFaculty =
      profileRow?.canonical_faculty ||
      facMatch?.facultyName ||
      teamMatch?.assignedFaculty ||
      researcherRow?.faculty ||
      '';
    const normalizedFaculty = rawFaculty
      ? normalizeUnisimonFaculty(rawFaculty, researcherRow?.program || '', { fallback: rawFaculty })
      : '';

    const rawDockKeys = user.user_metadata?.mobile_dock_keys;
    const mobileDockKeys = Array.isArray(rawDockKeys)
      ? (rawDockKeys as unknown[]).filter((x): x is string => typeof x === 'string')
      : null;

    const mergedScopusAuthorIds = extractScopusAuthorIds([
      profileRow?.scopus_author_id,
      researcherRow?.scopus_author_id,
      ...(Array.isArray(researcherRow?.scopus_author_ids)
        ? researcherRow.scopus_author_ids
        : []),
    ]);

    return NextResponse.json({
      officialFaculties: OFFICIAL_UNISIMON_FACULTIES,
      profile: {
        id: user.id,
        effectiveRole,
        isProfessorProfile,
        isStaffProfile,
        email: profileRow?.email || user.email || '',
        fullName: profileRow?.full_name || teamMatch?.canonicalName || researcherRow?.name || '',
        avatarUrl: profileRow?.avatar_url || null,
        jobTitle:
          profileRow?.job_title ||
          teamMatch?.positionTitle ||
          (researcherRow ? 'Docente Investigador' : ''),
        phone: profileRow?.phone || researcherRow?.phone || '',
        officeExtension: profileRow?.office_extension || '',
        officeHours: profileRow?.office_hours || '',
        campus: profileRow?.campus || teamMatch?.campus || researcherRow?.campus || 'Barranquilla',
        staffLinkageType: defaultLinkageType,
        adheredToPublications: defaultAdheredToPub,
        administrativeUnit: defaultAdminUnit,
        editorialSpecialties: savedSpecs,
        canonicalFaculty: normalizedFaculty,
        academicProgram: profileRow?.academic_program || researcherRow?.program || '',
        researchGroup: profileRow?.research_group || researcherRow?.group_name || '',
        researchLines: savedLines,
        mincienciasCategory: researcherRow?.category_2024 || '',
        orcid: profileRow?.orcid || researcherRow?.orcid || '',
        scopusAuthorId: mergedScopusAuthorIds[0] || '',
        scopusAuthorIds: mergedScopusAuthorIds,
        cvlacUrl: profileRow?.cvlac_url || '',
        googleScholarUrl: profileRow?.google_scholar_url || '',
        researchgateUrl: profileRow?.researchgate_url || '',
        linkedinUrl: profileRow?.linkedin_url || '',
        wosResearcherId: profileRow?.wos_researcher_id || '',
        academiaUrl: profileRow?.academia_url || '',
        otherAcademicUrl: profileRow?.other_academic_url || '',
        bio: profileRow?.bio || '',
        notifyEmail: profileRow?.notify_email !== false,
        docId: effectiveCedula || researcherRow?.doc_id || '',
        journalName,
        mobileDockKeys,
        updatedAt: profileRow?.updated_at || null,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: getErrorMessage(err, 'Error consultando perfil') },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const body = (await req.json()) as Record<string, unknown>;
    const admin = getRelationalAdminClient();

    if (body?.action === 'update_mobile_dock') {
      let sanitizedKeys: string[] | null = null;

      if (body.mobileDockKeys === null) {
        sanitizedKeys = null;
      } else if (Array.isArray(body.mobileDockKeys)) {
        const { data: profileRoleRow } = await admin
          .from('user_profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();

        const rowEmail = typeof profileRoleRow?.email === 'string' ? profileRoleRow.email : '';
        const rowRole = typeof profileRoleRow?.role === 'string' ? profileRoleRow.role.trim() : '';
        const rowAppRole =
          typeof profileRoleRow?.app_role === 'string' ? profileRoleRow.app_role.trim() : '';
        const cleanEmail = String(rowEmail || user.email || '').toLowerCase().trim();
        const teamMatch = cleanEmail ? resolveCanonicalTeamMember(cleanEmail) : null;
        const facMatch = cleanEmail ? resolveFacultyAccount(cleanEmail) : null;
        const metaRole = (user.app_metadata?.app_role || user.user_metadata?.app_role) as
          | string
          | undefined;

        const rawRoleCandidate =
          (rowRole && !(rowRole === 'asistente' && !teamMatch && !rowAppRole && !metaRole)
            ? rowRole
            : '') ||
          rowAppRole ||
          (metaRole && metaRole.trim()) ||
          teamMatch?.appRole ||
          (facMatch ? 'decano_facultad' : '') ||
          'investigador';

        const candidateRole = normalizeAppRole(rawRoleCandidate);
        const effectiveRole: Role = candidateRole === 'admin' ? 'admin' : candidateRole;

        const seen = new Set<string>();
        const cleaned: string[] = [];
        for (const rawItem of body.mobileDockKeys as unknown[]) {
          if (typeof rawItem !== 'string') continue;
          const key = rawItem.trim();
          if (!key || seen.has(key)) continue;
          const option = MOBILE_DOCK_CATALOG[key];
          if (option && isDockOptionAllowed(option, effectiveRole, cleanEmail)) {
            seen.add(key);
            cleaned.push(key);
          }
        }

        sanitizedKeys = cleaned.slice(0, MAX_MOBILE_DOCK_ITEMS);
        if (sanitizedKeys.length === 0) {
          return NextResponse.json(
            {
              error:
                'Debes seleccionar al menos 1 atajo válido permitido para tu perfil (o restaurar los predeterminados).',
            },
            { status: 400 }
          );
        }
      } else {
        return NextResponse.json(
          { error: 'Parámetro mobileDockKeys inválido. Debe ser un arreglo de llaves o null.' },
          { status: 400 }
        );
      }

      const { error: authUpdateErr } = await admin.auth.admin.updateUserById(user.id, {
        user_metadata: {
          ...(user.user_metadata || {}),
          mobile_dock_keys: sanitizedKeys,
        },
      });

      if (authUpdateErr) {
        return NextResponse.json({ error: authUpdateErr.message }, { status: 500 });
      }

      return NextResponse.json({ ok: true, mobileDockKeys: sanitizedKeys });
    }

    const fullName = sanitizeText(body.fullName, 140);
    const jobTitle = sanitizeText(body.jobTitle, 140);
    const phone = sanitizeText(body.phone, 50);
    const officeExtension = sanitizeText(body.officeExtension, 80);
    const officeHours = sanitizeText(body.officeHours, 120);
    const campus = sanitizeText(body.campus, 40);
    const staffLinkageType = sanitizeText(body.staffLinkageType, 60);
    const adheredToPublications =
      typeof body.adheredToPublications === 'boolean' ? body.adheredToPublications : null;
    const administrativeUnit = sanitizeText(body.administrativeUnit, 160);
    const editorialSpecialties = sanitizeStringArray(body.editorialSpecialties, 15, 90);

    const rawFaculty = sanitizeText(body.canonicalFaculty, 120);
    const canonicalFaculty = rawFaculty
      ? normalizeUnisimonFaculty(rawFaculty, '', { fallback: rawFaculty })
      : null;
    const academicProgram = sanitizeText(body.academicProgram, 140);
    const researchGroup = sanitizeText(body.researchGroup, 140);
    const researchLines = sanitizeStringArray(body.researchLines, 20, 110);

    const orcid = sanitizeText(body.orcid, 60);
    const hasScopusPayload =
      body.scopusAuthorIds !== undefined || body.scopusAuthorId !== undefined;
    const parsedScopusIds = extractScopusAuthorIds(
      body.scopusAuthorIds !== undefined
        ? [body.scopusAuthorIds, body.scopusAuthorId]
        : body.scopusAuthorId,
      12,
    );
    const scopusAuthorId =
      parsedScopusIds.length > 0 ? parsedScopusIds.join(', ').slice(0, 240) : null;
    const cvlacUrl = sanitizeText(body.cvlacUrl, 280);
    const googleScholarUrl = sanitizeText(body.googleScholarUrl, 280);
    const researchgateUrl = sanitizeText(body.researchgateUrl, 280);
    const linkedinUrl = sanitizeText(body.linkedinUrl, 280);
    const wosResearcherId = sanitizeText(body.wosResearcherId, 80);
    const academiaUrl = sanitizeText(body.academiaUrl, 280);
    const otherAcademicUrl = sanitizeText(body.otherAcademicUrl, 280);
    const bio = sanitizeText(body.bio, 800);
    const notifyEmail = typeof body.notifyEmail === 'boolean' ? body.notifyEmail : true;

    const updatePayload: Record<string, unknown> = {
      job_title: jobTitle,
      phone,
      office_extension: officeExtension,
      office_hours: officeHours,
      campus,
      staff_linkage_type: staffLinkageType,
      adhered_to_publications: adheredToPublications,
      administrative_unit: adheredToPublications ? 'Departamento de Publicaciones' : administrativeUnit,
      editorial_specialties: editorialSpecialties,
      academic_program: academicProgram,
      research_group: researchGroup,
      research_lines: researchLines,
      orcid,
      scopus_author_id: scopusAuthorId,
      cvlac_url: cvlacUrl,
      google_scholar_url: googleScholarUrl,
      researchgate_url: researchgateUrl,
      linkedin_url: linkedinUrl,
      wos_researcher_id: wosResearcherId,
      academia_url: academiaUrl,
      other_academic_url: otherAcademicUrl,
      bio,
      notify_email: notifyEmail,
      updated_at: new Date().toISOString(),
    };

    if (fullName) {
      updatePayload.full_name = fullName;
    }
    if (canonicalFaculty !== null) {
      updatePayload.canonical_faculty = canonicalFaculty;
    }

    const { data: existingProfile } = await admin
      .from('user_profiles')
      .select('id, email, doc_id, role')
      .eq('id', user.id)
      .maybeSingle();

    if (existingProfile) {
      const { error: updErr } = await admin
        .from('user_profiles')
        .update(updatePayload)
        .eq('id', user.id);
      if (updErr) {
        return NextResponse.json({ error: updErr.message }, { status: 500 });
      }
    } else {
      const { error: insErr } = await admin.from('user_profiles').insert({
        id: user.id,
        email: user.email || '',
        full_name: fullName || user.user_metadata?.full_name || user.email || 'Usuario',
        role: normalizeAppRole(
          (user.app_metadata?.app_role as string | undefined) ||
            (user.user_metadata?.app_role as string | undefined) ||
            'investigador',
        ),
        active: true,
        ...updatePayload,
      });
      if (insErr) {
        return NextResponse.json({ error: insErr.message }, { status: 500 });
      }
    }

    // Keep user_metadata.canonical_faculty in sync for docentes who select/confirm their faculty
    const effectiveRole = normalizeAppRole(
      existingProfile?.role ||
        (user.app_metadata?.app_role as string | undefined) ||
        (user.user_metadata?.app_role as string | undefined) ||
        'investigador',
    );
    if (canonicalFaculty && (effectiveRole === 'investigador' || effectiveRole === 'editor_jefe')) {
      await admin.auth.admin
        .updateUserById(user.id, {
          user_metadata: {
            ...(user.user_metadata || {}),
            canonical_faculty: canonicalFaculty,
            ...(fullName ? { full_name: fullName } : {}),
          },
        })
        .catch(() => null);
    }

    // Sync academic fields back to public.researchers if matched by doc_id or institutional email
    const docIdCandidate = existingProfile?.doc_id || user.user_metadata?.doc_id || null;
    const researcherPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    let hasResearcherUpdates = false;

    if (canonicalFaculty && (effectiveRole === 'investigador' || effectiveRole === 'editor_jefe')) {
      researcherPatch.faculty = canonicalFaculty;
      const { data: facRow } = await admin
        .from('faculties')
        .select('id')
        .eq('name', canonicalFaculty)
        .maybeSingle();
      if (facRow?.id) researcherPatch.faculty_id = facRow.id;
      hasResearcherUpdates = true;
    }
    if (academicProgram) {
      researcherPatch.program = academicProgram;
      hasResearcherUpdates = true;
    }
    if (campus) {
      researcherPatch.campus = campus;
      hasResearcherUpdates = true;
    }
    if (researchGroup) {
      researcherPatch.group_name = researchGroup;
      hasResearcherUpdates = true;
    }
    if (researchLines.length > 0) {
      researcherPatch.research_lines = researchLines;
      hasResearcherUpdates = true;
    }
    if (orcid) {
      researcherPatch.orcid = orcid;
      hasResearcherUpdates = true;
    }
    if (hasScopusPayload) {
      researcherPatch.scopus_author_id = parsedScopusIds[0] || null;
      researcherPatch.scopus_author_ids = parsedScopusIds;
      researcherPatch.author_metrics_synced_at = null;
      hasResearcherUpdates = true;
    }
    if (googleScholarUrl !== undefined) {
      researcherPatch.google_scholar_url = googleScholarUrl || null;
      hasResearcherUpdates = true;
    }
    if (phone) {
      researcherPatch.phone = phone;
      hasResearcherUpdates = true;
    }

    if (hasResearcherUpdates) {
      if (docIdCandidate) {
        await admin
          .from('researchers')
          .update(researcherPatch)
          .eq('doc_id', String(docIdCandidate).trim());
      } else if (user.email && !user.email.endsWith('@docentes.unisimon.local')) {
        await admin
          .from('researchers')
          .update(researcherPatch)
          .ilike('email', user.email.trim());
      }
    }

    invalidateServerCache(['team-360-core', 'docentes-360']);

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: getErrorMessage(err, 'Error guardando cambios de perfil') },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get('file');
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: 'Debes seleccionar una imagen válida.' }, { status: 400 });
    }

    const mime = file.type.toLowerCase();
    const ext = ALLOWED_IMAGE_TYPES[mime];
    if (!ext) {
      return NextResponse.json(
        { error: 'Formato no permitido. Usa JPG, PNG o WEBP.' },
        { status: 400 }
      );
    }

    if (file.size > MAX_AVATAR_BYTES) {
      return NextResponse.json(
        { error: 'La imagen supera el límite de 2 MB.' },
        { status: 400 }
      );
    }

    const admin = getRelationalAdminClient();

    const { data: existingFiles } = await admin.storage.from('avatars').list(user.id);
    if (existingFiles && existingFiles.length > 0) {
      const toRemove = existingFiles.map((f) => `${user.id}/${f.name}`);
      await admin.storage.from('avatars').remove(toRemove);
    }

    const objectPath = `${user.id}/avatar-${Date.now()}.${ext}`;
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const { error: uploadErr } = await admin.storage.from('avatars').upload(objectPath, buffer, {
      contentType: mime === 'image/jpg' ? 'image/jpeg' : mime,
      upsert: true,
      cacheControl: '3600',
    });

    if (uploadErr) {
      return NextResponse.json({ error: uploadErr.message }, { status: 500 });
    }

    const { data: pubData } = admin.storage.from('avatars').getPublicUrl(objectPath);
    const avatarUrl = pubData.publicUrl;

    await admin
      .from('user_profiles')
      .update({ avatar_url: avatarUrl, updated_at: new Date().toISOString() })
      .eq('id', user.id);

    await admin.auth.admin
      .updateUserById(user.id, {
        user_metadata: { ...(user.user_metadata || {}), avatar_url: avatarUrl },
      })
      .catch(() => null);

    invalidateServerCache(['team-360-core']);

    return NextResponse.json({ ok: true, avatarUrl });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: getErrorMessage(err, 'Error subiendo foto de perfil') },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const admin = getRelationalAdminClient();
    const { data: existingFiles } = await admin.storage.from('avatars').list(user.id);
    if (existingFiles && existingFiles.length > 0) {
      await admin.storage
        .from('avatars')
        .remove(existingFiles.map((f) => `${user.id}/${f.name}`));
    }

    await admin
      .from('user_profiles')
      .update({ avatar_url: null, updated_at: new Date().toISOString() })
      .eq('id', user.id);

    await admin.auth.admin
      .updateUserById(user.id, {
        user_metadata: { ...(user.user_metadata || {}), avatar_url: null },
      })
      .catch(() => null);

    invalidateServerCache(['team-360-core']);

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: getErrorMessage(err, 'Error eliminando foto de perfil') },
      { status: 500 }
    );
  }
}
