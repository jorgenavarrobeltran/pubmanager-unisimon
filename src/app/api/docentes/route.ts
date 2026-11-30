import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { loadDocentes360FromPg, loadDocentesCompactFromPg } from '@/lib/docentesRelationalEngine';

export async function GET(req: NextRequest) {
  try {
    const serverSupabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const url = new URL(req.url);
    if (url.searchParams.get('compact') === '1') {
      const compact = await loadDocentesCompactFromPg();
      return NextResponse.json({
        updatedAt: new Date().toISOString(),
        source: 'postgresql_compact',
        totalDocentes: compact.length,
        docentes: compact,
      });
    }

    const full = await loadDocentes360FromPg();
    return NextResponse.json(full);
  } catch (err: any) {
    console.error('[GET /api/docentes] Error PostgreSQL:', err);
    return NextResponse.json(
      { error: err?.message || 'Error cargando directorio relacional de docentes' },
      { status: 500 }
    );
  }
}
