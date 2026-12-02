'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { readInstantClientCache, writeInstantClientCache, invalidateInstantClientCache } from '@/lib/clientFastCache';
import Link from 'next/link';
import { exportTeamPerformanceToExcel } from '@/lib/teamPerformanceExcel';
import TeamSlaAndGoalsTab from '@/components/TeamSlaAndGoalsTab';
import KpiHelpTooltip from '@/components/KpiHelpTooltip';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Legend,
  Cell,
} from 'recharts';
import {
  Users,
  TrendingUp,
  Award,
  BookOpen,
  Handshake,
  FileSearch,
  Languages,
  Receipt,
  Download,
  Search,
  Shield,
  KeyRound,
  ExternalLink,
  X,
  Check,
  Building2,
  ClipboardList,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  Eye,
} from 'lucide-react';

type ActiveTab = 'rendimiento' | 'metas_sla' | 'facultades' | 'organigrama' | 'credenciales';
type CohortFilter = 'operativo' | 'coeditores' | 'liderazgo' | 'directivos' | 'editores_jefe' | 'apoyo_aliado' | 'todos';

const copShort = (n: number) => {
  if (!n) return '$0';
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  return `$${Math.round(n / 1_000)}K`;
};

function DeltaPill({ pct, suffix = '%' }: { pct: number | null | undefined; suffix?: string }) {
  if (pct === null || pct === undefined || Number.isNaN(pct)) {
    return <span style={{ fontSize: '11px', color: '#94A3B8' }}>—</span>;
  }
  const pos = pct > 0;
  const zero = pct === 0;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '2px',
        padding: '2px 8px',
        borderRadius: '999px',
        fontSize: '11px',
        fontWeight: 700,
        background: zero ? '#F1F5F9' : pos ? '#DCFCE7' : '#FEF3C7',
        color: zero ? '#475569' : pos ? '#15803D' : '#B45309',
      }}
    >
      {!zero && (pos ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />)}
      {pos ? `+${pct}${suffix}` : `${pct}${suffix}`}
    </span>
  );
}

export default function TeamPerformancePage() {
  const { hasAccess, profile } = useAuth();
  const isAdmin = profile?.role === 'admin';

  const cacheKey = `team-360:main:${profile?.id || 'anon'}`;
  const [data, setData] = useState<any>(() => readInstantClientCache(cacheKey));
  const [loading, setLoading] = useState<boolean>(() => !readInstantClientCache(cacheKey));
  const [activeTab, setActiveTab] = useState<ActiveTab>('rendimiento');
  const [cohortFilter, setCohortFilter] = useState<CohortFilter>('operativo');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMember, setSelectedMember] = useState<any | null>(null);

  // Credentials tab state
  const [docenteCredSearch, setDocenteCredSearch] = useState('');
  const [editingCedulaId, setEditingCedulaId] = useState<string | null>(null);
  const [cedulaDraft, setCedulaDraft] = useState('');
  const [applyPwdDraft, setApplyPwdDraft] = useState(true);
  const [savingCred, setSavingCred] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadData = useCallback(async (forceRefresh = false) => {
    const cached = !forceRefresh ? readInstantClientCache(cacheKey) : null;
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch(`/api/team-360${forceRefresh ? '?refresh=1' : ''}`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        writeInstantClientCache(cacheKey, json);
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [cacheKey]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const activeMembers = useMemo(() => {
    if (!data?.teamMembers) return [];
    return (data.teamMembers as any[]).filter(m => m.active);
  }, [data]);

  const filteredTableMembers = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return activeMembers.filter(m => {
      if (cohortFilter === 'operativo' && m.groupKind !== 'equipo_operativo') return false;
      if (cohortFilter === 'coeditores' && m.benchmarkCohort !== 'coeditor_gestor') return false;
      if (cohortFilter === 'liderazgo' && m.groupKind !== 'liderazgo_publicaciones') return false;
      if (cohortFilter === 'directivos' && m.groupKind !== 'directivo_institucional') return false;
      if (cohortFilter === 'editores_jefe' && m.groupKind !== 'editor_jefe_revista') return false;
      if (cohortFilter === 'apoyo_aliado' && m.groupKind !== 'apoyo_aliado') return false;
      if (q) {
        const hay = `${m.canonicalName} ${m.positionTitle} ${m.assignedFaculty || ''} ${m.journalInfo?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeMembers, cohortFilter, searchTerm]);

  const operationalChartData = useMemo(() => {
    return activeMembers
      .filter(m => m.groupKind === 'equipo_operativo')
      .sort((a, b) => b.workload.operational2026 - a.workload.operational2026)
      .map(m => ({
        name: m.shortName,
        carga2026: m.workload.operational2026,
        mentorias: m.mentoring.y2026,
        compilatio: m.compilatio.y2026,
        apcTrad:
          (m.assignedFaculty ? Math.max(m.translationsDirect.y2026, m.translationsFaculty.y2026) : m.translationsDirect.y2026) +
          (m.assignedFaculty ? m.apc.y2026 : 0),
        index: m.benchmark.performanceIndex,
      }));
  }, [activeMembers]);

  const yoyChartData = useMemo(() => {
    return activeMembers
      .filter(m => m.benchmarkCohort === 'coeditor_gestor')
      .map(m => ({
        name: m.shortName.split(' ').slice(0, 2).join(' '),
        facultad: m.assignedFaculty,
        y2025: m.workload.comparable2025,
        y2026: m.workload.comparable2026,
      }));
  }, [activeMembers]);

  const handleSaveMemberCedula = async (memberId: string) => {
    if (!cedulaDraft.replace(/\D/g, '')) return;
    setSavingCred(true);
    try {
      const res = await fetch('/api/team-360', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_member_cedula',
          memberId,
          cedula: cedulaDraft.replace(/\D/g, ''),
          applyAsPassword: applyPwdDraft,
        }),
      });
      if (res.ok) {
        invalidateInstantClientCache('team-360');
        setToast('Cédula actualizada y sincronizada para acceso.');
        setEditingCedulaId(null);
        setCedulaDraft('');
        await loadData(true);
      }
    } finally {
      setSavingCred(false);
    }
  };

  if (!hasAccess('team')) {
    return (
      <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '40px' }}>
        <div>
          <Shield size={48} color="var(--gray-400)" style={{ margin: '0 auto 16px' }} />
          <h2 style={{ fontSize: '20px', color: 'var(--gray-800)', fontWeight: 700 }}>Acceso Restringido</h2>
          <p style={{ color: 'var(--gray-500)', marginTop: '8px' }}>No tienes permisos para consultar el rendimiento consolidado del equipo.</p>
        </div>
      </div>
    );
  }

  if (loading || !data) {
    return (
      <div className="page-content" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div style={{ textAlign: 'center', color: 'var(--gray-500)' }}>
          <RefreshCw size={32} color="var(--primary)" style={{ margin: '0 auto 12px', animation: 'spin 1s linear infinite' }} />
          <div style={{ fontWeight: 700, color: 'var(--gray-800)' }}>Consolidando métricas 360° del Equipo Editorial...</div>
          <div style={{ fontSize: '12.5px', marginTop: '4px' }}>Cruzando Mentorías, Revistas OJS, Similitud Compilatio, Traducciones ENAGO y Pagos APC</div>
        </div>
      </div>
    );
  }

  const gm = data.groupMeans;
  const yoy = data.departmentYoY;
  const apcYoyPct = yoy.apc2025 ? Math.round(((yoy.apc2026 - yoy.apc2025) / yoy.apc2025) * 1000) / 10 : 0;
  const trYoyPct = yoy.translations2025 ? Math.round(((yoy.translations2026 - yoy.translations2025) / yoy.translations2025) * 1000) / 10 : 0;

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
          <Users size={265} />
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
            <Users size={14} /> EVALUACIÓN DE DESEMPEÑO Y SLA · DEPARTAMENTO DE PUBLICACIONES
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            Equipo de Publicaciones — Rendimiento 360°
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            Trazabilidad nominal ponderada del equipo editorial, coeditores de revistas, Juan Fernando Piñerez y Sharon Benítez frente a la media grupal y al año anterior ({data.currentYear} vs. {data.prevYear}).
          </p>
        </div>

        {/* Tarjeta Jefatura del Equipo */}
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
            JN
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
                DIRECCIÓN GENERAL
              </span>
            </div>
            <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#FFFFFF' }}>
              Jorge Armando Navarro Beltrán
            </div>
            <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.86)' }}>
              Jefe del Departamento de Publicaciones
            </div>
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.72)', marginTop: '2px' }}>
              {gm.operationalTeamSize} profesionales operativos · 6 facultades
            </div>
          </div>
        </div>
      </div>

      {/* ─── PESTAÑAS SEGMENTADAS + ACCIONES OPERATIVAS ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginBottom: '18px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
          {[
            { id: 'rendimiento', label: 'Rendimiento & SLA', icon: TrendingUp },
            { id: 'metas_sla', label: 'Metas & Políticas SLA', icon: ClipboardList },
            { id: 'facultades', label: 'Por Facultad (6)', icon: Building2 },
            { id: 'organigrama', label: 'Directorio & Revistas', icon: Users },
            ...(isAdmin ? [{ id: 'credenciales', label: 'Credenciales Cédula', icon: KeyRound }] : []),
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as ActiveTab)}
                style={{
                  padding: '8.5px 14px',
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

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <Link
            href="/mi-panel"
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
              textDecoration: 'none',
            }}
          >
            <Eye size={15} color="#09843B" /> Simulador Paneles 360°
          </Link>
          <button
            type="button"
            onClick={() => exportTeamPerformanceToExcel(data)}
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
            <Download size={15} /> Exportar Informe Excel
          </button>
        </div>
      </div>

      {/* ─── FRANJA EJECUTIVA DE 6 KPIs DEL EQUIPO EDITORIAL (REACTIVOS A FILTRO DE COHORTE Y BÚSQUEDA) ─── */}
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
        {(() => {
          const isTeamFiltered = Boolean(searchTerm.trim() || cohortFilter !== 'operativo');
          const nMembers = filteredTableMembers.length;
          const sumWorkload = filteredTableMembers.reduce((s, m) => s + (m.workload?.operational2026 || 0), 0);
          const avgWorkload = nMembers > 0 ? Number((sumWorkload / nMembers).toFixed(1)) : 0;
          const sumMent = filteredTableMembers.reduce((s, m) => s + (m.mentoring?.y2026 || 0), 0);
          const sumComp = filteredTableMembers.reduce((s, m) => s + (m.compilatio?.y2026 || 0), 0);
          const sumApc26 = filteredTableMembers.reduce((s, m) => s + (m.apc?.y2026 || 0), 0);
          const sumApc25 = filteredTableMembers.reduce((s, m) => s + (m.apc?.y2025 || 0), 0);
          const sumTr26 = filteredTableMembers.reduce(
            (s, m) => s + (m.assignedFaculty ? Math.max(m.translationsDirect?.y2026 || 0, m.translationsFaculty?.y2026 || 0) : (m.translationsDirect?.y2026 || 0)),
            0
          );
          const sumTr25 = filteredTableMembers.reduce(
            (s, m) => s + (m.assignedFaculty ? Math.max(m.translationsDirect?.y2025 || 0, m.translationsFaculty?.y2025 || 0) : (m.translationsDirect?.y2025 || 0)),
            0
          );
          const sumOjs = filteredTableMembers.reduce((s, m) => s + (m.journalOjs?.y2026 || 0), 0);

          const dispAvgWorkload = isTeamFiltered ? avgWorkload : gm.operationalWorkload2026;
          const dispMent = isTeamFiltered ? sumMent : yoy.mentoring2026;
          const dispComp = isTeamFiltered ? sumComp : yoy.compilatio2026;
          const dispApc26 = isTeamFiltered ? sumApc26 : yoy.apc2026;
          const dispApc25 = isTeamFiltered ? sumApc25 : yoy.apc2025;
          const dispTr26 = isTeamFiltered ? sumTr26 : yoy.translations2026;
          const dispTr25 = isTeamFiltered ? sumTr25 : yoy.translations2025;
          const dispOjs = isTeamFiltered ? sumOjs : yoy.ojsArticles2026;
          const dispApcDelta = dispApc25 ? Math.round(((dispApc26 - dispApc25) / dispApc25) * 1000) / 10 : 0;
          const dispTrDelta = dispTr25 ? Math.round(((dispTr26 - dispTr25) / dispTr25) * 1000) / 10 : 0;

          return (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '13px' }}>
              <div style={{ padding: '14px 15px', background: '#F8FAFC', borderRadius: '12px', borderLeft: '4px solid #0F172A' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  {isTeamFiltered ? 'Media Selección' : 'Media Grupal (2026)'}
                </div>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#0F172A', marginTop: '4px', lineHeight: 1.1 }}>
                  {dispAvgWorkload}{' '}
                  <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#64748B' }}>gestiones</span>
                </div>
                <div style={{ fontSize: '11px', color: '#475569', marginTop: '5px', fontWeight: 600 }}>
                  {isTeamFiltered ? `${nMembers} integrantes filtrados` : `Sobre ${gm.operationalTeamSize} profesionales operativos`}
                </div>
              </div>

              <div style={{ padding: '14px 15px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  Mentorías Ejecutadas
                </div>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#09843B', marginTop: '4px', lineHeight: 1.1 }}>
                  {dispMent}
                </div>
                <div style={{ fontSize: '11px', color: '#166534', marginTop: '5px', fontWeight: 600 }}>
                  {isTeamFiltered ? `Media filtro: ${nMembers ? (dispMent / nMembers).toFixed(1) : 0}` : `Media equipo: ${gm.mentoring2026} por integrante`}
                </div>
              </div>

              <div style={{ padding: '14px 15px', background: '#EEF2FF', borderRadius: '12px', borderLeft: '4px solid #4F46E5' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  Similitud Compilatio
                </div>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#4338CA', marginTop: '4px', lineHeight: 1.1 }}>
                  {dispComp}
                </div>
                <div style={{ fontSize: '11px', color: '#4338CA', marginTop: '5px', fontWeight: 600 }}>
                  {isTeamFiltered ? 'Revisiones atribuidas al filtro' : `Media: ${gm.compilatio2026} · Líder: Juan F. Piñerez`}
                </div>
              </div>

              <div style={{ padding: '14px 15px', background: '#ECFEFF', borderRadius: '12px', borderLeft: '4px solid #0891B2' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  Pagos APC (2026 vs 25)
                </div>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#0E7490', marginTop: '4px', lineHeight: 1.1, display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {dispApc26} <DeltaPill pct={dispApcDelta} />
                </div>
                <div style={{ fontSize: '11px', color: '#155E75', marginTop: '5px', fontWeight: 600 }}>
                  {isTeamFiltered ? `2025 en selección: ${dispApc25} art.` : `2025: ${yoy.apc2025} art. (${copShort(yoy.apcCop2025)})`}
                </div>
              </div>

              <div style={{ padding: '14px 15px', background: '#FFFBEB', borderRadius: '12px', borderLeft: '4px solid #D97706' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#92400E', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  Traducciones ENAGO
                </div>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#B45309', marginTop: '4px', lineHeight: 1.1, display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {dispTr26} <DeltaPill pct={dispTrDelta} />
                </div>
                <div style={{ fontSize: '11px', color: '#92400E', marginTop: '5px', fontWeight: 600 }}>
                  {isTeamFiltered ? `2025 en selección: ${dispTr25} encargos` : `2025: ${yoy.translations2025} encargos · 246 hist.`}
                </div>
              </div>

              <div style={{ padding: '14px 15px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  Revistas OJS & Avales
                </div>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#C2410C', marginTop: '4px', lineHeight: 1.1 }}>
                  {dispOjs}{' '}
                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#9A3412' }}>art. OJS</span>
                </div>
                <div style={{ fontSize: '11px', color: '#9A3412', marginTop: '5px', fontWeight: 600 }}>
                  {yoy.certificates2026} certificados/avales en 2026
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      <div>
        {toast && (
          <div style={{
            marginBottom: '16px', padding: '12px 16px', borderRadius: '10px',
            background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46',
            fontSize: '13px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px',
          }}>
            <Check size={16} /> {toast}
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 1: RENDIMIENTO VS MEDIA GRUPAL Y AÑO ANTERIOR                */}
        {/* ================================================================ */}
        {activeTab === 'rendimiento' && (
          <div style={{ display: 'grid', gap: '20px' }}>

            {/* Row of 2 Benchmark Charts */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(440px, 1fr))', gap: '18px' }}>
              <div className="card" style={{ padding: '20px 22px' }}>
                <h3 style={{ margin: '0 0 4px', fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                  Carga Operativa Integral 2026 vs. Media Grupal del Equipo
                </h3>
                <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#64748B' }}>
                  Suma de Mentorías + Revisiones Compilatio + Traducciones + APC Facultad + Planificador (Línea roja = Media Grupal: <strong>{gm.operationalWorkload2026}</strong>)
                </p>
                <div style={{ width: '100%', height: 310 }}>
                  <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                    <BarChart data={operationalChartData} layout="vertical" margin={{ left: 10, right: 32, top: 6, bottom: 6 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" horizontal={false} />
                      <XAxis type="number" fontSize={11} />
                      <YAxis type="category" dataKey="name" width={165} fontSize={11.5} />
                      <Tooltip
                        formatter={(val: any, name: any) => [
                          val,
                          name === 'carga2026' ? 'Total Gestiones 2026' : name,
                        ]}
                      />
                      <ReferenceLine
                        x={gm.operationalWorkload2026}
                        stroke="#DC2626"
                        strokeDasharray="4 4"
                        strokeWidth={2}
                        label={{ value: `Media (${gm.operationalWorkload2026})`, position: 'top', fill: '#DC2626', fontSize: 11, fontWeight: 700 }}
                      />
                      <Bar dataKey="carga2026" name="carga2026" radius={[0, 6, 6, 0]}>
                        {operationalChartData.map((entry, idx) => (
                          <Cell
                            key={idx}
                            fill={entry.carga2026 >= gm.operationalWorkload2026 ? '#09843B' : '#3B82F6'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card" style={{ padding: '20px 22px' }}>
                <h3 style={{ margin: '0 0 4px', fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                  Comparativo Interanual 2025 vs. 2026 por Coeditor / Gestor de Facultad
                </h3>
                <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#64748B' }}>
                  Evolución de servicios comparables con serie histórica (Pagos APC + Traducciones ENAGO + Expedientes por Facultad asignada)
                </p>
                <div style={{ width: '100%', height: 310 }}>
                  <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                    <BarChart data={yoyChartData} margin={{ left: 0, right: 16, top: 10, bottom: 6 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                      <XAxis dataKey="name" fontSize={11.5} />
                      <YAxis fontSize={11} allowDecimals={false} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="y2025" name="Año 2025" fill="#94A3B8" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="y2026" name="Año 2026" fill="#09843B" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Master Comparison Table */}
            <div className="card" style={{ padding: '20px 22px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '16px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                    Matriz Maestra de Rendimiento Individual, Coeditores, Juan Fernando y Sharon
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748B' }}>
                    Haz clic en cualquier integrante para abrir su radiografía completa y comparativo detallado contra la media del equipo.
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <div style={{ position: 'relative', minWidth: '220px' }}>
                    <Search size={15} color="#64748B" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      placeholder="Buscar persona, revista o facultad..."
                      style={{
                        width: '100%', padding: '8px 12px 8px 32px', borderRadius: '9px',
                        border: '1px solid #CBD5E1', fontSize: '12.5px',
                      }}
                    />
                  </div>
                  <select
                    value={cohortFilter}
                    onChange={e => setCohortFilter(e.target.value as CohortFilter)}
                    style={{
                      padding: '8px 12px', borderRadius: '9px', border: '1px solid #CBD5E1',
                      fontSize: '12.5px', fontWeight: 700, color: '#0F172A', background: 'white',
                    }}
                  >
                    <option value="operativo">Núcleo Operativo ({activeMembers.filter(m => m.groupKind === 'equipo_operativo').length}: Coeditores + Juan F. + Sharon)</option>
                    <option value="coeditores">Solo Coeditores / Gestores de Facultad ({activeMembers.filter(m => m.benchmarkCohort === 'coeditor_gestor').length})</option>
                    <option value="liderazgo">Jefatura, Proyectos y Firmas ({activeMembers.filter(m => m.groupKind === 'liderazgo_publicaciones').length})</option>
                    <option value="directivos">Directivos Institucionales ({activeMembers.filter(m => m.groupKind === 'directivo_institucional').length})</option>
                    <option value="editores_jefe">Editores en Jefe de Revistas ({activeMembers.filter(m => m.groupKind === 'editor_jefe_revista').length})</option>
                    <option value="apoyo_aliado">Aliados Metri-K y Biblioteca ({activeMembers.filter(m => m.groupKind === 'apoyo_aliado').length})</option>
                    <option value="todos">Todo el Equipo, Directivos y Aliados ({activeMembers.length})</option>
                  </select>
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                  <thead>
                    <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', fontSize: '11px', color: '#475569', textTransform: 'uppercase' }}>
                      <th style={{ padding: '11px 10px' }}>Integrante / Rol</th>
                      <th style={{ padding: '11px 10px' }}>Revista a Cargo</th>
                      <th style={{ padding: '11px 10px' }}>Facultad Asignada</th>
                      <th style={{ padding: '11px 10px', textAlign: 'center' }}>Mentorías 2026</th>
                      <th style={{ padding: '11px 10px', textAlign: 'center' }}>Similitud Compilatio</th>
                      <th style={{ padding: '11px 10px', textAlign: 'center' }}>Traducciones (Dir / Fac)</th>
                      <th style={{ padding: '11px 10px', textAlign: 'center' }}>Pagos APC (2025→2026)</th>
                      <th style={{ padding: '11px 10px', textAlign: 'center' }}>Cumplimiento SLA</th>
                      <th style={{ padding: '11px 10px', textAlign: 'center' }}>Evaluación Ponderada Rol</th>
                      <th style={{ padding: '11px 10px', textAlign: 'center' }}>Índice vs. Media</th>
                      <th style={{ padding: '11px 10px', textAlign: 'center' }}>2026 vs. 2025</th>
                      <th style={{ padding: '11px 10px', textAlign: 'right' }}>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTableMembers.map(m => {
                      const idx = m.benchmark.performanceIndex;
                      const isOp = m.benchmark.isOperationalCohort;
                      return (
                        <tr
                          key={m.id}
                          onClick={() => setSelectedMember(m)}
                          style={{ borderBottom: '1px solid #F1F5F9', cursor: 'pointer', transition: 'background 0.12s' }}
                          onMouseEnter={e => (e.currentTarget.style.background = '#F8FAFC')}
                          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                        >
                          <td style={{ padding: '11px 10px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              {m.avatarUrl ? (
                                <img
                                  src={m.avatarUrl}
                                  alt={m.canonicalName}
                                  style={{ width: '34px', height: '34px', borderRadius: '10px', objectFit: 'cover', border: '1.5px solid #09843B', flexShrink: 0 }}
                                />
                              ) : (
                                <div
                                  style={{
                                    width: '34px',
                                    height: '34px',
                                    borderRadius: '10px',
                                    background: 'linear-gradient(135deg, #04391B 0%, #09843B 100%)',
                                    color: 'white',
                                    fontSize: '11.5px',
                                    fontWeight: 800,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                  }}
                                >
                                  {String(m.canonicalName || 'US')
                                    .split(/\s+/)
                                    .filter(Boolean)
                                    .slice(0, 2)
                                    .map((w: string) => w[0]?.toUpperCase() || '')
                                    .join('')}
                                </div>
                              )}
                              <div>
                                <div style={{ fontWeight: 800, color: '#0F172A' }}>{m.canonicalName}</div>
                                <div style={{ fontSize: '11px', color: '#64748B' }}>{m.positionTitle}</div>
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '11px 10px' }}>
                            {m.journalInfo ? (
                              <div>
                                <div style={{ fontWeight: 700, color: '#09843B' }}>{m.journalInfo.name}</div>
                                <div style={{ fontSize: '11px', color: '#64748B' }}>
                                  {m.journalInfo.scopusQuartile || 'Indexada'} · h={m.journalInfo.hIndex} · {m.journalInfo.articles2026} art. 2026
                                </div>
                              </div>
                            ) : (
                              <span style={{ color: '#94A3B8', fontSize: '11.5px' }}>Apoyo / Gestión Transversal</span>
                            )}
                          </td>
                          <td style={{ padding: '11px 10px' }}>
                            {m.assignedFaculty ? (
                              <span style={{ fontWeight: 600, color: '#1E293B' }}>{m.assignedFaculty}</span>
                            ) : (
                              <span style={{ fontSize: '11.5px', color: '#64748B' }}>Multifacultad / Institucional</span>
                            )}
                          </td>
                          <td style={{ padding: '11px 10px', textAlign: 'center' }}>
                            <div style={{ fontWeight: 800, fontSize: '13.5px', color: '#1E40AF' }}>{m.mentoring.y2026}</div>
                            <div style={{ fontSize: '10.5px', color: '#64748B' }}>
                              {m.mentoring.completed} comp. {isOp && `(${m.benchmark.mentoringVsMeanPct >= 0 ? '+' : ''}${m.benchmark.mentoringVsMeanPct}%)`}
                            </div>
                          </td>
                          <td style={{ padding: '11px 10px', textAlign: 'center' }}>
                            <div style={{ fontWeight: 800, fontSize: '13.5px', color: '#6D28D9' }}>{m.compilatio.y2026}</div>
                            <div style={{ fontSize: '10.5px', color: '#64748B' }}>
                              {m.compilatio.total > 0 ? `${m.compilatio.approvedLe20} ≤20%` : '—'}
                            </div>
                          </td>
                          <td style={{ padding: '11px 10px', textAlign: 'center' }}>
                            <div style={{ fontWeight: 700, color: '#0F172A' }}>
                              {m.translationsDirect.total} hist. <span style={{ color: '#0284C7' }}>({m.translationsDirect.y2026} dir.)</span>
                            </div>
                            {m.assignedFaculty && (
                              <div style={{ fontSize: '10.5px', color: '#64748B' }}>
                                Fac: {m.translationsFaculty.y2025} → <strong>{m.translationsFaculty.y2026}</strong>
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '11px 10px', textAlign: 'center' }}>
                            {m.apc.total > 0 ? (
                              <div>
                                <div style={{ fontWeight: 800, color: '#0F172A' }}>
                                  {m.apc.y2025} → <span style={{ color: '#09843B' }}>{m.apc.y2026}</span>
                                </div>
                                <div style={{ fontSize: '10.5px', color: '#64748B' }}>{m.apc.total} hist. ({copShort(m.apc.copTotal)})</div>
                              </div>
                            ) : (
                              <span style={{ color: '#94A3B8' }}>—</span>
                            )}
                          </td>
                          <td style={{ padding: '11px 10px', textAlign: 'center' }}>
                            {m.sla?.compliancePct != null ? (
                              <div>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    padding: '2px 8px',
                                    borderRadius: '999px',
                                    fontSize: '11.5px',
                                    fontWeight: 800,
                                    background: m.sla.compliancePct >= 90 ? '#DCFCE7' : m.sla.compliancePct >= 75 ? '#FEF3C7' : '#FEE2E2',
                                    color: m.sla.compliancePct >= 90 ? '#15803D' : m.sla.compliancePct >= 75 ? '#B45309' : '#991B1B',
                                  }}
                                >
                                  {m.sla.compliancePct}% SLA
                                </span>
                                <div style={{ fontSize: '10px', color: '#64748B', marginTop: '2px' }}>
                                  Prom: {m.sla.avgDays} d ({m.sla.evaluatedCount} casos)
                                </div>
                              </div>
                            ) : (
                              <span style={{ color: '#94A3B8', fontSize: '11px' }}>—</span>
                            )}
                          </td>
                          <td style={{ padding: '11px 10px', textAlign: 'center' }}>
                            {m.weightedEvaluation ? (
                              <div>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    padding: '3px 9px',
                                    borderRadius: '999px',
                                    fontSize: '11.5px',
                                    fontWeight: 800,
                                    background: m.weightedEvaluation.weightedScore >= 95 ? '#DCFCE7' : m.weightedEvaluation.weightedScore >= 75 ? '#EFF6FF' : '#FEF3C7',
                                    color: m.weightedEvaluation.weightedScore >= 95 ? '#15803D' : m.weightedEvaluation.weightedScore >= 75 ? '#1D4ED8' : '#B45309',
                                  }}
                                >
                                  {m.weightedEvaluation.weightedScore} pts
                                </span>
                                <div style={{ fontSize: '10px', color: '#64748B', marginTop: '2px' }}>
                                  {m.weightedEvaluation.tierLabel}
                                </div>
                              </div>
                            ) : (
                              <span style={{ fontSize: '11px', color: '#94A3B8' }}>—</span>
                            )}
                          </td>
                          <td style={{ padding: '11px 10px', textAlign: 'center' }}>
                            {isOp ? (
                              <div>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    padding: '3px 9px',
                                    borderRadius: '999px',
                                    fontSize: '11.5px',
                                    fontWeight: 800,
                                    background: idx >= 110 ? '#DCFCE7' : idx >= 85 ? '#DBEAFE' : '#FEF3C7',
                                    color: idx >= 110 ? '#15803D' : idx >= 85 ? '#1D4ED8' : '#B45309',
                                  }}
                                >
                                  {idx} pts ({m.benchmark.diffVsGroupMeanPct >= 0 ? `+${m.benchmark.diffVsGroupMeanPct}%` : `${m.benchmark.diffVsGroupMeanPct}%`})
                                </span>
                                <div style={{ fontSize: '10px', color: '#64748B', marginTop: '2px' }}>
                                  {m.workload.operational2026} vs media {gm.operationalWorkload2026}
                                </div>
                              </div>
                            ) : (
                              <span style={{ fontSize: '11px', color: '#64748B' }}>
                                {m.groupKind === 'apoyo_aliado'
                                  ? 'Apoyo Aliado (Metri-K / Biblio.)'
                                  : m.groupKind === 'editor_jefe_revista'
                                    ? 'Editor(a) en Jefe'
                                    : 'Rol Directivo/Coord.'}
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '11px 10px', textAlign: 'center' }}>
                            {m.workload.comparable2025 > 0 || m.workload.comparable2026 > 0 ? (
                              <div>
                                <DeltaPill pct={m.workload.comparableYoyPct} />
                                <div style={{ fontSize: '10px', color: '#64748B', marginTop: '2px' }}>
                                  {m.workload.comparable2025} (2025) → {m.workload.comparable2026} (2026)
                                </div>
                              </div>
                            ) : (
                              <span style={{ fontSize: '11px', color: '#64748B' }}>Base 2026 activa</span>
                            )}
                          </td>
                          <td style={{ padding: '11px 10px', textAlign: 'right' }} onClick={e => e.stopPropagation()}>
                            <div style={{ display: 'inline-flex', gap: '6px' }}>
                              <button
                                type="button"
                                onClick={() => setSelectedMember(m)}
                                style={{
                                  padding: '5px 10px', borderRadius: '7px', border: '1px solid #CBD5E1',
                                  background: 'white', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer',
                                }}
                              >
                                Ficha
                              </button>
                              <Link
                                href={`/mi-panel?viewType=team&id=${encodeURIComponent(m.id)}`}
                                style={{
                                  padding: '5px 10px', borderRadius: '7px', background: '#ECFDF5',
                                  border: '1px solid #A7F3D0', color: '#065F46', fontSize: '11.5px',
                                  fontWeight: 700, textDecoration: 'none',
                                }}
                              >
                                Panel ↗
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 2: COMPARATIVO DE LAS 6 FACULTADES OFICIALES                 */}
        {/* ================================================================ */}
        {activeTab === 'facultades' && (
          <div className="card" style={{ padding: '22px' }}>
            <div style={{ marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '16.5px', fontWeight: 800, color: '#0F172A' }}>
                Rendimiento Consolidado de las 6 Unidades Académicas Oficiales y Gestor Asignado
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#64748B' }}>
                Comparativo de inversión acumulada, indexación Scopus, servicios 2026 vs. 2025 y desviación frente al promedio de las 6 facultades.
              </p>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', fontSize: '11px', color: '#475569', textTransform: 'uppercase' }}>
                    <th style={{ padding: '11px 10px' }}>Facultad / Departamento Oficial</th>
                    <th style={{ padding: '11px 10px' }}>Gestor(a) Publicaciones</th>
                    <th style={{ padding: '11px 10px', textAlign: 'center' }}>Docentes</th>
                    <th style={{ padding: '11px 10px', textAlign: 'right' }}>Inversión Total</th>
                    <th style={{ padding: '11px 10px', textAlign: 'center' }}>Vs. Media Fac.</th>
                    <th style={{ padding: '11px 10px', textAlign: 'center' }}>APC (2025→2026)</th>
                    <th style={{ padding: '11px 10px', textAlign: 'center' }}>En Scopus</th>
                    <th style={{ padding: '11px 10px', textAlign: 'center' }}>Traducciones (25→26)</th>
                    <th style={{ padding: '11px 10px', textAlign: 'center' }}>Mentorías / Compilatio</th>
                    <th style={{ padding: '11px 10px', textAlign: 'right' }}>Panel Decanatura</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.faculties360 as any[]).map(f => (
                    <tr key={f.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '12px 10px', fontWeight: 800, color: '#0F172A' }}>{f.facultyName}</td>
                      <td style={{ padding: '12px 10px' }}>
                        <div style={{ fontWeight: 700, color: '#1E293B' }}>{f.assignedProfessionalName}</div>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>{f.assignedProfessionalEmail}</div>
                      </td>
                      <td style={{ padding: '12px 10px', textAlign: 'center' }}>
                        <strong>{f.docentesCount}</strong>
                        <div style={{ fontSize: '10.5px', color: '#64748B' }}>{f.docentesWithInvestment} financiados</div>
                      </td>
                      <td style={{ padding: '12px 10px', textAlign: 'right', fontWeight: 800, color: '#09843B' }}>
                        {copShort(f.totalInvestmentCOP)}
                      </td>
                      <td style={{ padding: '12px 10px', textAlign: 'center' }}>
                        <DeltaPill pct={f.vsFacultyMeanInvestmentPct} />
                      </td>
                      <td style={{ padding: '12px 10px', textAlign: 'center' }}>
                        <div style={{ fontWeight: 800 }}>{f.apc.y2025} → {f.apc.y2026}</div>
                        <DeltaPill pct={f.apc.yoyPct} />
                      </td>
                      <td style={{ padding: '12px 10px', textAlign: 'center' }}>
                        <strong>{f.apc.scopusPct}%</strong>
                        <div style={{ fontSize: '10.5px', color: '#64748B' }}>{f.apc.citations} citas</div>
                      </td>
                      <td style={{ padding: '12px 10px', textAlign: 'center' }}>
                        <div style={{ fontWeight: 700 }}>{f.translations.y2025} → {f.translations.y2026}</div>
                        <div style={{ fontSize: '10.5px', color: '#64748B' }}>{f.translations.total} hist.</div>
                      </td>
                      <td style={{ padding: '12px 10px', textAlign: 'center' }}>
                        <span style={{ fontWeight: 700 }}>{f.mentoringCount}</span> ment. · <span style={{ fontWeight: 700 }}>{f.compilatioCount}</span> sim.
                      </td>
                      <td style={{ padding: '12px 10px', textAlign: 'right' }}>
                        <Link
                          href={`/mi-panel?viewType=faculty&id=${encodeURIComponent(f.id)}`}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: '4px',
                            padding: '6px 11px', borderRadius: '8px', background: '#0F172A',
                            color: 'white', fontSize: '11.5px', fontWeight: 700, textDecoration: 'none',
                          }}
                        >
                          Ver Panel Facultad <ExternalLink size={12} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 3: DIRECTORIO ORGÁNICO Y REVISTAS                            */}
        {/* ================================================================ */}
        {activeTab === 'organigrama' && (
          <div style={{ display: 'grid', gap: '24px' }}>
            {[
              { title: 'Jefatura, Coordinación de Proyectos y Firmas', kind: 'liderazgo_publicaciones' },
              { title: 'Equipo Operativo: Coeditores de Revistas, Gestores por Facultad, Juan Fernando y Sharon', kind: 'equipo_operativo' },
              { title: 'Editores en Jefe de las 5 Revistas Científicas Institucionales', kind: 'editor_jefe_revista' },
              { title: 'Vicerrectoría y Dirección de Investigación', kind: 'directivo_institucional' },
              { title: 'Equipo Aliado Transversal: Metri-K (Vicerrectoría) y Biblioteca', kind: 'apoyo_aliado' },
            ].map(sec => {
              const list = activeMembers.filter(m => m.groupKind === sec.kind);
              return (
                <div key={sec.kind}>
                  <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A', marginBottom: '12px', paddingBottom: '6px', borderBottom: '2px solid #E2E8F0' }}>
                    {sec.title} ({list.length})
                  </h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: '16px' }}>
                    {list.map(m => (
                      <div key={m.id} className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '12px' }}>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                            <div>
                              <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>{m.canonicalName}</h4>
                              <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>{m.positionTitle}</div>
                              <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>{m.email}</div>
                            </div>
                          </div>

                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '10px' }}>
                            {m.journalInfo && (
                              <span style={{ padding: '3px 9px', borderRadius: '999px', background: '#ECFDF5', color: '#065F46', fontSize: '11px', fontWeight: 700 }}>
                                📰 {m.journalInfo.name}
                              </span>
                            )}
                            {m.assignedFaculty && (
                              <span style={{ padding: '3px 9px', borderRadius: '999px', background: '#EFF6FF', color: '#1E40AF', fontSize: '11px', fontWeight: 700 }}>
                                🏛️ {m.assignedFaculty}
                              </span>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '10px', borderTop: '1px solid #F1F5F9', fontSize: '11.5px' }}>
                          <span style={{ color: '#475569' }}>
                            <strong>{m.mentoring.y2026}</strong> ment. · <strong>{m.compilatio.y2026}</strong> sim. · <strong>{m.translationsDirect.total}</strong> trad.
                          </span>
                          <Link
                            href={`/mi-panel?viewType=team&id=${encodeURIComponent(m.id)}`}
                            style={{ fontWeight: 800, color: 'var(--primary)', textDecoration: 'none' }}
                          >
                            Abrir Panel →
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 4: CREDENCIALES Y ACCESOS UNIFICADOS POR CÉDULA (ADMIN)      */}
        {/* ================================================================ */}
        {activeTab === 'credenciales' && isAdmin && (
          <div style={{ display: 'grid', gap: '20px' }}>
            <div className="card" style={{ padding: '20px 22px', background: 'linear-gradient(135deg, #F0FDF4, #EFF6FF)', border: '1px solid #BBF7D0' }}>
              <h3 style={{ margin: '0 0 6px', fontSize: '16px', fontWeight: 800, color: '#064E3B', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <KeyRound size={18} /> Esquema Unificado de Acceso por Cédula / Usuario Institucional
              </h3>
              <p style={{ margin: 0, fontSize: '13px', color: '#1E293B', lineHeight: 1.5 }}>
                • <strong>762 Docentes Unisimón:</strong> ingresan en <code>/login</code> escribiendo su <strong>Cédula</strong> como usuario y su misma <strong>Cédula</strong> como contraseña inicial (pueden cambiarla luego en su menú lateral).<br />
                • <strong>Equipo de Publicaciones y Editores:</strong> pueden ingresar con su <strong>Correo</strong>, su <strong>Usuario corto</strong> (ej. <code>juan.pinerez</code>, <code>sharon.benitez</code>) o su <strong>Cédula</strong>.<br />
                • <strong>6 Facultades / Departamento:</strong> cuentan con usuario corto (ej. <code>salud</code>, <code>ingenierias</code>, <code>juridicas</code>, <code>basicas</code>, <code>administracion</code>, <code>humanas</code>) y código inicial <code>340201</code>–<code>340206</code>.
              </p>
            </div>

            {/* 1. Facultades Credentials */}
            <div className="card" style={{ padding: '20px 22px' }}>
              <h4 style={{ margin: '0 0 12px', fontSize: '15px', fontWeight: 800 }}>
                1. Credenciales de las 6 Facultades y Departamento Oficiales
              </h4>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                  <thead>
                    <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', fontSize: '11px', color: '#475569', textTransform: 'uppercase' }}>
                      <th style={{ padding: '9px 10px' }}>Unidad Académica Oficial</th>
                      <th style={{ padding: '9px 10px' }}>Usuario Corto</th>
                      <th style={{ padding: '9px 10px' }}>Contraseña / Código Inicial</th>
                      <th style={{ padding: '9px 10px' }}>Correo de Cuenta</th>
                      <th style={{ padding: '9px 10px', textAlign: 'right' }}>Vista Previa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.faculties360 as any[]).map(f => (
                      <tr key={f.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '10px', fontWeight: 700 }}>{f.facultyName}</td>
                        <td style={{ padding: '10px' }}><code>{f.username}</code></td>
                        <td style={{ padding: '10px' }}><code>{f.accessCode}</code></td>
                        <td style={{ padding: '10px', color: '#64748B' }}>{f.email}</td>
                        <td style={{ padding: '10px', textAlign: 'right' }}>
                          <Link
                            href={`/mi-panel?viewType=faculty&id=${encodeURIComponent(f.id)}`}
                            style={{ fontWeight: 700, color: 'var(--primary)', textDecoration: 'none' }}
                          >
                            Ver Panel →
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2. Team Credentials + Cedula Assignment */}
            <div className="card" style={{ padding: '20px 22px' }}>
              <h4 style={{ margin: '0 0 12px', fontSize: '15px', fontWeight: 800 }}>
                2. Credenciales del Equipo de Publicaciones y Editores (Asignación de Cédula)
              </h4>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                  <thead>
                    <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', fontSize: '11px', color: '#475569', textTransform: 'uppercase' }}>
                      <th style={{ padding: '9px 10px' }}>Integrante</th>
                      <th style={{ padding: '9px 10px' }}>Usuario Corto</th>
                      <th style={{ padding: '9px 10px' }}>Cédula (Usuario/Clave)</th>
                      <th style={{ padding: '9px 10px' }}>Correo Institucional</th>
                      <th style={{ padding: '9px 10px', textAlign: 'right' }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeMembers.map(m => (
                      <tr key={m.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '10px', fontWeight: 700 }}>{m.canonicalName}</td>
                        <td style={{ padding: '10px' }}><code>{m.username}</code></td>
                        <td style={{ padding: '10px' }}>
                          {editingCedulaId === m.id ? (
                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                              <input
                                type="text"
                                value={cedulaDraft}
                                onChange={e => setCedulaDraft(e.target.value)}
                                placeholder="Número de cédula"
                                style={{ padding: '5px 8px', borderRadius: '6px', border: '1px solid #94A3B8', width: '135px', fontSize: '12px' }}
                              />
                              <label style={{ fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <input type="checkbox" checked={applyPwdDraft} onChange={e => setApplyPwdDraft(e.target.checked)} />
                                Usar como clave
                              </label>
                              <button
                                type="button"
                                disabled={savingCred}
                                onClick={() => handleSaveMemberCedula(m.id)}
                                style={{ padding: '5px 9px', borderRadius: '6px', border: 'none', background: '#09843B', color: 'white', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                              >
                                Guardar
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCedulaId(null)}
                                style={{ padding: '5px 7px', borderRadius: '6px', border: '1px solid #CBD5E1', background: 'white', fontSize: '11px', cursor: 'pointer' }}
                              >
                                ✕
                              </button>
                            </div>
                          ) : m.cedula ? (
                            <code>{m.cedula}</code>
                          ) : (
                            <span style={{ color: '#94A3B8', fontSize: '11.5px' }}>Sin cédula asignada</span>
                          )}
                        </td>
                        <td style={{ padding: '10px', color: '#64748B' }}>{m.email}</td>
                        <td style={{ padding: '10px', textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '8px' }}>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCedulaId(m.id);
                                setCedulaDraft(m.cedula || '');
                                setApplyPwdDraft(true);
                              }}
                              style={{ padding: '4px 9px', borderRadius: '6px', border: '1px solid #CBD5E1', background: 'white', fontSize: '11.5px', fontWeight: 600, cursor: 'pointer' }}
                            >
                              {m.cedula ? 'Editar Cédula' : '+ Asignar Cédula'}
                            </button>
                            <Link
                              href={`/mi-panel?viewType=team&id=${encodeURIComponent(m.id)}`}
                              style={{ padding: '4px 9px', borderRadius: '6px', background: '#ECFDF5', color: '#065F46', fontSize: '11.5px', fontWeight: 700, textDecoration: 'none' }}
                            >
                              Panel →
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 3. Docentes Search & Quick Preview */}
            <div className="card" style={{ padding: '20px 22px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '12px' }}>
                <div>
                  <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 800 }}>
                    3. Buscador de Credenciales de Docentes Investigadores ({data.docentesDirectoryCompact?.length || 0} habilitados por Cédula)
                  </h4>
                  <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748B' }}>
                    Usuario = Cédula · Contraseña inicial = Cédula. Haz clic en &ldquo;Ver Panel Docente&rdquo; para auditar exactamente lo que ve cada profesor.
                  </p>
                </div>
                <input
                  type="text"
                  value={docenteCredSearch}
                  onChange={e => setDocenteCredSearch(e.target.value)}
                  placeholder="Buscar docente por nombre, cédula o facultad..."
                  style={{ padding: '8px 12px', borderRadius: '9px', border: '1px solid #CBD5E1', minWidth: '280px', fontSize: '12.5px' }}
                />
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                  <thead>
                    <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', fontSize: '11px', color: '#475569', textTransform: 'uppercase' }}>
                      <th style={{ padding: '9px 10px' }}>Docente Investigador</th>
                      <th style={{ padding: '9px 10px' }}>Usuario y Clave Inicial (Cédula)</th>
                      <th style={{ padding: '9px 10px' }}>Facultad Oficial</th>
                      <th style={{ padding: '9px 10px', textAlign: 'right' }}>Inversión Acumulada</th>
                      <th style={{ padding: '9px 10px', textAlign: 'right' }}>Vista Previa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.docentesDirectoryCompact as any[])
                      .filter(d => {
                        if (!docenteCredSearch.trim()) return d.totalInvestmentCOP > 0;
                        const q = docenteCredSearch.toLowerCase().trim();
                        return (
                          d.name.toLowerCase().includes(q) ||
                          String(d.docId || '').includes(q) ||
                          String(d.faculty || '').toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 20)
                      .map(d => (
                        <tr key={d.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                          <td style={{ padding: '9px 10px', fontWeight: 700 }}>{d.name}</td>
                          <td style={{ padding: '9px 10px' }}><code>{d.docId || 'Sin cédula'}</code></td>
                          <td style={{ padding: '9px 10px' }}>{d.faculty}</td>
                          <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 700, color: '#09843B' }}>
                            {copShort(d.totalInvestmentCOP)}
                          </td>
                          <td style={{ padding: '9px 10px', textAlign: 'right' }}>
                            <Link
                              href={`/mi-panel?viewType=docente&id=${encodeURIComponent(d.docId || d.id)}`}
                              style={{ fontWeight: 700, color: 'var(--primary)', textDecoration: 'none' }}
                            >
                              Ver Panel Docente →
                            </Link>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 1B: METAS PONDERADAS POR ROL, POLÍTICAS SLA Y BASE 2025      */}
        {/* ================================================================ */}
        {activeTab === 'metas_sla' && (
          <TeamSlaAndGoalsTab
            data={data}
            isAdmin={isAdmin}
            onSaved={async (msg) => {
              setToast(msg);
              await loadData();
            }}
          />
        )}
      </div>

      {/* ================================================================ */}
      {/* MODAL: FICHA INDIVIDUAL 360° DEL INTEGRANTE                      */}
      {/* ================================================================ */}
      {selectedMember && (
        <div
          onClick={() => setSelectedMember(null)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 1100,
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="card"
            style={{ width: '100%', maxWidth: '860px', maxHeight: '90vh', overflowY: 'auto', padding: '26px 28px' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                {selectedMember.avatarUrl ? (
                  <img
                    src={selectedMember.avatarUrl}
                    alt={selectedMember.canonicalName}
                    style={{ width: '54px', height: '54px', borderRadius: '16px', objectFit: 'cover', border: '2px solid #09843B', flexShrink: 0 }}
                  />
                ) : (
                  <div
                    style={{
                      width: '54px',
                      height: '54px',
                      borderRadius: '16px',
                      background: 'linear-gradient(135deg, #04391B 0%, #09843B 100%)',
                      color: 'white',
                      fontSize: '18px',
                      fontWeight: 900,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {String(selectedMember.canonicalName || 'US')
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((w: string) => w[0]?.toUpperCase() || '')
                      .join('')}
                  </div>
                )}
                <div>
                  <span style={{ fontSize: '11px', fontWeight: 800, color: '#09843B', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    Expediente de Rendimiento Individual 360°
                  </span>
                  <h2 style={{ margin: '4px 0 2px', fontSize: '21px', fontWeight: 800, color: '#0F172A' }}>
                    {selectedMember.canonicalName}
                  </h2>
                  <div style={{ fontSize: '13px', color: '#475569' }}>
                    {selectedMember.positionTitle} · <code>{selectedMember.email}</code>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px', marginTop: '6px' }}>
                    <span
                      style={{
                        padding: '2px 9px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: 800,
                        background: selectedMember.adheredToPublications ? '#ECFDF5' : '#EFF6FF',
                        color: selectedMember.adheredToPublications ? '#065F46' : '#1E40AF',
                        border: `1px solid ${selectedMember.adheredToPublications ? '#A7F3D0' : '#BFDBFE'}`,
                      }}
                    >
                      {selectedMember.adheredToPublications
                        ? '✓ Adscrito(a) al Dpto. de Publicaciones'
                        : `Unidad Aliada: ${selectedMember.administrativeUnit || 'Externa'}`}
                    </span>
                    {selectedMember.phone && (
                      <span style={{ padding: '2px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 700, background: '#F8FAFC', border: '1px solid #CBD5E1', color: '#0F172A' }}>
                        📞 {selectedMember.phone}
                        {selectedMember.officeExtension ? ` · Ext. ${selectedMember.officeExtension}` : ''}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMember(null)}
                style={{ background: '#F1F5F9', border: 'none', borderRadius: '8px', padding: '6px', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Benchmark Strip */}
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px',
              padding: '14px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', marginBottom: '18px',
            }}>
              <div>
                <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 700 }}>ÍNDICE VS MEDIA EQUIPO</div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#09843B' }}>
                  {selectedMember.benchmark.isOperationalCohort ? `${selectedMember.benchmark.performanceIndex} pts` : 'Supervisión'}
                </div>
                <div style={{ fontSize: '11px', color: '#475569' }}>
                  Carga 2026: <strong>{selectedMember.workload.operational2026}</strong> (Media: {gm.operationalWorkload2026})
                </div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 700 }}>MENTORÍAS 2026</div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#1D4ED8' }}>{selectedMember.mentoring.y2026}</div>
                <div style={{ fontSize: '11px', color: '#475569' }}>
                  {selectedMember.mentoring.completed} completadas · Media: {gm.mentoring2026}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 700 }}>SIMILITUD COMPILATIO</div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#6D28D9' }}>{selectedMember.compilatio.y2026}</div>
                <div style={{ fontSize: '11px', color: '#475569' }}>
                  {selectedMember.compilatio.approvedLe20} aprobadas ≤20% · Media: {gm.compilatio2026}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 700 }}>EVOLUCIÓN 2025 → 2026</div>
                <div style={{ fontSize: '20px', fontWeight: 900, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {selectedMember.workload.comparable2025} → {selectedMember.workload.comparable2026}
                  <DeltaPill pct={selectedMember.workload.comparableYoyPct} />
                </div>
                <div style={{ fontSize: '11px', color: '#475569' }}>Traducciones + APC + Expedientes</div>
              </div>
            </div>

            {selectedMember.journalInfo && (
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#ECFDF5', border: '1px solid #A7F3D0', marginBottom: '16px' }}>
                <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#065F46', textTransform: 'uppercase' }}>
                  📰 Revista Científica a Cargo ({selectedMember.journalInfo.role})
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginTop: '4px' }}>
                  <strong style={{ fontSize: '15px', color: '#064E3B' }}>{selectedMember.journalInfo.name}</strong>
                  <span style={{ fontSize: '12.5px', color: '#065F46', fontWeight: 700 }}>
                    Scopus: {selectedMember.journalInfo.scopusQuartile || '—'} · Publindex: {selectedMember.journalInfo.publindexCategory || '—'} · Índice h: {selectedMember.journalInfo.hIndex} · Artículos OJS: {selectedMember.journalInfo.totalOjsArticles} ({selectedMember.journalInfo.articles2026} en 2026)
                  </span>
                </div>
              </div>
            )}

            {selectedMember.weightedEvaluation && (
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #CBD5E1', marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <div style={{ fontSize: '11px', fontWeight: 800, color: '#2563EB', textTransform: 'uppercase' }}>
                      🎯 Evaluación Ponderada según Perfil de Rol ({selectedMember.weightedEvaluation.profileName})
                    </div>
                  </div>
                  <span style={{ padding: '4px 10px', borderRadius: '999px', background: '#DCFCE7', color: '#15803D', fontSize: '12px', fontWeight: 900 }}>
                    Puntaje Ponderado: {selectedMember.weightedEvaluation.weightedScore} pts · {selectedMember.weightedEvaluation.tierLabel}
                  </span>
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', background: 'white', borderRadius: '8px', overflow: 'hidden' }}>
                  <thead>
                    <tr style={{ background: '#EFF6FF', textAlign: 'left', fontSize: '10.5px', color: '#1E40AF' }}>
                      <th style={{ padding: '7px 9px' }}>Indicador del Rol</th>
                      <th style={{ padding: '7px 6px', textAlign: 'center' }}>Peso</th>
                      <th style={{ padding: '7px 6px', textAlign: 'center' }}>Ejecutado / Meta</th>
                      <th style={{ padding: '7px 6px', textAlign: 'center' }}>% Avance</th>
                      <th style={{ padding: '7px 9px', textAlign: 'right' }}>Puntos</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedMember.weightedEvaluation.kpiBreakdown.map((k: any) => (
                      <tr key={k.key} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '7px 9px', fontWeight: 600 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                            {k.label}
                            <KpiHelpTooltip
                              title={k.label}
                              sourceText={k.helpSource || `Registros 2026: ${k.actual} ${k.unit}.`}
                              targetText={k.helpTarget || `Meta anual: ${k.target} ${k.unit}.`}
                              formulaText={k.helpFormula}
                            />
                          </span>
                        </td>
                        <td style={{ padding: '7px 6px', textAlign: 'center', fontWeight: 700 }}>{k.weight}%</td>
                        <td style={{ padding: '7px 6px', textAlign: 'center' }}>
                          <strong>{k.actual}</strong> / {k.target} {k.unit}
                        </td>
                        <td style={{ padding: '7px 6px', textAlign: 'center', fontWeight: 800, color: k.achievementPct >= 90 ? '#15803D' : '#1D4ED8' }}>
                          {k.achievementPct}%
                        </td>
                        <td style={{ padding: '7px 9px', textAlign: 'right', fontWeight: 800, color: '#0F172A' }}>
                          {k.weightedPoints} pts
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ marginBottom: '16px' }}>
              <h4 style={{ margin: '0 0 8px', fontSize: '13.5px', fontWeight: 800 }}>Responsabilidades Oficiales Centralizadas</h4>
              <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12.5px', color: '#334155', lineHeight: 1.6 }}>
                {(selectedMember.responsibilities || []).map((r: string, i: number) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '12px', borderTop: '1px solid #E2E8F0' }}>
              <Link
                href={`/mi-panel?viewType=team&id=${encodeURIComponent(selectedMember.id)}`}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '6px',
                  padding: '9px 16px', borderRadius: '9px', background: 'var(--primary)',
                  color: 'white', fontSize: '12.5px', fontWeight: 700, textDecoration: 'none',
                }}
              >
                Abrir su Panel Completo en Mi Panel 360° <ExternalLink size={14} />
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
