import { NextRequest, NextResponse } from 'next/server';
import {
  getArticlesServiceClient,
  loadArticlesStore,
  saveArticlesStore,
  uploadArticleAttachment,
} from '@/lib/articlesCloudStore';
import {
  buildPolicyAlertsForService,
  buildSuggestedAffiliation,
  createEmptyComplianceChecklist,
  evaluateJournalSuitability,
  isTerminalRejectedServiceStatus,
  normalizeCanonicalFaculty,
  recomputeArticleCosts,
  resolveAssignedProfessional,
  type QuartileType,
  type ScientificArticle,
  type ServiceDecisionHistoryEntry,
  type SimilarityStatus,
} from '@/lib/articlesTypesAndConstants';
import { cleanDigits, normKey } from '@/lib/docentesRelationalEngine';
import {
  emitInstitutionalNotification,
  type NotificationCategory,
} from '@/lib/notificationsEngine';
import { loadResearcherPreviousManuscripts } from '@/lib/researcherPreviousManuscripts';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import {
  canViewProfessorFinancialInvestment,
  sanitizeScientificArticleFinancials,
} from '@/lib/roleAccessMatrix';
import { resolveCanonicalTeamMember } from '@/lib/unisimonTeamMaster';

interface PortalResearcherDbRow {
  id: string;
  doc_id?: string | null;
  doc_id_alt?: string | null;
  name?: string | null;
  legal_name?: string | null;
  email?: string | null;
  campus?: string | null;
  faculty?: string | null;
  program?: string | null;
  group_name?: string | null;
  group_code?: string | null;
  category_2024?: string | null;
}

function cleanStr(v: unknown): string {
  return String(v ?? '').trim();
}

function resolvePortalServiceNotificationCategory(service: string): NotificationCategory {
  switch (service) {
    case 'SIMILITUD':
      return 'similitud';
    case 'TRADUCCION':
      return 'traduccion';
    case 'APC':
      return 'apc';
    case 'REPORTE_METRIK':
      return 'minciencias';
    default:
      return 'sistema';
  }
}

function pushDecisionHistory(
  existing: ServiceDecisionHistoryEntry[] | undefined,
  entry: ServiceDecisionHistoryEntry
): ServiceDecisionHistoryEntry[] {
  return [...(Array.isArray(existing) ? existing : []), entry];
}

const VALID_ARTICLE_LANGUAGES = new Set<ScientificArticle['language']>([
  'Inglés',
  'Español',
  'Portugués',
  'Otro',
]);

function normalizeIncomingQuartile(raw: unknown): QuartileType | null {
  const s = cleanStr(raw).toUpperCase();
  if (!s) return null;
  if (s === 'Q1' || s === 'Q2' || s === 'Q3' || s === 'Q4') return s;
  if (s === 'SIN_CUARTIL' || s === 'S/C' || s === 'SIN CUARTIL' || s === 'SC') return 'S/C';
  return null;
}

interface ScopusCoverageAuditPortalRow {
  official_title: string;
  issns?: string[] | null;
  status: string;
  discontinued_date_label?: string | null;
}

function extractCompactIssns8(raw: unknown): string[] {
  const text = cleanStr(raw);
  if (!text) return [];
  const matches = text.match(/\d{4}-?\d{3}[\dXx]/g) || [];
  const out = new Set<string>();
  for (const m of matches) {
    const compact = m.replace(/[^0-9Xx]/g, '').toUpperCase();
    if (compact.length === 8) out.add(compact);
  }
  const direct = text.replace(/[^0-9Xx]/g, '').toUpperCase();
  if (direct.length === 8) out.add(direct);
  return Array.from(out);
}

function normalizeExactJournalTitle(raw: unknown): string {
  return cleanStr(raw)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function findDiscontinuedScopusAuditMatch(
  admin: ReturnType<typeof getArticlesServiceClient>,
  rawIssn: unknown,
  rawJournalName: unknown
): Promise<ScopusCoverageAuditPortalRow | null> {
  const candidateIssns = extractCompactIssns8(rawIssn);
  const candidateTitle = normalizeExactJournalTitle(rawJournalName);
  if (candidateIssns.length === 0 && !candidateTitle) return null;

  const { data, error } = await admin
    .from('scopus_source_coverage_audit')
    .select('official_title, issns, status, discontinued_date_label')
    .in('status', ['DESCONTINUADA_SCOPUS', 'NO_INDEXADA_SCOPUS']);

  if (error || !Array.isArray(data)) {
    return null;
  }

  const rows = data as ScopusCoverageAuditPortalRow[];

  if (candidateIssns.length > 0) {
    const candidateSet = new Set(candidateIssns);
    const byIssn = rows.find(
      (row) =>
        Array.isArray(row.issns) &&
        row.issns.some((item) => {
          const compact = cleanStr(item).replace(/[^0-9Xx]/g, '').toUpperCase();
          return compact.length === 8 && candidateSet.has(compact);
        })
    );
    if (byIssn) return byIssn;
  }

  if (
    candidateTitle &&
    candidateTitle !== 'por definir' &&
    candidateTitle !== 'por definir en seleccion'
  ) {
    const byTitle = rows.find(
      (row) => normalizeExactJournalTitle(row.official_title) === candidateTitle
    );
    if (byTitle) return byTitle;
  }

  return null;
}

async function linkTranslationOrderBestEffort(
  admin: ReturnType<typeof getArticlesServiceClient>,
  articleId: string,
  refs: Array<string | null | undefined>
): Promise<void> {
  const uniqueRefs = Array.from(new Set(refs.map((r) => cleanStr(r)).filter(Boolean)));
  if (uniqueRefs.length === 0) return;
  try {
    for (const ref of uniqueRefs) {
      await admin
        .from('translation_orders')
        .update({ manuscript_id: articleId })
        .eq('id', ref)
        .is('manuscript_id', null);
      await admin
        .from('translation_orders')
        .update({ manuscript_id: articleId })
        .eq('assignment_number', ref)
        .is('manuscript_id', null);
    }
  } catch (err) {
    console.warn('[researcher-portal] Best-effort translation_orders link skipped:', err);
  }
}

export async function GET(request: NextRequest) {
  const caller = await resolveServerCaller().catch(() => null);
  const canSeeMoney = caller
    ? canViewProfessorFinancialInvestment(caller.role)
    : false;

  const url = request.nextUrl;
  const rawSearch = cleanStr(url.searchParams.get('search'));
  let docId = cleanStr(url.searchParams.get('doc_id')).replace(/\D/g, '');
  let email = cleanStr(url.searchParams.get('email')).toLowerCase();
  const code = cleanStr(url.searchParams.get('code')).toUpperCase();

  if (rawSearch && !docId && !email) {
    if (rawSearch.includes('@')) {
      email = rawSearch.toLowerCase();
    } else if (/^\d[\d.\-\s]{3,}$/.test(rawSearch)) {
      docId = rawSearch.replace(/\D/g, '');
    }
  }

  const admin = getArticlesServiceClient();
  const store = await loadArticlesStore();

  // Case 1: Quick tracking lookup by article code ART-2026-XXXX
  if (code) {
    const found = store.articles.filter((a) => a.articleCode.toUpperCase() === code);
    return Response.json({
      researcher: null,
      articles: canSeeMoney
        ? found
        : found.map((a) => sanitizeScientificArticleFinancials(a)),
      previousManuscripts: [],
    });
  }

  // Case 1B: Staff lookup by researcher name or research group name (?search=...)
  let matchedByStaffNameSearch: PortalResearcherDbRow | null = null;
  let staffSearchCandidates: Array<{
    id: string;
    docId: string;
    name: string;
    email: string;
    campus: 'Barranquilla' | 'Cúcuta';
    faculty: string;
    program: string;
    groupCode: string;
    groupName: string;
    mincienciasCategory: string;
    assignedProfessionalName: string;
    assignedProfessionalEmail: string;
  }> = [];

  if (rawSearch && !docId && !email) {
    const isInternalStaff = Boolean(caller && caller.role !== 'investigador');
    if (!isInternalStaff) {
      return Response.json(
        {
          error:
            'Ingresa el número de cédula (sin puntos) o el correo institucional @unisimon.edu.co.',
        },
        { status: 400 },
      );
    }
    const tokens = normKey(rawSearch)
      .split(' ')
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);
    if (tokens.length === 0) {
      return Response.json(
        { error: 'Ingresa al menos 2 caracteres para buscar al investigador.' },
        { status: 400 },
      );
    }
    const { data: allResRows } = await admin
      .from('researchers')
      .select(
        'id, doc_id, doc_id_alt, name, legal_name, email, campus, faculty, program, group_name, group_code, category_2024',
      )
      .order('name', { ascending: true });

    const matches = ((allResRows || []) as PortalResearcherDbRow[]).filter((r) => {
      const hay = normKey(
        [r.name, r.legal_name, r.email, r.doc_id, r.doc_id_alt, r.group_name, r.group_code]
          .filter(Boolean)
          .join(' '),
      );
      return tokens.every((tok) => hay.includes(tok));
    });

    staffSearchCandidates = matches.slice(0, 12).map((r) => {
      const rCampus: 'Barranquilla' | 'Cúcuta' =
        r.campus?.toLowerCase()?.includes('cucuta') ||
        r.campus?.toLowerCase()?.includes('cúcuta')
          ? 'Cúcuta'
          : 'Barranquilla';
      const rFac = r.faculty
        ? normalizeCanonicalFaculty(r.faculty)
        : 'Ciencias de la Salud';
      const rAssigned = resolveAssignedProfessional(rFac, rCampus);
      return {
        id: r.id,
        docId: cleanStr(r.doc_id || r.doc_id_alt),
        name: cleanStr(r.name || r.legal_name),
        email: cleanStr(r.email).toLowerCase(),
        campus: rCampus,
        faculty: rFac,
        program: cleanStr(r.program),
        groupCode: cleanStr(r.group_code),
        groupName: cleanStr(r.group_name),
        mincienciasCategory: cleanStr(r.category_2024),
        assignedProfessionalName: rAssigned.professionalName,
        assignedProfessionalEmail: rAssigned.professionalEmail,
      };
    });

    if (matches.length === 0) {
      return Response.json(
        {
          error: `No se encontraron investigadores ni grupos que coincidan con "${rawSearch}". Puedes ingresar su cédula o correo institucional.`,
          candidates: [],
        },
        { status: 404 },
      );
    }

    if (matches.length > 1) {
      return Response.json({
        researcher: null,
        candidates: staffSearchCandidates,
        articles: [],
        previousManuscripts: [],
      });
    }

    matchedByStaffNameSearch = matches[0];
    docId = cleanStr(matchedByStaffNameSearch.doc_id || matchedByStaffNameSearch.doc_id_alt).replace(
      /\D/g,
      '',
    );
    email = cleanStr(matchedByStaffNameSearch.email).toLowerCase();
  }

  if (!docId && !email && !matchedByStaffNameSearch) {
    return Response.json({ error: 'Ingrese su número de cédula o correo @unisimon.edu.co.' }, { status: 400 });
  }

  // Query researchers table (official researchers)
  let researcherRow: PortalResearcherDbRow | null = matchedByStaffNameSearch;
  if (!researcherRow && docId) {
    const { data } = await admin
      .from('researchers')
      .select('*')
      .or(`doc_id.eq.${docId},doc_id_alt.eq.${docId}`)
      .limit(1)
      .maybeSingle();
    if (data) researcherRow = data as PortalResearcherDbRow;
  }
  if (!researcherRow && email) {
    const { data } = await admin.from('researchers').select('*').ilike('email', email).maybeSingle();
    if (data) researcherRow = data as PortalResearcherDbRow;
  }

  // Enrich research group from researchers row first, then mentoring_sessions if available
  let groupCode = cleanStr(researcherRow?.group_code);
  let groupName = cleanStr(researcherRow?.group_name);
  if (researcherRow?.id && !groupName) {
    const { data: ms } = await admin
      .from('mentoring_sessions')
      .select('group_code, group_name')
      .eq('researcher_id', researcherRow.id)
      .not('group_name', 'is', null)
      .limit(1)
      .maybeSingle();
    if (ms) {
      groupCode = groupCode || ms.group_code || '';
      groupName = ms.group_name || '';
    }
  }

  const { data: allGroups } = await admin
    .from('research_groups')
    .select('code, name, category_2024')
    .order('name', { ascending: true });

  const resolvedCampus: 'Barranquilla' | 'Cúcuta' =
    researcherRow?.campus?.toLowerCase()?.includes('cucuta') ||
    researcherRow?.campus?.toLowerCase()?.includes('cúcuta')
      ? 'Cúcuta'
      : 'Barranquilla';

  const resolvedFaculty = researcherRow?.faculty
    ? normalizeCanonicalFaculty(researcherRow.faculty)
    : 'Ciencias de la Salud';

  const assigned = resolveAssignedProfessional(resolvedFaculty, resolvedCampus);

  const researcherProfile = researcherRow
    ? {
        foundInDb: true,
        id: researcherRow.id,
        docId: researcherRow.doc_id || docId,
        name: researcherRow.name || '',
        email: (researcherRow.email || email).toLowerCase(),
        campus: resolvedCampus,
        faculty: resolvedFaculty,
        program: researcherRow.program || '',
        mincienciasCategory: researcherRow.category_2024 || '',
        groupCode,
        groupName,
        assignedProfessionalName: assigned.professionalName,
        assignedProfessionalEmail: assigned.professionalEmail,
        assignedArea: assigned.assignedArea,
      }
    : {
        foundInDb: false,
        id: null,
        docId,
        name: '',
        email,
        campus: 'Barranquilla' as const,
        faculty: 'Ciencias de la Salud',
        program: '',
        mincienciasCategory: '',
        groupCode: '',
        groupName: '',
        assignedProfessionalName: assigned.professionalName,
        assignedProfessionalEmail: assigned.professionalEmail,
        assignedArea: assigned.assignedArea,
      };

  const myDocSet = new Set(
    [cleanDigits(docId), cleanDigits(researcherRow?.doc_id), cleanDigits(researcherRow?.doc_id_alt)].filter(
      Boolean
    ) as string[]
  );
  const myEmailSet = new Set(
    [email, researcherRow?.email, researcherProfile.email]
      .map((e) => cleanStr(e).toLowerCase())
      .filter(Boolean)
  );
  const myNameSet = new Set(
    [researcherRow?.name, researcherRow?.legal_name]
      .map((n) => normKey(n))
      .filter((k) => k.length >= 4)
  );

  const myArticles = store.articles.filter((a) => {
    if (researcherRow?.id && a.researcherId === researcherRow.id) return true;
    const aDoc = cleanDigits(a.docId);
    if (aDoc && myDocSet.has(aDoc)) return true;
    const aMail = cleanStr(a.authorEmail).toLowerCase();
    if (aMail && myEmailSet.has(aMail)) return true;
    const aName = normKey(a.authorName);
    if (aName && myNameSet.has(aName)) return true;
    return false;
  });

  const previousManuscripts = await loadResearcherPreviousManuscripts(admin, {
    researcherId: researcherRow?.id,
    docIds: [docId, researcherRow?.doc_id, researcherRow?.doc_id_alt],
    emails: [email, researcherRow?.email, researcherProfile.email],
    names: [researcherRow?.name, researcherRow?.legal_name],
    existingOperativeArticles: myArticles,
  });

  return Response.json({
    researcher: researcherProfile,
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
    groups: allGroups || [],
  });
}

export async function POST(request: NextRequest) {
  const caller = await resolveServerCaller().catch(() => null);
  const canSeeMoney = caller
    ? canViewProfessorFinancialInvestment(caller.role)
    : false;
  const contentType = request.headers.get('content-type') || '';

  // Case A: Multipart file upload from Researcher Portal
  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData();
    const articleCode = cleanStr(form.get('article_code') || 'borrador');
    const kind = cleanStr(form.get('kind') || 'documento');
    const file = form.get('file');

    if (!file || !(file instanceof File)) {
      return Response.json({ error: 'Archivo inválido.' }, { status: 400 });
    }
    if (file.size > 25 * 1024 * 1024) {
      return Response.json({ error: 'El archivo supera el límite máximo de 25 MB.' }, { status: 400 });
    }

    try {
      const uploaded = await uploadArticleAttachment({ articleCode, kind, file });
      return Response.json({ ok: true, ...uploaded });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al subir archivo';
      return Response.json({ error: msg }, { status: 500 });
    }
  }

  // Case B: JSON actions
  const body = await request.json();
  const action = cleanStr(body.action);
  const admin = getArticlesServiceClient();

  // B1: Optional Account Registration with Password for Researchers (Decision A1)
  if (action === 'register_account') {
    const email = cleanStr(body.email).toLowerCase();
    const password = cleanStr(body.password);
    const fullName = cleanStr(body.fullName);
    const docId = cleanStr(body.docId).replace(/\D/g, '');

    if (!email.endsWith('@unisimon.edu.co')) {
      return Response.json(
        { error: 'Debe utilizar su correo institucional @unisimon.edu.co para crear una cuenta.' },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return Response.json({ error: 'La contraseña debe tener al menos 6 caracteres.' }, { status: 400 });
    }
    if (!fullName) {
      return Response.json({ error: 'Ingrese su nombre completo.' }, { status: 400 });
    }

    // Check if email already has an editorial/staff profile so we never downgrade staff roles!
    const { data: existingProfile } = await admin
      .from('user_profiles')
      .select('id, role')
      .ilike('email', email)
      .maybeSingle();

    if (existingProfile) {
      return Response.json(
        {
          error:
            'Este correo ya cuenta con un perfil activo en SIGED. Use la pestaña "Iniciar Sesión con Clave" o recupere su acceso con el administrador.',
        },
        { status: 409 }
      );
    }

    const { data: created, error: cErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        doc_id: docId,
        role: 'asistente',
        app_role: 'investigador',
      },
    });

    if (cErr || !created?.user) {
      return Response.json(
        { error: cErr?.message || 'No fue posible crear la cuenta en este momento.' },
        { status: 400 }
      );
    }

    await admin.from('user_profiles').upsert(
      {
        id: created.user.id,
        email,
        full_name: fullName,
        role: 'asistente', // DB CHECK constraint safe; app_role='investigador' governs RBAC
        active: true,
      },
      { onConflict: 'id' }
    );

    return Response.json({
      ok: true,
      message: 'Cuenta creada exitosamente. Ya puede iniciar sesión con su correo y contraseña.',
    });
  }

  const store = await loadArticlesStore();
  const now = new Date().toISOString();
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;
  const defaultCutoff =
    currentMonth <= 6 ? `${currentYear}-1 (Corte Mayo)` : `${currentYear}-2 (Corte Noviembre)`;

  // B2: Create Master Article Expediente ONCE (ART-2026-XXXX)
  if (action === 'create_article') {
    const docId = cleanStr(body.docId).replace(/\D/g, '');
    const authorName = cleanStr(body.authorName);
    const authorEmail = cleanStr(body.authorEmail).toLowerCase();
    const title = cleanStr(body.title);
    const journalName = cleanStr(body.journalName);

    if (!docId || !authorName || !authorEmail || !title || !journalName) {
      return Response.json(
        { error: 'Cédula, nombre, correo institucional, título del artículo y revista son obligatorios.' },
        { status: 400 }
      );
    }

    const initialServiceCheck = cleanStr(body.initialService || body.service).toUpperCase();
    if (initialServiceCheck === 'APC' || body.requestApc === true) {
      const match = await findDiscontinuedScopusAuditMatch(admin, body.issn, journalName);
      if (match) {
        return NextResponse.json(
          {
            error: `No es posible radicar solicitud de Pago APC para "${match.official_title}": esta revista figura descontinuada o sin cobertura activa en Scopus (${match.discontinued_date_label || 'cobertura cerrada'}). Por favor evalúa una revista vigente en /verificar-revista.`,
          },
          { status: 400 }
        );
      }
    }

    const nextSeq = (store.lastSequence || store.articles.length || 0) + 1;
    const articleCode = `ART-${currentYear}-${String(nextSeq).padStart(4, '0')}`;
    const campus: 'Barranquilla' | 'Cúcuta' = body.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
    const faculty = normalizeCanonicalFaculty(cleanStr(body.faculty));
    const assigned = resolveAssignedProfessional(faculty, campus);

    let predatoryCheck = undefined;
    if (body.predatoryAnswers && Object.keys(body.predatoryAnswers).length > 0) {
      const evalRes = evaluateJournalSuitability(body.predatoryAnswers, body.publisher, body.quartile);
      predatoryCheck = {
        completed: Object.keys(body.predatoryAnswers).length >= 15,
        completedAt: now,
        evaluatedBy: authorName,
        responsibilityAccepted: Boolean(body.responsibilityAccepted),
        answers: body.predatoryAnswers,
        verdict: evalRes.verdict,
        favorableCount: evalRes.favorableCount,
        criticalFailures: evalRes.criticalFailures,
        warnings: evalRes.warnings,
      };
    }

    const newArticle: ScientificArticle = {
      id: crypto.randomUUID(),
      articleCode,
      createdAt: now,
      updatedAt: now,
      year: currentYear,
      semesterCutoff: cleanStr(body.semesterCutoff) || defaultCutoff,

      researcherId: body.researcherId || null,
      docId,
      authorName,
      authorEmail,
      scopusAuthorId: cleanStr(body.scopusAuthorId),
      orcid: cleanStr(body.orcid),
      cvlac: cleanStr(body.cvlac),
      googleScholar: cleanStr(body.googleScholar),
      campus,
      faculty,
      program: cleanStr(body.program),
      researchCenter: cleanStr(body.researchCenter),
      groupCode: cleanStr(body.groupCode),
      groupName: cleanStr(body.groupName),
      mincienciasCategory: cleanStr(body.mincienciasCategory),
      authorRoleInArticle: cleanStr(body.authorRoleInArticle) || 'Autor principal',
      authorFunction: cleanStr(body.authorFunction) || 'Profesor Investigador',

      correspondingAuthorName: cleanStr(body.correspondingAuthorName) || authorName,
      correspondingAuthorIsUSB: body.correspondingAuthorIsUSB !== false,
      nationalLeadership: Boolean(body.nationalLeadership),
      internationalCoauthorship: Boolean(body.internationalCoauthorship),
      internationalLeadership: Boolean(body.internationalLeadership),
      coauthorsText: cleanStr(body.coauthorsText),
      hasStudentCoauthors: Boolean(body.hasStudentCoauthors),
      studentNames: cleanStr(body.studentNames),
      studentPrograms: cleanStr(body.studentPrograms),

      hasProject: Boolean(body.hasProject),
      projectName: cleanStr(body.projectName),
      fundingEntity: cleanStr(body.fundingEntity),
      fundingType: body.fundingType || 'Sin financiación específica',

      title,
      language: VALID_ARTICLE_LANGUAGES.has(body.language) ? body.language : 'Inglés',
      journalName,
      publisher: cleanStr(body.publisher),
      issn: cleanStr(body.issn),
      journalCountry: cleanStr(body.journalCountry),
      journalUrl: cleanStr(body.journalUrl),
      indexing: body.indexing || 'Scopus',
      quartile: normalizeIncomingQuartile(body.quartile) || 'Q1',
      journalActiveCoverage: body.journalActiveCoverage !== false,
      isOpenAccess: Boolean(body.isOpenAccess),
      usesConsorcioColombia: Boolean(body.usesConsorcioColombia),

      assignedProfessionalName: assigned.professionalName,
      assignedProfessionalEmail: assigned.professionalEmail,
      assignedArea: assigned.assignedArea,

      predatoryCheck,
      complianceChecklist: createEmptyComplianceChecklist(),
      suggestedAffiliation: buildSuggestedAffiliation(faculty, body.researchCenter, campus),

      similarityService: {
        active: false,
        status: 'NO_SOLICITADO',
        currentAttempt: 0,
        latestPercentage: null,
        attempts: [],
      },
      translationService: {
        active: false,
        status: 'NO_SOLICITADO',
        serviceType: 'Traducción + Edición',
        policyAlerts: [],
      },
      apcService: {
        active: false,
        status: 'NO_SOLICITADO',
        policyAlerts: [],
      },
      publicationReport: {
        active: false,
        status: 'NO_REPORTADO',
        articleStage: 'EN_PREPARACION',
      },

      translationCostUSD: 0,
      apcCostCOP: 0,
      auditTrail: [
        {
          id: crypto.randomUUID(),
          at: now,
          actorName: authorName,
          actorEmail: authorEmail,
          actorRole: 'Investigador',
          service: 'EXPEDIENTE',
          action: `Expediente único ${articleCode} creado y asignado a ${assigned.professionalName} (${assigned.assignedArea})`,
        },
      ],
    };

    // Optional immediate initial service activation on creation
    const initialService = cleanStr(body.initialService || body.service).toUpperCase();
    const linkedPrevious =
      body.linkedPrevious && typeof body.linkedPrevious === 'object' ? body.linkedPrevious : null;

    if (linkedPrevious) {
      const prevSimId = cleanStr(linkedPrevious.simId);
      const prevTransId = cleanStr(linkedPrevious.transId);
      const prevHistId = cleanStr(linkedPrevious.historicoDossierId);
      const prevCode = cleanStr(linkedPrevious.code) || cleanStr(linkedPrevious.sourceRecordId) || 'antecedente';
      const prevOrigTitle = cleanStr(linkedPrevious.originalTitle);

      if (prevSimId) newArticle.simId = prevSimId;
      if (prevTransId) newArticle.transId = prevTransId;
      if (prevHistId) newArticle.historicoDossierId = prevHistId;

      if (prevOrigTitle && normKey(prevOrigTitle) !== normKey(title)) {
        newArticle.originalTitle = prevOrigTitle;
        newArticle.titleHistory = [
          {
            title: prevOrigTitle,
            service: 'ANTECEDENTE',
            changedAt: now,
          },
          {
            title,
            language: newArticle.language,
            service: initialService || 'EXPEDIENTE',
            changedAt: now,
          },
        ];
        newArticle.auditTrail.unshift({
          id: crypto.randomUUID(),
          at: now,
          actorName: authorName,
          actorEmail: authorEmail,
          actorRole: 'Investigador',
          service: 'EXPEDIENTE',
          action: `Enlazado desde antecedente ${prevCode} con evolución de título: "${prevOrigTitle}" -> "${title}"`,
        });
      } else {
        newArticle.auditTrail.unshift({
          id: crypto.randomUUID(),
          at: now,
          actorName: authorName,
          actorEmail: authorEmail,
          actorRole: 'Investigador',
          service: 'EXPEDIENTE',
          action: `Expediente enlazado desde antecedente institucional ${prevCode}`,
        });
      }

      const hasPrevSimilarity = linkedPrevious.similarityPct != null || Boolean(prevSimId);
      if (hasPrevSimilarity && initialService !== 'SIMILITUD') {
        const parsedPct =
          linkedPrevious.similarityPct != null && !Number.isNaN(Number(linkedPrevious.similarityPct))
            ? Number(linkedPrevious.similarityPct)
            : null;
        const simStatus: SimilarityStatus =
          (parsedPct ?? 100) <= 20
            ? 'APROBADO'
            : String(linkedPrevious.similarityStatus || '').toUpperCase() === 'APROBADO' && parsedPct == null
              ? 'APROBADO'
              : 'REQUIERE_AJUSTES';

        newArticle.similarityService = {
          active: true,
          status: simStatus,
          requestedAt: now,
          currentAttempt: 1,
          latestPercentage: parsedPct,
          attempts: [
            {
              attemptNumber: 1,
              submittedAt: now,
              reviewedAt: now,
              similarityPct: parsedPct,
              passed: simStatus === 'APROBADO',
              observations: `Antecedente Compilatio enlazado (${prevCode})`,
            },
          ],
        };
      }

      const prevUnisil = cleanStr(linkedPrevious.unisilCode);
      const hasPrevTranslation = Boolean(prevUnisil) || Boolean(prevTransId);
      if (hasPrevTranslation && initialService !== 'TRADUCCION') {
        let resolvedFeeUsd =
          linkedPrevious.translationFeeUsd != null && !Number.isNaN(Number(linkedPrevious.translationFeeUsd))
            ? Number(linkedPrevious.translationFeeUsd)
            : undefined;
        if (resolvedFeeUsd === undefined && (prevTransId || prevUnisil)) {
          const { data: trRow } = prevTransId
            ? await admin.from('translation_orders').select('fee_usd').eq('id', prevTransId).maybeSingle()
            : await admin.from('translation_orders').select('fee_usd').eq('assignment_number', prevUnisil).maybeSingle();
          if (trRow?.fee_usd != null && !Number.isNaN(Number(trRow.fee_usd))) {
            resolvedFeeUsd = Number(trRow.fee_usd);
          }
        }
        newArticle.translationService = {
          active: true,
          status: 'FINALIZADA',
          requestedAt: now,
          serviceType: 'Traducción + Edición',
          unisilCode: prevUnisil || undefined,
          quotedAmountUSD: resolvedFeeUsd,
          wordCount:
            linkedPrevious.translationWordCount != null && !Number.isNaN(Number(linkedPrevious.translationWordCount))
              ? Number(linkedPrevious.translationWordCount)
              : undefined,
          policyAlerts: [],
          syncedToTranslationsModule: true,
        };
      }
    }

    if (initialService === 'SIMILITUD') {
      newArticle.similarityService = {
        active: true,
        status: 'SOLICITADO',
        requestedAt: now,
        currentAttempt: 1,
        latestPercentage: null,
        attempts: [
          {
            attemptNumber: 1,
            submittedAt: now,
            manuscriptUrl: cleanStr(body.manuscriptUrl) || undefined,
            manuscriptName: cleanStr(body.manuscriptName) || undefined,
            authorNotes: cleanStr(body.serviceNotes) || undefined,
          },
        ],
      };
      newArticle.auditTrail.unshift({
        id: crypto.randomUUID(),
        at: now,
        actorName: authorName,
        actorEmail: authorEmail,
        actorRole: 'Investigador',
        service: 'SIMILITUD',
        action: 'Solicitud de Revisión de Similitud radicada (Intento 1 de 3)',
      });
    } else if (initialService === 'TRADUCCION') {
      const translationAlerts = buildPolicyAlertsForService(newArticle, 'TRADUCCION');
      const discontinuedMatch = await findDiscontinuedScopusAuditMatch(
        admin,
        newArticle.issn,
        newArticle.journalName
      );
      if (discontinuedMatch) {
        const auditStatusLabel =
          discontinuedMatch.status === 'DESCONTINUADA_SCOPUS'
            ? 'DESCONTINUADA en Scopus'
            : 'NO INDEXADA en Scopus';
        const shieldAlert = `Alerta Escudo Anti-Pérdida (Traducción): La revista destino "${discontinuedMatch.official_title}" figura ${auditStatusLabel} (${discontinuedMatch.discontinued_date_label || 'sin cobertura activa'}). Verificar alcance antes de autorizar inversión ENAGO.`;
        if (!translationAlerts.includes(shieldAlert)) {
          translationAlerts.unshift(shieldAlert);
        }
      }
      if (body.translationRiskAccepted === true) {
        const respNote =
          'Declaración expresa del autor: confirmó solicitud de traducción bajo su responsabilidad para revista no indexada en Scopus / OJS institucional.';
        if (!translationAlerts.includes(respNote)) {
          translationAlerts.push(respNote);
        }
      }
      newArticle.translationService = {
        active: true,
        status: 'SOLICITADO',
        requestedAt: now,
        serviceType: body.translationServiceType || 'Traducción + Edición',
        manuscriptUrl: cleanStr(body.manuscriptUrl) || undefined,
        manuscriptName: cleanStr(body.manuscriptName) || undefined,
        authorNotes: cleanStr(body.serviceNotes) || undefined,
        policyAlerts: translationAlerts,
      };
      newArticle.auditTrail.unshift({
        id: crypto.randomUUID(),
        at: now,
        actorName: authorName,
        actorEmail: authorEmail,
        actorRole: 'Investigador',
        service: 'TRADUCCION',
        action: `Solicitud de ${newArticle.translationService.serviceType} radicada`,
      });
    } else if (initialService === 'APC') {
      newArticle.apcService = {
        active: true,
        status: 'SOLICITADO',
        requestedAt: now,
        beneficiaryPublisher: cleanStr(body.publisher) || journalName,
        invoiceNumber: cleanStr(body.invoiceNumber) || undefined,
        currency: cleanStr(body.currency) || 'USD',
        invoiceAmountOriginal: body.invoiceAmountOriginal ? Number(body.invoiceAmountOriginal) : null,
        acceptanceLetterUrl: cleanStr(body.acceptanceLetterUrl) || undefined,
        acceptanceLetterName: cleanStr(body.acceptanceLetterName) || undefined,
        invoiceFileUrl: cleanStr(body.invoiceFileUrl) || undefined,
        invoiceFileName: cleanStr(body.invoiceFileName) || undefined,
        pg01TransferFileUrl: cleanStr(body.pg01TransferFileUrl) || undefined,
        pg01TransferFileName: cleanStr(body.pg01TransferFileName) || undefined,
        authorNotes: cleanStr(body.serviceNotes) || undefined,
        policyAlerts: buildPolicyAlertsForService(newArticle, 'APC'),
      };
      newArticle.auditTrail.unshift({
        id: crypto.randomUUID(),
        at: now,
        actorName: authorName,
        actorEmail: authorEmail,
        actorRole: 'Investigador',
        service: 'APC',
        action: 'Solicitud de Pago APC radicada con soportes iniciales',
      });
    } else if (initialService === 'REPORTE_METRIK') {
      newArticle.publicationReport = {
        active: true,
        status: 'RECIBIDA',
        reportedAt: now,
        articleStage: body.articleStage || 'PUBLICADO',
        publicationYear: body.publicationYear ? Number(body.publicationYear) : currentYear,
        publicationMonth: cleanStr(body.publicationMonth),
        volume: cleanStr(body.volume),
        doi: cleanStr(body.doi),
        publicUrl: cleanStr(body.publicUrl),
        eidScopus: cleanStr(body.eidScopus),
        bongaRepositoryUrl: cleanStr(body.bongaRepositoryUrl),
        publishedPdfUrl: cleanStr(body.publishedPdfUrl) || undefined,
        publishedPdfName: cleanStr(body.publishedPdfName) || undefined,
        observations: cleanStr(body.serviceNotes),
      };
      newArticle.auditTrail.unshift({
        id: crypto.randomUUID(),
        at: now,
        actorName: authorName,
        actorEmail: authorEmail,
        actorRole: 'Investigador',
        service: 'REPORTE_METRIK',
        action: `Notificación de producción científica radicada (${newArticle.publicationReport.articleStage})`,
      });
    }

    const savedArticle = recomputeArticleCosts(newArticle);
    store.lastSequence = nextSeq;
    store.articles.unshift(savedArticle);
    await saveArticlesStore(store, authorEmail);

    if (savedArticle.assignedProfessionalEmail) {
      const createdServiceLabel = initialService || 'EXPEDIENTE';
      const createdNotes = cleanStr(body.serviceNotes);
      await emitInstitutionalNotification({
        recipientEmail: savedArticle.assignedProfessionalEmail,
        category: resolvePortalServiceNotificationCategory(createdServiceLabel),
        severity: 'info',
        title: `Nueva solicitud docente (${createdServiceLabel}) — ${savedArticle.articleCode}`,
        message: `${savedArticle.authorName} radicó el expediente "${savedArticle.title}" (${savedArticle.faculty}).${
          createdNotes ? ` Notas del investigador: ${createdNotes}` : ''
        }`,
        actionUrl: '/articulos',
        entityCode: savedArticle.articleCode,
        actorName: savedArticle.authorName,
        actorEmail: savedArticle.authorEmail,
      });
    }

    if (linkedPrevious && (linkedPrevious.unisilCode || linkedPrevious.transId)) {
      await linkTranslationOrderBestEffort(admin, savedArticle.id, [
        linkedPrevious.transId,
        linkedPrevious.unisilCode,
        savedArticle.transId,
        savedArticle.translationService?.unisilCode,
      ]);
    }

    return Response.json({
      ok: true,
      article: canSeeMoney ? savedArticle : sanitizeScientificArticleFinancials(savedArticle),
    });
  }

  // B3: Activate or update a service on an EXISTING article (Zero Redundant Data!)
  if (action === 'activate_or_update_service') {
    const articleId = cleanStr(body.articleId);
    const idx = store.articles.findIndex((a) => a.id === articleId);
    if (idx === -1) {
      return Response.json({ error: 'Expediente de artículo no encontrado.' }, { status: 404 });
    }
    const art = store.articles[idx];
    const service = cleanStr(body.service).toUpperCase();

    if (
      service === 'SIMILITUD' &&
      isTerminalRejectedServiceStatus('SIMILITUD', art.similarityService?.status)
    ) {
      return NextResponse.json(
        {
          error:
            'Esta solicitud de similitud cuenta con cierre definitivo. Contacta a tu profesional enlace de Publicaciones si requieres orientación.',
        },
        { status: 400 }
      );
    }
    if (
      service === 'TRADUCCION' &&
      isTerminalRejectedServiceStatus('TRADUCCION', art.translationService?.status)
    ) {
      return NextResponse.json(
        {
          error:
            'Esta solicitud de traducción fue rechazada definitivamente y no puede reactivarse automáticamente sin revisión del Departamento de Publicaciones.',
        },
        { status: 400 }
      );
    }
    if (
      service === 'APC' &&
      isTerminalRejectedServiceStatus('APC', art.apcService?.status)
    ) {
      return NextResponse.json(
        {
          error:
            'Esta solicitud de pago APC fue rechazada definitivamente y no puede reactivarse automáticamente. Contacta al Departamento de Publicaciones si requieres orientación.',
        },
        { status: 400 }
      );
    }

    // Optional bilingual title & destination journal updates before service evaluation
    const incomingTitle = cleanStr(body.title);
    const incomingLanguage = cleanStr(body.language);
    const incomingJournal = cleanStr(body.journalName);
    const incomingPublisher = cleanStr(body.publisher);
    const incomingIssn = cleanStr(body.issn);
    const incomingJournalUrl = cleanStr(body.journalUrl);
    const incomingQuartile = normalizeIncomingQuartile(body.quartile);

    if (service === 'APC' || body.requestApc === true) {
      const checkIssn = incomingIssn || cleanStr(art.issn);
      const checkJournal = incomingJournal || cleanStr(art.journalName);
      const match = await findDiscontinuedScopusAuditMatch(admin, checkIssn, checkJournal);
      if (match) {
        return NextResponse.json(
          {
            error: `No es posible radicar solicitud de Pago APC para "${match.official_title}": esta revista figura descontinuada o sin cobertura activa en Scopus (${match.discontinued_date_label || 'cobertura cerrada'}). Por favor evalúa una revista vigente en /verificar-revista.`,
          },
          { status: 400 }
        );
      }
    }

    const previousLanguage = art.language;
    if (incomingLanguage && VALID_ARTICLE_LANGUAGES.has(incomingLanguage as ScientificArticle['language'])) {
      art.language = incomingLanguage as ScientificArticle['language'];
    }
    if (incomingTitle && normKey(incomingTitle) !== normKey(art.title)) {
      const previousTitle = art.title;
      art.originalTitle = art.originalTitle || previousTitle;
      if (!Array.isArray(art.titleHistory)) {
        art.titleHistory = [
          {
            title: previousTitle,
            language: previousLanguage,
            service: 'ORIGINAL',
            changedAt: art.createdAt || now,
          },
        ];
      }
      art.titleHistory.push({
        title: incomingTitle,
        language: art.language,
        service: service || 'EXPEDIENTE',
        changedAt: now,
      });
      art.auditTrail.unshift({
        id: crypto.randomUUID(),
        at: now,
        actorName: art.authorName,
        actorEmail: art.authorEmail,
        actorRole: 'Investigador',
        service: 'EXPEDIENTE',
        action: `Actualización de título del manuscrito: "${previousTitle}" -> "${incomingTitle}"`,
      });
      art.title = incomingTitle;
    }
    if (incomingJournal) {
      art.journalName = incomingJournal;
    }
    if (body.publisher !== undefined && incomingPublisher) {
      art.publisher = incomingPublisher;
    }
    if (body.issn !== undefined && incomingIssn) {
      art.issn = incomingIssn;
    }
    if (
      body.journalUrl !== undefined &&
      (incomingJournalUrl || service === 'APC' || service === 'TRADUCCION')
    ) {
      art.journalUrl = incomingJournalUrl;
    }
    if (incomingQuartile) {
      art.quartile = incomingQuartile;
    }

    let wasSubsanacion = false;
    const subsanacionDetail = cleanStr(body.authorNotes || body.observations) || undefined;

    if (service === 'REVISTA') {
      const answers = body.answers || {};
      const evalRes = evaluateJournalSuitability(answers, art.publisher, art.quartile);
      art.predatoryCheck = {
        completed: Object.keys(answers).length >= 15,
        completedAt: now,
        evaluatedBy: art.authorName,
        responsibilityAccepted: Boolean(body.responsibilityAccepted),
        answers,
        verdict: evalRes.verdict,
        favorableCount: evalRes.favorableCount,
        criticalFailures: evalRes.criticalFailures,
        warnings: evalRes.warnings,
        notes: cleanStr(body.notes),
      };
      if (art.apcService?.active) {
        art.apcService.policyAlerts = buildPolicyAlertsForService(art, 'APC');
      }
      art.auditTrail.unshift({
        id: crypto.randomUUID(),
        at: now,
        actorName: art.authorName,
        actorEmail: art.authorEmail,
        actorRole: 'Investigador',
        service: 'REVISTA',
        action: `Lista de Verificación de Revista completada: ${evalRes.verdict}`,
      });
    } else if (service === 'SIMILITUD') {
      const prevSimStatus = art.similarityService?.status;
      wasSubsanacion =
        prevSimStatus === 'REQUIERE_AJUSTES' || prevSimStatus === 'DEVUELTO_FORMAL';

      if (
        prevSimStatus === 'DEVUELTO_FORMAL' &&
        Array.isArray(art.similarityService?.attempts) &&
        art.similarityService.attempts.length > 0
      ) {
        const pendingLast =
          art.similarityService.attempts[art.similarityService.attempts.length - 1];
        if (
          !pendingLast.reviewedAt &&
          (pendingLast.similarityPct === undefined || pendingLast.similarityPct === null)
        ) {
          art.similarityService.attempts.pop();
        }
      }

      const nextAttemptNum = (art.similarityService?.attempts?.length || 0) + 1;
      if (nextAttemptNum > 3) {
        return Response.json(
          { error: 'Este artículo ya alcanzó el límite institucional de 3 intentos de revisión de similitud.' },
          { status: 400 }
        );
      }

      if (prevSimStatus === 'DEVUELTO_FORMAL' && art.similarityService?.formalReturn) {
        const fr = art.similarityService.formalReturn;
        art.similarityService.decisionHistory = pushDecisionHistory(
          art.similarityService.decisionHistory,
          {
            stage: 'Revisión Formal Publicaciones',
            decidedBy: fr.returnedBy,
            decidedByEmail: fr.returnedByEmail,
            decidedAt: fr.returnedAt,
            disposition: fr.disposition,
            comments: fr.comments,
          }
        );
        art.similarityService.formalReturn = undefined;
      }

      art.similarityService.active = true;
      art.similarityService.requestedAt = art.similarityService.requestedAt || now;
      art.similarityService.currentAttempt = nextAttemptNum;
      art.similarityService.status = 'SOLICITADO';
      art.similarityService.attempts.push({
        attemptNumber: nextAttemptNum as 1 | 2 | 3,
        submittedAt: now,
        manuscriptUrl: cleanStr(body.manuscriptUrl) || undefined,
        manuscriptName: cleanStr(body.manuscriptName) || undefined,
        authorNotes: cleanStr(body.authorNotes) || undefined,
      });
      art.auditTrail.unshift({
        id: crypto.randomUUID(),
        at: now,
        actorName: art.authorName,
        actorEmail: art.authorEmail,
        actorRole: 'Investigador',
        service: 'SIMILITUD',
        action: wasSubsanacion
          ? `Subsanación enviada por el investigador para ${service}`
          : `Manuscrito enviado para Revisión de Similitud (Intento ${nextAttemptNum} de 3)`,
        detail: subsanacionDetail,
      });
    } else if (service === 'TRADUCCION') {
      wasSubsanacion = art.translationService?.status === 'DEVUELTA_CORRECCION';
      let nextTransHistory = art.translationService?.decisionHistory;

      if (wasSubsanacion) {
        if (
          art.translationService?.publicationsReview &&
          !art.translationService.publicationsReview.approved
        ) {
          const pr = art.translationService.publicationsReview;
          nextTransHistory = pushDecisionHistory(nextTransHistory, {
            stage: 'Departamento de Publicaciones',
            decidedBy: pr.reviewedBy,
            decidedByEmail: pr.reviewedByEmail,
            decidedAt: pr.reviewedAt,
            disposition: pr.disposition || 'DEVUELTA_CORRECCION',
            comments: pr.comments,
          });
        }
        if (
          art.translationService?.directorDecision &&
          !art.translationService.directorDecision.approved
        ) {
          const dd = art.translationService.directorDecision;
          nextTransHistory = pushDecisionHistory(nextTransHistory, {
            stage: 'Dirección de Investigación',
            decidedBy: dd.decidedBy,
            decidedByEmail: dd.decidedByEmail,
            decidedAt: dd.decidedAt,
            disposition: dd.disposition || 'DEVUELTA_CORRECCION',
            comments: dd.comments,
          });
        }
      }

      const translationAlerts = buildPolicyAlertsForService(art, 'TRADUCCION');
      const discontinuedMatch = await findDiscontinuedScopusAuditMatch(
        admin,
        art.issn,
        art.journalName
      );
      if (discontinuedMatch) {
        const auditStatusLabel =
          discontinuedMatch.status === 'DESCONTINUADA_SCOPUS'
            ? 'DESCONTINUADA en Scopus'
            : 'NO INDEXADA en Scopus';
        const shieldAlert = `Alerta Escudo Anti-Pérdida (Traducción): La revista destino "${discontinuedMatch.official_title}" figura ${auditStatusLabel} (${discontinuedMatch.discontinued_date_label || 'sin cobertura activa'}). Verificar alcance antes de autorizar inversión ENAGO.`;
        if (!translationAlerts.includes(shieldAlert)) {
          translationAlerts.unshift(shieldAlert);
        }
      }
      if (body.translationRiskAccepted === true) {
        const respNote =
          'Declaración expresa del autor: confirmó solicitud de traducción bajo su responsabilidad para revista no indexada en Scopus / OJS institucional.';
        if (!translationAlerts.includes(respNote)) {
          translationAlerts.push(respNote);
        }
      }
      art.translationService = {
        ...art.translationService,
        active: true,
        status: 'SOLICITADO',
        requestedAt: art.translationService?.requestedAt || now,
        serviceType: body.serviceType || art.translationService?.serviceType || 'Traducción + Edición',
        manuscriptUrl: cleanStr(body.manuscriptUrl) || art.translationService?.manuscriptUrl,
        manuscriptName: cleanStr(body.manuscriptName) || art.translationService?.manuscriptName,
        authorNotes: cleanStr(body.authorNotes) || art.translationService?.authorNotes,
        policyAlerts: translationAlerts,
        ...(wasSubsanacion
          ? {
              publicationsReview: undefined,
              directorDecision: undefined,
              decisionHistory: nextTransHistory,
            }
          : {}),
      };
      art.auditTrail.unshift({
        id: crypto.randomUUID(),
        at: now,
        actorName: art.authorName,
        actorEmail: art.authorEmail,
        actorRole: 'Investigador',
        service: 'TRADUCCION',
        action: wasSubsanacion
          ? `Subsanación enviada por el investigador para ${service}`
          : `Solicitud de Traducción / Revisión de idioma (${art.translationService.serviceType}) radicada sobre ${art.articleCode}`,
        detail: subsanacionDetail,
      });
    } else if (service === 'APC') {
      wasSubsanacion = art.apcService?.status === 'DEVUELTO_CORRECCION';
      let nextApcHistory = art.apcService?.decisionHistory;

      if (wasSubsanacion) {
        if (art.apcService?.publicationsReview && !art.apcService.publicationsReview.approved) {
          const pr = art.apcService.publicationsReview;
          nextApcHistory = pushDecisionHistory(nextApcHistory, {
            stage: 'Departamento de Publicaciones',
            decidedBy: pr.reviewedBy,
            decidedByEmail: pr.reviewedByEmail,
            decidedAt: pr.reviewedAt,
            disposition: pr.disposition || 'DEVUELTO_CORRECCION',
            comments: pr.comments,
          });
        }
        if (art.apcService?.projectsReview && !art.apcService.projectsReview.bankVerified) {
          const proj = art.apcService.projectsReview;
          nextApcHistory = pushDecisionHistory(nextApcHistory, {
            stage: 'Coordinación de Proyectos',
            decidedBy: proj.reviewedBy,
            decidedByEmail: proj.reviewedByEmail,
            decidedAt: proj.reviewedAt,
            disposition: proj.disposition || 'DEVUELTO_CORRECCION',
            comments: proj.comments,
          });
        }
        if (art.apcService?.directorVoBo && !art.apcService.directorVoBo.approved) {
          const dv = art.apcService.directorVoBo;
          nextApcHistory = pushDecisionHistory(nextApcHistory, {
            stage: 'Dirección de Investigación',
            decidedBy: dv.decidedBy,
            decidedByEmail: dv.decidedByEmail,
            decidedAt: dv.decidedAt,
            disposition: dv.disposition || 'DEVUELTO_CORRECCION',
            comments: dv.comments,
          });
        }
        if (art.apcService?.vicerrectoriaAuth && !art.apcService.vicerrectoriaAuth.authorized) {
          const va = art.apcService.vicerrectoriaAuth;
          nextApcHistory = pushDecisionHistory(nextApcHistory, {
            stage: 'Vicerrectoría de Investigación',
            decidedBy: va.decidedBy,
            decidedByEmail: va.decidedByEmail,
            decidedAt: va.decidedAt,
            disposition: va.disposition || 'DEVUELTO_CORRECCION',
            comments: va.comments,
          });
        }
      }

      art.apcService = {
        ...art.apcService,
        active: true,
        status: 'SOLICITADO',
        requestedAt: art.apcService?.requestedAt || now,
        beneficiaryPublisher: cleanStr(body.beneficiaryPublisher) || art.publisher || art.journalName,
        invoiceNumber: cleanStr(body.invoiceNumber) || art.apcService?.invoiceNumber,
        currency: cleanStr(body.currency) || art.apcService?.currency || 'USD',
        invoiceAmountOriginal:
          body.invoiceAmountOriginal !== undefined && body.invoiceAmountOriginal !== ''
            ? Number(body.invoiceAmountOriginal)
            : art.apcService?.invoiceAmountOriginal,
        acceptanceLetterUrl: cleanStr(body.acceptanceLetterUrl) || art.apcService?.acceptanceLetterUrl,
        acceptanceLetterName: cleanStr(body.acceptanceLetterName) || art.apcService?.acceptanceLetterName,
        invoiceFileUrl: cleanStr(body.invoiceFileUrl) || art.apcService?.invoiceFileUrl,
        invoiceFileName: cleanStr(body.invoiceFileName) || art.apcService?.invoiceFileName,
        pg01TransferFileUrl: cleanStr(body.pg01TransferFileUrl) || art.apcService?.pg01TransferFileUrl,
        pg01TransferFileName: cleanStr(body.pg01TransferFileName) || art.apcService?.pg01TransferFileName,
        authorNotes: cleanStr(body.authorNotes) || art.apcService?.authorNotes,
        policyAlerts: buildPolicyAlertsForService(art, 'APC'),
        ...(wasSubsanacion
          ? {
              publicationsReview: undefined,
              projectsReview: undefined,
              directorVoBo: undefined,
              vicerrectoriaAuth: undefined,
              decisionHistory: nextApcHistory,
            }
          : {}),
      };
      art.auditTrail.unshift({
        id: crypto.randomUUID(),
        at: now,
        actorName: art.authorName,
        actorEmail: art.authorEmail,
        actorRole: 'Investigador',
        service: 'APC',
        action: wasSubsanacion
          ? `Subsanación enviada por el investigador para ${service}`
          : `Solicitud de Pago APC radicada sobre ${art.articleCode}`,
        detail: subsanacionDetail,
      });
    } else if (service === 'REPORTE_METRIK') {
      wasSubsanacion = art.publicationReport?.status === 'OBSERVADA';
      let nextRepHistory = art.publicationReport?.decisionHistory;
      if (wasSubsanacion && art.publicationReport?.observations) {
        nextRepHistory = pushDecisionHistory(nextRepHistory, {
          stage: 'Validación Bibliométrica Publicaciones',
          decidedBy:
            art.publicationReport.validatedBy ||
            art.assignedProfessionalName ||
            'Departamento de Publicaciones',
          decidedByEmail:
            art.publicationReport.validatedByEmail || art.assignedProfessionalEmail || '',
          decidedAt: art.publicationReport.validatedAt || art.updatedAt || now,
          disposition: 'OBSERVADA',
          comments: art.publicationReport.observations,
        });
      }

      art.publicationReport = {
        ...art.publicationReport,
        active: true,
        status: 'RECIBIDA',
        reportedAt: now,
        articleStage: body.articleStage || 'PUBLICADO',
        publicationYear: body.publicationYear ? Number(body.publicationYear) : art.year,
        publicationMonth: cleanStr(body.publicationMonth) || art.publicationReport?.publicationMonth,
        volume: cleanStr(body.volume) || art.publicationReport?.volume,
        issue: cleanStr(body.issue) || art.publicationReport?.issue,
        pages: cleanStr(body.pages) || art.publicationReport?.pages,
        doi: cleanStr(body.doi) || art.publicationReport?.doi,
        publicUrl: cleanStr(body.publicUrl) || art.publicationReport?.publicUrl,
        eidScopus: cleanStr(body.eidScopus) || art.publicationReport?.eidScopus,
        bongaRepositoryUrl: cleanStr(body.bongaRepositoryUrl) || art.publicationReport?.bongaRepositoryUrl,
        publishedPdfUrl: cleanStr(body.publishedPdfUrl) || art.publicationReport?.publishedPdfUrl,
        publishedPdfName: cleanStr(body.publishedPdfName) || art.publicationReport?.publishedPdfName,
        observations: cleanStr(body.observations) || art.publicationReport?.observations,
        ...(wasSubsanacion ? { decisionHistory: nextRepHistory } : {}),
      };
      if (body.issn) art.issn = cleanStr(body.issn);
      if (incomingQuartile) art.quartile = incomingQuartile;
      art.auditTrail.unshift({
        id: crypto.randomUUID(),
        at: now,
        actorName: art.authorName,
        actorEmail: art.authorEmail,
        actorRole: 'Investigador',
        service: 'REPORTE_METRIK',
        action: wasSubsanacion
          ? `Subsanación enviada por el investigador para ${service}`
          : `Notificación de publicación actualizada (${art.publicationReport.articleStage})`,
        detail: subsanacionDetail,
      });
    } else {
      return Response.json({ error: 'Servicio no reconocido.' }, { status: 400 });
    }

    art.updatedAt = now;
    store.articles[idx] = recomputeArticleCosts(art);
    await saveArticlesStore(store, art.authorEmail);

    const portalNotes = cleanStr(body.authorNotes || body.observations || body.notes);
    const notifTitle = `${wasSubsanacion ? 'Subsanación recibida' : 'Nueva solicitud docente'} (${service}) — ${art.articleCode}`;
    const notifMessage = `${art.authorName} registró ${
      wasSubsanacion ? 'subsanación' : 'solicitud'
    } en ${service} para "${art.title}".${portalNotes ? ` Notas del investigador: ${portalNotes}` : ''}`;
    const notifCategory = resolvePortalServiceNotificationCategory(service);
    const assignedMailLower = cleanStr(art.assignedProfessionalEmail).toLowerCase();

    if (assignedMailLower) {
      await emitInstitutionalNotification({
        recipientEmail: assignedMailLower,
        category: notifCategory,
        severity: 'info',
        title: notifTitle,
        message: notifMessage,
        actionUrl: '/articulos',
        entityCode: art.articleCode,
        actorName: art.authorName,
        actorEmail: art.authorEmail,
      });
    }

    const assignedTeamMember = assignedMailLower
      ? resolveCanonicalTeamMember(assignedMailLower)
      : null;

    if (
      wasSubsanacion &&
      (service === 'APC' || service === 'TRADUCCION') &&
      assignedTeamMember?.appRole !== 'coord_proyectos'
    ) {
      await emitInstitutionalNotification({
        recipientRole: 'coord_proyectos',
        category: notifCategory,
        severity: 'info',
        title: notifTitle,
        message: notifMessage,
        actionUrl: '/articulos',
        entityCode: art.articleCode,
        actorName: art.authorName,
        actorEmail: art.authorEmail,
      });
    }

    if (art.transId || art.translationService?.unisilCode) {
      await linkTranslationOrderBestEffort(admin, art.id, [
        art.transId,
        art.translationService?.unisilCode,
      ]);
    }

    return Response.json({
      ok: true,
      article: canSeeMoney
        ? store.articles[idx]
        : sanitizeScientificArticleFinancials(store.articles[idx]),
    });
  }

  return Response.json({ error: 'Acción no válida.' }, { status: 400 });
}
