import { NextRequest } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { emitInstitutionalNotification } from '@/lib/notificationsEngine';
import { invalidateServerCache } from '@/lib/fastModuleCache';
import { appendCertificateWorkflowEvent } from '@/lib/certificateHistory';
import { resolveCanonicalTeamMember } from '@/lib/unisimonTeamMaster';

const ALLOWED_CERT_UPLOAD_ROLES = new Set<string>([
  'admin',
  'vicerrector',
  'director',
  'editor_libros',
  'gestor_firmas',
  'coord_proyectos',
]);

export async function POST(request: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return Response.json({ error: 'No autenticado' }, { status: 401 });
    }

    if (!caller.active || !ALLOWED_CERT_UPLOAD_ROLES.has(caller.role)) {
      return Response.json({ error: 'No tienes permisos para gestionar archivos de certificados.' }, { status: 403 });
    }

    const adminSupabase = caller.admin;
    const effectiveRole = caller.role;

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
      const nowIso = new Date().toISOString();
      const profileFullName =
        typeof caller.profile?.full_name === 'string' ? caller.profile.full_name.trim() : '';
      const actorDisplay =
        profileFullName ||
        resolveCanonicalTeamMember(caller.email)?.shortName ||
        caller.email ||
        'Departamento de Publicaciones';

      if (uploadKind === 'signed') {
        const updatedGd = {
          ...currentGd,
          workflow_status: 'firmado',
          signed_by_user: caller.email,
          signed_by_name: actorDisplay,
          signed_at: nowIso,
          signed_file_name: file.name,
          workflow_history: appendCertificateWorkflowEvent(currentGd.workflow_history, {
            at: nowIso,
            stage: 'EXPEDIDO',
            actorName: actorDisplay,
            actorRole: effectiveRole,
            action: 'PDF firmado cargado y publicado',
            detail: `Archivo: ${file.name}`,
          }),
        };
        const { error: updErr } = await adminSupabase
          .from('certificates')
          .update({
            file_url: publicUrl,
            storage_path: storagePath,
            status: 'expedido',
            issue_date: nowIso.slice(0, 10),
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
          actorName: actorDisplay,
          actorEmail: caller.email || null,
        });
      } else if (uploadKind === 'projected') {
        const updatedGd = {
          ...currentGd,
          projected_docx_url: publicUrl,
          projected_docx_path: storagePath,
          projected_docx_name: file.name,
          projected_by_user: caller.email,
          projected_at: nowIso,
        };
        await adminSupabase
          .from('certificates')
          .update({ generated_data: updatedGd })
          .eq('id', certId);
        invalidateServerCache();
      } else if (uploadKind === 'support') {
        const label = String(form.get('label') || file.name);
        const supports = Array.isArray(currentGd.support_files) ? [...currentGd.support_files] : [];
        supports.push({ label, url: publicUrl, path: storagePath });
        await adminSupabase
          .from('certificates')
          .update({
            generated_data: {
              ...currentGd,
              support_files: supports,
              workflow_history: appendCertificateWorkflowEvent(currentGd.workflow_history, {
                at: nowIso,
                stage: 'ESTADO',
                actorName: actorDisplay,
                actorRole: effectiveRole,
                action: `Soporte documental adjuntado: ${label}`,
                detail: file.name !== label ? `Archivo: ${file.name}` : null,
              }),
            },
          })
          .eq('id', certId);
        invalidateServerCache();
      }
    }

    return Response.json({
      ok: true,
      url: publicUrl,
      storagePath,
    });
  } catch (err: unknown) {
    console.error('Upload certificate route error:', err);
    return Response.json(
      { error: err instanceof Error ? err.message : 'Error interno al subir archivo.' },
      { status: 500 },
    );
  }
}
