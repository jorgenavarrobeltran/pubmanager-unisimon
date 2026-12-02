'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  ShieldCheck,
  AlertTriangle,
  XOctagon,
  CheckCircle2,
  Search,
  Download,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

interface MincienciasPreventiveAuditorProps {
  defaultKind?: 'ALL' | 'LIBRO' | 'CAPITULO' | 'ARTICULO_SCOPUS';
}

export default function MincienciasPreventiveAuditor({ defaultKind = 'ALL' }: MincienciasPreventiveAuditorProps) {
  const { profile } = useAuth();
  const canVerify = ['admin', 'director', 'editor_libros', 'coord_proyectos', 'apoyo_metrik', 'apoyo_aliado'].includes(
    profile?.role || ''
  );

  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<any[]>([]);
  const [kindFilter, setKindFilter] = useState<'ALL' | 'LIBRO' | 'CAPITULO' | 'ARTICULO_SCOPUS'>(defaultKind);
  const [semaphoreFilter, setSemaphoreFilter] = useState<'ALL' | 'BLOQUEO_EXISTENCIA' | 'RIESGO_SUBSANABLE' | 'LISTO_METRIK'>('ALL');
  const [facultyFilter, setFacultyFilter] = useState<string>('ALL');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const PAGE_SIZE = 25;

  const loadAudit = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/minciencias-audit', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setProducts(json.products || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAudit();
  }, [loadAudit]);

  useEffect(() => {
    setPage(1);
  }, [kindFilter, semaphoreFilter, facultyFilter, yearFilter, search]);

  const faculties = useMemo(() => {
    const s = new Set<string>();
    products.forEach((p) => p.faculty && s.add(p.faculty));
    return Array.from(s).sort();
  }, [products]);

  const years = useMemo(() => {
    const s = new Set<number>();
    products.forEach((p) => p.year && s.add(Number(p.year)));
    return Array.from(s).sort((a, b) => b - a);
  }, [products]);

  // Base filtrada por tipo/facultad/año/búsqueda para KPIs reactivos
  const baseFiltered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return products.filter((p) => {
      if (kindFilter !== 'ALL' && p.kind !== kindFilter) return false;
      if (facultyFilter !== 'ALL' && p.faculty !== facultyFilter) return false;
      if (yearFilter !== 'ALL' && String(p.year) !== yearFilter) return false;
      if (q) {
        const hay = `${p.code} ${p.title} ${p.authors} ${p.identifier} ${p.faculty}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, kindFilter, facultyFilter, yearFilter, search]);

  const tableRows = useMemo(() => {
    if (semaphoreFilter === 'ALL') return baseFiltered;
    return baseFiltered.filter((p) => p.semaphore === semaphoreFilter);
  }, [baseFiltered, semaphoreFilter]);

  const kpis = useMemo(() => {
    const total = baseFiltered.length;
    const ready = baseFiltered.filter((p) => p.semaphore === 'LISTO_METRIK').length;
    const warn = baseFiltered.filter((p) => p.semaphore === 'RIESGO_SUBSANABLE').length;
    const block = baseFiltered.filter((p) => p.semaphore === 'BLOQUEO_EXISTENCIA').length;
    const pct = total > 0 ? Math.round((ready / total) * 100) : 100;
    return { total, ready, warn, block, pct };
  }, [baseFiltered]);

  const toggleManualFlag = async (p: any, field: 'peerReviewVerified' | 'legalDepositVerified' | 'fundingCreditVerified' | 'affiliationVerified' | 'metrikReadyOverride') => {
    if (!canVerify) return;
    setSavingKey(p.productKey);
    const nextManual = {
      ...p.manual,
      [field]: !p.manual[field],
    };
    try {
      const res = await fetch('/api/minciencias-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productKey: p.productKey,
          productKind: p.kind,
          targetTier: p.targetTier,
          ...nextManual,
        }),
      });
      if (res.ok) {
        await loadAudit();
      }
    } finally {
      setSavingKey(null);
    }
  };

  const handleExportMetrikExcel = () => {
    const rows = tableRows.map((p) => ({
      Tipologia: p.kind,
      Categoria_Objetivo_Minciencias: p.targetTier,
      Semaforo_Convocatoria: p.semaphore,
      Ano: p.year,
      Codigo: p.code,
      Identificador_ISBN_DOI: p.identifier,
      Titulo_Producto: p.title,
      Autores_Unisimon: p.authors,
      Facultad: p.faculty,
      Bloqueos_Existencia: (p.blockers || []).join(' | ') || 'Ninguno',
      Alertas_Subsanables_Calidad: (p.warnings || []).join(' | ') || 'Ninguna',
      Aval_Manual_MetriK: p.manual?.metrikReadyOverride ? 'SI' : 'NO',
      Enlace_Repositorio_DOI: p.url || '',
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Auditoria_Minciencias_MetriK');
    XLSX.writeFile(wb, `Auditor_Preventivo_Minciencias_MetriK_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const totalPages = Math.max(1, Math.ceil(tableRows.length / PAGE_SIZE));
  const pagedRows = tableRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* ─── ENCABEZADO DEL AUDITOR PREVENTIVO ─── */}
      <div
        className="card"
        style={{
          padding: '18px 22px',
          background: 'linear-gradient(135deg, #F0FDF4 0%, #FFFFFF 100%)',
          border: '1px solid #BBF7D0',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '14px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '11.5px', fontWeight: 800, color: '#065F46', textTransform: 'uppercase' }}>
            <ShieldCheck size={15} /> Auditor Preventivo Convocatoria Minciencias · Existencia y Calidad (Metri-K)
          </div>
          <h3 style={{ fontSize: '17px', fontWeight: 800, color: '#0F172A', margin: '4px 0 2px' }}>
            Semáforo Pre-Corte de Productos Bibliográficos (Libros, Capítulos y Artículos Scopus)
          </h3>
          <p style={{ fontSize: '12.5px', color: '#475569', margin: 0 }}>
            Detecta antes de la ventana de medición cualquier obra sin ISBN, cruce Cámara del Libro, enlace Bonga, pares externos, créditos de proyecto o afiliación `AF-ID` Unisimón.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={loadAudit}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 13px',
              borderRadius: '9px',
              border: '1px solid #CBD5E1',
              background: 'white',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={14} color="#09843B" /> Re-evaluar Catálogo
          </button>
          <button
            type="button"
            onClick={handleExportMetrikExcel}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              borderRadius: '9px',
              border: 'none',
              background: '#09843B',
              color: 'white',
              fontSize: '12px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            <Download size={14} /> Exportar Matriz Metri-K (.xlsx)
          </button>
        </div>
      </div>

      {/* ─── 4 TARJETAS KPI REACTIVAS DEL SEMÁFORO ─── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
        <div
          onClick={() => setSemaphoreFilter('ALL')}
          className="card"
          style={{
            padding: '15px 18px',
            cursor: 'pointer',
            borderLeft: '4px solid #0F172A',
            outline: semaphoreFilter === 'ALL' ? '2px solid #0F172A' : 'none',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
            Productos Auditados
          </div>
          <div style={{ fontSize: '26px', fontWeight: 900, color: '#0F172A', marginTop: '4px' }}>
            {kpis.total.toLocaleString('es-CO')}
          </div>
          <div style={{ fontSize: '12px', color: '#475569' }}>Índice de Alistamiento: {kpis.pct}%</div>
        </div>

        <div
          onClick={() => setSemaphoreFilter('LISTO_METRIK')}
          className="card"
          style={{
            padding: '15px 18px',
            cursor: 'pointer',
            borderLeft: '4px solid #09843B',
            outline: semaphoreFilter === 'LISTO_METRIK' ? '2px solid #09843B' : 'none',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase' }}>
            🟢 Listos para Metri-K
          </div>
          <div style={{ fontSize: '26px', fontWeight: 900, color: '#09843B', marginTop: '4px' }}>
            {kpis.ready.toLocaleString('es-CO')}
          </div>
          <div style={{ fontSize: '12px', color: '#166534' }}>Existencia + Calidad verificadas</div>
        </div>

        <div
          onClick={() => setSemaphoreFilter('RIESGO_SUBSANABLE')}
          className="card"
          style={{
            padding: '15px 18px',
            cursor: 'pointer',
            borderLeft: '4px solid #D97706',
            outline: semaphoreFilter === 'RIESGO_SUBSANABLE' ? '2px solid #D97706' : 'none',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#B45309', textTransform: 'uppercase' }}>
            🟡 Riesgo Subsanable (Calidad)
          </div>
          <div style={{ fontSize: '26px', fontWeight: 900, color: '#D97706', marginTop: '4px' }}>
            {kpis.warn.toLocaleString('es-CO')}
          </div>
          <div style={{ fontSize: '12px', color: '#B45309' }}>Falta soporte Bonga, Pares o Crédito</div>
        </div>

        <div
          onClick={() => setSemaphoreFilter('BLOQUEO_EXISTENCIA')}
          className="card"
          style={{
            padding: '15px 18px',
            cursor: 'pointer',
            borderLeft: '4px solid #DC2626',
            outline: semaphoreFilter === 'BLOQUEO_EXISTENCIA' ? '2px solid #DC2626' : 'none',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#991B1B', textTransform: 'uppercase' }}>
            🔴 Bloqueo de Existencia
          </div>
          <div style={{ fontSize: '26px', fontWeight: 900, color: '#DC2626', marginTop: '4px' }}>
            {kpis.block.toLocaleString('es-CO')}
          </div>
          <div style={{ fontSize: '12px', color: '#991B1B' }}>Sin ISBN / ISSN o sin autor vinculado</div>
        </div>
      </div>

      {/* ─── BARRA DE FILTROS ─── */}
      <div className="card" style={{ padding: '12px 16px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {[
            { id: 'ALL', label: 'Todos los Productos' },
            { id: 'LIBRO', label: 'Libros de Investigación' },
            { id: 'CAPITULO', label: 'Capítulos de Libro' },
            { id: 'ARTICULO_SCOPUS', label: 'Artículos Scopus (2021–2026)' },
          ].map((k) => (
            <button
              key={k.id}
              type="button"
              onClick={() => setKindFilter(k.id as any)}
              style={{
                padding: '6px 12px',
                borderRadius: '999px',
                border: kindFilter === k.id ? '1px solid #09843B' : '1px solid #E2E8F0',
                background: kindFilter === k.id ? '#ECFDF5' : '#F8FAFC',
                color: kindFilter === k.id ? '#065F46' : '#475569',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {k.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            value={facultyFilter}
            onChange={(e) => setFacultyFilter(e.target.value)}
            style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12px', background: 'white' }}
          >
            <option value="ALL">Todas las Facultades</option>
            {faculties.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>

          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12px', background: 'white' }}
          >
            <option value="ALL">Todos los Años</option>
            {years.map((y) => (
              <option key={y} value={String(y)}>
                Año {y}
              </option>
            ))}
          </select>

          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: '9px', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar título, ISBN, DOI, autor..."
              style={{ padding: '7px 11px 7px 29px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12px', width: '220px' }}
            />
          </div>
        </div>
      </div>

      {/* ─── TABLA DE AUDITORÍA Y SUBSANACIÓN EN 1 CLIC ─── */}
      <div className="card" style={{ padding: '16px', overflowX: 'auto' }}>
        {loading ? (
          <div style={{ padding: '36px', textAlign: 'center', color: '#64748B' }}>
            Auditando requisitos de Existencia y Calidad Minciencias en PostgreSQL...
          </div>
        ) : (
          <>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Semáforo / Cat.</th>
                  <th>Tipo / Año</th>
                  <th>Producto Bibliográfico & Autores</th>
                  <th>Hallazgos / Soportes Pendientes</th>
                  <th>Checklist Subsanación (1-Clic)</th>
                </tr>
              </thead>
              <tbody>
                {pagedRows.map((p) => {
                  const semBadge =
                    p.semaphore === 'LISTO_METRIK'
                      ? { bg: '#ECFDF5', color: '#065F46', icon: CheckCircle2, label: 'Listo Metri-K' }
                      : p.semaphore === 'RIESGO_SUBSANABLE'
                        ? { bg: '#FFFBEB', color: '#B45309', icon: AlertTriangle, label: 'Subsanable' }
                        : { bg: '#FEF2F2', color: '#991B1B', icon: XOctagon, label: 'Bloqueo Exist.' };
                  const SemIcon = semBadge.icon;

                  return (
                    <tr key={p.productKey}>
                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '3px 9px',
                            borderRadius: '999px',
                            background: semBadge.bg,
                            color: semBadge.color,
                            fontSize: '11px',
                            fontWeight: 800,
                          }}
                        >
                          <SemIcon size={12} /> {semBadge.label}
                        </span>
                        <div style={{ fontSize: '11px', fontWeight: 800, color: '#475569', marginTop: '4px' }}>
                          Meta: {p.targetTier}
                        </div>
                      </td>

                      <td>
                        <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#0F172A' }}>{p.kind}</div>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>Año {p.year}</div>
                        <div style={{ fontSize: '10.5px', color: '#09843B', fontWeight: 700 }}>{p.identifier}</div>
                      </td>

                      <td style={{ maxWidth: '340px' }}>
                        <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#0F172A', lineHeight: 1.35 }}>
                          {p.title}
                        </div>
                        <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '2px' }}>
                          {p.authors} · <span style={{ color: '#64748B' }}>{p.faculty}</span>
                        </div>
                        {p.url && (
                          <a
                            href={p.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '11px',
                              color: '#09843B',
                              fontWeight: 700,
                              textDecoration: 'none',
                              marginTop: '3px',
                            }}
                          >
                            <ExternalLink size={11} /> Ver Bonga / DOI
                          </a>
                        )}
                      </td>

                      <td style={{ maxWidth: '280px' }}>
                        {p.blockers.length === 0 && p.warnings.length === 0 ? (
                          <span style={{ fontSize: '11.5px', color: '#059669', fontWeight: 700 }}>
                            ✓ Todos los soportes en regla
                          </span>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {p.blockers.map((b: string, i: number) => (
                              <span key={i} style={{ fontSize: '11px', color: '#B91C1C', fontWeight: 700 }}>
                                • {b}
                              </span>
                            ))}
                            {p.warnings.map((w: string, i: number) => (
                              <span key={i} style={{ fontSize: '11px', color: '#B45309', fontWeight: 600 }}>
                                • {w}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', maxWidth: '240px' }}>
                          {p.kind !== 'ARTICULO_SCOPUS' && (
                            <>
                              <button
                                type="button"
                                disabled={!canVerify || savingKey === p.productKey}
                                onClick={() => toggleManualFlag(p, 'peerReviewVerified')}
                                style={{
                                  padding: '3px 7px',
                                  borderRadius: '6px',
                                  fontSize: '10.5px',
                                  fontWeight: 700,
                                  cursor: canVerify ? 'pointer' : 'default',
                                  border: p.checks.peerReview ? '1px solid #86EFAC' : '1px solid #CBD5E1',
                                  background: p.checks.peerReview ? '#DCFCE7' : 'white',
                                  color: p.checks.peerReview ? '#166534' : '#475569',
                                }}
                              >
                                {p.checks.peerReview ? '✓ Pares' : 'Pares'}
                              </button>

                              <button
                                type="button"
                                disabled={!canVerify || savingKey === p.productKey}
                                onClick={() => toggleManualFlag(p, 'legalDepositVerified')}
                                style={{
                                  padding: '3px 7px',
                                  borderRadius: '6px',
                                  fontSize: '10.5px',
                                  fontWeight: 700,
                                  cursor: canVerify ? 'pointer' : 'default',
                                  border: p.checks.bongaOrDeposit ? '1px solid #86EFAC' : '1px solid #CBD5E1',
                                  background: p.checks.bongaOrDeposit ? '#DCFCE7' : 'white',
                                  color: p.checks.bongaOrDeposit ? '#166534' : '#475569',
                                }}
                              >
                                {p.checks.bongaOrDeposit ? '✓ Bonga/Dep.' : 'Bonga/Dep.'}
                              </button>

                              <button
                                type="button"
                                disabled={!canVerify || savingKey === p.productKey}
                                onClick={() => toggleManualFlag(p, 'fundingCreditVerified')}
                                style={{
                                  padding: '3px 7px',
                                  borderRadius: '6px',
                                  fontSize: '10.5px',
                                  fontWeight: 700,
                                  cursor: canVerify ? 'pointer' : 'default',
                                  border: p.checks.fundingCredit ? '1px solid #86EFAC' : '1px solid #CBD5E1',
                                  background: p.checks.fundingCredit ? '#DCFCE7' : 'white',
                                  color: p.checks.fundingCredit ? '#166534' : '#475569',
                                }}
                              >
                                {p.checks.fundingCredit ? '✓ Crédito' : 'Crédito'}
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            disabled={!canVerify || savingKey === p.productKey}
                            onClick={() => toggleManualFlag(p, 'metrikReadyOverride')}
                            style={{
                              padding: '3px 8px',
                              borderRadius: '6px',
                              fontSize: '10.5px',
                              fontWeight: 800,
                              cursor: canVerify ? 'pointer' : 'default',
                              border: p.manual.metrikReadyOverride ? '1px solid #09843B' : '1px solid #CBD5E1',
                              background: p.manual.metrikReadyOverride ? '#09843B' : '#F8FAFC',
                              color: p.manual.metrikReadyOverride ? 'white' : '#334155',
                            }}
                          >
                            {p.manual.metrikReadyOverride ? '★ Avalado Metri-K' : 'Avalar Metri-K'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {totalPages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '14px', fontSize: '12px', color: '#64748B' }}>
                <span>
                  Mostrando {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, tableRows.length)} de {tableRows.length.toLocaleString('es-CO')} productos
                </span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    disabled={page === 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="btn btn-sm btn-ghost"
                  >
                    Anterior
                  </button>
                  <span style={{ padding: '4px 10px', fontWeight: 700 }}>
                    Pág. {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page === totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="btn btn-sm btn-ghost"
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
