import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { fetchAllPgRows } from '@/lib/docentesRelationalEngine';

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function normIsbn(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).replace(/[^0-9Xx]/g, '').toUpperCase();
}

import { resolveServerCaller } from '@/lib/serverCallerAuth';

const READ_ROLES = new Set([
  'admin',
  'vicerrector',
  'director',
  'editor_libros',
  'editor_revista',
  'coord_libros',
  'asistente',
  'apoyo_aliado',
  'coord_proyectos',
]);

const WRITE_ROLES = new Set(['admin', 'editor_libros', 'coord_libros', 'asistente', 'editor_revista']);

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const admin = caller.admin;
    const callerRole = caller.role;
    if (!READ_ROLES.has(callerRole)) {
      return NextResponse.json({ error: 'Sin acceso al inventario físico interno.' }, { status: 403 });
    }

    const url = new URL(req.url);
    const externalIsbn = url.searchParams.get('lookupIsbn');
    if (externalIsbn) {
      const clean = normIsbn(externalIsbn);
      if (clean.length < 10) {
        return NextResponse.json({ found: false });
      }
      try {
        const olRes = await fetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${clean}&format=json&jscmd=data`, {
          cache: 'no-store',
        });
        if (olRes.ok) {
          const olJson = await olRes.json();
          const item = olJson[`ISBN:${clean}`];
          if (item) {
            return NextResponse.json({
              found: true,
              title: item.title || '',
              authors: (item.authors || []).map((a: any) => a.name).join(', '),
              year: item.publish_date ? parseInt(String(item.publish_date).match(/\d{4}/)?.[0] || '', 10) || null : null,
            });
          }
        }
      } catch {
        // ignore network lookup fallback
      }
      return NextResponse.json({ found: false });
    }

    const [inventoryItems, catalogBooks, recentMovements] = await Promise.all([
      fetchAllPgRows<any>(admin, 'book_office_inventory', '*', { column: 'updated_at', ascending: false }),
      fetchAllPgRows<any>(
        admin,
        'v_books_catalog',
        'id, code, title, isbn_print, isbn_digital, year_published, format, faculty_name, author_names'
      ),
      admin
        .from('book_inventory_movements')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(40)
        .then((r) => r.data || []),
    ]);

    const physicalCatalog = catalogBooks.filter(
      (b: any) =>
        (b.isbn_print && String(b.isbn_print).trim() !== '') ||
        b.format === 'impreso' ||
        b.format === 'impreso_y_digital' ||
        b.format === 'ambos'
    );

    const inventoriedBookIds = new Set(
      inventoryItems.map((x: any) => x.book_id).filter(Boolean)
    );
    const physicalCounted = physicalCatalog.filter((b: any) => inventoriedBookIds.has(b.id)).length;

    const totalAvailable = inventoryItems.reduce((s: number, x: any) => s + Number(x.quantity_available || 0), 0);
    const totalReserve = inventoryItems.reduce((s: number, x: any) => s + Number(x.quantity_reserve || 0), 0);
    const totalDamaged = inventoryItems.reduce((s: number, x: any) => s + Number(x.quantity_damaged || 0), 0);
    const totalPhysicalCopies = totalAvailable + totalReserve + totalDamaged;

    const byLocationMap = new Map<string, { campus: string; shelfLocation: string; titles: number; copies: number }>();
    for (const item of inventoryItems) {
      const k = `${item.campus}__${item.shelf_location}`;
      const cur = byLocationMap.get(k) || {
        campus: item.campus,
        shelfLocation: item.shelf_location,
        titles: 0,
        copies: 0,
      };
      cur.titles += 1;
      cur.copies +=
        Number(item.quantity_available || 0) +
        Number(item.quantity_reserve || 0) +
        Number(item.quantity_damaged || 0);
      byLocationMap.set(k, cur);
    }

    return NextResponse.json({
      canWrite: WRITE_ROLES.has(callerRole),
      kpis: {
        inventoriedRowsCount: inventoryItems.length,
        uniqueTitlesInOffice: new Set(inventoryItems.map((x: any) => x.book_id || x.title)).size,
        physicalCatalogTotal: physicalCatalog.length,
        physicalCatalogCounted: physicalCounted,
        physicalCatalogPending: Math.max(0, physicalCatalog.length - physicalCounted),
        totalPhysicalCopies,
        totalAvailable,
        totalReserve,
        totalDamaged,
        lowStockCount: inventoryItems.filter((x: any) => Number(x.quantity_available || 0) <= 2).length,
      },
      byLocation: Array.from(byLocationMap.values()).sort((a, b) => b.copies - a.copies),
      inventoryItems,
      catalogLookup: catalogBooks.map((b: any) => ({
        id: b.id,
        code: b.code,
        title: b.title,
        isbnPrint: b.isbn_print || null,
        isbnDigital: b.isbn_digital || null,
        isbnCleanPrint: normIsbn(b.isbn_print),
        isbnCleanDigital: normIsbn(b.isbn_digital),
        year: b.year_published || null,
        format: b.format || null,
        faculty: b.faculty_name || null,
        authors: Array.isArray(b.author_names) ? b.author_names.join(', ') : '',
        isPhysicalEdition: Boolean(
          (b.isbn_print && String(b.isbn_print).trim() !== '') ||
            b.format === 'impreso' ||
            b.format === 'impreso_y_digital' ||
            b.format === 'ambos'
        ),
      })),
      recentMovements,
    });
  } catch (err: any) {
    console.error('[GET /api/books-inventory] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error consultando inventario de oficina' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const admin = caller.admin;
    const callerRole = caller.role;
    if (!WRITE_ROLES.has(callerRole)) {
      return NextResponse.json(
        { error: 'Tu rol no tiene permisos de conteo o movimiento de inventario físico.' },
        { status: 403 }
      );
    }

    const actorName = caller.profile?.full_name || caller.email || 'Equipo Publicaciones';
    const body = await req.json();
    const action = String(body?.action || '');

    // 1. Escaneo rápido (+1 por beep) o Conteo Exacto por Pila en Estante
    if (action === 'scan_or_upsert_count') {
      const campus = String(body.campus || 'Barranquilla — Oficina Publicaciones').trim();
      const shelfLocation = String(body.shelfLocation || 'Estante 1').trim();
      const mode: 'increment_one' | 'set_exact' = body.mode === 'increment_one' ? 'increment_one' : 'set_exact';
      const scannedIsbnClean = normIsbn(body.isbn);

      let resolvedBook: any = null;
      if (body.bookId) {
        const { data: b } = await admin
          .from('v_books_catalog')
          .select('*')
          .eq('id', body.bookId)
          .maybeSingle();
        resolvedBook = b;
      } else if (scannedIsbnClean.length >= 10) {
        const allCatalog = await fetchAllPgRows<any>(
          admin,
          'v_books_catalog',
          'id, title, isbn_print, isbn_digital, year_published, faculty_name, author_names'
        );
        resolvedBook =
          allCatalog.find(
            (b: any) =>
              normIsbn(b.isbn_print) === scannedIsbnClean || normIsbn(b.isbn_digital) === scannedIsbnClean
          ) || null;
      }

      const finalBookId: string | null = resolvedBook?.id || body.bookId || null;
      const finalTitle = String(resolvedBook?.title || body.title || '').trim();
      if (!finalTitle) {
        return NextResponse.json(
          {
            error: 'No se encontró ese ISBN en el catálogo Unisimón. Ingresa el título para registrarlo como ejemplar físico en oficina.',
            notFoundIsbn: body.isbn || scannedIsbnClean,
          },
          { status: 404 }
        );
      }

      const finalIsbn =
        resolvedBook?.isbn_print || resolvedBook?.isbn_digital || String(body.isbn || '').trim() || null;
      const finalAuthors = resolvedBook?.author_names?.length
        ? resolvedBook.author_names.join(', ')
        : body.authorsLabel || null;
      const finalYear = resolvedBook?.year_published || (body.yearPublished ? Number(body.yearPublished) : null);
      const finalFaculty = resolvedBook?.faculty_name || body.facultyName || null;

      // Buscar si ya existe registro en ese mismo campus + estante
      let existingQuery = admin
        .from('book_office_inventory')
        .select('*')
        .eq('campus', campus)
        .eq('shelf_location', shelfLocation);

      if (finalBookId) {
        existingQuery = existingQuery.eq('book_id', finalBookId);
      } else if (finalIsbn) {
        existingQuery = existingQuery.eq('isbn', finalIsbn);
      } else {
        existingQuery = existingQuery.eq('title', finalTitle);
      }

      const { data: existingRows } = await existingQuery.limit(1);
      const existing = existingRows?.[0] || null;
      const nowIso = new Date().toISOString();

      if (existing) {
        const nextAvailable =
          mode === 'increment_one'
            ? Number(existing.quantity_available || 0) + 1
            : Math.max(0, Number(body.quantityAvailable ?? existing.quantity_available ?? 0));
        const nextReserve =
          mode === 'increment_one'
            ? Number(existing.quantity_reserve || 0)
            : Math.max(0, Number(body.quantityReserve ?? existing.quantity_reserve ?? 2));
        const nextDamaged =
          mode === 'increment_one'
            ? Number(existing.quantity_damaged || 0)
            : Math.max(0, Number(body.quantityDamaged ?? existing.quantity_damaged ?? 0));

        const { data: updated, error } = await admin
          .from('book_office_inventory')
          .update({
            quantity_available: nextAvailable,
            quantity_reserve: nextReserve,
            quantity_damaged: nextDamaged,
            notes: body.notes !== undefined ? body.notes : existing.notes,
            last_counted_by: actorName,
            last_counted_at: nowIso,
            updated_at: nowIso,
          })
          .eq('id', existing.id)
          .select('*')
          .single();
        if (error) throw error;
        return NextResponse.json({ ok: true, item: updated, matchedCatalog: Boolean(resolvedBook) });
      }

      const initAvailable =
        mode === 'increment_one' ? 1 : Math.max(0, Number(body.quantityAvailable ?? 1));
      const initReserve =
        mode === 'increment_one' ? 0 : Math.max(0, Number(body.quantityReserve ?? 2));
      const initDamaged = Math.max(0, Number(body.quantityDamaged ?? 0));

      const { data: created, error } = await admin
        .from('book_office_inventory')
        .insert({
          book_id: finalBookId,
          isbn: finalIsbn,
          title: finalTitle,
          authors_label: finalAuthors,
          year_published: finalYear,
          faculty_name: finalFaculty,
          campus,
          shelf_location: shelfLocation,
          quantity_available: initAvailable,
          quantity_reserve: initReserve,
          quantity_damaged: initDamaged,
          notes: body.notes || null,
          last_counted_by: actorName,
          last_counted_at: nowIso,
          updated_at: nowIso,
        })
        .select('*')
        .single();
      if (error) throw error;

      return NextResponse.json({ ok: true, item: created, matchedCatalog: Boolean(resolvedBook) });
    }

    // 2. Salida / Entrega de Ejemplares desde la Oficina (descuenta de estante y deja traza en Kardex)
    if (action === 'register_delivery') {
      const { inventoryId, quantity, movementType, recipientOrEvent, notes } = body;
      const qty = Math.abs(Number(quantity || 0));
      if (!inventoryId || qty <= 0) {
        return NextResponse.json({ error: 'Indica el ítem de inventario y una cantidad mayor a cero.' }, { status: 400 });
      }

      const { data: invRow } = await admin
        .from('book_office_inventory')
        .select('*')
        .eq('id', inventoryId)
        .single();
      if (!invRow) return NextResponse.json({ error: 'Registro de estante no encontrado.' }, { status: 404 });

      if (qty > Number(invRow.quantity_available || 0)) {
        return NextResponse.json(
          {
            error: `Solo hay ${invRow.quantity_available} ejemplares disponibles para entrega en ${invRow.shelf_location} (los ${invRow.quantity_reserve} de reserva histórica están protegidos).`,
          },
          { status: 400 }
        );
      }

      const newAvail = Number(invRow.quantity_available) - qty;
      const { error: uErr } = await admin
        .from('book_office_inventory')
        .update({
          quantity_available: newAvail,
          updated_at: new Date().toISOString(),
        })
        .eq('id', inventoryId);
      if (uErr) throw uErr;

      if (invRow.book_id) {
        await admin.from('book_inventory_movements').insert({
          book_id: invRow.book_id,
          movement_type: movementType || 'entrega_autores',
          direction: 'salida',
          quantity: qty,
          recipient_or_event: `${recipientOrEvent || 'Entrega desde Oficina'} (${invRow.campus} · ${invRow.shelf_location})`,
          movement_date: new Date().toISOString().slice(0, 10),
          notes: notes || null,
          created_by: actorName,
        });
      }

      return NextResponse.json({ ok: true, remainingAvailable: newAvail });
    }

    // 3. Carga masiva desde Plantilla Excel de Toma Física
    if (action === 'bulk_import_counts') {
      const rows = Array.isArray(body.rows) ? body.rows : [];
      if (rows.length === 0) {
        return NextResponse.json({ error: 'No se recibieron filas con cantidades mayores a cero.' }, { status: 400 });
      }

      const nowIso = new Date().toISOString();
      let processed = 0;
      for (const r of rows) {
        const avail = Math.max(0, Number(r.quantityAvailable || 0));
        const resv = Math.max(0, Number(r.quantityReserve || 0));
        const dmg = Math.max(0, Number(r.quantityDamaged || 0));
        if (avail + resv + dmg === 0) continue;

        const campus = String(r.campus || 'Barranquilla — Oficina Publicaciones').trim();
        const shelf = String(r.shelfLocation || 'Estante 1').trim();
        const bookId = r.bookId || null;
        const title = String(r.title || '').trim();
        if (!title) continue;

        let q = admin
          .from('book_office_inventory')
          .select('id')
          .eq('campus', campus)
          .eq('shelf_location', shelf);
        q = bookId ? q.eq('book_id', bookId) : q.eq('title', title);
        const { data: ex } = await q.limit(1);

        if (ex?.[0]?.id) {
          await admin
            .from('book_office_inventory')
            .update({
              quantity_available: avail,
              quantity_reserve: resv,
              quantity_damaged: dmg,
              notes: r.notes || null,
              last_counted_by: actorName,
              last_counted_at: nowIso,
              updated_at: nowIso,
            })
            .eq('id', ex[0].id);
        } else {
          await admin.from('book_office_inventory').insert({
            book_id: bookId,
            isbn: r.isbn || null,
            title,
            authors_label: r.authors || null,
            year_published: r.year ? Number(r.year) : null,
            faculty_name: r.faculty || null,
            campus,
            shelf_location: shelf,
            quantity_available: avail,
            quantity_reserve: resv,
            quantity_damaged: dmg,
            notes: r.notes || null,
            last_counted_by: actorName,
            last_counted_at: nowIso,
            updated_at: nowIso,
          });
        }
        processed++;
      }

      return NextResponse.json({ ok: true, processed });
    }

    return NextResponse.json({ error: `Acción no soportada: ${action}` }, { status: 400 });
  } catch (err: any) {
    console.error('[POST /api/books-inventory] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error guardando inventario físico' }, { status: 500 });
  }
}
