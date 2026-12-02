'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { ShieldCheck, Users, Plus, Search, Award, AlertTriangle, CheckCircle2, Globe } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

export default function PeerBankAndEndogamyPanel() {
  const { hasAccess } = useAuth();
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showAddReviewer, setShowAddReviewer] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [saving, setSaving] = useState(false);

  // Add Reviewer form
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [institution, setInstitution] = useState('');
  const [country, setCountry] = useState('México');
  const [highestDegree, setHighestDegree] = useState('Doctorado (PhD)');
  const [orcid, setOrcid] = useState('');
  const [specialtyArea, setSpecialtyArea] = useState('Ciencias Sociales y Jurídicas');
  const [scopeBoth, setScopeBoth] = useState(true);

  // Upsert Endogamy Audit form
  const [journalId, setJournalId] = useState('');
  const [issueLabel, setIssueLabel] = useState('Vol. 2026 — Fascículo 2');
  const [internalCount, setInternalCount] = useState(1);
  const [nationalExtCount, setNationalExtCount] = useState(5);
  const [intlCount, setIntlCount] = useState(6);
  const [extRevPct, setExtRevPct] = useState(100);
  const [intlRevPct, setIntlRevPct] = useState(60);

  const loadData = useCallback(async (q = '') => {
    setLoading(true);
    try {
      const res = await fetch(`/api/peer-bank${q ? `?q=${encodeURIComponent(q)}` : ''}`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setData(json);
        if (json.scientificJournals?.[0]?.id) {
          setJournalId((prev) => prev || json.scientificJournals[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveReviewer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/peer-bank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_reviewer',
          fullName,
          email,
          institution,
          country,
          highestDegree,
          orcid,
          specialtyArea,
          scopes: scopeBoth ? ['libros', 'revistas'] : ['revistas'],
        }),
      });
      if (res.ok) {
        setFullName('');
        setEmail('');
        setInstitution('');
        setOrcid('');
        setShowAddReviewer(false);
        await loadData(search);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/peer-bank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upsert_endogamy_audit',
          journalId,
          year: new Date().getFullYear(),
          issueLabel,
          unisimonInternalArticles: internalCount,
          nationalExternalArticles: nationalExtCount,
          internationalArticles: intlCount,
          externalReviewersPct: extRevPct,
          internationalReviewersPct: intlRevPct,
        }),
      });
      if (res.ok) {
        setShowAuditModal(false);
        await loadData(search);
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) {
    return <div className="card" style={{ padding: '24px' }}>Cargando Banco Unificado de Pares y Monitor de Endogamia...</div>;
  }
  if (!data || data.error) return null;

  const kpis = data.kpis || {};
  const audits: any[] = data.audits || [];
  const reviewers: any[] = data.reviewers || [];

  return (
    <div style={{ display: 'grid', gap: '20px' }}>
      {/* SECTION 1: ENDOGAMY MONITOR (SCOPUS CSAB & PUBLINDEX) */}
      <div className="card" style={{ padding: '22px 24px', borderTop: '4px solid #059669' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
          <div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '3px 10px', borderRadius: '999px', background: '#ECFDF5', color: '#065F46', fontSize: '11px', fontWeight: 800, marginBottom: '5px' }}>
              <ShieldCheck size={13} /> BLINDAJE CSAB SCOPUS & PUBLINDEX MINCIENCIAS
            </div>
            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 900, color: '#0F172A' }}>
              Monitor Semafórico de Endogamia Editorial y Exogeneidad por Fascículo
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#475569' }}>
              Regla preventiva institucional: autoría interna Unisimón <strong>≤ 15%</strong> (máx. tolerancia Publindex 20%), pares externos <strong>≥ 80%</strong> y coautoría internacional <strong>≥ 45%</strong>.
            </p>
          </div>
          {data.canEdit && (
            <button className="btn btn-primary btn-sm" onClick={() => setShowAuditModal((v) => !v)}>
              <Plus size={14} /> Auditar Nuevo Fascículo
            </button>
          )}
        </div>

        {showAuditModal && (
          <form
            onSubmit={handleSaveAudit}
            style={{ padding: '16px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #CBD5E1', marginBottom: '16px', display: 'grid', gap: '12px' }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '11.5px', fontWeight: 800, display: 'block', marginBottom: '4px' }}>Revista Científica *</label>
                <select value={journalId} onChange={(e) => setJournalId(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                  {(data.scientificJournals || []).map((j: any) => (
                    <option key={j.id} value={j.id}>{j.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: '11.5px', fontWeight: 800, display: 'block', marginBottom: '4px' }}>Volumen / Fascículo *</label>
                <input required value={issueLabel} onChange={(e) => setIssueLabel(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
              </div>
              <div>
                <label style={{ fontSize: '11.5px', fontWeight: 800, display: 'block', marginBottom: '4px' }}>Art. Internos Unisimón</label>
                <input type="number" min={0} value={internalCount} onChange={(e) => setInternalCount(Number(e.target.value))} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
              </div>
              <div>
                <label style={{ fontSize: '11.5px', fontWeight: 800, display: 'block', marginBottom: '4px' }}>Art. Externos Nacionales</label>
                <input type="number" min={0} value={nationalExtCount} onChange={(e) => setNationalExtCount(Number(e.target.value))} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
              </div>
              <div>
                <label style={{ fontSize: '11.5px', fontWeight: 800, display: 'block', marginBottom: '4px' }}>Art. Internacionales</label>
                <input type="number" min={0} value={intlCount} onChange={(e) => setIntlCount(Number(e.target.value))} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
              </div>
              <div>
                <label style={{ fontSize: '11.5px', fontWeight: 800, display: 'block', marginBottom: '4px' }}>% Pares Externos</label>
                <input type="number" min={0} max={100} value={extRevPct} onChange={(e) => setExtRevPct(Number(e.target.value))} style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', fontWeight: 800, color: (internalCount / Math.max(1, internalCount + nationalExtCount + intlCount)) * 100 > 20 ? '#B91C1C' : '#065F46' }}>
                Endogamia simulada del fascículo:{' '}
                {(((internalCount / Math.max(1, internalCount + nationalExtCount + intlCount)) * 100) || 0).toFixed(1)}%
              </span>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                {saving ? 'Guardando...' : 'Guardar Auditoría de Fascículo'}
              </button>
            </div>
          </form>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(265px, 1fr))', gap: '12px' }}>
          {audits.map((a) => {
            const badge =
              a.semaphore === 'OPTIMO'
                ? { bg: '#ECFDF5', border: '#6EE7B7', text: '#065F46', label: '🟢 ÓPTIMO CSAB' }
                : a.semaphore === 'ALERTA'
                  ? { bg: '#FFFBEB', border: '#FCD34D', text: '#92400E', label: '🟡 LÍMITE PREVENTIVO' }
                  : { bg: '#FEF2F2', border: '#FCA5A5', text: '#991B1B', label: '🔴 RIESGO ENDOGAMIA' };
            return (
              <div key={a.id} style={{ padding: '14px 16px', borderRadius: '12px', background: badge.bg, border: `1.5px solid ${badge.border}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                  <span style={{ fontSize: '11px', fontWeight: 900, color: badge.text }}>{badge.label}</span>
                  <span style={{ fontSize: '11px', fontWeight: 800, padding: '2px 7px', borderRadius: '6px', background: 'white', color: '#334155' }}>
                    {a.journalQuartile} · Publindex {a.publindexCategory}
                  </span>
                </div>
                <div style={{ fontSize: '14px', fontWeight: 900, color: '#0F172A' }}>{a.journalName}</div>
                <div style={{ fontSize: '11.5px', color: '#475569', marginBottom: '8px' }}>{a.issueLabel} ({a.totalArticles} art.)</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px', fontSize: '11px', background: 'white', padding: '8px', borderRadius: '8px' }}>
                  <div>
                    <div style={{ color: '#64748B' }}>Endogamia USB</div>
                    <strong style={{ fontSize: '13.5px', color: badge.text }}>{a.endogamyPct}%</strong>
                  </div>
                  <div>
                    <div style={{ color: '#64748B' }}>Autoría Intl.</div>
                    <strong style={{ fontSize: '13.5px', color: '#0369A1' }}>{a.internationalAuthorshipPct}%</strong>
                  </div>
                  <div>
                    <div style={{ color: '#64748B' }}>Pares Ext.</div>
                    <strong style={{ fontSize: '13.5px', color: '#059669' }}>{a.externalReviewersPct}%</strong>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION 2: UNIFIED EXTERNAL PEER REVIEWERS BANK */}
      <div className="card" style={{ padding: '22px 24px', borderTop: '4px solid #4F46E5' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 900, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Users size={19} color="#4F46E5" />
              Banco Unificado de Pares Evaluadores Externos (Libros + 5 Revistas)
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#475569' }}>
              <strong>{kpis.totalReviewers || 0}</strong> pares registrados · <strong>{kpis.externalCount || 0}</strong> externos a Unisimón · <strong>{kpis.internationalReviewersCount || 0}</strong> internacionales · <strong>{kpis.phdCount || 0}</strong> con Doctorado (PhD).
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 11px', borderRadius: '9px', border: '1px solid #CBD5E1', background: 'white' }}>
              <Search size={14} color="#64748B" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  loadData(e.target.value);
                }}
                placeholder="Filtrar por área, país, ORCID..."
                style={{ border: 'none', outline: 'none', fontSize: '12.5px', width: '190px' }}
              />
            </div>
            {hasAccess('certificates') && (
              <Link href="/certificates" className="btn btn-secondary btn-sm">
                <Award size={14} /> Emitir Certificado de Par
              </Link>
            )}
            {data.canEdit && (
              <button className="btn btn-primary btn-sm" onClick={() => setShowAddReviewer((v) => !v)}>
                <Plus size={14} /> Registrar Par Externo
              </button>
            )}
          </div>
        </div>

        {showAddReviewer && (
          <form
            onSubmit={handleSaveReviewer}
            style={{ padding: '16px', borderRadius: '12px', background: '#EEF2FF', border: '1px solid #C7D2FE', marginBottom: '16px', display: 'grid', gap: '10px' }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '10px' }}>
              <input required placeholder="Nombre completo del par *" value={fullName} onChange={(e) => setFullName(e.target.value)} style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
              <input required placeholder="Universidad / Institución Externa *" value={institution} onChange={(e) => setInstitution(e.target.value)} style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
              <input placeholder="País (ej. España, México, Chile)" value={country} onChange={(e) => setCountry(e.target.value)} style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
              <input placeholder="Correo electrónico" value={email} onChange={(e) => setEmail(e.target.value)} style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
              <input placeholder="ORCID (0000-0002-...)" value={orcid} onChange={(e) => setOrcid(e.target.value)} style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
              <input placeholder="Área temática / Especialidad" value={specialtyArea} onChange={(e) => setSpecialtyArea(e.target.value)} style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #CBD5E1' }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <label style={{ fontSize: '12px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <input type="checkbox" checked={scopeBoth} onChange={(e) => setScopeBoth(e.target.checked)} />
                Habilitar tanto para Libros de Investigación como para las 5 Revistas Científicas
              </label>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                {saving ? 'Guardando...' : 'Guardar en Banco Institucional'}
              </button>
            </div>
          </form>
        )}

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', fontSize: '11px', textTransform: 'uppercase', color: '#64748B' }}>
                <th style={{ padding: '10px 12px' }}>Par Evaluador</th>
                <th style={{ padding: '10px 12px' }}>Institución & País</th>
                <th style={{ padding: '10px 12px' }}>Nivel / Área</th>
                <th style={{ padding: '10px 12px' }}>Alcance</th>
                <th style={{ padding: '10px 12px', textAlign: 'center' }}>Dictámenes</th>
                <th style={{ padding: '10px 12px', textAlign: 'center' }}>Tiempo Prom.</th>
              </tr>
            </thead>
            <tbody>
              {reviewers.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '24px', textAlign: 'center', color: '#94A3B8' }}>
                    Aún no hay pares que coincidan con el filtro; usa «Registrar Par Externo» para nutrir el directorio compartido.
                  </td>
                </tr>
              ) : (
                reviewers.slice(0, 40).map((r) => (
                  <tr key={r.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ fontWeight: 800, color: '#0F172A' }}>{r.fullName}</div>
                      {r.email && <div style={{ fontSize: '11px', color: '#64748B' }}>{r.email}</div>}
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ fontWeight: 700, color: '#1E293B' }}>{r.institution}</div>
                      <div style={{ fontSize: '11px', color: '#0369A1', fontWeight: 700 }}>
                        <Globe size={11} style={{ display: 'inline', marginRight: '3px' }} />
                        {r.country} {r.isExternalToUnisimon ? '· Externo ✓' : '· Interno'}
                      </div>
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ fontWeight: 700 }}>{r.highestDegree}</div>
                      <div style={{ fontSize: '11px', color: '#64748B' }}>{r.specialtyArea}</div>
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      {(r.scopes || []).map((sc: string) => (
                        <span
                          key={sc}
                          style={{
                            display: 'inline-block',
                            marginRight: '4px',
                            padding: '2px 7px',
                            borderRadius: '999px',
                            fontSize: '10.5px',
                            fontWeight: 800,
                            background: sc === 'libros' ? '#ECFDF5' : '#EEF2FF',
                            color: sc === 'libros' ? '#065F46' : '#3730A3',
                          }}
                        >
                          {sc === 'libros' ? '📚 Libros' : '📰 Revistas'}
                        </span>
                      ))}
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800 }}>{r.completedReviews}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'center', color: '#475569', fontWeight: 700 }}>
                      {r.avgTurnaroundDays} días
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
