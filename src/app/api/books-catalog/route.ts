import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getRelationalAdminClient } from '@/lib/docentesRelationalEngine';
import { roleHasModuleAccess } from '@/lib/roleAccessMatrix';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import {
  buildBookCertificatesIndex,
  type CertificateCatalogRow,
  evaluateBookMincienciasReadiness,
  matchCertificatesForBook,
} from '@/lib/booksMincienciasReadiness';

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

async function fetchIssuedCertificatesParallel(
  admin: SupabaseClient
): Promise<CertificateCatalogRow[]> {
  const { count, error: cErr } = await admin
    .from('certificates')
    .select('id', { count: 'exact', head: true })
    .in('status', ['expedido', 'atendido']);
  if (cErr || !count) return [];
  const pageSize = 1000;
  const pages = Math.ceil(count / pageSize);
  const chunks = await Promise.all(
    Array.from({ length: pages }, (_, i) =>
      admin
        .from('certificates')
        .select('id, certificate_type, status, title_reference, generated_data')
        .in('status', ['expedido', 'atendido'])
        .range(i * pageSize, (i + 1) * pageSize - 1)
        .then((r) => (r.data as CertificateCatalogRow[] | null) || [])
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

    const [booksResult, issuedCertificates] = await Promise.all([
      admin
        .from('v_books_catalog')
        .select('*')
        .order('created_at', { ascending: false, nullsFirst: false }),
      fetchIssuedCertificatesParallel(admin).catch((certErr) => {
        console.warn('[GET /api/books-catalog] Advertencia consultando certificates:', certErr);
        return [] as CertificateCatalogRow[];
      }),
    ]);

    const { data: books, error } = booksResult;

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    // 3. Cruzar certificados expedidos/atendidos en O(N + M) y redactar campos contables DataWave si no tiene acceso a `/finances`
    const certIndex = buildBookCertificatesIndex(issuedCertificates);
    const rawBooks = (books || []) as Array<Record<string, unknown>>;
    const sanitizedBooks = rawBooks.map((b) => {
      const matchedCerts = matchCertificatesForBook(b, certIndex);
      const mincienciasReadiness = evaluateBookMincienciasReadiness(b, matchedCerts);

      if (canViewFinances) {
        return {
          ...b,
          minciencias_readiness: mincienciasReadiness,
        };
      }

      return {
        ...b,
        final_cost: null,
        estimated_cost: null,
        purchase_order_number: null,
        minciencias_readiness: mincienciasReadiness,
      };
    });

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
