import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { buildExecutiveIntelligencePayload } from '@/lib/executiveIntelligenceEngine';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const ALLOWED_ROLES = new Set([
  'admin',
  'director',
  'coord_proyectos',
  'decano_facultad',
  'editor_jefe',
  'editor_revista',
  'editor_libros',
  'asistente',
]);

export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const admin = getAdminClient();
    const { data: profile } = await admin
      .from('user_profiles')
      .select('role, app_role, canonical_faculty, journal_id')
      .eq('id', user.id)
      .maybeSingle();

    const callerRole =
      profile?.app_role ||
      user.app_metadata?.app_role ||
      user.user_metadata?.app_role ||
      profile?.role ||
      'investigador';

    if (!ALLOWED_ROLES.has(callerRole)) {
      return NextResponse.json(
        { error: 'Acceso restringido a roles directivos, editoriales y decanaturas.' },
        { status: 403 }
      );
    }

    const callerFaculty =
      profile?.canonical_faculty ||
      user.user_metadata?.canonical_faculty ||
      null;

    const payload = await buildExecutiveIntelligencePayload(admin, {
      callerRole,
      callerFaculty: callerFaculty ? normalizeUnisimonFaculty(callerFaculty, '', { fallback: callerFaculty }) : null,
      callerJournalId: profile?.journal_id || null,
    });

    return NextResponse.json(payload);
  } catch (err: any) {
    console.error('[GET /api/executive-intelligence] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Error calculando inteligencia ejecutiva y predictiva' },
      { status: 500 }
    );
  }
}
