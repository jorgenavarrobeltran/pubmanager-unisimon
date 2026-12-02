import { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { emitInstitutionalNotification } from '@/lib/notificationsEngine';
import { invalidateServerCache } from '@/lib/fastModuleCache';

const ALLOWED_CERT_UPLOAD_ROLES = new Set([
  'admin',
  'editor_libros',
  'coord_libros',
  'gestor_firmas',
]);

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function POST(request: NextRequest) {
  try {
    const serverSupabase = await createServerSupabaseClient();
    const { data: { user } } = await serverSupabase.auth.getUser();
    if (!user) {
      return Response.json({ error: 'No autenticado' }, { status: 401 });
    }

    const adminSupabase = getServiceClient();
    const { data: profile } = await adminSupabase
      .from('user_profiles')
      .select('role, email, active')
      .eq('id', user.id)
      .single();

    const effectiveRole =
      (user.user_metadata?.app_role as string) ||
      (profile?.email?.toLowerCase() === 'lizyany.coronado@unisimon.edu.co' ? 'gestor_firmas' : profile?.role) ||
      '';

    if (!profile || profile.active === false || !ALLOWED_CERT_UPLOAD_ROLES.has(effectiveRole)) {
      return Response.json({ error: 'No tienes permisos para gestionar archivos de certificados.' }, { status: 403 });
    }

    const form = await request.formData();
    const certId = String(form.get('certificate_id') || '').trim();
    const uploadKind = String(form.get('kind') || 'signed').trim(); // 'projected' | 'signed' | 'support'
    const file = form.get('file');

    if (!file || !(file instanceof File)) {
      return Response.json({ error: 'Archivo no recibido.' }, { status: 400 });
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const folder =
      uploadKind === 'projected'
        ? 'projected'
        : uploadKind === 'support'
          ? 'supports'
          : 'signed';
    const storagePath = `${folder}/${new Date().getFullYear()}/${certId || 'temp'}_${Date.now()}_${safeName}`;
    const arrayBuffer = await file.arrayBuffer();

    const { error: upErr } = await adminSupabase.storage
      .from('certificates_files')
      .upload(storagePath, Buffer.from(arrayBuffer), {
        contentType: file.type || 'application/octet-stream',
        upsert: true,
      });

    if (upErr) {
      return Response.json({ error: `Error al almacenar archivo: ${upErr.message}` }, { status: 500 });
    }

    const { data: pub } = adminSupabase.storage.from('certificates_files').getPublicUrl(storagePath);
    const publicUrl = pub.publicUrl;

    // If certificate_id is provided, update the certificate record atomically
    if (certId) {
      const { data: existing } = await adminSupabase
        .from('certificates')
        .select('generated_data, status, consecutive_number, recipient_name, requester_email, title_reference')
        .eq('id', certId)
        .single();

      const currentGd = existing?.generated_data || {};

      if (uploadKind === 'signed') {
        const updatedGd = {
          ...currentGd,
          workflow_status: 'firmado',
          signed_by_user: user.email,
          signed_at: new Date().toISOString(),
          signed_file_name: file.name,
        };
        const { error: updErr } = await adminSupabase
          .from('certificates')
          .update({
            file_url: publicUrl,
            storage_path: storagePath,
            status: 'expedido',
            issue_date: new Date().toISOString().slice(0, 10),
            generated_data: updatedGd,
          })
          .eq('id', certId);
        if (updErr) {
          return Response.json({ error: `Error actualizando estado del certificado: ${updErr.message}` }, { status: 500 });
        }
        invalidateServerCache();
        await emitInstitutionalNotification({
          recipientEmail: existing?.requester_email || null,
          recipientRole: 'editor_libros',
          category: 'certificados',
          severity: 'success',
          title: `📜 Certificado Firmado Disponible (#${existing?.consecutive_number || ''})`,
          message: `El certificado de "${existing?.title_reference || existing?.recipient_name || 'Obra Unisimón'}" fue firmado por Vicerrectoría y ya puede descargarse con código QR.`,
          actionUrl: '/solicitar-certificado',
          entityCode: `CERT-${existing?.consecutive_number || certId.slice(0, 6)}`,
          actorName: user.email || 'Vicerrectoría de Investigación',
          actorEmail: user.email || null,
        });
      } else if (uploadKind === 'projected') {
        const updatedGd = {
          ...currentGd,
          projected_docx_url: publicUrl,
          projected_docx_path: storagePath,
          projected_docx_name: file.name,
          projected_by_user: user.email,
          projected_at: new Date().toISOString(),
        };
        await adminSupabase
          .from('certificates')
          .update({ generated_data: updatedGd })
          .eq('id', certId);
      } else if (uploadKind === 'support') {
        const label = String(form.get('label') || file.name);
        const supports = Array.isArray(currentGd.support_files) ? [...currentGd.support_files] : [];
        supports.push({ label, url: publicUrl, path: storagePath });
        await adminSupabase
          .from('certificates')
          .update({ generated_data: { ...currentGd, support_files: supports } })
          .eq('id', certId);
      }
    }

    return Response.json({
      ok: true,
      url: publicUrl,
      storagePath,
    });
  } catch (err: any) {
    console.error('Upload certificate route error:', err);
    return Response.json({ error: err.message || 'Error interno al subir archivo.' }, { status: 500 });
  }
}
