'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import * as XLSX from 'xlsx';
import Link from 'next/link';
import { readInstantClientCache, writeInstantClientCache } from '@/lib/clientFastCache';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Globe,
  Search,
  RefreshCw,
  FileSpreadsheet,
  ExternalLink,
  Award,
  TrendingUp,
  Receipt,
  Building2,
  X,
  BookOpen,
  Users,
  Layers,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
} from 'lucide-react';
import PipelineAfidWorkspace from '@/components/PipelineAfidWorkspace';

const QUARTILE_COLORS: Record<string, string> = {
  Q1: '#10B981',
  Q2: '#2563EB',
  Q3: '#F59E0B',
  Q4: '#8B5CF6',
  'S/C': '#94A3B8',
};

const QUARTILE_PILLS: Record<string, { bg: string; text: string; border: string }> = {
  Q1: { bg: '#ECFDF5', text: '#065F46', border: '#A7F3D0' },
  Q2: { bg: '#EFF6FF', text: '#1E40AF', border: '#BFDBFE' },
  Q3: { bg: '#FFFBEB', text: '#92400E', border: '#FDE68A' },
  Q4: { bg: '#F5F3FF', text: '#5B21B6', border: '#DDD6FE' },
  'S/C': { bg: '#F8FAFC', text: '#475569', border: '#E2E8F0' },
};

const PAGE_SIZE = 25;

export default function ScopusInstitutionalCatalogPage() {
  const [data, setData] = useState<any | null>(() => readInstantClientCache('scopus-catalog'));
  const [loading, setLoading] = useState<boolean>(() => !readInstantClientCache('scopus-catalog'));
  const [syncing, setSyncing] = useState(false);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'catalogo' | 'autores' | 'ods' | 'afid'>('dashboard');

  // Interactive Filters (apply across KPIs, Charts & Table)
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [facultyFilter, setFacultyFilter] = useState('ALL');
  const [quartileFilter, setQuartileFilter] = useState('ALL');
  const [apcFilter, setApcFilter] = useState('ALL');
  const [scopeFilter, setScopeFilter] = useState('ALL');
  const [docTypeFilter, setDocTypeFilter] = useState('ALL');
  const [sdgFilter, setSdgFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  // Detail Modal
  const [selectedPub, setSelectedPub] = useState<any | null>(null);
  const [detailFull, setDetailFull] = useState<any | null>(null);

  const loadCatalog = useCallback(async (forceRefresh = false) => {
    const cached = !forceRefresh ? readInstantClientCache('scopus-catalog') : null;
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch(`/api/scopus-catalog${forceRefresh ? '?refresh=1' : ''}`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        writeInstantClientCache('scopus-catalog', json);
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const handleSyncCurrentYear = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/scopus-catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year: 2026 }),
      });
      if (res.ok) await loadCatalog();
    } finally {
      setSyncing(false);
    }
  };

  const openDetail = async (pub: any) => {
    setSelectedPub(pub);
    setDetailFull(null);
    const res = await fetch(`/api/scopus-catalog?eid=${encodeURIComponent(pub.eid)}`, { cache: 'no-store' }).catch(() => null);
    if (res && res.ok) {
      const j = await res.json();
      if (j.publication) setDetailFull(j.publication);
    }
  };

  const publications: any[] = data?.publications || [];
  const sdgDefinitions: any[] = data?.sdgDefinitions || [];

  // Filtered universe (drives KPIs, charts, rankings & table!)
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return publications.filter((p) => {
      const yr = Number(p.pub_year || 0);
      if (yearFilter !== 'ALL') {
        if (yearFilter === '2026' && yr < 2026) return false; // Includes 2026 + 2027 Early Access
        if (yearFilter !== '2026' && yearFilter !== 'LE_2019' && String(yr) !== yearFilter) return false;
        if (yearFilter === 'LE_2019' && yr > 2019) return false;
      }
      if (facultyFilter !== 'ALL') {
        if (facultyFilter === 'UNASSIGNED') {
          if (p.faculty_name) return false;
        } else if (p.faculty_name !== facultyFilter) {
          return false;
        }
      }
      if (quartileFilter !== 'ALL') {
        if (quartileFilter === 'Q1_Q2') {
          if (p.scimago_quartile !== 'Q1' && p.scimago_quartile !== 'Q2') return false;
        } else if ((p.scimago_quartile || 'S/C') !== quartileFilter) {
          return false;
        }
      }
      if (apcFilter === 'WITH_APC' && !p.has_apc_support) return false;
      if (apcFilter === 'ORGANIC_NO_APC' && p.has_apc_support) return false;
      if (scopeFilter === 'BARRANQUILLA' && !(p.campuses || []).includes('Barranquilla')) return false;
      if (scopeFilter === 'CUCUTA' && !(p.campuses || []).includes('Cúcuta')) return false;
      if (scopeFilter === 'INTL' && !p.is_international_collab) return false;
      if (scopeFilter === 'OA' && !p.open_access) return false;
      if (docTypeFilter === 'AR_RE' && p.subtype !== 'ar' && p.subtype !== 're') return false;
      if (docTypeFilter === 'OTHER' && (p.subtype === 'ar' || p.subtype === 're')) return false;
      if (sdgFilter !== 'ALL') {
        const g = Number(sdgFilter);
        if (!Array.isArray(p.sdg_goals) || !p.sdg_goals.includes(g)) return false;
      }
      if (q) {
        const hay = `${p.title || ''} ${p.authors_summary || ''} ${(p.unisimon_author_names || []).join(' ')} ${p.journal_name || ''} ${p.doi || ''} ${p.eid || ''} ${p.issn || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [publications, yearFilter, search, facultyFilter, quartileFilter, apcFilter, scopeFilter, docTypeFilter, sdgFilter]);

  useEffect(() => {
    setPage(1);
  }, [yearFilter, search, facultyFilter, quartileFilter, apcFilter, scopeFilter, docTypeFilter, sdgFilter]);

  // Dynamic KPIs on filtered selection
  const metrics = useMemo(() => {
    const total = filtered.length;
    const arRe = filtered.filter((p) => p.subtype === 'ar' || p.subtype === 're').length;
    const q1 = filtered.filter((p) => p.scimago_quartile === 'Q1').length;
    const q2 = filtered.filter((p) => p.scimago_quartile === 'Q2').length;
    const q3 = filtered.filter((p) => p.scimago_quartile === 'Q3').length;
    const q4 = filtered.filter((p) => p.scimago_quartile === 'Q4').length;
    const sc = total - q1 - q2 - q3 - q4;
    const withApc = filtered.filter((p) => p.has_apc_support).length;
    const organic = total - withApc;
    const citations = filtered.reduce((acc, p) => acc + Number(p.cited_by_count || 0), 0);
    const intl = filtered.filter((p) => p.is_international_collab).length;
    const oa = filtered.filter((p) => p.open_access).length;
    const cucuta = filtered.filter((p) => (p.campuses || []).includes('Cúcuta')).length;

    return {
      total,
      arRe,
      otherTypes: total - arRe,
      q1,
      q2,
      q3,
      q4,
      sc,
      q1q2: q1 + q2,
      q1q2Pct: total > 0 ? Math.round(((q1 + q2) / total) * 1000) / 10 : 0,
      withApc,
      organic,
      organicPct: total > 0 ? Math.round((organic / total) * 1000) / 10 : 0,
      citations,
      avgCitations: total > 0 ? Math.round((citations / total) * 10) / 10 : 0,
      intl,
      intlPct: total > 0 ? Math.round((intl / total) * 1000) / 10 : 0,
      oa,
      oaPct: total > 0 ? Math.round((oa / total) * 1000) / 10 : 0,
      cucuta,
    };
  }, [filtered]);

  // Chart 1: Annual Trajectory (2017..2026, grouping 2027 Early Access into 2026)
  const annualChartData = useMemo(() => {
    const map = new Map<number, { year: string; Organicos: number; ConAPC: number; Q1Q2: number; Total: number }>();
    for (let y = 2017; y <= 2026; y++) {
      map.set(y, { year: String(y), Organicos: 0, ConAPC: 0, Q1Q2: 0, Total: 0 });
    }
    for (const p of publications) {
      const rawYr = Number(p.pub_year || 0);
      const y = rawYr >= 2026 ? 2026 : rawYr;
      if (!map.has(y)) continue;
      const b = map.get(y)!;
      b.Total++;
      if (p.has_apc_support) b.ConAPC++;
      else b.Organicos++;
      if (p.scimago_quartile === 'Q1' || p.scimago_quartile === 'Q2') b.Q1Q2++;
    }
    return Array.from(map.values());
  }, [publications]);

  // Chart 2: Quartile Donut
  const quartilePieData = useMemo(
    () =>
      [
        { name: 'Q1 (Élite)', value: metrics.q1, color: QUARTILE_COLORS.Q1 },
        { name: 'Q2 (Alto)', value: metrics.q2, color: QUARTILE_COLORS.Q2 },
        { name: 'Q3 (Medio)', value: metrics.q3, color: QUARTILE_COLORS.Q3 },
        { name: 'Q4 (Emergente)', value: metrics.q4, color: QUARTILE_COLORS.Q4 },
        { name: 'Conf. / S.C.', value: metrics.sc, color: QUARTILE_COLORS['S/C'] },
      ].filter((x) => x.value > 0),
    [metrics]
  );

  // Chart 3: Faculty Distribution
  const facultyChartData = useMemo(() => {
    const counts = new Map<string, { name: string; shortName: string; Total: number; Q1Q2: number; ConAPC: number }>();
    for (const f of data?.faculties || []) {
      const shortName = f
        .replace('Departamento de Ciencias Sociales y Humanas', 'C. Sociales y Humanas')
        .replace('Ciencias Básicas y Biomédicas', 'Básicas y Biomédicas')
        .replace('Ciencias Jurídicas y Sociales', 'Jurídicas y Sociales')
        .replace('Facultad de Ingenierías', 'Ingenierías');
      counts.set(f, { name: f, shortName, Total: 0, Q1Q2: 0, ConAPC: 0 });
    }
    for (const p of filtered) {
      if (!p.faculty_name || !counts.has(p.faculty_name)) continue;
      const c = counts.get(p.faculty_name)!;
      c.Total++;
      if (p.scimago_quartile === 'Q1' || p.scimago_quartile === 'Q2') c.Q1Q2++;
      if (p.has_apc_support) c.ConAPC++;
    }
    return Array.from(counts.values()).sort((a, b) => b.Total - a.Total);
  }, [filtered, data]);

  // Top 20 Unisimón Authors in Selection
  const topAuthors = useMemo(() => {
    const map = new Map<string, { name: string; faculty: string; papers: number; q1q2: number; citations: number; apcCount: number }>();
    for (const p of filtered) {
      const names: string[] = Array.isArray(p.unisimon_author_names) && p.unisimon_author_names.length > 0 ? p.unisimon_author_names : [];
      for (const rawNm of names) {
        const nm = String(rawNm).trim();
        if (!nm || nm.length < 4) continue;
        // Skip abbreviated Scopus initials when canonical full name exists, or keep clean
        if (!map.has(nm)) {
          map.set(nm, {
            name: nm,
            faculty: p.faculty_name || 'Multidisciplinar',
            papers: 0,
            q1q2: 0,
            citations: 0,
            apcCount: 0,
          });
        }
        const entry = map.get(nm)!;
        entry.papers++;
        if (p.scimago_quartile === 'Q1' || p.scimago_quartile === 'Q2') entry.q1q2++;
        entry.citations += Number(p.cited_by_count || 0);
        if (p.has_apc_support) entry.apcCount++;
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.papers - a.papers || b.citations - a.citations)
      .slice(0, 20);
  }, [filtered]);

  // Top Journals in Selection
  const topJournals = useMemo(() => {
    const map = new Map<string, { journal: string; quartile: string; count: number; citations: number }>();
    for (const p of filtered) {
      const j = String(p.journal_name || '').trim();
      if (!j) continue;
      if (!map.has(j)) {
        map.set(j, { journal: j, quartile: p.scimago_quartile || 'S/C', count: 0, citations: 0 });
      }
      const item = map.get(j)!;
      item.count++;
      item.citations += Number(p.cited_by_count || 0);
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [filtered]);

  // 17 SDGs breakdown on filtered publications
  const sdgGrid = useMemo(() => {
    return sdgDefinitions.map((def: any) => {
      const matches = filtered.filter((p) => Array.isArray(p.sdg_goals) && p.sdg_goals.includes(def.sdg));
      const q1q2 = matches.filter((p) => p.scimago_quartile === 'Q1' || p.scimago_quartile === 'Q2').length;
      const cites = matches.reduce((s, p) => s + Number(p.cited_by_count || 0), 0);
      return {
        ...def,
        count: matches.length,
        q1q2,
        citations: cites,
      };
    });
  }, [sdgDefinitions, filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSlice = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const rows = filtered.map((p, idx) => ({
      N: idx + 1,
      Anio: p.pub_year,
      Fecha_Portada: p.cover_date || '',
      Tipo_Documento: p.subtype_description || 'Article',
      Titulo: p.title,
      Autores_Unisimon: (p.unisimon_author_names || []).join('; ') || p.creator || '',
      Todos_los_Autores: p.authors_summary || '',
      Facultad_Oficial: p.faculty_name || 'Coautoría / Por clasificar',
      Programa_Academico: p.program_name || '',
      Sedes_AFID: (p.campuses || []).join(' + '),
      Revista_Fuente: p.journal_name || '',
      ISSN: p.issn || p.e_issn || '',
      Cuartil_SCImago: p.scimago_quartile || 'S/C',
      Citaciones_Scopus: p.cited_by_count || 0,
      Acceso_Abierto: p.open_access ? 'SÍ' : 'NO',
      Coautoria_Internacional: p.is_international_collab ? 'SÍ' : 'NO',
      Paises_Filiacion: (p.countries || []).join(', '),
      Financiado_APC_Unisimon: p.has_apc_support ? 'SÍ (APC)' : 'NO (Orgánico / Convenio)',
      Valor_APC_COP: Number(p.apc_paid_cop || 0),
      ODS_Agenda_2030: (p.sdg_goals || []).map((g: number) => `ODS ${g}`).join(', '),
      Fuente_ODS: p.sdg_source || '',
      EID_Scopus: p.eid,
      DOI: p.doi || '',
      URL_Scopus: `https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(p.eid)}&origin=resultslist`,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Scopus Unisimón');
    XLSX.writeFile(wb, `Produccion_Scopus_Unisimon_${filtered.length}_pubs.xlsx`);
  };

  const hasActiveFilters =
    search !== '' ||
    yearFilter !== 'ALL' ||
    facultyFilter !== 'ALL' ||
    quartileFilter !== 'ALL' ||
    apcFilter !== 'ALL' ||
    scopeFilter !== 'ALL' ||
    docTypeFilter !== 'ALL' ||
    sdgFilter !== 'ALL';

  const clearAllFilters = () => {
    setSearch('');
    setYearFilter('ALL');
    setFacultyFilter('ALL');
    setQuartileFilter('ALL');
    setApcFilter('ALL');
    setScopeFilter('ALL');
    setDocTypeFilter('ALL');
    setSdgFilter('ALL');
  };

  if (loading && !data) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '72vh' }}>
        <div style={{ textAlign: 'center', color: 'var(--gray-500)' }}>
          <RefreshCw size={30} color="#09843B" className="spin" style={{ margin: '0 auto 12px' }} />
          <div style={{ fontWeight: 800, fontSize: '15px', color: 'var(--gray-900)' }}>
            Cargando Inteligencia Institucional Scopus Unisimón...
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container">
      {/* ─── INSTITUTIONAL HERO BANNER (MISMO ESTÁNDAR VISUAL EJECUTIVO DE /APC) ─── */}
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
        <div style={{ position: 'absolute', right: '-35px', top: '-45px', opacity: 0.09, pointerEvents: 'none' }}>
          <Globe size={270} />
        </div>

        <div style={{ zIndex: 1, maxWidth: '660px' }}>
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
            <Globe size={14} /> OBSERVATORIO CIENTÍFICO ELSEVIER SCOPUS · UNISIMÓN
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            Producción Científica Institucional en Scopus
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            Catálogo nominal completo sincronizado con Elsevier API para Barranquilla y Cúcuta: compara la producción financiada con bolsa APC frente a la publicación orgánica, cuartiles SCImago, coautoría internacional y huella en los 17 ODS.
          </p>
        </div>

        {/* Official AF-ID Glass Card */}
        <div
          style={{
            zIndex: 1,
            background: 'rgba(255, 255, 255, 0.14)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(255, 255, 255, 0.28)',
            borderRadius: '16px',
            padding: '16px 20px',
            minWidth: '310px',
          }}
        >
          <div style={{ fontSize: '10.5px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.8px', color: '#A7F3D0', marginBottom: '6px' }}>
            PERFILES INSTITUCIONALES CONECTADOS
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '14px' }}>
              <span style={{ color: 'rgba(255,255,255,0.85)' }}>Sede Barranquilla:</span>
              <strong style={{ fontFamily: 'monospace', background: 'rgba(0,0,0,0.22)', padding: '1px 8px', borderRadius: '6px' }}>
                AF-ID 60106970
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '14px' }}>
              <span style={{ color: 'rgba(255,255,255,0.85)' }}>Sede Cúcuta:</span>
              <strong style={{ fontFamily: 'monospace', background: 'rgba(0,0,0,0.22)', padding: '1px 8px', borderRadius: '6px' }}>
                AF-ID 60112687
              </strong>
            </div>
          </div>
          <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.75)', marginTop: '8px', paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.18)' }}>
            Cruce activo con SCImago SJR, Bolsa APC y Aurora/UN SDG
          </div>
        </div>
      </div>

      {/* ─── SEGMENTED TABS + ACTION BUTTONS ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
          {[
            { id: 'dashboard', label: 'Analítica & Evolución', icon: TrendingUp },
            { id: 'catalogo', label: `Catálogo Nominal (${filtered.length.toLocaleString('es-CO')})`, icon: BookOpen },
            { id: 'autores', label: 'Top Investigadores & Sedes', icon: Users },
            { id: 'ods', label: 'Mapa 17 ODS', icon: Sparkles },
            { id: 'afid', label: 'Recuperación AF-ID', icon: AlertTriangle },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as any)}
                style={{
                  padding: '8.5px 16px',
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

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <button
            onClick={handleExportExcel}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '9px 15px',
              borderRadius: '10px',
              border: '1px solid #CBD5E1',
              background: 'white',
              color: '#0F172A',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <FileSpreadsheet size={16} color="#059669" />
            Exportar Excel ({filtered.length.toLocaleString('es-CO')})
          </button>

          {data?.canSync && (
            <button
              onClick={handleSyncCurrentYear}
              disabled={syncing}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                padding: '9px 16px',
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
              <RefreshCw size={15} className={syncing ? 'spin' : ''} />
              {syncing ? 'Sincronizando Scopus...' : 'Sincronizar Elsevier API'}
            </button>
          )}
        </div>
      </div>

      {/* ─── QUICK YEAR PILLS (IGUAL QUE /APC) ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '7px', marginBottom: '20px' }}>
        {[
          { key: 'ALL', label: `Histórico Completo (${publications.length.toLocaleString('es-CO')})` },
          { key: '2026', label: '2026 (Vigente)' },
          { key: '2025', label: '2025' },
          { key: '2024', label: '2024' },
          { key: '2023', label: '2023' },
          { key: '2022', label: '2022' },
          { key: '2021', label: '2021' },
          { key: '2020', label: '2020' },
          { key: 'LE_2019', label: '≤ 2019' },
        ].map((yp) => {
          const active = yearFilter === yp.key;
          return (
            <button
              key={yp.key}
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
                transition: 'all 0.12s',
              }}
            >
              {yp.label}
            </button>
          );
        })}

        {hasActiveFilters && (
          <button
            onClick={clearAllFilters}
            style={{
              padding: '6px 12px',
              borderRadius: '999px',
              border: '1px solid #FECACA',
              background: '#FEF2F2',
              color: '#B91C1C',
              fontSize: '12px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ✕ Limpiar filtros activos
          </button>
        )}
      </div>

      {/* ─── 5 EXECUTIVE KPI CARDS (STACKED CLEAN BLOCKS — ZERO OVERLAP) ─── */}
      <div
        style={{
          background: 'white',
          borderRadius: '18px',
          border: '1px solid var(--gray-200)',
          padding: '22px 24px',
          marginBottom: '22px',
          boxShadow: '0 4px 20px rgba(0,0,0,0.035)',
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px', marginBottom: '18px' }}>
          <div style={{ padding: '15px 16px', background: '#F8FAFC', borderRadius: '12px', borderLeft: '4px solid #0F172A' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Universo en Scopus
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#0F172A', marginTop: '4px', lineHeight: 1.1 }}>
              {metrics.total.toLocaleString('es-CO')}
            </div>
            <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '5px', fontWeight: 600 }}>
              {metrics.arRe.toLocaleString('es-CO')} artículos/rev. · {metrics.otherTypes.toLocaleString('es-CO')} ponencias/cap.
            </div>
          </div>

          <div style={{ padding: '15px 16px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Alto Impacto (Q1 + Q2)
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#09843B', marginTop: '4px', lineHeight: 1.1 }}>
              {metrics.q1q2.toLocaleString('es-CO')}{' '}
              <span style={{ fontSize: '14px', fontWeight: 800, color: '#15803D' }}>({metrics.q1q2Pct}%)</span>
            </div>
            <div style={{ fontSize: '11.5px', color: '#166534', marginTop: '5px', fontWeight: 600 }}>
              {metrics.q1.toLocaleString('es-CO')} en Q1 · {metrics.q2.toLocaleString('es-CO')} en Q2 (SCImago)
            </div>
          </div>

          <div style={{ padding: '15px 16px', background: '#ECFEFF', borderRadius: '12px', borderLeft: '4px solid #0891B2' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Sin Costo APC vs. Apoyo APC
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#0E7490', marginTop: '4px', lineHeight: 1.1 }}>
              {metrics.organic.toLocaleString('es-CO')}{' '}
              <span style={{ fontSize: '13px', fontWeight: 800 }}>({metrics.organicPct}%)</span>
            </div>
            <div style={{ fontSize: '11.5px', color: '#155E75', marginTop: '5px', fontWeight: 700 }}>
              orgánicos · {metrics.withApc.toLocaleString('es-CO')} pagados con bolsa APC
            </div>
          </div>

          <div style={{ padding: '15px 16px', background: '#EEF2FF', borderRadius: '12px', borderLeft: '4px solid #4F46E5' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Citaciones en Scopus
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#4338CA', marginTop: '4px', lineHeight: 1.1 }}>
              {metrics.citations.toLocaleString('es-CO')}
            </div>
            <div style={{ fontSize: '11.5px', color: '#4338CA', marginTop: '5px', fontWeight: 600 }}>
              Prom. {metrics.avgCitations} citas/doc · {metrics.oaPct}% Open Access
            </div>
          </div>

          <div style={{ padding: '15px 16px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Coautoría Internacional
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#C2410C', marginTop: '4px', lineHeight: 1.1 }}>
              {metrics.intlPct}%
            </div>
            <div style={{ fontSize: '11.5px', color: '#9A3412', marginTop: '5px', fontWeight: 600 }}>
              {metrics.intl.toLocaleString('es-CO')} internacionales · {metrics.cucuta.toLocaleString('es-CO')} Sede Cúcuta
            </div>
          </div>
        </div>

        {/* Sleek Stacked Ratio Bar: Organic/Diamond/R&P vs APC Funded */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700, color: '#475569', marginBottom: '6px', flexWrap: 'wrap', gap: '6px' }}>
            <span>
              🌱 Producción Orgánica / Revistas Diamante / Convenios Read & Publish: <strong>{metrics.organic.toLocaleString('es-CO')} ({metrics.organicPct}%)</strong>
            </span>
            <span style={{ color: '#09843B' }}>
              💳 Financiados por Fondo APC Unisimón: <strong>{metrics.withApc.toLocaleString('es-CO')} ({(100 - metrics.organicPct).toFixed(1)}%)</strong>
            </span>
          </div>
          <div style={{ height: '10px', borderRadius: '999px', background: '#E2E8F0', overflow: 'hidden', display: 'flex' }}>
            <div style={{ width: `${metrics.organicPct}%`, background: 'linear-gradient(90deg, #0891B2, #06B6D4)', height: '100%' }} />
            <div style={{ width: `${Math.max(0, 100 - metrics.organicPct)}%`, background: 'linear-gradient(90deg, #09843B, #10B981)', height: '100%' }} />
          </div>
        </div>
      </div>

      {/* ========================================================================
       * PESTAÑA 1: ANALÍTICA & EVOLUCIÓN (DASHBOARD VISUAL CON RECHARTS)
       * ======================================================================== */}
      {activeTab === 'dashboard' && (
        <div style={{ display: 'grid', gap: '20px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '20px' }}>
            {/* Curva Anual 2017-2026 */}
            <div className="card" style={{ padding: '22px 24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                    Evolución Anual en Scopus (2017–2026)
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748B' }}>
                    Publicaciones sin costo APC vs. apoyadas con fondo APC y curva Q1+Q2
                  </p>
                </div>
              </div>
              <div style={{ width: '100%', height: 290 }}>
                <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                  <ComposedChart data={annualChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                    <XAxis dataKey="year" tick={{ fontSize: 11.5, fontWeight: 700 }} />
                    <YAxis tick={{ fontSize: 11.5 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="Organicos" name="Sin costo APC (Orgánicos)" stackId="a" fill="#0891B2" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="ConAPC" name="Financiados con APC" stackId="a" fill="#10B981" radius={[6, 6, 0, 0]} />
                    <Line type="monotone" dataKey="Q1Q2" name="Alto Impacto Q1+Q2" stroke="#F59E0B" strokeWidth={3} dot={{ r: 4 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Distribución por Cuartil SCImago */}
            <div className="card" style={{ padding: '22px 24px' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                Distribución por Cuartil SCImago ({yearFilter === 'ALL' ? 'Histórico' : yearFilter})
              </h3>
              <p style={{ margin: '2px 0 12px', fontSize: '12px', color: '#64748B' }}>
                Haz clic en cualquier cuartil para explorar sus artículos en el catálogo nominal
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '100%', height: 250 }}>
                  <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                    <PieChart>
                      <Pie
                        data={quartilePieData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={58}
                        outerRadius={92}
                        paddingAngle={3}
                      >
                        {quartilePieData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div style={{ display: 'grid', gap: '8px' }}>
                  {[
                    { q: 'Q1', label: 'Cuartil Q1 (Élite)', count: metrics.q1, color: QUARTILE_COLORS.Q1 },
                    { q: 'Q2', label: 'Cuartil Q2 (Alto)', count: metrics.q2, color: QUARTILE_COLORS.Q2 },
                    { q: 'Q3', label: 'Cuartil Q3 (Medio)', count: metrics.q3, color: QUARTILE_COLORS.Q3 },
                    { q: 'Q4', label: 'Cuartil Q4 (Base)', count: metrics.q4, color: QUARTILE_COLORS.Q4 },
                    { q: 'S/C', label: 'Ponencias / S.C.', count: metrics.sc, color: QUARTILE_COLORS['S/C'] },
                  ].map((item) => (
                    <button
                      key={item.q}
                      onClick={() => {
                        setQuartileFilter(item.q);
                        setActiveTab('catalogo');
                      }}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 12px',
                        borderRadius: '10px',
                        border: '1px solid #E2E8F0',
                        background: '#F8FAFC',
                        cursor: 'pointer',
                        fontSize: '12.5px',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 700, color: '#1E293B' }}>
                        <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: item.color }} />
                        {item.label}
                      </span>
                      <strong style={{ color: '#0F172A' }}>{item.count.toLocaleString('es-CO')}</strong>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Facultades Oficiales + Top Revistas & Países Aliados */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '20px' }}>
            <div className="card" style={{ padding: '22px 24px' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                Producción por las 6 Unidades Académicas Oficiales
              </h3>
              <p style={{ margin: '2px 0 14px', fontSize: '12px', color: '#64748B' }}>
                Total de artículos identificados por facultad vs. porción Q1+Q2
              </p>
              <div style={{ width: '100%', height: 270 }}>
                <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                  <BarChart data={facultyChartData} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="shortName" width={145} tick={{ fontSize: 11.5, fontWeight: 700 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="Total" name="Total Scopus" fill="#0E7490" radius={[0, 6, 6, 0]} />
                    <Bar dataKey="Q1Q2" name="Q1 + Q2" fill="#10B981" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card" style={{ padding: '22px 24px' }}>
              <h3 style={{ margin: '0 0 12px', fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                Principales Revistas donde Publica Unisimón & Países Aliados
              </h3>
              <div style={{ display: 'grid', gap: '7px', marginBottom: '14px' }}>
                {topJournals.slice(0, 5).map((j, idx) => {
                  const qp = QUARTILE_PILLS[j.quartile] || QUARTILE_PILLS['S/C'];
                  return (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '8px 12px',
                        borderRadius: '10px',
                        background: '#F8FAFC',
                        border: '1px solid #E2E8F0',
                        fontSize: '12.5px',
                      }}
                    >
                      <div style={{ fontWeight: 700, color: '#0F172A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {idx + 1}. {j.journal}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                        <span style={{ padding: '2px 7px', borderRadius: '6px', background: qp.bg, color: qp.text, border: `1px solid ${qp.border}`, fontSize: '11px', fontWeight: 800 }}>
                          {j.quartile}
                        </span>
                        <strong style={{ color: '#09843B', minWidth: '52px', textAlign: 'right' }}>{j.count} docs</strong>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase', marginBottom: '6px' }}>
                🌍 Top Países de Coautoría Internacional
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {(data?.topPartnerCountries || []).slice(0, 8).map((c: any) => (
                  <span
                    key={c.country}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '999px',
                      background: '#EFF6FF',
                      border: '1px solid #BFDBFE',
                      color: '#1E40AF',
                      fontSize: '11.5px',
                      fontWeight: 700,
                    }}
                  >
                    {c.country}: <strong>{c.count}</strong>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
       * PESTAÑA 2: CATÁLOGO NOMINAL COMPLETO (TABLA LIMPIA + FILTROS ORDENADOS)
       * ======================================================================== */}
      {activeTab === 'catalogo' && (
        <div>
          {/* Clean Two-Row Filter Card */}
          <div className="card" style={{ padding: '16px 20px', marginBottom: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '12px', marginBottom: '12px', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 14px', borderRadius: '11px', border: '1.5px solid #CBD5E1', background: '#F8FAFC' }}>
                <Search size={17} color="#64748B" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por título del artículo, autor Unisimón, revista, ISSN, DOI o código EID..."
                  style={{ border: 'none', outline: 'none', background: 'transparent', width: '100%', fontSize: '13.5px', fontWeight: 600, color: '#0F172A' }}
                />
                {search && (
                  <button onClick={() => setSearch('')} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748B' }}>
                    <X size={15} />
                  </button>
                )}
              </div>

              <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>
                <strong>{filtered.length.toLocaleString('es-CO')}</strong> resultados · <strong>{metrics.citations.toLocaleString('es-CO')}</strong> citas
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '10px' }}>
              <select value={facultyFilter} onChange={(e) => setFacultyFilter(e.target.value)} style={{ padding: '8px 11px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', fontWeight: 600, background: 'white' }}>
                <option value="ALL">Facultad: Todas (6 unidades)</option>
                {(data?.faculties || []).map((f: string) => (
                  <option key={f} value={f}>{f}</option>
                ))}
                <option value="UNASSIGNED">Coautoría / Por clasificar</option>
              </select>

              <select value={quartileFilter} onChange={(e) => setQuartileFilter(e.target.value)} style={{ padding: '8px 11px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', fontWeight: 600, background: 'white' }}>
                <option value="ALL">Cuartil: Todos</option>
                <option value="Q1_Q2">Alto Impacto (Q1 + Q2)</option>
                <option value="Q1">Solo Q1</option>
                <option value="Q2">Solo Q2</option>
                <option value="Q3">Solo Q3</option>
                <option value="Q4">Solo Q4</option>
                <option value="S/C">Ponencias / Sin cuartil</option>
              </select>

              <select value={apcFilter} onChange={(e) => setApcFilter(e.target.value)} style={{ padding: '8px 11px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', fontWeight: 600, background: 'white' }}>
                <option value="ALL">Financiación: Todas</option>
                <option value="ORGANIC_NO_APC">Sin costo APC (Orgánicos)</option>
                <option value="WITH_APC">Pagados con Bolsa APC</option>
              </select>

              <select value={scopeFilter} onChange={(e) => setScopeFilter(e.target.value)} style={{ padding: '8px 11px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', fontWeight: 600, background: 'white' }}>
                <option value="ALL">Sede / Ámbito: Todos</option>
                <option value="BARRANQUILLA">Sede Barranquilla</option>
                <option value="CUCUTA">Sede Cúcuta</option>
                <option value="INTL">Coautoría Internacional</option>
                <option value="OA">Solo Acceso Abierto (OA)</option>
              </select>

              <select value={docTypeFilter} onChange={(e) => setDocTypeFilter(e.target.value)} style={{ padding: '8px 11px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', fontWeight: 600, background: 'white' }}>
                <option value="ALL">Tipo: Todos los documentos</option>
                <option value="AR_RE">Artículos y Revisiones</option>
                <option value="OTHER">Ponencias y Capítulos</option>
              </select>

              <select value={sdgFilter} onChange={(e) => setSdgFilter(e.target.value)} style={{ padding: '8px 11px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', fontWeight: 600, background: 'white' }}>
                <option value="ALL">Agenda 2030: Todos los ODS</option>
                {sdgDefinitions.map((sdg: any) => (
                  <option key={sdg.sdg} value={String(sdg.sdg)}>
                    {sdg.code} — {sdg.shortTitle}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Breathable, Crisp Publication Table */}
          <div className="card" style={{ overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.4px', color: '#64748B' }}>
                    <th style={{ padding: '13px 16px' }}>Año & Sede</th>
                    <th style={{ padding: '13px 16px' }}>Publicación & Fuente Indexada</th>
                    <th style={{ padding: '13px 16px' }}>Autores Unisimón & Facultad</th>
                    <th style={{ padding: '13px 16px', textAlign: 'center' }}>Cuartil</th>
                    <th style={{ padding: '13px 16px', textAlign: 'center' }}>Citas</th>
                    <th style={{ padding: '13px 16px', textAlign: 'center' }}>Vía Editorial</th>
                    <th style={{ padding: '13px 16px', textAlign: 'center' }}>Verificar</th>
                  </tr>
                </thead>
                <tbody>
                  {pageSlice.map((p) => {
                    const qp = QUARTILE_PILLS[p.scimago_quartile || 'S/C'] || QUARTILE_PILLS['S/C'];
                    const isEarlyAccess = Number(p.pub_year) > 2026;
                    return (
                      <tr
                        key={p.eid}
                        onClick={() => openDetail(p)}
                        style={{ borderBottom: '1px solid #F1F5F9', cursor: 'pointer', transition: 'background 0.12s' }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#F8FAFC')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'white')}
                      >
                        <td style={{ padding: '14px 16px', whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <span style={{ fontWeight: 800, fontSize: '14px', color: '#0F172A' }}>
                              {isEarlyAccess ? '2026' : p.pub_year}
                            </span>
                            {isEarlyAccess && (
                              <span title={`Portada adelantada Elsevier ${p.pub_year}`} style={{ fontSize: '9.5px', fontWeight: 800, padding: '1px 5px', borderRadius: '4px', background: '#FEF3C7', color: '#92400E' }}>
                                Early {p.pub_year}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>{p.subtype_description || 'Article'}</div>
                          <div style={{ fontSize: '10.5px', color: '#0284C7', fontWeight: 700, marginTop: '2px' }}>
                            {(p.campuses || []).join(' · ')}
                          </div>
                        </td>

                        <td style={{ padding: '14px 16px', maxWidth: '460px', verticalAlign: 'top' }}>
                          <div style={{ fontWeight: 700, color: '#0F172A', lineHeight: 1.4, marginBottom: '6px' }}>
                            {p.title}
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                            {p.journal_name && (
                              <span
                                title={p.journal_name}
                                style={{
                                  fontSize: '11.5px',
                                  fontWeight: 700,
                                  color: '#0E7490',
                                  maxWidth: '310px',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                  display: 'inline-block',
                                }}
                              >
                                📖 {p.journal_name}
                              </span>
                            )}
                            {p.open_access && (
                              <span style={{ fontSize: '10px', fontWeight: 800, padding: '1px 6px', borderRadius: '5px', background: '#FFFBEB', color: '#B45309', border: '1px solid #FDE68A' }}>
                                OA
                              </span>
                            )}
                            {p.is_international_collab && (
                              <span style={{ fontSize: '10px', fontWeight: 800, padding: '1px 6px', borderRadius: '5px', background: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE' }}>
                                Intl
                              </span>
                            )}
                            {Array.isArray(p.sdg_goals) &&
                              p.sdg_goals.slice(0, 3).map((g: number) => (
                                <span
                                  key={g}
                                  style={{ fontSize: '10px', fontWeight: 800, padding: '1px 6px', borderRadius: '5px', background: '#EEF2FF', color: '#4338CA', border: '1px solid #C7D2FE' }}
                                >
                                  ODS {g}
                                </span>
                              ))}
                          </div>
                        </td>

                        <td style={{ padding: '14px 16px', maxWidth: '250px', verticalAlign: 'top' }}>
                          <div style={{ fontWeight: 700, color: '#1E293B', lineHeight: 1.35 }}>
                            {(p.unisimon_author_names || []).slice(0, 2).join('; ') || p.creator || 'Filiación Unisimón'}
                            {(p.unisimon_author_names || []).length > 2 ? ` (+${p.unisimon_author_names.length - 2})` : ''}
                          </div>
                          <div style={{ fontSize: '11.5px', color: p.faculty_name ? '#09843B' : '#94A3B8', fontWeight: 600, marginTop: '3px' }}>
                            {p.faculty_name || 'Coautoría externa / multidisciplinar'}
                          </div>
                        </td>

                        <td style={{ padding: '14px 16px', textAlign: 'center', verticalAlign: 'top' }}>
                          <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: '999px', fontSize: '11.5px', fontWeight: 800, background: qp.bg, color: qp.text, border: `1px solid ${qp.border}` }}>
                            {p.scimago_quartile || 'S/C'}
                          </span>
                        </td>

                        <td style={{ padding: '14px 16px', textAlign: 'center', verticalAlign: 'top', fontWeight: 800, fontSize: '14px', color: p.cited_by_count > 0 ? '#4338CA' : '#94A3B8' }}>
                          {p.cited_by_count || 0}
                        </td>

                        <td style={{ padding: '14px 16px', textAlign: 'center', verticalAlign: 'top' }}>
                          {p.has_apc_support ? (
                            <span style={{ display: 'inline-block', fontSize: '11px', fontWeight: 800, padding: '3px 9px', borderRadius: '8px', background: '#ECFDF5', color: '#065F46', border: '1px solid #A7F3D0', whiteSpace: 'nowrap' }}>
                              💳 Fondo APC
                            </span>
                          ) : (
                            <span style={{ display: 'inline-block', fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '8px', background: '#F8FAFC', color: '#475569', border: '1px solid #E2E8F0', whiteSpace: 'nowrap' }}>
                              🌱 Orgánico
                            </span>
                          )}
                        </td>

                        <td style={{ padding: '14px 16px', textAlign: 'center', verticalAlign: 'top', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                          <a
                            href={`https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(p.eid)}&origin=resultslist`}
                            target="_blank"
                            rel="noreferrer"
                            style={{ fontSize: '12px', fontWeight: 800, color: '#EA580C', marginRight: '10px', textDecoration: 'none' }}
                          >
                            Scopus ↗
                          </a>
                          {p.doi && (
                            <a
                              href={`https://doi.org/${String(p.doi).replace(/^https?:\/\/doi\.org\//i, '')}`}
                              target="_blank"
                              rel="noreferrer"
                              style={{ fontSize: '12px', fontWeight: 800, color: '#2563EB', textDecoration: 'none' }}
                            >
                              DOI ↗
                            </a>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Clean Pagination Bar */}
            <div style={{ padding: '14px 20px', borderTop: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px', color: '#475569' }}>
              <span>
                Mostrando <strong>{filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}</strong> – <strong>{Math.min(page * PAGE_SIZE, filtered.length)}</strong> de <strong>{filtered.length.toLocaleString('es-CO')}</strong> publicaciones
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '6px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', background: 'white', cursor: page <= 1 ? 'not-allowed' : 'pointer', opacity: page <= 1 ? 0.45 : 1, fontWeight: 700 }}
                >
                  <ChevronLeft size={15} /> Anterior
                </button>
                <span style={{ fontWeight: 700, padding: '0 6px' }}>
                  {page} / {totalPages}
                </span>
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '6px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', background: 'white', cursor: page >= totalPages ? 'not-allowed' : 'pointer', opacity: page >= totalPages ? 0.45 : 1, fontWeight: 700 }}
                >
                  Siguiente <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
       * PESTAÑA 3: TOP INVESTIGADORES UNISIMÓN & SEDES
       * ======================================================================== */}
      {activeTab === 'autores' && (
        <div className="card" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: '#0F172A' }}>
                Top 20 Investigadores Unisimón por Producción Indexada en Scopus
              </h3>
              <p style={{ margin: '3px 0 0', fontSize: '12.5px', color: '#64748B' }}>
                Haz clic en cualquier investigador para filtrar automáticamente todas sus publicaciones en el catálogo nominal
              </p>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', fontSize: '11px', textTransform: 'uppercase', color: '#64748B' }}>
                  <th style={{ padding: '12px 14px' }}>#</th>
                  <th style={{ padding: '12px 14px' }}>Investigador(a) Unisimón</th>
                  <th style={{ padding: '12px 14px' }}>Facultad Oficial</th>
                  <th style={{ padding: '12px 14px', textAlign: 'center' }}>Docs Scopus</th>
                  <th style={{ padding: '12px 14px', textAlign: 'center' }}>Alto Impacto Q1+Q2</th>
                  <th style={{ padding: '12px 14px', textAlign: 'center' }}>Con Apoyo APC</th>
                  <th style={{ padding: '12px 14px', textAlign: 'center' }}>Citaciones</th>
                </tr>
              </thead>
              <tbody>
                {topAuthors.map((au, idx) => (
                  <tr
                    key={au.name}
                    onClick={() => {
                      setSearch(au.name);
                      setActiveTab('catalogo');
                    }}
                    style={{ borderBottom: '1px solid #F1F5F9', cursor: 'pointer' }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = '#F8FAFC')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'white')}
                  >
                    <td style={{ padding: '12px 14px', fontWeight: 800, color: idx < 3 ? '#09843B' : '#64748B' }}>
                      {idx + 1}
                    </td>
                    <td style={{ padding: '12px 14px', fontWeight: 800, color: '#0F172A' }}>{au.name}</td>
                    <td style={{ padding: '12px 14px', color: '#475569' }}>{au.faculty}</td>
                    <td style={{ padding: '12px 14px', textAlign: 'center', fontWeight: 900, fontSize: '14px', color: '#0F172A' }}>
                      {au.papers}
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'center', fontWeight: 800, color: '#09843B' }}>
                      {au.q1q2} ({Math.round((au.q1q2 / Math.max(1, au.papers)) * 100)}%)
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'center', fontWeight: 700, color: '#0E7490' }}>
                      {au.apcCount} APC · {au.papers - au.apcCount} orgánicos
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'center', fontWeight: 800, color: '#4338CA' }}>
                      {au.citations.toLocaleString('es-CO')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================
       * PESTAÑA 4: MAPA DE LOS 17 ODS EN EL UNIVERSO SCOPUS UNISIMÓN
       * ======================================================================== */}
      {activeTab === 'ods' && (
        <div className="card" style={{ padding: '24px' }}>
          <h3 style={{ margin: '0 0 4px', fontSize: '17px', fontWeight: 800, color: '#0F172A' }}>
            Huella de las {metrics.total.toLocaleString('es-CO')} Publicaciones Scopus en los 17 Objetivos de Desarrollo Sostenible
          </h3>
          <p style={{ margin: '0 0 18px', fontSize: '12.5px', color: '#64748B' }}>
            Etiquetado multi-ODS oficial vía clasificador Scopus/Aurora por DOI y resúmenes de Elsevier. Haz clic en cualquier ODS para abrir sus publicaciones.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '12px' }}>
            {sdgGrid.map((s: any) => (
              <button
                key={s.sdg}
                onClick={() => {
                  setSdgFilter(String(s.sdg));
                  setActiveTab('catalogo');
                }}
                style={{
                  textAlign: 'left',
                  padding: '14px 16px',
                  borderRadius: '14px',
                  border: `1.5px solid ${s.color}40`,
                  background: 'white',
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ padding: '3px 9px', borderRadius: '7px', background: s.color, color: 'white', fontSize: '11px', fontWeight: 900 }}>
                    {s.code}
                  </span>
                  <span style={{ fontSize: '22px', fontWeight: 900, color: '#0F172A' }}>
                    {s.count.toLocaleString('es-CO')}
                  </span>
                </div>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#1E293B', minHeight: '34px', lineHeight: 1.3 }}>
                  {s.shortTitle}
                </div>
                <div style={{ fontSize: '11px', color: '#64748B', marginTop: '6px', fontWeight: 600 }}>
                  {s.q1q2} en Q1+Q2 · {s.citations.toLocaleString('es-CO')} citas
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================================
       * PESTAÑA 5: RECUPERACIÓN AF-ID SCOPUS (SEDE ÚNICA CENTRALIZADA)
       * ======================================================================== */}
      {activeTab === 'afid' && (
        <PipelineAfidWorkspace initialSubTab="afid" onDataMutated={loadCatalog} />
      )}

      {/* ─── MODAL DE DETALLE COMPLETO ─── */}
      {selectedPub && (
        <div
          onClick={() => setSelectedPub(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 110, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: 'white', borderRadius: '20px', maxWidth: '780px', width: '100%', maxHeight: '88vh', overflowY: 'auto', padding: '28px', position: 'relative', boxShadow: '0 20px 50px rgba(0,0,0,0.22)' }}
          >
            <button
              onClick={() => setSelectedPub(null)}
              style={{ position: 'absolute', top: '18px', right: '18px', border: 'none', background: '#F1F5F9', borderRadius: '50%', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <X size={16} />
            </button>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
              <span style={{ fontSize: '11px', fontWeight: 900, padding: '3px 9px', borderRadius: '6px', background: '#FFF7ED', color: '#C2410C', border: '1px solid #FED7AA' }}>
                {selectedPub.eid}
              </span>
              <span style={{ fontSize: '11px', fontWeight: 900, padding: '3px 9px', borderRadius: '6px', background: '#ECFDF5', color: '#065F46' }}>
                SCImago {selectedPub.scimago_quartile || 'S/C'}
              </span>
              <span style={{ fontSize: '11px', fontWeight: 800, padding: '3px 9px', borderRadius: '6px', background: '#F1F5F9', color: '#334155' }}>
                {selectedPub.subtype_description} · {selectedPub.cover_date || selectedPub.pub_year}
              </span>
            </div>

            <h3 style={{ fontSize: '19px', fontWeight: 800, color: '#0F172A', lineHeight: 1.35, margin: '0 0 14px' }}>
              {selectedPub.title}
            </h3>

            <div style={{ fontSize: '12.5px', color: '#334155', display: 'grid', gap: '8px', background: '#F8FAFC', padding: '16px', borderRadius: '12px', marginBottom: '14px', border: '1px solid #E2E8F0' }}>
              <div><strong>Todos los autores:</strong> {selectedPub.authors_summary || selectedPub.creator}</div>
              <div><strong>Autores con filiación Unisimón:</strong> {(selectedPub.unisimon_author_names || []).join('; ') || 'Verificados por AF-ID'}</div>
              <div><strong>Facultad / Programa:</strong> {selectedPub.faculty_name || 'Multidisciplinar'} {selectedPub.program_name ? `· ${selectedPub.program_name}` : ''}</div>
              <div><strong>Revista / Fuente:</strong> {selectedPub.journal_name} {selectedPub.issn ? `(ISSN ${selectedPub.issn})` : ''}</div>
              <div><strong>Países de coautoría:</strong> {(selectedPub.countries || []).join(', ') || 'Colombia'} · <strong>Sedes:</strong> {(selectedPub.campuses || []).join(', ')}</div>
              <div>
                <strong>Vía de Publicación:</strong>{' '}
                {selectedPub.has_apc_support
                  ? `Financiado por Fondo APC Unisimón ($${Number(selectedPub.apc_paid_cop || 0).toLocaleString('es-CO')} COP)`
                  : 'Publicación orgánica / Revista Diamante / Convenio sin desembolso APC'}
              </div>
              {Array.isArray(selectedPub.sdg_goals) && selectedPub.sdg_goals.length > 0 && (
                <div>
                  <strong>Objetivos de Desarrollo Sostenible (Agenda 2030):</strong>{' '}
                  {selectedPub.sdg_goals.map((g: number) => `ODS ${g}`).join(' · ')}{' '}
                  <span style={{ fontSize: '11px', color: '#6D28D9' }}>({selectedPub.sdg_source})</span>
                </div>
              )}
            </div>

            {detailFull?.auth_keywords && (
              <div style={{ fontSize: '12px', color: '#475569', marginBottom: '12px' }}>
                <strong>Palabras clave de autor (Scopus):</strong> {detailFull.auth_keywords}
              </div>
            )}

            {detailFull?.abstract_text && (
              <div style={{ fontSize: '12.5px', color: '#1E293B', lineHeight: 1.65, padding: '14px 16px', borderRadius: '12px', border: '1px solid #E2E8F0', marginBottom: '16px' }}>
                <strong style={{ display: 'block', marginBottom: '4px' }}>Resumen indexado en Scopus:</strong>
                {detailFull.abstract_text}
              </div>
            )}

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <a
                href={`https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(selectedPub.eid)}&origin=resultslist`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary btn-sm"
              >
                Abrir Registro en Elsevier Scopus <ExternalLink size={13} />
              </a>
              {selectedPub.doi && (
                <a
                  href={`https://doi.org/${String(selectedPub.doi).replace(/^https?:\/\/doi\.org\//i, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary btn-sm"
                >
                  Abrir Artículo vía DOI <ExternalLink size={13} />
                </a>
              )}
              {selectedPub.has_apc_support && (
                <Link
                  href={`/articulos?q=${encodeURIComponent(selectedPub.doi || selectedPub.eid || selectedPub.title)}`}
                  className="btn btn-secondary btn-sm"
                >
                  Ver Historia 360° del Artículo (Similitud · ENAGO · APC) →
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
