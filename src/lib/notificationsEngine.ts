import type { SupabaseClient } from '@supabase/supabase-js';
import { getRelationalAdminClient, fetchAllPgRows } from './docentesRelationalEngine';
import { loadApcCloudStore, loadTranslationsCloudStore, loadCompilatioStore } from './liveDataEngine';
import { loadArticlesStore } from './articlesCloudStore';
import {
  computeSlaAnalytics,
  type SlaCertificateInput,
  type SlaPolicyRow,
  type SlaTranslationOrderInput,
} from './slaAndEvaluationEngine';
import { normalizeAppRole, type Role } from './roleAccessMatrix';
import { PUBLICACIONES_TEAM_MASTER } from './unisimonTeamMaster';

export type NotificationCategory =
  | 'similitud'
  | 'traduccion'
  | 'apc'
  | 'certificados'
  | 'libros'
  | 'mentorias'
  | 'finanzas'
  | 'sla'
  | 'minciencias'
  | 'cron'
  | 'sistema';

export type NotificationSeverity = 'info' | 'success' | 'warning' | 'critical';

export interface EmitNotificationInput {
  recipientEmail?: string | null;
  recipientRole?: Role | string | null;
  category: NotificationCategory;
  severity?: NotificationSeverity;
  title: string;
  message: string;
  actionUrl?: string | null;
  entityCode?: string | null;
  actorName?: string | null;
  actorEmail?: string | null;
  sendEmail?: boolean;
  metadata?: Record<string, unknown>;
}

function buildInstitutionalEmailHtml(input: EmitNotificationInput): string {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://pubmanager-unisimon.vercel.app').replace(/\/$/, '');
  const ctaHref = input.actionUrl
    ? input.actionUrl.startsWith('http')
      ? input.actionUrl
      : `${appUrl}${input.actionUrl.startsWith('/') ? '' : '/'}${input.actionUrl}`
    : appUrl;

  return `
    <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:620px;margin:0 auto;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;background:#FFFFFF;">
      <div style="background:linear-gradient(135deg,#04391B 0%,#09843B 55%,#0E7490 100%);padding:22px 26px;color:#FFFFFF;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.6px;opacity:0.9;text-transform:uppercase;">
          Universidad Simón Bolívar · Departamento de Publicaciones
        </div>
        <h2 style="margin:6px 0 0;font-size:19px;font-weight:800;line-height:1.3;">${input.title}</h2>
      </div>
      <div style="padding:24px 26px;color:#1E293B;font-size:14px;line-height:1.6;">
        ${input.entityCode ? `<div style="display:inline-block;padding:4px 10px;border-radius:8px;background:#ECFDF5;color:#065F46;font-weight:800;font-size:12px;margin-bottom:12px;">Expediente: ${input.entityCode}</div>` : ''}
        <p style="margin:0 0 18px;">${input.message}</p>
        ${input.actorName ? `<p style="margin:0 0 18px;font-size:12.5px;color:#64748B;">Gestionado por: <strong>${input.actorName}</strong></p>` : ''}
        <a href="${ctaHref}" style="display:inline-block;padding:11px 20px;border-radius:10px;background:#09843B;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13.5px;">
          Abrir en SIGED Unisimón →
        </a>
      </div>
      <div style="padding:14px 26px;background:#F8FAFC;border-top:1px solid #E2E8F0;font-size:11.5px;color:#64748B;">
        Notificación automática transaccional de SIGED — Departamento de Publicaciones · Universidad Simón Bolívar.
      </div>
    </div>
  `.trim();
}

async function resolveTargetEmails(
  input: EmitNotificationInput,
  admin: SupabaseClient,
): Promise<string[]> {
  const emails = new Set<string>();
  if (input.recipientEmail && input.recipientEmail.includes('@')) {
    emails.add(input.recipientEmail.trim().toLowerCase());
  }
  if (input.recipientRole) {
    const targetRole = normalizeAppRole(input.recipientRole);
    for (const m of PUBLICACIONES_TEAM_MASTER) {
      if (m.active && m.appRole === targetRole && m.email && m.email.includes('@')) {
        emails.add(m.email.trim().toLowerCase());
      }
    }
    try {
      const { data: profileRows } = await admin
        .from('user_profiles')
        .select('email')
        .eq('role', targetRole)
        .neq('active', false);
      if (Array.isArray(profileRows)) {
        for (const row of profileRows as Array<{ email?: string | null }>) {
          if (typeof row?.email === 'string' && row.email.includes('@')) {
            emails.add(row.email.trim().toLowerCase());
          }
        }
      }
    } catch {
      // Fallback silencioso a PUBLICACIONES_TEAM_MASTER ante error transitorio de red
    }
  }
  return Array.from(emails);
}

async function dispatchTransactionalEmail(
  toEmails: string[],
  input: EmitNotificationInput,
): Promise<{ status: 'sent' | 'queued_no_provider' | 'skipped' | 'failed'; error?: string }> {
  if (input.sendEmail === false || toEmails.length === 0) {
    return { status: 'skipped' };
  }

  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const fromAddress = (process.env.INSTITUTIONAL_EMAIL_FROM || 'SIGED Unisimón <onboarding@resend.dev>').trim();
  const webhookUrl = (process.env.EMAIL_WEBHOOK_URL || '').trim();
  const html = buildInstitutionalEmailHtml(input);

  if (resendKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: toEmails,
          subject: `[SIGED Unisimón] ${input.title}`,
          html,
        }),
      });
      if (res.ok) return { status: 'sent' };
      const errTxt = await res.text().catch(() => `HTTP ${res.status}`);
      return { status: 'failed', error: errTxt.slice(0, 300) };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return { status: 'failed', error: msg.slice(0, 300) };
    }
  }

  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: toEmails,
          subject: `[SIGED Unisimón] ${input.title}`,
          html,
          category: input.category,
          entityCode: input.entityCode || null,
        }),
      });
      if (res.ok) return { status: 'sent' };
      return { status: 'failed', error: `Webhook HTTP ${res.status}` };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return { status: 'failed', error: msg.slice(0, 300) };
    }
  }

  return { status: 'queued_no_provider' };
}

export async function emitInstitutionalNotification(input: EmitNotificationInput): Promise<void> {
  try {
    const admin = getRelationalAdminClient();
    const toEmails = await resolveTargetEmails(input, admin);
    const emailRes = await dispatchTransactionalEmail(toEmails, input);

    await admin.from('app_notifications').insert({
      recipient_email: input.recipientEmail ? input.recipientEmail.trim().toLowerCase() : null,
      recipient_role: input.recipientRole ? normalizeAppRole(input.recipientRole) : null,
      category: input.category,
      severity: input.severity || 'info',
      title: input.title,
      message: input.message,
      action_url: input.actionUrl || null,
      entity_code: input.entityCode || null,
      actor_name: input.actorName || null,
      actor_email: input.actorEmail ? input.actorEmail.trim().toLowerCase() : null,
      is_read: false,
      email_status: emailRes.status,
      email_sent_at: emailRes.status === 'sent' ? new Date().toISOString() : null,
      email_error: emailRes.error || null,
      metadata: {
        ...(input.metadata || {}),
        resolvedRecipients: toEmails,
      },
    });
  } catch (err) {
    console.warn('[notificationsEngine] Non-blocking notification error:', err);
  }
}

export async function emitBulkNotifications(items: EmitNotificationInput[]): Promise<void> {
  await Promise.all(items.map((item) => emitInstitutionalNotification(item)));
}

export async function emitRoleNotifications(
  roles: Role[],
  payload: Omit<EmitNotificationInput, 'recipientRole'>,
): Promise<void> {
  await Promise.all(
    roles.map((r) =>
      emitInstitutionalNotification({
        ...payload,
        recipientRole: r,
      }),
    ),
  );
}

/**
 * Detecta trámites abiertos que superaron el umbral amarillo/rojo de SLA y registra alertas idempotentes
 * en `public.app_notifications` (máximo 1 aviso cada 48h por expediente vencido).
 */
export async function syncSlaBreachNotifications(): Promise<{ emittedCount: number; activeOverdue: number }> {
  const admin = getRelationalAdminClient();
  const [slaPoliciesDb, articlesStore, transStore, apcStore, compStore, certs] = await Promise.all([
    fetchAllPgRows<SlaPolicyRow>(admin, 'editorial_sla_policies', '*').catch(() => []),
    loadArticlesStore().catch(() => ({ articles: [] })),
    loadTranslationsCloudStore().catch(() => ({ orders: [] as SlaTranslationOrderInput[] })),
    loadApcCloudStore().catch(() => ({ payments: [] })),
    loadCompilatioStore().catch(() => ({ records: [] })),
    fetchAllPgRows<SlaCertificateInput>(
      admin,
      'certificates',
      'id, status, issue_date, created_at, issued_by, consecutive_number, title_reference, recipient_name',
    ).catch(() => []),
  ]);

  const activeTranslationOrders = ((transStore.orders || []) as SlaTranslationOrderInput[]).filter(
    (o) => o.status !== 'Cancelado',
  );

  const sla = computeSlaAnalytics({
    slaPolicies: slaPoliciesDb,
    tracedArticles: articlesStore.articles || [],
    translationOrders: activeTranslationOrders,
    apcPayments: apcStore.payments || [],
    certificates: certs,
    compilatioRecords: compStore.records || [],
  });

  const overdueAlerts = sla.departmentSlaSummary.overdueAlerts || [];
  if (overdueAlerts.length === 0) {
    return { emittedCount: 0, activeOverdue: 0 };
  }

  const cutoffIso = new Date(Date.now() - 48 * 3600_000).toISOString();
  const { data: recentSlaNotifs } = await admin
    .from('app_notifications')
    .select('entity_code')
    .eq('category', 'sla')
    .gte('created_at', cutoffIso);

  const recentCodes = new Set(
    ((recentSlaNotifs || []) as Array<{ entity_code?: string | null }>).map((r) =>
      String(r.entity_code || ''),
    ),
  );
  let emittedCount = 0;

  for (const alert of overdueAlerts.slice(0, 12)) {
    const code = String(alert.referenceCode || '');
    if (!code || recentCodes.has(code)) continue;

    const matchedStaff = PUBLICACIONES_TEAM_MASTER.find(
      (m) =>
        alert.assignedStaffName &&
        m.canonicalName.toLowerCase() === alert.assignedStaffName.toLowerCase(),
    );

    await emitInstitutionalNotification({
      recipientEmail: matchedStaff?.email || null,
      recipientRole: matchedStaff ? undefined : 'admin',
      category: 'sla',
      severity: alert.elapsedDays > alert.maxDays + 3 ? 'critical' : 'warning',
      title: `⏱️ Alerta SLA (${alert.elapsedDays}d / máx. ${alert.maxDays}d): ${code}`,
      message: `${alert.title || 'Trámite editorial'} supera el tiempo objetivo en ${alert.serviceLabel || alert.serviceKey}. Responsable: ${alert.assignedStaffName || 'Equipo Publicaciones'}.`,
      actionUrl: alert.serviceKey === 'certificados' ? '/certificates' : '/articulos',
      entityCode: code,
      actorName: 'Monitor Automático SLA',
      sendEmail: true,
    });
    recentCodes.add(code);
    emittedCount++;
  }

  return { emittedCount, activeOverdue: overdueAlerts.length };
}
