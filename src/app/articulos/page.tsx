'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  FileSearch,
  Languages,
  Receipt,
  Megaphone,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Download,
  Search,
  ExternalLink,
  Clock,
  DollarSign,
  Users,
  Plus,
  X,
  RefreshCw,
  Award,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import JournalPredatoryChecker from '@/components/JournalPredatoryChecker';
import ResearcherPortalWorkspace from '@/components/ResearcherPortalWorkspace';
import UnifiedArticleLifecycleExplorer from '@/components/UnifiedArticleLifecycleExplorer';
import { exportMetrikArticlesExcel } from '@/lib/metrikExcelExporter';
import {
  CANONICAL_FACULTIES,
  INSTITUTIONAL_LINEAMIENTOS,
  OFFICIAL_FACULTY_ASSIGNMENTS,
  normalizeCanonicalFaculty,
  type ComplianceValue,
  type MentorEnrichmentSheet,
  type ScientificArticle,
} from '@/lib/articlesTypesAndConstants';

const cop = (n: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0);
const usd = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n || 0);

export default function ArticulosTraceabilityPage() {
  const { profile, hasAccess } = useAuth();
  const role = profile?.role || 'asistente';
  const myEmail = (profile?.email || '').toLowerCase().trim();

  const [articles, setArticles] = useState<ScientificArticle[]>([]);
  const [dossiers360, setDossiers360] = useState<any[]>([]);
  const [urlQuery, setUrlQuery] = useState<string>('');
  const [researchersCount, setResearchersCount] = useState(334);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'historico' | 'expedientes' | 'aprobaciones' | 'metrik' | 'verificador'>('historico');
  const [toast, setToast] = useState<string | null>(null);

  // Filters
  const [onlyMyAssigned, setOnlyMyAssigned] = useState(false);
  const [facultyFilter, setFacultyFilter] = useState('all');
  const [campusFilter, setCampusFilter] = useState('all');
  const [quartileFilter, setQuartileFilter] = useState('all');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [cutoffFilter, setCutoffFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Selected Article Drawer / Modal
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<
    'ficha' | 'similitud' | 'traduccion' | 'apc' | 'metrik' | 'revista' | 'bitacora'
  >('ficha');
  const [showInternalCreateModal, setShowInternalCreateModal] = useState(false);

  // Action form states inside Drawer
  const [busyAction, setBusyAction] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<string | null>(null);
  const [simPctInput, setSimPctInput] = useState('');
  const [simObsInput, setSimObsInput] = useState('');
  const [simReportFile, setSimReportFile] = useState<{ url: string; fileName: string } | null>(null);

  const [inqCodeInput, setInqCodeInput] = useState('');
  const [inqWordsInput, setInqWordsInput] = useState('');
  const [inqAmountInput, setInqAmountInput] = useState('');
  const [inqServiceType, setInqServiceType] = useState('Traducción + Edición');
  const [inqQuoteFile, setInqQuoteFile] = useState<{ url: string; fileName: string } | null>(null);
  const [mentorSheetForm, setMentorSheetForm] = useState<MentorEnrichmentSheet>({});

  const [unisilInput, setUnisilInput] = useState('');
  const [transStatusInput, setTransStatusInput] = useState('FINALIZADA');
  const [transDeliveredFile, setTransDeliveredFile] = useState<{ url: string; fileName: string } | null>(null);

  const [decisionComments, setDecisionComments] = useState('');
  const [apcPaidCOPInput, setApcPaidCOPInput] = useState('');
  const [apcWithholdingInput, setApcWithholdingInput] = useState('0');
  const [apcOrderInput, setApcOrderInput] = useState('');
  const [apcVoucherFile, setApcVoucherFile] = useState<{ url: string; fileName: string } | null>(null);

  const [repStageInput, setRepStageInput] = useState('PUBLICADO');
  const [repStatusInput, setRepStatusInput] = useState('VALIDADA');
  const [repDoiInput, setRepDoiInput] = useState('');
  const [repEidInput, setRepEidInput] = useState('');
  const [repVolInput, setRepVolInput] = useState('');
  const [repBongaInput, setRepBongaInput] = useState('');
  const [repObsInput, setRepObsInput] = useState('');

  const myAssignment = useMemo(
    () => OFFICIAL_FACULTY_ASSIGNMENTS.find((f) => f.professionalEmail.toLowerCase() === myEmail) || null,
    [myEmail]
  );

  // Consolidado Metri-K exclusivo para quienes tienen facultad a cargo, Coordinación de Proyectos, mentorías habilitadas o Jefatura (admin)
  const canSeeConsolidadoMetrik =
    role === 'admin' || role === 'coord_proyectos' || hasAccess('mentorias') || Boolean(myAssignment);
  const canSeeJournalEvaluator = true;

  useEffect(() => {
    if (role === 'gestor_firmas') {
      setActiveTab('aprobaciones');
    }
    if (!canSeeConsolidadoMetrik && activeTab === 'metrik') {
      setActiveTab('historico');
    }
    if (!canSeeJournalEvaluator && activeTab === 'verificador') {
      setActiveTab('historico');
    }
    if (role === 'editor_revista' || role === 'editor_libros') {
      if (myAssignment) setOnlyMyAssigned(true);
      if (profile?.canonical_faculty) {
        setFacultyFilter(profile.canonical_faculty);
      }
    }
  }, [role, myAssignment, profile?.canonical_faculty, canSeeConsolidadoMetrik, activeTab]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/articles');
      const data = await res.json();
      if (res.ok) {
        setArticles(data.articles || []);
        setDossiers360(data.dossiers360 || []);
        if (data.researchersCount) setResearchersCount(data.researchersCount);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const q = sp.get('q');
      if (q) {
        setUrlQuery(q);
        setActiveTab('historico');
      }
    }
    if (role !== 'investigador') {
      loadData();
    }
  }, [role, loadData]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const selectedArticle = useMemo(
    () => articles.find((a) => a.id === selectedArticleId) || null,
    [articles, selectedArticleId]
  );

  // Sync drawer inputs when article changes
  useEffect(() => {
    if (!selectedArticle) return;
    setSimPctInput(
      selectedArticle.similarityService?.latestPercentage != null
        ? String(selectedArticle.similarityService.latestPercentage)
        : ''
    );
    setSimObsInput('');
    setSimReportFile(null);

    setInqCodeInput(selectedArticle.translationService?.inquiryCode || '');
    setInqWordsInput(selectedArticle.translationService?.wordCount ? String(selectedArticle.translationService.wordCount) : '');
    setInqAmountInput(
      selectedArticle.translationService?.quotedAmountUSD ? String(selectedArticle.translationService.quotedAmountUSD) : ''
    );
    setInqServiceType(selectedArticle.translationService?.serviceType || 'Traducción + Edición');
    setInqQuoteFile(null);

    const savedSheet =
      selectedArticle.translationService?.mentorSheet ||
      selectedArticle.apcService?.mentorSheet ||
      {};
    const sameAuthor = articles.filter(
      (o) =>
        o.id !== selectedArticle.id &&
        ((selectedArticle.docId && o.docId === selectedArticle.docId) ||
          (selectedArticle.authorEmail &&
            o.authorEmail.toLowerCase() === selectedArticle.authorEmail.toLowerCase()))
    );
    const prevTrans = sameAuthor.filter(
      (o) => o.translationService?.active && o.translationService.status !== 'RECHAZADA_DIRECCION'
    ).length;
    const prevApc = sameAuthor.filter(
      (o) => o.apcService?.active && o.apcService.status !== 'RECHAZADO'
    ).length;

    setMentorSheetForm({
      mincienciasCategory: savedSheet.mincienciasCategory || selectedArticle.mincienciasCategory || 'Por verificar',
      groupNameVerified: savedSheet.groupNameVerified || selectedArticle.groupName || '',
      groupCategory: savedSheet.groupCategory || 'Reconocido',
      cvlacGruplacLinked: savedSheet.cvlacGruplacLinked || 'Sí',
      priorSupportsSummary:
        savedSheet.priorSupportsSummary ||
        `${prevTrans} traducción(es) ENAGO y ${prevApc} apoyo(s) APC previos en ventanilla`,
      correspondingAuthorUsb:
        savedSheet.correspondingAuthorUsb || (selectedArticle.correspondingAuthorIsUSB ? 'Sí' : 'No'),
      institutionalAffiliationOk: savedSheet.institutionalAffiliationOk || 'Sí',
      verifiedJournal: savedSheet.verifiedJournal || selectedArticle.journalName || '',
      verifiedIssn: savedSheet.verifiedIssn || selectedArticle.issn || '',
      verifiedPublisher:
        savedSheet.verifiedPublisher ||
        selectedArticle.apcService?.beneficiaryPublisher ||
        selectedArticle.publisher ||
        '',
      scopusCoverageStatus:
        savedSheet.scopusCoverageStatus ||
        (selectedArticle.journalActiveCoverage ? 'Vigente Activa' : 'En revisión'),
      quartileScopus: savedSheet.quartileScopus || selectedArticle.quartile || 'Q2',
      quartileWosOrPublindex: savedSheet.quartileWosOrPublindex || selectedArticle.indexing || 'Scopus',
      openAccessModality:
        savedSheet.openAccessModality ||
        (selectedArticle.isOpenAccess ? 'Open Access Gold' : 'Híbrida / Vía Verde Bonga'),
      predatoryVerdict:
        savedSheet.predatoryVerdict ||
        (selectedArticle.predatoryCheck?.verdict === 'IDONEA'
          ? 'Idónea'
          : selectedArticle.predatoryCheck?.verdict === 'NO_IDONEA'
            ? 'No idónea'
            : 'Idónea (Verificada por mentor)'),
      similarityPctVerified:
        savedSheet.similarityPctVerified !== undefined && savedSheet.similarityPctVerified !== null
          ? savedSheet.similarityPctVerified
          : selectedArticle.similarityService?.latestPercentage ?? null,
      paymentSourceLabel:
        savedSheet.paymentSourceLabel || 'Paquete Prepagado ENAGO (Descuento UNISIL post-VoBo)',
      mentorRecommendation:
        savedSheet.mentorRecommendation || 'Cumple lineamientos — Se recomienda aprobar',
      mentorNotesForDirector: savedSheet.mentorNotesForDirector || '',
    });

    setUnisilInput(selectedArticle.translationService?.unisilCode || '');
    setTransStatusInput(
      selectedArticle.translationService?.status === 'FINALIZADA' ? 'FINALIZADA' : 'ENTREGADA_AUTOR'
    );
    setTransDeliveredFile(null);

    setDecisionComments('');
    setApcPaidCOPInput(
      selectedArticle.apcService?.paidAmountCOP ? String(selectedArticle.apcService.paidAmountCOP) : ''
    );
    setApcWithholdingInput(
      selectedArticle.apcService?.withholdingCOP ? String(selectedArticle.apcService.withholdingCOP) : '0'
    );
    setApcOrderInput(selectedArticle.apcService?.purchaseOrder || '');
    setApcVoucherFile(null);

    setRepStageInput(selectedArticle.publicationReport?.articleStage || 'PUBLICADO');
    setRepStatusInput(
      selectedArticle.publicationReport?.status === 'NO_REPORTADO'
        ? 'VALIDADA'
        : selectedArticle.publicationReport?.status || 'VALIDADA'
    );
    setRepDoiInput(selectedArticle.publicationReport?.doi || '');
    setRepEidInput(selectedArticle.publicationReport?.eidScopus || '');
    setRepVolInput(selectedArticle.publicationReport?.volume || '');
    setRepBongaInput(selectedArticle.publicationReport?.bongaRepositoryUrl || '');
    setRepObsInput(selectedArticle.publicationReport?.observations || '');
  }, [selectedArticle]);

  // Pending Approvals Queue
  const approvalQueue = useMemo(() => {
    const items: Array<{
      article: ScientificArticle;
      kind: 'TRADUCCION_DIRECCION' | 'APC_PROYECTOS' | 'APC_DIRECCION' | 'APC_VICERRECTORIA' | 'APC_TESORERIA';
      label: string;
      responsible: string;
    }> = [];

    for (const a of articles) {
      if (a.translationService?.status === 'PENDIENTE_VOBO_DIRECCION') {
        items.push({
          article: a,
          kind: 'TRADUCCION_DIRECCION',
          label: `Cotización ENAGO ${a.translationService.inquiryCode || ''} (${usd(a.translationService.quotedAmountUSD || 0)})`,
          responsible: 'Dirección de Investigación (Dra. Nataly Galán)',
        });
      }
      if (a.apcService?.status === 'EN_REVISION_PROYECTOS') {
        items.push({
          article: a,
          kind: 'APC_PROYECTOS',
          label: `Verificación Bancaria APC (${a.apcService.invoiceAmountOriginal || ''} ${a.apcService.currency || ''})`,
          responsible: 'Coordinación de Proyectos (Fernando Peñaranda)',
        });
      }
      if (a.apcService?.status === 'PENDIENTE_VOBO_DIRECCION') {
        items.push({
          article: a,
          kind: 'APC_DIRECCION',
          label: `Visto Bueno APC (${a.apcService.invoiceAmountOriginal || ''} ${a.apcService.currency || ''})`,
          responsible: 'Dirección de Investigación (Dra. Nataly Galán)',
        });
      }
      if (a.apcService?.status === 'PENDIENTE_AUTORIZACION_VICERRECTORIA') {
        items.push({
          article: a,
          kind: 'APC_VICERRECTORIA',
          label: `Autorización Final Pago APC (${a.journalName})`,
          responsible: 'Vicerrectoría de Investigación (Dr. Luis Ortiz / Lizyany Coronado)',
        });
      }
      if (a.apcService?.status === 'EN_GESTION_PAGO_TESORERIA') {
        items.push({
          article: a,
          kind: 'APC_TESORERIA',
          label: `Cargar Soporte Desembolso APC (Compras/Tesorería)`,
          responsible: 'Coordinación de Proyectos (Fernando Peñaranda)',
        });
      }
    }
    return items;
  }, [articles]);

  // Filtered Articles
  const filteredArticles = useMemo(() => {
    const normSearch = (s?: string | null) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
    const qTokens = normSearch(searchTerm).split(' ').filter(Boolean);
    const facFilterClean = normSearch(facultyFilter).replace(/^facultad de /, '');

    return articles.filter((a) => {
      if (onlyMyAssigned && myEmail && a.assignedProfessionalEmail.toLowerCase() !== myEmail) return false;
      if (facultyFilter !== 'all' && normSearch(a.faculty).replace(/^facultad de /, '') !== facFilterClean) return false;
      if (campusFilter !== 'all' && a.campus !== campusFilter) return false;
      if (quartileFilter !== 'all' && a.quartile !== quartileFilter) return false;
      if (cutoffFilter !== 'all' && a.semesterCutoff !== cutoffFilter) return false;
      if (serviceFilter === 'similitud' && !a.similarityService?.active) return false;
      if (serviceFilter === 'traduccion' && !a.translationService?.active) return false;
      if (serviceFilter === 'apc' && !a.apcService?.active) return false;
      if (serviceFilter === 'reporte' && !a.publicationReport?.active) return false;
      if (serviceFilter === 'organico' && (a.translationCostUSD > 0 || a.apcCostCOP > 0)) return false;

      if (qTokens.length > 0) {
        const hay = normSearch([
          a.articleCode,
          a.title,
          a.authorName,
          a.docId,
          a.authorEmail,
          a.journalName,
          a.issn,
          a.groupName,
          a.translationService?.inquiryCode,
          a.translationService?.unisilCode,
          a.publicationReport?.doi,
        ].filter(Boolean).join(' '));
        if (!qTokens.every(t => hay.includes(t))) return false;
      }
      return true;
    });
  }, [articles, onlyMyAssigned, myEmail, facultyFilter, campusFilter, quartileFilter, cutoffFilter, serviceFilter, searchTerm]);

  // Executive KPIs
  const stats = useMemo(() => {
    const total = filteredArticles.length;
    const simActive = filteredArticles.filter((a) => a.similarityService?.active).length;
    const simApproved = filteredArticles.filter((a) => a.similarityService?.status === 'APROBADO').length;
    const transActive = filteredArticles.filter((a) => a.translationService?.active).length;
    const apcActive = filteredArticles.filter((a) => a.apcService?.active).length;
    const publishedOrIndexed = filteredArticles.filter((a) =>
      ['ACEPTADO', 'PUBLICADO', 'INDEXADO'].includes(a.publicationReport?.articleStage || '')
    ).length;
    const organicZeroCost = filteredArticles.filter((a) => a.translationCostUSD === 0 && a.apcCostCOP === 0).length;
    const totalUSD = filteredArticles.reduce((s, a) => s + (a.translationCostUSD || 0), 0);
    const totalCOP = filteredArticles.reduce((s, a) => s + (a.apcCostCOP || 0), 0);
    const studentCoauthored = filteredArticles.filter((a) => a.hasStudentCoauthors).length;
    const q1q2 = filteredArticles.filter((a) => a.quartile === 'Q1' || a.quartile === 'Q2').length;

    return {
      total,
      simActive,
      simApproved,
      transActive,
      apcActive,
      publishedOrIndexed,
      organicZeroCost,
      totalUSD,
      totalCOP,
      studentCoauthored,
      q1q2,
    };
  }, [filteredArticles]);

  const uploadInternalSupport = async (
    articleCode: string,
    kind: string,
    file: File,
    setter: (v: { url: string; fileName: string }) => void
  ) => {
    setUploadingKind(kind);
    try {
      const fd = new FormData();
      fd.append('article_code', articleCode);
      fd.append('kind', kind);
      fd.append('file', file);
      const res = await fetch('/api/articles', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Error subiendo soporte');
        return;
      }
      setter({ url: data.url, fileName: data.fileName });
    } finally {
      setUploadingKind(null);
    }
  };

  const runArticleAction = async (payload: Record<string, any>, successMessage: string) => {
    setBusyAction(true);
    try {
      const res = await fetch('/api/articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'No se pudo ejecutar la acción');
        return false;
      }
      setArticles((prev) => prev.map((a) => (a.id === data.article.id ? data.article : a)));
      setToast(successMessage);
      return true;
    } finally {
      setBusyAction(false);
    }
  };

  // If logged-in user is a Researcher with account & password (Decision A1)
  if (role === 'investigador') {
    return (
      <div className="page-content">
        <div
          style={{
            background: 'linear-gradient(135deg, #064E24 0%, #09843B 60%, #0E7490 100%)',
            borderRadius: '20px',
            padding: '24px 28px',
            color: 'white',
            marginBottom: '20px',
          }}
        >
          <h1 style={{ margin: '0 0 6px', fontSize: '23px', fontWeight: 900 }}>
            Mis Artículos Científicos y Solicitudes Editoriales
          </h1>
          <p style={{ margin: 0, fontSize: '13.5px', opacity: 0.92 }}>
            Sesión autenticada de investigador(a). Gestione revisión de similitud, traducción ENAGO, pago APC, verificación de revistas y reporte de publicaciones sin duplicar información.
          </p>
        </div>
        <ResearcherPortalWorkspace
          embeddedDocId={profile?.doc_id || ''}
          embeddedEmail={profile?.email || ''}
          embeddedName={profile?.full_name || ''}
        />
      </div>
    );
  }

  const canPublicationsEdit = ['admin', 'coord_proyectos', 'editor_libros', 'editor_revista', 'asistente'].includes(role);
  const canProjectsEdit = ['admin', 'coord_proyectos'].includes(role);
  const canDirectorApprove = role === 'admin' || myEmail === 'nataly.galan@unisimon.edu.co';
  const canVicerrectoriaAuth =
    role === 'admin' || role === 'gestor_firmas' || myEmail === 'luis.ortizo@unisimon.edu.co';

  return (
    <div className="page-content">
      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: '22px',
            right: '22px',
            zIndex: 1200,
            padding: '13px 18px',
            borderRadius: '12px',
            background: '#064E24',
            color: 'white',
            fontSize: '13px',
            fontWeight: 800,
            boxShadow: '0 10px 28px rgba(6, 78, 36, 0.35)',
          }}
        >
          ✓ {toast}
        </div>
      )}

      {/* HERO BANNER INSTITUCIONAL UNIFICADO */}
      <div
        style={{
          background: 'linear-gradient(135deg, #04391B 0%, #09843B 48%, #0E7490 100%)',
          borderRadius: '20px',
          padding: '28px 32px',
          color: 'white',
          marginBottom: '22px',
          boxShadow: '0 14px 34px -10px rgba(6, 78, 36, 0.38)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '20px',
        }}
      >
        <div style={{ maxWidth: '700px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '5px 13px',
              borderRadius: '99px',
              background: 'rgba(255,255,255,0.16)',
              border: '1px solid rgba(255,255,255,0.26)',
              fontSize: '11.5px',
              fontWeight: 700,
              letterSpacing: '0.4px',
              marginBottom: '10px',
            }}
          >
            <Sparkles size={13} /> EXPEDIENTE ÚNICO DE ARTÍCULO · LINEAMIENTO 2026
          </div>
          <h1 style={{ margin: '0 0 8px', fontSize: '28px', fontWeight: 800, lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            Expedientes y Trazabilidad de Artículos (Metri-K)
          </h1>
          <p style={{ margin: 0, fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', lineHeight: 1.55 }}>
            Seguimiento integral por manuscrito desde revisión de similitud, evaluación anti-depredadoras, traducción ENAGO y apoyo APC hasta su publicación y consolidación semestral ({researchersCount} investigadores conectados).
          </p>
          {myAssignment && (
            <div style={{ marginTop: '8px', fontSize: '12.5px', fontWeight: 800, color: '#A7F3D0' }}>
              Asignación oficial (Lineamiento 2026): {myAssignment.canonicalFaculty}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          {hasAccess('solicitar') && (
            <Link
              href="/solicitar"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 14px',
                borderRadius: '11px',
                border: '1px solid rgba(255,255,255,0.32)',
                background: 'rgba(255,255,255,0.14)',
                color: 'white',
                fontSize: '12.5px',
                fontWeight: 700,
                textDecoration: 'none',
              }}
              title="Abrir la Ventanilla de Servicios tal como la ven los docentes"
            >
              Ventanilla Docente <ExternalLink size={13} />
            </Link>
          )}
          <button
            type="button"
            onClick={() => setShowInternalCreateModal(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '10px 16px',
              borderRadius: '11px',
              border: 'none',
              background: 'white',
              color: '#064E24',
              fontSize: '12.5px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            <Plus size={15} /> Radicar Artículo
          </button>
          <button
            type="button"
            onClick={loadData}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '10px 13px',
              borderRadius: '11px',
              border: '1px solid rgba(255,255,255,0.3)',
              background: 'rgba(15,23,42,0.22)',
              color: 'white',
              fontSize: '12.5px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={14} /> Actualizar
          </button>
        </div>
      </div>

      {/* BARRA SEGMENTADA UNIFICADA DE PESTAÑAS (HISTÓRICO 360° CENTRAL + GESTIÓN) */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
          {[
            { id: 'historico', label: `Histórico 360° (${dossiers360.length})`, icon: Clock },
            { id: 'expedientes', label: `Ventanilla en Curso (${articles.length})`, icon: FileSearch },
            { id: 'aprobaciones', label: `Aprobaciones y Pagos (${approvalQueue.length})`, icon: CheckCircle2 },
            ...(canSeeConsolidadoMetrik ? [{ id: 'metrik', label: 'Consolidado Metri-K', icon: Award }] : []),
            ...(canSeeJournalEvaluator ? [{ id: 'verificador', label: 'Evaluador de Revistas', icon: ShieldCheck }] : []),
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as any)}
                style={{
                  padding: '8.5px 16px',
                  borderRadius: '9px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: active ? 700 : 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  background: active ? 'white' : 'transparent',
                  color: active ? '#09843B' : 'var(--gray-600)',
                  boxShadow: active ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                <Icon size={15} /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPIs ESTRATÉGICOS PARA PESTAÑAS OPERATIVAS (REACTIVOS A FILTROS DE VENTANILLA) */}
      {activeTab !== 'historico' && (
        <div
          style={{
            background: 'white',
            borderRadius: '18px',
            border: '1px solid var(--gray-200)',
            padding: '20px 24px',
            marginBottom: '20px',
            boxShadow: '0 4px 20px rgba(0,0,0,0.035)',
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: '14px',
            }}
          >
            {[
              {
                label: filteredArticles.length !== articles.length ? 'Expedientes Filtrados' : 'Ventanilla en Curso',
                value: stats.total.toLocaleString('es-CO'),
                sub:
                  filteredArticles.length !== articles.length
                    ? `de ${articles.length} en ventanilla · ${stats.q1q2} Q1/Q2`
                    : `${approvalQueue.length} aprobaciones pendientes`,
                color: '#0F172A',
                bg: '#F8FAFC',
              },
              {
                label: 'Paso 1 · Similitud',
                value: stats.simActive.toLocaleString('es-CO'),
                sub: `${stats.simApproved} aprobados en Compilatio`,
                color: '#0891B2',
                bg: '#ECFEFF',
              },
              {
                label: 'Paso 2 · Traducción ENAGO',
                value: stats.transActive.toLocaleString('es-CO'),
                sub: `${usd(stats.totalUSD)} USD estimados/ejecutados`,
                color: '#4F46E5',
                bg: '#EEF2FF',
              },
              {
                label: 'Paso 3 · Pagos APC',
                value: stats.apcActive.toLocaleString('es-CO'),
                sub: `${cop(stats.totalCOP)} en gestión/desembolso`,
                color: '#09843B',
                bg: '#F0FDF4',
              },
              {
                label: 'Paso 4 · Acept./Indexados',
                value: stats.publishedOrIndexed.toLocaleString('es-CO'),
                sub: `${stats.studentCoauthored} con coautoría estudiantil`,
                color: '#0D9488',
                bg: '#F0FDFA',
              },
            ].map((k, i) => (
              <div
                key={i}
                style={{
                  background: k.bg,
                  borderRadius: '12px',
                  borderLeft: `4px solid ${k.color}`,
                  padding: '15px 16px',
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.4px' }}>{k.label}</div>
                <div style={{ fontSize: '23px', fontWeight: 900, color: '#0F172A', margin: '4px 0', lineHeight: 1.1 }}>{k.value}</div>
                <div style={{ fontSize: '11.5px', color: '#475569', fontWeight: 600 }}>{k.sub}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== PESTAÑA 0: HISTÓRICO 360° DE LOS 713 MANUSCRITOS ==================== */}
      {activeTab === 'historico' && (
        <UnifiedArticleLifecycleExplorer
          dossiers={dossiers360}
          initialQuery={urlQuery}
          activeOperationalCount={articles.length}
          onOpenOperationalDrawer={(artId) => {
            setSelectedArticleId(artId);
            setDrawerTab('ficha');
          }}
        />
      )}

      {/* ==================== PESTAÑA 1: EXPEDIENTES Y FLUJO ==================== */}
      {activeTab === 'expedientes' && (
        <div style={{ background: 'white', borderRadius: '18px', border: '1px solid #E2E8F0', padding: '20px' }}>
          {/* Controles de Filtro */}
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px', alignItems: 'center' }}>
            {myAssignment && (
              <button
                type="button"
                onClick={() => setOnlyMyAssigned((v) => !v)}
                style={{
                  padding: '8px 13px',
                  borderRadius: '10px',
                  border: onlyMyAssigned ? '2px solid #09843B' : '1px solid #CBD5E1',
                  background: onlyMyAssigned ? '#ECFDF5' : '#F8FAFC',
                  color: onlyMyAssigned ? '#064E24' : '#475569',
                  fontSize: '12px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {onlyMyAssigned ? '📌 Viendo Mi Facultad Asignada' : 'Ver Solo Mi Facultad Asignada'}
              </button>
            )}

            <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
              <Search size={15} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por código ART, docente, cédula, título, revista, INQ, UNISIL o DOI..."
                style={{ width: '100%', padding: '8px 12px 8px 34px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}
              />
            </div>

            <select value={facultyFilter} onChange={(e) => setFacultyFilter(e.target.value)} style={{ padding: '8px 10px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12px' }}>
              <option value="all">Todas las Facultades</option>
              {CANONICAL_FACULTIES.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>

            <select value={campusFilter} onChange={(e) => setCampusFilter(e.target.value)} style={{ padding: '8px 10px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12px' }}>
              <option value="all">Todas las Sedes</option>
              <option value="Barranquilla">Barranquilla</option>
              <option value="Cúcuta">Cúcuta</option>
            </select>

            <select value={serviceFilter} onChange={(e) => setServiceFilter(e.target.value)} style={{ padding: '8px 10px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12px' }}>
              <option value="all">Todos los Servicios</option>
              <option value="similitud">Con Similitud</option>
              <option value="traduccion">Con Traducción ENAGO</option>
              <option value="apc">Con Pago APC</option>
              <option value="reporte">Con Reporte Publicación</option>
              <option value="organico">Orgánicos ($0 inversión)</option>
            </select>

            <select value={quartileFilter} onChange={(e) => setQuartileFilter(e.target.value)} style={{ padding: '8px 10px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12px' }}>
              <option value="all">Cuartil: Todos</option>
              <option value="Q1">Q1</option>
              <option value="Q2">Q2</option>
              <option value="Q3">Q3</option>
              <option value="Q4">Q4</option>
              <option value="S/C">S/C</option>
            </select>
          </div>

          {loading ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#64748B', fontSize: '13.5px' }}>
              Cargando expedientes de artículos...
            </div>
          ) : filteredArticles.length === 0 ? (
            <div style={{ padding: '44px 20px', textAlign: 'center', color: '#64748B' }}>
              <p style={{ fontSize: '14px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                No hay expedientes registrados con los filtros seleccionados.
              </p>
              <p style={{ fontSize: '12.5px', marginBottom: '14px' }}>
                Los docentes pueden radicar desde <strong>/solicitar</strong> o puedes registrar un expediente aquí mismo con el botón <strong>Radicar Artículo</strong>.
              </p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left' }}>
                    <th style={{ padding: '10px 12px' }}>Expediente / Fecha</th>
                    <th style={{ padding: '10px 12px' }}>Investigador / Facultad</th>
                    <th style={{ padding: '10px 12px' }}>Artículo y Revista</th>
                    <th style={{ padding: '10px 12px' }}>Trazabilidad de Servicios</th>
                    <th style={{ padding: '10px 12px' }}>Costo Acumulado</th>
                    <th style={{ padding: '10px 12px' }}>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredArticles.map((a) => (
                    <tr key={a.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '12px' }}>
                        <div style={{ fontWeight: 900, color: '#0F172A' }}>{a.articleCode}</div>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>{a.createdAt.slice(0, 10)}</div>
                        <div style={{ fontSize: '10.5px', color: '#09843B', fontWeight: 700, marginTop: '2px' }}>
                          Gestor: {a.assignedProfessionalName.split(' ').slice(0, 2).join(' ')}
                        </div>
                      </td>
                      <td style={{ padding: '12px' }}>
                        <div style={{ fontWeight: 700, color: '#1E293B' }}>{a.authorName}</div>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>
                          CC {a.docId} · {a.campus}
                        </div>
                        <div style={{ fontSize: '11px', color: '#475569' }}>{normalizeCanonicalFaculty(a.faculty)}</div>
                      </td>
                      <td style={{ padding: '12px', maxWidth: '300px' }}>
                        <div style={{ fontWeight: 700, color: '#0F172A', lineHeight: 1.35 }}>{a.title}</div>
                        <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '3px' }}>
                          {a.journalName} · <strong>{a.quartile}</strong> ({a.indexing})
                        </div>
                        {a.predatoryCheck?.completed && (
                          <span
                            style={{
                              display: 'inline-block',
                              marginTop: '3px',
                              fontSize: '10.5px',
                              fontWeight: 800,
                              color:
                                a.predatoryCheck.verdict === 'IDONEA'
                                  ? '#065F46'
                                  : a.predatoryCheck.verdict === 'SEGUNDA_VERIFICACION'
                                    ? '#92400E'
                                    : '#991B1B',
                            }}
                          >
                            {a.predatoryCheck.verdict === 'IDONEA'
                              ? '🟢 Revista Idónea'
                              : a.predatoryCheck.verdict === 'SEGUNDA_VERIFICACION'
                                ? '🟡 2ª Verificación'
                                : '🔴 Revista No Idónea'}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                          <span
                            style={{
                              padding: '3px 7px',
                              borderRadius: '6px',
                              fontSize: '10.5px',
                              fontWeight: 700,
                              background: a.similarityService.active ? '#EFF6FF' : '#F8FAFC',
                              color: a.similarityService.status === 'APROBADO' ? '#065F46' : a.similarityService.active ? '#1E40AF' : '#94A3B8',
                            }}
                          >
                            🔍 Sim: {a.similarityService.active ? `${a.similarityService.latestPercentage ?? '…'}% (${a.similarityService.currentAttempt}/3)` : '—'}
                          </span>
                          <span
                            style={{
                              padding: '3px 7px',
                              borderRadius: '6px',
                              fontSize: '10.5px',
                              fontWeight: 700,
                              background: a.translationService.active ? '#EEF2FF' : '#F8FAFC',
                              color: a.translationService.active ? '#3730A3' : '#94A3B8',
                            }}
                          >
                            🌐 Trad: {a.translationService.active ? a.translationService.unisilCode || a.translationService.inquiryCode || a.translationService.status : '—'}
                          </span>
                          <span
                            style={{
                              padding: '3px 7px',
                              borderRadius: '6px',
                              fontSize: '10.5px',
                              fontWeight: 700,
                              background: a.apcService.active ? '#ECFDF5' : '#F8FAFC',
                              color: a.apcService.active ? '#065F46' : '#94A3B8',
                            }}
                          >
                            🧾 APC: {a.apcService.active ? a.apcService.status.replace(/_/g, ' ') : '—'}
                          </span>
                          <span
                            style={{
                              padding: '3px 7px',
                              borderRadius: '6px',
                              fontSize: '10.5px',
                              fontWeight: 700,
                              background: a.publicationReport.active ? '#F0FDFA' : '#F8FAFC',
                              color: a.publicationReport.active ? '#0F766E' : '#94A3B8',
                            }}
                          >
                            📢 {a.publicationReport.active ? a.publicationReport.articleStage : 'Sin reporte'}
                          </span>
                        </div>
                      </td>
                      <td style={{ padding: '12px', fontWeight: 800 }}>
                        {a.apcCostCOP === 0 && a.translationCostUSD === 0 ? (
                          <span style={{ color: '#64748B' }}>$0</span>
                        ) : (
                          <div>
                            {a.translationCostUSD > 0 && <div style={{ color: '#4F46E5' }}>{usd(a.translationCostUSD)}</div>}
                            {a.apcCostCOP > 0 && <div style={{ color: '#09843B' }}>{cop(a.apcCostCOP)}</div>}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedArticleId(a.id);
                            setDrawerTab('ficha');
                          }}
                          style={{
                            padding: '7px 12px',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#09843B',
                            color: 'white',
                            fontSize: '12px',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          Gestionar →
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== PESTAÑA 2: BANDEJA EJECUTIVA DE APROBACIONES ==================== */}
      {activeTab === 'aprobaciones' && (
        <div style={{ background: 'white', borderRadius: '18px', border: '1px solid #E2E8F0', padding: '22px' }}>
          <h3 style={{ margin: '0 0 6px', fontSize: '17px', fontWeight: 900, color: '#0F172A' }}>
            ✅ Bandeja de Decisiones Ejecutivas (Dirección de Investigación · Vicerrectoría · Proyectos)
          </h3>
          <p style={{ margin: '0 0 18px', fontSize: '13px', color: '#64748B' }}>
            Aquí aparecen únicamente las cotizaciones ENAGO (`INQ`) y las solicitudes de Pago APC que requieren Visto Bueno, Verificación Bancaria o Autorización Final de Desembolso.
          </p>

          {approvalQueue.length === 0 ? (
            <div style={{ padding: '38px', textAlign: 'center', background: '#F8FAFC', borderRadius: '14px', color: '#64748B', fontSize: '13.5px' }}>
              🎉 No hay aprobaciones ni autorizaciones pendientes en este momento.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {approvalQueue.map((item, i) => (
                <div
                  key={`${item.article.id}-${i}`}
                  style={{
                    padding: '16px 18px',
                    borderRadius: '14px',
                    border: '1px solid #CBD5E1',
                    background: '#F8FAFC',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '14px',
                  }}
                >
                  <div style={{ maxWidth: '760px' }}>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '4px' }}>
                      <span style={{ padding: '3px 9px', borderRadius: '7px', background: '#0F172A', color: 'white', fontSize: '11.5px', fontWeight: 800 }}>
                        {item.article.articleCode}
                      </span>
                      <span style={{ padding: '3px 9px', borderRadius: '7px', background: '#FEF3C7', color: '#92400E', fontSize: '11.5px', fontWeight: 800 }}>
                        Responsable: {item.responsible}
                      </span>
                      <span style={{ fontSize: '12px', fontWeight: 800, color: '#09843B' }}>{item.label}</span>
                    </div>
                    <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A' }}>{item.article.title}</div>
                    <div style={{ fontSize: '12.5px', color: '#475569', marginTop: '2px' }}>
                      Autor: <strong>{item.article.authorName}</strong> ({item.article.faculty}) · Revista: <strong>{item.article.journalName}</strong> ({item.article.quartile})
                    </div>
                    {item.article.apcService?.policyAlerts?.length > 0 && item.kind.startsWith('APC') && (
                      <div style={{ marginTop: '6px', fontSize: '11.5px', color: '#B45309', fontWeight: 700 }}>
                        ⚠️ Alertas de política: {item.article.apcService.policyAlerts.join(' | ')}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {item.kind === 'TRADUCCION_DIRECCION' && canDirectorApprove && (
                      <>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() =>
                            runArticleAction(
                              { articleId: item.article.id, action: 'director_translation_vobo', approved: true, comments: 'Cotización ENAGO aprobada en bandeja ejecutiva.' },
                              `Cotización ${item.article.translationService.inquiryCode} aprobada`
                            )
                          }
                          style={{ padding: '9px 14px', borderRadius: '9px', border: 'none', background: '#059669', color: 'white', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
                        >
                          ✓ Aprobar Cotización INQ
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => {
                            const reason = prompt('Motivo de rechazo u observación:') || 'No aprobada';
                            runArticleAction(
                              { articleId: item.article.id, action: 'director_translation_vobo', approved: false, comments: reason },
                              'Cotización marcada como rechazada'
                            );
                          }}
                          style={{ padding: '9px 14px', borderRadius: '9px', border: '1px solid #EF4444', background: 'white', color: '#DC2626', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
                        >
                          ✕ Rechazar
                        </button>
                      </>
                    )}

                    {item.kind === 'APC_DIRECCION' && canDirectorApprove && (
                      <>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() =>
                            runArticleAction(
                              { articleId: item.article.id, action: 'director_apc_vobo', approved: true, comments: 'Visto bueno otorgado por Dirección de Investigación.' },
                              `VoBo APC otorgado para ${item.article.articleCode}`
                            )
                          }
                          style={{ padding: '9px 14px', borderRadius: '9px', border: 'none', background: '#059669', color: 'white', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
                        >
                          ✓ Dar Visto Bueno APC
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => {
                            const reason = prompt('Observación de rechazo APC:') || 'No aprobado';
                            runArticleAction(
                              { articleId: item.article.id, action: 'director_apc_vobo', approved: false, comments: reason },
                              'Solicitud APC rechazada en Dirección'
                            );
                          }}
                          style={{ padding: '9px 14px', borderRadius: '9px', border: '1px solid #EF4444', background: 'white', color: '#DC2626', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
                        >
                          ✕ Rechazar
                        </button>
                      </>
                    )}

                    {item.kind === 'APC_VICERRECTORIA' && canVicerrectoriaAuth && (
                      <>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() =>
                            runArticleAction(
                              { articleId: item.article.id, action: 'vicerrectoria_apc_authorize', authorized: true, comments: 'Desembolso APC autorizado por Vicerrectoría.' },
                              `Pago APC autorizado por Vicerrectoría (${item.article.articleCode})`
                            )
                          }
                          style={{ padding: '9px 14px', borderRadius: '9px', border: 'none', background: '#7C3AED', color: 'white', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
                        >
                          ✓ Autorizar Pago APC (Vicerrectoría)
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedArticleId(item.article.id);
                        setDrawerTab(item.kind.startsWith('TRADUCCION') ? 'traduccion' : 'apc');
                      }}
                      style={{ padding: '9px 14px', borderRadius: '9px', border: '1px solid #CBD5E1', background: 'white', color: '#0F172A', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Ver Soportes / Expediente
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== PESTAÑA 3: CONSOLIDADO Y EXPORTACIÓN METRI-K ==================== */}
      {canSeeConsolidadoMetrik && activeTab === 'metrik' && (
        <div style={{ background: 'white', borderRadius: '18px', border: '1px solid #E2E8F0', padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
            <div>
              <h3 style={{ margin: '0 0 4px', fontSize: '18px', fontWeight: 900, color: '#0F172A' }}>
                📊 Consolidador Semestral de Producción Científica para Metri-K
              </h3>
              <p style={{ margin: 0, fontSize: '13px', color: '#64748B' }}>
                Cruza artículos con servicios financiados (Similitud, Traducción, APC) y artículos orgánicos reportados con inversión $0 para verificación de metas de publicación docente (Cortes Mayo y Noviembre).
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                exportMetrikArticlesExcel({
                  articles: filteredArticles,
                  facultyFilter: facultyFilter === 'all' ? 'Todas' : facultyFilter,
                  campusFilter: campusFilter === 'all' ? 'Todas' : campusFilter,
                  cutoffFilter: cutoffFilter === 'all' ? 'Todos' : cutoffFilter,
                })
              }
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '12px 20px',
                borderRadius: '12px',
                border: 'none',
                background: 'linear-gradient(135deg, #064E24, #09843B)',
                color: 'white',
                fontSize: '13.5px',
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '0 6px 18px rgba(9, 132, 59, 0.25)',
              }}
            >
              <Download size={16} /> Descargar Excel Oficial Metri-K (40 Columnas)
            </button>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '18px' }}>
            <select value={facultyFilter} onChange={(e) => setFacultyFilter(e.target.value)} style={{ padding: '9px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}>
              <option value="all">Facultad: Todas</option>
              {CANONICAL_FACULTIES.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
            <select value={campusFilter} onChange={(e) => setCampusFilter(e.target.value)} style={{ padding: '9px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}>
              <option value="all">Sede: Barranquilla + Cúcuta</option>
              <option value="Barranquilla">Sede Barranquilla</option>
              <option value="Cúcuta">Sede Cúcuta</option>
            </select>
            <select value={cutoffFilter} onChange={(e) => setCutoffFilter(e.target.value)} style={{ padding: '9px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}>
              <option value="all">Corte Semestral: Todos</option>
              <option value="2026-1 (Corte Mayo)">2026-1 (Corte Mayo — Postulados/Avance)</option>
              <option value="2026-2 (Corte Noviembre)">2026-2 (Corte Noviembre — Aceptados/Publicados/Indexados)</option>
            </select>
          </div>

          {/* Resumen por Facultad Asignada */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left' }}>
                  <th style={{ padding: '10px 12px' }}>Facultad / Sede</th>
                  <th style={{ padding: '10px 12px' }}>Profesional Asignado</th>
                  <th style={{ padding: '10px 12px' }}>Total Artículos</th>
                  <th style={{ padding: '10px 12px' }}>Postulados (S1)</th>
                  <th style={{ padding: '10px 12px' }}>Aceptados / Publicados / Indexados</th>
                  <th style={{ padding: '10px 12px' }}>Coautoría Estudiantes</th>
                  <th style={{ padding: '10px 12px' }}>Inversión Traducción (USD)</th>
                  <th style={{ padding: '10px 12px' }}>Inversión APC (COP)</th>
                </tr>
              </thead>
              <tbody>
                {OFFICIAL_FACULTY_ASSIGNMENTS.map((fa) => {
                  const subset = articles.filter((a) =>
                    fa.key === 'cucuta'
                      ? a.campus === 'Cúcuta'
                      : a.campus === 'Barranquilla' && a.faculty === fa.canonicalFaculty
                  );
                  const postulados = subset.filter((a) => a.publicationReport?.articleStage === 'POSTULADO').length;
                  const pubIdx = subset.filter((a) =>
                    ['ACEPTADO', 'PUBLICADO', 'INDEXADO'].includes(a.publicationReport?.articleStage || '')
                  ).length;
                  const est = subset.filter((a) => a.hasStudentCoauthors).length;
                  const sumUsd = subset.reduce((s, a) => s + (a.translationCostUSD || 0), 0);
                  const sumCop = subset.reduce((s, a) => s + (a.apcCostCOP || 0), 0);
                  return (
                    <tr key={fa.key} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '11px 12px', fontWeight: 800, color: '#0F172A' }}>{fa.canonicalFaculty}</td>
                      <td style={{ padding: '11px 12px', color: '#475569' }}>{fa.professionalName}</td>
                      <td style={{ padding: '11px 12px', fontWeight: 800 }}>{subset.length}</td>
                      <td style={{ padding: '11px 12px' }}>{postulados}</td>
                      <td style={{ padding: '11px 12px', fontWeight: 800, color: '#09843B' }}>{pubIdx}</td>
                      <td style={{ padding: '11px 12px' }}>{est}</td>
                      <td style={{ padding: '11px 12px', color: '#4F46E5', fontWeight: 700 }}>{usd(sumUsd)}</td>
                      <td style={{ padding: '11px 12px', color: '#09843B', fontWeight: 700 }}>{cop(sumCop)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== PESTAÑA 4: VERIFICADOR DE REVISTAS + MATRIZ LINEAMIENTO ==================== */}
      {canSeeJournalEvaluator && activeTab === 'verificador' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{ background: 'white', borderRadius: '16px', border: '1px solid #E2E8F0', padding: '18px 20px' }}>
            <h3 style={{ margin: '0 0 10px', fontSize: '15px', fontWeight: 900, color: '#0F172A' }}>
              📋 Distribución Oficial de Atención por Facultad y Sede (Lineamiento de Publicación 2026)
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '10px' }}>
              {OFFICIAL_FACULTY_ASSIGNMENTS.map((fa) => (
                <div key={fa.key} style={{ padding: '10px 12px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#09843B' }}>{fa.canonicalFaculty}</div>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#0F172A', marginTop: '2px' }}>{fa.professionalName}</div>
                  <div style={{ fontSize: '11px', color: '#64748B' }}>{fa.professionalEmail}</div>
                </div>
              ))}
            </div>
          </div>

          <JournalPredatoryChecker />
        </div>
      )}

      {/* ==================== MODAL / DRAWER DE GESTIÓN DEL EXPEDIENTE ÚNICO ==================== */}
      {selectedArticle && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.68)',
            zIndex: 1100,
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <div
            style={{
              background: 'white',
              width: '100%',
              maxWidth: '880px',
              height: '100vh',
              overflowY: 'auto',
              padding: '24px 28px 60px',
              boxShadow: '-12px 0 40px rgba(0,0,0,0.25)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '14px' }}>
              <div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ padding: '4px 10px', borderRadius: '8px', background: '#0F172A', color: 'white', fontSize: '12px', fontWeight: 800 }}>
                    {selectedArticle.articleCode}
                  </span>
                  <span style={{ fontSize: '12px', color: '#09843B', fontWeight: 800 }}>
                    Costo Acumulado: {usd(selectedArticle.translationCostUSD)} + {cop(selectedArticle.apcCostCOP)}
                  </span>
                </div>
                <h2 style={{ margin: '6px 0 4px', fontSize: '18px', fontWeight: 900, color: '#0F172A' }}>
                  {selectedArticle.title}
                </h2>
                <div style={{ fontSize: '12.5px', color: '#475569' }}>
                  👨‍🏫 <strong>{selectedArticle.authorName}</strong> (CC {selectedArticle.docId}) · {selectedArticle.faculty} ({selectedArticle.campus}) · Revista: <strong>{selectedArticle.journalName}</strong> ({selectedArticle.quartile})
                </div>
              </div>
              <button type="button" onClick={() => setSelectedArticleId(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}>
                <X size={24} />
              </button>
            </div>

            {/* Sub-pestañas del Expediente */}
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', borderBottom: '1px solid #E2E8F0', paddingBottom: '12px', marginBottom: '18px' }}>
              {[
                { id: 'ficha', label: '📋 Ficha y 10 Lineamientos' },
                { id: 'similitud', label: `🔍 1. Similitud (${selectedArticle.similarityService.currentAttempt}/3)` },
                { id: 'traduccion', label: '🌐 2. Traducción ENAGO' },
                { id: 'apc', label: '🧾 3. Pago APC' },
                { id: 'metrik', label: '📢 4. Publicación / Metri-K' },
                ...(canSeeJournalEvaluator ? [{ id: 'revista', label: '🛡️ Test Revista (15 preg.)' }] : []),
                { id: 'bitacora', label: `🕒 Bitácora (${selectedArticle.auditTrail.length})` },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setDrawerTab(st.id as any)}
                  style={{
                    padding: '7px 12px',
                    borderRadius: '9px',
                    border: drawerTab === st.id ? '2px solid #09843B' : '1px solid #CBD5E1',
                    background: drawerTab === st.id ? '#ECFDF5' : '#F8FAFC',
                    color: drawerTab === st.id ? '#064E24' : '#475569',
                    fontSize: '12px',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {/* SUB-TAB 1: FICHA Y 10 LINEAMIENTOS INSTITUCIONALES */}
            {drawerTab === 'ficha' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: '12.5px', lineHeight: 1.6 }}>
                  <div><strong>Correo Autor:</strong> {selectedArticle.authorEmail} · <strong>Programa:</strong> {selectedArticle.program || '—'} · <strong>Grupo:</strong> {selectedArticle.groupName || '—'} ({selectedArticle.groupCode || '—'})</div>
                  <div><strong>Autor de correspondencia:</strong> {selectedArticle.correspondingAuthorName} ({selectedArticle.correspondingAuthorIsUSB ? 'Filiación Unisimón' : 'Externo'}) · <strong>Open Access:</strong> {selectedArticle.isOpenAccess ? 'Sí' : 'No'}</div>
                  <div><strong>Coautoría Estudiantes:</strong> {selectedArticle.hasStudentCoauthors ? `Sí (${selectedArticle.studentNames || ''} — ${selectedArticle.studentPrograms || ''})` : 'No'}</div>
                  <div><strong>Proyecto / Financiación:</strong> {selectedArticle.hasProject ? `${selectedArticle.projectName} (${selectedArticle.fundingEntity})` : 'Sin proyecto asociado'}</div>
                  <div style={{ marginTop: '6px', color: '#065F46', fontWeight: 700 }}>
                    <strong>Filiación normalizada sugerida:</strong> {selectedArticle.suggestedAffiliation}
                  </div>
                </div>

                <div>
                  <h4 style={{ margin: '0 0 10px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                    Auditoría de los 10 Lineamientos Institucionales (Formatos Oficiales USB)
                  </h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {INSTITUTIONAL_LINEAMIENTOS.map((lin) => {
                      const val = selectedArticle.complianceChecklist?.[lin.id] || 'PENDIENTE';
                      return (
                        <div
                          key={lin.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '12px',
                            padding: '10px 12px',
                            borderRadius: '10px',
                            background: val === 'CUMPLE' ? '#F0FDF4' : val === 'NO_CUMPLE' ? '#FEF2F2' : '#F8FAFC',
                            border: '1px solid #E2E8F0',
                          }}
                        >
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#1E293B' }}>
                              {lin.number}. {lin.label} {lin.mandatory && <span style={{ color: '#DC2626' }}>*</span>}
                            </div>
                            <div style={{ fontSize: '11px', color: '#64748B' }}>{lin.helper}</div>
                          </div>
                          <select
                            disabled={!canPublicationsEdit && !canProjectsEdit}
                            value={val}
                            onChange={(e) => {
                              const nextChecklist = {
                                ...selectedArticle.complianceChecklist,
                                [lin.id]: e.target.value as ComplianceValue,
                              };
                              runArticleAction(
                                {
                                  articleId: selectedArticle.id,
                                  action: 'update_compliance_and_metadata',
                                  complianceChecklist: nextChecklist,
                                },
                                `Lineamiento ${lin.number} actualizado`
                              );
                            }}
                            style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12px', fontWeight: 700 }}
                          >
                            <option value="PENDIENTE">Pendiente</option>
                            <option value="CUMPLE">Cumple</option>
                            <option value="NO_CUMPLE">No cumple</option>
                            <option value="NO_APLICA">No aplica</option>
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* SUB-TAB 2: SERVICIO 1 — REVISIÓN DE SIMILITUD (Compilatio Magister+ ≤ 20%, máx 3 intentos) */}
            {drawerTab === 'similitud' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ padding: '14px', borderRadius: '12px', background: '#EFF6FF', border: '1px solid #BFDBFE', fontSize: '12.5px', color: '#1E3A8A' }}>
                  <strong>Regla Lineamiento 2026 y Procedimiento:</strong> Porcentaje de similitud obligatorio <strong>≤ 20%</strong>. Se admiten máximo <strong>3 intentos</strong> de revisión sobre el mismo manuscrito. Impacto financiero en costo acumulado: <strong>$0</strong>.
                </div>

                {selectedArticle.similarityService.attempts.map((att) => (
                  <div key={att.attemptNumber} style={{ padding: '14px', borderRadius: '12px', border: '1px solid #E2E8F0', background: '#F8FAFC' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '13px' }}>
                      <span>Intento {att.attemptNumber} de 3 · Enviado {att.submittedAt.slice(0, 10)}</span>
                      {att.similarityPct != null && (
                        <span style={{ color: att.passed ? '#059669' : '#DC2626' }}>
                          Resultado: {att.similarityPct}% ({att.passed ? 'APROBADO ≤20%' : 'SUPERÓ EL 20%'})
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: '14px', marginTop: '6px', fontSize: '12px' }}>
                      {att.manuscriptUrl && (
                        <a href={att.manuscriptUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#2563EB', fontWeight: 700 }}>
                          📄 Descargar Manuscrito Autor ({att.manuscriptName || 'Archivo'})
                        </a>
                      )}
                      {att.reportPdfUrl && (
                        <a href={att.reportPdfUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#059669', fontWeight: 700 }}>
                          📊 Ver Reporte PDF Compilatio Magister+
                        </a>
                      )}
                    </div>
                    {att.observations && <div style={{ marginTop: '6px', fontSize: '12px', color: '#475569' }}>Observaciones: {att.observations}</div>}
                  </div>
                ))}

                {canPublicationsEdit && (
                  <div style={{ padding: '16px', borderRadius: '14px', border: '1px solid #CBD5E1', background: 'white' }}>
                    <h4 style={{ margin: '0 0 10px', fontSize: '14px', fontWeight: 800 }}>
                      Registrar Resultado de Revisión en Compilatio Magister+
                    </h4>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '10px' }}>
                      <div>
                        <label style={{ fontSize: '12px', fontWeight: 700 }}>Porcentaje Arrojado por Software (%) *</label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.1"
                          value={simPctInput}
                          onChange={(e) => setSimPctInput(e.target.value)}
                          placeholder="Ej: 14"
                          style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '12px', fontWeight: 700, display: 'block' }}>Subir Reporte PDF Compilatio Magister+</label>
                        <input
                          type="file"
                          accept=".pdf"
                          onChange={(e) =>
                            e.target.files?.[0] &&
                            uploadInternalSupport(selectedArticle.articleCode, 'ithenticate_report', e.target.files[0], setSimReportFile)
                          }
                          style={{ fontSize: '12px', marginTop: '4px' }}
                        />
                        {simReportFile && <div style={{ fontSize: '11px', color: '#059669', fontWeight: 700 }}>✓ {simReportFile.fileName}</div>}
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={simObsInput}
                      onChange={(e) => setSimObsInput(e.target.value)}
                      placeholder="Observaciones técnicas para el investigador..."
                      style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px', marginBottom: '10px' }}
                    />
                    <button
                      type="button"
                      disabled={busyAction || Boolean(uploadingKind)}
                      onClick={() =>
                        runArticleAction(
                          {
                            articleId: selectedArticle.id,
                            action: 'review_similarity',
                            similarityPct: simPctInput,
                            reportPdfUrl: simReportFile?.url,
                            reportPdfName: simReportFile?.fileName,
                            observations: simObsInput,
                          },
                          'Resultado de similitud registrado'
                        )
                      }
                      style={{ padding: '9px 18px', borderRadius: '9px', border: 'none', background: '#2563EB', color: 'white', fontWeight: 800, cursor: 'pointer' }}
                    >
                      Guardar Dictamen de Similitud
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* SUB-TAB 3: SERVICIO 2 — TRADUCCIÓN ENAGO (INQ -> VoBo Dra. Nataly -> UNISIL -> Sync /traducciones) */}
            {drawerTab === 'traduccion' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ padding: '14px', borderRadius: '12px', background: '#EEF2FF', border: '1px solid #C7D2FE', fontSize: '12.5px', color: '#312E81' }}>
                  <strong>Estado actual:</strong> {selectedArticle.translationService.status.replace(/_/g, ' ')}
                  {selectedArticle.translationService.manuscriptUrl && (
                    <span style={{ marginLeft: '12px' }}>
                      <a href={selectedArticle.translationService.manuscriptUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#4338CA', fontWeight: 800 }}>
                        📄 Manuscrito original del autor
                      </a>
                    </span>
                  )}
                </div>

                {/* Paso A: Ficha Técnica del Mentor + Cotización Inicial ENAGO (INQ) */}
                {(canPublicationsEdit || canProjectsEdit) && (
                  <div style={{ padding: '16px', borderRadius: '14px', border: '1px solid #CBD5E1', background: '#FFFFFF' }}>
                    <h4 style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                      Paso 1 (Mentor): Ficha Técnica de Verificación + Cotización Inicial ENAGO (INQ)
                    </h4>
                    <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#475569' }}>
                      Diligencie la información técnica que el docente no posee al radicar (categoría, grupo, revista verificada, % Compilatio y cotización <strong>INQ</strong>). La Dra. Nataly Galán leerá esta ficha completa para decidir el VoBo.
                    </p>

                    <div style={{ padding: '12px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0', marginBottom: '12px' }}>
                      <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#064E24', marginBottom: '8px', textTransform: 'uppercase' }}>
                        A. Información Verificada por el Mentor (Consolidado tipo Excel para Dirección)
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '9px' }}>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700 }}>Categoría Minciencias</label>
                          <select
                            value={mentorSheetForm.mincienciasCategory || ''}
                            onChange={(e) => setMentorSheetForm((p) => ({ ...p, mincienciasCategory: e.target.value }))}
                            style={{ width: '100%', padding: '7px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                          >
                            <option value="Investigador Senior">Investigador Senior</option>
                            <option value="Investigador Asociado">Investigador Asociado</option>
                            <option value="Investigador Junior">Investigador Junior</option>
                            <option value="Sin categoría vigente">Sin categoría vigente</option>
                            <option value="Por verificar">Por verificar</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700 }}>Grupo de Investigación</label>
                          <input
                            value={mentorSheetForm.groupNameVerified || ''}
                            onChange={(e) => setMentorSheetForm((p) => ({ ...p, groupNameVerified: e.target.value }))}
                            placeholder="Nombre del grupo USB"
                            style={{ width: '100%', padding: '7px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700 }}>Cat. Grupo Minciencias</label>
                          <select
                            value={mentorSheetForm.groupCategory || 'Reconocido'}
                            onChange={(e) => setMentorSheetForm((p) => ({ ...p, groupCategory: e.target.value }))}
                            style={{ width: '100%', padding: '7px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                          >
                            <option value="A1">A1</option>
                            <option value="A">A</option>
                            <option value="B">B</option>
                            <option value="C">C</option>
                            <option value="Reconocido">Reconocido</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700 }}>Vinculado CvLAC / GrupLAC</label>
                          <select
                            value={mentorSheetForm.cvlacGruplacLinked || 'Sí'}
                            onChange={(e) => setMentorSheetForm((p) => ({ ...p, cvlacGruplacLinked: e.target.value }))}
                            style={{ width: '100%', padding: '7px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                          >
                            <option value="Sí">Sí</option>
                            <option value="En verificación">En verificación</option>
                            <option value="No">No</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700 }}>ISSN Verificado</label>
                          <input
                            value={mentorSheetForm.verifiedIssn || ''}
                            onChange={(e) => setMentorSheetForm((p) => ({ ...p, verifiedIssn: e.target.value }))}
                            placeholder="Ej: 1872-8286"
                            style={{ width: '100%', padding: '7px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700 }}>Editorial Revista</label>
                          <input
                            value={mentorSheetForm.verifiedPublisher || ''}
                            onChange={(e) => setMentorSheetForm((p) => ({ ...p, verifiedPublisher: e.target.value }))}
                            placeholder="Ej: Elsevier, Springer, MDPI..."
                            style={{ width: '100%', padding: '7px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700 }}>Vigencia en Scopus</label>
                          <select
                            value={mentorSheetForm.scopusCoverageStatus || 'Vigente Activa'}
                            onChange={(e) => setMentorSheetForm((p) => ({ ...p, scopusCoverageStatus: e.target.value }))}
                            style={{ width: '100%', padding: '7px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                          >
                            <option value="Vigente Activa">Vigente Activa</option>
                            <option value="En revisión">En revisión</option>
                            <option value="Discontinuada — No elegible">Discontinuada — No elegible</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700 }}>Cuartil Verificado (Scopus)</label>
                          <select
                            value={mentorSheetForm.quartileScopus || 'Q2'}
                            onChange={(e) => setMentorSheetForm((p) => ({ ...p, quartileScopus: e.target.value }))}
                            style={{ width: '100%', padding: '7px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                          >
                            <option value="Q1">Q1</option>
                            <option value="Q2">Q2</option>
                            <option value="Q3">Q3</option>
                            <option value="Q4">Q4</option>
                            <option value="S/C">S/C</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700 }}>% Similitud Compilatio</label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={mentorSheetForm.similarityPctVerified ?? ''}
                            onChange={(e) =>
                              setMentorSheetForm((p) => ({
                                ...p,
                                similarityPctVerified: e.target.value === '' ? null : Number(e.target.value),
                              }))
                            }
                            placeholder="Ej: 10"
                            style={{ width: '100%', padding: '7px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700 }}>Protocolo Anti-Depredadoras</label>
                          <select
                            value={mentorSheetForm.predatoryVerdict || 'Idónea (Verificada por mentor)'}
                            onChange={(e) => setMentorSheetForm((p) => ({ ...p, predatoryVerdict: e.target.value }))}
                            style={{ width: '100%', padding: '7px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                          >
                            <option value="Idónea (Verificada por mentor)">Idónea (Verificada por mentor)</option>
                            <option value="Segunda verificación requerida">Segunda verificación requerida</option>
                            <option value="No idónea — Alerta depredadora">No idónea — Alerta depredadora</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700 }}>Autor Correspondencia USB</label>
                          <select
                            value={mentorSheetForm.correspondingAuthorUsb || 'Sí'}
                            onChange={(e) => setMentorSheetForm((p) => ({ ...p, correspondingAuthorUsb: e.target.value }))}
                            style={{ width: '100%', padding: '7px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                          >
                            <option value="Sí">Sí (Filiación Unisimón)</option>
                            <option value="No">No (Externa)</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700 }}>Recomendación del Mentor</label>
                          <select
                            value={mentorSheetForm.mentorRecommendation || 'Cumple lineamientos — Se recomienda aprobar'}
                            onChange={(e) => setMentorSheetForm((p) => ({ ...p, mentorRecommendation: e.target.value }))}
                            style={{ width: '100%', padding: '7px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                          >
                            <option value="Cumple lineamientos — Se recomienda aprobar">Cumple lineamientos — Se recomienda aprobar</option>
                            <option value="Excepción justificada — Sujeto a criterio Dirección">Excepción justificada — Sujeto a criterio Dirección</option>
                            <option value="No cumple lineamiento — Se recomienda devolver">No cumple lineamiento — Se recomienda devolver</option>
                          </select>
                        </div>
                        <div style={{ gridColumn: '1 / -1' }}>
                          <label style={{ fontSize: '11px', fontWeight: 700 }}>Histórico de Apoyos Previos del Docente / Observaciones para la Dra. Nataly</label>
                          <input
                            value={mentorSheetForm.mentorNotesForDirector || ''}
                            onChange={(e) => setMentorSheetForm((p) => ({ ...p, mentorNotesForDirector: e.target.value }))}
                            placeholder={`Apoyos previos: ${mentorSheetForm.priorSupportsSummary || '0'} · Agregue nota técnica para la Dra. Nataly...`}
                            style={{ width: '100%', padding: '7px 10px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                          />
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#312E81', marginBottom: '8px', textTransform: 'uppercase' }}>
                      B. Cotización Inicial ENAGO bajo Código INQ (Antes de generar UNISIL)
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px', marginBottom: '10px' }}>
                      <div>
                        <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Código Cotización (INQ) *</label>
                        <input value={inqCodeInput} onChange={(e) => setInqCodeInput(e.target.value)} placeholder="Ej: INQ-298451" style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                      </div>
                      <div>
                        <label style={{ fontSize: '11.5px', fontWeight: 700 }}>N.º de Palabras</label>
                        <input type="number" value={inqWordsInput} onChange={(e) => setInqWordsInput(e.target.value)} placeholder="Ej: 6400" style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                      </div>
                      <div>
                        <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Valor Cotizado (USD) *</label>
                        <input type="number" step="0.01" value={inqAmountInput} onChange={(e) => setInqAmountInput(e.target.value)} placeholder="Ej: 412.50" style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                      </div>
                      <div>
                        <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Servicio ENAGO</label>
                        <select value={inqServiceType} onChange={(e) => setInqServiceType(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                          <option value="Traducción + Edición">Traducción + Edición</option>
                          <option value="Corrección de estilo">Corrección de estilo</option>
                          <option value="Edición sustantiva">Edición sustantiva</option>
                        </select>
                      </div>
                    </div>
                    <div style={{ marginBottom: '10px' }}>
                      <label style={{ fontSize: '11.5px', fontWeight: 700, display: 'block' }}>Adjuntar Soporte Cotización ENAGO PDF (Opcional)</label>
                      <input
                        type="file"
                        onChange={(e) =>
                          e.target.files?.[0] &&
                          uploadInternalSupport(selectedArticle.articleCode, 'enago_quote', e.target.files[0], setInqQuoteFile)
                        }
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        runArticleAction(
                          {
                            articleId: selectedArticle.id,
                            action: 'quote_translation',
                            inquiryCode: inqCodeInput,
                            wordCount: inqWordsInput,
                            quotedAmountUSD: inqAmountInput,
                            serviceType: inqServiceType,
                            quoteFileUrl: inqQuoteFile?.url,
                            quoteFileName: inqQuoteFile?.fileName,
                            mentorSheet: mentorSheetForm,
                          },
                          'Ficha del mentor y cotización INQ enviadas a VoBo de la Dra. Nataly Galán'
                        )
                      }
                      style={{ padding: '9px 16px', borderRadius: '9px', border: 'none', background: '#4F46E5', color: 'white', fontWeight: 800, cursor: 'pointer' }}
                    >
                      Enviar Ficha del Mentor + Cotización INQ a VoBo Dirección (Dra. Nataly)
                    </button>
                  </div>
                )}

                {/* Resumen Ficha del Mentor + Paso B: Visto Bueno Dra. Nataly Galán */}
                {selectedArticle.translationService.inquiryCode && (
                  <div style={{ padding: '16px', borderRadius: '14px', border: '2px solid #8B5CF6', background: '#FAF5FF' }}>
                    <h4 style={{ margin: '0 0 8px', fontSize: '14px', fontWeight: 800, color: '#5B21B6' }}>
                      Paso 2: Visto Bueno Dirección de Investigación (Dra. Nataly Galán) · Cotización {selectedArticle.translationService.inquiryCode} ({usd(selectedArticle.translationService.quotedAmountUSD || 0)})
                    </h4>

                    {selectedArticle.translationService.mentorSheet && (
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          background: '#FFFFFF',
                          border: '1px solid #DDD6FE',
                          marginBottom: '10px',
                          fontSize: '11.5px',
                          color: '#334155',
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                          gap: '6px 12px',
                        }}
                      >
                        <div><strong>Cat. Minciencias:</strong> {selectedArticle.translationService.mentorSheet.mincienciasCategory || '—'}</div>
                        <div><strong>Grupo:</strong> {selectedArticle.translationService.mentorSheet.groupNameVerified || '—'} ({selectedArticle.translationService.mentorSheet.groupCategory || '—'})</div>
                        <div><strong>Revista / ISSN:</strong> {selectedArticle.translationService.mentorSheet.verifiedJournal || selectedArticle.journalName} · {selectedArticle.translationService.mentorSheet.verifiedIssn || 'S/N'}</div>
                        <div><strong>Vigencia / Cuartil:</strong> {selectedArticle.translationService.mentorSheet.scopusCoverageStatus} · {selectedArticle.translationService.mentorSheet.quartileScopus}</div>
                        <div><strong>% Similitud Compilatio:</strong> {selectedArticle.translationService.mentorSheet.similarityPctVerified != null ? `${selectedArticle.translationService.mentorSheet.similarityPctVerified}%` : 'Pendiente'}</div>
                        <div><strong>Anti-Depredadoras:</strong> {selectedArticle.translationService.mentorSheet.predatoryVerdict}</div>
                        <div><strong>Correspondencia USB:</strong> {selectedArticle.translationService.mentorSheet.correspondingAuthorUsb} · CvLAC: {selectedArticle.translationService.mentorSheet.cvlacGruplacLinked}</div>
                        <div><strong>Apoyos previos:</strong> {selectedArticle.translationService.mentorSheet.priorSupportsSummary}</div>
                        <div style={{ gridColumn: '1 / -1', color: '#065F46', fontWeight: 700 }}>
                          Concepto Mentor ({selectedArticle.translationService.mentorSheet.completedBy || selectedArticle.assignedProfessionalName}): {selectedArticle.translationService.mentorSheet.mentorRecommendation}
                          {selectedArticle.translationService.mentorSheet.mentorNotesForDirector ? ` — "${selectedArticle.translationService.mentorSheet.mentorNotesForDirector}"` : ''}
                        </div>
                      </div>
                    )}

                    {selectedArticle.translationService.directorDecision ? (
                      <div style={{ fontSize: '12px', fontWeight: 700, color: selectedArticle.translationService.directorDecision.approved ? '#065F46' : '#991B1B', marginBottom: canDirectorApprove ? '10px' : '0' }}>
                        {selectedArticle.translationService.directorDecision.approved ? '✅ Cotización INQ APROBADA' : '❌ Cotización INQ NO APROBADA'} por {selectedArticle.translationService.directorDecision.decidedBy}
                        {selectedArticle.translationService.directorDecision.comments ? ` · "${selectedArticle.translationService.directorDecision.comments}"` : ''}
                      </div>
                    ) : null}

                    {canDirectorApprove && (
                      <>
                        <input
                          value={decisionComments}
                          onChange={(e) => setDecisionComments(e.target.value)}
                          placeholder="Observaciones de Dirección de Investigación..."
                          style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', marginBottom: '10px' }}
                        />
                        <div style={{ display: 'flex', gap: '10px' }}>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              runArticleAction(
                                { articleId: selectedArticle.id, action: 'director_translation_vobo', approved: true, comments: decisionComments },
                                'Cotización ENAGO (INQ) aprobada — habilitado para generar UNISIL'
                              )
                            }
                            style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#059669', color: 'white', fontWeight: 800, cursor: 'pointer' }}
                          >
                            ✓ Aprobar Cotización INQ
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              runArticleAction(
                                { articleId: selectedArticle.id, action: 'director_translation_vobo', approved: false, comments: decisionComments },
                                'Cotización ENAGO rechazada'
                              )
                            }
                            style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid #DC2626', background: 'white', color: '#DC2626', fontWeight: 800, cursor: 'pointer' }}
                          >
                            ✕ No Aprobar
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* Paso C: Post-VoBo — Confirmación ante ENAGO, Código UNISIL generado y Entrega Final */}
                {(canPublicationsEdit || canProjectsEdit) && (
                  <div style={{ padding: '16px', borderRadius: '14px', border: '1px solid #CBD5E1', opacity: selectedArticle.translationService.directorDecision?.approved || role === 'admin' ? 1 : 0.72 }}>
                    <h4 style={{ margin: '0 0 6px', fontSize: '14px', fontWeight: 800 }}>
                      Paso 3 (Post-VoBo): Registrar Código UNISIL Generado por ENAGO y Entrega al Autor
                    </h4>
                    {!selectedArticle.translationService.directorDecision?.approved && (
                      <div style={{ marginBottom: '10px', padding: '8px 11px', borderRadius: '8px', background: '#FFFBEB', border: '1px solid #FDE68A', fontSize: '12px', color: '#92400E', fontWeight: 700 }}>
                        ⏳ Pendiente aprobación de la cotización <strong>{selectedArticle.translationService.inquiryCode || 'INQ'}</strong> por la Dra. Nataly Galán. Recuerde que ENAGO primero cotiza bajo <strong>INQ</strong> y solo genera el código <strong>UNISIL</strong> después de aprobada la cotización.
                      </div>
                    )}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                      <div>
                        <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Código Asignación ENAGO (UNISIL)</label>
                        <input
                          value={unisilInput}
                          disabled={!selectedArticle.translationService.directorDecision?.approved && role !== 'admin'}
                          onChange={(e) => setUnisilInput(e.target.value)}
                          placeholder="Ej: UNISIL-415 (generado post-aprobación INQ)"
                          style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Estado de Ejecución / Entrega</label>
                        <select
                          value={transStatusInput}
                          disabled={!selectedArticle.translationService.directorDecision?.approved && role !== 'admin'}
                          onChange={(e) => setTransStatusInput(e.target.value)}
                          style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }}
                        >
                          <option value="EN_TRADUCCION_PROVEEDOR">Confirmado con UNISIL · En traducción ENAGO</option>
                          <option value="ENTREGADA_AUTOR">Entregada al autor</option>
                          <option value="REQUIERE_AJUSTE_PROVEEDOR">Solicita ajuste de calidad a ENAGO</option>
                          <option value="FINALIZADA">Finalizada y descontada del paquete</option>
                        </select>
                      </div>
                    </div>
                    <div style={{ marginBottom: '10px' }}>
                      <label style={{ fontSize: '11.5px', fontWeight: 700, display: 'block' }}>Subir Manuscrito Traducido / Certificado ENAGO</label>
                      <input
                        type="file"
                        disabled={!selectedArticle.translationService.directorDecision?.approved && role !== 'admin'}
                        onChange={(e) =>
                          e.target.files?.[0] &&
                          uploadInternalSupport(selectedArticle.articleCode, 'translated_doc', e.target.files[0], setTransDeliveredFile)
                        }
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busyAction || (!selectedArticle.translationService.directorDecision?.approved && role !== 'admin')}
                      onClick={() =>
                        runArticleAction(
                          {
                            articleId: selectedArticle.id,
                            action: 'complete_or_update_translation',
                            unisilCode: unisilInput,
                            status: transStatusInput,
                            quotedAmountUSD: inqAmountInput || selectedArticle.translationService.quotedAmountUSD,
                            wordCount: inqWordsInput || selectedArticle.translationService.wordCount,
                            translatedFileUrl: transDeliveredFile?.url,
                            translatedFileName: transDeliveredFile?.fileName,
                          },
                          'Código UNISIL y estado actualizados y sincronizados con /traducciones'
                        )
                      }
                      style={{
                        padding: '9px 16px',
                        borderRadius: '9px',
                        border: 'none',
                        background: !selectedArticle.translationService.directorDecision?.approved && role !== 'admin' ? '#94A3B8' : '#09843B',
                        color: 'white',
                        fontWeight: 800,
                        cursor: !selectedArticle.translationService.directorDecision?.approved && role !== 'admin' ? 'not-allowed' : 'pointer',
                      }}
                    >
                      Guardar Código UNISIL / Entrega y Sincronizar con /traducciones
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* SUB-TAB 4: SERVICIO 3 — PAGO APC (Publicaciones -> Fernando -> Dra. Nataly -> Vicerrectoría -> Pagado) */}
            {drawerTab === 'apc' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ padding: '14px', borderRadius: '12px', background: '#ECFDF5', border: '1px solid #A7F3D0', fontSize: '12.5px', color: '#065F46' }}>
                  <div><strong>Estado Flujo APC:</strong> {selectedArticle.apcService.status.replace(/_/g, ' ')}</div>
                  <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', marginTop: '6px' }}>
                    {selectedArticle.apcService.acceptanceLetterUrl && (
                      <a href={selectedArticle.apcService.acceptanceLetterUrl} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 800, color: '#047857' }}>📄 Carta Aceptación</a>
                    )}
                    {selectedArticle.apcService.invoiceFileUrl && (
                      <a href={selectedArticle.apcService.invoiceFileUrl} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 800, color: '#047857' }}>🧾 Factura APC</a>
                    )}
                    {selectedArticle.apcService.pg01TransferFileUrl && (
                      <a href={selectedArticle.apcService.pg01TransferFileUrl} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 800, color: '#047857' }}>🏦 Formato PG01 / Transferencia</a>
                    )}
                    {selectedArticle.apcService.paymentSupportUrl && (
                      <a href={selectedArticle.apcService.paymentSupportUrl} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 800, color: '#047857' }}>✅ Comprobante de Pago</a>
                    )}
                  </div>
                </div>

                {selectedArticle.apcService.policyAlerts?.length > 0 && (
                  <div style={{ padding: '12px 14px', borderRadius: '12px', background: '#FFFBEB', border: '1px solid #F59E0B', fontSize: '12px', color: '#92400E' }}>
                    <strong>⚠️ Alertas de Verificación Institucional (No bloqueantes — sujetas a criterio directivo):</strong>
                    <ul style={{ margin: '6px 0 0', paddingLeft: '18px' }}>
                      {selectedArticle.apcService.policyAlerts.map((al, idx) => (
                        <li key={idx}>{al}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {canPublicationsEdit && (
                  <div style={{ padding: '14px', borderRadius: '12px', border: '1px solid #CBD5E1' }}>
                    <div style={{ fontSize: '13px', fontWeight: 800, marginBottom: '6px' }}>1. Revisión Técnica del Mentor (Publicaciones) y Ficha para Dirección</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px', marginBottom: '10px' }}>
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700 }}>Categoría Minciencias</label>
                        <input
                          value={mentorSheetForm.mincienciasCategory || ''}
                          onChange={(e) => setMentorSheetForm((p) => ({ ...p, mincienciasCategory: e.target.value }))}
                          style={{ width: '100%', padding: '6px 8px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700 }}>Vigencia Scopus</label>
                        <select
                          value={mentorSheetForm.scopusCoverageStatus || 'Vigente Activa'}
                          onChange={(e) => setMentorSheetForm((p) => ({ ...p, scopusCoverageStatus: e.target.value }))}
                          style={{ width: '100%', padding: '6px 8px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                        >
                          <option value="Vigente Activa">Vigente Activa</option>
                          <option value="En revisión">En revisión</option>
                          <option value="Discontinuada — No elegible">Discontinuada — No elegible</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700 }}>% Similitud Compilatio</label>
                        <input
                          type="number"
                          value={mentorSheetForm.similarityPctVerified ?? ''}
                          onChange={(e) =>
                            setMentorSheetForm((p) => ({
                              ...p,
                              similarityPctVerified: e.target.value === '' ? null : Number(e.target.value),
                            }))
                          }
                          style={{ width: '100%', padding: '6px 8px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700 }}>Recomendación del Mentor</label>
                        <select
                          value={mentorSheetForm.mentorRecommendation || 'Cumple lineamientos — Se recomienda aprobar'}
                          onChange={(e) => setMentorSheetForm((p) => ({ ...p, mentorRecommendation: e.target.value }))}
                          style={{ width: '100%', padding: '6px 8px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                        >
                          <option value="Cumple lineamientos — Se recomienda aprobar">Cumple lineamientos — Se recomienda aprobar</option>
                          <option value="Excepción justificada — Sujeto a criterio Dirección">Excepción justificada</option>
                          <option value="No cumple lineamiento — Se recomienda devolver">No cumple lineamiento</option>
                        </select>
                      </div>
                      <div style={{ gridColumn: '1 / -1' }}>
                        <label style={{ fontSize: '11px', fontWeight: 700 }}>Concepto / Observaciones del Mentor para Proyectos y Dra. Nataly</label>
                        <input
                          value={mentorSheetForm.mentorNotesForDirector || ''}
                          onChange={(e) => setMentorSheetForm((p) => ({ ...p, mentorNotesForDirector: e.target.value }))}
                          placeholder={`Apoyos previos: ${mentorSheetForm.priorSupportsSummary || '0'} · Observaciones técnicas...`}
                          style={{ width: '100%', padding: '6px 10px', borderRadius: '7px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() =>
                          runArticleAction(
                            {
                              articleId: selectedArticle.id,
                              action: 'apc_publications_review',
                              approved: true,
                              comments: mentorSheetForm.mentorNotesForDirector || 'Cumple revisión documental en Publicaciones.',
                              mentorSheet: mentorSheetForm,
                            },
                            'Ficha del mentor guardada y remitida a Coordinación de Proyectos (Fernando Peñaranda)'
                          )
                        }
                        style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#09843B', color: 'white', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
                      >
                        ✓ Avalar Ficha y Remitir a Proyectos (Fernando)
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() =>
                          runArticleAction(
                            {
                              articleId: selectedArticle.id,
                              action: 'apc_publications_review',
                              approved: false,
                              comments: mentorSheetForm.mentorNotesForDirector || 'Faltan soportes o subsanación.',
                              mentorSheet: mentorSheetForm,
                            },
                            'Devuelto al autor para corrección'
                          )
                        }
                        style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #DC2626', background: 'white', color: '#DC2626', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
                      >
                        Devolver para Subsanación
                      </button>
                    </div>
                  </div>
                )}

                {canProjectsEdit && (
                  <div style={{ padding: '14px', borderRadius: '12px', border: '1px solid #CBD5E1' }}>
                    <div style={{ fontSize: '13px', fontWeight: 800, marginBottom: '8px' }}>2. Revisión Bancaria Coordinación de Proyectos (Fernando Peñaranda)</div>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        runArticleAction(
                          { articleId: selectedArticle.id, action: 'apc_projects_review', bankVerified: true, comments: 'Datos bancarios e invoice verificados.' },
                          'Enviado a Visto Bueno de Dirección de Investigación'
                        )
                      }
                      style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#0E7490', color: 'white', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
                    >
                      ✓ Confirmar Datos Bancarios y Enviar a Dirección (Dra. Nataly)
                    </button>
                  </div>
                )}

                {canDirectorApprove && (
                  <div style={{ padding: '14px', borderRadius: '12px', border: '1px solid #8B5CF6', background: '#FAF5FF' }}>
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#5B21B6', marginBottom: '8px' }}>
                      3. Visto Bueno Dirección de Investigación (Dra. Nataly Galán)
                    </div>
                    {selectedArticle.apcService.mentorSheet && (
                      <div
                        style={{
                          padding: '9px 11px',
                          borderRadius: '9px',
                          background: '#FFFFFF',
                          border: '1px solid #DDD6FE',
                          marginBottom: '9px',
                          fontSize: '11.5px',
                          color: '#334155',
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                          gap: '5px 12px',
                        }}
                      >
                        <div><strong>Cat. Minciencias:</strong> {selectedArticle.apcService.mentorSheet.mincienciasCategory || '—'}</div>
                        <div><strong>Revista / Cuartil:</strong> {selectedArticle.apcService.mentorSheet.verifiedJournal || selectedArticle.journalName} ({selectedArticle.apcService.mentorSheet.quartileScopus || selectedArticle.quartile})</div>
                        <div><strong>Vigencia Scopus:</strong> {selectedArticle.apcService.mentorSheet.scopusCoverageStatus || 'Vigente'}</div>
                        <div><strong>% Similitud Compilatio:</strong> {selectedArticle.apcService.mentorSheet.similarityPctVerified != null ? `${selectedArticle.apcService.mentorSheet.similarityPctVerified}%` : 'Pendiente'}</div>
                        <div style={{ gridColumn: '1 / -1' }}><strong>Apoyos previos:</strong> {selectedArticle.apcService.mentorSheet.priorSupportsSummary}</div>
                        <div style={{ gridColumn: '1 / -1', color: '#065F46', fontWeight: 700 }}>
                          Recomendación Mentor: {selectedArticle.apcService.mentorSheet.mentorRecommendation}
                          {selectedArticle.apcService.mentorSheet.mentorNotesForDirector ? ` — "${selectedArticle.apcService.mentorSheet.mentorNotesForDirector}"` : ''}
                        </div>
                      </div>
                    )}
                    <input
                      value={decisionComments}
                      onChange={(e) => setDecisionComments(e.target.value)}
                      placeholder="Observaciones de Dirección de Investigación para APC..."
                      style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', marginBottom: '8px', fontSize: '12px' }}
                    />
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() =>
                          runArticleAction(
                            { articleId: selectedArticle.id, action: 'director_apc_vobo', approved: true, comments: decisionComments || 'VoBo Dirección otorgado.' },
                            'Enviado a Autorización Final de Vicerrectoría'
                          )
                        }
                        style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#059669', color: 'white', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
                      >
                        ✓ Otorgar Visto Bueno Dirección
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() =>
                          runArticleAction(
                            { articleId: selectedArticle.id, action: 'director_apc_vobo', approved: false, comments: decisionComments || 'No aprobado en Dirección de Investigación.' },
                            'Solicitud APC rechazada en Dirección'
                          )
                        }
                        style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #DC2626', background: 'white', color: '#DC2626', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
                      >
                        ✕ No Aprobar APC
                      </button>
                    </div>
                  </div>
                )}

                {canVicerrectoriaAuth && (
                  <div style={{ padding: '14px', borderRadius: '12px', border: '1px solid #EC4899', background: '#FDF2F8' }}>
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#9D174D', marginBottom: '8px' }}>4. Autorización de Pago Vicerrectoría (Dr. Luis Ortiz / Lizyany Coronado)</div>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        runArticleAction(
                          { articleId: selectedArticle.id, action: 'vicerrectoria_apc_authorize', authorized: true, comments: 'Pago autorizado para Tesorería.' },
                          'Pago APC autorizado por Vicerrectoría'
                        )
                      }
                      style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#BE185D', color: 'white', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
                    >
                      ✓ Autorizar Desembolso a Compras / Tesorería
                    </button>
                  </div>
                )}

                {canProjectsEdit && (
                  <div style={{ padding: '16px', borderRadius: '12px', border: '2px solid #09843B' }}>
                    <div style={{ fontSize: '13.5px', fontWeight: 900, color: '#064E24', marginBottom: '10px' }}>
                      5. Cierre de Pago APC (Tesorería) y Sincronización Automática con Módulo /apc
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                      <div>
                        <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Valor Pagado en Pesos (COP) *</label>
                        <input type="number" value={apcPaidCOPInput} onChange={(e) => setApcPaidCOPInput(e.target.value)} placeholder="Ej: 11450000" style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                      </div>
                      <div>
                        <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Retención COP</label>
                        <input type="number" value={apcWithholdingInput} onChange={(e) => setApcWithholdingInput(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                      </div>
                      <div>
                        <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Orden de Compra / Giro</label>
                        <input value={apcOrderInput} onChange={(e) => setApcOrderInput(e.target.value)} placeholder="OC-2026-..." style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                      </div>
                    </div>
                    <div style={{ marginBottom: '10px' }}>
                      <label style={{ fontSize: '11.5px', fontWeight: 700, display: 'block' }}>Subir Soporte de Pago Enviado a la Revista</label>
                      <input
                        type="file"
                        onChange={(e) =>
                          e.target.files?.[0] &&
                          uploadInternalSupport(selectedArticle.articleCode, 'payment_support', e.target.files[0], setApcVoucherFile)
                        }
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        runArticleAction(
                          {
                            articleId: selectedArticle.id,
                            action: 'projects_apc_mark_paid',
                            paidAmountCOP: apcPaidCOPInput,
                            withholdingCOP: apcWithholdingInput,
                            purchaseOrder: apcOrderInput,
                            paymentSupportUrl: apcVoucherFile?.url,
                            paymentSupportName: apcVoucherFile?.fileName,
                          },
                          'Pago APC registrado, sumado al costo del artículo y sincronizado con /apc'
                        )
                      }
                      style={{ padding: '9px 18px', borderRadius: '9px', border: 'none', background: '#09843B', color: 'white', fontWeight: 800, cursor: 'pointer' }}
                    >
                      Marcar PAGADO y Sincronizar con Módulo APC
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* SUB-TAB 5: SERVICIO 4 — VALIDACIÓN DE PUBLICACIÓN Y REPORTE METRI-K */}
            {drawerTab === 'metrik' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ padding: '12px 14px', borderRadius: '12px', background: '#FFF7ED', border: '1px solid #FDBA74', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div style={{ fontSize: '12px', color: '#9A3412' }}>
                    <strong>🔬 Validación Oficial en Vivo (Elsevier Scopus API):</strong> Consulte por el DOI o el EID para completar automáticamente ambos identificadores, confirmar indexación en Scopus y verificar citas/autores.
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const q = (repEidInput || repDoiInput).trim();
                      if (!q) {
                        alert('Ingrese primero el DOI o el EID Scopus arriba o abajo para consultar en Elsevier.');
                        return;
                      }
                      const res = await fetch(`/api/live-sync?action=lookup-article&query=${encodeURIComponent(q)}`);
                      const meta = await res.json();
                      if (!res.ok || !meta.found) {
                        alert('No se encontró aún en Scopus ni Crossref.');
                        return;
                      }
                      if (meta.doi) setRepDoiInput(meta.doi);
                      if (meta.eid) {
                        setRepEidInput(meta.eid);
                        setRepStageInput('INDEXADO');
                      }
                      const usbNames = (meta.unisimonAuthors || []).map((a: any) => `${a.fullName}${a.scopusAuthorId ? ` (AUID: ${a.scopusAuthorId})` : ''}`).join(', ');
                      setRepObsInput(
                        `Verificado en ${meta.source} el ${new Date().toLocaleDateString('es-CO')} · Citas: ${meta.citedByCount} · Cuartil: ${meta.quartile}${usbNames ? ` · Autores Unisimón: ${usbNames}` : ''}`
                      );
                      setToast(`Verificado en ${meta.source}: ${meta.eid ? `Indexado EID ${meta.eid}` : `DOI ${meta.doi}`}`);
                    }}
                    style={{ padding: '7px 14px', borderRadius: '8px', border: 'none', background: '#EA580C', color: 'white', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
                  >
                    Verificar DOI / EID en Scopus
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 700 }}>Etapa del Artículo</label>
                    <select value={repStageInput} onChange={(e) => setRepStageInput(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                      <option value="EN_PREPARACION">En preparación</option>
                      <option value="POSTULADO">Postulado (Corte Semestre 1)</option>
                      <option value="ACEPTADO">Aceptado</option>
                      <option value="PUBLICADO">Publicado</option>
                      <option value="INDEXADO">Indexado en Scopus / WoS (Corte Semestre 2)</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 700 }}>Estado de Validación Publicaciones</label>
                    <select value={repStatusInput} onChange={(e) => setRepStatusInput(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                      <option value="RECIBIDA">Recibida</option>
                      <option value="OBSERVADA">Observada (Solicitar ajuste)</option>
                      <option value="VALIDADA">Validada para Metri-K</option>
                      <option value="REPORTADA_METRIK">Reportada oficialmente a Metri-K</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 700 }}>DOI</label>
                    <input value={repDoiInput} onChange={(e) => setRepDoiInput(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 700 }}>EID Scopus</label>
                    <input value={repEidInput} onChange={(e) => setRepEidInput(e.target.value)} placeholder="2-s2.0-..." style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 700 }}>Volumen / Número</label>
                    <input value={repVolInput} onChange={(e) => setRepVolInput(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px' }}>
                      <label style={{ fontSize: '12px', fontWeight: 700 }}>Enlace Repositorio Institucional Bonga</label>
                      <button
                        type="button"
                        onClick={async () => {
                          const q = (selectedArticle.title || repDoiInput).trim();
                          if (!q) return;
                          const res = await fetch(`/api/live-sync?action=search-bonga&scope=articles&query=${encodeURIComponent(q)}`);
                          const data = await res.json();
                          if (res.ok && data.items?.length > 0) {
                            const hit = data.items[0];
                            setRepBongaInput(hit.handleUrl);
                            setToast(`✅ Encontrado en Bonga: ${hit.handleUrl}`);
                          } else {
                            alert('Aún no figura depositado con ese título en el repositorio Bonga.');
                          }
                        }}
                        style={{ border: 'none', background: 'none', color: '#0369A1', fontSize: '11px', fontWeight: 800, cursor: 'pointer', textDecoration: 'underline' }}
                      >
                        🔎 Buscar en Bonga
                      </button>
                    </div>
                    <input value={repBongaInput} onChange={(e) => setRepBongaInput(e.target.value)} placeholder="https://hdl.handle.net/20.500.12442/..." style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={repObsInput}
                  onChange={(e) => setRepObsInput(e.target.value)}
                  placeholder="Observaciones de validación para Metri-K..."
                  style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }}
                />
                {(canPublicationsEdit || canProjectsEdit) && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      runArticleAction(
                        {
                          articleId: selectedArticle.id,
                          action: 'validate_publication_report',
                          articleStage: repStageInput,
                          status: repStatusInput,
                          doi: repDoiInput,
                          eidScopus: repEidInput,
                          volume: repVolInput,
                          bongaRepositoryUrl: repBongaInput,
                          observations: repObsInput,
                        },
                        'Estado de publicación actualizado para consolidado Metri-K'
                      )
                    }
                    style={{ padding: '10px 18px', borderRadius: '9px', border: 'none', background: '#0D9488', color: 'white', fontWeight: 800, cursor: 'pointer', alignSelf: 'flex-start' }}
                  >
                    Guardar Validación de Producción Científica
                  </button>
                )}
              </div>
            )}

            {/* SUB-TAB 6: TEST DE 15 PREGUNTAS DENTRO DEL EXPEDIENTE */}
            {drawerTab === 'revista' && (
              <JournalPredatoryChecker
                compact
                initialJournalName={selectedArticle.journalName}
                initialPublisher={selectedArticle.publisher}
                initialIssn={selectedArticle.issn}
                initialQuartile={selectedArticle.quartile}
                initialAnswers={selectedArticle.predatoryCheck?.answers || {}}
                initialResponsibilityAccepted={selectedArticle.predatoryCheck?.responsibilityAccepted || true}
                onSaveResult={async ({ answers, responsibilityAccepted }) => {
                  await runArticleAction(
                    {
                      articleId: selectedArticle.id,
                      action: 'save_predatory_check',
                      answers,
                      responsibilityAccepted,
                    },
                    'Evaluación de idoneidad de revista guardada en el expediente'
                  );
                }}
              />
            )}

            {/* SUB-TAB 7: BITÁCORA INMUTABLE DE AUDITORÍA */}
            {drawerTab === 'bitacora' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {selectedArticle.auditTrail.map((log) => (
                  <div key={log.id} style={{ padding: '12px 14px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#64748B' }}>
                      <span>
                        <strong>{log.actorName}</strong> ({log.actorRole}) · <span style={{ color: '#09843B', fontWeight: 700 }}>{log.service}</span>
                      </span>
                      <span>{new Date(log.at).toLocaleString('es-CO')}</span>
                    </div>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', marginTop: '3px' }}>{log.action}</div>
                    {log.detail && <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>{log.detail}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL RADICACIÓN INTERNA RÁPIDA */}
      {showInternalCreateModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            zIndex: 1150,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '18px',
          }}
        >
          <div style={{ background: '#F8FAFC', borderRadius: '20px', width: '100%', maxWidth: '1020px', maxHeight: '90vh', overflowY: 'auto', padding: '22px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 900, color: '#0F172A' }}>
                Radicar Expediente de Artículo (Asistido o Directo)
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowInternalCreateModal(false);
                  loadData();
                }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={22} />
              </button>
            </div>
            <ResearcherPortalWorkspace />
          </div>
        </div>
      )}
    </div>
  );
}
