'use client';

import { useState, useEffect, useMemo } from 'react';
import { Target, TrendingUp, Award, Sliders, Sparkles, ExternalLink, RefreshCw } from 'lucide-react';

interface JournalPredictorProps {
  initialJournals?: any[];
}

export default function JournalQuartilePredictor({ initialJournals }: JournalPredictorProps) {
  const [journals, setJournals] = useState<any[]>(initialJournals || []);
  const [scimagoMeta, setScimagoMeta] = useState<{ year: number; total: number }>({ year: 2025, total: 32000 });
  const [loading, setLoading] = useState(!initialJournals);
  const [selectedId, setSelectedId] = useState<string>('');

  // Interactive simulator controls for the selected journal
  const [simAdditionalCitations, setSimAdditionalCitations] = useState<number>(25);
  const [simAnnualArticles, setSimAnnualArticles] = useState<number>(24);

  useEffect(() => {
    if (initialJournals && initialJournals.length > 0) {
      setJournals(initialJournals);
      setSelectedId(initialJournals[0].id);
      setLoading(false);
      return;
    }
    setLoading(true);
    fetch('/api/executive-intelligence', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.journalsPredictor) {
          setJournals(d.journalsPredictor);
          if (d.journalsPredictor[0]) setSelectedId(d.journalsPredictor[0].id);
          setScimagoMeta({
            year: d.scimagoCatalogYear || 2025,
            total: d.scimagoTotalJournals || 32000,
          });
        }
      })
      .finally(() => setLoading(false));
  }, [initialJournals]);

  const activeJournal = useMemo(
    () => journals.find((j) => j.id === selectedId) || journals[0] || null,
    [journals, selectedId]
  );

  useEffect(() => {
    if (!activeJournal) return;
    setSimAdditionalCitations(Math.max(10, activeJournal.additionalCitationsNeeded || 25));
    setSimAnnualArticles(Math.max(12, Math.round((activeJournal.docsWindow4y || 96) / 4)));
  }, [activeJournal]);

  const simulation = useMemo(() => {
    if (!activeJournal) return null;
    const baseDocs3y = Math.round((activeJournal.docsWindow4y || 96) * 0.75);
    const simulatedDocs4y = Math.max(30, baseDocs3y + simAnnualArticles);
    const simulatedTotalCitations = (activeJournal.estimatedCurrentCitations4y || 0) + simAdditionalCitations;
    const simulatedCiteScore = Math.round((simulatedTotalCitations / simulatedDocs4y) * 100) / 100;

    const bench = activeJournal.categoryBenchmarks?.[0];
    let achievedQuartile = activeJournal.inScopus ? 'Q4' : 'Postulación CSAB';
    if (bench) {
      if (simulatedCiteScore >= bench.q1MinCitesPerDoc) achievedQuartile = 'Q1';
      else if (simulatedCiteScore >= bench.q2MinCitesPerDoc) achievedQuartile = 'Q2';
      else if (simulatedCiteScore >= bench.q3MinCitesPerDoc) achievedQuartile = 'Q3';
      else achievedQuartile = activeJournal.inScopus ? 'Q4' : 'Umbral Q4 Scopus';
    }

    return {
      simulatedDocs4y,
      simulatedTotalCitations,
      simulatedCiteScore,
      achievedQuartile,
    };
  }, [activeJournal, simAdditionalCitations, simAnnualArticles]);

  if (loading) {
    return (
      <div style={{ padding: '36px', textAlign: 'center', color: '#64748B' }}>
        <RefreshCw size={24} color="#09843B" style={{ margin: '0 auto 8px' }} />
        Calculando umbrales empíricos de ascenso de cuartil sobre el catálogo mundial SCImago...
      </div>
    );
  }

  if (!journals.length) {
    return (
      <div style={{ padding: '28px', textAlign: 'center', color: '#64748B' }}>
        No hay revistas científicas disponibles para tu perfil actual.
      </div>
    );
  }

  const qBadgeColor = (q: string) => {
    if (q === 'Q1') return { bg: '#DCFCE7', text: '#15803D', border: '#86EFAC' };
    if (q === 'Q2') return { bg: '#E0F2FE', text: '#0369A1', border: '#7DD3FC' };
    if (q === 'Q3') return { bg: '#FEF3C7', text: '#B45309', border: '#FDE68A' };
    if (q === 'Q4') return { bg: '#FFEDD5', text: '#C2410C', border: '#FDBA74' };
    return { bg: '#F1F5F9', text: '#334155', border: '#CBD5E1' };
  };

  return (
    <div style={{ display: 'grid', gap: '20px' }}>
      {/* Resumen Comparativo de las 5 Revistas Científicas */}
      <div className="card" style={{ padding: '18px 20px', borderTop: '4px solid #1D4ED8' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
          <div>
            <h4 style={{ margin: 0, fontSize: '15.5px', fontWeight: 900, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Target size={18} color="#1D4ED8" /> Tablero Predictivo de Ascenso de Cuartil (CiteScore & SJR) — 5 Revistas Científicas
            </h4>
            <p style={{ margin: '3px 0 0', fontSize: '12px', color: '#64748B' }}>
              Umbrales empíricos calculados directamente contra las {scimagoMeta.total.toLocaleString('es-CO')} revistas del catálogo oficial SCImago ({scimagoMeta.year}) y ventana Scopus de 4 años. Haz clic en una revista para abrir su simulador táctico.
            </p>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
            <thead>
              <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', fontSize: '11px', color: '#475569', textTransform: 'uppercase' }}>
                <th style={{ padding: '9px' }}>Revista Científica</th>
                <th style={{ padding: '9px', textAlign: 'center' }}>Cuartil Actual</th>
                <th style={{ padding: '9px', textAlign: 'center' }}>Publindex</th>
                <th style={{ padding: '9px', textAlign: 'center' }}>CiteScore 25 / Tracker 26</th>
                <th style={{ padding: '9px', textAlign: 'center' }}>SJR Actual</th>
                <th style={{ padding: '9px', textAlign: 'center' }}>Proyección 2027</th>
                <th style={{ padding: '9px', textAlign: 'center' }}>Próxima Meta</th>
                <th style={{ padding: '9px', textAlign: 'right' }}>Brecha Citas (4 años)</th>
              </tr>
            </thead>
            <tbody>
              {journals.map((j) => {
                const qc = qBadgeColor(j.bestScopusQuartile);
                const isSel = activeJournal?.id === j.id;
                return (
                  <tr
                    key={j.id}
                    onClick={() => setSelectedId(j.id)}
                    style={{
                      borderBottom: '1px solid #F1F5F9',
                      cursor: 'pointer',
                      background: isSel ? '#EFF6FF' : 'transparent',
                    }}
                  >
                    <td style={{ padding: '10px 9px' }}>
                      <div style={{ fontWeight: 800, color: '#0F172A' }}>{j.name}</div>
                      <div style={{ fontSize: '11px', color: '#64748B' }}>
                        ISSN {j.issn} · h-Scholar: <strong>{j.hIndexScholar}</strong> {j.coeditorName ? `· ${j.coeditorName}` : ''}
                      </div>
                    </td>
                    <td style={{ padding: '10px 9px', textAlign: 'center' }}>
                      <span style={{ padding: '3px 9px', borderRadius: '999px', background: qc.bg, color: qc.text, border: `1px solid ${qc.border}`, fontWeight: 800, fontSize: '11.5px' }}>
                        {j.bestScopusQuartile}
                      </span>
                    </td>
                    <td style={{ padding: '10px 9px', textAlign: 'center', fontWeight: 700, color: '#334155' }}>
                      {j.publindexCategory}
                    </td>
                    <td style={{ padding: '10px 9px', textAlign: 'center', fontWeight: 800, color: '#0F172A' }}>
                      {j.citeScoreCurrent ?? '—'} <span style={{ color: '#94A3B8' }}>/</span>{' '}
                      <span style={{ color: '#0284C7' }}>{j.citeScoreTracker2026 ?? '—'}</span>
                    </td>
                    <td style={{ padding: '10px 9px', textAlign: 'center', fontWeight: 700 }}>
                      {j.sjrCurrent ?? '—'}
                    </td>
                    <td style={{ padding: '10px 9px', textAlign: 'center' }}>
                      <span style={{ fontWeight: 800, color: '#09843B' }}>CS {j.projectedCiteScore2027}</span>
                      {j.projectedSjr2027 && (
                        <div style={{ fontSize: '10.5px', color: '#64748B' }}>SJR {j.projectedSjr2027}</div>
                      )}
                    </td>
                    <td style={{ padding: '10px 9px', textAlign: 'center' }}>
                      <span style={{ padding: '3px 9px', borderRadius: '8px', background: '#F0FDF4', color: '#15803D', border: '1px solid #BBF7D0', fontWeight: 800, fontSize: '11.5px' }}>
                        → {j.targetNextQuartile}
                      </span>
                    </td>
                    <td style={{ padding: '10px 9px', textAlign: 'right', fontWeight: 900, color: '#1D4ED8' }}>
                      +{j.additionalCitationsNeeded} citas
                      <div style={{ fontSize: '10.5px', fontWeight: 600, color: '#64748B' }}>
                        en {j.docsWindow4y} docs (CS ≥ {j.targetCiteScoreRequired})
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Simulador Interactivo de la Revista Seleccionada */}
      {activeJournal && simulation && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '20px' }}>
          <div className="card" style={{ padding: '20px 22px', borderLeft: '4px solid #09843B' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', marginBottom: '14px' }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#09843B', textTransform: 'uppercase' }}>
                  Simulador Táctico de Denominador y Citación Scopus
                </div>
                <h4 style={{ margin: '3px 0 0', fontSize: '17px', fontWeight: 900, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <Sliders size={17} color="#09843B" /> {activeJournal.name}
                </h4>
                <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                  Categoría pivote: <strong>{activeJournal.targetCategoryName}</strong>
                </div>
              </div>
              {activeJournal.ojsUrl && (
                <a href={activeJournal.ojsUrl} target="_blank" rel="noreferrer" style={{ fontSize: '12px', fontWeight: 700, color: '#1D4ED8', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  OJS <ExternalLink size={13} />
                </a>
              )}
            </div>

            <div style={{ display: 'grid', gap: '16px', marginTop: '12px' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', fontWeight: 700, marginBottom: '5px' }}>
                  <span>1. Citas adicionales capturadas en Scopus (ventana 4 años):</span>
                  <strong style={{ color: '#1D4ED8' }}>+{simAdditionalCitations} citas</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={250}
                  step={5}
                  value={simAdditionalCitations}
                  onChange={(e) => setSimAdditionalCitations(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#1D4ED8' }}
                />
                <div style={{ fontSize: '11px', color: '#64748B' }}>
                  Citas estimadas base actual: {activeJournal.estimatedCurrentCitations4y} → Total simulado: <strong>{simulation.simulatedTotalCitations} citas</strong>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', fontWeight: 700, marginBottom: '5px' }}>
                  <span>2. Artículos publicados en el año (control de inflación de volumen):</span>
                  <strong style={{ color: simAnnualArticles > 32 ? '#DC2626' : '#09843B' }}>{simAnnualArticles} art./año</strong>
                </div>
                <input
                  type="range"
                  min={12}
                  max={60}
                  step={2}
                  value={simAnnualArticles}
                  onChange={(e) => setSimAnnualArticles(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#09843B' }}
                />
                <div style={{ fontSize: '11px', color: '#64748B' }}>
                  Denominador 4 años resultante: <strong>{simulation.simulatedDocs4y} documentos citables</strong>
                </div>
              </div>

              <div style={{
                padding: '14px 16px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #0F172A, #1E293B)',
                color: 'white',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                flexWrap: 'wrap',
              }}>
                <div>
                  <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#93C5FD', textTransform: 'uppercase' }}>
                    CiteScore Resultante Simulado
                  </div>
                  <div style={{ fontSize: '26px', fontWeight: 900, color: '#FFFFFF' }}>
                    {simulation.simulatedCiteScore}
                  </div>
                  <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.75)' }}>
                    Meta requerida para {activeJournal.targetNextQuartile}: ≥ {activeJournal.targetCiteScoreRequired}
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#86EFAC', textTransform: 'uppercase' }}>
                    Cuartil Proyectado en Escenario
                  </div>
                  <div style={{ fontSize: '24px', fontWeight: 900, color: '#4ADE80' }}>
                    {simulation.achievedQuartile}
                  </div>
                  <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.75)' }}>
                    Probabilidad base: {activeJournal.ascentProbabilityLabel}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Umbrales por Categoría SCImago + Hoja de Ruta */}
          <div className="card" style={{ padding: '20px 22px' }}>
            <h4 style={{ margin: '0 0 10px', fontSize: '15px', fontWeight: 800, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '7px' }}>
              <Award size={17} color="#7C3AED" /> Umbrales Empíricos por Categoría Temática & Plan Editorial
            </h4>

            <div style={{ overflowX: 'auto', marginBottom: '14px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11.5px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', color: '#475569' }}>
                    <th style={{ padding: '7px' }}>Subject Category (Scopus/SCImago)</th>
                    <th style={{ padding: '7px', textAlign: 'center' }}>Actual</th>
                    <th style={{ padding: '7px', textAlign: 'center' }}>Corte Q3</th>
                    <th style={{ padding: '7px', textAlign: 'center' }}>Corte Q2</th>
                    <th style={{ padding: '7px', textAlign: 'center' }}>Corte Q1</th>
                  </tr>
                </thead>
                <tbody>
                  {(activeJournal.categoryBenchmarks || []).map((cb: any, idx: number) => (
                    <tr key={idx} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '7px', fontWeight: 700, color: '#0F172A' }}>
                        {cb.categoryName}
                        <div style={{ fontSize: '10px', color: '#64748B' }}>{cb.totalJournalsInCategory} revistas mundiales</div>
                      </td>
                      <td style={{ padding: '7px', textAlign: 'center', fontWeight: 800 }}>{cb.currentQuartile}</td>
                      <td style={{ padding: '7px', textAlign: 'center' }}>
                        CS {cb.q3MinCitesPerDoc}
                        <div style={{ fontSize: '10px', color: '#64748B' }}>SJR {cb.q3MinSjr}</div>
                      </td>
                      <td style={{ padding: '7px', textAlign: 'center' }}>
                        CS {cb.q2MinCitesPerDoc}
                        <div style={{ fontSize: '10px', color: '#64748B' }}>SJR {cb.q2MinSjr}</div>
                      </td>
                      <td style={{ padding: '7px', textAlign: 'center', fontWeight: 700, color: '#15803D' }}>
                        CS {cb.q1MinCitesPerDoc}
                        <div style={{ fontSize: '10px', color: '#64748B' }}>SJR {cb.q1MinSjr}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '12px 14px' }}>
              <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#1E293B', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Sparkles size={14} color="#09843B" /> Acciones Editoriales Recomendadas ({activeJournal.editorInChief || 'Equipo Editorial'})
              </div>
              <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12px', color: '#334155', lineHeight: 1.6 }}>
                {(activeJournal.strategicRecommendations || []).map((rec: string, idx: number) => (
                  <li key={idx}>{rec}</li>
                ))}
              </ul>
            </div>

            {/* Serie Histórica Rápida */}
            <div style={{ marginTop: '12px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <TrendingUp size={13} /> Serie CiteScore:
              </span>
              {(activeJournal.historicalSeries || []).map((pt: any) => (
                <span key={pt.year} style={{ padding: '3px 8px', borderRadius: '6px', background: '#F1F5F9', fontSize: '11px', fontWeight: 700, color: '#334155' }}>
                  {pt.year}: <strong>{pt.citeScore ?? '—'}</strong>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
