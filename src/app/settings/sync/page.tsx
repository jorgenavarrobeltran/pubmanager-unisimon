'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import { ArrowLeft, RefreshCw, Upload, ExternalLink, CheckCircle2, Database } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

export default function DataSyncHubPage() {
  const { profile } = useAuth();
  const [hub, setHub] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const camlibroInputRef = useRef<HTMLInputElement | null>(null);
  const scimagoInputRef = useRef<HTMLInputElement | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/live-sync?action=sync-hub-status', { cache: 'no-store' });
      if (res.ok) {
        setHub(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const runSyncAction = async (key: string, action: string, label: string) => {
    try {
      setBusyKey(key);
      setBanner(null);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (res.ok) {
        if (action === 'sync-all-live-apis') {
          setBanner(
            `✅ Sincronización maestra completada: Scopus (${Number(data.scopusDocs || 0).toLocaleString('es-CO')} docs), ${data.journalsProcessed} revistas (OJS + Scopus + Google Scholar), Bonga (${data.bongaNewBooks} nuevos / ${data.bongaUpdatedBooks} actualizados) y Scienti (${data.scientiGroups} grupos).`
          );
        } else {
          setBanner(`✅ ${label} sincronizado correctamente.`);
        }
        await loadStatus();
      } else {
        setBanner(`⚠️ Error en ${label}: ${data.error || 'Intente nuevamente'}`);
      }
    } catch {
      setBanner(`⚠️ Error de red al sincronizar ${label}.`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleUploadCsv = async (source: 'camlibro' | 'scimago', file: File) => {
    try {
      setBusyKey(source);
      setBanner(null);
      const fd = new FormData();
      fd.append('source', source);
      fd.append('file', file);
      const res = await fetch('/api/live-sync', { method: 'POST', body: fd });
      const data = await res.json();
      if (res.ok) {
        if (source === 'camlibro') {
          setBanner(
            `✅ Cámara Colombiana del Libro actualizada (${Number(data.totalRecords).toLocaleString('es-CO')} ISBNs): ${data.directIsbnMatches} coincidencias directas, ${data.siblingPairedCount} pares ISBN Impreso ↔ Digital vinculados por título y ${data.enrichedBooksCount} libros enriquecidos.`
          );
        } else {
          setBanner(
            `✅ Catálogo Mundial SCImago ${data.scimagoYear} actualizado (${Number(data.totalScimagoJournals).toLocaleString('es-CO')} revistas) y cuartiles sincronizados.`
          );
        }
        await loadStatus();
      } else {
        setBanner(`⚠️ Error procesando CSV: ${data.error || 'Archivo inválido'}`);
      }
    } catch {
      setBanner('⚠️ Error de red subiendo el archivo CSV.');
    } finally {
      setBusyKey(null);
      if (camlibroInputRef.current) camlibroInputRef.current.value = '';
      if (scimagoInputRef.current) scimagoInputRef.current.value = '';
    }
  };

  const fmtDate = (iso?: string | null) => {
    if (!iso) return 'Sin registro previo';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
  };

  if (profile && profile.role !== 'admin') {
    return (
      <div className="page-content">
        <p style={{ color: 'var(--error)' }}>Solo el perfil Administrador puede gestionar los conectores maestros.</p>
      </div>
    );
  }

  const c = hub?.connectors || {};

  return (
    <div className="page-container">
      <div
        style={{
          background: 'linear-gradient(135deg, #04391B 0%, #09843B 48%, #0E7490 100%)',
          borderRadius: '20px',
          padding: '26px 32px',
          color: 'white',
          marginBottom: '22px',
          boxShadow: '0 14px 34px -10px rgba(6, 78, 36, 0.38)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '20px',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div style={{ zIndex: 1, maxWidth: '660px' }}>
          <Link
            href="/settings"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'rgba(255,255,255,0.16)',
              padding: '5px 13px',
              borderRadius: '30px',
              fontSize: '11.5px',
              fontWeight: 700,
              color: 'white',
              textDecoration: 'none',
              marginBottom: '12px',
              border: '1px solid rgba(255,255,255,0.26)',
            }}
          >
            <ArrowLeft size={14} /> VOLVER A CONFIGURACIÓN GENERAL
          </Link>
          <h1 style={{ fontSize: '28px', fontWeight: 800, margin: '0 0 6px 0', lineHeight: 1.2 }}>
            Centro de Sincronización de Bases de Datos
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.5 }}>
            Panel maestro para actualizar las 5 fuentes conectadas por API (Scopus, Google Scholar, OJS, Bonga y Scienti) y las 2 bases oficiales anuales por archivo CSV.
          </p>
        </div>

        <button
          type="button"
          onClick={() => runSyncAction('all', 'sync-all-live-apis', 'Todas las APIs en vivo')}
          disabled={busyKey !== null}
          style={{
            zIndex: 1,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '11px 18px',
            borderRadius: '11px',
            border: 'none',
            background: 'white',
            color: '#065F46',
            fontSize: '13px',
            fontWeight: 800,
            cursor: 'pointer',
            boxShadow: '0 6px 18px rgba(0,0,0,0.14)',
          }}
        >
          <RefreshCw size={16} className={busyKey === 'all' ? 'spin' : ''} />
          {busyKey === 'all' ? 'Sincronizando las 5 APIs...' : 'Sincronizar todas las APIs en 1 clic'}
        </button>
      </div>

      <div>
        {banner && (
          <div
            style={{
              marginBottom: '20px',
              padding: '13px 18px',
              borderRadius: '12px',
              background: banner.startsWith('✅') ? '#ECFDF5' : '#FFFBEB',
              border: `1px solid ${banner.startsWith('✅') ? '#A7F3D0' : '#FDE68A'}`,
              color: banner.startsWith('✅') ? '#065F46' : '#92400E',
              fontSize: '13.5px',
              fontWeight: 700,
            }}
          >
            {banner}
          </div>
        )}

        {loading ? (
          <p style={{ color: 'var(--gray-500)' }}>Consultando estado de los 7 conectores en Supabase...</p>
        ) : (
          <>
            {/* SECCIÓN 1: 5 CONECTORES EN VIVO */}
            <h3 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--gray-800)', marginBottom: '12px' }}>
              ⚡ 1. Conectores en Vivo por API / Red (5 fuentes)
            </h3>
            <div className="cards-grid mb-6">
              {/* 1. Elsevier Scopus */}
              <div className="card">
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div className="flex items-center justify-between">
                    <span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <CheckCircle2 size={12} /> Caché auto 12 h
                    </span>
                    <span style={{ fontSize: '11.5px', color: 'var(--gray-400)' }}>{fmtDate(c.scopus?.updatedAt)}</span>
                  </div>
                  <h4 style={{ fontSize: '15.5px', fontWeight: 700, margin: 0 }}>🔬 Elsevier Scopus API</h4>
                  <p style={{ fontSize: '12.5px', color: 'var(--gray-600)', margin: 0 }}>
                    Producción institucional Unisimón (<code>AF-ID</code>), CiteScore / Tracker y validación de DOIs.
                  </p>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--primary)' }}>
                    {Number(c.scopus?.totalDocs || 0).toLocaleString('es-CO')} documentos totales ·{' '}
                    {Number(c.scopus?.currentYearDocs || 0).toLocaleString('es-CO')} en {new Date().getFullYear()}
                  </div>
                  <div style={{ marginTop: 'auto', paddingTop: '6px' }}>
                    <button
                      className="btn btn-secondary btn-sm"
                      disabled={busyKey !== null}
                      onClick={() => runSyncAction('scopus', 'scopus-benchmark', 'Elsevier Scopus')}
                    >
                      <RefreshCw size={14} /> {busyKey === 'scopus' ? 'Actualizando...' : 'Actualizar Scopus ahora'}
                    </button>
                  </div>
                </div>
              </div>

              {/* 2. Google Scholar */}
              <div className="card">
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div className="flex items-center justify-between">
                    <span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <CheckCircle2 size={12} /> Caché auto 12 h
                    </span>
                    <span style={{ fontSize: '11.5px', color: 'var(--gray-400)' }}>{fmtDate(c.googleScholar?.updatedAt)}</span>
                  </div>
                  <h4 style={{ fontSize: '15.5px', fontWeight: 700, margin: 0 }}>🎓 Google Scholar Citations</h4>
                  <p style={{ fontSize: '12.5px', color: 'var(--gray-600)', margin: 0 }}>
                    Índice h Total, Índice h5 (Publindex), Índice i10 e histórico anual de citas de las 5 revistas.
                  </p>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#1967D2' }}>
                    {c.googleScholar?.journalsCount || 0} perfiles oficiales sincronizados (
                    {c.googleScholar?.providerMode === 'serpapi' ? 'SerpApi' : 'Perfil público directo'})
                  </div>
                  <div style={{ marginTop: 'auto', paddingTop: '6px' }}>
                    <button
                      className="btn btn-secondary btn-sm"
                      disabled={busyKey !== null}
                      onClick={() => runSyncAction('scholar', 'sync-google-scholar', 'Google Scholar')}
                    >
                      <RefreshCw size={14} /> {busyKey === 'scholar' ? 'Actualizando...' : 'Actualizar Scholar ahora'}
                    </button>
                  </div>
                </div>
              </div>

              {/* 3. OJS + Crossref + Serial Scopus */}
              <div className="card">
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div className="flex items-center justify-between">
                    <span className="badge badge-info">API OJS v1 + Crossref</span>
                    <span style={{ fontSize: '11.5px', color: 'var(--gray-400)' }}>{fmtDate(c.ojs?.updatedAt)}</span>
                  </div>
                  <h4 style={{ fontSize: '15.5px', fontWeight: 700, margin: 0 }}>📰 Revistas OJS Unisimón</h4>
                  <p style={{ fontSize: '12.5px', color: 'var(--gray-600)', margin: 0 }}>
                    Artículos nuevos publicados, envíos en revisión/rechazados, descargas PDF, SJR y cuartiles.
                  </p>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--primary)' }}>
                    {c.ojs?.journalsSynced || 5} revistas OJS · {Number(c.ojs?.totalArticles || 0).toLocaleString('es-CO')} artículos
                  </div>
                  <div style={{ marginTop: 'auto', paddingTop: '6px' }}>
                    <button
                      className="btn btn-secondary btn-sm"
                      disabled={busyKey !== null}
                      onClick={() => runSyncAction('journals', 'sync-unisimon-journals', 'OJS + Scopus + Scholar')}
                    >
                      <RefreshCw size={14} /> {busyKey === 'journals' ? 'Sincronizando...' : 'Sincronizar Revistas / OJS'}
                    </button>
                  </div>
                </div>
              </div>

              {/* 4. Repositorio Bonga */}
              <div className="card">
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div className="flex items-center justify-between">
                    <span className="badge badge-info">API REST DSpace 7.6</span>
                    <span style={{ fontSize: '11.5px', color: 'var(--gray-400)' }}>bonga.unisimon.edu.co</span>
                  </div>
                  <h4 style={{ fontSize: '15.5px', fontWeight: 700, margin: 0 }}>📚 Repositorio Institucional Bonga</h4>
                  <p style={{ fontSize: '12.5px', color: 'var(--gray-600)', margin: 0 }}>
                    Importa nuevos libros publicados y completa Handles oficiales (<code>20.500.12442/...</code>).
                  </p>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--primary)' }}>
                    {c.bonga?.totalBooks || 0} libros · {c.bonga?.linkedToBonga || 0} con Handle Bonga ·{' '}
                    {c.bonga?.dualIsbnBooks || 0} con doble ISBN
                  </div>
                  <div style={{ marginTop: 'auto', paddingTop: '6px' }}>
                    <button
                      className="btn btn-secondary btn-sm"
                      disabled={busyKey !== null}
                      onClick={() => runSyncAction('bonga', 'sync-bonga-books', 'Repositorio Bonga')}
                    >
                      <RefreshCw size={14} /> {busyKey === 'bonga' ? 'Sincronizando...' : 'Sincronizar Bonga'}
                    </button>
                  </div>
                </div>
              </div>

              {/* 5. Scienti Minciencias */}
              <div className="card">
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div className="flex items-center justify-between">
                    <span className="badge badge-info">Institución 603</span>
                    <span style={{ fontSize: '11.5px', color: 'var(--gray-400)' }}>{fmtDate(c.scienti?.updatedAt)}</span>
                  </div>
                  <h4 style={{ fontSize: '15.5px', fontWeight: 700, margin: 0 }}>🏛️ Scienti / GrupLAC Minciencias</h4>
                  <p style={{ fontSize: '12.5px', color: 'var(--gray-600)', margin: 0 }}>
                    Grupos avalados Unisimón, categorización vigente (A1, A, B, C), líderes y correos institucionales.
                  </p>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--primary)' }}>
                    {c.scienti?.groupsCount || 46} grupos de investigación sincronizados
                  </div>
                  <div style={{ marginTop: 'auto', paddingTop: '6px' }}>
                    <button
                      className="btn btn-secondary btn-sm"
                      disabled={busyKey !== null}
                      onClick={() => runSyncAction('scienti', 'sync-scienti-groups', 'Scienti Minciencias')}
                    >
                      <RefreshCw size={14} /> {busyKey === 'scienti' ? 'Sincronizando...' : 'Sincronizar Scienti'}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* SECCIÓN 2: 2 BASES OFICIALES POR ARCHIVO CSV */}
            <h3 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--gray-800)', marginBottom: '12px', marginTop: '8px' }}>
              📂 2. Bases Oficiales por Archivo CSV Descargable (2 fuentes)
            </h3>
            <div className="cards-grid">
              {/* 6. Cámara Colombiana del Libro */}
              <div className="card" style={{ borderTop: '3px solid var(--primary)' }}>
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div className="flex items-center justify-between">
                    <span className="badge badge-neutral">Archivo pipe CSV (|)</span>
                    <span style={{ fontSize: '11.5px', color: 'var(--gray-400)' }}>{fmtDate(c.camlibro?.updatedAt)}</span>
                  </div>
                  <h4 style={{ fontSize: '15.5px', fontWeight: 700, margin: 0 }}>
                    📖 Cámara Colombiana del Libro (<code>Libros ISBN.csv</code>)
                  </h4>
                  <p style={{ fontSize: '12.5px', color: 'var(--gray-600)', margin: 0 }}>
                    Cruza los ISBN impresos y digitales registrados por la editorial, enriquece metadatos técnicos y
                    enlaza automáticamente pares <strong>ISBN Impreso ↔ ISBN Digital</strong> por título exacto.
                  </p>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--primary)' }}>
                    {Number(c.camlibro?.totalRecords || 0).toLocaleString('es-CO')} ISBNs cargados ·{' '}
                    {c.camlibro?.directIsbnMatches || 0} directos · {c.camlibro?.siblingPairedCount || 0} pares
                    hermanos enlazados
                  </div>
                  <div className="flex gap-2" style={{ marginTop: 'auto', paddingTop: '8px', flexWrap: 'wrap' }}>
                    <input
                      ref={camlibroInputRef}
                      type="file"
                      accept=".csv,.txt"
                      style={{ display: 'none' }}
                      onChange={(e) => e.target.files?.[0] && handleUploadCsv('camlibro', e.target.files[0])}
                    />
                    <button
                      className="btn btn-primary btn-sm"
                      disabled={busyKey !== null}
                      onClick={() => camlibroInputRef.current?.click()}
                    >
                      <Upload size={14} />{' '}
                      {busyKey === 'camlibro' ? 'Procesando ISBNs...' : 'Subir Libros ISBN.csv'}
                    </button>
                    <a
                      href="https://camlibro.com.co"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary btn-sm"
                    >
                      Portal Cámara del Libro <ExternalLink size={13} />
                    </a>
                  </div>
                </div>
              </div>

              {/* 7. Catálogo Mundial SCImago */}
              <div className="card" style={{ borderTop: '3px solid #F57C00' }}>
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div className="flex items-center justify-between">
                    <span className={`badge ${c.scimago?.status === 'up_to_date' ? 'badge-success' : 'badge-warning'}`}>
                      Edición {c.scimago?.year || '—'}
                    </span>
                    <span style={{ fontSize: '11.5px', color: 'var(--gray-400)' }}>{fmtDate(c.scimago?.updatedAt)}</span>
                  </div>
                  <h4 style={{ fontSize: '15.5px', fontWeight: 700, margin: 0 }}>
                    🌍 Catálogo Mundial SCImago (<code>scimagojr.csv</code>)
                  </h4>
                  <p style={{ fontSize: '12.5px', color: 'var(--gray-600)', margin: 0 }}>
                    Índice mundial de cuartiles SJR (Q1–Q4) para evaluar APC, detector de revistas depredadoras y
                    revistas institucionales. Se actualiza 1 vez al año ({c.scimago?.nextExpectedWindow || 'Mayo – Junio'}).
                  </p>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#E65100' }}>
                    {Number(c.scimago?.totalJournals || 0).toLocaleString('es-CO')} revistas indexadas en la nube
                  </div>
                  <div className="flex gap-2" style={{ marginTop: 'auto', paddingTop: '8px', flexWrap: 'wrap' }}>
                    <input
                      ref={scimagoInputRef}
                      type="file"
                      accept=".csv"
                      style={{ display: 'none' }}
                      onChange={(e) => e.target.files?.[0] && handleUploadCsv('scimago', e.target.files[0])}
                    />
                    <button
                      className="btn btn-primary btn-sm"
                      style={{ background: '#E65100', borderColor: '#E65100' }}
                      disabled={busyKey !== null}
                      onClick={() => scimagoInputRef.current?.click()}
                    >
                      <Upload size={14} /> {busyKey === 'scimago' ? 'Indexando SCImago...' : 'Subir CSV Anual SCImago'}
                    </button>
                    <a
                      href={c.scimago?.downloadUrl || 'https://www.scimagojr.com/journalrank.php'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary btn-sm"
                    >
                      Descargar en SCImago <ExternalLink size={13} />
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
