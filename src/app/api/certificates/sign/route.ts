import { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { emitInstitutionalNotification } from '@/lib/notificationsEngine';
import { invalidateServerCache } from '@/lib/fastModuleCache';
import { appendCertificateWorkflowEvent } from '@/lib/certificateHistory';

const ALLOWED_SIGN_ROLES = new Set(['admin', 'vicerrector', 'gestor_firmas', 'director']);
const PRIVATE_SIG_BUCKET = 'private_signatures';
const SIG_PATH = 'vicerrector/firma_luis_ortiz.png';

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function authorizeSignatureCaller() {
  const serverSupabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await serverSupabase.auth.getUser();
  if (!user) {
    return { error: Response.json({ error: 'No autenticado' }, { status: 401 }), user: null, adminSupabase: null };
  }

  const adminSupabase = getServiceClient();
  const { data: profile } = await adminSupabase
    .from('user_profiles')
    .select('role, email, full_name, active')
    .eq('id', user.id)
    .maybeSingle();

  const cleanMail = (profile?.email || user.email || '').toLowerCase().trim();
  const effectiveRole =
    cleanMail === 'jorge.navarro@unisimon.edu.co'
      ? 'admin'
      : cleanMail === 'lizyany.coronado@unisimon.edu.co'
        ? 'gestor_firmas'
        : (user.user_metadata?.app_role as string) || profile?.role || '';

  if ((profile && profile.active === false) || !ALLOWED_SIGN_ROLES.has(effectiveRole)) {
    return {
      error: Response.json({ error: 'No tienes permisos para acceder a la firma digital de Vicerrectoría.' }, { status: 403 }),
      user: null,
      adminSupabase: null,
    };
  }

  return { error: null, user, profile, effectiveRole, adminSupabase };
}

export async function GET() {
  const { error, adminSupabase } = await authorizeSignatureCaller();
  if (error || !adminSupabase) return error!;

  const { data: blob, error: dlErr } = await adminSupabase.storage
    .from(PRIVATE_SIG_BUCKET)
    .download(SIG_PATH);

  if (dlErr || !blob) {
    return Response.json(
      { ok: false, error: 'Imagen de firma del Vicerrector aún no configurada en el almacén privado.' },
      { status: 404 }
    );
  }

  const buf = Buffer.from(await blob.arrayBuffer());
  const signatureDataUrl = `data:image/png;base64,${buf.toString('base64')}`;

  return Response.json({
    ok: true,
    signatureDataUrl,
    signerName: 'LUIS EDUARDO ORTIZ OSPINO',
    signerId: 'C.C. 72.002.980',
    signerRole: 'Vicerrector de Investigación, Extensión e Innovación',
  });
}

export async function POST(request: NextRequest) {
  const { error, user, profile, effectiveRole, adminSupabase } = await authorizeSignatureCaller();
  if (error || !user || !adminSupabase) return error!;

  const form = await request.formData();
  const kind = String(form.get('kind') || 'publish_signed').trim();

  // Optional admin/Vicerrectoría action: update the stored transparent PNG signature
  if (kind === 'update_signature_image') {
    const sigFile = form.get('file');
    if (!sigFile || !(sigFile instanceof File)) {
      return Response.json({ error: 'Archivo de firma inválido.' }, { status: 400 });
    }
    const buf = Buffer.from(await sigFile.arrayBuffer());
    const { error: upErr } = await adminSupabase.storage
      .from(PRIVATE_SIG_BUCKET)
      .upload(SIG_PATH, buf, { contentType: sigFile.type || 'image/png', upsert: true });
    if (upErr) {
      return Response.json({ error: upErr.message }, { status: 500 });
    }
    return Response.json({
      ok: true,
      signatureDataUrl: `data:${sigFile.type || 'image/png'};base64,${buf.toString('base64')}`,
    });
  }

  // Main action: Publish digitally signed official PDF (and signed DOCX backup)
  const certId = String(form.get('certificate_id') || '').trim();
  const verificationCode = String(form.get('verification_code') || '').trim();
  const verificationUrl = String(form.get('verification_url') || '').trim();
  const pdfFile = form.get('pdf_file');
  const docxFile = form.get('docx_file');

  if (!certId || !pdfFile || !(pdfFile instanceof File)) {
    return Response.json({ error: 'Falta el identificador o el PDF firmado generado.' }, { status: 400 });
  }

  const year = new Date().getFullYear();
  const ts = Date.now();
  const safeCode = (verificationCode || certId).replace(/[^a-zA-Z0-9_-]/g, '_');
  const pdfPath = `signed/${year}/${certId}_${ts}_${safeCode}_Firmado.pdf`;

  const pdfBuf = Buffer.from(await pdfFile.arrayBuffer());
  const { error: pdfErr } = await adminSupabase.storage
    .from('certificates_files')
    .upload(pdfPath, pdfBuf, { contentType: 'application/pdf', upsert: true });

  if (pdfErr) {
    return Response.json({ error: `Error guardando PDF firmado: ${pdfErr.message}` }, { status: 500 });
  }

  const { data: pdfPub } = adminSupabase.storage.from('certificates_files').getPublicUrl(pdfPath);
  const signedPdfUrl = pdfPub.publicUrl;

  let signedDocxUrl: string | null = null;
  if (docxFile && docxFile instanceof File) {
    const docxPath = `signed/${year}/${certId}_${ts}_${safeCode}_Firmado.docx`;
    const docxBuf = Buffer.from(await docxFile.arrayBuffer());
    const { error: dErr } = await adminSupabase.storage.from('certificates_files').upload(docxPath, docxBuf, {
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      upsert: true,
    });
    if (!dErr) {
      signedDocxUrl = adminSupabase.storage.from('certificates_files').getPublicUrl(docxPath).data.publicUrl;
    }
  }

  const { data: existing } = await adminSupabase
    .from('certificates')
    .select(
      'generated_data, consecutive_number, recipient_name, requester_email, title_reference',
    )
    .eq('id', certId)
    .maybeSingle();

  const currentGd = existing?.generated_data || {};
  const nowIso = new Date().toISOString();
  const signerActor = profile?.full_name || user.email || 'Vicerrectoría de Investigación';
  const finalVerificationCode =
    verificationCode ||
    (typeof currentGd.verification_code === 'string' ? currentGd.verification_code : '');

  const updatedGd = {
    ...currentGd,
    ...(verificationCode ? { verification_code: verificationCode } : {}),
    ...(verificationUrl ? { verification_url: verificationUrl } : {}),
    workflow_status: 'firmado',
    digital_signature_applied: true,
    validated_and_confirmed: true,
    signed_by_user: user.email,
    signed_by_name: profile?.full_name || user.email,
    signer_authority: 'Dr. Luis Eduardo Ortiz Ospino — Vicerrector de Investigación, Extensión e Innovación',
    signed_at: nowIso,
    signed_file_name: `${safeCode}_Firmado.pdf`,
    ...(signedDocxUrl ? { signed_docx_url: signedDocxUrl } : {}),
    workflow_history: appendCertificateWorkflowEvent(currentGd.workflow_history, {
      at: nowIso,
      stage: 'EXPEDIDO',
      actorName: signerActor,
      actorRole: effectiveRole || undefined,
      action: 'Firmado digitalmente con código QR',
      detail: finalVerificationCode
        ? `Autoridad: Dr. Luis Eduardo Ortiz Ospino · Código QR: ${finalVerificationCode}`
        : 'Autoridad: Dr. Luis Eduardo Ortiz Ospino',
    }),
  };

  const { error: updErr } = await adminSupabase
    .from('certificates')
    .update({
      file_url: signedPdfUrl,
      storage_path: pdfPath,
      status: 'expedido',
      issue_date: nowIso.slice(0, 10),
      generated_data: updatedGd,
    })
    .eq('id', certId);

  if (updErr) {
    return Response.json({ error: `Error actualizando estado: ${updErr.message}` }, { status: 500 });
  }

  invalidateServerCache();
  await emitInstitutionalNotification({
    recipientEmail: existing?.requester_email || null,
    recipientRole: 'editor_libros',
    category: 'certificados',
    severity: 'success',
    title: `Certificado Firmado Disponible (#${existing?.consecutive_number || ''})`,
    message: `El certificado de "${existing?.title_reference || existing?.recipient_name || 'Obra Unisimón'}" fue firmado por Vicerrectoría y ya puede descargarse con código QR.`,
    actionUrl: '/solicitar-certificado',
    entityCode: `CERT-${existing?.consecutive_number || certId.slice(0, 6)}`,
    actorName: profile?.full_name || user.email || 'Vicerrectoría de Investigación',
    actorEmail: user.email || null,
  });

  return Response.json({
    ok: true,
    fileUrl: signedPdfUrl,
    signedDocxUrl,
    status: 'expedido',
  });
}
