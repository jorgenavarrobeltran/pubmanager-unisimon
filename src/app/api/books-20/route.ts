import { NextRequest, NextResponse } from 'next/server';
import { fetchAllPgRows } from '@/lib/docentesRelationalEngine';
import { loadFinancesDatawaveStore } from '@/lib/liveDataEngine';
import { roleHasModuleAccess } from '@/lib/roleAccessMatrix';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import {
  computeBookMetadataHealth,
  computeMincienciasBookShield,
  generateOnix30Xml,
  generateCrossrefBookDepositXml,
  formatBookAcademicCitations,
} from '@/lib/booksOmpSimehEngine';

const READ_ROLES = new Set([
  'admin',
  'vicerrector',
  'director',
  'directora_metrik',
  'gestor_firmas',
  'editor_libros',
  'editor_revista',
  'admin_ojs',
  'asistente',
]);

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (
      !caller.active ||
      (!READ_ROLES.has(caller.role) && !roleHasModuleAccess(caller.role, 'books'))
    ) {
      return NextResponse.json({ error: 'Acceso no habilitado al módulo Libros para este perfil.' }, { status: 403 });
    }

    const admin = caller.admin;
    const url = new URL(req.url);
    const mode = url.searchParams.get('mode') || 'catalog-intelligence';
    const bookId = url.searchParams.get('bookId');

    // 1. Exportación directa ONIX 3.0 XML (individual o catálogo publicado completo)
    if (mode === 'export-onix') {
      if (bookId && bookId !== 'all') {
        const [{ data: book }, { data: authRows }] = await Promise.all([
          admin.from('books').select('*').eq('id', bookId).single(),
          admin
            .from('book_authors')
            .select('role, author_order, people(full_name, cedula, institution, orcid)')
            .eq('book_id', bookId)
            .order('author_order', { ascending: true }),
        ]);
        if (!book) return NextResponse.json({ error: 'Libro no encontrado' }, { status: 404 });
        const authors = (authRows || []).map((a: any) => ({
          role: a.role,
          full_name: a.people?.full_name || 'Autor',
          institution: a.people?.institution || 'Universidad Simón Bolívar',
          orcid: a.people?.orcid || null,
        }));
        const xml = generateOnix30Xml([{ book, authors }]);
        return new NextResponse(xml, {
          status: 200,
          headers: {
            'Content-Type': 'application/xml; charset=utf-8',
            'Content-Disposition': `attachment; filename="ONIX30_${book.isbn_digital || book.code || book.id.slice(0, 8)}.xml"`,
          },
        });
      }

      // Catálogo completo publicado
      const [books, bookAuthors, people] = await Promise.all([
        fetchAllPgRows<any>(admin, 'books', '*'),
        fetchAllPgRows<any>(admin, 'book_authors', 'book_id, person_id, role, author_order'),
        fetchAllPgRows<any>(admin, 'people', 'id, full_name, institution, orcid'),
      ]);
      const personById = new Map<string, any>();
      for (const p of people) personById.set(p.id, p);

      const authorsByBook = new Map<string, any[]>();
      for (const ba of bookAuthors) {
        const p = personById.get(ba.person_id);
        if (!p) continue;
        const arr = authorsByBook.get(ba.book_id) || [];
        arr.push({
          role: ba.role,
          order: ba.author_order || 99,
          full_name: p.full_name,
          institution: p.institution,
          orcid: p.orcid,
        });
        authorsByBook.set(ba.book_id, arr);
      }

      const published = books
        .filter((b: any) => b.status === 'publicado')
        .sort((a: any, b: any) => (b.year_published || 0) - (a.year_published || 0));

      const xml = generateOnix30Xml(
        published.map((b: any) => ({
          book: b,
          authors: (authorsByBook.get(b.id) || []).sort((x, y) => x.order - y.order),
        }))
      );

      return new NextResponse(xml, {
        status: 200,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Content-Disposition': `attachment; filename="Catalogo_ONIX30_Ediciones_Unisimon_${new Date().toISOString().slice(0, 10)}.xml"`,
        },
      });
    }

    // 2. Exportación directa Crossref Book + Chapters XML (Esquema 5.3.1)
    if (mode === 'export-crossref' && bookId) {
      const [{ data: book }, { data: authRows }, { data: chapters }] = await Promise.all([
        admin.from('books').select('*').eq('id', bookId).single(),
        admin
          .from('book_authors')
          .select('role, author_order, people(full_name, cedula, institution, orcid)')
          .eq('book_id', bookId)
          .order('author_order', { ascending: true }),
        admin
          .from('book_chapters')
          .select('*')
          .eq('book_id', bookId)
          .order('chapter_number', { ascending: true }),
      ]);
      if (!book) return NextResponse.json({ error: 'Libro no encontrado' }, { status: 404 });

      const chIds = (chapters || []).map((c: any) => c.id);
      const chapterAuthorsByChapterId: Record<string, any[]> = {};
      if (chIds.length > 0) {
        const { data: chAuths } = await admin
          .from('chapter_authors')
          .select('chapter_id, role, author_order, people(full_name, institution, orcid)')
          .in('chapter_id', chIds)
          .order('author_order', { ascending: true });
        for (const ca of chAuths || []) {
          chapterAuthorsByChapterId[ca.chapter_id] ??= [];
          chapterAuthorsByChapterId[ca.chapter_id].push({
            role: ca.role,
            full_name: (ca as any).people?.full_name || 'Autor',
            orcid: (ca as any).people?.orcid || null,
          });
        }
      }

      const authors = (authRows || []).map((a: any) => ({
        role: a.role,
        full_name: a.people?.full_name || 'Autor',
        orcid: a.people?.orcid || null,
      }));

      const xml = generateCrossrefBookDepositXml({
        book,
        authors,
        chapters: chapters || [],
        chapterAuthorsByChapterId,
      });

      return new NextResponse(xml, {
        status: 200,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Content-Disposition': `attachment; filename="Crossref_Deposit_${book.isbn_digital || book.code || book.id.slice(0, 8)}.xml"`,
        },
      });
    }

    // 3. Expediente OMP + SIMEH + ERP + Blindaje Minciencias para un libro individual (`/books/[id]`)
    if (mode === 'book-detail' && bookId) {
      const [
        { data: book },
        { data: authRows },
        { data: stages },
        { data: peerReviews },
        { data: documents },
        { data: quotes },
        { data: inventoryMovements },
        dwStore,
      ] = await Promise.all([
        admin.from('books').select('*').eq('id', bookId).single(),
        admin
          .from('book_authors')
          .select('role, author_order, people(full_name, cedula, institution, orcid)')
          .eq('book_id', bookId)
          .order('author_order', { ascending: true }),
        admin.from('book_stages').select('*').eq('book_id', bookId).order('created_at', { ascending: false }),
        admin.from('book_peer_reviews').select('*').eq('book_id', bookId).order('created_at', { ascending: false }),
        admin.from('book_documents').select('*').eq('book_id', bookId).order('uploaded_at', { ascending: false }),
        admin.from('book_quotes').select('*').eq('book_id', bookId).order('created_at', { ascending: false }),
        admin
          .from('book_inventory_movements')
          .select('*')
          .eq('book_id', bookId)
          .order('movement_date', { ascending: false }),
        loadFinancesDatawaveStore().catch(() => ({ purchaseOrders: [] })),
      ]);

      if (!book) return NextResponse.json({ error: 'Libro no encontrado' }, { status: 404 });

      const authors = (authRows || []).map((a: any) => ({
        role: a.role,
        full_name: a.people?.full_name || 'Autor',
        cedula: a.people?.cedula || null,
        institution: a.people?.institution || null,
        orcid: a.people?.orcid || null,
      }));

      const orcidCount = authors.filter((a) => Boolean(a.orcid)).length;
      const metadataHealth = computeBookMetadataHealth(book, authors.length, orcidCount);
      const mincienciasShield = computeMincienciasBookShield(book, peerReviews || []);
      const citations = formatBookAcademicCitations(book, authors);

      // Compute Kardex balance
      const basePrintRun = Number(book.print_run || 0);
      const entriesExtra = (inventoryMovements || [])
        .filter((m: any) => m.direction === 'entrada')
        .reduce((s: number, m: any) => s + Number(m.quantity || 0), 0);
      const exitsTotal = (inventoryMovements || [])
        .filter((m: any) => m.direction === 'salida')
        .reduce((s: number, m: any) => s + Number(m.quantity || 0), 0);
      const currentStock = Math.max(0, basePrintRun + entriesExtra - exitsTotal);

      // Match potential DataWave Purchase Orders by PO number or book title words
      const linkedDatawaveOrders = (dwStore.purchaseOrders || [])
        .filter((po: any) => {
          if (book.purchase_order_number && String(po.poNumber) === String(book.purchase_order_number)) return true;
          return (quotes || []).some((q: any) => q.purchase_order_ref && String(po.poNumber) === String(q.purchase_order_ref));
        })
        .slice(0, 10);

      return NextResponse.json({
        book,
        metadataHealth,
        mincienciasShield,
        citations,
        stages: stages || [],
        peerReviews: peerReviews || [],
        documents: documents || [],
        quotes: quotes || [],
        inventory: {
          basePrintRun,
          entriesExtra,
          exitsTotal,
          currentStock,
          movements: inventoryMovements || [],
        },
        linkedDatawaveOrders,
      });
    }

    // 4. Inteligencia Global SIMEH + Postulaciones OMP + Resumen ERP para `/books`
    const [books, peerReviews, quotes, invMovements, submissions, faculties] = await Promise.all([
      fetchAllPgRows<any>(admin, 'books', '*'),
      fetchAllPgRows<any>(admin, 'book_peer_reviews', 'id, book_id, result'),
      fetchAllPgRows<any>(admin, 'book_quotes', 'id, book_id, amount, cost_category, status'),
      fetchAllPgRows<any>(admin, 'book_inventory_movements', '*'),
      fetchAllPgRows<any>(admin, 'book_submissions', '*', { column: 'created_at', ascending: false }),
      fetchAllPgRows<any>(admin, 'faculties', 'id, name'),
    ]);

    const facMap = new Map<string, string>();
    for (const f of faculties) facMap.set(f.id, normalizeUnisimonFaculty(f.name, '', { fallback: f.name }));

    const peersByBook = new Map<string, any[]>();
    for (const pr of peerReviews) {
      const arr = peersByBook.get(pr.book_id) || [];
      arr.push(pr);
      peersByBook.set(pr.book_id, arr);
    }

    const enrichedAudit = books.map((b: any) => {
      const bWithFac = { ...b, faculty_name: facMap.get(b.faculty_id) || null };
      const health = computeBookMetadataHealth(bWithFac);
      const shield = computeMincienciasBookShield(bWithFac, peersByBook.get(b.id) || []);
      return {
        id: b.id,
        code: b.code,
        title: b.title,
        year_published: b.year_published,
        status: b.status,
        isbn: b.isbn_digital || b.isbn_print || null,
        doi: b.doi || null,
        repository_url: b.repository_url || null,
        thema: b.thema || null,
        faculty_name: bWithFac.faculty_name,
        print_run: Number(b.print_run || 0),
        final_cost: Number(b.final_cost || b.estimated_cost || 0),
        healthScore: health.score,
        healthTier: health.tier,
        doabReady: health.doabReady,
        crossrefReady: health.crossrefReady,
        missingFields: health.missingFields,
        mincienciasReady: shield.readyForMinciencias,
        mincienciasPillars: shield.completedPillars,
      };
    });

    const avgHealthScore =
      enrichedAudit.length > 0
        ? Math.round(enrichedAudit.reduce((s, x) => s + x.healthScore, 0) / enrichedAudit.length)
        : 0;

    const summary = {
      totalBooks: enrichedAudit.length,
      avgMetadataScore: avgHealthScore,
      optimoCount: enrichedAudit.filter((x) => x.healthTier === 'optimo_internacional').length,
      doabReadyCount: enrichedAudit.filter((x) => x.doabReady).length,
      crossrefReadyCount: enrichedAudit.filter((x) => x.crossrefReady).length,
      missingDoiCount: enrichedAudit.filter((x) => !x.doi && x.status === 'publicado').length,
      missingBongaCount: enrichedAudit.filter((x) => !x.repository_url && x.status === 'publicado').length,
      missingThemaCount: enrichedAudit.filter((x) => !x.thema).length,
      minciencias4of4Count: enrichedAudit.filter((x) => x.mincienciasReady).length,
      erpTotalPrintRun: enrichedAudit.reduce((s, x) => s + x.print_run, 0),
      erpTotalCostCOP:
        enrichedAudit.reduce((s, x) => s + x.final_cost, 0) +
        quotes.reduce((s: number, q: any) => s + Number(q.amount || 0), 0),
      erpMovementsCount: invMovements.length,
      activeSubmissionsCount: submissions.filter((s: any) => s.status !== 'rechazado').length,
    };

    return NextResponse.json({
      summary,
      booksAudit: enrichedAudit.sort((a, b) => (b.year_published || 0) - (a.year_published || 0)),
      submissions,
    });
  } catch (err: any) {
    console.error('[GET /api/books-20] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error en motor Libros 2.0' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (!caller.active || !roleHasModuleAccess(caller.role, 'books')) {
      return NextResponse.json({ error: 'Acceso no habilitado al módulo Libros para este perfil.' }, { status: 403 });
    }

    const admin = caller.admin;
    const callerRole = caller.role;
    const canEditBooks = callerRole === 'admin' || callerRole === 'editor_libros';
    if (!canEditBooks) {
      return NextResponse.json(
        { error: 'Solo Jefatura o Edición del Sello de Libros pueden modificar expedientes editoriales.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const action = String(body?.action || '');
    const actorName = caller.profile?.full_name || caller.email || 'Editor';

    if (action === 'update_book_omp_metadata') {
      const { bookId, patch } = body;
      if (!bookId || !patch) return NextResponse.json({ error: 'Datos incompletos' }, { status: 400 });
      const allowed = [
        'synopsis_es',
        'synopsis_en',
        'keywords_es',
        'keywords_en',
        'collection_series',
        'thema',
        'license_cc',
        'open_access',
        'in_doab',
        'in_scopus_books',
        'cover_url',
        'compilatio_pct',
        'editorial_committee_act',
        'retail_price_cop',
        'deposit_number',
        'print_run',
        'project_name',
        'research_group_code',
      ];
      const safePatch: Record<string, any> = { updated_at: new Date().toISOString() };
      for (const k of allowed) {
        if (k in patch) safePatch[k] = patch[k];
      }
      const { error } = await admin.from('books').update(safePatch).eq('id', bookId);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    if (action === 'add_stage_entry') {
      const { bookId, stageName, status, notes, responsiblePerson } = body;
      if (!bookId || !stageName) return NextResponse.json({ error: 'Falta libro o etapa' }, { status: 400 });
      const { error } = await admin.from('book_stages').insert({
        book_id: bookId,
        stage_name: stageName,
        status: status || 'completada',
        started_at: new Date().toISOString().slice(0, 10),
        completed_at: status === 'en_curso' ? null : new Date().toISOString().slice(0, 10),
        responsible_person: responsiblePerson || actorName,
        notes: notes || null,
      });
      if (error) throw error;
      await admin.from('books').update({ current_stage: stageName, updated_at: new Date().toISOString() }).eq('id', bookId);
      return NextResponse.json({ ok: true });
    }

    if (action === 'add_document') {
      const { bookId, documentType, fileName, fileUrl, notes } = body;
      if (!bookId || !fileName) return NextResponse.json({ error: 'Falta nombre del documento' }, { status: 400 });
      const { error } = await admin.from('book_documents').insert({
        book_id: bookId,
        document_type: documentType || 'manuscrito',
        file_name: fileName,
        file_url: fileUrl || null,
        notes: notes || null,
      });
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    if (action === 'add_peer_review') {
      const {
        bookId,
        reviewerName,
        reviewerInstitution,
        reviewerEmail,
        reviewerDegree,
        reviewerOrcid,
        reviewerCountry,
        result,
        sentDate,
        responseDate,
        documentUrl,
        comments,
      } = body;
      if (!bookId || !reviewerName) return NextResponse.json({ error: 'Falta nombre del par evaluador' }, { status: 400 });

      const { error } = await admin.from('book_peer_reviews').insert({
        book_id: bookId,
        reviewer_name: reviewerName,
        reviewer_institution: reviewerInstitution || 'Institución Externa',
        reviewer_email: reviewerEmail || null,
        reviewer_degree: reviewerDegree || 'Doctorado (PhD)',
        reviewer_orcid: reviewerOrcid || null,
        reviewer_country: reviewerCountry || 'Colombia',
        result: result || 'aprobado',
        sent_date: sentDate || new Date().toISOString().slice(0, 10),
        response_date: responseDate || new Date().toISOString().slice(0, 10),
        document_url: documentUrl || null,
        comments: comments || null,
      });
      if (error) throw error;

      // Si ya suma >= 2 pares aprobados, activar automáticamente has_peer_eval en `books`
      const { data: allRevs } = await admin.from('book_peer_reviews').select('result').eq('book_id', bookId);
      const posCount = (allRevs || []).filter((r: any) => String(r.result || '').startsWith('aprobado')).length;
      if (posCount >= 2) {
        await admin.from('books').update({ has_peer_eval: true, updated_at: new Date().toISOString() }).eq('id', bookId);
      }
      return NextResponse.json({ ok: true, approvedPeersCount: posCount });
    }

    if (action === 'add_cost_quote') {
      const { bookId, costCategory, supplierName, amount, purchaseOrderRef, status, notes } = body;
      if (!bookId || !amount) return NextResponse.json({ error: 'Falta valor del rubro' }, { status: 400 });
      const { error } = await admin.from('book_quotes').insert({
        book_id: bookId,
        cost_category: costCategory || 'Diagramación e Impresión',
        supplier_name: supplierName || 'Proveedor Editorial',
        amount: Number(amount),
        purchase_order_ref: purchaseOrderRef || null,
        quote_date: new Date().toISOString().slice(0, 10),
        status: status || 'ejecutado',
        notes: notes || null,
      });
      if (error) throw error;

      // Recalcular costo acumulado del libro en `books.final_cost`
      const { data: allQuotes } = await admin.from('book_quotes').select('amount').eq('book_id', bookId);
      const sumCost = (allQuotes || []).reduce((s: number, q: any) => s + Number(q.amount || 0), 0);
      await admin.from('books').update({ final_cost: sumCost, updated_at: new Date().toISOString() }).eq('id', bookId);
      return NextResponse.json({ ok: true, totalBookCostCOP: sumCost });
    }

    if (action === 'add_inventory_movement') {
      const { bookId, movementType, direction, quantity, unitValueCOP, recipientOrEvent, movementDate, notes } = body;
      if (!bookId || !quantity) return NextResponse.json({ error: 'Falta cantidad de ejemplares' }, { status: 400 });
      const { error } = await admin.from('book_inventory_movements').insert({
        book_id: bookId,
        movement_type: movementType || 'feria_filsai',
        direction: direction || 'salida',
        quantity: Math.abs(Number(quantity)),
        unit_value_cop: Number(unitValueCOP || 0),
        recipient_or_event: recipientOrEvent || null,
        movement_date: movementDate || new Date().toISOString().slice(0, 10),
        notes: notes || null,
        created_by: actorName,
      });
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    if (action === 'update_submission_status') {
      const { submissionId, status, editorialNotes, promoteToCatalog } = body;
      if (!submissionId || !status) return NextResponse.json({ error: 'Falta ID o estado' }, { status: 400 });

      const { data: sub } = await admin.from('book_submissions').select('*').eq('id', submissionId).single();
      if (!sub) return NextResponse.json({ error: 'Postulación no encontrada' }, { status: 404 });

      let linkedBookId = sub.linked_book_id;
      if (promoteToCatalog && !linkedBookId) {
        const { data: facs } = await admin.from('faculties').select('id, name');
        const matchedFac = (facs || []).find(
          (f: any) => normalizeUnisimonFaculty(f.name, '', { fallback: f.name }) === sub.faculty_name
        );
        const { data: createdBook, error: bErr } = await admin
          .from('books')
          .insert({
            code: sub.submission_code,
            title: sub.proposed_title,
            book_type: sub.submission_type === 'libro_compilatorio' ? 'libro_compilatorio' : 'libro_completo',
            edition_type: 'institucional',
            faculty_id: matchedFac?.id || null,
            editorial: 'Ediciones Universidad Simón Bolívar',
            current_stage: 'evaluacion_pares',
            status: 'en_proceso',
            project_name: sub.project_name || null,
            research_group_code: sub.research_group || null,
            synopsis_es: sub.synopsis || null,
            compilatio_pct: sub.compilatio_pct || null,
            page_count: sub.estimated_pages || null,
          })
          .select('id')
          .single();
        if (bErr) throw bErr;
        linkedBookId = createdBook?.id || null;
      }

      const { error } = await admin
        .from('book_submissions')
        .update({
          status,
          editorial_notes: editorialNotes ?? sub.editorial_notes,
          linked_book_id: linkedBookId,
          updated_at: new Date().toISOString(),
        })
        .eq('id', submissionId);
      if (error) throw error;
      return NextResponse.json({ ok: true, linkedBookId });
    }

    return NextResponse.json({ error: `Acción no reconocida: ${action}` }, { status: 400 });
  } catch (err: any) {
    console.error('[POST /api/books-20] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error guardando en Libros 2.0' }, { status: 500 });
  }
}
