'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import {
  Search,
  Download,
  UserPlus,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Tag,
  Plus,
  BookOpen,
  FileWarning,
} from 'lucide-react';

interface AuditItem {
  bookId: string;
  title: string;
  year: number | null;
  isbnDigital: string | null;
  isbnPrint: string | null;
  numChapters: number;
  status: 'exact' | 'zero_in_db' | 'missing_in_db' | 'extra_in_db' | 'mixed_diff' | 'role_diff';
  camCollaborators: Array<{
    fullName: string;
    camRole: string;
    mappedRole: string;
    state: 'matched' | 'in_chapter_only' | 'missing';
  }>;
  dbAuthors: Array<{
    linkId: string;
    personId: string;
    fullName: string;
    cedula: string | null;
    role: string;
    state: 'matched' | 'dual_role_valid' | 'role_diff' | 'extra' | 'duplicate_in_db';
    expectedRole?: string;
  }>;
  chapterAuthorsCount: number;
  missingCompletelyCount: number;
  inChaptersOnlyCount: number;
  extraInDbCount: number;
  duplicateSameRoleCount?: number;
  roleDiffCount: number;
}

interface PendingWork {
  workKey: string;
  title: string;
  subtitle: string | null;
  year: number;
  requestDate: string | null;
  appearDate: string | null;
  isbnDigital: string | null;
  isbnPrint: string | null;
  pageCount: number | null;
  sizeDimensions: string | null;
  productType: string | null;
  materiaDewey: string | null;
  audience: string | null;
  coeditor: string | null;
  isScientificCultural: boolean;
  likelyCartilla: boolean;
  cartillaReasons: string[];
  collaborators: Array<{ fullName: string; mappedRole: string }>;
}

type StatusFilter =
  | 'all_diffs'
  | 'missing'
  | 'zero_in_db'
  | 'extra'
  | 'role_diff'
  | 'exact'
  | 'all';

const STATUS_BADGE: Record<AuditItem['status'], { label: string; bg: string; color: string }> = {
  exact: { label: 'Coincide 100%', bg: '#ECFDF5', color: '#065F46' },
  zero_in_db: { label: 'Sin autores en PubManager (0)', bg: '#FEF2F2', color: '#991B1B' },
  missing_in_db: { label: 'Autor/Editor de menos en PubManager', bg: '#FFFBEB', color: '#92400E' },
  extra_in_db: { label: 'Autor de más / Duplicado en PubManager', bg: '#FFF7ED', color: '#C2410C' },
  mixed_diff: { label: 'Diferencia cruzada (faltan y sobran)', bg: '#FEF2F2', color: '#B91C1C' },
  role_diff: { label: 'Rol distinto (Autor vs Editor/Compilador)', bg: '#F3E8FF', color: '#6B21A8' },
};

export default function CamlibroCollaboratorsAudit({
  canEdit,
  onChanged,
}: {
  canEdit: boolean;
  onChanged?: () => void;
}) {
  const [subView, setSubView] = useState<'collaborators' | 'pending_works'>('collaborators');
  const [audit, setAudit] = useState<{ counts: any; items: AuditItem[]; camlibroUpdatedAt: string | null } | null>(null);
  const [pendingData, setPendingData] = useState<{
    totalPending: number;
    recent2020PlusCount: number;
    works: PendingWork[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  // Collaborators view state
  const [filter, setFilter] = useState<StatusFilter>('all_diffs');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // Pending works (on-demand import) view state
  const [eraFilter, setEraFilter] = useState<'recent' | 'historical' | 'all'>('recent');
  const [kindFilter, setKindFilter] = useState<'all' | 'books_only' | 'cartillas_only'>('all');
  const [pendingSearch, setPendingSearch] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const PAGE_SIZE = 20;

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [auditRes, pendingRes] = await Promise.all([
        fetch('/api/live-sync?action=camlibro-collaborators-audit', { cache: 'no-store' }),
        fetch('/api/live-sync?action=camlibro-pending-works', { cache: 'no-store' }),
      ]);
      if (auditRes.ok) setAudit(await auditRes.json());
      if (pendingRes.ok) setPendingData(await pendingRes.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleReconcile = async (
    bookId: string,
    mode: 'add_missing' | 'sync_roles' | 'remove_link',
    linkId?: string,
    personLabel?: string
  ) => {
    if (mode === 'remove_link' && !window.confirm(`¿Quitar a "${personLabel}" de los autores principales de este libro?`)) {
      return;
    }
    try {
      const key = `${bookId}_${mode}_${linkId || ''}`;
      setBusyKey(key);
      setBanner(null);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reconcile-camlibro-book', bookId, mode, linkId }),
      });
      const data = await res.json();
      if (res.ok) {
        if (mode === 'add_missing') {
          setBanner(`✅ Se agregaron ${data.addedCount} autor(es)/editor(es) faltantes según la Cámara Colombiana del Libro.`);
        } else if (mode === 'sync_roles') {
          setBanner(`✅ Se actualizaron ${data.updatedRoles} rol(es) editoriales (Compilador / Editor / Autor) según la Cámara del Libro.`);
        } else {
          setBanner(`✅ Autor sobrante/duplicado desvinculado del libro.`);
        }
        await loadAll();
        if (onChanged) onChanged();
      } else {
        setBanner(`⚠️ Error al conciliar: ${data.error || 'Intente nuevamente'}`);
      }
    } catch {
      setBanner('⚠️ Error de red ejecutando la conciliación.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleBulkAddAllMissing = async () => {
    try {
      setBusyKey('bulk_add_all');
      setBanner(null);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reconcile-all-missing-camlibro' }),
      });
      const data = await res.json();
      if (res.ok) {
        setBanner(
          `✅ Conciliación masiva completada: ${data.authorLinksInserted} vínculos de autor/editor agregados en ${data.booksUpdated} libros (${data.newPeopleCreated} nuevas fichas creadas en Directorio).`
        );
        await loadAll();
        if (onChanged) onChanged();
      } else {
        setBanner(`⚠️ Error en conciliación masiva: ${data.error || 'Intente nuevamente'}`);
      }
    } catch {
      setBanner('⚠️ Error de red ejecutando la conciliación masiva.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleImportWorks = async (keysToImport: string[]) => {
    if (keysToImport.length === 0) return;
    try {
      setBusyKey('import_works');
      setBanner(null);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'import-selected-camlibro-works', workKeys: keysToImport }),
      });
      const data = await res.json();
      if (res.ok) {
        setBanner(
          `✅ Se incluyeron ${data.importedBooks} obra(s) seleccionada(s) en PubManager junto con ${data.linkedCollaborators} vínculo(s) de autores/compiladores.`
        );
        setSelectedKeys((prev) => {
          const next = new Set(prev);
          keysToImport.forEach((k) => next.delete(k));
          return next;
        });
        await loadAll();
        if (onChanged) onChanged();
      } else {
        setBanner(`⚠️ Error al incluir obras seleccionadas: ${data.error || 'Intente nuevamente'}`);
      }
    } catch {
      setBanner('⚠️ Error de red al incluir las obras seleccionadas.');
    } finally {
      setBusyKey(null);
    }
  };

  const toggleSelectWork = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const filteredItems = useMemo(() => {
    if (!audit?.items) return [];
    const q = search.trim().toLowerCase();
    return audit.items.filter((item) => {
      if (filter === 'all_diffs' && item.status === 'exact') return false;
      if (filter === 'missing' && item.status !== 'missing_in_db' && item.status !== 'mixed_diff') return false;
      if (filter === 'zero_in_db' && item.status !== 'zero_in_db') return false;
      if (filter === 'extra' && item.status !== 'extra_in_db' && item.status !== 'mixed_diff') return false;
      if (filter === 'role_diff' && item.roleDiffCount === 0) return false;
      if (filter === 'exact' && item.status !== 'exact') return false;

      if (q) {
        const inTitle = item.title.toLowerCase().includes(q);
        const inIsbn =
          (item.isbnDigital || '').toLowerCase().includes(q) || (item.isbnPrint || '').toLowerCase().includes(q);
        const inCam = item.camCollaborators.some((c) => c.fullName.toLowerCase().includes(q));
        const inDb = item.dbAuthors.some((d) => d.fullName.toLowerCase().includes(q));
        if (!inTitle && !inIsbn && !inCam && !inDb) return false;
      }
      return true;
    });
  }, [audit, filter, search]);

  const filteredPendingWorks = useMemo(() => {
    if (!pendingData?.works) return [];
    const q = pendingSearch.trim().toLowerCase();
    return pendingData.works.filter((w) => {
      if (eraFilter === 'recent' && w.year < 2020) return false;
      if (eraFilter === 'historical' && w.year >= 2020) return false;
      if (kindFilter === 'books_only' && w.likelyCartilla) return false;
      if (kindFilter === 'cartillas_only' && !w.likelyCartilla) return false;
      if (q) {
        const inTitle = w.title.toLowerCase().includes(q) || (w.subtitle || '').toLowerCase().includes(q);
        const inIsbn =
          (w.isbnDigital || '').toLowerCase().includes(q) || (w.isbnPrint || '').toLowerCase().includes(q);
        const inCol = w.collaborators.some((c) => c.fullName.toLowerCase().includes(q));
        if (!inTitle && !inIsbn && !inCol) return false;
      }
      return true;
    });
  }, [pendingData, eraFilter, kindFilter, pendingSearch]);

  useEffect(() => {
    setPage(1);
  }, [filter, search]);

  const totalPages = Math.ceil(filteredItems.length / PAGE_SIZE);
  const paginated = filteredItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const exportAuditExcel = () => {
    if (!audit?.items) return;
    const rows = audit.items.map((it, idx) => ({
      'N°': idx + 1,
      'Estado Auditoría': STATUS_BADGE[it.status].label,
      'Año': it.year || '',
      'Título del Libro': it.title,
      'ISBN Digital': it.isbnDigital || '',
      'ISBN Impreso': it.isbnPrint || '',
      'Total Cámara del Libro': it.camCollaborators.length,
      'Total PubManager (Libro)': it.dbAuthors.length,
      'Autores en Capítulos': it.chapterAuthorsCount,
      'Faltan en PubManager (Autor de menos)': it.camCollaborators
        .filter((c) => c.state === 'missing')
        .map((c) => `${c.fullName} (${c.mappedRole})`)
        .join('; '),
      'Están solo en Capítulos (Obra compilada)': it.camCollaborators
        .filter((c) => c.state === 'in_chapter_only')
        .map((c) => `${c.fullName} (${c.mappedRole})`)
        .join('; '),
      'Sobran o Duplicados en PubManager (Autor de más)': it.dbAuthors
        .filter((d) => d.state === 'extra' || d.state === 'duplicate_in_db')
        .map((d) => `${d.fullName} (${d.role}${d.state === 'duplicate_in_db' ? ' - DUPLICADO' : ''})`)
        .join('; '),
      'Diferencias de Rol Editorial': it.dbAuthors
        .filter((d) => d.state === 'role_diff')
        .map((d) => `${d.fullName}: PubManager="${d.role}" vs Cámara="${d.expectedRole}"`)
        .join('; '),
      'Lista Completa Cámara del Libro': it.camCollaborators.map((c) => `${c.fullName} (${c.camRole})`).join('; '),
      'Lista Completa PubManager': it.dbAuthors.map((d) => `${d.fullName} (${d.role})`).join('; '),
    }));

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Auditoría Autores ISBN');
    XLSX.writeFile(wb, `Auditoria_Autores_CamaraLibro_vs_PubManager_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  if (loading) {
    return (
      <div style={{ padding: '48px', textAlign: 'center', color: 'var(--gray-500)' }}>
        Consultando datos oficiales de la Cámara Colombiana del Libro...
      </div>
    );
  }

  if (!audit) {
    return (
      <div className="card">
        <div className="card-body">No se pudo cargar la auditoría de la Cámara del Libro.</div>
      </div>
    );
  }

  const c = audit.counts;
  const totalDiffs = c.totalCrossedBooks - c.exact;

  return (
    <div>
      {/* Selector superior entre las dos herramientas de Cámara del Libro */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '18px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn ${subView === 'collaborators' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setSubView('collaborators')}
        >
          👥 Cruce de Autores / Editores ({c.totalCrossedBooks} libros)
        </button>
        <button
          type="button"
          className={`btn ${subView === 'pending_works' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setSubView('pending_works')}
        >
          📥 ISBNs en Cámara no incluidos aún ({pendingData?.recent2020PlusCount || 0} de 2020–2026)
        </button>
      </div>

      {banner && (
        <div
          style={{
            marginBottom: '16px',
            padding: '12px 16px',
            borderRadius: '12px',
            background: banner.startsWith('✅') ? '#ECFDF5' : '#FFFBEB',
            border: `1px solid ${banner.startsWith('✅') ? '#A7F3D0' : '#FDE68A'}`,
            color: banner.startsWith('✅') ? '#065F46' : '#92400E',
            fontSize: '13px',
            fontWeight: 700,
          }}
        >
          {banner}
        </div>
      )}

      {/* ===================== VISTA 2: BANDEJA BAJO DEMANDA DE ISBNs NO INCLUIDOS ===================== */}
      {subView === 'pending_works' && (
        <div>
          <div
            style={{
              marginBottom: '16px',
              padding: '14px 18px',
              borderRadius: '12px',
              background: '#F8FAFC',
              border: '1px solid var(--gray-200)',
              fontSize: '13px',
              color: 'var(--gray-700)',
            }}
          >
            <strong>Importación 100% manual bajo tu criterio:</strong> Aquí aparecen las obras registradas en{' '}
            <code>Libros ISBN.csv</code> que aún no están en la tabla <code>books</code>. El sistema marca con alerta
            ámbar las que parecen <strong>Cartillas / Folletos / Guías Ondas</strong> (por tener menos de 49 páginas,
            tipo <em>Folleto/Cuaderno</em> o público escolar) para que solo incluyas los libros que tú decidas.
          </div>

          <div className="card mb-6">
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${eraFilter === 'recent' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setEraFilter('recent')}
                  >
                    📅 2020 – 2026 ({pendingData?.recent2020PlusCount || 0})
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${eraFilter === 'historical' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setEraFilter('historical')}
                  >
                    🏛️ Históricos 2001 – 2019 ({(pendingData?.totalPending || 0) - (pendingData?.recent2020PlusCount || 0)})
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${eraFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setEraFilter('all')}
                  >
                    Todos ({pendingData?.totalPending || 0})
                  </button>
                  <span style={{ borderLeft: '1px solid var(--gray-200)', margin: '0 4px' }} />
                  <button
                    type="button"
                    className={`btn btn-sm ${kindFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setKindFilter('all')}
                  >
                    Todos los formatos
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${kindFilter === 'books_only' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setKindFilter('books_only')}
                  >
                    📗 Solo perfil Libro
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${kindFilter === 'cartillas_only' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setKindFilter('cartillas_only')}
                  >
                    ⚠️ Posibles Cartillas / Ondas
                  </button>
                </div>

                {canEdit && selectedKeys.size > 0 && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busyKey !== null}
                    onClick={() => handleImportWorks(Array.from(selectedKeys))}
                  >
                    <Plus size={14} />{' '}
                    {busyKey === 'import_works'
                      ? 'Incluyendo obras...'
                      : `Incluir ${selectedKeys.size} seleccionada(s) en PubManager`}
                  </button>
                )}
              </div>

              <div className="search-bar" style={{ maxWidth: '480px' }}>
                <Search size={17} className="search-icon" />
                <input
                  type="text"
                  placeholder="Buscar por ISBN (ej. 978-628-7852-15-0), título o autor..."
                  value={pendingSearch}
                  onChange={(e) => setPendingSearch(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {filteredPendingWorks.length === 0 ? (
              <div className="card">
                <div className="card-body" style={{ textAlign: 'center', color: 'var(--gray-500)', padding: '32px' }}>
                  No hay obras pendientes para este filtro.
                </div>
              </div>
            ) : (
              filteredPendingWorks.map((w) => {
                const isSelected = selectedKeys.has(w.workKey);
                return (
                  <div
                    key={w.workKey}
                    className="card"
                    style={{
                      borderLeft: `4px solid ${w.likelyCartilla ? '#D97706' : 'var(--primary)'}`,
                      background: isSelected ? '#F0FDF4' : 'white',
                    }}
                  >
                    <div className="card-body" style={{ padding: '15px 18px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '14px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', flex: 1, minWidth: '280px' }}>
                          {canEdit && (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectWork(w.workKey)}
                              style={{ width: '17px', height: '17px', marginTop: '4px', cursor: 'pointer' }}
                            />
                          )}
                          <div>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '4px' }}>
                              <span className="badge badge-neutral">{w.year || 'S/F'}</span>
                              {w.likelyCartilla ? (
                                <span
                                  className="badge"
                                  style={{ background: '#FEF3C7', color: '#92400E', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                >
                                  <FileWarning size={12} /> Posible Cartilla / Guía ({w.cartillaReasons.join(' · ')})
                                </span>
                              ) : (
                                <span
                                  className="badge"
                                  style={{ background: '#ECFDF5', color: '#065F46', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                >
                                  <BookOpen size={12} /> Libro{w.pageCount ? ` (${w.pageCount} págs.)` : ' (Edición digital)'}
                                </span>
                              )}
                              {w.pageCount && w.likelyCartilla && (
                                <span className="badge badge-neutral">{w.pageCount} págs.</span>
                              )}
                              {w.coeditor && (
                                <span className="badge badge-info">Coedición: {w.coeditor}</span>
                              )}
                            </div>

                            <h4 style={{ margin: '2px 0', fontSize: '15px', fontWeight: 700, color: 'var(--gray-900)' }}>
                              {w.title}
                            </h4>
                            {w.subtitle && (
                              <div style={{ fontSize: '12.5px', color: 'var(--gray-600)', fontStyle: 'italic' }}>
                                {w.subtitle}
                              </div>
                            )}
                            <div style={{ fontFamily: 'monospace', fontSize: '12px', color: 'var(--gray-600)', marginTop: '4px' }}>
                              {w.isbnDigital ? `ISBN Digital: ${w.isbnDigital}` : ''}
                              {w.isbnDigital && w.isbnPrint ? ' · ' : ''}
                              {w.isbnPrint ? `ISBN Impreso: ${w.isbnPrint}` : ''}
                              {w.requestDate ? ` · Solicitud: ${w.requestDate}` : ''}
                            </div>
                            {w.collaborators.length > 0 && (
                              <div style={{ fontSize: '12px', color: 'var(--gray-600)', marginTop: '6px' }}>
                                <strong>Colaboradores ({w.collaborators.length}):</strong>{' '}
                                {w.collaborators
                                  .slice(0, 6)
                                  .map((col) => `${col.fullName} (${col.mappedRole})`)
                                  .join(', ')}
                                {w.collaborators.length > 6 ? ` y ${w.collaborators.length - 6} más` : ''}
                              </div>
                            )}
                          </div>
                        </div>

                        {canEdit && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busyKey !== null}
                            onClick={() => handleImportWorks([w.workKey])}
                          >
                            <Plus size={14} /> Incluir en PubManager
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ===================== VISTA 1: CRUCE DE AUTORES / EDITORES ===================== */}
      {subView === 'collaborators' && (
        <>
          <div className="stats-grid mb-6">
            <div className="stat-card" style={{ cursor: 'pointer' }} onClick={() => setFilter('all')}>
              <div className="stat-info">
                <h4>Libros Cruzados (ISBN)</h4>
                <div className="stat-value">{c.totalCrossedBooks}</div>
                <div className="stat-subtitle">{c.exact} coinciden al 100%</div>
              </div>
            </div>
            <div className="stat-card" style={{ cursor: 'pointer' }} onClick={() => setFilter('missing')}>
              <div className="stat-info">
                <h4>Autor / Editor de menos</h4>
                <div className="stat-value" style={{ color: '#B45309' }}>
                  {c.missingInDb + c.mixedDiff + c.zeroInDb}
                </div>
                <div className="stat-subtitle">{c.zeroInDb} libros tienen 0 autores en DB</div>
              </div>
            </div>
            <div className="stat-card" style={{ cursor: 'pointer' }} onClick={() => setFilter('extra')}>
              <div className="stat-info">
                <h4>Autor de más / Duplicado</h4>
                <div className="stat-value" style={{ color: '#C2410C' }}>
                  {c.extraInDb + c.mixedDiff}
                </div>
                <div className="stat-subtitle">En PubManager pero no en Cámara</div>
              </div>
            </div>
            <div className="stat-card" style={{ cursor: 'pointer' }} onClick={() => setFilter('role_diff')}>
              <div className="stat-info">
                <h4>Diferencia de Rol</h4>
                <div className="stat-value" style={{ color: '#6B21A8' }}>
                  {audit.items.filter((i) => i.roleDiffCount > 0).length}
                </div>
                <div className="stat-subtitle">Autor vs. Compilador / Editor</div>
              </div>
            </div>
          </div>

          <div className="card mb-6">
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
                  {[
                    { key: 'all_diffs' as const, label: `⚠️ Con diferencias (${totalDiffs})` },
                    { key: 'zero_in_db' as const, label: `🚨 Sin autores en DB (${c.zeroInDb})` },
                    { key: 'missing' as const, label: `➖ Faltan en DB (${c.missingInDb + c.mixedDiff})` },
                    { key: 'extra' as const, label: `➕ Sobran / Duplicados (${c.extraInDb + c.mixedDiff})` },
                    { key: 'role_diff' as const, label: `🏷️ Rol distinto (${audit.items.filter((i) => i.roleDiffCount > 0).length})` },
                    { key: 'exact' as const, label: `✅ Exactos (${c.exact})` },
                  ].map((btn) => (
                    <button
                      key={btn.key}
                      type="button"
                      className={`btn btn-sm ${filter === btn.key ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => setFilter(btn.key)}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>

                <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
                  {canEdit && c.missingInDb + c.mixedDiff + c.zeroInDb > 0 && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busyKey !== null}
                      onClick={handleBulkAddAllMissing}
                    >
                      <UserPlus size={14} />{' '}
                      {busyKey === 'bulk_add_all'
                        ? 'Agregando todos los faltantes...'
                        : '+ Agregar todos los faltantes'}
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={loadAll}>
                    <RefreshCw size={14} /> Recalcular cruce
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={exportAuditExcel}>
                    <Download size={14} /> Exportar Auditoría Excel
                  </button>
                </div>
              </div>

              <div className="search-bar" style={{ maxWidth: '480px' }}>
                <Search size={17} className="search-icon" />
                <input
                  type="text"
                  placeholder="Buscar por título, ISBN o nombre de autor/editor..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {paginated.map((item) => {
              const st = STATUS_BADGE[item.status];
              return (
                <div key={item.bookId} className="card" style={{ borderLeft: `4px solid ${st.color}` }}>
                  <div className="card-body" style={{ padding: '16px 20px' }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '12px',
                        flexWrap: 'wrap',
                        marginBottom: '12px',
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span
                            className="badge"
                            style={{ background: st.bg, color: st.color, fontWeight: 700, fontSize: '11.5px' }}
                          >
                            {item.status === 'exact' ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}{' '}
                            {st.label}
                          </span>
                          {item.year && <span className="badge badge-neutral">{item.year}</span>}
                          {item.numChapters > 0 && (
                            <span className="badge badge-info">
                              {item.numChapters} cap. ({item.chapterAuthorsCount} autores en capítulos)
                            </span>
                          )}
                        </div>
                        <h4 style={{ margin: '6px 0 2px', fontSize: '15px', fontWeight: 700, color: 'var(--gray-800)' }}>
                          {item.title}
                        </h4>
                        <div style={{ fontFamily: 'monospace', fontSize: '11.5px', color: 'var(--gray-500)' }}>
                          {item.isbnDigital ? `Digital: ${item.isbnDigital}` : ''}
                          {item.isbnPrint ? ` · Impreso: ${item.isbnPrint}` : ''}
                        </div>
                      </div>

                      <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
                        {canEdit && item.missingCompletelyCount > 0 && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busyKey !== null}
                            onClick={() => handleReconcile(item.bookId, 'add_missing')}
                          >
                            <UserPlus size={13} />{' '}
                            {busyKey === `${item.bookId}_add_missing_`
                              ? 'Agregando...'
                              : `+ Agregar ${item.missingCompletelyCount} faltante(s)`}
                          </button>
                        )}
                        {canEdit && item.roleDiffCount > 0 && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={busyKey !== null}
                            onClick={() => handleReconcile(item.bookId, 'sync_roles')}
                          >
                            <Tag size={13} />{' '}
                            {busyKey === `${item.bookId}_sync_roles_`
                              ? 'Actualizando...'
                              : `Igualar ${item.roleDiffCount} rol(es)`}
                          </button>
                        )}
                        <Link href={`/books/${item.bookId}`} className="btn btn-secondary btn-sm">
                          Ver ficha <ExternalLink size={13} />
                        </Link>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                        gap: '16px',
                        background: 'var(--gray-50)',
                        padding: '12px 14px',
                        borderRadius: '10px',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--gray-700)', marginBottom: '8px' }}>
                          🏛️ Cámara Colombiana del Libro ({item.camCollaborators.length})
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {item.camCollaborators.map((col, idx) => {
                            const bg =
                              col.state === 'missing'
                                ? '#FEE2E2'
                                : col.state === 'in_chapter_only'
                                  ? '#E0F2FE'
                                  : '#FFFFFF';
                            const border =
                              col.state === 'missing'
                                ? '#FCA5A5'
                                : col.state === 'in_chapter_only'
                                  ? '#7DD3FC'
                                  : 'var(--gray-200)';
                            const color =
                              col.state === 'missing'
                                ? '#991B1B'
                                : col.state === 'in_chapter_only'
                                  ? '#0369A1'
                                  : 'var(--gray-800)';
                            return (
                              <span
                                key={idx}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '4px 8px',
                                  borderRadius: '6px',
                                  fontSize: '12px',
                                  background: bg,
                                  border: `1px solid ${border}`,
                                  color,
                                  fontWeight: col.state === 'missing' ? 700 : 500,
                                }}
                              >
                                {col.fullName}{' '}
                                <strong style={{ fontSize: '10.5px', opacity: 0.85 }}>({col.mappedRole})</strong>
                                {col.state === 'missing' && (
                                  <span style={{ fontSize: '10px', background: '#991B1B', color: 'white', padding: '1px 4px', borderRadius: '4px' }}>
                                    FALTA
                                  </span>
                                )}
                                {col.state === 'in_chapter_only' && (
                                  <span style={{ fontSize: '10px', background: '#0284C7', color: 'white', padding: '1px 4px', borderRadius: '4px' }}>
                                    EN CAPÍTULO
                                  </span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--gray-700)', marginBottom: '8px' }}>
                          💻 PubManager — Nivel Libro ({item.dbAuthors.length})
                        </div>
                        {item.dbAuthors.length === 0 ? (
                          <div style={{ fontSize: '12px', color: '#991B1B', fontStyle: 'italic' }}>
                            Ningún autor/editor vinculado a nivel de libro en PubManager.
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            {item.dbAuthors.map((d) => {
                              const isExtra = d.state === 'extra' || d.state === 'duplicate_in_db';
                              const isRoleDiff = d.state === 'role_diff';
                              const isDualValid = d.state === 'dual_role_valid';
                              const bg = isExtra
                                ? '#FFEDD5'
                                : isRoleDiff
                                  ? '#F3E8FF'
                                  : isDualValid
                                    ? '#ECFDF5'
                                    : '#FFFFFF';
                              const border = isExtra
                                ? '#FDBA74'
                                : isRoleDiff
                                  ? '#D8B4FE'
                                  : isDualValid
                                    ? '#6EE7B7'
                                    : 'var(--gray-200)';
                              const color = isExtra
                                ? '#9A3412'
                                : isRoleDiff
                                  ? '#6B21A8'
                                  : isDualValid
                                    ? '#065F46'
                                    : 'var(--gray-800)';
                              return (
                                <span
                                  key={d.linkId}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    padding: '4px 8px',
                                    borderRadius: '6px',
                                    fontSize: '12px',
                                    background: bg,
                                    border: `1px solid ${border}`,
                                    color,
                                    fontWeight: isExtra || isRoleDiff || isDualValid ? 700 : 500,
                                  }}
                                >
                                  {d.fullName}{' '}
                                  <strong style={{ fontSize: '10.5px', opacity: 0.85 }}>
                                    ({d.role}
                                    {isRoleDiff ? ` → Cámara: ${d.expectedRole}` : ''})
                                  </strong>
                                  {isDualValid && (
                                    <span style={{ fontSize: '10px', background: '#059669', color: 'white', padding: '1px 4px', borderRadius: '4px' }}>
                                      DOBLE ROL
                                    </span>
                                  )}
                                  {d.state === 'duplicate_in_db' && (
                                    <span style={{ fontSize: '10px', background: '#C2410C', color: 'white', padding: '1px 4px', borderRadius: '4px' }}>
                                      MISMO ROL x2
                                    </span>
                                  )}
                                  {d.state === 'extra' && (
                                    <span style={{ fontSize: '10px', background: '#EA580C', color: 'white', padding: '1px 4px', borderRadius: '4px' }}>
                                      DE MÁS
                                    </span>
                                  )}
                                  {canEdit && isExtra && (
                                    <button
                                      type="button"
                                      onClick={() => handleReconcile(item.bookId, 'remove_link', d.linkId, d.fullName)}
                                      disabled={busyKey !== null}
                                      title="Quitar este registro sobrante/duplicado del libro"
                                      style={{
                                        border: 'none',
                                        background: 'transparent',
                                        cursor: 'pointer',
                                        padding: '0 2px',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        color: '#B91C1C',
                                      }}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '12px', marginTop: '20px' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Anterior
              </button>
              <span style={{ fontSize: '13px', color: 'var(--gray-600)' }}>
                Página <strong>{page}</strong> de <strong>{totalPages}</strong> ({filteredItems.length} libros)
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Siguiente
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
