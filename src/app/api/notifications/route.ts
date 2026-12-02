import { NextRequest, NextResponse } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { emitInstitutionalNotification, syncSlaBreachNotifications } from '@/lib/notificationsEngine';

export async function GET() {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const admin = caller.admin;
    const email = caller.email.toLowerCase();
    const role = caller.role;

    // Fetch notifications addressed directly to this user's email OR to their role (plus global admin oversight if admin)
    let query = admin
      .from('app_notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(60);

    if (role === 'admin') {
      query = query.or(`recipient_email.ilike.${email},recipient_role.eq.admin,category.eq.sla,category.eq.cron`);
    } else {
      query = query.or(`recipient_email.ilike.${email},recipient_role.eq.${role}`);
    }

    const { data: rows, error } = await query;
    if (error) throw error;

    const notifications = rows || [];
    const unreadCount = notifications.filter((n: any) => !n.is_read).length;

    return NextResponse.json({
      notifications,
      unreadCount,
      emailProviderConfigured: Boolean(process.env.RESEND_API_KEY || process.env.EMAIL_WEBHOOK_URL),
    });
  } catch (err: any) {
    console.error('[GET /api/notifications] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error consultando notificaciones' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const admin = caller.admin;
    const email = caller.email.toLowerCase();
    const role = caller.role;
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');
    const nowIso = new Date().toISOString();

    if (action === 'mark_read') {
      const id = String(body.id || '').trim();
      if (id === 'all') {
        if (role === 'admin') {
          await admin
            .from('app_notifications')
            .update({ is_read: true, read_at: nowIso })
            .eq('is_read', false)
            .or(`recipient_email.ilike.${email},recipient_role.eq.admin,category.eq.sla,category.eq.cron`);
        } else {
          await admin
            .from('app_notifications')
            .update({ is_read: true, read_at: nowIso })
            .eq('is_read', false)
            .or(`recipient_email.ilike.${email},recipient_role.eq.${role}`);
        }
        return NextResponse.json({ ok: true });
      }
      if (id) {
        await admin
          .from('app_notifications')
          .update({ is_read: true, read_at: nowIso })
          .eq('id', id);
        return NextResponse.json({ ok: true });
      }
    }

    if (action === 'sync_sla_alerts') {
      if (role === 'investigador' || role === 'decano_facultad') {
        return NextResponse.json({ ok: true, emittedCount: 0, activeOverdue: 0 });
      }
      const res = await syncSlaBreachNotifications();
      return NextResponse.json({ ok: true, ...res });
    }

    if (action === 'send_test') {
      if (role !== 'admin') {
        return NextResponse.json({ error: 'Solo administrador' }, { status: 403 });
      }
      await emitInstitutionalNotification({
        recipientEmail: email,
        recipientRole: 'admin',
        category: 'sistema',
        severity: 'success',
        title: '🔔 Campana en Tiempo Real y Motor Transaccional Activos',
        message: 'Las alertas automáticas de Similitud, Traducciones ENAGO, Pagos APC, Firmas de Certificados y SLA ya están conectadas en PostgreSQL.',
        actionUrl: '/aprobaciones',
        entityCode: 'SIS-2026',
        actorName: caller.profile?.full_name || caller.email,
        actorEmail: email,
        sendEmail: true,
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Acción inválida' }, { status: 400 });
  } catch (err: any) {
    console.error('[POST /api/notifications] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error actualizando notificaciones' }, { status: 500 });
  }
}
