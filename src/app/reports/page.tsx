'use client';

import { useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { Sparkles, FileText, Download, Calendar, Receipt, BookOpen, ExternalLink } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

const AIReportGenerator = dynamic(() => import('@/components/AIReportGenerator'), { ssr: false });
const ExecutiveIntelligenceCenter = dynamic(() => import('@/components/ExecutiveIntelligenceCenter'), { ssr: false });

const REPORTS = [
  {
    icon: '🔬', title: 'Informe de Similitud (Compilatio), Artículos y Metri-K', aiType: 'articulos',
    desc: 'Consolidado anual de revisiones en Compilatio Magister+ (similitud ≤20%, detección de IA y textos sospechosos en artículos y tesis), evaluación anti-depredadoras, cotizaciones ENAGO, pagos APC y trazabilidad.',
    gradient: 'linear-gradient(135deg, #064E24, #0F766E)',
    leader: 'Departamento de Publicaciones · Compilatio & Metri-K',
  },
  {
    icon: '🧾', title: 'Informe de Pagos APC', aiType: 'apc',
    desc: 'Monitoreo de la bolsa de presupuesto anual, financiamiento de cargos de procesamiento de artículos, métricas de alto impacto (Q1/Q2), costos promedio y ranking de autores beneficiarios.',
    gradient: 'linear-gradient(135deg, #064E24, #09843B)',
    leader: 'Fernando Alberto Peñaranda',
  },
  {
    icon: '🌐', title: 'Informe de Traducciones', aiType: 'translations',
    desc: 'Control del depósito prepagado con ENAGO: saldo del paquete vigente, cierre anual, servicios descontados, costo por palabra, investigadores, facultades y cuartiles (USD).',
    gradient: 'linear-gradient(135deg, #1E1B4B, #3730A3 55%, #0E7490)',
    leader: 'Fernando Alberto Peñaranda',
  },
  {
    icon: '📚', title: 'Informe de Libros', aiType: 'books',
    desc: 'Producción de libros y capítulos por año, tipo, formato. Tendencias, comparaciones anuales y recomendaciones.',
    gradient: 'linear-gradient(135deg, #1B5E20, #2E7D32)',
  },
  {
    icon: '📰', title: 'Informe de Revistas', aiType: 'journals',
    desc: 'Estado de indexación, cuartiles Scopus, categorías Publindex, periodicidad y visibilidad.',
    gradient: 'linear-gradient(135deg, #1565C0, #1E88E5)',
  },
  {
    icon: '🎓', title: 'Informe de Mentorías', aiType: 'mentoring',
    desc: 'Acompañamiento a investigadores: sesiones por mentor, facultad, adopción de plataforma y vínculos grupales.',
    gradient: 'linear-gradient(135deg, #00695C, #26A69A)',
  },
  {
    icon: '🎤', title: 'Informe de Jornadas Académicas', aiType: 'jornadas',
    desc: 'Balance integral de las Jornadas de Fortalecimiento de la Investigación y Divulgación Científica: asistencia por sesión, tasa de certificación (≥80%), cobertura por facultades/sedes/grupos, evaluación de ponentes y radar temático para futuras ediciones.',
    gradient: 'linear-gradient(135deg, #2E1065, #5B21B6 55%, #09843B)',
    leader: 'PhD. Nataly Galán · MSc. Jorge Navarro · Esp. Heidy Borja',
  },
  {
    icon: '💰', title: 'Informe Financiero y Ejecución Presupuestal (DataWave)', aiType: 'finances',
    desc: 'Ejecución presupuestal oficial del Centro de Costo 340201008 (Publicaciones, Funcionamiento y Personal), curva mensual Ene–Nov, 200 órdenes de compra (2021–2026) y proveedores.',
    gradient: 'linear-gradient(135deg, #E65100, #FB8C00)',
  },
  {
    icon: '📜', title: 'Informe de Certificados', aiType: 'certificates',
    desc: 'Certificados generados por tipo, libro, período. Estadísticas de emisión y destinatarios.',
    gradient: 'linear-gradient(135deg, #4E342E, #8D6E63)',
  },
  {
    icon: '👥', title: 'Informe de Equipo Editorial', aiType: 'team',
    desc: 'Estructura de talento humano, distribución de roles, asignación de revistas a editores y capacidad operativa.',
    gradient: 'linear-gradient(135deg, #00838F, #00ACC1)',
  },
  {
    icon: '🏫', title: 'Informe Escuela de Editores', aiType: 'editors_school',
    desc: 'Progreso de formación editorial: módulos completados, asistencia y evaluaciones.',
    gradient: 'linear-gradient(135deg, #283593, #5C6BC0)',
  },
  {
    icon: '📊', title: 'Informe Ejecutivo General', aiType: 'executive',
    desc: 'Resumen holístico de toda la gestión editorial: libros, revistas, mentorías, certificados, equipo y finanzas en un solo informe.',
    gradient: 'linear-gradient(135deg, #6A1B9A, #AB47BC)',
  },
  {
    icon: '🎯', title: 'Análisis Personalizado', aiType: 'custom',
    desc: 'Escribe tu propia pregunta o tema de análisis y la IA generará un informe a medida.',
    gradient: 'linear-gradient(135deg, #37474F, #546E7A)',
  },
];

export default function ReportsPage() {
  const { allowedReportTypes } = useAuth();
  const visibleReports = REPORTS.filter(r => allowedReportTypes.includes(r.aiType));
  const canGenerateExecutive = allowedReportTypes.includes('executive');
  const [aiOpen, setAiOpen] = useState(false);
  const [selectedType, setSelectedType] = useState('apc');
  const [selectedPeriod, setSelectedPeriod] = useState<number>(1); // Default: 1 (año en curso)

  const openAI = (type: string, periodYears: number = 1) => {
    setSelectedType(type);
    setSelectedPeriod(periodYears);
    setAiOpen(true);
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h2>Informes</h2>
          <p>Generación de informes inteligentes con datos en tiempo real y asistencia de IA</p>
        </div>
      </div>

      <div className="page-content">
        {/* Centro Ejecutivo Fase 5: Informes Oficiales 1-Clic, Simulador APC+ENAGO y Predictor 5 Revistas */}
        <ExecutiveIntelligenceCenter />

        {/* Featured Editorial Bulletin 2026 Card */}
        <div style={{
          background: 'linear-gradient(135deg, #032912 0%, #064E24 55%, #006D77 100%)',
          borderRadius: '16px',
          padding: '22px 28px',
          marginBottom: '20px',
          border: '1px solid rgba(212,175,55,0.45)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '18px',
          color: '#FFFFFF',
          boxShadow: '0 10px 28px -8px rgba(6, 78, 36, 0.35)',
        }}>
          <div style={{ maxWidth: '680px' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: 'rgba(255,255,255,0.14)', padding: '4px 12px', borderRadius: '20px', fontSize: '10.5px', fontWeight: 800, color: '#FDE68A', letterSpacing: '0.8px', textTransform: 'uppercase', marginBottom: '8px' }}>
              <BookOpen size={13} /> EDICIÓN ESPECIAL · AÑO 1 · N.º 1 · 8 PÁGINAS DIAGRAMADAS
            </div>
            <h3 style={{ fontSize: '20px', fontWeight: 800, margin: 0, color: '#FFFFFF' }}>
              Boletín de Gestión Editorial y Ciencia al Alcance de Todos · Balance 2026
            </h3>
            <p style={{ fontSize: '12.5px', color: 'rgba(255,255,255,0.86)', margin: '6px 0 0', lineHeight: 1.5 }}>
              Pieza editorial oficial en formato revista US Letter (8 páginas): libros y FILSAI San Andrés, récord de 269 artículos en Scopus, 87 apoyos APC ($684,3M COP), 126 auditorías Compilatio, traducciones ENAGO, Escuela de Editores, Jornadas, Mentorías y finanzas DataWave.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <Link
              href="/boletin"
              style={{
                padding: '10px 18px',
                borderRadius: '10px',
                background: '#FFFFFF',
                color: '#064E24',
                fontWeight: 800,
                fontSize: '13px',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 4px 14px rgba(0,0,0,0.18)',
              }}
            >
              <ExternalLink size={15} /> Abrir Visor Revista (3 Estilos)
            </Link>
            <a
              href="/boletin/Boletin_Gestion_Editorial_Unisimon_2026.pdf"
              download="Boletin_Gestion_Editorial_Unisimon_2026.pdf"
              style={{
                padding: '10px 16px',
                borderRadius: '10px',
                background: 'rgba(255,255,255,0.15)',
                border: '1px solid rgba(255,255,255,0.32)',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '12.5px',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Download size={14} /> Descargar PDF (8 Págs.)
            </a>
          </div>
        </div>

        {/* AI Banner */}
        <div style={{
          background: 'linear-gradient(135deg, #0D1F0D 0%, #1B5E20 50%, #2E7D32 100%)',
          borderRadius: '16px', padding: '28px 32px', marginBottom: '28px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexWrap: 'wrap', gap: '20px',
          position: 'relative', overflow: 'hidden',
        }}>
          {/* Decorative circles */}
          <div style={{
            position: 'absolute', top: '-40px', right: '-20px',
            width: '200px', height: '200px', borderRadius: '50%',
            background: 'rgba(255,255,255,0.05)',
          }} />
          <div style={{
            position: 'absolute', bottom: '-60px', right: '80px',
            width: '160px', height: '160px', borderRadius: '50%',
            background: 'rgba(255,255,255,0.03)',
          }} />

          <div style={{ position: 'relative', zIndex: 1, maxWidth: '580px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
              <div style={{
                width: '32px', height: '32px', borderRadius: '8px',
                background: 'rgba(255,255,255,0.15)', display: 'flex',
                alignItems: 'center', justifyContent: 'center',
              }}>
                <Sparkles size={16} color="#81C784" />
              </div>
              <span style={{ fontSize: '10px', fontWeight: 700, color: '#81C784', textTransform: 'uppercase', letterSpacing: '1.5px' }}>
                Actualizado · Informes con IA y Año en Curso
              </span>
            </div>
            <h3 style={{ color: '#fff', fontSize: '22px', fontWeight: 800, margin: 0 }}>
              Informes Inteligentes con IA
            </h3>
            <p style={{ color: 'rgba(255,255,255,0.8)', fontSize: '13px', margin: '6px 0 0', lineHeight: 1.5 }}>
              Genera balances ejecutivos, diagnósticos institucionales y proyecciones estratégicas para la vigencia actual o históricos multianuales.
            </p>
          </div>

          {canGenerateExecutive && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', zIndex: 1, minWidth: '260px' }}>
              <button
                onClick={() => openAI('executive', 1)}
                style={{
                  padding: '11px 20px', borderRadius: '10px',
                  background: 'white', color: '#1B5E20',
                  border: 'none', fontSize: '13px', fontWeight: 700,
                  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                  boxShadow: '0 4px 14px rgba(0,0,0,0.15)', transition: 'all 0.2s',
                }}
                onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-1px)'; }}
                onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; }}
              >
                <Sparkles size={16} color="#1B5E20" />
                Informe Ejecutivo: Año en Curso (2026)
              </button>

              <button
                onClick={() => openAI('executive', 0)}
                style={{
                  padding: '9px 16px', borderRadius: '10px',
                  background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,0.3)',
                  color: '#fff', fontSize: '12px', fontWeight: 600,
                  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                  backdropFilter: 'blur(10px)', transition: 'all 0.2s',
                }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.25)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.15)'; }}
              >
                <Calendar size={13} />
                Informe Ejecutivo Histórico Completo
              </button>
            </div>
          )}
        </div>

        {/* Report cards grid */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
          gap: '18px',
        }}>
          {visibleReports.map((report, i) => (
            <div
              key={i}
              style={{
                background: 'var(--card-bg)', borderRadius: '14px',
                border: '1px solid var(--gray-200)',
                overflow: 'hidden', transition: 'all 0.2s',
                display: 'flex', flexDirection: 'column',
                boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
              }}
            >
              {/* Color bar */}
              <div style={{ height: '4px', background: report.gradient }} />

              <div style={{ padding: '20px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
                    <span style={{ fontSize: '32px', lineHeight: 1 }}>{report.icon}</span>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                        <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--gray-800)', margin: 0 }}>
                          {report.title}
                        </h3>
                        {(report.aiType === 'translations' || report.aiType === 'jornadas') && (
                          <span style={{ fontSize: '9px', fontWeight: 800, background: '#DCFCE7', color: '#166534', padding: '2px 6px', borderRadius: '10px' }}>
                            NUEVO
                          </span>
                        )}
                      </div>
                      <p style={{ fontSize: '12px', color: 'var(--gray-500)', marginTop: '6px', lineHeight: 1.5 }}>
                        {report.desc}
                      </p>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '18px' }}>
                  {/* Option 1: Año en curso */}
                  <button
                    onClick={() => openAI(report.aiType, 1)}
                    style={{
                      background: report.gradient, color: '#fff',
                      border: 'none', display: 'flex', alignItems: 'center',
                      justifyContent: 'center', gap: '6px', fontWeight: 700,
                      borderRadius: '8px', padding: '8px 14px', fontSize: '12px',
                      cursor: 'pointer', transition: 'opacity 0.15s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.opacity = '0.9'; }}
                    onMouseLeave={e => { e.currentTarget.style.opacity = '1'; }}
                  >
                    <Sparkles size={13} />
                    Generar Año en Curso (2026)
                  </button>

                  {/* Option 2: Histórico o multianual */}
                  <button
                    onClick={() => openAI(report.aiType, 0)}
                    style={{
                      background: 'var(--gray-50)', color: 'var(--gray-700)',
                      border: '1px solid var(--gray-200)', display: 'flex', alignItems: 'center',
                      justifyContent: 'center', gap: '6px', fontWeight: 600,
                      borderRadius: '8px', padding: '6px 12px', fontSize: '11px',
                      cursor: 'pointer', transition: 'background 0.15s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'var(--gray-100)'; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'var(--gray-50)'; }}
                  >
                    <Calendar size={12} />
                    Histórico / Período Personalizado
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <AIReportGenerator
        isOpen={aiOpen}
        onClose={() => setAiOpen(false)}
        initialType={selectedType}
        initialPeriodYears={selectedPeriod}
      />
    </>
  );
}
