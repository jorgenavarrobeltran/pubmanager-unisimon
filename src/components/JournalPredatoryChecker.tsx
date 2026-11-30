'use client';

import { useState, useMemo } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  ExternalLink,
  CheckCircle2,
  XCircle,
  BookOpen,
  Printer,
  RotateCcw,
  Save,
} from 'lucide-react';
import {
  PREDATORY_QUESTIONS,
  RESPONSIBILITY_CLAUSE_POINTS,
  TRIANGULATION_LINKS,
  VERIFICATION_ROUTE_STEPS,
  evaluateJournalSuitability,
  type QuartileType,
} from '@/lib/articlesTypesAndConstants';

interface Props {
  initialJournalName?: string;
  initialPublisher?: string;
  initialIssn?: string;
  initialQuartile?: QuartileType;
  initialAnswers?: Record<string, 'SI' | 'NO'>;
  initialResponsibilityAccepted?: boolean;
  onSaveResult?: (payload: {
    journalName: string;
    publisher: string;
    issn: string;
    quartile: QuartileType;
    answers: Record<string, 'SI' | 'NO'>;
    responsibilityAccepted: boolean;
  }) => Promise<void> | void;
  compact?: boolean;
}

export default function JournalPredatoryChecker({
  initialJournalName = '',
  initialPublisher = '',
  initialIssn = '',
  initialQuartile = 'Q1',
  initialAnswers = {},
  initialResponsibilityAccepted = false,
  onSaveResult,
  compact = false,
}: Props) {
  const [journalName, setJournalName] = useState(initialJournalName);
  const [publisher, setPublisher] = useState(initialPublisher);
  const [issn, setIssn] = useState(initialIssn);
  const [quartile, setQuartile] = useState<QuartileType>(initialQuartile);
  const [answers, setAnswers] = useState<Record<string, 'SI' | 'NO'>>(initialAnswers);
  const [responsibilityAccepted, setResponsibilityAccepted] = useState(initialResponsibilityAccepted);
  const [showProtocolGuide, setShowProtocolGuide] = useState(!compact);
  const [saving, setSaving] = useState(false);
  const [liveLookupQuery, setLiveLookupQuery] = useState(initialIssn || initialJournalName || '');
  const [liveLookupBusy, setLiveLookupBusy] = useState(false);
  const [liveJournalInfo, setLiveJournalInfo] = useState<any | null>(null);
  const [liveLookupError, setLiveLookupError] = useState<string | null>(null);

  const handleLiveScopusCheck = async () => {
    const q = (liveLookupQuery || issn || journalName).trim();
    if (!q) return;
    setLiveLookupBusy(true);
    setLiveLookupError(null);
    try {
      const res = await fetch(`/api/live-sync?action=lookup-journal&query=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok || !data.found) {
        setLiveJournalInfo(null);
        setLiveLookupError('No se encontraron registros en Scopus, DOAJ ni OpenAlex para ese ISSN o título. Revise ortografía o verifique posible revista no indexada.');
        return;
      }
      setLiveJournalInfo(data);
      if (data.title) setJournalName(data.title);
      if (data.publisher) setPublisher(data.publisher);
      if (data.issnOnline || data.issnPrint) setIssn(data.issnOnline || data.issnPrint);
      if (data.quartile) setQuartile(data.quartile as QuartileType);

      // Auto-populate Q6 (Active in Whitelists: Scopus / DOAJ) & Q11 (Volume Inflation in SCImago)
      setAnswers((prev) => ({
        ...prev,
        Q6: data.scopusActive || data.inDoaj ? 'SI' : data.inScopus && !data.scopusActive ? 'NO' : prev.Q6,
        ...(data.totalDocsYear != null ? { Q11: data.volumeInflationAlert ? 'SI' : 'NO' } : {}),
      }));
    } catch {
      setLiveLookupError('Error de conexión al consultar Elsevier Scopus / DOAJ.');
    } finally {
      setLiveLookupBusy(false);
    }
  };

  const answeredCount = Object.keys(answers).length;
  const evaluation = useMemo(
    () => evaluateJournalSuitability(answers, publisher, quartile),
    [answers, publisher, quartile]
  );

  const groupedQuestions = useMemo(() => {
    const map = new Map<string, typeof PREDATORY_QUESTIONS>();
    for (const q of PREDATORY_QUESTIONS) {
      const arr = map.get(q.category) || [];
      arr.push(q);
      map.set(q.category, arr);
    }
    return Array.from(map.entries());
  }, []);

  const verdictStyle = useMemo(() => {
    if (answeredCount < 15) {
      return {
        bg: '#F8FAFC',
        border: '#CBD5E1',
        color: '#334155',
        title: `En diligenciamiento (${answeredCount}/15 preguntas respondidas)`,
        desc: 'Responda las 15 preguntas dicotómicas del protocolo institucional para obtener el dictamen definitivo de idoneidad editorial.',
        icon: <BookOpen size={26} color="#475569" />,
      };
    }
    if (evaluation.verdict === 'IDONEA') {
      return {
        bg: '#ECFDF5',
        border: '#10B981',
        color: '#065F46',
        title: '🟢 REVISTA IDÓNEA — Apta para Postulación',
        desc: 'La revista supera los filtros críticos de autenticidad web, indexación activa, transparencia editorial y Ciencia Abierta.',
        icon: <ShieldCheck size={28} color="#059669" />,
      };
    }
    if (evaluation.verdict === 'SEGUNDA_VERIFICACION') {
      return {
        bg: '#FFFBEB',
        border: '#F59E0B',
        color: '#92400E',
        title: '🟡 REQUIERE SEGUNDA VERIFICACIÓN — Consultar con Publicaciones',
        desc: 'No presenta banderas rojas críticas de clonación o listas negras, pero registra alertas preventivas que deben ser validadas con el Profesional de Publicaciones asignado a su Facultad.',
        icon: <AlertTriangle size={28} color="#D97706" />,
      };
    }
    return {
      bg: '#FEF2F2',
      border: '#EF4444',
      color: '#991B1B',
      title: '🔴 REVISTA NO IDÓNEA — Alto Riesgo Depredador o Clonación',
      desc: 'Presenta fallos críticos de indexación, listas negras, métricas falsas o múltiples banderas rojas editoriales. Se recomienda NO postular ni comprometer recursos institucionales.',
      icon: <ShieldAlert size={28} color="#DC2626" />,
    };
  }, [answeredCount, evaluation]);

  const handleSave = async () => {
    if (!onSaveResult) return;
    setSaving(true);
    try {
      await onSaveResult({
        journalName,
        publisher,
        issn,
        quartile,
        answers,
        responsibilityAccepted,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Enlaces rápidos de Triangulación Oficial */}
      <div
        style={{
          background: 'white',
          borderRadius: '16px',
          border: '1px solid #E2E8F0',
          padding: '18px 20px',
          boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
              🔍 Fuentes Oficiales para Triangulación de Reputación Editorial
            </h3>
            <p style={{ margin: '2px 0 0', fontSize: '12.5px', color: '#64748B' }}>
              Abra la fuente primaria antes de marcar las respuestas (nunca valide una revista únicamente por su propio sitio web).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowProtocolGuide((v) => !v)}
            style={{
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid #CBD5E1',
              background: '#F8FAFC',
              fontSize: '12px',
              fontWeight: 700,
              color: '#334155',
              cursor: 'pointer',
            }}
          >
            {showProtocolGuide ? 'Ocultar Ruta de 6 Pasos' : 'Ver Ruta Oficial de 6 Pasos'}
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {TRIANGULATION_LINKS.map((link) => (
            <a
              key={link.url}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 12px',
                borderRadius: '10px',
                background: '#F1F5F9',
                border: '1px solid #E2E8F0',
                fontSize: '12px',
                fontWeight: 700,
                color: '#0F172A',
                textDecoration: 'none',
              }}
            >
              <span>{link.label}</span>
              <span style={{ fontSize: '10px', padding: '2px 6px', borderRadius: '99px', background: '#E2E8F0', color: '#475569' }}>
                {link.tag}
              </span>
              <ExternalLink size={12} color="#09843B" />
            </a>
          ))}
        </div>

        {showProtocolGuide && (
          <div
            style={{
              marginTop: '14px',
              paddingTop: '14px',
              borderTop: '1px dashed #CBD5E1',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: '10px',
            }}
          >
            {VERIFICATION_ROUTE_STEPS.map((s) => (
              <div
                key={s.step}
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#09843B', marginBottom: '3px' }}>
                  Paso {s.step}: {s.title}
                </div>
                <div style={{ fontSize: '11.5px', color: '#475569', lineHeight: 1.45 }}>{s.desc}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Consulta Automática en Vivo (API Oficial Elsevier Scopus + DOAJ + OpenAlex) */}
      <div
        style={{
          background: 'linear-gradient(135deg, #FFF7ED 0%, #FFFFFF 100%)',
          borderRadius: '16px',
          border: '1px solid #FDBA74',
          padding: '18px 20px',
          boxShadow: '0 2px 10px rgba(234, 88, 12, 0.06)',
        }}
      >
        <div style={{ fontSize: '14px', fontWeight: 800, color: '#9A3412', marginBottom: '4px' }}>
          🔬 Consulta Automática en Tiempo Real — API Oficial Elsevier Scopus + DOAJ + OpenAlex
        </div>
        <p style={{ margin: '0 0 10px', fontSize: '12px', color: '#7C2D12' }}>
          Ingrese el ISSN (recomendado, ej. 0959-6526 o 0124-0137) o el nombre exacto de la revista para verificar automáticamente cobertura activa en Scopus, CiteScore, SJR, cuartil oficial y registro DOAJ.
        </p>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <input
            value={liveLookupQuery}
            onChange={(e) => setLiveLookupQuery(e.target.value)}
            placeholder="ISSN (ej. 2045-2322) o título exacto de la revista..."
            style={{ flex: 1, minWidth: '240px', padding: '9px 12px', borderRadius: '10px', border: '1px solid #FDBA74', fontSize: '13px', background: 'white' }}
          />
          <button
            type="button"
            disabled={liveLookupBusy}
            onClick={handleLiveScopusCheck}
            style={{
              padding: '9px 16px',
              borderRadius: '10px',
              border: 'none',
              background: '#EA580C',
              color: 'white',
              fontSize: '13px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {liveLookupBusy ? 'Verificando en Scopus...' : 'Verificar en Scopus + DOAJ'}
          </button>
        </div>

        {liveLookupError && (
          <div style={{ marginTop: '10px', padding: '10px 12px', borderRadius: '10px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '12px', fontWeight: 700 }}>
            ⚠️ {liveLookupError}
          </div>
        )}

        {liveJournalInfo && (
          <div
            style={{
              marginTop: '12px',
              padding: '12px 14px',
              borderRadius: '12px',
              background: liveJournalInfo.scopusDiscontinuedWarning ? '#FEF2F2' : '#ECFDF5',
              border: `1px solid ${liveJournalInfo.scopusDiscontinuedWarning ? '#EF4444' : '#10B981'}`,
              fontSize: '12.5px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '6px' }}>
              <div style={{ fontWeight: 800, color: '#0F172A', fontSize: '14px' }}>
                {liveJournalInfo.title}{' '}
                <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '99px', background: liveJournalInfo.scopusActive ? '#059669' : '#64748B', color: 'white', marginLeft: '6px' }}>
                  {liveJournalInfo.scopusActive
                    ? `SCOPUS ACTIVA · ${liveJournalInfo.scimagoQuartile ? `SCImago ${liveJournalInfo.scimagoQuartile}` : `CiteScore ${liveJournalInfo.quartile}`}`
                    : liveJournalInfo.inScopus
                    ? 'DESCONTINUADA EN SCOPUS'
                    : 'NO INDEXADA EN SCOPUS'}
                </span>
                {liveJournalInfo.openAccessDiamond && (
                  <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '99px', background: '#7C3AED', color: 'white', marginLeft: '6px' }}>
                    💎 Diamante ($0 APC)
                  </span>
                )}
                {liveJournalInfo.inDoaj && (
                  <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '99px', background: '#0284C7', color: 'white', marginLeft: '6px' }}>
                    ✓ DOAJ
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', gap: '10px' }}>
                {liveJournalInfo.scimagoUrl && (
                  <a href={liveJournalInfo.scimagoUrl} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 800, color: '#C2410C', fontSize: '12px' }}>
                    Ficha SCImago ↗
                  </a>
                )}
                {liveJournalInfo.scopusUrl && (
                  <a href={liveJournalInfo.scopusUrl} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 800, color: '#0369A1', fontSize: '12px' }}>
                    Ficha Scopus ↗
                  </a>
                )}
              </div>
            </div>
            {liveJournalInfo.scopusDiscontinuedWarning && (
              <div style={{ color: '#B91C1C', fontWeight: 800, marginBottom: '6px' }}>{liveJournalInfo.scopusDiscontinuedWarning}</div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', color: '#334155' }}>
              <span><strong>Editorial:</strong> {liveJournalInfo.publisher}</span>
              {liveJournalInfo.scimagoQuartile && (
                <span><strong>Cuartil Oficial SCImago ({liveJournalInfo.scimagoYear}):</strong> {liveJournalInfo.scimagoQuartile}</span>
              )}
              {liveJournalInfo.coverageYears && <span><strong>Cobertura Scopus:</strong> {liveJournalInfo.coverageYears}</span>}
              {liveJournalInfo.citeScoreCurrent != null && (
                <span><strong>CiteScore ({liveJournalInfo.citeScoreCurrentYear}):</strong> {liveJournalInfo.citeScoreCurrent}</span>
              )}
              {liveJournalInfo.citeScoreTracker != null && (
                <span><strong>Tracker ({liveJournalInfo.citeScoreTrackerYear}):</strong> {liveJournalInfo.citeScoreTracker}</span>
              )}
              {liveJournalInfo.sjr != null && <span><strong>SJR:</strong> {liveJournalInfo.sjr}</span>}
              {liveJournalInfo.snip != null && <span><strong>SNIP:</strong> {liveJournalInfo.snip}</span>}
              {liveJournalInfo.totalDocsYear != null && (
                <span><strong>Docs SCImago ({liveJournalInfo.scimagoYear} / 3 años):</strong> {liveJournalInfo.totalDocsYear} / {liveJournalInfo.totalDocs3Years}</span>
              )}
              {liveJournalInfo.hIndex != null && <span><strong>H-Index:</strong> {liveJournalInfo.hIndex}</span>}
            </div>
            {Array.isArray(liveJournalInfo.scimagoCategories) && liveJournalInfo.scimagoCategories.length > 0 && (
              <div style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {liveJournalInfo.scimagoCategories.map((c: any) => (
                  <span key={`${c.name}-${c.quartile}`} style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '6px', background: 'rgba(15,23,42,0.06)', color: '#1E293B' }}>
                    {c.name}: <strong>{c.quartile}</strong>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Datos de la revista evaluada */}
      <div
        style={{
          background: 'white',
          borderRadius: '16px',
          border: '1px solid #E2E8F0',
          padding: '18px 20px',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '12px',
        }}
      >
        <div>
          <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>
            Nombre de la Revista Evaluada
          </label>
          <input
            value={journalName}
            onChange={(e) => setJournalName(e.target.value)}
            placeholder="Ej: Journal of Cleaner Production"
            style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
          />
        </div>
        <div>
          <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>
            Editorial (Publisher)
          </label>
          <input
            value={publisher}
            onChange={(e) => setPublisher(e.target.value)}
            placeholder="Ej: Elsevier, Springer, MDPI..."
            style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
          />
        </div>
        <div>
          <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>
            ISSN / e-ISSN
          </label>
          <input
            value={issn}
            onChange={(e) => setIssn(e.target.value)}
            placeholder="Ej: 0959-6526"
            style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
          />
        </div>
        <div>
          <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>
            Cuartil Verificado (SJR / JCR)
          </label>
          <select
            value={quartile}
            onChange={(e) => setQuartile(e.target.value as QuartileType)}
            style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
          >
            <option value="Q1">Q1</option>
            <option value="Q2">Q2</option>
            <option value="Q3">Q3</option>
            <option value="Q4">Q4</option>
            <option value="S/C">Sin cuartil / Publindex</option>
          </select>
        </div>
      </div>

      {/* Las 15 preguntas oficiales agrupadas por dimensión */}
      {groupedQuestions.map(([category, items]) => (
        <div
          key={category}
          style={{
            background: 'white',
            borderRadius: '16px',
            border: '1px solid #E2E8F0',
            padding: '18px 20px',
          }}
        >
          <h4 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>{category}</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {items.map((q) => {
              const current = answers[q.id];
              const isFavorable = current ? current === q.idealAnswer : null;
              return (
                <div
                  key={q.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '14px',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    background:
                      isFavorable === null
                        ? '#F8FAFC'
                        : isFavorable
                          ? '#F0FDF4'
                          : q.criticalIfWrong
                            ? '#FEF2F2'
                            : '#FFFBEB',
                    border: `1px solid ${
                      isFavorable === null
                        ? '#E2E8F0'
                        : isFavorable
                          ? '#BBF7D0'
                          : q.criticalIfWrong
                            ? '#FECACA'
                            : '#FDE68A'
                    }`,
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: '#1E293B', lineHeight: 1.45 }}>
                      <strong style={{ color: '#09843B' }}>{q.number}.</strong> {q.question}
                      {q.criticalIfWrong && (
                        <span
                          style={{
                            marginLeft: '8px',
                            fontSize: '10.5px',
                            padding: '2px 6px',
                            borderRadius: '99px',
                            background: '#FEE2E2',
                            color: '#991B1B',
                            fontWeight: 700,
                          }}
                        >
                          Criterio Crítico
                        </span>
                      )}
                    </div>
                    {isFavorable === false && (
                      <div style={{ marginTop: '4px', fontSize: '11.5px', fontWeight: 600, color: q.criticalIfWrong ? '#B91C1C' : '#B45309' }}>
                        ⚠️ {q.warningLabel}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                    {(['SI', 'NO'] as const).map((opt) => {
                      const selected = current === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                          style={{
                            minWidth: '54px',
                            padding: '7px 12px',
                            borderRadius: '8px',
                            border: selected ? '2px solid #0F172A' : '1px solid #CBD5E1',
                            background: selected
                              ? opt === q.idealAnswer
                                ? '#059669'
                                : '#DC2626'
                              : 'white',
                            color: selected ? 'white' : '#334155',
                            fontWeight: 800,
                            fontSize: '12px',
                            cursor: 'pointer',
                          }}
                        >
                          {opt === 'SI' ? 'SÍ' : 'NO'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {/* Cláusula Oficial de Responsabilidad de 5 puntos */}
      <div
        style={{
          background: '#F8FAFC',
          borderRadius: '16px',
          border: '1px solid #CBD5E1',
          padding: '18px 20px',
        }}
      >
        <h4 style={{ margin: '0 0 10px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
          📜 Cláusula Institucional de Responsabilidad sobre Selección de Revista
        </h4>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '12px' }}>
          {RESPONSIBILITY_CLAUSE_POINTS.map((pt, i) => (
            <div key={i} style={{ fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>
              {pt}
            </div>
          ))}
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
          <input
            type="checkbox"
            checked={responsibilityAccepted}
            onChange={(e) => setResponsibilityAccepted(e.target.checked)}
            style={{ width: '17px', height: '17px', accentColor: '#09843B' }}
          />
          Acepto y certifico el cumplimiento de los 5 puntos de la Cláusula de Responsabilidad Institucional.
        </label>
      </div>

      {/* Semáforo Dictamen en Vivo */}
      <div
        style={{
          background: verdictStyle.bg,
          border: `2px solid ${verdictStyle.border}`,
          borderRadius: '16px',
          padding: '20px 22px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
          <div style={{ flexShrink: 0, marginTop: '2px' }}>{verdictStyle.icon}</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: '16px', fontWeight: 800, color: verdictStyle.color }}>{verdictStyle.title}</div>
            <p style={{ margin: '4px 0 10px', fontSize: '13px', color: verdictStyle.color, opacity: 0.92, lineHeight: 1.5 }}>
              {verdictStyle.desc}
            </p>

            {evaluation.criticalFailures.length > 0 && (
              <div style={{ marginBottom: '8px' }}>
                {evaluation.criticalFailures.map((f, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: '#991B1B', marginBottom: '3px' }}>
                    <XCircle size={14} /> {f}
                  </div>
                ))}
              </div>
            )}

            {evaluation.warnings.length > 0 && (
              <div>
                {evaluation.warnings.map((w, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: '#92400E', marginBottom: '3px' }}>
                    <AlertTriangle size={14} /> {w}
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '14px' }}>
              {onSaveResult && (
                <button
                  type="button"
                  disabled={saving || answeredCount < 15 || !responsibilityAccepted}
                  onClick={handleSave}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '10px 18px',
                    borderRadius: '10px',
                    border: 'none',
                    background: answeredCount < 15 || !responsibilityAccepted ? '#94A3B8' : '#09843B',
                    color: 'white',
                    fontSize: '13px',
                    fontWeight: 800,
                    cursor: answeredCount < 15 || !responsibilityAccepted ? 'not-allowed' : 'pointer',
                  }}
                >
                  <Save size={15} />
                  {saving ? 'Guardando evaluación...' : 'Guardar Verificación en el Expediente'}
                </button>
              )}

              <button
                type="button"
                onClick={() => window.print()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '9px 14px',
                  borderRadius: '10px',
                  border: '1px solid #CBD5E1',
                  background: 'white',
                  color: '#334155',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Printer size={14} /> Imprimir / Guardar PDF
              </button>

              <button
                type="button"
                onClick={() => {
                  setAnswers({});
                  setResponsibilityAccepted(false);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '9px 14px',
                  borderRadius: '10px',
                  border: '1px solid #CBD5E1',
                  background: 'white',
                  color: '#64748B',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <RotateCcw size={14} /> Reiniciar respuestas
              </button>
            </div>
            {onSaveResult && (answeredCount < 15 || !responsibilityAccepted) && (
              <div style={{ marginTop: '8px', fontSize: '11.5px', color: '#64748B' }}>
                * Para adjuntar al expediente debe responder las 15 preguntas ({answeredCount}/15) y marcar la Cláusula de Responsabilidad.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
