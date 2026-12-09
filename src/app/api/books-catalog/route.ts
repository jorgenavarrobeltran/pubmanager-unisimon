import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getRelationalAdminClient } from '@/lib/docentesRelationalEngine';
import { roleHasModuleAccess } from '@/lib/roleAccessMatrix';
import { resolveServerCaller } from '@/lib/serverCallerAuth';

const PRIVATE_NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store, no-cache, must-revalidate',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
};

async function fetchTableParallel(
  admin: SupabaseClient,
  table: string,
  selectCols: string
): Promise<Array<Record<string, unknown>>> {
  const { count, error: cErr } = await admin
    .from(table)
    .select('id', { count: 'exact', head: true });
  if (cErr || !count) return [];
  const pageSize = 1000;
  const pages = Math.ceil(count / pageSize);
  const chunks = await Promise.all(
    Array.from({ length: pages }, (_, i) =>
      admin
        .from(table)
        .select(selectCols)
        .range(i * pageSize, (i + 1) * pageSize - 1)
        .then((r) => (r.data as Array<Record<string, unknown>> | null) || [])
    )
  );
  return chunks.flat();
}

export async function GET(req: NextRequest) {
  try {
    // 1. Bloquear acceso directo pegando la URL en la barra del navegador (navegación top-level de documento)
    const secFetchDest = (req.headers.get('sec-fetch-dest') || '').toLowerCase();
    const internalHeader = req.headers.get('x-siged-client');
    if (secFetchDest === 'document' || internalHeader !== 'books-ui') {
      return NextResponse.json(
        {
          error:
            'Endpoint interno protegido de SIGED. Acceso directo desde navegador bloqueado; ingresa desde el módulo autenticado /books.',
        },
        { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    // 2. Validar sesión autenticada, cuenta activa y permiso RBAC explícito sobre el módulo `books`
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json(
        { error: 'No autenticado' },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    if (!caller.active) {
      return NextResponse.json(
        { error: 'Cuenta inactiva' },
        { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    if (!roleHasModuleAccess(caller.role, 'books', caller.email)) {
      return NextResponse.json(
        {
          error:
            'Acceso restringido: tu perfil no cuenta con permisos sobre el catálogo interno de Libros.',
        },
        { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const canViewFinances = roleHasModuleAccess(caller.role, 'finances', caller.email);
    const admin = getRelationalAdminClient();
    const url = new URL(req.url);
    const includeStats = url.searchParams.get('includeStats') === '1';

    if (includeStats) {
      const [chapters, authorLinks] = await Promise.all([
        fetchTableParallel(admin, 'book_chapters', 'id, book_id'),
        fetchTableParallel(admin, 'book_authors', 'book_id, person_id, role'),
      ]);
      return NextResponse.json(
        { chapters, authorLinks },
        { headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const { data: books, error } = await admin
      .from('v_books_catalog')
      .select('*')
      .order('created_at', { ascending: false, nullsFirst: false });

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    // 3. Redactar campos contables DataWave (`final_cost`, `estimated_cost`, `purchase_order_number`) para roles sin acceso a `/finances`
    const rawBooks = (books || []) as Array<Record<string, unknown>>;
    const sanitizedBooks = canViewFinances
      ? rawBooks
      : rawBooks.map((b) => ({
          ...b,
          final_cost: null,
          estimated_cost: null,
          purchase_order_number: null,
        }));

    return NextResponse.json(
      { books: sanitizedBooks },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    console.error('[GET /api/books-catalog] Error:', err);
    const message =
      err instanceof Error ? err.message : 'Error cargando catálogo optimizado de libros';
    return NextResponse.json(
      { error: message },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
