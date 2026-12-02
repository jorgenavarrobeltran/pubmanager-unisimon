import { NextRequest, NextResponse } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { emitInstitutionalNotification } from '@/lib/notificationsEngine';

export async function GET() {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const admin = caller.admin;
    const isExternalOrFaculty = caller.role === 'investigador' || caller.role === 'decano_facultad';

    const [faqsRes, slaRes, feedbackRes] = await Promise.all([
      admin
        .from('help_center_faqs')
        .select('*')
        .eq('active', true)
        .order('sort_order', { ascending: true }),
      admin
        .from('editorial_sla_policies')
        .select('service_key, service_label, max_days, day_counting_mode, target_compliance_pct')
        .order('service_key', { ascending: true }),
      caller.role === 'admin'
        ? admin.from('platform_feedback').select('*').order('created_at', { ascending: false }).limit(100)
        : admin
            .from('platform_feedback')
            .select('*')
            .ilike('author_email', caller.email)
            .order('created_at', { ascending: false })
            .limit(30),
    ]);

    const faqs = (faqsRes.data || []).filter((f: any) =>
      isExternalOrFaculty ? f.audience === 'all' : true
    );

    return NextResponse.json({
      callerRole: caller.role,
      faqs,
      slaPolicies: isExternalOrFaculty ? [] : slaRes.data || [],
      feedbackList: feedbackRes.data || [],
    });
  } catch (err: any) {
    console.error('[GET /api/help-center] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error cargando Centro de Ayuda' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const admin = caller.admin;
    const body = await req.json().catch(() => ({}));
    const callerName =
      caller.profile?.full_name ||
      (caller.user.user_metadata?.full_name as string) ||
      caller.email;

    if (body.action === 'submit_feedback') {
      const moduleName = String(body.moduleName || 'General').trim();
      const feedbackType = String(body.feedbackType || 'sugerencia').trim();
      const message = String(body.message || '').trim();

      if (message.length < 5) {
        return NextResponse.json({ error: 'Por favor escribe un detalle de al menos 5 caracteres.' }, { status: 400 });
      }

      const { data: inserted, error } = await admin
        .from('platform_feedback')
        .insert({
          author_email: caller.email,
          author_name: callerName,
          author_role: caller.role,
          module_name: moduleName,
          feedback_type: feedbackType,
          message,
          status: 'pendiente',
        })
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      await emitInstitutionalNotification({
        recipientRole: 'admin',
        recipientEmail: 'jorge.navarro@unisimon.edu.co',
        category: 'sistema',
        severity: 'info',
        title: `💬 Nueva retroalimentación en ${moduleName} (${callerName})`,
        message: `[${feedbackType.toUpperCase()}] ${message}`,
        actionUrl: '/ayuda?tab=feedback',
        entityCode: `FB-${String(inserted.id).slice(0, 6).toUpperCase()}`,
        actorName: callerName,
        actorEmail: caller.email,
      });

      return NextResponse.json({ ok: true, item: inserted });
    }

    if (body.action === 'update_feedback_status') {
      if (caller.role !== 'admin') {
        return NextResponse.json({ error: 'Solo Jefatura puede responder retroalimentaciones.' }, { status: 403 });
      }
      const id = String(body.id || '').trim();
      const status = String(body.status || 'en_revision').trim();
      const adminResponse = String(body.adminResponse || '').trim() || null;

      const { data: updated, error } = await admin
        .from('platform_feedback')
        .update({
          status,
          admin_response: adminResponse,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      if (updated?.author_email) {
        await emitInstitutionalNotification({
          recipientEmail: updated.author_email,
          category: 'sistema',
          severity: status === 'aplicado' ? 'success' : 'info',
          title: `✅ Respuesta a tu sugerencia sobre ${updated.module_name}`,
          message: adminResponse || `Estado actualizado a: ${status.toUpperCase()}.`,
          actionUrl: '/ayuda?tab=feedback',
          actorName: callerName,
          actorEmail: caller.email,
        });
      }

      return NextResponse.json({ ok: true, item: updated });
    }

    if (body.action === 'upsert_faq') {
      if (caller.role !== 'admin') {
        return NextResponse.json({ error: 'Solo Jefatura puede administrar preguntas frecuentes.' }, { status: 403 });
      }
      const category = String(body.category || 'General').trim();
      const audience = body.audience === 'staff' ? 'staff' : 'all';
      const question = String(body.question || '').trim();
      const answer = String(body.answer || '').trim();

      if (!question || !answer) {
        return NextResponse.json({ error: 'Pregunta y respuesta son obligatorias.' }, { status: 400 });
      }

      const { error } = await admin.from('help_center_faqs').insert({
        category,
        audience,
        question,
        answer,
        sort_order: Number(body.sortOrder || 120),
        active: true,
        updated_by: caller.email,
      });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Acción no soportada.' }, { status: 400 });
  } catch (err: any) {
    console.error('[POST /api/help-center] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error procesando solicitud en Centro de Ayuda' }, { status: 500 });
  }
}
