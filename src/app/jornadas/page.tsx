'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import {
  Presentation, Plus, Download, Upload, Search, Award, Users, Calendar,
  Clock, CheckCircle2, Star, Sparkles, Building2, FileSpreadsheet,
  FileText, Image as ImageIcon, ExternalLink, TrendingUp, BookOpen, X, Loader2, Lightbulb,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { OFFICIAL_UNISIMON_FACULTIES, TRANSVERSAL_INSTITUTIONAL_UNITS, normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import {
  parseJornadaRelacionExcel,
  parseJornadaSurveyExcel,
  exportJornadaReportExcel,
  type JornadaEdition,
  type JornadaSession,
  type JornadaParticipant,
} from '@/lib/jornadasExcelTools';

const COLORS = ['#09843B', '#2563EB', '#7C3AED', '#EA580C', '#0891B2', '#DB2777', '#CA8A04'];
const PAGE_SIZE = 18;

const shortFac = (f: string) =>
  normalizeUnisimonFaculty(f, '', { allowTransversal: true, fallback: f });

export default function JornadasCapacitacionPage() {
  const { isReadOnly } = useAuth();
  const canEdit = !isReadOnly('jornadas');

  const [editions, setEditions] = useState<JornadaEdition[]>([]);
  const [selectedEditionId, setSelectedEditionId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'metricas' | 'agenda' | 'participantes' | 'encuesta' | 'archivos'>('metricas');
  const [showHistoricalCompare, setShowHistoricalCompare] = useState(false);
  const [savingCloud, setSavingCloud] = useState(false);
  const [statusBanner, setStatusBanner] = useState('');

  // Modals
  const [showNewEditionModal, setShowNewEditionModal] = useState(false);
  const [showAddSessionModal, setShowAddSessionModal] = useState(false);
  const [showAddParticipantModal, setShowAddParticipantModal] = useState(false);

  // Filters for Participants tab
  const [partSearch, setPartSearch] = useState('');
  const [sedeFilter, setSedeFilter] = useState('all');
  const [facFilter, setFacFilter] = useState('all');
  const [rolFilter, setRolFilter] = useState('all');
  const [certFilter, setCertFilter] = useState<'all' | 'si' | 'no'>('all');
  const [page, setPage] = useState(1);

  // Search for Open Topics in Survey tab
  const [topicSearch, setTopicSearch] = useState('');

  // New Edition form state
  const nextEdNum = useMemo(
    () => Math.max(0, ...editions.map(e => e.editionNumber || 0)) + 1,
    [editions]
  );
  const [newEdForm, setNewEdForm] = useState({
    editionNumber: 4,
    year: new Date().getFullYear() + 1,
    title: '4.ª Jornada de Fortalecimiento de la Investigación y Divulgación Científica',
    subtitle: 'Innovación, Inteligencia Artificial y Visibilidad Científica',
    datesLabel: 'Junio',
    scheduleLabel: '8:30 a.m. a 12:00 m.',
    modality: 'Virtual — Microsoft Teams',
    status: 'En planeación' as JornadaEdition['status'],
    totalHours: 9,
    minHoursRequired: 6,
    coordinators: 'PhD. Nataly Galán, MSc. Jorge Navarro, Esp. Heidy Borja',
    purpose: 'Fortalecer las competencias investigativas, éticas y editoriales de los docentes e investigadores de la Universidad Simón Bolívar.',
  });

  // New Session form state
  const [newSessionForm, setNewSessionForm] = useState({
    day: 'Día 1',
    time: '9:00 a.m. – 10:00 a.m.',
    title: '',
    speaker: '',
    speakerRole: '',
    type: 'ponencia' as JornadaSession['type'],
    objective: '',
  });

  // New Participant manual form
  const [newPartForm, setNewPartForm] = useState({
    documento: '',
    nombre: '',
    correo: '',
    rol: 'Profesor',
    sede: 'Barranquilla',
    facultad: 'Ciencias de la Salud',
    grupo: 'Sin grupo adscrito',
    asistenciaDia1: true,
    asistenciaDia2: true,
    evaluacionCompletada: true,
    puntajeEvaluacion: '20',
  });

  // Load persisted editions from Supabase Cloud Storage on mount
  useEffect(() => {
    fetch('/api/jornadas')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (data && Array.isArray(data.editions) && data.editions.length > 0) {
          const sorted = [...data.editions].sort((a: JornadaEdition, b: JornadaEdition) => b.editionNumber - a.editionNumber);
          setEditions(sorted);
          setSelectedEditionId(sorted[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const persistEditions = useCallback(async (nextList: JornadaEdition[], msg?: string) => {
    const sorted = [...nextList].sort((a, b) => b.editionNumber - a.editionNumber);
    setEditions(sorted);
    setSavingCloud(true);
    try {
      const res = await fetch('/api/jornadas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ editions: sorted }),
      });
      if (res.ok && msg) {
        setStatusBanner(msg);
        setTimeout(() => setStatusBanner(''), 4000);
      }
    } finally {
      setSavingCloud(false);
    }
  }, []);

  const currentEdition = useMemo(
    () => editions.find(e => e.id === selectedEditionId) || editions[0],
    [editions, selectedEditionId]
  );

  // Reset pagination when filters or edition change
  useEffect(() => {
    setPage(1);
  }, [partSearch, sedeFilter, facFilter, rolFilter, certFilter, selectedEditionId]);

  const hasParticipantFilters = Boolean(
    partSearch.trim() ||
    sedeFilter !== 'all' ||
    facFilter !== 'all' ||
    rolFilter !== 'all' ||
    certFilter !== 'all'
  );

  // Filtered participants for table & reactive KPIs
  const filteredParticipants = useMemo(() => {
    if (!currentEdition) return [];
    const q = partSearch.toLowerCase().trim();
    return currentEdition.participants.filter(p => {
      const matchQ =
        !q ||
        p.nombre.toLowerCase().includes(q) ||
        p.documento.toLowerCase().includes(q) ||
        p.correo.toLowerCase().includes(q) ||
        p.grupo.toLowerCase().includes(q);
      const matchSede = sedeFilter === 'all' || p.sede === sedeFilter;
      const matchFac = facFilter === 'all' || shortFac(p.facultad) === facFilter;
      const matchRol = rolFilter === 'all' || p.rol === rolFilter;
      const matchCert =
        certFilter === 'all' ||
        (certFilter === 'si' && p.cumpleCertificacion) ||
        (certFilter === 'no' && !p.cumpleCertificacion);
      return matchQ && matchSede && matchFac && matchRol && matchCert;
    });
  }, [currentEdition, partSearch, sedeFilter, facFilter, rolFilter, certFilter]);

  // Derived analytics for selected edition (reactive to Faculty, Sede, Role, Cert & Search filters)
  const analytics = useMemo(() => {
    if (!currentEdition) return null;
    const parts = hasParticipantFilters ? filteredParticipants : (currentEdition.participants || []);
    const total = parts.length;
    const certificables = parts.filter(p => p.cumpleCertificacion).length;
    const certRate = total > 0 ? Number(((certificables / total) * 100).toFixed(1)) : 0;

    const sc = currentEdition.summaryCounts;
    const dia1Count = hasParticipantFilters ? parts.filter(p => p.asistenciaDia1).length : (sc.asistenciaDia1 || parts.filter(p => p.asistenciaDia1).length);
    const dia2Count = hasParticipantFilters ? parts.filter(p => p.asistenciaDia2).length : (sc.asistenciaDia2 || parts.filter(p => p.asistenciaDia2).length);
    const asistEfectivos = hasParticipantFilters ? parts.filter(p => p.asistenciaDia1 || p.asistenciaDia2).length : (sc.asistentesEfectivos || parts.filter(p => p.asistenciaDia1 || p.asistenciaDia2).length);
    const evaluadosCount = hasParticipantFilters ? parts.filter(p => p.evaluacionCompletada).length : (sc.evaluados || parts.filter(p => p.evaluacionCompletada).length);
    const preinscritosCount = hasParticipantFilters ? parts.filter(p => p.preinscrito !== false).length : (sc.preinscritos || total);
    const scoredParts = parts.filter(p => typeof p.puntajeEvaluacion === 'number' && p.puntajeEvaluacion > 0);
    const promEval = hasParticipantFilters
      ? (scoredParts.length > 0 ? Number((scoredParts.reduce((s, p) => s + (p.puntajeEvaluacion || 0), 0) / scoredParts.length).toFixed(1)) : sc.promedioEvaluacion)
      : sc.promedioEvaluacion;

    const funnelData = [
      { etapa: 'Preinscritos', cantidad: preinscritosCount, fill: '#64748B' },
      { etapa: 'Asistentes Totales', cantidad: asistEfectivos, fill: '#2563EB' },
      { etapa: 'Asistencia Día 1', cantidad: dia1Count, fill: '#0891B2' },
      { etapa: 'Asistencia Día 2', cantidad: dia2Count, fill: '#7C3AED' },
      { etapa: 'Evaluación Aprobada', cantidad: evaluadosCount, fill: '#D97706' },
      { etapa: 'Certificados (≥80%)', cantidad: certificables, fill: '#09843B' },
    ];

    // Faculty breakdown
    const facMap = new Map<string, { facultad: string; short: string; participantes: number; certificados: number }>();
    for (const p of parts) {
      const f = p.facultad ? normalizeUnisimonFaculty(p.facultad, '', { allowTransversal: true, fallback: p.facultad }) : 'Sin especificar';
      const entry = facMap.get(f) || { facultad: f, short: f, participantes: 0, certificados: 0 };
      entry.participantes++;
      if (p.cumpleCertificacion) entry.certificados++;
      facMap.set(f, entry);
    }
    const facultyData = Array.from(facMap.values()).sort((a, b) => b.participantes - a.participantes);

    // Sede breakdown
    const sedeMap = new Map<string, { name: string; value: number; certificados: number }>();
    for (const p of parts) {
      const s = p.sede || 'Barranquilla';
      const entry = sedeMap.get(s) || { name: s, value: 0, certificados: 0 };
      entry.value++;
      if (p.cumpleCertificacion) entry.certificados++;
      sedeMap.set(s, entry);
    }
    const sedeData = Array.from(sedeMap.values());

    // Role breakdown
    const rolMap = new Map<string, { name: string; value: number; certificados: number }>();
    for (const p of parts) {
      const r = p.rol || 'Profesor';
      const entry = rolMap.get(r) || { name: r, value: 0, certificados: 0 };
      entry.value++;
      if (p.cumpleCertificacion) entry.certificados++;
      rolMap.set(r, entry);
    }
    const rolData = Array.from(rolMap.values());

    // Top Research Groups
    const grpMap = new Map<string, { grupo: string; total: number; certificados: number }>();
    for (const p of parts) {
      if (!p.grupo || p.grupo === 'Sin grupo adscrito') continue;
      const g = grpMap.get(p.grupo) || { grupo: p.grupo, total: 0, certificados: 0 };
      g.total++;
      if (p.cumpleCertificacion) g.certificados++;
      grpMap.set(p.grupo, g);
    }
    const topGroups = Array.from(grpMap.values()).sort((a, b) => b.total - a.total).slice(0, 12);
    const uniqueGroupsCount = grpMap.size;

    return {
      total,
      certificables,
      certRate,
      preinscritosCount,
      asistEfectivos,
      dia1Count,
      dia2Count,
      evaluadosCount,
      promEval,
      funnelData,
      facultyData,
      sedeData,
      rolData,
      topGroups,
      uniqueGroupsCount,
    };
  }, [currentEdition, filteredParticipants, hasParticipantFilters]);

  const totalPages = Math.max(1, Math.ceil(filteredParticipants.length / PAGE_SIZE));
  const pagedParticipants = filteredParticipants.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Handlers for creating future editions & importing data
  const handleCreateEdition = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `edicion-${newEdForm.editionNumber}-${newEdForm.year}-${Date.now().toString().slice(-4)}`;
    const created: JornadaEdition = {
      id,
      editionNumber: Number(newEdForm.editionNumber),
      editionLabel: `${newEdForm.editionNumber}.ª Edición`,
      year: Number(newEdForm.year),
      title: newEdForm.title.trim(),
      subtitle: newEdForm.subtitle.trim(),
      datesLabel: newEdForm.datesLabel.trim(),
      scheduleLabel: newEdForm.scheduleLabel.trim(),
      modality: newEdForm.modality.trim(),
      status: newEdForm.status,
      totalHours: Number(newEdForm.totalHours) || 9,
      minHoursRequired: Number(newEdForm.minHoursRequired) || 6,
      minAttendancePct: 80,
      pedagogyLine: 'Aprendizaje',
      organizers: 'Vicerrectoría de Investigación, Extensión e Innovación · Departamento de Publicaciones',
      coordinators: newEdForm.coordinators.split(',').map(s => s.trim()).filter(Boolean),
      purpose: newEdForm.purpose.trim(),
      summaryCounts: {
        preinscritos: 0,
        asistenciaDia1: 0,
        asistenciaDia2: 0,
        asistentesEfectivos: 0,
        participantesConsolidados: 0,
        evaluados: 0,
        promedioEvaluacion: 0,
        escalaEvaluacion: 20,
        certificables: 0,
        encuestasRespondidas: 0,
        satisfaccionGeneralPct: 0,
      },
      sessions: [],
      participants: [],
      surveyMetrics: [],
      topicClusters: [],
      futureTopics: [],
      suggestions: [],
    };

    const nextList = [...editions, created];
    await persistEditions(nextList, `¡${created.editionLabel} (${created.year}) creada exitosamente!`);
    setSelectedEditionId(created.id);
    setShowNewEditionModal(false);
  };

  const handleImportRelacionExcel = async (file: File) => {
    if (!currentEdition) return;
    const buffer = await file.arrayBuffer();
    const parsed = parseJornadaRelacionExcel(buffer, currentEdition.minHoursRequired || 6);
    const updated: JornadaEdition = {
      ...currentEdition,
      participants: parsed.participants,
      summaryCounts: {
        ...currentEdition.summaryCounts,
        ...parsed.counts,
      },
    };
    const nextList = editions.map(ed => (ed.id === currentEdition.id ? updated : ed));
    await persistEditions(nextList, `¡Importados ${parsed.participants.length} participantes en ${currentEdition.editionLabel}!`);
  };

  const handleImportSurveyExcel = async (file: File) => {
    if (!currentEdition) return;
    const buffer = await file.arrayBuffer();
    const parsed = parseJornadaSurveyExcel(buffer);
    const updated: JornadaEdition = {
      ...currentEdition,
      surveyMetrics: parsed.surveyMetrics,
      topicClusters: parsed.topicClusters,
      futureTopics: parsed.futureTopics,
      suggestions: parsed.suggestions,
      summaryCounts: {
        ...currentEdition.summaryCounts,
        encuestasRespondidas: parsed.totalResponses,
        satisfaccionGeneralPct: parsed.satisfaccionGeneralPct,
      },
    };
    const nextList = editions.map(ed => (ed.id === currentEdition.id ? updated : ed));
    await persistEditions(nextList, `¡Importadas ${parsed.totalResponses} encuestas de satisfacción en ${currentEdition.editionLabel}!`);
  };

  const handleAddSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentEdition || !newSessionForm.title.trim()) return;
    const ponenciasCount = currentEdition.sessions.filter(s => s.type === 'ponencia').length;
    const newSess: JornadaSession = {
      id: `sess-${Date.now()}`,
      sessionNumber: newSessionForm.type === 'ponencia' ? ponenciasCount + 1 : undefined,
      day: newSessionForm.day,
      time: newSessionForm.time,
      title: newSessionForm.title.trim(),
      speaker: newSessionForm.speaker.trim(),
      speakerRole: newSessionForm.speakerRole.trim(),
      type: newSessionForm.type,
      objective: newSessionForm.objective.trim(),
    };
    const updated: JornadaEdition = {
      ...currentEdition,
      sessions: [...currentEdition.sessions, newSess],
    };
    await persistEditions(
      editions.map(ed => (ed.id === currentEdition.id ? updated : ed)),
      'Actividad agregada a la agenda académica.'
    );
    setNewSessionForm({ day: newSessionForm.day, time: '', title: '', speaker: '', speakerRole: '', type: 'ponencia', objective: '' });
    setShowAddSessionModal(false);
  };

  const handleAddManualParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentEdition || !newPartForm.nombre.trim()) return;
    const hrs =
      (newPartForm.asistenciaDia1 ? 3 : 0) +
      (newPartForm.asistenciaDia2 ? 3 : 0) +
      (newPartForm.evaluacionCompletada ? 3 : 0);
    const cumple = hrs >= (currentEdition.minHoursRequired || 6);
    const scoreNum = newPartForm.puntajeEvaluacion ? Number(newPartForm.puntajeEvaluacion) : null;

    const newP: JornadaParticipant = {
      id: `pm-${Date.now()}`,
      documento: newPartForm.documento.trim(),
      nombre: newPartForm.nombre.trim(),
      correo: newPartForm.correo.trim().toLowerCase(),
      rol: newPartForm.rol,
      sede: newPartForm.sede,
      facultad: newPartForm.facultad,
      grupo: newPartForm.grupo.trim() || 'Sin grupo adscrito',
      preinscrito: true,
      asistenciaDia1: newPartForm.asistenciaDia1,
      asistenciaDia2: newPartForm.asistenciaDia2,
      evaluacionCompletada: newPartForm.evaluacionCompletada,
      puntajeEvaluacion: scoreNum !== null && !isNaN(scoreNum) ? scoreNum : null,
      horasAcumuladas: hrs,
      cumpleCertificacion: cumple,
    };

    const nextParts = [newP, ...currentEdition.participants];
    const updated: JornadaEdition = {
      ...currentEdition,
      participants: nextParts,
      summaryCounts: {
        ...currentEdition.summaryCounts,
        participantesConsolidados: nextParts.length,
        certificables: nextParts.filter(p => p.cumpleCertificacion).length,
        asistenciaDia1: nextParts.filter(p => p.asistenciaDia1).length,
        asistenciaDia2: nextParts.filter(p => p.asistenciaDia2).length,
        evaluados: nextParts.filter(p => p.evaluacionCompletada).length,
      },
    };
    await persistEditions(
      editions.map(ed => (ed.id === currentEdition.id ? updated : ed)),
      'Participante registrado correctamente.'
    );
    setShowAddParticipantModal(false);
  };

  const handleUploadAsset = async (kind: 'poster' | 'agenda', file: File) => {
    if (!currentEdition) return;
    setSavingCloud(true);
    try {
      const fd = new FormData();
      fd.append('edition_id', currentEdition.id);
      fd.append('kind', kind);
      fd.append('file', file);
      const res = await fetch('/api/jornadas', { method: 'POST', body: fd });
      const json = await res.json();
      if (res.ok && json.url) {
        const updated: JornadaEdition = {
          ...currentEdition,
          ...(kind === 'poster' ? { posterUrl: json.url } : { agendaPdfUrl: json.url }),
        };
        await persistEditions(
          editions.map(ed => (ed.id === currentEdition.id ? updated : ed)),
          kind === 'poster' ? 'Afiche oficial actualizado.' : 'Programación PDF actualizada.'
        );
      }
    } finally {
      setSavingCloud(false);
    }
  };

  if (!currentEdition || !analytics) return null;

  const sc = currentEdition.summaryCounts;
  const uniqueFaculties = Array.from(
    new Set([
      ...OFFICIAL_UNISIMON_FACULTIES,
      ...currentEdition.participants.map(p => shortFac(p.facultad)).filter(Boolean),
    ])
  );
  const uniqueSedes = Array.from(new Set(currentEdition.participants.map(p => p.sede))).sort();

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '9px 12px', borderRadius: '9px',
    border: '1.5px solid #CBD5E1', fontSize: '13px', outline: 'none',
  };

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
          <Presentation size={265} />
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
            <Presentation size={14} /> FORMACIÓN DOCENTE E INVESTIGATIVA · {currentEdition.editionLabel.toUpperCase()} ({currentEdition.year})
          </div>
          <h1 style={{ fontSize: '28px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            Jornadas de Capacitación Docente e Investigativa
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.92)', margin: 0, lineHeight: 1.55 }}>
            <strong>{currentEdition.title}</strong> · {currentEdition.datesLabel} · {currentEdition.scheduleLabel} · Intensidad: {currentEdition.totalHours}h (mín. {currentEdition.minHoursRequired}h / {currentEdition.minAttendancePct}% para certificar).
          </p>
        </div>

        {/* Tarjeta Coordinación de Jornadas */}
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
            minWidth: '320px',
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
            HB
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
                COORDINACIÓN DE JORNADAS
              </span>
            </div>
            <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#FFFFFF' }}>
              Heidy Milena Borja Vargas
            </div>
            <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.86)' }}>
              Coordinadora de Jornadas · {currentEdition.status}
            </div>
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.72)', marginTop: '2px' }}>
              heidy.borja@unisimon.edu.co
            </div>
          </div>
        </div>
      </div>

      {/* ─── PESTAÑAS SEGMENTADAS + ACCIONES OPERATIVAS ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
          {[
            { id: 'metricas', label: 'Métricas e Impacto' },
            { id: 'agenda', label: `Agenda (${currentEdition.sessions.filter(s => s.type === 'ponencia').length})` },
            { id: 'participantes', label: `Participantes (${analytics.total})` },
            { id: 'encuesta', label: `Satisfacción (${sc.encuestasRespondidas || 0})` },
            { id: 'archivos', label: 'Afiche y Memorias' },
          ].map(t => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as any)}
                style={{
                  padding: '8.5px 15px',
                  borderRadius: '9px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: active ? 700 : 600,
                  background: active ? 'white' : 'transparent',
                  color: active ? '#09843B' : 'var(--gray-600)',
                  boxShadow: active ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {editions.length > 1 && (
            <button
              type="button"
              onClick={() => setShowHistoricalCompare(!showHistoricalCompare)}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '8.5px 13px', borderRadius: '10px',
                border: showHistoricalCompare ? '1.5px solid #09843B' : '1px solid #CBD5E1',
                background: showHistoricalCompare ? '#ECFDF5' : 'white',
                color: showHistoricalCompare ? '#065F46' : '#0F172A',
                fontSize: '12.5px', fontWeight: 700, cursor: 'pointer',
              }}
            >
              <TrendingUp size={15} color="#09843B" /> Comparativo ({editions.length})
            </button>
          )}

          {currentEdition.agendaPdfUrl && (
            <a
              href={currentEdition.agendaPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '8.5px 13px', borderRadius: '10px', border: '1px solid #CBD5E1',
                background: 'white', color: '#0F172A', textDecoration: 'none',
                fontSize: '12.5px', fontWeight: 700,
              }}
            >
              <FileText size={15} color="#475569" /> Programación PDF
            </a>
          )}

          {currentEdition.participants.length > 0 && (
            <button
              type="button"
              onClick={() => exportJornadaReportExcel(currentEdition, true)}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '8.5px 13px', borderRadius: '10px', border: '1px solid #CBD5E1',
                background: 'white', color: '#0F172A', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer',
              }}
            >
              <Download size={15} color="#059669" /> Certificables ({analytics.certificables})
            </button>
          )}

          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setNewEdForm(prev => ({
                  ...prev,
                  editionNumber: nextEdNum,
                  year: new Date().getFullYear() + 1,
                  title: `${nextEdNum}.ª Jornada de Fortalecimiento de la Investigación y Divulgación Científica`,
                }));
                setShowNewEditionModal(true);
              }}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '9px 15px', borderRadius: '10px', border: 'none',
                background: '#09843B', color: 'white', fontSize: '13px', fontWeight: 700,
                cursor: 'pointer', boxShadow: '0 4px 12px rgba(9,132,59,0.22)',
              }}
            >
              <Plus size={16} /> Nueva Edición
            </button>
          )}
        </div>
      </div>

      <div>
        {statusBanner && (
          <div style={{
            marginBottom: '16px', padding: '12px 18px', borderRadius: '12px',
            background: '#DCFCE7', border: '1px solid #86EFAC', color: '#14532D',
            fontWeight: 700, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px',
          }}>
            <CheckCircle2 size={17} /> {statusBanner}
          </div>
        )}

        {/* Píldoras de Edición Homologadas */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap', marginBottom: '18px' }}>
          {editions.map(ed => {
            const active = ed.id === currentEdition.id;
            return (
              <button
                key={ed.id}
                type="button"
                onClick={() => setSelectedEditionId(ed.id)}
                style={{
                  padding: '6.5px 14px', borderRadius: '999px', cursor: 'pointer',
                  border: active ? '1.5px solid #09843B' : '1px solid #CBD5E1',
                  background: active ? '#ECFDF5' : 'white',
                  color: active ? '#065F46' : '#475569',
                  fontWeight: active ? 800 : 600, fontSize: '12.5px', display: 'inline-flex', alignItems: 'center', gap: '7px',
                }}
              >
                <span>{ed.editionLabel} · {ed.year}</span>
                <span style={{
                  padding: '1px 7px', borderRadius: '999px', fontSize: '10.5px',
                  background: active ? '#D1FAE5' : '#F1F5F9',
                  color: active ? '#065F46' : '#475569',
                }}>
                  {ed.participants.length} part.
                </span>
              </button>
            );
          })}
          {savingCloud && (
            <span style={{ fontSize: '12px', color: '#09843B', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <Loader2 size={14} /> Guardando en nube...
            </span>
          )}
        </div>

        {/* Multi-Edition Historical Comparison Table */}
        {showHistoricalCompare && editions.length > 1 && (
          <div className="card mb-6" style={{ padding: '20px 24px', borderLeft: '4px solid #09843B', borderRadius: '16px' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '15.5px', fontWeight: 800, color: '#065F46' }}>
              📊 Evolución Histórica entre Ediciones de la Jornada
            </h3>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left' }}>
                    <th style={{ padding: '10px 12px' }}>Edición / Año</th>
                    <th style={{ padding: '10px 12px' }}>Eje Temático</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center' }}>Preinscritos</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center' }}>Consolidados</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center' }}>Certificados (≥80%)</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center' }}>Prom. Evaluación</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center' }}>% Satisfacción</th>
                  </tr>
                </thead>
                <tbody>
                  {[...editions].sort((a, b) => a.editionNumber - b.editionNumber).map(ed => (
                    <tr key={ed.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 800 }}>{ed.editionLabel} ({ed.year})</td>
                      <td style={{ padding: '10px 12px', color: '#475569' }}>{ed.subtitle || ed.title}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 600 }}>{ed.summaryCounts.preinscritos}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700 }}>{ed.participants.length}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'center', color: '#09843B', fontWeight: 800 }}>
                        {ed.participants.filter(p => p.cumpleCertificacion).length}
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700 }}>
                        {ed.summaryCounts.promedioEvaluacion || '—'} / {ed.summaryCounts.escalaEvaluacion || 20}
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'center', color: '#09843B', fontWeight: 800 }}>
                        {ed.summaryCounts.satisfaccionGeneralPct ? `${ed.summaryCounts.satisfaccionGeneralPct}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ─── FRANJA EJECUTIVA DE 6 KPIs DE LA JORNADA ─── */}
        <div
          style={{
            background: 'white',
            borderRadius: '18px',
            border: '1px solid var(--gray-200)',
            padding: '20px 24px',
            marginBottom: '20px',
            boxShadow: '0 4px 20px rgba(0,0,0,0.035)',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '13px' }}>
            <div style={{ padding: '14px 15px', background: '#F8FAFC', borderRadius: '12px', borderLeft: '4px solid #0F172A' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                {hasParticipantFilters ? 'Participantes Filtrados' : 'Participantes Únicos'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#0F172A', marginTop: '4px', lineHeight: 1.1 }}>
                {analytics.total}
              </div>
              <div style={{ fontSize: '11px', color: '#475569', marginTop: '5px', fontWeight: 600 }}>
                {analytics.preinscritosCount} preinscritos · {analytics.asistEfectivos} en sala
              </div>
            </div>

            <div style={{ padding: '14px 15px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Cumplen Certificación
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#09843B', marginTop: '4px', lineHeight: 1.1 }}>
                {analytics.certificables}{' '}
                <span style={{ fontSize: '13px', fontWeight: 800, color: '#15803D' }}>({analytics.certRate}%)</span>
              </div>
              <div style={{ fontSize: '11px', color: '#166534', marginTop: '5px', fontWeight: 600 }}>
                Mín. {currentEdition.minHoursRequired}h de {currentEdition.totalHours}h
              </div>
            </div>

            <div style={{ padding: '14px 15px', background: '#FFFBEB', borderRadius: '12px', borderLeft: '4px solid #D97706' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#92400E', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Promedio Evaluación
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#B45309', marginTop: '4px', lineHeight: 1.1 }}>
                {analytics.promEval || '—'}{' '}
                <span style={{ fontSize: '12.5px', color: '#92400E' }}>/ {sc.escalaEvaluacion || 20}</span>
              </div>
              <div style={{ fontSize: '11px', color: '#92400E', marginTop: '5px', fontWeight: 600 }}>
                {analytics.evaluadosCount} evaluaciones calificadas
              </div>
            </div>

            <div style={{ padding: '14px 15px', background: '#EEF2FF', borderRadius: '12px', borderLeft: '4px solid #4F46E5' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Satisfacción General
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#4338CA', marginTop: '4px', lineHeight: 1.1 }}>
                {sc.satisfaccionGeneralPct ? `${sc.satisfaccionGeneralPct}%` : '—'}
              </div>
              <div style={{ fontSize: '11px', color: '#4338CA', marginTop: '5px', fontWeight: 600 }}>
                {sc.encuestasRespondidas} encuestas anónimas
              </div>
            </div>

            <div style={{ padding: '14px 15px', background: '#ECFEFF', borderRadius: '12px', borderLeft: '4px solid #0891B2' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Retención por Sesión
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#0E7490', marginTop: '4px', lineHeight: 1.1 }}>
                {analytics.dia1Count} → {analytics.dia2Count}
              </div>
              <div style={{ fontSize: '11px', color: '#155E75', marginTop: '5px', fontWeight: 600 }}>
                Sostenimiento {analytics.dia1Count ? Math.round((analytics.dia2Count / analytics.dia1Count) * 100) : 0}%
              </div>
            </div>

            <div style={{ padding: '14px 15px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Cobertura Académica
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#C2410C', marginTop: '4px', lineHeight: 1.1 }}>
                {analytics.facultyData.length} Fac.
              </div>
              <div style={{ fontSize: '11px', color: '#9A3412', marginTop: '5px', fontWeight: 600 }}>
                {analytics.uniqueGroupsCount} grupos · {analytics.sedeData.length} sedes
              </div>
            </div>
          </div>
        </div>

        {/* ================================================================ */}
        {/* TAB 1: MÉTRICAS E IMPACTO                                        */}
        {/* ================================================================ */}
        {activeTab === 'metricas' && (
          <div style={{ display: 'grid', gap: '20px' }}>

            {analytics.total === 0 ? (
              <div className="card" style={{ padding: '44px 24px', textAlign: 'center' }}>
                <FileSpreadsheet size={40} color="#09843B" style={{ margin: '0 auto 12px' }} />
                <h3 style={{ margin: '0 0 6px', fontSize: '17px', fontWeight: 800 }}>Edición lista para cargar datos</h3>
                <p style={{ margin: '0 0 18px', fontSize: '13.5px', color: '#64748B', maxWidth: '520px', marginInline: 'auto' }}>
                  Ve a la pestaña <strong>Participantes y Certificación</strong> para importar el archivo <code>JORNADA_RELACION.xlsx</code> o a <strong>Satisfacción</strong> para importar las respuestas de Microsoft Forms.
                </p>
              </div>
            ) : (
              <>
                {/* Row 1 Charts: Funnel + Faculty Participation */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '18px' }}>
                  <div className="card" style={{ padding: '20px 22px' }}>
                    <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                      Embudo de Participación, Asistencia y Certificación
                    </h4>
                    <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#64748B' }}>
                      Trazabilidad desde preinscripción hasta cumplimiento del mínimo de {currentEdition.minHoursRequired} horas
                    </p>
                    <div style={{ width: '100%', height: 270 }}>
                      <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                        <BarChart data={analytics.funnelData} layout="vertical" margin={{ left: 20, right: 24 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                          <XAxis type="number" fontSize={11} />
                          <YAxis type="category" dataKey="etapa" width={135} fontSize={11.5} />
                          <Tooltip />
                          <Bar dataKey="cantidad" name="Participantes" radius={[0, 6, 6, 0]}>
                            {analytics.funnelData.map((entry, index) => (
                              <Cell key={index} fill={entry.fill} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="card" style={{ padding: '20px 22px' }}>
                    <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                      Participantes y Certificados por Facultad / Unidad
                    </h4>
                    <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#64748B' }}>
                      Comparativo de asistencia consolidada frente a investigadores certificados
                    </p>
                    <div style={{ width: '100%', height: 300 }}>
                      <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                        <BarChart data={analytics.facultyData} layout="vertical" margin={{ left: 10, right: 20 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                          <XAxis type="number" fontSize={11} />
                          <YAxis type="category" dataKey="short" width={235} fontSize={11} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Bar dataKey="participantes" name="Total Participantes" fill="#93C5FD" radius={[0, 5, 5, 0]} />
                          <Bar dataKey="certificados" name="Certificados (≥80%)" fill="#09843B" radius={[0, 5, 5, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* Row 2: Sede + Rol + Top Research Groups */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '18px' }}>
                  <div className="card" style={{ padding: '20px 22px' }}>
                    <h4 style={{ margin: '0 0 12px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                      Distribución por Sede y Rol Institucional
                    </h4>
                    <div style={{ width: '100%', height: 190 }}>
                      <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                        <PieChart>
                          <Pie
                            data={analytics.sedeData}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={42}
                            outerRadius={72}
                            label={({ name, value }) => `${name}: ${value}`}
                          >
                            {analytics.sedeData.map((_, i) => (
                              <Cell key={i} fill={COLORS[i % COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    <div style={{ display: 'grid', gap: '8px', marginTop: '8px', borderTop: '1px solid #F1F5F9', paddingTop: '12px' }}>
                      {analytics.sedeData.map((s, idx) => (
                        <div key={s.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                          <span style={{ fontWeight: 700, color: COLORS[idx % COLORS.length] }}>📍 Sede {s.name}</span>
                          <span><strong>{s.value}</strong> part. · <strong>{s.certificados}</strong> cert. ({Math.round((s.certificados / s.value) * 100)}%)</span>
                        </div>
                      ))}
                      <div style={{ height: '1px', background: '#F1F5F9', margin: '4px 0' }} />
                      {analytics.rolData.map(r => (
                        <div key={r.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: '#334155' }}>
                          <span style={{ fontWeight: 700 }}>👤 {r.name}</span>
                          <span><strong>{r.value}</strong> ({Math.round((r.value / analytics.total) * 100)}%) · <strong>{r.certificados}</strong> cert.</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="card" style={{ padding: '20px 22px', gridColumn: 'span 1' }}>
                    <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                      Top Grupos de Investigación Participantes ({analytics.uniqueGroupsCount} grupos activos)
                    </h4>
                    <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#64748B' }}>
                      Investigadores participantes y certificados por grupo de investigación Unisimón
                    </p>
                    <div style={{ display: 'grid', gap: '8px', maxHeight: '295px', overflowY: 'auto', paddingRight: '4px' }}>
                      {analytics.topGroups.map((g, i) => {
                        const pct = Math.round((g.total / (analytics.topGroups[0]?.total || 1)) * 100);
                        return (
                          <div key={g.grupo} style={{ fontSize: '12px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px', gap: '8px' }}>
                              <span style={{ fontWeight: 700, color: '#1E293B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {i + 1}. {g.grupo}
                              </span>
                              <span style={{ flexShrink: 0, color: '#09843B', fontWeight: 800 }}>
                                {g.total} part. ({g.certificados} cert.)
                              </span>
                            </div>
                            <div style={{ height: '6px', background: '#F1F5F9', borderRadius: '999px', overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', background: '#09843B', borderRadius: '999px' }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 2: AGENDA ACADÉMICA Y PONENTES                               */}
        {/* ================================================================ */}
        {activeTab === 'agenda' && (
          <div style={{ display: 'grid', gap: '18px' }}>
            <div className="card" style={{ padding: '18px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h3 style={{ margin: '0 0 3px', fontSize: '16px', fontWeight: 800 }}>Programación Oficial y Perfiles de Facilitadores</h3>
                <p style={{ margin: 0, fontSize: '12.5px', color: '#64748B' }}>{currentEdition.purpose}</p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setShowAddSessionModal(true)}
                  className="btn btn-primary btn-sm"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Plus size={15} /> Agregar Conferencia / Bloque
                </button>
              )}
            </div>

            {Array.from(new Set(currentEdition.sessions.map(s => s.day))).map(dayLabel => (
              <div key={dayLabel} className="card" style={{ padding: '20px 24px' }}>
                <h4 style={{
                  margin: '0 0 14px', fontSize: '15px', fontWeight: 800, color: '#4C1D95',
                  paddingBottom: '8px', borderBottom: '2px solid #EDE9FE', display: 'flex', alignItems: 'center', gap: '8px',
                }}>
                  <Calendar size={17} /> {dayLabel}
                </h4>

                <div style={{ display: 'grid', gap: '12px' }}>
                  {currentEdition.sessions.filter(s => s.day === dayLabel).map(sess => (
                    <div
                      key={sess.id}
                      style={{
                        padding: '14px 18px', borderRadius: '12px',
                        background: sess.type === 'apertura' ? '#F8FAFC' : '#FFFFFF',
                        border: sess.type === 'apertura' ? '1px dashed #CBD5E1' : '1.5px solid #E2E8F0',
                        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '14px', flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ flex: 1, minWidth: '250px' }}>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '5px' }}>
                          <span style={{
                            display: 'inline-flex', alignItems: 'center', gap: '4px',
                            padding: '2px 9px', borderRadius: '6px', background: '#EDE9FE', color: '#5B21B6',
                            fontSize: '11.5px', fontWeight: 800,
                          }}>
                            <Clock size={12} /> {sess.time}
                          </span>
                          {sess.sessionNumber && (
                            <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#09843B' }}>
                              Conferencia #{sess.sessionNumber}
                            </span>
                          )}
                        </div>

                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A', marginBottom: '4px' }}>
                          {sess.title}
                        </div>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: '#1E40AF' }}>
                          🎤 {sess.speaker}
                        </div>
                        {sess.speakerRole && (
                          <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>{sess.speakerRole}</div>
                        )}
                        {sess.objective && (
                          <p style={{ margin: '8px 0 0', fontSize: '12.5px', color: '#64748B', lineHeight: 1.5 }}>
                            <strong>Objetivo:</strong> {sess.objective}
                          </p>
                        )}
                      </div>

                      {sess.satisfactionPct && (
                        <div style={{
                          padding: '8px 14px', borderRadius: '12px', background: '#F0FDF4',
                          border: '1px solid #BBF7D0', textAlign: 'center', flexShrink: 0,
                        }}>
                          <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#166534' }}>SATISFACCIÓN</div>
                          <div style={{ fontSize: '18px', fontWeight: 900, color: '#15803D' }}>{sess.satisfactionPct}%</div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 3: PARTICIPANTES, ASISTENCIA Y CERTIFICACIÓN                 */}
        {/* ================================================================ */}
        {activeTab === 'participantes' && (
          <div className="card" style={{ padding: '20px 24px' }}>
            {/* Action bar */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
              <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                Registro Consolidado de Asistencia, Evaluación y Cumplimiento ({filteredParticipants.length})
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {canEdit && (
                  <>
                    <label style={{
                      display: 'inline-flex', alignItems: 'center', gap: '6px',
                      padding: '8px 13px', borderRadius: '9px', border: '1.5px solid #09843B',
                      background: '#F0FDF4', color: '#09843B', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                    }}>
                      <Upload size={14} /> Importar Excel Relación/Asistencia
                      <input
                        type="file"
                        accept=".xlsx,.xls"
                        onChange={e => {
                          const f = e.target.files?.[0];
                          if (f) handleImportRelacionExcel(f);
                        }}
                        style={{ display: 'none' }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowAddParticipantModal(true)}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: '5px',
                        padding: '8px 13px', borderRadius: '9px', border: '1px solid #CBD5E1',
                        background: 'white', color: '#0F172A', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                      }}
                    >
                      <Plus size={14} /> Registrar Manual
                    </button>
                  </>
                )}

                {currentEdition.participants.length > 0 && (
                  <button
                    type="button"
                    onClick={() => exportJornadaReportExcel(currentEdition, false)}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: '5px',
                      padding: '8px 13px', borderRadius: '9px', border: 'none',
                      background: '#0F172A', color: 'white', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                    }}
                  >
                    <Download size={14} /> Exportar Excel Completo
                  </button>
                )}
              </div>
            </div>

            {/* Filters */}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px' }}>
              <div style={{ flex: 1, minWidth: '220px', position: 'relative' }}>
                <Search size={15} color="#64748B" style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  value={partSearch}
                  onChange={e => setPartSearch(e.target.value)}
                  placeholder="Buscar por nombre, documento, correo o grupo..."
                  style={{ ...inputStyle, paddingLeft: '34px' }}
                />
              </div>

              <select value={certFilter} onChange={e => setCertFilter(e.target.value as any)} style={{ ...inputStyle, width: 'auto' }}>
                <option value="all">Todos ({currentEdition.participants.length})</option>
                <option value="si">✅ Certificables ≥{currentEdition.minHoursRequired}h ({analytics.certificables})</option>
                <option value="no">⚠️ No cumple requisito ({analytics.total - analytics.certificables})</option>
              </select>

              <select value={sedeFilter} onChange={e => setSedeFilter(e.target.value)} style={{ ...inputStyle, width: 'auto' }}>
                <option value="all">Todas las sedes</option>
                {uniqueSedes.map(s => <option key={s} value={s}>{s}</option>)}
              </select>

              <select value={facFilter} onChange={e => setFacFilter(e.target.value)} style={{ ...inputStyle, width: 'auto', maxWidth: '230px' }}>
                <option value="all">Todas las facultades</option>
                {uniqueFaculties.map(f => <option key={f} value={f}>{shortFac(f)}</option>)}
              </select>

              <select value={rolFilter} onChange={e => setRolFilter(e.target.value)} style={{ ...inputStyle, width: 'auto' }}>
                <option value="all">Todos los roles</option>
                <option value="Profesor">Profesor</option>
                <option value="Administrativo">Administrativo</option>
              </select>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', color: '#475569', fontSize: '11px', textTransform: 'uppercase' }}>
                    <th style={{ padding: '10px' }}>Participante</th>
                    <th style={{ padding: '10px' }}>Rol / Sede</th>
                    <th style={{ padding: '10px' }}>Facultad y Grupo</th>
                    <th style={{ padding: '10px', textAlign: 'center' }}>Día 1 (3h)</th>
                    <th style={{ padding: '10px', textAlign: 'center' }}>Día 2 (3h)</th>
                    <th style={{ padding: '10px', textAlign: 'center' }}>Evaluación</th>
                    <th style={{ padding: '10px', textAlign: 'center' }}>Horas</th>
                    <th style={{ padding: '10px', textAlign: 'center' }}>Certificación</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedParticipants.map(p => (
                    <tr key={p.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '10px' }}>
                        <div style={{ fontWeight: 700, color: '#0F172A' }}>{p.nombre}</div>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>Doc: {p.documento} · {p.correo}</div>
                      </td>
                      <td style={{ padding: '10px' }}>
                        <div style={{ fontWeight: 600 }}>{p.rol}</div>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>{p.sede}</div>
                      </td>
                      <td style={{ padding: '10px', maxWidth: '250px' }}>
                        <div style={{ fontWeight: 600, color: '#1E293B' }}>{shortFac(p.facultad)}</div>
                        <div style={{ fontSize: '11px', color: '#64748B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {p.grupo}
                        </div>
                      </td>
                      <td style={{ padding: '10px', textAlign: 'center' }}>
                        <span style={{ color: p.asistenciaDia1 ? '#15803D' : '#CBD5E1', fontWeight: 800 }}>
                          {p.asistenciaDia1 ? '✔ Sí' : '—'}
                        </span>
                      </td>
                      <td style={{ padding: '10px', textAlign: 'center' }}>
                        <span style={{ color: p.asistenciaDia2 ? '#15803D' : '#CBD5E1', fontWeight: 800 }}>
                          {p.asistenciaDia2 ? '✔ Sí' : '—'}
                        </span>
                      </td>
                      <td style={{ padding: '10px', textAlign: 'center' }}>
                        {p.evaluacionCompletada ? (
                          <span style={{ fontWeight: 800, color: '#1D4ED8' }}>
                            {p.puntajeEvaluacion !== null ? `${p.puntajeEvaluacion}/20` : '✔ Sí'}
                          </span>
                        ) : (
                          <span style={{ color: '#CBD5E1' }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: '10px', textAlign: 'center', fontWeight: 800 }}>
                        {p.horasAcumuladas}h
                      </td>
                      <td style={{ padding: '10px', textAlign: 'center' }}>
                        <span style={{
                          padding: '3px 10px', borderRadius: '999px', fontSize: '11px', fontWeight: 800,
                          background: p.cumpleCertificacion ? '#DCFCE7' : '#FEE2E2',
                          color: p.cumpleCertificacion ? '#15803D' : '#B91C1C',
                        }}>
                          {p.cumpleCertificacion ? 'CERTIFICABLE' : 'NO CUMPLE'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '14px', fontSize: '12.5px', color: '#64748B' }}>
                <span>Página {page} de {totalPages} ({filteredParticipants.length} registros)</span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', background: 'white', cursor: page <= 1 ? 'not-allowed' : 'pointer' }}
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', background: 'white', cursor: page >= totalPages ? 'not-allowed' : 'pointer' }}
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 4: ENCUESTA DE SATISFACCIÓN E INSUMOS PARA FUTURAS JORNADAS  */}
        {/* ================================================================ */}
        {activeTab === 'encuesta' && (
          <div style={{ display: 'grid', gap: '18px' }}>
            <div className="card" style={{ padding: '18px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h3 style={{ margin: '0 0 3px', fontSize: '16px', fontWeight: 800 }}>
                  Evaluación de Satisfacción Docente ({sc.encuestasRespondidas} respuestas) e Insumos para Próxima Edición
                </h3>
                <p style={{ margin: 0, fontSize: '12.5px', color: '#64748B' }}>
                  Resultados consolidados de percepción logística, pertinencia, valoración individual de ponencias y demandas temáticas.
                </p>
              </div>
              {canEdit && (
                <label style={{
                  display: 'inline-flex', alignItems: 'center', gap: '6px',
                  padding: '8px 14px', borderRadius: '9px', border: '1.5px solid #7C3AED',
                  background: '#F5F3FF', color: '#6D28D9', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                }}>
                  <Upload size={14} /> Importar Excel Encuesta Forms
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f) handleImportSurveyExcel(f);
                    }}
                    style={{ display: 'none' }}
                  />
                </label>
              )}
            </div>

            {currentEdition.surveyMetrics.length > 0 && (
              <div className="card" style={{ padding: '20px 24px' }}>
                <h4 style={{ margin: '0 0 12px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  Matriz Completa de Indicadores Evaluados ({currentEdition.surveyMetrics.length} ítems Likert)
                </h4>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                    <thead>
                      <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left' }}>
                        <th style={{ padding: '9px 10px' }}>Dimensión</th>
                        <th style={{ padding: '9px 10px' }}>Indicador / Conferencia Evaluada</th>
                        <th style={{ padding: '9px 10px', textAlign: 'center', color: '#15803D' }}>Muy Satisfecho</th>
                        <th style={{ padding: '9px 10px', textAlign: 'center', color: '#0284C7' }}>Satisfecho</th>
                        <th style={{ padding: '9px 10px', textAlign: 'center', color: '#64748B' }}>Neutral</th>
                        <th style={{ padding: '9px 10px', textAlign: 'center' }}>% Positivo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {currentEdition.surveyMetrics.map(m => (
                        <tr key={m.key} style={{ borderBottom: '1px solid #F1F5F9' }}>
                          <td style={{ padding: '9px 10px', fontSize: '11px', fontWeight: 700, color: '#6D28D9' }}>{m.category}</td>
                          <td style={{ padding: '9px 10px', fontWeight: 600, color: '#1E293B' }}>{m.label}</td>
                          <td style={{ padding: '9px 10px', textAlign: 'center', fontWeight: 700, color: '#15803D' }}>{m.muySatisfecho}</td>
                          <td style={{ padding: '9px 10px', textAlign: 'center', fontWeight: 600, color: '#0284C7' }}>{m.satisfecho}</td>
                          <td style={{ padding: '9px 10px', textAlign: 'center', color: '#64748B' }}>{m.neutral}</td>
                          <td style={{ padding: '9px 10px', textAlign: 'center' }}>
                            <span style={{
                              padding: '3px 9px', borderRadius: '999px', fontWeight: 800, fontSize: '11.5px',
                              background: '#DCFCE7', color: '#15803D',
                            }}>
                              {m.positivePct}%
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Thematic Radar for Next Edition */}
            {currentEdition.topicClusters.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '18px' }}>
                <div className="card" style={{ padding: '20px 24px', borderLeft: '4px solid #F59E0B' }}>
                  <h4 style={{ margin: '0 0 6px', fontSize: '15px', fontWeight: 800, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '7px' }}>
                    <Lightbulb size={18} color="#D97706" /> Radar de Temas Más Solicitados para la Próxima Jornada
                  </h4>
                  <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#64748B' }}>
                    Agrupación automática de las propuestas abiertas de los investigadores para diseñar la agenda del próximo año:
                  </p>
                  <div style={{ display: 'grid', gap: '10px' }}>
                    {currentEdition.topicClusters.map(tc => {
                      const max = currentEdition.topicClusters[0]?.count || 1;
                      return (
                        <div key={tc.topic}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', marginBottom: '3px' }}>
                            <span style={{ fontWeight: 700, color: '#1E293B' }}>{tc.topic}</span>
                            <span style={{ fontWeight: 800, color: '#B45309' }}>{tc.count} menciones</span>
                          </div>
                          <div style={{ height: '7px', background: '#FEF3C7', borderRadius: '999px', overflow: 'hidden' }}>
                            <div style={{ width: `${Math.round((tc.count / max) * 100)}%`, height: '100%', background: '#F59E0B', borderRadius: '999px' }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="card" style={{ padding: '20px 24px' }}>
                  <h4 style={{ margin: '0 0 8px', fontSize: '15px', fontWeight: 800, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '7px' }}>
                    <Sparkles size={17} color="#7C3AED" /> Voz de los Docentes: Temas Propuestos y Sugerencias
                  </h4>
                  <input
                    value={topicSearch}
                    onChange={e => setTopicSearch(e.target.value)}
                    placeholder="Filtrar propuestas (ej. IA, patentes, Scopus, flexibilidad)..."
                    style={{ ...inputStyle, marginBottom: '10px' }}
                  />
                  <div style={{ maxHeight: '250px', overflowY: 'auto', display: 'grid', gap: '7px' }}>
                    {currentEdition.futureTopics
                      .filter(t => !topicSearch.trim() || t.toLowerCase().includes(topicSearch.toLowerCase()))
                      .slice(0, 40)
                      .map((t, idx) => (
                        <div key={idx} style={{
                          padding: '8px 12px', borderRadius: '8px', background: '#F8FAFC',
                          border: '1px solid #E2E8F0', fontSize: '12px', color: '#334155',
                        }}>
                          💡 {t}
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 5: PIEZAS GRÁFICAS, AFICHE OFICIAL Y PROGRAMACIÓN PDF        */}
        {/* ================================================================ */}
        {activeTab === 'archivos' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '20px' }}>
            <div className="card" style={{ padding: '22px 24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                <h4 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <ImageIcon size={18} color="#7C3AED" /> Pieza Gráfica / Invitación Oficial
                </h4>
                {canEdit && (
                  <label style={{
                    padding: '6px 12px', borderRadius: '8px', background: '#F5F3FF', color: '#6D28D9',
                    fontSize: '11.5px', fontWeight: 700, cursor: 'pointer',
                  }}>
                    Subir Afiche
                    <input
                      type="file"
                      accept="image/*"
                      onChange={e => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadAsset('poster', f);
                      }}
                      style={{ display: 'none' }}
                    />
                  </label>
                )}
              </div>

              {currentEdition.posterUrl ? (
                <div style={{ textAlign: 'center' }}>
                  <img
                    src={currentEdition.posterUrl}
                    alt={`Invitación ${currentEdition.title}`}
                    style={{ maxWidth: '100%', maxHeight: '540px', borderRadius: '12px', border: '1px solid #E2E8F0' }}
                  />
                </div>
              ) : (
                <div style={{ padding: '48px 20px', textAlign: 'center', color: '#64748B', background: '#F8FAFC', borderRadius: '12px' }}>
                  Aún no se ha cargado el afiche gráfico de esta edición.
                </div>
              )}
            </div>

            <div className="card" style={{ padding: '22px 24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                <h4 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <FileText size={18} color="#09843B" /> Documento Oficial de Programación y Ponentes (PDF)
                </h4>
                {canEdit && (
                  <label style={{
                    padding: '6px 12px', borderRadius: '8px', background: '#F0FDF4', color: '#09843B',
                    fontSize: '11.5px', fontWeight: 700, cursor: 'pointer',
                  }}>
                    Subir PDF
                    <input
                      type="file"
                      accept=".pdf"
                      onChange={e => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadAsset('agenda', f);
                      }}
                      style={{ display: 'none' }}
                    />
                  </label>
                )}
              </div>

              {currentEdition.agendaPdfUrl ? (
                <div>
                  <iframe
                    src={currentEdition.agendaPdfUrl}
                    title="Programación PDF"
                    style={{ width: '100%', height: '490px', border: '1px solid #E2E8F0', borderRadius: '12px' }}
                  />
                  <div style={{ marginTop: '10px', textAlign: 'right' }}>
                    <a
                      href={currentEdition.agendaPdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: '#09843B', fontWeight: 700, fontSize: '12.5px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                    >
                      Abrir PDF en pestaña nueva <ExternalLink size={13} />
                    </a>
                  </div>
                </div>
              ) : (
                <div style={{ padding: '48px 20px', textAlign: 'center', color: '#64748B', background: '#F8FAFC', borderRadius: '12px' }}>
                  Aún no se ha cargado el PDF de agenda para esta edición.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ==================================================================== */}
      {/* MODAL: CREATE NEW EDITION (e.g. 4.ª Edición / 1.ª / 2.ª Edición)    */}
      {/* ==================================================================== */}
      {showNewEditionModal && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1050, padding: '16px',
        }}>
          <form onSubmit={handleCreateEdition} style={{
            background: 'white', borderRadius: '18px', width: '100%', maxWidth: '620px',
            padding: '24px', display: 'grid', gap: '14px', maxHeight: '90vh', overflowY: 'auto',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>Registrar Nueva Edición de la Jornada</h3>
              <button type="button" onClick={() => setShowNewEditionModal(false)} style={{ border: 'none', background: '#F1F5F9', borderRadius: '8px', padding: '6px', cursor: 'pointer' }}>
                <X size={17} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700 }}>N.º Edición *</label>
                <input type="number" required value={newEdForm.editionNumber} onChange={e => setNewEdForm({ ...newEdForm, editionNumber: Number(e.target.value) })} style={inputStyle} />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700 }}>Año *</label>
                <input type="number" required value={newEdForm.year} onChange={e => setNewEdForm({ ...newEdForm, year: Number(e.target.value) })} style={inputStyle} />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700 }}>Estado *</label>
                <select value={newEdForm.status} onChange={e => setNewEdForm({ ...newEdForm, status: e.target.value as any })} style={inputStyle}>
                  <option value="En planeación">En planeación</option>
                  <option value="Inscripciones abiertas">Inscripciones abiertas</option>
                  <option value="En curso">En curso</option>
                  <option value="Finalizada">Finalizada</option>
                </select>
              </div>
            </div>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 700 }}>Nombre oficial de la jornada *</label>
              <input required value={newEdForm.title} onChange={e => setNewEdForm({ ...newEdForm, title: e.target.value })} style={inputStyle} />
            </div>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 700 }}>Subtítulo / Eje temático</label>
              <input value={newEdForm.subtitle} onChange={e => setNewEdForm({ ...newEdForm, subtitle: e.target.value })} style={inputStyle} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700 }}>Fechas (ej. 17 y 18 de junio)</label>
                <input value={newEdForm.datesLabel} onChange={e => setNewEdForm({ ...newEdForm, datesLabel: e.target.value })} style={inputStyle} />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700 }}>Modalidad</label>
                <input value={newEdForm.modality} onChange={e => setNewEdForm({ ...newEdForm, modality: e.target.value })} style={inputStyle} />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700 }}>Horas totales</label>
                <input type="number" value={newEdForm.totalHours} onChange={e => setNewEdForm({ ...newEdForm, totalHours: Number(e.target.value) })} style={inputStyle} />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700 }}>Horas mínimas para certificar</label>
                <input type="number" value={newEdForm.minHoursRequired} onChange={e => setNewEdForm({ ...newEdForm, minHoursRequired: Number(e.target.value) })} style={inputStyle} />
              </div>
            </div>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 700 }}>Coordinadores (separados por coma)</label>
              <input value={newEdForm.coordinators} onChange={e => setNewEdForm({ ...newEdForm, coordinators: e.target.value })} style={inputStyle} />
            </div>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 700 }}>Propósito formativo</label>
              <textarea rows={2} value={newEdForm.purpose} onChange={e => setNewEdForm({ ...newEdForm, purpose: e.target.value })} style={inputStyle} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
              <button type="button" onClick={() => setShowNewEditionModal(false)} style={{ padding: '9px 16px', borderRadius: '9px', border: '1px solid #CBD5E1', background: 'white', cursor: 'pointer', fontWeight: 600 }}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                Crear Edición
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ADD SESSION */}
      {showAddSessionModal && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1050, padding: '16px',
        }}>
          <form onSubmit={handleAddSession} style={{ background: 'white', borderRadius: '18px', width: '100%', maxWidth: '540px', padding: '24px', display: 'grid', gap: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>Agregar Conferencia o Actividad ({currentEdition.editionLabel})</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700 }}>Día *</label>
                <input required value={newSessionForm.day} onChange={e => setNewSessionForm({ ...newSessionForm, day: e.target.value })} placeholder="Ej: Día 1 — 18 de junio" style={inputStyle} />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700 }}>Horario *</label>
                <input required value={newSessionForm.time} onChange={e => setNewSessionForm({ ...newSessionForm, time: e.target.value })} placeholder="9:00 a.m. – 10:00 a.m." style={inputStyle} />
              </div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 700 }}>Título de la conferencia / actividad *</label>
              <input required value={newSessionForm.title} onChange={e => setNewSessionForm({ ...newSessionForm, title: e.target.value })} style={inputStyle} />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 700 }}>Ponente(s) / Facilitador(es) *</label>
              <input required value={newSessionForm.speaker} onChange={e => setNewSessionForm({ ...newSessionForm, speaker: e.target.value })} style={inputStyle} />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 700 }}>Perfil breve del ponente</label>
              <input value={newSessionForm.speakerRole} onChange={e => setNewSessionForm({ ...newSessionForm, speakerRole: e.target.value })} style={inputStyle} />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 700 }}>Objetivo formativo</label>
              <textarea rows={2} value={newSessionForm.objective} onChange={e => setNewSessionForm({ ...newSessionForm, objective: e.target.value })} style={inputStyle} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" onClick={() => setShowAddSessionModal(false)} style={{ padding: '8px 16px', borderRadius: '9px', border: '1px solid #CBD5E1', background: 'white', cursor: 'pointer' }}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Guardar en Agenda</button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ADD MANUAL PARTICIPANT */}
      {showAddParticipantModal && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1050, padding: '16px',
        }}>
          <form onSubmit={handleAddManualParticipant} style={{ background: 'white', borderRadius: '18px', width: '100%', maxWidth: '540px', padding: '24px', display: 'grid', gap: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>Registrar Participante ({currentEdition.editionLabel})</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700 }}>Documento *</label>
                <input required value={newPartForm.documento} onChange={e => setNewPartForm({ ...newPartForm, documento: e.target.value })} style={inputStyle} />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700 }}>Rol *</label>
                <select value={newPartForm.rol} onChange={e => setNewPartForm({ ...newPartForm, rol: e.target.value })} style={inputStyle}>
                  <option value="Profesor">Profesor</option>
                  <option value="Administrativo">Administrativo</option>
                </select>
              </div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 700 }}>Nombre completo *</label>
              <input required value={newPartForm.nombre} onChange={e => setNewPartForm({ ...newPartForm, nombre: e.target.value })} style={inputStyle} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700 }}>Correo institucional *</label>
                <input required type="email" value={newPartForm.correo} onChange={e => setNewPartForm({ ...newPartForm, correo: e.target.value })} style={inputStyle} />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700 }}>Sede *</label>
                <select value={newPartForm.sede} onChange={e => setNewPartForm({ ...newPartForm, sede: e.target.value })} style={inputStyle}>
                  <option value="Barranquilla">Barranquilla</option>
                  <option value="Cúcuta">Cúcuta</option>
                </select>
              </div>
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 700 }}>Facultad / Departamento Oficial</label>
              <select value={newPartForm.facultad} onChange={e => setNewPartForm({ ...newPartForm, facultad: e.target.value })} style={inputStyle}>
                {OFFICIAL_UNISIMON_FACULTIES.map(f => <option key={f} value={f}>{f}</option>)}
                {TRANSVERSAL_INSTITUTIONAL_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
            <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', padding: '10px', background: '#F8FAFC', borderRadius: '10px' }}>
              <label style={{ fontSize: '12.5px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input type="checkbox" checked={newPartForm.asistenciaDia1} onChange={e => setNewPartForm({ ...newPartForm, asistenciaDia1: e.target.checked })} /> Día 1 (3h)
              </label>
              <label style={{ fontSize: '12.5px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input type="checkbox" checked={newPartForm.asistenciaDia2} onChange={e => setNewPartForm({ ...newPartForm, asistenciaDia2: e.target.checked })} /> Día 2 (3h)
              </label>
              <label style={{ fontSize: '12.5px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input type="checkbox" checked={newPartForm.evaluacionCompletada} onChange={e => setNewPartForm({ ...newPartForm, evaluacionCompletada: e.target.checked })} /> Evaluación (3h)
              </label>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" onClick={() => setShowAddParticipantModal(false)} style={{ padding: '8px 16px', borderRadius: '9px', border: '1px solid #CBD5E1', background: 'white', cursor: 'pointer' }}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Guardar Participante</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
