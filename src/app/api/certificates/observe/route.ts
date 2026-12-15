import { NextRequest } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { emitInstitutionalNotification } from '@/lib/notificationsEngine';
import { invalidateServerCache } from '@/lib/fastModuleCache';
import { resolveCanonicalTeamMember } from '@/lib/unisimonTeamMaster';
import {
  appendCertificateWorkflowEvent,
  type CertificateWorkflowEvent,
  type CertificateWorkflowStage,
} from '@/lib/certificateHistory';

const ALLOWED_OBSERVE_ROLES = new Set<string>([
  'admin',
  'vicerrector',
  'gestor_firmas',
  'director',
  'editor_libros',
  'coord_libros',
]);

const ALLOWED_DB_CERT_STATUSES = new Set<string>([
  'solicitado',
  'generado',
  'en_firma',
  'atendido',
  'rechazado',
  'expedido',
]);

export interface ObservationHistoryEntry {
  at: string;
  by: string;
  byEmail?: string;
  kind: 'OBSERVADO' | 'SUBSANADO';
  note: string;
  previousReviewNote?: string | null;
}

interface CertificateDbRow {
  id: string;
  consecutive_number: number;
  recipient_name: string | null;
  title_reference: string | null;
  requester_email: string | null;
  status: string;
  generated_data: Record<string, unknown> | null;
}

interface SiblingDbRow {
  id: string;
  status: string;
  generated_data: Record<string, unknown> | null;
}

interface ObserveRouteBody {
  action?: 'observe' | 'resubmit_to_sign' | 'log_status_change';
  certificateId?: string;
  note?: string;
  decision?: 'observado' | 'rechazado';
  targetStatus?: string;
  resolutionNote?: string;
  previousReviewNote?: string | null;
  isSubsanacion?: boolean;
  syncBatchSiblings?: boolean;
}

function hasRecentWorkflowEvent(
  rawHistory: unknown,
  stage: CertificateWorkflowStage,
  expectedDetail?: string | null,
  windowMs = 15_000,
): boolean {
  if (!Array.isArray(rawHistory) || rawHistory.length === 0) return false;
  const nowMs = Date.now();
  const cleanExpected = (expectedDetail || '').trim();
  for (let i = rawHistory.length - 1; i >= 0; i--) {
    const item = rawHistory[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<CertificateWorkflowEvent>;
    if (rec.stage !== stage) continue;
    const itemMs = Date.parse(String(rec.at || ''));
    if (!Number.isFinite(itemMs) || Math.abs(nowMs - itemMs) > windowMs) continue;
    if (!cleanExpected || (rec.detail || '').trim() === cleanExpected) {
      return true;
    }
  }
  return false;
}

export async function POST(request: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return Response.json({ error: 'No autenticado' }, { status: 401 });
    }

    if (!caller.active || !ALLOWED_OBSERVE_ROLES.has(caller.role)) {
      return Response.json(
        { error: 'No tienes permisos para gestionar observaciones o estados de certificados.' },
        { status: 403 },
      );
    }

    const rawBody: unknown = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      return Response.json({ error: 'Cuerpo de solicitud inválido.' }, { status: 400 });
    }

    const body = rawBody as ObserveRouteBody;
    const action = body.action;
    const certificateId =
      typeof body.certificateId === 'string' ? body.certificateId.trim() : '';

    const teamMember = resolveCanonicalTeamMember(caller.email);
    const profileName =
      typeof caller.profile?.full_name === 'string' ? caller.profile.full_name.trim() : '';
    const metaName =
      typeof caller.user.user_metadata?.full_name === 'string'
        ? caller.user.user_metadata.full_name.trim()
        : '';
    const callerName = teamMember?.shortName || profileName || metaName || caller.email;

    /* ─── 1. DEVOLUCIÓN CON OBSERVACIÓN / RECHAZO ─────────────────────────── */
    if (action === 'observe') {
      const cleanNote = typeof body.note === 'string' ? body.note.trim() : '';
      if (!certificateId || cleanNote.length < 4) {
        return Response.json(
          {
            error:
              'Debes especificar el certificado y un motivo de observación válido (mínimo 4 caracteres).',
          },
          { status: 400 },
        );
      }

      const { data: certData, error: certErr } = await caller.admin
        .from('certificates')
        .select(
          'id, consecutive_number, recipient_name, title_reference, requester_email, status, generated_data',
        )
        .eq('id', certificateId)
        .maybeSingle();

      if (certErr || !certData) {
        return Response.json({ error: 'El certificado indicado no existe.' }, { status: 404 });
      }

      const cert = certData as CertificateDbRow;
      const decision: 'observado' | 'rechazado' =
        body.decision === 'rechazado' ? 'rechazado' : 'observado';
      const nowIso = new Date().toISOString();

      const gd: Record<string, unknown> =
        cert.generated_data && typeof cert.generated_data === 'object'
          ? { ...cert.generated_data }
          : {};
      const prevHistory: ObservationHistoryEntry[] = Array.isArray(gd.observation_history)
        ? (gd.observation_history as ObservationHistoryEntry[])
        : [];
      const historyEntry: ObservationHistoryEntry = {
        at: nowIso,
        by: callerName,
        byEmail: caller.email,
        kind: 'OBSERVADO',
        note: cleanNote,
      };

      const wfStage: CertificateWorkflowStage =
        decision === 'rechazado' ? 'RECHAZADO' : 'OBSERVADO';
      const wfAction =
        decision === 'rechazado'
          ? 'Expediente rechazado en revisión documental'
          : 'Certificado devuelto con observación a Publicaciones';

      // PostgreSQL constraint `certificates_status_check` only accepts:
      // 'solicitado' | 'generado' | 'en_firma' | 'atendido' | 'rechazado' | 'expedido'
      const nextStatus = decision === 'rechazado' ? 'rechazado' : 'solicitado';
      const nextGd: Record<string, unknown> = {
        ...gd,
        workflow_status: decision === 'rechazado' ? 'rechazado' : 'observado',
        review_notes: cleanNote,
        observed_by: callerName,
        observed_by_email: caller.email,
        observed_at: nowIso,
        observation_history: [...prevHistory, historyEntry],
        workflow_history: appendCertificateWorkflowEvent(gd.workflow_history, {
          at: nowIso,
          stage: wfStage,
          actorName: callerName,
          actorRole: caller.role,
          action: wfAction,
          detail: cleanNote,
        }),
      };

      const { error: updErr } = await caller.admin
        .from('certificates')
        .update({
          status: nextStatus,
          generated_data: nextGd,
        })
        .eq('id', certificateId);

      if (updErr) {
        return Response.json(
          { error: `No se pudo actualizar el certificado: ${updErr.message}` },
          { status: 500 },
        );
      }

      // Optional synchronization across non-signed siblings in a dual package
      const batchGroupId =
        typeof gd.batch_group_id === 'string' ? gd.batch_group_id.trim() : '';
      if (batchGroupId && body.syncBatchSiblings) {
        const { data: siblingRows } = await caller.admin
          .from('certificates')
          .select('id, status, generated_data')
          .eq('generated_data->>batch_group_id', batchGroupId)
          .neq('id', certificateId);

        const editableSiblings = ((siblingRows as SiblingDbRow[] | null) || []).filter(
          (s) => s.status !== 'expedido' && s.status !== 'atendido',
        );

        if (editableSiblings.length > 0) {
          await Promise.all(
            editableSiblings.map((sib) => {
              const sibGd: Record<string, unknown> =
                sib.generated_data && typeof sib.generated_data === 'object'
                  ? { ...sib.generated_data }
                  : {};
              const sibHistory: ObservationHistoryEntry[] = Array.isArray(
                sibGd.observation_history,
              )
                ? (sibGd.observation_history as ObservationHistoryEntry[])
                : [];
              return caller.admin
                .from('certificates')
                .update({
                  status: nextStatus,
                  generated_data: {
                    ...sibGd,
                    workflow_status: decision === 'rechazado' ? 'rechazado' : 'observado',
                    review_notes: cleanNote,
                    observed_by: callerName,
                    observed_by_email: caller.email,
                    observed_at: nowIso,
                    observation_history: [...sibHistory, historyEntry],
                    workflow_history: appendCertificateWorkflowEvent(sibGd.workflow_history, {
                      at: nowIso,
                      stage: wfStage,
                      actorName: callerName,
                      actorRole: caller.role,
                      action: wfAction,
                      detail: cleanNote,
                    }),
                  },
                })
                .eq('id', sib.id);
            }),
          );
        }
      }

      invalidateServerCache();

      const workTitle = cert.title_reference || cert.recipient_name || 'Publicación Académica';
      const recipientSuffix = cert.recipient_name ? ` — ${cert.recipient_name}` : '';
      const notifTitle =
        decision === 'rechazado'
          ? `Certificado #${cert.consecutive_number} rechazado en revisión`
          : `Certificado #${cert.consecutive_number} devuelto con observación`;
      const notifMessage = `Obra/Destinatario: "${workTitle}"${recipientSuffix}. Observación de ${callerName}: "${cleanNote}"`;
      const entityCode = `CERT-${cert.consecutive_number}`;

      const notifPromises: Promise<void>[] = [
        emitInstitutionalNotification({
          recipientEmail: 'jorge.navarro@unisimon.edu.co',
          recipientRole: 'admin',
          category: 'certificados',
          severity: 'warning',
          title: notifTitle,
          message: notifMessage,
          actionUrl: '/certificates?tab=bandeja',
          entityCode,
          actorName: callerName,
          actorEmail: caller.email,
        }),
        emitInstitutionalNotification({
          recipientRole: 'editor_libros',
          category: 'certificados',
          severity: 'warning',
          title: notifTitle,
          message: notifMessage,
          actionUrl: '/certificates?tab=bandeja',
          entityCode,
          actorName: callerName,
          actorEmail: caller.email,
        }),
      ];

      if (decision === 'rechazado' && cert.requester_email) {
        notifPromises.push(
          emitInstitutionalNotification({
            recipientEmail: cert.requester_email,
            category: 'certificados',
            severity: 'warning',
            title: `Solicitud de Certificado #${cert.consecutive_number} rechazada`,
            message: `Tu solicitud para "${workTitle}" fue revisada con resultado rechazado. Motivo: "${cleanNote}"`,
            actionUrl: '/solicitar-certificado',
            entityCode,
            actorName: callerName,
            actorEmail: caller.email,
          }),
        );
      }

      await Promise.all(notifPromises);

      return Response.json({ ok: true });
    }

    /* ─── 2. SUBSANACIÓN Y REENVÍO A FIRMA ────────────────────────────────── */
    if (action === 'resubmit_to_sign') {
      if (!certificateId) {
        return Response.json(
          { error: 'Debes indicar el identificador del certificado.' },
          { status: 400 },
        );
      }

      const { data: certData, error: certErr } = await caller.admin
        .from('certificates')
        .select(
          'id, consecutive_number, recipient_name, title_reference, requester_email, status, generated_data',
        )
        .eq('id', certificateId)
        .maybeSingle();

      if (certErr || !certData) {
        return Response.json({ error: 'El certificado indicado no existe.' }, { status: 404 });
      }

      const cert = certData as CertificateDbRow;
      const nextStatus: 'en_firma' | 'generado' =
        body.targetStatus === 'generado' ? 'generado' : 'en_firma';
      const cleanResolution =
        typeof body.resolutionNote === 'string' ? body.resolutionNote.trim() : '';
      const nowIso = new Date().toISOString();

      const gd: Record<string, unknown> =
        cert.generated_data && typeof cert.generated_data === 'object'
          ? { ...cert.generated_data }
          : {};

      const dbReviewNote =
        typeof gd.review_notes === 'string' && gd.review_notes.trim()
          ? gd.review_notes.trim()
          : null;
      const bodyPrevReviewNote =
        typeof body.previousReviewNote === 'string' && body.previousReviewNote.trim()
          ? body.previousReviewNote.trim()
          : null;
      const previousReviewNote = dbReviewNote || bodyPrevReviewNote;

      const wasObserved = Boolean(
        gd.workflow_status === 'observado' ||
          previousReviewNote ||
          body.isSubsanacion ||
          cleanResolution,
      );

      const prevHistory: ObservationHistoryEntry[] = Array.isArray(gd.observation_history)
        ? (gd.observation_history as ObservationHistoryEntry[])
        : [];

      const nextGd: Record<string, unknown> = {
        ...gd,
        workflow_status: nextStatus,
      };
      delete nextGd.review_notes;

      if (wasObserved) {
        const effectiveResolution =
          cleanResolution || 'Ajustes aplicados y documento regenerado.';
        const subsanadoEntry: ObservationHistoryEntry = {
          at: nowIso,
          by: callerName,
          byEmail: caller.email,
          kind: 'SUBSANADO',
          note: effectiveResolution,
          previousReviewNote,
        };
        nextGd.observation_history = [...prevHistory, subsanadoEntry];
        nextGd.resubmitted_at = nowIso;
        nextGd.resubmitted_by = callerName;
        nextGd.resolution_note = cleanResolution || null;

        if (!hasRecentWorkflowEvent(gd.workflow_history, 'SUBSANADO', effectiveResolution, 15_000)) {
          nextGd.workflow_history = appendCertificateWorkflowEvent(gd.workflow_history, {
            at: nowIso,
            stage: 'SUBSANADO',
            actorName: callerName,
            actorRole: caller.role,
            action:
              nextStatus === 'en_firma'
                ? 'Observación subsanada y certificado reenviado a Firma Vicerrectoría'
                : 'Observación subsanada y documento actualizado en Jefatura',
            detail: effectiveResolution,
          });
        }
      } else {
        const targetStage: CertificateWorkflowStage =
          nextStatus === 'en_firma' ? 'EN_FIRMA' : 'PROYECTADO';
        if (
          !hasRecentWorkflowEvent(gd.workflow_history, targetStage, undefined, 15_000) &&
          !hasRecentWorkflowEvent(gd.workflow_history, 'PROYECTADO', undefined, 15_000)
        ) {
          nextGd.workflow_history = appendCertificateWorkflowEvent(gd.workflow_history, {
            at: nowIso,
            stage: targetStage,
            actorName: callerName,
            actorRole: caller.role,
            action:
              nextStatus === 'en_firma'
                ? 'Certificado remitido a Firma Vicerrectoría'
                : 'Certificado proyectado en Jefatura de Publicaciones',
            detail: null,
          });
        }
      }

      const { error: updErr } = await caller.admin
        .from('certificates')
        .update({
          status: nextStatus,
          generated_data: nextGd,
        })
        .eq('id', certificateId);

      if (updErr) {
        return Response.json(
          { error: `No se pudo reenviar el certificado: ${updErr.message}` },
          { status: 500 },
        );
      }

      invalidateServerCache();

      if (nextStatus === 'en_firma') {
        const workTitle = cert.title_reference || cert.recipient_name || 'Publicación Académica';
        const recipientSuffix = cert.recipient_name ? ` (${cert.recipient_name})` : '';
        const entityCode = `CERT-${cert.consecutive_number}`;

        if (wasObserved) {
          const detailSuffix = cleanResolution
            ? ` Nota de corrección: "${cleanResolution}"`
            : ' Ajustes aplicados y documento regenerado.';
          await emitInstitutionalNotification({
            recipientRole: 'gestor_firmas',
            recipientEmail: 'lizyany.coronado@unisimon.edu.co',
            category: 'certificados',
            severity: 'info',
            title: `Certificado #${cert.consecutive_number} corregido y reenviado a Firma`,
            message: `Obra subsanada: "${workTitle}"${recipientSuffix}.${detailSuffix}`,
            actionUrl: '/certificates?tab=firmas',
            entityCode,
            actorName: callerName,
            actorEmail: caller.email,
          });
        } else {
          await emitInstitutionalNotification({
            recipientRole: 'gestor_firmas',
            recipientEmail: 'lizyany.coronado@unisimon.edu.co',
            category: 'certificados',
            severity: 'info',
            title: `Certificado #${cert.consecutive_number} enviado a Firma Vicerrectoría`,
            message: `Expediente proyectado para "${workTitle}"${recipientSuffix} disponible para revisión y firma digital.`,
            actionUrl: '/certificates?tab=firmas',
            entityCode,
            actorName: callerName,
            actorEmail: caller.email,
          });
        }
      }

      return Response.json({ ok: true, status: nextStatus, generated_data: nextGd });
    }

    /* ─── 3. CAMBIO MANUAL DE ESTADO CON BITÁCORA INMUTABLE ───────────────── */
    if (action === 'log_status_change') {
      const rawTarget = typeof body.targetStatus === 'string' ? body.targetStatus.trim() : '';
      if (!certificateId || !rawTarget) {
        return Response.json(
          { error: 'Debes indicar el certificado y el estado destino.' },
          { status: 400 },
        );
      }

      const dbStatus =
        rawTarget === 'firmado'
          ? 'expedido'
          : rawTarget === 'entregado'
            ? 'atendido'
            : rawTarget;

      if (!ALLOWED_DB_CERT_STATUSES.has(dbStatus)) {
        return Response.json({ error: 'Estado de certificado no permitido.' }, { status: 400 });
      }

      const { data: certData, error: certErr } = await caller.admin
        .from('certificates')
        .select(
          'id, consecutive_number, recipient_name, title_reference, requester_email, status, generated_data',
        )
        .eq('id', certificateId)
        .maybeSingle();

      if (certErr || !certData) {
        return Response.json({ error: 'El certificado indicado no existe.' }, { status: 404 });
      }

      const cert = certData as CertificateDbRow;
      const nowIso = new Date().toISOString();
      const gd: Record<string, unknown> =
        cert.generated_data && typeof cert.generated_data === 'object'
          ? { ...cert.generated_data }
          : {};

      let stage: CertificateWorkflowStage = 'ESTADO';
      let actionLabel = `Estado del expediente actualizado a ${dbStatus}`;

      if (dbStatus === 'atendido') {
        stage = 'ENTREGADO';
        actionLabel = 'Certificado marcado como entregado al investigador';
      } else if (dbStatus === 'en_firma') {
        stage = 'EN_FIRMA';
        actionLabel = 'Expediente remitido a Firma Vicerrectoría';
      } else if (dbStatus === 'generado') {
        stage = 'PROYECTADO';
        actionLabel = 'Estado actualizado a Proyectado (Jefatura de Publicaciones)';
      } else if (dbStatus === 'expedido') {
        stage = 'EXPEDIDO';
        actionLabel = 'Estado actualizado a Firmado y Publicado';
      } else if (dbStatus === 'rechazado') {
        stage = 'RECHAZADO';
        actionLabel = 'Estado actualizado a Rechazado';
      } else if (dbStatus === 'solicitado') {
        stage = 'ESTADO';
        actionLabel = 'Estado del expediente restablecido a Solicitado';
      }

      const cleanNote = typeof body.note === 'string' && body.note.trim() ? body.note.trim() : null;

      const nextGd: Record<string, unknown> = {
        ...gd,
        workflow_status: dbStatus,
        ...(dbStatus === 'atendido' ? { delivered_at: nowIso, delivered_by: callerName } : {}),
        workflow_history: appendCertificateWorkflowEvent(gd.workflow_history, {
          at: nowIso,
          stage,
          actorName: callerName,
          actorRole: caller.role,
          action: actionLabel,
          detail: cleanNote,
        }),
      };

      if (dbStatus !== 'solicitado') {
        delete nextGd.review_notes;
      }

      const { error: updErr } = await caller.admin
        .from('certificates')
        .update({
          status: dbStatus,
          generated_data: nextGd,
        })
        .eq('id', certificateId);

      if (updErr) {
        return Response.json(
          { error: `No se pudo actualizar el estado: ${updErr.message}` },
          { status: 500 },
        );
      }

      invalidateServerCache();

      if (dbStatus === 'en_firma' && cert.status !== 'en_firma') {
        const workTitle = cert.title_reference || cert.recipient_name || 'Publicación Académica';
        const recipientSuffix = cert.recipient_name ? ` (${cert.recipient_name})` : '';
        await emitInstitutionalNotification({
          recipientRole: 'gestor_firmas',
          recipientEmail: 'lizyany.coronado@unisimon.edu.co',
          category: 'certificados',
          severity: 'info',
          title: `Certificado #${cert.consecutive_number} enviado a Firma Vicerrectoría`,
          message: `El expediente "${workTitle}"${recipientSuffix} fue remitido a la bandeja de Firma Digital.`,
          actionUrl: '/certificates?tab=firmas',
          entityCode: `CERT-${cert.consecutive_number}`,
          actorName: callerName,
          actorEmail: caller.email,
        });
      }

      return Response.json({ ok: true, status: dbStatus, generated_data: nextGd });
    }

    return Response.json({ error: 'Acción inválida.' }, { status: 400 });
  } catch (err: unknown) {
    console.error('[POST /api/certificates/observe] Error:', err);
    return Response.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Error interno al procesar la acción sobre el certificado.',
      },
      { status: 500 },
    );
  }
}
