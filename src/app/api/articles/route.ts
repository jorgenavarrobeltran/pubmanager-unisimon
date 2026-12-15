import { NextRequest } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import {
  emitInstitutionalNotification,
  type NotificationCategory,
  type NotificationSeverity,
} from '@/lib/notificationsEngine';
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
  type QuartileType,
  type ScientificArticle,
  type ServiceDecisionHistoryEntry,
} from '@/lib/articlesTypesAndConstants';
import {
  canViewProfessorFinancialInvestment,
  sanitizeScientificArticleFinancials,
  scrubMonetaryMentions,
} from '@/lib/roleAccessMatrix';
import { resolveCanonicalTeamMember } from '@/lib/unisimonTeamMaster';

function cleanStr(v: unknown): string {
  return String(v ?? '').trim();
}

interface UniqueEmailTarget {
  email?: string | null;
  role?: string | null;
  title?: string;
  message?: string;
  actionUrl?: string;
  severity?: NotificationSeverity;
}

async function notifyEmailsUnique(
  targets: UniqueEmailTarget[],
  base: {
    category: NotificationCategory;
    severity: NotificationSeverity;
    title: string;
    message: string;
    actionUrl: string;
    entityCode: string;
    actorName: string;
    actorEmail: string;
  }
): Promise<void> {
  const seenEmails = new Set<string>();
  const seenRolesOnly = new Set<string>();

  for (const target of targets) {
    const normMail = cleanStr(target.email).toLowerCase();
    const normRole = cleanStr(target.role);
    if (!normMail && !normRole) continue;

    if (normMail) {
      if (seenEmails.has(normMail)) continue;
      const memberRole = resolveCanonicalTeamMember(normMail)?.appRole;
      if (memberRole && seenRolesOnly.has(memberRole)) continue;
      seenEmails.add(normMail);
    } else if (normRole) {
      if (seenRolesOnly.has(normRole)) continue;
      seenRolesOnly.add(normRole);
    }

    await emitInstitutionalNotification({
      recipientEmail: normMail || null,
      recipientRole: normRole || undefined,
      category: base.category,
      severity: target.severity ?? base.severity,
      title: target.title ?? base.title,
      message: target.message ?? base.message,
      actionUrl: target.actionUrl ?? base.actionUrl,
      entityCode: base.entityCode,
      actorName: base.actorName,
      actorEmail: base.actorEmail,
    });
  }
}

function pushDecisionHistory(
  existing: ServiceDecisionHistoryEntry[] | undefined,
  entry: ServiceDecisionHistoryEntry
): ServiceDecisionHistoryEntry[] {
  return [...(Array.isArray(existing) ? existing : []), entry];
}

const VALID_ARTICLE_LANGUAGES: ReadonlySet<ScientificArticle['language']> = new Set([
  'Inglés',
  'Español',
  'Portugués',
  'Otro',
]);
const VALID_ARTICLE_INDEXING: ReadonlySet<ScientificArticle['indexing']> = new Set([
  'Scopus',
  'WoS',
  'Scopus y WoS',
  'Publindex',
  'Otra',
]);
const VALID_ARTICLE_QUARTILES: ReadonlySet<QuartileType> = new Set([
  'Q1',
  'Q2',
  'Q3',
  'Q4',
  'S/C',
]);

interface DossierPayloadShape {
  transId?: string | null;
  apcId?: string | null;
  simId?: string | null;
  assignedProfessionalName?: string | null;
  publisher?: string | null;
  similarityService?: {
    latestPercentage?: number | null;
  };
  translationService?: {
    unisilCode?: string | null;
    serviceModality?: string | null;
    wordCount?: number | null;
  };
  apcService?: {
    purchaseOrder?: string | null;
  };
}

interface ManuscriptDossierDbRow {
  id: string;
  article_code: string;
  year?: number | null;
  origin_kind: string;
  author_name?: string | null;
  author_email?: string | null;
  doc_id?: string | null;
  faculty_name?: string | null;
  campus?: string | null;
  title?: string | null;
  journal_name?: string | null;
  issn?: string | null;
  quartile?: string | null;
  apc_cost_cop?: number | null;
  translation_cost_usd?: number | null;
  has_similarity?: boolean | null;
  has_translation?: boolean | null;
  has_apc?: boolean | null;
  in_scopus?: boolean | null;
  has_unisimon_afid?: boolean | null;
  scopus_eid?: string | null;
  scopus_doi?: string | null;
  scopus_citations?: number | null;
  pipeline_stage?: string | null;
  payload?: DossierPayloadShape | null;
}

interface TranslationOrderDbRow {
  id: string;
  manuscript_id?: string | null;
  assignment_number?: string | null;
  service?: string | null;
  status?: string | null;
  word_count?: number | null;
  fee_usd?: number | null;
  confirmed_on?: string | null;
  delivered_on?: string | null;
  turnaround_days?: number | null;
  manuscript_title?: string | null;
  journal?: string | null;
  quartile?: string | null;
}

interface ApcPaymentDbRow {
  id: string;
  manuscript_id?: string | null;
  beneficiario?: string | null;
  orden_compra?: string | null;
  fecha_autorizacion?: string | null;
  fecha_pago?: string | null;
  valor_pagado_pesos?: number | null;
  moneda?: string | null;
  monto_divisa?: number | null;
  cuartil?: string | null;
  en_scopus?: boolean | null;
  scopus_eid?: string | null;
  scopus_doi?: string | null;
  scopus_cited_by?: number | null;
  sdg_goals?: unknown[] | null;
  estado_final?: string | null;
  articulo?: string | null;
  revista?: string | null;
}

interface CompilatioRecordItem {
  id?: string;
  docHash?: string;
  fileName?: string;
  similarityPct?: number | null;
  aiPct?: number | null;
  reviewerName?: string | null;
}

const ARTICLES_STAFF_ROLES = new Set([
  'admin',
  'vicerrector',
  'director',
  'directora_metrik',
  'gestor_firmas',
  'coord_proyectos',
  'gestor_mentoria',
  'editor_libros',
  'editor_revista',
  'admin_ojs',
  'asistente',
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
    if (!ARTICLES_STAFF_ROLES.has(caller.role) && caller.role !== 'apoyo_metrik') {
      return Response.json({ error: 'Sin permisos para sincronizar pagos APC.' }, { status: 403 });
    }
    const items = await loadSyncedApcPayments();
    return Response.json({ payments: items });
  }
  if (syncTarget === 'traducciones') {
    if (!ARTICLES_STAFF_ROLES.has(caller.role) && caller.role !== 'apoyo_metrik') {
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
    fetchAllPgRows<ManuscriptDossierDbRow>(
      admin,
      'manuscript_dossiers',
      'id, article_code, year, origin_kind, author_name, author_email, doc_id, faculty_name, campus, title, journal_name, issn, quartile, apc_cost_cop, translation_cost_usd, has_similarity, has_translation, has_apc, in_scopus, has_unisimon_afid, scopus_eid, scopus_doi, scopus_citations, pipeline_stage, payload',
      { column: 'year', ascending: false }
    ),
    fetchAllPgRows<TranslationOrderDbRow>(
      admin,
      'translation_orders',
      'id, manuscript_id, assignment_number, service, status, word_count, fee_usd, confirmed_on, delivered_on, turnaround_days, manuscript_title'
    ).catch((): TranslationOrderDbRow[] => []),
    fetchAllPgRows<ApcPaymentDbRow>(
      admin,
      'apc_payments',
      'id, manuscript_id, beneficiario, orden_compra, fecha_autorizacion, fecha_pago, valor_pagado_pesos, moneda, monto_divisa, cuartil, en_scopus, scopus_eid, scopus_doi, scopus_cited_by, sdg_goals, estado_final, articulo'
    ).catch((): ApcPaymentDbRow[] => []),
    loadCompilatioStore().catch(() => ({ records: [] as CompilatioRecordItem[] })),
  ]);

  const transByDossier = new Map<string, TranslationOrderDbRow>();
  const transByTitle = new Map<string, TranslationOrderDbRow>();
  for (const t of transOrders) {
    if (t.manuscript_id) transByDossier.set(t.manuscript_id, t);
    if (t.manuscript_title) transByTitle.set(normKey(t.manuscript_title), t);
  }

  const apcById = new Map<string, ApcPaymentDbRow>();
  const apcByDossier = new Map<string, ApcPaymentDbRow>();
  const apcByTitle = new Map<string, ApcPaymentDbRow>();
  for (const p of apcRows) {
    apcById.set(p.id, p);
    if (p.manuscript_id) apcByDossier.set(p.manuscript_id, p);
    if (p.articulo) apcByTitle.set(normKey(p.articulo), p);
  }

  const compByHash = new Map<string, CompilatioRecordItem>();
  const compByTitle = new Map<string, CompilatioRecordItem>();
  for (const c of (compStore.records || []) as CompilatioRecordItem[]) {
    if (c.docHash) compByHash.set(c.docHash, c);
    if (c.id) compByHash.set(c.id, c);
    if (c.fileName) compByTitle.set(normKey(c.fileName), c);
  }

  const dossiers360All = allDossiers.map((d) => {
    const tKey = normKey(d.title);
    const p: DossierPayloadShape = d.payload || {};
    const tr =
      transByDossier.get(d.id) ||
      (p.transId ? transOrders.find((x) => x.id === p.transId || x.assignment_number === p.transId) : null) ||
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

  const callerUnitFaculty = caller.canonicalFaculty
    ? normalizeCanonicalFaculty(caller.canonicalFaculty)
    : null;

  const visibleArticles =
    caller.role === 'investigador'
      ? store.articles.filter(
          (a) =>
            a.authorEmail.toLowerCase() === caller.email ||
            (caller.docId && a.docId === caller.docId)
        )
      : (caller.role === 'decano_facultad' || caller.role === 'gestor_mentoria') &&
          callerUnitFaculty
        ? store.articles.filter(
            (a) =>
              normalizeCanonicalFaculty(a.faculty) === callerUnitFaculty ||
              (caller.role === 'gestor_mentoria' &&
                a.assignedProfessionalEmail?.toLowerCase() === caller.email)
          )
        : store.articles;

  const visibleDossiers360 =
    caller.role === 'investigador'
      ? dossiers360All.filter(
          (d) =>
            (d.authorEmail && d.authorEmail.toLowerCase() === caller.email) ||
            (caller.docId && d.docId === caller.docId)
        )
      : (caller.role === 'decano_facultad' || caller.role === 'gestor_mentoria') &&
          callerUnitFaculty
        ? dossiers360All.filter(
            (d) => normalizeCanonicalFaculty(d.faculty) === callerUnitFaculty
          )
        : dossiers360All;

  const canSeeMoney = canViewProfessorFinancialInvestment(caller.role);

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

  if (
    ['directora_metrik', 'apoyo_metrik', 'dir_biblioteca', 'decano_facultad', 'editor_jefe'].includes(
      caller.role
    )
  ) {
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
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al subir soporte';
      return Response.json({ error: msg }, { status: 500 });
    }
  }

  const body = await request.json();
  const action = cleanStr(body.action);
  const store = await loadArticlesStore();
  const now = new Date().toISOString();

  const canPublicationsEdit = [
    'admin',
    'gestor_mentoria',
    'editor_libros',
    'editor_revista',
    'admin_ojs',
    'asistente',
  ].includes(caller.role);
  const canProjectsEdit = ['admin', 'coord_proyectos'].includes(caller.role);
  const canSeeMoney = canViewProfessorFinancialInvestment(caller.role);
  const callerUnitFaculty = caller.canonicalFaculty
    ? normalizeCanonicalFaculty(caller.canonicalFaculty)
    : null;

  // Case B0: Crear internamente un Expediente ART-YYYY-XXXX activando Similitud, Traducción ENAGO o Pago APC
  if (action === 'create_internal_similarity_request' || action === 'create_internal_article_request') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Sin permisos para radicar expedientes internos.' }, { status: 403 });
    }
    const title = cleanStr(body.title);
    const authorName = cleanStr(body.authorName);
    if (!title || !authorName) {
      return Response.json({ error: 'El título del manuscrito y el nombre del investigador son obligatorios.' }, { status: 400 });
    }

    const rawInitialService = cleanStr(body.initialService).toUpperCase();
    const initialService: 'SIMILITUD' | 'TRADUCCION' | 'APC' =
      rawInitialService === 'TRADUCCION'
        ? 'TRADUCCION'
        : rawInitialService === 'APC'
          ? 'APC'
          : 'SIMILITUD';

    const campus: 'Barranquilla' | 'Cúcuta' = body.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
    const requestedFaculty = normalizeCanonicalFaculty(
      cleanStr(body.faculty) || callerUnitFaculty || 'Ciencias de la Salud'
    );
    const faculty =
      caller.role === 'gestor_mentoria' && callerUnitFaculty
        ? callerUnitFaculty
        : requestedFaculty;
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

    const obsClean = cleanStr(body.observations);
    const manuscriptUrl = cleanStr(body.manuscriptUrl) || undefined;
    const manuscriptName = cleanStr(body.manuscriptName) || undefined;
    const activateSim = initialService === 'SIMILITUD' || hasInitialReview;

    const initialAuditAction =
      initialService === 'TRADUCCION'
        ? `Solicitud interna de Traducción / Edición ENAGO radicada por ${caller.fullName}`
        : initialService === 'APC'
          ? `Solicitud interna de Pago APC radicada por ${caller.fullName}`
          : hasInitialReview
            ? `Solicitud de Similitud creada y evaluada en intento 1/3 (${initialPctRaw}% — ${passed ? 'APROBADO' : 'REQUIERE AJUSTES'})`
            : 'Solicitud de Similitud radicada internamente (Intento 1/3)';

    const rawTransType = cleanStr(body.translationServiceType);
    const validTransType: ScientificArticle['translationService']['serviceType'] =
      rawTransType === 'Corrección de estilo' ||
      rawTransType === 'Edición sustantiva' ||
      rawTransType === 'Servicios varios'
        ? rawTransType
        : 'Traducción + Edición';

    const rawCurrency = cleanStr(body.currency).toUpperCase();
    const validCurrency: 'USD' | 'EUR' | 'GBP' | 'CHF' | 'COP' =
      rawCurrency === 'EUR' ||
      rawCurrency === 'GBP' ||
      rawCurrency === 'CHF' ||
      rawCurrency === 'COP'
        ? rawCurrency
        : 'USD';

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
      language: VALID_ARTICLE_LANGUAGES.has(body.language) ? body.language : 'Inglés',
      journalName: cleanStr(body.journalName) || 'Por definir',
      publisher: cleanStr(body.publisher) || undefined,
      issn: cleanStr(body.issn),
      indexing: VALID_ARTICLE_INDEXING.has(body.indexing) ? body.indexing : 'Scopus',
      quartile: VALID_ARTICLE_QUARTILES.has(body.quartile) ? body.quartile : 'Q1',
      journalActiveCoverage: true,
      isOpenAccess: true,
      assignedProfessionalName: assigned.professionalName,
      assignedProfessionalEmail: assigned.professionalEmail,
      assignedArea: assigned.assignedArea,
      complianceChecklist: checklist,
      suggestedAffiliation: buildSuggestedAffiliation(faculty, undefined, campus),
      internalComments: obsClean || undefined,
      similarityService: activateSim
        ? {
            active: true,
            status: hasInitialReview ? (passed ? 'APROBADO' : 'REQUIERE_AJUSTES') : 'SOLICITADO',
            requestedAt: now,
            currentAttempt: 1,
            latestPercentage: hasInitialReview ? initialPctRaw : null,
            attempts: [
              {
                attemptNumber: 1,
                submittedAt: now,
                manuscriptUrl: initialService === 'SIMILITUD' ? manuscriptUrl : undefined,
                manuscriptName: initialService === 'SIMILITUD' ? manuscriptName : undefined,
                authorNotes: cleanStr(body.authorNotes) || obsClean || undefined,
                ...(hasInitialReview
                  ? {
                      reviewedAt: now,
                      reviewedBy: caller.fullName,
                      similarityPct: initialPctRaw,
                      passed,
                      reportPdfUrl: cleanStr(body.reportPdfUrl) || undefined,
                      reportPdfName: cleanStr(body.reportPdfName) || undefined,
                      observations: obsClean || undefined,
                    }
                  : {}),
              },
            ],
          }
        : {
            active: false,
            status: 'NO_SOLICITADO',
            currentAttempt: 0,
            latestPercentage: null,
            attempts: [],
          },
      translationService:
        initialService === 'TRADUCCION'
          ? {
              active: true,
              status: 'SOLICITADO',
              requestedAt: now,
              serviceType: validTransType,
              manuscriptUrl,
              manuscriptName,
              wordCount:
                body.wordCount !== undefined && body.wordCount !== ''
                  ? Number(body.wordCount)
                  : undefined,
              policyAlerts: [],
            }
          : {
              active: false,
              status: 'NO_SOLICITADO',
              serviceType: 'Traducción + Edición',
              policyAlerts: [],
            },
      apcService:
        initialService === 'APC'
          ? {
              active: true,
              status: 'SOLICITADO',
              requestedAt: now,
              beneficiaryPublisher: cleanStr(body.publisher) || undefined,
              invoiceNumber: cleanStr(body.invoiceNumber) || undefined,
              currency: validCurrency,
              acceptanceLetterUrl: cleanStr(body.acceptanceLetterUrl) || undefined,
              acceptanceLetterName: cleanStr(body.acceptanceLetterName) || undefined,
              invoiceFileUrl: cleanStr(body.invoiceFileUrl) || undefined,
              invoiceFileName: cleanStr(body.invoiceFileName) || undefined,
              policyAlerts: [],
            }
          : {
              active: false,
              status: 'NO_SOLICITADO',
              policyAlerts: [],
            },
      publicationReport: {
        active: false,
        status: 'NO_REPORTADO',
        articleStage: initialService === 'APC' ? 'ACEPTADO' : 'EN_PREPARACION',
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
          service: initialService,
          action: initialAuditAction,
          detail: obsClean || undefined,
        },
      ],
    });

    if (initialService === 'TRADUCCION') {
      newArt.translationService.policyAlerts = buildPolicyAlertsForService(newArt, 'TRADUCCION');
    } else if (initialService === 'APC') {
      newArt.apcService.policyAlerts = buildPolicyAlertsForService(newArt, 'APC');
    }

    store.articles.unshift(newArt);
    await saveArticlesStore(store, caller.email);

    if (initialService === 'TRADUCCION' || initialService === 'APC') {
      const cat = initialService === 'TRADUCCION' ? 'traduccion' : 'apc';
      const labelSvc = initialService === 'TRADUCCION' ? 'Traducción ENAGO' : 'Pago APC';
      await Promise.all([
        emitInstitutionalNotification({
          recipientRole: 'coord_proyectos',
          category: cat,
          severity: 'info',
          title: `Nueva solicitud interna de ${labelSvc} — ${newArt.articleCode}`,
          message: `${caller.fullName} radicó expediente de ${labelSvc} para "${newArt.title}" (${newArt.authorName} · ${newArt.faculty}).`,
          actionUrl: `/articulos?tab=expedientes`,
          entityCode: newArt.articleCode,
          actorName: caller.fullName,
          actorEmail: caller.email,
        }),
        emitInstitutionalNotification({
          recipientRole: 'admin',
          category: cat,
          severity: 'info',
          title: `Nueva solicitud interna de ${labelSvc} — ${newArt.articleCode}`,
          message: `${caller.fullName} radicó expediente de ${labelSvc} para "${newArt.title}" (${newArt.authorName} · ${newArt.faculty}).`,
          actionUrl: `/articulos?tab=expedientes`,
          entityCode: newArt.articleCode,
          actorName: caller.fullName,
          actorEmail: caller.email,
        }),
      ]);
    }

    return Response.json({
      ok: true,
      article: canSeeMoney ? newArt : sanitizeScientificArticleFinancials(newArt),
    });
  }

  const articleId = cleanStr(body.articleId);
  const idx = store.articles.findIndex((a) => a.id === articleId);

  if (idx === -1) {
    return Response.json({ error: 'Expediente no encontrado.' }, { status: 404 });
  }

  const art = store.articles[idx];

  if (caller.role === 'gestor_mentoria' && callerUnitFaculty) {
    const artFaculty = normalizeCanonicalFaculty(art.faculty);
    const isAssignedToCaller = art.assignedProfessionalEmail?.toLowerCase() === caller.email;
    if (artFaculty !== callerUnitFaculty && !isAssignedToCaller) {
      return Response.json(
        { error: `Tu perfil solo permite gestionar expedientes de tu unidad asignada (${callerUnitFaculty}).` },
        { status: 403 }
      );
    }
  }

  const canDirectorApprove = caller.role === 'admin' || caller.role === 'director';
  const canVicerrectoriaAuthorize =
    caller.role === 'admin' ||
    caller.role === 'vicerrector' ||
    caller.role === 'gestor_firmas';

  const countPriorSupportsText = () => {
    const sameAuthor = (store.articles || []).filter(
      (other) =>
        other.id !== art.id &&
        ((art.docId && other.docId === art.docId) ||
          (art.authorEmail && other.authorEmail.toLowerCase() === art.authorEmail.toLowerCase()))
    );
    const prevTrans = sameAuthor.filter(
      (o) =>
        o.translationService?.active &&
        o.translationService.status !== 'RECHAZADA_DIRECCION' &&
        o.translationService.status !== 'RECHAZADA_PUBLICACIONES'
    ).length;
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
    if (art.similarityService.formalReturn) {
      const fr = art.similarityService.formalReturn;
      art.similarityService.decisionHistory = pushDecisionHistory(art.similarityService.decisionHistory, {
        stage: 'Revisión Formal Publicaciones',
        decidedBy: fr.returnedBy,
        decidedByEmail: fr.returnedByEmail,
        decidedAt: fr.returnedAt,
        disposition: fr.disposition,
        comments: fr.comments,
      });
      art.similarityService.formalReturn = undefined;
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

  // 0B. Devolver formalmente (sin quemar intento) o rechazar solicitud de Similitud desde Publicaciones
  else if (action === 'return_or_reject_similarity') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json(
        { error: 'Sin permisos para devolver o rechazar solicitudes de similitud.' },
        { status: 403 }
      );
    }
    const disposition: 'DEVUELTO_FORMAL' | 'RECHAZADO_PUBLICACIONES' =
      body.disposition === 'RECHAZAR' ? 'RECHAZADO_PUBLICACIONES' : 'DEVUELTO_FORMAL';
    const comments = cleanStr(body.comments);
    if (comments.length < 4) {
      return Response.json(
        { error: 'Debes indicar el motivo u observación detallada (mínimo 4 caracteres) para devolver o rechazar la solicitud de similitud.' },
        { status: 400 }
      );
    }

    if (art.similarityService.formalReturn) {
      const prevFr = art.similarityService.formalReturn;
      art.similarityService.decisionHistory = pushDecisionHistory(art.similarityService.decisionHistory, {
        stage: 'Revisión Formal Publicaciones',
        decidedBy: prevFr.returnedBy,
        decidedByEmail: prevFr.returnedByEmail,
        decidedAt: prevFr.returnedAt,
        disposition: prevFr.disposition,
        comments: prevFr.comments,
      });
    }

    if (
      disposition === 'DEVUELTO_FORMAL' &&
      Array.isArray(art.similarityService.attempts) &&
      art.similarityService.attempts.length > 0
    ) {
      const lastAttempt = art.similarityService.attempts[art.similarityService.attempts.length - 1];
      if (!lastAttempt.reviewedAt && (lastAttempt.similarityPct === undefined || lastAttempt.similarityPct === null)) {
        art.similarityService.attempts.pop();
        art.similarityService.currentAttempt = art.similarityService.attempts.length;
      }
    }

    art.similarityService.active = true;
    art.similarityService.requestedAt = art.similarityService.requestedAt || now;
    art.similarityService.status = disposition;
    art.similarityService.formalReturn = {
      returnedBy: caller.fullName,
      returnedByEmail: caller.email,
      returnedAt: now,
      disposition,
      comments,
    };

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'SIMILITUD',
      action:
        disposition === 'RECHAZADO_PUBLICACIONES'
          ? 'Solicitud de similitud rechazada definitivamente por el Departamento de Publicaciones'
          : 'Solicitud de similitud devuelta formalmente para subsanación (sin consumir intento Compilatio)',
      detail: comments,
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
    const passed = pct <= 20;
    const observations = cleanStr(body.observations);
    if (!passed && observations.length < 4) {
      return Response.json(
        { error: 'Cuando el porcentaje supera el 20%, debes indicar observaciones detalladas para el investigador.' },
        { status: 400 }
      );
    }

    if (art.similarityService.formalReturn) {
      const fr = art.similarityService.formalReturn;
      art.similarityService.decisionHistory = pushDecisionHistory(art.similarityService.decisionHistory, {
        stage: 'Revisión Formal Publicaciones',
        decidedBy: fr.returnedBy,
        decidedByEmail: fr.returnedByEmail,
        decidedAt: fr.returnedAt,
        disposition: fr.disposition,
        comments: fr.comments,
      });
      art.similarityService.formalReturn = undefined;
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

    lastAttempt.reviewedAt = now;
    lastAttempt.reviewedBy = caller.fullName;
    lastAttempt.similarityPct = pct;
    lastAttempt.passed = passed;
    if (body.reportPdfUrl) lastAttempt.reportPdfUrl = cleanStr(body.reportPdfUrl);
    if (body.reportPdfName) lastAttempt.reportPdfName = cleanStr(body.reportPdfName);
    lastAttempt.observations = observations;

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

  // 4A. Servicio 2 (Pre-filtro Publicaciones): Devolver para subsanación o rechazar solicitud de Traducción ENAGO antes/durante cotización
  else if (action === 'translation_publications_review') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Sin permisos para revisar solicitudes de traducción.' }, { status: 403 });
    }
    const disposition: 'DEVUELTA_CORRECCION' | 'RECHAZADA_PUBLICACIONES' =
      body.disposition === 'RECHAZAR' ? 'RECHAZADA_PUBLICACIONES' : 'DEVUELTA_CORRECCION';
    const comments = cleanStr(body.comments);
    if (comments.length < 4) {
      return Response.json(
        { error: 'Debes indicar el motivo u observación detallada (mínimo 4 caracteres) para devolver o rechazar la solicitud de traducción.' },
        { status: 400 }
      );
    }

    if (art.translationService.publicationsReview && !art.translationService.publicationsReview.approved) {
      const prevPr = art.translationService.publicationsReview;
      art.translationService.decisionHistory = pushDecisionHistory(art.translationService.decisionHistory, {
        stage: 'Departamento de Publicaciones',
        decidedBy: prevPr.reviewedBy,
        decidedByEmail: prevPr.reviewedByEmail,
        decidedAt: prevPr.reviewedAt,
        disposition: prevPr.disposition || 'DEVUELTA_CORRECCION',
        comments: prevPr.comments,
      });
    }

    art.translationService.active = true;
    art.translationService.requestedAt = art.translationService.requestedAt || now;
    art.translationService.status = disposition;
    art.translationService.publicationsReview = {
      reviewedBy: caller.fullName,
      reviewedByEmail: caller.email,
      reviewedAt: now,
      approved: false,
      disposition,
      comments,
    };

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'TRADUCCION',
      action:
        disposition === 'RECHAZADA_PUBLICACIONES'
          ? 'Solicitud de traducción ENAGO rechazada definitivamente por el Departamento de Publicaciones'
          : 'Solicitud de traducción ENAGO devuelta al investigador para subsanación',
      detail: comments,
    });
  }

  // 4B. Servicio 2 (Ficha Técnica del Mentor sin monto USD): Mentor verifica lineamientos y remite a Coordinación de Proyectos para cotización INQ
  else if (action === 'save_translation_mentor_sheet') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Sin permisos para registrar la ficha técnica de traducción.' }, { status: 403 });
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

    if (art.translationService.publicationsReview && art.translationService.publicationsReview.approved === false) {
      const prevPr = art.translationService.publicationsReview;
      art.translationService.decisionHistory = pushDecisionHistory(art.translationService.decisionHistory, {
        stage: 'Departamento de Publicaciones',
        decidedBy: prevPr.reviewedBy,
        decidedByEmail: prevPr.reviewedByEmail,
        decidedAt: prevPr.reviewedAt,
        disposition: prevPr.disposition || 'DEVUELTA_CORRECCION',
        comments: prevPr.comments,
      });
    }

    art.translationService.active = true;
    art.translationService.requestedAt = art.translationService.requestedAt || now;
    if (body.serviceType) {
      art.translationService.serviceType = body.serviceType;
    }
    if (body.wordCount !== undefined && body.wordCount !== '') {
      art.translationService.wordCount = Number(body.wordCount);
    }
    if (!art.translationService.inquiryCode) {
      art.translationService.status = 'COTIZANDO_ENAGO';
    }
    art.translationService.publicationsReview = {
      reviewedBy: caller.fullName,
      reviewedByEmail: caller.email,
      reviewedAt: now,
      approved: true,
      disposition: 'APROBADO',
      comments: cleanStr(ms.mentorNotesForDirector) || 'Ficha técnica editorial verificada por el mentor; habilitada para cotización ENAGO (INQ).',
    };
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
        (art.predatoryCheck?.completed ? `EVALUADA (${art.predatoryCheck.verdict})` : 'IDÓNEA — Lista Blanca Scopus'),
      similarityPctVerified: simPct,
      mentorRecommendation: cleanStr(ms.mentorRecommendation) || 'FAVORABLE — Cumple criterios editoriales',
      mentorNotesForDirector: cleanStr(ms.mentorNotesForDirector),
      completedBy: caller.fullName,
      completedAt: now,
    };

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'TRADUCCION',
      action: 'Ficha técnica del mentor verificada y remitida a Coordinación de Proyectos para cotización ENAGO (INQ)',
      detail: cleanStr(ms.mentorNotesForDirector) || undefined,
    });
  }

  // 4. Servicio 2 (Paso A): Mentor/Proyectos registra Ficha Técnica + Cotización inicial ENAGO (Código INQ) y envía a Dra. Nataly
  else if (action === 'quote_translation') {
    if (!canSeeMoney || (!canPublicationsEdit && !canProjectsEdit)) {
      return Response.json({ error: 'La cotización financiera en USD es gestionada por Coordinación de Proyectos o Jefatura.' }, { status: 403 });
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

    if (art.translationService.publicationsReview && art.translationService.publicationsReview.approved === false) {
      const prevPr = art.translationService.publicationsReview;
      art.translationService.decisionHistory = pushDecisionHistory(art.translationService.decisionHistory, {
        stage: 'Departamento de Publicaciones',
        decidedBy: prevPr.reviewedBy,
        decidedByEmail: prevPr.reviewedByEmail,
        decidedAt: prevPr.reviewedAt,
        disposition: prevPr.disposition || 'DEVUELTA_CORRECCION',
        comments: prevPr.comments,
      });
    }
    if (art.translationService.directorDecision && art.translationService.directorDecision.approved === false) {
      const prevDd = art.translationService.directorDecision;
      art.translationService.decisionHistory = pushDecisionHistory(art.translationService.decisionHistory, {
        stage: 'Dirección de Investigación',
        decidedBy: prevDd.decidedBy,
        decidedByEmail: prevDd.decidedByEmail,
        decidedAt: prevDd.decidedAt,
        disposition: prevDd.disposition || 'RECHAZADA_DIRECCION',
        comments: prevDd.comments,
      });
      art.translationService.directorDecision = undefined;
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
    art.translationService.publicationsReview = {
      reviewedBy: caller.fullName,
      reviewedByEmail: caller.email,
      reviewedAt: now,
      approved: true,
      disposition: 'APROBADO',
      comments: cleanStr(ms.mentorNotesForDirector) || 'Verificación editorial aprobada y escalada a VoBo Dirección.',
    };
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

  // 5. Servicio 2 (Paso B): Dirección de Investigación (Dra. Nataly Galán) Aprueba, Devuelve o Rechaza Cotización ENAGO
  else if (action === 'director_translation_vobo') {
    if (!canDirectorApprove) {
      return Response.json({ error: 'Solo Dirección de Investigación o Administración puede emitir este Visto Bueno.' }, { status: 403 });
    }
    const approved = Boolean(body.approved);
    const comments = cleanStr(body.comments);
    if (!approved && comments.length < 4) {
      return Response.json(
        { error: 'Debes indicar el motivo u observación detallada (mínimo 4 caracteres) para devolver o rechazar la cotización ENAGO.' },
        { status: 400 }
      );
    }
    const negTransDisposition: 'DEVUELTA_CORRECCION' | 'RECHAZADA_DIRECCION' =
      body.disposition === 'DEVOLVER' ? 'DEVUELTA_CORRECCION' : 'RECHAZADA_DIRECCION';
    const nextStatus = approved ? 'APROBADA_DIRECCION' : negTransDisposition;

    art.translationService.directorDecision = {
      decidedBy: caller.fullName,
      decidedByEmail: caller.email,
      decidedAt: now,
      approved,
      disposition: approved ? 'APROBADA' : negTransDisposition,
      comments,
    };
    art.translationService.status = nextStatus;

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'TRADUCCION',
      action: approved
        ? `Visto Bueno APROBADO por Dirección de Investigación para cotización ${art.translationService.inquiryCode} ($${art.translationService.quotedAmountUSD} USD)`
        : nextStatus === 'DEVUELTA_CORRECCION'
          ? `Cotización ${art.translationService.inquiryCode || ''} DEVUELTA para subsanación por Dirección de Investigación`
          : `Cotización ${art.translationService.inquiryCode || ''} RECHAZADA por Dirección de Investigación`,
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
    if (canSeeMoney && body.quotedAmountUSD !== undefined && body.quotedAmountUSD !== '') {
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
    return Response.json({
      ok: true,
      article: canSeeMoney ? updatedArt : sanitizeScientificArticleFinancials(updatedArt),
    });
  }

  // 7. Servicio 3 (Paso A): Profesional/Mentor revisa lineamientos de APC, registra ficha técnica y remite a Fernando (Proyectos)
  else if (action === 'apc_publications_review') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Sin permisos de revisión editorial APC.' }, { status: 403 });
    }
    const approved = Boolean(body.approved);
    const comments = cleanStr(body.comments);
    if (!approved && comments.length < 4) {
      return Response.json(
        { error: 'Debes indicar el motivo u observación detallada (mínimo 4 caracteres) para devolver o rechazar la solicitud APC.' },
        { status: 400 }
      );
    }
    const negPubApcDisposition: 'DEVUELTO_CORRECCION' | 'RECHAZADO' =
      body.disposition === 'RECHAZAR' ? 'RECHAZADO' : 'DEVUELTO_CORRECCION';
    const nextStatus = approved ? 'EN_REVISION_PROYECTOS' : negPubApcDisposition;

    const ms = body.mentorSheet || {};
    const simPct =
      ms.similarityPctVerified !== undefined && ms.similarityPctVerified !== '' && ms.similarityPctVerified !== null
        ? Number(ms.similarityPctVerified)
        : art.similarityService?.latestPercentage ?? null;

    if (approved) {
      if (art.apcService.publicationsReview && !art.apcService.publicationsReview.approved) {
        const prevPr = art.apcService.publicationsReview;
        art.apcService.decisionHistory = pushDecisionHistory(art.apcService.decisionHistory, {
          stage: 'Departamento de Publicaciones',
          decidedBy: prevPr.reviewedBy,
          decidedByEmail: prevPr.reviewedByEmail,
          decidedAt: prevPr.reviewedAt,
          disposition: prevPr.disposition || 'DEVUELTO_CORRECCION',
          comments: prevPr.comments,
        });
      }
      if (art.apcService.projectsReview && !art.apcService.projectsReview.bankVerified) {
        const prevProj = art.apcService.projectsReview;
        art.apcService.decisionHistory = pushDecisionHistory(art.apcService.decisionHistory, {
          stage: 'Coordinación de Proyectos',
          decidedBy: prevProj.reviewedBy,
          decidedByEmail: prevProj.reviewedByEmail,
          decidedAt: prevProj.reviewedAt,
          disposition: prevProj.disposition || 'DEVUELTO_CORRECCION',
          comments: prevProj.comments,
        });
      }
      if (art.apcService.directorVoBo && !art.apcService.directorVoBo.approved) {
        const prevDir = art.apcService.directorVoBo;
        art.apcService.decisionHistory = pushDecisionHistory(art.apcService.decisionHistory, {
          stage: 'Dirección de Investigación',
          decidedBy: prevDir.decidedBy,
          decidedByEmail: prevDir.decidedByEmail,
          decidedAt: prevDir.decidedAt,
          disposition: prevDir.disposition || 'DEVUELTO_CORRECCION',
          comments: prevDir.comments,
        });
      }
      if (art.apcService.vicerrectoriaAuth && !art.apcService.vicerrectoriaAuth.authorized) {
        const prevVic = art.apcService.vicerrectoriaAuth;
        art.apcService.decisionHistory = pushDecisionHistory(art.apcService.decisionHistory, {
          stage: 'Vicerrectoría de Investigación',
          decidedBy: prevVic.decidedBy,
          decidedByEmail: prevVic.decidedByEmail,
          decidedAt: prevVic.decidedAt,
          disposition: prevVic.disposition || 'DEVUELTO_CORRECCION',
          comments: prevVic.comments,
        });
      }
      art.apcService.projectsReview = undefined;
      art.apcService.directorVoBo = undefined;
      art.apcService.vicerrectoriaAuth = undefined;
    }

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
        (approved
          ? 'Cumple lineamientos — Se recomienda aprobar'
          : nextStatus === 'RECHAZADO'
            ? 'No cumple lineamientos institucionales'
            : 'Requiere subsanación documental'),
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
      disposition: approved ? 'APROBADO' : negPubApcDisposition,
      comments,
    };
    art.apcService.policyAlerts = buildPolicyAlertsForService(art, 'APC');
    art.apcService.status = nextStatus;

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'APC',
      action: approved
        ? 'Revisión de lineamientos en Publicaciones completada — remitido a Coordinación de Proyectos (Fernando Peñaranda)'
        : nextStatus === 'RECHAZADO'
          ? 'Solicitud APC rechazada definitivamente en revisión de lineamientos de Publicaciones'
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
    if (!bankVerified && comments.length < 4) {
      return Response.json(
        { error: 'Debes indicar el motivo u observación detallada (mínimo 4 caracteres) para devolver o rechazar la factura APC.' },
        { status: 400 }
      );
    }
    const negProjApcDisposition: 'DEVUELTO_CORRECCION' | 'RECHAZADO' =
      body.disposition === 'RECHAZAR' ? 'RECHAZADO' : 'DEVUELTO_CORRECCION';
    const nextStatus = bankVerified ? 'PENDIENTE_VOBO_DIRECCION' : negProjApcDisposition;

    if (body.beneficiaryPublisher) art.apcService.beneficiaryPublisher = cleanStr(body.beneficiaryPublisher);
    if (body.invoiceNumber) art.apcService.invoiceNumber = cleanStr(body.invoiceNumber);
    if (body.currency) art.apcService.currency = cleanStr(body.currency);
    if (body.invoiceAmountOriginal !== undefined && body.invoiceAmountOriginal !== '') {
      art.apcService.invoiceAmountOriginal = Number(body.invoiceAmountOriginal);
    }
    if (body.paidAmountCOP !== undefined && body.paidAmountCOP !== '') {
      art.apcService.paidAmountCOP = Number(body.paidAmountCOP);
    }

    if (bankVerified) {
      if (art.apcService.projectsReview && !art.apcService.projectsReview.bankVerified) {
        const prevProj = art.apcService.projectsReview;
        art.apcService.decisionHistory = pushDecisionHistory(art.apcService.decisionHistory, {
          stage: 'Coordinación de Proyectos',
          decidedBy: prevProj.reviewedBy,
          decidedByEmail: prevProj.reviewedByEmail,
          decidedAt: prevProj.reviewedAt,
          disposition: prevProj.disposition || 'DEVUELTO_CORRECCION',
          comments: prevProj.comments,
        });
      }
      if (art.apcService.directorVoBo && !art.apcService.directorVoBo.approved) {
        const prevDir = art.apcService.directorVoBo;
        art.apcService.decisionHistory = pushDecisionHistory(art.apcService.decisionHistory, {
          stage: 'Dirección de Investigación',
          decidedBy: prevDir.decidedBy,
          decidedByEmail: prevDir.decidedByEmail,
          decidedAt: prevDir.decidedAt,
          disposition: prevDir.disposition || 'DEVUELTO_CORRECCION',
          comments: prevDir.comments,
        });
        art.apcService.directorVoBo = undefined;
      }
      if (art.apcService.vicerrectoriaAuth && !art.apcService.vicerrectoriaAuth.authorized) {
        const prevVic = art.apcService.vicerrectoriaAuth;
        art.apcService.decisionHistory = pushDecisionHistory(art.apcService.decisionHistory, {
          stage: 'Vicerrectoría de Investigación',
          decidedBy: prevVic.decidedBy,
          decidedByEmail: prevVic.decidedByEmail,
          decidedAt: prevVic.decidedAt,
          disposition: prevVic.disposition || 'DEVUELTO_CORRECCION',
          comments: prevVic.comments,
        });
        art.apcService.vicerrectoriaAuth = undefined;
      }
    }

    art.apcService.projectsReview = {
      reviewedBy: caller.fullName,
      reviewedByEmail: caller.email,
      reviewedAt: now,
      bankVerified,
      disposition: bankVerified ? 'APROBADO' : negProjApcDisposition,
      comments,
    };
    art.apcService.status = nextStatus;

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'APC',
      action: bankVerified
        ? 'Datos bancarios y factura APC verificados por Proyectos — enviado a Visto Bueno de Dirección de Investigación'
        : nextStatus === 'RECHAZADO'
          ? 'Solicitud APC rechazada definitivamente en verificación financiera de Proyectos'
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
    if (!approved && comments.length < 4) {
      return Response.json(
        { error: 'Debes indicar el motivo u observación detallada (mínimo 4 caracteres) para devolver o rechazar la solicitud APC.' },
        { status: 400 }
      );
    }
    const negDirApcDisposition: 'DEVUELTO_CORRECCION' | 'RECHAZADO' =
      body.disposition === 'DEVOLVER' ? 'DEVUELTO_CORRECCION' : 'RECHAZADO';
    const nextStatus = approved ? 'PENDIENTE_AUTORIZACION_VICERRECTORIA' : negDirApcDisposition;

    if (approved && art.apcService.vicerrectoriaAuth && !art.apcService.vicerrectoriaAuth.authorized) {
      const prevVic = art.apcService.vicerrectoriaAuth;
      art.apcService.decisionHistory = pushDecisionHistory(art.apcService.decisionHistory, {
        stage: 'Vicerrectoría de Investigación',
        decidedBy: prevVic.decidedBy,
        decidedByEmail: prevVic.decidedByEmail,
        decidedAt: prevVic.decidedAt,
        disposition: prevVic.disposition || 'DEVUELTO_CORRECCION',
        comments: prevVic.comments,
      });
      art.apcService.vicerrectoriaAuth = undefined;
    }

    art.apcService.directorVoBo = {
      decidedBy: caller.fullName,
      decidedByEmail: caller.email,
      decidedAt: now,
      approved,
      disposition: approved ? 'APROBADO' : negDirApcDisposition,
      comments,
    };
    art.apcService.status = nextStatus;

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'APC',
      action: approved
        ? 'Visto Bueno APC otorgado por Dirección de Investigación — pasa a Autorización de Pago en Vicerrectoría'
        : nextStatus === 'DEVUELTO_CORRECCION'
          ? 'Solicitud APC devuelta para subsanación por Dirección de Investigación'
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
    if (!authorized && comments.length < 4) {
      return Response.json(
        { error: 'Debes indicar el motivo u observación detallada (mínimo 4 caracteres) para devolver o no autorizar el desembolso APC.' },
        { status: 400 }
      );
    }
    const negVicApcDisposition: 'DEVUELTO_CORRECCION' | 'RECHAZADO' =
      body.disposition === 'DEVOLVER' ? 'DEVUELTO_CORRECCION' : 'RECHAZADO';
    const nextStatus = authorized ? 'EN_GESTION_PAGO_TESORERIA' : negVicApcDisposition;

    art.apcService.vicerrectoriaAuth = {
      decidedBy: caller.fullName,
      decidedByEmail: caller.email,
      decidedAt: now,
      authorized,
      disposition: authorized ? 'APROBADO' : negVicApcDisposition,
      comments,
    };
    art.apcService.status = nextStatus;

    art.auditTrail.unshift({
      id: crypto.randomUUID(),
      at: now,
      actorName: caller.fullName,
      actorEmail: caller.email,
      actorRole: caller.role,
      service: 'APC',
      action: authorized
        ? 'Pago APC AUTORIZADO por Vicerrectoría — habilitado para desembolso en Compras/Contabilidad/Tesorería'
        : nextStatus === 'DEVUELTO_CORRECCION'
          ? 'Solicitud APC devuelta para subsanación desde Vicerrectoría'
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
      title: `Pago APC Ejecutado por Unisimón — ${updatedArt.articleCode}`,
      message: `Se registró el desembolso institucional de apoyo APC para "${updatedArt.title}". Recuerda notificar la publicación apenas aparezca con DOI/Scopus.`,
      actionUrl: '/solicitar?servicio=mis-tramites',
      entityCode: updatedArt.articleCode,
      actorName: caller.fullName,
      actorEmail: caller.email,
    });
    return Response.json({
      ok: true,
      article: canSeeMoney ? updatedArt : sanitizeScientificArticleFinancials(updatedArt),
    });
  }

  // 12. Servicio 4: Validación y cierre hacia Metri-K de Notificación de Publicación
  else if (action === 'validate_publication_report') {
    if (!canPublicationsEdit && !canProjectsEdit) {
      return Response.json({ error: 'Sin permisos para validar reportes de producción.' }, { status: 403 });
    }
    const newStatus = body.status || 'VALIDADA';
    const incomingObs = body.observations !== undefined ? cleanStr(body.observations) : undefined;
    if (newStatus === 'OBSERVADA' && cleanStr(body.observations).length < 4) {
      return Response.json(
        { error: 'Debes indicar la observación detallada (mínimo 4 caracteres) para solicitar subsanación del reporte de publicación.' },
        { status: 400 }
      );
    }

    if (
      (newStatus === 'VALIDADA' || newStatus === 'REPORTADA_METRIK') &&
      art.publicationReport.status === 'OBSERVADA' &&
      art.publicationReport.observations
    ) {
      art.publicationReport.decisionHistory = pushDecisionHistory(art.publicationReport.decisionHistory, {
        stage: 'Validación Bibliométrica Publicaciones',
        decidedBy: art.publicationReport.validatedBy || caller.fullName,
        decidedByEmail: art.publicationReport.validatedByEmail || caller.email,
        decidedAt: art.publicationReport.validatedAt || art.updatedAt || now,
        disposition: 'OBSERVADA',
        comments: art.publicationReport.observations,
      });
    }

    art.publicationReport.active = true;
    if (body.articleStage) art.publicationReport.articleStage = body.articleStage;
    if (body.doi !== undefined) art.publicationReport.doi = cleanStr(body.doi);
    if (body.publicUrl !== undefined) art.publicationReport.publicUrl = cleanStr(body.publicUrl);
    if (body.eidScopus !== undefined) art.publicationReport.eidScopus = cleanStr(body.eidScopus);
    if (body.volume !== undefined) art.publicationReport.volume = cleanStr(body.volume);
    if (body.bongaRepositoryUrl !== undefined) art.publicationReport.bongaRepositoryUrl = cleanStr(body.bongaRepositoryUrl);
    if (incomingObs !== undefined) art.publicationReport.observations = incomingObs;

    art.publicationReport.status = newStatus;
    if (newStatus === 'VALIDADA' || newStatus === 'REPORTADA_METRIK' || newStatus === 'OBSERVADA') {
      art.publicationReport.validatedBy = caller.fullName;
      art.publicationReport.validatedByEmail = caller.email;
      art.publicationReport.validatedAt = now;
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
      detail: incomingObs || undefined,
    });
  } else {
    return Response.json({ error: 'Acción no reconocida.' }, { status: 400 });
  }

  art.updatedAt = now;
  store.articles[idx] = recomputeArticleCosts(art);
  await saveArticlesStore(store, caller.email);

  // Emit real-time PostgreSQL notification + transactional email for workflow transitions
  const notifMap: Record<string, () => Promise<void>> = {
    return_or_reject_similarity: async () => {
      const isReject = art.similarityService.status === 'RECHAZADO_PUBLICACIONES';
      const rawReason = cleanStr(art.similarityService.formalReturn?.comments);
      const safeReason = scrubMonetaryMentions(rawReason);

      if (art.authorEmail) {
        await emitInstitutionalNotification({
          recipientEmail: art.authorEmail,
          category: 'similitud',
          severity: 'warning',
          title: isReject
            ? `Solicitud de similitud no procedente — ${art.articleCode}`
            : `Solicitud de similitud devuelta para subsanación formal — ${art.articleCode}`,
          message: isReject
            ? `El Departamento de Publicaciones cerró definitivamente la solicitud de similitud para "${art.title}". Motivo: ${safeReason}`
            : `Tu solicitud de similitud para "${art.title}" requiere ajuste formal antes de evaluar en Compilatio (no consume tus 3 intentos institucionales). Observación: ${safeReason}. Ingresa a tu Ventanilla Docente para subsanar.`,
          actionUrl: '/solicitar?servicio=mis-tramites',
          entityCode: art.articleCode,
          actorName: caller.fullName,
          actorEmail: caller.email,
        });
      }
      if (isReject) {
        await notifyEmailsUnique(
          [{ role: 'admin' }],
          {
            category: 'similitud',
            severity: 'warning',
            title: `Solicitud de similitud rechazada en Publicaciones — ${art.articleCode}`,
            message: `Se rechazó definitivamente la solicitud de similitud de "${art.title}" (${art.authorName}). Motivo: ${rawReason}`,
            actionUrl: '/articulos',
            entityCode: art.articleCode,
            actorName: caller.fullName,
            actorEmail: caller.email,
          }
        );
      }
    },
    review_similarity: async () => {
      if (!art.authorEmail) return;
      const latestSim =
        art.similarityService.attempts.length > 0
          ? art.similarityService.attempts[art.similarityService.attempts.length - 1]
          : undefined;
      const obs = scrubMonetaryMentions(cleanStr(latestSim?.observations));
      const pctLabel = art.similarityService.latestPercentage ?? 0;
      const attemptNum = latestSim?.attemptNumber || art.similarityService.currentAttempt || 1;
      const isApproved = art.similarityService.status === 'APROBADO';
      const isMaxAttempts = art.similarityService.status === 'RECHAZADO_MAX_INTENTOS';

      await emitInstitutionalNotification({
        recipientEmail: art.authorEmail,
        category: 'similitud',
        severity: isApproved ? 'success' : 'warning',
        title: isApproved
          ? `Similitud Compilatio Aprobada (${pctLabel}%) — ${art.articleCode}`
          : isMaxAttempts
            ? `Similitud Compilatio no superada en intento 3/3 (${pctLabel}%) — ${art.articleCode}`
            : `Similitud Compilatio requiere ajustes (${pctLabel}%) — ${art.articleCode}`,
        message: isApproved
          ? `El manuscrito "${art.title}" fue evaluado y aprobado en Compilatio Magister+ (${pctLabel}% ≤ 20%).${obs ? ` Observaciones: ${obs}` : ''}`
          : isMaxAttempts
            ? `El manuscrito "${art.title}" registró ${pctLabel}% (> 20%) en el intento final 3/3. Observaciones del evaluador: ${obs}`
            : `El manuscrito "${art.title}" registró ${pctLabel}% (> 20%) en el intento ${attemptNum} de 3. Observaciones para corregir: ${obs}. Carga la versión ajustada en tu Ventanilla Docente.`,
        actionUrl: '/solicitar?servicio=mis-tramites',
        entityCode: art.articleCode,
        actorName: caller.fullName,
        actorEmail: caller.email,
      });
    },
    translation_publications_review: async () => {
      const isReject = art.translationService.status === 'RECHAZADA_PUBLICACIONES';
      const rawReason = cleanStr(art.translationService.publicationsReview?.comments);
      const safeReason = scrubMonetaryMentions(rawReason);

      if (art.authorEmail) {
        await emitInstitutionalNotification({
          recipientEmail: art.authorEmail,
          category: 'traduccion',
          severity: 'warning',
          title: isReject
            ? `Solicitud de traducción ENAGO rechazada — ${art.articleCode}`
            : `Solicitud de traducción ENAGO devuelta para subsanación — ${art.articleCode}`,
          message: isReject
            ? `El Departamento de Publicaciones cerró como no procedente la solicitud de traducción/edición para "${art.title}". Motivo: ${safeReason}`
            : `Tu solicitud de traducción/edición para "${art.title}" requiere subsanación antes de cotizar ante ENAGO. Observación: ${safeReason}. Ingresa a tu Ventanilla Docente para actualizarla.`,
          actionUrl: '/solicitar?servicio=mis-tramites',
          entityCode: art.articleCode,
          actorName: caller.fullName,
          actorEmail: caller.email,
        });
      }
      if (isReject) {
        await notifyEmailsUnique(
          [{ role: 'admin' }],
          {
            category: 'traduccion',
            severity: 'warning',
            title: `Solicitud ENAGO rechazada en Publicaciones — ${art.articleCode}`,
            message: `Se rechazó definitivamente la solicitud de traducción de "${art.title}" (${art.authorName}). Motivo: ${rawReason}`,
            actionUrl: '/articulos',
            entityCode: art.articleCode,
            actorName: caller.fullName,
            actorEmail: caller.email,
          }
        );
      }
    },
    quote_translation: () =>
      emitInstitutionalNotification({
        recipientRole: 'director',
        category: 'traduccion',
        severity: 'info',
        title: `Cotización ENAGO (${art.translationService.inquiryCode}) pendiente de VoBo — ${art.articleCode}`,
        message: `Se registró cotización ENAGO por USD ${art.translationService.quotedAmountUSD} para "${art.title}" (${art.authorName}). Lista para aprobación en Bandeja Rápida.`,
        actionUrl: '/aprobaciones',
        entityCode: art.articleCode,
        actorName: caller.fullName,
        actorEmail: caller.email,
      }),
    director_translation_vobo: async () => {
      const approved = art.translationService.status === 'APROBADA_DIRECCION';
      const isReject = art.translationService.status === 'RECHAZADA_DIRECCION';
      const rawReason = cleanStr(art.translationService.directorDecision?.comments);
      const safeReason = scrubMonetaryMentions(rawReason);

      if (approved) {
        const title = `Cotización ${art.translationService.inquiryCode} aprobada por Dirección — Solicitar UNISIL a ENAGO`;
        const message = `Dirección de Investigación aprobó la cotización ${art.translationService.inquiryCode} de "${art.title}" (${art.articleCode}). Confirme la orden ante ENAGO para que generen el código UNISIL y regístrelo en el expediente.`;
        await notifyEmailsUnique(
          [
            { role: 'coord_proyectos' },
            { email: art.assignedProfessionalEmail },
          ],
          {
            category: 'traduccion',
            severity: 'success',
            title,
            message,
            actionUrl: '/articulos',
            entityCode: art.articleCode,
            actorName: caller.fullName,
            actorEmail: caller.email,
          }
        );
      } else {
        const internalTitle = isReject
          ? `Cotización ENAGO ${art.translationService.inquiryCode || ''} rechazada en Dirección — ${art.articleCode}`
          : `Cotización ENAGO ${art.translationService.inquiryCode || ''} devuelta para subsanación — ${art.articleCode}`;
        const internalMsg = `Dirección de Investigación ${isReject ? 'rechazó' : 'devolvió para subsanación'} la solicitud ENAGO de "${art.title}" (${art.authorName}). Motivo: ${rawReason}`;
        const mentorMsg = `Dirección de Investigación ${isReject ? 'rechazó' : 'devolvió para subsanación'} la solicitud ENAGO de "${art.title}" (${art.authorName}). Motivo: ${safeReason}`;

        await notifyEmailsUnique(
          [
            { role: 'coord_proyectos' },
            { role: 'admin' },
            { email: art.assignedProfessionalEmail, message: mentorMsg },
          ],
          {
            category: 'traduccion',
            severity: 'warning',
            title: internalTitle,
            message: internalMsg,
            actionUrl: '/articulos',
            entityCode: art.articleCode,
            actorName: caller.fullName,
            actorEmail: caller.email,
          }
        );

        if (art.authorEmail) {
          await emitInstitutionalNotification({
            recipientEmail: art.authorEmail,
            category: 'traduccion',
            severity: 'warning',
            title: isReject
              ? `Solicitud de traducción ENAGO no aprobada — ${art.articleCode}`
              : `Solicitud de traducción ENAGO devuelta para subsanación — ${art.articleCode}`,
            message: isReject
              ? `Tu solicitud de traducción/edición para "${art.title}" fue cerrada como no aprobada por Dirección de Investigación. Motivo: ${safeReason}`
              : `Tu solicitud de traducción/edición para "${art.title}" requiere subsanación tras revisión de Dirección de Investigación. Motivo: ${safeReason}. Ingresa a tu Ventanilla Docente para realizar los ajustes.`,
            actionUrl: '/solicitar?servicio=mis-tramites',
            entityCode: art.articleCode,
            actorName: caller.fullName,
            actorEmail: caller.email,
          });
        }
      }
    },
    apc_publications_review: async () => {
      const status = art.apcService.status;
      const rawReason = cleanStr(art.apcService.publicationsReview?.comments);
      const safeReason = scrubMonetaryMentions(rawReason);

      if (status === 'EN_REVISION_PROYECTOS') {
        await emitInstitutionalNotification({
          recipientRole: 'coord_proyectos',
          category: 'apc',
          severity: 'info',
          title: `Solicitud APC validada por Publicaciones — ${art.articleCode}`,
          message: `El artículo "${art.title}" (${art.authorName}) superó lineamientos editoriales y pasa a verificación bancaria/factura en Proyectos.`,
          actionUrl: '/articulos',
          entityCode: art.articleCode,
          actorName: caller.fullName,
          actorEmail: caller.email,
        });
      } else {
        const isReject = status === 'RECHAZADO';
        if (art.authorEmail) {
          await emitInstitutionalNotification({
            recipientEmail: art.authorEmail,
            category: 'apc',
            severity: 'warning',
            title: isReject
              ? `Solicitud de apoyo APC rechazada — ${art.articleCode}`
              : `Solicitud APC devuelta para subsanación — ${art.articleCode}`,
            message: isReject
              ? `Tu solicitud de apoyo APC para "${art.title}" fue cerrada como no procedente tras verificación de lineamientos editoriales. Motivo: ${safeReason}`
              : `Tu solicitud de apoyo APC para "${art.title}" registra observaciones documentales por subsanar: ${safeReason}. Ingresa a tu Ventanilla Docente para corregir.`,
            actionUrl: '/solicitar?servicio=mis-tramites',
            entityCode: art.articleCode,
            actorName: caller.fullName,
            actorEmail: caller.email,
          });
        }
        if (isReject) {
          await notifyEmailsUnique(
            [{ role: 'admin' }],
            {
              category: 'apc',
              severity: 'warning',
              title: `Solicitud APC rechazada en Publicaciones — ${art.articleCode}`,
              message: `Se rechazó definitivamente la solicitud APC de "${art.title}" (${art.authorName}). Motivo: ${rawReason}`,
              actionUrl: '/articulos',
              entityCode: art.articleCode,
              actorName: caller.fullName,
              actorEmail: caller.email,
            }
          );
        }
      }
    },
    apc_projects_review: async () => {
      const bankVerified = art.apcService.status === 'PENDIENTE_VOBO_DIRECCION';
      const isReject = art.apcService.status === 'RECHAZADO';
      const rawReason = cleanStr(art.apcService.projectsReview?.comments);
      const safeReason = scrubMonetaryMentions(rawReason);

      if (bankVerified) {
        await emitInstitutionalNotification({
          recipientRole: 'director',
          category: 'apc',
          severity: 'info',
          title: `Pago APC verificado por Proyectos (Pendiente VoBo Dirección) — ${art.articleCode}`,
          message: `Datos bancarios y factura verificados para "${art.title}" (${art.authorName}). Pendiente Visto Bueno de Dirección.`,
          actionUrl: '/aprobaciones',
          entityCode: art.articleCode,
          actorName: caller.fullName,
          actorEmail: caller.email,
        });
      } else {
        await notifyEmailsUnique(
          [
            { role: 'admin' },
            {
              email: art.assignedProfessionalEmail,
              message: `Verificación financiera en Proyectos ${isReject ? 'rechazó' : 'devolvió para subsanación'} la solicitud APC de "${art.title}" (${art.authorName}). Motivo: ${safeReason}`,
            },
          ],
          {
            category: 'apc',
            severity: 'warning',
            title: isReject
              ? `Solicitud APC rechazada en Proyectos — ${art.articleCode}`
              : `Observación financiera en solicitud APC — ${art.articleCode}`,
            message: `Verificación financiera en Proyectos ${isReject ? 'rechazó' : 'devolvió para subsanación'} la solicitud APC de "${art.title}" (${art.authorName}). Motivo: ${rawReason}`,
            actionUrl: '/articulos',
            entityCode: art.articleCode,
            actorName: caller.fullName,
            actorEmail: caller.email,
          }
        );

        if (art.authorEmail) {
          await emitInstitutionalNotification({
            recipientEmail: art.authorEmail,
            category: 'apc',
            severity: 'warning',
            title: isReject
              ? `Solicitud de apoyo APC no aprobada — ${art.articleCode}`
              : `Observación en solicitud APC (requiere subsanación) — ${art.articleCode}`,
            message: isReject
              ? `Tu solicitud de apoyo APC para "${art.title}" fue rechazada en verificación documental/financiera. Motivo: ${safeReason}`
              : `Tu solicitud de apoyo APC para "${art.title}" presenta observaciones en factura o datos de transferencia: ${safeReason}. Ingresa a tu Ventanilla Docente para subsanar.`,
            actionUrl: '/solicitar?servicio=mis-tramites',
            entityCode: art.articleCode,
            actorName: caller.fullName,
            actorEmail: caller.email,
          });
        }
      }
    },
    director_apc_vobo: async () => {
      const approved = art.apcService.status === 'PENDIENTE_AUTORIZACION_VICERRECTORIA';
      const isReject = art.apcService.status === 'RECHAZADO';
      const rawReason = cleanStr(art.apcService.directorVoBo?.comments);
      const safeReason = scrubMonetaryMentions(rawReason);

      if (approved) {
        await emitInstitutionalNotification({
          recipientRole: 'gestor_firmas',
          category: 'apc',
          severity: 'info',
          title: `Pago APC con VoBo Dirección (Pendiente Autorización Vicerrectoría) — ${art.articleCode}`,
          message: `El expediente "${art.title}" (${art.authorName}) recibió VoBo de Dirección y pasó a decisión de Vicerrectoría de Investigación.`,
          actionUrl: '/aprobaciones',
          entityCode: art.articleCode,
          actorName: caller.fullName,
          actorEmail: caller.email,
        });
      } else {
        await notifyEmailsUnique(
          [
            { role: 'admin' },
            { role: 'coord_proyectos' },
            {
              email: art.assignedProfessionalEmail,
              message: `Dirección de Investigación ${isReject ? 'no aprobó' : 'devolvió para subsanación'} la solicitud APC de "${art.title}" (${art.authorName}). Motivo: ${safeReason}`,
            },
          ],
          {
            category: 'apc',
            severity: 'warning',
            title: isReject
              ? `Solicitud APC no aprobada en Dirección — ${art.articleCode}`
              : `Solicitud APC devuelta para subsanación en Dirección — ${art.articleCode}`,
            message: `Dirección de Investigación ${isReject ? 'no aprobó' : 'devolvió para subsanación'} la solicitud APC de "${art.title}" (${art.authorName}). Motivo: ${rawReason}`,
            actionUrl: '/articulos',
            entityCode: art.articleCode,
            actorName: caller.fullName,
            actorEmail: caller.email,
          }
        );

        if (art.authorEmail) {
          await emitInstitutionalNotification({
            recipientEmail: art.authorEmail,
            category: 'apc',
            severity: 'warning',
            title: isReject
              ? `Solicitud de apoyo APC no aprobada — ${art.articleCode}`
              : `Solicitud de apoyo APC devuelta para subsanación — ${art.articleCode}`,
            message: isReject
              ? `Tu solicitud de apoyo APC para "${art.title}" fue cerrada como no aprobada por Dirección de Investigación. Motivo: ${safeReason}`
              : `Tu solicitud de apoyo APC para "${art.title}" requiere subsanación tras revisión de Dirección de Investigación. Motivo: ${safeReason}. Ingresa a tu Ventanilla Docente para realizar los ajustes.`,
            actionUrl: '/solicitar?servicio=mis-tramites',
            entityCode: art.articleCode,
            actorName: caller.fullName,
            actorEmail: caller.email,
          });
        }
      }
    },
    vicerrectoria_apc_authorize: async () => {
      const authorized = art.apcService.status === 'EN_GESTION_PAGO_TESORERIA';
      const isReject = art.apcService.status === 'RECHAZADO';
      const rawReason = cleanStr(art.apcService.vicerrectoriaAuth?.comments);
      const safeReason = scrubMonetaryMentions(rawReason);

      if (authorized) {
        await emitInstitutionalNotification({
          recipientRole: 'coord_proyectos',
          category: 'apc',
          severity: 'success',
          title: `Pago APC Autorizado por Vicerrectoría — ${art.articleCode}`,
          message: `Vicerrectoría autorizó el desembolso APC de "${art.title}" (${art.authorName}). Habilitado para giro en Tesorería.`,
          actionUrl: '/articulos',
          entityCode: art.articleCode,
          actorName: caller.fullName,
          actorEmail: caller.email,
        });
      } else {
        await notifyEmailsUnique(
          [
            { role: 'admin' },
            { role: 'coord_proyectos' },
            { role: 'director' },
            {
              email: art.assignedProfessionalEmail,
              message: `Vicerrectoría de Investigación ${isReject ? 'no autorizó' : 'devolvió para subsanación'} el apoyo APC de "${art.title}" (${art.authorName}). Motivo: ${safeReason}`,
            },
          ],
          {
            category: 'apc',
            severity: 'warning',
            title: isReject
              ? `Pago APC no autorizado en Vicerrectoría — ${art.articleCode}`
              : `Solicitud APC devuelta para subsanación desde Vicerrectoría — ${art.articleCode}`,
            message: `Vicerrectoría de Investigación ${isReject ? 'no autorizó' : 'devolvió para subsanación'} el apoyo APC de "${art.title}" (${art.authorName}). Motivo: ${rawReason}`,
            actionUrl: '/articulos',
            entityCode: art.articleCode,
            actorName: caller.fullName,
            actorEmail: caller.email,
          }
        );

        if (art.authorEmail) {
          await emitInstitutionalNotification({
            recipientEmail: art.authorEmail,
            category: 'apc',
            severity: 'warning',
            title: isReject
              ? `Solicitud de apoyo APC no autorizada — ${art.articleCode}`
              : `Solicitud de apoyo APC devuelta para subsanación — ${art.articleCode}`,
            message: isReject
              ? `Tu solicitud de apoyo APC para "${art.title}" no fue autorizada en Vicerrectoría de Investigación. Motivo: ${safeReason}`
              : `Tu solicitud de apoyo APC para "${art.title}" fue devuelta desde Vicerrectoría de Investigación para subsanación. Motivo: ${safeReason}. Ingresa a tu Ventanilla Docente para realizar los ajustes.`,
            actionUrl: '/solicitar?servicio=mis-tramites',
            entityCode: art.articleCode,
            actorName: caller.fullName,
            actorEmail: caller.email,
          });
        }
      }
    },
    save_translation_mentor_sheet: async () => {
      await Promise.all([
        emitInstitutionalNotification({
          recipientRole: 'coord_proyectos',
          category: 'traduccion',
          severity: 'info',
          title: `Ficha de mentor lista para cotizar ENAGO — ${art.articleCode}`,
          message: `${caller.fullName} completó la verificación técnica de "${art.title}" (${art.authorName}). Pendiente registrar cotización INQ.`,
          actionUrl: `/articulos?tab=expedientes`,
          entityCode: art.articleCode,
          actorName: caller.fullName,
          actorEmail: caller.email,
        }),
        emitInstitutionalNotification({
          recipientRole: 'admin',
          category: 'traduccion',
          severity: 'info',
          title: `Ficha de mentor lista para cotizar ENAGO — ${art.articleCode}`,
          message: `${caller.fullName} completó la verificación técnica de "${art.title}" (${art.authorName}). Pendiente registrar cotización INQ.`,
          actionUrl: `/articulos?tab=expedientes`,
          entityCode: art.articleCode,
          actorName: caller.fullName,
          actorEmail: caller.email,
        }),
      ]);
    },
    validate_publication_report: async () => {
      if (!art.authorEmail) return;
      const repStatus = art.publicationReport.status;
      const obs = scrubMonetaryMentions(cleanStr(art.publicationReport.observations));

      if (repStatus === 'OBSERVADA') {
        await emitInstitutionalNotification({
          recipientEmail: art.authorEmail,
          category: 'minciencias',
          severity: 'warning',
          title: `Observación en Reporte de Publicación — ${art.articleCode}`,
          message: `Tu notificación de publicación para "${art.title}" requiere verificar o completar metadatos/DOI: ${obs}. Ingresa a tu Ventanilla Docente para subsanar.`,
          actionUrl: '/solicitar?servicio=mis-tramites',
          entityCode: art.articleCode,
          actorName: caller.fullName,
          actorEmail: caller.email,
        });
      } else if (repStatus === 'VALIDADA' || repStatus === 'REPORTADA_METRIK') {
        await emitInstitutionalNotification({
          recipientEmail: art.authorEmail,
          category: 'minciencias',
          severity: 'success',
          title: `Reporte de Publicación Validado — ${art.articleCode}`,
          message: `El Departamento de Publicaciones validó la notificación de publicación de "${art.title}"${art.publicationReport.doi ? ` (DOI: ${art.publicationReport.doi})` : ''}.`,
          actionUrl: '/solicitar?servicio=mis-tramites',
          entityCode: art.articleCode,
          actorName: caller.fullName,
          actorEmail: caller.email,
        });
      }
    },
  };
  if (notifMap[action]) {
    await notifMap[action]();
  }

  return Response.json({
    ok: true,
    article: canSeeMoney
      ? store.articles[idx]
      : sanitizeScientificArticleFinancials(store.articles[idx]),
  });
}
