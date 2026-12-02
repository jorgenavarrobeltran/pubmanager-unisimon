'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Award, Plus, Search, Download, FileText, Trash2, RefreshCw,
  FileSpreadsheet, CheckCircle2, Upload, ExternalLink, Copy, Check,
  Building2, Globe2, ShieldCheck, PenTool, BookOpen, MessageSquareWarning,
  Send, Loader2, Inbox, BarChart3, Eye,
} from 'lucide-react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import CertificateForm, { type PrefillData } from '@/components/CertificateForm';
import FormsImportModal from '@/components/FormsImportModal';
import MincienciasGuideTab from '@/components/MincienciasGuideTab';
import ConfirmDialog from '@/components/ConfirmDialog';
import CertificateSignatureModal from '@/components/CertificateSignatureModal';
import {
  CATEGORY_LABELS,
  CATEGORY_COLORS,
  getMincienciasProduct,
  type CertificateCategory,
  type MincienciasProductCode,
  type OriginType,
} from '@/lib/certificateTemplateMap';
import { generateCertificate } from '@/lib/certificateGenerator';

interface Certificate {
  id: string;
  certificate_type: string;
  consecutive_number: number;
  recipient_name: string;
  recipient_cedula: string | null;
  recipient_document_type?: string | null;
  title_reference: string | null;
  description: string | null;
  document_category: CertificateCategory | null;
  publication_type: string | null;
  editorial_type: string | null;
  template_file: string | null;
  file_url: string | null;
  storage_path: string | null;
  generated_data: Record<string, any> | null;
  requester_name: string | null;
  requester_email: string | null;
  request_channel: string | null;
  status: string;
  issue_date: string;
  created_at: string;
}

const STATUS_CONFIG: Record<string, { label: string; bg: string; color: string }> = {
  solicitado: { label: '📥 Solicitado', bg: '#EFF6FF', color: '#1D4ED8' },
  en_firma: { label: '✍️ En Firma Vicerrectoría', bg: '#FCE4EC', color: '#AD1457' },
  observado: { label: '⚠️ Con Observación', bg: '#FEF2F2', color: '#DC2626' },
  generado: { label: '📄 Proyectado (Jefatura)', bg: '#E0F2FE', color: '#0369A1' },
  expedido: { label: '✅ Firmado y Publicado', bg: '#DCFCE7', color: '#15803D' },
  firmado: { label: '✅ Firmado y Publicado', bg: '#DCFCE7', color: '#15803D' },
  atendido: { label: '📬 Entregado al Profesor', bg: '#E8F5E9', color: '#1B5E20' },
  entregado: { label: '📬 Entregado al Profesor', bg: '#E8F5E9', color: '#1B5E20' },
  rechazado: { label: '❌ Rechazado', bg: '#FFEBEE', color: '#C62828' },
};

function getDisplayStatus(c: Certificate): string {
  if (c.status === 'solicitado' && c.generated_data?.workflow_status === 'observado') {
    return 'observado';
  }
  return c.status;
}

export default function CertificatesPage() {
  const { profile, isReadOnly } = useAuth();
  const isSignatureManager = profile?.role === 'gestor_firmas';
  const canEdit = !isReadOnly('certificates');
  const canProject = canEdit && !isSignatureManager;

  const [activeTab, setActiveTab] = useState<'bandeja' | 'firmas' | 'metricas' | 'guia'>('bandeja');
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [loading, setLoading] = useState(true);

  // Modals & drawers
  const [showForm, setShowForm] = useState(false);
  const [prefillData, setPrefillData] = useState<PrefillData | undefined>(undefined);
  const [showFormsImport, setShowFormsImport] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Certificate | null>(null);
  const [observeTarget, setObserveTarget] = useState<Certificate | null>(null);
  const [observeNote, setObserveNote] = useState('');
  const [viewerQueue, setViewerQueue] = useState<{ list: Certificate[]; index: number } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [originFilter, setOriginFilter] = useState<'all' | 'interno' | 'externo'>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [firmasSubfilter, setFirmasSubfilter] = useState<'pendientes' | 'firmados'>('pendientes');

  // Upload & copy state
  const [uploadingCertId, setUploadingCertId] = useState<string | null>(null);
  const [copiedPortalUrl, setCopiedPortalUrl] = useState(false);

  const supabase = createClient();

  // Default Lizyany Coronado directly into the Vicerrectoría Signature Inbox
  useEffect(() => {
    if (isSignatureManager) {
      setActiveTab('firmas');
    }
  }, [isSignatureManager]);

  const fetchCertificates = useCallback(async () => {
    setLoading(true);
    const [{ data, error }, { data: bRows }] = await Promise.all([
      supabase
        .from('certificates')
        .select('*')
        .order('consecutive_number', { ascending: false }),
      supabase
        .from('books')
        .select('title, isbn_print, isbn_digital, repository_url')
        .not('repository_url', 'is', null),
    ]);

    if (!error && data) {
      const normIsbn = (s: any) => String(s || '').replace(/[^0-9Xx]/g, '').toUpperCase();
      const normTxt = (s: any) =>
        String(s || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .trim();
      const byIsbn = new Map<string, string>();
      const byTitle = new Map<string, string>();
      (bRows || []).forEach((b: any) => {
        const cleanUrl = String(b.repository_url || '')
          .trim()
          .replace(/^http:\/\/hdl\.handle\.net\//i, 'https://hdl.handle.net/')
          .replace(/^http:\/\/bonga\.unisimon\.edu\.co\//i, 'https://bonga.unisimon.edu.co/');
        if (!cleanUrl) return;
        const i1 = normIsbn(b.isbn_digital);
        const i2 = normIsbn(b.isbn_print);
        const t = normTxt(b.title);
        if (i1.length >= 10) byIsbn.set(i1, cleanUrl);
        if (i2.length >= 10) byIsbn.set(i2, cleanUrl);
        if (t.length > 8) byTitle.set(t, cleanUrl);
      });

      const enriched = (data as Certificate[]).map((cert) => {
        const gd = cert.generated_data || {};
        if (gd.url_bonga || gd.enlace_repositorio) return cert;
        const candIsbns = [gd.isbn_digital, gd.isbn_impreso, gd.isbn_completo, gd.codigo_issn_isbn, gd.isbn_deposito]
          .flatMap((raw) => String(raw || '').split(/[\/,;|\s]+/))
          .map(normIsbn)
          .filter((x) => x.length >= 10);
        let foundUrl = '';
        for (const ci of candIsbns) {
          if (byIsbn.has(ci)) {
            foundUrl = byIsbn.get(ci)!;
            break;
          }
        }
        if (!foundUrl) {
          for (const rawT of [gd.libro_titulo, cert.title_reference, gd.titulo_publicacion, gd.titulo_obra]) {
            const nt = normTxt(rawT);
            if (nt && byTitle.has(nt)) {
              foundUrl = byTitle.get(nt)!;
              break;
            }
          }
        }
        if (!foundUrl) return cert;
        return {
          ...cert,
          generated_data: {
            ...gd,
            url_bonga: foundUrl,
            enlace_repositorio: foundUrl,
          },
        };
      });
      setCertificates(enriched);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    fetchCertificates();
  }, [fetchCertificates]);

  const resolveOrigin = (c: Certificate): OriginType => {
    if (c.generated_data?.origin_type === 'externo' || c.generated_data?.origin_type === 'interno') {
      return c.generated_data.origin_type;
    }
    if (c.certificate_type === 'cert-institucional-editorial' || c.editorial_type === 'sello_propio') {
      return 'interno';
    }
    if (
      c.editorial_type === 'editorial_externa' ||
      c.editorial_type === 'editorial_extranjera' ||
      c.document_category === 'certificado_editorial' ||
      (c.certificate_type || '').toLowerCase().includes('extranjera') ||
      (c.certificate_type || '').toLowerCase().includes('externa')
    ) {
      return 'externo';
    }
    return 'interno';
  };

  const handleStatusChange = async (certId: string, requestedStatus: string) => {
    const target = certificates.find(c => c.id === certId);
    const currentGd = target?.generated_data || {};
    // Map UI status strictly to PostgreSQL certificates_status_check allowed set:
    // ('solicitado', 'generado', 'en_firma', 'atendido', 'expedido', 'rechazado')
    const dbStatus =
      requestedStatus === 'firmado'
        ? 'expedido'
        : requestedStatus === 'entregado'
          ? 'atendido'
          : requestedStatus === 'observado'
            ? 'solicitado'
            : requestedStatus;
    const nextGd = {
      ...currentGd,
      workflow_status: requestedStatus === 'observado' ? 'observado' : dbStatus,
    };
    const { error } = await supabase
      .from('certificates')
      .update({ status: dbStatus, generated_data: nextGd })
      .eq('id', certId);
    if (!error) {
      setCertificates(prev =>
        prev.map(c => (c.id === certId ? { ...c, status: dbStatus, generated_data: nextGd } : c))
      );
    }
  };

  const handleUploadSignedDocument = async (cert: Certificate, file: File) => {
    setUploadingCertId(cert.id);
    try {
      const fd = new FormData();
      fd.append('certificate_id', cert.id);
      fd.append('kind', 'signed');
      fd.append('file', file);

      const res = await fetch('/api/certificates/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        alert(json.error || 'Error al subir el documento firmado.');
      } else {
        await fetchCertificates();
      }
    } catch {
      alert('Error de conexión al subir el archivo firmado.');
    } finally {
      setUploadingCertId(null);
    }
  };

  const handleDownloadProjectedDocx = async (cert: Certificate) => {
    // Regenerate live from template when available so latest fields (such as Bonga URL & immutable QR) are always included
    if (cert.certificate_type) {
      const res = await generateCertificate(
        cert.certificate_type,
        cert.generated_data || {},
        cert.consecutive_number
      );
      if (res.success) {
        if (res.verificationCode && !cert.generated_data?.verification_code) {
          await supabase.from('certificates').update({
            generated_data: { ...(cert.generated_data || {}), verification_code: res.verificationCode, verification_url: res.verificationUrl },
          }).eq('id', cert.id);
          fetchCertificates();
        }
        return;
      }
    }
    const projectedUrl = cert.generated_data?.projected_docx_url;
    if (projectedUrl) {
      window.open(projectedUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleSubmitObservation = async () => {
    if (!observeTarget || !observeNote.trim()) return;
    const nextGd = {
      ...(observeTarget.generated_data || {}),
      workflow_status: 'observado',
      review_notes: observeNote.trim(),
      observed_at: new Date().toISOString(),
    };
    await supabase
      .from('certificates')
      .update({ status: 'solicitado', generated_data: nextGd })
      .eq('id', observeTarget.id);
    setObserveTarget(null);
    setObserveNote('');
    fetchCertificates();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await supabase.from('certificates').delete().eq('id', deleteTarget.id);
    setDeleteTarget(null);
    fetchCertificates();
  };

  const openAuditWizard = (cert: Certificate) => {
    setPrefillData({
      solicitudId: cert.id,
      consecutive_number: cert.consecutive_number,
      recipientName: cert.recipient_name,
      recipientCedula: cert.recipient_cedula || undefined,
      recipientDocumentType: cert.recipient_document_type || undefined,
      titleReference: cert.title_reference || '',
      description: cert.description || '',
      certificateType: cert.certificate_type,
      publicationType: cert.publication_type || 'libro',
      editorialType: cert.editorial_type || undefined,
      documentCategory: cert.document_category || undefined,
      requesterName: cert.requester_name || '',
      requesterEmail: cert.requester_email || '',
      requestChannel: cert.request_channel || 'portal_web',
      generatedData: cert.generated_data || undefined,
    });
    setShowForm(true);
  };

  const openQuickGuideProjection = (code: string, origin: 'interno' | 'externo') => {
    setPrefillData({
      solicitudId: '',
      recipientName: '',
      titleReference: '',
      description: '',
      certificateType: '',
      publicationType: code === 'CAP_LIB' ? 'capitulo' : 'libro',
      requesterName: '',
      requesterEmail: '',
      requestChannel: 'interno',
      generatedData: {
        origin_type: origin,
        product_code: code as MincienciasProductCode,
      },
    });
    setShowForm(true);
  };

  const copyProfessorPortalLink = () => {
    const url = `${window.location.origin}/solicitar-certificado`;
    navigator.clipboard.writeText(url);
    setCopiedPortalUrl(true);
    setTimeout(() => setCopiedPortalUrl(false), 2500);
  };

  // Filtered list for Bandeja General (computed BEFORE KPIs so cards & Reporte de Seguimiento react to filters!)
  const filteredGeneral = certificates.filter(c => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      (c.recipient_name || '').toLowerCase().includes(q) ||
      (c.title_reference || '').toLowerCase().includes(q) ||
      String(c.consecutive_number || '').toLowerCase().includes(q) ||
      String(c.generated_data?.verification_code || '').toLowerCase().includes(q) ||
      String(c.generated_data?.tracking_code || '').toLowerCase().includes(q) ||
      String(c.requester_name || '').toLowerCase().includes(q);

    const orig = resolveOrigin(c);
    const dispSt = getDisplayStatus(c);
    const matchesOrigin = originFilter === 'all' || orig === originFilter;
    const matchesStatus = filterStatus === 'all' || dispSt === filterStatus || c.status === filterStatus;
    const matchesCat = filterCategory === 'all' || c.document_category === filterCategory;
    return matchesSearch && matchesOrigin && matchesStatus && matchesCat;
  });

  // Scoped list before category filter (so sibling typology cards keep live counts under search/origin/status)
  const scopedBeforeCategory = certificates.filter(c => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      (c.recipient_name || '').toLowerCase().includes(q) ||
      (c.title_reference || '').toLowerCase().includes(q) ||
      String(c.consecutive_number || '').toLowerCase().includes(q) ||
      String(c.generated_data?.verification_code || '').toLowerCase().includes(q) ||
      String(c.generated_data?.tracking_code || '').toLowerCase().includes(q) ||
      String(c.requester_name || '').toLowerCase().includes(q);
    const orig = resolveOrigin(c);
    const dispSt = getDisplayStatus(c);
    const matchesOrigin = originFilter === 'all' || orig === originFilter;
    const matchesStatus = filterStatus === 'all' || dispSt === filterStatus || c.status === filterStatus;
    return matchesSearch && matchesOrigin && matchesStatus;
  });

  // Filtered list for Bandeja Firma Vicerrectoría (Lizyany)
  const filteredFirmas = certificates.filter(c => {
    if (firmasSubfilter === 'pendientes') {
      return c.status === 'en_firma';
    }
    return ['expedido', 'atendido', 'firmado', 'entregado'].includes(c.status) && Boolean(c.file_url);
  });

  const kpiSourceCerts = activeTab === 'firmas' ? filteredFirmas : filteredGeneral;
  const globalEnFirmaCount = certificates.filter(c => c.status === 'en_firma').length;

  // Dynamic KPI counters (reactive to active filters)
  const countSolicitados = kpiSourceCerts.filter(c => c.status === 'solicitado').length;
  const countEnFirma = kpiSourceCerts.filter(c => c.status === 'en_firma').length;
  const countFirmadosListos = kpiSourceCerts.filter(c => c.status === 'expedido' && Boolean(c.file_url)).length;
  const countEntregados = kpiSourceCerts.filter(c => c.status === 'atendido' || (c.status === 'expedido' && !c.file_url)).length;

  // Category metrics counts (reactive to search/origin/status)
  const categoryCounts: Record<string, number> = {};
  (Object.keys(CATEGORY_LABELS) as CertificateCategory[]).forEach(cat => {
    categoryCounts[cat] = scopedBeforeCategory.filter(c => c.document_category === cat).length;
  });

  // Reporte de Seguimiento breakdown (reactive to active filters)
  const buildRowStats = (label: string, items: Certificate[]) => ({
    label,
    total: items.length,
    internos: items.filter(c => resolveOrigin(c) === 'interno').length,
    externos: items.filter(c => resolveOrigin(c) === 'externo').length,
    atendidas: items.filter(c => ['atendido', 'expedido', 'entregado', 'firmado'].includes(c.status)).length,
    en_proceso: items.filter(c => ['generado', 'en_firma'].includes(c.status)).length,
    pendientes: items.filter(c => ['solicitado', 'observado'].includes(c.status)).length,
    rechazadas: items.filter(c => c.status === 'rechazado').length,
  });

  const librosItems = kpiSourceCerts.filter(c => c.publication_type === 'libro');
  const capitulosItems = kpiSourceCerts.filter(c => c.publication_type === 'capitulo' || c.publication_type === 'varios_capitulos');
  const otrosItems = kpiSourceCerts.filter(
    c => c.publication_type !== 'libro' && c.publication_type !== 'capitulo' && c.publication_type !== 'varios_capitulos'
  );

  const reportRows = [
    buildRowStats('Libros', librosItems),
    buildRowStats('Capítulos', capitulosItems),
    ...(otrosItems.length > 0 ? [buildRowStats('Revistas / Boletines / Otros', otrosItems)] : []),
  ];
  const reportTotals = buildRowStats('TOTAL', kpiSourceCerts);

  return (
    <div className="page-container">
      {/* ─── BANNER HERO INSTITUCIONAL ESMERALDA UNISIMÓN ─── */}
      <div
        style={{
          background: 'linear-gradient(135deg, #04391B 0%, #09843B 48%, #0E7490 100%)',
          borderRadius: '20px',
          padding: '28px 32px',
          color: 'white',
          marginBottom: '22px',
          boxShadow: '0 14px 34px -10px rgba(6, 78, 36, 0.38)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '24px',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div style={{ position: 'absolute', right: '-35px', top: '-40px', opacity: 0.09, pointerEvents: 'none' }}>
          <Award size={265} />
        </div>

        <div style={{ zIndex: 1, maxWidth: '650px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              background: 'rgba(255,255,255,0.16)',
              backdropFilter: 'blur(8px)',
              padding: '5px 14px',
              borderRadius: '30px',
              fontSize: '11.5px',
              fontWeight: 700,
              letterSpacing: '0.5px',
              marginBottom: '12px',
              border: '1px solid rgba(255,255,255,0.26)',
            }}
          >
            <Award size={14} /> GESTIÓN DOCUMENTAL Y AVALES MINCIENCIAS · VERIFICACIÓN QR
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            {isSignatureManager ? 'Bandeja de Firma Digital — Vicerrectoría' : 'Certificados y Avales Bibliográficos'}
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            {isSignatureManager
              ? 'Visualización directa de soportes sin descargas y confirmación de firma digital del Vicerrector de Investigación en un clic.'
              : 'Gestión integral de obras internas (Sello Unisimón) y editoriales externas bajo los 8 productos bibliográficos Minciencias con código QR inmutable.'}
          </p>
        </div>

        {/* Tarjeta Coordinación Firmas y Avales */}
        <div
          style={{
            zIndex: 1,
            background: 'rgba(255, 255, 255, 0.14)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(255, 255, 255, 0.28)',
            borderRadius: '16px',
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: '15px',
            minWidth: '320px',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              background: '#FFFFFF',
              color: '#09843B',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '17px',
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
              flexShrink: 0,
            }}
          >
            LC
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
              <span
                style={{
                  fontSize: '10px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.8px',
                  background: '#09843B',
                  color: 'white',
                  padding: '2px 8px',
                  borderRadius: '12px',
                  fontWeight: 700,
                }}
              >
                FIRMAS VICERRECTORÍA
              </span>
            </div>
            <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#FFFFFF' }}>
              Lizyany Coronado Martínez
            </div>
            <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.86)' }}>
              Gestora de Firmas y Avales · Vicerrectoría
            </div>
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.72)', marginTop: '2px' }}>
              lizyany.coronado@unisimon.edu.co
            </div>
          </div>
        </div>
      </div>

      {/* ─── PESTAÑAS SEGMENTADAS + ACCIONES OPERATIVAS ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginBottom: '18px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
          {[
            ...(!isSignatureManager
              ? [{ id: 'bandeja', label: `Bandeja General (${filteredGeneral.length})`, icon: Inbox }]
              : []),
            { id: 'firmas', label: `Firma Vicerrectoría (${globalEnFirmaCount})`, icon: PenTool },
            ...(!isSignatureManager
              ? [{ id: 'metricas', label: 'Reporte & Tipologías', icon: BarChart3 }]
              : []),
            { id: 'guia', label: 'Guía Minciencias (8 Productos)', icon: BookOpen },
            ...(isSignatureManager
              ? [{ id: 'bandeja', label: 'Histórico General', icon: Inbox }]
              : []),
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as typeof activeTab)}
                style={{
                  padding: '8.5px 15px',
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

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <Link
            href="/aprobaciones?tab=carga-masiva"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              padding: '8.5px 14px', borderRadius: '10px', border: '1px solid #09843B',
              background: '#ECFDF5', color: '#065F46', fontSize: '12.5px', fontWeight: 800, textDecoration: 'none',
            }}
          >
            <PenTool size={14} color="#09843B" /> Bandeja 1-Clic & Carga Masiva PDF
          </Link>
          {!isSignatureManager && (
            <>
              <button
                type="button"
                onClick={copyProfessorPortalLink}
                title="Copiar enlace público para que los profesores radiquen solicitudes sin Microsoft Forms"
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '6px',
                  padding: '8.5px 13px', borderRadius: '10px', border: '1px solid #CBD5E1',
                  background: 'white', color: '#0F172A', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer',
                }}
              >
                {copiedPortalUrl ? <><Check size={15} color="#09843B" /> ¡Enlace copiado!</> : <><Copy size={15} color="#09843B" /> Link Portal Profesores</>}
              </button>
              <Link
                href="/solicitar-certificado"
                target="_blank"
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '5px',
                  padding: '8.5px 12px', borderRadius: '10px', border: '1px solid #CBD5E1',
                  background: 'white', color: '#0F172A', fontSize: '12.5px', fontWeight: 700, textDecoration: 'none',
                }}
              >
                <ExternalLink size={14} color="#475569" /> Ver Portal
              </Link>
            </>
          )}

          {canProject && (
            <>
              <button
                type="button"
                onClick={() => setShowFormsImport(true)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '6px',
                  padding: '8.5px 13px', borderRadius: '10px', border: '1px solid #CBD5E1',
                  background: 'white', color: '#0F172A', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer',
                }}
              >
                <FileSpreadsheet size={15} color="#059669" /> Importar Excel Forms
              </button>
              <button
                type="button"
                onClick={() => { setPrefillData(undefined); setShowForm(true); }}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '6px',
                  padding: '9px 15px', borderRadius: '10px', border: 'none',
                  background: '#09843B', color: 'white', fontSize: '13px', fontWeight: 700,
                  cursor: 'pointer', boxShadow: '0 4px 12px rgba(9,132,59,0.22)',
                }}
              >
                <Plus size={16} /> Proyectar Certificado
              </button>
            </>
          )}
        </div>
      </div>

      {/* ─── FRANJA EJECUTIVA DE 5 KPIs DE CERTIFICADOS Y AVALES ─── */}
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
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '14px' }}>
          <div
            onClick={() => { setActiveTab('bandeja'); setFilterStatus('all'); }}
            style={{ padding: '14px 16px', background: '#F8FAFC', borderRadius: '12px', borderLeft: '4px solid #0F172A', cursor: 'pointer' }}
          >
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              {kpiSourceCerts.length !== certificates.length ? 'Expedientes Filtrados' : 'Total Expedientes'}
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#0F172A', marginTop: '4px', lineHeight: 1.1 }}>
              {kpiSourceCerts.length}
            </div>
            <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '5px', fontWeight: 600 }}>
              {kpiSourceCerts.length !== certificates.length
                ? `de ${certificates.length} totales · ${reportTotals.internos} Unisimón`
                : `${reportTotals.internos} Sello Unisimón · ${reportTotals.externos} Ed. Externa`}
            </div>
          </div>

          <div
            onClick={() => { setActiveTab('bandeja'); setFilterStatus('atendido'); }}
            style={{ padding: '14px 16px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B', cursor: 'pointer' }}
          >
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Atendidos / Expedidos
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#09843B', marginTop: '4px', lineHeight: 1.1 }}>
              {reportTotals.atendidas}
            </div>
            <div style={{ fontSize: '11.5px', color: '#166534', marginTop: '5px', fontWeight: 600 }}>
              {countEntregados} entregados en histórico
            </div>
          </div>

          <div
            onClick={() => setActiveTab('firmas')}
            style={{ padding: '14px 16px', background: '#ECFEFF', borderRadius: '12px', borderLeft: '4px solid #0891B2', cursor: 'pointer' }}
          >
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              En Firma Vicerrectoría
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#0E7490', marginTop: '4px', lineHeight: 1.1 }}>
              {countEnFirma}
            </div>
            <div style={{ fontSize: '11.5px', color: '#155E75', marginTop: '5px', fontWeight: 600 }}>
              Bandeja Lizyany Coronado
            </div>
          </div>

          <div
            onClick={() => { setActiveTab('bandeja'); setFilterStatus('solicitado'); }}
            style={{ padding: '14px 16px', background: '#EEF2FF', borderRadius: '12px', borderLeft: '4px solid #4F46E5', cursor: 'pointer' }}
          >
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Solicitudes Nuevas
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#4338CA', marginTop: '4px', lineHeight: 1.1 }}>
              {countSolicitados}
            </div>
            <div style={{ fontSize: '11.5px', color: '#4338CA', marginTop: '5px', fontWeight: 600 }}>
              Por auditar y proyectar
            </div>
          </div>

          <div
            onClick={() => { setActiveTab('bandeja'); setFilterStatus('firmado'); }}
            style={{ padding: '14px 16px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C', cursor: 'pointer' }}
          >
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              PDFs Firmados con QR
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#C2410C', marginTop: '4px', lineHeight: 1.1 }}>
              {countFirmadosListos}
            </div>
            <div style={{ fontSize: '11.5px', color: '#9A3412', marginTop: '5px', fontWeight: 600 }}>
              Listos para descarga docente
            </div>
          </div>
        </div>
      </div>

      <div>
        {/* TAB: REPORTE DE SEGUIMIENTO + TIPOLOGÍAS DOCUMENTALES */}
        {activeTab === 'metricas' && !isSignatureManager && (
          <div style={{ display: 'grid', gap: '18px', marginBottom: '20px' }}>
            <div className="card" style={{ padding: '20px 24px', borderRadius: '16px', border: '1px solid var(--gray-200)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <BarChart3 size={18} color="#09843B" />
                  <span style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>Reporte Consolidado de Seguimiento</span>
                </div>
                <span style={{ fontSize: '12px', color: '#64748B' }}>
                  Consolidado por tipo de obra y origen editorial (Unisimón vs. Editorial Externa)
                </span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0' }}>
                      <th style={{ padding: '10px 14px', textAlign: 'left', fontWeight: 700, color: '#334155' }}>Productos</th>
                      <th style={{ padding: '10px 14px', textAlign: 'center', fontWeight: 700, color: '#0F172A' }}>Total solicitudes</th>
                      <th style={{ padding: '10px 14px', textAlign: 'center', fontWeight: 700, color: '#166534' }}>🏛️ Internos (Unisimón)</th>
                      <th style={{ padding: '10px 14px', textAlign: 'center', fontWeight: 700, color: '#C2410C' }}>🌐 Externos (Ed. Externa)</th>
                      <th style={{ padding: '10px 14px', textAlign: 'center', fontWeight: 700, color: '#2E7D32' }}>Atendidas</th>
                      <th style={{ padding: '10px 14px', textAlign: 'center', fontWeight: 700, color: '#7B1FA2' }}>En proceso</th>
                      <th style={{ padding: '10px 14px', textAlign: 'center', fontWeight: 700, color: '#E65100' }}>Pendientes</th>
                      <th style={{ padding: '10px 14px', textAlign: 'center', fontWeight: 700, color: '#C62828' }}>Rechazadas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportRows.map(row => (
                      <tr key={row.label} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '10px 14px', fontWeight: 600, color: '#1E293B' }}>{row.label}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'center', fontWeight: 700 }}>{row.total}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'center', color: '#166534', fontWeight: 600 }}>{row.internos}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'center', color: '#C2410C', fontWeight: 600 }}>{row.externos}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'center', color: '#2E7D32', fontWeight: 700 }}>{row.atendidas}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'center', color: '#7B1FA2', fontWeight: 600 }}>{row.en_proceso}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'center', color: '#E65100', fontWeight: 600 }}>{row.pendientes}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'center', color: '#C62828', fontWeight: 600 }}>{row.rechazadas}</td>
                      </tr>
                    ))}
                    <tr style={{ borderTop: '2px solid #0F172A', background: '#F8FAFC' }}>
                      <td style={{ padding: '11px 14px', fontWeight: 800, color: '#0F172A' }}>TOTAL</td>
                      <td style={{ padding: '11px 14px', textAlign: 'center', fontWeight: 800, color: '#0F172A' }}>{reportTotals.total}</td>
                      <td style={{ padding: '11px 14px', textAlign: 'center', fontWeight: 800, color: '#166534' }}>{reportTotals.internos}</td>
                      <td style={{ padding: '11px 14px', textAlign: 'center', fontWeight: 800, color: '#C2410C' }}>{reportTotals.externos}</td>
                      <td style={{ padding: '11px 14px', textAlign: 'center', fontWeight: 800, color: '#2E7D32' }}>{reportTotals.atendidas}</td>
                      <td style={{ padding: '11px 14px', textAlign: 'center', fontWeight: 800, color: '#7B1FA2' }}>{reportTotals.en_proceso}</td>
                      <td style={{ padding: '11px 14px', textAlign: 'center', fontWeight: 800, color: '#E65100' }}>{reportTotals.pendientes}</td>
                      <td style={{ padding: '11px 14px', textAlign: 'center', fontWeight: 800, color: '#C62828' }}>{reportTotals.rechazadas}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Desglose compacto por Categoría Documental (clic para filtrar en Bandeja) */}
            <div className="card" style={{ padding: '20px 24px', borderRadius: '16px', border: '1px solid var(--gray-200)' }}>
              <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A', marginBottom: '12px' }}>
                Distribución por Tipología Documental Minciencias (clic en una categoría para filtrar en la Bandeja General)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '12px' }}>
                {(Object.keys(CATEGORY_LABELS) as CertificateCategory[]).map(cat => {
                  const info = CATEGORY_COLORS[cat];
                  const isSelected = filterCategory === cat;
                  return (
                    <div
                      key={cat}
                      onClick={() => {
                        setActiveTab('bandeja');
                        setFilterCategory(isSelected ? 'all' : cat);
                      }}
                      style={{
                        cursor: 'pointer',
                        padding: '13px 15px',
                        borderRadius: '12px',
                        background: info.bg,
                        border: isSelected ? `2px solid ${info.color}` : '1px solid rgba(15,23,42,0.06)',
                        borderLeft: `4px solid ${info.color}`,
                      }}
                    >
                      <div style={{ fontSize: '11px', fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
                        {info.icon} {CATEGORY_LABELS[cat]}
                      </div>
                      <div style={{ fontSize: '23px', fontWeight: 900, color: '#0F172A', marginTop: '4px' }}>
                        {categoryCounts[cat] || 0}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB: GUÍA OFICIAL MINCIENCIAS 2024                               */}
        {/* ================================================================ */}
        {activeTab === 'guia' && (
          <MincienciasGuideTab
            onStartProduct={canProject ? openQuickGuideProjection : undefined}
          />
        )}

        {/* ================================================================ */}
        {/* TAB: BANDEJA DE FIRMA VICERRECTORÍA (LIZYANY CORONADO)           */}
        {/* ================================================================ */}
        {activeTab === 'firmas' && (
          <div className="card" style={{ padding: '22px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '18px' }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: '17px', fontWeight: 800, color: '#880E4F' }}>
                  ✍️ Gestión de Firma Digital del Vicerrector — Dr. Luis Eduardo Ortiz Ospino
                </h3>
                <p style={{ margin: 0, fontSize: '13px', color: '#64748B' }}>
                  1. Abre el certificado en pantalla (sin descargar) · 2. Confirma datos y soportes · 3. Activa la casilla de Firma Digital y pulsa <strong>Publicar y Siguiente →</strong>.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                {firmasSubfilter === 'pendientes' && filteredFirmas.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setViewerQueue({ list: filteredFirmas, index: 0 })}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: '7px',
                      padding: '8px 16px', borderRadius: '9px', border: 'none', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer',
                      background: 'linear-gradient(135deg, #064E24, #09843B)', color: 'white',
                      boxShadow: '0 4px 12px rgba(9,132,59,0.28)',
                    }}
                  >
                    <PenTool size={14} /> Iniciar Firma Continua ({filteredFirmas.length}) →
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFirmasSubfilter('pendientes')}
                  style={{
                    padding: '7px 14px', borderRadius: '8px', border: 'none', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer',
                    background: firmasSubfilter === 'pendientes' ? '#AD1457' : '#F1F5F9',
                    color: firmasSubfilter === 'pendientes' ? 'white' : '#475569',
                  }}
                >
                  Pendientes de Firma ({countEnFirma})
                </button>
                <button
                  type="button"
                  onClick={() => setFirmasSubfilter('firmados')}
                  style={{
                    padding: '7px 14px', borderRadius: '8px', border: 'none', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer',
                    background: firmasSubfilter === 'firmados' ? '#15803D' : '#F1F5F9',
                    color: firmasSubfilter === 'firmados' ? 'white' : '#475569',
                  }}
                >
                  Firmados y Publicados ({countFirmadosListos + countEntregados})
                </button>
              </div>
            </div>

            {filteredFirmas.length === 0 ? (
              <div style={{ padding: '48px 20px', textAlign: 'center', background: '#F8FAFC', borderRadius: '14px', color: '#64748B' }}>
                <CheckCircle2 size={38} color="#22C55E" style={{ margin: '0 auto 10px' }} />
                <div style={{ fontWeight: 700, fontSize: '15px', color: '#0F172A' }}>
                  {firmasSubfilter === 'pendientes'
                    ? '¡Excelente! No hay certificados pendientes de firma en este momento.'
                    : 'Aún no hay certificados con archivo firmado cargado.'}
                </div>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '14px' }}>
                {filteredFirmas.map(cert => {
                  const gd = cert.generated_data || {};
                  const orig = resolveOrigin(cert);
                  const supports: { label: string; url: string }[] = Array.isArray(gd.support_files) ? gd.support_files : [];
                  const isUploading = uploadingCertId === cert.id;

                  return (
                    <div key={cert.id} style={{
                      padding: '18px 20px', borderRadius: '14px',
                      border: cert.status === 'en_firma' ? '1.5px solid #F48FB1' : '1.5px solid #BBF7D0',
                      background: cert.status === 'en_firma' ? '#FFFDFD' : '#F0FDF4',
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', flexWrap: 'wrap',
                    }}>
                      <div style={{ flex: 1, minWidth: '280px' }}>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '6px' }}>
                          <span style={{ fontWeight: 800, fontSize: '12px', color: '#0F172A', background: '#F1F5F9', padding: '2px 8px', borderRadius: '6px' }}>
                            #{cert.consecutive_number}
                          </span>
                          {gd.verification_code && (
                            <Link
                              href={`/verificar/${encodeURIComponent(gd.verification_code)}`}
                              target="_blank"
                              style={{ fontSize: '11.5px', fontWeight: 700, color: '#09843B', fontFamily: 'monospace', textDecoration: 'none' }}
                            >
                              QR: {gd.verification_code} ↗
                            </Link>
                          )}
                          <span style={{
                            padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 700,
                            background: orig === 'interno' ? '#DCFCE7' : '#FFEDD5',
                            color: orig === 'interno' ? '#166534' : '#C2410C',
                          }}>
                            {orig === 'interno' ? '🏛️ Sello Unisimón' : `🌐 Editorial Externa: ${gd.editorial || ''}`}
                          </span>
                          {gd.bundle_total > 1 && (
                            <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 800, background: '#EDE9FE', color: '#6D28D9' }}>
                              Documento {gd.bundle_index} de {gd.bundle_total}
                            </span>
                          )}
                        </div>

                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                          {cert.title_reference || 'Publicación Académica'}
                        </div>
                        <div style={{ fontSize: '12.5px', color: '#475569', marginTop: '2px' }}>
                          <strong>Investigador(a):</strong> {cert.recipient_name} · <strong>Tipo:</strong> {gd.bundle_role_label || cert.description || cert.certificate_type}
                        </div>

                        {(supports.length > 0 || gd.url_bonga || gd.enlace_repositorio) && (
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                            {(gd.url_bonga || gd.enlace_repositorio) && (
                              <a
                                href={gd.url_bonga || gd.enlace_repositorio}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  display: 'inline-flex', alignItems: 'center', gap: '4px',
                                  padding: '4px 10px', borderRadius: '7px', background: '#F0FDF4',
                                  border: '1px solid #86EFAC', color: '#15803D', fontSize: '11.5px', fontWeight: 800, textDecoration: 'none',
                                }}
                              >
                                📚 Ver Libro en Bonga <ExternalLink size={11} />
                              </a>
                            )}
                            {supports.map((sf, idx) => (
                              <a
                                key={idx}
                                href={sf.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  display: 'inline-flex', alignItems: 'center', gap: '4px',
                                  padding: '4px 10px', borderRadius: '7px', background: '#EFF6FF',
                                  border: '1px solid #BFDBFE', color: '#1D4ED8', fontSize: '11.5px', fontWeight: 700, textDecoration: 'none',
                                }}
                              >
                                📎 {sf.label} <ExternalLink size={11} />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <button
                          type="button"
                          onClick={() => {
                            const idxInList = filteredFirmas.findIndex(item => item.id === cert.id);
                            setViewerQueue({ list: filteredFirmas, index: Math.max(0, idxInList) });
                          }}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: '7px',
                            padding: '10px 18px', borderRadius: '10px', border: 'none',
                            background: cert.status === 'en_firma' ? '#09843B' : '#0F172A',
                            color: 'white', fontSize: '13px', fontWeight: 800, cursor: 'pointer',
                            boxShadow: '0 4px 12px rgba(9,132,59,0.22)',
                          }}
                        >
                          <Eye size={15} />
                          {cert.status === 'en_firma' ? 'Ver en App y Firmar Digitalmente' : 'Ver Certificado en Pantalla'}
                        </button>

                        {cert.file_url && (
                          <a
                            href={cert.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: '5px',
                              padding: '9px 14px', borderRadius: '10px', background: '#DCFCE7',
                              color: '#15803D', fontSize: '12.5px', fontWeight: 800, textDecoration: 'none',
                            }}
                          >
                            PDF Publicado <ExternalLink size={13} />
                          </a>
                        )}

                        {canEdit && cert.status === 'en_firma' && (
                          <button
                            type="button"
                            onClick={() => { setObserveTarget(cert); setObserveNote(''); }}
                            title="Devolver a Publicaciones con nota de ajuste"
                            style={{
                              padding: '9px 11px', borderRadius: '10px', border: '1px solid #FECACA',
                              background: '#FEF2F2', color: '#DC2626', cursor: 'pointer',
                            }}
                          >
                            <MessageSquareWarning size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB: BANDEJA GENERAL DE EXPEDIENTES                              */}
        {/* ================================================================ */}
        {activeTab === 'bandeja' && (
          <div className="card" style={{ padding: '20px 24px' }}>
            {/* Filter Bar */}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ flex: 1, minWidth: '240px', position: 'relative' }}>
                <Search size={16} color="#64748B" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Buscar por investigador, título, consecutivo, radicado RAD-... o QR USB-..."
                  style={{
                    width: '100%', padding: '9px 12px 9px 36px', borderRadius: '10px',
                    border: '1.5px solid #CBD5E1', fontSize: '13px', outline: 'none',
                  }}
                />
              </div>

              {/* Origin Filter Pills */}
              <div style={{ display: 'inline-flex', background: '#F1F5F9', padding: '3px', borderRadius: '10px' }}>
                {[
                  { id: 'all', label: 'Todos' },
                  { id: 'interno', label: '🏛️ Internos' },
                  { id: 'externo', label: '🌐 Externos' },
                ].map(o => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setOriginFilter(o.id as any)}
                    style={{
                      padding: '6px 12px', borderRadius: '8px', border: 'none', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                      background: originFilter === o.id ? 'white' : 'transparent',
                      color: originFilter === o.id ? '#0F172A' : '#64748B',
                    }}
                  >
                    {o.label}
                  </button>
                ))}
              </div>

              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
                style={{ padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #CBD5E1', fontSize: '12.5px', fontWeight: 600 }}
              >
                <option value="all">Todos los estados</option>
                <option value="solicitado">📥 Solicitados</option>
                <option value="en_firma">✍️ En Firma Vicerrectoría</option>
                <option value="observado">⚠️ Con Observación</option>
                <option value="generado">📄 Proyectados (Jefatura)</option>
                <option value="firmado">✅ Firmados — Listos Entrega</option>
                <option value="entregado">📬 Entregados</option>
                <option value="atendido">✅ Atendidos</option>
                <option value="expedido">✅ Expedidos</option>
                <option value="rechazado">❌ Rechazados</option>
              </select>

              <select
                value={filterCategory}
                onChange={e => setFilterCategory(e.target.value)}
                style={{ padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #CBD5E1', fontSize: '12.5px', fontWeight: 600 }}
              >
                <option value="all">Todas las categorías</option>
                {(Object.keys(CATEGORY_LABELS) as CertificateCategory[]).map(cat => (
                  <option key={cat} value={cat}>{CATEGORY_LABELS[cat]}</option>
                ))}
              </select>

              <button
                type="button"
                onClick={fetchCertificates}
                title="Refrescar bandeja"
                style={{ padding: '9px 11px', borderRadius: '10px', border: '1px solid #CBD5E1', background: 'white', cursor: 'pointer' }}
              >
                <RefreshCw size={15} color="#475569" />
              </button>
            </div>

            {loading ? (
              <div style={{ padding: '48px', textAlign: 'center', color: '#64748B' }}>Cargando expedientes...</div>
            ) : filteredGeneral.length === 0 ? (
              <div style={{ padding: '48px', textAlign: 'center', color: '#64748B', background: '#F8FAFC', borderRadius: '12px' }}>
                No se encontraron expedientes con los filtros seleccionados.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid #E2E8F0', textAlign: 'left', color: '#64748B', fontSize: '11.5px', textTransform: 'uppercase' }}>
                      <th style={{ padding: '10px 10px' }}># / QR</th>
                      <th style={{ padding: '10px 10px' }}>Investigador</th>
                      <th style={{ padding: '10px 10px' }}>Origen / Producto</th>
                      <th style={{ padding: '10px 10px' }}>Obra y Soportes</th>
                      <th style={{ padding: '10px 10px' }}>Estado del Flujo</th>
                      <th style={{ padding: '10px 10px', textAlign: 'right' }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredGeneral.map(cert => {
                      const gd = cert.generated_data || {};
                      const orig = resolveOrigin(cert);
                      const prod = gd.product_code ? getMincienciasProduct(gd.product_code) : null;
                      const catInfo = cert.document_category ? CATEGORY_COLORS[cert.document_category] : null;
                      const dispStatus = getDisplayStatus(cert);
                      const st = STATUS_CONFIG[dispStatus] || { label: dispStatus, bg: '#F1F5F9', color: '#475569' };
                      const supports: { label: string; url: string }[] = Array.isArray(gd.support_files) ? gd.support_files : [];
                      const isUploading = uploadingCertId === cert.id;

                      return (
                        <tr key={cert.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                          <td style={{ padding: '12px 10px', verticalAlign: 'top' }}>
                            <div style={{ fontWeight: 800, color: '#0F172A' }}>#{cert.consecutive_number}</div>
                            {gd.verification_code && (
                              <Link
                                href={`/verificar/${encodeURIComponent(gd.verification_code)}`}
                                target="_blank"
                                style={{ fontSize: '10.5px', fontWeight: 700, color: '#09843B', fontFamily: 'monospace', textDecoration: 'none', display: 'block', marginTop: '2px' }}
                              >
                                {gd.verification_code} ↗
                              </Link>
                            )}
                            {gd.tracking_code && (
                              <div style={{ fontSize: '10px', color: '#64748B', fontFamily: 'monospace' }}>{gd.tracking_code}</div>
                            )}
                          </td>

                          <td style={{ padding: '12px 10px', verticalAlign: 'top' }}>
                            <div style={{ fontWeight: 700, color: '#0F172A' }}>{cert.recipient_name}</div>
                            {cert.recipient_cedula && (
                              <div style={{ fontSize: '11px', color: '#64748B' }}>{cert.recipient_document_type || 'C.C.'} {cert.recipient_cedula}</div>
                            )}
                            {cert.requester_email && (
                              <div style={{ fontSize: '11px', color: '#64748B' }}>{cert.requester_email}</div>
                            )}
                          </td>

                          <td style={{ padding: '12px 10px', verticalAlign: 'top' }}>
                            <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginBottom: '4px' }}>
                              <span style={{
                                display: 'inline-flex', alignItems: 'center', gap: '3px',
                                padding: '2px 7px', borderRadius: '999px', fontSize: '10.5px', fontWeight: 800,
                                background: orig === 'interno' ? '#DCFCE7' : '#FFEDD5',
                                color: orig === 'interno' ? '#166534' : '#C2410C',
                              }}>
                                {orig === 'interno' ? <><Building2 size={11} /> Unisimón</> : <><Globe2 size={11} /> Externa</>}
                              </span>
                              {gd.bundle_total > 1 && (
                                <span style={{ padding: '2px 7px', borderRadius: '999px', fontSize: '10px', fontWeight: 800, background: '#EDE9FE', color: '#6D28D9' }}>
                                  {gd.bundle_index}/{gd.bundle_total}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#334155' }}>
                              {prod ? `${prod.number}. ${prod.shortTitle}` : (catInfo && cert.document_category ? `${catInfo.icon} ${CATEGORY_LABELS[cert.document_category]}` : cert.certificate_type)}
                            </div>
                            {gd.bundle_role_label && (
                              <div style={{ fontSize: '10.5px', color: '#64748B' }}>{gd.bundle_role_label}</div>
                            )}
                          </td>

                          <td style={{ padding: '12px 10px', verticalAlign: 'top', maxWidth: '280px' }}>
                            <div style={{ fontWeight: 600, color: '#1E293B', lineHeight: 1.35 }}>
                              {cert.title_reference || gd.libro_titulo || 'Sin título'}
                            </div>
                            {orig === 'externo' && gd.editorial && (
                              <div style={{ fontSize: '11px', color: '#9A3412', fontWeight: 600, marginTop: '2px' }}>
                                Editorial: {gd.editorial}
                              </div>
                            )}
                            {(supports.length > 0 || gd.url_bonga || gd.enlace_repositorio) && (
                              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '5px' }}>
                                {(gd.url_bonga || gd.enlace_repositorio) && (
                                  <a
                                    href={gd.url_bonga || gd.enlace_repositorio}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{
                                      fontSize: '10.5px', fontWeight: 800, color: '#15803D', background: '#DCFCE7',
                                      padding: '2px 7px', borderRadius: '6px', textDecoration: 'none',
                                    }}
                                  >
                                    📚 Bonga ↗
                                  </a>
                                )}
                                {supports.map((sf, idx) => (
                                  <a
                                    key={idx}
                                    href={sf.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{
                                      fontSize: '10.5px', fontWeight: 700, color: '#1D4ED8', background: '#EFF6FF',
                                      padding: '2px 7px', borderRadius: '6px', textDecoration: 'none',
                                    }}
                                  >
                                    📎 Soporte {idx + 1} ↗
                                  </a>
                                ))}
                              </div>
                            )}
                            {dispStatus === 'observado' && gd.review_notes && (
                              <div style={{ marginTop: '6px', padding: '5px 8px', borderRadius: '6px', background: '#FEF2F2', color: '#B91C1C', fontSize: '11px' }}>
                                <strong>Nota Vicerrectoría:</strong> {gd.review_notes}
                              </div>
                            )}
                          </td>

                          <td style={{ padding: '12px 10px', verticalAlign: 'top' }}>
                            {canEdit ? (
                              <select
                                value={dispStatus}
                                onChange={e => handleStatusChange(cert.id, e.target.value)}
                                style={{
                                  padding: '5px 9px', borderRadius: '999px', border: 'none',
                                  background: st.bg, color: st.color, fontSize: '11.5px', fontWeight: 800, cursor: 'pointer',
                                }}
                              >
                                <option value="solicitado">📥 Solicitado</option>
                                <option value="en_firma">✍️ En Firma Vicerrectoría</option>
                                <option value="observado">⚠️ Con Observación</option>
                                <option value="generado">📄 Proyectado (Jefatura)</option>
                                <option value="expedido">✅ Firmado y Publicado</option>
                                <option value="atendido">📬 Entregado al Profesor</option>
                                <option value="rechazado">❌ Rechazado</option>
                              </select>
                            ) : (
                              <span style={{ padding: '4px 10px', borderRadius: '999px', background: st.bg, color: st.color, fontSize: '11px', fontWeight: 700 }}>
                                {st.label}
                              </span>
                            )}
                          </td>

                          <td style={{ padding: '12px 10px', verticalAlign: 'top', textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                              {/* Action 1: Audit & Project if incoming request */}
                              {canProject && (cert.status === 'solicitado' || cert.status === 'observado') && (
                                <button
                                  type="button"
                                  onClick={() => openAuditWizard(cert)}
                                  style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '5px',
                                    padding: '6px 11px', borderRadius: '8px', border: 'none',
                                    background: '#09843B', color: 'white', fontSize: '11.5px', fontWeight: 800, cursor: 'pointer',
                                  }}
                                >
                                  <Send size={12} /> Auditar y Proyectar
                                </button>
                              )}

                              {/* Action 2: Download Signed Official PDF if available */}
                              {cert.file_url && (
                                <a
                                  href={cert.file_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Descargar certificado oficial firmado"
                                  style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '4px',
                                    padding: '6px 10px', borderRadius: '8px',
                                    background: '#DCFCE7', color: '#15803D', fontSize: '11.5px', fontWeight: 800, textDecoration: 'none',
                                  }}
                                >
                                  <ShieldCheck size={13} /> PDF Firmado
                                </a>
                              )}

                              {/* Action 3: Mark Delivered once signed */}
                              {canProject && cert.status === 'expedido' && Boolean(cert.file_url) && (
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(cert.id, 'atendido')}
                                  style={{
                                    padding: '6px 10px', borderRadius: '8px', border: '1px solid #86EFAC',
                                    background: 'white', color: '#15803D', fontSize: '11px', fontWeight: 800, cursor: 'pointer',
                                  }}
                                >
                                  Marcar Entregado
                                </button>
                              )}

                              {/* Action 4: Preview in App + Download .docx draft */}
                              {cert.status !== 'solicitado' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setViewerQueue({ list: [cert], index: 0 })}
                                    title="Ver certificado en pantalla y/o aplicar firma digital"
                                    style={{
                                      display: 'inline-flex', alignItems: 'center', gap: '4px',
                                      padding: '6px 9px', borderRadius: '8px', border: '1px solid #CBD5E1',
                                      background: '#F8FAFC', color: '#0F172A', fontSize: '11px', fontWeight: 800, cursor: 'pointer',
                                    }}
                                  >
                                    <Eye size={13} /> Ver
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadProjectedDocx(cert)}
                                    title="Descargar borrador .docx proyectado con QR"
                                    style={{
                                      display: 'inline-flex', alignItems: 'center', gap: '4px',
                                      padding: '6px 9px', borderRadius: '8px', border: '1px solid #CBD5E1',
                                      background: 'white', color: '#334155', fontSize: '11px', fontWeight: 700, cursor: 'pointer',
                                    }}
                                  >
                                    <FileText size={13} /> .docx
                                  </button>
                                </>
                              )}

                              {/* Action 5: Upload signed PDF directly (e.g. for Jefe de Publicaciones certificates) */}
                              {canEdit && cert.status !== 'solicitado' && !cert.file_url && (
                                <label
                                  title="Subir certificado firmado (PDF)"
                                  style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '4px',
                                    padding: '6px 9px', borderRadius: '8px', border: '1px solid #CBD5E1',
                                    background: '#F8FAFC', color: '#0F172A', fontSize: '11px', fontWeight: 700, cursor: 'pointer',
                                  }}
                                >
                                  {isUploading ? <Loader2 size={12} /> : <Upload size={12} />} Subir Firmado
                                  <input
                                    type="file"
                                    accept=".pdf,.docx"
                                    onChange={e => {
                                      const f = e.target.files?.[0];
                                      if (f) handleUploadSignedDocument(cert, f);
                                    }}
                                    style={{ display: 'none' }}
                                  />
                                </label>
                              )}

                              {/* Delete */}
                              {canProject && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(cert)}
                                  title="Eliminar registro"
                                  style={{
                                    padding: '6px 8px', borderRadius: '8px', border: 'none',
                                    background: 'transparent', color: '#94A3B8', cursor: 'pointer',
                                  }}
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Wizard Modal */}
      {showForm && (
        <CertificateForm
          onClose={() => { setShowForm(false); setPrefillData(undefined); }}
          onGenerated={() => { setShowForm(false); setPrefillData(undefined); fetchCertificates(); }}
          prefillData={prefillData?.solicitudId || prefillData?.generatedData ? prefillData : undefined}
        />
      )}

      {/* Microsoft Forms Excel Import Modal */}
      {showFormsImport && (
        <FormsImportModal
          onClose={() => setShowFormsImport(false)}
          onImportComplete={() => fetchCertificates()}
        />
      )}

      {/* Observation Modal (Lizyany returns with note) */}
      {observeTarget && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1050, padding: '16px',
        }}>
          <div style={{ background: 'white', borderRadius: '16px', maxWidth: '460px', width: '100%', padding: '24px' }}>
            <h3 style={{ margin: '0 0 8px', fontSize: '17px', fontWeight: 800, color: '#991B1B' }}>
              Devolver con Observación a Publicaciones
            </h3>
            <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#475569' }}>
              Indica el ajuste requerido para el certificado de <strong>{observeTarget.recipient_name}</strong>:
            </p>
            <textarea
              rows={3}
              value={observeNote}
              onChange={e => setObserveNote(e.target.value)}
              placeholder="Ej: Ajustar número de ISBN o adjuntar acta de inicio del proyecto..."
              style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1.5px solid #CBD5E1', fontSize: '13px' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
              <button
                type="button"
                onClick={() => setObserveTarget(null)}
                style={{ padding: '8px 16px', borderRadius: '9px', border: '1px solid #CBD5E1', background: 'white', cursor: 'pointer', fontWeight: 600 }}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!observeNote.trim()}
                onClick={handleSubmitObservation}
                style={{ padding: '8px 18px', borderRadius: '9px', border: 'none', background: '#DC2626', color: 'white', cursor: 'pointer', fontWeight: 700 }}
              >
                Enviar Observación
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Live Viewer & Digital Signature Modal (Lizyany / Admin) */}
      {viewerQueue && (
        <CertificateSignatureModal
          queue={viewerQueue.list}
          initialIndex={viewerQueue.index}
          canSign={isSignatureManager || profile?.role === 'admin' || profile?.role === 'director'}
          onClose={() => setViewerQueue(null)}
          onPublished={async () => {
            await fetchCertificates();
          }}
          onObserved={async (certId, note) => {
            const target = certificates.find(c => c.id === certId);
            const nextGd = {
              ...(target?.generated_data || {}),
              workflow_status: 'observado',
              review_notes: note,
              observed_at: new Date().toISOString(),
            };
            await supabase
              .from('certificates')
              .update({ status: 'solicitado', generated_data: nextGd })
              .eq('id', certId);
            await fetchCertificates();
          }}
        />
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <ConfirmDialog
          isOpen={!!deleteTarget}
          title="Eliminar expediente de certificado"
          message={`¿Estás seguro de eliminar el expediente de "${deleteTarget.recipient_name}"? Esta acción no se puede deshacer.`}
          onConfirm={handleDelete}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
