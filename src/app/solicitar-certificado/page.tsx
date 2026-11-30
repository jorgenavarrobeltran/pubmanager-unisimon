'use client';

import { useEffect, useState } from 'react';
import {
  Award, Building2, Globe2, Send, Search, CheckCircle2, AlertTriangle,
  Upload, Copy, Check, Clock, FileCheck2, ExternalLink, ShieldCheck, Loader2, BookOpen,
} from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import {
  OFFICIAL_MINCIENCIAS_PRODUCTS,
  UNISIMON_CAMPUSES,
  UNISIMON_FACULTIES,
  UNISIMON_RESEARCH_GROUPS,
  monthOptions,
  type MincienciasProductCode,
  type OriginType,
} from '@/lib/certificateTemplateMap';

interface CatalogBook {
  id: string;
  title: string;
  isbn_print?: string;
  isbn_digital?: string;
  year_published?: number;
  repository_url?: string;
}

interface CatalogJournal {
  id: string;
  name: string;
  issn_print?: string;
  issn_online?: string;
}

const STATUS_BADGE: Record<string, { label: string; bg: string; color: string }> = {
  solicitado: { label: 'Recibido en Publicaciones', bg: '#EFF6FF', color: '#1D4ED8' },
  en_firma: { label: 'Proyectado — En Firma Vicerrectoría', bg: '#FEF3C7', color: '#B45309' },
  observado: { label: 'Con Observaciones (Revisar nota)', bg: '#FEE2E2', color: '#B91C1C' },
  firmado: { label: 'Firmado — Listo para Descarga', bg: '#DCFCE7', color: '#15803D' },
  entregado: { label: 'Entregado Oficialmente', bg: '#DCFCE7', color: '#15803D' },
  enviado: { label: 'Enviado al Investigador', bg: '#DCFCE7', color: '#15803D' },
  generado: { label: 'Expedido', bg: '#E0F2FE', color: '#0369A1' },
};

export default function SolicitarCertificadoPage() {
  const { profile } = useAuth();
  const [activeTab, setActiveTab] = useState<'solicitar' | 'consultar'>('solicitar');

  // Catalog for Interno autocomplete
  const [catalogBooks, setCatalogBooks] = useState<CatalogBook[]>([]);
  const [catalogJournals, setCatalogJournals] = useState<CatalogJournal[]>([]);
  const [catalogQuery, setCatalogQuery] = useState('');

  // Researcher fields
  const [tipoDocumento, setTipoDocumento] = useState('C.C.');
  const [numeroDocumento, setNumeroDocumento] = useState('');
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [correo, setCorreo] = useState('');
  const [sede, setSede] = useState<string>('Barranquilla');
  const [facultad, setFacultad] = useState<string>(UNISIMON_FACULTIES[0]);
  const [grupoSelect, setGrupoSelect] = useState<string>(UNISIMON_RESEARCH_GROUPS[0]);
  const [grupoOtro, setGrupoOtro] = useState('');

  // Root branch & product
  const [originType, setOriginType] = useState<OriginType>('interno');
  const [productCode, setProductCode] = useState<MincienciasProductCode>('LIB');

  // Dynamic publication fields
  const [fields, setFields] = useState<Record<string, string>>({
    mes_publicacion: 'septiembre',
    anio_publicacion: String(new Date().getFullYear()),
    anio_financiacion: String(new Date().getFullYear()),
    subtipo_divulgacion: 'libro',
    tipo_producto: 'Cartilla divulgativa',
    ruta_circulacion: 'regional',
    periodicidad: 'semestral',
    rol_editorial: 'Editor General',
    tipo_codigo: 'ISSN',
  });

  // File uploads (up to 3 slots)
  const [file0, setFile0] = useState<File | null>(null);
  const [file1, setFile1] = useState<File | null>(null);
  const [file2, setFile2] = useState<File | null>(null);
  const [declaracion, setDeclaracion] = useState(false);

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedResult, setSubmittedResult] = useState<{
    trackingCode: string;
    consecutiveNumber: string;
    productTitle: string;
    certificatesCount: number;
  } | null>(null);
  const [copiedTracking, setCopiedTracking] = useState(false);

  // Tracking tab state
  const [trackingQuery, setTrackingQuery] = useState('');
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingResults, setTrackingResults] = useState<any[] | null>(null);
  const [trackingError, setTrackingError] = useState('');

  useEffect(() => {
    fetch('/api/public/certificate-request?catalog=1')
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (d) {
          setCatalogBooks(d.books || []);
          setCatalogJournals(d.journals || []);
        }
      })
      .catch(() => {});
  }, []);

  // Autocompletar datos del docente desde su sesión autenticada y parámetros de URL
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const qTitle = sp.get('title');
      const qYear = sp.get('year');
      const qIsbn = sp.get('isbn');
      const qOrigin = sp.get('origin') as OriginType | null;
      if (qOrigin === 'interno' || qOrigin === 'externo') setOriginType(qOrigin);
      if (qTitle || qYear || qIsbn) {
        setFields(prev => ({
          ...prev,
          ...(qTitle ? { libro_titulo: qTitle, titulo_obra: qTitle, titulo_publicacion: qTitle } : {}),
          ...(qYear ? { anio_publicacion: qYear, anio_financiacion: qYear } : {}),
          ...(qIsbn ? { isbn_digital: qIsbn, isbn_deposito: qIsbn } : {}),
        }));
      }
    }

    if (!profile) return;
    const docId = profile.doc_id || '';
    const mail = profile.email && !profile.email.endsWith('@docentes.unisimon.edu.co') ? profile.email : '';
    if (docId) {
      setNumeroDocumento(prev => prev || docId);
      setTrackingQuery(prev => prev || docId);
    }
    if (mail) setCorreo(prev => prev || mail);
    if (profile.canonical_faculty && (UNISIMON_FACULTIES as readonly string[]).includes(profile.canonical_faculty)) {
      setFacultad(profile.canonical_faculty);
    }
    if (profile.full_name) {
      const parts = profile.full_name.trim().split(/\s+/);
      if (parts.length >= 3) {
        const splitIdx = parts.length === 3 ? 1 : 2;
        setNombres(prev => prev || parts.slice(0, splitIdx).join(' '));
        setApellidos(prev => prev || parts.slice(splitIdx).join(' '));
      } else {
        setNombres(prev => prev || profile.full_name || '');
      }
    }

    if (docId || mail) {
      fetch(`/api/public/researcher-portal?doc_id=${encodeURIComponent(docId)}&email=${encodeURIComponent(mail)}`)
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          const r = data?.researcher;
          if (!r) return;
          if (r.docId) setNumeroDocumento(r.docId);
          if (r.email && !r.email.endsWith('@docentes.unisimon.edu.co')) setCorreo(r.email);
          if (r.campus) setSede(r.campus);
          if (r.faculty && (UNISIMON_FACULTIES as readonly string[]).includes(r.faculty)) setFacultad(r.faculty);
          if (r.groupName) {
            if ((UNISIMON_RESEARCH_GROUPS as readonly string[]).includes(r.groupName)) {
              setGrupoSelect(r.groupName);
            } else {
              setGrupoSelect('__otro__');
              setGrupoOtro(r.groupName);
            }
          }
        })
        .catch(() => {});
    }
  }, [profile]);

  const updateField = (key: string, val: string) => {
    setFields(prev => ({ ...prev, [key]: val }));
  };

  const selectedProduct = OFFICIAL_MINCIENCIAS_PRODUCTS.find(p => p.code === productCode)!;
  const isResearchProduct = productCode === 'LIB' || productCode === 'CAP_LIB';

  // Page limit check for NO_ESP
  const maxPagesAllowed =
    fields.tipo_producto === 'Cartilla divulgativa' ? 25
    : fields.tipo_producto === 'Manual no especializado' ? 20
    : 8;
  const enteredPages = parseInt((fields.paginas_totales || '').replace(/\D/g, ''), 10);
  const exceedsNoEspPages = productCode === 'NO_ESP' && !isNaN(enteredPages) && enteredPages > maxPagesAllowed;

  const filteredCatalogBooks = catalogQuery.trim().length >= 2
    ? catalogBooks.filter(b =>
        b.title.toLowerCase().includes(catalogQuery.toLowerCase()) ||
        (b.isbn_digital || '').includes(catalogQuery) ||
        (b.isbn_print || '').includes(catalogQuery)
      ).slice(0, 6)
    : [];

  const handleSelectCatalogBook = (b: CatalogBook) => {
    const cleanBonga = (b.repository_url || '')
      .trim()
      .replace(/^http:\/\/hdl\.handle\.net\//i, 'https://hdl.handle.net/')
      .replace(/^http:\/\/bonga\.unisimon\.edu\.co\//i, 'https://bonga.unisimon.edu.co/');
    setFields(prev => ({
      ...prev,
      libro_titulo: b.title,
      titulo_obra: b.title,
      titulo_publicacion: b.title,
      isbn_digital: b.isbn_digital || '',
      isbn_impreso: b.isbn_print || '',
      isbn_deposito: b.isbn_digital || b.isbn_print || '',
      anio_publicacion: b.year_published ? String(b.year_published) : prev.anio_publicacion,
      anio_financiacion: b.year_published ? String(b.year_published) : prev.anio_financiacion,
      url_bonga: cleanBonga || prev.url_bonga || '',
      enlace_repositorio: cleanBonga || prev.enlace_repositorio || '',
    }));
    setCatalogQuery('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (exceedsNoEspPages) {
      setSubmitError(`Según Minciencias, un(a) "${fields.tipo_producto}" no puede superar ${maxPagesAllowed} páginas.`);
      return;
    }

    if (originType === 'externo' && !file0 && !fields.url_certificado_editorial_externa?.trim()) {
      setSubmitError('En publicaciones con Editorial Externa es obligatorio adjuntar el PDF del Certificado de la Editorial Editora (o indicar su enlace verificable).');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('origin_type', originType);
      fd.append('product_code', productCode);
      fd.append('tipo_documento', tipoDocumento);
      fd.append('numero_documento', numeroDocumento);
      fd.append('nombres', nombres);
      fd.append('apellidos', apellidos);
      fd.append('correo', correo);
      fd.append('sede', sede);
      fd.append('facultad', facultad);
      fd.append('grupo', grupoSelect === '__otro__' ? grupoOtro : grupoSelect);
      fd.append('declaracion_juramentada', String(declaracion));

      Object.entries(fields).forEach(([k, v]) => {
        if (v !== undefined && v !== null) fd.append(k, v);
      });

      if (file0) {
        fd.append(
          'file_label_0',
          originType === 'externo'
            ? 'Certificado Oficial de la Editorial Externa'
            : 'Ejemplar / Soporte Principal (PDF)'
        );
        fd.append('support_file_0', file0);
      }
      if (file1) {
        fd.append('file_label_1', 'Ejemplar PDF / Portada, Créditos e Índice');
        fd.append('support_file_1', file1);
      }
      if (file2) {
        fd.append('file_label_2', 'Soporte Proyecto / Financiación / Syllabus');
        fd.append('support_file_2', file2);
      }

      const res = await fetch('/api/public/certificate-request', {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setSubmitError(json.error || 'No fue posible registrar la solicitud.');
      } else {
        setSubmittedResult(json);
      }
    } catch {
      setSubmitError('Error de red al enviar la solicitud. Verifica tu conexión e inténtalo nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrackSearch = async (e?: React.FormEvent, overrideCode?: string) => {
    if (e) e.preventDefault();
    const q = (overrideCode ?? trackingQuery).trim();
    if (!q) return;
    setTrackingLoading(true);
    setTrackingError('');
    setTrackingResults(null);
    try {
      const res = await fetch(`/api/public/certificate-request?tracking=${encodeURIComponent(q)}`);
      const json = await res.json();
      if (!res.ok) {
        setTrackingError(json.error || 'No se pudo consultar el radicado.');
      } else {
        setTrackingResults(json.results || []);
      }
    } catch {
      setTrackingError('Error de conexión al consultar el estado.');
    } finally {
      setTrackingLoading(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '10px 13px', borderRadius: '10px',
    border: '1.5px solid #CBD5E1', fontSize: '13.5px', color: '#0F172A',
    background: 'white', outline: 'none',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '5px',
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(180deg, #064E27 0%, #09843B 230px, #F1F5F9 230px, #F1F5F9 100%)',
      padding: '28px 16px 64px',
      fontFamily: 'system-ui, -apple-system, sans-serif',
    }}>
      <div style={{ maxWidth: '920px', margin: '0 auto' }}>
        {/* Institutional Header */}
        <div style={{ textAlign: 'center', color: 'white', marginBottom: '24px' }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: '8px',
            background: 'rgba(255,255,255,0.15)', padding: '6px 16px',
            borderRadius: '999px', fontSize: '12px', fontWeight: 700, marginBottom: '10px',
          }}>
            <Award size={15} /> UNIVERSIDAD SIMÓN BOLÍVAR · DEPARTAMENTO DE PUBLICACIONES
          </div>
          <h1 style={{ margin: '0 0 6px', fontSize: '26px', fontWeight: 800 }}>
            Solicitud de Certificación y/o Aval de Publicaciones Bibliográficas
          </h1>
          <p style={{ margin: 0, fontSize: '13.5px', opacity: 0.92, maxWidth: '660px', marginInline: 'auto' }}>
            Ventanilla oficial para docentes e investigadores Unisimón — Convocatoria Nacional de Reconocimiento y Medición Minciencias.
          </p>
        </div>

        {/* Navigation Tabs */}
        <div style={{
          display: 'flex', justifyContent: 'center', gap: '10px', marginBottom: '22px', flexWrap: 'wrap',
        }}>
          <button
            type="button"
            onClick={() => setActiveTab('solicitar')}
            style={{
              padding: '10px 22px', borderRadius: '999px', border: 'none', cursor: 'pointer',
              fontWeight: 700, fontSize: '13.5px', display: 'flex', alignItems: 'center', gap: '8px',
              background: activeTab === 'solicitar' ? 'white' : 'rgba(255,255,255,0.18)',
              color: activeTab === 'solicitar' ? '#064E27' : 'white',
              boxShadow: activeTab === 'solicitar' ? '0 6px 20px rgba(0,0,0,0.15)' : 'none',
            }}
          >
            <Send size={15} /> Radicar Nueva Solicitud
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('consultar')}
            style={{
              padding: '10px 22px', borderRadius: '999px', border: 'none', cursor: 'pointer',
              fontWeight: 700, fontSize: '13.5px', display: 'flex', alignItems: 'center', gap: '8px',
              background: activeTab === 'consultar' ? 'white' : 'rgba(255,255,255,0.18)',
              color: activeTab === 'consultar' ? '#064E27' : 'white',
              boxShadow: activeTab === 'consultar' ? '0 6px 20px rgba(0,0,0,0.15)' : 'none',
            }}
          >
            <Search size={15} /> Consultar Estado / Descargar Certificado
          </button>
          <Link
            href="/verificar"
            style={{
              padding: '10px 18px', borderRadius: '999px', textDecoration: 'none',
              fontWeight: 700, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px',
              background: 'rgba(255,255,255,0.14)', color: 'white',
            }}
          >
            <ShieldCheck size={15} /> Validar Código QR
          </Link>
        </div>

        {/* ============================================================ */}
        {/* TAB 2: TRACKING & DOWNLOAD                                   */}
        {/* ============================================================ */}
        {activeTab === 'consultar' && (
          <div style={{
            background: 'white', borderRadius: '20px', padding: '28px',
            boxShadow: '0 16px 40px rgba(15, 23, 42, 0.1)',
          }}>
            <h2 style={{ margin: '0 0 6px', fontSize: '19px', fontWeight: 800, color: '#0F172A' }}>
              Consulta el estado de tus solicitudes o descarga tus certificados firmados
            </h2>
            <p style={{ margin: '0 0 18px', fontSize: '13px', color: '#64748B' }}>
              Ingresa tu código de radicado (ej. <code>RAD-2026-XXXXXX</code>) o tu número de documento de identidad sin puntos.
            </p>
            <form onSubmit={e => handleTrackSearch(e)} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '20px' }}>
              <input
                type="text"
                value={trackingQuery}
                onChange={e => setTrackingQuery(e.target.value)}
                placeholder="Ej: RAD-2026-8K2P9M o 1140863408"
                style={{ ...inputStyle, flex: 1, minWidth: '240px', padding: '12px 16px', fontSize: '14px' }}
              />
              <button
                type="submit"
                disabled={trackingLoading || !trackingQuery.trim()}
                style={{
                  padding: '12px 24px', borderRadius: '10px', border: 'none',
                  background: '#09843B', color: 'white', fontWeight: 700, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: '8px',
                }}
              >
                {trackingLoading ? <Loader2 size={16} /> : <Search size={16} />} Consultar
              </button>
            </form>

            {trackingError && (
              <div style={{ padding: '12px 16px', borderRadius: '10px', background: '#FEF2F2', color: '#B91C1C', fontSize: '13px' }}>
                {trackingError}
              </div>
            )}

            {trackingResults && trackingResults.length === 0 && (
              <div style={{ padding: '32px', textAlign: 'center', color: '#64748B', background: '#F8FAFC', borderRadius: '14px' }}>
                No encontramos solicitudes asociadas a ese código o número de documento.
              </div>
            )}

            {trackingResults && trackingResults.length > 0 && (
              <div style={{ display: 'grid', gap: '12px' }}>
                {trackingResults.map((item: any) => {
                  const st = STATUS_BADGE[item.status] || { label: item.status, bg: '#F1F5F9', color: '#475569' };
                  return (
                    <div key={item.id} style={{
                      padding: '16px 20px', borderRadius: '14px', border: '1px solid #E2E8F0',
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', flexWrap: 'wrap',
                    }}>
                      <div style={{ flex: 1, minWidth: '240px' }}>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '4px' }}>
                          <span style={{ fontSize: '12px', fontWeight: 800, color: '#09843B', fontFamily: 'monospace' }}>
                            {item.trackingCode}
                          </span>
                          <span style={{
                            padding: '2px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 700,
                            background: st.bg, color: st.color,
                          }}>
                            {st.label}
                          </span>
                          <span style={{
                            padding: '2px 8px', borderRadius: '8px', fontSize: '10.5px', fontWeight: 700,
                            background: item.originType === 'interno' ? '#E8F5E9' : '#FFF3E0',
                            color: item.originType === 'interno' ? '#2E7D32' : '#E65100',
                          }}>
                            {item.originType === 'interno' ? 'Sello Unisimón' : 'Editorial Externa'}
                          </span>
                        </div>
                        <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#0F172A' }}>{item.titleReference}</div>
                        <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                          {item.productLabel} · Solicitud del {new Date(item.createdAt).toLocaleDateString('es-CO')}
                        </div>
                        {item.observationNotes && (
                          <div style={{
                            marginTop: '8px', padding: '8px 12px', borderRadius: '8px',
                            background: '#FEF2F2', border: '1px solid #FECACA', fontSize: '12px', color: '#991B1B',
                          }}>
                            <strong>Observación:</strong> {item.observationNotes}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        {item.signedFileUrl ? (
                          <a
                            href={item.signedFileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: '6px',
                              padding: '9px 16px', borderRadius: '10px', background: '#09843B',
                              color: 'white', textDecoration: 'none', fontSize: '12.5px', fontWeight: 700,
                            }}
                          >
                            <FileCheck2 size={15} /> Descargar Certificado Firmado <ExternalLink size={12} />
                          </a>
                        ) : (
                          <span style={{ fontSize: '12px', color: '#64748B', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                            <Clock size={14} /> En gestión editorial
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 1: NEW PROFESSOR REQUEST                                 */}
        {/* ============================================================ */}
        {activeTab === 'solicitar' && submittedResult && (
          <div style={{
            background: 'white', borderRadius: '20px', padding: '40px 28px', textAlign: 'center',
            boxShadow: '0 16px 40px rgba(15, 23, 42, 0.1)', border: '2px solid #22C55E',
          }}>
            <div style={{
              width: '64px', height: '64px', borderRadius: '50%', background: '#DCFCE7',
              color: '#15803D', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px',
            }}>
              <CheckCircle2 size={36} />
            </div>
            <h2 style={{ margin: '0 0 8px', fontSize: '22px', fontWeight: 800, color: '#0F172A' }}>
              ¡Solicitud Radicada Exitosamente!
            </h2>
            <p style={{ margin: '0 0 20px', fontSize: '14px', color: '#475569', maxWidth: '540px', marginInline: 'auto' }}>
              Tu solicitud para <strong>{submittedResult.productTitle}</strong> ingresó a la bandeja del Departamento de Publicaciones
              ({submittedResult.certificatesCount === 2 ? 'se proyectarán los 2 certificados oficiales requeridos por Minciencias' : 'se proyectará 1 certificado oficial'}).
            </p>

            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: '12px',
              padding: '14px 22px', borderRadius: '14px', background: '#F0FDF4', border: '1.5px solid #86EFAC',
              marginBottom: '24px',
            }}>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534' }}>CÓDIGO DE RADICADO Y SEGUIMIENTO</div>
                <div style={{ fontSize: '20px', fontWeight: 900, color: '#14532D', fontFamily: 'monospace' }}>
                  {submittedResult.trackingCode}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(submittedResult.trackingCode);
                  setCopiedTracking(true);
                  setTimeout(() => setCopiedTracking(false), 2500);
                }}
                style={{
                  padding: '8px 12px', borderRadius: '8px', border: '1px solid #86EFAC',
                  background: 'white', cursor: 'pointer', fontWeight: 700, fontSize: '12px', color: '#15803D',
                  display: 'flex', alignItems: 'center', gap: '5px',
                }}
              >
                {copiedTracking ? <><Check size={14} /> Copiado</> : <><Copy size={14} /> Copiar</>}
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  const code = submittedResult.trackingCode;
                  setSubmittedResult(null);
                  setTrackingQuery(code);
                  setActiveTab('consultar');
                  handleTrackSearch(undefined, code);
                }}
                style={{
                  padding: '11px 20px', borderRadius: '10px', border: '1.5px solid #09843B',
                  background: 'white', color: '#09843B', fontWeight: 700, cursor: 'pointer',
                }}
              >
                Ver seguimiento de mi solicitud
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubmittedResult(null);
                  setFile0(null);
                  setFile1(null);
                  setFile2(null);
                  setDeclaracion(false);
                }}
                style={{
                  padding: '11px 22px', borderRadius: '10px', border: 'none',
                  background: '#09843B', color: 'white', fontWeight: 700, cursor: 'pointer',
                }}
              >
                Radicar otra publicación
              </button>
            </div>
          </div>
        )}

        {activeTab === 'solicitar' && !submittedResult && (
          <form onSubmit={handleSubmit} style={{
            background: 'white', borderRadius: '20px', padding: '28px',
            boxShadow: '0 16px 40px rgba(15, 23, 42, 0.1)', display: 'grid', gap: '28px',
          }}>
            {/* SECTION 1: RESEARCHER DATA */}
            <section>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px', paddingBottom: '10px', borderBottom: '1px solid #E2E8F0' }}>
                <span style={{ background: '#09843B', color: 'white', width: '26px', height: '26px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '13px' }}>1</span>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>Datos del Docente / Investigador Solicitante</h3>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                <div>
                  <label style={labelStyle}>Nombres *</label>
                  <input required value={nombres} onChange={e => setNombres(e.target.value)} placeholder="Ej: Sandra Viviana" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Apellidos *</label>
                  <input required value={apellidos} onChange={e => setApellidos(e.target.value)} placeholder="Ej: Díaz Rincón" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Tipo de identificación *</label>
                  <select value={tipoDocumento} onChange={e => setTipoDocumento(e.target.value)} style={inputStyle}>
                    <option value="C.C.">Cédula de ciudadanía (C.C.)</option>
                    <option value="C.E.">Cédula de extranjería (C.E.)</option>
                    <option value="Pasaporte">Pasaporte</option>
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Número de identificación *</label>
                  <input required value={numeroDocumento} onChange={e => setNumeroDocumento(e.target.value)} placeholder="Sin puntos ni espacios" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Correo institucional *</label>
                  <input required type="email" value={correo} onChange={e => setCorreo(e.target.value)} placeholder="nombre.apellido@unisimon.edu.co" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Sede *</label>
                  <select value={sede} onChange={e => setSede(e.target.value)} style={inputStyle}>
                    {UNISIMON_CAMPUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Facultad / Unidad Académica *</label>
                  <select value={facultad} onChange={e => setFacultad(e.target.value)} style={inputStyle}>
                    {UNISIMON_FACULTIES.map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Grupo de Investigación *</label>
                  <select value={grupoSelect} onChange={e => setGrupoSelect(e.target.value)} style={inputStyle}>
                    {UNISIMON_RESEARCH_GROUPS.map(g => <option key={g} value={g}>{g}</option>)}
                    <option value="__otro__">Otro grupo de investigación...</option>
                  </select>
                </div>
                {grupoSelect === '__otro__' && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={labelStyle}>Especifique el Grupo de Investigación *</label>
                    <input required value={grupoOtro} onChange={e => setGrupoOtro(e.target.value)} placeholder="Nombre oficial del grupo" style={inputStyle} />
                  </div>
                )}
              </div>
            </section>

            {/* SECTION 2: ROOT BRANCH — INTERNO VS EXTERNO */}
            <section>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px', paddingBottom: '10px', borderBottom: '1px solid #E2E8F0' }}>
                <span style={{ background: '#09843B', color: 'white', width: '26px', height: '26px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '13px' }}>2</span>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>Origen Editorial de la Publicación</h3>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '14px' }}>
                <div
                  onClick={() => setOriginType('interno')}
                  style={{
                    padding: '18px', borderRadius: '14px', cursor: 'pointer', transition: 'all 0.15s',
                    border: originType === 'interno' ? '2.5px solid #09843B' : '1.5px solid #E2E8F0',
                    background: originType === 'interno' ? '#F0FDF4' : 'white',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                    <Building2 size={22} color="#09843B" />
                    <span style={{ fontWeight: 800, fontSize: '15px', color: '#0F172A' }}>
                      Publicación Interna (Editorial Unisimón)
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: '12.5px', color: '#475569', lineHeight: 1.5 }}>
                    Obra editada bajo el sello <strong>Ediciones Universidad Simón Bolívar</strong> o sus revistas institucionales.
                    <em> No requiere adjuntar certificado de editorial externa</em> (fuimos testigos directos del proceso).
                  </p>
                </div>

                <div
                  onClick={() => setOriginType('externo')}
                  style={{
                    padding: '18px', borderRadius: '14px', cursor: 'pointer', transition: 'all 0.15s',
                    border: originType === 'externo' ? '2.5px solid #EA580C' : '1.5px solid #E2E8F0',
                    background: originType === 'externo' ? '#FFF7ED' : 'white',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                    <Globe2 size={22} color="#EA580C" />
                    <span style={{ fontWeight: 800, fontSize: '15px', color: '#0F172A' }}>
                      Publicación Externa (Editorial Externa)
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: '12.5px', color: '#475569', lineHeight: 1.5 }}>
                    Obra publicada con otra universidad, editorial nacional/internacional o entidad aliada.
                    <strong> Requiere obligatoriamente enviar el Certificado expedido por la Editorial Editora.</strong>
                  </p>
                </div>
              </div>

              {originType === 'externo' ? (
                <div style={{
                  marginTop: '14px', padding: '16px', borderRadius: '12px',
                  background: '#FFF7ED', border: '1px solid #FED7AA',
                  display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px',
                }}>
                  <div>
                    <label style={labelStyle}>Nombre de la Editorial o Entidad Externa Editora *</label>
                    <input
                      required
                      value={fields.editorial || ''}
                      onChange={e => updateField('editorial', e.target.value)}
                      placeholder="Ej: Tirant lo Blanch / Editorial Universidad del Norte"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Ciudad y País de Publicación *</label>
                    <input
                      required
                      value={fields.ciudad || ''}
                      onChange={e => updateField('ciudad', e.target.value)}
                      placeholder="Ej: Madrid, España / Bogotá, Colombia"
                      style={inputStyle}
                    />
                  </div>
                </div>
              ) : (
                catalogBooks.length > 0 && productCode !== 'ERL' && productCode !== 'BOL' && (
                  <div style={{
                    marginTop: '14px', padding: '14px 16px', borderRadius: '12px',
                    background: '#F8FAFC', border: '1px solid #E2E8F0', position: 'relative',
                  }}>
                    <label style={{ ...labelStyle, color: '#09843B', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <BookOpen size={14} /> Buscar obra en el catálogo de Ediciones Unisimón (opcional para autocompletar):
                    </label>
                    <input
                      value={catalogQuery}
                      onChange={e => setCatalogQuery(e.target.value)}
                      placeholder="Escribe parte del título o ISBN de tu libro publicado con Unisimón..."
                      style={inputStyle}
                    />
                    {filteredCatalogBooks.length > 0 && (
                      <div style={{
                        marginTop: '6px', background: 'white', borderRadius: '10px',
                        border: '1px solid #CBD5E1', overflow: 'hidden', boxShadow: '0 8px 20px rgba(0,0,0,0.08)',
                      }}>
                        {filteredCatalogBooks.map(b => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => handleSelectCatalogBook(b)}
                            style={{
                              width: '100%', textAlign: 'left', padding: '10px 14px', border: 'none',
                              borderBottom: '1px solid #F1F5F9', background: 'white', cursor: 'pointer',
                            }}
                          >
                            <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>{b.title}</div>
                            <div style={{ fontSize: '11px', color: '#64748B' }}>
                              Año: {b.year_published || '—'} · ISBN: {b.isbn_digital || b.isbn_print || '—'}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              )}
            </section>

            {/* SECTION 3: SELECT OFFICIAL MINCIENCIAS PRODUCT (1 TO 8) */}
            <section>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px', paddingBottom: '10px', borderBottom: '1px solid #E2E8F0' }}>
                <span style={{ background: '#09843B', color: 'white', width: '26px', height: '26px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '13px' }}>3</span>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>Tipología Oficial del Producto (Modelo Minciencias 2024)</h3>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(205px, 1fr))', gap: '10px' }}>
                {OFFICIAL_MINCIENCIAS_PRODUCTS.map(prod => {
                  const active = productCode === prod.code;
                  return (
                    <div
                      key={prod.code}
                      onClick={() => setProductCode(prod.code)}
                      style={{
                        padding: '13px 14px', borderRadius: '12px', cursor: 'pointer',
                        border: active ? '2px solid #09843B' : '1.5px solid #E2E8F0',
                        background: active ? '#F0FDF4' : 'white',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <span style={{ fontSize: '20px' }}>{prod.icon}</span>
                        <span style={{
                          padding: '2px 7px', borderRadius: '999px', fontSize: '10px', fontWeight: 800,
                          background: prod.certificatesCount === 2 ? '#EDE9FE' : '#E2E8F0',
                          color: prod.certificatesCount === 2 ? '#6D28D9' : '#334155',
                        }}>
                          {prod.certificatesCount === 2 ? '2 Certificados' : '1 Certificado'}
                        </span>
                      </div>
                      <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A', lineHeight: 1.3 }}>
                        {prod.number}. {prod.shortTitle}
                      </div>
                      <div style={{ fontSize: '11px', color: '#64748B', marginTop: '3px' }}>{prod.block}</div>
                    </div>
                  );
                })}
              </div>

              <div style={{
                marginTop: '12px', padding: '12px 16px', borderRadius: '10px',
                background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: '12.5px', color: '#334155',
              }}>
                <strong>{selectedProduct.title}:</strong> {selectedProduct.definition}
                {selectedProduct.certificatesCount === 2 && (
                  <div style={{ marginTop: '6px', color: '#5B21B6', fontWeight: 700 }}>
                    ✨ Este producto de Investigación requiere dos (2) certificados oficiales (1. Aval de Tipología + 2. Créditos y Financiación), los cuales serán proyectados juntos a partir de esta única solicitud.
                  </div>
                )}
              </div>
            </section>

            {/* SECTION 4: DYNAMIC PRODUCT METADATA + FINANCING */}
            <section>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px', paddingBottom: '10px', borderBottom: '1px solid #E2E8F0' }}>
                <span style={{ background: '#09843B', color: 'white', width: '26px', height: '26px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '13px' }}>4</span>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>Información Bibliográfica del Producto</h3>
              </div>

              {/* LIB & CAP_LIB & LIB_DIV & LIB_FOR */}
              {(productCode === 'LIB' || productCode === 'CAP_LIB' || productCode === 'LIB_DIV' || productCode === 'LIB_FOR') && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
                  {productCode === 'LIB_DIV' && (
                    <div>
                      <label style={labelStyle}>Modalidad de divulgación *</label>
                      <select value={fields.subtipo_divulgacion || 'libro'} onChange={e => updateField('subtipo_divulgacion', e.target.value)} style={inputStyle}>
                        <option value="libro">Libro completo o Compilación de divulgación</option>
                        <option value="capitulo">Capítulo en libro compilación de divulgación</option>
                      </select>
                    </div>
                  )}

                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={labelStyle}>
                      {productCode === 'CAP_LIB' || (productCode === 'LIB_DIV' && fields.subtipo_divulgacion === 'capitulo')
                        ? 'Título completo del libro contenedor *'
                        : 'Título completo del libro (según registro ISBN) *'}
                    </label>
                    <input required value={fields.libro_titulo || ''} onChange={e => updateField('libro_titulo', e.target.value)} style={inputStyle} />
                  </div>

                  {(productCode === 'CAP_LIB' || (productCode === 'LIB_DIV' && fields.subtipo_divulgacion === 'capitulo')) && (
                    <>
                      <div style={{ gridColumn: '1 / -1' }}>
                        <label style={labelStyle}>Título específico del capítulo *</label>
                        <input required value={fields.capitulo_titulo || ''} onChange={e => updateField('capitulo_titulo', e.target.value)} style={inputStyle} />
                      </div>
                      <div>
                        <label style={labelStyle}>Páginas del capítulo (inicial – final) *</label>
                        <input required value={fields.paginas || ''} onChange={e => updateField('paginas', e.target.value)} placeholder="Ej: 45-68" style={inputStyle} />
                      </div>
                    </>
                  )}

                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={labelStyle}>Nombre completo de todos los autores (separados por coma) *</label>
                    <textarea required rows={2} value={fields.autores || ''} onChange={e => updateField('autores', e.target.value)} style={inputStyle} />
                  </div>

                  <div>
                    <label style={labelStyle}>ISBN Digital</label>
                    <input value={fields.isbn_digital || ''} onChange={e => updateField('isbn_digital', e.target.value)} placeholder="978-..." style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>ISBN Impreso</label>
                    <input value={fields.isbn_impreso || ''} onChange={e => updateField('isbn_impreso', e.target.value)} placeholder="978-..." style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Mes de publicación *</label>
                    <select value={fields.mes_publicacion || 'septiembre'} onChange={e => updateField('mes_publicacion', e.target.value)} style={inputStyle}>
                      {monthOptions().map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Año de publicación *</label>
                    <input required value={fields.anio_publicacion || ''} onChange={e => updateField('anio_publicacion', e.target.value)} placeholder="2025" style={inputStyle} />
                  </div>

                  {productCode === 'LIB_FOR' && (
                    <div style={{ gridColumn: '1 / -1' }}>
                      <label style={labelStyle}>Asignatura(s) o programa académico donde se adopta en syllabus *</label>
                      <input required value={fields.asignaturas_curriculares || ''} onChange={e => updateField('asignaturas_curriculares', e.target.value)} placeholder="Ej: Fundamentos de Física Mecánica — Ingeniería Industrial" style={inputStyle} />
                    </div>
                  )}

                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={labelStyle}>Enlace web o URL en repositorio Bonga *</label>
                    <input required value={fields.url_bonga || ''} onChange={e => updateField('url_bonga', e.target.value)} placeholder="https://bonga.unisimon.edu.co/..." style={inputStyle} />
                  </div>
                </div>
              )}

              {/* PRODUCT 3: ERL */}
              {productCode === 'ERL' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '14px' }}>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={labelStyle}>Título de la revista científica o libro editado *</label>
                    <input
                      required
                      list="unisimon-journals-list"
                      value={fields.titulo_publicacion || ''}
                      onChange={e => {
                        const val = e.target.value;
                        updateField('titulo_publicacion', val);
                        const jMatch = catalogJournals.find(j => j.name.toLowerCase() === val.toLowerCase());
                        if (jMatch) {
                          updateField('codigo_issn_isbn', jMatch.issn_online || jMatch.issn_print || '');
                          updateField('tipo_codigo', 'ISSN');
                        }
                      }}
                      style={inputStyle}
                    />
                    <datalist id="unisimon-journals-list">
                      {catalogJournals.map(j => <option key={j.id} value={j.name} />)}
                    </datalist>
                  </div>
                  <div>
                    <label style={labelStyle}>Rol editorial acreditado *</label>
                    <select value={fields.rol_editorial || 'Editor General'} onChange={e => updateField('rol_editorial', e.target.value)} style={inputStyle}>
                      <option value="Editor General">Editor(a) General</option>
                      <option value="Editor Invitado">Editor(a) Invitado(a)</option>
                      <option value="Compilador">Compilador(a)</option>
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Tipo de código *</label>
                    <select value={fields.tipo_codigo || 'ISSN'} onChange={e => updateField('tipo_codigo', e.target.value)} style={inputStyle}>
                      <option value="ISSN">ISSN (Revista)</option>
                      <option value="ISBN">ISBN (Libro)</option>
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Código ISSN o ISBN *</label>
                    <input required value={fields.codigo_issn_isbn || ''} onChange={e => updateField('codigo_issn_isbn', e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Volumen / Número</label>
                    <input value={fields.volumen || ''} onChange={e => updateField('volumen', e.target.value)} placeholder="Ej: Vol. 27 No. 2" style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Año o período de publicación *</label>
                    <input required value={fields.fecha_publicacion || ''} onChange={e => updateField('fecha_publicacion', e.target.value)} placeholder="Ej: julio - diciembre 2025" style={inputStyle} />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={labelStyle}>Enlace oficial de la revista o libro *</label>
                    <input required value={fields.enlace_publicacion || ''} onChange={e => updateField('enlace_publicacion', e.target.value)} placeholder="https://revistas.unisimon.edu.co/..." style={inputStyle} />
                  </div>
                </div>
              )}

              {/* PRODUCT 4: NO_ESP */}
              {productCode === 'NO_ESP' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '14px' }}>
                  <div>
                    <label style={labelStyle}>Subtipología específica *</label>
                    <select value={fields.tipo_producto || 'Cartilla divulgativa'} onChange={e => updateField('tipo_producto', e.target.value)} style={inputStyle}>
                      <option value="Cartilla divulgativa">Cartilla divulgativa (máx. 25 páginas)</option>
                      <option value="Manual no especializado">Manual no especializado (máx. 20 páginas)</option>
                      <option value="Boletín divulgativo">Boletín divulgativo (máx. 8 páginas)</option>
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Número total de páginas (máx. {maxPagesAllowed}) *</label>
                    <input required value={fields.paginas_totales || ''} onChange={e => updateField('paginas_totales', e.target.value)} placeholder={`Ej: ${Math.min(16, maxPagesAllowed)}`} style={inputStyle} />
                    {exceedsNoEspPages && (
                      <div style={{ fontSize: '11.5px', color: '#DC2626', fontWeight: 700, marginTop: '4px' }}>
                        Excede el tope máximo de Minciencias ({maxPagesAllowed} pág.).
                      </div>
                    )}
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={labelStyle}>Título completo de la publicación *</label>
                    <input required value={fields.titulo_publicacion || ''} onChange={e => updateField('titulo_publicacion', e.target.value)} style={inputStyle} />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={labelStyle}>Nombre de los autores *</label>
                    <input required value={fields.autores || ''} onChange={e => updateField('autores', e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Público objetivo no especializado *</label>
                    <input required value={fields.publico_objetivo || ''} onChange={e => updateField('publico_objetivo', e.target.value)} placeholder="Ej: Comunidad educativa, productores rurales" style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Medio, canal o alianza estratégica de circulación *</label>
                    <input required value={fields.entidad_aliada || ''} onChange={e => updateField('entidad_aliada', e.target.value)} placeholder="Entidad o canal de circulación" style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Ruta de circulación *</label>
                    <select value={fields.ruta_circulacion || 'regional'} onChange={e => updateField('ruta_circulacion', e.target.value)} style={inputStyle}>
                      <option value="nacional">Nacional</option>
                      <option value="regional">Regional</option>
                      <option value="ciudadana y comunitaria">Ciudadana y comunitaria</option>
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Enlace público en Bonga / Web *</label>
                    <input required value={fields.url_bonga || ''} onChange={e => updateField('url_bonga', e.target.value)} placeholder="https://bonga.unisimon.edu.co/..." style={inputStyle} />
                  </div>
                </div>
              )}

              {/* PRODUCT 7: MAN_GUI */}
              {productCode === 'MAN_GUI' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '14px' }}>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={labelStyle}>Título completo del manual o guía especializada *</label>
                    <input required value={fields.titulo_obra || ''} onChange={e => updateField('titulo_obra', e.target.value)} style={inputStyle} />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={labelStyle}>Nombre de los autores *</label>
                    <input required value={fields.autores || ''} onChange={e => updateField('autores', e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>ISBN o número de depósito legal *</label>
                    <input required value={fields.isbn_deposito || ''} onChange={e => updateField('isbn_deposito', e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Público o comunidad técnica destinataria *</label>
                    <input required value={fields.publico_objetivo || ''} onChange={e => updateField('publico_objetivo', e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Mes de publicación *</label>
                    <select value={fields.mes_publicacion || 'septiembre'} onChange={e => updateField('mes_publicacion', e.target.value)} style={inputStyle}>
                      {monthOptions().map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Año de publicación *</label>
                    <input required value={fields.anio_publicacion || ''} onChange={e => updateField('anio_publicacion', e.target.value)} style={inputStyle} />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={labelStyle}>Enlace en repositorio Bonga *</label>
                    <input required value={fields.url_bonga || ''} onChange={e => updateField('url_bonga', e.target.value)} style={inputStyle} />
                  </div>
                </div>
              )}

              {/* PRODUCT 8: BOL */}
              {productCode === 'BOL' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '14px' }}>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={labelStyle}>Título completo del boletín divulgativo *</label>
                    <input required value={fields.titulo_boletin || ''} onChange={e => updateField('titulo_boletin', e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>ISSN o código seriado *</label>
                    <input required value={fields.identificador_serie || ''} onChange={e => updateField('identificador_serie', e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Periodicidad *</label>
                    <select value={fields.periodicidad || 'semestral'} onChange={e => updateField('periodicidad', e.target.value)} style={inputStyle}>
                      <option value="mensual">Mensual</option>
                      <option value="trimestral">Trimestral</option>
                      <option value="semestral">Semestral</option>
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Número de edición / Volumen *</label>
                    <input required value={fields.numero || ''} onChange={e => updateField('numero', e.target.value)} placeholder="Ej: Edición No. 4" style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Año de circulación *</label>
                    <input required value={fields.anio_publicacion || ''} onChange={e => updateField('anio_publicacion', e.target.value)} style={inputStyle} />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={labelStyle}>Autores o equipo editorial responsable *</label>
                    <input required value={fields.autores || ''} onChange={e => updateField('autores', e.target.value)} style={inputStyle} />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={labelStyle}>Enlace en repositorio Bonga *</label>
                    <input required value={fields.url_bonga || ''} onChange={e => updateField('url_bonga', e.target.value)} style={inputStyle} />
                  </div>
                </div>
              )}

              {/* TRANSVERSAL FINANCING / PROJECT SECTION */}
              {(isResearchProduct || productCode === 'MAN_GUI' || productCode === 'NO_ESP') && (
                <div style={{
                  marginTop: '18px', padding: '16px 18px', borderRadius: '14px',
                  background: isResearchProduct ? '#F5F3FF' : '#F8FAFC',
                  border: isResearchProduct ? '1.5px solid #DDD6FE' : '1px solid #E2E8F0',
                }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: isResearchProduct ? '#5B21B6' : '#334155', marginBottom: '10px' }}>
                    {isResearchProduct
                      ? '📋 Datos de Financiación y Proyecto (Requerido para el 2.º Certificado de Créditos)'
                      : '📋 Proyecto de Investigación Origen (requerido si deriva de proyecto)'}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                    <div>
                      <label style={labelStyle}>Entidad financiadora o patrocinadora {isResearchProduct ? '*' : ''}</label>
                      <input
                        required={isResearchProduct}
                        value={fields.entidad_financiadora || (originType === 'interno' ? 'Universidad Simón Bolívar' : '')}
                        onChange={e => updateField('entidad_financiadora', e.target.value)}
                        placeholder="Ej: Universidad Simón Bolívar / Minciencias"
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Año de financiación {isResearchProduct ? '*' : ''}</label>
                      <input
                        required={isResearchProduct}
                        value={fields.anio_financiacion || ''}
                        onChange={e => updateField('anio_financiacion', e.target.value)}
                        placeholder="2025"
                        style={inputStyle}
                      />
                    </div>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <label style={labelStyle}>Nombre del proyecto de investigación {productCode === 'MAN_GUI' ? '*' : '(si aplica)'}</label>
                      <input
                        required={productCode === 'MAN_GUI'}
                        value={fields.proyecto_nombre || ''}
                        onChange={e => updateField('proyecto_nombre', e.target.value)}
                        placeholder="Título oficial del proyecto"
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Código oficial o Acta de Inicio del proyecto</label>
                      <input
                        value={fields.proyecto_codigo || ''}
                        onChange={e => updateField('proyecto_codigo', e.target.value)}
                        placeholder="Ej: C2024010203"
                        style={inputStyle}
                      />
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* SECTION 5: SUPPORT ATTACHMENTS & SWORN DECLARATION */}
            <section>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px', paddingBottom: '10px', borderBottom: '1px solid #E2E8F0' }}>
                <span style={{ background: '#09843B', color: 'white', width: '26px', height: '26px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '13px' }}>5</span>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>Soportes Documentales y Declaración de Veracidad</h3>
              </div>

              {originType === 'externo' && (
                <div style={{
                  padding: '12px 16px', borderRadius: '10px', background: '#FFF7ED',
                  border: '1px solid #FDBA74', fontSize: '12.5px', color: '#9A3412', marginBottom: '14px',
                }}>
                  <strong>Requisito obligatorio en Editorial Externa:</strong> Adjunta el <strong>Certificado expedido por la Editorial Editora</strong> (que dé fe de la evaluación por pares / proceso editorial) y la portada/créditos donde conste tu filiación con la Universidad Simón Bolívar.
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px', marginBottom: '16px' }}>
                <div style={{ padding: '14px', borderRadius: '12px', border: originType === 'externo' ? '1.5px dashed #EA580C' : '1.5px dashed #CBD5E1', background: '#FAFAFA' }}>
                  <label style={{ ...labelStyle, color: originType === 'externo' ? '#C2410C' : '#334155' }}>
                    <Upload size={14} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                    {originType === 'externo'
                      ? '1. Certificado de la Editorial Editora (PDF obligatorio) *'
                      : '1. Ejemplar PDF o Soporte Principal (opcional en Interno)'}
                  </label>
                  <input type="file" accept=".pdf,.doc,.docx" onChange={e => setFile0(e.target.files?.[0] || null)} style={{ fontSize: '12px', width: '100%' }} />
                </div>

                <div style={{ padding: '14px', borderRadius: '12px', border: '1.5px dashed #CBD5E1', background: '#FAFAFA' }}>
                  <label style={labelStyle}>
                    <Upload size={14} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                    2. Ejemplar completo / Portada, Créditos e Índice (PDF)
                  </label>
                  <input type="file" accept=".pdf,.doc,.docx" onChange={e => setFile1(e.target.files?.[0] || null)} style={{ fontSize: '12px', width: '100%' }} />
                </div>

                <div style={{ padding: '14px', borderRadius: '12px', border: '1.5px dashed #CBD5E1', background: '#FAFAFA' }}>
                  <label style={labelStyle}>
                    <Upload size={14} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                    3. Acta de Inicio Proyecto / Syllabus (si aplica)
                  </label>
                  <input type="file" accept=".pdf,.doc,.docx" onChange={e => setFile2(e.target.files?.[0] || null)} style={{ fontSize: '12px', width: '100%' }} />
                </div>
              </div>

              {originType === 'externo' && (
                <div style={{ marginBottom: '16px' }}>
                  <label style={labelStyle}>O enlace oficial verificable del Certificado de la Editorial Externa (si está alojado en web/repositorio):</label>
                  <input
                    value={fields.url_certificado_editorial_externa || ''}
                    onChange={e => updateField('url_certificado_editorial_externa', e.target.value)}
                    placeholder="https://..."
                    style={inputStyle}
                  />
                </div>
              )}

              <label style={{
                display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '14px 16px',
                borderRadius: '12px', background: '#F0FDF4', border: '1px solid #BBF7D0', cursor: 'pointer',
              }}>
                <input
                  type="checkbox"
                  checked={declaracion}
                  onChange={e => setDeclaracion(e.target.checked)}
                  style={{ marginTop: '3px', width: '18px', height: '18px', accentColor: '#09843B' }}
                />
                <span style={{ fontSize: '12.5px', color: '#14532D', lineHeight: 1.5 }}>
                  <strong>Declaración juramentada:</strong> Declaro bajo la gravedad de juramento que la información suministrada y los soportes adjuntos son verídicos, completos y corresponden a la versión final publicada de la obra. *
                </span>
              </label>
            </section>

            {submitError && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: '10px', padding: '14px 16px',
                borderRadius: '12px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', fontSize: '13px', fontWeight: 600,
              }}>
                <AlertTriangle size={18} /> {submitError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="submit"
                disabled={submitting}
                style={{
                  padding: '14px 32px', borderRadius: '12px', border: 'none',
                  background: '#09843B', color: 'white', fontSize: '15px', fontWeight: 800,
                  cursor: submitting ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', gap: '8px',
                  boxShadow: '0 8px 22px rgba(9, 132, 59, 0.28)',
                }}
              >
                {submitting ? <Loader2 size={18} /> : <Send size={18} />}
                {submitting ? 'Radicando solicitud y subiendo soportes...' : 'Radicar Solicitud de Certificación'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
