import { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getMincienciasProduct, getTemplateById } from '@/lib/certificateTemplateMap';

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawCode = (searchParams.get('code') || '').trim();

  if (!rawCode) {
    return Response.json({ valid: false, error: 'Código de verificación requerido.' }, { status: 400 });
  }

  const supabase = getAdminSupabase();
  const { data: certs, error } = await supabase
    .from('certificates')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(1000);

  if (error) {
    return Response.json({ valid: false, error: 'Error consultando el registro institucional.' }, { status: 500 });
  }

  const targetUpper = rawCode.toUpperCase();
  const found = (certs || []).find((c: any) => {
    const verCode = String(c.generated_data?.verification_code || '').toUpperCase();
    const consec = String(c.consecutive_number || '').toUpperCase();
    return (verCode && verCode === targetUpper) || (consec && consec === targetUpper);
  });

  if (!found) {
    return Response.json({
      valid: false,
      error: 'No se encontró ningún certificado registrado con este código en el Departamento de Publicaciones de la Universidad Simón Bolívar.',
    }, { status: 404 });
  }

  const gd = found.generated_data || {};
  const tpl = getTemplateById(found.certificate_type);
  const prod = gd.product_code ? getMincienciasProduct(gd.product_code) : null;
  const signerType = tpl?.signer || prod?.signer || 'vicerrector';
  const isObserved = found.generated_data?.workflow_status === 'observado';
  const isOfficiallySigned =
    ['expedido', 'atendido', 'firmado', 'entregado', 'generado'].includes(found.status) &&
    !isObserved;

  const hasSignedPdf =
    Boolean(found.file_url) &&
    ['expedido', 'atendido', 'firmado', 'entregado'].includes(found.status);

  return Response.json({
    valid: true,
    certificate: {
      consecutiveNumber: found.consecutive_number || 'Asignado',
      verificationCode: gd.verification_code || found.consecutive_number,
      status: found.status,
      isOfficiallySigned,
      hasSignedPdf,
      signedFileUrl: hasSignedPdf ? found.file_url : null,
      certificateLabel: gd.bundle_role_label || tpl?.label || found.certificate_type,
      productTitle: prod?.title || tpl?.label || 'Certificación Bibliográfica Institucional',
      productBlock: prod?.block || 'Producción Académica y Científica',
      originType: gd.origin_type || (found.editorial_type === 'sello_propio' ? 'interno' : 'externo'),
      editorial:
        gd.editorial ||
        (found.editorial_type === 'sello_propio'
          ? 'Ediciones Universidad Simón Bolívar'
          : 'Editorial Externa Verificada'),
      titleReference:
        found.title_reference ||
        gd.capitulo_titulo ||
        gd.libro_titulo ||
        gd.titulo_publicacion ||
        gd.titulo_obra ||
        gd.titulo_boletin ||
        'Publicación Académica',
      bookContainerTitle: gd.capitulo_titulo && gd.libro_titulo ? gd.libro_titulo : null,
      authors: gd.autores || found.recipient_name,
      recipientName: found.recipient_name,
      isbnOrIssn:
        gd.isbn_completo ||
        gd.isbn_digital ||
        gd.isbn_impreso ||
        gd.codigo_issn_isbn ||
        gd.isbn_deposito ||
        gd.identificador_serie ||
        null,
      publicationYear: gd.anio_publicacion || gd.fecha_publicacion || null,
      issueDate: found.issue_date || found.created_at,
      signerName:
        signerType === 'jefe'
          ? 'Jorge Armando Navarro Beltrán'
          : 'Dr. Luis Eduardo Ortiz Ospino',
      signerRole:
        signerType === 'jefe'
          ? 'Jefe del Departamento de Publicaciones — Universidad Simón Bolívar'
          : 'Vicerrector de Investigación, Extensión e Innovación — Universidad Simón Bolívar',
    },
  });
}
