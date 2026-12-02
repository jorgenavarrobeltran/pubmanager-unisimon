'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import {
  BookOpen,
  Library,
  Award,
  TrendingUp,
  ExternalLink,
  RefreshCw,
  Clock,
  Receipt,
  Languages,
  AlertTriangle,
  ShieldCheck,
  DollarSign,
  Globe,
} from 'lucide-react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import DashboardTasks from '@/components/DashboardTasks';
import { readInstantClientCache, writeInstantClientCache } from '@/lib/clientFastCache';

const AlertsPanel = dynamic(() => import('@/components/AlertsPanel'), { ssr: false });

const fmtCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0);

const fmtUSD = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n || 0);

export default function DashboardPage() {
  const { profile, hasAccess } = useAuth();
  const canSeeFinances = hasAccess('finances') || hasAccess('apc');
  const canSeeJournals = hasAccess('journals');
  const canSeePlanner = hasAccess('planner');
  const canSeeAlerts =
    profile?.role === 'admin' || profile?.role === 'director' || profile?.role === 'editor_libros' || profile?.role === 'editor_revista';

  const cacheKey = `command-center:${profile?.id || 'anon'}`;
  const [data, setData] = useState<any>(() => readInstantClientCache(cacheKey));
  const [loading, setLoading] = useState<boolean>(() => !readInstantClientCache(cacheKey));

  useEffect(() => {
    const cached = readInstantClientCache(cacheKey);
    if (cached) {
      setData(cached);
      setLoading(false);
    }
    fetch('/api/command-center', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json) {
          writeInstantClientCache(cacheKey, json);
          setData(json);
        }
      })
      .finally(() => setLoading(false));
  }, [cacheKey]);

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div style={{ textAlign: 'center', color: 'var(--gray-500)' }}>
          <RefreshCw size={28} color="var(--primary)" style={{ margin: '0 auto 10px' }} />
          <p style={{ fontWeight: 700, color: 'var(--gray-800)' }}>Cargando Centro de Comando Ejecutivo 360°...</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="page-content">
        <div className="card" style={{ padding: '28px', textAlign: 'center' }}>
          No se pudo cargar el pulso operativo. <Link href="/mi-panel">Ir a Mi Panel 360°</Link>
        </div>
      </div>
    );
  }

  const sc = data.scopusLive || {};
  const bg = data.budgets || {};
  const sla = data.slaPulse || {};
  const afid = data.afidRadar || {};
  const bks = data.booksOverview || {};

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
          <Globe size={265} />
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
            <Globe size={14} /> PULSO OPERATIVO EN VIVO · DEPARTAMENTO DE PUBLICACIONES
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            Centro de Comando Ejecutivo 360°
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            Pulso institucional en tiempo real: producción científica en Scopus (AF-ID), ejecución de bolsas APC y ENAGO, compras DataWave, cumplimiento SLA del equipo, 5 revistas OJS y Sello Editorial.
          </p>
        </div>

        {/* Tarjeta Usuario / Jefatura Conectada */}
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
            minWidth: '315px',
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
            {(profile?.full_name || 'JN')
              .split(' ')
              .slice(0, 2)
              .map((w: string) => w[0])
              .join('')
              .toUpperCase()}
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
                SESIÓN ACTIVA · UNISIMÓN
              </span>
            </div>
            <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#FFFFFF' }}>
              {profile?.full_name || 'Jorge Armando Navarro Beltrán'}
            </div>
            <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.86)' }}>
              SLA Equipo: {sla.compliancePct}% · {sc.y2026} pubs Scopus 2026
            </div>
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.72)', marginTop: '2px' }}>
              {profile?.email || 'jorge.navarro@unisimon.edu.co'}
            </div>
          </div>
        </div>
      </div>

      <div>
        {/* Radar Estratégico Matutino Homologado */}
        {canSeeFinances && (bg.apcExecutionPct >= 90 || afid.activeCases > 0) && (
          <div
            style={{
              marginBottom: '20px',
              padding: '14px 20px',
              borderRadius: '16px',
              background: '#FFFBEB',
              color: '#78350F',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '14px',
              flexWrap: 'wrap',
              border: '1px solid #FDE68A',
              borderLeft: '4px solid #D97706',
              boxShadow: '0 2px 10px rgba(217, 119, 6, 0.06)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: '280px' }}>
              <AlertTriangle size={20} color="#D97706" style={{ flexShrink: 0 }} />
              <div style={{ fontSize: '12.5px', lineHeight: 1.5, color: '#78350F' }}>
                <strong style={{ color: '#92400E' }}>Radar Estratégico Hoy:</strong> Bolsa APC 2026 al{' '}
                <strong>{bg.apcExecutionPct}%</strong> (saldo libre: <strong>{fmtCOP(bg.apcAvailableCOP)}</strong> — priorizar convenios{' '}
                <em>Read & Publish</em>) ·{' '}
                <strong>{afid.activeCases} artículos financiados</strong> en gestión de recuperación <code>AF-ID</code> (
                <strong>{fmtCOP(afid.recoverableCOP)}</strong> · {afid.recoverableCitations} citas Scopus).
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <Link
                href="/apc"
                style={{
                  padding: '7.5px 13px',
                  borderRadius: '9px',
                  background: '#09843B',
                  color: 'white',
                  fontSize: '12px',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Bolsa APC →
              </Link>
              <Link
                href="/scopus"
                style={{
                  padding: '7.5px 13px',
                  borderRadius: '9px',
                  background: 'white',
                  border: '1px solid #CBD5E1',
                  color: '#0F172A',
                  fontSize: '12px',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Scopus & AF-ID →
              </Link>
              <Link
                href="/reports"
                style={{
                  padding: '7.5px 13px',
                  borderRadius: '9px',
                  background: 'white',
                  border: '1px solid #CBD5E1',
                  color: '#0F172A',
                  fontSize: '12px',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Informes 1-Clic →
              </Link>
            </div>
          </div>
        )}

        {/* ─── FRANJA EJECUTIVA DE 6 KPIs EN VIVO (1 CLIC A CADA MÓDULO) ─── */}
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
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '13px' }}>
            <Link href="/scopus" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div style={{ padding: '14px 15px', background: '#F8FAFC', borderRadius: '12px', borderLeft: '4px solid #0F172A', height: '100%' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  Producción Scopus
                </div>
                <div style={{ fontSize: '25px', fontWeight: 900, color: '#0F172A', marginTop: '4px', lineHeight: 1.1 }}>
                  {sc.y2026}{' '}
                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#64748B' }}>en 2026</span>
                </div>
                <div style={{ fontSize: '11px', color: '#475569', marginTop: '5px', fontWeight: 600 }}>
                  {sc.y2025} en 2025 · {Number(sc.total2020_2026 || 0).toLocaleString('es-CO')} acum.
                </div>
              </div>
            </Link>

            {canSeeFinances && (
              <Link href="/apc" style={{ textDecoration: 'none', color: 'inherit' }}>
                <div style={{ padding: '14px 15px', background: bg.apcExecutionPct >= 90 ? '#FFFBEB' : '#F0FDF4', borderRadius: '12px', borderLeft: `4px solid ${bg.apcExecutionPct >= 90 ? '#D97706' : '#09843B'}`, height: '100%' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: bg.apcExecutionPct >= 90 ? '#92400E' : '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Bolsa APC 2026 ({bg.apcExecutionPct}%)
                  </div>
                  <div style={{ fontSize: '21px', fontWeight: 900, color: bg.apcExecutionPct >= 90 ? '#B45309' : '#09843B', marginTop: '4px', lineHeight: 1.1 }}>
                    {fmtCOP(bg.apcAvailableCOP)}
                  </div>
                  <div style={{ fontSize: '11px', color: bg.apcExecutionPct >= 90 ? '#92400E' : '#166534', marginTop: '5px', fontWeight: 600 }}>
                    libres · {bg.apcCount2026} apoyos gestionados
                  </div>
                </div>
              </Link>
            )}

            {canSeeFinances && (
              <Link href="/traducciones" style={{ textDecoration: 'none', color: 'inherit' }}>
                <div style={{ padding: '14px 15px', background: '#EEF2FF', borderRadius: '12px', borderLeft: '4px solid #4F46E5', height: '100%' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Saldo Prepagado ENAGO
                  </div>
                  <div style={{ fontSize: '24px', fontWeight: 900, color: '#4338CA', marginTop: '4px', lineHeight: 1.1 }}>
                    {fmtUSD(bg.enagoAvailableUSD)}
                  </div>
                  <div style={{ fontSize: '11px', color: '#4338CA', marginTop: '5px', fontWeight: 600 }}>
                    {bg.enagoOrders2026} órdenes gestionadas en 2026
                  </div>
                </div>
              </Link>
            )}

            {(() => {
              const slaCard = (
                <div style={{ padding: '14px 15px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B', height: '100%' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Cumplimiento SLA Equipo
                  </div>
                  <div style={{ fontSize: '25px', fontWeight: 900, color: '#09843B', marginTop: '4px', lineHeight: 1.1 }}>
                    {sla.compliancePct}%
                  </div>
                  <div style={{ fontSize: '11px', color: '#166534', marginTop: '5px', fontWeight: 600 }}>
                    Prom. {sla.avgDays} días · {sla.overdueOpenCount} alertas abiertas
                  </div>
                </div>
              );
              return hasAccess('team') ? (
                <Link href="/team" style={{ textDecoration: 'none', color: 'inherit' }}>{slaCard}</Link>
              ) : slaCard;
            })()}

            {(() => {
              const booksCard = (
                <div style={{ padding: '14px 15px', background: '#ECFEFF', borderRadius: '12px', borderLeft: '4px solid #0891B2', height: '100%' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Sello Editorial & Bonga
                  </div>
                  <div style={{ fontSize: '25px', fontWeight: 900, color: '#0E7490', marginTop: '4px', lineHeight: 1.1 }}>
                    {bks.totalBooks}
                  </div>
                  <div style={{ fontSize: '11px', color: '#155E75', marginTop: '5px', fontWeight: 600 }}>
                    {bks.bongaLinked} en Bonga · {bks.physicalEditions} impresos
                  </div>
                </div>
              );
              return hasAccess('books') ? (
                <Link href="/books" style={{ textDecoration: 'none', color: 'inherit' }}>{booksCard}</Link>
              ) : booksCard;
            })()}

            {canSeeFinances ? (
              hasAccess('finances') ? (
                <Link href="/finances" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <div style={{ padding: '14px 15px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C', height: '100%' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                      Compras DataWave 2026
                    </div>
                    <div style={{ fontSize: '21px', fontWeight: 900, color: '#C2410C', marginTop: '4px', lineHeight: 1.1 }}>
                      {fmtCOP(bg.datawave2026COP)}
                    </div>
                    <div style={{ fontSize: '11px', color: '#9A3412', marginTop: '5px', fontWeight: 600 }}>
                      {bg.datawavePoCount2026} OC en 2026 · {fmtCOP(bg.booksLinkedCostCOP)} libros
                    </div>
                  </div>
                </Link>
              ) : (
                <Link href="/apc" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <div style={{ padding: '14px 15px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C', height: '100%' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                      Fondo APC Ejecutado
                    </div>
                    <div style={{ fontSize: '21px', fontWeight: 900, color: '#C2410C', marginTop: '4px', lineHeight: 1.1 }}>
                      {fmtCOP(bg.apcExecutedCOP)}
                    </div>
                    <div style={{ fontSize: '11px', color: '#9A3412', marginTop: '5px', fontWeight: 600 }}>
                      {bg.apcPaidArticles2026 || 0} artículos financiados en 2026
                    </div>
                  </div>
                </Link>
              )
            ) : (() => {
              const inboxCard = (
                <div style={{ padding: '14px 15px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C', height: '100%' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Bandeja Operativa Activa
                  </div>
                  <div style={{ fontSize: '25px', fontWeight: 900, color: '#C2410C', marginTop: '4px', lineHeight: 1.1 }}>
                    {data.activeArticleInboxCount + data.certsPendingSignatureCount}
                  </div>
                  <div style={{ fontSize: '11px', color: '#9A3412', marginTop: '5px', fontWeight: 600 }}>
                    {data.activeArticleInboxCount} artículos · {data.certsPendingSignatureCount} avales
                  </div>
                </div>
              );
              return hasAccess('certificates') ? (
                <Link href="/certificates" style={{ textDecoration: 'none', color: 'inherit' }}>{inboxCard}</Link>
              ) : inboxCard;
            })()}
          </div>
        </div>

        {/* Fila Intermedia: 5 Revistas Científicas en Vivo + Últimos Artículos Scopus */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '20px', marginBottom: '24px' }}>
          {canSeeJournals && (
            <div className="card" style={{ padding: '20px 22px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <BookOpen size={18} color="#1565C0" /> Las 5 Revistas Científicas Unisimón
                </h3>
                <Link href="/journals" style={{ fontSize: '12px', fontWeight: 800, color: '#09843B', textDecoration: 'none' }}>
                  Abrir Predictor & Endogamia →
                </Link>
              </div>
              <div style={{ display: 'grid', gap: '8px' }}>
                {(data.journalsCards || []).map((j: any) => (
                  <Link
                    key={j.id}
                    href={`/journals/${j.id}`}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      textDecoration: 'none',
                      color: 'inherit',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '13px', color: '#0F172A' }}>{j.name}</div>
                      <div style={{ fontSize: '11px', color: '#64748B' }}>
                        ISSN {j.issn} · Índice h Scholar: <strong>{j.hIndex}</strong>
                        {j.citeScoreTracker ? ` · Tracker 2026: ${j.citeScoreTracker}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      {j.scopusQuartile && (
                        <span style={{ padding: '3px 8px', borderRadius: '999px', background: '#DCFCE7', color: '#15803D', fontSize: '11px', fontWeight: 800 }}>
                          Scopus {j.scopusQuartile}
                        </span>
                      )}
                      <span style={{ padding: '3px 8px', borderRadius: '999px', background: '#EFF6FF', color: '#1D4ED8', fontSize: '11px', fontWeight: 800 }}>
                        Publindex {j.publindexCategory}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Últimos artículos detectados en vivo en Elsevier Scopus */}
          <div className="card" style={{ padding: '20px 22px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px', flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '7px' }}>
                <TrendingUp size={18} color="#09843B" /> Últimas Publicaciones Indexadas en Scopus (AF-ID)
              </h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Link
                  href="/scopus"
                  style={{ fontSize: '12px', fontWeight: 800, color: '#09843B', textDecoration: 'none' }}
                >
                  Ver las 2.412 en Scopus →
                </Link>
                <a
                  href="https://bonga.unisimon.edu.co"
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: '12px', fontWeight: 700, color: '#0284C7', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                >
                  Bonga <ExternalLink size={12} />
                </a>
              </div>
            </div>
            <div style={{ display: 'grid', gap: '9px' }}>
              {(sc.latestArticles || []).map((art: any) => (
                <div key={art.eid || art.title} style={{ padding: '10px 12px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: '12px' }}>
                  <div style={{ fontWeight: 800, color: '#0F172A', lineHeight: 1.35 }}>{art.title}</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px', marginTop: '5px', fontSize: '11px', color: '#64748B' }}>
                    <span>
                      <strong style={{ color: '#0F766E' }}>{art.journal}</strong>
                      {art.creator ? ` · ${art.creator}` : ''} ({art.coverDate ? art.coverDate.slice(0, 7) : art.year || '2026'})
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {art.quartile && (
                        <span style={{ padding: '1px 6px', borderRadius: '6px', background: '#DCFCE7', color: '#166534', fontWeight: 800, fontSize: '10.5px' }}>
                          {art.quartile}
                        </span>
                      )}
                      {Array.isArray(art.sdgGoals) && art.sdgGoals.length > 0 && (
                        <span style={{ padding: '1px 6px', borderRadius: '6px', background: '#EEF2FF', color: '#3730A3', fontWeight: 800, fontSize: '10.5px' }}>
                          {art.sdgGoals.map((g: number) => `ODS ${g}`).join('·')}
                        </span>
                      )}
                      {art.eid && String(art.eid).startsWith('2-s2.0-') && (
                        <a
                          href={`https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(art.eid)}&origin=resultslist`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: '#C2410C', fontWeight: 800, textDecoration: 'none' }}
                        >
                          Scopus ↗
                        </a>
                      )}
                      {art.doi && (
                        <a href={`https://doi.org/${String(art.doi).replace(/^https?:\/\/doi\.org\//i, '')}`} target="_blank" rel="noreferrer" style={{ color: '#1D4ED8', fontWeight: 800, textDecoration: 'none' }}>
                          DOI ↗
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Alertas Inteligentes y Tareas del Planificador */}
        {canSeeAlerts && <AlertsPanel />}
        {canSeePlanner && <DashboardTasks />}
      </div>
    </div>
  );
}
