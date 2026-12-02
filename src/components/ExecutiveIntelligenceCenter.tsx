'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  Building2,
  Download,
  FileText,
  FileSpreadsheet,
  Sliders,
  Target,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Users,
  RefreshCw,
  BookOpen,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { readInstantClientCache, writeInstantClientCache } from '@/lib/clientFastCache';
import JournalQuartilePredictor from './JournalQuartilePredictor';
import {
  exportVicerrectoriaReport,
  exportFacultyExecutiveReport,
  exportTeamEvaluationOfficialReport,
  type ExecutiveExportFormat,
  type ExecutivePeriodFilter,
} from '@/lib/executiveDocumentsExporter';

const fmtCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0);

const fmtUSD = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n || 0);

export default function ExecutiveIntelligenceCenter({
  onOpenBoletinVicerrectoria,
}: {
  onOpenBoletinVicerrectoria?: () => void;
} = {}) {
  const { profile } = useAuth();
  const isSupervisor = profile?.role === 'admin' || profile?.role === 'director';
  const canViewBudgets = isSupervisor || profile?.role === 'coord_proyectos';

  const execCacheKey = `exec-intel:${profile?.id || 'anon'}`;
  const [data, setData] = useState<any>(() => readInstantClientCache(execCacheKey));
  const [loading, setLoading] = useState<boolean>(() => !readInstantClientCache(execCacheKey));
  const [tab, setTab] = useState<'reports_1click' | 'budget_sim' | 'journals_pred'>('reports_1click');
  const [period, setPeriod] = useState<ExecutivePeriodFilter>('anual');
  const [exportingKey, setExportingKey] = useState<string | null>(null);

  // Interactive APC Simulator state
  const [simExtraApcBudgetCOP, setSimExtraApcBudgetCOP] = useState<number>(0);
  const [simExtraApcArticles, setSimExtraApcArticles] = useState<number>(6);
  const [simAvgApcCostCOP, setSimAvgApcCostCOP] = useState<number>(7850000);

  // Interactive ENAGO Simulator state
  const [simExtraEnagoDepositUSD, setSimExtraEnagoDepositUSD] = useState<number>(0);
  const [simExtraEnagoManuscripts, setSimExtraEnagoManuscripts] = useState<number>(15);
  const [simAvgEnagoUSD, setSimAvgEnagoUSD] = useState<number>(335);

  useEffect(() => {
    const cached = readInstantClientCache(execCacheKey);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    fetch('/api/executive-intelligence', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          writeInstantClientCache(execCacheKey, d);
          setData(d);
          if (d.budgetSimulator?.apc?.avgCostCOP) {
            setSimAvgApcCostCOP(d.budgetSimulator.apc.avgCostCOP);
          }
          if (d.budgetSimulator?.enago?.avgOrderUSD) {
            setSimAvgEnagoUSD(Math.round(d.budgetSimulator.enago.avgOrderUSD));
          }
          if (!d.vicerrectoriaReport && d.journalsPredictor?.length) {
            setTab('journals_pred');
          }
        }
      })
      .finally(() => setLoading(false));
  }, [execCacheKey]);

  const apcSimResult = useMemo(() => {
    const apc = data?.budgetSimulator?.apc;
    if (!apc) return null;
    const effectiveBudget = apc.allocatedCOP + simExtraApcBudgetCOP;
    const extraDemandCOP = simExtraApcArticles * simAvgApcCostCOP;
    const projectedFinalBalanceCOP = effectiveBudget - apc.committedCOP - extraDemandCOP;
    const maxArticlesPossible = Math.max(
      0,
      Math.floor((effectiveBudget - apc.committedCOP) / Math.max(1, simAvgApcCostCOP))
    );
    return {
      effectiveBudget,
      extraDemandCOP,
      projectedFinalBalanceCOP,
      maxArticlesPossible,
      isDeficit: projectedFinalBalanceCOP < 0,
    };
  }, [data, simExtraApcBudgetCOP, simExtraApcArticles, simAvgApcCostCOP]);

  const enagoSimResult = useMemo(() => {
    const en = data?.budgetSimulator?.enago;
    if (!en) return null;
    const effectiveAvailableUSD = en.availableUSD + simExtraEnagoDepositUSD;
    const extraDemandUSD = simExtraEnagoManuscripts * simAvgEnagoUSD;
    const projectedFinalUSD = Math.round((effectiveAvailableUSD - extraDemandUSD) * 100) / 100;
    const totalManuscriptsCapacity = Math.max(0, Math.floor(effectiveAvailableUSD / Math.max(1, simAvgEnagoUSD)));
    const monthsRunway =
      en.monthlyBurnUSD > 0 ? Math.max(0, Math.round((Math.max(0, projectedFinalUSD) / en.monthlyBurnUSD) * 10) / 10) : 12;
    return {
      effectiveAvailableUSD,
      extraDemandUSD,
      projectedFinalUSD,
      totalManuscriptsCapacity,
      monthsRunway,
      isDeficit: projectedFinalUSD < 0,
    };
  }, [data, simExtraEnagoDepositUSD, simExtraEnagoManuscripts, simAvgEnagoUSD]);

  const runExport = async (key: string, fn: () => Promise<void>) => {
    setExportingKey(key);
    try {
      await fn();
    } finally {
      setExportingKey(null);
    }
  };

  if (loading) {
    return (
      <div className="card" style={{ padding: '24px', marginBottom: '24px', textAlign: 'center', color: '#64748B' }}>
        <RefreshCw size={22} color="#09843B" style={{ margin: '0 auto 8px' }} />
        Cargando Centro de Inteligencia Ejecutiva, Predictor de Revistas y Simulador Presupuestal...
      </div>
    );
  }

  if (!data) return null;

  const FormatButtons = ({
    idPrefix,
    onSelect,
  }: {
    idPrefix: string;
    onSelect: (fmt: ExecutiveExportFormat) => Promise<void>;
  }) => (
    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
      {[
        { fmt: 'docx' as const, label: 'Word (.docx)', bg: '#EFF6FF', border: '#BFDBFE', color: '#1D4ED8', Icon: FileText },
        { fmt: 'pdf' as const, label: 'PDF Oficial', bg: '#FEF2F2', border: '#FECACA', color: '#B91C1C', Icon: Download },
        { fmt: 'xlsx' as const, label: 'Excel (.xlsx)', bg: '#ECFDF5', border: '#A7F3D0', color: '#065F46', Icon: FileSpreadsheet },
      ].map((btn) => {
        const k = `${idPrefix}_${btn.fmt}`;
        const busy = exportingKey === k;
        return (
          <button
            key={btn.fmt}
            type="button"
            disabled={Boolean(exportingKey)}
            onClick={() => runExport(k, () => onSelect(btn.fmt))}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '6px 11px',
              borderRadius: '8px',
              border: `1px solid ${btn.border}`,
              background: btn.bg,
              color: btn.color,
              fontSize: '11.5px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            <btn.Icon size={13} /> {busy ? 'Generando...' : btn.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="card" style={{ padding: '22px 24px', marginBottom: '26px', borderTop: '4px solid #09843B' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '14px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <div>
          <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#09843B', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
            Fase 5 · Inteligencia Ejecutiva y Toma de Decisiones Basada en Evidencia
          </span>
          <h3 style={{ margin: '3px 0 0', fontSize: '19px', fontWeight: 900, color: '#0F172A' }}>
            Centro Ejecutivo Vicerrectoría, Decanaturas, Simulador APC/ENAGO y Predictor de Revistas
          </h3>
        </div>

        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', background: '#F1F5F9', padding: '4px', borderRadius: '10px' }}>
          {canViewBudgets && (
            <button
              type="button"
              onClick={() => setTab('reports_1click')}
              style={{
                padding: '7px 13px',
                borderRadius: '8px',
                border: 'none',
                cursor: 'pointer',
                fontSize: '12px',
                fontWeight: 800,
                background: tab === 'reports_1click' ? '#09843B' : 'transparent',
                color: tab === 'reports_1click' ? 'white' : '#334155',
              }}
            >
              🏛️ Informes Oficiales 1-Clic
            </button>
          )}
          {canViewBudgets && (
            <button
              type="button"
              onClick={() => setTab('budget_sim')}
              style={{
                padding: '7px 13px',
                borderRadius: '8px',
                border: 'none',
                cursor: 'pointer',
                fontSize: '12px',
                fontWeight: 800,
                background: tab === 'budget_sim' ? '#09843B' : 'transparent',
                color: tab === 'budget_sim' ? 'white' : '#334155',
              }}
            >
              💰 Simulador Agotamiento APC + ENAGO
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('journals_pred')}
            style={{
              padding: '7px 13px',
              borderRadius: '8px',
              border: 'none',
              cursor: 'pointer',
              fontSize: '12px',
              fontWeight: 800,
              background: tab === 'journals_pred' ? '#09843B' : 'transparent',
              color: tab === 'journals_pred' ? 'white' : '#334155',
            }}
          >
            🎯 Predictor 5 Revistas Científicas
          </button>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: INFORMES EJECUTIVOS EN 1 CLIC (WORD / PDF / EXCEL)            */}
      {/* ==================================================================== */}
      {tab === 'reports_1click' && canViewBudgets && (
        <div style={{ display: 'grid', gap: '18px' }}>
          {/* Selector de corte trimestral o anual */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', padding: '10px 14px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
            <span style={{ fontSize: '12px', fontWeight: 800, color: '#334155' }}>Corte del Informe Oficial:</span>
            {([
              { id: 'anual', label: 'Anual 2026 vs. 2025' },
              { id: 'T1', label: 'Trimestre 1 (Ene–Mar)' },
              { id: 'T2', label: 'Trimestre 2 (Abr–Jun)' },
              { id: 'T3', label: 'Trimestre 3 (Jul–Sep)' },
              { id: 'T4', label: 'Trimestre 4 (Oct–Dic)' },
            ] as const).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                style={{
                  padding: '5px 12px',
                  borderRadius: '999px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '11.5px',
                  fontWeight: 800,
                  background: period === p.id ? '#0F172A' : '#E2E8F0',
                  color: period === p.id ? 'white' : '#334155',
                }}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Fila Superior: Informes de Vicerrectoría + Evaluación del Equipo */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
            {data.vicerrectoriaReport && (
              <div style={{ padding: '18px 20px', borderRadius: '14px', border: '1.5px solid #BBF7D0', background: 'linear-gradient(135deg, #F0FDF4, #FFFFFF)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                  <Building2 size={18} color="#09843B" />
                  <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 900, color: '#0F172A' }}>
                    Informe Consolidado para Vicerrectoría de Investigación
                  </h4>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>
                  Incluye producción Scopus ({data.vicerrectoriaReport.kpis.scopus2026} art. 2026), tubería de {data.vicerrectoriaReport.kpis.unifiedDossiersTotal} expedientes ({data.vicerrectoriaReport.kpis.q1q2ConcentrationPct}% Q1/Q2), fondo APC, paquete ENAGO, 5 revistas, cumplimiento SLA ({data.vicerrectoriaReport.kpis.slaCompliancePct}%) y recuperación AF-ID.
                </p>
                <FormatButtons
                  idPrefix="vice"
                  onSelect={(fmt) => exportVicerrectoriaReport({ data, period, format: fmt })}
                />
              </div>
            )}

            {/* Boletín / Informe Editorial Diagramado para Vicerrectoría de Investigación */}
            <div style={{ padding: '18px 20px', borderRadius: '14px', border: '1.5px solid #A7F3D0', background: 'linear-gradient(135deg, #ECFDF5, #FFFFFF)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <BookOpen size={18} color="#09843B" />
                    <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 900, color: '#0F172A' }}>
                      Boletín Ejecutivo para Vicerrectoría (Edición Diagramada)
                    </h4>
                  </div>
                  <span style={{ fontSize: '10px', fontWeight: 800, background: '#09843B', color: 'white', padding: '2px 8px', borderRadius: '999px' }}>
                    8 PÁGS.
                  </span>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>
                  Informe editorial diagramado formato revista US Letter para Vicerrectoría de Investigación: libros y FILSAI San Andrés, producción Scopus, apoyos APC, Compilatio, ENAGO, Escuela de Editores, Jornadas y ejecución DataWave.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {onOpenBoletinVicerrectoria && (
                  <button
                    type="button"
                    onClick={onOpenBoletinVicerrectoria}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6.5px 12px',
                      borderRadius: '8px',
                      border: 'none',
                      background: '#09843B',
                      color: 'white',
                      fontSize: '11.5px',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    <ExternalLink size={13} /> Abrir Visor Diagramado (3 Estilos)
                  </button>
                )}
                <a
                  href="/boletin/Boletin_Gestion_Editorial_Unisimon_2026.pdf"
                  download="Informe_Boletin_Editorial_Vicerrectoria_2026.pdf"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '6px 11px',
                    borderRadius: '8px',
                    border: '1px solid #FECACA',
                    background: '#FEF2F2',
                    color: '#B91C1C',
                    fontSize: '11.5px',
                    fontWeight: 800,
                    textDecoration: 'none',
                  }}
                >
                  <Download size={13} /> Descargar PDF Oficial
                </a>
              </div>
            </div>

            {isSupervisor && (
              <div style={{ padding: '18px 20px', borderRadius: '14px', border: '1.5px solid #BFDBFE', background: 'linear-gradient(135deg, #EFF6FF, #FFFFFF)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                  <Users size={18} color="#1D4ED8" />
                  <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 900, color: '#0F172A' }}>
                    Informe Oficial de Evaluación del Equipo y SLA (Fase 3)
                  </h4>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>
                  Calificación ponderada al 100% según rol operativo (Coeditores, Líder Similitud, Admin. OJS, Coordinador APC/ENAGO y Firmas) junto con auditoría de tiempos de respuesta en días hábiles.
                </p>
                <FormatButtons
                  idPrefix="team"
                  onSelect={(fmt) => exportTeamEvaluationOfficialReport({ data, format: fmt })}
                />
              </div>
            )}
          </div>

          {/* Las 6 Unidades Académicas Oficiales en 1 Clic */}
          <div>
            <h4 style={{ margin: '0 0 10px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
              Informes Ejecutivos Individualizados para las 6 Unidades Académicas Oficiales (Decanaturas)
            </h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '12px' }}>
              {(data.facultyReports || []).map((f: any) => (
                <div
                  key={f.facultyId}
                  style={{
                    padding: '14px 16px',
                    borderRadius: '12px',
                    border: '1px solid #E2E8F0',
                    background: '#FFFFFF',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '10px',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '13.5px', color: '#0F172A' }}>{f.facultyName}</div>
                    <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '3px' }}>
                      {f.docentesCount} docentes · APC 25→26: <strong>{f.apc2025}→{f.apc2026}</strong> · Libros: <strong>{f.booksVerifiedCount}</strong>
                    </div>
                    <div style={{ fontSize: '12px', fontWeight: 800, color: '#09843B', marginTop: '4px' }}>
                      {fmtCOP(f.totalInvestmentCOP)}{' '}
                      <span style={{ fontSize: '11px', color: f.vsMeanInvestmentPct >= 0 ? '#15803D' : '#B45309' }}>
                        ({f.vsMeanInvestmentPct >= 0 ? `+${f.vsMeanInvestmentPct}%` : `${f.vsMeanInvestmentPct}%`} vs. media)
                      </span>
                    </div>
                  </div>

                  <FormatButtons
                    idPrefix={`fac_${f.facultyId}`}
                    onSelect={(fmt) => exportFacultyExecutiveReport({ faculty: f, period, format: fmt })}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: SIMULADOR DE AGOTAMIENTO PRESUPUESTAL APC + ENAGO             */}
      {/* ==================================================================== */}
      {tab === 'budget_sim' && canViewBudgets && data.budgetSimulator && apcSimResult && enagoSimResult && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '20px' }}>
          {/* Simulador APC (COP) */}
          <div style={{ padding: '18px 20px', borderRadius: '14px', border: '1.5px solid #CBD5E1', background: '#F8FAFC' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 900, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '7px' }}>
                <Sliders size={17} color="#09843B" /> Simulador Bolsa Institucional APC 2026 (COP)
              </h4>
              <span style={{
                padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 800,
                background: data.budgetSimulator.apc.executionPct >= 90 ? '#FEF3C7' : '#DCFCE7',
                color: data.budgetSimulator.apc.executionPct >= 90 ? '#92400E' : '#15803D',
              }}>
                Ejecución actual: {data.budgetSimulator.apc.executionPct}%
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '14px', fontSize: '11.5px' }}>
              <div style={{ padding: '9px', borderRadius: '8px', background: 'white', border: '1px solid #E2E8F0' }}>
                <div style={{ color: '#64748B' }}>Bolsa Asignada</div>
                <div style={{ fontWeight: 900, color: '#0F172A' }}>{fmtCOP(data.budgetSimulator.apc.allocatedCOP)}</div>
              </div>
              <div style={{ padding: '9px', borderRadius: '8px', background: 'white', border: '1px solid #E2E8F0' }}>
                <div style={{ color: '#64748B' }}>Comprometido ({data.budgetSimulator.apc.committedCount})</div>
                <div style={{ fontWeight: 900, color: '#1D4ED8' }}>{fmtCOP(data.budgetSimulator.apc.committedCOP)}</div>
              </div>
              <div style={{ padding: '9px', borderRadius: '8px', background: 'white', border: '1px solid #E2E8F0' }}>
                <div style={{ color: '#64748B' }}>Disponible Hoy</div>
                <div style={{ fontWeight: 900, color: '#09843B' }}>{fmtCOP(data.budgetSimulator.apc.availableCOP)}</div>
              </div>
            </div>

            <div style={{ display: 'grid', gap: '12px' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
                  <span>Artículos adicionales Q1/Q2 a financiar:</span>
                  <strong>+{simExtraApcArticles} artículos</strong>
                </div>
                <input type="range" min={0} max={35} step={1} value={simExtraApcArticles} onChange={(e) => setSimExtraApcArticles(Number(e.target.value))} style={{ width: '100%', accentColor: '#09843B' }} />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
                  <span>Costo promedio proyectado por APC:</span>
                  <strong>{fmtCOP(simAvgApcCostCOP)}</strong>
                </div>
                <input type="range" min={5000000} max={12000000} step={250000} value={simAvgApcCostCOP} onChange={(e) => setSimAvgApcCostCOP(Number(e.target.value))} style={{ width: '100%', accentColor: '#1D4ED8' }} />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
                  <span>Adición presupuestal simulada (Vicerrectoría):</span>
                  <strong style={{ color: '#09843B' }}>+{fmtCOP(simExtraApcBudgetCOP)}</strong>
                </div>
                <input type="range" min={0} max={350000000} step={10000000} value={simExtraApcBudgetCOP} onChange={(e) => setSimExtraApcBudgetCOP(Number(e.target.value))} style={{ width: '100%', accentColor: '#09843B' }} />
              </div>

              <div style={{
                padding: '12px 14px', borderRadius: '10px',
                background: apcSimResult.isDeficit ? '#FEF2F2' : '#ECFDF5',
                border: `1px solid ${apcSimResult.isDeficit ? '#FECACA' : '#A7F3D0'}`,
                color: apcSimResult.isDeficit ? '#991B1B' : '#065F46',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 900, fontSize: '13px' }}>
                  {apcSimResult.isDeficit ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
                  {apcSimResult.isDeficit
                    ? `Déficit proyectado: requiere adición de ${fmtCOP(Math.abs(apcSimResult.projectedFinalBalanceCOP))}`
                    : `Saldo remanente tras escenario: ${fmtCOP(apcSimResult.projectedFinalBalanceCOP)}`}
                </div>
                <div style={{ fontSize: '11.5px', marginTop: '3px' }}>
                  Capacidad máxima con bolsa simulada: <strong>{apcSimResult.maxArticlesPossible} artículos adicionales</strong> (ritmo mensual actual: {fmtCOP(data.budgetSimulator.apc.monthlyBurnCOP)}/mes).
                </div>
              </div>
            </div>
          </div>

          {/* Simulador Paquete Prepagado ENAGO (USD) */}
          <div style={{ padding: '18px 20px', borderRadius: '14px', border: '1.5px solid #CBD5E1', background: '#F8FAFC' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 900, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '7px' }}>
                <TrendingUp size={17} color="#4338CA" /> Simulador Paquete Prepagado ENAGO (USD)
              </h4>
              <span style={{ padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 800, background: '#EEF2FF', color: '#4338CA' }}>
                Autonomía: {enagoSimResult.monthsRunway} meses
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '14px', fontSize: '11.5px' }}>
              <div style={{ padding: '9px', borderRadius: '8px', background: 'white', border: '1px solid #E2E8F0' }}>
                <div style={{ color: '#64748B' }}>Último Depósito</div>
                <div style={{ fontWeight: 900, color: '#0F172A' }}>{fmtUSD(data.budgetSimulator.enago.latestDepositUSD)}</div>
              </div>
              <div style={{ padding: '9px', borderRadius: '8px', background: 'white', border: '1px solid #E2E8F0' }}>
                <div style={{ color: '#64748B' }}>Consumo 2026 ({data.budgetSimulator.enago.orders2026Count})</div>
                <div style={{ fontWeight: 900, color: '#4338CA' }}>{fmtUSD(data.budgetSimulator.enago.spent2026USD)}</div>
              </div>
              <div style={{ padding: '9px', borderRadius: '8px', background: 'white', border: '1px solid #E2E8F0' }}>
                <div style={{ color: '#64748B' }}>Saldo Disponible</div>
                <div style={{ fontWeight: 900, color: '#09843B' }}>{fmtUSD(data.budgetSimulator.enago.availableUSD)}</div>
              </div>
            </div>

            <div style={{ display: 'grid', gap: '12px' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
                  <span>Manuscritos adicionales a traducir / editar:</span>
                  <strong>+{simExtraEnagoManuscripts} manuscritos</strong>
                </div>
                <input type="range" min={0} max={80} step={1} value={simExtraEnagoManuscripts} onChange={(e) => setSimExtraEnagoManuscripts(Number(e.target.value))} style={{ width: '100%', accentColor: '#4338CA' }} />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
                  <span>Costo promedio USD por manuscrito:</span>
                  <strong>{fmtUSD(simAvgEnagoUSD)}</strong>
                </div>
                <input type="range" min={180} max={650} step={15} value={simAvgEnagoUSD} onChange={(e) => setSimAvgEnagoUSD(Number(e.target.value))} style={{ width: '100%', accentColor: '#4338CA' }} />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
                  <span>Recarga prepagada simulada (USD):</span>
                  <strong style={{ color: '#09843B' }}>+{fmtUSD(simExtraEnagoDepositUSD)}</strong>
                </div>
                <input type="range" min={0} max={80000} step={5000} value={simExtraEnagoDepositUSD} onChange={(e) => setSimExtraEnagoDepositUSD(Number(e.target.value))} style={{ width: '100%', accentColor: '#09843B' }} />
              </div>

              <div style={{
                padding: '12px 14px', borderRadius: '10px',
                background: enagoSimResult.isDeficit ? '#FEF2F2' : '#EEF2FF',
                border: `1px solid ${enagoSimResult.isDeficit ? '#FECACA' : '#C7D2FE'}`,
                color: enagoSimResult.isDeficit ? '#991B1B' : '#312E81',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 900, fontSize: '13px' }}>
                  {enagoSimResult.isDeficit ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
                  {enagoSimResult.isDeficit
                    ? `Saldo insuficiente: requiere recarga mínima de ${fmtUSD(Math.abs(enagoSimResult.projectedFinalUSD))}`
                    : `Saldo proyectado en bolsa ENAGO: ${fmtUSD(enagoSimResult.projectedFinalUSD)}`}
                </div>
                <div style={{ fontSize: '11.5px', marginTop: '3px' }}>
                  Cobertura disponible total: <strong>{enagoSimResult.totalManuscriptsCapacity} manuscritos</strong> (consumo promedio 2026: {fmtUSD(data.budgetSimulator.enago.monthlyBurnUSD)}/mes).
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: PREDICTOR CITESCORE / SJR DE LAS 5 REVISTAS CIENTÍFICAS       */}
      {/* ==================================================================== */}
      {tab === 'journals_pred' && (
        <JournalQuartilePredictor initialJournals={data.journalsPredictor} />
      )}
    </div>
  );
}
