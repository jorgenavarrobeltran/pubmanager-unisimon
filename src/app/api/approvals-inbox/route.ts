import { NextRequest, NextResponse } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { loadArticlesStore, saveArticlesStore } from '@/lib/articlesCloudStore';
import { fetchAllPgRows } from '@/lib/docentesRelationalEngine';
import {
  recomputeArticleCosts,
  type ApcServiceRecord,
  type ArticleAuditEntry,
  type MentorEnrichmentSheet,
  type ScientificArticle,
  type ServiceDecisionHistoryEntry,
} from '@/lib/articlesTypesAndConstants';
import {
  emitInstitutionalNotification,
  type NotificationCategory,
  type NotificationSeverity,
} from '@/lib/notificationsEngine';
import { invalidateServerCache } from '@/lib/fastModuleCache';
import {
  evaluateBatchApprovalJournalShield,
  type BatchJournalShieldSummary,
} from '@/lib/journalLossShield';
import { recomputeResearcherUnisimonMetricsFromDb } from '@/lib/unisimonProductionVerifier';
import {
  canViewProfessorFinancialInvestment,
  scrubMonetaryMentions,
} from '@/lib/roleAccessMatrix';

const ALLOWED_INBOX_ROLES = new Set([
  'admin',
  'vicerrector',
  'director',
  'coord_proyectos',
  'gestor_firmas',
  'editor_libros',
]);

type ApprovalItemKind =
  | 'ENAGO_VOBO_DIRECCION'
  | 'APC_PROYECTOS'
  | 'APC_VOBO_DIRECCION'
  | 'APC_AUTH_VICERRECTORIA'
  | 'CERT_EN_FIRMA'
  | 'CURACION_OBRA_DOCENTE';

function canActOnKind(role: string, email: string, kind: ApprovalItemKind): boolean {
  const cleanMail = (email || '').toLowerCase().trim();
  if (kind === 'CURACION_OBRA_DOCENTE') {
    return role === 'admin' || cleanMail === 'jorge.navarro@unisimon.edu.co';
  }
  if (role === 'admin') return true;
  if (kind === 'ENAGO_VOBO_DIRECCION' || kind === 'APC_VOBO_DIRECCION') {
    return cleanMail === 'nataly.galan@unisimon.edu.co';
  }
  if (kind === 'APC_PROYECTOS') {
    return role === 'coord_proyectos';
  }
  if (kind === 'APC_AUTH_VICERRECTORIA') {
    return (
      role === 'vicerrector' ||
      role === 'gestor_firmas' ||
      cleanMail === 'luis.ortizo@unisimon.edu.co'
    );
  }
  if (kind === 'CERT_EN_FIRMA') {
    return (
      role === 'vicerrector' ||
      role === 'gestor_firmas' ||
      role === 'editor_libros' ||
      cleanMail === 'luis.ortizo@unisimon.edu.co'
    );
  }
  return false;
}

function normAlphaNum(s?: string | null): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

interface InternalNotificationTarget {
  email?: string | null;
  role?: string | null;
  messageOverride?: string;
}

async function notifyUniqueInternalTargets(
  targets: InternalNotificationTarget[],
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
    const normMail = String(target.email || '').trim().toLowerCase();
    const normRole = String(target.role || '').trim();
    if (!normMail && !normRole) continue;

    if (normMail) {
      if (seenEmails.has(normMail)) continue;
      seenEmails.add(normMail);
    } else if (normRole) {
      if (seenRolesOnly.has(normRole)) continue;
      seenRolesOnly.add(normRole);
    }

    await emitInstitutionalNotification({
      recipientEmail: normMail || null,
      recipientRole: normRole || undefined,
      category: base.category,
      severity: base.severity,
      title: base.title,
      message: target.messageOverride ?? base.message,
      actionUrl: base.actionUrl,
      entityCode: base.entityCode,
      actorName: base.actorName,
      actorEmail: base.actorEmail,
    });
  }
}

interface BatchDecisionInput {
  kind?: ApprovalItemKind;
  id?: string;
  approved?: boolean;
  disposition?: string;
  comments?: string;
}

export interface ApprovalHistoryItem {
  id: string;
  at: string;
  stage: string;
  actorName: string;
  actorRole?: string;
  action: string;
  detail?: string | null;
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
}

export interface ApprovalLastReturnSummary {
  returnedBy: string;
  returnedAt?: string;
  reason: string;
  resolvedBy?: string | null;
  resolvedAt?: string | null;
  resolutionNote?: string | null;
}

interface CertificateSupportFile {
  label?: string | null;
  url?: string | null;
}

interface CertificateObservationRecord {
  at?: string;
  by?: string;
  byEmail?: string;
  kind?: string;
  note?: string;
  previousReviewNote?: string | null;
}

interface CertificateWorkflowHistoryRecord {
  id?: string;
  at?: string;
  stage?: string;
  actorName?: string;
  actorRole?: string;
  action?: string;
  detail?: string | null;
}

interface CertificateGeneratedData {
  projected_docx_url?: string | null;
  projected_docx_name?: string | null;
  projected_at?: string | null;
  projected_by?: string | null;
  sent_to_sign_at?: string | null;
  observed_at?: string | null;
  observed_by?: string | null;
  resubmitted_at?: string | null;
  resubmitted_by?: string | null;
  resolution_note?: string | null;
  signed_at?: string | null;
  signed_by_user?: string | null;
  signed_file_name?: string | null;
  support_files?: CertificateSupportFile[] | null;
  tracking_code?: string | null;
  verification_code?: string | null;
  facultad?: string | null;
  editorial?: string | null;
  workflow_status?: string | null;
  review_notes?: string | null;
  observation_history?: CertificateObservationRecord[];
  workflow_history?: CertificateWorkflowHistoryRecord[];
  [key: string]: unknown;
}

interface CertificateInboxRow {
  id: string;
  consecutive_number: number;
  certificate_type?: string | null;
  recipient_name?: string | null;
  recipient_cedula?: string | null;
  title_reference?: string | null;
  description?: string | null;
  editorial_type?: string | null;
  file_url?: string | null;
  generated_data?: CertificateGeneratedData | null;
  requester_name?: string | null;
  requester_email?: string | null;
  status: string;
  issue_date?: string | null;
  created_at?: string | null;
}

interface ApprovalInboxItem {
  uid: string;
  id: string;
  kind: ApprovalItemKind;
  kindLabel: string;
  certStatus?: string;
  consecutiveNumber?: number;
  code: string;
  secondaryCode: string | null;
  title: string;
  authorName?: string | null;
  recipientCedula?: string | null;
  authorEmail?: string | null;
  campus?: string | null;
  program?: string | null;
  faculty: string;
  journalOrPublisher?: string | null;
  journalTitle?: string | null;
  issn?: string | null;
  journalUrl?: string | null;
  journalShield?: BatchJournalShieldSummary | null;
  quartile: string | null;
  serviceDetail?: string;
  quotedAmountUSD?: number | null;
  amountLabel: string;
  requestedAt?: string | null;
  assignedMentorName?: string;
  canApprove: boolean;
  mentorSheet?: MentorEnrichmentSheet;
  projectsReview?: ApcServiceRecord['projectsReview'] | null;
  supports: Array<{ label: string; url: string }>;
  policyAlerts: string[];
  resubmissionCount: number;
  lastReturnSummary: ApprovalLastReturnSummary | null;
  historyEntries: ApprovalHistoryItem[];
}

function parseIsoMs(value?: string | null): number {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

function isSameTimestampWindow(
  a?: string | null,
  b?: string | null,
  toleranceMs = 5000,
): boolean {
  const msA = parseIsoMs(a);
  const msB = parseIsoMs(b);
  if (!msA || !msB) return false;
  return Math.abs(msA - msB) <= toleranceMs;
}

function classifyArticleHistoryTone(actionText: string): ApprovalHistoryItem['tone'] {
  const norm = normAlphaNum(actionText);
  if (
    /\b(rechazad[oa]s?|no aprobad[oa]s?|no autorizad[oa]s?|no superad[oa]s?|cierre definitivo)\b/.test(
      norm,
    )
  ) {
    return 'danger';
  }
  if (
    /\b(devuelt[oa]s?|observacion|observad[oa]s?|requiere ajustes|solicitan ajustes)\b/.test(
      norm,
    )
  ) {
    return 'warning';
  }
  if (
    /\b(aprobad[oa]s?|autorizad[oa]s?|verificad[oa]s?|otorgad[oa]s?|idonea)\b/.test(
      norm,
    )
  ) {
    return 'success';
  }
  if (
    /\b(subsanacion|subsanad[oa]s?|radicad[oa]s?|cotizacion|enviad[oa]s?|remitid[oa]s?|actualizacion de titulo)\b/.test(
      norm,
    )
  ) {
    return 'info';
  }
  return 'neutral';
}

function inferArticleHistoryStage(entry: ArticleAuditEntry): string {
  const roleLower = String(entry.actorRole || '').toLowerCase().trim();
  const actionNorm = normAlphaNum(entry.action);

  if (entry.service === 'REVISTA') return 'Idoneidad Editorial';
  if (entry.service === 'EXPEDIENTE') {
    return roleLower === 'investigador' ? 'Ventanilla Docente' : 'Expediente';
  }
  if (roleLower === 'investigador') return 'Ventanilla Docente';

  if (entry.service === 'APC') {
    if (
      roleLower === 'vicerrector' ||
      roleLower === 'gestor_firmas' ||
      /\bvicerrectoria\b/.test(actionNorm)
    ) {
      return 'Vicerrectoría de Investigación';
    }
    if (roleLower === 'director' || /\bdireccion de investigacion\b|\bvobo direccion\b|\ben direccion\b/.test(actionNorm)) {
      return 'Dirección de Investigación';
    }
    if (roleLower === 'coord_proyectos' || /\bverificacion financiera\b|\bpor proyectos\b|\ben proyectos\b/.test(actionNorm)) {
      return 'Coordinación de Proyectos';
    }
    return 'Publicaciones · APC';
  }

  if (entry.service === 'TRADUCCION') {
    if (roleLower === 'director' || /\bvobo direccion\b|\ben direccion\b|\baprobad[oa] por direccion\b/.test(actionNorm)) {
      return 'Dirección de Investigación';
    }
    if (roleLower === 'coord_proyectos') {
      return 'Coordinación de Proyectos';
    }
    return 'Publicaciones · ENAGO';
  }

  return entry.service;
}

function buildArticleApprovalEnrichment(
  art: ScientificArticle,
  serviceKey: 'TRADUCCION' | 'APC',
  canSeeMoney: boolean,
): {
  resubmissionCount: number;
  lastReturnSummary: ApprovalLastReturnSummary | null;
  historyEntries: ApprovalHistoryItem[];
} {
  const fmt = (text?: string | null): string => {
    if (!text) return '';
    const trimmed = String(text).trim();
    return canSeeMoney ? trimmed : scrubMonetaryMentions(trimmed);
  };

  const rawDecisions: ServiceDecisionHistoryEntry[] = [
    ...((serviceKey === 'TRADUCCION'
      ? art.translationService?.decisionHistory
      : art.apcService?.decisionHistory) || []),
  ];

  const appendUnarchivedDecision = (candidate: ServiceDecisionHistoryEntry) => {
    const exists = rawDecisions.some((d) =>
      isSameTimestampWindow(d.decidedAt, candidate.decidedAt),
    );
    if (!exists) rawDecisions.push(candidate);
  };

  if (serviceKey === 'TRADUCCION') {
    const dd = art.translationService?.directorDecision;
    if (dd && !dd.approved) {
      appendUnarchivedDecision({
        stage: 'Dirección de Investigación',
        decidedBy: dd.decidedBy,
        decidedByEmail: dd.decidedByEmail,
        decidedAt: dd.decidedAt,
        disposition: dd.disposition || 'DEVUELTA_CORRECCION',
        comments: dd.comments,
      });
    }
  } else {
    const dv = art.apcService?.directorVoBo;
    if (dv && !dv.approved) {
      appendUnarchivedDecision({
        stage: 'Dirección de Investigación',
        decidedBy: dv.decidedBy,
        decidedByEmail: dv.decidedByEmail,
        decidedAt: dv.decidedAt,
        disposition: dv.disposition || 'DEVUELTO_CORRECCION',
        comments: dv.comments,
      });
    }
    const va = art.apcService?.vicerrectoriaAuth;
    if (va && !va.authorized) {
      appendUnarchivedDecision({
        stage: 'Vicerrectoría de Investigación',
        decidedBy: va.decidedBy,
        decidedByEmail: va.decidedByEmail,
        decidedAt: va.decidedAt,
        disposition: va.disposition || 'DEVUELTO_CORRECCION',
        comments: va.comments,
      });
    }
  }

  const relevantAudit = (art.auditTrail || []).filter(
    (e) =>
      e.service === serviceKey ||
      e.service === 'EXPEDIENTE' ||
      e.service === 'REVISTA',
  );

  interface NormalizedReturnEvent {
    at: string;
    stage: string;
    actorName: string;
    reason: string;
  }

  const returnEvents: NormalizedReturnEvent[] = [];

  for (const dh of rawDecisions) {
    const dispUpper = String(dh.disposition || '').toUpperCase();
    if (dispUpper === 'APROBADO' || dispUpper === 'APROBADA') continue;
    returnEvents.push({
      at: dh.decidedAt,
      stage: dh.stage,
      actorName: dh.decidedBy || dh.stage || 'Revisión Institucional',
      reason: dh.comments || dh.disposition || 'Observación previa registrada.',
    });
  }

  for (const entry of relevantAudit) {
    if (entry.service !== serviceKey) continue;
    const tone = classifyArticleHistoryTone(entry.action);
    if (tone !== 'warning' && tone !== 'danger') continue;
    const alreadyTracked = returnEvents.some((re) =>
      isSameTimestampWindow(re.at, entry.at),
    );
    if (!alreadyTracked) {
      returnEvents.push({
        at: entry.at,
        stage: inferArticleHistoryStage(entry),
        actorName: entry.actorName || 'Revisión Institucional',
        reason: entry.detail || entry.action,
      });
    }
  }

  returnEvents.sort((a, b) => parseIsoMs(a.at) - parseIsoMs(b.at));
  const resubmissionCount = returnEvents.length;

  let lastReturnSummary: ApprovalLastReturnSummary | null = null;
  if (returnEvents.length > 0) {
    const lastRet = returnEvents[returnEvents.length - 1];
    const lastRetMs = parseIsoMs(lastRet.at);

    const postReturnEntries = relevantAudit
      .filter((e) => {
        if (e.service !== serviceKey && e.service !== 'EXPEDIENTE') return false;
        const t = classifyArticleHistoryTone(e.action);
        if (t === 'warning' || t === 'danger') return false;
        return parseIsoMs(e.at) > lastRetMs;
      })
      .sort((a, b) => parseIsoMs(a.at) - parseIsoMs(b.at));

    const profEntry = postReturnEntries.find(
      (e) =>
        String(e.actorRole || '').toLowerCase() === 'investigador' ||
        /\b(subsanacion|actualizacion de titulo)\b/.test(normAlphaNum(e.action)),
    );
    const staffEntry = [...postReturnEntries]
      .reverse()
      .find(
        (e) =>
          e.service === serviceKey &&
          String(e.actorRole || '').toLowerCase() !== 'investigador',
      );

    const noteParts: string[] = [];
    if (profEntry?.detail) {
      noteParts.push(fmt(profEntry.detail));
    } else if (
      profEntry &&
      /\bactualizacion de titulo\b/.test(normAlphaNum(profEntry.action))
    ) {
      noteParts.push(fmt(profEntry.action));
    }
    if (
      staffEntry?.detail &&
      staffEntry.detail.trim() !== profEntry?.detail?.trim()
    ) {
      noteParts.push(fmt(staffEntry.detail));
    }

    let resolutionNote: string | null =
      noteParts.filter(Boolean).join(' · ') || null;
    if (!resolutionNote) {
      if (serviceKey === 'TRADUCCION' && art.translationService?.inquiryCode) {
        resolutionNote = `Nueva cotización ${art.translationService.inquiryCode} verificada y remitida a VoBo`;
      } else if (staffEntry) {
        resolutionNote = fmt(staffEntry.action);
      } else if (profEntry) {
        resolutionNote = fmt(profEntry.action);
      }
    }

    const returnedBy =
      lastRet.stage &&
      !lastRet.actorName.toLowerCase().includes(lastRet.stage.toLowerCase())
        ? `${lastRet.actorName} (${lastRet.stage})`
        : lastRet.actorName;

    lastReturnSummary = {
      returnedBy,
      returnedAt: lastRet.at || undefined,
      reason: fmt(lastRet.reason) || 'Observación registrada en revisión previa.',
      resolvedBy: staffEntry?.actorName || profEntry?.actorName || null,
      resolvedAt: staffEntry?.at || profEntry?.at || null,
      resolutionNote,
    };
  }

  const historyEntries: ApprovalHistoryItem[] = relevantAudit.map((e, idx) => ({
    id: e.id || `${art.id}-audit-${idx}`,
    at: e.at,
    stage: inferArticleHistoryStage(e),
    actorName: e.actorName || 'Sistema SIGED',
    actorRole: e.actorRole || undefined,
    action: fmt(e.action),
    detail: e.detail ? fmt(e.detail) : null,
    tone: classifyArticleHistoryTone(e.action),
  }));

  rawDecisions.forEach((dh, idx) => {
    const matchedInAudit = relevantAudit.some((e) =>
      isSameTimestampWindow(e.at, dh.decidedAt),
    );
    if (!matchedInAudit && dh.decidedAt) {
      const dispUpper = String(dh.disposition || '').toUpperCase();
      const isReject = dispUpper.includes('RECHAZA');
      const isApproved = dispUpper === 'APROBADO' || dispUpper === 'APROBADA';
      historyEntries.push({
        id: `${art.id}-dh-${idx}`,
        at: dh.decidedAt,
        stage: dh.stage || 'Revisión Institucional',
        actorName: dh.decidedBy || dh.stage || 'Revisión Institucional',
        action: isApproved
          ? `Aprobado en ${dh.stage}`
          : isReject
            ? `Rechazado en ${dh.stage}`
            : `Devuelto con observación en ${dh.stage}`,
        detail: dh.comments ? fmt(dh.comments) : null,
        tone: isApproved ? 'success' : isReject ? 'danger' : 'warning',
      });
    }
  });

  if (historyEntries.length === 0) {
    historyEntries.push({
      id: `${art.id}-created`,
      at: art.createdAt || art.updatedAt || new Date().toISOString(),
      stage: 'Expediente',
      actorName: art.authorName || 'Investigador',
      actorRole: 'investigador',
      action: `Expediente ${art.articleCode} registrado en ventanilla`,
      detail: null,
      tone: 'neutral',
    });
  }

  historyEntries.sort((a, b) => parseIsoMs(b.at) - parseIsoMs(a.at));

  return {
    resubmissionCount,
    lastReturnSummary,
    historyEntries,
  };
}

function classifyCertStageTone(stageRaw?: string): ApprovalHistoryItem['tone'] {
  const s = String(stageRaw || '').toUpperCase();
  if (s.includes('RECHAZ')) return 'danger';
  if (s.includes('OBSERV')) return 'warning';
  if (s.includes('SUBSAN') || s.includes('PROYEC')) return 'info';
  if (s.includes('FIRMA') || s.includes('EXPED')) return 'success';
  return 'neutral';
}

function formatCertStageLabel(stageRaw?: string): string {
  const s = String(stageRaw || '').toUpperCase();
  if (s === 'EN_FIRMA') return 'En Firma';
  if (s === 'OBSERVADO') return 'Observado';
  if (s === 'RECHAZADO') return 'Rechazado';
  if (s === 'SUBSANADO') return 'Subsanación';
  if (s === 'EXPEDIDO') return 'Expedido';
  return stageRaw || 'Certificados';
}

function buildCertificateApprovalEnrichment(c: CertificateInboxRow): {
  resubmissionCount: number;
  lastReturnSummary: ApprovalLastReturnSummary | null;
  historyEntries: ApprovalHistoryItem[];
} {
  const gd: CertificateGeneratedData = c.generated_data || {};
  const obsList: CertificateObservationRecord[] = Array.isArray(
    gd.observation_history,
  )
    ? gd.observation_history
    : [];
  const wfList: CertificateWorkflowHistoryRecord[] = Array.isArray(
    gd.workflow_history,
  )
    ? gd.workflow_history
    : [];

  interface CertObsEvent {
    at?: string;
    by: string;
    reason: string;
  }

  const returnEvents: CertObsEvent[] = [];
  for (const obs of obsList) {
    const kindUpper = String(obs.kind || '').toUpperCase();
    if (kindUpper === 'OBSERVADO' || kindUpper === 'RECHAZADO') {
      returnEvents.push({
        at: obs.at,
        by: obs.by || 'Revisión de Firmas',
        reason: obs.note || 'Observación documental registrada.',
      });
    }
  }
  for (const wf of wfList) {
    const stUpper = String(wf.stage || '').toUpperCase();
    if (stUpper === 'OBSERVADO' || stUpper === 'RECHAZADO') {
      const dup = returnEvents.some((re) => isSameTimestampWindow(re.at, wf.at));
      if (!dup) {
        returnEvents.push({
          at: wf.at,
          by: wf.actorName || 'Revisión de Firmas',
          reason: wf.detail || wf.action || 'Observación documental registrada.',
        });
      }
    }
  }

  returnEvents.sort((a, b) => parseIsoMs(a.at) - parseIsoMs(b.at));

  const subsanadoEntries = obsList
    .filter((obs) => String(obs.kind || '').toUpperCase() === 'SUBSANADO')
    .sort((a, b) => parseIsoMs(a.at) - parseIsoMs(b.at));
  const lastSub =
    subsanadoEntries.length > 0
      ? subsanadoEntries[subsanadoEntries.length - 1]
      : null;

  if (
    returnEvents.length === 0 &&
    (lastSub || gd.resubmitted_at || gd.resolution_note)
  ) {
    returnEvents.push({
      at: gd.observed_at || undefined,
      by: gd.observed_by || 'Revisión de Firmas',
      reason:
        lastSub?.previousReviewNote ||
        gd.review_notes ||
        'Observación previa subsanada por Edición de Libros.',
    });
  }

  const resubmissionCount = returnEvents.length;
  let lastReturnSummary: ApprovalLastReturnSummary | null = null;

  if (returnEvents.length > 0) {
    const lastRet = returnEvents[returnEvents.length - 1];
    lastReturnSummary = {
      returnedBy: lastRet.by,
      returnedAt: lastRet.at,
      reason: lastRet.reason,
      resolvedBy: lastSub?.by || gd.resubmitted_by || 'Publicaciones / Edición de Libros',
      resolvedAt: lastSub?.at || gd.resubmitted_at || null,
      resolutionNote:
        lastSub?.note ||
        (typeof gd.resolution_note === 'string' && gd.resolution_note.trim()
          ? gd.resolution_note.trim()
          : null),
    };
  }

  const historyEntries: ApprovalHistoryItem[] = [];

  wfList.forEach((wf, idx) => {
    if (!wf.at) return;
    historyEntries.push({
      id: wf.id || `cert-${c.id}-wf-${idx}`,
      at: wf.at,
      stage: formatCertStageLabel(wf.stage),
      actorName: wf.actorName || 'Gestión de Certificados',
      actorRole: wf.actorRole,
      action: wf.action || `Actualización de estado: ${formatCertStageLabel(wf.stage)}`,
      detail: wf.detail ?? null,
      tone: classifyCertStageTone(wf.stage),
    });
  });

  obsList.forEach((obs, idx) => {
    if (!obs.at) return;
    const kindUpper = String(obs.kind || '').toUpperCase();
    const dupInWf = wfList.some(
      (wf) =>
        isSameTimestampWindow(wf.at, obs.at) &&
        String(wf.stage || '').toUpperCase() === kindUpper,
    );
    if (dupInWf) return;

    const isSub = kindUpper === 'SUBSANADO';
    const isRej = kindUpper === 'RECHAZADO';
    historyEntries.push({
      id: `cert-${c.id}-obs-${idx}`,
      at: obs.at,
      stage: isSub ? 'Subsanación' : isRej ? 'Rechazado' : 'Observado',
      actorName: obs.by || 'Gestión de Certificados',
      action: isSub
        ? 'Observación subsanada y certificado reenviado a revisión/firma'
        : isRej
          ? 'Certificado rechazado en revisión'
          : 'Certificado devuelto con observación a Publicaciones',
      detail: obs.note || null,
      tone: isSub ? 'info' : isRej ? 'danger' : 'warning',
    });
  });

  const hasNearTimestamp = (iso?: string | null) =>
    Boolean(iso) &&
    historyEntries.some((h) => isSameTimestampWindow(h.at, iso));

  if (c.created_at && !hasNearTimestamp(c.created_at)) {
    historyEntries.push({
      id: `cert-${c.id}-created`,
      at: c.created_at,
      stage: 'Radicación',
      actorName: c.requester_name || c.recipient_name || 'Ventanilla Certificados',
      action: `Solicitud de certificado #${c.consecutive_number} registrada`,
      detail: c.title_reference || c.description || null,
      tone: 'neutral',
    });
  }

  if (gd.projected_at && !hasNearTimestamp(gd.projected_at)) {
    historyEntries.push({
      id: `cert-${c.id}-projected`,
      at: gd.projected_at,
      stage: 'Proyección',
      actorName:
        typeof gd.projected_by === 'string' && gd.projected_by.trim()
          ? gd.projected_by.trim()
          : 'Edición de Libros',
      action: 'Certificado proyectado para revisión documental',
      detail: gd.projected_docx_name || null,
      tone: 'info',
    });
  }

  if (gd.resubmitted_at && !hasNearTimestamp(gd.resubmitted_at)) {
    historyEntries.push({
      id: `cert-${c.id}-resubmitted`,
      at: gd.resubmitted_at,
      stage: 'Subsanación',
      actorName:
        typeof gd.resubmitted_by === 'string' && gd.resubmitted_by.trim()
          ? gd.resubmitted_by.trim()
          : 'Edición de Libros',
      action: 'Certificado corregido y reenviado tras observación',
      detail:
        typeof gd.resolution_note === 'string' && gd.resolution_note.trim()
          ? gd.resolution_note.trim()
          : null,
      tone: 'info',
    });
  }

  if (gd.sent_to_sign_at && !hasNearTimestamp(gd.sent_to_sign_at)) {
    historyEntries.push({
      id: `cert-${c.id}-sent-sign`,
      at: gd.sent_to_sign_at,
      stage: 'En Firma',
      actorName: 'Departamento de Publicaciones',
      action: 'Certificado remitido a Bandeja de Firma de Vicerrectoría',
      detail: null,
      tone: 'success',
    });
  }

  historyEntries.sort((a, b) => parseIsoMs(b.at) - parseIsoMs(a.at));

  return {
    resubmissionCount,
    lastReturnSummary,
    historyEntries,
  };
}

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (!ALLOWED_INBOX_ROLES.has(caller.role)) {
      return NextResponse.json({ error: 'Sin acceso a bandeja ejecutiva de aprobaciones.' }, { status: 403 });
    }

    const url = new URL(req.url);
    const onlySummary = url.searchParams.get('summary') === '1';

    const [articlesStore, certs] = await Promise.all([
      loadArticlesStore(),
      fetchAllPgRows<CertificateInboxRow>(
        caller.admin,
        'certificates',
        'id, consecutive_number, certificate_type, recipient_name, recipient_cedula, title_reference, description, editorial_type, file_url, generated_data, requester_name, requester_email, status, issue_date, created_at',
        { column: 'consecutive_number', ascending: false }
      ),
    ]);

    const callerEmailLower = caller.email.toLowerCase().trim();
    const canSeeFinancials = canViewProfessorFinancialInvestment(
      caller.role,
      caller.email,
    );
    const isJorgeExclusiveAdmin =
      caller.role === 'admin' || callerEmailLower === 'jorge.navarro@unisimon.edu.co';
    const isNatalyDirector = callerEmailLower === 'nataly.galan@unisimon.edu.co';
    if (caller.role === 'director' && !isNatalyDirector) {
      return NextResponse.json({ error: 'Bandeja rápida de VoBo habilitada para Dirección de Investigación.' }, { status: 403 });
    }

    const items: ApprovalInboxItem[] = [];
    const allArticles = articlesStore.articles || [];

    const buildFallbackMentorSheet = (
      art: ScientificArticle,
      serviceKind: 'TRADUCCION' | 'APC'
    ): MentorEnrichmentSheet => {
      const saved =
        serviceKind === 'TRADUCCION'
          ? art.translationService?.mentorSheet
          : art.apcService?.mentorSheet;
      const sameAuthor = allArticles.filter(
        (other: ScientificArticle) =>
          other.id !== art.id &&
          ((art.docId && other.docId === art.docId) ||
            (art.authorEmail && other.authorEmail.toLowerCase() === art.authorEmail.toLowerCase()))
      );
      const prevTrans = sameAuthor.filter(
        (o: ScientificArticle) =>
          o.translationService?.active &&
          o.translationService.status !== 'RECHAZADA_DIRECCION' &&
          o.translationService.status !== 'RECHAZADA_PUBLICACIONES'
      ).length;
      const prevApc = sameAuthor.filter(
        (o: ScientificArticle) => o.apcService?.active && o.apcService.status !== 'RECHAZADO'
      ).length;

      return {
        mincienciasCategory: saved?.mincienciasCategory || art.mincienciasCategory || 'Por verificar',
        groupNameVerified: saved?.groupNameVerified || art.groupName || 'Por verificar',
        groupCategory: saved?.groupCategory || 'Reconocido',
        cvlacGruplacLinked: saved?.cvlacGruplacLinked || 'Sí',
        priorSupportsSummary:
          saved?.priorSupportsSummary || `${prevTrans} traducción(es) ENAGO y ${prevApc} apoyo(s) APC en ventanilla`,
        correspondingAuthorUsb: saved?.correspondingAuthorUsb || (art.correspondingAuthorIsUSB ? 'Sí' : 'No'),
        institutionalAffiliationOk: saved?.institutionalAffiliationOk || 'Sí',
        verifiedJournal: saved?.verifiedJournal || art.journalName || 'Por definir',
        verifiedIssn: saved?.verifiedIssn || art.issn || 'Por verificar',
        verifiedPublisher:
          saved?.verifiedPublisher || art.apcService?.beneficiaryPublisher || art.publisher || 'Por verificar',
        scopusCoverageStatus: saved?.scopusCoverageStatus || (art.journalActiveCoverage ? 'Vigente Activa' : 'En revisión'),
        quartileScopus: saved?.quartileScopus || art.quartile || 'S/C',
        quartileWosOrPublindex: saved?.quartileWosOrPublindex || art.indexing || 'N/A',
        openAccessModality:
          saved?.openAccessModality || (art.isOpenAccess ? 'Open Access Gold' : 'Híbrida / Vía Verde Bonga'),
        predatoryVerdict:
          saved?.predatoryVerdict ||
          (art.predatoryCheck?.verdict === 'IDONEA'
            ? 'Idónea'
            : art.predatoryCheck?.verdict === 'NO_IDONEA'
              ? 'No idónea'
              : 'Verificada por mentor'),
        similarityPctVerified:
          saved?.similarityPctVerified !== undefined && saved?.similarityPctVerified !== null
            ? saved.similarityPctVerified
            : art.similarityService?.latestPercentage ?? null,
        paymentSourceLabel:
          saved?.paymentSourceLabel ||
          (serviceKind === 'TRADUCCION'
            ? 'Paquete Prepagado ENAGO (INQ → VoBo → UNISIL)'
            : 'Bolsa Institucional Pagos APC'),
        mentorRecommendation: saved?.mentorRecommendation || 'Cumple lineamientos — Se recomienda aprobar',
        mentorNotesForDirector:
          saved?.mentorNotesForDirector ||
          (serviceKind === 'APC' ? art.apcService?.publicationsReview?.comments : undefined) ||
          '',
        completedBy: saved?.completedBy || art.translationService?.quotedBy || art.assignedProfessionalName || '',
        completedByEmail: saved?.completedByEmail || art.assignedProfessionalEmail || '',
        completedAt: saved?.completedAt || art.translationService?.quotedAt || art.updatedAt,
      };
    };

    for (const art of allArticles) {
      if (art.translationService?.active && art.translationService.status === 'PENDIENTE_VOBO_DIRECCION') {
        const kind: ApprovalItemKind = 'ENAGO_VOBO_DIRECCION';
        const supports: Array<{ label: string; url: string }> = [];
        if (art.translationService.quoteFileUrl) {
          supports.push({ label: art.translationService.quoteFileName || 'Cotización ENAGO (INQ)', url: art.translationService.quoteFileUrl });
        }
        if (art.translationService.manuscriptUrl) {
          supports.push({ label: art.translationService.manuscriptName || 'Manuscrito Original', url: art.translationService.manuscriptUrl });
        }
        if (art.similarityService?.attempts?.length) {
          const lastSim = art.similarityService.attempts[art.similarityService.attempts.length - 1];
          if (lastSim?.reportPdfUrl) supports.push({ label: 'Informe Compilatio PDF', url: lastSim.reportPdfUrl });
        }
        const mentorSheet = buildFallbackMentorSheet(art, 'TRADUCCION');
        const transEnrichment = buildArticleApprovalEnrichment(
          art,
          'TRADUCCION',
          canSeeFinancials,
        );
        items.push({
          uid: `enago:${art.id}`,
          id: art.id,
          kind,
          kindLabel: 'VoBo Dirección · Cotización ENAGO (INQ)',
          code: art.articleCode,
          secondaryCode: art.translationService.inquiryCode || null,
          title: art.title,
          authorName: art.authorName,
          recipientCedula: art.docId || null,
          authorEmail: art.authorEmail || null,
          campus: art.campus || null,
          program: art.program || null,
          faculty: art.faculty,
          journalOrPublisher: art.journalName,
          journalTitle: art.journalName || mentorSheet.verifiedJournal || null,
          issn:
            art.issn ||
            (mentorSheet.verifiedIssn && mentorSheet.verifiedIssn !== 'Por verificar'
              ? mentorSheet.verifiedIssn
              : null),
          journalUrl: art.journalUrl || null,
          journalShield: null,
          quartile: art.quartile,
          serviceDetail: `${art.translationService.serviceType || 'Traducción + Edición'}${art.translationService.wordCount ? ` · ${Number(art.translationService.wordCount).toLocaleString('es-CO')} palabras` : ''}`,
          quotedAmountUSD: art.translationService.quotedAmountUSD || null,
          amountLabel: art.translationService.quotedAmountUSD ? `USD $${art.translationService.quotedAmountUSD.toLocaleString('en-US')}` : 'Por cotizar',
          requestedAt: art.translationService.quotedAt || art.updatedAt || art.createdAt,
          assignedMentorName: art.assignedProfessionalName,
          canApprove: canActOnKind(caller.role, caller.email, kind),
          mentorSheet,
          supports,
          policyAlerts: art.translationService.policyAlerts || [],
          resubmissionCount: transEnrichment.resubmissionCount,
          lastReturnSummary: transEnrichment.lastReturnSummary,
          historyEntries: transEnrichment.historyEntries,
        });
      }

      if (art.apcService?.active) {
        let kind: ApprovalItemKind | null = null;
        let kindLabel = '';
        if (art.apcService.status === 'EN_REVISION_PROYECTOS' && !isNatalyDirector) {
          kind = 'APC_PROYECTOS';
          kindLabel = 'Verificación Proyectos · Factura APC';
        } else if (art.apcService.status === 'PENDIENTE_VOBO_DIRECCION') {
          kind = 'APC_VOBO_DIRECCION';
          kindLabel = 'VoBo Dirección · Pago APC';
        } else if (art.apcService.status === 'PENDIENTE_AUTORIZACION_VICERRECTORIA' && !isNatalyDirector) {
          kind = 'APC_AUTH_VICERRECTORIA';
          kindLabel = 'Autorización Vicerrectoría · Pago APC';
        }

        if (kind) {
          const supports: Array<{ label: string; url: string }> = [];
          const apcRecord = art.apcService as ApcServiceRecord & { bankCertUrl?: string };
          if (apcRecord.invoiceFileUrl) supports.push({ label: apcRecord.invoiceFileName || 'Factura Editorial APC', url: apcRecord.invoiceFileUrl });
          if (apcRecord.acceptanceLetterUrl) supports.push({ label: 'Carta de Aceptación', url: apcRecord.acceptanceLetterUrl });
          if (apcRecord.pg01TransferFileUrl) supports.push({ label: 'Formato PG01 / Transferencia', url: apcRecord.pg01TransferFileUrl });
          if (apcRecord.bankCertUrl) supports.push({ label: 'Soporte Bancario / SWIFT', url: apcRecord.bankCertUrl });
          if (art.similarityService?.attempts?.length) {
            const lastSim = art.similarityService.attempts[art.similarityService.attempts.length - 1];
            if (lastSim?.reportPdfUrl) supports.push({ label: 'Informe Compilatio PDF', url: lastSim.reportPdfUrl });
          }

          const amt = art.apcService.paidAmountCOP
            ? `$${Number(art.apcService.paidAmountCOP).toLocaleString('es-CO')} COP`
            : art.apcService.invoiceAmountOriginal
              ? `${art.apcService.invoiceAmountOriginal} ${art.apcService.currency || 'USD'}`
              : 'Monto en factura';

          const mentorSheet = buildFallbackMentorSheet(art, 'APC');
          const apcEnrichment = buildArticleApprovalEnrichment(
            art,
            'APC',
            canSeeFinancials,
          );
          items.push({
            uid: `apc:${art.id}:${kind}`,
            id: art.id,
            kind,
            kindLabel,
            code: art.articleCode,
            secondaryCode: art.apcService.invoiceNumber || null,
            title: art.title,
            authorName: art.authorName,
            recipientCedula: art.docId || null,
            authorEmail: art.authorEmail || null,
            campus: art.campus || null,
            program: art.program || null,
            faculty: art.faculty,
            journalOrPublisher: art.apcService.beneficiaryPublisher || art.journalName,
            journalTitle: art.journalName || mentorSheet.verifiedJournal || null,
            issn:
              art.issn ||
              (mentorSheet.verifiedIssn && mentorSheet.verifiedIssn !== 'Por verificar'
                ? mentorSheet.verifiedIssn
                : null),
            journalUrl: art.journalUrl || null,
            journalShield: null,
            quartile: art.quartile,
            serviceDetail: `Pago APC · Factura ${art.apcService.invoiceNumber || 'S/N'}${art.apcService.projectsReview?.bankVerified ? ' · Banco verificado por Proyectos' : ''}`,
            amountLabel: amt,
            requestedAt: art.updatedAt || art.createdAt,
            assignedMentorName: art.assignedProfessionalName,
            canApprove: canActOnKind(caller.role, caller.email, kind),
            mentorSheet,
            projectsReview: art.apcService.projectsReview || null,
            supports,
            policyAlerts: art.apcService.policyAlerts || [],
            resubmissionCount: apcEnrichment.resubmissionCount,
            lastReturnSummary: apcEnrichment.lastReturnSummary,
            historyEntries: apcEnrichment.historyEntries,
          });
        }
      }
    }

    const pendingCerts = isNatalyDirector
      ? []
      : certs.filter((c) => c.status === 'en_firma' || c.status === 'generado');
    for (const c of pendingCerts) {
      const gd: CertificateGeneratedData = c.generated_data || {};
      const supports: Array<{ label: string; url: string }> = [];
      if (gd.projected_docx_url) {
        supports.push({ label: gd.projected_docx_name || 'Certificado Proyectado', url: gd.projected_docx_url });
      }
      if (Array.isArray(gd.support_files)) {
        for (const sf of gd.support_files) {
          if (sf?.url) supports.push({ label: sf.label || 'Soporte Adjunto PDF', url: sf.url });
        }
      }
      if (c.file_url) {
        supports.push({ label: 'Documento Actual', url: c.file_url });
      }

      const kind: ApprovalItemKind = 'CERT_EN_FIRMA';
      const certEnrichment = buildCertificateApprovalEnrichment(c);
      items.push({
        uid: `cert:${c.id}`,
        id: c.id,
        kind,
        kindLabel: c.status === 'en_firma' ? 'Firma Vicerrectoría · Certificado' : 'Proyectado · Pasar a Firma',
        certStatus: c.status,
        consecutiveNumber: c.consecutive_number,
        code: gd.tracking_code || `CERT-${c.consecutive_number}`,
        secondaryCode: gd.verification_code || `#${c.consecutive_number}`,
        title: c.title_reference || c.description || 'Certificado Bibliográfico',
        authorName: c.recipient_name,
        recipientCedula: c.recipient_cedula,
        faculty: gd.facultad || (c.editorial_type === 'sello_propio' ? 'Sello Editorial Unisimón' : 'Editorial Externa'),
        journalOrPublisher: gd.editorial || (c.editorial_type === 'sello_propio' ? 'Ediciones Unisimón' : 'Editorial Externa'),
        quartile: null,
        amountLabel: `Consecutivo #${c.consecutive_number}`,
        requestedAt: c.created_at,
        canApprove: canActOnKind(caller.role, caller.email, kind),
        supports,
        policyAlerts: [],
        resubmissionCount: certEnrichment.resubmissionCount,
        lastReturnSummary: certEnrichment.lastReturnSummary,
        historyEntries: certEnrichment.historyEntries,
      });
    }

    /* ----------------------------------------------------------------------
     * CURADURÍA «NO ES MÍA» DE PRODUCCIÓN DOCENTE (EXCLUSIVO JORGE NAVARRO)
     * ---------------------------------------------------------------------- */
    if (isJorgeExclusiveAdmin) {
      const { data: pendingCurations } = await caller.admin
        .from('researcher_production_curation')
        .select('id, researcher_id, doc_id, item_kind, item_key, item_title, reason, decided_by_email, updated_at')
        .eq('decision', 'PENDING_EXCLUSION')
        .order('updated_at', { ascending: false });

      if (pendingCurations && pendingCurations.length > 0) {
        const docIds = Array.from(
          new Set(
            pendingCurations
              .map((c: { doc_id?: string | null }) => String(c.doc_id || '').trim())
              .filter(Boolean)
          )
        );
        const [{ data: researchersList }, { data: worksList }] = await Promise.all([
          caller.admin
            .from('researchers')
            .select('id, doc_id, name, email, faculty, campus')
            .in('doc_id', docIds),
          caller.admin
            .from('researcher_verified_works')
            .select('doc_id, work_key, doi, eid, external_url, journal_or_server, pub_year')
            .in('doc_id', docIds),
        ]);

        const resByDoc = new Map<
          string,
          { id: string; doc_id: string | null; name: string | null; email: string | null; faculty: string | null; campus: string | null }
        >();
        for (const r of researchersList || []) {
          if (r.doc_id) resByDoc.set(String(r.doc_id).trim(), r);
        }
        const workByDocKey = new Map<
          string,
          { doc_id: string | null; work_key: string | null; doi: string | null; eid: string | null; external_url: string | null; journal_or_server: string | null; pub_year: number | null }
        >();
        for (const w of worksList || []) {
          if (w.doc_id && w.work_key) {
            workByDocKey.set(`${String(w.doc_id).trim()}:${String(w.work_key)}`, w);
          }
        }

        const kindFriendly: Record<string, string> = {
          scopus: 'Artículo Scopus',
          preprint: 'Preprint',
          non_scopus: 'Obra OpenAlex / Regional',
          book: 'Libro / Capítulo',
        };

        for (const cur of pendingCurations) {
          const cleanDoc = String(cur.doc_id || '').trim();
          const resRow = resByDoc.get(cleanDoc);
          const workRow = workByDocKey.get(`${cleanDoc}:${String(cur.item_key)}`);
          const supports: Array<{ label: string; url: string }> = [
            {
              label: 'Inspeccionar Ficha 360° del Docente',
              url: `/mi-panel?inspectDocId=${encodeURIComponent(cleanDoc)}`,
            },
          ];
          const extUrl =
            workRow?.external_url ||
            (workRow?.doi ? `https://doi.org/${workRow.doi}` : '');
          if (extUrl) {
            supports.push({
              label: 'Abrir Publicación Original (DOI / Scopus)',
              url: extUrl,
            });
          }

          const friendlyKind = kindFriendly[String(cur.item_kind)] || String(cur.item_kind).toUpperCase();
          const curationAuthorName = resRow?.name || `Investigador CC ${cleanDoc}`;
          const curationAt = cur.updated_at || new Date().toISOString();

          items.push({
            uid: `cur_${cur.id}`,
            id: cur.id,
            kind: 'CURACION_OBRA_DOCENTE' as ApprovalItemKind,
            kindLabel: 'Validar «No es mía» · Producción Docente',
            code: `CC ${cleanDoc}`,
            secondaryCode: friendlyKind,
            title: cur.item_title || cur.item_key,
            authorName: curationAuthorName,
            faculty: resRow?.faculty || 'Universidad Simón Bolívar',
            journalOrPublisher:
              workRow?.journal_or_server ||
              (workRow?.pub_year ? `${friendlyKind} (${workRow.pub_year})` : friendlyKind),
            quartile: null,
            amountLabel: 'Validar Autoría',
            requestedAt: cur.updated_at,
            canApprove: true,
            supports,
            policyAlerts: [
              cur.reason
                ? `Motivo reportado por el docente: ${cur.reason}`
                : 'El investigador reportó que esta obra no le pertenece (posible homonimia).',
            ],
            resubmissionCount: 0,
            lastReturnSummary: null,
            historyEntries: [
              {
                id: `cur-report-${cur.id}`,
                at: curationAt,
                stage: 'Reporte Docente',
                actorName: curationAuthorName,
                actorRole: 'investigador',
                action: `Reporte «No es mía» registrado sobre ${friendlyKind}`,
                detail:
                  cur.reason ||
                  'El investigador reportó que esta obra no le pertenece (posible homonimia).',
                tone: 'warning',
              },
            ],
          });
        }
      }
    }

    const totalMyPending = items.filter((i) => i.canApprove).length;
    if (onlySummary) {
      return NextResponse.json({
        totalAllPending: items.length,
        totalMyPending,
        certsEnFirmaCount: certs.filter((c) => c.status === 'en_firma').length,
      });
    }

    const articleApprovalItems = items.filter(
      (it) => it.kind !== 'CERT_EN_FIRMA' && it.kind !== 'CURACION_OBRA_DOCENTE'
    );
    if (articleApprovalItems.length > 0) {
      const shieldMap = await evaluateBatchApprovalJournalShield(
        caller.admin,
        articleApprovalItems.map((it) => ({
          key: it.uid,
          issn: it.issn,
          journalName: it.journalTitle,
          journalUrl: it.journalUrl,
          faculty: it.faculty,
          service: it.kind === 'ENAGO_VOBO_DIRECCION' ? 'traduccion' : 'apc',
        }))
      );
      for (const it of articleApprovalItems) {
        it.journalShield = shieldMap.get(it.uid) || null;
      }
    }

    // Candidate certificates for Bulk Drag & Drop Signed PDF Matcher
    const signableCertificates = certs
      .filter((c) => ['en_firma', 'generado', 'solicitado', 'expedido'].includes(c.status))
      .map((c) => ({
        id: c.id,
        consecutiveNumber: c.consecutive_number,
        trackingCode: c.generated_data?.tracking_code || null,
        verificationCode: c.generated_data?.verification_code || null,
        recipientName: c.recipient_name,
        recipientCedula: c.recipient_cedula,
        titleReference: c.title_reference,
        requesterEmail: c.requester_email,
        status: c.status,
      }));

    return NextResponse.json({
      callerRole: caller.role,
      totalAllPending: items.length,
      totalMyPending,
      items,
      signableCertificates,
    });
  } catch (err: unknown) {
    console.error('[GET /api/approvals-inbox] Error:', err);
    const msg = err instanceof Error ? err.message : 'Error consultando bandeja de aprobaciones';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (!ALLOWED_INBOX_ROLES.has(caller.role)) {
      return NextResponse.json({ error: 'Sin permisos de aprobación.' }, { status: 403 });
    }

    const admin = caller.admin;
    const callerName = caller.profile?.full_name || (caller.user.user_metadata?.full_name as string) || caller.email;
    const contentType = req.headers.get('content-type') || '';

    /* ============================================================================
     * MODO A: CARGA MASIVA INTELIGENTE DRAG & DROP DE CERTIFICADOS FIRMADOS (PDF)
     * ============================================================================ */
    if (contentType.includes('multipart/form-data')) {
      if (!['admin', 'gestor_firmas', 'editor_libros'].includes(caller.role)) {
        return NextResponse.json({ error: 'Sin permisos para publicar certificados firmados.' }, { status: 403 });
      }

      const form = await req.formData();
      const files = form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
      if (files.length === 0) {
        return NextResponse.json({ error: 'Debes adjuntar al menos un archivo PDF firmado.' }, { status: 400 });
      }

      const certs = await fetchAllPgRows<CertificateInboxRow>(
        admin,
        'certificates',
        'id, consecutive_number, recipient_name, recipient_cedula, title_reference, requester_email, status, generated_data'
      );

      const certById = new Map<string, CertificateInboxRow>(certs.map((c) => [c.id, c]));
      const results: Array<{
        fileName: string;
        matched: boolean;
        certId?: string;
        consecutiveNumber?: number;
        recipientName?: string;
        publicUrl?: string;
        error?: string;
      }> = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const explicitCertId = String(form.get(`cert_id_${i}`) || '').trim();
        let targetCert: CertificateInboxRow | undefined = explicitCertId
          ? certById.get(explicitCertId)
          : undefined;

        if (!targetCert) {
          const baseName = file.name.replace(/\.[^.]+$/, '');
          const upperName = baseName.toUpperCase();

          // 1. Match by USB-YYYY-XXXXXX verification code or CERT-YYYY-XXXX tracking code
          targetCert = certs.find((c) => {
            const vCode = String(c.generated_data?.verification_code || '').toUpperCase();
            const tCode = String(c.generated_data?.tracking_code || '').toUpperCase();
            return (vCode && upperName.includes(vCode)) || (tCode && upperName.includes(tCode));
          });

          // 2. Match by leading or explicit consecutive number (e.g., "45-Certificado...", "CERT_45", "Nro 45")
          if (!targetCert) {
            const numMatch =
              baseName.match(/^(?:cert(?:ificado)?[-_\s#]*)?0*(\d{1,5})(?:\b|[-_])/i) ||
              baseName.match(/(?:nro|consecutivo|#)[-_\s]*0*(\d{1,5})\b/i);
            if (numMatch) {
              const num = parseInt(numMatch[1], 10);
              targetCert = certs.find((c) => Number(c.consecutive_number) === num);
            }
          }

          // 3. Match by recipient cedula or normalized full name among pending signature certificates
          if (!targetCert) {
            const normFile = normAlphaNum(baseName);
            const digitsInFile = baseName.replace(/\D/g, '');
            const pendingPool = certs.filter((c) => ['en_firma', 'generado', 'solicitado'].includes(c.status));
            targetCert = pendingPool.find((c) => {
              const ced = String(c.recipient_cedula || '').replace(/\D/g, '');
              if (ced.length >= 6 && digitsInFile.includes(ced)) return true;
              const recNorm = normAlphaNum(c.recipient_name);
              return recNorm.length >= 8 && normFile.includes(recNorm);
            });
          }
        }

        if (!targetCert) {
          results.push({
            fileName: file.name,
            matched: false,
            error: 'No se encontró coincidencia automática por código, consecutivo o cédula/autor.',
          });
          continue;
        }

        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const storagePath = `signed/${new Date().getFullYear()}/${targetCert.id}_${Date.now()}_${safeName}`;
        const buf = Buffer.from(await file.arrayBuffer());

        const { error: upErr } = await admin.storage
          .from('certificates_files')
          .upload(storagePath, buf, {
            contentType: file.type || 'application/pdf',
            upsert: true,
          });

        if (upErr) {
          results.push({ fileName: file.name, matched: true, certId: targetCert.id, error: upErr.message });
          continue;
        }

        const { data: pub } = admin.storage.from('certificates_files').getPublicUrl(storagePath);
        const publicUrl = pub.publicUrl;
        const nowIso = new Date().toISOString();
        const prevWorkflowHistory = Array.isArray(
          targetCert.generated_data?.workflow_history,
        )
          ? targetCert.generated_data.workflow_history
          : [];
        const nextGd = {
          ...(targetCert.generated_data || {}),
          workflow_status: 'firmado',
          signed_by_user: caller.email,
          signed_at: nowIso,
          signed_file_name: file.name,
          bulk_uploaded: true,
          workflow_history: [
            ...prevWorkflowHistory,
            {
              at: nowIso,
              stage: 'EXPEDIDO',
              actorName: callerName,
              actorRole: caller.role,
              action: 'Certificado firmado cargado en lote',
              detail: file.name,
            },
          ],
        };

        const { error: dbErr } = await admin
          .from('certificates')
          .update({
            file_url: publicUrl,
            storage_path: storagePath,
            status: 'expedido',
            issue_date: nowIso.slice(0, 10),
            generated_data: nextGd,
          })
          .eq('id', targetCert.id);

        if (dbErr) {
          results.push({ fileName: file.name, matched: true, certId: targetCert.id, error: dbErr.message });
          continue;
        }

        await emitInstitutionalNotification({
          recipientEmail: targetCert.requester_email || null,
          recipientRole: 'editor_libros',
          category: 'certificados',
          severity: 'success',
          title: `📜 Certificado Firmado Disponible (#${targetCert.consecutive_number})`,
          message: `El certificado de "${targetCert.title_reference || targetCert.recipient_name}" fue firmado y cargado en lote. Ya está listo para descarga con verificación QR.`,
          actionUrl: '/solicitar-certificado',
          entityCode: `CERT-${targetCert.consecutive_number}`,
          actorName: callerName,
          actorEmail: caller.email,
        });

        results.push({
          fileName: file.name,
          matched: true,
          certId: targetCert.id,
          consecutiveNumber: targetCert.consecutive_number,
          recipientName: targetCert.recipient_name ?? undefined,
          publicUrl,
        });
      }

      invalidateServerCache();
      return NextResponse.json({
        ok: true,
        totalFiles: files.length,
        publishedCount: results.filter((r) => r.matched && !r.error).length,
        unmatchedCount: results.filter((r) => !r.matched).length,
        results,
      });
    }

    /* ============================================================================
     * MODO B: APROBACIÓN / VOBO / PASE A FIRMA EN LOTE (1 CLIC)
     * ============================================================================ */
    const body = await req.json().catch(() => ({}));
    if (body.action !== 'batch_decide' || !Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json({ error: 'Solicitud de lote inválida.' }, { status: 400 });
    }

    const batchItems = body.items as BatchDecisionInput[];
    for (const dec of batchItems) {
      if (!Boolean(dec.approved) && String(dec.comments || '').trim().length < 4) {
        return NextResponse.json(
          { error: 'Debes indicar el motivo u observación detallada para devolver o rechazar la solicitud.' },
          { status: 400 }
        );
      }
    }

    const nowIso = new Date().toISOString();
    const store = await loadArticlesStore(true);
    let articlesModified = false;
    let processedCount = 0;

    for (const dec of batchItems) {
      const kind = dec.kind as ApprovalItemKind;
      const id = String(dec.id || '').trim();
      const approved = Boolean(dec.approved);
      const disposition: 'RECHAZAR' | 'DEVOLVER' =
        !approved && dec.disposition === 'RECHAZAR' ? 'RECHAZAR' : 'DEVOLVER';
      const comments = String(
        dec.comments || (approved ? 'Aprobado en Bandeja Ejecutiva Unificada.' : '')
      ).trim();
      const safeCommentsNoMoney = scrubMonetaryMentions(comments);

      if (!id || !canActOnKind(caller.role, caller.email, kind)) continue;

      if (kind === 'CURACION_OBRA_DOCENTE') {
        const { data: curRow } = await admin
          .from('researcher_production_curation')
          .select('id, researcher_id, doc_id, item_kind, item_key, item_title, reason')
          .eq('id', id)
          .maybeSingle();
        if (!curRow) continue;

        const cleanDoc = String(curRow.doc_id || '').trim();
        const { data: docente } = curRow.researcher_id
          ? await admin
              .from('researchers')
              .select('id, doc_id, name, email, books_snapshot')
              .eq('id', curRow.researcher_id)
              .maybeSingle()
          : await admin
              .from('researchers')
              .select('id, doc_id, name, email, books_snapshot')
              .eq('doc_id', cleanDoc)
              .maybeSingle();

        if (approved) {
          await admin
            .from('researcher_production_curation')
            .update({
              decision: 'EXCLUDED',
              decided_by_email: caller.email,
              updated_at: nowIso,
            })
            .eq('id', id);

          if (
            curRow.item_kind === 'book' &&
            docente?.books_snapshot?.items
          ) {
            const filteredBooks = (
              (docente.books_snapshot.items as Array<Record<string, unknown>>) || []
            ).filter(
              (b) =>
                String(b.bookId || b.isbn || b.title) !== curRow.item_key &&
                b.title !== curRow.item_title
            );
            await admin
              .from('researchers')
              .update({
                books_snapshot: {
                  ...docente.books_snapshot,
                  count: filteredBooks.length,
                  items: filteredBooks,
                },
                updated_at: nowIso,
              })
              .eq('id', docente.id);
          } else if (curRow.item_kind !== 'book' && docente) {
            await recomputeResearcherUnisimonMetricsFromDb({
              admin,
              researcherId: docente.id,
              docId: cleanDoc,
            }).catch(() => {});
          }

          if (docente?.email) {
            await emitInstitutionalNotification({
              recipientEmail: docente.email,
              category: 'sistema',
              severity: 'info',
              title: 'Solicitud «No es mía» aprobada por Administración',
              message: `El Departamento de Publicaciones validó tu reporte y desvinculó "${curRow.item_title || curRow.item_key}" de tu ficha personal.`,
              actionUrl: '/mi-panel',
              entityCode: `CC-${cleanDoc}`,
              actorName: callerName,
              actorEmail: caller.email,
              sendEmail: false,
            }).catch(() => {});
          }
        } else {
          await admin
            .from('researcher_production_curation')
            .update({
              decision: 'CONFIRMED',
              decided_by_email: caller.email,
              updated_at: nowIso,
            })
            .eq('id', id);

          if (curRow.item_kind !== 'book') {
            await admin
              .from('researcher_verified_works')
              .update({ confidence_status: 'CONFIRMED_AUTO', updated_at: nowIso })
              .eq('doc_id', cleanDoc)
              .eq('work_key', curRow.item_key);
          }

          if (docente?.email) {
            await emitInstitutionalNotification({
              recipientEmail: docente.email,
              category: 'sistema',
              severity: 'warning',
              title: 'Reporte «No es mía» revisado — Obra conservada en tu perfil',
              message: `Tras validación del Departamento de Publicaciones, la obra "${curRow.item_title || curRow.item_key}" permanece vinculada a tu ficha científica. ${comments}`,
              actionUrl: '/mi-panel',
              entityCode: `CC-${cleanDoc}`,
              actorName: callerName,
              actorEmail: caller.email,
              sendEmail: false,
            }).catch(() => {});
          }
        }

        processedCount++;
        continue;
      }

      if (kind === 'CERT_EN_FIRMA') {
        const { data: cert } = await admin
          .from('certificates')
          .select('id, status, consecutive_number, recipient_name, title_reference, generated_data')
          .eq('id', id)
          .maybeSingle();
        if (!cert) continue;

        if (approved && cert.status === 'generado') {
          const gdObj =
            cert.generated_data && typeof cert.generated_data === 'object'
              ? (cert.generated_data as Record<string, unknown>)
              : {};
          const prevWfHist = Array.isArray(gdObj.workflow_history)
            ? gdObj.workflow_history
            : [];
          await admin
            .from('certificates')
            .update({
              status: 'en_firma',
              generated_data: {
                ...gdObj,
                workflow_status: 'en_firma',
                sent_to_sign_at: nowIso,
                workflow_history: [
                  ...prevWfHist,
                  {
                    at: nowIso,
                    stage: 'EN_FIRMA',
                    actorName: callerName,
                    actorRole: caller.role,
                    action:
                      'Certificado proyectado aprobado para pase a firma de Vicerrectoría',
                    detail: comments || null,
                  },
                ],
              },
            })
            .eq('id', id);
          await emitInstitutionalNotification({
            recipientRole: 'gestor_firmas',
            recipientEmail: 'lizyany.coronado@unisimon.edu.co',
            category: 'certificados',
            severity: 'info',
            title: `✍️ Certificado #${cert.consecutive_number} enviado a Firma Vicerrectoría`,
            message: `"${cert.title_reference || cert.recipient_name}" está proyectado y listo en Bandeja de Firmas.`,
            actionUrl: '/aprobaciones',
            entityCode: `CERT-${cert.consecutive_number}`,
            actorName: callerName,
            actorEmail: caller.email,
          });
          processedCount++;
        } else if (!approved) {
          const gd =
            cert.generated_data && typeof cert.generated_data === 'object'
              ? (cert.generated_data as Record<string, unknown>)
              : {};
          const prevHist = Array.isArray(gd.observation_history) ? gd.observation_history : [];
          const prevWfHist = Array.isArray(gd.workflow_history) ? gd.workflow_history : [];
          const nextCertStatus = disposition === 'RECHAZAR' ? 'rechazado' : 'solicitado';
          const nextWorkflowStatus = disposition === 'RECHAZAR' ? 'rechazado' : 'observado';
          const wfStage = disposition === 'RECHAZAR' ? 'RECHAZADO' : 'OBSERVADO';

          await admin
            .from('certificates')
            .update({
              status: nextCertStatus,
              generated_data: {
                ...gd,
                workflow_status: nextWorkflowStatus,
                review_notes: comments,
                observed_by: callerName,
                observed_by_email: caller.email,
                observed_at: nowIso,
                observation_history: [
                  ...prevHist,
                  {
                    at: nowIso,
                    by: callerName,
                    byEmail: caller.email,
                    kind: wfStage,
                    note: comments,
                  },
                ],
                workflow_history: [
                  ...prevWfHist,
                  {
                    at: nowIso,
                    stage: wfStage,
                    actorName: callerName,
                    actorRole: caller.role,
                    action:
                      disposition === 'RECHAZAR'
                        ? 'Certificado rechazado definitivamente en bandeja de firmas'
                        : 'Certificado devuelto con observación a Publicaciones',
                    detail: comments,
                  },
                ],
              },
            })
            .eq('id', id);

          const certNotifTitle = `Certificado #${cert.consecutive_number} ${
            disposition === 'RECHAZAR' ? 'rechazado' : 'devuelto con observación'
          }`;
          const certNotifMessage = `"${cert.title_reference || cert.recipient_name}": ${comments}`;

          await emitInstitutionalNotification({
            recipientRole: 'admin',
            recipientEmail: 'jorge.navarro@unisimon.edu.co',
            category: 'certificados',
            severity: 'warning',
            title: certNotifTitle,
            message: certNotifMessage,
            actionUrl: '/certificates?tab=bandeja',
            entityCode: `CERT-${cert.consecutive_number}`,
            actorName: callerName,
            actorEmail: caller.email,
          });
          await emitInstitutionalNotification({
            recipientRole: 'editor_libros',
            category: 'certificados',
            severity: 'warning',
            title: certNotifTitle,
            message: certNotifMessage,
            actionUrl: '/certificates?tab=bandeja',
            entityCode: `CERT-${cert.consecutive_number}`,
            actorName: callerName,
            actorEmail: caller.email,
          });
          processedCount++;
        }
        continue;
      }

      const idx = store.articles.findIndex((a) => a.id === id);
      if (idx === -1) continue;
      const art = store.articles[idx];

      if (kind === 'ENAGO_VOBO_DIRECCION') {
        const negTransDisposition: 'DEVUELTA_CORRECCION' | 'RECHAZADA_DIRECCION' =
          disposition === 'RECHAZAR' ? 'RECHAZADA_DIRECCION' : 'DEVUELTA_CORRECCION';
        const nextTransStatus = approved ? 'APROBADA_DIRECCION' : negTransDisposition;
        art.translationService.directorDecision = {
          decidedBy: callerName,
          decidedByEmail: caller.email,
          decidedAt: nowIso,
          approved,
          disposition: approved ? 'APROBADA' : negTransDisposition,
          comments,
        };
        art.translationService.status = nextTransStatus;
        art.auditTrail.unshift({
          id: crypto.randomUUID(),
          at: nowIso,
          actorName: callerName,
          actorEmail: caller.email,
          actorRole: caller.role,
          service: 'TRADUCCION',
          action: approved
            ? `VoBo Dirección APROBADO en lote para cotización ENAGO ${art.translationService.inquiryCode || ''}`
            : disposition === 'RECHAZAR'
              ? `Cotización ENAGO ${art.translationService.inquiryCode || ''} RECHAZADA definitivamente en Dirección`
              : `Cotización ENAGO ${art.translationService.inquiryCode || ''} DEVUELTA para subsanación en Dirección`,
          detail: comments,
        });

        if (approved) {
          const enagoApprovedTitle = `Cotización ${art.translationService.inquiryCode || 'INQ'} aprobada por Dirección — Solicitar UNISIL a ENAGO`;
          const enagoApprovedMsg = `Dirección aprobó la cotización ${art.translationService.inquiryCode || 'INQ'} de "${art.title}" (${art.authorName}). Confirme el servicio ante ENAGO para que generen el código UNISIL y regístrelo en el expediente.`;
          await notifyUniqueInternalTargets(
            [
              { email: 'fernando.penaranda@unisimon.edu.co', role: 'coord_proyectos' },
              { email: art.assignedProfessionalEmail },
            ],
            {
              category: 'traduccion',
              severity: 'success',
              title: enagoApprovedTitle,
              message: enagoApprovedMsg,
              actionUrl: '/articulos',
              entityCode: art.articleCode,
              actorName: callerName,
              actorEmail: caller.email,
            }
          );
        } else {
          const isReject = disposition === 'RECHAZAR';
          const internalTitle = isReject
            ? `Cotización ENAGO ${art.translationService.inquiryCode || ''} rechazada en Dirección — ${art.articleCode}`
            : `Cotización ENAGO ${art.translationService.inquiryCode || ''} devuelta para subsanación — ${art.articleCode}`;
          const internalMsg = `Decisión de Dirección sobre "${art.title}" (${art.authorName}): ${comments}`;
          const mentorMsg = `Decisión de Dirección sobre "${art.title}" (${art.authorName}): ${safeCommentsNoMoney}`;

          await notifyUniqueInternalTargets(
            [
              { email: 'fernando.penaranda@unisimon.edu.co', role: 'coord_proyectos' },
              { email: 'jorge.navarro@unisimon.edu.co', role: 'admin' },
              { email: art.assignedProfessionalEmail, messageOverride: mentorMsg },
            ],
            {
              category: 'traduccion',
              severity: 'warning',
              title: internalTitle,
              message: internalMsg,
              actionUrl: '/articulos',
              entityCode: art.articleCode,
              actorName: callerName,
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
                ? `Tu solicitud de traducción/edición para "${art.title}" fue cerrada como no aprobada por Dirección de Investigación. Motivo: ${safeCommentsNoMoney}`
                : `Tu solicitud de traducción/edición para "${art.title}" requiere subsanación. Observación de Dirección de Investigación: ${safeCommentsNoMoney}. Ingresa a tu Ventanilla Docente para realizar los ajustes.`,
              actionUrl: '/solicitar?servicio=mis-tramites',
              entityCode: art.articleCode,
              actorName: callerName,
              actorEmail: caller.email,
            });
          }
        }

        art.updatedAt = nowIso;
        store.articles[idx] = recomputeArticleCosts(art);
        articlesModified = true;
        processedCount++;
      } else if (kind === 'APC_PROYECTOS') {
        const negApcDisposition: 'DEVUELTO_CORRECCION' | 'RECHAZADO' =
          disposition === 'RECHAZAR' ? 'RECHAZADO' : 'DEVUELTO_CORRECCION';
        const nextApcStatus = approved ? 'PENDIENTE_VOBO_DIRECCION' : negApcDisposition;

        if (approved) {
          if (art.apcService.directorVoBo && !art.apcService.directorVoBo.approved) {
            const dv = art.apcService.directorVoBo;
            art.apcService.decisionHistory = [
              ...(art.apcService.decisionHistory || []),
              {
                stage: 'Dirección de Investigación',
                decidedBy: dv.decidedBy,
                decidedByEmail: dv.decidedByEmail,
                decidedAt: dv.decidedAt,
                disposition: dv.disposition || 'DEVUELTO_CORRECCION',
                comments: dv.comments,
              },
            ];
            art.apcService.directorVoBo = undefined;
          }
          if (art.apcService.vicerrectoriaAuth && !art.apcService.vicerrectoriaAuth.authorized) {
            const va = art.apcService.vicerrectoriaAuth;
            art.apcService.decisionHistory = [
              ...(art.apcService.decisionHistory || []),
              {
                stage: 'Vicerrectoría de Investigación',
                decidedBy: va.decidedBy,
                decidedByEmail: va.decidedByEmail,
                decidedAt: va.decidedAt,
                disposition: va.disposition || 'DEVUELTO_CORRECCION',
                comments: va.comments,
              },
            ];
            art.apcService.vicerrectoriaAuth = undefined;
          }
        }

        art.apcService.projectsReview = {
          reviewedBy: callerName,
          reviewedByEmail: caller.email,
          reviewedAt: nowIso,
          bankVerified: approved,
          disposition: approved ? 'APROBADO' : negApcDisposition,
          comments,
        };
        art.apcService.status = nextApcStatus;
        art.auditTrail.unshift({
          id: crypto.randomUUID(),
          at: nowIso,
          actorName: callerName,
          actorEmail: caller.email,
          actorRole: caller.role,
          service: 'APC',
          action: approved
            ? 'Factura y datos bancarios APC verificados en lote — enviado a VoBo Dirección'
            : disposition === 'RECHAZAR'
              ? 'Solicitud APC rechazada definitivamente en verificación financiera de Proyectos'
              : 'Observación financiera en factura APC — devuelto para subsanación',
          detail: comments,
        });

        if (approved) {
          await emitInstitutionalNotification({
            recipientRole: 'director',
            recipientEmail: 'nataly.galan@unisimon.edu.co',
            category: 'apc',
            severity: 'info',
            title: `APC verificado por Proyectos (Pendiente VoBo Dirección) — ${art.articleCode}`,
            message: `"${art.title}" (${art.authorName}): ${comments}`,
            actionUrl: '/aprobaciones',
            entityCode: art.articleCode,
            actorName: callerName,
            actorEmail: caller.email,
          });
        } else {
          const isReject = disposition === 'RECHAZAR';
          await notifyUniqueInternalTargets(
            [
              { email: 'jorge.navarro@unisimon.edu.co', role: 'admin' },
              {
                email: art.assignedProfessionalEmail,
                messageOverride: `"${art.title}" (${art.authorName}): ${safeCommentsNoMoney}`,
              },
            ],
            {
              category: 'apc',
              severity: 'warning',
              title: isReject
                ? `Solicitud APC rechazada en Proyectos — ${art.articleCode}`
                : `Observación en Factura APC (Proyectos) — ${art.articleCode}`,
              message: `"${art.title}" (${art.authorName}): ${comments}`,
              actionUrl: '/articulos',
              entityCode: art.articleCode,
              actorName: callerName,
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
                ? `Tu solicitud de apoyo APC para "${art.title}" fue rechazada en verificación documental/financiera. Motivo: ${safeCommentsNoMoney}`
                : `Tu solicitud de apoyo APC para "${art.title}" presenta observaciones en factura o soportes bancarios: ${safeCommentsNoMoney}. Ingresa a tu Ventanilla Docente para subsanar.`,
              actionUrl: '/solicitar?servicio=mis-tramites',
              entityCode: art.articleCode,
              actorName: callerName,
              actorEmail: caller.email,
            });
          }
        }

        art.updatedAt = nowIso;
        store.articles[idx] = recomputeArticleCosts(art);
        articlesModified = true;
        processedCount++;
      } else if (kind === 'APC_VOBO_DIRECCION') {
        const negApcDisposition: 'DEVUELTO_CORRECCION' | 'RECHAZADO' =
          disposition === 'RECHAZAR' ? 'RECHAZADO' : 'DEVUELTO_CORRECCION';
        const nextApcStatus = approved ? 'PENDIENTE_AUTORIZACION_VICERRECTORIA' : negApcDisposition;

        if (approved && art.apcService.vicerrectoriaAuth && !art.apcService.vicerrectoriaAuth.authorized) {
          const va = art.apcService.vicerrectoriaAuth;
          art.apcService.decisionHistory = [
            ...(art.apcService.decisionHistory || []),
            {
              stage: 'Vicerrectoría de Investigación',
              decidedBy: va.decidedBy,
              decidedByEmail: va.decidedByEmail,
              decidedAt: va.decidedAt,
              disposition: va.disposition || 'DEVUELTO_CORRECCION',
              comments: va.comments,
            },
          ];
          art.apcService.vicerrectoriaAuth = undefined;
        }

        art.apcService.directorVoBo = {
          decidedBy: callerName,
          decidedByEmail: caller.email,
          decidedAt: nowIso,
          approved,
          disposition: approved ? 'APROBADO' : negApcDisposition,
          comments,
        };
        art.apcService.status = nextApcStatus;
        art.auditTrail.unshift({
          id: crypto.randomUUID(),
          at: nowIso,
          actorName: callerName,
          actorEmail: caller.email,
          actorRole: caller.role,
          service: 'APC',
          action: approved
            ? 'VoBo Dirección APC otorgado en lote — pasa a Autorización Vicerrectoría'
            : disposition === 'RECHAZAR'
              ? 'Solicitud APC rechazada definitivamente en Dirección de Investigación'
              : 'Solicitud APC devuelta para subsanación en Dirección de Investigación',
          detail: comments,
        });

        if (approved) {
          await emitInstitutionalNotification({
            recipientRole: 'gestor_firmas',
            recipientEmail: 'lizyany.coronado@unisimon.edu.co',
            category: 'apc',
            severity: 'info',
            title: `APC con VoBo Dirección (Por Autorizar en Vicerrectoría) — ${art.articleCode}`,
            message: `"${art.title}" (${art.authorName}): ${comments}`,
            actionUrl: '/aprobaciones',
            entityCode: art.articleCode,
            actorName: callerName,
            actorEmail: caller.email,
          });
        } else {
          const isReject = disposition === 'RECHAZAR';
          await notifyUniqueInternalTargets(
            [
              { email: 'jorge.navarro@unisimon.edu.co', role: 'admin' },
              { email: 'fernando.penaranda@unisimon.edu.co', role: 'coord_proyectos' },
              {
                email: art.assignedProfessionalEmail,
                messageOverride: `Decisión de Dirección sobre APC de "${art.title}" (${art.authorName}): ${safeCommentsNoMoney}`,
              },
            ],
            {
              category: 'apc',
              severity: 'warning',
              title: isReject
                ? `Solicitud APC rechazada en Dirección — ${art.articleCode}`
                : `Solicitud APC devuelta para subsanación en Dirección — ${art.articleCode}`,
              message: `Decisión de Dirección sobre APC de "${art.title}" (${art.authorName}): ${comments}`,
              actionUrl: '/articulos',
              entityCode: art.articleCode,
              actorName: callerName,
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
                ? `Tu solicitud de apoyo APC para "${art.title}" fue cerrada como no aprobada por Dirección de Investigación. Motivo: ${safeCommentsNoMoney}`
                : `Tu solicitud de apoyo APC para "${art.title}" requiere subsanación tras revisión de Dirección de Investigación. Motivo: ${safeCommentsNoMoney}. Ingresa a tu Ventanilla Docente para realizar los ajustes.`,
              actionUrl: '/solicitar?servicio=mis-tramites',
              entityCode: art.articleCode,
              actorName: callerName,
              actorEmail: caller.email,
            });
          }
        }

        art.updatedAt = nowIso;
        store.articles[idx] = recomputeArticleCosts(art);
        articlesModified = true;
        processedCount++;
      } else if (kind === 'APC_AUTH_VICERRECTORIA') {
        const negApcDisposition: 'DEVUELTO_CORRECCION' | 'RECHAZADO' =
          disposition === 'RECHAZAR' ? 'RECHAZADO' : 'DEVUELTO_CORRECCION';
        const nextApcStatus = approved ? 'EN_GESTION_PAGO_TESORERIA' : negApcDisposition;

        art.apcService.vicerrectoriaAuth = {
          decidedBy: callerName,
          decidedByEmail: caller.email,
          decidedAt: nowIso,
          authorized: approved,
          disposition: approved ? 'APROBADO' : negApcDisposition,
          comments,
        };
        art.apcService.status = nextApcStatus;
        art.auditTrail.unshift({
          id: crypto.randomUUID(),
          at: nowIso,
          actorName: callerName,
          actorEmail: caller.email,
          actorRole: caller.role,
          service: 'APC',
          action: approved
            ? 'Pago APC AUTORIZADO en lote por Vicerrectoría — habilitado para giro en Tesorería'
            : disposition === 'RECHAZAR'
              ? 'Autorización APC rechazada definitivamente en Vicerrectoría'
              : 'Solicitud APC devuelta para subsanación desde Vicerrectoría',
          detail: comments,
        });

        if (approved) {
          await emitInstitutionalNotification({
            recipientRole: 'coord_proyectos',
            recipientEmail: 'fernando.penaranda@unisimon.edu.co',
            category: 'apc',
            severity: 'success',
            title: `Pago APC Autorizado por Vicerrectoría — ${art.articleCode}`,
            message: `"${art.title}" (${art.authorName}) fue autorizado en Vicerrectoría y queda habilitado para gestión de pago en Tesorería. ${comments}`,
            actionUrl: '/articulos',
            entityCode: art.articleCode,
            actorName: callerName,
            actorEmail: caller.email,
          });
        } else {
          const isReject = disposition === 'RECHAZAR';
          await notifyUniqueInternalTargets(
            [
              { email: 'jorge.navarro@unisimon.edu.co', role: 'admin' },
              { email: 'fernando.penaranda@unisimon.edu.co', role: 'coord_proyectos' },
              { email: 'nataly.galan@unisimon.edu.co', role: 'director' },
              {
                email: art.assignedProfessionalEmail,
                messageOverride: `Decisión de Vicerrectoría sobre APC de "${art.title}" (${art.authorName}): ${safeCommentsNoMoney}`,
              },
            ],
            {
              category: 'apc',
              severity: 'warning',
              title: isReject
                ? `Pago APC no autorizado en Vicerrectoría — ${art.articleCode}`
                : `Solicitud APC devuelta para subsanación desde Vicerrectoría — ${art.articleCode}`,
              message: `Decisión de Vicerrectoría sobre APC de "${art.title}" (${art.authorName}): ${comments}`,
              actionUrl: '/articulos',
              entityCode: art.articleCode,
              actorName: callerName,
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
                ? `Tu solicitud de apoyo APC para "${art.title}" no fue autorizada en Vicerrectoría de Investigación. Motivo: ${safeCommentsNoMoney}`
                : `Tu solicitud de apoyo APC para "${art.title}" fue devuelta desde Vicerrectoría de Investigación para subsanación. Motivo: ${safeCommentsNoMoney}. Ingresa a tu Ventanilla Docente para realizar los ajustes.`,
              actionUrl: '/solicitar?servicio=mis-tramites',
              entityCode: art.articleCode,
              actorName: callerName,
              actorEmail: caller.email,
            });
          }
        }

        art.updatedAt = nowIso;
        store.articles[idx] = recomputeArticleCosts(art);
        articlesModified = true;
        processedCount++;
      }
    }

    if (articlesModified) {
      await saveArticlesStore(store, caller.email);
    }
    invalidateServerCache();

    return NextResponse.json({ ok: true, processedCount });
  } catch (err: unknown) {
    console.error('[POST /api/approvals-inbox] Error:', err);
    const msg = err instanceof Error ? err.message : 'Error ejecutando decisión en lote';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
