'use client';

import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import Link from 'next/link';
import {
  Library, Plus, Search, Trash2, BarChart3, List,
  ChevronLeft, ChevronRight, Users, ArrowUpDown, Calendar, Filter, Download, RefreshCw, ExternalLink, Upload, ShieldCheck, Globe, Package,
} from 'lucide-react';
import { BOOK_STAGES, BOOK_STATUSES, BOOK_TYPES, EDITION_TYPES } from '@/lib/constants';
import BookForm from '@/components/BookForm';
import ConfirmDialog from '@/components/ConfirmDialog';
import dynamic from 'next/dynamic';

const BookStats = dynamic(() => import('@/components/BookStats'), { ssr: false });
const CamlibroCollaboratorsAudit = dynamic(() => import('@/components/CamlibroCollaboratorsAudit'), { ssr: false });
const BooksSimehIntelligenceTab = dynamic(() => import('@/components/BooksSimehIntelligenceTab'), { ssr: false });
const OfficePhysicalInventoryTab = dynamic(() => import('@/components/OfficePhysicalInventoryTab'), { ssr: false });
const MincienciasPreventiveAuditor = dynamic(() => import('@/components/MincienciasPreventiveAuditor'), { ssr: false });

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
  final_cost?: number | null;
  purchase_order_number?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

type SortOption = 'recent' | 'cost_desc' | 'year_desc' | 'year_asc' | 'title_asc' | 'title_desc' | 'authors_desc' | 'chapters_desc';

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
  const [activeTab, setActiveTab] = useState<'catalog' | 'office_inventory' | 'stats' | 'audit' | 'minciencias' | 'simeh_omp'>('catalog');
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
      .catch(() => { });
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
        case 'cost_desc':
          return (Number(b.final_cost) || 0) - (Number(a.final_cost) || 0);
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

  // Context scoped by Year + Type + Search (so status pills show live counts when filtering by year/type/search)
  const booksScopedByYearAndType = useMemo(() => {
    const q = search.toLowerCase();
    return books.filter(b => {
      if (search) {
        const titleMatch = b.title.toLowerCase().includes(q);
        const isbnMatch = b.isbn_digital?.toLowerCase().includes(q) || b.isbn_print?.toLowerCase().includes(q);
        const authorNames = bookAuthorsMap.get(b.id) || [];
        const authorMatch = authorNames.some(n => n.toLowerCase().includes(q));
        if (!titleMatch && !isbnMatch && !authorMatch) return false;
      }
      if (typeFilter !== 'all' && b.book_type !== typeFilter) return false;
      if (yearFilter !== 'all' && b.year_published?.toString() !== yearFilter) return false;
      return true;
    });
  }, [books, search, typeFilter, yearFilter, bookAuthorsMap]);

  // Pipeline stats (reactive to year/type/search)
  const pipelineStats = BOOK_STAGES.map(stage => ({
    ...stage,
    count: booksScopedByYearAndType.filter(b => b.current_stage === stage.key && b.status === 'en_proceso').length,
  }));

  // Status stats (reactive to year/type/search)
  const statusStats = BOOK_STATUSES.map(s => ({
    ...s,
    count: booksScopedByYearAndType.filter(b => b.status === s.key).length,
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
      'Costo Producción DataWave (COP)': Number(b.final_cost || 0) || '',
      'N° Orden Compra DataWave': b.purchase_order_number || '',
      'Clasificación Minciencias': b.tipo_minciencias || '',
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Catálogo Libros Unisimón');
    XLSX.writeFile(wb, `Catalogo_Vivo_Libros_Unisimon_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const publishedCount = useMemo(() => filtered.filter(b => b.status === 'publicado').length, [filtered]);
  const inProcessCount = useMemo(() => filtered.filter(b => b.status === 'en_proceso').length, [filtered]);
  const bongaLinkedCount = useMemo(() => filtered.filter(b => b.repository_url).length, [filtered]);
  const bongaPct = filtered.length > 0 ? Math.round((bongaLinkedCount / filtered.length) * 100) : 0;
  const printIsbnCount = useMemo(() => filtered.filter(b => b.isbn_print).length, [filtered]);
  const digitalIsbnCount = useMemo(() => filtered.filter(b => b.isbn_digital).length, [filtered]);
  const doiCount = useMemo(() => filtered.filter(b => b.doi).length, [filtered]);
  const totalDataWaveCost = useMemo(() => filtered.reduce((s, b) => s + (Number(b.final_cost) || 0), 0), [filtered]);
  const booksWithOcCount = useMemo(() => filtered.filter(b => Number(b.final_cost) > 0).length, [filtered]);
  const hasBookFilters = Boolean(search || statusFilter !== 'all' || stageFilter !== 'all' || typeFilter !== 'all' || yearFilter !== 'all');

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '72vh' }}>
        <div style={{ textAlign: 'center', color: 'var(--gray-500)' }}>
          <RefreshCw size={30} color="#09843B" className="spin" style={{ margin: '0 auto 12px' }} />
          <div style={{ fontWeight: 800, fontSize: '15px', color: 'var(--gray-900)' }}>
            Cargando Catálogo Editorial de Libros Unisimón...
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
          <Library size={265} />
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
            <Library size={14} /> SELLO EDITORIAL UNIVERSITARIO · EDICIONES UNISIMÓN
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            Catálogo Editorial de Libros y Capítulos
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            Gestión integral bajo estándar PKP OMP, metadatos internacionales ONIX 3.0 y Crossref, acceso abierto en el repositorio institucional Bonga, inventario físico de oficina y trazabilidad financiera DataWave.
          </p>
        </div>

        {/* Tarjeta Líder del Módulo */}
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
            YM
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
                LÍDER DEL MÓDULO
              </span>
            </div>
            <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#FFFFFF' }}>
              Yessica del Carmen Muñoz Reyes
            </div>
            <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.86)' }}>
              Gestora Editorial de Libros · Sello Universitario
            </div>
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.72)', marginTop: '2px' }}>
              yessica.munoz@unisimon.edu.co
            </div>
          </div>
        </div>
      </div>

      {/* ─── PESTAÑAS SEGMENTADAS + ACCIONES OPERATIVAS ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginBottom: '18px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
          {[
            { id: 'catalog', label: `Catálogo (${books.length})`, icon: List },
            { id: 'minciencias', label: 'Semáforo Minciencias', icon: ShieldCheck },
            { id: 'office_inventory', label: 'Inventario Oficina', icon: Package },
            { id: 'stats', label: 'Estadísticas', icon: BarChart3 },
            { id: 'audit', label: 'Auditoría Cámara Libro', icon: ShieldCheck },
            { id: 'simeh_omp', label: 'ONIX 3.0, Crossref & OMP', icon: Globe },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as typeof activeTab)}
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
                onClick={() => camlibroFileRef.current?.click()}
                disabled={uploadingCamlibro}
                title="Sube el archivo Libros ISBN.csv exportado de camlibro.com.co para cruzar metadatos y enlazar pares ISBN Impreso ↔ Digital"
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
                {uploadingCamlibro ? 'Procesando ISBNs...' : 'CSV Cámara Libro'}
              </button>
              <button
                type="button"
                onClick={handleSyncBonga}
                disabled={syncingBonga}
                title="Sincroniza en vivo enlaces oficiales y DOIs desde bonga.unisimon.edu.co (DSpace 7.6.1)"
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
                <RefreshCw size={15} color="#09843B" className={syncingBonga ? 'spin' : ''} />
                {syncingBonga ? 'Sincronizando...' : 'Sincronizar Bonga'}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleExportLiveExcel}
            title="Exportar en tiempo real la base de datos viva de libros a Excel"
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
            <Download size={15} color="#059669" /> Excel ({sorted.length})
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowForm(true)}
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
              <Plus size={16} /> Nuevo Libro
            </button>
          )}
        </div>
      </div>

      {/* ─── FRANJA EJECUTIVA DE 5 KPIs DEL SELLO EDITORIAL ─── */}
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
              {hasBookFilters ? 'Obras Filtradas' : 'Obras en Catálogo'}
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#0F172A', marginTop: '4px', lineHeight: 1.1 }}>
              {filtered.length.toLocaleString('es-CO')}
            </div>
            <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '5px', fontWeight: 600 }}>
              {hasBookFilters
                ? `de ${books.length} totales · ${publishedCount} publ.`
                : `${publishedCount} publicadas · ${inProcessCount} en proceso`}
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Acceso Abierto Bonga
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#09843B', marginTop: '4px', lineHeight: 1.1 }}>
              {bongaLinkedCount.toLocaleString('es-CO')}{' '}
              <span style={{ fontSize: '13.5px', fontWeight: 800, color: '#15803D' }}>({bongaPct}%)</span>
            </div>
            <div style={{ fontSize: '11.5px', color: '#166534', marginTop: '5px', fontWeight: 600 }}>
              Vinculadas a bonga.unisimon.edu.co
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#ECFEFF', borderRadius: '12px', borderLeft: '4px solid #0891B2' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Ediciones Impresas
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#0E7490', marginTop: '4px', lineHeight: 1.1 }}>
              {printIsbnCount.toLocaleString('es-CO')}
            </div>
            <div style={{ fontSize: '11.5px', color: '#155E75', marginTop: '5px', fontWeight: 600 }}>
              {digitalIsbnCount.toLocaleString('es-CO')} con ISBN digital registrado
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#EEF2FF', borderRadius: '12px', borderLeft: '4px solid #4F46E5' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Con DOI / Crossref
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#4338CA', marginTop: '4px', lineHeight: 1.1 }}>
              {doiCount.toLocaleString('es-CO')}
            </div>
            <div style={{ fontSize: '11.5px', color: '#4338CA', marginTop: '5px', fontWeight: 600 }}>
              Identificador persistente activo
            </div>
          </div>

          <div style={{ padding: '14px 16px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Costeo DataWave Cruzado
            </div>
            <div style={{ fontSize: '24px', fontWeight: 900, color: '#C2410C', marginTop: '4px', lineHeight: 1.1 }}>
              ${totalDataWaveCost.toLocaleString('es-CO')}
            </div>
            <div style={{ fontSize: '11.5px', color: '#9A3412', marginTop: '5px', fontWeight: 600 }}>
              {booksWithOcCount} obras con orden de compra
            </div>
          </div>
        </div>
      </div>

      <div>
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
        {activeTab === 'office_inventory' ? (
          <OfficePhysicalInventoryTab canEdit={canEdit} />
        ) : activeTab === 'minciencias' ? (
          <MincienciasPreventiveAuditor defaultKind="LIBRO" />
        ) : activeTab === 'stats' ? (
          <BookStats books={books} chapters={chapters} authorLinks={authorLinks} />
        ) : activeTab === 'audit' ? (
          <CamlibroCollaboratorsAudit canEdit={canEdit} onChanged={loadBooks} />
        ) : activeTab === 'simeh_omp' ? (
          <BooksSimehIntelligenceTab canEdit={canEdit} onCatalogChanged={loadBooks} />
        ) : (
          <>
            {/* Pipeline overview */}
            <div className="card mb-6" style={{ borderRadius: '16px', border: '1px solid var(--gray-200)', boxShadow: '0 4px 16px rgba(0,0,0,0.025)' }}>
              <div className="card-header" style={{ padding: '16px 22px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>📊 Pipeline Editorial OMP (Obras en Proceso)</h3>
                <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
                  {statusStats.filter(s => s.count > 0).map(s => (
                    <span key={s.key} className="badge" style={{ background: `${s.color}15`, color: s.color, fontWeight: 700 }}>
                      {s.label}: {s.count}
                    </span>
                  ))}
                </div>
              </div>
              <div className="card-body" style={{ padding: '16px 22px 18px' }}>
                <div className="pipeline-bar" style={{ height: '56px' }}>
                  {pipelineStats.map(stage => (
                    <div
                      key={stage.key}
                      className={`pipeline-step ${stage.count > 0 ? 'active' : 'pending'}`}
                      style={{
                        background: stage.count > 0 ? '#09843B' : undefined,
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
                      fontSize: '10px', color: stageFilter === stage.key ? '#09843B' : 'var(--gray-500)',
                      fontWeight: stageFilter === stage.key ? 700 : 500,
                      textAlign: 'center', flex: 1,
                    }}>
                      {stage.label.split(' ').slice(0, 2).join(' ')}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Barra unificada de búsqueda, estados y filtros */}
            <div
              style={{
                background: 'white',
                borderRadius: '16px',
                border: '1px solid var(--gray-200)',
                padding: '16px 20px',
                marginBottom: '18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                boxShadow: '0 2px 10px rgba(0,0,0,0.02)',
              }}
            >
              {/* Fila 1: Búsqueda + Píldoras de estado homologadas */}
              <div className="flex items-center gap-3" style={{ flexWrap: 'wrap' }}>
                <div className="search-bar" style={{ flex: 1, minWidth: '260px', maxWidth: '420px' }}>
                  <Search size={17} className="search-icon" />
                  <input type="text" placeholder="Buscar por título, ISBN o autor..." value={search} onChange={e => setSearch(e.target.value)} />
                </div>
                <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap' }}>
                  {['all', ...BOOK_STATUSES.map(s => s.key)].map(s => {
                    const count = s === 'all'
                      ? booksScopedByYearAndType.length
                      : booksScopedByYearAndType.filter(b => b.status === s).length;
                    if (s !== 'all' && count === 0 && statusFilter !== s) return null;
                    const label = s === 'all' ? `Todos (${count})` : `${statusConfig(s)?.label} (${count})`;
                    const active = statusFilter === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setStatusFilter(s)}
                        style={{
                          padding: '6px 14px',
                          borderRadius: '999px',
                          border: active ? '1.5px solid #09843B' : '1px solid #CBD5E1',
                          background: active ? '#ECFDF5' : 'white',
                          color: active ? '#065F46' : '#475569',
                          fontSize: '12px',
                          fontWeight: active ? 800 : 600,
                          cursor: 'pointer',
                          transition: 'all 0.12s',
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Fila 2: Filtros secundarios + Ordenamiento */}
              <div className="flex items-center gap-3" style={{ flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#64748B', fontSize: '12px' }}>
                  <Filter size={14} />
                  <span style={{ fontWeight: 700 }}>Filtros:</span>
                </div>
                <select
                  value={typeFilter}
                  onChange={e => setTypeFilter(e.target.value)}
                  style={{
                    padding: '6.5px 12px', borderRadius: '8px', border: '1px solid #CBD5E1',
                    fontSize: '12.5px', color: typeFilter !== 'all' ? '#065F46' : '#334155',
                    background: typeFilter !== 'all' ? '#ECFDF5' : 'white',
                    cursor: 'pointer', fontWeight: typeFilter !== 'all' ? 700 : 500,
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
                    padding: '6.5px 12px', borderRadius: '8px', border: '1px solid #CBD5E1',
                    fontSize: '12.5px', color: yearFilter !== 'all' ? '#065F46' : '#334155',
                    background: yearFilter !== 'all' ? '#ECFDF5' : 'white',
                    cursor: 'pointer', fontWeight: yearFilter !== 'all' ? 700 : 500,
                  }}
                >
                  <option value="all">Todos los años</option>
                  {availableYears.map(y => (
                    <option key={y} value={y.toString()}>{y}</option>
                  ))}
                </select>
                {stageFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setStageFilter('all')}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '999px',
                      border: '1px solid #A7F3D0',
                      background: '#ECFDF5',
                      color: '#065F46',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    ✕ Etapa: {stageConfig(stageFilter)?.label}
                  </button>
                )}

                {(typeFilter !== 'all' || yearFilter !== 'all' || stageFilter !== 'all' || statusFilter !== 'all' || search) && (
                  <button
                    type="button"
                    onClick={() => { setTypeFilter('all'); setYearFilter('all'); setStageFilter('all'); setStatusFilter('all'); setSearch(''); }}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '999px',
                      border: '1px solid #FECACA',
                      background: '#FEF2F2',
                      color: '#B91C1C',
                      fontSize: '12px',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    ✕ Limpiar filtros
                  </button>
                )}

                <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <ArrowUpDown size={14} color="#64748B" />
                  <select
                    value={sortBy}
                    onChange={e => setSortBy(e.target.value as SortOption)}
                    style={{
                      padding: '6.5px 12px', borderRadius: '8px', border: '1px solid #CBD5E1',
                      fontSize: '12.5px', color: '#334155', background: 'white',
                      cursor: 'pointer', fontWeight: 600,
                    }}
                  >
                    <option value="recent">Más recientes</option>
                    <option value="cost_desc">Mayor costo OC DataWave ↓</option>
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
                          <th>Costo / OC DataWave</th>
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
                              <td style={{ whiteSpace: 'nowrap' }}>
                                {Number(b.final_cost || 0) > 0 ? (
                                  <div>
                                    <div style={{ fontWeight: 800, fontSize: '12px', color: '#09843B' }}>
                                      {new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(Number(b.final_cost))}
                                    </div>
                                    {b.purchase_order_number && (
                                      <div style={{ fontSize: '10px', color: 'var(--gray-500)', fontFamily: 'monospace' }}>
                                        OC {b.purchase_order_number}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <span style={{ color: 'var(--gray-400)', fontSize: '11.5px' }}>—</span>
                                )}
                              </td>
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
    </div>
  );
}
