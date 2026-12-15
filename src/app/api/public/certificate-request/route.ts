import { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  getMincienciasProduct,
  resolveProductBundleTemplates,
  type MincienciasProductCode,
  type OriginType,
} from '@/lib/certificateTemplateMap';
import { appendCertificateWorkflowEvent } from '@/lib/certificateHistory';
import { invalidateServerCache } from '@/lib/fastModuleCache';

interface PublicTrackingCertificateRow {
  id: string;
  consecutive_number: number | null;
  certificate_type: string | null;
  recipient_name: string | null;
  recipient_cedula: string | null;
  title_reference: string | null;
  status: string;
  issue_date: string | null;
  file_url: string | null;
  created_at: string;
  editorial_type: string | null;
  generated_data: Record<string, unknown> | null;
}

interface CatalogBookLookupRow {
  title: string | null;
  isbn_print: string | null;
  isbn_digital: string | null;
  repository_url: string | null;
}

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function generateTrackingCode(): string {
  const year = new Date().getFullYear();
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `RAD-${year}-${suffix}`;
}

export async function GET(request: NextRequest) {
  const supabase = getAdminSupabase();
  const { searchParams } = new URL(request.url);

  // 1. Optional catalog autocomplete for Interno (Ediciones Unisimón)
  if (searchParams.get('catalog') === '1') {
    const [{ data: books }, { data: journals }] = await Promise.all([
      supabase
        .from('books')
        .select('id, title, isbn_print, isbn_digital, year_published, book_type, repository_url')
        .eq('status', 'publicado')
        .order('year_published', { ascending: false })
        .limit(600),
      supabase
        .from('journals')
        .select('id, name, issn_print, issn_online, type')
        .order('name'),
    ]);
    return Response.json({
      books: books || [],
      journals: journals || [],
    });
  }

  // 2. Request status tracking by RAD code, Consecutive, or Document ID
  const query = (searchParams.get('tracking') || '').trim();
  if (!query || query.length < 4) {
    return Response.json({ error: 'Ingresa tu código de radicado (ej. RAD-2026-...) o número de cédula.' }, { status: 400 });
  }

  const { data: allCerts, error } = await supabase
    .from('certificates')
    .select('id, consecutive_number, certificate_type, recipient_name, recipient_cedula, title_reference, status, issue_date, file_url, created_at, editorial_type, generated_data')
    .order('created_at', { ascending: false })
    .limit(500);

  if (error) {
    return Response.json({ error: 'No fue posible consultar el estado en este momento.' }, { status: 500 });
  }

  const qUpper = query.toUpperCase();
  const typedCerts = (allCerts as PublicTrackingCertificateRow[] | null) || [];
  const matched = typedCerts.filter((c) => {
    const gd = c.generated_data || {};
    const tracking = String(gd.tracking_code || '').toUpperCase();
    const verCode = String(gd.verification_code || '').toUpperCase();
    const consec = String(c.consecutive_number || '').toUpperCase();
    const cedula = String(c.recipient_cedula || gd.numero_documento || '').replace(/\D/g, '');
    const qDigits = query.replace(/\D/g, '');

    return (
      (tracking && tracking === qUpper) ||
      (verCode && verCode === qUpper) ||
      (consec && consec === qUpper) ||
      (qDigits.length >= 6 && cedula === qDigits)
    );
  });

  const results = matched.slice(0, 20).map((c) => {
    const gd = c.generated_data || {};
    const prodCode =
      typeof gd.product_code === 'string' ? (gd.product_code as MincienciasProductCode) : null;
    const prod = prodCode ? getMincienciasProduct(prodCode) : null;
    const effectiveStatus =
      c.status === 'solicitado' && gd.workflow_status === 'observado' ? 'observado' : c.status;
    const isReadyToDownload =
      ['expedido', 'atendido', 'firmado', 'entregado', 'enviado'].includes(c.status) &&
      Boolean(c.file_url);
    return {
      id: c.id,
      trackingCode:
        (typeof gd.tracking_code === 'string' && gd.tracking_code) ||
        c.consecutive_number ||
        'En asignación',
      consecutiveNumber: c.consecutive_number,
      verificationCode:
        typeof gd.verification_code === 'string' ? gd.verification_code : null,
      recipientName: c.recipient_name,
      titleReference: c.title_reference || 'Publicación en revisión',
      productLabel:
        prod?.title ||
        (typeof gd.bundle_role_label === 'string' ? gd.bundle_role_label : null) ||
        c.certificate_type,
      originType:
        gd.origin_type === 'interno' || gd.origin_type === 'externo'
          ? gd.origin_type
          : c.editorial_type === 'sello_propio'
            ? 'interno'
            : 'externo',
      status: effectiveStatus,
      createdAt: c.created_at,
      issueDate: c.issue_date,
      observationNotes:
        effectiveStatus === 'observado' && typeof gd.review_notes === 'string'
          ? gd.review_notes
          : null,
      signedFileUrl: isReadyToDownload ? c.file_url : null,
    };
  });

  return Response.json({ results });
}

export async function POST(request: NextRequest) {
  try {
    const supabase = getAdminSupabase();
    const form = await request.formData();

    const originType = ((form.get('origin_type') as string) || 'interno') as OriginType;
    const productCode = ((form.get('product_code') as string) || 'LIB') as MincienciasProductCode;
    const nombres = String(form.get('nombres') || '').trim();
    const apellidos = String(form.get('apellidos') || '').trim();
    const tipoDocumento = String(form.get('tipo_documento') || 'C.C.').trim();
    const numeroDocumento = String(form.get('numero_documento') || '').trim();
    const correo = String(form.get('correo') || '').trim();
    const sede = String(form.get('sede') || 'Barranquilla').trim();
    const facultad = String(form.get('facultad') || '').trim();
    const grupo = String(form.get('grupo') || '').trim();
    const declaracion = form.get('declaracion_juramentada') === 'true';

    if (!nombres || !apellidos || !numeroDocumento || !correo) {
      return Response.json({ error: 'Por favor completa tus nombres, apellidos, documento de identidad y correo institucional.' }, { status: 400 });
    }
    if (!declaracion) {
      return Response.json({ error: 'Debes confirmar la declaración juramentada de veracidad de la información.' }, { status: 400 });
    }

    // Collect all dynamic text fields
    const payloadFields: Record<string, string> = {};
    form.forEach((value, key) => {
      if (typeof value === 'string' && !key.startsWith('file_label_')) {
        payloadFields[key] = value.trim();
      }
    });

    // Auto-enrich internal book requests with Bonga repository_url if available in books catalog
    if (!payloadFields.url_bonga && !payloadFields.enlace_repositorio) {
      const { data: catalogBooks } = await supabase
        .from('books')
        .select('title, isbn_print, isbn_digital, repository_url')
        .not('repository_url', 'is', null);
      const normIsbn = (s: unknown) =>
        String(s || '').replace(/[^0-9Xx]/g, '').toUpperCase();
      const normTxt = (s: unknown) =>
        String(s || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .trim();
      const reqIsbns = [
        payloadFields.isbn_digital,
        payloadFields.isbn_impreso,
        payloadFields.isbn_deposito,
        payloadFields.codigo_issn_isbn,
      ]
        .map(normIsbn)
        .filter((x) => x.length >= 10);
      const reqTitle = normTxt(
        payloadFields.libro_titulo ||
          payloadFields.titulo_obra ||
          payloadFields.titulo_publicacion,
      );
      const typedCatalogBooks = (catalogBooks as CatalogBookLookupRow[] | null) || [];
      const matchedBook = typedCatalogBooks.find((b) => {
        if (!b.repository_url) return false;
        const i1 = normIsbn(b.isbn_digital);
        const i2 = normIsbn(b.isbn_print);
        if (reqIsbns.some((ri) => ri === i1 || ri === i2)) return true;
        return reqTitle.length > 8 && normTxt(b.title) === reqTitle;
      });
      if (matchedBook?.repository_url) {
        const cleanUrl = String(matchedBook.repository_url)
          .trim()
          .replace(/^http:\/\/hdl\.handle\.net\//i, 'https://hdl.handle.net/')
          .replace(/^http:\/\/bonga\.unisimon\.edu\.co\//i, 'https://bonga.unisimon.edu.co/');
        payloadFields.url_bonga = cleanUrl;
        payloadFields.enlace_repositorio = cleanUrl;
      }
    }

    // Upload any attached PDF/DOCX files into certificates_files bucket
    const uploadedSupports: { label: string; url: string; path: string }[] = [];
    const entries = Array.from(form.entries());

    for (const [key, value] of entries) {
      if (key.startsWith('support_file_') && value instanceof File && value.size > 0) {
        if (value.size > 25 * 1024 * 1024) {
          return Response.json({ error: `El archivo "${value.name}" supera el tamaño máximo permitido (25 MB).` }, { status: 400 });
        }
        const idx = key.replace('support_file_', '');
        const customLabel = String(form.get(`file_label_${idx}`) || value.name);
        const safeName = value.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const storagePath = `requests/${new Date().getFullYear()}/${Date.now()}_${idx}_${safeName}`;
        const arrayBuf = await value.arrayBuffer();

        const { error: upErr } = await supabase.storage
          .from('certificates_files')
          .upload(storagePath, Buffer.from(arrayBuf), {
            contentType: value.type || 'application/pdf',
            upsert: true,
          });

        if (upErr) {
          console.error('Upload error:', upErr);
          return Response.json({ error: `No se pudo subir el archivo adjunto "${value.name}": ${upErr.message}` }, { status: 500 });
        }

        const { data: pubUrl } = supabase.storage.from('certificates_files').getPublicUrl(storagePath);
        uploadedSupports.push({
          label: customLabel,
          url: pubUrl.publicUrl,
          path: storagePath,
        });
      }
    }

    // Enforce external publisher certificate requirement when originType === 'externo'
    const hasExternalSupportUrl = Boolean(payloadFields.url_certificado_editorial_externa);
    if (originType === 'externo' && uploadedSupports.length === 0 && !hasExternalSupportUrl) {
      return Response.json({
        error: 'Para publicaciones con Editorial Externa es obligatorio adjuntar en PDF (o indicar el enlace oficial de) el Certificado expedido por la Editorial Editora.',
      }, { status: 400 });
    }

    if (hasExternalSupportUrl) {
      uploadedSupports.unshift({
        label: 'Enlace Certificado Editorial Externa',
        url: payloadFields.url_certificado_editorial_externa,
        path: '',
      });
    }

    const fullName = `${nombres} ${apellidos}`.trim();
    const trackingCode = generateTrackingCode();
    const prodDef = getMincienciasProduct(productCode);
    const subtype =
      productCode === 'CAP_LIB' || (productCode === 'LIB_DIV' && payloadFields.subtipo_divulgacion === 'capitulo')
        ? 'capitulo'
        : 'libro';
    const creditSource = payloadFields.proyecto_nombre
      ? 'proyecto'
      : originType === 'externo'
        ? 'editorial_extranjera'
        : 'usb';

    const bundle = resolveProductBundleTemplates({
      originType,
      productCode,
      subtype,
      creditSource,
    });
    const primaryTemplateId = bundle[0]?.templateId || 'aval-libro';

    const titleRef =
      payloadFields.capitulo_titulo ||
      payloadFields.libro_titulo ||
      payloadFields.titulo_publicacion ||
      payloadFields.titulo_obra ||
      payloadFields.titulo_boletin ||
      'Solicitud de certificación bibliográfica';

    const today = new Date();
    const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

    const generatedData = {
      ...payloadFields,
      tracking_code: trackingCode,
      origin_type: originType,
      product_code: productCode,
      subtype,
      credit_source: creditSource,
      nombre_investigador: fullName,
      nombre_autor: fullName,
      autores: payloadFields.autores || fullName,
      tipo_documento: tipoDocumento,
      numero_documento: numeroDocumento,
      cedula: numeroDocumento,
      correo,
      sede,
      facultad,
      unidad_academica: facultad,
      grupo,
      editorial:
        originType === 'interno'
          ? 'Ediciones Universidad Simón Bolívar'
          : (payloadFields.editorial || 'Editorial Externa'),
      ciudad: payloadFields.ciudad || (originType === 'interno' ? 'Barranquilla, Colombia' : ''),
      dia_expedicion: String(today.getDate()),
      mes_expedicion: MONTHS[today.getMonth()],
      anio_expedicion: String(today.getFullYear()),
      support_files: uploadedSupports,
      expected_certificates_count: prodDef?.certificatesCount || 1,
      request_channel_detail: 'portal_web',
      workflow_status: 'solicitado',
      workflow_history: appendCertificateWorkflowEvent([], {
        at: today.toISOString(),
        stage: 'SOLICITADO',
        actorName: fullName,
        actorRole: 'investigador',
        action: 'Solicitud radicada en Portal de Certificados',
        detail: `${prodDef?.shortTitle || productCode} · Radicado ${trackingCode}`,
      }),
    };

    const docCategoryMap: Record<MincienciasProductCode, string> = {
      LIB: 'aval',
      CAP_LIB: 'aval',
      ERL: 'erl',
      NO_ESP: 'no_especializada',
      LIB_DIV: 'aval',
      LIB_FOR: 'formacion',
      MAN_GUI: 'manual_guia',
      BOL: 'boletin',
    };

    // PostgreSQL constraint `certificates_request_channel_check` only accepts 'correo' | 'formulario' | null
    const { data: inserted, error: insErr } = await supabase
      .from('certificates')
      .insert({
        certificate_type: primaryTemplateId,
        recipient_name: fullName,
        recipient_cedula: numeroDocumento,
        recipient_document_type: tipoDocumento,
        title_reference: titleRef,
        description: `${prodDef?.shortTitle || productCode} · ${originType === 'externo' ? 'Editorial Externa (' + generatedData.editorial + ')' : 'Sello Editorial Unisimón'}`,
        document_category: docCategoryMap[productCode] || 'aval',
        publication_type: subtype,
        editorial_type: originType === 'externo' ? 'editorial_extranjera' : 'sello_propio',
        generated_data: generatedData,
        requester_name: fullName,
        requester_email: correo,
        request_channel: 'formulario',
        status: 'solicitado',
      })
      .select('id, consecutive_number')
      .single();

    if (insErr) {
      console.error('Insert certificate request error:', insErr);
      return Response.json({ error: `Error al registrar la solicitud: ${insErr.message}` }, { status: 500 });
    }

    invalidateServerCache();

    const { emitInstitutionalNotification } = await import('@/lib/notificationsEngine');
    await emitInstitutionalNotification({
      recipientEmail: 'yessica.munoz@unisimon.edu.co',
      recipientRole: 'admin',
      category: 'certificados',
      severity: 'info',
      title: `📥 Nueva Solicitud de Certificado (${trackingCode}) — ${fullName}`,
      message: `${fullName} radicó solicitud para "${titleRef}" (${prodDef?.shortTitle || productCode}). Pendiente proyección editorial.`,
      actionUrl: '/certificates',
      entityCode: trackingCode,
      actorName: fullName,
      actorEmail: correo,
    });

    return Response.json({
      ok: true,
      trackingCode,
      consecutiveNumber: inserted?.consecutive_number,
      productTitle: prodDef?.title,
      certificatesCount: prodDef?.certificatesCount || 1,
    });
  } catch (err: unknown) {
    console.error('Unexpected error in public certificate request:', err);
    return Response.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Error inesperado al procesar la solicitud.',
      },
      { status: 500 },
    );
  }
}
