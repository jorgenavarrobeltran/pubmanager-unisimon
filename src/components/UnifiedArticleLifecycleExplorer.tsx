'use client';

import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import {
  Search,
  X,
  FileSearch,
  Languages,
  Receipt,
  Globe,
  ExternalLink,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { OFFICIAL_UNISIMON_FACULTIES } from '@/lib/unisimonFaculties';
import { useAuth } from '@/contexts/AuthContext';

const cop = (n: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0);
const usd = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n || 0);

const PAGE_SIZE = 25;

interface UnifiedArticleLifecycleExplorerProps {
  dossiers: any[];
  initialQuery?: string;
  activeOperationalCount?: number;
  onOpenOperationalDrawer?: (articleId: string) => void;
}

export default function UnifiedArticleLifecycleExplorer({
  dossiers,
  initialQuery = '',
  activeOperationalCount = 0,
  onOpenOperationalDrawer,
}: UnifiedArticleLifecycleExplorerProps) {
  const { hasAccess, profile } = useAuth();
  const [search, setSearch] = useState(initialQuery);
  const [yearFilter, setYearFilter] = useState('ALL');
  const [facultyFilter, setFacultyFilter] = useState('ALL');
  const [journeyFilter, setJourneyFilter] = useState('ALL');
  const [quartileFilter, setQuartileFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [selectedDossier, setSelectedDossier] = useState<any | null>(null);

  // Prefiltrar automáticamente a la Facultad asignada para Coeditores / Gestores de Facultad
  useEffect(() => {
    if (
      (profile?.role === 'editor_revista' || profile?.role === 'editor_libros') &&
      profile?.canonical_faculty
    ) {
      setFacultyFilter(profile.canonical_faculty);
    }
  }, [profile?.role, profile?.canonical_faculty]);

  useEffect(() => {
    if (initialQuery && initialQuery.trim()) {
      setSearch(initialQuery.trim());
    }
  }, [initialQuery]);

  // If initialQuery uniquely matches 1 dossier, auto-open its Clinical History modal!
  useEffect(() => {
    if (!initialQuery || !dossiers.length) return;
    const q = initialQuery.trim().toLowerCase();
    const matches = dossiers.filter((d) =>
      `${d.articleCode || ''} ${d.title || ''} ${d.steps?.translation?.unisilCode || ''} ${d.steps?.scopus?.doi || ''} ${d.steps?.scopus?.eid || ''}`
        .toLowerCase()
        .includes(q)
    );
    if (matches.length === 1) {
      setSelectedDossier(matches[0]);
    }
  }, [initialQuery, dossiers]);

  // Base context filtered by Year + Faculty + Quartile + Search (before Journey step filter)
  const contextDossiers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dossiers.filter((d) => {
      if (yearFilter !== 'ALL' && String(d.year) !== yearFilter) return false;
      if (facultyFilter !== 'ALL' && d.faculty !== facultyFilter) return false;
      if (quartileFilter !== 'ALL') {
        if (quartileFilter === 'Q1_Q2') {
          if (d.quartile !== 'Q1' && d.quartile !== 'Q2') return false;
        } else if (d.quartile !== quartileFilter) {
          return false;
        }
      }
      if (q) {
        const st = d.steps || {};
        const hay = [
          d.articleCode,
          d.title,
          d.authorName,
          d.docId,
          d.journalName,
          st.translation?.unisilCode,
          st.apc?.purchaseOrder,
          st.scopus?.doi,
          st.scopus?.eid,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dossiers, search, yearFilter, facultyFilter, quartileFilter]);

  // Per-year counts respecting Faculty + Quartile + Journey + Search filters
  const yearCounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const counts: Record<string, number> = { ALL: 0 };
    for (const d of dossiers) {
      if (facultyFilter !== 'ALL' && d.faculty !== facultyFilter) continue;
      if (quartileFilter !== 'ALL') {
        if (quartileFilter === 'Q1_Q2') {
          if (d.quartile !== 'Q1' && d.quartile !== 'Q2') continue;
        } else if (d.quartile !== quartileFilter) {
          continue;
        }
      }
      const st = d.steps || {};
      const svcCount =
        (st.similarity?.active ? 1 : 0) +
        (st.translation?.active ? 1 : 0) +
        (st.apc?.active ? 1 : 0);
      if (journeyFilter === 'MULTI' && svcCount < 2) continue;
      if (journeyFilter === 'SIM' && !st.similarity?.active) continue;
      if (journeyFilter === 'TRANS' && !st.translation?.active) continue;
      if (journeyFilter === 'APC' && !st.apc?.active) continue;
      if (journeyFilter === 'SCOPUS_OK' && !st.scopus?.active) continue;
      if (journeyFilter === 'APC_PENDING_SCOPUS' && !(st.apc?.active && !st.scopus?.active)) continue;
      if (journeyFilter === 'OPERATIVO' && d.originKind !== 'operativo') continue;
      if (q) {
        const hay = [
          d.articleCode,
          d.title,
          d.authorName,
          d.docId,
          d.journalName,
          st.translation?.unisilCode,
          st.apc?.purchaseOrder,
          st.scopus?.doi,
          st.scopus?.eid,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) continue;
      }
      counts.ALL = (counts.ALL || 0) + 1;
      const yk = String(d.year || '');
      if (yk) counts[yk] = (counts[yk] || 0) + 1;
    }
    return counts;
  }, [dossiers, search, facultyFilter, quartileFilter, journeyFilter]);

  const filtered = useMemo(() => {
    if (journeyFilter === 'ALL') return contextDossiers;
    return contextDossiers.filter((d) => {
      const st = d.steps || {};
      const svcCount =
        (st.similarity?.active ? 1 : 0) +
        (st.translation?.active ? 1 : 0) +
        (st.apc?.active ? 1 : 0);
      if (journeyFilter === 'MULTI' && svcCount < 2) return false;
      if (journeyFilter === 'SIM' && !st.similarity?.active) return false;
      if (journeyFilter === 'TRANS' && !st.translation?.active) return false;
      if (journeyFilter === 'APC' && !st.apc?.active) return false;
      if (journeyFilter === 'SCOPUS_OK' && !st.scopus?.active) return false;
      if (journeyFilter === 'APC_PENDING_SCOPUS' && !(st.apc?.active && !st.scopus?.active)) return false;
      if (journeyFilter === 'OPERATIVO' && d.originKind !== 'operativo') return false;
      return true;
    });
  }, [contextDossiers, journeyFilter]);

  // Dynamic KPIs computed directly from `filtered` so every filter (Year, Faculty, Quartile, Journey, Search) updates all 5 cards
  const liveKpis = useMemo(() => {
    const total = filtered.length;
    const operativoCount = filtered.filter((d) => d.originKind === 'operativo').length;
    const simCount = filtered.filter((d) => d.steps?.similarity?.active).length;
    const trCount = filtered.filter((d) => d.steps?.translation?.active).length;
    const trUSD = filtered.reduce((s, d) => s + Number(d.steps?.translation?.feeUSD || 0), 0);
    const apcCount = filtered.filter((d) => d.steps?.apc?.active).length;
    const apcCOP = filtered.reduce((s, d) => s + Number(d.steps?.apc?.paidCOP || 0), 0);
    const scopusCount = filtered.filter((d) => d.steps?.scopus?.active).length;
    const q1q2Count = filtered.filter((d) => d.quartile === 'Q1' || d.quartile === 'Q2').length;
    const citations = filtered.reduce((s, d) => s + Number(d.steps?.scopus?.citations || 0), 0);

    // Context counts for the Ruta Editorial dropdown options
    const ctxMulti = contextDossiers.filter((d) => {
      const st = d.steps || {};
      return (st.similarity?.active ? 1 : 0) + (st.translation?.active ? 1 : 0) + (st.apc?.active ? 1 : 0) >= 2;
    }).length;
    const ctxSim = contextDossiers.filter((d) => d.steps?.similarity?.active).length;
    const ctxTrans = contextDossiers.filter((d) => d.steps?.translation?.active).length;
    const ctxApc = contextDossiers.filter((d) => d.steps?.apc?.active).length;
    const ctxScopus = contextDossiers.filter((d) => d.steps?.scopus?.active).length;
    const ctxApcPending = contextDossiers.filter((d) => d.steps?.apc?.active && !d.steps?.scopus?.active).length;
    const ctxOperativo = contextDossiers.filter((d) => d.originKind === 'operativo').length;

    return {
      total,
      operativoCount,
      simCount,
      trCount,
      trUSD,
      apcCount,
      apcCOP,
      scopusCount,
      q1q2Count,
      citations,
      ctxMulti,
      ctxSim,
      ctxTrans,
      ctxApc,
      ctxScopus,
      ctxApcPending,
      ctxOperativo,
    };
  }, [filtered, contextDossiers]);

  const hasFilters =
    yearFilter !== 'ALL' ||
    facultyFilter !== 'ALL' ||
    journeyFilter !== 'ALL' ||
    quartileFilter !== 'ALL' ||
    search.trim() !== '';

  const clearAllFilters = () => {
    setYearFilter('ALL');
    setFacultyFilter('ALL');
    setJourneyFilter('ALL');
    setQuartileFilter('ALL');
    setSearch('');
  };

  useEffect(() => {
    setPage(1);
  }, [search, yearFilter, facultyFilter, journeyFilter, quartileFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const slice = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const rows = filtered.map((d, idx) => ({
      N: idx + 1,
      Codigo_Expediente: d.articleCode,
      Anio: d.year,
      Origen: d.originKind === 'operativo' ? 'Trámite Ventanilla' : 'Histórico Consolidado',
      Investigador: d.authorName,
      Cedula: d.docId || '',
      Facultad_Oficial: d.faculty,
      Sede: d.campus,
      Titulo_Articulo: d.title,
      Revista: d.journalName,
      Cuartil: d.quartile,
      Paso_1_Similitud: d.steps?.similarity?.active
        ? d.steps.similarity.pct != null
          ? `${d.steps.similarity.pct}%`
          : 'Evaluado'
        : '—',
      Paso_2_Traduccion_ENAGO: d.steps?.translation?.active
        ? d.steps.translation.unisilCode || 'Sí'
        : '—',
      Inversion_ENAGO_USD: Number(d.steps?.translation?.feeUSD || 0),
      Paso_3_Pago_APC: d.steps?.apc?.active ? d.steps.apc.status || 'PAGADA' : '—',
      Inversion_APC_COP: Number(d.steps?.apc?.paidCOP || 0),
      Paso_4_Indexado_Scopus: d.steps?.scopus?.active ? 'SÍ' : 'NO',
      EID_Scopus: d.steps?.scopus?.eid || '',
      DOI: d.steps?.scopus?.doi || '',
      Citaciones_Scopus: Number(d.steps?.scopus?.citations || 0),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Historico 360 Articulos');
    XLSX.writeFile(wb, `Historico_360_Expedientes_Articulos_${filtered.length}.xlsx`);
  };

  return (
    <div>
      {/* ─── FRANJA EJECUTIVA DE 5 KPIs REACTIVOS A TODOS LOS FILTROS (AÑO · FACULTAD · CUARTIL · RUTA · BÚSQUEDA) ─── */}
      <div
        style={{
          background: 'white',
          borderRadius: '18px',
          border: '1px solid var(--gray-200)',
          padding: '20px 24px',
          marginBottom: '18px',
          boxShadow: '0 4px 20px rgba(0,0,0,0.035)',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: '14px',
          }}
        >
          {[
            {
              key: 'ALL',
              label: hasFilters ? 'Expedientes Filtrados' : 'Expedientes Históricos',
              value: liveKpis.total.toLocaleString('es-CO'),
              sub: hasFilters
                ? `de ${dossiers.length.toLocaleString('es-CO')} históricos${yearFilter !== 'ALL' ? ` · Año ${yearFilter}` : ''}`
                : `${activeOperationalCount || liveKpis.operativoCount} en trámite de ventanilla activa`,
              color: '#0F172A',
              bg: '#F8FAFC',
            },
            {
              key: 'SIM',
              label: 'Paso 1 · Similitud',
              value: liveKpis.simCount.toLocaleString('es-CO'),
              sub: 'Manuscritos evaluados en Compilatio',
              color: '#0891B2',
              bg: '#ECFEFF',
            },
            {
              key: 'TRANS',
              label: 'Paso 2 · Traducción ENAGO',
              value: liveKpis.trCount.toLocaleString('es-CO'),
              sub: `${usd(liveKpis.trUSD)} USD invertidos en edición`,
              color: '#4F46E5',
              bg: '#EEF2FF',
            },
            {
              key: 'APC',
              label: 'Paso 3 · Pagos APC',
              value: liveKpis.apcCount.toLocaleString('es-CO'),
              sub: `${cop(liveKpis.apcCOP)} desembolsados`,
              color: '#09843B',
              bg: '#F0FDF4',
            },
            {
              key: 'SCOPUS_OK',
              label: 'Paso 4 · En Scopus',
              value: liveKpis.scopusCount.toLocaleString('es-CO'),
              sub:
                liveKpis.scopusCount > 0
                  ? `${liveKpis.q1q2Count} Q1/Q2 · ${liveKpis.citations.toLocaleString('es-CO')} citaciones`
                  : 'Artículos trazados ya indexados',
              color: '#0D9488',
              bg: '#F0FDFA',
            },
          ].map((k) => {
            const isStepSelected = k.key !== 'ALL' && journeyFilter === k.key;
            return (
              <div
                key={k.key}
                onClick={() => {
                  if (k.key === 'ALL') {
                    setJourneyFilter('ALL');
                  } else {
                    setJourneyFilter((prev) => (prev === k.key ? 'ALL' : k.key));
                  }
                }}
                title={
                  k.key === 'ALL'
                    ? 'Ver todos los expedientes del filtro actual'
                    : `Clic para filtrar por ${k.label}`
                }
                style={{
                  background: k.bg,
                  borderRadius: '12px',
                  borderLeft: `4px solid ${k.color}`,
                  outline: isStepSelected ? `2px solid ${k.color}` : 'none',
                  padding: '15px 16px',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  {k.label}
                </div>
                <div style={{ fontSize: '23px', fontWeight: 900, color: '#0F172A', margin: '4px 0', lineHeight: 1.1 }}>
                  {k.value}
                </div>
                <div style={{ fontSize: '11.5px', color: '#475569', fontWeight: 600 }}>{k.sub}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* QUICK YEAR PILLS */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px', alignItems: 'center' }}>
          {[
            { key: 'ALL', label: `Histórico 2020–2026 (${yearCounts.ALL ?? dossiers.length})` },
            { key: '2026', label: `2026 (${yearCounts['2026'] ?? 0})` },
            { key: '2025', label: `2025 (${yearCounts['2025'] ?? 0})` },
            { key: '2024', label: `2024 (${yearCounts['2024'] ?? 0})` },
            { key: '2023', label: `2023 (${yearCounts['2023'] ?? 0})` },
            { key: '2022', label: `2022 (${yearCounts['2022'] ?? 0})` },
            { key: '2021', label: `2021 (${yearCounts['2021'] ?? 0})` },
            { key: '2020', label: `2020 (${yearCounts['2020'] ?? 0})` },
          ].map((yp) => {
            const active = yearFilter === yp.key;
            return (
              <button
                key={yp.key}
                type="button"
                onClick={() => setYearFilter(yp.key)}
                style={{
                  padding: '6px 13px',
                  borderRadius: '999px',
                  border: active ? '1.5px solid #09843B' : '1px solid #CBD5E1',
                  background: active ? '#ECFDF5' : 'white',
                  color: active ? '#065F46' : '#475569',
                  fontSize: '12px',
                  fontWeight: active ? 800 : 600,
                  cursor: 'pointer',
                }}
              >
                {yp.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {hasFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '7px 12px',
                borderRadius: '10px',
                border: '1px solid #FECACA',
                background: '#FEF2F2',
                color: '#B91C1C',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <X size={13} /> Limpiar filtros
            </button>
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              borderRadius: '10px',
              border: '1px solid #CBD5E1',
              background: 'white',
              color: '#0F172A',
              fontSize: '12.5px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <FileSpreadsheet size={15} color="#059669" /> Exportar Histórico ({filtered.length}) a Excel
          </button>
        </div>
      </div>

      {/* FILTER BAR */}
      <div className="card" style={{ padding: '16px 20px', marginBottom: '16px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '12px', marginBottom: '12px', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 14px', borderRadius: '11px', border: '1.5px solid #CBD5E1', background: '#F8FAFC' }}>
            <Search size={16} color="#64748B" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar historia de artículo por título, autor, código UNISIL, ART, orden de compra, DOI o EID..."
              style={{ border: 'none', outline: 'none', background: 'transparent', width: '100%', fontSize: '13.5px', fontWeight: 600, color: '#0F172A' }}
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748B' }}>
                <X size={15} />
              </button>
            )}
          </div>
          <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>
            <strong>{filtered.length}</strong> expedientes
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '10px' }}>
          <select value={journeyFilter} onChange={(e) => setJourneyFilter(e.target.value)} style={{ padding: '8px 11px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', fontWeight: 600, background: 'white' }}>
            <option value="ALL">Ruta Editorial: Todos los artículos ({contextDossiers.length})</option>
            <option value="MULTI">🔗 Con 2 o más servicios cruzados ({liveKpis.ctxMulti})</option>
            <option value="SIM">🔍 Pasaron por Similitud Compilatio ({liveKpis.ctxSim})</option>
            <option value="TRANS">🌐 Pasaron por Traducción ENAGO ({liveKpis.ctxTrans})</option>
            <option value="APC">💳 Financiados con Pago APC ({liveKpis.ctxApc})</option>
            <option value="SCOPUS_OK">🟢 Ya Indexados en Scopus ({liveKpis.ctxScopus})</option>
            <option value="APC_PENDING_SCOPUS">⏳ APC Pagado en tránsito a Scopus ({liveKpis.ctxApcPending})</option>
            <option value="OPERATIVO">⚡ En Trámite Activo de Ventanilla ({liveKpis.ctxOperativo})</option>
          </select>

          <select value={facultyFilter} onChange={(e) => setFacultyFilter(e.target.value)} style={{ padding: '8px 11px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', fontWeight: 600, background: 'white' }}>
            <option value="ALL">Facultad: Todas las 6 unidades</option>
            {OFFICIAL_UNISIMON_FACULTIES.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>

          <select value={quartileFilter} onChange={(e) => setQuartileFilter(e.target.value)} style={{ padding: '8px 11px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', fontWeight: 600, background: 'white' }}>
            <option value="ALL">Cuartil: Todos</option>
            <option value="Q1_Q2">Alto Impacto (Q1 + Q2)</option>
            <option value="Q1">Solo Q1</option>
            <option value="Q2">Solo Q2</option>
            <option value="Q3">Solo Q3</option>
            <option value="Q4">Solo Q4</option>
          </select>
        </div>
      </div>

      {/* UNIFIED 360 LIFECYCLE TABLE */}
      <div className="card" style={{ overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
            <thead>
              <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.4px', color: '#64748B' }}>
                <th style={{ padding: '13px 16px' }}>Código / Año</th>
                <th style={{ padding: '13px 16px' }}>Artículo & Revista</th>
                <th style={{ padding: '13px 16px' }}>Investigador & Facultad</th>
                <th style={{ padding: '13px 16px' }}>Línea de Tiempo de Servicios (1 → 4)</th>
                <th style={{ padding: '13px 16px', textAlign: 'right' }}>Inversión Total</th>
                <th style={{ padding: '13px 16px', textAlign: 'center' }}>Ficha</th>
              </tr>
            </thead>
            <tbody>
              {slice.map((d) => {
                const st = d.steps || {};
                return (
                  <tr
                    key={d.id}
                    onClick={() => setSelectedDossier(d)}
                    style={{ borderBottom: '1px solid #F1F5F9', cursor: 'pointer', transition: 'background 0.12s' }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = '#F8FAFC')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'white')}
                  >
                    <td style={{ padding: '14px 16px', whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 800, color: '#0F172A', fontSize: '12.5px' }}>{d.articleCode}</div>
                      <div style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 700, marginTop: '2px' }}>Año {d.year}</div>
                      {d.originKind === 'operativo' && (
                        <span style={{ display: 'inline-block', marginTop: '3px', padding: '1px 6px', borderRadius: '5px', background: '#ECFDF5', color: '#065F46', fontSize: '10px', fontWeight: 800 }}>
                          En Ventanilla
                        </span>
                      )}
                    </td>

                    <td style={{ padding: '14px 16px', maxWidth: '340px', verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 700, color: '#0F172A', lineHeight: 1.38 }}>{d.title}</div>
                      <div style={{ fontSize: '11.5px', color: '#0E7490', fontWeight: 700, marginTop: '4px' }}>
                        📖 {d.journalName} {d.quartile && d.quartile !== 'S/C' ? `· ${d.quartile}` : ''}
                      </div>
                    </td>

                    <td style={{ padding: '14px 16px', maxWidth: '220px', verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 700, color: '#1E293B' }}>{d.authorName}</div>
                      <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>{d.faculty}</div>
                    </td>

                    {/* 4-STAGE HORIZONTAL STEPPER */}
                    <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px' }}>
                        <span
                          style={{
                            padding: '4px 8px',
                            borderRadius: '7px',
                            fontSize: '11px',
                            fontWeight: st.similarity?.active ? 800 : 600,
                            background: st.similarity?.active ? '#ECFEFF' : '#F8FAFC',
                            color: st.similarity?.active ? '#0E7490' : '#CBD5E1',
                            border: `1px solid ${st.similarity?.active ? '#A5F3FC' : '#F1F5F9'}`,
                          }}
                        >
                          1. Similitud{st.similarity?.pct != null ? ` (${st.similarity.pct}%)` : ''}
                        </span>
                        <ArrowRight size={11} color="#CBD5E1" />
                        <span
                          style={{
                            padding: '4px 8px',
                            borderRadius: '7px',
                            fontSize: '11px',
                            fontWeight: st.translation?.active ? 800 : 600,
                            background: st.translation?.active ? '#EEF2FF' : '#F8FAFC',
                            color: st.translation?.active ? '#4338CA' : '#CBD5E1',
                            border: `1px solid ${st.translation?.active ? '#C7D2FE' : '#F1F5F9'}`,
                          }}
                        >
                          2. {st.translation?.unisilCode || 'ENAGO'}
                        </span>
                        <ArrowRight size={11} color="#CBD5E1" />
                        <span
                          style={{
                            padding: '4px 8px',
                            borderRadius: '7px',
                            fontSize: '11px',
                            fontWeight: st.apc?.active ? 800 : 600,
                            background: st.apc?.active ? '#ECFDF5' : '#F8FAFC',
                            color: st.apc?.active ? '#065F46' : '#CBD5E1',
                            border: `1px solid ${st.apc?.active ? '#A7F3D0' : '#F1F5F9'}`,
                          }}
                        >
                          3. APC
                        </span>
                        <ArrowRight size={11} color="#CBD5E1" />
                        <span
                          style={{
                            padding: '4px 8px',
                            borderRadius: '7px',
                            fontSize: '11px',
                            fontWeight: st.scopus?.active ? 800 : 600,
                            background: st.scopus?.active ? '#DCFCE7' : '#F8FAFC',
                            color: st.scopus?.active ? '#15803D' : '#CBD5E1',
                            border: `1px solid ${st.scopus?.active ? '#86EFAC' : '#F1F5F9'}`,
                          }}
                        >
                          4. {st.scopus?.active ? `Scopus (${st.scopus.citations || 0} cit.)` : 'Scopus'}
                        </span>
                      </div>
                    </td>

                    <td style={{ padding: '14px 16px', textAlign: 'right', verticalAlign: 'top', whiteSpace: 'nowrap', fontWeight: 800 }}>
                      {st.translation?.feeUSD > 0 && (
                        <div style={{ color: '#4338CA', fontSize: '12px' }}>{usd(st.translation.feeUSD)} USD</div>
                      )}
                      {st.apc?.paidCOP > 0 && (
                        <div style={{ color: '#09843B', fontSize: '12px' }}>{cop(st.apc.paidCOP)}</div>
                      )}
                      {!(st.translation?.feeUSD > 0) && !(st.apc?.paidCOP > 0) && (
                        <span style={{ color: '#94A3B8', fontSize: '12px' }}>$0</span>
                      )}
                    </td>

                    <td style={{ padding: '14px 16px', textAlign: 'center', verticalAlign: 'top' }} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => setSelectedDossier(d)}
                        style={{
                          padding: '6px 11px',
                          borderRadius: '8px',
                          border: '1px solid #A7F3D0',
                          background: '#F0FDF4',
                          color: '#065F46',
                          fontSize: '12px',
                          fontWeight: 800,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        Historia 360°
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* PAGINATION */}
        <div style={{ padding: '14px 20px', borderTop: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px', color: '#475569' }}>
          <span>
            Mostrando <strong>{filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}</strong> – <strong>{Math.min(page * PAGE_SIZE, filtered.length)}</strong> de <strong>{filtered.length}</strong> expedientes históricos
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '6px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', background: 'white', cursor: page <= 1 ? 'not-allowed' : 'pointer', opacity: page <= 1 ? 0.45 : 1, fontWeight: 700 }}
            >
              <ChevronLeft size={15} /> Anterior
            </button>
            <span style={{ fontWeight: 700 }}>{page} / {totalPages}</span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '6px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', background: 'white', cursor: page >= totalPages ? 'not-allowed' : 'pointer', opacity: page >= totalPages ? 0.45 : 1, fontWeight: 700 }}
            >
              Siguiente <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* ─── MODAL: HISTORIA CLÍNICA EDITORIAL DEL ARTÍCULO (PASOS 1 A 4) ─── */}
      {selectedDossier && (
        <div
          onClick={() => setSelectedDossier(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: 'white', borderRadius: '20px', maxWidth: '760px', width: '100%', maxHeight: '88vh', overflowY: 'auto', padding: '28px', position: 'relative', boxShadow: '0 20px 50px rgba(0,0,0,0.25)' }}
          >
            <button
              type="button"
              onClick={() => setSelectedDossier(null)}
              style={{ position: 'absolute', top: '18px', right: '18px', border: 'none', background: '#F1F5F9', borderRadius: '50%', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <X size={16} />
            </button>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
              <span style={{ fontSize: '11px', fontWeight: 900, padding: '3px 9px', borderRadius: '6px', background: '#0F172A', color: 'white' }}>
                {selectedDossier.articleCode}
              </span>
              <span style={{ fontSize: '11px', fontWeight: 800, padding: '3px 9px', borderRadius: '6px', background: '#ECFDF5', color: '#065F46' }}>
                Vigencia {selectedDossier.year} · Cuartil {selectedDossier.quartile}
              </span>
              <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '6px', background: '#F1F5F9', color: '#475569' }}>
                {selectedDossier.faculty}
              </span>
            </div>

            <h3 style={{ fontSize: '19px', fontWeight: 800, color: '#0F172A', lineHeight: 1.35, margin: '0 0 6px' }}>
              {selectedDossier.title}
            </h3>
            <p style={{ margin: '0 0 18px', fontSize: '13px', color: '#475569' }}>
              <strong>Investigador(a):</strong> {selectedDossier.authorName} {selectedDossier.docId ? `(CC ${selectedDossier.docId})` : ''} · <strong>Revista:</strong> {selectedDossier.journalName}
            </p>

            {/* 4 CHRONOLOGICAL STAGE CARDS */}
            <div style={{ display: 'grid', gap: '12px', marginBottom: '20px' }}>
              {/* Etapa 1: Similitud */}
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: selectedDossier.steps?.similarity?.active ? '#ECFEFF' : '#F8FAFC', border: `1px solid ${selectedDossier.steps?.similarity?.active ? '#A5F3FC' : '#E2E8F0'}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <FileSearch size={20} color={selectedDossier.steps?.similarity?.active ? '#0891B2' : '#94A3B8'} />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '13.5px', color: '#0F172A' }}>1. Revisión de Similitud (Compilatio Magister+)</div>
                    <div style={{ fontSize: '12px', color: '#475569' }}>
                      {selectedDossier.steps?.similarity?.active
                        ? `Similitud registrada: ${selectedDossier.steps.similarity.pct != null ? `${selectedDossier.steps.similarity.pct}%` : 'Evaluado'}${selectedDossier.steps.similarity.reviewer ? ` · Revisor: ${selectedDossier.steps.similarity.reviewer}` : ''}`
                        : 'No registra solicitud previa de similitud en este expediente.'}
                    </div>
                  </div>
                </div>
                {selectedDossier.steps?.similarity?.active && hasAccess('similitud') && (
                  <Link href="/similitud" style={{ fontSize: '12px', fontWeight: 800, color: '#0E7490', textDecoration: 'none' }}>
                    Ir a Similitud →
                  </Link>
                )}
              </div>

              {/* Etapa 2: Traducción ENAGO */}
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: selectedDossier.steps?.translation?.active ? '#EEF2FF' : '#F8FAFC', border: `1px solid ${selectedDossier.steps?.translation?.active ? '#C7D2FE' : '#E2E8F0'}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Languages size={20} color={selectedDossier.steps?.translation?.active ? '#4F46E5' : '#94A3B8'} />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '13.5px', color: '#0F172A' }}>2. Traducción y Edición Científica (ENAGO)</div>
                    <div style={{ fontSize: '12px', color: '#475569' }}>
                      {selectedDossier.steps?.translation?.active
                        ? `${selectedDossier.steps.translation.unisilCode || 'Encargo ENAGO'} · ${selectedDossier.steps.translation.service || 'Edición académica'}${selectedDossier.steps.translation.wordCount ? ` · ${Number(selectedDossier.steps.translation.wordCount).toLocaleString('es-CO')} palabras` : ''} · Costo: ${usd(selectedDossier.steps.translation.feeUSD)} USD`
                        : 'Sin encargo de traducción ENAGO asociado.'}
                    </div>
                  </div>
                </div>
                {selectedDossier.steps?.translation?.active && hasAccess('traducciones') && (
                  <Link href="/traducciones" style={{ fontSize: '12px', fontWeight: 800, color: '#4338CA', textDecoration: 'none' }}>
                    Ir a Traducciones →
                  </Link>
                )}
              </div>

              {/* Etapa 3: Pago APC */}
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: selectedDossier.steps?.apc?.active ? '#ECFDF5' : '#F8FAFC', border: `1px solid ${selectedDossier.steps?.apc?.active ? '#A7F3D0' : '#E2E8F0'}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Receipt size={20} color={selectedDossier.steps?.apc?.active ? '#09843B' : '#94A3B8'} />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '13.5px', color: '#0F172A' }}>3. Financiación de Pago APC</div>
                    <div style={{ fontSize: '12px', color: '#475569' }}>
                      {selectedDossier.steps?.apc?.active
                        ? `Editorial: ${selectedDossier.steps.apc.publisher || 'Internacional'} · Desembolso: ${cop(selectedDossier.steps.apc.paidCOP)}${selectedDossier.steps.apc.purchaseOrder ? ` · OC ${selectedDossier.steps.apc.purchaseOrder}` : ''}${selectedDossier.steps.apc.paidDate ? ` · Fecha: ${selectedDossier.steps.apc.paidDate}` : ''}`
                        : 'Sin desembolso del Fondo APC Unisimón.'}
                    </div>
                  </div>
                </div>
                {selectedDossier.steps?.apc?.active && hasAccess('apc') && (
                  <Link href="/apc" style={{ fontSize: '12px', fontWeight: 800, color: '#065F46', textDecoration: 'none' }}>
                    Ir a Pagos APC →
                  </Link>
                )}
              </div>

              {/* Etapa 4: Publicación en Scopus */}
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: selectedDossier.steps?.scopus?.active ? '#F0FDF4' : '#FFFBEB', border: `1px solid ${selectedDossier.steps?.scopus?.active ? '#86EFAC' : '#FDE68A'}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Globe size={20} color={selectedDossier.steps?.scopus?.active ? '#15803D' : '#D97706'} />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '13.5px', color: '#0F172A' }}>4. Indexación Científica en Elsevier Scopus</div>
                    <div style={{ fontSize: '12px', color: '#475569' }}>
                      {selectedDossier.steps?.scopus?.active
                        ? `Indexado (${selectedDossier.steps.scopus.eid || 'Verificado'}) · ${selectedDossier.steps.scopus.citations || 0} citaciones${selectedDossier.steps.scopus.sdgGoals?.length ? ` · ${selectedDossier.steps.scopus.sdgGoals.map((g: number) => `ODS ${g}`).join(' · ')}` : ''}`
                        : 'En proceso editorial / pendiente de aparición en Elsevier Scopus.'}
                    </div>
                  </div>
                </div>
                {selectedDossier.steps?.scopus?.doi && (
                  <a
                    href={`https://doi.org/${String(selectedDossier.steps.scopus.doi).replace(/^https?:\/\/doi\.org\//i, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: '12px', fontWeight: 800, color: '#1D4ED8', textDecoration: 'none' }}
                  >
                    Abrir DOI <ExternalLink size={12} style={{ display: 'inline' }} />
                  </a>
                )}
              </div>
            </div>

            {/* FOOTER ACTIONS */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap' }}>
              {selectedDossier.operationalArticleId && onOpenOperationalDrawer && (
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedDossier.operationalArticleId;
                    setSelectedDossier(null);
                    onOpenOperationalDrawer(id);
                  }}
                  style={{
                    padding: '9px 16px',
                    borderRadius: '10px',
                    border: 'none',
                    background: '#09843B',
                    color: 'white',
                    fontSize: '13px',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  Abrir Gestión Operativa del Expediente →
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedDossier(null)}
                className="btn btn-secondary btn-sm"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
