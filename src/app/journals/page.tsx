'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { BookOpen, Plus, Search, Trash2, BarChart3, LayoutGrid, TrendingUp, RefreshCw, Upload, AlertTriangle, CheckCircle2, ExternalLink, Target } from 'lucide-react';
import JournalForm from '@/components/JournalForm';
import IndexationTimeline from '@/components/IndexationTimeline';
import MetricsTimeline from '@/components/MetricsTimeline';
import JournalQuartilePredictor from '@/components/JournalQuartilePredictor';
import { JournalProvider, useJournals } from '@/contexts/JournalContext';
import { useJournalsBoard } from '@/hooks/journals/useJournalsBoard';
import { useAuth } from '@/contexts/AuthContext';

function JournalsPageContent() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const isEditorJefe = profile?.role === 'editor_jefe';
  const board = useJournalsBoard();
  const [filter, setFilter] = useState<'all' | 'cientifica' | 'academica'>('all');
  const [view, setView] = useState<'cards' | 'timeline' | 'metrics' | 'predictor'>('cards');
  const [timelineTab, setTimelineTab] = useState<'publindex' | 'scopus'>('publindex');
  const [syncingOjs, setSyncingOjs] = useState(false);
  const [uploadingScimago, setUploadingScimago] = useState(false);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);
  const [scimagoStatus, setScimagoStatus] = useState<any | null>(null);
  const [scholarMap, setScholarMap] = useState<Record<string, any>>({});
  const scimagoFileRef = useRef<HTMLInputElement | null>(null);

  const canSyncJournals = profile?.role === 'admin' || profile?.role === 'director' || profile?.role === 'editor_revista' || profile?.role === 'editor_jefe';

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
  const scopusCount = board.journals.filter(j => j.scopus_quartile).length;

  if (board.isListLoading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <p style={{ color: 'var(--gray-500)' }}>Cargando revistas...</p>
      </div>
    );
  }

  return (
    <>
      <div className="page-header">
        <div className="flex items-center justify-between">
          <div>
            <h2>Revistas</h2>
            <p>
              {isEditorJefe
                ? 'Gestión e indicadores de tu revista asignada'
                : `${scientificCount} científicas · ${academicCount} académicas · ${scopusCount} en Scopus`}
            </p>
          </div>
          <div className="flex items-center gap-2" style={{ flexWrap: 'wrap' }}>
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
                  className="btn btn-secondary"
                  onClick={() => scimagoFileRef.current?.click()}
                  disabled={uploadingScimago}
                  title="Sube el CSV anual oficial descargado de scimagojr.com (actualiza los cuartiles SJR de las ~32.000 revistas en toda la app)"
                >
                  <Upload size={16} /> {uploadingScimago ? 'Indexando SCImago...' : 'CSV Anual SCImago'}
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={handleSyncLiveJournals}
                  disabled={syncingOjs}
                  title="Sincroniza en vivo Índice h y h5 (Google Scholar), cuartiles SCImago, CiteScore, SJR multianual y artículos nuevos de OJS / Crossref"
                >
                  <RefreshCw size={16} /> {syncingOjs ? 'Sincronizando OJS + Scopus + Scholar...' : 'Sincronizar OJS + Scopus + Scholar'}
                </button>
              </>
            )}
            {isAdmin && (
              <button className="btn btn-primary" onClick={board.handleOpenCreate}>
                <Plus size={18} /> Nueva Revista
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="page-content">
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

        {scimagoStatus && scimagoStatus.status === 'up_to_date' && (
          <div
            style={{
              marginBottom: '14px',
              padding: '9px 14px',
              borderRadius: '10px',
              background: '#F0FDF4',
              border: '1px solid #BBF7D0',
              color: '#166534',
              fontSize: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
              <CheckCircle2 size={15} /> {scimagoStatus.title}
            </span>
            <span style={{ color: '#15803D' }}>
              Próxima alerta programada de actualización: <strong>{scimagoStatus.nextExpectedWindow}</strong>
            </span>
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
        {/* View Toggle + Filters */}
        <div className="flex items-center gap-3 mb-6" style={{ flexWrap: 'wrap' }}>
          <div className="flex gap-1" style={{ background: 'var(--gray-100)', borderRadius: 'var(--radius-md)', padding: '3px' }}>
            <button
              className={`btn btn-sm ${view === 'cards' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setView('cards')}
              style={view === 'cards' ? {} : { background: 'transparent' }}
            >
              <LayoutGrid size={14} /> Revistas
            </button>
            <button
              className={`btn btn-sm ${view === 'timeline' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setView('timeline')}
              style={view === 'timeline' ? {} : { background: 'transparent' }}
            >
              <BarChart3 size={14} /> Histórico
            </button>
            <button
              className={`btn btn-sm ${view === 'metrics' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setView('metrics')}
              style={view === 'metrics' ? {} : { background: 'transparent' }}
            >
              <TrendingUp size={14} /> Métricas
            </button>
            <button
              className={`btn btn-sm ${view === 'predictor' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setView('predictor')}
              style={view === 'predictor' ? {} : { background: 'transparent' }}
            >
              <Target size={14} /> Predictor Cuartil
            </button>
          </div>
          {view === 'cards' && (
            <>
              <div className="search-bar">
                <Search size={18} className="search-icon" />
                <input
                  type="text"
                  placeholder="Buscar revistas..."
                  value={board.searchTerm}
                  onChange={e => board.setSearchTerm(e.target.value)}
                />
              </div>
              <div className="flex gap-2">
                {(['all', 'cientifica', 'academica'] as const).map(f => (
                  <button key={f} className={`btn btn-sm ${filter === f ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setFilter(f)}>
                    {f === 'all' ? `Todas (${board.journals.length})` : f === 'cientifica' ? `Científicas (${scientificCount})` : `Académicas (${academicCount})`}
                  </button>
                ))}
              </div>
            </>
          )}
          {view === 'timeline' && (
            <div className="flex gap-2">
              <button
                className={`btn btn-sm ${timelineTab === 'publindex' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTimelineTab('publindex')}
                style={timelineTab === 'publindex' ? { background: '#E65100' } : {}}
              >
                📋 Publindex
              </button>
              <button
                className={`btn btn-sm ${timelineTab === 'scopus' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTimelineTab('scopus')}
                style={timelineTab === 'scopus' ? { background: '#F57C00' } : {}}
              >
                🔬 Scopus
              </button>
            </div>
          )}
        </div>

        {/* Timeline View */}
        {view === 'timeline' && (
          <div className="card mb-6">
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
          <div className="card mb-6">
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

        {/* Journal cards grid */}
        {view === 'cards' && <div className="cards-grid">
          {filtered.map(j => (
            <div key={j.id} className="journal-card" style={{ position: 'relative' }}>
              <Link href={`/journals/${j.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                <div className="flex items-center gap-3" style={{ marginBottom: '12px' }}>
                  <div style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: 'var(--radius-md)',
                    background: j.type === 'cientifica'
                      ? 'linear-gradient(135deg, var(--primary-50), var(--primary-100))'
                      : 'linear-gradient(135deg, #FFF3E0, #FFE0B2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}>
                    <BookOpen size={22} color={j.type === 'cientifica' ? 'var(--primary)' : '#E65100'} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="journal-name">{j.name}</div>
                    <div className="journal-issn">
                      {j.issn_online ? `eISSN: ${j.issn_online}` : ''}
                      {j.issn_print ? ` · Print: ${j.issn_print}` : ''}
                    </div>
                  </div>
                </div>

                <div className="journal-area">{j.area || ''}</div>

                <div className="journal-badges">
                  <span className={`badge ${j.type === 'cientifica' ? 'badge-info' : 'badge-neutral'}`}>
                    {j.type === 'cientifica' ? 'Científica' : 'Académica'}
                  </span>
                  {j.scopus_quartile && (
                    <span className={`badge badge-${j.scopus_quartile.toLowerCase()}`}>
                      Scopus {j.scopus_quartile}
                    </span>
                  )}
                  {j.publindex_category && (
                    <span className={`badge badge-${j.publindex_category.toLowerCase()}`}>
                      Publindex {j.publindex_category}
                    </span>
                  )}
                  {scholarMap[j.id] ? (
                    <>
                      <span
                        className="badge"
                        style={{ background: '#E8F0FE', color: '#1967D2', fontWeight: 700 }}
                        title={`Google Scholar — Índice h Total: ${scholarMap[j.id].hIndexTotal} | Índice h (${scholarMap[j.id].sinceLabel}): ${scholarMap[j.id].hIndexRecent} | i10: ${scholarMap[j.id].i10Total}`}
                      >
                        🎓 Índice h: {scholarMap[j.id].hIndexTotal} · h5: {scholarMap[j.id].hIndexRecent}
                      </span>
                      <span
                        className="badge badge-neutral"
                        title={`Citas totales en Google Scholar (${scholarMap[j.id].sinceLabel}: ${Number(scholarMap[j.id].citationsRecent).toLocaleString('es-CO')})`}
                      >
                        {Number(scholarMap[j.id].citationsTotal).toLocaleString('es-CO')} citas
                      </span>
                    </>
                  ) : j.h_index ? (
                    <span className="badge badge-neutral">Índice h: {j.h_index}</span>
                  ) : null}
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
        </div>}
      </div>

      {/* Create journal modal */}
      <JournalForm
        isOpen={board.isFormOpen}
        onClose={() => board.setIsFormOpen(false)}
        onSaved={board.loadJournals}
      />
    </>
  );
}

export default function JournalsPage() {
  return (
    <JournalProvider>
      <JournalsPageContent />
    </JournalProvider>
  );
}
