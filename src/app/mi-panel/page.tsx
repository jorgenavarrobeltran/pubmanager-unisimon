'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import {
  canViewProfessorFinancialInvestment,
  isExecutiveSupervisorRole,
} from '@/lib/roleAccessMatrix';
import {
  invalidateInstantClientCache,
  readInstantClientCache,
  writeInstantClientCache,
} from '@/lib/clientFastCache';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import KpiHelpTooltip from '@/components/KpiHelpTooltip';
import type { ExecutiveExportFormat } from '@/lib/executiveDocumentsExporter';
import { Avatar, AvatarFallback, AvatarImage } from '@juanarenas31/metrik-ui';
import {
  Award,
  BookOpen,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileSearch,
  FlaskConical,
  Globe,
  GraduationCap,
  Handshake,
  IdCard,
  Languages,
  Link2,
  Mail,
  Megaphone,
  Plus,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
  MetrikSearchInput,
  MetrikSectionCard,
  MetrikSegmentedBar,
  MetrikShareViewButton,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikCrossFilterRow,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

const DocenteFirstLoginWizard = dynamic(
  () => import('@/components/DocenteFirstLoginWizard'),
  { ssr: false },
);

const PANEL_MODES = ['docente', 'team', 'faculty'] as const;
type PanelMode = (typeof PANEL_MODES)[number];

type DocenteSectionFilter =
  | 'all'
  | 'scopus'
  | 'apc'
  | 'traducciones'
  | 'libros'
  | 'certificados';

type ScopusCrossFilter = 'all' | 'oa' | 'apc_funded' | 'cited';
type FacultyResearcherFilter = 'all' | 'apc' | 'traducciones' | 'libros';

const fmtCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(n || 0);

const fmtUSD = (n: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n || 0);

/* ─── Tipado estricto de respuestas de API (/api/team-360 y /api/scopus-author) ─── */

interface ScopusWorkItem {
  eid?: string;
  workKey?: string;
  doi?: string | null;
  title: string;
  year?: number | string | null;
  journal?: string | null;
  journalOrServer?: string | null;
  issn?: string | null;
  subtype?: string | null;
  subtypeDescription?: string | null;
  citedByCount?: number | null;
  openAccess?: boolean | null;
  scopusUrl?: string | null;
  externalUrl?: string | null;
  affiliationEvidence?: string | null;
  originalAuthorsSummary?: string | null;
  curationDecision?: string | null;
  curationKind?: string | null;
  convertedToPublished?: boolean | null;
}

interface ScopusAuthorMetrics {
  hIndexScopus: number | null;
  hIndexUnisimon: number;
  i10IndexUnisimon: number;
  scopusDocsTotal: number | null;
  scopusCitationsTotal: number | null;
  unisimonDocsTotal: number;
  unisimonCitationsTotal: number;
  citesPerPaperUnisimon: number;
  openAccessPctUnisimon: number;
  scopusCoauthorsCount: number | null;
  scopusPubRange: string | null;
  hIndexOpenAlex: number | null;
  i10IndexOpenAlex: number | null;
  citedness2yr: number | null;
}

interface ScopusAuthorPayload {
  totalResults: number;
  totalCitations: number;
  publications: ScopusWorkItem[];
  preprints?: ScopusWorkItem[];
  nonScopusWorks?: ScopusWorkItem[];
  pendingConfirmationWorks?: ScopusWorkItem[];
  excludedItems?: Array<{ itemKind: string; itemKey: string; title: string }>;
  pendingExclusionItems?: Array<{
    itemKind: string;
    itemKey: string;
    title: string;
    reason: string | null;
    updatedAt: string;
  }>;
  curationMap?: Record<string, 'CONFIRMED' | 'EXCLUDED' | 'PENDING_EXCLUSION'>;
  scopusIds: string[];
  openalexIds?: string[];
  googleScholarUrl?: string | null;
  orcid?: string | null;
  syncedAt?: string;
  authorMetrics?: ScopusAuthorMetrics;
}

interface DocenteApcItem {
  id?: string | number;
  year?: number | string | null;
  title?: string;
  journal?: string | null;
  quartile?: string | null;
  inScopus?: boolean;
  citations?: number | null;
  cop?: number | null;
  scopusEid?: string | null;
}

interface DocenteTranslationItem {
  id?: string | number;
  code?: string | null;
  year?: number | string | null;
  title?: string | null;
  journal?: string | null;
  service?: string | null;
  usd?: number | null;
  cop?: number | null;
}

interface DocenteBookItem {
  bookId?: string | number | null;
  isbn?: string | null;
  title: string;
  year?: number | string | null;
  role?: string | null;
  proRataCostCOP?: number | null;
  bongaVerified?: boolean;
  bongaAuthorsSummary?: string | null;
  repositoryUrl?: string | null;
}

interface DocenteMentoringItem {
  id?: string | number;
  session_date?: string | null;
  topic?: string | null;
  status?: string | null;
}

interface DocenteCertificateItem {
  id?: string | number;
  issue_date?: string | null;
  created_at?: string | null;
  certificate_type?: string | null;
  title?: string | null;
}

interface ResolvedDocenteDetail {
  id?: string;
  docId?: string | null;
  name: string;
  email?: string | null;
  faculty?: string | null;
  mincienciasCategory?: string | null;
  scopusAuthorId?: string | null;
  orcid?: string | null;
  metrics?: {
    totalInvestmentCOP?: number;
  };
  facultyBenchmark?: {
    assignedProfessionalName?: string | null;
    assignedProfessionalEmail?: string | null;
    avgInvestmentPerDocenteCOP?: number | null;
  };
  apcItems?: DocenteApcItem[];
  translationItems?: DocenteTranslationItem[];
  bookItems?: DocenteBookItem[];
  mentoringList?: DocenteMentoringItem[];
  certificatesList?: DocenteCertificateItem[];
}

interface WeightedKpiRow {
  key: string;
  label: string;
  weight: number;
  actual: number | string;
  target: number | string;
  unit: string;
  achievementPct: number;
  weightedPoints: number;
  helpSource?: string;
  helpTarget?: string;
  helpFormula?: string;
}

interface SlaServiceRow {
  serviceKey: string;
  serviceLabel: string;
  maxDays: number;
  unitLabel: string;
  evaluatedCount: number;
  withinSlaCount: number;
  avgDays: number | null;
  compliancePct: number | null;
}

interface TeamMember360 {
  id: string;
  appRole?: string;
  canonicalName: string;
  email: string;
  cedula?: string;
  active: boolean;
  positionTitle?: string;
  assignedFaculty?: string | null;
  avatarUrl?: string | null;
  responsibilities?: string[];
  journalInfo?: {
    name?: string;
    scopusQuartile?: string | null;
    hIndex?: number | string | null;
    articles2026?: number | null;
  } | null;
  mentoring: { y2026: number; completed: number };
  compilatio: { y2026: number; approvedLe20: number };
  translationsDirect: { total: number; y2025?: number; y2026: number };
  translationsFaculty: { total?: number; y2025?: number; y2026: number };
  apc: {
    scopeLabel: string;
    y2025: number;
    y2026: number;
    total: number;
    scopusCount: number;
  };
  planner: { completed: number; total: number };
  workload: {
    operational2026: number;
    comparable2025: number;
    comparable2026: number;
  };
  benchmark?: {
    isOperationalCohort?: boolean;
    performanceIndex: number;
    diffVsGroupMeanPct: number;
  };
  weightedEvaluation?: {
    profileName: string;
    weightedScore: number;
    tierLabel: string;
    kpiBreakdown?: WeightedKpiRow[];
  };
  sla?: {
    compliancePct: number | null;
    withinSlaCount: number;
    evaluatedCount: number;
    avgDays: number | null;
    overdueOpenCount: number;
    byService?: SlaServiceRow[];
  };
}

interface FacultyTopDocente {
  id: string;
  docId?: string | null;
  name: string;
  mincienciasCategory?: string | null;
  metrics?: {
    apcCount?: number;
    translationsCount?: number;
    booksTotal?: number;
    totalInvestmentCOP?: number;
  };
}

interface Faculty360 {
  id: string;
  facultyName: string;
  username?: string;
  assignedProfessionalName?: string;
  assignedProfessionalEmail?: string;
  totalInvestmentCOP: number;
  vsFacultyMeanInvestmentPct: number;
  docentesCount: number;
  docentesWithInvestment: number;
  docentesWithScopusId: number;
  apc: {
    y2025: number;
    y2026: number;
    yoyPct: number;
    total: number;
    scopusPct: number;
    citations: number;
  };
  translations: {
    y2025: number;
    y2026: number;
    total: number;
    usdTotal: number;
  };
  compilatioCount: number;
  mentoringCount: number;
  jornadas: { certified: number; participants: number };
  booksFromDocentes: number;
  topDocentes?: FacultyTopDocente[];
}

interface DocenteCompactOption {
  id: string;
  docId?: string | null;
  name: string;
  faculty?: string | null;
  totalInvestmentCOP?: number;
}

interface Team360Payload {
  groupMeans?: {
    operationalTeamSize?: number;
    operationalWorkload2026?: number;
    mentoring2026?: number;
    compilatio2026?: number;
  };
  teamMembers?: TeamMember360[];
  faculties360?: Faculty360[];
  docentesDirectoryCompact?: DocenteCompactOption[];
  resolvedDocenteDetail?: ResolvedDocenteDetail | null;
}

const VENTANILLA_SERVICES = [
  {
    label: 'Solicitar Similitud',
    sub: 'Compilatio / iThenticate ≤20%',
    href: '/solicitar?servicio=similitud',
    Icon: FileSearch,
    toneClass: 'text-info bg-info-soft',
  },
  {
    label: 'Solicitar Traducción',
    sub: 'Traducción y Estilo ENAGO',
    href: '/solicitar?servicio=traduccion',
    Icon: Languages,
    toneClass: 'text-primary bg-primary-soft',
  },
  {
    label: 'Solicitar Pago APC',
    sub: 'Financiación Q1–Q4 Scopus',
    href: '/solicitar?servicio=apc',
    Icon: Receipt,
    toneClass: 'text-success bg-success-soft',
  },
  {
    label: 'Notificar Publicación',
    sub: 'Reporte DOI / Metri-K',
    href: '/solicitar?servicio=publicacion',
    Icon: Megaphone,
    toneClass: 'text-info bg-info-soft',
  },
  {
    label: 'Agendar Mentoría',
    sub: 'Asesoría con tu gestor(a)',
    href: '/solicitar?servicio=mentoria',
    Icon: Handshake,
    toneClass: 'text-primary bg-primary-soft',
  },
  {
    label: 'Verificador de Revistas',
    sub: 'Idoneidad Editorial y Vigencia Scopus',
    href: '/verificar-revista',
    Icon: ShieldCheck,
    toneClass: 'text-warning bg-warning-soft',
  },
  {
    label: 'Postular Libro / Cap.',
    sub: 'Sello Editorial (OMP)',
    href: '/solicitar?servicio=libro',
    Icon: BookOpen,
    toneClass: 'text-success bg-success-soft',
  },
  {
    label: 'Solicitar Certificado',
    sub: 'Avales y Libros Minciencias',
    href: '/solicitar-certificado',
    Icon: Award,
    toneClass: 'text-accent bg-danger-soft',
  },
] as const;

function getInitials(name?: string | null, fallback = 'US'): string {
  const parts = String(name || fallback)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);
  return parts.map((w) => w[0]?.toUpperCase() || '').join('') || fallback;
}

function MiPanelInner() {
  const { profile, refreshProfile, hasAccess } = useAuth();
  const searchParams = useSearchParams();

  const isAdmin = profile?.role === 'admin';
  const isSupervisor = isExecutiveSupervisorRole(profile?.role, profile?.email);
  const canViewTeamMode = isSupervisor;
  const canSeeDocenteMoney = canViewProfessorFinancialInvestment(
    profile?.role,
    profile?.email,
  );
  const isEditorJefe = profile?.role === 'editor_jefe';

  const qpMode = searchParams.get('mode') || searchParams.get('viewType') || '';
  const qpId = searchParams.get('id') || '';
  const qpYear = searchParams.get('year') || '';

  // Overrides explícitos del usuario o desde URL (cero useEffect síncronos en cascada)
  const [modeOverride, setModeOverride] = useState<PanelMode | null>(() => {
    const raw =
      qpMode ||
      readInitialUrlParam<string>('mode', '') ||
      readInitialUrlParam<string>('viewType', '');
    return PANEL_MODES.includes(raw as PanelMode) ? (raw as PanelMode) : null;
  });

  const [targetOverride, setTargetOverride] = useState<string | null>(() => {
    const raw = qpId || readInitialUrlParam<string>('id', '');
    return raw || null;
  });

  const [selectedYear, setSelectedYear] = useState<string>(
    () => qpYear || readInitialUrlParam<string>('year', 'all'),
  );
  const [docenteSearch, setDocenteSearch] = useState('');

  // Cross-filtering states
  const [docSectionFilter, setDocSectionFilter] =
    useState<DocenteSectionFilter>('all');
  const [scopusCrossFilter, setScopusCrossFilter] =
    useState<ScopusCrossFilter>('all');
  const [facultyResearcherFilter, setFacultyResearcherFilter] =
    useState<FacultyResearcherFilter>('all');

  // Detail Sheets
  const [selectedScopusPub, setSelectedScopusPub] =
    useState<ScopusWorkItem | null>(null);
  const [selectedTopDocente, setSelectedTopDocente] =
    useState<FacultyTopDocente | null>(null);

  // Executive export loading state
  const [exportingFmt, setExportingFmt] = useState<ExecutiveExportFormat | null>(
    null,
  );

  const baseTeamCacheKey = `team-360:main:${profile?.id || 'anon'}`;
  const [data, setData] = useState<Team360Payload | null>(() =>
    readInstantClientCache<Team360Payload>(baseTeamCacheKey),
  );
  const [loading, setLoading] = useState<boolean>(
    () => !readInstantClientCache<Team360Payload>(baseTeamCacheKey),
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  const [scopusData, setScopusData] = useState<ScopusAuthorPayload | null>(null);
  const [loadingScopus, setLoadingScopus] = useState(false);

  const [wizardModal, setWizardModal] = useState<{
    open: boolean;
    step: 'password' | 'validate' | 'include';
  }>({ open: false, step: 'include' });
  const [onboardingDismissedSession, setOnboardingDismissedSession] =
    useState(false);

  // Resolución automática de vista por rol (derivada sin setState en useEffect)
  const defaultMode: PanelMode =
    profile?.role === 'investigador' ||
    profile?.role === 'dir_biblioteca' ||
    profile?.role === 'directora_metrik' ||
    profile?.role === 'director' ||
    profile?.role === 'vicerrector'
      ? 'docente'
      : profile?.role === 'decano_facultad'
        ? 'faculty'
        : 'team';

  const mode: PanelMode = useMemo(() => {
    if (isSupervisor && modeOverride) {
      if (modeOverride === 'team' && !canViewTeamMode) return 'faculty';
      return modeOverride;
    }
    if (
      isEditorJefe &&
      (modeOverride === 'team' || modeOverride === 'docente')
    ) {
      return modeOverride;
    }
    return defaultMode;
  }, [isSupervisor, canViewTeamMode, isEditorJefe, modeOverride, defaultMode]);

  const defaultTargetId = useMemo(() => {
    if (!profile) return '';
    if (mode === 'docente') {
      if (isAdmin && !profile.doc_id) {
        const firstWithInv = (data?.docentesDirectoryCompact || []).find(
          (d) => (d.totalInvestmentCOP || 0) > 0,
        );
        return firstWithInv?.docId || firstWithInv?.id || '';
      }
      return profile.doc_id || profile.email || '';
    }
    if (mode === 'faculty') {
      return profile.canonical_faculty || data?.faculties360?.[0]?.id || '';
    }
    return profile.email || '';
  }, [profile, mode, isAdmin, data]);

  const selectedTargetId =
    (isSupervisor || isEditorJefe) && targetOverride
      ? targetOverride
      : defaultTargetId;

  // Sincronización limpia en URL (?mode=...&year=...&id=...)
  useEffect(() => {
    syncParamsToUrl(
      {
        mode,
        id: isSupervisor && selectedTargetId ? selectedTargetId : null,
        year: mode === 'docente' ? selectedYear : null,
      },
      {
        mode: defaultMode,
        year: 'all',
      },
    );
  }, [mode, defaultMode, isSupervisor, selectedTargetId, selectedYear]);

  const fetchPanelData = useCallback(
    async (forceNetwork = false) => {
      if (!profile) return;
      const qs = new URLSearchParams();
      const isDocenteQuery = Boolean(mode === 'docente' && selectedTargetId);
      if (isDocenteQuery) {
        qs.set('targetType', 'docente');
        qs.set('targetId', selectedTargetId);
      }
      const cacheKey = isDocenteQuery
        ? `team-360:docente:${selectedTargetId}`
        : `team-360:main:${profile.id || 'anon'}`;

      if (!forceNetwork) {
        const cached = readInstantClientCache<Team360Payload>(cacheKey);
        if (cached) {
          setData(cached);
          setLoading(false);
        } else {
          setLoading(true);
        }
      } else {
        setLoading(true);
      }

      try {
        const qStr = qs.toString();
        const res = await fetch(`/api/team-360${qStr ? `?${qStr}` : ''}`, {
          cache: 'no-store',
        });
        if (!res.ok) {
          throw new Error(
            'No fue posible cargar la información consolidada de Mi Panel 360°.',
          );
        }
        const json = (await res.json()) as Team360Payload;
        writeInstantClientCache(cacheKey, json);
        setData(json);
        setLoadError(null);
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Error de conexión consultando Mi Panel 360°.',
        );
      } finally {
        setLoading(false);
      }
    },
    [mode, selectedTargetId, profile],
  );

  const fetchScopusPublications = useCallback(
    async (docTarget?: string, forceRefresh = false) => {
      const target = docTarget || selectedTargetId || profile?.doc_id || '';
      if (mode !== 'docente' || !target) return;
      setLoadingScopus(true);
      try {
        const res = await fetch(
          `/api/scopus-author?docId=${encodeURIComponent(target)}${
            forceRefresh ? '&refresh=1' : ''
          }`,
          { cache: 'no-store' },
        );
        if (res.ok) {
          const json = (await res.json()) as ScopusAuthorPayload;
          setScopusData(json);
          if (forceRefresh) {
            toast.success('Cruce Scopus y OpenAlex sincronizado en vivo.');
          }
        }
      } finally {
        setLoadingScopus(false);
      }
    },
    [mode, selectedTargetId, profile?.doc_id],
  );

  // Efectos asíncronos diferidos (cumple react-hooks/set-state-in-effect)
  useEffect(() => {
    if (!profile) return;
    const id = window.setTimeout(() => {
      void fetchPanelData(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [profile, fetchPanelData]);

  useEffect(() => {
    if (!profile || mode !== 'docente') return;
    const id = window.setTimeout(() => {
      void fetchScopusPublications(selectedTargetId, false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [profile, mode, selectedTargetId, fetchScopusPublications]);

  const resetDocenteSubFilters = useCallback(() => {
    setSelectedYear('all');
    setDocSectionFilter('all');
    setScopusCrossFilter('all');
  }, []);

  const handleSelectModeAndTarget = useCallback(
    (nextMode: PanelMode, nextTarget: string) => {
      setModeOverride(nextMode);
      setTargetOverride(nextTarget || null);
      resetDocenteSubFilters();
      setFacultyResearcherFilter('all');
    },
    [resetDocenteSubFilters],
  );

  const handleSelectTarget = useCallback(
    (nextTarget: string) => {
      setTargetOverride(nextTarget || null);
      resetDocenteSubFilters();
      setFacultyResearcherFilter('all');
    },
    [resetDocenteSubFilters],
  );

  const activeTeamMember = useMemo(() => {
    if (!data?.teamMembers) return null;
    const list = data.teamMembers.filter((m) => m.active);
    if (selectedTargetId) {
      const found = list.find(
        (m) =>
          m.id === selectedTargetId ||
          m.email.toLowerCase() === selectedTargetId.toLowerCase() ||
          m.cedula === selectedTargetId,
      );
      if (found) return found;
    }
    return (
      list.find(
        (m) => m.email.toLowerCase() === (profile?.email || '').toLowerCase(),
      ) ||
      list[0] ||
      null
    );
  }, [data, selectedTargetId, profile]);

  const activeFaculty = useMemo(() => {
    if (!data?.faculties360) return null;
    const list = data.faculties360;
    if (selectedTargetId) {
      const found = list.find(
        (f) =>
          f.id === selectedTargetId ||
          f.facultyName.toLowerCase() === selectedTargetId.toLowerCase() ||
          f.username === selectedTargetId.toLowerCase(),
      );
      if (found) return found;
    }
    return list[0] || null;
  }, [data, selectedTargetId]);

  const filteredDocenteOptions = useMemo(() => {
    const list = data?.docentesDirectoryCompact || [];
    const q = docenteSearch.toLowerCase().trim();
    const base = !q
      ? list.slice(0, 60)
      : list
          .filter(
            (d) =>
              d.name.toLowerCase().includes(q) ||
              String(d.docId || '').includes(q) ||
              String(d.faculty || '').toLowerCase().includes(q),
          )
          .slice(0, 60);
    return base.filter((d) => String(d.docId || d.id || '').trim().length > 0);
  }, [data, docenteSearch]);

  const docDetail = data?.resolvedDocenteDetail ?? null;

  // Años dinámicos disponibles del investigador en una sola pasada por fuente
  const docenteAvailableYears = useMemo(() => {
    const yrs = new Set<number>();
    for (const p of scopusData?.publications || []) {
      if (p.year) yrs.add(Number(p.year));
    }
    for (const p of scopusData?.preprints || []) {
      if (p.year) yrs.add(Number(p.year));
    }
    for (const p of scopusData?.nonScopusWorks || []) {
      if (p.year) yrs.add(Number(p.year));
    }
    for (const a of docDetail?.apcItems || []) {
      if (a.year) yrs.add(Number(a.year));
    }
    for (const t of docDetail?.translationItems || []) {
      if (t.year) yrs.add(Number(t.year));
    }
    for (const b of docDetail?.bookItems || []) {
      if (b.year) yrs.add(Number(b.year));
    }
    for (const m of docDetail?.mentoringList || []) {
      const y = parseInt(String(m.session_date || '').slice(0, 4), 10);
      if (y) yrs.add(y);
    }
    for (const c of docDetail?.certificatesList || []) {
      const y = parseInt(
        String(c.issue_date || c.created_at || '').slice(0, 4),
        10,
      );
      if (y) yrs.add(y);
    }
    return Array.from(yrs)
      .filter((y) => y >= 1990)
      .sort((a, b) => b - a);
  }, [scopusData, docDetail]);

  // Corte filtrado del expediente del docente (por año + curaduría en tiempo real)
  const filteredDocenteView = useMemo(() => {
    if (!docDetail) return null;
    const matchYr = (y?: number | string | null) =>
      selectedYear === 'all' || String(y || '') === selectedYear;

    const curMap = scopusData?.curationMap || {};
    const scopusPubs = (scopusData?.publications || []).filter((p) =>
      matchYr(p.year),
    );
    const preprints = (scopusData?.preprints || []).filter((p) =>
      matchYr(p.year),
    );
    const nonScopusWorks = (scopusData?.nonScopusWorks || []).filter((p) =>
      matchYr(p.year),
    );
    const apcItems = (docDetail.apcItems || []).filter((a) => matchYr(a.year));
    const translationItems = (docDetail.translationItems || []).filter((t) =>
      matchYr(t.year),
    );
    const bookItems = (docDetail.bookItems || []).filter((b) => {
      const bKey = String(b.bookId || b.isbn || b.title);
      if (curMap[`book:${bKey}`] === 'EXCLUDED') return false;
      return matchYr(b.year);
    });
    const mentoringList = (docDetail.mentoringList || []).filter((m) =>
      matchYr(String(m.session_date || '').slice(0, 4)),
    );
    const certificatesList = (docDetail.certificatesList || []).filter((c) =>
      matchYr(String(c.issue_date || c.created_at || '').slice(0, 4)),
    );

    let apcCOP = 0;
    for (const a of apcItems) apcCOP += Number(a.cop) || 0;

    let transCOP = 0;
    let transUSD = 0;
    for (const t of translationItems) {
      transCOP += Number(t.cop) || 0;
      transUSD += Number(t.usd) || 0;
    }

    let booksCOP = 0;
    for (const b of bookItems) booksCOP += Number(b.proRataCostCOP) || 0;

    const apcEids = new Set<string>();
    for (const a of docDetail.apcItems || []) {
      const eid = String(a.scopusEid || '').trim();
      if (eid) apcEids.add(eid);
    }

    let scopusCites = 0;
    let oaCount = 0;
    let apcFundedScopusCount = 0;
    let citedPapersCount = 0;
    for (const p of scopusPubs) {
      const cites = Number(p.citedByCount) || 0;
      scopusCites += cites;
      if (cites > 0) citedPapersCount += 1;
      if (p.openAccess) oaCount += 1;
      if (p.eid && apcEids.has(p.eid)) apcFundedScopusCount += 1;
    }

    return {
      scopusPubs,
      preprints,
      nonScopusWorks,
      scopusCites,
      oaCount,
      apcFundedScopusCount,
      citedPapersCount,
      apcEids,
      apcItems,
      apcCOP,
      translationItems,
      transCOP,
      transUSD,
      bookItems,
      booksCOP,
      mentoringList,
      certificatesList,
      totalCOP:
        selectedYear === 'all'
          ? docDetail.metrics?.totalInvestmentCOP || 0
          : apcCOP + transCOP + booksCOP,
    };
  }, [docDetail, scopusData, selectedYear]);

  // Publicaciones Scopus filtradas por tarjeta interactiva cross-filter
  const visibleScopusPubs = useMemo(() => {
    if (!filteredDocenteView) return [];
    const base = filteredDocenteView.scopusPubs;
    if (scopusCrossFilter === 'oa') {
      return base.filter((p) => Boolean(p.openAccess));
    }
    if (scopusCrossFilter === 'apc_funded') {
      return base.filter(
        (p) => Boolean(p.eid && filteredDocenteView.apcEids.has(p.eid)),
      );
    }
    if (scopusCrossFilter === 'cited') {
      return base.filter((p) => (Number(p.citedByCount) || 0) > 0);
    }
    return base;
  }, [filteredDocenteView, scopusCrossFilter]);

  const isMandatoryFirstLogin = Boolean(
    profile?.role === 'investigador' &&
      !profile.custom_password_changed &&
      !profile.onboarding_completed_at &&
      !onboardingDismissedSession,
  );

  const canCurateThisDocente = Boolean(
    docDetail &&
      (isAdmin ||
        (profile?.doc_id &&
          String(profile.doc_id) === String(docDetail.docId)) ||
        (profile?.email &&
          docDetail.email &&
          profile.email.toLowerCase() === docDetail.email.toLowerCase())),
  );

  const quickConfirmItem = useCallback(
    async (
      itemKind: 'scopus' | 'preprint' | 'non_scopus' | 'book',
      itemKey: string,
      itemTitle: string,
    ) => {
      if (!docDetail?.docId) return;
      await fetch('/api/scopus-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'curate_item',
          docId: docDetail.docId,
          itemKind,
          itemKey,
          itemTitle,
          decision: 'CONFIRMED',
          reason:
            'Confirmada directamente por el docente en Mi Panel 360° (verificación de autoría OJS/DOI)',
        }),
      });
      invalidateInstantClientCache();
      toast.success('Publicación confirmada e incorporada a tu expediente.');
      await Promise.all([
        fetchScopusPublications(docDetail.docId, false),
        fetchPanelData(true),
      ]);
    },
    [docDetail, fetchScopusPublications, fetchPanelData],
  );

  const [reportNotMineModal, setReportNotMineModal] = useState<{
    itemKind: 'scopus' | 'preprint' | 'non_scopus' | 'book';
    itemKey: string;
    itemTitle: string;
  } | null>(null);
  const [reportNotMineReason, setReportNotMineReason] = useState<string>(
    'Homonimia (autor con nombre similar)',
  );
  const [reportNotMineDetail, setReportNotMineDetail] = useState<string>('');
  const [submittingNotMine, setSubmittingNotMine] = useState<boolean>(false);

  const executeExcludeRequest = useCallback(
    async (
      itemKind: 'scopus' | 'preprint' | 'non_scopus' | 'book',
      itemKey: string,
      itemTitle: string,
      reasonText?: string,
    ) => {
      if (!docDetail?.docId) return;
      const res = await fetch('/api/scopus-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'curate_item',
          docId: docDetail.docId,
          itemKind,
          itemKey,
          itemTitle,
          decision: 'EXCLUDED',
          reason:
            reasonText ||
            (isAdmin
              ? 'Excluida directamente por Administración desde Mi Panel 360°'
              : 'Solicitud de desvinculación reportada por el docente en Mi Panel 360°'),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        effectiveDecision?: string;
        error?: string;
      } | null;
      if (!res.ok) {
        toast.error(json?.error || 'No fue posible procesar la solicitud.');
        return;
      }
      invalidateInstantClientCache();
      if (json?.effectiveDecision === 'PENDING_EXCLUSION') {
        toast.info(
          'Solicitud enviada a validación del Administrador. La obra permanece visible mientras se verifica.',
        );
      } else {
        toast.info('Obra retirada del expediente científico.');
      }
      await Promise.all([
        fetchScopusPublications(docDetail.docId, false),
        fetchPanelData(true),
      ]);
    },
    [docDetail, isAdmin, fetchScopusPublications, fetchPanelData],
  );

  const cancelPendingExclusion = useCallback(
    async (
      itemKind: 'scopus' | 'preprint' | 'non_scopus' | 'book',
      itemKey: string,
      itemTitle: string,
    ) => {
      if (!docDetail?.docId) return;
      const res = await fetch('/api/scopus-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'curate_item',
          docId: docDetail.docId,
          itemKind,
          itemKey,
          itemTitle,
          decision: 'RESTORE',
        }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: string } | null;
        toast.error(json?.error || 'No fue posible cancelar la solicitud.');
        return;
      }
      invalidateInstantClientCache();
      toast.success('Solicitud de retiro cancelada.');
      await Promise.all([
        fetchScopusPublications(docDetail.docId, false),
        fetchPanelData(true),
      ]);
    },
    [docDetail, fetchScopusPublications, fetchPanelData],
  );

  const quickExcludeItem = useCallback(
    (
      itemKind: 'scopus' | 'preprint' | 'non_scopus' | 'book',
      itemKey: string,
      itemTitle: string,
    ) => {
      if (!docDetail?.docId) return;
      if (isAdmin) {
        void executeExcludeRequest(itemKind, itemKey, itemTitle);
        return;
      }
      setReportNotMineReason('Homonimia (autor con nombre similar)');
      setReportNotMineDetail('');
      setReportNotMineModal({ itemKind, itemKey, itemTitle });
    },
    [docDetail, isAdmin, executeExcludeRequest],
  );

  const renderCurationControl = useCallback(
    (
      itemKind: 'scopus' | 'preprint' | 'non_scopus' | 'book',
      itemKey: string,
      itemTitle: string,
    ) => {
      if (!canCurateThisDocente) return null;
      const status = scopusData?.curationMap?.[`${itemKind}:${itemKey}`];

      if (status === 'PENDING_EXCLUSION') {
        if (isAdmin) {
          return (
            <div className="inline-flex flex-wrap items-center gap-1.5">
              <Badge tone="warning" size="sm" dot>
                Solicitó retiro
              </Badge>
              <Button
                type="button"
                variant="danger"
                size="sm"
                leftIcon={<XCircle aria-hidden="true" />}
                onClick={() =>
                  void executeExcludeRequest(
                    itemKind,
                    itemKey,
                    itemTitle,
                    'Retiro validado y aprobado por Administración',
                  )
                }
              >
                Aprobar retiro
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<CheckCircle2 aria-hidden="true" />}
                onClick={() => void quickConfirmItem(itemKind, itemKey, itemTitle)}
              >
                Conservar
              </Button>
            </div>
          );
        }

        return (
          <div className="inline-flex flex-wrap items-center gap-1.5">
            <Badge tone="warning" size="sm" dot>
              En validación Admin
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                void cancelPendingExclusion(itemKind, itemKey, itemTitle)
              }
            >
              Cancelar
            </Button>
          </div>
        );
      }

      return (
        <Button
          type="button"
          variant="outline"
          size="sm"
          leftIcon={<XCircle aria-hidden="true" />}
          onClick={() => quickExcludeItem(itemKind, itemKey, itemTitle)}
          className="text-danger hover:text-danger"
        >
          No es mía
        </Button>
      );
    },
    [
      canCurateThisDocente,
      scopusData?.curationMap,
      isAdmin,
      executeExcludeRequest,
      quickConfirmItem,
      cancelPendingExclusion,
      quickExcludeItem,
    ],
  );

  /* ─── Columnas MetrikDataTable: Vista Docente (3 tablas) ─── */

  const scopusColumns = useMemo<ColumnDef<ScopusWorkItem>[]>(() => {
    const apcSet = filteredDocenteView?.apcEids ?? new Set<string>();
    return [
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (row) => Number(row.year) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-fg tabular-nums sm:whitespace-nowrap">
            {row.original.year || '—'}
          </span>
        ),
      },
      {
        id: 'articulo',
        header: 'Artículo y Revista Scopus',
        accessorFn: (row) => `${row.title || ''} ${row.journal || ''}`,
        cell: ({ row }) => {
          const pub = row.original;
          const fundedApc = Boolean(pub.eid && apcSet.has(pub.eid));
          const hasVerifEvidence = Boolean(
            pub.affiliationEvidence &&
              /^(OJS|DOI Crossref|Repositorio Bonga)/i.test(
                pub.affiliationEvidence,
              ),
          );
          return (
            <div className="min-w-0 space-y-1 text-left">
              <div className="font-medium text-fg leading-snug break-words">
                {pub.title}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
                <span className="font-medium text-fg-muted">
                  {pub.journal || 'Revista indexada'}
                </span>
                {pub.issn ? (
                  <span className="font-mono text-[11px] text-fg-subtle">
                    ISSN {pub.issn}
                  </span>
                ) : null}
                {pub.openAccess ? (
                  <Badge tone="warning" size="sm">
                    Open Access
                  </Badge>
                ) : null}
                {fundedApc ? (
                  <Badge tone="success" size="sm">
                    Financiado APC Unisimón
                  </Badge>
                ) : null}
                {hasVerifEvidence ? (
                  <Badge
                    tone="primary"
                    size="sm"
                    title={
                      pub.originalAuthorsSummary
                        ? `Autores verificados: ${pub.originalAuthorsSummary}`
                        : String(pub.affiliationEvidence || '')
                    }
                  >
                    {String(pub.affiliationEvidence).split(':')[0]}
                  </Badge>
                ) : null}
              </div>
            </div>
          );
        },
      },
      {
        id: 'tipo',
        header: 'Tipo',
        accessorFn: (row) => row.subtypeDescription || 'Artículo',
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted">
            {row.original.subtypeDescription || 'Artículo'}
          </span>
        ),
      },
      {
        id: 'citas',
        header: 'Citas Scopus',
        accessorFn: (row) => Number(row.citedByCount) || 0,
        cell: ({ row }) => {
          const cites = Number(row.original.citedByCount) || 0;
          return (
            <div className="sm:text-right tabular-nums">
              <Badge tone={cites > 0 ? 'info' : 'neutral'} size="sm">
                {cites.toLocaleString('es-CO')}
              </Badge>
            </div>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => {
          const pub = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<Eye aria-hidden="true" />}
                onClick={() => setSelectedScopusPub(pub)}
              >
                Ficha
              </Button>
              {pub.doi ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <a
                    href={`https://doi.org/${pub.doi}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    DOI
                  </a>
                </Button>
              ) : null}
              {pub.scopusUrl ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <a href={pub.scopusUrl} target="_blank" rel="noreferrer">
                    Scopus
                  </a>
                </Button>
              ) : null}
              {renderCurationControl(
                'scopus',
                String(pub.workKey || pub.eid || pub.title),
                pub.title,
              )}
            </div>
          );
        },
      },
    ];
  }, [filteredDocenteView?.apcEids, renderCurationControl]);

  const apcColumns = useMemo<ColumnDef<DocenteApcItem>[]>(
    () => [
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (row) => Number(row.year) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-fg tabular-nums sm:whitespace-nowrap">
            {row.original.year || '—'}
          </span>
        ),
      },
      {
        id: 'articulo',
        header: 'Artículo y Revista',
        accessorFn: (row) => `${row.title || ''} ${row.journal || ''}`,
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5 text-left">
            <div className="font-medium text-fg leading-snug break-words">
              {row.original.title || 'Artículo financiado'}
            </div>
            <div className="text-xs text-fg-muted break-words">
              {row.original.journal || '—'}
            </div>
          </div>
        ),
      },
      {
        id: 'cuartil',
        header: 'Cuartil',
        accessorFn: (row) => row.quartile || '',
        cell: ({ row }) => (
          <Badge tone={row.original.quartile ? 'info' : 'neutral'} size="sm">
            {row.original.quartile || '—'}
          </Badge>
        ),
      },
      {
        id: 'estado_scopus',
        header: 'Estado Scopus',
        accessorFn: (row) =>
          row.inScopus ? Number(row.citations) || 1 : -1,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <Badge tone={item.inScopus ? 'success' : 'neutral'} size="sm">
              {item.inScopus
                ? `En Scopus (${item.citations || 0} citas)`
                : 'En tránsito'}
            </Badge>
          );
        },
      },
      ...(canSeeDocenteMoney
        ? [
            {
              id: 'valor_cop',
              header: 'Valor Pagado (COP)',
              accessorFn: (row: DocenteApcItem) => Number(row.cop) || 0,
              cell: ({ row }: { row: { original: DocenteApcItem } }) => (
                <div className="sm:text-right font-mono text-xs font-semibold text-primary tabular-nums sm:whitespace-nowrap">
                  {fmtCOP(Number(row.original.cop) || 0)}
                </div>
              ),
            } satisfies ColumnDef<DocenteApcItem>,
          ]
        : []),
    ],
    [canSeeDocenteMoney],
  );

  const translationColumns = useMemo<ColumnDef<DocenteTranslationItem>[]>(
    () => [
      {
        id: 'codigo',
        header: 'Código',
        accessorFn: (row) => `${row.code || ''} ${row.year || ''}`,
        cell: ({ row }) => (
          <div className="font-mono text-xs text-fg tabular-nums sm:whitespace-nowrap">
            <span className="font-semibold">{row.original.code || '—'}</span>
            {row.original.year ? (
              <span className="text-fg-muted"> ({row.original.year})</span>
            ) : null}
          </div>
        ),
      },
      {
        id: 'manuscrito',
        header: 'Manuscrito y Revista',
        accessorFn: (row) => `${row.title || ''} ${row.journal || ''}`,
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5 text-left">
            <div className="font-medium text-fg leading-snug break-words">
              {row.original.title || 'Manuscrito científico'}
            </div>
            <div className="text-xs text-fg-muted break-words">
              {row.original.journal || '—'}
            </div>
          </div>
        ),
      },
      {
        id: 'servicio',
        header: 'Servicio',
        accessorFn: (row) => row.service || '',
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted">
            {row.original.service || 'Traducción / Edición'}
          </span>
        ),
      },
      ...(canSeeDocenteMoney
        ? [
            {
              id: 'valor_usd',
              header: 'Valor (USD)',
              accessorFn: (row: DocenteTranslationItem) => Number(row.usd) || 0,
              cell: ({ row }: { row: { original: DocenteTranslationItem } }) => (
                <div className="sm:text-right font-mono text-xs font-semibold text-fg tabular-nums sm:whitespace-nowrap">
                  {fmtUSD(Number(row.original.usd) || 0)}
                </div>
              ),
            } satisfies ColumnDef<DocenteTranslationItem>,
          ]
        : []),
    ],
    [canSeeDocenteMoney],
  );

  /* ─── Columnas MetrikDataTable: Vista Team (2 tablas) ─── */

  const weightedKpiColumns = useMemo<ColumnDef<WeightedKpiRow>[]>(
    () => [
      {
        id: 'indicador',
        header: 'Indicador Clave (KPI)',
        accessorFn: (row) => row.label,
        cell: ({ row }) => {
          const k = row.original;
          const progressTone =
            k.achievementPct >= 95
              ? 'success'
              : k.achievementPct >= 75
                ? 'primary'
                : 'warning';
          return (
            <div className="min-w-0 space-y-1.5 text-left">
              <div className="font-medium text-fg leading-snug">
                <span>{k.label}</span>
                <KpiHelpTooltip
                  title={k.label}
                  sourceText={
                    k.helpSource ||
                    `Registros contabilizados en 2026: ${k.actual} ${k.unit}.`
                  }
                  targetText={
                    k.helpTarget ||
                    `Meta anual definida para este perfil: ${k.target} ${k.unit}.`
                  }
                  formulaText={
                    k.helpFormula ||
                    `(${k.actual} ÷ ${k.target}) × ${k.weight} pts = ${k.weightedPoints} pts.`
                  }
                />
              </div>
              <Progress
                value={Math.min(100, Math.max(0, Number(k.achievementPct) || 0))}
                tone={progressTone}
                className="h-1.5"
              />
            </div>
          );
        },
      },
      {
        id: 'peso',
        header: 'Peso',
        accessorFn: (row) => Number(row.weight) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-fg-muted tabular-nums">
            {row.original.weight}%
          </span>
        ),
      },
      {
        id: 'avance',
        header: 'Ejecutado / Meta',
        accessorFn: (row) => Number(row.achievementPct) || 0,
        cell: ({ row }) => {
          const k = row.original;
          return (
            <div className="tabular-nums text-xs sm:whitespace-nowrap">
              <span className="font-semibold text-fg">{k.actual}</span>
              <span className="text-fg-muted"> / {k.target} </span>
              <span className="text-[11px] text-fg-subtle">{k.unit}</span>
              <div
                className={cn(
                  'font-mono text-[11px] font-semibold',
                  k.achievementPct >= 90 ? 'text-success' : 'text-fg-muted',
                )}
              >
                ({k.achievementPct}%)
              </div>
            </div>
          );
        },
      },
      {
        id: 'puntos',
        header: 'Puntos',
        accessorFn: (row) => Number(row.weightedPoints) || 0,
        cell: ({ row }) => (
          <div className="sm:text-right font-mono text-xs font-bold text-info tabular-nums">
            {row.original.weightedPoints}
          </div>
        ),
      },
    ],
    [],
  );

  const slaServiceColumns = useMemo<ColumnDef<SlaServiceRow>[]>(
    () => [
      {
        id: 'servicio',
        header: 'Servicio Institucional',
        accessorFn: (row) => row.serviceLabel,
        cell: ({ row }) => {
          const s = row.original;
          return (
            <div className="font-medium text-fg text-left">
              <span>{s.serviceLabel}</span>
              <KpiHelpTooltip
                title={`SLA — ${s.serviceLabel}`}
                sourceText={
                  s.evaluatedCount > 0
                    ? `Se evaluaron ${s.evaluatedCount} trámites asignados a ti o a tu facultad: ${s.withinSlaCount} cerrados dentro del plazo (promedio ${s.avgDays ?? 0} días).`
                    : 'Aún no registras trámites con marcas de inicio/cierre evaluables en este servicio.'
                }
                targetText={`Plazo máximo institucional: ≤ ${s.maxDays} ${s.unitLabel} (descontando sábados, domingos y festivos de Colombia).`}
              />
            </div>
          );
        },
      },
      {
        id: 'meta_sla',
        header: 'Meta SLA',
        accessorFn: (row) => Number(row.maxDays) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-fg tabular-nums sm:whitespace-nowrap">
            ≤ {row.original.maxDays} {row.original.unitLabel}
          </span>
        ),
      },
      {
        id: 'casos',
        header: 'Mis Casos',
        accessorFn: (row) => Number(row.evaluatedCount) || 0,
        cell: ({ row }) => {
          const s = row.original;
          return (
            <span className="font-mono text-xs text-fg-muted tabular-nums">
              {s.evaluatedCount > 0
                ? `${s.withinSlaCount}/${s.evaluatedCount}`
                : '—'}
            </span>
          );
        },
      },
      {
        id: 'promedio',
        header: 'Promedio',
        accessorFn: (row) =>
          row.avgDays !== null ? Number(row.avgDays) : 9999,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted tabular-nums">
            {row.original.avgDays !== null ? `${row.original.avgDays} d` : '—'}
          </span>
        ),
      },
      {
        id: 'cumplimiento',
        header: '% SLA',
        accessorFn: (row) =>
          row.compliancePct !== null ? Number(row.compliancePct) : -1,
        cell: ({ row }) => {
          const pct = row.original.compliancePct;
          if (pct === null) {
            return (
              <div className="sm:text-right font-mono text-xs text-fg-subtle">
                —
              </div>
            );
          }
          const tone: MetrikBadgeTone =
            pct >= 90 ? 'success' : pct >= 75 ? 'warning' : 'danger';
          return (
            <div className="sm:text-right tabular-nums">
              <Badge tone={tone} size="sm">
                {pct}%
              </Badge>
            </div>
          );
        },
      },
    ],
    [],
  );

  /* ─── Columnas MetrikDataTable: Vista Faculty (Top Investigadores) ─── */

  const filteredFacultyTopDocentes = useMemo(() => {
    const list = activeFaculty?.topDocentes || [];
    if (facultyResearcherFilter === 'apc') {
      return list.filter((d) => (Number(d.metrics?.apcCount) || 0) > 0);
    }
    if (facultyResearcherFilter === 'traducciones') {
      return list.filter(
        (d) => (Number(d.metrics?.translationsCount) || 0) > 0,
      );
    }
    if (facultyResearcherFilter === 'libros') {
      return list.filter((d) => (Number(d.metrics?.booksTotal) || 0) > 0);
    }
    return list;
  }, [activeFaculty?.topDocentes, facultyResearcherFilter]);

  const facultyTopColumns = useMemo<ColumnDef<FacultyTopDocente>[]>(
    () => [
      {
        id: 'investigador',
        header: 'Investigador',
        accessorFn: (row) => row.name || '',
        cell: ({ row }) => (
          <div className="font-medium text-fg text-left break-words">
            {row.original.name}
          </div>
        ),
      },
      {
        id: 'cedula',
        header: 'Cédula',
        accessorFn: (row) => row.docId || '',
        cell: ({ row }) => (
          <code className="font-mono text-xs text-fg-muted tabular-nums">
            {row.original.docId || '—'}
          </code>
        ),
      },
      {
        id: 'apc',
        header: 'Artículos APC',
        accessorFn: (row) => Number(row.metrics?.apcCount) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-fg tabular-nums">
            {row.original.metrics?.apcCount || 0}
          </span>
        ),
      },
      {
        id: 'traducciones',
        header: 'Traducciones',
        accessorFn: (row) => Number(row.metrics?.translationsCount) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-fg tabular-nums">
            {row.original.metrics?.translationsCount || 0}
          </span>
        ),
      },
      {
        id: 'libros',
        header: 'Libros y Cap.',
        accessorFn: (row) => Number(row.metrics?.booksTotal) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-fg tabular-nums">
            {row.original.metrics?.booksTotal || 0}
          </span>
        ),
      },
      {
        id: 'inversion_cop',
        header: 'Inversión Total (COP)',
        accessorFn: (row) => Number(row.metrics?.totalInvestmentCOP) || 0,
        cell: ({ row }) => (
          <div className="sm:text-right font-mono text-xs font-semibold text-primary tabular-nums sm:whitespace-nowrap">
            {fmtCOP(Number(row.original.metrics?.totalInvestmentCOP) || 0)}
          </div>
        ),
      },
      {
        id: 'expediente',
        header: 'Expediente',
        enableSorting: false,
        cell: ({ row }) => {
          const d = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<Eye aria-hidden="true" />}
                onClick={() => setSelectedTopDocente(d)}
              >
                Resumen
              </Button>
              {isSupervisor ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    handleSelectModeAndTarget('docente', d.docId || d.id)
                  }
                >
                  Ver Panel
                </Button>
              ) : null}
            </div>
          );
        },
      },
    ],
    [isSupervisor, handleSelectModeAndTarget],
  );

  const scopusCrossRows: MetrikCrossFilterRow[] = useMemo(() => {
    if (!filteredDocenteView) return [];
    const total = Math.max(1, filteredDocenteView.scopusPubs.length);
    return [
      {
        id: 'oa',
        label: 'Acceso Abierto (Open Access)',
        primaryMetric: `${filteredDocenteView.oaCount} art.`,
        secondaryLeft: 'Disponibilidad global gratuita',
        secondaryRight: `${Math.round((filteredDocenteView.oaCount / total) * 100)}%`,
        sharePct: (filteredDocenteView.oaCount / total) * 100,
        tone: 'warning',
      },
      {
        id: 'apc_funded',
        label: 'Financiados con Fondo APC Unisimón',
        primaryMetric: `${filteredDocenteView.apcFundedScopusCount} art.`,
        secondaryLeft: 'Cruce verificado por Scopus EID',
        secondaryRight: `${Math.round((filteredDocenteView.apcFundedScopusCount / total) * 100)}%`,
        sharePct: (filteredDocenteView.apcFundedScopusCount / total) * 100,
        tone: 'success',
      },
      {
        id: 'cited',
        label: 'Artículos con Citación Activa (≥ 1 cita)',
        primaryMetric: `${filteredDocenteView.citedPapersCount} art.`,
        secondaryLeft: `${filteredDocenteView.scopusCites} citas totales en el corte`,
        secondaryRight: `${Math.round((filteredDocenteView.citedPapersCount / total) * 100)}%`,
        sharePct: (filteredDocenteView.citedPapersCount / total) * 100,
        tone: 'info',
      },
    ];
  }, [filteredDocenteView]);

  const handleExportFacultyReport = async (fmt: ExecutiveExportFormat) => {
    if (!activeFaculty) return;
    setExportingFmt(fmt);
    try {
      const res = await fetch('/api/executive-intelligence', {
        cache: 'no-store',
      });
      if (!res.ok) {
        toast.error('No fue posible consultar el reporte ejecutivo de facultad.');
        return;
      }
      const intel = (await res.json()) as {
        facultyReports?: Array<{ facultyName: string } & Record<string, unknown>>;
      };
      const fReport =
        (intel.facultyReports || []).find(
          (x) =>
            x.facultyName.toLowerCase() ===
            activeFaculty.facultyName.toLowerCase(),
        ) || intel.facultyReports?.[0];
      if (!fReport) {
        toast.error('No se encontró información consolidada para esta facultad.');
        return;
      }
      const mod = await import('@/lib/executiveDocumentsExporter');
      await mod.exportFacultyExecutiveReport({
        faculty: fReport,
        period: 'anual',
        format: fmt,
      });
      toast.success(
        `Informe oficial (${fmt.toUpperCase()}) de ${activeFaculty.facultyName} descargado.`,
      );
    } catch {
      toast.error('Ocurrió un error al generar el documento ejecutivo.');
    } finally {
      setExportingFmt(null);
    }
  };

  if (loading && !data) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={6} rows={5} />
      </MetrikPageShell>
    );
  }

  const gm = data?.groupMeans;

  /* ─── Chips y Cross-Filters derivados ─── */

  const yearChipItems: MetrikChipFilterItem<string>[] = [
    { value: 'all', label: 'Histórico Completo' },
    ...docenteAvailableYears.map((yr) => ({
      value: String(yr),
      label: String(yr),
    })),
  ];

  const hasDocenteActiveFilters =
    selectedYear !== 'all' ||
    docSectionFilter !== 'all' ||
    scopusCrossFilter !== 'all';

  return (
    <MetrikPageShell>
      {/* ─── CABECERA EJECUTIVA HOMOLOGADA METRI-K ─── */}
      <MetrikPageHeader
        eyebrow="ESPACIO PERSONALIZADO 360° · UNIVERSIDAD SIMÓN BOLÍVAR"
        badgeText={
          mode === 'docente'
            ? 'Expediente Investigador'
            : mode === 'faculty'
              ? 'Decanatura de Facultad'
              : 'Equipo Editorial'
        }
        badgeTone={
          mode === 'docente'
            ? 'primary'
            : mode === 'faculty'
              ? 'info'
              : 'success'
        }
        title="Mi Panel 360° — Producción, Servicios y Rendimiento"
        description={
          mode === 'docente'
            ? canSeeDocenteMoney
              ? 'Historial científico oficial en Scopus, apoyos financieros recibidos en la Universidad Simón Bolívar y acceso directo a solicitudes.'
              : 'Historial científico oficial en Scopus, libros, certificados firmados y apoyos editoriales recibidos en la Universidad Simón Bolívar.'
            : mode === 'faculty'
              ? 'Consolidado ejecutivo exclusivo de tu Facultad o Departamento académico.'
              : 'Panel operativo personal de gestión editorial, revistas OJS y comparación frente a la media del equipo.'
        }
        metadata={
          mode !== 'docente' ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-fg">
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-fg-subtle">
                Vista activa:
              </span>
              <span>
                {mode === 'faculty'
                  ? activeFaculty?.facultyName || 'Facultad Oficial'
                  : activeTeamMember?.canonicalName || 'Equipo Editorial'}
              </span>
            </span>
          ) : undefined
        }
        actions={
          <>
            <MetrikShareViewButton
              title="Mi Panel 360° — SIGED Unisimón"
              summaryText="Corte analítico personalizado desde SIGED — Universidad Simón Bolívar."
            />
            {mode === 'docente' ? (
              <>
                <Button
                  asChild
                  variant="primary"
                  size="sm"
                  leftIcon={<Sparkles aria-hidden="true" />}
                >
                  <Link href="/solicitar?servicio=similitud">
                    Ventanilla de Servicios
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  leftIcon={<ClipboardList aria-hidden="true" />}
                >
                  <Link href="/solicitar?servicio=mis-tramites">
                    Mis Solicitudes
                  </Link>
                </Button>
              </>
            ) : null}
            <Button
              asChild
              variant="outline"
              size="sm"
              leftIcon={<Camera aria-hidden="true" />}
            >
              <Link href="/perfil">Mi Perfil y Foto</Link>
            </Button>
          </>
        }
      />

      {loadError && !data ? (
        <MetrikErrorState
          message={loadError}
          onRetry={() => void fetchPanelData(true)}
        />
      ) : null}

      {/* ─── SELECTOR DUAL PARA EDITORES EN JEFE (1 columna en móvil) ─── */}
      {isEditorJefe ? (
        <Card className="rounded-xl p-4 sm:px-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 min-w-0">
            <div className="min-w-0 space-y-0.5">
              <div className="font-mono text-[10.5px] uppercase tracking-widest text-primary font-semibold">
                Vista Dual · Editor(a) en Jefe y Docente Investigador
              </div>
              <p className="text-xs sm:text-sm text-fg-muted">
                Alterna entre los indicadores de tu revista científica y tu
                historial personal como investigador Unisimón.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0 min-w-0">
              <MetrikChipFilterBar
                ariaLabel="Alternar vista de Editor en Jefe"
                value={mode === 'docente' ? 'docente' : 'team'}
                onChange={(next) => {
                  if (next === 'team') {
                    handleSelectModeAndTarget('team', profile?.email || '');
                  } else {
                    handleSelectModeAndTarget(
                      'docente',
                      profile?.doc_id || profile?.email || '',
                    );
                  }
                }}
                items={[
                  {
                    value: 'team',
                    label: 'Gestión de Mi Revista',
                    icon: <BookOpen aria-hidden="true" />,
                  },
                  {
                    value: 'docente',
                    label: 'Mi Producción como Docente',
                    icon: <GraduationCap aria-hidden="true" />,
                  },
                ]}
              />

              <Button
                asChild
                variant="outline"
                size="sm"
                leftIcon={<Sparkles aria-hidden="true" />}
                className="shrink-0"
              >
                <Link href="/solicitar">Solicitar Apoyo Docente</Link>
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {/* ─── SIMULADOR EJECUTIVO DE PANELES 360° (ADMIN / JEFATURA, 1 columna en móvil) ─── */}
      {isSupervisor ? (
        <Card className="rounded-xl p-4 sm:px-5 space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 min-w-0">
            <div className="flex items-start gap-3 min-w-0">
              <div className="size-9 rounded-lg bg-primary-soft text-primary inline-flex items-center justify-center shrink-0">
                <Eye className="size-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="font-mono text-[10.5px] uppercase tracking-widest text-primary font-semibold">
                  {isAdmin
                    ? 'Simulador Ejecutivo de Paneles 360° (Jefatura)'
                    : 'Explorador Ejecutivo por Facultad y Docente'}
                </div>
                <p className="text-xs sm:text-sm text-fg-muted">
                  {isAdmin
                    ? 'Inspecciona en vivo el panel exacto que ve cada integrante del equipo, facultad o docente investigador.'
                    : 'Consulta indicadores consolidados por Facultad oficial o ficha individual de investigadores.'}
                </p>
              </div>
            </div>

            <div className="min-w-0">
              <MetrikChipFilterBar
                ariaLabel="Modo del simulador ejecutivo"
                value={mode}
                onChange={(nextMode) => {
                  if (nextMode === 'team') {
                    handleSelectModeAndTarget(
                      'team',
                      data?.teamMembers?.[3]?.id ||
                        data?.teamMembers?.[0]?.id ||
                        '',
                    );
                  } else if (nextMode === 'faculty') {
                    handleSelectModeAndTarget(
                      'faculty',
                      data?.faculties360?.[3]?.id ||
                        data?.faculties360?.[0]?.id ||
                        '',
                    );
                  } else {
                    const firstWithInv = (
                      data?.docentesDirectoryCompact || []
                    ).find((d) => (d.totalInvestmentCOP || 0) > 0);
                    handleSelectModeAndTarget(
                      'docente',
                      firstWithInv?.docId || firstWithInv?.id || '',
                    );
                  }
                }}
                items={[
                  ...(canViewTeamMode
                    ? [
                        {
                          value: 'team' as PanelMode,
                          label: 'Equipo Pub.',
                          icon: <Users aria-hidden="true" />,
                        },
                      ]
                    : []),
                  {
                    value: 'faculty' as PanelMode,
                    label: '6 Facultades',
                    icon: <Building2 aria-hidden="true" />,
                  },
                  {
                    value: 'docente' as PanelMode,
                    label: '762 Docentes',
                    icon: <GraduationCap aria-hidden="true" />,
                  },
                ]}
              />
            </div>
          </div>

          <div className="pt-2.5 border-t border-border flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0">
            {mode === 'team' ? (
              <div className="w-full sm:max-w-sm min-w-0">
                <Select
                  value={activeTeamMember?.id || undefined}
                  onValueChange={(val) => handleSelectTarget(val)}
                >
                  <SelectTrigger aria-label="Seleccionar integrante del equipo">
                    <SelectValue placeholder="Seleccionar integrante..." />
                  </SelectTrigger>
                  <SelectContent>
                    {(data?.teamMembers || [])
                      .filter((m) => m.active && Boolean(m.id || m.email))
                      .map((m) => {
                        const itemVal = m.id || m.email;
                        return (
                          <SelectItem key={itemVal} value={itemVal}>
                            {m.canonicalName}
                          </SelectItem>
                        );
                      })}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            {mode === 'faculty' ? (
              <div className="w-full sm:max-w-md min-w-0">
                <Select
                  value={activeFaculty?.id || undefined}
                  onValueChange={(val) => handleSelectTarget(val)}
                >
                  <SelectTrigger aria-label="Seleccionar facultad oficial">
                    <SelectValue placeholder="Seleccionar facultad..." />
                  </SelectTrigger>
                  <SelectContent>
                    {(data?.faculties360 || [])
                      .filter((f) => Boolean(f.id || f.facultyName))
                      .map((f) => {
                        const itemVal = f.id || f.facultyName;
                        return (
                          <SelectItem key={itemVal} value={itemVal}>
                            {f.facultyName}
                          </SelectItem>
                        );
                      })}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            {mode === 'docente' ? (
              <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
                <MetrikSearchInput
                  value={docenteSearch}
                  onChange={setDocenteSearch}
                  placeholder="Filtrar docente por nombre o cédula..."
                  ariaLabel="Filtrar docente por nombre o cédula"
                  className="w-full"
                />
                <Select
                  value={selectedTargetId || undefined}
                  onValueChange={(val) => handleSelectTarget(val)}
                >
                  <SelectTrigger aria-label="Seleccionar docente investigador">
                    <SelectValue placeholder="Seleccionar investigador..." />
                  </SelectTrigger>
                  <SelectContent>
                    {filteredDocenteOptions.map((d) => {
                      const val = String(d.docId || d.id).trim();
                      return (
                        <SelectItem key={d.id || val} value={val}>
                          {d.name} ({d.docId || 'S/C'})
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>
        </Card>
      ) : null}

      {/* ===================================================================== */}
      {/* VISTA A: EXPEDIENTE VIVO DEL DOCENTE INVESTIGADOR                     */}
      {/* ===================================================================== */}
      {mode === 'docente' ? (
        !docDetail || !filteredDocenteView ? (
          <MetrikLoadingState kpiCount={6} rows={4} />
        ) : (
          <div className="space-y-4 sm:space-y-6 min-w-0">
            {/* Tarjeta Principal del Investigador + Curaduría + Filtro por Año */}
            <Card className="rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 min-w-0">
                <div className="flex items-start gap-3.5 min-w-0">
                  {(() => {
                    const isSelfDoc = Boolean(
                      profile?.role === 'investigador' ||
                        profile?.role === 'dir_biblioteca' ||
                        profile?.role === 'directora_metrik' ||
                        (profile?.doc_id &&
                          docDetail.docId &&
                          String(profile.doc_id) === String(docDetail.docId)),
                    );
                    const photoSrc = isSelfDoc ? profile?.avatar_url : null;
                    const docInitials = getInitials(docDetail.name, 'DI');
                    const avatarNode = (
                      <Avatar
                        size="lg"
                        className="rounded-xl border border-primary/40 shrink-0"
                      >
                        {photoSrc ? (
                          <AvatarImage src={photoSrc} alt={docDetail.name} />
                        ) : null}
                        <AvatarFallback className="rounded-xl bg-primary-soft text-primary font-display font-bold">
                          {docInitials}
                        </AvatarFallback>
                      </Avatar>
                    );
                    return isSelfDoc ? (
                      <Link
                        href="/perfil"
                        title="Haz clic para subir tu foto o actualizar tu perfil"
                        className="shrink-0"
                      >
                        {avatarNode}
                      </Link>
                    ) : (
                      avatarNode
                    );
                  })()}

                  <div className="min-w-0 space-y-1.5">
                    <div className="font-mono text-[10.5px] uppercase tracking-widest text-primary font-semibold">
                      Expediente Académico y Editorial Unificado · Unisimón
                    </div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-fg break-words">
                      {docDetail.name}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-fg-muted">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <IdCard
                          className="size-3.5 text-fg-subtle shrink-0"
                          aria-hidden="true"
                        />
                        Cédula:{' '}
                        <strong className="font-mono text-fg">
                          {docDetail.docId || 'N/D'}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Building2
                          className="size-3.5 text-fg-subtle shrink-0"
                          aria-hidden="true"
                        />
                        Facultad:{' '}
                        <strong className="text-fg">
                          {docDetail.faculty || 'Universidad Simón Bolívar'}
                        </strong>
                      </span>
                      {docDetail.mincienciasCategory ? (
                        <Badge tone="primary" size="sm">
                          Categoría {docDetail.mincienciasCategory}
                        </Badge>
                      ) : null}
                      {docDetail.scopusAuthorId ? (
                        <a
                          href={`https://www.scopus.com/authid/detail.uri?authorId=${docDetail.scopusAuthorId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-info hover:underline font-medium"
                        >
                          <span>Scopus AU-ID: {docDetail.scopusAuthorId}</span>
                          <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                      ) : null}
                      {docDetail.orcid ? (
                        <span className="font-mono text-[11px] text-fg-muted">
                          ORCID: {docDetail.orcid}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-2.5 shrink-0">
                  <div className="rounded-lg border border-border bg-surface-muted/60 px-3.5 py-2.5 text-xs min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                      Gestor(a) Editorial de tu Facultad
                    </div>
                    <div className="font-semibold text-fg mt-0.5">
                      {docDetail.facultyBenchmark?.assignedProfessionalName ||
                        'Equipo Editorial Unisimón'}
                    </div>
                    {docDetail.facultyBenchmark?.assignedProfessionalEmail ? (
                      <div className="inline-flex items-center gap-1.5 text-primary mt-0.5 break-all">
                        <Mail className="size-3 shrink-0" aria-hidden="true" />
                        <span>
                          {docDetail.facultyBenchmark.assignedProfessionalEmail}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  <MetrikNativeShareButton
                    title={`Resumen Científico 360° — ${docDetail.name}`}
                    text={`Expediente Científico Unisimón de ${docDetail.name} (${docDetail.faculty || 'USB'}): ${filteredDocenteView.scopusPubs.length} artículos Scopus (${filteredDocenteView.scopusCites} citas), ${filteredDocenteView.apcItems.length} apoyos APC, ${filteredDocenteView.translationItems.length} traducciones ENAGO y ${filteredDocenteView.bookItems.length} libros/capítulos.`}
                    label="Compartir resumen científico"
                  />
                </div>
              </div>

              {/* Barra de Curaduría Científica Unisimón */}
              {canCurateThisDocente ? (
                <div className="rounded-xl border border-primary/35 bg-primary-soft/25 p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 min-w-0">
                  <div className="space-y-1 text-xs text-fg min-w-0 max-w-2xl">
                    <div className="flex items-center gap-1.5 font-semibold text-fg">
                      <ShieldCheck
                        className="size-4 text-primary shrink-0"
                        aria-hidden="true"
                      />
                      <span>Curaduría Científica Unisimón:</span>
                    </div>
                    <p className="text-fg-muted leading-relaxed">
                      Incluye artículos o preprints faltantes con verificación
                      automática en Scopus/OpenAlex o excluye cualquier obra que
                      no te pertenezca.
                    </p>
                    {(scopusData?.scopusIds?.length || 0) > 1 ? (
                      <div className="flex flex-wrap items-center gap-1.5 text-info font-medium pt-0.5">
                        <Link2 className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Se unificaron{' '}
                          <strong>{scopusData!.scopusIds.length} perfiles Scopus</strong>{' '}
                          ({scopusData!.scopusIds.join(', ')})
                        </span>
                        <a
                          href="https://www.scopus.com/oko/authorProfileWizard.uri"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 underline"
                        >
                          <span>Solicitar fusión oficial en Scopus</span>
                          <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      leftIcon={<Plus aria-hidden="true" />}
                      onClick={() =>
                        setWizardModal({ open: true, step: 'include' })
                      }
                    >
                      Incluir Producción Unisimón
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<ShieldCheck aria-hidden="true" />}
                      onClick={() =>
                        setWizardModal({ open: true, step: 'validate' })
                      }
                      className="bg-surface"
                    >
                      Validar / Excluir Obras
                      {(scopusData?.excludedItems?.length || 0) > 0
                        ? ` (${scopusData!.excludedItems!.length} excl.)`
                        : ''}
                    </Button>
                  </div>
                </div>
              ) : null}

              {/* Filtro por Año con Swipe Móvil */}
              <div className="pt-3 border-t border-border space-y-2 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-fg-muted">
                  <Calendar
                    className="size-3.5 text-primary shrink-0"
                    aria-hidden="true"
                  />
                  <span>Filtrar toda mi producción y apoyos por vigencia:</span>
                </div>
                <MetrikChipFilterBar
                  ariaLabel="Filtrar producción por año"
                  items={yearChipItems}
                  value={selectedYear}
                  onChange={setSelectedYear}
                />
              </div>
            </Card>

            {/* Cinta de Filtros Activos Cross-Filtering */}
            <MetrikActiveFilterBar
              visible={hasDocenteActiveFilters}
              summary={
                <span>
                  Filtro activo en expediente:{' '}
                  <strong>
                    {selectedYear === 'all'
                      ? 'Histórico completo'
                      : `Vigencia ${selectedYear}`}
                  </strong>
                  {docSectionFilter !== 'all'
                    ? ` · Categoría: ${docSectionFilter.toUpperCase()}`
                    : ''}
                  {scopusCrossFilter !== 'all'
                    ? ` · Segmento Scopus: ${
                        scopusCrossFilter === 'oa'
                          ? 'Open Access'
                          : scopusCrossFilter === 'apc_funded'
                            ? 'Financiado APC'
                            : 'Con citas'
                      }`
                    : ''}
                </span>
              }
              onReset={resetDocenteSubFilters}
            />

            {(scopusData?.pendingExclusionItems?.length || 0) > 0 ? (
              <Alert tone="warning" className="items-start">
                <div className="space-y-1 min-w-0">
                  <AlertTitle>
                    {isAdmin
                      ? `Solicitudes «No es mía» pendientes de tu validación (${scopusData!.pendingExclusionItems!.length})`
                      : `Solicitudes «No es mía» en validación por Administración (${scopusData!.pendingExclusionItems!.length})`}
                  </AlertTitle>
                  <AlertDescription>
                    {isAdmin
                      ? 'El investigador reportó que una o más obras no le pertenecen. Puedes aprobar el retiro o conservar la obra directamente en la fila correspondiente o desde Firmas y VoBo.'
                      : 'Tus reportes fueron enviados a la Jefatura del Departamento de Publicaciones. Las obras permanecen visibles hasta que Administración valide el retiro.'}
                  </AlertDescription>
                </div>
              </Alert>
            ) : null}

            {/* Bandeja Prioritaria: Publicaciones por Confirmar (Metadato Parcial en Origen) */}
            {(scopusData?.pendingConfirmationWorks?.length || 0) > 0 ? (
              <MetrikSectionCard
                eyebrow="CURADURÍA PRIORITARIA DE AUTORÍA"
                title={`Publicaciones por Confirmar (${scopusData!.pendingConfirmationWorks!.length}) — Metadato Parcial en Origen`}
                description="En estas obras con filiación Universidad Simón Bolívar, la publicación original (OJS / Crossref) registró iniciales o apellido parcial sin ORCID. Confirma si te pertenecen para sumarlas a tus indicadores."
                className="border-warning/50 bg-warning-soft/20"
              >
                <div className="space-y-2.5">
                  {scopusData!.pendingConfirmationWorks!.map((pw) => {
                    const wKey = String(pw.workKey || pw.eid || pw.title);
                    const curKind =
                      pw.curationKind === 'preprint' ||
                      pw.curationKind === 'non_scopus'
                        ? pw.curationKind
                        : 'scopus';
                    return (
                      <div
                        key={wKey}
                        className="rounded-xl border border-border bg-surface p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone="warning" size="sm">
                              {pw.year || '—'} ·{' '}
                              {pw.journalOrServer || pw.journal || 'Publicación'}
                            </Badge>
                            {(Number(pw.citedByCount) || 0) > 0 ? (
                              <Badge tone="info" size="sm">
                                {pw.citedByCount} citas
                              </Badge>
                            ) : null}
                          </div>
                          <div className="text-xs sm:text-sm font-semibold text-fg leading-snug break-words">
                            {pw.title}
                          </div>
                          {pw.originalAuthorsSummary ? (
                            <div className="text-xs text-fg-muted break-words">
                              <strong className="text-fg">
                                Autores en origen:
                              </strong>{' '}
                              {pw.originalAuthorsSummary}
                            </div>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {pw.doi || pw.externalUrl ? (
                            <Button
                              asChild
                              variant="outline"
                              size="sm"
                              rightIcon={<ExternalLink aria-hidden="true" />}
                            >
                              <a
                                href={
                                  pw.doi
                                    ? `https://doi.org/${pw.doi}`
                                    : String(pw.externalUrl)
                                }
                                target="_blank"
                                rel="noreferrer"
                              >
                                Ver Publicación
                              </a>
                            </Button>
                          ) : null}
                          {canCurateThisDocente ? (
                            <>
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                leftIcon={<CheckCircle2 aria-hidden="true" />}
                                onClick={() =>
                                  void quickConfirmItem(curKind, wKey, pw.title)
                                }
                              >
                                Sí es mía
                              </Button>
                              {renderCurationControl(curKind, wKey, pw.title)}
                            </>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </MetrikSectionCard>
            ) : null}

            {/* 4 KPIs Bibliométricos del Autor (Scopus & OpenAlex) */}
            {scopusData?.authorMetrics &&
            (scopusData.authorMetrics.hIndexScopus != null ||
              scopusData.authorMetrics.unisimonDocsTotal > 0 ||
              scopusData.authorMetrics.hIndexOpenAlex != null) ? (
              <MetrikSectionCard
                eyebrow="IMPACTO CIENTÍFICO CONSOLIDADO"
                title="Métricas de Impacto Bibliométrico del Autor (Scopus & OpenAlex)"
                actions={
                  scopusData.authorMetrics.scopusPubRange ? (
                    <Badge tone="info" size="sm">
                      Trayectoria activa Scopus:{' '}
                      {scopusData.authorMetrics.scopusPubRange}
                    </Badge>
                  ) : undefined
                }
              >
                {(() => {
                  const am = scopusData.authorMetrics!;
                  const biblioItems: MetrikKpiItem[] = [
                    {
                      id: 'h_index',
                      label: 'Índice h Oficial Scopus',
                      value: am.hIndexScopus ?? am.hIndexUnisimon,
                      badge: {
                        text: `h USB: ${am.hIndexUnisimon}`,
                        tone: 'primary',
                      },
                      hint:
                        am.hIndexOpenAlex != null
                          ? `Índice h ampliado OpenAlex: ${am.hIndexOpenAlex}`
                          : 'Consolidado multi-perfil Scopus',
                      icon: <TrendingUp />,
                    },
                    {
                      id: 'i10_index',
                      label: 'Índice i10 (≥ 10 Citas)',
                      value: am.i10IndexUnisimon,
                      badge: { text: 'Artículos USB', tone: 'success' },
                      hint:
                        am.i10IndexOpenAlex != null
                          ? `i10 global (OpenAlex): ${am.i10IndexOpenAlex}`
                          : 'Obras con filiación Unisimón',
                      icon: <Award />,
                    },
                    {
                      id: 'cites_per_paper',
                      label: 'Citas por Artículo (USB)',
                      value: am.citesPerPaperUnisimon,
                      hint: `${(
                        am.scopusCitationsTotal ?? am.unisimonCitationsTotal
                      ).toLocaleString('es-CO')} citas Scopus (${am.unisimonCitationsTotal.toLocaleString(
                        'es-CO',
                      )} USB)`,
                      icon: <Globe />,
                    },
                    {
                      id: 'network_oa',
                      label: 'Coautores y Acceso Abierto',
                      value:
                        am.scopusCoauthorsCount != null
                          ? `${am.scopusCoauthorsCount} coautores`
                          : `${am.openAccessPctUnisimon}% OA`,
                      hint: `${am.openAccessPctUnisimon}% Acceso Abierto${
                        am.citedness2yr != null
                          ? ` · Media 2 años: ${am.citedness2yr}`
                          : ''
                      }`,
                      icon: <Users />,
                    },
                  ];
                  return <MetrikKpiStrip items={biblioItems} columns={4} />;
                })()}
              </MetrikSectionCard>
            ) : null}

            {/* 6 KPIs de Producción e Inversión (Interactivos con Cross-Filtering) */}
            <MetrikKpiStrip
              columns={6}
              items={[
                {
                  id: 'doc_scopus',
                  label: `Artículos Scopus${
                    selectedYear !== 'all' ? ` (${selectedYear})` : ''
                  }`,
                  value: loadingScopus
                    ? '…'
                    : filteredDocenteView.scopusPubs.length,
                  hint: `${filteredDocenteView.scopusCites} citas acumuladas en Scopus`,
                  icon: <Globe />,
                  active: docSectionFilter === 'scopus',
                  onClick: () =>
                    setDocSectionFilter((prev) =>
                      prev === 'scopus' ? 'all' : 'scopus',
                    ),
                },
                ...(canSeeDocenteMoney
                  ? [
                      {
                        id: 'doc_inversion',
                        label: `Inversión Recibida${
                          selectedYear !== 'all' ? ` (${selectedYear})` : ''
                        }`,
                        value: fmtCOP(filteredDocenteView.totalCOP),
                        hint: `Media facultad: ${fmtCOP(
                          docDetail.facultyBenchmark?.avgInvestmentPerDocenteCOP || 0,
                        )}`,
                        icon: <Receipt />,
                      },
                    ]
                  : []),
                {
                  id: 'doc_apc',
                  label: 'Pagos APC Financiados',
                  value: filteredDocenteView.apcItems.length,
                  hint: canSeeDocenteMoney
                    ? fmtCOP(filteredDocenteView.apcCOP)
                    : 'Artículos apoyados por Unisimón',
                  icon: <CheckCircle2 />,
                  active: docSectionFilter === 'apc',
                  onClick: () =>
                    setDocSectionFilter((prev) =>
                      prev === 'apc' ? 'all' : 'apc',
                    ),
                },
                {
                  id: 'doc_traducciones',
                  label: 'Traducciones ENAGO',
                  value: filteredDocenteView.translationItems.length,
                  hint: canSeeDocenteMoney
                    ? fmtUSD(filteredDocenteView.transUSD)
                    : 'Órdenes de traducción y edición',
                  icon: <Languages />,
                  active: docSectionFilter === 'traducciones',
                  onClick: () =>
                    setDocSectionFilter((prev) =>
                      prev === 'traducciones' ? 'all' : 'traducciones',
                    ),
                },
                {
                  id: 'doc_libros',
                  label: 'Libros y Capítulos',
                  value: filteredDocenteView.bookItems.length,
                  hint: 'Ediciones Universidad Simón Bolívar',
                  icon: <BookOpen />,
                  active: docSectionFilter === 'libros',
                  onClick: () =>
                    setDocSectionFilter((prev) =>
                      prev === 'libros' ? 'all' : 'libros',
                    ),
                },
                {
                  id: 'doc_certificados',
                  label: 'Certificados y Mentorías',
                  value:
                    filteredDocenteView.certificatesList.length +
                    filteredDocenteView.mentoringList.length,
                  hint: `${filteredDocenteView.certificatesList.length} certificados · ${filteredDocenteView.mentoringList.length} mentorías`,
                  icon: <Award />,
                  active: docSectionFilter === 'certificados',
                  onClick: () =>
                    setDocSectionFilter((prev) =>
                      prev === 'certificados' ? 'all' : 'certificados',
                    ),
                },
              ]}
            />

            {/* Barra Proporcional de Inversión + Cross-Filter de Artículos Scopus */}
            {(canSeeDocenteMoney && filteredDocenteView.totalCOP > 0) ||
            filteredDocenteView.scopusPubs.length > 0 ? (
              <div
                className={cn(
                  'grid grid-cols-1 gap-4 min-w-0',
                  canSeeDocenteMoney &&
                    filteredDocenteView.totalCOP > 0 &&
                    filteredDocenteView.scopusPubs.length > 0 &&
                    'lg:grid-cols-2',
                )}
              >
                {canSeeDocenteMoney && filteredDocenteView.totalCOP > 0 ? (
                  <MetrikSectionCard
                    eyebrow="COMPOSICIÓN FINANCIERA"
                    title="Distribución de Apoyos Institucionales Recibidos"
                    description="Proporción acumulada entre Fondo APC, Traducciones ENAGO y Sello Editorial Unisimón."
                  >
                    <MetrikSegmentedBar
                      ariaLabel="Distribución de inversión institucional del docente"
                      segments={[
                        {
                          id: 'seg_apc',
                          label: 'Pagos APC',
                          value: filteredDocenteView.apcCOP,
                          tone: 'primary',
                          detail: fmtCOP(filteredDocenteView.apcCOP),
                        },
                        {
                          id: 'seg_trans',
                          label: 'Traducciones ENAGO',
                          value: filteredDocenteView.transCOP,
                          tone: 'info',
                          detail: fmtCOP(filteredDocenteView.transCOP),
                        },
                        {
                          id: 'seg_books',
                          label: 'Libros Ediciones USB',
                          value: filteredDocenteView.booksCOP,
                          tone: 'success',
                          detail: fmtCOP(filteredDocenteView.booksCOP),
                        },
                      ]}
                    />
                  </MetrikSectionCard>
                ) : null}

                {filteredDocenteView.scopusPubs.length > 0 ? (
                  <MetrikCrossFilterCard
                    eyebrow="FILTRO INTERACTIVO SCOPUS"
                    title="Segmentación de Artículos Indexados"
                    icon={<Globe />}
                    rows={scopusCrossRows}
                    selectedId={
                      scopusCrossFilter === 'all' ? null : scopusCrossFilter
                    }
                    onSelect={(id) => {
                      const typed = id as ScopusCrossFilter;
                      setScopusCrossFilter((prev) =>
                        prev === typed ? 'all' : typed,
                      );
                    }}
                  />
                ) : null}
              </div>
            ) : null}

            {/* Accesos Rápidos de Ventanilla de Servicios */}
            <MetrikSectionCard
              eyebrow="VENTANILLA INSTITUCIONAL"
              title="Solicitar Servicios al Departamento de Publicaciones"
              description="Selecciona cualquier servicio para radicar tu solicitud con tus datos institucionales autocompletados."
              actions={
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  leftIcon={<ClipboardList aria-hidden="true" />}
                >
                  <Link href="/solicitar?servicio=mis-tramites">
                    Ver estado de mis solicitudes
                  </Link>
                </Button>
              }
            >
              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {VENTANILLA_SERVICES.map((item) => (
                  <Link
                    key={item.label}
                    href={item.href}
                    className="group rounded-xl border border-border bg-surface p-3 flex items-start gap-3 transition-colors duration-fast hover:border-primary hover:bg-surface-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-w-0"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'size-9 rounded-lg inline-flex items-center justify-center shrink-0',
                        item.toneClass,
                      )}
                    >
                      <item.Icon className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-fg group-hover:text-primary leading-snug break-words">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-fg-muted mt-0.5 leading-tight">
                        {item.sub}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </MetrikSectionCard>

            {/* 1. TABLA: Artículos Indexados en Scopus */}
            {docSectionFilter === 'all' || docSectionFilter === 'scopus' ? (
              <MetrikSectionCard
                eyebrow="CATÁLOGO SCOPUS UNISIMÓN"
                title={`Artículos Indexados en Scopus con Filiación Unisimón (${visibleScopusPubs.length}${
                  selectedYear !== 'all' ? ` en ${selectedYear}` : ''
                })`}
                description={`Cruce multi-perfil (${
                  (scopusData?.scopusIds || []).join(', ') ||
                  'Sin AU-ID registrado'
                }) + ORCID + Google Scholar, filtrando filiación Universidad Simón Bolívar.`}
                actions={
                  <>
                    {canCurateThisDocente ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        leftIcon={<Plus aria-hidden="true" />}
                        onClick={() =>
                          setWizardModal({ open: true, step: 'include' })
                        }
                      >
                        Incluir DOI / Cruzar Scholar
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      loading={loadingScopus}
                      leftIcon={<RefreshCw aria-hidden="true" />}
                      onClick={() =>
                        void fetchScopusPublications(
                          docDetail.docId || docDetail.id,
                          true,
                        )
                      }
                    >
                      {loadingScopus
                        ? 'Sincronizando...'
                        : 'Actualizar Cruce en Vivo'}
                    </Button>
                  </>
                }
              >
                {loadingScopus && visibleScopusPubs.length === 0 ? (
                  <MetrikLoadingState kpiCount={0} rows={4} />
                ) : (
                  <MetrikDataTable
                    columns={scopusColumns}
                    data={visibleScopusPubs}
                    resetKey={`scopus-${selectedTargetId}-${selectedYear}-${scopusCrossFilter}`}
                    pageSize={15}
                    stackOnMobile
                    searchPlaceholder="Buscar por título, revista, ISSN o DOI..."
                    searchAriaLabel="Buscar artículos Scopus del investigador"
                    searchFn={(row, q) =>
                      `${row.title || ''} ${row.journal || ''} ${row.issn || ''} ${
                        row.doi || ''
                      } ${row.year || ''}`
                        .toLowerCase()
                        .includes(q)
                    }
                    emptyTitle={
                      selectedYear !== 'all'
                        ? `Sin artículos Scopus registrados en ${selectedYear}`
                        : 'Aún no hay artículos asociados a un Scopus Author ID en este perfil'
                    }
                    emptyDescription="Usa el botón «Incluir DOI / Cruzar Scholar» para incorporar publicaciones con filiación Universidad Simón Bolívar."
                    onClearFilters={
                      hasDocenteActiveFilters ? resetDocenteSubFilters : undefined
                    }
                  />
                )}
              </MetrikSectionCard>
            ) : null}

            {/* 1B. Preprints Científicos con Filiación Unisimón */}
            {(docSectionFilter === 'all' || docSectionFilter === 'scopus') &&
            filteredDocenteView.preprints.length > 0 ? (
              <MetrikSectionCard
                eyebrow="REPOSITORIOS PREPRINT"
                title={`Preprints y Repositorios Científicos con Filiación Unisimón (${filteredDocenteView.preprints.length})`}
                description="Manuscritos depositados en servidores internacionales (Research Square, bioRxiv, medRxiv, SSRN, Authorea, arXiv) con filiación verificada Universidad Simón Bolívar."
              >
                <div className="space-y-2.5">
                  {filteredDocenteView.preprints.map((pre) => {
                    const preKey = String(pre.workKey || pre.eid || pre.title);
                    return (
                      <div
                        key={preKey}
                        className="rounded-xl border border-border bg-surface-muted/35 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone="warning" size="sm">
                              {pre.journalOrServer || 'Servidor Preprint'} ·{' '}
                              {pre.year || '—'}
                            </Badge>
                            {pre.convertedToPublished ? (
                              <Badge tone="success" size="sm">
                                Ya cuenta con versión publicada en revista
                              </Badge>
                            ) : (
                              <Badge tone="info" size="sm">
                                En Preprint / Evaluación
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs sm:text-sm font-semibold text-fg leading-snug break-words">
                            {pre.title}
                          </div>
                          {pre.affiliationEvidence ? (
                            <div className="inline-flex items-center gap-1 text-xs text-fg-muted">
                              <FlaskConical
                                className="size-3.5 text-primary shrink-0"
                                aria-hidden="true"
                              />
                              <span>{pre.affiliationEvidence}</span>
                            </div>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {pre.doi ? (
                            <Button
                              asChild
                              variant="outline"
                              size="sm"
                              rightIcon={<ExternalLink aria-hidden="true" />}
                            >
                              <a
                                href={`https://doi.org/${pre.doi}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                DOI Preprint
                              </a>
                            </Button>
                          ) : null}
                          {renderCurationControl('preprint', preKey, pre.title)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </MetrikSectionCard>
            ) : null}

            {/* 1C. Otras Publicaciones y Productos No-Scopus */}
            {(docSectionFilter === 'all' || docSectionFilter === 'scopus') &&
            filteredDocenteView.nonScopusWorks.length > 0 ? (
              <MetrikSectionCard
                eyebrow="BASES REGIONALES Y OPENALEX"
                title={`Otras Publicaciones y Productos con Filiación Unisimón — No Scopus (${filteredDocenteView.nonScopusWorks.length})`}
                description="Artículos en SciELO, Publindex, Latindex, capítulos externos, datasets y software identificados en OpenAlex/ORCID con filiación Universidad Simón Bolívar."
              >
                <div className="space-y-2.5">
                  {filteredDocenteView.nonScopusWorks.map((nw) => {
                    const nwKey = String(nw.workKey || nw.eid || nw.title);
                    const hasVerif = Boolean(
                      nw.affiliationEvidence &&
                        /^(OJS|DOI Crossref|Repositorio Bonga)/i.test(
                          nw.affiliationEvidence,
                        ),
                    );
                    return (
                      <div
                        key={nwKey}
                        className="rounded-xl border border-border bg-surface p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-xs sm:text-sm font-semibold text-fg leading-snug break-words">
                            {nw.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted tabular-nums">
                            <span>
                              <strong className="text-fg">
                                {nw.year || '—'}
                              </strong>{' '}
                              · {nw.journalOrServer || 'Publicación'} · Tipo:{' '}
                              {nw.subtype || 'Artículo'}
                              {(Number(nw.citedByCount) || 0) > 0
                                ? ` · ${nw.citedByCount} citas`
                                : ''}
                            </span>
                            {hasVerif ? (
                              <Badge
                                tone="success"
                                size="sm"
                                title={
                                  nw.originalAuthorsSummary
                                    ? `Autores verificados: ${nw.originalAuthorsSummary}`
                                    : String(nw.affiliationEvidence || '')
                                }
                              >
                                {String(nw.affiliationEvidence).split(':')[0]}
                              </Badge>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {nw.externalUrl ? (
                            <Button
                              asChild
                              variant="outline"
                              size="sm"
                              rightIcon={<ExternalLink aria-hidden="true" />}
                            >
                              <a
                                href={nw.externalUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Ver Fuente
                              </a>
                            </Button>
                          ) : null}
                          {renderCurationControl('non_scopus', nwKey, nw.title)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </MetrikSectionCard>
            ) : null}

            {/* 2. TABLA: Artículos Financiados con Fondo APC */}
            {(docSectionFilter === 'all' || docSectionFilter === 'apc') &&
            (filteredDocenteView.apcItems.length > 0 ||
              docSectionFilter === 'apc') ? (
              <MetrikSectionCard
                eyebrow={canSeeDocenteMoney ? 'APOYO FINANCIERO APC' : 'APOYO INSTITUCIONAL APC'}
                title={`Artículos Financiados con Fondo APC (${filteredDocenteView.apcItems.length})`}
                description={
                  canSeeDocenteMoney
                    ? `Total invertido en APC en el periodo seleccionado: ${fmtCOP(
                        filteredDocenteView.apcCOP,
                      )}.`
                    : 'Artículos científicos respaldados por el Fondo Institucional de Publicaciones.'
                }
              >
                <MetrikDataTable
                  columns={apcColumns}
                  data={filteredDocenteView.apcItems}
                  resetKey={`apc-${selectedTargetId}-${selectedYear}`}
                  pageSize={15}
                  stackOnMobile
                  searchPlaceholder="Buscar por artículo, revista o cuartil..."
                  searchAriaLabel="Buscar pagos APC del investigador"
                  searchFn={(row, q) =>
                    `${row.title || ''} ${row.journal || ''} ${
                      row.quartile || ''
                    } ${row.year || ''}`
                      .toLowerCase()
                      .includes(q)
                  }
                  emptyTitle="Sin pagos APC registrados en este filtro"
                  emptyDescription="Ajusta la vigencia seleccionada o consulta el histórico completo."
                  onClearFilters={
                    hasDocenteActiveFilters ? resetDocenteSubFilters : undefined
                  }
                />
              </MetrikSectionCard>
            ) : null}

            {/* 3. TABLA: Servicios de Traducción y Edición ENAGO */}
            {(docSectionFilter === 'all' ||
              docSectionFilter === 'traducciones') &&
            (filteredDocenteView.translationItems.length > 0 ||
              docSectionFilter === 'traducciones') ? (
              <MetrikSectionCard
                eyebrow="CONVENIO EDITORIAL ENAGO"
                title={`Servicios de Traducción y Edición ENAGO (${filteredDocenteView.translationItems.length})`}
                description={
                  canSeeDocenteMoney
                    ? `Consumo acumulado en el corte seleccionado: ${fmtUSD(
                        filteredDocenteView.transUSD,
                      )} (${fmtCOP(filteredDocenteView.transCOP)}).`
                    : 'Manuscritos científicos gestionados mediante el convenio institucional de traducción y edición.'
                }
              >
                <MetrikDataTable
                  columns={translationColumns}
                  data={filteredDocenteView.translationItems}
                  resetKey={`enago-${selectedTargetId}-${selectedYear}`}
                  pageSize={15}
                  stackOnMobile
                  searchPlaceholder="Buscar por código, manuscrito, revista o servicio..."
                  searchAriaLabel="Buscar encargos de traducción ENAGO"
                  searchFn={(row, q) =>
                    `${row.code || ''} ${row.title || ''} ${
                      row.journal || ''
                    } ${row.service || ''} ${row.year || ''}`
                      .toLowerCase()
                      .includes(q)
                  }
                  emptyTitle="Sin traducciones ENAGO registradas en este filtro"
                  emptyDescription="Ajusta la vigencia seleccionada o consulta el histórico completo."
                  onClearFilters={
                    hasDocenteActiveFilters ? resetDocenteSubFilters : undefined
                  }
                />
              </MetrikSectionCard>
            ) : null}

            {/* 4. Libros y Capítulos con Solicitud Directa de Certificado */}
            {(docSectionFilter === 'all' || docSectionFilter === 'libros') &&
            (filteredDocenteView.bookItems.length > 0 ||
              docSectionFilter === 'libros') ? (
              <MetrikSectionCard
                eyebrow="SELLO EDITORIAL UNISIMÓN"
                title={`Libros y Capítulos — Ediciones Universidad Simón Bolívar (${filteredDocenteView.bookItems.length})`}
                description="Obras editoriales verificadas con acceso directo a repositorio institucional Bonga y solicitud de certificado Minciencias."
              >
                {filteredDocenteView.bookItems.length === 0 ? (
                  <EmptyState
                    icon={<BookOpen aria-hidden="true" />}
                    title="Sin libros o capítulos en la vigencia seleccionada"
                    description="Restablece los filtros activos para consultar el histórico completo."
                    action={
                      hasDocenteActiveFilters ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={resetDocenteSubFilters}
                        >
                          Ver histórico completo
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <div className="space-y-2.5">
                    {filteredDocenteView.bookItems.map((b, idx) => {
                      const bKey = String(b.bookId || b.isbn || b.title);
                      return (
                        <div
                          key={`${bKey}-${idx}`}
                          className="rounded-xl border border-border bg-surface p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="text-xs sm:text-sm font-semibold text-fg leading-snug break-words">
                              {b.title}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted tabular-nums">
                              <span>
                                Rol: <strong className="text-fg">{b.role || 'Autor'}</strong>{' '}
                                · Año: {b.year || '—'}
                                {b.isbn ? ` · ISBN: ${b.isbn}` : ''}
                              </span>
                              {b.bongaVerified ? (
                                <Badge
                                  tone="success"
                                  size="sm"
                                  title={
                                    b.bongaAuthorsSummary
                                      ? `Autores en Bonga: ${b.bongaAuthorsSummary}`
                                      : 'Autor verificado en Repositorio Bonga'
                                  }
                                >
                                  Autor verificado en Bonga
                                </Badge>
                              ) : null}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {b.repositoryUrl ? (
                              <Button
                                asChild
                                variant="outline"
                                size="sm"
                                rightIcon={<ExternalLink aria-hidden="true" />}
                              >
                                <a
                                  href={b.repositoryUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  Repositorio Bonga
                                </a>
                              </Button>
                            ) : null}
                            <Button
                              asChild
                              variant="secondary"
                              size="sm"
                              leftIcon={<Award aria-hidden="true" />}
                            >
                              <Link
                                href={`/solicitar-certificado?origin=interno&title=${encodeURIComponent(
                                  b.title,
                                )}&year=${encodeURIComponent(
                                  String(b.year || ''),
                                )}&isbn=${encodeURIComponent(b.isbn || '')}`}
                              >
                                Solicitar Certificado
                              </Link>
                            </Button>
                            {renderCurationControl('book', bKey, b.title)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </MetrikSectionCard>
            ) : null}

            {/* Resumen de Certificados y Mentorías cuando se filtra ese KPI */}
            {docSectionFilter === 'certificados' ? (
              <MetrikSectionCard
                eyebrow="ACOMPAÑAMIENTO Y CERTIFICACIONES"
                title={`Certificados Emitidos (${filteredDocenteView.certificatesList.length}) y Mentorías (${filteredDocenteView.mentoringList.length})`}
                description="Registro consolidado de sesiones de asesoría editorial y certificaciones emitidas a tu nombre."
              >
                {filteredDocenteView.certificatesList.length === 0 &&
                filteredDocenteView.mentoringList.length === 0 ? (
                  <EmptyState
                    icon={<Award aria-hidden="true" />}
                    title="Sin certificados ni mentorías en la vigencia seleccionada"
                    description="Puedes agendar una mentoría o solicitar certificados desde la ventanilla superior."
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <Card className="rounded-xl p-3.5 space-y-2">
                      <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                        Certificados Oficiales ({filteredDocenteView.certificatesList.length})
                      </div>
                      {filteredDocenteView.certificatesList.length === 0 ? (
                        <p className="text-xs text-fg-muted">
                          Sin certificados emitidos en este corte.
                        </p>
                      ) : (
                        <ul className="space-y-1.5 text-xs text-fg">
                          {filteredDocenteView.certificatesList.map((c, idx) => (
                            <li
                              key={String(c.id || idx)}
                              className="flex items-start justify-between gap-2 border-b border-border pb-1.5 last:border-b-0 last:pb-0"
                            >
                              <span className="font-medium break-words">
                                {c.title || c.certificate_type || 'Certificado editorial'}
                              </span>
                              <span className="font-mono text-[11px] text-fg-muted shrink-0 tabular-nums">
                                {String(c.issue_date || c.created_at || '').slice(0, 10)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Card>

                    <Card className="rounded-xl p-3.5 space-y-2">
                      <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                        Mentorías Investigativas ({filteredDocenteView.mentoringList.length})
                      </div>
                      {filteredDocenteView.mentoringList.length === 0 ? (
                        <p className="text-xs text-fg-muted">
                          Sin mentorías registradas en este corte.
                        </p>
                      ) : (
                        <ul className="space-y-1.5 text-xs text-fg">
                          {filteredDocenteView.mentoringList.map((m, idx) => (
                            <li
                              key={String(m.id || idx)}
                              className="flex items-start justify-between gap-2 border-b border-border pb-1.5 last:border-b-0 last:pb-0"
                            >
                              <span className="font-medium break-words">
                                {m.topic || 'Sesión de asesoría editorial'}
                              </span>
                              <span className="font-mono text-[11px] text-fg-muted shrink-0 tabular-nums">
                                {String(m.session_date || '').slice(0, 10)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Card>
                  </div>
                )}
              </MetrikSectionCard>
            ) : null}

            {/* Sheet de Detalle por Artículo Scopus */}
            <MetrikResponsiveSheet
              open={Boolean(selectedScopusPub)}
              onOpenChange={(open) => {
                if (!open) setSelectedScopusPub(null);
              }}
              eyebrow="FICHA BIBLIOGRÁFICA SCOPUS"
              title={selectedScopusPub?.title || 'Artículo Scopus'}
              description={
                selectedScopusPub
                  ? `${selectedScopusPub.year || '—'} · ${
                      selectedScopusPub.journal || 'Revista indexada'
                    }`
                  : undefined
              }
              footer={
                selectedScopusPub ? (
                  <div className="w-full flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
                    <MetrikNativeShareButton
                      title={selectedScopusPub.title}
                      text={`${selectedScopusPub.title} (${selectedScopusPub.year || '—'}) — ${
                        selectedScopusPub.journal || 'Scopus'
                      }. Citas: ${selectedScopusPub.citedByCount || 0}.`}
                      url={
                        selectedScopusPub.doi
                          ? `https://doi.org/${selectedScopusPub.doi}`
                          : selectedScopusPub.scopusUrl || undefined
                      }
                      label="Compartir artículo"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedScopusPub.doi ? (
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          rightIcon={<ExternalLink aria-hidden="true" />}
                        >
                          <a
                            href={`https://doi.org/${selectedScopusPub.doi}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Abrir DOI
                          </a>
                        </Button>
                      ) : null}
                      {selectedScopusPub.scopusUrl ? (
                        <Button
                          asChild
                          variant="primary"
                          size="sm"
                          rightIcon={<ExternalLink aria-hidden="true" />}
                        >
                          <a
                            href={selectedScopusPub.scopusUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Ver en Scopus
                          </a>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : undefined
              }
            >
              {selectedScopusPub ? (
                <div className="space-y-3 text-xs sm:text-sm">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="info" size="sm">
                      {Number(selectedScopusPub.citedByCount) || 0} citas Scopus
                    </Badge>
                    {selectedScopusPub.subtypeDescription ? (
                      <Badge tone="neutral" size="sm">
                        {selectedScopusPub.subtypeDescription}
                      </Badge>
                    ) : null}
                    {selectedScopusPub.openAccess ? (
                      <Badge tone="warning" size="sm">
                        Open Access
                      </Badge>
                    ) : null}
                    {selectedScopusPub.eid &&
                    filteredDocenteView.apcEids.has(selectedScopusPub.eid) ? (
                      <Badge tone="success" size="sm">
                        Financiado APC Unisimón
                      </Badge>
                    ) : null}
                  </div>

                  <Card className="rounded-xl p-3.5 space-y-2 text-xs">
                    {selectedScopusPub.eid ? (
                      <div className="flex justify-between gap-2">
                        <span className="text-fg-muted">Scopus EID:</span>
                        <code className="font-mono text-fg">
                          {selectedScopusPub.eid}
                        </code>
                      </div>
                    ) : null}
                    {selectedScopusPub.doi ? (
                      <div className="flex justify-between gap-2">
                        <span className="text-fg-muted">DOI:</span>
                        <code className="font-mono text-fg break-all">
                          {selectedScopusPub.doi}
                        </code>
                      </div>
                    ) : null}
                    {selectedScopusPub.issn ? (
                      <div className="flex justify-between gap-2">
                        <span className="text-fg-muted">ISSN:</span>
                        <code className="font-mono text-fg">
                          {selectedScopusPub.issn}
                        </code>
                      </div>
                    ) : null}
                    {selectedScopusPub.affiliationEvidence ? (
                      <div className="pt-2 border-t border-border space-y-1">
                        <div className="text-fg-muted">
                          Evidencia de filiación Unisimón:
                        </div>
                        <div className="font-medium text-fg break-words">
                          {selectedScopusPub.affiliationEvidence}
                        </div>
                      </div>
                    ) : null}
                    {selectedScopusPub.originalAuthorsSummary ? (
                      <div className="pt-2 border-t border-border space-y-1">
                        <div className="text-fg-muted">Autores registrados:</div>
                        <div className="text-fg break-words">
                          {selectedScopusPub.originalAuthorsSummary}
                        </div>
                      </div>
                    ) : null}
                  </Card>
                </div>
              ) : null}
            </MetrikResponsiveSheet>

            {/* Asistente Dinámico de Primer Ingreso y Curaduría Científica */}
            {canCurateThisDocente ? (
              <DocenteFirstLoginWizard
                isOpen={isMandatoryFirstLogin || wizardModal.open}
                mandatoryFirstLogin={isMandatoryFirstLogin}
                initialStep={wizardModal.step}
                docId={String(docDetail.docId || '')}
                docenteName={docDetail.name}
                googleScholarUrl={
                  scopusData?.googleScholarUrl ||
                  profile?.google_scholar_url ||
                  null
                }
                orcid={
                  scopusData?.orcid || docDetail.orcid || profile?.orcid || null
                }
                scopusPubs={scopusData?.publications || []}
                preprints={scopusData?.preprints || []}
                nonScopusWorks={scopusData?.nonScopusWorks || []}
                bookItems={(filteredDocenteView.bookItems || []).map((b) => {
                  const bKey = String(b.bookId || b.isbn || b.title);
                  return {
                    ...b,
                    curationDecision: scopusData?.curationMap?.[`book:${bKey}`] || null,
                  };
                })}
                excludedItems={scopusData?.excludedItems || []}
                isAdmin={isAdmin}
                onRefreshAll={async () => {
                  invalidateInstantClientCache();
                  await Promise.all([
                    fetchScopusPublications(
                      docDetail.docId || docDetail.id,
                      false,
                    ),
                    fetchPanelData(true),
                  ]);
                }}
                onCompleted={async () => {
                  setOnboardingDismissedSession(true);
                  setWizardModal({ open: false, step: 'include' });
                  await refreshProfile();
                  invalidateInstantClientCache();
                  await Promise.all([
                    fetchScopusPublications(
                      docDetail.docId || docDetail.id,
                      false,
                    ),
                    fetchPanelData(true),
                  ]);
                }}
                onClose={() => setWizardModal({ open: false, step: 'include' })}
              />
            ) : null}
          </div>
        )
      ) : null}

      {/* ===================================================================== */}
      {/* VISTA B: DESEMPEÑO INDIVIDUAL / DIRECCIÓN GENERAL JEFATURA             */}
      {/* ===================================================================== */}
      {mode === 'team' && activeTeamMember ? (
        (() => {
          const isDepartmentHeadView =
            activeTeamMember.appRole === 'admin' ||
            activeTeamMember.id === 'team-jorge-navarro';
          return (
        <div className="space-y-4 sm:space-y-6 min-w-0">
          {/* Tarjeta Ejecutiva del Integrante + Evaluación Base 100 e Índice Grupal */}
          <Card className="rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4 min-w-0">
              <div className="flex items-start gap-3.5 min-w-0">
                {(() => {
                  const isSelfTeam = Boolean(
                    profile?.email &&
                      activeTeamMember.email &&
                      profile.email.toLowerCase() ===
                        activeTeamMember.email.toLowerCase(),
                  );
                  const photoSrc =
                    (isSelfTeam && profile?.avatar_url) ||
                    activeTeamMember.avatarUrl ||
                    null;
                  const initials = getInitials(
                    activeTeamMember.canonicalName,
                    'US',
                  );
                  const avatarNode = (
                    <Avatar
                      size="lg"
                      className="rounded-xl border border-info/40 shrink-0"
                    >
                      {photoSrc ? (
                        <AvatarImage
                          src={photoSrc}
                          alt={activeTeamMember.canonicalName}
                        />
                      ) : null}
                      <AvatarFallback className="rounded-xl bg-info-soft text-info font-display font-bold">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                  );
                  return isSelfTeam ? (
                    <Link
                      href="/perfil"
                      title="Haz clic para cambiar tu foto de perfil"
                      className="shrink-0"
                    >
                      {avatarNode}
                    </Link>
                  ) : (
                    avatarNode
                  );
                })()}

                <div className="min-w-0 space-y-1">
                  <div className="font-mono text-[10.5px] uppercase tracking-widest text-info font-semibold">
                    {isDepartmentHeadView
                      ? 'Dirección General · Consolidado Global del Departamento de Publicaciones'
                      : 'Panel Operativo del Equipo de Publicaciones'}
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-fg break-words">
                    {activeTeamMember.canonicalName}
                  </h2>
                  <div className="text-xs sm:text-sm text-fg-muted break-words">
                    {activeTeamMember.positionTitle || 'Equipo Editorial'} ·{' '}
                    <code className="font-mono text-xs text-fg">
                      {activeTeamMember.email}
                    </code>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full xl:w-auto xl:min-w-[34rem]">
                {activeTeamMember.weightedEvaluation ? (
                  <div className="rounded-xl border border-border bg-info-soft/35 p-3.5 space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-widest text-info font-semibold">
                        Evaluación Ponderada
                        <KpiHelpTooltip
                          title="Puntaje Ponderado Anual (Base 100 pts)"
                          sourceText="Suma los puntos obtenidos en los indicadores propios de tu cargo según tus registros reales de 2026 en PostgreSQL."
                          targetText="≥95 pts Sobresaliente · 80–94 Cumplimiento Sólido · 65–79 En Avance Semestral."
                          formulaText="Σ (Avance % con tope 130% × Peso del indicador)."
                        />
                      </span>
                      <Badge
                        tone={
                          activeTeamMember.weightedEvaluation.weightedScore >= 95
                            ? 'success'
                            : activeTeamMember.weightedEvaluation
                                  .weightedScore >= 80
                              ? 'info'
                              : 'warning'
                        }
                        size="sm"
                      >
                        {activeTeamMember.weightedEvaluation.tierLabel}
                      </Badge>
                    </div>
                    <div className="font-display text-2xl font-bold text-fg tabular-nums">
                      {activeTeamMember.weightedEvaluation.weightedScore} pts
                    </div>
                    <Progress
                      value={Math.min(
                        100,
                        Math.max(
                          0,
                          activeTeamMember.weightedEvaluation.weightedScore,
                        ),
                      )}
                      tone={
                        activeTeamMember.weightedEvaluation.weightedScore >= 95
                          ? 'success'
                          : 'primary'
                      }
                      className="h-1.5"
                    />
                  </div>
                ) : null}

                {activeTeamMember.benchmark?.isOperationalCohort ? (
                  <div className="rounded-xl border border-border bg-primary-soft/30 p-3.5 space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-widest text-primary font-semibold">
                        Índice vs. Media Grupal
                        <KpiHelpTooltip
                          title="Índice Comparativo frente a la Media Grupal"
                          sourceText={`Tu volumen operativo 2026 (${activeTeamMember.workload.operational2026} gestiones: Mentorías + Similitud + Traducciones + APC + Expedientes + Tareas completadas) frente al promedio de los ${gm?.operationalTeamSize || 8} profesionales operativos (${gm?.operationalWorkload2026}).`}
                          targetText="100 pts equivale exactamente al promedio actual del equipo operativo."
                          formulaText={`(${activeTeamMember.workload.operational2026} ÷ ${gm?.operationalWorkload2026 || 1}) × 100 = ${activeTeamMember.benchmark.performanceIndex} pts.`}
                        />
                      </span>
                      <Badge
                        tone={
                          activeTeamMember.benchmark.diffVsGroupMeanPct >= 0
                            ? 'success'
                            : 'neutral'
                        }
                        size="sm"
                      >
                        {activeTeamMember.benchmark.diffVsGroupMeanPct >= 0
                          ? `+${activeTeamMember.benchmark.diffVsGroupMeanPct}%`
                          : `${activeTeamMember.benchmark.diffVsGroupMeanPct}%`}
                      </Badge>
                    </div>
                    <div className="font-display text-2xl font-bold text-fg tabular-nums">
                      {activeTeamMember.benchmark.performanceIndex} pts
                    </div>
                    <div className="text-[11px] text-fg-muted tabular-nums">
                      Tu carga 2026:{' '}
                      <strong className="text-fg">
                        {activeTeamMember.workload.operational2026}
                      </strong>{' '}
                      · Media grupal:{' '}
                      <strong className="text-fg">
                        {gm?.operationalWorkload2026 ?? '—'}
                      </strong>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </Card>

          {/* Barra Rápida: Supervisión Global para Jefatura vs. Bandejas Operativas para Colaboradores */}
          {isDepartmentHeadView ? (
            <Card className="rounded-xl border border-border bg-surface p-3.5 sm:p-4">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 min-w-0">
                <div className="min-w-0 space-y-0.5">
                  <div className="font-mono text-[10.5px] uppercase tracking-widest text-primary font-semibold">
                    Supervisión Global sin Restricciones · Tableros Ejecutivos
                  </div>
                  <p className="text-xs text-fg-muted">
                    Acceso directo como Jefe del Departamento a la analítica global de Pagos APC,
                    Traducciones ENAGO, Similitud Compilatio, Mentorías y Rendimiento del Equipo.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    asChild
                    variant="primary"
                    size="sm"
                    leftIcon={<Receipt aria-hidden="true" />}
                  >
                    <Link href="/apc">Pagos APC Global</Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    leftIcon={<Languages aria-hidden="true" />}
                  >
                    <Link href="/traducciones">Traducciones ENAGO</Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    leftIcon={<FileSearch aria-hidden="true" />}
                  >
                    <Link href="/similitud">Similitud Compilatio</Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    leftIcon={<Handshake aria-hidden="true" />}
                  >
                    <Link href="/mentorias">Mentorías Depto.</Link>
                  </Button>
                  <Button
                    asChild
                    variant="secondary"
                    size="sm"
                    leftIcon={<Users aria-hidden="true" />}
                  >
                    <Link href="/team">Equipo y Rendimiento</Link>
                  </Button>
                </div>
              </div>
            </Card>
          ) : (hasAccess('similitud') ||
            hasAccess('traducciones') ||
            hasAccess('apc') ||
            hasAccess('mentorias') ||
            hasAccess('solicitar')) ? (
            <Card className="rounded-xl border border-border bg-surface p-3.5 sm:p-4">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 min-w-0">
                <div className="min-w-0 space-y-0.5">
                  <div className="font-mono text-[10.5px] uppercase tracking-widest text-primary font-semibold">
                    Seguimiento y Respuesta a Solicitudes · Grupos e Investigadores
                  </div>
                  <p className="text-xs text-fg-muted">
                    Da seguimiento y responde las solicitudes asignadas de similitud
                    Compilatio, traducción ENAGO, pago APC y mentorías (o radica un caso
                    especial en Ventanilla).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {hasAccess('similitud') ? (
                    <Button
                      asChild
                      variant="primary"
                      size="sm"
                      leftIcon={<FileSearch aria-hidden="true" />}
                    >
                      <Link href="/similitud?tab=bandeja">Bandeja Similitud</Link>
                    </Button>
                  ) : null}
                  {hasAccess('traducciones') ? (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      leftIcon={<Languages aria-hidden="true" />}
                    >
                      <Link href="/traducciones?tab=bandeja">
                        Bandeja Traducciones
                      </Link>
                    </Button>
                  ) : null}
                  {hasAccess('apc') ? (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      leftIcon={<Receipt aria-hidden="true" />}
                    >
                      <Link href="/apc?tab=bandeja">Bandeja Pagos APC</Link>
                    </Button>
                  ) : null}
                  {hasAccess('mentorias') ? (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      leftIcon={<Handshake aria-hidden="true" />}
                    >
                      <Link href="/mentorias">Mentorías</Link>
                    </Button>
                  ) : null}
                  {hasAccess('solicitar') ? (
                    <Button
                      asChild
                      variant="secondary"
                      size="sm"
                      leftIcon={<Sparkles aria-hidden="true" />}
                    >
                      <Link href="/solicitar">Caso especial (Ventanilla)</Link>
                    </Button>
                  ) : null}
                </div>
              </div>
            </Card>
          ) : null}

          {/* 6 KPIs Operativos / Globales con KpiHelpTooltip Integrado */}
          <MetrikKpiStrip
            columns={6}
            items={[
              {
                id: 'team_journal',
                label: isDepartmentHeadView
                  ? 'Dirección Editorial'
                  : !hasAccess('journals') && !activeTeamMember.journalInfo
                    ? 'Unidad / Alcance'
                    : 'Revista a Cargo',
                value: (
                  <span className="text-base sm:text-lg leading-tight block">
                    {!hasAccess('journals') && !activeTeamMember.journalInfo
                      ? activeTeamMember.assignedFaculty ||
                        profile?.canonical_faculty ||
                        'Grupos e Investigadores'
                      : activeTeamMember.journalInfo?.name || 'Apoyo Transversal'}
                  </span>
                ),
                hint: (
                  <span>
                    {!hasAccess('journals') && !activeTeamMember.journalInfo
                      ? 'Gestión de grupos, mentorías y apoyos editoriales'
                      : activeTeamMember.journalInfo
                        ? `${activeTeamMember.journalInfo.scopusQuartile || 'Indexada'} · h=${activeTeamMember.journalInfo.hIndex} · ${activeTeamMember.journalInfo.articles2026} art. OJS 2026`
                        : 'Sin revista individual asignada'}
                    <KpiHelpTooltip
                      title={
                        isDepartmentHeadView
                          ? 'Dirección General del Sello Editorial y Revistas'
                          : !hasAccess('journals') && !activeTeamMember.journalInfo
                            ? 'Unidad Académica y Grupos Asignados'
                            : 'Revista Científica Asignada'
                      }
                      sourceText={
                        isDepartmentHeadView
                          ? 'Consolidado global de las 5 Revistas Científicas OJS y el Sello Editorial de Libros bajo tu dirección.'
                          : !hasAccess('journals') && !activeTeamMember.journalInfo
                            ? 'Unidad académica y grupos de investigación acompañados por tu perfil en mentorías, similitud Compilatio, traducción ENAGO y solicitudes APC.'
                            : 'Muestra el cuartil Scopus, categoría Publindex, índice h y los artículos publicados en OJS durante 2026 en tu revista asignada.'
                      }
                    />
                  </span>
                ),
                icon:
                  !hasAccess('journals') && !activeTeamMember.journalInfo ? (
                    <Building2 />
                  ) : (
                    <BookOpen />
                  ),
              },
              {
                id: 'team_mentoring',
                label: isDepartmentHeadView
                  ? 'Mentorías Depto. (2026)'
                  : 'Mis Mentorías (2026)',
                value: activeTeamMember.mentoring.y2026,
                hint: (
                  <span>
                    {activeTeamMember.mentoring.completed} completadas
                    {isDepartmentHeadView
                      ? ' · Consolidado equipo'
                      : ` · Media: ${gm?.mentoring2026 ?? '—'}`}
                    <KpiHelpTooltip
                      title={
                        isDepartmentHeadView
                          ? 'Total Mentorías del Departamento 2026'
                          : 'Mentorías Investigativas 2026'
                      }
                      sourceText={
                        isDepartmentHeadView
                          ? `Consolidado global de sesiones ejecutadas por todo el equipo del Departamento en 2026 (${activeTeamMember.mentoring.y2026}).`
                          : `Sesiones registradas a tu nombre en el módulo Mentorías durante 2026 (${activeTeamMember.mentoring.y2026}) comparadas con el promedio del equipo operativo (${gm?.mentoring2026}).`
                      }
                    />
                  </span>
                ),
                icon: <Handshake />,
              },
              {
                id: 'team_compilatio',
                label: isDepartmentHeadView
                  ? 'Similitud Depto. (2026)'
                  : 'Similitud Compilatio',
                value: activeTeamMember.compilatio.y2026,
                hint: (
                  <span>
                    {activeTeamMember.compilatio.approvedLe20} aprobados ≤20%
                    {isDepartmentHeadView
                      ? ' · Global equipo'
                      : ` · Media: ${gm?.compilatio2026 ?? '—'}`}
                    <KpiHelpTooltip
                      title={
                        isDepartmentHeadView
                          ? 'Consolidado Global Compilatio Magister+'
                          : 'Revisiones en Compilatio Magister+'
                      }
                      sourceText={
                        isDepartmentHeadView
                          ? `Total institucional de informes de similitud evaluados por el equipo en 2026 (${activeTeamMember.compilatio.y2026}).`
                          : `Informes de similitud evaluados por ti en 2026 (${activeTeamMember.compilatio.y2026}), indicando cuántos cumplieron el umbral institucional ≤20% (${activeTeamMember.compilatio.approvedLe20}).`
                      }
                    />
                  </span>
                ),
                icon: <FileSearch />,
              },
              {
                id: 'team_translations',
                label: isDepartmentHeadView
                  ? 'Traducciones ENAGO (Global)'
                  : 'Traducciones ENAGO',
                value: isDepartmentHeadView ? (
                  <span>
                    {activeTeamMember.translationsFaculty.y2025 ?? 0} →{' '}
                    {activeTeamMember.translationsFaculty.y2026}
                  </span>
                ) : (
                  <span>
                    {activeTeamMember.translationsDirect.total}{' '}
                    <span className="text-xs font-normal text-fg-muted">
                      hist.
                    </span>
                  </span>
                ),
                hint: (
                  <span>
                    {isDepartmentHeadView
                      ? `${activeTeamMember.translationsDirect.total} encargos UNISIL globales`
                      : `Directas 2026: ${activeTeamMember.translationsDirect.y2026} · Facultad: ${activeTeamMember.translationsFaculty.y2026}`}
                    <KpiHelpTooltip
                      title="Encargos de Traducción y Estilo ENAGO"
                      sourceText={
                        isDepartmentHeadView
                          ? `Consolidado institucional completo del convenio ENAGO (${activeTeamMember.translationsDirect.total} encargos históricos; ${activeTeamMember.translationsFaculty.y2026} en 2026).`
                          : `Total histórico gestionado directamente por ti (${activeTeamMember.translationsDirect.total}), más el desglose 2026 directo (${activeTeamMember.translationsDirect.y2026}) y de los investigadores de tu facultad asignada (${activeTeamMember.translationsFaculty.y2026}).`
                      }
                    />
                  </span>
                ),
                icon: <Languages />,
              },
              {
                id: 'team_apc',
                label: `Pagos APC (${activeTeamMember.apc.scopeLabel})`,
                value: `${activeTeamMember.apc.y2025} → ${activeTeamMember.apc.y2026}`,
                hint: (
                  <span>
                    {activeTeamMember.apc.total} hist. (
                    {activeTeamMember.apc.scopusCount} en Scopus)
                    <KpiHelpTooltip
                      title="Pagos APC (Evolución 2025 → 2026)"
                      sourceText={`Comparativo de artículos financiados con APC en ${activeTeamMember.apc.scopeLabel}: ${activeTeamMember.apc.y2025} en 2025 vs. ${activeTeamMember.apc.y2026} en 2026 (${activeTeamMember.apc.scopusCount} ya indexados en Scopus de ${activeTeamMember.apc.total} históricos).`}
                    />
                  </span>
                ),
                icon: <Receipt />,
              },
              {
                id: 'team_planner',
                label: isDepartmentHeadView
                  ? 'Planificador Depto. & YoY'
                  : 'Planificador & YoY',
                value: (
                  <span>
                    {activeTeamMember.planner.completed}/
                    {activeTeamMember.planner.total}{' '}
                    <span className="text-xs font-normal text-fg-muted">
                      tareas
                    </span>
                  </span>
                ),
                hint: (
                  <span>
                    Servicios 25→26: {activeTeamMember.workload.comparable2025}{' '}
                    → {activeTeamMember.workload.comparable2026}
                    <KpiHelpTooltip
                      title="Tareas del Planificador y Serie Comparable"
                      sourceText={`Tareas completadas sobre registradas en el Planificador (${activeTeamMember.planner.completed}/${activeTeamMember.planner.total}) y evolución interanual 2025→2026 de apoyos de publicación (${activeTeamMember.workload.comparable2025} → ${activeTeamMember.workload.comparable2026}).`}
                    />
                  </span>
                ),
                icon: <Award />,
              },
            ]}
          />

          {/* Dos Tablas Operativas en Grilla Mobile-First (1 col móvil, 2 cols xl) */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-6 min-w-0">
            {activeTeamMember.weightedEvaluation ? (
              <MetrikSectionCard
                eyebrow="EVALUACIÓN ANUAL"
                title={
                  <span className="inline-flex items-center gap-2">
                    <Target
                      className="size-4 text-info shrink-0"
                      aria-hidden="true"
                    />
                    <span>Metas Anuales y Evaluación Ponderada de tu Rol</span>
                  </span>
                }
                description={`Perfil: ${activeTeamMember.weightedEvaluation.profileName} (suma ponderada al 100%)`}
                actions={
                  <Badge
                    tone={
                      activeTeamMember.weightedEvaluation.weightedScore >= 95
                        ? 'success'
                        : activeTeamMember.weightedEvaluation.weightedScore >=
                            80
                          ? 'info'
                          : 'warning'
                    }
                  >
                    {activeTeamMember.weightedEvaluation.weightedScore} pts ·{' '}
                    {activeTeamMember.weightedEvaluation.tierLabel}
                  </Badge>
                }
              >
                <MetrikDataTable
                  columns={weightedKpiColumns}
                  data={activeTeamMember.weightedEvaluation.kpiBreakdown || []}
                  resetKey={`weighted-${activeTeamMember.id}`}
                  pageSize={15}
                  hideToolbar
                  stackOnMobile
                  emptyTitle="Sin indicadores ponderados asignados"
                  emptyDescription="No se registran metas configuradas para este cargo."
                />
              </MetrikSectionCard>
            ) : null}

            {activeTeamMember.sla ? (
              <MetrikSectionCard
                eyebrow="ACUERDOS DE SERVICIO"
                title={
                  <span className="inline-flex items-center gap-2">
                    <Clock
                      className="size-4 text-primary shrink-0"
                      aria-hidden="true"
                    />
                    <span>Cumplimiento de Acuerdos de Servicio (SLA Propio)</span>
                  </span>
                }
                description="Conteo oficial en días hábiles de Colombia (excluye fines de semana y festivos nacionales)."
                actions={
                  <div className="flex flex-col sm:items-end gap-1">
                    <Badge
                      tone={
                        activeTeamMember.sla.compliancePct === null ||
                        activeTeamMember.sla.compliancePct >= 90
                          ? 'success'
                          : activeTeamMember.sla.compliancePct >= 75
                            ? 'warning'
                            : 'danger'
                      }
                    >
                      {activeTeamMember.sla.compliancePct !== null
                        ? `${activeTeamMember.sla.compliancePct}% en SLA (${activeTeamMember.sla.withinSlaCount}/${activeTeamMember.sla.evaluatedCount})`
                        : 'Sin mora registrada · Meta ≥90%'}
                    </Badge>
                    {activeTeamMember.sla.avgDays !== null ? (
                      <span className="text-[11px] text-fg-muted tabular-nums">
                        Promedio:{' '}
                        <strong className="text-fg">
                          {activeTeamMember.sla.avgDays} días
                        </strong>
                        {activeTeamMember.sla.overdueOpenCount > 0 ? (
                          <span className="text-danger font-semibold">
                            {' '}
                            · {activeTeamMember.sla.overdueOpenCount} abiertos
                            fuera de SLA
                          </span>
                        ) : null}
                      </span>
                    ) : null}
                  </div>
                }
              >
                <MetrikDataTable
                  columns={slaServiceColumns}
                  data={activeTeamMember.sla.byService || []}
                  resetKey={`sla-${activeTeamMember.id}`}
                  pageSize={15}
                  hideToolbar
                  stackOnMobile
                  emptyTitle="Sin mediciones de SLA registradas"
                  emptyDescription="No hay servicios con marcas de tiempo evaluables en este corte."
                />
              </MetrikSectionCard>
            ) : null}
          </div>

          {/* Responsabilidades del Rol */}
          <MetrikSectionCard
            eyebrow="ALCANCE FUNCIONAL"
            title="Funciones y Módulos Activos a Cargo"
          >
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs sm:text-sm text-fg">
              {(activeTeamMember.responsibilities || []).map((r, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 rounded-lg border border-border bg-surface-muted/40 px-3 py-2"
                >
                  <CheckCircle2
                    className="size-4 text-primary shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span className="leading-relaxed">{r}</span>
                </li>
              ))}
            </ul>
          </MetrikSectionCard>
        </div>
          );
        })()
      ) : null}

      {/* ===================================================================== */}
      {/* VISTA C: TABLERO EJECUTIVO DE FACULTAD / DECANATURA                   */}
      {/* ===================================================================== */}
      {mode === 'faculty' && activeFaculty ? (
        <div className="space-y-4 sm:space-y-6 min-w-0">
          {/* Tarjeta Ejecutiva de Decanatura + Descarga 1 Clic */}
          <Card className="rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 min-w-0">
              <div className="min-w-0 space-y-1.5">
                <div className="font-mono text-[10.5px] uppercase tracking-widest text-primary font-semibold">
                  Panel Ejecutivo de Unidad Académica Oficial
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-fg break-words">
                  {activeFaculty.facultyName}
                </h2>
                <div className="text-xs sm:text-sm text-fg-muted break-words">
                  Gestor(a) Editorial asignado(a):{' '}
                  <strong className="text-fg">
                    {activeFaculty.assignedProfessionalName || '—'}
                  </strong>{' '}
                  {activeFaculty.assignedProfessionalEmail
                    ? `(${activeFaculty.assignedProfessionalEmail})`
                    : ''}
                </div>
              </div>

              <div className="rounded-xl border border-primary/35 bg-primary-soft/30 px-4 py-3 sm:text-right space-y-1 shrink-0">
                <div className="font-mono text-[10px] uppercase tracking-widest text-primary font-semibold">
                  Inversión Acumulada en Docentes
                </div>
                <div className="font-display text-xl sm:text-2xl font-bold text-fg tabular-nums">
                  {fmtCOP(activeFaculty.totalInvestmentCOP)}
                </div>
                <div className="text-xs text-fg-muted tabular-nums">
                  <Badge
                    tone={
                      activeFaculty.vsFacultyMeanInvestmentPct >= 0
                        ? 'success'
                        : 'neutral'
                    }
                    size="sm"
                  >
                    {activeFaculty.vsFacultyMeanInvestmentPct >= 0
                      ? `+${activeFaculty.vsFacultyMeanInvestmentPct}%`
                      : `${activeFaculty.vsFacultyMeanInvestmentPct}%`}
                  </Badge>{' '}
                  frente a la media de las 6 facultades
                </div>
              </div>
            </div>

            {/* Barra de Descarga Oficial en 1 Clic (Word / PDF / Excel) */}
            <div className="pt-3.5 border-t border-border flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 min-w-0">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-fg min-w-0">
                <Download
                  className="size-4 text-primary shrink-0"
                  aria-hidden="true"
                />
                <span className="break-words">
                  Descargar Informe Ejecutivo Oficial de{' '}
                  {activeFaculty.facultyName} (2026 vs. 2025):
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {(
                  [
                    { fmt: 'docx' as const, label: 'Word Oficial (.docx)' },
                    { fmt: 'pdf' as const, label: 'PDF Institucional (.pdf)' },
                    { fmt: 'xlsx' as const, label: 'Excel Ejecutivo (.xlsx)' },
                  ] as const
                ).map((btn) => (
                  <Button
                    key={btn.fmt}
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={exportingFmt === btn.fmt}
                    disabled={exportingFmt !== null && exportingFmt !== btn.fmt}
                    leftIcon={<Download aria-hidden="true" />}
                    onClick={() => void handleExportFacultyReport(btn.fmt)}
                  >
                    {btn.label}
                  </Button>
                ))}
                <MetrikNativeShareButton
                  title={`Resumen Ejecutivo — ${activeFaculty.facultyName}`}
                  text={`${activeFaculty.facultyName}: ${activeFaculty.docentesCount} docentes adscritos, inversión acumulada ${fmtCOP(activeFaculty.totalInvestmentCOP)}, ${activeFaculty.apc.total} apoyos APC y ${activeFaculty.translations.total} traducciones ENAGO.`}
                  label="Compartir corte"
                />
              </div>
            </div>
          </Card>

          {/* 6 KPIs Ejecutivos de la Facultad */}
          <MetrikKpiStrip
            columns={6}
            items={[
              {
                id: 'fac_docentes',
                label: 'Docentes Adscritos',
                value: activeFaculty.docentesCount,
                hint: `${activeFaculty.docentesWithInvestment} con apoyo financiero · ${activeFaculty.docentesWithScopusId} con Scopus ID`,
                icon: <Users />,
              },
              {
                id: 'fac_apc',
                label: 'Pagos APC (2025 → 2026)',
                value: `${activeFaculty.apc.y2025} → ${activeFaculty.apc.y2026}`,
                badge: {
                  text:
                    activeFaculty.apc.yoyPct >= 0
                      ? `+${activeFaculty.apc.yoyPct}%`
                      : `${activeFaculty.apc.yoyPct}%`,
                  tone: activeFaculty.apc.yoyPct >= 0 ? 'success' : 'warning',
                },
                hint: `${activeFaculty.apc.total} históricos · ${activeFaculty.apc.scopusPct}% en Scopus (${activeFaculty.apc.citations} citas)`,
                icon: <Receipt />,
                active: facultyResearcherFilter === 'apc',
                onClick: () =>
                  setFacultyResearcherFilter((prev) =>
                    prev === 'apc' ? 'all' : 'apc',
                  ),
              },
              {
                id: 'fac_translations',
                label: 'Traducciones (2025 → 2026)',
                value: `${activeFaculty.translations.y2025} → ${activeFaculty.translations.y2026}`,
                hint: `${activeFaculty.translations.total} encargos ENAGO (${fmtUSD(
                  activeFaculty.translations.usdTotal,
                )})`,
                icon: <Languages />,
                active: facultyResearcherFilter === 'traducciones',
                onClick: () =>
                  setFacultyResearcherFilter((prev) =>
                    prev === 'traducciones' ? 'all' : 'traducciones',
                  ),
              },
              {
                id: 'fac_compilatio',
                label: 'Similitud y Mentorías',
                value:
                  activeFaculty.compilatioCount + activeFaculty.mentoringCount,
                hint: `${activeFaculty.compilatioCount} revisiones Compilatio · ${activeFaculty.mentoringCount} mentorías`,
                icon: <FileSearch />,
              },
              {
                id: 'fac_jornadas',
                label: 'Jornadas Capacitación',
                value: `${activeFaculty.jornadas.certified}/${activeFaculty.jornadas.participants}`,
                hint: 'Docentes certificados (≥80% asistencia)',
                icon: <Award />,
              },
              {
                id: 'fac_books',
                label: 'Libros y Capítulos',
                value: activeFaculty.booksFromDocentes,
                hint: 'Participaciones editoriales de sus docentes',
                icon: <BookOpen />,
                active: facultyResearcherFilter === 'libros',
                onClick: () =>
                  setFacultyResearcherFilter((prev) =>
                    prev === 'libros' ? 'all' : 'libros',
                  ),
              },
            ]}
          />

          <MetrikActiveFilterBar
            visible={facultyResearcherFilter !== 'all'}
            summary={
              <span>
                Mostrando investigadores de{' '}
                <strong>{activeFaculty.facultyName}</strong> con apoyo en:{' '}
                <strong>
                  {facultyResearcherFilter === 'apc'
                    ? 'Artículos APC'
                    : facultyResearcherFilter === 'traducciones'
                      ? 'Traducciones ENAGO'
                      : 'Libros y Capítulos'}
                </strong>{' '}
                ({filteredFacultyTopDocentes.length})
              </span>
            }
            onReset={() => setFacultyResearcherFilter('all')}
          />

          {/* Tabla: Top Investigadores de la Facultad */}
          <MetrikSectionCard
            eyebrow="RANKING DE LA UNIDAD ACADÉMICA"
            title={`Investigadores con Mayor Producción y Servicios en ${activeFaculty.facultyName}`}
            description="Haz clic en los KPIs superiores o usa los chips para filtrar por línea de apoyo editorial."
            actions={
              <MetrikChipFilterBar
                ariaLabel="Filtrar investigadores destacados por tipo de apoyo"
                value={facultyResearcherFilter}
                onChange={setFacultyResearcherFilter}
                items={[
                  {
                    value: 'all',
                    label: 'Todos',
                    count: (activeFaculty.topDocentes || []).length,
                  },
                  { value: 'apc', label: 'Con APC' },
                  { value: 'traducciones', label: 'Con ENAGO' },
                  { value: 'libros', label: 'Con Libros' },
                ]}
              />
            }
          >
            <MetrikDataTable
              columns={facultyTopColumns}
              data={filteredFacultyTopDocentes}
              resetKey={`fac-top-${activeFaculty.id}-${facultyResearcherFilter}`}
              pageSize={15}
              stackOnMobile
              searchPlaceholder="Buscar investigador por nombre o cédula..."
              searchAriaLabel="Buscar investigadores destacados de la facultad"
              searchFn={(row, q) =>
                `${row.name || ''} ${row.docId || ''}`.toLowerCase().includes(q)
              }
              emptyTitle="No se encontraron investigadores con este criterio"
              emptyDescription="Restablece el filtro activo para visualizar todos los investigadores destacados de la facultad."
              onClearFilters={
                facultyResearcherFilter !== 'all'
                  ? () => setFacultyResearcherFilter('all')
                  : undefined
              }
            />
          </MetrikSectionCard>

          {/* Sheet de Resumen Rápido de Investigador desde Decanatura */}
          <MetrikResponsiveSheet
            open={Boolean(selectedTopDocente)}
            onOpenChange={(open) => {
              if (!open) setSelectedTopDocente(null);
            }}
            eyebrow={`RESUMEN EDITORIAL · ${activeFaculty.facultyName}`}
            title={selectedTopDocente?.name || 'Investigador'}
            description={
              selectedTopDocente?.docId
                ? `Cédula: ${selectedTopDocente.docId}`
                : 'Consolidado de apoyos recibidos en el Departamento de Publicaciones'
            }
            footer={
              selectedTopDocente ? (
                <div className="w-full flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
                  <MetrikNativeShareButton
                    title={`Resumen Editorial — ${selectedTopDocente.name}`}
                    text={`${selectedTopDocente.name} (${activeFaculty.facultyName}): ${
                      selectedTopDocente.metrics?.apcCount || 0
                    } apoyos APC, ${
                      selectedTopDocente.metrics?.translationsCount || 0
                    } traducciones ENAGO, ${
                      selectedTopDocente.metrics?.booksTotal || 0
                    } libros/capítulos · Inversión acumulada: ${fmtCOP(
                      selectedTopDocente.metrics?.totalInvestmentCOP || 0,
                    )}.`}
                    label="Compartir ficha"
                  />
                  {isSupervisor ? (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        const target =
                          selectedTopDocente.docId || selectedTopDocente.id;
                        setSelectedTopDocente(null);
                        handleSelectModeAndTarget('docente', target);
                      }}
                    >
                      Abrir Expediente 360° Completo
                    </Button>
                  ) : null}
                </div>
              ) : undefined
            }
          >
            {selectedTopDocente ? (
              <MetrikKpiStrip
                columns={2}
                items={[
                  {
                    id: 'sheet_inv',
                    label: 'Inversión Acumulada',
                    value: fmtCOP(
                      selectedTopDocente.metrics?.totalInvestmentCOP || 0,
                    ),
                  },
                  {
                    id: 'sheet_apc',
                    label: 'Artículos APC',
                    value: selectedTopDocente.metrics?.apcCount || 0,
                  },
                  {
                    id: 'sheet_enago',
                    label: 'Traducciones ENAGO',
                    value: selectedTopDocente.metrics?.translationsCount || 0,
                  },
                  {
                    id: 'sheet_books',
                    label: 'Libros y Capítulos',
                    value: selectedTopDocente.metrics?.booksTotal || 0,
                  },
                ]}
              />
            ) : null}
      </MetrikResponsiveSheet>
        </div>
      ) : null}

      {/* Modal de confirmación y motivo para reporte docente «No es mía» (sujeto a validación de Jorge) */}
      <Dialog
        open={Boolean(reportNotMineModal)}
        onOpenChange={(open) => {
          if (!open && !submittingNotMine) {
            setReportNotMineModal(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display">
              Reportar obra que no te pertenece («No es mía»)
            </DialogTitle>
            <DialogDescription>
              Tu solicitud quedará sujeta a validación del Administrador del Departamento de
              Publicaciones antes de retirar la publicación de tu ficha científica.
            </DialogDescription>
          </DialogHeader>

          {reportNotMineModal ? (
            <div className="space-y-4 mt-1 min-w-0">
              <div className="rounded-lg border border-border bg-surface-muted/60 px-3.5 py-2.5 text-xs text-fg break-words">
                <span className="font-mono text-[10px] uppercase tracking-wider text-fg-muted block mb-0.5">
                  Obra reportada
                </span>
                <strong className="font-semibold">{reportNotMineModal.itemTitle}</strong>
              </div>

              <div className="space-y-1.5">
                <Label>Motivo del reporte</Label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Homonimia (autor con nombre similar)',
                    'No soy coautor de esta publicación',
                    'Publicación de otra institución',
                  ].map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      size="sm"
                      variant={reportNotMineReason === preset ? 'primary' : 'outline'}
                      onClick={() => setReportNotMineReason(preset)}
                    >
                      {preset}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="not-mine-extra-detail">
                  Observación adicional (opcional)
                </Label>
                <Input
                  id="not-mine-extra-detail"
                  value={reportNotMineDetail}
                  onChange={(e) => setReportNotMineDetail(e.target.value)}
                  placeholder="Ej: Corresponde a otro investigador con mi mismo primer apellido..."
                />
              </div>
            </div>
          ) : null}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={submittingNotMine}
              onClick={() => setReportNotMineModal(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={submittingNotMine}
              leftIcon={<XCircle aria-hidden="true" />}
              onClick={async () => {
                if (!reportNotMineModal) return;
                setSubmittingNotMine(true);
                try {
                  const fullReason = reportNotMineDetail.trim()
                    ? `${reportNotMineReason} — ${reportNotMineDetail.trim()}`
                    : reportNotMineReason;
                  await executeExcludeRequest(
                    reportNotMineModal.itemKind,
                    reportNotMineModal.itemKey,
                    reportNotMineModal.itemTitle,
                    fullReason,
                  );
                  setReportNotMineModal(null);
                } finally {
                  setSubmittingNotMine(false);
                }
              }}
            >
              Enviar a validación
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MetrikPageShell>
  );
}

export default function MiPanelPage() {
  return (
    <Suspense
      fallback={
        <MetrikPageShell>
          <MetrikLoadingState kpiCount={6} rows={5} />
        </MetrikPageShell>
      }
    >
      <MiPanelInner />
    </Suspense>
  );
}
