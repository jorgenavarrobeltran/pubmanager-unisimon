import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getRelationalAdminClient } from '@/lib/docentesRelationalEngine';

async function fetchTableParallel(admin: any, table: string, selectCols: string): Promise<any[]> {
  const { count, error: cErr } = await admin.from(table).select('id', { count: 'exact', head: true });
  if (cErr || !count) return [];
  const pageSize = 1000;
  const pages = Math.ceil(count / pageSize);
  const chunks = await Promise.all(
    Array.from({ length: pages }, (_, i) =>
      admin
        .from(table)
        .select(selectCols)
        .range(i * pageSize, (i + 1) * pageSize - 1)
        .then((r: any) => r.data || [])
    )
  );
  return chunks.flat();
}

export async function GET(req: NextRequest) {
  try {
    const serverSupabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const admin = getRelationalAdminClient();
    const url = new URL(req.url);
    const includeStats = url.searchParams.get('includeStats') === '1';

    if (includeStats) {
      const [chapters, authorLinks] = await Promise.all([
        fetchTableParallel(admin, 'book_chapters', 'id, book_id'),
        fetchTableParallel(admin, 'book_authors', 'book_id, person_id, role'),
      ]);
      return NextResponse.json({ chapters, authorLinks });
    }

    const { data: books, error } = await admin
      .from('v_books_catalog')
      .select('*')
      .order('created_at', { ascending: false, nullsFirst: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      books: books || [],
    });
  } catch (err: any) {
    console.error('[GET /api/books-catalog] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Error cargando catálogo optimizado de libros' },
      { status: 500 }
    );
  }
}
