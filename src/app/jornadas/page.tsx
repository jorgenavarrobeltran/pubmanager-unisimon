'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type FormEvent,
  type ChangeEvent,
} from 'react';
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
  Presentation,
  Plus,
  Download,
  Upload,
  Award,
  Users,
  Calendar,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Star,
  Sparkles,
  Building2,
  MapPin,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  ExternalLink,
  TrendingUp,
  Lightbulb,
  Mic,
  Eye,
  Loader2,
  MessageSquare,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  OFFICIAL_UNISIMON_FACULTIES,
  TRANSVERSAL_INSTITUTIONAL_UNITS,
  normalizeUnisimonFaculty,
} from '@/lib/unisimonFaculties';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import type {
  JornadaEdition,
  JornadaSession,
  JornadaParticipant,
  SurveyMetricItem,
} from '@/lib/jornadasExcelTools';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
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
  MetrikSearchInput,
  MetrikSectionCard,
  MetrikSegmentedBar,
  MetrikShareViewButton,
  METRIK_CHART_AXIS_TICK,
  METRIK_CHART_COLORS,
  METRIK_CHART_TOOLTIP_STYLE,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsTrigger,
  Textarea,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikKpiItem,
  type MetrikCrossFilterRow,
} from '@/components/ui/metrik-patterns';

const ALLOWED_TABS = ['metricas', 'agenda', 'participantes', 'encuesta', 'archivos'] as const;
type JornadaTab = (typeof ALLOWED_TABS)[number];

const ALLOWED_CERT_FILTERS = ['all', 'si', 'no'] as const;
type CertFilter = (typeof ALLOWED_CERT_FILTERS)[number];

const EDITION_STATUS_OPTIONS: readonly JornadaEdition['status'][] = [
  'En planeación',
  'Inscripciones abiertas',
  'En curso',
  'Finalizada',
];

const SESSION_TYPE_OPTIONS: readonly { value: JornadaSession['type']; label: string }[] = [
  { value: 'ponencia', label: 'Ponencia / Conferencia' },
  { value: 'taller', label: 'Taller práctico' },
  { value: 'panel', label: 'Panel / Conversatorio' },
  { value: 'apertura', label: 'Apertura / Bloque institucional' },
];

const shortFac = (f: string): string =>
  normalizeUnisimonFaculty(f, '', { allowTransversal: true, fallback: f || 'Sin especificar' });

const truncateAxisLabel = (value: string): string => {
  const clean = String(value ?? '').trim();
  return clean.length > 15 ? `${clean.slice(0, 14)}…` : clean;
};

function getEditionStatusTone(status: JornadaEdition['status']): MetrikBadgeTone {
  switch (status) {
    case 'Finalizada':
      return 'success';
    case 'En curso':
      return 'primary';
    case 'Inscripciones abiertas':
      return 'info';
    default:
      return 'warning';
  }
}

export default function JornadasCapacitacionPage() {
  const { isReadOnly } = useAuth();
  const canEdit = !isReadOnly('jornadas');

  const [editions, setEditions] = useState<JornadaEdition[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // URL-synchronized view & cross-filter states
  const [selectedEditionId, setSelectedEditionId] = useState<string>(() =>
    readInitialUrlParam('ed', ''),
  );
  const [activeTab, setActiveTab] = useState<JornadaTab>(() =>
    readInitialUrlParam('tab', 'metricas', ALLOWED_TABS),
  );
  const [facFilter, setFacFilter] = useState<string>(() => readInitialUrlParam('fac', 'all'));
  const [sedeFilter, setSedeFilter] = useState<string>(() => readInitialUrlParam('sede', 'all'));
  const [rolFilter, setRolFilter] = useState<string>(() => readInitialUrlParam('rol', 'all'));
  const [certFilter, setCertFilter] = useState<CertFilter>(() =>
    readInitialUrlParam('cert', 'all', ALLOWED_CERT_FILTERS),
  );

  const [showHistoricalCompare, setShowHistoricalCompare] = useState<boolean>(false);
  const [savingCloud, setSavingCloud] = useState<boolean>(false);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);
  const [importingRelacion, setImportingRelacion] = useState<boolean>(false);
  const [importingSurvey, setImportingSurvey] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string>('');

  // Responsive Sheets (3 creation forms + 1 participant detail ficha)
  const [showNewEditionModal, setShowNewEditionModal] = useState<boolean>(false);
  const [showAddSessionModal, setShowAddSessionModal] = useState<boolean>(false);
  const [showAddParticipantModal, setShowAddParticipantModal] = useState<boolean>(false);
  const [selectedParticipant, setSelectedParticipant] = useState<JornadaParticipant | null>(null);

  // Search for Open Topics in Survey tab
  const [topicSearch, setTopicSearch] = useState<string>('');

  // Hidden file input refs
  const relacionInputRef = useRef<HTMLInputElement | null>(null);
  const surveyInputRef = useRef<HTMLInputElement | null>(null);
  const posterInputRef = useRef<HTMLInputElement | null>(null);
  const agendaPdfInputRef = useRef<HTMLInputElement | null>(null);

  // New Edition form state
  const nextEdNum = useMemo(
    () => Math.max(0, ...editions.map((e) => e.editionNumber || 0)) + 1,
    [editions],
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
    purpose:
      'Fortalecer las competencias investigativas, éticas y editoriales de los docentes e investigadores de la Universidad Simón Bolívar.',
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

  const loadJornadas = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/jornadas');
      if (!res.ok) {
        throw new Error('No fue posible consultar las ediciones de Jornadas desde el servidor.');
      }
      const data = (await res.json()) as { editions?: JornadaEdition[] } | null;
      if (data && Array.isArray(data.editions) && data.editions.length > 0) {
        const sorted = [...data.editions].sort((a, b) => b.editionNumber - a.editionNumber);
        setEditions(sorted);
        setSelectedEditionId((prev) =>
          prev && sorted.some((e) => e.id === prev) ? prev : sorted[0].id,
        );
      } else {
        setEditions([]);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Error inesperado al cargar las Jornadas Institucionales.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // Deferred initial load on mount (react-hooks/set-state-in-effect safe)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadJornadas();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadJornadas]);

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
      if (res.ok) {
        if (msg) {
          toast.success(msg);
          setStatusBanner(msg);
          window.setTimeout(() => setStatusBanner(''), 4000);
        }
      } else {
        const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
        toast.error(errJson?.error || 'No se pudieron guardar los cambios en el servidor.');
      }
    } catch {
      toast.error('Error de red al guardar en la nube.');
    } finally {
      setSavingCloud(false);
    }
  }, []);

  const currentEdition = useMemo(
    () => editions.find((e) => e.id === selectedEditionId) || editions[0] || null,
    [editions, selectedEditionId],
  );

  const defaultEditionId = editions[0]?.id ?? '';

  // Sync active tab, edition and cross-filters to URL (?tab=...&ed=...&fac=...&sede=...&rol=...&cert=...)
  useEffect(() => {
    if (!currentEdition) return;
    syncParamsToUrl(
      {
        tab: activeTab,
        ed: currentEdition.id,
        fac: facFilter,
        sede: sedeFilter,
        rol: rolFilter,
        cert: certFilter,
      },
      {
        tab: 'metricas',
        ed: defaultEditionId,
        fac: 'all',
        sede: 'all',
        rol: 'all',
        cert: 'all',
      },
    );
  }, [activeTab, currentEdition, defaultEditionId, facFilter, sedeFilter, rolFilter, certFilter]);

  const hasCrossFilters = Boolean(
    sedeFilter !== 'all' ||
      facFilter !== 'all' ||
      rolFilter !== 'all' ||
      certFilter !== 'all',
  );

  const handleResetFilters = useCallback(() => {
    setFacFilter('all');
    setSedeFilter('all');
    setRolFilter('all');
    setCertFilter('all');
  }, []);

  const openNewEditionSheet = useCallback(() => {
    setNewEdForm((prev) => ({
      ...prev,
      editionNumber: nextEdNum,
      year: new Date().getFullYear() + 1,
      title: `${nextEdNum}.ª Jornada de Fortalecimiento de la Investigación y Divulgación Científica`,
    }));
    setShowNewEditionModal(true);
  }, [nextEdNum]);

  // Cross-filtered participants
  const filteredParticipants = useMemo(() => {
    if (!currentEdition) return [];
    const base = currentEdition.participants || [];
    if (!hasCrossFilters) return base;
    return base.filter((p) => {
      const pSede = p.sede || 'Barranquilla';
      const pFac = shortFac(p.facultad);
      const pRol = p.rol || 'Profesor';
      const matchSede = sedeFilter === 'all' || pSede === sedeFilter;
      const matchFac = facFilter === 'all' || pFac === facFilter;
      const matchRol = rolFilter === 'all' || pRol === rolFilter;
      const matchCert =
        certFilter === 'all' ||
        (certFilter === 'si' && p.cumpleCertificacion) ||
        (certFilter === 'no' && !p.cumpleCertificacion);
      return matchSede && matchFac && matchRol && matchCert;
    });
  }, [currentEdition, hasCrossFilters, sedeFilter, facFilter, rolFilter, certFilter]);

  // Single-pass derived analytics + cross-filter facets (js-combine-iterations)
  const analytics = useMemo(() => {
    if (!currentEdition) return null;
    const allParts = currentEdition.participants || [];
    const parts = hasCrossFilters ? filteredParticipants : allParts;
    const total = parts.length;

    let certificables = 0;
    let dia1Calc = 0;
    let dia2Calc = 0;
    let asistEfectivosCalc = 0;
    let evaluadosCalc = 0;
    let preinscritosCalc = 0;
    let evalScoreSum = 0;
    let evalScoreCount = 0;

    const facMap = new Map<
      string,
      { facultad: string; short: string; participantes: number; certificados: number }
    >();
    const sedeMap = new Map<string, { name: string; value: number; certificados: number }>();
    const rolMap = new Map<string, { name: string; value: number; certificados: number }>();
    const grpMap = new Map<string, { grupo: string; total: number; certificados: number }>();

    for (const p of parts) {
      if (p.cumpleCertificacion) certificables++;
      if (p.asistenciaDia1) dia1Calc++;
      if (p.asistenciaDia2) dia2Calc++;
      if (p.asistenciaDia1 || p.asistenciaDia2) asistEfectivosCalc++;
      if (p.evaluacionCompletada) evaluadosCalc++;
      if (p.preinscrito !== false) preinscritosCalc++;
      if (typeof p.puntajeEvaluacion === 'number' && p.puntajeEvaluacion > 0) {
        evalScoreSum += p.puntajeEvaluacion;
        evalScoreCount++;
      }

      const f = p.facultad ? shortFac(p.facultad) : 'Sin especificar';
      const facEntry = facMap.get(f) ?? {
        facultad: f,
        short: f,
        participantes: 0,
        certificados: 0,
      };
      facEntry.participantes++;
      if (p.cumpleCertificacion) facEntry.certificados++;
      facMap.set(f, facEntry);

      const s = p.sede || 'Barranquilla';
      const sedeEntry = sedeMap.get(s) ?? { name: s, value: 0, certificados: 0 };
      sedeEntry.value++;
      if (p.cumpleCertificacion) sedeEntry.certificados++;
      sedeMap.set(s, sedeEntry);

      const r = p.rol || 'Profesor';
      const rolEntry = rolMap.get(r) ?? { name: r, value: 0, certificados: 0 };
      rolEntry.value++;
      if (p.cumpleCertificacion) rolEntry.certificados++;
      rolMap.set(r, rolEntry);

      if (p.grupo && p.grupo !== 'Sin grupo adscrito') {
        const grpEntry = grpMap.get(p.grupo) ?? { grupo: p.grupo, total: 0, certificados: 0 };
        grpEntry.total++;
        if (p.cumpleCertificacion) grpEntry.certificados++;
        grpMap.set(p.grupo, grpEntry);
      }
    }

    // Single-pass cross-filter facets over allParts so unselected items remain clickable
    let editionTotalCertificables = 0;
    const facFacetMap = new Map<string, { label: string; total: number; certificados: number }>();
    const sedeFacetMap = new Map<string, { label: string; total: number; certificados: number }>();
    const rolFacetMap = new Map<string, { label: string; total: number; certificados: number }>();

    for (const p of allParts) {
      if (p.cumpleCertificacion) editionTotalCertificables++;
      const f = p.facultad ? shortFac(p.facultad) : 'Sin especificar';
      const s = p.sede || 'Barranquilla';
      const r = p.rol || 'Profesor';

      const mFac = facFilter === 'all' || f === facFilter;
      const mSede = sedeFilter === 'all' || s === sedeFilter;
      const mRol = rolFilter === 'all' || r === rolFilter;
      const mCert =
        certFilter === 'all' ||
        (certFilter === 'si' ? p.cumpleCertificacion : !p.cumpleCertificacion);

      if (mSede && mRol && mCert) {
        const cur = facFacetMap.get(f) ?? { label: f, total: 0, certificados: 0 };
        cur.total++;
        if (p.cumpleCertificacion) cur.certificados++;
        facFacetMap.set(f, cur);
      }
      if (mFac && mRol && mCert) {
        const cur = sedeFacetMap.get(s) ?? { label: s, total: 0, certificados: 0 };
        cur.total++;
        if (p.cumpleCertificacion) cur.certificados++;
        sedeFacetMap.set(s, cur);
      }
      if (mFac && mSede && mCert) {
        const cur = rolFacetMap.get(r) ?? { label: r, total: 0, certificados: 0 };
        cur.total++;
        if (p.cumpleCertificacion) cur.certificados++;
        rolFacetMap.set(r, cur);
      }
    }

    const certRate = total > 0 ? Number(((certificables / total) * 100).toFixed(1)) : 0;
    const sc = currentEdition.summaryCounts || {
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
    };

    const dia1Count = hasCrossFilters ? dia1Calc : sc.asistenciaDia1 || dia1Calc;
    const dia2Count = hasCrossFilters ? dia2Calc : sc.asistenciaDia2 || dia2Calc;
    const asistEfectivos = hasCrossFilters
      ? asistEfectivosCalc
      : sc.asistentesEfectivos || asistEfectivosCalc;
    const evaluadosCount = hasCrossFilters ? evaluadosCalc : sc.evaluados || evaluadosCalc;
    const preinscritosCount = hasCrossFilters ? preinscritosCalc : sc.preinscritos || total;
    const promEval = hasCrossFilters
      ? evalScoreCount > 0
        ? Number((evalScoreSum / evalScoreCount).toFixed(1))
        : sc.promedioEvaluacion
      : sc.promedioEvaluacion;

    const funnelData = [
      { etapa: 'Preinscritos', cantidad: preinscritosCount, fill: METRIK_CHART_COLORS.slate },
      { etapa: 'Asistentes Sala', cantidad: asistEfectivos, fill: METRIK_CHART_COLORS.blue },
      { etapa: 'Asistencia Día 1', cantidad: dia1Count, fill: METRIK_CHART_COLORS.blueDark },
      { etapa: 'Asistencia Día 2', cantidad: dia2Count, fill: METRIK_CHART_COLORS.tealDark },
      { etapa: 'Evaluados', cantidad: evaluadosCount, fill: METRIK_CHART_COLORS.amber },
      { etapa: 'Certificados', cantidad: certificables, fill: METRIK_CHART_COLORS.teal },
    ];

    const facultyData = Array.from(facMap.values()).sort(
      (a, b) => b.participantes - a.participantes,
    );
    const sedeData = Array.from(sedeMap.values()).sort((a, b) => b.value - a.value);
    const rolData = Array.from(rolMap.values()).sort((a, b) => b.value - a.value);
    const topGroups = Array.from(grpMap.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 12);

    const facFacetSorted = Array.from(facFacetMap.values()).sort((a, b) => b.total - a.total);
    const facFacetMax = Math.max(1, facFacetSorted[0]?.total ?? 1);
    const facCrossRows: MetrikCrossFilterRow[] = facFacetSorted.map((item) => ({
      id: item.label,
      label: item.label,
      primaryMetric: `${item.total} part.`,
      secondaryLeft: `${item.certificados} certificados`,
      secondaryRight: `${Math.round((item.certificados / Math.max(1, item.total)) * 100)}% cert.`,
      sharePct: Math.round((item.total / facFacetMax) * 100),
      tone: 'primary',
    }));

    const sedeFacetSorted = Array.from(sedeFacetMap.values()).sort((a, b) => b.total - a.total);
    const sedeFacetTotal = Math.max(
      1,
      sedeFacetSorted.reduce((acc, s) => acc + s.total, 0),
    );
    const sedeCrossRows: MetrikCrossFilterRow[] = sedeFacetSorted.map((item) => ({
      id: item.label,
      label: `Sede ${item.label}`,
      primaryMetric: `${item.total} part.`,
      secondaryLeft: `${Math.round((item.total / sedeFacetTotal) * 100)}% participación`,
      secondaryRight: `${item.certificados} cert. (${Math.round((item.certificados / Math.max(1, item.total)) * 100)}%)`,
      sharePct: Math.round((item.total / sedeFacetTotal) * 100),
      tone: 'info',
    }));

    const rolFacetSorted = Array.from(rolFacetMap.values()).sort((a, b) => b.total - a.total);
    const rolFacetTotal = Math.max(
      1,
      rolFacetSorted.reduce((acc, r) => acc + r.total, 0),
    );
    const rolCrossRows: MetrikCrossFilterRow[] = rolFacetSorted.map((item) => ({
      id: item.label,
      label: item.label,
      primaryMetric: `${item.total} part.`,
      secondaryLeft: `${Math.round((item.total / rolFacetTotal) * 100)}% del total`,
      secondaryRight: `${item.certificados} cert.`,
      sharePct: Math.round((item.total / rolFacetTotal) * 100),
      tone: 'success',
    }));

    return {
      total,
      editionTotalParticipants: allParts.length,
      editionTotalCertificables,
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
      uniqueGroupsCount: grpMap.size,
      facCrossRows,
      sedeCrossRows,
      rolCrossRows,
    };
  }, [currentEdition, filteredParticipants, hasCrossFilters, facFilter, sedeFilter, rolFilter, certFilter]);

  // Handlers for Excel lazy-loaded imports/exports
  const handleExportExcel = useCallback(
    async (onlyCertifiable: boolean) => {
      if (!currentEdition) return;
      setExportingExcel(true);
      try {
        const { exportJornadaReportExcel } = await import('@/lib/jornadasExcelTools');
        await exportJornadaReportExcel(currentEdition, onlyCertifiable);
        toast.success(
          onlyCertifiable
            ? 'Listado de participantes certificables descargado en Excel.'
            : 'Reporte consolidado de la jornada descargado en Excel.',
        );
      } catch {
        toast.error('No se pudo exportar el archivo Excel.');
      } finally {
        setExportingExcel(false);
      }
    },
    [currentEdition],
  );

  const handleImportRelacionExcel = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentEdition) return;
    setImportingRelacion(true);
    try {
      const buffer = await file.arrayBuffer();
      const { parseJornadaRelacionExcel } = await import('@/lib/jornadasExcelTools');
      const parsed = await parseJornadaRelacionExcel(buffer, currentEdition.minHoursRequired || 6);
      const updated: JornadaEdition = {
        ...currentEdition,
        participants: parsed.participants,
        summaryCounts: {
          ...currentEdition.summaryCounts,
          ...parsed.counts,
        },
      };
      const nextList = editions.map((ed) => (ed.id === currentEdition.id ? updated : ed));
      await persistEditions(
        nextList,
        `Importados ${parsed.participants.length} participantes en ${currentEdition.editionLabel}.`,
      );
    } catch {
      toast.error('No se pudo procesar el archivo Excel de asistencia.');
    } finally {
      setImportingRelacion(false);
    }
  };

  const handleImportSurveyExcel = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentEdition) return;
    setImportingSurvey(true);
    try {
      const buffer = await file.arrayBuffer();
      const { parseJornadaSurveyExcel } = await import('@/lib/jornadasExcelTools');
      const parsed = await parseJornadaSurveyExcel(buffer);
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
      const nextList = editions.map((ed) => (ed.id === currentEdition.id ? updated : ed));
      await persistEditions(
        nextList,
        `Importadas ${parsed.totalResponses} encuestas de satisfacción en ${currentEdition.editionLabel}.`,
      );
    } catch {
      toast.error('No se pudo procesar el archivo Excel de la encuesta.');
    } finally {
      setImportingSurvey(false);
    }
  };

  const handleCreateEdition = async (e: FormEvent<HTMLFormElement>) => {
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
      organizers:
        'Vicerrectoría de Investigación, Extensión e Innovación · Departamento de Publicaciones',
      coordinators: newEdForm.coordinators
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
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
    await persistEditions(
      nextList,
      `${created.editionLabel} (${created.year}) creada exitosamente.`,
    );
    setSelectedEditionId(created.id);
    setShowNewEditionModal(false);
  };

  const handleAddSession = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!currentEdition || !newSessionForm.title.trim()) return;
    const ponenciasCount = currentEdition.sessions.filter((s) => s.type === 'ponencia').length;
    const newSess: JornadaSession = {
      id: `sess-${Date.now()}`,
      sessionNumber: newSessionForm.type === 'ponencia' ? ponenciasCount + 1 : undefined,
      day: newSessionForm.day.trim() || 'Día 1',
      time: newSessionForm.time.trim(),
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
      editions.map((ed) => (ed.id === currentEdition.id ? updated : ed)),
      'Actividad agregada a la agenda académica.',
    );
    setNewSessionForm({
      day: newSessionForm.day,
      time: '',
      title: '',
      speaker: '',
      speakerRole: '',
      type: 'ponencia',
      objective: '',
    });
    setShowAddSessionModal(false);
  };

  const handleAddManualParticipant = async (e: FormEvent<HTMLFormElement>) => {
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
      puntajeEvaluacion: scoreNum !== null && !Number.isNaN(scoreNum) ? scoreNum : null,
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
        certificables: nextParts.filter((p) => p.cumpleCertificacion).length,
        asistenciaDia1: nextParts.filter((p) => p.asistenciaDia1).length,
        asistenciaDia2: nextParts.filter((p) => p.asistenciaDia2).length,
        evaluados: nextParts.filter((p) => p.evaluacionCompletada).length,
      },
    };
    await persistEditions(
      editions.map((ed) => (ed.id === currentEdition.id ? updated : ed)),
      'Participante registrado correctamente.',
    );
    setShowAddParticipantModal(false);
  };

  const handleUploadAsset = async (kind: 'poster' | 'agenda', e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentEdition) return;
    setSavingCloud(true);
    try {
      const fd = new FormData();
      fd.append('edition_id', currentEdition.id);
      fd.append('kind', kind);
      fd.append('file', file);
      const res = await fetch('/api/jornadas', { method: 'POST', body: fd });
      const json = (await res.json()) as { url?: string; error?: string };
      if (res.ok && json.url) {
        const updated: JornadaEdition = {
          ...currentEdition,
          ...(kind === 'poster' ? { posterUrl: json.url } : { agendaPdfUrl: json.url }),
        };
        await persistEditions(
          editions.map((ed) => (ed.id === currentEdition.id ? updated : ed)),
          kind === 'poster' ? 'Afiche oficial actualizado.' : 'Programación PDF actualizada.',
        );
      } else {
        toast.error(json.error || 'No se pudo cargar el archivo.');
      }
    } catch {
      toast.error('Error de red al subir el archivo.');
    } finally {
      setSavingCloud(false);
    }
  };

  /* ─── DataTable Columns (DataTable-First + Mobile-First) ─────────────────── */

  const sortedHistoricalEditions = useMemo(
    () => [...editions].sort((a, b) => a.editionNumber - b.editionNumber),
    [editions],
  );

  const historicalColumns = useMemo<ColumnDef<JornadaEdition>[]>(
    () => [
      {
        id: 'edicion',
        header: 'Edición / Año',
        accessorFn: (ed) => ed.editionNumber,
        cell: ({ row }) => {
          const ed = row.original;
          return (
            <div className="space-y-0.5">
              <div className="font-semibold text-fg">
                {ed.editionLabel} ({ed.year})
              </div>
              <Badge tone={getEditionStatusTone(ed.status)} size="sm">
                {ed.status}
              </Badge>
            </div>
          );
        },
      },
      {
        id: 'eje_tematico',
        header: 'Eje Temático',
        accessorFn: (ed) => ed.subtitle || ed.title,
        cell: ({ row }) => (
          <div className="text-xs sm:text-sm text-fg-muted max-w-md">
            {row.original.subtitle || row.original.title}
          </div>
        ),
      },
      {
        id: 'preinscritos',
        header: 'Preinscritos',
        accessorFn: (ed) => ed.summaryCounts?.preinscritos || 0,
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-fg">
            {(row.original.summaryCounts?.preinscritos || 0).toLocaleString('es-CO')}
          </span>
        ),
      },
      {
        id: 'consolidados',
        header: 'Consolidados',
        accessorFn: (ed) => ed.participants.length,
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums text-fg">
            {row.original.participants.length.toLocaleString('es-CO')}
          </span>
        ),
      },
      {
        id: 'certificados',
        header: 'Certificados (≥80%)',
        accessorFn: (ed) => ed.participants.filter((p) => p.cumpleCertificacion).length,
        cell: ({ row }) => {
          const certs = row.original.participants.filter((p) => p.cumpleCertificacion).length;
          const total = row.original.participants.length;
          const pct = total > 0 ? Math.round((certs / total) * 100) : 0;
          return (
            <div className="flex items-center gap-1.5 tabular-nums">
              <span className="font-mono font-semibold text-primary">
                {certs.toLocaleString('es-CO')}
              </span>
              {total > 0 ? (
                <Badge tone="success" size="sm">
                  {pct}%
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'promedio_eval',
        header: 'Prom. Evaluación',
        accessorFn: (ed) => ed.summaryCounts?.promedioEvaluacion || 0,
        cell: ({ row }) => {
          const prom = row.original.summaryCounts?.promedioEvaluacion;
          const escala = row.original.summaryCounts?.escalaEvaluacion || 20;
          return (
            <span className="font-mono tabular-nums text-fg">
              {prom ? `${prom} / ${escala}` : '—'}
            </span>
          );
        },
      },
      {
        id: 'satisfaccion',
        header: '% Satisfacción',
        accessorFn: (ed) => ed.summaryCounts?.satisfaccionGeneralPct || 0,
        cell: ({ row }) => {
          const sat = row.original.summaryCounts?.satisfaccionGeneralPct;
          return sat ? (
            <Badge tone="success" size="sm">
              <span className="tabular-nums">{sat}%</span>
            </Badge>
          ) : (
            <span className="text-fg-subtle">—</span>
          );
        },
      },
    ],
    [],
  );

  const participantColumns = useMemo<ColumnDef<JornadaParticipant>[]>(
    () => [
      {
        id: 'participante',
        header: 'Participante',
        accessorFn: (p) => p.nombre,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="font-semibold text-fg break-words">{p.nombre}</div>
              <div className="font-mono text-[11px] text-fg-muted break-all">
                Doc: {p.documento || '—'}
                {p.correo ? ` · ${p.correo}` : ''}
              </div>
            </div>
          );
        },
      },
      {
        id: 'rol_sede',
        header: 'Rol / Sede',
        accessorFn: (p) => `${p.rol} ${p.sede}`,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="space-y-0.5">
              <div className="text-xs font-medium text-fg">{p.rol || 'Profesor'}</div>
              <div className="text-[11px] text-fg-muted">{p.sede || 'Barranquilla'}</div>
            </div>
          );
        },
      },
      {
        id: 'facultad_grupo',
        header: 'Facultad y Grupo',
        accessorFn: (p) => shortFac(p.facultad),
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="min-w-0 sm:max-w-[250px] space-y-0.5">
              <div className="text-xs font-medium text-fg break-words">
                {shortFac(p.facultad)}
              </div>
              <div className="text-[11px] text-fg-muted line-clamp-1">{p.grupo}</div>
            </div>
          );
        },
      },
      {
        id: 'dia_1',
        header: 'Día 1 (3h)',
        accessorFn: (p) => (p.asistenciaDia1 ? 1 : 0),
        cell: ({ row }) =>
          row.original.asistenciaDia1 ? (
            <Badge tone="success" size="sm">
              Sí
            </Badge>
          ) : (
            <span className="text-fg-subtle">—</span>
          ),
      },
      {
        id: 'dia_2',
        header: 'Día 2 (3h)',
        accessorFn: (p) => (p.asistenciaDia2 ? 1 : 0),
        cell: ({ row }) =>
          row.original.asistenciaDia2 ? (
            <Badge tone="success" size="sm">
              Sí
            </Badge>
          ) : (
            <span className="text-fg-subtle">—</span>
          ),
      },
      {
        id: 'evaluacion',
        header: 'Evaluación',
        accessorFn: (p) => p.puntajeEvaluacion ?? (p.evaluacionCompletada ? 0 : -1),
        cell: ({ row }) => {
          const p = row.original;
          if (!p.evaluacionCompletada) {
            return <span className="text-fg-subtle">—</span>;
          }
          return (
            <span className="font-mono text-xs font-semibold text-info tabular-nums">
              {p.puntajeEvaluacion !== null ? `${p.puntajeEvaluacion}/20` : 'Aprobada'}
            </span>
          );
        },
      },
      {
        id: 'horas',
        header: 'Horas',
        accessorFn: (p) => p.horasAcumuladas,
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums text-fg">
            {row.original.horasAcumuladas}h
          </span>
        ),
      },
      {
        id: 'certificacion',
        header: 'Certificación',
        accessorFn: (p) => (p.cumpleCertificacion ? 1 : 0),
        cell: ({ row }) =>
          row.original.cumpleCertificacion ? (
            <Badge tone="success" size="sm" dot>
              Certificable
            </Badge>
          ) : (
            <Badge tone="danger" size="sm">
              No cumple
            </Badge>
          ),
      },
      {
        id: 'ficha',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => (
          <div data-stack-full="true" className="w-full flex flex-wrap gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<Eye className="size-3.5" aria-hidden="true" />}
              onClick={() => setSelectedParticipant(row.original)}
            >
              Ficha
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  const surveyColumns = useMemo<ColumnDef<SurveyMetricItem>[]>(
    () => [
      {
        id: 'dimension',
        header: 'Dimensión',
        accessorFn: (m) => m.category,
        cell: ({ row }) => (
          <Badge tone="info" size="sm">
            {row.original.category}
          </Badge>
        ),
      },
      {
        id: 'indicador',
        header: 'Indicador / Conferencia Evaluada',
        accessorFn: (m) => m.label,
        cell: ({ row }) => (
          <div className="text-xs sm:text-sm font-medium text-fg break-words">
            {row.original.label}
          </div>
        ),
      },
      {
        id: 'muy_satisfecho',
        header: 'Muy Satisfecho',
        accessorFn: (m) => m.muySatisfecho,
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums text-primary">
            {row.original.muySatisfecho}
          </span>
        ),
      },
      {
        id: 'satisfecho',
        header: 'Satisfecho',
        accessorFn: (m) => m.satisfecho,
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-info">{row.original.satisfecho}</span>
        ),
      },
      {
        id: 'neutral',
        header: 'Neutral',
        accessorFn: (m) => m.neutral,
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-fg-muted">{row.original.neutral}</span>
        ),
      },
      {
        id: 'insatisfecho',
        header: 'Insatisfecho',
        accessorFn: (m) => m.insatisfecho + m.muyInsatisfecho,
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-fg-muted">
            {row.original.insatisfecho + row.original.muyInsatisfecho}
          </span>
        ),
      },
      {
        id: 'positivo_pct',
        header: '% Positivo',
        accessorFn: (m) => m.positivePct,
        cell: ({ row }) => {
          const pct = row.original.positivePct;
          return (
            <Badge
              tone={pct >= 85 ? 'success' : pct >= 70 ? 'info' : 'warning'}
              size="sm"
            >
              <span className="tabular-nums">{pct}%</span>
            </Badge>
          );
        },
      },
    ],
    [],
  );

  /* ─── Reusable Sheet: Create New Edition (works even when 0 editions exist) ─ */

  const newEditionSheet = (
    <MetrikResponsiveSheet
      open={showNewEditionModal}
      onOpenChange={setShowNewEditionModal}
      eyebrow="GESTIÓN DE EDICIONES"
      title="Registrar Nueva Edición de la Jornada"
      description="Configura los parámetros académicos, intensidad horaria y criterios de certificación."
      desktopClassName="sm:max-w-xl"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowNewEditionModal(false)}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form="new-edition-form"
            variant="primary"
            loading={savingCloud}
          >
            Crear Edición
          </Button>
        </>
      }
    >
      <form id="new-edition-form" onSubmit={handleCreateEdition} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="ed-number" required>
              N.º Edición
            </Label>
            <Input
              id="ed-number"
              type="number"
              required
              min={1}
              value={newEdForm.editionNumber}
              onChange={(e) =>
                setNewEdForm({ ...newEdForm, editionNumber: Number(e.target.value) })
              }
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ed-year" required>
              Año
            </Label>
            <Input
              id="ed-year"
              type="number"
              required
              min={2020}
              max={2100}
              value={newEdForm.year}
              onChange={(e) => setNewEdForm({ ...newEdForm, year: Number(e.target.value) })}
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ed-status" required>
              Estado de la edición
            </Label>
            <Select
              value={newEdForm.status}
              onValueChange={(val) =>
                setNewEdForm({ ...newEdForm, status: val as JornadaEdition['status'] })
              }
            >
              <SelectTrigger id="ed-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EDITION_STATUS_OPTIONS.map((st) => (
                  <SelectItem key={st} value={st}>
                    {st}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ed-title" required>
            Nombre oficial de la jornada
          </Label>
          <Input
            id="ed-title"
            required
            value={newEdForm.title}
            onChange={(e) => setNewEdForm({ ...newEdForm, title: e.target.value })}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ed-subtitle">Subtítulo / Eje temático</Label>
          <Input
            id="ed-subtitle"
            value={newEdForm.subtitle}
            onChange={(e) => setNewEdForm({ ...newEdForm, subtitle: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="ed-dates">Fechas (ej. 17 y 18 de junio)</Label>
            <Input
              id="ed-dates"
              value={newEdForm.datesLabel}
              onChange={(e) => setNewEdForm({ ...newEdForm, datesLabel: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ed-schedule">Horario</Label>
            <Input
              id="ed-schedule"
              value={newEdForm.scheduleLabel}
              onChange={(e) => setNewEdForm({ ...newEdForm, scheduleLabel: e.target.value })}
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ed-modality">Modalidad</Label>
            <Input
              id="ed-modality"
              value={newEdForm.modality}
              onChange={(e) => setNewEdForm({ ...newEdForm, modality: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ed-total-hours">Horas totales</Label>
            <Input
              id="ed-total-hours"
              type="number"
              min={1}
              value={newEdForm.totalHours}
              onChange={(e) =>
                setNewEdForm({ ...newEdForm, totalHours: Number(e.target.value) })
              }
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ed-min-hours">Horas mínimas para certificar</Label>
            <Input
              id="ed-min-hours"
              type="number"
              min={1}
              value={newEdForm.minHoursRequired}
              onChange={(e) =>
                setNewEdForm({ ...newEdForm, minHoursRequired: Number(e.target.value) })
              }
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ed-coordinators">Coordinadores (separados por coma)</Label>
          <Input
            id="ed-coordinators"
            value={newEdForm.coordinators}
            onChange={(e) => setNewEdForm({ ...newEdForm, coordinators: e.target.value })}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ed-purpose">Propósito formativo</Label>
          <Textarea
            id="ed-purpose"
            rows={3}
            value={newEdForm.purpose}
            onChange={(e) => setNewEdForm({ ...newEdForm, purpose: e.target.value })}
          />
        </div>
      </form>
    </MetrikResponsiveSheet>
  );

  /* ─── Loading / Error / Empty Shell States ───────────────────────────────── */

  if (loading && editions.length === 0) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={6} rows={6} />
      </MetrikPageShell>
    );
  }

  if (loadError && editions.length === 0) {
    return (
      <MetrikPageShell>
        <MetrikErrorState
          title="Error al cargar las Jornadas Institucionales"
          message={loadError}
          onRetry={() => void loadJornadas()}
        />
      </MetrikPageShell>
    );
  }

  if (!currentEdition || !analytics) {
    return (
      <MetrikPageShell>
        <MetrikPageHeader
          eyebrow="FORMACIÓN DOCENTE E INVESTIGATIVA · UNISIMÓN"
          title="Jornadas de Capacitación Docente e Investigativa"
          description="Gestión integral de ediciones, agenda académica, asistencia, evaluación y certificación institucional."
          actions={
            canEdit ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Plus className="size-4" aria-hidden="true" />}
                onClick={openNewEditionSheet}
              >
                Nueva Edición
              </Button>
            ) : null
          }
        />
        <EmptyState
          icon={<Presentation aria-hidden="true" />}
          title="No hay ediciones registradas"
          description="Crea una edición de las Jornadas de Capacitación Editorial y Científica para iniciar el registro de agenda y participantes."
          action={
            canEdit ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Plus className="size-4" aria-hidden="true" />}
                onClick={openNewEditionSheet}
              >
                Registrar Primera Edición
              </Button>
            ) : undefined
          }
        />
        {newEditionSheet}
      </MetrikPageShell>
    );
  }

  const sc = currentEdition.summaryCounts || {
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
  };

  const uniqueFaculties = Array.from(
    new Set([
      ...OFFICIAL_UNISIMON_FACULTIES,
      ...currentEdition.participants.map((p) => shortFac(p.facultad)).filter(Boolean),
    ]),
  );
  const uniqueSedes = Array.from(
    new Set(currentEdition.participants.map((p) => p.sede || 'Barranquilla').filter(Boolean)),
  ).sort();
  const uniqueRoles = Array.from(
    new Set([
      'Profesor',
      'Administrativo',
      ...currentEdition.participants.map((p) => p.rol).filter(Boolean),
    ]),
  );

  const ponenciasCount = currentEdition.sessions.filter((s) => s.type === 'ponencia').length;
  const sessionDays = Array.from(new Set(currentEdition.sessions.map((s) => s.day)));

  const kpiItems: MetrikKpiItem[] = [
    {
      id: 'participantes',
      label: hasCrossFilters ? 'Participantes Filtrados' : 'Participantes Únicos',
      value: analytics.total.toLocaleString('es-CO'),
      hint: `${analytics.preinscritosCount} preinscritos · ${analytics.asistEfectivos} en sala`,
      icon: <Users />,
      active: hasCrossFilters && certFilter === 'all',
      onClick: hasCrossFilters ? handleResetFilters : undefined,
    },
    {
      id: 'certificables',
      label: 'Cumplen Certificación',
      value: analytics.certificables.toLocaleString('es-CO'),
      badge: { text: `${analytics.certRate}%`, tone: 'success' },
      hint: `Mín. ${currentEdition.minHoursRequired}h de ${currentEdition.totalHours}h`,
      active: certFilter === 'si',
      onClick: () => setCertFilter((prev) => (prev === 'si' ? 'all' : 'si')),
    },
    {
      id: 'promedio_eval',
      label: 'Promedio Evaluación',
      value: analytics.promEval ? `${analytics.promEval} / ${sc.escalaEvaluacion || 20}` : '—',
      hint: `${analytics.evaluadosCount} evaluaciones calificadas`,
      icon: <Award />,
    },
    {
      id: 'satisfaccion',
      label: 'Satisfacción General',
      value: sc.satisfaccionGeneralPct ? `${sc.satisfaccionGeneralPct}%` : '—',
      hint: `${sc.encuestasRespondidas || 0} encuestas anónimas`,
      icon: <Star />,
      onClick: () => setActiveTab('encuesta'),
    },
    {
      id: 'retencion',
      label: 'Retención por Sesión',
      value: `${analytics.dia1Count} → ${analytics.dia2Count}`,
      hint: `Sostenimiento ${analytics.dia1Count > 0 ? Math.round((analytics.dia2Count / analytics.dia1Count) * 100) : 0}%`,
      icon: <Clock />,
    },
    {
      id: 'cobertura',
      label: 'Cobertura Académica',
      value: `${analytics.facultyData.length} Fac.`,
      hint: `${analytics.uniqueGroupsCount} grupos · ${analytics.sedeData.length} sedes`,
      icon: <Building2 />,
    },
  ];

  const activeFilterParts: string[] = [];
  if (facFilter !== 'all') activeFilterParts.push(`Facultad: ${facFilter}`);
  if (sedeFilter !== 'all') activeFilterParts.push(`Sede: ${sedeFilter}`);
  if (rolFilter !== 'all') activeFilterParts.push(`Rol: ${rolFilter}`);
  if (certFilter === 'si') activeFilterParts.push('Estado: Certificables');
  if (certFilter === 'no') activeFilterParts.push('Estado: Pendientes de requisito');

  const filteredFutureTopics = currentEdition.futureTopics
    .filter((t) => !topicSearch.trim() || t.toLowerCase().includes(topicSearch.toLowerCase()))
    .slice(0, 40);
  const filteredSuggestions = (currentEdition.suggestions || [])
    .filter((s) => !topicSearch.trim() || s.toLowerCase().includes(topicSearch.toLowerCase()))
    .slice(0, 20);

  return (
    <MetrikPageShell>
      {/* ─── 1. CABECERA INSTITUCIONAL METRI-K ──────────────────────────────── */}
      <MetrikPageHeader
        eyebrow={`FORMACIÓN DOCENTE E INVESTIGATIVA · ${currentEdition.editionLabel.toUpperCase()} (${currentEdition.year})`}
        badgeText={currentEdition.status}
        badgeTone={getEditionStatusTone(currentEdition.status)}
        title="Jornadas de Capacitación Docente e Investigativa"
        description={
          <span>
            <strong className="font-semibold text-fg">{currentEdition.title}</strong>
            {' · '}
            {currentEdition.datesLabel}
            {' · '}
            {currentEdition.scheduleLabel}
            {' · '}
            Intensidad: <span className="tabular-nums">{currentEdition.totalHours}h</span> (mín.{' '}
            <span className="tabular-nums">{currentEdition.minHoursRequired}h</span> /{' '}
            <span className="tabular-nums">{currentEdition.minAttendancePct}%</span> para certificar).
          </span>
        }
        metadata={
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <span>Coordinación: Heidy Milena Borja Vargas (heidy.borja@unisimon.edu.co)</span>
            {savingCloud ? (
              <span className="inline-flex items-center gap-1 text-primary font-semibold">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                Guardando...
              </span>
            ) : null}
          </div>
        }
        actions={
          <>
            <MetrikShareViewButton
              title={`${currentEdition.editionLabel} (${currentEdition.year}) — Jornadas Unisimón`}
              summaryText={`${currentEdition.title} · ${analytics.total} participantes · ${analytics.certificables} certificables (${analytics.certRate}%).`}
            />

            {editions.length > 1 ? (
              <Button
                type="button"
                variant={showHistoricalCompare ? 'secondary' : 'outline'}
                size="sm"
                leftIcon={<TrendingUp className="size-4" aria-hidden="true" />}
                onClick={() => setShowHistoricalCompare((prev) => !prev)}
                className={cn(
                  showHistoricalCompare && 'border-primary bg-primary-soft text-teal-800',
                )}
              >
                Comparativo Histórico ({editions.length})
              </Button>
            ) : null}

            {currentEdition.agendaPdfUrl ? (
              <Button
                asChild
                variant="outline"
                size="sm"
                leftIcon={<FileText className="size-4" aria-hidden="true" />}
              >
                <a href={currentEdition.agendaPdfUrl} target="_blank" rel="noopener noreferrer">
                  Programación PDF
                </a>
              </Button>
            ) : null}

            {currentEdition.participants.length > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={exportingExcel}
                leftIcon={<Download className="size-4" aria-hidden="true" />}
                onClick={() => void handleExportExcel(false)}
              >
                Exportar Excel
              </Button>
            ) : null}

            {canEdit ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Plus className="size-4" aria-hidden="true" />}
                onClick={openNewEditionSheet}
              >
                Nueva Edición
              </Button>
            ) : null}
          </>
        }
      />

      {statusBanner ? (
        <Alert tone="success">
          <AlertTitle>Actualización sincronizada</AlertTitle>
          <AlertDescription>{statusBanner}</AlertDescription>
        </Alert>
      ) : null}

      {/* ─── 2. SELECTOR DE EDICIÓN (SWIPE TÁCTIL EN MÓVIL) ─────────────────── */}
      <MetrikChipFilterBar
        ariaLabel="Seleccionar edición de la jornada"
        value={currentEdition.id}
        onChange={setSelectedEditionId}
        items={editions.map((ed) => ({
          value: ed.id,
          label: `${ed.editionLabel} · ${ed.year}`,
          count: ed.participants.length,
        }))}
      />

      {/* ─── 3. COMPARATIVO HISTÓRICO ENTRE EDICIONES ───────────────────────── */}
      {showHistoricalCompare && editions.length > 1 ? (
        <MetrikSectionCard
          eyebrow="TRAZABILIDAD MULTIANUAL"
          title="Evolución Histórica entre Ediciones de la Jornada"
          description="Comparativo consolidado de participación, evaluación diagnóstica, certificación y satisfacción docente."
        >
          <MetrikDataTable
            columns={historicalColumns}
            data={sortedHistoricalEditions}
            pageSize={10}
            hideToolbar={sortedHistoricalEditions.length <= 5}
            stackOnMobile
            resetKey={sortedHistoricalEditions.length}
          />
        </MetrikSectionCard>
      ) : null}

      {/* ─── 4. TIRA DE 6 KPIs REACTIVOS + CINTA DE FILTROS ACTIVOS ─────────── */}
      <MetrikKpiStrip items={kpiItems} columns={6} />

      <MetrikActiveFilterBar
        visible={hasCrossFilters}
        summary={
          <span>
            Mostrando <strong className="font-semibold">{analytics.total}</strong> de{' '}
            <strong className="font-semibold">{analytics.editionTotalParticipants}</strong>{' '}
            participantes ({activeFilterParts.join(' · ')})
          </span>
        }
        onReset={handleResetFilters}
      />

      {/* ─── 5. NAVEGACIÓN PRINCIPAL EN 5 PESTAÑAS ──────────────────────────── */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as JornadaTab)}
        className="w-full min-w-0 space-y-4"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="metricas" className="inline-flex items-center gap-1.5">
            <TrendingUp className="size-4" aria-hidden="true" />
            <span>Métricas e Impacto</span>
          </TabsTrigger>
          <TabsTrigger value="agenda" className="inline-flex items-center gap-1.5">
            <Calendar className="size-4" aria-hidden="true" />
            <span className="tabular-nums">Agenda ({ponenciasCount})</span>
          </TabsTrigger>
          <TabsTrigger value="participantes" className="inline-flex items-center gap-1.5">
            <Users className="size-4" aria-hidden="true" />
            <span className="tabular-nums">Participantes ({analytics.total})</span>
          </TabsTrigger>
          <TabsTrigger value="encuesta" className="inline-flex items-center gap-1.5">
            <Star className="size-4" aria-hidden="true" />
            <span className="tabular-nums">Satisfacción ({sc.encuestasRespondidas || 0})</span>
          </TabsTrigger>
          <TabsTrigger value="archivos" className="inline-flex items-center gap-1.5">
            <ImageIcon className="size-4" aria-hidden="true" />
            <span>Afiche y Memorias</span>
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {/* ================================================================ */}
        {/* TAB 1: MÉTRICAS E IMPACTO                                        */}
        {/* ================================================================ */}
        <TabsContent value="metricas" className="space-y-4">
          {analytics.editionTotalParticipants === 0 ? (
            <MetrikSectionCard
              eyebrow="ESTADO DE CARGA"
              title="Edición lista para cargar registros"
              description="Importa los datos de asistencia o evaluación de satisfacción para activar los tableros analíticos."
            >
              <EmptyState
                icon={<FileSpreadsheet aria-hidden="true" />}
                title="Sin participantes consolidados aún"
                description="Dirígete a la pestaña Participantes para importar el archivo JORNADA_RELACION.xlsx o a Satisfacción para cargar las respuestas de Microsoft Forms."
                action={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setActiveTab('participantes')}
                  >
                    Ir a Participantes
                  </Button>
                }
              />
            </MetrikSectionCard>
          ) : (
            <>
              {/* Barra proporcional de cumplimiento de certificación */}
              <MetrikSectionCard
                eyebrow="BALANCE DE CERTIFICACIÓN"
                title="Proporción de Cumplimiento Académico"
                description={`Criterio institucional: mínimo ${currentEdition.minHoursRequired}h acumuladas sobre ${currentEdition.totalHours}h totales (${currentEdition.minAttendancePct}%).`}
              >
                <MetrikSegmentedBar
                  ariaLabel="Proporción de participantes certificables frente a pendientes"
                  segments={[
                    {
                      id: 'certificables',
                      label: 'Cumplen certificación',
                      value: analytics.certificables,
                      tone: 'success',
                      detail: `${analytics.certificables} (${analytics.certRate}%)`,
                    },
                    {
                      id: 'pendientes',
                      label: 'Pendientes de requisito',
                      value: Math.max(0, analytics.total - analytics.certificables),
                      tone: 'warning',
                      detail: `${Math.max(0, analytics.total - analytics.certificables)} (${(100 - analytics.certRate).toFixed(1)}%)`,
                    },
                  ]}
                />
              </MetrikSectionCard>

              {/* Tarjetas interactivas de Cross-Filtering: Facultad, Sede y Rol */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <MetrikCrossFilterCard
                  eyebrow="FILTRO INTERACTIVO"
                  title="Participación por Facultad / Unidad"
                  icon={<Building2 />}
                  rows={analytics.facCrossRows}
                  selectedId={facFilter === 'all' ? null : facFilter}
                  onSelect={(id) => setFacFilter((prev) => (prev === id ? 'all' : id))}
                />

                <MetrikCrossFilterCard
                  eyebrow="FILTRO INTERACTIVO"
                  title="Distribución por Sede"
                  icon={<MapPin />}
                  rows={analytics.sedeCrossRows}
                  selectedId={sedeFilter === 'all' ? null : sedeFilter}
                  onSelect={(id) => setSedeFilter((prev) => (prev === id ? 'all' : id))}
                />

                <MetrikCrossFilterCard
                  eyebrow="FILTRO INTERACTIVO"
                  title="Distribución por Rol Institucional"
                  icon={<Users />}
                  rows={analytics.rolCrossRows}
                  selectedId={rolFilter === 'all' ? null : rolFilter}
                  onSelect={(id) => setRolFilter((prev) => (prev === id ? 'all' : id))}
                />
              </div>

              {/* Gráficos principales: Embudo + Participación por Facultad */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <MetrikSectionCard
                  eyebrow="TRAZABILIDAD DE ASISTENCIA"
                  title="Embudo de Participación y Certificación"
                  description={`Recorrido desde preinscripción hasta cumplimiento del mínimo de ${currentEdition.minHoursRequired} horas.`}
                >
                  <div className="h-64 sm:h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart
                        data={analytics.funnelData}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke={METRIK_CHART_COLORS.border}
                        />
                        <XAxis type="number" tick={METRIK_CHART_AXIS_TICK} />
                        <YAxis
                          type="category"
                          dataKey="etapa"
                          width={112}
                          tick={METRIK_CHART_AXIS_TICK}
                          tickFormatter={truncateAxisLabel}
                        />
                        <RechartsTooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                        <Bar dataKey="cantidad" name="Participantes" radius={[0, 6, 6, 0]}>
                          {analytics.funnelData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </MetrikSectionCard>

                <MetrikSectionCard
                  eyebrow="COBERTURA POR FACULTAD"
                  title="Participantes vs. Certificados por Unidad"
                  description="Comparativo de asistencia consolidada frente a investigadores certificados."
                >
                  <div className="h-64 sm:h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart
                        data={analytics.facultyData}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke={METRIK_CHART_COLORS.border}
                        />
                        <XAxis type="number" tick={METRIK_CHART_AXIS_TICK} />
                        <YAxis
                          type="category"
                          dataKey="short"
                          width={112}
                          tick={METRIK_CHART_AXIS_TICK}
                          tickFormatter={truncateAxisLabel}
                        />
                        <RechartsTooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                        <Legend />
                        <Bar
                          dataKey="participantes"
                          name="Total Participantes"
                          fill={METRIK_CHART_COLORS.blue}
                          radius={[0, 4, 4, 0]}
                        />
                        <Bar
                          dataKey="certificados"
                          name="Certificados (≥80%)"
                          fill={METRIK_CHART_COLORS.teal}
                          radius={[0, 4, 4, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </MetrikSectionCard>
              </div>

              {/* Segunda fila analítica: Composición por Sede + Top Grupos de Investigación */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <MetrikSectionCard
                  eyebrow="COMPOSICIÓN REGIONAL"
                  title="Proporción por Sede Institucional"
                  description="Participación consolidada entre Barranquilla y Cúcuta."
                >
                  <div className="h-60 sm:h-64 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <PieChart>
                        <Pie
                          data={analytics.sedeData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={44}
                          outerRadius={76}
                          label={({ name, value }) => `${name}: ${value}`}
                        >
                          {analytics.sedeData.map((_, idx) => (
                            <Cell
                              key={idx}
                              fill={
                                METRIK_CHART_COLORS.categorical[
                                  idx % METRIK_CHART_COLORS.categorical.length
                                ]
                              }
                            />
                          ))}
                        </Pie>
                        <RechartsTooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </MetrikSectionCard>

                <MetrikSectionCard
                  eyebrow="ECOSISTEMA DE INVESTIGACIÓN"
                  title={`Top Grupos de Investigación (${analytics.uniqueGroupsCount} activos)`}
                  description="Investigadores participantes y certificados por grupo de investigación Unisimón."
                >
                  {analytics.topGroups.length === 0 ? (
                    <EmptyState
                      icon={<Users aria-hidden="true" />}
                      title="Sin grupos adscritos en este filtro"
                      description="Los participantes filtrados no registran grupo de investigación adscrito."
                    />
                  ) : (
                    <div className="max-h-72 overflow-y-auto pr-1 space-y-2.5">
                      {analytics.topGroups.map((g, idx) => {
                        const maxGroup = Math.max(1, analytics.topGroups[0]?.total ?? 1);
                        const pct = Math.round((g.total / maxGroup) * 100);
                        return (
                          <div key={g.grupo} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-fg truncate">
                                <span className="font-mono text-fg-subtle mr-1">{idx + 1}.</span>
                                {g.grupo}
                              </span>
                              <span className="font-mono font-semibold text-primary shrink-0 tabular-nums">
                                {g.total} part. ({g.certificados} cert.)
                              </span>
                            </div>
                            <Progress value={pct} tone="primary" />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </MetrikSectionCard>
              </div>
            </>
          )}
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB 2: AGENDA ACADÉMICA Y PONENTES                               */}
        {/* ================================================================ */}
        <TabsContent value="agenda" className="space-y-4">
          <MetrikSectionCard
            eyebrow="PROGRAMACIÓN ACADÉMICA"
            title="Programación Oficial y Perfiles de Facilitadores"
            description={currentEdition.purpose}
            actions={
              <>
                <MetrikNativeShareButton
                  title={`Agenda ${currentEdition.editionLabel} (${currentEdition.year}) — Unisimón`}
                  text={`${currentEdition.title}\n${currentEdition.datesLabel} · ${currentEdition.scheduleLabel}\nModalidad: ${currentEdition.modality}\nSesiones programadas: ${currentEdition.sessions.length}`}
                  label="Compartir agenda"
                />
                {canEdit ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    leftIcon={<Plus className="size-4" aria-hidden="true" />}
                    onClick={() => setShowAddSessionModal(true)}
                  >
                    Agregar Conferencia / Bloque
                  </Button>
                ) : null}
              </>
            }
          >
            {sessionDays.length === 0 ? (
              <EmptyState
                icon={<Calendar aria-hidden="true" />}
                title="Sin bloques programados en esta edición"
                description="Registra las conferencias, talleres o paneles de la jornada académica."
                action={
                  canEdit ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<Plus className="size-4" aria-hidden="true" />}
                      onClick={() => setShowAddSessionModal(true)}
                    >
                      Registrar primera actividad
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="space-y-5">
                {sessionDays.map((dayLabel) => (
                  <div key={dayLabel} className="space-y-3">
                    <div className="flex items-center gap-2 pb-2 border-b border-border">
                      <Calendar className="size-4 text-primary shrink-0" aria-hidden="true" />
                      <h3 className="font-display text-base font-semibold text-fg">{dayLabel}</h3>
                    </div>

                    <div className="grid grid-cols-1 gap-3">
                      {currentEdition.sessions
                        .filter((s) => s.day === dayLabel)
                        .map((sess) => (
                          <div
                            key={sess.id}
                            className={cn(
                              'rounded-xl border p-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 transition-colors duration-fast',
                              sess.type === 'apertura'
                                ? 'border-dashed border-border-strong bg-surface-muted/40'
                                : 'border-border bg-surface hover:bg-surface-muted/40',
                            )}
                          >
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge tone="info" size="sm">
                                  <Clock className="size-3 mr-1" aria-hidden="true" />
                                  <span>{sess.time}</span>
                                </Badge>
                                {sess.sessionNumber ? (
                                  <Badge tone="primary" size="sm">
                                    Conferencia #{sess.sessionNumber}
                                  </Badge>
                                ) : (
                                  <Badge tone="neutral" size="sm">
                                    {sess.type}
                                  </Badge>
                                )}
                              </div>

                              <h4 className="font-display text-sm sm:text-base font-semibold text-fg break-words">
                                {sess.title}
                              </h4>

                              {sess.speaker ? (
                                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-medium text-info">
                                  <Mic className="size-3.5 shrink-0" aria-hidden="true" />
                                  <span>{sess.speaker}</span>
                                </div>
                              ) : null}

                              {sess.speakerRole ? (
                                <div className="text-xs text-fg-muted">{sess.speakerRole}</div>
                              ) : null}

                              {sess.objective ? (
                                <p className="text-xs text-fg-muted leading-relaxed pt-1">
                                  <strong className="font-semibold text-fg">Objetivo:</strong>{' '}
                                  {sess.objective}
                                </p>
                              ) : null}
                            </div>

                            <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-2 shrink-0">
                              {sess.satisfactionPct != null ? (
                                <div className="rounded-lg border border-primary/30 bg-primary-soft/40 px-3 py-1.5 text-center tabular-nums">
                                  <div className="font-mono text-[10px] uppercase tracking-wider text-teal-800">
                                    Satisfacción
                                  </div>
                                  <div className="font-display text-base font-bold text-primary">
                                    {sess.satisfactionPct}%
                                  </div>
                                </div>
                              ) : null}

                              <MetrikNativeShareButton
                                size="sm"
                                variant="ghost"
                                label="Compartir"
                                title={sess.title}
                                text={`${sess.title} — ${sess.speaker} (${sess.day}, ${sess.time}) · ${currentEdition.editionLabel} (${currentEdition.year})`}
                              />
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </MetrikSectionCard>
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB 3: PARTICIPANTES, ASISTENCIA Y CERTIFICACIÓN                 */}
        {/* ================================================================ */}
        <TabsContent value="participantes" className="space-y-4">
          <MetrikSectionCard
            eyebrow="REGISTRO NOMINAL Y ACREDITACIÓN"
            title={`Asistencia, Evaluación y Cumplimiento (${filteredParticipants.length.toLocaleString('es-CO')})`}
            description={`Control de asistencia por sesión, calificación diagnóstica y verificación del mínimo de ${currentEdition.minHoursRequired}h certificables.`}
            actions={
              <>
                {canEdit ? (
                  <>
                    <input
                      ref={relacionInputRef}
                      type="file"
                      accept=".xlsx,.xls"
                      onChange={handleImportRelacionExcel}
                      className="sr-only"
                      aria-label="Importar archivo Excel de relación y asistencia"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      loading={importingRelacion}
                      leftIcon={<Upload className="size-4" aria-hidden="true" />}
                      onClick={() => relacionInputRef.current?.click()}
                    >
                      Importar Relación Excel
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<Plus className="size-4" aria-hidden="true" />}
                      onClick={() => setShowAddParticipantModal(true)}
                    >
                      Registrar Manual
                    </Button>
                  </>
                ) : null}

                {currentEdition.participants.length > 0 ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={exportingExcel}
                    leftIcon={<Award className="size-4" aria-hidden="true" />}
                    onClick={() => void handleExportExcel(true)}
                  >
                    Certificables ({analytics.editionTotalCertificables})
                  </Button>
                ) : null}
              </>
            }
          >
            <div className="space-y-4">
              {/* Filtro rápido por estado de certificación */}
              <MetrikChipFilterBar
                ariaLabel="Filtrar por estado de certificación"
                value={certFilter}
                onChange={setCertFilter}
                items={[
                  {
                    value: 'all',
                    label: 'Todos',
                    count: analytics.editionTotalParticipants,
                  },
                  {
                    value: 'si',
                    label: `Certificables ≥${currentEdition.minHoursRequired}h`,
                    count: analytics.editionTotalCertificables,
                    icon: <CheckCircle2 className="size-3.5" aria-hidden="true" />,
                  },
                  {
                    value: 'no',
                    label: 'No cumple requisito',
                    count: Math.max(
                      0,
                      analytics.editionTotalParticipants - analytics.editionTotalCertificables,
                    ),
                    icon: <AlertTriangle className="size-3.5" aria-hidden="true" />,
                  },
                ]}
              />

              {/* Selectores secundarios responsive */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1 min-w-0">
                  <Label htmlFor="filter-sede">Sede institucional</Label>
                  <Select value={sedeFilter} onValueChange={setSedeFilter}>
                    <SelectTrigger id="filter-sede">
                      <SelectValue placeholder="Todas las sedes" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las sedes</SelectItem>
                      {uniqueSedes.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label htmlFor="filter-facultad">Facultad / Unidad</Label>
                  <Select value={facFilter} onValueChange={setFacFilter}>
                    <SelectTrigger id="filter-facultad">
                      <SelectValue placeholder="Todas las facultades" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las facultades</SelectItem>
                      {uniqueFaculties.map((f) => (
                        <SelectItem key={f} value={f}>
                          {shortFac(f)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label htmlFor="filter-rol">Rol institucional</Label>
                  <Select value={rolFilter} onValueChange={setRolFilter}>
                    <SelectTrigger id="filter-rol">
                      <SelectValue placeholder="Todos los roles" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos los roles</SelectItem>
                      {uniqueRoles.map((r) => (
                        <SelectItem key={r} value={r}>
                          {r}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Tabla principal operativa */}
              <MetrikDataTable
                columns={participantColumns}
                data={filteredParticipants}
                pageSize={20}
                stackOnMobile
                resetKey={`${currentEdition.id}::${certFilter}::${sedeFilter}::${facFilter}::${rolFilter}`}
                searchFn={(p, q) =>
                  p.nombre.toLowerCase().includes(q) ||
                  p.documento.toLowerCase().includes(q) ||
                  p.correo.toLowerCase().includes(q) ||
                  p.grupo.toLowerCase().includes(q) ||
                  shortFac(p.facultad).toLowerCase().includes(q)
                }
                searchPlaceholder="Buscar por nombre, documento, correo, facultad o grupo..."
                searchAriaLabel="Buscar participante en la tabla"
                emptyTitle="No se encontraron participantes"
                emptyDescription="Ajusta la búsqueda o restablece los filtros activos de facultad, sede o certificación."
                onClearFilters={hasCrossFilters ? handleResetFilters : undefined}
              />
            </div>
          </MetrikSectionCard>
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB 4: ENCUESTA DE SATISFACCIÓN E INSUMOS PARA FUTURAS JORNADAS  */}
        {/* ================================================================ */}
        <TabsContent value="encuesta" className="space-y-4">
          <MetrikSectionCard
            eyebrow="PERCEPCIÓN Y MEJORA CONTINUA"
            title={`Evaluación de Satisfacción Docente (${sc.encuestasRespondidas || 0} respuestas)`}
            description="Resultados consolidados de percepción logística, pertinencia académica, valoración de ponencias y demandas temáticas."
            actions={
              canEdit ? (
                <>
                  <input
                    ref={surveyInputRef}
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={handleImportSurveyExcel}
                    className="sr-only"
                    aria-label="Importar archivo Excel de encuesta Microsoft Forms"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={importingSurvey}
                    leftIcon={<Upload className="size-4" aria-hidden="true" />}
                    onClick={() => surveyInputRef.current?.click()}
                  >
                    Importar Encuesta Forms
                  </Button>
                </>
              ) : null
            }
          >
            {currentEdition.surveyMetrics.length === 0 &&
            currentEdition.topicClusters.length === 0 ? (
              <EmptyState
                icon={<Star aria-hidden="true" />}
                title="Sin resultados de encuesta registrados"
                description="Importa el archivo Excel exportado desde Microsoft Forms para visualizar la matriz Likert y el radar temático."
              />
            ) : (
              <div className="space-y-4">
                {currentEdition.surveyMetrics.length > 0 ? (
                  <MetrikDataTable
                    columns={surveyColumns}
                    data={currentEdition.surveyMetrics}
                    pageSize={15}
                    stackOnMobile
                    resetKey={currentEdition.id}
                    searchFn={(m, q) =>
                      m.label.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)
                    }
                    searchPlaceholder="Buscar indicador o dimensión evaluada..."
                    searchAriaLabel="Buscar indicador de satisfacción"
                  />
                ) : null}
              </div>
            )}
          </MetrikSectionCard>

          {currentEdition.topicClusters.length > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <MetrikSectionCard
                eyebrow="DEMANDA FORMATIVA"
                title="Radar de Temas Más Solicitados para la Próxima Jornada"
                description="Agrupación temática automática de las propuestas abiertas de los investigadores."
              >
                <div className="space-y-3">
                  {currentEdition.topicClusters.map((tc) => {
                    const max = Math.max(1, currentEdition.topicClusters[0]?.count ?? 1);
                    const pct = Math.round((tc.count / max) * 100);
                    return (
                      <div key={tc.topic} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-fg break-words">{tc.topic}</span>
                          <span className="font-mono font-semibold text-fg-muted shrink-0 tabular-nums">
                            {tc.count} menciones
                          </span>
                        </div>
                        <Progress value={pct} tone="warning" />
                      </div>
                    );
                  })}
                </div>
              </MetrikSectionCard>

              <MetrikSectionCard
                eyebrow="INSUMOS CUALITATIVOS"
                title="Voz de los Docentes: Temas Propuestos y Sugerencias"
                description="Propuestas temáticas y recomendaciones abiertas registradas por los asistentes."
              >
                <div className="space-y-3">
                  <MetrikSearchInput
                    value={topicSearch}
                    onChange={setTopicSearch}
                    placeholder="Filtrar propuestas (ej. IA, patentes, Scopus, flexibilidad)..."
                    ariaLabel="Filtrar propuestas temáticas y sugerencias"
                  />

                  <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                    {filteredFutureTopics.map((topic, idx) => (
                      <div
                        key={`topic-${idx}`}
                        className="flex items-start gap-2 rounded-lg border border-border bg-bg/70 px-3 py-2 text-xs text-fg"
                      >
                        <Lightbulb
                          className="size-3.5 text-amber-600 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span className="break-words">{topic}</span>
                      </div>
                    ))}

                    {filteredSuggestions.map((sugg, idx) => (
                      <div
                        key={`sugg-${idx}`}
                        className="flex items-start gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-fg-muted"
                      >
                        <MessageSquare
                          className="size-3.5 text-info shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span className="break-words">{sugg}</span>
                      </div>
                    ))}

                    {filteredFutureTopics.length === 0 && filteredSuggestions.length === 0 ? (
                      <EmptyState
                        icon={<Sparkles aria-hidden="true" />}
                        title="Sin coincidencias"
                        description="Ninguna propuesta coincide con el término buscado."
                      />
                    ) : null}
                  </div>
                </div>
              </MetrikSectionCard>
            </div>
          ) : null}
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB 5: PIEZAS GRÁFICAS, AFICHE OFICIAL Y PROGRAMACIÓN PDF        */}
        {/* ================================================================ */}
        <TabsContent value="archivos" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <MetrikSectionCard
              eyebrow="IDENTIDAD VISUAL"
              title="Pieza Gráfica / Invitación Oficial"
              description="Afiche institucional de convocatoria y divulgación de la edición."
              actions={
                canEdit ? (
                  <>
                    <input
                      ref={posterInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleUploadAsset('poster', e)}
                      className="sr-only"
                      aria-label="Subir afiche oficial de la edición"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      loading={savingCloud}
                      leftIcon={<Upload className="size-4" aria-hidden="true" />}
                      onClick={() => posterInputRef.current?.click()}
                    >
                      Subir Afiche
                    </Button>
                  </>
                ) : null
              }
            >
              {currentEdition.posterUrl ? (
                <div className="flex flex-col items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={currentEdition.posterUrl}
                    alt={`Invitación ${currentEdition.title}`}
                    className="max-w-full max-h-[540px] w-auto rounded-lg border border-border object-contain"
                  />
                </div>
              ) : (
                <EmptyState
                  icon={<ImageIcon aria-hidden="true" />}
                  title="Sin afiche cargado"
                  description="Aún no se ha cargado el afiche gráfico para esta edición."
                />
              )}
            </MetrikSectionCard>

            <MetrikSectionCard
              eyebrow="MEMORIA DOCUMENTAL"
              title="Documento Oficial de Programación y Ponentes (PDF)"
              description="Agenda oficial descargable y perfiles académicos de los conferencistas."
              actions={
                canEdit ? (
                  <>
                    <input
                      ref={agendaPdfInputRef}
                      type="file"
                      accept=".pdf"
                      onChange={(e) => void handleUploadAsset('agenda', e)}
                      className="sr-only"
                      aria-label="Subir programación PDF de la edición"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      loading={savingCloud}
                      leftIcon={<Upload className="size-4" aria-hidden="true" />}
                      onClick={() => agendaPdfInputRef.current?.click()}
                    >
                      Subir PDF
                    </Button>
                  </>
                ) : null
              }
            >
              {currentEdition.agendaPdfUrl ? (
                <div className="space-y-3">
                  <iframe
                    src={currentEdition.agendaPdfUrl}
                    title="Programación PDF"
                    className="w-full h-[490px] rounded-lg border border-border"
                  />
                  <div className="flex justify-end">
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      rightIcon={<ExternalLink className="size-3.5" aria-hidden="true" />}
                    >
                      <a
                        href={currentEdition.agendaPdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Abrir PDF en pestaña nueva
                      </a>
                    </Button>
                  </div>
                </div>
              ) : (
                <EmptyState
                  icon={<FileText aria-hidden="true" />}
                  title="Sin PDF de programación"
                  description="Aún no se ha cargado el PDF de agenda para esta edición."
                />
              )}
            </MetrikSectionCard>
          </div>
        </TabsContent>
      </Tabs>

      {/* ==================================================================== */}
      {/* SHEET 1: CREAR NUEVA EDICIÓN                                         */}
      {/* ==================================================================== */}
      {newEditionSheet}

      {/* ==================================================================== */}
      {/* SHEET 2: AGREGAR CONFERENCIA O ACTIVIDAD EN AGENDA                   */}
      {/* ==================================================================== */}
      <MetrikResponsiveSheet
        open={showAddSessionModal}
        onOpenChange={setShowAddSessionModal}
        eyebrow={currentEdition.editionLabel.toUpperCase()}
        title="Agregar Conferencia o Actividad"
        description="Incorpora un bloque académico a la programación oficial de la jornada."
        desktopClassName="sm:max-w-lg"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAddSessionModal(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              form="add-session-form"
              variant="primary"
              loading={savingCloud}
            >
              Guardar en Agenda
            </Button>
          </>
        }
      >
        <form id="add-session-form" onSubmit={handleAddSession} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="sess-day" required>
                Día
              </Label>
              <Input
                id="sess-day"
                required
                placeholder="Ej: Día 1 — 18 de junio"
                value={newSessionForm.day}
                onChange={(e) => setNewSessionForm({ ...newSessionForm, day: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sess-time" required>
                Horario
              </Label>
              <Input
                id="sess-time"
                required
                placeholder="9:00 a.m. – 10:00 a.m."
                value={newSessionForm.time}
                onChange={(e) => setNewSessionForm({ ...newSessionForm, time: e.target.value })}
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="sess-type">Tipo de bloque</Label>
              <Select
                value={newSessionForm.type}
                onValueChange={(val) =>
                  setNewSessionForm({
                    ...newSessionForm,
                    type: val as JornadaSession['type'],
                  })
                }
              >
                <SelectTrigger id="sess-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SESSION_TYPE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sess-title" required>
              Título de la conferencia / actividad
            </Label>
            <Input
              id="sess-title"
              required
              value={newSessionForm.title}
              onChange={(e) => setNewSessionForm({ ...newSessionForm, title: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="sess-speaker" required>
                Ponente(s) / Facilitador(es)
              </Label>
              <Input
                id="sess-speaker"
                required
                value={newSessionForm.speaker}
                onChange={(e) => setNewSessionForm({ ...newSessionForm, speaker: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sess-speaker-role">Perfil breve del ponente</Label>
              <Input
                id="sess-speaker-role"
                value={newSessionForm.speakerRole}
                onChange={(e) =>
                  setNewSessionForm({ ...newSessionForm, speakerRole: e.target.value })
                }
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sess-objective">Objetivo formativo</Label>
            <Textarea
              id="sess-objective"
              rows={3}
              value={newSessionForm.objective}
              onChange={(e) =>
                setNewSessionForm({ ...newSessionForm, objective: e.target.value })
              }
            />
          </div>
        </form>
      </MetrikResponsiveSheet>

      {/* ==================================================================== */}
      {/* SHEET 3: REGISTRAR PARTICIPANTE MANUAL                               */}
      {/* ==================================================================== */}
      <MetrikResponsiveSheet
        open={showAddParticipantModal}
        onOpenChange={setShowAddParticipantModal}
        eyebrow={currentEdition.editionLabel.toUpperCase()}
        title="Registrar Participante"
        description="Registro nominal de asistencia, evaluación y horas acreditables."
        desktopClassName="sm:max-w-lg"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAddParticipantModal(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              form="add-participant-form"
              variant="primary"
              loading={savingCloud}
            >
              Guardar Participante
            </Button>
          </>
        }
      >
        <form
          id="add-participant-form"
          onSubmit={handleAddManualParticipant}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="part-doc" required>
                Documento de identidad
              </Label>
              <Input
                id="part-doc"
                required
                value={newPartForm.documento}
                onChange={(e) => setNewPartForm({ ...newPartForm, documento: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-rol" required>
                Rol institucional
              </Label>
              <Select
                value={newPartForm.rol}
                onValueChange={(val) => setNewPartForm({ ...newPartForm, rol: val })}
              >
                <SelectTrigger id="part-rol">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Profesor">Profesor</SelectItem>
                  <SelectItem value="Administrativo">Administrativo</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="part-name" required>
              Nombre completo
            </Label>
            <Input
              id="part-name"
              required
              value={newPartForm.nombre}
              onChange={(e) => setNewPartForm({ ...newPartForm, nombre: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="part-email" required>
                Correo institucional
              </Label>
              <Input
                id="part-email"
                type="email"
                required
                value={newPartForm.correo}
                onChange={(e) => setNewPartForm({ ...newPartForm, correo: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-sede" required>
                Sede
              </Label>
              <Select
                value={newPartForm.sede}
                onValueChange={(val) => setNewPartForm({ ...newPartForm, sede: val })}
              >
                <SelectTrigger id="part-sede">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Barranquilla">Barranquilla</SelectItem>
                  <SelectItem value="Cúcuta">Cúcuta</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="part-facultad">Facultad / Unidad Oficial</Label>
              <Select
                value={newPartForm.facultad}
                onValueChange={(val) => setNewPartForm({ ...newPartForm, facultad: val })}
              >
                <SelectTrigger id="part-facultad">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OFFICIAL_UNISIMON_FACULTIES.map((f) => (
                    <SelectItem key={f} value={f}>
                      {f}
                    </SelectItem>
                  ))}
                  {TRANSVERSAL_INSTITUTIONAL_UNITS.map((u) => (
                    <SelectItem key={u} value={u}>
                      {u}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-grupo">Grupo de investigación</Label>
              <Input
                id="part-grupo"
                value={newPartForm.grupo}
                onChange={(e) => setNewPartForm({ ...newPartForm, grupo: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-score">Puntaje evaluación (/20)</Label>
              <Input
                id="part-score"
                type="number"
                min={0}
                max={20}
                step="0.1"
                value={newPartForm.puntajeEvaluacion}
                onChange={(e) =>
                  setNewPartForm({ ...newPartForm, puntajeEvaluacion: e.target.value })
                }
              />
            </div>
          </div>

          <div className="rounded-xl border border-border bg-bg p-3.5 space-y-2.5">
            <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
              Acreditación de bloques horarios
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="chk-dia1"
                  checked={newPartForm.asistenciaDia1}
                  onCheckedChange={(checked) =>
                    setNewPartForm({ ...newPartForm, asistenciaDia1: checked === true })
                  }
                />
                <Label htmlFor="chk-dia1" className="cursor-pointer">
                  Día 1 (3h)
                </Label>
              </div>

              <div className="flex items-center gap-2">
                <Checkbox
                  id="chk-dia2"
                  checked={newPartForm.asistenciaDia2}
                  onCheckedChange={(checked) =>
                    setNewPartForm({ ...newPartForm, asistenciaDia2: checked === true })
                  }
                />
                <Label htmlFor="chk-dia2" className="cursor-pointer">
                  Día 2 (3h)
                </Label>
              </div>

              <div className="flex items-center gap-2">
                <Checkbox
                  id="chk-eval"
                  checked={newPartForm.evaluacionCompletada}
                  onCheckedChange={(checked) =>
                    setNewPartForm({ ...newPartForm, evaluacionCompletada: checked === true })
                  }
                />
                <Label htmlFor="chk-eval" className="cursor-pointer">
                  Evaluación (3h)
                </Label>
              </div>
            </div>
          </div>
        </form>
      </MetrikResponsiveSheet>

      {/* ==================================================================== */}
      {/* SHEET 4: FICHA DETALLE DE PARTICIPANTE                               */}
      {/* ==================================================================== */}
      <MetrikResponsiveSheet
        open={Boolean(selectedParticipant)}
        onOpenChange={(open) => {
          if (!open) setSelectedParticipant(null);
        }}
        eyebrow={`${currentEdition.editionLabel.toUpperCase()} (${currentEdition.year})`}
        title={selectedParticipant?.nombre ?? 'Ficha de Participante'}
        description={
          selectedParticipant
            ? `${selectedParticipant.rol} · Sede ${selectedParticipant.sede}`
            : undefined
        }
        desktopClassName="sm:max-w-md"
        footer={
          selectedParticipant ? (
            <>
              <MetrikNativeShareButton
                title={`Acreditación ${selectedParticipant.nombre} — ${currentEdition.editionLabel}`}
                text={[
                  `Participante: ${selectedParticipant.nombre} (Doc: ${selectedParticipant.documento})`,
                  `Edición: ${currentEdition.editionLabel} (${currentEdition.year})`,
                  `Facultad: ${shortFac(selectedParticipant.facultad)} · Sede ${selectedParticipant.sede}`,
                  `Horas acreditadas: ${selectedParticipant.horasAcumuladas}h / ${currentEdition.totalHours}h`,
                  `Estado: ${selectedParticipant.cumpleCertificacion ? 'CERTIFICABLE' : 'PENDIENTE DE REQUISITO'}`,
                ].join('\n')}
                label="Compartir ficha"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => setSelectedParticipant(null)}
              >
                Cerrar
              </Button>
            </>
          ) : null
        }
      >
        {selectedParticipant ? (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between rounded-xl border border-border bg-bg p-3.5">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Estado de Certificación
                </div>
                <div className="font-display text-lg font-bold tabular-nums text-fg mt-0.5">
                  {selectedParticipant.horasAcumuladas}h acumuladas
                </div>
              </div>
              <Badge
                tone={selectedParticipant.cumpleCertificacion ? 'success' : 'danger'}
                size="md"
                dot
              >
                {selectedParticipant.cumpleCertificacion ? 'Certificable' : 'No cumple'}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg border border-border p-3">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Documento
                </div>
                <div className="font-mono text-xs font-semibold text-fg mt-1">
                  {selectedParticipant.documento || '—'}
                </div>
              </div>

              <div className="rounded-lg border border-border p-3">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Correo Institucional
                </div>
                <div className="font-mono text-xs text-fg break-all mt-1">
                  {selectedParticipant.correo || '—'}
                </div>
              </div>

              <div className="rounded-lg border border-border p-3 sm:col-span-2">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Facultad y Grupo de Investigación
                </div>
                <div className="font-medium text-fg mt-1">
                  {shortFac(selectedParticipant.facultad)}
                </div>
                <div className="text-xs text-fg-muted mt-0.5">{selectedParticipant.grupo}</div>
              </div>
            </div>

            <div className="rounded-xl border border-border p-3.5 space-y-2">
              <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                Desglose de Asistencia y Evaluación
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-fg-muted">Asistencia Día 1 (3h)</span>
                <Badge tone={selectedParticipant.asistenciaDia1 ? 'success' : 'neutral'} size="sm">
                  {selectedParticipant.asistenciaDia1 ? 'Registrada' : 'No registra'}
                </Badge>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-fg-muted">Asistencia Día 2 (3h)</span>
                <Badge tone={selectedParticipant.asistenciaDia2 ? 'success' : 'neutral'} size="sm">
                  {selectedParticipant.asistenciaDia2 ? 'Registrada' : 'No registra'}
                </Badge>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-fg-muted">Evaluación Diagnóstica (3h)</span>
                <Badge
                  tone={selectedParticipant.evaluacionCompletada ? 'info' : 'neutral'}
                  size="sm"
                >
                  {selectedParticipant.evaluacionCompletada
                    ? selectedParticipant.puntajeEvaluacion !== null
                      ? `${selectedParticipant.puntajeEvaluacion} / 20`
                      : 'Completada'
                    : 'Pendiente'}
                </Badge>
              </div>
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </MetrikPageShell>
  );
}
