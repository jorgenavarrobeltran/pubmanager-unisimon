export type CertificateWorkflowStage =
  | 'SOLICITADO'
  | 'PROYECTADO'
  | 'EN_FIRMA'
  | 'OBSERVADO'
  | 'SUBSANADO'
  | 'EXPEDIDO'
  | 'ENTREGADO'
  | 'RECHAZADO'
  | 'ESTADO';

export interface CertificateWorkflowEvent {
  id?: string;
  at: string;
  stage: CertificateWorkflowStage;
  actorName: string;
  actorRole?: string;
  action: string;
  detail?: string | null;
}

interface LegacyObservationHistoryItem {
  at?: unknown;
  by?: unknown;
  byEmail?: unknown;
  kind?: unknown;
  note?: unknown;
  previousReviewNote?: unknown;
}

export interface CertificateTimelineSource {
  created_at?: string | null;
  issue_date?: string | null;
  status?: string | null;
  requester_name?: string | null;
  generated_data?: Record<string, unknown> | null;
}

const VALID_STAGES = new Set<CertificateWorkflowStage>([
  'SOLICITADO',
  'PROYECTADO',
  'EN_FIRMA',
  'OBSERVADO',
  'SUBSANADO',
  'EXPEDIDO',
  'ENTREGADO',
  'RECHAZADO',
  'ESTADO',
]);

const STAGE_LIFECYCLE_RANK: Record<CertificateWorkflowStage, number> = {
  SOLICITADO: 1,
  PROYECTADO: 2,
  EN_FIRMA: 3,
  OBSERVADO: 4,
  SUBSANADO: 5,
  RECHAZADO: 6,
  ESTADO: 7,
  EXPEDIDO: 8,
  ENTREGADO: 9,
};

function safeParseMs(iso?: string | null): number {
  if (!iso || typeof iso !== 'string') return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeExistingEvents(raw: unknown): CertificateWorkflowEvent[] {
  if (!Array.isArray(raw)) return [];
  const valid: CertificateWorkflowEvent[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const stageRaw = typeof rec.stage === 'string' ? rec.stage.trim() : '';
    const atRaw = typeof rec.at === 'string' ? rec.at.trim() : '';
    const actorRaw = typeof rec.actorName === 'string' ? rec.actorName.trim() : '';
    const actionRaw = typeof rec.action === 'string' ? rec.action.trim() : '';

    if (
      !VALID_STAGES.has(stageRaw as CertificateWorkflowStage) ||
      !atRaw ||
      !actorRaw ||
      !actionRaw
    ) {
      continue;
    }

    valid.push({
      id:
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : `wf-${i}-${stageRaw}-${atRaw}`,
      at: atRaw,
      stage: stageRaw as CertificateWorkflowStage,
      actorName: actorRaw,
      ...(typeof rec.actorRole === 'string' && rec.actorRole.trim()
        ? { actorRole: rec.actorRole.trim() }
        : {}),
      action: actionRaw,
      detail:
        typeof rec.detail === 'string' && rec.detail.trim() ? rec.detail.trim() : null,
    });
  }
  return valid;
}

function makeEventId(stage: CertificateWorkflowStage): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `evt-${Date.now()}-${stage.toLowerCase()}-${rand}`;
}

/**
 * Preserva las entradas previas válidas de `workflow_history` y anexa `entry` con un `id` único inmutable.
 */
export function appendCertificateWorkflowEvent(
  existingHistory: unknown,
  entry: CertificateWorkflowEvent,
): CertificateWorkflowEvent[] {
  const prev = normalizeExistingEvents(existingHistory);
  const nextEntry: CertificateWorkflowEvent = {
    id: entry.id && entry.id.trim() ? entry.id.trim() : makeEventId(entry.stage),
    at: entry.at || new Date().toISOString(),
    stage: entry.stage,
    actorName: entry.actorName.trim() || 'Sistema SIGED Unisimón',
    ...(entry.actorRole ? { actorRole: entry.actorRole } : {}),
    action: entry.action.trim(),
    detail: entry.detail && entry.detail.trim() ? entry.detail.trim() : null,
  };
  return [...prev, nextEntry];
}

/**
 * Construye la línea de tiempo completa, retrocompatible y deduplicada del certificado.
 * Orden consistente: **descendente (del hito más reciente arriba al hito inicial de radicación abajo)**.
 */
export function buildCompleteCertificateTimeline(
  cert: CertificateTimelineSource,
): CertificateWorkflowEvent[] {
  const gd: Record<string, unknown> =
    cert.generated_data && typeof cert.generated_data === 'object'
      ? cert.generated_data
      : {};

  const events: CertificateWorkflowEvent[] = normalizeExistingEvents(gd.workflow_history);

  const hasEventNear = (
    stages: CertificateWorkflowStage[],
    targetIso: string,
    windowMs = 60_000,
    matchDetail?: string | null,
  ): boolean => {
    const targetMs = safeParseMs(targetIso);
    const cleanDetail = (matchDetail || '').trim();
    return events.some((e) => {
      if (!stages.includes(e.stage)) return false;
      const eMs = safeParseMs(e.at);
      if (targetMs > 0 && eMs > 0 && Math.abs(eMs - targetMs) <= windowMs) {
        return true;
      }
      if (cleanDetail && (e.detail || '').trim() === cleanDetail) {
        return true;
      }
      return false;
    });
  };

  const createdIso =
    (typeof cert.created_at === 'string' && cert.created_at.trim()) ||
    (typeof cert.issue_date === 'string' && cert.issue_date.trim()
      ? `${cert.issue_date.trim()}T08:00:00.000Z`
      : '2024-01-01T08:00:00.000Z');

  // 1. Evento inicial SOLICITADO (retrocompatible para todo certificado histórico)
  if (!events.some((e) => e.stage === 'SOLICITADO')) {
    const requester =
      (typeof cert.requester_name === 'string' && cert.requester_name.trim()) ||
      (typeof gd.nombre_investigador === 'string' && gd.nombre_investigador.trim()) ||
      (typeof gd.nombre_autor === 'string' && gd.nombre_autor.trim()) ||
      'Radicación en sistema';
    const trackingCode =
      typeof gd.tracking_code === 'string' && gd.tracking_code.trim()
        ? gd.tracking_code.trim()
        : '';

    events.push({
      id: `synth-solicitado-${createdIso}`,
      at: createdIso,
      stage: 'SOLICITADO',
      actorName: requester,
      action: trackingCode
        ? `Solicitud radicada en sistema (${trackingCode})`
        : 'Solicitud registrada en sistema',
      detail:
        typeof gd.request_channel_detail === 'string' && gd.request_channel_detail.trim()
          ? `Canal de ingreso: ${gd.request_channel_detail.trim()}`
          : null,
    });
  }

  // 2. Evento PROYECTADO desde gd.projected_at si no existe un PROYECTADO/EN_FIRMA/SUBSANADO cercano
  const projectedAt =
    typeof gd.projected_at === 'string' && gd.projected_at.trim()
      ? gd.projected_at.trim()
      : '';
  if (
    projectedAt &&
    !hasEventNear(['PROYECTADO', 'EN_FIRMA', 'SUBSANADO'], projectedAt, 90_000)
  ) {
    const projectedBy =
      (typeof gd.projected_by_user === 'string' && gd.projected_by_user.trim()) ||
      'Departamento de Publicaciones';
    const projectedFile =
      typeof gd.projected_docx_name === 'string' && gd.projected_docx_name.trim()
        ? `Documento: ${gd.projected_docx_name.trim()}`
        : null;

    events.push({
      id: `synth-proyectado-${projectedAt}`,
      at: projectedAt,
      stage: 'PROYECTADO',
      actorName: projectedBy,
      action: 'Certificado proyectado con código QR institucional',
      detail: projectedFile,
    });
  }

  // 3. Eventos desde gd.observation_history (OBSERVADO y SUBSANADO) no reflejados en el mismo minuto
  if (Array.isArray(gd.observation_history)) {
    const rawObsList = gd.observation_history as LegacyObservationHistoryItem[];
    for (let idx = 0; idx < rawObsList.length; idx++) {
      const item = rawObsList[idx];
      if (!item || typeof item !== 'object') continue;
      const itemAt = typeof item.at === 'string' ? item.at.trim() : '';
      const itemBy =
        (typeof item.by === 'string' && item.by.trim()) ||
        (typeof item.byEmail === 'string' && item.byEmail.trim()) ||
        'Revisión Institucional';
      const itemNote = typeof item.note === 'string' ? item.note.trim() : '';
      const isSubsanado = item.kind === 'SUBSANADO';
      const mappedStage: CertificateWorkflowStage = isSubsanado ? 'SUBSANADO' : 'OBSERVADO';

      if (!itemAt) continue;

      const checkStages: CertificateWorkflowStage[] = isSubsanado
        ? ['SUBSANADO']
        : ['OBSERVADO', 'RECHAZADO'];

      if (hasEventNear(checkStages, itemAt, 60_000, itemNote)) {
        continue;
      }

      events.push({
        id: `synth-obs-${idx}-${itemAt}`,
        at: itemAt,
        stage: mappedStage,
        actorName: itemBy,
        action: isSubsanado
          ? 'Observación subsanada y documento reenviado'
          : 'Certificado devuelto con observación',
        detail: itemNote || null,
      });
    }
  }

  // 4. Si gd.observed_at y gd.review_notes existen sin estar reflejados aún
  const observedAt =
    typeof gd.observed_at === 'string' && gd.observed_at.trim()
      ? gd.observed_at.trim()
      : '';
  const activeReviewNotes =
    typeof gd.review_notes === 'string' && gd.review_notes.trim()
      ? gd.review_notes.trim()
      : '';
  if (
    observedAt &&
    activeReviewNotes &&
    !hasEventNear(['OBSERVADO', 'RECHAZADO'], observedAt, 60_000, activeReviewNotes)
  ) {
    const isRejected =
      cert.status === 'rechazado' || gd.workflow_status === 'rechazado';
    const observer =
      (typeof gd.observed_by === 'string' && gd.observed_by.trim()) ||
      (typeof gd.observed_by_email === 'string' && gd.observed_by_email.trim()) ||
      'Revisión de Firmas / Vicerrectoría';

    events.push({
      id: `synth-active-obs-${observedAt}`,
      at: observedAt,
      stage: isRejected ? 'RECHAZADO' : 'OBSERVADO',
      actorName: observer,
      action: isRejected
        ? 'Expediente rechazado en revisión documental'
        : 'Certificado devuelto con observación',
      detail: activeReviewNotes,
    });
  }

  // 4b. Si actualmente está en_firma y no tiene ningún evento EN_FIRMA o SUBSANADO registrado
  if (
    cert.status === 'en_firma' &&
    !events.some((e) => e.stage === 'EN_FIRMA' || e.stage === 'SUBSANADO')
  ) {
    const enFirmaAt =
      (typeof gd.resubmitted_at === 'string' && gd.resubmitted_at.trim()) ||
      projectedAt ||
      new Date(Math.max(safeParseMs(createdIso) + 30_000, Date.now())).toISOString();
    const enFirmaActor =
      (typeof gd.resubmitted_by === 'string' && gd.resubmitted_by.trim()) ||
      (typeof gd.projected_by_user === 'string' && gd.projected_by_user.trim()) ||
      'Departamento de Publicaciones';

    events.push({
      id: `synth-enfirma-${enFirmaAt}`,
      at: enFirmaAt,
      stage: 'EN_FIRMA',
      actorName: enFirmaActor,
      action: 'Remitido a Bandeja de Firma Digital — Vicerrectoría',
      detail:
        typeof gd.resolution_note === 'string' && gd.resolution_note.trim()
          ? gd.resolution_note.trim()
          : null,
    });
  }

  // 5. Evento EXPEDIDO cuando status === 'expedido' || status === 'atendido'
  if (
    (cert.status === 'expedido' || cert.status === 'atendido') &&
    !events.some((e) => e.stage === 'EXPEDIDO')
  ) {
    const signedAtRaw =
      typeof gd.signed_at === 'string' && gd.signed_at.trim() ? gd.signed_at.trim() : '';
    const issueDateRaw =
      typeof cert.issue_date === 'string' && cert.issue_date.trim()
        ? cert.issue_date.trim()
        : '';

    let expedidoIso = signedAtRaw;
    if (!expedidoIso) {
      const candidateMs = issueDateRaw
        ? safeParseMs(`${issueDateRaw}T17:00:00.000Z`)
        : 0;
      const minAfterCreated = safeParseMs(createdIso) + 60_000;
      expedidoIso = new Date(Math.max(candidateMs, minAfterCreated)).toISOString();
    }

    const signerName =
      (typeof gd.signed_by_name === 'string' && gd.signed_by_name.trim()) ||
      (typeof gd.signed_by_user === 'string' && gd.signed_by_user.trim()) ||
      (typeof gd.signer_authority === 'string' && gd.signer_authority.trim()) ||
      'Autoridad Firmante Unisimón';
    const verCode =
      typeof gd.verification_code === 'string' && gd.verification_code.trim()
        ? gd.verification_code.trim()
        : '';

    events.push({
      id: `synth-expedido-${expedidoIso}`,
      at: expedidoIso,
      stage: 'EXPEDIDO',
      actorName: signerName,
      action: gd.digital_signature_applied
        ? 'Firmado digitalmente con código QR'
        : 'Certificado firmado y expedido oficialmente',
      detail: verCode ? `Código de verificación QR: ${verCode}` : null,
    });
  }

  // 6. Evento ENTREGADO cuando status === 'atendido' y no existe aún en workflow_history
  if (cert.status === 'atendido' && !events.some((e) => e.stage === 'ENTREGADO')) {
    let maxPrevMs = safeParseMs(createdIso);
    for (const ev of events) {
      const ms = safeParseMs(ev.at);
      if (ms > maxPrevMs) maxPrevMs = ms;
    }
    const deliveredIso =
      (typeof gd.delivered_at === 'string' && gd.delivered_at.trim()) ||
      new Date(maxPrevMs + 60_000).toISOString();

    events.push({
      id: `synth-entregado-${deliveredIso}`,
      at: deliveredIso,
      stage: 'ENTREGADO',
      actorName: 'Departamento de Publicaciones',
      action: 'Certificado entregado al investigador solicitante',
      detail: null,
    });
  }

  // 7. Deduplicación final y orden descendente (más reciente primero)
  const deduped: CertificateWorkflowEvent[] = [];
  for (const ev of events) {
    const evMs = safeParseMs(ev.at);
    const evDetail = (ev.detail || '').trim();
    const isDuplicate = deduped.some((d) => {
      if (d.stage !== ev.stage) return false;
      const dMs = safeParseMs(d.at);
      const sameMinute = evMs > 0 && dMs > 0 && Math.abs(evMs - dMs) <= 15_000;
      return sameMinute && (d.detail || '').trim() === evDetail;
    });
    if (!isDuplicate) {
      deduped.push(ev);
    }
  }

  deduped.sort((a, b) => {
    const diff = safeParseMs(b.at) - safeParseMs(a.at);
    if (diff !== 0) return diff;
    return (STAGE_LIFECYCLE_RANK[b.stage] || 0) - (STAGE_LIFECYCLE_RANK[a.stage] || 0);
  });

  return deduped.map((ev, idx) => ({
    ...ev,
    id: ev.id || `tl-${idx}-${ev.stage}-${ev.at}`,
  }));
}
