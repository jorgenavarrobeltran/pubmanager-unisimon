'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Settings,
  RefreshCw,
  Users,
  Building2,
  Briefcase,
  GraduationCap,
  ShieldCheck,
  Clock,
  Play,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

export default function SettingsPage() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';

  const [cronRuns, setCronRuns] = useState<any[]>([]);
  const [runningCronMode, setRunningCronMode] = useState<'nightly' | 'weekly_digest' | null>(null);
  const [cronFeedback, setCronFeedback] = useState<string | null>(null);

  const loadCronHistory = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await fetch('/api/cron/editorial-sync?history=1', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setCronRuns(json.runs || []);
      }
    } catch {
      // silent
    }
  }, [isAdmin]);

  useEffect(() => {
    loadCronHistory();
  }, [loadCronHistory]);

  const handleTriggerCronNow = async (mode: 'nightly' | 'weekly_digest') => {
    setRunningCronMode(mode);
    setCronFeedback(null);
    try {
      const res = await fetch('/api/cron/editorial-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      const data = await res.json();
      if (res.ok) {
        setCronFeedback(
          `✅ Job "${mode === 'weekly_digest' ? 'Corte Ejecutivo Semanal' : 'Sincronización Nocturna'}" completado en ${(Number(data.durationMs || 0) / 1000).toFixed(1)} s y registrado en PostgreSQL.`
        );
        await loadCronHistory();
      } else {
        setCronFeedback(`⚠️ ${data.error || 'No se pudo completar el job.'}`);
      }
    } catch {
      setCronFeedback('⚠️ Error de red ejecutando sincronización.');
    } finally {
      setRunningCronMode(null);
    }
  };

  const cards = [
    {
      icon: RefreshCw,
      title: 'Bases de Datos y Sincronización Viva',
      desc: 'Centro maestro para actualizar Elsevier Scopus, Google Scholar, portales OJS, Bonga, Scienti, SCImago y Cámara Colombiana del Libro.',
      href: '/settings/sync',
      accent: '#09843B',
      adminOnly: true,
    },
    {
      icon: Users,
      title: 'Usuarios, Roles y Permisos RBAC',
      desc: 'Administración de cuentas institucionales, asignación de roles operativos y matriz de acceso a módulos.',
      href: '/settings/users',
      accent: '#0891B2',
      adminOnly: true,
    },
    {
      icon: Building2,
      title: '6 Facultades Oficiales y Credenciales',
      desc: 'Estructura académica homologada (5 facultades + Departamento de Ciencias Sociales y Humanas) y gestores asignados.',
      href: '/team',
      accent: '#4F46E5',
    },
    {
      icon: Briefcase,
      title: 'Proveedores Editoriales y DataWave',
      desc: 'Directorio de proveedores contratados bajo el Centro de Costo 340201008 (corrección, diseño, impresión, ENAGO y APC).',
      href: '/finances',
      accent: '#EA580C',
    },
    {
      icon: GraduationCap,
      title: 'Directorio Maestro de Investigadores (762)',
      desc: 'Base unificada de docentes con cédula, ORCID, AU-ID Scopus, categoría Minciencias y trazabilidad de apoyos.',
      href: '/docentes',
      accent: '#0F172A',
    },
  ];

  const visibleCards = cards.filter((c) => !c.adminOnly || isAdmin);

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
          <Settings size={265} />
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
            <Settings size={14} /> ADMINISTRACIÓN DEL SISTEMA · ARQUITECTURA SUPABASE & APIS
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            Configuración General y Sincronización
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            Panel central de gobierno técnico de PubManager: conectores externos en vivo (Scopus, Scholar, OJS, Bonga, Scienti, Superfinanciera), automatización nocturna Cron y control RBAC.
          </p>
        </div>

        <div
          style={{
            zIndex: 1,
            background: 'rgba(255, 255, 255, 0.14)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(255, 255, 255, 0.28)',
            borderRadius: '16px',
            padding: '16px 20px',
            minWidth: '290px',
          }}
        >
          <div style={{ fontSize: '10.5px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.8px', color: '#A7F3D0', marginBottom: '5px' }}>
            SEGURIDAD & AUTOMATIZACIÓN
          </div>
          <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#FFFFFF', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ShieldCheck size={16} /> PostgreSQL + Cron 2:00 AM
          </div>
          <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.85)', marginTop: '4px' }}>
            13 roles RBAC · Cero archivos JSON estáticos
          </div>
        </div>
      </div>

      {/* ─── FRANJA DE ESTADO DEL SISTEMA ─── */}
      <div
        style={{
          background: 'white',
          borderRadius: '18px',
          border: '1px solid var(--gray-200)',
          padding: '20px 24px',
          marginBottom: '22px',
          boxShadow: '0 4px 20px rgba(0,0,0,0.035)',
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' }}>
          <div style={{ padding: '14px 16px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase' }}>Conectores Activos</div>
            <div style={{ fontSize: '25px', fontWeight: 900, color: '#09843B', marginTop: '4px', lineHeight: 1.1 }}>8 APIs</div>
            <div style={{ fontSize: '11.5px', color: '#166534', marginTop: '5px', fontWeight: 600 }}>Scopus · Scholar · OJS · Bonga · TRM</div>
          </div>
          <div style={{ padding: '14px 16px', background: '#F8FAFC', borderRadius: '12px', borderLeft: '4px solid #0F172A' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Unidades Académicas</div>
            <div style={{ fontSize: '25px', fontWeight: 900, color: '#0F172A', marginTop: '4px', lineHeight: 1.1 }}>6 Oficiales</div>
            <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '5px', fontWeight: 600 }}>5 Facultades + Ciencias Sociales</div>
          </div>
          <div style={{ padding: '14px 16px', background: '#ECFEFF', borderRadius: '12px', borderLeft: '4px solid #0891B2' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', textTransform: 'uppercase' }}>Programas CNA</div>
            <div style={{ fontSize: '25px', fontWeight: 900, color: '#0E7490', marginTop: '4px', lineHeight: 1.1 }}>34 Prog.</div>
            <div style={{ fontSize: '11.5px', color: '#155E75', marginTop: '5px', fontWeight: 600 }}>Barranquilla y Cúcuta homologados</div>
          </div>
          <div style={{ padding: '14px 16px', background: '#EEF2FF', borderRadius: '12px', borderLeft: '4px solid #4F46E5' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase' }}>Cron Nocturno</div>
            <div style={{ fontSize: '25px', fontWeight: 900, color: '#4338CA', marginTop: '4px', lineHeight: 1.1 }}>02:00 AM</div>
            <div style={{ fontSize: '11.5px', color: '#4338CA', marginTop: '5px', fontWeight: 600 }}>Diario + Corte Ejecutivo Lunes</div>
          </div>
        </div>
      </div>

      {/* ─── PANEL DE SINCRONIZACIÓN AUTOMÁTICA DESATENDIDA (CRON) Y BITÁCORA POSTGRESQL ─── */}
      {isAdmin && (
        <div className="card" style={{ padding: '22px 24px', marginBottom: '22px', border: '1px solid #BBF7D0' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '14px', marginBottom: '14px' }}>
            <div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: 800, color: '#065F46', textTransform: 'uppercase' }}>
                <Clock size={14} /> Motor Programado Desatendido (`vercel.json` · `0 7 * * *` UTC / 02:00 AM COL)
              </div>
              <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#0F172A', margin: '4px 0 2px' }}>
                Sincronización Automática Nocturna & Corte Ejecutivo Semanal
              </h2>
              <p style={{ fontSize: '12.5px', color: '#475569', margin: 0 }}>
                Actualiza diariamente TRM Superfinanciera, Scopus `AF-ID`, OJS 5 Revistas, Google Scholar y alertas SLA; cada lunes emite el resumen ejecutivo a Jefatura.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={runningCronMode !== null}
                onClick={() => handleTriggerCronNow('nightly')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '9px 14px',
                  borderRadius: '10px',
                  border: '1px solid #09843B',
                  background: 'white',
                  color: '#065F46',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                <Play size={14} />
                {runningCronMode === 'nightly' ? 'Sincronizando conectores...' : 'Ejecutar Sincronización Ahora'}
              </button>

              <button
                type="button"
                disabled={runningCronMode !== null}
                onClick={() => handleTriggerCronNow('weekly_digest')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '9px 15px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#09843B',
                  color: 'white',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                <Sparkles size={14} />
                {runningCronMode === 'weekly_digest' ? 'Generando corte...' : 'Disparar Corte Ejecutivo Semanal'}
              </button>
            </div>
          </div>

          {cronFeedback && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: '10px',
                background: '#ECFDF5',
                border: '1px solid #A7F3D0',
                color: '#065F46',
                fontSize: '12.5px',
                fontWeight: 700,
                marginBottom: '12px',
              }}
            >
              {cronFeedback}
            </div>
          )}

          {cronRuns.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Fecha / Hora</th>
                    <th>Job Programado</th>
                    <th>Origen</th>
                    <th>Estado</th>
                    <th>Duración</th>
                    <th>Resumen Operativo</th>
                  </tr>
                </thead>
                <tbody>
                  {cronRuns.slice(0, 6).map((r) => (
                    <tr key={r.id}>
                      <td style={{ fontSize: '12px', fontWeight: 700 }}>
                        {new Date(r.started_at).toLocaleString('es-CO')}
                      </td>
                      <td style={{ fontSize: '12px', fontWeight: 700 }}>{r.job_name}</td>
                      <td style={{ fontSize: '11.5px', color: '#475569' }}>
                        {r.trigger_source === 'vercel_cron' ? 'Automático Vercel Cron' : 'Manual Jefatura'}
                      </td>
                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '11px',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            background: r.status === 'completed' ? '#DCFCE7' : '#FEF2F2',
                            color: r.status === 'completed' ? '#166534' : '#991B1B',
                          }}
                        >
                          {r.status === 'completed' ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
                          {r.status}
                        </span>
                      </td>
                      <td style={{ fontSize: '12px' }}>
                        {r.duration_ms ? `${(r.duration_ms / 1000).toFixed(1)} s` : '—'}
                      </td>
                      <td style={{ fontSize: '11.5px', color: '#334155' }}>
                        TRM: {r.summary?.steps?.trm?.usdCop ? `$${Number(r.summary.steps.trm.usdCop).toLocaleString('es-CO')}` : 'OK'} ·
                        Scopus 2026: {r.summary?.steps?.scopus?.year2026 ?? 'OK'} ·
                        Alertas SLA: {r.summary?.steps?.slaAlerts?.emitted ?? 0}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ─── TARJETAS DE MÓDULOS DE CONFIGURACIÓN ─── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: '18px' }}>
        {visibleCards.map((item, i) => {
          const Icon = item.icon;
          return (
            <Link key={i} href={item.href} style={{ textDecoration: 'none', color: 'inherit' }}>
              <div
                style={{
                  background: 'white',
                  borderRadius: '16px',
                  border: '1px solid var(--gray-200)',
                  borderLeft: `4px solid ${item.accent}`,
                  padding: '22px',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
                  cursor: 'pointer',
                }}
              >
                <div>
                  <div
                    style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '12px',
                      background: '#ECFDF5',
                      border: '1px solid #A7F3D0',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginBottom: '14px',
                    }}
                  >
                    <Icon size={21} color="#09843B" />
                  </div>
                  <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A', margin: 0 }}>{item.title}</h3>
                  <p style={{ fontSize: '12.5px', color: '#64748B', marginTop: '6px', lineHeight: 1.55 }}>{item.desc}</p>
                </div>
                <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px solid #F1F5F9', fontSize: '12px', fontWeight: 800, color: '#09843B', display: 'flex', justifyContent: 'space-between' }}>
                  <span>Abrir configuración</span>
                  <span>→</span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
