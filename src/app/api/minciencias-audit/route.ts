import { NextRequest, NextResponse } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { fetchAllPgRows } from '@/lib/docentesRelationalEngine';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import { invalidateServerCache } from '@/lib/fastModuleCache';

function cleanIsbn(raw?: string | null): string {
  return String(raw || '').replace(/[^0-9Xx]/g, '').toUpperCase();
}

const READ_ROLES = new Set([
  'admin',
  'vicerrector',
  'director',
  'directora_metrik',
  'coord_proyectos',
  'gestor_firmas',
  'dir_biblioteca',
  'gestor_mentoria',
  'editor_libros',
  'editor_revista',
  'admin_ojs',
  'asistente',
  'editor_jefe',
  'decano_facultad',
  'apoyo_metrik',
]);

const WRITE_ROLES = new Set([
  'admin',
  'vicerrector',
  'director',
  'editor_libros',
  'coord_proyectos',
  'apoyo_metrik',
]);

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (!caller.active || !READ_ROLES.has(caller.role)) {
      return NextResponse.json({ error: 'Módulo exclusivo de auditoría institucional.' }, { status: 403 });
    }

    const admin = caller.admin;
    const [
      booksCatalog,
      booksExtra,
      chapters,
      peerReviews,
      camlibroRows,
      scopusRows,
      manualAudits,
    ] = await Promise.all([
      fetchAllPgRows<any>(
        admin,
        'v_books_catalog',
        'id, code, title, isbn_digital, isbn_print, doi, repository_url, current_stage, status, year_published, book_type, editorial, tipo_minciencias, subtipo_minciencias, faculty_name, author_names, num_authors, num_chapters'
      ),
      fetchAllPgRows<any>(
        admin,
        'books',
        'id, deposit_number, project_name, research_group_code, has_credit_cert, has_endorsement_cert, has_peer_eval, editorial_committee_act'
      ),
      fetchAllPgRows<any>(
        admin,
        'book_chapters',
        'id, book_id, code, title, chapter_number, isbn_digital, isbn_print, doi, start_page, end_page, year, tipo_minciencias, minciencias_category'
      ),
      fetchAllPgRows<any>(admin, 'book_peer_reviews', 'id, book_id, result'),
      fetchAllPgRows<any>(admin, 'camlibro_isbn_records', 'isbn_clean'),
      fetchAllPgRows<any>(
        admin,
        'scopus_institutional_publications',
        'eid, doi, title, journal_name, issn, e_issn, pub_year, faculty_name, program_name, scimago_quartile, unisimon_author_ids, unisimon_author_names, creator'
      ),
      fetchAllPgRows<any>(
        admin,
        'minciencias_product_audits',
        'product_key, product_kind, target_minciencias_tier, peer_review_verified, legal_deposit_verified, funding_credit_verified, affiliation_verified, metrik_ready_override, auditor_notes, updated_by, updated_at'
      ),
    ]);

    const camlibroSet = new Set<string>(camlibroRows.map((r) => cleanIsbn(r.isbn_clean)).filter(Boolean));
    const extraByBookId = new Map<string, any>(booksExtra.map((b) => [b.id, b]));
    const peerCountByBook = new Map<string, number>();
    for (const pr of peerReviews) {
      if (!pr.book_id) continue;
      peerCountByBook.set(pr.book_id, (peerCountByBook.get(pr.book_id) || 0) + 1);
    }

    const auditMap = new Map<string, any>(manualAudits.map((a) => [a.product_key, a]));
    const bookById = new Map<string, any>(booksCatalog.map((b) => [b.id, b]));

    const products: any[] = [];

    // 1. Auditoría Preventiva de Libros (556 obras)
    for (const b of booksCatalog) {
      // Auditar obras publicadas o en recta final editorial
      const isPublishedOrFinal =
        b.status === 'publicado' ||
        b.current_stage === 'publicado' ||
        Boolean(b.isbn_digital || b.isbn_print || b.year_published);
      if (!isPublishedOrFinal) continue;

      const productKey = `book:${b.id}`;
      const manual = auditMap.get(productKey);
      const extra = extraByBookId.get(b.id) || {};
      const peerCount = peerCountByBook.get(b.id) || 0;

      const isbnDig = cleanIsbn(b.isbn_digital);
      const isbnPrn = cleanIsbn(b.isbn_print);
      const hasIsbn = Boolean(isbnDig || isbnPrn);
      const inCamlibro =
        (isbnDig && camlibroSet.has(isbnDig)) ||
        (isbnPrn && camlibroSet.has(isbnPrn)) ||
        Boolean(b.editorial && !b.editorial.toLowerCase().includes('simón bolívar') && !b.editorial.toLowerCase().includes('simon bolivar'));

      const hasAuthors = Number(b.num_authors || (b.author_names || []).length) > 0 || Boolean(manual?.affiliation_verified);
      const hasBongaOrDeposit =
        Boolean(b.repository_url || b.doi || extra.deposit_number) || Boolean(manual?.legal_deposit_verified);
      const hasPeerReview =
        Boolean(extra.has_peer_eval || peerCount >= 2 || extra.editorial_committee_act) ||
        Boolean(manual?.peer_review_verified);
      const hasFundingCredit =
        Boolean(extra.has_credit_cert || extra.has_endorsement_cert || extra.project_name) ||
        Boolean(manual?.funding_credit_verified);

      const blockers: string[] = [];
      const warnings: string[] = [];

      if (!hasIsbn) blockers.push('Sin ISBN Digital ni Impreso registrado');
      if (!hasAuthors) blockers.push('Sin autores vinculados con filiación en catálogo');

      if (hasIsbn && !inCamlibro) warnings.push('ISBN pendiente de cruce en Cámara Colombiana del Libro');
      if (!hasBongaOrDeposit) warnings.push('Falta enlace Bonga / DOI o constancia de Depósito Legal');
      if (!hasPeerReview) warnings.push('Falta soporte de evaluación por 2 pares externos / acta editorial');
      if (!hasFundingCredit) warnings.push('Falta certificado de créditos de proyecto / aval investigación');

      let semaphore: 'LISTO_METRIK' | 'RIESGO_SUBSANABLE' | 'BLOQUEO_EXISTENCIA' = 'LISTO_METRIK';
      if (manual?.metrik_ready_override) {
        semaphore = 'LISTO_METRIK';
      } else if (blockers.length > 0) {
        semaphore = 'BLOQUEO_EXISTENCIA';
      } else if (warnings.length > 0) {
        semaphore = 'RIESGO_SUBSANABLE';
      }

      const faculty = normalizeUnisimonFaculty(b.faculty_name, null, { fallback: 'Sello Editorial Institucional' });

      products.push({
        productKey,
        kind: 'LIBRO',
        code: b.code || b.isbn_digital || b.isbn_print || 'S/C',
        title: b.title,
        authors: Array.isArray(b.author_names) && b.author_names.length > 0 ? b.author_names.slice(0, 3).join(', ') : 'Sin autor asignado',
        faculty,
        groupCode: extra.research_group_code || null,
        year: b.year_published || 2026,
        targetTier: manual?.target_minciencias_tier || b.subtipo_minciencias || 'LIB_A',
        identifier: b.isbn_digital || b.isbn_print || 'Sin ISBN',
        url: b.repository_url || (b.doi ? `https://doi.org/${b.doi.replace(/^https?:\/\/doi\.org\//i, '')}` : null),
        semaphore,
        blockers,
        warnings,
        checks: {
          isbnOrDoi: hasIsbn,
          camlibroOrJournal: inCamlibro,
          bongaOrDeposit: hasBongaOrDeposit,
          peerReview: hasPeerReview,
          fundingCredit: hasFundingCredit,
          affiliation: hasAuthors,
        },
        manual: {
          peerReviewVerified: Boolean(manual?.peer_review_verified),
          legalDepositVerified: Boolean(manual?.legal_deposit_verified),
          fundingCreditVerified: Boolean(manual?.funding_credit_verified),
          affiliationVerified: Boolean(manual?.affiliation_verified),
          metrikReadyOverride: Boolean(manual?.metrik_ready_override),
          auditorNotes: manual?.auditor_notes || '',
          updatedBy: manual?.updated_by || null,
        },
      });
    }

    // 2. Auditoría Preventiva de Capítulos de Investigación (muestra reciente 2020-2026)
    for (const ch of chapters) {
      const parent = bookById.get(ch.book_id);
      const yr = Number(ch.year || parent?.year_published || 0);
      if (yr > 0 && yr < 2020) continue;

      const productKey = `chapter:${ch.id}`;
      const manual = auditMap.get(productKey);
      const parentExtra = parent ? extraByBookId.get(parent.id) || {} : {};
      const peerCount = parent ? peerCountByBook.get(parent.id) || 0 : 0;

      const hasIsbn = Boolean(ch.isbn_digital || ch.isbn_print || parent?.isbn_digital || parent?.isbn_print);
      const hasPagesOrDoi = Boolean((ch.start_page && ch.end_page) || ch.doi || parent?.doi || parent?.repository_url || manual?.legal_deposit_verified);
      const hasPeer = Boolean(parentExtra.has_peer_eval || peerCount >= 2 || manual?.peer_review_verified);

      const blockers: string[] = [];
      const warnings: string[] = [];
      if (!hasIsbn) blockers.push('Obra compilada sin ISBN registrado');
      if (!hasPagesOrDoi) warnings.push('Falta rango de páginas o enlace DOI/Bonga del capítulo');
      if (!hasPeer) warnings.push('Obra madre sin soporte verificado de pares evaluadores');

      let semaphore: 'LISTO_METRIK' | 'RIESGO_SUBSANABLE' | 'BLOQUEO_EXISTENCIA' = 'LISTO_METRIK';
      if (manual?.metrik_ready_override) semaphore = 'LISTO_METRIK';
      else if (blockers.length > 0) semaphore = 'BLOQUEO_EXISTENCIA';
      else if (warnings.length > 0) semaphore = 'RIESGO_SUBSANABLE';

      const faculty = normalizeUnisimonFaculty(parent?.faculty_name, null, { fallback: 'Sello Editorial Institucional' });

      products.push({
        productKey,
        kind: 'CAPITULO',
        code: ch.code || `CAP-${ch.chapter_number || ''}`,
        title: `${ch.title}${parent?.title ? ` (En: ${parent.title})` : ''}`,
        authors: Array.isArray(parent?.author_names) && parent.author_names.length > 0 ? parent.author_names.slice(0, 2).join(', ') : 'Autores de capítulo',
        faculty,
        groupCode: parentExtra.research_group_code || null,
        year: yr || 2026,
        targetTier: manual?.target_minciencias_tier || ch.minciencias_category || 'CAP_A',
        identifier: ch.isbn_digital || parent?.isbn_digital || parent?.isbn_print || 'Sin ISBN',
        url: parent?.repository_url || null,
        semaphore,
        blockers,
        warnings,
        checks: {
          isbnOrDoi: hasIsbn,
          camlibroOrJournal: hasIsbn,
          bongaOrDeposit: hasPagesOrDoi,
          peerReview: hasPeer,
          fundingCredit: Boolean(parentExtra.has_credit_cert || manual?.funding_credit_verified),
          affiliation: true,
        },
        manual: {
          peerReviewVerified: Boolean(manual?.peer_review_verified),
          legalDepositVerified: Boolean(manual?.legal_deposit_verified),
          fundingCreditVerified: Boolean(manual?.funding_credit_verified),
          affiliationVerified: Boolean(manual?.affiliation_verified),
          metrikReadyOverride: Boolean(manual?.metrik_ready_override),
          auditorNotes: manual?.auditor_notes || '',
          updatedBy: manual?.updated_by || null,
        },
      });
    }

    // 3. Auditoría Preventiva de Artículos Scopus (Ventana Convocatoria 2021-2026)
    for (const art of scopusRows) {
      const yr = Number(art.pub_year || 0);
      if (yr < 2021) continue;

      const productKey = `scopus:${art.eid}`;
      const manual = auditMap.get(productKey);

      const hasDoiOrEid = Boolean(art.doi || art.eid);
      const hasIssn = Boolean(art.issn || art.e_issn);
      const hasUnisimonAuthors =
        (Array.isArray(art.unisimon_author_ids) && art.unisimon_author_ids.length > 0) ||
        Boolean(manual?.affiliation_verified);
      const q = String(art.scimago_quartile || '').toUpperCase();
      const hasValidQuartile = ['Q1', 'Q2', 'Q3', 'Q4'].includes(q);

      const blockers: string[] = [];
      const warnings: string[] = [];

      if (!hasIssn) blockers.push('Revista sin ISSN homologable en Publindex / Homologación Internacional');
      if (!hasUnisimonAuthors) warnings.push('Autor Unisimón pendiente de enlazar a cédula / CvLAC interno');
      if (!hasValidQuartile) warnings.push('Sin cuartil SJR homologado (riesgo de clasificación menor en Minciencias)');
      if (!art.doi) warnings.push('Indexado con EID Scopus pero sin DOI explícito');

      let semaphore: 'LISTO_METRIK' | 'RIESGO_SUBSANABLE' | 'BLOQUEO_EXISTENCIA' = 'LISTO_METRIK';
      if (manual?.metrik_ready_override) semaphore = 'LISTO_METRIK';
      else if (blockers.length > 0) semaphore = 'BLOQUEO_EXISTENCIA';
      else if (warnings.length > 0) semaphore = 'RIESGO_SUBSANABLE';

      const tierMap: Record<string, string> = { Q1: 'ART_A1', Q2: 'ART_A2', Q3: 'ART_B', Q4: 'ART_C' };
      const faculty = normalizeUnisimonFaculty(art.faculty_name, art.program_name, { fallback: 'Filiación Institucional AF-ID' });

      products.push({
        productKey,
        kind: 'ARTICULO_SCOPUS',
        code: art.eid,
        title: art.title,
        authors:
          Array.isArray(art.unisimon_author_names) && art.unisimon_author_names.length > 0
            ? art.unisimon_author_names.slice(0, 3).join(', ')
            : art.creator || 'Autor AF-ID Unisimón',
        faculty,
        groupCode: null,
        year: yr,
        targetTier: manual?.target_minciencias_tier || tierMap[q] || 'ART_D',
        identifier: art.doi ? `DOI: ${art.doi}` : `ISSN: ${art.issn || art.e_issn || 'S/D'}`,
        url: art.doi ? `https://doi.org/${art.doi.replace(/^https?:\/\/doi\.org\//i, '')}` : null,
        semaphore,
        blockers,
        warnings,
        checks: {
          isbnOrDoi: hasDoiOrEid,
          camlibroOrJournal: hasIssn,
          bongaOrDeposit: Boolean(art.doi),
          peerReview: true,
          fundingCredit: hasValidQuartile,
          affiliation: hasUnisimonAuthors,
        },
        manual: {
          peerReviewVerified: Boolean(manual?.peer_review_verified),
          legalDepositVerified: Boolean(manual?.legal_deposit_verified),
          fundingCreditVerified: Boolean(manual?.funding_credit_verified),
          affiliationVerified: Boolean(manual?.affiliation_verified),
          metrikReadyOverride: Boolean(manual?.metrik_ready_override),
          auditorNotes: manual?.auditor_notes || '',
          updatedBy: manual?.updated_by || null,
        },
      });
    }

    // Ordenar mostrando primero bloqueos y riesgos subsanables para acción inmediata
    const weight = { BLOQUEO_EXISTENCIA: 0, RIESGO_SUBSANABLE: 1, LISTO_METRIK: 2 };
    products.sort((a, b) => weight[a.semaphore as keyof typeof weight] - weight[b.semaphore as keyof typeof weight] || b.year - a.year);

    return NextResponse.json({
      totalEvaluated: products.length,
      readyCount: products.filter((p) => p.semaphore === 'LISTO_METRIK').length,
      warningCount: products.filter((p) => p.semaphore === 'RIESGO_SUBSANABLE').length,
      blockerCount: products.filter((p) => p.semaphore === 'BLOQUEO_EXISTENCIA').length,
      products,
    });
  } catch (err: any) {
    console.error('[GET /api/minciencias-audit] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error ejecutando auditoría Minciencias' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (!caller.active || !WRITE_ROLES.has(caller.role)) {
      return NextResponse.json({ error: 'Sin permisos para registrar validaciones de auditoría Minciencias.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const productKey = String(body.productKey || '').trim();
    const productKind = String(body.productKind || 'LIBRO').trim();
    if (!productKey) {
      return NextResponse.json({ error: 'Falta productKey' }, { status: 400 });
    }

    const payload = {
      product_key: productKey,
      product_kind: productKind,
      target_minciencias_tier: body.targetTier || null,
      peer_review_verified: Boolean(body.peerReviewVerified),
      legal_deposit_verified: Boolean(body.legalDepositVerified),
      funding_credit_verified: Boolean(body.fundingCreditVerified),
      affiliation_verified: Boolean(body.affiliationVerified),
      metrik_ready_override: Boolean(body.metrikReadyOverride),
      auditor_notes: String(body.auditorNotes || '').trim() || null,
      updated_by: caller.email,
      updated_at: new Date().toISOString(),
    };

    const { error } = await caller.admin
      .from('minciencias_product_audits')
      .upsert(payload, { onConflict: 'product_key' });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    invalidateServerCache();
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error('[POST /api/minciencias-audit] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error guardando auditoría Minciencias' }, { status: 500 });
  }
}
