'use client';

import { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Link from 'next/link';
import { readInstantClientCache, writeInstantClientCache, invalidateInstantClientCache } from '@/lib/clientFastCache';
import KpiHelpTooltip from '@/components/KpiHelpTooltip';
import DocenteFirstLoginWizard from '@/components/DocenteFirstLoginWizard';
import {
  UserCheck,
  GraduationCap,
  Users,
  Building2,
  Receipt,
  Languages,
  BookOpen,
  Award,
  Handshake,
  FileSearch,
  ExternalLink,
  RefreshCw,
  Mail,
  CheckCircle2,
  Eye,
  Calendar,
  Globe,
  Megaphone,
  ShieldCheck,
  ClipboardList,
  Clock,
  Target,
  Download,
  Camera,
  Plus,
  TrendingUp,
  XCircle,
  Sparkles,
} from 'lucide-react';

type PanelMode = 'docente' | 'team' | 'faculty';

const fmtCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0);

const fmtUSD = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n || 0);

function MiPanelInner() {
  const { profile, refreshProfile } = useAuth();
  const searchParams = useSearchParams();
  const isAdmin = profile?.role === 'admin';
  const isSupervisor = profile?.role === 'admin';
  const isEditorJefe = profile?.role === 'editor_jefe';

  const qpViewType = searchParams.get('viewType') as PanelMode | null;
  const qpId = searchParams.get('id');

  const [mode, setMode] = useState<PanelMode>(() =>
    profile?.role === 'investigador' || profile?.role === 'director'
      ? 'docente'
      : profile?.role === 'decano_facultad'
        ? 'faculty'
        : 'team'
  );
  const [selectedTargetId, setSelectedTargetId] = useState<string>(() =>
    profile?.role === 'investigador' || profile?.role === 'director'
      ? profile.doc_id || profile.email || ''
      : profile?.canonical_faculty || profile?.email || ''
  );
  const [docenteSearch, setDocenteSearch] = useState('');
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const baseTeamCacheKey = `team-360:main:${profile?.id || 'anon'}`;
  const [data, setData] = useState<any>(() => readInstantClientCache(baseTeamCacheKey));
  const [loading, setLoading] = useState<boolean>(() => !readInstantClientCache(baseTeamCacheKey));

  // Scopus + Preprints + Non-Scopus Unisimón publications state for Docente
  const [scopusData, setScopusData] = useState<{
    totalResults: number;
    totalCitations: number;
    publications: any[];
    preprints?: any[];
    nonScopusWorks?: any[];
    pendingConfirmationWorks?: any[];
    excludedItems?: Array<{ itemKind: string; itemKey: string; title: string }>;
    curationMap?: Record<string, 'CONFIRMED' | 'EXCLUDED'>;
    scopusIds: string[];
    openalexIds?: string[];
    googleScholarUrl?: string | null;
    orcid?: string | null;
    syncedAt?: string;
    authorMetrics?: {
      hIndexScopus: number | null;
      hIndexUnisimon: number;
      i10IndexUnisimon: number;
      scopusDocsTotal: number | null;
      scopusCitationsTotal: number | null;
      unisimonDocsTotal: number;
      unisimonCitationsTotal: number;
      citesPerPaperUnisimon: number;
      openAccessPctUnisimon: number;
      scopusCoauthorsCount: number | null;
      scopusPubRange: string | null;
      hIndexOpenAlex: number | null;
      i10IndexOpenAlex: number | null;
      citedness2yr: number | null;
    };
  } | null>(null);
  const [loadingScopus, setLoadingScopus] = useState(false);
  const [wizardModal, setWizardModal] = useState<{
    open: boolean;
    step: 'password' | 'validate' | 'include';
  }>({ open: false, step: 'include' });
  const [onboardingDismissedSession, setOnboardingDismissedSession] = useState(false);

  // Determine default mode from logged-in user or URL params
  useEffect(() => {
    if (isSupervisor && qpViewType && ['docente', 'team', 'faculty'].includes(qpViewType)) {
      if (qpViewType === 'team' && !isAdmin) {
        setMode('faculty');
      } else {
        setMode(qpViewType);
      }
      if (qpId) setSelectedTargetId(qpId);
      return;
    }
    if (!profile) return;
    if (profile.role === 'investigador' || profile.role === 'director') {
      setMode('docente');
      setSelectedTargetId(profile.doc_id || profile.email);
    } else if (profile.role === 'decano_facultad') {
      setMode('faculty');
      setSelectedTargetId(profile.canonical_faculty || '');
    } else {
      setMode('team');
      setSelectedTargetId(profile.email);
    }
  }, [profile, isSupervisor, isAdmin, qpViewType, qpId]);

  const fetchPanelData = useCallback(async () => {
    if (!profile) return;
    const qs = new URLSearchParams();
    const isDocenteQuery = Boolean(mode === 'docente' && selectedTargetId);
    if (isDocenteQuery) {
      qs.set('targetType', 'docente');
      qs.set('targetId', selectedTargetId);
    }
    const cacheKey = isDocenteQuery
      ? `team-360:docente:${selectedTargetId}`
      : `team-360:main:${profile?.id || 'anon'}`;

    const cached = readInstantClientCache(cacheKey);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }

    try {
      const qStr = qs.toString();
      const res = await fetch(`/api/team-360${qStr ? `?${qStr}` : ''}`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        writeInstantClientCache(cacheKey, json);
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [mode, selectedTargetId, profile?.id]);

  const fetchScopusPublications = useCallback(
    async (docTarget?: string, forceRefresh = false) => {
      const target = docTarget || selectedTargetId || profile?.doc_id || '';
      if (mode !== 'docente') return;
      setLoadingScopus(true);
      try {
        const res = await fetch(
          `/api/scopus-author?docId=${encodeURIComponent(target)}${forceRefresh ? '&refresh=1' : ''}`,
          { cache: 'no-store' }
        );
        if (res.ok) {
          const json = await res.json();
          setScopusData(json);
        }
      } finally {
        setLoadingScopus(false);
      }
    },
    [mode, selectedTargetId, profile?.doc_id]
  );

  useEffect(() => {
    setSelectedYear('all');
    fetchPanelData();
  }, [fetchPanelData]);

  useEffect(() => {
    if (mode === 'docente') {
      fetchScopusPublications(selectedTargetId, false);
    }
  }, [mode, selectedTargetId, fetchScopusPublications]);

  const activeTeamMember = useMemo(() => {
    if (!data?.teamMembers) return null;
    const list = (data.teamMembers as any[]).filter(m => m.active);
    if (selectedTargetId) {
      const found = list.find(
        m =>
          m.id === selectedTargetId ||
          m.email.toLowerCase() === selectedTargetId.toLowerCase() ||
          m.cedula === selectedTargetId
      );
      if (found) return found;
    }
    return list.find(m => m.email.toLowerCase() === (profile?.email || '').toLowerCase()) || list[0] || null;
  }, [data, selectedTargetId, profile]);

  const activeFaculty = useMemo(() => {
    if (!data?.faculties360) return null;
    const list = data.faculties360 as any[];
    if (selectedTargetId) {
      const found = list.find(
        f =>
          f.id === selectedTargetId ||
          f.facultyName.toLowerCase() === selectedTargetId.toLowerCase() ||
          f.username === selectedTargetId.toLowerCase()
      );
      if (found) return found;
    }
    return list[0] || null;
  }, [data, selectedTargetId]);

  const filteredDocenteOptions = useMemo(() => {
    const list = (data?.docentesDirectoryCompact || []) as any[];
    const q = docenteSearch.toLowerCase().trim();
    if (!q) return list.slice(0, 60);
    return list
      .filter(
        d =>
          d.name.toLowerCase().includes(q) ||
          String(d.docId || '').includes(q) ||
          String(d.faculty || '').toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [data, docenteSearch]);

  const docDetail = data?.resolvedDocenteDetail;

  // Dynamic available years across Scopus publications, Preprints, Non-Scopus, APC, Translations, Books, Mentoring & Certificates
  const docenteAvailableYears = useMemo(() => {
    const yrs = new Set<number>();
    (scopusData?.publications || []).forEach((p: any) => { if (p.year) yrs.add(Number(p.year)); });
    (scopusData?.preprints || []).forEach((p: any) => { if (p.year) yrs.add(Number(p.year)); });
    (scopusData?.nonScopusWorks || []).forEach((p: any) => { if (p.year) yrs.add(Number(p.year)); });
    (docDetail?.apcItems || []).forEach((a: any) => { if (a.year) yrs.add(Number(a.year)); });
    (docDetail?.translationItems || []).forEach((t: any) => { if (t.year) yrs.add(Number(t.year)); });
    (docDetail?.bookItems || []).forEach((b: any) => { if (b.year) yrs.add(Number(b.year)); });
    (docDetail?.mentoringList || []).forEach((m: any) => {
      const y = parseInt(String(m.session_date || '').slice(0, 4), 10);
      if (y) yrs.add(y);
    });
    (docDetail?.certificatesList || []).forEach((c: any) => {
      const y = parseInt(String(c.issue_date || c.created_at || '').slice(0, 4), 10);
      if (y) yrs.add(y);
    });
    return Array.from(yrs).filter(y => y >= 1990).sort((a, b) => b - a);
  }, [scopusData, docDetail]);

  // Filtered lists by selectedYear for Docente (applying instant curation exclusions too)
  const filteredDocenteView = useMemo(() => {
    if (!docDetail) return null;
    const matchYr = (y?: number | string | null) =>
      selectedYear === 'all' || String(y || '') === selectedYear;

    const curMap = scopusData?.curationMap || {};
    const scopusPubs = (scopusData?.publications || []).filter((p: any) => matchYr(p.year));
    const preprints = (scopusData?.preprints || []).filter((p: any) => matchYr(p.year));
    const nonScopusWorks = (scopusData?.nonScopusWorks || []).filter((p: any) => matchYr(p.year));
    const apcItems = (docDetail.apcItems || []).filter((a: any) => matchYr(a.year));
    const translationItems = (docDetail.translationItems || []).filter((t: any) => matchYr(t.year));
    const bookItems = (docDetail.bookItems || []).filter((b: any) => {
      const bKey = String(b.bookId || b.isbn || b.title);
      if (curMap[`book:${bKey}`] === 'EXCLUDED') return false;
      return matchYr(b.year);
    });
    const mentoringList = (docDetail.mentoringList || []).filter((m: any) =>
      matchYr(String(m.session_date || '').slice(0, 4))
    );
    const certificatesList = (docDetail.certificatesList || []).filter((c: any) =>
      matchYr(String(c.issue_date || c.created_at || '').slice(0, 4))
    );

    const apcCOP = apcItems.reduce((s: number, a: any) => s + (Number(a.cop) || 0), 0);
    const transCOP = translationItems.reduce((s: number, t: any) => s + (Number(t.cop) || 0), 0);
    const transUSD = translationItems.reduce((s: number, t: any) => s + (Number(t.usd) || 0), 0);
    const booksCOP = bookItems.reduce((s: number, b: any) => s + (Number(b.proRataCostCOP) || 0), 0);
    const scopusCites = scopusPubs.reduce((s: number, p: any) => s + (Number(p.citedByCount) || 0), 0);

    // Build set of APC EIDs / titles to badge Scopus papers funded by Unisimón
    const apcEids = new Set(
      (docDetail.apcItems || []).map((a: any) => String(a.scopusEid || '').trim()).filter(Boolean)
    );

    return {
      scopusPubs,
      preprints,
      nonScopusWorks,
      scopusCites,
      apcEids,
      apcItems,
      apcCOP,
      translationItems,
      transCOP,
      transUSD,
      bookItems,
      booksCOP,
      mentoringList,
      certificatesList,
      totalCOP: selectedYear === 'all'
        ? (docDetail.metrics?.totalInvestmentCOP || 0)
        : apcCOP + transCOP + booksCOP,
    };
  }, [docDetail, scopusData, selectedYear]);

  const isMandatoryFirstLogin = Boolean(
    profile?.role === 'investigador' &&
      !profile.custom_password_changed &&
      !profile.onboarding_completed_at &&
      !onboardingDismissedSession
  );

  const canCurateThisDocente = Boolean(
    docDetail &&
      (isAdmin ||
        (profile?.doc_id && String(profile.doc_id) === String(docDetail.docId)) ||
        (profile?.email && docDetail.email && profile.email.toLowerCase() === docDetail.email.toLowerCase()))
  );

  const quickConfirmItem = async (
    itemKind: 'scopus' | 'preprint' | 'non_scopus' | 'book',
    itemKey: string,
    itemTitle: string
  ) => {
    if (!docDetail?.docId) return;
    await fetch('/api/scopus-author', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'curate_item',
        docId: docDetail.docId,
        itemKind,
        itemKey,
        itemTitle,
        decision: 'CONFIRMED',
        reason: 'Confirmada directamente por el docente en Mi Panel 360° (verificación de autoría OJS/DOI)',
      }),
    });
    invalidateInstantClientCache();
    await Promise.all([
      fetchScopusPublications(docDetail.docId, false),
      fetchPanelData(),
    ]);
  };

  const quickExcludeItem = async (
    itemKind: 'scopus' | 'preprint' | 'non_scopus' | 'book',
    itemKey: string,
    itemTitle: string
  ) => {
    if (!docDetail?.docId) return;
    await fetch('/api/scopus-author', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'curate_item',
        docId: docDetail.docId,
        itemKind,
        itemKey,
        itemTitle,
        decision: 'EXCLUDED',
        reason: 'Excluida directamente por el docente desde Mi Panel 360°',
      }),
    });
    invalidateInstantClientCache();
    await Promise.all([
      fetchScopusPublications(docDetail.docId, false),
      fetchPanelData(),
    ]);
  };

  if (loading && !data) {
    return (
      <div className="page-content" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div style={{ textAlign: 'center', color: 'var(--gray-500)' }}>
          <RefreshCw size={30} color="var(--primary)" style={{ margin: '0 auto 10px' }} />
          <div style={{ fontWeight: 700, color: 'var(--gray-800)' }}>Cargando tu Panel Personalizado 360°...</div>
        </div>
      </div>
    );
  }

  const gm = data?.groupMeans;

  return (
    <div className="page-container">
      {/* ─── BANNER HERO INSTITUCIONAL ESMERALDA UNISIMÓN ─── */}
      <div
        style={{
          background: 'linear-gradient(135deg, #04391B 0%, #09843B 48%, #0E7490 100%)',
          borderRadius: '20px',
          padding: '28px 32px',
          color: 'white',
          marginBottom: '20px',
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
          <UserCheck size={265} />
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
            <UserCheck size={14} /> ESPACIO PERSONALIZADO 360° · UNIVERSIDAD SIMÓN BOLÍVAR
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            Mi Panel 360° — Producción, Servicios y Rendimiento
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            {mode === 'docente'
              ? 'Historial científico oficial en Scopus, apoyos financieros recibidos en la Universidad Simón Bolívar y acceso directo a solicitudes.'
              : mode === 'faculty'
                ? 'Consolidado ejecutivo exclusivo de tu Facultad o Departamento académico.'
                : 'Panel operativo personal de gestión editorial, revistas OJS y comparación frente a la media del equipo.'}
          </p>
        </div>

        {mode === 'docente' ? (
          <div style={{ zIndex: 1, display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Link
              href="/solicitar?servicio=similitud"
              style={{
                padding: '10px 16px',
                borderRadius: '11px',
                background: 'white',
                color: '#065F46',
                fontWeight: 800,
                fontSize: '13px',
                textDecoration: 'none',
                boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
              }}
            >
              ⚡ Ventanilla de 7 Servicios
            </Link>
            <Link
              href="/solicitar?servicio=mis-tramites"
              style={{
                padding: '10px 15px',
                borderRadius: '11px',
                background: 'rgba(255,255,255,0.16)',
                border: '1px solid rgba(255,255,255,0.32)',
                color: 'white',
                fontWeight: 700,
                fontSize: '13px',
                textDecoration: 'none',
              }}
            >
              📋 Mis Solicitudes en Curso
            </Link>
            <Link
              href="/perfil"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 15px',
                borderRadius: '11px',
                background: 'rgba(255,255,255,0.2)',
                border: '1px solid rgba(255,255,255,0.38)',
                color: 'white',
                fontWeight: 800,
                fontSize: '13px',
                textDecoration: 'none',
              }}
            >
              <Camera size={15} /> Mi Perfil y Foto
            </Link>
          </div>
        ) : (
          <div style={{ zIndex: 1, display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-end' }}>
            <div
              style={{
                background: 'rgba(255, 255, 255, 0.14)',
                backdropFilter: 'blur(12px)',
                border: '1px solid rgba(255, 255, 255, 0.28)',
                borderRadius: '16px',
                padding: '15px 20px',
                minWidth: '295px',
              }}
            >
              <div style={{ fontSize: '10.5px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.8px', color: '#A7F3D0', marginBottom: '5px' }}>
                VISTA ACTIVA
              </div>
              <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#FFFFFF' }}>
                {mode === 'faculty' ? activeFaculty?.facultyName || 'Facultad Oficial' : activeTeamMember?.canonicalName || 'Equipo Editorial'}
              </div>
              <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.85)', marginTop: '3px' }}>
                {mode === 'faculty' ? `Gestor(a): ${activeFaculty?.assignedProfessionalName || '—'}` : activeTeamMember?.positionTitle || 'Departamento de Publicaciones'}
              </div>
            </div>
            <Link
              href="/perfil"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 14px',
                borderRadius: '999px',
                background: 'rgba(255,255,255,0.95)',
                color: '#065F46',
                fontWeight: 800,
                fontSize: '12px',
                textDecoration: 'none',
                boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
              }}
            >
              <Camera size={14} /> Editar Mi Perfil y Subir Foto
            </Link>
          </div>
        )}
      </div>

      <div>
        {/* Selector Dual para Editores en Jefe: Mi Revista Científica ↔ Mi Producción como Docente Investigador */}
        {isEditorJefe && (
          <div
            style={{
              padding: '14px 18px',
              marginBottom: '20px',
              borderRadius: '16px',
              background: 'white',
              border: '1px solid #BBF7D0',
              boxShadow: '0 4px 18px rgba(0,0,0,0.03)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '14px',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#065F46', textTransform: 'uppercase' }}>
                Vista Dual · Editor(a) en Jefe & Docente Investigador
              </div>
              <div style={{ fontSize: '12px', color: '#64748B' }}>
                Alterna entre los indicadores de tu revista científica y tu historial personal como investigador Unisimón.
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ display: 'flex', background: 'var(--gray-100)', padding: '4px', borderRadius: '11px', gap: '4px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setMode('team');
                    setSelectedTargetId(profile?.email || '');
                  }}
                  style={{
                    padding: '7px 14px',
                    borderRadius: '8px',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '12.5px',
                    fontWeight: mode === 'team' ? 800 : 600,
                    background: mode === 'team' ? 'white' : 'transparent',
                    color: mode === 'team' ? '#09843B' : 'var(--gray-600)',
                    boxShadow: mode === 'team' ? '0 2px 6px rgba(0,0,0,0.07)' : 'none',
                  }}
                >
                  📰 Gestión de Mi Revista
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('docente');
                    setSelectedTargetId(profile?.doc_id || profile?.email || '');
                  }}
                  style={{
                    padding: '7px 14px',
                    borderRadius: '8px',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '12.5px',
                    fontWeight: mode === 'docente' ? 800 : 600,
                    background: mode === 'docente' ? 'white' : 'transparent',
                    color: mode === 'docente' ? '#09843B' : 'var(--gray-600)',
                    boxShadow: mode === 'docente' ? '0 2px 6px rgba(0,0,0,0.07)' : 'none',
                  }}
                >
                  🎓 Mi Producción como Docente
                </button>
              </div>
              <Link
                href="/solicitar"
                style={{
                  padding: '8px 14px',
                  borderRadius: '9px',
                  background: '#09843B',
                  color: 'white',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  textDecoration: 'none',
                }}
              >
                ⚡ Solicitar Apoyo Docente
              </Link>
            </div>
          </div>
        )}

        {/* Selector de Simulación Ejecutiva Homologado (Equipo Pub. exclusivo de Jefatura; Facultades y Docentes para Jefatura y Dirección) */}
        {isSupervisor && (
          <div
            style={{
              padding: '14px 18px',
              marginBottom: '20px',
              borderRadius: '16px',
              background: 'white',
              border: '1px solid var(--gray-200)',
              boxShadow: '0 4px 18px rgba(0,0,0,0.03)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '14px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: '#ECFDF5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Eye size={18} color="#09843B" />
              </div>
              <div>
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#065F46', textTransform: 'uppercase' }}>
                  {isAdmin ? 'Simulador Ejecutivo de Paneles 360° (Jefatura)' : 'Explorador Ejecutivo por Facultad y Docente'}
                </div>
                <div style={{ fontSize: '12px', color: '#64748B' }}>
                  {isAdmin
                    ? 'Inspecciona en vivo el panel exacto que ve cada integrante del equipo, facultad o docente investigador.'
                    : 'Consulta indicadores consolidados por Facultad oficial o ficha individual de investigadores.'}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ display: 'flex', background: 'var(--gray-100)', padding: '4px', borderRadius: '11px', gap: '4px' }}>
                {[
                  ...(isAdmin ? [{ id: 'team' as const, label: 'Equipo Pub.' }] : []),
                  { id: 'faculty' as const, label: '6 Facultades' },
                  { id: 'docente' as const, label: '762 Docentes' },
                ].map(b => {
                  const active = mode === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setMode(b.id);
                        if (b.id === 'team') setSelectedTargetId(data?.teamMembers?.[3]?.id || '');
                        if (b.id === 'faculty') setSelectedTargetId(data?.faculties360?.[3]?.id || '');
                        if (b.id === 'docente') {
                          const firstWithInv = (data?.docentesDirectoryCompact || []).find((d: any) => d.totalInvestmentCOP > 0);
                          setSelectedTargetId(firstWithInv?.docId || firstWithInv?.id || '');
                        }
                      }}
                      style={{
                        padding: '7px 13px',
                        borderRadius: '8px',
                        border: 'none',
                        cursor: 'pointer',
                        fontSize: '12.5px',
                        fontWeight: active ? 700 : 600,
                        background: active ? 'white' : 'transparent',
                        color: active ? '#09843B' : 'var(--gray-600)',
                        boxShadow: active ? '0 2px 6px rgba(0,0,0,0.07)' : 'none',
                      }}
                    >
                      {b.label}
                    </button>
                  );
                })}
              </div>

              {mode === 'team' && (
                <select
                  value={activeTeamMember?.id || ''}
                  onChange={e => setSelectedTargetId(e.target.value)}
                  style={{ padding: '7.5px 12px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', fontWeight: 700, color: '#0F172A', background: 'white' }}
                >
                  {(data?.teamMembers || [])
                    .filter((m: any) => m.active)
                    .map((m: any) => (
                      <option key={m.id} value={m.id}>
                        {m.canonicalName}
                      </option>
                    ))}
                </select>
              )}

              {mode === 'faculty' && (
                <select
                  value={activeFaculty?.id || ''}
                  onChange={e => setSelectedTargetId(e.target.value)}
                  style={{ padding: '7.5px 12px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', fontWeight: 700, color: '#0F172A', background: 'white' }}
                >
                  {(data?.faculties360 || []).map((f: any) => (
                    <option key={f.id} value={f.id}>
                      {f.facultyName}
                    </option>
                  ))}
                </select>
              )}

              {mode === 'docente' && (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    value={docenteSearch}
                    onChange={e => setDocenteSearch(e.target.value)}
                    placeholder="Filtrar nombre o cédula..."
                    style={{ padding: '7.5px 11px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', width: '175px', color: '#0F172A' }}
                  />
                  <select
                    value={selectedTargetId}
                    onChange={e => setSelectedTargetId(e.target.value)}
                    style={{ padding: '7.5px 11px', borderRadius: '9px', border: '1px solid #CBD5E1', fontSize: '12.5px', fontWeight: 700, color: '#0F172A', maxWidth: '250px', background: 'white' }}
                  >
                    {filteredDocenteOptions.map((d: any) => (
                      <option key={d.id} value={d.docId || d.id}>
                        {d.name} ({d.docId || 'S/C'})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* VISTA A: PANEL PERSONAL DEL DOCENTE INVESTIGADOR                 */}
        {/* ================================================================ */}
        {mode === 'docente' && (
          <div style={{ display: 'grid', gap: '20px' }}>
            {!docDetail || !filteredDocenteView ? (
              <div className="card" style={{ padding: '36px', textAlign: 'center' }}>
                <GraduationCap size={40} color="#09843B" style={{ margin: '0 auto 10px' }} />
                <h3 style={{ margin: '0 0 6px', fontSize: '17px', fontWeight: 800 }}>Cargando perfil de investigador...</h3>
              </div>
            ) : (
              <>
                {/* Docente Hero Banner */}
                <div className="card" style={{ padding: '22px 24px', borderLeft: '5px solid #09843B' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                      {(() => {
                        const isSelfDoc =
                          profile?.role === 'investigador' ||
                          (profile?.doc_id && docDetail.docId && String(profile.doc_id) === String(docDetail.docId));
                        const photoSrc = isSelfDoc ? profile?.avatar_url : null;
                        const docInitials = String(docDetail.name || 'DI')
                          .split(/\s+/)
                          .filter(Boolean)
                          .slice(0, 2)
                          .map((w: string) => w[0]?.toUpperCase() || '')
                          .join('');
                        const avatarBox = photoSrc ? (
                          <img
                            src={photoSrc}
                            alt={docDetail.name}
                            style={{ width: '56px', height: '56px', borderRadius: '16px', objectFit: 'cover', border: '2px solid #09843B', flexShrink: 0 }}
                          />
                        ) : (
                          <div
                            style={{
                              width: '56px',
                              height: '56px',
                              borderRadius: '16px',
                              background: 'linear-gradient(135deg, #04391B 0%, #09843B 100%)',
                              color: 'white',
                              fontWeight: 900,
                              fontSize: '18px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {docInitials}
                          </div>
                        );
                        return isSelfDoc ? (
                          <Link href="/perfil" title="Haz clic para subir tu foto o actualizar tu perfil" style={{ textDecoration: 'none' }}>
                            {avatarBox}
                          </Link>
                        ) : (
                          avatarBox
                        );
                      })()}
                      <div>
                        <span style={{ fontSize: '11px', fontWeight: 800, color: '#09843B', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                          Expediente Académico y Editorial Unificado — Universidad Simón Bolívar
                        </span>
                        <h3 style={{ margin: '4px 0', fontSize: '22px', fontWeight: 900, color: '#0F172A' }}>{docDetail.name}</h3>
                        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '12.5px', color: '#475569', marginTop: '6px' }}>
                          <span>🪪 Cédula: <strong>{docDetail.docId || 'N/D'}</strong></span>
                          <span>🏛️ Facultad: <strong>{docDetail.faculty}</strong></span>
                          {docDetail.mincienciasCategory && <span>🏅 Categoría: <strong>{docDetail.mincienciasCategory}</strong></span>}
                          {docDetail.scopusAuthorId && (
                            <a
                              href={`https://www.scopus.com/authid/detail.uri?authorId=${docDetail.scopusAuthorId}`}
                              target="_blank"
                              rel="noreferrer"
                              style={{ color: '#0284C7', fontWeight: 800, textDecoration: 'none' }}
                            >
                              Scopus AU-ID: {docDetail.scopusAuthorId} ↗
                            </a>
                          )}
                          {docDetail.orcid && <span>ORCID: <code>{docDetail.orcid}</code></span>}
                        </div>
                      </div>
                    </div>

                    <div style={{ padding: '10px 14px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: '12px' }}>
                      <div style={{ color: '#64748B', fontWeight: 700, fontSize: '10.5px', textTransform: 'uppercase' }}>
                        Gestor(a) Editorial de tu Facultad
                      </div>
                      <div style={{ fontWeight: 800, color: '#0F172A', marginTop: '2px' }}>
                        {docDetail.facultyBenchmark?.assignedProfessionalName}
                      </div>
                      <div style={{ color: '#09843B', fontSize: '11.5px' }}>
                        <Mail size={11} style={{ display: 'inline', marginRight: '4px' }} />
                        {docDetail.facultyBenchmark?.assignedProfessionalEmail}
                      </div>
                    </div>
                  </div>

                  {/* Barra de Acceso Rápido: Incluir Producción con Filiación Unisimón + Validar/Excluir + Alerta Multi-ID Scopus */}
                  {canCurateThisDocente && (
                    <div
                      style={{
                        marginTop: '14px',
                        padding: '12px 14px',
                        borderRadius: '12px',
                        background: 'linear-gradient(135deg, #F0FDF4 0%, #EFF6FF 100%)',
                        border: '1px solid #BBF7D0',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '10px',
                      }}
                    >
                      <div style={{ fontSize: '12px', color: '#064E24', maxWidth: '540px', lineHeight: 1.45 }}>
                        <strong>🛡️ Curaduría Científica Unisimón:</strong> Incluye artículos o preprints faltantes con verificación automática en Scopus/OpenAlex o excluye cualquier obra que no sea tuya.
                        {(scopusData?.scopusIds?.length || 0) > 1 && (
                          <div style={{ marginTop: '4px', color: '#0369A1', fontWeight: 700 }}>
                            🔗 Se unificaron <strong>{scopusData!.scopusIds.length} perfiles Scopus</strong> tuyos ({scopusData!.scopusIds.join(', ')}) ·{' '}
                            <a
                              href="https://www.scopus.com/oko/authorProfileWizard.uri"
                              target="_blank"
                              rel="noreferrer"
                              style={{ color: '#1D4ED8', textDecoration: 'underline' }}
                            >
                              Solicitar fusión oficial en Scopus ↗
                            </a>
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => setWizardModal({ open: true, step: 'include' })}
                          style={{
                            padding: '8px 14px',
                            borderRadius: '9px',
                            border: 'none',
                            background: '#09843B',
                            color: 'white',
                            fontSize: '12px',
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                          }}
                        >
                          <Plus size={14} /> Incluir Producción Unisimón
                        </button>
                        <button
                          type="button"
                          onClick={() => setWizardModal({ open: true, step: 'validate' })}
                          style={{
                            padding: '8px 13px',
                            borderRadius: '9px',
                            border: '1px solid #09843B',
                            background: 'white',
                            color: '#065F46',
                            fontSize: '12px',
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                          }}
                        >
                          <ShieldCheck size={14} /> Validar / Excluir Obras
                          {(scopusData?.excludedItems?.length || 0) > 0
                            ? ` (${scopusData!.excludedItems!.length} excl.)`
                            : ''}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Filtro Interactivo de Producción por Años */}
                  <div style={{
                    marginTop: '16px', paddingTop: '14px', borderTop: '1px solid #E2E8F0',
                    display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap',
                  }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', fontWeight: 800, color: '#334155', marginRight: '4px' }}>
                      <Calendar size={14} color="#09843B" /> Filtrar toda mi producción por año:
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedYear('all')}
                      style={{
                        padding: '5px 12px', borderRadius: '999px', border: 'none', cursor: 'pointer',
                        fontSize: '12px', fontWeight: 800,
                        background: selectedYear === 'all' ? '#09843B' : '#F1F5F9',
                        color: selectedYear === 'all' ? 'white' : '#475569',
                      }}
                    >
                      Histórico Completo
                    </button>
                    {docenteAvailableYears.map(yr => (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => setSelectedYear(String(yr))}
                        style={{
                          padding: '5px 11px', borderRadius: '999px', border: 'none', cursor: 'pointer',
                          fontSize: '12px', fontWeight: 700,
                          background: selectedYear === String(yr) ? '#09843B' : '#F1F5F9',
                          color: selectedYear === String(yr) ? 'white' : '#475569',
                        }}
                      >
                        {yr}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Catálogo Directo de Todos los Servicios Editoriales para el Docente */}
                <div className="card" style={{ padding: '18px 20px', background: 'linear-gradient(135deg, #FFFFFF, #F8FAFC)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '12px' }}>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '14.5px', fontWeight: 900, color: '#0F172A' }}>
                        ⚡ Solicitar Servicios al Departamento de Publicaciones
                      </h4>
                      <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748B' }}>
                        Selecciona cualquier servicio para radicar tu solicitud con tus datos institucionales autocompletados.
                      </p>
                    </div>
                    <Link
                      href="/solicitar?servicio=mis-tramites"
                      style={{ fontSize: '12px', fontWeight: 800, color: '#09843B', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                    >
                      <ClipboardList size={14} /> Ver estado de mis solicitudes →
                    </Link>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '10px' }}>
                    {[
                      { label: 'Solicitar Similitud', sub: 'Compilatio / iThenticate ≤20%', href: '/solicitar?servicio=similitud', bg: '#EFF6FF', border: '#BFDBFE', color: '#1D4ED8', Icon: FileSearch },
                      { label: 'Solicitar Traducción', sub: 'Traducción y Estilo ENAGO', href: '/solicitar?servicio=traduccion', bg: '#EEF2FF', border: '#C7D2FE', color: '#4338CA', Icon: Languages },
                      { label: 'Solicitar Pago APC', sub: 'Financiación Q1–Q4 Scopus', href: '/solicitar?servicio=apc', bg: '#ECFDF5', border: '#A7F3D0', color: '#065F46', Icon: Receipt },
                      { label: 'Notificar Publicación', sub: 'Reporte DOI / Metri-K', href: '/solicitar?servicio=publicacion', bg: '#F0FDFA', border: '#99F6E4', color: '#0F766E', Icon: Megaphone },
                      { label: 'Agendar Mentoría', sub: 'Asesoría con tu gestor(a)', href: '/solicitar?servicio=mentoria', bg: '#F5F3FF', border: '#DDD6FE', color: '#7C3AED', Icon: Handshake },
                      { label: 'Evaluar Revista', sub: 'Test Anti-Depredadoras', href: '/solicitar?servicio=revista', bg: '#FFFBEB', border: '#FDE68A', color: '#B45309', Icon: ShieldCheck },
                      { label: 'Postular Libro / Cap.', sub: 'Sello Editorial (OMP)', href: '/solicitar?servicio=libro', bg: '#F0FDF4', border: '#86EFAC', color: '#065F46', Icon: BookOpen },
                      { label: 'Solicitar Certificado', sub: 'Avales y Libros Minciencias', href: '/solicitar-certificado', bg: '#FDF2F8', border: '#FBCFE8', color: '#9D174D', Icon: Award },
                    ].map(item => (
                      <Link
                        key={item.label}
                        href={item.href}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '9px',
                          padding: '11px 12px',
                          borderRadius: '11px',
                          background: item.bg,
                          border: `1px solid ${item.border}`,
                          color: item.color,
                          textDecoration: 'none',
                        }}
                      >
                        <item.Icon size={17} style={{ flexShrink: 0 }} />
                        <div>
                          <div style={{ fontSize: '12px', fontWeight: 800, lineHeight: 1.2 }}>{item.label}</div>
                          <div style={{ fontSize: '10.5px', opacity: 0.85, marginTop: '2px' }}>{item.sub}</div>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>

                {/* MÉTRICAS BIBLIOMÉTRICAS DE IMPACTO DEL AUTOR (SCOPUS + UNISIMÓN + OPENALEX) */}
                {(scopusData?.authorMetrics && (scopusData.authorMetrics.hIndexScopus != null || scopusData.authorMetrics.unisimonDocsTotal > 0 || scopusData.authorMetrics.hIndexOpenAlex != null)) && (() => {
                  const am = scopusData.authorMetrics!;
                  return (
                    <div
                      className="card"
                      style={{
                        padding: '16px 20px',
                        background: 'linear-gradient(135deg, #F0F9FF 0%, #FFFFFF 55%, #ECFDF5 100%)',
                        border: '1px solid #BAE6FD',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <TrendingUp size={17} color="#0284C7" />
                          <span style={{ fontSize: '13.5px', fontWeight: 900, color: '#0F172A' }}>
                            Métricas de Impacto Bibliométrico del Autor (Scopus & OpenAlex)
                          </span>
                        </div>
                        {am.scopusPubRange && (
                          <span style={{ fontSize: '11px', fontWeight: 700, color: '#0369A1', background: '#E0F2FE', padding: '3px 10px', borderRadius: '999px' }}>
                            Trayectoria activa Scopus: {am.scopusPubRange}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '12px' }}>
                        <div style={{ background: 'white', borderRadius: '12px', padding: '12px 14px', border: '1px solid #BAE6FD', borderLeft: '4px solid #0284C7' }}>
                          <div style={{ fontSize: '11px', fontWeight: 800, color: '#0369A1', textTransform: 'uppercase' }}>
                            Índice h Oficial Scopus
                          </div>
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '4px' }}>
                            <span style={{ fontSize: '25px', fontWeight: 900, color: '#0F172A', lineHeight: 1 }}>
                              {am.hIndexScopus ?? am.hIndexUnisimon}
                            </span>
                            <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#09843B' }}>
                              h Unisimón: {am.hIndexUnisimon}
                            </span>
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B', marginTop: '4px' }}>
                            {am.hIndexOpenAlex != null ? `Índice h ampliado OpenAlex: ${am.hIndexOpenAlex}` : 'Consolidado multi-perfil Scopus'}
                          </div>
                        </div>

                        <div style={{ background: 'white', borderRadius: '12px', padding: '12px 14px', border: '1px solid #A7F3D0', borderLeft: '4px solid #09843B' }}>
                          <div style={{ fontSize: '11px', fontWeight: 800, color: '#065F46', textTransform: 'uppercase' }}>
                            Índice i10 (≥ 10 Citas)
                          </div>
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '4px' }}>
                            <span style={{ fontSize: '25px', fontWeight: 900, color: '#065F46', lineHeight: 1 }}>
                              {am.i10IndexUnisimon}
                            </span>
                            <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#475569' }}>
                              artículos USB
                            </span>
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B', marginTop: '4px' }}>
                            {am.i10IndexOpenAlex != null ? `i10 global (OpenAlex): ${am.i10IndexOpenAlex}` : 'Obras con filiación Unisimón'}
                          </div>
                        </div>

                        <div style={{ background: 'white', borderRadius: '12px', padding: '12px 14px', border: '1px solid #C7D2FE', borderLeft: '4px solid #4F46E5' }}>
                          <div style={{ fontSize: '11px', fontWeight: 800, color: '#3730A3', textTransform: 'uppercase' }}>
                            Citas por Artículo (USB)
                          </div>
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginTop: '4px' }}>
                            <span style={{ fontSize: '25px', fontWeight: 900, color: '#4338CA', lineHeight: 1 }}>
                              {am.citesPerPaperUnisimon}
                            </span>
                            <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#475569' }}>
                              citas/obra
                            </span>
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B', marginTop: '4px' }}>
                            {(am.scopusCitationsTotal ?? am.unisimonCitationsTotal).toLocaleString('es-CO')} citas Scopus totales ({am.unisimonCitationsTotal.toLocaleString('es-CO')} USB)
                          </div>
                        </div>

                        <div style={{ background: 'white', borderRadius: '12px', padding: '12px 14px', border: '1px solid #FDE68A', borderLeft: '4px solid #D97706' }}>
                          <div style={{ fontSize: '11px', fontWeight: 800, color: '#92400E', textTransform: 'uppercase' }}>
                            Red & Velocidad de Impacto
                          </div>
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginTop: '4px' }}>
                            <span style={{ fontSize: '24px', fontWeight: 900, color: '#B45309', lineHeight: 1 }}>
                              {am.scopusCoauthorsCount != null ? am.scopusCoauthorsCount : `${am.openAccessPctUnisimon}%`}
                            </span>
                            <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#475569' }}>
                              {am.scopusCoauthorsCount != null ? 'coautores' : 'Open Access'}
                            </span>
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B', marginTop: '4px' }}>
                            {am.openAccessPctUnisimon}% Acceso Abierto{am.citedness2yr != null ? ` · Media 2 años: ${am.citedness2yr}` : ''}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Docente KPIs (reactivos al año seleccionado) */}
                <div className="stats-grid">
                  <div className="stat-card">
                    <div className="stat-icon" style={{ background: '#E0F2FE' }}><Globe size={22} color="#0284C7" /></div>
                    <div className="stat-info">
                      <h4>Artículos en Scopus {selectedYear !== 'all' ? `(${selectedYear})` : ''}</h4>
                      <div className="stat-value">{loadingScopus ? '…' : filteredDocenteView.scopusPubs.length}</div>
                      <div className="stat-subtitle">
                        {filteredDocenteView.scopusCites} citas acumuladas en Scopus
                      </div>
                    </div>
                  </div>

                  <div className="stat-card">
                    <div className="stat-icon" style={{ background: '#ECFDF5' }}><Receipt size={22} color="#09843B" /></div>
                    <div className="stat-info">
                      <h4>Inversión Recibida {selectedYear !== 'all' ? `(${selectedYear})` : ''}</h4>
                      <div className="stat-value" style={{ fontSize: '19px' }}>{fmtCOP(filteredDocenteView.totalCOP)}</div>
                      <div className="stat-subtitle">
                        Media facultad: {fmtCOP(docDetail.facultyBenchmark?.avgInvestmentPerDocenteCOP || 0)}
                      </div>
                    </div>
                  </div>

                  <div className="stat-card">
                    <div className="stat-icon" style={{ background: '#EFF6FF' }}><CheckCircle2 size={22} color="#2563EB" /></div>
                    <div className="stat-info">
                      <h4>Pagos APC Financiados</h4>
                      <div className="stat-value">{filteredDocenteView.apcItems.length}</div>
                      <div className="stat-subtitle">{fmtCOP(filteredDocenteView.apcCOP)}</div>
                    </div>
                  </div>

                  <div className="stat-card">
                    <div className="stat-icon" style={{ background: '#FEF3C7' }}><Languages size={22} color="#D97706" /></div>
                    <div className="stat-info">
                      <h4>Traducciones ENAGO</h4>
                      <div className="stat-value">{filteredDocenteView.translationItems.length}</div>
                      <div className="stat-subtitle">{fmtUSD(filteredDocenteView.transUSD)}</div>
                    </div>
                  </div>

                  <div className="stat-card">
                    <div className="stat-icon" style={{ background: '#F3E8FF' }}><BookOpen size={22} color="#7C3AED" /></div>
                    <div className="stat-info">
                      <h4>Libros y Capítulos</h4>
                      <div className="stat-value">{filteredDocenteView.bookItems.length}</div>
                      <div className="stat-subtitle">Ediciones Universidad Simón Bolívar</div>
                    </div>
                  </div>

                  <div className="stat-card">
                    <div className="stat-icon" style={{ background: '#FCE7F3' }}><Award size={22} color="#DB2777" /></div>
                    <div className="stat-info">
                      <h4>Certificados y Mentorías</h4>
                      <div className="stat-value">
                        {filteredDocenteView.certificatesList.length + filteredDocenteView.mentoringList.length}
                      </div>
                      <div className="stat-subtitle">
                        {filteredDocenteView.certificatesList.length} certificados · {filteredDocenteView.mentoringList.length} mentorías
                      </div>
                    </div>
                  </div>
                </div>

                {/* 0. BANDEJA AMARILLA — PUBLICACIONES POR CONFIRMAR (METADATO PARCIAL EN PUBLICACIÓN ORIGINAL OJS / CROSSREF) */}
                {(scopusData?.pendingConfirmationWorks?.length || 0) > 0 && (
                  <div
                    className="card"
                    style={{
                      padding: '18px 22px',
                      background: 'linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%)',
                      border: '1px solid #F59E0B',
                      borderLeft: '5px solid #D97706',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap', marginBottom: '12px' }}>
                      <div>
                        <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 900, color: '#78350F' }}>
                          🟡 Publicaciones por Confirmar ({scopusData!.pendingConfirmationWorks!.length}) — Metadato Parcial en Origen
                        </h4>
                        <p style={{ margin: '3px 0 0', fontSize: '12px', color: '#92400E', lineHeight: 1.45 }}>
                          En estas obras con filiación Universidad Simón Bolívar, la publicación original (OJS / Crossref) registró únicamente iniciales o un apellido parcial sin ORCID. Confirma si te pertenecen para sumarlas a tus indicadores.
                        </p>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gap: '10px' }}>
                      {scopusData!.pendingConfirmationWorks!.map((pw: any) => (
                        <div
                          key={pw.workKey}
                          style={{
                            padding: '12px 14px',
                            borderRadius: '11px',
                            background: 'white',
                            border: '1px solid #FCD34D',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '14px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ flex: 1, minWidth: '260px' }}>
                            <div style={{ display: 'flex', gap: '7px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '4px' }}>
                              <span style={{ padding: '2px 8px', borderRadius: '999px', background: '#FEF3C7', color: '#92400E', fontSize: '10.5px', fontWeight: 800 }}>
                                {pw.year || '—'} · {pw.journalOrServer || pw.journal}
                              </span>
                              {pw.citedByCount > 0 && (
                                <span style={{ padding: '2px 8px', borderRadius: '999px', background: '#E0F2FE', color: '#0369A1', fontSize: '10.5px', fontWeight: 800 }}>
                                  {pw.citedByCount} citas
                                </span>
                              )}
                            </div>
                            <div style={{ fontWeight: 800, color: '#0F172A', fontSize: '13px', lineHeight: 1.35 }}>
                              {pw.title}
                            </div>
                            {pw.originalAuthorsSummary && (
                              <div style={{ fontSize: '11.5px', color: '#78350F', marginTop: '4px' }}>
                                👥 <strong>Autores en la publicación original:</strong> {pw.originalAuthorsSummary}
                              </div>
                            )}
                          </div>

                          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                            {(pw.doi || pw.externalUrl) && (
                              <a
                                href={pw.doi ? `https://doi.org/${pw.doi}` : pw.externalUrl}
                                target="_blank"
                                rel="noreferrer"
                                style={{ fontSize: '11.5px', fontWeight: 800, color: '#2563EB', textDecoration: 'none' }}
                              >
                                Ver Publicación ↗
                              </a>
                            )}
                            {canCurateThisDocente && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    quickConfirmItem(
                                      (pw.curationKind || 'scopus') as 'scopus' | 'preprint' | 'non_scopus',
                                      String(pw.workKey),
                                      pw.title
                                    )
                                  }
                                  style={{
                                    padding: '5px 11px',
                                    borderRadius: '7px',
                                    border: 'none',
                                    background: '#09843B',
                                    color: 'white',
                                    fontSize: '11.5px',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                  }}
                                >
                                  ✓ Sí es mía
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    quickExcludeItem(
                                      (pw.curationKind || 'scopus') as 'scopus' | 'preprint' | 'non_scopus',
                                      String(pw.workKey),
                                      pw.title
                                    )
                                  }
                                  style={{
                                    padding: '5px 10px',
                                    borderRadius: '7px',
                                    border: '1px solid #FECACA',
                                    background: '#FEF2F2',
                                    color: '#B91C1C',
                                    fontSize: '11.5px',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                  }}
                                >
                                  ✕ No es mía
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 1. HISTORIAL OFICIAL DE ARTÍCULOS PUBLICADOS EN SCOPUS (FILIACIÓN UNISIMÓN) */}
                <div className="card" style={{ padding: '20px 22px', borderTop: '3px solid #0284C7' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                        🔬 Artículos Indexados en Scopus con Filiación Unisimón ({filteredDocenteView.scopusPubs.length}{selectedYear !== 'all' ? ` en ${selectedYear}` : ''})
                      </h4>
                      <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748B' }}>
                        Cruce multi-perfil ({(scopusData?.scopusIds || []).join(', ') || 'Sin AU-ID registrado'}) + ORCID + Google Scholar, filtrando estrictamente filiación <strong>Universidad Simón Bolívar</strong>.
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {canCurateThisDocente && (
                        <button
                          type="button"
                          onClick={() => setWizardModal({ open: true, step: 'include' })}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: '5px',
                            padding: '7px 12px', borderRadius: '8px', border: '1px solid #86EFAC',
                            background: '#F0FDF4', color: '#065F46', fontSize: '12px', fontWeight: 800, cursor: 'pointer',
                          }}
                        >
                          <Plus size={13} /> Incluir DOI / Cruzar Scholar
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={loadingScopus}
                        onClick={() => fetchScopusPublications(docDetail.docId || docDetail.id, true)}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: '6px',
                          padding: '7px 12px', borderRadius: '8px', border: '1px solid #BAE6FD',
                          background: '#F0F9FF', color: '#0369A1', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                        }}
                      >
                        <RefreshCw size={13} /> {loadingScopus ? 'Sincronizando...' : 'Actualizar Cruce en Vivo'}
                      </button>
                    </div>
                  </div>

                  {loadingScopus ? (
                    <div style={{ padding: '28px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                      Consultando publicaciones del autor en Elsevier Scopus...
                    </div>
                  ) : filteredDocenteView.scopusPubs.length === 0 ? (
                    <div style={{ padding: '24px', textAlign: 'center', color: '#64748B', fontSize: '13px', background: '#F8FAFC', borderRadius: '10px' }}>
                      {selectedYear !== 'all'
                        ? `No se registran artículos indexados en Scopus para el año ${selectedYear}.`
                        : 'Aún no hay publicaciones asociadas a un Scopus Author ID en este perfil.'}
                    </div>
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                        <thead>
                          <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', fontSize: '11px', color: '#475569', textTransform: 'uppercase' }}>
                            <th style={{ padding: '9px' }}>Año</th>
                            <th style={{ padding: '9px' }}>Título del Artículo / Revista Scopus</th>
                            <th style={{ padding: '9px', textAlign: 'center' }}>Tipo</th>
                            <th style={{ padding: '9px', textAlign: 'center' }}>Citas Scopus</th>
                            <th style={{ padding: '9px', textAlign: 'right' }}>Enlaces / Certificado</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredDocenteView.scopusPubs.map((pub: any) => {
                            const fundedApc = filteredDocenteView.apcEids.has(pub.eid);
                            return (
                              <tr key={pub.eid} style={{ borderBottom: '1px solid #F1F5F9' }}>
                                <td style={{ padding: '10px 9px', fontWeight: 800, color: '#0F172A', whiteSpace: 'nowrap' }}>
                                  {pub.year || '—'}
                                </td>
                                <td style={{ padding: '10px 9px' }}>
                                  <div style={{ fontWeight: 700, color: '#0F172A', lineHeight: 1.4 }}>{pub.title}</div>
                                  <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '3px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                                    <span>📰 <strong>{pub.journal}</strong></span>
                                    {pub.issn && <span>ISSN: {pub.issn}</span>}
                                    {pub.openAccess && (
                                      <span style={{ padding: '1px 7px', borderRadius: '999px', background: '#FEF3C7', color: '#92400E', fontSize: '10.5px', fontWeight: 700 }}>
                                        Open Access
                                      </span>
                                    )}
                                    {fundedApc && (
                                      <span style={{ padding: '1px 7px', borderRadius: '999px', background: '#DCFCE7', color: '#15803D', fontSize: '10.5px', fontWeight: 800 }}>
                                        Financiado APC Unisimón
                                      </span>
                                    )}
                                    {pub.affiliationEvidence && /^(OJS|DOI Crossref|Repositorio Bonga)/i.test(pub.affiliationEvidence) && (
                                      <span
                                        title={pub.originalAuthorsSummary ? `Autores verificados en publicación original: ${pub.originalAuthorsSummary}` : pub.affiliationEvidence}
                                        style={{ padding: '1px 7px', borderRadius: '999px', background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46', fontSize: '10.5px', fontWeight: 700 }}
                                      >
                                        ✓ {String(pub.affiliationEvidence).split(':')[0]}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td style={{ padding: '10px 9px', textAlign: 'center', fontSize: '11.5px', color: '#475569' }}>
                                  {pub.subtypeDescription}
                                </td>
                                <td style={{ padding: '10px 9px', textAlign: 'center' }}>
                                  <span style={{
                                    display: 'inline-block', padding: '3px 9px', borderRadius: '999px',
                                    background: pub.citedByCount > 0 ? '#E0F2FE' : '#F1F5F9',
                                    color: pub.citedByCount > 0 ? '#0369A1' : '#64748B',
                                    fontWeight: 800, fontSize: '12px',
                                  }}>
                                    {pub.citedByCount}
                                  </span>
                                </td>
                                <td style={{ padding: '10px 9px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                                  <div style={{ display: 'inline-flex', gap: '8px', alignItems: 'center' }}>
                                    {pub.doi && (
                                      <a
                                        href={`https://doi.org/${pub.doi}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        style={{ fontSize: '11.5px', fontWeight: 700, color: '#2563EB', textDecoration: 'none' }}
                                      >
                                        DOI ↗
                                      </a>
                                    )}
                                    <a
                                      href={pub.scopusUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      style={{ fontSize: '11.5px', fontWeight: 700, color: '#0284C7', textDecoration: 'none' }}
                                    >
                                      Scopus ↗
                                    </a>
                                    {canCurateThisDocente && (
                                      <button
                                        type="button"
                                        title="Excluir si esta publicación no te pertenece"
                                        onClick={() => quickExcludeItem('scopus', String(pub.workKey || pub.eid), pub.title)}
                                        style={{
                                          padding: '3px 8px',
                                          borderRadius: '6px',
                                          border: '1px solid #FECACA',
                                          background: '#FEF2F2',
                                          color: '#B91C1C',
                                          fontSize: '11px',
                                          fontWeight: 700,
                                          cursor: 'pointer',
                                        }}
                                      >
                                        ✕ No es mía
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* 1B. PREPRINTS CIENTÍFICOS CON FILIACIÓN UNISIMÓN (bioRxiv, Research Square, SSRN, Authorea, arXiv) */}
                {(filteredDocenteView.preprints?.length || 0) > 0 && (
                  <div className="card" style={{ padding: '20px 22px', borderTop: '3px solid #D97706' }}>
                    <div style={{ marginBottom: '12px' }}>
                      <h4 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                        🧪 Preprints y Repositorios Científicos con Filiación Unisimón ({filteredDocenteView.preprints.length})
                      </h4>
                      <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748B' }}>
                        Manuscritos depositados en servidores internacionales de preprints (Research Square, bioRxiv, medRxiv, SSRN, Authorea, arXiv) con filiación verificada Universidad Simón Bolívar.
                      </p>
                    </div>
                    <div style={{ display: 'grid', gap: '10px' }}>
                      {filteredDocenteView.preprints.map((pre: any) => (
                        <div
                          key={pre.workKey || pre.eid}
                          style={{
                            padding: '12px 14px',
                            borderRadius: '10px',
                            border: '1px solid #FDE68A',
                            background: '#FFFBEB',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '12px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ flex: 1, minWidth: '240px' }}>
                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '4px' }}>
                              <span style={{ padding: '2px 8px', borderRadius: '999px', background: '#FEF3C7', border: '1px solid #F59E0B', color: '#92400E', fontSize: '10.5px', fontWeight: 800 }}>
                                {pre.journalOrServer || 'Servidor Preprint'} · {pre.year || '—'}
                              </span>
                              {pre.convertedToPublished ? (
                                <span style={{ padding: '2px 8px', borderRadius: '999px', background: '#DCFCE7', color: '#166534', fontSize: '10.5px', fontWeight: 800 }}>
                                  🔗 Ya cuenta con versión publicada en revista
                                </span>
                              ) : (
                                <span style={{ padding: '2px 8px', borderRadius: '999px', background: '#E0F2FE', color: '#0369A1', fontSize: '10.5px', fontWeight: 800 }}>
                                  En Preprint / Evaluación
                                </span>
                              )}
                            </div>
                            <div style={{ fontWeight: 800, color: '#0F172A', fontSize: '13px', lineHeight: 1.35 }}>
                              {pre.title}
                            </div>
                            <div style={{ fontSize: '11px', color: '#78350F', marginTop: '3px' }}>
                              ✓ {pre.affiliationEvidence}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                            {pre.doi && (
                              <a
                                href={`https://doi.org/${pre.doi}`}
                                target="_blank"
                                rel="noreferrer"
                                style={{ fontSize: '12px', fontWeight: 800, color: '#B45309', textDecoration: 'none' }}
                              >
                                DOI Preprint ↗
                              </a>
                            )}
                            {canCurateThisDocente && (
                              <button
                                type="button"
                                onClick={() => quickExcludeItem('preprint', String(pre.workKey || pre.eid), pre.title)}
                                style={{
                                  padding: '4px 9px',
                                  borderRadius: '6px',
                                  border: '1px solid #FECACA',
                                  background: 'white',
                                  color: '#B91C1C',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                ✕ No es mía
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 1C. PRODUCCIÓN CIENTÍFICA NO-SCOPUS CON FILIACIÓN UNISIMÓN (OpenAlex / SciELO / Publindex / Zenodo) */}
                {(filteredDocenteView.nonScopusWorks?.length || 0) > 0 && (
                  <div className="card" style={{ padding: '20px 22px', borderTop: '3px solid #7C3AED' }}>
                    <div style={{ marginBottom: '12px' }}>
                      <h4 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                        🌐 Otras Publicaciones y Productos con Filiación Unisimón — No Scopus ({filteredDocenteView.nonScopusWorks.length})
                      </h4>
                      <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748B' }}>
                        Artículos en bases regionales (SciELO, Publindex, Latindex), capítulos externos, datasets y software identificados en OpenAlex/ORCID con filiación Universidad Simón Bolívar.
                      </p>
                    </div>
                    <div style={{ display: 'grid', gap: '9px' }}>
                      {filteredDocenteView.nonScopusWorks.map((nw: any) => (
                        <div
                          key={nw.workKey || nw.eid}
                          style={{
                            padding: '11px 14px',
                            borderRadius: '10px',
                            border: '1px solid #E2E8F0',
                            background: '#FAFAFA',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '12px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ flex: 1, minWidth: '240px' }}>
                            <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '12.5px' }}>{nw.title}</div>
                            <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px', display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                              <span>
                                <strong>{nw.year || '—'}</strong> · {nw.journalOrServer} · Tipo: {nw.subtype} {nw.citedByCount > 0 ? `· ${nw.citedByCount} citas` : ''}
                              </span>
                              {nw.affiliationEvidence && /^(OJS|DOI Crossref|Repositorio Bonga)/i.test(nw.affiliationEvidence) && (
                                <span
                                  title={nw.originalAuthorsSummary ? `Autores verificados en publicación original: ${nw.originalAuthorsSummary}` : nw.affiliationEvidence}
                                  style={{ padding: '1px 7px', borderRadius: '999px', background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46', fontSize: '10px', fontWeight: 700 }}
                                >
                                  ✓ {String(nw.affiliationEvidence).split(':')[0]}
                                </span>
                              )}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                            {nw.externalUrl && (
                              <a
                                href={nw.externalUrl}
                                target="_blank"
                                rel="noreferrer"
                                style={{ fontSize: '11.5px', fontWeight: 700, color: '#6D28D9', textDecoration: 'none' }}
                              >
                                Ver Fuente ↗
                              </a>
                            )}
                            {canCurateThisDocente && (
                              <button
                                type="button"
                                onClick={() => quickExcludeItem('non_scopus', String(nw.workKey || nw.eid), nw.title)}
                                style={{
                                  padding: '4px 9px',
                                  borderRadius: '6px',
                                  border: '1px solid #FECACA',
                                  background: '#FEF2F2',
                                  color: '#B91C1C',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                ✕ No es mía
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 2. Artículos Financiados con APC */}
                {filteredDocenteView.apcItems.length > 0 && (
                  <div className="card" style={{ padding: '20px 22px' }}>
                    <h4 style={{ margin: '0 0 12px', fontSize: '15px', fontWeight: 800 }}>
                      💳 Artículos Financiados con Fondo APC ({filteredDocenteView.apcItems.length})
                    </h4>
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                        <thead>
                          <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', fontSize: '11px', color: '#475569' }}>
                            <th style={{ padding: '9px' }}>Año</th>
                            <th style={{ padding: '9px' }}>Artículo / Revista</th>
                            <th style={{ padding: '9px', textAlign: 'center' }}>Cuartil</th>
                            <th style={{ padding: '9px', textAlign: 'center' }}>Scopus</th>
                            <th style={{ padding: '9px', textAlign: 'right' }}>Valor Pagado COP</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredDocenteView.apcItems.map((a: any, idx: number) => (
                            <tr key={idx} style={{ borderBottom: '1px solid #F1F5F9' }}>
                              <td style={{ padding: '9px', fontWeight: 700 }}>{a.year}</td>
                              <td style={{ padding: '9px' }}>
                                <div style={{ fontWeight: 700, color: '#0F172A' }}>{a.title}</div>
                                <div style={{ fontSize: '11px', color: '#64748B' }}>{a.journal}</div>
                              </td>
                              <td style={{ padding: '9px', textAlign: 'center', fontWeight: 800 }}>{a.quartile || '—'}</td>
                              <td style={{ padding: '9px', textAlign: 'center' }}>
                                <span style={{
                                  padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 700,
                                  background: a.inScopus ? '#DCFCE7' : '#F1F5F9',
                                  color: a.inScopus ? '#15803D' : '#475569',
                                }}>
                                  {a.inScopus ? `En Scopus (${a.citations || 0} citas)` : 'En tránsito'}
                                </span>
                              </td>
                              <td style={{ padding: '9px', textAlign: 'right', fontWeight: 800, color: '#09843B' }}>{fmtCOP(a.cop)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* 3. Traducciones ENAGO */}
                {filteredDocenteView.translationItems.length > 0 && (
                  <div className="card" style={{ padding: '20px 22px' }}>
                    <h4 style={{ margin: '0 0 12px', fontSize: '15px', fontWeight: 800 }}>
                      🌐 Servicios de Traducción y Edición ENAGO ({filteredDocenteView.translationItems.length})
                    </h4>
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                        <thead>
                          <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', fontSize: '11px', color: '#475569' }}>
                            <th style={{ padding: '9px' }}>Código</th>
                            <th style={{ padding: '9px' }}>Manuscrito / Revista</th>
                            <th style={{ padding: '9px' }}>Servicio</th>
                            <th style={{ padding: '9px', textAlign: 'right' }}>Valor USD</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredDocenteView.translationItems.map((t: any, idx: number) => (
                            <tr key={idx} style={{ borderBottom: '1px solid #F1F5F9' }}>
                              <td style={{ padding: '9px', fontWeight: 700 }}><code>{t.code}</code> ({t.year})</td>
                              <td style={{ padding: '9px' }}>
                                <div style={{ fontWeight: 600 }}>{t.title || 'Manuscrito científico'}</div>
                                <div style={{ fontSize: '11px', color: '#64748B' }}>{t.journal || '—'}</div>
                              </td>
                              <td style={{ padding: '9px' }}>{t.service}</td>
                              <td style={{ padding: '9px', textAlign: 'right', fontWeight: 800 }}>{fmtUSD(t.usd)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* 4. Libros y Capítulos con Solicitud Directa de Certificado */}
                {filteredDocenteView.bookItems.length > 0 && (
                  <div className="card" style={{ padding: '20px 22px' }}>
                    <h4 style={{ margin: '0 0 12px', fontSize: '15px', fontWeight: 800 }}>
                      📚 Libros y Capítulos — Ediciones Universidad Simón Bolívar ({filteredDocenteView.bookItems.length})
                    </h4>
                    <div style={{ display: 'grid', gap: '10px' }}>
                      {filteredDocenteView.bookItems.map((b: any, idx: number) => (
                        <div key={idx} style={{ padding: '12px 14px', borderRadius: '10px', border: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                          <div>
                            <div style={{ fontWeight: 800, color: '#0F172A' }}>{b.title}</div>
                            <div style={{ fontSize: '11.5px', color: '#64748B', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginTop: '2px' }}>
                              <span>
                                Rol: <strong>{b.role}</strong> · Año: {b.year || '—'} {b.isbn ? `· ISBN: ${b.isbn}` : ''}
                              </span>
                              {b.bongaVerified && (
                                <span
                                  title={b.bongaAuthorsSummary ? `Autores en Bonga: ${b.bongaAuthorsSummary}` : 'Autor verificado en Repositorio Bonga'}
                                  style={{ padding: '1px 7px', borderRadius: '999px', background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46', fontSize: '10px', fontWeight: 700 }}
                                >
                                  ✓ Autor verificado en Bonga
                                </span>
                              )}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                            {b.repositoryUrl && (
                              <a href={b.repositoryUrl} target="_blank" rel="noreferrer" style={{ fontSize: '12px', fontWeight: 700, color: '#09843B', textDecoration: 'none' }}>
                                Repositorio Bonga ↗
                              </a>
                            )}
                            <Link
                              href={`/solicitar-certificado?origin=interno&title=${encodeURIComponent(b.title)}&year=${encodeURIComponent(String(b.year || ''))}&isbn=${encodeURIComponent(b.isbn || '')}`}
                              style={{
                                padding: '5px 10px', borderRadius: '7px', background: '#FDF2F8',
                                border: '1px solid #FBCFE8', color: '#9D174D', fontSize: '11.5px', fontWeight: 700, textDecoration: 'none',
                              }}
                            >
                              Solicitar Certificado
                            </Link>
                            {canCurateThisDocente && (
                              <button
                                type="button"
                                title="Excluir este libro si no te pertenece"
                                onClick={() =>
                                  quickExcludeItem('book', String(b.bookId || b.isbn || b.title), b.title)
                                }
                                style={{
                                  padding: '5px 9px',
                                  borderRadius: '7px',
                                  border: '1px solid #FECACA',
                                  background: '#FEF2F2',
                                  color: '#B91C1C',
                                  fontSize: '11.5px',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                ✕ No es mía
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {canCurateThisDocente && (
                  <DocenteFirstLoginWizard
                    isOpen={isMandatoryFirstLogin || wizardModal.open}
                    mandatoryFirstLogin={isMandatoryFirstLogin}
                    initialStep={wizardModal.step}
                    docId={String(docDetail.docId || '')}
                    docenteName={docDetail.name}
                    googleScholarUrl={scopusData?.googleScholarUrl || profile?.google_scholar_url || null}
                    orcid={scopusData?.orcid || docDetail.orcid || profile?.orcid || null}
                    scopusPubs={scopusData?.publications || []}
                    preprints={scopusData?.preprints || []}
                    nonScopusWorks={scopusData?.nonScopusWorks || []}
                    bookItems={filteredDocenteView.bookItems || []}
                    excludedItems={scopusData?.excludedItems || []}
                    onRefreshAll={async () => {
                      invalidateInstantClientCache();
                      await Promise.all([
                        fetchScopusPublications(docDetail.docId || docDetail.id, false),
                        fetchPanelData(),
                      ]);
                    }}
                    onCompleted={async () => {
                      setOnboardingDismissedSession(true);
                      setWizardModal({ open: false, step: 'include' });
                      await refreshProfile();
                      invalidateInstantClientCache();
                      await Promise.all([
                        fetchScopusPublications(docDetail.docId || docDetail.id, false),
                        fetchPanelData(),
                      ]);
                    }}
                    onClose={() => setWizardModal({ open: false, step: 'include' })}
                  />
                )}
              </>
            )}
          </div>
        )}

        {/* ================================================================ */}
        {/* VISTA B: PANEL PERSONAL DEL EQUIPO DE PUBLICACIONES / COEDITOR   */}
        {/* ================================================================ */}
        {mode === 'team' && activeTeamMember && (
          <div style={{ display: 'grid', gap: '20px' }}>
            <div className="card" style={{ padding: '22px 24px', borderLeft: '5px solid #1D4ED8' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                  {(() => {
                    const isSelfTeam =
                      profile?.email &&
                      activeTeamMember.email &&
                      profile.email.toLowerCase() === activeTeamMember.email.toLowerCase();
                    const photoSrc = (isSelfTeam && profile?.avatar_url) || activeTeamMember.avatarUrl || null;
                    const initials = String(activeTeamMember.canonicalName || 'US')
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((w: string) => w[0]?.toUpperCase() || '')
                      .join('');
                    const avatarNode = photoSrc ? (
                      <img
                        src={photoSrc}
                        alt={activeTeamMember.canonicalName}
                        style={{
                          width: '56px',
                          height: '56px',
                          borderRadius: '16px',
                          objectFit: 'cover',
                          border: '2px solid #1D4ED8',
                          flexShrink: 0,
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '56px',
                          height: '56px',
                          borderRadius: '16px',
                          background: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 100%)',
                          color: 'white',
                          fontWeight: 900,
                          fontSize: '18px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {initials}
                      </div>
                    );
                    return isSelfTeam ? (
                      <Link href="/perfil" title="Haz clic para cambiar tu foto de perfil" style={{ position: 'relative', textDecoration: 'none' }}>
                        {avatarNode}
                      </Link>
                    ) : (
                      avatarNode
                    );
                  })()}
                  <div>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#1D4ED8', textTransform: 'uppercase' }}>
                      Panel Operativo del Equipo de Publicaciones
                    </span>
                    <h3 style={{ margin: '4px 0', fontSize: '22px', fontWeight: 900, color: '#0F172A' }}>
                      {activeTeamMember.canonicalName}
                    </h3>
                    <div style={{ fontSize: '13px', color: '#475569' }}>
                      {activeTeamMember.positionTitle} · <code>{activeTeamMember.email}</code>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  {activeTeamMember.weightedEvaluation && (
                    <div style={{ padding: '12px 16px', borderRadius: '12px', background: '#EFF6FF', border: '1px solid #BFDBFE', textAlign: 'right' }}>
                      <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#1E40AF', textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                        Evaluación Ponderada de tu Rol
                        <KpiHelpTooltip
                          title="Puntaje Ponderado Anual (Base 100 pts)"
                          sourceText="Suma los puntos obtenidos en los indicadores propios de tu cargo según tus registros reales de 2026 en PostgreSQL."
                          targetText="≥95 pts Sobresaliente · 80–94 Cumplimiento Sólido · 65–79 En Avance Semestral."
                          formulaText="Σ (Avance % con tope 130% × Peso del indicador)."
                        />
                      </div>
                      <div style={{ fontSize: '24px', fontWeight: 900, color: '#1D4ED8' }}>
                        {activeTeamMember.weightedEvaluation.weightedScore} pts
                      </div>
                      <div style={{ fontSize: '11px', color: '#1E3A8A', fontWeight: 700 }}>
                        {activeTeamMember.weightedEvaluation.tierLabel}
                      </div>
                    </div>
                  )}

                  {activeTeamMember.benchmark?.isOperationalCohort && (
                    <div style={{ padding: '12px 16px', borderRadius: '12px', background: '#ECFDF5', border: '1px solid #A7F3D0', textAlign: 'right' }}>
                      <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#065F46', textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                        Índice vs. Media del Equipo (Base 100)
                        <KpiHelpTooltip
                          title="Índice Comparativo frente a la Media Grupal"
                          sourceText={`Tu volumen operativo 2026 (${activeTeamMember.workload.operational2026} gestiones: Mentorías + Similitud + Traducciones + APC + Expedientes + Tareas completadas) frente al promedio de los ${gm?.operationalTeamSize || 8} profesionales operativos (${gm?.operationalWorkload2026}).`}
                          targetText="100 pts equivale exactamente al promedio actual del equipo operativo."
                          formulaText={`(${activeTeamMember.workload.operational2026} ÷ ${gm?.operationalWorkload2026 || 1}) × 100 = ${activeTeamMember.benchmark.performanceIndex} pts.`}
                        />
                      </div>
                      <div style={{ fontSize: '24px', fontWeight: 900, color: '#09843B' }}>
                        {activeTeamMember.benchmark.performanceIndex} pts ({activeTeamMember.benchmark.diffVsGroupMeanPct >= 0 ? `+${activeTeamMember.benchmark.diffVsGroupMeanPct}%` : `${activeTeamMember.benchmark.diffVsGroupMeanPct}%`})
                      </div>
                      <div style={{ fontSize: '11px', color: '#065F46' }}>
                        Tu carga 2026: <strong>{activeTeamMember.workload.operational2026}</strong> · Media grupal: <strong>{gm?.operationalWorkload2026}</strong>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#ECFDF5' }}><BookOpen size={22} color="#09843B" /></div>
                <div className="stat-info">
                  <h4>
                    Revista a Cargo
                    <KpiHelpTooltip
                      title="Revista Científica Asignada"
                      sourceText="Muestra el cuartil Scopus, categoría Publindex, índice h y los artículos publicados en OJS durante 2026 en tu revista asignada."
                    />
                  </h4>
                  <div className="stat-value" style={{ fontSize: '16px' }}>{activeTeamMember.journalInfo?.name || 'Apoyo Transversal'}</div>
                  <div className="stat-subtitle">
                    {activeTeamMember.journalInfo
                      ? `${activeTeamMember.journalInfo.scopusQuartile || 'Indexada'} · h=${activeTeamMember.journalInfo.hIndex} · ${activeTeamMember.journalInfo.articles2026} art. 2026`
                      : 'Sin revista individual asignada'}
                  </div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#EFF6FF' }}><Handshake size={22} color="#2563EB" /></div>
                <div className="stat-info">
                  <h4>
                    Mis Mentorías (2026)
                    <KpiHelpTooltip
                      title="Mentorías Investigativas 2026"
                      sourceText={`Sesiones registradas a tu nombre en el módulo Mentorías durante 2026 (${activeTeamMember.mentoring.y2026}) comparadas con el promedio del equipo operativo (${gm?.mentoring2026}).`}
                    />
                  </h4>
                  <div className="stat-value">{activeTeamMember.mentoring.y2026}</div>
                  <div className="stat-subtitle">
                    {activeTeamMember.mentoring.completed} completadas · Media equipo: {gm?.mentoring2026}
                  </div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#F3E8FF' }}><FileSearch size={22} color="#7C3AED" /></div>
                <div className="stat-info">
                  <h4>
                    Similitud Compilatio
                    <KpiHelpTooltip
                      title="Revisiones en Compilatio Magister+"
                      sourceText={`Informes de similitud evaluados por ti en 2026 (${activeTeamMember.compilatio.y2026}), indicando cuántos cumplieron el umbral institucional ≤20% (${activeTeamMember.compilatio.approvedLe20}).`}
                    />
                  </h4>
                  <div className="stat-value">{activeTeamMember.compilatio.y2026}</div>
                  <div className="stat-subtitle">
                    {activeTeamMember.compilatio.approvedLe20} aprobados ≤20% · Media: {gm?.compilatio2026}
                  </div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#FEF3C7' }}><Languages size={22} color="#D97706" /></div>
                <div className="stat-info">
                  <h4>
                    Traducciones ENAGO
                    <KpiHelpTooltip
                      title="Encargos de Traducción y Estilo ENAGO"
                      sourceText={`Total histórico gestionado directamente por ti (${activeTeamMember.translationsDirect.total}), más el desglose 2026 directo (${activeTeamMember.translationsDirect.y2026}) y de los investigadores de tu facultad asignada (${activeTeamMember.translationsFaculty.y2026}).`}
                    />
                  </h4>
                  <div className="stat-value">{activeTeamMember.translationsDirect.total} <span style={{ fontSize: '13px', color: '#64748B' }}>hist.</span></div>
                  <div className="stat-subtitle">
                    Directas 2026: {activeTeamMember.translationsDirect.y2026} · Facultad: {activeTeamMember.translationsFaculty.y2026}
                  </div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#E0F2FE' }}><Receipt size={22} color="#0284C7" /></div>
                <div className="stat-info">
                  <h4>
                    Pagos APC ({activeTeamMember.apc.scopeLabel})
                    <KpiHelpTooltip
                      title="Pagos APC (Evolución 2025 → 2026)"
                      sourceText={`Comparativo de artículos financiados con APC en ${activeTeamMember.apc.scopeLabel}: ${activeTeamMember.apc.y2025} en 2025 vs. ${activeTeamMember.apc.y2026} en 2026 (${activeTeamMember.apc.scopusCount} ya indexados en Scopus de ${activeTeamMember.apc.total} históricos).`}
                    />
                  </h4>
                  <div className="stat-value">{activeTeamMember.apc.y2025} → {activeTeamMember.apc.y2026}</div>
                  <div className="stat-subtitle">
                    {activeTeamMember.apc.total} históricos ({activeTeamMember.apc.scopusCount} en Scopus)
                  </div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#FCE7F3' }}><Award size={22} color="#DB2777" /></div>
                <div className="stat-info">
                  <h4>
                    Planificador & Evolución YoY
                    <KpiHelpTooltip
                      title="Tareas del Planificador y Serie Comparable"
                      sourceText={`Tareas completadas sobre asignadas en el Planificador (${activeTeamMember.planner.completed}/${activeTeamMember.planner.total}) y evolución interanual 2025→2026 de apoyos de publicación (${activeTeamMember.workload.comparable2025} → ${activeTeamMember.workload.comparable2026}).`}
                    />
                  </h4>
                  <div className="stat-value">
                    {activeTeamMember.planner.completed}/{activeTeamMember.planner.total} <span style={{ fontSize: '13px', color: '#64748B' }}>tareas</span>
                  </div>
                  <div className="stat-subtitle">
                    Servicios 2025→2026: {activeTeamMember.workload.comparable2025} → {activeTeamMember.workload.comparable2026}
                  </div>
                </div>
              </div>
            </div>

            {/* Evaluación Ponderada por Rol + Cumplimiento SLA Propio en Días Hábiles */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '20px' }}>
              {activeTeamMember.weightedEvaluation && (
                <div className="card" style={{ padding: '20px 22px', borderTop: '3px solid #1D4ED8' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap', marginBottom: '12px' }}>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '7px' }}>
                        <Target size={17} color="#1D4ED8" /> Metas Anuales y Evaluación Ponderada de tu Rol
                      </h4>
                      <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                        Perfil: <strong>{activeTeamMember.weightedEvaluation.profileName}</strong> (suma ponderada al 100%)
                      </div>
                    </div>
                    <span style={{
                      padding: '4px 10px',
                      borderRadius: '999px',
                      fontSize: '11.5px',
                      fontWeight: 800,
                      background: activeTeamMember.weightedEvaluation.weightedScore >= 95
                        ? '#DCFCE7'
                        : activeTeamMember.weightedEvaluation.weightedScore >= 80
                          ? '#EFF6FF'
                          : '#FEF3C7',
                      color: activeTeamMember.weightedEvaluation.weightedScore >= 95
                        ? '#15803D'
                        : activeTeamMember.weightedEvaluation.weightedScore >= 80
                          ? '#1D4ED8'
                          : '#B45309',
                    }}>
                      {activeTeamMember.weightedEvaluation.weightedScore} pts · {activeTeamMember.weightedEvaluation.tierLabel}
                    </span>
                  </div>

                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                      <thead>
                        <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', fontSize: '10.5px', color: '#475569', textTransform: 'uppercase' }}>
                          <th style={{ padding: '8px' }}>Indicador Clave (KPI)</th>
                          <th style={{ padding: '8px', textAlign: 'center' }}>Peso</th>
                          <th style={{ padding: '8px', textAlign: 'center' }}>Ejecutado / Meta</th>
                          <th style={{ padding: '8px', textAlign: 'right' }}>Puntos</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(activeTeamMember.weightedEvaluation.kpiBreakdown || []).map((k: any) => (
                          <tr key={k.key} style={{ borderBottom: '1px solid #F1F5F9' }}>
                            <td style={{ padding: '8px' }}>
                              <div style={{ fontWeight: 700, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '2px' }}>
                                <span>{k.label}</span>
                                <KpiHelpTooltip
                                  title={k.label}
                                  sourceText={k.helpSource || `Registros contabilizados en 2026: ${k.actual} ${k.unit}.`}
                                  targetText={k.helpTarget || `Meta anual definida para este perfil: ${k.target} ${k.unit}.`}
                                  formulaText={k.helpFormula || `(${k.actual} ÷ ${k.target}) × ${k.weight} pts = ${k.weightedPoints} pts.`}
                                />
                              </div>
                              <div style={{ marginTop: '4px', height: '5px', width: '100%', background: '#E2E8F0', borderRadius: '999px', overflow: 'hidden' }}>
                                <div
                                  style={{
                                    height: '100%',
                                    width: `${Math.min(100, k.achievementPct)}%`,
                                    background: k.achievementPct >= 95 ? '#09843B' : k.achievementPct >= 75 ? '#2563EB' : '#D97706',
                                  }}
                                />
                              </div>
                            </td>
                            <td style={{ padding: '8px', textAlign: 'center', fontWeight: 800, color: '#475569' }}>
                              {k.weight}%
                            </td>
                            <td style={{ padding: '8px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              <strong style={{ color: '#0F172A' }}>{k.actual}</strong> / {k.target} <span style={{ fontSize: '10.5px', color: '#64748B' }}>{k.unit}</span>
                              <div style={{ fontSize: '10.5px', fontWeight: 700, color: k.achievementPct >= 90 ? '#15803D' : '#64748B' }}>
                                ({k.achievementPct}%)
                              </div>
                            </td>
                            <td style={{ padding: '8px', textAlign: 'right', fontWeight: 900, color: '#1D4ED8' }}>
                              {k.weightedPoints}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTeamMember.sla && (
                <div className="card" style={{ padding: '20px 22px', borderTop: '3px solid #09843B' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap', marginBottom: '12px' }}>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '7px' }}>
                        <Clock size={17} color="#09843B" /> Cumplimiento de Acuerdos de Servicio (SLA Propio)
                      </h4>
                      <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                        Conteo oficial en días hábiles de Colombia (excluye fines de semana y festivos nacionales)
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <span style={{
                        padding: '4px 10px',
                        borderRadius: '999px',
                        fontSize: '11.5px',
                        fontWeight: 800,
                        background: activeTeamMember.sla.compliancePct === null || activeTeamMember.sla.compliancePct >= 90
                          ? '#DCFCE7'
                          : activeTeamMember.sla.compliancePct >= 75
                            ? '#FEF3C7'
                            : '#FEE2E2',
                        color: activeTeamMember.sla.compliancePct === null || activeTeamMember.sla.compliancePct >= 90
                          ? '#15803D'
                          : activeTeamMember.sla.compliancePct >= 75
                            ? '#B45309'
                            : '#DC2626',
                      }}>
                        {activeTeamMember.sla.compliancePct !== null
                          ? `${activeTeamMember.sla.compliancePct}% en SLA (${activeTeamMember.sla.withinSlaCount}/${activeTeamMember.sla.evaluatedCount})`
                          : 'Sin mora registrada · Meta ≥90%'}
                      </span>
                      {activeTeamMember.sla.avgDays !== null && (
                        <div style={{ fontSize: '11px', color: '#475569', marginTop: '3px' }}>
                          Promedio respuesta: <strong>{activeTeamMember.sla.avgDays} días</strong>
                          {activeTeamMember.sla.overdueOpenCount > 0 && (
                            <span style={{ color: '#DC2626', fontWeight: 800 }}> · {activeTeamMember.sla.overdueOpenCount} abiertos fuera de SLA</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                      <thead>
                        <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', fontSize: '10.5px', color: '#475569', textTransform: 'uppercase' }}>
                          <th style={{ padding: '8px' }}>Servicio Institucional</th>
                          <th style={{ padding: '8px', textAlign: 'center' }}>Meta SLA</th>
                          <th style={{ padding: '8px', textAlign: 'center' }}>Mis Casos</th>
                          <th style={{ padding: '8px', textAlign: 'center' }}>Promedio</th>
                          <th style={{ padding: '8px', textAlign: 'right' }}>% SLA</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(activeTeamMember.sla.byService || []).map((s: any) => (
                          <tr key={s.serviceKey} style={{ borderBottom: '1px solid #F1F5F9' }}>
                            <td style={{ padding: '8px', fontWeight: 700, color: '#0F172A' }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                                {s.serviceLabel}
                                <KpiHelpTooltip
                                  title={`SLA — ${s.serviceLabel}`}
                                  sourceText={
                                    s.evaluatedCount > 0
                                      ? `Se evaluaron ${s.evaluatedCount} trámites asignados a ti o a tu facultad: ${s.withinSlaCount} cerrados dentro del plazo (promedio ${s.avgDays ?? 0} días).`
                                      : 'Aún no registras trámites con marcas de inicio/cierre evaluables en este servicio.'
                                  }
                                  targetText={`Plazo máximo institucional: ≤ ${s.maxDays} ${s.unitLabel} (descontando sábados, domingos y festivos de Colombia).`}
                                />
                              </span>
                            </td>
                            <td style={{ padding: '8px', textAlign: 'center', whiteSpace: 'nowrap', color: '#334155', fontWeight: 700 }}>
                              ≤ {s.maxDays} {s.unitLabel}
                            </td>
                            <td style={{ padding: '8px', textAlign: 'center', color: '#475569' }}>
                              {s.evaluatedCount > 0 ? `${s.withinSlaCount}/${s.evaluatedCount}` : '—'}
                            </td>
                            <td style={{ padding: '8px', textAlign: 'center', color: '#475569' }}>
                              {s.avgDays !== null ? `${s.avgDays} d` : '—'}
                            </td>
                            <td style={{ padding: '8px', textAlign: 'right', fontWeight: 800, color: s.compliancePct === null ? '#94A3B8' : s.compliancePct >= 90 ? '#09843B' : '#B45309' }}>
                              {s.compliancePct !== null ? `${s.compliancePct}%` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="card" style={{ padding: '20px 22px' }}>
              <h4 style={{ margin: '0 0 10px', fontSize: '15px', fontWeight: 800 }}>Funciones y Módulos Activos a Cargo</h4>
              <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '13px', color: '#334155', lineHeight: 1.65 }}>
                {(activeTeamMember.responsibilities || []).map((r: string, idx: number) => (
                  <li key={idx}>{r}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* VISTA C: PANEL EJECUTIVO DE FACULTAD / DECANATURA                */}
        {/* ================================================================ */}
        {mode === 'faculty' && activeFaculty && (
          <div style={{ display: 'grid', gap: '20px' }}>
            <div className="card" style={{ padding: '22px 24px', borderLeft: '5px solid #0D9488' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
                <div>
                  <span style={{ fontSize: '11px', fontWeight: 800, color: '#0D9488', textTransform: 'uppercase' }}>
                    Panel Ejecutivo de Unidad Académica Oficial
                  </span>
                  <h3 style={{ margin: '4px 0', fontSize: '23px', fontWeight: 900, color: '#0F172A' }}>
                    {activeFaculty.facultyName}
                  </h3>
                  <div style={{ fontSize: '13px', color: '#475569' }}>
                    Gestor(a) Editorial asignado(a): <strong>{activeFaculty.assignedProfessionalName}</strong> ({activeFaculty.assignedProfessionalEmail})
                  </div>
                </div>

                <div style={{ padding: '12px 16px', borderRadius: '12px', background: '#F0FDFA', border: '1px solid #99F6E4', textAlign: 'right' }}>
                  <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#0F766E', textTransform: 'uppercase' }}>
                    Inversión Acumulada en Docentes
                  </div>
                  <div style={{ fontSize: '22px', fontWeight: 900, color: '#0D9488' }}>
                    {fmtCOP(activeFaculty.totalInvestmentCOP)}
                  </div>
                  <div style={{ fontSize: '11px', color: '#115E59' }}>
                    {activeFaculty.vsFacultyMeanInvestmentPct >= 0 ? `+${activeFaculty.vsFacultyMeanInvestmentPct}%` : `${activeFaculty.vsFacultyMeanInvestmentPct}%`} frente a la media de las 6 facultades
                  </div>
                </div>
              </div>

              {/* Barra de Descarga Oficial en 1 Clic para Decanaturas (Word, PDF, Excel) */}
              <div style={{
                marginTop: '14px',
                paddingTop: '12px',
                borderTop: '1px solid #E2E8F0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
              }}>
                <span style={{ fontSize: '12px', fontWeight: 800, color: '#334155' }}>
                  📥 Descargar Informe Ejecutivo Oficial de {activeFaculty.facultyName} (2026 vs. 2025):
                </span>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {([
                    { fmt: 'docx' as const, label: 'Word Oficial (.docx)', bg: '#EFF6FF', border: '#BFDBFE', color: '#1D4ED8' },
                    { fmt: 'pdf' as const, label: 'PDF Institucional (.pdf)', bg: '#FEF2F2', border: '#FECACA', color: '#B91C1C' },
                    { fmt: 'xlsx' as const, label: 'Excel Ejecutivo (.xlsx)', bg: '#ECFDF5', border: '#A7F3D0', color: '#065F46' },
                  ]).map((btn) => (
                    <button
                      key={btn.fmt}
                      type="button"
                      onClick={async () => {
                        const res = await fetch('/api/executive-intelligence', { cache: 'no-store' });
                        if (!res.ok) return;
                        const intel = await res.json();
                        const fReport =
                          (intel.facultyReports || []).find(
                            (x: any) => x.facultyName.toLowerCase() === activeFaculty.facultyName.toLowerCase()
                          ) || intel.facultyReports?.[0];
                        if (!fReport) return;
                        const mod = await import('@/lib/executiveDocumentsExporter');
                        await mod.exportFacultyExecutiveReport({
                          faculty: fReport,
                          period: 'anual',
                          format: btn.fmt,
                        });
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '6px 12px',
                        borderRadius: '8px',
                        border: `1px solid ${btn.border}`,
                        background: btn.bg,
                        color: btn.color,
                        fontSize: '11.5px',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      <Download size={13} /> {btn.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#ECFDF5' }}><Users size={22} color="#09843B" /></div>
                <div className="stat-info">
                  <h4>Docentes Adscritos</h4>
                  <div className="stat-value">{activeFaculty.docentesCount}</div>
                  <div className="stat-subtitle">{activeFaculty.docentesWithInvestment} con apoyo financiero · {activeFaculty.docentesWithScopusId} con Scopus ID</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#EFF6FF' }}><Receipt size={22} color="#2563EB" /></div>
                <div className="stat-info">
                  <h4>Pagos APC (2025 → 2026)</h4>
                  <div className="stat-value" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {activeFaculty.apc.y2025} → {activeFaculty.apc.y2026}
                    <span style={{ fontSize: '12px', color: activeFaculty.apc.yoyPct >= 0 ? '#15803D' : '#B45309' }}>
                      ({activeFaculty.apc.yoyPct >= 0 ? `+${activeFaculty.apc.yoyPct}%` : `${activeFaculty.apc.yoyPct}%`})
                    </span>
                  </div>
                  <div className="stat-subtitle">{activeFaculty.apc.total} históricos · {activeFaculty.apc.scopusPct}% en Scopus ({activeFaculty.apc.citations} citas)</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#FEF3C7' }}><Languages size={22} color="#D97706" /></div>
                <div className="stat-info">
                  <h4>Traducciones (2025 → 2026)</h4>
                  <div className="stat-value">{activeFaculty.translations.y2025} → {activeFaculty.translations.y2026}</div>
                  <div className="stat-subtitle">{activeFaculty.translations.total} encargos ENAGO ({fmtUSD(activeFaculty.translations.usdTotal)})</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#F3E8FF' }}><FileSearch size={22} color="#7C3AED" /></div>
                <div className="stat-info">
                  <h4>Similitud y Mentorías</h4>
                  <div className="stat-value">{activeFaculty.compilatioCount + activeFaculty.mentoringCount}</div>
                  <div className="stat-subtitle">{activeFaculty.compilatioCount} revisiones Compilatio · {activeFaculty.mentoringCount} mentorías</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#E0F2FE' }}><Award size={22} color="#0284C7" /></div>
                <div className="stat-info">
                  <h4>Jornadas Capacitación</h4>
                  <div className="stat-value">{activeFaculty.jornadas.certified}/{activeFaculty.jornadas.participants}</div>
                  <div className="stat-subtitle">Docentes certificados (≥80% asistencia)</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#FCE7F3' }}><BookOpen size={22} color="#DB2777" /></div>
                <div className="stat-info">
                  <h4>Libros y Capítulos</h4>
                  <div className="stat-value">{activeFaculty.booksFromDocentes}</div>
                  <div className="stat-subtitle">Participaciones editoriales de sus docentes</div>
                </div>
              </div>
            </div>

            {/* Top Docentes of Faculty */}
            <div className="card" style={{ padding: '20px 22px' }}>
              <h4 style={{ margin: '0 0 12px', fontSize: '15.5px', fontWeight: 800 }}>
                🏆 Investigadores con Mayor Producción y Servicios en {activeFaculty.facultyName}
              </h4>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                  <thead>
                    <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', fontSize: '11px', color: '#475569', textTransform: 'uppercase' }}>
                      <th style={{ padding: '9px' }}>Investigador</th>
                      <th style={{ padding: '9px' }}>Cédula</th>
                      <th style={{ padding: '9px', textAlign: 'center' }}>Artículos APC</th>
                      <th style={{ padding: '9px', textAlign: 'center' }}>Traducciones</th>
                      <th style={{ padding: '9px', textAlign: 'center' }}>Libros / Cap.</th>
                      <th style={{ padding: '9px', textAlign: 'right' }}>Inversión Total COP</th>
                      {isSupervisor && <th style={{ padding: '9px', textAlign: 'right' }}>Expediente</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {(activeFaculty.topDocentes || []).map((d: any) => (
                      <tr key={d.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '9px', fontWeight: 700, color: '#0F172A' }}>{d.name}</td>
                        <td style={{ padding: '9px' }}><code>{d.docId || '—'}</code></td>
                        <td style={{ padding: '9px', textAlign: 'center', fontWeight: 700 }}>{d.metrics?.apcCount || 0}</td>
                        <td style={{ padding: '9px', textAlign: 'center', fontWeight: 700 }}>{d.metrics?.translationsCount || 0}</td>
                        <td style={{ padding: '9px', textAlign: 'center', fontWeight: 700 }}>{d.metrics?.booksTotal || 0}</td>
                        <td style={{ padding: '9px', textAlign: 'right', fontWeight: 800, color: '#09843B' }}>
                          {fmtCOP(d.metrics?.totalInvestmentCOP || 0)}
                        </td>
                        {isSupervisor && (
                          <td style={{ padding: '9px', textAlign: 'right' }}>
                            <button
                              type="button"
                              onClick={() => {
                                setMode('docente');
                                setSelectedTargetId(d.docId || d.id);
                              }}
                              style={{ padding: '4px 9px', borderRadius: '6px', border: '1px solid #CBD5E1', background: 'white', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                            >
                              Ver Panel →
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function MiPanelPage() {
  return (
    <Suspense fallback={<div className="page-content">Cargando panel...</div>}>
      <MiPanelInner />
    </Suspense>
  );
}
