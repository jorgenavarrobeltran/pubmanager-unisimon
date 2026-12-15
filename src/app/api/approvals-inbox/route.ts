import { NextRequest, NextResponse } from 'next/server';
import { resolveServerCaller } from '@/lib/serverCallerAuth';
import { loadArticlesStore, saveArticlesStore } from '@/lib/articlesCloudStore';
import { fetchAllPgRows } from '@/lib/docentesRelationalEngine';
import { recomputeArticleCosts } from '@/lib/articlesTypesAndConstants';
import { emitInstitutionalNotification } from '@/lib/notificationsEngine';
import { invalidateServerCache } from '@/lib/fastModuleCache';
import { evaluateBatchApprovalJournalShield } from '@/lib/journalLossShield';
import { recomputeResearcherUnisimonMetricsFromDb } from '@/lib/unisimonProductionVerifier';

const ALLOWED_INBOX_ROLES = new Set([
  'admin',
  'vicerrector',
  'director',
  'gestor_firmas',
  'editor_libros',
]);

type ApprovalItemKind =
  | 'ENAGO_VOBO_DIRECCION'
  | 'APC_PROYECTOS'
  | 'APC_VOBO_DIRECCION'
  | 'APC_AUTH_VICERRECTORIA'
  | 'CERT_EN_FIRMA'
  | 'CURACION_OBRA_DOCENTE';

function canActOnKind(role: string, email: string, kind: ApprovalItemKind): boolean {
  const cleanMail = (email || '').toLowerCase().trim();
  if (kind === 'CURACION_OBRA_DOCENTE') {
    return role === 'admin' || cleanMail === 'jorge.navarro@unisimon.edu.co';
  }
  if (role === 'admin') return true;
  if (kind === 'ENAGO_VOBO_DIRECCION' || kind === 'APC_VOBO_DIRECCION') {
    return cleanMail === 'nataly.galan@unisimon.edu.co';
  }
  if (kind === 'APC_PROYECTOS') {
    return role === 'coord_proyectos';
  }
  if (kind === 'APC_AUTH_VICERRECTORIA') {
    return (
      role === 'vicerrector' ||
      role === 'gestor_firmas' ||
      cleanMail === 'luis.ortizo@unisimon.edu.co'
    );
  }
  if (kind === 'CERT_EN_FIRMA') {
    return (
      role === 'vicerrector' ||
      role === 'gestor_firmas' ||
      role === 'editor_libros' ||
      cleanMail === 'luis.ortizo@unisimon.edu.co'
    );
  }
  return false;
}

function normAlphaNum(s?: string | null): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export async function GET(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (!ALLOWED_INBOX_ROLES.has(caller.role)) {
      return NextResponse.json({ error: 'Sin acceso a bandeja ejecutiva de aprobaciones.' }, { status: 403 });
    }

    const url = new URL(req.url);
    const onlySummary = url.searchParams.get('summary') === '1';

    const [articlesStore, certs] = await Promise.all([
      loadArticlesStore(),
      fetchAllPgRows<any>(
        caller.admin,
        'certificates',
        'id, consecutive_number, certificate_type, recipient_name, recipient_cedula, title_reference, description, editorial_type, file_url, generated_data, requester_name, requester_email, status, issue_date, created_at',
        { column: 'consecutive_number', ascending: false }
      ),
    ]);

    const callerEmailLower = caller.email.toLowerCase().trim();
    const isJorgeExclusiveAdmin =
      caller.role === 'admin' || callerEmailLower === 'jorge.navarro@unisimon.edu.co';
    const isNatalyDirector = callerEmailLower === 'nataly.galan@unisimon.edu.co';
    if (caller.role === 'director' && !isNatalyDirector) {
      return NextResponse.json({ error: 'Bandeja rápida de VoBo habilitada para Dirección de Investigación.' }, { status: 403 });
    }

    const items: any[] = [];
    const allArticles = articlesStore.articles || [];

    const buildFallbackMentorSheet = (art: any, serviceKind: 'TRADUCCION' | 'APC') => {
      const saved =
        serviceKind === 'TRADUCCION'
          ? art.translationService?.mentorSheet
          : art.apcService?.mentorSheet;
      const sameAuthor = allArticles.filter(
        (other: any) =>
          other.id !== art.id &&
          ((art.docId && other.docId === art.docId) ||
            (art.authorEmail && other.authorEmail.toLowerCase() === art.authorEmail.toLowerCase()))
      );
      const prevTrans = sameAuthor.filter((o: any) => o.translationService?.active && o.translationService.status !== 'RECHAZADA_DIRECCION').length;
      const prevApc = sameAuthor.filter((o: any) => o.apcService?.active && o.apcService.status !== 'RECHAZADO').length;

      return {
        mincienciasCategory: saved?.mincienciasCategory || art.mincienciasCategory || 'Por verificar',
        groupNameVerified: saved?.groupNameVerified || art.groupName || 'Por verificar',
        groupCategory: saved?.groupCategory || 'Reconocido',
        cvlacGruplacLinked: saved?.cvlacGruplacLinked || 'Sí',
        priorSupportsSummary:
          saved?.priorSupportsSummary || `${prevTrans} traducción(es) ENAGO y ${prevApc} apoyo(s) APC en ventanilla`,
        correspondingAuthorUsb: saved?.correspondingAuthorUsb || (art.correspondingAuthorIsUSB ? 'Sí' : 'No'),
        institutionalAffiliationOk: saved?.institutionalAffiliationOk || 'Sí',
        verifiedJournal: saved?.verifiedJournal || art.journalName || 'Por definir',
        verifiedIssn: saved?.verifiedIssn || art.issn || 'Por verificar',
        verifiedPublisher:
          saved?.verifiedPublisher || art.apcService?.beneficiaryPublisher || art.publisher || 'Por verificar',
        scopusCoverageStatus: saved?.scopusCoverageStatus || (art.journalActiveCoverage ? 'Vigente Activa' : 'En revisión'),
        quartileScopus: saved?.quartileScopus || art.quartile || 'S/C',
        quartileWosOrPublindex: saved?.quartileWosOrPublindex || art.indexing || 'N/A',
        openAccessModality:
          saved?.openAccessModality || (art.isOpenAccess ? 'Open Access Gold' : 'Híbrida / Vía Verde Bonga'),
        predatoryVerdict:
          saved?.predatoryVerdict ||
          (art.predatoryCheck?.verdict === 'IDONEA'
            ? 'Idónea'
            : art.predatoryCheck?.verdict === 'NO_IDONEA'
              ? 'No idónea'
              : 'Verificada por mentor'),
        similarityPctVerified:
          saved?.similarityPctVerified !== undefined && saved?.similarityPctVerified !== null
            ? saved.similarityPctVerified
            : art.similarityService?.latestPercentage ?? null,
        paymentSourceLabel:
          saved?.paymentSourceLabel ||
          (serviceKind === 'TRADUCCION'
            ? 'Paquete Prepagado ENAGO (INQ → VoBo → UNISIL)'
            : 'Bolsa Institucional Pagos APC'),
        mentorRecommendation: saved?.mentorRecommendation || 'Cumple lineamientos — Se recomienda aprobar',
        mentorNotesForDirector:
          saved?.mentorNotesForDirector ||
          (serviceKind === 'APC' ? art.apcService?.publicationsReview?.comments : undefined) ||
          '',
        completedBy: saved?.completedBy || art.translationService?.quotedBy || art.assignedProfessionalName || '',
        completedByEmail: saved?.completedByEmail || art.assignedProfessionalEmail || '',
        completedAt: saved?.completedAt || art.translationService?.quotedAt || art.updatedAt,
      };
    };

    for (const art of allArticles) {
      if (art.translationService?.active && art.translationService.status === 'PENDIENTE_VOBO_DIRECCION') {
        const kind: ApprovalItemKind = 'ENAGO_VOBO_DIRECCION';
        const supports: Array<{ label: string; url: string }> = [];
        if (art.translationService.quoteFileUrl) {
          supports.push({ label: art.translationService.quoteFileName || 'Cotización ENAGO (INQ)', url: art.translationService.quoteFileUrl });
        }
        if (art.translationService.manuscriptUrl) {
          supports.push({ label: art.translationService.manuscriptName || 'Manuscrito Original', url: art.translationService.manuscriptUrl });
        }
        if (art.similarityService?.attempts?.length) {
          const lastSim = art.similarityService.attempts[art.similarityService.attempts.length - 1];
          if (lastSim?.reportPdfUrl) supports.push({ label: 'Informe Compilatio PDF', url: lastSim.reportPdfUrl });
        }
        const mentorSheet = buildFallbackMentorSheet(art, 'TRADUCCION');
        items.push({
          uid: `enago:${art.id}`,
          id: art.id,
          kind,
          kindLabel: 'VoBo Dirección · Cotización ENAGO (INQ)',
          code: art.articleCode,
          secondaryCode: art.translationService.inquiryCode || null,
          title: art.title,
          authorName: art.authorName,
          recipientCedula: art.docId || null,
          authorEmail: art.authorEmail || null,
          campus: art.campus || null,
          program: art.program || null,
          faculty: art.faculty,
          journalOrPublisher: art.journalName,
          journalTitle: art.journalName || mentorSheet.verifiedJournal || null,
          issn:
            art.issn ||
            (mentorSheet.verifiedIssn && mentorSheet.verifiedIssn !== 'Por verificar'
              ? mentorSheet.verifiedIssn
              : null),
          journalUrl: art.journalUrl || null,
          journalShield: null,
          quartile: art.quartile,
          serviceDetail: `${art.translationService.serviceType || 'Traducción + Edición'}${art.translationService.wordCount ? ` · ${Number(art.translationService.wordCount).toLocaleString('es-CO')} palabras` : ''}`,
          quotedAmountUSD: art.translationService.quotedAmountUSD || null,
          amountLabel: art.translationService.quotedAmountUSD ? `USD $${art.translationService.quotedAmountUSD.toLocaleString('en-US')}` : 'Por cotizar',
          requestedAt: art.translationService.quotedAt || art.updatedAt || art.createdAt,
          assignedMentorName: art.assignedProfessionalName,
          canApprove: canActOnKind(caller.role, caller.email, kind),
          mentorSheet,
          supports,
          policyAlerts: art.translationService.policyAlerts || [],
        });
      }

      if (art.apcService?.active) {
        let kind: ApprovalItemKind | null = null;
        let kindLabel = '';
        if (art.apcService.status === 'EN_REVISION_PROYECTOS' && !isNatalyDirector) {
          kind = 'APC_PROYECTOS';
          kindLabel = 'Verificación Proyectos · Factura APC';
        } else if (art.apcService.status === 'PENDIENTE_VOBO_DIRECCION') {
          kind = 'APC_VOBO_DIRECCION';
          kindLabel = 'VoBo Dirección · Pago APC';
        } else if (art.apcService.status === 'PENDIENTE_AUTORIZACION_VICERRECTORIA' && !isNatalyDirector) {
          kind = 'APC_AUTH_VICERRECTORIA';
          kindLabel = 'Autorización Vicerrectoría · Pago APC';
        }

        if (kind) {
          const supports: Array<{ label: string; url: string }> = [];
          const apcAny = art.apcService as any;
          if (apcAny.invoiceFileUrl) supports.push({ label: apcAny.invoiceFileName || 'Factura Editorial APC', url: apcAny.invoiceFileUrl });
          if (apcAny.acceptanceLetterUrl) supports.push({ label: 'Carta de Aceptación', url: apcAny.acceptanceLetterUrl });
          if (apcAny.pg01TransferFileUrl) supports.push({ label: 'Formato PG01 / Transferencia', url: apcAny.pg01TransferFileUrl });
          if (apcAny.bankCertUrl) supports.push({ label: 'Soporte Bancario / SWIFT', url: apcAny.bankCertUrl });
          if (art.similarityService?.attempts?.length) {
            const lastSim = art.similarityService.attempts[art.similarityService.attempts.length - 1];
            if (lastSim?.reportPdfUrl) supports.push({ label: 'Informe Compilatio PDF', url: lastSim.reportPdfUrl });
          }

          const amt = art.apcService.paidAmountCOP
            ? `$${Number(art.apcService.paidAmountCOP).toLocaleString('es-CO')} COP`
            : art.apcService.invoiceAmountOriginal
              ? `${art.apcService.invoiceAmountOriginal} ${art.apcService.currency || 'USD'}`
              : 'Monto en factura';

          const mentorSheet = buildFallbackMentorSheet(art, 'APC');
          items.push({
            uid: `apc:${art.id}:${kind}`,
            id: art.id,
            kind,
            kindLabel,
            code: art.articleCode,
            secondaryCode: art.apcService.invoiceNumber || null,
            title: art.title,
            authorName: art.authorName,
            recipientCedula: art.docId || null,
            authorEmail: art.authorEmail || null,
            campus: art.campus || null,
            program: art.program || null,
            faculty: art.faculty,
            journalOrPublisher: art.apcService.beneficiaryPublisher || art.journalName,
            journalTitle: art.journalName || mentorSheet.verifiedJournal || null,
            issn:
              art.issn ||
              (mentorSheet.verifiedIssn && mentorSheet.verifiedIssn !== 'Por verificar'
                ? mentorSheet.verifiedIssn
                : null),
            journalUrl: art.journalUrl || null,
            journalShield: null,
            quartile: art.quartile,
            serviceDetail: `Pago APC · Factura ${art.apcService.invoiceNumber || 'S/N'}${art.apcService.projectsReview?.bankVerified ? ' · Banco verificado por Proyectos' : ''}`,
            amountLabel: amt,
            requestedAt: art.updatedAt || art.createdAt,
            assignedMentorName: art.assignedProfessionalName,
            canApprove: canActOnKind(caller.role, caller.email, kind),
            mentorSheet,
            projectsReview: art.apcService.projectsReview || null,
            supports,
            policyAlerts: art.apcService.policyAlerts || [],
          });
        }
      }
    }

    const pendingCerts = isNatalyDirector ? [] : certs.filter((c: any) => c.status === 'en_firma' || c.status === 'generado');
    for (const c of pendingCerts) {
      const gd = c.generated_data || {};
      const supports: Array<{ label: string; url: string }> = [];
      if (gd.projected_docx_url) {
        supports.push({ label: gd.projected_docx_name || 'Certificado Proyectado', url: gd.projected_docx_url });
      }
      if (Array.isArray(gd.support_files)) {
        for (const sf of gd.support_files) {
          if (sf?.url) supports.push({ label: sf.label || 'Soporte Adjunto PDF', url: sf.url });
        }
      }
      if (c.file_url) {
        supports.push({ label: 'Documento Actual', url: c.file_url });
      }

      const kind: ApprovalItemKind = 'CERT_EN_FIRMA';
      items.push({
        uid: `cert:${c.id}`,
        id: c.id,
        kind,
        kindLabel: c.status === 'en_firma' ? 'Firma Vicerrectoría · Certificado' : 'Proyectado · Pasar a Firma',
        certStatus: c.status,
        consecutiveNumber: c.consecutive_number,
        code: gd.tracking_code || `CERT-${c.consecutive_number}`,
        secondaryCode: gd.verification_code || `#${c.consecutive_number}`,
        title: c.title_reference || c.description || 'Certificado Bibliográfico',
        authorName: c.recipient_name,
        recipientCedula: c.recipient_cedula,
        faculty: gd.facultad || (c.editorial_type === 'sello_propio' ? 'Sello Editorial Unisimón' : 'Editorial Externa'),
        journalOrPublisher: gd.editorial || (c.editorial_type === 'sello_propio' ? 'Ediciones Unisimón' : 'Editorial Externa'),
        quartile: null,
        amountLabel: `Consecutivo #${c.consecutive_number}`,
        requestedAt: c.created_at,
        canApprove: canActOnKind(caller.role, caller.email, kind),
        supports,
        policyAlerts: [],
      });
    }

    /* ----------------------------------------------------------------------
     * CURADURÍA «NO ES MÍA» DE PRODUCCIÓN DOCENTE (EXCLUSIVO JORGE NAVARRO)
     * ---------------------------------------------------------------------- */
    if (isJorgeExclusiveAdmin) {
      const { data: pendingCurations } = await caller.admin
        .from('researcher_production_curation')
        .select('id, researcher_id, doc_id, item_kind, item_key, item_title, reason, decided_by_email, updated_at')
        .eq('decision', 'PENDING_EXCLUSION')
        .order('updated_at', { ascending: false });

      if (pendingCurations && pendingCurations.length > 0) {
        const docIds = Array.from(
          new Set(
            pendingCurations
              .map((c: { doc_id?: string | null }) => String(c.doc_id || '').trim())
              .filter(Boolean)
          )
        );
        const [{ data: researchersList }, { data: worksList }] = await Promise.all([
          caller.admin
            .from('researchers')
            .select('id, doc_id, name, email, faculty, campus')
            .in('doc_id', docIds),
          caller.admin
            .from('researcher_verified_works')
            .select('doc_id, work_key, doi, eid, external_url, journal_or_server, pub_year')
            .in('doc_id', docIds),
        ]);

        const resByDoc = new Map<
          string,
          { id: string; doc_id: string | null; name: string | null; email: string | null; faculty: string | null; campus: string | null }
        >();
        for (const r of researchersList || []) {
          if (r.doc_id) resByDoc.set(String(r.doc_id).trim(), r);
        }
        const workByDocKey = new Map<
          string,
          { doc_id: string | null; work_key: string | null; doi: string | null; eid: string | null; external_url: string | null; journal_or_server: string | null; pub_year: number | null }
        >();
        for (const w of worksList || []) {
          if (w.doc_id && w.work_key) {
            workByDocKey.set(`${String(w.doc_id).trim()}:${String(w.work_key)}`, w);
          }
        }

        const kindFriendly: Record<string, string> = {
          scopus: 'Artículo Scopus',
          preprint: 'Preprint',
          non_scopus: 'Obra OpenAlex / Regional',
          book: 'Libro / Capítulo',
        };

        for (const cur of pendingCurations) {
          const cleanDoc = String(cur.doc_id || '').trim();
          const resRow = resByDoc.get(cleanDoc);
          const workRow = workByDocKey.get(`${cleanDoc}:${String(cur.item_key)}`);
          const supports: Array<{ label: string; url: string }> = [
            {
              label: 'Inspeccionar Ficha 360° del Docente',
              url: `/mi-panel?inspectDocId=${encodeURIComponent(cleanDoc)}`,
            },
          ];
          const extUrl =
            workRow?.external_url ||
            (workRow?.doi ? `https://doi.org/${workRow.doi}` : '');
          if (extUrl) {
            supports.push({
              label: 'Abrir Publicación Original (DOI / Scopus)',
              url: extUrl,
            });
          }

          const friendlyKind = kindFriendly[String(cur.item_kind)] || String(cur.item_kind).toUpperCase();

          items.push({
            uid: `cur_${cur.id}`,
            id: cur.id,
            kind: 'CURACION_OBRA_DOCENTE' as ApprovalItemKind,
            kindLabel: 'Validar «No es mía» · Producción Docente',
            code: `CC ${cleanDoc}`,
            secondaryCode: friendlyKind,
            title: cur.item_title || cur.item_key,
            authorName: resRow?.name || `Investigador CC ${cleanDoc}`,
            faculty: resRow?.faculty || 'Universidad Simón Bolívar',
            journalOrPublisher:
              workRow?.journal_or_server ||
              (workRow?.pub_year ? `${friendlyKind} (${workRow.pub_year})` : friendlyKind),
            quartile: null,
            amountLabel: 'Validar Autoría',
            requestedAt: cur.updated_at,
            canApprove: true,
            supports,
            policyAlerts: [
              cur.reason
                ? `Motivo reportado por el docente: ${cur.reason}`
                : 'El investigador reportó que esta obra no le pertenece (posible homonimia).',
            ],
          });
        }
      }
    }

    const totalMyPending = items.filter((i) => i.canApprove).length;
    if (onlySummary) {
      return NextResponse.json({
        totalAllPending: items.length,
        totalMyPending,
        certsEnFirmaCount: certs.filter((c: any) => c.status === 'en_firma').length,
      });
    }

    const articleApprovalItems = items.filter(
      (it) => it.kind !== 'CERT_EN_FIRMA' && it.kind !== 'CURACION_OBRA_DOCENTE'
    );
    if (articleApprovalItems.length > 0) {
      const shieldMap = await evaluateBatchApprovalJournalShield(
        caller.admin,
        articleApprovalItems.map((it) => ({
          key: it.uid,
          issn: it.issn,
          journalName: it.journalTitle,
          journalUrl: it.journalUrl,
          faculty: it.faculty,
          service: it.kind === 'ENAGO_VOBO_DIRECCION' ? 'traduccion' : 'apc',
        }))
      );
      for (const it of articleApprovalItems) {
        it.journalShield = shieldMap.get(it.uid) || null;
      }
    }

    // Candidate certificates for Bulk Drag & Drop Signed PDF Matcher
    const signableCertificates = certs
      .filter((c: any) => ['en_firma', 'generado', 'solicitado', 'expedido'].includes(c.status))
      .map((c: any) => ({
        id: c.id,
        consecutiveNumber: c.consecutive_number,
        trackingCode: c.generated_data?.tracking_code || null,
        verificationCode: c.generated_data?.verification_code || null,
        recipientName: c.recipient_name,
        recipientCedula: c.recipient_cedula,
        titleReference: c.title_reference,
        requesterEmail: c.requester_email,
        status: c.status,
      }));

    return NextResponse.json({
      callerRole: caller.role,
      totalAllPending: items.length,
      totalMyPending,
      items,
      signableCertificates,
    });
  } catch (err: any) {
    console.error('[GET /api/approvals-inbox] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error consultando bandeja de aprobaciones' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await resolveServerCaller();
    if (!caller) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (!ALLOWED_INBOX_ROLES.has(caller.role)) {
      return NextResponse.json({ error: 'Sin permisos de aprobación.' }, { status: 403 });
    }

    const admin = caller.admin;
    const callerName = caller.profile?.full_name || (caller.user.user_metadata?.full_name as string) || caller.email;
    const contentType = req.headers.get('content-type') || '';

    /* ============================================================================
     * MODO A: CARGA MASIVA INTELIGENTE DRAG & DROP DE CERTIFICADOS FIRMADOS (PDF)
     * ============================================================================ */
    if (contentType.includes('multipart/form-data')) {
      if (!['admin', 'gestor_firmas', 'editor_libros'].includes(caller.role)) {
        return NextResponse.json({ error: 'Sin permisos para publicar certificados firmados.' }, { status: 403 });
      }

      const form = await req.formData();
      const files = form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
      if (files.length === 0) {
        return NextResponse.json({ error: 'Debes adjuntar al menos un archivo PDF firmado.' }, { status: 400 });
      }

      const certs = await fetchAllPgRows<any>(
        admin,
        'certificates',
        'id, consecutive_number, recipient_name, recipient_cedula, title_reference, requester_email, status, generated_data'
      );

      const certById = new Map<string, any>(certs.map((c) => [c.id, c]));
      const results: Array<{
        fileName: string;
        matched: boolean;
        certId?: string;
        consecutiveNumber?: number;
        recipientName?: string;
        publicUrl?: string;
        error?: string;
      }> = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const explicitCertId = String(form.get(`cert_id_${i}`) || '').trim();
        let targetCert: any = explicitCertId ? certById.get(explicitCertId) : null;

        if (!targetCert) {
          const baseName = file.name.replace(/\.[^.]+$/, '');
          const upperName = baseName.toUpperCase();

          // 1. Match by USB-YYYY-XXXXXX verification code or CERT-YYYY-XXXX tracking code
          targetCert = certs.find((c) => {
            const vCode = String(c.generated_data?.verification_code || '').toUpperCase();
            const tCode = String(c.generated_data?.tracking_code || '').toUpperCase();
            return (vCode && upperName.includes(vCode)) || (tCode && upperName.includes(tCode));
          });

          // 2. Match by leading or explicit consecutive number (e.g., "45-Certificado...", "CERT_45", "Nro 45")
          if (!targetCert) {
            const numMatch =
              baseName.match(/^(?:cert(?:ificado)?[-_\s#]*)?0*(\d{1,5})(?:\b|[-_])/i) ||
              baseName.match(/(?:nro|consecutivo|#)[-_\s]*0*(\d{1,5})\b/i);
            if (numMatch) {
              const num = parseInt(numMatch[1], 10);
              targetCert = certs.find((c) => Number(c.consecutive_number) === num);
            }
          }

          // 3. Match by recipient cedula or normalized full name among pending signature certificates
          if (!targetCert) {
            const normFile = normAlphaNum(baseName);
            const digitsInFile = baseName.replace(/\D/g, '');
            const pendingPool = certs.filter((c) => ['en_firma', 'generado', 'solicitado'].includes(c.status));
            targetCert = pendingPool.find((c) => {
              const ced = String(c.recipient_cedula || '').replace(/\D/g, '');
              if (ced.length >= 6 && digitsInFile.includes(ced)) return true;
              const recNorm = normAlphaNum(c.recipient_name);
              return recNorm.length >= 8 && normFile.includes(recNorm);
            });
          }
        }

        if (!targetCert) {
          results.push({
            fileName: file.name,
            matched: false,
            error: 'No se encontró coincidencia automática por código, consecutivo o cédula/autor.',
          });
          continue;
        }

        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const storagePath = `signed/${new Date().getFullYear()}/${targetCert.id}_${Date.now()}_${safeName}`;
        const buf = Buffer.from(await file.arrayBuffer());

        const { error: upErr } = await admin.storage
          .from('certificates_files')
          .upload(storagePath, buf, {
            contentType: file.type || 'application/pdf',
            upsert: true,
          });

        if (upErr) {
          results.push({ fileName: file.name, matched: true, certId: targetCert.id, error: upErr.message });
          continue;
        }

        const { data: pub } = admin.storage.from('certificates_files').getPublicUrl(storagePath);
        const publicUrl = pub.publicUrl;
        const nextGd = {
          ...(targetCert.generated_data || {}),
          workflow_status: 'firmado',
          signed_by_user: caller.email,
          signed_at: new Date().toISOString(),
          signed_file_name: file.name,
          bulk_uploaded: true,
        };

        const { error: dbErr } = await admin
          .from('certificates')
          .update({
            file_url: publicUrl,
            storage_path: storagePath,
            status: 'expedido',
            issue_date: new Date().toISOString().slice(0, 10),
            generated_data: nextGd,
          })
          .eq('id', targetCert.id);

        if (dbErr) {
          results.push({ fileName: file.name, matched: true, certId: targetCert.id, error: dbErr.message });
          continue;
        }

        await emitInstitutionalNotification({
          recipientEmail: targetCert.requester_email || null,
          recipientRole: 'editor_libros',
          category: 'certificados',
          severity: 'success',
          title: `📜 Certificado Firmado Disponible (#${targetCert.consecutive_number})`,
          message: `El certificado de "${targetCert.title_reference || targetCert.recipient_name}" fue firmado y cargado en lote. Ya está listo para descarga con verificación QR.`,
          actionUrl: '/solicitar-certificado',
          entityCode: `CERT-${targetCert.consecutive_number}`,
          actorName: callerName,
          actorEmail: caller.email,
        });

        results.push({
          fileName: file.name,
          matched: true,
          certId: targetCert.id,
          consecutiveNumber: targetCert.consecutive_number,
          recipientName: targetCert.recipient_name,
          publicUrl,
        });
      }

      invalidateServerCache();
      return NextResponse.json({
        ok: true,
        totalFiles: files.length,
        publishedCount: results.filter((r) => r.matched && !r.error).length,
        unmatchedCount: results.filter((r) => !r.matched).length,
        results,
      });
    }

    /* ============================================================================
     * MODO B: APROBACIÓN / VOBO / PASE A FIRMA EN LOTE (1 CLIC)
     * ============================================================================ */
    const body = await req.json().catch(() => ({}));
    if (body.action !== 'batch_decide' || !Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json({ error: 'Solicitud de lote inválida.' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const store = await loadArticlesStore(true);
    let articlesModified = false;
    let processedCount = 0;

    for (const dec of body.items) {
      const kind = dec.kind as ApprovalItemKind;
      const id = String(dec.id || '').trim();
      const approved = Boolean(dec.approved);
      const comments = String(dec.comments || (approved ? 'Aprobado en Bandeja Ejecutiva Unificada.' : 'No aprobado / devuelto para revisión.')).trim();

      if (!id || !canActOnKind(caller.role, caller.email, kind)) continue;

      if (kind === 'CURACION_OBRA_DOCENTE') {
        const { data: curRow } = await admin
          .from('researcher_production_curation')
          .select('id, researcher_id, doc_id, item_kind, item_key, item_title, reason')
          .eq('id', id)
          .maybeSingle();
        if (!curRow) continue;

        const cleanDoc = String(curRow.doc_id || '').trim();
        const { data: docente } = curRow.researcher_id
          ? await admin
              .from('researchers')
              .select('id, doc_id, name, email, books_snapshot')
              .eq('id', curRow.researcher_id)
              .maybeSingle()
          : await admin
              .from('researchers')
              .select('id, doc_id, name, email, books_snapshot')
              .eq('doc_id', cleanDoc)
              .maybeSingle();

        if (approved) {
          await admin
            .from('researcher_production_curation')
            .update({
              decision: 'EXCLUDED',
              decided_by_email: caller.email,
              updated_at: nowIso,
            })
            .eq('id', id);

          if (
            curRow.item_kind === 'book' &&
            docente?.books_snapshot?.items
          ) {
            const filteredBooks = (
              (docente.books_snapshot.items as Array<Record<string, unknown>>) || []
            ).filter(
              (b) =>
                String(b.bookId || b.isbn || b.title) !== curRow.item_key &&
                b.title !== curRow.item_title
            );
            await admin
              .from('researchers')
              .update({
                books_snapshot: {
                  ...docente.books_snapshot,
                  count: filteredBooks.length,
                  items: filteredBooks,
                },
                updated_at: nowIso,
              })
              .eq('id', docente.id);
          } else if (curRow.item_kind !== 'book' && docente) {
            await recomputeResearcherUnisimonMetricsFromDb({
              admin,
              researcherId: docente.id,
              docId: cleanDoc,
            }).catch(() => {});
          }

          if (docente?.email) {
            await emitInstitutionalNotification({
              recipientEmail: docente.email,
              category: 'sistema',
              severity: 'info',
              title: 'Solicitud «No es mía» aprobada por Administración',
              message: `El Departamento de Publicaciones validó tu reporte y desvinculó "${curRow.item_title || curRow.item_key}" de tu ficha personal.`,
              actionUrl: '/mi-panel',
              entityCode: `CC-${cleanDoc}`,
              actorName: callerName,
              actorEmail: caller.email,
              sendEmail: false,
            }).catch(() => {});
          }
        } else {
          await admin
            .from('researcher_production_curation')
            .update({
              decision: 'CONFIRMED',
              decided_by_email: caller.email,
              updated_at: nowIso,
            })
            .eq('id', id);

          if (curRow.item_kind !== 'book') {
            await admin
              .from('researcher_verified_works')
              .update({ confidence_status: 'CONFIRMED_AUTO', updated_at: nowIso })
              .eq('doc_id', cleanDoc)
              .eq('work_key', curRow.item_key);
          }

          if (docente?.email) {
            await emitInstitutionalNotification({
              recipientEmail: docente.email,
              category: 'sistema',
              severity: 'warning',
              title: 'Reporte «No es mía» revisado — Obra conservada en tu perfil',
              message: `Tras validación del Departamento de Publicaciones, la obra "${curRow.item_title || curRow.item_key}" permanece vinculada a tu ficha científica. ${comments}`,
              actionUrl: '/mi-panel',
              entityCode: `CC-${cleanDoc}`,
              actorName: callerName,
              actorEmail: caller.email,
              sendEmail: false,
            }).catch(() => {});
          }
        }

        processedCount++;
        continue;
      }

      if (kind === 'CERT_EN_FIRMA') {
        const { data: cert } = await admin
          .from('certificates')
          .select('id, status, consecutive_number, recipient_name, title_reference, generated_data')
          .eq('id', id)
          .maybeSingle();
        if (!cert) continue;

        if (approved && cert.status === 'generado') {
          await admin
            .from('certificates')
            .update({
              status: 'en_firma',
              generated_data: { ...(cert.generated_data || {}), workflow_status: 'en_firma', sent_to_sign_at: nowIso },
            })
            .eq('id', id);
          await emitInstitutionalNotification({
            recipientRole: 'gestor_firmas',
            recipientEmail: 'lizyany.coronado@unisimon.edu.co',
            category: 'certificados',
            severity: 'info',
            title: `✍️ Certificado #${cert.consecutive_number} enviado a Firma Vicerrectoría`,
            message: `"${cert.title_reference || cert.recipient_name}" está proyectado y listo en Bandeja de Firmas.`,
            actionUrl: '/aprobaciones',
            entityCode: `CERT-${cert.consecutive_number}`,
            actorName: callerName,
            actorEmail: caller.email,
          });
          processedCount++;
        } else if (!approved) {
          await admin
            .from('certificates')
            .update({
              status: 'solicitado',
              generated_data: { ...(cert.generated_data || {}), workflow_status: 'observado', review_notes: comments, observed_at: nowIso },
            })
            .eq('id', id);
          processedCount++;
        }
        continue;
      }

      const idx = store.articles.findIndex((a) => a.id === id);
      if (idx === -1) continue;
      const art = store.articles[idx];

      if (kind === 'ENAGO_VOBO_DIRECCION') {
        art.translationService.directorDecision = {
          decidedBy: callerName,
          decidedByEmail: caller.email,
          decidedAt: nowIso,
          approved,
          comments,
        };
        art.translationService.status = approved ? 'APROBADA_DIRECCION' : 'RECHAZADA_DIRECCION';
        art.auditTrail.unshift({
          id: crypto.randomUUID(),
          at: nowIso,
          actorName: callerName,
          actorEmail: caller.email,
          actorRole: caller.role,
          service: 'TRADUCCION',
          action: approved
            ? `VoBo Dirección APROBADO en lote para cotización ENAGO ${art.translationService.inquiryCode || ''}`
            : `Cotización ENAGO RECHAZADA en Dirección`,
          detail: comments,
        });
        const enagoNotifTitle = approved
          ? `✅ Cotización ${art.translationService.inquiryCode || 'INQ'} aprobada por Dra. Nataly — Solicitar UNISIL a ENAGO`
          : `❌ Cotización ENAGO ${art.translationService.inquiryCode || ''} observada/rechazada — ${art.articleCode}`;
        const enagoNotifMsg = approved
          ? `Dirección aprobó la cotización ${art.translationService.inquiryCode || 'INQ'} de "${art.title}" (${art.authorName}). Confirme el servicio ante ENAGO para que generen el código UNISIL y regístrelo en el expediente.`
          : `Decisión ejecutiva sobre "${art.title}" (${art.authorName}): ${comments}`;
        await emitInstitutionalNotification({
          recipientRole: 'coord_proyectos',
          recipientEmail: 'fernando.penaranda@unisimon.edu.co',
          category: 'traduccion',
          severity: approved ? 'success' : 'warning',
          title: enagoNotifTitle,
          message: enagoNotifMsg,
          actionUrl: '/articulos',
          entityCode: art.articleCode,
          actorName: callerName,
          actorEmail: caller.email,
        });
        if (art.assignedProfessionalEmail) {
          await emitInstitutionalNotification({
            recipientEmail: art.assignedProfessionalEmail,
            category: 'traduccion',
            severity: approved ? 'success' : 'warning',
            title: enagoNotifTitle,
            message: enagoNotifMsg,
            actionUrl: '/articulos',
            entityCode: art.articleCode,
            actorName: callerName,
            actorEmail: caller.email,
          });
        }
        art.updatedAt = nowIso;
        store.articles[idx] = recomputeArticleCosts(art);
        articlesModified = true;
        processedCount++;
      } else if (kind === 'APC_PROYECTOS') {
        art.apcService.projectsReview = {
          reviewedBy: callerName,
          reviewedByEmail: caller.email,
          reviewedAt: nowIso,
          bankVerified: approved,
          comments,
        };
        art.apcService.status = approved ? 'PENDIENTE_VOBO_DIRECCION' : 'DEVUELTO_CORRECCION';
        art.auditTrail.unshift({
          id: crypto.randomUUID(),
          at: nowIso,
          actorName: callerName,
          actorEmail: caller.email,
          actorRole: caller.role,
          service: 'APC',
          action: approved
            ? 'Factura y datos bancarios APC verificados en lote — enviado a VoBo Dirección'
            : 'Observación financiera en factura APC — devuelto para subsanación',
          detail: comments,
        });
        await emitInstitutionalNotification({
          recipientRole: approved ? 'director' : undefined,
          recipientEmail: approved ? 'nataly.galan@unisimon.edu.co' : art.authorEmail || null,
          category: 'apc',
          severity: approved ? 'info' : 'warning',
          title: approved
            ? `🧾 APC verificado por Proyectos (Pendiente VoBo Dirección) — ${art.articleCode}`
            : `⚠️ Observación en Factura APC — ${art.articleCode}`,
          message: `"${art.title}" (${art.authorName}): ${comments}`,
          actionUrl: approved ? '/aprobaciones' : '/solicitar?servicio=mis-tramites',
          entityCode: art.articleCode,
          actorName: callerName,
          actorEmail: caller.email,
        });
        art.updatedAt = nowIso;
        store.articles[idx] = recomputeArticleCosts(art);
        articlesModified = true;
        processedCount++;
      } else if (kind === 'APC_VOBO_DIRECCION') {
        art.apcService.directorVoBo = {
          decidedBy: callerName,
          decidedByEmail: caller.email,
          decidedAt: nowIso,
          approved,
          comments,
        };
        art.apcService.status = approved ? 'PENDIENTE_AUTORIZACION_VICERRECTORIA' : 'RECHAZADO';
        art.auditTrail.unshift({
          id: crypto.randomUUID(),
          at: nowIso,
          actorName: callerName,
          actorEmail: caller.email,
          actorRole: caller.role,
          service: 'APC',
          action: approved
            ? 'VoBo Dirección APC otorgado en lote — pasa a Autorización Vicerrectoría'
            : 'Solicitud APC no aprobada en Dirección',
          detail: comments,
        });
        await emitInstitutionalNotification({
          recipientRole: 'gestor_firmas',
          recipientEmail: 'lizyany.coronado@unisimon.edu.co',
          category: 'apc',
          severity: approved ? 'info' : 'warning',
          title: `${approved ? '✍️ APC con VoBo Dirección (Por Autorizar en Vicerrectoría)' : '❌ APC Rechazado en Dirección'} — ${art.articleCode}`,
          message: `"${art.title}" (${art.authorName}): ${comments}`,
          actionUrl: '/aprobaciones',
          entityCode: art.articleCode,
          actorName: callerName,
          actorEmail: caller.email,
        });
        art.updatedAt = nowIso;
        store.articles[idx] = recomputeArticleCosts(art);
        articlesModified = true;
        processedCount++;
      } else if (kind === 'APC_AUTH_VICERRECTORIA') {
        art.apcService.vicerrectoriaAuth = {
          decidedBy: callerName,
          decidedByEmail: caller.email,
          decidedAt: nowIso,
          authorized: approved,
          comments,
        };
        art.apcService.status = approved ? 'EN_GESTION_PAGO_TESORERIA' : 'RECHAZADO';
        art.auditTrail.unshift({
          id: crypto.randomUUID(),
          at: nowIso,
          actorName: callerName,
          actorEmail: caller.email,
          actorRole: caller.role,
          service: 'APC',
          action: approved
            ? 'Pago APC AUTORIZADO en lote por Vicerrectoría — habilitado para giro en Tesorería'
            : 'Autorización APC rechazada en Vicerrectoría',
          detail: comments,
        });
        await emitInstitutionalNotification({
          recipientRole: 'coord_proyectos',
          recipientEmail: 'fernando.penaranda@unisimon.edu.co',
          category: 'apc',
          severity: approved ? 'success' : 'warning',
          title: `${approved ? '✅ Pago APC Autorizado por Vicerrectoría' : '❌ Pago APC No Autorizado'} — ${art.articleCode}`,
          message: `"${art.title}" (${art.authorName}): ${comments}`,
          actionUrl: '/articulos',
          entityCode: art.articleCode,
          actorName: callerName,
          actorEmail: caller.email,
        });
        art.updatedAt = nowIso;
        store.articles[idx] = recomputeArticleCosts(art);
        articlesModified = true;
        processedCount++;
      }
    }

    if (articlesModified) {
      await saveArticlesStore(store, caller.email);
    }
    invalidateServerCache();

    return NextResponse.json({ ok: true, processedCount });
  } catch (err: any) {
    console.error('[POST /api/approvals-inbox] Error:', err);
    return NextResponse.json({ error: err?.message || 'Error ejecutando decisión en lote' }, { status: 500 });
  }
}
