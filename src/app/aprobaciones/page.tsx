'use client';

import { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  UploadCloud,
  FileText,
  ExternalLink,
  Search,
  RefreshCw,
  AlertTriangle,
  Award,
  Receipt,
  Languages,
  CheckSquare,
  Square,
  Eye,
  Trash2,
  Sparkles,
  Download,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { invalidateInstantClientCache } from '@/lib/clientFastCache';
import type { MentorEnrichmentSheet } from '@/lib/articlesTypesAndConstants';

type ApprovalItemKind =
  | 'ENAGO_VOBO_DIRECCION'
  | 'APC_PROYECTOS'
  | 'APC_VOBO_DIRECCION'
  | 'APC_AUTH_VICERRECTORIA'
  | 'CERT_EN_FIRMA';

interface ApprovalItem {
  uid: string;
  id: string;
  kind: ApprovalItemKind;
  kindLabel: string;
  code: string;
  secondaryCode?: string | null;
  title: string;
  authorName: string;
  recipientCedula?: string | null;
  authorEmail?: string | null;
  campus?: string | null;
  program?: string | null;
  faculty?: string | null;
  journalOrPublisher?: string | null;
  quartile?: string | null;
  serviceDetail?: string | null;
  quotedAmountUSD?: number | null;
  assignedMentorName?: string | null;
  amountLabel: string;
  requestedAt?: string | null;
  canApprove: boolean;
  certStatus?: string;
  consecutiveNumber?: number;
  mentorSheet?: MentorEnrichmentSheet | null;
  projectsReview?: {
    reviewedBy?: string;
    reviewedAt?: string;
    bankVerified?: boolean;
    comments?: string;
  } | null;
  supports: Array<{ label: string; url: string }>;
  policyAlerts: string[];
}

interface SignableCert {
  id: string;
  consecutiveNumber: number;
  trackingCode?: string | null;
  verificationCode?: string | null;
  recipientName: string;
  recipientCedula?: string | null;
  titleReference?: string | null;
  requesterEmail?: string | null;
  status: string;
}

interface StagedSignedPdf {
  localId: string;
  file: File;
  matchedCertId: string;
  matchReason: string;
}

function normAlphaNum(s?: string | null): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function autoMatchFileToCert(file: File, certs: SignableCert[]): { certId: string; reason: string } {
  const baseName = file.name.replace(/\.[^.]+$/, '');
  const upperName = baseName.toUpperCase();

  // 1. Código QR o Radicado exacto (USB-YYYY-XXXXXX / CERT-YYYY-XXXX)
  const byCode = certs.find((c) => {
    const vCode = String(c.verificationCode || '').toUpperCase();
    const tCode = String(c.trackingCode || '').toUpperCase();
    return (vCode && upperName.includes(vCode)) || (tCode && upperName.includes(tCode));
  });
  if (byCode) {
    return { certId: byCode.id, reason: `Código detectado (#${byCode.consecutiveNumber})` };
  }

  // 2. Número consecutivo al inicio o explícito ("45-Certificado...", "CERT_45", "Nro 45")
  const numMatch =
    baseName.match(/^(?:cert(?:ificado)?[-_\s#]*)?0*(\d{1,5})(?:\b|[-_])/i) ||
    baseName.match(/(?:nro|consecutivo|#)[-_\s]*0*(\d{1,5})\b/i);
  if (numMatch) {
    const num = parseInt(numMatch[1], 10);
    const byNum = certs.find((c) => Number(c.consecutiveNumber) === num);
    if (byNum) {
      return { certId: byNum.id, reason: `Consecutivo #${byNum.consecutiveNumber}` };
    }
  }

  // 3. Cédula o nombre normalizado del docente en certificados pendientes de firma
  const normFile = normAlphaNum(baseName);
  const digitsInFile = baseName.replace(/\D/g, '');
  const pendingPool = certs.filter((c) => ['en_firma', 'generado', 'solicitado'].includes(c.status));
  const byPerson = pendingPool.find((c) => {
    const ced = String(c.recipientCedula || '').replace(/\D/g, '');
    if (ced.length >= 6 && digitsInFile.includes(ced)) return true;
    const recNorm = normAlphaNum(c.recipientName);
    return recNorm.length >= 8 && normFile.includes(recNorm);
  });
  if (byPerson) {
    return { certId: byPerson.id, reason: `Cédula / Autor (${byPerson.recipientName})` };
  }

  return { certId: '', reason: 'Sin coincidencia automática — selecciona el certificado manualmente' };
}

function getPreviewIframeSrc(url: string): string {
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.docx') || lower.endsWith('.doc') || lower.endsWith('.xlsx')) {
    return `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`;
  }
  return url;
}

function AprobacionesInner() {
  const { profile } = useAuth();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') === 'carga-masiva' ? 'carga-masiva' : 'cola';

  const [activeTab, setActiveTab] = useState<'cola' | 'carga-masiva'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [signableCertificates, setSignableCertificates] = useState<SignableCert[]>([]);

  // Filtros reactivos
  const [filterScope, setFilterScope] = useState<'ALL' | 'MINE' | ApprovalItemKind>('MINE');
  const [selectedFaculty, setSelectedFaculty] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Selección en lote y visor lateral
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [focusedUid, setFocusedUid] = useState<string | null>(null);
  const [activeSupportIdx, setActiveSupportIdx] = useState(0);
  const [batchComment, setBatchComment] = useState('');
  const [processingBatch, setProcessingBatch] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Carga masiva Drag & Drop de PDFs firmados
  const [isDragging, setIsDragging] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<StagedSignedPdf[]>([]);
  const [uploadingBulk, setUploadingBulk] = useState(false);
  const [bulkUploadResults, setBulkUploadResults] = useState<
    Array<{
      fileName: string;
      matched: boolean;
      consecutiveNumber?: number;
      recipientName?: string;
      publicUrl?: string;
      error?: string;
    }>
  >([]);

  const loadInbox = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/approvals-inbox', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const loadedItems: ApprovalItem[] = data.items || [];
        setItems(loadedItems);
        setSignableCertificates(data.signableCertificates || []);
        if (loadedItems.length > 0) {
          const defaultFocus = loadedItems.find((i) => i.canApprove) || loadedItems[0];
          setFocusedUid((prev) => (prev && loadedItems.some((i) => i.uid === prev) ? prev : defaultFocus.uid));
        } else {
          setFocusedUid(null);
        }
        // Si el usuario no tiene pendientes propios pero hay pendientes globales, mostrar TODOS automáticamente
        if (loadedItems.filter((i) => i.canApprove).length === 0 && loadedItems.length > 0) {
          setFilterScope('ALL');
        }
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    if (searchParams.get('tab') === 'carga-masiva') {
      setActiveTab('carga-masiva');
    }
  }, [searchParams]);

  const faculties = useMemo(() => {
    const s = new Set<string>();
    for (const it of items) {
      if (it.faculty) s.add(it.faculty);
    }
    return Array.from(s).sort();
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = normAlphaNum(searchQuery);
    return items.filter((it) => {
      if (filterScope === 'MINE' && !it.canApprove) return false;
      if (filterScope !== 'ALL' && filterScope !== 'MINE' && it.kind !== filterScope) return false;
      if (selectedFaculty !== 'ALL' && it.faculty !== selectedFaculty) return false;
      if (q) {
        const hay = normAlphaNum(
          `${it.code} ${it.secondaryCode || ''} ${it.title} ${it.authorName} ${it.faculty || ''} ${it.journalOrPublisher || ''}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, filterScope, selectedFaculty, searchQuery]);

  // Tarjetas KPI 100% reactivas a los filtros activos
  const kpiStats = useMemo(() => {
    const base = selectedFaculty === 'ALL' && !searchQuery ? items : filteredItems;
    return {
      myPending: base.filter((i) => i.canApprove).length,
      totalQueue: base.length,
      apcAndEnago: base.filter((i) => i.kind !== 'CERT_EN_FIRMA').length,
      certsQueue: base.filter((i) => i.kind === 'CERT_EN_FIRMA').length,
    };
  }, [items, filteredItems, selectedFaculty, searchQuery]);

  const focusedItem = useMemo(
    () => filteredItems.find((i) => i.uid === focusedUid) || items.find((i) => i.uid === focusedUid) || filteredItems[0] || null,
    [filteredItems, items, focusedUid]
  );

  useEffect(() => {
    setActiveSupportIdx(0);
  }, [focusedItem?.uid]);

  const approvableVisibleUids = useMemo(
    () => filteredItems.filter((i) => i.canApprove).map((i) => i.uid),
    [filteredItems]
  );

  const toggleSelect = (uid: string) => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    const allSelected = approvableVisibleUids.length > 0 && approvableVisibleUids.every((u) => selectedUids.has(u));
    if (allSelected) {
      setSelectedUids(new Set());
    } else {
      setSelectedUids(new Set(approvableVisibleUids));
    }
  };

  const executeDecision = async (targetItems: ApprovalItem[], approved: boolean) => {
    if (targetItems.length === 0) return;
    setProcessingBatch(true);
    setFeedbackBanner(null);
    try {
      const res = await fetch('/api/approvals-inbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'batch_decide',
          items: targetItems.map((it) => ({
            id: it.id,
            kind: it.kind,
            approved,
            comments:
              batchComment.trim() ||
              (approved
                ? 'VoBo / Autorización otorgada desde Bandeja Ejecutiva Unificada.'
                : 'Devuelto con observación desde Bandeja Ejecutiva Unificada.'),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedbackBanner({ type: 'err', text: data.error || 'No fue posible procesar la decisión.' });
      } else {
        setFeedbackBanner({
          type: 'ok',
          text: `${approved ? '✅ Aprobados / Firmados' : '⚠️ Observados'} ${data.processedCount} trámite(s) con notificación automática disparada.`,
        });
        setSelectedUids(new Set());
        setBatchComment('');
        invalidateInstantClientCache();
        await loadInbox();
      }
    } catch {
      setFeedbackBanner({ type: 'err', text: 'Error de red procesando la aprobación en lote.' });
    } finally {
      setProcessingBatch(false);
    }
  };

  const handleFilesAdded = (fileList: FileList | File[]) => {
    const arr = Array.from(fileList).filter((f) => f.size > 0);
    if (arr.length === 0) return;
    setBulkUploadResults([]);
    const mapped: StagedSignedPdf[] = arr.map((f) => {
      const match = autoMatchFileToCert(f, signableCertificates);
      return {
        localId: `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 8)}`,
        file: f,
        matchedCertId: match.certId,
        matchReason: match.reason,
      };
    });
    setStagedFiles((prev) => [...prev, ...mapped]);
  };

  const handleBulkUploadSubmit = async () => {
    if (stagedFiles.length === 0) return;
    setUploadingBulk(true);
    setFeedbackBanner(null);
    try {
      const fd = new FormData();
      stagedFiles.forEach((sf, idx) => {
        fd.append('files', sf.file);
        if (sf.matchedCertId) {
          fd.append(`cert_id_${idx}`, sf.matchedCertId);
        }
      });

      const res = await fetch('/api/approvals-inbox', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedbackBanner({ type: 'err', text: data.error || 'Error subiendo lote de certificados firmados.' });
      } else {
        setBulkUploadResults(data.results || []);
        setFeedbackBanner({
          type: 'ok',
          text: `📜 Publicados ${data.publishedCount} de ${data.totalFiles} certificado(s) firmado(s) con código QR activo y notificación al docente.`,
        });
        // Dejar en staging únicamente los que no tuvieron coincidencia para que el usuario los asigne si desea
        const failedNames = new Set(
          (data.results || []).filter((r: any) => !r.matched || r.error).map((r: any) => r.fileName)
        );
        setStagedFiles((prev) => prev.filter((sf) => failedNames.has(sf.file.name)));
        invalidateInstantClientCache();
        await loadInbox();
      }
    } catch {
      setFeedbackBanner({ type: 'err', text: 'Error de conexión durante la carga masiva de PDFs.' });
    } finally {
      setUploadingBulk(false);
    }
  };

  const isNatalyDirector = (profile?.email || '').toLowerCase().trim() === 'nataly.galan@unisimon.edu.co';
  const canUploadCerts = ['admin', 'gestor_firmas', 'editor_libros'].includes(profile?.role || '') && !isNatalyDirector;

  const handleExportMentorExcel = async () => {
    const XLSX = await import('xlsx');
    const sourceRows = filteredItems.filter((it) => it.kind !== 'CERT_EN_FIRMA');
    const data = sourceRows.map((it, idx) => {
      const ms = it.mentorSheet || {};
      return {
        No: idx + 1,
        Radicado: it.code,
        Tramite: it.kind === 'ENAGO_VOBO_DIRECCION' ? 'Traducción ENAGO (Cotización INQ)' : 'Pago APC',
        'Código INQ / Factura': it.secondaryCode || 'S/N',
        'Investigador Solicitante': it.authorName,
        Cédula: it.recipientCedula || '',
        Sede: it.campus || '',
        Facultad: it.faculty || '',
        Programa: it.program || '',
        'Categoría Minciencias': ms.mincienciasCategory || '',
        'Grupo de Investigación': ms.groupNameVerified || '',
        'Cat. Grupo': ms.groupCategory || '',
        'Vinculado CvLAC/GrupLAC': ms.cvlacGruplacLinked || '',
        'Apoyos Previos Docente': ms.priorSupportsSummary || '',
        'Autor Correspondencia USB': ms.correspondingAuthorUsb || '',
        'Afiliación USB Normalizada': ms.institutionalAffiliationOk || '',
        'Título del Manuscrito': it.title,
        'Revista Verificada': ms.verifiedJournal || it.journalOrPublisher || '',
        ISSN: ms.verifiedIssn || '',
        Editorial: ms.verifiedPublisher || '',
        'Vigencia Scopus': ms.scopusCoverageStatus || '',
        'Cuartil Scopus': ms.quartileScopus || it.quartile || '',
        'WoS / Publindex': ms.quartileWosOrPublindex || '',
        'Modalidad Acceso': ms.openAccessModality || '',
        'Veredicto Anti-Depredadoras': ms.predatoryVerdict || '',
        '% Similitud Compilatio': ms.similarityPctVerified != null ? `${ms.similarityPctVerified}%` : 'Pendiente',
        'Detalle Servicio': it.serviceDetail || '',
        'Valor Solicitud': it.amountLabel,
        'Fuente / Paquete': ms.paymentSourceLabel || '',
        'Mentor Profesional': ms.completedBy || it.assignedMentorName || '',
        'Recomendación del Mentor': ms.mentorRecommendation || '',
        'Observaciones para Dirección': ms.mentorNotesForDirector || '',
      };
    });
    const ws = XLSX.utils.json_to_sheet(data.length ? data : [{ Mensaje: 'Sin solicitudes pendientes en este filtro' }]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Relacion_Mentor_VoBo');
    XLSX.writeFile(wb, `Relacion_Solicitudes_Traduccion_y_APC_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="page-container">
      {/* ─── HERO BANNER INSTITUCIONAL UNISIMÓN ─── */}
      <div
        style={{
          background: 'linear-gradient(135deg, #04391B 0%, #09843B 50%, #0E7490 100%)',
          borderRadius: '20px',
          padding: '26px 32px',
          color: 'white',
          marginBottom: '20px',
          boxShadow: '0 14px 34px -10px rgba(6, 78, 36, 0.38)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '20px',
        }}
      >
        <div style={{ maxWidth: '680px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              background: 'rgba(255,255,255,0.16)',
              padding: '4px 13px',
              borderRadius: '30px',
              fontSize: '11.5px',
              fontWeight: 700,
              marginBottom: '10px',
              border: '1px solid rgba(255,255,255,0.25)',
            }}
          >
            <ShieldCheck size={14} />{' '}
            {isNatalyDirector
              ? 'DIRECCIÓN DE INVESTIGACIÓN · VISTO BUENO DE TRADUCCIONES ENAGO (INQ) Y PAGOS APC'
              : 'VENTANILLA EJECUTIVA UNIFICADA · CERO DESCARGAS MANUALES'}
          </div>
          <h1 style={{ fontSize: '27px', fontWeight: 800, margin: '0 0 6px 0', letterSpacing: '-0.3px' }}>
            {isNatalyDirector
              ? 'Aprobación Ejecutiva de Traducciones (INQ) y Pagos APC'
              : 'Bandeja Rápida de Firmas, VoBo en Lote y Carga Masiva PDF'}
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            {isNatalyDirector
              ? 'Consulta en pantalla toda la ficha técnica consolidada por el mentor (categoría, grupo, similitud Compilatio, vigencia Scopus, cuartil y cotización INQ) junto con sus soportes PDF para aprobar o devolver en 1 clic.'
              : 'Revisa soportes PDF en pantalla dividida, aprueba múltiples cotizaciones ENAGO, facturas APC y pases a firma en 1 clic, o arrastra decenas de certificados firmados para publicarlos y notificar automáticamente al autor.'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={loadInbox}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '10px 16px',
              borderRadius: '12px',
              border: '1px solid rgba(255,255,255,0.35)',
              background: 'rgba(255,255,255,0.14)',
              color: 'white',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={15} /> Actualizar Cola
          </button>
          <button
            type="button"
            onClick={handleExportMentorExcel}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '10px 16px',
              borderRadius: '12px',
              border: 'none',
              background: 'white',
              color: '#04391B',
              fontSize: '13px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            <Download size={15} /> Exportar Relación Mentor (.xlsx)
          </button>
          {!isNatalyDirector && (
            <Link
              href="/certificates"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                padding: '10px 16px',
                borderRadius: '12px',
                background: 'rgba(255,255,255,0.16)',
                border: '1px solid rgba(255,255,255,0.35)',
                color: 'white',
                fontSize: '13px',
                fontWeight: 800,
                textDecoration: 'none',
              }}
            >
              <Award size={15} /> Certificados
            </Link>
          )}
        </div>
      </div>

      {/* ─── TARJETAS KPI REACTIVAS ─── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '14px',
          marginBottom: '18px',
        }}
      >
        <div className="card" style={{ padding: '16px 18px', borderLeft: '4px solid #09843B' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
            Mis Pendientes Directos
          </div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#09843B', marginTop: '4px' }}>
            {kpiStats.myPending}
          </div>
          <div style={{ fontSize: '12px', color: '#475569' }}>Habilitados para tu perfil hoy</div>
        </div>

        <div className="card" style={{ padding: '16px 18px', borderLeft: '4px solid #0284C7' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
            Total en Cola Institucional
          </div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#0F172A', marginTop: '4px' }}>
            {kpiStats.totalQueue}
          </div>
          <div style={{ fontSize: '12px', color: '#475569' }}>Dirección, Proyectos y Vicerrectoría</div>
        </div>

        <div className="card" style={{ padding: '16px 18px', borderLeft: '4px solid #7C3AED' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
            Apoyos APC + ENAGO
          </div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#6D28D9', marginTop: '4px' }}>
            {kpiStats.apcAndEnago}
          </div>
          <div style={{ fontSize: '12px', color: '#475569' }}>Cotizaciones y facturas por avalar</div>
        </div>

        {!isNatalyDirector && (
          <div className="card" style={{ padding: '16px 18px', borderLeft: '4px solid #D97706' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
              Certificados en Firma / Proyectados
            </div>
            <div style={{ fontSize: '28px', fontWeight: 800, color: '#B45309', marginTop: '4px' }}>
              {kpiStats.certsQueue}
            </div>
            <div style={{ fontSize: '12px', color: '#475569' }}>Listos para firma o carga en lote</div>
          </div>
        )}
      </div>

      {feedbackBanner && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '12px',
            marginBottom: '16px',
            background: feedbackBanner.type === 'ok' ? '#ECFDF5' : '#FEF2F2',
            border: `1px solid ${feedbackBanner.type === 'ok' ? '#A7F3D0' : '#FECACA'}`,
            color: feedbackBanner.type === 'ok' ? '#065F46' : '#991B1B',
            fontSize: '13px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <span>{feedbackBanner.text}</span>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 800, color: 'inherit' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* ─── SELECTOR DE PESTAÑA PRINCIPAL ─── */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <button
          type="button"
          onClick={() => setActiveTab('cola')}
          style={{
            padding: '10px 18px',
            borderRadius: '11px',
            border: activeTab === 'cola' ? '1px solid #09843B' : '1px solid #E2E8F0',
            background: activeTab === 'cola' ? '#09843B' : 'white',
            color: activeTab === 'cola' ? 'white' : '#334155',
            fontWeight: 800,
            fontSize: '13px',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Sparkles size={15} /> Cola de VoBo y Firmas 1-Clic ({items.length})
        </button>

        {canUploadCerts && (
          <button
            type="button"
            onClick={() => setActiveTab('carga-masiva')}
            style={{
              padding: '10px 18px',
              borderRadius: '11px',
              border: activeTab === 'carga-masiva' ? '1px solid #09843B' : '1px solid #E2E8F0',
              background: activeTab === 'carga-masiva' ? '#09843B' : 'white',
              color: activeTab === 'carga-masiva' ? 'white' : '#334155',
              fontWeight: 800,
              fontSize: '13px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <UploadCloud size={16} /> Carga Masiva Drag & Drop de Certificados Firmados
          </button>
        )}
      </div>

      {activeTab === 'cola' ? (
        <>
          {/* ─── BARRA DE FILTROS Y LOTE ─── */}
          <div className="card" style={{ padding: '14px 16px', marginBottom: '16px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {(isNatalyDirector
                  ? [
                      { id: 'MINE', label: `Mis Pendientes (${items.filter((i) => i.canApprove).length})` },
                      { id: 'ENAGO_VOBO_DIRECCION', label: 'Traducciones ENAGO (INQ)' },
                      { id: 'APC_VOBO_DIRECCION', label: 'Pagos APC' },
                    ]
                  : [
                      { id: 'MINE', label: `Mis Pendientes (${items.filter((i) => i.canApprove).length})` },
                      { id: 'ALL', label: `Todos (${items.length})` },
                      { id: 'ENAGO_VOBO_DIRECCION', label: 'ENAGO VoBo (INQ)' },
                      { id: 'APC_PROYECTOS', label: 'APC Proyectos' },
                      { id: 'APC_VOBO_DIRECCION', label: 'APC VoBo Dir.' },
                      { id: 'APC_AUTH_VICERRECTORIA', label: 'APC Vicerrectoría' },
                      { id: 'CERT_EN_FIRMA', label: 'Certificados' },
                    ]
                ).map((pill) => {
                  const active = filterScope === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setFilterScope(pill.id as any)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '999px',
                        border: active ? '1px solid #09843B' : '1px solid #E2E8F0',
                        background: active ? '#ECFDF5' : '#F8FAFC',
                        color: active ? '#065F46' : '#475569',
                        fontSize: '12px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <select
                  value={selectedFaculty}
                  onChange={(e) => setSelectedFaculty(e.target.value)}
                  style={{
                    padding: '7px 11px',
                    borderRadius: '9px',
                    border: '1px solid #CBD5E1',
                    fontSize: '12.5px',
                    background: 'white',
                  }}
                >
                  <option value="ALL">Todas las Facultades</option>
                  {faculties.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>

                <div style={{ position: 'relative' }}>
                  <Search
                    size={14}
                    style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar código, docente, obra..."
                    style={{
                      padding: '7px 12px 7px 30px',
                      borderRadius: '9px',
                      border: '1px solid #CBD5E1',
                      fontSize: '12.5px',
                      width: '230px',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Barra de acción múltiple en 1 clic */}
            {approvableVisibleUids.length > 0 && (
              <div
                style={{
                  marginTop: '12px',
                  paddingTop: '12px',
                  borderTop: '1px solid #F1F5F9',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '10px',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <button
                  type="button"
                  onClick={toggleSelectAllVisible}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    padding: '6px 11px',
                    borderRadius: '8px',
                    border: '1px solid #CBD5E1',
                    background: 'white',
                    fontSize: '12px',
                    fontWeight: 700,
                    color: '#0F172A',
                    cursor: 'pointer',
                  }}
                >
                  {approvableVisibleUids.every((u) => selectedUids.has(u)) ? (
                    <CheckSquare size={15} color="#09843B" />
                  ) : (
                    <Square size={15} color="#64748B" />
                  )}
                  Seleccionar todos mis aprobables ({selectedUids.size}/{approvableVisibleUids.length})
                </button>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', flex: 1, justifyContent: 'flex-end' }}>
                  <input
                    type="text"
                    value={batchComment}
                    onChange={(e) => setBatchComment(e.target.value)}
                    placeholder="Observación o aval opcional para el acta de auditoría..."
                    style={{
                      padding: '7px 12px',
                      borderRadius: '8px',
                      border: '1px solid #CBD5E1',
                      fontSize: '12px',
                      minWidth: '260px',
                    }}
                  />
                  <button
                    type="button"
                    disabled={selectedUids.size === 0 || processingBatch}
                    onClick={() =>
                      executeDecision(
                        items.filter((i) => selectedUids.has(i.uid) && i.canApprove),
                        true
                      )
                    }
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 14px',
                      borderRadius: '9px',
                      border: 'none',
                      background: selectedUids.size > 0 ? '#09843B' : '#CBD5E1',
                      color: 'white',
                      fontSize: '12.5px',
                      fontWeight: 800,
                      cursor: selectedUids.size > 0 ? 'pointer' : 'not-allowed',
                    }}
                  >
                    <CheckCircle2 size={15} /> Aprobar Seleccionados ({selectedUids.size})
                  </button>
                  <button
                    type="button"
                    disabled={selectedUids.size === 0 || processingBatch}
                    onClick={() =>
                      executeDecision(
                        items.filter((i) => selectedUids.has(i.uid) && i.canApprove),
                        false
                      )
                    }
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 13px',
                      borderRadius: '9px',
                      border: '1px solid #FCA5A5',
                      background: selectedUids.size > 0 ? '#FEF2F2' : '#F8FAFC',
                      color: selectedUids.size > 0 ? '#B91C1C' : '#94A3B8',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      cursor: selectedUids.size > 0 ? 'pointer' : 'not-allowed',
                    }}
                  >
                    <XCircle size={15} /> Observar / Devolver
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* ─── PANTALLA DIVIDIDA: LISTA DE TRÁMITES (IZQ) + VISOR PDF SIN DESCARGAS (DER) ─── */}
          {loading ? (
            <div className="card" style={{ padding: '48px', textAlign: 'center', color: '#64748B' }}>
              Cargando cola unificada de firmas y VoBo...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="card" style={{ padding: '48px', textAlign: 'center' }}>
              <CheckCircle2 size={42} color="#09843B" style={{ margin: '0 auto 10px' }} />
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                ¡Bandeja al día! No hay trámites pendientes con los filtros actuales.
              </div>
              <p style={{ fontSize: '13px', color: '#64748B', marginTop: '6px' }}>
                Si tienes certificados firmados por el Vicerrector listos en tu equipo, usa la pestaña de Carga Masiva Drag & Drop arriba.
              </p>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(380px, 1.05fr) minmax(380px, 1fr)',
                gap: '16px',
                alignItems: 'start',
              }}
            >
              {/* Columna Izquierda: Tarjetas de Aprobación */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {filteredItems.map((it) => {
                  const isFocused = focusedItem?.uid === it.uid;
                  const isChecked = selectedUids.has(it.uid);
                  const KindIcon =
                    it.kind === 'ENAGO_VOBO_DIRECCION'
                      ? Languages
                      : it.kind === 'CERT_EN_FIRMA'
                        ? Award
                        : Receipt;

                  return (
                    <div
                      key={it.uid}
                      onClick={() => setFocusedUid(it.uid)}
                      className="card"
                      style={{
                        padding: '14px 16px',
                        cursor: 'pointer',
                        border: isFocused ? '2px solid #09843B' : '1px solid #E2E8F0',
                        background: isFocused ? '#F0FDF4' : 'white',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                        {it.canApprove && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSelect(it.uid);
                            }}
                            style={{ border: 'none', background: 'transparent', padding: '2px', cursor: 'pointer', marginTop: '2px' }}
                          >
                            {isChecked ? <CheckSquare size={18} color="#09843B" /> : <Square size={18} color="#94A3B8" />}
                          </button>
                        )}

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', marginBottom: '5px' }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '11px',
                                fontWeight: 800,
                                padding: '2px 8px',
                                borderRadius: '999px',
                                background: '#DCFCE7',
                                color: '#166534',
                              }}
                            >
                              <KindIcon size={12} /> {it.kindLabel}
                            </span>
                            <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#0F172A' }}>{it.code}</span>
                            {it.quartile && (
                              <span
                                style={{
                                  fontSize: '10.5px',
                                  fontWeight: 800,
                                  padding: '1px 7px',
                                  borderRadius: '6px',
                                  background: '#EFF6FF',
                                  color: '#1D4ED8',
                                }}
                              >
                                {it.quartile}
                              </span>
                            )}
                            <span style={{ marginLeft: 'auto', fontSize: '12px', fontWeight: 800, color: '#047857' }}>
                              {it.amountLabel}
                            </span>
                          </div>

                          <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#0F172A', lineHeight: 1.35, marginBottom: '4px' }}>
                            {it.title}
                          </div>

                          <div style={{ fontSize: '12px', color: '#475569' }}>
                            <strong>{it.authorName}</strong>
                            {it.faculty ? ` · ${it.faculty}` : ''}
                            {it.journalOrPublisher ? ` · ${it.journalOrPublisher}` : ''}
                          </div>

                          {it.policyAlerts?.length > 0 && (
                            <div
                              style={{
                                marginTop: '6px',
                                fontSize: '11px',
                                color: '#B45309',
                                background: '#FFFBEB',
                                border: '1px solid #FDE68A',
                                borderRadius: '7px',
                                padding: '4px 8px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '5px',
                              }}
                            >
                              <AlertTriangle size={12} /> {it.policyAlerts[0]}
                            </div>
                          )}

                          <div
                            style={{
                              marginTop: '10px',
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '8px',
                            }}
                          >
                            <span style={{ fontSize: '11px', color: '#64748B', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <Eye size={13} /> {it.supports.length} soporte(s) adjunto(s)
                            </span>

                            <div style={{ display: 'flex', gap: '6px' }} onClick={(e) => e.stopPropagation()}>
                              {it.kind === 'CERT_EN_FIRMA' && it.certStatus === 'en_firma' && canUploadCerts ? (
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('carga-masiva')}
                                  style={{
                                    padding: '5px 11px',
                                    borderRadius: '7px',
                                    border: '1px solid #09843B',
                                    background: '#09843B',
                                    color: 'white',
                                    fontSize: '11.5px',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                  }}
                                >
                                  Subir PDF Firmado
                                </button>
                              ) : it.canApprove ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={processingBatch}
                                    onClick={() => executeDecision([it], true)}
                                    style={{
                                      padding: '5px 11px',
                                      borderRadius: '7px',
                                      border: 'none',
                                      background: '#09843B',
                                      color: 'white',
                                      fontSize: '11.5px',
                                      fontWeight: 700,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    {it.kind === 'CERT_EN_FIRMA' ? '✓ Pasar a Firma' : '✓ Aprobar 1-Clic'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={processingBatch}
                                    onClick={() => executeDecision([it], false)}
                                    style={{
                                      padding: '5px 10px',
                                      borderRadius: '7px',
                                      border: '1px solid #FECACA',
                                      background: '#FEF2F2',
                                      color: '#B91C1C',
                                      fontSize: '11.5px',
                                      fontWeight: 700,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    Observar
                                  </button>
                                </>
                              ) : (
                                <span style={{ fontSize: '11px', color: '#94A3B8', fontWeight: 600 }}>Solo lectura para tu rol</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Columna Derecha: Visor Embebido de Soportes PDF / Word */}
              <div className="card" style={{ padding: '16px', position: 'sticky', top: '16px' }}>
                {focusedItem ? (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', marginBottom: '10px' }}>
                      <div>
                        <div style={{ fontSize: '11px', fontWeight: 800, color: '#09843B', textTransform: 'uppercase' }}>
                          Ficha del Mentor & Soportes · {focusedItem.code}
                          {focusedItem.secondaryCode ? ` · ${focusedItem.secondaryCode}` : ''}
                        </div>
                        <div style={{ fontSize: '14px', fontWeight: 800, color: '#0F172A', marginTop: '2px' }}>
                          {focusedItem.title}
                        </div>
                      </div>
                      {focusedItem.supports[activeSupportIdx]?.url && (
                        <a
                          href={focusedItem.supports[activeSupportIdx].url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '6px 10px',
                            borderRadius: '8px',
                            border: '1px solid #CBD5E1',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            color: '#0F172A',
                            textDecoration: 'none',
                            flexShrink: 0,
                          }}
                        >
                          <ExternalLink size={13} /> Abrir pestaña
                        </a>
                      )}
                    </div>

                    {focusedItem.mentorSheet && (
                      <div
                        style={{
                          marginBottom: '14px',
                          padding: '13px 14px',
                          borderRadius: '12px',
                          background: '#F8FAFC',
                          border: '1px solid #CBD5E1',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '6px',
                            marginBottom: '9px',
                            paddingBottom: '7px',
                            borderBottom: '1px solid #E2E8F0',
                          }}
                        >
                          <div style={{ fontSize: '12px', fontWeight: 800, color: '#064E24' }}>
                            📋 Ficha Técnica Verificada por el Mentor (Información para VoBo Dirección)
                          </div>
                          {focusedItem.mentorSheet.mentorRecommendation && (
                            <span
                              style={{
                                fontSize: '10.5px',
                                fontWeight: 800,
                                padding: '2px 8px',
                                borderRadius: '999px',
                                background: '#DCFCE7',
                                color: '#166534',
                              }}
                            >
                              {focusedItem.mentorSheet.mentorRecommendation}
                            </span>
                          )}
                        </div>

                        {focusedItem.kind === 'ENAGO_VOBO_DIRECCION' && (
                          <div
                            style={{
                              marginBottom: '9px',
                              padding: '7px 10px',
                              borderRadius: '8px',
                              background: '#EEF2FF',
                              border: '1px solid #C7D2FE',
                              fontSize: '11.5px',
                              color: '#312E81',
                              fontWeight: 700,
                            }}
                          >
                            🔄 Flujo ENAGO: Cotización actual bajo <strong>{focusedItem.secondaryCode || 'INQ'}</strong> ({focusedItem.amountLabel}). Una vez aprobada aquí por Dirección, ENAGO generará el código <strong>UNISIL</strong>.
                          </div>
                        )}

                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                            gap: '7px 12px',
                            fontSize: '11.5px',
                            color: '#334155',
                          }}
                        >
                          <div>
                            <span style={{ color: '#64748B', fontWeight: 700 }}>Docente / Cédula:</span>{' '}
                            <strong>{focusedItem.authorName}</strong> {focusedItem.recipientCedula ? `(${focusedItem.recipientCedula})` : ''}
                          </div>
                          <div>
                            <span style={{ color: '#64748B', fontWeight: 700 }}>Sede / Facultad:</span>{' '}
                            {focusedItem.campus ? `${focusedItem.campus} · ` : ''}
                            {focusedItem.faculty || '—'}
                          </div>
                          <div>
                            <span style={{ color: '#64748B', fontWeight: 700 }}>Cat. Minciencias:</span>{' '}
                            <strong>{focusedItem.mentorSheet.mincienciasCategory || '—'}</strong>
                          </div>
                          <div>
                            <span style={{ color: '#64748B', fontWeight: 700 }}>Grupo / Categoría:</span>{' '}
                            {focusedItem.mentorSheet.groupNameVerified || '—'} ({focusedItem.mentorSheet.groupCategory || '—'})
                          </div>
                          <div>
                            <span style={{ color: '#64748B', fontWeight: 700 }}>CvLAC / GrupLAC:</span>{' '}
                            {focusedItem.mentorSheet.cvlacGruplacLinked || 'Sí'} · Afiliación USB: {focusedItem.mentorSheet.institutionalAffiliationOk || 'Sí'}
                          </div>
                          <div>
                            <span style={{ color: '#64748B', fontWeight: 700 }}>Correspondencia USB:</span>{' '}
                            <strong>{focusedItem.mentorSheet.correspondingAuthorUsb || 'Sí'}</strong>
                          </div>
                          <div style={{ gridColumn: '1 / -1' }}>
                            <span style={{ color: '#64748B', fontWeight: 700 }}>Apoyos previos docente:</span>{' '}
                            <strong>{focusedItem.mentorSheet.priorSupportsSummary || 'Sin apoyos previos registrados'}</strong>
                          </div>
                          <div>
                            <span style={{ color: '#64748B', fontWeight: 700 }}>Revista / ISSN:</span>{' '}
                            <strong>{focusedItem.mentorSheet.verifiedJournal || focusedItem.journalOrPublisher || '—'}</strong> · {focusedItem.mentorSheet.verifiedIssn || 'S/N'}
                          </div>
                          <div>
                            <span style={{ color: '#64748B', fontWeight: 700 }}>Editorial:</span>{' '}
                            {focusedItem.mentorSheet.verifiedPublisher || '—'}
                          </div>
                          <div>
                            <span style={{ color: '#64748B', fontWeight: 700 }}>Vigencia / Cuartil:</span>{' '}
                            <strong>{focusedItem.mentorSheet.scopusCoverageStatus || 'Vigente'}</strong> · Scopus {focusedItem.mentorSheet.quartileScopus || focusedItem.quartile || 'S/C'} ({focusedItem.mentorSheet.quartileWosOrPublindex || 'N/A'})
                          </div>
                          <div>
                            <span style={{ color: '#64748B', fontWeight: 700 }}>Similitud Compilatio:</span>{' '}
                            <strong
                              style={{
                                color:
                                  focusedItem.mentorSheet.similarityPctVerified != null &&
                                  focusedItem.mentorSheet.similarityPctVerified <= 20
                                    ? '#059669'
                                    : '#B45309',
                              }}
                            >
                              {focusedItem.mentorSheet.similarityPctVerified != null
                                ? `${focusedItem.mentorSheet.similarityPctVerified}%`
                                : 'Pendiente'}
                            </strong>{' '}
                            · Anti-Depred.: <strong>{focusedItem.mentorSheet.predatoryVerdict || 'Verificada'}</strong>
                          </div>
                          <div>
                            <span style={{ color: '#64748B', fontWeight: 700 }}>Modalidad / Fuente:</span>{' '}
                            {focusedItem.mentorSheet.openAccessModality || '—'} · {focusedItem.mentorSheet.paymentSourceLabel || '—'}
                          </div>
                          <div>
                            <span style={{ color: '#64748B', fontWeight: 700 }}>Servicio / Mentor:</span>{' '}
                            {focusedItem.serviceDetail || '—'} · <strong>{focusedItem.mentorSheet.completedBy || focusedItem.assignedMentorName || 'Mentor'}</strong>
                          </div>
                        </div>

                        {focusedItem.mentorSheet.mentorNotesForDirector && (
                          <div
                            style={{
                              marginTop: '8px',
                              padding: '7px 10px',
                              borderRadius: '8px',
                              background: '#FFFFFF',
                              border: '1px solid #E2E8F0',
                              fontSize: '11.5px',
                              color: '#0F172A',
                            }}
                          >
                            <strong>Observación del Mentor para Dirección:</strong> {focusedItem.mentorSheet.mentorNotesForDirector}
                          </div>
                        )}
                      </div>
                    )}

                    {focusedItem.supports.length > 0 ? (
                      <>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
                          {focusedItem.supports.map((sup, idx) => (
                            <button
                              key={`${sup.url}-${idx}`}
                              type="button"
                              onClick={() => setActiveSupportIdx(idx)}
                              style={{
                                padding: '5px 10px',
                                borderRadius: '8px',
                                border: activeSupportIdx === idx ? '1px solid #09843B' : '1px solid #E2E8F0',
                                background: activeSupportIdx === idx ? '#ECFDF5' : '#F8FAFC',
                                color: activeSupportIdx === idx ? '#065F46' : '#475569',
                                fontSize: '11.5px',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                              }}
                            >
                              <FileText size={12} /> {sup.label}
                            </button>
                          ))}
                        </div>

                        <iframe
                          key={focusedItem.supports[activeSupportIdx]?.url}
                          src={getPreviewIframeSrc(focusedItem.supports[activeSupportIdx]?.url || '')}
                          title={focusedItem.supports[activeSupportIdx]?.label || 'Soporte PDF'}
                          style={{
                            width: '100%',
                            height: '560px',
                            border: '1px solid #E2E8F0',
                            borderRadius: '10px',
                            background: '#F8FAFC',
                          }}
                        />
                      </>
                    ) : (
                      <div
                        style={{
                          height: '320px',
                          borderRadius: '10px',
                          border: '1px dashed #CBD5E1',
                          background: '#F8FAFC',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '24px',
                          textAlign: 'center',
                          color: '#64748B',
                        }}
                      >
                        <FileText size={34} color="#94A3B8" style={{ marginBottom: '8px' }} />
                        <div style={{ fontSize: '13px', fontWeight: 700, color: '#334155' }}>
                          Este registro aún no tiene PDF adjunto en nube
                        </div>
                        <div style={{ fontSize: '12px', marginTop: '4px' }}>
                          Puedes revisar los metadatos completos del expediente o aprobar directamente si ya validaste la orden.
                        </div>
                      </div>
                    )}
                  </>
                ) : null}
              </div>
            </div>
          )}
        </>
      ) : (
        /* ─── PESTAÑA 2: CARGA MASIVA DRAG & DROP DE CERTIFICADOS FIRMADOS ─── */
        <div className="card" style={{ padding: '24px' }}>
          <div style={{ marginBottom: '16px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', margin: '0 0 4px 0' }}>
              Emparejamiento Inteligente Drag & Drop de Certificados Firmados (PDF)
            </h2>
            <p style={{ fontSize: '13px', color: '#475569', margin: 0 }}>
              Arrastra simultáneamente todos los PDFs firmados por el Vicerrector. El motor detecta automáticamente a qué certificado corresponde cada archivo por <strong>código QR (`USB-2026-...`)</strong>, <strong>radicado (`CERT-...`)</strong>, <strong>número consecutivo</strong>, <strong>cédula</strong> o <strong>nombre del docente</strong>, permitiéndote verificar o ajustar antes de publicar en 1 clic.
            </p>
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                handleFilesAdded(e.dataTransfer.files);
              }
            }}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '36px 24px',
              borderRadius: '16px',
              border: `2px dashed ${isDragging ? '#09843B' : '#94A3B8'}`,
              background: isDragging ? '#ECFDF5' : '#F8FAFC',
              cursor: 'pointer',
              textAlign: 'center',
              transition: 'all 0.15s ease',
            }}
          >
            <UploadCloud size={42} color="#09843B" style={{ marginBottom: '10px' }} />
            <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
              Arrastra aquí tus PDFs firmados o haz clic para seleccionarlos en lote
            </div>
            <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
              Soporta múltiples archivos `.pdf` al mismo tiempo · Actualiza estado a `Expedido` y notifica por correo al autor
            </div>
            <input
              type="file"
              accept="application/pdf,.pdf"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                if (e.target.files?.length) {
                  handleFilesAdded(e.target.files);
                  e.target.value = '';
                }
              }}
            />
          </label>

          {stagedFiles.length > 0 && (
            <div style={{ marginTop: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
                  Archivos listos para publicar ({stagedFiles.length})
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setStagedFiles([])}
                    style={{
                      padding: '8px 13px',
                      borderRadius: '9px',
                      border: '1px solid #CBD5E1',
                      background: 'white',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Limpiar lista
                  </button>
                  <button
                    type="button"
                    disabled={uploadingBulk || stagedFiles.every((s) => !s.matchedCertId)}
                    onClick={handleBulkUploadSubmit}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '9px',
                      border: 'none',
                      background: '#09843B',
                      color: 'white',
                      fontSize: '12.5px',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <CheckCircle2 size={15} />
                    {uploadingBulk
                      ? 'Publicando y notificando...'
                      : `Publicar Certificados Vinculados (${stagedFiles.filter((s) => s.matchedCertId).length})`}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {stagedFiles.map((sf) => (
                  <div
                    key={sf.localId}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(220px, 1fr) minmax(280px, 1.3fr) auto',
                      gap: '12px',
                      alignItems: 'center',
                      padding: '10px 14px',
                      borderRadius: '10px',
                      border: `1px solid ${sf.matchedCertId ? '#A7F3D0' : '#FDE68A'}`,
                      background: sf.matchedCertId ? '#F0FDF4' : '#FFFBEB',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A' }}>{sf.file.name}</div>
                      <div style={{ fontSize: '11px', color: sf.matchedCertId ? '#047857' : '#B45309', fontWeight: 600 }}>
                        {sf.matchReason}
                      </div>
                    </div>

                    <select
                      value={sf.matchedCertId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStagedFiles((prev) =>
                          prev.map((item) =>
                            item.localId === sf.localId
                              ? { ...item, matchedCertId: val, matchReason: val ? 'Asignado manualmente' : 'Sin asignar' }
                              : item
                          )
                        );
                      }}
                      style={{
                        padding: '7px 10px',
                        borderRadius: '8px',
                        border: '1px solid #CBD5E1',
                        fontSize: '12px',
                        background: 'white',
                        width: '100%',
                      }}
                    >
                      <option value="">— Seleccionar certificado destino —</option>
                      {signableCertificates.map((c) => (
                        <option key={c.id} value={c.id}>
                          #{c.consecutiveNumber} · [{c.status.toUpperCase()}] {c.recipientName} — {(c.titleReference || '').slice(0, 55)}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => setStagedFiles((prev) => prev.filter((x) => x.localId !== sf.localId))}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#EF4444',
                        cursor: 'pointer',
                        padding: '4px',
                      }}
                      title="Quitar archivo"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {bulkUploadResults.length > 0 && (
            <div style={{ marginTop: '20px', borderTop: '1px solid #E2E8F0', paddingTop: '16px' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A', marginBottom: '8px' }}>
                Resultado del Lote Procesado
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {bulkUploadResults.map((r, idx) => (
                  <div
                    key={`${r.fileName}-${idx}`}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: r.matched && !r.error ? '#ECFDF5' : '#FEF2F2',
                      fontSize: '12px',
                    }}
                  >
                    <span>
                      <strong>{r.fileName}</strong>{' '}
                      {r.matched && !r.error
                        ? `→ Expedido Consecutivo #${r.consecutiveNumber} (${r.recipientName})`
                        : `→ ${r.error || 'No vinculado'}`}
                    </span>
                    {r.publicUrl && (
                      <a
                        href={r.publicUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: '#09843B', fontWeight: 800, textDecoration: 'none' }}
                      >
                        Ver PDF Firmado ↗
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function AprobacionesPage() {
  return (
    <Suspense fallback={<div className="page-container" style={{ padding: '40px', color: '#64748B' }}>Cargando bandeja ejecutiva...</div>}>
      <AprobacionesInner />
    </Suspense>
  );
}
