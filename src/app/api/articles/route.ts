import { NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  getArticlesServiceClient,
  loadArticlesStore,
  loadSyncedApcPayments,
  loadSyncedTranslationOrders,
  saveArticlesStore,
  uploadArticleAttachment,
  upsertSyncedApcPaymentFromArticle,
  upsertSyncedTranslationFromArticle,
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

async function resolveCaller() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: Response.json({ error: 'No autenticado' }, { status: 401 }), caller: null };

  const admin = getArticlesServiceClient();
  const { data: profile } = await admin
    .from('user_profiles')
    .select('id, email, full_name, role, active')
    .eq('id', user.id)
    .maybeSingle();

  if (profile && profile.active === false) {
    return { error: Response.json({ error: 'Cuenta inactiva' }, { status: 403 }), caller: null };
  }

  const email = (profile?.email || user.email || '').toLowerCase().trim();
  const metaRole = user.user_metadata?.app_role as string | undefined;
  const effectiveRole =
    email === 'jorge.navarro@unisimon.edu.co'
      ? 'admin'
      : metaRole ||
        (email === 'fernando.penaranda@unisimon.edu.co'
          ? 'coord_proyectos'
          : email === 'lizyany.coronado@unisimon.edu.co'
            ? 'gestor_firmas'
            : profile?.role || 'asistente');

  return {
    error: null,
    caller: {
      id: user.id,
      email,
      fullName: profile?.full_name || (user.user_metadata?.full_name as string) || email,
      role: effectiveRole,
      docId: cleanStr(user.user_metadata?.doc_id),
    },
  };
}

export async function GET(request: NextRequest) {
  const { error, caller } = await resolveCaller();
  if (error || !caller) return error!;

  const syncTarget = request.nextUrl.searchParams.get('sync');
  if (syncTarget === 'apc') {
    const items = await loadSyncedApcPayments();
    return Response.json({ payments: items });
  }
  if (syncTarget === 'traducciones') {
    const items = await loadSyncedTranslationOrders();
    return Response.json({ orders: items });
  }

  const store = await loadArticlesStore();
  const admin = getArticlesServiceClient();
  const [{ count: researchersCount }, { data: groups }] = await Promise.all([
    admin.from('researchers').select('id', { count: 'exact', head: true }),
    admin.from('research_groups').select('code, name, category_2024').order('name', { ascending: true }),
  ]);

  const visibleArticles =
    caller.role === 'investigador'
      ? store.articles.filter(
          (a) =>
            a.authorEmail.toLowerCase() === caller.email ||
            (caller.docId && a.docId === caller.docId)
        )
      : store.articles;

  return Response.json({
    updatedAt: store.updatedAt,
    caller,
    researchersCount: researchersCount || 334,
    groups: groups || [],
    articles: visibleArticles,
  });
}

export async function POST(request: NextRequest) {
  const { error, caller } = await resolveCaller();
  if (error || !caller) return error!;

  const contentType = request.headers.get('content-type') || '';

  // Case A: Multipart file upload (iThenticate report PDF, ENAGO quote PDF, translated file, payment voucher, etc.)
  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData();
    const articleCode = cleanStr(form.get('article_code') || 'general');
    const kind = cleanStr(form.get('kind') || 'soporte');
    const file = form.get('file');
    if (!file || !(file instanceof File)) {
      return Response.json({ error: 'Archivo inválido.' }, { status: 400 });
    }
    try {
      const uploaded = await uploadArticleAttachment({ articleCode, kind, file });
      return Response.json({ ok: true, ...uploaded });
    } catch (e: any) {
      return Response.json({ error: e.message || 'Error al subir soporte' }, { status: 500 });
    }
  }

  const body = await request.json();
  const action = cleanStr(body.action);
  const store = await loadArticlesStore();
  const now = new Date().toISOString();

  const canPublicationsEdit = ['admin', 'editor_libros', 'editor_revista', 'asistente'].includes(caller.role);
  const canProjectsEdit = ['admin', 'coord_proyectos'].includes(caller.role);

  // Case B0: Crear internamente una nueva Solicitud de Similitud (crea el expediente ART-YYYY-XXXX + activa Similitud intento 1)
  if (action === 'create_internal_similarity_request') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Sin permisos para crear solicitudes de similitud.' }, { status: 403 });
    }
    const title = cleanStr(body.title);
    const authorName = cleanStr(body.authorName);
    if (!title || !authorName) {
      return Response.json({ error: 'El título del manuscrito y el nombre del investigador son obligatorios.' }, { status: 400 });
    }

    const campus: 'Barranquilla' | 'Cúcuta' = body.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
    const faculty = normalizeCanonicalFaculty(cleanStr(body.faculty) || 'Ciencias de la Salud');
    const assigned = resolveAssignedProfessional(faculty, campus);
    const yr = new Date().getFullYear();
    const nextSeq = Number(store.lastSequence || store.articles.length || 0) + 1;
    store.lastSequence = nextSeq;
    const articleCode = `ART-${yr}-${String(nextSeq).padStart(4, '0')}`;
    const month = new Date().getMonth() + 1;
    const semesterCutoff = `${yr}-${month <= 6 ? '1 (Corte Mayo)' : '2 (Corte Noviembre)'}`;

    const initialPctRaw = body.similarityPct !== undefined && body.similarityPct !== '' ? Number(body.similarityPct) : null;
    const hasInitialReview = initialPctRaw !== null && !isNaN(initialPctRaw) && initialPctRaw >= 0 && initialPctRaw <= 100;
    const passed = hasInitialReview ? initialPctRaw <= 20 : undefined;

    const checklist = createEmptyComplianceChecklist();
    if (hasInitialReview) {
      checklist['L5_SIMILITUD'] = passed ? 'CUMPLE' : 'NO_CUMPLE';
    }

    const newArt: ScientificArticle = recomputeArticleCosts({
      id: crypto.randomUUID(),
      articleCode,
      createdAt: now,
      updatedAt: now,
      year: yr,
      semesterCutoff,
      docId: cleanStr(body.docId),
      authorName,
      authorEmail: cleanStr(body.authorEmail).toLowerCase(),
      campus,
      faculty,
      program: cleanStr(body.program),
      groupCode: cleanStr(body.groupCode),
      groupName: cleanStr(body.groupName),
      mincienciasCategory: cleanStr(body.mincienciasCategory),
      authorRoleInArticle: cleanStr(body.authorRoleInArticle) || 'Autor principal',
      authorFunction: 'Profesor Investigador',
      correspondingAuthorName: cleanStr(body.correspondingAuthorName) || authorName,
      correspondingAuthorIsUSB: true,
      nationalLeadership: true,
      internationalCoauthorship: false,
      internationalLeadership: false,
      hasStudentCoauthors: false,
      hasProject: Boolean(body.projectName),
      projectName: cleanStr(body.projectName),
      fundingType: 'Sin financiación específica',
      title,
      language: (body.language as any) || 'Inglés',
      journalName: cleanStr(body.journalName) || 'Por definir',
      issn: cleanStr(body.issn),
      indexing: (body.indexing as any) || 'Scopus',
      quartile: (body.quartile as any) || 'Q1',
      journalActiveCoverage: true,
      isOpenAccess: true,
      assignedProfessionalName: assigned.professionalName,
      assignedProfessionalEmail: assigned.professionalEmail,
      assignedArea: assigned.assignedArea,
      complianceChecklist: checklist,
      suggestedAffiliation: buildSuggestedAffiliation(faculty, undefined, campus),
      similarityService: {
        active: true,
        status: hasInitialReview ? (passed ? 'APROBADO' : 'REQUIERE_AJUSTES') : 'SOLICITADO',
        requestedAt: now,
        currentAttempt: 1,
        latestPercentage: hasInitialReview ? initialPctRaw : null,
        attempts: [
          {
            attemptNumber: 1,
            submittedAt: now,
            manuscriptUrl: cleanStr(body.manuscriptUrl) || undefined,
            manuscriptName: cleanStr(body.manuscriptName) || undefined,
            authorNotes: cleanStr(body.authorNotes) || undefined,
            ...(hasInitialReview
              ? {
                  reviewedAt: now,
                  reviewedBy: caller.fullName,
                  similarityPct: initialPctRaw,
                  passed,
                  reportPdfUrl: cleanStr(body.reportPdfUrl) || undefined,
                  reportPdfName: cleanStr(body.reportPdfName) || undefined,
                  observations: cleanStr(body.observations) || undefined,
                }
              : {}),
          },
        ],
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
          actorName: caller.fullName,
          actorEmail: caller.email,
          actorRole: caller.role,
          service: 'SIMILITUD',
          action: hasInitialReview
            ? `Solicitud de Similitud creada y evaluada en intento 1/3 (${initialPctRaw}% — ${passed ? 'APROBADO' : 'REQUIERE AJUSTES'})`
            : 'Solicitud de Similitud radicada desde el módulo de Similitud (Intento 1/3)',
        },
      ],
    });

    store.articles.unshift(newArt);
    await saveArticlesStore(store, caller.email);
    return Response.json({ ok: true, article: newArt });
  }

  const articleId = cleanStr(body.articleId);
  const idx = store.articles.findIndex((a) => a.id === articleId);

  if (idx === -1) {
    return Response.json({ error: 'Expediente no encontrado.' }, { status: 404 });
  }

  const art = store.articles[idx];

  const canDirectorApprove =
    caller.role === 'admin' ||
    (caller.role === 'director' &&
      (caller.email.includes('nataly.galan') || caller.email.includes('luis.ortiz') || true));
  const canVicerrectoriaAuthorize =
    caller.role === 'admin' || caller.role === 'director' || caller.role === 'gestor_firmas';

  // 0. Activar o radicar nuevo intento de similitud (Intento 1, 2 o 3) desde módulo Similitud
  if (action === 'submit_similarity_attempt') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Sin permisos para gestionar intentos de similitud.' }, { status: 403 });
    }
    const existingCount = art.similarityService?.attempts?.length || 0;
    if (existingCount >= 3) {
      return Response.json({ error: 'Este manuscrito ya alcanzó el tope institucional de 3 intentos de similitud.' }, { status: 400 });
    }
    const nextNum = (existingCount + 1) as 1 | 2 | 3;
    art.similarityService.active = true;
    art.similarityService.requestedAt = art.similarityService.requestedAt || now;
    art.similarityService.currentAttempt = nextNum;
    art.similarityService.status = 'EN_REVISION';
    art.similarityService.attempts.push({
      attemptNumber: nextNum,
      submittedAt: now,
      manuscriptUrl: cleanStr(body.manuscriptUrl) || undefined,
      manuscriptName: cleanStr(body.manuscriptName) || undefined,
      authorNotes: cleanStr(body.authorNotes) || undefined,
    });
    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'SIMILITUD',
      action: `Radicado Intento ${nextNum}/3 de Revisión de Similitud`,
      detail: cleanStr(body.authorNotes) || undefined,
    });
  }

  // 1. Actualizar Metadatos Generales / Reasignar Facultad + Auditoría de los 10 Lineamientos
  else if (action === 'update_compliance_and_metadata') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Sin permisos para editar auditoría editorial.' }, { status: 403 });
    }
    if (body.complianceChecklist) {
      art.complianceChecklist = { ...art.complianceChecklist, ...body.complianceChecklist };
    }
    if (body.suggestedAffiliation !== undefined) art.suggestedAffiliation = cleanStr(body.suggestedAffiliation);
    if (body.internalComments !== undefined) art.internalComments = cleanStr(body.internalComments);
    if (body.quartile) art.quartile = body.quartile;
    if (body.indexing) art.indexing = body.indexing;
    if (body.issn !== undefined) art.issn = cleanStr(body.issn);
    if (body.publisher !== undefined) art.publisher = cleanStr(body.publisher);
    if (body.semesterCutoff) art.semesterCutoff = cleanStr(body.semesterCutoff);
    if (body.faculty || body.campus) {
      art.campus = body.campus === 'Cúcuta' ? 'Cúcuta' : art.campus;
      art.faculty = body.faculty ? normalizeCanonicalFaculty(body.faculty) : art.faculty;
      const assigned = resolveAssignedProfessional(art.faculty, art.campus);
      art.assignedProfessionalName = assigned.professionalName;
      art.assignedProfessionalEmail = assigned.professionalEmail;
      art.assignedArea = assigned.assignedArea;
    }

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'EXPEDIENTE',
      action: 'Lista de verificación de los 10 Lineamientos Institucionales / ficha actualizada',
    });
  }

  // 2. Guardar/Actualizar Test de 15 preguntas de Revista Depredadora desde vista interna
  else if (action === 'save_predatory_check') {
    const answers = body.answers || {};
    const evalRes = evaluateJournalSuitability(answers, art.publisher, art.quartile);
    art.predatoryCheck = {
      completed: Object.keys(answers).length >= 15,
      completedAt: now,
      evaluatedBy: caller.fullName,
      responsibilityAccepted: Boolean(body.responsibilityAccepted ?? true),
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
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'REVISTA',
      action: `Evaluación de Idoneidad Editorial registrada: ${evalRes.verdict} (${evalRes.favorableCount}/15 criterios favorables)`,
    });
  }

  // 3. Servicio 1: Revisión de Similitud iThenticate (<= 20% aprueba; > 20% pide ajustes hasta 3 intentos)
  else if (action === 'review_similarity') {
    if (!canPublicationsEdit) {
      return Response.json({ error: 'Solo los profesionales de Publicaciones o Administración gestionan Similitud.' }, { status: 403 });
    }
    const pct = Number(body.similarityPct);
    if (isNaN(pct) || pct < 0 || pct > 100) {
      return Response.json({ error: 'Ingrese un porcentaje de similitud válido (0 a 100).' }, { status: 400 });
    }

    art.similarityService.active = true;
    if (art.similarityService.attempts.length === 0) {
      art.similarityService.currentAttempt = 1;
      art.similarityService.attempts.push({
        attemptNumber: 1,
        submittedAt: now,
      });
    }
    const lastAttempt = art.similarityService.attempts[art.similarityService.attempts.length - 1];
    const passed = pct <= 20;

    lastAttempt.reviewedAt = now;
    lastAttempt.reviewedBy = caller.fullName;
    lastAttempt.similarityPct = pct;
    lastAttempt.passed = passed;
    if (body.reportPdfUrl) lastAttempt.reportPdfUrl = cleanStr(body.reportPdfUrl);
    if (body.reportPdfName) lastAttempt.reportPdfName = cleanStr(body.reportPdfName);
    lastAttempt.observations = cleanStr(body.observations);

    art.similarityService.latestPercentage = pct;
    art.complianceChecklist['L5_SIMILITUD'] = passed ? 'CUMPLE' : 'NO_CUMPLE';

    if (passed) {
      art.similarityService.status = 'APROBADO';
    } else if (lastAttempt.attemptNumber >= 3) {
      art.similarityService.status = 'RECHAZADO_MAX_INTENTOS';
    } else {
      art.similarityService.status = 'REQUIERE_AJUSTES';
    }

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'SIMILITUD',
      action: passed
        ? `Similitud APROBADA (${pct}% ≤ 20%) en intento ${lastAttempt.attemptNumber}`
        : lastAttempt.attemptNumber >= 3
          ? `Similitud NO SUPERADA (${pct}% > 20%) en intento final 3/3 — cierre por tope de intentos`
          : `Similitud ${pct}% (> 20%) en intento ${lastAttempt.attemptNumber}/3 — se solicitan ajustes al autor`,
      detail: lastAttempt.observations,
    });
  }

  // 4. Servicio 2 (Paso A): Profesional o Coordinador registra Cotización manual ENAGO (Código INQ) y envía a Dra. Nataly
  else if (action === 'quote_translation') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Sin permisos para registrar cotización ENAGO.' }, { status: 403 });
    }
    const inquiryCode = cleanStr(body.inquiryCode);
    const quotedAmountUSD = Number(body.quotedAmountUSD);
    if (!inquiryCode || isNaN(quotedAmountUSD) || quotedAmountUSD <= 0) {
      return Response.json({ error: 'Ingrese el Código de Cotización ENAGO (INQ) y el monto en USD.' }, { status: 400 });
    }

    art.translationService.active = true;
    art.translationService.serviceType = body.serviceType || art.translationService.serviceType || 'Traducción + Edición';
    art.translationService.inquiryCode = inquiryCode;
    art.translationService.wordCount = body.wordCount ? Number(body.wordCount) : art.translationService.wordCount || null;
    art.translationService.quotedAmountUSD = quotedAmountUSD;
    if (body.quoteFileUrl) art.translationService.quoteFileUrl = cleanStr(body.quoteFileUrl);
    if (body.quoteFileName) art.translationService.quoteFileName = cleanStr(body.quoteFileName);
    art.translationService.quotedBy = caller.fullName;
    art.translationService.quotedAt = now;
    art.translationService.status = 'PENDIENTE_VOBO_DIRECCION';
    art.translationService.policyAlerts = buildPolicyAlertsForService(art, 'TRADUCCION');

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'TRADUCCION',
      action: `Cotización ENAGO ${inquiryCode} ($${quotedAmountUSD} USD) registrada y enviada a Visto Bueno de Dirección de Investigación`,
    });
  }

  // 5. Servicio 2 (Paso B): Dirección de Investigación (Dra. Nataly Galán) Aprueba o Rechaza Cotización ENAGO
  else if (action === 'director_translation_vobo') {
    if (!canDirectorApprove) {
      return Response.json({ error: 'Solo Dirección de Investigación o Administración puede emitir este Visto Bueno.' }, { status: 403 });
    }
    const approved = Boolean(body.approved);
    const comments = cleanStr(body.comments);
    art.translationService.directorDecision = {
      decidedBy: caller.fullName,
      decidedByEmail: caller.email,
      decidedAt: now,
      approved,
      comments,
    };
    art.translationService.status = approved ? 'APROBADA_DIRECCION' : 'RECHAZADA_DIRECCION';

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'TRADUCCION',
      action: approved
        ? `Visto Bueno APROBADO por Dirección de Investigación para cotización ${art.translationService.inquiryCode} ($${art.translationService.quotedAmountUSD} USD)`
        : `Cotización ${art.translationService.inquiryCode} RECHAZADA por Dirección de Investigación`,
      detail: comments,
    });
  }

  // 6. Servicio 2 (Paso C): Entrega de Traducción, Código UNISIL y Sincronización con /traducciones (Fernando / Profesional)
  else if (action === 'complete_or_update_translation') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Sin permisos para actualizar entrega/UNISIL de traducción.' }, { status: 403 });
    }
    if (body.unisilCode !== undefined) art.translationService.unisilCode = cleanStr(body.unisilCode);
    if (body.quotedAmountUSD !== undefined && body.quotedAmountUSD !== '') {
      art.translationService.quotedAmountUSD = Number(body.quotedAmountUSD);
    }
    if (body.wordCount !== undefined && body.wordCount !== '') {
      art.translationService.wordCount = Number(body.wordCount);
    }
    if (body.translatedFileUrl) art.translationService.translatedFileUrl = cleanStr(body.translatedFileUrl);
    if (body.translatedFileName) art.translationService.translatedFileName = cleanStr(body.translatedFileName);
    if (body.adjustmentNotes !== undefined) art.translationService.adjustmentNotes = cleanStr(body.adjustmentNotes);

    const newStatus = body.status || 'FINALIZADA';
    art.translationService.status = newStatus;
    if (newStatus === 'ENTREGADA_AUTOR' || newStatus === 'FINALIZADA') {
      art.translationService.deliveredAt = art.translationService.deliveredAt || now;
    }

    const updatedArt = recomputeArticleCosts(art);
    if (updatedArt.translationService.unisilCode) {
      await upsertSyncedTranslationFromArticle(updatedArt);
      updatedArt.translationService.syncedToTranslationsModule = true;
    }
    store.articles[idx] = updatedArt;

    updatedArt.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'TRADUCCION',
      action: `Traducción actualizada a ${newStatus}${updatedArt.translationService.unisilCode ? ` · Código ${updatedArt.translationService.unisilCode} sincronizado con módulo Traducciones` : ''}`,
    });

    updatedArt.updatedAt = now;
    await saveArticlesStore(store, caller.email);
    return Response.json({ ok: true, article: updatedArt });
  }

  // 7. Servicio 3 (Paso A): Profesional de Publicaciones revisa lineamientos de APC y remite a Fernando (Proyectos)
  else if (action === 'apc_publications_review') {
    if (!canPublicationsEdit) {
      return Response.json({ error: 'Sin permisos de revisión editorial APC.' }, { status: 403 });
    }
    const approved = Boolean(body.approved);
    const comments = cleanStr(body.comments);
    art.apcService.active = true;
    art.apcService.publicationsReview = {
      reviewedBy: caller.fullName,
      reviewedByEmail: caller.email,
      reviewedAt: now,
      approved,
      comments,
    };
    art.apcService.policyAlerts = buildPolicyAlertsForService(art, 'APC');
    art.apcService.status = approved ? 'EN_REVISION_PROYECTOS' : 'DEVUELTO_CORRECCION';

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'APC',
      action: approved
        ? 'Revisión de lineamientos en Publicaciones completada — remitido a Coordinación de Proyectos (Fernando Peñaranda)'
        : 'Solicitud APC devuelta al investigador para subsanación documental',
      detail: comments,
    });
  }

  // 8. Servicio 3 (Paso B): Fernando Peñaranda (Proyectos) verifica datos bancarios/factura y envía a VoBo Dirección
  else if (action === 'apc_projects_review') {
    if (!canProjectsEdit) {
      return Response.json({ error: 'Solo Coordinación de Proyectos o Administración gestiona la verificación financiera APC.' }, { status: 403 });
    }
    const bankVerified = Boolean(body.bankVerified);
    const comments = cleanStr(body.comments);
    if (body.beneficiaryPublisher) art.apcService.beneficiaryPublisher = cleanStr(body.beneficiaryPublisher);
    if (body.invoiceNumber) art.apcService.invoiceNumber = cleanStr(body.invoiceNumber);
    if (body.currency) art.apcService.currency = cleanStr(body.currency);
    if (body.invoiceAmountOriginal !== undefined && body.invoiceAmountOriginal !== '') {
      art.apcService.invoiceAmountOriginal = Number(body.invoiceAmountOriginal);
    }
    if (body.paidAmountCOP !== undefined && body.paidAmountCOP !== '') {
      art.apcService.paidAmountCOP = Number(body.paidAmountCOP);
    }

    art.apcService.projectsReview = {
      reviewedBy: caller.fullName,
      reviewedByEmail: caller.email,
      reviewedAt: now,
      bankVerified,
      comments,
    };
    art.apcService.status = bankVerified ? 'PENDIENTE_VOBO_DIRECCION' : 'DEVUELTO_CORRECCION';

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'APC',
      action: bankVerified
        ? 'Datos bancarios y factura APC verificados por Proyectos — enviado a Visto Bueno de Dirección de Investigación'
        : 'Observación en datos bancarios/factura APC — devuelto para corrección',
      detail: comments,
    });
  }

  // 9. Servicio 3 (Paso C): Dra. Nataly Galán (Dirección de Investigación) da Visto Bueno a APC -> pasa a Vicerrectoría
  else if (action === 'director_apc_vobo') {
    if (!canDirectorApprove) {
      return Response.json({ error: 'Solo Dirección de Investigación o Administración puede emitir Visto Bueno APC.' }, { status: 403 });
    }
    const approved = Boolean(body.approved);
    const comments = cleanStr(body.comments);
    art.apcService.directorVoBo = {
      decidedBy: caller.fullName,
      decidedByEmail: caller.email,
      decidedAt: now,
      approved,
      comments,
    };
    art.apcService.status = approved ? 'PENDIENTE_AUTORIZACION_VICERRECTORIA' : 'RECHAZADO';

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'APC',
      action: approved
        ? 'Visto Bueno APC otorgado por Dirección de Investigación — pasa a Autorización de Pago en Vicerrectoría'
        : 'Solicitud APC NO aprobada por Dirección de Investigación',
      detail: comments,
    });
  }

  // 10. Servicio 3 (Paso D): Vicerrectoría (Dr. Luis Ortiz / Lizyany Coronado) Autoriza Pago APC -> pasa a Tesorería/Compras
  else if (action === 'vicerrectoria_apc_authorize') {
    if (!canVicerrectoriaAuthorize) {
      return Response.json({ error: 'Solo Vicerrectoría o Gestión de Firmas puede autorizar el desembolso APC.' }, { status: 403 });
    }
    const authorized = Boolean(body.authorized);
    const comments = cleanStr(body.comments);
    art.apcService.vicerrectoriaAuth = {
      decidedBy: caller.fullName,
      decidedByEmail: caller.email,
      decidedAt: now,
      authorized,
      comments,
    };
    art.apcService.status = authorized ? 'EN_GESTION_PAGO_TESORERIA' : 'RECHAZADO';

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'APC',
      action: authorized
        ? 'Pago APC AUTORIZADO por Vicerrectoría — habilitado para desembolso en Compras/Contabilidad/Tesorería'
        : 'Autorización de pago APC rechazada en Vicerrectoría',
      detail: comments,
    });
  }

  // 11. Servicio 3 (Paso E): Fernando carga Soporte de Pago, registra valor COP pagado y sincroniza con /apc
  else if (action === 'projects_apc_mark_paid') {
    if (!canProjectsEdit) {
      return Response.json({ error: 'Solo Coordinación de Proyectos o Administración puede registrar el desembolso APC.' }, { status: 403 });
    }
    const paidAmountCOP = Number(body.paidAmountCOP);
    if (isNaN(paidAmountCOP) || paidAmountCOP <= 0) {
      return Response.json({ error: 'Ingrese el valor real pagado en pesos (COP).' }, { status: 400 });
    }
    art.apcService.paidAmountCOP = paidAmountCOP;
    if (body.withholdingCOP !== undefined && body.withholdingCOP !== '') {
      art.apcService.withholdingCOP = Number(body.withholdingCOP);
    }
    if (body.purchaseOrder) art.apcService.purchaseOrder = cleanStr(body.purchaseOrder);
    if (body.paymentSupportUrl) art.apcService.paymentSupportUrl = cleanStr(body.paymentSupportUrl);
    if (body.paymentSupportName) art.apcService.paymentSupportName = cleanStr(body.paymentSupportName);
    art.apcService.paidAt = now;
    art.apcService.status = 'PAGADO';

    const updatedArt = recomputeArticleCosts(art);
    await upsertSyncedApcPaymentFromArticle(updatedArt);
    updatedArt.apcService.syncedToApcModule = true;
    store.articles[idx] = updatedArt;

    updatedArt.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'APC',
      action: `Pago APC EJECUTADO por $${paidAmountCOP.toLocaleString('es-CO')} COP y sincronizado automáticamente con el módulo Pagos APC`,
    });

    updatedArt.updatedAt = now;
    await saveArticlesStore(store, caller.email);
    return Response.json({ ok: true, article: updatedArt });
  }

  // 12. Servicio 4: Validación y cierre hacia Metri-K de Notificación de Publicación
  else if (action === 'validate_publication_report') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Sin permisos para validar reportes de producción.' }, { status: 403 });
    }
    art.publicationReport.active = true;
    if (body.articleStage) art.publicationReport.articleStage = body.articleStage;
    if (body.doi !== undefined) art.publicationReport.doi = cleanStr(body.doi);
    if (body.publicUrl !== undefined) art.publicationReport.publicUrl = cleanStr(body.publicUrl);
    if (body.eidScopus !== undefined) art.publicationReport.eidScopus = cleanStr(body.eidScopus);
    if (body.volume !== undefined) art.publicationReport.volume = cleanStr(body.volume);
    if (body.bongaRepositoryUrl !== undefined) art.publicationReport.bongaRepositoryUrl = cleanStr(body.bongaRepositoryUrl);
    if (body.observations !== undefined) art.publicationReport.observations = cleanStr(body.observations);

    const newStatus = body.status || 'VALIDADA';
    art.publicationReport.status = newStatus;
    if (newStatus === 'VALIDADA' || newStatus === 'REPORTADA_METRIK') {
      art.publicationReport.validatedBy = caller.fullName;
      art.publicationReport.validatedByEmail = caller.email;
      art.publicationReport.validatedAt = art.publicationReport.validatedAt || now;
    }
    if (newStatus === 'REPORTADA_METRIK') {
      art.publicationReport.metrikReportedAt = now;
      art.publicationReport.metrikCutoff = cleanStr(body.metrikCutoff) || art.semesterCutoff;
    }

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'REPORTE_METRIK',
      action: `Reporte de producción actualizado a estado "${newStatus}" (${art.publicationReport.articleStage})`,
    });
  } else {
    return Response.json({ error: 'Acción no reconocida.' }, { status: 400 });
  }

  art.updatedAt = now;
  store.articles[idx] = recomputeArticleCosts(art);
  await saveArticlesStore(store, caller.email);

  return Response.json({ ok: true, article: store.articles[idx] });
}
