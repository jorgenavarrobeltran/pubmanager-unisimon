'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  ShieldAlert,
  CheckCircle2,
  RefreshCw,
  ExternalLink,
  Copy,
  Clock,
  TrendingUp,
  Layers,
  Award,
  Search,
  Save,
  X,
  Mail,
} from 'lucide-react';
import { OFFICIAL_UNISIMON_FACULTIES } from '@/lib/unisimonFaculties';

interface Props {
  initialSubTab?: 'funnel' | 'afid' | 'watchlist';
  onDataMutated?: () => void;
}

const RECOVERY_STATUS_META: Record<
  string,
  { label: string; bg: string; color: string; border: string }
> = {
  DETECTADO_SIN_AFID: {
    label: 'Detectado sin AF-ID',
    bg: '#FEF2F2',
    color: '#991B1B',
    border: '#FECACA',
  },
  NOTIFICADO_AUTOR: {
    label: 'Notificado al Autor',
    bg: '#FFFBEB',
    color: '#92400E',
    border: '#FDE68A',
  },
  RADICADO_ELSEVIER: {
    label: 'Radicado en Elsevier',
    bg: '#EFF6FF',
    color: '#1E40AF',
    border: '#BFDBFE',
  },
  RECUPERADO_VERIFICADO: {
    label: 'AF-ID Recuperado ✓',
    bg: '#ECFDF5',
    color: '#065F46',
    border: '#A7F3D0',
  },
  DESCARTADO_EXTERNO: {
    label: 'No aplica / Externo',
    bg: '#F1F5F9',
    color: '#475569',
    border: '#CBD5E1',
  },
};

const fmtCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0);

export default function PipelineAfidWorkspace({ initialSubTab = 'funnel', onDataMutated }: Props) {
  const [subTab, setSubTab] = useState<'funnel' | 'afid' | 'watchlist'>(initialSubTab);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Filters
  const [facFilter, setFacFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  // Editing state per recovery row
  const [drafts, setDrafts] = useState<Record<string, { status: string; ticket: string; notes: string }>>({});
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [templateModalItem, setTemplateModalItem] = useState<any | null>(null);

  const loadPipeline = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/pipeline-afid', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setData(json);
        const initDrafts: Record<string, { status: string; ticket: string; notes: string }> = {};
        for (const r of json.afidRecoveries || []) {
          initDrafts[r.id] = {
            status: r.recovery_status || 'DETECTADO_SIN_AFID',
            ticket: r.elsevier_ticket_code || '',
            notes: r.notes || '',
          };
        }
        setDrafts(initDrafts);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPipeline();
  }, [loadPipeline]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const filteredRecoveries = useMemo(() => {
    const list: any[] = data?.afidRecoveries || [];
    const q = search.toLowerCase().trim();
    return list.filter((r) => {
      if (facFilter !== 'all' && r.faculty_name !== facFilter) return false;
      if (statusFilter !== 'all' && r.recovery_status !== statusFilter) return false;
      if (q) {
        const hay = `${r.title} ${r.author_name} ${r.journal || ''} ${r.scopus_eid || ''} ${r.scopus_doi || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, facFilter, statusFilter, search]);

  const filteredWatchlist = useMemo(() => {
    const list: any[] = data?.pendingScopusWatchlist || [];
    const q = search.toLowerCase().trim();
    return list.filter((p) => {
      if (facFilter !== 'all' && p.faculty !== facFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.authorName} ${p.journal || ''} ${p.issn || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, facFilter, search]);

  const handleSaveRow = async (id: string) => {
    const d = drafts[id];
    if (!d) return;
    setBusyRowId(id);
    try {
      const res = await fetch('/api/pipeline-afid', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_recovery',
          id,
          recovery_status: d.status,
          elsevier_ticket_code: d.ticket,
          notes: d.notes,
        }),
      });
      if (res.ok) {
        setToast('Gestión de recuperación AF-ID actualizada en PostgreSQL.');
        await loadPipeline();
        onDataMutated?.();
      }
    } finally {
      setBusyRowId(null);
    }
  };

  const handleVerifyLiveScopus = async (id: string) => {
    setBusyRowId(id);
    try {
      const res = await fetch('/api/pipeline-afid', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_live_scopus', id }),
      });
      const json = await res.json();
      setToast(json.message || 'Verificación completada.');
      if (json.verifiedInScopus) {
        await loadPipeline();
        onDataMutated?.();
      }
    } finally {
      setBusyRowId(null);
    }
  };

  const buildElsevierTicketText = (item: any) => {
    const city = item.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
    return `Subject: Affiliation Correction Request — Missing Institutional AF-ID (${item.target_afid})

Dear Scopus Author & Affiliation Support Team,

We kindly request linking the following indexed publication to our official institutional Scopus Affiliation Profile, as the article was authored by a faculty member of Universidad Simón Bolívar and funded by our institutional APC program:

- Article Title: ${item.title}
- Journal: ${item.journal || 'N/A'}
- Publication Year: ${item.year}
- Scopus EID: ${item.scopus_eid || 'N/A'}
- DOI: ${item.scopus_doi || 'N/A'}
- Unisimón Author: ${item.author_name}
- Official Institution Name: Universidad Simón Bolívar, ${city}, Colombia
- Target Scopus Affiliation ID (AF-ID): ${item.target_afid}

Thank you very much for your support in updating the institutional affiliation metadata.

Sincerely,
Departamento de Publicaciones — Universidad Simón Bolívar (Colombia)`;
  };

  const buildAuthorEmailText = (item: any) => {
    const city = item.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
    return `Asunto: Solicitud prioritaria de vinculación de afiliación institucional en Scopus (${item.scopus_eid || item.journal})

Estimado(a) profesor(a) ${item.author_name}:

Desde el Departamento de Publicaciones identificamos que su artículo financiado institucionalmente con apoyo APC ya se encuentra indexado en Scopus, pero aún no registra el identificador de afiliación institucional (AF-ID) de la Universidad Simón Bolívar:

• Título: ${item.title}
• Revista: ${item.journal || 'N/D'} (${item.year})
• EID Scopus: ${item.scopus_eid || 'N/D'} ${item.scopus_doi ? `· DOI: ${item.scopus_doi}` : ''}
• Afiliación oficial requerida: Universidad Simón Bolívar, ${city}, Colombia (Scopus AF-ID: ${item.target_afid})

Le agradecemos gestionar la vinculación desde su perfil en el Scopus Author Feedback Wizard (https://service.elsevier.com/app/contact/supporthub/scopuscontent/) o responder a este mensaje con el número de caso asignado por Elsevier para nuestro seguimiento institucional.

Cordialmente,
Departamento de Publicaciones
Universidad Simón Bolívar`;
  };

  if (loading && !data) {
    return (
      <div style={{ background: 'white', borderRadius: '18px', border: '1px solid #E2E8F0', padding: '44px', textAlign: 'center', color: '#64748B' }}>
        Cargando Tubería Relacional De Borrador a Scopus y Centro AF-ID...
      </div>
    );
  }

  const f = data?.funnel || {};
  const canEdit = Boolean(data?.canEdit);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 1300,
            padding: '13px 18px',
            borderRadius: '12px',
            background: '#064E24',
            color: 'white',
            fontSize: '13px',
            fontWeight: 800,
            boxShadow: '0 10px 28px rgba(6,78,36,0.35)',
          }}
        >
          ✓ {toast}
        </div>
      )}

      {/* Sub-navigation bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          background: 'white',
          padding: '12px 16px',
          borderRadius: '16px',
          border: '1px solid #E2E8F0',
        }}
      >
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setSubTab('funnel')}
            style={{
              padding: '9px 15px',
              borderRadius: '10px',
              border: subTab === 'funnel' ? '2px solid #09843B' : '1px solid #E2E8F0',
              background: subTab === 'funnel' ? '#ECFDF5' : '#F8FAFC',
              color: subTab === 'funnel' ? '#064E24' : '#475569',
              fontSize: '12.5px',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Layers size={15} /> 1. Embudo Borrador → Scopus ({f.totalUnifiedDossiers || 0})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('afid')}
            style={{
              padding: '9px 15px',
              borderRadius: '10px',
              border: subTab === 'afid' ? '2px solid #DC2626' : '1px solid #FECACA',
              background: subTab === 'afid' ? '#FEF2F2' : '#FFF5F5',
              color: '#991B1B',
              fontSize: '12.5px',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <ShieldAlert size={15} /> 2. Recuperación AF-ID Scopus ({f.missingAfidActiveCount || 0} activos · {fmtCOP(f.atRiskCOP || 0)})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('watchlist')}
            style={{
              padding: '9px 15px',
              borderRadius: '10px',
              border: subTab === 'watchlist' ? '2px solid #D97706' : '1px solid #FDE68A',
              background: subTab === 'watchlist' ? '#FFFBEB' : '#FEFCE8',
              color: '#92400E',
              fontSize: '12.5px',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Clock size={15} /> 3. Financiados APC Pendientes de Scopus ({f.pendingScopusCount || 0})
          </button>
        </div>

        <button
          type="button"
          onClick={loadPipeline}
          style={{
            padding: '8px 13px',
            borderRadius: '10px',
            border: '1px solid #CBD5E1',
            background: 'white',
            color: '#334155',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <RefreshCw size={14} /> Actualizar en Vivo
        </button>
      </div>

      {/* ==================== SUB-TAB 1: EMBUDO DE BORRADOR A SCOPUS ==================== */}
      {subTab === 'funnel' && (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: '12px',
            }}
          >
            {[
              {
                step: 'Etapa 1 · Integridad',
                label: 'Similitud Compilatio',
                value: String(f.withSimilarity || 0),
                sub: 'Manuscritos evaluados (meta ≤20%)',
                color: '#2563EB',
              },
              {
                step: 'Etapa 2 · Bilingüismo',
                label: 'Traducción ENAGO',
                value: String(f.withTranslation || 0),
                sub: `${f.multiServiceCount || 0} con ruta multiservicio`,
                color: '#4F46E5',
              },
              {
                step: 'Etapa 3 · Financiación',
                label: 'Apoyo Pago APC',
                value: String(f.withApc || 0),
                sub: `Conversión a Scopus: ${f.apcToScopusConversionPct || 0}%`,
                color: '#09843B',
              },
              {
                step: 'Etapa 4 · Indexación',
                label: 'Publicados en Scopus',
                value: String(f.inScopusCount || 0),
                sub: `${f.q1q2PublishedCount || 0} en Q1/Q2 (${f.q1q2SharePct || 0}%)`,
                color: '#0D9488',
              },
              {
                step: 'Etapa 5 · Visibilidad USB',
                label: 'Scopus con AF-ID Unisimón',
                value: `${f.inScopusWithAfidCount || 0}/${f.inScopusCount || 0}`,
                sub: `${f.missingAfidActiveCount || 0} por recuperar AF-ID (${f.atRiskCitations || 0} citas)`,
                color: '#DC2626',
              },
            ].map((c, idx) => (
              <div
                key={idx}
                style={{
                  background: 'white',
                  borderRadius: '14px',
                  border: '1px solid #E2E8F0',
                  borderTop: `4px solid ${c.color}`,
                  padding: '15px 16px',
                }}
              >
                <div style={{ fontSize: '10.5px', fontWeight: 800, color: c.color, textTransform: 'uppercase' }}>{c.step}</div>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#475569', marginTop: '2px' }}>{c.label}</div>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#0F172A', margin: '4px 0' }}>{c.value}</div>
                <div style={{ fontSize: '11px', color: '#64748B' }}>{c.sub}</div>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.15fr', gap: '16px' }}>
            {/* Evolución Anual del Embudo */}
            <div style={{ background: 'white', borderRadius: '16px', border: '1px solid #E2E8F0', padding: '18px 20px' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 900, color: '#0F172A' }}>
                Evolución Histórica de la Tubería (2020–2026)
              </h3>
              <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#64748B' }}>
                Articulación interanual entre Traducciones ENAGO, Pagos APC e Indexación Efectiva en Scopus.
              </p>
              <div style={{ width: '100%', height: 270 }}>
                <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                  <BarChart data={data?.byYear || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                    <XAxis dataKey="year" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="translations" name="Traducciones ENAGO" fill="#6366F1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="apc" name="Financiados APC" fill="#09843B" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="scopusWithAfid" name="Scopus con AF-ID USB" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Matriz por las 6 Facultades Oficiales */}
            <div style={{ background: 'white', borderRadius: '16px', border: '1px solid #E2E8F0', padding: '18px 20px', overflowX: 'auto' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 900, color: '#0F172A' }}>
                Conversión a Scopus y Brechas AF-ID por Facultad Oficial
              </h3>
              <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#64748B' }}>
                Efectividad de impacto Q1/Q2 y alertas activas por unidad académica.
              </p>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left' }}>
                    <th style={{ padding: '9px 10px' }}>Facultad / Departamento</th>
                    <th style={{ padding: '9px 8px', textAlign: 'center' }}>ENAGO</th>
                    <th style={{ padding: '9px 8px', textAlign: 'center' }}>APC</th>
                    <th style={{ padding: '9px 8px', textAlign: 'center' }}>Scopus</th>
                    <th style={{ padding: '9px 8px', textAlign: 'center' }}>% Q1/Q2</th>
                    <th style={{ padding: '9px 8px', textAlign: 'center' }}>Pend. Scopus</th>
                    <th style={{ padding: '9px 8px', textAlign: 'center' }}>Sin AF-ID</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.byFaculty || []).map((row: any) => (
                    <tr key={row.faculty} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '9px 10px', fontWeight: 700, color: '#0F172A' }}>{row.faculty}</td>
                      <td style={{ padding: '9px 8px', textAlign: 'center' }}>{row.translations}</td>
                      <td style={{ padding: '9px 8px', textAlign: 'center', fontWeight: 700 }}>{row.apc}</td>
                      <td style={{ padding: '9px 8px', textAlign: 'center', fontWeight: 800, color: '#09843B' }}>{row.scopusPublished}</td>
                      <td style={{ padding: '9px 8px', textAlign: 'center', fontWeight: 700, color: '#0369A1' }}>{row.q1q2Pct}%</td>
                      <td style={{ padding: '9px 8px', textAlign: 'center' }}>
                        {row.pendingScopus > 0 ? (
                          <span style={{ padding: '2px 8px', borderRadius: '999px', background: '#FFFBEB', color: '#92400E', fontWeight: 800 }}>
                            {row.pendingScopus}
                          </span>
                        ) : (
                          '0'
                        )}
                      </td>
                      <td style={{ padding: '9px 8px', textAlign: 'center' }}>
                        {row.missingAfid > 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setFacFilter(row.faculty);
                              setSubTab('afid');
                            }}
                            style={{
                              padding: '2px 9px',
                              borderRadius: '999px',
                              background: '#FEF2F2',
                              border: '1px solid #FECACA',
                              color: '#991B1B',
                              fontWeight: 800,
                              cursor: 'pointer',
                              fontSize: '11.5px',
                            }}
                          >
                            {row.missingAfid} alerta(s) →
                          </button>
                        ) : (
                          <span style={{ color: '#10B981', fontWeight: 800 }}>✓ 0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Artículos con Ruta Multiservicio Cruzada (ENAGO + APC / Similitud) */}
          <div style={{ background: 'white', borderRadius: '16px', border: '1px solid #E2E8F0', padding: '18px 20px' }}>
            <h3 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 900, color: '#0F172A' }}>
              🔗 Expedientes con Ruta Multiservicio Integrada ({data?.multiServiceItems?.length || 0})
            </h3>
            <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#64748B' }}>
              Manuscritos enlazados automáticamente en PostgreSQL que combinaron Revisión de Similitud, Traducción ENAGO y/o Financiación APC hasta su publicación.
            </p>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left' }}>
                    <th style={{ padding: '9px 10px' }}>Código</th>
                    <th style={{ padding: '9px 10px' }}>Investigador / Facultad</th>
                    <th style={{ padding: '9px 10px' }}>Manuscrito / Revista</th>
                    <th style={{ padding: '9px 10px' }}>Servicios Cruzados</th>
                    <th style={{ padding: '9px 10px' }}>Inversión Total</th>
                    <th style={{ padding: '9px 10px' }}>Estado Scopus</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.multiServiceItems || []).slice(0, 20).map((m: any) => (
                    <tr key={m.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '9px 10px', fontWeight: 800, fontFamily: 'monospace', fontSize: '11.5px' }}>
                        {m.article_code}
                      </td>
                      <td style={{ padding: '9px 10px' }}>
                        <div style={{ fontWeight: 700, color: '#0F172A' }}>{m.author_name}</div>
                        <div style={{ fontSize: '11px', color: '#09843B', fontWeight: 600 }}>{m.faculty_name}</div>
                      </td>
                      <td style={{ padding: '9px 10px', maxWidth: '360px' }}>
                        <div style={{ fontWeight: 700, color: '#1E293B' }}>{m.title}</div>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>
                          {m.journal_name || 'Revista en definición'} {m.quartile ? `· ${m.quartile}` : ''} ({m.year})
                        </div>
                      </td>
                      <td style={{ padding: '9px 10px' }}>
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                          {m.has_similarity && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: '#EFF6FF', color: '#1D4ED8', fontSize: '11px', fontWeight: 700 }}>
                              Similitud
                            </span>
                          )}
                          {m.has_translation && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: '#EEF2FF', color: '#4338CA', fontSize: '11px', fontWeight: 700 }}>
                              ENAGO
                            </span>
                          )}
                          {m.has_apc && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: '#ECFDF5', color: '#065F46', fontSize: '11px', fontWeight: 700 }}>
                              APC
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '9px 10px', fontWeight: 700 }}>
                        {Number(m.translation_cost_usd) > 0 && <div>USD ${Number(m.translation_cost_usd).toFixed(2)}</div>}
                        {Number(m.apc_cost_cop) > 0 && <div style={{ color: '#09843B' }}>{fmtCOP(Number(m.apc_cost_cop))}</div>}
                      </td>
                      <td style={{ padding: '9px 10px' }}>
                        {m.in_scopus ? (
                          <span
                            style={{
                              padding: '3px 8px',
                              borderRadius: '999px',
                              background: m.has_unisimon_afid ? '#ECFDF5' : '#FEF2F2',
                              color: m.has_unisimon_afid ? '#065F46' : '#991B1B',
                              fontSize: '11px',
                              fontWeight: 800,
                            }}
                          >
                            {m.has_unisimon_afid ? `Scopus AF-ID ✓ (${m.scopus_citations || 0} citas)` : 'En Scopus SIN AF-ID'}
                          </span>
                        ) : (
                          <span style={{ fontSize: '11px', color: '#92400E', fontWeight: 700 }}>En tránsito / evaluación</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ==================== SUB-TAB 2: CENTRO DE RECUPERACIÓN AF-ID SCOPUS ==================== */}
      {subTab === 'afid' && (
        <div style={{ background: 'white', borderRadius: '18px', border: '1px solid #FECACA', padding: '20px' }}>
          <div
            style={{
              background: 'linear-gradient(135deg, #7F1D1D 0%, #991B1B 60%, #B91C1C 100%)',
              borderRadius: '14px',
              padding: '18px 22px',
              color: 'white',
              marginBottom: '18px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '14px',
            }}
          >
            <div>
              <div style={{ fontSize: '11px', fontWeight: 800, letterSpacing: '0.06em', opacity: 0.9 }}>
                RECUPERACIÓN DE INDICADORES INSTITUCIONALES SCOPUS · AF-ID 60106970 (BARRANQUILLA) / 60112687 (CÚCUTA)
              </div>
              <h3 style={{ margin: '4px 0', fontSize: '18px', fontWeight: 900 }}>
                Artículos Financiados con APC que Figuran en Scopus sin Afiliación Unisimón
              </h3>
              <p style={{ margin: 0, fontSize: '12.5px', opacity: 0.92 }}>
                Cada artículo corregido ante Elsevier incorpora inmediatamente la publicación y sus citaciones al ranking institucional SCImago/Scopus de la Universidad Simón Bolívar.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ background: 'rgba(255,255,255,0.14)', padding: '10px 14px', borderRadius: '10px', textAlign: 'right' }}>
                <div style={{ fontSize: '11px', opacity: 0.85 }}>Inversión APC por recuperar</div>
                <div style={{ fontSize: '18px', fontWeight: 900 }}>{fmtCOP(f.atRiskCOP || 0)}</div>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.14)', padding: '10px 14px', borderRadius: '10px', textAlign: 'right' }}>
                <div style={{ fontSize: '11px', opacity: 0.85 }}>Citas Scopus recuperables</div>
                <div style={{ fontSize: '18px', fontWeight: 900 }}>{f.atRiskCitations || 0} citas</div>
              </div>
            </div>
          </div>

          {/* Filter bar */}
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
              <Search size={15} style={{ position: 'absolute', left: '11px', top: '10px', color: '#94A3B8' }} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por título, autor, revista, EID o DOI..."
                style={{ width: '100%', padding: '8px 12px 8px 34px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}
              />
            </div>
            <select
              value={facFilter}
              onChange={(e) => setFacFilter(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}
            >
              <option value="all">Todas las facultades</option>
              {OFFICIAL_UNISIMON_FACULTIES.map((fac) => (
                <option key={fac} value={fac}>{fac}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}
            >
              <option value="all">Todos los estados ({data?.afidRecoveries?.length || 0})</option>
              {Object.entries(RECOVERY_STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </div>

          {/* Recovery Cards */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {filteredRecoveries.map((item: any) => {
              const stMeta = RECOVERY_STATUS_META[item.recovery_status] || RECOVERY_STATUS_META.DETECTADO_SIN_AFID;
              const draft = drafts[item.id] || { status: item.recovery_status, ticket: item.elsevier_ticket_code || '', notes: item.notes || '' };
              const isBusy = busyRowId === item.id;

              return (
                <div
                  key={item.id}
                  style={{
                    border: `1px solid ${stMeta.border}`,
                    borderRadius: '14px',
                    padding: '16px 18px',
                    background: item.recovery_status === 'RECUPERADO_VERIFICADO' ? '#F0FDF4' : '#FFFFFF',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: '280px' }}>
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '6px' }}>
                        <span
                          style={{
                            padding: '3px 9px',
                            borderRadius: '999px',
                            background: stMeta.bg,
                            color: stMeta.color,
                            border: `1px solid ${stMeta.border}`,
                            fontSize: '11px',
                            fontWeight: 800,
                          }}
                        >
                          {stMeta.label}
                        </span>
                        <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#0F172A' }}>Vigencia {item.year}</span>
                        {item.quartile && (
                          <span style={{ padding: '2px 7px', borderRadius: '6px', background: '#09843B', color: 'white', fontSize: '11px', fontWeight: 800 }}>
                            {item.quartile}
                          </span>
                        )}
                        <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#09843B' }}>{item.faculty_name}</span>
                        <span style={{ fontSize: '11px', color: '#64748B' }}>
                          · Gestor asignado: <strong>{item.assigned_staff_name}</strong>
                        </span>
                      </div>

                      <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A', lineHeight: 1.35 }}>
                        {item.title}
                      </div>
                      <div style={{ fontSize: '12.5px', color: '#334155', marginTop: '4px' }}>
                        <strong>Autor(a):</strong> {item.author_name} · <strong>Revista:</strong> {item.journal || 'N/D'} ·{' '}
                        <strong>AF-ID objetivo:</strong> <code>{item.target_afid}</code> ({item.campus})
                      </div>

                      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '6px', fontSize: '12px' }}>
                        <span style={{ fontWeight: 800, color: '#991B1B' }}>APC Pagado: {fmtCOP(item.paid_cop)}</span>
                        <span style={{ fontWeight: 800, color: '#1D4ED8' }}>Citaciones Scopus: {item.citations}</span>
                        {item.scopus_eid && (
                          <a
                            href={`https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(item.scopus_eid)}&origin=resultslist`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: '#C2410C', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                          >
                            EID: {item.scopus_eid} <ExternalLink size={11} />
                          </a>
                        )}
                        {item.scopus_doi && (
                          <a
                            href={`https://doi.org/${String(item.scopus_doi).replace(/^https?:\/\/doi\.org\//i, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: '#0369A1', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                          >
                            DOI: {item.scopus_doi} <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => setTemplateModalItem(item)}
                        style={{
                          padding: '8px 12px',
                          borderRadius: '9px',
                          border: '1px solid #BFDBFE',
                          background: '#EFF6FF',
                          color: '#1E40AF',
                          fontSize: '12px',
                          fontWeight: 800,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                        }}
                      >
                        <Mail size={13} /> Carta Elsevier / Autor
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleVerifyLiveScopus(item.id)}
                          style={{
                            padding: '8px 12px',
                            borderRadius: '9px',
                            border: '1px solid #FED7AA',
                            background: '#FFF7ED',
                            color: '#C2410C',
                            fontSize: '12px',
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                          }}
                        >
                          <RefreshCw size={13} /> Verificar API Scopus
                        </button>
                      )}
                    </div>
                  </div>

                  {canEdit && (
                    <div
                      style={{
                        marginTop: '12px',
                        paddingTop: '12px',
                        borderTop: '1px dashed #E2E8F0',
                        display: 'grid',
                        gridTemplateColumns: '210px 190px 1fr auto',
                        gap: '8px',
                        alignItems: 'center',
                      }}
                    >
                      <select
                        value={draft.status}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: { ...draft, status: e.target.value },
                          }))
                        }
                        style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12px', fontWeight: 700 }}
                      >
                        {Object.entries(RECOVERY_STATUS_META).map(([k, v]) => (
                          <option key={k} value={k}>{v.label}</option>
                        ))}
                      </select>

                      <input
                        value={draft.ticket}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: { ...draft, ticket: e.target.value },
                          }))
                        }
                        placeholder="N° Caso Elsevier (ej. 260914-001)"
                        style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                      />

                      <input
                        value={draft.notes}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: { ...draft, notes: e.target.value },
                          }))
                        }
                        placeholder="Observación de seguimiento (respuesta del autor o soporte Scopus)..."
                        style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                      />

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSaveRow(item.id)}
                        style={{
                          padding: '7px 14px',
                          borderRadius: '8px',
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
                        <Save size={13} /> Guardar
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== SUB-TAB 3: VIGILANCIA POST-APC PENDIENTES DE SCOPUS ==================== */}
      {subTab === 'watchlist' && (
        <div style={{ background: 'white', borderRadius: '18px', border: '1px solid #FDE68A', padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
            <div>
              <h3 style={{ margin: '0 0 4px', fontSize: '16px', fontWeight: 900, color: '#0F172A' }}>
                ⏳ Seguimiento Post-Pago APC: Artículos Financiados Pendientes de Indexación en Scopus ({filteredWatchlist.length})
              </h3>
              <p style={{ margin: 0, fontSize: '12.5px', color: '#64748B' }}>
                Inversión ejecutada en tránsito de aparición en Scopus: <strong>{fmtCOP(f.pendingScopusCOP || 0)}</strong>. Permite seguimiento proactivo con el autor de correspondencia hasta verificar su EID.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar por autor, artículo o revista..."
                style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12.5px', minWidth: '230px' }}
              />
              <select
                value={facFilter}
                onChange={(e) => setFacFilter(e.target.value)}
                style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12.5px' }}
              >
                <option value="all">Todas las facultades</option>
                {OFFICIAL_UNISIMON_FACULTIES.map((fac) => (
                  <option key={fac} value={fac}>{fac}</option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ background: '#FFFBEB', borderBottom: '2px solid #FDE68A', textAlign: 'left' }}>
                  <th style={{ padding: '9px 10px' }}>Año / Pago</th>
                  <th style={{ padding: '9px 10px' }}>Investigador / Facultad</th>
                  <th style={{ padding: '9px 10px' }}>Artículo Financiado</th>
                  <th style={{ padding: '9px 10px' }}>Revista Destino</th>
                  <th style={{ padding: '9px 10px' }}>Cuartil</th>
                  <th style={{ padding: '9px 10px', textAlign: 'right' }}>Valor Pagado</th>
                </tr>
              </thead>
              <tbody>
                {filteredWatchlist.slice(0, 50).map((p: any) => (
                  <tr key={p.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={{ padding: '9px 10px', fontWeight: 700 }}>
                      <div>{p.year}</div>
                      <div style={{ fontSize: '11px', color: '#64748B' }}>{p.paidDate || '—'}</div>
                    </td>
                    <td style={{ padding: '9px 10px' }}>
                      <div style={{ fontWeight: 700, color: '#0F172A' }}>{p.authorName}</div>
                      <div style={{ fontSize: '11px', color: '#09843B', fontWeight: 600 }}>{p.faculty}</div>
                    </td>
                    <td style={{ padding: '9px 10px', maxWidth: '360px', fontWeight: 600, color: '#1E293B' }}>
                      {p.title}
                    </td>
                    <td style={{ padding: '9px 10px', color: '#334155' }}>
                      <div>{p.journal || '—'}</div>
                      {p.issn && <div style={{ fontSize: '11px', color: '#64748B' }}>ISSN {p.issn}</div>}
                    </td>
                    <td style={{ padding: '9px 10px', fontWeight: 800 }}>{p.quartile}</td>
                    <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 800, color: '#92400E' }}>
                      {fmtCOP(p.paidCOP)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL DE PLANTILLAS OFICIALES ELSEVIER / AUTOR */}
      {templateModalItem && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            zIndex: 1250,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            style={{
              background: 'white',
              borderRadius: '20px',
              maxWidth: '780px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '24px 28px',
              boxShadow: '0 24px 60px rgba(0,0,0,0.3)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 900, color: '#0F172A' }}>
                  Solicitud Oficial de Vinculación AF-ID ({templateModalItem.target_afid})
                </h3>
                <p style={{ margin: '3px 0 0', fontSize: '12px', color: '#64748B' }}>
                  Textos prellenados listos para radicar en Scopus Support Hub o remitir al autor de correspondencia.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTemplateModalItem(null)}
                style={{ background: '#F1F5F9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span style={{ fontSize: '12.5px', fontWeight: 800, color: '#1E40AF' }}>
                  1. Ticket en Inglés para Elsevier Scopus Affiliation Support Hub
                </span>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <a
                    href="https://service.elsevier.com/app/contact/supporthub/scopuscontent/"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: '12px', fontWeight: 700, color: '#0369A1', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    Abrir Portal Elsevier <ExternalLink size={12} />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(buildElsevierTicketText(templateModalItem));
                      setToast('Texto en inglés copiado al portapapeles.');
                    }}
                    style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid #BFDBFE', background: '#EFF6FF', color: '#1E40AF', fontSize: '11.5px', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Copy size={12} /> Copiar Ticket Inglés
                  </button>
                </div>
              </div>
              <textarea
                readOnly
                value={buildElsevierTicketText(templateModalItem)}
                rows={10}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12px', fontFamily: 'monospace', background: '#F8FAFC' }}
              />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span style={{ fontSize: '12.5px', fontWeight: 800, color: '#065F46' }}>
                  2. Correo Institucional para el Docente Investigador ({templateModalItem.author_name})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(buildAuthorEmailText(templateModalItem));
                    setToast('Correo para el docente copiado al portapapeles.');
                  }}
                  style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid #A7F3D0', background: '#ECFDF5', color: '#065F46', fontSize: '11.5px', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                >
                  <Copy size={12} /> Copiar Correo Docente
                </button>
              </div>
              <textarea
                readOnly
                value={buildAuthorEmailText(templateModalItem)}
                rows={9}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #CBD5E1', fontSize: '12px', fontFamily: 'monospace', background: '#F8FAFC' }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
