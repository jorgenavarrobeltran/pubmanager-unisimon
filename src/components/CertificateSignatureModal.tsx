'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  X,
  CheckCircle2,
  PenTool,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Loader2,
  ShieldCheck,
  Send,
  FileCheck2,
} from 'lucide-react';
import {
  extractRenderedCertificateStructure,
  buildSignedCertificatePdfAndDocx,
  type RenderedCertificateStructure,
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

  // Two-step confirmation & digital signature checkboxes
  const [dataValidated, setDataValidated] = useState(false);
  const [applyDigitalSignature, setApplyDigitalSignature] = useState(false);

  // Publishing & Observation states
  const [publishing, setPublishing] = useState(false);
  const [showObserveBox, setShowObserveBox] = useState(false);
  const [observeText, setObserveText] = useState('');
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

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

    const alreadySigned =
      cert.status === 'firmado' ||
      cert.status === 'entregado' ||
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

  if (!currentCert) return null;

  const gd = currentCert.generated_data || {};
  const supports: { label: string; url: string }[] = Array.isArray(gd.support_files) ? gd.support_files : [];
  const isAlreadySigned = ['firmado', 'entregado', 'expedido'].includes(currentCert.status);
  const hasNextInQueue = currentIndex < queue.length - 1;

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

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.78)',
        zIndex: 1200,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top Bar */}
      <div
        style={{
          background: '#0F172A',
          color: 'white',
          padding: '12px 22px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '14px',
          flexWrap: 'wrap',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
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
            ✍️ Visor y Firma Digital — Vicerrectoría
          </span>
          <span style={{ fontSize: '13.5px', fontWeight: 800 }}>
            Consecutivo #{currentCert.consecutive_number} · {currentCert.recipient_name}
          </span>
          {queue.length > 1 && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginLeft: '8px' }}>
              <button
                type="button"
                disabled={currentIndex === 0 || publishing}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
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
                {currentIndex + 1} de {queue.length}
              </span>
              <button
                type="button"
                disabled={!hasNextInQueue || publishing}
                onClick={() => setCurrentIndex((i) => Math.min(queue.length - 1, i + 1))}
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

      {/* Main Split Workspace */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', flexWrap: 'wrap' }}>
        {/* Left Control Column: Datos, Soportes y Casilla de Firma Digital */}
        <div
          style={{
            width: '390px',
            maxWidth: '100%',
            background: 'white',
            borderRight: '1px solid #E2E8F0',
            padding: '20px 22px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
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
              <div>
                <strong>Plantilla:</strong> {structure?.templateLabel || currentCert.certificate_type}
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
                  onChange={(e) => setApplyDigitalSignature(e.target.checked)}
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

        {/* Right Preview Area: Hoja Tamaño Carta Oficial Unisimón 1:1 en Vivo */}
        <div
          style={{
            flex: 1,
            minWidth: '320px',
            background: '#334155',
            overflowY: 'auto',
            padding: '28px 20px 48px',
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          {loadingDoc ? (
            <div style={{ color: 'white', display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px', fontWeight: 700 }}>
              <Loader2 size={22} /> Renderizando documento oficial en pantalla...
            </div>
          ) : !structure?.success ? (
            <div style={{ background: 'white', padding: '32px', borderRadius: '14px', maxWidth: '520px', alignSelf: 'center', textAlign: 'center' }}>
              <AlertTriangle size={34} color="#DC2626" style={{ margin: '0 auto 10px' }} />
              <div style={{ fontWeight: 800, color: '#991B1B' }}>{structure?.error || 'No se pudo previsualizar esta plantilla.'}</div>
            </div>
          ) : (
            /* Hoja Tamaño Carta (816px x 1056px @ 96dpi) */
            <div
              style={{
                width: '790px',
                minHeight: '1022px',
                background: 'white',
                borderRadius: '4px',
                boxShadow: '0 22px 50px rgba(0, 0, 0, 0.45)',
                padding: '18px',
                boxSizing: 'border-box',
                alignSelf: 'flex-start',
              }}
            >
              <div
                style={{
                  border: '2px solid #09843B',
                  borderRadius: '8px',
                  minHeight: '986px',
                  padding: '22px 44px 20px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxSizing: 'border-box',
                  fontFamily: 'Arial, Helvetica, sans-serif',
                  color: '#111827',
                }}
              >
                {/* Top + Body */}
                <div>
                  {/* Membrete Superior Oficial */}
                  <div style={{ textAlign: 'center', marginBottom: '18px' }}>
                    <img
                      src="/downloads/header_image1.jpeg"
                      alt="Universidad Simón Bolívar - Alta Calidad"
                      style={{ width: '100%', maxHeight: '95px', objectFit: 'contain' }}
                    />
                  </div>

                  {/* Título Oficial del Certificado */}
                  {structure.title && (
                    <h2
                      style={{
                        textAlign: 'center',
                        fontSize: '14.5px',
                        fontWeight: 800,
                        lineHeight: 1.4,
                        margin: '10px 0 18px',
                        color: '#0F172A',
                        textTransform: 'uppercase',
                      }}
                    >
                      {structure.title}
                    </h2>
                  )}

                  {/* Bloques de Texto y Tabla Institucional */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {structure.bodyBlocks.map((blk, idx) => {
                      if (blk.type === 'paragraph') {
                        return (
                          <p
                            key={idx}
                            style={{
                              margin: 0,
                              fontSize: '12.8px',
                              lineHeight: 1.55,
                              textAlign: blk.align === 'center' ? 'center' : 'justify',
                              fontWeight: blk.bold ? 700 : 400,
                              color: '#1F2937',
                            }}
                          >
                            {blk.text}
                          </p>
                        );
                      }
                      if (blk.type === 'table' && blk.rows) {
                        return (
                          <table
                            key={idx}
                            style={{
                              width: '100%',
                              borderCollapse: 'collapse',
                              margin: '6px 0',
                              fontSize: '11.8px',
                            }}
                          >
                            <tbody>
                              {blk.rows.map((row, ri) => (
                                <tr key={ri}>
                                  {row.map((cell, ci) => (
                                    <td
                                      key={ci}
                                      style={{
                                        border: '1px solid #94A3B8',
                                        padding: '6px 10px',
                                        fontWeight: ci === 0 && row.length === 2 ? 700 : 400,
                                        textAlign: ci === 0 && row.length === 2 ? 'center' : 'left',
                                        width: ci === 0 && row.length === 2 ? '32%' : undefined,
                                        whiteSpace: 'pre-line',
                                        lineHeight: 1.4,
                                      }}
                                    >
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        );
                      }
                      return null;
                    })}
                  </div>

                  {/* Fecha de Expedición */}
                  {structure.expeditionLine && (
                    <p style={{ margin: '18px 0 0', fontSize: '12.5px', color: '#1F2937' }}>
                      {structure.expeditionLine}
                    </p>
                  )}
                </div>

                {/* Zona Inferior: Firma del Vicerrector + QR + Pie de Página */}
                <div style={{ marginTop: '28px' }}>
                  {/* Bloque de Firma */}
                  <div style={{ textAlign: 'center', marginBottom: '22px' }}>
                    <div
                      style={{
                        height: '64px',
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
                            height: '62px',
                            width: 'auto',
                            objectFit: 'contain',
                            filter: 'contrast(1.08)',
                          }}
                        />
                      ) : (
                        <span
                          style={{
                            fontSize: '11px',
                            color: '#94A3B8',
                            fontStyle: 'italic',
                            paddingBottom: '10px',
                          }}
                        >
                          (Active la casilla de Firma Digital a la izquierda para estampar la firma del Vicerrector)
                        </span>
                      )}
                    </div>
                    <div style={{ width: '260px', borderBottom: '1.5px solid #1E293B', margin: '0 auto 6px' }} />
                    {structure.signerLines.map((line, i) => (
                      <div
                        key={i}
                        style={{
                          fontSize: i === 0 ? '12.5px' : '11.5px',
                          fontWeight: i === 0 ? 800 : 500,
                          lineHeight: 1.35,
                          color: '#0F172A',
                        }}
                      >
                        {line}
                      </div>
                    ))}
                  </div>

                  {/* Sello de Verificación QR */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      paddingTop: '10px',
                      borderTop: '1px solid #CBD5E1',
                      marginBottom: '12px',
                    }}
                  >
                    {structure.qrDataUrl && (
                      <img src={structure.qrDataUrl} alt="QR Verificación" style={{ width: '58px', height: '58px' }} />
                    )}
                    <div style={{ fontSize: '10.5px', lineHeight: 1.45, color: '#334155' }}>
                      <div style={{ fontWeight: 800, color: '#09843B' }}>
                        VERIFICACIÓN DE AUTENTICIDAD DIGITAL — UNIVERSIDAD SIMÓN BOLÍVAR
                      </div>
                      <div style={{ fontWeight: 700, color: '#0F172A' }}>
                        Consecutivo: {structure.consecutiveLabel} &nbsp;|&nbsp; Código QR: {structure.verificationCode}
                      </div>
                      <div>Valide este documento escaneando el código QR o en: {structure.verificationUrl}</div>
                    </div>
                  </div>

                  {/* Pie de Página Oficial */}
                  <div>
                    <img
                      src="/downloads/footer_image4.png"
                      alt="Pie de página institucional"
                      style={{ width: '100%', maxHeight: '48px', objectFit: 'contain' }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
