'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import {
  GraduationCap, Plus, Download, Search, Award, Users, Calendar,
  Clock, CheckCircle2, Star, Building2, FileText, ExternalLink,
  TrendingUp, BookOpen, X, Loader2, Sparkles, UserCheck, Video,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { readInstantClientCache, writeInstantClientCache, invalidateInstantClientCache } from '@/lib/clientFastCache';

interface SchoolSession {
  id: string;
  number?: number;
  date: string;
  dateLabel: string;
  time: string;
  hours: number;
  modality: 'Virtual' | 'Presencial' | 'Híbrida' | string;
  title: string;
  speaker: string;
  topics: string;
  status: 'Realizada' | 'Programada' | 'Cancelada' | string;
}

interface SchoolParticipant {
  id: string;
  documento: string;
  nombre: string;
  correo: string;
  telefono?: string;
  edad?: number | null;
  genero: string;
  nivel: string;
  programa: string;
  facultad: string;
  sede: string;
  semestre?: number | null;
  promedio?: number | null;
  rol: string;
  inscrito: boolean;
  certificado: boolean;
  enPasantia?: boolean;
  estado: string;
}

interface SchoolParticipantWithCohort extends SchoolParticipant {
  cohortLabel?: string;
  cohortPeriod?: string;
}

interface SchoolCohort {
  id: string;
  cohortNumber: number;
  cohortLabel: string;
  period: string;
  year: number;
  title: string;
  subtitle: string;
  datesLabel: string;
  scheduleLabel: string;
  modality: string;
  status: string;
  totalHours: number;
  theoreticalHours: number;
  practicalHours: number;
  minAttendancePct: number;
  elitePoints: number;
  officialEnrolledCount: number;
  guestProfessorsCount: number;
  officialCertifiedCount: number;
  inPracticeCount: number;
  brochureUrl?: string;
  coverUrl?: string;
  description: string;
  sessions: SchoolSession[];
  participants: SchoolParticipant[];
}

interface FacultyMember {
  id: string;
  name: string;
  role: string;
  credentials: string;
  bio: string;
  photoUrl: string;
  modules: string[];
}

const BRAND_COLORS = ['#09843B', '#0DB5CD', '#EE7534', '#F6B221', '#2563EB', '#7C3AED', '#DB2777', '#0F766E'];
const SPINE_BAR = ['#77BC6E', '#F5E633', '#F6B221', '#EE7534', '#0DB5CD'];
const PAGE_SIZE = 15;

export default function EditorsSchoolPage() {
  const { isReadOnly } = useAuth();
  const canEdit = !isReadOnly('editors-school');

  const cachedSchool = useMemo(() => readInstantClientCache<any>('cloud-store:editors-school'), []);
  const [editions, setEditions] = useState<SchoolCohort[]>(() =>
    cachedSchool?.editions?.length
      ? [...cachedSchool.editions].sort((a: SchoolCohort, b: SchoolCohort) => b.cohortNumber - a.cohortNumber)
      : []
  );
  const [facultyTeam, setFacultyTeam] = useState<FacultyMember[]>(() => cachedSchool?.facultyTeam || []);
  const [programMeta, setProgramMeta] = useState<any>(() => cachedSchool?.programMetadata || {});
  const [loadingSchool, setLoadingSchool] = useState<boolean>(() => !cachedSchool?.editions?.length);
  const [selectedCohortId, setSelectedCohortId] = useState<string>('ALL');
  const [activeTab, setActiveTab] = useState<'metricas' | 'agenda' | 'participantes' | 'brochure'>('metricas');
  const [showHistoricalCompare, setShowHistoricalCompare] = useState(true);
  const [savingCloud, setSavingCloud] = useState(false);
  const [statusBanner, setStatusBanner] = useState('');

  // Modals
  const [showNewCohortModal, setShowNewCohortModal] = useState(false);
  const [showAddSessionModal, setShowAddSessionModal] = useState(false);
  const [showAddParticipantModal, setShowAddParticipantModal] = useState(false);

  // Filters for Participants
  const [partSearch, setPartSearch] = useState('');
  const [facFilter, setFacFilter] = useState('all');
  const [progFilter, setProgFilter] = useState('all');
  const [sedeFilter, setSedeFilter] = useState('all');
  const [stateFilter, setStateFilter] = useState<'all' | 'certificado' | 'pasantia' | 'docente'>('all');
  const [page, setPage] = useState(1);

  const nextCohortNum = useMemo(
    () => Math.max(0, ...editions.map((e) => e.cohortNumber || 0)) + 1,
    [editions]
  );

  const [newCohortForm, setNewCohortForm] = useState({
    cohortNumber: 4,
    period: '2027-2',
    year: 2027,
    datesLabel: 'Agosto a noviembre de 2027',
    scheduleLabel: 'Jueves · 3:30 – 5:30 p.m.',
    modality: 'Híbrida (12 virtuales + 2 presenciales + 30 h pasantía)',
    status: 'En planeación',
  });

  const [newSessionForm, setNewSessionForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    time: '3:30 – 5:30 p.m.',
    hours: '2',
    modality: 'Virtual',
    title: '',
    speaker: '',
    topics: '',
    status: 'Programada',
  });

  const [newPartForm, setNewPartForm] = useState({
    documento: '',
    nombre: '',
    correo: '',
    genero: 'Femenino',
    nivel: 'Pregrado',
    programa: 'Psicología',
    facultad: 'Ciencias Jurídicas y Sociales',
    sede: 'Barranquilla',
    semestre: '6',
    promedio: '4.4',
    rol: 'Semillero SI2 (Amateur)',
    certificado: false,
    enPasantia: true,
  });

  // Hydrate 100% from PostgreSQL via /api/cloud-store?module=editors-school (with instant SWR client cache)
  useEffect(() => {
    fetch('/api/cloud-store?module=editors-school', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          writeInstantClientCache('cloud-store:editors-school', data);
          if (Array.isArray(data.editions) && data.editions.length > 0) {
            const sorted = [...data.editions].sort((a: SchoolCohort, b: SchoolCohort) => b.cohortNumber - a.cohortNumber);
            setEditions(sorted);
          }
          if (Array.isArray(data.facultyTeam) && data.facultyTeam.length > 0) {
            setFacultyTeam(data.facultyTeam);
          }
          if (data.programMetadata) {
            setProgramMeta(data.programMetadata);
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoadingSchool(false));
  }, []);

  const persistEditions = useCallback(
    async (nextList: SchoolCohort[], msg?: string) => {
      const sorted = [...nextList].sort((a, b) => b.cohortNumber - a.cohortNumber);
      setEditions(sorted);
      setSavingCloud(true);
      try {
        // Keep legacy sessions synced from latest cohort with sessions
        const activeWithSessions = sorted.find((c) => c.sessions && c.sessions.length > 0);
        const flatSessions = (activeWithSessions?.sessions || []).map((s) => ({
          id: s.id,
          title: `${s.number && s.number <= 14 ? `Sesión ${s.number} (${activeWithSessions?.cohortLabel}): ` : ''}${s.title}`,
          speaker: s.speaker,
          sessionDate: s.date,
          modality: s.modality,
          targetAudience: `${activeWithSessions?.officialEnrolledCount || 15} semilleros SI2`,
          attendeesCount: (activeWithSessions?.officialEnrolledCount || 15) + (activeWithSessions?.guestProfessorsCount || 0),
          status: s.status,
          recordingOrMaterialUrl: activeWithSessions?.brochureUrl || null,
          notes: s.topics,
          createdAt: new Date().toISOString(),
        }));

        const res = await fetch('/api/cloud-store', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            module: 'editors-school',
            editions: sorted,
            facultyTeam,
            programMetadata: programMeta,
            sessions: flatSessions,
          }),
        });
        if (res.ok) {
          invalidateInstantClientCache('cloud-store:editors-school');
          invalidateInstantClientCache('team-360');
          if (msg) {
            setStatusBanner(msg);
            setTimeout(() => setStatusBanner(''), 4000);
          }
        }
      } finally {
        setSavingCloud(false);
      }
    },
    [facultyTeam, programMeta]
  );

  const isAllCohorts = selectedCohortId === 'ALL';

  const currentCohort = useMemo<SchoolCohort>(() => {
    if (selectedCohortId !== 'ALL' && editions.length > 0) {
      return editions.find((e) => e.id === selectedCohortId) || editions[0];
    }
    const sorted = [...editions].sort((a, b) => b.cohortNumber - a.cohortNumber);
    const latest = sorted[0];
    const allParticipants: SchoolParticipantWithCohort[] = sorted.flatMap((ed) =>
      (ed.participants || []).map((p) => ({
        ...p,
        id: `${ed.id}-${p.id}`,
        cohortLabel: ed.cohortLabel,
        cohortPeriod: ed.period,
      }))
    );
    const totalEnrolled = editions.reduce((s, e) => s + (e.officialEnrolledCount || 0), 0);
    const totalGuests = editions.reduce((s, e) => s + (e.guestProfessorsCount || 0), 0);
    const totalCert = editions.reduce((s, e) => s + (e.officialCertifiedCount || 0), 0);
    const totalPec = editions.reduce((s, e) => s + (e.inPracticeCount || 0), 0);
    return {
      id: 'ALL',
      cohortNumber: 0,
      cohortLabel: 'Todas las Cohortes',
      period: '2024–2026',
      year: 2026,
      title: 'Escuela de Editoras y Editores — Consolidado Histórico (Cohortes I, II y III)',
      subtitle: 'Donde el saber también se edita · Trayectoria acumulada 2024–2026 y Pasantía Editorial Científica (SI2)',
      datesLabel: '3 cohortes ejecutadas (2024-1, 2024-2 y 2026-2)',
      scheduleLabel: '58 h por cohorte (174 h acumuladas)',
      modality: 'Híbrida + Prácticas supervisadas en revistas científicas USB',
      status: `${editions.length} Cohortes Activas`,
      totalHours: editions.reduce((s, e) => s + (e.totalHours || 58), 0),
      theoreticalHours: editions.reduce((s, e) => s + (e.theoreticalHours || 28), 0),
      practicalHours: editions.reduce((s, e) => s + (e.practicalHours || 30), 0),
      minAttendancePct: 80,
      elitePoints: 30,
      officialEnrolledCount: totalEnrolled,
      guestProfessorsCount: totalGuests,
      officialCertifiedCount: totalCert,
      inPracticeCount: totalPec,
      brochureUrl: latest?.brochureUrl || '/editors-school/Brochure_Escuela_de_Editoras_y_Editores_V2.pdf',
      coverUrl: latest?.coverUrl || '/editors-school/brochure_cover.png',
      description: 'Consolidado integral de todas las cohortes de la Escuela de Editoras y Editores (2024–2026).',
      sessions: latest?.sessions || [],
      participants: allParticipants,
    };
  }, [editions, selectedCohortId]);

  // Target cohort when adding sessions/participants while in ALL view defaults to latest cohort
  const targetEditableCohort = useMemo(
    () => (selectedCohortId === 'ALL' ? editions[0] : editions.find((e) => e.id === selectedCohortId) || editions[0]),
    [editions, selectedCohortId]
  );

  useEffect(() => {
    setPage(1);
  }, [partSearch, facFilter, progFilter, sedeFilter, stateFilter, selectedCohortId]);

  // Global historical totals across all cohorts
  const globalTotals = useMemo(() => {
    const enrolledStudents = editions.reduce((s, e) => s + (e.officialEnrolledCount || 0), 0);
    const guestProfessors = editions.reduce((s, e) => s + (e.guestProfessorsCount || 0), 0);
    const certified = editions.reduce((s, e) => s + (e.officialCertifiedCount || 0), 0);
    const inPractice = editions.reduce((s, e) => s + (e.inPracticeCount || 0), 0);
    const historyChart = [...editions]
      .sort((a, b) => a.cohortNumber - b.cohortNumber)
      .map((e) => ({
        cohorte: `${e.cohortLabel} (${e.period})`,
        inscritos: e.officialEnrolledCount + (e.guestProfessorsCount || 0),
        certificados: e.officialCertifiedCount,
        enPasantiaPEC: e.inPracticeCount,
      }));
    return { enrolledStudents, guestProfessors, certified, inPractice, historyChart };
  }, [editions]);

  const hasParticipantFilters = Boolean(
    partSearch.trim() ||
    facFilter !== 'all' ||
    progFilter !== 'all' ||
    sedeFilter !== 'all' ||
    stateFilter !== 'all'
  );

  // Filtered participants (computed BEFORE analytics so KPIs & charts react to Faculty, Program, Sede, State & Search!)
  const filteredParticipants = useMemo(() => {
    if (!currentCohort) return [];
    const q = partSearch.toLowerCase().trim();
    return currentCohort.participants.filter((p) => {
      const pc = p as SchoolParticipantWithCohort;
      const matchQ =
        !q ||
        p.nombre.toLowerCase().includes(q) ||
        p.documento.toLowerCase().includes(q) ||
        p.correo.toLowerCase().includes(q) ||
        p.programa.toLowerCase().includes(q) ||
        (pc.cohortLabel && pc.cohortLabel.toLowerCase().includes(q)) ||
        (pc.cohortPeriod && pc.cohortPeriod.toLowerCase().includes(q));
      const matchFac = facFilter === 'all' || p.facultad === facFilter;
      const matchProg = progFilter === 'all' || p.programa === progFilter;
      const matchSede = sedeFilter === 'all' || p.sede === sedeFilter;
      const matchState =
        stateFilter === 'all' ||
        (stateFilter === 'certificado' && p.certificado) ||
        (stateFilter === 'pasantia' && p.enPasantia && !p.rol.toLowerCase().includes('profesor')) ||
        (stateFilter === 'docente' && p.rol.toLowerCase().includes('profesor'));
      return matchQ && matchFac && matchProg && matchSede && matchState;
    });
  }, [currentCohort, partSearch, facFilter, progFilter, sedeFilter, stateFilter]);

  // Selected cohort analytics (reactive to both cohort AND participant filters)
  const analytics = useMemo(() => {
    if (!currentCohort) return null;
    const parts = hasParticipantFilters ? filteredParticipants : (currentCohort.participants || []);
    const studentsOnly = parts.filter((p) => !p.rol.toLowerCase().includes('profesor'));
    const guestsOnly = parts.filter((p) => p.rol.toLowerCase().includes('profesor'));
    const certifiedCount = hasParticipantFilters
      ? parts.filter((p) => p.certificado).length
      : (currentCohort.officialCertifiedCount || parts.filter((p) => p.certificado).length);
    const inPracticeCount = hasParticipantFilters
      ? parts.filter((p) => p.enPasantia && !p.rol.toLowerCase().includes('profesor')).length
      : (currentCohort.inPracticeCount || parts.filter((p) => p.enPasantia && !p.rol.toLowerCase().includes('profesor')).length);
    const enrolledBase = hasParticipantFilters
      ? studentsOnly.length
      : (currentCohort.officialEnrolledCount || studentsOnly.length);
    const certRate = enrolledBase > 0 ? Number(((certifiedCount / enrolledBase) * 100).toFixed(1)) : 0;

    // Programs breakdown
    const progMap = new Map<string, { programa: string; participantes: number; aprobadosOPec: number }>();
    for (const p of parts) {
      const pr = p.programa || 'Otro';
      const row = progMap.get(pr) || { programa: pr, participantes: 0, aprobadosOPec: 0 };
      row.participantes++;
      if (p.certificado || p.enPasantia) row.aprobadosOPec++;
      progMap.set(pr, row);
    }
    const programData = Array.from(progMap.values()).sort((a, b) => b.participantes - a.participantes);

    // Faculty breakdown
    const facMap = new Map<string, { facultad: string; participantes: number }>();
    for (const p of parts) {
      const fc = p.facultad || 'Interfacultades USB';
      const row = facMap.get(fc) || { facultad: fc, participantes: 0 };
      row.participantes++;
      facMap.set(fc, row);
    }
    const facultyData = Array.from(facMap.values()).sort((a, b) => b.participantes - a.participantes);

    // Gender breakdown
    const genMap = new Map<string, { name: string; value: number }>();
    for (const p of parts) {
      const g = p.genero || 'No especificado';
      const row = genMap.get(g) || { name: g, value: 0 };
      row.value++;
      genMap.set(g, row);
    }
    const genderData = Array.from(genMap.values());

    // Sede breakdown
    const sedeMap = new Map<string, { name: string; value: number }>();
    for (const p of parts) {
      const s = p.sede || 'Barranquilla';
      const row = sedeMap.get(s) || { name: s, value: 0 };
      row.value++;
      sedeMap.set(s, row);
    }
    const sedeData = Array.from(sedeMap.values());

    // Level / Role breakdown
    const lvlMap = new Map<string, { name: string; value: number }>();
    for (const p of parts) {
      const l = p.nivel || 'Pregrado';
      const row = lvlMap.get(l) || { name: l, value: 0 };
      row.value++;
      lvlMap.set(l, row);
    }
    const levelData = Array.from(lvlMap.values());

    // GPA stats (available on Cohorte III)
    const withGpa = studentsOnly.filter((p) => typeof p.promedio === 'number' && p.promedio > 0);
    const avgGpa =
      withGpa.length > 0
        ? Number((withGpa.reduce((s, p) => s + (p.promedio || 0), 0) / withGpa.length).toFixed(2))
        : null;
    const topGpaStudents = [...withGpa].sort((a, b) => (b.promedio || 0) - (a.promedio || 0)).slice(0, 8);

    const completedSessions = (currentCohort.sessions || []).filter((s) => s.status === 'Realizada').length;
    const theoreticalSessionsTotal = (currentCohort.sessions || []).filter((s) => (s.number || 0) <= 14).length || 14;

    return {
      totalList: parts.length,
      enrolledBase,
      guestsCount: hasParticipantFilters ? guestsOnly.length : (guestsOnly.length || currentCohort.guestProfessorsCount || 0),
      certifiedCount,
      inPracticeCount,
      certRate,
      programData,
      facultyData,
      genderData,
      sedeData,
      levelData,
      avgGpa,
      topGpaStudents,
      completedSessions,
      theoreticalSessionsTotal,
    };
  }, [currentCohort, filteredParticipants, hasParticipantFilters]);

  const totalPages = Math.max(1, Math.ceil(filteredParticipants.length / PAGE_SIZE));
  const pagedParticipants = filteredParticipants.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Export Excel helper
  const handleExportExcel = (allCohorts = false) => {
    const wb = XLSX.utils.book_new();
    const exportAll = allCohorts || isAllCohorts;
    const sortedAsc = [...editions].sort((a, b) => a.cohortNumber - b.cohortNumber);

    if (exportAll) {
      const consolidatedRows = sortedAsc.flatMap((ed) =>
        ed.participants.map((p) => ({
          Cohorte: ed.cohortLabel,
          Periodo: ed.period,
          Nombre_Completo: p.nombre,
          Documento: p.documento || '—',
          Correo: p.correo || '—',
          Genero: p.genero,
          Nivel: p.nivel,
          Programa_Academico: p.programa,
          Facultad: p.facultad,
          Sede: p.sede,
          Semestre: p.semestre ?? '—',
          Promedio_Acumulado: p.promedio ?? '—',
          Rol: p.rol,
          Estado: p.estado,
        }))
      ).map((row, idx) => ({ No: idx + 1, ...row }));
      const wsMaster = XLSX.utils.json_to_sheet(consolidatedRows);
      XLSX.utils.book_append_sheet(wb, wsMaster, 'Consolidado_Historico');
    }

    const targets = exportAll ? sortedAsc : [currentCohort];
    for (const ed of targets) {
      const rows = ed.participants.map((p, idx) => ({
        No: idx + 1,
        Cohorte: ed.cohortLabel,
        Periodo: ed.period,
        Nombre_Completo: p.nombre,
        Documento: p.documento || '—',
        Correo: p.correo || '—',
        Genero: p.genero,
        Nivel: p.nivel,
        Programa_Academico: p.programa,
        Facultad: p.facultad,
        Sede: p.sede,
        Semestre: p.semestre ?? '—',
        Promedio_Acumulado: p.promedio ?? '—',
        Rol: p.rol,
        Estado: p.estado,
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, ed.cohortLabel.replace(/[^a-zA-Z0-9 ]/g, '').slice(0, 28));
    }
    const fileName = exportAll
      ? 'Escuela_de_Editores_Consolidado_2024_2026.xlsx'
      : `Escuela_de_Editores_${currentCohort.cohortLabel.replace(/\s+/g, '_')}_${currentCohort.period}.xlsx`;
    XLSX.writeFile(wb, fileName);
  };

  const handleCreateCohort = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(newCohortForm.cohortNumber) || nextCohortNum;
    const created: SchoolCohort = {
      id: `cohorte-${num}-${newCohortForm.period}-${Date.now().toString().slice(-4)}`,
      cohortNumber: num,
      cohortLabel: `${num}.ª Cohorte`,
      period: newCohortForm.period.trim(),
      year: Number(newCohortForm.year) || new Date().getFullYear(),
      title: `Escuela de Editoras y Editores — ${num}.ª Cohorte`,
      subtitle: 'Donde el saber también se edita · Pasantía Editorial Científica (PEC — SI2)',
      datesLabel: newCohortForm.datesLabel.trim(),
      scheduleLabel: newCohortForm.scheduleLabel.trim(),
      modality: newCohortForm.modality.trim(),
      status: newCohortForm.status,
      totalHours: 58,
      theoreticalHours: 28,
      practicalHours: 30,
      minAttendancePct: 80,
      elitePoints: 30,
      officialEnrolledCount: 0,
      guestProfessorsCount: 0,
      officialCertifiedCount: 0,
      inPracticeCount: 0,
      brochureUrl: '/editors-school/Brochure_Escuela_de_Editoras_y_Editores_V2.pdf',
      coverUrl: '/editors-school/brochure_cover.png',
      description: 'Nueva cohorte de formación editorial teórico-práctica articulada con el Programa Institucional de Semilleros SI2.',
      sessions: [],
      participants: [],
    };
    await persistEditions([created, ...editions], `¡${created.cohortLabel} (${created.period}) creada exitosamente!`);
    setSelectedCohortId(created.id);
    setShowNewCohortModal(false);
  };

  const handleAddSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetEditableCohort || !newSessionForm.title.trim()) return;
    const nextNum = (targetEditableCohort.sessions?.length || 0) + 1;
    const created: SchoolSession = {
      id: `sess-${Date.now()}`,
      number: nextNum,
      date: newSessionForm.date,
      dateLabel: newSessionForm.date,
      time: newSessionForm.time.trim(),
      hours: Number(newSessionForm.hours) || 2,
      modality: newSessionForm.modality,
      title: newSessionForm.title.trim(),
      speaker: newSessionForm.speaker.trim() || 'Equipo Editorial Unisimón',
      topics: newSessionForm.topics.trim(),
      status: newSessionForm.status,
    };
    const updated: SchoolCohort = {
      ...targetEditableCohort,
      sessions: [...(targetEditableCohort.sessions || []), created],
    };
    await persistEditions(
      editions.map((ed) => (ed.id === targetEditableCohort.id ? updated : ed)),
      `Sesión incorporada a la agenda de ${targetEditableCohort.cohortLabel}.`
    );
    setNewSessionForm({
      date: new Date().toISOString().slice(0, 10),
      time: '3:30 – 5:30 p.m.',
      hours: '2',
      modality: 'Virtual',
      title: '',
      speaker: '',
      topics: '',
      status: 'Programada',
    });
    setShowAddSessionModal(false);
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetEditableCohort || !newPartForm.nombre.trim()) return;
    const isProf = newPartForm.rol.toLowerCase().includes('profesor');
    const gpa = newPartForm.promedio ? Number(newPartForm.promedio) : null;
    const created: SchoolParticipant = {
      id: `part-${Date.now()}`,
      documento: newPartForm.documento.trim(),
      nombre: newPartForm.nombre.trim(),
      correo: newPartForm.correo.trim().toLowerCase(),
      genero: newPartForm.genero,
      nivel: newPartForm.nivel,
      programa: newPartForm.programa.trim(),
      facultad: newPartForm.facultad,
      sede: newPartForm.sede,
      semestre: newPartForm.semestre ? Number(newPartForm.semestre) : null,
      promedio: gpa && !isNaN(gpa) ? gpa : null,
      rol: newPartForm.rol,
      inscrito: true,
      certificado: newPartForm.certificado,
      enPasantia: newPartForm.enPasantia,
      estado: newPartForm.certificado
        ? 'Certificado'
        : isProf
        ? 'Docente Invitado Activo'
        : newPartForm.enPasantia
        ? 'Ciclo teórico aprobado · En tránsito PEC'
        : 'Inscrito',
    };
    const nextParts = [created, ...targetEditableCohort.participants];
    const updated: SchoolCohort = {
      ...targetEditableCohort,
      participants: nextParts,
      officialEnrolledCount: isProf ? targetEditableCohort.officialEnrolledCount : targetEditableCohort.officialEnrolledCount + 1,
      guestProfessorsCount: isProf ? (targetEditableCohort.guestProfessorsCount || 0) + 1 : targetEditableCohort.guestProfessorsCount,
      officialCertifiedCount: newPartForm.certificado ? targetEditableCohort.officialCertifiedCount + 1 : targetEditableCohort.officialCertifiedCount,
      inPracticeCount: !isProf && newPartForm.enPasantia ? targetEditableCohort.inPracticeCount + 1 : targetEditableCohort.inPracticeCount,
    };
    await persistEditions(
      editions.map((ed) => (ed.id === targetEditableCohort.id ? updated : ed)),
      `Participante registrado en ${targetEditableCohort.cohortLabel} y sincronizado en la nube.`
    );
    setShowAddParticipantModal(false);
  };

  if (!currentCohort || !analytics) return null;

  const uniqueFaculties = Array.from(new Set(currentCohort.participants.map((p) => p.facultad))).sort();
  const uniquePrograms = Array.from(new Set(currentCohort.participants.map((p) => p.programa))).sort();
  const uniqueSedes = Array.from(new Set(currentCohort.participants.map((p) => p.sede))).sort();

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '9px 12px',
    borderRadius: '9px',
    border: '1.5px solid #CBD5E1',
    fontSize: '13px',
    outline: 'none',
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
        {/* Franja cromática oficial de 5 lomos de la Escuela */}
        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '5px', display: 'flex' }}>
          {SPINE_BAR.map((c, idx) => (
            <div key={idx} style={{ flex: 1, background: c }} />
          ))}
        </div>

        <div style={{ position: 'absolute', right: '-35px', top: '-40px', opacity: 0.09, pointerEvents: 'none' }}>
          <GraduationCap size={265} />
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
            <GraduationCap size={14} /> PASANTÍA EDITORIAL CIENTÍFICA (PEC — SI2) · {currentCohort.cohortLabel.toUpperCase()} ({currentCohort.period})
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            Escuela de Editoras y Editores
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.92)', margin: 0, lineHeight: 1.55 }}>
            «Donde el saber también se edita» · {currentCohort.datesLabel} · Intensidad: {currentCohort.totalHours} h ({currentCohort.theoreticalHours} h teóricas + {currentCohort.practicalHours} h prácticas en revistas científicas USB · {currentCohort.elitePoints} pts Semillero Élite).
          </p>
        </div>

        {/* Tarjeta Dirección Académica */}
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
            JN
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
                DIRECCIÓN ACADÉMICA
              </span>
            </div>
            <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#FFFFFF' }}>
              Jorge Armando Navarro Beltrán
            </div>
            <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.86)' }}>
              {facultyTeam.length} Docentes Formadores USB · {currentCohort.status}
            </div>
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.72)', marginTop: '2px' }}>
              {editions.length} cohortes · {globalTotals.enrolledStudents} semilleros formados
            </div>
          </div>
        </div>
      </div>

      {/* ─── PESTAÑAS SEGMENTADAS + ACCIONES OPERATIVAS ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
          {[
            { id: 'metricas', label: 'Métricas e Impacto' },
            { id: 'agenda', label: `Agenda (${facultyTeam.length} docentes)` },
            { id: 'participantes', label: `Semilleros (${currentCohort.participants.length})` },
            { id: 'brochure', label: 'Brochure & PEC (SI2)' },
          ].map((t) => {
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

          {currentCohort.brochureUrl && (
            <a
              href={currentCohort.brochureUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '8.5px 13px', borderRadius: '10px', border: '1px solid #CBD5E1',
                background: 'white', color: '#0F172A', textDecoration: 'none',
                fontSize: '12.5px', fontWeight: 700,
              }}
            >
              <FileText size={15} color="#475569" /> Brochure PDF
            </a>
          )}

          <button
            type="button"
            onClick={() => handleExportExcel(false)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              padding: '8.5px 13px', borderRadius: '10px',
              border: '1px solid #CBD5E1', background: 'white', color: '#0F172A',
              fontSize: '12.5px', fontWeight: 700, cursor: 'pointer',
            }}
          >
            <Download size={15} color="#059669" /> Excel ({currentCohort.participants.length})
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setNewCohortForm((prev) => ({ ...prev, cohortNumber: nextCohortNum }));
                setShowNewCohortModal(true);
              }}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '9px 15px', borderRadius: '10px', border: 'none',
                background: '#09843B', color: 'white', fontSize: '13px', fontWeight: 700,
                cursor: 'pointer', boxShadow: '0 4px 12px rgba(9,132,59,0.22)',
              }}
            >
              <Plus size={16} /> Nueva Cohorte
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

        {/* Píldoras de Cohorte Homologadas */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap', marginBottom: '18px' }}>
          <button
            type="button"
            onClick={() => setSelectedCohortId('ALL')}
            style={{
              padding: '6.5px 14px', borderRadius: '999px', cursor: 'pointer',
              border: isAllCohorts ? '1.5px solid #09843B' : '1px solid #CBD5E1',
              background: isAllCohorts ? '#ECFDF5' : 'white',
              color: isAllCohorts ? '#065F46' : '#475569',
              fontWeight: isAllCohorts ? 800 : 600, fontSize: '12.5px', display: 'inline-flex', alignItems: 'center', gap: '7px',
            }}
          >
            <span>Histórico Completo (2024–2026)</span>
            <span style={{
              padding: '1px 7px', borderRadius: '999px', fontSize: '10.5px',
              background: isAllCohorts ? '#D1FAE5' : '#F1F5F9',
              color: isAllCohorts ? '#065F46' : '#475569',
            }}>
              {globalTotals.enrolledStudents + globalTotals.guestProfessors} int.
            </span>
          </button>
          {editions.map((ed) => {
            const active = !isAllCohorts && ed.id === currentCohort.id;
            const badgeCount = ed.officialEnrolledCount + (ed.guestProfessorsCount || 0);
            return (
              <button
                key={ed.id}
                type="button"
                onClick={() => setSelectedCohortId(ed.id)}
                style={{
                  padding: '6.5px 14px', borderRadius: '999px', cursor: 'pointer',
                  border: active ? '1.5px solid #09843B' : '1px solid #CBD5E1',
                  background: active ? '#ECFDF5' : 'white',
                  color: active ? '#065F46' : '#475569',
                  fontWeight: active ? 800 : 600, fontSize: '12.5px', display: 'inline-flex', alignItems: 'center', gap: '7px',
                }}
              >
                <span>{ed.cohortLabel} · {ed.period}</span>
                <span style={{
                  padding: '1px 7px', borderRadius: '999px', fontSize: '10.5px',
                  background: active ? '#D1FAE5' : '#F1F5F9',
                  color: active ? '#065F46' : '#475569',
                }}>
                  {badgeCount} int.
                </span>
              </button>
            );
          })}
          {savingCloud && (
            <span style={{ fontSize: '12px', color: '#09843B', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <Loader2 size={14} /> Sincronizando nube...
            </span>
          )}
        </div>

        {/* Multi-Cohort Historical Summary Table */}
        {showHistoricalCompare && (
          <div className="card mb-6" style={{ padding: '20px 24px', borderLeft: '4px solid #09843B', borderRadius: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#064E24' }}>
                  📊 Trazabilidad Histórica Consolidada (Cohortes I, II y III · 2024–2026)
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748B' }}>
                  Haz clic en cualquier fila (o en el total acumulado) para filtrar dinámicamente los KPIs, gráficas y listado de participantes
                </p>
              </div>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left' }}>
                    <th style={{ padding: '10px 12px' }}>Cohorte / Periodo</th>
                    <th style={{ padding: '10px 12px' }}>Hito / Enfoque</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center' }}>Inscritos Oficiales</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center' }}>Docentes Invitados</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center' }}>Certificados</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center' }}>En Tránsito PEC</th>
                    <th style={{ padding: '10px 12px' }}>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {[...editions].sort((a, b) => a.cohortNumber - b.cohortNumber).map((ed) => (
                    <tr
                      key={ed.id}
                      onClick={() => setSelectedCohortId(ed.id)}
                      style={{
                        borderBottom: '1px solid #F1F5F9',
                        cursor: 'pointer',
                        background: !isAllCohorts && ed.id === currentCohort.id ? '#F0FDF4' : 'transparent',
                      }}
                    >
                      <td style={{ padding: '10px 12px', fontWeight: 800, color: '#0F172A' }}>
                        {ed.cohortLabel} ({ed.period})
                      </td>
                      <td style={{ padding: '10px 12px', color: '#475569' }}>{ed.subtitle}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700 }}>{ed.officialEnrolledCount}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: '#0284C7' }}>
                        {ed.guestProfessorsCount || '—'}
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: '#09843B' }}>
                        {ed.officialCertifiedCount > 0
                          ? `${ed.officialCertifiedCount} (${Math.round((ed.officialCertifiedCount / ed.officialEnrolledCount) * 100)}%)`
                          : '—'}
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: '#D97706' }}>
                        {ed.inPracticeCount > 0 ? `${ed.inPracticeCount} (feb.–may. 2027)` : '—'}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{
                          padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 700,
                          background: ed.officialCertifiedCount > 0 ? '#DCFCE7' : '#FEF3C7',
                          color: ed.officialCertifiedCount > 0 ? '#166534' : '#92400E',
                        }}>
                          {ed.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                  <tr
                    onClick={() => setSelectedCohortId('ALL')}
                    style={{
                      borderTop: '2px solid #CBD5E1',
                      cursor: 'pointer',
                      background: isAllCohorts ? '#ECFDF5' : '#F8FAFC',
                    }}
                  >
                    <td style={{ padding: '11px 12px', fontWeight: 900, color: '#064E24' }}>
                      🌎 Total Histórico (2024–2026)
                    </td>
                    <td style={{ padding: '11px 12px', fontWeight: 600, color: '#334155' }}>
                      Consolidado acumulado de las {editions.length} cohortes ejecutadas
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'center', fontWeight: 900, color: '#0F172A' }}>
                      {globalTotals.enrolledStudents}
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'center', fontWeight: 900, color: '#0284C7' }}>
                      {globalTotals.guestProfessors || '—'}
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'center', fontWeight: 900, color: '#09843B' }}>
                      {globalTotals.certified}
                    </td>
                    <td style={{ padding: '11px 12px', textAlign: 'center', fontWeight: 900, color: '#D97706' }}>
                      {globalTotals.inPractice} (feb.–may. 2027)
                    </td>
                    <td style={{ padding: '11px 12px' }}>
                      <span style={{
                        padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 800,
                        background: '#09843B', color: 'white',
                      }}>
                        {isAllCohorts ? '✓ Vista Activa' : 'Ver Histórico'}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ─── FRANJA EJECUTIVA DE 6 KPIs DE ESCUELA DE EDITORES ─── */}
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
                {isAllCohorts ? 'Total Inscritos' : `Inscritos ${currentCohort.cohortLabel}`}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#0F172A', marginTop: '4px', lineHeight: 1.1 }}>
                {analytics.enrolledBase}
                {analytics.guestsCount > 0 ? ` + ${analytics.guestsCount}` : ''}
              </div>
              <div style={{ fontSize: '11px', color: '#475569', marginTop: '5px', fontWeight: 600 }}>
                {isAllCohorts
                  ? `${analytics.enrolledBase} semilleros + ${analytics.guestsCount} docentes`
                  : `Histórico 3 cohortes: ${globalTotals.enrolledStudents}`}
              </div>
            </div>

            <div style={{ padding: '14px 15px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                {isAllCohorts ? 'Certificados + PEC' : analytics.inPracticeCount > 0 ? 'Avance a PEC' : 'Certificados'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#09843B', marginTop: '4px', lineHeight: 1.1 }}>
                {isAllCohorts
                  ? `${analytics.certifiedCount} + ${analytics.inPracticeCount}`
                  : analytics.inPracticeCount > 0
                    ? `${analytics.inPracticeCount} / ${analytics.enrolledBase}`
                    : analytics.certifiedCount}
              </div>
              <div style={{ fontSize: '11px', color: '#166534', marginTop: '5px', fontWeight: 600 }}>
                {isAllCohorts
                  ? `${analytics.certifiedCount} cert. · ${analytics.inPracticeCount} en PEC`
                  : analytics.inPracticeCount > 0
                    ? 'PEC feb.–may. 2027'
                    : `${analytics.certRate}% de aprobación`}
              </div>
            </div>

            <div style={{ padding: '14px 15px', background: '#FFFBEB', borderRadius: '12px', borderLeft: '4px solid #D97706' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#92400E', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                {isAllCohorts ? 'Intensidad Acumulada' : 'Intensidad Formativa'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#B45309', marginTop: '4px', lineHeight: 1.1 }}>
                {currentCohort.totalHours} h
              </div>
              <div style={{ fontSize: '11px', color: '#92400E', marginTop: '5px', fontWeight: 600 }}>
                {currentCohort.theoreticalHours} h teóricas + {currentCohort.practicalHours} h prácticas
              </div>
            </div>

            <div style={{ padding: '14px 15px', background: '#ECFEFF', borderRadius: '12px', borderLeft: '4px solid #0891B2' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Diversidad Disciplinar
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#0E7490', marginTop: '4px', lineHeight: 1.1 }}>
                {analytics.programData.length} Prog.
              </div>
              <div style={{ fontSize: '11px', color: '#155E75', marginTop: '5px', fontWeight: 600 }}>
                {analytics.facultyData.length} facultades · {analytics.sedeData.map((s) => s.name).join(' y ')}
              </div>
            </div>

            <div style={{ padding: '14px 15px', background: '#EEF2FF', borderRadius: '12px', borderLeft: '4px solid #4F46E5' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                {analytics.avgGpa ? 'Promedio PPA Semilleros' : 'Cuerpo Docente USB'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#4338CA', marginTop: '4px', lineHeight: 1.1 }}>
                {analytics.avgGpa ? `${analytics.avgGpa} / 5.0` : `${facultyTeam.length} Doc.`}
              </div>
              <div style={{ fontSize: '11px', color: '#4338CA', marginTop: '5px', fontWeight: 600 }}>
                {facultyTeam.length} formadores del Dpto. Publicaciones
              </div>
            </div>

            <div style={{ padding: '14px 15px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Incentivo Semillero Élite
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#C2410C', marginTop: '4px', lineHeight: 1.1 }}>
                {currentCohort.elitePoints} pts
              </div>
              <div style={{ fontSize: '11px', color: '#9A3412', marginTop: '5px', fontWeight: 600 }}>
                50 % puntaje Élite · Becas hasta 50 %
              </div>
            </div>
          </div>
        </div>

        {/* ================================================================ */}
        {/* TAB 1: MÉTRICAS E IMPACTO                                        */}
        {/* ================================================================ */}
        {activeTab === 'metricas' && (
          <div style={{ display: 'grid', gap: '20px' }}>

            {/* Row 1 Charts: Historical Cohort BarChart + Programs Breakdown */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '18px' }}>
              <div className="card" style={{ padding: '20px 22px' }}>
                <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  Evolución de Participación y Certificación (2024–2026)
                </h4>
                <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#64748B' }}>
                  Comparativo entre las 3 cohortes: inscritos totales, certificados emitidos y semilleros en pasantía PEC
                </p>
                <div style={{ width: '100%', height: Math.max(270, analytics.programData.length * 24) }}>
                  <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                    <BarChart data={globalTotals.historyChart} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                      <XAxis dataKey="cohorte" fontSize={11.5} />
                      <YAxis fontSize={11} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="inscritos" name="Inscritos (+ Docentes)" fill="#0DB5CD" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="certificados" name="Certificados" fill="#09843B" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="enPasantiaPEC" name="En Tránsito PEC (2027-I)" fill="#F6B221" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card" style={{ padding: '20px 22px' }}>
                <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  Distribución por Programa Académico — {isAllCohorts ? 'Histórico 2024–2026' : currentCohort.cohortLabel}
                </h4>
                <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#64748B' }}>
                  Alcance interdisciplinar {isAllCohorts ? 'acumulado en las 3 cohortes' : 'de la cohorte seleccionada'} ({analytics.programData.length} programas vinculados)
                </p>
                <div style={{ width: '100%', height: Math.max(270, analytics.programData.length * 24) }}>
                  <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                    <BarChart data={analytics.programData} layout="vertical" margin={{ left: 16, right: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                      <XAxis type="number" allowDecimals={false} fontSize={11} />
                      <YAxis type="category" dataKey="programa" width={185} fontSize={11} />
                      <Tooltip />
                      <Bar dataKey="participantes" name="Integrantes" fill="#09843B" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Row 2: Gender/Sede/Role Pie + Faculty Breakdown + Top GPA */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '18px' }}>
              <div className="card" style={{ padding: '20px 22px' }}>
                <h4 style={{ margin: '0 0 12px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  Composición por Género, Sede y Nivel ({isAllCohorts ? 'Histórico 2024–2026' : currentCohort.cohortLabel})
                </h4>
                <div style={{ width: '100%', height: 195 }}>
                  <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                    <PieChart>
                      <Pie
                        data={analytics.genderData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={44}
                        outerRadius={74}
                        label={({ name, value }) => `${name}: ${value}`}
                      >
                        {analytics.genderData.map((_, i) => (
                          <Cell key={i} fill={BRAND_COLORS[i % BRAND_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div style={{ display: 'grid', gap: '7px', marginTop: '8px', borderTop: '1px solid #F1F5F9', paddingTop: '12px' }}>
                  {analytics.sedeData.map((s, idx) => (
                    <div key={s.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                      <span style={{ fontWeight: 700, color: BRAND_COLORS[idx % BRAND_COLORS.length] }}>📍 Sede {s.name}</span>
                      <span><strong>{s.value}</strong> integrantes ({Math.round((s.value / Math.max(1, analytics.totalList)) * 100)}%)</span>
                    </div>
                  ))}
                  <div style={{ height: '1px', background: '#F1F5F9', margin: '3px 0' }} />
                  {analytics.levelData.map((l) => (
                    <div key={l.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: '#334155' }}>
                      <span style={{ fontWeight: 700 }}>🎓 {l.name}</span>
                      <span><strong>{l.value}</strong> ({Math.round((l.value / Math.max(1, analytics.totalList)) * 100)}%)</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card" style={{ padding: '20px 22px' }}>
                <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  Distribución por Área Académica / Facultad ({isAllCohorts ? 'Histórico 2024–2026' : currentCohort.cohortLabel})
                </h4>
                <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#64748B' }}>
                  Participación consolidada por macro-área institucional ({analytics.facultyData.length} áreas)
                </p>
                <div style={{ display: 'grid', gap: '10px' }}>
                  {analytics.facultyData.map((fc, idx) => {
                    const pct = Math.round((fc.participantes / Math.max(1, analytics.totalList)) * 100);
                    return (
                      <div key={fc.facultad} style={{ fontSize: '12.5px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', gap: '8px' }}>
                          <span style={{ fontWeight: 700, color: '#1E293B' }}>{idx + 1}. {fc.facultad}</span>
                          <span style={{ fontWeight: 800, color: '#09843B', whiteSpace: 'nowrap' }}>{fc.participantes} ({pct}%)</span>
                        </div>
                        <div style={{ height: '7px', background: '#F1F5F9', borderRadius: '999px', overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: BRAND_COLORS[idx % BRAND_COLORS.length], borderRadius: '999px' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {analytics.topGpaStudents.length > 0 && (
                <div className="card" style={{ padding: '20px 22px' }}>
                  <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                    Excelencia Académica — Top PPA ({isAllCohorts ? '3.ª Cohorte SI2' : currentCohort.cohortLabel})
                  </h4>
                  <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#64748B' }}>
                    Promedio académico acumulado (PPA media: <strong>{analytics.avgGpa} / 5.00</strong>) de los semilleros SI2
                  </p>
                  <div style={{ display: 'grid', gap: '9px' }}>
                    {analytics.topGpaStudents.map((st, idx) => {
                      const pct = Math.round(((st.promedio || 0) / 5) * 100);
                      return (
                        <div key={st.id} style={{ fontSize: '12.5px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px', gap: '8px' }}>
                            <span style={{ fontWeight: 700, color: '#1E293B' }}>
                              {idx + 1}. {st.nombre} <span style={{ fontWeight: 500, color: '#64748B' }}>· {st.programa} ({st.semestre}.º sem.)</span>
                            </span>
                            <span style={{ fontWeight: 800, color: '#09843B' }}>{st.promedio?.toFixed(2)}</span>
                          </div>
                          <div style={{ height: '6px', background: '#F1F5F9', borderRadius: '999px', overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, #09843B, #0DB5CD)', borderRadius: '999px' }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 2: AGENDA Y CUERPO DOCENTE                                   */}
        {/* ================================================================ */}
        {activeTab === 'agenda' && (
          <div style={{ display: 'grid', gap: '20px' }}>
            <div className="card" style={{ padding: '18px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h3 style={{ margin: '0 0 3px', fontSize: '16px', fontWeight: 800 }}>
                  Plan de Estudios Teórico-Práctico (58 horas: 14 sesiones teóricas + 30 h Pasantía PEC)
                </h3>
                <p style={{ margin: 0, fontSize: '12.5px', color: '#64748B' }}>
                  Frecuencia semanal todos los jueves de 3:30 a 5:30 p.m. (12 sesiones virtuales, 2 presenciales/híbridas y práctica supervisada en revistas científicas USB)
                </p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setShowAddSessionModal(true)}
                  className="btn btn-primary btn-sm"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Plus size={15} /> Agregar Sesión / Módulo
                </button>
              )}
            </div>

            {/* Schedule Cards */}
            <div className="card" style={{ padding: '20px 24px' }}>
              <h4 style={{
                margin: '0 0 14px', fontSize: '15px', fontWeight: 800, color: '#064E24',
                paddingBottom: '8px', borderBottom: '2px solid #DCFCE7', display: 'flex', alignItems: 'center', gap: '8px',
              }}>
                <Calendar size={17} /> Cronograma Oficial (3.ª Cohorte · Agosto – Noviembre 2026 + Prácticas 2027-I)
              </h4>

              <div style={{ display: 'grid', gap: '10px' }}>
                {(currentCohort.sessions && currentCohort.sessions.length > 0
                  ? currentCohort.sessions
                  : editions[0]?.sessions || []
                ).map((sess) => {
                  const isPec = (sess.hours || 2) >= 20;
                  return (
                    <div
                      key={sess.id}
                      style={{
                        padding: '14px 18px',
                        borderRadius: '12px',
                        background: isPec ? '#FFFBEB' : '#FFFFFF',
                        border: isPec ? '1.5px solid #FCD34D' : '1.5px solid #E2E8F0',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '14px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ flex: 1, minWidth: '260px' }}>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '5px' }}>
                          <span style={{
                            padding: '2px 9px', borderRadius: '6px',
                            background: isPec ? '#FEF3C7' : '#ECFDF5',
                            color: isPec ? '#92400E' : '#065F46',
                            fontSize: '11.5px', fontWeight: 800,
                          }}>
                            {isPec ? '🏛️ Pasantía PEC' : `Sesión ${sess.number}`} · {sess.hours} h
                          </span>
                          <span style={{ fontSize: '12px', fontWeight: 700, color: '#475569', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <Clock size={12} /> {sess.dateLabel} ({sess.time})
                          </span>
                          <span style={{
                            padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 700,
                            background: sess.modality === 'Presencial' || sess.modality === 'Híbrida' ? '#E0F2FE' : '#F1F5F9',
                            color: sess.modality === 'Presencial' || sess.modality === 'Híbrida' ? '#0369A1' : '#475569',
                          }}>
                            <Video size={11} style={{ display: 'inline', marginRight: '3px' }} />
                            {sess.modality}
                          </span>
                        </div>
                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A', marginBottom: '3px' }}>
                          {sess.title}
                        </div>
                        <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#09843B', marginBottom: '3px' }}>
                          👨‍🏫 Facilitador(a): {sess.speaker}
                        </div>
                        <div style={{ fontSize: '12px', color: '#64748B' }}>{sess.topics}</div>
                      </div>

                      <span style={{
                        padding: '5px 12px', borderRadius: '999px', fontSize: '11.5px', fontWeight: 800,
                        background: sess.status === 'Realizada' ? '#DCFCE7' : '#DBEAFE',
                        color: sess.status === 'Realizada' ? '#166534' : '#1E40AF',
                      }}>
                        {sess.status === 'Realizada' ? '✓ Realizada' : '📅 Programada'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 9 Official Faculty Members Grid */}
            <div className="card" style={{ padding: '20px 24px' }}>
              <h4 style={{
                margin: '0 0 6px', fontSize: '15.5px', fontWeight: 800, color: '#0F172A',
              }}>
                👩‍🏫 Cuerpo Docente Oficial ({facultyTeam.length} profesionales del Departamento de Publicaciones)
              </h4>
              <p style={{ margin: '0 0 16px', fontSize: '12.5px', color: '#64748B' }}>
                Editores ejecutivos de revistas científicas de la Universidad Simón Bolívar, comunicadores, ingenieros e investigadores categorizados por Minciencias
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '14px' }}>
                {facultyTeam.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      padding: '16px', borderRadius: '14px', border: '1.5px solid #E2E8F0',
                      background: 'white', display: 'flex', gap: '14px', alignItems: 'flex-start',
                    }}
                  >
                    <img
                      src={m.photoUrl}
                      alt={m.name}
                      style={{
                        width: '64px', height: '64px', borderRadius: '14px',
                        objectFit: 'cover', objectPosition: 'center top',
                        border: '2px solid #09843B', flexShrink: 0,
                      }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A' }}>{m.name}</div>
                      <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#09843B', marginBottom: '3px' }}>{m.role}</div>
                      <div style={{ fontSize: '11px', color: '#475569', fontStyle: 'italic', marginBottom: '6px' }}>{m.credentials}</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                        {m.modules.map((mod) => (
                          <span
                            key={mod}
                            style={{
                              padding: '2px 7px', borderRadius: '6px', background: '#F0FDF4',
                              border: '1px solid #BBF7D0', color: '#166534', fontSize: '10.5px', fontWeight: 700,
                            }}
                          >
                            {mod}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 3: PARTICIPANTES, SEMILLEROS Y CERTIFICACIÓN                 */}
        {/* ================================================================ */}
        {activeTab === 'participantes' && (
          <div className="card" style={{ padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
              <div>
                <h3 style={{ margin: '0 0 3px', fontSize: '16px', fontWeight: 800 }}>
                  Registro Oficial de Integrantes — {currentCohort.cohortLabel} ({currentCohort.period})
                </h3>
                <p style={{ margin: 0, fontSize: '12.5px', color: '#64748B' }}>
                  Mostrando <strong>{filteredParticipants.length}</strong> de {currentCohort.participants.length} registros en esta cohorte
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => handleExportExcel(false)}
                  className="btn btn-secondary btn-sm"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Download size={14} /> Exportar Excel
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setShowAddParticipantModal(true)}
                    className="btn btn-primary btn-sm"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Plus size={14} /> Registrar Integrante
                  </button>
                )}
              </div>
            </div>

            {/* Filter Bar */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(220px, 2fr) repeat(auto-fit, minmax(150px, 1fr))',
              gap: '10px', marginBottom: '16px',
            }}>
              <div style={{ position: 'relative' }}>
                <Search size={15} color="#94A3B8" style={{ position: 'absolute', left: '11px', top: '11px' }} />
                <input
                  value={partSearch}
                  onChange={(e) => setPartSearch(e.target.value)}
                  placeholder="Buscar por nombre, documento, correo o programa..."
                  style={{ ...inputStyle, paddingLeft: '34px' }}
                />
              </div>
              <select value={facFilter} onChange={(e) => setFacFilter(e.target.value)} style={inputStyle}>
                <option value="all">Todas las áreas ({uniqueFacultadesCount(uniqueFaculties)})</option>
                {uniqueFaculties.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
              <select value={progFilter} onChange={(e) => setProgFilter(e.target.value)} style={inputStyle}>
                <option value="all">Todos los programas ({uniquePrograms.length})</option>
                {uniquePrograms.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              <select value={sedeFilter} onChange={(e) => setSedeFilter(e.target.value)} style={inputStyle}>
                <option value="all">Todas las sedes</option>
                {uniqueSedes.map((s) => <option key={s} value={s}>Sede {s}</option>)}
              </select>
              <select value={stateFilter} onChange={(e) => setStateFilter(e.target.value as any)} style={inputStyle}>
                <option value="all">Todos los estados</option>
                <option value="certificado">Certificados</option>
                <option value="pasantia">En tránsito PEC</option>
                <option value="docente">Docentes Invitados</option>
              </select>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left' }}>
                    {isAllCohorts && <th style={{ padding: '10px' }}>Cohorte</th>}
                    <th style={{ padding: '10px' }}>Integrante</th>
                    <th style={{ padding: '10px' }}>Documento</th>
                    <th style={{ padding: '10px' }}>Programa Académico</th>
                    <th style={{ padding: '10px' }}>Sede / Nivel</th>
                    <th style={{ padding: '10px', textAlign: 'center' }}>Sem. / PPA</th>
                    <th style={{ padding: '10px' }}>Estado Oficial</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedParticipants.map((p) => {
                    const pc = p as SchoolParticipantWithCohort;
                    return (
                      <tr key={p.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        {isAllCohorts && (
                          <td style={{ padding: '10px', whiteSpace: 'nowrap' }}>
                            <span style={{
                              padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 800,
                              background: '#F0FDF4', border: '1px solid #BBF7D0', color: '#166534',
                            }}>
                              {pc.cohortLabel} ({pc.cohortPeriod})
                            </span>
                          </td>
                        )}
                        <td style={{ padding: '10px' }}>
                          <div style={{ fontWeight: 700, color: '#0F172A' }}>{p.nombre}</div>
                          <div style={{ fontSize: '11.5px', color: '#64748B' }}>{p.correo || '—'}</div>
                        </td>
                        <td style={{ padding: '10px', color: '#334155', fontFamily: 'monospace' }}>{p.documento || '—'}</td>
                        <td style={{ padding: '10px' }}>
                          <div style={{ fontWeight: 600, color: '#1E293B' }}>{p.programa}</div>
                          <div style={{ fontSize: '11px', color: '#64748B' }}>{p.facultad}</div>
                        </td>
                        <td style={{ padding: '10px' }}>
                          <div style={{ fontWeight: 600 }}>{p.sede}</div>
                          <div style={{ fontSize: '11px', color: '#64748B' }}>{p.rol}</div>
                        </td>
                        <td style={{ padding: '10px', textAlign: 'center' }}>
                          {p.semestre || p.promedio ? (
                            <span>
                              {p.semestre ? `${p.semestre}.º` : '—'}
                              {p.promedio ? <strong style={{ color: '#09843B', marginLeft: '6px' }}>({p.promedio.toFixed(2)})</strong> : ''}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td style={{ padding: '10px' }}>
                          <span style={{
                            display: 'inline-flex', alignItems: 'center', gap: '4px',
                            padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 800,
                            background: p.certificado
                              ? '#DCFCE7'
                              : p.rol.toLowerCase().includes('profesor')
                              ? '#E0F2FE'
                              : p.enPasantia
                              ? '#FEF3C7'
                              : '#F1F5F9',
                            color: p.certificado
                              ? '#166534'
                              : p.rol.toLowerCase().includes('profesor')
                              ? '#0369A1'
                              : p.enPasantia
                              ? '#92400E'
                              : '#475569',
                          }}>
                            {p.certificado && <UserCheck size={12} />}
                            {p.estado}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '14px', fontSize: '12.5px' }}>
                <span style={{ color: '#64748B' }}>Página {page} de {totalPages}</span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="btn btn-secondary btn-sm">
                    Anterior
                  </button>
                  <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="btn btn-secondary btn-sm">
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 4: BROCHURE OFICIAL Y LINEAMIENTO PEC (SI2)                  */}
        {/* ================================================================ */}
        {activeTab === 'brochure' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '20px' }}>
            <div className="card" style={{ padding: '22px 24px' }}>
              <h3 style={{ margin: '0 0 6px', fontSize: '16px', fontWeight: 800, color: '#0F172A' }}>
                📘 Brochure Oficial — Escuela de Editoras y Editores
              </h3>
              <p style={{ margin: '0 0 14px', fontSize: '12.5px', color: '#64748B' }}>
                Documento institucional con objetivos de aprendizaje, cronograma detallado, perfiles docentes y código QR de postulación.
              </p>
              {currentCohort.coverUrl && (
                <div style={{ borderRadius: '12px', overflow: 'hidden', border: '1px solid #E2E8F0', marginBottom: '14px' }}>
                  <img src={currentCohort.coverUrl} alt="Portada Brochure Escuela de Editores" style={{ width: '100%', display: 'block' }} />
                </div>
              )}
              {currentCohort.brochureUrl && (
                <a
                  href={currentCohort.brochureUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary"
                  style={{ width: '100%', justifyContent: 'center', display: 'inline-flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}
                >
                  <ExternalLink size={16} /> Abrir Brochure Completo en PDF (12 páginas)
                </a>
              )}
            </div>

            <div style={{ display: 'grid', gap: '16px', alignContent: 'start' }}>
              <div className="card" style={{ padding: '20px 24px', borderLeft: '4px solid #09843B' }}>
                <h4 style={{ margin: '0 0 8px', fontSize: '15px', fontWeight: 800, color: '#064E24' }}>
                  🏛️ Articulación con el Programa Institucional de Semilleros (SI2) — Pasantía Editorial Científica (PEC)
                </h4>
                <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#334155', lineHeight: 1.6 }}>
                  La Escuela opera en articulación con la Vicerrectoría de Investigación, Extensión e Innovación y el Departamento de Formación para la Investigación (<strong>DEFI</strong>) mediante la figura oficial de la <strong>Pasantía Editorial Científica (PEC)</strong>:
                </p>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12.5px', color: '#475569', lineHeight: 1.7 }}>
                  <li><strong>Público objetivo:</strong> Estudiantes de pregrado entre 4.º y 7.º semestre certificados como semilleros en categoría <em>Amateur</em> (cupo selectivo de 15 estudiantes por semestre).</li>
                  <li><strong>Componente teórico (28 horas):</strong> 14 sesiones semanales sobre escritura IMRyD, gestión editorial, normas APA/IEEE, ética (COPE/ICMJE), inteligencia artificial, XML JATS, OJS, bibliometría, bases de datos y modelo Minciencias 2024.</li>
                  <li><strong>Componente práctico (30 horas):</strong> Vinculación supervisada durante un semestre en las revistas científicas y académicas de la Universidad Simón Bolívar.</li>
                  <li><strong>Reconocimiento e incentivos:</strong> Constancia como <em>Gestor(a) de Procesos Editoriales</em> y <strong>30 puntos directos</strong> para optar a la categoría <em>Semillero de Investigación Élite</em> (habilitando becas de entre 20 % y 50 % según PPA).</li>
                </ul>
              </div>

              <div className="card" style={{ padding: '20px 24px' }}>
                <h4 style={{ margin: '0 0 12px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  🎯 Modelo Pedagógico Integral
                </h4>
                <div style={{ display: 'grid', gap: '10px' }}>
                  <div style={{ padding: '12px 14px', borderRadius: '10px', background: '#F0FDF4', borderLeft: '4px solid #77BC6E' }}>
                    <strong style={{ fontSize: '13px', color: '#14532D' }}>Saber Ser</strong>
                    <div style={{ fontSize: '12px', color: '#166534', marginTop: '2px' }}>
                      Compromiso ético con la integridad científica, inclusión, justicia epistémica, reflexión crítica ante la IA y ciencia abierta.
                    </div>
                  </div>
                  <div style={{ padding: '12px 14px', borderRadius: '10px', background: '#ECFEFF', borderLeft: '4px solid #0DB5CD' }}>
                    <strong style={{ fontSize: '13px', color: '#164E63' }}>Saber Conocer</strong>
                    <div style={{ fontSize: '12px', color: '#155E75', marginTop: '2px' }}>
                      Fundamentos de edición científica, códigos COPE/ICMJE/DOAJ, tipologías de revistas (científicas, académicas, divulgación y técnicas), indexación y métricas.
                    </div>
                  </div>
                  <div style={{ padding: '12px 14px', borderRadius: '10px', background: '#FFF7ED', borderLeft: '4px solid #EE7534' }}>
                    <strong style={{ fontSize: '13px', color: '#7C2D12' }}>Saber Hacer</strong>
                    <div style={{ fontSize: '12px', color: '#9A3412', marginTop: '2px' }}>
                      Revisión editorial de manuscritos reales, administración de OJS, corrección de estilo, marcación XML JATS y simulación de comité editorial.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal: Nueva Cohorte */}
      {showNewCohortModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: 'white', borderRadius: '16px', maxWidth: '480px', width: '100%', padding: '24px' }}>
            <div className="flex items-center justify-between mb-4">
              <h3 style={{ fontSize: '17px', fontWeight: 800, margin: 0 }}>Crear Nueva Cohorte — Escuela de Editores</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowNewCohortModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleCreateCohort} style={{ display: 'grid', gap: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>N.º Cohorte</label>
                  <input type="number" style={inputStyle} value={newCohortForm.cohortNumber} onChange={(e) => setNewCohortForm({ ...newCohortForm, cohortNumber: Number(e.target.value) })} />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Periodo</label>
                  <input style={inputStyle} value={newCohortForm.period} onChange={(e) => setNewCohortForm({ ...newCohortForm, period: e.target.value })} placeholder="2027-2" />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Año</label>
                  <input type="number" style={inputStyle} value={newCohortForm.year} onChange={(e) => setNewCohortForm({ ...newCohortForm, year: Number(e.target.value) })} />
                </div>
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Fechas</label>
                <input style={inputStyle} value={newCohortForm.datesLabel} onChange={(e) => setNewCohortForm({ ...newCohortForm, datesLabel: e.target.value })} />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Horario</label>
                <input style={inputStyle} value={newCohortForm.scheduleLabel} onChange={(e) => setNewCohortForm({ ...newCohortForm, scheduleLabel: e.target.value })} />
              </div>
              <div className="flex justify-end gap-2 mt-2">
                <button type="button" className="btn btn-secondary" onClick={() => setShowNewCohortModal(false)}>Cancelar</button>
                <button type="submit" className="btn btn-primary">Crear Cohorte</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Agregar Sesión */}
      {showAddSessionModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: 'white', borderRadius: '16px', maxWidth: '520px', width: '100%', padding: '24px' }}>
            <div className="flex items-center justify-between mb-4">
              <h3 style={{ fontSize: '17px', fontWeight: 800, margin: 0 }}>Agregar Sesión — {targetEditableCohort.cohortLabel} ({targetEditableCohort.period})</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowAddSessionModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleAddSession} style={{ display: 'grid', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Título de la Sesión *</label>
                <input required style={inputStyle} value={newSessionForm.title} onChange={(e) => setNewSessionForm({ ...newSessionForm, title: e.target.value })} placeholder="Ej: Simulación de Comité Editorial" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Facilitador(a)</label>
                  <input style={inputStyle} value={newSessionForm.speaker} onChange={(e) => setNewSessionForm({ ...newSessionForm, speaker: e.target.value })} />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Fecha</label>
                  <input type="date" style={inputStyle} value={newSessionForm.date} onChange={(e) => setNewSessionForm({ ...newSessionForm, date: e.target.value })} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Modalidad</label>
                  <select style={inputStyle} value={newSessionForm.modality} onChange={(e) => setNewSessionForm({ ...newSessionForm, modality: e.target.value })}>
                    <option value="Virtual">Virtual</option>
                    <option value="Presencial">Presencial</option>
                    <option value="Híbrida">Híbrida</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Horas</label>
                  <input type="number" style={inputStyle} value={newSessionForm.hours} onChange={(e) => setNewSessionForm({ ...newSessionForm, hours: e.target.value })} />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Estado</label>
                  <select style={inputStyle} value={newSessionForm.status} onChange={(e) => setNewSessionForm({ ...newSessionForm, status: e.target.value })}>
                    <option value="Programada">Programada</option>
                    <option value="Realizada">Realizada</option>
                  </select>
                </div>
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Contenidos abordados</label>
                <textarea rows={2} style={inputStyle} value={newSessionForm.topics} onChange={(e) => setNewSessionForm({ ...newSessionForm, topics: e.target.value })} />
              </div>
              <div className="flex justify-end gap-2 mt-2">
                <button type="button" className="btn btn-secondary" onClick={() => setShowAddSessionModal(false)}>Cancelar</button>
                <button type="submit" className="btn btn-primary">Guardar Sesión</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Registrar Participante */}
      {showAddParticipantModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: 'white', borderRadius: '16px', maxWidth: '540px', width: '100%', padding: '24px' }}>
            <div className="flex items-center justify-between mb-4">
              <h3 style={{ fontSize: '17px', fontWeight: 800, margin: 0 }}>Registrar Integrante — {targetEditableCohort.cohortLabel} ({targetEditableCohort.period})</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowAddParticipantModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleAddParticipant} style={{ display: 'grid', gap: '10px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Nombre Completo *</label>
                  <input required style={inputStyle} value={newPartForm.nombre} onChange={(e) => setNewPartForm({ ...newPartForm, nombre: e.target.value })} />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Documento</label>
                  <input style={inputStyle} value={newPartForm.documento} onChange={(e) => setNewPartForm({ ...newPartForm, documento: e.target.value })} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Correo Institucional</label>
                  <input type="email" style={inputStyle} value={newPartForm.correo} onChange={(e) => setNewPartForm({ ...newPartForm, correo: e.target.value })} />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Rol</label>
                  <select style={inputStyle} value={newPartForm.rol} onChange={(e) => setNewPartForm({ ...newPartForm, rol: e.target.value })}>
                    <option value="Semillero SI2 (Amateur)">Semillero SI2 (Amateur)</option>
                    <option value="Profesor(a) Invitado(a)">Profesor(a) Invitado(a)</option>
                    <option value="Semillero / Estudiante">Semillero / Estudiante</option>
                  </select>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Programa</label>
                  <input style={inputStyle} value={newPartForm.programa} onChange={(e) => setNewPartForm({ ...newPartForm, programa: e.target.value })} />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Sede</label>
                  <select style={inputStyle} value={newPartForm.sede} onChange={(e) => setNewPartForm({ ...newPartForm, sede: e.target.value })}>
                    <option value="Barranquilla">Barranquilla</option>
                    <option value="Cúcuta">Cúcuta</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Promedio (PPA)</label>
                  <input style={inputStyle} value={newPartForm.promedio} onChange={(e) => setNewPartForm({ ...newPartForm, promedio: e.target.value })} placeholder="4.45" />
                </div>
              </div>
              <div style={{ display: 'flex', gap: '16px', marginTop: '4px', fontSize: '13px' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <input type="checkbox" checked={newPartForm.enPasantia} onChange={(e) => setNewPartForm({ ...newPartForm, enPasantia: e.target.checked })} />
                  En tránsito a Pasantía PEC
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <input type="checkbox" checked={newPartForm.certificado} onChange={(e) => setNewPartForm({ ...newPartForm, certificado: e.target.checked })} />
                  Certificado otorgado
                </label>
              </div>
              <div className="flex justify-end gap-2 mt-2">
                <button type="button" className="btn btn-secondary" onClick={() => setShowAddParticipantModal(false)}>Cancelar</button>
                <button type="submit" className="btn btn-primary">Guardar Integrante</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function uniqueFacultadesCount(list: string[]) {
  return list.length;
}
