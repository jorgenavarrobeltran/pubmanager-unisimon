'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import JournalPredatoryChecker from '@/components/JournalPredatoryChecker';
import ReadAndPublishAdvisor from '@/components/ReadAndPublishAdvisor';
import type { QuartileType, ScientificArticle } from '@/lib/articlesTypesAndConstants';
import {
  FileSearch,
  Languages,
  Receipt,
  Megaphone,
  Handshake,
  ShieldCheck,
  Award,
  CheckCircle2,
  Upload,
  Sparkles,
  ExternalLink,
  RefreshCw,
  ArrowRight,
  Clock,
  Mail,
  BookOpen,
} from 'lucide-react';

type ServiceKey =
  | 'similitud'
  | 'traduccion'
  | 'apc'
  | 'publicacion'
  | 'mentoria'
  | 'revista'
  | 'libro'
  | 'mis-tramites';

const SERVICE_CARDS: Array<{
  key: ServiceKey;
  title: string;
  subtitle: string;
  color: string;
  bg: string;
  border: string;
  icon: any;
}> = [
  {
    key: 'similitud',
    title: '1. Revisión de Similitud',
    subtitle: 'Compilatio Magister+ (meta ≤ 20%)',
    color: '#1D4ED8',
    bg: '#EFF6FF',
    border: '#BFDBFE',
    icon: FileSearch,
  },
  {
    key: 'traduccion',
    title: '2. Traducción y Estilo',
    subtitle: 'Traducción o edición científica ENAGO',
    color: '#4338CA',
    bg: '#EEF2FF',
    border: '#C7D2FE',
    icon: Languages,
  },
  {
    key: 'apc',
    title: '3. Pago de APC',
    subtitle: 'Financiación de publicación Q1–Q4',
    color: '#065F46',
    bg: '#ECFDF5',
    border: '#A7F3D0',
    icon: Receipt,
  },
  {
    key: 'publicacion',
    title: '4. Notificar Publicación',
    subtitle: 'Reporte de DOI / Scopus para Metri-K',
    color: '#0F766E',
    bg: '#F0FDFA',
    border: '#99F6E4',
    icon: Megaphone,
  },
  {
    key: 'mentoria',
    title: '5. Agendar Mentoría',
    subtitle: 'Asesoría personalizada en publicación',
    color: '#7C3AED',
    bg: '#F5F3FF',
    border: '#DDD6FE',
    icon: Handshake,
  },
  {
    key: 'revista',
    title: '6. Evaluar Revista',
    subtitle: 'Verificador SCImago / Scopus / DOAJ',
    color: '#B45309',
    bg: '#FFFBEB',
    border: '#FDE68A',
    icon: ShieldCheck,
  },
  {
    key: 'libro',
    title: '7. Postular Libro / Cap.',
    subtitle: 'Sello Editorial Unisimón (Flujo OMP)',
    color: '#065F46',
    bg: '#F0FDF4',
    border: '#86EFAC',
    icon: BookOpen,
  },
];

function SolicitarServiciosInner() {
  const { hasAccess } = useAuth();
  const searchParams = useSearchParams();
  const initialParam = (searchParams.get('servicio') || 'similitud') as ServiceKey;

  const [activeService, setActiveService] = useState<ServiceKey>(
    ['similitud', 'traduccion', 'apc', 'publicacion', 'mentoria', 'revista', 'libro', 'mis-tramites'].includes(initialParam)
      ? initialParam
      : 'similitud'
  );

  useEffect(() => {
    const p = searchParams.get('servicio') as ServiceKey | null;
    if (p && ['similitud', 'traduccion', 'apc', 'publicacion', 'mentoria', 'revista', 'libro', 'mis-tramites'].includes(p)) {
      setActiveService(p);
      setSuccessMsg(null);
      setErrorMsg(null);
    }
  }, [searchParams]);

  const [loading, setLoading] = useState(true);
  const [docente, setDocente] = useState<any>(null);
  const [articles, setArticles] = useState<ScientificArticle[]>([]);
  const [mentoringList, setMentoringList] = useState<any[]>([]);
  const [certificatesList, setCertificatesList] = useState<any[]>([]);
  const [bookSubmissionsList, setBookSubmissionsList] = useState<any[]>([]);
  const [bookSubType, setBookSubType] = useState('libro_investigacion');
  const [bookTitle, setBookTitle] = useState('');
  const [bookProject, setBookProject] = useState('');
  const [bookSynopsis, setBookSynopsis] = useState('');
  const [bookCoauthors, setBookCoauthors] = useState('');
  const [bookPages, setBookPages] = useState('160');

  // Link to existing article vs create new
  const [articleMode, setArticleMode] = useState<'new' | 'existing'>('new');
  const [selectedArticleId, setSelectedArticleId] = useState<string>('');

  // Shared manuscript metadata (only asked when creating a new article)
  const [title, setTitle] = useState('');
  const [journalName, setJournalName] = useState('');
  const [issn, setIssn] = useState('');
  const [publisher, setPublisher] = useState('');
  const [quartile, setQuartile] = useState<QuartileType>('Q1');
  const [language, setLanguage] = useState('Inglés');
  const [hasStudents, setHasStudents] = useState(false);
  const [studentNames, setStudentNames] = useState('');

  // Service-specific fields
  const [transType, setTransType] = useState('Traducción + Edición');
  const [currency, setCurrency] = useState('USD');
  const [invoiceAmount, setInvoiceAmount] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [correspondingIsUSB, setCorrespondingIsUSB] = useState(true);
  const [pubStage, setPubStage] = useState('PUBLICADO');
  const [pubYear, setPubYear] = useState(String(new Date().getFullYear()));
  const [doi, setDoi] = useState('');
  const [eidScopus, setEidScopus] = useState('');
  const [publicUrl, setPublicUrl] = useState('');
  const [notes, setNotes] = useState('');

  // Mentoring fields
  const [mentoringTopic, setMentoringTopic] = useState('Estrategia de publicación en revista Q1 / Q2 Scopus');
  const [mentoringMethod, setMentoringMethod] = useState('Teams');
  const [mentoringDate, setMentoringDate] = useState(new Date().toISOString().slice(0, 10));
  const [mentoringNotes, setMentoringNotes] = useState('');

  // File uploads
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<Record<string, { url: string; fileName: string }>>({});

  // Status feedback
  const [submitting, setSubmitting] = useState(false);
  const [lookingUpJournal, setLookingUpJournal] = useState(false);
  const [lookingUpDoi, setLookingUpDoi] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/docente-services', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setDocente(data.docente);
        setArticles(data.articles || []);
        setMentoringList(data.mentoring || []);
        setCertificatesList(data.certificates || []);
        setBookSubmissionsList(data.bookSubmissions || []);
        if ((data.articles || []).length > 0 && !selectedArticleId) {
          setSelectedArticleId(data.articles[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [selectedArticleId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const handleUploadFile = async (key: string, file: File) => {
    setUploadingKey(key);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('article_code', 'solicitud');
      fd.append('kind', key);
      fd.append('file', file);
      const res = await fetch('/api/public/researcher-portal', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo cargar el archivo.');
        return;
      }
      setUploadedFiles(prev => ({ ...prev, [key]: { url: data.url, fileName: data.fileName } }));
    } finally {
      setUploadingKey(null);
    }
  };

  const handleLookupJournalMeta = async () => {
    const q = (issn || journalName).trim();
    if (!q) return;
    setLookingUpJournal(true);
    try {
      const res = await fetch(`/api/live-sync?action=lookup-journal&query=${encodeURIComponent(q)}`);
      const j = await res.json();
      if (res.ok && j?.found) {
        if (j.title) setJournalName(j.title);
        if (j.publisher) setPublisher(j.publisher);
        if (j.issnOnline || j.issnPrint) setIssn(j.issnOnline || j.issnPrint);
        if (j.quartile && ['Q1', 'Q2', 'Q3', 'Q4'].includes(j.quartile)) {
          setQuartile(j.quartile as QuartileType);
        }
      }
    } finally {
      setLookingUpJournal(false);
    }
  };

  const handleLookupArticleByDoi = async () => {
    const q = (doi || eidScopus).trim();
    if (!q) return;
    setLookingUpDoi(true);
    try {
      const res = await fetch(`/api/live-sync?action=lookup-article&query=${encodeURIComponent(q)}`);
      const meta = await res.json();
      if (res.ok && meta?.found) {
        if (meta.title) setTitle(meta.title);
        if (meta.journalName) setJournalName(meta.journalName);
        if (meta.publisher) setPublisher(meta.publisher);
        if (meta.issn) setIssn(meta.issn);
        if (meta.year) setPubYear(String(meta.year));
        if (meta.doi) setDoi(meta.doi);
        if (meta.eid) setEidScopus(meta.eid);
      }
    } finally {
      setLookingUpDoi(false);
    }
  };

  const handleSubmitArticleService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docente) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);

    const svcEnum =
      activeService === 'similitud'
        ? 'SIMILITUD'
        : activeService === 'traduccion'
          ? 'TRADUCCION'
          : activeService === 'apc'
            ? 'APC'
            : 'REPORTE_METRIK';

    try {
      if (articleMode === 'existing' && selectedArticleId) {
        const body: Record<string, any> = {
          action: 'activate_or_update_service',
          articleId: selectedArticleId,
          service: svcEnum,
          authorNotes: notes,
          observations: notes,
        };
        if (svcEnum === 'SIMILITUD') {
          body.manuscriptUrl = uploadedFiles.manuscript?.url;
          body.manuscriptName = uploadedFiles.manuscript?.fileName;
        } else if (svcEnum === 'TRADUCCION') {
          body.serviceType = transType;
          body.manuscriptUrl = uploadedFiles.manuscript?.url;
          body.manuscriptName = uploadedFiles.manuscript?.fileName;
        } else if (svcEnum === 'APC') {
          body.beneficiaryPublisher = publisher || journalName;
          body.invoiceNumber = invoiceNumber;
          body.currency = currency;
          body.invoiceAmountOriginal = invoiceAmount;
          body.acceptanceLetterUrl = uploadedFiles.acceptance_letter?.url;
          body.acceptanceLetterName = uploadedFiles.acceptance_letter?.fileName;
          body.invoiceFileUrl = uploadedFiles.apc_invoice?.url;
          body.invoiceFileName = uploadedFiles.apc_invoice?.fileName;
          body.pg01TransferFileUrl = uploadedFiles.pg01_transfer?.url;
          body.pg01TransferFileName = uploadedFiles.pg01_transfer?.fileName;
        } else if (svcEnum === 'REPORTE_METRIK') {
          body.articleStage = pubStage;
          body.publicationYear = pubYear;
          body.doi = doi;
          body.eidScopus = eidScopus;
          body.publicUrl = publicUrl;
          body.publishedPdfUrl = uploadedFiles.published_pdf?.url;
          body.publishedPdfName = uploadedFiles.published_pdf?.fileName;
        }

        const res = await fetch('/api/public/researcher-portal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || 'No se pudo radicar el servicio sobre el artículo seleccionado.');
          return;
        }
        setSuccessMsg(
          `¡Solicitud de ${svcEnum} registrada exitosamente sobre el expediente ${data.article.articleCode}! Atiende: ${data.article.assignedProfessionalName}.`
        );
      } else {
        if (!title.trim()) {
          setErrorMsg('Ingresa el título del artículo o manuscrito.');
          return;
        }
        const payload = {
          action: 'create_article',
          docId: docente.docId,
          authorName: docente.name,
          authorEmail: docente.email || `${docente.docId || 'docente'}@unisimon.edu.co`,
          scopusAuthorId: docente.scopusAuthorId || '',
          orcid: docente.orcid || '',
          campus: docente.campus || 'Barranquilla',
          faculty: docente.faculty || 'Ciencias de la Salud',
          program: docente.program || '',
          groupCode: docente.groupCode || '',
          groupName: docente.groupName || '',
          mincienciasCategory: docente.mincienciasCategory || '',
          correspondingAuthorName: docente.name,
          correspondingAuthorIsUSB: correspondingIsUSB,
          hasStudentCoauthors: hasStudents,
          studentNames,
          title: title.trim(),
          language,
          journalName: journalName.trim() || 'Por definir / En selección',
          publisher: publisher.trim(),
          issn: issn.trim(),
          indexing: 'Scopus',
          quartile,
          isOpenAccess: true,
          initialService: svcEnum,
          translationServiceType: transType,
          articleStage: pubStage,
          doi: doi.trim(),
          eidScopus: eidScopus.trim(),
          publicUrl: publicUrl.trim(),
          invoiceNumber: invoiceNumber.trim(),
          currency,
          invoiceAmountOriginal: invoiceAmount,
          serviceNotes: notes,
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
          setErrorMsg(data.error || 'No se pudo radicar la solicitud.');
          return;
        }
        setSuccessMsg(
          `¡Solicitud radicada con código ${data.article.articleCode}! Enrutada automáticamente a ${data.article.assignedProfessionalName} (${data.article.assignedArea}).`
        );
        setTitle('');
        setNotes('');
        setUploadedFiles({});
      }

      await loadWorkspace();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitMentoring = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docente) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/docente-services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request_mentoring',
          researcherName: docente.name,
          researcherEmail: docente.email,
          faculty: docente.faculty,
          campus: docente.campus,
          program: docente.program,
          groupName: docente.groupName,
          groupCode: docente.groupCode,
          mincienciasCategory: docente.mincienciasCategory,
          preferredDate: mentoringDate,
          contactMethod: mentoringMethod,
          topic: mentoringTopic,
          notes: mentoringNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo agendar la mentoría.');
        return;
      }
      setSuccessMsg(
        `¡Mentoría agendada exitosamente para el ${mentoringDate} vía ${mentoringMethod}! Profesional asignado(a): ${data.assignedMentor} (${data.assignedEmail}).`
      );
      setMentoringNotes('');
      await loadWorkspace();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitBookProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docente || !bookTitle.trim()) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/docente-services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_book_proposal',
          docId: docente.docId,
          researcherName: docente.name,
          researcherEmail: docente.email,
          faculty: docente.faculty,
          researchGroup: docente.groupName || docente.groupCode,
          projectName: bookProject,
          submissionType: bookSubType,
          proposedTitle: bookTitle,
          synopsis: bookSynopsis,
          coauthors: bookCoauthors,
          estimatedPages: bookPages,
          manuscriptUrl: uploadedFiles.book_manuscript?.url || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo radicar la postulación editorial.');
        return;
      }
      setSuccessMsg(
        `¡Obra postulada exitosamente con código ${data.submission.submission_code}! Recibida en la Bandeja OMP de Ediciones Universidad Simón Bolívar (Yessica Muñoz Reyes).`
      );
      setBookTitle('');
      setBookSynopsis('');
      setBookCoauthors('');
      await loadWorkspace();
    } finally {
      setSubmitting(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 12px',
    borderRadius: '10px',
    border: '1px solid #CBD5E1',
    fontSize: '13px',
    outline: 'none',
  };

  if (loading && !docente) {
    return (
      <div className="page-content" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div style={{ textAlign: 'center', color: 'var(--gray-500)' }}>
          <RefreshCw size={28} color="var(--primary)" style={{ margin: '0 auto 10px' }} />
          <div style={{ fontWeight: 700, color: 'var(--gray-800)' }}>Preparando Ventanilla Única de Servicios Editoriales...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container">
      {/* BANNER INSTITUCIONAL UNIFICADO ESMERALDA UNISIMÓN */}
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
          gap: '20px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ maxWidth: '680px' }}>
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
              marginBottom: '10px',
            }}
          >
            <Sparkles size={13} /> VENTANILLA ÚNICA DEL INVESTIGADOR · UNISIMÓN
          </div>
          <h1 style={{ margin: '0 0 8px', fontSize: '28px', fontWeight: 800, lineHeight: 1.2 }}>
            Solicitar Servicios Editoriales
          </h1>
          <p style={{ margin: 0, fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', lineHeight: 1.55 }}>
            Autogestión en línea con tus datos institucionales precargados: Similitud Compilatio, Traducción ENAGO, Pago APC, Reporte de Publicación, Mentoría, Evaluación de Revista, Libros y Certificados.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveService('mis-tramites')}
          style={{
            padding: '11px 18px',
            borderRadius: '12px',
            border: activeService === 'mis-tramites' ? '2px solid white' : '1px solid rgba(255,255,255,0.35)',
            background: activeService === 'mis-tramites' ? 'white' : 'rgba(255,255,255,0.16)',
            color: activeService === 'mis-tramites' ? '#064E24' : 'white',
            fontSize: '13px',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          Mis Solicitudes en Curso ({articles.length + mentoringList.length + certificatesList.length + bookSubmissionsList.length})
        </button>
      </div>

      <div>
        {/* Verified Researcher Identity Strip */}
        {docente && (
          <div
            className="card"
            style={{
              padding: '15px 20px',
              marginBottom: '18px',
              background: '#F8FAFC',
              borderLeft: '4px solid #09843B',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '12px',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div style={{ fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                ✓ {docente.name} <span style={{ fontWeight: 600, color: '#475569' }}>· CC {docente.docId || '—'} · {docente.faculty}</span>
              </div>
              <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                Tus datos institucionales están precargados automáticamente. Atiende tu facultad: <strong style={{ color: '#065F46' }}>{docente.assignedProfessionalName}</strong> ({docente.assignedProfessionalEmail})
              </div>
            </div>
          </div>
        )}

        {/* 7-Service Selector Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(205px, 1fr))',
            gap: '10px',
            marginBottom: '22px',
          }}
        >
          {SERVICE_CARDS.map(card => {
            const Icon = card.icon;
            const selected = activeService === card.key;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => {
                  setActiveService(card.key);
                  setSuccessMsg(null);
                  setErrorMsg(null);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  padding: '13px 14px',
                  borderRadius: '13px',
                  border: selected ? `2px solid ${card.color}` : `1px solid ${card.border}`,
                  background: selected ? card.bg : 'white',
                  cursor: 'pointer',
                  textAlign: 'left',
                  boxShadow: selected ? '0 6px 18px rgba(15,23,42,0.06)' : 'none',
                }}
              >
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '9px',
                    background: card.bg,
                    color: card.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Icon size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A' }}>{card.title}</div>
                  <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px', lineHeight: 1.3 }}>{card.subtitle}</div>
                </div>
              </button>
            );
          })}

          {/* 7th Service: Certificados Minciencias */}
          <Link
            href="/solicitar-certificado"
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              padding: '13px 14px',
              borderRadius: '13px',
              border: '1px solid #FBCFE8',
              background: 'white',
              textDecoration: 'none',
              textAlign: 'left',
            }}
          >
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '9px',
                background: '#FDF2F8',
                color: '#DB2777',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Award size={18} />
            </div>
            <div>
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A' }}>8. Certificados y Avales ↗</div>
              <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px', lineHeight: 1.3 }}>
                Libros, Capítulos, Pares y Divulgación Minciencias
              </div>
            </div>
          </Link>
        </div>

        {/* Feedback Banners */}
        {successMsg && (
          <div style={{
            padding: '14px 18px', borderRadius: '12px', background: '#ECFDF5', border: '1px solid #10B981',
            color: '#065F46', fontSize: '13.5px', fontWeight: 700, marginBottom: '18px', display: 'flex', alignItems: 'center', gap: '8px',
          }}>
            <CheckCircle2 size={18} /> {successMsg}
          </div>
        )}
        {errorMsg && (
          <div style={{
            padding: '14px 18px', borderRadius: '12px', background: '#FEF2F2', border: '1px solid #EF4444',
            color: '#991B1B', fontSize: '13.5px', fontWeight: 700, marginBottom: '18px',
          }}>
            {errorMsg}
          </div>
        )}

        {/* ================================================================ */}
        {/* SERVICES 1–4: ARTICLE SERVICES (SIMILITUD / TRADUCCIÓN / APC / PUBLICACIÓN) */}
        {/* ================================================================ */}
        {['similitud', 'traduccion', 'apc', 'publicacion'].includes(activeService) && (
          <div className="card" style={{ padding: '24px 26px' }}>
            <h3 style={{ margin: '0 0 6px', fontSize: '18px', fontWeight: 900, color: '#0F172A' }}>
              {activeService === 'similitud' && '🔍 Solicitar Revisión de Similitud e Integridad Científica (≤ 20%)'}
              {activeService === 'traduccion' && '🌐 Solicitar Traducción o Corrección de Estilo en Inglés (ENAGO)'}
              {activeService === 'apc' && '💳 Solicitar Financiación de Pago APC (Revistas Indexadas Q1–Q4)'}
              {activeService === 'publicacion' && '📢 Notificar Publicación de Artículo Indexado (Cumplimiento Metri-K)'}
            </h3>
            <p style={{ margin: '0 0 18px', fontSize: '13px', color: '#64748B' }}>
              {activeService === 'similitud' && 'Adjunta tu manuscrito en Word o PDF. El gestor de tu facultad procesará el reporte en Compilatio Magister+ / iThenticate (máximo 3 intentos hasta lograr ≤ 20%).'}
              {activeService === 'traduccion' && 'Solicita traducción académica completa, corrección de estilo o edición sustantiva con cargo al paquete institucional prepagado de ENAGO.'}
              {activeService === 'apc' && 'Radica la carta de aceptación y la factura (Invoice) de la editorial para revisión de elegibilidad Q1–Q4 y trámite de giro internacional.'}
              {activeService === 'publicacion' && 'Registra tu artículo aceptado o publicado (incluso si no solicitaste traducción ni APC) ingresando su DOI o código EID de Scopus.'}
            </p>

            {/* Selector: Artículo nuevo vs. existente */}
            {articles.length > 0 && (
              <div style={{
                display: 'flex', gap: '10px', flexWrap: 'wrap', padding: '12px',
                borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', marginBottom: '18px',
              }}>
                <button
                  type="button"
                  onClick={() => setArticleMode('new')}
                  style={{
                    padding: '8px 14px', borderRadius: '9px', border: 'none', cursor: 'pointer',
                    fontSize: '12.5px', fontWeight: 800,
                    background: articleMode === 'new' ? '#09843B' : 'white',
                    color: articleMode === 'new' ? 'white' : '#334155',
                  }}
                >
                  ✨ Es un manuscrito / artículo nuevo
                </button>
                <button
                  type="button"
                  onClick={() => setArticleMode('existing')}
                  style={{
                    padding: '8px 14px', borderRadius: '9px', border: 'none', cursor: 'pointer',
                    fontSize: '12.5px', fontWeight: 800,
                    background: articleMode === 'existing' ? '#09843B' : 'white',
                    color: articleMode === 'existing' ? 'white' : '#334155',
                  }}
                >
                  📂 Vincular a un artículo que ya radiqué ({articles.length})
                </button>
              </div>
            )}

            <form onSubmit={handleSubmitArticleService} style={{ display: 'grid', gap: '16px' }}>
              {articleMode === 'existing' && articles.length > 0 ? (
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 800, color: '#334155', display: 'block', marginBottom: '6px' }}>
                    Selecciona tu expediente de artículo existente *
                  </label>
                  <select
                    value={selectedArticleId}
                    onChange={e => setSelectedArticleId(e.target.value)}
                    style={inputStyle}
                  >
                    {articles.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.articleCode} — {a.title} ({a.journalName})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div style={{ display: 'grid', gap: '12px', padding: '16px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                  {activeService === 'publicacion' && (
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                      <div style={{ flex: 1, minWidth: '240px' }}>
                        <label style={{ fontSize: '12px', fontWeight: 800, color: '#0F766E', display: 'block', marginBottom: '5px' }}>
                          DOI o EID de Scopus (Autocompleta título, revista, ISSN y año)
                        </label>
                        <input
                          value={doi}
                          onChange={e => setDoi(e.target.value)}
                          placeholder="Ej: 10.1016/j.heliyon.2025... o 2-s2.0-851..."
                          style={inputStyle}
                        />
                      </div>
                      <button
                        type="button"
                        disabled={lookingUpDoi}
                        onClick={handleLookupArticleByDoi}
                        style={{
                          padding: '10px 16px', borderRadius: '10px', border: 'none',
                          background: '#0F766E', color: 'white', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer',
                        }}
                      >
                        {lookingUpDoi ? 'Buscando...' : '⚡ Autocompletar con DOI'}
                      </button>
                    </div>
                  )}

                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 800, color: '#334155', display: 'block', marginBottom: '5px' }}>
                      Título del Manuscrito / Artículo *
                    </label>
                    <input
                      required
                      value={title}
                      onChange={e => setTitle(e.target.value)}
                      placeholder="Título completo del artículo científico"
                      style={inputStyle}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px', alignItems: 'end' }}>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '5px' }}>
                        Revista Destino {activeService === 'apc' || activeService === 'publicacion' ? '*' : '(opcional en borrador)'}
                      </label>
                      <input
                        required={activeService === 'apc' || activeService === 'publicacion'}
                        value={journalName}
                        onChange={e => setJournalName(e.target.value)}
                        placeholder="Nombre de la revista"
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '5px' }}>
                        ISSN (autocompleta cuartil)
                      </label>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <input
                          value={issn}
                          onChange={e => setIssn(e.target.value)}
                          placeholder="Ej: 2405-8440"
                          style={inputStyle}
                        />
                        <button
                          type="button"
                          disabled={lookingUpJournal}
                          onClick={handleLookupJournalMeta}
                          style={{
                            padding: '0 12px', borderRadius: '9px', border: '1px solid #CBD5E1',
                            background: 'white', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
                          }}
                        >
                          {lookingUpJournal ? '...' : 'Validar'}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '5px' }}>
                        Cuartil Scopus / SCImago
                      </label>
                      <select value={quartile} onChange={e => setQuartile(e.target.value as QuartileType)} style={inputStyle}>
                        <option value="Q1">Q1</option>
                        <option value="Q2">Q2</option>
                        <option value="Q3">Q3</option>
                        <option value="Q4">Q4</option>
                        <option value="SIN_CUARTIL">Sin cuartil / En revisión</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Specific Inputs per Service */}
              {activeService === 'similitud' && (
                <div style={{ padding: '16px', borderRadius: '12px', background: '#EFF6FF', border: '1px solid #BFDBFE' }}>
                  <label style={{ fontSize: '12.5px', fontWeight: 800, color: '#1E40AF', display: 'block', marginBottom: '8px' }}>
                    📎 Adjuntar Manuscrito Completo (.docx o .pdf) *
                  </label>
                  <input
                    type="file"
                    accept=".doc,.docx,.pdf"
                    onChange={e => e.target.files?.[0] && handleUploadFile('manuscript', e.target.files[0])}
                  />
                  {uploadingKey === 'manuscript' && <div style={{ fontSize: '12px', marginTop: '6px', color: '#1D4ED8' }}>Subiendo documento...</div>}
                  {uploadedFiles.manuscript && (
                    <div style={{ fontSize: '12px', marginTop: '6px', fontWeight: 700, color: '#15803D' }}>
                      ✓ Cargado: {uploadedFiles.manuscript.fileName}
                    </div>
                  )}
                </div>
              )}

              {activeService === 'traduccion' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px', padding: '16px', borderRadius: '12px', background: '#EEF2FF', border: '1px solid #C7D2FE' }}>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 800, color: '#3730A3', display: 'block', marginBottom: '6px' }}>
                      Modalidad requerida con ENAGO *
                    </label>
                    <select value={transType} onChange={e => setTransType(e.target.value)} style={inputStyle}>
                      <option value="Traducción + Edición">Traducción Español → Inglés + Edición académica</option>
                      <option value="Corrección de estilo">Corrección de estilo en Inglés (Copyediting)</option>
                      <option value="Edición sustantiva">Edición sustantiva de alto impacto (Q1/Q2)</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 800, color: '#3730A3', display: 'block', marginBottom: '6px' }}>
                      📎 Adjuntar Manuscrito en Word (.docx) *
                    </label>
                    <input
                      type="file"
                      accept=".doc,.docx,.pdf"
                      onChange={e => e.target.files?.[0] && handleUploadFile('manuscript', e.target.files[0])}
                    />
                    {uploadedFiles.manuscript && (
                      <div style={{ fontSize: '12px', marginTop: '4px', fontWeight: 700, color: '#15803D' }}>
                        ✓ {uploadedFiles.manuscript.fileName}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeService === 'apc' && (
                <div style={{ display: 'grid', gap: '14px', padding: '16px', borderRadius: '12px', background: '#ECFDF5', border: '1px solid #A7F3D0' }}>
                  <ReadAndPublishAdvisor
                    mode="inline_alert"
                    journalQuery={issn || journalName}
                    publisherQuery={publisher}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 800, color: '#065F46', display: 'block', marginBottom: '5px' }}>
                        Editorial / Beneficiario Factura *
                      </label>
                      <input
                        required
                        value={publisher}
                        onChange={e => setPublisher(e.target.value)}
                        placeholder="Ej: MDPI, Springer Nature, Elsevier..."
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 800, color: '#065F46', display: 'block', marginBottom: '5px' }}>
                        N.º de Factura / Invoice *
                      </label>
                      <input
                        required
                        value={invoiceNumber}
                        onChange={e => setInvoiceNumber(e.target.value)}
                        placeholder="Código de Invoice"
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 800, color: '#065F46', display: 'block', marginBottom: '5px' }}>
                        Moneda *
                      </label>
                      <select value={currency} onChange={e => setCurrency(e.target.value)} style={inputStyle}>
                        <option value="USD">USD (Dólares)</option>
                        <option value="EUR">EUR (Euros)</option>
                        <option value="CHF">CHF (Francos Suizos)</option>
                        <option value="GBP">GBP (Libras Esterlinas)</option>
                        <option value="COP">COP (Pesos)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 800, color: '#065F46', display: 'block', marginBottom: '5px' }}>
                        Valor Total Factura *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        required
                        value={invoiceAmount}
                        onChange={e => setInvoiceAmount(e.target.value)}
                        placeholder="Ej: 2200"
                        style={inputStyle}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                    <div>
                      <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#065F46', display: 'block', marginBottom: '4px' }}>
                        1. Carta de Aceptación Editorial (PDF)
                      </label>
                      <input type="file" accept=".pdf,.doc,.docx" onChange={e => e.target.files?.[0] && handleUploadFile('acceptance_letter', e.target.files[0])} />
                      {uploadedFiles.acceptance_letter && <div style={{ fontSize: '11px', color: '#15803D', fontWeight: 700 }}>✓ {uploadedFiles.acceptance_letter.fileName}</div>}
                    </div>
                    <div>
                      <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#065F46', display: 'block', marginBottom: '4px' }}>
                        2. Factura / Invoice Oficial (PDF)
                      </label>
                      <input type="file" accept=".pdf" onChange={e => e.target.files?.[0] && handleUploadFile('apc_invoice', e.target.files[0])} />
                      {uploadedFiles.apc_invoice && <div style={{ fontSize: '11px', color: '#15803D', fontWeight: 700 }}>✓ {uploadedFiles.apc_invoice.fileName}</div>}
                    </div>
                    <div>
                      <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#065F46', display: 'block', marginBottom: '4px' }}>
                        3. Formato Solicitud / Cesión (opcional)
                      </label>
                      <input type="file" accept=".pdf,.doc,.docx" onChange={e => e.target.files?.[0] && handleUploadFile('pg01_transfer', e.target.files[0])} />
                      {uploadedFiles.pg01_transfer && <div style={{ fontSize: '11px', color: '#15803D', fontWeight: 700 }}>✓ {uploadedFiles.pg01_transfer.fileName}</div>}
                    </div>
                  </div>
                </div>
              )}

              {activeService === 'publicacion' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', padding: '16px', borderRadius: '12px', background: '#F0FDFA', border: '1px solid #99F6E4' }}>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 800, color: '#115E59', display: 'block', marginBottom: '5px' }}>
                      Estado del Artículo *
                    </label>
                    <select value={pubStage} onChange={e => setPubStage(e.target.value)} style={inputStyle}>
                      <option value="PUBLICADO">Publicado (con DOI / Vol.)</option>
                      <option value="EN_PRENSA">En prensa (In Press / Online First)</option>
                      <option value="ACEPTADO">Aceptado con carta oficial</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 800, color: '#115E59', display: 'block', marginBottom: '5px' }}>
                      Año de Publicación *
                    </label>
                    <input value={pubYear} onChange={e => setPubYear(e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 800, color: '#115E59', display: 'block', marginBottom: '5px' }}>
                      Enlace URL del Artículo
                    </label>
                    <input value={publicUrl} onChange={e => setPublicUrl(e.target.value)} placeholder="https://..." style={inputStyle} />
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 800, color: '#115E59', display: 'block', marginBottom: '5px' }}>
                      PDF Publicado
                    </label>
                    <input type="file" accept=".pdf" onChange={e => e.target.files?.[0] && handleUploadFile('published_pdf', e.target.files[0])} />
                    {uploadedFiles.published_pdf && <div style={{ fontSize: '11px', color: '#15803D', fontWeight: 700 }}>✓ {uploadedFiles.published_pdf.fileName}</div>}
                  </div>
                </div>
              )}

              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '5px' }}>
                  Observaciones o comentarios adicionales para tu gestor(a) editorial
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="Indica fechas límite de la revista, coautores Unisimón u observaciones relevantes..."
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  disabled={submitting || Boolean(uploadingKey)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '12px 24px',
                    borderRadius: '11px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #064E24, #09843B)',
                    color: 'white',
                    fontSize: '14px',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {submitting ? 'Radicando solicitud...' : 'Enviar Solicitud al Departamento de Publicaciones'} <ArrowRight size={16} />
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ================================================================ */}
        {/* SERVICE 5: SOLICITAR MENTORÍA INVESTIGATIVA                      */}
        {/* ================================================================ */}
        {activeService === 'mentoria' && (
          <div className="card" style={{ padding: '24px 26px' }}>
            <h3 style={{ margin: '0 0 6px', fontSize: '18px', fontWeight: 900, color: '#0F172A' }}>
              🤝 Agendar Sesión de Mentoría Investigativa y Editorial
            </h3>
            <p style={{ margin: '0 0 18px', fontSize: '13px', color: '#64748B' }}>
              Solicita acompañamiento personalizado con el profesional del Departamento de Publicaciones asignado a tu facultad ({docente?.assignedProfessionalName}).
            </p>

            <form onSubmit={handleSubmitMentoring} style={{ display: 'grid', gap: '16px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 800, color: '#334155', display: 'block', marginBottom: '6px' }}>
                    Tema principal de la asesoría *
                  </label>
                  <select value={mentoringTopic} onChange={e => setMentoringTopic(e.target.value)} style={inputStyle}>
                    <option value="Estrategia de publicación en revista Q1 / Q2 Scopus">Estrategia de publicación en revista Q1 / Q2 Scopus</option>
                    <option value="Selección de revista idónea y prevención de depredadoras">Selección de revista idónea y prevención de depredadoras</option>
                    <option value="Estructuración y postulación de Libro o Capítulo (Sello Editorial)">Estructuración y postulación de Libro o Capítulo (Sello Editorial)</option>
                    <option value="Normalización de perfil ORCID, Scopus Author ID, CvLAC y Metri-K">Normalización de perfil ORCID, Scopus Author ID, CvLAC y Metri-K</option>
                    <option value="Atención a pares evaluadores o reducción de porcentaje de similitud">Atención a pares evaluadores o reducción de porcentaje de similitud</option>
                    <option value="Requisitos de Avales y Certificados Minciencias">Requisitos de Avales y Certificados Minciencias</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 800, color: '#334155', display: 'block', marginBottom: '6px' }}>
                    Canal preferido *
                  </label>
                  <select value={mentoringMethod} onChange={e => setMentoringMethod(e.target.value)} style={inputStyle}>
                    <option value="Teams">Microsoft Teams (Virtual)</option>
                    <option value="Presencial">Presencial — Oficina Publicaciones</option>
                    <option value="WhatsApp">Llamada / WhatsApp</option>
                    <option value="Correo">Asesoría por Correo</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 800, color: '#334155', display: 'block', marginBottom: '6px' }}>
                    Fecha sugerida *
                  </label>
                  <input type="date" required value={mentoringDate} onChange={e => setMentoringDate(e.target.value)} style={inputStyle} />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                  Detalle de tu consulta o manuscrito en preparación
                </label>
                <textarea
                  rows={3}
                  value={mentoringNotes}
                  onChange={e => setMentoringNotes(e.target.value)}
                  placeholder="Cuéntanos brevemente en qué etapa está tu manuscrito o qué duda puntual deseas resolver..."
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: '8px',
                    padding: '12px 24px', borderRadius: '11px', border: 'none',
                    background: '#7C3AED', color: 'white', fontSize: '14px', fontWeight: 800, cursor: 'pointer',
                  }}
                >
                  {submitting ? 'Agendando...' : 'Confirmar Solicitud de Mentoría'} <ArrowRight size={16} />
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ================================================================ */}
        {/* SERVICE 6: VERIFICADOR DE REVISTAS                               */}
        {/* ================================================================ */}
        {activeService === 'revista' && (
          <div className="card" style={{ padding: '24px 26px' }}>
            <h3 style={{ margin: '0 0 6px', fontSize: '18px', fontWeight: 900, color: '#0F172A' }}>
              🛡️ Evaluar Idoneidad de Revista Científica antes de Someter o Pagar APC
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: '13px', color: '#64748B' }}>
              Consulta en tiempo real la cobertura activa en Elsevier Scopus, cuartil SCImago, registro DOAJ y aplica los 15 criterios anti-depredadoras de la Universidad Simón Bolívar.
            </p>
            <JournalPredatoryChecker />
          </div>
        )}

        {/* ================================================================ */}
        {/* SERVICE 7: POSTULAR LIBRO O CAPÍTULO AL SELLO EDITORIAL (OMP)    */}
        {/* ================================================================ */}
        {activeService === 'libro' && (
          <div className="card" style={{ padding: '24px 26px', borderTop: '4px solid #09843B' }}>
            <h3 style={{ margin: '0 0 6px', fontSize: '18px', fontWeight: 900, color: '#0F172A' }}>
              📚 Postular Libro o Capítulo al Sello Ediciones Universidad Simón Bolívar (Flujo OMP)
            </h3>
            <p style={{ margin: '0 0 18px', fontSize: '13px', color: '#64748B' }}>
              Radica tu manuscrito para revisión de similitud Compilatio (≤ 20%), Comité Editorial, evaluación doble ciego por mínimo 2 pares externos y publicación con ISBN, DOI Crossref y metadatos ONIX 3.0 / DOAB.
            </p>

            <form onSubmit={handleSubmitBookProposal} style={{ display: 'grid', gap: '15px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 800, color: '#334155', display: 'block', marginBottom: '5px' }}>
                    Modalidad de Obra *
                  </label>
                  <select value={bookSubType} onChange={(e) => setBookSubType(e.target.value)} style={inputStyle}>
                    <option value="libro_investigacion">Libro Resultado de Investigación (Minciencias)</option>
                    <option value="libro_compilatorio">Libro Compilatorio de Investigación (por capítulos)</option>
                    <option value="libro_formacion">Libro de Formación / Texto Académico</option>
                    <option value="memorias">Memorias de Evento Científico con ISBN</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 800, color: '#334155', display: 'block', marginBottom: '5px' }}>
                    Proyecto de Investigación Vinculado (Minciencias) *
                  </label>
                  <input required value={bookProject} onChange={(e) => setBookProject(e.target.value)} placeholder="Nombre o código SIIU del proyecto..." style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 800, color: '#334155', display: 'block', marginBottom: '5px' }}>
                    Extensión estimada (páginas)
                  </label>
                  <input type="number" value={bookPages} onChange={(e) => setBookPages(e.target.value)} style={inputStyle} />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 800, color: '#334155', display: 'block', marginBottom: '5px' }}>
                  Título Propuesto de la Obra *
                </label>
                <input required value={bookTitle} onChange={(e) => setBookTitle(e.target.value)} placeholder="Ingresa el título completo del libro..." style={inputStyle} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 800, color: '#334155', display: 'block', marginBottom: '5px' }}>
                    Sinopsis Académica Preliminar (Metadatos ONIX) *
                  </label>
                  <textarea required rows={3} value={bookSynopsis} onChange={(e) => setBookSynopsis(e.target.value)} placeholder="Resumen del aporte científico, metodología y público objetivo..." style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 800, color: '#334155', display: 'block', marginBottom: '5px' }}>
                    Coautores / Compiladores (Nombre, Cédula e Institución)
                  </label>
                  <textarea rows={3} value={bookCoauthors} onChange={(e) => setBookCoauthors(e.target.value)} placeholder="Lista de coautores internos o externos..." style={inputStyle} />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 800, color: '#334155', display: 'block', marginBottom: '5px' }}>
                  Manuscrito Completo en Word (.docx) o PDF (opcional al radicar)
                </label>
                <input type="file" accept=".docx,.doc,.pdf" onChange={(e) => e.target.files?.[0] && handleUploadFile('book_manuscript', e.target.files[0])} />
                {uploadedFiles.book_manuscript && (
                  <div style={{ fontSize: '11.5px', color: '#15803D', fontWeight: 700, marginTop: '4px' }}>
                    ✓ Adjunto cargado: {uploadedFiles.book_manuscript.fileName}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  disabled={submitting || Boolean(uploadingKey)}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: '8px',
                    padding: '12px 24px', borderRadius: '11px', border: 'none',
                    background: 'linear-gradient(135deg, #064E24, #09843B)', color: 'white',
                    fontSize: '14px', fontWeight: 800, cursor: 'pointer',
                  }}
                >
                  {submitting ? 'Radicando Obra...' : 'Postular Obra al Sello Editorial'} <ArrowRight size={16} />
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ================================================================ */}
        {/* BANDEJA CONSOLIDADA: MIS TRÁMITES EN CURSO                       */}
        {/* ================================================================ */}
        {activeService === 'mis-tramites' && (
          <div style={{ display: 'grid', gap: '18px' }}>
            <div className="card" style={{ padding: '20px 22px' }}>
              <h3 style={{ margin: '0 0 12px', fontSize: '16px', fontWeight: 800 }}>
                📄 Expedientes de Artículos (Similitud · Traducción ENAGO · Pago APC · Publicación) ({articles.length})
              </h3>
              {articles.length === 0 ? (
                <div style={{ color: '#64748B', fontSize: '13px' }}>No tienes expedientes de artículos en trámite actualmente.</div>
              ) : (
                <div style={{ display: 'grid', gap: '10px' }}>
                  {articles.map(a => (
                    <div key={a.id} style={{ padding: '14px', borderRadius: '12px', border: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontWeight: 800, color: '#0F172A' }}>
                          <code>{a.articleCode}</code> — {a.title}
                        </div>
                        <div style={{ fontSize: '12px', color: '#64748B', marginTop: '3px' }}>
                          Similitud: <strong>{a.similarityService.status}</strong> · Traducción: <strong>{a.translationService.status}</strong> · APC: <strong>{a.apcService.status}</strong> · Publicación: <strong>{a.publicationReport.status}</strong>
                        </div>
                      </div>
                      {hasAccess('articulos') ? (
                        <Link href="/articulos" style={{ fontSize: '12px', fontWeight: 800, color: '#09843B', textDecoration: 'none' }}>
                          Ver detalle completo →
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setArticleMode('existing');
                            setSelectedArticleId(a.id);
                            setActiveService('similitud');
                          }}
                          style={{ fontSize: '12px', fontWeight: 800, color: '#09843B', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                        >
                          Gestionar expediente →
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card" style={{ padding: '20px 22px' }}>
              <h3 style={{ margin: '0 0 12px', fontSize: '16px', fontWeight: 800 }}>
                🤝 Mis Sesiones y Solicitudes de Mentoría ({mentoringList.length})
              </h3>
              {mentoringList.length === 0 ? (
                <div style={{ color: '#64748B', fontSize: '13px' }}>No tienes sesiones de mentoría registradas.</div>
              ) : (
                <div style={{ display: 'grid', gap: '8px' }}>
                  {mentoringList.map((m: any) => (
                    <div key={m.id} style={{ padding: '12px 14px', borderRadius: '10px', border: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '13px' }}>{m.session_date} · Mentor(a): {m.mentor_name} ({m.contact_method || 'Teams'})</div>
                        <div style={{ fontSize: '12px', color: '#64748B' }}>{m.observations || 'Sesión de acompañamiento editorial'}</div>
                      </div>
                      <span style={{ padding: '3px 10px', borderRadius: '999px', background: '#EDE9FE', color: '#5B21B6', fontSize: '11px', fontWeight: 800 }}>
                        {m.action}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card" style={{ padding: '20px 22px' }}>
              <h3 style={{ margin: '0 0 12px', fontSize: '16px', fontWeight: 800 }}>
                📚 Mis Postulaciones de Libros — Sello Editorial OMP ({bookSubmissionsList.length})
              </h3>
              {bookSubmissionsList.length === 0 ? (
                <div style={{ color: '#64748B', fontSize: '13px' }}>No tienes postulaciones de libros activas.</div>
              ) : (
                <div style={{ display: 'grid', gap: '8px' }}>
                  {bookSubmissionsList.map((b: any) => (
                    <div key={b.id} style={{ padding: '12px 14px', borderRadius: '10px', border: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '13px', color: '#0F172A' }}>
                          <code>{b.submission_code}</code> — {b.proposed_title}
                        </div>
                        <div style={{ fontSize: '11.5px', color: '#64748B' }}>
                          Modalidad: {b.submission_type} {b.project_name ? `· Proyecto: ${b.project_name}` : ''}
                        </div>
                      </div>
                      <span style={{ padding: '3px 10px', borderRadius: '999px', background: '#DCFCE7', color: '#15803D', fontSize: '11px', fontWeight: 800 }}>
                        {b.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card" style={{ padding: '20px 22px' }}>
              <h3 style={{ margin: '0 0 12px', fontSize: '16px', fontWeight: 800 }}>
                📜 Mis Solicitudes de Certificados y Avales Minciencias ({certificatesList.length})
              </h3>
              {certificatesList.length === 0 ? (
                <div style={{ color: '#64748B', fontSize: '13px' }}>No tienes certificados registrados aún.</div>
              ) : (
                <div style={{ display: 'grid', gap: '8px' }}>
                  {certificatesList.map((c: any) => (
                    <div key={c.id} style={{ padding: '12px 14px', borderRadius: '10px', border: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '13px' }}>{c.title_reference || c.certificate_type}</div>
                        <div style={{ fontSize: '11.5px', color: '#64748B' }}>Consecutivo: {c.consecutive_number || 'En trámite'}</div>
                      </div>
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <span style={{ padding: '3px 10px', borderRadius: '999px', background: '#FCE7F3', color: '#9D174D', fontSize: '11px', fontWeight: 800 }}>
                          {c.status}
                        </span>
                        {c.file_url && (
                          <a href={c.file_url} target="_blank" rel="noreferrer" style={{ fontSize: '12px', fontWeight: 800, color: '#09843B', textDecoration: 'none' }}>
                            Descargar PDF ↗
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function SolicitarServiciosPage() {
  return (
    <Suspense fallback={<div className="page-content">Cargando servicios...</div>}>
      <SolicitarServiciosInner />
    </Suspense>
  );
}
