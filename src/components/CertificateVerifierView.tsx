'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck, ShieldAlert, Clock, Search, FileCheck2,
  ExternalLink, Award, Building2, BookOpen, Calendar, User, Hash, Loader2,
} from 'lucide-react';
import Link from 'next/link';

interface VerifiedCertificate {
  consecutiveNumber: string;
  verificationCode: string;
  status: string;
  isOfficiallySigned: boolean;
  hasSignedPdf: boolean;
  signedFileUrl: string | null;
  certificateLabel: string;
  productTitle: string;
  productBlock: string;
  originType: 'interno' | 'externo';
  editorial: string;
  titleReference: string;
  bookContainerTitle: string | null;
  authors: string;
  recipientName: string;
  isbnOrIssn: string | null;
  publicationYear: string | null;
  issueDate: string;
  signerName: string;
  signerRole: string;
  bongaUrl?: string | null;
}

export default function CertificateVerifierView({ initialCode = '' }: { initialCode?: string }) {
  const [query, setQuery] = useState(initialCode);
  const [loading, setLoading] = useState(Boolean(initialCode));
  const [cert, setCert] = useState<VerifiedCertificate | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [searchedOnce, setSearchedOnce] = useState(Boolean(initialCode));

  const runVerification = useCallback(async (codeToVerify: string) => {
    const clean = codeToVerify.trim();
    if (!clean) return;
    setLoading(true);
    setErrorMsg('');
    setCert(null);
    setSearchedOnce(true);

    try {
      const res = await fetch(`/api/public/verify-certificate?code=${encodeURIComponent(clean)}`);
      const json = await res.json();
      if (!res.ok || !json.valid) {
        setErrorMsg(json.error || 'No se encontró ningún certificado con este código.');
      } else {
        setCert(json.certificate);
      }
    } catch {
      setErrorMsg('Error de conexión al consultar el registro oficial de certificados.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialCode) {
      runVerification(initialCode);
    }
  }, [initialCode, runVerification]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runVerification(query);
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(180deg, #064E27 0%, #09843B 240px, #F1F5F9 240px, #F1F5F9 100%)',
      padding: '32px 16px 64px',
      fontFamily: 'system-ui, -apple-system, sans-serif',
    }}>
      <div style={{ maxWidth: '780px', margin: '0 auto' }}>
        {/* Institutional Header */}
        <div style={{ textAlign: 'center', color: 'white', marginBottom: '28px' }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: '8px',
            background: 'rgba(255,255,255,0.14)', padding: '6px 16px',
            borderRadius: '999px', fontSize: '12px', fontWeight: 700, letterSpacing: '0.4px',
            marginBottom: '12px',
          }}>
            <Award size={15} /> UNIVERSIDAD SIMÓN BOLÍVAR · DEPARTAMENTO DE PUBLICACIONES
          </div>
          <h1 style={{ margin: '0 0 8px', fontSize: '26px', fontWeight: 800 }}>
            Verificación Oficial de Autenticidad de Certificados
          </h1>
          <p style={{ margin: 0, fontSize: '14px', opacity: 0.9, maxWidth: '580px', marginInline: 'auto' }}>
            Sistema público de validación en línea para certificaciones y avales bibliográficos (Modelo de Medición Minciencias).
          </p>
        </div>

        {/* Search Card */}
        <div style={{
          background: 'white', borderRadius: '18px', padding: '22px 24px',
          boxShadow: '0 14px 38px rgba(15, 23, 42, 0.12)', marginBottom: '22px',
        }}>
          <form onSubmit={handleSubmit} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: '240px', position: 'relative' }}>
              <Search size={18} color="#64748B" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Ingresa el código QR (ej. USB-2026-A8F4K2) o consecutivo..."
                style={{
                  width: '100%', padding: '12px 14px 12px 42px',
                  borderRadius: '12px', border: '1.5px solid #CBD5E1',
                  fontSize: '14px', fontWeight: 600, color: '#0F172A', outline: 'none',
                }}
              />
            </div>
            <button
              type="submit"
              disabled={loading || !query.trim()}
              style={{
                padding: '12px 24px', borderRadius: '12px', border: 'none',
                background: '#09843B', color: 'white', fontWeight: 700, fontSize: '14px',
                cursor: loading ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', gap: '8px',
              }}
            >
              {loading ? <Loader2 size={16} /> : <ShieldCheck size={17} />}
              Verificar Certificado
            </button>
          </form>
        </div>

        {/* Verification Result */}
        {loading && (
          <div style={{
            background: 'white', borderRadius: '18px', padding: '48px 24px',
            textAlign: 'center', boxShadow: '0 8px 24px rgba(0,0,0,0.06)',
          }}>
            <Loader2 size={34} color="#09843B" style={{ margin: '0 auto 12px' }} />
            <p style={{ margin: 0, color: '#475569', fontWeight: 600 }}>Consultando registro oficial en tiempo real...</p>
          </div>
        )}

        {!loading && searchedOnce && errorMsg && (
          <div style={{
            background: 'white', borderRadius: '18px', padding: '32px 28px',
            border: '2px solid #FECACA', boxShadow: '0 8px 24px rgba(0,0,0,0.06)', textAlign: 'center',
          }}>
            <div style={{
              width: '60px', height: '60px', borderRadius: '50%', background: '#FEF2F2',
              display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px',
            }}>
              <ShieldAlert size={32} color="#DC2626" />
            </div>
            <h2 style={{ margin: '0 0 8px', fontSize: '20px', fontWeight: 800, color: '#991B1B' }}>
              Certificado No Encontrado o Código Inválido
            </h2>
            <p style={{ margin: 0, fontSize: '14px', color: '#64748B', maxWidth: '500px', marginInline: 'auto' }}>
              {errorMsg}
            </p>
          </div>
        )}

        {!loading && cert && (
          <div style={{
            background: 'white', borderRadius: '20px', overflow: 'hidden',
            border: cert.isOfficiallySigned ? '2px solid #22C55E' : '2px solid #F59E0B',
            boxShadow: '0 16px 40px rgba(15, 23, 42, 0.1)',
          }}>
            {/* Status Banner */}
            <div style={{
              padding: '24px 28px',
              background: cert.isOfficiallySigned
                ? 'linear-gradient(135deg, #ECFDF5, #D1FAE5)'
                : 'linear-gradient(135deg, #FFFBEB, #FEF3C7)',
              borderBottom: cert.isOfficiallySigned ? '1px solid #A7F3D0' : '1px solid #FDE68A',
              display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap',
            }}>
              <div style={{
                width: '56px', height: '56px', borderRadius: '16px',
                background: cert.isOfficiallySigned ? '#059669' : '#D97706',
                color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              }}>
                {cert.isOfficiallySigned ? <ShieldCheck size={32} /> : <Clock size={30} />}
              </div>
              <div style={{ flex: 1, minWidth: '220px' }}>
                <div style={{
                  fontSize: '11px', fontWeight: 800, letterSpacing: '0.6px', textTransform: 'uppercase',
                  color: cert.isOfficiallySigned ? '#047857' : '#B45309',
                }}>
                  {cert.isOfficiallySigned ? 'DOCUMENTO OFICIAL AUTÉNTICO Y VIGENTE' : 'EXPEDIENTE EN TRÁMITE DE FIRMA INSTITUCIONAL'}
                </div>
                <h2 style={{ margin: '4px 0 2px', fontSize: '20px', fontWeight: 800, color: '#0F172A' }}>
                  {cert.productTitle}
                </h2>
                <div style={{ fontSize: '13px', color: '#475569' }}>
                  {cert.certificateLabel}
                </div>
              </div>
              {cert.hasSignedPdf && cert.signedFileUrl && (
                <a
                  href={cert.signedFileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: '8px',
                    padding: '10px 18px', borderRadius: '12px',
                    background: '#059669', color: 'white', textDecoration: 'none',
                    fontSize: '13px', fontWeight: 700, boxShadow: '0 4px 12px rgba(5,150,105,0.25)',
                  }}
                >
                  <FileCheck2 size={16} /> Ver PDF Oficial Firmado <ExternalLink size={13} />
                </a>
              )}
            </div>

            {/* Metadata Grid */}
            <div style={{ padding: '26px 28px', display: 'grid', gap: '18px' }}>
              <div style={{
                display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px',
                background: '#F8FAFC', padding: '16px', borderRadius: '14px', border: '1px solid #E2E8F0',
              }}>
                <div>
                  <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Hash size={12} /> CONSECUTIVO OFICIAL
                  </div>
                  <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A', marginTop: '2px' }}>
                    {cert.consecutiveNumber}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>CÓDIGO QR DE VERIFICACIÓN</div>
                  <div style={{ fontSize: '15px', fontWeight: 800, color: '#09843B', fontFamily: 'monospace', marginTop: '2px' }}>
                    {cert.verificationCode}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Calendar size={12} /> FECHA DE REGISTRO / EXPEDICIÓN
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 700, color: '#0F172A', marginTop: '2px' }}>
                    {cert.issueDate
                      ? new Date(
                          /^\d{4}-\d{2}-\d{2}$/.test(String(cert.issueDate))
                            ? `${cert.issueDate}T12:00:00`
                            : cert.issueDate
                        ).toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' })
                      : 'Registrado'}
                  </div>
                </div>
              </div>

              <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: '12px' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <BookOpen size={13} /> Obra / Producto Certificado
                </div>
                <div style={{ fontSize: '17px', fontWeight: 700, color: '#0F172A', lineHeight: 1.45 }}>
                  {cert.titleReference}
                </div>
                {cert.bookContainerTitle && (
                  <div style={{ fontSize: '13px', color: '#475569', marginTop: '4px' }}>
                    <strong>Libro contenedor:</strong> {cert.bookContainerTitle}
                  </div>
                )}
                {cert.bongaUrl && (
                  <div style={{ marginTop: '10px' }}>
                    <a
                      href={cert.bongaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '7px',
                        padding: '7px 14px',
                        borderRadius: '10px',
                        background: '#F0FDF4',
                        border: '1.5px solid #86EFAC',
                        color: '#15803D',
                        fontSize: '12.5px',
                        fontWeight: 800,
                        textDecoration: 'none',
                      }}
                    >
                      📚 Consultar Obra en Repositorio Institucional Bonga <ExternalLink size={13} />
                    </a>
                  </div>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <User size={13} /> Autor(es) / Investigador(a)
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#1E293B' }}>
                    {cert.authors}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <Building2 size={13} /> Modalidad y Sello Editorial
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#1E293B' }}>
                    {cert.editorial}
                    <span style={{
                      marginLeft: '8px', padding: '2px 8px', borderRadius: '8px', fontSize: '11px', fontWeight: 700,
                      background: cert.originType === 'interno' ? '#DCFCE7' : '#FFEDD5',
                      color: cert.originType === 'interno' ? '#166534' : '#9A3412',
                    }}>
                      {cert.originType === 'interno' ? 'Sello Unisimón' : 'Editorial Externa Avalada'}
                    </span>
                  </div>
                </div>
              </div>

              {(cert.isbnOrIssn || cert.publicationYear) && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
                  {cert.isbnOrIssn && (
                    <div>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', marginBottom: '4px' }}>
                        Registro ISBN / ISSN / Depósito Legal
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: 700, color: '#0F172A' }}>{cert.isbnOrIssn}</div>
                    </div>
                  )}
                  {cert.publicationYear && (
                    <div>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', marginBottom: '4px' }}>
                        Año / Período de Publicación
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: 700, color: '#0F172A' }}>{cert.publicationYear}</div>
                    </div>
                  )}
                </div>
              )}

              <div style={{
                marginTop: '6px', padding: '16px 18px', borderRadius: '14px',
                background: '#F0FDF4', border: '1px solid #BBF7D0',
              }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase', marginBottom: '2px' }}>
                  Autoridad Institucional Certificadora
                </div>
                <div style={{ fontSize: '15px', fontWeight: 800, color: '#14532D' }}>{cert.signerName}</div>
                <div style={{ fontSize: '13px', color: '#15803D' }}>{cert.signerRole}</div>
              </div>
            </div>
          </div>
        )}

        <div style={{ textAlign: 'center', marginTop: '28px', fontSize: '13px', color: '#64748B' }}>
          ¿Eres docente o investigador Unisimón?{' '}
          <Link href="/solicitar-certificado" style={{ color: '#09843B', fontWeight: 700, textDecoration: 'none' }}>
            Solicitar un certificado bibliográfico aquí →
          </Link>
        </div>
      </div>
    </div>
  );
}
