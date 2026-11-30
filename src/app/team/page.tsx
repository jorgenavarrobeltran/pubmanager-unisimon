'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import Link from 'next/link';
import { exportTeamPerformanceToExcel } from '@/lib/teamPerformanceExcel';
import TeamSlaAndGoalsTab from '@/components/TeamSlaAndGoalsTab';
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
type CohortFilter = 'operativo' | 'coeditores' | 'liderazgo' | 'editores_jefe' | 'todos';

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

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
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

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/team-360', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, []);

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
      if (cohortFilter === 'editores_jefe' && m.groupKind !== 'editor_jefe_revista') return false;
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
        setToast('Cédula actualizada y sincronizada para acceso.');
        setEditingCedulaId(null);
        setCedulaDraft('');
        await loadData();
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
    <>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Users size={25} color="var(--primary)" />
              Equipo de Publicaciones — Rendimiento 360° y Evaluación Comparativa
            </h2>
            <p>
              Trazabilidad nominal del equipo editorial, coeditores de revistas, Juan Fernando Piñerez y Sharon Benítez frente a la media grupal y al año anterior ({data.currentYear} vs. {data.prevYear}).
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <Link
              href="/mi-panel"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 14px',
                borderRadius: '10px',
                border: '1.5px solid #09843B',
                background: '#F0FDF4',
                color: '#09843B',
                fontSize: '12.5px',
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              <Eye size={15} /> Simulador de Paneles 360°
            </Link>
            <button
              type="button"
              onClick={() => exportTeamPerformanceToExcel(data)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 16px',
                borderRadius: '10px',
                border: 'none',
                background: '#0F172A',
                color: 'white',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Download size={15} /> Exportar Informe Excel
            </button>
          </div>
        </div>
      </div>

      <div className="page-content">
        {toast && (
          <div style={{
            marginBottom: '16px', padding: '12px 16px', borderRadius: '10px',
            background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46',
            fontSize: '13px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px',
          }}>
            <Check size={16} /> {toast}
          </div>
        )}

        {/* Navigation Tabs */}
        <div style={{
          display: 'flex', gap: '8px', marginBottom: '20px', borderBottom: '2px solid #E2E8F0', paddingBottom: '10px', flexWrap: 'wrap',
        }}>
          {[
            { id: 'rendimiento', label: '📊 Rendimiento Ponderado, SLA y 2025' },
            { id: 'metas_sla', label: '🎯 Metas por Rol, Políticas SLA & Base 2025' },
            { id: 'facultades', label: '🏛️ Desempeño por Facultad Asignada (6)' },
            { id: 'organigrama', label: '👥 Directorio Orgánico y Revistas' },
            ...(isAdmin ? [{ id: 'credenciales', label: '🔑 Credenciales por Cédula (Docentes, Equipo y Facultades)' }] : []),
          ].map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as ActiveTab)}
              style={{
                padding: '9px 16px',
                borderRadius: '10px',
                border: 'none',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: 800,
                background: activeTab === t.id ? 'var(--primary)' : 'white',
                color: activeTab === t.id ? 'white' : '#475569',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ================================================================ */}
        {/* TAB 1: RENDIMIENTO VS MEDIA GRUPAL Y AÑO ANTERIOR                */}
        {/* ================================================================ */}
        {activeTab === 'rendimiento' && (
          <div style={{ display: 'grid', gap: '20px' }}>
            {/* 6 Executive KPIs */}
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#ECFDF5' }}>
                  <Users size={22} color="#09843B" />
                </div>
                <div className="stat-info">
                  <h4>Media Grupal Equipo (2026)</h4>
                  <div className="stat-value">{gm.operationalWorkload2026} <span style={{ fontSize: '13px', color: '#64748B', fontWeight: 600 }}>gestiones</span></div>
                  <div className="stat-subtitle">Promedio sobre {gm.operationalTeamSize} profesionales operativos (Base = 100)</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#EFF6FF' }}>
                  <Handshake size={22} color="#2563EB" />
                </div>
                <div className="stat-info">
                  <h4>Mentorías Ejecutadas</h4>
                  <div className="stat-value">{yoy.mentoring2026}</div>
                  <div className="stat-subtitle">Media del equipo: <strong>{gm.mentoring2026}</strong> por integrante</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#F3E8FF' }}>
                  <FileSearch size={22} color="#7C3AED" />
                </div>
                <div className="stat-info">
                  <h4>Similitud Compilatio</h4>
                  <div className="stat-value">{yoy.compilatio2026}</div>
                  <div className="stat-subtitle">Media equipo: <strong>{gm.compilatio2026}</strong> · Líder: Juan F. Piñerez (54)</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#E0F2FE' }}>
                  <Receipt size={22} color="#0284C7" />
                </div>
                <div className="stat-info">
                  <h4>Pagos APC (2026 vs 2025)</h4>
                  <div className="stat-value" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {yoy.apc2026} <DeltaPill pct={apcYoyPct} />
                  </div>
                  <div className="stat-subtitle">2025: {yoy.apc2025} art. ({copShort(yoy.apcCop2025)}) · Media fac.: {gm.apcFaculty2026}</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#FEF3C7' }}>
                  <Languages size={22} color="#D97706" />
                </div>
                <div className="stat-info">
                  <h4>Traducciones (2026 vs 2025)</h4>
                  <div className="stat-value" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {yoy.translations2026} <DeltaPill pct={trYoyPct} />
                  </div>
                  <div className="stat-subtitle">2025: {yoy.translations2025} encargos ENAGO · 246 histórico</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon" style={{ background: '#FCE7F3' }}>
                  <BookOpen size={22} color="#DB2777" />
                </div>
                <div className="stat-info">
                  <h4>5 Revistas OJS & Certificados</h4>
                  <div className="stat-value">{yoy.ojsArticles2026} <span style={{ fontSize: '13px', color: '#64748B' }}>art. OJS</span></div>
                  <div className="stat-subtitle">{yoy.certificates2026} certificados/avales gestionados en 2026</div>
                </div>
              </div>
            </div>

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
                  <ResponsiveContainer>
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
                  <ResponsiveContainer>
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
                    <option value="operativo">Núcleo Operativo (8: Coeditores + Juan F. + Sharon)</option>
                    <option value="coeditores">Solo Coeditores / Gestores de Facultad (6)</option>
                    <option value="liderazgo">Jefatura, Proyectos y Firmas (4)</option>
                    <option value="editores_jefe">Editores en Jefe de Revistas (5)</option>
                    <option value="todos">Todo el Equipo y Editores (17)</option>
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
                            <div style={{ fontWeight: 800, color: '#0F172A' }}>{m.canonicalName}</div>
                            <div style={{ fontSize: '11px', color: '#64748B' }}>{m.positionTitle}</div>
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
                              <span style={{ fontSize: '11px', color: '#64748B' }}>Rol Directivo/Coord.</span>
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
                        <td style={{ padding: '7px 9px', fontWeight: 600 }}>{k.label}</td>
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
    </>
  );
}
