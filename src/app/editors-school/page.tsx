'use client';

import { useState, useEffect, useMemo, useCallback, type FormEvent } from 'react';
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  GraduationCap,
  Plus,
  Download,
  Award,
  Users,
  Calendar,
  Clock,
  CheckCircle2,
  Building2,
  FileText,
  ExternalLink,
  TrendingUp,
  BookOpen,
  Sparkles,
  UserCheck,
  Video,
  Layers,
  MapPin,
  Eye,
  Target,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  readInstantClientCache,
  writeInstantClientCache,
  invalidateInstantClientCache,
} from '@/lib/clientFastCache';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import { logExportDownload } from '@/lib/exportAuditClient';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  Checkbox,
  EmptyState,
  Input,
  Label,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikCrossFilterCard,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  MetrikSegmentedBar,
  MetrikShareViewButton,
  METRIK_CHART_AXIS_TICK,
  METRIK_CHART_COLORS,
  METRIK_CHART_TOOLTIP_STYLE,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Spinner,
  Tabs,
  TabsContent,
  TabsTrigger,
  Textarea,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikCrossFilterRow,
  type MetrikKpiItem,
  type MetrikSegmentItem,
} from '@/components/ui/metrik-patterns';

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
  cohortId?: string;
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

interface CloudSchoolPayload {
  editions?: SchoolCohort[];
  facultyTeam?: FacultyMember[];
  programMetadata?: Record<string, unknown>;
}

interface HistoricalTraceRow {
  id: string;
  orderIndex: number;
  cohortLabel: string;
  period: string;
  subtitle: string;
  officialEnrolledCount: number;
  guestProfessorsCount: number;
  officialCertifiedCount: number;
  inPracticeCount: number;
  status: string;
  isTotalRow?: boolean;
}

type SchoolTab = 'metricas' | 'agenda' | 'participantes' | 'brochure';
type ParticipantStateFilter = 'all' | 'certificado' | 'pasantia' | 'docente';

const ALLOWED_TABS: readonly SchoolTab[] = [
  'metricas',
  'agenda',
  'participantes',
  'brochure',
];

const ALLOWED_STATE_FILTERS: readonly ParticipantStateFilter[] = [
  'all',
  'certificado',
  'pasantia',
  'docente',
];

const INITIAL_CHART_DIM = { width: 520, height: 240 } as const;
const BAR_CHART_MARGIN = { top: 8, right: 12, left: -12, bottom: 4 } as const;
const HORIZONTAL_BAR_MARGIN = { top: 4, right: 16, left: 4, bottom: 4 } as const;
const AXIS_LINE_STYLE = { stroke: METRIK_CHART_COLORS.border } as const;

function isGuestProfessor(rol: string): boolean {
  return rol.toLowerCase().includes('profesor');
}

function getParticipantBadgeTone(p: SchoolParticipant): MetrikBadgeTone {
  if (p.certificado) return 'success';
  if (isGuestProfessor(p.rol)) return 'info';
  if (p.enPasantia) return 'warning';
  return 'neutral';
}

function truncateAxisLabel(label: string, maxLen = 15): string {
  const clean = label.trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

function matchesStateFilter(
  p: SchoolParticipant,
  stateFilter: ParticipantStateFilter,
): boolean {
  if (stateFilter === 'all') return true;
  if (stateFilter === 'certificado') return Boolean(p.certificado);
  if (stateFilter === 'pasantia') return Boolean(p.enPasantia && !isGuestProfessor(p.rol));
  if (stateFilter === 'docente') return isGuestProfessor(p.rol);
  return true;
}

export default function EditorsSchoolPage() {
  const { isReadOnly } = useAuth();
  const canEdit = !isReadOnly('editors-school');

  const cachedSchool = useMemo(
    () => readInstantClientCache<CloudSchoolPayload>('cloud-store:editors-school'),
    [],
  );

  const [editions, setEditions] = useState<SchoolCohort[]>(() =>
    cachedSchool?.editions?.length
      ? [...cachedSchool.editions].sort(
          (a: SchoolCohort, b: SchoolCohort) => b.cohortNumber - a.cohortNumber,
        )
      : [],
  );
  const [facultyTeam, setFacultyTeam] = useState<FacultyMember[]>(
    () => cachedSchool?.facultyTeam || [],
  );
  const [programMeta, setProgramMeta] = useState<Record<string, unknown>>(
    () => cachedSchool?.programMetadata || {},
  );
  const [loadingSchool, setLoadingSchool] = useState<boolean>(
    () => !cachedSchool?.editions?.length,
  );
  const [refreshingSchool, setRefreshingSchool] = useState<boolean>(false);
  const [errorSchool, setErrorSchool] = useState<string | null>(null);

  // Estados sincronizados con URL (?tab=...&cohort=...&fac=...&prog=...&sede=...&estado=...)
  const [activeTab, setActiveTab] = useState<SchoolTab>(() =>
    readInitialUrlParam<SchoolTab>('tab', 'metricas', ALLOWED_TABS),
  );
  const [selectedCohortId, setSelectedCohortId] = useState<string>(() =>
    readInitialUrlParam<string>('cohort', 'ALL'),
  );
  const [facFilter, setFacFilter] = useState<string>(() =>
    readInitialUrlParam<string>('fac', 'all'),
  );
  const [progFilter, setProgFilter] = useState<string>(() =>
    readInitialUrlParam<string>('prog', 'all'),
  );
  const [sedeFilter, setSedeFilter] = useState<string>(() =>
    readInitialUrlParam<string>('sede', 'all'),
  );
  const [stateFilter, setStateFilter] = useState<ParticipantStateFilter>(() =>
    readInitialUrlParam<ParticipantStateFilter>('estado', 'all', ALLOWED_STATE_FILTERS),
  );

  const [showHistoricalCompare, setShowHistoricalCompare] = useState<boolean>(true);
  const [savingCloud, setSavingCloud] = useState<boolean>(false);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string>('');

  // Sheets (Modales responsivos Metri-K)
  const [showNewCohortModal, setShowNewCohortModal] = useState<boolean>(false);
  const [showAddSessionModal, setShowAddSessionModal] = useState<boolean>(false);
  const [showAddParticipantModal, setShowAddParticipantModal] = useState<boolean>(false);
  const [selectedParticipant, setSelectedParticipant] =
    useState<SchoolParticipantWithCohort | null>(null);

  const syncUrl = useCallback(
    (
      overrides: Partial<{
        tab: SchoolTab;
        cohort: string;
        fac: string;
        prog: string;
        sede: string;
        estado: ParticipantStateFilter;
      }>,
    ) => {
      syncParamsToUrl(
        {
          tab: overrides.tab ?? activeTab,
          cohort: overrides.cohort ?? selectedCohortId,
          fac: overrides.fac ?? facFilter,
          prog: overrides.prog ?? progFilter,
          sede: overrides.sede ?? sedeFilter,
          estado: overrides.estado ?? stateFilter,
        },
        {
          tab: 'metricas',
          cohort: 'ALL',
          fac: 'all',
          prog: 'all',
          sede: 'all',
          estado: 'all',
        },
      );
    },
    [activeTab, selectedCohortId, facFilter, progFilter, sedeFilter, stateFilter],
  );

  const handleTabChange = useCallback(
    (nextTab: SchoolTab) => {
      setActiveTab(nextTab);
      syncUrl({ tab: nextTab });
    },
    [syncUrl],
  );

  const handleSelectCohort = useCallback(
    (nextCohortId: string) => {
      setSelectedCohortId(nextCohortId);
      syncUrl({ cohort: nextCohortId });
    },
    [syncUrl],
  );

  const handleFacChange = useCallback(
    (nextFac: string) => {
      setFacFilter(nextFac);
      syncUrl({ fac: nextFac });
    },
    [syncUrl],
  );

  const handleToggleFac = useCallback(
    (fac: string) => {
      const next = fac === 'all' || facFilter === fac ? 'all' : fac;
      setFacFilter(next);
      syncUrl({ fac: next });
    },
    [facFilter, syncUrl],
  );

  const handleProgChange = useCallback(
    (nextProg: string) => {
      setProgFilter(nextProg);
      syncUrl({ prog: nextProg });
    },
    [syncUrl],
  );

  const handleToggleProg = useCallback(
    (prog: string) => {
      const next = prog === 'all' || progFilter === prog ? 'all' : prog;
      setProgFilter(next);
      syncUrl({ prog: next });
    },
    [progFilter, syncUrl],
  );

  const handleSedeChange = useCallback(
    (nextSede: string) => {
      setSedeFilter(nextSede);
      syncUrl({ sede: nextSede });
    },
    [syncUrl],
  );

  const handleToggleSede = useCallback(
    (sede: string) => {
      const next = sede === 'all' || sedeFilter === sede ? 'all' : sede;
      setSedeFilter(next);
      syncUrl({ sede: next });
    },
    [sedeFilter, syncUrl],
  );

  const handleStateChange = useCallback(
    (nextState: ParticipantStateFilter) => {
      setStateFilter(nextState);
      syncUrl({ estado: nextState });
    },
    [syncUrl],
  );

  const handleResetCrossFilters = useCallback(() => {
    setFacFilter('all');
    setProgFilter('all');
    setSedeFilter('all');
    setStateFilter('all');
    syncUrl({ fac: 'all', prog: 'all', sede: 'all', estado: 'all' });
  }, [syncUrl]);

  const handleResetAllFilters = useCallback(() => {
    setSelectedCohortId('ALL');
    setFacFilter('all');
    setProgFilter('all');
    setSedeFilter('all');
    setStateFilter('all');
    syncUrl({
      cohort: 'ALL',
      fac: 'all',
      prog: 'all',
      sede: 'all',
      estado: 'all',
    });
  }, [syncUrl]);

  const nextCohortNum = useMemo(
    () => Math.max(0, ...editions.map((e) => e.cohortNumber || 0)) + 1,
    [editions],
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

  const loadSchool = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshingSchool(true);
    }
    setErrorSchool(null);
    try {
      const res = await fetch('/api/cloud-store?module=editors-school', {
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(
          'No fue posible sincronizar la información de la Escuela de Editores.',
        );
      }
      const data = (await res.json()) as CloudSchoolPayload | null;
      if (data) {
        writeInstantClientCache('cloud-store:editors-school', data);
        if (Array.isArray(data.editions) && data.editions.length > 0) {
          const sorted = [...data.editions].sort(
            (a: SchoolCohort, b: SchoolCohort) => b.cohortNumber - a.cohortNumber,
          );
          setEditions(sorted);
        }
        if (Array.isArray(data.facultyTeam) && data.facultyTeam.length > 0) {
          setFacultyTeam(data.facultyTeam);
        }
        if (data.programMetadata) {
          setProgramMeta(data.programMetadata);
        }
        if (isManualRefresh) {
          toast.success('Escuela de Editores sincronizada con la nube.');
        }
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error al consultar el módulo Escuela de Editores.';
      setErrorSchool(msg);
      if (isManualRefresh) {
        toast.error(msg);
      }
    } finally {
      setLoadingSchool(false);
      setRefreshingSchool(false);
    }
  }, []);

  // Hidratación SWR desde PostgreSQL vía /api/cloud-store?module=editors-school
  useEffect(() => {
    const timerId = window.setTimeout(() => {
      void loadSchool(false);
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [loadSchool]);

  const persistEditions = useCallback(
    async (nextList: SchoolCohort[], msg?: string) => {
      const sorted = [...nextList].sort((a, b) => b.cohortNumber - a.cohortNumber);
      setEditions(sorted);
      setSavingCloud(true);
      try {
        const activeWithSessions = sorted.find(
          (c) => c.sessions && c.sessions.length > 0,
        );
        const flatSessions = (activeWithSessions?.sessions || []).map((s) => ({
          id: s.id,
          title: `${
            s.number && s.number <= 14
              ? `Sesión ${s.number} (${activeWithSessions?.cohortLabel}): `
              : ''
          }${s.title}`,
          speaker: s.speaker,
          sessionDate: s.date,
          modality: s.modality,
          targetAudience: `${
            activeWithSessions?.officialEnrolledCount || 15
          } semilleros SI2`,
          attendeesCount:
            (activeWithSessions?.officialEnrolledCount || 15) +
            (activeWithSessions?.guestProfessorsCount || 0),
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
            toast.success(msg);
            setStatusBanner(msg);
            window.setTimeout(() => setStatusBanner(''), 4000);
          }
        } else {
          toast.error('No se pudo guardar el cambio en el servidor.');
        }
      } catch {
        toast.error('Error de conexión al sincronizar con la nube.');
      } finally {
        setSavingCloud(false);
      }
    },
    [facultyTeam, programMeta],
  );

  const isAllCohorts = useMemo(
    () =>
      selectedCohortId === 'ALL' ||
      (editions.length > 0 && !editions.some((e) => e.id === selectedCohortId)),
    [editions, selectedCohortId],
  );

  const currentCohort = useMemo<SchoolCohort>(() => {
    if (!isAllCohorts && editions.length > 0) {
      const match = editions.find((e) => e.id === selectedCohortId) || editions[0];
      const enrichedParticipants: SchoolParticipantWithCohort[] = (
        match.participants || []
      ).map((p) => ({
        ...p,
        cohortId: match.id,
        cohortLabel: match.cohortLabel,
        cohortPeriod: match.period,
      }));
      return {
        ...match,
        participants: enrichedParticipants,
      };
    }

    const sorted = [...editions].sort((a, b) => b.cohortNumber - a.cohortNumber);
    const latest = sorted[0];
    const allParticipants: SchoolParticipantWithCohort[] = sorted.flatMap((ed) =>
      (ed.participants || []).map((p) => ({
        ...p,
        id: `${ed.id}-${p.id}`,
        cohortId: ed.id,
        cohortLabel: ed.cohortLabel,
        cohortPeriod: ed.period,
      })),
    );

    let totalEnrolled = 0;
    let totalGuests = 0;
    let totalCert = 0;
    let totalPec = 0;
    let totalHours = 0;
    let theoreticalHours = 0;
    let practicalHours = 0;

    for (const e of editions) {
      totalEnrolled += e.officialEnrolledCount || 0;
      totalGuests += e.guestProfessorsCount || 0;
      totalCert += e.officialCertifiedCount || 0;
      totalPec += e.inPracticeCount || 0;
      totalHours += e.totalHours || 58;
      theoreticalHours += e.theoreticalHours || 28;
      practicalHours += e.practicalHours || 30;
    }

    return {
      id: 'ALL',
      cohortNumber: 0,
      cohortLabel: 'Todas las Cohortes',
      period: '2024–2026',
      year: 2026,
      title:
        'Escuela de Editoras y Editores — Consolidado Histórico (Cohortes I, II y III)',
      subtitle:
        'Donde el saber también se edita · Trayectoria acumulada 2024–2026 y Pasantía Editorial Científica (SI2)',
      datesLabel:
        editions.length > 0
          ? `${editions.length} cohortes ejecutadas (2024–2026)`
          : 'Trayectoria institucional PEC — SI2',
      scheduleLabel: `58 h por cohorte (${totalHours || 58} h acumuladas)`,
      modality: 'Híbrida + Prácticas supervisadas en revistas científicas USB',
      status: `${editions.length} Cohortes Activas`,
      totalHours: totalHours || 58,
      theoreticalHours: theoreticalHours || 28,
      practicalHours: practicalHours || 30,
      minAttendancePct: 80,
      elitePoints: 30,
      officialEnrolledCount: totalEnrolled,
      guestProfessorsCount: totalGuests,
      officialCertifiedCount: totalCert,
      inPracticeCount: totalPec,
      brochureUrl:
        latest?.brochureUrl ||
        '/editors-school/Brochure_Escuela_de_Editoras_y_Editores_V2.pdf',
      coverUrl: latest?.coverUrl || '/editors-school/brochure_cover.png',
      description:
        'Consolidado integral de todas las cohortes de la Escuela de Editoras y Editores (2024–2026).',
      sessions: latest?.sessions || [],
      participants: allParticipants,
    };
  }, [editions, isAllCohorts, selectedCohortId]);

  const targetEditableCohort = useMemo(
    () =>
      isAllCohorts
        ? editions[0]
        : editions.find((e) => e.id === selectedCohortId) || editions[0],
    [editions, isAllCohorts, selectedCohortId],
  );

  // Totales históricos en una sola pasada
  const globalTotals = useMemo(() => {
    const sortedAsc = [...editions].sort((a, b) => a.cohortNumber - b.cohortNumber);
    let enrolledStudents = 0;
    let guestProfessors = 0;
    let certified = 0;
    let inPractice = 0;
    const historyChart: Array<{
      cohorte: string;
      inscritos: number;
      certificados: number;
      enPasantiaPEC: number;
    }> = [];

    for (const e of sortedAsc) {
      const enrolled = e.officialEnrolledCount || 0;
      const guests = e.guestProfessorsCount || 0;
      const cert = e.officialCertifiedCount || 0;
      const pec = e.inPracticeCount || 0;
      enrolledStudents += enrolled;
      guestProfessors += guests;
      certified += cert;
      inPractice += pec;
      historyChart.push({
        cohorte: `${e.cohortLabel} (${e.period})`,
        inscritos: enrolled + guests,
        certificados: cert,
        enPasantiaPEC: pec,
      });
    }

    return {
      enrolledStudents,
      guestProfessors,
      certified,
      inPractice,
      historyChart,
      sortedAsc,
    };
  }, [editions]);

  const hasCrossFilters = Boolean(
    facFilter !== 'all' ||
      progFilter !== 'all' ||
      sedeFilter !== 'all' ||
      stateFilter !== 'all',
  );

  const hasAnyActiveFilter = hasCrossFilters || !isAllCohorts;

  const cohortParticipants = useMemo(
    () => currentCohort.participants as SchoolParticipantWithCohort[],
    [currentCohort.participants],
  );

  const filteredParticipants = useMemo(() => {
    if (!hasCrossFilters) return cohortParticipants;
    return cohortParticipants.filter((p) => {
      const matchFac = facFilter === 'all' || p.facultad === facFilter;
      const matchProg = progFilter === 'all' || p.programa === progFilter;
      const matchSede = sedeFilter === 'all' || p.sede === sedeFilter;
      const matchState = matchesStateFilter(p, stateFilter);
      return matchFac && matchProg && matchSede && matchState;
    });
  }, [cohortParticipants, hasCrossFilters, facFilter, progFilter, sedeFilter, stateFilter]);

  // Analítica reactiva calculada en una sola pasada (js-combine-iterations)
  const analytics = useMemo(() => {
    const parts = hasCrossFilters ? filteredParticipants : cohortParticipants;

    let studentsCount = 0;
    let guestsRawCount = 0;
    let certifiedRawCount = 0;
    let inPracticeRawCount = 0;
    let gpaSum = 0;
    const withGpa: SchoolParticipantWithCohort[] = [];

    const progMap = new Map<
      string,
      {
        programa: string;
        shortPrograma: string;
        participantes: number;
        aprobadosOPec: number;
      }
    >();
    const facMap = new Map<
      string,
      { facultad: string; participantes: number; certOPec: number }
    >();
    const genMap = new Map<string, { name: string; value: number }>();
    const sedeMap = new Map<string, { name: string; value: number }>();
    const lvlMap = new Map<string, { name: string; value: number }>();

    for (const p of parts) {
      const prof = isGuestProfessor(p.rol);
      if (prof) {
        guestsRawCount += 1;
      } else {
        studentsCount += 1;
        if (p.enPasantia) inPracticeRawCount += 1;
        if (typeof p.promedio === 'number' && p.promedio > 0) {
          gpaSum += p.promedio;
          withGpa.push(p);
        }
      }
      if (p.certificado) certifiedRawCount += 1;

      const pr = p.programa || 'Otro';
      const prRow = progMap.get(pr) || {
        programa: pr,
        shortPrograma: truncateAxisLabel(pr, 15),
        participantes: 0,
        aprobadosOPec: 0,
      };
      prRow.participantes += 1;
      if (p.certificado || p.enPasantia) prRow.aprobadosOPec += 1;
      progMap.set(pr, prRow);

      const fc = p.facultad || 'Interfacultades USB';
      const fcRow = facMap.get(fc) || {
        facultad: fc,
        participantes: 0,
        certOPec: 0,
      };
      fcRow.participantes += 1;
      if (p.certificado || p.enPasantia) fcRow.certOPec += 1;
      facMap.set(fc, fcRow);

      const g = p.genero || 'No especificado';
      const gRow = genMap.get(g) || { name: g, value: 0 };
      gRow.value += 1;
      genMap.set(g, gRow);

      const s = p.sede || 'Barranquilla';
      const sRow = sedeMap.get(s) || { name: s, value: 0 };
      sRow.value += 1;
      sedeMap.set(s, sRow);

      const l = p.nivel || 'Pregrado';
      const lRow = lvlMap.get(l) || { name: l, value: 0 };
      lRow.value += 1;
      lvlMap.set(l, lRow);
    }

    const certifiedCount = hasCrossFilters
      ? certifiedRawCount
      : currentCohort.officialCertifiedCount || certifiedRawCount;
    const inPracticeCount = hasCrossFilters
      ? inPracticeRawCount
      : currentCohort.inPracticeCount || inPracticeRawCount;
    const enrolledBase = hasCrossFilters
      ? studentsCount
      : currentCohort.officialEnrolledCount || studentsCount;
    const guestsCount = hasCrossFilters
      ? guestsRawCount
      : guestsRawCount || currentCohort.guestProfessorsCount || 0;
    const certRate =
      enrolledBase > 0
        ? Number(((certifiedCount / enrolledBase) * 100).toFixed(1))
        : 0;

    const programData = Array.from(progMap.values()).sort(
      (a, b) => b.participantes - a.participantes,
    );
    const facultyData = Array.from(facMap.values()).sort(
      (a, b) => b.participantes - a.participantes,
    );
    const genderData = Array.from(genMap.values()).sort(
      (a, b) => b.value - a.value,
    );
    const sedeData = Array.from(sedeMap.values()).sort(
      (a, b) => b.value - a.value,
    );
    const levelData = Array.from(lvlMap.values()).sort(
      (a, b) => b.value - a.value,
    );

    const avgGpa =
      withGpa.length > 0 ? Number((gpaSum / withGpa.length).toFixed(2)) : null;
    const topGpaStudents = [...withGpa]
      .sort((a, b) => (b.promedio || 0) - (a.promedio || 0))
      .slice(0, 8);

    let completedSessions = 0;
    let theoreticalSessionsCount = 0;
    for (const s of currentCohort.sessions || []) {
      if (s.status === 'Realizada') completedSessions += 1;
      if ((s.number || 0) <= 14) theoreticalSessionsCount += 1;
    }

    return {
      totalList: parts.length,
      enrolledBase,
      guestsCount,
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
      theoreticalSessionsTotal: theoreticalSessionsCount || 14,
    };
  }, [cohortParticipants, currentCohort, filteredParticipants, hasCrossFilters]);

  // Facetas de cross-filtering interactivo (cada tarjeta conserva sus opciones para alternar en 1 clic)
  const crossFilterCards = useMemo(() => {
    const facMap = new Map<
      string,
      { id: string; total: number; certOrPec: number }
    >();
    let facDenom = 0;

    const progMap = new Map<
      string,
      { id: string; total: number; certOrPec: number; facultad: string }
    >();
    let progDenom = 0;

    const sedeMap = new Map<
      string,
      { id: string; total: number; certOrPec: number }
    >();
    let sedeDenom = 0;

    for (const p of cohortParticipants) {
      const okState = matchesStateFilter(p, stateFilter);
      const okFac = facFilter === 'all' || p.facultad === facFilter;
      const okProg = progFilter === 'all' || p.programa === progFilter;
      const okSede = sedeFilter === 'all' || p.sede === sedeFilter;
      const achieved = Boolean(p.certificado || p.enPasantia);

      if (okProg && okSede && okState) {
        const fc = p.facultad || 'Interfacultades USB';
        const cur = facMap.get(fc) || { id: fc, total: 0, certOrPec: 0 };
        cur.total += 1;
        if (achieved) cur.certOrPec += 1;
        facMap.set(fc, cur);
        facDenom += 1;
      }

      if (okFac && okSede && okState) {
        const pr = p.programa || 'Otro';
        const cur = progMap.get(pr) || {
          id: pr,
          total: 0,
          certOrPec: 0,
          facultad: p.facultad || 'USB',
        };
        cur.total += 1;
        if (achieved) cur.certOrPec += 1;
        progMap.set(pr, cur);
        progDenom += 1;
      }

      if (okFac && okProg && okState) {
        const sd = p.sede || 'Barranquilla';
        const cur = sedeMap.get(sd) || { id: sd, total: 0, certOrPec: 0 };
        cur.total += 1;
        if (achieved) cur.certOrPec += 1;
        sedeMap.set(sd, cur);
        sedeDenom += 1;
      }
    }

    const facultyRows: MetrikCrossFilterRow[] = Array.from(facMap.values())
      .sort((a, b) => b.total - a.total)
      .map((item) => {
        const pct = Math.round((item.total / Math.max(1, facDenom)) * 100);
        return {
          id: item.id,
          label: item.id,
          primaryMetric: `${item.total} (${pct}%)`,
          secondaryLeft: `${item.certOrPec} cert. / PEC`,
          sharePct: pct,
          tone: 'primary',
        };
      });

    const sortedProgs = Array.from(progMap.values()).sort(
      (a, b) => b.total - a.total,
    );
    const programRows: MetrikCrossFilterRow[] = sortedProgs
      .slice(0, 8)
      .map((item) => {
        const pct = Math.round((item.total / Math.max(1, progDenom)) * 100);
        return {
          id: item.id,
          label: item.id,
          primaryMetric: `${item.total} (${pct}%)`,
          secondaryLeft: item.facultad,
          secondaryRight: `${item.certOrPec} cert./PEC`,
          sharePct: pct,
          tone: 'info',
        };
      });

    const sedeRows: MetrikCrossFilterRow[] = Array.from(sedeMap.values())
      .sort((a, b) => b.total - a.total)
      .map((item) => {
        const pct = Math.round((item.total / Math.max(1, sedeDenom)) * 100);
        return {
          id: item.id,
          label: `Sede ${item.id}`,
          primaryMetric: `${item.total} (${pct}%)`,
          secondaryLeft: `${item.certOrPec} cert. / PEC`,
          sharePct: pct,
          tone: 'success',
        };
      });

    const topGpaRows: MetrikCrossFilterRow[] = analytics.topGpaStudents.map(
      (st, idx) => {
        const gpa = st.promedio || 0;
        const pct = Math.round((gpa / 5) * 100);
        return {
          id: st.id,
          label: `${idx + 1}. ${st.nombre}`,
          primaryMetric: gpa.toFixed(2),
          secondaryLeft: `${st.programa}${
            st.semestre ? ` · ${st.semestre}.º sem.` : ''
          }`,
          secondaryRight: st.sede,
          sharePct: pct,
          tone: 'warning',
        };
      },
    );

    return {
      facultyRows,
      programRows,
      totalProgramsCount: sortedProgs.length,
      sedeRows,
      topGpaRows,
    };
  }, [
    analytics.topGpaStudents,
    cohortParticipants,
    facFilter,
    progFilter,
    sedeFilter,
    stateFilter,
  ]);

  // Opciones únicas para los Select del padrón (garantizando valores no vacíos en Radix Select)
  const filterOptions = useMemo(() => {
    const facSet = new Set<string>();
    const progSet = new Set<string>();
    const sedeSet = new Set<string>();

    for (const p of cohortParticipants) {
      if (p.facultad && p.facultad.trim()) facSet.add(p.facultad);
      if (p.programa && p.programa.trim()) progSet.add(p.programa);
      if (p.sede && p.sede.trim()) sedeSet.add(p.sede);
    }

    if (facFilter !== 'all') facSet.add(facFilter);
    if (progFilter !== 'all') progSet.add(progFilter);
    if (sedeFilter !== 'all') sedeSet.add(sedeFilter);

    return {
      faculties: Array.from(facSet).sort(),
      programs: Array.from(progSet).sort(),
      sedes: Array.from(sedeSet).sort(),
    };
  }, [cohortParticipants, facFilter, progFilter, sedeFilter]);

  // Exportación dinámica a Excel bajo demanda (bundle-conditional)
  const handleExportExcel = useCallback(
    async (allCohorts = false) => {
      setExportingExcel(true);
      try {
        const XLSX = await import('xlsx');
        const wb = XLSX.utils.book_new();
        const exportAll = allCohorts || isAllCohorts;
        const sortedAsc = [...editions].sort(
          (a, b) => a.cohortNumber - b.cohortNumber,
        );

        if (exportAll) {
          const consolidatedRows = sortedAsc
            .flatMap((ed) =>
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
              })),
            )
            .map((row, idx) => ({ No: idx + 1, ...row }));
          const wsMaster = XLSX.utils.json_to_sheet(consolidatedRows);
          XLSX.utils.book_append_sheet(wb, wsMaster, 'Consolidado_Historico');
        }

        const targets = exportAll ? sortedAsc : [currentCohort];
        for (const ed of targets) {
          const sourceList =
            !exportAll && hasCrossFilters ? filteredParticipants : ed.participants;
          const rows = sourceList.map((p, idx) => ({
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
          const safeSheetName =
            ed.cohortLabel.replace(/[^a-zA-Z0-9 ]/g, '').slice(0, 28) || 'Cohorte';
          XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
        }

        const fileName = exportAll
          ? 'Escuela_de_Editores_Consolidado_2024_2026.xlsx'
          : `Escuela_de_Editores_${currentCohort.cohortLabel.replace(
              /\s+/g,
              '_',
            )}_${currentCohort.period}.xlsx`;
        const totalExportedRows = exportAll
          ? sortedAsc.reduce((acc, ed) => acc + ed.participants.length, 0)
          : (hasCrossFilters ? filteredParticipants : currentCohort.participants)
              .length;
        await downloadStyledInstitutionalWorkbook(wb, fileName, {
          reportTitle: exportAll
            ? 'Escuela de Editoras y Editores — Consolidado Histórico (2024–2026)'
            : `Escuela de Editoras y Editores — ${currentCohort.cohortLabel} (${currentCohort.period})`,
          subtitle:
            'Pasantía Editorial Científica (PEC — SI2) · Departamento de Publicaciones',
          includeBanner: true,
        });
        logExportDownload({
          moduleKey: 'editors_school',
          fileName,
          rowCount: totalExportedRows,
          exportFormat: 'xlsx',
          filterSummary: exportAll
            ? 'Consolidado histórico completo (2024–2026)'
            : `Cohorte: ${currentCohort.cohortLabel} (${currentCohort.period}) | Facultad: ${facFilter} | Programa: ${progFilter} | Sede: ${sedeFilter} | Estado: ${stateFilter}`,
        });
        toast.success(`Archivo Excel generado: ${fileName}`);
      } catch {
        toast.error('No fue posible generar el reporte Excel.');
      } finally {
        setExportingExcel(false);
      }
    },
    [
      currentCohort,
      editions,
      facFilter,
      filteredParticipants,
      hasCrossFilters,
      isAllCohorts,
      progFilter,
      sedeFilter,
      stateFilter,
    ],
  );

  const handleCreateCohort = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const num = Number(newCohortForm.cohortNumber) || nextCohortNum;
    const created: SchoolCohort = {
      id: `cohorte-${num}-${newCohortForm.period}-${Date.now().toString().slice(-4)}`,
      cohortNumber: num,
      cohortLabel: `${num}.ª Cohorte`,
      period: newCohortForm.period.trim(),
      year: Number(newCohortForm.year) || new Date().getFullYear(),
      title: `Escuela de Editoras y Editores — ${num}.ª Cohorte`,
      subtitle:
        'Donde el saber también se edita · Pasantía Editorial Científica (PEC — SI2)',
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
      description:
        'Nueva cohorte de formación editorial teórico-práctica articulada con el Programa Institucional de Semilleros SI2.',
      sessions: [],
      participants: [],
    };
    await persistEditions(
      [created, ...editions],
      `${created.cohortLabel} (${created.period}) creada exitosamente.`,
    );
    handleSelectCohort(created.id);
    setShowNewCohortModal(false);
  };

  const handleAddSession = async (e: FormEvent<HTMLFormElement>) => {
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
      `Sesión incorporada a la agenda de ${targetEditableCohort.cohortLabel}.`,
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

  const handleAddParticipant = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!targetEditableCohort || !newPartForm.nombre.trim()) return;
    const isProf = isGuestProfessor(newPartForm.rol);
    const gpa = newPartForm.promedio ? Number(newPartForm.promedio) : null;
    const created: SchoolParticipant = {
      id: `part-${Date.now()}`,
      documento: newPartForm.documento.trim(),
      nombre: newPartForm.nombre.trim(),
      correo: newPartForm.correo.trim().toLowerCase(),
      genero: newPartForm.genero,
      nivel: newPartForm.nivel,
      programa: newPartForm.programa.trim(),
      facultad: newPartForm.facultad.trim() || 'Interfacultades USB',
      sede: newPartForm.sede,
      semestre: newPartForm.semestre ? Number(newPartForm.semestre) : null,
      promedio: gpa !== null && !Number.isNaN(gpa) ? gpa : null,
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
    const nextParts = [created, ...(targetEditableCohort.participants || [])];
    const updated: SchoolCohort = {
      ...targetEditableCohort,
      participants: nextParts,
      officialEnrolledCount: isProf
        ? targetEditableCohort.officialEnrolledCount
        : targetEditableCohort.officialEnrolledCount + 1,
      guestProfessorsCount: isProf
        ? (targetEditableCohort.guestProfessorsCount || 0) + 1
        : targetEditableCohort.guestProfessorsCount,
      officialCertifiedCount: newPartForm.certificado
        ? targetEditableCohort.officialCertifiedCount + 1
        : targetEditableCohort.officialCertifiedCount,
      inPracticeCount:
        !isProf && newPartForm.enPasantia
          ? targetEditableCohort.inPracticeCount + 1
          : targetEditableCohort.inPracticeCount,
    };
    await persistEditions(
      editions.map((ed) => (ed.id === targetEditableCohort.id ? updated : ed)),
      `Participante registrado en ${targetEditableCohort.cohortLabel} y sincronizado en la nube.`,
    );
    setNewPartForm((prev) => ({
      ...prev,
      documento: '',
      nombre: '',
      correo: '',
    }));
    setShowAddParticipantModal(false);
  };

  // Chips de cohorte
  const cohortChipItems = useMemo<MetrikChipFilterItem<string>[]>(
    () => [
      {
        value: 'ALL',
        label: 'Histórico Completo (2024–2026)',
        count: globalTotals.enrolledStudents + globalTotals.guestProfessors,
        icon: <Layers aria-hidden="true" />,
      },
      ...editions.map((ed) => ({
        value: ed.id,
        label: `${ed.cohortLabel} · ${ed.period}`,
        count: ed.officialEnrolledCount + (ed.guestProfessorsCount || 0),
      })),
    ],
    [editions, globalTotals.enrolledStudents, globalTotals.guestProfessors],
  );

  // Chips rápidos de estado formativo
  const stateChipItems = useMemo<MetrikChipFilterItem<ParticipantStateFilter>[]>(
    () => [
      { value: 'all', label: 'Todos los estados', count: cohortParticipants.length },
      { value: 'certificado', label: 'Certificados' },
      { value: 'pasantia', label: 'En tránsito PEC' },
      { value: 'docente', label: 'Docentes invitados' },
    ],
    [cohortParticipants.length],
  );

  // 6 KPIs ejecutivos reactivos
  const kpiItems = useMemo<MetrikKpiItem[]>(() => {
    const pecTargetFilter: ParticipantStateFilter =
      !isAllCohorts && analytics.certifiedCount === 0 && analytics.inPracticeCount > 0
        ? 'pasantia'
        : 'certificado';

    return [
      {
        id: 'inscritos',
        label: isAllCohorts
          ? 'Total Inscritos'
          : `Inscritos ${currentCohort.cohortLabel}`,
        value: `${analytics.enrolledBase}${
          analytics.guestsCount > 0 ? ` + ${analytics.guestsCount}` : ''
        }`,
        hint: isAllCohorts
          ? `${analytics.enrolledBase} semilleros + ${analytics.guestsCount} docentes`
          : `Histórico ${editions.length} cohortes: ${globalTotals.enrolledStudents}`,
        icon: <Users aria-hidden="true" />,
        active: stateFilter === 'docente',
        onClick:
          analytics.guestsCount > 0
            ? () =>
                handleStateChange(stateFilter === 'docente' ? 'all' : 'docente')
            : undefined,
      },
      {
        id: 'certificados_pec',
        label: isAllCohorts
          ? 'Certificados + PEC'
          : analytics.inPracticeCount > 0
            ? 'Avance a PEC'
            : 'Certificados',
        value: isAllCohorts
          ? `${analytics.certifiedCount} + ${analytics.inPracticeCount}`
          : analytics.inPracticeCount > 0
            ? `${analytics.inPracticeCount} / ${analytics.enrolledBase}`
            : `${analytics.certifiedCount}`,
        hint: isAllCohorts
          ? `${analytics.certifiedCount} cert. · ${analytics.inPracticeCount} en PEC`
          : analytics.inPracticeCount > 0
            ? 'PEC feb.–may. 2027'
            : `${analytics.certRate}% de aprobación`,
        badge:
          !isAllCohorts && analytics.inPracticeCount > 0
            ? { text: 'PEC', tone: 'warning' }
            : { text: `${analytics.certRate}%`, tone: 'success' },
        icon: <Award aria-hidden="true" />,
        active: stateFilter === 'certificado' || stateFilter === 'pasantia',
        onClick: () =>
          handleStateChange(
            stateFilter === pecTargetFilter ? 'all' : pecTargetFilter,
          ),
      },
      {
        id: 'intensidad',
        label: isAllCohorts ? 'Intensidad Acumulada' : 'Intensidad Formativa',
        value: `${currentCohort.totalHours} h`,
        hint: `${currentCohort.theoreticalHours} h teóricas + ${currentCohort.practicalHours} h prácticas`,
        icon: <Clock aria-hidden="true" />,
        active: activeTab === 'agenda',
        onClick: () => handleTabChange('agenda'),
      },
      {
        id: 'diversidad',
        label: 'Diversidad Disciplinar',
        value: `${analytics.programData.length} Prog.`,
        hint: `${analytics.facultyData.length} facultades · ${
          analytics.sedeData.map((s) => s.name).join(' y ') || 'USB'
        }`,
        icon: <Building2 aria-hidden="true" />,
        active: activeTab === 'participantes',
        onClick: () => handleTabChange('participantes'),
      },
      {
        id: 'excelencia_docentes',
        label: analytics.avgGpa
          ? 'Promedio PPA Semilleros'
          : 'Cuerpo Docente USB',
        value: analytics.avgGpa
          ? `${analytics.avgGpa.toFixed(2)} / 5.0`
          : `${facultyTeam.length} Doc.`,
        hint: `${facultyTeam.length} formadores del Dpto. Publicaciones`,
        icon: <GraduationCap aria-hidden="true" />,
      },
      {
        id: 'incentivo_elite',
        label: 'Incentivo Semillero Élite',
        value: `${currentCohort.elitePoints} pts`,
        hint: '50 % puntaje Élite · Becas hasta 50 %',
        icon: <Sparkles aria-hidden="true" />,
        active: activeTab === 'brochure',
        onClick: () => handleTabChange('brochure'),
      },
    ];
  }, [
    activeTab,
    analytics.avgGpa,
    analytics.certRate,
    analytics.certifiedCount,
    analytics.enrolledBase,
    analytics.facultyData.length,
    analytics.guestsCount,
    analytics.inPracticeCount,
    analytics.programData.length,
    analytics.sedeData,
    currentCohort.cohortLabel,
    currentCohort.elitePoints,
    currentCohort.practicalHours,
    currentCohort.theoreticalHours,
    currentCohort.totalHours,
    editions.length,
    facultyTeam.length,
    globalTotals.enrolledStudents,
    handleStateChange,
    handleTabChange,
    isAllCohorts,
    stateFilter,
  ]);

  // Barra proporcional de trayectoria formativa
  const pathwaySegments = useMemo<MetrikSegmentItem[]>(() => {
    const remaining = Math.max(
      0,
      analytics.totalList -
        analytics.certifiedCount -
        analytics.inPracticeCount -
        analytics.guestsCount,
    );
    return [
      {
        id: 'certificados',
        label: 'Certificados otorgados',
        value: analytics.certifiedCount,
        tone: 'success',
        detail: `${analytics.certifiedCount} cert.`,
      },
      {
        id: 'pasantia',
        label: 'En tránsito Pasantía PEC',
        value: analytics.inPracticeCount,
        tone: 'warning',
        detail: `${analytics.inPracticeCount} en PEC`,
      },
      {
        id: 'docentes',
        label: 'Docentes invitados USB',
        value: analytics.guestsCount,
        tone: 'info',
        detail: `${analytics.guestsCount} doc.`,
      },
      {
        id: 'ciclo_base',
        label: 'Inscritos ciclo base',
        value: remaining,
        tone: 'neutral',
        detail: `${remaining} insc.`,
      },
    ];
  }, [
    analytics.certifiedCount,
    analytics.guestsCount,
    analytics.inPracticeCount,
    analytics.totalList,
  ]);

  // Filas y columnas de Trazabilidad Histórica Consolidada (<MetrikDataTable stackOnMobile />)
  const historicalRows = useMemo<HistoricalTraceRow[]>(() => {
    if (globalTotals.sortedAsc.length === 0) return [];
    const perCohort: HistoricalTraceRow[] = globalTotals.sortedAsc.map(
      (ed, idx) => ({
        id: ed.id,
        orderIndex: idx + 1,
        cohortLabel: ed.cohortLabel,
        period: ed.period,
        subtitle: ed.subtitle,
        officialEnrolledCount: ed.officialEnrolledCount || 0,
        guestProfessorsCount: ed.guestProfessorsCount || 0,
        officialCertifiedCount: ed.officialCertifiedCount || 0,
        inPracticeCount: ed.inPracticeCount || 0,
        status: ed.status,
      }),
    );

    const consolidatedRow: HistoricalTraceRow = {
      id: 'ALL',
      orderIndex: globalTotals.sortedAsc.length + 1,
      cohortLabel: 'Total Histórico Consolidado',
      period: '2024–2026',
      subtitle: `Consolidado acumulado de las ${globalTotals.sortedAsc.length} cohortes ejecutadas`,
      officialEnrolledCount: globalTotals.enrolledStudents,
      guestProfessorsCount: globalTotals.guestProfessors,
      officialCertifiedCount: globalTotals.certified,
      inPracticeCount: globalTotals.inPractice,
      status: isAllCohorts ? 'Vista activa' : 'Consolidado global',
      isTotalRow: true,
    };

    return [...perCohort, consolidatedRow];
  }, [
    globalTotals.certified,
    globalTotals.enrolledStudents,
    globalTotals.guestProfessors,
    globalTotals.inPractice,
    globalTotals.sortedAsc,
    isAllCohorts,
  ]);

  const historicalColumns = useMemo<ColumnDef<HistoricalTraceRow>[]>(
    () => [
      {
        id: 'cohorte',
        header: 'Cohorte / Periodo',
        accessorFn: (row) => row.orderIndex,
        cell: ({ row }) => {
          const item = row.original;
          const active = item.isTotalRow
            ? isAllCohorts
            : !isAllCohorts && item.id === currentCohort.id;
          return (
            <button
              type="button"
              onClick={() => handleSelectCohort(item.id)}
              className={cn(
                'group inline-flex items-center gap-2 text-left font-display font-semibold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm',
                active ? 'text-primary' : 'text-fg hover:text-primary',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'size-2 rounded-full shrink-0',
                  active ? 'bg-primary' : 'bg-border-strong group-hover:bg-primary/60',
                )}
              />
              <span>
                {item.cohortLabel}{' '}
                <span className="font-mono text-xs font-normal text-fg-muted">
                  ({item.period})
                </span>
              </span>
            </button>
          );
        },
      },
      {
        id: 'enfoque',
        header: 'Hito / Enfoque',
        accessorFn: (row) => row.subtitle,
        cell: ({ row }) => (
          <span className="text-xs sm:text-sm text-fg-muted line-clamp-2">
            {row.original.subtitle}
          </span>
        ),
      },
      {
        id: 'inscritos',
        header: 'Inscritos Oficiales',
        accessorFn: (row) => row.officialEnrolledCount,
        cell: ({ row }) => (
          <div className="sm:text-right font-mono font-semibold tabular-nums text-fg">
            {row.original.officialEnrolledCount}
          </div>
        ),
      },
      {
        id: 'docentes_invitados',
        header: 'Docentes Invitados',
        accessorFn: (row) => row.guestProfessorsCount,
        cell: ({ row }) => (
          <div className="sm:text-right font-mono tabular-nums text-info">
            {row.original.guestProfessorsCount > 0
              ? row.original.guestProfessorsCount
              : '—'}
          </div>
        ),
      },
      {
        id: 'certificados',
        header: 'Certificados',
        accessorFn: (row) => row.officialCertifiedCount,
        cell: ({ row }) => {
          const cert = row.original.officialCertifiedCount;
          const base = row.original.officialEnrolledCount;
          const pct = base > 0 ? Math.round((cert / base) * 100) : 0;
          return (
            <div className="sm:text-right font-mono font-semibold tabular-nums text-fg">
              {cert > 0
                ? row.original.isTotalRow
                  ? `${cert}`
                  : `${cert} (${pct}%)`
                : '—'}
            </div>
          );
        },
      },
      {
        id: 'transito_pec',
        header: 'En Tránsito PEC',
        accessorFn: (row) => row.inPracticeCount,
        cell: ({ row }) => (
          <div className="sm:text-right font-mono tabular-nums text-fg-muted">
            {row.original.inPracticeCount > 0
              ? `${row.original.inPracticeCount} (2027-I)`
              : '—'}
          </div>
        ),
      },
      {
        id: 'estado_seleccion',
        header: 'Estado / Acción',
        enableSorting: false,
        accessorFn: (row) => row.status,
        cell: ({ row }) => {
          const item = row.original;
          const active = item.isTotalRow
            ? isAllCohorts
            : !isAllCohorts && item.id === currentCohort.id;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-between sm:justify-end gap-2"
            >
              <Badge
                tone={
                  item.isTotalRow
                    ? 'primary'
                    : item.officialCertifiedCount > 0
                      ? 'success'
                      : 'warning'
                }
                size="sm"
              >
                {item.status}
              </Badge>
              <Button
                type="button"
                size="sm"
                variant={active ? 'secondary' : 'outline'}
                aria-pressed={active}
                onClick={() => handleSelectCohort(item.id)}
              >
                {active ? 'Activa' : 'Seleccionar'}
              </Button>
            </div>
          );
        },
      },
    ],
    [currentCohort.id, handleSelectCohort, isAllCohorts],
  );

  // Búsqueda diferida multicolumna para el padrón de Semilleros e Integrantes
  const participantSearchFn = useCallback(
    (row: SchoolParticipantWithCohort, q: string) =>
      row.nombre.toLowerCase().includes(q) ||
      (row.documento || '').toLowerCase().includes(q) ||
      (row.correo || '').toLowerCase().includes(q) ||
      (row.programa || '').toLowerCase().includes(q) ||
      (row.facultad || '').toLowerCase().includes(q) ||
      (row.cohortLabel || '').toLowerCase().includes(q) ||
      (row.cohortPeriod || '').toLowerCase().includes(q),
    [],
  );

  // Columnas del Registro Oficial de Semilleros/Integrantes (<MetrikDataTable stackOnMobile pageSize={15} />)
  const participantColumns = useMemo<ColumnDef<SchoolParticipantWithCohort>[]>(() => {
    const cols: ColumnDef<SchoolParticipantWithCohort>[] = [];

    if (isAllCohorts) {
      cols.push({
        id: 'cohorte',
        header: 'Cohorte',
        accessorFn: (row) => `${row.cohortLabel ?? ''} ${row.cohortPeriod ?? ''}`.trim(),
        cell: ({ row }) => (
          <Badge tone="primary" size="sm" className="tabular-nums">
            {row.original.cohortLabel} ({row.original.cohortPeriod})
          </Badge>
        ),
      });
    }

    cols.push(
      {
        id: 'integrante',
        header: 'Integrante',
        accessorFn: (row) => row.nombre,
        cell: ({ row }) => (
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => setSelectedParticipant(row.original)}
              className="text-left font-semibold text-fg hover:text-primary transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              {row.original.nombre}
            </button>
            <div className="text-xs text-fg-muted break-all sm:break-normal">
              {row.original.correo || '—'}
            </div>
          </div>
        ),
      },
      {
        id: 'documento',
        header: 'Documento',
        accessorFn: (row) => Number(row.documento.replace(/\D/g, '')) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-fg">
            {row.original.documento || '—'}
          </span>
        ),
      },
      {
        id: 'programa',
        header: 'Programa Académico',
        accessorFn: (row) => row.programa,
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="font-medium text-fg">{row.original.programa}</div>
            <div className="text-xs text-fg-muted">{row.original.facultad}</div>
          </div>
        ),
      },
      {
        id: 'sede_nivel',
        header: 'Sede / Rol',
        accessorFn: (row) => `${row.sede} ${row.rol}`,
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="font-medium text-fg">{row.original.sede}</div>
            <div className="text-xs text-fg-muted">{row.original.rol}</div>
          </div>
        ),
      },
      {
        id: 'semestre_ppa',
        header: 'Sem. / PPA',
        accessorFn: (row) =>
          typeof row.promedio === 'number' ? row.promedio : -1,
        cell: ({ row }) => {
          const sem = row.original.semestre;
          const gpa = row.original.promedio;
          return (
            <div className="sm:text-right tabular-nums text-xs">
              {sem || gpa ? (
                <span>
                  <span className="text-fg-muted">{sem ? `${sem}.º sem.` : '—'}</span>
                  {typeof gpa === 'number' ? (
                    <strong className="ml-1.5 font-mono font-semibold text-primary">
                      ({gpa.toFixed(2)})
                    </strong>
                  ) : null}
                </span>
              ) : (
                <span className="text-fg-subtle">—</span>
              )}
            </div>
          );
        },
      },
      {
        id: 'estado_oficial',
        header: 'Estado Oficial',
        accessorFn: (row) => row.estado,
        cell: ({ row }) => (
          <Badge tone={getParticipantBadgeTone(row.original)} size="sm" dot>
            {row.original.estado}
          </Badge>
        ),
      },
      {
        id: 'ficha',
        header: 'Ficha',
        enableSorting: false,
        cell: ({ row }) => (
          <div
            data-stack-full="true"
            className="w-full flex flex-wrap items-center justify-end gap-1.5"
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<Eye aria-hidden="true" />}
              onClick={() => setSelectedParticipant(row.original)}
            >
              Detalle
            </Button>
          </div>
        ),
      },
    );

    return cols;
  }, [isAllCohorts]);

  const activeSessions = useMemo(
    () =>
      currentCohort.sessions && currentCohort.sessions.length > 0
        ? currentCohort.sessions
        : editions[0]?.sessions || [],
    [currentCohort.sessions, editions],
  );

  const openParticipantById = useCallback(
    (participantId: string) => {
      const found = cohortParticipants.find((p) => p.id === participantId);
      if (found) {
        setSelectedParticipant(found);
      }
    },
    [cohortParticipants],
  );

  if (loadingSchool && editions.length === 0) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={6} rows={6} />
      </MetrikPageShell>
    );
  }

  if (errorSchool && editions.length === 0) {
    return (
      <MetrikPageShell>
        <MetrikErrorState
          title="No fue posible cargar la Escuela de Editoras y Editores"
          message={errorSchool}
          onRetry={() => void loadSchool(true)}
        />
      </MetrikPageShell>
    );
  }

  const activeFilterSummaryParts: string[] = [];
  if (!isAllCohorts) {
    activeFilterSummaryParts.push(
      `Cohorte: ${currentCohort.cohortLabel} (${currentCohort.period})`,
    );
  }
  if (facFilter !== 'all') activeFilterSummaryParts.push(`Área: ${facFilter}`);
  if (progFilter !== 'all') activeFilterSummaryParts.push(`Programa: ${progFilter}`);
  if (sedeFilter !== 'all') activeFilterSummaryParts.push(`Sede: ${sedeFilter}`);
  if (stateFilter !== 'all') {
    const stateLabel =
      stateFilter === 'certificado'
        ? 'Certificados'
        : stateFilter === 'pasantia'
          ? 'En tránsito PEC'
          : 'Docentes invitados';
    activeFilterSummaryParts.push(`Estado: ${stateLabel}`);
  }

  return (
    <MetrikPageShell>
      {/* ─── CABECERA EJECUTIVA METRI-K ─── */}
      <MetrikPageHeader
        eyebrow="PASANTÍA EDITORIAL CIENTÍFICA · PEC — SI2"
        badgeText={`${currentCohort.cohortLabel} · ${currentCohort.period}`}
        badgeTone={isAllCohorts ? 'primary' : 'info'}
        title="Escuela de Editoras y Editores"
        description={
          <span>
            «Donde el saber también se edita» · {currentCohort.datesLabel} · Intensidad:{' '}
            <strong className="font-semibold text-fg tabular-nums">
              {currentCohort.totalHours} h
            </strong>{' '}
            (<span className="tabular-nums">{currentCohort.theoreticalHours} h</span>{' '}
            teóricas +{' '}
            <span className="tabular-nums">{currentCohort.practicalHours} h</span>{' '}
            prácticas en revistas científicas USB ·{' '}
            <span className="tabular-nums">{currentCohort.elitePoints} pts</span>{' '}
            Semillero Élite) · Dirección Académica:{' '}
            <strong className="font-semibold text-fg">
              Jorge Armando Navarro Beltrán
            </strong>{' '}
            (<span className="tabular-nums">{facultyTeam.length}</span> docentes
            formadores USB).
          </span>
        }
        metadata={
          savingCloud ? (
            <span className="inline-flex items-center gap-1.5 text-info font-medium">
              <Spinner size="sm" />
              <span>Sincronizando nube...</span>
            </span>
          ) : undefined
        }
        actions={
          <>
            <MetrikShareViewButton
              title={`Escuela de Editores USB — ${currentCohort.cohortLabel}`}
              summaryText={`Corte analítico ${currentCohort.cohortLabel} (${currentCohort.period}) · ${filteredParticipants.length} integrantes registrados en SIGED Unisimón.`}
            />

            <Button
              type="button"
              variant={showHistoricalCompare ? 'secondary' : 'outline'}
              size="sm"
              aria-pressed={showHistoricalCompare}
              leftIcon={<TrendingUp aria-hidden="true" />}
              onClick={() => setShowHistoricalCompare((prev) => !prev)}
            >
              <span>Comparativo Histórico</span>
              <span className="font-mono text-[11px] tabular-nums opacity-75 ml-1">
                ({editions.length})
              </span>
            </Button>

            {currentCohort.brochureUrl ? (
              <Button
                asChild
                variant="outline"
                size="sm"
                leftIcon={<FileText aria-hidden="true" />}
              >
                <a
                  href={currentCohort.brochureUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Brochure PDF
                </a>
              </Button>
            ) : null}

            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={exportingExcel}
              leftIcon={<Download aria-hidden="true" />}
              onClick={() => void handleExportExcel(false)}
            >
              <span>Exportar Excel</span>
              <span className="font-mono text-[11px] tabular-nums opacity-75 ml-1">
                ({filteredParticipants.length})
              </span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Sincronizar con servidor"
              onClick={() => void loadSchool(true)}
              disabled={refreshingSchool}
            >
              <RefreshCw
                aria-hidden="true"
                className={cn('size-4', refreshingSchool && 'animate-spin')}
              />
            </Button>

            {canEdit ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Plus aria-hidden="true" />}
                onClick={() => {
                  setNewCohortForm((prev) => ({
                    ...prev,
                    cohortNumber: nextCohortNum,
                  }));
                  setShowNewCohortModal(true);
                }}
              >
                Nueva Cohorte
              </Button>
            ) : null}
          </>
        }
      />

      {statusBanner ? (
        <Alert tone="success">
          <AlertTitle>Sincronización completada</AlertTitle>
          <AlertDescription>{statusBanner}</AlertDescription>
        </Alert>
      ) : null}

      {errorSchool ? (
        <Alert tone="warning">
          <AlertTitle>Aviso de sincronización</AlertTitle>
          <AlertDescription>{errorSchool}</AlertDescription>
        </Alert>
      ) : null}

      {/* ─── FILTRO DE COHORTE EN UNA SOLA FILA DESLIZABLE ─── */}
      <MetrikChipFilterBar
        items={cohortChipItems}
        value={isAllCohorts ? 'ALL' : currentCohort.id}
        onChange={handleSelectCohort}
        ariaLabel="Seleccionar cohorte de la Escuela de Editores"
      />

      {/* ─── TRAZABILIDAD HISTÓRICA CONSOLIDADA (INTERACTIVA) ─── */}
      {showHistoricalCompare && historicalRows.length > 0 ? (
        <MetrikSectionCard
          eyebrow="TRAZABILIDAD MULTICOHORTE"
          title="Trazabilidad Histórica Consolidada (Cohortes 2024–2026)"
          description="Selecciona cualquier cohorte o el total acumulado para filtrar en vivo los KPIs, distribuciones analíticas y el registro oficial de integrantes."
          actions={
            !isAllCohorts ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleSelectCohort('ALL')}
              >
                Ver consolidado global
              </Button>
            ) : null
          }
        >
          <MetrikDataTable
            columns={historicalColumns}
            data={historicalRows}
            pageSize={10}
            hideToolbar={historicalRows.length <= 6}
            stackOnMobile
            resetKey={`hist-${editions.length}`}
            emptyTitle="Sin cohortes registradas"
            emptyDescription="Crea la primera cohorte para iniciar la trazabilidad histórica."
          />
        </MetrikSectionCard>
      ) : null}

      {/* ─── FRANJA EJECUTIVA REACTIVA DE 6 KPIs ─── */}
      <MetrikKpiStrip items={kpiItems} columns={6} />

      {/* ─── CINTA DE FILTROS ACTIVOS (1-CLIC RESET) ─── */}
      <MetrikActiveFilterBar
        visible={hasAnyActiveFilter}
        summary={
          <span>
            Filtro activo: <strong>{activeFilterSummaryParts.join(' · ')}</strong> —
            mostrando{' '}
            <strong className="font-mono tabular-nums">
              {filteredParticipants.length}
            </strong>{' '}
            de{' '}
            <strong className="font-mono tabular-nums">
              {cohortParticipants.length}
            </strong>{' '}
            integrantes.
          </span>
        }
        onReset={handleResetAllFilters}
        resetLabel="Restablecer vista global"
      />

      {/* ─── NAVEGACIÓN DE 4 PESTAÑAS CON SWIPE MÓVIL ─── */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => handleTabChange(v as SchoolTab)}
        className="w-full min-w-0 space-y-4 sm:space-y-6"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="metricas" className="gap-1.5">
            <TrendingUp className="size-4" aria-hidden="true" />
            <span>Métricas e Impacto</span>
          </TabsTrigger>
          <TabsTrigger value="agenda" className="gap-1.5">
            <Calendar className="size-4" aria-hidden="true" />
            <span>Agenda y Docentes</span>
            <Badge tone="neutral" size="sm" className="ml-0.5 tabular-nums">
              {facultyTeam.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="participantes" className="gap-1.5">
            <Users className="size-4" aria-hidden="true" />
            <span>Semilleros</span>
            <Badge tone="primary" size="sm" className="ml-0.5 tabular-nums">
              {filteredParticipants.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="brochure" className="gap-1.5">
            <BookOpen className="size-4" aria-hidden="true" />
            <span>Brochure & PEC (SI2)</span>
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {/* ================================================================ */}
        {/* PESTAÑA 1: MÉTRICAS E IMPACTO                                    */}
        {/* ================================================================ */}
        <TabsContent value="metricas" className="space-y-4 sm:space-y-6 min-w-0">
          {/* Fila 1: Conciliación Proporcional PEC + Composición Género/Nivel */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <MetrikSectionCard
              eyebrow="CONCILIACIÓN FORMATIVA"
              title={`Balance de Certificación y Pasantía PEC — ${
                isAllCohorts ? 'Histórico 2024–2026' : currentCohort.cohortLabel
              }`}
              description={`Proporción sobre ${analytics.totalList} integrantes visibles · ${analytics.completedSessions} de ${analytics.theoreticalSessionsTotal} sesiones teóricas ejecutadas.`}
            >
              <div className="space-y-4">
                <MetrikSegmentedBar
                  segments={pathwaySegments}
                  ariaLabel="Distribución proporcional por estado en la Escuela de Editores"
                />
                <Separator />
                <div className="space-y-2">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    Filtrar por estado de trayectoria
                  </div>
                  <MetrikChipFilterBar
                    items={stateChipItems}
                    value={stateFilter}
                    onChange={handleStateChange}
                    ariaLabel="Filtrar analítica por estado de integrante"
                  />
                </div>
              </div>
            </MetrikSectionCard>

            <MetrikSectionCard
              eyebrow="PERFIL DEMOGRÁFICO Y ACADÉMICO"
              title={`Composición por Género y Nivel (${
                isAllCohorts ? 'Histórico 2024–2026' : currentCohort.cohortLabel
              })`}
              description="Distribución porcentual de los integrantes según género reportado y nivel académico."
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center min-w-0">
                <div className="h-48 w-full min-w-0">
                  {analytics.genderData.length > 0 ? (
                    <ResponsiveContainer
                      width="100%"
                      height="100%"
                      minWidth={0}
                      initialDimension={INITIAL_CHART_DIM}
                    >
                      <PieChart>
                        <Pie
                          data={analytics.genderData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={42}
                          outerRadius={68}
                          paddingAngle={2}
                        >
                          {analytics.genderData.map((entry, idx) => (
                            <Cell
                              key={entry.name}
                              fill={
                                METRIK_CHART_COLORS.categorical[
                                  idx % METRIK_CHART_COLORS.categorical.length
                                ]
                              }
                            />
                          ))}
                        </Pie>
                        <RechartsTooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-fg-muted">
                      Sin registros para los filtros seleccionados
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 min-w-0">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    Desglose por nivel formativo
                  </div>
                  {analytics.levelData.map((l) => {
                    const pct = Math.round(
                      (l.value / Math.max(1, analytics.totalList)) * 100,
                    );
                    return (
                      <div
                        key={l.name}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border bg-bg/60 px-3 py-2 text-xs tabular-nums"
                      >
                        <span className="inline-flex items-center gap-1.5 font-medium text-fg min-w-0 truncate">
                          <GraduationCap
                            className="size-3.5 text-primary shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">{l.name}</span>
                        </span>
                        <span className="font-mono font-semibold text-fg shrink-0">
                          {l.value}{' '}
                          <span className="text-fg-subtle font-normal">({pct}%)</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </MetrikSectionCard>
          </div>

          {/* Fila 2: Gráficos Recharts (Evolución Multicohorte + Programas Académicos con YAxis width={112}) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <MetrikSectionCard
              eyebrow="SERIE MULTICOHORTE"
              title="Evolución de Participación y Certificación (2024–2026)"
              description="Comparativo entre cohortes: inscritos totales, certificados emitidos y semilleros en tránsito a pasantía PEC."
            >
              <div className="h-60 sm:h-72 w-full min-w-0">
                <ResponsiveContainer
                  width="100%"
                  height="100%"
                  minWidth={0}
                  initialDimension={INITIAL_CHART_DIM}
                >
                  <BarChart
                    data={globalTotals.historyChart}
                    margin={BAR_CHART_MARGIN}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={METRIK_CHART_COLORS.border}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="cohorte"
                      tick={METRIK_CHART_AXIS_TICK}
                      tickLine={false}
                      axisLine={AXIS_LINE_STYLE}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={METRIK_CHART_AXIS_TICK}
                      tickLine={false}
                      axisLine={false}
                      width={36}
                    />
                    <RechartsTooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                    <Legend />
                    <Bar
                      dataKey="inscritos"
                      name="Inscritos (+ Docentes)"
                      fill={METRIK_CHART_COLORS.blue}
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="certificados"
                      name="Certificados"
                      fill={METRIK_CHART_COLORS.teal}
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="enPasantiaPEC"
                      name="En Tránsito PEC"
                      fill={METRIK_CHART_COLORS.amber}
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </MetrikSectionCard>

            <MetrikSectionCard
              eyebrow="ALCANCE INTERDISCIPLINAR"
              title={`Top Programas Académicos — ${
                isAllCohorts ? 'Histórico 2024–2026' : currentCohort.cohortLabel
              }`}
              description={`Participación por programa (${analytics.programData.length} programas vinculados en el corte activo).`}
            >
              <div className="h-60 sm:h-72 w-full min-w-0">
                {analytics.programData.length > 0 ? (
                  <ResponsiveContainer
                    width="100%"
                    height="100%"
                    minWidth={0}
                    initialDimension={INITIAL_CHART_DIM}
                  >
                    <BarChart
                      data={analytics.programData.slice(0, 10)}
                      layout="vertical"
                      margin={HORIZONTAL_BAR_MARGIN}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={METRIK_CHART_COLORS.border}
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={METRIK_CHART_AXIS_TICK}
                        tickLine={false}
                        axisLine={AXIS_LINE_STYLE}
                      />
                      <YAxis
                        type="category"
                        dataKey="shortPrograma"
                        width={112}
                        tick={METRIK_CHART_AXIS_TICK}
                        tickLine={false}
                        axisLine={false}
                      />
                      <RechartsTooltip
                        contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                        labelFormatter={(label, payload) => {
                          const first = payload?.[0]?.payload as
                            | { programa?: string }
                            | undefined;
                          return first?.programa ?? label;
                        }}
                      />
                      <Legend />
                      <Bar
                        dataKey="participantes"
                        name="Integrantes"
                        fill={METRIK_CHART_COLORS.teal}
                        radius={[0, 6, 6, 0]}
                      />
                      <Bar
                        dataKey="aprobadosOPec"
                        name="Certificados / PEC"
                        fill={METRIK_CHART_COLORS.blue}
                        radius={[0, 6, 6, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-fg-muted">
                    No hay programas que coincidan con el filtro actual.
                  </div>
                )}
              </div>
            </MetrikSectionCard>
          </div>

          {/* Fila 3: Tarjetas Analíticas Interactivas de Cross-Filtering */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 min-w-0">
            <MetrikCrossFilterCard
              eyebrow="FILTRO CRUZADO · ÁREA"
              title="Facultad / Macro-Área"
              icon={<Building2 />}
              rows={crossFilterCards.facultyRows}
              selectedId={facFilter === 'all' ? null : facFilter}
              onSelect={handleToggleFac}
              footer={
                <div className="text-[11px] text-fg-muted">
                  Haz clic en un área para filtrar todos los KPIs y el padrón.
                </div>
              }
            />

            <MetrikCrossFilterCard
              eyebrow="FILTRO CRUZADO · PROGRAMA"
              title="Programa Académico"
              icon={<BookOpen />}
              rows={crossFilterCards.programRows}
              selectedId={progFilter === 'all' ? null : progFilter}
              onSelect={handleToggleProg}
              footer={
                crossFilterCards.totalProgramsCount > 8 ? (
                  <div className="text-[11px] text-fg-muted tabular-nums">
                    Mostrando top 8 de {crossFilterCards.totalProgramsCount}{' '}
                    programas activos.
                  </div>
                ) : (
                  <div className="text-[11px] text-fg-muted">
                    Selecciona un programa para aislar sus semilleros.
                  </div>
                )
              }
            />

            <MetrikCrossFilterCard
              eyebrow="FILTRO CRUZADO · SEDE"
              title="Cobertura por Sede USB"
              icon={<MapPin />}
              rows={crossFilterCards.sedeRows}
              selectedId={sedeFilter === 'all' ? null : sedeFilter}
              onSelect={handleToggleSede}
              footer={
                <div className="text-[11px] text-fg-muted">
                  Articulación multicampus Barranquilla y Cúcuta.
                </div>
              }
            />

            {crossFilterCards.topGpaRows.length > 0 ? (
              <MetrikCrossFilterCard
                eyebrow="EXCELENCIA SI2 · FICHA"
                title={`Top PPA (${
                  analytics.avgGpa ? `Media ${analytics.avgGpa.toFixed(2)}` : '5.00'
                })`}
                icon={<Award />}
                rows={crossFilterCards.topGpaRows}
                selectedId={selectedParticipant?.id ?? null}
                onSelect={openParticipantById}
                footer={
                  <div className="text-[11px] text-fg-muted">
                    Haz clic en un estudiante para abrir su ficha académica.
                  </div>
                }
              />
            ) : (
              <Card className="w-full max-w-full min-w-0 rounded-xl bg-surface">
                <CardContent className="p-4 space-y-2">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    EXCELENCIA SI2 · PPA
                  </div>
                  <div className="font-display text-sm font-semibold text-fg">
                    Promedio Académico Acumulado
                  </div>
                  <p className="text-xs text-fg-muted leading-relaxed">
                    El indicador de Promedio Ponderado Acumulado (PPA) se registra
                    oficialmente para los semilleros postulados desde la 3.ª Cohorte
                    SI2 (2026-2). Selecciona el Histórico Completo o la 3.ª Cohorte
                    para consultar el ranking.
                  </p>
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>

        {/* ================================================================ */}
        {/* PESTAÑA 2: AGENDA Y CUERPO DOCENTE                               */}
        {/* ================================================================ */}
        <TabsContent value="agenda" className="space-y-4 sm:space-y-6 min-w-0">
          <MetrikSectionCard
            eyebrow="PLAN DE ESTUDIOS TEÓRICO-PRÁCTICO"
            title="Cronograma Oficial (58 h: 14 sesiones teóricas + 30 h Pasantía PEC)"
            description="Frecuencia semanal todos los jueves de 3:30 a 5:30 p.m. (12 sesiones virtuales, 2 presenciales/híbridas y práctica supervisada en revistas científicas USB)."
            actions={
              canEdit ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus aria-hidden="true" />}
                  onClick={() => setShowAddSessionModal(true)}
                >
                  Agregar Sesión / Módulo
                </Button>
              ) : null
            }
          >
            {activeSessions.length === 0 ? (
              <EmptyState
                icon={<Calendar aria-hidden="true" />}
                title="Sin sesiones registradas en esta cohorte"
                description="Incorpora la primera sesión al cronograma formativo."
                action={
                  canEdit ? (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      leftIcon={<Plus aria-hidden="true" />}
                      onClick={() => setShowAddSessionModal(true)}
                    >
                      Agregar Sesión
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 min-w-0">
                {activeSessions.map((sess) => {
                  const isPec = (sess.hours || 2) >= 20;
                  const isPresential =
                    sess.modality === 'Presencial' || sess.modality === 'Híbrida';
                  return (
                    <Card
                      key={sess.id}
                      className={cn(
                        'w-full max-w-full min-w-0 rounded-xl border shadow-xs transition-colors duration-fast',
                        isPec
                          ? 'border-warning/50 bg-warning-soft/25'
                          : 'border-border bg-surface hover:bg-surface-muted/40',
                      )}
                    >
                      <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0">
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              tone={isPec ? 'warning' : 'primary'}
                              size="sm"
                              className="tabular-nums"
                            >
                              {isPec
                                ? `Pasantía PEC · ${sess.hours} h`
                                : `Sesión ${sess.number ?? '—'} · ${sess.hours} h`}
                            </Badge>

                            <span className="inline-flex items-center gap-1 text-xs font-medium text-fg-muted tabular-nums">
                              <Clock
                                className="size-3.5 text-fg-subtle shrink-0"
                                aria-hidden="true"
                              />
                              <span>
                                {sess.dateLabel} ({sess.time})
                              </span>
                            </span>

                            <Badge
                              tone={isPresential ? 'info' : 'neutral'}
                              size="sm"
                            >
                              <Video
                                className="size-3 mr-1 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{sess.modality}</span>
                            </Badge>
                          </div>

                          <h4 className="font-display text-sm sm:text-base font-semibold text-fg">
                            {sess.title}
                          </h4>

                          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                            <UserCheck
                              className="size-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Facilitador(a): {sess.speaker}</span>
                          </div>

                          {sess.topics ? (
                            <p className="text-xs text-fg-muted leading-relaxed">
                              {sess.topics}
                            </p>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <Badge
                            tone={
                              sess.status === 'Realizada'
                                ? 'success'
                                : sess.status === 'Cancelada'
                                  ? 'danger'
                                  : 'info'
                            }
                            size="sm"
                            dot
                          >
                            {sess.status}
                          </Badge>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </MetrikSectionCard>

          {/* Cuerpo Docente Oficial (conservando m.photoUrl intacto) */}
          <MetrikSectionCard
            eyebrow="EQUIPO FORMADOR UNISIMÓN"
            title={`Cuerpo Docente Oficial (${facultyTeam.length} profesionales del Departamento de Publicaciones)`}
            description="Editores ejecutivos de revistas científicas de la Universidad Simón Bolívar, comunicadores, ingenieros e investigadores categorizados por Minciencias."
          >
            {facultyTeam.length === 0 ? (
              <EmptyState
                icon={<Users aria-hidden="true" />}
                title="Equipo docente en actualización"
                description="No se encontraron perfiles docentes cargados."
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 min-w-0">
                {facultyTeam.map((m) => (
                  <Card
                    key={m.id}
                    className="w-full max-w-full min-w-0 rounded-xl border border-border bg-surface shadow-xs"
                  >
                    <CardContent className="p-4 flex items-start gap-3.5 min-w-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={m.photoUrl}
                        alt={m.name}
                        loading="lazy"
                        className="size-16 rounded-xl object-cover object-top border border-border shrink-0 bg-surface-muted"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="font-display text-sm font-semibold text-fg leading-snug">
                          {m.name}
                        </div>
                        <div className="text-xs font-semibold text-primary">
                          {m.role}
                        </div>
                        <div className="text-xs text-fg-muted italic">
                          {m.credentials}
                        </div>
                        {m.bio ? (
                          <p className="text-xs text-fg-muted line-clamp-2 pt-0.5">
                            {m.bio}
                          </p>
                        ) : null}
                        {m.modules.length > 0 ? (
                          <div className="flex flex-wrap gap-1 pt-1.5">
                            {m.modules.map((mod) => (
                              <Badge key={mod} tone="neutral" size="sm">
                                {mod}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </MetrikSectionCard>
        </TabsContent>

        {/* ================================================================ */}
        {/* PESTAÑA 3: SEMILLEROS, PARTICIPANTES Y CERTIFICACIÓN             */}
        {/* ================================================================ */}
        <TabsContent value="participantes" className="space-y-4 min-w-0">
          <MetrikSectionCard
            eyebrow="PADRÓN ACADÉMICO Y EDITORIAL"
            title={`Registro Oficial de Integrantes — ${currentCohort.cohortLabel} (${currentCohort.period})`}
            description={
              <span>
                Mostrando{' '}
                <strong className="font-mono font-semibold text-fg tabular-nums">
                  {filteredParticipants.length}
                </strong>{' '}
                de{' '}
                <span className="font-mono tabular-nums">
                  {cohortParticipants.length}
                </span>{' '}
                integrantes registrados en esta vista.
              </span>
            }
            actions={
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={exportingExcel}
                  leftIcon={<Download aria-hidden="true" />}
                  onClick={() => void handleExportExcel(false)}
                >
                  Exportar Excel
                </Button>
                {canEdit ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    leftIcon={<Plus aria-hidden="true" />}
                    onClick={() => setShowAddParticipantModal(true)}
                  >
                    Registrar Integrante
                  </Button>
                ) : null}
              </>
            }
          >
            <div className="space-y-4 min-w-0">
              {/* Selectores estructurados sincronizados con Cross-Filtering y URL */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 min-w-0">
                <div className="space-y-1 min-w-0">
                  <Label
                    htmlFor="filter-facultad"
                    className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle"
                  >
                    Facultad / Macro-área
                  </Label>
                  <Select value={facFilter} onValueChange={handleFacChange}>
                    <SelectTrigger id="filter-facultad" aria-label="Filtrar por facultad">
                      <SelectValue placeholder="Todas las áreas" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">
                        Todas las áreas ({filterOptions.faculties.length})
                      </SelectItem>
                      {filterOptions.faculties.map((f) => (
                        <SelectItem key={f} value={f}>
                          {f}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label
                    htmlFor="filter-programa"
                    className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle"
                  >
                    Programa Académico
                  </Label>
                  <Select value={progFilter} onValueChange={handleProgChange}>
                    <SelectTrigger id="filter-programa" aria-label="Filtrar por programa">
                      <SelectValue placeholder="Todos los programas" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">
                        Todos los programas ({filterOptions.programs.length})
                      </SelectItem>
                      {filterOptions.programs.map((p) => (
                        <SelectItem key={p} value={p}>
                          {p}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label
                    htmlFor="filter-sede"
                    className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle"
                  >
                    Sede Institucional
                  </Label>
                  <Select value={sedeFilter} onValueChange={handleSedeChange}>
                    <SelectTrigger id="filter-sede" aria-label="Filtrar por sede">
                      <SelectValue placeholder="Todas las sedes" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las sedes</SelectItem>
                      {filterOptions.sedes.map((s) => (
                        <SelectItem key={s} value={s}>
                          Sede {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label
                    htmlFor="filter-estado"
                    className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle"
                  >
                    Estado Formativo
                  </Label>
                  <Select
                    value={stateFilter}
                    onValueChange={(v) => handleStateChange(v as ParticipantStateFilter)}
                  >
                    <SelectTrigger id="filter-estado" aria-label="Filtrar por estado">
                      <SelectValue placeholder="Todos los estados" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos los estados</SelectItem>
                      <SelectItem value="certificado">Certificados</SelectItem>
                      <SelectItem value="pasantia">En tránsito PEC</SelectItem>
                      <SelectItem value="docente">Docentes invitados</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <MetrikDataTable
                columns={participantColumns}
                data={filteredParticipants}
                pageSize={15}
                stackOnMobile
                resetKey={`${currentCohort.id}::${facFilter}::${progFilter}::${sedeFilter}::${stateFilter}`}
                searchFn={participantSearchFn}
                searchPlaceholder="Buscar por nombre, documento, correo o programa..."
                searchAriaLabel="Buscar integrante en el padrón oficial"
                onClearFilters={hasCrossFilters ? handleResetCrossFilters : undefined}
                clearFiltersLabel="Restablecer filtros del padrón"
                emptyTitle="No se encontraron integrantes con estos criterios"
                emptyDescription="Prueba ajustando la búsqueda o limpia los filtros activos de facultad, programa, sede o estado."
              />
            </div>
          </MetrikSectionCard>
        </TabsContent>

        {/* ================================================================ */}
        {/* PESTAÑA 4: BROCHURE OFICIAL Y LINEAMIENTO PEC (SI2)              */}
        {/* ================================================================ */}
        <TabsContent value="brochure" className="min-w-0">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 min-w-0">
            {/* Tarjeta Portada Oficial Brochure (conservando currentCohort.coverUrl intacto) */}
            <div className="lg:col-span-5 min-w-0">
              <MetrikSectionCard
                eyebrow="DOCUMENTO OFICIAL"
                title="Brochure Oficial — Escuela de Editoras y Editores"
                description="Objetivos de aprendizaje, cronograma detallado, perfiles docentes y código QR de postulación."
              >
                <div className="space-y-4">
                  {currentCohort.coverUrl ? (
                    <div className="overflow-hidden rounded-xl border border-border bg-surface-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={currentCohort.coverUrl}
                        alt="Portada Brochure Escuela de Editores"
                        className="w-full h-auto block"
                      />
                    </div>
                  ) : null}

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    {currentCohort.brochureUrl ? (
                      <Button
                        asChild
                        variant="primary"
                        className="flex-1"
                        leftIcon={<ExternalLink aria-hidden="true" />}
                      >
                        <a
                          href={currentCohort.brochureUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Abrir Brochure PDF (12 páginas)
                        </a>
                      </Button>
                    ) : null}

                    <MetrikNativeShareButton
                      title="Brochure Oficial — Escuela de Editoras y Editores USB"
                      text="Escuela de Editoras y Editores Científicos · Pasantía Editorial Científica (PEC — SI2), Universidad Simón Bolívar. Intensidad: 58 horas."
                      url={
                        typeof window !== 'undefined' && currentCohort.brochureUrl
                          ? new URL(
                              currentCohort.brochureUrl,
                              window.location.origin,
                            ).toString()
                          : undefined
                      }
                      label="Compartir"
                    />
                  </div>
                </div>
              </MetrikSectionCard>
            </div>

            {/* Articulación PEC — SI2 y Modelo Pedagógico Integral */}
            <div className="lg:col-span-7 space-y-4 sm:space-y-6 min-w-0">
              <MetrikSectionCard
                eyebrow="ARTICULACIÓN VICERRECTORÍA · DEFI"
                title="Programa Institucional de Semilleros (SI2) — Pasantía Editorial Científica (PEC)"
                description="Operación conjunta con la Vicerrectoría de Investigación, Extensión e Innovación y el Departamento de Formación para la Investigación (DEFI)."
              >
                <ul className="space-y-3 text-sm text-fg">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="size-4 text-primary shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="text-fg-muted leading-relaxed">
                      <strong className="text-fg font-semibold">
                        Público objetivo:
                      </strong>{' '}
                      Estudiantes de pregrado entre 4.º y 7.º semestre certificados como
                      semilleros en categoría <em>Amateur</em> (cupo selectivo de 15
                      estudiantes por semestre).
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="size-4 text-primary shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="text-fg-muted leading-relaxed">
                      <strong className="text-fg font-semibold">
                        Componente teórico (28 horas):
                      </strong>{' '}
                      14 sesiones semanales sobre escritura IMRyD, gestión editorial,
                      normas APA/IEEE, ética (COPE/ICMJE), inteligencia artificial, XML
                      JATS, OJS, bibliometría, bases de datos y modelo Minciencias 2024.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="size-4 text-primary shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="text-fg-muted leading-relaxed">
                      <strong className="text-fg font-semibold">
                        Componente práctico (30 horas):
                      </strong>{' '}
                      Vinculación supervisada durante un semestre en las revistas
                      científicas y académicas de la Universidad Simón Bolívar.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="size-4 text-primary shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="text-fg-muted leading-relaxed">
                      <strong className="text-fg font-semibold">
                        Reconocimiento e incentivos:
                      </strong>{' '}
                      Constancia como <em>Gestor(a) de Procesos Editoriales</em> y{' '}
                      <strong className="text-fg font-semibold tabular-nums">
                        30 puntos directos
                      </strong>{' '}
                      para optar a la categoría{' '}
                      <em>Semillero de Investigación Élite</em> (habilitando becas de
                      entre 20 % y 50 % según PPA).
                    </span>
                  </li>
                </ul>
              </MetrikSectionCard>

              <MetrikSectionCard
                eyebrow="COMPETENCIAS EDITORIALES"
                title="Modelo Pedagógico Integral"
                description="Ejes formativos transversales del currículo de formación editorial científica."
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
                  <Card className="rounded-xl border border-border bg-bg/60 shadow-xs">
                    <CardContent className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Badge tone="primary" size="sm">
                          Dimensión Ética
                        </Badge>
                        <Target
                          className="size-4 text-primary shrink-0"
                          aria-hidden="true"
                        />
                      </div>
                      <h4 className="font-display text-sm font-semibold text-fg">
                        Saber Ser
                      </h4>
                      <p className="text-xs text-fg-muted leading-relaxed">
                        Compromiso ético con la integridad científica, inclusión,
                        justicia epistémica, reflexión crítica ante la IA y ciencia
                        abierta.
                      </p>
                    </CardContent>
                  </Card>

                  <Card className="rounded-xl border border-border bg-bg/60 shadow-xs">
                    <CardContent className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Badge tone="info" size="sm">
                          Dimensión Conceptual
                        </Badge>
                        <BookOpen
                          className="size-4 text-info shrink-0"
                          aria-hidden="true"
                        />
                      </div>
                      <h4 className="font-display text-sm font-semibold text-fg">
                        Saber Conocer
                      </h4>
                      <p className="text-xs text-fg-muted leading-relaxed">
                        Fundamentos de edición científica, códigos COPE/ICMJE/DOAJ,
                        tipologías de revistas, indexación internacional y métricas.
                      </p>
                    </CardContent>
                  </Card>

                  <Card className="rounded-xl border border-border bg-bg/60 shadow-xs">
                    <CardContent className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Badge tone="warning" size="sm">
                          Dimensión Aplicada
                        </Badge>
                        <Sparkles
                          className="size-4 text-fg-muted shrink-0"
                          aria-hidden="true"
                        />
                      </div>
                      <h4 className="font-display text-sm font-semibold text-fg">
                        Saber Hacer
                      </h4>
                      <p className="text-xs text-fg-muted leading-relaxed">
                        Revisión editorial de manuscritos reales, administración de OJS,
                        corrección de estilo, marcación XML JATS y simulación de comité
                        editorial.
                      </p>
                    </CardContent>
                  </Card>
                </div>
              </MetrikSectionCard>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* ================================================================ */}
      {/* SHEET DETALLE DE INTEGRANTE / SEMILLERO                          */}
      {/* ================================================================ */}
      <MetrikResponsiveSheet
        open={Boolean(selectedParticipant)}
        onOpenChange={(open) => {
          if (!open) setSelectedParticipant(null);
        }}
        eyebrow={
          selectedParticipant
            ? `${selectedParticipant.cohortLabel || currentCohort.cohortLabel} · ${
                selectedParticipant.cohortPeriod || currentCohort.period
              }`
            : 'FICHA DE INTEGRANTE'
        }
        title={selectedParticipant?.nombre ?? 'Detalle de integrante'}
        description={
          selectedParticipant
            ? `${selectedParticipant.rol} · ${selectedParticipant.programa}`
            : undefined
        }
        footer={
          selectedParticipant ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <MetrikNativeShareButton
                title={`Ficha Semillero PEC — ${selectedParticipant.nombre}`}
                text={`${selectedParticipant.nombre} · ${selectedParticipant.programa} (${selectedParticipant.facultad}, Sede ${selectedParticipant.sede}) · ${selectedParticipant.cohortLabel || currentCohort.cohortLabel} · Estado: ${selectedParticipant.estado}.`}
                label="Compartir ficha"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedParticipant(null)}
              >
                Cerrar
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedParticipant ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={getParticipantBadgeTone(selectedParticipant)} dot>
                {selectedParticipant.estado}
              </Badge>
              {typeof selectedParticipant.promedio === 'number' ? (
                <Badge tone="primary" className="font-mono tabular-nums">
                  PPA {selectedParticipant.promedio.toFixed(2)} / 5.00
                </Badge>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-1">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Documento
                </div>
                <div className="font-mono font-semibold text-fg tabular-nums">
                  {selectedParticipant.documento || '—'}
                </div>
              </div>

              <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-1">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Correo Institucional
                </div>
                <div className="font-medium text-fg break-all">
                  {selectedParticipant.correo || '—'}
                </div>
              </div>

              <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-1">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Facultad / Macro-Área
                </div>
                <div className="font-medium text-fg">
                  {selectedParticipant.facultad}
                </div>
              </div>

              <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-1">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Programa Académico
                </div>
                <div className="font-medium text-fg">
                  {selectedParticipant.programa}
                </div>
              </div>

              <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-1">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Sede / Nivel
                </div>
                <div className="font-medium text-fg">
                  Sede {selectedParticipant.sede} · {selectedParticipant.nivel}
                </div>
              </div>

              <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-1">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Semestre / Género
                </div>
                <div className="font-medium text-fg tabular-nums">
                  {selectedParticipant.semestre
                    ? `${selectedParticipant.semestre}.º semestre`
                    : 'Nivel docente / egresado'}{' '}
                  · {selectedParticipant.genero || 'No especificado'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  handleProgChange(selectedParticipant.programa);
                  setSelectedParticipant(null);
                }}
              >
                Filtrar programa ({selectedParticipant.programa})
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  handleFacChange(selectedParticipant.facultad);
                  setSelectedParticipant(null);
                }}
              >
                Filtrar facultad
              </Button>
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* ================================================================ */}
      {/* SHEET 1: CREAR NUEVA COHORTE                                     */}
      {/* ================================================================ */}
      <MetrikResponsiveSheet
        open={showNewCohortModal}
        onOpenChange={setShowNewCohortModal}
        eyebrow="GESTIÓN DE COHORTES"
        title="Crear Nueva Cohorte — Escuela de Editores"
        description="Configura el número consecutivo, periodo académico, fechas y horario de la nueva cohorte formativa."
      >
        <form onSubmit={handleCreateCohort} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="new-cohort-num" required>
                N.º de Cohorte
              </Label>
              <Input
                id="new-cohort-num"
                type="number"
                min={1}
                required
                value={newCohortForm.cohortNumber}
                onChange={(e) =>
                  setNewCohortForm({
                    ...newCohortForm,
                    cohortNumber: Number(e.target.value),
                  })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-cohort-period" required>
                Periodo Académico
              </Label>
              <Input
                id="new-cohort-period"
                required
                placeholder="2027-2"
                value={newCohortForm.period}
                onChange={(e) =>
                  setNewCohortForm({ ...newCohortForm, period: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-cohort-year" required>
                Año
              </Label>
              <Input
                id="new-cohort-year"
                type="number"
                required
                value={newCohortForm.year}
                onChange={(e) =>
                  setNewCohortForm({
                    ...newCohortForm,
                    year: Number(e.target.value),
                  })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-cohort-status">Estado inicial</Label>
              <Select
                value={newCohortForm.status}
                onValueChange={(v) =>
                  setNewCohortForm({ ...newCohortForm, status: v })
                }
              >
                <SelectTrigger id="new-cohort-status">
                  <SelectValue placeholder="Selecciona estado" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="En planeación">En planeación</SelectItem>
                  <SelectItem value="Convocatoria abierta">
                    Convocatoria abierta
                  </SelectItem>
                  <SelectItem value="En curso">En curso</SelectItem>
                  <SelectItem value="Finalizada">Finalizada</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="new-cohort-dates">Fechas de ejecución</Label>
            <Input
              id="new-cohort-dates"
              value={newCohortForm.datesLabel}
              onChange={(e) =>
                setNewCohortForm({ ...newCohortForm, datesLabel: e.target.value })
              }
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="new-cohort-schedule">Horario oficial</Label>
            <Input
              id="new-cohort-schedule"
              value={newCohortForm.scheduleLabel}
              onChange={(e) =>
                setNewCohortForm({
                  ...newCohortForm,
                  scheduleLabel: e.target.value,
                })
              }
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="new-cohort-modality">Modalidad e intensidad</Label>
            <Input
              id="new-cohort-modality"
              value={newCohortForm.modality}
              onChange={(e) =>
                setNewCohortForm({ ...newCohortForm, modality: e.target.value })
              }
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowNewCohortModal(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={savingCloud}>
              Crear Cohorte
            </Button>
          </div>
        </form>
      </MetrikResponsiveSheet>

      {/* ================================================================ */}
      {/* SHEET 2: AGREGAR SESIÓN / MÓDULO                                 */}
      {/* ================================================================ */}
      <MetrikResponsiveSheet
        open={showAddSessionModal}
        onOpenChange={setShowAddSessionModal}
        eyebrow={`AGENDA · ${targetEditableCohort?.cohortLabel ?? 'COHORTE ACTIVA'}`}
        title="Agregar Sesión o Módulo"
        description={
          targetEditableCohort
            ? `Incorpora una nueva sesión al plan de estudios de ${targetEditableCohort.cohortLabel} (${targetEditableCohort.period}).`
            : 'Registra una sesión en el cronograma formativo.'
        }
      >
        <form onSubmit={handleAddSession} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="sess-title" required>
              Título de la sesión
            </Label>
            <Input
              id="sess-title"
              required
              placeholder="Ej: Simulación de Comité Editorial"
              value={newSessionForm.title}
              onChange={(e) =>
                setNewSessionForm({ ...newSessionForm, title: e.target.value })
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="sess-speaker">Facilitador(a)</Label>
              <Input
                id="sess-speaker"
                placeholder="Equipo Editorial Unisimón"
                value={newSessionForm.speaker}
                onChange={(e) =>
                  setNewSessionForm({ ...newSessionForm, speaker: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sess-date">Fecha</Label>
              <Input
                id="sess-date"
                type="date"
                value={newSessionForm.date}
                onChange={(e) =>
                  setNewSessionForm({ ...newSessionForm, date: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sess-time">Horario</Label>
              <Input
                id="sess-time"
                value={newSessionForm.time}
                onChange={(e) =>
                  setNewSessionForm({ ...newSessionForm, time: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sess-hours">Intensidad (horas)</Label>
              <Input
                id="sess-hours"
                type="number"
                min={1}
                value={newSessionForm.hours}
                onChange={(e) =>
                  setNewSessionForm({ ...newSessionForm, hours: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sess-modality">Modalidad</Label>
              <Select
                value={newSessionForm.modality}
                onValueChange={(v) =>
                  setNewSessionForm({ ...newSessionForm, modality: v })
                }
              >
                <SelectTrigger id="sess-modality">
                  <SelectValue placeholder="Modalidad" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Virtual">Virtual</SelectItem>
                  <SelectItem value="Presencial">Presencial</SelectItem>
                  <SelectItem value="Híbrida">Híbrida</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sess-status">Estado</Label>
              <Select
                value={newSessionForm.status}
                onValueChange={(v) =>
                  setNewSessionForm({ ...newSessionForm, status: v })
                }
              >
                <SelectTrigger id="sess-status">
                  <SelectValue placeholder="Estado" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Programada">Programada</SelectItem>
                  <SelectItem value="Realizada">Realizada</SelectItem>
                  <SelectItem value="Cancelada">Cancelada</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sess-topics">Contenidos abordados</Label>
            <Textarea
              id="sess-topics"
              rows={3}
              placeholder="Temáticas centrales y resultados esperados de la sesión..."
              value={newSessionForm.topics}
              onChange={(e) =>
                setNewSessionForm({ ...newSessionForm, topics: e.target.value })
              }
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAddSessionModal(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={savingCloud}>
              Guardar Sesión
            </Button>
          </div>
        </form>
      </MetrikResponsiveSheet>

      {/* ================================================================ */}
      {/* SHEET 3: REGISTRAR INTEGRANTE                                    */}
      {/* ================================================================ */}
      <MetrikResponsiveSheet
        open={showAddParticipantModal}
        onOpenChange={setShowAddParticipantModal}
        desktopClassName="sm:max-w-xl"
        eyebrow={`PADRÓN OFICIAL · ${targetEditableCohort?.cohortLabel ?? 'COHORTE ACTIVA'}`}
        title="Registrar Integrante"
        description={
          targetEditableCohort
            ? `Inscribe un nuevo semillero o docente invitado en ${targetEditableCohort.cohortLabel} (${targetEditableCohort.period}).`
            : 'Registra un integrante en la cohorte activa.'
        }
      >
        <form onSubmit={handleAddParticipant} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="part-nombre" required>
                Nombre completo
              </Label>
              <Input
                id="part-nombre"
                required
                placeholder="Nombres y apellidos completos"
                value={newPartForm.nombre}
                onChange={(e) =>
                  setNewPartForm({ ...newPartForm, nombre: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-documento">Documento de identidad</Label>
              <Input
                id="part-documento"
                placeholder="Número de identificación"
                value={newPartForm.documento}
                onChange={(e) =>
                  setNewPartForm({ ...newPartForm, documento: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-correo">Correo institucional</Label>
              <Input
                id="part-correo"
                type="email"
                placeholder="usuario@unisimon.edu.co"
                value={newPartForm.correo}
                onChange={(e) =>
                  setNewPartForm({ ...newPartForm, correo: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-rol">Rol en la Escuela</Label>
              <Select
                value={newPartForm.rol}
                onValueChange={(v) => setNewPartForm({ ...newPartForm, rol: v })}
              >
                <SelectTrigger id="part-rol">
                  <SelectValue placeholder="Selecciona rol" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Semillero SI2 (Amateur)">
                    Semillero SI2 (Amateur)
                  </SelectItem>
                  <SelectItem value="Profesor(a) Invitado(a)">
                    Profesor(a) Invitado(a)
                  </SelectItem>
                  <SelectItem value="Semillero / Estudiante">
                    Semillero / Estudiante
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-genero">Género</Label>
              <Select
                value={newPartForm.genero}
                onValueChange={(v) =>
                  setNewPartForm({ ...newPartForm, genero: v })
                }
              >
                <SelectTrigger id="part-genero">
                  <SelectValue placeholder="Género" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Femenino">Femenino</SelectItem>
                  <SelectItem value="Masculino">Masculino</SelectItem>
                  <SelectItem value="Otro / No especificado">
                    Otro / No especificado
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-facultad">Facultad / Macro-área</Label>
              <Input
                id="part-facultad"
                value={newPartForm.facultad}
                onChange={(e) =>
                  setNewPartForm({ ...newPartForm, facultad: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-programa">Programa académico</Label>
              <Input
                id="part-programa"
                value={newPartForm.programa}
                onChange={(e) =>
                  setNewPartForm({ ...newPartForm, programa: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-sede">Sede institucional</Label>
              <Select
                value={newPartForm.sede}
                onValueChange={(v) => setNewPartForm({ ...newPartForm, sede: v })}
              >
                <SelectTrigger id="part-sede">
                  <SelectValue placeholder="Sede" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Barranquilla">Barranquilla</SelectItem>
                  <SelectItem value="Cúcuta">Cúcuta</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-nivel">Nivel académico</Label>
              <Select
                value={newPartForm.nivel}
                onValueChange={(v) => setNewPartForm({ ...newPartForm, nivel: v })}
              >
                <SelectTrigger id="part-nivel">
                  <SelectValue placeholder="Nivel" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Pregrado">Pregrado</SelectItem>
                  <SelectItem value="Posgrado">Posgrado</SelectItem>
                  <SelectItem value="Docente">Docente</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-semestre">Semestre actual</Label>
              <Input
                id="part-semestre"
                type="number"
                min={1}
                max={12}
                value={newPartForm.semestre}
                onChange={(e) =>
                  setNewPartForm({ ...newPartForm, semestre: e.target.value })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-promedio">Promedio acumulado (PPA)</Label>
              <Input
                id="part-promedio"
                type="number"
                step="0.01"
                min={0}
                max={5}
                placeholder="4.45"
                value={newPartForm.promedio}
                onChange={(e) =>
                  setNewPartForm({ ...newPartForm, promedio: e.target.value })
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-border bg-bg/60 p-3.5">
            <div className="flex items-center gap-2.5">
              <Checkbox
                id="part-pasantia"
                checked={newPartForm.enPasantia}
                onCheckedChange={(checked) =>
                  setNewPartForm({
                    ...newPartForm,
                    enPasantia: checked === true,
                  })
                }
              />
              <Label
                htmlFor="part-pasantia"
                className="text-xs font-medium text-fg cursor-pointer"
              >
                En tránsito a Pasantía PEC
              </Label>
            </div>

            <div className="flex items-center gap-2.5">
              <Checkbox
                id="part-certificado"
                checked={newPartForm.certificado}
                onCheckedChange={(checked) =>
                  setNewPartForm({
                    ...newPartForm,
                    certificado: checked === true,
                  })
                }
              />
              <Label
                htmlFor="part-certificado"
                className="text-xs font-medium text-fg cursor-pointer"
              >
                Certificado oficial otorgado
              </Label>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAddParticipantModal(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={savingCloud}>
              Guardar Integrante
            </Button>
          </div>
        </form>
      </MetrikResponsiveSheet>
    </MetrikPageShell>
  );
}
