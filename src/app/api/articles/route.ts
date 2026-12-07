import { NextRequest } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { emitInstitutionalNotification } from '@/lib/notificationsEngine';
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
import { fetchAllPgRows, normKey } from '@/lib/docentesRelationalEngine';
import { loadCompilatioStore } from '@/lib/liveDataEngine';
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
import {
  canViewProfessorFinancialInvestment,
  sanitizeScientificArticleFinancials,
} from '@/lib/roleAccessMatrix';

function cleanStr(v: unknown): string {
  return String(v ?? '').trim();
}

const ARTICLES_STAFF_ROLES = new Set([
  'admin',
  'vicerrector',
  'director',
  'gestor_firmas',
  'coord_proyectos',
  'editor_libros',
  'editor_revista',
  'coord_libros',
  'asistente',
  'apoyo_aliado',
]);

async function resolveCaller() {
  const caller = await resolveServerCaller();
  if (!caller) {
    return { error: Response.json({ error: 'No autenticado' }, { status: 401 }), caller: null };
  }
  if (!caller.active) {
    return { error: Response.json({ error: 'Cuenta inactiva' }, { status: 403 }), caller: null };
  }

  return {
    error: null,
    caller: {
      id: caller.user.id,
      email: caller.email,
      fullName:
        caller.profile?.full_name ||
        (caller.user.user_metadata?.full_name as string) ||
        caller.email,
      role: caller.role,
      docId: cleanStr(caller.docId),
      canonicalFaculty: caller.canonicalFaculty,
    },
  };
}

export async function GET(request: NextRequest) {
  const { error, caller } = await resolveCaller();
  if (error || !caller) return error!;

  const syncTarget = request.nextUrl.searchParams.get('sync');
  if (syncTarget === 'apc') {
    if (!['admin', 'vicerrector', 'director', 'coord_proyectos', 'gestor_firmas', 'apoyo_aliado'].includes(caller.role)) {
      return Response.json({ error: 'Sin permisos para sincronizar pagos APC.' }, { status: 403 });
    }
    const items = await loadSyncedApcPayments();
    return Response.json({ payments: items });
  }
  if (syncTarget === 'traducciones') {
    if (!ARTICLES_STAFF_ROLES.has(caller.role)) {
      return Response.json({ error: 'Sin permisos para sincronizar órdenes de traducción.' }, { status: 403 });
    }
    const items = await loadSyncedTranslationOrders();
    return Response.json({ orders: items });
  }

  if (caller.role !== 'investigador' && caller.role !== 'decano_facultad' && !ARTICLES_STAFF_ROLES.has(caller.role)) {
    return Response.json({ error: 'Sin permisos para consultar expedientes de artículos.' }, { status: 403 });
  }

  const store = await loadArticlesStore();
  const admin = getArticlesServiceClient();
  const [{ count: researchersCount }, { data: groups }, allDossiers, transOrders, apcRows, compStore] = await Promise.all([
    admin.from('researchers').select('id', { count: 'exact', head: true }),
    admin.from('research_groups').select('code, name, category_2024').order('name', { ascending: true }),
    fetchAllPgRows<any>(
      admin,
      'manuscript_dossiers',
      'id, article_code, year, origin_kind, author_name, author_email, doc_id, faculty_name, campus, title, journal_name, issn, quartile, apc_cost_cop, translation_cost_usd, has_similarity, has_translation, has_apc, in_scopus, has_unisimon_afid, scopus_eid, scopus_doi, scopus_citations, pipeline_stage, payload',
      { column: 'year', ascending: false }
    ),
    fetchAllPgRows<any>(
      admin,
      'translation_orders',
      'id, manuscript_id, assignment_number, service, status, word_count, fee_usd, confirmed_on, delivered_on, turnaround_days, manuscript_title'
    ).catch(() => []),
    fetchAllPgRows<any>(
      admin,
      'apc_payments',
      'id, manuscript_id, beneficiario, orden_compra, fecha_autorizacion, fecha_pago, valor_pagado_pesos, moneda, monto_divisa, cuartil, en_scopus, scopus_eid, scopus_doi, scopus_cited_by, sdg_goals, estado_final, articulo'
    ).catch(() => []),
    loadCompilatioStore().catch(() => ({ records: [] })),
  ]);

  const transByDossier = new Map<string, any>();
  const transByTitle = new Map<string, any>();
  for (const t of transOrders) {
    if (t.manuscript_id) transByDossier.set(t.manuscript_id, t);
    if (t.manuscript_title) transByTitle.set(normKey(t.manuscript_title), t);
  }

  const apcById = new Map<string, any>();
  const apcByDossier = new Map<string, any>();
  const apcByTitle = new Map<string, any>();
  for (const p of apcRows) {
    apcById.set(p.id, p);
    if (p.manuscript_id) apcByDossier.set(p.manuscript_id, p);
    if (p.articulo) apcByTitle.set(normKey(p.articulo), p);
  }

  const compByHash = new Map<string, any>();
  const compByTitle = new Map<string, any>();
  for (const c of compStore.records || []) {
    if (c.docHash) compByHash.set(c.docHash, c);
    if (c.id) compByHash.set(c.id, c);
    if (c.fileName) compByTitle.set(normKey(c.fileName), c);
  }

  const dossiers360All = allDossiers.map((d: any) => {
    const tKey = normKey(d.title);
    const p = d.payload || {};
    const tr =
      transByDossier.get(d.id) ||
      (p.transId ? transOrders.find((x: any) => x.id === p.transId || x.assignment_number === p.transId) : null) ||
      (d.has_translation && tKey ? transByTitle.get(tKey) : null);

    const apc =
      apcByDossier.get(d.id) ||
      (p.apcId ? apcById.get(p.apcId) : null) ||
      (d.has_apc && tKey ? apcByTitle.get(tKey) : null);

    const comp =
      (p.simId ? compByHash.get(p.simId) : null) ||
      (d.has_similarity && tKey ? compByTitle.get(tKey) : null);

    const opSimPct = p.similarityService?.latestPercentage ?? null;
    const simPct = opSimPct ?? comp?.similarityPct ?? null;

    return {
      id: d.id,
      articleCode: d.article_code,
      year: Number(d.year || 2026),
      originKind: d.origin_kind as 'operativo' | 'historico_consolidado',
      authorName: d.author_name || 'Investigador Unisimón',
      authorEmail: d.author_email || null,
      docId: d.doc_id || null,
      faculty: d.faculty_name || 'Ciencias de la Salud',
      campus: d.campus || 'Barranquilla',
      title: d.title || 'Manuscrito científico',
      journalName: d.journal_name || apc?.revista || tr?.journal || 'Por definir',
      quartile: d.quartile || apc?.cuartil || tr?.quartile || 'S/C',
      pipelineStage: d.pipeline_stage || 'RADICADO',
      operationalArticleId: d.origin_kind === 'operativo' ? d.id : null,
      steps: {
        similarity: {
          active: Boolean(d.has_similarity),
          pct: simPct,
          aiPct: comp?.aiPct ?? null,
          reviewer: comp?.reviewerName || p.assignedProfessionalName || null,
          status: simPct != null ? (Number(simPct) <= 20 ? 'Aprobado ≤20%' : 'Ajustar >20%') : d.has_similarity ? 'Evaluado' : null,
        },
        translation: {
          active: Boolean(d.has_translation || tr),
          unisilCode: tr?.assignment_number || p.translationService?.unisilCode || null,
          service: tr?.service || p.translationService?.serviceModality || null,
          wordCount: tr?.word_count || p.translationService?.wordCount || null,
          feeUSD: Number(d.translation_cost_usd || tr?.fee_usd || 0),
          confirmedOn: tr?.confirmed_on || null,
          deliveredOn: tr?.delivered_on || null,
          turnaroundDays: tr?.turnaround_days ?? null,
          status: tr?.status || (d.has_translation ? 'Completado' : null),
        },
        apc: {
          active: Boolean(d.has_apc || apc),
          apcId: apc?.id || null,
          publisher: apc?.beneficiario || p.publisher || null,
          purchaseOrder: apc?.orden_compra || p.apcService?.purchaseOrder || null,
          paidDate: apc?.fecha_pago || apc?.fecha_autorizacion || null,
          paidCOP: Number(d.apc_cost_cop || apc?.valor_pagado_pesos || 0),
          currency: apc?.moneda || null,
          originalAmount: apc?.monto_divisa || null,
          status: apc?.estado_final || (d.has_apc ? 'PAGADA' : null),
        },
        scopus: {
          active: Boolean(d.in_scopus || apc?.en_scopus),
          hasUnisimonAfid: Boolean(d.has_unisimon_afid),
          eid: d.scopus_eid || apc?.scopus_eid || null,
          doi: d.scopus_doi || apc?.scopus_doi || null,
          citations: Number(d.scopus_citations || apc?.scopus_cited_by || 0),
          sdgGoals: Array.isArray(apc?.sdg_goals) ? apc.sdg_goals : [],
        },
      },
    };
  });

  const visibleArticles =
    caller.role === 'investigador'
      ? store.articles.filter(
          (a) =>
            a.authorEmail.toLowerCase() === caller.email ||
            (caller.docId && a.docId === caller.docId)
        )
      : caller.role === 'decano_facultad' && caller.canonicalFaculty
        ? store.articles.filter((a) => normalizeCanonicalFaculty(a.faculty) === caller.canonicalFaculty)
        : store.articles;

  const visibleDossiers360 =
    caller.role === 'investigador'
      ? dossiers360All.filter(
          (d) =>
            (d.authorEmail && d.authorEmail.toLowerCase() === caller.email) ||
            (caller.docId && d.docId === caller.docId)
        )
      : caller.role === 'decano_facultad' && caller.canonicalFaculty
        ? dossiers360All.filter((d) => normalizeCanonicalFaculty(d.faculty) === caller.canonicalFaculty)
        : dossiers360All;

  const canSeeMoney = canViewProfessorFinancialInvestment(caller.role, caller.email);

  return Response.json({
    updatedAt: store.updatedAt,
    caller,
    researchersCount: researchersCount || 334,
    groups: groups || [],
    articles: canSeeMoney
      ? visibleArticles
      : visibleArticles.map((a) => sanitizeScientificArticleFinancials(a)),
    dossiers360: canSeeMoney
      ? visibleDossiers360
      : visibleDossiers360.map((d) => ({
          ...d,
          translationCostUSD: 0,
          apcCostCOP: 0,
          steps: {
            ...d.steps,
            translation: {
              ...d.steps.translation,
              feeUSD: 0,
            },
            apc: {
              ...d.steps.apc,
              paidCOP: 0,
              originalAmount: null,
            },
          },
        })),
  });
}

export async function POST(request: NextRequest) {
  const { error, caller } = await resolveCaller();
  if (error || !caller) return error!;

  if (['apoyo_aliado', 'decano_facultad', 'editor_jefe', 'mentor'].includes(caller.role)) {
    return Response.json({ error: 'Tu rol es consultivo y no permite modificar expedientes de artículos.' }, { status: 403 });
  }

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

  const canPublicationsEdit = ['admin', 'editor_libros', 'editor_revista', 'admin_ojs', 'asistente'].includes(caller.role);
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

  const callerEmailLower = caller.email.toLowerCase().trim();
  const canDirectorApprove =
    caller.role === 'admin' || callerEmailLower === 'nataly.galan@unisimon.edu.co';
  const canVicerrectoriaAuthorize =
    caller.role === 'admin' ||
    caller.role === 'vicerrector' ||
    caller.role === 'gestor_firmas' ||
    callerEmailLower === 'luis.ortizo@unisimon.edu.co';

  const countPriorSupportsText = () => {
    const sameAuthor = (store.articles || []).filter(
      (other) =>
        other.id !== art.id &&
        ((art.docId && other.docId === art.docId) ||
          (art.authorEmail && other.authorEmail.toLowerCase() === art.authorEmail.toLowerCase()))
    );
    const prevTrans = sameAuthor.filter((o) => o.translationService?.active && o.translationService.status !== 'RECHAZADA_DIRECCION').length;
    const prevApc = sameAuthor.filter((o) => o.apcService?.active && o.apcService.status !== 'RECHAZADO').length;
    return `${prevTrans} traducción(es) ENAGO y ${prevApc} apoyo(s) APC registrados en ventanilla`;
  };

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
    const isOwner =
      art.authorEmail.toLowerCase() === caller.email ||
      (Boolean(caller.docId) && art.docId === caller.docId);
    if (!canPublicationsEdit && !canProjectsEdit && !(caller.role === 'investigador' && isOwner)) {
      return Response.json({ error: 'Sin permisos para registrar evaluación de revista en este expediente.' }, { status: 403 });
    }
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
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Solo los profesionales de Publicaciones, Proyectos o Administración gestionan Similitud.' }, { status: 403 });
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

  // 4. Servicio 2 (Paso A): Mentor registra Ficha Técnica + Cotización inicial ENAGO (Código INQ) y envía a Dra. Nataly
  else if (action === 'quote_translation') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Sin permisos para registrar cotización ENAGO.' }, { status: 403 });
    }
    const rawInq = cleanStr(body.inquiryCode).toUpperCase();
    const inquiryCode = rawInq && !rawInq.startsWith('INQ-') && /^\d+$/.test(rawInq) ? `INQ-${rawInq}` : rawInq;
    const quotedAmountUSD = Number(body.quotedAmountUSD);
    if (!inquiryCode || isNaN(quotedAmountUSD) || quotedAmountUSD <= 0) {
      return Response.json({ error: 'Ingrese el Código de Cotización inicial ENAGO (INQ-...) y el monto en USD.' }, { status: 400 });
    }

    const ms = body.mentorSheet || {};
    const simPct =
      ms.similarityPctVerified !== undefined && ms.similarityPctVerified !== '' && ms.similarityPctVerified !== null
        ? Number(ms.similarityPctVerified)
        : art.similarityService?.latestPercentage ?? null;

    if (ms.verifiedIssn) art.issn = cleanStr(ms.verifiedIssn);
    if (ms.verifiedPublisher) art.publisher = cleanStr(ms.verifiedPublisher);
    if (ms.quartileScopus && ['Q1', 'Q2', 'Q3', 'Q4', 'S/C'].includes(ms.quartileScopus)) {
      art.quartile = ms.quartileScopus;
    }
    if (ms.mincienciasCategory) art.mincienciasCategory = cleanStr(ms.mincienciasCategory);
    if (ms.groupNameVerified) art.groupName = cleanStr(ms.groupNameVerified);

    art.translationService.active = true;
    art.translationService.serviceType = body.serviceType || art.translationService.serviceType || 'Traducción + Edición';
    art.translationService.inquiryCode = inquiryCode;
    art.translationService.wordCount = body.wordCount ? Number(body.wordCount) : art.translationService.wordCount || null;
    art.translationService.quotedAmountUSD = quotedAmountUSD;
    if (body.quoteFileUrl) art.translationService.quoteFileUrl = cleanStr(body.quoteFileUrl);
    if (body.quoteFileName) art.translationService.quoteFileName = cleanStr(body.quoteFileName);
    art.translationService.quotedBy = caller.fullName;
    art.translationService.quotedAt = now;
    art.translationService.mentorSheet = {
      mincienciasCategory: cleanStr(ms.mincienciasCategory) || art.mincienciasCategory || 'En verificación',
      groupNameVerified: cleanStr(ms.groupNameVerified) || art.groupName || 'Por verificar',
      groupCategory: cleanStr(ms.groupCategory) || 'Reconocido',
      cvlacGruplacLinked: cleanStr(ms.cvlacGruplacLinked) || 'Sí',
      priorSupportsSummary: cleanStr(ms.priorSupportsSummary) || countPriorSupportsText(),
      correspondingAuthorUsb: cleanStr(ms.correspondingAuthorUsb) || (art.correspondingAuthorIsUSB ? 'Sí' : 'No'),
      institutionalAffiliationOk: cleanStr(ms.institutionalAffiliationOk) || 'Sí',
      verifiedJournal: cleanStr(ms.verifiedJournal) || art.journalName,
      verifiedIssn: cleanStr(ms.verifiedIssn) || art.issn || 'Por verificar',
      verifiedPublisher: cleanStr(ms.verifiedPublisher) || art.publisher || 'Por verificar',
      scopusCoverageStatus: cleanStr(ms.scopusCoverageStatus) || (art.journalActiveCoverage ? 'Vigente Activa' : 'En revisión'),
      quartileScopus: cleanStr(ms.quartileScopus) || art.quartile || 'S/C',
      quartileWosOrPublindex: cleanStr(ms.quartileWosOrPublindex) || art.indexing || 'N/A',
      openAccessModality: cleanStr(ms.openAccessModality) || (art.isOpenAccess ? 'Open Access Gold' : 'Híbrida / Vía Verde Bonga'),
      predatoryVerdict:
        cleanStr(ms.predatoryVerdict) ||
        (art.predatoryCheck?.verdict === 'IDONEA'
          ? 'Idónea'
          : art.predatoryCheck?.verdict === 'NO_IDONEA'
            ? 'No idónea'
            : 'Verificada por mentor'),
      similarityPctVerified: simPct !== null && !isNaN(simPct) ? simPct : null,
      paymentSourceLabel: cleanStr(ms.paymentSourceLabel) || 'Paquete Prepagado ENAGO (Descuento UNISIL post-VoBo)',
      mentorRecommendation: cleanStr(ms.mentorRecommendation) || 'Cumple lineamientos — Se recomienda aprobar',
      mentorNotesForDirector: cleanStr(ms.mentorNotesForDirector) || undefined,
      completedBy: caller.fullName,
      completedByEmail: caller.email,
      completedAt: now,
    };
    art.translationService.status = 'PENDIENTE_VOBO_DIRECCION';
    art.translationService.policyAlerts = buildPolicyAlertsForService(art, 'TRADUCCION');

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'TRADUCCION',
      action: `Ficha técnica del mentor y cotización inicial ENAGO ${inquiryCode} ($${quotedAmountUSD} USD) enviadas a VoBo de Dirección de Investigación (Dra. Nataly Galán)`,
      detail: art.translationService.mentorSheet.mentorNotesForDirector,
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

  // 6. Servicio 2 (Paso C): Confirmación Post-VoBo con Código UNISIL generado por ENAGO y Entrega Final
  else if (action === 'complete_or_update_translation') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Sin permisos para actualizar entrega/UNISIL de traducción.' }, { status: 403 });
    }
    if (!art.translationService.directorDecision?.approved && caller.role !== 'admin') {
      return Response.json(
        {
          error:
            'ENAGO primero cotiza bajo código INQ y solo genera el código UNISIL después de que Dirección de Investigación (Dra. Nataly Galán) apruebe la cotización.',
        },
        { status: 400 }
      );
    }
    if (body.unisilCode !== undefined) {
      const rawUni = cleanStr(body.unisilCode).toUpperCase();
      art.translationService.unisilCode =
        rawUni && !rawUni.startsWith('UNISIL-') && /^\d+$/.test(rawUni) ? `UNISIL-${rawUni}` : rawUni;
      if (art.translationService.unisilCode && !art.translationService.unisilConfirmedAt) {
        art.translationService.unisilConfirmedAt = now;
      }
    }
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
    if (newStatus === 'ENTREGADA_AUTOR' || newStatus === 'FINALIZADA') {
      await emitInstitutionalNotification({
        recipientEmail: updatedArt.authorEmail || null,
        category: 'traduccion',
        severity: 'success',
        title: `🌐 Traducción / Edición ENAGO Finalizada — ${updatedArt.articleCode}`,
        message: `El servicio ENAGO (${updatedArt.translationService.unisilCode || 'UNISIL'}) para "${updatedArt.title}" está listo en tu Ventanilla Docente.`,
        actionUrl: '/solicitar?servicio=mis-tramites',
        entityCode: updatedArt.articleCode,
        actorName: caller.fullName,
        actorEmail: caller.email,
      });
    }
    return Response.json({ ok: true, article: updatedArt });
  }

  // 7. Servicio 3 (Paso A): Profesional/Mentor revisa lineamientos de APC, registra ficha técnica y remite a Fernando (Proyectos)
  else if (action === 'apc_publications_review') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Sin permisos de revisión editorial APC.' }, { status: 403 });
    }
    const approved = Boolean(body.approved);
    const comments = cleanStr(body.comments);
    const ms = body.mentorSheet || {};
    const simPct =
      ms.similarityPctVerified !== undefined && ms.similarityPctVerified !== '' && ms.similarityPctVerified !== null
        ? Number(ms.similarityPctVerified)
        : art.similarityService?.latestPercentage ?? null;

    art.apcService.active = true;
    art.apcService.mentorSheet = {
      mincienciasCategory: cleanStr(ms.mincienciasCategory) || art.mincienciasCategory || 'En verificación',
      groupNameVerified: cleanStr(ms.groupNameVerified) || art.groupName || 'Por verificar',
      groupCategory: cleanStr(ms.groupCategory) || 'Reconocido',
      cvlacGruplacLinked: cleanStr(ms.cvlacGruplacLinked) || 'Sí',
      priorSupportsSummary: cleanStr(ms.priorSupportsSummary) || countPriorSupportsText(),
      correspondingAuthorUsb: cleanStr(ms.correspondingAuthorUsb) || (art.correspondingAuthorIsUSB ? 'Sí' : 'No'),
      institutionalAffiliationOk: cleanStr(ms.institutionalAffiliationOk) || 'Sí',
      verifiedJournal: cleanStr(ms.verifiedJournal) || art.journalName,
      verifiedIssn: cleanStr(ms.verifiedIssn) || art.issn || 'Por verificar',
      verifiedPublisher: cleanStr(ms.verifiedPublisher) || art.apcService.beneficiaryPublisher || art.publisher || 'Por verificar',
      scopusCoverageStatus: cleanStr(ms.scopusCoverageStatus) || (art.journalActiveCoverage ? 'Vigente Activa' : 'En revisión'),
      quartileScopus: cleanStr(ms.quartileScopus) || art.quartile || 'S/C',
      quartileWosOrPublindex: cleanStr(ms.quartileWosOrPublindex) || art.indexing || 'N/A',
      openAccessModality: cleanStr(ms.openAccessModality) || (art.isOpenAccess ? 'Open Access Gold' : 'Híbrida / Vía Verde Bonga'),
      predatoryVerdict:
        cleanStr(ms.predatoryVerdict) ||
        (art.predatoryCheck?.verdict === 'IDONEA'
          ? 'Idónea'
          : art.predatoryCheck?.verdict === 'NO_IDONEA'
            ? 'No idónea'
            : 'Verificada por mentor'),
      similarityPctVerified: simPct !== null && !isNaN(simPct) ? simPct : null,
      paymentSourceLabel: cleanStr(ms.paymentSourceLabel) || 'Bolsa Institucional Pagos APC',
      mentorRecommendation:
        cleanStr(ms.mentorRecommendation) ||
        (approved ? 'Cumple lineamientos — Se recomienda aprobar' : 'Requiere subsanación documental'),
      mentorNotesForDirector: cleanStr(ms.mentorNotesForDirector) || comments || undefined,
      completedBy: caller.fullName,
      completedByEmail: caller.email,
      completedAt: now,
    };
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
    await emitInstitutionalNotification({
      recipientEmail: updatedArt.authorEmail || null,
      category: 'apc',
      severity: 'success',
      title: `💳 Pago APC Ejecutado por Unisimón — ${updatedArt.articleCode}`,
      message: `Se registró el desembolso APC por $${paidAmountCOP.toLocaleString('es-CO')} COP para "${updatedArt.title}". Recuerda notificar la publicación apenas aparezca con DOI/Scopus.`,
      actionUrl: '/solicitar?servicio=mis-tramites',
      entityCode: updatedArt.articleCode,
      actorName: caller.fullName,
      actorEmail: caller.email,
    });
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

  // Emit real-time PostgreSQL notification + transactional email for workflow transitions
  const notifMap: Record<string, () => Promise<void>> = {
    review_similarity: () =>
      emitInstitutionalNotification({
        recipientEmail: art.authorEmail || null,
        category: 'similitud',
        severity: art.similarityService.status === 'APROBADO' ? 'success' : 'warning',
        title:
          art.similarityService.status === 'APROBADO'
            ? `✅ Similitud Compilatio Aprobada (${art.similarityService.latestPercentage}%) — ${art.articleCode}`
            : `⚠️ Similitud Compilatio requiere ajustes (${art.similarityService.latestPercentage}%) — ${art.articleCode}`,
        message: `El manuscrito "${art.title}" fue evaluado en Compilatio Magister+ (${art.similarityService.latestPercentage}%). Consulta el informe y observaciones en tu Ventanilla Docente.`,
        actionUrl: '/solicitar?servicio=mis-tramites',
        entityCode: art.articleCode,
        actorName: caller.fullName,
        actorEmail: caller.email,
      }),
    quote_translation: () =>
      emitInstitutionalNotification({
        recipientRole: 'director',
        recipientEmail: 'nataly.galan@unisimon.edu.co',
        category: 'traduccion',
        severity: 'info',
        title: `🌐 Cotización ENAGO (${art.translationService.inquiryCode}) pendiente de VoBo — ${art.articleCode}`,
        message: `Se registró cotización ENAGO por USD ${art.translationService.quotedAmountUSD} para "${art.title}" (${art.authorName}). Lista para aprobación en Bandeja Rápida.`,
        actionUrl: '/aprobaciones',
        entityCode: art.articleCode,
        actorName: caller.fullName,
        actorEmail: caller.email,
      }),
    director_translation_vobo: async () => {
      const approved = art.translationService.status === 'APROBADA_DIRECCION';
      const title = approved
        ? `✅ Cotización ${art.translationService.inquiryCode} aprobada por Dra. Nataly — Solicitar UNISIL a ENAGO`
        : `❌ Cotización ENAGO ${art.translationService.inquiryCode} no aprobada`;
      const message = approved
        ? `Dirección de Investigación aprobó la cotización ${art.translationService.inquiryCode} de "${art.title}" (${art.articleCode}). Confirme la orden ante ENAGO para que generen el código UNISIL y regístrelo en el expediente.`
        : `Dirección de Investigación no aprobó el encargo ENAGO de "${art.title}" (${art.articleCode}).`;
      await emitInstitutionalNotification({
        recipientRole: 'coord_proyectos',
        recipientEmail: 'fernando.penaranda@unisimon.edu.co',
        category: 'traduccion',
        severity: approved ? 'success' : 'warning',
        title,
        message,
        actionUrl: '/articulos',
        entityCode: art.articleCode,
        actorName: caller.fullName,
        actorEmail: caller.email,
      });
      if (art.assignedProfessionalEmail) {
        await emitInstitutionalNotification({
          recipientEmail: art.assignedProfessionalEmail,
          category: 'traduccion',
          severity: approved ? 'success' : 'warning',
          title,
          message,
          actionUrl: '/articulos',
          entityCode: art.articleCode,
          actorName: caller.fullName,
          actorEmail: caller.email,
        });
      }
    },
    apc_publications_review: () =>
      emitInstitutionalNotification({
        recipientRole: art.apcService.status === 'EN_REVISION_PROYECTOS' ? 'coord_proyectos' : undefined,
        recipientEmail:
          art.apcService.status === 'EN_REVISION_PROYECTOS'
            ? 'fernando.penaranda@unisimon.edu.co'
            : art.authorEmail || null,
        category: 'apc',
        severity: art.apcService.status === 'EN_REVISION_PROYECTOS' ? 'info' : 'warning',
        title:
          art.apcService.status === 'EN_REVISION_PROYECTOS'
            ? `🧾 Solicitud APC validada por Publicaciones — ${art.articleCode}`
            : `⚠️ Solicitud APC devuelta para subsanación — ${art.articleCode}`,
        message:
          art.apcService.status === 'EN_REVISION_PROYECTOS'
            ? `El artículo "${art.title}" (${art.authorName}) superó lineamientos editoriales y pasa a verificación bancaria/factura en Proyectos.`
            : `Tu solicitud APC para "${art.title}" registra observaciones documentales por subsanar.`,
        actionUrl: art.apcService.status === 'EN_REVISION_PROYECTOS' ? '/articulos' : '/solicitar?servicio=mis-tramites',
        entityCode: art.articleCode,
        actorName: caller.fullName,
        actorEmail: caller.email,
      }),
    apc_projects_review: () =>
      emitInstitutionalNotification({
        recipientRole: 'director',
        recipientEmail: 'nataly.galan@unisimon.edu.co',
        category: 'apc',
        severity: 'info',
        title: `🧾 Pago APC verificado por Proyectos (Pendiente VoBo Dirección) — ${art.articleCode}`,
        message: `Datos bancarios y factura verificados para "${art.title}" (${art.authorName}). Pendiente Visto Bueno de Dirección.`,
        actionUrl: '/aprobaciones',
        entityCode: art.articleCode,
        actorName: caller.fullName,
        actorEmail: caller.email,
      }),
    director_apc_vobo: () =>
      emitInstitutionalNotification({
        recipientRole: 'gestor_firmas',
        recipientEmail: 'lizyany.coronado@unisimon.edu.co',
        category: 'apc',
        severity: art.apcService.status === 'PENDIENTE_AUTORIZACION_VICERRECTORIA' ? 'info' : 'warning',
        title:
          art.apcService.status === 'PENDIENTE_AUTORIZACION_VICERRECTORIA'
            ? `✍️ Pago APC con VoBo Dirección (Pendiente Autorización Vicerrectoría) — ${art.articleCode}`
            : `❌ Solicitud APC no aprobada en Dirección — ${art.articleCode}`,
        message: `El expediente "${art.title}" (${art.authorName}) pasó a decisión de Vicerrectoría de Investigación.`,
        actionUrl: '/aprobaciones',
        entityCode: art.articleCode,
        actorName: caller.fullName,
        actorEmail: caller.email,
      }),
    vicerrectoria_apc_authorize: () =>
      emitInstitutionalNotification({
        recipientRole: 'coord_proyectos',
        recipientEmail: 'fernando.penaranda@unisimon.edu.co',
        category: 'apc',
        severity: art.apcService.status === 'EN_GESTION_PAGO_TESORERIA' ? 'success' : 'warning',
        title:
          art.apcService.status === 'EN_GESTION_PAGO_TESORERIA'
            ? `✅ Pago APC Autorizado por Vicerrectoría — ${art.articleCode}`
            : `❌ Pago APC no autorizado en Vicerrectoría — ${art.articleCode}`,
        message: `Vicerrectoría emitió decisión sobre el desembolso APC de "${art.title}". Habilitado para giro en Tesorería.`,
        actionUrl: '/articulos',
        entityCode: art.articleCode,
        actorName: caller.fullName,
        actorEmail: caller.email,
      }),
  };
  if (notifMap[action]) {
    await notifMap[action]();
  }

  return Response.json({ ok: true, article: store.articles[idx] });
}
