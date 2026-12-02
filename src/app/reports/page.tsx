'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { Sparkles, FileText, Download, Calendar, BookOpen, BarChart3, Globe, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

const AIReportGenerator = dynamic(() => import('@/components/AIReportGenerator'), { ssr: false });
const ExecutiveIntelligenceCenter = dynamic(() => import('@/components/ExecutiveIntelligenceCenter'), { ssr: false });
const CnaAndSdgIntelligencePanel = dynamic(() => import('@/components/CnaAndSdgIntelligencePanel'), { ssr: false });
const BoletinEditorial2026 = dynamic(() => import('@/components/BoletinEditorial2026'), { ssr: false });
const MincienciasPreventiveAuditor = dynamic(() => import('@/components/MincienciasPreventiveAuditor'), { ssr: false });

const REPORTS = [
  {
    icon: '🔬',
    title: 'Informe de Similitud (Compilatio), Artículos y Metri-K',
    aiType: 'articulos',
    desc: 'Consolidado anual de revisiones en Compilatio Magister+ (similitud ≤20%, detección de IA y textos sospechosos), evaluación anti-depredadoras, cotizaciones ENAGO, pagos APC y trazabilidad.',
    accent: '#09843B',
  },
  {
    icon: '🧾',
    title: 'Informe de Pagos APC',
    aiType: 'apc',
    desc: 'Monitoreo de la bolsa de presupuesto anual, financiamiento de cargos de procesamiento de artículos, métricas de alto impacto (Q1/Q2), costos promedio y ranking de autores beneficiarios.',
    accent: '#09843B',
  },
  {
    icon: '🌐',
    title: 'Informe de Traducciones ENAGO',
    aiType: 'translations',
    desc: 'Control del depósito prepagado con ENAGO: saldo del paquete vigente, cierre anual, servicios descontados, costo por palabra, investigadores, facultades y cuartiles (USD).',
    accent: '#0891B2',
  },
  {
    icon: '📚',
    title: 'Informe de Libros y Sello Editorial',
    aiType: 'books',
    desc: 'Producción de libros y capítulos por año, tipo y formato, cobertura en acceso abierto Bonga, ediciones impresas y recomendaciones editoriales.',
    accent: '#09843B',
  },
  {
    icon: '📰',
    title: 'Informe de Revistas Científicas OJS',
    aiType: 'journals',
    desc: 'Estado de indexación de las 5 revistas científicas, cuartiles Scopus, categorías Publindex, índice h en Google Scholar y visibilidad.',
    accent: '#0891B2',
  },
  {
    icon: '🎓',
    title: 'Informe de Mentorías y Grupos Scienti',
    aiType: 'mentoring',
    desc: 'Acompañamiento a investigadores: sesiones completadas por mentor, cobertura por facultad, adopción de Metri-K y grupos atendidos.',
    accent: '#4F46E5',
  },
  {
    icon: '🎤',
    title: 'Informe de Jornadas de Capacitación',
    aiType: 'jornadas',
    desc: 'Balance integral de las Jornadas Docentes: asistencia por sesión, tasa de certificación (≥80%), cobertura por facultades/sedes y satisfacción.',
    accent: '#4F46E5',
  },
  {
    icon: '💰',
    title: 'Informe Financiero y Compras (DataWave)',
    aiType: 'finances',
    desc: 'Ejecución presupuestal oficial del Centro de Costo 340201008 (Publicaciones, Funcionamiento y Personal), curva mensual, 200 órdenes de compra y proveedores.',
    accent: '#EA580C',
  },
  {
    icon: '📜',
    title: 'Informe de Certificados y Avales Minciencias',
    aiType: 'certificates',
    desc: 'Certificados y avales expedidos por tipología Minciencias, origen editorial (Sello Unisimón vs. Externa), firmas en Vicerrectoría y verificación QR.',
    accent: '#09843B',
  },
  {
    icon: '👥',
    title: 'Informe de Equipo y Cumplimiento SLA',
    aiType: 'team',
    desc: 'Evaluación ponderada del equipo editorial frente a la media grupal, cumplimiento SLA, comparativo interanual y desempeño por facultad asignada.',
    accent: '#0F172A',
  },
  {
    icon: '🏫',
    title: 'Informe Escuela de Editores (PEC — SI2)',
    aiType: 'editors_school',
    desc: 'Balance de las 3 cohortes de formación editorial (2024–2026), semilleros certificados, pasantía PEC en revistas USB y diversidad disciplinar.',
    accent: '#0891B2',
  },
  {
    icon: '📊',
    title: 'Informe Ejecutivo Integral 360°',
    aiType: 'executive',
    desc: 'Síntesis ejecutiva holística de toda la gestión del Departamento de Publicaciones para Rectoría, Vicerrectoría de Investigación y Consejo Académico.',
    accent: '#04391B',
  },
  {
    icon: '🎯',
    title: 'Análisis Estratégico Personalizado',
    aiType: 'custom',
    desc: 'Formula tu propia consulta o cruce analítico y genera un informe ejecutivo a medida con datos institucionales en tiempo real.',
    accent: '#475569',
  },
];

type ReportsTab = 'ejecutivo' | 'minciencias_audit' | 'boletin_vice' | 'cna_ods' | 'ia';

function ReportsTabSync({ onTab }: { onTab: (t: ReportsTab) => void }) {
  const sp = useSearchParams();
  const t = sp.get('tab');
  useEffect(() => {
    if (t === 'boletin_vice' || t === 'cna_ods' || t === 'ia' || t === 'ejecutivo' || t === 'minciencias_audit') {
      onTab(t);
    }
  }, [t, onTab]);
  return null;
}

export default function ReportsPage() {
  const { profile, allowedReportTypes } = useAuth();
  const isAiOnlyReports = profile?.role === 'coord_proyectos';
  const visibleReports = REPORTS.filter(r => allowedReportTypes.includes(r.aiType));
  const canGenerateExecutive = !isAiOnlyReports && allowedReportTypes.includes('executive');
  const [activeTab, setActiveTab] = useState<ReportsTab>('ejecutivo');
  const effectiveTab: ReportsTab = isAiOnlyReports ? 'ia' : activeTab;
  const [aiOpen, setAiOpen] = useState(false);
  const [selectedType, setSelectedType] = useState('apc');
  const [selectedPeriod, setSelectedPeriod] = useState<number>(1);

  const openAI = (type: string, periodYears: number = 1) => {
    setSelectedType(type);
    setSelectedPeriod(periodYears);
    setAiOpen(true);
  };

  return (
    <div className="page-container">
      <Suspense fallback={null}>
        <ReportsTabSync onTab={setActiveTab} />
      </Suspense>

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
          <BarChart3 size={265} />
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
            <BarChart3 size={14} /> {isAiOnlyReports ? 'INFORMES CON IA · APC, SIMILITUD Y TRADUCCIONES' : 'INTELIGENCIA INSTITUCIONAL · VICERRECTORÍA, CNA & AGENDA 2030'}
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            {isAiOnlyReports ? 'Informes con IA: Pagos APC, Similitud y Traducciones' : 'Centro de Informes Ejecutivos, Vicerrectoría y CNA'}
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            {isAiOnlyReports
              ? 'Generador de informes ejecutivos asistidos por IA para el seguimiento de Pagos APC, revisiones de Similitud Compilatio y Traducciones ENAGO.'
              : 'Informes oficiales para Vicerrectoría de Investigación (consolidado Word/Excel y Boletín Ejecutivo diagramado de 8 páginas), dossiers CNA para los 34 programas académicos, radar de los 17 ODS e informes con IA.'}
          </p>
        </div>

        {/* Tarjeta Informe Destacado de Vicerrectoría */}
        {!isAiOnlyReports && (
          <div
            style={{
              zIndex: 1,
              background: 'rgba(255, 255, 255, 0.14)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(255, 255, 255, 0.28)',
              borderRadius: '16px',
              padding: '16px 20px',
              minWidth: '305px',
            }}
          >
            <div style={{ fontSize: '10.5px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.8px', color: '#A7F3D0', marginBottom: '6px' }}>
              ENTREGABLE VICERRECTORÍA DE INVESTIGACIÓN
            </div>
            <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#FFFFFF', marginBottom: '10px' }}>
              Boletín Ejecutivo de Gestión Editorial · 8 Págs.
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setActiveTab('boletin_vice')}
                style={{
                  padding: '7px 12px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#FFFFFF',
                  color: '#064E24',
                  fontWeight: 800,
                  fontSize: '12px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <BookOpen size={13} /> Abrir Informe Diagramado
              </button>
              <a
                href="/boletin/Boletin_Gestion_Editorial_Unisimon_2026.pdf"
                download="Informe_Boletin_Editorial_Vicerrectoria_2026.pdf"
                style={{
                  padding: '7px 12px',
                  borderRadius: '8px',
                  background: 'rgba(255,255,255,0.16)',
                  border: '1px solid rgba(255,255,255,0.32)',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: '12px',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <Download size={13} /> PDF Oficial
              </a>
            </div>
          </div>
        )}
      </div>

      {/* ─── PESTAÑAS SEGMENTADAS + ACCIÓN RÁPIDA IA ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
          {(isAiOnlyReports
            ? [{ id: 'ia' as const, label: `Informes con IA (${visibleReports.length})`, icon: Sparkles }]
            : [
                { id: 'ejecutivo' as const, label: 'Informes Vicerrectoría & Simulador', icon: FileText },
                { id: 'minciencias_audit' as const, label: 'Auditor Preventivo Minciencias & Metri-K', icon: ShieldCheck },
                { id: 'boletin_vice' as const, label: 'Boletín Ejecutivo Vicerrectoría (8 Págs.)', icon: BookOpen },
                { id: 'cna_ods' as const, label: 'Dossiers CNA (34 Prog.) & 17 ODS', icon: Globe },
                { id: 'ia' as const, label: `Informes con IA (${visibleReports.length})`, icon: Sparkles },
              ]
          ).map((t) => {
            const Icon = t.icon;
            const active = effectiveTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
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

        {canGenerateExecutive && (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => openAI('executive', 0)}
              style={{
                padding: '8.5px 14px',
                borderRadius: '10px',
                background: 'white',
                border: '1px solid #CBD5E1',
                color: '#0F172A',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Calendar size={14} color="#475569" /> Ejecutivo Histórico IA
            </button>
            <button
              type="button"
              onClick={() => openAI('executive', 1)}
              style={{
                padding: '9px 16px',
                borderRadius: '10px',
                background: '#09843B',
                border: 'none',
                color: 'white',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 4px 12px rgba(9,132,59,0.22)',
              }}
            >
              <Sparkles size={15} /> Informe Ejecutivo IA (2026)
            </button>
          </div>
        )}
      </div>

      <div>
        {effectiveTab === 'ejecutivo' && (
          <ExecutiveIntelligenceCenter onOpenBoletinVicerrectoria={() => setActiveTab('boletin_vice')} />
        )}

        {effectiveTab === 'minciencias_audit' && <MincienciasPreventiveAuditor defaultKind="ALL" />}

        {effectiveTab === 'boletin_vice' && <BoletinEditorial2026 />}

        {effectiveTab === 'cna_ods' && <CnaAndSdgIntelligencePanel />}

        {effectiveTab === 'ia' && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
              gap: '18px',
            }}
          >
            {visibleReports.map((report, i) => (
              <div
                key={i}
                style={{
                  background: 'white',
                  borderRadius: '16px',
                  border: '1px solid var(--gray-200)',
                  borderLeft: `4px solid ${report.accent}`,
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
                }}
              >
                <div style={{ padding: '20px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '13px' }}>
                      <div
                        style={{
                          width: '44px',
                          height: '44px',
                          borderRadius: '12px',
                          background: '#F8FAFC',
                          border: '1px solid #E2E8F0',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '22px',
                          flexShrink: 0,
                        }}
                      >
                        {report.icon}
                      </div>
                      <div style={{ flex: 1 }}>
                        <h3 style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                          {report.title}
                        </h3>
                        <p style={{ fontSize: '12px', color: '#64748B', marginTop: '6px', lineHeight: 1.5 }}>
                          {report.desc}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', marginTop: '16px', paddingTop: '14px', borderTop: '1px solid #F1F5F9' }}>
                    <button
                      type="button"
                      onClick={() => openAI(report.aiType, 1)}
                      style={{
                        flex: 1,
                        background: '#09843B',
                        color: '#fff',
                        border: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        fontWeight: 700,
                        borderRadius: '9px',
                        padding: '8.5px 12px',
                        fontSize: '12px',
                        cursor: 'pointer',
                      }}
                    >
                      <Sparkles size={13} /> Vigencia 2026
                    </button>

                    <button
                      type="button"
                      onClick={() => openAI(report.aiType, 0)}
                      style={{
                        background: 'white',
                        color: '#334155',
                        border: '1px solid #CBD5E1',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '5px',
                        fontWeight: 700,
                        borderRadius: '9px',
                        padding: '8.5px 12px',
                        fontSize: '12px',
                        cursor: 'pointer',
                      }}
                    >
                      <Calendar size={12} /> Histórico
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <AIReportGenerator
        isOpen={aiOpen}
        onClose={() => setAiOpen(false)}
        initialType={selectedType}
        initialPeriodYears={selectedPeriod}
      />
    </div>
  );
}
