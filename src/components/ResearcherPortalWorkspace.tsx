'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Search,
  Plus,
  ShieldCheck,
  FileSearch,
  Languages,
  Receipt,
  Megaphone,
  Award,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Upload,
  ExternalLink,
  UserCheck,
  KeyRound,
  Lock,
  Sparkles,
  X,
  DollarSign,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import JournalPredatoryChecker from '@/components/JournalPredatoryChecker';
import {
  CANONICAL_FACULTIES,
  resolveAssignedProfessional,
  type QuartileType,
  type ScientificArticle,
} from '@/lib/articlesTypesAndConstants';

interface Props {
  embeddedEmail?: string;
  embeddedDocId?: string;
  embeddedName?: string;
}

export default function ResearcherPortalWorkspace({
  embeddedEmail = '',
  embeddedDocId = '',
  embeddedName = '',
}: Props) {
  const isEmbedded = Boolean(embeddedEmail || embeddedDocId);

  const [authTab, setAuthTab] = useState<'fast' | 'code' | 'login' | 'register'>('fast');
  const [lookupDocId, setLookupDocId] = useState(embeddedDocId);
  const [lookupEmail, setLookupEmail] = useState(embeddedEmail);
  const [lookupCode, setLookupCode] = useState('');

  // Account login / registration state (Decision A1)
  const [accEmail, setAccEmail] = useState('');
  const [accPassword, setAccPassword] = useState('');
  const [accFullName, setAccFullName] = useState('');
  const [accDocId, setAccDocId] = useState('');
  const [authMsg, setAuthMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Loaded researcher & articles
  const [loading, setLoading] = useState(false);
  const [researcher, setResearcher] = useState<any | null>(null);
  const [articles, setArticles] = useState<ScientificArticle[]>([]);
  const [groups, setGroups] = useState<Array<{ code: string; name: string }>>([]);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Modals
  const [showNewArticleModal, setShowNewArticleModal] = useState(false);
  const [showQuickJournalChecker, setShowQuickJournalChecker] = useState(false);
  const [activeServiceModal, setActiveServiceModal] = useState<{
    article: ScientificArticle;
    service: 'REVISTA' | 'SIMILITUD' | 'TRADUCCION' | 'APC' | 'REPORTE_METRIK';
  } | null>(null);

  // New Article Form State (entered ONCE)
  const [form, setForm] = useState({
    docId: '',
    authorName: '',
    authorEmail: '',
    scopusAuthorId: '',
    orcid: '',
    cvlac: '',
    googleScholar: '',
    campus: 'Barranquilla' as 'Barranquilla' | 'Cúcuta',
    faculty: 'Ciencias de la Salud',
    program: '',
    researchCenter: '',
    groupCode: '',
    groupName: '',
    mincienciasCategory: '',
    authorRoleInArticle: 'Autor principal',
    authorFunction: 'Profesor Investigador',
    correspondingAuthorName: '',
    correspondingAuthorIsUSB: true,
    nationalLeadership: true,
    internationalCoauthorship: false,
    internationalLeadership: false,
    coauthorsText: '',
    hasStudentCoauthors: false,
    studentNames: '',
    studentPrograms: '',
    hasProject: false,
    projectName: '',
    fundingEntity: 'Universidad Simón Bolívar',
    fundingType: 'Interna',
    title: '',
    language: 'Inglés',
    journalName: '',
    publisher: '',
    issn: '',
    journalCountry: '',
    journalUrl: '',
    indexing: 'Scopus',
    quartile: 'Q1' as QuartileType,
    isOpenAccess: true,
    usesConsorcioColombia: false,
    initialService: 'NONE' as 'NONE' | 'SIMILITUD' | 'TRADUCCION' | 'APC' | 'REPORTE_METRIK',
    translationServiceType: 'Traducción + Edición',
    articleStage: 'PUBLICADO',
    doi: '',
    publicUrl: '',
    eidScopus: '',
    volume: '',
    invoiceNumber: '',
    currency: 'USD',
    invoiceAmountOriginal: '',
    serviceNotes: '',
  });

  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<Record<string, { url: string; fileName: string }>>({});
  const [submitting, setSubmitting] = useState(false);

  // Service modal fields
  const [svcNotes, setSvcNotes] = useState('');
  const [svcTransType, setSvcTransType] = useState('Traducción + Edición');
  const [svcInvoiceNum, setSvcInvoiceNum] = useState('');
  const [svcCurrency, setSvcCurrency] = useState('USD');
  const [svcInvoiceAmount, setSvcInvoiceAmount] = useState('');
  const [svcPublisher, setSvcPublisher] = useState('');
  const [svcStage, setSvcStage] = useState('PUBLICADO');
  const [svcYear, setSvcYear] = useState(String(new Date().getFullYear()));
  const [svcMonth, setSvcMonth] = useState('');
  const [svcVolume, setSvcVolume] = useState('');
  const [svcDoi, setSvcDoi] = useState('');
  const [svcPublicUrl, setSvcPublicUrl] = useState('');
  const [svcEid, setSvcEid] = useState('');
  const [svcBonga, setSvcBonga] = useState('');

  const handleLookup = useCallback(
    async (docParam?: string, emailParam?: string) => {
      const d = (docParam ?? lookupDocId).trim();
      const m = (emailParam ?? lookupEmail).trim().toLowerCase();
      if (!d && !m) {
        setBannerMsg({ type: 'err', text: 'Ingrese su número de Cédula o correo institucional @unisimon.edu.co.' });
        return;
      }
      setLoading(true);
      setBannerMsg(null);
      try {
        const res = await fetch(
          `/api/public/researcher-portal?doc_id=${encodeURIComponent(d)}&email=${encodeURIComponent(m)}`
        );
        const data = await res.json();
        if (!res.ok) {
          setBannerMsg({ type: 'err', text: data.error || 'Error al consultar investigador.' });
          return;
        }
        const r = data.researcher;
        setResearcher(r);
        setArticles(data.articles || []);
        setGroups(data.groups || []);
        setForm((prev) => ({
          ...prev,
          docId: r.docId || d,
          authorName: r.name || embeddedName || prev.authorName,
          authorEmail: r.email || m || prev.authorEmail,
          campus: r.campus || 'Barranquilla',
          faculty: r.faculty || 'Ciencias de la Salud',
          program: r.program || '',
          groupCode: r.groupCode || '',
          groupName: r.groupName || '',
          mincienciasCategory: r.mincienciasCategory || '',
          correspondingAuthorName: r.name || embeddedName || '',
        }));
      } catch {
        setBannerMsg({ type: 'err', text: 'Error de red al conectar con la base de investigadores.' });
      } finally {
        setLoading(false);
      }
    },
    [lookupDocId, lookupEmail, embeddedName]
  );

  useEffect(() => {
    if (isEmbedded && (embeddedDocId || embeddedEmail)) {
      const cleanMail = embeddedEmail.endsWith('@docentes.unisimon.edu.co') ? '' : embeddedEmail;
      handleLookup(embeddedDocId, cleanMail);
    }
  }, [isEmbedded, embeddedDocId, embeddedEmail, handleLookup]);

  const handleCodeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupCode.trim()) return;
    setLoading(true);
    setBannerMsg(null);
    try {
      const res = await fetch(`/api/public/researcher-portal?code=${encodeURIComponent(lookupCode.trim())}`);
      const data = await res.json();
      if (data.articles?.length > 0) {
        const first = data.articles[0] as ScientificArticle;
        setArticles(data.articles);
        setResearcher({
          foundInDb: true,
          docId: first.docId,
          name: first.authorName,
          email: first.authorEmail,
          campus: first.campus,
          faculty: first.faculty,
          program: first.program,
          groupCode: first.groupCode,
          groupName: first.groupName,
          assignedProfessionalName: first.assignedProfessionalName,
          assignedProfessionalEmail: first.assignedProfessionalEmail,
          assignedArea: first.assignedArea,
        });
      } else {
        setBannerMsg({ type: 'err', text: `No se encontró ningún expediente con código ${lookupCode.trim().toUpperCase()}.` });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAccountLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthMsg(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: accEmail.trim().toLowerCase(),
      password: accPassword,
    });
    setAuthBusy(false);
    if (error) {
      setAuthMsg({ type: 'err', text: 'Correo o contraseña incorrectos.' });
      return;
    }
    window.location.href = '/articulos';
  };

  const handleAccountRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthMsg(null);
    try {
      const res = await fetch('/api/public/researcher-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register_account',
          email: accEmail,
          password: accPassword,
          fullName: accFullName,
          docId: accDocId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthMsg({ type: 'err', text: data.error || 'No se pudo crear la cuenta.' });
      } else {
        setAuthMsg({ type: 'ok', text: data.message });
        setAuthTab('login');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const uploadFile = async (fieldKey: string, file: File, articleCode = 'borrador') => {
    setUploadingField(fieldKey);
    try {
      const fd = new FormData();
      fd.append('article_code', articleCode);
      fd.append('kind', fieldKey);
      fd.append('file', file);
      const res = await fetch('/api/public/researcher-portal', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Error al subir archivo');
        return;
      }
      setUploadedFiles((prev) => ({ ...prev, [fieldKey]: { url: data.url, fileName: data.fileName } }));
    } finally {
      setUploadingField(null);
    }
  };

  const handleCreateArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setBannerMsg(null);
    try {
      const payload = {
        action: 'create_article',
        researcherId: researcher?.id || null,
        ...form,
        initialService: form.initialService === 'NONE' ? '' : form.initialService,
        manuscriptUrl: uploadedFiles.manuscript?.url,
        manuscriptName: uploadedFiles.manuscript?.fileName,
        acceptanceLetterUrl: uploadedFiles.acceptance_letter?.url,
        acceptanceLetterName: uploadedFiles.acceptance_letter?.fileName,
        invoiceFileUrl: uploadedFiles.apc_invoice?.url,
        invoiceFileName: uploadedFiles.apc_invoice?.fileName,
        pg01TransferFileUrl: uploadedFiles.pg01_transfer?.url,
        pg01TransferFileName: uploadedFiles.pg01_transfer?.fileName,
        publishedPdfUrl: uploadedFiles.published_pdf?.url,
        publishedPdfName: uploadedFiles.published_pdf?.fileName,
      };
      const res = await fetch('/api/public/researcher-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Error al radicar el artículo.');
        return;
      }
      setArticles((prev) => [data.article, ...prev]);
      setShowNewArticleModal(false);
      setUploadedFiles({});
      setBannerMsg({
        type: 'ok',
        text: `¡Expediente ${data.article.articleCode} creado exitosamente! Asignado a ${data.article.assignedProfessionalName} (${data.article.assignedArea}).`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openServiceAction = (
    article: ScientificArticle,
    service: 'REVISTA' | 'SIMILITUD' | 'TRADUCCION' | 'APC' | 'REPORTE_METRIK'
  ) => {
    setUploadedFiles({});
    setSvcNotes('');
    setSvcTransType(article.translationService?.serviceType || 'Traducción + Edición');
    setSvcPublisher(article.apcService?.beneficiaryPublisher || article.publisher || article.journalName);
    setSvcInvoiceNum(article.apcService?.invoiceNumber || '');
    setSvcCurrency(article.apcService?.currency || 'USD');
    setSvcInvoiceAmount(article.apcService?.invoiceAmountOriginal ? String(article.apcService.invoiceAmountOriginal) : '');
    setSvcStage(
      article.publicationReport?.articleStage === 'EN_PREPARACION'
        ? 'PUBLICADO'
        : article.publicationReport?.articleStage || 'PUBLICADO'
    );
    setSvcYear(String(article.publicationReport?.publicationYear || article.year));
    setSvcMonth(article.publicationReport?.publicationMonth || '');
    setSvcVolume(article.publicationReport?.volume || '');
    setSvcDoi(article.publicationReport?.doi || '');
    setSvcPublicUrl(article.publicationReport?.publicUrl || '');
    setSvcEid(article.publicationReport?.eidScopus || '');
    setSvcBonga(article.publicationReport?.bongaRepositoryUrl || '');
    setActiveServiceModal({ article, service });
  };

  const handleSubmitServiceOnExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeServiceModal) return;
    setSubmitting(true);
    try {
      const { article, service } = activeServiceModal;
      const body: Record<string, any> = {
        action: 'activate_or_update_service',
        articleId: article.id,
        service,
        authorNotes: svcNotes,
        observations: svcNotes,
      };
      if (service === 'SIMILITUD') {
        body.manuscriptUrl = uploadedFiles.svc_manuscript?.url;
        body.manuscriptName = uploadedFiles.svc_manuscript?.fileName;
      } else if (service === 'TRADUCCION') {
        body.serviceType = svcTransType;
        body.manuscriptUrl = uploadedFiles.svc_manuscript?.url;
        body.manuscriptName = uploadedFiles.svc_manuscript?.fileName;
      } else if (service === 'APC') {
        body.beneficiaryPublisher = svcPublisher;
        body.invoiceNumber = svcInvoiceNum;
        body.currency = svcCurrency;
        body.invoiceAmountOriginal = svcInvoiceAmount;
        body.acceptanceLetterUrl = uploadedFiles.svc_acceptance?.url;
        body.acceptanceLetterName = uploadedFiles.svc_acceptance?.fileName;
        body.invoiceFileUrl = uploadedFiles.svc_invoice?.url;
        body.invoiceFileName = uploadedFiles.svc_invoice?.fileName;
        body.pg01TransferFileUrl = uploadedFiles.svc_pg01?.url;
        body.pg01TransferFileName = uploadedFiles.svc_pg01?.fileName;
      } else if (service === 'REPORTE_METRIK') {
        body.articleStage = svcStage;
        body.publicationYear = svcYear;
        body.publicationMonth = svcMonth;
        body.volume = svcVolume;
        body.doi = svcDoi;
        body.publicUrl = svcPublicUrl;
        body.eidScopus = svcEid;
        body.bongaRepositoryUrl = svcBonga;
        body.publishedPdfUrl = uploadedFiles.svc_pdf?.url;
        body.publishedPdfName = uploadedFiles.svc_pdf?.fileName;
      }

      const res = await fetch('/api/public/researcher-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Error al actualizar el servicio.');
        return;
      }
      setArticles((prev) => prev.map((a) => (a.id === data.article.id ? data.article : a)));
      setActiveServiceModal(null);
      setBannerMsg({
        type: 'ok',
        text: `Solicitud actualizada en el expediente ${data.article.articleCode} sin volver a llenar datos del artículo.`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const liveAssignedPreview = resolveAssignedProfessional(form.faculty, form.campus);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Panel de Identificación Híbrida (solo en portal público cuando no está embebido) */}
      {!isEmbedded && !researcher && (
        <div
          style={{
            background: 'white',
            borderRadius: '20px',
            border: '1px solid #E2E8F0',
            padding: '26px 28px',
            boxShadow: '0 8px 28px rgba(15, 23, 42, 0.06)',
          }}
        >
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '20px' }}>
            {[
              { id: 'fast', label: '⚡ Ingreso Ágil por Cédula / Correo', icon: <UserCheck size={15} /> },
              { id: 'code', label: '🔎 Consultar Código ART-2026-XXXX', icon: <Search size={15} /> },
              { id: 'login', label: '🔐 Iniciar Sesión con Clave', icon: <Lock size={15} /> },
              { id: 'register', label: '✨ Crear Cuenta Docente con Clave', icon: <KeyRound size={15} /> },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setAuthTab(t.id as any);
                  setAuthMsg(null);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '9px 15px',
                  borderRadius: '11px',
                  border: authTab === t.id ? '2px solid #09843B' : '1px solid #CBD5E1',
                  background: authTab === t.id ? '#ECFDF5' : '#F8FAFC',
                  color: authTab === t.id ? '#064E24' : '#475569',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {t.icon} {t.label}
              </button>
            ))}
          </div>

          {authTab === 'fast' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleLookup();
              }}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '14px', alignItems: 'end' }}
            >
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '5px' }}>
                  Número de Cédula (Autocompleta de BD Investigadores)
                </label>
                <input
                  value={lookupDocId}
                  onChange={(e) => setLookupDocId(e.target.value)}
                  placeholder="Ej: 72239372"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '13.5px' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '5px' }}>
                  Correo Institucional (@unisimon.edu.co)
                </label>
                <input
                  type="email"
                  value={lookupEmail}
                  onChange={(e) => setLookupEmail(e.target.value)}
                  placeholder="nombre.apellido@unisimon.edu.co"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '13.5px' }}
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                style={{
                  padding: '11px 18px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#09843B',
                  color: 'white',
                  fontSize: '13.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {loading ? 'Consultando BD...' : 'Ingresar a Mis Artículos →'}
              </button>
            </form>
          )}

          {authTab === 'code' && (
            <form onSubmit={handleCodeSearch} style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'end' }}>
              <div style={{ flex: 1, minWidth: '250px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '5px' }}>
                  Código Único del Expediente de Artículo
                </label>
                <input
                  value={lookupCode}
                  onChange={(e) => setLookupCode(e.target.value)}
                  placeholder="Ej: ART-2026-0001"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '13.5px' }}
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                style={{ padding: '11px 20px', borderRadius: '10px', border: 'none', background: '#0F172A', color: 'white', fontSize: '13.5px', fontWeight: 800, cursor: 'pointer' }}
              >
                Consultar Estado
              </button>
            </form>
          )}

          {authTab === 'login' && (
            <form onSubmit={handleAccountLogin} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', alignItems: 'end' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '5px' }}>
                  Correo Institucional
                </label>
                <input
                  type="email"
                  required
                  value={accEmail}
                  onChange={(e) => setAccEmail(e.target.value)}
                  placeholder="investigador@unisimon.edu.co"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '13.5px' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '5px' }}>
                  Contraseña
                </label>
                <input
                  type="password"
                  required
                  value={accPassword}
                  onChange={(e) => setAccPassword(e.target.value)}
                  placeholder="••••••••"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '13.5px' }}
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                style={{ padding: '11px 18px', borderRadius: '10px', border: 'none', background: '#09843B', color: 'white', fontSize: '13.5px', fontWeight: 800, cursor: 'pointer' }}
              >
                {authBusy ? 'Validando...' : 'Iniciar Sesión'}
              </button>
            </form>
          )}

          {authTab === 'register' && (
            <form onSubmit={handleAccountRegister} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', alignItems: 'end' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '5px' }}>Nombre Completo *</label>
                <input
                  required
                  value={accFullName}
                  onChange={(e) => setAccFullName(e.target.value)}
                  placeholder="Nombre y Apellidos"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '5px' }}>Cédula *</label>
                <input
                  required
                  value={accDocId}
                  onChange={(e) => setAccDocId(e.target.value)}
                  placeholder="Documento sin puntos"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '5px' }}>Correo @unisimon.edu.co *</label>
                <input
                  type="email"
                  required
                  value={accEmail}
                  onChange={(e) => setAccEmail(e.target.value)}
                  placeholder="docente@unisimon.edu.co"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '5px' }}>Crear Contraseña *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={accPassword}
                  onChange={(e) => setAccPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                style={{ padding: '11px 18px', borderRadius: '10px', border: 'none', background: '#0F766E', color: 'white', fontSize: '13px', fontWeight: 800, cursor: 'pointer' }}
              >
                {authBusy ? 'Creando...' : 'Crear Cuenta Docente'}
              </button>
            </form>
          )}

          {authMsg && (
            <div
              style={{
                marginTop: '14px',
                padding: '10px 14px',
                borderRadius: '10px',
                background: authMsg.type === 'ok' ? '#ECFDF5' : '#FEF2F2',
                color: authMsg.type === 'ok' ? '#065F46' : '#991B1B',
                fontSize: '13px',
                fontWeight: 700,
              }}
            >
              {authMsg.text}
            </div>
          )}
        </div>
      )}

      {bannerMsg && (
        <div
          style={{
            padding: '13px 18px',
            borderRadius: '12px',
            background: bannerMsg.type === 'ok' ? '#ECFDF5' : '#FEF2F2',
            border: `1px solid ${bannerMsg.type === 'ok' ? '#10B981' : '#EF4444'}`,
            color: bannerMsg.type === 'ok' ? '#065F46' : '#991B1B',
            fontSize: '13.5px',
            fontWeight: 700,
          }}
        >
          {bannerMsg.text}
        </div>
      )}

      {/* Ficha del Investigador Identificado + Botón Nuevo Artículo */}
      {researcher && (
        <>
          <div
            style={{
              background: 'white',
              borderRadius: '18px',
              border: '1px solid #E2E8F0',
              padding: '20px 24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '16px',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 800,
                    padding: '3px 9px',
                    borderRadius: '99px',
                    background: researcher.foundInDb ? '#ECFDF5' : '#FFFBEB',
                    color: researcher.foundInDb ? '#065F46' : '#92400E',
                  }}
                >
                  {researcher.foundInDb ? '✓ Investigador Verificado en BD Institucional' : 'Registro Nuevo / Externo'}
                </span>
                {researcher.mincienciasCategory && (
                  <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '99px', background: '#EFF6FF', color: '#1D4ED8' }}>
                    {researcher.mincienciasCategory}
                  </span>
                )}
              </div>
              <h2 style={{ margin: '6px 0 4px', fontSize: '20px', fontWeight: 900, color: '#0F172A' }}>
                {researcher.name || 'Investigador(a) Unisimón'}
              </h2>
              <div style={{ fontSize: '12.5px', color: '#475569' }}>
                CC {researcher.docId || '—'} · {researcher.email} · <strong>{researcher.campus}</strong> · {researcher.faculty}
                {researcher.groupName ? ` · Grupo: ${researcher.groupName} (${researcher.groupCode})` : ''}
              </div>
              <div style={{ marginTop: '6px', fontSize: '12.5px', color: '#065F46', fontWeight: 700 }}>
                👤 Profesional de Publicaciones asignado a su Facultad/Sede: {researcher.assignedProfessionalName} ({researcher.assignedProfessionalEmail})
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  setForm((prev) => ({ ...prev, initialService: 'NONE' }));
                  setShowNewArticleModal(true);
                }}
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
                  boxShadow: '0 6px 18px rgba(9, 132, 59, 0.28)',
                }}
              >
                <Plus size={17} /> Registrar Nuevo Artículo (Expediente Único)
              </button>
              {!isEmbedded && (
                <button
                  type="button"
                  onClick={() => {
                    setResearcher(null);
                    setArticles([]);
                  }}
                  style={{
                    padding: '11px 14px',
                    borderRadius: '12px',
                    border: '1px solid #CBD5E1',
                    background: 'white',
                    color: '#475569',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Cambiar Investigador
                </button>
              )}
            </div>
          </div>

          {/* Barra Central de Solicitud Directa de Todos los Servicios Editoriales */}
          <div
            style={{
              background: 'white',
              borderRadius: '18px',
              border: '1px solid #E2E8F0',
              padding: '18px 22px',
              boxShadow: '0 4px 14px rgba(15, 23, 42, 0.03)',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#0F172A', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '12px' }}>
              ⚡ Solicitar Servicios Editoriales al Departamento de Publicaciones
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '10px' }}>
              <button
                type="button"
                onClick={() => {
                  setForm((prev) => ({ ...prev, initialService: 'SIMILITUD' }));
                  setShowNewArticleModal(true);
                }}
                style={{
                  display: 'flex', alignItems: 'center', gap: '9px', padding: '12px 14px',
                  borderRadius: '12px', border: '1.5px solid #BFDBFE', background: '#EFF6FF',
                  color: '#1E40AF', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer', textAlign: 'left',
                }}
              >
                <FileSearch size={18} style={{ flexShrink: 0 }} />
                <span>Solicitar Similitud<br /><small style={{ fontWeight: 600, opacity: 0.85 }}>Compilatio / iThenticate ≤20%</small></span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setForm((prev) => ({ ...prev, initialService: 'TRADUCCION' }));
                  setShowNewArticleModal(true);
                }}
                style={{
                  display: 'flex', alignItems: 'center', gap: '9px', padding: '12px 14px',
                  borderRadius: '12px', border: '1.5px solid #C7D2FE', background: '#EEF2FF',
                  color: '#3730A3', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer', textAlign: 'left',
                }}
              >
                <Languages size={18} style={{ flexShrink: 0 }} />
                <span>Solicitar Traducción<br /><small style={{ fontWeight: 600, opacity: 0.85 }}>Traducción y Estilo ENAGO</small></span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setForm((prev) => ({ ...prev, initialService: 'APC' }));
                  setShowNewArticleModal(true);
                }}
                style={{
                  display: 'flex', alignItems: 'center', gap: '9px', padding: '12px 14px',
                  borderRadius: '12px', border: '1.5px solid #A7F3D0', background: '#ECFDF5',
                  color: '#065F46', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer', textAlign: 'left',
                }}
              >
                <Receipt size={18} style={{ flexShrink: 0 }} />
                <span>Solicitar Pago APC<br /><small style={{ fontWeight: 600, opacity: 0.85 }}>Financiación Q1–Q4 Scopus</small></span>
              </button>

              <button
                type="button"
                onClick={() => setShowQuickJournalChecker(true)}
                style={{
                  display: 'flex', alignItems: 'center', gap: '9px', padding: '12px 14px',
                  borderRadius: '12px', border: '1.5px solid #FDE68A', background: '#FFFBEB',
                  color: '#92400E', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer', textAlign: 'left',
                }}
              >
                <ShieldCheck size={18} style={{ flexShrink: 0 }} />
                <span>Evaluar Revista<br /><small style={{ fontWeight: 600, opacity: 0.85 }}>Test Anti-Depredadoras (15 p.)</small></span>
              </button>

              <Link
                href="/solicitar-certificado"
                style={{
                  display: 'flex', alignItems: 'center', gap: '9px', padding: '12px 14px',
                  borderRadius: '12px', border: '1.5px solid #FBCFE8', background: '#FDF2F8',
                  color: '#9D174D', fontSize: '12.5px', fontWeight: 800, textDecoration: 'none', textAlign: 'left',
                }}
              >
                <Award size={18} style={{ flexShrink: 0 }} />
                <span>Solicitar Certificado<br /><small style={{ fontWeight: 600, opacity: 0.85 }}>Avales y Certificados Minciencias</small></span>
              </Link>

              <button
                type="button"
                onClick={() => {
                  setForm((prev) => ({ ...prev, initialService: 'REPORTE_METRIK' }));
                  setShowNewArticleModal(true);
                }}
                style={{
                  display: 'flex', alignItems: 'center', gap: '9px', padding: '12px 14px',
                  borderRadius: '12px', border: '1.5px solid #99F6E4', background: '#F0FDFA',
                  color: '#115E59', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer', textAlign: 'left',
                }}
              >
                <Megaphone size={18} style={{ flexShrink: 0 }} />
                <span>Reportar Publicación<br /><small style={{ fontWeight: 600, opacity: 0.85 }}>Cumplimiento Metas Metri-K</small></span>
              </button>
            </div>
          </div>

          {/* Lista de Expedientes Únicos del Investigador */}
          {articles.length === 0 ? (
            <div
              style={{
                background: 'white',
                borderRadius: '18px',
                border: '1px dashed #CBD5E1',
                padding: '44px 24px',
                textAlign: 'center',
              }}
            >
              <Sparkles size={36} color="#09843B" style={{ marginBottom: '10px' }} />
              <h3 style={{ margin: '0 0 6px', fontSize: '17px', fontWeight: 800, color: '#0F172A' }}>
                Aún no tiene expedientes de artículos registrados
              </h3>
              <p style={{ margin: '0 auto 18px', maxWidth: '620px', fontSize: '13px', color: '#64748B', lineHeight: 1.55 }}>
                Registre su artículo una sola vez. Sobre ese mismo expediente podrá verificar si la revista es depredadora, pedir Revisión de Similitud (hasta 3 intentos), solicitar Traducción ENAGO, gestionar Pago APC o reportar directamente su publicación indexada para cumplimiento de metas (incluso si no usó servicios previos).
              </p>
              <button
                type="button"
                onClick={() => setShowNewArticleModal(true)}
                style={{
                  padding: '11px 20px',
                  borderRadius: '11px',
                  border: 'none',
                  background: '#09843B',
                  color: 'white',
                  fontSize: '13.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                + Crear Mi Primer Expediente de Artículo
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {articles.map((art) => {
                const sim = art.similarityService;
                const tr = art.translationService;
                const apc = art.apcService;
                const rep = art.publicationReport;
                const lastSimAttempt = sim.attempts[sim.attempts.length - 1];

                return (
                  <div
                    key={art.id}
                    style={{
                      background: 'white',
                      borderRadius: '18px',
                      border: '1px solid #E2E8F0',
                      padding: '22px 24px',
                      boxShadow: '0 4px 14px rgba(15, 23, 42, 0.04)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
                      <div>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '6px' }}>
                          <span style={{ padding: '4px 10px', borderRadius: '8px', background: '#0F172A', color: 'white', fontSize: '12px', fontWeight: 800 }}>
                            {art.articleCode}
                          </span>
                          <span style={{ padding: '4px 9px', borderRadius: '8px', background: '#ECFDF5', color: '#065F46', fontSize: '11.5px', fontWeight: 800 }}>
                            {art.indexing} · {art.quartile}
                          </span>
                          {art.hasStudentCoauthors && (
                            <span style={{ padding: '4px 9px', borderRadius: '8px', background: '#EFF6FF', color: '#1E40AF', fontSize: '11.5px', fontWeight: 700 }}>
                              🎓 Coautoría Estudiantes
                            </span>
                          )}
                          <span style={{ fontSize: '12px', color: '#64748B' }}>
                            Atiende: <strong>{art.assignedProfessionalName}</strong>
                          </span>
                        </div>
                        <h3 style={{ margin: '0 0 4px', fontSize: '16.5px', fontWeight: 800, color: '#0F172A' }}>{art.title}</h3>
                        <div style={{ fontSize: '13px', color: '#475569' }}>
                          📰 <strong>{art.journalName}</strong> {art.issn ? `(ISSN ${art.issn})` : ''} {art.publisher ? `· ${art.publisher}` : ''}
                        </div>
                      </div>

                      {/* Tarjeta de Costo Institucional Acumulado */}
                      <div
                        style={{
                          padding: '10px 14px',
                          borderRadius: '12px',
                          background: '#F8FAFC',
                          border: '1px solid #E2E8F0',
                          textAlign: 'right',
                        }}
                      >
                        <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>
                          Inversión Institucional Acumulada
                        </div>
                        <div style={{ fontSize: '14.5px', fontWeight: 900, color: '#09843B', marginTop: '2px' }}>
                          {art.apcCostCOP === 0 && art.translationCostUSD === 0
                            ? '$0 (Sin costo financiero)'
                            : [
                                art.translationCostUSD > 0 ? `$${art.translationCostUSD.toLocaleString('en-US')} USD (ENAGO)` : '',
                                art.apcCostCOP > 0 ? `$${art.apcCostCOP.toLocaleString('es-CO')} COP (APC)` : '',
                              ]
                                .filter(Boolean)
                                .join(' + ')}
                        </div>
                      </div>
                    </div>

                    {/* Línea de Tiempo Interactiva de los 5 Módulos sobre el mismo Artículo (en cualquier orden) */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                        gap: '10px',
                      }}
                    >
                      {/* 0. Test Revista Depredadora */}
                      <div style={{ padding: '12px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>
                            <ShieldCheck size={15} color="#09843B" /> Idoneidad Revista
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '4px' }}>
                            {art.predatoryCheck?.completed
                              ? art.predatoryCheck.verdict === 'IDONEA'
                                ? '🟢 Revista Idónea'
                                : art.predatoryCheck.verdict === 'SEGUNDA_VERIFICACION'
                                  ? '🟡 2.ª Verificación'
                                  : '🔴 No Idónea'
                              : 'Pendiente evaluar (15 preg.)'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openServiceAction(art, 'REVISTA')}
                          style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', background: 'white', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer' }}
                        >
                          {art.predatoryCheck?.completed ? 'Ver / Actualizar Test' : 'Evaluar Revista'}
                        </button>
                      </div>

                      {/* 1. Similitud iThenticate */}
                      <div style={{ padding: '12px', borderRadius: '12px', background: sim.status === 'APROBADO' ? '#F0FDF4' : '#F8FAFC', border: `1px solid ${sim.status === 'APROBADO' ? '#BBF7D0' : '#E2E8F0'}`, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>
                            <FileSearch size={15} color="#2563EB" /> 1. Similitud (≤20%)
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '4px' }}>
                            Estado: <strong>{sim.status.replace(/_/g, ' ')}</strong>
                            {sim.latestPercentage != null && ` · ${sim.latestPercentage}% (Intento ${sim.currentAttempt}/3)`}
                          </div>
                          {lastSimAttempt?.reportPdfUrl && (
                            <a href={lastSimAttempt.reportPdfUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: '#2563EB', fontWeight: 700, marginTop: '3px' }}>
                              Reporte iThenticate <ExternalLink size={11} />
                            </a>
                          )}
                        </div>
                        {sim.status !== 'APROBADO' && sim.currentAttempt < 3 && (
                          <button
                            type="button"
                            onClick={() => openServiceAction(art, 'SIMILITUD')}
                            style={{ padding: '6px 10px', borderRadius: '8px', border: 'none', background: '#2563EB', color: 'white', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer' }}
                          >
                            {sim.currentAttempt === 0 ? 'Solicitar Similitud' : `Subir Intento ${sim.currentAttempt + 1}/3`}
                          </button>
                        )}
                      </div>

                      {/* 2. Traducción ENAGO */}
                      <div style={{ padding: '12px', borderRadius: '12px', background: tr.status === 'FINALIZADA' || tr.status === 'ENTREGADA_AUTOR' ? '#F0FDF4' : '#F8FAFC', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>
                            <Languages size={15} color="#4F46E5" /> 2. Traducción ENAGO
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '4px' }}>
                            Estado: <strong>{tr.status.replace(/_/g, ' ')}</strong>
                            {tr.inquiryCode ? ` · ${tr.inquiryCode}` : ''}
                            {tr.unisilCode ? ` · ${tr.unisilCode}` : ''}
                          </div>
                          {tr.translatedFileUrl && (
                            <a href={tr.translatedFileUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: '#4F46E5', fontWeight: 700, marginTop: '3px' }}>
                              Descargar Artículo Traducido <ExternalLink size={11} />
                            </a>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => openServiceAction(art, 'TRADUCCION')}
                          style={{
                            padding: '6px 10px',
                            borderRadius: '8px',
                            border: tr.active && tr.status !== 'RECHAZADA_DIRECCION' ? '1px solid #C7D2FE' : 'none',
                            background: tr.active && tr.status !== 'RECHAZADA_DIRECCION' ? 'white' : '#4F46E5',
                            color: tr.active && tr.status !== 'RECHAZADA_DIRECCION' ? '#4F46E5' : 'white',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {!tr.active || tr.status === 'RECHAZADA_DIRECCION' ? 'Solicitar Traducción' : 'Solicitar / Actualizar'}
                        </button>
                      </div>

                      {/* 3. Pago APC */}
                      <div style={{ padding: '12px', borderRadius: '12px', background: apc.status === 'PAGADO' ? '#F0FDF4' : '#F8FAFC', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>
                            <Receipt size={15} color="#09843B" /> 3. Pago APC
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '4px' }}>
                            Estado: <strong>{apc.status.replace(/_/g, ' ')}</strong>
                          </div>
                          {apc.paymentSupportUrl && (
                            <a href={apc.paymentSupportUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: '#09843B', fontWeight: 700, marginTop: '3px' }}>
                              Soporte de Pago APC <ExternalLink size={11} />
                            </a>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => openServiceAction(art, 'APC')}
                          style={{
                            padding: '6px 10px',
                            borderRadius: '8px',
                            border: apc.active && apc.status !== 'DEVUELTO_CORRECCION' ? '1px solid #A7F3D0' : 'none',
                            background: apc.active && apc.status !== 'DEVUELTO_CORRECCION' ? 'white' : '#09843B',
                            color: apc.active && apc.status !== 'DEVUELTO_CORRECCION' ? '#09843B' : 'white',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {apc.status === 'DEVUELTO_CORRECCION'
                            ? 'Subsanar Soportes APC'
                            : !apc.active
                              ? 'Solicitar Pago APC'
                              : 'Actualizar / Soportes APC'}
                        </button>
                      </div>

                      {/* 4. Notificación Publicación / Metas Metri-K */}
                      <div style={{ padding: '12px', borderRadius: '12px', background: rep.active ? '#ECFDF5' : '#F8FAFC', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>
                            <Megaphone size={15} color="#0D9488" /> 4. Reporte Publicación
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '4px' }}>
                            {rep.active ? `${rep.articleStage} · ${rep.status}` : 'Sin notificar publicación'}
                          </div>
                          {rep.doi && <div style={{ fontSize: '11px', color: '#0F766E', fontWeight: 700 }}>DOI: {rep.doi}</div>}
                        </div>
                        <button
                          type="button"
                          onClick={() => openServiceAction(art, 'REPORTE_METRIK')}
                          style={{ padding: '6px 10px', borderRadius: '8px', border: 'none', background: '#0D9488', color: 'white', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer' }}
                        >
                          {rep.active ? 'Actualizar DOI / Estado' : 'Notificar Publicación'}
                        </button>
                      </div>

                      {/* 5. Solicitud de Certificado / Aval */}
                      <div style={{ padding: '12px', borderRadius: '12px', background: '#FDF2F8', border: '1px solid #FBCFE8', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 800, color: '#831843' }}>
                            <Award size={15} color="#DB2777" /> 5. Certificado / Aval
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#9D174D', marginTop: '4px' }}>
                            Certificación o aval institucional Minciencias
                          </div>
                        </div>
                        <Link
                          href={`/solicitar-certificado?origin=externo&title=${encodeURIComponent(art.title)}&year=${encodeURIComponent(String(art.year || new Date().getFullYear()))}`}
                          style={{
                            padding: '6px 10px', borderRadius: '8px', background: '#DB2777',
                            color: 'white', fontSize: '11.5px', fontWeight: 700, textDecoration: 'none', textAlign: 'center',
                          }}
                        >
                          Solicitar Certificado →
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* MODAL 0: Verificador Rápido de Revistas sin crear expediente previo */}
      {showQuickJournalChecker && (
        <div
          onClick={() => setShowQuickJournalChecker(false)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.65)', zIndex: 1000,
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '18px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'white', borderRadius: '20px', width: '100%', maxWidth: '900px',
              maxHeight: '90vh', overflowY: 'auto', padding: '24px 26px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 900, color: '#0F172A' }}>
                🛡️ Evaluador de Idoneidad de Revista Científica (SCImago / Scopus / DOAJ)
              </h2>
              <button
                type="button"
                onClick={() => setShowQuickJournalChecker(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={22} />
              </button>
            </div>
            <JournalPredatoryChecker />
          </div>
        </div>
      )}

      {/* MODAL 1: Crear Nuevo Expediente Único de Artículo (Cero Redundancia) */}
      {showNewArticleModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '18px',
          }}
        >
          <div
            style={{
              background: 'white',
              borderRadius: '20px',
              width: '100%',
              maxWidth: '920px',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '26px 28px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 900, color: '#0F172A' }}>
                  📄 Nuevo Expediente Único de Artículo Científico
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: '12.5px', color: '#64748B' }}>
                  Diligencie los datos maestros una sola vez. Nunca tendrá que repetirlos al pedir Similitud, Traducción, APC o Reporte Metri-K.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewArticleModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={22} />
              </button>
            </div>

            <form onSubmit={handleCreateArticle} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Bloque 1: Autor y Adscripción */}
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#09843B', marginBottom: '10px' }}>
                  1. DATOS DEL AUTOR E INVESTIGACIÓN (Autocompletados desde BD Investigadores)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Cédula *</label>
                    <input required value={form.docId} onChange={(e) => setForm({ ...form, docId: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Nombres y Apellidos *</label>
                    <input required value={form.authorName} onChange={(e) => setForm({ ...form, authorName: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Correo @unisimon.edu.co *</label>
                    <input type="email" required value={form.authorEmail} onChange={(e) => setForm({ ...form, authorEmail: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Sede *</label>
                    <select value={form.campus} onChange={(e) => setForm({ ...form, campus: e.target.value as any })} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}>
                      <option value="Barranquilla">Barranquilla</option>
                      <option value="Cúcuta">Cúcuta</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Facultad / Departamento *</label>
                    <select value={form.faculty} onChange={(e) => setForm({ ...form, faculty: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}>
                      {CANONICAL_FACULTIES.map((f) => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Programa Académico</label>
                    <input value={form.program} onChange={(e) => setForm({ ...form, program: e.target.value })} placeholder="Ej: Medicina, Psicología..." style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Grupo de Investigación</label>
                    <input
                      list="usb-groups-list"
                      value={form.groupName}
                      onChange={(e) => {
                        const val = e.target.value;
                        const matched = groups.find((g) => g.name.toLowerCase() === val.toLowerCase());
                        setForm({ ...form, groupName: val, groupCode: matched ? matched.code : form.groupCode });
                      }}
                      placeholder="Nombre del grupo..."
                      style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}
                    />
                    <datalist id="usb-groups-list">
                      {groups.map((g) => (
                        <option key={g.code} value={g.name}>{g.code}</option>
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>ORCID</label>
                    <input value={form.orcid} onChange={(e) => setForm({ ...form, orcid: e.target.value })} placeholder="https://orcid.org/0000-..." style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }} />
                  </div>
                </div>
                <div style={{ marginTop: '8px', fontSize: '12px', color: '#065F46', fontWeight: 700 }}>
                  ↳ Se enrutará automáticamente a: <strong>{liveAssignedPreview.professionalName}</strong> ({liveAssignedPreview.professionalEmail})
                </div>
              </div>

              {/* Bloque 2: Artículo, Revista, Liderazgo y Coautoría Estudiantil */}
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                  <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#09843B' }}>
                    2. DATOS DEL ARTÍCULO, REVISTA DESTINO Y COAUTORÍA
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={async () => {
                        const q = prompt('Ingrese el DOI (ej. 10.1038/s41598-026-43638-x) o el EID de Scopus (ej. 2-s2.0-85185721685):');
                        if (!q || !q.trim()) return;
                        const res = await fetch(`/api/live-sync?action=lookup-article&query=${encodeURIComponent(q.trim())}`);
                        const meta = await res.json();
                        if (!res.ok || !meta.found) {
                          alert('No se encontró ese DOI o EID en Scopus ni Crossref.');
                          return;
                        }
                        setForm((prev) => ({
                          ...prev,
                          title: meta.title || prev.title,
                          journalName: meta.journalName || prev.journalName,
                          publisher: meta.publisher || prev.publisher,
                          issn: meta.issn || prev.issn,
                          quartile: (meta.quartile || prev.quartile) as QuartileType,
                        }));
                      }}
                      style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid #FDBA74', background: '#FFF7ED', color: '#C2410C', fontSize: '11.5px', fontWeight: 800, cursor: 'pointer' }}
                    >
                      🔬 Autocompletar por DOI / EID Scopus
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const q = (form.issn || form.journalName || prompt('Ingrese el ISSN o nombre de la revista destino:') || '').trim();
                        if (!q) return;
                        const res = await fetch(`/api/live-sync?action=lookup-journal&query=${encodeURIComponent(q)}`);
                        const jMeta = await res.json();
                        if (!res.ok || !jMeta.found) {
                          alert('No se encontró esa revista en Scopus / OpenAlex.');
                          return;
                        }
                        setForm((prev) => ({
                          ...prev,
                          journalName: jMeta.title || prev.journalName,
                          publisher: jMeta.publisher || prev.publisher,
                          issn: jMeta.issnOnline || jMeta.issnPrint || prev.issn,
                          quartile: (jMeta.quartile || prev.quartile) as QuartileType,
                          isOpenAccess: Boolean(jMeta.openAccess),
                          journalUrl: jMeta.scopusUrl || prev.journalUrl,
                        }));
                      }}
                      style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid #BAE6FD', background: '#F0F9FF', color: '#0369A1', fontSize: '11.5px', fontWeight: 800, cursor: 'pointer' }}
                    >
                      🔎 Verificar ISSN / Revista en Scopus
                    </button>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '10px', marginBottom: '10px' }}>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Título Completo del Artículo *</label>
                    <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Título exacto del manuscrito o artículo publicado" style={{ width: '100%', padding: '9px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Revista Destino *</label>
                    <input required value={form.journalName} onChange={(e) => setForm({ ...form, journalName: e.target.value })} placeholder="Nombre oficial de la revista" style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Editorial (Publisher)</label>
                    <input value={form.publisher} onChange={(e) => setForm({ ...form, publisher: e.target.value })} placeholder="Elsevier, Springer, Taylor & Francis..." style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>ISSN</label>
                    <input value={form.issn} onChange={(e) => setForm({ ...form, issn: e.target.value })} placeholder="XXXX-XXXX" style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Indexación *</label>
                    <select value={form.indexing} onChange={(e) => setForm({ ...form, indexing: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}>
                      <option value="Scopus">Scopus</option>
                      <option value="WoS">Web of Science (WoS)</option>
                      <option value="Scopus y WoS">Ambos (Scopus y WoS)</option>
                      <option value="Publindex">Publindex</option>
                      <option value="Otra">Otra</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Cuartil *</label>
                    <select value={form.quartile} onChange={(e) => setForm({ ...form, quartile: e.target.value as QuartileType })} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}>
                      <option value="Q1">Q1</option>
                      <option value="Q2">Q2</option>
                      <option value="Q3">Q3</option>
                      <option value="Q4">Q4</option>
                      <option value="S/C">S/C</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '11.5px', fontWeight: 700 }}>URL Oficial Revista</label>
                    <input value={form.journalUrl} onChange={(e) => setForm({ ...form, journalUrl: e.target.value })} placeholder="https://..." style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }} />
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', marginTop: '12px', fontSize: '12.5px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                    <input type="checkbox" checked={form.correspondingAuthorIsUSB} onChange={(e) => setForm({ ...form, correspondingAuthorIsUSB: e.target.checked })} />
                    Autor de correspondencia es Unisimón
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                    <input type="checkbox" checked={form.isOpenAccess} onChange={(e) => setForm({ ...form, isOpenAccess: e.target.checked })} />
                    Revista Open Access
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                    <input type="checkbox" checked={form.internationalCoauthorship} onChange={(e) => setForm({ ...form, internationalCoauthorship: e.target.checked })} />
                    Coautoría Internacional
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontWeight: 700, color: '#1E40AF' }}>
                    <input type="checkbox" checked={form.hasStudentCoauthors} onChange={(e) => setForm({ ...form, hasStudentCoauthors: e.target.checked })} />
                    🎓 Incluye Coautoría con Estudiantes
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                    <input type="checkbox" checked={form.hasProject} onChange={(e) => setForm({ ...form, hasProject: e.target.checked })} />
                    Derivado de Proyecto de Investigación
                  </label>
                </div>

                {form.hasStudentCoauthors && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '10px' }}>
                    <input value={form.studentNames} onChange={(e) => setForm({ ...form, studentNames: e.target.value })} placeholder="Nombre(s) de estudiante(s) coautor(es)" style={{ padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }} />
                    <input value={form.studentPrograms} onChange={(e) => setForm({ ...form, studentPrograms: e.target.value })} placeholder="Programa(s) académico(s) de los estudiantes" style={{ padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }} />
                  </div>
                )}

                {form.hasProject && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '10px' }}>
                    <input value={form.projectName} onChange={(e) => setForm({ ...form, projectName: e.target.value })} placeholder="Nombre o código del proyecto que tributa" style={{ padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }} />
                    <input value={form.fundingEntity} onChange={(e) => setForm({ ...form, fundingEntity: e.target.value })} placeholder="Entidad financiadora / patrocinadora" style={{ padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }} />
                  </div>
                )}
              </div>

              {/* Bloque 3: ¿Qué desea activar hoy sobre este artículo? */}
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#ECFDF5', border: '1px solid #A7F3D0' }}>
                <label style={{ fontSize: '12.5px', fontWeight: 800, color: '#065F46', display: 'block', marginBottom: '8px' }}>
                  3. ¿QUÉ PROCESO DESEA ACTIVAR AHORA? (Puede iniciar por cualquiera o solo guardar el expediente)
                </label>
                <select
                  value={form.initialService}
                  onChange={(e) => setForm({ ...form, initialService: e.target.value as any })}
                  style={{ width: '100%', padding: '10px', borderRadius: '10px', border: '1px solid #10B981', fontSize: '13px', fontWeight: 700, background: 'white' }}
                >
                  <option value="SIMILITUD">🔍 Solicitar Revisión de Similitud (iThenticate ≤ 20%)</option>
                  <option value="TRADUCCION">🌐 Solicitar Traducción / Revisión de Idioma (ENAGO)</option>
                  <option value="APC">🧾 Solicitar Pago de APC (Artículo aceptado)</option>
                  <option value="REPORTE_METRIK">📢 Notificar Artículo Postulado / Aceptado / Publicado / Indexado (Sin apoyo financiero: $0)</option>
                  <option value="NONE">📁 Solo crear expediente y evaluar revista primero</option>
                </select>

                {(form.initialService === 'SIMILITUD' || form.initialService === 'TRADUCCION') && (
                  <div style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                    {form.initialService === 'TRADUCCION' && (
                      <div>
                        <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Modalidad de Servicio ENAGO</label>
                        <select value={form.translationServiceType} onChange={(e) => setForm({ ...form, translationServiceType: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px', background: 'white' }}>
                          <option value="Traducción + Edición">Traducción + Edición</option>
                          <option value="Corrección de estilo">Corrección de estilo (Inglés)</option>
                          <option value="Edición sustantiva">Edición sustantiva</option>
                        </select>
                      </div>
                    )}
                    <div>
                      <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Adjuntar Manuscrito (.docx / .pdf)</label>
                      <input
                        type="file"
                        accept=".doc,.docx,.pdf"
                        onChange={(e) => e.target.files?.[0] && uploadFile('manuscript', e.target.files[0])}
                        style={{ width: '100%', fontSize: '12px', marginTop: '4px' }}
                      />
                      {uploadedFiles.manuscript && <div style={{ fontSize: '11px', color: '#065F46', fontWeight: 700 }}>✓ {uploadedFiles.manuscript.fileName}</div>}
                    </div>
                  </div>
                )}

                {form.initialService === 'APC' && (
                  <div style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '11.5px', fontWeight: 700 }}>N.º Factura (Invoice)</label>
                      <input value={form.invoiceNumber} onChange={(e) => setForm({ ...form, invoiceNumber: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px', background: 'white' }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Moneda y Monto Factura</label>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} style={{ padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', background: 'white' }}>
                          <option value="USD">USD</option>
                          <option value="CHF">CHF</option>
                          <option value="EUR">EUR</option>
                          <option value="GBP">GBP</option>
                        </select>
                        <input type="number" step="0.01" value={form.invoiceAmountOriginal} onChange={(e) => setForm({ ...form, invoiceAmountOriginal: e.target.value })} placeholder="Ej: 2500" style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', background: 'white' }} />
                      </div>
                    </div>
                    <div>
                      <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Carta Aceptación</label>
                      <input type="file" onChange={(e) => e.target.files?.[0] && uploadFile('acceptance_letter', e.target.files[0])} style={{ fontSize: '11.5px' }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Factura APC</label>
                      <input type="file" onChange={(e) => e.target.files?.[0] && uploadFile('apc_invoice', e.target.files[0])} style={{ fontSize: '11.5px' }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Formato Transferencia / PG01</label>
                      <input type="file" onChange={(e) => e.target.files?.[0] && uploadFile('pg01_transfer', e.target.files[0])} style={{ fontSize: '11.5px' }} />
                    </div>
                  </div>
                )}

                {form.initialService === 'REPORTE_METRIK' && (
                  <div style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '11.5px', fontWeight: 700 }}>Estado del Artículo *</label>
                      <select value={form.articleStage} onChange={(e) => setForm({ ...form, articleStage: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', background: 'white', fontSize: '12.5px' }}>
                        <option value="POSTULADO">Postulado (Corte Mayo)</option>
                        <option value="ACEPTADO">Aceptado</option>
                        <option value="PUBLICADO">Publicado</option>
                        <option value="INDEXADO">Indexado en Scopus / WoS (Corte Noviembre)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '11.5px', fontWeight: 700 }}>DOI</label>
                      <input value={form.doi} onChange={(e) => setForm({ ...form, doi: e.target.value })} placeholder="10.xxxx/..." style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', background: 'white', fontSize: '12.5px' }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '11.5px', fontWeight: 700 }}>EID Scopus (Opcional)</label>
                      <input value={form.eidScopus} onChange={(e) => setForm({ ...form, eidScopus: e.target.value })} placeholder="2-s2.0-..." style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', background: 'white', fontSize: '12.5px' }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '11.5px', fontWeight: 700 }}>PDF para Repositorio Bonga</label>
                      <input type="file" accept=".pdf" onChange={(e) => e.target.files?.[0] && uploadFile('published_pdf', e.target.files[0])} style={{ fontSize: '11.5px' }} />
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" onClick={() => setShowNewArticleModal(false)} style={{ padding: '10px 16px', borderRadius: '10px', border: '1px solid #CBD5E1', background: 'white', fontWeight: 700, cursor: 'pointer' }}>
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting || Boolean(uploadingField)}
                  style={{ padding: '10px 22px', borderRadius: '10px', border: 'none', background: '#09843B', color: 'white', fontWeight: 800, cursor: 'pointer' }}
                >
                  {submitting ? 'Radicando...' : uploadingField ? 'Subiendo adjunto...' : 'Guardar Expediente y Radicar →'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Activar / Actualizar un Servicio sobre Artículo Existente (Cero Redundancia) */}
      {activeServiceModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '18px',
          }}
        >
          <div
            style={{
              background: 'white',
              borderRadius: '20px',
              width: '100%',
              maxWidth: activeServiceModal.service === 'REVISTA' ? '960px' : '640px',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '24px 26px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div>
                <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#09843B' }}>
                  {activeServiceModal.article.articleCode} · DATOS DEL ARTÍCULO REUTILIZADOS AUTOMÁTICAMENTE
                </div>
                <h3 style={{ margin: '2px 0 0', fontSize: '17px', fontWeight: 900, color: '#0F172A' }}>
                  {activeServiceModal.article.title}
                </h3>
              </div>
              <button type="button" onClick={() => setActiveServiceModal(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}>
                <X size={22} />
              </button>
            </div>

            {activeServiceModal.service === 'REVISTA' ? (
              <JournalPredatoryChecker
                compact
                initialJournalName={activeServiceModal.article.journalName}
                initialPublisher={activeServiceModal.article.publisher}
                initialIssn={activeServiceModal.article.issn}
                initialQuartile={activeServiceModal.article.quartile}
                initialAnswers={activeServiceModal.article.predatoryCheck?.answers || {}}
                initialResponsibilityAccepted={activeServiceModal.article.predatoryCheck?.responsibilityAccepted || false}
                onSaveResult={async ({ answers, responsibilityAccepted }) => {
                  const res = await fetch('/api/public/researcher-portal', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      action: 'activate_or_update_service',
                      articleId: activeServiceModal.article.id,
                      service: 'REVISTA',
                      answers,
                      responsibilityAccepted,
                    }),
                  });
                  const data = await res.json();
                  if (res.ok) {
                    setArticles((prev) => prev.map((a) => (a.id === data.article.id ? data.article : a)));
                    setActiveServiceModal(null);
                    setBannerMsg({ type: 'ok', text: `Evaluación de revista guardada en ${data.article.articleCode}.` });
                  }
                }}
              />
            ) : (
              <form onSubmit={handleSubmitServiceOnExisting} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {activeServiceModal.service === 'SIMILITUD' && (
                  <>
                    <div style={{ padding: '12px', borderRadius: '10px', background: '#EFF6FF', fontSize: '12.5px', color: '#1E40AF' }}>
                      Enviando <strong>Intento {(activeServiceModal.article.similarityService?.attempts?.length || 0) + 1} de 3</strong> al profesional <strong>{activeServiceModal.article.assignedProfessionalName}</strong>. Meta institucional: <strong>≤ 20%</strong>.
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Adjuntar Manuscrito (.docx / .pdf) *</label>
                      <input type="file" required accept=".doc,.docx,.pdf" onChange={(e) => e.target.files?.[0] && uploadFile('svc_manuscript', e.target.files[0], activeServiceModal.article.articleCode)} />
                      {uploadedFiles.svc_manuscript && <div style={{ fontSize: '11.5px', color: '#065F46', fontWeight: 700, marginTop: '4px' }}>✓ {uploadedFiles.svc_manuscript.fileName}</div>}
                    </div>
                  </>
                )}

                {activeServiceModal.service === 'TRADUCCION' && (
                  <>
                    {(activeServiceModal.article.quartile === 'Q3' || activeServiceModal.article.quartile === 'Q4') && (
                      <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#FFFBEB', border: '1px solid #F59E0B', fontSize: '12px', color: '#92400E', fontWeight: 600 }}>
                        ⚠️ Nota Lineamiento 2026: La revista está registrada en {activeServiceModal.article.quartile}. El servicio ENAGO prioriza revistas Q1 y Q2; su solicitud quedará sujeta a revisión de Dirección de Investigación.
                      </div>
                    )}
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Tipo de Servicio ENAGO *</label>
                      <select value={svcTransType} onChange={(e) => setSvcTransType(e.target.value)} style={{ width: '100%', padding: '9px', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                        <option value="Traducción + Edición">Traducción + Edición</option>
                        <option value="Corrección de estilo">Corrección de estilo</option>
                        <option value="Edición sustantiva">Edición sustantiva</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Manuscrito para Cotizar en ENAGO *</label>
                      <input type="file" required accept=".doc,.docx,.pdf" onChange={(e) => e.target.files?.[0] && uploadFile('svc_manuscript', e.target.files[0], activeServiceModal.article.articleCode)} />
                    </div>
                  </>
                )}

                {activeServiceModal.service === 'APC' && (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <label style={{ fontSize: '12px', fontWeight: 700 }}>Editorial Beneficiaria *</label>
                        <input required value={svcPublisher} onChange={(e) => setSvcPublisher(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                      </div>
                      <div>
                        <label style={{ fontSize: '12px', fontWeight: 700 }}>Número de Factura *</label>
                        <input required value={svcInvoiceNum} onChange={(e) => setSvcInvoiceNum(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                      </div>
                      <div>
                        <label style={{ fontSize: '12px', fontWeight: 700 }}>Moneda</label>
                        <select value={svcCurrency} onChange={(e) => setSvcCurrency(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                          <option value="USD">USD</option>
                          <option value="CHF">CHF</option>
                          <option value="EUR">EUR</option>
                          <option value="GBP">GBP</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ fontSize: '12px', fontWeight: 700 }}>Valor Factura en Divisa *</label>
                        <input type="number" step="0.01" required value={svcInvoiceAmount} onChange={(e) => setSvcInvoiceAmount(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                      </div>
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, display: 'block' }}>1. Carta Oficial de Aceptación</label>
                      <input type="file" onChange={(e) => e.target.files?.[0] && uploadFile('svc_acceptance', e.target.files[0], activeServiceModal.article.articleCode)} />
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, display: 'block' }}>2. Factura / Invoice APC</label>
                      <input type="file" onChange={(e) => e.target.files?.[0] && uploadFile('svc_invoice', e.target.files[0], activeServiceModal.article.articleCode)} />
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, display: 'block' }}>3. Formato Transferencia Internacional / PG01</label>
                      <input type="file" onChange={(e) => e.target.files?.[0] && uploadFile('svc_pg01', e.target.files[0], activeServiceModal.article.articleCode)} />
                    </div>
                  </>
                )}

                {activeServiceModal.service === 'REPORTE_METRIK' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700 }}>Estado Actual *</label>
                      <select value={svcStage} onChange={(e) => setSvcStage(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                        <option value="POSTULADO">Postulado (Corte Semestre 1 - Mayo)</option>
                        <option value="ACEPTADO">Aceptado</option>
                        <option value="PUBLICADO">Publicado</option>
                        <option value="INDEXADO">Indexado en Scopus / WoS (Corte Noviembre)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700 }}>Año / Mes Publicación</label>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <input type="number" value={svcYear} onChange={(e) => setSvcYear(e.target.value)} style={{ width: '90px', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                        <input value={svcMonth} onChange={(e) => setSvcMonth(e.target.value)} placeholder="Ej: Octubre" style={{ flex: 1, padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                      </div>
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700 }}>DOI</label>
                      <input value={svcDoi} onChange={(e) => setSvcDoi(e.target.value)} placeholder="10.xxxx/..." style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700 }}>Volumen / Número</label>
                      <input value={svcVolume} onChange={(e) => setSvcVolume(e.target.value)} placeholder="Vol. 18(2)" style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700 }}>EID Scopus</label>
                      <input value={svcEid} onChange={(e) => setSvcEid(e.target.value)} placeholder="2-s2.0-..." style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700 }}>URL Pública del Artículo</label>
                      <input value={svcPublicUrl} onChange={(e) => setSvcPublicUrl(e.target.value)} placeholder="https://..." style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
                    </div>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <label style={{ fontSize: '12px', fontWeight: 700, display: 'block' }}>PDF Publicado / Versión Aceptada (Repositorio Bonga)</label>
                      <input type="file" accept=".pdf" onChange={(e) => e.target.files?.[0] && uploadFile('svc_pdf', e.target.files[0], activeServiceModal.article.articleCode)} />
                    </div>
                  </div>
                )}

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Comentarios u Observaciones del Investigador</label>
                  <textarea rows={2} value={svcNotes} onChange={(e) => setSvcNotes(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12.5px' }} />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                  <button type="button" onClick={() => setActiveServiceModal(null)} style={{ padding: '9px 15px', borderRadius: '9px', border: '1px solid #CBD5E1', background: 'white', fontWeight: 700, cursor: 'pointer' }}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={submitting || Boolean(uploadingField)} style={{ padding: '9px 20px', borderRadius: '9px', border: 'none', background: '#09843B', color: 'white', fontWeight: 800, cursor: 'pointer' }}>
                    {submitting ? 'Enviando...' : uploadingField ? 'Subiendo archivo...' : 'Radicar en este Expediente →'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
