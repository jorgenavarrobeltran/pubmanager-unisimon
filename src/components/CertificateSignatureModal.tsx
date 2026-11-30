'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  X,
  CheckCircle2,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Loader2,
  ShieldCheck,
  FileCheck2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  FileText,
  Layers,
  BookOpen,
} from 'lucide-react';
import {
  extractRenderedCertificateStructure,
  buildSignedCertificatePdfAndDocx,
  type RenderedCertificateStructure,
  type RenderedDocBlock,
} from '@/lib/certificateGenerator';

export interface SignableCertificate {
  id: string;
  certificate_type: string;
  consecutive_number: number;
  recipient_name: string;
  recipient_cedula: string | null;
  recipient_document_type?: string | null;
  title_reference: string | null;
  description: string | null;
  editorial_type: string | null;
  file_url: string | null;
  generated_data: Record<string, any> | null;
  status: string;
}

interface Props {
  queue: SignableCertificate[];
  initialIndex: number;
  canSign: boolean;
  onClose: () => void;
  onPublished: (certId: string) => Promise<void> | void;
  onObserved: (certId: string, note: string) => Promise<void> | void;
}

interface TableColumnSpec {
  widthsPct: number[];
  aligns: Array<'left' | 'center'>;
  charsPerLine: number[];
  boldFirstCol: boolean;
}

function resolveTableColumnSpec(rows: string[][]): TableColumnSpec {
  const colCount = Math.max(1, ...rows.map((r) => r.length));
  const h0 = String(rows[0]?.[0] || '').trim().toLowerCase();
  const h1 = String(rows[0]?.[1] || '').trim().toLowerCase();

  if (colCount === 2) {
    return {
      widthsPct: [30, 70],
      aligns: ['left', 'left'],
      charsPerLine: [25, 60],
      boldFirstCol: true,
    };
  }
  if (colCount === 3) {
    // Schema 3A: ['No.' / 'Cap.', 'Título del capítulo', 'Autor(es)...']
    if (/^(cap\.?|no\.?|#|n[°ºo]\.?)$/i.test(h0)) {
      return {
        widthsPct: [8, 52, 40],
        aligns: ['center', 'left', 'left'],
        charsPerLine: [5, 44, 33],
        boldFirstCol: true,
      };
    }
    // Schema 3B-1: ['Autor/a...', 'Título del capítulo', 'Páginas']
    if (h0.includes('autor') && (h1.includes('titulo') || h1.includes('título') || h1.includes('cap'))) {
      return {
        widthsPct: [35, 50, 15],
        aligns: ['left', 'left', 'center'],
        charsPerLine: [29, 42, 10],
        boldFirstCol: false,
      };
    }
    // Schema 3B-2: ['Nombre del Capítulo' / 'Título del capítulo', 'Autores', 'Páginas']
    return {
      widthsPct: [50, 35, 15],
      aligns: ['left', 'left', 'center'],
      charsPerLine: [42, 29, 10],
      boldFirstCol: false,
    };
  }
  if (colCount === 4) {
    return {
      widthsPct: [8, 46, 33, 13],
      aligns: ['center', 'left', 'left', 'center'],
      charsPerLine: [5, 38, 27, 9],
      boldFirstCol: true,
    };
  }
  const eq = Number((100 / colCount).toFixed(2));
  return {
    widthsPct: Array(colCount).fill(eq),
    aligns: Array(colCount).fill('left'),
    charsPerLine: Array(colCount).fill(Math.max(12, Math.floor(84 / colCount))),
    boldFirstCol: false,
  };
}

interface PaginatedSheet {
  pageNumber: number;
  showTitle: boolean;
  blocks: Array<RenderedDocBlock & { hasHeaderRow?: boolean; colSpec?: TableColumnSpec }>;
  expeditionLine?: string;
  includeSignatureAndQr: boolean;
}

const SHEET_WIDTH = 790;
const SHEET_HEIGHT = 1022;
// Safe usable vertical content height inside US Letter letterhead (leaves 122px bottom clearance above gray institutional footer!)
const USABLE_PAGE_BUDGET = 698;
const SIGNATURE_QR_HEIGHT = 218;

function estimateParagraphHeight(text = ''): number {
  const lines = Math.max(1, Math.ceil(text.length / 80));
  return lines * 19.5 + 12;
}

function estimateTableRowHeight(row: string[], spec: TableColumnSpec): number {
  const maxLines = Math.max(
    1,
    ...row.map((cell, ci) => {
      const cap = spec.charsPerLine[ci] || 28;
      const explicitLines = String(cell || '').split('\n');
      return explicitLines.reduce(
        (sum, seg) => sum + Math.max(1, Math.ceil(Math.max(1, seg.length) / cap)),
        0
      );
    })
  );
  return maxLines * 16.5 + 13;
}

/**
 * Splits a rendered certificate structure into exact US Letter (790x1022) sheets
 * so multi-page certificates (e.g., compilatory books with many chapters) never
 * stretch or clip, and users can flip cleanly across Page 1, Page 2, Page N.
 */
function paginateCertificateStructure(structure: RenderedCertificateStructure | null): PaginatedSheet[] {
  if (!structure || !structure.success) return [];

  const sheets: PaginatedSheet[] = [];
  let currentBlocks: Array<RenderedDocBlock & { hasHeaderRow?: boolean; colSpec?: TableColumnSpec }> = [];
  let usedY = 0;
  let isFirstPage = true;

  const pushCurrentSheet = (opts?: { expeditionLine?: string; includeSig?: boolean }) => {
    sheets.push({
      pageNumber: sheets.length + 1,
      showTitle: isFirstPage,
      blocks: currentBlocks,
      expeditionLine: opts?.expeditionLine,
      includeSignatureAndQr: Boolean(opts?.includeSig),
    });
    currentBlocks = [];
    usedY = 0;
    isFirstPage = false;
  };

  if (structure.title) {
    const titleLines = Math.max(1, Math.ceil(structure.title.length / 62));
    usedY += titleLines * 22 + 18;
  }

  for (const blk of structure.bodyBlocks) {
    if (blk.type === 'paragraph' && blk.text) {
      const h = estimateParagraphHeight(blk.text);
      if (usedY + h > USABLE_PAGE_BUDGET && currentBlocks.length > 0) {
        pushCurrentSheet();
      }
      currentBlocks.push(blk);
      usedY += h;
    } else if (blk.type === 'table' && blk.rows && blk.rows.length > 0) {
      const colSpec = resolveTableColumnSpec(blk.rows);
      const colCount = Math.max(...blk.rows.map((r) => r.length));
      const hasHeader = blk.rows.length > 1 && colCount >= 3;
      const headerRow = hasHeader ? blk.rows[0] : null;
      const dataRows = hasHeader ? blk.rows.slice(1) : blk.rows;
      const headerH = headerRow ? estimateTableRowHeight(headerRow, colSpec) : 0;

      let chunkRows: string[][] = headerRow ? [headerRow] : [];
      let chunkH = headerH + 10;

      for (const row of dataRows) {
        const rowH = estimateTableRowHeight(row, colSpec);
        if (usedY + chunkH + rowH > USABLE_PAGE_BUDGET && chunkRows.length > (headerRow ? 1 : 0)) {
          currentBlocks.push({
            type: 'table',
            rows: chunkRows,
            hasHeaderRow: Boolean(headerRow),
            colSpec,
          });
          pushCurrentSheet();
          chunkRows = headerRow ? [headerRow] : [];
          chunkH = headerH + 10;
        } else if (usedY + chunkH + rowH > USABLE_PAGE_BUDGET && currentBlocks.length > 0) {
          pushCurrentSheet();
        }
        chunkRows.push(row);
        chunkH += rowH;
      }

      if (chunkRows.length > (headerRow ? 1 : 0)) {
        currentBlocks.push({
          type: 'table',
          rows: chunkRows,
          hasHeaderRow: Boolean(headerRow),
          colSpec,
        });
        usedY += chunkH;
      }
    }
  }

  const expH = structure.expeditionLine ? estimateParagraphHeight(structure.expeditionLine) + 8 : 0;

  if (usedY + expH + SIGNATURE_QR_HEIGHT <= USABLE_PAGE_BUDGET) {
    pushCurrentSheet({
      expeditionLine: structure.expeditionLine || undefined,
      includeSig: true,
    });
  } else if (structure.expeditionLine && usedY + expH <= USABLE_PAGE_BUDGET) {
    // Keep expedition line on current page if signature needs next page, or move both together if tight
    pushCurrentSheet();
    currentBlocks = [];
    pushCurrentSheet({
      expeditionLine: structure.expeditionLine,
      includeSig: true,
    });
  } else {
    if (currentBlocks.length > 0 || isFirstPage) {
      pushCurrentSheet();
    }
    pushCurrentSheet({
      expeditionLine: structure.expeditionLine || undefined,
      includeSig: true,
    });
  }

  return sheets;
}

export default function CertificateSignatureModal({
  queue,
  initialIndex,
  canSign,
  onClose,
  onPublished,
  onObserved,
}: Props) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const currentCert = queue[currentIndex] || null;

  const [structure, setStructure] = useState<RenderedCertificateStructure | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(true);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string>('');

  // Viewer controls: Auto-fit scale, manual zoom, active page, single vs continuous mode
  const viewportRef = useRef<HTMLDivElement>(null);
  const [fitMode, setFitMode] = useState<'fit' | 'manual'>('fit');
  const [autoScale, setAutoScale] = useState<number>(0.78);
  const [manualScale, setManualScale] = useState<number>(0.9);
  const [viewLayout, setViewLayout] = useState<'single' | 'continuous'>('single');
  const [activeSheetIdx, setActiveSheetIdx] = useState<number>(0);
  const [generatingPdfPreview, setGeneratingPdfPreview] = useState(false);

  // Two-step confirmation & digital signature checkboxes
  const [dataValidated, setDataValidated] = useState(false);
  const [applyDigitalSignature, setApplyDigitalSignature] = useState(false);

  // Publishing & Observation states
  const [publishing, setPublishing] = useState(false);
  const [showObserveBox, setShowObserveBox] = useState(false);
  const [observeText, setObserveText] = useState('');
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const sheets = useMemo(() => paginateCertificateStructure(structure), [structure]);
  const totalSheets = Math.max(1, sheets.length);
  const effectiveScale = fitMode === 'fit' ? autoScale : manualScale;

  // Measure available right-pane viewport so "Ajustar hoja completa" always shows 100% of the US Letter sheet!
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const computeScale = () => {
      const availW = Math.max(300, el.clientWidth - 48);
      const availH = Math.max(300, el.clientHeight - 44);
      const scaleW = availW / SHEET_WIDTH;
      const scaleH = availH / SHEET_HEIGHT;
      const best = Math.min(scaleW, scaleH, 1.12);
      setAutoScale(Math.max(0.42, Number(best.toFixed(3))));
    };

    computeScale();
    const ro = new ResizeObserver(computeScale);
    ro.observe(el);
    window.addEventListener('resize', computeScale);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', computeScale);
    };
  }, [loadingDoc]);

  // Fetch protected Vicerrector signature once on mount
  useEffect(() => {
    if (!canSign) return;
    fetch('/api/certificates/sign')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.ok && j.signatureDataUrl) {
          setSignatureDataUrl(j.signatureDataUrl);
        }
      })
      .catch(() => {});
  }, [canSign]);

  // Render exact .docx template in memory whenever currentCert changes
  const loadPreview = useCallback(async (cert: SignableCertificate) => {
    setLoadingDoc(true);
    setStatusFeedback(null);
    setShowObserveBox(false);
    setObserveText('');
    setActiveSheetIdx(0);

    const alreadySigned =
      ['expedido', 'atendido', 'firmado', 'entregado'].includes(cert.status) ||
      Boolean(cert.generated_data?.digital_signature_applied);

    setDataValidated(alreadySigned);
    setApplyDigitalSignature(alreadySigned);

    const res = await extractRenderedCertificateStructure(
      cert.certificate_type,
      cert.generated_data || {},
      cert.consecutive_number
    );
    setStructure(res);
    setLoadingDoc(false);
  }, []);

  useEffect(() => {
    if (currentCert) {
      loadPreview(currentCert);
    }
  }, [currentCert, loadPreview]);

  // Keyboard navigation across pages (ArrowLeft / ArrowRight / Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' && viewLayout === 'single' && activeSheetIdx < totalSheets - 1) {
        setActiveSheetIdx((p) => Math.min(totalSheets - 1, p + 1));
        viewportRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (e.key === 'ArrowLeft' && viewLayout === 'single' && activeSheetIdx > 0) {
        setActiveSheetIdx((p) => Math.max(0, p - 1));
        viewportRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, viewLayout, activeSheetIdx, totalSheets]);

  if (!currentCert) return null;

  const gd = currentCert.generated_data || {};
  const supports: { label: string; url: string }[] = Array.isArray(gd.support_files) ? gd.support_files : [];
  const isAlreadySigned = ['expedido', 'atendido', 'firmado', 'entregado'].includes(currentCert.status);
  const hasNextInQueue = currentIndex < queue.length - 1;

  const adjustZoom = (delta: number) => {
    const base = fitMode === 'fit' ? autoScale : manualScale;
    const next = Math.min(1.6, Math.max(0.45, Number((base + delta).toFixed(2))));
    setManualScale(next);
    setFitMode('manual');
  };

  const handleOpenRealPdfPreview = async () => {
    if (currentCert.file_url && isAlreadySigned && !applyDigitalSignature) {
      window.open(currentCert.file_url, '_blank', 'noopener,noreferrer');
      return;
    }
    setGeneratingPdfPreview(true);
    try {
      const built = await buildSignedCertificatePdfAndDocx({
        templateId: currentCert.certificate_type,
        rawData: gd,
        consecutiveNumber: currentCert.consecutive_number,
        signatureDataUrl: applyDigitalSignature && signatureDataUrl ? signatureDataUrl : undefined,
      });
      if (built.success && built.pdfBlob) {
        const url = URL.createObjectURL(built.pdfBlob);
        window.open(url, '_blank', 'noopener,noreferrer');
      } else if (currentCert.file_url) {
        window.open(currentCert.file_url, '_blank', 'noopener,noreferrer');
      } else {
        alert(built.error || 'No se pudo generar la vista PDF.');
      }
    } finally {
      setGeneratingPdfPreview(false);
    }
  };

  const handlePublish = async (advanceToNext: boolean) => {
    if (!dataValidated || !applyDigitalSignature) return;
    if (!signatureDataUrl) {
      alert('No se pudo cargar la imagen protegida de la firma del Vicerrector. Recargue la página.');
      return;
    }

    setPublishing(true);
    try {
      const built = await buildSignedCertificatePdfAndDocx({
        templateId: currentCert.certificate_type,
        rawData: gd,
        consecutiveNumber: currentCert.consecutive_number,
        signatureDataUrl,
      });

      if (!built.success || !built.pdfBlob) {
        alert(built.error || 'Error construyendo el PDF firmado.');
        return;
      }

      const code = built.verificationCode || gd.verification_code || `CERT-${currentCert.consecutive_number}`;
      const fd = new FormData();
      fd.append('kind', 'publish_signed');
      fd.append('certificate_id', currentCert.id);
      fd.append('verification_code', code);
      fd.append('verification_url', built.verificationUrl || '');
      fd.append('pdf_file', new File([built.pdfBlob], `${code}_Firmado.pdf`, { type: 'application/pdf' }));
      if (built.docxBlob) {
        fd.append(
          'docx_file',
          new File([built.docxBlob], `${code}_Firmado.docx`, {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          })
        );
      }

      const res = await fetch('/api/certificates/sign', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        alert(json.error || 'Error al publicar el certificado firmado.');
        return;
      }

      await onPublished(currentCert.id);

      if (advanceToNext && hasNextInQueue) {
        setStatusFeedback(`✓ Certificado #${currentCert.consecutive_number} firmado y publicado.`);
        setCurrentIndex((i) => i + 1);
      } else {
        onClose();
      }
    } finally {
      setPublishing(false);
    }
  };

  const handleSendObservation = async () => {
    if (!observeText.trim()) return;
    setPublishing(true);
    try {
      await onObserved(currentCert.id, observeText.trim());
      if (hasNextInQueue) {
        setCurrentIndex((i) => i + 1);
      } else {
        onClose();
      }
    } finally {
      setPublishing(false);
    }
  };

  const visibleSheets =
    viewLayout === 'single'
      ? sheets.slice(activeSheetIdx, activeSheetIdx + 1)
      : sheets;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        height: '100vh',
        width: '100vw',
        background: 'rgba(15, 23, 42, 0.82)',
        zIndex: 1200,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* Top Header Bar */}
      <div
        style={{
          background: '#0F172A',
          color: 'white',
          padding: '10px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '14px',
          flexWrap: 'wrap',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span
            style={{
              padding: '4px 10px',
              borderRadius: '8px',
              background: '#AD1457',
              fontSize: '12px',
              fontWeight: 800,
            }}
          >
            ✍️ Visor de Certificados y Firma Digital
          </span>
          <span style={{ fontSize: '13.5px', fontWeight: 800 }}>
            Consecutivo #{currentCert.consecutive_number} · {currentCert.recipient_name}
          </span>
          {queue.length > 1 && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginLeft: '6px' }}>
              <button
                type="button"
                disabled={currentIndex === 0 || publishing}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                title="Expediente anterior en la cola"
                style={{
                  padding: '4px 8px',
                  borderRadius: '6px',
                  border: '1px solid rgba(255,255,255,0.25)',
                  background: 'transparent',
                  color: 'white',
                  cursor: currentIndex === 0 ? 'not-allowed' : 'pointer',
                  opacity: currentIndex === 0 ? 0.4 : 1,
                }}
              >
                <ChevronLeft size={15} />
              </button>
              <span style={{ fontSize: '12px', color: '#CBD5E1', fontWeight: 700 }}>
                Certificado {currentIndex + 1} de {queue.length}
              </span>
              <button
                type="button"
                disabled={!hasNextInQueue || publishing}
                onClick={() => setCurrentIndex((i) => Math.min(queue.length - 1, i + 1))}
                title="Siguiente expediente en la cola"
                style={{
                  padding: '4px 8px',
                  borderRadius: '6px',
                  border: '1px solid rgba(255,255,255,0.25)',
                  background: 'transparent',
                  color: 'white',
                  cursor: !hasNextInQueue ? 'not-allowed' : 'pointer',
                  opacity: !hasNextInQueue ? 0.4 : 1,
                }}
              >
                <ChevronRight size={15} />
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 12px',
            borderRadius: '8px',
            border: '1px solid rgba(255,255,255,0.2)',
            background: 'rgba(255,255,255,0.08)',
            color: 'white',
            fontSize: '12.5px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <X size={16} /> Cerrar Visor
        </button>
      </div>

      {/* Main Split Workspace — minHeight: 0 guarantees independent scrolling on both columns! */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          overflow: 'hidden',
        }}
      >
        {/* Left Control Column: Datos, Soportes y Casilla de Firma Digital */}
        <div
          style={{
            width: '375px',
            flexShrink: 0,
            height: '100%',
            minHeight: 0,
            background: 'white',
            borderRight: '1px solid #E2E8F0',
            padding: '18px 20px 28px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          {statusFeedback && (
            <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#DCFCE7', color: '#166534', fontSize: '12.5px', fontWeight: 800 }}>
              {statusFeedback}
            </div>
          )}

          {/* Resumen de Datos a Validar */}
          <div style={{ padding: '14px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
            <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#880E4F', textTransform: 'uppercase', marginBottom: '8px' }}>
              1. Datos del Certificado Proyectado
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12.5px', color: '#334155' }}>
              <div>
                <strong>Investigador(a):</strong> {currentCert.recipient_name}
                {currentCert.recipient_cedula ? ` (${currentCert.recipient_document_type || 'C.C.'} ${currentCert.recipient_cedula})` : ''}
              </div>
              <div>
                <strong>Obra / Referencia:</strong> {currentCert.title_reference || gd.libro_titulo || '—'}
              </div>
              {gd.isbn_completo || gd.isbn_digital || gd.codigo_issn_isbn ? (
                <div>
                  <strong>ISBN / ISSN:</strong> {gd.isbn_completo || gd.isbn_digital || gd.codigo_issn_isbn}
                </div>
              ) : null}
              {gd.editorial && (
                <div>
                  <strong>Editorial:</strong> {gd.editorial}
                </div>
              )}
              {(gd.url_bonga || gd.enlace_repositorio) && (
                <div>
                  <strong>Repositorio Bonga:</strong>{' '}
                  <a
                    href={gd.url_bonga || gd.enlace_repositorio}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: '#09843B', fontWeight: 800, textDecoration: 'underline', wordBreak: 'break-all' }}
                  >
                    Ver libro en Bonga ↗
                  </a>
                </div>
              )}
              <div>
                <strong>Plantilla:</strong> {structure?.templateLabel || currentCert.certificate_type}
              </div>
              <div>
                <strong>Extensión del certificado:</strong>{' '}
                <span style={{ fontWeight: 800, color: '#0F172A' }}>
                  {totalSheets} {totalSheets === 1 ? 'página tamaño Carta' : 'páginas tamaño Carta'}
                </span>
              </div>
              <div>
                <strong>Código QR:</strong>{' '}
                <span style={{ fontFamily: 'monospace', color: '#09843B', fontWeight: 800 }}>
                  {structure?.verificationCode || gd.verification_code || '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Soportes Documentales Adjuntos */}
          <div style={{ padding: '14px', borderRadius: '12px', background: '#EFF6FF', border: '1px solid #BFDBFE' }}>
            <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#1E40AF', textTransform: 'uppercase', marginBottom: '8px' }}>
              2. Soportes Adjuntos para Verificación
            </div>
            {supports.length === 0 ? (
              <div style={{ fontSize: '12px', color: '#475569' }}>
                Expediente interno proyectado directamente por el Departamento de Publicaciones (sin adjuntos externos adicionales).
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {supports.map((sf, i) => (
                  <a
                    key={i}
                    href={sf.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 11px',
                      borderRadius: '8px',
                      background: 'white',
                      border: '1px solid #93C5FD',
                      color: '#1D4ED8',
                      fontSize: '12px',
                      fontWeight: 700,
                      textDecoration: 'none',
                    }}
                  >
                    <span>📎 {sf.label}</span>
                    <ExternalLink size={13} />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Casillas de Validación + Firma Digital del Vicerrector */}
          {canSign && (
            <div
              style={{
                padding: '16px',
                borderRadius: '14px',
                background: applyDigitalSignature ? '#F0FDF4' : '#FFFDFD',
                border: applyDigitalSignature ? '2px solid #16A34A' : '1.5px solid #F48FB1',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#0F172A', textTransform: 'uppercase' }}>
                3. Confirmación y Firma Digital
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  cursor: 'pointer',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  color: '#1E293B',
                  lineHeight: 1.4,
                }}
              >
                <input
                  type="checkbox"
                  checked={dataValidated}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setDataValidated(checked);
                    if (!checked) setApplyDigitalSignature(false);
                  }}
                  style={{ width: '18px', height: '18px', marginTop: '2px', accentColor: '#09843B', flexShrink: 0 }}
                />
                <span>Confirmo que revisé los soportes y valido todos los datos consignados en el certificado.</span>
              </label>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  cursor: dataValidated ? 'pointer' : 'not-allowed',
                  opacity: dataValidated ? 1 : 0.5,
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: applyDigitalSignature ? '#DCFCE7' : '#FCE4EC',
                  color: applyDigitalSignature ? '#14532D' : '#880E4F',
                  fontSize: '13px',
                  fontWeight: 800,
                  lineHeight: 1.4,
                }}
              >
                <input
                  type="checkbox"
                  disabled={!dataValidated}
                  checked={applyDigitalSignature}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setApplyDigitalSignature(next);
                    if (next && viewLayout === 'single' && totalSheets > 1) {
                      setActiveSheetIdx(totalSheets - 1);
                    }
                  }}
                  style={{ width: '18px', height: '18px', marginTop: '2px', accentColor: '#09843B', flexShrink: 0 }}
                />
                <span>
                  ✍️ Activar Firma Digital del Vicerrector (Dr. Luis Eduardo Ortiz Ospino) en el documento
                </span>
              </label>

              {/* Botones Publicar / Siguiente */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
                {hasNextInQueue ? (
                  <>
                    <button
                      type="button"
                      disabled={!dataValidated || !applyDigitalSignature || publishing}
                      onClick={() => handlePublish(true)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        padding: '12px 16px',
                        borderRadius: '11px',
                        border: 'none',
                        background: !dataValidated || !applyDigitalSignature ? '#94A3B8' : '#09843B',
                        color: 'white',
                        fontSize: '13.5px',
                        fontWeight: 800,
                        cursor: !dataValidated || !applyDigitalSignature ? 'not-allowed' : 'pointer',
                        boxShadow: dataValidated && applyDigitalSignature ? '0 6px 16px rgba(9,132,59,0.28)' : 'none',
                      }}
                    >
                      {publishing ? <Loader2 size={16} /> : <CheckCircle2 size={17} />}
                      {publishing ? 'Firmando y publicando...' : 'Publicar y Siguiente →'}
                    </button>
                    <button
                      type="button"
                      disabled={!dataValidated || !applyDigitalSignature || publishing}
                      onClick={() => handlePublish(false)}
                      style={{
                        padding: '9px 14px',
                        borderRadius: '10px',
                        border: '1.5px solid #09843B',
                        background: 'white',
                        color: '#064E24',
                        fontSize: '12.5px',
                        fontWeight: 800,
                        cursor: !dataValidated || !applyDigitalSignature ? 'not-allowed' : 'pointer',
                        opacity: !dataValidated || !applyDigitalSignature ? 0.5 : 1,
                      }}
                    >
                      Publicar y Cerrar
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={!dataValidated || !applyDigitalSignature || publishing}
                    onClick={() => handlePublish(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      padding: '12px 16px',
                      borderRadius: '11px',
                      border: 'none',
                      background: !dataValidated || !applyDigitalSignature ? '#94A3B8' : '#09843B',
                      color: 'white',
                      fontSize: '13.5px',
                      fontWeight: 800,
                      cursor: !dataValidated || !applyDigitalSignature ? 'not-allowed' : 'pointer',
                      boxShadow: dataValidated && applyDigitalSignature ? '0 6px 16px rgba(9,132,59,0.28)' : 'none',
                    }}
                  >
                    {publishing ? <Loader2 size={16} /> : <ShieldCheck size={17} />}
                    {publishing
                      ? 'Generando PDF Oficial Firmado...'
                      : isAlreadySigned
                        ? 'Actualizar Firma y Republicar'
                        : 'Firmar y Publicar Certificado'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Devolver con Observación */}
          {canSign && !isAlreadySigned && (
            <div>
              {!showObserveBox ? (
                <button
                  type="button"
                  onClick={() => setShowObserveBox(true)}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '10px',
                    border: '1px solid #FECACA',
                    background: '#FEF2F2',
                    color: '#B91C1C',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  ⚠️ ¿Hay un dato por corregir? Devolver con observación
                </button>
              ) : (
                <div style={{ padding: '12px', borderRadius: '12px', background: '#FEF2F2', border: '1px solid #FECACA' }}>
                  <textarea
                    rows={3}
                    value={observeText}
                    onChange={(e) => setObserveText(e.target.value)}
                    placeholder="Indique el dato o soporte que Publicaciones debe corregir..."
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #FCA5A5', fontSize: '12px', marginBottom: '8px' }}
                  />
                  <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      onClick={() => setShowObserveBox(false)}
                      style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid #CBD5E1', background: 'white', fontSize: '11.5px', cursor: 'pointer' }}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={!observeText.trim() || publishing}
                      onClick={handleSendObservation}
                      style={{ padding: '6px 12px', borderRadius: '7px', border: 'none', background: '#DC2626', color: 'white', fontSize: '11.5px', fontWeight: 800, cursor: 'pointer' }}
                    >
                      Devolver a Publicaciones
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {currentCert.file_url && (
            <a
              href={currentCert.file_url}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                padding: '10px',
                borderRadius: '10px',
                background: '#DCFCE7',
                color: '#15803D',
                fontSize: '12.5px',
                fontWeight: 800,
                textDecoration: 'none',
              }}
            >
              <FileCheck2 size={15} /> Abrir PDF Oficial Ya Publicado <ExternalLink size={13} />
            </a>
          )}
        </div>

        {/* Right Document Viewer Column: Toolbar + Smooth Scrollable Multi-Page Canvas */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            height: '100%',
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            background: '#1E293B',
          }}
        >
          {/* Interactive Viewer Control Bar (Pagination + Layout + Zoom + PDF Preview) */}
          <div
            style={{
              background: '#0F172A',
              borderBottom: '1px solid rgba(255,255,255,0.10)',
              padding: '8px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap',
              flexShrink: 0,
            }}
          >
            {/* Page Switcher (Hoja 1 de N) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                disabled={viewLayout !== 'single' || activeSheetIdx <= 0}
                onClick={() => {
                  setActiveSheetIdx((p) => Math.max(0, p - 1));
                  viewportRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '5px 10px',
                  borderRadius: '7px',
                  border: '1px solid rgba(255,255,255,0.2)',
                  background: 'rgba(255,255,255,0.06)',
                  color: 'white',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: viewLayout === 'single' && activeSheetIdx > 0 ? 'pointer' : 'not-allowed',
                  opacity: viewLayout === 'single' && activeSheetIdx > 0 ? 1 : 0.4,
                }}
              >
                <ChevronLeft size={14} /> Anterior
              </button>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '0 4px' }}>
                {sheets.map((s, idx) => {
                  const isCurrent = viewLayout === 'single' && idx === activeSheetIdx;
                  return (
                    <button
                      key={s.pageNumber}
                      type="button"
                      onClick={() => {
                        setViewLayout('single');
                        setActiveSheetIdx(idx);
                        viewportRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      style={{
                        minWidth: '28px',
                        height: '28px',
                        padding: '0 7px',
                        borderRadius: '7px',
                        border: isCurrent ? '1px solid #22C55E' : '1px solid rgba(255,255,255,0.18)',
                        background: isCurrent ? '#09843B' : 'rgba(255,255,255,0.06)',
                        color: 'white',
                        fontSize: '12px',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                      title={`Ir a la hoja ${s.pageNumber} de ${totalSheets}`}
                    >
                      {s.pageNumber}
                    </button>
                  );
                })}
                <span style={{ fontSize: '12px', color: '#CBD5E1', fontWeight: 700, marginLeft: '4px' }}>
                  {viewLayout === 'single'
                    ? `Hoja ${Math.min(activeSheetIdx + 1, totalSheets)} de ${totalSheets}`
                    : `${totalSheets} ${totalSheets === 1 ? 'hoja' : 'hojas'}`}
                </span>
              </div>

              <button
                type="button"
                disabled={viewLayout !== 'single' || activeSheetIdx >= totalSheets - 1}
                onClick={() => {
                  setActiveSheetIdx((p) => Math.min(totalSheets - 1, p + 1));
                  viewportRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '5px 10px',
                  borderRadius: '7px',
                  border: '1px solid rgba(255,255,255,0.2)',
                  background: 'rgba(255,255,255,0.06)',
                  color: 'white',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: viewLayout === 'single' && activeSheetIdx < totalSheets - 1 ? 'pointer' : 'not-allowed',
                  opacity: viewLayout === 'single' && activeSheetIdx < totalSheets - 1 ? 1 : 0.4,
                }}
              >
                Siguiente <ChevronRight size={14} />
              </button>
            </div>

            {/* Center: Single Page vs All Pages + Zoom Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {totalSheets > 1 && (
                <div
                  style={{
                    display: 'inline-flex',
                    background: 'rgba(255,255,255,0.08)',
                    padding: '2px',
                    borderRadius: '8px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setViewLayout('single')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      border: 'none',
                      background: viewLayout === 'single' ? '#09843B' : 'transparent',
                      color: 'white',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <BookOpen size={13} /> Hoja por hoja
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewLayout('continuous')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      border: 'none',
                      background: viewLayout === 'continuous' ? '#09843B' : 'transparent',
                      color: 'white',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Layers size={13} /> Todas ({totalSheets})
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setFitMode('fit')}
                title="Ajustar automáticamente toda la hoja a la altura de tu pantalla"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '5px 10px',
                  borderRadius: '7px',
                  border: fitMode === 'fit' ? '1px solid #22C55E' : '1px solid rgba(255,255,255,0.2)',
                  background: fitMode === 'fit' ? 'rgba(9, 132, 59, 0.35)' : 'rgba(255,255,255,0.06)',
                  color: 'white',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Maximize2 size={13} /> Hoja completa
              </button>

              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: 'rgba(255,255,255,0.08)',
                  padding: '2px 6px',
                  borderRadius: '8px',
                }}
              >
                <button
                  type="button"
                  onClick={() => adjustZoom(-0.12)}
                  title="Alejar"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'white',
                    padding: '4px',
                    cursor: 'pointer',
                    display: 'flex',
                  }}
                >
                  <ZoomOut size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setManualScale(1);
                    setFitMode('manual');
                  }}
                  title="Clic para tamaño real 100%"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#E2E8F0',
                    fontSize: '11.5px',
                    fontWeight: 800,
                    minWidth: '46px',
                    cursor: 'pointer',
                  }}
                >
                  {Math.round(effectiveScale * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => adjustZoom(0.12)}
                  title="Acercar"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'white',
                    padding: '4px',
                    cursor: 'pointer',
                    display: 'flex',
                  }}
                >
                  <ZoomIn size={15} />
                </button>
              </div>
            </div>

            {/* Right: Open Real Multi-Page Vector PDF in New Tab */}
            <button
              type="button"
              disabled={generatingPdfPreview || loadingDoc}
              onClick={handleOpenRealPdfPreview}
              title="Generar y abrir el PDF multipágina oficial en una pestaña nueva"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 12px',
                borderRadius: '7px',
                border: '1px solid rgba(255,255,255,0.22)',
                background: 'rgba(255,255,255,0.10)',
                color: 'white',
                fontSize: '12px',
                fontWeight: 700,
                cursor: generatingPdfPreview ? 'wait' : 'pointer',
              }}
            >
              <FileText size={14} />
              {generatingPdfPreview ? 'Abriendo PDF...' : 'Abrir PDF en pestaña ↗'}
            </button>
          </div>

          {/* Scrollable Document Viewport */}
          <div
            ref={viewportRef}
            style={{
              flex: 1,
              minHeight: 0,
              overflow: 'auto',
              padding: '20px 24px 36px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '24px',
            }}
          >
            {loadingDoc ? (
              <div style={{ margin: 'auto', color: 'white', display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px', fontWeight: 700 }}>
                <Loader2 size={22} /> Renderizando documento oficial en pantalla...
              </div>
            ) : !structure?.success ? (
              <div style={{ margin: 'auto', background: 'white', padding: '32px', borderRadius: '14px', maxWidth: '520px', textAlign: 'center' }}>
                <AlertTriangle size={34} color="#DC2626" style={{ margin: '0 auto 10px' }} />
                <div style={{ fontWeight: 800, color: '#991B1B', marginBottom: '12px' }}>
                  {structure?.error || 'No se pudo previsualizar esta plantilla.'}
                </div>
                {currentCert.file_url && (
                  <a
                    href={currentCert.file_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary btn-sm"
                  >
                    Abrir archivo PDF adjunto <ExternalLink size={14} />
                  </a>
                )}
              </div>
            ) : (
              visibleSheets.map((sheet) => {
                const scaledW = Math.round(SHEET_WIDTH * effectiveScale);
                const scaledH = Math.round(SHEET_HEIGHT * effectiveScale);

                return (
                  <div key={sheet.pageNumber} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                    {totalSheets > 1 && viewLayout === 'continuous' && (
                      <div
                        style={{
                          fontSize: '11px',
                          fontWeight: 800,
                          color: '#CBD5E1',
                          background: 'rgba(15, 23, 42, 0.65)',
                          padding: '3px 12px',
                          borderRadius: '999px',
                        }}
                      >
                        Hoja {sheet.pageNumber} de {totalSheets}
                      </div>
                    )}

                    {/* Exact scaled bounding box so browser scrollbars match visual size 1:1 */}
                    <div
                      style={{
                        width: `${scaledW}px`,
                        height: `${scaledH}px`,
                        position: 'relative',
                        flexShrink: 0,
                        boxShadow: '0 20px 48px rgba(0, 0, 0, 0.48)',
                        borderRadius: '4px',
                        overflow: 'hidden',
                      }}
                    >
                      {/* Fixed-geometry US Letter Sheet (790px x 1022px) */}
                      <div
                        style={{
                          width: `${SHEET_WIDTH}px`,
                          height: `${SHEET_HEIGHT}px`,
                          transform: `scale(${effectiveScale})`,
                          transformOrigin: 'top left',
                          backgroundColor: 'white',
                          backgroundImage: 'url(/downloads/header_image1.jpeg)',
                          backgroundSize: '100% 100%',
                          backgroundPosition: 'top center',
                          backgroundRepeat: 'no-repeat',
                          padding: '138px 62px 120px',
                          boxSizing: 'border-box',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          fontFamily: 'Arial, Helvetica, sans-serif',
                          color: '#111827',
                          overflow: 'hidden',
                        }}
                      >
                        {/* Top & Middle Body Zone */}
                        <div>
                          {sheet.showTitle && structure.title && (
                            <h2
                              style={{
                                textAlign: 'center',
                                fontSize: '14.5px',
                                fontWeight: 800,
                                lineHeight: 1.4,
                                margin: '0 0 16px',
                                color: '#0F172A',
                                textTransform: 'uppercase',
                              }}
                            >
                              {structure.title}
                            </h2>
                          )}

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '11px' }}>
                            {sheet.blocks.map((blk, idx) => {
                              if (blk.type === 'paragraph') {
                                const urlParts = (blk.text || '').split(/(https?:\/\/[^\s)]+)/gi);
                                const hasUrl = /https?:\/\//i.test(blk.text || '');
                                return (
                                  <p
                                    key={idx}
                                    style={{
                                      margin: 0,
                                      fontSize: '12.6px',
                                      lineHeight: 1.52,
                                      textAlign: blk.align === 'center' ? 'center' : hasUrl ? 'left' : 'justify',
                                      fontWeight: blk.bold ? 700 : 400,
                                      color: '#1F2937',
                                      wordBreak: hasUrl ? 'break-word' : undefined,
                                    }}
                                  >
                                    {urlParts.map((part, pi) =>
                                      /^https?:\/\//i.test(part) ? (
                                        <a
                                          key={pi}
                                          href={part}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          style={{ color: '#09843B', fontWeight: 700, textDecoration: 'underline' }}
                                        >
                                          {part}
                                        </a>
                                      ) : (
                                        <span key={pi}>{part}</span>
                                      )
                                    )}
                                  </p>
                                );
                              }

                              if (blk.type === 'table' && blk.rows) {
                                const spec = blk.colSpec || resolveTableColumnSpec(blk.rows);
                                const maxCols = spec.widthsPct.length;
                                return (
                                  <table
                                    key={idx}
                                    style={{
                                      width: '100%',
                                      maxWidth: '100%',
                                      tableLayout: 'fixed',
                                      borderCollapse: 'collapse',
                                      margin: '4px 0',
                                      fontSize: '11.2px',
                                      background: 'transparent',
                                    }}
                                  >
                                    <colgroup>
                                      {spec.widthsPct.map((wPct, ci) => (
                                        <col key={ci} style={{ width: `${wPct}%` }} />
                                      ))}
                                    </colgroup>
                                    <tbody>
                                      {blk.rows.map((row, ri) => {
                                        const isHeader = Boolean(blk.hasHeaderRow && ri === 0);
                                        const isSingleBannerRow = row.length === 1 && maxCols > 1;
                                        return (
                                          <tr
                                            key={ri}
                                            style={{
                                              background:
                                                isHeader || isSingleBannerRow
                                                  ? '#064E27'
                                                  : ri % 2 === 1 && blk.hasHeaderRow
                                                    ? 'rgba(248, 250, 252, 0.88)'
                                                    : 'transparent',
                                              color: isHeader || isSingleBannerRow ? 'white' : '#1E2937',
                                            }}
                                          >
                                            {row.map((cell, ci) => (
                                              <td
                                                key={ci}
                                                colSpan={isSingleBannerRow ? maxCols : undefined}
                                                style={{
                                                  border: '1px solid #94A3B8',
                                                  padding: '5px 8px',
                                                  fontWeight:
                                                    isHeader ||
                                                    isSingleBannerRow ||
                                                    (ci === 0 && spec.boldFirstCol)
                                                      ? 700
                                                      : 400,
                                                  textAlign:
                                                    isHeader || isSingleBannerRow
                                                      ? 'center'
                                                      : spec.aligns[ci] || 'left',
                                                  whiteSpace: 'pre-line',
                                                  wordBreak: 'break-word',
                                                  overflowWrap: 'anywhere',
                                                  lineHeight: 1.35,
                                                  verticalAlign: 'middle',
                                                }}
                                              >
                                                {cell}
                                              </td>
                                            ))}
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                );
                              }
                              return null;
                            })}
                          </div>

                          {sheet.expeditionLine && (
                            <p style={{ margin: '16px 0 0', fontSize: '12.4px', color: '#1F2937' }}>
                              {sheet.expeditionLine}
                            </p>
                          )}
                        </div>

                        {/* Bottom Zone: Either Signature + QR Seal (on final sheet) OR Page Continuation Indicator */}
                        {sheet.includeSignatureAndQr ? (
                          <div style={{ marginTop: '14px' }}>
                            <div style={{ textAlign: 'center', marginBottom: '14px' }}>
                              <div
                                style={{
                                  height: '60px',
                                  display: 'flex',
                                  alignItems: 'flex-end',
                                  justifyContent: 'center',
                                  marginBottom: '-6px',
                                }}
                              >
                                {applyDigitalSignature && signatureDataUrl ? (
                                  <img
                                    src={signatureDataUrl}
                                    alt="Firma Digital Vicerrector"
                                    style={{
                                      height: '58px',
                                      width: 'auto',
                                      objectFit: 'contain',
                                      filter: 'contrast(1.08)',
                                    }}
                                  />
                                ) : (
                                  <span
                                    style={{
                                      fontSize: '10.8px',
                                      color: '#94A3B8',
                                      fontStyle: 'italic',
                                      paddingBottom: '10px',
                                    }}
                                  >
                                    {canSign
                                      ? '(Active la casilla de Firma Digital a la izquierda para estampar la firma)'
                                      : '(Espacio reservado para firma institucional)'}
                                  </span>
                                )}
                              </div>
                              <div style={{ width: '250px', borderBottom: '1.5px solid #1E293B', margin: '0 auto 5px' }} />
                              {structure.signerLines.map((line, i) => (
                                <div
                                  key={i}
                                  style={{
                                    fontSize: i === 0 ? '12.2px' : '11.2px',
                                    fontWeight: i === 0 ? 800 : 500,
                                    lineHeight: 1.32,
                                    color: '#0F172A',
                                  }}
                                >
                                  {line}
                                </div>
                              ))}
                            </div>

                            {/* QR Verification Block */}
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '12px',
                                paddingTop: '8px',
                                borderTop: '1px solid #CBD5E1',
                              }}
                            >
                              {structure.qrDataUrl && (
                                <img
                                  src={structure.qrDataUrl}
                                  alt="QR Verificación"
                                  style={{ width: '50px', height: '50px', background: 'white', borderRadius: '4px' }}
                                />
                              )}
                              <div style={{ fontSize: '10px', lineHeight: 1.38, color: '#334155' }}>
                                <div style={{ fontWeight: 800, color: '#09843B' }}>
                                  VERIFICACIÓN DE AUTENTICIDAD DIGITAL — UNIVERSIDAD SIMÓN BOLÍVAR
                                </div>
                                <div style={{ fontWeight: 700, color: '#0F172A' }}>
                                  Consecutivo: {structure.consecutiveLabel} &nbsp;|&nbsp; Código QR: {structure.verificationCode}
                                </div>
                                <div>Valide este documento escaneando el código QR o en: {structure.verificationUrl}</div>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              paddingTop: '8px',
                              borderTop: '1px dashed #CBD5E1',
                              fontSize: '10.5px',
                              color: '#64748B',
                              fontWeight: 700,
                            }}
                          >
                            <span>Consecutivo #{structure.consecutiveLabel} · QR: {structure.verificationCode}</span>
                            <span>Continúa en la página {sheet.pageNumber + 1} de {totalSheets} →</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
