'use client';

import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import Link from 'next/link';
import {
  Library, Plus, Search, Trash2, BarChart3, List,
  ChevronLeft, ChevronRight, Users, ArrowUpDown, Calendar, Filter, Download, RefreshCw, ExternalLink, Upload, ShieldCheck,
} from 'lucide-react';
import { BOOK_STAGES, BOOK_STATUSES, BOOK_TYPES, EDITION_TYPES } from '@/lib/constants';
import BookForm from '@/components/BookForm';
import ConfirmDialog from '@/components/ConfirmDialog';
import dynamic from 'next/dynamic';

const BookStats = dynamic(() => import('@/components/BookStats'), { ssr: false });
const CamlibroCollaboratorsAudit = dynamic(() => import('@/components/CamlibroCollaboratorsAudit'), { ssr: false });

interface Book {
  id: string;
  code: string | null;
  title: string;
  isbn_digital: string | null;
  isbn_print: string | null;
  current_stage: string;
  status: string;
  year_published: number | null;
  book_type: string | null;
  edition_type: string | null;
  editorial: string | null;
  format: string | null;
  tipo_minciencias: string | null;
  subtipo_minciencias: string | null;
  num_authors: number | null;
  num_chapters: number | null;
  author_names?: string[];
  repository_url?: string | null;
  doi?: string | null;
  faculty_name?: string;
  created_at?: string | null;
  updated_at?: string | null;
}

type SortOption = 'recent' | 'year_desc' | 'year_asc' | 'title_asc' | 'title_desc' | 'authors_desc' | 'chapters_desc';

const PAGE_SIZE = 30;

export default function BooksPage() {
  const { isReadOnly } = useAuth();
  const canEdit = !isReadOnly('books');
  const [books, setBooks] = useState<Book[]>([]);
  const [chapters, setChapters] = useState<{ id: string; book_id: string }[]>([]);
  const [authorLinks, setAuthorLinks] = useState<{ book_id: string; person_id: string; role: string }[]>([]);
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [showForm, setShowForm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Book | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [activeTab, setActiveTab] = useState<'catalog' | 'stats' | 'audit'>('catalog');
  const [currentPage, setCurrentPage] = useState(1);
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [syncingBonga, setSyncingBonga] = useState(false);
  const [uploadingCamlibro, setUploadingCamlibro] = useState(false);
  const [bongaBanner, setBongaBanner] = useState<string | null>(null);
  const camlibroFileRef = useRef<HTMLInputElement | null>(null);

  const loadBooks = useCallback(async () => {
    try {
      const res = await fetch('/api/books-catalog', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.books)) {
          setBooks(json.books);
          setStatsLoaded(false);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBooks();
  }, [loadBooks]);

  // Lazy-load detailed chapter/author links ONLY when opening the Estadísticas tab
  useEffect(() => {
    if (activeTab !== 'stats' || statsLoaded) return;
    fetch('/api/books-catalog?includeStats=1', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        if (json) {
          if (Array.isArray(json.chapters)) setChapters(json.chapters);
          if (Array.isArray(json.authorLinks)) setAuthorLinks(json.authorLinks);
          setStatsLoaded(true);
        }
      })
      .catch(() => {});
  }, [activeTab, statsLoaded]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const supabase = createClient();
    const { data: chs } = await supabase.from('book_chapters').select('id').eq('book_id', deleteTarget.id);
    if (chs) {
      for (const ch of chs) {
        await supabase.from('chapter_authors').delete().eq('chapter_id', ch.id);
      }
    }
    await supabase.from('book_chapters').delete().eq('book_id', deleteTarget.id);
    await supabase.from('book_authors').delete().eq('book_id', deleteTarget.id);
    await supabase.from('books').delete().eq('id', deleteTarget.id);
    setDeleting(false); setDeleteTarget(null); loadBooks();
  };

  // Build a map of book_id → author names from the pre-aggregated view
  const bookAuthorsMap = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const b of books) {
      if (Array.isArray(b.author_names) && b.author_names.length > 0) {
        m.set(b.id, b.author_names);
      }
    }
    return m;
  }, [books]);

  // Get unique years for the year filter
  const availableYears = useMemo(
    () => [...new Set(books.map(b => b.year_published).filter(Boolean) as number[])].sort((a, b) => b - a),
    [books]
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return books.filter(b => {
      if (search) {
        const titleMatch = b.title.toLowerCase().includes(q);
        const isbnMatch = b.isbn_digital?.toLowerCase().includes(q) || b.isbn_print?.toLowerCase().includes(q);
        const authorNames = bookAuthorsMap.get(b.id) || [];
        const authorMatch = authorNames.some(n => n.toLowerCase().includes(q));
        if (!titleMatch && !isbnMatch && !authorMatch) return false;
      }
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (stageFilter !== 'all' && b.current_stage !== stageFilter) return false;
      if (typeFilter !== 'all' && b.book_type !== typeFilter) return false;
      if (yearFilter !== 'all' && b.year_published?.toString() !== yearFilter) return false;
      return true;
    });
  }, [books, search, statusFilter, stageFilter, typeFilter, yearFilter, bookAuthorsMap]);

  // Sort
  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'recent':
          return (b.created_at || '').localeCompare(a.created_at || '');
        case 'year_desc':
          return (b.year_published || 0) - (a.year_published || 0);
        case 'year_asc':
          return (a.year_published || 0) - (b.year_published || 0);
        case 'title_asc':
          return a.title.localeCompare(b.title, 'es');
        case 'title_desc':
          return b.title.localeCompare(a.title, 'es');
        case 'authors_desc':
          return (bookAuthorsMap.get(b.id)?.length || b.num_authors || 0) - (bookAuthorsMap.get(a.id)?.length || a.num_authors || 0);
        case 'chapters_desc':
          return (b.num_chapters || 0) - (a.num_chapters || 0);
        default:
          return 0;
      }
    });
  }, [filtered, sortBy, bookAuthorsMap]);

  // Reset page when filters/sort change
  useEffect(() => { setCurrentPage(1); }, [search, statusFilter, stageFilter, typeFilter, yearFilter, sortBy]);

  const totalPages = Math.ceil(sorted.length / PAGE_SIZE);
  const paginated = sorted.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const stageConfig = (key: string) => BOOK_STAGES.find(s => s.key === key);
  const statusConfig = (key: string) => BOOK_STATUSES.find(s => s.key === key);
  const typeLabel = (key: string) => BOOK_TYPES.find(t => t.key === key)?.label || key;

  // Pipeline stats
  const pipelineStats = BOOK_STAGES.map(stage => ({
    ...stage,
    count: books.filter(b => b.current_stage === stage.key && b.status === 'en_proceso').length,
  }));

  // Status stats
  const statusStats = BOOK_STATUSES.map(s => ({
    ...s,
    count: books.filter(b => b.status === s.key).length,
  }));

  const handleSyncBonga = async () => {
    try {
      setSyncingBonga(true);
      setBongaBanner(null);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync-bonga-books', maxPages: 6 }),
      });
      const data = await res.json();
      if (res.ok) {
        setBongaBanner(
          `✅ Enlaces sincronizados con Bonga (${data.totalBongaBooksChecked} ítems verificados): ${data.updatedExistingCount} libros existentes actualizados con su enlace/DOI oficial en Bonga (0 creaciones automáticas).`
        );
        await loadBooks();
      } else {
        setBongaBanner(`⚠️ Error al sincronizar con Bonga: ${data.error || 'Intente nuevamente'}`);
      }
    } catch {
      setBongaBanner('⚠️ Error de red conectando con Bonga.');
    } finally {
      setSyncingBonga(false);
    }
  };

  const handleUploadCamlibroCsv = async (file: File) => {
    try {
      setUploadingCamlibro(true);
      setBongaBanner(null);
      const fd = new FormData();
      fd.append('source', 'camlibro');
      fd.append('file', file);
      const res = await fetch('/api/live-sync', { method: 'POST', body: fd });
      const data = await res.json();
      if (res.ok) {
        setBongaBanner(
          `✅ Cámara Colombiana del Libro actualizada (${Number(data.totalRecords).toLocaleString('es-CO')} ISBNs procesados): ${data.directIsbnMatches} coincidencias directas, ${data.siblingPairedCount} pares ISBN Impreso ↔ Digital enlazados por título y ${data.enrichedBooksCount} libros enriquecidos.`
        );
        await loadBooks();
      } else {
        setBongaBanner(`⚠️ Error procesando CSV de Cámara del Libro: ${data.error || 'Verifique el formato del archivo'}`);
      }
    } catch {
      setBongaBanner('⚠️ Error de red al subir el CSV de la Cámara Colombiana del Libro.');
    } finally {
      setUploadingCamlibro(false);
      if (camlibroFileRef.current) camlibroFileRef.current.value = '';
    }
  };

  const handleExportLiveExcel = async () => {
    const XLSX = await import('xlsx');
    const rows = sorted.map((b, idx) => ({
      'N°': idx + 1,
      'Código': b.code || '',
      'Título': b.title,
      'Tipo': typeLabel(b.book_type || ''),
      'Estado': statusConfig(b.status)?.label || b.status,
      'Etapa': stageConfig(b.current_stage)?.label || b.current_stage,
      'Año Publicación': b.year_published || '',
      'ISBN Digital': b.isbn_digital || '',
      'ISBN Impreso': b.isbn_print || '',
      'DOI': b.doi || '',
      'Enlace Repositorio Bonga': b.repository_url || '',
      'Editorial': b.editorial || 'Ediciones Universidad Simón Bolívar',
      'Facultad': b.faculty_name || '',
      'Autores': (bookAuthorsMap.get(b.id) || []).join('; '),
      'N° Autores': bookAuthorsMap.get(b.id)?.length || b.num_authors || 0,
      'N° Capítulos': b.num_chapters || 0,
      'Clasificación Minciencias': b.tipo_minciencias || '',
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Catálogo Libros Unisimón');
    XLSX.writeFile(wb, `Catalogo_Vivo_Libros_Unisimon_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '40px', marginBottom: '12px' }}>📖</div>
          <p style={{ color: 'var(--gray-500)' }}>Cargando libros...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="sticky-toolbar">
        <div className="page-header">
          <div className="flex items-center justify-between">
            <div>
              <h2>Libros y Capítulos</h2>
              <p>
                {books.length} libros · {books.filter(b => b.status === 'publicado').length} publicados ·{' '}
                {books.filter(b => b.repository_url).length} vinculados a Bonga · {books.filter(b => b.status === 'en_proceso').length} en proceso
              </p>
            </div>
            <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
              {canEdit && (
                <>
                  <input
                    ref={camlibroFileRef}
                    type="file"
                    accept=".csv,.txt"
                    style={{ display: 'none' }}
                    onChange={(e) => e.target.files?.[0] && handleUploadCamlibroCsv(e.target.files[0])}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => camlibroFileRef.current?.click()}
                    disabled={uploadingCamlibro}
                    title="Sube el archivo Libros ISBN.csv exportado de camlibro.com.co para cruzar metadatos y enlazar pares ISBN Impreso ↔ Digital"
                  >
                    <Upload size={17} /> {uploadingCamlibro ? 'Procesando ISBNs...' : 'CSV Cámara del Libro'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleSyncBonga}
                    disabled={syncingBonga}
                    title="Sincroniza en vivo obras nuevas y enlaces oficiales desde bonga.unisimon.edu.co (DSpace 7.6.1)"
                  >
                    <RefreshCw size={17} /> {syncingBonga ? 'Sincronizando Bonga...' : 'Sincronizar con Bonga'}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleExportLiveExcel}
                className="btn btn-secondary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                title="Exportar en tiempo real la base de datos viva de libros a Excel"
              >
                <Download size={18} /> Exportar Excel Vivo
              </button>
              {canEdit && (
                <button className="btn btn-primary" onClick={() => setShowForm(true)}>
                  <Plus size={18} /> Nuevo Libro
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Tab bar */}
        <div style={{
          display: 'flex', gap: '0', borderBottom: '2px solid var(--gray-200)',
          margin: '0 32px',
        }}>
          <button
            onClick={() => setActiveTab('catalog')}
            style={{
              padding: '12px 24px', fontSize: '13px', fontWeight: 600,
              color: activeTab === 'catalog' ? 'var(--primary)' : 'var(--gray-500)',
              borderTop: 'none', borderLeft: 'none', borderRight: 'none',
              borderBottom: activeTab === 'catalog' ? '2px solid var(--primary)' : '2px solid transparent',
              background: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: '8px',
              marginBottom: '-2px', transition: 'all 0.2s',
            }}
          >
            <List size={16} /> Catálogo ({books.length})
          </button>
          <button
            onClick={() => setActiveTab('stats')}
            style={{
              padding: '12px 24px', fontSize: '13px', fontWeight: 600,
              color: activeTab === 'stats' ? 'var(--primary)' : 'var(--gray-500)',
              borderTop: 'none', borderLeft: 'none', borderRight: 'none',
              borderBottom: activeTab === 'stats' ? '2px solid var(--primary)' : '2px solid transparent',
              background: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: '8px',
              marginBottom: '-2px', transition: 'all 0.2s',
            }}
          >
            <BarChart3 size={16} /> Estadísticas
          </button>
          <button
            onClick={() => setActiveTab('audit')}
            style={{
              padding: '12px 24px', fontSize: '13px', fontWeight: 600,
              color: activeTab === 'audit' ? 'var(--primary)' : 'var(--gray-500)',
              borderTop: 'none', borderLeft: 'none', borderRight: 'none',
              borderBottom: activeTab === 'audit' ? '2px solid var(--primary)' : '2px solid transparent',
              background: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: '8px',
              marginBottom: '-2px', transition: 'all 0.2s',
            }}
          >
            <ShieldCheck size={16} /> Auditoría Autores (Cámara del Libro)
          </button>
        </div>
      </div>

      <div className="page-content">
        {bongaBanner && (
          <div
            style={{
              marginBottom: '16px',
              padding: '12px 16px',
              borderRadius: '12px',
              background: bongaBanner.startsWith('✅') ? '#ECFDF5' : '#FFFBEB',
              border: `1px solid ${bongaBanner.startsWith('✅') ? '#A7F3D0' : '#FDE68A'}`,
              color: bongaBanner.startsWith('✅') ? '#065F46' : '#92400E',
              fontSize: '13px',
              fontWeight: 700,
            }}
          >
            {bongaBanner}
          </div>
        )}
        {activeTab === 'stats' ? (
          <BookStats books={books} chapters={chapters} authorLinks={authorLinks} />
        ) : activeTab === 'audit' ? (
          <CamlibroCollaboratorsAudit canEdit={canEdit} onChanged={loadBooks} />
        ) : (
          <>
            {/* Pipeline overview */}
            <div className="card mb-6">
              <div className="card-header">
                <h3>📊 Pipeline de Publicación</h3>
                <div className="flex gap-2">
                  {statusStats.filter(s => s.count > 0).map(s => (
                    <span key={s.key} className="badge" style={{ background: `${s.color}15`, color: s.color }}>
                      {s.label}: {s.count}
                    </span>
                  ))}
                </div>
              </div>
              <div className="card-body">
                <div className="pipeline-bar" style={{ height: '56px' }}>
                  {pipelineStats.map(stage => (
                    <div
                      key={stage.key}
                      className={`pipeline-step ${stage.count > 0 ? 'active' : 'pending'}`}
                      style={{
                        background: stage.count > 0 ? 'var(--primary)' : undefined,
                        cursor: 'pointer',
                        flexDirection: 'column',
                        gap: '2px',
                      }}
                      onClick={() => setStageFilter(stageFilter === stage.key ? 'all' : stage.key)}
                      title={`${stage.label}: ${stage.count} libros`}
                    >
                      <span style={{ fontSize: '16px' }}>{stage.icon}</span>
                      {stage.count > 0 && <span style={{ fontSize: '13px', fontWeight: 700 }}>{stage.count}</span>}
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px' }}>
                  {BOOK_STAGES.map(stage => (
                    <span key={stage.key} style={{
                      fontSize: '9px', color: stageFilter === stage.key ? 'var(--primary)' : 'var(--gray-400)',
                      fontWeight: stageFilter === stage.key ? 700 : 400,
                      textAlign: 'center', flex: 1,
                    }}>
                      {stage.label.split(' ').slice(0, 2).join(' ')}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Filters & Sort */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px' }}>
              {/* Row 1: Search + Status buttons */}
              <div className="flex items-center gap-3" style={{ flexWrap: 'wrap' }}>
                <div className="search-bar" style={{ flex: 1, maxWidth: '400px' }}>
                  <Search size={18} className="search-icon" />
                  <input type="text" placeholder="Buscar por título, ISBN o autor..." value={search} onChange={e => setSearch(e.target.value)} />
                </div>
                <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
                  {['all', ...BOOK_STATUSES.map(s => s.key)].map(s => {
                    const count = s === 'all' ? books.length : books.filter(b => b.status === s).length;
                    if (s !== 'all' && count === 0) return null;
                    const label = s === 'all' ? `Todos (${count})` : `${statusConfig(s)?.label} (${count})`;
                    return (
                      <button key={s} className={`btn btn-sm ${statusFilter === s ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setStatusFilter(s)}
                        style={s !== 'all' && statusFilter === s ? { background: statusConfig(s)?.color } : {}}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Row 2: Filters + Sort */}
              <div className="flex items-center gap-3" style={{ flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--gray-500)', fontSize: '12px' }}>
                  <Filter size={14} />
                  <span style={{ fontWeight: 600 }}>Filtros:</span>
                </div>
                <select
                  value={typeFilter}
                  onChange={e => setTypeFilter(e.target.value)}
                  style={{
                    padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--gray-300)',
                    fontSize: '12px', color: typeFilter !== 'all' ? 'var(--primary)' : 'var(--gray-700)',
                    background: typeFilter !== 'all' ? 'var(--primary-light, #e8f5e9)' : 'var(--card-bg)',
                    cursor: 'pointer', fontWeight: typeFilter !== 'all' ? 600 : 400,
                  }}
                >
                  <option value="all">Todos los tipos</option>
                  {BOOK_TYPES.map(t => (
                    <option key={t.key} value={t.key}>{t.label}</option>
                  ))}
                </select>
                <select
                  value={yearFilter}
                  onChange={e => setYearFilter(e.target.value)}
                  style={{
                    padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--gray-300)',
                    fontSize: '12px', color: yearFilter !== 'all' ? 'var(--primary)' : 'var(--gray-700)',
                    background: yearFilter !== 'all' ? 'var(--primary-light, #e8f5e9)' : 'var(--card-bg)',
                    cursor: 'pointer', fontWeight: yearFilter !== 'all' ? 600 : 400,
                  }}
                >
                  <option value="all">Todos los años</option>
                  {availableYears.map(y => (
                    <option key={y} value={y.toString()}>{y}</option>
                  ))}
                </select>
                {stageFilter !== 'all' && (
                  <button className="btn btn-sm btn-ghost" onClick={() => setStageFilter('all')} style={{ color: 'var(--primary)' }}>
                    ✕ Etapa: {stageConfig(stageFilter)?.label}
                  </button>
                )}

                {/* Clear all filters */}
                {(typeFilter !== 'all' || yearFilter !== 'all' || stageFilter !== 'all' || statusFilter !== 'all' || search) && (
                  <button
                    className="btn btn-sm btn-ghost"
                    onClick={() => { setTypeFilter('all'); setYearFilter('all'); setStageFilter('all'); setStatusFilter('all'); setSearch(''); }}
                    style={{ color: 'var(--error)', fontSize: '11px' }}
                  >
                    ✕ Limpiar todo
                  </button>
                )}

                {/* Sort - pushed to right */}
                <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <ArrowUpDown size={14} color="var(--gray-500)" />
                  <select
                    value={sortBy}
                    onChange={e => setSortBy(e.target.value as SortOption)}
                    style={{
                      padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--gray-300)',
                      fontSize: '12px', color: 'var(--gray-700)', background: 'var(--card-bg)',
                      cursor: 'pointer',
                    }}
                  >
                    <option value="recent">Más recientes</option>
                    <option value="year_desc">Año publicación ↓</option>
                    <option value="year_asc">Año publicación ↑</option>
                    <option value="title_asc">Título A → Z</option>
                    <option value="title_desc">Título Z → A</option>
                    <option value="authors_desc">Más autores</option>
                    <option value="chapters_desc">Más capítulos</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Books table */}
            <div className="card">
              <div className="card-body" style={{ padding: 0 }}>
                {sorted.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-icon">📖</div>
                    <h3>{books.length === 0 ? 'Sin libros registrados' : 'Sin resultados'}</h3>
                    <p>{books.length === 0 ? 'Agrega tu primer libro o migra los datos del Excel.' : 'Intenta con otra búsqueda o filtro.'}</p>
                    {books.length === 0 && canEdit && (
                      <button className="btn btn-primary" onClick={() => setShowForm(true)}>
                        <Plus size={16} /> Agregar Libro
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Título</th>
                          <th>Tipo</th>
                          <th>ISBN</th>
                          <th>Etapa</th>
                          <th>Estado</th>
                          <th>Año</th>
                          <th>Autores</th>
                          <th>Caps.</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginated.map(b => {
                          const stage = stageConfig(b.current_stage);
                          const st = statusConfig(b.status);
                          return (
                            <tr key={b.id}>
                              <td style={{ maxWidth: '320px' }}>
                                <Link href={`/books/${b.id}`} style={{ color: 'var(--gray-900)', fontWeight: 600, textDecoration: 'none' }}>
                                  <span className="truncate" style={{ display: 'block' }}>{b.title}</span>
                                </Link>
                                {(() => {
                                  const authors = bookAuthorsMap.get(b.id) || [];
                                  if (authors.length === 0) return b.faculty_name ? <span style={{ fontSize: '11px', color: 'var(--gray-400)' }}>{b.faculty_name}</span> : null;
                                  const display = authors.length <= 2 ? authors.join(', ') : `${authors[0]}, ${authors[1]} +${authors.length - 2}`;
                                  return <span style={{ fontSize: '11px', color: 'var(--gray-400)', display: 'block' }} title={authors.join('\n')}><Users size={10} style={{ verticalAlign: '-1px', marginRight: '3px' }} />{display}</span>;
                                })()}
                              </td>
                              <td>
                                <span className="badge badge-neutral" style={{ fontSize: '11px' }}>
                                  {typeLabel(b.book_type || '')}
                                </span>
                              </td>
                              <td style={{ fontFamily: 'monospace', fontSize: '11px', color: 'var(--gray-500)' }}>
                                <div>{b.isbn_digital || b.isbn_print || '—'}</div>
                                {b.repository_url && (
                                  <a
                                    href={b.repository_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{ fontFamily: 'sans-serif', fontSize: '10.5px', fontWeight: 700, color: '#0369A1', display: 'inline-flex', alignItems: 'center', gap: '3px', marginTop: '2px' }}
                                  >
                                    Bonga <ExternalLink size={10} />
                                  </a>
                                )}
                              </td>
                              <td>
                                {stage && (
                                  <span className="badge badge-neutral" style={{ fontSize: '11px' }}>
                                    {stage.icon} {stage.label.split(' ').slice(0, 2).join(' ')}
                                  </span>
                                )}
                              </td>
                              <td>
                                <span className="badge" style={{ background: `${st?.color}15`, color: st?.color, fontSize: '11px' }}>
                                  {st?.label || b.status}
                                </span>
                              </td>
                              <td style={{ color: 'var(--gray-600)' }}>{b.year_published || '—'}</td>
                              <td style={{ textAlign: 'center', color: 'var(--gray-600)' }}>
                                <span title={(bookAuthorsMap.get(b.id) || []).join('\n')}>{bookAuthorsMap.get(b.id)?.length || b.num_authors || 0}</span>
                              </td>
                              <td style={{ textAlign: 'center', color: 'var(--gray-600)' }}>{b.num_chapters || 0}</td>
                              <td>
                                {canEdit && (
                                  <button className="btn btn-ghost btn-icon" onClick={() => setDeleteTarget(b)} title="Eliminar">
                                    <Trash2 size={14} color="var(--error)" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>

                    {/* Pagination */}
                    {totalPages > 1 && (
                      <div style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        padding: '12px 20px', borderTop: '1px solid var(--gray-200)',
                        fontSize: '12px', color: 'var(--gray-500)',
                      }}>
                        <span>
                          Mostrando {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} de {filtered.length} libros
                        </span>
                        <div className="flex gap-1 items-center">
                          <button
                            className="btn btn-ghost btn-icon"
                            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                            disabled={currentPage === 1}
                            style={{ opacity: currentPage === 1 ? 0.3 : 1 }}
                          >
                            <ChevronLeft size={16} />
                          </button>
                          {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                            let page: number;
                            if (totalPages <= 7) {
                              page = i + 1;
                            } else if (currentPage <= 4) {
                              page = i + 1;
                            } else if (currentPage >= totalPages - 3) {
                              page = totalPages - 6 + i;
                            } else {
                              page = currentPage - 3 + i;
                            }
                            return (
                              <button
                                key={page}
                                className={`btn btn-sm ${currentPage === page ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setCurrentPage(page)}
                                style={{ minWidth: '32px', padding: '4px 8px', fontSize: '12px' }}
                              >
                                {page}
                              </button>
                            );
                          })}
                          <button
                            className="btn btn-ghost btn-icon"
                            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                            disabled={currentPage === totalPages}
                            style={{ opacity: currentPage === totalPages ? 0.3 : 1 }}
                          >
                            <ChevronRight size={16} />
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {showForm && <BookForm isOpen={showForm} onClose={() => setShowForm(false)} onSaved={loadBooks} />}

      <ConfirmDialog
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Eliminar Libro"
        message={`¿Eliminar "${deleteTarget?.title}"? Se eliminarán también todos sus capítulos y asignaciones de autores.`}
      />
    </>
  );
}
