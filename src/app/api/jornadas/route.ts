import { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import initialJornadasStore from '@/lib/jornadas-initial-data.json';

const BUCKET = 'jornadas_files';
const STORE_PATH = 'state/jornadas_store.json';
const EDIT_ROLES = new Set(['admin', 'editor_libros', 'editor_revista', 'asistente']);

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET() {
  const serverSupabase = await createServerSupabaseClient();
  const { data: { user } } = await serverSupabase.auth.getUser();
  if (!user) {
    return Response.json({ error: 'No autenticado' }, { status: 401 });
  }

  const admin = getServiceClient();
  const { data: blob, error } = await admin.storage.from(BUCKET).download(STORE_PATH);

  if (error || !blob) {
    return Response.json(initialJornadasStore);
  }

  try {
    const text = await blob.text();
    const parsed = JSON.parse(text);
    if (parsed && Array.isArray(parsed.editions) && parsed.editions.length > 0) {
      return Response.json(parsed);
    }
  } catch {
    // Fallback to initial seed
  }

  return Response.json(initialJornadasStore);
}

export async function POST(request: NextRequest) {
  const serverSupabase = await createServerSupabaseClient();
  const { data: { user } } = await serverSupabase.auth.getUser();
  if (!user) {
    return Response.json({ error: 'No autenticado' }, { status: 401 });
  }

  const admin = getServiceClient();
  const { data: profile } = await admin
    .from('user_profiles')
    .select('role, active')
    .eq('id', user.id)
    .single();

  const effectiveRole = (user.user_metadata?.app_role as string) || profile?.role || '';
  if (!profile || profile.active === false || !EDIT_ROLES.has(effectiveRole)) {
    return Response.json({ error: 'Tu perfil tiene acceso de solo lectura en este módulo.' }, { status: 403 });
  }

  const contentType = request.headers.get('content-type') || '';

  // Case A: Multipart file upload (Poster PNG/JPG or Agenda PDF for an edition)
  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData();
    const editionId = String(form.get('edition_id') || 'general');
    const kind = String(form.get('kind') || 'asset');
    const file = form.get('file');

    if (!file || !(file instanceof File)) {
      return Response.json({ error: 'Archivo inválido' }, { status: 400 });
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `assets/${editionId}/${kind}_${Date.now()}_${safeName}`;
    const buf = Buffer.from(await file.arrayBuffer());

    const { error: upErr } = await admin.storage.from(BUCKET).upload(storagePath, buf, {
      contentType: file.type || 'application/octet-stream',
      upsert: true,
    });

    if (upErr) {
      return Response.json({ error: upErr.message }, { status: 500 });
    }

    const { data: pub } = admin.storage.from(BUCKET).getPublicUrl(storagePath);
    return Response.json({ ok: true, url: pub.publicUrl });
  }

  // Case B: JSON state persistence (saving new/edited editions, sessions, imported Excel participants/surveys)
  const body = await request.json();
  if (!body || !Array.isArray(body.editions)) {
    return Response.json({ error: 'Estructura de ediciones inválida' }, { status: 400 });
  }

  const payload = JSON.stringify(
    {
      updatedAt: new Date().toISOString(),
      updatedBy: user.email,
      editions: body.editions,
    },
    null,
    2
  );

  const { error: saveErr } = await admin.storage.from(BUCKET).upload(
    STORE_PATH,
    Buffer.from(payload, 'utf8'),
    { contentType: 'application/json', upsert: true }
  );

  if (saveErr) {
    return Response.json({ error: saveErr.message }, { status: 500 });
  }

  return Response.json({ ok: true });
}
