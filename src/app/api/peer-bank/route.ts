import { NextRequest, NextResponse } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { fetchAllPgRows, normKey } from '@/lib/docentesRelationalEngine';

const READ_ROLES = new Set([
  'admin',
  'vicerrector',
  'director',
  'directora_metrik',
  'editor_libros',
  'editor_revista',
  'admin_ojs',
  'editor_jefe',
  'coord_proyectos',
  'asistente',
  'apoyo_metrik',
]);

const WRITE_ROLES = new Set(['admin', 'editor_libros', 'editor_revista', 'editor_jefe']);

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const admin = caller.admin;
    const profile = caller.profile;
    const effectiveRole = caller.role;

    if (!READ_ROLES.has(effectiveRole)) {
      return NextResponse.json({ error: 'Acceso restringido al equipo editorial de revistas y libros.' }, { status: 403 });
    }

    const [bankRows, bookRevRows, journalsRows, journalIdxRows, endogamyRows] = await Promise.all([
      fetchAllPgRows<any>(admin, 'peer_reviewers_bank', '*', { column: 'completed_reviews', ascending: false }),
      fetchAllPgRows<any>(
        admin,
        'book_peer_reviews',
        'id, book_id, reviewer_name, reviewer_institution, reviewer_email, reviewer_degree, reviewer_orcid, reviewer_country, sent_date, response_date, result'
      ),
      fetchAllPgRows<any>(admin, 'journals', 'id, name, type, h_index'),
      admin.from('journal_indexations').select('journal_id, indexer, category').eq('status', 'vigente').then((r) => r.data || []),
      fetchAllPgRows<any>(admin, 'journal_endogamy_audits', '*', { column: 'year', ascending: false }),
    ]);

    // Unify peer_reviewers_bank + distinct reviewers from book_peer_reviews
    const unifiedMap = new Map<string, any>();

    for (const r of bankRows) {
      const k = normKey(r.email || r.full_name);
      if (!k) continue;
      unifiedMap.set(k, {
        id: r.id,
        source: 'BANCO_CENTRAL',
        fullName: r.full_name,
        email: r.email || null,
        institution: r.institution,
        country: r.country || 'Colombia',
        highestDegree: r.highest_degree || 'Doctorado (PhD)',
        orcid: r.orcid || null,
        cvlacUrl: r.cvlac_url || null,
        specialtyArea: r.specialty_area || 'Multidisciplinar',
        scopes: Array.isArray(r.scopes) ? r.scopes : ['libros', 'revistas'],
        isExternalToUnisimon: Boolean(r.is_external_to_unisimon),
        completedReviews: Number(r.completed_reviews || 1),
        avgTurnaroundDays: Number(r.avg_turnaround_days || 18),
        status: r.status || 'activo',
      });
    }

    for (const br of bookRevRows) {
      if (!br.reviewer_name || !String(br.reviewer_name).trim()) continue;
      const k = normKey(br.reviewer_email || br.reviewer_name);
      if (!k) continue;
      const inst = br.reviewer_institution || 'Institución Externa';
      const isExternal = !/sim[oó]n bol[ií]var|unisimon/i.test(inst);

      let turnaround: number | null = null;
      if (br.sent_date && br.response_date) {
        const diff = Math.round(
          (new Date(br.response_date).getTime() - new Date(br.sent_date).getTime()) / 86400000
        );
        if (diff >= 0 && diff <= 365) turnaround = diff;
      }

      if (unifiedMap.has(k)) {
        const ex = unifiedMap.get(k)!;
        if (!ex.scopes.includes('libros')) ex.scopes.push('libros');
        if (ex.source !== 'BANCO_CENTRAL') {
          ex.completedReviews += 1;
        }
      } else {
        unifiedMap.set(k, {
          id: `book-rev-${br.id}`,
          source: 'HISTORICO_LIBROS',
          fullName: br.reviewer_name,
          email: br.reviewer_email || null,
          institution: inst,
          country: br.reviewer_country || 'Colombia',
          highestDegree: br.reviewer_degree || 'Doctorado (PhD)',
          orcid: br.reviewer_orcid || null,
          cvlacUrl: null,
          specialtyArea: 'Evaluación Editorial de Libros',
          scopes: ['libros'],
          isExternalToUnisimon: isExternal,
          completedReviews: 1,
          avgTurnaroundDays: turnaround ?? 21,
          status: 'activo',
        });
      }
    }

    const reviewers = Array.from(unifiedMap.values()).sort(
      (a, b) => b.completedReviews - a.completedReviews || a.fullName.localeCompare(b.fullName)
    );

    const journalMap = new Map<string, any>(journalsRows.map((j: any) => [j.id, j]));
    const scientificJournals = journalsRows.filter((j: any) => j.type === 'cientifica');

    const audits = endogamyRows
      .filter((a: any) => {
        if (effectiveRole === 'editor_jefe' && profile?.journal_id && a.journal_id !== profile.journal_id) {
          return false;
        }
        return true;
      })
      .map((a: any) => {
        const j = journalMap.get(a.journal_id);
        const jIdx = journalIdxRows.filter((i: any) => i.journal_id === a.journal_id);
        const bestScopus = jIdx
          .filter((i: any) => i.indexer === 'scopus')
          .sort((x: any, y: any) => String(x.category).localeCompare(String(y.category)))[0];
        const pubIdx = jIdx.find((i: any) => i.indexer === 'publindex');
        const total = Math.max(1, Number(a.total_articles || 1));
        const internal = Number(a.unisimon_internal_articles || 0);
        const intl = Number(a.international_articles || 0);
        const natExt = Number(a.national_external_articles || 0);
        const endogamyPct = Math.round((internal / total) * 1000) / 10;
        const internationalAuthorshipPct = Math.round((intl / total) * 1000) / 10;
        const externalAuthorshipPct = Math.round(((natExt + intl) / total) * 1000) / 10;

        // CSAB Scopus & Publindex thresholds:
        // Optimal: <= 15% internal Unisimón authorship; Warning: 15.1 - 20%; Critical: > 20%
        const semaphore: 'OPTIMO' | 'ALERTA' | 'CRITICO' =
          endogamyPct <= 15 && Number(a.external_reviewers_pct || 0) >= 80
            ? 'OPTIMO'
            : endogamyPct <= 20
              ? 'ALERTA'
              : 'CRITICO';

        return {
          id: a.id,
          journalId: a.journal_id,
          journalName: j?.name || 'Revista Científica',
          journalQuartile: bestScopus?.category || 'S/C',
          publindexCategory: pubIdx?.category || 'B',
          year: Number(a.year || 2026),
          issueLabel: a.issue_label,
          totalArticles: total,
          unisimonInternalArticles: internal,
          nationalExternalArticles: natExt,
          internationalArticles: intl,
          endogamyPct,
          externalAuthorshipPct,
          internationalAuthorshipPct,
          externalReviewersPct: Number(a.external_reviewers_pct || 100),
          internationalReviewersPct: Number(a.international_reviewers_pct || 50),
          semaphore,
          notes: a.notes || '',
          updatedAt: a.updated_at,
        };
      });

    const query = (new URL(req.url).searchParams.get('q') || '').trim().toLowerCase();
    const filteredReviewers = query
      ? reviewers.filter((r) =>
          `${r.fullName} ${r.institution} ${r.country} ${r.specialtyArea} ${r.orcid || ''}`
            .toLowerCase()
            .includes(query)
        )
      : reviewers;

    return NextResponse.json({
      canEdit: WRITE_ROLES.has(effectiveRole),
      kpis: {
        totalReviewers: reviewers.length,
        externalCount: reviewers.filter((r) => r.isExternalToUnisimon).length,
        internationalReviewersCount: reviewers.filter(
          (r) => r.country && !/^colombia$/i.test(String(r.country).trim())
        ).length,
        phdCount: reviewers.filter((r) => /phd|doctor/i.test(String(r.highestDegree))).length,
        journalsOptimalCount: audits.filter((a) => a.semaphore === 'OPTIMO').length,
        journalsRiskCount: audits.filter((a) => a.semaphore !== 'OPTIMO').length,
      },
      scientificJournals,
      reviewers: filteredReviewers,
      audits,
    });
  } catch (err: any) {
    console.error('[GET /api/peer-bank] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error consultando banco de pares' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const admin = caller.admin;
    const effectiveRole = caller.role;

    if (!WRITE_ROLES.has(effectiveRole)) {
      return NextResponse.json({ error: 'Sin permisos de edición en Banco de Pares y Endogamia.' }, { status: 403 });
    }

    const body = await req.json();
    const action = body.action;

    if (action === 'add_reviewer') {
      const inst = String(body.institution || '').trim();
      if (!body.fullName || !inst) {
        return NextResponse.json({ error: 'Nombre completo e institución son obligatorios.' }, { status: 400 });
      }
      const isExternal = !/sim[oó]n bol[ií]var|unisimon/i.test(inst);
      const { data, error } = await admin
        .from('peer_reviewers_bank')
        .insert({
          full_name: String(body.fullName).trim(),
          email: body.email ? String(body.email).trim() : null,
          institution: inst,
          country: String(body.country || 'Colombia').trim(),
          highest_degree: String(body.highestDegree || 'Doctorado (PhD)').trim(),
          orcid: body.orcid ? String(body.orcid).trim() : null,
          specialty_area: String(body.specialtyArea || 'Multidisciplinar').trim(),
          scopes: Array.isArray(body.scopes) && body.scopes.length > 0 ? body.scopes : ['libros', 'revistas'],
          is_external_to_unisimon: isExternal,
          completed_reviews: Number(body.completedReviews || 1),
          avg_turnaround_days: Number(body.avgTurnaroundDays || 18),
          notes: body.notes || null,
        })
        .select('*')
        .single();
      if (error) throw error;
      return NextResponse.json({ ok: true, reviewer: data });
    }

    if (action === 'upsert_endogamy_audit') {
      if (!body.journalId || !body.issueLabel) {
        return NextResponse.json({ error: 'Revista y etiqueta de fascículo son obligatorios.' }, { status: 400 });
      }
      const internal = Math.max(0, Number(body.unisimonInternalArticles || 0));
      const natExt = Math.max(0, Number(body.nationalExternalArticles || 0));
      const intl = Math.max(0, Number(body.internationalArticles || 0));
      const total = Math.max(1, internal + natExt + intl);

      const { data, error } = await admin
        .from('journal_endogamy_audits')
        .upsert(
          {
            journal_id: body.journalId,
            year: Number(body.year || new Date().getFullYear()),
            issue_label: String(body.issueLabel).trim(),
            total_articles: total,
            unisimon_internal_articles: internal,
            national_external_articles: natExt,
            international_articles: intl,
            external_reviewers_pct: Number(body.externalReviewersPct ?? 100),
            international_reviewers_pct: Number(body.internationalReviewersPct ?? 55),
            notes: body.notes || null,
            updated_by: caller.email || caller.user.id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'journal_id,year,issue_label' }
        )
        .select('*')
        .single();
      if (error) throw error;
      return NextResponse.json({ ok: true, audit: data });
    }

    return NextResponse.json({ error: 'Acción desconocida' }, { status: 400 });
  } catch (err: any) {
    console.error('[POST /api/peer-bank] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error guardando registro' }, { status: 500 });
  }
}
