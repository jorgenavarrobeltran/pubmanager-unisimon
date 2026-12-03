'use client';

import { useState, useEffect, useMemo } from 'react';
import { exportDocentes360ToExcel } from '@/lib/docentesExcelGenerator';
import { OFFICIAL_UNISIMON_FACULTIES } from '@/lib/unisimonFaculties';
import { readInstantClientCache, writeInstantClientCache } from '@/lib/clientFastCache';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  Users,
  Search,
  Download,
  DollarSign,
  BookOpen,
  Receipt,
  Languages,
  Award,
  Handshake,
  Presentation,
  FileSearch,
  GitBranch,
  ExternalLink,
  X,
  ChevronLeft,
  ChevronRight,
  Building2,
  Sparkles,
  CheckCircle2,
  Library,
  Calendar,
} from 'lucide-react';

const PAGE_SIZE = 20;

const OFFICIAL_FACULTIES = OFFICIAL_UNISIMON_FACULTIES;

function normText(s?: string | null): string {
  if (!s) return '';
  return String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const fmtCOP = (n: number) =>
  `$${Math.round(n || 0).toLocaleString('es-CO')}`;

const fmtMillions = (n: number) => {
  if (!n) return '$0';
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(n / 1_000).toLocaleString('es-CO')}K`;
};

function extractItemYear(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && raw >= 1990 && raw <= 2100) return String(raw);
  const m = String(raw).match(/(19\d{2}|20\d{2})/);
  return m ? m[1] : null;
}

function projectDocenteToYear(d: any, yearFilter: string): any {
  if (yearFilter === 'all') return d;

  const apcItems = (d.apc?.items || []).filter((i: any) => extractItemYear(i.year) === yearFilter);
  const apcPaidCOP = apcItems.filter((i: any) => !i.isProjected).reduce((s: number, i: any) => s + (Number(i.cop) || 0), 0);
  const apcProjCOP = apcItems.filter((i: any) => i.isProjected).reduce((s: number, i: any) => s + (Number(i.cop) || 0), 0);
  const apcTotalCOP = apcPaidCOP + apcProjCOP;
  const apcScopusCount = apcItems.filter((i: any) => i.inScopus).length;
  const apcCitations = apcItems.reduce((s: number, i: any) => s + (Number(i.citations) || 0), 0);
  const apcQ1 = apcItems.filter((i: any) => i.quartile === 'Q1').length;
  const apcQ2 = apcItems.filter((i: any) => i.quartile === 'Q2').length;

  const transItems = (d.translations?.items || []).filter((i: any) => extractItemYear(i.year) === yearFilter);
  const transWords = transItems.reduce((s: number, i: any) => s + (Number(i.words) || 0), 0);
  const transUSD = Math.round(transItems.reduce((s: number, i: any) => s + (Number(i.usd) || 0), 0) * 100) / 100;
  const transCOP = transItems.reduce((s: number, i: any) => s + (Number(i.cop) || 0), 0);

  const bookItems = (d.books?.items || []).filter((i: any) => extractItemYear(i.year) === yearFilter);
  const booksProRataCOP = bookItems.reduce((s: number, i: any) => s + (Number(i.proRataCostCOP) || 0), 0);
  const booksTotalObrasCOP = bookItems.reduce((s: number, i: any) => s + (Number(i.totalBookCostCOP) || 0), 0);
  const asAuthor = bookItems.filter((i: any) =>
    Array.isArray(i.roles) ? i.roles.some((r: string) => /autor/i.test(r)) : true
  ).length;
  const asEditorCompiler = bookItems.filter(
    (i: any) => Array.isArray(i.roles) && i.roles.some((r: string) => /editor|compilador/i.test(r))
  ).length;

  const artItems = (d.articulos?.items || []).filter((i: any) => extractItemYear(i.year) === yearFilter);
  const simItems = (d.similitud?.items || []).filter((i: any) => extractItemYear(i.year) === yearFilter);
  const simAvg =
    simItems.length > 0
      ? Math.round((simItems.reduce((s: number, x: any) => s + (Number(x.similarityPct) || 0), 0) / simItems.length) * 100) / 100
      : null;
  const mentItems = (d.mentorias?.items || []).filter((i: any) => extractItemYear(i.date) === yearFilter);
  const certItems = (d.certificados?.items || []).filter((i: any) => extractItemYear(i.date) === yearFilter);
  const jornItems = (d.jornadas?.items || []).filter((i: any) => extractItemYear(i.editionId) === yearFilter);

  const activeModulesCount =
    (apcItems.length > 0 ? 1 : 0) +
    (transItems.length > 0 ? 1 : 0) +
    (bookItems.length > 0 ? 1 : 0) +
    (artItems.length > 0 ? 1 : 0) +
    (simItems.length > 0 ? 1 : 0) +
    (mentItems.length > 0 ? 1 : 0) +
    (certItems.length > 0 ? 1 : 0) +
    (jornItems.length > 0 ? 1 : 0);

  const investmentCOP = apcTotalCOP + transCOP + booksProRataCOP;
  const totalProducts = apcItems.length + transItems.length + bookItems.length;

  return {
    ...d,
    apc: {
      ...d.apc,
      count: apcItems.length,
      paidCOP: apcPaidCOP,
      projectedCOP: apcProjCOP,
      totalCOP: apcTotalCOP,
      q1: apcQ1,
      q2: apcQ2,
      scopusCount: apcScopusCount,
      citations: apcCitations,
      items: apcItems,
    },
    translations: {
      ...d.translations,
      count: transItems.length,
      words: transWords,
      totalUSD: transUSD,
      totalCOP: transCOP,
      items: transItems,
    },
    books: {
      ...d.books,
      count: bookItems.length,
      asAuthor,
      asEditorCompiler,
      proRataCostCOP: booksProRataCOP,
      totalObrasCostCOP: booksTotalObrasCOP,
      items: bookItems,
    },
    articulos: {
      ...d.articulos,
      count: artItems.length,
      items: artItems,
    },
    similitud: {
      ...d.similitud,
      count: simItems.length,
      avgSimilarityPct: simAvg,
      items: simItems,
    },
    mentorias: {
      ...d.mentorias,
      count: mentItems.length,
      items: mentItems,
    },
    certificados: {
      ...d.certificados,
      count: certItems.length,
      items: certItems,
    },
    jornadas: {
      ...d.jornadas,
      count: jornItems.length,
      certifiedCount: jornItems.filter((j: any) => j.certified).length,
      items: jornItems,
    },
    totals: {
      ...d.totals,
      investmentCOP,
      totalInvestmentCOP: investmentCOP,
      apcCOP: apcTotalCOP,
      translationsCOP: transCOP,
      translationsUSD: transUSD,
      booksProRataCOP,
      booksTotalObrasCOP,
      totalProducts,
      scopusIndexedApc: apcScopusCount,
      scopusCitationsApc: apcCitations,
      activeModulesCount,
    },
  };
}

export default function Docentes360Page() {
  const [masterData, setMasterData] = useState<any>(() =>
    readInstantClientCache('docentes-360') || {
      officialFaculties: OFFICIAL_UNISIMON_FACULTIES,
      summary: {
        totalDocentes: 0,
        withCedula: 0,
        withEmail: 0,
        withOrcid: 0,
        withScopusAuId: 0,
        activeWithServices: 0,
        totalInvestmentCOP: 0,
        totalApcCOP: 0,
        totalTranslationsCOP: 0,
        totalTranslationsUSD: 0,
        totalBooksProRataCOP: 0,
      },
      docentes: [],
    }
  );
  const [activeTab, setActiveTab] = useState<'directorio' | 'analitica'>('directorio');

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedYear, setSelectedYear] = useState('all');
  const [selectedFaculty, setSelectedFaculty] = useState('all');
  const [selectedCampus, setSelectedCampus] = useState('all');
  const [selectedService, setSelectedService] = useState('con_actividad');
  const [sortBy, setSortBy] = useState<'inversion' | 'h_index' | 'apc' | 'libros' | 'traducciones' | 'citas' | 'nombre'>('inversion');
  const [currentPage, setCurrentPage] = useState(1);

  // Selected Docente 360 Modal
  const [selectedDocente, setSelectedDocente] = useState<any | null>(null);
  const [modalSection, setModalSection] = useState<'resumen' | 'apc' | 'traducciones' | 'libros' | 'acompanamiento'>('resumen');

  useEffect(() => {
    const cached = readInstantClientCache('docentes-360');
    if (cached && Array.isArray(cached.docentes) && cached.docentes.length > 0) {
      setMasterData(cached);
    }
    fetch('/api/docentes', { cache: 'no-store' })
      .then(res => (res.ok ? res.json() : null))
      .then(json => {
        if (json && Array.isArray(json.docentes) && json.docentes.length > 0) {
          writeInstantClientCache('docentes-360', json);
          setMasterData(json);
        }
      })
      .catch(() => {});
  }, []);

  const allDocentes: any[] = useMemo(() => masterData?.docentes || [], [masterData]);

  const availableYears: string[] = useMemo(() => {
    const yrs = new Set<string>(['2026', '2025', '2024', '2023']);
    for (const d of allDocentes) {
      for (const i of d.apc?.items || []) { const y = extractItemYear(i.year); if (y) yrs.add(y); }
      for (const i of d.translations?.items || []) { const y = extractItemYear(i.year); if (y) yrs.add(y); }
      for (const i of d.books?.items || []) { const y = extractItemYear(i.year); if (y) yrs.add(y); }
      for (const i of d.articulos?.items || []) { const y = extractItemYear(i.year); if (y) yrs.add(y); }
      for (const i of d.similitud?.items || []) { const y = extractItemYear(i.year); if (y) yrs.add(y); }
      for (const i of d.mentorias?.items || []) { const y = extractItemYear(i.date); if (y) yrs.add(y); }
      for (const i of d.certificados?.items || []) { const y = extractItemYear(i.date); if (y) yrs.add(y); }
      for (const i of d.jornadas?.items || []) { const y = extractItemYear(i.editionId); if (y) yrs.add(y); }
    }
    return Array.from(yrs)
      .filter((y) => Number(y) >= 2000 && Number(y) <= 2030)
      .sort((a, b) => Number(b) - Number(a));
  }, [allDocentes]);

  const yearScopedDocentes: any[] = useMemo(
    () => allDocentes.map((d) => projectDocenteToYear(d, selectedYear)),
    [allDocentes, selectedYear]
  );

  const activeCountInYear = useMemo(
    () => yearScopedDocentes.filter((d) => (d.totals?.activeModulesCount || 0) > 0).length,
    [yearScopedDocentes]
  );

  const filteredDocentes = useMemo(() => {
    const qTokens = normText(searchTerm).split(' ').filter(Boolean);

    const filtered = yearScopedDocentes.filter(d => {
      if (selectedFaculty !== 'all' && d.faculty !== selectedFaculty) return false;
      if (selectedCampus !== 'all' && d.campus !== selectedCampus) return false;

      if (selectedService === 'con_actividad' && (d.totals?.activeModulesCount || 0) === 0) return false;
      if (selectedService === 'con_inversion' && (d.totals?.investmentCOP || 0) <= 0) return false;
      if (selectedService === 'apc' && (d.apc?.count || 0) === 0) return false;
      if (selectedService === 'traducciones' && (d.translations?.count || 0) === 0) return false;
      if (selectedService === 'libros' && (d.books?.count || 0) === 0) return false;
      if (selectedService === 'mentorias' && (d.mentorias?.count || 0) === 0) return false;
      if (selectedService === 'certificados' && (d.certificados?.count || 0) === 0) return false;
      if (selectedService === 'jornadas' && (d.jornadas?.count || 0) === 0) return false;
      if (selectedService === 'similitud' && (d.similitud?.count || 0) === 0) return false;
      if (selectedService === 'con_h_index' && (d.authorMetrics?.hIndexScopus || d.authorMetrics?.hIndexUnisimon || 0) <= 0) return false;

      if (qTokens.length > 0) {
        const hay = normText([
          d.name,
          d.legalName,
          d.docId,
          d.docIdAlt,
          d.email,
          d.faculty,
          d.program,
          d.groupName,
          d.orcid,
          d.scopusAuthorId,
        ].filter(Boolean).join(' | '));
        if (!qTokens.every(t => hay.includes(t))) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'inversion') {
        return (b.totals?.investmentCOP || 0) - (a.totals?.investmentCOP || 0) || (b.totals?.totalProducts || 0) - (a.totals?.totalProducts || 0);
      }
      if (sortBy === 'h_index') {
        const ha = a.authorMetrics?.hIndexScopus ?? a.authorMetrics?.hIndexUnisimon ?? 0;
        const hb = b.authorMetrics?.hIndexScopus ?? b.authorMetrics?.hIndexUnisimon ?? 0;
        return hb - ha || (b.authorMetrics?.scopusCitationsTotal || 0) - (a.authorMetrics?.scopusCitationsTotal || 0);
      }
      if (sortBy === 'apc') return (b.apc?.count || 0) - (a.apc?.count || 0) || (b.totals?.apcCOP || 0) - (a.totals?.apcCOP || 0);
      if (sortBy === 'libros') return (b.books?.count || 0) - (a.books?.count || 0);
      if (sortBy === 'traducciones') return (b.translations?.count || 0) - (a.translations?.count || 0) || (b.totals?.translationsCOP || 0) - (a.totals?.translationsCOP || 0);
      if (sortBy === 'citas') return (b.authorMetrics?.scopusCitationsTotal || b.apc?.citations || 0) - (a.authorMetrics?.scopusCitationsTotal || a.apc?.citations || 0);
      return String(a.name || '').localeCompare(String(b.name || ''), 'es');
    });
  }, [yearScopedDocentes, searchTerm, selectedFaculty, selectedCampus, selectedService, sortBy]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedYear, selectedFaculty, selectedCampus, selectedService, sortBy]);

  const totalPages = Math.ceil(filteredDocentes.length / PAGE_SIZE) || 1;
  const paginatedDocentes = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredDocentes.slice(start, start + PAGE_SIZE);
  }, [filteredDocentes, currentPage]);

  // Dynamic KPIs over filtered scope
  const kpis = useMemo(() => {
    let invTotal = 0;
    let apcCOP = 0;
    let tradCOP = 0;
    let tradUSD = 0;
    let booksCOP = 0;
    let apcPapers = 0;
    let scopusPapers = 0;
    let citations = 0;
    let bookParticipations = 0;
    let translationsCount = 0;
    let accompanimentCount = 0;

    for (const d of filteredDocentes) {
      invTotal += d.totals?.investmentCOP || 0;
      apcCOP += d.totals?.apcCOP || 0;
      tradCOP += d.totals?.translationsCOP || 0;
      tradUSD += d.totals?.translationsUSD || 0;
      booksCOP += d.totals?.booksProRataCOP || 0;
      apcPapers += d.apc?.count || 0;
      scopusPapers += d.apc?.scopusCount || 0;
      citations += d.apc?.citations || 0;
      bookParticipations += d.books?.count || 0;
      translationsCount += d.translations?.count || 0;
      accompanimentCount +=
        (d.mentorias?.count || 0) +
        (d.certificados?.count || 0) +
        (d.jornadas?.count || 0) +
        (d.similitud?.count || 0);
    }

    return {
      count: filteredDocentes.length,
      invTotal,
      apcCOP,
      tradCOP,
      tradUSD,
      booksCOP,
      apcPapers,
      scopusPapers,
      citations,
      bookParticipations,
      translationsCount,
      accompanimentCount,
    };
  }, [filteredDocentes]);

  // Faculty breakdown chart data
  const facultyAnalytics = useMemo(() => {
    const map: Record<string, {
      facultad: string;
      shortName: string;
      docentes: number;
      apcM: number;
      tradM: number;
      librosM: number;
      totalM: number;
      apcCount: number;
      librosCount: number;
    }> = {};

    for (const fac of OFFICIAL_FACULTIES) {
      map[fac] = {
        facultad: fac,
        shortName: fac,
        docentes: 0,
        apcM: 0,
        tradM: 0,
        librosM: 0,
        totalM: 0,
        apcCount: 0,
        librosCount: 0,
      };
    }

    for (const d of filteredDocentes) {
      const f = d.faculty;
      if (!map[f]) continue;
      map[f].docentes++;
      map[f].apcM += (d.totals?.apcCOP || 0) / 1_000_000;
      map[f].tradM += (d.totals?.translationsCOP || 0) / 1_000_000;
      map[f].librosM += (d.totals?.booksProRataCOP || 0) / 1_000_000;
      map[f].totalM += (d.totals?.investmentCOP || 0) / 1_000_000;
      map[f].apcCount += d.apc?.count || 0;
      map[f].librosCount += d.books?.count || 0;
    }

    return Object.values(map)
      .map(item => ({
        ...item,
        apcM: Number(item.apcM.toFixed(1)),
        tradM: Number(item.tradM.toFixed(1)),
        librosM: Number(item.librosM.toFixed(1)),
        totalM: Number(item.totalM.toFixed(1)),
      }))
      .sort((a, b) => b.totalM - a.totalM);
  }, [filteredDocentes]);

  const top12Investment = useMemo(() => {
    return [...filteredDocentes]
      .sort((a, b) => (b.totals?.investmentCOP || 0) - (a.totals?.investmentCOP || 0))
      .slice(0, 12);
  }, [filteredDocentes]);

  const openDocenteModal = (docente: any) => {
    setSelectedDocente(docente);
    setModalSection('resumen');
  };

  return (
    <div className="page-container" style={{ color: 'var(--text-primary)' }}>
      {/* ─── HERO BANNER ─── */}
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
        <div style={{ position: 'absolute', right: '-30px', top: '-35px', opacity: 0.09, pointerEvents: 'none' }}>
          <Users size={250} />
        </div>

        <div style={{ zIndex: 1, maxWidth: '720px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              background: 'rgba(255,255,255,0.18)',
              padding: '6px 14px',
              borderRadius: '30px',
              fontSize: '11.5px',
              fontWeight: 700,
              letterSpacing: '0.5px',
              marginBottom: '10px',
              border: '1px solid rgba(255,255,255,0.28)',
            }}
          >
            <Sparkles size={14} /> DIRECTORIO MAESTRO ÚNICO UNISIMÓN · 8 MÓDULOS INTEGRADOS
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2 }}>
            Docentes 360°: Producción Científica, Servicios y Gastos por Autor
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            Estado de cuenta integral de los docentes e investigadores de la Universidad Simón Bolívar cruzando por cédula, ORCID y{' '}
            <code>AU-ID</code> Scopus los <strong>8 servicios misionales</strong> (Pagos APC, Traducciones ENAGO, Libros Unisimón, Trazabilidad,
            Similitud Compilatio, Mentorías, Certificados Minciencias y Jornadas de Capacitación).
          </p>
        </div>

        <div
          style={{
            zIndex: 1,
            background: 'rgba(255,255,255,0.14)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(255,255,255,0.28)',
            borderRadius: '16px',
            padding: '16px 22px',
            minWidth: '280px',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', color: '#A7F3D0' }}>
            Base Maestra Unificada
          </div>
          <div style={{ fontSize: '28px', fontWeight: 800, lineHeight: 1.15, marginTop: '4px' }}>
            {(masterData?.summary?.totalDocentes || allDocentes.length).toLocaleString('es-CO')} <span style={{ fontSize: '14px', fontWeight: 600 }}>docentes</span>
          </div>
          <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.88)', marginTop: '4px' }}>
            {masterData?.summary?.withCedula || 0} con cédula • {masterData?.summary?.withScopusAuId || 0} con AU-ID Scopus • {masterData?.summary?.withOrcid || 0} con ORCID
          </div>
        </div>
      </div>

      {/* ─── TOP ACTION BAR, TABS & GLOBAL YEAR FILTER ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
          <div style={{ display: 'flex', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
            <button
              type="button"
              onClick={() => setActiveTab('directorio')}
              style={{
                padding: '8px 18px',
                borderRadius: '9px',
                border: 'none',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                background: activeTab === 'directorio' ? 'white' : 'transparent',
                color: activeTab === 'directorio' ? '#09843B' : 'var(--gray-600)',
                boxShadow: activeTab === 'directorio' ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              <Users size={16} /> Directorio y Gastos por Docente ({filteredDocentes.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('analitica')}
              style={{
                padding: '8px 18px',
                borderRadius: '9px',
                border: 'none',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                background: activeTab === 'analitica' ? 'white' : 'transparent',
                color: activeTab === 'analitica' ? '#09843B' : 'var(--gray-600)',
                boxShadow: activeTab === 'analitica' ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              <Building2 size={16} /> Analítica por Facultad y Top Inversión
            </button>
          </div>

          {/* Selector Global de Año (aplica tanto al Directorio como a Analítica por Facultad) */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'white',
              padding: '5px 8px 5px 12px',
              borderRadius: '12px',
              border: selectedYear !== 'all' ? '1.5px solid #09843B' : '1px solid var(--gray-200)',
              boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
            }}
          >
            <Calendar size={15} color="#09843B" />
            <span style={{ fontSize: '12px', fontWeight: 800, color: '#334155' }}>Año:</span>
            {(['all', '2026', '2025', '2024'] as const).map((yr) => {
              const active = selectedYear === yr;
              return (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setSelectedYear(yr)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '8px',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '12px',
                    fontWeight: 800,
                    background: active ? '#09843B' : '#F1F5F9',
                    color: active ? 'white' : '#475569',
                  }}
                >
                  {yr === 'all' ? 'Todos' : yr}
                </button>
              );
            })}
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              aria-label="Seleccionar cualquier año"
              style={{
                padding: '4px 8px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '12px',
                fontWeight: 700,
                color: '#0F172A',
                background: '#F8FAFC',
                cursor: 'pointer',
              }}
            >
              <option value="all">Histórico completo</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  Año {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            exportDocentes360ToExcel(
              filteredDocentes,
              masterData?.summary,
              `Año: ${selectedYear === 'all' ? 'Histórico Completo' : selectedYear} | ${selectedFaculty === 'all' ? 'Todas las Facultades' : selectedFaculty} | Servicio: ${selectedService}`
            )
          }
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 18px',
            borderRadius: '10px',
            border: '1px solid #86EFAC',
            background: '#ECFDF5',
            color: '#065F46',
            fontSize: '13px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <Download size={16} /> Exportar Matriz Docentes 360° (.xlsx)
        </button>
      </div>

      {/* ─── CONSOLIDATED INVESTMENT & PRODUCTION KPI STRIP ─── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(225px, 1fr))', gap: '16px', marginBottom: '22px' }}>
        <div style={{ background: 'white', borderRadius: '16px', padding: '18px 20px', border: '1px solid var(--gray-200)', borderLeft: '4px solid #09843B' }}>
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>
            Inversión Nominal {selectedYear === 'all' ? 'Acumulada' : `(${selectedYear})`}
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#09843B', marginTop: '4px' }}>
            {fmtMillions(kpis.invTotal)} <span style={{ fontSize: '12px', fontWeight: 600 }}>COP</span>
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--gray-500)', marginTop: '3px' }}>
            APC + Traducciones + Libros DataWave
          </div>
        </div>

        <div style={{ background: 'white', borderRadius: '16px', padding: '18px 20px', border: '1px solid var(--gray-200)', borderLeft: '4px solid #0284C7' }}>
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>
            Pagos APC y Retorno Scopus {selectedYear !== 'all' ? `(${selectedYear})` : ''}
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#0284C7', marginTop: '4px' }}>
            {fmtMillions(kpis.apcCOP)} <span style={{ fontSize: '12px', fontWeight: 600 }}>({kpis.apcPapers} art.)</span>
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--gray-500)', marginTop: '3px' }}>
            {kpis.scopusPapers} en Scopus • {kpis.citations.toLocaleString('es-CO')} citas
          </div>
        </div>

        <div style={{ background: 'white', borderRadius: '16px', padding: '18px 20px', border: '1px solid var(--gray-200)', borderLeft: '4px solid #4F46E5' }}>
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>
            Traducciones ENAGO {selectedYear !== 'all' ? `(${selectedYear})` : 'Nominales'}
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#4F46E5', marginTop: '4px' }}>
            {fmtMillions(kpis.tradCOP)} <span style={{ fontSize: '12px', fontWeight: 600 }}>({kpis.translationsCount} ord.)</span>
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--gray-500)', marginTop: '3px' }}>
            Equivalente a USD {kpis.tradUSD.toLocaleString('es-CO', { maximumFractionDigits: 0 })}
          </div>
        </div>

        <div style={{ background: 'white', borderRadius: '16px', padding: '18px 20px', border: '1px solid var(--gray-200)', borderLeft: '4px solid #D97706' }}>
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase' }}>
            Libros Unisimón y Acompañamiento {selectedYear !== 'all' ? `(${selectedYear})` : ''}
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#D97706', marginTop: '4px' }}>
            {kpis.bookParticipations.toLocaleString('es-CO')} <span style={{ fontSize: '12px', fontWeight: 600 }}>autorías libros</span>
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--gray-500)', marginTop: '3px' }}>
            {fmtMillions(kpis.booksCOP)} OC libros • {kpis.accompanimentCount} acomp./cert.
          </div>
        </div>
      </div>

      {/* ─── TAB 1: MASTER DIRECTORY & PER-AUTHOR ACCOUNT TABLE ─── */}
      {activeTab === 'directorio' && (
        <div style={{ background: 'white', borderRadius: '18px', border: '1px solid var(--gray-200)', overflow: 'hidden', boxShadow: '0 4px 16px rgba(0,0,0,0.03)' }}>
          {/* Filters Toolbar */}
          <div style={{ padding: '18px 22px', borderBottom: '1px solid var(--gray-100)', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 280px', minWidth: '240px' }}>
              <Search size={16} color="var(--gray-400)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Buscar docente por nombre, cédula, correo, AU-ID Scopus, ORCID o grupo..."
                style={{
                  width: '100%',
                  padding: '9px 32px 9px 36px',
                  borderRadius: '10px',
                  border: '1px solid var(--gray-300)',
                  fontSize: '13px',
                  outline: 'none',
                }}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-400)' }}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <select
              value={selectedYear}
              onChange={e => setSelectedYear(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: '10px', border: selectedYear !== 'all' ? '1.5px solid #09843B' : '1px solid var(--gray-300)', fontSize: '13px', fontWeight: selectedYear !== 'all' ? 700 : 500, background: selectedYear !== 'all' ? '#ECFDF5' : 'white' }}
            >
              <option value="all">Todos los Años (Histórico)</option>
              {availableYears.map(y => (
                <option key={y} value={y}>Año {y}</option>
              ))}
            </select>

            <select
              value={selectedFaculty}
              onChange={e => setSelectedFaculty(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--gray-300)', fontSize: '13px', background: 'white' }}
            >
              <option value="all">Todas las Facultades / Depto.</option>
              {OFFICIAL_FACULTIES.map(f => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>

            <select
              value={selectedCampus}
              onChange={e => setSelectedCampus(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--gray-300)', fontSize: '13px', background: 'white' }}
            >
              <option value="all">Ambas Sedes</option>
              <option value="Barranquilla">Barranquilla</option>
              <option value="Cúcuta">Cúcuta</option>
            </select>

            <select
              value={selectedService}
              onChange={e => setSelectedService(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--gray-300)', fontSize: '13px', background: 'white' }}
            >
              <option value="con_actividad">
                Con Producción / Servicios{selectedYear !== 'all' ? ` en ${selectedYear}` : ''} ({activeCountInYear})
              </option>
              <option value="all">Directorio Completo ({allDocentes.length})</option>
              <option value="con_inversion">Con Gasto Financiero (&gt; $0 COP)</option>
              <option value="apc">Con Pagos APC</option>
              <option value="traducciones">Con Traducciones ENAGO</option>
              <option value="libros">Con Libros Unisimón</option>
              <option value="mentorias">Con Mentorías</option>
              <option value="certificados">Con Certificados Minciencias</option>
              <option value="jornadas">Con Jornadas Capacitación</option>
              <option value="similitud">Con Revisión Compilatio</option>
              <option value="con_h_index">Con Índice h Scopus (&gt; 0)</option>
            </select>

            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as any)}
              style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--gray-300)', fontSize: '13px', background: 'white' }}
            >
              <option value="inversion">Ordenar: Mayor Inversión COP</option>
              <option value="h_index">Ordenar: Mayor Índice h Scopus</option>
              <option value="apc">Ordenar: Más Artículos APC</option>
              <option value="libros">Ordenar: Más Libros Unisimón</option>
              <option value="traducciones">Ordenar: Más Traducciones</option>
              <option value="citas">Ordenar: Más Citas Scopus</option>
              <option value="nombre">Ordenar: Alfabético (A–Z)</option>
            </select>
          </div>

          {/* Table */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid var(--gray-200)', color: 'var(--gray-600)', fontSize: '11px', textTransform: 'uppercase' }}>
                  <th style={{ padding: '13px 14px', width: '48px' }}>#</th>
                  <th style={{ padding: '13px 14px' }}>Docente / Identificadores</th>
                  <th style={{ padding: '13px 14px' }}>Facultad / Sede</th>
                  <th style={{ padding: '13px 14px', textAlign: 'center' }}>Impacto / Índice h</th>
                  <th style={{ padding: '13px 14px', textAlign: 'center' }}>Artículos APC / Scopus</th>
                  <th style={{ padding: '13px 14px', textAlign: 'center' }}>Traducciones</th>
                  <th style={{ padding: '13px 14px', textAlign: 'center' }}>Libros USB</th>
                  <th style={{ padding: '13px 14px', textAlign: 'center' }}>Servicios Apoyo</th>
                  <th style={{ padding: '13px 14px', textAlign: 'right' }}>Inversión Total COP</th>
                  <th style={{ padding: '13px 14px', textAlign: 'center' }}>Expediente</th>
                </tr>
              </thead>
              <tbody>
                {paginatedDocentes.length === 0 ? (
                  <tr>
                    <td colSpan={10} style={{ padding: '42px', textAlign: 'center', color: 'var(--gray-400)' }}>
                      No se encontraron docentes con los criterios seleccionados.
                    </td>
                  </tr>
                ) : (
                  paginatedDocentes.map((d, idx) => {
                    const rank = (currentPage - 1) * PAGE_SIZE + idx + 1;
                    const acompTotal =
                      (d.mentorias?.count || 0) +
                      (d.certificados?.count || 0) +
                      (d.jornadas?.count || 0) +
                      (d.similitud?.count || 0) +
                      (d.articulos?.count || 0);
                    return (
                      <tr
                        key={d.id}
                        onClick={() => openDocenteModal(d)}
                        style={{ borderBottom: '1px solid var(--gray-100)', cursor: 'pointer', transition: 'background 0.12s' }}
                        onMouseEnter={e => (e.currentTarget.style.background = '#F8FAFC')}
                        onMouseLeave={e => (e.currentTarget.style.background = 'white')}
                      >
                        <td style={{ padding: '13px 14px', fontWeight: 800, color: rank <= 3 ? '#09843B' : 'var(--gray-400)' }}>
                          #{rank}
                        </td>
                        <td style={{ padding: '13px 14px' }}>
                          <div style={{ fontWeight: 700, color: 'var(--gray-900)' }}>{d.name}</div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '3px', fontSize: '11px', color: 'var(--gray-500)' }}>
                            {d.docId && <span>CC {d.docId}</span>}
                            {d.scopusAuthorId && (
                              <span style={{ background: '#FFF7ED', color: '#C2410C', padding: '0 5px', borderRadius: '4px', fontWeight: 700 }}>
                                AU-ID {d.scopusAuthorId}
                              </span>
                            )}
                            {d.orcid && (
                              <span style={{ background: '#ECFDF5', color: '#065F46', padding: '0 5px', borderRadius: '4px', fontWeight: 700 }}>
                                ORCID
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '13px 14px' }}>
                          <div style={{ fontWeight: 600, color: 'var(--gray-800)', fontSize: '12px' }}>
                            {d.faculty}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--gray-500)' }}>
                            {d.campus}{d.groupName ? ` • ${d.groupName.slice(0, 32)}${d.groupName.length > 32 ? '…' : ''}` : ''}
                          </div>
                        </td>
                        <td style={{ padding: '13px 14px', textAlign: 'center' }}>
                          {(d.authorMetrics?.hIndexScopus != null || (d.authorMetrics?.unisimonDocsTotal || 0) > 0) ? (
                            <div>
                              <span
                                style={{
                                  background: '#E0F2FE',
                                  color: '#0369A1',
                                  fontWeight: 800,
                                  padding: '2px 8px',
                                  borderRadius: '10px',
                                  fontSize: '12px',
                                  whiteSpace: 'nowrap',
                                }}
                                title={`Índice h Scopus: ${d.authorMetrics?.hIndexScopus ?? d.authorMetrics?.hIndexUnisimon ?? 0} | Índice h Unisimón: ${d.authorMetrics?.hIndexUnisimon ?? 0} | i10 Unisimón: ${d.authorMetrics?.i10IndexUnisimon ?? 0}`}
                              >
                                h = {d.authorMetrics?.hIndexScopus ?? d.authorMetrics?.hIndexUnisimon ?? 0}
                              </span>
                              <div style={{ fontSize: '10.5px', color: 'var(--gray-500)', marginTop: '2px', whiteSpace: 'nowrap' }}>
                                h USB: {d.authorMetrics?.hIndexUnisimon ?? 0} • {(d.authorMetrics?.scopusCitationsTotal || 0).toLocaleString('es-CO')} citas
                              </div>
                            </div>
                          ) : (
                            <span style={{ color: 'var(--gray-300)' }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: '13px 14px', textAlign: 'center' }}>
                          {d.apc?.count > 0 ? (
                            <div>
                              <span style={{ background: '#ECFDF5', color: '#065F46', fontWeight: 800, padding: '2px 8px', borderRadius: '10px', fontSize: '12px' }}>
                                {d.apc.count} art.
                              </span>
                              <div style={{ fontSize: '10.5px', color: 'var(--gray-500)', marginTop: '2px' }}>
                                {d.apc.scopusCount} Scopus • {d.apc.citations} citas
                              </div>
                            </div>
                          ) : (
                            <span style={{ color: 'var(--gray-300)' }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: '13px 14px', textAlign: 'center' }}>
                          {d.translations?.count > 0 ? (
                            <div>
                              <span style={{ background: '#EEF2FF', color: '#3730A3', fontWeight: 800, padding: '2px 8px', borderRadius: '10px', fontSize: '12px' }}>
                                {d.translations.count} ord.
                              </span>
                              <div style={{ fontSize: '10.5px', color: 'var(--gray-500)', marginTop: '2px' }}>
                                USD {d.translations.totalUSD.toLocaleString('es-CO', { maximumFractionDigits: 0 })}
                              </div>
                            </div>
                          ) : (
                            <span style={{ color: 'var(--gray-300)' }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: '13px 14px', textAlign: 'center' }}>
                          {d.books?.count > 0 ? (
                            <div>
                              <span style={{ background: '#FEF3C7', color: '#92400E', fontWeight: 800, padding: '2px 8px', borderRadius: '10px', fontSize: '12px' }}>
                                {d.books.count} obras
                              </span>
                              {d.totals?.booksProRataCOP > 0 && (
                                <div style={{ fontSize: '10.5px', color: '#B45309', marginTop: '2px' }}>
                                  {fmtMillions(d.totals.booksProRataCOP)}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: 'var(--gray-300)' }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: '13px 14px', textAlign: 'center' }}>
                          {acompTotal > 0 ? (
                            <div style={{ display: 'inline-flex', flexWrap: 'wrap', justifyContent: 'center', gap: '4px', fontSize: '10.5px', fontWeight: 700 }}>
                              {d.mentorias?.count > 0 && <span title="Mentorías" style={{ background: '#F0F9FF', color: '#0369A1', padding: '1px 6px', borderRadius: '6px' }}>Ment: {d.mentorias.count}</span>}
                              {d.certificados?.count > 0 && <span title="Certificados Minciencias" style={{ background: '#FDF2F8', color: '#9D174D', padding: '1px 6px', borderRadius: '6px' }}>Cert: {d.certificados.count}</span>}
                              {d.jornadas?.count > 0 && <span title="Jornadas Capacitación" style={{ background: '#F5F3FF', color: '#5B21B6', padding: '1px 6px', borderRadius: '6px' }}>Jorn: {d.jornadas.count}</span>}
                              {d.similitud?.count > 0 && <span title="Auditorías Compilatio" style={{ background: '#ECFEFF', color: '#0E7490', padding: '1px 6px', borderRadius: '6px' }}>Sim: {d.similitud.count}</span>}
                            </div>
                          ) : (
                            <span style={{ color: 'var(--gray-300)' }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: '13px 14px', textAlign: 'right' }}>
                          <div style={{ fontWeight: 800, color: d.totals?.investmentCOP > 0 ? '#09843B' : 'var(--gray-400)', fontSize: '13.5px' }}>
                            {d.totals?.investmentCOP > 0 ? fmtCOP(d.totals.investmentCOP) : '$0'}
                          </div>
                          {d.totals?.investmentCOP > 0 && (
                            <div style={{ fontSize: '10px', color: 'var(--gray-500)', marginTop: '1px' }}>
                              {d.totals.apcCOP > 0 ? `APC ${fmtMillions(d.totals.apcCOP)} ` : ''}
                              {d.totals.translationsCOP > 0 ? `• Trad ${fmtMillions(d.totals.translationsCOP)} ` : ''}
                              {d.totals.booksProRataCOP > 0 ? `• Lib ${fmtMillions(d.totals.booksProRataCOP)}` : ''}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '13px 14px', textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              openDocenteModal(d);
                            }}
                            style={{
                              padding: '6px 11px',
                              borderRadius: '8px',
                              border: '1px solid #A7F3D0',
                              background: '#F0FDF4',
                              color: '#065F46',
                              fontSize: '11.5px',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            Ver 360°
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div style={{ padding: '14px 22px', borderTop: '1px solid var(--gray-100)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '13px', color: 'var(--gray-600)' }}>
            <div>
              Mostrando {filteredDocentes.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1} – {Math.min(currentPage * PAGE_SIZE, filteredDocentes.length)} de {filteredDocentes.length} docentes
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage(p => p - 1)}
                style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', background: 'white', cursor: currentPage <= 1 ? 'not-allowed' : 'pointer', opacity: currentPage <= 1 ? 0.4 : 1 }}
              >
                <ChevronLeft size={16} />
              </button>
              <span style={{ fontWeight: 700 }}>
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage(p => p + 1)}
                style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--gray-300)', background: 'white', cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer', opacity: currentPage >= totalPages ? 0.4 : 1 }}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 2: FACULTY ANALYTICS & TOP 12 INVESTMENT PODIUM ─── */}
      {activeTab === 'analitica' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
          {/* Barra de Filtros en Analítica por Facultad (Año, Sede y Servicio) */}
          <div
            style={{
              background: 'white',
              borderRadius: '16px',
              border: '1px solid var(--gray-200)',
              padding: '14px 20px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#334155', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Calendar size={16} color="#09843B" />
              <span>
                Analítica consolidada:{' '}
                <strong style={{ color: '#09843B' }}>
                  {selectedYear === 'all' ? 'Histórico Acumulado (Todos los años)' : `Año ${selectedYear}`}
                </strong>
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                style={{ padding: '7px 12px', borderRadius: '10px', border: selectedYear !== 'all' ? '1.5px solid #09843B' : '1px solid var(--gray-300)', fontSize: '12.5px', fontWeight: 700, background: selectedYear !== 'all' ? '#ECFDF5' : 'white' }}
              >
                <option value="all">Año: Todos (Histórico)</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    Año {y}
                  </option>
                ))}
              </select>

              <select
                value={selectedCampus}
                onChange={(e) => setSelectedCampus(e.target.value)}
                style={{ padding: '7px 12px', borderRadius: '10px', border: '1px solid var(--gray-300)', fontSize: '12.5px', background: 'white' }}
              >
                <option value="all">Ambas Sedes</option>
                <option value="Barranquilla">Barranquilla</option>
                <option value="Cúcuta">Cúcuta</option>
              </select>

              <select
                value={selectedFaculty}
                onChange={(e) => setSelectedFaculty(e.target.value)}
                style={{ padding: '7px 12px', borderRadius: '10px', border: '1px solid var(--gray-300)', fontSize: '12.5px', background: 'white' }}
              >
                <option value="all">Todas las Facultades</option>
                {OFFICIAL_FACULTIES.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '20px' }}>
            {/* Stacked Investment by Official Faculty */}
            <div style={{ background: 'white', borderRadius: '18px', border: '1px solid var(--gray-200)', padding: '22px', minWidth: 0 }}>
              <h3 style={{ fontSize: '16px', fontWeight: 800, margin: '0 0 4px 0' }}>
                Inversión Consolidada por Facultad / Depto. ($M COP {selectedYear === 'all' ? '— Histórico' : `— Año ${selectedYear}`})
              </h3>
              <p style={{ fontSize: '12.5px', color: 'var(--gray-500)', margin: '0 0 16px 0' }}>
                Suma de Pagos APC, Traducciones ENAGO y Órdenes de Compra de Libros atribuida a docentes de cada unidad
              </p>
              <div style={{ height: '310px', width: '100%', minWidth: 0 }}>
                <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 520, height: 260 }}>
                  <BarChart data={facultyAnalytics} layout="vertical" margin={{ top: 5, right: 24, left: 20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#F1F5F9" />
                    <XAxis type="number" fontSize={11} unit="M" stroke="#64748B" />
                    <YAxis dataKey="shortName" type="category" width={235} fontSize={11} stroke="#334155" />
                    <Tooltip
                      formatter={(val: any, name: any) => [`$${val}M COP`, name]}
                      contentStyle={{ borderRadius: '10px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="apcM" stackId="a" name="Pagos APC" fill="#09843B" />
                    <Bar dataKey="tradM" stackId="a" name="Traducciones ENAGO" fill="#4F46E5" />
                    <Bar dataKey="librosM" stackId="a" name="Libros DataWave" fill="#D97706" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Faculty Summary Table */}
            <div style={{ background: 'white', borderRadius: '18px', border: '1px solid var(--gray-200)', padding: '22px', overflowX: 'auto' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 800, margin: '0 0 4px 0' }}>
                Matriz Ejecutiva por Unidad Académica Oficial
              </h3>
              <p style={{ fontSize: '12.5px', color: 'var(--gray-500)', margin: '0 0 14px 0' }}>
                Clic en cualquier facultad para filtrar sus docentes en el directorio
              </p>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid var(--gray-200)', fontSize: '11px', textTransform: 'uppercase', color: 'var(--gray-600)' }}>
                    <th style={{ padding: '10px', textAlign: 'left' }}>Facultad / Depto.</th>
                    <th style={{ padding: '10px', textAlign: 'center' }}>Docentes</th>
                    <th style={{ padding: '10px', textAlign: 'center' }}>APC</th>
                    <th style={{ padding: '10px', textAlign: 'center' }}>Libros</th>
                    <th style={{ padding: '10px', textAlign: 'right' }}>Inversión Total</th>
                  </tr>
                </thead>
                <tbody>
                  {facultyAnalytics.map(f => (
                    <tr
                      key={f.facultad}
                      onClick={() => {
                        setSelectedFaculty(f.facultad);
                        setActiveTab('directorio');
                      }}
                      style={{ borderBottom: '1px solid var(--gray-100)', cursor: 'pointer' }}
                    >
                      <td style={{ padding: '11px 10px', fontWeight: 700, color: 'var(--gray-900)' }}>{f.facultad}</td>
                      <td style={{ padding: '11px 10px', textAlign: 'center' }}>{f.docentes}</td>
                      <td style={{ padding: '11px 10px', textAlign: 'center', fontWeight: 700, color: '#0284C7' }}>{f.apcCount}</td>
                      <td style={{ padding: '11px 10px', textAlign: 'center', fontWeight: 700, color: '#D97706' }}>{f.librosCount}</td>
                      <td style={{ padding: '11px 10px', textAlign: 'right', fontWeight: 800, color: '#09843B' }}>${f.totalM.toFixed(1)}M</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Top 12 Consolidated Investment Cards */}
          <div style={{ background: 'white', borderRadius: '18px', border: '1px solid var(--gray-200)', padding: '24px' }}>
            <h3 style={{ fontSize: '17px', fontWeight: 800, margin: '0 0 4px 0' }}>
              Top 12 Docentes por Inversión Institucional {selectedYear === 'all' ? 'Acumulada' : `en ${selectedYear}`} (APC + Traducciones + Libros)
            </h3>
            <p style={{ fontSize: '12.5px', color: 'var(--gray-500)', margin: '0 0 18px 0' }}>
              Haz clic en cualquier tarjeta para abrir el Expediente 360° completo del investigador
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '14px' }}>
              {top12Investment.map((d, idx) => (
                <div
                  key={d.id}
                  onClick={() => openDocenteModal(d)}
                  style={{
                    padding: '16px',
                    borderRadius: '14px',
                    border: idx < 3 ? '1.5px solid #86EFAC' : '1px solid var(--gray-200)',
                    background: idx < 3 ? '#F0FDF4' : '#FAFAFA',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 800, color: '#09843B' }}>#{idx + 1} Institucional</span>
                    <span style={{ fontSize: '15px', fontWeight: 800, color: '#064E24' }}>
                      {fmtMillions(d.totals?.investmentCOP || 0)} COP
                    </span>
                  </div>
                  <div style={{ fontWeight: 800, fontSize: '14px', color: 'var(--gray-900)' }}>{d.name}</div>
                  <div style={{ fontSize: '11.5px', color: 'var(--gray-500)', marginBottom: '10px' }}>{d.faculty}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', fontSize: '11px', fontWeight: 700 }}>
                    {d.apc?.count > 0 && (
                      <span style={{ background: 'white', border: '1px solid #BBF7D0', color: '#166534', padding: '2px 7px', borderRadius: '6px' }}>
                        APC: {d.apc.count} ({d.apc.scopusCount} Scopus)
                      </span>
                    )}
                    {d.translations?.count > 0 && (
                      <span style={{ background: 'white', border: '1px solid #C7D2FE', color: '#3730A3', padding: '2px 7px', borderRadius: '6px' }}>
                        Trad: {d.translations.count}
                      </span>
                    )}
                    {d.books?.count > 0 && (
                      <span style={{ background: 'white', border: '1px solid #FDE68A', color: '#92400E', padding: '2px 7px', borderRadius: '6px' }}>
                        Libros: {d.books.count}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: EXPEDIENTE 360° DEL DOCENTE INVESTIGADOR ─── */}
      {selectedDocente && (
        <div
          onClick={() => setSelectedDocente(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: 'white',
              borderRadius: '22px',
              maxWidth: '940px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '28px',
              position: 'relative',
              boxShadow: '0 25px 60px rgba(0,0,0,0.28)',
            }}
          >
            <button
              type="button"
              onClick={() => setSelectedDocente(null)}
              style={{
                position: 'absolute',
                right: '20px',
                top: '20px',
                width: '34px',
                height: '34px',
                borderRadius: '50%',
                border: 'none',
                background: '#F1F5F9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <X size={17} />
            </button>

            {/* Header */}
            <div style={{ paddingRight: '40px', marginBottom: '18px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginBottom: '6px' }}>
                <span style={{ background: '#ECFDF5', color: '#065F46', fontSize: '11px', fontWeight: 800, padding: '3px 10px', borderRadius: '20px' }}>
                  EXPEDIENTE DOCENTE 360°
                </span>
                <span style={{ background: '#F1F5F9', color: '#334155', fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '20px' }}>
                  {selectedDocente.faculty} • {selectedDocente.campus}
                </span>
                {selectedDocente.categoryMinciencias && (
                  <span style={{ background: '#EFF6FF', color: '#1D4ED8', fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '20px' }}>
                    {selectedDocente.categoryMinciencias}
                  </span>
                )}
              </div>

              <h2 style={{ fontSize: '23px', fontWeight: 800, margin: '0 0 6px 0', color: 'var(--gray-900)' }}>
                {selectedDocente.name}
              </h2>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', fontSize: '12.5px', color: 'var(--gray-600)' }}>
                {selectedDocente.docId && <span><strong>Cédula / ID:</strong> {selectedDocente.docId}</span>}
                {selectedDocente.email && <span><strong>Correo:</strong> {selectedDocente.email}</span>}
                {selectedDocente.groupName && <span><strong>Grupo:</strong> {selectedDocente.groupName}</span>}
                {selectedDocente.scopusAuthorId && (
                  <a
                    href={`https://www.scopus.com/authid/detail.uri?authorId=${selectedDocente.scopusAuthorId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ background: '#FFF7ED', color: '#C2410C', border: '1px solid #FED7AA', padding: '2px 8px', borderRadius: '6px', fontWeight: 700, fontSize: '11.5px', textDecoration: 'none' }}
                  >
                    Perfil Scopus ({selectedDocente.scopusAuthorId}) ↗
                  </a>
                )}
                {selectedDocente.orcid && (
                  <a
                    href={selectedDocente.orcid}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ background: '#ECFDF5', color: '#065F46', border: '1px solid #A7F3D0', padding: '2px 8px', borderRadius: '6px', fontWeight: 700, fontSize: '11.5px', textDecoration: 'none' }}
                  >
                    ORCID ↗
                  </a>
                )}
              </div>
            </div>

            {/* Author Bibliometric Impact Banner inside Modal */}
            {(selectedDocente.authorMetrics && (selectedDocente.authorMetrics.hIndexScopus != null || selectedDocente.authorMetrics.unisimonDocsTotal > 0)) && (
              <div
                style={{
                  background: 'linear-gradient(135deg, #F0F9FF 0%, #FFFFFF 60%, #ECFDF5 100%)',
                  border: '1px solid #BAE6FD',
                  borderRadius: '14px',
                  padding: '12px 16px',
                  marginBottom: '14px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                  gap: '10px',
                }}
              >
                <div>
                  <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#0369A1', textTransform: 'uppercase' }}>Índice h Oficial Scopus</div>
                  <div style={{ fontSize: '20px', fontWeight: 900, color: '#0F172A' }}>
                    {selectedDocente.authorMetrics.hIndexScopus ?? selectedDocente.authorMetrics.hIndexUnisimon}
                    <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#09843B', marginLeft: '6px' }}>
                      (h USB: {selectedDocente.authorMetrics.hIndexUnisimon})
                    </span>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#065F46', textTransform: 'uppercase' }}>Índice i10 Unisimón</div>
                  <div style={{ fontSize: '20px', fontWeight: 900, color: '#065F46' }}>
                    {selectedDocente.authorMetrics.i10IndexUnisimon}
                    <span style={{ fontSize: '11.5px', fontWeight: 600, color: '#64748B', marginLeft: '5px' }}>
                      obras ≥10 citas
                    </span>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#4338CA', textTransform: 'uppercase' }}>Citas Scopus & Media</div>
                  <div style={{ fontSize: '18px', fontWeight: 900, color: '#3730A3' }}>
                    {(selectedDocente.authorMetrics.scopusCitationsTotal || 0).toLocaleString('es-CO')} citas
                    <span style={{ fontSize: '11px', fontWeight: 600, color: '#64748B', marginLeft: '6px' }}>
                      ({selectedDocente.authorMetrics.citesPerDocUnisimon} c/art.)
                    </span>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#92400E', textTransform: 'uppercase' }}>Red & Trayectoria</div>
                  <div style={{ fontSize: '15px', fontWeight: 800, color: '#B45309', marginTop: '2px' }}>
                    {selectedDocente.authorMetrics.coauthorsCount ? `${selectedDocente.authorMetrics.coauthorsCount} coautores` : `${selectedDocente.authorMetrics.unisimonDocsTotal} art. USB`}
                    {selectedDocente.authorMetrics.pubRange ? ` · ${selectedDocente.authorMetrics.pubRange}` : ''}
                  </div>
                </div>
              </div>
            )}

            {/* Financial & Scientific Summary Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px', marginBottom: '18px' }}>
              <div style={{ background: '#064E24', color: 'white', padding: '14px 16px', borderRadius: '14px' }}>
                <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#A7F3D0', textTransform: 'uppercase' }}>Inversión Total en el Autor</div>
                <div style={{ fontSize: '20px', fontWeight: 800, marginTop: '3px' }}>
                  {fmtCOP(selectedDocente.totals?.investmentCOP || 0)}
                </div>
                <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.8)', marginTop: '2px' }}>
                  {selectedDocente.totals?.activeModulesCount || 0} de 8 servicios utilizados
                </div>
              </div>

              <div style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', padding: '14px 16px', borderRadius: '14px' }}>
                <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#166534', textTransform: 'uppercase' }}>Pagos APC ({selectedDocente.apc?.count || 0} papers)</div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#09843B', marginTop: '3px' }}>
                  {fmtCOP(selectedDocente.totals?.apcCOP || 0)}
                </div>
                <div style={{ fontSize: '11px', color: '#166534', marginTop: '2px' }}>
                  {selectedDocente.apc?.scopusCount || 0} en Scopus • {selectedDocente.apc?.citations || 0} citas
                </div>
              </div>

              <div style={{ background: '#EEF2FF', border: '1px solid #C7D2FE', padding: '14px 16px', borderRadius: '14px' }}>
                <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase' }}>Traducciones ({selectedDocente.translations?.count || 0} ord.)</div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#4338CA', marginTop: '3px' }}>
                  {fmtCOP(selectedDocente.totals?.translationsCOP || 0)}
                </div>
                <div style={{ fontSize: '11px', color: '#3730A3', marginTop: '2px' }}>
                  USD {(selectedDocente.totals?.translationsUSD || 0).toLocaleString('es-CO')} • {(selectedDocente.translations?.words || 0).toLocaleString('es-CO')} pal.
                </div>
              </div>

              <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', padding: '14px 16px', borderRadius: '14px' }}>
                <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#92400E', textTransform: 'uppercase' }}>Libros Unisimón ({selectedDocente.books?.count || 0})</div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#B45309', marginTop: '3px' }}>
                  {fmtCOP(selectedDocente.totals?.booksProRataCOP || 0)}
                </div>
                <div style={{ fontSize: '11px', color: '#92400E', marginTop: '2px' }}>
                  {selectedDocente.books?.asAuthor || 0} autor • {selectedDocente.books?.asEditorCompiler || 0} comp./ed.
                </div>
              </div>
            </div>

            {/* Sub-tabs inside Modal */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', borderBottom: '1px solid var(--gray-200)', paddingBottom: '10px', marginBottom: '16px' }}>
              {[
                { key: 'resumen', label: 'Vista Consolidada' },
                { key: 'apc', label: `Pagos APC (${selectedDocente.apc?.count || 0})` },
                { key: 'traducciones', label: `Traducciones (${selectedDocente.translations?.count || 0})` },
                { key: 'libros', label: `Libros Unisimón (${selectedDocente.books?.count || 0})` },
                {
                  key: 'acompanamiento',
                  label: `Formación, Similitud y Certificados (${
                    (selectedDocente.mentorias?.count || 0) +
                    (selectedDocente.certificados?.count || 0) +
                    (selectedDocente.jornadas?.count || 0) +
                    (selectedDocente.similitud?.count || 0) +
                    (selectedDocente.articulos?.count || 0)
                  })`,
                },
              ].map(t => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setModalSection(t.key as any)}
                  style={{
                    padding: '7px 13px',
                    borderRadius: '8px',
                    border: 'none',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: modalSection === t.key ? '#09843B' : '#F1F5F9',
                    color: modalSection === t.key ? 'white' : 'var(--gray-700)',
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Modal Content */}
            {modalSection === 'resumen' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px', fontSize: '12.5px' }}>
                {[
                  { icon: <Receipt size={16} color="#09843B" />, title: 'Pagos APC', val: `${selectedDocente.apc?.count || 0} artículos (${selectedDocente.apc?.q1 || 0} Q1 / ${selectedDocente.apc?.q2 || 0} Q2)` },
                  { icon: <Languages size={16} color="#4F46E5" />, title: 'Traducciones ENAGO', val: `${selectedDocente.translations?.count || 0} encargos (${(selectedDocente.translations?.words || 0).toLocaleString('es-CO')} palabras)` },
                  { icon: <Library size={16} color="#D97706" />, title: 'Libros y Capítulos USB', val: `${selectedDocente.books?.count || 0} obras en catálogo interno` },
                  { icon: <GitBranch size={16} color="#0284C7" />, title: 'Trazabilidad Artículos', val: `${selectedDocente.articulos?.count || 0} expedientes registrados` },
                  { icon: <FileSearch size={16} color="#0E7490" />, title: 'Similitud Compilatio', val: `${selectedDocente.similitud?.count || 0} auditorías${selectedDocente.similitud?.avgSimilarityPct != null ? ` (media ${selectedDocente.similitud.avgSimilarityPct}%)` : ''}` },
                  { icon: <Handshake size={16} color="#059669" />, title: 'Mentorías Científicas', val: `${selectedDocente.mentorias?.count || 0} sesiones de acompañamiento` },
                  { icon: <Award size={16} color="#AD1457" />, title: 'Certificados Minciencias', val: `${selectedDocente.certificados?.count || 0} avales / certificados expedidos` },
                  { icon: <Presentation size={16} color="#7C3AED" />, title: 'Jornadas Capacitación', val: `${selectedDocente.jornadas?.count || 0} participaciones (${selectedDocente.jornadas?.certifiedCount || 0} certificadas)` },
                ].map((card, i) => (
                  <div key={i} style={{ padding: '12px 14px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontWeight: 700, color: 'var(--gray-800)', marginBottom: '4px' }}>
                      {card.icon} {card.title}
                    </div>
                    <div style={{ color: 'var(--gray-600)' }}>{card.val}</div>
                  </div>
                ))}
              </div>
            )}

            {modalSection === 'apc' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {(selectedDocente.apc?.items || []).length === 0 ? (
                  <p style={{ color: 'var(--gray-400)', fontSize: '13px' }}>Sin solicitudes APC registradas.</p>
                ) : (
                  selectedDocente.apc.items.map((it: any) => (
                    <div key={it.id} style={{ padding: '11px 14px', borderRadius: '10px', border: '1px solid var(--gray-200)', display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--gray-900)' }}>{it.title}</div>
                        <div style={{ fontSize: '11.5px', color: 'var(--gray-600)', marginTop: '2px' }}>
                          {it.year} • <strong>{it.journal}</strong> ({it.quartile}) • {it.inScopus ? `🟢 En Scopus (${it.citations} citas)` : '⏳ En tránsito / prensa'}
                        </div>
                      </div>
                      <div style={{ fontWeight: 800, color: '#09843B', whiteSpace: 'nowrap', fontSize: '13px' }}>
                        {fmtCOP(it.cop)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {modalSection === 'traducciones' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {(selectedDocente.translations?.items || []).length === 0 ? (
                  <p style={{ color: 'var(--gray-400)', fontSize: '13px' }}>Sin encargos nominales ENAGO registrados.</p>
                ) : (
                  selectedDocente.translations.items.map((it: any) => (
                    <div key={it.id} style={{ padding: '11px 14px', borderRadius: '10px', border: '1px solid var(--gray-200)', display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--gray-900)' }}>
                          [{it.code}] {it.title}
                        </div>
                        <div style={{ fontSize: '11.5px', color: 'var(--gray-600)', marginTop: '2px' }}>
                          {it.year} • {it.service} • {(it.words || 0).toLocaleString('es-CO')} palabras {it.journal ? `• ${it.journal}` : ''}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ fontWeight: 800, color: '#4338CA', fontSize: '13px' }}>{fmtCOP(it.cop)}</div>
                        <div style={{ fontSize: '11px', color: 'var(--gray-500)' }}>USD {it.usd}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {modalSection === 'libros' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {(selectedDocente.books?.items || []).length === 0 ? (
                  <p style={{ color: 'var(--gray-400)', fontSize: '13px' }}>Sin libros registrados como autor/compilador Unisimón.</p>
                ) : (
                  selectedDocente.books.items.map((b: any) => (
                    <div key={b.bookId} style={{ padding: '11px 14px', borderRadius: '10px', border: '1px solid var(--gray-200)', display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--gray-900)' }}>{b.title}</div>
                        <div style={{ fontSize: '11.5px', color: 'var(--gray-600)', marginTop: '2px', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                          <span>Año: {b.year || 'S/F'}</span>
                          <span>Rol: <strong>{b.roles.join(', ')}</strong></span>
                          {b.isbn && <span>ISBN: {b.isbn}</span>}
                          {b.bongaUrl && (
                            <a href={b.bongaUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#09843B', fontWeight: 700 }}>
                              Repositorio Bonga ↗
                            </a>
                          )}
                        </div>
                      </div>
                      {b.proRataCostCOP > 0 && (
                        <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 800, color: '#B45309', fontSize: '12.5px' }}>{fmtCOP(b.proRataCostCOP)}</div>
                          <div style={{ fontSize: '10.5px', color: 'var(--gray-500)' }}>Obra: {fmtCOP(b.totalBookCostCOP)}</div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {modalSection === 'acompanamiento' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12.5px' }}>
                {(selectedDocente.mentorias?.items || []).map((m: any) => (
                  <div key={m.id} style={{ padding: '10px 14px', borderRadius: '10px', background: '#F0F9FF', border: '1px solid #BAE6FD' }}>
                    <strong>Mentoría ({m.date}):</strong> {m.action} • Mentor(a): {m.mentor}
                  </div>
                ))}
                {(selectedDocente.certificados?.items || []).map((c: any) => (
                  <div key={c.id} style={{ padding: '10px 14px', borderRadius: '10px', background: '#FDF2F8', border: '1px solid #FBCFE8' }}>
                    <strong>Certificado #{c.consecutive} ({c.issueDate || 'S/F'}):</strong> {c.title} ({c.status})
                  </div>
                ))}
                {(selectedDocente.jornadas?.items || []).map((j: any, i: number) => (
                  <div key={i} style={{ padding: '10px 14px', borderRadius: '10px', background: '#F5F3FF', border: '1px solid #DDD6FE' }}>
                    <strong>Jornada ({j.year}):</strong> {j.editionTitle} • {j.certified ? '✅ Certificado obtenido' : 'Participante'}
                  </div>
                ))}
                {(selectedDocente.similitud?.items || []).map((s: any) => (
                  <div key={s.id} style={{ padding: '10px 14px', borderRadius: '10px', background: '#ECFEFF', border: '1px solid #A5F3FC' }}>
                    <strong>Compilatio ({s.year}):</strong> {s.fileName} • Similitud: <strong>{s.similarityPct}%</strong>
                  </div>
                ))}
                {(selectedDocente.articulos?.items || []).map((a: any) => (
                  <div key={a.code} style={{ padding: '10px 14px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                    <strong>Trazabilidad [{a.code}]:</strong> {a.title} ({a.stage})
                  </div>
                ))}
                {(selectedDocente.mentorias?.count || 0) +
                  (selectedDocente.certificados?.count || 0) +
                  (selectedDocente.jornadas?.count || 0) +
                  (selectedDocente.similitud?.count || 0) +
                  (selectedDocente.articulos?.count || 0) ===
                  0 && <p style={{ color: 'var(--gray-400)' }}>Sin registros adicionales en estos módulos.</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
