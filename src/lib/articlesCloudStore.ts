import { createClient } from '@supabase/supabase-js';
import {
  extractArticleServiceActionRequired,
  recomputeArticleCosts,
  type ScientificArticle,
} from './articlesTypesAndConstants';
import { normalizeUnisimonFaculty } from './unisimonFaculties';
import { buildRelationalLookupMaps, cleanDigits } from './docentesRelationalEngine';
import { getOrComputeServerCache, invalidateServerCache } from './fastModuleCache';

export const ARTICLES_BUCKET = 'articles_files';

export interface ArticlesStorePayload {
  updatedAt: string;
  updatedBy: string;
  lastSequence: number;
  articles: ScientificArticle[];
}

export function getArticlesServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function loadArticlesStore(forceRefresh = false): Promise<ArticlesStorePayload> {
  return getOrComputeServerCache(
    'articles-store',
    'operativo',
    async () => {
      const admin = getArticlesServiceClient();
      const { data: rows, error } = await admin
        .from('manuscript_dossiers')
        .select('id, article_code, year, payload, updated_by, updated_at, created_at')
        .eq('origin_kind', 'operativo')
        .order('created_at', { ascending: false });

      if (error) {
        throw new Error(`[manuscript_dossiers] ${error.message}`);
      }

      if (!rows || rows.length === 0) {
        return {
          updatedAt: new Date().toISOString(),
          updatedBy: 'postgresql',
          lastSequence: 0,
          articles: [],
        };
      }

      let maxSeq = rows.length;
      let latestUpdated = rows[0]?.updated_at || new Date().toISOString();
      let latestBy = rows[0]?.updated_by || 'postgresql';

      const articles: ScientificArticle[] = rows.map((r) => {
        const codeMatch = String(r.article_code || '').match(/(\d+)$/);
        if (codeMatch) {
          const seqNum = parseInt(codeMatch[1], 10);
          if (!isNaN(seqNum) && seqNum > maxSeq) maxSeq = seqNum;
        }
        if (r.updated_at && r.updated_at > latestUpdated) {
          latestUpdated = r.updated_at;
          latestBy = r.updated_by || latestBy;
        }
        return recomputeArticleCosts(r.payload as ScientificArticle);
      });

      return {
        updatedAt: latestUpdated,
        updatedBy: latestBy,
        lastSequence: maxSeq,
        articles,
      };
    },
    { forceRefresh }
  );
}

export async function saveArticlesStore(store: ArticlesStorePayload, updatedBy: string): Promise<void> {
  const admin = getArticlesServiceClient();
  const maps = await buildRelationalLookupMaps(admin);
  const nowIso = new Date().toISOString();

  const normalizedArticles = store.articles.map((a) => recomputeArticleCosts(a));
  const { data: existingRows } = await admin
    .from('manuscript_dossiers')
    .select('id')
    .eq('origin_kind', 'operativo');
  const incomingIds = new Set(normalizedArticles.map((a) => a.id));
  const removedIds = (existingRows || [])
    .map((r: { id: string }) => r.id)
    .filter((id: string) => !incomingIds.has(id));

  if (removedIds.length > 0) {
    await admin.from('manuscript_dossiers').delete().in('id', removedIds);
  }

  if (normalizedArticles.length === 0) return;

  const rowsToUpsert = normalizedArticles.map((a) => {
    const resMatch = maps.findResearcher({
      cedula: a.docId,
      email: a.authorEmail,
      name: a.authorName,
    });
    const canonFac = normalizeUnisimonFaculty(a.faculty, a.program || '', {
      fallback: resMatch?.faculty || 'Ciencias Jurídicas y Sociales',
    });
    const facId = maps.facultyNameToId.get(canonFac) || null;
    const staff = maps.resolveStaffId(a.assignedProfessionalEmail || a.assignedProfessionalName);
    const cleanPayload: ScientificArticle = {
      ...a,
      faculty: canonFac,
    };
    const isPub =
      a.publicationReport?.articleStage === 'PUBLICADO' ||
      a.publicationReport?.articleStage === 'INDEXADO' ||
      Boolean(a.publicationReport?.eidScopus);
    const actionSummary = extractArticleServiceActionRequired(cleanPayload);
    const hasActiveServiceInProgress =
      (Boolean(cleanPayload.similarityService?.active) &&
        (cleanPayload.similarityService.status === 'SOLICITADO' ||
          cleanPayload.similarityService.status === 'EN_REVISION')) ||
      (Boolean(cleanPayload.translationService?.active) &&
        (cleanPayload.translationService.status === 'SOLICITADO' ||
          cleanPayload.translationService.status === 'COTIZANDO_ENAGO' ||
          cleanPayload.translationService.status === 'PENDIENTE_VOBO_DIRECCION' ||
          cleanPayload.translationService.status === 'APROBADA_DIRECCION' ||
          cleanPayload.translationService.status === 'EN_TRADUCCION_PROVEEDOR' ||
          cleanPayload.translationService.status === 'REQUIERE_AJUSTE_PROVEEDOR')) ||
      (Boolean(cleanPayload.apcService?.active) &&
        (cleanPayload.apcService.status === 'SOLICITADO' ||
          cleanPayload.apcService.status === 'EN_REVISION_PUBLICACIONES' ||
          cleanPayload.apcService.status === 'EN_REVISION_PROYECTOS' ||
          cleanPayload.apcService.status === 'PENDIENTE_VOBO_DIRECCION' ||
          cleanPayload.apcService.status === 'PENDIENTE_AUTORIZACION_VICERRECTORIA' ||
          cleanPayload.apcService.status === 'EN_GESTION_PAGO_TESORERIA')) ||
      (Boolean(cleanPayload.publicationReport?.active) &&
        (cleanPayload.publicationReport.status === 'RECIBIDA' ||
          cleanPayload.publicationReport.status === 'VALIDADA' ||
          cleanPayload.publicationReport.status === 'REPORTADA_METRIK'));

    const stage = isPub
      ? 'PUBLICADO_SCOPUS'
      : a.apcService?.status === 'PAGADO'
        ? 'APC_FINANCIADO'
        : actionSummary.hasSubsanacionPending
          ? 'EN_SUBSANACION'
          : actionSummary.hasTerminalRejection && !hasActiveServiceInProgress
            ? 'RECHAZADO'
            : a.translationService?.active
              ? 'EN_TRADUCCION'
              : a.similarityService?.active
                ? 'EN_SIMILITUD'
                : 'RADICADO';

    return {
      id: a.id,
      article_code: a.articleCode,
      year: Number(a.year || new Date().getFullYear()),
      origin_kind: 'operativo',
      researcher_id: resMatch?.id || null,
      faculty_id: facId,
      assigned_staff_id: staff?.id || null,
      doc_id: cleanDigits(a.docId) || a.docId || null,
      author_name: a.authorName || 'Investigador Unisimón',
      author_email: a.authorEmail || null,
      faculty_name: canonFac,
      campus: a.campus || 'Barranquilla',
      title: a.title || 'Manuscrito en proceso',
      journal_name: a.journalName || null,
      issn: a.issn || null,
      quartile: a.quartile || null,
      apc_cost_cop: Number(a.apcService?.paidAmountCOP || 0),
      translation_cost_usd: Number(a.translationService?.quotedAmountUSD || 0),
      has_similarity: Boolean(a.similarityService?.active),
      has_translation: Boolean(a.translationService?.active),
      has_apc: Boolean(a.apcService?.active && a.apcService?.status === 'PAGADO'),
      in_scopus: isPub,
      has_unisimon_afid: a.complianceChecklist?.['L1_AFILIACION'] !== 'NO_CUMPLE' && isPub,
      scopus_eid: a.publicationReport?.eidScopus || null,
      scopus_doi: a.publicationReport?.doi || null,
      pipeline_stage: stage,
      payload: cleanPayload,
      updated_by: updatedBy,
      created_at: a.createdAt || nowIso,
      updated_at: a.updatedAt || nowIso,
    };
  });

  const { error } = await admin.from('manuscript_dossiers').upsert(rowsToUpsert, { onConflict: 'id' });
  if (error) {
    throw new Error(error.message);
  }
  invalidateServerCache();
}

export async function uploadArticleAttachment(params: {
  articleCode: string;
  kind: string;
  file: File;
}): Promise<{ url: string; fileName: string }> {
  const { articleCode, kind, file } = params;
  const admin = getArticlesServiceClient();
  const safeCode = (articleCode || 'general').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `attachments/${safeCode}/${kind}_${Date.now()}_${safeName}`;
  const buf = Buffer.from(await file.arrayBuffer());

  const { error } = await admin.storage.from(ARTICLES_BUCKET).upload(storagePath, buf, {
    contentType: file.type || 'application/octet-stream',
    upsert: true,
  });
  if (error) {
    throw new Error(error.message);
  }
  const { data: pub } = admin.storage.from(ARTICLES_BUCKET).getPublicUrl(storagePath);
  return { url: pub.publicUrl, fileName: file.name };
}

export async function loadSyncedApcPayments(): Promise<Record<string, unknown>[]> {
  return [];
}

export async function upsertSyncedApcPaymentFromArticle(article: ScientificArticle): Promise<void> {
  if (!article.apcService?.active || article.apcService.status !== 'PAGADO') return;
  const admin = getArticlesServiceClient();
  const maps = await buildRelationalLookupMaps(admin);
  const resMatch = maps.findResearcher({
    cedula: article.docId,
    email: article.authorEmail,
    name: article.authorName,
  });
  const canonFac = normalizeUnisimonFaculty(article.faculty, article.program || '', {
    fallback: resMatch?.faculty || 'Ciencias de la Salud',
  });
  const facId = maps.facultyNameToId.get(canonFac) || null;
  const recordId = `APC-ART-${article.articleCode}`;

  const newPayment = {
    id: recordId,
    year: article.year || new Date().getFullYear(),
    investigador: article.authorName,
    cedula: cleanDigits(article.docId) || resMatch?.doc_id || article.docId || null,
    fecha_autorizacion: article.apcService.vicerrectoriaAuth?.decidedAt?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    autorizado_por: article.apcService.vicerrectoriaAuth?.decidedBy || 'Vicerrectoría de Investigación',
    articulo: article.title,
    revista: article.journalName,
    issn: article.issn || null,
    beneficiario: article.apcService.beneficiaryPublisher || article.publisher || article.journalName,
    valor_factura_divisa:
      article.apcService.invoiceAmountOriginal && article.apcService.currency
        ? `${article.apcService.invoiceAmountOriginal} ${article.apcService.currency}`
        : null,
    moneda: article.apcService.currency || 'USD',
    monto_divisa: article.apcService.invoiceAmountOriginal || null,
    consecutivo_factura: article.apcService.invoiceNumber || null,
    codigo_interno: article.articleCode,
    orden_compra: article.apcService.purchaseOrder || null,
    fecha_pago: article.apcService.paidAt?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    cuartil: article.quartile || 'Q1',
    estado_solicitud: 'ATENDIDA',
    estado_final: 'PAGADA',
    valor_pagado_pesos: Number(article.apcService.paidAmountCOP || 0),
    valor_retenido_pesos: Number(article.apcService.withholdingCOP || 0),
    pais_origen: article.journalCountry || null,
    link_publicacion: article.publicationReport?.doi
      ? `https://doi.org/${article.publicationReport.doi.replace(/^https?:\/\/doi\.org\//i, '')}`
      : article.publicationReport?.publicUrl || article.journalUrl || null,
    programa_academico: article.program || null,
    facultad: canonFac,
    centro_investigacion: article.researchCenter || null,
    autor_correspondencia: article.correspondingAuthorName || article.authorName,
    afiliacion_institucional: article.complianceChecklist?.['L1_AFILIACION'] === 'CUMPLE' ? 'Cumple' : 'Revisada',
    grupo_investigacion: article.groupName || null,
    observaciones: `Sincronizado desde Trazabilidad de Artículos (${article.articleCode})`,
  };

  await admin.from('apc_payments').upsert(
    {
      id: recordId,
      year: newPayment.year,
      researcher_id: resMatch?.id || null,
      faculty_id: facId,
      manuscript_id: article.id,
      investigador: newPayment.investigador,
      cedula: newPayment.cedula,
      facultad: canonFac,
      programa_academico: newPayment.programa_academico,
      grupo_investigacion: newPayment.grupo_investigacion,
      articulo: newPayment.articulo,
      revista: newPayment.revista,
      issn: newPayment.issn,
      cuartil: newPayment.cuartil,
      beneficiario: newPayment.beneficiario,
      moneda: newPayment.moneda,
      monto_divisa: newPayment.monto_divisa,
      valor_pagado_pesos: newPayment.valor_pagado_pesos,
      valor_retenido_pesos: newPayment.valor_retenido_pesos,
      es_proyectado: false,
      estado_solicitud: newPayment.estado_solicitud,
      estado_final: newPayment.estado_final,
      fecha_autorizacion: newPayment.fecha_autorizacion,
      fecha_pago: newPayment.fecha_pago,
      autorizado_por: newPayment.autorizado_por,
      orden_compra: newPayment.orden_compra,
      payload: newPayment,
      updated_by: 'articles_sync',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
}

export async function loadSyncedTranslationOrders(): Promise<Record<string, unknown>[]> {
  return [];
}

export async function upsertSyncedTranslationFromArticle(article: ScientificArticle): Promise<void> {
  const ts = article.translationService;
  if (!ts?.active || !ts.unisilCode) return;
  const admin = getArticlesServiceClient();
  const maps = await buildRelationalLookupMaps(admin);
  const resMatch = maps.findResearcher({
    cedula: article.docId,
    email: article.authorEmail,
    name: article.authorName,
  });
  const mentorIdentifier =
    ts.mentorSheet?.completedByEmail ||
    ts.mentorSheet?.completedBy ||
    article.assignedProfessionalEmail ||
    article.assignedProfessionalName;
  const staff = maps.resolveStaffId(mentorIdentifier);
  const canonFac = normalizeUnisimonFaculty(article.faculty, article.program || '', {
    fallback: resMatch?.faculty || 'Ciencias Jurídicas y Sociales',
  });
  const facId = maps.facultyNameToId.get(canonFac) || null;

  const assignmentNumber = ts.unisilCode.trim();
  const confirmed = ts.directorDecision?.decidedAt?.slice(0, 10) || ts.quotedAt?.slice(0, 10) || article.createdAt.slice(0, 10);
  const delivered = ts.deliveredAt?.slice(0, 10) || null;
  const turnaround =
    confirmed && delivered
      ? Math.max(0, Math.round((new Date(delivered).getTime() - new Date(confirmed).getTime()) / 86400000))
      : null;
  const fee = Number(ts.quotedAmountUSD || 0);
  const isCompleted = ts.status === 'ENTREGADA_AUTOR' || ts.status === 'FINALIZADA';

  const order = {
    id: assignmentNumber,
    assignment_number: assignmentNumber,
    provider: 'ENAGO',
    membership_id: 'UNISIL',
    year: confirmed ? parseInt(confirmed.slice(0, 4), 10) : article.year,
    fee_usd: fee,
    quoted_off_deposit_usd: null,
    charged_to_deposit: fee > 0,
    confirmed_on: confirmed,
    delivered_on: delivered,
    turnaround_days: turnaround,
    service: ts.serviceType || 'Traducción + Edición',
    word_count: ts.wordCount || null,
    status: isCompleted ? 'Completado' : 'En proceso',
    inquiry_number: ts.inquiryCode || null,
    priority: 'Standard',
    requested_by:
      staff?.canonicalName ||
      ts.mentorSheet?.completedBy ||
      article.assignedProfessionalName ||
      'Publicaciones',
    researcher_email: article.authorEmail || null,
    researcher_team: article.authorName || null,
    investigador_estandarizado: article.authorName || null,
    cedula: cleanDigits(article.docId) || resMatch?.doc_id || null,
    manuscript_title: article.title || null,
    journal: article.journalName || null,
    quartile: article.quartile === 'S/C' ? null : article.quartile,
    facultad: canonFac,
    notes: `Trazabilidad ${article.articleCode}${ts.inquiryCode ? ` · Cotización ${ts.inquiryCode}` : ''}`,
  };

  await admin.from('translation_orders').upsert(
    {
      id: assignmentNumber,
      assignment_number: assignmentNumber,
      year: order.year,
      researcher_id: resMatch?.id || null,
      faculty_id: facId,
      requested_by_staff_id: staff?.id || null,
      manuscript_id: article.id,
      requested_by: order.requested_by,
      researcher_team: order.researcher_team,
      investigador_estandarizado: order.investigador_estandarizado,
      cedula: order.cedula,
      researcher_email: order.researcher_email,
      facultad: canonFac,
      manuscript_title: order.manuscript_title,
      journal: order.journal,
      quartile: order.quartile,
      service: order.service,
      status: order.status,
      word_count: order.word_count,
      fee_usd: order.fee_usd,
      fee_cop_estimado: Math.round(order.fee_usd * 3950),
      charged_to_deposit: order.charged_to_deposit,
      confirmed_on: order.confirmed_on,
      delivered_on: order.delivered_on,
      turnaround_days: order.turnaround_days,
      inquiry_number: order.inquiry_number,
      notes: order.notes,
      payload: order,
      updated_by: 'articles_sync',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
}
