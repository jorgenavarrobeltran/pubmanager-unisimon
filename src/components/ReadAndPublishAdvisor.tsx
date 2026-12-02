'use client';

import { useState, useEffect } from 'react';
import { Sparkles, Search, CheckCircle2, ExternalLink, ShieldCheck } from 'lucide-react';

interface ReadAndPublishAdvisorProps {
  mode: 'inline_alert' | 'manager';
  journalQuery?: string;
  publisherQuery?: string;
  canEdit?: boolean;
}

const fmtCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0);

export default function ReadAndPublishAdvisor({
  mode,
  journalQuery = '',
  publisherQuery = '',
  canEdit = false,
}: ReadAndPublishAdvisorProps) {
  const [inlineMatch, setInlineMatch] = useState<any | null>(null);
  const [managerData, setManagerData] = useState<any | null>(null);
  const [testInput, setTestInput] = useState('');
  const [testResult, setTestResult] = useState<any | null>(null);
  const [checking, setChecking] = useState(false);

  // Inline auto-detector for /solicitar when typing ISSN, journal, or publisher
  useEffect(() => {
    if (mode !== 'inline_alert') return;
    const q = journalQuery.trim();
    const p = publisherQuery.trim();
    if (q.length < 4 && p.length < 3) {
      setInlineMatch(null);
      return;
    }
    const t = setTimeout(async () => {
      const res = await fetch(
        `/api/read-and-publish?query=${encodeURIComponent(q)}&publisher=${encodeURIComponent(p)}`,
        { cache: 'no-store' }
      ).catch(() => null);
      if (res && res.ok) {
        const json = await res.json();
        setInlineMatch(json.matched ? json : null);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [mode, journalQuery, publisherQuery]);

  // Load full agreement matrix & 2026 savings audit for /apc
  const loadManager = async () => {
    const res = await fetch('/api/read-and-publish', { cache: 'no-store' }).catch(() => null);
    if (res && res.ok) {
      setManagerData(await res.json());
    }
  };

  useEffect(() => {
    if (mode === 'manager') {
      loadManager();
    }
  }, [mode]);

  if (mode === 'inline_alert') {
    if (!inlineMatch?.agreement) return null;
    const ag = inlineMatch.agreement;
    return (
      <div
        style={{
          padding: '13px 16px',
          borderRadius: '12px',
          background: 'linear-gradient(135deg, #ECFDF5, #F0FDFA)',
          border: '1.5px solid #34D399',
          color: '#065F46',
          fontSize: '12.5px',
          lineHeight: 1.5,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontWeight: 900, fontSize: '13px', marginBottom: '4px' }}>
          <Sparkles size={16} color="#059669" />
          ¡Convenio Read & Publish Detectado ({ag.publisher_name} · Cobertura hasta {ag.discount_pct}%)!
        </div>
        <div>
          <strong>{ag.agreement_name}:</strong> {ag.instructions}
        </div>
        {ag.verification_url && (
          <a
            href={ag.verification_url}
            target="_blank"
            rel="noreferrer"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', marginTop: '5px', fontWeight: 800, color: '#047857' }}
          >
            Consultar listado oficial de revistas elegibles <ExternalLink size={12} />
          </a>
        )}
      </div>
    );
  }

  if (!managerData) return null;
  const audit = managerData.audit2026 || {};

  const runLiveCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testInput.trim()) return;
    setChecking(true);
    try {
      const res = await fetch(`/api/read-and-publish?query=${encodeURIComponent(testInput.trim())}`, {
        cache: 'no-store',
      });
      if (res.ok) setTestResult(await res.json());
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="card" style={{ padding: '20px 24px', marginBottom: '20px', borderTop: '4px solid #059669' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '14px', flexWrap: 'wrap', marginBottom: '14px' }}>
        <div>
          <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#059669', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
            Optimización de Bolsa APC · Acuerdos Transformativos Consorcio Colombia
          </span>
          <h3 style={{ margin: '3px 0 0', fontSize: '17.5px', fontWeight: 900, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '7px' }}>
            <ShieldCheck size={19} color="#059669" /> Detector de Exenciones Read & Publish (@unisimon.edu.co)
          </h3>
        </div>

        <div style={{ padding: '8px 14px', borderRadius: '10px', background: '#ECFDF5', border: '1px solid #A7F3D0', textAlign: 'right', fontSize: '12px' }}>
          <div style={{ color: '#065F46', fontWeight: 700 }}>Pagos 2026 en Editoriales con Convenio: <strong>{audit.publisherMatchedCount || 0}</strong></div>
          <div style={{ color: '#047857', fontWeight: 900 }}>
            Potencial estimado de ahorro híbrido: {fmtCOP(audit.estimatedHybridSavingsPotentialCOP || 0)}
          </div>
        </div>
      </div>

      {/* Verificador Instantáneo por ISSN o Revista */}
      <form onSubmit={runLiveCheck} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
        <div style={{ flex: 1, minWidth: '250px', position: 'relative' }}>
          <Search size={15} style={{ position: 'absolute', left: '11px', top: '10px', color: '#94A3B8' }} />
          <input
            className="form-input"
            style={{ paddingLeft: '34px' }}
            value={testInput}
            onChange={(e) => setTestInput(e.target.value)}
            placeholder="Verifica antes de girar APC: ingresa ISSN (ej. 0018-2133), título de revista o editorial..."
          />
        </div>
        <button type="submit" disabled={checking} className="btn btn-primary btn-sm">
          {checking ? 'Consultando SCImago + Convenios...' : 'Verificar Elegibilidad Read & Publish'}
        </button>
      </form>

      {testResult && (
        <div
          style={{
            marginBottom: '14px',
            padding: '12px 15px',
            borderRadius: '10px',
            background: testResult.matched ? '#ECFDF5' : '#F8FAFC',
            border: `1px solid ${testResult.matched ? '#6EE7B7' : '#CBD5E1'}`,
            fontSize: '12.5px',
          }}
        >
          {testResult.matched ? (
            <div>
              <strong style={{ color: '#065F46' }}>
                ✓ Editorial cubierta ({testResult.agreement.publisher_name} — hasta {testResult.agreement.discount_pct}% descuento/exención):
              </strong>{' '}
              {testResult.journalInfo?.title && <span>Revista: <em>{testResult.journalInfo.title}</em> ({testResult.journalInfo.quartile || 'S/C'}). </span>}
              {testResult.agreement.instructions}
            </div>
          ) : (
            <div style={{ color: '#475569' }}>
              No se detectó convenio Read & Publish activo para "{testInput}"
              {testResult.journalInfo?.publisher ? ` (Editorial: ${testResult.journalInfo.publisher})` : ''}. Procede evaluación ordinaria contra bolsa APC.
            </div>
          )}
        </div>
      )}

      {/* Matriz de Convenios Activos */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(255px, 1fr))', gap: '10px' }}>
        {(managerData.agreements || []).map((ag: any) => (
          <div
            key={ag.id}
            style={{
              padding: '11px 13px',
              borderRadius: '10px',
              border: '1px solid #E2E8F0',
              background: ag.active ? '#FFFFFF' : '#F8FAFC',
              opacity: ag.active ? 1 : 0.6,
              fontSize: '11.5px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
              <strong style={{ fontSize: '13px', color: '#0F172A' }}>{ag.publisher_name}</strong>
              <span style={{ padding: '2px 8px', borderRadius: '999px', background: '#DCFCE7', color: '#15803D', fontWeight: 800, fontSize: '10.5px' }}>
                {ag.discount_pct === 100 ? 'Exención 100%' : `Desc. ${ag.discount_pct}%`}
              </span>
            </div>
            <div style={{ color: '#475569', marginBottom: '6px' }}>{ag.eligible_journal_types}</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: '#059669', fontWeight: 700 }}>
                <CheckCircle2 size={11} style={{ display: 'inline', marginRight: '3px' }} /> @unisimon.edu.co
              </span>
              {canEdit && (
                <button
                  type="button"
                  onClick={async () => {
                    await fetch('/api/read-and-publish', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'toggle_agreement', id: ag.id, active: !ag.active }),
                    });
                    loadManager();
                  }}
                  style={{ border: '1px solid #CBD5E1', background: 'white', borderRadius: '5px', padding: '2px 7px', fontSize: '10.5px', cursor: 'pointer' }}
                >
                  {ag.active ? 'Activo' : 'Activar'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
