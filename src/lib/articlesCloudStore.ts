import { createClient } from '@supabase/supabase-js';
import { recomputeArticleCosts, type ScientificArticle } from './articlesTypesAndConstants';

export const ARTICLES_BUCKET = 'articles_files';
const ARTICLES_STORE_PATH = 'state/articles_store.json';
const SYNCED_APC_PATH = 'state/synced_apc_payments.json';
const SYNCED_TRANSLATIONS_PATH = 'state/synced_translation_orders.json';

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

export async function loadArticlesStore(): Promise<ArticlesStorePayload> {
  const admin = getArticlesServiceClient();
  const { data: blob, error } = await admin.storage.from(ARTICLES_BUCKET).download(ARTICLES_STORE_PATH);
  if (error || !blob) {
    return {
      updatedAt: new Date().toISOString(),
      updatedBy: 'system',
      lastSequence: 0,
      articles: [],
    };
  }
  try {
    const parsed = JSON.parse(await blob.text());
    if (parsed && Array.isArray(parsed.articles)) {
      return {
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        updatedBy: parsed.updatedBy || 'system',
        lastSequence: Number(parsed.lastSequence || parsed.articles.length || 0),
        articles: parsed.articles.map((a: ScientificArticle) => recomputeArticleCosts(a)),
      };
    }
  } catch {
    // Return empty store on parse error
  }
  return {
    updatedAt: new Date().toISOString(),
    updatedBy: 'system',
    lastSequence: 0,
    articles: [],
  };
}

export async function saveArticlesStore(store: ArticlesStorePayload, updatedBy: string): Promise<void> {
  const admin = getArticlesServiceClient();
  const normalized: ArticlesStorePayload = {
    updatedAt: new Date().toISOString(),
    updatedBy,
    lastSequence: store.lastSequence,
    articles: store.articles.map((a) => recomputeArticleCosts(a)),
  };
  const buf = Buffer.from(JSON.stringify(normalized, null, 2), 'utf8');
  const { error } = await admin.storage.from(ARTICLES_BUCKET).upload(ARTICLES_STORE_PATH, buf, {
    contentType: 'application/json',
    upsert: true,
  });
  if (error) {
    throw new Error(error.message);
  }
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

export async function loadSyncedApcPayments(): Promise<any[]> {
  const admin = getArticlesServiceClient();
  const { data: blob, error } = await admin.storage.from(ARTICLES_BUCKET).download(SYNCED_APC_PATH);
  if (error || !blob) return [];
  try {
    const parsed = JSON.parse(await blob.text());
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function upsertSyncedApcPaymentFromArticle(article: ScientificArticle): Promise<void> {
  if (!article.apcService?.active || article.apcService.status !== 'PAGADO') return;
  const admin = getArticlesServiceClient();
  const current = await loadSyncedApcPayments();
  const recordId = `APC-ART-${article.articleCode}`;
  const newPayment = {
    id: recordId,
    year: article.year || new Date().getFullYear(),
    investigador: article.authorName,
    cedula: article.docId,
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
    facultad: article.faculty.replace(/^Facultad de /, ''),
    centro_investigacion: article.researchCenter || null,
    autor_correspondencia: article.correspondingAuthorName || article.authorName,
    afiliacion_institucional: article.complianceChecklist?.['L1_AFILIACION'] === 'CUMPLE' ? 'Cumple' : 'Revisada',
    grupo_investigacion: article.groupName || null,
    observaciones: `Sincronizado desde Trazabilidad de Artículos (${article.articleCode})`,
  };
  const next = [newPayment, ...current.filter((p: any) => p.id !== recordId)];
  await admin.storage.from(ARTICLES_BUCKET).upload(
    SYNCED_APC_PATH,
    Buffer.from(JSON.stringify(next, null, 2), 'utf8'),
    { contentType: 'application/json', upsert: true }
  );
}

export async function loadSyncedTranslationOrders(): Promise<any[]> {
  const admin = getArticlesServiceClient();
  const { data: blob, error } = await admin.storage.from(ARTICLES_BUCKET).download(SYNCED_TRANSLATIONS_PATH);
  if (error || !blob) return [];
  try {
    const parsed = JSON.parse(await blob.text());
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function upsertSyncedTranslationFromArticle(article: ScientificArticle): Promise<void> {
  const ts = article.translationService;
  if (!ts?.active || !ts.unisilCode) return;
  const admin = getArticlesServiceClient();
  const current = await loadSyncedTranslationOrders();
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
    requested_by: article.assignedProfessionalName || 'Publicaciones',
    researcher_email: article.authorEmail || null,
    researcher_team: article.authorName || null,
    manuscript_title: article.title || null,
    journal: article.journalName || null,
    quartile: article.quartile === 'S/C' ? null : article.quartile,
    facultad: article.faculty || null,
    notes: `Trazabilidad ${article.articleCode}${ts.inquiryCode ? ` · Cotización ${ts.inquiryCode}` : ''}`,
  };

  const next = [order, ...current.filter((o: any) => o.id !== assignmentNumber)];
  await admin.storage.from(ARTICLES_BUCKET).upload(
    SYNCED_TRANSLATIONS_PATH,
    Buffer.from(JSON.stringify(next, null, 2), 'utf8'),
    { contentType: 'application/json', upsert: true }
  );
}
