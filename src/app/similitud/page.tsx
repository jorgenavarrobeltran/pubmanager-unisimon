'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Download,
  ExternalLink,
  FileSearch,
  FileText,
  FolderOpen,
  Inbox,
  List,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  TrendingDown,
  Upload,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import { canViewProfessorFinancialInvestment } from '@/lib/roleAccessMatrix';
import {
  CANONICAL_FACULTIES,
  OFFICIAL_FACULTY_ASSIGNMENTS,
  normalizeCanonicalFaculty,
  type ScientificArticle,
  type SimilarityStatus,
} from '@/lib/articlesTypesAndConstants';
import { normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import { logExportDownload } from '@/lib/exportAuditClient';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import {
  buildVigenciaItemsFromCounts,
  formatVigenciaSelectionLabel,
  matchesVigenciaYear,
  parseInitialVigenciaYears,
  serializeVigenciaYears,
  toggleVigenciaYear,
} from '@/lib/vigenciaMultiSelect';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Checkbox,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Input,
  Label,
  METRIK_CHART_AXIS_TICK,
  METRIK_CHART_COLORS,
  METRIK_CHART_TOOLTIP_STYLE,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikCrossFilterCard,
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
  MetrikVigenciaBar,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsTrigger,
  Textarea,
  toast,
  type MetrikBadgeTone,
  type MetrikKpiItem,
  type MetrikSegmentTone,
} from '@/components/ui/metrik-patterns';

interface CompilatioRecord {
  id: string;
  docHash: string;
  year: number;
  sourceFile: string;
  collectionId: string;
  collectionLabel: string;
  faculty: string;
  docType:
    | 'Artículo Científico'
    | 'Capítulo de Libro'
    | 'Tesis Posgrado / Doctoral'
    | 'Trabajo de Grado / Proyecto'
    | string;
  fileName: string;
  inferredAuthor?: string | null;
  depositorRaw: string;
  reviewerName: string;
  suspiciousPct: number | null;
  similarityPct: number | null;
  aiPct: number | null;
  unrecognizedLangPct: number | null;
  status: 'APROBADO_SIMILITUD' | 'REQUIERE_AJUSTES' | 'EN_PROCESO' | string;
  software: string;
}

interface CompilatioImprovementCase {
  work: string;
  docType: string;
  beforeLabel: string;
  afterLabel: string;
  beforeVal: number;
  afterVal: number;
  metric: string;
  reviewer: string;
}

interface CollectionSummaryRow {
  collectionId: string;
  collectionLabel: string;
  shortLabel: string;
  faculty: string;
  reviewerName: string;
  total: number;
  evaluated: number;
  aprobados: number;
  ajustes: number;
  avgSim: number | null;
  avgAi: number | null;
  avgSusp: number | null;
}

interface FacultyAssignmentSummaryRow {
  key: string;
  professionalName: string;
  professionalEmail: string;
  canonicalFaculty: string;
  facultyLabel: string;
  campus: string;
  compCount: number;
  atendidos: number;
  enCola: number;
  isTransversal?: boolean;
}

type SimilitudTab =
  | 'compilatio_dashboard'
  | 'bandeja'
  | 'compilatio_list'
  | 'indicadores';

const SCOPE_VALUES = ['ALL', 'ARTICLES', 'THESES'] as const;
type CompScope = (typeof SCOPE_VALUES)[number];

const COMP_STATUS_VALUES = [
  'all',
  'aprobado',
  'ajustes',
  'alerta_ia',
  'en_proceso',
  'sim_0_5',
  'sim_5_10',
  'sim_10_20',
  'ia_0_10',
  'ia_10_25',
  'ia_25_50',
  'ia_gt_50',
  'ia_none',
] as const;
type CompStatusFilter = (typeof COMP_STATUS_VALUES)[number];

const COMP_STATUS_LABELS: Record<CompStatusFilter, string> = {
  all: 'Todos los dictámenes',
  aprobado: 'Cumplen similitud (≤ 20%)',
  ajustes: 'Superaron 20% similitud',
  alerta_ia: 'Escritura IA > 30%',
  en_proceso: 'En proceso de calificación',
  sim_0_5: 'Similitud 0% – 5% (Óptimo)',
  sim_5_10: 'Similitud 5.1% – 10% (Bajo)',
  sim_10_20: 'Similitud 10.1% – 20% (Apto)',
  ia_0_10: 'IA potencial 0% – 10% (Bajo)',
  ia_10_25: 'IA potencial 10.1% – 25% (Moderado)',
  ia_25_50: 'IA potencial 25.1% – 50% (Seguimiento)',
  ia_gt_50: 'IA potencial > 50% (Alerta ética)',
  ia_none: 'Sin detector IA activo',
};

const STATUS_BADGE_META: Record<
  SimilarityStatus,
  { label: string; tone: MetrikBadgeTone }
> = {
  NO_SOLICITADO: { label: 'Sin activar', tone: 'neutral' },
  SOLICITADO: { label: 'Solicitado (Pendiente)', tone: 'info' },
  EN_REVISION: { label: 'En revisión Compilatio', tone: 'info' },
  DEVUELTO_FORMAL: {
    label: 'Devuelto (Ajuste Formal · Sin gastar intento)',
    tone: 'warning',
  },
  REQUIERE_AJUSTES: { label: 'Requiere ajustes (> 20%)', tone: 'warning' },
  APROBADO: { label: 'Aprobado (≤ 20%)', tone: 'success' },
  RECHAZADO_MAX_INTENTOS: { label: 'Cerrado (Tope 3 intentos)', tone: 'danger' },
  RECHAZADO_PUBLICACIONES: { label: 'Rechazado en Publicaciones', tone: 'danger' },
};

type CreateRequestMode = 'new_article' | 'existing_article' | 'direct_compilatio';

const shortFaculty = (f: string) =>
  normalizeUnisimonFaculty(f, '', {
    allowTransversal: true,
    fallback: (f || '').replace(/\s*\(Todas las Facultades\)/, ''),
  });

function matchesCompStatusFilter(r: CompilatioRecord, status: CompStatusFilter): boolean {
  switch (status) {
    case 'all':
      return true;
    case 'aprobado':
      return r.similarityPct != null && r.similarityPct <= 20;
    case 'ajustes':
      return r.similarityPct != null && r.similarityPct > 20;
    case 'alerta_ia':
      return r.aiPct != null && r.aiPct > 30;
    case 'en_proceso':
      return r.similarityPct == null;
    case 'sim_0_5':
      return r.similarityPct != null && r.similarityPct <= 5;
    case 'sim_5_10':
      return r.similarityPct != null && r.similarityPct > 5 && r.similarityPct <= 10;
    case 'sim_10_20':
      return r.similarityPct != null && r.similarityPct > 10 && r.similarityPct <= 20;
    case 'ia_0_10':
      return r.aiPct != null && r.aiPct <= 10;
    case 'ia_10_25':
      return r.aiPct != null && r.aiPct > 10 && r.aiPct <= 25;
    case 'ia_25_50':
      return r.aiPct != null && r.aiPct > 25 && r.aiPct <= 50;
    case 'ia_gt_50':
      return r.aiPct != null && r.aiPct > 50;
    case 'ia_none':
      return r.aiPct == null;
    default:
      return true;
  }
}

function parseCompilatioCsvText(raw: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;
  const clean = raw.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cur);
      cur = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cur);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur !== '' || row.length > 0) {
    row.push(cur);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  return rows;
}

function parseCompilatioNum(v: string | undefined): number | null {
  if (!v) return null;
  const s = v.trim().replace(',', '.');
  if (!s || s === '-' || s === '—') return null;
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

function inferCollectionFromFile(fileName: string) {
  const f = fileName.toLowerCase();
  if (f.includes('apc_ingenierias'))
    return {
      id: 'apc_ingenierias_2026',
      label: 'APC Ingenierías 2026',
      faculty: 'Facultad de Ingenierías',
    };
  if (f.includes('similitud_ingenierias'))
    return {
      id: 'similitud_ingenierias_2026',
      label: 'Similitud Ingenierías 2026',
      faculty: 'Facultad de Ingenierías',
    };
  if (f.includes('papers'))
    return {
      id: 'papers_ingenierias_2026',
      label: 'Papers Investigación (Ingenierías)',
      faculty: 'Facultad de Ingenierías',
    };
  if (f.includes('fan'))
    return {
      id: 'solicitudes_fan_2026',
      label: 'Solicitudes FAN (Administración y Negocios)',
      faculty: 'Administración y Negocios',
    };
  if (f.includes('ciencias_sociales'))
    return {
      id: 'ciencias_sociales_2026',
      label: 'Ciencias Sociales',
      faculty: 'Ciencias Jurídicas y Sociales',
    };
  if (f.includes('basica') || f.includes('biomedica'))
    return {
      id: 'ciencias_basicas_biomedicas_2026_2',
      label: 'Ciencias Básicas y Biomédicas (2026-2)',
      faculty: 'Ciencias Básicas y Biomédicas',
    };
  if (f.includes('doctorado_en_ciencias_de_la_educacion'))
    return {
      id: 'doctorado_educacion_2026',
      label: 'Doctorado en Ciencias de la Educación',
      faculty: 'Departamento de Ciencias Sociales y Humanas',
    };
  if (f.includes('doctorado_de_psicologia'))
    return {
      id: 'doctorado_psicologia_2026',
      label: 'Doctorado en Psicología',
      faculty: 'Ciencias Jurídicas y Sociales',
    };
  if (f.includes('doctorados'))
    return {
      id: 'doctorados_general_2026',
      label: 'Doctorados — General',
      faculty: 'Posgrados — Doctorados Institucionales',
    };
  if (f.includes('maestria'))
    return {
      id: 'maestria_talento_humano_2026',
      label: 'Maestría en Gerencia del Talento Humano',
      faculty: 'Administración y Negocios',
    };
  if (f.includes('sin_ia'))
    return {
      id: 'otros_trabajos_sin_ia_2026',
      label: 'Otros Trabajos (Revisión Similitud Clásica)',
      faculty: 'Multifacultad (Salud, Jurídicas y Educación)',
    };
  const cleanLabel = fileName
    .replace(/_results\.csv$/i, '')
    .replace(/\.csv$/i, '')
    .replace(/_/g, ' ');
  return {
    id: cleanLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    label: cleanLabel.charAt(0).toUpperCase() + cleanLabel.slice(1),
    faculty: 'Multifacultad USB',
  };
}

function normalizeReviewerName(raw: string): string {
  const s = (raw || '').trim();
  const u = s
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (u.includes('ALEJANDRO') && u.includes('CORRALES')) return 'Alejandro Corrales Barrera';
  if (u.includes('JUAN FERNANDO') || u.includes('PINERES')) return 'Juan Fernando Piñerez Pérez';
  if (u.includes('YESSICA') && u.includes('MUNOZ')) return 'Yessica del Carmen Muñoz Reyes';
  if (u.includes('PSICOGENTE') || (u.includes('HEIDY') && u.includes('BORJA')))
    return 'Heidy Milena Borja Vargas';
  if (u.includes('EDUCACION Y HUMANISMO') || (u.includes('JAIR') && u.includes('PADILLA')))
    return 'Jair Antonio Padilla García';
  if (u.includes('WENDY') && u.includes('ALMENDRALES')) return 'Wendy Johana Almendrales Escobar';
  if (u.includes('DANILO') && u.includes('VALENZUELA')) return 'Danilo Valenzuela Luna';
  if (u.includes('SHARON') && u.includes('BENITEZ')) return 'Sharon Andrea Benítez Ayala';
  if (u.includes('FERNANDO') && u.includes('PENARANDA')) return 'Fernando Alberto Peñaranda';
  if (u.includes('JORGE') && u.includes('NAVARRO')) return 'Jorge Armando Navarro Beltrán';
  if (!s) return 'Equipo Editorial Unisimón';
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function classifyDocType(docTitle: string, sourceFile: string): string {
  const fn = docTitle.toLowerCase();
  const sf = sourceFile.toLowerCase();
  if (
    sf.includes('doctorado') ||
    fn.includes('tesis doctoral') ||
    fn.startsWith('tesis ') ||
    fn.startsWith('documento tesis')
  ) {
    return 'Tesis Posgrado / Doctoral';
  }
  if (
    sf.includes('maestria') ||
    fn.includes('trabajo de grado') ||
    fn.startsWith('trabajo -') ||
    fn.startsWith('proyecto -') ||
    fn.includes('formacion para la investigacion') ||
    fn.includes('formación para la investigación')
  ) {
    return 'Trabajo de Grado / Proyecto';
  }
  if (fn.includes('capitulo') || fn.includes('capítulo')) {
    return 'Capítulo de Libro';
  }
  return 'Artículo Científico';
}

function getCompRecordYear(c: CompilatioRecord): number {
  return c.year || 2026;
}

function getSimilarityRequestYear(a: ScientificArticle): number {
  return (
    a.year ||
    (a.similarityService?.requestedAt
      ? Number(a.similarityService.requestedAt.slice(0, 4)) || 2026
      : a.createdAt
        ? Number(a.createdAt.slice(0, 4)) || 2026
        : 2026)
  );
}

function readInitialSimilitudTab(): '' | SimilitudTab {
  const raw = readInitialUrlParam<string>('tab', '').toLowerCase();
  if (!raw) return '';
  if (raw === 'encargos' || raw === 'solicitudes' || raw === 'bandeja') return 'bandeja';
  if (
    raw === 'registro' ||
    raw === 'list' ||
    raw === 'historico' ||
    raw === 'seguimiento' ||
    raw === 'compilatio_list'
  ) {
    return 'compilatio_list';
  }
  if (raw === 'compilatio_dashboard') return 'compilatio_dashboard';
  if (raw === 'indicadores') return 'indicadores';
  return '';
}

export default function SimilitudModulePage() {
  const { profile, loading: authLoading, accessLevel } = useAuth();
  const canEdit = accessLevel('similitud') === 'full';
  const canCreateEncargo = canEdit || profile?.role === 'coord_proyectos';
  const isExecutiveSimilitud = canViewProfessorFinancialInvestment(
    profile?.role,
    profile?.email,
  );
  const canImportCsv =
    canEdit && (isExecutiveSimilitud || profile?.role === 'asistente');
  const myEmail = (profile?.email || '').toLowerCase().trim();

  // Accessible hidden file input refs
  const csvInputRef = useRef<HTMLInputElement>(null);
  const reviewPdfInputRef = useRef<HTMLInputElement>(null);
  const newAttemptInputRef = useRef<HTMLInputElement>(null);
  const createReportInputRef = useRef<HTMLInputElement>(null);
  const createManuscriptInputRef = useRef<HTMLInputElement>(null);

  // URL-synced navigation & filters
  const [userTab, setUserTab] = useState<'' | SimilitudTab>(readInitialSimilitudTab);
  const defaultSimilitudTab: SimilitudTab =
    authLoading && !profile
      ? 'compilatio_dashboard'
      : isExecutiveSimilitud
        ? 'compilatio_dashboard'
        : 'bandeja';
  const rawResolvedTab: SimilitudTab = userTab || defaultSimilitudTab;
  const activeTab: SimilitudTab =
    !authLoading &&
    !isExecutiveSimilitud &&
    (rawResolvedTab === 'compilatio_dashboard' || rawResolvedTab === 'indicadores')
      ? 'bandeja'
      : rawResolvedTab;
  const setActiveTab = useCallback((next: SimilitudTab) => {
    setUserTab(next);
  }, []);
  const [selectedYears, setSelectedYears] = useState<string[]>(() =>
    parseInitialVigenciaYears('year'),
  );
  const [compScope, setCompScope] = useState<CompScope>(() =>
    readInitialUrlParam<CompScope>('scope', 'ALL', SCOPE_VALUES),
  );
  const [compCollectionFilter, setCompCollectionFilter] = useState<string>(() =>
    readInitialUrlParam<string>('col', 'all'),
  );
  const [compReviewerFilter, setCompReviewerFilter] = useState<string>(() =>
    readInitialUrlParam<string>('rev', 'all'),
  );
  const [compStatusFilter, setCompStatusFilter] = useState<CompStatusFilter>(() =>
    readInitialUrlParam<CompStatusFilter>('dictamen', 'all', COMP_STATUS_VALUES),
  );
  const [statusFilter, setStatusFilter] = useState<string>(() =>
    readInitialUrlParam<string>('status', 'all'),
  );
  const [facultyFilter, setFacultyFilter] = useState<string>(() =>
    readInitialUrlParam<string>('fac', 'all'),
  );
  const [campusFilter, setCampusFilter] = useState<string>(() =>
    readInitialUrlParam<string>('sede', 'all'),
  );

  const serializedYears = useMemo(
    () => serializeVigenciaYears(selectedYears, 'ALL'),
    [selectedYears],
  );
  const vigenciaLabel = useMemo(
    () => formatVigenciaSelectionLabel(selectedYears),
    [selectedYears],
  );

  // Sync filters to browser address bar without cascading setState
  useEffect(() => {
    if (authLoading) return;
    syncParamsToUrl(
      {
        tab: activeTab,
        year: serializeVigenciaYears(selectedYears, 'ALL'),
        scope: compScope,
        fac: facultyFilter,
        status: statusFilter,
        sede: campusFilter,
        col: compCollectionFilter,
        rev: compReviewerFilter,
        dictamen: compStatusFilter,
      },
      {
        tab: defaultSimilitudTab,
        year: 'ALL',
        scope: 'ALL',
        fac: 'all',
        status: 'all',
        sede: 'all',
        col: 'all',
        rev: 'all',
        dictamen: 'all',
      },
    );
  }, [
    activeTab,
    defaultSimilitudTab,
    selectedYears,
    compScope,
    facultyFilter,
    statusFilter,
    campusFilter,
    compCollectionFilter,
    compReviewerFilter,
    compStatusFilter,
    authLoading,
  ]);

  // Compilatio Store State (loaded from /api/cloud-store?module=compilatio)
  const [compRecords, setCompRecords] = useState<CompilatioRecord[]>([]);
  const [improvementCases, setImprovementCases] = useState<CompilatioImprovementCase[]>([]);
  const [importingCsv, setImportingCsv] = useState(false);

  // Articles Trazabilidad State (bidirectional workflow via /api/articles)
  const [articles, setArticles] = useState<ScientificArticle[]>([]);
  const [loading, setLoading] = useState(true);

  // RBAC default assignment filter derived in render (zero useEffect cascading render)
  const myAssignment = useMemo(
    () =>
      OFFICIAL_FACULTY_ASSIGNMENTS.find((f) => f.professionalEmail.toLowerCase() === myEmail) ||
      null,
    [myEmail],
  );
  const defaultOnlyMyAssigned = Boolean(
    myAssignment &&
      (profile?.role === 'editor_revista' ||
        profile?.role === 'editor_libros' ||
        profile?.role === 'gestor_mentoria'),
  );
  const [onlyMyAssignedOverride, setOnlyMyAssignedOverride] = useState<boolean | null>(null);
  const onlyMyAssigned = onlyMyAssignedOverride ?? defaultOnlyMyAssigned;

  // Selected request Sheet state (review / attempts)
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pctInput, setPctInput] = useState('');
  const [reviewAiPctInput, setReviewAiPctInput] = useState('');
  const [obsInput, setObsInput] = useState('');
  const [reportFile, setReportFile] = useState<{ url: string; fileName: string } | null>(null);
  const [newAttemptNotes, setNewAttemptNotes] = useState('');
  const [newAttemptFile, setNewAttemptFile] = useState<{ url: string; fileName: string } | null>(
    null,
  );
  const [formalReturnOpen, setFormalReturnOpen] = useState(false);
  const [formalReturnComments, setFormalReturnComments] = useState('');
  const [uploadingKind, setUploadingKind] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Create request Sheet state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createMode, setCreateMode] = useState<CreateRequestMode>('new_article');
  const [existingTargetId, setExistingTargetId] = useState('');
  const [lookupInput, setLookupInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [directDocType, setDirectDocType] = useState<string>('Tesis Posgrado / Doctoral');
  const [directAiPct, setDirectAiPct] = useState<string>('');
  const [directSuspiciousPct, setDirectSuspiciousPct] = useState<string>('');
  const [form, setForm] = useState({
    docId: '',
    authorName: '',
    authorEmail: '',
    campus: 'Barranquilla' as 'Barranquilla' | 'Cúcuta',
    faculty: 'Ciencias de la Salud',
    program: '',
    groupCode: '',
    groupName: '',
    title: '',
    journalName: '',
    issn: '',
    quartile: 'Q1',
    language: 'Inglés',
    authorNotes: '',
    similarityPct: '',
    observations: '',
  });
  const [createManuscriptFile, setCreateManuscriptFile] = useState<{
    url: string;
    fileName: string;
  } | null>(null);
  const [createReportFile, setCreateReportFile] = useState<{
    url: string;
    fileName: string;
  } | null>(null);

  const fetchSimilitudData = useCallback(async () => {
    try {
      const [artRes, compRes] = await Promise.all([
        fetch('/api/articles', { cache: 'no-store' }).catch(() => null),
        fetch('/api/cloud-store?module=compilatio', { cache: 'no-store' }).catch(() => null),
      ]);
      if (artRes && artRes.ok) {
        const data = await artRes.json();
        if (Array.isArray(data.articles)) setArticles(data.articles);
      }
      if (compRes && compRes.ok) {
        const cData = await compRes.json();
        if (Array.isArray(cData.records) && cData.records.length > 0) {
          setCompRecords(cData.records);
        }
        if (Array.isArray(cData.improvementCases) && cData.improvementCases.length > 0) {
          setImprovementCases(cData.improvementCases);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSimilitudData();
  }, [fetchSimilitudData]);

  const reloadData = useCallback(async () => {
    setLoading(true);
    await fetchSimilitudData();
  }, [fetchSimilitudData]);

  const openArticleSheet = useCallback((article: ScientificArticle) => {
    setSelectedId(article.id);
    setPctInput(
      article.similarityService?.latestPercentage != null
        ? String(article.similarityService.latestPercentage)
        : '',
    );
    setReviewAiPctInput('');
    setObsInput('');
    setReportFile(null);
    setNewAttemptNotes('');
    setNewAttemptFile(null);
    setFormalReturnOpen(false);
    setFormalReturnComments('');
  }, []);

  /* ============================================================================
   * COMPILATIO ANALYTICS & SINGLE-PASS AGGREGATION
   * ============================================================================ */
  const isCompilatioTab =
    activeTab === 'compilatio_dashboard' || activeTab === 'compilatio_list';

  const yearFilteredCompRecords = useMemo(
    () =>
      selectedYears.length === 0
        ? compRecords
        : compRecords.filter((r) => matchesVigenciaYear(getCompRecordYear(r), selectedYears)),
    [compRecords, selectedYears],
  );

  const compScopeCounts = useMemo(() => {
    let articlesAndChapters = 0;
    for (const r of yearFilteredCompRecords) {
      if (r.docType === 'Artículo Científico' || r.docType === 'Capítulo de Libro') {
        articlesAndChapters++;
      }
    }
    return {
      total: yearFilteredCompRecords.length,
      articlesAndChapters,
      thesesAndProjects: yearFilteredCompRecords.length - articlesAndChapters,
    };
  }, [yearFilteredCompRecords]);

  const scopedBaseCompRecords = useMemo(() => {
    if (compScope === 'ALL') return compRecords;
    return compRecords.filter((r) => {
      const isArticleOrChapter =
        r.docType === 'Artículo Científico' || r.docType === 'Capítulo de Libro';
      return compScope === 'ARTICLES' ? isArticleOrChapter : !isArticleOrChapter;
    });
  }, [compRecords, compScope]);

  const scopedCompRecords = useMemo(() => {
    if (selectedYears.length === 0) return scopedBaseCompRecords;
    return scopedBaseCompRecords.filter((r) =>
      matchesVigenciaYear(getCompRecordYear(r), selectedYears),
    );
  }, [scopedBaseCompRecords, selectedYears]);

  const compFilteredRecords = useMemo(() => {
    return scopedCompRecords.filter((r) => {
      if (compCollectionFilter !== 'all' && r.collectionId !== compCollectionFilter) return false;
      if (compReviewerFilter !== 'all' && r.reviewerName !== compReviewerFilter) return false;
      if (!matchesCompStatusFilter(r, compStatusFilter)) return false;
      return true;
    });
  }, [scopedCompRecords, compCollectionFilter, compReviewerFilter, compStatusFilter]);

  const compAnalytics = useMemo(() => {
    const base = compFilteredRecords;
    let evaluatedCount = 0;
    let approvedLe20 = 0;
    let exceededGt20 = 0;
    let sumSim = 0;
    let withSuspCount = 0;
    let sumSusp = 0;
    let withAiCount = 0;
    let sumAi = 0;

    let sim0to5 = 0;
    let sim5to10 = 0;
    let sim10to20 = 0;
    let simGt20 = 0;

    let ai0to10 = 0;
    let ai10to25 = 0;
    let ai25to50 = 0;
    let aiGt50 = 0;

    const colMap = new Map<
      string,
      {
        collectionId: string;
        collectionLabel: string;
        faculty: string;
        reviewerName: string;
        total: number;
        evaluated: number;
        aprobados: number;
        ajustes: number;
        sumSim: number;
        cntAi: number;
        sumAi: number;
        cntSusp: number;
        sumSusp: number;
      }
    >();

    const revMap = new Map<
      string,
      {
        reviewer: string;
        shortName: string;
        articulos: number;
        tesisYProyectos: number;
        total: number;
      }
    >();

    for (const r of base) {
      if (r.similarityPct != null) {
        evaluatedCount++;
        sumSim += r.similarityPct;
        if (r.similarityPct <= 20) approvedLe20++;
        else exceededGt20++;

        if (r.similarityPct <= 5) sim0to5++;
        else if (r.similarityPct <= 10) sim5to10++;
        else if (r.similarityPct <= 20) sim10to20++;
        else simGt20++;
      }

      if (r.suspiciousPct != null) {
        withSuspCount++;
        sumSusp += r.suspiciousPct;
      }

      if (r.aiPct != null) {
        withAiCount++;
        sumAi += r.aiPct;
        if (r.aiPct <= 10) ai0to10++;
        else if (r.aiPct <= 25) ai10to25++;
        else if (r.aiPct <= 50) ai25to50++;
        else aiGt50++;
      }

      const colRow = colMap.get(r.collectionId) || {
        collectionId: r.collectionId,
        collectionLabel: r.collectionLabel,
        faculty: r.faculty,
        reviewerName: r.reviewerName,
        total: 0,
        evaluated: 0,
        aprobados: 0,
        ajustes: 0,
        sumSim: 0,
        cntAi: 0,
        sumAi: 0,
        cntSusp: 0,
        sumSusp: 0,
      };
      colRow.total++;
      if (r.similarityPct != null) {
        colRow.evaluated++;
        colRow.sumSim += r.similarityPct;
        if (r.similarityPct <= 20) colRow.aprobados++;
        else colRow.ajustes++;
      }
      if (r.aiPct != null) {
        colRow.cntAi++;
        colRow.sumAi += r.aiPct;
      }
      if (r.suspiciousPct != null) {
        colRow.cntSusp++;
        colRow.sumSusp += r.suspiciousPct;
      }
      colMap.set(r.collectionId, colRow);

      const revKey = r.reviewerName || 'Equipo Editorial';
      const existingRev = revMap.get(revKey);
      if (existingRev) {
        existingRev.total++;
        if (r.docType === 'Artículo Científico' || r.docType === 'Capítulo de Libro') {
          existingRev.articulos++;
        } else {
          existingRev.tesisYProyectos++;
        }
      } else {
        const shortName = revKey
          .replace('Juan Fernando Piñerez Pérez', 'Juan F. Piñerez')
          .replace('Alejandro Corrales Barrera', 'A. Corrales')
          .replace('Yessica del Carmen Muñoz Reyes', 'Y. Muñoz')
          .replace('Heidy Milena Borja Vargas', 'H. Borja')
          .replace('Jair Antonio Padilla García', 'J. Padilla')
          .replace('Wendy Johana Almendrales Escobar', 'W. Almendrales')
          .replace('Danilo Valenzuela Luna', 'D. Valenzuela');
        const isArt = r.docType === 'Artículo Científico' || r.docType === 'Capítulo de Libro';
        revMap.set(revKey, {
          reviewer: revKey,
          shortName,
          articulos: isArt ? 1 : 0,
          tesisYProyectos: isArt ? 0 : 1,
          total: 1,
        });
      }
    }

    const inProcess = base.length - evaluatedCount;
    const approvalRate =
      evaluatedCount > 0 ? Number(((approvedLe20 / evaluatedCount) * 100).toFixed(1)) : 0;
    const avgSim = evaluatedCount > 0 ? Number((sumSim / evaluatedCount).toFixed(2)) : 0;
    const avgSusp = withSuspCount > 0 ? Number((sumSusp / withSuspCount).toFixed(2)) : 0;
    const avgAi = withAiCount > 0 ? Number((sumAi / withAiCount).toFixed(2)) : 0;

    const byCollection: CollectionSummaryRow[] = Array.from(colMap.values())
      .map((c) => ({
        collectionId: c.collectionId,
        collectionLabel: c.collectionLabel,
        shortLabel:
          c.collectionLabel.length > 16
            ? `${c.collectionLabel.slice(0, 15)}…`
            : c.collectionLabel,
        faculty: c.faculty,
        reviewerName: c.reviewerName,
        total: c.total,
        evaluated: c.evaluated,
        aprobados: c.aprobados,
        ajustes: c.ajustes,
        avgSim: c.evaluated > 0 ? Number((c.sumSim / c.evaluated).toFixed(2)) : null,
        avgAi: c.cntAi > 0 ? Number((c.sumAi / c.cntAi).toFixed(2)) : null,
        avgSusp: c.cntSusp > 0 ? Number((c.sumSusp / c.cntSusp).toFixed(2)) : null,
      }))
      .sort((a, b) => b.total - a.total);

    const byReviewer = Array.from(revMap.values()).sort((a, b) => b.total - a.total);

    const simBuckets: Array<{
      id: CompStatusFilter;
      range: string;
      count: number;
      fill: string;
      tone: MetrikSegmentTone;
    }> = [
      {
        id: 'sim_0_5',
        range: '0% – 5% (Óptimo)',
        count: sim0to5,
        fill: METRIK_CHART_COLORS.teal,
        tone: 'success',
      },
      {
        id: 'sim_5_10',
        range: '5.1% – 10% (Bajo)',
        count: sim5to10,
        fill: METRIK_CHART_COLORS.blue,
        tone: 'primary',
      },
      {
        id: 'sim_10_20',
        range: '10.1% – 20% (Apto ≤20%)',
        count: sim10to20,
        fill: METRIK_CHART_COLORS.amber,
        tone: 'info',
      },
      {
        id: 'ajustes',
        range: '> 20% (Requiere ajuste)',
        count: simGt20,
        fill: METRIK_CHART_COLORS.coral,
        tone: 'danger',
      },
    ];

    const aiBuckets: Array<{
      id: CompStatusFilter;
      range: string;
      count: number;
      tone: MetrikSegmentTone;
    }> = [
      { id: 'ia_0_10', range: '0% – 10% (Bajo)', count: ai0to10, tone: 'success' },
      { id: 'ia_10_25', range: '10.1% – 25% (Moderado)', count: ai10to25, tone: 'info' },
      { id: 'ia_25_50', range: '25.1% – 50% (Seguimiento)', count: ai25to50, tone: 'warning' },
      { id: 'ia_gt_50', range: '> 50% (Alerta ética IA)', count: aiGt50, tone: 'danger' },
      {
        id: 'ia_none',
        range: 'Sin detector IA activo',
        count: base.length - withAiCount,
        tone: 'neutral',
      },
    ];

    return {
      total: base.length,
      evaluatedCount,
      inProcess,
      approvedLe20,
      exceededGt20,
      approvalRate,
      avgSim,
      withSuspCount,
      avgSusp,
      withAiCount,
      avgAi,
      byCollection,
      byReviewer,
      simBuckets,
      aiBuckets,
    };
  }, [compFilteredRecords]);

  const uniqueCollections = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of compRecords) {
      if (r.collectionId) m.set(r.collectionId, r.collectionLabel);
    }
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [compRecords]);

  const uniqueReviewers = useMemo(
    () =>
      Array.from(new Set(compRecords.map((r) => r.reviewerName)))
        .filter(Boolean)
        .sort(),
    [compRecords],
  );

  // Import new Compilatio *_results.csv files directly from UI
  const handleImportCompilatioCsv = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImportingCsv(true);
    try {
      const imported: CompilatioRecord[] = [];
      for (const file of Array.from(files)) {
        const raw = await file.text();
        const rows = parseCompilatioCsvText(raw);
        if (rows.length < 2) continue;
        const colMeta = inferCollectionFromFile(file.name);
        for (const r of rows.slice(1)) {
          const docHash = (r[0] || '').trim();
          const fileName = (r[1] || '').replace(/\s+/g, ' ').trim();
          if (!docHash && !fileName) continue;
          const depositorRaw = (r[3] || r[2] || '').trim();
          const reviewerName = normalizeReviewerName(depositorRaw);
          const suspiciousPct = parseCompilatioNum(r[4]);
          const similarityPct = parseCompilatioNum(r[5]);
          const aiPct = parseCompilatioNum(r[6]);
          const unrecognizedLangPct = parseCompilatioNum(r[7]);
          const docType = classifyDocType(fileName, file.name);
          const status =
            similarityPct == null
              ? 'EN_PROCESO'
              : similarityPct <= 20
                ? 'APROBADO_SIMILITUD'
                : 'REQUIERE_AJUSTES';
          imported.push({
            id: docHash || `comp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            docHash,
            year: new Date().getFullYear(),
            sourceFile: file.name,
            collectionId: colMeta.id,
            collectionLabel: colMeta.label,
            faculty: colMeta.faculty,
            docType,
            fileName,
            inferredAuthor: null,
            depositorRaw: depositorRaw || reviewerName,
            reviewerName,
            suspiciousPct,
            similarityPct,
            aiPct,
            unrecognizedLangPct,
            status,
            software: 'Compilatio Magister+',
          });
        }
      }

      if (imported.length === 0) {
        toast.warning('No se encontraron filas válidas de Compilatio en el archivo seleccionado.');
        return;
      }

      const res = await fetch('/api/cloud-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          module: 'compilatio',
          newRecords: imported,
        }),
      });
      if (res.ok) {
        const saved = await res.json();
        if (Array.isArray(saved.records)) setCompRecords(saved.records);
        toast.success(
          `${imported.length} registros de Compilatio procesados y sincronizados (deduplicados por ID SHA-1).`,
        );
      } else {
        toast.error('Error guardando los registros de Compilatio en la nube.');
      }
    } finally {
      setImportingCsv(false);
    }
  };

  const handleExportCompilatioExcel = async () => {
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      const summaryRows = compAnalytics.byCollection.map((c, idx) => ({
        'N°': idx + 1,
        'Carpeta / Colección Compilatio': c.collectionLabel,
        'Facultad / Unidad': c.faculty,
        'Profesional Responsable': c.reviewerName,
        'Total Documentos': c.total,
        Evaluados: c.evaluated,
        'Aprobados (≤ 20%)': c.aprobados,
        'Superaron 20%': c.ajustes,
        '% Similitud Promedio': c.avgSim != null ? `${c.avgSim}%` : '—',
        '% IA Promedio': c.avgAi != null ? `${c.avgAi}%` : '—',
        '% Textos Sospechosos Promedio': c.avgSusp != null ? `${c.avgSusp}%` : '—',
      }));
      const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
      XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen_Colecciones');

      const detailRows = compFilteredRecords.map((r, idx) => ({
        'N°': idx + 1,
        Vigencia: getCompRecordYear(r),
        'ID Documento (SHA-1)': r.docHash,
        'Carpeta / Colección': r.collectionLabel,
        'Facultad / Programa': r.faculty,
        'Tipo de Documento': r.docType,
        'Nombre del Fichero / Obra': r.fileName,
        'Autor Identificado': r.inferredAuthor || '—',
        'Profesional Responsable (Publicaciones)': r.reviewerName,
        '% Similitudes': r.similarityPct != null ? r.similarityPct : 'En proceso',
        '% Textos Potencialmente IA': r.aiPct != null ? r.aiPct : 'No evaluado',
        '% Textos Sospechosos': r.suspiciousPct != null ? r.suspiciousPct : '—',
        '% Idiomas No Reconocidos':
          r.unrecognizedLangPct != null ? r.unrecognizedLangPct : '—',
        'Dictamen Institucional (≤ 20%)':
          r.similarityPct == null
            ? 'En proceso'
            : r.similarityPct <= 20
              ? 'Cumple (≤ 20%)'
              : 'Requiere ajustes (> 20%)',
        'Archivo Fuente': r.sourceFile,
      }));
      const wsDetail = XLSX.utils.json_to_sheet(detailRows);
      XLSX.utils.book_append_sheet(wb, wsDetail, 'Consolidado_Compilatio');

      const fileName = `Consolidado_Similitud_Compilatio_Unisimon_${new Date().toISOString().slice(0, 10)}.xlsx`;
      await downloadStyledInstitutionalWorkbook(wb, fileName, {
        reportTitle:
          'Consolidado de Similitud e Integridad Textual — Compilatio Magister+',
        subtitle: `Vigencia: ${vigenciaLabel} · Universo: ${
          compScope === 'ALL'
            ? 'Todo Compilatio'
            : compScope === 'ARTICLES'
              ? 'Artículos y Libros'
              : 'Tesis y Proyectos'
        }`,
        includeBanner: true,
      });
      logExportDownload({
        moduleKey: 'similitud',
        fileName,
        rowCount: detailRows.length,
        exportFormat: 'xlsx',
        filterSummary: `Compilatio | Vigencia: ${vigenciaLabel} | Universo: ${compScope} | Colección: ${compCollectionFilter} | Dictamen: ${compStatusFilter}`,
      });
      toast.success('Consolidado Compilatio exportado a Excel.');
    } catch {
      toast.error('No fue posible generar el archivo Excel.');
    }
  };

  /* ============================================================================
   * EXISTING ARTICLES TRAZABILIDAD LOGIC (Preserved 100%)
   * ============================================================================ */
  const allSimilarityRequests = useMemo(
    () =>
      articles.filter(
        (a) =>
          a.similarityService?.active ||
          a.similarityService?.latestPercentage != null ||
          Boolean(a.similarityService?.formalReturn) ||
          (a.similarityService?.attempts?.length || 0) > 0,
      ),
    [articles],
  );

  const similarityRequests = useMemo(
    () =>
      selectedYears.length === 0
        ? allSimilarityRequests
        : allSimilarityRequests.filter((a) =>
            matchesVigenciaYear(getSimilarityRequestYear(a), selectedYears),
          ),
    [allSimilarityRequests, selectedYears],
  );

  const vigenciaItems = useMemo(() => {
    const counts = new Map<number, number>();
    if (isCompilatioTab) {
      for (const c of scopedBaseCompRecords) {
        const yr = getCompRecordYear(c);
        counts.set(yr, (counts.get(yr) ?? 0) + 1);
      }
      return buildVigenciaItemsFromCounts(counts, scopedBaseCompRecords.length, {
        alwaysIncludeYears: [2026, 2025, 2024],
      });
    }
    for (const a of allSimilarityRequests) {
      const yr = getSimilarityRequestYear(a);
      counts.set(yr, (counts.get(yr) ?? 0) + 1);
    }
    return buildVigenciaItemsFromCounts(counts, allSimilarityRequests.length, {
      alwaysIncludeYears: [2026, 2025, 2024],
    });
  }, [isCompilatioTab, scopedBaseCompRecords, allSimilarityRequests]);

  const articlesWithoutSimilarity = useMemo(
    () =>
      articles.filter(
        (a) =>
          !a.similarityService?.active &&
          a.similarityService?.latestPercentage == null &&
          !a.similarityService?.formalReturn &&
          (a.similarityService?.attempts?.length || 0) === 0,
      ),
    [articles],
  );

  const selectedArticle = useMemo(
    () => allSimilarityRequests.find((a) => a.id === selectedId) || null,
    [allSimilarityRequests, selectedId],
  );

  // Requests filtered by assignment/faculty/campus (used for true status counts in KPIs & chips)
  const contextRequests = useMemo(() => {
    return similarityRequests.filter((a) => {
      if (onlyMyAssigned && a.assignedProfessionalEmail?.toLowerCase() !== myEmail) return false;
      if (facultyFilter !== 'all' && normalizeCanonicalFaculty(a.faculty) !== facultyFilter) {
        return false;
      }
      if (campusFilter !== 'all' && a.campus !== campusFilter) return false;
      return true;
    });
  }, [similarityRequests, onlyMyAssigned, myEmail, facultyFilter, campusFilter]);

  const filteredRequests = useMemo(() => {
    if (statusFilter === 'all') return contextRequests;
    return contextRequests.filter((a) => {
      const st = a.similarityService?.status || 'SOLICITADO';
      if (statusFilter === 'pending') return st === 'SOLICITADO' || st === 'EN_REVISION';
      return st === statusFilter;
    });
  }, [contextRequests, statusFilter]);

  const stats = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let needsFixes = 0;
    let formalReturned = 0;
    let rejectedMax = 0;
    let rejectedPub = 0;
    let withPctCount = 0;
    let sumPct = 0;
    let firstAttemptApproved = 0;

    const byProfessionalMap = new Map<string, { name: string; atendidos: number; enCola: number }>();

    for (const a of contextRequests) {
      const st = a.similarityService?.status || 'SOLICITADO';
      if (st === 'SOLICITADO' || st === 'EN_REVISION') pending++;
      else if (st === 'APROBADO') approved++;
      else if (st === 'REQUIERE_AJUSTES') needsFixes++;
      else if (st === 'DEVUELTO_FORMAL') formalReturned++;
      else if (st === 'RECHAZADO_MAX_INTENTOS') rejectedMax++;
      else if (st === 'RECHAZADO_PUBLICACIONES') rejectedPub++;

      if (a.similarityService?.latestPercentage != null) {
        withPctCount++;
        sumPct += Number(a.similarityService.latestPercentage || 0);
      }

      if (st === 'APROBADO' && (a.similarityService?.attempts?.length || 1) === 1) {
        firstAttemptApproved++;
      }

      const pName = a.assignedProfessionalName || 'Sin asignar';
      const rec = byProfessionalMap.get(pName) || { name: pName, atendidos: 0, enCola: 0 };
      if (st === 'SOLICITADO' || st === 'EN_REVISION') rec.enCola++;
      else rec.atendidos++;
      byProfessionalMap.set(pName, rec);
    }

    const avgPct = withPctCount > 0 ? (sumPct / withPctCount).toFixed(1) : '—';

    return {
      total: contextRequests.length,
      pending,
      approved,
      needsFixes,
      formalReturned,
      rejectedMax,
      rejectedPub,
      avgPct,
      firstAttemptApproved,
      byProfessional: Array.from(byProfessionalMap.values()).sort(
        (a, b) => b.atendidos + b.enCola - (a.atendidos + a.enCola),
      ),
    };
  }, [contextRequests]);

  const facultyAssignmentRows = useMemo<FacultyAssignmentSummaryRow[]>(() => {
    const compByReviewer = new Map<string, number>();
    for (const r of yearFilteredCompRecords) {
      const key = r.reviewerName.toLowerCase();
      compByReviewer.set(key, (compByReviewer.get(key) || 0) + 1);
    }

    const artByProfessional = new Map<string, { atendidos: number; enCola: number }>();
    for (const a of similarityRequests) {
      const pName = a.assignedProfessionalName || 'Sin asignar';
      const cur = artByProfessional.get(pName) || { atendidos: 0, enCola: 0 };
      const st = a.similarityService?.status || 'SOLICITADO';
      if (st === 'SOLICITADO' || st === 'EN_REVISION') cur.enCola++;
      else cur.atendidos++;
      artByProfessional.set(pName, cur);
    }

    const rows: FacultyAssignmentSummaryRow[] = OFFICIAL_FACULTY_ASSIGNMENTS.map((fa) => {
      const artRow = artByProfessional.get(fa.professionalName) || { atendidos: 0, enCola: 0 };
      const compCount = compByReviewer.get(fa.professionalName.toLowerCase()) || 0;
      return {
        key: fa.key,
        professionalName: fa.professionalName,
        professionalEmail: fa.professionalEmail,
        canonicalFaculty: fa.canonicalFaculty,
        facultyLabel: fa.canonicalFaculty,
        campus: fa.campus,
        compCount,
        atendidos: artRow.atendidos,
        enCola: artRow.enCola,
      };
    });

    const jfCnt = compByReviewer.get('juan fernando piñerez pérez') || 0;
    if (jfCnt > 0) {
      const jfArt = artByProfessional.get('Juan Fernando Piñerez Pérez') || {
        atendidos: 0,
        enCola: 0,
      };
      rows.push({
        key: 'apoyo_transversal_jf',
        professionalName: 'Juan Fernando Piñerez Pérez',
        professionalEmail: 'juan.pinerez@unisimon.edu.co',
        canonicalFaculty: 'all',
        facultyLabel:
          'Apoyo Editorial Transversal (Doctorados, Maestrías y Multifacultad / Salud)',
        campus: 'Barranquilla',
        compCount: jfCnt,
        atendidos: jfArt.atendidos,
        enCola: jfArt.enCola,
        isTransversal: true,
      });
    }

    return rows;
  }, [yearFilteredCompRecords, similarityRequests]);

  const uploadAttachment = async (articleCode: string, kind: string, file: File) => {
    setUploadingKind(kind);
    try {
      const fd = new FormData();
      fd.append('article_code', articleCode);
      fd.append('kind', kind);
      fd.append('file', file);
      const res = await fetch('/api/articles', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error subiendo archivo');
      toast.success(`Archivo "${data.fileName}" cargado correctamente.`);
      return { url: data.url as string, fileName: data.fileName as string };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error subiendo archivo';
      toast.error(msg);
      return null;
    } finally {
      setUploadingKind(null);
    }
  };

  const handleSaveSimilarityReview = async () => {
    if (!selectedArticle) return;
    const pct = Number(pctInput);
    if (pctInput === '' || isNaN(pct) || pct < 0 || pct > 100) {
      toast.warning('Ingresa un porcentaje de similitud válido entre 0 y 100.');
      return;
    }
    if (pct > 20 && obsInput.trim().length < 4) {
      toast.warning(
        'Cuando el porcentaje de similitud supera el 20%, es obligatorio registrar observaciones para el investigador (mínimo 4 caracteres).',
      );
      return;
    }
    const parsedAi =
      reviewAiPctInput.trim() !== '' ? Number(reviewAiPctInput.trim()) : null;
    if (parsedAi != null && (isNaN(parsedAi) || parsedAi < 0 || parsedAi > 100)) {
      toast.warning('Ingresa un porcentaje de IA válido entre 0 y 100.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'review_similarity',
          articleId: selectedArticle.id,
          similarityPct: pct,
          observations: obsInput,
          reportPdfUrl: reportFile?.url,
          reportPdfName: reportFile?.fileName,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const mirrorRec: CompilatioRecord = {
          id: selectedArticle.articleCode,
          docHash: selectedArticle.articleCode,
          year: new Date().getFullYear(),
          sourceFile: 'Bandeja SIGED ART',
          collectionId: `art_${selectedArticle.faculty.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_2026`,
          collectionLabel: `${shortFaculty(selectedArticle.faculty)} — Solicitudes ART`,
          faculty: selectedArticle.faculty,
          docType: 'Artículo Científico',
          fileName: `${selectedArticle.articleCode} — ${selectedArticle.title}`,
          inferredAuthor: selectedArticle.authorName,
          depositorRaw:
            profile?.full_name || selectedArticle.assignedProfessionalName || 'Equipo Editorial',
          reviewerName: normalizeReviewerName(
            profile?.full_name || selectedArticle.assignedProfessionalName || '',
          ),
          suspiciousPct: null,
          similarityPct: pct,
          aiPct: parsedAi,
          unrecognizedLangPct: null,
          status: pct <= 20 ? 'APROBADO_SIMILITUD' : 'REQUIERE_AJUSTES',
          software: 'Compilatio Magister+',
        };
        await fetch('/api/cloud-store', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ module: 'compilatio', newRecords: [mirrorRec] }),
        }).catch(() => {});

        toast.success(
          pct <= 20
            ? `Similitud aprobada (${pct}% ≤ 20%) para ${selectedArticle.articleCode}.`
            : `Revisión registrada (${pct}% > 20%) — marcado para ajustes del autor.`,
        );
        setObsInput('');
        setReportFile(null);
        setReviewAiPctInput('');
        await reloadData();
      } else {
        toast.error(data.error || 'No se pudo guardar la revisión.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitNewAttempt = async () => {
    if (!selectedArticle) return;
    setBusy(true);
    try {
      const res = await fetch('/api/articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_similarity_attempt',
          articleId: selectedArticle.id,
          manuscriptUrl: newAttemptFile?.url,
          manuscriptName: newAttemptFile?.fileName,
          authorNotes: newAttemptNotes,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(`Nueva ronda de revisión radicada para ${selectedArticle.articleCode}.`);
        setNewAttemptNotes('');
        setNewAttemptFile(null);
        await reloadData();
      } else {
        toast.error(data.error || 'Error al abrir nuevo intento.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReturnOrRejectSimilarity = async (disposition: 'DEVOLVER' | 'RECHAZAR') => {
    if (!selectedArticle) return;
    const trimmed = formalReturnComments.trim();
    if (trimmed.length < 4) {
      toast.warning(
        'Ingresa el motivo detallado de devolución o rechazo para el autor (mínimo 4 caracteres).',
      );
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'return_or_reject_similarity',
          articleId: selectedArticle.id,
          disposition,
          comments: trimmed,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(
          disposition === 'DEVOLVER'
            ? `Manuscrito ${selectedArticle.articleCode} devuelto por ajuste formal (sin consumir intento).`
            : `Solicitud de similitud ${selectedArticle.articleCode} rechazada en Publicaciones.`,
        );
        setFormalReturnComments('');
        setFormalReturnOpen(false);
        await reloadData();
      } else {
        toast.error(data.error || 'No se pudo procesar la devolución o rechazo.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLookupResearcher = async () => {
    const q = lookupInput.trim();
    if (!q) return;
    setLookingUp(true);
    try {
      const isEmail = q.includes('@');
      const param = isEmail
        ? `email=${encodeURIComponent(q)}`
        : `doc_id=${encodeURIComponent(q)}`;
      const res = await fetch(`/api/public/researcher-portal?${param}`);
      const data = await res.json();
      if (res.ok && data.researcher?.foundInDb) {
        const r = data.researcher;
        setForm((prev) => ({
          ...prev,
          docId: r.docId || prev.docId,
          authorName: r.name || prev.authorName,
          authorEmail: r.email || prev.authorEmail,
          campus: r.campus || 'Barranquilla',
          faculty: r.faculty || prev.faculty,
          program: r.program || '',
          groupCode: r.groupCode || '',
          groupName: r.groupName || '',
        }));
        toast.success(`Investigador autocompletado: ${r.name} (${shortFaculty(r.faculty)}).`);
      } else {
        toast.info(
          'No se encontró en la base de investigadores; puedes completar los datos manualmente.',
        );
      }
    } finally {
      setLookingUp(false);
    }
  };

  const handleCreateRequest = async () => {
    setBusy(true);
    try {
      if (createMode === 'direct_compilatio') {
        if (!form.title.trim()) {
          toast.warning('Ingresa el título o nombre del documento / tesis.');
          return;
        }
        const simVal = form.similarityPct !== '' ? Number(form.similarityPct) : null;
        const aiVal = directAiPct !== '' ? Number(directAiPct) : null;
        const suspVal = directSuspiciousPct !== '' ? Number(directSuspiciousPct) : null;
        const assignedProf =
          OFFICIAL_FACULTY_ASSIGNMENTS.find((f) => f.canonicalFaculty === form.faculty)
            ?.professionalName ||
          profile?.full_name ||
          'Juan Fernando Piñerez Pérez';
        const newRec: CompilatioRecord = {
          id: `comp-manual-${Date.now()}`,
          docHash: `MANUAL-${Date.now().toString(36).toUpperCase()}`,
          year: new Date().getFullYear(),
          sourceFile: 'Registro Manual SIGED',
          collectionId: `manual_${form.faculty.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_2026`,
          collectionLabel: `${shortFaculty(form.faculty)} — Encargos Directos`,
          faculty: form.faculty,
          docType: directDocType,
          fileName: form.title.trim(),
          inferredAuthor: form.authorName.trim() || null,
          depositorRaw: assignedProf,
          reviewerName: normalizeReviewerName(assignedProf),
          suspiciousPct: suspVal != null && !isNaN(suspVal) ? suspVal : null,
          similarityPct: simVal != null && !isNaN(simVal) ? simVal : null,
          aiPct: aiVal != null && !isNaN(aiVal) ? aiVal : null,
          unrecognizedLangPct: null,
          status:
            simVal == null
              ? 'EN_PROCESO'
              : simVal <= 20
                ? 'APROBADO_SIMILITUD'
                : 'REQUIERE_AJUSTES',
          software: 'Compilatio Magister+',
        };
        const res = await fetch('/api/cloud-store', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ module: 'compilatio', newRecords: [newRec] }),
        });
        const saved = await res.json();
        if (!res.ok) {
          toast.error(saved.error || 'No se pudo guardar el encargo directo en Compilatio.');
          return;
        }
        if (Array.isArray(saved.records)) setCompRecords(saved.records);
        setShowCreateModal(false);
        setActiveTab('compilatio_list');
        toast.success(
          `Encargo directo "${newRec.fileName}" registrado en el Registro Maestro Compilatio.`,
        );
        setForm((prev) => ({ ...prev, title: '', similarityPct: '', observations: '' }));
        setDirectAiPct('');
        setDirectSuspiciousPct('');
        return;
      }

      if (createMode === 'existing_article') {
        if (!existingTargetId) {
          toast.warning('Selecciona el expediente ART existente.');
          return;
        }
        const res = await fetch('/api/articles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'submit_similarity_attempt',
            articleId: existingTargetId,
            manuscriptUrl: createManuscriptFile?.url,
            manuscriptName: createManuscriptFile?.fileName,
            authorNotes: form.authorNotes,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error || 'Error activando similitud.');
          return;
        }
        setShowCreateModal(false);
        setActiveTab('bandeja');
        toast.success(`Solicitud de Similitud activada en ${data.article.articleCode}.`);
        await reloadData();
        openArticleSheet(data.article as ScientificArticle);
        return;
      }

      if (!form.authorName.trim() || !form.title.trim()) {
        toast.warning('Ingresa el nombre del investigador y el título del manuscrito.');
        return;
      }

      const res = await fetch('/api/articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_internal_similarity_request',
          ...form,
          manuscriptUrl: createManuscriptFile?.url,
          manuscriptName: createManuscriptFile?.fileName,
          reportPdfUrl: createReportFile?.url,
          reportPdfName: createReportFile?.fileName,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const simVal = form.similarityPct !== '' ? Number(form.similarityPct) : null;
        const mirrorRec: CompilatioRecord = {
          id: data.article.articleCode,
          docHash: data.article.articleCode,
          year: new Date().getFullYear(),
          sourceFile: 'Bandeja SIGED ART',
          collectionId: `art_${form.faculty.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_2026`,
          collectionLabel: `${shortFaculty(form.faculty)} — Solicitudes ART`,
          faculty: form.faculty,
          docType: 'Artículo Científico',
          fileName: `${data.article.articleCode} — ${form.title.trim()}`,
          inferredAuthor: form.authorName.trim(),
          depositorRaw: data.article.assignedProfessionalName || 'Equipo Editorial',
          reviewerName: normalizeReviewerName(data.article.assignedProfessionalName || ''),
          suspiciousPct: null,
          similarityPct: simVal != null && !isNaN(simVal) ? simVal : null,
          aiPct: null,
          unrecognizedLangPct: null,
          status:
            simVal == null
              ? 'EN_PROCESO'
              : simVal <= 20
                ? 'APROBADO_SIMILITUD'
                : 'REQUIERE_AJUSTES',
          software: 'Compilatio Magister+',
        };
        await fetch('/api/cloud-store', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ module: 'compilatio', newRecords: [mirrorRec] }),
        }).catch(() => {});

        setShowCreateModal(false);
        setActiveTab('bandeja');
        toast.success(
          `Encargo ${data.article.articleCode} creado y asignado a ${data.article.assignedProfessionalName}.`,
        );
        setForm({
          docId: '',
          authorName: '',
          authorEmail: '',
          campus: 'Barranquilla',
          faculty: 'Ciencias de la Salud',
          program: '',
          groupCode: '',
          groupName: '',
          title: '',
          journalName: '',
          issn: '',
          quartile: 'Q1',
          language: 'Inglés',
          authorNotes: '',
          similarityPct: '',
          observations: '',
        });
        setCreateManuscriptFile(null);
        setCreateReportFile(null);
        await reloadData();
      } else {
        toast.error(data.error || 'Error al crear solicitud.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExportArticlesExcel = async () => {
    try {
      const XLSX = await import('xlsx');
      const rows = filteredRequests.map((a, idx) => {
        const sim = a.similarityService;
        const lastAtt = sim?.attempts?.[sim.attempts.length - 1];
        return {
          'N°': idx + 1,
          'Código Expediente': a.articleCode,
          'Fecha Solicitud': (sim?.requestedAt || a.createdAt || '').slice(0, 10),
          'Investigador Principal': a.authorName,
          Cédula: a.docId || '',
          Correo: a.authorEmail || '',
          Sede: a.campus,
          Facultad: a.faculty,
          Programa: a.program || '',
          'Grupo Investigación': a.groupName || '',
          'Profesional Asignado': a.assignedProfessionalName,
          'Título del Manuscrito': a.title,
          Idioma: a.language,
          'Revista Destino': a.journalName,
          Cuartil: a.quartile,
          'Intento Actual (máx. 3)': sim?.currentAttempt || sim?.attempts?.length || 1,
          '% Similitud Vigente':
            sim?.latestPercentage != null ? `${sim.latestPercentage}%` : 'Pendiente',
          'Estado Similitud':
            STATUS_BADGE_META[sim?.status || 'SOLICITADO']?.label || sim?.status,
          'Evaluado Por': lastAtt?.reviewedBy || sim?.formalReturn?.returnedBy || '',
          'Fecha Evaluación': lastAtt?.reviewedAt
            ? lastAtt.reviewedAt.slice(0, 10)
            : sim?.formalReturn?.returnedAt
              ? sim.formalReturn.returnedAt.slice(0, 10)
              : '',
          Observaciones: lastAtt?.observations || sim?.formalReturn?.comments || '',
          'URL Reporte PDF': lastAtt?.reportPdfUrl || '',
        };
      });

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Solicitudes Similitud');
      const fileName = `Solicitudes_Similitud_Trazabilidad_${new Date().toISOString().slice(0, 10)}.xlsx`;
      await downloadStyledInstitutionalWorkbook(wb, fileName, {
        reportTitle:
          'Bandeja de Solicitudes y Encargos de Similitud ART (Lineamiento L5)',
        subtitle: `Vigencia: ${vigenciaLabel} · Facultad: ${
          facultyFilter === 'all' ? 'Todas las Facultades' : shortFaculty(facultyFilter)
        }`,
        includeBanner: true,
      });
      logExportDownload({
        moduleKey: 'similitud',
        fileName,
        rowCount: rows.length,
        exportFormat: 'xlsx',
        filterSummary: `Bandeja ART | Vigencia: ${vigenciaLabel} | Facultad: ${facultyFilter} | Sede: ${campusFilter} | Estado: ${statusFilter}`,
      });
      toast.success('Solicitudes de similitud ART exportadas a Excel.');
    } catch {
      toast.error('No fue posible generar el archivo Excel.');
    }
  };

  /* ============================================================================
   * RESET HELPERS & SEARCH FUNCTIONS
   * ============================================================================ */
  const hasActiveCompFilters =
    selectedYears.length > 0 ||
    compScope !== 'ALL' ||
    compCollectionFilter !== 'all' ||
    compReviewerFilter !== 'all' ||
    compStatusFilter !== 'all';

  const resetCompFilters = useCallback(() => {
    setSelectedYears([]);
    setCompScope('ALL');
    setCompCollectionFilter('all');
    setCompReviewerFilter('all');
    setCompStatusFilter('all');
  }, []);

  const hasActiveBandejaFilters =
    selectedYears.length > 0 ||
    statusFilter !== 'all' ||
    facultyFilter !== 'all' ||
    campusFilter !== 'all' ||
    onlyMyAssigned !== defaultOnlyMyAssigned;

  const resetBandejaFilters = useCallback(() => {
    setSelectedYears([]);
    setStatusFilter('all');
    setFacultyFilter('all');
    setCampusFilter('all');
    setOnlyMyAssignedOverride(null);
  }, []);

  const compSearchFn = useCallback((row: CompilatioRecord, q: string) => {
    return (
      row.fileName.toLowerCase().includes(q) ||
      (row.inferredAuthor || '').toLowerCase().includes(q) ||
      row.collectionLabel.toLowerCase().includes(q) ||
      row.faculty.toLowerCase().includes(q) ||
      row.reviewerName.toLowerCase().includes(q) ||
      row.docType.toLowerCase().includes(q) ||
      (row.docHash || '').toLowerCase().includes(q)
    );
  }, []);

  const bandejaSearchFn = useCallback((row: ScientificArticle, q: string) => {
    return (
      row.articleCode.toLowerCase().includes(q) ||
      row.title.toLowerCase().includes(q) ||
      row.authorName.toLowerCase().includes(q) ||
      (row.docId || '').toLowerCase().includes(q) ||
      (row.journalName || '').toLowerCase().includes(q) ||
      row.assignedProfessionalName.toLowerCase().includes(q) ||
      row.faculty.toLowerCase().includes(q)
    );
  }, []);

  const collectionSearchFn = useCallback((row: CollectionSummaryRow, q: string) => {
    return (
      row.collectionLabel.toLowerCase().includes(q) ||
      row.faculty.toLowerCase().includes(q) ||
      row.reviewerName.toLowerCase().includes(q)
    );
  }, []);

  const assignmentSearchFn = useCallback((row: FacultyAssignmentSummaryRow, q: string) => {
    return (
      row.professionalName.toLowerCase().includes(q) ||
      row.facultyLabel.toLowerCase().includes(q) ||
      row.campus.toLowerCase().includes(q)
    );
  }, []);

  /* ============================================================================
   * METRIK DATA TABLE COLUMN DEFINITIONS (Strict Spanish plain headers + numeric sort)
   * ============================================================================ */
  const collectionColumns = useMemo<ColumnDef<CollectionSummaryRow>[]>(
    () => [
      {
        id: 'coleccion',
        header: 'Colección Compilatio',
        accessorFn: (row) => row.collectionLabel,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => {
              setCompCollectionFilter(row.original.collectionId);
              setActiveTab('compilatio_list');
            }}
            className="text-left font-semibold text-fg hover:text-primary transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          >
            {row.original.collectionLabel}
          </button>
        ),
      },
      {
        id: 'facultad',
        header: 'Facultad / Programa',
        accessorFn: (row) => row.faculty,
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted">{row.original.faculty}</span>
        ),
      },
      {
        id: 'responsable',
        header: 'Profesional Responsable',
        accessorFn: (row) => row.reviewerName,
        cell: ({ row }) => (
          <span className="text-xs font-medium text-fg">{row.original.reviewerName}</span>
        ),
      },
      {
        id: 'documentos',
        header: 'Docs',
        accessorFn: (row) => row.total,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-fg">
            {row.original.total}
          </span>
        ),
      },
      {
        id: 'cumplimiento',
        header: 'Cumplen ≤ 20%',
        accessorFn: (row) =>
          row.evaluated > 0 ? (row.aprobados / row.evaluated) * 100 : 0,
        cell: ({ row }) => {
          const { aprobados, evaluated } = row.original;
          const allOk = evaluated > 0 && aprobados === evaluated;
          return (
            <div className="inline-flex items-center gap-1.5 tabular-nums">
              <Badge tone={allOk ? 'success' : 'primary'} size="sm">
                {aprobados} / {evaluated}
              </Badge>
            </div>
          );
        },
      },
      {
        id: 'similitud_media',
        header: '% Similitud Medio',
        accessorFn: (row) => row.avgSim ?? -1,
        cell: ({ row }) =>
          row.original.avgSim != null ? (
            <span className="font-mono text-xs font-semibold tabular-nums text-info">
              {row.original.avgSim}%
            </span>
          ) : (
            <span className="text-xs text-fg-subtle">—</span>
          ),
      },
      {
        id: 'ia_media',
        header: '% IA Medio',
        accessorFn: (row) => row.avgAi ?? -1,
        cell: ({ row }) =>
          row.original.avgAi != null ? (
            <span className="font-mono text-xs font-semibold tabular-nums text-fg">
              {row.original.avgAi}%
            </span>
          ) : (
            <span className="text-xs text-fg-subtle">—</span>
          ),
      },
      {
        id: 'sospechoso_medio',
        header: '% Sospechoso Medio',
        accessorFn: (row) => row.avgSusp ?? -1,
        cell: ({ row }) =>
          row.original.avgSusp != null ? (
            <span className="font-mono text-xs tabular-nums text-fg-muted">
              {row.original.avgSusp}%
            </span>
          ) : (
            <span className="text-xs text-fg-subtle">—</span>
          ),
      },
      {
        id: 'accion',
        header: 'Acción',
        enableSorting: false,
        cell: ({ row }) => (
          <div data-stack-full="true" className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              rightIcon={<ArrowRight aria-hidden="true" />}
              onClick={() => {
                setCompCollectionFilter(row.original.collectionId);
                setActiveTab('compilatio_list');
              }}
            >
              Inspeccionar
            </Button>
          </div>
        ),
      },
    ],
    [setActiveTab],
  );

  const compRecordColumns = useMemo<ColumnDef<CompilatioRecord>[]>(
    () => [
      {
        id: 'carpeta_tipo',
        header: 'Carpeta / Tipo',
        accessorFn: (row) => row.collectionLabel,
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs font-semibold text-fg">{row.original.collectionLabel}</div>
            <div className="text-[11px] text-fg-muted">{row.original.docType}</div>
          </div>
        ),
      },
      {
        id: 'documento',
        header: 'Documento / Obra',
        accessorFn: (row) => row.fileName,
        cell: ({ row }) => (
          <div className="min-w-0 max-w-md space-y-0.5">
            <div className="text-xs sm:text-sm font-semibold text-fg break-words leading-snug">
              {row.original.fileName}
            </div>
            <div className="font-mono text-[11px] text-fg-subtle break-words">
              ID: {(row.original.docHash || '').slice(0, 12)}
              {row.original.docHash && row.original.docHash.length > 12 ? '…' : ''}
              {row.original.inferredAuthor ? ` · Autor: ${row.original.inferredAuthor}` : ''}
            </div>
          </div>
        ),
      },
      {
        id: 'revisor',
        header: 'Profesional Revisor',
        accessorFn: (row) => row.reviewerName,
        cell: ({ row }) => (
          <span className="text-xs font-medium text-fg">{row.original.reviewerName}</span>
        ),
      },
      {
        id: 'similitud_pct',
        header: '% Similitudes',
        accessorFn: (row) => row.similarityPct ?? -1,
        cell: ({ row }) => {
          const val = row.original.similarityPct;
          if (val == null) {
            return <span className="text-xs text-fg-subtle">En proceso</span>;
          }
          const ok = val <= 20;
          return (
            <span
              className={
                ok
                  ? 'font-mono text-sm font-bold tabular-nums text-success'
                  : 'font-mono text-sm font-bold tabular-nums text-danger'
              }
            >
              {val}%
            </span>
          );
        },
      },
      {
        id: 'ia_pct',
        header: '% IA Potencial',
        accessorFn: (row) => row.aiPct ?? -1,
        cell: ({ row }) => {
          const val = row.original.aiPct;
          if (val == null) return <span className="text-xs text-fg-subtle">—</span>;
          return (
            <Badge tone={val > 30 ? 'warning' : 'info'} size="sm" className="tabular-nums">
              {val}%
            </Badge>
          );
        },
      },
      {
        id: 'sospechoso_pct',
        header: '% Sospechosos',
        accessorFn: (row) => row.suspiciousPct ?? -1,
        cell: ({ row }) =>
          row.original.suspiciousPct != null ? (
            <span className="font-mono text-xs tabular-nums text-fg-muted">
              {row.original.suspiciousPct}%
            </span>
          ) : (
            <span className="text-xs text-fg-subtle">—</span>
          ),
      },
      {
        id: 'dictamen',
        header: 'Dictamen Similitud',
        accessorFn: (row) =>
          row.similarityPct == null
            ? 'En proceso'
            : row.similarityPct <= 20
              ? 'Aprobado (≤ 20%)'
              : 'Ajustar (> 20%)',
        cell: ({ row }) => {
          const val = row.original.similarityPct;
          if (val == null) {
            return (
              <Badge tone="neutral" size="sm" dot>
                En proceso
              </Badge>
            );
          }
          const ok = val <= 20;
          return (
            <Badge tone={ok ? 'success' : 'danger'} size="sm" dot>
              {ok ? 'Aprobado (≤ 20%)' : 'Ajustar (> 20%)'}
            </Badge>
          );
        },
      },
    ],
    [],
  );

  const bandejaColumns = useMemo<ColumnDef<ScientificArticle>[]>(
    () => [
      {
        id: 'expediente',
        header: 'Expediente',
        accessorFn: (row) => row.articleCode,
        cell: ({ row }) => {
          const sim = row.original.similarityService;
          return (
            <div className="space-y-0.5 sm:whitespace-nowrap">
              <div className="font-mono text-xs font-bold text-primary">
                {row.original.articleCode}
              </div>
              <div className="font-mono text-[11px] text-fg-subtle tabular-nums">
                {(sim?.requestedAt || row.original.createdAt || '').slice(0, 10)}
              </div>
            </div>
          );
        },
      },
      {
        id: 'manuscrito_revista',
        header: 'Manuscrito y Revista Destino',
        accessorFn: (row) => row.title,
        cell: ({ row }) => (
          <div className="min-w-0 max-w-sm space-y-1">
            <div className="text-xs sm:text-sm font-semibold text-fg break-words leading-snug">
              {row.original.title}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-fg-muted">
              <span>{row.original.journalName || 'Revista por definir'}</span>
              <Badge tone="info" size="sm">
                {row.original.quartile}
              </Badge>
              <span>{row.original.language}</span>
            </div>
          </div>
        ),
      },
      {
        id: 'investigador_facultad',
        header: 'Investigador / Facultad',
        accessorFn: (row) => row.authorName,
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs font-semibold text-fg">{row.original.authorName}</div>
            <div className="text-[11px] text-fg-muted">
              {shortFaculty(row.original.faculty)} · {row.original.campus}
            </div>
          </div>
        ),
      },
      {
        id: 'profesional',
        header: 'Profesional Asignado',
        accessorFn: (row) => row.assignedProfessionalName,
        cell: ({ row }) => (
          <span className="text-xs text-fg">{row.original.assignedProfessionalName}</span>
        ),
      },
      {
        id: 'intento',
        header: 'Intento',
        accessorFn: (row) =>
          row.similarityService?.currentAttempt ||
          row.similarityService?.attempts?.length ||
          1,
        cell: ({ row }) => {
          const sim = row.original.similarityService;
          const att = sim?.currentAttempt || sim?.attempts?.length || 1;
          return (
            <span className="font-mono text-xs font-semibold tabular-nums text-fg">
              {att} / 3
            </span>
          );
        },
      },
      {
        id: 'similitud_pct',
        header: '% Similitud',
        accessorFn: (row) => row.similarityService?.latestPercentage ?? -1,
        cell: ({ row }) => {
          const pct = row.original.similarityService?.latestPercentage;
          if (pct == null) {
            return <span className="text-xs text-fg-subtle">Pendiente</span>;
          }
          return (
            <span
              className={
                pct <= 20
                  ? 'font-mono text-sm font-bold tabular-nums text-success'
                  : 'font-mono text-sm font-bold tabular-nums text-danger'
              }
            >
              {pct}%
            </span>
          );
        },
      },
      {
        id: 'estado',
        header: 'Estado',
        accessorFn: (row) => {
          const st = row.similarityService?.status || 'SOLICITADO';
          return STATUS_BADGE_META[st]?.label || st;
        },
        cell: ({ row }) => {
          const st = row.original.similarityService?.status || 'SOLICITADO';
          const meta = STATUS_BADGE_META[st] || STATUS_BADGE_META.SOLICITADO;
          return (
            <Badge tone={meta.tone} size="sm" dot className="sm:whitespace-nowrap">
              {meta.label}
            </Badge>
          );
        },
      },
      {
        id: 'accion',
        header: 'Acción',
        enableSorting: false,
        cell: ({ row }) => (
          <div data-stack-full="true" className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => openArticleSheet(row.original)}
            >
              {canEdit ? 'Gestionar' : 'Ver detalle'}
            </Button>
          </div>
        ),
      },
    ],
    [canEdit, openArticleSheet],
  );

  const assignmentColumns = useMemo<ColumnDef<FacultyAssignmentSummaryRow>[]>(
    () => [
      {
        id: 'profesional',
        header: 'Profesional Responsable',
        accessorFn: (row) => row.professionalName,
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <div className="text-xs sm:text-sm font-semibold text-fg">
              {row.original.professionalName}
            </div>
            <div className="font-mono text-[11px] text-fg-subtle">
              {row.original.professionalEmail}
            </div>
          </div>
        ),
      },
      {
        id: 'facultad_sede',
        header: 'Facultad / Sede Asignada',
        accessorFn: (row) => row.facultyLabel,
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-fg">{row.original.facultyLabel}</span>
            <Badge tone={row.original.isTransversal ? 'primary' : 'neutral'} size="sm">
              {row.original.campus}
            </Badge>
          </div>
        ),
      },
      {
        id: 'revisiones_compilatio',
        header:
          selectedYears.length > 0
            ? `Revisiones Compilatio (${vigenciaLabel})`
            : 'Revisiones Compilatio',
        accessorFn: (row) => row.compCount,
        cell: ({ row }) =>
          row.original.compCount > 0 ? (
            <span className="font-mono text-xs font-bold tabular-nums text-info">
              {row.original.compCount}
            </span>
          ) : (
            <span className="text-xs text-fg-subtle">—</span>
          ),
      },
      {
        id: 'expedientes_atendidos',
        header: 'Expedientes ART Atendidos',
        accessorFn: (row) => row.atendidos,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-bold tabular-nums text-primary">
            {row.original.atendidos}
          </span>
        ),
      },
      {
        id: 'en_cola_art',
        header: 'En Cola ART',
        accessorFn: (row) => row.enCola,
        cell: ({ row }) => (
          <Badge
            tone={row.original.enCola > 0 ? 'warning' : 'neutral'}
            size="sm"
            className="tabular-nums"
          >
            {row.original.enCola}
          </Badge>
        ),
      },
      {
        id: 'accion',
        header: 'Acción',
        enableSorting: false,
        cell: ({ row }) => (
          <div data-stack-full="true" className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setCompReviewerFilter(row.original.professionalName);
                setActiveTab('compilatio_list');
              }}
            >
              Ver Compilatio
            </Button>
            {!row.original.isTransversal ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFacultyFilter(row.original.canonicalFaculty);
                  setActiveTab('bandeja');
                }}
              >
                Bandeja ART
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [selectedYears.length, setActiveTab, vigenciaLabel],
  );

  /* ============================================================================
   * KPI STRIPS & SHARE PAYLOADS
   * ============================================================================ */
  const compilatioKpis = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'auditados',
        label: 'Documentos Auditados',
        value: compAnalytics.total,
        hint: `${compAnalytics.evaluatedCount} calificados en ${compAnalytics.byCollection.length} carpetas`,
        icon: <FileSearch />,
        active: compStatusFilter === 'all',
        onClick: () => setCompStatusFilter('all'),
      },
      {
        id: 'cumplimiento',
        label: 'Cumplimiento ≤ 20%',
        value: `${compAnalytics.approvalRate}%`,
        hint: `${compAnalytics.approvedLe20} cumplen · ${compAnalytics.exceededGt20} ajustes`,
        badge: { text: 'Meta L5', tone: 'success' },
        active: compStatusFilter === 'aprobado',
        onClick: () =>
          setCompStatusFilter(compStatusFilter === 'aprobado' ? 'all' : 'aprobado'),
      },
      {
        id: 'promedio_similitud',
        label: 'Promedio Similitud',
        value: `${compAnalytics.avgSim}%`,
        hint: 'Umbral institucional máximo: 20%',
        badge: {
          text: compAnalytics.avgSim <= 20 ? 'En meta' : 'Alerta',
          tone: compAnalytics.avgSim <= 20 ? 'primary' : 'danger',
        },
        active: compStatusFilter === 'ajustes',
        onClick: () =>
          setCompStatusFilter(compStatusFilter === 'ajustes' ? 'all' : 'ajustes'),
      },
      {
        id: 'auditoria_ia',
        label: 'Auditoría IA',
        value: `${compAnalytics.withAiCount} docs`,
        hint: `Media potencial IA: ${compAnalytics.avgAi}%`,
        icon: <Cpu />,
        active: compStatusFilter === 'alerta_ia',
        onClick: () =>
          setCompStatusFilter(compStatusFilter === 'alerta_ia' ? 'all' : 'alerta_ia'),
      },
      {
        id: 'sospechosos',
        label: 'Promedio Textos Sospechosos',
        value: `${compAnalytics.avgSusp}%`,
        hint: (
          <span title="Promedio aritmético por documento del índice combinado de Compilatio Magister+ (Similitud textual + Escritura potencial IA + Caracteres alterados, sin duplicar párrafos).">
            Media global (Similitud + IA) · {compAnalytics.withSuspCount} docs
          </span>
        ),
        icon: <ShieldCheck />,
      },
    ],
    [compAnalytics, compStatusFilter],
  );

  const bandejaKpis = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'total_art',
        label: 'Solicitudes Portal ART',
        value: stats.total,
        hint: 'Sincronizadas con Trazabilidad',
        icon: <List />,
        active: statusFilter === 'all',
        onClick: () => setStatusFilter('all'),
      },
      {
        id: 'pendientes_art',
        label: 'Pendientes en Cola',
        value: stats.pending,
        hint: `${stats.needsFixes + stats.formalReturned} esperando ajustes/subsanación del autor`,
        badge:
          stats.pending > 0
            ? { text: 'En cola', tone: 'warning' }
            : { text: 'Al día', tone: 'neutral' },
        active: statusFilter === 'pending',
        onClick: () => setStatusFilter(statusFilter === 'pending' ? 'all' : 'pending'),
      },
      {
        id: 'aprobados_art',
        label: 'Aprobados (≤ 20%)',
        value: stats.approved,
        hint: `${stats.firstAttemptApproved} aprobados en 1er intento`,
        badge: { text: 'Cumple L5', tone: 'success' },
        active: statusFilter === 'APROBADO',
        onClick: () => setStatusFilter(statusFilter === 'APROBADO' ? 'all' : 'APROBADO'),
      },
      {
        id: 'promedio_art',
        label: 'Promedio Evaluado',
        value: stats.avgPct === '—' ? 'Sin calificar' : `${stats.avgPct}%`,
        hint: `Ajustes/Devueltos: ${stats.needsFixes + stats.formalReturned} · Cerrados/Rech.: ${stats.rejectedMax + stats.rejectedPub}`,
        icon: <ShieldCheck />,
        active: statusFilter === 'REQUIERE_AJUSTES',
        onClick: () =>
          setStatusFilter(
            statusFilter === 'REQUIERE_AJUSTES' ? 'all' : 'REQUIERE_AJUSTES',
          ),
      },
    ],
    [stats, statusFilter],
  );

  const selectedArticleShareText = useMemo(() => {
    if (!selectedArticle) return '';
    const sim = selectedArticle.similarityService;
    const stLabel = STATUS_BADGE_META[sim?.status || 'SOLICITADO']?.label || sim?.status;
    const lastAtt = sim?.attempts?.[sim.attempts.length - 1];
    const lines = [
      `Dictamen de Similitud Compilatio — Universidad Simón Bolívar`,
      `Expediente: ${selectedArticle.articleCode}`,
      `Manuscrito: ${selectedArticle.title}`,
      `Investigador: ${selectedArticle.authorName} (${shortFaculty(selectedArticle.faculty)})`,
      `Estado: ${stLabel}`,
      `Intento actual: ${sim?.currentAttempt || sim?.attempts?.length || 1}/3`,
      `Porcentaje de similitud: ${sim?.latestPercentage != null ? `${sim.latestPercentage}%` : 'Pendiente'}`,
    ];
    if (lastAtt?.observations) {
      lines.push(`Observaciones: ${lastAtt.observations}`);
    }
    if (lastAtt?.reportPdfUrl) {
      lines.push(`Reporte PDF: ${lastAtt.reportPdfUrl}`);
    }
    return lines.join('\n');
  }, [selectedArticle]);

  const createModeOptions = useMemo(() => {
    const base: Array<{ value: CreateRequestMode; label: string; count?: number }> = [
      { value: 'new_article', label: 'Nuevo manuscrito ART' },
    ];
    if (articlesWithoutSimilarity.length > 0) {
      base.push({
        value: 'existing_article',
        label: 'Expediente ART existente',
        count: articlesWithoutSimilarity.length,
      });
    }
    base.push({ value: 'direct_compilatio', label: 'Tesis / Capítulo directo' });
    return base;
  }, [articlesWithoutSimilarity.length]);

  return (
    <MetrikPageShell>
      {/* Accessible hidden CSV input for Compilatio sync */}
      {canImportCsv ? (
        <input
          ref={csvInputRef}
          type="file"
          accept=".csv"
          multiple
          className="sr-only"
          disabled={importingCsv}
          onChange={(e) => {
            void handleImportCompilatioCsv(e.target.files);
            e.target.value = '';
          }}
        />
      ) : null}

      {/* ─── CABECERA INSTITUCIONAL METRI-K ─── */}
      <MetrikPageHeader
        eyebrow="INTEGRIDAD CIENTÍFICA · COMPILATIO MAGISTER"
        badgeText={
          isExecutiveSimilitud
            ? 'Umbral institucional ≤ 20%'
            : 'Seguimiento y Respuesta · Meta ≤ 20%'
        }
        badgeTone="primary"
        title={
          isExecutiveSimilitud
            ? 'Revisión de Similitud e Integridad Textual'
            : 'Seguimiento y Solicitudes de Similitud'
        }
        description={
          isExecutiveSimilitud
            ? 'Auditoría institucional de originalidad e IA generativa en artículos científicos, capítulos y trabajos de grado.'
            : 'Bandeja operativa para atender y responder solicitudes de revisión de similitud Compilatio Magister+ (umbral ≤ 20%) y consultar el histórico de revisiones.'
        }
        metadata={
          <span className="font-mono text-[11px] tabular-nums text-fg-subtle">
            {isExecutiveSimilitud
              ? `${compAnalytics.byReviewer.length} revisores · ${yearFilteredCompRecords.length} registros Compilatio · ${vigenciaLabel}`
              : `${stats.total} en bandeja · ${yearFilteredCompRecords.length} en histórico Compilatio · ${vigenciaLabel}`}
          </span>
        }
        actions={
          <>
            <MetrikShareViewButton title="Auditoría de Similitud Compilatio — Unisimón" />
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={loading}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void reloadData()}
            >
              Actualizar
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Download aria-hidden="true" />}
              onClick={() =>
                void (activeTab === 'bandeja'
                  ? handleExportArticlesExcel()
                  : handleExportCompilatioExcel())
              }
            >
              Exportar Excel
            </Button>
            {canImportCsv ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={importingCsv}
                leftIcon={<Upload aria-hidden="true" />}
                onClick={() => csvInputRef.current?.click()}
              >
                Importar CSV
              </Button>
            ) : null}
            {canCreateEncargo ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Plus aria-hidden="true" />}
                onClick={() => setShowCreateModal(true)}
              >
                {isExecutiveSimilitud ? 'Nuevo Encargo' : 'Registrar caso especial'}
              </Button>
            ) : null}
          </>
        }
      />

      {/* ─── BARRA FIJA (STICKY) MULTI-AÑO DE VIGENCIA ─── */}
      <MetrikVigenciaBar
        items={vigenciaItems}
        selectedYears={selectedYears}
        onToggleYear={(val) => setSelectedYears((prev) => toggleVigenciaYear(prev, val))}
        onClear={() => setSelectedYears([])}
      />

      {/* ─── NAVEGACIÓN PRINCIPAL EN UNA SOLA FILA DESLIZABLE ─── */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as SimilitudTab)}
        className="w-full min-w-0 space-y-4 sm:space-y-5"
      >
        <MetrikScrollableTabsList>
          {!isExecutiveSimilitud ? (
            <TabsTrigger value="bandeja" className="gap-1.5">
              <Inbox className="size-4" aria-hidden="true" />
              <span>Bandeja de Solicitudes</span>
              <Badge
                tone={stats.pending > 0 ? 'warning' : 'neutral'}
                size="sm"
                className="tabular-nums"
              >
                {stats.total}
              </Badge>
            </TabsTrigger>
          ) : null}
          {isExecutiveSimilitud ? (
            <TabsTrigger value="compilatio_dashboard" className="gap-1.5">
              <BarChart3 className="size-4" aria-hidden="true" />
              <span>Analítica y Métricas</span>
            </TabsTrigger>
          ) : null}
          <TabsTrigger value="compilatio_list" className="gap-1.5">
            <FolderOpen className="size-4" aria-hidden="true" />
            <span>Histórico de Similitud</span>
            <Badge tone="neutral" size="sm" className="tabular-nums">
              {compFilteredRecords.length}
            </Badge>
          </TabsTrigger>
          {isExecutiveSimilitud ? (
            <>
              <TabsTrigger value="indicadores" className="gap-1.5">
                <Users className="size-4" aria-hidden="true" />
                <span>Asignación por Facultad</span>
                <Badge tone="neutral" size="sm" className="tabular-nums">
                  {facultyAssignmentRows.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="bandeja" className="gap-1.5">
                <Inbox className="size-4" aria-hidden="true" />
                <span>Bandeja de Solicitudes</span>
                <Badge
                  tone={stats.pending > 0 ? 'warning' : 'neutral'}
                  size="sm"
                  className="tabular-nums"
                >
                  {stats.total}
                </Badge>
              </TabsTrigger>
            </>
          ) : null}
        </MetrikScrollableTabsList>

        {/* ─── SELECTOR COMPARTIDO DE UNIVERSO COMPILATIO (Tabs 1 y 3) ─── */}
        {isCompilatioTab ? (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
              <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle shrink-0">
                Universo
              </span>
              <MetrikChipFilterBar
                ariaLabel="Filtrar universo Compilatio"
                value={compScope}
                onChange={setCompScope}
                items={[
                  {
                    value: 'ALL',
                    label: 'Todo Compilatio',
                    count: compScopeCounts.total,
                  },
                  {
                    value: 'ARTICLES',
                    label: 'Artículos y Libros',
                    count: compScopeCounts.articlesAndChapters,
                  },
                  {
                    value: 'THESES',
                    label: 'Tesis y Pregrado/Posgrado',
                    count: compScopeCounts.thesesAndProjects,
                  },
                ]}
              />
            </div>

            <MetrikActiveFilterBar
              visible={hasActiveCompFilters}
              onReset={resetCompFilters}
              summary={
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <span>
                    Mostrando <strong>{compFilteredRecords.length}</strong> de{' '}
                    {compRecords.length} documentos Compilatio
                  </span>
                  {selectedYears.length > 0 ? (
                    <Badge tone="primary" size="sm">
                      Vigencia: {vigenciaLabel}
                    </Badge>
                  ) : null}
                  {compScope !== 'ALL' ? (
                    <Badge tone="neutral" size="sm">
                      {compScope === 'ARTICLES'
                        ? 'Artículos y Libros'
                        : 'Tesis y Pregrado/Posgrado'}
                    </Badge>
                  ) : null}
                  {compCollectionFilter !== 'all' ? (
                    <Badge tone="primary" size="sm">
                      Colección:{' '}
                      {uniqueCollections.find(([id]) => id === compCollectionFilter)?.[1] ||
                        compCollectionFilter}
                    </Badge>
                  ) : null}
                  {compReviewerFilter !== 'all' ? (
                    <Badge tone="info" size="sm">
                      Revisor: {compReviewerFilter}
                    </Badge>
                  ) : null}
                  {compStatusFilter !== 'all' ? (
                    <Badge tone="warning" size="sm">
                      {COMP_STATUS_LABELS[compStatusFilter]}
                    </Badge>
                  ) : null}
                </span>
              }
            />
          </div>
        ) : null}

        {/* ==================================================================== */}
        {/* PESTAÑA 1: ANALÍTICA Y MÉTRICAS COMPILATIO                           */}
        {/* ==================================================================== */}
        {isExecutiveSimilitud ? (
        <TabsContent value="compilatio_dashboard" className="space-y-4 sm:space-y-6 mt-0">
          {loading && compRecords.length === 0 ? (
            <MetrikLoadingState kpiCount={5} rows={6} />
          ) : (
            <>
              <MetrikKpiStrip items={compilatioKpis} columns={5} />

              {/* Barra proporcional de rangos de similitud y niveles de IA (clic filtra en compilatio_list) */}
              <MetrikSectionCard
                eyebrow="CONCILIACIÓN PROPORCIONAL · CROSS-FILTERING"
                title="Distribución de Rangos de Similitud y Detección de IA"
                description="Selecciona cualquier rango para auditar sus documentos nominales en el Registro Maestro Compilatio."
              >
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="min-w-0 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                        Rangos de Similitud Textual ({compAnalytics.evaluatedCount} evaluados)
                      </span>
                      <Badge tone="success" size="sm" className="tabular-nums">
                        {compAnalytics.approvalRate}% ≤ 20%
                      </Badge>
                    </div>
                    <MetrikSegmentedBar
                      ariaLabel="Distribución de rangos de similitud textual"
                      segments={compAnalytics.simBuckets.map((b) => ({
                        id: b.id,
                        label: b.range,
                        value: b.count,
                        tone: b.tone,
                        detail: `${b.count} docs`,
                      }))}
                    />
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {compAnalytics.simBuckets.map((b) => (
                        <Button
                          key={b.id}
                          type="button"
                          variant={compStatusFilter === b.id ? 'secondary' : 'outline'}
                          size="sm"
                          onClick={() => {
                            setCompStatusFilter(b.id);
                            setActiveTab('compilatio_list');
                          }}
                          className="tabular-nums"
                        >
                          {b.range} ({b.count})
                        </Button>
                      ))}
                    </div>
                  </div>

                  <div className="min-w-0 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                        Niveles de Escritura Potencial IA ({compAnalytics.withAiCount} auditados)
                      </span>
                      <Badge tone="info" size="sm" className="tabular-nums">
                        Media {compAnalytics.avgAi}%
                      </Badge>
                    </div>
                    <MetrikSegmentedBar
                      ariaLabel="Distribución de niveles de escritura potencial con IA"
                      segments={compAnalytics.aiBuckets.map((b) => ({
                        id: b.id,
                        label: b.range,
                        value: b.count,
                        tone: b.tone,
                        detail: `${b.count} docs`,
                      }))}
                    />
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {compAnalytics.aiBuckets.map((b) => (
                        <Button
                          key={b.id}
                          type="button"
                          variant={compStatusFilter === b.id ? 'secondary' : 'outline'}
                          size="sm"
                          onClick={() => {
                            setCompStatusFilter(b.id);
                            setActiveTab('compilatio_list');
                          }}
                          className="tabular-nums"
                        >
                          {b.range} ({b.count})
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>
              </MetrikSectionCard>

              {/* Gráficos Recharts Fila 1: Por Colección y Por Revisor */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <MetrikSectionCard
                  eyebrow="COBERTURA POR CARPETA"
                  title="Revisiones por Colección Compilatio"
                  description="Comparativo entre obras aprobadas (≤ 20%) y obras con requerimiento de ajuste."
                >
                  <div className="h-64 sm:h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart
                        data={compAnalytics.byCollection}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke={METRIK_CHART_COLORS.border}
                        />
                        <XAxis
                          type="number"
                          allowDecimals={false}
                          tick={METRIK_CHART_AXIS_TICK}
                        />
                        <YAxis
                          type="category"
                          dataKey="shortLabel"
                          width={112}
                          tick={METRIK_CHART_AXIS_TICK}
                        />
                        <Tooltip
                          contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                          labelFormatter={(label, payload) =>
                            (payload?.[0]?.payload as CollectionSummaryRow | undefined)
                              ?.collectionLabel ?? String(label)
                          }
                        />
                        <Legend iconType="circle" iconSize={8} />
                        <Bar
                          dataKey="aprobados"
                          name="Cumple ≤ 20%"
                          stackId="a"
                          fill={METRIK_CHART_COLORS.teal}
                        />
                        <Bar
                          dataKey="ajustes"
                          name="Superó 20% (ajustar)"
                          stackId="a"
                          fill={METRIK_CHART_COLORS.coral}
                          radius={[0, 4, 4, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </MetrikSectionCard>

                <MetrikSectionCard
                  eyebrow="CAPACIDAD OPERATIVA"
                  title={
                    selectedYears.length > 0
                      ? `Gestión por Profesional Revisor (${vigenciaLabel})`
                      : 'Gestión Histórica por Profesional Revisor'
                  }
                  description="Volumen de artículos científicos, capítulos y tesis de posgrado auditados por revisor."
                >
                  <div className="h-64 sm:h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart
                        data={compAnalytics.byReviewer}
                        margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke={METRIK_CHART_COLORS.border}
                        />
                        <XAxis dataKey="shortName" tick={METRIK_CHART_AXIS_TICK} />
                        <YAxis
                          allowDecimals={false}
                          width={32}
                          tick={METRIK_CHART_AXIS_TICK}
                        />
                        <Tooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                        <Legend iconType="circle" iconSize={8} />
                        <Bar
                          dataKey="articulos"
                          name="Artículos y Capítulos"
                          stackId="a"
                          fill={METRIK_CHART_COLORS.blue}
                        />
                        <Bar
                          dataKey="tesisYProyectos"
                          name="Tesis y Proyectos"
                          stackId="a"
                          fill={METRIK_CHART_COLORS.amber}
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </MetrikSectionCard>
              </div>

              {/* Gráficos Fila 2: PieChart de Similitud + MetrikCrossFilterCard de IA */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <MetrikSectionCard
                  eyebrow="COLUMNA OFICIAL SIMILITUDES"
                  title="Concentración por Rangos de Similitud"
                  description="Distribución sobre obras calificadas frente al umbral institucional del 20%."
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                    <div className="h-56 sm:h-60 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <PieChart>
                          <Pie
                            data={compAnalytics.simBuckets.filter((b) => b.count > 0)}
                            dataKey="count"
                            nameKey="range"
                            cx="50%"
                            cy="50%"
                            innerRadius={44}
                            outerRadius={76}
                            paddingAngle={2}
                          >
                            {compAnalytics.simBuckets
                              .filter((b) => b.count > 0)
                              .map((entry) => (
                                <Cell key={entry.id} fill={entry.fill} />
                              ))}
                          </Pie>
                          <Tooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="space-y-2 min-w-0">
                      {compAnalytics.simBuckets.map((b) => {
                        const pct =
                          compAnalytics.evaluatedCount > 0
                            ? ((b.count / compAnalytics.evaluatedCount) * 100).toFixed(1)
                            : '0.0';
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => {
                              setCompStatusFilter(b.id);
                              setActiveTab('compilatio_list');
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded-lg border border-border bg-bg/60 hover:bg-surface-muted/70 px-3 py-2 text-left transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className="text-xs font-medium text-fg truncate">
                              {b.range}
                            </span>
                            <Badge tone={b.tone} size="sm" className="tabular-nums shrink-0">
                              {b.count} ({pct}%)
                            </Badge>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </MetrikSectionCard>

                <MetrikCrossFilterCard
                  eyebrow="DIAGNÓSTICO ORIENTATIVO DE INTEGRIDAD"
                  title={`Detección de Escritura con IA (${compAnalytics.withAiCount} evaluados)`}
                  icon={<Cpu />}
                  selectedId={compStatusFilter}
                  onSelect={(id) => {
                    setCompStatusFilter(id as CompStatusFilter);
                    setActiveTab('compilatio_list');
                  }}
                  rows={compAnalytics.aiBuckets.map((b) => {
                    const sharePct =
                      compAnalytics.total > 0 ? (b.count / compAnalytics.total) * 100 : 0;
                    return {
                      id: b.id,
                      label: b.range,
                      primaryMetric: `${b.count} docs (${sharePct.toFixed(0)}%)`,
                      secondaryLeft: 'Clic para auditar listado nominal',
                      sharePct,
                      tone: b.tone,
                    };
                  })}
                />
              </div>

              {/* Evolución Antes -> Después (Reducción de Similitud entre Intentos) */}
              {improvementCases.length > 0 ? (
                <MetrikSectionCard
                  eyebrow="ACOMPAÑAMIENTO EDITORIAL · EVIDENCIA DE MEJORA"
                  title="Reducción de Similitud entre Intentos (Antes y Después)"
                  description="Casos documentados en Compilatio con disminución verificada de similitud y textos sospechosos tras retroalimentación del equipo."
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {improvementCases.map((c, idx) => {
                      const delta = Number((c.beforeVal - c.afterVal).toFixed(1));
                      return (
                        <div
                          key={`${c.work}-${idx}`}
                          className="rounded-xl border border-border bg-bg/60 p-3.5 flex flex-col justify-between gap-2.5 min-w-0"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle truncate">
                                {c.docType}
                              </span>
                              {delta > 0 ? (
                                <Badge tone="primary" size="sm" className="tabular-nums shrink-0">
                                  <TrendingDown className="size-3 mr-1" aria-hidden="true" />-
                                  {delta}%
                                </Badge>
                              ) : null}
                            </div>
                            <div className="text-xs sm:text-sm font-semibold text-fg leading-snug break-words">
                              {c.work}
                            </div>
                          </div>

                          <div className="space-y-1.5 pt-1 border-t border-border/70">
                            <div className="flex flex-wrap items-center justify-between gap-1.5 tabular-nums">
                              <Badge tone="danger" size="sm">
                                Antes: {c.beforeVal}%
                              </Badge>
                              <ArrowRight
                                className="size-3.5 text-fg-subtle shrink-0"
                                aria-hidden="true"
                              />
                              <Badge tone="success" size="sm">
                                Después: {c.afterVal}%
                              </Badge>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-fg-muted">
                              <span className="truncate">{c.metric}</span>
                              <span className="truncate font-medium">{c.reviewer}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </MetrikSectionCard>
              ) : null}

              {/* Desglose Oficial por Colección Compilatio en MetrikDataTable */}
              <MetrikSectionCard
                eyebrow="CONSOLIDADO POR COLECCIÓN"
                title={`Desglose Oficial por Carpeta Compilatio (${compAnalytics.byCollection.length})`}
                description="Selecciona cualquier carpeta o el botón Inspeccionar para filtrar sus obras en el Registro Maestro."
              >
                <MetrikDataTable
                  columns={collectionColumns}
                  data={compAnalytics.byCollection}
                  resetKey={`${serializedYears}-${compScope}-${compStatusFilter}-${compReviewerFilter}`}
                  searchFn={collectionSearchFn}
                  searchPlaceholder="Buscar colección, facultad o profesional..."
                  searchAriaLabel="Buscar colección Compilatio"
                  pageSize={15}
                  stackOnMobile
                  emptyTitle="No hay colecciones para los filtros activos"
                  emptyDescription="Restablece los filtros activos para visualizar todas las carpetas Compilatio."
                  onClearFilters={hasActiveCompFilters ? resetCompFilters : undefined}
                />
              </MetrikSectionCard>
            </>
          )}
        </TabsContent>
        ) : null}

        {/* ==================================================================== */}
        {/* PESTAÑA 2: SOLICITUDES Y ENCARGOS EN BANDEJA ART                     */}
        {/* ==================================================================== */}
        <TabsContent value="bandeja" className="space-y-4 sm:space-y-5 mt-0">
          {loading && articles.length === 0 ? (
            <MetrikLoadingState kpiCount={4} rows={6} />
          ) : (
            <>
              <MetrikKpiStrip items={bandejaKpis} columns={4} />

              <MetrikSectionCard
                eyebrow="VENTANILLA DE ARTÍCULOS · LINEAMIENTO L5"
                title="Bandeja Operativa de Solicitudes y Encargos ART"
                description="Control de hasta 3 intentos por manuscrito científico, adjuntos PDF Compilatio y sincronización bidireccional con Trazabilidad."
              >
                <div className="space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                    <MetrikChipFilterBar
                      ariaLabel="Filtrar solicitudes por estado"
                      value={statusFilter}
                      onChange={setStatusFilter}
                      items={[
                        { value: 'all', label: 'Todas', count: stats.total },
                        { value: 'pending', label: 'En cola', count: stats.pending },
                        {
                          value: 'DEVUELTO_FORMAL',
                          label: 'Devuelto formal',
                          count: stats.formalReturned,
                        },
                        {
                          value: 'REQUIERE_AJUSTES',
                          label: 'Requiere ajustes',
                          count: stats.needsFixes,
                        },
                        {
                          value: 'APROBADO',
                          label: 'Aprobados ≤ 20%',
                          count: stats.approved,
                        },
                        {
                          value: 'RECHAZADO_MAX_INTENTOS',
                          label: 'Tope 3 intentos',
                          count: stats.rejectedMax,
                        },
                        {
                          value: 'RECHAZADO_PUBLICACIONES',
                          label: 'Rechazados Pub.',
                          count: stats.rejectedPub,
                        },
                      ]}
                    />

                    {myAssignment ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <Checkbox
                          id="only-my-assigned-checkbox"
                          checked={onlyMyAssigned}
                          onCheckedChange={(checked) =>
                            setOnlyMyAssignedOverride(checked === true)
                          }
                        />
                        <Label
                          htmlFor="only-my-assigned-checkbox"
                          className="text-xs font-medium cursor-pointer"
                        >
                          Solo mi bandeja ({shortFaculty(myAssignment.canonicalFaculty)})
                        </Label>
                      </div>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="bandeja-faculty-filter">Facultad</Label>
                      <Select value={facultyFilter} onValueChange={setFacultyFilter}>
                        <SelectTrigger id="bandeja-faculty-filter">
                          <SelectValue placeholder="Todas las Facultades" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todas las Facultades</SelectItem>
                          {CANONICAL_FACULTIES.map((f) => (
                            <SelectItem key={f} value={f}>
                              {shortFaculty(f)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="bandeja-campus-filter">Sede Institucional</Label>
                      <Select value={campusFilter} onValueChange={setCampusFilter}>
                        <SelectTrigger id="bandeja-campus-filter">
                          <SelectValue placeholder="Ambas Sedes" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Ambas Sedes</SelectItem>
                          <SelectItem value="Barranquilla">Barranquilla</SelectItem>
                          <SelectItem value="Cúcuta">Cúcuta</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <MetrikActiveFilterBar
                    visible={hasActiveBandejaFilters}
                    onReset={resetBandejaFilters}
                    summary={
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <span>
                          Mostrando <strong>{filteredRequests.length}</strong> de{' '}
                          {allSimilarityRequests.length} encargos ART
                        </span>
                        {selectedYears.length > 0 ? (
                          <Badge tone="primary" size="sm">
                            Vigencia: {vigenciaLabel}
                          </Badge>
                        ) : null}
                        {statusFilter !== 'all' ? (
                          <Badge tone="primary" size="sm">
                            Estado:{' '}
                            {statusFilter === 'pending'
                              ? 'En cola'
                              : STATUS_BADGE_META[statusFilter as SimilarityStatus]?.label ||
                                statusFilter}
                          </Badge>
                        ) : null}
                        {facultyFilter !== 'all' ? (
                          <Badge tone="info" size="sm">
                            {shortFaculty(facultyFilter)}
                          </Badge>
                        ) : null}
                        {campusFilter !== 'all' ? (
                          <Badge tone="neutral" size="sm">
                            Sede {campusFilter}
                          </Badge>
                        ) : null}
                        {onlyMyAssigned ? (
                          <Badge tone="primary" size="sm">
                            Solo mi bandeja
                          </Badge>
                        ) : null}
                      </span>
                    }
                  />

                  <MetrikDataTable
                    columns={bandejaColumns}
                    data={filteredRequests}
                    resetKey={`${serializedYears}-${statusFilter}-${facultyFilter}-${campusFilter}-${onlyMyAssigned}`}
                    searchFn={bandejaSearchFn}
                    searchPlaceholder="Buscar por código ART, investigador, cédula, manuscrito o revista..."
                    searchAriaLabel="Buscar solicitudes de similitud ART"
                    pageSize={20}
                    stackOnMobile
                    emptyIcon={<Inbox aria-hidden="true" />}
                    emptyTitle="No hay solicitudes activas en la Bandeja ART para este filtro"
                    emptyDescription={`Puedes consultar las ${compRecords.length} revisiones auditadas en el Registro Maestro Compilatio o radicar un nuevo encargo.`}
                    onClearFilters={hasActiveBandejaFilters ? resetBandejaFilters : undefined}
                  />
                </div>
              </MetrikSectionCard>
            </>
          )}
        </TabsContent>

        {/* ==================================================================== */}
        {/* PESTAÑA 3: REGISTRO MAESTRO COMPILATIO                               */}
        {/* ==================================================================== */}
        <TabsContent value="compilatio_list" className="space-y-4 sm:space-y-5 mt-0">
          {loading && compRecords.length === 0 ? (
            <MetrikLoadingState kpiCount={3} rows={8} />
          ) : (
            <MetrikSectionCard
              eyebrow="AUDITORÍA NOMINAL POR HASH SHA-1"
              title={`Directorio Auditado en Compilatio Magister+ (${compFilteredRecords.length} de ${compRecords.length})${selectedYears.length > 0 ? ` · ${vigenciaLabel}` : ''}`}
              description="Trazabilidad nominal por ID de documento, colección, revisor editorial, similitud textual, escritura IA y textos sospechosos."
            >
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="comp-collection-select">Colección / Carpeta</Label>
                    <Select
                      value={compCollectionFilter}
                      onValueChange={setCompCollectionFilter}
                    >
                      <SelectTrigger id="comp-collection-select">
                        <SelectValue placeholder="Todas las carpetas" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">
                          Todas las carpetas ({uniqueCollections.length})
                        </SelectItem>
                        {uniqueCollections.map(([id, label]) => (
                          <SelectItem key={id} value={id}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="comp-reviewer-select">Profesional Revisor</Label>
                    <Select value={compReviewerFilter} onValueChange={setCompReviewerFilter}>
                      <SelectTrigger id="comp-reviewer-select">
                        <SelectValue placeholder="Todos los revisores" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">
                          Todos los revisores ({uniqueReviewers.length})
                        </SelectItem>
                        {uniqueReviewers.map((rev) => (
                          <SelectItem key={rev} value={rev}>
                            {rev}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="comp-status-select">Dictamen / Rango</Label>
                    <Select
                      value={compStatusFilter}
                      onValueChange={(v) => setCompStatusFilter(v as CompStatusFilter)}
                    >
                      <SelectTrigger id="comp-status-select">
                        <SelectValue placeholder="Todos los dictámenes" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectLabel>Dictámenes principales</SelectLabel>
                          <SelectItem value="all">Todos los dictámenes</SelectItem>
                          <SelectItem value="aprobado">Cumplen similitud (≤ 20%)</SelectItem>
                          <SelectItem value="ajustes">Superaron 20% similitud</SelectItem>
                          <SelectItem value="alerta_ia">Escritura IA &gt; 30%</SelectItem>
                          <SelectItem value="en_proceso">En proceso de calificación</SelectItem>
                        </SelectGroup>
                        <SelectGroup>
                          <SelectLabel>Rangos de similitud</SelectLabel>
                          <SelectItem value="sim_0_5">Similitud 0% – 5% (Óptimo)</SelectItem>
                          <SelectItem value="sim_5_10">Similitud 5.1% – 10% (Bajo)</SelectItem>
                          <SelectItem value="sim_10_20">Similitud 10.1% – 20% (Apto)</SelectItem>
                        </SelectGroup>
                        <SelectGroup>
                          <SelectLabel>Niveles de detección IA</SelectLabel>
                          <SelectItem value="ia_0_10">IA 0% – 10% (Bajo)</SelectItem>
                          <SelectItem value="ia_10_25">IA 10.1% – 25% (Moderado)</SelectItem>
                          <SelectItem value="ia_25_50">IA 25.1% – 50% (Seguimiento)</SelectItem>
                          <SelectItem value="ia_gt_50">IA &gt; 50% (Alerta ética)</SelectItem>
                          <SelectItem value="ia_none">Sin detector IA activo</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <MetrikDataTable
                  columns={compRecordColumns}
                  data={compFilteredRecords}
                  resetKey={`${serializedYears}-${compScope}-${compCollectionFilter}-${compReviewerFilter}-${compStatusFilter}`}
                  searchFn={compSearchFn}
                  searchPlaceholder="Buscar por título del documento, autor, carpeta o ID SHA-1..."
                  searchAriaLabel="Buscar documentos en el Registro Maestro Compilatio"
                  pageSize={20}
                  stackOnMobile
                  emptyTitle="No se encontraron documentos Compilatio"
                  emptyDescription="Ajusta la búsqueda o limpia los filtros de colección, revisor y dictamen."
                  onClearFilters={hasActiveCompFilters ? resetCompFilters : undefined}
                />
              </div>
            </MetrikSectionCard>
          )}
        </TabsContent>

        {/* ==================================================================== */}
        {/* PESTAÑA 4: ASIGNACIÓN OFICIAL POR FACULTAD                           */}
        {/* ==================================================================== */}
        {isExecutiveSimilitud ? (
        <TabsContent value="indicadores" className="space-y-4 sm:space-y-5 mt-0">
          <MetrikKpiStrip items={bandejaKpis} columns={4} />

          <MetrikActiveFilterBar
            visible={selectedYears.length > 0}
            onReset={() => setSelectedYears([])}
            summary={
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <span>Corte de asignación filtrado por vigencia:</span>
                <Badge tone="primary" size="sm">
                  {vigenciaLabel}
                </Badge>
              </span>
            }
          />

          <MetrikSectionCard
            eyebrow={`LINEAMIENTO DE PUBLICACIÓN · ${vigenciaLabel.toUpperCase()}`}
            title="Asignación Oficial de Profesionales por Facultad y Sede"
            description="Distribución institucional de gestores responsables de auditoría de similitud Compilatio y atención de la Ventanilla de Artículos."
          >
            <MetrikDataTable
              columns={assignmentColumns}
              data={facultyAssignmentRows}
              resetKey={serializedYears}
              searchFn={assignmentSearchFn}
              searchPlaceholder="Buscar profesional, facultad o sede..."
              searchAriaLabel="Buscar asignación por facultad"
              pageSize={15}
              stackOnMobile
              emptyIcon={<Building2 aria-hidden="true" />}
              emptyTitle="Sin asignaciones registradas"
            />
          </MetrikSectionCard>
        </TabsContent>
        ) : null}
      </Tabs>

      {/* ====================================================================== */}
      {/* SHEET 1: GESTIÓN DE SIMILITUD E HISTORIAL DE INTENTOS (ART)            */}
      {/* ====================================================================== */}
      <MetrikResponsiveSheet
        open={Boolean(selectedArticle)}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
        desktopClassName="sm:max-w-2xl"
        eyebrow={
          selectedArticle
            ? `${selectedArticle.articleCode} · ${selectedArticle.campus} · ${selectedArticle.quartile}`
            : 'EXPEDIENTE ART'
        }
        title={selectedArticle?.title ?? 'Gestión de Similitud'}
        description={
          selectedArticle
            ? `Investigador: ${selectedArticle.authorName} (${selectedArticle.docId || 'Sin CC'}) · ${shortFaculty(selectedArticle.faculty)} · Profesional: ${selectedArticle.assignedProfessionalName}`
            : undefined
        }
      >
        {selectedArticle ? (
          <div className="space-y-5">
            {/* Hidden file inputs for Sheet 1 */}
            {canEdit ? (
              <>
                <input
                  ref={reviewPdfInputRef}
                  type="file"
                  accept=".pdf"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    const up = await uploadAttachment(
                      selectedArticle.articleCode,
                      'similitud_pdf',
                      f,
                    );
                    if (up) setReportFile(up);
                  }}
                />
                <input
                  ref={newAttemptInputRef}
                  type="file"
                  accept=".doc,.docx,.pdf"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    const up = await uploadAttachment(
                      selectedArticle.articleCode,
                      'manuscrito_corregido',
                      f,
                    );
                    if (up) setNewAttemptFile(up);
                  }}
                />
              </>
            ) : null}

            {/* Barra de estado vigente + Compartir nativo + Enlace a Trazabilidad */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  tone={
                    STATUS_BADGE_META[
                      selectedArticle.similarityService.status || 'SOLICITADO'
                    ]?.tone ?? 'info'
                  }
                  size="sm"
                  dot
                >
                  {
                    STATUS_BADGE_META[
                      selectedArticle.similarityService.status || 'SOLICITADO'
                    ]?.label
                  }
                </Badge>
                {selectedArticle.similarityService.latestPercentage != null ? (
                  <span className="font-mono text-xs font-bold tabular-nums text-fg">
                    Vigente: {selectedArticle.similarityService.latestPercentage}%
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <MetrikNativeShareButton
                  title={`Dictamen de Similitud ${selectedArticle.articleCode} — Unisimón`}
                  text={selectedArticleShareText}
                  label="Compartir dictamen"
                />
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <Link href="/articulos">Trazabilidad ART</Link>
                </Button>
              </div>
            </div>

            {selectedArticle.similarityService.formalReturn ? (
              <Alert
                tone={
                  selectedArticle.similarityService.status === 'RECHAZADO_PUBLICACIONES'
                    ? 'danger'
                    : 'warning'
                }
              >
                <AlertTitle>
                  {selectedArticle.similarityService.status === 'RECHAZADO_PUBLICACIONES' ||
                  selectedArticle.similarityService.formalReturn.disposition ===
                    'RECHAZADO_PUBLICACIONES'
                    ? 'Solicitud rechazada en Departamento de Publicaciones'
                    : 'Devolución formal registrada (sin consumir intento)'}{' '}
                  · {selectedArticle.similarityService.formalReturn.returnedBy}
                  {selectedArticle.similarityService.formalReturn.returnedAt
                    ? ` (${selectedArticle.similarityService.formalReturn.returnedAt.slice(0, 10)})`
                    : ''}
                </AlertTitle>
                <AlertDescription>
                  {selectedArticle.similarityService.formalReturn.comments}
                </AlertDescription>
              </Alert>
            ) : null}

            {/* Historial de Intentos (1 a 3) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-semibold text-fg">
                  Historial de Intentos de Similitud
                </h4>
                <Badge tone="neutral" size="sm" className="tabular-nums">
                  {selectedArticle.similarityService.attempts.length} de 3 permitidos
                </Badge>
              </div>

              {selectedArticle.similarityService.attempts.length === 0 ? (
                <Alert tone="info">
                  <AlertTitle>Sin rondas calificadas previas</AlertTitle>
                  <AlertDescription>
                    Registra abajo el resultado Compilatio correspondiente al Intento 1/3.
                  </AlertDescription>
                </Alert>
              ) : (
                <div className="space-y-2.5">
                  {selectedArticle.similarityService.attempts.map((att) => (
                    <div
                      key={att.attemptNumber}
                      className="rounded-xl border border-border bg-bg/60 p-3.5 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-fg tabular-nums">
                          Intento {att.attemptNumber}/3 · Radicado:{' '}
                          {att.submittedAt?.slice(0, 10) || '—'}
                        </span>
                        {att.similarityPct != null ? (
                          <Badge
                            tone={att.passed ? 'success' : 'danger'}
                            size="sm"
                            className="tabular-nums"
                          >
                            {att.passed ? (
                              <CheckCircle2 className="size-3 mr-1" aria-hidden="true" />
                            ) : (
                              <AlertTriangle className="size-3 mr-1" aria-hidden="true" />
                            )}
                            Resultado: {att.similarityPct}% (
                            {att.passed ? 'APROBADO ≤ 20%' : 'SUPERÓ 20%'})
                          </Badge>
                        ) : (
                          <Badge tone="info" size="sm">
                            Pendiente de evaluar
                          </Badge>
                        )}
                      </div>

                      {att.authorNotes ? (
                        <p className="text-fg-muted">
                          <span className="font-medium text-fg">Nota del autor:</span>{' '}
                          {att.authorNotes}
                        </p>
                      ) : null}

                      {att.observations ? (
                        <p className="text-fg-muted">
                          <span className="font-medium text-fg">
                            Observación Publicaciones ({att.reviewedBy || 'Revisor'}):
                          </span>{' '}
                          {att.observations}
                        </p>
                      ) : null}

                      {att.manuscriptUrl || att.reportPdfUrl ? (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {att.manuscriptUrl ? (
                            <Button
                              asChild
                              variant="outline"
                              size="sm"
                              leftIcon={<FileText aria-hidden="true" />}
                            >
                              <a
                                href={att.manuscriptUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Manuscrito ({att.manuscriptName || 'Ver archivo'})
                              </a>
                            </Button>
                          ) : null}
                          {att.reportPdfUrl ? (
                            <Button
                              asChild
                              variant="secondary"
                              size="sm"
                              leftIcon={<ShieldCheck aria-hidden="true" />}
                            >
                              <a
                                href={att.reportPdfUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Reporte PDF ({att.reportPdfName || 'Descargar'})
                              </a>
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Formulario de Calificación Compilatio */}
            {canEdit ? (
              <div className="rounded-xl border border-border bg-surface p-4 space-y-3.5">
                <div className="space-y-0.5">
                  <h4 className="font-display text-sm font-semibold text-fg">
                    Registrar Resultado Compilatio (Intento actual:{' '}
                    {Math.max(1, selectedArticle.similarityService.attempts.length)}/3)
                  </h4>
                  <p className="text-xs text-fg-muted">
                    Un porcentaje ≤ 20% aprueba automáticamente el Lineamiento L5 y sincroniza el
                    Registro Maestro.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="sim-pct-input" required>
                      % de Similitud obtenido
                    </Label>
                    <Input
                      id="sim-pct-input"
                      type="number"
                      min={0}
                      max={100}
                      step="0.1"
                      placeholder="Ej: 6.4"
                      value={pctInput}
                      onChange={(e) => setPctInput(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="sim-ai-pct-input">% Escritura IA (opcional)</Label>
                    <Input
                      id="sim-ai-pct-input"
                      type="number"
                      min={0}
                      max={100}
                      step="0.1"
                      placeholder="Ej: 12.0"
                      value={reviewAiPctInput}
                      onChange={(e) => setReviewAiPctInput(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label>Certificado / Reporte PDF Compilatio</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    fullWidth
                    loading={uploadingKind === 'similitud_pdf'}
                    leftIcon={<Upload aria-hidden="true" />}
                    onClick={() => reviewPdfInputRef.current?.click()}
                  >
                    {reportFile
                      ? `Adjunto: ${reportFile.fileName}`
                      : 'Seleccionar PDF de similitud'}
                  </Button>
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label
                    htmlFor="sim-obs-textarea"
                    required={
                      pctInput.trim() !== '' &&
                      !Number.isNaN(Number(pctInput)) &&
                      Number(pctInput) > 20
                    }
                  >
                    Observaciones / Recomendaciones al investigador
                  </Label>
                  <Textarea
                    id="sim-obs-textarea"
                    rows={3}
                    invalid={
                      pctInput.trim() !== '' &&
                      !Number.isNaN(Number(pctInput)) &&
                      Number(pctInput) > 20 &&
                      obsInput.trim().length < 4
                    }
                    placeholder="Ej: Excluidas referencias y citas textuales menores a 1%; o indique secciones a parafrasear si supera el 20%."
                    value={obsInput}
                    onChange={(e) => setObsInput(e.target.value)}
                  />
                  {pctInput.trim() !== '' &&
                  !Number.isNaN(Number(pctInput)) &&
                  Number(pctInput) > 20 ? (
                    <p
                      className={
                        obsInput.trim().length < 4
                          ? 'text-xs font-medium text-danger'
                          : 'text-xs text-fg-muted'
                      }
                    >
                      El porcentaje supera el 20%: es obligatorio registrar las observaciones o
                      ajustes requeridos para el autor (mínimo 4 caracteres).
                    </p>
                  ) : null}
                </div>

                <div className="flex justify-end pt-1">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={busy}
                    disabled={
                      busy ||
                      (pctInput.trim() !== '' &&
                        !Number.isNaN(Number(pctInput)) &&
                        Number(pctInput) > 20 &&
                        obsInput.trim().length < 4)
                    }
                    leftIcon={<CheckCircle2 aria-hidden="true" />}
                    onClick={() => void handleSaveSimilarityReview()}
                  >
                    Guardar Dictamen de Similitud
                  </Button>
                </div>
              </div>
            ) : null}

            {/* Acordeón de Devolución Formal (sin gastar intento) o Rechazo en Publicaciones */}
            {canEdit ? (
              <Collapsible
                open={formalReturnOpen}
                onOpenChange={setFormalReturnOpen}
                className="rounded-xl border border-border bg-surface-muted/40"
              >
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-fast hover:bg-surface-muted/70 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-display text-xs sm:text-sm font-semibold text-fg">
                        ¿El archivo no es evaluable aún? Devolver sin gastar intento / Rechazar
                      </div>
                      <div className="text-xs text-fg-muted">
                        Para PDF escaneado como imagen, archivo equivocado, anexos mal incluidos o
                        solicitud inelegible.
                      </div>
                    </div>
                    <ChevronDown
                      className={`size-4 shrink-0 text-fg-muted transition-transform duration-fast ${
                        formalReturnOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent className="px-4 pb-4 pt-1 space-y-3 border-t border-border">
                  <div className="space-y-1.5 min-w-0 pt-2">
                    <Label htmlFor="formal-return-comments" required>
                      Motivo de la devolución formal o rechazo (mínimo 4 caracteres)
                    </Label>
                    <Textarea
                      id="formal-return-comments"
                      rows={3}
                      placeholder="Ej: El archivo PDF fue escaneado como imagen y Compilatio no extrae texto; por favor cargue el manuscrito editable en Word (.docx) sin anexos."
                      value={formalReturnComments}
                      onChange={(e) => setFormalReturnComments(e.target.value)}
                    />
                    {formalReturnComments.trim().length > 0 &&
                    formalReturnComments.trim().length < 4 ? (
                      <p className="text-xs font-medium text-danger">
                        Escribe al menos 4 caracteres detallando el motivo para el investigador.
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      loading={busy}
                      disabled={busy || formalReturnComments.trim().length < 4}
                      leftIcon={<RotateCcw aria-hidden="true" />}
                      onClick={() => void handleReturnOrRejectSimilarity('DEVOLVER')}
                    >
                      Devolver sin gastar intento
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      loading={busy}
                      disabled={busy || formalReturnComments.trim().length < 4}
                      leftIcon={<XCircle aria-hidden="true" />}
                      onClick={() => void handleReturnOrRejectSimilarity('RECHAZAR')}
                    >
                      Rechazar solicitud
                    </Button>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            ) : null}

            {/* Formulario para abrir nuevo intento cuando requiere ajustes (< 3 intentos) */}
            {canEdit &&
            selectedArticle.similarityService.status === 'REQUIERE_AJUSTES' &&
            selectedArticle.similarityService.attempts.length < 3 ? (
              <div className="rounded-xl border border-warning/50 bg-warning-soft/40 p-4 space-y-3">
                <div className="space-y-0.5">
                  <h4 className="font-display text-sm font-semibold text-fg">
                    Radicar Manuscrito Corregido (Abrir Intento{' '}
                    {selectedArticle.similarityService.attempts.length + 1}/3)
                  </h4>
                  <p className="text-xs text-fg-muted">
                    Adjunta la versión corregida remitida por el autor para habilitar una nueva
                    ronda de evaluación.
                  </p>
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="new-attempt-notes">Nota de la nueva versión</Label>
                  <Input
                    id="new-attempt-notes"
                    type="text"
                    placeholder="Nota sobre los ajustes realizados por el autor..."
                    value={newAttemptNotes}
                    onChange={(e) => setNewAttemptNotes(e.target.value)}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={uploadingKind === 'manuscrito_corregido'}
                    leftIcon={<Upload aria-hidden="true" />}
                    onClick={() => newAttemptInputRef.current?.click()}
                  >
                    {newAttemptFile
                      ? newAttemptFile.fileName
                      : `Adjuntar manuscrito v${selectedArticle.similarityService.attempts.length + 1}`}
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={busy}
                    onClick={() => void handleSubmitNewAttempt()}
                  >
                    Abrir Intento {selectedArticle.similarityService.attempts.length + 1}/3
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* ====================================================================== */}
      {/* SHEET 2: NUEVO ENCARGO INTERNO DE SIMILITUD                            */}
      {/* ====================================================================== */}
      <MetrikResponsiveSheet
        open={showCreateModal}
        onOpenChange={setShowCreateModal}
        desktopClassName="sm:max-w-2xl"
        eyebrow="RADICACIÓN INTERNA · COMPILATIO MAGISTER+"
        title="Nuevo Encargo de Similitud"
        description="Crea un expediente ART con asignación automática por facultad, activa similitud en un expediente existente o registra tesis/capítulos directos."
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2 w-full">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowCreateModal(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={busy}
              onClick={() => void handleCreateRequest()}
            >
              Registrar Solicitud de Similitud
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Hidden file inputs for Sheet 2 */}
          <input
            ref={createReportInputRef}
            type="file"
            accept=".pdf"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              const up = await uploadAttachment('nuevo_similitud', 'similitud_pdf', f);
              if (up) setCreateReportFile(up);
            }}
          />
          <input
            ref={createManuscriptInputRef}
            type="file"
            accept=".doc,.docx,.pdf"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              const up = await uploadAttachment('manuscrito', 'manuscrito_similitud', f);
              if (up) setCreateManuscriptFile(up);
            }}
          />

          <MetrikChipFilterBar
            ariaLabel="Modalidad de radicación"
            value={createMode}
            onChange={setCreateMode}
            items={createModeOptions}
          />

          {createMode === 'direct_compilatio' ? (
            <div className="rounded-xl border border-border bg-bg/60 p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="direct-doc-type" required>
                  Tipo de Obra
                </Label>
                <Select value={directDocType} onValueChange={setDirectDocType}>
                  <SelectTrigger id="direct-doc-type">
                    <SelectValue placeholder="Tipo de obra" />
                  </SelectTrigger>
                  <SelectContent className="z-toast">
                    <SelectItem value="Tesis Posgrado / Doctoral">
                      Tesis Posgrado / Doctoral
                    </SelectItem>
                    <SelectItem value="Trabajo de Grado / Proyecto">
                      Trabajo de Grado / Proyecto
                    </SelectItem>
                    <SelectItem value="Capítulo de Libro">Capítulo de Libro</SelectItem>
                    <SelectItem value="Artículo Científico">Artículo Científico</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="direct-ai-pct">% Textos IA (opc.)</Label>
                <Input
                  id="direct-ai-pct"
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  placeholder="Ej: 14.2"
                  value={directAiPct}
                  onChange={(e) => setDirectAiPct(e.target.value)}
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="direct-susp-pct">% Sospechosos (opc.)</Label>
                <Input
                  id="direct-susp-pct"
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  placeholder="Ej: 4.5"
                  value={directSuspiciousPct}
                  onChange={(e) => setDirectSuspiciousPct(e.target.value)}
                />
              </div>
            </div>
          ) : null}

          {createMode === 'existing_article' ? (
            <div className="space-y-3">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="existing-article-select" required>
                  Expediente existente en Trazabilidad
                </Label>
                <Select
                  value={existingTargetId || undefined}
                  onValueChange={setExistingTargetId}
                >
                  <SelectTrigger id="existing-article-select">
                    <SelectValue placeholder="Seleccionar artículo registrado..." />
                  </SelectTrigger>
                  <SelectContent className="z-toast">
                    {articlesWithoutSimilarity
                      .filter((a) => Boolean(a.id))
                      .map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.articleCode} · {a.authorName} — {a.title.slice(0, 68)}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="existing-author-notes">Nota de radicación (opcional)</Label>
                <Textarea
                  id="existing-author-notes"
                  rows={2}
                  placeholder="Observaciones iniciales sobre el manuscrito a auditar..."
                  value={form.authorNotes}
                  onChange={(e) => setForm({ ...form, authorNotes: e.target.value })}
                />
              </div>
            </div>
          ) : (
            <>
              {/* Buscador rápido en Directorio de Investigadores */}
              <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 space-y-2">
                <Label htmlFor="researcher-lookup-input">
                  Autocompletar docente desde Directorio (Cédula o Correo @unisimon.edu.co)
                </Label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    id="researcher-lookup-input"
                    type="text"
                    placeholder="Ej: 72272582 o nombre@unisimon.edu.co"
                    value={lookupInput}
                    onChange={(e) => setLookupInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleLookupResearcher();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={lookingUp}
                    leftIcon={<UserCheck aria-hidden="true" />}
                    onClick={() => void handleLookupResearcher()}
                    className="shrink-0"
                  >
                    Buscar docente
                  </Button>
                </div>
              </div>

              {/* Datos del investigador en grilla mobile-first sin span roto */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="create-author-name" required={createMode === 'new_article'}>
                    Investigador / Autor Principal
                  </Label>
                  <Input
                    id="create-author-name"
                    type="text"
                    value={form.authorName}
                    onChange={(e) => setForm({ ...form, authorName: e.target.value })}
                  />
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="create-doc-id">Documento / Cédula</Label>
                  <Input
                    id="create-doc-id"
                    type="text"
                    value={form.docId}
                    onChange={(e) => setForm({ ...form, docId: e.target.value })}
                  />
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="create-author-email">Correo Institucional</Label>
                  <Input
                    id="create-author-email"
                    type="email"
                    value={form.authorEmail}
                    onChange={(e) => setForm({ ...form, authorEmail: e.target.value })}
                  />
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="create-campus-select">Sede</Label>
                  <Select
                    value={form.campus}
                    onValueChange={(v) =>
                      setForm({ ...form, campus: v as 'Barranquilla' | 'Cúcuta' })
                    }
                  >
                    <SelectTrigger id="create-campus-select">
                      <SelectValue placeholder="Seleccionar sede" />
                    </SelectTrigger>
                    <SelectContent className="z-toast">
                      <SelectItem value="Barranquilla">Barranquilla</SelectItem>
                      <SelectItem value="Cúcuta">Cúcuta</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="sm:col-span-2 space-y-1.5 min-w-0">
                  <Label htmlFor="create-faculty-select">
                    Facultad (asigna automáticamente profesional responsable)
                  </Label>
                  <Select
                    value={form.faculty}
                    onValueChange={(v) => setForm({ ...form, faculty: v })}
                  >
                    <SelectTrigger id="create-faculty-select">
                      <SelectValue placeholder="Seleccionar facultad" />
                    </SelectTrigger>
                    <SelectContent className="z-toast">
                      {CANONICAL_FACULTIES.map((f) => (
                        <SelectItem key={f} value={f}>
                          {f}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="create-manuscript-title" required>
                  Título del Manuscrito / Obra
                </Label>
                <Input
                  id="create-manuscript-title"
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </div>

              {createMode === 'new_article' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2 space-y-1.5 min-w-0">
                    <Label htmlFor="create-journal-name">Revista Destino</Label>
                    <Input
                      id="create-journal-name"
                      type="text"
                      placeholder="Ej: Heliyon / Sustainability"
                      value={form.journalName}
                      onChange={(e) => setForm({ ...form, journalName: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="create-quartile-select">Cuartil Estimado</Label>
                    <Select
                      value={form.quartile}
                      onValueChange={(v) => setForm({ ...form, quartile: v })}
                    >
                      <SelectTrigger id="create-quartile-select">
                        <SelectValue placeholder="Cuartil" />
                      </SelectTrigger>
                      <SelectContent className="z-toast">
                        <SelectItem value="Q1">Q1</SelectItem>
                        <SelectItem value="Q2">Q2</SelectItem>
                        <SelectItem value="Q3">Q3</SelectItem>
                        <SelectItem value="Q4">Q4</SelectItem>
                        <SelectItem value="S/C">S/C</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="create-language-select">Idioma</Label>
                    <Select
                      value={form.language}
                      onValueChange={(v) => setForm({ ...form, language: v })}
                    >
                      <SelectTrigger id="create-language-select">
                        <SelectValue placeholder="Idioma" />
                      </SelectTrigger>
                      <SelectContent className="z-toast">
                        <SelectItem value="Inglés">Inglés</SelectItem>
                        <SelectItem value="Español">Español</SelectItem>
                        <SelectItem value="Portugués">Portugués</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ) : null}

              {/* Calificación inmediata opcional */}
              <div className="rounded-xl border border-border bg-bg/60 p-3.5 space-y-3">
                <div className="text-xs font-semibold text-fg">
                  Calificación inmediata opcional (si ya ejecutaste Compilatio)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="create-sim-pct">% Similitud obtenido</Label>
                    <Input
                      id="create-sim-pct"
                      type="number"
                      min={0}
                      max={100}
                      step="0.1"
                      placeholder="Vacío si queda en cola"
                      value={form.similarityPct}
                      onChange={(e) => setForm({ ...form, similarityPct: e.target.value })}
                    />
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    fullWidth
                    loading={uploadingKind === 'similitud_pdf'}
                    leftIcon={<Upload aria-hidden="true" />}
                    onClick={() => createReportInputRef.current?.click()}
                  >
                    {createReportFile
                      ? createReportFile.fileName
                      : 'Subir PDF Reporte Compilatio'}
                  </Button>
                </div>
              </div>
            </>
          )}

          {/* Adjunto de manuscrito Word/PDF */}
          <div className="space-y-1.5 min-w-0">
            <Label>Adjuntar Manuscrito Word / PDF (opcional)</Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={uploadingKind === 'manuscrito_similitud'}
              leftIcon={<Upload aria-hidden="true" />}
              onClick={() => createManuscriptInputRef.current?.click()}
            >
              {createManuscriptFile
                ? createManuscriptFile.fileName
                : 'Seleccionar archivo del manuscrito'}
            </Button>
          </div>
        </div>
      </MetrikResponsiveSheet>
    </MetrikPageShell>
  );
}
