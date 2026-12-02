'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { BookOpen, Plus, Search, Trash2, BarChart3, LayoutGrid, TrendingUp, RefreshCw, Upload, AlertTriangle, CheckCircle2, ExternalLink, Target, ShieldCheck } from 'lucide-react';
import JournalForm from '@/components/JournalForm';
import IndexationTimeline from '@/components/IndexationTimeline';
import MetricsTimeline from '@/components/MetricsTimeline';
import JournalQuartilePredictor from '@/components/JournalQuartilePredictor';
import PeerBankAndEndogamyPanel from '@/components/PeerBankAndEndogamyPanel';
import { JournalProvider, useJournals } from '@/contexts/JournalContext';
import { useJournalsBoard } from '@/hooks/journals/useJournalsBoard';
import { useAuth } from '@/contexts/AuthContext';

function JournalsPageContent() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const isEditorJefe = profile?.role === 'editor_jefe';
  const board = useJournalsBoard();
  const [filter, setFilter] = useState<'all' | 'cientifica' | 'academica'>('all');
  const [view, setView] = useState<'cards' | 'timeline' | 'metrics' | 'predictor' | 'peer_endogamy'>('cards');
  const [timelineTab, setTimelineTab] = useState<'publindex' | 'scopus'>('publindex');
  const [syncingOjs, setSyncingOjs] = useState(false);
  const [uploadingScimago, setUploadingScimago] = useState(false);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);
  const [scimagoStatus, setScimagoStatus] = useState<any | null>(null);
  const [scholarMap, setScholarMap] = useState<Record<string, any>>({});
  const scimagoFileRef = useRef<HTMLInputElement | null>(null);

  const canSyncJournals =
    profile?.role === 'admin' ||
    profile?.role === 'admin_ojs' ||
    profile?.role === 'director' ||
    profile?.role === 'editor_revista' ||
    profile?.role === 'editor_jefe';

  useEffect(() => {
    fetch('/api/live-sync?action=scimago-status', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setScimagoStatus(d); })
      .catch(() => {});

    fetch('/api/live-sync?action=google-scholar-metrics', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.journals) setScholarMap(d.journals); })
      .catch(() => {});
  }, [syncBanner]);

  const handleUploadScimagoCsv = async (file: File) => {
    try {
      setUploadingScimago(true);
      setSyncBanner(null);
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/live-sync', { method: 'POST', body: fd });
      const data = await res.json();
      if (res.ok) {
        setSyncBanner(
          `✅ Catálogo Mundial SCImago ${data.scimagoYear} actualizado en la nube (${Number(data.totalScimagoJournals).toLocaleString('es-CO')} revistas) y cuartiles SJR sincronizados en Revistas Unisimón.`
        );
        await board.loadJournals();
      } else {
        setSyncBanner(`⚠️ Error procesando CSV de SCImago: ${data.error || 'Formato inválido'}`);
      }
    } catch {
      setSyncBanner('⚠️ Error de red al subir el CSV de SCImago.');
    } finally {
      setUploadingScimago(false);
      if (scimagoFileRef.current) scimagoFileRef.current.value = '';
    }
  };

  const handleSyncLiveJournals = async () => {
    try {
      setSyncingOjs(true);
      setSyncBanner(null);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync-unisimon-journals' }),
      });
      const data = await res.json();
      if (res.ok) {
        setSyncBanner(
          `✅ Sincronización completada (${data.journalsProcessed} revistas): Índice h y h5 (Google Scholar), CiteScore / Tracker 2026, SJR y ${data.totalNewArticles} artículos nuevos importados desde OJS / Crossref.`
        );
        await board.loadJournals();
      } else {
        setSyncBanner(`⚠️ Error al sincronizar: ${data.error || 'Intente nuevamente'}`);
      }
    } catch {
      setSyncBanner('⚠️ Error de red al sincronizar revistas.');
    } finally {
      setSyncingOjs(false);
    }
  };

  const filtered = board.filteredJournals.filter(j => {
    if (isEditorJefe && profile?.journal_id && j.id !== profile.journal_id) return false;
    if (filter !== 'all' && j.type !== filter) return false;
    return true;
  });

  const scientificCount = board.journals.filter(j => j.type === 'cientifica').length;
  const academicCount = board.journals.filter(j => j.type === 'academica').length;
  const kpiJournals = filtered;
  const scopusCount = kpiJournals.filter(j => j.scopus_quartile).length;
  const publindexCount = kpiJournals.filter(j => j.publindex_category).length;

  const totalScholarCitations = kpiJournals.reduce(
    (acc, j) => acc + (Number(scholarMap?.[j.id]?.citationsTotal) || 0),
    0
  );
  const topScholarJournal = kpiJournals.reduce<{ name: string; h: number; h5: number }>(
    (best, j) => {
      const h = Number(scholarMap[j.id]?.hIndexTotal || j.h_index || 0);
      const h5 = Number(scholarMap[j.id]?.hIndexRecent || 0);
      if (h > best.h) return { name: j.name, h, h5 };
      return best;
    },
    { name: '—', h: 0, h5: 0 }
  );
  const scimagoTotalCount = Number(scimagoStatus?.totalJournals || 32193);

  if (board.isListLoading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '72vh' }}>
        <div style={{ textAlign: 'center', color: 'var(--gray-500)' }}>
          <RefreshCw size={30} color="#09843B" className="spin" style={{ margin: '0 auto 12px' }} />
          <div style={{ fontWeight: 800, fontSize: '15px', color: 'var(--gray-900)' }}>
            Cargando Portal de Revistas Científicas Unisimón...
          </div>
        </div>
      </div>
    );
  }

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
          <BookOpen size={265} />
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
            <BookOpen size={14} /> PORTAL DE PUBLICACIONES SERIADAS OJS · SCOPUS & PUBLINDEX
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            Revistas Científicas Universidad Simón Bolívar
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            {isEditorJefe
              ? 'Gestión editorial, seguimiento de métricas de citación y control de pares evaluadores de tu revista asignada.'
              : 'Seguimiento en tiempo real de cuartiles SCImago SJR, CiteScore Tracker, índice h y h5 en Google Scholar, predictor de ascenso de cuartil y control preventivo de endogamia editorial.'}
          </p>
        </div>

        {/* Tarjeta Coordinación OJS */}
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
            SB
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
                ADMINISTRACIÓN OJS (5 REVISTAS)
              </span>
            </div>
            <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#FFFFFF' }}>
              Sharon Andrea Benítez Ayala
            </div>
            <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.86)' }}>
              Administradora OJS · 5 Coeditores Ejecutivos
            </div>
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.72)', marginTop: '2px' }}>
              sharon.benitez@unisimon.edu.co
            </div>
          </div>
        </div>
      </div>

      {/* ─── PESTAÑAS SEGMENTADAS + ACCIONES OPERATIVAS ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginBottom: '18px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
          {[
            { id: 'cards', label: `Revistas (${filtered.length})`, icon: LayoutGrid },
            { id: 'timeline', label: 'Histórico Indexación', icon: BarChart3 },
            { id: 'metrics', label: 'Evolución Métricas', icon: TrendingUp },
            { id: 'predictor', label: 'Predictor Cuartil', icon: Target },
            { id: 'peer_endogamy', label: 'Pares y Endogamia', icon: ShieldCheck },
          ].map((t) => {
            const Icon = t.icon;
            const active = view === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setView(t.id as typeof view)}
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

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {canSyncJournals && (
            <>
              <input
                ref={scimagoFileRef}
                type="file"
                accept=".csv"
                style={{ display: 'none' }}
                onChange={(e) => e.target.files?.[0] && handleUploadScimagoCsv(e.target.files[0])}
              />
              <button
                type="button"
                onClick={() => scimagoFileRef.current?.click()}
                disabled={uploadingScimago}
                title="Sube el CSV anual oficial descargado de scimagojr.com (actualiza los cuartiles SJR de las ~32.000 revistas en toda la app)"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8.5px 13px',
                  borderRadius: '10px',
                  border: '1px solid #CBD5E1',
                  background: 'white',
                  color: '#0F172A',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Upload size={15} color="#475569" />
                {uploadingScimago ? 'Indexando SCImago...' : 'CSV Anual SCImago'}
              </button>
              <button
                type="button"
                onClick={handleSyncLiveJournals}
                disabled={syncingOjs}
                title="Sincroniza en vivo Índice h y h5 (Google Scholar), cuartiles SCImago, CiteScore, SJR multianual y artículos nuevos de OJS / Crossref"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8.5px 13px',
                  borderRadius: '10px',
                  border: '1px solid #CBD5E1',
                  background: 'white',
                  color: '#0F172A',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <RefreshCw size={15} color="#09843B" className={syncingOjs ? 'spin' : ''} />
                {syncingOjs ? 'Sincronizando...' : 'Sincronizar OJS + Scopus + Scholar'}
              </button>
            </>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={board.handleOpenCreate}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 15px',
                borderRadius: '10px',
                border: 'none',
                background: '#09843B',
                color: 'white',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(9,132,59,0.22)',
              }}
            >
              <Plus size={16} /> Nueva Revista
            </button>
          )}
        </div>
      </div>

      {/* ─── FRANJA EJECUTIVA DE 5 KPIs DE REVISTAS CIENTÍFICAS ─── */}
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
          <div style={{ padding: '14px 16px', background: '#F8FAFC', borderRadius: '12px', borderLeft: '4px solid #0F172A' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              {filtered.length !== board.journals.length ? 'Revistas Filtradas' : 'Revistas Científicas OJS'}
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#0F172A', marginTop: '4px', lineHeight: 1.1 }}>
              {filtered.length}
            </div>
            <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '5px', fontWeight: 600 }}>
              {publindexCount} categorizadas vigentes en Publindex
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Indexadas en Scopus
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#09843B', marginTop: '4px', lineHeight: 1.1 }}>
              {scopusCount}{' '}
              <span style={{ fontSize: '13.5px', fontWeight: 800, color: '#15803D' }}>
                ({filtered.length > 0 ? Math.round((scopusCount / filtered.length) * 100) : 0}%)
              </span>
            </div>
            <div style={{ fontSize: '11.5px', color: '#166534', marginTop: '5px', fontWeight: 600 }}>
              Justicia Q2 · Educ. Q3 · Psicogente Q4
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#EEF2FF', borderRadius: '12px', borderLeft: '4px solid #4F46E5' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Citas Google Scholar
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#4338CA', marginTop: '4px', lineHeight: 1.1 }}>
              {totalScholarCitations > 0 ? totalScholarCitations.toLocaleString('es-CO') : '—'}
            </div>
            <div style={{ fontSize: '11.5px', color: '#4338CA', marginTop: '5px', fontWeight: 600 }}>
              Impacto citacional acumulado OJS
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#ECFEFF', borderRadius: '12px', borderLeft: '4px solid #0891B2' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Mayor Índice h Scholar
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#0E7490', marginTop: '4px', lineHeight: 1.1 }}>
              {topScholarJournal.h > 0 ? `h ${topScholarJournal.h}` : '—'}
            </div>
            <div style={{ fontSize: '11.5px', color: '#155E75', marginTop: '5px', fontWeight: 600 }}>
              {topScholarJournal.h > 0
                ? `${topScholarJournal.name} (h5: ${topScholarJournal.h5})`
                : 'Visibilidad regional académica'}
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Catálogo Mundial SCImago
            </div>
            <div style={{ fontSize: '24px', fontWeight: 900, color: '#C2410C', marginTop: '4px', lineHeight: 1.1 }}>
              {scimagoTotalCount.toLocaleString('es-CO')}
            </div>
            <div style={{ fontSize: '11.5px', color: '#9A3412', marginTop: '5px', fontWeight: 600 }}>
              {scimagoStatus?.status === 'up_to_date'
                ? `Al día · Corte: ${scimagoStatus?.nextExpectedWindow || 'Mayo 2027'}`
                : 'Pendiente actualización anual CSV'}
            </div>
          </div>
        </div>
      </div>

      <div>
        {scimagoStatus && scimagoStatus.status !== 'up_to_date' && (
          <div
            style={{
              marginBottom: '16px',
              padding: '14px 18px',
              borderRadius: '12px',
              background: scimagoStatus.severity === 'critical' ? '#FEF2F2' : '#FFFBEB',
              border: `1px solid ${scimagoStatus.severity === 'critical' ? '#FECACA' : '#FDE68A'}`,
              color: scimagoStatus.severity === 'critical' ? '#991B1B' : '#92400E',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', maxWidth: '780px' }}>
              <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <div style={{ fontWeight: 800, fontSize: '13.5px' }}>{scimagoStatus.title}</div>
                <div style={{ fontSize: '12.5px', marginTop: '2px' }}>{scimagoStatus.message}</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <a
                href={scimagoStatus.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
              >
                1. Descargar en SCImago <ExternalLink size={13} />
              </a>
              {canSyncJournals && (
                <button className="btn btn-primary btn-sm" onClick={() => scimagoFileRef.current?.click()}>
                  <Upload size={13} /> 2. Subir CSV Nuevo
                </button>
              )}
            </div>
          </div>
        )}

        {syncBanner && (
          <div
            style={{
              marginBottom: '16px',
              padding: '12px 16px',
              borderRadius: '12px',
              background: syncBanner.startsWith('✅') ? '#ECFDF5' : '#FFFBEB',
              border: `1px solid ${syncBanner.startsWith('✅') ? '#A7F3D0' : '#FDE68A'}`,
              color: syncBanner.startsWith('✅') ? '#065F46' : '#92400E',
              fontSize: '13px',
              fontWeight: 700,
            }}
          >
            {syncBanner}
          </div>
        )}

        {/* Sub-barra contextual limpia según la pestaña activa */}
        {view === 'cards' && (
          <div
            style={{
              background: 'white',
              borderRadius: '16px',
              border: '1px solid var(--gray-200)',
              padding: '14px 18px',
              marginBottom: '18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
              boxShadow: '0 2px 10px rgba(0,0,0,0.02)',
            }}
          >
            <div className="search-bar" style={{ flex: 1, minWidth: '250px', maxWidth: '420px' }}>
              <Search size={17} className="search-icon" />
              <input
                type="text"
                placeholder="Buscar revista por nombre, área o ISSN..."
                value={board.searchTerm}
                onChange={e => board.setSearchTerm(e.target.value)}
              />
            </div>

            {academicCount > 0 ? (
              <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap' }}>
                {(['all', 'cientifica', 'academica'] as const).map(f => {
                  const active = filter === f;
                  const label =
                    f === 'all'
                      ? `Todas (${board.journals.length})`
                      : f === 'cientifica'
                        ? `Científicas (${scientificCount})`
                        : `Académicas (${academicCount})`;
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFilter(f)}
                      style={{
                        padding: '6px 14px',
                        borderRadius: '999px',
                        border: active ? '1.5px solid #09843B' : '1px solid #CBD5E1',
                        background: active ? '#ECFDF5' : 'white',
                        color: active ? '#065F46' : '#475569',
                        fontSize: '12px',
                        fontWeight: active ? 800 : 600,
                        cursor: 'pointer',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#475569', fontWeight: 600 }}>
                <CheckCircle2 size={15} color="#09843B" />
                <span>Acceso Abierto Diamante (OJS) · Sin cobro de APC a autores</span>
              </div>
            )}
          </div>
        )}

        {view === 'timeline' && (
          <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
            {[
              { id: 'publindex', label: '📋 Histórico Publindex (Minciencias)' },
              { id: 'scopus', label: '🔬 Histórico Scopus / SCImago SJR' },
            ].map((item) => {
              const active = timelineTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTimelineTab(item.id as 'publindex' | 'scopus')}
                  style={{
                    padding: '7px 15px',
                    borderRadius: '999px',
                    border: active ? '1.5px solid #09843B' : '1px solid #CBD5E1',
                    background: active ? '#ECFDF5' : 'white',
                    color: active ? '#065F46' : '#475569',
                    fontSize: '12.5px',
                    fontWeight: active ? 800 : 600,
                    cursor: 'pointer',
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Timeline View */}
        {view === 'timeline' && (
          <div className="card mb-6" style={{ borderRadius: '16px', border: '1px solid var(--gray-200)' }}>
            <div className="card-header">
              <h3>
                {timelineTab === 'publindex' ? '📋 Histórico Publindex — Todas las Revistas' : '🔬 Histórico Scopus — Cuartiles por Subject Category'}
              </h3>
            </div>
            <div className="card-body" style={{ padding: '16px' }}>
              <IndexationTimeline indexer={timelineTab} />
            </div>
          </div>
        )}

        {/* Metrics View */}
        {view === 'metrics' && (
          <div className="card mb-6" style={{ borderRadius: '16px', border: '1px solid var(--gray-200)' }}>
            <div className="card-header">
              <h3>📊 Evolución de Métricas — Todas las Revistas</h3>
            </div>
            <div className="card-body" style={{ padding: '16px' }}>
              <MetricsTimeline />
            </div>
          </div>
        )}

        {/* Predictor View */}
        {view === 'predictor' && (
          <div className="mb-6">
            <JournalQuartilePredictor />
          </div>
        )}

        {/* Peer Reviewers Bank & Endogamy Monitor View */}
        {view === 'peer_endogamy' && (
          <div className="mb-6">
            <PeerBankAndEndogamyPanel />
          </div>
        )}

        {/* Journal cards grid */}
        {view === 'cards' && (
          <div className="cards-grid">
            {filtered.map(j => (
              <div
                key={j.id}
                className="journal-card"
                style={{
                  position: 'relative',
                  borderRadius: '16px',
                  border: '1px solid var(--gray-200)',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
                  padding: '20px',
                }}
              >
                <Link href={`/journals/${j.id}`} style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}>
                  <div className="flex items-center gap-3" style={{ marginBottom: '12px' }}>
                    <div style={{
                      width: '46px',
                      height: '46px',
                      borderRadius: '12px',
                      background: j.type === 'cientifica'
                        ? 'linear-gradient(135deg, #ECFDF5, #D1FAE5)'
                        : 'linear-gradient(135deg, #FFF3E0, #FFE0B2)',
                      border: j.type === 'cientifica' ? '1px solid #A7F3D0' : '1px solid #FDE68A',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}>
                      <BookOpen size={22} color={j.type === 'cientifica' ? '#09843B' : '#E65100'} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="journal-name" style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>{j.name}</div>
                      <div className="journal-issn" style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
                        {j.issn_online ? `eISSN: ${j.issn_online}` : ''}
                        {j.issn_print ? ` · Print: ${j.issn_print}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="journal-area" style={{ fontSize: '12.5px', fontWeight: 600, color: '#475569', marginBottom: '12px' }}>
                    {j.area || ''}
                  </div>

                  <div className="journal-badges" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    <span className="badge" style={{ background: '#ECFDF5', color: '#065F46', fontWeight: 700 }}>
                      {j.type === 'cientifica' ? 'Científica OJS' : 'Académica'}
                    </span>
                    {j.scopus_quartile && (
                      <span className={`badge badge-${j.scopus_quartile.toLowerCase()}`} style={{ fontWeight: 800 }}>
                        Scopus {j.scopus_quartile}
                      </span>
                    )}
                    {j.publindex_category && (
                      <span className={`badge badge-${j.publindex_category.toLowerCase()}`} style={{ fontWeight: 700 }}>
                        Publindex {j.publindex_category}
                      </span>
                    )}
                    {scholarMap[j.id] ? (
                      <>
                        <span
                          className="badge"
                          style={{ background: '#EEF2FF', color: '#3730A3', fontWeight: 700 }}
                          title={`Google Scholar — Índice h Total: ${scholarMap[j.id].hIndexTotal} | Índice h (${scholarMap[j.id].sinceLabel}): ${scholarMap[j.id].hIndexRecent} | i10: ${scholarMap[j.id].i10Total}`}
                        >
                          🎓 Índice h: {scholarMap[j.id].hIndexTotal} · h5: {scholarMap[j.id].hIndexRecent}
                        </span>
                        <span
                          className="badge badge-neutral"
                          style={{ fontWeight: 700 }}
                          title={`Citas totales en Google Scholar (${scholarMap[j.id].sinceLabel}: ${Number(scholarMap[j.id].citationsRecent).toLocaleString('es-CO')})`}
                        >
                          {Number(scholarMap[j.id].citationsTotal).toLocaleString('es-CO')} citas
                        </span>
                      </>
                    ) : j.h_index ? (
                      <span className="badge badge-neutral">Índice h: {j.h_index}</span>
                    ) : null}
                  </div>

                  <div
                    style={{
                      marginTop: '14px',
                      paddingTop: '12px',
                      borderTop: '1px solid #F1F5F9',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '12px',
                      fontWeight: 700,
                      color: '#09843B',
                    }}
                  >
                    <span>Ver números, artículos e indicadores</span>
                    <span>→</span>
                  </div>
                </Link>

                {/* Delete button — admin only */}
                {isAdmin && (
                  <button
                    className="btn btn-ghost btn-icon"
                    style={{ position: 'absolute', top: '12px', right: '12px', opacity: 0.3 }}
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); board.handleDelete(j.id); }}
                    title="Eliminar revista"
                    onMouseEnter={e => (e.currentTarget.style.opacity = '1')}
                    onMouseLeave={e => (e.currentTarget.style.opacity = '0.3')}
                  >
                    <Trash2 size={16} color="var(--error)" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create journal modal */}
      <JournalForm
        isOpen={board.isFormOpen}
        onClose={() => board.setIsFormOpen(false)}
        onSaved={board.loadJournals}
      />
    </div>
  );
}

export default function JournalsPage() {
  return (
    <JournalProvider>
      <JournalsPageContent />
    </JournalProvider>
  );
}
