import { NextRequest, NextResponse } from 'next/server';
import {
  getLiveScopusBenchmark,
  lookupArticleMetadataLive,
  lookupJournalMetadataLive,
  syncUnisimonJournalsLive,
  importScimagoCsvAndSync,
  getScimagoStatusSummary,
} from '@/lib/liveDataEngine';
import { searchBongaLive, syncBooksWithBongaLive } from '@/lib/bongaEngine';
import {
  loadOjsEditorialStatsStore,
  loadScientiGroupsMetaStore,
  syncAllOjsJournalsViaRestApi,
  syncScientiGroupsLive,
} from '@/lib/ojsAndScientiEngines';
import {
  loadGoogleScholarCloudStore,
  syncGoogleScholarJournalsLive,
} from '@/lib/googleScholarEngine';
import {
  auditCamlibroCollaboratorsLive,
  getCamlibroStatusSummary,
  getDataSyncHubStatus,
  importCamlibroCsvAndSync,
  importSelectedCamlibroWorks,
  listUnimportedCamlibroWorks,
  reconcileAllMissingCollaboratorsFromCamlibro,
  reconcileBookCollaboratorsWithCamlibro,
} from '@/lib/camlibroEngine';
import {
  isDimensionsConfigured,
  syncAllDimensionsModulesLive,
  syncAuditoriaWithDimensionsLive,
  syncBooksWithDimensionsLive,
  syncJournalsWithDimensionsLive,
} from '@/lib/dimensionsEngine';
import { syncInstitutionalPublicationsSdgsLive } from '@/lib/publicationsSdgEnricher';

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const action = searchParams.get('action') || 'scopus-benchmark';

    if (action === 'scopus-benchmark') {
      const force = searchParams.get('force') === 'true';
      const data = await getLiveScopusBenchmark(force);
      return NextResponse.json(data);
    }

    if (action === 'lookup-journal') {
      const query = searchParams.get('query') || '';
      const faculty = searchParams.get('faculty') || '';
      if (!query.trim()) {
        return NextResponse.json({ error: 'Debe indicar el ISSN o el nombre de la revista.' }, { status: 400 });
      }
      const result = await lookupJournalMetadataLive(query, { faculty });
      return NextResponse.json(result);
    }

    if (action === 'lookup-article') {
      const query = searchParams.get('query') || '';
      if (!query.trim()) {
        return NextResponse.json({ error: 'Debe indicar el DOI o el EID de Scopus.' }, { status: 400 });
      }
      const result = await lookupArticleMetadataLive(query);
      return NextResponse.json(result);
    }

    if (action === 'scimago-status') {
      const status = await getScimagoStatusSummary();
      return NextResponse.json(status);
    }

    if (action === 'search-bonga') {
      const query = searchParams.get('query') || '';
      const scope = (searchParams.get('scope') || 'all') as 'all' | 'books' | 'articles';
      if (!query.trim()) {
        return NextResponse.json({ error: 'Debe indicar título, ISBN o DOI a consultar en Bonga.' }, { status: 400 });
      }
      const bongaRes = await searchBongaLive(query, scope);
      return NextResponse.json(bongaRes);
    }

    if (action === 'ojs-editorial-stats') {
      const journalId = searchParams.get('journalId');
      const store = await loadOjsEditorialStatsStore();
      return NextResponse.json(journalId ? store[journalId] || null : store);
    }

    if (action === 'scienti-groups-meta') {
      const meta = await loadScientiGroupsMetaStore();
      return NextResponse.json(meta);
    }

    if (action === 'google-scholar-metrics') {
      const journalId = searchParams.get('journalId');
      const force = searchParams.get('force') === 'true';
      let store = !force ? await loadGoogleScholarCloudStore() : null;
      if (!store) {
        store = await syncGoogleScholarJournalsLive(force);
      }
      if (journalId) {
        return NextResponse.json({
          updatedAt: store.updatedAt,
          providerMode: store.providerMode,
          metrics: store.journals[journalId] || null,
        });
      }
      return NextResponse.json(store);
    }

    if (action === 'camlibro-status') {
      const status = await getCamlibroStatusSummary();
      return NextResponse.json(status);
    }

    if (action === 'sync-hub-status') {
      const hub = await getDataSyncHubStatus();
      return NextResponse.json(hub);
    }

    if (action === 'camlibro-collaborators-audit') {
      const audit = await auditCamlibroCollaboratorsLive();
      return NextResponse.json(audit);
    }

    if (action === 'camlibro-pending-works') {
      const pending = await listUnimportedCamlibroWorks();
      return NextResponse.json(pending);
    }

    if (action === 'dimensions-status') {
      return NextResponse.json({
        configured: isDimensionsConfigured(),
      });
    }

    return NextResponse.json({ error: `Acción no soportada: ${action}` }, { status: 400 });
  } catch (err: unknown) {
    console.error('[GET /api/live-sync] Error:', err);
    const msg = err instanceof Error ? err.message : 'Error interno en sincronización en vivo';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const isLocalAdmin = Boolean(
      process.env.ELSEVIER_API_KEY && req.headers.get('x-internal-sync') === process.env.ELSEVIER_API_KEY
    );
    if (!isLocalAdmin) {
      const { resolveServerCaller } = await import('@/lib/serverCallerAuth');
      const caller = await resolveServerCaller();
      if (!caller) {
        return NextResponse.json({ error: 'Sesión requerida para ejecutar sincronización.' }, { status: 401 });
      }
      if (!caller.active) {
        return NextResponse.json({ error: 'Cuenta inactiva.' }, { status: 403 });
      }
      const allowedSyncRoles = new Set([
        'admin',
        'vicerrector',
        'admin_ojs',
        'director',
        'coord_proyectos',
        'gestor_mentoria',
        'editor_libros',
        'editor_revista',
        'asistente',
        'editor_jefe',
      ]);
      if (!allowedSyncRoles.has(caller.role)) {
        return NextResponse.json(
          { error: 'Sin permisos para ejecutar sincronización o carga masiva.' },
          { status: 403 }
        );
      }
    }

    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const fd = await req.formData();
      const file = fd.get('file') as File | null;
      const source = String(fd.get('source') || '').toLowerCase();
      const yearRaw = fd.get('year') ? parseInt(String(fd.get('year')), 10) : undefined;
      if (!file) {
        return NextResponse.json({ error: 'Debe adjuntar el archivo CSV oficial.' }, { status: 400 });
      }
      const csvText = await file.text();
      const firstLine = csvText.slice(0, 200).replace(/^\uFEFF/, '');
      if (source === 'camlibro' || firstLine.startsWith('ISBN|')) {
        const importedCamlibro = await importCamlibroCsvAndSync(csvText);
        return NextResponse.json(importedCamlibro);
      }
      const imported = await importScimagoCsvAndSync(csvText, yearRaw);
      return NextResponse.json(imported);
    }

    const body = await req.json().catch(() => ({}));
    const action = body.action || 'scopus-benchmark';

    if (action === 'scopus-benchmark') {
      const data = await getLiveScopusBenchmark(true);
      return NextResponse.json(data);
    }

    if (action === 'sync-unisimon-journals') {
      const result = await syncUnisimonJournalsLive();
      return NextResponse.json(result);
    }

    if (action === 'sync-google-scholar') {
      const result = await syncGoogleScholarJournalsLive(true);
      return NextResponse.json(result);
    }

    if (action === 'sync-bonga-books') {
      const result = await syncBooksWithBongaLive(Number(body.maxPages) || 6);
      return NextResponse.json(result);
    }

    if (action === 'sync-dimensions' || action === 'sync_dimensions') {
      const scope = String(body.scope || 'all').toLowerCase();
      if (scope === 'journals') {
        const res = await syncJournalsWithDimensionsLive();
        return NextResponse.json({ ok: true, result: res, ...res });
      }
      if (scope === 'books') {
        const res = await syncBooksWithDimensionsLive();
        return NextResponse.json({ ok: true, result: res, ...res });
      }
      if (scope === 'auditoria') {
        const res = await syncAuditoriaWithDimensionsLive();
        return NextResponse.json({ ok: true, result: res, ...res });
      }
      const res = await syncAllDimensionsModulesLive();
      return NextResponse.json({ ok: true, result: res, ...res });
    }

    if (action === 'sync-publications-sdgs' || action === 'sync_publications_sdgs') {
      const res = await syncInstitutionalPublicationsSdgsLive();
      return NextResponse.json({ ok: true, result: res, ...res });
    }

    if (action === 'sync-ojs-rest') {
      const result = await syncAllOjsJournalsViaRestApi(Number(body.submissionsLimit) || 120, Number(body.viewsLimit) || 80);
      return NextResponse.json(result);
    }

    if (action === 'sync-scienti-groups') {
      const result = await syncScientiGroupsLive();
      return NextResponse.json(result);
    }

    if (action === 'reconcile-camlibro-book') {
      const result = await reconcileBookCollaboratorsWithCamlibro({
        bookId: String(body.bookId || ''),
        mode: body.mode,
        linkId: body.linkId ? String(body.linkId) : undefined,
      });
      return NextResponse.json(result);
    }

    if (action === 'reconcile-all-missing-camlibro') {
      const result = await reconcileAllMissingCollaboratorsFromCamlibro();
      return NextResponse.json(result);
    }

    if (action === 'import-selected-camlibro-works') {
      const workKeys = Array.isArray(body.workKeys) ? body.workKeys.map(String) : [];
      const result = await importSelectedCamlibroWorks(workKeys);
      return NextResponse.json(result);
    }

    if (action === 'sync-all-live-apis') {
      const scopus = await getLiveScopusBenchmark(true);
      const journals = await syncUnisimonJournalsLive(); // includes Google Scholar + Scopus Serial + Crossref + OJS REST
      const bonga = await syncBooksWithBongaLive(6);
      const scienti = await syncScientiGroupsLive();
      const dimensions = isDimensionsConfigured()
        ? await syncAllDimensionsModulesLive().catch(() => null)
        : null;
      return NextResponse.json({
        syncedAt: new Date().toISOString(),
        scopusDocs: scopus.totalAllActiveYears,
        journalsProcessed: journals.journalsProcessed,
        newArticles: journals.totalNewArticles,
        bongaNewBooks: bonga.newBooksInserted,
        bongaUpdatedBooks: bonga.updatedExistingCount,
        scientiGroups: scienti.totalScientiGroups,
        dimensionsJournals: dimensions?.journals.journalsUpdated ?? 0,
        dimensionsBooks: dimensions?.books.matchedBooksCount ?? 0,
      });
    }

    return NextResponse.json({ error: `Acción POST no soportada: ${action}` }, { status: 400 });
  } catch (err: unknown) {
    console.error('[POST /api/live-sync] Error:', err);
    const msg = err instanceof Error ? err.message : 'Error ejecutando sincronización en vivo';
    return NextResponse.json({ error: msg }, { status: 500 });
  } finally {
    const { invalidateServerCache } = await import('@/lib/fastModuleCache');
    invalidateServerCache();
  }
}
