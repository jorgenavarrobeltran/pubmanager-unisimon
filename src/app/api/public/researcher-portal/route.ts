import { NextRequest } from 'next/server';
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
  normalizeCanonicalFaculty,
  recomputeArticleCosts,
  resolveAssignedProfessional,
  type ScientificArticle,
} from '@/lib/articlesTypesAndConstants';

function cleanStr(v: unknown): string {
  return String(v ?? '').trim();
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const docId = cleanStr(url.searchParams.get('doc_id')).replace(/\D/g, '');
  const email = cleanStr(url.searchParams.get('email')).toLowerCase();
  const code = cleanStr(url.searchParams.get('code')).toUpperCase();

  const admin = getArticlesServiceClient();
  const store = await loadArticlesStore();

  // Case 1: Quick tracking lookup by article code ART-2026-XXXX
  if (code) {
    const found = store.articles.filter((a) => a.articleCode.toUpperCase() === code);
    return Response.json({ researcher: null, articles: found });
  }

  if (!docId && !email) {
    return Response.json({ error: 'Ingrese su número de cédula o correo @unisimon.edu.co.' }, { status: 400 });
  }

  // Query researchers table (334 official researchers)
  let researcherRow: any = null;
  if (docId) {
    const { data } = await admin.from('researchers').select('*').eq('doc_id', docId).maybeSingle();
    if (data) researcherRow = data;
  }
  if (!researcherRow && email) {
    const { data } = await admin.from('researchers').select('*').ilike('email', email).maybeSingle();
    if (data) researcherRow = data;
  }

  // Enrich research group from mentoring_sessions if available
  let groupCode = '';
  let groupName = '';
  if (researcherRow?.id) {
    const { data: ms } = await admin
      .from('mentoring_sessions')
      .select('group_code, group_name')
      .eq('researcher_id', researcherRow.id)
      .not('group_name', 'is', null)
      .limit(1)
      .maybeSingle();
    if (ms) {
      groupCode = ms.group_code || '';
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
    : 'Facultad de Ciencias de la Salud';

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
        faculty: 'Facultad de Ciencias de la Salud',
        program: '',
        mincienciasCategory: '',
        groupCode: '',
        groupName: '',
        assignedProfessionalName: assigned.professionalName,
        assignedProfessionalEmail: assigned.professionalEmail,
        assignedArea: assigned.assignedArea,
      };

  const targetDoc = researcherProfile.docId;
  const targetMail = researcherProfile.email;
  const myArticles = store.articles.filter(
    (a) =>
      (targetDoc && a.docId === targetDoc) ||
      (targetMail && a.authorEmail.toLowerCase() === targetMail)
  );

  return Response.json({
    researcher: researcherProfile,
    articles: myArticles,
    groups: allGroups || [],
  });
}

export async function POST(request: NextRequest) {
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
    } catch (e: any) {
      return Response.json({ error: e.message || 'Error al subir archivo' }, { status: 500 });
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
            'Este correo ya cuenta con un perfil activo en PubManager. Use la pestaña "Iniciar Sesión con Clave" o recupere su acceso con el administrador.',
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
      language: body.language || 'Inglés',
      journalName,
      publisher: cleanStr(body.publisher),
      issn: cleanStr(body.issn),
      journalCountry: cleanStr(body.journalCountry),
      journalUrl: cleanStr(body.journalUrl),
      indexing: body.indexing || 'Scopus',
      quartile: body.quartile || 'Q1',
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
    const initialService = cleanStr(body.initialService);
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
      newArticle.translationService = {
        active: true,
        status: 'SOLICITADO',
        requestedAt: now,
        serviceType: body.translationServiceType || 'Traducción + Edición',
        manuscriptUrl: cleanStr(body.manuscriptUrl) || undefined,
        manuscriptName: cleanStr(body.manuscriptName) || undefined,
        authorNotes: cleanStr(body.serviceNotes) || undefined,
        policyAlerts: buildPolicyAlertsForService(newArticle, 'TRADUCCION'),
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

    store.lastSequence = nextSeq;
    store.articles.unshift(recomputeArticleCosts(newArticle));
    await saveArticlesStore(store, authorEmail);

    return Response.json({ ok: true, article: newArticle });
  }

  // B3: Activate or update a service on an EXISTING article (Zero Redundant Data!)
  if (action === 'activate_or_update_service') {
    const articleId = cleanStr(body.articleId);
    const idx = store.articles.findIndex((a) => a.id === articleId);
    if (idx === -1) {
      return Response.json({ error: 'Expediente de artículo no encontrado.' }, { status: 404 });
    }
    const art = store.articles[idx];
    const service = cleanStr(body.service);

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
      const nextAttemptNum = (art.similarityService?.attempts?.length || 0) + 1;
      if (nextAttemptNum > 3) {
        return Response.json(
          { error: 'Este artículo ya alcanzó el límite institucional de 3 intentos de revisión de similitud.' },
          { status: 400 }
        );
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
        action: `Manuscrito enviado para Revisión de Similitud (Intento ${nextAttemptNum} de 3)`,
      });
    } else if (service === 'TRADUCCION') {
      art.translationService = {
        ...art.translationService,
        active: true,
        status: 'SOLICITADO',
        requestedAt: art.translationService?.requestedAt || now,
        serviceType: body.serviceType || art.translationService?.serviceType || 'Traducción + Edición',
        manuscriptUrl: cleanStr(body.manuscriptUrl) || art.translationService?.manuscriptUrl,
        manuscriptName: cleanStr(body.manuscriptName) || art.translationService?.manuscriptName,
        authorNotes: cleanStr(body.authorNotes) || art.translationService?.authorNotes,
        policyAlerts: buildPolicyAlertsForService(art, 'TRADUCCION'),
      };
      art.auditTrail.unshift({
        id: crypto.randomUUID(),
        at: now,
        actorName: art.authorName,
        actorEmail: art.authorEmail,
        actorRole: 'Investigador',
        service: 'TRADUCCION',
        action: `Solicitud de Traducción / Revisión de idioma (${art.translationService.serviceType}) radicada sobre ${art.articleCode}`,
      });
    } else if (service === 'APC') {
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
      };
      art.auditTrail.unshift({
        id: crypto.randomUUID(),
        at: now,
        actorName: art.authorName,
        actorEmail: art.authorEmail,
        actorRole: 'Investigador',
        service: 'APC',
        action: `Solicitud de Pago APC radicada sobre ${art.articleCode}`,
      });
    } else if (service === 'REPORTE_METRIK') {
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
      };
      if (body.issn) art.issn = cleanStr(body.issn);
      if (body.quartile) art.quartile = body.quartile;
      art.auditTrail.unshift({
        id: crypto.randomUUID(),
        at: now,
        actorName: art.authorName,
        actorEmail: art.authorEmail,
        actorRole: 'Investigador',
        service: 'REPORTE_METRIK',
        action: `Notificación de publicación actualizada (${art.publicationReport.articleStage})`,
      });
    } else {
      return Response.json({ error: 'Servicio no reconocido.' }, { status: 400 });
    }

    art.updatedAt = now;
    store.articles[idx] = recomputeArticleCosts(art);
    await saveArticlesStore(store, art.authorEmail);

    return Response.json({ ok: true, article: store.articles[idx] });
  }

  return Response.json({ error: 'Acción no válida.' }, { status: 400 });
}
