'use client';

import { useState } from 'react';
import { X, Upload, FileSpreadsheet, Check, AlertCircle, Download, Loader2, Inbox } from 'lucide-react';
import { parseMicrosoftFormsExcel, type FormSubmissionRow } from '@/lib/formsImporter';
import { generateCertificate } from '@/lib/certificateGenerator';
import { getMincienciasProduct } from '@/lib/certificateTemplateMap';
import { createClient } from '@/lib/supabase/client';

interface FormsImportModalProps {
  onClose: () => void;
  onImportComplete: () => void;
}

export default function FormsImportModal({ onClose, onImportComplete }: FormsImportModalProps) {
  const [rows, setRows] = useState<FormSubmissionRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [generatingRowIdx, setGeneratingRowIdx] = useState<number | null>(null);
  const [processedIds, setProcessedIds] = useState<Record<number, 'radicado' | 'generado'>>({});
  const [filterMode, setFilterMode] = useState<'con_obra' | 'todas'>('con_obra');
  const [error, setError] = useState('');

  const supabase = createClient();

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setError('');
    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result as ArrayBuffer;
        const parsed = parseMicrosoftFormsExcel(buffer);
        if (parsed.length === 0) {
          setError('El archivo no contiene filas válidas de Microsoft Forms.');
          return;
        }
        setRows(parsed.reverse()); // Most recent requests first
      } catch (err: any) {
        console.error('Error parsing Forms Excel:', err);
        setError('Error al procesar el archivo Excel de Microsoft Forms.');
      }
    };

    reader.readAsArrayBuffer(file);
  };

  const buildRowTitle = (row: FormSubmissionRow) =>
    row.formData.capitulo_titulo ||
    row.formData.libro_titulo ||
    row.formData.titulo_obra ||
    row.formData.titulo_publicacion ||
    row.formData.titulo_boletin ||
    '';

  const handleSaveAsRequest = async (row: FormSubmissionRow) => {
    setGeneratingRowIdx(row.rowNumber);
    setError('');
    try {
      const titleRef = buildRowTitle(row) || `Solicitud Forms #${row.formsId}`;
      const prod = getMincienciasProduct(row.productCode);
      const { error: dbError } = await supabase.from('certificates').insert({
        certificate_type: row.targetTemplateId,
        recipient_name: row.nombreCompleto,
        recipient_cedula: row.numeroDocumento || null,
        recipient_document_type: row.tipoDocumento || 'C.C.',
        title_reference: titleRef,
        description: `${prod?.shortTitle || row.productCode} (${row.originType === 'externo' ? 'Editorial Externa: ' + row.formData.editorial : 'Ediciones Unisimón'}) — Forms ID #${row.formsId}`,
        document_category: row.documentCategory,
        publication_type: row.formData.capitulo_titulo ? 'capitulo' : 'libro',
        editorial_type: row.originType === 'externo' ? 'editorial_extranjera' : 'sello_propio',
        generated_data: row.formData,
        requester_name: row.nombreCompleto || null,
        requester_email: row.correo || null,
        request_channel: 'formulario',
        status: 'solicitado',
      });

      if (dbError) throw dbError;
      setProcessedIds(prev => ({ ...prev, [row.rowNumber]: 'radicado' }));
      onImportComplete();
    } catch (err: any) {
      setError(`Error al radicar solicitud de ${row.nombreCompleto}: ${err.message}`);
    }
    setGeneratingRowIdx(null);
  };

  const handleGenerateBundleDirect = async (row: FormSubmissionRow) => {
    setGeneratingRowIdx(row.rowNumber);
    setError('');

    try {
      const titleRef = buildRowTitle(row) || null;
      const batchGroupId = row.bundleTemplateIds.length > 1 ? `BATCH-${Date.now()}` : undefined;

      for (const item of row.bundleTemplateIds) {
        const payloadData = {
          ...row.formData,
          batch_group_id: batchGroupId,
          bundle_role_label: item.roleLabel,
        };
        const { data: inserted } = await supabase.from('certificates').insert({
          certificate_type: item.templateId,
          recipient_name: row.nombreCompleto,
          recipient_cedula: row.numeroDocumento || null,
          recipient_document_type: row.tipoDocumento || 'C.C.',
          title_reference: titleRef,
          description: `${item.roleLabel} — Importado Forms #${row.formsId}`,
          document_category: item.templateId.startsWith('creditos') ? 'creditos' : row.documentCategory,
          publication_type: row.formData.capitulo_titulo ? 'capitulo' : 'libro',
          editorial_type: row.originType === 'externo' ? 'editorial_extranjera' : 'sello_propio',
          template_file: `${item.templateId}.docx`,
          generated_data: payloadData,
          requester_name: row.nombreCompleto || null,
          requester_email: row.correo || null,
          request_channel: 'formulario',
          status: 'en_firma',
        }).select('id, consecutive_number');

        const assignedConsecutive = inserted?.[0]?.consecutive_number;
        const certId = inserted?.[0]?.id;
        const res = await generateCertificate(item.templateId, payloadData, assignedConsecutive);
        if (!res.success) {
          setError(`Error al generar para ${row.nombreCompleto}: ${res.error}`);
          setGeneratingRowIdx(null);
          return;
        }
        if (certId && res.verificationCode) {
          await supabase.from('certificates').update({
            generated_data: { ...payloadData, verification_code: res.verificationCode, verification_url: res.verificationUrl },
          }).eq('id', certId);
        }
      }

      setProcessedIds(prev => ({ ...prev, [row.rowNumber]: 'generado' }));
      onImportComplete();
    } catch (err: any) {
      setError(`Error al generar paquete: ${err.message}`);
    }

    setGeneratingRowIdx(null);
  };

  const visibleRows = filterMode === 'con_obra'
    ? rows.filter(r => Boolean(buildRowTitle(r)) || r.supportFiles.length > 0)
    : rows;

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 1000, padding: '20px',
    }}>
      <div style={{
        background: 'white', borderRadius: '16px', width: '100%', maxWidth: '980px',
        maxHeight: '90vh', display: 'flex', flexDirection: 'column',
        boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
      }}>
        <div style={{
          padding: '20px 24px', borderBottom: '1px solid #eee',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#1a1a1a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FileSpreadsheet size={20} color="#2E7D32" /> Importar Exportación Excel de Microsoft Forms (79 columnas)
            </h3>
            <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>
              Detecta automáticamente modalidad Interna vs. Externa, los 8 productos Minciencias, soportes SharePoint/Bonga y emisión doble.
            </div>
          </div>
          <button onClick={onClose} style={{ border: 'none', background: '#f5f5f5', borderRadius: '8px', padding: '8px', cursor: 'pointer' }}>
            <X size={18} color="#666" />
          </button>
        </div>

        <div style={{ padding: '24px', overflowY: 'auto', flex: 1 }}>
          {rows.length === 0 ? (
            <div style={{
              border: '2px dashed #ddd', borderRadius: '14px', padding: '40px 20px',
              textAlign: 'center', background: '#fafafa',
            }}>
              <Upload size={36} color="#888" style={{ margin: '0 auto 12px' }} />
              <h4 style={{ margin: '0 0 6px', fontSize: '15px', color: '#333' }}>
                Selecciona el Excel de respuestas (.xlsx)
              </h4>
              <p style={{ margin: '0 0 18px', fontSize: '12px', color: '#777', maxWidth: '520px', marginInline: 'auto' }}>
                Compatible con las 79 columnas de <strong>SOLICITUD DE CERTIFICACIÓN Y/O AVAL DE PUBLICACIONES BIBLIOGRÁFICAS</strong>. Puedes radicar solicitudes en la bandeja para auditoría o proyectar sus certificados directamente.
              </p>

              <label style={{
                display: 'inline-flex', alignItems: 'center', gap: '8px',
                padding: '10px 22px', borderRadius: '10px',
                background: 'var(--primary)', color: 'white',
                fontSize: '13px', fontWeight: 700, cursor: 'pointer',
              }}>
                <FileSpreadsheet size={16} /> Cargar Excel de Respuestas
                <input type="file" accept=".xlsx, .xls, .csv" onChange={handleFileUpload} style={{ display: 'none' }} />
              </label>
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#333' }}>{fileName}</span>
                  <span style={{ fontSize: '12px', color: '#666' }}>({visibleRows.length} mostradas de {rows.length})</span>
                  <div style={{ display: 'inline-flex', background: '#f1f5f9', borderRadius: '8px', padding: '2px' }}>
                    <button
                      onClick={() => setFilterMode('con_obra')}
                      style={{
                        border: 'none', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer',
                        background: filterMode === 'con_obra' ? 'white' : 'transparent', color: filterMode === 'con_obra' ? '#0f172a' : '#64748b',
                      }}
                    >
                      Con título/soportes detallados
                    </button>
                    <button
                      onClick={() => setFilterMode('todas')}
                      style={{
                        border: 'none', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer',
                        background: filterMode === 'todas' ? 'white' : 'transparent', color: filterMode === 'todas' ? '#0f172a' : '#64748b',
                      }}
                    >
                      Todas ({rows.length})
                    </button>
                  </div>
                </div>
                <label style={{ fontSize: '12px', color: '#1565C0', fontWeight: 600, cursor: 'pointer' }}>
                  Cambiar archivo
                  <input type="file" accept=".xlsx, .xls, .csv" onChange={handleFileUpload} style={{ display: 'none' }} />
                </label>
              </div>

              <div style={{ border: '1px solid #eee', borderRadius: '12px', overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ background: '#f8f9fa', borderBottom: '1px solid #eee', textAlign: 'left' }}>
                      <th style={{ padding: '10px 12px', color: '#555' }}>ID</th>
                      <th style={{ padding: '10px 12px', color: '#555' }}>Investigador</th>
                      <th style={{ padding: '10px 12px', color: '#555' }}>Origen / Producto</th>
                      <th style={{ padding: '10px 12px', color: '#555' }}>Obra / Soportes</th>
                      <th style={{ padding: '10px 12px', color: '#555', textAlign: 'right' }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row) => {
                      const state = processedIds[row.rowNumber];
                      const isBusy = generatingRowIdx === row.rowNumber;
                      const prod = getMincienciasProduct(row.productCode);
                      const title = buildRowTitle(row);

                      return (
                        <tr key={row.rowNumber} style={{ borderBottom: '1px solid #f0f0f0' }}>
                          <td style={{ padding: '10px 12px', color: '#888', fontWeight: 600 }}>#{row.formsId}</td>
                          <td style={{ padding: '10px 12px' }}>
                            <div style={{ fontWeight: 600, color: '#222' }}>{row.nombreCompleto}</div>
                            <div style={{ fontSize: '11px', color: '#777' }}>{row.tipoDocumento} {row.numeroDocumento} · {row.sede}</div>
                            {row.grupoInvestigacion && <div style={{ fontSize: '10px', color: '#888' }}>{row.grupoInvestigacion}</div>}
                          </td>
                          <td style={{ padding: '10px 12px' }}>
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '4px' }}>
                              <span style={{
                                padding: '2px 7px', borderRadius: '8px', fontSize: '10px', fontWeight: 700,
                                background: row.originType === 'externo' ? '#FFF3E0' : '#E8F5E9',
                                color: row.originType === 'externo' ? '#E65100' : '#2E7D32',
                              }}>
                                {row.originType === 'externo' ? '🌐 Externa' : '🏛️ Unisimón'}
                              </span>
                              <span style={{
                                padding: '2px 7px', borderRadius: '8px', fontSize: '10px', fontWeight: 700,
                                background: row.bundleTemplateIds.length > 1 ? '#EDE7F6' : '#F1F5F9',
                                color: row.bundleTemplateIds.length > 1 ? '#5E35B1' : '#475569',
                              }}>
                                {row.bundleTemplateIds.length} Cert.
                              </span>
                            </div>
                            <div style={{ fontSize: '11px', fontWeight: 600, color: '#334155' }}>
                              {prod?.shortTitle || row.productCode}
                            </div>
                          </td>
                          <td style={{ padding: '10px 12px', maxWidth: '270px' }}>
                            <div style={{ fontWeight: 500, color: '#333', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {title || <span style={{ color: '#999', fontStyle: 'italic' }}>Registro histórico (completar al proyectar)</span>}
                            </div>
                            {row.supportFiles.length > 0 && (
                              <div style={{ fontSize: '10px', color: '#1565C0', marginTop: '2px' }}>
                                📎 {row.supportFiles.length} soporte(s) adjunto(s)
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                            {state ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#2E7D32', fontWeight: 700, fontSize: '11px' }}>
                                <Check size={14} /> {state === 'radicado' ? 'En Bandeja' : 'Proyectado'}
                              </span>
                            ) : (
                              <div style={{ display: 'inline-flex', gap: '6px' }}>
                                <button
                                  onClick={() => handleSaveAsRequest(row)}
                                  disabled={isBusy}
                                  title="Enviar a la Bandeja como Solicitud para auditar y proyectar"
                                  style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '4px',
                                    padding: '6px 10px', borderRadius: '8px',
                                    background: '#EFF6FF', color: '#1D4ED8',
                                    border: '1px solid #BFDBFE', fontSize: '11px', fontWeight: 700, cursor: 'pointer',
                                  }}
                                >
                                  {isBusy ? <Loader2 size={12} /> : <Inbox size={12} />} Radicar
                                </button>
                                {title && (
                                  <button
                                    onClick={() => handleGenerateBundleDirect(row)}
                                    disabled={isBusy}
                                    style={{
                                      display: 'inline-flex', alignItems: 'center', gap: '4px',
                                      padding: '6px 10px', borderRadius: '8px',
                                      background: 'var(--primary)', color: 'white',
                                      border: 'none', fontSize: '11px', fontWeight: 700, cursor: 'pointer',
                                    }}
                                  >
                                    <Download size={12} /> {row.bundleTemplateIds.length > 1 ? '2 .docx' : '.docx'}
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {error && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: '8px',
              padding: '12px 16px', borderRadius: '10px',
              background: '#FFEBEE', border: '1px solid #FFCDD2',
              fontSize: '13px', color: '#C62828', marginTop: '16px',
            }}>
              <AlertCircle size={16} /> {error}
            </div>
          )}
        </div>

        <div style={{
          padding: '16px 24px', borderTop: '1px solid #eee',
          display: 'flex', justifyContent: 'flex-end',
        }}>
          <button onClick={onClose} style={{
            padding: '10px 18px', borderRadius: '10px',
            border: '1px solid #ddd', background: 'white',
            fontSize: '13px', fontWeight: 600, cursor: 'pointer', color: '#555',
          }}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
